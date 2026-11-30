// DOMEIN-001, Віха 4, частина 4.9 — сторінка «Власні домени · DNS» за прапорцем eigen-domeinen-v1.
// Частина 4.10: дерево піддоменів, живі кнопки стану, значки сайтів, довідка-картка з посиланнями «перейти до поля».
// Редизайн за прототипом Павла (docs/domeinen/ontwerp/vlasni-domeny-koncept.html, перелік — VERSCHILLEN.uk.md):
// заголовок з описом і «+ Додати домен», зведення зі справжніх чисел, пошук і фільтри, окремі компактні картки доменів,
// вкладені піддомени, стани словами, примітки з порадою, керування й додавання піддоменів. Усе на змінних теми.
// DOMEIN-001 — pagina «Eigen domeinen» achter de vlag; herontwerp naar het prototype van Pavlo: kop, overzicht met echte
// cijfers, zoeken en filters, compacte domeinkaarten, subdomeinen, standen in woorden, notities met advies; alleen themavariabelen.
import { useCallback, useEffect, useId, useMemo, useState, type CSSProperties } from 'react';
import { InfoTip } from '../InfoTip';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { useVlag } from '../functievlag-lezen';
import Laag from '../aanmeld-vnext/Laag';
import '../aanmeld-vnext/aanmeld-vnext.css';
import { DNS_AANBIEDER_INFO } from '../../shared/dns-aanbieders-merk';
import {
  maakDnsClient, foutTekst, domeinStandKort, rdapTekst, aanbiederNaam,
  type DnsClient, type DomeinUi, type RdapUi,
} from './eigen-domein-dns-client';
import DnsDomeinPaneel, { type PaneelTab } from './DnsDomeinPaneel';
import {
  maakStandClient, dienstLabel, GEEN_VARIABELEN, GEEN_FILTER, domeinOordeel, overzichtTellen, domeinPast, meervoud, hostSoorten,
  type StandClient, type VariabelenUi, type Filter,
} from './eigen-domein-stand-client';
import { Favicoon, SubdomeinVorm, Naam, useLiveStanden, HostStand } from './DomeinBoom';
import { NavContext, Stappen, Teken, lichtOp, type Doel } from './DomeinHulp';
import './eigen-domeinen.css';

type Lang = 'uk' | 'nl';
type T = (uk: string, nl: string) => string;
type Props = {
  lang: Lang; tabContext: string; sourceOrigin: string; service?: string;
  /** Підставний клієнт (знімки екрана на макетних даних). · Nepclient voor schermbeelden. */
  client?: DnsClient;
  /** Прапорець ззовні (макет); інакше useVlag. · Vlag van buiten; anders useVlag. */
  vlagAan?: boolean;
  /** Відкрити панель одразу (макет). · Paneel meteen openen. */
  beginPaneel?: { domeinId: string; tab: PaneelTab };
  /** Підставний клієнт станів (макет). · Nepclient voor standen. */
  standClient?: StandClient;
  /** Відкрити форму піддомена (макет). · Subdomeinformulier openen. */
  beginSub?: string;
  /** Відкрити панель «Додати домен» (макет). · Paneel «Domein toevoegen» openen. */
  beginToevoegen?: boolean;
};

export default function EigenDomeinenDns(p: Props) {
  const vlagLive = useVlag('eigen-domeinen-v1', false);
  const vlag = p.vlagAan ?? vlagLive;
  if (!vlag) return null;
  return <DnsPagina {...p} />;
}

const tijdKort = (iso: string | null, lang: Lang) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(lang === 'nl' ? 'nl-NL' : 'uk-UA', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' });
};

function DnsPagina({ lang, tabContext, sourceOrigin, service = 'identity', client, beginPaneel, standClient, beginSub, beginToevoegen }: Props) {
  const t = useCallback((uk: string, nl: string) => (lang === 'nl' ? nl : uk), [lang]);
  const c = useMemo(() => client ?? maakDnsClient({ service, tabContext, sourceOrigin }), [client, service, tabContext, sourceOrigin]);
  const sc = useMemo(() => standClient ?? maakStandClient({ service, tabContext, sourceOrigin }), [standClient, service, tabContext, sourceOrigin]);
  const [domeinen, setDomeinen] = useState<DomeinUi[] | null>(null);
  const [variabelen, setVariabelen] = useState<VariabelenUi>(GEEN_VARIABELEN);
  const [subVorm, setSubVorm] = useState<string | null>(beginSub ?? null);
  const [voorvullen, setVoorvullen] = useState('');
  const [fout, setFout] = useState('');
  const [paneel, setPaneel] = useState<{ domeinId: string; tab: PaneelTab } | null>(beginPaneel ?? null);
  const [toevoegen, setToevoegen] = useState(!!beginToevoegen);
  const [intrekken, setIntrekken] = useState<DomeinUi | null>(null);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');
  const [filter, setFilter] = useState<Filter>(GEEN_FILTER);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const live = useLiveStanden(sc, t, domeinen);
  const ids = { kop: useId(), filters: useId() };

  const laad = useCallback(async () => {
    try {
      const o = c.overzicht ? await c.overzicht() : { domeinen: await c.lijst(), variabelen: undefined };
      setDomeinen(o.domeinen); if (o.variabelen) setVariabelen(o.variabelen); setFout('');
    } catch (e) { setFout(foutTekst(e, t)); setDomeinen([]); }
  }, [c, t]);
  useEffect(() => { void laad(); }, [laad]);

  const open = domeinen?.find((d) => d.id === paneel?.domeinId) ?? null;
  const eersteActief = domeinen?.find((d) => d.status === 'actief') ?? null;
  const openPaneel = (domeinId: string, tab: PaneelTab) => { setVoorvullen(''); setPaneel({ domeinId, tab }); };
  /** Перехід із довідки чи поради: відкрити вкладку або панель і підсвітити поле. · Naar een tab of paneel en veld. */
  const ga = useCallback((d: Doel) => {
    if (d.toevoegen || d.veld === 'edd-vrij-veld') { setToevoegen(true); lichtOp('edd-vrij-veld'); return; }
    const id = d.domeinId ?? paneel?.domeinId ?? eersteActief?.id;
    if (d.tab && id) setPaneel({ domeinId: id, tab: d.tab });
    if (d.veld.startsWith('edd-sub-veld') && eersteActief) { setSubVorm(eersteActief.id); lichtOp(`edd-sub-veld-${eersteActief.id}`); return; }
    lichtOp(d.veld);
  }, [paneel, eersteActief]);
  const schakel = (d: DomeinUi, aan: boolean) => { setMelding(''); if (aan) setPaneel({ domeinId: d.id, tab: 'koppeling' }); else setIntrekken(d); };
  const trekIn = async () => {
    if (!intrekken) return;
    setBezig(true);
    try {
      const weg = await c.koppelingIntrekken(intrekken.id);
      setMelding(weg ? t(`З’єднувач для ${intrekken.domeinUnicode} відкликано; домен у ручному режимі.`, `Koppeling voor ${intrekken.domeinUnicode} ingetrokken; het domein staat op handmatig.`)
        : t('З’єднувача вже не було: домен і так у ручному режимі.', 'Er was geen koppeling meer: het domein stond al op handmatig.'));
      setIntrekken(null); await laad();
    } catch (e) { setMelding(foutTekst(e, t)); setIntrekken(null); } finally { setBezig(false); }
  };
  const subKlaar = async (d: DomeinUi, r: { unicode: string; regel: string }) => {
    setSubVorm(null);
    setMelding(t(`Піддомен ${r.unicode}.${d.domeinUnicode} додано. Залишився один запис DNS — він уже вписаний у список «Записи».`, `Subdomein ${r.unicode}.${d.domeinUnicode} toegevoegd. Er rest één DNS-record — het staat al in de lijst bij «Records».`));
    setVoorvullen(r.regel); setPaneel({ domeinId: d.id, tab: 'zone' }); await laad();
    lichtOp('edd-gewenst');
  };

  const lijst = domeinen ?? [];
  const tel = overzichtTellen(lijst, live.standen);
  const telStand = (stand: Filter['stand']) => lijst.filter((d) => domeinPast(d, { ...filter, zoek: '', stand }, live.standen)).length;
  const zichtbaar = lijst.filter((d) => domeinPast(d, filter, live.standen));
  const extraFilters = (filter.ruimte !== 'alle' ? 1 : 0) + (filter.beheer !== 'alle' ? 1 : 0);
  const filterGezet = !!filter.zoek.trim() || filter.stand !== 'alle' || extraFilters > 0;
  const deel = tel.deel;
  const ring = { '--edd-deel': `${deel ?? 0}%` } as CSSProperties;
  const STANDEN: Array<[Filter['stand'], string]> = [
    ['alle', t(`Усі · ${lijst.length}`, `Alle · ${lijst.length}`)],
    ['goed', t(`У нормі · ${telStand('goed')}`, `In orde · ${telStand('goed')}`)],
    ['aandacht', t(`Потребують уваги · ${telStand('aandacht')}`, `Vragen aandacht · ${telStand('aandacht')}`)],
    ['inactief', t(`Неактивні · ${telStand('inactief')}`, `Niet actief · ${telStand('inactief')}`)],
  ];

  return (
    <NavContext.Provider value={ga}>
    <div className='edd edd-pagina' data-eigen-domeinen-dns=''>
      {/* 1. Заголовок і опис · Kop en omschrijving */}
      <header className='edd-kop' data-blok='kop'>
        <div className='edd-kop-tekst'>
          <p className='edd-boven'>{t('Ідентичність · Мережа', 'Identiteit · Netwerk')}</p>
          <div className='edd-blok-kop'>
            <h1 id='edd-kop-domeinen'>{t('Власні домени', 'Eigen domeinen')}</h1>
            <InfoTip label={t('Що тут і з чого почати', 'Wat is dit en waar begin ik')} kaart={t('Свій домен за 4 кроки', 'Uw eigen domein in 4 stappen')} sluitLabel={t('Закрити', 'Sluiten')}>
              <Stappen stappen={[
                { icoon: 'wereld', tekst: t('Домен має бути підтверджений записом TXT — тоді він «Активний».', 'Het domein moet bevestigd zijn met een TXT-record — dan staat het op «Actief».'), naar: { veld: 'edd-vrij-veld', label: t('Перевірити назву', 'Naam controleren') } },
                { icoon: 'kopie', tekst: t('Відкрийте домен і візьміть готові записи: адреса сервера вже підставлена.', 'Open het domein en neem de kant-en-klare records: het serveradres staat er al in.'), naar: { veld: 'edd-gereed', tab: 'zone', label: t('Готові записи', 'Kant-en-klare records') } },
                { icoon: 'sleutel', tekst: t('Хочете без копіювання? Увімкніть перемикач — і підключіть постачальника DNS.', 'Liever zonder kopiëren? Zet de schakelaar aan en koppel de DNS-aanbieder.'), naar: { veld: 'edd-aanbieders', tab: 'koppeling', label: t('З’єднувач', 'Koppeling') } },
                { icoon: 'boom', tekst: t('Піддомен (наприклад «пошта») — «+ Додати піддомен» у картці домену.', 'Een subdomein (bijv. «shop») — «+ Subdomein toevoegen» in de domeinkaart.'), naar: { veld: 'edd-sub-veld', label: t('Додати піддомен', 'Subdomein toevoegen') } },
              ]} tip={<>{t('Крапки показують стан зараз: ', 'De stippen tonen de stand nu: ')}<span className='edd-stip is-goed' />{t(' гаразд, ', ' in orde, ')}<span className='edd-stip is-wacht' />{t(' чекає, ', ' wacht, ')}<span className='edd-stip is-fout' />{t(' проблема. Натисніть пігулку — перевірка повториться й буде видно причину.', ' probleem. Tik op een pil — de controle herhaalt zich en u ziet de oorzaak.')}</>} />
            </InfoTip>
          </div>
          <p className='edd-opschrift'>{t('Керування доменами, адресами та станом служб.', 'Beheer van domeinen, adressen en de stand van diensten.')}</p>
        </div>
        <button type='button' className='edd-knop is-hoofd edd-kop-knop' onClick={() => setToevoegen(true)}><Teken naam='plus' maat={15} />{t('Додати домен', 'Domein toevoegen')}</button>
      </header>

      {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
      {melding ? <p className='edd-melding' role='status'>{melding}</p> : null}

      {/* 2. Зведення · Overzicht */}
      {domeinen && domeinen.length ? (
        <section className='edd-overzicht' aria-label={t('Зведення', 'Overzicht')}>
          <div className='edd-vlak edd-overzicht-tellers'>
            <span className='edd-overzicht-icoon' aria-hidden='true'><Teken naam='wereld' maat={22} /></span>
            <div className='edd-overzicht-tekst'>
              <p className='edd-overzicht-kop'>{t('Усі адреси в одному місці', 'Alle adressen op één plek')}</p>
              <ul className='edd-tellers'>
                <li><b>{tel.domeinen}</b> {meervoud(tel.domeinen, ['домен', 'домени', 'доменів'], ['domein', 'domeinen'], t)}</li>
                <li><b>{tel.subdomeinen}</b> {meervoud(tel.subdomeinen, ['піддомен', 'піддомени', 'піддоменів'], ['subdomein', 'subdomeinen'], t)}</li>
                <li className={tel.aandacht ? 'is-fout' : ''}><b>{tel.aandacht}</b> {t('потребують уваги', 'vragen aandacht')}</li>
                <li><b>{tel.koppelingen}</b> {t('через з’єднувач', 'via koppeling')}</li>
              </ul>
            </div>
          </div>
          <div className='edd-vlak edd-gezond'>
            <span className={`edd-ring${deel === null ? ' is-leeg' : deel < 100 && tel.aandacht ? ' is-fout' : ''}`} style={ring} role='img'
              aria-label={deel === null ? t('Ще не перевірено', 'Nog niet gecontroleerd') : t(`${deel} % перевірок у нормі`, `${deel}% van de controles in orde`)}>
              <span>{deel === null ? '—' : `${deel}%`}</span>
            </span>
            <div>
              <p className='edd-overzicht-kop'>{t('Стан простору', 'Stand van de ruimte')}</p>
              <p className='edd-stil'>{tel.gecontroleerd
                ? t(`${tel.goed} з ${tel.gecontroleerd} перевірок у нормі`, `${tel.goed} van ${tel.gecontroleerd} controles in orde`)
                : t('Перевірки ще тривають…', 'Controles lopen nog…')}</p>
              {tel.aandacht ? <p className='edd-gezond-regel is-fout'><span className='edd-stip is-fout' aria-hidden='true' />{t(`${tel.aandacht} ${meervoud(tel.aandacht, ['домен потребує', 'домени потребують', 'доменів потребують'], ['domein vraagt', 'domeinen vragen'], t)} уваги`, `${tel.aandacht} ${meervoud(tel.aandacht, ['', '', ''], ['domein vraagt', 'domeinen vragen'], t)} aandacht`)}</p>
                : tel.gecontroleerd ? <p className='edd-gezond-regel is-goed'><span className='edd-stip is-goed' aria-hidden='true' />{t('Проблем не знайдено', 'Geen problemen gevonden')}</p> : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* 3. Пошук і фільтри · Zoeken en filters */}
      {domeinen && domeinen.length ? (
        <section className='edd-gereedschap' aria-label={t('Пошук і фільтри', 'Zoeken en filters')}>
          <div className='edd-balk'>
            <label className='edd-zoek'>
              <span className='edd-verborgen'>{t('Знайти домен або піддомен', 'Domein of subdomein zoeken')}</span>
              <Teken naam='zoek' maat={16} />
              <input id='edd-zoek' className='edd-veld' type='search' value={filter.zoek} onChange={(e) => setFilter((f) => ({ ...f, zoek: e.target.value }))}
                placeholder={t('Знайти домен або піддомен…', 'Domein of subdomein zoeken…')} autoComplete='off' spellCheck={false} />
            </label>
            <button type='button' className={`edd-knop${extraFilters ? ' is-actief' : ''}`} aria-expanded={filtersOpen} aria-controls={ids.filters} onClick={() => setFiltersOpen((x) => !x)}>
              <Teken naam='filter' maat={15} />{t('Фільтри', 'Filters')}{extraFilters ? ` · ${extraFilters}` : ''}
            </button>
          </div>
          {filtersOpen ? (
            <div className='edd-vlak edd-filterpaneel' id={ids.filters}>
              <fieldset>
                <legend>{t('Простір', 'Ruimte')}</legend>
                {([['alle', t('Усі', 'Alle')], ['prive', t('Особистий', 'Persoonlijk')], ['technisch', t('Технічний', 'Technisch')]] as const).map(([w, l]) => (
                  <label key={w} className='edd-vink'><input type='radio' name={`${ids.filters}-r`} checked={filter.ruimte === w} onChange={() => setFilter((f) => ({ ...f, ruimte: w }))} />{l}</label>
                ))}
              </fieldset>
              <fieldset>
                <legend>{t('Керування DNS', 'DNS-beheer')}</legend>
                {([['alle', t('Усі', 'Alle')], ['koppeling', t('Через з’єднувач', 'Via koppeling')], ['handmatig', t('Вручну', 'Handmatig')]] as const).map(([w, l]) => (
                  <label key={w} className='edd-vink'><input type='radio' name={`${ids.filters}-b`} checked={filter.beheer === w} onChange={() => setFilter((f) => ({ ...f, beheer: w }))} />{l}</label>
                ))}
              </fieldset>
              <button type='button' className='edd-knop is-klein' onClick={() => setFilter((f) => ({ ...f, ruimte: 'alle', beheer: 'alle' }))}>{t('Скинути', 'Wissen')}</button>
            </div>
          ) : null}
          <div className='edd-filters' role='group' aria-label={t('Показати домени', 'Domeinen tonen')}>
            {STANDEN.map(([w, l]) => (
              <button key={w} type='button' className={`edd-filter is-${w}${filter.stand === w ? ' is-actief' : ''}`} aria-pressed={filter.stand === w} data-filter={w}
                onClick={() => setFilter((f) => ({ ...f, stand: w }))}>
                {w !== 'alle' ? <span className={`edd-stip is-${w === 'goed' ? 'goed' : w === 'aandacht' ? 'fout' : 'stil'}`} aria-hidden='true' /> : null}{l}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* 4–8. Домени · Domeinen */}
      {domeinen === null ? <p className='edd-stil'>{t('Завантаження доменів…', 'Domeinen laden…')}</p>
        : domeinen.length === 0 && !fout ? (
          <div className='edd-vlak edd-leeg'>
            <p>{t('Власних доменів ще немає: спершу додайте домен і підтвердьте його записом TXT.', 'Nog geen eigen domeinen: voeg eerst een domein toe en bevestig het met een TXT-record.')}</p>
            <button type='button' className='edd-knop is-hoofd' onClick={() => setToevoegen(true)}>{t('Додати домен', 'Domein toevoegen')}</button>
          </div>
        ) : (
          <div className='edd-domeinen' aria-labelledby={ids.kop}>
            <h2 id={ids.kop} className='edd-verborgen'>{t('Домени', 'Domeinen')}</h2>
            {zichtbaar.map((d) => (
              <DomeinKaart key={d.id} d={d} t={t} sc={sc} live={live} subVorm={subVorm === d.id}
                onOpen={(tab) => openPaneel(d.id, tab)} onSchakel={(aan) => schakel(d, aan)} onSubVorm={(aan) => setSubVorm(aan ? d.id : null)}
                onSubKlaar={(r) => void subKlaar(d, r)} onGereed={() => ga({ veld: 'edd-gereed', tab: 'zone', domeinId: d.id })} />
            ))}
            {!zichtbaar.length ? (
              <div className='edd-vlak edd-leeg' role='status'>
                <p>{t('Нічого не знайдено. Спробуйте змінити запит або фільтр.', 'Niets gevonden. Pas de zoekterm of het filter aan.')}</p>
                {filterGezet ? <button type='button' className='edd-knop is-klein' onClick={() => setFilter(GEEN_FILTER)}>{t('Скинути пошук і фільтри', 'Zoeken en filters wissen')}</button> : null}
              </div>
            ) : null}
          </div>
        )}

      {domeinen && domeinen.length ? (
        <p className='edd-voet'>{t('Стан перевірок може оновлюватися із затримкою', 'Controles kunnen met vertraging bijwerken')}{live.laatste ? t(` · Остання перевірка: ${tijdKort(live.laatste, lang)}`, ` · Laatste controle: ${tijdKort(live.laatste, lang)}`) : ''}</p>
      ) : null}

      {open ? <DnsDomeinPaneel key={open.id} lang={lang} t={t} c={c} domein={open} tab={paneel!.tab} onTab={(tab) => setPaneel({ domeinId: open.id, tab })}
        onSluit={() => { setPaneel(null); setVoorvullen(''); }} onGewijzigd={() => void laad()} variabelen={variabelen} voorvullen={voorvullen} /> : null}

      {toevoegen ? (
        <Laag lang={lang} soort={typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px)').matches ? 'scherm' : 'paneel'}
          titel={t('Додати домен', 'Domein toevoegen')} onSluit={() => setToevoegen(false)} data={{ 'edd-toevoegen': '1' }}>
          <div className='edd edd-paneel'>
            <Beschikbaarheid c={c} t={t} />
            <section className='edd-blok' aria-label={t('Як підключити домен', 'Een domein koppelen')}>
              <p className='edd-melding'>{t('Підключення нового домену з цієї сторінки ще не ввімкнено: запис домену й маркер TXT з’являться разом з адмініструванням власних доменів. Домени, які вже підключено, видно в переліку.', 'Een nieuw domein koppelen vanaf deze pagina staat nog niet aan: het domeinrecord en het TXT-token komen samen met het beheer van eigen domeinen. Al gekoppelde domeinen staan in de lijst.')}</p>
            </section>
          </div>
        </Laag>
      ) : null}

      <BevestigDialoog open={!!intrekken} lang={lang} gevaarlijk bezig={bezig} id='edd-intrekken'
        titel={t(`Відкликати з’єднувач для ${intrekken?.domeinUnicode ?? ''}?`, `Koppeling voor ${intrekken?.domeinUnicode ?? ''} intrekken?`)}
        uitleg={t('Ключ постачальника буде знищено в сховищі. Записи DNS у постачальника не зміняться.', 'De sleutel van de aanbieder wordt in de kluis vernietigd. De DNS-records bij de aanbieder blijven ongewijzigd.')}
        gevolgen={[t('Далі — ручний режим: зміни як картки для копіювання.', 'Daarna handmatig: wijzigingen als kaarten om te kopiëren.'), t('Знімки зони лишаються.', 'Momentopnamen blijven bewaard.')]}
        bevestigTekst={t('Відкликати', 'Intrekken')} annuleerTekst={t('Скасувати', 'Annuleren')}
        onBevestig={trekIn} onAnnuleer={() => setIntrekken(null)} />
    </div>
    </NavContext.Provider>
  );
}

type Live = ReturnType<typeof useLiveStanden>;
/** Компактна картка одного домену з піддоменами. · Compacte kaart van één domein met subdomeinen. */
function DomeinKaart({ d, t, sc, live, subVorm, onOpen, onSchakel, onSubVorm, onSubKlaar, onGereed }: { d: DomeinUi; t: T; sc: StandClient; live: Live; subVorm: boolean;
  onOpen: (tab: PaneelTab) => void; onSchakel: (aan: boolean) => void; onSubVorm: (aan: boolean) => void; onSubKlaar: (r: { ascii: string; unicode: string; dienst: string; regel: string }) => void; onGereed: () => void }) {
  const merk = d.aanbieder ? (DNS_AANBIEDER_INFO as Record<string, { merk: string }>)[d.aanbieder]?.merk : '';
  const kan = d.status === 'actief';
  const subs = d.subdomeinen ?? [];
  const o = domeinOordeel(d, live.standen);
  const st = domeinStandKort(d, t);
  const kopId = `edd-d-${d.id}`;
  const oordeel = o.toon === 'inactief' ? t('Неактивний', 'Niet actief') : o.problemen ? `${o.problemen} ${meervoud(o.problemen, ['проблема', 'проблеми', 'проблем'], ['probleem', 'problemen'], t)}`
    : o.toon === 'bezig' || o.toon === 'leeg' ? t('Перевіряю…', 'Controleren…') : o.toon === 'wacht' ? t('Майже гаразд', 'Bijna in orde') : t('Усе гаразд', 'Alles in orde');
  const oordeelToon = o.toon === 'inactief' ? 'stil' : o.problemen ? 'fout' : o.toon === 'bezig' || o.toon === 'leeg' ? 'bezig' : o.toon;
  const meta = [d.aanbieder ? `${aanbiederNaam(d.aanbieder)} · ${t('з’єднувач', 'koppeling')}` : t('Ручний режим', 'Handmatig'), d.ruimte === 'technisch' ? t('технічний простір', 'technische ruimte') : t('особистий простір', 'persoonlijke ruimte')].join(' · ');
  return (
    <article className={`edd-vlak edd-domeinkaart is-${oordeelToon}`} data-domein={d.domeinAscii} aria-labelledby={kopId}>
      <div className='edd-domeinkop'>
        <Favicoon s={sc} domeinId={d.id} naam={d.domeinUnicode} merk={merk || undefined} merkNaam={aanbiederNaam(d.aanbieder)} auto={kan} groot />
        <button type='button' className='edd-domeinnaam' id={kopId} onClick={() => onOpen('zone')} aria-label={t(`${d.domeinUnicode}: записи й налаштування`, `${d.domeinUnicode}: records en instellingen`)}>
          <Naam ascii={d.domeinAscii} unicode={d.domeinUnicode} />
          <span className='edd-meta'>{kan ? meta : st.tekst}</span>
        </button>
        <span className={`edd-pil is-${oordeelToon}`}><span className='edd-stip' aria-hidden='true' />{oordeel}</span>
        <button type='button' role='switch' aria-checked={!!d.aanbieder} disabled={!kan}
          className={`edd-schakelaar${d.aanbieder ? ' is-aan' : ''}`}
          title={kan ? t('З’єднувач із постачальником DNS', 'Koppeling met de DNS-aanbieder') : t('Перемикач доступний лише для активного домену.', 'De schakelaar werkt alleen voor een actief domein.')}
          aria-label={t(`З’єднувач DNS для ${d.domeinUnicode}`, `DNS-koppeling voor ${d.domeinUnicode}`)}
          onClick={() => onSchakel(!d.aanbieder)}>
          <span className='edd-schuif' aria-hidden='true' />
        </button>
      </div>
      {kan ? (
        <>
          <div className='edd-domeinstand'>
            <HostStand t={t} domeinId={d.id} soorten={hostSoorten()} standen={live.standen} controleer={live.controleer} onGereed={onGereed} />
          </div>
          {subs.length ? (
            <ul className='edd-boom' aria-label={t(`Піддомени ${d.domeinUnicode}`, `Subdomeinen van ${d.domeinUnicode}`)}>
              {subs.map((x) => (
                <li key={x.ascii} className='edd-tak' data-subdomein={x.ascii}>
                  <div className='edd-tak-kop'>
                    <Favicoon s={sc} domeinId={d.id} sub={x.ascii} naam={x.unicode} />
                    <button type='button' className='edd-rij-hoofd' onClick={() => onOpen('zone')} aria-label={t(`${x.unicode}.${d.domeinUnicode}: записи`, `${x.unicode}.${d.domeinUnicode}: records`)}>
                      <Naam ascii={`${x.ascii}.${d.domeinAscii}`} unicode={x.unicode} zone={d.domeinUnicode} />
                      <span className='edd-meta'><Teken naam='pijl' maat={11} />{dienstLabel(x.dienst, t)}{x.actief ? '' : t(' · вимкнено', ' · uit')}</span>
                    </button>
                  </div>
                  <HostStand t={t} domeinId={d.id} sub={x.ascii} soorten={hostSoorten(x.dienst)} standen={live.standen} controleer={live.controleer} onGereed={onGereed} />
                </li>
              ))}
            </ul>
          ) : null}
          <div className='edd-domeinvoet'>
            {subVorm
              ? <SubdomeinVorm s={sc} t={t} domeinId={d.id} domeinUnicode={d.domeinUnicode} onKlaar={onSubKlaar} onAnnuleer={() => onSubVorm(false)} />
              : <button type='button' className='edd-link' onClick={() => onSubVorm(true)}><Teken naam='plus' maat={13} />{t('Додати піддомен', 'Subdomein toevoegen')}</button>}
            {!subVorm ? (
              <span className='edd-domeinacties'>
                <button type='button' className='edd-link' onClick={() => live.controleerDomein(d)}>{t('Перевірити все', 'Alles controleren')}</button>
                <button type='button' className='edd-link' onClick={() => onOpen('zone')}>{t('Записи DNS', 'DNS-records')}</button>
                <button type='button' className='edd-link' onClick={() => onOpen('koppeling')}>{t('З’єднувач', 'Koppeling')}</button>
              </span>
            ) : null}
          </div>
        </>
      ) : (
        <p className='edd-notitie is-wacht'>{d.status === 'wacht_op_txt'
          ? t('Домен ще не підтверджено. Додайте в DNS запис TXT із маркером, який ви отримали при додаванні, — перевірка відбувається сама кожні 10 хвилин.', 'Het domein is nog niet bevestigd. Zet het TXT-record met het token dat u bij het toevoegen kreeg in DNS — de controle loopt vanzelf elke 10 minuten.')
          : st.tekst}</p>
      )}
    </article>
  );
}

function Beschikbaarheid({ c, t }: { c: DnsClient; t: (uk: string, nl: string) => string }) {
  const [domein, setDomein] = useState('');
  const [uitslag, setUitslag] = useState<RdapUi | null>(null);
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  const controleer = async (e: React.FormEvent) => {
    e.preventDefault(); setFout(''); setUitslag(null);
    const naam = domein.trim();
    if (!naam.includes('.')) { setFout(t('Впишіть повну назву з зоною, наприклад «приклад.укр» або «voorbeeld.nl».', 'Vul de volledige naam met zone in, bijvoorbeeld «voorbeeld.nl».')); return; }
    setBezig(true);
    try { setUitslag(await c.beschikbaarheid(naam)); } catch (er) { setFout(foutTekst(er, t)); } finally { setBezig(false); }
  };
  const r = uitslag ? rdapTekst(uitslag, t) : null;
  return (
    <section className='edd-blok' aria-labelledby='edd-kop-vrij'>
      <header className='edd-blok-kop'>
        <h2 id='edd-kop-vrij'>{t('Перевірка доступності', 'Beschikbaarheid controleren')}</h2>
        <InfoTip label={t('Як перевіряється', 'Hoe wordt gecontroleerd')} kaart={t('Чи вільна назва', 'Is de naam vrij')} sluitLabel={t('Закрити', 'Sluiten')}>
          <Stappen stappen={[
            { icoon: 'wereld', tekst: t('Впишіть повну назву, наприклад «приклад.укр» — кирилицею теж можна.', 'Vul de volledige naam in, bijvoorbeeld «voorbeeld.nl».'), naar: { veld: 'edd-vrij-veld', label: t('До поля', 'Naar het veld') } },
            { icoon: 'dns', tekst: t('Спершу дивимося DNS: є сервери імен — назва зайнята.', 'Eerst DNS: zijn er naamservers, dan is de naam bezet.') },
            { icoon: 'oog', tekst: t('Інакше питаємо реєстр зони (RDAP). Деякі зони .ua RDAP не мають — тоді перевірте на сайті реєстру.', 'Anders vragen we het register van de zone (RDAP). Sommige .ua-zones hebben geen RDAP — controleer dan op de site van het register.') },
          ]} tip={t('Нічого не купується й не бронюється.', 'Er wordt niets gekocht of gereserveerd.')} />
        </InfoTip>
      </header>
      <form className='edd-rij edd-rij-vorm' onSubmit={controleer}>
        <label className='edd-verborgen' htmlFor='edd-vrij-veld'>{t('Назва домену', 'Domeinnaam')}</label>
        <input id='edd-vrij-veld' className='edd-veld' value={domein} onChange={(e) => setDomein(e.target.value)} placeholder='voorbeeld.nl' autoComplete='off' spellCheck={false} inputMode='url' maxLength={253} />
        <button type='submit' className='edd-knop is-hoofd' disabled={bezig || !domein.trim()}>{bezig ? t('Перевіряю…', 'Controleren…') : t('Перевірити', 'Controleren')}</button>
      </form>
      {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
      {uitslag && r ? (
        <div className={`edd-rij edd-uitslag is-${uitslag.stand}`} role='status'>
          <span className='edd-rij-naam'>{uitslag.domein}</span>
          <span className='edd-stand'><strong>{r.kop}</strong> — {r.reden}</span>
        </div>
      ) : null}
    </section>
  );
}
