// Meldingen: gedeelde types, de levensduur van de pop-up, en het samenvoegen van herhalingen. Zuiver waar mogelijk, zodat de regels
// zonder browser getest kunnen worden (tests/eenheid/mededeling-ontdubbelen.test.ts).

import { useSyncExternalStore } from 'react';
import type { MeldingType } from '../shared/melding-typen';
import type { MeldingActie, MeldingBijlage, MeldingKanaal, MeldingPrioriteit, MeldingSubdomein } from '../shared/meldingen-ecosysteem/model';

export type CanonicalNoticeKind = 'info' | 'success' | 'warning' | 'error';
export type CanonicalNoticeAction = { label: string; onAction: () => void | Promise<void> };
export type CanonicalNoticeDetailIcon = 'scope' | 'query' | 'server' | 'provider' | 'results' | 'durable' | 'request' | 'saved' | 'cursor' | 'duration' | 'accounts' | 'error';
export type CanonicalNoticeDetail = { icon: CanonicalNoticeDetailIcon; label: string; value: string };
export type CanonicalNoticeSection = { title: string; items: CanonicalNoticeDetail[] };

export type CanonicalNoticeInput = {
  text: string;
  kind?: CanonicalNoticeKind;
  source?: string;
  action?: CanonicalNoticeAction;
  retain?: boolean;
  transient?: boolean;
  /** Зберегти в переліку сповіщень, але не відкривати загальне спливне вікно й не відтворювати звук. */
  alleenPaneel?: boolean;
  link?: { href: string; label: string };
  dedupeSeconds?: number;
  actionExpiresAt?: number;
  details?: CanonicalNoticeSection[];
  /** Початкова мітка часу події (мс від епохи), якщо відома зі сервера, щоб не підміняти часом відкриття вкладки. */
  createdAt?: number;
  /** Uitleg in gewone taal: wat de oorzaak is en wat de gebruiker nu kan doen. */
  explain?: string;
  /** Onderwerp van de actie (bv. dienst|soort|onderwerp). Een latere gelukte melding met hetzelfde onderwerp lost de eerdere mislukte op. */
  topic?: string;
  /** INTEG-001: over WIE of WAT het gaat (account, app, apparaat, bestand) — één korte regel boven de titel. Alleen wat de bron echt weet. */
  context?: string;
  /**
   * INTEG-001: bij een tijdelijke melding (activiteit, server) de id van dezelfde regel in het paneel («a:<id>», «s:<id>»): de pop-up
   * telt dan als gelezen voor die regel, en «Очистити» in de pop-up ruimt die regel op. Zonder dit verscheen de activiteit na de pop-up
   * nog eens als «нова» in het paneel.
   */
  meldingId?: string;
  /** Het type (voorkeuren per type) als de bron het al weet; anders volgt het uit `source` (shared/melding-soorten.ts typeVanBron). */
  type?: MeldingType;
  /** Voorbeeld uit «Типи сповіщень»: altijd tonen (geen samenvoegen), niet bewaren. */
  voorbeeld?: boolean;
  /** IDENTITEIT-015: altijd een eigen regel, nooit samenvoegen met een eerdere gelijke tekst (de samenvatting na de stille uren). */
  losseRegel?: boolean;
  /** Поля екосистеми сповіщень («застосунок у застосунку»): канал, піддомен, пріоритет, вкладення та інтерактивні дії. */
  kanaal?: MeldingKanaal;
  subdomein?: MeldingSubdomein;
  prioriteit?: MeldingPrioriteit;
  bijlagen?: MeldingBijlage[];
  acties?: MeldingActie[];
};

/* `ruimte` (20.10.2026): de gegevenslade van de melding zoals de server haar vaststelde ('prive' ook voor oude rijen zonder veld); ontbreekt het veld, dan beslist shared/meldingen-ruimte.ts op soort en link. */
export type CanonicalServerNotification = {
  id: string;
  kind: string;
  title: string;
  message: string;
  createdAt: number;
  read?: boolean;
  link?: string;
  ruimte?: 'prive' | 'technisch';
  /** 22.10.2026: paneel (shared/meldingen-soorten.ts, 0107) — de server levert alleen de sfeer van dit tabblad. */
  sfeer?: 'prive' | 'technisch';
};

export type PaginaSignaalActie = {
  id: string;
  labelUk: string;
  labelNl: string;
  primair?: boolean;
  href?: string;
  sluitPaneel?: boolean;
  blijfBeschikbaar?: boolean;
  uitvoer?: () => void | Promise<void>;
};

export type PaginaSignaal = {
  id: string;
  bron: string;
  ruimte?: 'prive' | 'technisch';
  kanaal?: MeldingKanaal;
  subdomein?: MeldingSubdomein;
  soort: string;
  ernst: 'kritiek' | 'hoog' | 'info' | 'succes';
  titelUk: string;
  titelNl: string;
  berichtUk?: string;
  berichtNl?: string;
  uitlegUk?: string;
  uitlegNl?: string;
  contextLabel?: string;
  link?: string;
  bijlagen?: MeldingBijlage[];
  acties?: PaginaSignaalActie[];
  bijgewerktOp: number;
  actief: boolean;
};

const paginaSignalenKaart = new Map<string, PaginaSignaal>();
const paginaSignaalLuisteraars = new Set<(lijst: PaginaSignaal[]) => void>();
export const PAGINA_SIGNAAL_EVENT = 'tsv:pagina-signaal';

const verwittigPaginaSignalen = () => {
  const lijst = Array.from(paginaSignalenKaart.values());
  for (const fn of paginaSignaalLuisteraars) {
    try { fn(lijst); } catch { /* слухач не ламає шину */ }
  }
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(PAGINA_SIGNAAL_EVENT, { detail: lijst })); } catch { /* тест без DOM */ }
  }
};

export const publiceerPaginaSignaal = (
  invoer: Omit<PaginaSignaal, 'bijgewerktOp' | 'actief'> & { bijgewerktOp?: number; actief?: boolean },
) => {
  if (!invoer.id) return;
  paginaSignalenKaart.set(invoer.id, {
    ...invoer,
    bijgewerktOp: invoer.bijgewerktOp ?? Date.now(),
    actief: invoer.actief !== false,
  });
  verwittigPaginaSignalen();
};

export const verwijderPaginaSignaal = (id: string) => {
  if (!id || !paginaSignalenKaart.has(id)) return;
  paginaSignalenKaart.delete(id);
  verwittigPaginaSignalen();
};

export const haalPaginaSignalenOp = (): PaginaSignaal[] => Array.from(paginaSignalenKaart.values());

export const abonneerPaginaSignalen = (fn: (lijst: PaginaSignaal[]) => void): (() => void) => {
  paginaSignaalLuisteraars.add(fn);
  try { fn(haalPaginaSignalenOp()); } catch { /* порожній старт */ }
  return () => { paginaSignaalLuisteraars.delete(fn); };
};

export const voerPaginaSignaalActieUit = async (signaalId: string, actieId: string): Promise<boolean> => {
  const sig = paginaSignalenKaart.get(signaalId);
  const actie = sig?.acties?.find((a) => a.id === actieId);
  if (!actie?.uitvoer) return false;
  await actie.uitvoer();
  return true;
};

const canonicalNoticeActionRegistry = new Map<string, CanonicalNoticeAction>();
export const registerCanonicalNoticeAction = (id: string, action: CanonicalNoticeAction) => { if (id) canonicalNoticeActionRegistry.set(id, action); };
export const resolveCanonicalNoticeAction = (id: string) => canonicalNoticeActionRegistry.get(id);
export const releaseCanonicalNoticeAction = (id: string) => { if (id) canonicalNoticeActionRegistry.delete(id); };

export const CANONICAL_NOTICE_EVENT = 'tsv:canonical-notice';
export const CANONICAL_NOTICE_RESOLVE_EVENT = 'tsv:canonical-notice-resolve';
/** INTEG-001: opent het meldingenpaneel aan de bel (bv. «Усі сповіщення» in het venster bij een stip in het menu). */
export const MELDINGEN_OPENEN_EVENT = 'tsv:meldingen-openen';
export const MELDINGEN_INSTELLINGEN_OPEN_EVENT = 'mijn-ruimte:meldingen-instellingen-open';

export type MeldingInstellingenTab = 'filter' | 'mail' | 'groepering' | 'systeem';

export type OpenMeldingenFocusOpties = {
  focusSignaalId?: string;
  openOntgrendeling?: boolean;
};

export type ActiefMeldingencentrumStaat = {
  actief: boolean;
  paneelOpen: boolean;
  toonBannersInCentrum: boolean;
  ruimte: 'prive' | 'technisch';
};

let actiefCentrumStaat: ActiefMeldingencentrumStaat = {
  actief: false,
  paneelOpen: false,
  toonBannersInCentrum: true,
  ruimte: 'prive',
};
const actiefCentrumLuisteraars = new Set<() => void>();

export function zetActiefMeldingencentrum(patch: Partial<ActiefMeldingencentrumStaat>): void {
  const volgende: ActiefMeldingencentrumStaat = {
    actief: patch.actief ?? actiefCentrumStaat.actief,
    paneelOpen: patch.paneelOpen ?? actiefCentrumStaat.paneelOpen,
    toonBannersInCentrum: patch.toonBannersInCentrum ?? actiefCentrumStaat.toonBannersInCentrum,
    ruimte: patch.ruimte ?? actiefCentrumStaat.ruimte,
  };
  if (
    volgende.actief === actiefCentrumStaat.actief &&
    volgende.paneelOpen === actiefCentrumStaat.paneelOpen &&
    volgende.toonBannersInCentrum === actiefCentrumStaat.toonBannersInCentrum &&
    volgende.ruimte === actiefCentrumStaat.ruimte
  ) {
    return;
  }
  actiefCentrumStaat = volgende;
  for (const fn of actiefCentrumLuisteraars) {
    try { fn(); } catch { /* слухач не зупиняє сповіщення */ }
  }
}

export const leesActiefMeldingencentrum = (): ActiefMeldingencentrumStaat => actiefCentrumStaat;

export function abonneerActiefMeldingencentrum(fn: () => void): () => void {
  actiefCentrumLuisteraars.add(fn);
  return () => { actiefCentrumLuisteraars.delete(fn); };
}

export function isOndergeschiktAanMeldingencentrum(): boolean {
  return actiefCentrumStaat.actief && actiefCentrumStaat.toonBannersInCentrum;
}

export function useOndergeschiktAanMeldingencentrum(): boolean {
  return useSyncExternalStore(
    abonneerActiefMeldingencentrum,
    isOndergeschiktAanMeldingencentrum,
    isOndergeschiktAanMeldingencentrum,
  );
}

export function openMeldingenMetFocus(opties: OpenMeldingenFocusOpties = {}): void {
  if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent<OpenMeldingenFocusOpties>(MELDINGEN_OPENEN_EVENT, { detail: opties }));
}

export function openMeldingInstellingenVenster(tab: MeldingInstellingenTab = 'filter'): void {
  if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent<{ tab: MeldingInstellingenTab }>(MELDINGEN_INSTELLINGEN_OPEN_EVENT, { detail: { tab } }));
}

export function resolveCanonicalNoticeByTopic(topic: string): void {
  if (!topic || typeof window === 'undefined' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent<{ topic: string }>(CANONICAL_NOTICE_RESOLVE_EVENT, { detail: { topic } }));
}
const RECENT_KEY = 'tsv:notice-recent-v1';
const TAB_KEY = 'tsv:notice-tab-v1';

/* ---------- Dubbele meldingen tussen tabbladen ---------- */

type RecentRij = { t: number; tab: string };

/** Eigen id van dit tabblad (sessionStorage is per tabblad). Zonder opslag: leeg, dan geldt alles als één tabblad. */
const eigenTab = (): string => {
  try {
    const bestaand = sessionStorage.getItem(TAB_KEY);
    if (bestaand) return bestaand;
    const nieuw = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(TAB_KEY, nieuw);
    return nieuw;
  } catch {
    return '';
  }
};

/** Leest de recent-lijst; oude waarden (zonder tabblad) tellen als verlopen of als eigen tabblad. */
const leesRecent = (): Record<string, RecentRij> => {
  const ruw = JSON.parse(localStorage.getItem(RECENT_KEY) || '{}') as Record<string, unknown>;
  const uit: Record<string, RecentRij> = {};
  for (const [sleutel, waarde] of Object.entries(ruw)) {
    if (waarde && typeof waarde === 'object' && Number.isFinite(Number((waarde as RecentRij).t))) {
      uit[sleutel] = { t: Number((waarde as RecentRij).t), tab: String((waarde as RecentRij).tab || '') };
    }
  }
  return uit;
};

/**
 * Dezelfde melding (bron + soort + tekst) die een ANDER tabblad al binnen het venster toonde, wordt hier onderdrukt: twee tabbladen geven
 * dan één pop-up. Herhalingen binnen hetzelfde tabblad komen wél door; het meldingencentrum voegt die samen tot één regel met een teller.
 * Meldingen met een knop (actie) worden nooit onderdrukt.
 */
const isAnderTabduplicaat = (notice: CanonicalNoticeInput): boolean => {
  if (notice.action) return false;
  try {
    const ttl = Math.max(5, notice.dedupeSeconds ?? 90) * 1000;
    const now = Date.now();
    const tab = eigenTab();
    const key = `${notice.source || ''}|${notice.kind || 'info'}|${notice.text}`;
    const map = leesRecent();
    for (const k of Object.keys(map)) if (now - map[k].t > 6 * 3600_000) delete map[k];
    const last = map[key];
    const dubbel = Boolean(last && now - last.t < ttl && last.tab !== tab);
    if (!dubbel) map[key] = { t: now, tab };
    const keys = Object.keys(map);
    if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete map[k];
    localStorage.setItem(RECENT_KEY, JSON.stringify(map));
    return dubbel;
  } catch {
    return false;
  }
};

export const emitCanonicalNotice = (notice: CanonicalNoticeInput) => {
  if (isAnderTabduplicaat(notice)) return;
  window.dispatchEvent(new CustomEvent<CanonicalNoticeInput>(CANONICAL_NOTICE_EVENT, { detail: notice }));
};

/* ---------- Samenvoegen, oplossen en de levensduur van de pop-up ---------- */

/** Herhaling binnen dit venster wordt één regel met een teller (en geen nieuwe pop-up). */
export const SAMENVOEG_MS = 10 * 60_000;

/** Samenvoeg-sleutel: bron, soort en tekst zonder cijfers en leestekens, zodat «Bestand 3 mislukt» en «Bestand 4 mislukt» één regel worden. */
export const samenvoegSleutel = (source: string, kind: string, text: string): string =>
  `${source}|${kind}|${text.toLowerCase().replace(/[\d«»"'“”‘’.,:;!?()[\]{}]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80)}`;

/** Zoekt een recente regel met dezelfde sleutel die nog niet opgelost is. Een opgeloste fout geeft bij een nieuwe fout een nieuwe regel. */
export function zoekSamenvoeging<T extends { id: string; groep?: string; createdAt: number; opgelost?: boolean }>(
  rijen: readonly T[], groep: string, nu: number, venster: number = SAMENVOEG_MS,
): T | undefined {
  return rijen.find((r) => r.groep === groep && !r.opgelost && nu - r.createdAt <= venster);
}

/**
 * INTEG-001 (klacht eigenaar «сповіщення повторюються, хоча їх уже бачили»): een melding die u al gelezen hebt en die zich binnen dit
 * venster herhaalt, gaat stil op in dezelfde regel (teller +1, nieuwste tijd) — geen nieuwe pop-up en ze wordt NIET weer «нова».
 */
export const GEZIEN_VENSTER_MS = 6 * 3600_000;

/**
 * Waarin een herhaling opgaat: de regel met dezelfde sleutel die nog niet opgelost is — ongelezen binnen het gewone venster, of al
 * gelezen binnen GEZIEN_VENSTER_MS. Een opgeloste fout geeft bij een nieuwe fout een nieuwe regel (echte nieuwe gebeurtenis).
 */
export function samenvoegDoel<T extends { id: string; groep?: string; createdAt: number; opgelost?: boolean; read: boolean }>(
  rijen: readonly T[], groep: string, nu: number, venster: number = SAMENVOEG_MS,
): T | undefined {
  return rijen.find((r) => r.groep === groep && !r.opgelost && nu - r.createdAt <= (r.read ? Math.max(venster, GEZIEN_VENSTER_MS) : venster));
}

/**
 * Herhaling samenvoegen: teller +1 en de nieuwste tijd. De gelezen-stand blijft zoals hij was. Vroeger zette dit `read: false`, zodat een
 * melding die u al gezien had bij elke herhaling weer als nieuw in de bel telde (oorzaak van «повторюються»).
 */
export function voegHerhalingToe<T extends { id: string; createdAt: number; count?: number }>(rijen: readonly T[], id: string, nu: number): T[] {
  return rijen.map((r) => (r.id === id ? { ...r, count: (r.count ?? 1) + 1, createdAt: nu } : r));
}

/**
 * Eén gebeurtenis, twee bronnen: de dienst meldt zelf «не вдалося …» en een halve minuut later brengt de activiteit van de server
 * (poll elke 10–30 s) dezelfde mislukking. Dat gaf twee pop-ups voor één fout. Binnen BRON_DUBBEL_MS: dezelfde sectie, dezelfde soort
 * (fout of waarschuwing), de ene uit de dienst (blijvend) en de andere uit de server (tijdelijk) → geen tweede pop-up; de regel
 * blijft wel in het paneel.
 */
export type RecentePopup = { sectie: string; kind: CanonicalNoticeKind; transient: boolean; t: number };
export const BRON_DUBBEL_MS = 45_000;
export function isBronDuplicaat(recent: readonly RecentePopup[], nieuw: Omit<RecentePopup, 't'>, nu: number): boolean {
  if (nieuw.kind !== 'error' && nieuw.kind !== 'warning') return false;
  return recent.some((r) => r.sectie === nieuw.sectie && r.kind === nieuw.kind && r.transient !== nieuw.transient && nu - r.t >= 0 && nu - r.t <= BRON_DUBBEL_MS);
}

/** Dezelfde servermelding kan zowel in de gewone als in de technische lijst zitten: per id één keer (eerste wint). */
export function uniekOpId<T extends { id: string }>(lijst: readonly T[]): T[] {
  const gezien = new Set<string>();
  return lijst.filter((x) => (gezien.has(x.id) ? false : (gezien.add(x.id), true)));
}

/** Een gelukte stap lost de eerdere, nog openstaande fouten met hetzelfde onderwerp op: er komt geen melding meer over oud nieuws. */
export function losOpEerdere<T extends { onderwerp?: string; kind: CanonicalNoticeKind; opgelost?: boolean }>(rijen: readonly T[], onderwerp: string): T[] {
  return rijen.map((r) => (r.onderwerp === onderwerp && (r.kind === 'error' || r.kind === 'warning') && !r.opgelost ? { ...r, opgelost: true } : r));
}

/**
 * Hoe lang een pop-up blijft staan: standaard precies 2 seconden (2000 ms), of de door de gebruiker gekozen seconden (null = blijft staan tot u sluit).
 * Wie langer wil lezen, wijst de pop-up met de muis aan of houdt de vinger erop — zolang dat duurt, staat de aftelling op pauze.
 */
export type PopupVoorkeur = { vast: boolean; seconden: number };
export const STANDAARD_POPUP_SECONDEN = 2;
export const STANDAARD_POPUP_MS = STANDAARD_POPUP_SECONDEN * 1000;
export const AUTO_SECONDEN: Record<CanonicalNoticeKind, number> = {
  success: STANDAARD_POPUP_SECONDEN,
  info: STANDAARD_POPUP_SECONDEN,
  warning: STANDAARD_POPUP_SECONDEN,
  error: STANDAARD_POPUP_SECONDEN,
};
/**
 * IDENTITEIT-015 (bel): telt een pop-up als «gelezen» zodra hij op het scherm staat?
 * Ja voor alles — behalve een BEVEILIGINGSmelding van de SERVER (`s:…`, kritiek type: «Код доступу «…» використано вперше»,
 * «Новий passkey», «Це були ви?»). Die gebeurde elders (een gast, een ander apparaat) en vraagt mogelijk een handeling
 * («якщо це не та людина — відкличте код»). Vroeger maakte de pop-up van 3–8 s haar meteen gelezen: in de bel stond ze dan in
 * «Прочитані», terwijl het paneel op «Нові» opent — de eigenaar vond de melding niet. Nu blijft zij «нова» tot de eigenaar haar
 * in het paneel ziet, de pop-up zelf sluit (×) of «Очистити» kiest.
 * Безпекове сповіщення сервера не стає прочитаним лише від того, що спливне вікно промайнуло: воно лишається в «Нові».
 */
export function leesBijTonen(m: { type?: MeldingType; meldingId?: string; serverId?: string }, isKritiek: (t: MeldingType) => boolean): boolean {
  const server = !!m.serverId || !!m.meldingId?.startsWith('s:');
  return !(server && m.type && isKritiek(m.type));
}

export function popupLevensduurMs(voorkeur: PopupVoorkeur, _text?: string, _explain?: string, kind: CanonicalNoticeKind = 'info'): number | null {
  if (voorkeur.vast) return null;
  const seconden = voorkeur.seconden > 0 ? Math.max(STANDAARD_POPUP_SECONDEN, voorkeur.seconden) : (AUTO_SECONDEN[kind] ?? STANDAARD_POPUP_SECONDEN);
  return seconden * 1000;
}

/** HUB-06: servermeldingen zijn tweetalig opgeslagen («Українська / Nederlands»); toon alleen de taal van de site. Alleen gesplitst als
 * het linkerdeel Cyrillisch bevat en het rechterdeel niet (anders blijft de tekst heel, bv. een pad met « / »). */
/**
 * SEC-002 (slot «u», interface п.9): meldingen over delen (soort workspace_share) bewaarde de server alleen in het Oekraïens
 * («Новий спільний простір», «Спільний доступ: …»). Bestaande rijen blijven zo; in het Nederlands tonen we hier de vertaling.
 * Nieuwe rijen zijn tweetalig («uk / nl») en gaan gewoon door de splitsing hieronder.
 */
const EENTALIG_UK: ReadonlyArray<readonly [RegExp, (m: RegExpExecArray) => string]> = [
  [/^Новий спільний простір$/, () => 'Nieuwe gedeelde ruimte'],
  [/^([\s\S]+) надав вам доступ\.$/, (m) => `${m[1]} gaf u toegang.`],
  [/^Спільний доступ: ([\s\S]+)$/, (m) => `Gedeelde toegang: ${m[1]}`],
  [/^([\s\S]+) відкрив\(ла\) вам доступ до «([\s\S]+)»\.$/, (m) => `${m[1]} gaf u toegang tot «${m[2]}».`],
];
const nlVanEentalig = (t: string): string => {
  for (const [re, f] of EENTALIG_UK) { const m = re.exec(t); if (m) return f(m); }
  return t;
};
export const taalDeel = (tekst: string, lang: 'uk' | 'nl'): string => {
  const t = String(tekst || '');
  const i = t.indexOf(' / ');
  if (i < 0) return lang === 'nl' ? nlVanEentalig(t) : t;
  const links = t.slice(0, i).trim(), rechts = t.slice(i + 3).trim();
  /* UI-014: het Nederlandse deel mag Oekraïense NAMEN tussen «» bevatten (bv. het recht «Власник — з пристрою» of een reden); die tellen niet als Cyrillische tekst. Vroeger bleef zo de hele tweetalige tekst staan. */
  const rechtsZonderNamen = rechts.replace(/«[^»]*»/g, '');
  if (!links || !rechts || !/[Ѐ-ӿ]/.test(links) || /[Ѐ-ӿ]/.test(rechtsZonderNamen)) return t;
  return lang === 'uk' ? links : rechts;
};
export const meldingInTaal = <T extends { title: string; message: string }>(m: T, lang: 'uk' | 'nl'): T => ({ ...m, title: taalDeel(m.title, lang), message: taalDeel(m.message, lang) });
