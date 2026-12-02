// Налаштування стилю спадного меню облікового запису у розділі «Меню» (IDENTITEIT-008 / IDENTITEIT-016).
// Підтримує два узгоджені сучасні режими подання v3 (сітка minmax(min(100%, 210px), 1fr)):
//   · 'orbita' — Орбіта світлин (Режим А, типово);
//   · 'kaart'  — Секційна картка (Режим Б).
import {
  herstelAccountmenuV3Schaal,
  SCHAAL_STANDAARD,
  useAccountmenuV3Voorkeuren,
  zetAccountmenuV3Indeling,
  type AccountmenuV3Indeling,
} from './accountmenu-v3-voorkeuren';
import { useAccountmenuV3 } from './vlag';

export function AccountMenuV3Instellingen({ lang }: { lang: 'uk' | 'nl' }) {
  const v3Aan = useAccountmenuV3();
  const voorkeuren = useAccountmenuV3Voorkeuren();
  if (!v3Aan) return null;
  const uk = lang === 'uk';

  const keuzes: ReadonlyArray<{
    id: AccountmenuV3Indeling;
    titelUk: string;
    titelNl: string;
    uitlegUk: string;
    uitlegNl: string;
  }> = [
    {
      id: 'orbita',
      titelUk: 'Орбіта світлин (Режим А, типово)',
      titelNl: 'Profielfoto-orbita (Modus A, standaard)',
      uitlegUk: 'Активний запис по центру, інші записи — кружечками обабіч для миттєвого переходу.',
      uitlegNl: 'Actief account in het midden, andere accounts als cirkels ernaast om snel te wisselen.',
    },
    {
      id: 'kaart',
      titelUk: 'Секційна картка (Режим Б)',
      titelNl: 'Sectiekaart (Modus B)',
      uitlegUk: 'Велика світлина активного профілю вгорі та розкривний список записів нижче.',
      uitlegNl: 'Grote profielfoto bovenaan en een uitvouwbare lijst met accounts eronder.',
    },
  ];

  return (
    <section className='am3-instellingen-kaart' data-am3-instellingen='1'>
      <div className='am3-instellingen-kop'>
        <strong>{uk ? 'Вигляд спадного меню облікового запису' : 'Weergave van het accountmenu'}</strong>
        <small>
          {uk
            ? 'Оберіть зручний варіант спадного меню облікового запису у верхній панелі сайту.'
            : 'Kies uw gewenste variant van het uitklapmenu van het account in de bovenbalk.'}
        </small>
      </div>

      <div
        className='am3-instellingen-keuzes'
        role='group'
        aria-label={uk ? 'Режим списку облікових записів' : 'Weergavemodus voor het accountmenu'}
      >
        {keuzes.map((k) => {
          const isActief = voorkeuren.indeling === k.id;
          return (
            <button
              key={k.id}
              type='button'
              data-am3-kies-indeling={k.id}
              aria-pressed={isActief}
              className={`am3-keuze-kaart${isActief ? ' is-actief' : ''}`}
              onClick={() => zetAccountmenuV3Indeling(k.id)}
            >
              <strong>{uk ? k.titelUk : k.titelNl}</strong>
              <small>{uk ? k.uitlegUk : k.uitlegNl}</small>
            </button>
          );
        })}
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

