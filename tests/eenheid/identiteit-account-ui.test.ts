// IDENTITY-002 / AUDIT-001 / IDENTITEIT-016 · Перевірка єдиної сторінки облікового запису (13 розділів у 3 групах),
// довідкових карток «?», діалогу світлини та виправлень аудиту.
import { readFileSync } from 'node:fs';
import { IDENTITEIT_GROEPEN, IDENTITEIT_ONDERDELEN } from '../../src/identiteit/identiteit-groepen';
import { IDENTITEIT_TABS, identiteitTitel, isIdentiteitTab } from '../../src/identiteit/identiteit-tabbladen';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-account-ui');
  const pagina = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
  const foto = readFileSync('src/identiteit/Profielfoto.tsx', 'utf8');
  const css = readFileSync('src/identiteit/identiteit-account.css', 'utf8');
  const plaatsing = JSON.parse(readFileSync('scripts/plaatsing-vaste-elementen.json', 'utf8'));

  check('IDENTITEIT_TABS містить рівно 13 розділів у канонічному порядку з двомовними назвами (uk/nl)',
    IDENTITEIT_TABS.length === 13
    && IDENTITEIT_TABS.every((t) => isIdentiteitTab(t.id) && t.uk.length > 0 && t.nl.length > 0)
    && !isIdentiteitTab('onbekend')
    && identiteitTitel('personalization', 'uk') === 'Персоналізація'
    && identiteitTitel('recovery', 'nl') === 'Toegangsherstel'
    && identiteitTitel('onbekend', 'uk') === 'onbekend');

  check('IDENTITEIT-016: 13 розділів організовані в 3 змістові групи без нумерації з довідками InfoTip «?» біля заголовків',
    IDENTITEIT_GROEPEN.length === 3
    && IDENTITEIT_TABS.every((t) => Boolean(IDENTITEIT_ONDERDELEN[t.id]))
    && pagina.includes("className='ia-groepen'")
    && pagina.includes("className='ia-onderdelen'")
    && pagina.includes('<InfoTip')
    && pagina.includes("className='ia-sectie ia-paneel'")
    && !pagina.includes('padStart(2, '));

  check('Profielfoto підтримує 3 джерела фото (apparaat, dienst, link), центровану камеру та окремий смітничок',
    foto.includes("className='ia-avatar-camera'")
    && foto.includes("className='ia-avatar-prullenbak'")
    && foto.includes("setBron('apparaat')")
    && foto.includes("setBron('dienst')")
    && foto.includes("setBron('link')")
    && foto.includes("className='ia-dialoog-achtergrond'"));

  check('Аудит cbeb3d0 + BLOKKEN-001: камера 22×22 px у правому нижньому куті аватара, смітничок 24×24 px угорі праворуч без перекриття',
    /\.ia-avatar-camera\s*\{[\s\S]*?right:\s*-2px;[\s\S]*?bottom:\s*-2px;[\s\S]*?width:\s*22px;[\s\S]*?height:\s*22px;/.test(css)
    && !/\.ia-avatar-camera\s*\{[^}]*translate\(-50%/.test(css)
    && /\.ia-avatar-prullenbak\s*\{[\s\S]*?top:\s*-6px;[\s\S]*?right:\s*-6px;[\s\S]*?width:\s*24px;[\s\S]*?height:\s*24px;/.test(css));

  check('Аудит a318ba0 (проблема 3): модальне вікно фото (.ia-dialoog-achtergrond) має z-index 99500 вище шапки (.app-header 99000) і безпечний відступ зверху',
    /\.ia-dialoog-achtergrond\s*\{[\s\S]*?padding-top:\s*max\(var\(--ruimte-4\),\s*calc\(76px\s*\+\s*env\(safe-area-inset-top,\s*0px\)\)\);[\s\S]*?z-index:\s*99500;/.test(css)
    && Array.isArray(plaatsing.toegestaan)
    && plaatsing.toegestaan.some((l: { sleutel?: string }) => l.sleutel?.includes('.ia-dialoog-achtergrond')));

  check('IDENTITEIT-016: компактна центрована розкладка (max-width: 980px), відсутність мертвих класів .ia-toc та .ia-vormgeving',
    !css.includes('.ia-toc')
    && !css.includes('.ia-vormgeving')
    && css.includes('max-width: 980px;')
    && /\.ia-sectie\s*\{[\s\S]*?scroll-margin-top:/.test(css));

  return einde();
}
