// Samenhang (shared/samenhang.ts + macket + client): vorm, veilige adressen, «Повернутися», wat uitvalt, «Змінити тут» met step-up.
import { checker } from './hulp/nep-google';
import { conflictenVoor, leesSamenhang, metTerug, schakelbaar, terugUitAdres, veiligAdres, veiligeRoute, watValtUit } from '../../shared/samenhang';
import { maakSamenhangMacket } from '../../src/gedeeld/samenhang-mock';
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

  const mk = maakSamenhangMacket();
  const pai = leesSamenhang(await mk.haal('proactief'))!;
  check('macket gelezen: items met naam en staat', pai.items.length >= 10);
  const uit = watValtUit(pai.items, 'bron.mail').map((i) => i.id).sort().join(',');
  check('bron.mail uit → ook prijsregel en advertenties (keten)', uit.includes('regel.prijs-mail') && uit.includes('regel.advertenties'));
  check('pai uit → alles erachter, niet zichzelf', !watValtUit(pai.items, 'pai').some((i) => i.id === 'pai') && watValtUit(pai.items, 'pai').some((i) => i.id === 'regel.prijs-mail'));
  const ollama = pai.items.find((i) => i.id === 'motor.ollama')!;
  check('Ollama: onbeschikbaar en alleen eigenaar → geen schakelaar voor gebruiker', !schakelbaar(ollama, false) && !schakelbaar(ollama, true));
  check('onbeschikbaar heeft reden en plussen/minnen', !!ollama.reden && ollama.voordelen.length > 0 && ollama.nadelen.length > 0);
  const toegang = leesSamenhang(await mk.haal('toegang'))!;
  const c = conflictenVoor(toegang.items, 'toegang');
  check('«Завжди» + sleutel met einddatum → één conflict met oplossing', c.length === 1 && !!c[0].conflict.oplossingActie && c[0].conflict.oplossingActie.gevolgen.uit.length === 1);

  zetSamenhangMacket({ haal: mk.haal, actie: mk.actie }, null);
  const zonderStapOp = await voerActieUit(c[0].conflict.oplossingActie!);
  check('zonder bevestiging van de aanmelding: geweigerd, niets veranderd', !zonderStapOp.ok && zonderStapOp.code === 'STEP_UP_STRONG_REQUIRED' && mk.toestand.sleutelTot !== null);
  zetSamenhangMacket({ haal: mk.haal, actie: mk.actie }, async () => { mk.bevestigStapOp(); return true; });
  const met = await voerActieUit(c[0].conflict.oplossingActie!);
  check('met step-up: dezelfde route van de sleutelpagina aangeroepen', met.ok && mk.toestand.aanroepen.length === 1 && mk.toestand.aanroepen[0].route === '/api/mcp/tokens/vernieuwen');
  const na = await haalSamenhang('toegang');
  check('daarna opnieuw gelezen: conflict weg, «Завжди» aan', na.ok && conflictenVoor(na.data.items, 'toegang').length === 0 && na.data.items.find((i) => i.id === 'toegang.altijd')?.staat === 'aan');
  const slecht = await voerActieUit({ tekst: ['x', 'x'], route: 'https://evil.example/api', lichaam: {}, stapOp: false, gevolgen: { aan: [], uit: [] } });
  check('vreemde route wordt nooit aangeroepen', !slecht.ok && slecht.code === 'ONGELDIG');
  check('leesSamenhang: rommel → null; vreemde deepLink → null', leesSamenhang({}) === null && leesSamenhang({ items: [{ id: 'a', naam: ['a', 'a'], staat: 'uit', conflicten: [{ met: 'b', beperkend: ['b', 'b'], reden: ['c', 'c'], deepLink: 'https://evil.example' }] }] })!.items[0].conflicten[0].deepLink === null);
  zetSamenhangMacket(null);
  return einde();
}
