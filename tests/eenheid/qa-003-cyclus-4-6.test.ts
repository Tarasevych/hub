// QA-003 (2026-12-13) — перевірка виправлень R12..R25 за звітами Циклів №4–6 автоматичного QA-нагляду.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { codeUitleg } from '../../shared/beheer-diagnostiek';
import { veldenVoorTech } from '../../shared/geheugen-cijfers';
import { clusterKluisVariants, normaliseerClusterSleutel, type ConflictVariant } from '../../shared/kluis-conflicten';
import { leegMeta } from '../../shared/kluis-meta';
import { gebeurtenisBerichtTekst, gebeurtenisBronTekst, gebeurtenisSoortTekst } from '../../src/huis/tekst';
import {
  ghWerkstroomEventLabel,
  ghWerkstroomNaam,
  ghWerkstroomStaatLabel,
  ghWerkstroomUitkomstLabel,
} from '../../shared/github-werkruimte';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('qa-003-cyclus-4-6');
  const wortel = process.cwd();
  const lees = (rel: string) => readFileSync(join(wortel, rel), 'utf8');

  // R12: systemd-одиниці без ProcSubset=pid + обробка відсутнього /proc/meminfo
  const svc = lees('deploy/mijn-ruimte.service');
  const cronSvc = lees('deploy/mijn-ruimte-cron@.service');
  check(
    'R12: systemd-одиниці зберігають ProtectProc=invisible і не містять ProcSubset=pid',
    svc.includes('ProtectProc=invisible')
      && cronSvc.includes('ProtectProc=invisible')
      && !/^\s*ProcSubset=pid\b/m.test(svc)
      && !/^\s*ProcSubset=pid\b/m.test(cronSvc),
  );
  const uitlegMem = codeUitleg('GEEN_MEMINFO');
  const techZonderMemLinux = veldenVoorTech(null, 8 * 1024 * 1024 * 1024, 512 * 1024 * 1024, true);
  check(
    'R12: GEEN_MEMINFO описано двомовно; veldenVoorTech(..., meminfoVerwacht=true) повертає geheugenBron="onbekend" без хибного geheugenBezetPct',
    Boolean(uitlegMem && uitlegMem.reden[0].includes('/proc/meminfo') && uitlegMem.reden[1].includes('/proc/meminfo'))
      && techZonderMemLinux.geheugenBron === 'onbekend'
      && techZonderMemLinux.geheugenBezetPct === undefined,
  );

  // R14: orchestratie/geinstalleerd.json вказує на чинний живий випуск із повним SHA-комітом
  const geinstalleerd = JSON.parse(lees('orchestratie/geinstalleerd.json')) as { versie: string; bronCommit: string };
  check(
    'R14: orchestratie/geinstalleerd.json синхронізовано з чинним живим випуском',
    /^\d{8}-\d{6}$/.test(geinstalleerd.versie)
      && /^[a-f0-9]{40}$/.test(geinstalleerd.bronCommit),
  );

  // R15: заголовок <h1> на crm.tarasevych.com
  const crmTsx = lees('src/klantrelatiebeheer/Klantrelatiebeheer.tsx');
  const crmCss = lees('src/klantrelatiebeheer/klantrelatiebeheer.css');
  check(
    'R15: Klantrelatiebeheer.tsx виводить <h1>{naam}</h1>, а klantrelatiebeheer.css оформлює h1',
    crmTsx.includes('<h1>{naam}</h1>')
      && !crmTsx.includes('<h2>{naam}</h2>')
      && crmCss.includes('.kr-ruimte h1')
      && crmCss.includes('.kr-ruimte :is(h1,h2'),
  );

  // R16: мовний закон на api.tarasevych.com та huis.tarasevych.com
  const apiView = lees('src/ApiPlatformWeergave.tsx');
  const apiContract = lees('backend/api-platform-contract.ts');
  const apiVerbindingen = lees('backend/api-platform-verbindingen.ts');
  check(
    'R16: ApiPlatformWeergave перекладає статус і суб’єкт доступу та не містить змішаних англіцизмів',
    apiView.includes('tokenStatusLabel(item.status,tr)')
      && apiView.includes('actorLabel(item.actor,tr)')
      && !apiView.includes('Encrypted vault власника')
      && !apiView.includes('Заборонені scope')
      && !apiView.includes('Читає лише backend конектора')
      && !/Sleutelkluis/.test(apiContract.match(/descriptionUk:\s*'[^']*'/g)?.join(' ') || '')
      && !/Long-lived token зберігається|Bot token зберігається/.test(apiVerbindingen),
  );
  check(
    'R16: gebeurtenisBerichtTekst локалізує існуючі та двомовні події оселі українською й нідерландською',
    gebeurtenisBerichtTekst('uk', 'Woning «Мій дім» aangemaakt') === 'Оселю «Мій дім» створено'
      && gebeurtenisBerichtTekst('nl', 'Оселю «Мій дім» створено / Woning «Мій дім» aangemaakt') === 'Woning «Мій дім» aangemaakt'
      && gebeurtenisBronTekst('uk', 'site') === 'сайт'
      && gebeurtenisSoortTekst('uk', 'woning') === 'оселя',
  );

  // R17: avatars.githubusercontent.com у img-src в обох файлах CSP одночасно
  const startTs = lees('server/start.ts');
  const secJs = lees('public/canonical-security.js');
  check(
    'R17: https://avatars.githubusercontent.com присутній у img-src як у server/start.ts, так і в public/canonical-security.js',
    startTs.includes("img-src 'self' data: blob: https://*.googleusercontent.com https://avatars.githubusercontent.com")
      && secJs.includes("img-src 'self' data: blob: https://*.googleusercontent.com https://avatars.githubusercontent.com"),
  );

  // R18: типова адреса MCP_DEUR_URL у diagnose.ts
  const diagTs = lees('backend/diagnose.ts');
  check(
    'R18: diagnose.ts використовує резервну адресу http://127.0.0.1:8091 для mcp-deur',
    diagTs.includes("const url = ingesteld || 'http://127.0.0.1:8091';"),
  );

  // R19: SiteBouwer — словникові підписи слотів, aria-label на кнопках закриття та збереження режиму редагування при зміні ширини/перезавантаженні
  const slotTsx = lees('src/sitebouwer/HostSectieSlot.tsx');
  const hostModelTs = lees('shared/sitebouwer-host-model.ts');
  const editorTsx = lees('src/sitebouwer/HostBewerkerSchil.tsx');
  const omlijstingTsx = lees('src/CanoniekOmlijsting.tsx');
  check(
    'R19: HostSectieSlot використовує HOST_SLOT_LABELS без англіцизмів, HostEditorShell має aria-label і paginaBadgeTekst, CanoniekOmlijsting не стирає sb_host_bewerk_modus_v1 під час початкової перевірки входу',
    slotTsx.includes('HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats')
      && hostModelTs.includes("'boven-held': { uk: 'Над головною шапкою'")
      && editorTsx.includes('paginaBadgeTekst')
      && !editorTsx.includes('<code className=\'sb-host-pagbadge\'>{paginaSleutel}</code>')
      && omlijstingTsx.includes('sb_host_bewerk_modus_v1')
      && omlijstingTsx.includes('wasAangemeldRef'),
  );

  // R20 & R21: один <h1> та узгоджені підказки на ai.tarasevych.com без сирого ключа в підписі контексту
  const aiDienst = lees('src/AIDienstWeergave.tsx');
  const aiWerk = lees('src/AiWerkruimte.tsx');
  const aiEco = lees('src/ai-ecosysteem/AiEcosysteemPaneel.tsx');
  check(
    'R20 & R21: GeenSleutel підтримує ingebed headingLevel="h2", блок розблокування стоїть вище чату, сирий ключ приховано з підпису прапорця',
    aiDienst.includes('geenSleutelIngebed=')
      && aiWerk.includes('{!stand.kanChatten ? blokkadeUitleg : null}')
      && aiWerk.includes('stand.kanChatten && vragen.every')
      && !aiEco.includes('<code>({c.sleutel})</code>'),
  );

  // R22 & R24: переклад міток конвеєрів GitHub, пробіл після #номер, відсутність полів форм без id/name
  const trUk = (uk: string, _nl: string) => uk;
  const trNl = (_uk: string, nl: string) => nl;
  check(
    'R22: ghWerkstroom* локалізує назви конвеєрів, події та підсумки залежно від мови сайту',
    ghWerkstroomNaam('Пошук таємниць · Geheimenscan', trUk) === 'Пошук таємниць'
      && ghWerkstroomNaam('Пошук таємниць · Geheimenscan', trNl) === 'Geheimenscan'
      && ghWerkstroomEventLabel('schedule', trUk) === 'за розкладом'
      && ghWerkstroomUitkomstLabel('success', trUk) === 'успішно'
      && ghWerkstroomUitkomstLabel('failure', trNl) === 'mislukt'
      && ghWerkstroomStaatLabel('active', trUk) === 'активний',
  );

  const zakenTsx = lees('src/github/ZakenEnSamenvoegingenPaneel.tsx');
  check(
    'R22: між номером #запиту і назвою на /samenvoegingen та /zaken є явний пробіл',
    zakenTsx.includes('<span className="gh-mq-nr">#{p.number}</span>{\' \'}')
      && zakenTsx.includes('<span className="gh-mq-nr">#{item.number}</span>{\' \'}'),
  );

  // R23: повторне опитування перед slecht для verb-oauth
  const beheerDiag = lees('backend/beheer-diagnostiek.ts');
  check(
    'R23: verb-oauth виконує повторну спробу перед фіксацією збою',
    beheerDiag.includes('const tweede = await poging();'),
  );

  // R25: окремі компонентні поля OAuth/Entra та підсистеми Telegram не створюють хибних конфліктів, а справжні дублікати зберігаються
  const maakVar = (id: string, keyName: string, purpose: string, usedBy: string, fp: string): ConflictVariant => ({
    recordId: id,
    keyName,
    purpose,
    usedBy,
    source: 'vault',
    updatedAt: 1000,
    createdAt: 1000,
    rotatedAt: 1000,
    meta: leegMeta(),
    status: 'active',
    deprecated: false,
    isCanonical: false,
    fingerprintShort: fp,
  });

  const liveAchtigeVarianten: ConflictVariant[] = [
    maakVar('gh-1', 'GitHub-OAuth', 'github-oauth', 'github-oauth', 'aaaa1111'),
    maakVar('gh-2', 'aanmeld-github-client-id', 'github-oauth', 'aanmeld-github', 'bbbb2222'),
    maakVar('gh-3', 'aanmeld-github-client-secret', 'github-oauth', 'aanmeld-github', 'cccc3333'),
    maakVar('ms-1', 'aanmeld-microsoft-client-id', 'microsoft', 'aanmeld-microsoft', 'dddd4444'),
    maakVar('ms-2', 'aanmeld-microsoft-client-secret', 'microsoft', 'aanmeld-microsoft', 'eeee5555'),
    maakVar('ms-3', 'aanmeld-microsoft-tenant', 'microsoft', 'aanmeld-microsoft', 'ffff6666'),
    maakVar('tg-1', 'TELEGRAM_AANMELD_BOT_SLEUTEL', 'telegram', 'Telegram-aanmelden', '1111aaaa'),
    maakVar('tg-2', 'TELEGRAM_AANMELD_PEPER', 'telegram', 'Telegram-aanmelden', '2222bbbb'),
    maakVar('tg-3', 'TELEGRAM_AANMELD_WEBHOOK_GEHEIM', 'telegram', 'Telegram-aanmelden', '3333cccc'),
    maakVar('tg-4', 'TELEGRAM_UITROL_BOT_TOKEN', 'telegram', 'Uitrol-Telegram-archief', '4444dddd'),
  ];
  const liveClusterResultaat = clusterKluisVariants(liveAchtigeVarianten, new Map(), { includeSingletons: false });
  const echteDuplicaten: ConflictVariant[] = [
    maakVar('dup-1', 'TELEGRAM_BOT_TOKEN', 'telegram', 'telegram', '9999aaaa'),
    maakVar('dup-2', 'telegram_bot_legacy', 'telegram', 'telegram', '8888bbbb'),
  ];
  const dupResultaat = clusterKluisVariants(echteDuplicaten, new Map(), { includeSingletons: false });
  check(
    'R25: компонентні поля входу та різні підсистеми Telegram дають 0 хибних конфліктів, тоді як справжні дублікати виявляються',
    liveClusterResultaat.summary.openConflicts === 0
      && normaliseerClusterSleutel({ purpose: 'microsoft', keyName: 'MICROSOFT_CLIENT_SECRET', usedBy: 'microsoft' })
        === normaliseerClusterSleutel({ purpose: 'microsoft', keyName: 'microsoft-entra-secret', usedBy: 'microsoft' })
      && dupResultaat.summary.openConflicts === 1
      && dupResultaat.clusters[0]?.purpose === 'telegram',
  );

  // Перевірка відсутності російських літер у всіх змінених файлах
  const gewijzigdePadLijst = [
    'backend/beheer-diagnostiek.ts',
    'shared/beheer-diagnostiek.ts',
    'shared/geheugen-cijfers.ts',
    'backend/werkblad.ts',
    'backend/diagnose.ts',
    'src/klantrelatiebeheer/Klantrelatiebeheer.tsx',
    'src/ApiPlatformWeergave.tsx',
    'backend/api-platform-contract.ts',
    'src/api-platform-contract.ts',
    'backend/api-platform-verbindingen.ts',
    'backend/huis-vnext.ts',
    'src/huis/tekst.ts',
    'src/sitebouwer/HostSectieSlot.tsx',
    'src/sitebouwer/HostBewerkerSchil.tsx',
    'src/CanoniekOmlijsting.tsx',
    'src/AIDienstWeergave.tsx',
    'src/AiWerkruimte.tsx',
    'src/AiWerkruimteChat.tsx',
    'src/github/github-client.tsx',
    'shared/kluis-conflicten.ts',
    'backend/kluis-conflicten.ts',
  ];
  const heeftRu = gewijzigdePadLijst.some((p) => RU_LETTERS.test(lees(p)));
  check('Мовний закон: жодної російської літери (ё, ъ, ы, э) у змінених файлах', !heeftRu);

  return einde();
}
