// UPD-010: поза-компонентний менеджер фонового завантаження та встановлення оновлень.
// Зберігає стан завантаження поза деревом React (перемикання вкладок у межах admin не обриває процес),
// синхронізує стан між вкладками через BroadcastChannel/localStorage і відстежує серверні процеси
// (завантаження з GitHub та встановлення root) на всіх піддоменах через POST /api/owner/uitrol/achtergrond.
import { useSyncExternalStore } from 'react';
import { api } from './client';
import { foutCode } from './webauthn';
import { naarBase64, type PakketInfo } from './tar-lezen';
import { isLeesfout, leesDeel, leesKop } from '../../shared/bestand-lezen';
import { bestandLeesfoutCode } from '../../shared/foutuitleg';
import { pakketBewarenNaUitkomst } from '../../shared/uitrol-hervatten';

const meldAfbreking = (context: Record<string, unknown>, payload: Record<string, unknown>) => {
  try {
    void fetch('/api/uitrol/poging/afgebroken', {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...context, ...payload }),
    }).catch(() => undefined);
  } catch { /* ігноруємо при закритті вкладки */ }
};

export type AchtergrondRun = {
  id: string;
  versie: string;
  staat: string;
  stap: string;
  sub: string;
  pct: number;
  uk: string;
  nl: string;
  gestart: string;
  bijgewerkt: string;
};

export type AchtergrondGithubBezig = {
  id: string;
  repo: string;
  tag: string;
  versie: string;
  assetNaam?: string;
  ontvangenBytes?: number;
  totaalBytes?: number;
  pct?: number | null;
  fase?: 'verbinden' | 'ophalen' | 'voorcontrole' | 'klaar' | 'geannuleerd' | 'fout' | string;
  substap?: string;
  substapUk?: string;
  substapNl?: string;
  gestartOp?: string;
  voorstelId?: string | null;
  uk: string;
  nl: string;
  bijgewerktOp: string;
};

export type GithubOvergangStaat = {
  actief: boolean;
  versie: string;
  knoop: 'vereisten' | 'upload' | 'controle' | 'goedkeuring';
  pct: number | null;
  titelUk: string;
  titelNl: string;
  detailUk: string;
  detailNl: string;
};

/**
 * Чиста функція безперервного живого стану під час завантаження та перевірки випуску з GitHub (Крок P46):
 * гарантує, що між натисканням кнопки «Завантажити», потоковим завантаженням, серверною перевіркою (voorcontrole)
 * та появою вікна схвалення passkey конвеєр 8 етапів і картка поступу ніколи не завмирають у «сірому» стані.
 */
export function bepaalGithubOvergangStaat(invoer: {
  busyGhStart: boolean;
  ghBezig: AchtergrondGithubBezig | null;
  overgangVersie: string;
  doelVersie: string;
  ghFout?: string;
}): GithubOvergangStaat {
  const { busyGhStart, ghBezig, overgangVersie, doelVersie, ghFout } = invoer;

  if (ghBezig) {
    const ver = ghBezig.versie || ghBezig.tag || doelVersie || overgangVersie || '';
    const pct = typeof ghBezig.pct === 'number'
      ? Math.max(0, Math.min(100, ghBezig.pct))
      : (ghBezig.totaalBytes && ghBezig.totaalBytes > 0
        ? Math.min(100, Math.round(((ghBezig.ontvangenBytes || 0) / ghBezig.totaalBytes) * 100))
        : null);
    const isVoorcontrole = ghBezig.fase === 'voorcontrole' || ghBezig.fase === 'klaar' || pct === 100;

    if (isVoorcontrole) {
      return {
        actief: true,
        versie: ver,
        knoop: 'controle',
        pct: 100,
        titelUk: `Архів ${ver} завантажено (100%) — сервер виконує перевірку сайту…`,
        titelNl: `Archief ${ver} opgehaald (100%) — server voert voorcontrole uit…`,
        detailUk: ghBezig.substapUk || ghBezig.uk || 'Розпакування архіву, звірка SHA-256, метаданих, маніфесту, міграцій та безпеки перед схваленням…',
        detailNl: ghBezig.substapNl || ghBezig.nl || 'Archief uitpakken, SHA-256, metadata, manifest, migraties en veiligheid controleren vóór goedkeuring…',
      };
    }

    const isVerbinden = ghBezig.fase === 'verbinden' || (pct === null || pct === 0) && !(ghBezig.ontvangenBytes && ghBezig.ontvangenBytes > 0);
    return {
      actief: true,
      versie: ver,
      knoop: isVerbinden ? 'vereisten' : 'upload',
      pct: pct ?? 0,
      titelUk: isVerbinden
        ? `Підготовка та з’єднання з GitHub Releases (${ver})…`
        : `Завантаження випуску ${ver} із GitHub (${pct ?? 0}%)…`,
      titelNl: isVerbinden
        ? `Voorbereiden en verbinden met GitHub Releases (${ver})…`
        : `Release ${ver} uit GitHub ophalen (${pct ?? 0}%)…`,
      detailUk: ghBezig.substapUk || ghBezig.uk || (pct !== null ? `Завантаження з GitHub ${pct}%` : 'З’єднання з GitHub…'),
      detailNl: ghBezig.substapNl || ghBezig.nl || (pct !== null ? `Ophalen uit GitHub ${pct}%` : 'Verbinden met GitHub…'),
    };
  }

  if (busyGhStart) {
    const ver = doelVersie || overgangVersie || '';
    return {
      actief: true,
      versie: ver,
      knoop: 'vereisten',
      pct: 0,
      titelUk: `Запуск отримання випуску ${ver} із GitHub…`,
      titelNl: `Ophalen van release ${ver} uit GitHub starten…`,
      detailUk: 'Перевірка повноважень та встановлення захищеного з’єднання з GitHub Releases…',
      detailNl: 'Rechten controleren en beveiligde verbinding met GitHub Releases opzetten…',
    };
  }

  if (overgangVersie && !ghFout) {
    return {
      actief: true,
      versie: overgangVersie,
      knoop: 'controle',
      pct: 100,
      titelUk: `Перевірку ${overgangVersie} завершено — відкриваємо схвалення ключем доступу…`,
      titelNl: `Voorcontrole van ${overgangVersie} voltooid — goedkeuring met passkey openen…`,
      detailUk: 'Сервер сформував пропозицію оновлення й підвантажує картку схвалення…',
      detailNl: 'De server heeft het updatevoorstel aangemaakt en laadt de goedkeuringskaart…',
    };
  }

  return {
    actief: false,
    versie: '',
    knoop: 'vereisten',
    pct: null,
    titelUk: '',
    titelNl: '',
    detailUk: '',
    detailNl: '',
  };
}

export type GithubReleaseOverzichtItem = {
  tag: string;
  versie: string;
  naam: string;
  assetNaam: string;
  assetBytes: number;
  gepubliceerdOp: string;
  rol: 'laatste' | 'tussen' | 'geinstalleerd' | 'ouder';
  voorstelId: string | null;
  voorstelStatus: string | null;
  uitkomstCode?: string | null;
  voorcontroleOk?: boolean | null;
  pakketAanwezig: boolean;
};

export type LaatsteGithubReleaseInfo = {
  ok: boolean;
  repo: string;
  tag: string;
  versie: string;
  naam: string;
  assetNaam: string;
  assetBytes: number;
  assetSha256: string;
  gepubliceerdOp: string;
  htmlUrl: string;
  bepalingBron: 'expliciete-tag' | 'lijst-versie' | 'latest';
  actieveVersie: string;
  isNieuwerDanActief: boolean;
  bestaandVoorstel: { id: string; status: string; bytes: number; ontvangen: number; pakketAanwezig: boolean; uitkomstCode?: string | null; voorcontroleOk?: boolean | null } | null;
  hervatOntvangst: { id: string; ontvangenBytes: number; totaalBytes: number; status: string } | null;
  uitgaven?: GithubReleaseOverzichtItem[];
};

export type GithubVersieActieStaat = {
  rol: 'laatste' | 'tussen' | 'geinstalleerd' | 'ouder';
  kanOphalen: boolean;
  kanHervattenZonderDownload: boolean;
  kanVerwijderenVanServer: boolean;
  blokkadeReden: '' | 'al-geinstalleerd' | 'al-op-server' | 'voorcontrole-mislukt' | 'ouder-dan-actief';
  uitlegUk: string;
  uitlegNl: string;
};

/**
 * Чиста функція розумного захисту розділу GitHub Releases (Крок P45):
 * визначає статус обраної версії (остання, проміжна, встановлена, старіша) та блокує повторне завантаження
 * вже встановленої або вже завантаженої на сервер версії з зрозумілим поясненням і послідовністю дій.
 */
export function bepaalGithubVersieActieStaat(invoer: {
  doelVersie: string;
  actieveVersie: string;
  hoogsteVersie: string;
  pakketAanwezigOpServer: boolean;
  voorstelStatus?: string | null;
  voorcontroleOk?: boolean | null;
  uitkomstCode?: string | null;
}): GithubVersieActieStaat {
  const doel = String(invoer.doelVersie || '').trim();
  const actief = String(invoer.actieveVersie || '').trim();
  const hoogste = String(invoer.hoogsteVersie || doel).trim();
  const opServer = Boolean(invoer.pakketAanwezigOpServer);

  const rol: GithubVersieActieStaat['rol'] =
    actief && doel === actief
      ? 'geinstalleerd'
      : doel === hoogste
        ? 'laatste'
        : !actief || doel > actief
          ? 'tussen'
          : 'ouder';

  if (rol === 'geinstalleerd') {
    return {
      rol,
      kanOphalen: false,
      kanHervattenZonderDownload: false,
      kanVerwijderenVanServer: opServer,
      blokkadeReden: 'al-geinstalleerd',
      uitlegUk: `Версія ${doel} уже встановлена й зараз працює на сервері. Повторно завантажувати її не потрібно — оберіть новіший або проміжний випуск.`,
      uitlegNl: `Versie ${doel} is al geïnstalleerd en draait nu op de server. Opnieuw ophalen is niet nodig — kies een nieuwere of tussentijdse uitgave.`,
    };
  }

  const hervatbaarNaTechnischeFout =
    opServer
    && invoer.voorcontroleOk !== false
    && Boolean(invoer.voorstelStatus && invoer.uitkomstCode)
    && pakketBewarenNaUitkomst(String(invoer.voorstelStatus), String(invoer.uitkomstCode));

  const voorstelMislukt = opServer && !hervatbaarNaTechnischeFout && (
    invoer.voorcontroleOk === false
    || invoer.voorstelStatus === 'afgebroken'
    || invoer.voorstelStatus === 'geweigerd'
    || invoer.voorstelStatus === 'mislukt'
  );
  if (voorstelMislukt) {
    return {
      rol,
      kanOphalen: false,
      kanHervattenZonderDownload: false,
      kanVerwijderenVanServer: true,
      blokkadeReden: 'voorcontrole-mislukt',
      uitlegUk: `Пакет версії ${doel} не пройшов передперевірку або був відхилений сервером. Встановлювати його не можна — видаліть архів із сервера, виправте причину та завантажте заново.`,
      uitlegNl: `Het pakket van versie ${doel} is niet door de voorcontrole gekomen of door de server afgewezen. Installeren is geblokkeerd — verwijder het archief van de server en haal een gecorrigeerde uitgave op.`,
    };
  }

  if (opServer) {
    return {
      rol,
      kanOphalen: false,
      kanHervattenZonderDownload: true,
      kanVerwijderenVanServer: true,
      blokkadeReden: 'al-op-server',
      uitlegUk: `Архів версії ${doel} уже завантажений на сервер. Використайте його одразу для схвалення без витрати трафіку, або спочатку видаліть збережений архів із сервера, якщо потрібно завантажити файл заново.`,
      uitlegNl: `Het archief van versie ${doel} staat al op de server. Gebruik het direct voor goedkeuring zonder extra dataverkeer, of verwijder eerst het bewaarde archief van de server als u het opnieuw wilt ophalen.`,
    };
  }

  if (rol === 'ouder') {
    return {
      rol,
      kanOphalen: false,
      kanHervattenZonderDownload: false,
      kanVerwijderenVanServer: false,
      blokkadeReden: 'ouder-dan-actief',
      uitlegUk: `Версія ${doel} старіша за встановлену на сервері (${actief}). Встановлювач відхилить старіший пакет — для повернення використовуйте розділ «Відкат».`,
      uitlegNl: `Versie ${doel} is ouder dan de geïnstalleerde versie op de server (${actief}). De installer weigert een ouder pakket — gebruik «Terugdraaien» voor herstel.`,
    };
  }

  return {
    rol,
    kanOphalen: true,
    kanHervattenZonderDownload: false,
    kanVerwijderenVanServer: false,
    blokkadeReden: '',
    uitlegUk: '',
    uitlegNl: '',
  };
}

export type AchtergrondServerStand = {
  nu: string;
  actieveVersie: string;
  run: AchtergrondRun | null;
  goedgekeurd: Array<{ id: string; versie: string; beslistOp: string; beslistDoor: string }>;
  lopendeUploads: Array<{ id: string; versie: string; bytes: number; ontvangen: number; pct: number; voorbereider: string; bijgewerktOp: string }>;
  githubBezig: AchtergrondGithubBezig[];
  wachtend: number;
  laatsteWachtendVersie: string;
};

export type LokaleUploadStaat = {
  bestand: File | null;
  soort: any;
  analyse: { info: PakketInfo; sha256: string } | null;
  bezigLezen: boolean;
  bezigUpload: boolean;
  voortgang: number | null;
  verzonden: number;
  grootte: number;
  nieuwId: string;
  versie: string;
  bestandNaam: string;
  voorstelId: string;
  serverCheck: any;
  leesfout: { code: string; procent: number | null; verstuurd: number } | null;
  hervatMeta: { bytes: number; naam: string } | null;
  melding: { ok: boolean; uk: string; nl: string } | null;
};

export type UitrolAchtergrondSnapshot = {
  lokaal: LokaleUploadStaat;
  externLokaal: null | { versie: string; bestandNaam: string; pct: number; verzonden: number; bytes: number; tijd: number };
  server: AchtergrondServerStand | null;
  ingeklapt: boolean;
  verborgenTot: number;
};

const KANAAL_NAAM = 'tsv:uitrol-achtergrond';
const OPSLAG_SLEUTEL = 'tsv:uitrol-achtergrond:v1';
const INGEKLAPT_SLEUTEL = 'tsv:uitrol-band-ingeklapt';
const HERSTEL_SESSIE_SLEUTEL = 'tsv:uitrol-herstel-sessie:v1';
const GEEN_HERHALING = ['STATUS_ONGELDIG', 'NIET_GEVONDEN', 'DATA_ONGELDIG', 'TE_VEEL_DATA', 'GEEN_VOORBEREIDER_GRANT', 'STUK_TE_GROOT'];
const WACHT = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export type UitrolHerstelSessie = {
  voorstelId: string;
  versie: string;
  bestandNaam: string;
  grootte: number;
  verzonden: number;
  voortgang: number;
  bezigUpload: boolean;
  opgeslagenOp: number;
};

export function leesUitrolHerstelSessie(): UitrolHerstelSessie | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(HERSTEL_SESSIE_SLEUTEL);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UitrolHerstelSessie;
    if (!parsed || typeof parsed.opgeslagenOp !== 'number') return null;
    if (Date.now() - parsed.opgeslagenOp > 6 * 60 * 60 * 1000) {
      sessionStorage.removeItem(HERSTEL_SESSIE_SLEUTEL);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function wisUitrolHerstelSessie(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(HERSTEL_SESSIE_SLEUTEL);
  } catch { /* приватний режим */ }
}

function leegLokaal(): LokaleUploadStaat {
  return {
    bestand: null,
    soort: null,
    analyse: null,
    bezigLezen: false,
    bezigUpload: false,
    voortgang: null,
    verzonden: 0,
    grootte: 0,
    nieuwId: '',
    versie: '',
    bestandNaam: '',
    voorstelId: '',
    serverCheck: null,
    leesfout: null,
    hervatMeta: null,
    melding: null,
  };
}

function leesIngeklapt(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(INGEKLAPT_SLEUTEL) === '1';
  } catch {
    return false;
  }
}

let snapshot: UitrolAchtergrondSnapshot = {
  lokaal: leegLokaal(),
  externLokaal: null,
  server: null,
  ingeklapt: leesIngeklapt(),
  verborgenTot: 0,
};

let uploadAfbreken = false;
let lokaleUploadAfbreker: (() => void) | null = null;
let lopendContext: Record<string, unknown> | null = null;
let kanaal: BroadcastChannel | null = null;
let listenersGeinstalleerd = false;
const luisteraars = new Set<() => void>();

function verwittig() {
  for (const fn of luisteraars) {
    try { fn(); } catch { /* ізольована помилка слухача */ }
  }
}

function zetSnapshot(patch: Partial<UitrolAchtergrondSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  verwittig();
}

export function zetLokaalDeel(patch: Partial<LokaleUploadStaat>) {
  snapshot = { ...snapshot, lokaal: { ...snapshot.lokaal, ...patch } };
  verwittig();
}

export function wisLokaleUpload() {
  uploadAfbreken = false;
  snapshot = { ...snapshot, lokaal: leegLokaal() };
  wisUitrolHerstelSessie();
  publiceerLokaalSignaal(null);
  verwittig();
}

export function registreerLokaleUploadAfbreker(fn: (() => void) | null) {
  lokaleUploadAfbreker = fn;
}

export function isUploadAfgebroken(): boolean {
  return uploadAfbreken;
}

export function vraagUploadAfbreken() {
  uploadAfbreken = true;
  try { lokaleUploadAfbreker?.(); } catch { /* ізольована помилка колбека */ }
}

export function zetBandIngeklapt(waarde: boolean) {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (waarde) sessionStorage.setItem(INGEKLAPT_SLEUTEL, '1');
      else sessionStorage.removeItem(INGEKLAPT_SLEUTEL);
    }
  } catch { /* приватний режим */ }
  zetSnapshot({ ingeklapt: waarde });
}

export function verbergBandEven(ms = 60_000) {
  zetSnapshot({ verborgenTot: Date.now() + ms });
}

export type BandPlek = { x: number; y: number };

export function begrensBandPlek(
  plek: BandPlek,
  vensterB: number,
  vensterH: number,
  bandB = 260,
  bandH = 44,
): BandPlek {
  const marge = 8;
  const maxB = Math.max(marge, vensterB - Math.min(bandB, vensterB - marge * 2) - marge);
  const maxH = Math.max(marge, vensterH - Math.min(bandH, vensterH - marge * 2) - marge);
  return {
    x: Math.round(Math.min(maxB, Math.max(marge, plek.x))),
    y: Math.round(Math.min(maxH, Math.max(marge, plek.y))),
  };
}

export function meldLokaleUploadVoortgang(
  data: null | { versie: string; bestandNaam: string; pct: number; verzonden: number; bytes: number },
) {
  zorgVoorLuisteraars();
  publiceerLokaalSignaal(data ? { ...data, tijd: Date.now() } : null);
}

function publiceerLokaalSignaal(data: UitrolAchtergrondSnapshot['externLokaal']) {
  if (typeof window === 'undefined') return;
  try {
    kanaal?.postMessage({ soort: 'lokaal', data });
  } catch { /* канал недоступний */ }
  try {
    if (data) localStorage.setItem(OPSLAG_SLEUTEL, JSON.stringify(data));
    else localStorage.removeItem(OPSLAG_SLEUTEL);
  } catch { /* сховище недоступне */ }
}

function leesExternLokaal(): UitrolAchtergrondSnapshot['externLokaal'] {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(OPSLAG_SLEUTEL);
    if (!raw) return null;
    const obj = JSON.parse(raw) as UitrolAchtergrondSnapshot['externLokaal'];
    if (!obj || typeof obj.tijd !== 'number' || Date.now() - obj.tijd > 15_000) return null;
    return obj;
  } catch {
    return null;
  }
}

function zorgVoorLuisteraars() {
  if (listenersGeinstalleerd || typeof window === 'undefined') return;
  listenersGeinstalleerd = true;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      kanaal = new BroadcastChannel(KANAAL_NAAM);
      kanaal.onmessage = (ev) => {
        const msg = ev.data as { soort?: string; data?: UitrolAchtergrondSnapshot['externLokaal'] } | null;
        if (msg?.soort === 'lokaal') {
          zetSnapshot({ externLokaal: msg.data || null });
        }
      };
    } catch {
      kanaal = null;
    }
  }

  window.addEventListener('storage', (ev) => {
    if (ev.key === OPSLAG_SLEUTEL) {
      zetSnapshot({ externLokaal: leesExternLokaal() });
    }
  });

  // Застерігаємо лише тоді, коли саме ця вкладка читає файл із диска.
  window.addEventListener('beforeunload', (ev) => {
    if (snapshot.lokaal.bezigUpload) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });

  window.addEventListener('pagehide', () => {
    const l = snapshot.lokaal;
    if (l.bestandNaam || l.voorstelId || l.bezigUpload) {
      try {
        if (typeof sessionStorage !== 'undefined') {
          const sessie: UitrolHerstelSessie = {
            voorstelId: l.voorstelId,
            versie: l.versie,
            bestandNaam: l.bestandNaam,
            grootte: l.grootte,
            verzonden: l.verzonden,
            voortgang: l.voortgang ?? 0,
            bezigUpload: l.bezigUpload,
            opgeslagenOp: Date.now(),
          };
          sessionStorage.setItem(HERSTEL_SESSIE_SLEUTEL, JSON.stringify(sessie));
        }
      } catch { /* приватний режим */ }
    }
    if (!l.bezigUpload || !lopendContext) return;
    meldAfbreking(lopendContext, {
      etappe: 'uploaden',
      code: '',
      voorstelId: l.voorstelId,
      versie: l.versie,
      sha256: l.analyse?.sha256 || '',
      bytes: l.grootte,
      verstuurd: l.verzonden,
      bestand: l.bestandNaam,
    });
    // UPD-012: не стираємо локальний сигнал при згортанні вкладки, щоб після повернення
    // з Telegram чи іншої програми стан відновлення залишався доступним.
  });
}

export function getUitrolAchtergrondSnapshot(): UitrolAchtergrondSnapshot {
  return snapshot;
}

export function abonneerUitrolAchtergrond(fn: () => void): () => void {
  zorgVoorLuisteraars();
  luisteraars.add(fn);
  return () => { luisteraars.delete(fn); };
}

export function useUitrolAchtergrond(): UitrolAchtergrondSnapshot {
  return useSyncExternalStore(
    abonneerUitrolAchtergrond,
    getUitrolAchtergrondSnapshot,
    getUitrolAchtergrondSnapshot,
  );
}

/** Визначає поточну службу за іменем вузла, щоб запит POST /api/owner/uitrol/achtergrond працював на всіх піддоменах. */
export function huidigeDienstUitHost(hostname: string): string {
  const h = String(hostname || '').toLowerCase();
  if (h.startsWith('admin.')) return 'admin';
  if (h.startsWith('mail.')) return 'mail';
  if (h.startsWith('ai.')) return 'ai';
  if (h.startsWith('cloud.')) return 'cloud';
  if (h.startsWith('id.')) return 'identity';
  if (h.startsWith('mcp.')) return 'mcp';
  if (h.startsWith('huis.')) return 'huis';
  if (h.startsWith('crm.')) return 'crm';
  if (h.startsWith('api.')) return 'api';
  if (h.startsWith('github.')) return 'github';
  return 'hub';
}

export function heeftActiefUitrolProces(s: UitrolAchtergrondSnapshot): boolean {
  if (s.lokaal.bezigUpload) return true;
  if (s.externLokaal && Date.now() - s.externLokaal.tijd <= 15_000) return true;
  const srv = s.server;
  if (!srv) return false;
  if (srv.run && srv.run.staat === 'bezig') return true;
  // Grok: hub.tarasevych.com, 22.11.2026: een onvolledig antwoord (oude server, proxy, proefomgeving) gaf
  // «Cannot read properties of undefined (reading 'length')» in elke pagina; ontbrekende lijsten tellen als leeg.
  if ((srv.goedgekeurd?.length ?? 0) > 0) return true;
  if ((srv.lopendeUploads?.length ?? 0) > 0) return true;
  if ((srv.githubBezig?.length ?? 0) > 0) return true;
  return false;
}

let pollStop = false;
let pollActief = false;
let pollTimer = 0;
let pollVerbodenTot = 0;
const POLL_VERBODEN_COOLDOWN_MS = 60_000;
let inVlucht: Promise<AchtergrondServerStand | null> | null = null;
let laatsteStandOp = 0;
const MIN_CACHE_MS = 30_000;

function eigenaarUitrolToegestaan(): boolean {
  if (typeof window === 'undefined') return false;
  const bootAuth = (globalThis as {
    __TSV_BOOTSTRAP_AUTH__?: { authorized?: boolean; isOwner?: boolean; uitrolAchtergrond?: boolean };
  }).__TSV_BOOTSTRAP_AUTH__;
  if (bootAuth) {
    return Boolean(bootAuth.authorized === true && (bootAuth.isOwner === true || bootAuth.uitrolAchtergrond === true));
  }
  const pres = (window as unknown as {
    __TSV_PRESENTATION__?: { session?: string; role?: string; uitrolAchtergrond?: boolean };
  }).__TSV_PRESENTATION__;
  if (!pres || pres.session === 'out') return false;
  if (pres.uitrolAchtergrond === false) return false;
  if (pres.role && pres.role !== 'owner') return false;
  return pres.uitrolAchtergrond === true || pres.role === 'owner';
}

export async function verversServerAchtergrondStand(forceer = false): Promise<AchtergrondServerStand | null> {
  if (typeof window === 'undefined') return null;
  if (!forceer && Date.now() < pollVerbodenTot) return null;
  if (forceer) pollVerbodenTot = 0;
  if (!eigenaarUitrolToegestaan()) return null;
  if (!forceer && !heeftActiefUitrolProces(snapshot) && snapshot.server && Date.now() - laatsteStandOp < MIN_CACHE_MS) {
    return snapshot.server;
  }
  if (inVlucht) return inVlucht;
  inVlucht = (async () => {
    try {
      const { ecosystemSessionLikely, ecosystemTabContext } = await import('../tab-context');
      const bootAuth = (globalThis as { __TSV_BOOTSTRAP_AUTH__?: { authorized?: boolean } }).__TSV_BOOTSTRAP_AUTH__;
      if ((!ecosystemSessionLikely() && bootAuth?.authorized !== true) || !eigenaarUitrolToegestaan()) return null;
      const service = huidigeDienstUitHost(window.location.hostname);
      const res = await api.post(
        '/api/owner/uitrol/achtergrond',
        { service, tabContext: ecosystemTabContext(), sourceOrigin: window.location.origin },
        { achtergrond: true },
      );
      const data = res.data as AchtergrondServerStand;
      pollVerbodenTot = 0;
      laatsteStandOp = Date.now();
      try {
        const { onthoudActieveUitrolFeit } = await import('./uitrol-feit');
        onthoudActieveUitrolFeit(data.run || null);
      } catch { /* ізольовано */ }
      zetSnapshot({ server: data, externLokaal: leesExternLokaal() });
      return data;
    } catch (e) {
      const status = Number((e as { status?: number; response?: { status?: number } })?.status || (e as { response?: { status?: number } })?.response?.status || 0);
      if (status === 401 || status === 403 || status === 404) {
        pollVerbodenTot = Date.now() + POLL_VERBODEN_COOLDOWN_MS;
        zetSnapshot({ server: null });
        return null;
      }
      return snapshot.server;
    } finally {
      inVlucht = null;
    }
  })();
  return inVlucht;
}

/** Запускає єдиний цикл фонового відстеження оновлень на поточній сторінці. */
export function startUitrolAchtergrondPolling(): () => void {
  zorgVoorLuisteraars();
  if (pollActief || typeof window === 'undefined') return () => undefined;
  pollActief = true;
  pollStop = false;
  pollVerbodenTot = 0;

  const magPollen = () => !pollStop && Date.now() >= pollVerbodenTot && eigenaarUitrolToegestaan();
  const plan = () => {
    if (pollStop || !eigenaarUitrolToegestaan()) return;
    const snel = heeftActiefUitrolProces(snapshot);
    const dienst = huidigeDienstUitHost(window.location.hostname);
    const heeftWachtend = (snapshot.server?.wachtend || 0) > 0;
    const wachtCooldown = Math.max(0, pollVerbodenTot - Date.now());
    const rustMs = dienst === 'admin' ? (document.hidden ? 90_000 : 45_000) : (heeftWachtend ? 90_000 : 300_000);
    const ms = Math.max(wachtCooldown, snel ? 4_000 : rustMs);
    window.clearTimeout(pollTimer);
    pollTimer = window.setTimeout(async () => {
      if (pollStop || !eigenaarUitrolToegestaan()) return;
      if (magPollen() && (!document.hidden || heeftActiefUitrolProces(snapshot))) {
        await verversServerAchtergrondStand();
      }
      plan();
    }, ms);
  };

  const opZicht = () => {
    if (!document.hidden && magPollen()) {
      window.clearTimeout(pollTimer);
      void verversServerAchtergrondStand().finally(plan);
    }
  };
  const opAuth = (ev?: Event) => {
    if (pollStop) return;
    pollVerbodenTot = 0;
    window.clearTimeout(pollTimer);
    if (eigenaarUitrolToegestaan()) {
      const forceer = ev?.type === 'tsv:canonical-auth-change';
      void verversServerAchtergrondStand(forceer).finally(plan);
    } else {
      zetSnapshot({ server: null });
    }
  };
  document.addEventListener('visibilitychange', opZicht);
  window.addEventListener('tsv:canonical-auth-change', opAuth);
  window.addEventListener('tsv:uitrol-auth', opAuth);
  if (eigenaarUitrolToegestaan()) {
    // UITROL-004: на самій сторінці admin.*/updates перший пріоритет має /api/owner/uitrol/overzicht,
    // тому відкладаємо стартове фонове опитування /achtergrond на 2,5 с, щоб не конкурувати за сервер під час завантаження.
    const opUpdatesPagina = huidigeDienstUitHost(window.location.hostname) === 'admin'
      && /^\/updates(?:\/|$)/.test(window.location.pathname)
      && !heeftActiefUitrolProces(snapshot);
    if (opUpdatesPagina) {
      pollTimer = window.setTimeout(() => {
        if (magPollen()) {
          void verversServerAchtergrondStand().finally(plan);
        }
      }, 2_500);
    } else {
      void verversServerAchtergrondStand().finally(plan);
    }
  }

  return () => {
    pollStop = true;
    pollActief = false;
    window.clearTimeout(pollTimer);
    document.removeEventListener('visibilitychange', opZicht);
    window.removeEventListener('tsv:canonical-auth-change', opAuth);
    window.removeEventListener('tsv:uitrol-auth', opAuth);
  };
}

async function stuurStuk(context: Record<string, unknown>, id: string, offset: number, deel: Uint8Array): Promise<number> {
  for (let poging = 1; ; poging++) {
    try {
      const r = (await api.post('/api/uitrol/voorstel/stuk', { ...context, id, offset, data: naarBase64(deel) })).data as { ontvangen: number };
      return Number(r.ontvangen);
    } catch (e) {
      const code = foutCode(e);
      if (code === 'OFFSET_ONJUIST') {
        const st = (await api.post('/api/uitrol/voorstel/status', { ...context, id })).data as { voorstellen: Array<{ id: string; ontvangen: number }> };
        const n = st.voorstellen.find((v) => v.id === id)?.ontvangen;
        if (typeof n === 'number') return n;
      }
      if (poging >= 5 || GEEN_HERHALING.includes(code)) throw e;
      await WACHT(1000 * 2 ** (poging - 1));
    }
  }
}

/**
 * Виконує завантаження вибраного .tar.gz поза життєвим циклом компонента Upload.
 * Якщо власник перемикається на іншу вкладку адмінки, цикл триває далі без обриву.
 */
export async function voerLokaleUploadUit(params: {
  lang: 'uk' | 'nl';
  context: Record<string, unknown>;
  bestand: File;
  analyse: { info: PakketInfo; sha256: string };
  maxStukLimiet: number;
  ikId: string;
  heeftEigenGrant: boolean;
  hervatbaar?: { id: string; ontvangen?: number } | null;
  onVoltooid?: (id: string) => void;
  onVernieuw?: () => Promise<void>;
}): Promise<{ ok: boolean; geannuleerd?: boolean; id?: string; uk: string; nl: string }> {
  zorgVoorLuisteraars();
  const { lang, context, bestand: f, analyse: a, maxStukLimiet, ikId, heeftEigenGrant, hervatbaar, onVoltooid, onVernieuw } = params;
  uploadAfbreken = false;
  lopendContext = context;
  zetLokaalDeel({
    bezigUpload: true,
    serverCheck: null,
    leesfout: null,
    melding: null,
    versie: a.info.versie,
    bestandNaam: f.name,
    grootte: f.size,
  });

  try {
    try {
      await leesKop(f, 512);
    } catch (e) {
      if (!isLeesfout(e)) throw e;
      const code = bestandLeesfoutCode(e);
      const procent = hervatbaar && f.size ? Math.round(((hervatbaar.ontvangen || 0) / f.size) * 100) : null;
      zetLokaalDeel({ leesfout: { code, procent, verstuurd: hervatbaar?.ontvangen || 0 } });
      meldAfbreking(context, { etappe: 'lezen', code, voorstelId: hervatbaar?.id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: hervatbaar?.ontvangen || 0, bestand: f.name });
      throw e;
    }

    // UITROL-003: сервер автоматично підтверджує право завантаження власника без проміжного step-up на /voorbereiders/toevoegen.
    void heeftEigenGrant;
    void ikId;
    void lang;

    let id: string;
    let offset: number;
    let maxStuk: number;
    if (hervatbaar) {
      id = hervatbaar.id;
      offset = hervatbaar.ontvangen || 0;
      maxStuk = maxStukLimiet;
    } else {
      let begin: { id: string; maxStuk: number };
      try {
        begin = (await api.post('/api/uitrol/voorstel/begin', {
          ...context,
          version: a.info.versie,
          bytes: f.size,
          sha256: a.sha256,
          commit: a.info.commit || undefined,
          changelog: a.info.samenvatting.slice(0, 8000),
          tests: a.info.tests ? { geslaagd: a.info.tests.geslaagd, mislukt: a.info.tests.mislukt, samenvatting: a.info.tests.samenvatting } : {},
        })).data as { id: string; maxStuk: number };
      } catch (e) {
        meldAfbreking(context, { etappe: 'begin', code: foutCode(e) || '', versie: a.info.versie, sha256: a.sha256, bytes: f.size, bestand: f.name });
        throw e;
      }
      id = begin.id;
      offset = 0;
      maxStuk = begin.maxStuk || maxStukLimiet;
    }

    const stuk = Math.min(maxStuk, maxStukLimiet);
    const startPct = f.size > 0 ? Math.round((offset / f.size) * 100) : 0;
    zetLokaalDeel({ voorstelId: id, voortgang: startPct, verzonden: offset });
    publiceerLokaalSignaal({ versie: a.info.versie, bestandNaam: f.name, pct: startPct, verzonden: offset, bytes: f.size, tijd: Date.now() });

    while (offset < f.size) {
      let deel: Uint8Array;
      try {
        deel = await leesDeel(f, offset, Math.min(f.size, offset + stuk));
      } catch (e) {
        if (!isLeesfout(e)) throw e;
        const code = bestandLeesfoutCode(e);
        zetLokaalDeel({ leesfout: { code, procent: Math.round((offset / f.size) * 100), verstuurd: offset } });
        await onVernieuw?.();
        meldAfbreking(context, { etappe: 'uploaden', code, voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name });
        throw e;
      }

      if (uploadAfbreken) {
        uploadAfbreken = false;
        const pct = Math.round((offset / f.size) * 100);
        meldAfbreking(context, { etappe: 'uploaden', code: 'GEANNULEERD', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name });
        try { await api.post('/api/uitrol/voorstel/annuleren', { ...context, id }); } catch { /* сервер прибере сам */ }
        wisLokaleUpload();
        await onVernieuw?.();
        return {
          ok: true,
          geannuleerd: true,
          uk: `Завантаження ${a.info.versie} скасовано на ${pct} %. На сервері нічого не лишилося.`,
          nl: `Upload van ${a.info.versie} geannuleerd bij ${pct} %. Er bleef niets op de server achter.`,
        };
      }

      try {
        offset = await stuurStuk(context, id, offset, deel);
      } catch (e) {
        meldAfbreking(context, { etappe: 'uploaden', code: foutCode(e) || '', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name });
        await onVernieuw?.();
        throw new Error(`UPLOAD_ONDERBROKEN|${foutCode(e) || 'ONBEKEND'}|${Math.round((offset / f.size) * 100)}`);
      }

      const pct = Math.round((offset / f.size) * 100);
      zetLokaalDeel({ voortgang: pct, verzonden: offset });
      publiceerLokaalSignaal({ versie: a.info.versie, bestandNaam: f.name, pct, verzonden: offset, bytes: f.size, tijd: Date.now() });
    }

    let kl: { status: string; voorcontrole?: unknown };
    try {
      kl = (await api.post('/api/uitrol/voorstel/klaar', { ...context, id })).data as { status: string; voorcontrole?: unknown };
    } catch (e) {
      meldAfbreking(context, { etappe: 'klaar', code: foutCode(e) || '', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: f.size, bestand: f.name });
      throw e;
    }

    if (kl.status === 'afgebroken') {
      zetLokaalDeel({ serverCheck: kl.voorcontrole || null });
      meldAfbreking(context, { etappe: 'voorcontrole', code: 'VOORCONTROLE_MISLUKT', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: f.size, bestand: f.name });
      await onVernieuw?.();
      throw new Error('VOORCONTROLE_MISLUKT');
    }

    const okMelding = {
      ok: true,
      uk: `Пакет ${a.info.versie} завантажено й перевірено сайтом. Він нічого не встановлює, доки ви не схвалите його ключ доступу.`,
      nl: `Pakket ${a.info.versie} geüpload en door de site gecontroleerd. Het installeert niets tot u het met uw passkey goedkeurt.`,
    };
    zetLokaalDeel({ nieuwId: id, melding: okMelding });
    onVoltooid?.(id);
    await onVernieuw?.();
    void verversServerAchtergrondStand();
    return { ok: true, id, uk: okMelding.uk, nl: okMelding.nl };
  } finally {
    lopendContext = null;
    zetLokaalDeel({ bezigUpload: false, voortgang: null });
    publiceerLokaalSignaal(null);
  }
}

/** Запускає серверне фонове завантаження випуску з GitHub (триває на сервері навіть після переходу на інший піддомен). */
export async function startGithubAchtergrondUpload(
  context: Record<string, unknown>,
  invoer: { repo?: string; tag?: string; hervatOntvangstId?: string },
): Promise<{ ok: boolean; ontvangstId?: string; repo?: string; tag?: string }> {
  const res = await api.post('/api/owner/uitrol/github/ophalen', {
    ...context,
    repo: invoer.repo?.trim() || undefined,
    tag: invoer.tag?.trim() || undefined,
    hervatOntvangstId: invoer.hervatOntvangstId?.trim() || undefined,
    achtergrond: true,
  });
  void verversServerAchtergrondStand(true);
  return res.data as { ok: boolean; ontvangstId?: string; repo?: string; tag?: string };
}

/** Отримує попередню інформацію про визначений останній (або вказаний за міткою) випуск на GitHub ДО початку завантаження. */
export async function haalLaatsteGithubReleaseClient(
  context: Record<string, unknown>,
  invoer?: { repo?: string; tag?: string; forceer?: boolean },
): Promise<LaatsteGithubReleaseInfo> {
  const res = await api.post('/api/owner/uitrol/github/laatste', {
    ...context,
    repo: invoer?.repo?.trim() || undefined,
    tag: invoer?.tag?.trim() || undefined,
    ...(invoer?.forceer ? { forceer: true } : {}),
  });
  return res.data as LaatsteGithubReleaseInfo;
}

/** Скасовує (або призупиняє зі збереженням .deel для продовження з місця зупинки) активне завантаження з GitHub. */
export async function annuleerGithubAchtergrondUpload(
  context: Record<string, unknown>,
  invoer?: { ontvangstId?: string; wisDeel?: boolean },
): Promise<{ ok: boolean; geannuleerd: Array<{ ontvangstId: string; tag: string; versie: string; pct: number; ontvangenBytes: number; totaalBytes: number }> }> {
  const res = await api.post('/api/owner/uitrol/github/annuleren', {
    ...context,
    ontvangstId: invoer?.ontvangstId?.trim() || undefined,
    wisDeel: invoer?.wisDeel === true,
  });
  void verversServerAchtergrondStand();
  return res.data as { ok: boolean; geannuleerd: Array<{ ontvangstId: string; tag: string; versie: string; pct: number; ontvangenBytes: number; totaalBytes: number }> };
}

/** UITROL-005 (Б1): завжди віддавати пріоритет свіжій actieveVersie сервера перед застарілим кешем ghLaatste. */
export function kiesActieveUitrolVersie(actieveVersie?: string | null, ghActieveVersie?: string | null): string {
  const live = String(actieveVersie || '').trim();
  if (live) return live;
  return String(ghActieveVersie || '').trim();
}

/** UITROL-005 (Б1): коли data.stand.versie оновилася після встановлення, Zijkant має перечитати /api/version. */
export function moetZijkantVersieHerladen(
  versieGevraagd: boolean,
  standVersie?: string | null,
  geladenVersie?: string | null,
  laatstGevraagdVoorVersie?: string | null,
): boolean {
  const stand = String(standVersie || '').trim();
  const geladen = String(geladenVersie || '').trim();
  const gevraagd = String(laatstGevraagdVoorVersie || '').trim();
  if (stand && geladen && stand !== geladen) return gevraagd !== stand;
  if (!versieGevraagd && stand) return false;
  if (!geladen) return gevraagd !== (stand || '__init__');
  return false;
}

