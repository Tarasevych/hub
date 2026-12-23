// KLUIS-APPARAAT-001 + SLEUTEL-001 — розшифрування даних на місці (особистий і технічний простори),
// переміщуване компактне вікно та овальна капсула у стилі фонового завантаження, підтримка підпису ключем доступу (PRF),
// власного пароля й коду відновлення, значок налаштувань при єдиному активному способі та повна інтеграція з панеллю сповіщень.
import { useEffect, useId, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Fingerprint,
  GripVertical,
  KeyRound,
  Lock,
  LockOpen,
  MonitorSmartphone,
  Plus,
  RotateCcw,
  Settings,
  X,
} from 'lucide-react';
import { KLUIS_FOUT, KLUIS_TEKST, opmaakHerstelcode } from '../../shared/sleutelkluis';
import { isOndergeschiktAanMeldingencentrum, openMeldingenMetFocus, useOndergeschiktAanMeldingencentrum } from '../canoniek-meldingen';
import GeheimInvoer from '../geheim/GeheimInvoer';
import { verborgenVoorAi } from '../menselijke-actie';
import { apparaatBewaren, apparaatDeel, apparaatOpruimen } from './kluis-apparaat';
import { aanmeldOmslag, kanPrf, kekUitPrf, omslaan, omslagOpenen, passkeyMetPrf, type PrfAssertieOpties } from './sleutelkluis-client';
import { metHervat } from './stap-op';
import { begrensBandPlek, type BandPlek } from './uitrol-achtergrond-beheer';
import './kluis-poort.css';

type Lang = 'uk' | 'nl';
export type KluisContext = { service?: string; tabContext?: string; sourceOrigin?: string };
export type KluisWeergaveStand = 'weg' | 'paneel' | 'chip' | 'kaart';
type Post = (url: string, data: unknown) => Promise<{ data: any }>;
type Stand = {
  ruimte: 'prive' | 'technisch';
  stand: 'uit' | 'gesloten' | 'open';
  omslagen: {
    herstelcode: unknown | null;
    wachtwoord?: { aangemaaktOp: number; laatstGebruiktOp: number } | null;
    passkeys: Array<{ passkeyId: string; prf: boolean }>;
    apparaten?: Array<{ id: string; label: string }>;
  };
  passkeys?: Array<{ id: string; naam: string; gekoppeld: boolean }>;
  heeftWachtwoord?: boolean;
  wachtwoordOpent?: boolean;
  zonderOmslag?: boolean;
};

const P = '/api/owner/sleutelkluis';
const ONTHOUDEN_KEUZE = 'mr-kluis-apparaat-onthouden';
const KAART_PLEK_SLEUTEL = 'mr-kluis-kaart-plek:v1';
const CHIP_PLEK_SLEUTEL = 'mr-kluis-chip-plek:v1';
const NAAR_PANEEL_VOORVOEGSEL = 'mr-kluis-naar-paneel:';
const INSTELLINGEN_URL = 'https://id.tarasevych.com/aanmeldmethoden#aanmeldmethoden-sleutelkluis';
export const KLUIS_OPEN_GEBEURTENIS = 'mr-kluis-open';

const AUTO_VRAAG = 'mr-kluis-passkey-auto';
const autoGevraagd = () => { try { return sessionStorage.getItem(AUTO_VRAAG) === '1'; } catch { return true; } };
const zetAutoGevraagd = () => { try { sessionStorage.setItem(AUTO_VRAAG, '1'); } catch { /* нічого */ } };
const taal = (): Lang => (typeof document !== 'undefined' && document.documentElement?.lang === 'nl' ? 'nl' : 'uk');
const tr = (uk: string, nl: string) => (taal() === 'nl' ? nl : uk);
const leesKeuze = (): boolean => { try { return localStorage.getItem(ONTHOUDEN_KEUZE) !== '0'; } catch { return true; } };
const zetKeuze = (v: boolean) => { try { localStorage.setItem(ONTHOUDEN_KEUZE, v ? '1' : '0'); } catch { /* нічого */ } };

const isInPaneelGezet = (ruimte: 'prive' | 'technisch'): boolean => {
  try { return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(`${NAAR_PANEEL_VOORVOEGSEL}${ruimte}`) === '1'; } catch { return false; }
};
const zetInPaneelKeuze = (ruimte: 'prive' | 'technisch', aan: boolean): void => {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (aan) sessionStorage.setItem(`${NAAR_PANEEL_VOORVOEGSEL}${ruimte}`, '1');
    else sessionStorage.removeItem(`${NAAR_PANEEL_VOORVOEGSEL}${ruimte}`);
  } catch { /* приватний режим */ }
};

function leesPlek(sleutel: string, breedte: number, hoogte: number): BandPlek | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(sleutel);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BandPlek;
    if (!parsed || typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return null;
    if (typeof window === 'undefined') return parsed;
    return begrensBandPlek(parsed, window.innerWidth || 390, window.innerHeight || 800, breedte, hoogte);
  } catch {
    return null;
  }
}

function bewaarPlek(sleutel: string, plek: BandPlek | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (plek) sessionStorage.setItem(sleutel, JSON.stringify(plek));
    else sessionStorage.removeItem(sleutel);
  } catch { /* приватний режим */ }
}

const foutCode = (e: unknown): string => {
  const x = e as { name?: string; message?: string; response?: { data?: { error?: string } } };
  return String(x?.response?.data?.error || (x?.name && x.name !== 'Error' && x.name !== 'ApiError' ? x.name : '') || x?.message || '');
};
const foutTekst = (code: string): string => {
  const f = KLUIS_FOUT[code];
  if (f && (f.uk || f.nl)) return taal() === 'nl' ? f.nl : f.uk;
  if (code === 'NotAllowedError' || code === 'AbortError') return tr('Скасовано. Можна спробувати ще раз.', 'Geannuleerd. U kunt het opnieuw proberen.');
  if (code === 'RATE_LIMITED') return tr('Забагато спроб. Зачекайте кілька хвилин.', 'Te veel pogingen. Wacht een paar minuten.');
  return tr('Не вдалося розшифрувати. ', 'Ontsleutelen mislukt. ') + (code || tr('Немає зв’язку.', 'Geen verbinding.'));
};
const melden = (text: string, kind: 'success' | 'info' | 'warning', explain?: string) => {
  void import('../canoniek-meldingen').then(({ emitCanonicalNotice }) => emitCanonicalNotice({ text, kind, source: 'sleutelkluis', kanaal: 'beveiliging', subdomein: 'id', alleenPaneel: kind !== 'warning', topic: 'sleutelkluis|ontgrendelen', explain, dedupeSeconds: 30 })).catch(() => undefined);
};

// ------------------------------------------------------------------------------------------------ стан шлюзу розшифрування
let post: Post | null = null;
let ctx: KluisContext = {};
let lopend: Promise<boolean> | null = null;
let wachtOpMens: ((ok: boolean) => void) | null = null;
let afgewezen = 0;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
let zichtbaar: KluisWeergaveStand = 'weg';
let laatsteStand: Stand | null = null;
let teken: (() => void) | null = null;

const lichaam = (extra: Record<string, unknown> = {}) => ({ service: ctx.service, tabContext: ctx.tabContext, sourceOrigin: ctx.sourceOrigin, ...extra });
async function postNu(url: string, data: unknown) {
  if (!post) { const { api } = await import('./client'); post = (u, d) => api.post(u, d); }
  return post(url, data);
}

export function openKluisInstellingen(): void {
  void import('../tab-context').then((m) => m.bewaarTabOverdracht(ctx.tabContext)).catch(() => undefined);
  if (typeof window !== 'undefined') window.location.href = INSTELLINGEN_URL;
}

export async function openKluisKaart(c?: KluisContext): Promise<boolean> {
  if (laatsteStand?.ruimte) zetInPaneelKeuze(laatsteStand.ruimte, false);
  const ondergeschikt = isOndergeschiktAanMeldingencentrum();
  if (!c || (!c.service && !c.tabContext)) {
    if (ondergeschikt) {
      toon('paneel');
      openMeldingenMetFocus({ focusSignaalId: 'band:sleutelkluis', openOntgrendeling: true });
      return false;
    }
    toon('kaart');
    return false;
  }
  kluisContext(c);
  const gokRuimte: 'prive' | 'technisch' =
    c.service === 'admin' || c.service === 'mcp' || c.service === 'api' ? 'technisch' : 'prive';
  zetInPaneelKeuze(gokRuimte, false);
  if (!ondergeschikt && (zichtbaar === 'chip' || zichtbaar === 'paneel')) toon('kaart');
  return kluisGesloten(c, true);
}

/** Якщо користувач закрив панель сповіщень без розшифрування — завершуємо очікування без зависання виклику. */
export function meldeKluisPaneelGesloten(): void {
  if (!wachtOpMens) return;
  const w = wachtOpMens;
  wachtOpMens = null;
  w(false);
}

const synchKluisSignaal = (stand: KluisWeergaveStand) => {
  void import('../canoniek-meldingen').then(({ isOndergeschiktAanMeldingencentrum: isO, publiceerPaginaSignaal, verwijderPaginaSignaal }) => {
    if (stand === 'weg') {
      verwijderPaginaSignaal('band:sleutelkluis');
      return;
    }
    const ondergeschikt = isO();
    const ruimte = laatsteStand?.ruimte || (ctx.service === 'admin' || ctx.service === 'mcp' || ctx.service === 'api' ? 'technisch' : 'prive');
    const isTech = ruimte === 'technisch';
    const inPaneel = stand === 'paneel' || ondergeschikt;
    publiceerPaginaSignaal({
      id: 'band:sleutelkluis',
      bron: 'sleutelkluis',
      kanaal: 'beveiliging',
      subdomein: isTech ? 'admin' : 'id',
      ruimte,
      soort: 'sleutel_dicht',
      ernst: 'kritiek',
      titelUk: isTech ? 'Технічний простір: дані зашифровані' : 'Дані зараз зашифровані',
      titelNl: isTech ? 'Technische ruimte: gegevens zijn versleuteld' : 'Uw gegevens zijn nu versleuteld',
      berichtUk: inPaneel
        ? ondergeschikt
          ? 'Розшифрування прибрано сюди (у панель сповіщень), щоб не заважати роботі. Натисніть «Розшифрувати», щоб відкрити форму прямо тут.'
          : 'Вікно розшифрування прибрано сюди, щоб не заважати роботі. Натисніть «Розшифрувати», коли знадобляться захищені дані.'
        : 'Захищені розділи відкриються одразу після розшифрування ключем на місці або приєднання зручного способу.',
      berichtNl: inPaneel
        ? ondergeschikt
          ? 'Ontsleutelen is ondergebracht in het meldingenpaneel zodat het niet in de weg staat. Kies «Ontsleutelen» om het formulier hier direct te openen.'
          : 'Het ontsleutelvenster is hierheen verplaatst zodat het niet in de weg staat. Kies «Ontsleutelen» zodra u uw gegevens nodig hebt.'
        : 'Beschermde onderdelen openen meteen na ontsleutelen ter plaatse of het koppelen van een extra methode.',
      contextLabel: isTech ? 'technisch' : (ctx.service || 'sleutelkluis'),
      link: INSTELLINGEN_URL,
      acties: [
        {
          id: 'ontgrendel-kaart',
          labelUk: 'Розшифрувати',
          labelNl: 'Ontsleutelen',
          primair: true,
          sluitPaneel: !ondergeschikt,
          blijfBeschikbaar: true,
          uitvoer: () => {
            if (!ondergeschikt) void openKluisKaart();
          },
        },
        {
          id: 'kluis-instellingen',
          labelUk: 'Налаштування ⚙',
          labelNl: 'Instellingen ⚙',
          sluitPaneel: true,
          blijfBeschikbaar: true,
          uitvoer: () => openKluisInstellingen(),
        },
      ],
    });
  }).catch(() => undefined);
};

const toon = (stand: KluisWeergaveStand) => {
  zichtbaar = stand;
  synchKluisSignaal(stand);
  monteer();
  teken?.();
};

/** Context bijwerken (dienst + tabblad): de sleutelkluis-routes hebben dezelfde sessiegegevens nodig als de pagina. */
export function kluisContext(c: KluisContext) { if (c.service && c.tabContext) ctx = { ...ctx, ...c }; }

/** Stand ophalen; geeft null als de route niet beschikbaar is (afgemeld, geen rechten). */
async function standLezen(): Promise<Stand | null> {
  try { laatsteStand = (await postNu(`${P}/stand`, lichaam())).data as Stand; return laatsteStand; } catch { return null; }
}

/** Stil met het onthouden apparaat; true = open. */
async function stilMetApparaat(s: Stand): Promise<boolean> {
  const ids = (s.omslagen.apparaten || []).map((a) => a.id);
  await apparaatOpruimen(ids, s.ruimte);
  const deel = await apparaatDeel(ids, s.ruimte);
  if (!deel) return false;
  try {
    await postNu(`${P}/apparaat/ontgrendelen`, lichaam(deel));
    const label = s.omslagen.apparaten?.find((a) => a.id === deel.apparaatId)?.label || '';
    melden(tr('Дані розшифровано автоматично на цьому пристрої.', 'Gegevens automatisch ontsleuteld op dit apparaat.'), 'success',
      tr(`Цей оглядач${label ? ` (${label})` : ''} уже розшифровував ваші дані, тож повторний вхід чи оновлення сервера не вимагають ключа доступу. Забути пристрій можна в Налаштування → Способи входу → Шифрування моїх даних.`,
        `Deze browser${label ? ` (${label})` : ''} ontsleutelde uw gegevens al eerder, dus opnieuw aanmelden of een serverupdate vraagt geen passkey. Het apparaat vergeten kan bij Instellingen → Aanmeldmethoden → Versleuteling van mijn gegevens.`));
    return true;
  } catch { return false; }
}

function geopend(handmatig: boolean) {
  if (laatsteStand?.ruimte) zetInPaneelKeuze(laatsteStand.ruimte, false);
  const opnieuwNodig = afgewezen > 0;
  afgewezen = 0;
  const w = wachtOpMens; wachtOpMens = null; w?.(true);
  try { window.dispatchEvent(new CustomEvent(KLUIS_OPEN_GEBEURTENIS, { detail: { handmatig } })); } catch { /* geen venster */ }
  return opnieuwNodig;
}

/**
 * De kern: de sleutel is (volgens de server) dicht. Eén lopende afhandeling tegelijk; elk wachtend verzoek krijgt dezelfde uitkomst.
 * `wachten` = er wacht een verzoek (client.ts); zonder (vooraf bij het openen van een dienst) blijft het paneel-besluit gerespecteerd.
 */
export function kluisGesloten(c: KluisContext, wachten = true): Promise<boolean> {
  kluisContext(c);
  if (!ctx.service || !ctx.tabContext) return Promise.resolve(false);
  if (!lopend) {
    lopend = (async () => {
      const s = await standLezen();
      if (!s || s.stand === 'uit') { if (zichtbaar !== 'weg') toon('weg'); return false; }
      if (s.stand === 'open') { geopend(false); if (zichtbaar !== 'weg') toon('weg'); return true; }
      if (await stilMetApparaat(s)) { geopend(false); if (zichtbaar !== 'weg') toon('weg'); return true; }
      const ondergeschikt = isOndergeschiktAanMeldingencentrum();
      if (ondergeschikt) {
        toon('paneel');
        if (!wachten) return false;
        return new Promise<boolean>((ok) => {
          wachtOpMens = ok;
          openMeldingenMetFocus({ focusSignaalId: 'band:sleutelkluis', openOntgrendeling: true });
        });
      }
      // Якщо власник свідомо прибрав вікно в панель сповіщень у цій вкладці, фонові перевірки не викидають вікно знову на екран,
      // а підтримують активне сповіщення з кнопкою «Розшифрувати» у панелі сповіщень.
      if (isInPaneelGezet(s.ruimte)) {
        if (zichtbaar === 'weg') toon('paneel');
        else synchKluisSignaal(zichtbaar);
        return false;
      }
      return new Promise<boolean>((ok) => { wachtOpMens = ok; if (zichtbaar !== 'kaart' && zichtbaar !== 'chip') toon('kaart'); });
    })().finally(() => { lopend = null; });
  }
  const p = lopend;
  return wachten ? p.then((ok) => { if (!ok) afgewezen++; return ok; }) : p.then(() => false);
}

/** Vooraf (bij het openen van een dienst): stil proberen, anders de kaart of het paneelsignaal tonen; nooit een verzoek ophouden. */
export function kluisVoorbereiden(c: KluisContext): void { void kluisGesloten(c, false).catch(() => undefined); }

/** Een pagina meldt «dicht» zonder dat er iets herhaald kan worden (bv. {ok:false,fout:'SLEUTELKLUIS_GESLOTEN'} in een 200). */
export function kluisGeslotenGezien(c: KluisContext = {}): void { afgewezen++; kluisVoorbereiden(c); }

// ------------------------------------------------------------------------------------------------ вікно та овальна капсула
function monteer() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function' || !document.body) return;
  if (!host) { host = document.createElement('div'); host.className = 'kluis-poort-host'; document.body.appendChild(host); }
  if (!root) { root = createRoot(host); root.render(<KluisKaart />); }
}

export type KluisPaneelOntgrendelingProps = {
  lang?: Lang;
  inline?: boolean;
  onOntgrendeld?: () => void;
  onSluiten?: () => void;
  onMetaChange?: (meta: { klaar: { herladen: boolean; onthouden: boolean } | null; nieuweCode: string }) => void;
  knopRef?: React.RefObject<HTMLButtonElement | null>;
};

export function KluisPaneelOntgrendeling({
  lang,
  inline = true,
  onOntgrendeld,
  onSluiten,
  onMetaChange,
  knopRef,
}: KluisPaneelOntgrendelingProps) {
  const uid = useId();
  const effectieveTaal: Lang = lang === 'nl' || lang === 'uk' ? lang : taal();
  const lokaalTr = (uk: string, nl: string) => (effectieveTaal === 'nl' ? nl : uk);
  const [standVersie, setStandVersie] = useState(0);
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [code, setCode] = useState('');
  const [toonCode, setToonCode] = useState(false);
  const [wachtwoord, setWachtwoord] = useState('');
  const [toonWachtwoord, setToonWachtwoord] = useState(false);
  const [onthouden, setOnthouden] = useState(leesKeuze());
  const [nieuweCode, setNieuweCode] = useState('');
  const [bewaard, setBewaard] = useState(false);
  const [klaar, setKlaar] = useState<{ herladen: boolean; onthouden: boolean } | null>(null);
  const [gekoppeldNu, setGekoppeldNu] = useState('');
  const [meer, setMeer] = useState(false);
  const eigenKnopRef = useRef<HTMLButtonElement | null>(null);
  const actieveKnopRef = knopRef ?? eigenKnopRef;

  useEffect(() => {
    if (laatsteStand) return;
    let stop = false;
    void standLezen().then(() => {
      if (!stop) setStandVersie((v) => v + 1);
    });
    return () => { stop = true; };
  }, []);

  useEffect(() => {
    onMetaChange?.({ klaar, nieuweCode });
  }, [klaar, nieuweCode, onMetaChange]);

  void standVersie;
  const s = laatsteStand;
  const passkeys = (s?.omslagen.passkeys || []).filter((p) => p.prf !== false);
  const nietGekoppeldePasskeys = (s?.passkeys || []).filter((p) => !p.gekoppeld);
  const metPasskey = passkeys.length > 0 && kanPrf();
  const metWachtwoord = !!s?.omslagen?.wachtwoord && s?.wachtwoordOpent !== false;
  const metCode = !!s?.omslagen.herstelcode;
  const actieveOptiesAantal = Number(metPasskey) + Number(metWachtwoord) + Number(metCode);
  const slechtsEenOptie = actieveOptiesAantal === 1;
  const isTech = s?.ruimte === 'technisch';

  const naOpenen = async () => {
    let onthoudenGelukt = false;
    if (onthouden) {
      try {
        const r = (await postNu(`${P}/apparaat/onthouden`, lichaam())).data as { apparaatId: string; deel: string };
        onthoudenGelukt = await apparaatBewaren(r.apparaatId, s?.ruimte || 'prive', r.deel);
        if (!onthoudenGelukt) void postNu(`${P}/apparaat/vergeten`, lichaam({ apparaatId: r.apparaatId })).catch(() => undefined);
      } catch { onthoudenGelukt = false; }
    }
    await standLezen().catch(() => null);
    melden(lokaalTr('Дані розшифровано.', 'Gegevens ontsleuteld.'), 'success',
      onthoudenGelukt ? lokaalTr('Цей пристрій запам’ятано на 30 днів: повторний вхід і оновлення сервера більше не питатимуть ключ доступу.', 'Dit apparaat is 30 dagen onthouden: opnieuw aanmelden en serverupdates vragen geen passkey meer.')
        : lokaalTr('Ключ відкрито до виходу з облікового запису або перезапуску сервера.', 'De sleutel is open tot afmelden of een herstart van de server.'));
    const herladen = geopend(true);
    setKlaar({ herladen, onthouden: onthoudenGelukt });
  };

  const doe = async (naam: string, fn: () => Promise<void>, stil = false) => {
    setBezig(naam); setFout('');
    try { await fn(); } catch (e) { const c = foutCode(e); if (!(stil && (c === 'NotAllowedError' || c === 'AbortError' || c === 'SecurityError'))) setFout(foutTekst(c)); } finally { setBezig(''); }
  };

  const ontgrendelPasskey = (stil = false) => doe('passkey', async () => {
    const opt = (await postNu(`${P}/passkey/ontgrendelen/opties`, lichaam())).data as { uitdagingId: string; omslagen: Array<{ credentialId: string; envelop: string; aad: string; aanmeldAad?: string }>; publicKey: PrfAssertieOpties };
    const a = await passkeyMetPrf(opt.publicKey);
    if (!a.prf) { setFout(effectieveTaal === 'nl' ? KLUIS_TEKST.geenPrf.nl : KLUIS_TEKST.geenPrf.uk); setToonCode(true); return; }
    const omslag = opt.omslagen.find((x) => x.credentialId === a.credentialId);
    if (!omslag) throw Object.assign(new Error('SLEUTELKLUIS_PASSKEY_GEEN_OMSLAG'), { name: 'SLEUTELKLUIS_PASSKEY_GEEN_OMSLAG' });
    const dek = await omslagOpenen(await kekUitPrf(a.prf), omslag.envelop, omslag.aad);
    const { prf: _p, prf2, ...assertie } = a;
    // KLUIS-AANMELDEN: dezelfde aanraking leverde ook de PRF met het aanmeldzout → voortaan opent de aanmelding met deze passkey de gegevens zelf.
    const aanmeldEnvelop = await aanmeldOmslag(prf2, dek, omslag.aanmeldAad);
    await postNu(`${P}/passkey/ontgrendelen`, lichaam({ uitdagingId: opt.uitdagingId, assertie, dek, ...(aanmeldEnvelop ? { aanmeldEnvelop } : {}) }));
    await naOpenen();
  }, stil);

  const ontgrendelWachtwoord = () => doe('wachtwoord', async () => {
    await postNu(`${P}/ontgrendelen/wachtwoord`, lichaam({ wachtwoord }));
    setWachtwoord(''); setToonWachtwoord(false);
    await naOpenen();
  });

  const ontgrendelCode = () => doe('code', async () => {
    const r = (await postNu(`${P}/ontgrendelen/herstelcode`, lichaam({ code }))).data as { herstelcode: string };
    setCode(''); setToonCode(false);
    if (r.herstelcode) { setNieuweCode(r.herstelcode); setBewaard(false); }
    await naOpenen();
  });

  // Пряме підключення підпису ключем доступу для поточного (зокрема технічного) простору одразу після розшифрування кодом або паролем.
  const koppelPasskeyDirect = () => doe('koppel-passkey', async () => {
    const opt = (await metHervat({ actie: 'sleutelkluis' }, () => postNu(`${P}/passkey/koppelen/opties`, lichaam()))).data as {
      uitdagingId: string;
      dek: string;
      passkeys: Array<{ id: string; credentialId: string; naam: string; salt: string; aad: string; aanmeldAad?: string }>;
      publicKey: PrfAssertieOpties;
    };
    const a = await passkeyMetPrf(opt.publicKey);
    const { prf, prf2, ...assertie } = a;
    if (!prf) {
      await postNu(`${P}/passkey/koppelen`, lichaam({ uitdagingId: opt.uitdagingId, assertie, prfOndersteund: false }));
      setFout(effectieveTaal === 'nl' ? KLUIS_TEKST.geenPrf.nl : KLUIS_TEKST.geenPrf.uk);
      return;
    }
    const pk = opt.passkeys.find((x) => x.credentialId === a.credentialId);
    if (!pk) throw Object.assign(new Error('SLEUTELKLUIS_PASSKEY_ONBEKEND'), { name: 'SLEUTELKLUIS_PASSKEY_ONBEKEND' });
    const kek = await kekUitPrf(prf);
    const envelop = await omslaan(kek, opt.dek, pk.aad);
    if ((await omslagOpenen(kek, envelop, pk.aad)) !== opt.dek) {
      throw Object.assign(new Error('SLEUTELKLUIS_OMSLAG_ONGELDIG'), { name: 'SLEUTELKLUIS_OMSLAG_ONGELDIG' });
    }
    const aanmeldEnvelop = await aanmeldOmslag(prf2, opt.dek, pk.aanmeldAad);
    await postNu(`${P}/passkey/koppelen`, lichaam({ uitdagingId: opt.uitdagingId, assertie, salt: pk.salt, envelop, prfOndersteund: true, ...(aanmeldEnvelop ? { aanmeldEnvelop } : {}) }));
    await standLezen().catch(() => null);
    setGekoppeldNu(pk.naam);
  });

  // SEC-002 (geheimen-04): використаний код діє, доки людина не підтвердить збереження нового кнопкою «Готово».
  const naBevestigen = (verder: () => void) => {
    if (!nieuweCode) { verder(); return; }
    void doe('bevestigen', async () => { await postNu(`${P}/herstelcode/bevestigen`, lichaam()); setNieuweCode(''); setBewaard(false); verder(); });
  };

  const sluitNu = () => {
    setKlaar(null);
    setGekoppeldNu('');
    toon('weg');
    onOntgrendeld?.();
    onSluiten?.();
  };

  const kopieren = async () => { try { await navigator.clipboard.writeText(opmaakHerstelcode(nieuweCode)); } catch { setFout(lokaalTr('Не вдалося скопіювати. Завантажте файл.', 'Kopiëren lukte niet. Download het bestand.')); } };
  const downloaden = () => {
    const tekst = [lokaalTr('Mijn Ruimte — код відновлення ключа даних', 'Mijn Ruimte — herstelcode van de gegevenssleutel'), new Date().toLocaleString(effectieveTaal === 'nl' ? 'nl-BE' : 'uk-UA'), '', opmaakHerstelcode(nieuweCode), ''].join('\n');
    const url = URL.createObjectURL(new Blob([tekst], { type: 'text/plain;charset=utf-8' }));
    const el = document.createElement('a'); el.href = url; el.download = 'mijn-ruimte-sleutel-herstelcode.txt'; document.body.appendChild(el); el.click(); el.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const inhoud = (
    <>
      {!klaar && <>
        <div className='kluis-poort-knoppen'>
          {metPasskey && (
            <button
              ref={actieveKnopRef}
              type='button'
              className='kluis-poort-primair'
              disabled={!!bezig}
              onClick={() => void ontgrendelPasskey(false)}
              title={lokaalTr('Ваш ключ доступу відкриває ключ прямо в оглядачі; сервер ніколи не бачить таємницю ключа доступу.', 'Uw passkey opent de sleutel in de browser zelf; de server ziet het geheim van de passkey nooit.')}
            >
              <Fingerprint aria-hidden='true' />
              <span>{bezig === 'passkey' ? lokaalTr('Чекаємо на ключ доступу…', 'Wachten op passkey…') : lokaalTr('Підпис ключем доступу', 'Passkey-ondertekening')}</span>
            </button>
          )}
          {metWachtwoord && (
            <button
              ref={!metPasskey ? actieveKnopRef : undefined}
              type='button'
              className={metPasskey ? 'kluis-poort-tweede' : 'kluis-poort-primair'}
              disabled={!!bezig}
              aria-expanded={toonWachtwoord}
              onClick={() => { setToonWachtwoord((v) => !v); setToonCode(false); }}
              title={lokaalTr('Розшифрувати ключ цього простору вашим паролем облікового запису.', 'De sleutel van deze ruimte ontsleutelen met uw accountwachtwoord.')}
            >
              <KeyRound aria-hidden='true' />
              <span>{lokaalTr('Пароль', 'Wachtwoord')}</span>
            </button>
          )}
          {metCode && (
            <button
              ref={!metPasskey && !metWachtwoord ? actieveKnopRef : undefined}
              type='button'
              className={metPasskey || metWachtwoord ? 'kluis-poort-tweede' : 'kluis-poort-primair'}
              disabled={!!bezig}
              aria-expanded={toonCode}
              onClick={() => { setToonCode((v) => !v); setToonWachtwoord(false); }}
              title={lokaalTr('Код із 20 символів, який ви зберегли при ввімкненні шифрування. Після використання він заміниться новим.', 'De code van 20 tekens die u bewaarde bij het inschakelen. Na gebruik wordt hij vervangen door een nieuwe.')}
            >
              <KeyRound aria-hidden='true' />
              <span>{lokaalTr('Код відновлення', 'Herstelcode')}</span>
            </button>
          )}
          {slechtsEenOptie && (
            <button
              type='button'
              className='kluis-poort-tweede kluis-poort-instellingen-pil'
              data-kluis-enkele-optie-instellingen='1'
              disabled={!!bezig}
              onClick={openKluisInstellingen}
              title={lokaalTr('Відкрити налаштування шифрування цього простору, щоб підключити підпис ключем доступу або пароль.', 'Open de versleutelingsinstellingen van deze ruimte om passkey-ondertekening of een wachtwoord te koppelen.')}
            >
              <Settings aria-hidden='true' />
              <span>{lokaalTr('Інші способи (підпис / пароль)', 'Andere methoden (passkey / wachtwoord)')}</span>
            </button>
          )}
          {actieveOptiesAantal === 0 && (
            <p className='kluis-poort-fout'>
              {lokaalTr('Для цього простору ще немає приєднаного способу відкриття ключа в оглядачі. Натисніть «Налаштування».', 'Voor deze ruimte is er nog geen gekoppelde manier om de sleutel in de browser te openen. Gebruik «Instellingen».')}
            </p>
          )}
        </div>

        {slechtsEenOptie && (
          <p className='kluis-poort-enkele-hint' data-kluis-enkele-hint='1'>
            {isTech && (nietGekoppeldePasskeys.length > 0 || s?.heeftWachtwoord)
              ? lokaalTr('У технічному просторі окремий ключ шифрування: ваш ключ доступу чи пароль ще не приєднані до нього. Розшифруйте кодом зараз (одразу після цього підпис можна підключити тут в один дотик) або відкрийте налаштування ⚙.', 'De technische ruimte heeft een eigen versleutelingssleutel: uw passkey of wachtwoord is hier nog niet aan gekoppeld. Ontsleutel nu met de herstelcode (daarna koppelt u de passkey hier met één tik) of open de instellingen ⚙.')
              : lokaalTr('Зараз для цього простору активний лише один спосіб розшифрування. Додати підпис ключем доступу або пароль можна за кнопкою налаштувань ⚙.', 'Voor deze ruimte is nu slechts één ontsleutelmethode actief. Een passkey of wachtwoord toevoegen kan via de instellingenknop ⚙.')}
          </p>
        )}

        {toonWachtwoord && (
          <form className='kluis-poort-code' data-kluis-poort-wachtwoord-form='1' onSubmit={(e) => { e.preventDefault(); void ontgrendelWachtwoord(); }}>
            <div className='kluis-poort-wachtwoord-veld'>
              <GeheimInvoer
                lang={effectieveTaal}
                soort='kluis-poort-wachtwoord'
                value={wachtwoord}
                onChange={setWachtwoord}
                autoFocus
                placeholder={lokaalTr('Ваш пароль облікового запису', 'Uw accountwachtwoord')}
              />
            </div>
            <button type='submit' className='kluis-poort-primair' disabled={!!bezig || wachtwoord.trim().length < 8}>
              <LockOpen aria-hidden='true' />
              <span>{bezig === 'wachtwoord' ? lokaalTr('Перевіряємо…', 'Controleren…') : lokaalTr('Розшифрувати', 'Ontsleutelen')}</span>
            </button>
          </form>
        )}

        {toonCode && (
          <form className='kluis-poort-code' onSubmit={(e) => { e.preventDefault(); void ontgrendelCode(); }}>
            <input id={`${uid}-herstelcode`} name='kluisPoortHerstelcode' type='text' autoComplete='off' spellCheck={false} autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder='XXXX-XXXX-XXXX-XXXX-XXXX' aria-label={lokaalTr('Код відновлення', 'Herstelcode')} />
            <button type='submit' className='kluis-poort-primair' disabled={!!bezig || code.replace(/[^A-Za-z2-9]/g, '').length < 20}>
              <LockOpen aria-hidden='true' />
              <span>{bezig === 'code' ? lokaalTr('Перевіряємо…', 'Controleren…') : lokaalTr('Розшифрувати', 'Ontsleutelen')}</span>
            </button>
          </form>
        )}

        <label className='kluis-poort-onthoud' htmlFor={`${uid}-onthoud-apparaat`} title={lokaalTr('Оглядач збереже свою половину ключа (неекспортовану), сервер — другу. Окремо жодна не відкриває дані. Діє 30 днів без використання (не довше 90), забути можна в налаштуваннях; «Вийти всюди» забуває всі пристрої.',
          'De browser bewaart zijn helft van de sleutel (niet-exporteerbaar), de server de andere. Apart opent geen van beide iets. Geldt 30 dagen zonder gebruik (hoogstens 90); vergeten kan in de instellingen; «Overal afmelden» vergeet alle apparaten.')}>
          <input id={`${uid}-onthoud-apparaat`} name='kluisPoortOnthoudApparaat' type='checkbox' checked={onthouden} onChange={(e) => { setOnthouden(e.target.checked); zetKeuze(e.target.checked); }} />
          <MonitorSmartphone aria-hidden='true' />
          <span>{lokaalTr('Пам’ятати цей пристрій: після повторного входу й оновлень розшифровувати самостійно', 'Dit apparaat onthouden: na opnieuw aanmelden en updates vanzelf ontsleutelen')}</span>
        </label>

        <button type='button' className='kluis-poort-meer' aria-expanded={meer} onClick={() => setMeer((v) => !v)}>
          <ChevronDown aria-hidden='true' data-open={meer} />
          <span>{lokaalTr('Чому так і як додати інші способи розшифрування', 'Waarom dit en hoe extra ontsleutelmethoden toe te voegen')}</span>
        </button>
        {meer && (
          <div className='kluis-poort-uitleg'>
            <p>{lokaalTr('Особистий і технічний простори мають окремі ключі даних, які живуть у пам’яті сервера лише під час вашого сеансу. Тому ні адміністратор сервера, ні копія бази даних не можуть прочитати захищений вміст.', 'De persoonlijke en technische ruimte hebben elk een eigen gegevenssleutel die alleen tijdens uw sessie in het servergeheugen leeft. Daardoor kan noch een serverbeheerder, noch een databasekopie de beschermde inhoud lezen.')}</p>
            <p>{lokaalTr('Усе керування розшифруванням підпорядковане єдиній панелі сповіщень: коли панель зачиняється, форма ховається разом із нею, не перекриваючи сайт.', 'Al het ontsleutelen valt onder het meldingenpaneel: zodra u het paneel sluit, verdwijnt dit formulier mee zonder de site te bedekken.')}</p>
          </div>
        )}
        {fout && <p className='kluis-poort-fout' role='alert'>{fout}</p>}
      </>}

      {nieuweCode && (
        <div className='kluis-poort-nieuw' data-kluis-nieuwe-code>
          <strong>{lokaalTr('Збережіть новий код відновлення', 'Bewaar de nieuwe herstelcode')}</strong>
          <small>{lokaalTr('Новий показуємо лише зараз: без нього й без ключа доступу дані не відновити. Використаний код діятиме, доки ви не натиснете «Готово».', 'De nieuwe tonen we alleen nu: zonder hem én zonder passkey zijn de gegevens niet terug te halen. De gebruikte code blijft werken tot u op «Klaar» drukt.')}</small>
          <code {...verborgenVoorAi}>{opmaakHerstelcode(nieuweCode)}</code>
          <div className='kluis-poort-knoppen'>
            <button type='button' className='kluis-poort-tweede' onClick={downloaden}><Download aria-hidden='true' /><span>{lokaalTr('Завантажити', 'Downloaden')}</span></button>
            <button type='button' className='kluis-poort-tweede' onClick={() => void kopieren()}><Copy aria-hidden='true' /><span>{lokaalTr('Копіювати', 'Kopiëren')}</span></button>
          </div>
          <label className='kluis-poort-onthoud' htmlFor={`${uid}-code-bewaard`}><input id={`${uid}-code-bewaard`} name='kluisPoortCodeBewaard' type='checkbox' checked={bewaard} onChange={(e) => setBewaard(e.target.checked)} /><span>{lokaalTr('Код збережено', 'Ik heb de code bewaard')}</span></label>
          {klaar && fout && <p className='kluis-poort-fout' role='alert'>{fout}</p>}
        </div>
      )}

      {klaar && !gekoppeldNu && nietGekoppeldePasskeys.length > 0 && kanPrf() && (
        <div className='kluis-poort-koppel-snel' data-kluis-koppel-passkey-snel='1'>
          <small>
            {lokaalTr('Щоб наступного разу в цьому просторі не вводити код відновлення, приєднайте ваш ключ доступу (підпис) прямо зараз:', 'Koppel nu meteen uw passkey zodat u de volgende keer in deze ruimte geen herstelcode hoeft in te voeren:')}
          </small>
          <button type='button' className='kluis-poort-tweede' disabled={!!bezig} onClick={() => void koppelPasskeyDirect()}>
            <Plus aria-hidden='true' />
            <span>{bezig === 'koppel-passkey' ? lokaalTr('Підтвердьте на пристрої…', 'Bevestig op uw apparaat…') : lokaalTr('Приєднати підпис ключем доступу для цього простору', 'Passkey-ondertekening voor deze ruimte koppelen')}</span>
          </button>
        </div>
      )}
      {klaar && gekoppeldNu && (
        <p className='kluis-poort-succes' role='status'>
          {lokaalTr(`Підпис ключем доступу «${gekoppeldNu}» приєднано для цього простору.`, `Passkey «${gekoppeldNu}» is gekoppeld voor deze ruimte.`)}
        </p>
      )}

      {klaar && (
        <div className='kluis-poort-knoppen'>
          {klaar.herladen && <button type='button' className='kluis-poort-primair' disabled={(!!nieuweCode && !bewaard) || !!bezig} onClick={() => naBevestigen(() => location.reload())} title={lokaalTr('Частина сторінки вже показала «порожньо» до розшифрування; оновлення дочитає все.', 'Een deel van de pagina toonde al «leeg» vóór het ontsleutelen; herladen haalt alles op.')}><Check aria-hidden='true' /><span>{lokaalTr('Показати мої дані', 'Mijn gegevens tonen')}</span></button>}
          <button type='button' className={klaar.herladen ? 'kluis-poort-tweede' : 'kluis-poort-primair'} disabled={(!!nieuweCode && !bewaard) || !!bezig} onClick={() => naBevestigen(sluitNu)}><Check aria-hidden='true' /><span>{lokaalTr('Готово', 'Klaar')}</span></button>
        </div>
      )}
    </>
  );

  if (!inline) return inhoud;

  return (
    <div
      className='mel-kluis-inline-kader'
      data-qa-id='mel-kluis-inline-ontgrendeling'
      data-ruimte={s?.ruimte || (isTech ? 'technisch' : 'prive')}
    >
      <div className='mel-kluis-inline-kop'>
        <span className='mel-kluis-inline-titel'>
          {klaar ? <LockOpen aria-hidden='true' /> : <Lock aria-hidden='true' />}
          <strong>
            {klaar
              ? lokaalTr('Дані розшифровано', 'Gegevens ontsleuteld')
              : lokaalTr('Розшифрування на місці', 'Ter plaatse ontsleutelen')}
          </strong>
        </span>
        <button
          type='button'
          className='mel-kluis-inline-instellingen'
          data-kluis-instellingen-knop='1'
          onClick={openKluisInstellingen}
          aria-label={lokaalTr('Налаштування способів розшифрування', 'Ontsleutelmethoden instellen')}
          title={lokaalTr('Налаштувати способи розшифрування (ключ доступу, пароль, код відновлення)', 'Ontsleutelmethoden instellen (passkey, wachtwoord, herstelcode)')}
        >
          <Settings aria-hidden='true' />
        </button>
      </div>
      {inhoud}
    </div>
  );
}

function KluisKaart() {
  const [, setN] = useState(0);
  useEffect(() => { teken = () => setN((n) => n + 1); return () => { teken = null; }; }, []);
  const ondergeschikt = useOndergeschiktAanMeldingencentrum();
  const [kopMeta, setKopMeta] = useState<{ klaar: { herladen: boolean; onthouden: boolean } | null; nieuweCode: string }>({ klaar: null, nieuweCode: '' });

  const [kaartPlek, setKaartPlek] = useState<BandPlek | null>(() => leesPlek(KAART_PLEK_SLEUTEL, 420, 260));
  const [chipPlek, setChipPlek] = useState<BandPlek | null>(() => leesPlek(CHIP_PLEK_SLEUTEL, 260, 40));
  const [sleepActief, setSleepActief] = useState(false);

  const kaderRef = useRef<HTMLElement | null>(null);
  const knop = useRef<HTMLButtonElement | null>(null);
  const sleepRef = useRef<{
    soort: 'kaart' | 'chip';
    pointerId: number;
    startX: number;
    startY: number;
    basisX: number;
    basisY: number;
    bewogen: boolean;
  } | null>(null);
  const netGesleeptRef = useRef(false);

  useEffect(() => {
    if (zichtbaar === 'kaart' && !ondergeschikt) window.setTimeout(() => knop.current?.focus({ preventScroll: true }), 50);
  }, [zichtbaar, ondergeschikt]);

  // Утримуємо переміщену капсулу й картку у видимих межах екрана при зміні орієнтації чи розміру вікна.
  useEffect(() => {
    if (typeof window === 'undefined' || (!kaartPlek && !chipPlek)) return;
    const opResize = () => {
      const rect = kaderRef.current?.getBoundingClientRect();
      if (kaartPlek) setKaartPlek((h) => (h ? begrensBandPlek(h, window.innerWidth, window.innerHeight, rect?.width || 420, rect?.height || 260) : null));
      if (chipPlek) setChipPlek((h) => (h ? begrensBandPlek(h, window.innerWidth, window.innerHeight, rect?.width || 260, rect?.height || 40) : null));
    };
    window.addEventListener('resize', opResize);
    return () => window.removeEventListener('resize', opResize);
  }, [kaartPlek, chipPlek]);

  const s = laatsteStand;
  const isTech = s?.ruimte === 'technisch';

  if (ondergeschikt || zichtbaar === 'weg' || zichtbaar === 'paneel') return null;

  const startSlepen = (soort: 'kaart' | 'chip') => (e: React.PointerEvent<HTMLElement>) => {
    const doel = e.target as HTMLElement | null;
    if (doel?.closest('button, a, input, textarea, label') && !doel.closest('[data-kluis-greep]')) return;
    const el = kaderRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    sleepRef.current = {
      soort,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      basisX: rect.left,
      basisY: rect.top,
      bewogen: false,
    };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ігноруємо */ }
  };

  const beweegSlepen = (e: React.PointerEvent<HTMLElement>) => {
    const sl = sleepRef.current;
    if (!sl || sl.pointerId !== e.pointerId || typeof window === 'undefined') return;
    const dx = e.clientX - sl.startX;
    const dy = e.clientY - sl.startY;
    if (!sl.bewogen && Math.hypot(dx, dy) < 5) return;
    sl.bewogen = true;
    netGesleeptRef.current = true;
    setSleepActief(true);
    const rect = kaderRef.current?.getBoundingClientRect();
    const volgende = begrensBandPlek(
      { x: sl.basisX + dx, y: sl.basisY + dy },
      window.innerWidth,
      window.innerHeight,
      rect?.width || (sl.soort === 'chip' ? 260 : 420),
      rect?.height || (sl.soort === 'chip' ? 40 : 260),
    );
    if (sl.soort === 'chip') setChipPlek(volgende);
    else setKaartPlek(volgende);
  };

  const eindigSlepen = (e: React.PointerEvent<HTMLElement>) => {
    const sl = sleepRef.current;
    if (!sl || sl.pointerId !== e.pointerId) return;
    sleepRef.current = null;
    setSleepActief(false);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ігноруємо */ }
    if (sl.bewogen) {
      if (sl.soort === 'chip') bewaarPlek(CHIP_PLEK_SLEUTEL, chipPlek);
      else bewaarPlek(KAART_PLEK_SLEUTEL, kaartPlek);
      window.setTimeout(() => { netGesleeptRef.current = false; }, 120);
    } else {
      netGesleeptRef.current = false;
    }
  };

  const herstelPlek = (soort: 'kaart' | 'chip') => {
    if (soort === 'chip') { setChipPlek(null); bewaarPlek(CHIP_PLEK_SLEUTEL, null); }
    else { setKaartPlek(null); bewaarPlek(KAART_PLEK_SLEUTEL, null); }
  };

  const naarChip = () => { const w = wachtOpMens; wachtOpMens = null; w?.(false); toon('chip'); };
  const naarPaneel = () => {
    if (s?.ruimte) zetInPaneelKeuze(s.ruimte, true);
    const w = wachtOpMens; wachtOpMens = null; w?.(false);
    toon('paneel');
  };

  // Компактна переміщувана овальна капсула у стилі фонового завантаження (UitrolAchtergrondBand)
  if (zichtbaar === 'chip') {
    const chipStijl: React.CSSProperties | undefined = chipPlek
      ? { left: `${chipPlek.x}px`, top: `${chipPlek.y}px`, right: 'auto', bottom: 'auto' }
      : undefined;
    return (
      <div
        ref={(el) => { kaderRef.current = el; }}
        className='kluis-poort kluis-poort-chip'
        role='status'
        data-kluis-poort='chip'
        data-ruimte={s?.ruimte || 'prive'}
        data-sleep-actief={sleepActief ? 'ja' : 'nee'}
        data-eigen-plek={chipPlek ? 'ja' : 'nee'}
        style={chipStijl}
        onPointerDown={startSlepen('chip')}
        onPointerMove={beweegSlepen}
        onPointerUp={eindigSlepen}
        onPointerCancel={eindigSlepen}
      >
        <span
          className='kluis-poort-greep'
          data-kluis-greep='1'
          onDoubleClick={() => herstelPlek('chip')}
          title={tr('Перетягніть капсулу в зручне місце (подвійне натискання — повернути на місце)', 'Versleep de capsule naar een handige plek (dubbelklik = standaardplek)')}
          aria-hidden='true'
        >
          <GripVertical />
        </span>
        <button
          type='button'
          className='kluis-poort-chip-kern'
          onClick={() => { if (!netGesleeptRef.current) void openKluisKaart(); }}
          title={tr('Розгорнути вікно розшифрування', 'Ontsleutelvenster uitklappen')}
        >
          <Lock className='kluis-poort-chip-icoon' aria-hidden='true' />
          <span className='kluis-poort-chip-tekst'>
            {isTech ? tr('Технічні дані зашифровані', 'Technische gegevens versleuteld') : tr('Дані зашифровані', 'Gegevens versleuteld')}
          </span>
        </button>
        <button
          type='button'
          className='kluis-poort-chip-actie'
          onClick={() => { if (!netGesleeptRef.current) void openKluisKaart(); }}
          title={tr('Відкрити розшифрування тут на місці', 'Ontsleutelen ter plaatse openen')}
        >
          <LockOpen aria-hidden='true' />
          <span>{tr('Розшифрувати', 'Ontsleutelen')}</span>
        </button>
        {chipPlek && (
          <button
            type='button'
            className='kluis-poort-rond-knop'
            onClick={() => herstelPlek('chip')}
            aria-label={tr('Повернути капсулу на початкове місце', 'Capsule terugzetten op standaardplek')}
            title={tr('Повернути капсулу на початкове місце', 'Capsule terugzetten op standaardplek')}
          >
            <RotateCcw aria-hidden='true' />
          </button>
        )}
        <button
          type='button'
          className='kluis-poort-rond-knop is-sluit'
          data-kluis-chip-naar-paneel='1'
          onClick={naarPaneel}
          aria-label={tr('Прибрати з екрана в панель сповіщень', 'Van het scherm naar het meldingenpaneel verplaatsen')}
          title={tr('Повністю прибрати з екрана в панель сповіщень (розгорнути можна з дзвіночка сповіщень)', 'Volledig van het scherm naar het meldingenpaneel verplaatsen (weer openen via de meldingenbel)')}
        >
          <X aria-hidden='true' />
        </button>
      </div>
    );
  }

  const kaartStijl: React.CSSProperties | undefined = kaartPlek
    ? { left: `${kaartPlek.x}px`, top: `${kaartPlek.y}px`, right: 'auto', bottom: 'auto' }
    : undefined;

  return (
    <section
      ref={(el) => { kaderRef.current = el; }}
      className='kluis-poort kluis-poort-kaart'
      role='region'
      aria-labelledby='kluis-poort-titel'
      data-kluis-poort={kopMeta.klaar ? 'klaar' : 'kaart'}
      data-ruimte={s?.ruimte || 'prive'}
      data-sleep-actief={sleepActief ? 'ja' : 'nee'}
      data-eigen-plek={kaartPlek ? 'ja' : 'nee'}
      style={kaartStijl}
    >
      <div
        className='kluis-poort-kop'
        onPointerDown={startSlepen('kaart')}
        onPointerMove={beweegSlepen}
        onPointerUp={eindigSlepen}
        onPointerCancel={eindigSlepen}
      >
        <span
          className='kluis-poort-greep is-kaart'
          data-kluis-greep='1'
          onDoubleClick={() => herstelPlek('kaart')}
          title={tr('Перетягніть вікно за шапку в зручне місце (подвійне натискання — повернути)', 'Versleep het venster aan de kop naar een handige plek (dubbelklik = terugzetten)')}
          aria-hidden='true'
        >
          <GripVertical />
        </span>
        <span className='kluis-poort-icoon' data-open={!!kopMeta.klaar} aria-hidden='true'>{kopMeta.klaar ? <LockOpen /> : <Lock />}</span>
        <div className='kluis-poort-tekst'>
          <div className='kluis-poort-titel-rij'>
            <h2 id='kluis-poort-titel'>{kopMeta.klaar ? tr('Дані розшифровано', 'Gegevens ontsleuteld') : tr('Ваші дані зараз зашифровані', 'Uw gegevens zijn nu versleuteld')}</h2>
            <span className='kluis-poort-ruimte-pil' data-kluis-ruimte={s?.ruimte || 'prive'}>
              {isTech ? tr('Технічний простір', 'Technische ruimte') : tr('Особистий простір', 'Persoonlijke ruimte')}
            </span>
          </div>
          {!kopMeta.klaar && (
            <p>
              {isTech
                ? tr('Захищені технічні налаштування та ключі відкриються одразу після розшифрування тут або з панелі сповіщень.', 'Beschermde technische instellingen en sleutels openen meteen na ontsleutelen hier of vanuit het meldingenpaneel.')
                : tr('Пошта, хмара та інші захищені розділи відкриються одразу після розшифрування тут, без перезавантаження сторінки.', 'Mail, cloud en andere beschermde onderdelen openen meteen na ontsleutelen hier, zonder de pagina te herladen.')}
            </p>
          )}
          {kopMeta.klaar && (
            <p>
              {kopMeta.klaar.onthouden
                ? tr('Цей пристрій запам’ятано: наступного разу після входу чи оновлення дані розшифруються самі.', 'Dit apparaat is onthouden: na een volgende aanmelding of update worden de gegevens vanzelf ontsleuteld.')
                : tr('Ключ відкрито до виходу з облікового запису або перезапуску сервера.', 'De sleutel is open tot afmelden of een herstart van de server.')}
            </p>
          )}
        </div>
        <div className='kluis-poort-kop-acties'>
          {kaartPlek && (
            <button
              type='button'
              className='kluis-poort-rond-knop'
              onClick={() => herstelPlek('kaart')}
              aria-label={tr('Повернути вікно на початкове місце', 'Venster terugzetten op standaardplek')}
              title={tr('Повернути вікно на початкове місце', 'Venster terugzetten op standaardplek')}
            >
              <RotateCcw aria-hidden='true' />
            </button>
          )}
          <button
            type='button'
            className='kluis-poort-rond-knop is-instellingen'
            data-kluis-instellingen-knop='1'
            onClick={openKluisInstellingen}
            aria-label={tr('Налаштування способів розшифрування цього простору', 'Ontsleutelmethoden van deze ruimte instellen')}
            title={tr('Налаштувати способи розшифрування (підпис ключем доступу, пароль, код відновлення)', 'Ontsleutelmethoden instellen (passkey-ondertekening, wachtwoord, herstelcode)')}
          >
            <Settings aria-hidden='true' />
          </button>
          {!kopMeta.klaar && !kopMeta.nieuweCode && (
            <>
              <button
                type='button'
                className='kluis-poort-rond-knop'
                data-kluis-naar-chip='1'
                onClick={naarChip}
                aria-label={tr('Згорнути в компактну капсулу', 'Inklappen tot compacte capsule')}
                title={tr('Згорнути вікно в маленьку рухому капсулу внизу екрана', 'Venster inklappen tot een kleine verplaatsbare capsule onderaan')}
              >
                <ChevronDown aria-hidden='true' />
              </button>
              <button
                type='button'
                className='kluis-poort-rond-knop is-sluit'
                data-kluis-naar-paneel='1'
                onClick={naarPaneel}
                aria-label={tr('Прибрати в панель сповіщень', 'Verplaatsen naar meldingenpaneel')}
                title={tr('Повністю прибрати вікно з екрана в панель сповіщень (кнопка «Розшифрувати» чекатиме у дзвіночку)', 'Venster volledig van het scherm naar het meldingenpaneel verplaatsen (de knop «Ontsleutelen» blijft in de bel)')}
              >
                <X aria-hidden='true' />
              </button>
            </>
          )}
        </div>
      </div>

      <KluisPaneelOntgrendeling
        inline={false}
        lang={taal()}
        knopRef={knop}
        onMetaChange={setKopMeta}
      />
    </section>
  );
}

/** Alleen voor tests: de toestand terugzetten. */
export function kluisPoortReset() {
  lopend = null;
  wachtOpMens = null;
  afgewezen = 0;
  zichtbaar = 'weg';
  laatsteStand = null;
  ctx = {};
  post = null;
  zetInPaneelKeuze('prive', false);
  zetInPaneelKeuze('technisch', false);
}
export function kluisPoortTestPost(p: Post | null) { post = p; }
export function kluisPoortStandNu(): KluisWeergaveStand { return zichtbaar; }
