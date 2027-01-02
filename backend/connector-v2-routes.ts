// Connector v2 — routes van de beheerpagina (mcp.*/agents → «Конектори»). Sessie op mcp.*, goedgekeurd account met API-recht
// (dezelfde poort als de rest van de connector).
//
// Technische kant ('beheer') kiezen of houden: alleen de EIGENAAR. Sinds 20.10.2026 (levende rechten) hoort daar géén actief
// technisch profiel meer bij, net als in het toestemmingsvenster: wat hier wordt gekozen zijn MOGELIJKHEDEN («mag technische
// hulpmiddelen tonen zolang mijn technische profiel actief is»), geen toegang. De toegang zelf wordt bij elke tools/list en
// tools/call opnieuw berekend (backend/ai-ruimte-poort.ts → effectieveRuimte). Inperken mag altijd; uitbreiden wordt onthouden
// en vraagt herverbinden.
import { isAgentSlug, V2_AGENTEN, type AgentSlug } from '../shared/connector-v2/agenten';
import { V2_GROEPEN, type GroepId } from '../shared/connector-v2/catalogus';
import { isKant, isModus } from '../shared/connector-v2/rechten';
import { vraagtSterkeBevestiging } from '../shared/connector-v2/massa';
import * as v2 from './connector-v2';
import { actieveKoppelingen, leesInstellingen, zetInstellingen } from './connector-v2-opslag';
import { meldLijstGewijzigd } from './connector-v2-stroom';
import * as rs from './ruimte-scheiding';
import * as tp from './tech-profiel';
import { isEigenaar } from './tech-profiel';
import * as kern from './tech-ruimtes-kern';
import * as paneel from './agent-toegang-paneel';
import { leesModusKeuze, modusNaarInvoer } from '../shared/agent-toegang-modus';
import { AiInvoerFout } from '../shared/ai-delegatie';
import { getPool } from '../server/platform/pg';

const sys = () => getPool('systeem');

/** Dienst «AI-koppelingen» in de technische gegevensruimte aan als ze uit staat (zelfde stap als «alles-aan»; bevroren blijft bevroren). */
async function zorgVoorAiDienst(userId: string): Promise<void> {
  const stand = await rs.standVan(userId, 'ai');
  if (stand !== 'uit') return;
  if (!(await rs.keuzeVan(userId))) await rs.keuzeZetten(userId, 'per_dienst', userId);
  if ((await rs.standVan(userId, 'ai')) === 'uit') await rs.dienstZetten(userId, 'ai', 'verbind-eigen', { actorId: userId, stapOpGedaan: true });
}
import { sterkeMethoden } from './toegang-context';
import { weigerCode, type RechtWeigering } from './api-recht';

type Auth = {
  user: { id: string; email: string; role: string; status: string };
  service: string;
  session?: { id: string; createdAt: number } | null;
  tabSession?: { id: string } | null;
};
type Deps = {
  respond: (data: unknown, status?: number) => any;
  fail: (message: string, status?: number) => any;
  audit: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
  body: (body: unknown) => Record<string, unknown>;
  gate: (event: Record<string, unknown>, body: unknown) => Promise<Auth | RechtWeigering | null>;
  stepUp: (ctx: unknown, auth: any) => Promise<any | null>;
};

/** Weergavenaam van een agent volgens de server (nooit de vrije «naam» uit het verzoek). */
const agentNaam = (slug: AgentSlug) => V2_AGENTEN.find((a) => a.slug === slug)?.naam ?? slug;

/**
 * AGENTSCHEIDING-001 (16.11.2026): «Керувати Claude» mag alleen Claude raken. Een opgegeven verbindingId moet van DEZE agent zijn.
 * Вказане підключення має належати САМЕ цьому агентові; інакше «Керувати Claude» змінив би доступ іншого ШІ.
 * '' / '*' / 'agent:<deze slug>' → null (= de agentregel); '*' geldt alleen via het expliciete alleVerbindingen === true.
 */
export async function eigenVerbinding(userId: string, slug: AgentSlug, ruw: unknown): Promise<{ vid: string | null } | { fout: string; status: number }> {
  const v = typeof ruw === 'string' ? ruw.trim() : '';
  if (!v || v === '*' || v === `agent:${slug}`) return { vid: null };
  if (v.startsWith('agent:')) return { fout: 'VERBINDING_ANDERE_AGENT', status: 409 };
  if (!/^[0-9a-f-]{36}$/i.test(v)) return { fout: 'VERBINDING_ONGELDIG', status: 400 };
  // ANTISPOOF-001: alleen de agent die bij de UITGIFTE vastlag (connectorpad /<agent>, kolom agent) telt — nooit een gok op de
  // klantnaam: «Claude» noemen maakt een koppeling nog geen Claude-koppeling. Лише агент, записаний при видачі токена; не назва.
  const rij = (await sys().query('SELECT agent FROM app.mcp_oauth_tokens WHERE id::text = $1 AND user_id = $2 AND revoked_at IS NULL', [v, userId])
    .catch(() => ({ rows: [] as Array<{ agent: string | null }> }))).rows[0];
  if (!rij) return { fout: 'VERBINDING_ONBEKEND', status: 404 };
  const van = rij.agent ? String(rij.agent) : null;
  if (van !== slug) return { fout: 'VERBINDING_ANDERE_AGENT', status: 409 };
  return { vid: v };
}

export function v2Routes(deps: Deps) {
  const metAgent = async (ctx: any): Promise<{ auth: Auth; slug: AgentSlug; body: Record<string, unknown> } | { fout: any }> => {
    const auth = await deps.gate(ctx.event, ctx.body);
    if (!auth || 'errorCode' in auth) return { fout: deps.fail(weigerCode(auth), 403) };
    const body = deps.body(ctx.body);
    const slug = String(body.agent ?? '');
    if (!isAgentSlug(slug)) return { fout: deps.fail('AGENT_ONBEKEND', 400) };
    return { auth, slug, body };
  };

  return {
    'POST /api/owner/connector-v2/overzicht': [async (ctx: any) => {
      const auth = await deps.gate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return deps.fail(weigerCode(auth), 403);
      const methoden = await sterkeMethoden(auth.user.id).catch(() => ({ passkey: false, totp: false, herstelcode: false }));
      return deps.respond({ ...(await v2.overzicht(auth.user.id)), account: { email: auth.user.email, eigenaar: auth.user.role === 'owner' }, methoden });
    }],

    'POST /api/owner/connector-v2/wijzig': [async (ctx: any) => {
      const r = await metAgent(ctx);
      if ('fout' in r) return r.fout;
      const keuze = v2.keuzeUitVenster(r.body);
      if (keuze.kanten.includes('beheer') && !isEigenaar(r.auth.user)) return deps.fail('OWNER_REQUIRED', 403);
      const uit = await v2.wijzig(r.auth.user.id, r.slug, keuze);
      await deps.audit(r.auth.user.id, 'owner.connector.v2.gewijzigd', 'success', { agent: r.slug, kanten: keuze.kanten, rechten: keuze.sleutels.length, ingeperkt: uit.ingeperkt, herverbinden: uit.herverbinden });
      return deps.respond({ ok: true, ...uit });
    }],

    // Massale wijziging («Пришвидшене керування»): dezelfde modus op meerdere agents tegelijk. `voorbeeld: true` rekent alleen uit
    // (de samenvatting in het venster); zonder voorbeeld wordt opgeslagen. Uitbreiden of «alle acties» vraagt een verse bevestiging
    // (passkey, STEP_UP_REQUIRED → de browser vraagt hem en herhaalt dit verzoek); inperken (lezen/geen) niet. De technische kant
    // alleen voor de eigenaar, net als bij één agent (levende rechten: het profiel beslist bij de aanroep, niet hier).
    'POST /api/owner/connector-v2/massa': [async (ctx: any) => {
      const auth = await deps.gate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return deps.fail(weigerCode(auth), 403);
      const body = deps.body(ctx.body);
      const alle = V2_AGENTEN.map((a) => a.slug);
      const slugs: AgentSlug[] = body.agenten === 'alle' ? alle : Array.isArray(body.agenten) ? [...new Set(body.agenten.filter(isAgentSlug))] : [];
      if (!slugs.length) return deps.fail('AGENT_ONBEKEND', 400);
      if (!isModus(body.modus)) return deps.fail('MODUS_ONGELDIG', 400);
      const kanten = Array.isArray(body.kanten) ? [...new Set(body.kanten.filter(isKant))] : [];
      const groep = typeof body.groep === 'string' && V2_GROEPEN.some((g) => g.id === body.groep) ? body.groep as GroepId : undefined;
      const inv = { modus: body.modus, kanten: kanten.length ? kanten : ['gebruiker' as const], ...(groep ? { groep } : {}) };
      if (inv.kanten.includes('beheer') && inv.modus !== 'geen' && !isEigenaar(auth.user)) return deps.fail('OWNER_REQUIRED', 403);
      const voorbeeld = await v2.massaVoorbeeld(auth.user.id, slugs, inv);
      const samenvatting = voorbeeld.map(({ sleutels: _s, ...rest }) => rest);
      if (body.voorbeeld === true) return deps.respond({ ok: true, voorbeeld: true, agenten: samenvatting });
      if (vraagtSterkeBevestiging(inv, voorbeeld)) { const su = await deps.stepUp(ctx, auth); if (su) return su; }
      const gedaan = await v2.massaToepassen(auth.user.id, voorbeeld);
      await deps.audit(auth.user.id, 'owner.connector.v2.massa', 'success', { agenten: slugs, modus: inv.modus, kanten: inv.kanten, groep: groep ?? null, gewijzigd: gedaan.filter((g) => g.gewijzigd).length });
      return deps.respond({ ok: true, agenten: samenvatting, resultaat: gedaan });
    }],

    // Direct toepassen van opgeslagen (of meegegeven) rechten op actieve koppelingen zonder OAuth-tokenintrekking (MCP-ACCESS-001).
    // Elke uitbreiding van rechten op een levend token vraagt een verse step-up-bevestiging van de gebruiker (passkey/2FA).
    'POST /api/owner/connector-v2/toepassen': [async (ctx: any) => {
      const r = await metAgent(ctx);
      if ('fout' in r) return r.fout;
      const heeftKeuze = Array.isArray(r.body.sleutels) || Array.isArray(r.body.kanten);
      if (heeftKeuze) {
        const keuze = v2.keuzeUitVenster(r.body);
        if (keuze.kanten.includes('beheer') && !isEigenaar(r.auth.user)) return deps.fail('OWNER_REQUIRED', 403);
        await v2.wijzig(r.auth.user.id, r.slug, keuze);
      }
      const proef = await v2.voorkeurVoorbeeldToepassen(r.auth.user.id, r.slug);
      if (!proef.voorkeur) return deps.fail('VOORKEUR_ONTBREEKT', 400);
      if (proef.beheerGevraagd && !isEigenaar(r.auth.user)) return deps.fail('OWNER_REQUIRED', 403);
      if (proef.uitbreiding) {
        const su = await deps.stepUp(ctx, r.auth);
        if (su) return su;
      }
      const uit = await v2.toepassenVoorkeur(r.auth.user.id, r.slug);
      await deps.audit(r.auth.user.id, 'owner.connector.v2.toegepast', 'success', {
        agent: r.slug,
        kanten: uit.voorkeur.kanten,
        rechten: uit.voorkeur.sleutels.length,
        bijgewerkt: uit.bijgewerkt,
        uitbreiding: proef.uitbreiding,
      });
      return deps.respond({ ok: true, bijgewerkt: uit.bijgewerkt, voorkeur: uit.voorkeur });
    }],

    // Herverbinden: huidige koppelingen van deze agent intrekken; de keuze blijft bewaard en verschijnt in het nieuwe venster.
    'POST /api/owner/connector-v2/herverbind': [async (ctx: any) => {
      const r = await metAgent(ctx);
      if ('fout' in r) return r.fout;
      const ids = await v2.herverbind(r.auth.user.id, r.slug);
      await deps.audit(r.auth.user.id, 'owner.connector.v2.herverbinden', 'success', { agent: r.slug, ingetrokken: ids.length });
      return deps.respond({ ok: true, ingetrokken: ids.length });
    }],

    'POST /api/owner/connector-v2/intrekken': [async (ctx: any) => {
      const r = await metAgent(ctx);
      if ('fout' in r) return r.fout;
      const id = typeof r.body.id === 'string' && /^[0-9a-f-]{36}$/i.test(r.body.id) ? r.body.id : undefined;
      const ids = await v2.intrekken(r.auth.user.id, r.slug, id);
      for (const g of ids) await deps.audit(r.auth.user.id, 'owner.mcp.grant.revoked', 'success', { grantId: g, agent: r.slug, reason: 'user' });
      return deps.respond({ ok: true, ingetrokken: ids.length });
    }],

    // UX-AI-VAULT-001: 1-klik activering van technische sessie, ruimte-scheiding dienst «ai» en per-verbinding AI-delegatie
    // rechtstreeks vanaf mcp.tarasevych.com/agenten#agent/<slug> zonder ooit HTTP 403 TECH_RUIMTE_VEREIST terug te geven.
    'POST /api/owner/connector-v2/activeer-tech': [async (ctx: any) => {
      const r = await metAgent(ctx);
      if ('fout' in r) return r.fout;
      if (!isEigenaar(r.auth.user)) return deps.fail('OWNER_REQUIRED', 403);
      const tab = String(r.body.tabContext ?? '');
      if (!tp.TAB_RE.test(tab)) return deps.fail('TAB_ONGELDIG', 400);
      const actie = String(r.body.actie ?? 'alles-aan');
      const GELDIG = new Set(['alles-aan', 'delegatie-aan', 'delegatie-uit', 'dienst-eigen', 'dienst-gedeeld', 'dienst-uit']);
      if (!GELDIG.has(actie)) return deps.fail('ACTIE_ONBEKEND', 400);

      const sessie: tp.Sessie | null = r.auth.session?.id
        ? {
            id: String(r.auth.session.id),
            createdAt: Number(r.auth.session.createdAt) || 0,
            tabSessieId: r.auth.tabSession?.id ? String(r.auth.tabSession.id) : null,
          }
        : null;
      const userId = r.auth.user.id;
      // AGENTSCHEIDING-001: eerst controleren dat de verbinding van deze agent is — vóór elke wijziging (ook vóór de step-up).
      const eigen = await eigenVerbinding(userId, r.slug, r.body.verbindingId);
      if ('fout' in eigen) return deps.fail(eigen.fout, eigen.status);
      const naam = agentNaam(r.slug);
      const v2Actief = await kern.v2Aan(userId);
      const isAan = actie === 'alles-aan' || actie === 'delegatie-aan' || actie === 'dienst-eigen' || actie === 'dienst-gedeeld';
      // EENHEID-004 (В1): zonder expliciete termijn/regels nooit meer de stille standaard (60 min inactief) over de bewaarde regels
      // van de eigenaar heen. Eerst de bestaande rij van deze verbinding/agent, dan de gekozen modus; anders (alleen als de site dat
      // vraagt met modusVereist) 409 TOEGANG_MODUS_KIEZEN vóór elke wijziging, zodat de site de keuze toont.
      const delegatieAan = (actie === 'alles-aan' || actie === 'delegatie-aan') && v2Actief;
      const vidVoorAan = r.body.alleVerbindingen === true ? '*' : eigen.vid || `agent:${r.slug}`;
      const inst = delegatieAan ? await paneel.instellingVoorAanzetten(userId, r.slug, vidVoorAan, r.body) : ({ soort: 'expliciet' } as const);
      if (inst.soort === 'kiezen' && r.body.modusVereist === true) return deps.fail('TOEGANG_MODUS_KIEZEN', 409);

      try {
        if (isAan) {
          const su = await deps.stepUp(ctx, r.auth);
          if (su) return su;

          if (v2Actief) {
            await kern.zorgVoorActieveTechSessie(r.auth.user, sessie, tab, { magNieuwStarten: true, reden: `AI-toegang ${r.slug}` });
          } else if (!(await tp.actieveActivatie(userId, tab, sessie))) {
            await tp.activeren(r.auth.user, tab, 120, `AI-toegang ${r.slug}`, sessie);
          }

          const huidigeStand = await rs.standVan(userId, 'ai');
          const wilDienst = actie === 'dienst-eigen' || actie === 'dienst-gedeeld' || huidigeStand === 'uit';
          if (wilDienst) {
            if (huidigeStand === 'bevroren') {
              if (actie === 'dienst-eigen' || actie === 'dienst-gedeeld') return deps.fail('RUIMTE_BEVROREN', 409);
            } else {
              const k = await rs.keuzeVan(userId);
              if (!k) await rs.keuzeZetten(userId, 'per_dienst', userId);
              const naKeuze = await rs.standVan(userId, 'ai');
              const doelActie = actie === 'dienst-gedeeld' ? 'verbind-gedeeld' : 'verbind-eigen';
              if (actie === 'dienst-eigen' || actie === 'dienst-gedeeld' || naKeuze === 'uit') {
                await rs.dienstZetten(userId, 'ai', doelActie, { actorId: userId, stapOpGedaan: true });
              }
            }
          }

          if ((actie === 'alles-aan' || actie === 'delegatie-aan') && v2Actief) {
            // AI-TERMIJN-001: vroeger viel dit zonder actieve koppeling STIL terug op '*' = toestemming voor ALLE AI-verbindingen.
            // Nu: een opgegeven verbinding, anders de AGENT zelf ('agent:<slug>', geldt ook na herverbinden); '*' alleen bewust.
            // AGENTSCHEIDING-001: '*' uit het veld verbindingId telt niet meer (de pagina stuurde '*' zonder koppeling → stil alle AI's).
            const vid = vidVoorAan;
            const uitKeuze = inst.soort === 'gekozen' ? modusNaarInvoer(inst.keuze) : null;
            await kern.aiZetten(r.auth.user, sessie, {
              tabContext: tab,
              verbindingId: vid,
              naam: vid === '*' ? undefined : naam,
              ruimtes: ['prive', 'technisch'],
              ...(inst.soort === 'behouden'
                ? { termijn: inst.termijn, eindOp: inst.eindOp ?? undefined, regels: inst.regels }
                : uitKeuze
                  ? { termijn: uitKeuze.termijn, minuten: uitKeuze.minuten ?? undefined, eindOp: uitKeuze.eindOp ?? undefined, regels: uitKeuze.regels }
                  : { termijn: r.body.termijn ?? 'tot-account-uitloggen', minuten: r.body.minuten, eindOp: r.body.eindOp, regels: r.body.regels }),
              alleVerbindingen: vid === '*',
              activeerSessie: true,
            });
          }
        } else if (actie === 'dienst-uit') {
          await rs.dienstZetten(userId, 'ai', 'ontkoppel', { actorId: userId, stapOpGedaan: false });
        } else if (actie === 'delegatie-uit' && v2Actief) {
          // Intrekken voor deze agent: de agentregel én (indien opgegeven) de eigen regel van het token — nooit '*' van anderen.
          await kern.aiIntrekken(r.auth.user, sessie, { verbindingId: `agent:${r.slug}`, naam });
          if (eigen.vid) await kern.aiIntrekken(r.auth.user, sessie, { verbindingId: eigen.vid, naam });
        }

        meldLijstGewijzigd(userId);
        await deps.audit(userId, 'owner.connector.v2.tech_actief', 'success', { agent: r.slug, client: naam, actie, ...(delegatieAan ? { instelling: inst.soort } : {}), ...(r.body.alleVerbindingen === true ? { alleVerbindingen: true } : {}) });
        return deps.respond({ ok: true, actie, ...(delegatieAan ? { instelling: inst.soort } : {}) });
      } catch (err) {
        if (err instanceof rs.RuimteFout || err instanceof tp.TechFout) {
          return deps.fail(err.code, err.status);
        }
        throw err;
      }
    }],

    // EENHEID-004: één paneel «Доступ агента». Lezen: alle timers van deze agent + de levende uitkomst (zelfde beslissing als tools/list).
    'POST /api/owner/connector-v2/toegang-overzicht': [async (ctx: any) => {
      const r = await metAgent(ctx);
      if ('fout' in r) return r.fout;
      if (!isEigenaar(r.auth.user)) return deps.fail('OWNER_REQUIRED', 403);
      const o = await paneel.toegangOverzicht(r.auth.user, r.auth.session?.id ? String(r.auth.session.id) : null, r.slug);
      return deps.respond({ ok: true, overzicht: o });
    }],

    // EENHEID-004: de gekozen modus in één keer toepassen (delegatie + regels, aparte termijn van de agent, desgewenst de termijn
    // van de technische sessie). Uitbreiden van technische toegang → altijd passkey (stap-op), journaal, melding, tools/list-signaal.
    // `alleenBewaren: true` bewaart alleen de keuze (voor het eerste aanzetten) zonder iets aan te zetten — ook met passkey.
    'POST /api/owner/connector-v2/toegang-modus': [async (ctx: any) => {
      const r = await metAgent(ctx);
      if ('fout' in r) return r.fout;
      if (!isEigenaar(r.auth.user)) return deps.fail('OWNER_REQUIRED', 403);
      const tab = String(r.body.tabContext ?? '');
      if (!tp.TAB_RE.test(tab)) return deps.fail('TAB_ONGELDIG', 400);
      let keuze;
      try { keuze = leesModusKeuze(r.body); } catch (e) { if (e instanceof AiInvoerFout) return deps.fail(e.code, 400); throw e; }
      const userId = r.auth.user.id;
      const eigen = await eigenVerbinding(userId, r.slug, r.body.verbindingId);
      if ('fout' in eigen) return deps.fail(eigen.fout, eigen.status);
      const techSessie = r.body.techSessie === 'tot-afmelden' ? 'tot-afmelden' as const : 'behouden' as const;
      const agentTermijn = r.body.agentTermijn === 'wissen' ? 'wissen' as const : 'behouden' as const;
      const su = await deps.stepUp(ctx, r.auth);
      if (su) return su;
      const sessie: tp.Sessie | null = r.auth.session?.id
        ? { id: String(r.auth.session.id), createdAt: Number(r.auth.session.createdAt) || 0, tabSessieId: r.auth.tabSession?.id ? String(r.auth.tabSession.id) : null }
        : null;
      try {
        if (r.body.alleenBewaren === true) {
          await paneel.bewaarGekozenModus(userId, r.slug, keuze, 'paneel');
          await deps.audit(userId, 'owner.agent.toegang.modus_bewaard', 'success', { agent: r.slug, modus: keuze.modus, regels: keuze.regels });
        } else {
          if (!(await kern.v2Aan(userId))) return deps.fail('TECH_RUIMTES_V2_UIT', 409);
          await zorgVoorAiDienst(userId);
          await paneel.pasModusToe(r.auth.user, sessie, tab, r.slug, keuze, { techSessie, agentTermijn, verbindingId: eigen.vid });
        }
        meldLijstGewijzigd(userId);
        const o = await paneel.toegangOverzicht(r.auth.user, sessie?.id ?? null, r.slug);
        return deps.respond({ ok: true, overzicht: o });
      } catch (err) {
        if (err instanceof rs.RuimteFout || err instanceof tp.TechFout) return deps.fail(err.code, err.status);
        if (err instanceof AiInvoerFout) return deps.fail(err.code, 400);
        throw err;
      }
    }],

    'POST /api/owner/connector-v2/instellingen': [async (ctx: any) => {
      const auth = await deps.gate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return deps.fail(weigerCode(auth), 403);
      const body = deps.body(ctx.body);
      if (typeof body.extraBevestigen === 'boolean') {
        // Uitzetten van een beveiliging vraagt een verse bevestiging; aanzetten niet (veilige richting).
        if (!body.extraBevestigen) { const su = await deps.stepUp(ctx, auth); if (su) return su; }
        await zetInstellingen(auth.user.id, body.extraBevestigen);
        await deps.audit(auth.user.id, 'owner.connector.v2.instellingen', 'success', { extraBevestigen: body.extraBevestigen });
      }
      return deps.respond({ ok: true, instellingen: await leesInstellingen(auth.user.id) });
    }],
  };
}
