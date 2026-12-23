// Модульні випробування Wave 2 (MELDINGEN-001): швидкість рендерингу, портали, антифлуд, живі посилання та прибирання.
// Eenheidstests voor Golf 2 (MELDINGEN-001): rendersnelheid, portalen, vloedbeperking, echte links en opschoning.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('meldingen-001-snelheid-en-koppelingen');
  const root = process.cwd();
  const lees = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');

  const centrum = lees('src/CanoniekMeldingencentrum.tsx');
  const centrumCss = lees('src/canoniek-meldingencentrum.css');
  const plaatsingCss = lees('src/plaatsing/plaatsing.css');
  const opslag = lees('src/meldingen/ecosysteem/ecosysteem-opslag.ts');
  const portaal = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  const portaalCss = lees('src/meldingen/ecosysteem/meldingen-ecosysteem.css');
  const veeg = lees('src/meldingen/ecosysteem/MeldingVeegKaart.tsx');
  const groepering = lees('src/meldingen/ecosysteem/MeldingGroeperingPaneel.tsx');
  const register = lees('src/identiteit/melding/MeldingRegisterVerkenner.tsx');
  const meldingPagCss = lees('src/identiteit/melding/melding-pagina.css');
  const backendIndex = lees('backend/index.ts');
  const backendEco = lees('backend/meldingen-ecosysteem.ts');
  const nieuwApp = lees('backend/nieuw-apparaat.ts');
  const codesBackend = lees('backend/toegangscodes.ts');
  const meldLink = lees('shared/melding-link.ts');
  const tolk = lees('shared/meldingen-ecosysteem/tolk.ts');
  const pulsKern = lees('shared/meldingen-puls/kern.ts');
  const journaal = lees('shared/beheer-journaal.ts');
  const uitrolBlok = lees('src/uitrol/recent-v3/UitrolRecentV3Blok.tsx');
  const uitrolLooptijd = lees('src/uitrol/recent-v3/uitrol-recent-v3-looptijd.ts');

  // 1. Продуктивність, гідратація та портали
  check(
    '1. CanoniekMeldingencentrum не запускає 40мс setInterval і використовує GPU/setTimeout таймер',
    !centrum.includes('setInterval(() => {') &&
      centrum.includes('window.setTimeout') &&
      centrum.includes('useCallback') &&
      centrum.includes('dokRandenRef'),
  );
  check(
    '2. Портал сповіщень виносить тост у document.body через .canonical-toast-portaal зі збереженням мобільних CSS-правил',
    centrum.includes("className='canonical-toast-portaal'") &&
      centrum.includes('createPortal(toastLaag, document.body)') &&
      centrumCss.includes('.canonical-toast-portaal') &&
      plaatsingCss.includes('html body .canonical-toast-portaal .canonical-notification-toast') &&
      plaatsingCss.includes('html body .canonical-chrome .canonical-notification-toast'),
  );
  check(
    '3. Лічильник дзвіночка чекає на гідратацію (gehydrateerd) або явний анонімний префікс',
    opslag.includes('gehydrateerd') &&
      opslag.includes('setGehydrateerd(true)') &&
      centrum.includes('const toonBelTeller = eco.gehydrateerd || isAnonMeldingScope(p.scope) || eco.stroom.length > 0;') &&
      !centrum.includes("scope !== 'anon'") &&
      !centrum.includes("scope === 'anon'"),
  );
  check(
    '4. MeldingVeegKaart використовує єдиний спільний IntersectionObserver, content-visibility: hidden на згорнутому й ліниве розкриття важких блоків',
    veeg.includes('abonneerZichtKaart') &&
      !veeg.includes('obs.observe(el)') &&
      veeg.includes("<div className='mel-kaart-details' hidden={!open}") &&
      veeg.includes('{open && (') &&
      portaalCss.includes('content-visibility: hidden'),
  );
  check(
    '5. Масові статуси й захист від шторму в БД (notifyFallbackVenster + slaGebeurtenisOp burst-ліміт + status-bulk)',
    !backendIndex.includes('.catch(() => ({ toegestaan: true }))') &&
      backendIndex.includes('notifyFallbackVenster') &&
      backendEco.includes('burstCoalesced') &&
      backendEco.includes('voerStatusBulkUit') &&
      backendEco.includes("'POST /api/owner/meldingen/ecosysteem/status-bulk'") &&
      journaal.includes("'owner.meldingen.ecosysteem.status_bulk'") &&
      opslag.includes('/api/owner/meldingen/ecosysteem/status-bulk'),
  );

  // 2. Живі посилання, API-дії та прибирання імітацій
  check(
    '6. Коди доступу й системні посилання ведуть на робочі маршрути без старих заглушок',
    nieuwApp.includes('#toegangscodes') &&
      codesBackend.includes('#toegangscodes') &&
      !nieuwApp.includes('/methods?code=') &&
      !codesBackend.includes('/methods?code=') &&
      /\bbeheer:\s*\['admin',\s*'\/updates'\]/.test(meldLink) &&
      tolk.includes('https://admin.tarasevych.com/updates'),
  );
  check(
    '7. Дії виду soort === api виконуються через api.post, а не через window.location.assign чи <a>',
    veeg.includes("if (actie.soort === 'api')") &&
      veeg.includes('await api.post(veiligeApiUrl') &&
      veeg.includes("actie.soort !== 'api' && veiligeHref") &&
      veeg.includes("act.soort !== 'api' && actHref"),
  );
  check(
    '8. Маршрути схвалення, ?uitrol= та AI/GitHub посилання у випусках відповідають живим якорям і не містять фейкових URL',
    uitrolLooptijd.includes('https://id.tarasevych.com/security#aanmeldmethoden-passkeys') &&
      uitrolLooptijd.includes('https://id.tarasevych.com/security#aanmeldmethoden-sleutels') &&
      uitrolLooptijd.includes('https://id.tarasevych.com/security#aanmeldmethoden-2fa') &&
      uitrolLooptijd.includes('https://admin.tarasevych.com/updates?uitrol=') &&
      uitrolLooptijd.includes('item.githubReleaseUrl ||') &&
      !uitrolLooptijd.includes('pqc001hubdemo') &&
      !uitrolLooptijd.includes('v20261210-071000') &&
      !uitrolLooptijd.includes('https://admin.tarasevych.com/toegang#auto-rollback'),
  );

  // 3. Аудит 05: доступність, іменування та чистота розмітки
  check(
    '9. Уніфіковані зворотні виклики onCompactModus/onVensterModus і винесені стилі заголовка порталу',
    !centrum.includes('onSwitchToClassic') &&
      !centrum.includes('onOpenVensterModus') &&
      !portaal.includes('onSwitchToClassic') &&
      !portaal.includes('onOpenVensterModus') &&
      centrum.includes('onCompactModus') &&
      portaal.includes('onVensterModus') &&
      portaalCss.includes('.mel-kop.puls-kop') &&
      !portaal.includes("style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between'"),
  );
  check(
    '10. Мертвий CSS .mp-keuze-kaart вилучено, інтерактивні кнопки не вкладені, поля форм мають id/name, а download-retry і data-loading працюють',
    !meldingPagCss.includes('.mp-keuze-kaart') &&
      !/<button[^>]*data-action="toggle"[^>]*>[\s\S]{0,600}data-action="copy-ver"/.test(uitrolLooptijd) &&
      !/<button[^>]*data-action="toggle"[^>]*>[\s\S]{0,2500}data-hold-action=/.test(uitrolLooptijd) &&
      uitrolBlok.includes('data-action="copy-ver"') &&
      uitrolLooptijd.includes("action === 'download-retry'") &&
      uitrolLooptijd.includes("btn.setAttribute('data-loading', 'true')") &&
      groepering.includes("id='gp-beveiliging-apart'") &&
      groepering.includes("id='gp-global-venster'") &&
      groepering.includes("id='gp-bundel-naam'") &&
      register.includes("id='mr-verkenner-zoek'") &&
      register.includes("id='mr-verkenner-herkomst'") &&
      register.includes("id='mr-verkenner-categorie'") &&
      register.includes("id='mr-verkenner-ruimte'") &&
      pulsKern.includes('ruweWaarden'),
  );

  // 4. Хвиля 3: Контрастні капсули 2026, безрамкові рядки, прогрів у простої та відмова від важкого розмиття GPU
  check(
    '11. Схвалений дизайн 2026 (контрастні капсули, мікро-дії при наведенні, 0 GPU-блюру вікна й requestIdleCallback-прогрів)',
    centrum.includes('requestIdleCallback') &&
      centrum.includes("void import('./meldingen/ecosysteem/MeldingenPortaal')") &&
      portaal.includes('window.requestAnimationFrame(() => {\n        onRegistreerAfgeleverd(stroom);') &&
      portaal.includes("zichtbareTekstKlas={statusFilter === sleutel ? 'puls-actieve-tab-naam' : 'puls-tab-naam'}") &&
      veeg.includes('puls-inline-onderdeel-chip') &&
      veeg.includes('puls-zweef-micro') &&
      portaalCss.includes('.mel-ecosysteem-portaal.puls-portaal .puls-kaart.is-kapsel,') &&
      portaalCss.includes('.mel-ecosysteem-portaal:is(.theme-dark, .theme-light') &&
      portaalCss.includes('background: var(--panel);') &&
      !portaalCss.includes('backdrop-filter: blur('),
  );

  return einde();
}
