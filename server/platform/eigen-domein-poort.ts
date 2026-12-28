// DOMEIN-001, Віха 2, частина 2.3 — вхідний поріг власних доменів: tls-toestaan, mta-sts.txt і /__domein-kaart.js.
// DOMEIN-001, mijlpaal 2, deel 2.3 — toegangspoort voor eigen domeinen: tls-toestaan, mta-sts.txt en /__domein-kaart.js.
//
// Тут лише чисті рішення та сховище в пам'яті; читання бази й оновлення через LISTEN/NOTIFY — частина 2.5.
// Hier alleen zuivere beslissingen en een geheugenregister; databaselezing en LISTEN/NOTIFY volgen in deel 2.5.
//
// Безпека tls-toestaan (план, розділ 2.1, пункт 3) · Beveiliging van tls-toestaan:
//   1) сокет лише з 127.0.0.1 / ::1 / ::ffff:127.0.0.1 (порожня адреса НЕ рахується);
//      socket alleen vanaf loopback (een leeg adres telt NIET);
//   2) жодного заголовка тунелю cf-connecting-ip, cf-ray, x-forwarded-for (cloudflared теж приходить з локальної петлі);
//      geen tunnelkop cf-connecting-ip, cf-ray, x-forwarded-for (cloudflared komt ook via loopback binnen);
//   3) Host дорівнює 127.0.0.1:8080 або localhost:8080;
//   4) домен канонічний, не IP, не *.tarasevych.com, належить активному домену з підтвердженим TXT;
//      domein canoniek, geen IP, geen *.tarasevych.com, hoort bij een actief domein met bevestigde TXT;
//   5) обмеження: не більше 10 нових хостів на годину на користувача і 60 на сервер.
//      limiet: hoogstens 10 nieuwe hosts per uur per gebruiker en 60 per server.
// Будь-яка невідповідність = 403, і Caddy не звертається до Let's Encrypt. · Elke afwijking = 403.
import { canoniekDomein } from '../../shared/domein-idna';
import { bouwDomeinKaart, domeinKaartScript, type DomeinKaart, type EigenDomeinRij, type EigenDomeinRouteRij } from '../../shared/eigen-domeinen-model';

export const TLS_TOESTAAN_PAD = '/api/_intern/tls-toestaan';
export const DOMEIN_KAART_PAD = '/__domein-kaart.js';
export const MTA_STS_PAD = '/.well-known/mta-sts.txt';

const STRIKTE_LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOST_PATROON = /^(127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/;
const isToegestaneInterneHost = (ruweHost: unknown): boolean => {
  const h = String(ruweHost || '').trim().toLowerCase();
  const m = LOOPBACK_HOST_PATROON.exec(h);
  if (!m) return false;
  if (m[2] !== undefined) {
    const poort = Number(m[2]);
    return Number.isInteger(poort) && poort >= 1 && poort <= 65535;
  }
  return true;
};
const TUNNEL_KOPPEN = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'cf-ipcountry', 'cdn-loop'];

// ------------------------------------------------------------------------------------------------ сховище · register
export type MtaStsInstelling = { mta_sts_modus: 'uit' | 'testing' | 'enforce' | 'none'; mta_sts_mx: unknown; mta_sts_max_age: number };
export type RegisterInvoer = {
  domein: EigenDomeinRij & { id: string; user_id: string };
  routes: readonly EigenDomeinRouteRij[];
  mail?: MtaStsInstelling | null;
};
type HostItem = { domeinId: string; userId: string; basisAscii: string; soort: 'dienst' | 'mta-sts' };

/** Сховище активних доменів у пам'яті: хост → власник і карта. · Geheugenregister van actieve domeinen. */
export class EigenDomeinRegister {
  private hosts = new Map<string, HostItem>();
  private kaarten = new Map<string, DomeinKaart>();
  private mtaSts = new Map<string, MtaStsInstelling>();
  /** Помилки складання карт (без даних користувача) для діагностики. · Opbouwfouten voor diagnose. */
  fouten: Array<{ domeinId: string; code: string }> = [];

  /** Повна заміна вмісту (атомарно для читачів). · Volledige vervanging. */
  vervang(invoer: readonly RegisterInvoer[]): void {
    const hosts = new Map<string, HostItem>(), kaarten = new Map<string, DomeinKaart>(), mtaSts = new Map<string, MtaStsInstelling>();
    const fouten: Array<{ domeinId: string; code: string }> = [];
    for (const item of invoer) {
      const r = bouwDomeinKaart(item.domein, item.routes);
      if (!r.ok) { fouten.push({ domeinId: item.domein.id, code: r.fout.code }); continue; }
      const basis = r.kaart.basisAscii;
      kaarten.set(basis, r.kaart);
      for (const host of Object.keys(r.kaart.hosts)) if (!hosts.has(host)) hosts.set(host, { domeinId: item.domein.id, userId: item.domein.user_id, basisAscii: basis, soort: 'dienst' });
      if (item.mail && item.mail.mta_sts_modus !== 'uit') {
        mtaSts.set(basis, item.mail);
        hosts.set(`mta-sts.${basis}`, { domeinId: item.domein.id, userId: item.domein.user_id, basisAscii: basis, soort: 'mta-sts' });
      }
    }
    this.hosts = hosts; this.kaarten = kaarten; this.mtaSts = mtaSts; this.fouten = fouten;
  }

  zoek(host: string): HostItem | null {
    const h = canoniekDomein(String(host || '').split(':')[0]);
    return h.ok ? this.hosts.get(h.ascii) ?? null : null;
  }
  kaartVoor(host: string): DomeinKaart | null {
    const item = this.zoek(host);
    return item && item.soort === 'dienst' ? this.kaarten.get(item.basisAscii) ?? null : null;
  }
  mtaStsVoor(host: string): MtaStsInstelling | null {
    const item = this.zoek(host);
    return item && item.soort === 'mta-sts' ? this.mtaSts.get(item.basisAscii) ?? null : null;
  }
  /** Віха 3: контекст хоста служби для входу на власному домені. · Mijlpaal 3: hostcontext voor aanmelden. */
  contextVoor(host: string): { host: string; domeinId: string; userId: string; basisAscii: string; modus: DomeinKaart['modus'] } | null {
    const h = canoniekDomein(String(host || '').split(':')[0]);
    if (!h.ok) return null;
    const item = this.hosts.get(h.ascii);
    const kaart = item && item.soort === 'dienst' ? this.kaarten.get(item.basisAscii) : undefined;
    return item && kaart ? { host: h.ascii, domeinId: item.domeinId, userId: item.userId, basisAscii: item.basisAscii, modus: kaart.modus } : null;
  }
  get aantalHosts(): number { return this.hosts.size; }
}

// ------------------------------------------------------------------------------------------------ обмеження · limiet
/** Обмеження нових хостів: повторний запит того самого хоста протягом години не рахується. · Herhaling telt niet. */
export class UitgifteLimiet {
  private gezien = new Map<string, { userId: string; op: number }>();
  constructor(private perGebruiker = 10, private perServer = 60, private vensterMs = 3_600_000) {}
  probeer(host: string, userId: string, nu = Date.now()): boolean {
    for (const [h, v] of this.gezien) if (nu - v.op >= this.vensterMs) this.gezien.delete(h);
    if (this.gezien.has(host)) return true;
    if (this.gezien.size >= this.perServer) return false;
    let eigen = 0;
    for (const v of this.gezien.values()) if (v.userId === userId) eigen++;
    if (eigen >= this.perGebruiker) return false;
    this.gezien.set(host, { userId, op: nu });
    return true;
  }
}

// ------------------------------------------------------------------------------------------------ tls-toestaan
export type TlsVerzoek = { remoteAddress: string; headers: Readonly<Record<string, string | string[] | undefined>>; zoekParams: URLSearchParams; methode: string };
export type TlsBeslissing = { status: 200 | 403 | 405 | 429; code: string };

/**
 * Рішення для запиту Caddy «ask». vlagAan = загальний стан прапорця eigen-domeinen-v1 (вимкнено = завжди 403).
 * Beslissing voor het «ask»-verzoek van Caddy. Vlag uit = altijd 403.
 */
export function tlsToestaanBeslissing(v: TlsVerzoek, register: EigenDomeinRegister, limiet: UitgifteLimiet, vlagAan: boolean, nu = Date.now()): TlsBeslissing {
  if (v.methode !== 'GET') return { status: 405, code: 'METHODE' };
  if (!STRIKTE_LOOPBACK.has(String(v.remoteAddress || ''))) return { status: 403, code: 'NIET_LOKAAL' };
  for (const k of TUNNEL_KOPPEN) if (v.headers[k] !== undefined) return { status: 403, code: 'TUNNELKOP' };
  if (!isToegestaneInterneHost(v.headers.host)) return { status: 403, code: 'HOST' };
  if (!vlagAan) return { status: 403, code: 'VLAG_UIT' };
  const domein = canoniekDomein(v.zoekParams.get('domain') ?? '');
  if (!domein.ok) return { status: 403, code: domein.code };
  const item = register.zoek(domein.ascii);
  if (!item) return { status: 403, code: 'ONBEKEND_OF_NIET_BEVESTIGD' };
  if (!limiet.probeer(domein.ascii, item.userId, nu)) return { status: 429, code: 'LIMIET' };
  return { status: 200, code: 'OK' };
}

// ------------------------------------------------------------------------------------------------ mta-sts.txt
const MX_PATROON = /^(?:\*\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,58}[a-z0-9])$/;

/**
 * Текст політики MTA-STS (RFC 8461, розділ 3.2). null — політику не можна віддати (вимкнено або немає дійсних MX для enforce/testing).
 * Tekst van het MTA-STS-beleid. null als het beleid niet geleverd kan worden.
 */
export function mtaStsBeleid(instelling: MtaStsInstelling | null): string | null {
  if (!instelling || instelling.mta_sts_modus === 'uit') return null;
  const mx = (Array.isArray(instelling.mta_sts_mx) ? instelling.mta_sts_mx : [])
    .map((m) => String(m ?? '').trim().toLowerCase().replace(/\.$/, ''))
    .filter((m) => MX_PATROON.test(m));
  if (instelling.mta_sts_modus !== 'none' && mx.length === 0) return null;
  const maxAge = Math.min(31_557_600, Math.max(3600, Math.floor(Number(instelling.mta_sts_max_age) || 86_400)));
  const regels = ['version: STSv1', `mode: ${instelling.mta_sts_modus}`, ...mx.map((m) => `mx: ${m}`), `max_age: ${maxAge}`];
  return `${regels.join('\r\n')}\r\n`;
}

// ------------------------------------------------------------------------------------------------ відповіді · antwoorden
export type PoortAntwoord = { status: number; headers: Record<string, string>; body: string };

/** /__domein-kaart.js на системному домені: порожній коментар, поведінка без змін; ніколи не кешується на проксі Cloudflare. */
export const standaardKaartAntwoord = (): PoortAntwoord => ({
  status: 200,
  headers: {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Cache-Control': 'private, no-cache, must-revalidate',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
  },
  body: domeinKaartScript(null),
});

/**
 * Запит до власного домену (поза *.tarasevych.com). null — цей поріг запит не обробляє (далі діє чинна поведінка: 421).
 * Verzoek op een eigen domein. null = deze poort handelt het niet af (het bestaande gedrag, 421, blijft gelden).
 */
export function eigenDomeinAntwoord(host: string, pad: string, methode: string, register: EigenDomeinRegister, vlagAan: boolean): PoortAntwoord | null {
  if (!vlagAan) return null;
  if (methode !== 'GET' && methode !== 'HEAD') return null;
  if (pad === MTA_STS_PAD) {
    const tekst = mtaStsBeleid(register.mtaStsVoor(host));
    if (tekst === null) return null;
    // Без перенаправлень (RFC 8461, розділ 3.3). · Zonder doorverwijzing.
    return { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, body: methode === 'HEAD' ? '' : tekst };
  }
  if (pad === DOMEIN_KAART_PAD) {
    const kaart = register.kaartVoor(host);
    if (!kaart) return null;
    return {
      status: 200,
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'private, no-cache, must-revalidate',
        'CDN-Cache-Control': 'no-store',
        Vary: 'Host',
      },
      body: methode === 'HEAD' ? '' : domeinKaartScript(kaart),
    };
  }
  return null;
}
