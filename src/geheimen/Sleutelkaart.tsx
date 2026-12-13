// SLKAART-001 (05.12.2026) · вкладки «Карта ключів» і «Сталі посилання» на сторінці «Секрети й ключі».
// Tabbladen «Sleutelkaart» en «Vaste links». Alleen weergave uit shared/sleutelkaart.ts en shared/vaste-links.ts; geen waarden, geen serveraanroep.
import { useState } from 'react';
import { Check, ClipboardCopy, KeyRound, Link2, ShieldCheck, TriangleAlert } from 'lucide-react';
import HulpVraag from '../hulp/HulpVraag';
import { KWANTUM_STAND_NAAM, SLEUTELKAART, SOORT_NAAM, type KwantumStand, type SleutelkaartRij } from '../../shared/sleutelkaart';
import { usePostkwantumVlag } from '../postkwantum/vlag';
import { VASTE_LINKS, VASTE_LINK_PREFIX } from '../../shared/vaste-links';

type Lang = 'uk' | 'nl';
const k = (lang: Lang, t: readonly [string, string]) => (lang === 'uk' ? t[0] : t[1]);
const tr = (lang: Lang, uk: string, nl: string) => (lang === 'uk' ? uk : nl);

function Rij({ lang, r, toonKwantum }: { lang: Lang; r: SleutelkaartRij; toonKwantum: boolean }) {
  const velden: Array<[string, string, readonly [string, string]]> = [
    ['sleutel', tr(lang, 'Ключ', 'Sleutel'), r.sleutel],
    ['waar', tr(lang, 'Де лежить ключ', 'Waar de sleutel ligt'), r.waar],
    ['wie', tr(lang, 'Хто може відкрити', 'Wie kan openen'), r.wieOpent],
    ['herstel', tr(lang, 'Як відновити', 'Hoe herstellen'), r.herstel],
    ['zelf', tr(lang, 'На власному сервері', 'Op een eigen server'), r.zelfHosten],
    ...(toonKwantum ? [['kwantum', tr(lang, 'Квантова стійкість', 'Kwantumbestendigheid'), r.kwantumToelichting] as [string, string, readonly [string, string]]] : []),
  ];
  return (
    <details className='gm-sk-rij' data-sk-rij={r.id} data-sk-soort={r.soort} data-sk-kwantum={r.kwantumStand}>
      <summary>
        <span className='gm-sk-naam'>{k(lang, r.gegevens)}</span>
        {toonKwantum && <span className={`gm-sk-soort gm-sk-kwantum is-q-${r.kwantumStand}`} data-sk-kwantum-badge>{k(lang, KWANTUM_STAND_NAAM[r.kwantumStand])}</span>}
        <span className={`gm-sk-soort is-${r.soort}`}>{k(lang, SOORT_NAAM[r.soort])}</span>
      </summary>
      <dl>
        {velden.map(([id, naam, t]) => <div key={id} data-sk-veld={id}><dt>{naam}</dt><dd>{k(lang, t)}</dd></div>)}
        {r.envNamen.length ? <div data-sk-veld='env'><dt>{tr(lang, 'Назва на сервері', 'Naam op de server')}</dt><dd>{r.envNamen.map((n) => <code key={n}>{n}</code>)}</dd></div> : null}
        <div data-sk-veld='bron'><dt>{tr(lang, 'Де в коді', 'Waar in de code')}</dt><dd>{r.bron.map((b) => <code key={b}>{b}</code>)}</dd></div>
      </dl>
    </details>
  );
}

export function SleutelkaartTab({ lang }: { lang: Lang }) {
  const pqcAan = usePostkwantumVlag();
  const [kwantumFilter, setKwantumFilter] = useState<'alle' | KwantumStand>('alle');
  const rijen = pqcAan && kwantumFilter !== 'alle' ? SLEUTELKAART.filter((r) => r.kwantumStand === kwantumFilter) : SLEUTELKAART;
  return (
    <section className='gm-sk' data-gm-sleutelkaart>
      <h3><KeyRound aria-hidden='true' />{tr(lang, 'Карта ключів', 'Sleutelkaart')}<HulpVraag k='sleutelkaart.kop' lang={lang} /></h3>
      <p className='gm-klein'>{tr(lang, 'Натисніть рядок, щоб побачити подробиці. Тут лише назви й місця — значень немає.', 'Tik op een regel voor details. Hier staan alleen namen en plaatsen — geen waarden.')}</p>
      {pqcAan && (
        <div className='gm-sk-chips' role='group' aria-label={tr(lang, 'Фільтр квантової стійкості', 'Filter kwantumbestendigheid')} data-sk-kwantum-filter>
          <button type='button' className={`gm-knop gm-sk-chip${kwantumFilter === 'alle' ? ' is-actief' : ''}`} onClick={() => setKwantumFilter('alle')}>{tr(lang, 'Усі', 'Alle')} ({SLEUTELKAART.length})</button>
          <button type='button' className={`gm-knop gm-sk-chip${kwantumFilter === 'pqc-bestand' ? ' is-actief' : ''}`} onClick={() => setKwantumFilter('pqc-bestand')}><ShieldCheck aria-hidden='true' />{tr(lang, 'Квантово-стійкі', 'Kwantumbestendig')}</button>
          <button type='button' className={`gm-knop gm-sk-chip${kwantumFilter === 'pqc-hybride' ? ' is-actief' : ''}`} onClick={() => setKwantumFilter('pqc-hybride')}>{tr(lang, 'Гібридні PQC', 'Hybride PQC')}</button>
          <button type='button' className={`gm-knop gm-sk-chip${kwantumFilter === 'migratie-gepland' ? ' is-actief' : ''}`} onClick={() => setKwantumFilter('migratie-gepland')}>{tr(lang, 'Потребують міграції', 'Migratie gepland')}</button>
        </div>
      )}
      <div className='gm-sk-lijst'>{rijen.map((r) => <Rij key={r.id} lang={lang} r={r} toonKwantum={pqcAan} />)}</div>
    </section>
  );
}

type Kopie = { naam: string; ok: boolean } | null;

export function VasteLinksTab({ lang }: { lang: Lang }) {
  const [kopie, setKopie] = useState<Kopie>(null);
  const basis = typeof window !== 'undefined' ? window.location.origin : '';
  const kopieer = async (naam: string) => {
    const adres = `${basis}${VASTE_LINK_PREFIX}/${naam}`;
    try { await navigator.clipboard.writeText(adres); setKopie({ naam, ok: true }); } catch { setKopie({ naam, ok: false }); }
    window.setTimeout(() => setKopie((c) => (c?.naam === naam ? null : c)), 4000);
  };
  return (
    <section className='gm-sk' data-gm-vaste-links>
      <h3><Link2 aria-hidden='true' />{tr(lang, 'Сталі посилання', 'Vaste links')}<HulpVraag k='vaste-links.kop' lang={lang} /></h3>
      <p className='gm-klein'>{tr(lang, 'Ці адреси не ламаються, коли сторінки переїжджають. Перелік для агентів: ', 'Deze adressen breken niet als pagina’s verhuizen. Lijst voor agenten: ')}<code>{`${basis}${VASTE_LINK_PREFIX}`}</code></p>
      <ul className='gm-vl-lijst'>
        {VASTE_LINKS.map((l) => {
          const st = kopie?.naam === l.naam ? kopie : null;
          return (
            <li key={l.naam} data-vl={l.naam}>
              <div><strong>{k(lang, l.titel)}</strong><a href={`${VASTE_LINK_PREFIX}/${l.naam}`}><code>{`${VASTE_LINK_PREFIX}/${l.naam}`}</code></a></div>
              <button type='button' className='gm-knop gm-vl-knop' data-hulp-vrij='keuze' onClick={() => void kopieer(l.naam)} aria-live='polite'>
                {st ? (st.ok ? <><Check aria-hidden='true' />{tr(lang, 'Скопійовано', 'Gekopieerd')}</> : <><TriangleAlert aria-hidden='true' />{tr(lang, 'Не вдалося', 'Mislukt')}</>) : <><ClipboardCopy aria-hidden='true' />{tr(lang, 'Копіювати', 'Kopiëren')}</>}
              </button>
            </li>
          );
        })}
      </ul>
      {kopie && !kopie.ok ? <p className='gm-banner is-fout' role='alert'><TriangleAlert aria-hidden='true' /><span>{tr(lang, 'Браузер не дозволив скопіювати. Натисніть і утримуйте адресу, щоб скопіювати її вручну.', 'De browser stond kopiëren niet toe. Houd het adres ingedrukt om het met de hand te kopiëren.')}</span></p> : null}
    </section>
  );
}
