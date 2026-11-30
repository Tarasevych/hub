// DOMEIN-001, Віха 4, частина 4.9 — сторінка «Власні домени · DNS» за прапорцем eigen-domeinen-v1.
// Спершу телефон: рядок домену = назва, короткий стан і один тонкий перемикач з'єднувача; подробиці — у бічній панелі
// (src/aanmeld-vnext/Laag.tsx). Один «?» на блок. Кожне повідомлення називає конкретну причину (eigen-domein-dns-client.ts).
// DOMEIN-001, mijlpaal 4, deel 4.9 — pagina «Eigen domeinen · DNS» achter de vlag; rij = naam, korte stand, één smalle
// schakelaar; details in het zijpaneel; één «?» per blok; elke melding noemt de oorzaak.
// Частина 4.10: дерево піддоменів під кожним доменом, живі кнопки стану, значки сайтів, довідка-картка з кроками й
// посиланнями «перейти до поля». · Deel 4.10: subdomeinboom, live standknoppen, favicons, hulpkaart met verwijzingen.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { InfoTip } from '../InfoTip';
import Merk from '../merk/Merk';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { useVlag } from '../functievlag-lezen';
import { DNS_AANBIEDER_INFO } from '../../shared/dns-aanbieders-merk';
import {
  maakDnsClient, foutTekst, domeinStandKort, rdapTekst, aanbiederNaam,
  type DnsClient, type DomeinUi, type RdapUi,
} from './eigen-domein-dns-client';
import DnsDomeinPaneel, { type PaneelTab } from './DnsDomeinPaneel';
import { maakStandClient, dienstLabel, GEEN_VARIABELEN, type StandClient, type StandSoortUi, type VariabelenUi } from './eigen-domein-stand-client';
import { Favicoon, Standen, SubdomeinVorm, Naam } from './DomeinBoom';
import { NavContext, Stappen, Teken, lichtOp, type Doel } from './DomeinHulp';
import './eigen-domeinen.css';

type Lang = 'uk' | 'nl';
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
};

export default function EigenDomeinenDns(p: Props) {
  const vlagLive = useVlag('eigen-domeinen-v1', false);
  const vlag = p.vlagAan ?? vlagLive;
  if (!vlag) return null;
  return <DnsPagina {...p} />;
}

function DnsPagina({ lang, tabContext, sourceOrigin, service = 'identity', client, beginPaneel, standClient, beginSub }: Props) {
  const t = useCallback((uk: string, nl: string) => (lang === 'nl' ? nl : uk), [lang]);
  const c = useMemo(() => client ?? maakDnsClient({ service, tabContext, sourceOrigin }), [client, service, tabContext, sourceOrigin]);
  const sc = useMemo(() => standClient ?? maakStandClient({ service, tabContext, sourceOrigin }), [standClient, service, tabContext, sourceOrigin]);
  const [domeinen, setDomeinen] = useState<DomeinUi[] | null>(null);
  const [variabelen, setVariabelen] = useState<VariabelenUi>(GEEN_VARIABELEN);
  const [subVorm, setSubVorm] = useState<string | null>(beginSub ?? null);
  const [voorvullen, setVoorvullen] = useState('');
  const [fout, setFout] = useState('');
  const [paneel, setPaneel] = useState<{ domeinId: string; tab: PaneelTab } | null>(beginPaneel ?? null);
  const [intrekken, setIntrekken] = useState<DomeinUi | null>(null);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');

  const laad = useCallback(async () => {
    try {
      const o = c.overzicht ? await c.overzicht() : { domeinen: await c.lijst(), variabelen: undefined };
      setDomeinen(o.domeinen); if (o.variabelen) setVariabelen(o.variabelen); setFout('');
    } catch (e) { setFout(foutTekst(e, t)); setDomeinen([]); }
  }, [c, t]);
  useEffect(() => { void laad(); }, [laad]);

  const open = domeinen?.find((d) => d.id === paneel?.domeinId) ?? null;
  const eersteActief = domeinen?.find((d) => d.status === 'actief') ?? null;
  /** Перехід із довідки: відкрити вкладку (за потреби) і підсвітити поле. · Vanuit de hulp naar een tab en veld. */
  const ga = useCallback((d: Doel) => {
    const id = d.domeinId ?? paneel?.domeinId ?? eersteActief?.id;
    if (d.tab && id) setPaneel({ domeinId: id, tab: d.tab });
    if (d.veld.startsWith('edd-sub-veld') && eersteActief) { setSubVorm(eersteActief.id); lichtOp(`edd-sub-veld-${eersteActief.id}`); return; }
    lichtOp(d.veld);
  }, [paneel, eersteActief]);
  const subKlaar = async (d: DomeinUi, r: { unicode: string; regel: string }) => {
    setSubVorm(null);
    setMelding(t(`Піддомен ${r.unicode}.${d.domeinUnicode} додано. Залишився один запис DNS — він уже вписаний у список нижче.`, `Subdomein ${r.unicode}.${d.domeinUnicode} toegevoegd. Er rest één DNS-record — het staat al in de lijst.`));
    setVoorvullen(r.regel); setPaneel({ domeinId: d.id, tab: 'zone' }); await laad();
    lichtOp('edd-gewenst');
  };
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

  return (
    <NavContext.Provider value={ga}>
    <div className='edd' data-eigen-domeinen-dns=''>
      <section className='edd-blok' aria-labelledby='edd-kop-domeinen'>
        <header className='edd-blok-kop'>
          <h2 id='edd-kop-domeinen'>{t('Власні домени й DNS', 'Eigen domeinen en DNS')}</h2>
          <InfoTip label={t('Що тут і з чого почати', 'Wat is dit en waar begin ik')} kaart={t('Свій домен за 4 кроки', 'Uw eigen domein in 4 stappen')} sluitLabel={t('Закрити', 'Sluiten')}>
            <Stappen stappen={[
              { icoon: 'wereld', tekst: t('Домен має бути підтверджений записом TXT — тоді він «Активний».', 'Het domein moet bevestigd zijn met een TXT-record — dan staat het op «Actief».'), naar: { veld: 'edd-vrij-veld', label: t('Перевірити назву', 'Naam controleren') } },
              { icoon: 'kopie', tekst: t('Відкрийте домен і візьміть готові записи: адреса сервера вже підставлена.', 'Open het domein en neem de kant-en-klare records: het serveradres staat er al in.'), naar: { veld: 'edd-gereed', tab: 'zone', label: t('Готові записи', 'Kant-en-klare records') } },
              { icoon: 'sleutel', tekst: t('Хочете без копіювання? Увімкніть перемикач — і підключіть постачальника DNS.', 'Liever zonder kopiëren? Zet de schakelaar aan en koppel de DNS-aanbieder.'), naar: { veld: 'edd-aanbieders', tab: 'koppeling', label: t('З’єднувач', 'Koppeling') } },
              { icoon: 'boom', tekst: t('Піддомен (наприклад «пошта») — кнопка «+ Піддомен» під доменом.', 'Een subdomein (bijv. «shop») — de knop «+ Subdomein» onder het domein.'), naar: { veld: 'edd-sub-veld', label: t('Додати піддомен', 'Subdomein toevoegen') } },
            ]} tip={<>{t('Крапки показують стан зараз: ', 'De stippen tonen de stand nu: ')}<span className='edd-stip is-goed' />{t(' гаразд, ', ' in orde, ')}<span className='edd-stip is-wacht' />{t(' чекає, ', ' wacht, ')}<span className='edd-stip is-fout' />{t(' проблема. Натисніть кнопку — перевірка повториться й буде видно причину.', ' probleem. Tik op de knop — de controle herhaalt zich en u ziet de oorzaak.')}</>} />
          </InfoTip>
        </header>
        {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
        {melding ? <p className='edd-melding' role='status'>{melding}</p> : null}
        {domeinen === null ? <p className='edd-stil'>{t('Завантаження доменів…', 'Domeinen laden…')}</p>
          : domeinen.length === 0 && !fout ? <p className='edd-stil'>{t('Власних доменів ще немає: спершу додайте домен і підтвердьте його записом TXT.', 'Nog geen eigen domeinen: voeg eerst een domein toe en bevestig het met een TXT-record.')}</p>
            : (
              <ul className='edd-rijen'>
                {domeinen.map((d) => {
                  const st = domeinStandKort(d, t);
                  const merk = d.aanbieder ? (DNS_AANBIEDER_INFO as Record<string, { merk: string }>)[d.aanbieder]?.merk : '';
                  const kan = d.status === 'actief';
                  const subs = d.subdomeinen ?? [];
                  return (
                    <li key={d.id} className='edd-rij edd-domein' data-domein={d.domeinAscii}>
                      <Favicoon s={sc} domeinId={d.id} naam={d.domeinUnicode} merk={merk || undefined} merkNaam={aanbiederNaam(d.aanbieder)} auto={kan} />
                      <button type='button' className='edd-rij-hoofd' onClick={() => { setVoorvullen(''); setPaneel({ domeinId: d.id, tab: 'zone' }); }}
                        aria-label={t(`${d.domeinUnicode}: подробиці`, `${d.domeinUnicode}: details`)}>
                        <Naam ascii={d.domeinAscii} unicode={d.domeinUnicode} />
                        <span className={`edd-stand is-${st.toon}`}>
                          {merk ? <Merk merk={merk} naam={aanbiederNaam(d.aanbieder)} maat={14} vorm='gliefje' terugval={null} /> : null}
                          {st.tekst}{d.ruimte === 'technisch' ? t(' · технічний простір', ' · technische ruimte') : ''}
                        </span>
                      </button>
                      <button type='button' role='switch' aria-checked={!!d.aanbieder} disabled={!kan}
                        className={`edd-schakelaar${d.aanbieder ? ' is-aan' : ''}`}
                        title={kan ? undefined : t('Перемикач доступний лише для активного домену.', 'De schakelaar werkt alleen voor een actief domein.')}
                        aria-label={t(`З’єднувач DNS для ${d.domeinUnicode}`, `DNS-koppeling voor ${d.domeinUnicode}`)}
                        onClick={() => schakel(d, !d.aanbieder)}>
                        <span className='edd-schuif' aria-hidden='true' />
                      </button>
                      {kan ? (
                        <div className='edd-rij-onder'>
                          <Standen s={sc} t={t} domeinId={d.id} soorten={['dns', 'tls', 'bereik', 'mail']} />
                          <ul className='edd-boom' aria-label={t(`Піддомени ${d.domeinUnicode}`, `Subdomeinen van ${d.domeinUnicode}`)}>
                            {subs.map((x) => {
                              const soorten: StandSoortUi[] = x.dienst === 'mail' ? ['dns', 'tls', 'mail'] : ['dns', 'tls', 'bereik'];
                              return (
                                <li key={x.ascii} className='edd-tak' data-subdomein={x.ascii}>
                                  <div className='edd-tak-kop'>
                                    <Favicoon s={sc} domeinId={d.id} sub={x.ascii} naam={x.unicode} />
                                    <button type='button' className='edd-rij-hoofd' onClick={() => { setVoorvullen(''); setPaneel({ domeinId: d.id, tab: 'zone' }); }}
                                      aria-label={t(`${x.unicode}.${d.domeinUnicode}: подробиці`, `${x.unicode}.${d.domeinUnicode}: details`)}>
                                      <Naam ascii={`${x.ascii}.${d.domeinAscii}`} unicode={x.unicode} zone={d.domeinUnicode} />
                                      <span className='edd-stand'><Teken naam='wereld' maat={12} />{dienstLabel(x.dienst, t)}{x.actief ? '' : t(' · вимкнено', ' · uit')}</span>
                                    </button>
                                  </div>
                                  <Standen s={sc} t={t} domeinId={d.id} sub={x.ascii} soorten={soorten} />
                                </li>
                              );
                            })}
                            <li className='edd-tak is-nieuw'>
                              {subVorm === d.id
                                ? <SubdomeinVorm s={sc} t={t} domeinId={d.id} domeinUnicode={d.domeinUnicode} onKlaar={(r) => void subKlaar(d, r)} onAnnuleer={() => setSubVorm(null)} />
                                : <button type='button' className='edd-knop is-klein is-plat' onClick={() => setSubVorm(d.id)}><Teken naam='plus' maat={14} />{t('Піддомен', 'Subdomein')}</button>}
                            </li>
                          </ul>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
      </section>

      <Beschikbaarheid c={c} t={t} />

      {open ? <DnsDomeinPaneel key={open.id} lang={lang} t={t} c={c} domein={open} tab={paneel!.tab} onTab={(tab) => setPaneel({ domeinId: open.id, tab })}
        onSluit={() => { setPaneel(null); setVoorvullen(''); }} onGewijzigd={() => void laad()} variabelen={variabelen} voorvullen={voorvullen} /> : null}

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
