import { Paperclip } from 'lucide-react';
import { BIJLAGE_MATEN, bijlageMaatVan, type BijlageMaat } from '../../shared/bijlage-voorbeeld-maat';

const LABEL: Record<BijlageMaat, [string, string]> = {
  S: ['S', 'S'],
  M: ['M', 'M'],
  L: ['L', 'L'],
  XL: ['XL', 'XL'],
  scherm: ['Екран', 'Scherm'],
};

/** Швидкі налаштування: режим скріпки й розмір спливного/вбудованого перегляду вкладення (блок 3, п. 6.2). */
export default function BijlageMaatKeuze({
  waarde,
  onKies,
  speldActief = false,
  onKiesSpeld,
  lang,
}: {
  waarde: unknown;
  onKies: (maat: BijlageMaat) => void;
  speldActief?: boolean;
  onKiesSpeld?: () => void;
  lang: 'uk' | 'nl';
}) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const huidig = bijlageMaatVan(waarde);
  return (
    <section className='mail-compact-block mail-bijlage-maat'>
      <header><strong>{t('Вкладення', 'Bijlagen')}</strong></header>
      <div role='group' aria-label={t('Розмір перегляду вкладення', 'Grootte van de bijlagevoorvertoning')}>
        {onKiesSpeld && (
          <button
            type='button'
            aria-pressed={Boolean(speldActief)}
            data-bijlage-maat='indicator'
            onClick={onKiesSpeld}
          >
            <Paperclip size={13} aria-hidden='true' />
            <span>{t('Скріпка', 'Paperclip')}</span>
          </button>
        )}
        {BIJLAGE_MATEN.map((id) => (
          <button
            type='button'
            key={id}
            aria-pressed={!speldActief && huidig === id}
            data-bijlage-maat={id}
            onClick={() => onKies(id)}
          >
            {t(LABEL[id][0], LABEL[id][1])}
          </button>
        ))}
      </div>
      <p>
        {speldActief
          ? t(
              'У рядках і картках показується компактна скріпка; натисніть на неї, щоб розгорнути або згорнути вкладення.',
              'Rijen en kaarten tonen een compacte paperclip; klik erop om bijlagen uit of in te klappen.',
            )
          : t(
              'На дотик вкладення відкривається дотиком, не наведенням.',
              'Op een aanraakscherm opent een bijlage met een tik, niet met aanwijzen.',
            )}
      </p>
    </section>
  );
}
