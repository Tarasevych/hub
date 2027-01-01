// Єдиний стартовий мета-інструмент контексту ШІ та безпечний огляд зовнішніх серверів MCP за просторами (EENHEID-001, 01.01.2027).
// Одним викликом збирає для будь-якого підключеного ШІ (Antigravity, Claude, ChatGPT, Cursor, Gemini, Codex тощо):
//   • живу версію сервера (/api/version), активний простір ('prive' | 'technisch') та зведення координації (лише в технічному просторі);
//   • дотичні записи міжчатової пам'яті (app.ai_gedeelde_context), Стріму пам'яті, наскрізних задач і дозволених джерел знань;
//   • розумно підібрані під завдання навички з перевіркою наявних інструментів (завжди включно з movnyi-zakon);
//   • розумно підібрані доступні внутрішні інструменти сайту та увімкнені зовнішні інструменти з mcp-klant без розкриття ключів.

import { error, json, rateLimit, type RouterMiddleware } from '../server/platform';
import { GEEN_RECHT, heeftApiRecht, weigerCode } from './api-recht';
import { ecosysteemLade, pgEcosysteemOpslag, type EcosysteemOpslag } from './ai-ecosysteem';
import { pgStroomOpslag, type StroomOpslag } from './geheugen-stroom';
import { pgTakenOpslag, type TakenOpslag } from './geheugen-taken';
import { pgVaardighedenOpslag, type VaardighedenOpslag } from './vaardigheden-opslag';
import { agentRuntimePoort, zoekKennisBronnen } from './agenten-systeem';
import { huidigeNamens, huidigeRuimte } from './mcp-namens';
import { aiDienstStand } from './ai-ruimte-poort';
import { leesBeheerUit } from './ai-toegang';
import { taalVanGebruiker } from './connectors-hulpmiddelen';
import { releaseInfo } from './uitgave-info';
import * as v2st from './connector-v2-opslag';
import { erfenisUit, oudeGrantsVoor } from './connector-v2-erfenis';
import * as externMcp from './mcp-klant';
import { isMcpEenheidContextAan, MCP_EENHEID_CONTEXT_VLAG, MCP_EENHEID_TOOL_NAMEN } from './mcp-eenheid-vlag';
import { isMcpVolledigEcosysteemAan, ECO_V2_NAMEN } from './connector-v2-ecosysteem';
import { isAgentSlug, type AgentSlug } from '../shared/connector-v2/agenten';
import { V2_OPTIES, v2Optie, type Kant, type V2Optie } from '../shared/connector-v2/catalogus';
import { optieToegestaanDoorDiensten } from '../shared/connector-v2/mogelijkheden-register';
import { v2PubliekeNaam } from '../shared/connector-v2/namen';
import type { AiRuimte } from '../shared/ai-ruimte';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  breidTokensUitMetSynoniemen,
  normaliseerZoekTokens,
  rangschikGeheugen,
  spoorTegenspraken,
} from '../shared/geheugen-stroom';
import {
  effectieveVaardighedenVoorAgent,
  heeftVereistHulpmiddel,
  zoekEnRankVaardigheden,
  type VaardigheidAansluiting,
  type VaardigheidRuimte,
} from '../shared/vaardigheden-ecosysteem';
import { ANTIGRAVITY_MAX_EXTERNE_NAAM, MAX_EXTERNE_NAAM, externeToolNaam } from '../shared/mcp-klant-model';
import { knipTekst, tekstVeilig } from '../shared/tekst-veilig';
import type { ToolTaal } from '../shared/hulpmiddel-teksten';

const DIENSTEN = ['ai', 'mcp', 'hub', 'admin', 'api'] as const;
const lichaam = (b: unknown): Record<string, unknown> =>
  (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});

function tokeniseerOpdracht(opdracht: string): { primair: string[]; synoniemen: string[] } {
  const primair = normaliseerZoekTokens(opdracht).slice(0, 24);
  const synoniemen = [...breidTokensUitMetSynoniemen(primair)].slice(0, 32);
  return { primair, synoniemen };
}

function berekenTekstScore(
  woorden: { readonly primair: readonly string[]; readonly synoniemen: readonly string[] },
  velden: readonly string[],
): number {
  if (!woorden.primair.length) return 1;
  const hooi = velden.join(' ').toLowerCase();
  let score = 0;
  for (const w of woorden.primair) {
    if (hooi.includes(w)) score += w.length >= 5 ? 3 : 2;
    else if (w.length >= 5 && hooi.includes(w.slice(0, 4))) score += 1;
  }
  for (const s of woorden.synoniemen) {
    if (s.length >= 3 && hooi.includes(s)) score += 1;
  }
  return score;
}

export async function losActieveRechtenVoorAgentOp(
  userId: string,
  agent: AgentSlug | null,
  ruimte: AiRuimte,
  grantId?: string | null,
): Promise<{ kanten: Kant[]; sleutels: string[] } | null> {
  if (!agent) return null;
  try {
    if (grantId) {
      const exact = await v2st.leesRechten(grantId).catch(() => null);
      if (exact && exact.userId === userId && exact.agent === agent) {
        const kanten = exact.kanten.filter((k) => k !== 'beheer' || ruimte === 'technisch');
        return {
          kanten,
          sleutels: exact.sleutels.filter((s) => kanten.some((k) => s.endsWith(`:${k}`))),
        };
      }
    }
    const eigen = await v2st.actieveKoppelingen(userId, agent);
    if (grantId) {
      const exactEigen = eigen.find((x) => x.id === grantId);
      if (exactEigen) {
        const kanten = exactEigen.kanten.filter((k) => k !== 'beheer' || ruimte === 'technisch');
        return {
          kanten,
          sleutels: exactEigen.sleutels.filter((s) => kanten.some((k) => s.endsWith(`:${k}`))),
        };
      }
    } else if (eigen.length > 0) {
      const kantenSet = new Set<Kant>();
      const sleutelsSet = new Set<string>();
      for (const kop of eigen) {
        for (const k of kop.kanten) {
          if (k !== 'beheer' || ruimte === 'technisch') kantenSet.add(k);
        }
        for (const s of kop.sleutels) {
          if ((s.endsWith(':beheer') && ruimte === 'technisch') || !s.endsWith(':beheer')) {
            sleutelsSet.add(s);
          }
        }
      }
      return { kanten: [...kantenSet], sleutels: [...sleutelsSet] };
    }
    const oud = await oudeGrantsVoor(userId, agent).catch(() => []);
    if (oud.length > 0) {
      const erf = erfenisUit(grantId ? oud.filter((g) => g.id === grantId) : oud);
      if (erf.sleutels.length > 0) {
        const kanten = erf.kanten.filter((k) => k !== 'beheer' || ruimte === 'technisch');
        return {
          kanten,
          sleutels: erf.sleutels.filter((s) => kanten.some((k) => s.endsWith(`:${k}`))),
        };
      }
    }
  } catch {
    /* безпечний резерв без падіння */
  }
  return null;
}

async function bepaalExterneLade(userId: string, ruimte: AiRuimte): Promise<AiRuimte | null> {
  if (ruimte !== 'technisch') return 'prive';
  try {
    const stand = await aiDienstStand(userId);
    return stand.aan ? stand.lade : null;
  } catch {
    return 'technisch';
  }
}

async function leesTechnischOrchKort(): Promise<Record<string, unknown> | null> {
  try {
    const orch = await import('./orch-opslag');
    const repo = orch.repoStand();
    if (!repo.aanwezig) {
      return { aanwezig: false, code: repo.code || 'ORCH_GEEN_REPO' };
    }
    const ov = await orch.overzichtA();
    const actieveTaken = (ov.taken ?? []).filter((t) => t.status === 'in_progress' || t.status === 'ter_integratie');
    return {
      aanwezig: true,
      tak: ov.repo.tak,
      hoofd: ov.repo.hoofd,
      regelsVersie: ov.regels?.regelsVersie ?? null,
      lockHash: ov.regels?.hash ?? null,
      actieveTakenAantal: actieveTaken.length,
      wachtrijAantal: ov.wachtrij?.wachtrij.length ?? 0,
      recenteTaken: actieveTaken.slice(0, 6).map((t) => ({
        id: t.id,
        agent: t.agent,
        tak: t.tak,
        status: t.status,
        basisVersie: t.basisVersie,
      })),
    };
  } catch {
    return { aanwezig: false, code: 'ORCH_ONBESCHIKBAAR' };
  }
}

export interface StartContextInvoer {
  userId: string;
  ruimte: AiRuimte;
  agent?: AgentSlug | null;
  grantId?: string | null;
  rechten?: {
    readonly kanten: readonly Kant[];
    readonly sleutels: readonly string[];
  } | null;
  opdracht?: string;
  limiet?: number;
  inclusiefInhoud?: boolean;
  taal?: ToolTaal;
  opslag?: {
    ecosysteem?: EcosysteemOpslag;
    stroom?: StroomOpslag;
    taken?: TakenOpslag;
    vaardigheden?: VaardighedenOpslag;
  };
}

export async function bouwStartContextPakket(invoer: StartContextInvoer) {
  const { userId, ruimte } = invoer;
  const opdracht = knipTekst(tekstVeilig(String(invoer.opdracht ?? '').trim()), 600);
  const woorden = tokeniseerOpdracht(opdracht);
  const limiet = Math.max(1, Math.min(15, Math.trunc(Number(invoer.limiet) || 5)));
  const inclusiefInhoud = invoer.inclusiefInhoud !== false;
  const agent: AgentSlug | null = invoer.agent && isAgentSlug(invoer.agent) ? invoer.agent : null;
  const lade: Lade = { userId, ruimte };

  const ecoOpslag = invoer.opslag?.ecosysteem ?? pgEcosysteemOpslag;
  const stroomOpslag = invoer.opslag?.stroom ?? pgStroomOpslag;
  const takenOpslag = invoer.opslag?.taken ?? pgTakenOpslag;
  const vaardOpslag = invoer.opslag?.vaardigheden ?? pgVaardighedenOpslag;

  const explicieteRechten = invoer.rechten !== undefined
    ? (invoer.rechten
      ? (() => {
        const kanten = invoer.rechten.kanten.filter((k) => k !== 'beheer' || ruimte === 'technisch');
        return {
          kanten,
          sleutels: invoer.rechten.sleutels.filter((s) => kanten.some((k) => s.endsWith(`:${k}`))),
        };
      })()
      : null)
    : undefined;

  const [
    taal,
    rechten,
    agentPoort,
    ecoV2Aan,
    eenheidAan,
    beheerUit,
    externLade,
    orchKort,
  ] = await Promise.all([
    invoer.taal ? Promise.resolve(invoer.taal) : taalVanGebruiker(userId).catch(() => 'uk' as ToolTaal),
    explicieteRechten !== undefined
      ? Promise.resolve(explicieteRechten)
      : losActieveRechtenVoorAgentOp(userId, agent, ruimte, invoer.grantId ?? huidigeNamens()?.grantId ?? null),
    agent ? agentRuntimePoort(userId, agent, ruimte).catch(() => null) : Promise.resolve(null),
    isMcpVolledigEcosysteemAan(userId).catch(() => false),
    isMcpEenheidContextAan(userId).catch(() => false),
    leesBeheerUit().catch(() => [] as string[]),
    bepaalExterneLade(userId, ruimte),
    ruimte === 'technisch' ? leesTechnischOrchKort() : Promise.resolve(null),
  ]);

  const rel = releaseInfo();
  const eersteZoekWoord = woorden.primair.find((w) => w.length >= 3) ?? '';

  // 1. Міжчатова пам'ять, Стрім пам'яті, наскрізні задачі та дозволені джерела знань у поточному просторі
  const [
    gezochteContext,
    recenteContext,
    stroomAlles,
    takenOverzicht,
    kennisResultaat,
    vaardStand,
  ] = await Promise.all([
    eersteZoekWoord
      ? ecoOpslag.contextLijst(lade, { zoek: eersteZoekWoord, limiet }).catch(() => [])
      : Promise.resolve([]),
    ecoOpslag.contextLijst(lade, { limiet }).catch(() => []),
    stroomOpslag.leesAlles(lade).catch(() => ({ sleutelStand: 'uit' as const, knopen: [], relaties: [], gebeurtenissen: [] })),
    takenOpslag.overzicht(lade, { ...(eersteZoekWoord ? { vraag: eersteZoekWoord } : {}), limiet }).catch(() => ({ taken: [], laatsteStappen: [] })),
    zoekKennisBronnen(lade, { agentSlug: agent, ...(eersteZoekWoord ? { zoek: eersteZoekWoord } : {}), limiet: Math.max(limiet, 8) }).catch(() => ({
      ruimte,
      agent,
      toegang: null,
      items: [],
      lopendeTakenSamenvatting: [],
    })),
    vaardOpslag.overzicht(lade).catch(() => ({ ingebouwd: [], eigen: [], standen: [], revisies: [] })),
  ]);

  const contextMap = new Map<string, (typeof recenteContext)[number]>();
  for (const c of [...gezochteContext, ...recenteContext]) {
    if (!contextMap.has(c.sleutel)) contextMap.set(c.sleutel, c);
  }
  const gerangschikteContext = [...contextMap.values()]
    .map((c) => ({
      item: c,
      score: berekenTekstScore(woorden, [c.sleutel, c.titel, c.inhoud, c.bronDienst, c.bronAgent]),
    }))
    .sort((a, b) => b.score - a.score || b.item.bijgewerktOp - a.item.bijgewerktOp)
    .slice(0, limiet)
    .map(({ item }) => ({
      sleutel: item.sleutel,
      titel: item.titel,
      inhoud: knipTekst(item.inhoud, 1200),
      bronDienst: item.bronDienst,
      bronAgent: item.bronAgent,
      bijgewerktOp: item.bijgewerktOp,
    }));

  const gerangschikteStroom = rangschikGeheugen(stroomAlles.knopen, stroomAlles.relaties, {
    vraag: opdracht,
    statussen: ['actief'],
    bevatVervangen: false,
  })
    .filter((r) => !r.knoop.vergrendeld)
    .slice(0, limiet)
    .map((r) => ({
      sleutel: r.knoop.sleutel,
      soort: r.knoop.soort,
      titel: r.knoop.titel,
      samenvatting: knipTekst(r.knoop.samenvatting || r.knoop.inhoud, 600),
      vastgepind: r.knoop.vastgepind,
      score: Number(r.score.toFixed(3)),
      bijgewerktOp: r.knoop.bijgewerktOp,
    }));
  const tegensprakenAantal = spoorTegenspraken(stroomAlles.knopen, stroomAlles.relaties).length;

  let takenLijst = takenOverzicht.taken;
  if (takenLijst.length === 0 && eersteZoekWoord) {
    takenLijst = (await takenOpslag.overzicht(lade, { limiet }).catch(() => ({ taken: [] }))).taken;
  }
  const doorlopendeTaken = takenLijst.slice(0, limiet).map((t) => ({
    taakSleutel: t.taakSleutel,
    titel: t.titel,
    doel: knipTekst(t.doel, 400),
    status: t.status,
    prioriteit: t.prioriteit,
    huidigeAgent: t.huidigeAgent,
    bijgewerktOp: t.bijgewerktOp,
  }));

  let kennisItems = kennisResultaat.items;
  if (kennisItems.length === 0 && eersteZoekWoord) {
    const alleKennis = await zoekKennisBronnen(lade, { agentSlug: agent, limiet }).catch(() => ({ items: [] }));
    kennisItems = alleKennis.items;
  }
  const kennisBronnen = kennisItems
    .map((b) => ({
      bron: b,
      score: berekenTekstScore(woorden, [b.sleutel, b.afdeling, b.titelUk, b.titelNl, b.samenvattingUk, b.samenvattingNl, ...b.tags]),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limiet)
    .map(({ bron }) => ({
      uri: `mr://kennis/bron/${bron.sleutel}`,
      sleutel: bron.sleutel,
      afdeling: bron.afdeling,
      titel: taal === 'nl' ? bron.titelNl : bron.titelUk,
      samenvatting: taal === 'nl' ? bron.samenvattingNl : bron.samenvattingUk,
      bronPad: bron.bronPad,
    }));

  // 2. Розумно підібрані навички (завжди включно з movnyi-zakon) + перевірка наявних інструментів
  const eigenSlugs = new Set(vaardStand.eigen.map((e) => e.id));
  const gecombineerdeVaardigheden = [
    ...vaardStand.eigen,
    ...vaardStand.ingebouwd.filter((v) => !eigenSlugs.has(v.id)),
  ];
  // Fail-closed: коли вказано конкретного агента й для нього немає активних дозволів, набір видимих інструментів порожній
  const zichtbareSleutels = rechten ? rechten.sleutels : (agent ? [] : null);
  const zichtbaarSet = zichtbareSleutels ? new Set(zichtbareSleutels) : null;

  const aanbevolen = opdracht
    ? zoekEnRankVaardigheden(opdracht, gecombineerdeVaardigheden, {
      standen: vaardStand.standen,
      ...(agent ? { agentSlug: agent } : {}),
      ruimte: ruimte as VaardigheidRuimte,
      zichtbareHulpmiddelen: zichtbareSleutels,
      maximum: limiet,
    })
    : [];

  const actieveVoorAgent = effectieveVaardighedenVoorAgent(gecombineerdeVaardigheden, vaardStand.standen, {
    ...(agent ? { agentSlug: agent } : {}),
    ruimte: ruimte as VaardigheidRuimte,
  });
  const perId = new Map(actieveVoorAgent.map((v) => [v.id, v]));

  const geselecteerdeIds: string[] = [];
  if (perId.has('movnyi-zakon')) geselecteerdeIds.push('movnyi-zakon');
  for (const a of aanbevolen) {
    if (!geselecteerdeIds.includes(a.id) && perId.has(a.id)) geselecteerdeIds.push(a.id);
  }
  if (!opdracht) {
    for (const basisId of ['project-verkennen', 'ontwikkelgeheugen-bewaken', 'mijn-ruimte']) {
      if (geselecteerdeIds.length >= limiet + 1) break;
      if (!geselecteerdeIds.includes(basisId) && perId.has(basisId)) geselecteerdeIds.push(basisId);
    }
  }

  const vaardigheden = geselecteerdeIds.slice(0, limiet + 1).map((id) => {
    const item = perId.get(id)!;
    const match = aanbevolen.find((a) => a.id === id);
    const ontbrekend = zichtbaarSet === null
      ? []
      : item.vereisteHulpmiddelen.filter((h) => !heeftVereistHulpmiddel(zichtbaarSet, h));
    const aansluiting: VaardigheidAansluiting = match
      ? match.aansluiting
      : zichtbaarSet === null
        ? 'onbekend'
        : ontbrekend.length
          ? 'hulpmiddelen_ontbreken'
          : 'hulpmiddelen_aanwezig';
    return {
      id: item.id,
      uri: item.uri,
      bron: item.bron,
      verplicht: item.id === 'movnyi-zakon',
      ...(item.versieSemver ? { versieSemver: item.versieSemver } : {}),
      ...(item.afhankelijkheden?.length ? { afhankelijkheden: item.afhankelijkheden } : {}),
      titel: item.titel[taal],
      samenvatting: item.samenvatting[taal],
      score: match?.score ?? (item.id === 'movnyi-zakon' ? 100 : 1),
      aansluiting,
      ontbrekendeHulpmiddelen: match?.ontbrekendeHulpmiddelen ?? ontbrekend,
      ...(inclusiefInhoud ? { uittreksel: knipTekst(item.inhoud[taal], 2200) } : {}),
    };
  });

  // 3. Розумно підібрані доступні внутрішні інструменти сайту ТА активовані зовнішні MCP-інструменти (mcp-klant)
  const toegestaneDiensten = agentPoort?.toegestaneDiensten ?? [];
  const beschikbareOpties: V2Optie[] = V2_OPTIES.filter((o) => {
    if (o.status !== 'actief') return false;
    if (o.kant === 'beheer' && ruimte !== 'technisch') return false;
    if (o.intern && ECO_V2_NAMEN.has(o.intern) && !ecoV2Aan) return false;
    if (o.intern && MCP_EENHEID_TOOL_NAMEN.has(o.intern) && !eenheidAan) return false;
    if (!optieToegestaanDoorDiensten(o, toegestaneDiensten)) return false;
    if (zichtbaarSet && !zichtbaarSet.has(o.key)) return false;
    return true;
  });

  const interneHulpmiddelen = beschikbareOpties
    .map((o) => ({
      optie: o,
      score: berekenTekstScore(woorden, [
        o.id,
        o.essentie,
        o.groep,
        o.sub,
        o.uk[0],
        o.uk[1],
        o.nl[0],
        o.nl[1],
      ]),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(limiet, 8))
    .map(({ optie }) => ({
      naam: agent ? v2PubliekeNaam(optie, agent) : (optie.intern ?? optie.id),
      intern: optie.intern ?? optie.id,
      sleutel: optie.key,
      titel: taal === 'nl' ? optie.nl[0] : optie.uk[0],
      groep: optie.groep,
      kant: optie.kant,
      soort: optie.soort,
      risico: optie.risico,
    }));

  const kantVoorExtern: Kant = ruimte === 'technisch' ? 'beheer' : 'gebruiker';
  const externOptie = v2Optie(`externe_mcp_overzicht:${kantVoorExtern}`);
  const magExtern =
    !beheerUit.includes('extern.mcp') &&
    (!externOptie || optieToegestaanDoorDiensten(externOptie, toegestaneDiensten)) &&
    (!zichtbaarSet ||
      zichtbaarSet.has(`externe_mcp_overzicht:${kantVoorExtern}`) ||
      (ruimte === 'technisch' && externLade === 'prive' && zichtbaarSet.has('externe_mcp_overzicht:gebruiker')));

  let externeHulpmiddelen: Array<{
    naam: string;
    bronServer: string;
    host: string;
    ruimte: AiRuimte;
    titel: string;
    alleenLezen: boolean;
    destructief: boolean;
    onbetrouwbaarData: true;
  }> = [];

  if (magExtern && externLade) {
    const rijen = await externMcp.store.actieveTools(userId, externLade).catch(() => []);
    externeHulpmiddelen = rijen
      .map(({ verbinding, tool }) => {
        let host = '';
        try {
          host = new URL(verbinding.adres).hostname;
        } catch {
          host = '';
        }
        const score = berekenTekstScore(woorden, [
          verbinding.naam,
          host,
          tool.naam,
          tool.titel,
          tool.beschrijving,
        ]);
        return { verbinding, tool, host, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(limiet, 8))
      .map(({ verbinding, tool, host }) => ({
        naam: externeToolNaam(
          verbinding.id,
          tool.naam,
          agent === 'antigravity' ? ANTIGRAVITY_MAX_EXTERNE_NAAM : MAX_EXTERNE_NAAM,
        ),
        bronServer: verbinding.naam || host,
        host,
        ruimte: verbinding.ruimte,
        titel: tool.titel || tool.naam,
        alleenLezen: tool.alleenLezen,
        destructief: tool.destructief,
        onbetrouwbaarData: true as const,
      }));
  }

  return {
    ok: true,
    opdracht,
    omgeving: {
      versie: rel.versie ?? 'ontwikkeling',
      commit: rel.commit,
      commitStatus: rel.commitStatus,
      releaseCommit: rel.releaseCommit,
      ruimte,
      agent,
      taal,
      orchestratie: ruimte === 'technisch' ? orchKort : null,
    },
    geheugen: {
      gedeeldeContext: gerangschikteContext,
      geheugenStroom: {
        sleutelStand: stroomAlles.sleutelStand,
        tegensprakenAantal,
        knopen: gerangschikteStroom,
      },
      doorlopendeTaken,
      kennisBronnen,
    },
    vaardigheden,
    hulpmiddelen: {
      totaalInternBeschikbaar: beschikbareOpties.length,
      intern: interneHulpmiddelen,
      externToegestaan: magExtern,
      extern: externeHulpmiddelen,
    },
  };
}

export async function bouwExterneMcpOverzichtVoorRuimte(invoer: { userId: string; ruimte: AiRuimte; agent?: AgentSlug | null }) {
  const externLade = await bepaalExterneLade(invoer.userId, invoer.ruimte);
  const maxExt =
    (invoer.agent ?? huidigeNamens()?.agent) === 'antigravity'
      ? ANTIGRAVITY_MAX_EXTERNE_NAAM
      : MAX_EXTERNE_NAAM;
  if (!externLade) {
    return {
      ok: true,
      ruimte: invoer.ruimte,
      verbindingen: [],
      hulpmiddelenAantal: 0,
    };
  }
  const verbindingenRijen = await externMcp.store.lijst(invoer.userId, externLade).catch(() => []);
  const actieve = verbindingenRijen.filter((v) => v.actief && v.staat === 'klaar');
  const verbindingen = [];
  let hulpmiddelenAantal = 0;
  for (const v of actieve) {
    let host = '';
    try {
      host = new URL(v.adres).hostname;
    } catch {
      host = '';
    }
    const tools = (await externMcp.store.toolsLijst(invoer.userId, v.id).catch(() => [])).filter((t) => t.aan);
    hulpmiddelenAantal += tools.length;
    verbindingen.push({
      id: v.id,
      naam: v.naam || host,
      host,
      ruimte: v.ruimte,
      vervoer: v.vervoer,
      protocolVersie: v.protocolVersie,
      hulpmiddelen: tools.map((t) => ({
        aiNaam: externeToolNaam(v.id, t.naam, maxExt),
        titel: t.titel || t.naam,
        alleenLezen: t.alleenLezen,
        destructief: t.destructief,
      })),
    });
  }
  return {
    ok: true,
    ruimte: invoer.ruimte,
    verbindingen,
    hulpmiddelenAantal,
  };
}

export async function roepMcpEenheidTool(
  userId: string,
  naam: string,
  rawArgs: Record<string, unknown> = {},
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  if (!(await isMcpEenheidContextAan(userId))) {
    return {
      content: [{
        type: 'text',
        text: 'MCP_EENHEID_CONTEXT_UIT: Можливість єдиного стартового контексту ШІ та шини зовнішніх серверів MCP наразі вимкнена прапорцем. / De mogelijkheid voor gezamenlijke AI-startcontext en doorvoer van externe MCP-servers staat uit achter een functievlag.',
      }],
      isError: true,
    };
  }
  const a = lichaam(rawArgs);
  const ruimte = huidigeRuimte();
  if (naam === 'mijn_ruimte_start_context') {
    if (a.opdracht !== undefined && (typeof a.opdracht !== 'string' || a.opdracht.length > 600)) {
      return { content: [{ type: 'text', text: 'Invalid "opdracht": max 600 characters.' }], isError: true };
    }
    if (a.limiet !== undefined && (typeof a.limiet !== 'number' || !Number.isInteger(a.limiet) || a.limiet < 1 || a.limiet > 15)) {
      return { content: [{ type: 'text', text: 'Invalid "limiet": integer 1..15.' }], isError: true };
    }
    if (a.inclusief_inhoud !== undefined && typeof a.inclusief_inhoud !== 'boolean') {
      return { content: [{ type: 'text', text: 'Invalid "inclusief_inhoud": expected boolean.' }], isError: true };
    }
    const namens = huidigeNamens();
    const ruwAgent = String(namens?.agent ?? '').trim().toLowerCase();
    const agent: AgentSlug | null = isAgentSlug(ruwAgent) ? ruwAgent : null;
    const pakket = await bouwStartContextPakket({
      userId,
      ruimte,
      agent,
      grantId: namens?.grantId ?? null,
      opdracht: typeof a.opdracht === 'string' ? a.opdracht.trim() : '',
      limiet: typeof a.limiet === 'number' ? a.limiet : undefined,
      inclusiefInhoud: typeof a.inclusief_inhoud === 'boolean' ? a.inclusief_inhoud : undefined,
    });
    return { content: [{ type: 'text', text: JSON.stringify(pakket) }] };
  }
  if (naam === 'externe_mcp_overzicht') {
    const uit = await bouwExterneMcpOverzichtVoorRuimte({ userId, ruimte });
    return { content: [{ type: 'text', text: JSON.stringify(uit) }] };
  }
  return { content: [{ type: 'text', text: `Unknown tool: ${naam}` }], isError: true };
}

type User = { id: string; status: string; email?: string; role?: string };
type AuthSuccess = { service: string; user: User };
type AuthFailure = { errorCode: string };

export interface McpEenheidRoutesDeps {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<AuthSuccess | AuthFailure>;
  vlagAan?: (userId: string) => Promise<boolean>;
  limiet?: (userId: string) => Promise<boolean>;
}

export function mcpEenheidRoutes(deps: McpEenheidRoutesDeps): Record<string, RouterMiddleware[]> {
  const vlagCheck = deps.vlagAan ?? isMcpEenheidContextAan;
  const limiet = deps.limiet ?? (async (userId: string) => (await rateLimit(`mcp-eenheid:${userId}`, 90, 60)).ok);

  const poort = async (ctx: { event: Record<string, unknown>; body: unknown }) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || !(DIENSTEN as readonly string[]).includes(auth.service) || auth.user.status !== 'approved') {
      return { fout: error(weigerCode(undefined), 403) };
    }
    if (!heeftApiRecht(auth.user as never)) return { fout: error(weigerCode(GEEN_RECHT), 403) };
    if (!(await vlagCheck(auth.user.id))) {
      return {
        fout: json(
          {
            error: 'MCP_EENHEID_CONTEXT_UIT',
            vlag: MCP_EENHEID_CONTEXT_VLAG,
            uitleg: {
              uk: 'Можливість єдиного стартового контексту ШІ та шини зовнішніх серверів MCP наразі вимкнена прапорцем.',
              nl: 'De mogelijkheid voor gezamenlijke AI-startcontext en doorvoer van externe MCP-servers staat momenteel uit achter een functievlag.',
            },
          },
          403,
        ),
      };
    }
    if (!(await limiet(auth.user.id))) return { fout: error('MCP_EENHEID_TE_VEEL_VERZOEKEN', 429) };
    const lade = await ecosysteemLade(auth.user.id, ctx.body);
    return { user: auth.user, lade };
  };

  return {
    'POST /api/owner/ai/eenheid/start-context': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const b = lichaam(ctx.body);
      const namens = huidigeNamens();
      const ruwAgent = typeof b.agent === 'string' && b.agent.trim() ? b.agent.trim().toLowerCase() : String(namens?.agent ?? '');
      const agent: AgentSlug | null = isAgentSlug(ruwAgent) ? ruwAgent : null;
      const pakket = await bouwStartContextPakket({
        userId: p.user.id,
        ruimte: p.lade.ruimte as AiRuimte,
        agent,
        opdracht: typeof b.opdracht === 'string' ? b.opdracht : '',
        limiet: typeof b.limiet === 'number' ? b.limiet : undefined,
        inclusiefInhoud: typeof b.inclusiefInhoud === 'boolean' ? b.inclusiefInhoud : undefined,
      });
      return json(pakket);
    }) as RouterMiddleware],

    'POST /api/owner/ai/eenheid/externe-mcp': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const uit = await bouwExterneMcpOverzichtVoorRuimte({
        userId: p.user.id,
        ruimte: p.lade.ruimte as AiRuimte,
      });
      return json(uit);
    }) as RouterMiddleware],
  };
}
