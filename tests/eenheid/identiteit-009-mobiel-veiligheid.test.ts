// IDENTITEIT-009: мобільна адаптація всіх трьох режимів id.tarasevych.com («Макет», «Студія», «Класичний») та екрана входу,
// безпека завантаження й скидання світлини профілю, об'єднання паралельних запитів читання та усунення дублювання панелей доступу.
// Mobiele aanpassing van alle drie de weergaven van id.tarasevych.com («Ontwerp», «Studio», «Klassiek») en het aanmeldscherm,
// veiligheid van profielfoto's, bundeling van gelijktijdige leesverzoeken en opheffen van dubbele toegangspanelen.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-009-mobiel-veiligheid');

  const backend = readFileSync('backend/index.ts', 'utf8');
  const app = readFileSync('src/App.tsx', 'utf8');
  const verenigd = readFileSync('src/VerenigdDienstApp.tsx', 'utf8');
  const instellingen = readFileSync('src/InstellingencentrumWeergave.tsx', 'utf8');
  const profielfoto = readFileSync('src/identiteit/Profielfoto.tsx', 'utf8');
  const leesCache = readFileSync('src/lees-cache.ts', 'utf8');
  const toegangslaag = readFileSync('src/ToegangslaagWeergave.tsx', 'utf8');
  const sleutelkluis = readFileSync('src/SleutelkluisSectie.tsx', 'utf8');
  const herstelcodes = readFileSync('src/HerstelcodesSectie.tsx', 'utf8');
  const sessies = readFileSync('src/SessiesOverzicht.tsx', 'utf8');
  const aanmeldPanelen = readFileSync('src/aanmeld-vnext/AanmeldVnextPanelen.tsx', 'utf8');
  const am3Instellingen = readFileSync('src/accountmenu-v3/AccountMenuV3Instellingen.tsx', 'utf8');
  const canoniekCss = readFileSync('src/canoniek-omlijsting.css', 'utf8');
  const pagina = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
  const groepen = readFileSync('src/identiteit/identiteit-groepen.ts', 'utf8');
  const accountCss = readFileSync('src/identiteit/identiteit-account.css', 'utf8');
  const centrumCss = readFileSync('src/instellingencentrum.css', 'utf8');
  const themaCss = readFileSync('src/thema/thema-instellingen.css', 'utf8');
  const menuCss = readFileSync('src/menu-v2.css', 'utf8');
  const toegangCss = readFileSync('src/toegangslaag.css', 'utf8');
  const aanmeldVnextCss = readFileSync('src/aanmeld-vnext/aanmeld-vnext.css', 'utf8');
  const aanmeldHerontwerpCss = readFileSync('src/aanmeld-herontwerp.css', 'utf8');

  // 1. Безпека та повноцінне скидання власної світлини профілю.
  check(
    'сервер зберігає сервісну світлину providerPicture і скидає власну світлину за запитом reset: true із записом до журналу аудиту',
    backend.includes('providerPicture?: string') &&
      backend.includes('body.reset===true') &&
      backend.includes("'owner.profile.photo.reset'"),
  );
  check(
    'обидва кореневі застосунки й центр налаштувань підтримують скидання світлини (File | null → {reset:true}) та ознаку customPicture',
    app.includes('changeProfilePhoto=async(file:File|null)') &&
      app.includes('{reset:true}') &&
      // IDENTITEIT-015 (profiel-blokken): у центрі налаштувань (id.*) до File | null додано 'geen' («Без фото»); скидання {reset:true} лишилося.
      verenigd.includes("changeProfilePhoto=async(file:File|null|'geen')") &&
      verenigd.includes('{reset:true}') &&
      instellingen.includes('eigenFoto={Boolean(p.user.customPicture)}') &&
      instellingen.includes("onFoto?:(file:File|null|'geen')=>Promise<unknown>"),
  );
  check(
    'Profielfoto обмежує час очікування (10 с), заголовок переходу (no-referrer), розмір за посиланням (8 МБ) та розмір файла (12 МБ) і викликає onFoto(null) при скиданні',
    profielfoto.includes('MAX_URL_FOTO_BYTES = 8 * 1024 * 1024') &&
      profielfoto.includes('MAX_APPARAAT_FOTO_BYTES = 12 * 1024 * 1024') &&
      profielfoto.includes('new AbortController()') &&
      profielfoto.includes("referrerPolicy: 'no-referrer'") &&
      profielfoto.includes('await onFoto(null)') &&
      profielfoto.includes("e.currentTarget.value = ''"),
  );

  // 2. Швидкодія: об'єднання одночасних запитів читання й монтування лише одного активного розділу.
  check(
    'lees-cache об’єднує паралельні запити swrPost за одним ключем і очищує чергу при зміні облікового запису чи скиданні',
    leesCache.includes('const lopend = new Map<string, Promise<{ data: unknown }>>()') &&
      leesCache.includes('lopend.clear()') &&
      leesCache.includes('lopend.delete(k)'),
  );
  check(
    'панелі доступу, сховище ключів і коди відновлення використовують swrPost та скидають збережений стан через leesVergeten після змін',
    toegangslaag.includes("swrPost<Partial<Snapshot>>") &&
      toegangslaag.includes("leesVergeten('/api/owner/access/snapshot')") &&
      sleutelkluis.includes('swrPost<Overzicht>') &&
      sleutelkluis.includes('leesVergeten(`${P}/stand`)') &&
      herstelcodes.includes("swrPost<Overzicht>('/api/owner/access/recovery/overzicht'") &&
      herstelcodes.includes("leesVergeten('/api/owner/access/recovery/overzicht')"),
  );
  check(
    'єдиний вигляд монтує лише активний розділ, а ToegangslaagWeergave в режимі identity обмежує вивід через alleen без дублювання methods/security/recovery',
    pagina.includes('actieveSectie.inhoud') &&
      toegangslaag.includes("const alleen=mode==='identity'&&['methods','security','recovery'].includes(tab)"),
  );
  check(
    'огляд сесій підвантажує активні сесії при першому показі на об’єднаній сторінці, а вбудовані панелі способів входу не перехоплюють прокрутку сторінки',
    sessies.includes('p.onRefresh()') && aanmeldPanelen.includes("!gEl.closest?.('.ia-inline')"),
  );

  // 3. Мобільна геометрія й зручність єдиного вигляду та екрана входу.
  check(
    'правило flat-content оболонки не зрізає заокруглення й рамки карток у центрі облікового запису (.ia-account)',
    !/flat-content'\]\s*\.canonical-content\s*:where\(section[^}]*border-radius:0/.test(canoniekCss), // ANKERS-002: правило прибрано цілком
  );
  check(
    'єдиний вигляд на телефоні має компактні вкладки трьох груп і горизонтальну смугу розділів без роздутої сітки й сенсорну зону 44×44 px для скидання світлини',
    pagina.includes("className='ia-groepen'") &&
      pagina.includes("className='ia-onderdelen'") &&
      !pagina.includes('ia-toc') &&
      !accountCss.includes('grid-template-columns: 1fr 1fr;') &&
      accountCss.includes('.ia-avatar-prullenbak::after'),
  );
  check(
    'мобільна таблиця стилів identiteit-account.css забезпечує висоту дотику ≥ 44 px для груп і розділів та приховує опис груп на вузьких екранах',
    accountCss.includes('@media (max-width: 640px)') &&
      accountCss.includes('min-height: var(--tik-hoogte, 44px);') &&
      accountCss.includes('.ia-groep-tekst small {\n    display: none;'),
  );
  check(
    'застарілі ключі та параметри альтернативних макетів безпечно прибираються через ruimVerouderdeVormgevingOp без повернення старих шарів',
    groepen.includes('export function ruimVerouderdeVormgevingOp()') &&
      pagina.includes('ruimVerouderdeVormgevingOp()'),
  );
  check(
    'редактор видимості меню має узгоджену 4-колонкову сітку (і 3 колонки на телефоні), а вкладені налаштування тем, меню, доступу й екрана входу адаптовано до 320 px',
    centrumCss.includes('grid-template-columns:40px minmax(0,1fr) 44px minmax(140px,190px)') &&
      centrumCss.includes('grid-template-columns:36px minmax(0,1fr) 44px') &&
      am3Instellingen.includes("className='am3-instellingen-kaart'") &&
      themaCss.includes('@media (max-width:640px)') &&
      menuCss.includes('.menu-dock-transparantie{flex-wrap:wrap}') &&
      toegangCss.includes('.toegang-wijziging-details{grid-template-columns:1fr}') &&
      aanmeldVnextCss.includes('@media (max-width: 640px)') &&
      aanmeldHerontwerpCss.includes('width:min(370px,calc(100vw - 32px))'),
  );

  const passkeysSectie = readFileSync('src/ToegangssleutelsSectie.tsx', 'utf8');
  const toegangscodes = readFileSync('src/Toegangscodes.tsx', 'utf8');
  const catalogus = readFileSync('src/aanmeld-vnext/onderdelen/AanbiederCatalogus.tsx', 'utf8');
  const apbLuisteraar = readFileSync('src/apparaat-bevestiging/Luisteraar.tsx', 'utf8');
  const apbInstellingen = readFileSync('src/apparaat-bevestiging/InstellingenSectie.tsx', 'utf8');
  const apbCss = readFileSync('src/apparaat-bevestiging/apparaat.css', 'utf8');
  const telegramSectie = readFileSync('src/telegram-aanmelden/TelegramSectie.tsx', 'utf8');
  const telegramCss = readFileSync('src/telegram-aanmelden/telegram.css', 'utf8');
  check(
    'ключі доступу, підтвердження з іншого пристрою та секція Telegram захищені від несподіваних відповідей мережі, дубльованих id і горизонтального розпирання на 320 px',
    passkeysSectie.includes('data?.passkeys?.length||0') &&
      passkeysSectie.includes("leesVergeten('/api/owner/access/passkeys/lijst')") &&
      sleutelkluis.includes("const houders=Array.isArray(o?.houders)?o.houders:[];") &&
      herstelcodes.includes('const codeRegels=Array.isArray(o?.codes)?o.codes:[];') &&
      toegangscodes.includes('if(Array.isArray(d.codes))setData(') &&
      catalogus.includes('Array.isArray(live?.sleutels)') &&
      telegramSectie.includes('!Array.isArray(r.koppelingen) || !r.code || !r.status') &&
      apbLuisteraar.includes('if (!r || !Array.isArray(r.verzoeken)) return;') &&
      apbInstellingen.includes('const titelId = useId();') &&
      apbInstellingen.includes('if (!r || !r.beheer || !r.voorkeuren || !r.teller) return;') &&
      apbCss.includes('max-width:min(100%,320px)') &&
      apbCss.includes('.apb-tabel thead{display:none}') &&
      telegramCss.includes('.tga-sectie-kop{display:flex;flex-wrap:wrap;') &&
      telegramCss.includes('.tga-identiteit{flex-wrap:wrap}'),
  );

  // 4. Дотримання мовного закону у змінених файлах категорії ідентичності (відсутність заборонених літер).
  const verboden = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
  const bestanden = [
    profielfoto,
    leesCache,
    toegangslaag,
    sleutelkluis,
    herstelcodes,
    passkeysSectie,
    toegangscodes,
    catalogus,
    sessies,
    aanmeldPanelen,
    am3Instellingen,
    pagina,
    groepen,
    accountCss,
    apbLuisteraar,
    apbInstellingen,
    apbCss,
    telegramSectie,
    telegramCss,
  ];
  check(
    'жоден змінений файл розділу ідентичності не містить заборонених літер російської абетки',
    bestanden.every((inhoud) => !verboden.test(inhoud)),
  );

  return einde();
}
