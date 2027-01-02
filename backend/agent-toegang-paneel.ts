// EENHEID-004 (01.01.2027): serverkant van het ene paneel «Доступ агента / Toegang van de agent». Verzamelt alle timers die de
// technische toegang van één agent kunnen beëindigen en past een door de eigenaar gekozen modus in één keer toe — via de
// bestaande kern (tech-ruimtes-kern.aiZetten / termijnOpenMaken, agenten-systeem.bewaarAgentInstellingen), zonder eigen kopie
// van de bedrijfsregels. Pure regels: shared/agent-toegang-modus.ts.
//
// Серверна частина єдиної панелі доступу агента: збирає всі таймери, що можуть вимкнути технічний доступ агента, і застосовує
// обраний власником режим одним викликом через наявну логіку. Технічного доступу без живого входу власника не існує.
import { getPool } from '../server/platform/pg';
import { auditToevoegen } from '../server/platform/audit';
import { beoordeel, type AiRegels } from '../shared/ai-delegatie';
import {
  blokkerendeTimer, leesModusKeuze, modusNaarInvoer, modusVanDelegatie, MODUS_KAARTEN,
  type HerstelActie, type ModusKeuze, type ToegangOverzicht, type ToegangTimer,
} from '../shared/agent-toegang-modus';
import { upcomingExpiries } from '../shared/ai-beleid/model';
import { v2Agent, type AgentSlug } from '../shared/connector-v2/agenten';
import * as dk from './ai-delegatie-kern';
import * as kern from './tech-ruimtes-kern';
import type * as tp from './tech-profiel';
import { meld } from './melder';
import { SERVICE_HOSTS } from './uitrol-identiteit';

const sys = () => getPool('systeem');
const ms = (v: unknown): number | null => (v === null || v === undefined ? null : Number.isFinite(new Date(v as string).getTime()) ? new Date(v as string).getTime() : null);
const MODUS_TBL = 'agent_toegang_modus_v1';
const t2 = (uk: string, nl: string) => ({ uk, nl });

// ---------------------------------------------------------------- gekozen modus (app.records, geen migratie nodig)
/** De modus die de eigenaar koos (in het paneel of bij het koppelen). Wordt toegepast bij het eerste aanzetten van technische toegang. */
export async function leesGekozenModus(userId: string, slug: AgentSlug): Promise<ModusKeuze | null> {
  const r = (await sys().query('SELECT data FROM app.records WHERE tbl = $1 AND id = $2', [MODUS_TBL, `${userId}:${slug}`]).catch(() => ({ rows: [] as any[] }))).rows[0];
  if (!r?.data || r.data.userId !== userId) return null;
  try { return leesModusKeuze(r.data.keuze); } catch { return null; }
}
export async function bewaarGekozenModus(userId: string, slug: AgentSlug, keuze: ModusKeuze, bron: 'paneel' | 'verbinden' | 'knop'): Promise<void> {
  // «Op tijd» met minuten: bewaar de duur (geldt opnieuw vanaf het aanzetten), niet een absolute tijd die intussen voorbij is.
  const data = { userId, agent: slug, keuze, bron, gekozenOp: new Date().toISOString() };
  await sys().query(`INSERT INTO app.records (tbl, id, data) VALUES ($1, $2, $3)
    ON CONFLICT (tbl, id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [MODUS_TBL, `${userId}:${slug}`, data]);
}

// ---------------------------------------------------------------- B1: welke termijn en regels bij «aanzetten» zonder expliciete keuze
export type ActiveerInstelling =
  | { soort: 'expliciet' }
  | { soort: 'behouden'; termijn: string; eindOp: number | null; regels: AiRegels }
  | { soort: 'gekozen'; keuze: ModusKeuze }
  | { soort: 'kiezen' };

/**
 * В1: de knop «Увімкнути технічне делегування» stuurde geen regels, de server vulde dan de standaard (60 min inactief) in en
 * overschreef zo de bewaarde regels van de eigenaar. Nu: expliciete termijn/regels in het verzoek → die; anders de BESTAANDE
 * rij van deze verbinding of agent (termijn, einde en regels ongewijzigd, ook als ze ingetrokken is); anders de GEKOZEN modus;
 * anders 'kiezen' (de site toont dan de keuze — geen stille standaard).
 */
export async function instellingVoorAanzetten(userId: string, slug: AgentSlug, vid: string, body: Record<string, unknown>): Promise<ActiveerInstelling> {
  if (body.termijn !== undefined || body.regels !== undefined) return { soort: 'expliciet' };
  const lijst = await dk.alle(userId);
  const agentTokens = (await sys().query(
    'SELECT id::text AS id FROM app.mcp_oauth_tokens WHERE user_id = $1 AND agent = $2 ORDER BY created_at DESC LIMIT 20',
    [userId, slug],
  ).catch(() => ({ rows: [] as any[] }))).rows.map((r) => String(r.id));
  const kandidaten = [
    lijst.find((d) => d.verbindingId === vid),
    lijst.find((d) => d.verbindingId === `agent:${slug}`),
    ...agentTokens.map((id) => lijst.find((d) => d.verbindingId === id)),
  ].filter((d): d is NonNullable<typeof d> => Boolean(d));
  const eigen = kandidaten.find((d) => d.technisch) ?? kandidaten[0] ?? null;
  const nu = Date.now();
  // Alleen een rij die ooit technisch was (ook ingetrokken) draagt een keuze van de eigenaar; een rij «alleen privé» niet.
  if (eigen && eigen.technisch && !(eigen.termijn === 'tijd' && (eigen.eindOp === null || eigen.eindOp <= nu + 15 * 60_000))) {
    return { soort: 'behouden', termijn: eigen.termijn, eindOp: eigen.termijn === 'tijd' ? eigen.eindOp : null, regels: eigen.regels };
  }
  const gekozen = await leesGekozenModus(userId, slug);
  if (gekozen && !(gekozen.modus === 'tijd' && gekozen.eindOp && gekozen.eindOp <= nu + 15 * 60_000)) return { soort: 'gekozen', keuze: gekozen };
  return { soort: 'kiezen' };
}

// ---------------------------------------------------------------- overzicht
async function laatsteVerbinding(userId: string, slug: AgentSlug): Promise<string | null> {
  const r = (await sys().query(`SELECT id::text AS id FROM app.mcp_oauth_tokens WHERE user_id = $1 AND agent = $2 AND revoked_at IS NULL AND refresh_expires_at > now()
    ORDER BY created_at DESC LIMIT 1`, [userId, slug]).catch(() => ({ rows: [] as any[] }))).rows[0];
  return r ? String(r.id) : null;
}

const iso = (m: number | null) => (m ? new Date(m).toISOString() : null);

/** Alle timers van één agent + de levende uitkomst. `sessieId` = de aanmelding van het verzoek (voor «deze sessie»). */
export async function toegangOverzicht(user: tp.Gebruiker, sessieId: string | null, slug: AgentSlug): Promise<ToegangOverzicht> {
  const userId = user.id;
  const nu = Date.now();
  const [vid, instT, instP, gekozen, voorkeur] = await Promise.all([
    laatsteVerbinding(userId, slug),
    import('./agenten-systeem').then((m) => m.leesAgentInstellingen(userId, slug, 'technisch')),
    import('./agenten-systeem').then((m) => m.leesAgentInstellingen(userId, slug, 'prive')),
    leesGekozenModus(userId, slug),
    import('./connector-v2-opslag').then((m) => m.leesVoorkeur(userId, slug)).catch(() => null),
  ]);
  const rechten = vid ? await import('./connector-v2-opslag').then((m) => m.leesRechten(vid)).catch(() => null) : null;
  const wilTechnisch = Boolean(rechten?.kanten.includes('beheer') || voorkeur?.kanten.includes('beheer'));
  await dk.veeg(userId).catch(() => 0);
  const lijst = await dk.alle(userId);
  const d = dk.voorVerbinding(lijst, vid, slug);
  const f = await dk.feiten(userId).catch(() => ({ sessies: [], aanmeldingen: [] } as dk.DelegatieFeiten));
  const u = beoordeel(d, f.sessies, f.aanmeldingen, nu);
  const stand = !d ? 'geen' : u.soort === 'toegestaan' ? (u.negeerPauze ? 'doorwerken' : 'actief') : u.soort === 'wacht' ? 'wacht' : d.ingetrokkenOp || u.soort === 'intrekken' ? 'ingetrokken' : 'geen';

  // Technische sessie: die de delegatie nu gebruikt, anders die van deze aanmelding, anders de jongste levende.
  const rijen = (await sys().query(`SELECT id::text AS id, sessie_id, modus, eind_op, begin_op, verlengd_op, actief FROM app.tech_ruimte_sessies
     WHERE user_id = $1 AND beeindigd_op IS NULL AND grens_op > now() AND (modus <> 'tijd' OR eind_op > now()) ORDER BY begin_op DESC LIMIT 20`, [userId])).rows as any[];
  const levendeIds = new Set(f.sessies.map((s) => s.id));
  const levend = rijen.filter((r) => levendeIds.has(String(r.id)));
  const sessieRij = (u.soort === 'toegestaan' ? levend.find((r) => String(r.id) === u.sessieId) : undefined)
    ?? (sessieId ? levend.find((r) => String(r.sessie_id) === sessieId) : undefined) ?? levend[0] ?? null;
  const techSessie = sessieRij ? { modus: String(sessieRij.modus), eindOp: ms(sessieRij.eind_op), sinds: ms(sessieRij.verlengd_op) ?? ms(sessieRij.begin_op) ?? nu, gepauzeerd: sessieRij.actief === 'prive', dezeSessie: !!sessieId && String(sessieRij.sessie_id) === sessieId } : null;

  const timers: ToegangTimer[] = [];
  // 1. technische sessie van de eigenaar
  timers.push({
    soort: 'tech-sessie',
    actief: !!techSessie && !techSessie.gepauzeerd,
    eindOp: techSessie?.modus === 'tijd' ? techSessie.eindOp : null,
    voorwaarde: !techSessie ? null : techSessie.modus === 'tot-technisch-einde' ? 'technisch-einde' : techSessie.modus === 'tot-site-uitloggen' ? 'afmelden' : null,
    sinds: techSessie?.sinds ?? null,
    telt: true,
    waarde: !techSessie ? t2('Не відкрито', 'Niet open')
      : techSessie.gepauzeerd ? t2('На паузі', 'Gepauzeerd')
        : techSessie.modus === 'tijd' ? t2('На час', 'Voor een tijd')
          : techSessie.modus === 'tot-technisch-einde' ? t2('До завершення технічного сеансу', 'Tot einde technische sessie')
            : t2('До виходу з облікового запису на сайті', 'Tot afmelden op de site'),
  });
  // 2. AI-delegatie: termijn én regel «inactief»
  const inactiefTot = d && d.regels.inactiefMinuten !== null ? Math.max(d.gezetOp, d.laatstGebruiktOp ?? 0) + d.regels.inactiefMinuten * 60_000 : null;
  const delegEind = d && d.termijn === 'tijd' ? d.eindOp : null;
  const delegKlok = [delegEind, inactiefTot].filter((x): x is number => x !== null);
  const delegMin = delegKlok.length ? Math.min(...delegKlok) : null;
  const huidigeModus = d && d.technisch && !d.ingetrokkenOp ? modusVanDelegatie(d) : null;
  timers.push({
    soort: 'delegatie',
    actief: u.soort === 'toegestaan',
    eindOp: delegMin,
    voorwaarde: !d ? null : d.termijn === 'tot-technisch-einde' ? 'technisch-einde' : d.termijn === 'onbepaald' ? 'eigenaar' : 'afmelden',
    sinds: d ? d.gezetOp : null,
    telt: true,
    doorInactiviteit: delegMin !== null && delegMin === inactiefTot && (delegEind === null || inactiefTot! <= delegEind),
    waarde: !d ? t2('Не надано', 'Niet gegeven')
      : d.ingetrokkenOp || stand === 'ingetrokken' ? t2('Знято', 'Ingetrokken')
        : huidigeModus ? MODUS_KAARTEN.find((k) => k.id === huidigeModus)!.naam : t2('Надано', 'Gegeven'),
  });
  // 3. aparte termijn van de agent (toegangVerlooptOp) — de technische ruimte telt bij technische aanroepen
  const agentEind = ms(instT.toegangVerlooptOp) ?? ms(instP.toegangVerlooptOp);
  const agentVerlopen = agentEind !== null && agentEind <= nu;
  timers.push({
    soort: 'agent-termijn',
    actief: !agentVerlopen && !instT.gepauzeerd && !instP.gepauzeerd,
    eindOp: agentEind !== null && !agentVerlopen ? agentEind : null,
    voorwaarde: agentEind === null ? 'geen' : null,
    sinds: null,
    telt: true,
    waarde: agentEind === null ? t2('Не встановлено', 'Niet ingesteld') : agentVerlopen ? t2('Минув', 'Verlopen') : t2('Діє до дати', 'Geldig tot datum'),
  });
  // 4. ondertekend beleid «AI-toegang»: een timer voor deze agent die eerder afloopt
  let beleidEind: number | null = null, beleidStaat = 'niet-ingesteld', beleidAan = true;
  try {
    const ab = await import('./ai-beleid');
    const s = await ab.leesStand();
    beleidStaat = s.staat;
    if (s.staat === 'geldig') {
      const agentId = ab.agentVoor(s.beleid, undefined, slug);
      if (!agentId) beleidStaat = 'agent-onbekend';
      else {
        beleidAan = s.beleid.agents[agentId]?.enabled !== false;
        const eerst = upcomingExpiries(s.beleid, nu).find((x) => x.agentId === agentId);
        beleidEind = eerst ? eerst.expiresAt : null;
      }
    }
  } catch { /* geen beleid leesbaar: de diagnose elders meldt dat */ }
  timers.push({
    soort: 'beleid',
    actief: beleidStaat !== 'ongeldig' && beleidAan,
    eindOp: beleidEind,
    voorwaarde: beleidEind === null ? 'geen' : null,
    sinds: null,
    telt: true,
    waarde: beleidStaat === 'niet-ingesteld' ? t2('Не встановлено — не обмежує', 'Niet ingesteld — beperkt niet')
      : beleidStaat === 'ongeldig' ? t2('Не пройшла перевірку підпису', 'Handtekening ongeldig')
        : beleidStaat === 'agent-onbekend' ? t2('Агента немає в політиці', 'Agent staat niet in het beleid')
          : !beleidAan ? t2('Агента вимкнено в політиці', 'Agent uitgezet in het beleid')
            : beleidEind ? t2('Є таймер у політиці', 'Timer in het beleid') : t2('Без таймера', 'Zonder timer'),
  });
  // 5. gedelegeerd updaterecht (apart, beperkt de technische toegang niet)
  const recht = (await sys().query(`SELECT onbepaald, verloopt_op, gegeven_op FROM app.uitrol_voorbereiders WHERE soort = 'agent' AND onderwerp = $1 AND account_id = $2
     AND ingetrokken_op IS NULL AND verloopt_op > now() ORDER BY verloopt_op DESC LIMIT 1`, [slug, userId]).catch(() => ({ rows: [] as any[] }))).rows[0];
  timers.push({
    soort: 'uitrol-recht',
    actief: !!recht,
    eindOp: recht && !recht.onbepaald ? ms(recht.verloopt_op) : null,
    voorwaarde: recht?.onbepaald ? 'eigenaar' : recht ? null : 'geen',
    sinds: recht ? ms(recht.gegeven_op) : null,
    telt: false,
    waarde: !recht ? t2('Не надано', 'Niet gegeven') : recht.onbepaald ? t2('Безстроково', 'Onbepaald') : t2('Діє до дати', 'Geldig tot datum'),
  });

  // Levende uitkomst: alleen «так» als de echte beslissing (zoals tools/list) technisch geeft en de agent zelf niet geblokkeerd is.
  const verbonden = !!vid;
  const gepauzeerd = instT.gepauzeerd || instP.gepauzeerd;
  let technischNu = false, code: string | null = null;
  if (verbonden && !gepauzeerd && !agentVerlopen) {
    const b = await kern.besluit(userId, { bron: 'mcp', verbindingId: vid }).catch(() => null);
    technischNu = !!b && b.toegestaan && b.ruimte === 'technisch';
    code = technischNu ? null : (b?.code ?? 'FOUT');
  } else code = !verbonden ? 'NIET_VERBONDEN' : gepauzeerd ? 'AGENT_GEPAUZEERD' : 'AGENT_TOEGANG_VERLOPEN';
  let blokkade: ToegangOverzicht['blokkade'] = null, herstel: HerstelActie = null;
  if (!technischNu) {
    if (!verbonden) { blokkade = 'verbinding'; herstel = 'verbinden'; }
    else if (gepauzeerd) { blokkade = 'agent-pauze'; herstel = 'agent-hervatten'; }
    else {
      const b = blokkerendeTimer(timers);
      blokkade = b?.soort ?? (u.soort === 'toegestaan' ? 'tech-sessie' : 'delegatie');
      herstel = blokkade === 'agent-termijn' ? 'agent-termijn-wissen'
        : blokkade === 'tech-sessie' ? (techSessie?.gepauzeerd ? 'tech-sessie-hervatten' : 'tech-sessie-starten')
          : blokkade === 'beleid' ? 'beleid-ondertekenen' : 'modus-kiezen';
    }
  }
  return {
    agent: slug, eigenaar: true, verbonden, wilTechnisch, technischNu, code, blokkade, herstel, timers,
    huidigeModus, gekozenModus: gekozen,
    delegatie: d ? { termijn: d.termijn, eindOp: d.eindOp, regels: d.regels, ingetrokkenOp: d.ingetrokkenOp, laatstGebruiktOp: d.laatstGebruiktOp, gezetOp: d.gezetOp, stand } : null,
    techSessie, nu,
  };
}

// ---------------------------------------------------------------- toepassen
export type ModusOpties = { techSessie: 'behouden' | 'tot-afmelden'; agentTermijn: 'behouden' | 'wissen'; verbindingId: string | null };

/**
 * Past de modus in één keer toe: (1) desgewenst de technische sessie op «tot afmelden» (in dezelfde rij), (2) de AI-delegatie
 * van deze agent met termijn en regels van de modus (kern.aiZetten start zo nodig een technische sessie), (3) de aparte termijn
 * van de agent weg bij «Без обмежень» of op verzoek, (4) de keuze bewaren. Journaal + melding; de route vraagt de passkey.
 */
export async function pasModusToe(user: tp.Gebruiker, sessie: kern.SiteSessie, tab: string, slug: AgentSlug, keuze: ModusKeuze, opties: ModusOpties) {
  const naam = v2Agent(slug).naam;
  if (opties.techSessie === 'tot-afmelden') await kern.termijnOpenMaken(user, sessie, tab, `Доступ агента / Toegang van de agent ${naam}`);
  const inv = modusNaarInvoer(keuze);
  const vid = opties.verbindingId || `agent:${slug}`;
  await kern.aiZetten(user, sessie, {
    tabContext: tab, verbindingId: vid, naam, ruimtes: ['prive', 'technisch'], termijn: inv.termijn,
    minuten: inv.minuten ?? undefined, eindOp: inv.eindOp ?? undefined, regels: inv.regels, activeerSessie: true,
  });
  const wisAgent = keuze.modus === 'onbeperkt' || opties.agentTermijn === 'wissen';
  const gewist: string[] = [];
  if (wisAgent) {
    const as = await import('./agenten-systeem');
    for (const ruimte of ['prive', 'technisch'] as const) {
      const inst = await as.leesAgentInstellingen(user.id, slug, ruimte);
      if (inst.toegangVerlooptOp) { const r = await as.bewaarAgentInstellingen({ userId: user.id, ruimte }, slug, { toegangVerlooptOp: null }); if (r.ok) gewist.push(ruimte); }
    }
  }
  await bewaarGekozenModus(user.id, slug, keuze, 'paneel');
  await auditToevoegen({ ownerId: user.id, actorId: user.id, action: 'owner.agent.toegang.modus', type: 'beveiliging', result: 'success',
    details: { agent: slug, modus: keuze.modus, minuten: keuze.minuten ?? null, eind: keuze.eindOp ? new Date(keuze.eindOp).toISOString() : null, regels: keuze.regels,
      techSessie: opties.techSessie, agentTermijnGewist: gewist, verbinding: opties.verbindingId ? 'token' : 'agent' } }).catch(() => undefined);
  const kaart = MODUS_KAARTEN.find((k) => k.id === keuze.modus)!;
  await meld(user.id, 'security', `Режим доступу агента ${naam}: ${kaart.naam.uk} / Toegangsmodus van ${naam}: ${kaart.naam.nl}`,
    `${kaart.zin.uk}${gewist.length ? ' Окремий строк агента знято.' : ''}${opties.techSessie === 'tot-afmelden' ? ' Технічний сеанс триває до виходу з облікового запису на сайті.' : ''} / ${kaart.zin.nl}${gewist.length ? ' Aparte termijn van de agent opgeheven.' : ''}${opties.techSessie === 'tot-afmelden' ? ' De technische sessie loopt tot afmelden op de site.' : ''}`,
    `https://${SERVICE_HOSTS.mcp}/agenten#agent/${slug}/toegang`).catch(() => undefined);
  void import('./connector-v2-stroom').then((m) => m.meldLijstGewijzigd(user.id)).catch(() => undefined);
  return { gewist };
}

export const _iso = iso;
