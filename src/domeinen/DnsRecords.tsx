// DOMEIN-001, редизайн «Власні домени» — таблиця поточних записів зони (орієнтир — нова сторінка DNS у Cloudflare):
// пошук, фільтр за типом із лічильниками, приховування колонок, компактне подання; на телефоні кожен запис — стиснутий
// рядок «тип · ім’я · значення» з діями. Дані — з експорту BIND, який уже робить сервер (сервер не змінюється).
// DOMEIN-001, herontwerp — tabel met de huidige records: zoeken, filter per type, kolommen verbergen, compacte weergave;
// op de telefoon een compacte rij per record. Gegevens uit de bestaande BIND-export.
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { kopieerTekst } from '../platform/klembord';
import { foutTekst, relatieveNaam, type DnsClient, type DomeinUi } from './eigen-domein-dns-client';
import { zoneTekstLezen, toonNaam, isPunycode, meervoud } from './eigen-domein-stand-client';
import { Teken } from './DomeinHulp';

type T = (uk: string, nl: string) => string;
type Rij = ReturnType<typeof zoneTekstLezen>[number];
type Kolom = 'ttl' | 'prioriteit';

export default function DnsRecords({ t, c, domein, onBewerk, versie = 0 }: { t: T; c: DnsClient; domein: DomeinUi; onBewerk: (regel: string) => void; /** Зміна — перечитати зону. · Wijziging — zone opnieuw lezen. */ versie?: number }) {
  const [rijen, setRijen] = useState<Rij[] | null>(null);
  const [fout, setFout] = useState('');
  const [zoek, setZoek] = useState('');
  const [type, setType] = useState('alle');
  const [verborgen, setVerborgen] = useState<Record<Kolom, boolean>>({ ttl: false, prioriteit: true });
  const [compact, setCompact] = useState(true);
  const [kolommenOpen, setKolommenOpen] = useState(false);
  const [gekopieerd, setGekopieerd] = useState('');
  const id = useId();
  const zone = domein.domeinAscii;
  const laad = useCallback(async () => {
    setFout(''); setRijen(null);
    try { setRijen(zoneTekstLezen((await c.bindUit(domein.id)).tekst, zone)); } catch (e) { setFout(foutTekst(e, t)); setRijen([]); }
  }, [c, domein.id, zone, t]);
  useEffect(() => { void laad(); }, [laad, versie]);
  const types = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rijen ?? []) m.set(r.type, (m.get(r.type) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rijen]);
  const zichtbaar = useMemo(() => {
    const q = zoek.trim().toLocaleLowerCase('uk');
    return (rijen ?? []).filter((r) => (type === 'alle' || r.type === type)
      && (!q || [r.naam, toonNaam(r.naam), r.waarde, r.type].some((x) => x.toLocaleLowerCase('uk').includes(q))));
  }, [rijen, zoek, type]);
  const naamVan = (r: Rij) => relatieveNaam(r.naam, zone);
  const waardeVan = (r: Rij) => (verborgen.prioriteit && r.prioriteit !== undefined ? `${r.prioriteit} ${r.waarde}` : r.waarde);
  const regelVan = (r: Rij) => `${naamVan(r)} ${r.type} ${r.prioriteit !== undefined ? `${r.prioriteit} ` : ''}${r.type === 'TXT' ? `"${r.waarde}"` : r.waarde}${r.ttl !== 3600 ? ` ttl=${r.ttl}` : ''}`;
  const kopieer = async (sleutel: string, tekst: string) => setGekopieerd((await kopieerTekst(tekst)) ? sleutel : '');

  return (
    <div className={`edd-records${compact ? ' is-compact' : ''}`} id='edd-records'>
      <div className='edd-records-balk'>
        <label className='edd-zoek is-klein'>
          <span className='edd-verborgen'>{t('Шукати в записах', 'Zoeken in records')}</span>
          <Teken naam='zoek' maat={14} />
          <input id='edd-records-zoek' className='edd-veld' type='search' value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder={t('Ім’я, значення або тип…', 'Naam, waarde of type…')} autoComplete='off' spellCheck={false} />
        </label>
        <button type='button' className='edd-knop is-klein' aria-expanded={kolommenOpen} aria-controls={`${id}-kolommen`} onClick={() => setKolommenOpen((x) => !x)}>
          {t('Колонки', 'Kolommen')}{verborgen.ttl || !verborgen.prioriteit ? ' ·' : ''}
        </button>
        <button type='button' className='edd-knop is-klein' aria-pressed={compact} onClick={() => setCompact((x) => !x)}>{t('Компактно', 'Compact')}</button>
      </div>
      {kolommenOpen ? (
        <fieldset className='edd-kolommen' id={`${id}-kolommen`}>
          <legend className='edd-verborgen'>{t('Колонки таблиці', 'Kolommen van de tabel')}</legend>
          <label className='edd-vink'><input type='checkbox' checked={!verborgen.ttl} onChange={(e) => setVerborgen((v) => ({ ...v, ttl: !e.target.checked }))} />TTL</label>
          <label className='edd-vink'><input type='checkbox' checked={!verborgen.prioriteit} onChange={(e) => setVerborgen((v) => ({ ...v, prioriteit: !e.target.checked }))} />{t('Пріоритет окремо', 'Prioriteit apart')}</label>
        </fieldset>
      ) : null}
      {types.length > 1 ? (
        <div className='edd-filters is-klein' role='group' aria-label={t('Фільтр за типом', 'Filter per type')}>
          <button type='button' className={`edd-filter${type === 'alle' ? ' is-actief' : ''}`} aria-pressed={type === 'alle'} onClick={() => setType('alle')}>{t('Усі', 'Alle')} · {rijen?.length ?? 0}</button>
          {types.map(([ty, n]) => (
            <button key={ty} type='button' className={`edd-filter${type === ty ? ' is-actief' : ''}`} aria-pressed={type === ty} data-type={ty} onClick={() => setType(ty)}>{ty} · {n}</button>
          ))}
        </div>
      ) : null}
      {fout ? <p className='edd-melding is-fout' role='alert'>{fout} <button type='button' className='edd-knop is-klein' onClick={() => void laad()}>{t('Ще раз', 'Opnieuw')}</button></p> : null}
      {rijen === null ? <p className='edd-stil'>{t('Читаю записи зони…', 'Records van de zone lezen…')}</p> : !fout && !rijen.length ? <p className='edd-stil'>{t('У зоні ще немає записів.', 'De zone heeft nog geen records.')}</p> : rijen.length ? (
        <>
          <table className='edd-tabel'>
            <caption className='edd-verborgen'>{t(`Записи зони ${domein.domeinUnicode}`, `Records van de zone ${domein.domeinUnicode}`)}</caption>
            <thead>
              <tr>
                <th scope='col'>{t('Тип', 'Type')}</th>
                <th scope='col'>{t('Ім’я', 'Naam')}</th>
                {!verborgen.prioriteit ? <th scope='col'>{t('Пріоритет', 'Prioriteit')}</th> : null}
                <th scope='col'>{t('Значення', 'Waarde')}</th>
                {!verborgen.ttl ? <th scope='col'>TTL</th> : null}
                <th scope='col'><span className='edd-verborgen'>{t('Дії', 'Acties')}</span></th>
              </tr>
            </thead>
            <tbody>
              {zichtbaar.map((r, i) => {
                const n = naamVan(r);
                const k = `${i}`;
                return (
                  <tr key={`${r.naam}|${r.type}|${r.waarde}|${i}`} data-record-type={r.type}>
                    <td className='edd-tabel-type'><span className='edd-type'>{r.type}</span></td>
                    <td className='edd-tabel-naam'><span className='edd-naamcel'><code>{toonNaam(n)}</code>{isPunycode(n) ? <small className='edd-puny' title='Punycode'>{n}</small> : null}</span></td>
                    {!verborgen.prioriteit ? <td className='edd-tabel-prio'>{r.prioriteit ?? '—'}</td> : null}
                    <td className='edd-tabel-waarde'><code>{waardeVan(r)}</code></td>
                    {!verborgen.ttl ? <td className='edd-tabel-ttl'>{r.ttl}</td> : null}
                    <td className='edd-tabel-acties'>
                      <button type='button' className='edd-knop is-klein is-icoon' onClick={() => void kopieer(k, regelVan(r))} aria-label={t(`Копіювати запис ${toonNaam(n)} ${r.type}`, `Record ${toonNaam(n)} ${r.type} kopiëren`)}>
                        <Teken naam={gekopieerd === k ? 'vink' : 'kopie'} maat={14} /><span className='edd-knop-tekst'>{gekopieerd === k ? t('Скопійовано', 'Gekopieerd') : t('Копіювати', 'Kopiëren')}</span>
                      </button>
                      <button type='button' className='edd-knop is-klein' onClick={() => onBewerk(regelVan(r))} aria-label={t(`Змінити запис ${toonNaam(n)} ${r.type}`, `Record ${toonNaam(n)} ${r.type} wijzigen`)}>{t('Змінити', 'Wijzigen')}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className='edd-stil edd-records-tel' aria-live='polite'>
            {zichtbaar.length === rijen.length
              ? t(`${rijen.length} ${meervoud(rijen.length, ['запис', 'записи', 'записів'], ['record', 'records'], t)}`, `${rijen.length} ${meervoud(rijen.length, ['запис', 'записи', 'записів'], ['record', 'records'], t)}`)
              : t(`Показано ${zichtbaar.length} з ${rijen.length}`, `${zichtbaar.length} van ${rijen.length} getoond`)}
            {zichtbaar.length === 0 ? <> · <button type='button' className='edd-link' onClick={() => { setZoek(''); setType('alle'); }}>{t('Скинути фільтр', 'Filter wissen')}</button></> : null}
          </p>
        </>
      ) : null}
    </div>
  );
}
