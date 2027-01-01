// Connector v2 — hulpmiddelnamen: <essentie>_<agent>_<subdomein>[_<dienst>]_tarasevych_com_<gebruiker|beheer>.
// Eén functie maakt de naam, één functie leest hem terug; de server vertrouwt alleen de catalogus (nooit wat de AI «bedoelt»).
// Puur.
import { V2_OPTIES, type Kant, type V2Optie } from './catalogus';
import { V2_AGENTEN, isAgentSlug, type AgentSlug } from './agenten';

export const DOMEIN_DEEL = 'tarasevych_com';
/** Grens van Claude, ChatGPT en de MCP-specificatie (SEP-986): ^[a-zA-Z0-9_-]{1,64}$ — wij gebruiken alleen a-z0-9_. */
export const MAX_NAAM = 64;
export const NAAM_RE = /^[a-z0-9_]{1,64}$/;
/**
 * Google Antigravity Desktop plafonneert ("mcp_" + ServerName + "_" + ToolName) op 64 tekens,
 * dus (ServerName + "_" + ToolName) <= 60. Met ServerName = "mijn-ruimte_mijn-ruimte" (23 + 1 = 24)
 * blijven maximaal 36 tekens over voor ToolName; we houden interne V2-namen op <= 34 tekens (24 + 34 = 58 <= 60).
 */
export const ANTIGRAVITY_MAX_NAAM = 34;
export const ANTIGRAVITY_NAAM_RE = /^[a-z0-9_]{1,34}$/;

const KORT_ESSENTIE: Readonly<Record<string, string>> = Object.freeze({
  tonen_mail_labels: 'tonen_labels',
  opstellen_antwoord: 'maken_antwoord',
  versturen_bericht: 'zenden_bericht',
  verplaatsen_afspraak: 'verplaats_afspraak',
  verwijderen_afspraak: 'wissen_afspraak',
  antwoorden_afspraak: 'antwoord_afspraak',
  creeren_bestand: 'maken_bestand',
  uploaden_bestand: 'laden_bestand',
  tonen_github_koppeling: 'tonen_gh_koppeling',
  tonen_mijn_activiteit: 'tonen_activiteit',
  lezen_workflow_logboek: 'lezen_ci_logboek',
  annuleren_update_voorstel: 'annuleren_voorstel',
  schrijven_notities: 'schrijf_notities',
  overdragen_taken: 'geef_taak_door',
  lezen_huisoverzicht: 'huis_overzicht',
  lezen_huislogboek: 'huis_logboek',
  schrijven_geheugen: 'schrijf_geheugen',
  beheren_koppelingen: 'beheer_koppeling',
});

export function toolNaam(o: Pick<V2Optie, 'essentie' | 'sub' | 'dienst' | 'kant'>, agent: AgentSlug): string {
  const staart = [agent, o.sub, ...(o.dienst ? [o.dienst] : []), DOMEIN_DEEL, o.kant].join('_');
  const lang = `${o.essentie}_${staart}`;
  return lang.length <= MAX_NAAM ? lang : `${KORT_ESSENTIE[o.essentie] ?? o.essentie}_${staart}`;
}

type KorteOptieInvoer = Pick<V2Optie, 'id' | 'essentie' | 'sub' | 'dienst' | 'kant'>;

function basisAntigravityStam(o: KorteOptieInvoer): string {
  if (o.dienst === 'icloud' && o.essentie === 'tonen_afspraken') return 'tonen_icloud_afspraken';
  if (o.id === 'machine_read_file' && o.kant === 'gebruiker') return 'lezen_pc_bestand';
  return o.essentie;
}

function begrensAntigravityKandidaat(stam: string, achtervoegsel: string, extra?: string): string {
  const schoonStam = stam.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'actie';
  const schoonExtra = extra ? extra.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : '';
  const staart = schoonExtra ? `_${schoonExtra}_${achtervoegsel}` : `_${achtervoegsel}`;
  const maxStam = Math.max(4, ANTIGRAVITY_MAX_NAAM - staart.length);
  const kort = schoonStam.length <= maxStam
    ? schoonStam
    : (KORT_ESSENTIE[schoonStam] && KORT_ESSENTIE[schoonStam].length <= maxStam
      ? KORT_ESSENTIE[schoonStam]
      : schoonStam.slice(0, maxStam).replace(/_+$/g, ''));
  return `${kort || 'actie'}${staart}`;
}

const ANTIGRAVITY_KORTE_BIJ_SLEUTEL = new Map<string, string>();
const ANTIGRAVITY_BEZETTE_KORTE_NAMEN = new Map<string, string>();
(() => {
  const voorlopig = V2_OPTIES.map((o) => {
    const sleutel = `${o.id}:${o.kant}`;
    const achtervoegsel = o.kant === 'beheer' ? 'beheer' : 'prive';
    const kandidaat = begrensAntigravityKandidaat(basisAntigravityStam(o), achtervoegsel);
    return { o, sleutel, achtervoegsel, kandidaat };
  });
  const telling = new Map<string, number>();
  for (const item of voorlopig) telling.set(item.kandidaat, (telling.get(item.kandidaat) ?? 0) + 1);

  for (const item of voorlopig) {
    let naam = item.kandidaat;
    if ((telling.get(naam) ?? 0) > 1 || ANTIGRAVITY_BEZETTE_KORTE_NAMEN.has(naam)) {
      const onderscheid = item.o.dienst || item.o.sub || item.o.id;
      naam = begrensAntigravityKandidaat(basisAntigravityStam(item.o), item.achtervoegsel, onderscheid);
    }
    let teller = 2;
    while (ANTIGRAVITY_BEZETTE_KORTE_NAMEN.has(naam)) {
      naam = begrensAntigravityKandidaat(basisAntigravityStam(item.o), item.achtervoegsel, `${item.o.dienst || item.o.sub}${teller}`);
      teller += 1;
    }
    ANTIGRAVITY_KORTE_BIJ_SLEUTEL.set(item.sleutel, naam);
    ANTIGRAVITY_BEZETTE_KORTE_NAMEN.set(naam, item.sleutel);
  }
})();

/** Compacte, botsingsvrije hulpmiddelnaam (<= 34 tekens) voor het /antigravity-eindpunt. */
export function antigravityKorteNaam(o: KorteOptieInvoer): string {
  const sleutel = `${o.id}:${o.kant}`;
  const uitCatalogus = ANTIGRAVITY_KORTE_BIJ_SLEUTEL.get(sleutel);
  if (uitCatalogus) return uitCatalogus;
  const achtervoegsel = o.kant === 'beheer' ? 'beheer' : 'prive';
  const basis = begrensAntigravityKandidaat(basisAntigravityStam(o), achtervoegsel);
  const bezetDoor = ANTIGRAVITY_BEZETTE_KORTE_NAMEN.get(basis);
  if (!bezetDoor || bezetDoor === sleutel) return basis;
  return begrensAntigravityKandidaat(basisAntigravityStam(o), achtervoegsel, o.dienst || o.sub || o.id);
}

/** De naam die tools/list voor een agent toont: compact op /antigravity, volledig op alle andere 14 agenten. */
export function v2PubliekeNaam(o: KorteOptieInvoer, agent: AgentSlug): string {
  return agent === 'antigravity' ? antigravityKorteNaam(o) : toolNaam(o, agent);
}

// Index per agent: naam → optie (alleen actieve opties krijgen een naam die werkt).
const INDEX = new Map<AgentSlug, Map<string, V2Optie>>();
function index(agent: AgentSlug): Map<string, V2Optie> {
  let m = INDEX.get(agent);
  if (!m) {
    m = new Map();
    for (const o of V2_OPTIES) if (o.status === 'actief') m.set(toolNaam(o, agent), o);
    if (agent === 'antigravity') {
      for (const o of V2_OPTIES) {
        if (o.status !== 'actief') continue;
        const kort = antigravityKorteNaam(o);
        if (!m.has(kort)) m.set(kort, o);
        if (kort.endsWith('_prive')) {
          const metGebruiker = `${kort.slice(0, -'_prive'.length)}_gebruiker`;
          if (!m.has(metGebruiker)) m.set(metGebruiker, o);
        }
      }
      const machineBeheer = V2_OPTIES.find((o) => o.status === 'actief' && o.id === 'machine_read_file' && o.kant === 'beheer');
      if (machineBeheer && !m.has('lezen_pc_bestand_beheer')) m.set('lezen_pc_bestand_beheer', machineBeheer);
    }
    INDEX.set(agent, m);
  }
  return m;
}

export type Ontleed =
  | { ok: true; optie: V2Optie }
  | { ok: false; reden: 'ONBEKEND' | 'ANDERE_AGENT' | 'ANDERE_SITE'; agent?: AgentSlug; kant?: Kant };

/**
 * Naam → optie voor DEZE agent. Een geldige naam van een andere agent wordt herkend en eerlijk geweigerd (ANDERE_AGENT), zodat
 * het journaal laat zien dat een AI de koppeling van een andere AI probeerde.
 */
export function ontleed(naam: string, agent: AgentSlug): Ontleed {
  const n = String(naam || '');
  const eigen = index(agent).get(n);
  if (eigen) return { ok: true, optie: eigen };
  const kant: Kant | undefined = n.endsWith(`_${DOMEIN_DEEL}_gebruiker`) ? 'gebruiker' : n.endsWith(`_${DOMEIN_DEEL}_beheer`) ? 'beheer' : undefined;
  if (!kant) return { ok: false, reden: n.includes('_tarasevych_') || /_[a-z]+_com_(gebruiker|beheer)$/.test(n) ? 'ANDERE_SITE' : 'ONBEKEND' };
  for (const { slug: a } of V2_AGENTEN) {
    if (a !== agent && isAgentSlug(a) && index(a).has(n)) return { ok: false, reden: 'ANDERE_AGENT', agent: a, kant };
  }
  return { ok: false, reden: 'ONBEKEND', kant };
}

/** Alle namen van één agent (actief en in ontwikkeling) — voor de UI en de tests. */
export const alleNamen = (agent: AgentSlug) => V2_OPTIES.map((o) => ({ key: o.key, naam: toolNaam(o, agent), status: o.status }));
