// DOMEIN-001, Віха 4, частина 4.9 — сторінка «Власні домени · DNS» за прапорцем eigen-domeinen-v1.
// Спершу телефон: рядок домену = назва, короткий стан і один тонкий перемикач з'єднувача; подробиці — у бічній панелі
// (src/aanmeld-vnext/Laag.tsx). Один «?» на блок. Кожне повідомлення називає конкретну причину (eigen-domein-dns-client.ts).
// DOMEIN-001, mijlpaal 4, deel 4.9 — pagina «Eigen domeinen · DNS» achter de vlag; rij = naam, korte stand, één smalle
// schakelaar; details in het zijpaneel; één «?» per blok; elke melding noemt de oorzaak.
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
};

export default function EigenDomeinenDns(p: Props) {
  const vlagLive = useVlag('eigen-domeinen-v1', false);
  const vlag = p.vlagAan ?? vlagLive;
  if (!vlag) return null;
  return <DnsPagina {...p} />;
}

function DnsPagina({ lang, tabContext, sourceOrigin, service = 'identity', client, beginPaneel }: Props) {
  const t = useCallback((uk: string, nl: string) => (lang === 'nl' ? nl : uk), [lang]);
  const c = useMemo(() => client ?? maakDnsClient({ service, tabContext, sourceOrigin }), [client, service, tabContext, sourceOrigin]);
  const [domeinen, setDomeinen] = useState<DomeinUi[] | null>(null);
  const [fout, setFout] = useState('');
  const [paneel, setPaneel] = useState<{ domeinId: string; tab: PaneelTab } | null>(beginPaneel ?? null);
  const [intrekken, setIntrekken] = useState<DomeinUi | null>(null);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');

  const laad = useCallback(async () => {
    try { setDomeinen(await c.lijst()); setFout(''); } catch (e) { setFout(foutTekst(e, t)); setDomeinen([]); }
  }, [c, t]);
  useEffect(() => { void laad(); }, [laad]);

  const open = domeinen?.find((d) => d.id === paneel?.domeinId) ?? null;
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
    <div className='edd' data-eigen-domeinen-dns=''>
      <section className='edd-blok' aria-labelledby='edd-kop-domeinen'>
        <header className='edd-blok-kop'>
          <h2 id='edd-kop-domeinen'>{t('Власні домени й DNS', 'Eigen domeinen en DNS')}</h2>
          <InfoTip label={t('Що тут', 'Wat is dit')}>
            {t('Тут видно ваші домени. Перемикач вмикає з’єднувач із постачальником DNS: тоді зміни записуються через його API. Без з’єднувача — ручний режим: ви отримуєте картки для копіювання. Натисніть на назву, щоб побачити план змін «було → стане», знімки, файл BIND і з’єднувач. Перед кожною зміною зберігається знімок, тож її можна відкотити.',
              'Hier staan uw domeinen. De schakelaar zet de koppeling met de DNS-aanbieder aan: wijzigingen gaan dan via zijn API. Zonder koppeling — handmatig: u krijgt kaarten om te kopiëren. Tik op de naam voor het plan «was → wordt», momentopnamen, het BIND-bestand en de koppeling. Vóór elke wijziging wordt een momentopname bewaard, dus terugdraaien kan.')}
          </InfoTip>
        </header>
        {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
        {melding ? <p className='edd-melding' role='status'>{melding}</p> : null}
        {domeinen === null ? <p className='edd-stil'>{t('Завантаження доменів…', 'Domeinen laden…')}</p>
          : domeinen.length === 0 && !fout ? <p className='edd-stil'>{t('Власних доменів ще немає: спершу додайте домен і підтвердьте його записом TXT.', 'Nog geen eigen domeinen: voeg eerst een domein toe en bevestig het met een TXT-record.')}</p>
            : (
              <ul className='edd-rijen'>
                {domeinen.map((d) => {
                  const s = domeinStandKort(d, t);
                  const merk = d.aanbieder ? (DNS_AANBIEDER_INFO as Record<string, { merk: string }>)[d.aanbieder]?.merk : '';
                  const kan = d.status === 'actief';
                  return (
                    <li key={d.id} className='edd-rij' data-domein={d.domeinAscii}>
                      <button type='button' className='edd-rij-hoofd' onClick={() => setPaneel({ domeinId: d.id, tab: 'zone' })}
                        aria-label={t(`${d.domeinUnicode}: подробиці`, `${d.domeinUnicode}: details`)}>
                        <span className='edd-rij-naam'>{d.domeinUnicode}</span>
                        <span className={`edd-stand is-${s.toon}`}>
                          {merk ? <Merk merk={merk} naam={aanbiederNaam(d.aanbieder)} maat={14} vorm='gliefje' terugval={null} /> : null}
                          {s.tekst}{d.ruimte === 'technisch' ? t(' · технічний простір', ' · technische ruimte') : ''}
                        </span>
                      </button>
                      <button type='button' role='switch' aria-checked={!!d.aanbieder} disabled={!kan}
                        className={`edd-schakelaar${d.aanbieder ? ' is-aan' : ''}`}
                        title={kan ? undefined : t('Перемикач доступний лише для активного домену.', 'De schakelaar werkt alleen voor een actief domein.')}
                        aria-label={t(`З’єднувач DNS для ${d.domeinUnicode}`, `DNS-koppeling voor ${d.domeinUnicode}`)}
                        onClick={() => schakel(d, !d.aanbieder)}>
                        <span className='edd-schuif' aria-hidden='true' />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
      </section>

      <Beschikbaarheid c={c} t={t} />

      {open ? <DnsDomeinPaneel key={open.id} lang={lang} t={t} c={c} domein={open} tab={paneel!.tab} onTab={(tab) => setPaneel({ domeinId: open.id, tab })}
        onSluit={() => setPaneel(null)} onGewijzigd={() => void laad()} /> : null}

      <BevestigDialoog open={!!intrekken} lang={lang} gevaarlijk bezig={bezig} id='edd-intrekken'
        titel={t(`Відкликати з’єднувач для ${intrekken?.domeinUnicode ?? ''}?`, `Koppeling voor ${intrekken?.domeinUnicode ?? ''} intrekken?`)}
        uitleg={t('Ключ постачальника буде знищено в сховищі. Записи DNS у постачальника не зміняться.', 'De sleutel van de aanbieder wordt in de kluis vernietigd. De DNS-records bij de aanbieder blijven ongewijzigd.')}
        gevolgen={[t('Далі — ручний режим: зміни як картки для копіювання.', 'Daarna handmatig: wijzigingen als kaarten om te kopiëren.'), t('Знімки зони лишаються.', 'Momentopnamen blijven bewaard.')]}
        bevestigTekst={t('Відкликати', 'Intrekken')} annuleerTekst={t('Скасувати', 'Annuleren')}
        onBevestig={trekIn} onAnnuleer={() => setIntrekken(null)} />
    </div>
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
        <InfoTip label={t('Як перевіряється', 'Hoe wordt gecontroleerd')}>
          {t('Спершу DNS: якщо домен уже має сервери імен, він зайнятий. Інакше — запит RDAP до реєстру зони за довідником IANA. Для зон без RDAP (наприклад, частина .ua) відповідь «зона без RDAP»: перевірте на сайті реєстру. Нічого не купується й не бронюється.',
            'Eerst DNS: heeft het domein al naamservers, dan is het bezet. Anders een RDAP-vraag aan het register van de zone via de IANA-lijst. Voor zones zonder RDAP (zoals een deel van .ua) is het antwoord «zone zonder RDAP»: controleer op de site van het register. Er wordt niets gekocht of gereserveerd.')}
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
