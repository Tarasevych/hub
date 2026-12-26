// Налаштування масштабу спадного меню облікового запису у розділі «Меню» (IDENTITEIT-008 / OPRUIM-001).
// Зафіксовано єдиний затверджений режим подання: 'orbita' (Орбіта світлин із вбудованим розкривним списком облікових записів).
import {
  herstelAccountmenuV3Schaal,
  SCHAAL_STANDAARD,
  useAccountmenuV3Voorkeuren,
} from './accountmenu-v3-voorkeuren';

export function AccountMenuV3Instellingen({ lang }: { lang: 'uk' | 'nl' }) {
  const voorkeuren = useAccountmenuV3Voorkeuren();
  const uk = lang === 'uk';

  return (
    <section className='am3-instellingen-kaart' data-am3-instellingen='1'>
      <div className='am3-instellingen-kop'>
        <strong>{uk ? 'Вигляд спадного меню облікового запису' : 'Weergave van het accountmenu'}</strong>
        <small>
          {uk
            ? 'Активний режим — «Орбіта світлин»: поточний запис по центру, інші облікові записи — кружечками обабіч та у розкривному списку нижче (з’являється автоматично, коли збережено більше одного запису).'
            : 'Actieve weergave — «Profielfoto-orbita»: het actieve account in het midden, andere accounts als cirkels ernaast en in de uitklaplijst eronder (verschijnt automatisch bij meerdere accounts).'}
        </small>
      </div>

      <div className='am3-instellingen-schaal'>
        <span>
          {uk
            ? `Масштаб вікна меню: ${Math.round(voorkeuren.schaal * 100)}% (змінюється розтягуванням за нижній кутик)`
            : `Vensterschaal: ${Math.round(voorkeuren.schaal * 100)}% (aanpasbaar via de onderste hoek)`}
        </span>
        {voorkeuren.schaal !== SCHAAL_STANDAARD ? (
          <button
            type='button'
            className='am3-schaal-knop'
            data-am3-herstel-schaal='1'
            onClick={() => herstelAccountmenuV3Schaal()}
          >
            {uk ? 'Скинути до 100%' : 'Herstellen naar 100%'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

