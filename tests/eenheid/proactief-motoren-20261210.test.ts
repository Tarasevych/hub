// PROACTIEF-002 (10.12.2026) — ПАІ gebruikt de gedeelde motoren van de site (backend/ai-dienst-motoren.ts) met functie «proactief»:
//   1. dezelfde regel voor «kan deze motor dit?» als de lezer van post (dienstMagFunctie), zonder de keuzelijst van de lezer te wijzigen;
//   2. de privacymodus van de motor telt: «extern-*» wordt NIET stil gebruikt — status «privacy-modus», er gaat niets weg;
//   3. dezelfde daglimiet per mens (reserveerGebruik, teller «dienst:<id>»): boven de limiet gaat er niets weg en stopt de regel niet;
//   4. een mislukte aanroep geeft het gebruik terug.
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('proactief-motoren-20261210');
  const { DIENST_ALLE_FUNCTIES, dienstMagFunctie, dienstFuncties, gebruikSleutelDienst } = await import('../../shared/ai-dienst-motor');
  const { setDienstOpslag, geheugenOpslag, gebruikEen } = await import('../../backend/ai-dienst-motoren');
  const { zetOllamaDeps, ollamaGezondheid, ollamaMotor, MotorNietBruikbaar } = await import('../../backend/proactief/motor-ollama');
  const { contractCode, INTERNE_STATUS_TEKST } = await import('../../backend/proactief/aanvulling');

  check('keuzelijst van de lezer van post blijft gelijk («proactief» is geen modus van de lezer)', !DIENST_ALLE_FUNCTIES.includes('proactief' as never) && !dienstFuncties('ollama').includes('proactief' as never));
  check('een motor die alleen vertaalt (LibreTranslate) kan geen analyse voor ПАІ', dienstMagFunctie({ soort: 'libretranslate' }, 'proactief') === 'functie');
  check('Ollama met standaardmodus (eigen server) mag', dienstMagFunctie({ soort: 'ollama' }, 'proactief') === 'ok' && dienstMagFunctie({ soort: 'ollama', privacyModus: 'lokaal-alleen' }, 'proactief') === 'ok');
  check('Ollama in modus «extern-volledig» of «extern-gezuiverd» mag NIET voor ПАІ', dienstMagFunctie({ soort: 'ollama', privacyModus: 'extern-volledig' }, 'proactief') === 'privacy-modus' && dienstMagFunctie({ soort: 'ollama', privacyModus: 'extern-gezuiverd' }, 'proactief') === 'privacy-modus');
  check('voor de lezer verandert niets: vertaling met «extern-volledig» blijft toegestaan', dienstMagFunctie({ soort: 'ollama', privacyModus: 'extern-volledig' }, 'summary') === 'ok');
  check('contractcodes: privacy-modus = niet-ingericht (met instellink), limiet = werkt (gezond, alleen vandaag op)', contractCode('privacy-modus') === 'niet-ingericht' && contractCode('limiet') === 'werkt');
  check('beide nieuwe standen hebben uk- en nl-tekst', ['privacy-modus', 'limiet'].every((k) => (INTERNE_STATUS_TEKST as Record<string, [string, string]>)[k]?.every(Boolean)));

  setDienstOpslag(geheugenOpslag());
  let aanroepen = 0;
  let antwoordOk = true;
  const fetchNep = (async (url: string) => {
    aanroepen++;
    if (String(url).endsWith('/api/tags')) return new Response(JSON.stringify({ models: [{ name: 'llama3:latest' }] }), { status: 200 });
    if (!antwoordOk) return new Response('fout', { status: 500 });
    return new Response(JSON.stringify({ message: { content: '{"gewijzigd": true, "oud": 54.99, "nieuw": 59.99, "valuta": "EUR", "zekerheid": 0.9}' } }), { status: 200 });
  }) as unknown as typeof fetch;
  const rij = (privacyModus: 'eigen-server' | 'extern-volledig', limietPerDag = 2) => ({ id: 'ol1', soort: 'ollama' as const, naam: 'Ollama', url: 'http://10.0.0.5:11434', model: 'llama3', privacyModus, aan: true, limietPerDag, heeftSleutel: false, beheerder: 'x', bijgewerktOp: 0, eigenaarUserId: 'beheer' });
  const pakket = { soort: 'prijs-mail' as const, onderwerp: 'Nieuw tarief € 59,99 i.p.v. € 54,99', afzenderDomein: 'telenet.be', datum: 0, bedragen: [] };
  const statusVan = async (f: () => Promise<unknown>): Promise<string> => { try { await f(); return 'ok'; } catch (e) { return e instanceof MotorNietBruikbaar ? e.status : 'fout:' + (e as Error).message; } };

  zetOllamaDeps({ fetch: fetchNep, motoren: async () => [rij('extern-volledig')] });
  const g1 = await ollamaGezondheid(Date.now(), true);
  const s1 = await statusVan(() => ollamaMotor('mens-a').analyseer(pakket));
  check('modus «extern-volledig»: status «privacy-modus», analyse geweigerd, NIETS verstuurd', g1.status === 'privacy-modus' && s1 === 'privacy-modus' && aanroepen === 0, JSON.stringify({ g1, s1, aanroepen }));

  zetOllamaDeps({ fetch: fetchNep, motoren: async () => [rij('eigen-server', 2)] });
  const g2 = await ollamaGezondheid(Date.now(), true);
  aanroepen = 0;
  const a1 = await statusVan(() => ollamaMotor('mens-a').analyseer(pakket));
  const a2 = await statusVan(() => ollamaMotor('mens-a').analyseer(pakket));
  const a3 = await statusVan(() => ollamaMotor('mens-a').analyseer(pakket));
  check('eigen server: gezondheid «klaar»; twee analyses gaan door', g2.status === 'klaar' && a1 === 'ok' && a2 === 'ok', JSON.stringify({ g2, a1, a2 }));
  check('derde analyse boven de daglimiet 2: «limiet», niets verstuurd', a3 === 'limiet' && aanroepen === 2, JSON.stringify({ a3, aanroepen }));
  const tel = await gebruikEen('mens-a', gebruikSleutelDienst('ol1'), 2);
  check('de gedeelde teller «dienst:ol1» telt ПАІ mee (zelfde teller als de lezer van post)', tel.vandaag === 2, JSON.stringify(tel));
  const b1 = await statusVan(() => ollamaMotor('mens-b').analyseer(pakket));
  check('de limiet geldt per mens: een ander mag nog', b1 === 'ok');
  antwoordOk = false;
  const b2 = await statusVan(() => ollamaMotor('mens-b').analyseer(pakket));
  const telB = await gebruikEen('mens-b', gebruikSleutelDienst('ol1'), 2);
  check('mislukte aanroep: «onbereikbaar» en het gebruik wordt teruggegeven', b2 === 'onbereikbaar' && telB.vandaag === 1, JSON.stringify({ b2, telB }));

  zetOllamaDeps(null);
  setDienstOpslag(null);
  return einde();
}
