// Чистий ієрархічний рушій групування сповіщень (MELDGROEP-001).
// Працює детерміновано без DOM/React на клієнті, сервері та в модульних випробуваннях.

import {
  isMeldingOngelezen,
  standaardGroeperingVoorkeuren,
  type MeldingAangepasteBundel,
  type MeldingEcosysteemGebeurtenis,
  type MeldingGebeurtenisStatus,
  type MeldingGroepDimensie,
  type MeldingGroeperingVoorkeuren,
  type MeldingGroepTijdVenster,
  type MeldingGroepTypeSleutel,
  type MeldingPrioriteit,
} from './meldingen-ecosysteem/model';
import {
  bundelOorzaakKetens,
  herkenMerkEnAnker,
  subdomeinMenselijkLabel,
  type PulsIcoonSoort,
  type PulsKleurToon,
  type PulsOorzaakKeten,
  type Taal,
} from './meldingen-puls/kern';

export type MeldingGroepSoort =
  | 'beveiliging-kritiek'
  | 'oorzaak-keten'
  | 'aangepaste-bundel'
  | 'taxonomie'
  | 'los';

export type MeldingGroepStatusFilter = 'actief' | 'nieuw' | 'uitgesteld' | 'opgelost' | 'archief' | 'alle';

export type MeldingGroep = {
  sleutel: string;
  soort: MeldingGroepSoort;
  typeSleutel: MeldingGroepTypeSleutel | 'beveiliging-kritiek' | 'oorzaak-keten' | 'aangepast';
  titelUk: string;
  titelNl: string;
  merkSleutel: string | null;
  icoon: PulsIcoonSoort;
  toon: PulsKleurToon;
  hoofd: MeldingEcosysteemGebeurtenis;
  leden: MeldingEcosysteemGebeurtenis[];
  totaalAantal: number;
  ongelezenAantal: number;
  heeftOngelezen: boolean;
  heeftKritiek: boolean;
  hoogstePrioriteit: MeldingPrioriteit;
  status: MeldingGebeurtenisStatus;
  laatstBijgewerktOp: number;
  eersteOp: number;
  keten?: PulsOorzaakKeten;
  customBundelId?: string;
  zoekHits?: number;
};

export type MeldingGegroepeerdeStroom = {
  groepen: MeldingGroep[];
  totaalMeldingen: number;
  totaalGroepen: number;
  ongelezenMeldingen: number;
  ongelezenGroepen: number;
  belTeller: number;
};

export type MeldingGroepTypeMeta = {
  sleutel: MeldingGroepTypeSleutel;
  naamUk: string;
  naamNl: string;
  merkSleutel: string | null;
  icoon: PulsIcoonSoort;
  toon: PulsKleurToon;
};

export const GROEP_TYPE_META: Readonly<Record<MeldingGroepTypeSleutel, MeldingGroepTypeMeta>> = Object.freeze({
  beveiliging: {
    sleutel: 'beveiliging',
    naamUk: 'Безпека й доступ',
    naamNl: 'Beveiliging en toegang',
    merkSleutel: 'passkey',
    icoon: 'schild-alarm',
    toon: 'beveiliging',
  },
  aanmelding: {
    sleutel: 'aanmelding',
    naamUk: 'Вхід і сеанси',
    naamNl: 'Aanmeldingen en sessies',
    merkSleutel: 'passkey',
    icoon: 'sleutel',
    toon: 'beveiliging',
  },
  sleutelkluis: {
    sleutel: 'sleutelkluis',
    naamUk: 'Сховище ключів',
    naamNl: 'Sleutelkluis',
    merkSleutel: 'passkey',
    icoon: 'sleutel',
    toon: 'besluit',
  },
  github: {
    sleutel: 'github',
    naamUk: 'GitHub і код',
    naamNl: 'GitHub en code',
    merkSleutel: 'github',
    icoon: 'code',
    toon: 'code',
  },
  mail: {
    sleutel: 'mail',
    naamUk: 'Пошта',
    naamNl: 'Post',
    merkSleutel: 'gmail',
    icoon: 'post',
    toon: 'post',
  },
  telegram: {
    sleutel: 'telegram',
    naamUk: 'Telegram',
    naamNl: 'Telegram',
    merkSleutel: 'telegram',
    icoon: 'schild-ok',
    toon: 'beveiliging',
  },
  uitrol: {
    sleutel: 'uitrol',
    naamUk: 'Оновлення та випуски',
    naamNl: 'Uitrol en versies',
    merkSleutel: null,
    icoon: 'systeem',
    toon: 'besluit',
  },
  ai: {
    sleutel: 'ai',
    naamUk: 'ШІ-агенти',
    naamNl: 'AI-agenten',
    merkSleutel: 'gemini',
    icoon: 'ai',
    toon: 'ai',
  },
  cloud: {
    sleutel: 'cloud',
    naamUk: 'Хмара й файли',
    naamNl: 'Cloud en bestanden',
    merkSleutel: 'googledrive',
    icoon: 'wolk',
    toon: 'wolk',
  },
  mcp: {
    sleutel: 'mcp',
    naamUk: 'Роз’єми MCP',
    naamNl: 'MCP-koppelingen',
    merkSleutel: null,
    icoon: 'sleutel',
    toon: 'besluit',
  },
  huis: {
    sleutel: 'huis',
    naamUk: 'Розумна оселя',
    naamNl: 'Slimme woning',
    merkSleutel: 'homeassistant',
    icoon: 'huis',
    toon: 'huis',
  },
  pc_agent: {
    sleutel: 'pc_agent',
    naamUk: 'Локальний вузол ПК',
    naamNl: 'Lokale pc-knoop',
    merkSleutel: null,
    icoon: 'laptop',
    toon: 'systeem',
  },
  extensie: {
    sleutel: 'extensie',
    naamUk: 'Розширення оглядача',
    naamNl: 'Browserextensie',
    merkSleutel: null,
    icoon: 'puzzel',
    toon: 'systeem',
  },
  systeem: {
    sleutel: 'systeem',
    naamUk: 'Система та мережа',
    naamNl: 'Systeem en netwerk',
    merkSleutel: 'docker',
    icoon: 'systeem',
    toon: 'systeem',
  },
});

export const VENSTER_MS: Readonly<Record<Exclude<MeldingGroepTijdVenster, 'alles'>, number>> = Object.freeze({
  '15m': 15 * 60_000,
  '1u': 60 * 60_000,
  '6u': 6 * 60 * 60_000,
  '24u': 24 * 60 * 60_000,
});

const PRIO_RANG: Readonly<Record<MeldingPrioriteit, number>> = {
  kritiek: 0,
  hoog: 1,
  normaal: 2,
  laag: 3,
};

const SLEUTELKLUIS_RE =
  /sleutelkluis|kluis|ontsleutel|versleutel|розблокув.*сховищ|заблокув.*сховищ|сховище ключів/i;
const AANMELDING_RE =
  /aanmeld|login|passkey|webauthn|sessie|apparaat\.|вхід|сеанс|пристр/i;
const TELEGRAM_RE = /telegram|uitrolbot/i;
const UITROL_RE = /uitrol|release|deploy|voorcontrole|випуск|розгортан|оновлен/i;
const AI_AGENT_RE = /\b(?:claude|gemini|codex|antigravity|grok|openai|chatgpt|autoclaw|copilot|cursor|windsurf)\b/i;

/**
 * Визначає, чи є подія критичним запитом безпеки, який не можна ховати всередину
 * тихих або рутинних груп (наприклад, «Це не я / Це я», `security_warning`, `apparaat.nieuw`).
 */
export function isKritiekBeveiliging(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'kanaal' | 'subdomein' | 'bron' | 'prioriteit' | 'status' | 'titel' | 'bericht' | 'meta'>,
): boolean {
  const actieCode = typeof geb.meta?.actieCode === 'string' ? geb.meta.actieCode : '';
  const bronCode = `${geb.bron || ''} ${actieCode}`.toLowerCase();
  const volTekst = `${bronCode} ${geb.titel || ''} ${geb.bericht || ''}`.toLowerCase();

  const isBeveiligingsContext =
    geb.kanaal === 'beveiliging' ||
    geb.subdomein === 'id' ||
    /security_warning|apparaat\.nieuw|niet-ik|sleutel_dicht|toegang_geweigerd|beveilig|security/i.test(bronCode);

  if (geb.prioriteit === 'kritiek' && isBeveiligingsContext) {
    return true;
  }

  const isOnbevestigdeWaarschuwing =
    geb.status === 'nieuw' &&
    (/security_warning|apparaat\.nieuw|niet-ik|fout-symbool|account\.email\.conflict/i.test(bronCode) ||
      /(це не я|це я|dit was ik niet|dit was ik|незнайомого пристрою|onbekend apparaat|підозріл|verdacht)/i.test(volTekst));

  return isOnbevestigdeWaarschuwing;
}

/**
 * Класифікує подію в один із 14 канонічних типів/сервісів групування.
 */
export function classificeerTypeSleutel(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'kanaal' | 'subdomein' | 'bron' | 'externeSleutel' | 'titel' | 'bericht' | 'contextLabel' | 'meta'>,
): MeldingGroepTypeSleutel {
  const actieCode = typeof geb.meta?.actieCode === 'string' ? geb.meta.actieCode : '';
  const bron = String(geb.bron || '');
  const titel = String(geb.titel || '');
  const ext = String(geb.externeSleutel || '');
  const bronEnTitel = `${bron} ${actieCode} ${titel}`;
  const bronCode = `${bron} ${actieCode} ${ext}`;

  if (SLEUTELKLUIS_RE.test(bronEnTitel)) {
    return 'sleutelkluis';
  }
  if (
    (geb.kanaal !== 'mail' || geb.subdomein === 'id') &&
    AANMELDING_RE.test(`${bronCode} ${titel}`)
  ) {
    return 'aanmelding';
  }
  if (geb.kanaal === 'beveiliging') {
    return 'beveiliging';
  }
  if (
    TELEGRAM_RE.test(bronCode) ||
    (geb.kanaal !== 'mail' && TELEGRAM_RE.test(titel))
  ) {
    return 'telegram';
  }
  if (
    /uitrol|voorcontrole|deploy/i.test(bronCode) ||
    ((geb.kanaal === 'systeem' || geb.kanaal === 'app' || geb.kanaal === 'pagina' || geb.subdomein === 'admin') &&
      UITROL_RE.test(bronEnTitel))
  ) {
    return 'uitrol';
  }
  if (geb.kanaal === 'github' || geb.subdomein === 'github') {
    return 'github';
  }
  if (geb.kanaal === 'mail' || geb.subdomein === 'mail') {
    return 'mail';
  }
  if (geb.kanaal === 'ai' || geb.subdomein === 'ai' || AI_AGENT_RE.test(bronEnTitel)) {
    return 'ai';
  }
  if (geb.kanaal === 'pc_agent') {
    return 'pc_agent';
  }
  if (geb.kanaal === 'extensie') {
    return 'extensie';
  }
  if (geb.kanaal === 'mcp' || geb.subdomein === 'mcp') {
    return 'mcp';
  }
  if (geb.kanaal === 'cloud' || geb.subdomein === 'cloud') {
    return 'cloud';
  }
  if (geb.kanaal === 'huis' || geb.subdomein === 'huis') {
    return 'huis';
  }
  return 'systeem';
}

function schoonSoortSleutel(geb: MeldingEcosysteemGebeurtenis, typeSleutel: MeldingGroepTypeSleutel): string {
  const actieCode = typeof geb.meta?.actieCode === 'string' ? geb.meta.actieCode.trim() : '';
  if (actieCode) return actieCode.toLowerCase().slice(0, 60);
  const metaKind = typeof geb.meta?.kind === 'string' ? geb.meta.kind.trim() : '';
  if (metaKind) return metaKind.toLowerCase().slice(0, 60);
  const metaSoort = typeof geb.meta?.soort === 'string' ? geb.meta.soort.trim() : '';
  if (metaSoort) return metaSoort.toLowerCase().slice(0, 60);

  const bron = String(geb.bron || '')
    .trim()
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '')
    .replace(/[#:]\d+\b/g, '')
    .replace(/[:._-]+$/g, '');
  if (bron && bron !== typeSleutel) return bron.slice(0, 60);
  return typeSleutel;
}

function schoonBronOfAccountSleutel(geb: MeldingEcosysteemGebeurtenis, lang: Taal): string {
  const directeWaarden = [
    geb.meta?.account,
    geb.meta?.accountId,
    geb.meta?.repo,
    geb.meta?.repository,
    geb.meta?.agent,
    geb.meta?.sender,
    geb.meta?.provider,
  ];
  for (const v of directeWaarden) {
    if (typeof v === 'string' && v.trim()) {
      return v.trim().toLowerCase().slice(0, 80);
    }
  }
  const anker = herkenMerkEnAnker(geb, lang);
  if (anker.merkSleutel) return anker.merkSleutel;
  const ctx = (geb.contextLabel || '').trim().toLowerCase();
  if (ctx) return ctx.slice(0, 80);
  return (geb.bron || geb.subdomein || geb.kanaal).trim().toLowerCase().slice(0, 80);
}

function pasTabFilterToe(
  stroom: ReadonlyArray<MeldingEcosysteemGebeurtenis>,
  tab?: MeldingGroepStatusFilter,
): MeldingEcosysteemGebeurtenis[] {
  if (!tab || tab === 'alle') return [...stroom];
  if (tab === 'actief') {
    return stroom.filter((g) => g.status !== 'archief' && g.status !== 'opgelost' && g.status !== 'uitgesteld');
  }
  if (tab === 'nieuw') {
    return stroom.filter((g) => isMeldingOngelezen(g));
  }
  return stroom.filter((g) => g.status === tab);
}

function matchtZoek(geb: MeldingEcosysteemGebeurtenis, q: string, typeSleutel: MeldingGroepTypeSleutel): boolean {
  const meta = GROEP_TYPE_META[typeSleutel];
  const extra = [
    geb.titel,
    geb.bericht,
    geb.contextLabel,
    geb.subdomein,
    geb.bron,
    geb.kanaal,
    meta.naamUk,
    meta.naamNl,
    typeof geb.meta?.account === 'string' ? geb.meta.account : '',
    typeof geb.meta?.repo === 'string' ? geb.meta.repo : '',
    typeof geb.meta?.provider === 'string' ? geb.meta.provider : '',
  ]
    .join(' ')
    .toLowerCase();
  return extra.includes(q);
}

function hoogstePrioriteitVan(leden: ReadonlyArray<MeldingEcosysteemGebeurtenis>): MeldingPrioriteit {
  let beste: MeldingPrioriteit = 'laag';
  for (const g of leden) {
    if (PRIO_RANG[g.prioriteit] < PRIO_RANG[beste]) {
      beste = g.prioriteit;
    }
  }
  return beste;
}

function sorteerLedenNieuwstEerst(leden: ReadonlyArray<MeldingEcosysteemGebeurtenis>): MeldingEcosysteemGebeurtenis[] {
  return [...leden].sort((a, b) => {
    if (b.bijgewerktOp !== a.bijgewerktOp) return b.bijgewerktOp - a.bijgewerktOp;
    if (b.aangemaaktOp !== a.aangemaaktOp) return b.aangemaaktOp - a.aangemaaktOp;
    return a.id.localeCompare(b.id);
  });
}

function splitsOpTijdVenster(
  gesorteerd: ReadonlyArray<MeldingEcosysteemGebeurtenis>,
  venster: MeldingGroepTijdVenster,
): MeldingEcosysteemGebeurtenis[][] {
  if (!gesorteerd.length) return [];
  if (venster === 'alles') return [[...gesorteerd]];
  const maxGap = VENSTER_MS[venster];
  const clusters: MeldingEcosysteemGebeurtenis[][] = [[gesorteerd[0]]];
  for (let i = 1; i < gesorteerd.length; i += 1) {
    const prev = gesorteerd[i - 1];
    const curr = gesorteerd[i];
    const actief = clusters[clusters.length - 1];
    if (prev.bijgewerktOp - curr.bijgewerktOp > maxGap) {
      clusters.push([curr]);
    } else {
      actief.push(curr);
    }
  }
  return clusters;
}

function maakGroepVanLeden(params: {
  sleutel: string;
  soort: MeldingGroepSoort;
  typeSleutel: MeldingGroep['typeSleutel'];
  titelUk: string;
  titelNl: string;
  merkSleutel: string | null;
  icoon: PulsIcoonSoort;
  toon: PulsKleurToon;
  leden: ReadonlyArray<MeldingEcosysteemGebeurtenis>;
  keten?: PulsOorzaakKeten;
  customBundelId?: string;
  zoekActief: boolean;
}): MeldingGroep {
  const gesorteerd = sorteerLedenNieuwstEerst(params.leden);
  const hoofd = gesorteerd[0];
  const ongelezenAantal = gesorteerd.filter((g) => isMeldingOngelezen(g)).length;
  const heeftKritiek = gesorteerd.some((g) => g.prioriteit === 'kritiek' || isKritiekBeveiliging(g));
  const eersteOp = gesorteerd.reduce((min, g) => Math.min(min, g.aangemaaktOp), hoofd.aangemaaktOp);
  const effectieveSoort: MeldingGroepSoort =
    params.soort === 'oorzaak-keten'
      ? 'oorzaak-keten'
      : gesorteerd.length === 1
        ? 'los'
        : params.soort;

  return {
    sleutel: params.sleutel,
    soort: effectieveSoort,
    typeSleutel: params.typeSleutel,
    titelUk: params.titelUk,
    titelNl: params.titelNl,
    merkSleutel: params.merkSleutel,
    icoon: params.icoon,
    toon: params.toon,
    hoofd,
    leden: gesorteerd,
    totaalAantal: gesorteerd.length,
    ongelezenAantal,
    heeftOngelezen: ongelezenAantal > 0,
    heeftKritiek,
    hoogstePrioriteit: hoogstePrioriteitVan(gesorteerd),
    status: ongelezenAantal > 0 ? 'nieuw' : hoofd.status,
    laatstBijgewerktOp: hoofd.bijgewerktOp,
    eersteOp,
    ...(params.keten ? { keten: params.keten } : {}),
    ...(params.customBundelId ? { customBundelId: params.customBundelId } : {}),
    ...(params.zoekActief ? { zoekHits: gesorteerd.length } : {}),
  };
}

function vindAangepasteBundel(
  typeSleutel: MeldingGroepTypeSleutel,
  voorkeuren: MeldingGroeperingVoorkeuren,
): MeldingAangepasteBundel | null {
  const regel = voorkeuren.perTypeRegels[typeSleutel];
  if (regel?.customBundelId) {
    const match = voorkeuren.aangepasteBundels.find((b) => b.id === regel.customBundelId);
    if (match) return match;
  }
  return voorkeuren.aangepasteBundels.find((b) => b.types.includes(typeSleutel)) ?? null;
}

function bouwDimensieSleutel(
  geb: MeldingEcosysteemGebeurtenis,
  typeSleutel: MeldingGroepTypeSleutel,
  dimensies: ReadonlyArray<MeldingGroepDimensie>,
  lang: Taal,
): string {
  const actieve = dimensies.length > 0 ? dimensies : (['dienst'] as const);
  return actieve
    .map((dim) => {
      if (dim === 'dienst') return `d:${typeSleutel}`;
      if (dim === 'soort') return `s:${schoonSoortSleutel(geb, typeSleutel)}`;
      if (dim === 'bronOfAccount') return `b:${schoonBronOfAccountSleutel(geb, lang)}`;
      if (dim === 'subdomein') return `u:${geb.subdomein}`;
      return `e:${geb.prioriteit}`;
    })
    .join('|');
}

function groepAnkerVoorTaxonomie(
  hoofd: MeldingEcosysteemGebeurtenis,
  typeSleutel: MeldingGroepTypeSleutel,
  isKritiek: boolean,
  lang: Taal,
): { titelUk: string; titelNl: string; merkSleutel: string | null; icoon: PulsIcoonSoort; toon: PulsKleurToon } {
  if (isKritiek) {
    return {
      titelUk: 'Критичні запити безпеки',
      titelNl: 'Kritieke beveiligingsverzoeken',
      merkSleutel: herkenMerkEnAnker(hoofd, lang).merkSleutel || 'passkey',
      icoon: 'schild-alarm',
      toon: 'gevaar',
    };
  }
  const meta = GROEP_TYPE_META[typeSleutel];
  const hoofdAnker = herkenMerkEnAnker(hoofd, lang);
  return {
    titelUk: meta.naamUk,
    titelNl: meta.naamNl,
    merkSleutel: hoofdAnker.merkSleutel ?? meta.merkSleutel,
    icoon: meta.icoon,
    toon: meta.toon,
  };
}

/**
 * Групує потік сповіщень згідно з налаштуваннями користувача (`MeldingGroeperingVoorkeuren`)
 * на будь-якій вкладці (включно з історією та архівом) та при активному текстовому пошуку.
 */
export function groepeerMeldingen(
  stroom: ReadonlyArray<MeldingEcosysteemGebeurtenis>,
  voorkeurenIn?: MeldingGroeperingVoorkeuren,
  opties?: {
    lang?: Taal;
    tab?: MeldingGroepStatusFilter;
    zoek?: string;
    gebruikKeten?: boolean;
    nu?: number;
  },
): MeldingGegroepeerdeStroom {
  const voorkeuren = voorkeurenIn ?? standaardGroeperingVoorkeuren();
  const lang: Taal = opties?.lang === 'nl' ? 'nl' : 'uk';
  const zoekQ = (opties?.zoek || '').trim().toLowerCase();
  const zoekActief = zoekQ.length > 0;

  const naTab = pasTabFilterToe(stroom, opties?.tab);
  const kandidaten = zoekActief
    ? naTab.filter((g) => matchtZoek(g, zoekQ, classificeerTypeSleutel(g)))
    : naTab;

  if (!kandidaten.length) {
    return {
      groepen: [],
      totaalMeldingen: 0,
      totaalGroepen: 0,
      ongelezenMeldingen: 0,
      ongelezenGroepen: 0,
      belTeller: 0,
    };
  }

  const groepen: MeldingGroep[] = [];

  if (voorkeuren.modus === 'uit') {
    for (const g of sorteerLedenNieuwstEerst(kandidaten)) {
      const typeSleutel = classificeerTypeSleutel(g);
      const isKritiek = voorkeuren.beveiligingKritiekApart && isKritiekBeveiliging(g);
      const anker = groepAnkerVoorTaxonomie(g, typeSleutel, isKritiek, lang);
      groepen.push(
        maakGroepVanLeden({
          sleutel: `los:${g.id}`,
          soort: 'los',
          typeSleutel: isKritiek ? 'beveiliging-kritiek' : typeSleutel,
          titelUk: anker.titelUk,
          titelNl: anker.titelNl,
          merkSleutel: anker.merkSleutel,
          icoon: anker.icoon,
          toon: anker.toon,
          leden: [g],
          zoekActief,
        }),
      );
    }
    return rondAf(groepen, voorkeuren);
  }

  const perIdMap = new Map<string, MeldingEcosysteemGebeurtenis>();
  const typePerId = new Map<string, MeldingGroepTypeSleutel>();
  const kritiekPerId = new Map<string, boolean>();

  for (const g of kandidaten) {
    perIdMap.set(g.id, g);
    typePerId.set(g.id, classificeerTypeSleutel(g));
    kritiekPerId.set(g.id, voorkeuren.beveiligingKritiekApart && isKritiekBeveiliging(g));
  }

  const verwerkteIds = new Set<string>();

  // 1) Причинно-наслідкові ланцюжки в режимі 'slim' для активних збоїв.
  const magKeten =
    voorkeuren.modus === 'slim' &&
    opties?.gebruikKeten !== false &&
    (opties?.tab === undefined || opties.tab === 'actief' || opties.tab === 'nieuw');

  if (magKeten) {
    const ketenKandidaten = kandidaten.filter((g) => {
      if (kritiekPerId.get(g.id)) return false;
      const type = typePerId.get(g.id)!;
      const regel = voorkeuren.perTypeRegels[type];
      if (regel?.groeperen === false) return false;
      if (vindAangepasteBundel(type, voorkeuren)) return false;
      return true;
    });
    if (ketenKandidaten.length >= 2) {
      const eenheden = bundelOorzaakKetens(ketenKandidaten, lang);
      for (const e of eenheden) {
        if (e.soort !== 'keten') continue;
        const leden = e.keten.alleIds
          .map((id) => perIdMap.get(id))
          .filter((x): x is MeldingEcosysteemGebeurtenis => Boolean(x));
        if (leden.length < 2) continue;
        for (const lid of leden) verwerkteIds.add(lid.id);
        const wortelAnker = herkenMerkEnAnker(e.keten.wortel, lang);
        groepen.push(
          maakGroepVanLeden({
            sleutel: `keten:${e.keten.sleutel}:${e.keten.wortel.id}`,
            soort: 'oorzaak-keten',
            typeSleutel: 'oorzaak-keten',
            titelUk: `Першопричина · ${subdomeinMenselijkLabel(e.keten.wortel.subdomein, lang)}`,
            titelNl: `Oorzaak · ${subdomeinMenselijkLabel(e.keten.wortel.subdomein, lang)}`,
            merkSleutel: wortelAnker.merkSleutel,
            icoon: 'keten',
            toon: 'oorzaak',
            leden,
            keten: e.keten,
            zoekActief,
          }),
        );
      }
    }
  }

  // 2) Розподіл решти подій по кошиках (окремо, власні комбінації або таксономія).
  type EmmerMeta = {
    soort: MeldingGroepSoort;
    typeSleutel: MeldingGroep['typeSleutel'];
    titelUk: string;
    titelNl: string;
    merkSleutel: string | null;
    icoon: PulsIcoonSoort;
    toon: PulsKleurToon;
    venster: MeldingGroepTijdVenster;
    customBundelId?: string;
    items: MeldingEcosysteemGebeurtenis[];
  };
  const emmers = new Map<string, EmmerMeta>();

  for (const g of kandidaten) {
    if (verwerkteIds.has(g.id)) continue;
    const typeSleutel = typePerId.get(g.id)!;
    const isKritiek = kritiekPerId.get(g.id) === true;
    const regel = voorkeuren.perTypeRegels[isKritiek ? 'beveiliging' : typeSleutel] ?? voorkeuren.perTypeRegels[typeSleutel];

    if (regel?.groeperen === false) {
      const anker = groepAnkerVoorTaxonomie(g, typeSleutel, isKritiek, lang);
      groepen.push(
        maakGroepVanLeden({
          sleutel: `los:${g.id}`,
          soort: 'los',
          typeSleutel: isKritiek ? 'beveiliging-kritiek' : typeSleutel,
          titelUk: anker.titelUk,
          titelNl: anker.titelNl,
          merkSleutel: anker.merkSleutel,
          icoon: anker.icoon,
          toon: anker.toon,
          leden: [g],
          zoekActief,
        }),
      );
      continue;
    }

    const venster = regel?.tijdVenster ?? voorkeuren.tijdVenster;

    // Критичні запити безпеки не потрапляють до користувацьких об'єднань, якщо ввімкнено beveiligingKritiekApart.
    const bundel =
      !isKritiek && (voorkeuren.modus === 'slim' || voorkeuren.modus === 'aangepast')
        ? vindAangepasteBundel(typeSleutel, voorkeuren)
        : null;

    if (bundel) {
      const emmerSleutel = `bundel:${bundel.id}:${venster}`;
      const bestaand = emmers.get(emmerSleutel);
      if (bestaand) {
        bestaand.items.push(g);
      } else {
        const icoonKandidaat = bundel.icoon;
        const bekendeOpSleutel =
          icoonKandidaat in GROEP_TYPE_META
            ? GROEP_TYPE_META[icoonKandidaat as MeldingGroepTypeSleutel]
            : Object.values(GROEP_TYPE_META).find((m) => m.merkSleutel === icoonKandidaat);
        const geldigeIconen: readonly PulsIcoonSoort[] = [
          'schild-alarm', 'schild-ok', 'sleutel', 'post', 'wolk', 'agenda', 'ai', 'keten', 'huis', 'code', 'laptop', 'puzzel', 'systeem', 'bel',
        ];
        const directeIcoon = (geldigeIconen as readonly string[]).includes(icoonKandidaat)
          ? (icoonKandidaat as PulsIcoonSoort)
          : null;
        emmers.set(emmerSleutel, {
          soort: 'aangepaste-bundel',
          typeSleutel: 'aangepast',
          titelUk: bundel.naamUk,
          titelNl: bundel.naamNl,
          merkSleutel: bekendeOpSleutel ? bekendeOpSleutel.merkSleutel : null,
          icoon: bekendeOpSleutel ? bekendeOpSleutel.icoon : (directeIcoon ?? 'systeem'),
          toon: bekendeOpSleutel ? bekendeOpSleutel.toon : 'besluit',
          venster,
          customBundelId: bundel.id,
          items: [g],
        });
      }
      continue;
    }

    if (isKritiek) {
      const emmerSleutel = `kritiek:${venster}`;
      const bestaand = emmers.get(emmerSleutel);
      if (bestaand) {
        bestaand.items.push(g);
      } else {
        const anker = groepAnkerVoorTaxonomie(g, typeSleutel, true, lang);
        emmers.set(emmerSleutel, {
          soort: 'beveiliging-kritiek',
          typeSleutel: 'beveiliging-kritiek',
          titelUk: anker.titelUk,
          titelNl: anker.titelNl,
          merkSleutel: anker.merkSleutel,
          icoon: anker.icoon,
          toon: anker.toon,
          venster,
          items: [g],
        });
      }
      continue;
    }

    const dimensies: ReadonlyArray<MeldingGroepDimensie> =
      voorkeuren.modus === 'per_dienst'
        ? ['dienst']
        : regel?.dimensies && regel.dimensies.length > 0
          ? regel.dimensies
          : voorkeuren.dimensies;

    const dimSleutel = bouwDimensieSleutel(g, typeSleutel, dimensies, lang);
    const emmerSleutel = `tax:${voorkeuren.modus}:${dimSleutel}:${venster}`;
    const bestaand = emmers.get(emmerSleutel);
    if (bestaand) {
      bestaand.items.push(g);
    } else {
      const anker = groepAnkerVoorTaxonomie(g, typeSleutel, false, lang);
      emmers.set(emmerSleutel, {
        soort: 'taxonomie',
        typeSleutel,
        titelUk: anker.titelUk,
        titelNl: anker.titelNl,
        merkSleutel: anker.merkSleutel,
        icoon: anker.icoon,
        toon: anker.toon,
        venster,
        items: [g],
      });
    }
  }

  // 3) Розбиття за часовими розривами (gap-clustering) усередині кожного кошика.
  for (const [emmerSleutel, emmer] of emmers.entries()) {
    const gesorteerd = sorteerLedenNieuwstEerst(emmer.items);
    const clusters = splitsOpTijdVenster(gesorteerd, emmer.venster);
    clusters.forEach((cluster, idx) => {
      const clusterSleutel = clusters.length === 1 ? emmerSleutel : `${emmerSleutel}#${idx + 1}`;
      groepen.push(
        maakGroepVanLeden({
          sleutel: clusterSleutel,
          soort: emmer.soort,
          typeSleutel: emmer.typeSleutel,
          titelUk: emmer.titelUk,
          titelNl: emmer.titelNl,
          merkSleutel: emmer.merkSleutel,
          icoon: emmer.icoon,
          toon: emmer.toon,
          leden: cluster,
          customBundelId: emmer.customBundelId,
          zoekActief,
        }),
      );
    });
  }

  return rondAf(groepen, voorkeuren);
}

function rondAf(groepen: MeldingGroep[], voorkeuren: MeldingGroeperingVoorkeuren): MeldingGegroepeerdeStroom {
  const gesorteerd = [...groepen].sort((a, b) => {
    if (b.laatstBijgewerktOp !== a.laatstBijgewerktOp) return b.laatstBijgewerktOp - a.laatstBijgewerktOp;
    return a.sleutel.localeCompare(b.sleutel);
  });
  let totaalMeldingen = 0;
  let ongelezenMeldingen = 0;
  let ongelezenGroepen = 0;
  for (const gr of gesorteerd) {
    totaalMeldingen += gr.totaalAantal;
    ongelezenMeldingen += gr.ongelezenAantal;
    if (gr.ongelezenAantal > 0) ongelezenGroepen += 1;
  }
  const belTeller = voorkeuren.belTellerModus === 'meldingen' ? ongelezenMeldingen : ongelezenGroepen;
  return {
    groepen: gesorteerd,
    totaalMeldingen,
    totaalGroepen: gesorteerd.length,
    ongelezenMeldingen,
    ongelezenGroepen,
    belTeller,
  };
}

/**
 * Обчислює ієрархічний лічильник для дзвіночка лише за непрочитаними видимими подіями
 * (`isMeldingOngelezen`), щоб прочитані/архівні події не склеювали часові вікна
 * і не спотворювали кількість непрочитаних груп (`belTeller`).
 */
export function berekenBelTeller(
  stroomVoorBel: ReadonlyArray<MeldingEcosysteemGebeurtenis>,
  voorkeuren?: MeldingGroeperingVoorkeuren,
  opties?: { lang?: Taal; gebruikKeten?: boolean; nu?: number },
): { belTeller: number; ongelezenGroepen: number; ongelezenMeldingen: number } {
  const ongelezen = stroomVoorBel.filter((g) => isMeldingOngelezen(g));
  const resultaat = groepeerMeldingen(ongelezen, voorkeuren, {
    lang: opties?.lang,
    tab: 'nieuw',
    gebruikKeten: opties?.gebruikKeten,
    nu: opties?.nu,
  });
  return {
    belTeller: resultaat.belTeller,
    ongelezenGroepen: resultaat.ongelezenGroepen,
    ongelezenMeldingen: resultaat.ongelezenMeldingen,
  };
}
