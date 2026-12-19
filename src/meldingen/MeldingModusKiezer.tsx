// Єдиний блок налаштування масштабу та пояснень єдиної панелі сповіщень (усередині панелі та на сторінці /melding).
// Забезпечує миттєвий вибір початкового масштабу тієї самої панелі (1 колонка біля дзвіночка ↔ 2 колонки з інспектором)
// та розширених пояснень карток (uitleg-v3).

import { BookOpenCheck, Columns2, Layers, PanelTop } from 'lucide-react';
import { useEcosysteemModusActief, zetEcosysteemModusActief } from './ecosysteem/ecosysteem-opslag';
import { useMeldingWeergaveKeuze, zetMeldingWeergaveKeuze } from './weergave-keuze';

type Props = {
  lang: 'uk' | 'nl';
};

export default function MeldingModusKiezer({ lang }: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const { schaal, uitlegV3 } = useMeldingWeergaveKeuze();
  const breedActief = useEcosysteemModusActief();
  const gekozenSchaal: 'compact' | 'breed' = schaal ?? (breedActief ? 'breed' : 'compact');

  const kiesSchaal = (volgende: 'compact' | 'breed') => {
    zetMeldingWeergaveKeuze({ stijl: 'puls', schaal: volgende });
    zetEcosysteemModusActief(volgende === 'breed');
  };

  return (
    <section
      className='mvk-kaart mel-modus-kiezer'
      data-melding-modus-kiezer='1'
      aria-label={t('Масштаб єдиної панелі сповіщень та пояснень', 'Schaal van het meldingenpaneel en uitleg')}
    >
      <header className='mvk-kaart-kop'>
        <span className='mvk-tegel is-groot' data-kleur='teal' aria-hidden='true'>
          <Layers />
        </span>
        <span className='mvk-kaart-titel'>
          <strong>{t('Масштаб єдиної панелі сповіщень', 'Schaal van het meldingenpaneel')}</strong>
          <small>
            {t(
              'Обидва розміри працюють у тій самій панелі біля дзвіночка й миттєво перемикаються у шапці.',
              'Beide formaten werken in hetzelfde paneel bij de bel en wisselen direct in de kopbalk.',
            )}
          </small>
        </span>
      </header>

      <div
        className='mvk-segment'
        role='radiogroup'
        aria-label={t('Типовий масштаб панелі біля дзвіночка', 'Standaardschaal bij de bel')}
      >
        <button
          type='button'
          role='radio'
          aria-checked={gekozenSchaal === 'compact'}
          data-melding-schaal-keuze='compact'
          onClick={() => kiesSchaal('compact')}
          title={t(
            'Компактна 1-колонкова панель (~420 px) біля дзвіночка для швидкого перегляду груп',
            'Compact paneel met 1 kolom (~420 px) bij de bel voor snel overzicht van groepen',
          )}
        >
          <PanelTop aria-hidden='true' />
          <span>{t('Компактно (1 колонка)', 'Compact (1 kolom)')}</span>
        </button>
        <button
          type='button'
          role='radio'
          aria-checked={gekozenSchaal === 'breed'}
          data-melding-schaal-keuze='breed'
          onClick={() => kiesSchaal('breed')}
          title={t(
            'Розширена 2-колонкова панель (~800 px): групи ліворуч та інспектор деталей і ШІ праворуч',
            'Uitgebreid paneel met 2 kolommen (~800 px): groepen links en detailinspectie en AI rechts',
          )}
        >
          <Columns2 aria-hidden='true' />
          <span>{t('Розширено (2 колонки)', 'Uitgebreid (2 kolommen)')}</span>
        </button>
      </div>

      <div className='mvk-rij-kop mv2-schakel-rij' style={{ marginTop: '8px' }}>
        <span className='mvk-naam' style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <BookOpenCheck size={15} aria-hidden='true' />
          <span>{t('Розширені пояснення та швидкі дії в картках', 'Uitgebreide uitleg en snelle acties in kaarten')}</span>
        </span>
        <button
          type='button'
          role='switch'
          className='mvk-schakel'
          data-melding-uitleg-v3-schakel='1'
          aria-checked={uitlegV3}
          aria-label={t('Розширені пояснення та швидкі дії в картках', 'Uitgebreide uitleg en snelle acties in kaarten')}
          title={t(
            'Показує стисле пояснення причини, наступних кроків, налаштування розміру тексту та групові дії',
            'Toont beknopte uitleg over oorzaak, vervolgstappen, tekstgrootte en groepsacties',
          )}
          onClick={() => zetMeldingWeergaveKeuze({ uitlegV3: !uitlegV3 })}
        >
          <span aria-hidden='true' />
        </button>
      </div>
    </section>
  );
}
