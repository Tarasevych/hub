// Комплексна перевірка всіх 5 затверджених рішень стабільності, багатоканальної незалежності розгортання,
// усунення імітацій, швидкодії та двомовності (uk ↔ nl) поверх ONTWERP-001.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { taalwetOvertreding } from '../../shared/vaardigheden-ecosysteem';
import { kiesTaalTekst, leesVerzoekTaal } from '../../shared/verzoek-taal';
import { vertaalRegel } from '../../shared/terminal-taal';
import { planBegrensdeMailSnooze, legeSnoozeState } from '../../backend/mail-opdrachten';
import { controleerVeiligeWebhookUrl } from '../../backend/sitebouwer-automatiseringen-routes';
import {
  opmerkingHerschrijvenMetAi,
  opmerkingModeratieUitvoeren,
  opmerkingenLijst,
  resetUitrolOpmerkingenGeheugenVoorTests,
} from '../../backend/uitrol-opmerkingen';
import {
  renderMerkBadgeHtml,
  renderMerkGliefjeHtml,
  voorlaadUitrolMerken,
} from '../../src/uitrol/recent-v3/uitrol-recent-v3-merk';

export async function main(): Promise<number> {
  const { check, einde } = checker('stabiliteit-en-tweetaligheid-20261227');
  const root = process.cwd();

  // 1. leesVerzoekTaal & kiesTaalTekst
  check(
    'leesVerzoekTaal розпізнає X-Taal, cookie та Accept-Language',
    leesVerzoekTaal({ 'x-taal': 'nl' }) === 'nl' &&
      leesVerzoekTaal({ 'X-Taal': 'uk' }) === 'uk' &&
      leesVerzoekTaal({ cookie: 'a=1; mijnruimte_taal=nl; b=2' }) === 'nl' &&
      leesVerzoekTaal({ 'accept-language': 'nl-NL,nl;q=0.9,en;q=0.5' }) === 'nl' &&
      leesVerzoekTaal({}) === 'uk' &&
      kiesTaalTekst('nl', 'Не знайдено', 'Niet gevonden') === 'Niet gevonden',
  );

  // 2. terminal-taal: [installeer] [proef], [geheimen], TRACE-001, GEWEIGERD, FOUT: migratieproef
  const proef1 = vertaalRegel(
    '[installeer] [proef] 08:32:51.120 kopie: database mijnruimte_proef_20261212_1 met een eenmalige rol van dezelfde naam (de migratierol mijnruimte_migrator wordt niet gebruikt)',
    'uk',
  );
  const proef2 = vertaalRegel(
    '[installeer] [proef] FOUT in 0382_uitrol_opmerkingen_v1 (regel 8): 23514 violates check constraint',
    'uk',
  );
  const proef3 = vertaalRegel(
    '[installeer] [proef] 08:32:57.264 opgeruimd: mijnruimte_proef_20261212_1 en de eenmalige rol (code 4)',
    'uk',
  );
  const instProefFout = vertaalRegel(
    '[installeer] FOUT: migratieproef 0382_uitrol_opmerkingen_v1 regel 8: 23514 check constraint',
    'uk',
  );
  const geheim1 = vertaalRegel('[geheimen] SLEUTELKLUIS_SLEUTEL_V1 aangemaakt (vingerafdruk a1b2c3d4)', 'uk');
  const geheim2 = vertaalRegel('[geheimen] klaar: 2 aangemaakt, 7 bestonden al', 'uk');
  const trace1 = vertaalRegel('[uitrol] TRACE-001: GitHub commit, tak, dossier en exact pakketdigest bevestigd', 'uk');
  const trace2 = vertaalRegel(
    '[uitrol] TRACE-001: lokaal ontwikkeldossier en SHA-256 bevestigd; onafhankelijke bron met eigenaar-passkey en risicobevestiging (ONTWIKKELARCHIEF_ONBEREIKBAAR)',
    'uk',
  );
  const geweigerd1 = vertaalRegel(
    '[uitrol] GEWEIGERD: ONTWIKKELARCHIEF_PAKKET_SHA_VERSCHILT — GitHub kon het exacte archief niet bevestigen.',
    'uk',
  );
  check(
    'vertaalRegel перекладає всі рядки [proef], [geheimen], TRACE-001 та GEWEIGERD чистою українською мовою',
    proef1.vertaald &&
      proef1.tekst.includes('копія: база даних') &&
      proef2.vertaald &&
      proef2.tekst.includes('ПОМИЛКА в 0382_uitrol_opmerkingen_v1 (рядок 8)') &&
      proef3.vertaald &&
      proef3.tekst.includes('очищено: mijnruimte_proef_20261212_1 та одноразову роль (код 4)') &&
      instProefFout.vertaald &&
      instProefFout.tekst.includes('ПОМИЛКА: проба міграцій 0382_uitrol_opmerkingen_v1 рядок 8') &&
      geheim1.vertaald &&
      geheim1.tekst.includes('створено (відбиток a1b2c3d4)') &&
      geheim2.vertaald &&
      geheim2.tekst.includes('готово: створено 2, вже існувало 7') &&
      trace1.vertaald &&
      trace1.tekst.includes('фіксацію змін GitHub') &&
      trace2.vertaald &&
      trace2.tekst.includes('незалежне джерело з ключем доступу власника') &&
      geweigerd1.vertaald &&
      geweigerd1.tekst.includes('ВІДХИЛЕНО: ONTWIKKELARCHIEF_PAKKET_SHA_VERSCHILT'),
  );
  check(
    'нові переклади terminal-taal не містять порушень мовного закону',
    taalwetOvertreding([proef1.tekst, proef3.tekst, geheim1.tekst, geheim2.tekst, trace1.tekst, trace2.tekst, geweigerd1.tekst].join('\n')) === false,
  );

  // 3. REESTR-LOGO-001: merk-logos.ts підвантажується у voorlaadUitrolMerken, зовнішні логотипи й пристрої відмальовуються без onbekend/neutraal/wacht
  const stopMerken = voorlaadUitrolMerken();
  await new Promise((r) => setTimeout(r, 80));
  stopMerken();
  const youtubeHtml = renderMerkBadgeHtml('youtube', 22);
  const whatsappHtml = renderMerkBadgeHtml('whatsapp', 22);
  const slackHtml = renderMerkBadgeHtml('slack', 22);
  const mailHtml = renderMerkBadgeHtml('mail', 22);
  const fido2Html = renderMerkGliefjeHtml('fido2', 16);
  const heeftGeldigMerk = (html: string): boolean =>
    (html.includes('<svg') || html.includes('<img')) &&
    !html.includes('data-merk="onbekend"') &&
    !html.includes('data-merk="wacht"') &&
    !html.includes('data-merk="neutraal"');
  check(
    'uitrol-recent-v3-merk малює офіційні та зовнішні логотипи з merk-logos.ts (youtube, whatsapp, slack) та lucide-піктограми (mail, fido2) без стану onbekend',
    youtubeHtml.includes('<svg') &&
      heeftGeldigMerk(youtubeHtml) &&
      heeftGeldigMerk(whatsappHtml) &&
      slackHtml.includes('<svg') &&
      heeftGeldigMerk(slackHtml) &&
      mailHtml.includes('<svg') &&
      fido2Html.includes('<svg'),
  );

  // 4. Серверна модерація kopieer-beveiliging та чесний ШІ-переписувач без фальшивого тексту
  const oudeDb = process.env.DATABASE_URL;
  const oudeDbSys = process.env.DATABASE_URL_SYSTEM;
  const oudeAnthropic = process.env.ANTHROPIC_API_KEY;
  const oudeOpenai = process.env.OPENAI_API_KEY;
  const oudeGemini = process.env.GEMINI_API_KEY;
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_URL_SYSTEM;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    resetUitrolOpmerkingenGeheugenVoorTests();
    const eig = { id: 'eig-test', naam: 'Павло Тарасевич', rol: 'owner' as const };
    const modRes = await opmerkingModeratieUitvoeren(eig, {
      uitrolSleutel: 'run:test-46',
      handeling: 'kopieer-beveiliging',
      kopieerBeveiligd: true,
    });
    const lijstNa = await opmerkingenLijst(eig, { uitrolSleutel: 'run:test-46' });
    check(
      'opmerkingModeratieUitvoeren зберігає kopieerBeveiligd у налаштуваннях гілки обговорення',
      Boolean((modRes as { kopieerBeveiligd?: boolean }).kopieerBeveiligd) && lijstNa.instellingen.kopieerBeveiligd === true,
    );

    const aiRes = await opmerkingHerschrijvenMetAi(eig, { tekst: 'Перевірив роботу сервісу.', taal: 'uk' });
    check(
      'opmerkingHerschrijvenMetAi без налаштованого ключа повертає чесний AI_NIET_GECONFIGUREERD без вигаданого тексту',
      aiRes.ok === false && aiRes.code === 'AI_NIET_GECONFIGUREERD' && !JSON.stringify(aiRes).includes('PQC-тунель'),
    );
  } finally {
    if (oudeDb !== undefined) process.env.DATABASE_URL = oudeDb;
    if (oudeDbSys !== undefined) process.env.DATABASE_URL_SYSTEM = oudeDbSys;
    if (oudeAnthropic !== undefined) process.env.ANTHROPIC_API_KEY = oudeAnthropic;
    if (oudeOpenai !== undefined) process.env.OPENAI_API_KEY = oudeOpenai;
    if (oudeGemini !== undefined) process.env.GEMINI_API_KEY = oudeGemini;
  }

  // 5. Двомовні помилки mail-opdrachten та sitebouwer-automatiseringen-routes
  const snzNl = planBegrensdeMailSnooze(legeSnoozeState(), { messageId: '!', untilMs: Date.now() + 120_000, taal: 'nl' });
  const whNl = controleerVeiligeWebhookUrl('http://localhost:8080/hook', { taal: 'nl' });
  check(
    'planBegrensdeMailSnooze та controleerVeiligeWebhookUrl повертають чисті нідерландські повідомлення при taal="nl"',
    !snzNl.ok && snzNl.fout === 'Ongeldige bericht-id.' && !whNl.ok && whNl.reden.includes('Alleen het protocol https://'),
  );

  // 6. Статичні інваріанти усунення імітацій, меж помилок і пакетного вимірювання геометрії
  const looptijd = readFileSync(join(root, 'src/uitrol/recent-v3/uitrol-recent-v3-looptijd.ts'), 'utf8');
  const startServer = readFileSync(join(root, 'server/start.ts'), 'utf8');
  const appIngang = readFileSync(join(root, 'src/AppIngang.tsx'), 'utf8');
  const woordKnip = readFileSync(join(root, 'src/voorbeeld/WoordKnip.tsx'), 'utf8');
  const bijlageKaart = readFileSync(join(root, 'src/MailBijlageKaart.tsx'), 'utf8');
  const weergaveUit = readFileSync(join(root, 'src/weergave-uiterlijk.ts'), 'utf8');

  check(
    'uitrol-recent-v3-looptijd не містить вигаданих моделей пристроїв, фальшивого PQC-переписування чи генератора швидкості Math.sin',
    !looptijd.includes('ASUS ROG') &&
      !looptijd.includes('Galaxy S24 Ultra') &&
      !looptijd.includes('Перевірено PQC-тунель і метрики продуктивності') &&
      !looptijd.includes('Math.sin(now / 180)') &&
      looptijd.includes('threadSlowModeSecMap.set(itemId') &&
      looptijd.includes('threadCopyProtectedIds.add(itemId)'),
  );
  check(
    'server/start.ts підтримує Accept-Ranges: bytes та HTTP 206 Partial Content із двомовними помилками',
    startServer.includes('"Accept-Ranges"') &&
      startServer.includes('Content-Range') &&
      startServer.includes('res.writeHead(206') &&
      startServer.includes('Внутрішня помилка сервера'),
  );
  check(
    'WerkruimteFoutGrens захищає оболонку, WoordKnip групує вимірювання в requestAnimationFrame, MailBijlageKaart обмежує автозавантаження <= 256 КБ, а weergave-uiterlijk зливає лише брудні поля',
    appIngang.includes('WerkruimteFoutGrens') &&
      woordKnip.includes('voerGedeeldeMetingenUit') &&
      bijlageKaart.includes('KAART_AUTO_NETWERK_MAX_BYTES') &&
      weergaveUit.includes('samenvoegenServerEnLokaal'),
  );

  return einde();
}
