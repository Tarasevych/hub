// ADR-001 (Етап 2, §1.1–1.2, §3.2): адаптери поштової доставки, безпечне складання MIME
// та пріоритетна черга app.email_wachtrij з автоматичним fallback і fail-closed аудитом.
//   • Порядок профілів: netcup_smtp_relay (1) -> local_smtp_relay (2) -> cloudflare_worker_email (3).
//   • local_smtp_relay і cloudflare_worker_email суворо обмежені підтвердженими адресами власника.
//   • Усі SMTP-з'єднання вимагають requireTLS: true та rejectUnauthorized: true без тихого зниження TLS.
//   • Кожен перехід fallback фіксується fail-closed через auditToevoegen (збій аудиту зупиняє відправлення)
//     та негайно сповіщає власника в центрі сповіщень і Telegram.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import { auditToevoegen, type AuditGebeurtenis } from '../server/platform/audit';
import { getPool } from '../server/platform/pg';
import {
  actieveEmailSleutels,
  berekenWorkerVerzoekHmac,
  canoniekeEmailActieBasis,
  EMAIL_BEZORGING_PROFIELEN,
  filterEmailAuditDetails,
  isEmailKanaalBevroren,
  leesEmailSleutelVersie,
  ontsleutelEmailCodePakket,
  type EmailBezorgingProfielId,
} from './email-bevestiging-kern';
import { eigenaarUserId } from './integraties-kluis';
import { meld } from './melder';
import { SERVICE_HOSTS } from './uitrol-identiteit';

export const EMAIL_AFZENDER_DOMEIN = 'bevestiging.id.tarasevych.com';
export const EMAIL_AFZENDER_ADRES = `geen-antwoord@${EMAIL_AFZENDER_DOMEIN}`;
export const EMAIL_AFZENDER_NAAM_STANDAARD = Object.freeze({
  uk: 'Мій простір',
  nl: 'Mijn Ruimte',
});

export type EmailWachtrijPrioriteit = 'kritiek' | 'beveiliging' | 'systeem';

export type SmtpProfielConfig = {
  host: string;
  poort: number;
  versleuteling: 'tls' | 'starttls';
  gebruiker?: string;
  wachtwoord?: string;
  heloNaam?: string;
  tlsServername?: string;
  requireTLS: true;
  rejectUnauthorized: true;
  timeoutMs?: number;
};

export type CloudflareWorkerProfielConfig = {
  url: string;
  hmacGeheim: string;
  timeoutMs?: number;
};

export type EmailProfielInvoer = {
  id: EmailBezorgingProfielId;
  prioriteit: number;
  actief: boolean;
  alleenEigenaarAdressen: boolean;
  requireTLS: boolean;
  rejectUnauthorized: boolean;
  config: SmtpProfielConfig | CloudflareWorkerProfielConfig | null;
};

export type EmailBezorgOpdracht = {
  wachtrijId?: string;
  ownerId: string | null;
  actorId?: string | null;
  context: string;
  codeId?: string | null;
  ontvanger: string;
  eigenaarAdresBevestigd: boolean;
  onderwerp: string;
  tekstLichaam: string;
  htmlLichaam: string;
  ampHtmlLichaam?: string;
  taal?: 'uk' | 'nl';
  afzenderNaam?: string;
};

export type AdapterUitslag =
  | { ok: true; berichtId?: string; provider: EmailBezorgingProfielId }
  | { ok: false; fout: string; provider: EmailBezorgingProfielId; overgeslagen?: boolean };

export type FallbackUitslag = {
  ok: boolean;
  gebruiktProfiel: EmailBezorgingProfielId | null;
  fallbackGebruikt: boolean;
  overgeslagen: Array<{ provider: EmailBezorgingProfielId; reden: string }>;
  fouten: Array<{ provider: EmailBezorgingProfielId; fout: string }>;
  fout?: string;
};

export type EmailBezorgingDeps = {
  audit?: (g: AuditGebeurtenis) => Promise<unknown>;
  meldEigenaar?: (o: { titel: string; bericht: string; link?: string }) => Promise<unknown>;
  adapters?: Partial<Record<EmailBezorgingProfielId, (profiel: EmailProfielInvoer, opdracht: EmailBezorgOpdracht, rawMime: string) => Promise<AdapterUitslag>>>;
  fetchFn?: typeof fetch;
  wasEerderFallback?: boolean;
};

// ------------------------------------------------------------------------------------------------ валідація заголовків і MIME
const VERBODEN_KOP_TEKENS = /[\r\n\0\u0085\u2028\u2029]/;
const VERBODEN_NAAM_TEKENS = /[\r\n\0\u0085\u2028\u2029<>"]/;
const EENVOUDIG_EMAIL = /^[^\s@<>",;:\\]+@[^\s@<>",;:\\]+\.[^\s@<>",;:\\]{2,}$/;

/** Заборона CRLF/NEL та керувальних символів у будь-якому заголовку MIME (ADR-001 §3.2 п.2б). */
export function valideerKopWaarde(waarde: string, veld: string): string {
  const s = String(waarde ?? '');
  if (!s.trim()) throw new Error(`EMAIL_KOP_LEEG:${veld}`);
  if (VERBODEN_KOP_TEKENS.test(s)) throw new Error(`EMAIL_KOP_INJECTIE_VERBODEN:${veld}`);
  return s.trim();
}

/** Валідація та кодування відображуваного імені відправника за RFC 2047 (ADR-001 §3.2 п.2а). */
export function valideerEnCodeerAfzenderNaam(ruwNaam?: string, taal: 'uk' | 'nl' = 'uk'): string {
  const bron = String(ruwNaam ?? process.env.EMAIL_AFZENDER_NAAM ?? EMAIL_AFZENDER_NAAM_STANDAARD[taal]).trim();
  if (!bron) return EMAIL_AFZENDER_NAAM_STANDAARD[taal];
  if (bron.length > 64) throw new Error('EMAIL_AFZENDER_NAAM_TE_LANG');
  if (VERBODEN_NAAM_TEKENS.test(bron)) throw new Error('EMAIL_AFZENDER_NAAM_ONGELDIG');
  if (/^[\x20-\x7E]+$/.test(bron)) return bron;
  return `=?UTF-8?B?${Buffer.from(bron, 'utf8').toString('base64')}?=`;
}

export function codeerRfc2047Kop(waarde: string, veld: string): string {
  const schoon = valideerKopWaarde(waarde, veld);
  if (/^[\x20-\x7E]+$/.test(schoon)) return schoon;
  return `=?UTF-8?B?${Buffer.from(schoon, 'utf8').toString('base64')}?=`;
}

export function valideerOntvangerAdres(adres: string): string {
  const schoon = valideerKopWaarde(adres, 'To').toLowerCase();
  if (schoon.length > 254 || !EENVOUDIG_EMAIL.test(schoon)) {
    throw new Error('EMAIL_ONTVANGER_ONGELDIG');
  }
  return schoon;
}

export function maskeerEmailAdres(adres: string): string {
  const s = String(adres || '').trim().toLowerCase();
  const at = s.indexOf('@');
  if (at <= 0) return '***';
  const lokaal = s.slice(0, at);
  const domein = s.slice(at + 1);
  const zichtbaar = lokaal.length <= 2 ? lokaal.slice(0, 1) : lokaal.slice(0, 2);
  return `${zichtbaar}***@${domein}`;
}

/**
 * Складає дво- або тричастинний MIME-лист multipart/alternative у строгому порядку ADR-001 §3.2:
 * text/plain -> text/x-amp-html (за наявності) -> text/html (завжди останнім за рекомендацією amp.dev).
 */
export function bouwMultipartAlternatiefMime(opdracht: EmailBezorgOpdracht): { rawMime: string; fromHeader: string; ontvanger: string } {
  const ontvanger = valideerOntvangerAdres(opdracht.ontvanger);
  const onderwerpGecodeerd = codeerRfc2047Kop(opdracht.onderwerp, 'Subject');
  const naamGecodeerd = valideerEnCodeerAfzenderNaam(opdracht.afzenderNaam, opdracht.taal || 'uk');
  const fromHeader = `${naamGecodeerd} <${EMAIL_AFZENDER_ADRES}>`;
  valideerKopWaarde(fromHeader, 'From');

  const grens = `mr-${randomBytes(12).toString('hex')}`;
  const berichtId = `<${randomBytes(16).toString('hex')}@${EMAIL_AFZENDER_DOMEIN}>`;
  const datum = new Date().toUTCString();

  const delen: string[] = [
    `From: ${fromHeader}`,
    `To: ${ontvanger}`,
    `Subject: ${onderwerpGecodeerd}`,
    `Date: ${datum}`,
    `Message-ID: ${berichtId}`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
    `Content-Type: multipart/alternative; boundary="${grens}"`,
    '',
    `--${grens}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(opdracht.tekstLichaam, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
  ];

  if (opdracht.ampHtmlLichaam && opdracht.ampHtmlLichaam.trim()) {
    delen.push(
      '',
      `--${grens}`,
      'Content-Type: text/x-amp-html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(opdracht.ampHtmlLichaam, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
    );
  }

  delen.push(
    '',
    `--${grens}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(opdracht.htmlLichaam, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
    '',
    `--${grens}--`,
    '',
  );

  return { rawMime: delen.join('\r\n'), fromHeader, ontvanger };
}

// ------------------------------------------------------------------------------------------------ шифрування полів черги та профілів
export function versleutelEmailVeld(aad: string, klaarTekst: string, keyVersion?: 1 | 2): { enc: string; keyVersion: 1 | 2 } {
  const paar = keyVersion ? leesEmailSleutelVersie(keyVersion) : actieveEmailSleutels();
  if (!paar) throw new Error('EMAIL_SLEUTELS_ONTBREKEN');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', paar.aes, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(klaarTekst, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    enc: `v${paar.versie}:${iv.toString('base64url')}.${ct.toString('base64url')}.${tag.toString('base64url')}`,
    keyVersion: paar.versie,
  };
}

export function ontsleutelEmailVeld(aad: string, enc: string | null | undefined): string | null {
  if (!enc) return null;
  const s = String(enc).trim();
  let versie: 1 | 2 = 1;
  let pakket = s;
  if (s.startsWith('v2:')) { versie = 2; pakket = s.slice(3); }
  else if (s.startsWith('v1:')) { versie = 1; pakket = s.slice(3); }
  let paar = null;
  try { paar = leesEmailSleutelVersie(versie); } catch { return null; }
  if (!paar) return null;
  try {
    const delen = pakket.split('.');
    if (delen.length !== 3) return null;
    const iv = Buffer.from(delen[0], 'base64url');
    const ct = Buffer.from(delen[1], 'base64url');
    const tag = Buffer.from(delen[2], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const dec = createDecipheriv('aes-256-gcm', paar.aes, iv, { authTagLength: 16 });
    dec.setAAD(Buffer.from(aad, 'utf8'));
    dec.setAuthTag(tag);
    return Buffer.concat([dec.update(ct), dec.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------------------------------------ чистий SMTP-клієнт із суворим TLS
type SmtpLijn = {
  sluit: () => void;
  stuur: (regel: string) => void;
  stuurRuw: (tekst: string) => void;
  wachtCode: () => Promise<{ code: number; regels: string[] }>;
};

function maakSmtpLijn(socket: Socket | TLSSocket, timeoutMs: number): SmtpLijn {
  let buffer = '';
  let bytes = 0;
  let fout: Error | null = null;
  const rij: string[] = [];
  const wachters: Array<{ klaar: (r: string) => void; mis: (e: Error) => void }> = [];
  const mislukken = (e: Error) => {
    fout = e;
    for (const w of wachters.splice(0)) w.mis(e);
  };
  socket.setTimeout(timeoutMs, () => mislukken(new Error('SMTP_TIJD_VERSTREKEN')));
  socket.on('error', (e) => mislukken(new Error(`SMTP_VERBINDING:${e.message.slice(0, 80)}`)));
  socket.on('close', () => mislukken(new Error('SMTP_VERBINDING_GESLOTEN')));
  socket.on('data', (stuk: Buffer) => {
    bytes += stuk.length;
    if (bytes > 256 * 1024) {
      mislukken(new Error('SMTP_ANTWOORD_TE_GROOT'));
      socket.destroy();
      return;
    }
    buffer += stuk.toString('utf8');
    let idx = buffer.indexOf('\n');
    while (idx >= 0) {
      const regel = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (wachters.length > 0) wachters.shift()!.klaar(regel);
      else rij.push(regel);
      idx = buffer.indexOf('\n');
    }
  });

  const volgendeRegel = (): Promise<string> => {
    if (rij.length > 0) return Promise.resolve(rij.shift()!);
    if (fout) return Promise.reject(fout);
    return new Promise<string>((klaar, mis) => wachters.push({ klaar, mis }));
  };

  return {
    sluit: () => { try { socket.destroy(); } catch { /* genegeerd */ } },
    stuur: (regel: string) => { socket.write(`${regel}\r\n`); },
    stuurRuw: (tekst: string) => { socket.write(tekst); },
    wachtCode: async () => {
      const regels: string[] = [];
      for (;;) {
        const r = await volgendeRegel();
        regels.push(r);
        const m = /^(\d{3})([ -])/.exec(r);
        if (!m) throw new Error('SMTP_ONGELDIG_ANTWOORD');
        if (m[2] === ' ') return { code: Number(m[1]), regels };
      }
    },
  };
}

/**
 * Перевірка суворих вимог TLS перед будь-яким SMTP-з'єднанням (ADR-001 §1.2 п.3):
 * requireTLS: true та rejectUnauthorized: true є незмінними інваріантами.
 */
export function controleerSmtpTlsBeleid(config: Partial<SmtpProfielConfig> | null | undefined): SmtpProfielConfig {
  if (!config || typeof config !== 'object') throw new Error('SMTP_CONFIG_ONTBREEKT');
  if (config.requireTLS !== true) throw new Error('EMAIL_TLS_VERPLICHT');
  if (config.rejectUnauthorized !== true) throw new Error('EMAIL_TLS_CERT_VERPLICHT');
  const host = String(config.host || '').trim();
  const poort = Number(config.poort || 0);
  if (!host || poort < 1 || poort > 65535) throw new Error('SMTP_ADRES_ONGELDIG');
  const versleuteling = config.versleuteling === 'tls' ? 'tls' : 'starttls';
  return {
    host,
    poort,
    versleuteling,
    gebruiker: config.gebruiker ? String(config.gebruiker) : undefined,
    wachtwoord: config.wachtwoord ? String(config.wachtwoord) : undefined,
    heloNaam: config.heloNaam ? String(config.heloNaam) : EMAIL_AFZENDER_DOMEIN,
    tlsServername: config.tlsServername ? String(config.tlsServername) : host,
    requireTLS: true,
    rejectUnauthorized: true,
    timeoutMs: Math.min(30_000, Math.max(2_000, Number(config.timeoutMs || 12_000))),
  };
}

/** Надсилання листа по SMTP (1 або кільком отримувачам через RCPT TO) із примусовим TLS 1.2+ і перевіркою сертифіката. */
export async function smtpVerzendMeerdere(
  ruweConfig: Partial<SmtpProfielConfig>,
  afzenderAdres: string,
  ontvangerAdressen: string[],
  rawMime: string,
): Promise<{ berichtId: string }> {
  const cfg = controleerSmtpTlsBeleid(ruweConfig);
  const timeoutMs = cfg.timeoutMs ?? 12_000;
  const helo = valideerKopWaarde(cfg.heloNaam || EMAIL_AFZENDER_DOMEIN, 'EHLO');
  const from = valideerKopWaarde(afzenderAdres, 'MAIL_FROM');
  const uniekOntvangers: string[] = [];
  const gezien = new Set<string>();
  for (const rauw of ontvangerAdressen) {
    const to = valideerOntvangerAdres(rauw);
    const norm = to.toLowerCase();
    if (!gezien.has(norm)) {
      gezien.add(norm);
      uniekOntvangers.push(to);
    }
  }
  if (uniekOntvangers.length < 1 || uniekOntvangers.length > 500) {
    throw new Error('SMTP_ONTVANGER_AANTAL_ONGELDIG');
  }

  let lijn: SmtpLijn | null = null;
  try {
    let tlsSocket: TLSSocket;
    if (cfg.versleuteling === 'tls') {
      tlsSocket = tlsConnect({
        host: cfg.host,
        port: cfg.poort,
        servername: cfg.tlsServername || cfg.host,
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
      });
      lijn = maakSmtpLijn(tlsSocket, timeoutMs);
      await new Promise<void>((klaar, mis) => {
        tlsSocket.once('secureConnect', () => klaar());
        tlsSocket.once('error', (e) => mis(e));
      });
      const groet = await lijn.wachtCode();
      if (groet.code !== 220) throw new Error(`SMTP_GROET_${groet.code}`);
    } else {
      const plat = netConnect({ host: cfg.host, port: cfg.poort });
      const platLijn = maakSmtpLijn(plat, timeoutMs);
      lijn = platLijn;
      await new Promise<void>((klaar, mis) => {
        plat.once('connect', () => klaar());
        plat.once('error', (e) => mis(e));
      });
      const groet = await platLijn.wachtCode();
      if (groet.code !== 220) throw new Error(`SMTP_GROET_${groet.code}`);
      platLijn.stuur(`EHLO ${helo}`);
      const ehlo = await platLijn.wachtCode();
      if (ehlo.code !== 250) throw new Error(`SMTP_EHLO_${ehlo.code}`);
      if (!ehlo.regels.some((r) => /STARTTLS/i.test(r))) {
        throw new Error('EMAIL_STARTTLS_NIET_ONDERSTEUND');
      }
      platLijn.stuur('STARTTLS');
      const startTlsAntw = await platLijn.wachtCode();
      if (startTlsAntw.code !== 220) throw new Error(`EMAIL_STARTTLS_GEWEIGERD_${startTlsAntw.code}`);
      plat.removeAllListeners('data');
      plat.removeAllListeners('error');
      plat.removeAllListeners('close');
      tlsSocket = tlsConnect({
        socket: plat,
        servername: cfg.tlsServername || cfg.host,
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
      });
      lijn = maakSmtpLijn(tlsSocket, timeoutMs);
      await new Promise<void>((klaar, mis) => {
        tlsSocket.once('secureConnect', () => klaar());
        tlsSocket.once('error', (e) => mis(e));
      });
    }

    if (!tlsSocket.authorized) throw new Error('EMAIL_TLS_CERT_ONGELDIG');

    lijn.stuur(`EHLO ${helo}`);
    const ehloTls = await lijn.wachtCode();
    if (ehloTls.code !== 250) throw new Error(`SMTP_EHLO_TLS_${ehloTls.code}`);

    if (cfg.gebruiker && cfg.wachtwoord) {
      lijn.stuur('AUTH LOGIN');
      const v1 = await lijn.wachtCode();
      if (v1.code !== 334) throw new Error(`SMTP_AUTH_${v1.code}`);
      lijn.stuur(Buffer.from(cfg.gebruiker, 'utf8').toString('base64'));
      const v2 = await lijn.wachtCode();
      if (v2.code !== 334) throw new Error(`SMTP_AUTH_USER_${v2.code}`);
      lijn.stuur(Buffer.from(cfg.wachtwoord, 'utf8').toString('base64'));
      const v3 = await lijn.wachtCode();
      if (v3.code !== 235) throw new Error(`SMTP_AUTH_GEWEIGERD_${v3.code}`);
    }

    lijn.stuur(`MAIL FROM:<${from}>`);
    const mf = await lijn.wachtCode();
    if (mf.code !== 250) throw new Error(`SMTP_MAIL_FROM_${mf.code}`);

    for (const to of uniekOntvangers) {
      lijn.stuur(`RCPT TO:<${to}>`);
      const rt = await lijn.wachtCode();
      if (rt.code !== 250 && rt.code !== 251) throw new Error(`SMTP_RCPT_TO_${rt.code}`);
    }

    lijn.stuur('DATA');
    const dt = await lijn.wachtCode();
    if (dt.code !== 354) throw new Error(`SMTP_DATA_${dt.code}`);

    // RFC 5321 dot-stuffing
    const gevuld = rawMime.replace(/\r?\n/g, '\r\n').replace(/(^|\r\n)\./g, '$1..');
    lijn.stuurRuw(`${gevuld}\r\n.\r\n`);
    const klaar = await lijn.wachtCode();
    if (klaar.code !== 250) throw new Error(`SMTP_DATA_GEWEIGERD_${klaar.code}`);

    lijn.stuur('QUIT');
    return { berichtId: klaar.regels[0] || '250 OK' };
  } finally {
    lijn?.sluit();
  }
}

/** Надсилання листа по SMTP із примусовим TLS 1.2+ і перевіркою сертифіката (без тихого відключення TLS). */
export async function smtpVerzend(
  ruweConfig: Partial<SmtpProfielConfig>,
  afzenderAdres: string,
  ontvangerAdres: string,
  rawMime: string,
): Promise<{ berichtId: string }> {
  return smtpVerzendMeerdere(ruweConfig, afzenderAdres, [ontvangerAdres], rawMime);
}

// ------------------------------------------------------------------------------------------------ три адаптери доставки
export async function netcupSmtpAdapter(
  profiel: EmailProfielInvoer,
  opdracht: EmailBezorgOpdracht,
  rawMime: string,
): Promise<AdapterUitslag> {
  if (profiel.requireTLS !== true || profiel.rejectUnauthorized !== true) {
    return { ok: false, fout: 'EMAIL_TLS_VERPLICHT', provider: 'netcup_smtp_relay' };
  }
  try {
    const res = await smtpVerzend(profiel.config as SmtpProfielConfig, EMAIL_AFZENDER_ADRES, opdracht.ontvanger, rawMime);
    return { ok: true, berichtId: res.berichtId, provider: 'netcup_smtp_relay' };
  } catch (e) {
    return { ok: false, fout: e instanceof Error ? e.message.slice(0, 200) : 'SMTP_FOUT', provider: 'netcup_smtp_relay' };
  }
}

export async function localSmtpAdapter(
  profiel: EmailProfielInvoer,
  opdracht: EmailBezorgOpdracht,
  rawMime: string,
): Promise<AdapterUitslag> {
  // Сувора межа ADR-001 §1.2 п.1–2: local_smtp_relay дозволено ВИКЛЮЧНО для попередньо підтверджених адрес власника.
  if (opdracht.eigenaarAdresBevestigd !== true) {
    return { ok: false, fout: 'LOCAL_SMTP_ALLEEN_EIGENAAR_ADRES', provider: 'local_smtp_relay', overgeslagen: true };
  }
  if (profiel.requireTLS !== true || profiel.rejectUnauthorized !== true) {
    return { ok: false, fout: 'EMAIL_TLS_VERPLICHT', provider: 'local_smtp_relay' };
  }
  try {
    const res = await smtpVerzend(profiel.config as SmtpProfielConfig, EMAIL_AFZENDER_ADRES, opdracht.ontvanger, rawMime);
    return { ok: true, berichtId: res.berichtId, provider: 'local_smtp_relay' };
  } catch (e) {
    return { ok: false, fout: e instanceof Error ? e.message.slice(0, 200) : 'LOCAL_SMTP_FOUT', provider: 'local_smtp_relay' };
  }
}

export async function cloudflareWorkerAdapter(
  profiel: EmailProfielInvoer,
  opdracht: EmailBezorgOpdracht,
  rawMime: string,
  fetchFn: typeof fetch = fetch,
): Promise<AdapterUitslag> {
  // Сувора межа ADR-001 §1.1–1.2: Cloudflare Email Routing send_email працює лише для верифікованих адрес власника.
  if (opdracht.eigenaarAdresBevestigd !== true) {
    return { ok: false, fout: 'CLOUDFLARE_WORKER_ALLEEN_EIGENAAR_ADRES', provider: 'cloudflare_worker_email', overgeslagen: true };
  }
  const cfg = profiel.config as CloudflareWorkerProfielConfig | null;
  if (!cfg?.url || !cfg?.hmacGeheim) {
    return { ok: false, fout: 'CLOUDFLARE_WORKER_CONFIG_ONTBREEKT', provider: 'cloudflare_worker_email' };
  }
  try {
    const u = new URL(cfg.url);
    if (u.protocol !== 'https:') {
      return { ok: false, fout: 'CLOUDFLARE_WORKER_HTTPS_VERPLICHT', provider: 'cloudflare_worker_email' };
    }
    const tijdstempel = String(Math.floor(Date.now() / 1000));
    const lichaam = JSON.stringify({
      from: EMAIL_AFZENDER_ADRES,
      to: valideerOntvangerAdres(opdracht.ontvanger),
      subject: valideerKopWaarde(opdracht.onderwerp, 'Subject'),
      rawMime,
      queueId: opdracht.wachtrijId || null,
    });
    const handtekening = berekenWorkerVerzoekHmac(cfg.hmacGeheim, tijdstempel, lichaam);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(20_000, Math.max(2_000, Number(cfg.timeoutMs || 10_000))));
    try {
      const resp = await fetchFn(u.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-MR-Timestamp': tijdstempel,
          'X-MR-Signature': handtekening,
        },
        body: lichaam,
        signal: controller.signal,
      });
      if (!resp.ok) {
        return { ok: false, fout: `CLOUDFLARE_WORKER_HTTP_${resp.status}`, provider: 'cloudflare_worker_email' };
      }
      return { ok: true, berichtId: `cf-worker-${tijdstempel}`, provider: 'cloudflare_worker_email' };
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    return { ok: false, fout: e instanceof Error ? e.message.slice(0, 200) : 'CLOUDFLARE_WORKER_FOUT', provider: 'cloudflare_worker_email' };
  }
}

// ------------------------------------------------------------------------------------------------ автоматичний fallback + fail-closed аудит
async function standaardMeldEigenaar(o: { titel: string; bericht: string; link?: string }): Promise<void> {
  const ownerId = await eigenaarUserId().catch(() => null);
  if (!ownerId) return;
  const link = o.link || `https://${SERVICE_HOSTS.admin}/diagnostiek`;
  await meld(ownerId, 'security', o.titel, o.bericht, link).catch(() => undefined);
}

/**
 * Автоматичний fallback між профілями доставки строго за ADR-001 §1.2:
 *   1) netcup_smtp_relay -> 2) local_smtp_relay (лише власник) -> 3) cloudflare_worker_email (лише власник).
 * Кожен перехід фіксується через fail-closed auditToevoegen ДО надсилання запасним профілем;
 * якщо запис аудиту впав, запасне надсилання зупиняється (жодного тихого переходу).
 */
export async function verzendMetFallback(
  profielen: EmailProfielInvoer[],
  opdracht: EmailBezorgOpdracht,
  deps: EmailBezorgingDeps = {},
): Promise<FallbackUitslag> {
  const auditFn = deps.audit ?? auditToevoegen;
  const meldFn = deps.meldEigenaar ?? standaardMeldEigenaar;
  const fetchFn = deps.fetchFn ?? fetch;
  const { rawMime, ontvanger } = bouwMultipartAlternatiefMime(opdracht);
  const maskedEmail = maskeerEmailAdres(ontvanger);

  const geordend = [...profielen]
    .filter((p) => p.actief && EMAIL_BEZORGING_PROFIELEN.includes(p.id))
    .sort((a, b) => a.prioriteit - b.prioriteit);

  const overgeslagen: Array<{ provider: EmailBezorgingProfielId; reden: string }> = [];
  const fouten: Array<{ provider: EmailBezorgingProfielId; fout: string }> = [];

  if (geordend.length === 0) {
    return { ok: false, gebruiktProfiel: null, fallbackGebruikt: false, overgeslagen, fouten, fout: 'GEEN_ACTIEF_EMAIL_PROFIEL' };
  }

  let eersteMisluktProfiel: EmailBezorgingProfielId | null = null;
  let pogingNr = 0;

  for (const profiel of geordend) {
    const isEigenaarBeperkt = profiel.id !== 'netcup_smtp_relay' || profiel.alleenEigenaarAdressen === true;
    if (isEigenaarBeperkt && opdracht.eigenaarAdresBevestigd !== true) {
      overgeslagen.push({ provider: profiel.id, reden: 'ALLEEN_BEVESTIGD_EIGENAAR_ADRES' });
      continue;
    }

    pogingNr += 1;
    const isFallback = eersteMisluktProfiel !== null || profiel.id === 'local_smtp_relay';

    if (isFallback && (eersteMisluktProfiel !== null || profiel.id === 'local_smtp_relay')) {
      // Fail-closed аудит ПЕРЕД надсиланням через запасний профіль (ADR-001 §1.2 п.4).
      try {
        await auditFn({
          ownerId: opdracht.ownerId,
          actorId: opdracht.actorId ?? opdracht.ownerId,
          action: 'aanmelden.email-code.fallback',
          type: 'security',
          result: 'ok',
          service: 'identity',
          details: filterEmailAuditDetails({
            context: opdracht.context,
            codeId: opdracht.codeId ?? null,
            provider: profiel.id,
            result: eersteMisluktProfiel ? `fallback_van_${eersteMisluktProfiel}` : 'fallback_actief',
            attemptNr: pogingNr,
            maskedEmail,
          }),
        });
      } catch {
        // Збій аудиту зупиняє перехід: жодного тихого надсилання через local_smtp_relay!
        fouten.push({ provider: profiel.id, fout: 'EMAIL_AUDIT_MISLUKT_FAIL_CLOSED' });
        return {
          ok: false,
          gebruiktProfiel: null,
          fallbackGebruikt: false,
          overgeslagen,
          fouten,
          fout: 'EMAIL_AUDIT_MISLUKT_FAIL_CLOSED',
        };
      }

      const ipWaarschuwing =
        profiel.id === 'local_smtp_relay'
          ? ' Увага: прямий вихід локального SMTP-релею може показати домашню IP-адресу в заголовку Received (лише для підтвердженої адреси власника).'
          : '';
      await meldFn({
        titel: 'Поштова доставка перейшла на запасний профіль',
        bericht: `Профіль ${eersteMisluktProfiel || 'netcup_smtp_relay'} недоступний — перехід на ${profiel.id} для ${maskedEmail}.${ipWaarschuwing}`,
        link: `https://${SERVICE_HOSTS.admin}/diagnostiek`,
      }).catch(() => undefined);
    }

    const customAdapter = deps.adapters?.[profiel.id];
    let res: AdapterUitslag;
    if (customAdapter) {
      res = await customAdapter(profiel, opdracht, rawMime);
    } else if (profiel.id === 'netcup_smtp_relay') {
      res = await netcupSmtpAdapter(profiel, opdracht, rawMime);
    } else if (profiel.id === 'local_smtp_relay') {
      res = await localSmtpAdapter(profiel, opdracht, rawMime);
    } else {
      res = await cloudflareWorkerAdapter(profiel, opdracht, rawMime, fetchFn);
    }

    if (res.ok) {
      // Фіксуємо факт доставки в app.audit через fail-closed auditToevoegen.
      await auditFn({
        ownerId: opdracht.ownerId,
        actorId: opdracht.actorId ?? opdracht.ownerId,
        action: 'aanmelden.email-code.bezorgd',
        type: 'security',
        result: 'ok',
        service: 'identity',
        details: filterEmailAuditDetails({
          context: opdracht.context,
          codeId: opdracht.codeId ?? null,
          provider: profiel.id,
          result: 'delivered',
          attemptNr: pogingNr,
          maskedEmail,
        }),
      }).catch(() => undefined);

      if (deps.wasEerderFallback && profiel.id === 'netcup_smtp_relay') {
        await auditFn({
          ownerId: opdracht.ownerId,
          actorId: opdracht.actorId ?? opdracht.ownerId,
          action: 'aanmelden.email-code.herstel-primair',
          type: 'security',
          result: 'ok',
          service: 'identity',
          details: filterEmailAuditDetails({
            context: opdracht.context,
            codeId: opdracht.codeId ?? null,
            provider: profiel.id,
            result: 'recovered',
            attemptNr: pogingNr,
            maskedEmail,
          }),
        }).catch(() => undefined);
        await meldFn({
          titel: 'Основний профіль поштової доставки відновлено',
          bericht: 'Профіль netcup_smtp_relay знову працює — нові листи безпеки надсилаються основним каналом.',
          link: `https://${SERVICE_HOSTS.admin}/diagnostiek`,
        }).catch(() => undefined);
      }

      return {
        ok: true,
        gebruiktProfiel: profiel.id,
        fallbackGebruikt: eersteMisluktProfiel !== null || profiel.id !== 'netcup_smtp_relay',
        overgeslagen,
        fouten,
      };
    }

    if (res.overgeslagen) {
      overgeslagen.push({ provider: profiel.id, reden: res.fout });
    } else {
      fouten.push({ provider: profiel.id, fout: res.fout });
      if (!eersteMisluktProfiel) eersteMisluktProfiel = profiel.id;
    }
  }

  await meldFn({
    titel: 'Збій доставки листа безпеки',
    bericht: `Лист для ${maskedEmail} залишився в черзі: жоден дозволений профіль не доставив повідомлення.`,
    link: `https://${SERVICE_HOSTS.admin}/diagnostiek`,
  }).catch(() => undefined);

  return {
    ok: false,
    gebruiktProfiel: null,
    fallbackGebruikt: false,
    overgeslagen,
    fouten,
    fout: fouten[fouten.length - 1]?.fout || 'EMAIL_BEZORGING_MISLUKT',
  };
}

// ------------------------------------------------------------------------------------------------ робота з таблицею app.email_wachtrij
export async function laadActieveBezorgingProfielen(): Promise<EmailProfielInvoer[]> {
  const r = await getPool('systeem').query<{
    id: EmailBezorgingProfielId;
    prioriteit: number;
    actief: boolean;
    alleen_eigenaar_adressen: boolean;
    require_tls: boolean;
    reject_unauthorized: boolean;
    config_enc: string;
  }>(
    `SELECT id, prioriteit, actief, alleen_eigenaar_adressen, require_tls, reject_unauthorized, config_enc
       FROM app.email_bezorging_profielen
      WHERE actief = true
      ORDER BY prioriteit ASC`,
  );
  return r.rows.map((rij) => {
    let config: SmtpProfielConfig | CloudflareWorkerProfielConfig | null = null;
    if (rij.config_enc) {
      const tekst = ontsleutelEmailVeld(`email-profiel:v1:${rij.id}`, rij.config_enc);
      if (tekst) {
        try { config = JSON.parse(tekst); } catch { config = null; }
      }
    }
    return {
      id: rij.id,
      prioriteit: Number(rij.prioriteit),
      actief: rij.actief === true,
      alleenEigenaarAdressen: rij.alleen_eigenaar_adressen === true,
      requireTLS: rij.require_tls === true,
      rejectUnauthorized: rij.reject_unauthorized === true,
      config,
    };
  });
}

export async function planEmailInWachtrij(o: {
  userId: string | null;
  codeId?: string | null;
  context: string;
  prioriteit: EmailWachtrijPrioriteit;
  ontvangerEmail: string;
  eigenaarAdresBevestigd: boolean;
  verlooptOp: Date;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string }> {
  const schoonEmail = valideerOntvangerAdres(o.ontvangerEmail);
  const { enc } = versleutelEmailVeld(`email-wachtrij:v1:${o.userId || 'systeem'}:${o.codeId || o.context}`, schoonEmail);
  const veiligeMeta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o.metadata || {})) {
    // Сувора заборона збереження відкритого коду чи токена в черзі (ADR-001 §1.2).
    if (/code|token|secret|wachtwoord|password/i.test(k)) continue;
    veiligeMeta[k] = v;
  }
  const r = await getPool('systeem').query<{ id: string }>(
    `INSERT INTO app.email_wachtrij
       (user_id, code_id, context, prioriteit, ontvanger_email_enc, eigenaar_adres_bevestigd, metadata_json, status, verloopt_op)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'wachtend', $8)
     RETURNING id`,
    [
      o.userId,
      o.codeId ?? null,
      o.context,
      o.prioriteit,
      enc,
      o.eigenaarAdresBevestigd === true,
      JSON.stringify(veiligeMeta),
      o.verlooptOp.toISOString(),
    ],
  );
  return { id: r.rows[0].id };
}

/**
 * Обробляє чергу app.email_wachtrij у пріоритетному порядку (kritiek -> beveiliging -> systeem).
 * Тіло листа з 6-значним кодом формується «на льоту» з app.email_aanmeld_codes.code_enc;
 * прострочені записи переводяться в стан verlopen із затиранням code_enc = NULL.
 */
export async function verwerkEmailWachtrij(
  limiet = 20,
  deps: EmailBezorgingDeps = {},
): Promise<{ verwerkt: number; verzonden: number; verlopen: number; mislukt: number }> {
  const pool = getPool('systeem');
  // 1. Позначаємо прострочені завдання черги та затираємо прострочені конверти code_enc.
  const verlopenRes = await pool.query(
    `UPDATE app.email_wachtrij
        SET status = 'verlopen'
      WHERE status IN ('wachtend', 'bezig') AND verloopt_op <= now()`,
  );
  await pool.query(
    `UPDATE app.email_aanmeld_codes
        SET code_enc = NULL
      WHERE code_enc IS NOT NULL AND (verloopt_op <= now() OR gebruikt_op IS NOT NULL OR ingetrokken_op IS NOT NULL)`,
  );

  // Аварійна заморозка каналу власником миттєво призупиняє видачу нових завдань черги (ADR-001 §5.2 п.1).
  if (await isEmailKanaalBevroren()) {
    return { verwerkt: 0, verzonden: 0, verlopen: verlopenRes.rowCount || 0, mislukt: 0 };
  }

  const profielen = await laadActieveBezorgingProfielen();
  const r = await pool.query<{
    id: string;
    user_id: string | null;
    code_id: string | null;
    context: string;
    prioriteit: EmailWachtrijPrioriteit;
    ontvanger_email_enc: string;
    eigenaar_adres_bevestigd: boolean;
    metadata_json: Record<string, unknown>;
    pogingen: number;
    verloopt_op: Date;
  }>(
    `WITH te_pakken AS (
       SELECT id
         FROM app.email_wachtrij
        WHERE status = 'wachtend'
          AND volgende_poging_op <= now()
          AND verloopt_op > now()
        ORDER BY CASE prioriteit WHEN 'kritiek' THEN 1 WHEN 'beveiliging' THEN 2 ELSE 3 END ASC,
                 volgende_poging_op ASC
        LIMIT $1
        FOR UPDATE SKIP LOCKED
     )
     UPDATE app.email_wachtrij w
        SET status = 'bezig', pogingen = w.pogingen + 1
       FROM te_pakken
      WHERE w.id = te_pakken.id
     RETURNING w.id, w.user_id, w.code_id, w.context, w.prioriteit, w.ontvanger_email_enc,
               w.eigenaar_adres_bevestigd, w.metadata_json, w.pogingen, w.verloopt_op`,
    [Math.max(1, Math.min(100, limiet))],
  );

  let verzonden = 0;
  let verlopen = verlopenRes.rowCount || 0;
  let mislukt = 0;

  for (const taak of r.rows) {
    const ontvanger = ontsleutelEmailVeld(
      `email-wachtrij:v1:${taak.user_id || 'systeem'}:${taak.code_id || taak.context}`,
      taak.ontvanger_email_enc,
    );
    if (!ontvanger) {
      await pool.query("UPDATE app.email_wachtrij SET status = 'mislukt', laatste_fout = 'ONTVANGER_ONTSLEUTEL_FOUT' WHERE id = $1", [taak.id]);
      mislukt += 1;
      continue;
    }

    const taal: 'uk' | 'nl' = taak.metadata_json?.taal === 'nl' ? 'nl' : 'uk';
    let codeTekst = '';
    let tokenJa = '';
    let tokenNee = '';
    if (taak.code_id) {
      const cr = await pool.query<{
        user_id: string;
        transactie_id: string;
        code_enc: string | null;
        key_version: number;
        verloopt_op: Date;
        gebruikt_op: Date | null;
        ingetrokken_op: Date | null;
      }>(
        `SELECT user_id, transactie_id, code_enc, key_version, verloopt_op, gebruikt_op, ingetrokken_op
           FROM app.email_aanmeld_codes
          WHERE id = $1
          LIMIT 1`,
        [taak.code_id],
      );
      const rij = cr.rows[0];
      if (!rij || rij.gebruikt_op || rij.ingetrokken_op || new Date(rij.verloopt_op).getTime() <= Date.now() || !rij.code_enc) {
        await pool.query("UPDATE app.email_wachtrij SET status = 'verlopen' WHERE id = $1", [taak.id]);
        verlopen += 1;
        continue;
      }
      const pakket = ontsleutelEmailCodePakket({
        userId: rij.user_id,
        transactieId: rij.transactie_id,
        codeEnc: rij.code_enc,
        keyVersion: rij.key_version,
      });
      if (!pakket) {
        await pool.query("UPDATE app.email_wachtrij SET status = 'mislukt', laatste_fout = 'CODE_ONTSLEUTEL_FOUT' WHERE id = $1", [taak.id]);
        mislukt += 1;
        continue;
      }
      codeTekst = pakket.code;
      tokenJa = pakket.tokenJa;
      tokenNee = pakket.tokenNee;
    }

    const { bouwBevestigingsEmailSjabloon } = await import('./email-bevestiging-sjablonen');
    const { leesEmailKanaalVoorkeuren } = await import('./email-bevestiging-actie');
    const voork = taak.user_id ? await leesEmailKanaalVoorkeuren(taak.user_id).catch(() => null) : null;
    const basisUrl = canoniekeEmailActieBasis();
    const actieId = encodeURIComponent(taak.code_id || taak.id);
    const sjabloon = bouwBevestigingsEmailSjabloon({
      taal,
      code: codeTekst || '000000',
      codeId: taak.code_id || taak.id,
      context: taak.context as never,
      ttlMinuten: Number(taak.metadata_json?.ttlMinuten || 0) || undefined,
      landTekst: String(taak.metadata_json?.land || ''),
      actieTekst: String(taak.metadata_json?.actie || ''),
      tijdTekst: new Date().toLocaleString(taal === 'nl' ? 'nl-BE' : 'uk-UA', { timeZone: 'Europe/Brussels' }),
      locatieTekst: String(taak.metadata_json?.locatie || ''),
      apparaatTekst: String(taak.metadata_json?.apparaat || ''),
      urlJa: `${basisUrl}/email-actie?id=${actieId}&doel=ja${tokenJa ? `&t=${encodeURIComponent(tokenJa)}` : ''}`,
      urlNee: `${basisUrl}/email-actie?id=${actieId}&doel=nee${tokenNee ? `&t=${encodeURIComponent(tokenNee)}` : ''}`,
      tokenJa,
      tokenNee,
      toonCodeInOnderwerp: voork?.toonCodeInOnderwerp === true,
    });

    const tStartBezorging = Date.now();

    const uit = await verzendMetFallback(
      profielen,
      {
        wachtrijId: taak.id,
        ownerId: taak.user_id,
        context: taak.context,
        codeId: taak.code_id,
        ontvanger,
        eigenaarAdresBevestigd: taak.eigenaar_adres_bevestigd === true,
        onderwerp: sjabloon.onderwerp,
        tekstLichaam: sjabloon.tekstLichaam,
        htmlLichaam: sjabloon.htmlLichaam,
        ampHtmlLichaam: sjabloon.ampHtmlLichaam,
        taal,
      },
      deps,
    );

    const bezorgDuurMs = Date.now() - tStartBezorging;
    if (uit.ok) {
      await pool.query(
        `UPDATE app.email_wachtrij
            SET status = 'verzonden', actief_profiel = $2, geleverd_op = now(), laatste_fout = ''
          WHERE id = $1`,
        [taak.id, uit.gebruiktProfiel],
      );
      await pool
        .query("UPDATE app.email_kanaal_bestuur SET opeenvolgende_fouten = 0, bijgewerkt_op = now() WHERE id = 'globaal'")
        .catch(() => undefined);
      if (bezorgDuurMs > 15_000) {
        const meldFn = deps.meldEigenaar ?? (async (m: { titel: string; bericht: string; link?: string }) => {
          const ownerId = await eigenaarUserId().catch(() => null);
          if (ownerId) await meld(ownerId, 'security', m.titel, m.bericht, m.link || `https://${SERVICE_HOSTS.admin}/sso`);
        });
        await meldFn({
          titel: 'Повільна доставка листа підтвердження (> 15 с)',
          bericht: `Відправлення через профіль ${uit.gebruiktProfiel} тривало ${Math.round(bezorgDuurMs / 100) / 10} с. Перевірте стан поштового ретранслятора.`,
          link: `https://${SERVICE_HOSTS.admin}/sso`,
        }).catch(() => undefined);
      }
      verzonden += 1;
    } else {
      const alarmR = await pool
        .query<{ opeenvolgende_fouten: number }>(
          `UPDATE app.email_kanaal_bestuur
              SET opeenvolgende_fouten = opeenvolgende_fouten + 1, bijgewerkt_op = now()
            WHERE id = 'globaal'
           RETURNING opeenvolgende_fouten`,
        )
        .catch(() => ({ rows: [{ opeenvolgende_fouten: 0 }] }));
      if (Number(alarmR.rows[0]?.opeenvolgende_fouten || 0) === 3) {
        await pool.query("UPDATE app.email_kanaal_bestuur SET laatste_alarm_op = now() WHERE id = 'globaal'").catch(() => undefined);
        const ownerId = await eigenaarUserId().catch(() => null);
        if (ownerId) {
          await meld(
            ownerId,
            'security',
            'Три послідовні збої доставки пошти підтвердження',
            `Останній код помилки: ${String(uit.fout || 'BEZORGING_MISLUKT').slice(0, 160)}. Перевірте профілі доставки на сторінці адміністрування.`,
            `https://${SERVICE_HOSTS.admin}/sso`,
          ).catch(() => undefined);
        }
      }
      if (taak.pogingen >= 5) {
        await pool.query(
          `UPDATE app.email_wachtrij
              SET status = 'mislukt', laatste_fout = $2
            WHERE id = $1`,
          [taak.id, String(uit.fout || 'BEZORGING_MISLUKT').slice(0, 500)],
        );
        mislukt += 1;
      } else {
        const wachtSec = Math.min(180, 15 * Math.pow(2, Math.max(0, taak.pogingen - 1)));
        await pool.query(
          `UPDATE app.email_wachtrij
              SET status = 'wachtend',
                  volgende_poging_op = now() + ($2 || ' seconds')::interval,
                  laatste_fout = $3
            WHERE id = $1`,
          [taak.id, String(wachtSec), String(uit.fout || 'BEZORGING_MISLUKT').slice(0, 500)],
        );
        mislukt += 1;
      }
    }
  }

  return { verwerkt: r.rows.length, verzonden, verlopen, mislukt };
}

/**
 * Регламентне очищення прострочених слідів за вимогами GDPR (ADR-001 §9.1, §9.3):
 *   • прострочені/використані коди старші за 24 години;
 *   • записи черги доставки старші за 30 діб;
 *   • завершені блокування та застарілі 48-годинні ключі DKIM у режимі перевірки.
 */
export async function ruimVerlopenEmailSporenOp(): Promise<{
  verwijderdeCodes: number;
  verwijderdeWachtrij: number;
  verwijderdeBlokkades: number;
  ingetrokkenDkim: number;
}> {
  const pool = getPool('systeem');
  const [c, w, b, d] = await Promise.all([
    pool.query("DELETE FROM app.email_aanmeld_codes WHERE verloopt_op < now() - interval '24 hours'"),
    pool.query("DELETE FROM app.email_wachtrij WHERE aangemaakt_op < now() - interval '30 days' AND status IN ('verzonden', 'mislukt', 'verlopen')"),
    pool.query('DELETE FROM app.email_code_blokkades WHERE handmatig_vereist = false AND geblokkeerd_tot < now()'),
    pool
      .query("UPDATE app.email_dkim_sleutels SET status = 'ingetrokken' WHERE status = 'verificatie_48u' AND behouden_tot IS NOT NULL AND behouden_tot <= now()")
      .catch(() => ({ rowCount: 0 })),
  ]);
  await pool.query('DELETE FROM app.email_registratie_blokkades WHERE geblokkeerd_tot < now()').catch(() => undefined);
  return {
    verwijderdeCodes: c.rowCount || 0,
    verwijderdeWachtrij: w.rowCount || 0,
    verwijderdeBlokkades: b.rowCount || 0,
    ingetrokkenDkim: d.rowCount || 0,
  };
}
