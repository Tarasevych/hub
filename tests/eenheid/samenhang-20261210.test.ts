// Samenhang (shared/samenhang.ts + macket + client): vorm, veilige adressen, «Повернутися», wat uitvalt, «Змінити тут» met step-up.
import { checker } from './hulp/nep-google';
import { conflictenVoor, leesSamenhang, metTerug, schakelbaar, terugUitAdres, veiligAdres, veiligeRoute, watValtUit } from '../../shared/samenhang';
import { maakSamenhangServer } from './hulp/samenhang-server';
import { afgeleideRijen } from '../../src/proactief/afhankelijkheid';
import { leesVernieuwd } from '../../src/gedeeld/sleutel-client';
import { maakProactiefMacket } from '../../src/proactief/proactief-mock';
import { haalSamenhang, voerActieUit, zetSamenhangMacket } from '../../src/gedeeld/samenhang-client';

export async function main(): Promise<number> {
  const { check, einde } = checker('samenhang-20261210');
  check('adres: eigen pad ok', veiligAdres('/agents#tokens') === '/agents#tokens');
  check('adres: subdomein ok, vreemd domein en javascript: weg', !!veiligAdres('https://mcp.tarasevych.com/agents') && veiligAdres('https://evil.example/x') === null && veiligAdres('javascript:alert(1)') === null && veiligAdres('//evil.example') === null);
  check('route: alleen /api/owner of /api/mcp', veiligeRoute('/api/mcp/tokens/vernieuwen') && veiligeRoute('/api/owner/ai/grants/add') && !veiligeRoute('https://x/api/owner/a') && !veiligeRoute('/api/owner/../x') && !veiligeRoute('/api/publiek/x'));
  const ga = metTerug('/agents#tokens', '/agents#asistent');
  check('metTerug: query vóór het anker', ga === '/agents?terug=' + encodeURIComponent('/agents#asistent') + '#tokens');
  check('terugUitAdres: uit de query', terugUitAdres('?terug=' + encodeURIComponent('/agents#asistent'), '#tokens') === '/agents#asistent');
  check('terugUitAdres: vreemd adres genegeerd', terugUitAdres('?terug=' + encodeURIComponent('https://evil.example'), '') === null);

  const mk = maakSamenhangServer();
  const pai = leesSamenhang(await mk.haal('proactief'))!;
  check('echte bouwSamenhang gelezen: items met naam en staat', pai.items.length >= 8 && pai.items.some((i) => i.id === 'pai') && pai.items.some((i) => i.id === 'stop.ai'));
  // De keten bron → regel komt uit het overzicht van de assistent (afgeleid), niet uit een macket van de samenhang.
  const ov = await maakProactiefMacket({ wizardKlaar: true }).aanroep('overzicht', {}) as { overzicht?: unknown } & Record<string, any>;
  const o = (ov.overzicht ?? ov) as { bronnen: any[]; regels: any[]; toestemmingen: any[] };
  const afgeleid = afgeleideRijen(o, Date.now());
  const alle = [...pai.items, ...afgeleid];
  const bron = o.bronnen.find((b) => b.soort === 'mail');
  const uit = watValtUit(alle, 'bron.' + bron.id).map((i) => i.id).join(',');
  check('bron uit → de regels die haar lezen vallen mee uit (afgeleid uit het overzicht)', o.regels.filter((r) => r.bronnen.includes(bron.id) && r.aan).every((r) => uit.includes('regel.' + r.id)), uit);
  check('pai uit → alles erachter, niet zichzelf', !watValtUit(alle, 'pai').some((i) => i.id === 'pai') && watValtUit(alle, 'pai').some((i) => i.id.startsWith('regel.')));
  const ollama = pai.items.find((i) => i.id === 'motor.ollama')!;
  check('Ollama (echte kern): onbeschikbaar en alleen eigenaar → geen schakelaar voor gebruiker', !schakelbaar(ollama, false) && ollama.staat === 'onbeschikbaar' && ollama.wieKan === 'eigenaar');
  check('onbeschikbaar heeft een reden', !!ollama.reden);
  const toegang = leesSamenhang(await mk.haal('toegang'))!;
  const c = conflictenVoor(toegang.items, 'toegang');
  const sleutelConflict = c.find((x) => x.conflict.met === 'sleutel:voorbeeld-claude');
  check('rechten zonder einde + sleutel met einddatum → conflict met oplossing {id, termijn:"altijd"}', !!sleutelConflict && sleutelConflict.conflict.oplossingActie?.route === '/api/mcp/tokens/vernieuwen'
    && (sleutelConflict.conflict.oplossingActie.lichaam as any).termijn === 'altijd' && (sleutelConflict.conflict.oplossingActie.lichaam as any).minuten === undefined);
  const actie = sleutelConflict!.conflict.oplossingActie!;

  zetSamenhangMacket({ haal: mk.haal, actie: mk.actie }, null);
  const zonderStapOp = await voerActieUit(actie);
  check('zonder bevestiging van de aanmelding: geweigerd, niets veranderd', !zonderStapOp.ok && zonderStapOp.code === 'STEP_UP_STRONG_REQUIRED' && mk.toestand.sleutelTot !== null);
  zetSamenhangMacket({ haal: mk.haal, actie: mk.actie }, async () => { mk.bevestigStapOp(); return true; });
  const met = await voerActieUit(actie);
  check('met step-up: dezelfde route van de sleutelpagina aangeroepen', met.ok && mk.toestand.aanroepen.length === 1 && mk.toestand.aanroepen[0].route === '/api/mcp/tokens/vernieuwen');
  const nieuw = met.ok ? leesVernieuwd(met.antwoord) : null;
  check('antwoord van de server: nieuwe sleutel één keer, zonder einde', !!nieuw && nieuw.token.expiresAt === null && nieuw.token.token.startsWith('tvh_') && nieuw.vervangen === 'voorbeeld-claude');
  check('leesVernieuwd: zonder token of met rommel-einde → null', leesVernieuwd({ ok: true, token: { expiresAt: null } }) === null && leesVernieuwd({ ok: true, token: { token: 'tvh_x', expiresAt: 'geen-datum' } }) === null && leesVernieuwd({ ok: false }) === null);
  const na = await haalSamenhang('toegang');
  check('daarna opnieuw gelezen: sleutelconflict weg', na.ok && !conflictenVoor(na.data.items, 'toegang').some((x) => x.conflict.met === 'sleutel:voorbeeld-claude'));
  const zonderTermijn = await mk.actie('/api/mcp/tokens/vernieuwen', { id: 'voorbeeld-claude', minuten: null }).then(() => 'ok', (e: { code?: string }) => e.code);
  check('oude vorm {id, minuten} wordt door de server geweigerd (TERMIJN_KEUZE_NODIG)', zonderTermijn === 'TERMIJN_KEUZE_NODIG');
  const slecht = await voerActieUit({ tekst: ['x', 'x'], route: 'https://evil.example/api', lichaam: {}, stapOp: false, gevolgen: { aan: [], uit: [] } });
  check('vreemde route wordt nooit aangeroepen', !slecht.ok && slecht.code === 'ONGELDIG');
  check('leesSamenhang: rommel → null; vreemde deepLink → null', leesSamenhang({}) === null && leesSamenhang({ items: [{ id: 'a', naam: ['a', 'a'], staat: 'uit', conflicten: [{ met: 'b', beperkend: ['b', 'b'], reden: ['c', 'c'], deepLink: 'https://evil.example' }] }] })!.items[0].conflicten[0].deepLink === null);
  zetSamenhangMacket(null);
  return einde();
}
