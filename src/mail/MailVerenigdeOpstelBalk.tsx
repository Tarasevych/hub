// Єдина функціональна панель керування паралельними чернетками, накопиченням отримувачів і чистими темами гілок (MAILGROEP-002).
// Використовується однаково в нижній панелі груп, комбінованому редакторі, вбудованих картках, читачі гілок і «Новому листі».
import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  GitMerge,
  HardDrive,
  LoaderCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  normaliseerAntwoordOnderwerp,
  normaliseerOnderwerpKern,
} from '../../shared/mail-groepering';
import {
  mailVerenigdConceptBeheer,
  platteTekstUitHtmlSnel,
  useVerenigdeConcepten,
  type VerenigdMailConcept,
} from './mail-verenigd-concepten';
import { ontleedOntvangerTekst } from './mail-ontvanger-adres-hulp';

type Taal = 'uk' | 'nl';

function korteSamenvattingVanConcept(c: VerenigdMailConcept, nl: boolean): string {
  const recips = ontleedOntvangerTekst(`${c.to},${c.cc},${c.bcc}`);
  const tekst = platteTekstUitHtmlSnel(c.html) || c.plainText;
  const sub = c.onderwerp || c.onderwerpPils[0] || '';
  const delen: string[] = [];
  if (c.titel && c.titel !== sub) delen.push(c.titel);
  if (recips.length) {
    delen.push(
      nl
        ? `${recips.length} ontv.`
        : `${recips.length} отр.`,
    );
  }
  if (c.cc.trim()) delen.push(`Cc:${ontleedOntvangerTekst(c.cc).length}`);
  if (sub) delen.push(sub.slice(0, 32));
  else if (tekst) delen.push(tekst.slice(0, 32));
  return delen.join(' · ') || (nl ? 'Concept' : 'Чернетка');
}

export function MailVerenigdeOpstelBalk({
  taal,
  actiefConceptId = '',
  contextLabel = '',
  syncStatus = 'idle',
  heeftInhoud = false,
  compact = false,
  toonAanvulToggle = true,
  onKiesConcept,
  onNieuwConcept,
  onSamengevoegd,
  onWisHuidig,
  onOpenInVenster,
}: {
  taal: Taal;
  actiefConceptId?: string;
  contextLabel?: string;
  syncStatus?: 'idle' | 'lokaal' | 'bezig' | 'server' | 'fout';
  heeftInhoud?: boolean;
  compact?: boolean;
  toonAanvulToggle?: boolean;
  onKiesConcept?: (concept: VerenigdMailConcept) => void;
  onNieuwConcept?: () => void;
  onSamengevoegd?: (merged: VerenigdMailConcept) => void;
  onWisHuidig?: () => void;
  onOpenInVenster?: () => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const snap = useVerenigdeConcepten();
  const [conceptenOpen, setConceptenOpen] = useState(false);
  const eigenConcept =
    (actiefConceptId && snap.items.find((x) => x.id === actiefConceptId))
    || null;
  const effSync = eigenConcept?.syncStatus || syncStatus;
  const andereConcepten = snap.items.filter((x) => x.id !== actiefConceptId);
  const uitklapbaarConcepten = snap.items.length > 1;
  const zichtbareConcepten = uitklapbaarConcepten && !conceptenOpen
    ? [eigenConcept || snap.items[0]].filter((x): x is VerenigdMailConcept => Boolean(x))
    : snap.items;

  const syncTekst =
    effSync === 'bezig'
      ? t('Зберігаємо…', 'Opslaan…')
      : effSync === 'server'
        ? t('У браузері + «Чернетках»', 'Browser + «Concepten»')
        : effSync === 'lokaal' || heeftInhoud
          ? t('Збережено локально', 'Lokaal bewaard')
          : t('Пам’ять чернеток готова', 'Conceptgeheugen klaar');

  return (
    <div
      className={`mail-verenigde-opstel-balk${compact ? ' is-compact' : ''}`}
      data-mail-verenigde-opstel-balk="1"
    >
      <div className="mail-verenigde-opstel-kop">
        {contextLabel && (
          <span
            className="mail-verenigde-context-badge"
            data-verenigde-context-badge="1"
            title={contextLabel}
          >
            {contextLabel}
          </span>
        )}

        <span
          className={`mail-verenigde-sync-badge is-${effSync}`}
          data-verenigde-sync-status={effSync}
          title={t(
            'Зміни отримувачів («Кому» / «Копія» / «Прихована») і тексту миттєво зберігаються в браузері й дублюються на сервер у «Чернетки».',
            'Wijzigingen in Aan / Cc / Bcc en tekst worden meteen in de browser én op de server in «Concepten» bewaard.',
          )}
        >
          {effSync === 'bezig' ? (
            <LoaderCircle size={11} className="spin" aria-hidden="true" />
          ) : effSync === 'server' ? (
            <Cloud size={11} aria-hidden="true" />
          ) : (
            <HardDrive size={11} aria-hidden="true" />
          )}
          <span>{syncTekst}</span>
        </span>

        {toonAanvulToggle && (
          <button
            type="button"
            role="checkbox"
            aria-checked={snap.aanvulModus}
            className={`mail-verenigde-aanvul-pil${snap.aanvulModus ? ' is-aan' : ''}`}
            data-opstel-aanvul-toggle="1"
            title={t(
              'Коли увімкнено, наступні кліки «Відповісти» по інших листах або підгрупах доповнюють список «Кому», не стираючи уже вибране.',
              'Indien aan, voegen volgende klikken op «Beantwoorden» ontvangers toe aan «Aan» zonder bestaande keuzes te wissen.',
            )}
            onClick={() => mailVerenigdConceptBeheer.zetAanvulModus(!snap.aanvulModus)}
          >
            <span className="mail-verenigde-vink-vak" aria-hidden="true">
              {snap.aanvulModus && <Check size={10} />}
            </span>
            <span>{t('Доповнювати «Кому»', 'Aan aanvullen')}</span>
          </button>
        )}

        <div className="mail-verenigde-opstel-acties">
          {onNieuwConcept && (
            <button
              type="button"
              className="mail-wv-mini-pil"
              data-verenigde-concept-nieuw="1"
              data-groep-concept-parkeer-en-nieuw="1"
              title={t(
                'Зберегти поточну чернетку й почати нову паралельну відповідь або новий лист',
                'Huidig concept bewaren en een nieuw parallel concept starten',
              )}
              onClick={onNieuwConcept}
            >
              <Plus size={11} aria-hidden="true" />
              <span>{t('Нова чернетка', 'Nieuw concept')}</span>
            </button>
          )}
          {onOpenInVenster && (
            <button
              type="button"
              className="mail-wv-mini-pil"
              data-opstel-open-in-venster="1"
              title={t(
                'Відкрити цю чернетку у плаваючому вікні листа зі збереженням «Кому», «Копія» і вкладень',
                'Dit concept in een zwevend venster openen met behoud van Aan, Cc en bijlagen',
              )}
              onClick={onOpenInVenster}
            >
              <ExternalLink size={11} aria-hidden="true" />
              <span>{t('У вікно', 'In venster')}</span>
            </button>
          )}
          {heeftInhoud && onWisHuidig && (
            <button
              type="button"
              className="mail-wv-mini-pil is-gevaar"
              data-verenigde-concept-wis="1"
              title={t('Очистити й видалити цю чернетку', 'Dit concept wissen en verwijderen')}
              onClick={onWisHuidig}
            >
              <Trash2 size={11} aria-hidden="true" />
              <span>{t('Очистити', 'Wissen')}</span>
            </button>
          )}
        </div>
      </div>

      {snap.items.length > 0 && (
        <div
          className={`mail-verenigde-concepten-strook${conceptenOpen ? ' is-open' : ''}`}
          data-verenigde-concepten-strook="1"
          data-geparkeerde-concepten="1"
        >
          {uitklapbaarConcepten ? (
            <button
              type="button"
              className="mail-verenigde-concepten-toggle"
              data-verenigde-concepten-toggle="1"
              aria-expanded={conceptenOpen}
              onClick={() => setConceptenOpen((v) => !v)}
            >
              <span>{t(`Чернетки (${snap.items.length})`, `Concepten (${snap.items.length})`)}</span>
              {conceptenOpen ? <ChevronUp size={11} aria-hidden="true" /> : <ChevronDown size={11} aria-hidden="true" />}
            </button>
          ) : (
            <span className="mail-verenigde-concepten-label">
              {t(`Чернетки (${snap.items.length}):`, `Concepten (${snap.items.length}):`)}
            </span>
          )}
          <div className={conceptenOpen ? 'mail-verenigde-concepten-lijst is-open' : 'mail-verenigde-concepten-lijst'}>
          {zichtbareConcepten.map((item) => {
            const isActief = item.id === actiefConceptId;
            return (
              <span
                key={item.id}
                className={`mail-verenigde-concept-pil${isActief ? ' is-actief' : ''}`}
                data-verenigde-concept-pil={item.id}
              >
                <button
                  type="button"
                  className="mail-verenigde-concept-kies"
                  data-herstel-geparkeerd={item.id}
                  data-verenigde-concept-kies={item.id}
                  aria-pressed={isActief}
                  onClick={() => {
                    mailVerenigdConceptBeheer.zetActiefConcept(item.id);
                    onKiesConcept?.(item);
                  }}
                >
                  <span>{korteSamenvattingVanConcept(item, nl)}</span>
                </button>
                {!isActief && actiefConceptId && eigenConcept && (
                  <button
                    type="button"
                    className="mail-verenigde-concept-samenvoeg"
                    data-verenigde-concept-samenvoegen={item.id}
                    title={t(
                      'Об’єднати отримувачів (Кому / Копія / Прихована), теми й текст цієї чернетки з поточною',
                      'Ontvangers, onderwerpen en tekst van dit concept samenvoegen met het huidige',
                    )}
                    onClick={() => {
                      const merged = mailVerenigdConceptBeheer.voegConceptenSamen(actiefConceptId, item.id);
                      if (merged) onSamengevoegd?.(merged);
                    }}
                  >
                    <GitMerge size={11} aria-hidden="true" />
                    <span>{t('Об’єднати', 'Samenvoegen')}</span>
                  </button>
                )}
                {!isActief && !eigenConcept && andereConcepten.length > 0 && (
                  <button
                    type="button"
                    className="mail-verenigde-concept-samenvoeg"
                    data-verenigde-concept-kies-en-open={item.id}
                    onClick={() => {
                      mailVerenigdConceptBeheer.zetActiefConcept(item.id);
                      onKiesConcept?.(item);
                    }}
                  >
                    <span>{t('Відкрити', 'Openen')}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="mail-verenigde-concept-wis"
                  data-wis-geparkeerd={item.id}
                  data-verenigde-concept-verwijder={item.id}
                  aria-label={t('Видалити чернетку', 'Concept verwijderen')}
                  onClick={() => mailVerenigdConceptBeheer.wisConcept(item.id)}
                >
                  <X size={11} aria-hidden="true" />
                </button>
              </span>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}

export function MailVerenigdOnderwerpBlok({
  taal,
  onderwerp,
  onChangeOnderwerp,
  bewaarDraadOnderwerp,
  onChangeBewaarDraadOnderwerp,
  onderwerpPils = [],
  toonBewaarVink = true,
  compact = false,
  inputDataAttr = 'data-verenigde-onderwerp-invoer',
}: {
  taal: Taal;
  onderwerp: string;
  onChangeOnderwerp: (next: string) => void;
  bewaarDraadOnderwerp: boolean;
  onChangeBewaarDraadOnderwerp: (next: boolean) => void;
  onderwerpPils?: readonly string[];
  toonBewaarVink?: boolean;
  compact?: boolean;
  inputDataAttr?: string;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const schonePils = onderwerpPils
    .map((p) => normaliseerAntwoordOnderwerp(p, true))
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);

  const combineerAlleOnderwerpen = () => {
    const kernen = schonePils
      .map((p) => normaliseerOnderwerpKern(p))
      .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
      .slice(0, 3);
    if (!kernen.length) return;
    onChangeOnderwerp(`Re: ${kernen.join(' · ')}`);
  };

  const placeholder = bewaarDraadOnderwerp && schonePils.length > 1
    ? t(
        'Автоматично у темі кожної гілки (Re: …) — або введіть власну спільну тему…',
        'Automatisch in onderwerp van elk gesprek (Re: …) — of typ een eigen onderwerp…',
      )
    : schonePils[0]
      ? `${schonePils[0]} ${t('(або змініть тему)…', '(of pas onderwerp aan)…')}`
      : t('Тема листа (без префіксів групи)…', 'Onderwerp (zonder groepsprefix)…');

  const inputExtra = { [inputDataAttr]: '1' };

  return (
    <div className={`mail-verenigde-onderwerp-blok${compact ? ' is-compact' : ''}`}>
      <div className="mail-verenigde-onderwerp-rij">
        <span className="mail-verenigde-onderwerp-label">{t('Тема:', 'Onderwerp:')}</span>
        <input
          type="text"
          className="mail-onder-antwoord-onderwerp mail-verenigde-onderwerp-invoer"
          value={onderwerp}
          onChange={(e) => onChangeOnderwerp(e.target.value)}
          placeholder={placeholder}
          aria-label={t('Тема відповіді', 'Onderwerp van antwoord')}
          {...inputExtra}
        />
        {toonBewaarVink && (
          <button
            type="button"
            role="checkbox"
            aria-checked={bewaarDraadOnderwerp}
            className={`mail-verenigde-draad-vink${bewaarDraadOnderwerp ? ' is-aan' : ''}`}
            data-bewaar-draad-onderwerp="1"
            title={t(
              'Зберігати оригінальні теми гілок (Re: …), щоб відповідь лишалася в історії кожного листування без слова «Відповідь групі:»',
              'Oorspronkelijke gespreksonderwerpen (Re: …) behouden zodat het antwoord in elke conversatiegeschiedenis blijft',
            )}
            onClick={() => onChangeBewaarDraadOnderwerp(!bewaarDraadOnderwerp)}
          >
            <span className="mail-verenigde-vink-vak" aria-hidden="true">
              {bewaarDraadOnderwerp && <Check size={10} />}
            </span>
            <span>{t('У темах гілок (Re: …)', 'In draadonderwerp (Re: …)')}</span>
          </button>
        )}
      </div>

      {schonePils.length > 0 && (
        <div className="mail-opstel-onderwerp-pils" data-opstel-onderwerp-pils="1">
          {schonePils.slice(0, 6).map((pil) => (
            <button
              key={pil}
              type="button"
              className="mail-opstel-onderwerp-pil"
              aria-pressed={onderwerp.trim() === pil}
              onClick={() => onChangeOnderwerp(pil)}
            >
              {pil}
            </button>
          ))}
          {schonePils.length > 1 && (
            <button
              type="button"
              className="mail-opstel-onderwerp-pil"
              data-opstel-combineer-onderwerpen="1"
              onClick={combineerAlleOnderwerpen}
            >
              {t('Об’єднати теми', 'Onderwerpen combineren')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
