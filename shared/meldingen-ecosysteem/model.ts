// Модель даних єдиної екосистеми сповіщень («застосунок у застосунку», GEMINI-002).
// Усі типи та нормалізатори сумісні як із сервером (Node.js), так і з оглядачем (React).
import { LINK_DIENSTEN, routeerMeldingLink, type LinkDienst } from '../melding-link';
import { isBekendeSoort, soortInfo, typeVanBron } from '../melding-soorten';
import { isMeldingType, voorkeurVoor, type MeldingType, type TypeVoorkeur } from '../melding-typen';

export const SUBDOMEINEN = ['hub', 'id', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'mcp', 'api', 'admin', 'systeem'] as const;
export type MeldingSubdomein = (typeof SUBDOMEINEN)[number];

export const KANALEN = ['beveiliging', 'mail', 'cloud', 'ai', 'mcp', 'github', 'huis', 'pc_agent', 'extensie', 'systeem', 'app', 'pagina'] as const;
export type MeldingKanaal = (typeof KANALEN)[number];

export const PRIORITEITEN = ['kritiek', 'hoog', 'normaal', 'laag'] as const;
export type MeldingPrioriteit = (typeof PRIORITEITEN)[number];

export const GEBEURTENIS_STATUSSEN = ['nieuw', 'gelezen', 'uitgesteld', 'archief', 'opgelost'] as const;
export type MeldingGebeurtenisStatus = (typeof GEBEURTENIS_STATUSSEN)[number];

export const VENSTER_MODI = ['kompakt', 'normaal', 'breed', 'volledig'] as const;
export type VensterModus = (typeof VENSTER_MODI)[number];

export const VEEG_ACTIES = ['gelezen', 'ongelezen', 'archief', 'uitstellen', 'uitklappen', 'geen'] as const;
export type VeegActie = (typeof VEEG_ACTIES)[number];

export const AI_MODI = ['beide', 'intern', 'extern', 'uit'] as const;
export type AiModus = (typeof AI_MODI)[number];

export const AI_AANBIEDERS_KEUZE = ['gemini', 'claude', 'openai', 'grok', 'autoclaw'] as const;
export type AiAanbiederKeuze = (typeof AI_AANBIEDERS_KEUZE)[number];

export type RuimteType = 'prive' | 'technisch';

export const MELDING_KAPSEL_AFLEVERING_VLAG = 'melding-kapsel-aflevering-v1' as const;
export type OntvangstStaat = 'wacht' | 'afgeleverd' | 'gelezen';

export type MeldingBijlage = {
  id: string;
  naam: string;
  mime: string;
  grootteBytes: number;
  url?: string;
  inhoudBase64?: string;
  tekstVoorbeeld?: string;
  bronDienst?: MeldingSubdomein;
  berichtId?: string;
  bijlageId?: string;
  accountId?: string;
  meta?: Record<string, string>;
};

export type MeldingActie = {
  id: string;
  labelUk: string;
  labelNl: string;
  soort: 'navigeer' | 'status' | 'api' | 'ai' | 'bijlage';
  statusDoel?: MeldingGebeurtenisStatus;
  href?: string;
  tab?: string;
  uitstelMinuten?: number;
  bevestigingNodig?: boolean;
  verlooptOp?: number | null;
  alUitgevoerd?: boolean;
  verouderdRedenUk?: string;
  verouderdRedenNl?: string;
};

export type MeldingAiSamenvatting = {
  bron: 'intern' | 'extern';
  aanbieder?: string;
  samenvatting: string;
  oorzaak: string;
  advies: string;
  aanbevolenActies: string[];
  risico: MeldingPrioriteit;
  opgesteldOp: number;
  geschoond: boolean;
};

export type MeldingEcosysteemGebeurtenis = {
  id: string;
  ruimte: RuimteType;
  externeSleutel: string;
  kanaal: MeldingKanaal;
  subdomein: MeldingSubdomein;
  bron: string;
  prioriteit: MeldingPrioriteit;
  status: MeldingGebeurtenisStatus;
  titel: string;
  bericht: string;
  uitleg: string;
  contextLabel: string;
  herhalingen: number;
  uitgesteldTot: number | null;
  afgeleverdOp?: number | null;
  gelezenOp?: number | null;
  autoGearchiveerd?: boolean;
  bijlagen: MeldingBijlage[];
  acties: MeldingActie[];
  meta: Record<string, unknown>;
  aiSamenvatting: MeldingAiSamenvatting | null;
  aangemaaktOp: number;
  bijgewerktOp: number;
};

export type VensterGeometrie = {
  x: number;
  y: number;
  breedte: number;
  hoogte: number;
  modus: VensterModus;
  vastgepind: boolean;
  minimalePil: boolean;
};

export type VeegRegels = {
  actief: boolean;
  drempelPx: number;
  links: VeegActie;
  rechts: VeegActie;
  trilling: boolean;
};

export type KanaalVoorkeur = {
  actief: boolean;
  popUp: boolean;
  geluid: boolean;
  drempelPrioriteit: MeldingPrioriteit;
};

export type BijlageWeergaveVoorkeur = {
  inlineSpeler: boolean;
  autoMetadata: boolean;
  maxVoorbeeldMb: number;
  hexFallback: boolean;
};

export type AiInstelling = {
  modus: AiModus;
  aanbieder: AiAanbiederKeuze;
  autoSamenvatting: boolean;
  alleenLokaalVoorBeveiliging: boolean;
};

export type StilleUrenEcosysteem = {
  actief: boolean;
  van: string;
  tot: string;
  kritiekStilOmzeilen: boolean;
};

export const MAIL_MELDING_MODI = [
  'antwoorden_en_belangrijk',
  'alleen_antwoorden',
  'alle',
  'alleen_teller',
  'uit',
] as const;
export type MailMeldingModus = (typeof MAIL_MELDING_MODI)[number];

export type MailMeldingVoorkeuren = {
  modus: MailMeldingModus;
  antwoordenOpMij: boolean;
  metBijlagen: boolean;
  popUpVoorAntwoorden: boolean;
  snelleActiesInPaneel: boolean;
};

export function standaardMailMeldingVoorkeuren(): MailMeldingVoorkeuren {
  return {
    modus: 'antwoorden_en_belangrijk',
    antwoordenOpMij: true,
    metBijlagen: true,
    popUpVoorAntwoorden: true,
    snelleActiesInPaneel: true,
  };
}

export function normaliseerMailMeldingVoorkeuren(raw: unknown): MailMeldingVoorkeuren {
  const def = standaardMailMeldingVoorkeuren();
  if (!isRecord(raw)) return def;
  return {
    modus: kiesEnum(raw.modus, MAIL_MELDING_MODI, def.modus),
    antwoordenOpMij: raw.antwoordenOpMij !== false,
    metBijlagen: raw.metBijlagen !== false,
    popUpVoorAntwoorden: raw.popUpVoorAntwoorden !== false,
    snelleActiesInPaneel: raw.snelleActiesInPaneel !== false,
  };
}

export const GROEP_MODI = ['slim', 'per_dienst', 'aangepast', 'uit'] as const;
export type MeldingGroepModus = (typeof GROEP_MODI)[number];

export const BEL_TELLER_MODI = ['groepen', 'meldingen'] as const;
export type BelTellerModus = (typeof BEL_TELLER_MODI)[number];

export const GROEP_TIJD_VENSTERS = ['15m', '1u', '6u', '24u', 'alles'] as const;
export type MeldingGroepTijdVenster = (typeof GROEP_TIJD_VENSTERS)[number];

export const GROEP_DIMENSIES = ['dienst', 'soort', 'bronOfAccount', 'subdomein', 'ernst'] as const;
export type MeldingGroepDimensie = (typeof GROEP_DIMENSIES)[number];

export const GROEP_TYPESLEUTELS = [
  'beveiliging',
  'aanmelding',
  'sleutelkluis',
  'github',
  'mail',
  'telegram',
  'uitrol',
  'ai',
  'cloud',
  'mcp',
  'huis',
  'pc_agent',
  'extensie',
  'systeem',
] as const;
export type MeldingGroepTypeSleutel = (typeof GROEP_TYPESLEUTELS)[number];

export type MeldingGroepPerTypeRegel = {
  groeperen: boolean;
  dimensies: MeldingGroepDimensie[];
  tijdVenster: MeldingGroepTijdVenster;
  customBundelId?: string;
};

export type MeldingAangepasteBundel = {
  id: string; // sanitized [a-z0-9_-]{2,40}
  naamUk: string; // max 80 chars
  naamNl: string; // max 80 chars
  icoon: string; // semantic icon id or merk key
  types: MeldingGroepTypeSleutel[];
};

export type MeldingGroeperingVoorkeuren = {
  modus: MeldingGroepModus; // default: 'slim'
  belTellerModus: BelTellerModus; // default: 'groepen'
  tijdVenster: MeldingGroepTijdVenster; // default: '24u'
  beveiligingKritiekApart: boolean; // default: true
  dimensies: MeldingGroepDimensie[]; // default: ['dienst', 'soort']
  perTypeRegels: Partial<Record<MeldingGroepTypeSleutel, MeldingGroepPerTypeRegel>>;
  aangepasteBundels: MeldingAangepasteBundel[];
};

export type MeldingEcosysteemProfiel = {
  versie: number;
  ruimte: RuimteType;
  geometrie: VensterGeometrie;
  veeg: VeegRegels;
  standaardUitgeklapt?: boolean;
  autoGelezenBijZicht?: boolean;
  contextAdaptatie: boolean;
  toonBannersInCentrum: boolean;
  geluidGlobaal: boolean;
  toastSeconden: number;
  bewaarDagen: number;
  stilleUren: StilleUrenEcosysteem;
  bijlageWeergave: BijlageWeergaveVoorkeur;
  ai: AiInstelling;
  kanalen: Record<MeldingKanaal, KanaalVoorkeur>;
  groepering: MeldingGroeperingVoorkeuren;
  mailMeldingen: MailMeldingVoorkeuren;
  bijgewerktOp: number;
};

export type SubdomeinContext = {
  subdomein: MeldingSubdomein;
  accent: string;
  tintAchtergrond: string;
  naamUk: string;
  naamNl: string;
  snelFilters: MeldingKanaal[];
};

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));

const kiesEnum = <T extends string>(v: unknown, lijst: readonly T[], fallback: T): T =>
  (typeof v === 'string' && (lijst as readonly string[]).includes(v) ? (v as T) : fallback);

const begrensGetal = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

const HH_MM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Перевіряє посилання у сповіщеннях, діях та вкладеннях: дозволяє лише відносні шляхи сторінки (/ або #), HTTPS або локальний HTTP (для тестів). Відкидає javascript:, data:, vbscript:, file:, // та керувальні символи. */
export function veiligeMeldingUrl(raw: unknown, maxLen = 800): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (!s || s.length > maxLen) return undefined;
  if (/[\u0000-\u001f\u007f\\]/.test(s)) return undefined;
  if (s.startsWith('#')) return s;
  if (s.startsWith('/')) {
    if (s.startsWith('//')) return undefined;
    return s;
  }
  try {
    const u = new URL(s);
    if (u.protocol === 'https:') return u.href;
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]')) {
      return u.href;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * MELDLINK-001: посилання сторінки зі сповіщення → абсолютна адреса ДІЙСНОЇ сторінки (shared/melding-link.ts), потім та сама
 * перевірка безпеки. Відносний шлях отримує піддомен джерела (subdomein), а не той, де сповіщення читають.
 * Paginalink van een melding → absolute adres van een bestaande pagina, daarna dezelfde veiligheidscontrole.
 */
export function veiligePaginaLink(raw: unknown, hint: { soort?: string; subdomein?: string } = {}, maxLen = 800): string | undefined {
  const sub = String(hint.subdomein || '');
  const dienst = sub === 'id' ? 'identity' : (LINK_DIENSTEN as readonly string[]).includes(sub) ? (sub as LinkDienst) : undefined;
  return veiligeMeldingUrl(routeerMeldingLink(raw, { soort: hint.soort, dienst }) || undefined, maxLen);
}

export function standaardKanaalVoorkeuren(): Record<MeldingKanaal, KanaalVoorkeur> {
  const base = (drempelPrioriteit: MeldingPrioriteit = 'laag', popUp = true, geluid = true): KanaalVoorkeur => ({
    actief: true,
    popUp,
    geluid,
    drempelPrioriteit,
  });
  return {
    beveiliging: base('laag', true, true),
    mail: base('normaal', true, true),
    cloud: base('normaal', true, false),
    ai: base('normaal', true, true),
    mcp: base('normaal', true, false),
    github: base('normaal', true, false),
    huis: base('normaal', true, true),
    pc_agent: base('normaal', true, true),
    extensie: base('normaal', true, false),
    systeem: base('normaal', true, false),
    app: base('normaal', true, false),
    pagina: base('hoog', false, false),
  };
}

export function standaardGroeperingVoorkeuren(): MeldingGroeperingVoorkeuren {
  return {
    modus: 'slim',
    belTellerModus: 'groepen',
    tijdVenster: '24u',
    beveiligingKritiekApart: true,
    dimensies: ['dienst', 'soort'],
    perTypeRegels: {},
    aangepasteBundels: [],
  };
}

function uniekEnumLijst<T extends string>(raw: unknown, geldigeWaarden: readonly T[], maxAantal: number): T[] {
  if (!Array.isArray(raw)) return [];
  const gezien = new Set<T>();
  for (const item of raw) {
    if (typeof item === 'string' && (geldigeWaarden as readonly string[]).includes(item)) {
      gezien.add(item as T);
      if (gezien.size >= maxAantal) break;
    }
  }
  return Array.from(gezien);
}

function schoonBundelId(raw: unknown, fallbackNr: number): string {
  const basis = typeof raw === 'string'
    ? raw
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^[-_]+|[-_]+$/g, '')
        .slice(0, 40)
    : '';
  if (basis.length >= 2 && /^[a-z0-9_-]{2,40}$/.test(basis)) return basis;
  return `bundel-${fallbackNr}`;
}

export function normaliseerGroeperingVoorkeuren(raw: unknown): MeldingGroeperingVoorkeuren {
  const def = standaardGroeperingVoorkeuren();
  if (!isRecord(raw)) return def;

  const modus = kiesEnum(raw.modus, GROEP_MODI, def.modus);
  const belTellerModus = kiesEnum(raw.belTellerModus, BEL_TELLER_MODI, def.belTellerModus);
  const tijdVenster = kiesEnum(raw.tijdVenster, GROEP_TIJD_VENSTERS, def.tijdVenster);
  const beveiligingKritiekApart = raw.beveiligingKritiekApart !== false;

  const ruweDimensies = Array.isArray(raw.dimensies)
    ? uniekEnumLijst(raw.dimensies, GROEP_DIMENSIES, GROEP_DIMENSIES.length)
    : [...def.dimensies];
  const dimensies: MeldingGroepDimensie[] =
    ruweDimensies.length === 0 && modus !== 'uit' ? ['dienst'] : ruweDimensies;

  const aangepasteBundels: MeldingAangepasteBundel[] = [];
  const gebruikteBundelIds = new Set<string>();
  if (Array.isArray(raw.aangepasteBundels)) {
    for (const item of raw.aangepasteBundels) {
      if (aangepasteBundels.length >= 20) break;
      if (!isRecord(item)) continue;
      const ruwUk = typeof item.naamUk === 'string' ? item.naamUk.trim().slice(0, 80) : '';
      const ruwNl = typeof item.naamNl === 'string' ? item.naamNl.trim().slice(0, 80) : '';
      const naamUk = ruwUk || ruwNl;
      const naamNl = ruwNl || ruwUk;
      if (!naamUk && !naamNl) continue;
      let id = schoonBundelId(item.id, aangepasteBundels.length + 1);
      if (gebruikteBundelIds.has(id)) {
        let teller = 2;
        while (gebruikteBundelIds.has(`${id.slice(0, 35)}-${teller}`)) teller += 1;
        id = `${id.slice(0, 35)}-${teller}`;
      }
      gebruikteBundelIds.add(id);
      const ruwIcoon = typeof item.icoon === 'string' ? item.icoon.trim().slice(0, 40) : '';
      const icoon = ruwIcoon && /^[a-z0-9_-]{1,40}$/i.test(ruwIcoon) ? ruwIcoon : 'layers';
      const types = uniekEnumLijst(item.types, GROEP_TYPESLEUTELS, GROEP_TYPESLEUTELS.length);
      aangepasteBundels.push({
        id,
        naamUk,
        naamNl,
        icoon,
        types,
      });
    }
  }

  const perTypeRegels: Partial<Record<MeldingGroepTypeSleutel, MeldingGroepPerTypeRegel>> = {};
  if (isRecord(raw.perTypeRegels)) {
    for (const sleutel of GROEP_TYPESLEUTELS) {
      const r = raw.perTypeRegels[sleutel];
      if (!isRecord(r)) continue;
      const groeperen = r.groeperen !== false;
      const rDims = Array.isArray(r.dimensies)
        ? uniekEnumLijst(r.dimensies, GROEP_DIMENSIES, GROEP_DIMENSIES.length)
        : [...dimensies];
      const normDims: MeldingGroepDimensie[] =
        rDims.length === 0 && groeperen ? ['dienst'] : rDims;
      const rVenster = kiesEnum(r.tijdVenster, GROEP_TIJD_VENSTERS, tijdVenster);
      const ruwBundelId = typeof r.customBundelId === 'string' ? r.customBundelId.trim() : '';
      const customBundelId = ruwBundelId && gebruikteBundelIds.has(ruwBundelId) ? ruwBundelId : undefined;
      perTypeRegels[sleutel] = {
        groeperen,
        dimensies: normDims,
        tijdVenster: rVenster,
        ...(customBundelId ? { customBundelId } : {}),
      };
    }
  }

  return {
    modus,
    belTellerModus,
    tijdVenster,
    beveiligingKritiekApart,
    dimensies,
    perTypeRegels,
    aangepasteBundels,
  };
}

export function standaardProfiel(ruimte: RuimteType = 'prive'): MeldingEcosysteemProfiel {
  return {
    versie: 3,
    ruimte,
    geometrie: {
      x: 24,
      y: 72,
      breedte: 460,
      hoogte: 600,
      modus: 'normaal',
      vastgepind: false,
      minimalePil: false,
    },
    veeg: {
      actief: true,
      drempelPx: 72,
      links: 'archief',
      rechts: 'ongelezen',
      trilling: true,
    },
    standaardUitgeklapt: false,
    autoGelezenBijZicht: true,
    contextAdaptatie: true,
    toonBannersInCentrum: true,
    geluidGlobaal: true,
    toastSeconden: 4,
    bewaarDagen: 30,
    stilleUren: {
      actief: false,
      van: '23:00',
      tot: '07:30',
      kritiekStilOmzeilen: true,
    },
    bijlageWeergave: {
      inlineSpeler: true,
      autoMetadata: true,
      maxVoorbeeldMb: 25,
      hexFallback: true,
    },
    ai: {
      modus: 'beide',
      aanbieder: 'gemini',
      autoSamenvatting: false,
      alleenLokaalVoorBeveiliging: true,
    },
    kanalen: standaardKanaalVoorkeuren(),
    groepering: standaardGroeperingVoorkeuren(),
    mailMeldingen: standaardMailMeldingVoorkeuren(),
    bijgewerktOp: 0,
  };
}

export function normaliseerProfiel(raw: unknown, ruimte: RuimteType = 'prive'): MeldingEcosysteemProfiel {
  const def = standaardProfiel(ruimte);
  if (!isRecord(raw)) return def;

  const gRaw = isRecord(raw.geometrie) ? raw.geometrie : {};
  const vRaw = isRecord(raw.veeg) ? raw.veeg : {};
  const sRaw = isRecord(raw.stilleUren) ? raw.stilleUren : {};
  const bRaw = isRecord(raw.bijlageWeergave) ? raw.bijlageWeergave : {};
  const aRaw = isRecord(raw.ai) ? raw.ai : {};
  const kRaw = isRecord(raw.kanalen) ? raw.kanalen : {};

  const kanalen = { ...def.kanalen };
  for (const k of KANALEN) {
    const item = isRecord(kRaw[k]) ? kRaw[k] : null;
    if (item) {
      kanalen[k] = {
        actief: item.actief !== false,
        popUp: item.popUp !== false,
        geluid: Boolean(item.geluid),
        drempelPrioriteit: kiesEnum(item.drempelPrioriteit, PRIORITEITEN, def.kanalen[k].drempelPrioriteit),
      };
    }
  }
  // Безпека завжди активна у списку: критичні події безпеки неможливо повністю приховати.
  kanalen.beveiliging.actief = true;

  const rawVersie = begrensGetal(raw.versie, 1, 10, 1);
  const rechtsNorm =
    rawVersie < 3 && vRaw.links === 'archief' && (vRaw.rechts === 'gelezen' || vRaw.rechts === 'archief')
      ? 'ongelezen'
      : kiesEnum(vRaw.rechts, VEEG_ACTIES, def.veeg.rechts);

  return {
    versie: 3,
    ruimte: raw.ruimte === 'technisch' || ruimte === 'technisch' ? (ruimte === 'technisch' ? 'technisch' : 'prive') : 'prive',
    geometrie: {
      x: begrensGetal(gRaw.x, 0, 4000, def.geometrie.x),
      y: begrensGetal(gRaw.y, 0, 4000, def.geometrie.y),
      breedte: begrensGetal(gRaw.breedte, 310, 1600, def.geometrie.breedte),
      hoogte: begrensGetal(gRaw.hoogte, 300, 1400, def.geometrie.hoogte),
      modus: kiesEnum(gRaw.modus, VENSTER_MODI, def.geometrie.modus),
      vastgepind: Boolean(gRaw.vastgepind),
      minimalePil: Boolean(gRaw.minimalePil),
    },
    veeg: {
      actief: vRaw.actief !== false,
      drempelPx: begrensGetal(vRaw.drempelPx, 48, 180, def.veeg.drempelPx),
      links: kiesEnum(vRaw.links, VEEG_ACTIES, def.veeg.links),
      rechts: rechtsNorm,
      trilling: vRaw.trilling !== false,
    },
    standaardUitgeklapt: Boolean(raw.standaardUitgeklapt),
    autoGelezenBijZicht: raw.autoGelezenBijZicht !== false,
    contextAdaptatie: raw.contextAdaptatie !== false,
    toonBannersInCentrum: raw.toonBannersInCentrum !== false,
    geluidGlobaal: raw.geluidGlobaal !== false,
    toastSeconden: begrensGetal(raw.toastSeconden, 2, 30, def.toastSeconden),
    bewaarDagen: begrensGetal(raw.bewaarDagen, 1, 365, def.bewaarDagen),
    stilleUren: {
      actief: Boolean(sRaw.actief),
      van: typeof sRaw.van === 'string' && HH_MM_RE.test(sRaw.van) ? sRaw.van : def.stilleUren.van,
      tot: typeof sRaw.tot === 'string' && HH_MM_RE.test(sRaw.tot) ? sRaw.tot : def.stilleUren.tot,
      kritiekStilOmzeilen: sRaw.kritiekStilOmzeilen !== false,
    },
    bijlageWeergave: {
      inlineSpeler: bRaw.inlineSpeler !== false,
      autoMetadata: bRaw.autoMetadata !== false,
      maxVoorbeeldMb: begrensGetal(bRaw.maxVoorbeeldMb, 1, 100, def.bijlageWeergave.maxVoorbeeldMb),
      hexFallback: bRaw.hexFallback !== false,
    },
    ai: {
      modus: kiesEnum(aRaw.modus, AI_MODI, def.ai.modus),
      aanbieder: kiesEnum(aRaw.aanbieder, AI_AANBIEDERS_KEUZE, def.ai.aanbieder),
      autoSamenvatting: Boolean(aRaw.autoSamenvatting),
      alleenLokaalVoorBeveiliging: aRaw.alleenLokaalVoorBeveiliging !== false,
    },
    kanalen,
    groepering: normaliseerGroeperingVoorkeuren(raw.groepering),
    mailMeldingen: normaliseerMailMeldingVoorkeuren(raw.mailMeldingen),
    bijgewerktOp: begrensGetal(raw.bijgewerktOp, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

export function normaliseerBijlagen(raw: unknown): MeldingBijlage[] {
  if (!Array.isArray(raw)) return [];
  const uit: MeldingBijlage[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!isRecord(item)) continue;
    const naam = String(item.naam || '').trim().slice(0, 240);
    if (!naam) continue;
    const veiligUrl = veiligeMeldingUrl(item.url, 800);
    uit.push({
      id: String(item.id || `bijlage-${uit.length + 1}`).slice(0, 80),
      naam,
      mime: String(item.mime || 'application/octet-stream').trim().slice(0, 120),
      grootteBytes: begrensGetal(item.grootteBytes, 0, 500_000_000, 0),
      ...(veiligUrl ? { url: veiligUrl } : {}),
      ...(typeof item.inhoudBase64 === 'string' && item.inhoudBase64.length <= 2_500_000 ? { inhoudBase64: item.inhoudBase64 } : {}),
      ...(typeof item.tekstVoorbeeld === 'string' ? { tekstVoorbeeld: item.tekstVoorbeeld.slice(0, 64_000) } : {}),
      ...(typeof item.bronDienst === 'string' ? { bronDienst: kiesEnum(item.bronDienst, SUBDOMEINEN, 'hub') } : {}),
      ...(typeof item.berichtId === 'string' ? { berichtId: item.berichtId.slice(0, 160) } : {}),
      ...(typeof item.bijlageId === 'string' ? { bijlageId: item.bijlageId.slice(0, 160) } : {}),
      ...(typeof item.accountId === 'string' ? { accountId: item.accountId.slice(0, 160) } : {}),
    });
  }
  return uit;
}

export function normaliseerActies(raw: unknown, hint: { soort?: string; subdomein?: string } = {}): MeldingActie[] {
  if (!Array.isArray(raw)) return [];
  const soorten = ['navigeer', 'status', 'api', 'ai', 'bijlage'] as const;
  const uit: MeldingActie[] = [];
  for (const item of raw.slice(0, 10)) {
    if (!isRecord(item)) continue;
    const id = String(item.id || '').trim().slice(0, 64);
    const labelUk = String(item.labelUk || item.label || '').trim().slice(0, 120);
    const labelNl = String(item.labelNl || item.label || labelUk).trim().slice(0, 120);
    if (!id || (!labelUk && !labelNl)) continue;
    // Лише «navigeer» веде на сторінку сайту; «api» — це адреса запиту, її не переписуємо.
    const veiligHref = item.soort === 'navigeer' ? veiligePaginaLink(item.href, hint, 500) : veiligeMeldingUrl(item.href, 500);
    const verlooptRaw = Number(item.verlooptOp ?? item.expiresAt);
    uit.push({
      id,
      labelUk: labelUk || labelNl,
      labelNl: labelNl || labelUk,
      soort: kiesEnum(item.soort, soorten, 'status'),
      ...(item.statusDoel ? { statusDoel: kiesEnum(item.statusDoel, GEBEURTENIS_STATUSSEN, 'gelezen') } : {}),
      ...(veiligHref ? { href: veiligHref } : {}),
      ...(typeof item.tab === 'string' && item.tab.trim() ? { tab: item.tab.trim().slice(0, 64) } : {}),
      ...(Number.isFinite(Number(item.uitstelMinuten)) ? { uitstelMinuten: begrensGetal(item.uitstelMinuten, 1, 43_200, 30) } : {}),
      ...(item.bevestigingNodig ? { bevestigingNodig: true } : {}),
      ...(Number.isFinite(verlooptRaw) && verlooptRaw > 0 ? { verlooptOp: Math.trunc(verlooptRaw) } : {}),
      ...(item.alUitgevoerd === true ? { alUitgevoerd: true } : {}),
      ...(typeof item.verouderdRedenUk === 'string' && item.verouderdRedenUk.trim()
        ? { verouderdRedenUk: item.verouderdRedenUk.trim().slice(0, 240) }
        : {}),
      ...(typeof item.verouderdRedenNl === 'string' && item.verouderdRedenNl.trim()
        ? { verouderdRedenNl: item.verouderdRedenNl.trim().slice(0, 240) }
        : {}),
    });
  }
  return uit;
}

const KANAAL_ALIASSEN: Readonly<Record<string, MeldingKanaal>> = {
  post: 'mail',
  email: 'mail',
  'e-mail': 'mail',
  wolk: 'cloud',
  opslag: 'cloud',
  bestanden: 'cloud',
  code: 'github',
  git: 'github',
  uitrol: 'systeem',
  beheer: 'systeem',
  toegang: 'beveiliging',
  auth: 'beveiliging',
};

function normaliseerKanaalInvoer(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const k = raw.trim().toLowerCase();
  return KANAAL_ALIASSEN[k] ?? raw;
}

export function normaliseerKanaalAlias(raw: unknown): MeldingKanaal | null {
  const genorm = normaliseerKanaalInvoer(raw);
  if (typeof genorm !== 'string') return null;
  const k = genorm.trim().toLowerCase();
  return (KANALEN as readonly string[]).includes(k) ? (k as MeldingKanaal) : null;
}

export function normaliseerGebeurtenis(raw: Record<string, unknown>, fallbackRuimte?: RuimteType): MeldingEcosysteemGebeurtenis {
  const ai = isRecord(raw.ai_samenvatting ?? raw.aiSamenvatting)
    ? (raw.ai_samenvatting ?? raw.aiSamenvatting) as Record<string, unknown>
    : null;
  const nu = Date.now();
  const ts = (v: unknown, fb = nu) => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v) {
      const p = Date.parse(v);
      if (Number.isFinite(p)) return p;
    }
    return fb;
  };
  const optTs = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = ts(v, 0);
    return n > 0 ? n : null;
  };
  const schoonMeta = (() => {
    if (!isRecord(raw.meta)) return {};
    const kopie: Record<string, unknown> = { ...raw.meta };
    if ('link' in kopie) {
      const veilig = veiligePaginaLink(kopie.link, { soort: String(raw.bron || ''), subdomein: String(raw.subdomein || '') }, 500);
      if (veilig) kopie.link = veilig;
      else delete kopie.link;
    }
    return kopie;
  })();
  const statusNorm = kiesEnum(raw.status, GEBEURTENIS_STATUSSEN, 'nieuw');
  const ruweAfgeleverd = optTs(raw.afgeleverd_op ?? raw.afgeleverdOp);
  const ruweGelezen = optTs(raw.gelezen_op ?? raw.gelezenOp);
  const aangemaaktOp = ts(raw.aangemaakt_op ?? raw.aangemaaktOp, nu);
  const bijgewerktOp = ts(raw.bijgewerkt_op ?? raw.bijgewerktOp, nu);
  return {
    id: String(raw.id || ''),
    ruimte: raw.ruimte === 'technisch' ? 'technisch' : raw.ruimte === 'prive' ? 'prive' : (fallbackRuimte ?? 'prive'),
    externeSleutel: String(raw.externe_sleutel ?? raw.externeSleutel ?? '').slice(0, 180),
    kanaal: kiesEnum(normaliseerKanaalInvoer(raw.kanaal), KANALEN, 'systeem'),
    subdomein: kiesEnum(raw.subdomein, SUBDOMEINEN, 'hub'),
    bron: String(raw.bron || '').slice(0, 120),
    prioriteit: kiesEnum(raw.prioriteit, PRIORITEITEN, 'normaal'),
    status: statusNorm,
    titel: String(raw.titel || '').slice(0, 400),
    bericht: String(raw.bericht || '').slice(0, 4000),
    uitleg: String(raw.uitleg || '').slice(0, 2000),
    contextLabel: String(raw.context_label ?? raw.contextLabel ?? '').slice(0, 240),
    herhalingen: begrensGetal(raw.herhalingen, 1, 99_999, 1),
    uitgesteldTot: raw.uitgesteld_tot || raw.uitgesteldTot ? ts(raw.uitgesteld_tot ?? raw.uitgesteldTot, 0) || null : null,
    afgeleverdOp: ruweAfgeleverd ?? (statusNorm === 'gelezen' ? aangemaaktOp : null),
    gelezenOp: ruweGelezen ?? (statusNorm === 'gelezen' ? bijgewerktOp : null),
    autoGearchiveerd: Boolean(raw.auto_gearchiveerd ?? raw.autoGearchiveerd ?? schoonMeta.autoGearchiveerd),
    bijlagen: normaliseerBijlagen(raw.bijlagen),
    acties: normaliseerActies(raw.acties, { soort: String(raw.bron || ''), subdomein: String(raw.subdomein || '') }),
    meta: schoonMeta,
    aiSamenvatting: ai
      ? {
          bron: ai.bron === 'extern' ? 'extern' : 'intern',
          ...(typeof ai.aanbieder === 'string' ? { aanbieder: ai.aanbieder } : {}),
          samenvatting: String(ai.samenvatting || '').slice(0, 1500),
          oorzaak: String(ai.oorzaak || '').slice(0, 1000),
          advies: String(ai.advies || '').slice(0, 1500),
          aanbevolenActies: Array.isArray(ai.aanbevolenActies) ? ai.aanbevolenActies.map((x) => String(x).slice(0, 200)).slice(0, 8) : [],
          risico: kiesEnum(ai.risico, PRIORITEITEN, 'normaal'),
          opgesteldOp: ts(ai.opgesteldOp, nu),
          geschoond: ai.geschoond !== false,
        }
      : null,
    aangemaaktOp,
    bijgewerktOp,
  };
}

/**
 * Визначає стан квитанції доставки й прочитання (як у месенджері):
 * - 'gelezen' (✓✓ дві галочки): сповіщення доставлено і реально переглянуто / прочитано людиною;
 * - 'afgeleverd' (✓ одна галочка): сповіщення доставлено в панель пристрою, але ще не переглянуто очима;
 * - 'wacht' (⏳ очікування доставки): сповіщення створене або тихо заархівоване на сервері й ще не надійшло в панель користувача.
 */
export function bepaalOntvangstStaat(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'status' | 'afgeleverdOp' | 'gelezenOp'>,
): OntvangstStaat {
  if ((typeof geb.gelezenOp === 'number' && geb.gelezenOp > 0) || geb.status === 'gelezen') {
    return 'gelezen';
  }
  if (typeof geb.afgeleverdOp === 'number' && geb.afgeleverdOp > 0) {
    return 'afgeleverd';
  }
  return 'wacht';
}

/** Перевіряє, чи сповіщення ще непрочитане (кольорове підсвічування й пряма бічна лінія відображаються лише на непрочитаних). */
export function isMeldingOngelezen(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'status' | 'gelezenOp'>,
): boolean {
  if (geb.status === 'gelezen' || geb.status === 'opgelost' || geb.status === 'archief') return false;
  if (typeof geb.gelezenOp === 'number' && geb.gelezenOp > 0 && geb.status !== 'nieuw') return false;
  return geb.status === 'nieuw';
}

export type ActieBeschikbaarheid = {
  beschikbaar: boolean;
  redenUk: string;
  redenNl: string;
};

/**
 * Перевіряє, чи функціональна кнопка пропозиції або дії сповіщення ще актуальна.
 * Якщо дія вже виконана, сповіщення вирішене/заархівоване, термін дії минув або з’явилася новіша подія,
 * яка закрила цю пропозицію — повертає `beschikbaar: false` і людське пояснення причини (`redenUk`, `redenNl`).
 */
export function bepaalActieBeschikbaarheid(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'id' | 'externeSleutel' | 'status' | 'kanaal' | 'subdomein' | 'bron' | 'titel' | 'bericht' | 'bijgewerktOp' | 'meta'>,
  actie?: Pick<MeldingActie, 'id' | 'soort' | 'statusDoel' | 'verlooptOp' | 'alUitgevoerd' | 'verouderdRedenUk' | 'verouderdRedenNl'> | null,
  opties?: {
    uitgevoerdeSleutels?: ReadonlySet<string>;
    stroom?: ReadonlyArray<Pick<MeldingEcosysteemGebeurtenis, 'id' | 'kanaal' | 'subdomein' | 'bron' | 'status' | 'bijgewerktOp' | 'meta'>>;
    nu?: number;
  },
): ActieBeschikbaarheid {
  const nu = typeof opties?.nu === 'number' ? opties.nu : Date.now();
  const actieId = actie?.id || 'bevestig';
  const sleutels = [
    `${geb.id}::${actieId}`,
    geb.externeSleutel ? `${geb.externeSleutel}::${actieId}` : '',
    `${geb.id}::*`,
    geb.externeSleutel ? `${geb.externeSleutel}::*` : '',
  ].filter(Boolean);

  if (actie?.verouderdRedenUk || actie?.verouderdRedenNl) {
    return {
      beschikbaar: false,
      redenUk: actie.verouderdRedenUk || actie.verouderdRedenNl || 'Ця пропозиція більше не актуальна.',
      redenNl: actie.verouderdRedenNl || actie.verouderdRedenUk || 'Dit voorstel is niet meer actueel.',
    };
  }

  if (
    actie?.alUitgevoerd === true ||
    geb.meta?.actieUitgevoerd === true ||
    geb.meta?.verouderd === true ||
    (opties?.uitgevoerdeSleutels && sleutels.some((s) => opties.uitgevoerdeSleutels!.has(s)))
  ) {
    return {
      beschikbaar: false,
      redenUk:
        typeof geb.meta?.verouderdRedenUk === 'string' && geb.meta.verouderdRedenUk.trim()
          ? geb.meta.verouderdRedenUk.trim()
          : 'Цю дію вже було виконано раніше.',
      redenNl:
        typeof geb.meta?.verouderdRedenNl === 'string' && geb.meta.verouderdRedenNl.trim()
          ? geb.meta.verouderdRedenNl.trim()
          : 'Deze actie is al eerder uitgevoerd.',
    };
  }

  if (geb.status === 'opgelost') {
    return {
      beschikbaar: false,
      redenUk: 'Це сповіщення вже позначено вирішеним, тому повторне виконання дії не потрібне.',
      redenNl: 'Deze melding is al als opgelost gemarkeerd; opnieuw uitvoeren is niet nodig.',
    };
  }

  if (geb.status === 'archief') {
    return {
      beschikbaar: false,
      redenUk: 'Сповіщення вже перенесено в архів. Поверніть його з архіву, якщо потрібно відновити дію.',
      redenNl: 'Deze melding staat al in het archief. Zet haar terug uit het archief om de actie te hervatten.',
    };
  }

  const verlooptOp =
    (typeof actie?.verlooptOp === 'number' && actie.verlooptOp > 0 ? actie.verlooptOp : null) ??
    (typeof geb.meta?.actionExpiresAt === 'number' && geb.meta.actionExpiresAt > 0 ? geb.meta.actionExpiresAt : null) ??
    (typeof geb.meta?.verlooptOp === 'number' && geb.meta.verlooptOp > 0 ? geb.meta.verlooptOp : null);
  if (verlooptOp !== null && verlooptOp <= nu) {
    return {
      beschikbaar: false,
      redenUk: 'Термін дії цієї пропозиції вже минув.',
      redenNl: 'De geldigheidsduur van dit voorstel is verstreken.',
    };
  }

  if (geb.meta?.hersteldOp && typeof geb.meta.hersteldOp === 'number' && geb.meta.hersteldOp > 0 && actie?.soort === 'api') {
    return {
      beschikbaar: false,
      redenUk: 'З’єднання вже успішно відновлено автоматично.',
      redenNl: 'De verbinding is al automatisch hersteld.',
    };
  }

  if (opties?.stroom && opties.stroom.length > 1) {
    const bronNorm = (geb.bron || '').toLowerCase();
    const isTijdelijkVoorstel =
      bronNorm.includes('apparaat.nieuw') ||
      bronNorm.includes('apparaat.aangevraagd') ||
      bronNorm.includes('plaats-nodig') ||
      bronNorm.includes('uitrol') ||
      bronNorm.includes('nieuwe-versie') ||
      bronNorm.includes('extensie-update') ||
      actie?.soort === 'api';
    if (isTijdelijkVoorstel) {
      const heeftNieuwereAfhandeling = opties.stroom.some((ander) => {
        if (ander.id === geb.id) return false;
        if (ander.bijgewerktOp <= geb.bijgewerktOp) return false;
        if (ander.subdomein !== geb.subdomein || ander.kanaal !== geb.kanaal) return false;
        const aBron = (ander.bron || '').toLowerCase();
        if (
          (bronNorm.includes('apparaat.nieuw') || bronNorm.includes('apparaat.aangevraagd')) &&
          (aBron.includes('apparaat.bevestigd') || aBron.includes('apparaat.niet-ik') || ander.status === 'opgelost')
        ) {
          return true;
        }
        if (aBron === bronNorm && (ander.status === 'opgelost' || ander.bijgewerktOp > geb.bijgewerktOp + 1000)) {
          return true;
        }
        return false;
      });
      if (heeftNieuwereAfhandeling) {
        return {
          beschikbaar: false,
          redenUk: 'Ця пропозиція вже не актуальна, оскільки з’явилася новіша подія або її вже опрацьовано.',
          redenNl: 'Dit voorstel is niet meer actueel omdat er een nieuwere gebeurtenis of afhandeling is.',
        };
      }
    }
  }

  return {
    beschikbaar: true,
    redenUk: '',
    redenNl: '',
  };
}

/** Максимальне вікно актуальності запитання «Це були ви? → Це я» (24 години). Після цього або на вже відомому пристрої лишається тільки захисна кнопка «Це не я». */
export const MAX_INLOG_BEVESTIG_MS = 24 * 60 * 60 * 1000;

export type InlogBevestigingsStaat = {
  isInlogOfApparaat: boolean;
  toonDitWasIk: boolean;
  toonNietIk: boolean;
  redenGeenDitWasIk: '' | 'al-bekend' | 'latere-activiteit' | 'verlopen-venster';
};

/**
 * Визначає, які кнопки підтвердження входу («Це я» / «Це не я») доречно показувати для сповіщення безпеки.
 * Принцип «дорога ложка до обіду»:
 * - якщо це свіжий вхід із нового пристрою (≤ 24 год) і пристрій ще не підтверджений та не має пізніших підтверджених входів —
 *   показуються обидві кнопки: компактна зелена «Це я» та компактна червона «Це не я»;
 * - якщо пристрій уже відомий/постійний, або з нього вже були пізніші входи, або минуло понад 24 години —
 *   кнопка «Це я» більше не набридає користувачеві (`toonDitWasIk: false`), а для безпеки залишається лише компактна червона кнопка «Це не я» (`toonNietIk: true`).
 */
export function bepaalInlogBevestigingsStaat(
  geb: {
    id?: string;
    bron?: string;
    titel?: string;
    bericht?: string;
    aangemaaktOp?: number;
    bijgewerktOp?: number;
    status?: string;
    meta?: Record<string, unknown>;
  },
  opties?: {
    nu?: number;
    apparaatId?: string;
    stroom?: ReadonlyArray<{
      id?: string;
      bron?: string;
      titel?: string;
      bericht?: string;
      aangemaaktOp?: number;
      bijgewerktOp?: number;
      status?: string;
      meta?: Record<string, unknown>;
    }>;
  },
): InlogBevestigingsStaat {
  const nu = typeof opties?.nu === 'number' ? opties.nu : Date.now();
  const samenvatting = `${geb.bron || ''} ${geb.titel || ''} ${geb.bericht || ''}`;
  const samenvattingKlein = samenvatting.toLowerCase();
  const isOvergangBekend =
    samenvattingKlein.includes('перший вхід на цьому пристрої після оновлення безпеки') ||
    samenvattingKlein.includes('eerste aanmelding op dit apparaat na de beveiligingsupdate') ||
    samenvattingKlein.includes('ви вже використовували раніше') ||
    samenvattingKlein.includes('gebruikte u al eerder');
  const isInlogOfApparaat =
    isOvergangBekend ||
    samenvattingKlein.includes('новий вхід') ||
    samenvattingKlein.includes('nieuwe aanmelding') ||
    samenvattingKlein.includes('apparaat.nieuw') ||
    samenvattingKlein.includes('aanmelden.') ||
    samenvattingKlein.includes('вхід через') ||
    samenvattingKlein.includes('aanmelding') ||
    samenvattingKlein.includes('підозріл') ||
    samenvattingKlein.includes('verdacht') ||
    samenvattingKlein.includes('сеанс') ||
    samenvattingKlein.includes('sessie');

  if (geb.status === 'opgelost' || geb.status === 'archief') {
    return { isInlogOfApparaat, toonDitWasIk: false, toonNietIk: false, redenGeenDitWasIk: 'al-bekend' };
  }

  if (
    isOvergangBekend ||
    geb.meta?.apparaatBekend === true ||
    geb.meta?.alBevestigd === true ||
    geb.meta?.actieUitgevoerd === true
  ) {
    return { isInlogOfApparaat, toonDitWasIk: false, toonNietIk: true, redenGeenDitWasIk: 'al-bekend' };
  }

  const tijdstip =
    (typeof geb.aangemaaktOp === 'number' && geb.aangemaaktOp > 0 ? geb.aangemaaktOp : null) ??
    (typeof geb.bijgewerktOp === 'number' && geb.bijgewerktOp > 0 ? geb.bijgewerktOp : null);

  if (tijdstip !== null && nu - tijdstip > MAX_INLOG_BEVESTIG_MS) {
    return { isInlogOfApparaat, toonDitWasIk: false, toonNietIk: true, redenGeenDitWasIk: 'verlopen-venster' };
  }

  const zoekApparaatId =
    opties?.apparaatId ||
    (typeof geb.meta?.apparaatId === 'string' ? geb.meta.apparaatId : '') ||
    /[?&]apparaat=([0-9a-f-]{36})/i.exec(String(geb.meta?.link || ''))?.[1] ||
    '';

  if (opties?.stroom && opties.stroom.length > 0 && tijdstip !== null) {
    const heeftLatereActiviteit = opties.stroom.some((ander) => {
      if (!ander || (geb.id && ander.id === geb.id)) return false;
      const anderTijd =
        (typeof ander.bijgewerktOp === 'number' && ander.bijgewerktOp > 0 ? ander.bijgewerktOp : null) ??
        (typeof ander.aangemaaktOp === 'number' && ander.aangemaaktOp > 0 ? ander.aangemaaktOp : null);
      if (anderTijd === null || anderTijd <= tijdstip + 1000) return false;
      const anderAppId =
        (typeof ander.meta?.apparaatId === 'string' ? ander.meta.apparaatId : '') ||
        /[?&]apparaat=([0-9a-f-]{36})/i.exec(String(ander.meta?.link || ''))?.[1] ||
        '';
      if (zoekApparaatId && anderAppId && zoekApparaatId === anderAppId) {
        return true;
      }
      const aBron = `${ander.bron || ''} ${ander.titel || ''}`.toLowerCase();
      if (aBron.includes('apparaat.bevestigd') || (aBron.includes('apparaat.nieuw') && ander.status === 'opgelost')) {
        return !zoekApparaatId || !anderAppId || zoekApparaatId === anderAppId;
      }
      return false;
    });
    if (heeftLatereActiviteit) {
      return { isInlogOfApparaat, toonDitWasIk: false, toonNietIk: true, redenGeenDitWasIk: 'latere-activiteit' };
    }
  }

  return {
    isInlogOfApparaat,
    toonDitWasIk: true,
    toonNietIk: true,
    redenGeenDitWasIk: '',
  };
}

export type MeldingGeluidContext = {
  profiel?: Pick<MeldingEcosysteemProfiel, 'geluidGlobaal' | 'stilleUren' | 'kanalen'>;
  geluidGlobaal?: boolean;
  nietStorenActief?: boolean;
  nietStorenTot?: number | null;
  typeVoorkeuren?: Partial<Record<MeldingType, TypeVoorkeur>>;
  nu?: Date | number;
};

export type KapselTellerToon = 'geluid' | 'stil';

export type KapselTellerStaat = {
  zichtbaar: boolean;
  aantal: number;
  toon: KapselTellerToon;
};

function isStilleUrenNu(stilleUren: StilleUrenEcosysteem | undefined, nu: Date): boolean {
  if (!stilleUren?.actief) return false;
  const naarMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const van = naarMin(stilleUren.van);
  const tot = naarMin(stilleUren.tot);
  if (van === tot) return false;
  const huidig = nu.getHours() * 60 + nu.getMinutes();
  return van < tot ? huidig >= van && huidig < tot : huidig >= van || huidig < tot;
}

/** Визначає канонічний тип сповіщення (`MeldingType`) для перевірки налаштувань звуку цього типу. */
export function bepaalMeldingType(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'kanaal' | 'subdomein' | 'bron' | 'ruimte' | 'meta'>,
): MeldingType {
  const metaType = geb.meta?.meldingType ?? geb.meta?.type;
  if (isMeldingType(metaType)) return metaType;

  const metaKind = typeof geb.meta?.kind === 'string' ? geb.meta.kind.trim() : '';
  if (metaKind) {
    const info = soortInfo(metaKind);
    if (isBekendeSoort(metaKind) || info.type !== 'systeem') return info.type;
  }

  const bron = String(geb.bron || '').trim();
  if (bron) {
    const infoBron = soortInfo(bron);
    if (isBekendeSoort(bron) || infoBron.type !== 'systeem') return infoBron.type;
    const uitBron = typeVanBron(bron);
    if (uitBron !== 'systeem') return uitBron;
  }

  const tech = geb.ruimte === 'technisch';
  if (geb.kanaal === 'beveiliging') return tech ? 'tech.bescherming' : 'beveiliging';
  if (geb.kanaal === 'mail') return 'post';
  if (geb.kanaal === 'cloud') return 'cloud';
  if (geb.kanaal === 'ai' || geb.kanaal === 'mcp') return tech ? 'tech.integraties' : 'ai';
  if (geb.kanaal === 'pc_agent' || geb.kanaal === 'extensie') return 'apparaten';
  if (geb.kanaal === 'github') return tech ? 'tech.integraties' : 'systeem';
  return tech ? 'tech.server' : 'systeem';
}

/**
 * Визначає, чи має сповіщення активний звук у поточному стані користувача.
 * Повертає `false`, якщо звук вимкнено хоча б на одному рівні:
 * 1) загальне вимкнення звуку (сайт або профіль);
 * 2) режим тиші («Не турбувати», активні тихі години або тиха позначка події);
 * 3) вимкнений звук каналу;
 * 4) вимкнений звук відповідного типу сповіщення.
 */
export function isMeldingMetGeluid(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'kanaal' | 'subdomein' | 'bron' | 'ruimte' | 'prioriteit' | 'meta'>,
  ctx: MeldingGeluidContext = {},
): boolean {
  if (ctx.geluidGlobaal === false) return false;
  if (ctx.profiel && ctx.profiel.geluidGlobaal === false) return false;

  const meta = geb.meta || {};
  if (meta.geluid === false || meta.stil === true || meta.leverModus === 'stil' || meta.leverModus === 'uit') {
    return false;
  }

  const nuDate = ctx.nu instanceof Date ? ctx.nu : typeof ctx.nu === 'number' ? new Date(ctx.nu) : new Date();
  const nuMs = nuDate.getTime();
  if (ctx.nietStorenActief === true) return false;
  if (typeof ctx.nietStorenTot === 'number' && ctx.nietStorenTot > nuMs) return false;

  if (ctx.profiel?.stilleUren && isStilleUrenNu(ctx.profiel.stilleUren, nuDate)) {
    const kritiekOmzeilt =
      ctx.profiel.stilleUren.kritiekStilOmzeilen !== false &&
      (geb.prioriteit === 'kritiek' || geb.kanaal === 'beveiliging');
    if (!kritiekOmzeilt) return false;
  }

  const kanaalVoorkeur = ctx.profiel?.kanalen?.[geb.kanaal];
  if (kanaalVoorkeur && (kanaalVoorkeur.actief === false || kanaalVoorkeur.geluid === false)) {
    return false;
  }

  if (ctx.typeVoorkeuren) {
    const soortType = bepaalMeldingType(geb);
    const typeVoorkeur = voorkeurVoor(ctx.typeVoorkeuren, soortType);
    if (!typeVoorkeur.tonen || !typeVoorkeur.geluid) return false;
  }

  return true;
}

/**
 * Обчислює стан мініатюрної капсули кількості сповіщень:
 * - прочитані сповіщення — без капсули з цифрою (`zichtbaar: false`);
 * - непрочитані зі звуком — капсула в кольорі теми сповіщення або розділу (`toon: 'geluid'`);
 * - непрочитані без звуку — спокійна сіра капсула (`toon: 'stil'`).
 */
export function bepaalKapselTellerStaat(
  geb: Pick<
    MeldingEcosysteemGebeurtenis,
    'status' | 'gelezenOp' | 'herhalingen' | 'kanaal' | 'subdomein' | 'bron' | 'ruimte' | 'prioriteit' | 'meta'
  >,
  ctx: MeldingGeluidContext = {},
  opties?: { aantal?: number; minAantal?: number },
): KapselTellerStaat {
  if (!isMeldingOngelezen(geb)) {
    return { zichtbaar: false, aantal: 0, toon: 'stil' };
  }
  const minAantal = Math.max(1, Math.trunc(opties?.minAantal ?? 2));
  const ruw =
    typeof opties?.aantal === 'number' && Number.isFinite(opties.aantal)
      ? Math.trunc(opties.aantal)
      : Math.trunc(geb.herhalingen || 1);
  if (ruw < minAantal) {
    return { zichtbaar: false, aantal: 0, toon: 'stil' };
  }
  return {
    zichtbaar: true,
    aantal: ruw,
    toon: isMeldingMetGeluid(geb, ctx) ? 'geluid' : 'stil',
  };
}

