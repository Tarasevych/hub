// Панель швидких дій картки сховища (R1, R3): олівець, копіювання (два блоки), показ на 30 с (око) і довідка (?).
import { Copy, Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';
import KluisHulpPopover from './KluisHulpZweefvenster';
import { kopieerMetMelding, tr, type Lang } from './kluis-taal';

export default function KluisActieBalk({
  lang,
  doel,
  naam,
  kopieerWaarde,
  kopieerLabelUk = 'назву ключа',
  kopieerLabelNl = 'sleutelnaam',
  bewerkbaar = false,
  bewerktOpen = false,
  onBewerk,
  onthulbaar = false,
  onthuldWaarde = '',
  onthuldSeconden = 0,
  onOnthul,
  onVerberg,
  verwijderbaar = false,
  onVerwijder,
  bezig = false,
  toonHulp = true,
}: {
  lang: Lang;
  doel: string;
  naam: string;
  kopieerWaarde?: string;
  kopieerLabelUk?: string;
  kopieerLabelNl?: string;
  bewerkbaar?: boolean;
  bewerktOpen?: boolean;
  onBewerk?: () => void;
  onthulbaar?: boolean;
  onthuldWaarde?: string;
  onthuldSeconden?: number;
  onOnthul?: () => void;
  onVerberg?: () => void;
  verwijderbaar?: boolean;
  onVerwijder?: () => void;
  bezig?: boolean;
  toonHulp?: boolean;
}) {
  const doelKopie = onthuldWaarde || kopieerWaarde || naam;
  const kopieOnderwerpUk = onthuldWaarde
    ? `значення «${naam}»`
    : `${kopieerLabelUk} «${naam}»`;
  const kopieOnderwerpNl = onthuldWaarde
    ? `waarde van «${naam}»`
    : `${kopieerLabelNl} «${naam}»`;

  const bewerkTip = tr(
    lang,
    'Редагувати метадані або значення на місці без створення дубліката',
    'Metadata of waarde ter plaatse bewerken zonder duplicaat aan te maken',
  );
  const kopieTip = onthuldWaarde
    ? tr(lang, 'Скопіювати відкрите значення у буфер обміну', 'Ontsleutelde waarde naar klembord kopiëren')
    : tr(lang, `Скопіювати ${kopieerLabelUk} у буфер обміну`, `${kopieerLabelNl} naar klembord kopiëren`);
  const onthulTip = onthuldWaarde
    ? tr(
        lang,
        `Приховати значення (автоприховування через ${onthuldSeconden} с)`,
        `Waarde verbergen (verbergt automatisch over ${onthuldSeconden} s)`,
      )
    : tr(
        lang,
        'Разово показати секрет на 30 с (потрібне підтвердження доступу та аудит)',
        'Geheim eenmalig 30 s tonen (vereist toegangsbevestiging en auditregel)',
      );
  const verwijderTip = tr(
    lang,
    'Видалити запис (спочатку створюється зашифрована .age-резервна копія)',
    'Record verwijderen (maakt vooraf een versleutelde .age-reservekopie)',
  );

  return (
    <div className='kl-actie-balk' role='toolbar' aria-label={tr(lang, 'Швидкі дії запису', 'Snelle acties voor record')}>
      {bewerkbaar && onBewerk ? (
        <span className='kl-actie-wrap'>
          <button
            type='button'
            className={`kl-knop is-icoon${bewerktOpen ? ' is-primair' : ''}`}
            aria-pressed={bewerktOpen}
            aria-label={bewerkTip}
            disabled={bezig}
            onClick={onBewerk}
            data-kluis-actie='bewerk'
          >
            <Pencil aria-hidden='true' size={17} />
          </button>
          <span className='kl-tooltip' role='tooltip'>
            {bewerkTip}
          </span>
        </span>
      ) : null}

      {doelKopie ? (
        <span className='kl-actie-wrap'>
          <button
            type='button'
            className='kl-knop is-icoon'
            aria-label={kopieTip}
            disabled={bezig}
            onClick={() => void kopieerMetMelding(doelKopie, kopieOnderwerpUk, kopieOnderwerpNl, lang)}
            data-kluis-actie='kopieer'
          >
            <Copy aria-hidden='true' size={17} />
          </button>
          <span className='kl-tooltip' role='tooltip'>
            {kopieTip}
          </span>
        </span>
      ) : null}

      {onthulbaar && (onOnthul || onVerberg) ? (
        <span className='kl-actie-wrap'>
          <button
            type='button'
            className='kl-knop is-icoon'
            aria-pressed={Boolean(onthuldWaarde)}
            aria-label={onthulTip}
            disabled={bezig}
            onClick={() => {
              if (onthuldWaarde) onVerberg?.();
              else onOnthul?.();
            }}
            data-kluis-actie={onthuldWaarde ? 'verberg' : 'onthul'}
          >
            {onthuldWaarde ? <EyeOff aria-hidden='true' size={17} /> : <Eye aria-hidden='true' size={17} />}
          </button>
          <span className='kl-tooltip' role='tooltip'>
            {onthulTip}
          </span>
        </span>
      ) : null}

      {verwijderbaar && onVerwijder ? (
        <span className='kl-actie-wrap'>
          <button
            type='button'
            className='kl-knop is-icoon is-gevaar'
            aria-label={verwijderTip}
            disabled={bezig}
            onClick={onVerwijder}
            data-kluis-actie='verwijder'
          >
            <Trash2 aria-hidden='true' size={17} />
          </button>
          <span className='kl-tooltip' role='tooltip'>
            {verwijderTip}
          </span>
        </span>
      ) : null}

      {toonHulp ? <KluisHulpPopover lang={lang} doel={doel} /> : null}
    </div>
  );
}
