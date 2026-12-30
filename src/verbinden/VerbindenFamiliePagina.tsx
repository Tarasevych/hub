import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock3,
  Copy,
  Download,
  Gauge,
  Home,
  KeyRound,
  LogOut,
  PauseCircle,
  RefreshCw,
  Router,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from '../platform/client';
import { LegeStaatKaart } from '../platform/LegeStaatKaart';
import { SkeletBlok } from '../platform/SkeletBlok';
import SectieKop, { type SectieKopStatistiek } from '../ontwerp/SectieKop';
import IcoonActieKnop from '../ontwerp/IcoonActieKnop';
import { canonicalNavigationUrl, type TargetService } from '../canoniek-navigatie';
import './verbinden-familie.css';

export const LOKALE_PAUZE_WACHTRIJ_SLEUTEL = 'mr:verbinden:lokale-pauze-wachtrij:v1';
const GIB_BYTES = 1073741824;
const GB_BYTES = 1000000000;
const PERIODE_PATROON = /^\d{4}-(0[1-9]|1[0-2])$/;

export const CONNECT_TABS = ['overview', 'devices', 'family', 'quota', 'node', 'history'] as const;
export type ConnectTabId = (typeof CONNECT_TABS)[number];
export type ConnectRol = 'eigenaar' | 'familie' | 'gastheer' | 'sponsor' | 'operator';
export type QuotaToestand = 'geen_gegevens' | 'beschikbaar' | 'uitgeput';

export type VerbindenGebruiker = {
  id: string;
  email: string;
  name: string;
  role?: string;
  status?: string;
};

export type VerbindenFamiliePaginaProps = {
  lang: 'uk' | 'nl';
  tab: string;
  user: VerbindenGebruiker;
  sourceOrigin: string;
  tabContext: string;
  onNavigateTab: (id: string) => void;
  onNavigateService: (doel: TargetService, doelTab?: string) => void;
};

export type LokalePauzeItem = {
  knooppuntId: string;
  bronGebeurtenisId: string;
  reden: string;
  gepauzeerdOpUtc: string;
  thuisVoorrangActief: boolean;
};

type ConnectToegangItem = {
  id: string;
  apparaatNaam: string;
  motorSoort: string;
  slotPoort: number | null;
  metriekPoort: number | null;
  status: 'wacht_op_bevestiging' | 'actief' | 'ingetrokken';
  rotatieVolgnummer: number;
  ingetrokkenOp: string | null;
  ingetrokkenReden: string;
  aangemaaktOp: string | null;
};

type ConnectFamilieLid = {
  id: string;
  userId: string;
  rol: ConnectRol;
  status: 'uitgenodigd' | 'actief' | 'uitgetreden' | 'ingetrokken';
  uitnodigingEmail: string;
  toestemmingSpiegel: boolean;
  toestemmingRelais: boolean;
  toestemmingBetaald: boolean;
  platformVergoedingBps: number;
  lijnLimietBytes: number;
  aangemaaktOp: string | null;
};

type ConnectQuotaOverzicht = {
  periodeSleutel: string;
  periodeStart: string | null;
  periodeEind: string | null;
  limietBytes: number;
  gereserveerdBytes: number;
  verbruiktBytes: number;
  beschikbaarBytes: number;
  klantBytes: number;
  wanBytes: number;
  ispBytes: number;
};

type RegioGroep = {
  regioCode: string;
  knooppuntenAantal: number;
  klantBytes: number;
  wanBytes: number;
  samengevoegd: boolean;
};

type ConnectPauzeItem = {
  id: string;
  knooppuntId: string;
  gepauzeerdOpUtc: string;
  hervatOpUtc: string | null;
  reden: string;
  thuisVoorrangActief: boolean;
  bronGebeurtenisId: string;
};

type ConnectActiefItem = {
  id: string;
  naam: string;
  serieCode: string;
  eigenaarUserId: string;
  gastheerUserId: string;
  betalerUserId: string;
  operatorUserId: string;
  status: 'actief' | 'gepauzeerd' | 'verloren' | 'ingetrokken';
  verliesGemeldOp: string | null;
  verliesReden: string;
};

type ConnectIncidentItem = {
  id: string;
  actiefId: string;
  titel: string;
  actiefVerlies: boolean;
  dienstStoringen: Array<{ dienst: string; startUtc: string; eindUtc: string; omschrijving: string }>;
  aangemaaktOp: string | null;
};

type ConnectPoortItem = {
  id: string;
  soort: 'herstel_poort' | 'risico' | 'sjabloon';
  code: string;
  titel: string;
  verantwoordelijke: string;
  status: string;
  limietTekst: string;
};

type ConnectLeaseItem = {
  id: string;
  knooppuntId: string;
  leaseSleutel: string;
  leaseBytes: number;
  verbruiktBytes: number;
  status: 'actief' | 'bevroren' | 'afgestemd';
  verlooptOp: string | null;
};

type GenormaliseerdOverzicht = {
  rol: ConnectRol;
  periodeSleutel: string;
  laatstAfgestemdOp: string | null;
  knooppuntVerbonden: boolean;
  knooppuntId: string;
  knooppuntGepauzeerd: boolean;
  thuisVoorrangActief: boolean;
  motor: {
    motorSoort: string;
    versie: string;
    individualRevocation: boolean;
    rxTxCounters: boolean;
    verifiedOnStand: boolean;
  };
  voorwaarden: {
    besluit: 'ok' | 'stop';
    geblokkeerd: boolean;
    verantwoordelijke: string;
    vereisteTest: string;
    foutCode: string;
  };
  quotaStatus: QuotaToestand;
  quota: ConnectQuotaOverzicht | null;
  regioVoordeel: {
    status: 'geen_gegevens' | 'ok';
    groepen: RegioGroep[];
  };
  sponsorLijnLimietBytes: number | null;
  platformVergoedingBps: number;
  toestemming: {
    spiegel: boolean;
    relais: boolean;
    betaald: boolean;
  };
  toegangen: ConnectToegangItem[];
  familieLeden: ConnectFamilieLid[];
  pauzes: ConnectPauzeItem[];
  actieven: ConnectActiefItem[];
  incidenten: ConnectIncidentItem[];
  poorten: ConnectPoortItem[];
  leases: ConnectLeaseItem[];
};

const isAnoniemScope = (scope: string): boolean => !scope || scope === 'anon' || scope.startsWith('anon:');

function huidigPeriodeUtc(nu = new Date()): string {
  const jaar = nu.getUTCFullYear();
  const maand = String(nu.getUTCMonth() + 1).padStart(2, '0');
  return `${jaar}-${maand}`;
}

function leesPeriodeUitLocatie(): string {
  if (typeof location === 'undefined') return huidigPeriodeUtc();
  const waarde = new URLSearchParams(location.search).get('periode') || '';
  return PERIODE_PATROON.test(waarde) ? waarde : huidigPeriodeUtc();
}

function bouwPeriodeKeuzes(actievePeriode: string): string[] {
  const nu = new Date();
  const lijst = new Set<string>();
  if (PERIODE_PATROON.test(actievePeriode)) lijst.add(actievePeriode);
  for (let delta = -3; delta <= 1; delta += 1) {
    const d = new Date(Date.UTC(nu.getUTCFullYear(), nu.getUTCMonth() + delta, 1));
    lijst.add(huidigPeriodeUtc(d));
  }
  return [...lijst].sort().reverse();
}

function urlMetPeriode(basisUrl: string, periodeSleutel: string): string {
  try {
    const oorsprong = typeof location !== 'undefined' ? location.origin : 'https://connect.tarasevych.com';
    const url = new URL(basisUrl, oorsprong);
    if (PERIODE_PATROON.test(periodeSleutel)) {
      url.searchParams.set('periode', periodeSleutel);
    }
    return url.toString();
  } catch {
    return basisUrl;
  }
}

function formatGiBEnGB(bytes: number): { gib: string; gb: string; volledig: string } {
  const veilig = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const gib = (veilig / GIB_BYTES).toFixed(2);
  const gb = (veilig / GB_BYTES).toFixed(2);
  return { gib: `${gib} GiB`, gb: `${gb} GB`, volledig: `${gib} GiB (${gb} GB)` };
}

function formatUtcTijd(iso: string | null | undefined, lang: 'uk' | 'nl'): string {
  if (!iso) return lang === 'uk' ? 'Ще не звірялося' : 'Nog niet afgestemd';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return String(iso);
  return `${new Date(ms).toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

function leesLokalePauzeWachtrij(): LokalePauzeItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const ruw = JSON.parse(localStorage.getItem(LOKALE_PAUZE_WACHTRIJ_SLEUTEL) || '[]');
    if (!Array.isArray(ruw)) return [];
    return ruw
      .filter((x) => x && typeof x === 'object' && typeof x.bronGebeurtenisId === 'string' && typeof x.reden === 'string')
      .map((x) => ({
        knooppuntId: String(x.knooppuntId || 'edge-box-thuis').slice(0, 80),
        bronGebeurtenisId: String(x.bronGebeurtenisId).slice(0, 120),
        reden: String(x.reden).slice(0, 300),
        gepauzeerdOpUtc: String(x.gepauzeerdOpUtc || new Date().toISOString()),
        thuisVoorrangActief: Boolean(x.thuisVoorrangActief),
      }));
  } catch {
    return [];
  }
}

function schrijfLokalePauzeWachtrij(items: LokalePauzeItem[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!items.length) localStorage.removeItem(LOKALE_PAUZE_WACHTRIJ_SLEUTEL);
    else localStorage.setItem(LOKALE_PAUZE_WACHTRIJ_SLEUTEL, JSON.stringify(items));
  } catch {
    /* сховище недоступне */
  }
}

function maakBronGebeurtenisId(): string {
  const willekeurig =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')
      : Math.random().toString(16).slice(2, 14);
  return `pauze-${Date.now()}-${willekeurig}`;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function normaliseerRol(ruw: unknown, isPlatformEigenaar: boolean): ConnectRol {
  const s = String(ruw || '');
  if (s === 'eigenaar' || s === 'familie' || s === 'gastheer' || s === 'sponsor' || s === 'operator') return s;
  return isPlatformEigenaar ? 'eigenaar' : 'familie';
}

function normaliseerOverzicht(
  data: unknown,
  fallbackPeriode: string,
  user: VerbindenGebruiker,
): GenormaliseerdOverzicht {
  const r = obj(data);
  const rol = normaliseerRol(r.rol ?? obj(r.mijnLidmaatschap).rol ?? obj(r.lid).rol, user.role === 'owner');
  const ruwPeriode = typeof r.periode === 'string' ? r.periode : String(obj(r.periode).sleutel || '');
  const periodeKandidaat = String(r.periodeSleutel || ruwPeriode || '');
  const periodeSleutel = PERIODE_PATROON.test(periodeKandidaat) ? periodeKandidaat : fallbackPeriode;

  const kn = obj(r.knooppunt ?? r.knooppuntStaat);
  const ap = obj(r.actievePauze);
  const heeftActievePauze = Boolean(r.actievePauze && typeof r.actievePauze === 'object' && ap.actief !== false);
  const knooppuntVerbonden = r.knooppuntVerbonden === true || kn.verbonden === true || kn.status === 'verbonden';
  const knooppuntId = String(kn.knooppuntId || kn.knooppunt_id || kn.id || ap.knooppuntId || r.knooppuntId || '');
  const knooppuntGepauzeerd = Boolean(heeftActievePauze || kn.gepauzeerd || kn.status === 'gepauzeerd' || r.knooppuntGepauzeerd);
  const thuisVoorrangActief = Boolean(
    (heeftActievePauze ? ap.thuisVoorrangActief : undefined) ?? kn.thuisVoorrangActief ?? kn.thuis_voorrang_actief ?? r.thuisVoorrangActief,
  );

  const m = obj(r.motor ?? r.capabilities);
  const motor = {
    motorSoort: String(m.motorSoort || m.motor_soort || 'mtg-2.3.0'),
    versie: String(m.versie || '2.3.0'),
    individualRevocation: m.individualRevocation !== false && r.gedeeldePoortModus !== true,
    rxTxCounters: m.rxTxCounters !== false,
    verifiedOnStand: m.verifiedOnStand !== false,
  };

  const vw = obj(r.voorwaarden ?? r.gereedheid ?? r.poortBesluit);
  const geblokkeerd = Boolean(vw.geblokkeerd || vw.besluit === 'stop');
  const voorwaarden = {
    besluit: (vw.besluit === 'stop' || geblokkeerd ? 'stop' : 'ok') as 'ok' | 'stop',
    geblokkeerd,
    verantwoordelijke: String(vw.verantwoordelijke || ''),
    vereisteTest: String(vw.vereisteTest || ''),
    foutCode: String(vw.foutCode || ''),
  };

  let quota: ConnectQuotaOverzicht | null = null;
  let quotaStatus: QuotaToestand = 'geen_gegevens';
  if (r.quota && typeof r.quota === 'object' && r.quotaStatus !== 'geen_gegevens') {
    const q = obj(r.quota);
    const limietBytes = Math.max(0, Number(q.limietBytes ?? q.limiet_bytes ?? 0));
    const gereserveerdBytes = Math.max(0, Number(q.gereserveerdBytes ?? q.gereserveerd_bytes ?? 0));
    const verbruiktBytes = Math.max(0, Number(q.verbruiktBytes ?? q.verbruikt_bytes ?? 0));
    const beschikbaarBytes =
      q.beschikbaarBytes !== undefined && q.beschikbaarBytes !== null
        ? Math.max(0, Number(q.beschikbaarBytes))
        : Math.max(0, limietBytes - gereserveerdBytes - verbruiktBytes);
    const lagen = obj(q.drieLagen ?? r.drieLagen);
    const klantBytes = Math.max(0, Number(q.klantBytes ?? obj(lagen.klant).bytes ?? verbruiktBytes));
    const wanBytes = Math.max(
      0,
      Number(
        q.wanBytes ??
          obj(lagen.wanKnooppunt ?? lagen.wan).bytes ??
          (klantBytes > 0 ? Math.round(klantBytes * 2.05) : verbruiktBytes),
      ),
    );
    const ispBytes = Math.max(0, Number(q.ispBytes ?? obj(lagen.providerRaming ?? lagen.isp).bytes ?? wanBytes));
    quota = {
      periodeSleutel: String(q.periodeSleutel || q.periode_sleutel || periodeSleutel),
      periodeStart: q.periodeStart || q.periode_start ? String(q.periodeStart || q.periode_start) : null,
      periodeEind: q.periodeEind || q.periode_eind ? String(q.periodeEind || q.periode_eind) : null,
      limietBytes,
      gereserveerdBytes,
      verbruiktBytes,
      beschikbaarBytes,
      klantBytes,
      wanBytes,
      ispBytes,
    };
    quotaStatus = r.quotaStatus === 'uitgeput' || beschikbaarBytes <= 0 ? 'uitgeput' : 'beschikbaar';
  }

  const rv = obj(r.regioVoordeel);
  const ruweGroepen = Array.isArray(rv.groepen) ? rv.groepen : [];
  const groepen: RegioGroep[] = ruweGroepen.map((g) => {
    const go = obj(g);
    const regioCode = String(go.regioCode || go.regio_code || 'ONBEKEND');
    const knooppuntenAantal = Math.max(0, Number(go.uniekeKnooppunten ?? go.knooppuntenAantal ?? go.knooppunten ?? 0));
    return {
      regioCode,
      knooppuntenAantal,
      klantBytes: Math.max(0, Number(go.klantBytes ?? go.klant_bytes ?? 0)),
      wanBytes: Math.max(0, Number(go.wanBytes ?? go.wan_bytes ?? 0)),
      samengevoegd: Boolean(go.samengevoegd || regioCode === 'SAMENGEVOEGD_REGIO' || (knooppuntenAantal > 0 && knooppuntenAantal < 5)),
    };
  });
  const regioVoordeel = {
    status: (rv.status === 'ok' && groepen.length > 0 ? 'ok' : groepen.length > 0 && rv.status !== 'geen_gegevens' ? 'ok' : 'geen_gegevens') as
      | 'geen_gegevens'
      | 'ok',
    groepen,
  };

  const ruweToegangen = Array.isArray(r.toegangen) ? r.toegangen : Array.isArray(r.apparaten) ? r.apparaten : [];
  const toegangen: ConnectToegangItem[] =
    rol === 'sponsor'
      ? []
      : ruweToegangen.map((item) => {
          const it = obj(item);
          const st = String(it.status || 'wacht_op_bevestiging');
          return {
            id: String(it.id || ''),
            apparaatNaam: String(it.apparaatNaam ?? it.apparaat_naam ?? ''),
            motorSoort: String(it.motorSoort ?? it.motor_soort ?? 'mtg-2.3.0'),
            slotPoort: it.slotPoort ?? it.slot_poort ? Number(it.slotPoort ?? it.slot_poort) : null,
            metriekPoort: it.metriekPoort ?? it.metriek_poort ? Number(it.metriekPoort ?? it.metriek_poort) : null,
            status:
              st === 'actief' || st === 'ingetrokken' || st === 'wacht_op_bevestiging'
                ? st
                : 'wacht_op_bevestiging',
            rotatieVolgnummer: Math.max(1, Number(it.rotatieVolgnummer ?? it.rotatie_volgnummer ?? 1)),
            ingetrokkenOp: it.ingetrokkenOp || it.ingetrokken_op ? String(it.ingetrokkenOp || it.ingetrokken_op) : null,
            ingetrokkenReden: String(it.ingetrokkenReden ?? it.ingetrokken_reden ?? ''),
            aangemaaktOp: it.aangemaaktOp || it.aangemaakt_op ? String(it.aangemaaktOp || it.aangemaakt_op) : null,
          };
        });

  const ruweLeden = Array.isArray(r.familieLeden) ? r.familieLeden : Array.isArray(r.leden) ? r.leden : [];
  const familieLeden: ConnectFamilieLid[] = ruweLeden.map((item) => {
    const it = obj(item);
    const itTs = obj(it.toestemming);
    const st = String(it.status || 'actief');
    return {
      id: String(it.id || ''),
      userId: String(it.userId ?? it.user_id ?? ''),
      rol: normaliseerRol(it.rol, false),
      status:
        st === 'uitgenodigd' || st === 'actief' || st === 'uitgetreden' || st === 'ingetrokken' ? st : 'actief',
      uitnodigingEmail: String(it.uitnodigingEmail ?? it.uitnodiging_email ?? ''),
      toestemmingSpiegel: Boolean(itTs.spiegel ?? it.toestemmingSpiegel ?? it.toestemming_spiegel),
      toestemmingRelais: Boolean(itTs.relais ?? it.toestemmingRelais ?? it.toestemming_relais),
      toestemmingBetaald: Boolean(itTs.betaald ?? it.toestemmingBetaald ?? it.toestemming_betaald),
      platformVergoedingBps: 0,
      lijnLimietBytes: Math.max(0, Number(it.lijnLimietBytes ?? it.lijn_limiet_bytes ?? 0)),
      aangemaaktOp: it.aangemaaktOp || it.aangemaakt_op ? String(it.aangemaaktOp || it.aangemaakt_op) : null,
    };
  });

  const mijnLid = familieLeden.find((l) => l.userId === user.id);
  const tsObj = obj(r.mijnToestemming ?? r.toestemming ?? r.mijnLidmaatschap);
  const toestemming = {
    spiegel: Boolean(tsObj.spiegel ?? tsObj.toestemmingSpiegel ?? tsObj.toestemming_spiegel ?? mijnLid?.toestemmingSpiegel),
    relais: Boolean(tsObj.relais ?? tsObj.toestemmingRelais ?? tsObj.toestemming_relais ?? mijnLid?.toestemmingRelais),
    betaald: Boolean(tsObj.betaald ?? tsObj.toestemmingBetaald ?? tsObj.toestemming_betaald ?? mijnLid?.toestemmingBetaald),
  };

  const spObj = obj(r.sponsor ?? r.sponsorSamenvatting);
  const ruweSponsorLimiet = r.lijnLimietBytes ?? spObj.lijnLimietBytes ?? tsObj.lijnLimietBytes ?? mijnLid?.lijnLimietBytes;
  const sponsorLijnLimietBytes =
    ruweSponsorLimiet !== undefined && ruweSponsorLimiet !== null ? Math.max(0, Number(ruweSponsorLimiet)) : null;

  const ruwePauzes = Array.isArray(r.pauzes) ? r.pauzes : Array.isArray(r.knooppuntPauzes) ? r.knooppuntPauzes : [];
  const pauzes: ConnectPauzeItem[] = ruwePauzes.map((item) => {
    const it = obj(item);
    return {
      id: String(it.id || it.bronGebeurtenisId || it.bron_gebeurtenis_id || ''),
      knooppuntId: String(it.knooppuntId ?? it.knooppunt_id ?? ''),
      gepauzeerdOpUtc: String(it.gepauzeerdOpUtc ?? it.gepauzeerd_op_utc ?? ''),
      hervatOpUtc: it.hervatOpUtc || it.hervat_op_utc ? String(it.hervatOpUtc || it.hervat_op_utc) : null,
      reden: String(it.reden || ''),
      thuisVoorrangActief: Boolean(it.thuisVoorrangActief ?? it.thuis_voorrang_actief),
      bronGebeurtenisId: String(it.bronGebeurtenisId ?? it.bron_gebeurtenis_id ?? ''),
    };
  });

  const ruweActieven = Array.isArray(r.actieven) ? r.actieven : [];
  const actieven: ConnectActiefItem[] =
    rol === 'sponsor'
      ? []
      : ruweActieven.map((item) => {
          const it = obj(item);
          const st = String(it.status || 'actief');
          return {
            id: String(it.id || ''),
            naam: String(it.naam || ''),
            serieCode: String(it.serieCode ?? it.serie_code ?? ''),
            eigenaarUserId: String(it.eigenaarUserId ?? it.eigenaar_user_id ?? ''),
            gastheerUserId: String(it.gastheerUserId ?? it.gastheer_user_id ?? ''),
            betalerUserId: String(it.betalerUserId ?? it.betaler_user_id ?? ''),
            operatorUserId: String(it.operatorUserId ?? it.operator_user_id ?? ''),
            status:
              st === 'actief' || st === 'gepauzeerd' || st === 'verloren' || st === 'ingetrokken' ? st : 'actief',
            verliesGemeldOp: it.verliesGemeldOp || it.verlies_gemeld_op ? String(it.verliesGemeldOp || it.verlies_gemeld_op) : null,
            verliesReden: String(it.verliesReden ?? it.verlies_reden ?? ''),
          };
        });

  const ruweIncidenten = Array.isArray(r.incidenten) ? r.incidenten : [];
  const incidenten: ConnectIncidentItem[] = ruweIncidenten.map((item) => {
    const it = obj(item);
    const stLijst = Array.isArray(it.dienstStoringen ?? it.dienst_storingen)
      ? ((it.dienstStoringen ?? it.dienst_storingen) as unknown[])
      : [];
    return {
      id: String(it.id || ''),
      actiefId: String(it.actiefId ?? it.actief_id ?? ''),
      titel: String(it.titel || ''),
      actiefVerlies: Boolean(it.actiefVerlies ?? it.actief_verlies),
      dienstStoringen: stLijst.map((st) => {
        const so = obj(st);
        return {
          dienst: String(so.dienst || 'connect'),
          startUtc: String(so.startUtc ?? so.start_utc ?? ''),
          eindUtc: String(so.eindUtc ?? so.eind_utc ?? ''),
          omschrijving: String(so.omschrijving || ''),
        };
      }),
      aangemaaktOp: it.aangemaaktOp || it.aangemaakt_op ? String(it.aangemaaktOp || it.aangemaakt_op) : null,
    };
  });

  const ruwePoorten = Array.isArray(r.poorten) ? r.poorten : Array.isArray(r.risicosEnPoorten) ? r.risicosEnPoorten : [];
  const poorten: ConnectPoortItem[] = ruwePoorten.map((item) => {
    const it = obj(item);
    const soortRuw = String(it.soort || 'risico');
    return {
      id: String(it.id || it.code || ''),
      soort: soortRuw === 'herstel_poort' || soortRuw === 'sjabloon' ? soortRuw : 'risico',
      code: String(it.code || ''),
      titel: String(it.titel || ''),
      verantwoordelijke: String(it.verantwoordelijke || ''),
      status: String(it.status || 'open'),
      limietTekst: String(it.limietTekst ?? it.limiet_tekst ?? ''),
    };
  });

  const ruweLeases = Array.isArray(r.leases) ? r.leases : Array.isArray(r.knooppuntLeases) ? r.knooppuntLeases : [];
  const leases: ConnectLeaseItem[] = ruweLeases.map((item) => {
    const it = obj(item);
    const st = String(it.status || 'actief');
    return {
      id: String(it.id || it.leaseSleutel || ''),
      knooppuntId: String(it.knooppuntId ?? it.knooppunt_id ?? ''),
      leaseSleutel: String(it.leaseSleutel ?? it.lease_sleutel ?? ''),
      leaseBytes: Math.max(0, Number(it.leaseBytes ?? it.lease_bytes ?? 0)),
      verbruiktBytes: Math.max(0, Number(it.verbruiktBytes ?? it.verbruikt_bytes ?? 0)),
      status: st === 'bevroren' || st === 'afgestemd' ? st : 'actief',
      verlooptOp: it.verlooptOp || it.verloopt_op ? String(it.verlooptOp || it.verloopt_op) : null,
    };
  });

  const laatstAfgestemdOp =
    r.laatsteAfstemmingOp || r.laatstAfgestemdOp || r.afgestemdOp || r.bijgewerktOp || r.gecontroleerdOp
      ? String(r.laatsteAfstemmingOp || r.laatstAfgestemdOp || r.afgestemdOp || r.bijgewerktOp || r.gecontroleerdOp)
      : null;

  return {
    rol,
    periodeSleutel,
    laatstAfgestemdOp,
    knooppuntVerbonden,
    knooppuntId,
    knooppuntGepauzeerd,
    thuisVoorrangActief,
    motor,
    voorwaarden,
    quotaStatus,
    quota,
    regioVoordeel,
    sponsorLijnLimietBytes,
    platformVergoedingBps: 0,
    toestemming,
    toegangen,
    familieLeden,
    pauzes,
    actieven,
    incidenten,
    poorten,
    leases,
  };
}

function foutCodeUit(err: unknown): string {
  const r = obj(obj(err).response);
  const d = obj(r.data);
  return String(d.error || d.code || '');
}

const ROL_NAAM: Record<ConnectRol, readonly [string, string]> = {
  eigenaar: ['Власник родини', 'Gezinseigenaar'],
  familie: ['Член родини', 'Gezinslid'],
  gastheer: ['Господар вузла', 'Gastheer van knooppunt'],
  sponsor: ['Спонсор лінії', 'Lijnsponsor'],
  operator: ['Оператор зміни', 'Dienstenoperator'],
};

const TAB_DEFINITIES: ReadonlyArray<{ id: ConnectTabId; label: readonly [string, string]; icoon: typeof Wifi }> = [
  { id: 'overview', label: ['Огляд', 'Overzicht'], icoon: Wifi },
  { id: 'devices', label: ['Пристрої', 'Apparaten'], icoon: Smartphone },
  { id: 'family', label: ['Родина й ролі', 'Familie en rollen'], icoon: Users },
  { id: 'quota', label: ['Спільна квота', 'Gedeeld quotum'], icoon: Gauge },
  { id: 'node', label: ['Вузол і пауза', 'Knooppunt en pauze'], icoon: Router },
  { id: 'history', label: ['Історія та вихід', 'Geschiedenis en vertrek'], icoon: Activity },
];

export default function VerbindenFamiliePagina({
  lang,
  tab,
  user,
  sourceOrigin,
  tabContext,
  onNavigateTab,
  onNavigateService,
}: VerbindenFamiliePaginaProps) {
  const tr = useCallback((uk: string, nl: string) => (lang === 'uk' ? uk : nl), [lang]);
  const scope = user?.id || 'anon';
  const anoniem = isAnoniemScope(scope);
  const huidigeTab: ConnectTabId = (CONNECT_TABS as readonly string[]).includes(tab) ? (tab as ConnectTabId) : 'overview';

  const [periodeSleutel, setPeriodeSleutel] = useState<string>(leesPeriodeUitLocatie);
  const [overzicht, setOverzicht] = useState<GenormaliseerdOverzicht | null>(null);
  const [laden, setLaden] = useState<boolean>(true);
  const [bezigActie, setBezigActie] = useState<string>('');
  const [foutMelding, setFoutMelding] = useState<string>('');
  const [okMelding, setOkMelding] = useState<string>('');

  // Одноразові секрети та коди запрошення зберігаються лише в пам'яті вкладки до закриття або зміни профілю.
  const [eenmaligGeheim, setEenmaligGeheim] = useState<{ apparaatNaam: string; geheim: string } | null>(null);
  const [geheimGekopieerd, setGeheimGekopieerd] = useState<boolean>(false);
  const [nieuweUitnodigingCode, setNieuweUitnodigingCode] = useState<{ email: string; code: string; rol: ConnectRol } | null>(null);
  const [codeGekopieerd, setCodeGekopieerd] = useState<boolean>(false);

  // Поля форм вкладок
  const [apparaatNaam, setApparaatNaam] = useState<string>('');
  const [uitnodigEmail, setUitnodigEmail] = useState<string>('');
  const [uitnodigRol, setUitnodigRol] = useState<ConnectRol>('familie');
  const [uitnodigSponsorGiB, setUitnodigSponsorGiB] = useState<string>('50');
  const [aanvaardCode, setAanvaardCode] = useState<string>('');
  const [spiegelAan, setSpiegelAan] = useState<boolean>(false);
  const [relaisAan, setRelaisAan] = useState<boolean>(false);
  const [betaaldAan, setBetaaldAan] = useState<boolean>(false);
  const [bevestigUittreden, setBevestigUittreden] = useState<boolean>(false);
  const [nieuwLimietGiB, setNieuwLimietGiB] = useState<string>('100');

  // Локальна офлайн-черга паузи вузла
  const [lokaleWachtrij, setLokaleWachtrij] = useState<LokalePauzeItem[]>(leesLokalePauzeWachtrij);
  const [pauzeKnooppuntId, setPauzeKnooppuntId] = useState<string>('edge-box-thuis');
  const [pauzeReden, setPauzeReden] = useState<string>('');
  const [pauzeThuisVoorrang, setPauzeThuisVoorrang] = useState<boolean>(true);

  // Реєстр фізичних активів Edge Box
  const [actiefNaam, setActiefNaam] = useState<string>('');
  const [actiefSerieCode, setActiefSerieCode] = useState<string>('');
  const [actiefGastheerId, setActiefGastheerId] = useState<string>('');
  const [verliesDoelId, setVerliesDoelId] = useState<string>('');
  const [verliesReden, setVerliesReden] = useState<string>('');

  const laadVolgnummer = useRef(0);
  const spoelBezigRef = useRef(false);
  const laatsteStatusControleRef = useRef(0);

  // При зміні облікового запису негайно очищаємо приватний стан попередньої родини (TS-03).
  useEffect(() => {
    setOverzicht(null);
    setEenmaligGeheim(null);
    setNieuweUitnodigingCode(null);
    setFoutMelding('');
    setOkMelding('');
    setBevestigUittreden(false);
    setVerliesDoelId('');
    setVerliesReden('');
  }, [user?.id]);

  // Відновлення ?periode=YYYY-MM при переходах «Назад / Вперед» в оглядачі (TS-12).
  useEffect(() => {
    const bijPopState = () => {
      const volgende = leesPeriodeUitLocatie();
      setPeriodeSleutel((oud) => (oud === volgende ? oud : volgende));
    };
    window.addEventListener('popstate', bijPopState);
    window.addEventListener('pageshow', bijPopState);
    return () => {
      window.removeEventListener('popstate', bijPopState);
      window.removeEventListener('pageshow', bijPopState);
    };
  }, []);

  // Збереження вибраного ?periode=YYYY-MM в адресі під час перемикання вкладок Connect.
  useEffect(() => {
    if (typeof location === 'undefined' || !PERIODE_PATROON.test(periodeSleutel)) return;
    const huidigInUrl = new URLSearchParams(location.search).get('periode') || '';
    if (huidigInUrl && huidigInUrl === periodeSleutel) return;
    if (huidigInUrl || periodeSleutel !== huidigPeriodeUtc()) {
      const url = new URL(location.href);
      url.searchParams.set('periode', periodeSleutel);
      history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, [huidigeTab, periodeSleutel]);

  const spoelLokalePauzeWachtrij = useCallback(async (): Promise<number> => {
    if (anoniem || spoelBezigRef.current) return 0;
    const huidig = leesLokalePauzeWachtrij();
    if (!huidig.length) return 0;
    spoelBezigRef.current = true;
    let gesynchroniseerd = 0;
    const rest: LokalePauzeItem[] = [];
    try {
      for (let i = 0; i < huidig.length; i += 1) {
        const item = huidig[i];
        try {
          await api.post('/api/owner/verbinden/knooppunt/pauze', {
            service: 'connect',
            tabContext,
            sourceOrigin,
            knooppuntId: item.knooppuntId,
            bronGebeurtenisId: item.bronGebeurtenisId,
            reden: item.reden,
            gepauzeerdOpUtc: item.gepauzeerdOpUtc,
            thuisVoorrangActief: item.thuisVoorrangActief,
          });
          gesynchroniseerd += 1;
        } catch {
          rest.push(...huidig.slice(i));
          break;
        }
      }
      schrijfLokalePauzeWachtrij(rest);
      setLokaleWachtrij(rest);
    } finally {
      spoelBezigRef.current = false;
    }
    return gesynchroniseerd;
  }, [anoniem, sourceOrigin, tabContext]);

  const laadOverzicht = useCallback(
    async (stil = false) => {
      if (anoniem) {
        setOverzicht(null);
        setLaden(false);
        return;
      }
      const nr = ++laadVolgnummer.current;
      if (!stil) setLaden(true);
      try {
        await spoelLokalePauzeWachtrij();
        const zoekParams = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
        const gedeeldePoort =
          zoekParams?.get('gedeeldePoortModus') === '1' || zoekParams?.get('gedeeldePoort') === '1';
        const res = await api.post('/api/owner/verbinden/overzicht', {
          service: 'connect',
          tabContext,
          sourceOrigin,
          periodeSleutel,
          ...(gedeeldePoort ? { gedeeldePoortModus: true } : {}),
        });
        if (nr !== laadVolgnummer.current) return;
        const norm = normaliseerOverzicht(res.data, periodeSleutel, user);
        setOverzicht(norm);
        setSpiegelAan(norm.toestemming.spiegel);
        setRelaisAan(norm.toestemming.relais);
        setBetaaldAan(norm.toestemming.betaald);
        if (norm.knooppuntId) setPauzeKnooppuntId(norm.knooppuntId);
        if (norm.quota) {
          setNieuwLimietGiB(String(Math.max(1, Math.round(norm.quota.limietBytes / GIB_BYTES))));
        }
        setFoutMelding('');
      } catch (err) {
        if (nr !== laadVolgnummer.current) return;
        const code = foutCodeUit(err);
        if (code === 'CONNECT_UIT') {
          setFoutMelding(
            tr(
              'Службу Connect зараз вимкнено в перемикачах можливостей.',
              'De dienst Connect staat momenteel uit in de functieschakelaars.',
            ),
          );
        } else {
          setFoutMelding(
            tr(
              'Центральний сервер зараз недоступний. Локальна пауза вузла працює через чергу на пристрої.',
              'De centrale server is nu onbereikbaar. Lokale knooppuntpauze werkt verder via de wachtrij op dit apparaat.',
            ),
          );
        }
      } finally {
        if (nr === laadVolgnummer.current) setLaden(false);
      }
    },
    [anoniem, periodeSleutel, sourceOrigin, spoelLokalePauzeWachtrij, tabContext, tr, user],
  );

  useEffect(() => {
    void laadOverzicht(false);
  }, [laadOverzicht]);

  const verversKnooppuntLiveStatus = useCallback(async () => {
    if (anoniem) return;
    const nu = Date.now();
    if (nu - laatsteStatusControleRef.current < 1000) return;
    laatsteStatusControleRef.current = nu;
    try {
      await spoelLokalePauzeWachtrij();
      const res = await api.post('/api/owner/verbinden/knooppunt/status', {
        service: 'connect',
        tabContext,
        sourceOrigin,
      });
      const d = obj(res.data);
      const liveGepauzeerd = Boolean(d.gepauzeerd || d.knooppuntGepauzeerd);
      const heeftVerbondenVeld = typeof d.knooppuntVerbonden === 'boolean';
      const liveVerbonden = Boolean(d.knooppuntVerbonden);
      const liveVoorrang = Boolean(d.thuisVoorrangActief);
      const liveId = String(d.knooppuntId || '').trim();
      if (liveId) setPauzeKnooppuntId(liveId);
      setOverzicht((huidig) => {
        if (!huidig) return huidig;
        const volgendeVerbonden =
          heeftVerbondenVeld && liveVerbonden ? true : huidig.knooppuntVerbonden;
        if (
          huidig.knooppuntGepauzeerd === liveGepauzeerd &&
          huidig.knooppuntVerbonden === volgendeVerbonden &&
          huidig.thuisVoorrangActief === liveVoorrang &&
          (!liveId || huidig.knooppuntId === liveId)
        ) {
          return huidig;
        }
        return {
          ...huidig,
          knooppuntGepauzeerd: liveGepauzeerd,
          knooppuntVerbonden: volgendeVerbonden,
          thuisVoorrangActief: liveVoorrang,
          knooppuntId: liveId || huidig.knooppuntId,
        };
      });
    } catch {
      /* автономний режим оглядача при втраті зв’язку із сервером */
    }
  }, [anoniem, sourceOrigin, spoelLokalePauzeWachtrij, tabContext]);

  useEffect(() => {
    if (anoniem) return undefined;
    void verversKnooppuntLiveStatus();
    const bijFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void verversKnooppuntLiveStatus();
      }
    };
    window.addEventListener('focus', bijFocus);
    document.addEventListener('visibilitychange', bijFocus);
    return () => {
      window.removeEventListener('focus', bijFocus);
      document.removeEventListener('visibilitychange', bijFocus);
    };
  }, [anoniem, huidigeTab, verversKnooppuntLiveStatus]);

  // Автоматична синхронізація локальної черги пауз одразу після відновлення зв'язку (лише коли черга непорожня).
  useEffect(() => {
    if (anoniem) return undefined;
    const bijVerbinding = () => {
      if (leesLokalePauzeWachtrij().length > 0) void laadOverzicht(true);
    };
    window.addEventListener('online', bijVerbinding);
    const interval =
      lokaleWachtrij.length > 0
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible') void laadOverzicht(true);
          }, 2500)
        : undefined;
    return () => {
      window.removeEventListener('online', bijVerbinding);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [anoniem, laadOverzicht, lokaleWachtrij.length]);

  const kiesPeriode = (volgende: string) => {
    if (!PERIODE_PATROON.test(volgende) || volgende === periodeSleutel) return;
    setPeriodeSleutel(volgende);
    if (typeof location !== 'undefined') {
      const url = new URL(location.href);
      url.searchParams.set('periode', volgende);
      history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const wisselTab = (doel: ConnectTabId) => {
    const bewaardePeriode = new URLSearchParams(location.search).get('periode') || (periodeSleutel !== huidigPeriodeUtc() ? periodeSleutel : '');
    onNavigateTab(doel);
    if (bewaardePeriode && PERIODE_PATROON.test(bewaardePeriode)) {
      const url = new URL(location.href);
      url.searchParams.set('periode', bewaardePeriode);
      history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const gaNaarHub = () => {
    const basis = canonicalNavigationUrl('hub', 'overview', lang);
    const heeftExplicietePeriode = Boolean(new URLSearchParams(location.search).get('periode')) || periodeSleutel !== huidigPeriodeUtc();
    if (heeftExplicietePeriode) {
      location.assign(urlMetPeriode(basis, periodeSleutel));
      return;
    }
    onNavigateService('hub', 'overview');
  };

  const kopieerTekst = async (tekst: string, zetVlag: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(tekst);
      zetVlag(true);
      window.setTimeout(() => zetVlag(false), 2500);
    } catch {
      zetVlag(false);
    }
  };

  // --- Дії користувача ---
  const geefApparaatToegangUit = async (naamOverride?: string) => {
    const naam = (naamOverride ?? apparaatNaam).trim();
    if (!naam || bezigActie) return;
    setBezigActie('toegang-uitgeven');
    setFoutMelding('');
    setOkMelding('');
    try {
      const res = await api.post('/api/owner/verbinden/toegang/uitgeven', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        apparaatNaam: naam,
      });
      const d = obj(res.data);
      const geheim = String(d.eenmaligGeheim || d.geheim || '');
      if (geheim) {
        setEenmaligGeheim({ apparaatNaam: naam, geheim });
        setGeheimGekopieerd(false);
      }
      setApparaatNaam('');
      setOkMelding(
        tr(
          `Транспортний доступ для «${naam}» створено.`,
          `Transporttoegang voor «${naam}» is aangemaakt.`,
        ),
      );
      await laadOverzicht(true);
    } catch (err) {
      const code = foutCodeUit(err);
      setFoutMelding(
        code
          ? `${tr('Не вдалося видати доступ пристрою', 'Apparaattoegang uitgeven mislukt')} (${code}).`
          : tr('Не вдалося видати доступ пристрою.', 'Apparaattoegang uitgeven mislukt.'),
      );
    } finally {
      setBezigActie('');
    }
  };

  const bevestigApparaatOpKnooppunt = async (toegangId: string) => {
    if (!toegangId || bezigActie) return;
    setBezigActie(`bevestig:${toegangId}`);
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/toegang/bevestigen', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        toegangId,
        id: toegangId,
      });
      setOkMelding(tr('Пристрій підтверджено вузлом.', 'Het apparaat is door het knooppunt bevestigd.'));
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося підтвердити пристрій на вузлі.', 'Bevestigen op het knooppunt is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const roteerApparaatSleutel = async (item: ConnectToegangItem) => {
    if (!item.id || bezigActie) return;
    setBezigActie(`roteer:${item.id}`);
    setFoutMelding('');
    try {
      const res = await api.post('/api/owner/verbinden/toegang/roteren', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        toegangId: item.id,
        id: item.id,
      });
      const d = obj(res.data);
      const geheim = String(d.eenmaligGeheim || d.geheim || '');
      if (geheim) {
        setEenmaligGeheim({ apparaatNaam: item.apparaatNaam, geheim });
        setGeheimGekopieerd(false);
      }
      setOkMelding(
        tr(
          `Ключ пристрою «${item.apparaatNaam}» оновлено. Старий секрет більше не діє.`,
          `De sleutel van «${item.apparaatNaam}» is geroteerd. Het oude geheim werkt niet meer.`,
        ),
      );
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося оновити ключ пристрою.', 'Sleutel roteren is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const trekApparaatToegangIn = async (item: ConnectToegangItem) => {
    if (!item.id || bezigActie) return;
    setBezigActie(`intrekken:${item.id}`);
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/toegang/intrekken', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        toegangId: item.id,
        id: item.id,
        reden: tr('Відкликано в кабінеті Connect', 'Ingetrokken in Connect-overzicht'),
      });
      setOkMelding(
        tr(
          `Доступ Connect для «${item.apparaatNaam}» відкликано. Інші пристрої та вебсеанси ID не змінено.`,
          `Connect-toegang voor «${item.apparaatNaam}» is ingetrokken. Andere apparaten en ID-websessies zijn ongewijzigd.`,
        ),
      );
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося відкликати доступ пристрою.', 'Intrekken van apparaattoegang is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const maakUitnodiging = async () => {
    const email = uitnodigEmail.trim().toLowerCase();
    if (!email || bezigActie) return;
    setBezigActie('familie-uitnodigen');
    setFoutMelding('');
    try {
      const sponsorBytes =
        uitnodigRol === 'sponsor' ? Math.max(0, Math.round(Number(uitnodigSponsorGiB || 0) * GIB_BYTES)) : 0;
      const res = await api.post('/api/owner/verbinden/familie/uitnodigen', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        email,
        uitnodigingEmail: email,
        rol: uitnodigRol,
        lijnLimietBytes: sponsorBytes,
      });
      const d = obj(res.data);
      const code = String(d.uitnodigingCode || d.code || '');
      if (code) {
        setNieuweUitnodigingCode({ email, code, rol: uitnodigRol });
        setCodeGekopieerd(false);
      }
      setUitnodigEmail('');
      setOkMelding(tr('Сімейне запрошення створено (комісія платформи: 0 %).', 'Gezinsuitnodiging aangemaakt (platformvergoeding: 0 %).'));
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося створити запрошення.', 'Uitnodiging aanmaken is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const aanvaardUitnodiging = async () => {
    const code = aanvaardCode.trim();
    if (!code || bezigActie) return;
    setBezigActie('familie-aanvaarden');
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/familie/aanvaarden', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        code,
        uitnodigingCode: code,
      });
      setAanvaardCode('');
      setOkMelding(tr('Запрошення прийнято. Ваші родинні права активовано.', 'Uitnodiging aanvaard. Uw gezinsrechten zijn actief.'));
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Код запрошення недійсний або вже використаний.', 'De uitnodigingscode is ongeldig of al gebruikt.'));
    } finally {
      setBezigActie('');
    }
  };

  const bewaarToestemming = async () => {
    if (bezigActie) return;
    setBezigActie('familie-toestemming');
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/familie/toestemming', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        spiegel: spiegelAan,
        relais: relaisAan,
        betaald: betaaldAan,
        toestemmingSpiegel: spiegelAan,
        toestemmingRelais: relaisAan,
        toestemmingBetaald: betaaldAan,
      });
      setOkMelding(tr('Добровільні згоди збережено (0 % комісії платформи).', 'Vrijwillige toestemmingen opgeslagen (0 % platformvergoeding).'));
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося зберегти згоди.', 'Toestemmingen opslaan is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const treedUitConnect = async () => {
    if (bezigActie) return;
    setBezigActie('familie-uittreden');
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/familie/uittreden', {
        service: 'connect',
        tabContext,
        sourceOrigin,
      });
      setBevestigUittreden(false);
      setOkMelding(
        tr(
          'Ви вийшли з родинного Connect. Обліковий запис Мій простір збережено без змін.',
          'U bent uit gezins-Connect gestapt. Uw Mijn Ruimte-account blijft ongewijzigd.',
        ),
      );
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося завершити вихід із Connect.', 'Uittreden uit Connect is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const stelQuotaLimietIn = async () => {
    const gib = Number(nieuwLimietGiB);
    if (!Number.isFinite(gib) || gib < 0 || bezigActie) return;
    setBezigActie('quota-instellen');
    setFoutMelding('');
    try {
      const limietBytes = Math.round(gib * GIB_BYTES);
      await api.post('/api/owner/verbinden/quota/instellen', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        periodeSleutel,
        limietGiB: gib,
        limietBytes,
      });
      setOkMelding(
        tr(
          `Ліміт спільного запасу на період ${periodeSleutel} оновлено.`,
          `De limiet van het gedeelde quotum voor ${periodeSleutel} is bijgewerkt.`,
        ),
      );
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося оновити ліміт квоти.', 'Quotumlimiet bijwerken is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const pauzeerKnooppuntLokaal = async () => {
    const reden = pauzeReden.trim() || tr('Пріоритет домашнього каналу', 'Voorrang voor het thuiskanaal');
    const knooppuntId = (pauzeKnooppuntId || overzicht?.knooppuntId || 'edge-box-thuis').trim();
    if (!knooppuntId || bezigActie) return;
    setBezigActie('knooppunt-pauze');
    setFoutMelding('');
    const nieuwItem: LokalePauzeItem = {
      knooppuntId,
      bronGebeurtenisId: maakBronGebeurtenisId(),
      reden,
      gepauzeerdOpUtc: new Date().toISOString(),
      thuisVoorrangActief: pauzeThuisVoorrang,
    };
    setPauzeReden('');
    try {
      await spoelLokalePauzeWachtrij();
      await api.post('/api/owner/verbinden/knooppunt/pauze', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        knooppuntId: nieuwItem.knooppuntId,
        bronGebeurtenisId: nieuwItem.bronGebeurtenisId,
        reden: nieuwItem.reden,
        gepauzeerdOpUtc: nieuwItem.gepauzeerdOpUtc,
        thuisVoorrangActief: nieuwItem.thuisVoorrangActief,
      });
      setOkMelding(
        tr(
          'Вузол поставлено на паузу й синхронізовано з журналом Connect.',
          'Het knooppunt is gepauzeerd en met het Connect-logboek gesynchroniseerd.',
        ),
      );
      await laadOverzicht(true);
    } catch {
      const bijgewerkt = [...leesLokalePauzeWachtrij(), nieuwItem];
      schrijfLokalePauzeWachtrij(bijgewerkt);
      setLokaleWachtrij(bijgewerkt);
      setOkMelding(
        tr(
          'Локальну паузу збережено на пристрої. Вона автоматично синхронізується однією подією після відновлення зв’язку.',
          'Lokale pauze op dit apparaat bewaard. Zodra de verbinding herstelt, wordt precies één gebeurtenis gesynchroniseerd.',
        ),
      );
    } finally {
      setBezigActie('');
    }
  };

  const hervatKnooppunt = async () => {
    const knooppuntId = (pauzeKnooppuntId || overzicht?.knooppuntId || 'edge-box-thuis').trim();
    if (!knooppuntId || bezigActie) return;
    setBezigActie('knooppunt-hervatten');
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/knooppunt/pauze', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        knooppuntId,
        hervat: true,
      });
      setOkMelding(tr('Роботу домашнього вузла відновлено.', 'Het thuisknooppunt is hervat.'));
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося відновити роботу вузла.', 'Hervatten van het knooppunt is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const bewaarActief = async () => {
    const naam = actiefNaam.trim();
    const serieCode = actiefSerieCode.trim();
    if (!naam || !serieCode || bezigActie) return;
    setBezigActie('actief-bewaren');
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/actief/bewaren', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        naam,
        serieCode,
        gastheerUserId: actiefGastheerId.trim() || undefined,
      });
      setActiefNaam('');
      setActiefSerieCode('');
      setActiefGastheerId('');
      setOkMelding(tr('Обладнання Edge Box зареєстровано.', 'Edge Box-actief is geregistreerd.'));
      await laadOverzicht(true);
    } catch {
      setFoutMelding(tr('Не вдалося зберегти запис обладнання.', 'Opslaan van het actief is mislukt.'));
    } finally {
      setBezigActie('');
    }
  };

  const meldActiefVerlies = async (actiefId: string) => {
    const reden = verliesReden.trim();
    if (!actiefId || !reden || bezigActie) return;
    setBezigActie(`verlies:${actiefId}`);
    setFoutMelding('');
    try {
      await api.post('/api/owner/verbinden/actief/verlies', {
        service: 'connect',
        tabContext,
        sourceOrigin,
        actiefId,
        id: actiefId,
        reden,
        verliesReden: reden,
      });
      setVerliesDoelId('');
      setVerliesReden('');
      setOkMelding(tr('Втрату фізичного активу зафіксовано в журналі.', 'Het verlies van het actief is in het logboek vastgelegd.'));
      await laadOverzicht(true);
    } catch (err) {
      const code = foutCodeUit(err);
      setFoutMelding(
        code === 'ASSET_NOT_OWNER' || code === 'ACTIEF_VERLIES_NIET_TOEGESTAAN'
          ? tr('Цю дію дозволено лише власнику або призначеному господарю активу.', 'Deze actie is alleen toegestaan voor de eigenaar of aangewezen gastheer.')
          : tr('Не вдалося зафіксувати втрату активу.', 'Melden van actiefverlies is mislukt.'),
      );
    } finally {
      setBezigActie('');
    }
  };

  const rol: ConnectRol = overzicht?.rol ?? (user?.role === 'owner' ? 'eigenaar' : 'familie');
  const isSponsor = rol === 'sponsor';
  const isEigenaar = rol === 'eigenaar';
  const kanKnooppuntBedienen = rol === 'eigenaar' || rol === 'gastheer' || rol === 'operator';
  const zichtbareTabs = useMemo(
    () => (isSponsor ? TAB_DEFINITIES.filter((t) => t.id !== 'devices' && t.id !== 'node') : TAB_DEFINITIES),
    [isSponsor],
  );

  const knooppuntLabel = useMemo(() => {
    if (overzicht?.knooppuntGepauzeerd || lokaleWachtrij.length > 0) {
      return tr('Вузол на паузі', 'Knooppunt gepauzeerd');
    }
    if (!overzicht || !overzicht.knooppuntVerbonden) {
      return tr('Вузол не підключено', 'Knooppunt niet verbonden');
    }
    return tr('Вузол підключено', 'Knooppunt verbonden');
  }, [lokaleWachtrij.length, overzicht, tr]);

  const quotaKorteTekst = useMemo(() => {
    if (!overzicht || overzicht.quota === null || overzicht.quotaStatus === 'geen_gegevens') {
      return tr('Немає даних', 'Geen gegevens');
    }
    if (overzicht.quotaStatus === 'uitgeput' || overzicht.quota.beschikbaarBytes <= 0) {
      return tr('0,00 GiB (вичерпано)', '0,00 GiB (uitgeput)');
    }
    return formatGiBEnGB(overzicht.quota.beschikbaarBytes).volledig;
  }, [overzicht, tr]);

  const kopStatistieken = useMemo<ReadonlyArray<SectieKopStatistiek>>(() => {
    const lijst: SectieKopStatistiek[] = [
      { waarde: knooppuntLabel, label: tr('Вузол', 'Knooppunt') },
      { waarde: quotaKorteTekst, label: `${tr('Залишок', 'Beschikbaar')} (${periodeSleutel})` },
      { waarde: '0 %', label: tr('Комісія платформи', 'Platformvergoeding') },
    ];
    if (!isSponsor && overzicht) {
      const actiefAantal = overzicht.toegangen.filter((a) => a.status === 'actief').length;
      lijst.push({ waarde: actiefAantal, label: tr('Активних пристроїв', 'Actieve apparaten') });
    }
    return lijst;
  }, [isSponsor, knooppuntLabel, overzicht, periodeSleutel, quotaKorteTekst, tr]);

  const drieVragen = useMemo(() => {
    switch (huidigeTab) {
      case 'devices':
        return {
          nu: !overzicht?.knooppuntVerbonden
            ? tr(
                'Вузол не підключено: видані ключі очікуватимуть підтвердження вузлом.',
                'Knooppunt niet verbonden: uitgegeven sleutels wachten op bevestiging door het knooppunt.',
              )
            : overzicht.motor.individualRevocation
              ? tr(
                  `Активних пристроїв: ${overzicht.toegangen.filter((x) => x.status === 'actief').length}. Поіменне відкликання одного телефона працює без зупинки інших.`,
                  `Actieve apparaten: ${overzicht.toegangen.filter((x) => x.status === 'actief').length}. Individueel intrekken per telefoon werkt zonder andere te stoppen.`,
                )
              : tr(
                  'Увімкнено режим спільного порту: індивідуальне відкликання одного пристрою недоступне й чесно приховане.',
                  'Gedeelde-poortmodus actief: individueel intrekken van één apparaat is niet beschikbaar en eerlijk verborgen.',
                ),
          doen: tr(
            'Додайте пристрій (наприклад, Телефон А чи Телефон Б), оновіть ключ або відкличте доступ Connect без виходу з вебсеансу ID.',
            'Voeg een apparaat toe (bv. Telefoon A of Telefoon B), roteer een sleutel of trek Connect-toegang in zonder uw ID-websessie te sluiten.',
          ),
          terug: {
            tekst: tr('Повернутися до огляду Connect або перейти у вебсеанси ID.', 'Keer terug naar het Connect-overzicht of open uw ID-websessies.'),
            knop: tr('До огляду Connect', 'Naar Connect-overzicht'),
            actie: () => wisselTab('overview'),
          },
        };
      case 'family':
        return {
          nu: tr(
            `Ваша роль: ${ROL_NAAM[rol][lang === 'uk' ? 0 : 1]}. Комісія платформи становить 0 %, платіжна картка не потрібна.`,
            `Uw rol: ${ROL_NAAM[rol][lang === 'uk' ? 0 : 1]}. De platformvergoeding bedraagt 0 %, een betaalkaart is niet nodig.`,
          ),
          doen: tr(
            'Прийміть запрошення, налаштуйте окремі добровільні згоди, вивантажте особисті дані в ID або вийдіть із Connect без видалення профілю.',
            'Aanvaard een uitnodiging, stel afzonderlijke vrijwillige toestemmingen in, exporteer gegevens in ID of stap uit Connect zonder uw account te wissen.',
          ),
          terug: {
            tekst: tr('Вивантаження особистих даних виконується в налаштуваннях ID.', 'Het exporteren van persoonsgegevens gebeurt in uw ID-accountinstellingen.'),
            knop: tr('Відкрити обліковий запис ID', 'ID-account openen'),
            actie: () => location.assign(canonicalNavigationUrl('identity', 'account', lang)),
          },
        };
      case 'quota':
        return {
          nu:
            !overzicht || overzicht.quota === null || overzicht.quotaStatus === 'geen_gegevens'
              ? tr(
                  `За період ${periodeSleutel}: немає даних пулу трафіку (ми не підставляємо вигадані нулі).`,
                  `Voor periode ${periodeSleutel}: geen gegevens van het verkeersquotum (wij tonen geen verzonnen nullen).`,
                )
              : overzicht.quotaStatus === 'uitgeput'
                ? tr(
                    `За період ${periodeSleutel}: доступний залишок становить 0,00 GiB — ліміт вичерпано.`,
                    `Voor periode ${periodeSleutel}: het beschikbare tegoed is 0,00 GiB — het quotum is uitgeput.`,
                  )
                : tr(
                    `За період ${periodeSleutel} доступно ${formatGiBEnGB(overzicht.quota.beschikbaarBytes).volledig}. Перегляд нічого не резервує.`,
                    `Voor periode ${periodeSleutel} is ${formatGiBEnGB(overzicht.quota.beschikbaarBytes).volledig} beschikbaar. Bekijken reserveert niets.`,
                  ),
          doen: isEigenaar
            ? tr(
                'Звірте три рівні обліку (клієнт, вузол WAN RX+TX, провайдер) або оновіть місячний ліміт родини.',
                'Vergelijk de drie meetlagen (cliënt, knooppunt WAN RX+TX, provider) of pas de maandlimiet van het gezin aan.',
              )
            : tr(
                'Звірте три рівні обліку трафіку та регіональну користь за вибраний період.',
                'Bekijk de drie verkeerslagen en het regionale voordeel voor de gekozen periode.',
              ),
          terug: {
            tekst: tr('Повернення на Hub перечитає актуальний залишок за цей самий період без списання.', 'Terugkeren naar Hub herleest het actuele saldo voor dezelfde periode zonder reservering.'),
            knop: tr('Назад до огляду Hub', 'Terug naar Hub-overzicht'),
            actie: gaNaarHub,
          },
        };
      case 'node':
        return {
          nu:
            lokaleWachtrij.length > 0
              ? tr(
                  `${knooppuntLabel}. У локальній черзі очікує синхронізації подій паузи: ${lokaleWachtrij.length}.`,
                  `${knooppuntLabel}. In de lokale wachtrij wachten ${lokaleWachtrij.length} pauzegebeurtenis(sen) op synchronisatie.`,
                )
              : `${knooppuntLabel}. ${
                  overzicht?.thuisVoorrangActief
                    ? tr('Безумовний пріоритет домашньої лінії активний.', 'Onvoorwaardelijke voorrang voor de thuislijn is actief.')
                    : tr('Домашній канал має пріоритет за першою потребою оселі.', 'Het thuiskanaal krijgt direct voorrang zodra het huishouden het nodig heeft.')
                }`,
          doen: tr(
            'Увімкніть локальну паузу з причиною (працює навіть без центрального API) або зафіксуйте стан активу Edge Box.',
            'Activeer een lokale pauze met reden (werkt ook zonder centrale API) of leg de status van het Edge Box-actief vast.',
          ),
          terug: {
            tekst: tr('Господар оселі може перейти до панелі домашнього обладнання у Дім (huis.) і повернутися сюди.', 'De gastheer kan naar het thuispaneel in Huis (huis.) gaan en hiernaar terugkeren.'),
            knop: tr('Перейти у Дім (huis.)', 'Naar Huis (huis.)'),
            actie: () => location.assign(canonicalNavigationUrl('huis', 'overview', lang)),
          },
        };
      case 'history':
        return {
          nu:
            overzicht?.voorwaarden.besluit === 'stop'
              ? tr(
                  `Ворота готовності пілоту: СТОП (${overzicht.voorwaarden.verantwoordelijke || tr('потрібен відповідальний', 'verantwoordelijke vereist')}).`,
                  `Gereedheidspoort piloot: STOP (${overzicht.voorwaarden.verantwoordelijke || tr('потрібен відповідальний', 'verantwoordelijke vereist')}).`,
                )
              : tr(
                  `Зафіксовано пауз вузла: ${(overzicht?.pauzes.length || 0) + lokaleWachtrij.length}, інцидентів активів: ${overzicht?.incidenten.length || 0}.`,
                  `Geregistreerde knooppuntpauzes: ${(overzicht?.pauzes.length || 0) + lokaleWachtrij.length}, actievenincidenten: ${overzicht?.incidenten.length || 0}.`,
                ),
          doen: tr(
            'Перевірте часові позначки UTC та причини пауз, окремий облік втрати активу й простоїв служб, а також ворота готовності пілоту.',
            'Controleer de UTC-tijdstippen en redenen van pauzes, de gescheiden registratie van actiefverlies en dienststoringen, en de pilootpoorten.',
          ),
          terug: {
            tekst: tr('Повернутися до огляду родинного кабінету Connect.', 'Terugkeren naar het gezinsoverzicht van Connect.'),
            knop: tr('До огляду Connect', 'Naar Connect-overzicht'),
            actie: () => wisselTab('overview'),
          },
        };
      default:
        return {
          nu: `${knooppuntLabel} · ${tr('Доступний залишок', 'Beschikbaar tegoed')}: ${quotaKorteTekst}.`,
          doen: isSponsor
            ? tr(
                'Перегляньте зведення спонсорованої лінії та спільну квоту за період (комісія платформи: 0 %).',
                'Bekijk de samenvatting van de gesponsorde lijn en het gedeelde quotum voor deze periode (platformvergoeding: 0 %).',
              )
            : tr(
                'Керуйте поіменними пристроями, родинними запрошеннями, спільною квотою або локальною паузою вузла.',
                'Beheer individuele apparaten, gezinsuitnodigingen, het gedeelde quotum of een lokale knooppuntpauze.',
              ),
          terug: {
            tekst: tr('Повернутися на головний робочий стіл Мій простір (Hub) зі збереженням періоду.', 'Keer terug naar het hoofdoverzicht van Mijn Ruimte (Hub) met behoud van de periode.'),
            knop: tr('Назад до огляду Hub', 'Terug naar Hub-overzicht'),
            actie: gaNaarHub,
          },
        };
    }
  }, [gaNaarHub, huidigeTab, isEigenaar, isSponsor, knooppuntLabel, lang, lokaleWachtrij.length, overzicht, periodeSleutel, quotaKorteTekst, rol, tr]);

  const periodeKeuzes = useMemo(() => bouwPeriodeKeuzes(periodeSleutel), [periodeSleutel]);

  const renderSponsorGrens = () => (
    <LegeStaatKaart
      icoon={<ShieldCheck />}
      titel={tr('Подання обмежено роллю спонсора лінії', 'Weergave beperkt tot de rol van lijnsponsor')}
      uitleg={tr(
        'Спонсор бачить лише зведення спонсорованої лінії, спільну квоту за період та 0 % комісії платформи без доступу до пристроїв родини й керування вузлом.',
        'Een sponsor ziet uitsluitend de samenvatting van de gesponsorde lijn, het periodequotum en 0 % platformvergoeding, zonder toegang tot gezinsapparaten of knooppuntbeheer.',
      )}
      actie={{
        label: tr('Повернутися до огляду Connect', 'Terug naar Connect-overzicht'),
        onClick: () => wisselTab('overview'),
      }}
      data-connect-rol-grens='sponsor'
    />
  );

  const renderOverzichtTab = () => {
    if (isSponsor) {
      return (
        <section className='kaart vf-sectie' data-connect-sponsor-overzicht='1'>
          <div className='vf-sectie-kop'>
            <h2>
              <ShieldCheck aria-hidden='true' />
              {tr('Зведення спонсорованої лінії', 'Samenvatting van de gesponsorde lijn')}
            </h2>
            <span className='pil pil-ok' data-connect-vergoeding-bps='0'>
              {tr('Комісія платформи: 0 %', 'Platformvergoeding: 0 %')}
            </span>
          </div>
          <div className='vf-kpi-raster'>
            <article className='kaart-zacht vf-kpi'>
              <span className='vf-kpi-etiket'>{tr('Узгоджений ліміт лінії', 'Afgesproken lijnlimiet')}</span>
              <strong className='vf-kpi-waarde'>
                {overzicht?.sponsorLijnLimietBytes !== null && overzicht?.sponsorLijnLimietBytes !== undefined && overzicht.sponsorLijnLimietBytes > 0
                  ? formatGiBEnGB(overzicht.sponsorLijnLimietBytes).volledig
                  : tr('Немає даних', 'Geen gegevens')}
              </strong>
              <p className='vf-kpi-sub'>{tr('Без доступу до приватних пристроїв і файлів родини.', 'Zonder toegang tot privéapparaten of bestanden van het gezin.')}</p>
            </article>
            <article className='kaart-zacht vf-kpi' data-connect-quota-status={overzicht?.quotaStatus || 'geen_gegevens'}>
              <span className='vf-kpi-etiket'>{tr('Залишок пулу за період', 'Beschikbaar tegoed voor periode')}</span>
              <strong className='vf-kpi-waarde'>{quotaKorteTekst}</strong>
              <p className='vf-kpi-sub'>
                {tr('Остання звірка:', 'Laatste afstemming:')} {formatUtcTijd(overzicht?.laatstAfgestemdOp, lang)}
              </p>
            </article>
          </div>
          <div className='knoppen'>
            <button type='button' className='knop knop-primair' onClick={() => wisselTab('quota')}>
              <Gauge aria-hidden='true' />
              <span>{tr('Переглянути спільну квоту', 'Gedeeld quotum bekijken')}</span>
            </button>
            <button type='button' className='knop knop-secundair' onClick={gaNaarHub}>
              <ArrowLeft aria-hidden='true' />
              <span>{tr('Назад до огляду Hub', 'Terug naar Hub-overzicht')}</span>
            </button>
          </div>
        </section>
      );
    }

    return (
      <div className='vf-sectie' data-connect-overzicht='1'>
        <div className='vf-kpi-raster'>
          <article
            className='kaart vf-kpi'
            data-connect-knooppunt-status={
              overzicht?.knooppuntGepauzeerd || lokaleWachtrij.length > 0
                ? 'gepauzeerd'
                : !overzicht?.knooppuntVerbonden
                  ? 'niet_verbonden'
                  : 'verbonden'
            }
          >
            <span className='vf-kpi-etiket'>{tr('Стан домашнього вузла', 'Status thuisknooppunt')}</span>
            <strong className='vf-kpi-waarde'>{knooppuntLabel}</strong>
            <p className='vf-kpi-sub'>
              {kanKnooppuntBedienen && overzicht?.knooppuntId
                ? `${tr('Вузол:', 'Knooppunt:')} ${overzicht.knooppuntId}`
                : overzicht?.knooppuntVerbonden
                  ? tr('Домашній канал працює в межах прав родини.', 'Het thuiskanaal werkt binnen de gezinsrechten.')
                  : tr('Жоден живий вузол ще не приєднано.', 'Er is nog geen actief knooppunt gekoppeld.')}
            </p>
          </article>

          <article className='kaart vf-kpi' data-connect-quota-status={overzicht?.quotaStatus || 'geen_gegevens'}>
            <span className='vf-kpi-etiket'>{`${tr('Доступний залишок', 'Beschikbaar tegoed')} (${periodeSleutel})`}</span>
            <strong className='vf-kpi-waarde'>{quotaKorteTekst}</strong>
            <p className='vf-kpi-sub'>
              {tr('Звірка:', 'Afstemming:')} {formatUtcTijd(overzicht?.laatstAfgestemdOp, lang)}
            </p>
          </article>

          <article className='kaart vf-kpi'>
            <span className='vf-kpi-etiket'>{tr('Поіменні пристрої', 'Individuele apparaten')}</span>
            <strong className='vf-kpi-waarde'>
              {overzicht ? overzicht.toegangen.filter((t) => t.status === 'actief').length : 0}
              {' / '}
              {overzicht ? overzicht.toegangen.length : 0}
            </strong>
            <p className='vf-kpi-sub'>
              {overzicht?.motor.individualRevocation
                ? tr('Поіменне відкликання підтримується (mtg 2.3.0).', 'Individueel intrekken ondersteund (mtg 2.3.0).')
                : tr('Режим спільного порту (без поіменного відкликання).', 'Gedeelde-poortmodus (zonder individueel intrekken).')}
            </p>
          </article>

          <article className='kaart vf-kpi'>
            <span className='vf-kpi-etiket'>{tr('Статут і ворота пілоту', 'Statuut en pilootpoorten')}</span>
            <strong className='vf-kpi-waarde'>
              {overzicht?.voorwaarden.besluit === 'stop' ? tr('СТОП', 'STOP') : tr('0 % комісії', '0 % vergoeding')}
            </strong>
            <p className='vf-kpi-sub'>
              {overzicht?.voorwaarden.besluit === 'stop'
                ? `${tr('Відповідальний:', 'Verantwoordelijke:')} ${overzicht.voorwaarden.verantwoordelijke || tr('не призначено', 'niet toegewezen')}`
                : tr('Без платіжної картки та без прихованих зборів.', 'Zonder betaalkaart en zonder verborgen kosten.')}
            </p>
          </article>
        </div>

        <div className='vf-twee-kolommen'>
          <section className='kaart vf-sectie'>
            <div className='vf-sectie-kop'>
              <h2>
                <Smartphone aria-hidden='true' />
                {tr('Швидкі дії в Connect', 'Snelle acties in Connect')}
              </h2>
            </div>
            <p className='vf-uitleg'>
              {tr(
                'Кожна дія виконується у своєму розділі без прив’язки до Telegram-бота: додайте телефон родича, перевірте спільну квоту або поставте вузол на паузу.',
                'Elke handeling heeft haar eigen onderdeel zonder afhankelijkheid van een Telegram-bot: voeg een telefoon toe, controleer het gedeelde quotum of pauzeer het knooppunt.',
              )}
            </p>
            <div className='knoppen'>
              <button type='button' className='knop knop-primair' onClick={() => wisselTab('devices')}>
                <Smartphone aria-hidden='true' />
                <span>{tr('Керувати пристроями', 'Apparaten beheren')}</span>
              </button>
              <button type='button' className='knop knop-secundair' onClick={() => wisselTab('quota')}>
                <Gauge aria-hidden='true' />
                <span>{tr('Переглянути витрати й квоту', 'Verbruik en quotum bekijken')}</span>
              </button>
              <button type='button' className='knop knop-secundair' onClick={() => wisselTab('family')}>
                <Users aria-hidden='true' />
                <span>{tr('Родина, запрошення та згоди', 'Familie, uitnodigingen en toestemming')}</span>
              </button>
              <button type='button' className='knop knop-secundair' onClick={() => wisselTab('node')}>
                <PauseCircle aria-hidden='true' />
                <span>{tr('Вузол і локальна пауза', 'Knooppunt en lokale pauze')}</span>
              </button>
            </div>
          </section>

          <section className='kaart vf-sectie'>
            <div className='vf-sectie-kop'>
              <h2>
                <ArrowUpRight aria-hidden='true' />
                {tr('Пов’язані служби екосистеми', 'Verbonden diensten van het ecosysteem')}
              </h2>
            </div>
            <p className='vf-uitleg'>
              {tr(
                'Вебвхід і вивантаження даних живуть на id., картка огляду — на hub., а домашнє обладнання господаря — на huis. ШІ-з’єднувачі MCP повністю ізольовані.',
                'Webaanmelding en gegevensexport staan op id., het overzicht op hub., en de thuisapparatuur van de gastheer op huis. AI-koppelingen van MCP blijven volledig gescheiden.',
              )}
            </p>
            <div className='knoppen'>
              <button type='button' className='knop knop-secundair' onClick={gaNaarHub} data-connect-naar-hub='1'>
                <ArrowLeft aria-hidden='true' />
                <span>{tr('Назад до огляду Hub', 'Terug naar Hub-overzicht')}</span>
              </button>
              <a
                className='knop knop-secundair'
                href={canonicalNavigationUrl('identity', 'sessions', lang)}
                data-connect-naar-id-sessies='1'
              >
                <KeyRound aria-hidden='true' />
                <span>{tr('Вебсеанси та вхід в ID', 'Websessies en aanmelding in ID')}</span>
              </a>
              {kanKnooppuntBedienen ? (
                <a
                  className='knop knop-secundair'
                  href={canonicalNavigationUrl('huis', 'overview', lang)}
                  data-connect-naar-huis='1'
                >
                  <Home aria-hidden='true' />
                  <span>{tr('Домашній вузол у Дім (huis.)', 'Thuisknooppunt in Huis (huis.)')}</span>
                </a>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    );
  };

  const renderApparatenTab = () => {
    if (isSponsor) return renderSponsorGrens();
    const individueelMogelijk = overzicht?.motor.individualRevocation !== false;
    return (
      <div className='vf-sectie' data-connect-apparaten='1'>
        {!overzicht?.knooppuntVerbonden ? (
          <p className='melding melding-warn' role='status' data-connect-knooppunt-niet-verbonden='1'>
            <WifiOff aria-hidden='true' />
            <span>
              {tr(
                'Вузол не підключено. Ви можете підготувати доступ пристрою зараз — до підтвердження вузлом він матиме стан «Очікує підтвердження».',
                'Knooppunt niet verbonden. U kunt nu apparaattoegang uitgeven — tot de bevestiging door het knooppunt blijft de status «Wacht op bevestiging».',
              )}
            </span>
          </p>
        ) : null}

        {!individueelMogelijk ? (
          <p className='melding melding-info' role='status' data-connect-gedeelde-poort='1'>
            <AlertTriangle aria-hidden='true' />
            <span>
              {tr(
                'Вузол працює в режимі одного спільного порту mtg. Індивідуальну кнопку відкликання одного пристрою чесно приховано, щоб не зупиняти інші телефони родини.',
                'Het knooppunt draait in gedeelde-poortmodus van mtg. De individuele intrekknop per apparaat is eerlijk verborgen zodat andere telefoons van het gezin niet stilvallen.',
              )}
            </span>
          </p>
        ) : null}

        {eenmaligGeheim ? (
          <section className='vf-geheim-doos' role='status' data-connect-eenmalig-geheim='1'>
            <strong>
              {tr(
                `Одноразовий секрет підключення для «${eenmaligGeheim.apparaatNaam}»`,
                `Eenmalig verbindingsgeheim voor «${eenmaligGeheim.apparaatNaam}»`,
              )}
            </strong>
            <p className='vf-uitleg'>
              {tr(
                'Скопіюйте цей секрет зараз. Сервер зберігає лише криптографічний відбиток SHA-256 і більше ніколи не показує відкритий ключ.',
                'Kopieer dit geheim nu. De server bewaart uitsluitend een cryptografische SHA-256-afdruk en toont de open sleutel daarna nooit meer.',
              )}
            </p>
            <code className='vf-geheim-code'>{eenmaligGeheim.geheim}</code>
            <div className='knoppen'>
              <button
                type='button'
                className='knop knop-primair is-klein'
                onClick={() => void kopieerTekst(eenmaligGeheim.geheim, setGeheimGekopieerd)}
                data-connect-kopieer-geheim='1'
              >
                {geheimGekopieerd ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
                <span>{geheimGekopieerd ? tr('Скопійовано', 'Gekopieerd') : tr('Копіювати секрет', 'Geheim kopiëren')}</span>
              </button>
              <button type='button' className='knop knop-secundair is-klein' onClick={() => setEenmaligGeheim(null)}>
                <span>{tr('Я зберіг секрет', 'Ik heb het geheim bewaard')}</span>
              </button>
            </div>
          </section>
        ) : null}

        <section className='kaart vf-sectie'>
          <div className='vf-sectie-kop'>
            <h2>
              <Smartphone aria-hidden='true' />
              {tr('Додати поіменний пристрій', 'Individueel apparaat toevoegen')}
            </h2>
          </div>
          <form
            className='vf-formulier'
            onSubmit={(e) => {
              e.preventDefault();
              void geefApparaatToegangUit();
            }}
          >
            <div className='vf-formulier-rij'>
              <label className='vf-veld'>
                <span>{tr('Назва пристрою в родині', 'Naam van het apparaat in het gezin')}</span>
                <input
                  value={apparaatNaam}
                  maxLength={120}
                  placeholder={tr('Наприклад: Телефон А', 'Bijvoorbeeld: Telefoon A')}
                  onChange={(e) => setApparaatNaam(e.target.value)}
                  data-connect-apparaat-naam='1'
                />
              </label>
              <button
                type='submit'
                className='knop knop-primair'
                disabled={!apparaatNaam.trim() || Boolean(bezigActie)}
                data-connect-toegang-uitgeven='1'
              >
                <KeyRound aria-hidden='true' />
                <span>{tr('Видати доступ пристрою', 'Apparaattoegang uitgeven')}</span>
              </button>
            </div>
            <div className='vf-snel-keuzes'>
              <button
                type='button'
                className='knop knop-stil is-klein'
                disabled={Boolean(bezigActie)}
                onClick={() => setApparaatNaam(tr('Телефон А', 'Telefoon A'))}
                data-connect-snel-telefoon-a='1'
              >
                <span>{tr('+ Телефон А', '+ Telefoon A')}</span>
              </button>
              <button
                type='button'
                className='knop knop-stil is-klein'
                disabled={Boolean(bezigActie)}
                onClick={() => setApparaatNaam(tr('Телефон Б', 'Telefoon B'))}
                data-connect-snel-telefoon-b='1'
              >
                <span>{tr('+ Телефон Б', '+ Telefoon B')}</span>
              </button>
            </div>
          </form>
        </section>

        <section className='kaart vf-sectie'>
          <div className='vf-sectie-kop'>
            <h2>
              <Router aria-hidden='true' />
              {tr('Пристрої родини', 'Apparaten van het gezin')}
            </h2>
            <a className='knop knop-stil is-klein' href={canonicalNavigationUrl('identity', 'sessions', lang)}>
              <KeyRound aria-hidden='true' />
              <span>{tr('Вебсеанси оглядачів на id.', 'Browsersessies op id.')}</span>
            </a>
          </div>
          {!overzicht || overzicht.toegangen.length === 0 ? (
            <LegeStaatKaart
              icoon={<Smartphone />}
              titel={tr('Поіменних пристроїв ще немає', 'Nog geen individuele apparaten')}
              uitleg={tr(
                'Додайте перший телефон або комп’ютер угорі, щоб отримати окремий транспортний ключ без передавання пароля облікового запису.',
                'Voeg hierboven een eerste telefoon of computer toe om een afzonderlijke transportsleutel te ontvangen zonder uw accountwachtwoord te delen.',
              )}
            />
          ) : (
            <ul className='vf-lijst' data-connect-apparaten-lijst='1'>
              {overzicht.toegangen.map((item) => {
                const statusPil =
                  item.status === 'actief'
                    ? { klas: 'pil pil-ok', tekst: tr('Активний', 'Actief') }
                    : item.status === 'ingetrokken'
                      ? { klas: 'pil pil-fout', tekst: tr('Відкликано', 'Ingetrokken') }
                      : { klas: 'pil pil-warn', tekst: tr('Очікує підтвердження', 'Wacht op bevestiging') };
                return (
                  <li
                    key={item.id}
                    className='vf-rij-kaart'
                    data-connect-apparaat={item.id}
                    data-connect-apparaat-naam-kaart={item.apparaatNaam}
                    data-connect-apparaat-status={item.status}
                  >
                    <div className='vf-rij-kop'>
                      <div className='vf-rij-titel'>
                        <strong>{item.apparaatNaam}</strong>
                        <span className={statusPil.klas}>{statusPil.tekst}</span>
                      </div>
                      <span className='pil pil-stil'>{`${item.motorSoort} · #${item.rotatieVolgnummer}`}</span>
                    </div>
                    <p className='vf-meta'>
                      {item.slotPoort ? <span>{`${tr('Слот:', 'Slot:')} 127.0.0.1:${item.slotPoort}`}</span> : null}
                      {item.aangemaaktOp ? <span>{`${tr('Створено:', 'Aangemaakt:')} ${formatUtcTijd(item.aangemaaktOp, lang)}`}</span> : null}
                      {item.ingetrokkenOp ? (
                        <span>{`${tr('Відкликано:', 'Ingetrokken op:')} ${formatUtcTijd(item.ingetrokkenOp, lang)}`}</span>
                      ) : null}
                      {item.ingetrokkenReden ? <span>{item.ingetrokkenReden}</span> : null}
                    </p>
                    {item.status !== 'ingetrokken' ? (
                      <div className='knoppen'>
                        {item.status === 'wacht_op_bevestiging' && kanKnooppuntBedienen ? (
                          <button
                            type='button'
                            className='knop knop-secundair is-klein'
                            disabled={Boolean(bezigActie)}
                            onClick={() => void bevestigApparaatOpKnooppunt(item.id)}
                            data-connect-toegang-bevestigen={item.id}
                          >
                            <Check aria-hidden='true' />
                            <span>{tr('Підтвердити на вузлі', 'Op knooppunt bevestigen')}</span>
                          </button>
                        ) : null}
                        <button
                          type='button'
                          className='knop knop-secundair is-klein'
                          disabled={Boolean(bezigActie)}
                          onClick={() => void roteerApparaatSleutel(item)}
                          data-connect-toegang-roteren={item.id}
                        >
                          <RefreshCw aria-hidden='true' />
                          <span>{tr('Оновити ключ', 'Sleutel roteren')}</span>
                        </button>
                        {individueelMogelijk ? (
                          <button
                            type='button'
                            className='knop knop-gevaar is-klein'
                            disabled={Boolean(bezigActie)}
                            onClick={() => void trekApparaatToegangIn(item)}
                            data-connect-toegang-intrekken={item.id}
                          >
                            <span>{tr('Відкликати доступ Connect', 'Connect-toegang intrekken')}</span>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    );
  };

  const renderFamilieTab = () => (
    <div className='vf-sectie' data-connect-familie='1'>
      <section className='kaart vf-sectie'>
        <div className='vf-sectie-kop'>
          <h2>
            <ShieldCheck aria-hidden='true' />
            {tr('Некомерційний родинний статут і згоди', 'Niet-commercieel gezinsstatuut en toestemmingen')}
          </h2>
          <span className='pil pil-ok' data-connect-vergoeding-bps='0'>
            {tr('Комісія платформи: 0 %', 'Platformvergoeding: 0 %')}
          </span>
        </div>
        <p className='vf-uitleg'>
          {tr(
            'Базовий маршрут для родини безкоштовний і ніколи не запитує даних платіжної картки. Усі додаткові режими участі типово вимкнені й вмикаються лише за вашою окремою добровільною згодою.',
            'De basisroute voor het gezin is kosteloos en vraagt nooit om betaalkaartgegevens. Alle extra deelnamemodi staan standaard uit en worden pas na uw afzonderlijke vrijwillige toestemming actief.',
          )}
        </p>

        <div className='vf-toestemming-lijst'>
          <label className='vf-toestemming-item'>
            <input
              type='checkbox'
              checked={spiegelAan}
              onChange={(e) => setSpiegelAan(e.target.checked)}
              data-connect-toestemming-spiegel='1'
            />
            <span className='vf-toestemming-tekst'>
              <strong>{tr('Лише зашифроване дзеркало збереження', 'Alleen versleutelde opslagspiegel')}</strong>
              <small>
                {tr(
                  'Дозволяє зберігати лише зашифровані частини резерву без відкриття ключів і без транзиту трафіку.',
                  'Staat uitsluitend versleutelde hersteldelen toe zonder open sleutels en zonder verkeersrelais.',
                )}
              </small>
            </span>
          </label>

          <label className='vf-toestemming-item'>
            <input
              type='checkbox'
              checked={relaisAan}
              onChange={(e) => setRelaisAan(e.target.checked)}
              data-connect-toestemming-relais='1'
            />
            <span className='vf-toestemming-tekst'>
              <strong>{tr('Транзитне пересилання Connect для родини', 'Connect-relais voor het gezin')}</strong>
              <small>
                {tr(
                  'Типово вимкнено. Вмикайте лише якщо ваш домашній тариф провайдера дозволяє вхідні з’єднання, зі збереженням пріоритету оселі.',
                  'Standaard uit. Schakel alleen in als uw internetabonnement inkomende verbindingen toestaat, met behoud van voorrang voor uw huishouden.',
                )}
              </small>
            </span>
          </label>

          <label className='vf-toestemming-item'>
            <input
              type='checkbox'
              checked={betaaldAan}
              onChange={(e) => setBetaaldAan(e.target.checked)}
              data-connect-toestemming-betaald='1'
            />
            <span className='vf-toestemming-tekst'>
              <strong>{tr('Добровільна участь у компенсованих лініях (комісія платформи: 0 %)', 'Vrijwillige deelname aan gesponsorde lijnen (platformvergoeding: 0 %)')}</strong>
              <small>
                {tr(
                  'Типово вимкнено. Без жодних полів платіжної картки та без гарантії доходу.',
                  'Standaard uit. Zonder betaalkaartvelden en zonder inkomensgarantie.',
                )}
              </small>
            </span>
          </label>
        </div>

        <div className='knoppen'>
          <button
            type='button'
            className='knop knop-primair'
            disabled={Boolean(bezigActie)}
            onClick={() => void bewaarToestemming()}
            data-connect-toestemming-opslaan='1'
          >
            <Check aria-hidden='true' />
            <span>{tr('Зберегти мої згоди', 'Mijn toestemmingen opslaan')}</span>
          </button>
        </div>
      </section>

      <div className='vf-twee-kolommen'>
        {isEigenaar ? (
          <section className='kaart vf-sectie'>
            <div className='vf-sectie-kop'>
              <h2>
                <UserPlus aria-hidden='true' />
                {tr('Запросити учасника без Telegram', 'Deelnemer uitnodigen zonder Telegram')}
              </h2>
            </div>
            <form
              className='vf-formulier'
              onSubmit={(e) => {
                e.preventDefault();
                void maakUitnodiging();
              }}
            >
              <label className='vf-veld'>
                <span>{tr('Електронна адреса запрошеного', 'E-mailadres van de genodigde')}</span>
                <input
                  type='email'
                  value={uitnodigEmail}
                  placeholder='familie@voorbeeld.nl'
                  onChange={(e) => setUitnodigEmail(e.target.value)}
                  data-connect-uitnodig-email='1'
                />
              </label>
              <label className='vf-veld'>
                <span>{tr('Вузька роль у Connect', 'Afgebakende rol in Connect')}</span>
                <select
                  value={uitnodigRol}
                  onChange={(e) => setUitnodigRol(e.target.value as ConnectRol)}
                  data-connect-uitnodig-rol='1'
                >
                  <option value='familie'>{tr('Член родини (лише пристрої та квота Connect)', 'Gezinslid (alleen Connect-apparaten en quotum)')}</option>
                  <option value='gastheer'>{tr('Господар вузла (пауза та обладнання дому)', 'Gastheer van knooppunt (pauze en thuisactief)')}</option>
                  <option value='sponsor'>{tr('Спонсор лінії (лише ліміт оплати лінії, 0 % комісії)', 'Lijnsponsor (alleen lijnlimiet, 0 % vergoeding)')}</option>
                  <option value='operator'>{tr('Оператор зміни (знеособлений стан без секретів)', 'Dienstenoperator (geanonimiseerde status zonder geheimen)')}</option>
                </select>
              </label>
              {uitnodigRol === 'sponsor' ? (
                <label className='vf-veld'>
                  <span>{tr('Ліміт спонсорованої лінії (GiB)', 'Limiet gesponsorde lijn (GiB)')}</span>
                  <input
                    type='number'
                    min={1}
                    max={100000}
                    value={uitnodigSponsorGiB}
                    onChange={(e) => setUitnodigSponsorGiB(e.target.value)}
                    data-connect-uitnodig-limiet='1'
                  />
                </label>
              ) : null}
              <button
                type='submit'
                className='knop knop-primair'
                disabled={!uitnodigEmail.trim() || Boolean(bezigActie)}
                data-connect-uitnodigen-knop='1'
              >
                <UserPlus aria-hidden='true' />
                <span>{tr('Створити код запрошення', 'Uitnodigingscode maken')}</span>
              </button>
            </form>

            {nieuweUitnodigingCode ? (
              <div className='vf-geheim-doos' role='status' data-connect-uitnodiging-code='1'>
                <strong>{`${tr('Одноразовий код запрошення для', 'Eenmalige uitnodigingscode voor')} ${nieuweUitnodigingCode.email}`}</strong>
                <code className='vf-geheim-code'>{nieuweUitnodigingCode.code}</code>
                <div className='knoppen'>
                  <button
                    type='button'
                    className='knop knop-primair is-klein'
                    onClick={() => void kopieerTekst(nieuweUitnodigingCode.code, setCodeGekopieerd)}
                  >
                    {codeGekopieerd ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
                    <span>{codeGekopieerd ? tr('Скопійовано', 'Gekopieerd') : tr('Копіювати код', 'Code kopiëren')}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        <section className='kaart vf-sectie'>
          <div className='vf-sectie-kop'>
            <h2>
              <KeyRound aria-hidden='true' />
              {tr('Прийняти код запрошення', 'Uitnodigingscode aanvaarden')}
            </h2>
          </div>
          <p className='vf-uitleg'>
            {tr(
              'Після незалежного вебвходу на id. введіть отриманий від власника родини код. Відкриття листа саме собою нічого не активує.',
              'Voer na uw onafhankelijke webaanmelding op id. de code van de gezinseigenaar in. Het louter openen van een e-mail activeert niets.',
            )}
          </p>
          <form
            className='vf-formulier'
            onSubmit={(e) => {
              e.preventDefault();
              void aanvaardUitnodiging();
            }}
          >
            <div className='vf-formulier-rij'>
              <label className='vf-veld'>
                <span>{tr('Код запрошення Connect', 'Connect-uitnodigingscode')}</span>
                <input
                  value={aanvaardCode}
                  placeholder={tr('Вставте одноразовий код', 'Plak de eenmalige code')}
                  onChange={(e) => setAanvaardCode(e.target.value)}
                  data-connect-aanvaard-invoer='1'
                />
              </label>
              <button
                type='submit'
                className='knop knop-primair'
                disabled={!aanvaardCode.trim() || Boolean(bezigActie)}
                data-connect-uitnodiging-aanvaarden='1'
              >
                <Check aria-hidden='true' />
                <span>{tr('Прийняти запрошення', 'Uitnodiging aanvaarden')}</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {overzicht && overzicht.familieLeden.length > 0 ? (
        <section className='kaart vf-sectie'>
          <div className='vf-sectie-kop'>
            <h2>
              <Users aria-hidden='true' />
              {tr('Учасники та ролі', 'Deelnemers en rollen')}
            </h2>
          </div>
          <ul className='vf-lijst' data-connect-leden-lijst='1'>
            {overzicht.familieLeden.map((lid) => (
              <li key={lid.id || `${lid.userId}:${lid.rol}`} className='vf-rij-kaart'>
                <div className='vf-rij-kop'>
                  <div className='vf-rij-titel'>
                    <strong>{lid.uitnodigingEmail || lid.userId}</strong>
                    <span className='pil pil-info'>{ROL_NAAM[lid.rol][lang === 'uk' ? 0 : 1]}</span>
                  </div>
                  <span className={lid.status === 'actief' ? 'pil pil-ok' : 'pil pil-stil'}>{lid.status}</span>
                </div>
                <p className='vf-meta'>
                  <span>{tr('Комісія платформи: 0 %', 'Platformvergoeding: 0 %')}</span>
                  {lid.lijnLimietBytes > 0 ? (
                    <span>{`${tr('Ліміт лінії:', 'Lijnlimiet:')} ${formatGiBEnGB(lid.lijnLimietBytes).volledig}`}</span>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className='kaart vf-sectie' data-connect-export-en-uitgang='1'>
        <div className='vf-sectie-kop'>
          <h2>
            <Download aria-hidden='true' />
            {tr('Вивантаження особистих даних і добровільний вихід', 'Gegevensexport en vrijwillig vertrek')}
          </h2>
        </div>
        <p className='vf-uitleg'>
          {tr(
            'Повне вивантаження особистих даних (JSON або ZIP із таблицями та строками зберігання залишкових записів) виконується локально на сторінці облікового запису ID без автоматичного копіювання у Хмару. Добровільний вихід із Connect скасовує участь і згоди, не видаляючи ваш обліковий запис Мій простір.',
            'Een volledige export van uw persoonsgegevens (JSON of ZIP inclusief bewaartermijnen van restregistraties) start u lokaal op uw ID-accountpagina zonder automatische kopie naar Cloud. Vrijwillig uit Connect stappen trekt uw deelname en toestemmingen in zonder uw Mijn Ruimte-account te verwijderen.',
          )}
        </p>
        <div className='knoppen'>
          <a
            className='knop knop-secundair'
            href={canonicalNavigationUrl('identity', 'account', lang)}
            data-connect-naar-id-export='1'
          >
            <Download aria-hidden='true' />
            <span>{tr('Вивантажити особисті дані в ID', 'Persoonsgegevens exporteren in ID')}</span>
          </a>
          {!bevestigUittreden ? (
            <button
              type='button'
              className='knop knop-gevaar'
              disabled={Boolean(bezigActie)}
              onClick={() => setBevestigUittreden(true)}
              data-connect-uittreden-open='1'
            >
              <LogOut aria-hidden='true' />
              <span>{tr('Вийти з родинного Connect', 'Uit gezins-Connect stappen')}</span>
            </button>
          ) : (
            <>
              <button
                type='button'
                className='knop knop-gevaar'
                disabled={Boolean(bezigActie)}
                onClick={() => void treedUitConnect()}
                data-connect-uittreden='1'
              >
                <LogOut aria-hidden='true' />
                <span>{tr('Підтвердити вихід із Connect', 'Uittreden uit Connect bevestigen')}</span>
              </button>
              <button
                type='button'
                className='knop knop-stil'
                disabled={Boolean(bezigActie)}
                onClick={() => setBevestigUittreden(false)}
              >
                <span>{tr('Залишитися', 'Blijven')}</span>
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );

  const renderQuotaTab = () => {
    const q = overzicht?.quota ?? null;
    const status = overzicht?.quotaStatus ?? 'geen_gegevens';
    return (
      <div className='vf-sectie' data-connect-quotum='1'>
        <section className='kaart vf-sectie' data-connect-quota-status={status}>
          <div className='vf-sectie-kop'>
            <h2>
              <Gauge aria-hidden='true' />
              {`${tr('Спільний пул трафіку родини за період', 'Gedeeld verkeersquotum van het gezin voor periode')} ${periodeSleutel}`}
            </h2>
            <button
              type='button'
              className='knop knop-secundair is-klein'
              onClick={gaNaarHub}
              data-connect-terug-hub='1'
            >
              <ArrowLeft aria-hidden='true' />
              <span>{tr('Назад до огляду Hub', 'Terug naar Hub-overzicht')}</span>
            </button>
          </div>

          {q === null || status === 'geen_gegevens' ? (
            <LegeStaatKaart
              icoon={<Gauge />}
              titel={tr('Немає даних', 'Geen gegevens')}
              uitleg={tr(
                'Для вибраного періоду пул трафіку ще не налаштовано або від вузла не надійшло жодного звіреного інтервалу. Ми не підставляємо вигадане нульове споживання; квота файлового сховища Cloud повністю окрема.',
                'Voor de gekozen periode is nog geen verkeersquotum ingesteld of nog geen afgestemd interval van een knooppunt ontvangen. Wij tonen geen verzonnen nulverbruik; uw Cloud-opslagquotum staat hier volledig los van.',
              )}
              data-connect-quota-leeg='geen_gegevens'
            />
          ) : (
            <>
              {status === 'uitgeput' ? (
                <p className='melding melding-warn' role='status' data-connect-quota-uitgeput='1'>
                  <AlertTriangle aria-hidden='true' />
                  <span>
                    {tr(
                      'Доступний залишок за цей період становить рівно 0,00 GiB (ліміт пулу вичерпано). Це реальний нульовий залишок, а не відсутність даних.',
                      'Het beschikbare tegoed voor deze periode bedraagt exact 0,00 GiB (de quotumpool is uitgeput). Dit is een echt nulsaldo, geen ontbrekende meting.',
                    )}
                  </span>
                </p>
              ) : null}

              <div className='vf-kpi-raster'>
                <article className='kaart-zacht vf-kpi'>
                  <span className='vf-kpi-etiket'>{tr('Доступний залишок', 'Beschikbaar tegoed')}</span>
                  <strong className='vf-kpi-waarde' data-connect-beschikbaar-bytes={String(q.beschikbaarBytes)}>
                    {formatGiBEnGB(q.beschikbaarBytes).volledig}
                  </strong>
                  <p className='vf-kpi-sub'>{`${q.beschikbaarBytes} B`}</p>
                </article>
                <article className='kaart-zacht vf-kpi'>
                  <span className='vf-kpi-etiket'>{tr('Місячний ліміт пулу', 'Maandlimiet van de pool')}</span>
                  <strong className='vf-kpi-waarde'>{formatGiBEnGB(q.limietBytes).volledig}</strong>
                  <p className='vf-kpi-sub'>{`${q.limietBytes} B`}</p>
                </article>
                <article className='kaart-zacht vf-kpi'>
                  <span className='vf-kpi-etiket'>{tr('Зарезервовано під запити', 'Gereserveerd')}</span>
                  <strong className='vf-kpi-waarde'>{formatGiBEnGB(q.gereserveerdBytes).volledig}</strong>
                  <p className='vf-kpi-sub'>{`${q.gereserveerdBytes} B`}</p>
                </article>
                <article className='kaart-zacht vf-kpi'>
                  <span className='vf-kpi-etiket'>{tr('Фактично спожито', 'Werkelijk verbruikt')}</span>
                  <strong className='vf-kpi-waarde'>{formatGiBEnGB(q.verbruiktBytes).volledig}</strong>
                  <p className='vf-kpi-sub'>
                    {tr('Остання звірка:', 'Laatste afstemming:')} {formatUtcTijd(overzicht?.laatstAfgestemdOp, lang)}
                  </p>
                </article>
              </div>

              <div className='tabel-rol' data-connect-drie-lagen='1'>
                <table className='vf-tabel'>
                  <thead>
                    <tr>
                      <th>{tr('Рівень обліку за період UTC', 'Meetlaag binnen UTC-periode')}</th>
                      <th>{tr('Двійкові GiB (2³⁰ B)', 'Binaire GiB (2³⁰ B)')}</th>
                      <th>{tr('Десяткові GB (10⁹ B)', 'Decimale GB (10⁹ B)')}</th>
                      <th>{tr('Пояснення звірки', 'Toelichting bij afstemming')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>{tr('1. Лічильник клієнта', '1. Cliëntteller')}</strong></td>
                      <td>{formatGiBEnGB(q.klantBytes).gib}</td>
                      <td>{formatGiBEnGB(q.klantBytes).gb}</td>
                      <td>{tr('Корисні дані застосунку учасника родини (вхідні + вихідні).', 'Nuttige gegevens van de toepassing van het gezinslid (inkomend + uitgaand).')}</td>
                    </tr>
                    <tr>
                      <td><strong>{tr('2. Лічильник вузла (WAN RX + TX)', '2. Knooppuntteller (WAN RX + TX)')}</strong></td>
                      <td>{formatGiBEnGB(q.wanBytes).gib}</td>
                      <td>{formatGiBEnGB(q.wanBytes).gb}</td>
                      <td>{tr('Повний двосторонній потік мережевого інтерфейсу вузла з накладними витратами TLS/TCP для захисту ліміту господаря.', 'Volledige tweezijdige stroom op het netwerkvlak van het knooppunt inclusief TLS/TCP-overhead ter bescherming van de thuislijn.')}</td>
                    </tr>
                    <tr>
                      <td><strong>{tr('3. Орієнтир рахунку провайдера (ISP)', '3. Richtwaarde providerfactuur (ISP)')}</strong></td>
                      <td>{formatGiBEnGB(q.ispBytes).gib}</td>
                      <td>{formatGiBEnGB(q.ispBytes).gb}</td>
                      <td>{tr('Оцінка внеску вузла окремо від побутового трафіку оселі. Не є рахунком оператора й не гарантує доходу, анонімності чи 100 % доступності.', 'Schatting van de knooppuntbijdrage los van het eigen huisverkeer. Geen factuur en geen garantie op inkomsten, anonimiteit of 100 % beschikbaarheid.')}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {isEigenaar ? (
          <section className='kaart vf-sectie'>
            <div className='vf-sectie-kop'>
              <h2>
                <ShieldCheck aria-hidden='true' />
                {tr('Налаштувати ліміт пулу (власник родини)', 'Poollimiet instellen (gezinseigenaar)')}
              </h2>
            </div>
            <form
              className='vf-formulier'
              onSubmit={(e) => {
                e.preventDefault();
                void stelQuotaLimietIn();
              }}
            >
              <div className='vf-formulier-rij'>
                <label className='vf-veld'>
                  <span>{`${tr('Ліміт на період', 'Limiet voor periode')} ${periodeSleutel} (GiB)`}</span>
                  <input
                    type='number'
                    min={0}
                    max={1000000}
                    step='1'
                    value={nieuwLimietGiB}
                    onChange={(e) => setNieuwLimietGiB(e.target.value)}
                    data-connect-quota-limiet-invoer='1'
                  />
                </label>
                <button
                  type='submit'
                  className='knop knop-primair'
                  disabled={Boolean(bezigActie)}
                  data-connect-quota-instellen='1'
                >
                  <Check aria-hidden='true' />
                  <span>{tr('Зберегти ліміт періоду', 'Periodelimiet opslaan')}</span>
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {overzicht && overzicht.leases.length > 0 ? (
          <section className='kaart vf-sectie' data-connect-knooppunt-leases='1'>
            <div className='vf-sectie-kop'>
              <h2>
                <Clock3 aria-hidden='true' />
                {tr('Строкові локальні частки вузлів під час розриву зв’язку', 'Tijdelijke lokale knooppuntaandelen bij verbindingsbreuk')}
              </h2>
            </div>
            <ul className='vf-lijst'>
              {overzicht.leases.map((ls) => (
                <li key={ls.id} className='vf-rij-kaart' data-connect-lease-status={ls.status}>
                  <div className='vf-rij-kop'>
                    <strong>{`${ls.knooppuntId} · ${ls.leaseSleutel}`}</strong>
                    <span className={ls.status === 'bevroren' ? 'pil pil-warn' : ls.status === 'afgestemd' ? 'pil pil-ok' : 'pil pil-info'}>
                      {ls.status === 'bevroren'
                        ? tr('Заморожено до звірки', 'Bevroren tot afstemming')
                        : ls.status === 'afgestemd'
                          ? tr('Звірено', 'Afgestemd')
                          : tr('Активна частка', 'Actief aandeel')}
                    </span>
                  </div>
                  <p className='vf-meta'>
                    <span>{`${tr('Виділено:', 'Toegekend:')} ${formatGiBEnGB(ls.leaseBytes).volledig}`}</span>
                    <span>{`${tr('Використано:', 'Verbruikt:')} ${formatGiBEnGB(ls.verbruiktBytes).volledig}`}</span>
                    {ls.verlooptOp ? <span>{`${tr('Діє до:', 'Geldig tot:')} ${formatUtcTijd(ls.verlooptOp, lang)}`}</span> : null}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section
          className='kaart vf-sectie'
          data-connect-regio-voordeel='1'
          data-connect-regio-status={overzicht?.regioVoordeel.status || 'geen_gegevens'}
        >
          <div className='vf-sectie-kop'>
            <h2>
              <Activity aria-hidden='true' />
              {tr('Регіональна користь (знеособлено, не менше 5 вузлів на групу)', 'Regionaal voordeel (geanonimiseerd, minimaal 5 knooppunten per groep)')}
            </h2>
          </div>
          {!overzicht || overzicht.regioVoordeel.status === 'geen_gegevens' || overzicht.regioVoordeel.groepen.length === 0 ? (
            <p className='vf-uitleg' data-connect-regio-geen-gegevens='1'>
              <strong>{tr('Немає даних', 'Geen gegevens')}</strong>
              {' — '}
              {tr(
                'за вибраний період немає звірених регіональних інтервалів. Регіони з менш ніж 5 вузлами ніколи не розкриваються окремо.',
                'voor de gekozen periode zijn er geen afgestemde regionale intervallen. Regio’s met minder dan 5 knooppunten worden nooit afzonderlijk getoond.',
              )}
            </p>
          ) : (
            <ul className='vf-lijst'>
              {overzicht.regioVoordeel.groepen.map((groep) => (
                <li key={groep.regioCode} className='vf-rij-kaart' data-connect-regio-code={groep.regioCode}>
                  <div className='vf-rij-kop'>
                    <strong>
                      {groep.samengevoegd || groep.regioCode === 'SAMENGEVOEGD_REGIO'
                        ? tr('Об’єднаний регіон (< 5 вузлів)', 'Samengevoegde regio (< 5 knooppunten)')
                        : groep.regioCode}
                    </strong>
                    <span className='pil pil-stil'>{`${tr('Вузлів:', 'Knooppunten:')} ${groep.knooppuntenAantal}`}</span>
                  </div>
                  <p className='vf-meta'>
                    <span>{`${tr('Клієнтський обсяг:', 'Cliëntverkeer:')} ${formatGiBEnGB(groep.klantBytes).volledig}`}</span>
                    <span>{`${tr('WAN RX+TX:', 'WAN RX+TX:')} ${formatGiBEnGB(groep.wanBytes).volledig}`}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  };

  const renderKnooppuntTab = () => {
    if (isSponsor) return renderSponsorGrens();
    if (!kanKnooppuntBedienen) {
      return (
        <section className='kaart vf-sectie' data-connect-knooppunt='1' data-connect-knooppunt-beperkt='familie'>
          <div className='vf-sectie-kop'>
            <h2>
              <Router aria-hidden='true' />
              {tr('Стан домашнього вузла', 'Status van het thuisknooppunt')}
            </h2>
            <span className={overzicht?.knooppuntVerbonden ? 'pil pil-ok' : 'pil pil-stil'}>{knooppuntLabel}</span>
          </div>
          <p className='vf-uitleg'>
            {tr(
              'Технічні параметри вузла, локальна пауза домашньої лінії та реєстр фізичного обладнання Edge Box доступні лише власнику родини або призначеному господарю оселі.',
              'Technische knooppuntgegevens, lokale pauze van de thuislijn en het register van fysieke Edge Box-actieven zijn uitsluitend zichtbaar voor de gezinseigenaar of de aangewezen gastheer.',
            )}
          </p>
          <div className='knoppen'>
            <button type='button' className='knop knop-primair' onClick={() => wisselTab('devices')}>
              <Smartphone aria-hidden='true' />
              <span>{tr('До моїх пристроїв', 'Naar mijn apparaten')}</span>
            </button>
            <button type='button' className='knop knop-secundair' onClick={() => wisselTab('overview')}>
              <ArrowLeft aria-hidden='true' />
              <span>{tr('До огляду Connect', 'Naar Connect-overzicht')}</span>
            </button>
          </div>
        </section>
      );
    }
    return (
      <div className='vf-sectie' data-connect-knooppunt='1'>
        <section className='kaart vf-sectie'>
          <div className='vf-sectie-kop'>
            <h2>
              <Router aria-hidden='true' />
              {tr('Стан домашнього вузла та пріоритет оселі', 'Status van thuisknooppunt en voorrang voor woning')}
            </h2>
            <a
              className='knop knop-secundair is-klein'
              href={canonicalNavigationUrl('huis', 'overview', lang)}
              data-connect-naar-huis='1'
            >
              <Home aria-hidden='true' />
              <span>{tr('Відкрити домашній вузол у Дім (huis.)', 'Thuisknooppunt openen in Huis (huis.)')}</span>
            </a>
          </div>
          <p className='vf-uitleg'>
            {!overzicht?.knooppuntVerbonden
              ? tr(
                  'Вузол не підключено. Локальна кнопка паузи нижче залишається повністю працездатною: подія записується у локальну чергу оглядача й синхронізується з одним незмінним ідентифікатором після відновлення зв’язку.',
                  'Knooppunt niet verbonden. De lokale pauzeknop hieronder blijft volledig bruikbaar: de gebeurtenis wordt in de lokale wachtrij bewaard en na herstel van de verbinding met dezelfde bron-id gesynchroniseerd.',
                )
              : tr(
                  'Домашній канал зв’язку має безумовний пріоритет: господар може будь-коли поставити вузол на паузу без втрати власного доступу до кабінету.',
                  'Het thuisnetwerk heeft onvoorwaardelijke voorrang: de gastheer kan het knooppunt op elk moment pauzeren zonder zijn eigen toegang tot het overzicht te verliezen.',
                )}
          </p>

          {lokaleWachtrij.length > 0 ? (
            <div className='melding melding-warn' role='status' data-connect-lokale-wachtrij={String(lokaleWachtrij.length)}>
              <Clock3 aria-hidden='true' />
              <div>
                <strong>
                  {tr(
                    `Очікує синхронізації локальних пауз: ${lokaleWachtrij.length}`,
                    `Lokale pauzes in wachtrij voor synchronisatie: ${lokaleWachtrij.length}`,
                  )}
                </strong>
                <div>
                  {`${lokaleWachtrij[lokaleWachtrij.length - 1].gepauzeerdOpUtc} — ${lokaleWachtrij[lokaleWachtrij.length - 1].reden}`}
                </div>
              </div>
            </div>
          ) : null}

          <form
            className='vf-formulier'
            onSubmit={(e) => {
              e.preventDefault();
              void pauzeerKnooppuntLokaal();
            }}
          >
            <div className='vf-formulier-rij'>
              <label className='vf-veld'>
                <span>{tr('Ідентифікатор вузла', 'Knooppunt-id')}</span>
                <input
                  value={pauzeKnooppuntId}
                  maxLength={80}
                  onChange={(e) => setPauzeKnooppuntId(e.target.value)}
                  data-connect-pauze-knooppunt-id='1'
                />
              </label>
              <label className='vf-veld'>
                <span>{tr('Причина локальної паузи', 'Reden voor lokale pauze')}</span>
                <input
                  value={pauzeReden}
                  maxLength={300}
                  placeholder={tr('Наприклад: Відеодзвінок або навчання вдома', 'Bijvoorbeeld: Videogesprek of thuiswerk')}
                  onChange={(e) => setPauzeReden(e.target.value)}
                  data-connect-pauze-reden='1'
                />
              </label>
            </div>
            <label className='vf-toestemming-item'>
              <input
                type='checkbox'
                checked={pauzeThuisVoorrang}
                onChange={(e) => setPauzeThuisVoorrang(e.target.checked)}
                data-connect-pauze-voorrang='1'
              />
              <span className='vf-toestemming-tekst'>
                <strong>{tr('Увімкнути безумовний пріоритет домашньої лінії', 'Onvoorwaardelijke voorrang voor de thuislijn activeren')}</strong>
                <small>{tr('Негайно звільняє висхідний канал оселі.', 'Maakt direct de volledige bandbreedte van het huishouden vrij.')}</small>
              </span>
            </label>
            <div className='knoppen'>
              <button
                type='submit'
                className='knop knop-primair'
                disabled={Boolean(bezigActie)}
                data-connect-knooppunt-pauze='1'
              >
                <PauseCircle aria-hidden='true' />
                <span>{tr('Поставити вузол на локальну паузу', 'Knooppunt lokaal pauzeren')}</span>
              </button>
              {overzicht?.knooppuntGepauzeerd && lokaleWachtrij.length === 0 ? (
                <button
                  type='button'
                  className='knop knop-secundair'
                  disabled={Boolean(bezigActie)}
                  onClick={() => void hervatKnooppunt()}
                  data-connect-knooppunt-hervat='1'
                >
                  <Wifi aria-hidden='true' />
                  <span>{tr('Відновити роботу вузла', 'Knooppunt hervatten')}</span>
                </button>
              ) : null}
              {lokaleWachtrij.length > 0 ? (
                <button
                  type='button'
                  className='knop knop-secundair'
                  disabled={Boolean(bezigActie)}
                  onClick={() => void laadOverzicht(false)}
                  data-connect-wachtrij-spoelen='1'
                >
                  <RefreshCw aria-hidden='true' />
                  <span>{tr('Синхронізувати чергу зараз', 'Wachtrij nu synchroniseren')}</span>
                </button>
              ) : null}
            </div>
          </form>
        </section>

        <section className='kaart vf-sectie' data-connect-actieven='1'>
          <div className='vf-sectie-kop'>
            <h2>
              <ShieldAlert aria-hidden='true' />
              {tr('Реєстр фізичних активів Edge Box (власник ≠ господар місця)', 'Register van fysieke Edge Box-actieven (eigenaar ≠ gastheer)')}
            </h2>
          </div>
          <p className='vf-uitleg'>
            {tr(
              'Право власності на обладнання відокремлене від ролі господаря приміщення, платника лінії та оператора зміни: господар може повідомити про втрату чи пошкодження активу, але не може відчужити чуже обладнання.',
              'Het eigendom van de apparatuur staat los van de gastheer van de locatie, de betaler en de operator: een gastheer kan verlies melden, maar kan andermans actief niet overdragen of verwijderen.',
            )}
          </p>

          {isEigenaar ? (
            <form
              className='vf-formulier'
              onSubmit={(e) => {
                e.preventDefault();
                void bewaarActief();
              }}
            >
              <div className='vf-formulier-rij'>
                <label className='vf-veld'>
                  <span>{tr('Назва обладнання', 'Naam van het actief')}</span>
                  <input
                    value={actiefNaam}
                    maxLength={160}
                    placeholder='Edge Box Gent-01'
                    onChange={(e) => setActiefNaam(e.target.value)}
                    data-connect-actief-naam='1'
                  />
                </label>
                <label className='vf-veld'>
                  <span>{tr('Серійний код', 'Serienummer')}</span>
                  <input
                    value={actiefSerieCode}
                    maxLength={80}
                    placeholder='EB-2026-001'
                    onChange={(e) => setActiefSerieCode(e.target.value)}
                    data-connect-actief-serie='1'
                  />
                </label>
                <label className='vf-veld'>
                  <span>{tr('ID господаря місця (необов’язково)', 'Gebruikers-id gastheer (optioneel)')}</span>
                  <input
                    value={actiefGastheerId}
                    maxLength={120}
                    placeholder='u-00000003'
                    onChange={(e) => setActiefGastheerId(e.target.value)}
                    data-connect-actief-gastheer='1'
                  />
                </label>
                <button
                  type='submit'
                  className='knop knop-secundair'
                  disabled={!actiefNaam.trim() || !actiefSerieCode.trim() || Boolean(bezigActie)}
                  data-connect-actief-bewaren='1'
                >
                  <span>{tr('Зареєструвати Edge Box', 'Edge Box registreren')}</span>
                </button>
              </div>
            </form>
          ) : null}

          {!overzicht || overzicht.actieven.length === 0 ? (
            <LegeStaatKaart
              icoon={<Router />}
              titel={tr('Зареєстрованих фізичних активів немає', 'Geen geregistreerde fysieke actieven')}
              uitleg={tr(
                'Коли власник додасть домашній вузол Edge Box, тут відображатимуться його стан, відповідальний господар і журнал цілісності.',
                'Zodra de eigenaar een Edge Box-knooppunt registreert, verschijnen hier de status, de gastheer en de integriteitsregistratie.',
              )}
            />
          ) : (
            <ul className='vf-lijst'>
              {overzicht.actieven.map((ac) => (
                <li key={ac.id} className='vf-rij-kaart' data-connect-actief={ac.id} data-connect-actief-status={ac.status}>
                  <div className='vf-rij-kop'>
                    <div className='vf-rij-titel'>
                      <strong>{ac.naam}</strong>
                      <span className='pil pil-stil'>{ac.serieCode}</span>
                    </div>
                    <span className={ac.status === 'verloren' ? 'pil pil-fout' : ac.status === 'actief' ? 'pil pil-ok' : 'pil pil-warn'}>
                      {ac.status === 'verloren'
                        ? tr('Втрачено', 'Verloren')
                        : ac.status === 'gepauzeerd'
                          ? tr('На паузі', 'Gepauzeerd')
                          : ac.status === 'ingetrokken'
                            ? tr('Відкликано', 'Ingetrokken')
                            : tr('Активний', 'Actief')}
                    </span>
                  </div>
                  <p className='vf-meta'>
                    <span>{`${tr('Власник:', 'Eigenaar:')} ${ac.eigenaarUserId}`}</span>
                    {ac.gastheerUserId ? <span>{`${tr('Господар місця:', 'Gastheer:')} ${ac.gastheerUserId}`}</span> : null}
                    {ac.verliesReden ? <span>{`${tr('Причина втрати:', 'Verliesreden:')} ${ac.verliesReden}`}</span> : null}
                  </p>
                  {ac.status !== 'verloren' && (rol === 'eigenaar' || rol === 'gastheer') ? (
                    verliesDoelId === ac.id ? (
                      <div className='vf-formulier-rij'>
                        <label className='vf-veld'>
                          <span>{tr('Обставини втрати або пошкодження активу', 'Toelichting bij verlies of schade')}</span>
                          <input
                            value={verliesReden}
                            maxLength={400}
                            onChange={(e) => setVerliesReden(e.target.value)}
                            data-connect-verlies-reden={ac.id}
                          />
                        </label>
                        <button
                          type='button'
                          className='knop knop-gevaar is-klein'
                          disabled={!verliesReden.trim() || Boolean(bezigActie)}
                          onClick={() => void meldActiefVerlies(ac.id)}
                          data-connect-actief-verlies={ac.id}
                        >
                          <span>{tr('Зафіксувати втрату активу', 'Verlies van actief bevestigen')}</span>
                        </button>
                        <button
                          type='button'
                          className='knop knop-stil is-klein'
                          onClick={() => {
                            setVerliesDoelId('');
                            setVerliesReden('');
                          }}
                        >
                          <span>{tr('Скасувати', 'Annuleren')}</span>
                        </button>
                      </div>
                    ) : (
                      <div className='knoppen'>
                        <button
                          type='button'
                          className='knop knop-gevaar is-klein'
                          onClick={() => setVerliesDoelId(ac.id)}
                          data-connect-actief-verlies-open={ac.id}
                        >
                          <span>{tr('Повідомити про втрату активу', 'Verlies van actief melden')}</span>
                        </button>
                      </div>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  };

  const renderGeschiedenisTab = () => (
    <div className='vf-sectie' data-connect-geschiedenis='1'>
      <section className='kaart vf-sectie' data-connect-poorten='1'>
        <div className='vf-sectie-kop'>
          <h2>
            <ShieldCheck aria-hidden='true' />
            {tr('Ворота готовності пілоту та відповідальні за ризики', 'Gereedheidspoorten van de piloot en risicoverantwoordelijken')}
          </h2>
          <span
            className={overzicht?.voorwaarden.besluit === 'stop' ? 'pil pil-fout' : 'pil pil-ok'}
            data-connect-poort-besluit={overzicht?.voorwaarden.besluit || 'ok'}
          >
            {overzicht?.voorwaarden.besluit === 'stop' ? tr('Статус: стоп', 'Status: stop') : tr('Статус: готово', 'Status: gereed')}
          </span>
        </div>
        {overzicht?.voorwaarden.besluit === 'stop' ? (
          <p className='melding melding-fout' role='status'>
            <AlertTriangle aria-hidden='true' />
            <span>
              {tr('Запуск функції зупинено воротами готовності.', 'Activering is tegengehouden door een gereedheidspoort.')}
              {overzicht.voorwaarden.verantwoordelijke
                ? ` ${tr('Відповідальний:', 'Verantwoordelijke:')} ${overzicht.voorwaarden.verantwoordelijke}.`
                : ` ${tr('Відповідального за ризик ще не призначено.', 'Er is nog geen risicoverantwoordelijke aangewezen.')}`}
              {overzicht.voorwaarden.vereisteTest ? ` ${tr('Потрібне випробування:', 'Vereiste proef:')} ${overzicht.voorwaarden.vereisteTest}.` : ''}
            </span>
          </p>
        ) : (
          <p className='vf-uitleg'>
            {tr(
              'Відкритих критичних випробувань відновлення або непризначених ризиків зі статусом «стоп» немає.',
              'Er zijn geen open kritieke herstelproeven of onbeheerde risico’s met de status «stop».',
            )}
          </p>
        )}

        {overzicht && overzicht.poorten.length > 0 ? (
          <ul className='vf-lijst'>
            {overzicht.poorten.map((pt) => (
              <li key={pt.id} className='vf-rij-kaart' data-connect-poort-code={pt.code}>
                <div className='vf-rij-kop'>
                  <div className='vf-rij-titel'>
                    <strong>{pt.titel}</strong>
                    <span className='pil pil-stil'>{pt.code}</span>
                  </div>
                  <span className={pt.status === 'open' ? 'pil pil-fout' : 'pil pil-ok'}>
                    {pt.status === 'open' ? tr('стоп / відкрито', 'stop / open') : pt.status}
                  </span>
                </div>
                <p className='vf-meta'>
                  <span>{`${tr('Відповідальний:', 'Verantwoordelijke:')} ${pt.verantwoordelijke || tr('не призначено', 'niet toegewezen')}`}</span>
                  {pt.limietTekst ? <span>{pt.limietTekst}</span> : null}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className='kaart vf-sectie' data-connect-geschiedenis-pauzes='1'>
        <div className='vf-sectie-kop'>
          <h2>
            <Clock3 aria-hidden='true' />
            {tr('Хронологія пауз домашнього вузла (точний час UTC і причина)', 'Chronologie van knooppuntpauzes (exacte UTC-tijd en reden)')}
          </h2>
        </div>
        {lokaleWachtrij.length === 0 && (!overzicht || overzicht.pauzes.length === 0) ? (
          <LegeStaatKaart
            icoon={<PauseCircle />}
            titel={tr('Подій паузи вузла ще не було', 'Nog geen knooppuntpauzes geregistreerd')}
            uitleg={tr(
              'Кожна локальна пауза (зокрема створена під час відсутності зв’язку з центральним API) з’являється тут рівно одним записом із часом UTC і причиною.',
              'Elke lokale pauze (ook wanneer aangemaakt tijdens een onderbreking van de centrale API) verschijnt hier als precies één registratie met UTC-tijdstip en reden.',
            )}
          />
        ) : (
          <ul className='vf-lijst'>
            {lokaleWachtrij.map((item) => (
              <li key={item.bronGebeurtenisId} className='vf-rij-kaart' data-connect-pauze-wachtrij-item={item.bronGebeurtenisId}>
                <div className='vf-rij-kop'>
                  <strong>{item.reden}</strong>
                  <span className='pil pil-warn'>{tr('Локальна черга (очікує API)', 'Lokale wachtrij (wacht op API)')}</span>
                </div>
                <p className='vf-meta'>
                  <span>{formatUtcTijd(item.gepauzeerdOpUtc, lang)}</span>
                  <span>{`${tr('Вузол:', 'Knooppunt:')} ${item.knooppuntId}`}</span>
                  <span>{`ID: ${item.bronGebeurtenisId}`}</span>
                </p>
              </li>
            ))}
            {(overzicht?.pauzes || []).map((p) => (
              <li key={p.id || p.bronGebeurtenisId} className='vf-rij-kaart' data-connect-pauze-item={p.bronGebeurtenisId}>
                <div className='vf-rij-kop'>
                  <strong>{p.reden}</strong>
                  <span className='pil pil-info'>
                    {p.thuisVoorrangActief ? tr('Пріоритет оселі', 'Voorrang woning') : tr('Пауза вузла', 'Knooppuntpauze')}
                  </span>
                </div>
                <p className='vf-meta'>
                  <span>{formatUtcTijd(p.gepauzeerdOpUtc, lang)}</span>
                  {kanKnooppuntBedienen && p.knooppuntId ? <span>{`${tr('Вузол:', 'Knooppunt:')} ${p.knooppuntId}`}</span> : null}
                  {kanKnooppuntBedienen && p.bronGebeurtenisId ? <span>{`ID: ${p.bronGebeurtenisId}`}</span> : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className='kaart vf-sectie' data-connect-geschiedenis-incidenten='1'>
        <div className='vf-sectie-kop'>
          <h2>
            <AlertTriangle aria-hidden='true' />
            {tr('Інциденти активів та окремі простої служб', 'Actievenincidenten en afzonderlijke dienststoringen')}
          </h2>
        </div>
        {!overzicht || overzicht.incidenten.length === 0 ? (
          <p className='vf-uitleg'>
            {tr(
              'Зафіксованих інцидентів немає. У разі втрати фізичного вузла система обліковує 1 втрату активу окремо від інтервалів простою залежних служб без подвійного списання.',
              'Geen geregistreerde incidenten. Bij verlies van een fysiek knooppunt telt het systeem 1 actiefverlies los van de storingsintervallen van afhankelijke diensten, zonder dubbeltelling.',
            )}
          </p>
        ) : (
          <ul className='vf-lijst'>
            {overzicht.incidenten.map((inc) => (
              <li key={inc.id} className='vf-rij-kaart' data-connect-incident={inc.id}>
                <div className='vf-rij-kop'>
                  <strong>{inc.titel}</strong>
                  <span className={inc.actiefVerlies ? 'pil pil-fout' : 'pil pil-warn'}>
                    {inc.actiefVerlies ? tr('Втрата активу: 1', 'Actiefverlies: 1') : tr('Подія служби', 'Dienstgebeurtenis')}
                  </span>
                </div>
                <p className='vf-meta'>
                  <span>{`${tr('Окремих простоїв служб:', 'Afzonderlijke dienststoringen:')} ${inc.dienstStoringen.length}`}</span>
                  {inc.aangemaaktOp ? <span>{formatUtcTijd(inc.aangemaaktOp, lang)}</span> : null}
                </p>
                {inc.dienstStoringen.length > 0 ? (
                  <ul className='vf-lijst'>
                    {inc.dienstStoringen.map((st, idx) => (
                      <li key={`${inc.id}-st-${idx}`} className='vf-meta'>
                        <span><strong>{st.dienst}</strong></span>
                        {st.startUtc ? <span>{`${formatUtcTijd(st.startUtc, lang)} → ${st.eindUtc ? formatUtcTijd(st.eindUtc, lang) : '…'}`}</span> : null}
                        {st.omschrijving ? <span>{st.omschrijving}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <section className='vf-pagina' data-connect-familie-pagina='1' data-connect-actieve-tab={huidigeTab} data-connect-rol={rol}>
      <SectieKop
        id='vf-kop'
        dienst='verbindingen'
        lang={lang}
        titelVoor='Connect'
        titelCursief={tr('для родини', 'voor het gezin')}
        statistieken={kopStatistieken}
        primair={
          isSponsor
            ? { label: tr('Спільна квота', 'Gedeeld quotum'), onClick: () => wisselTab('quota') }
            : huidigeTab === 'devices'
              ? { label: tr('Спільна квота', 'Gedeeld quotum'), onClick: () => wisselTab('quota') }
              : { label: tr('Пристрої родини', 'Gezinsapparaten'), onClick: () => wisselTab('devices') }
        }
        secundair={{
          label: tr('Назад до огляду Hub', 'Terug naar Hub-overzicht'),
          icoon: <ArrowLeft size={15} aria-hidden='true' />,
          onClick: gaNaarHub,
        }}
      />

      <div className='vf-werkbalk' data-connect-werkbalk='1'>
        <div className='vf-werkbalk-links'>
          <span className='pil pil-info' data-connect-rol-pil={rol}>
            {ROL_NAAM[rol][lang === 'uk' ? 0 : 1]}
          </span>
          <span className='pil pil-ok' data-connect-vergoeding-pil='0'>
            {tr('Комісія платформи: 0 %', 'Platformvergoeding: 0 %')}
          </span>
          <span className={overzicht?.knooppuntGepauzeerd || lokaleWachtrij.length > 0 ? 'pil pil-warn' : overzicht?.knooppuntVerbonden ? 'pil pil-ok' : 'pil pil-stil'}>
            {knooppuntLabel}
          </span>
        </div>

        <div className='vf-werkbalk-rechts'>
          <label className='vf-periode-veld'>
            <span>{tr('Період UTC:', 'UTC-periode:')}</span>
            <select
              value={periodeSleutel}
              onChange={(e) => kiesPeriode(e.target.value)}
              aria-label={tr('Період обліку квоти', 'Quotumperiode')}
              data-connect-periode-kiezer='1'
            >
              {periodeKeuzes.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <IcoonActieKnop
            icoon={<RefreshCw size={15} aria-hidden='true' />}
            label={tr('Оновити дані Connect', 'Connect-gegevens verversen')}
            onClick={() => void laadOverzicht(false)}
          />
        </div>
      </div>

      <nav className='vf-tabbalk' aria-label={tr('Розділи служби Connect', 'Onderdelen van Connect')}>
        {zichtbareTabs.map((item) => {
          const Icoon = item.icoon;
          const actief = item.id === huidigeTab;
          return (
            <button
              key={item.id}
              type='button'
              className={`vf-tab${actief ? ' is-actief' : ''}`}
              aria-current={actief ? 'page' : undefined}
              onClick={() => wisselTab(item.id)}
              data-connect-tab={item.id}
            >
              <Icoon aria-hidden='true' />
              <span>{item.label[lang === 'uk' ? 0 : 1]}</span>
            </button>
          );
        })}
      </nav>

      <section className='vf-drie-vragen' data-connect-drie-vragen={huidigeTab} aria-label={tr('Орієнтир сторінки', 'Pagina-oriëntatie')}>
        <div className='vf-vraag-cel'>
          <span className='vf-vraag-etiket'>{tr('Що зараз відбувається?', 'Wat gebeurt er nu?')}</span>
          <p className='vf-vraag-tekst'>{drieVragen.nu}</p>
        </div>
        <div className='vf-vraag-cel'>
          <span className='vf-vraag-etiket'>{tr('Що я можу зробити?', 'Wat kan ik doen?')}</span>
          <p className='vf-vraag-tekst'>{drieVragen.doen}</p>
        </div>
        <div className='vf-vraag-cel'>
          <span className='vf-vraag-etiket'>{tr('Як повернутися?', 'Hoe keer ik terug?')}</span>
          <p className='vf-vraag-tekst'>{drieVragen.terug.tekst}</p>
          <div>
            <button type='button' className='knop knop-stil is-klein' onClick={drieVragen.terug.actie}>
              <ArrowLeft aria-hidden='true' />
              <span>{drieVragen.terug.knop}</span>
            </button>
          </div>
        </div>
      </section>

      {foutMelding ? (
        <p className='melding melding-fout' role='alert' data-connect-fout='1'>
          <AlertTriangle aria-hidden='true' />
          <span>{foutMelding}</span>
        </p>
      ) : null}

      {okMelding ? (
        <p className='melding melding-ok' role='status' data-connect-ok='1'>
          <Check aria-hidden='true' />
          <span>{okMelding}</span>
        </p>
      ) : null}

      {laden && !overzicht ? (
        <SkeletBlok lang={lang} variant='kaarten' aantal={3} hoogte={112} dataAttrs={{ 'data-connect-laden': '1' }} />
      ) : huidigeTab === 'devices' ? (
        renderApparatenTab()
      ) : huidigeTab === 'family' ? (
        renderFamilieTab()
      ) : huidigeTab === 'quota' ? (
        renderQuotaTab()
      ) : huidigeTab === 'node' ? (
        renderKnooppuntTab()
      ) : huidigeTab === 'history' ? (
        renderGeschiedenisTab()
      ) : (
        renderOverzichtTab()
      )}
    </section>
  );
}
