// Cloud vNext — INTEGRATIES: het eerlijke integratiecentrum. De statische catalogus (shared/cloud-vnext-model.ts) zegt wat er
// in de code zit; de route /api/owner/cloud/vnext/integraties (backend/cloud-vnext-integraties.ts) zegt wat er LEEFT (Google-
// accounts, M4-sleutels op de server, zoekindex). Niets heet «підключено» zonder die levende controle, en er bestaat geen
// koppelknop voor een aanbieder waarvan de sleutels of de code ontbreken — de kaart zegt dan eerlijk wat de eigenaar moet doen.
// Google koppelen loopt via de BESTAANDE route (providers/google/connect/start) in een popup die vóór de await opengaat
// (popup-blokkering), daarna peilt dit scherm de levende status elke 3 s, hoogstens 4 minuten.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, FileUp, FolderSync, KeyRound, Link2, LoaderCircle, Lock, Minus, Plus, RefreshCw, Search, Server, Settings2, X } from 'lucide-react';
import { CLOUD_RICHTING_LABEL, CLOUD_STAND_LABEL, CLOUD_VNEXT_AANBIEDERS, cloudTekst, type CloudVnextAanbieder, type CloudWebdavAanbieder, type CloudWebdavKoppeling } from '../../../shared/cloud-vnext-model';
import { CLOUD_EXTERNE_DIENSTEN, EXTERNE_DIENST_GROEPEN, type ExterneDienstGroepId } from '../../../shared/cloud-externe-catalogus';
import { OVERDRACHT_GRENZEN } from '../../../shared/cloud-overdracht-model';
import { cloudClient, CloudFout, type IntegratiesUit } from '../cloud-client';
import { cloudVnextUitbreidingClient } from '../cloud-vnext-client';
import type { OnderdeelProps } from '../CloudPagina';
import { foutTekst, tr, type Lang } from '../tekst';

import { registerGroep } from '../register-koppeling';
import MerkLogo from '../../merk/MerkLogo';
import { useCatalogusV2 } from '../../integraties/catalogus-vlag';
import { AutomatiseringenSectie, WebdavAanbiederVeld } from './WebdavEnTaken';
import '../cloud-integraties-maquette.css';

const POLL_MS = 3000, POLL_MAX_MS = 4 * 60_000;

/** Statuswoord van een account, vertaald waar bekend; onbekende codes blijven zichtbaar (eerlijk, niets verzonnen). */
export const accountStatusTekst = (lang: Lang, status: string): string => {
  const map: Record<string, [string, string]> = {
    connected: ['підключено', 'gekoppeld'], reauth_required: ['потрібен повторний вхід', 'opnieuw aanmelden nodig'],
    disconnected: ['відключено', 'losgekoppeld'], disconnect_pending: ['відключення триває', 'loskoppelen bezig'],
    pending: ['очікує', 'wacht'], revoked: ['відкликано', 'ingetrokken'], not_connected: ['не підключено', 'niet gekoppeld'],
  };
  const p = map[status]; return p ? tr(lang, p[0], p[1]) : status;
};

/**
 * Checklist van de omgevingsvariabelen uit `vereist` (alleen 'sleutels-nodig'), met de LEVENDE m4-stand van de server:
 * ja/nee voor de ID+SECRET-paar (de server meldt het paar als één boolean) en voor CLOUD_M4_CONNECTIONS_STAGING; de overige
 * vlaggen rapporteert deze route niet — dat staat er dan eerlijk bij in plaats van een verzonnen vinkje.
 */
export function SleutelsChecklist({ lang, aanbieder, m4 }: { lang: Lang; aanbieder: CloudVnextAanbieder; m4: IntegratiesUit['m4'] | null }) {
  const rij = m4?.aanbieders.find((x) => x.id === aanbieder.id) || null;
  const standVan = (naam: string): 'ja' | 'nee' | 'onbekend' => {
    if (!m4) return 'onbekend';
    if (naam.endsWith('_CLIENT_ID') || naam.endsWith('_CLIENT_SECRET')) return rij ? (rij.sleutelsAanwezig ? 'ja' : 'nee') : 'onbekend';
    if (naam === 'CLOUD_M4_CONNECTIONS_STAGING') return m4.stagingAan ? 'ja' : 'nee';
    return 'onbekend';
  };
  if (!aanbieder.vereist?.length) return null;
  return (
    <div className='cvi-checklist' data-cvi-checklist={aanbieder.id}>
      <strong>{tr(lang, 'Що потрібно від власника сервера', 'Wat de servereigenaar moet zetten')}</strong>
      <ul>
        {aanbieder.vereist.map((naam) => {
          const stand = standVan(naam);
          return (
            <li key={naam} className={`cvi-check is-${stand}`} data-cvi-env={naam} data-cvi-stand={stand}>
              {stand === 'ja' ? <Check aria-hidden='true' /> : stand === 'nee' ? <X aria-hidden='true' /> : <Minus aria-hidden='true' />}
              <code>{naam}</code>
              <span>{stand === 'ja' ? tr(lang, 'на сервері є', 'staat op de server') : stand === 'nee' ? tr(lang, 'на сервері немає', 'ontbreekt op de server') : tr(lang, 'цей маршрут не звітує', 'wordt hier niet gerapporteerd')}</span>
            </li>
          );
        })}
      </ul>
      <p className='cvn-hint'>{tr(lang, 'ID і SECRET сервер перевіряє як пару: ✗ означає, що принаймні один із двох порожній.', 'ID en SECRET controleert de server als paar: ✗ betekent dat minstens één van beide leeg is.')}</p>
    </div>
  );
}

/** REESTR-LOGO-001: het merk uit het ENE merkregister (src/merk, de grote tabel lui); monogram alleen zonder merk met herkomst.
 *  Логотип сервісу — з єдиного реєстру; літери лише там, де справжнього знака немає. */
export const Monogram = ({ tekst, merk, naam }: { tekst: string; merk?: string; naam?: string }) => merk
  ? <span className='cvi-monogram is-merk' aria-hidden='true'><MerkLogo id={merk} naam={naam || tekst} logo={merk} maat={28} /></span>
  : <span className='cvi-monogram' aria-hidden='true'>{tekst}</span>;

export default function Integraties({ lang, naarTab }: OnderdeelProps) {
  const [data, setData] = useState<(IntegratiesUit & { webdav?: { koppelingen: CloudWebdavKoppeling[] } }) | null>(null);
  const [webdavLijst, setWebdavLijst] = useState<CloudWebdavKoppeling[]>([]);
  const [actieveRegels, setActieveRegels] = useState(0);
  const [fout, setFout] = useState('');
  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [wachten, setWachten] = useState(false); // вікно входу відкрите → опитування кожні 3 с, до 4 хв
  const poll = useRef<{ timer: number; tot: number; was: number } | null>(null);

  const laad = useCallback(async (): Promise<IntegratiesUit | null> => {
    try {
      const vers = (await cloudClient.integraties()) as IntegratiesUit & { webdav?: { koppelingen: CloudWebdavKoppeling[] } };
      setData(vers);
      if (vers.webdav?.koppelingen) {
        setWebdavLijst(vers.webdav.koppelingen);
      } else {
        void cloudVnextUitbreidingClient.webdavLijst().then((w) => setWebdavLijst(w.koppelingen)).catch(() => undefined);
      }
      setFout('');
      return vers;
    }
    catch (e) { setFout(foutTekst(lang, e instanceof CloudFout ? e.code : 'FOUT', e instanceof CloudFout ? e.data : undefined)); return null; }
    finally { setLaden(false); }
  }, [lang]);
  useEffect(() => { void laad(); }, [laad]);

  const dataRef = useRef<IntegratiesUit | null>(null);
  dataRef.current = data;
  const stopPoll = useCallback(() => { if (poll.current) { window.clearInterval(poll.current.timer); poll.current = null; } setWachten(false); }, []);
  useEffect(() => () => { if (poll.current) window.clearInterval(poll.current.timer); }, []);
  const startPoll = useCallback(() => {
    stopPoll(); setWachten(true);
    const was = (dataRef.current?.google.accounts.filter((a) => a.status === 'connected').length ?? 0);
    const timer = window.setInterval(async () => {
      if (!poll.current || Date.now() > poll.current.tot) { stopPoll(); return; }
      const vers = await laad();
      const nu = vers?.google.accounts.filter((a) => a.status === 'connected').length ?? 0;
      if (vers && nu > poll.current.was) stopPoll();
    }, POLL_MS);
    poll.current = { timer, tot: Date.now() + POLL_MAX_MS, was };
  }, [laad, stopPoll]);

  /** Google koppelen via de bestaande route; de popup gaat open VÓÓR de await, anders blokkeert de browser hem. */
  const googleKoppelen = async (rol: 'primary' | 'additional') => {
    if (bezig) return;
    const venster = window.open('about:blank', 'cloud-google-koppeling', 'popup=yes,width=520,height=720');
    setBezig(true);
    try {
      const r = await cloudClient.googleStart(rol);
      if (r.authUrl) { if (venster) venster.location.href = r.authUrl; else location.assign(r.authUrl); startPoll(); }
      else { venster?.close(); await laad(); }
    } catch (e) { venster?.close(); setFout(foutTekst(lang, e instanceof CloudFout ? e.code : 'FOUT', e instanceof CloudFout ? e.data : undefined)); }
    finally { setBezig(false); }
  };

  const levend = (a: CloudVnextAanbieder): boolean => {
    if (!data) return false;
    if (a.levend === 'google') return data.google.gekoppeld;
    if (a.levend === 'photos') return data.photos.gekoppeld;
    if (a.levend === 'm4') return Boolean(data.m4.aanbieders.find((x) => x.id === a.id)?.accounts.some((acc) => acc.status === 'connected'));
    if (a.levend === 'webdav') return webdavLijst.some((k) => k.aanbieder === a.id && k.status === 'connected');
    return false;
  };
  const aantalLevend = data ? CLOUD_VNEXT_AANBIEDERS.filter(levend).length : 0;
  const overige = CLOUD_VNEXT_AANBIEDERS.filter((a) => a.id !== 'google-drive' && a.id !== 'google-photos');
  const drive = CLOUD_VNEXT_AANBIEDERS.find((a) => a.id === 'google-drive');
  const fotos = CLOUD_VNEXT_AANBIEDERS.find((a) => a.id === 'google-photos');

  const registerAan = useCatalogusV2() === true; // UI-013 fase 2: registerbadge achter vlag
  const standBadge = (a: CloudVnextAanbieder) => (<>
    <span className={`cvi-stand is-${a.stand}${levend(a) ? ' is-levend' : ''}`} data-cvi-standbadge={a.stand}>
      {levend(a) ? tr(lang, 'підключено', 'gekoppeld') : cloudTekst(CLOUD_STAND_LABEL[a.stand], lang)}
    </span>{registerAan ? (() => { const g = registerGroep(a.id); return g ? <span className='cvi-stand is-register' data-cvi-register={g.groep}>{tr(lang, 'Каталог: ', 'Catalogus: ')}{lang === 'uk' ? g.uk : g.nl}{g.adapter ? tr(lang, ' · є перевірка з’єднання', ' · verbindingscontrole beschikbaar') : ''}</span> : null; })() : null}
  </>);

  if (laden) return <section className='cvn-leeg'><p className='cvn-hint' role='status' aria-busy='true'><LoaderCircle className='cvi-draai' aria-hidden='true' />{tr(lang, 'Перевіряємо живий стан підключень…', 'Levende koppelstatus controleren…')}</p></section>;

  return (
    <div className='cvi' data-cvi-centrum=''>
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout} <button type='button' className='cvn-knop is-klein' onClick={() => { setLaden(true); void laad(); }}><RefreshCw aria-hidden='true' />{tr(lang, 'Ще раз', 'Opnieuw')}</button></p> : null}

      {/* ---- samenvatting: alleen controleerbare feiten, geen marketinggetallen ---- */}
      <section className='cvn-blok cvi-samenvatting' aria-label={tr(lang, 'Зведення', 'Samenvatting')}>
        <div className='cvi-chips'>
          <span className='cvi-chip is-ok' data-cvi-levend={aantalLevend}><Link2 aria-hidden='true' />{tr(lang, `Підключено: ${aantalLevend}`, `Gekoppeld: ${aantalLevend}`)}</span>
          <span className='cvi-chip'><FolderSync aria-hidden='true' />{tr(lang, 'Фонова синхронізація проєкції Google: кожні 5 хв', 'Achtergrondsynchronisatie van de Google-projectie: elke 5 min')}</span>
          <span className='cvi-chip'><Lock aria-hidden='true' />{tr(lang, 'Ключі доступу: зашифровано на сервері', 'Toegangssleutels: versleuteld op de server')}</span>
          <span className={`cvi-chip${actieveRegels > 0 ? ' is-ok' : ''}`} data-cvi-regels={actieveRegels}>
            {tr(lang, `Правила автоматизацій: ${actieveRegels}`, `Automatiseringsregels: ${actieveRegels}`)}
          </span>
        </div>
      </section>

      {/* ---- gekoppeld: Google Drive (echte accounts) en Google Photos (levende scope-controle) ---- */}
      <section className='cvn-blok' aria-labelledby='cvi-gekoppeld-kop'>
        <h3 id='cvi-gekoppeld-kop'><Link2 aria-hidden='true' />{tr(lang, 'Підключені', 'Gekoppeld')}</h3>
        {wachten ? <p className='cvn-melding is-info' role='status'><LoaderCircle className='cvi-draai' aria-hidden='true' />{tr(lang, 'Вікно входу Google відкрито — щойно ви завершите, список оновиться сам (перевірка кожні 3 с, до 4 хв).', 'Het Google-aanmeldvenster is open — zodra u klaar bent, ververst de lijst zichzelf (controle elke 3 s, tot 4 min).')}</p> : null}

        <article className='cvi-kaart is-open' data-cvi-aanbieder='google-drive'>
          <div className='cvi-kaart-kop'>
            <Monogram tekst={drive?.monogram || 'G'} merk='googledrive' naam='Google Drive' />
            <div className='cvi-kaart-naam'><strong>Google Drive</strong><span className='cvi-richting'>{cloudTekst(CLOUD_RICHTING_LABEL['lezen-en-schrijven'], lang)}</span></div>
            {drive ? standBadge(drive) : null}
          </div>
          {data?.google.fout ? <p className='cvn-melding is-fout'>{tr(lang, 'Стан Google зараз не читається:', 'De Google-status is nu niet leesbaar:')} <code>{data.google.fout}</code></p> : null}
          <p className='cvn-hint' data-cvi-grens='google-drive'>{cloudTekst(OVERDRACHT_GRENZEN['google-drive'].bron, lang)}</p>
          {data?.google.accounts.length ? (
            <ul className='cvi-accounts'>
              {data.google.accounts.map((a) => (
                <li key={a.id} data-cvi-account={a.id}>
                  <span className={`cvi-stip is-${a.status === 'connected' ? 'ok' : 'uit'}`} aria-hidden='true' />
                  <span className='cvi-account-mail'>{a.email || tr(lang, '(без адреси)', '(zonder adres)')}</span>
                  <span className='cvi-account-status'>{accountStatusTekst(lang, a.status)}{a.actief ? ` · ${tr(lang, 'активний', 'actief')}` : ''}</span>
                </li>
              ))}
            </ul>
          ) : <p className='cvn-hint'>{tr(lang, 'Жодного облікового запису Google ще не підключено.', 'Er is nog geen Google-account gekoppeld.')}</p>}
          <div className='cvi-acties'>
            {data?.google.gekoppeld ? (
              <>
                <button type='button' className='cvn-knop' onClick={() => naarTab('google')} data-cvi-actie='beheren'><Settings2 aria-hidden='true' />{tr(lang, 'Керувати', 'Beheren')}</button>
                <button type='button' className='cvn-knop' disabled={bezig} onClick={() => void googleKoppelen('additional')} data-cvi-actie='extra-account'><Plus aria-hidden='true' />{tr(lang, 'Ще обліковий запис', 'Nog een account')}</button>
              </>
            ) : (
              <button type='button' className='cvn-knop is-hoofd' disabled={bezig} onClick={() => void googleKoppelen('primary')} data-cvi-actie='koppelen'><Link2 aria-hidden='true' />{tr(lang, 'Підключити Google Drive', 'Google Drive koppelen')}</button>
            )}
          </div>
          {drive ? <p className='cvn-hint'>{cloudTekst(drive.detail, lang)}</p> : null}
        </article>

        <article className='cvi-kaart is-open' data-cvi-aanbieder='google-photos'>
          <div className='cvi-kaart-kop'>
            <Monogram tekst={fotos?.monogram || 'GP'} merk='googlephotos' naam='Google Photos' />
            <div className='cvi-kaart-naam'><strong>Google Photos</strong><span className='cvi-richting'>{cloudTekst(CLOUD_RICHTING_LABEL.importeren, lang)}</span></div>
            {fotos ? standBadge(fotos) : null}
          </div>
          {fotos ? <p className='cvn-hint'>{cloudTekst(fotos.uitleg, lang)}</p> : null}
          <div className='cvi-acties'>
            <button type='button' className='cvn-knop' onClick={() => naarTab('photos')} data-cvi-actie='fotos'><Settings2 aria-hidden='true' />{data?.photos.gekoppeld ? tr(lang, 'Відкрити Фото', 'Foto’s openen') : tr(lang, 'Підключити на сторінці Фото', 'Koppelen op de pagina Foto’s')}</button>
          </div>
          {!data?.photos.gekoppeld && fotos ? <p className='cvn-hint'>{cloudTekst(fotos.detail, lang)}</p> : null}
        </article>
      </section>

      {/* ---- beschikbaar: de rest van de catalogus, zonder valse koppelknoppen ---- */}
      <section className='cvn-blok' aria-labelledby='cvi-beschikbaar-kop'>
        <h3 id='cvi-beschikbaar-kop'><Search aria-hidden='true' />{tr(lang, 'Доступні сховища', 'Beschikbare opslagdiensten')}</h3>
        <p className='cvn-hint'>{tr(lang, 'Чесно, станом на сьогодні: що в коді, чого бракує і які обхідні шляхи. Кнопки підключення немає там, де вона б збрехала.', 'Eerlijk, per vandaag: wat in de code zit, wat ontbreekt en welke omwegen er zijn. Er is geen koppelknop waar die zou liegen.')}</p>
        <div className='cvi-kaarten'>
          {overige.map((a) => {
            const m4rij = data?.m4.aanbieders.find((x) => x.id === a.id) || null;
            const allesJa = Boolean(m4rij?.sleutelsAanwezig && data?.m4.stagingAan);
            return (
              <details key={a.id} className='cvi-kaart' data-cvi-aanbieder={a.id} data-cvi-stand={a.stand}>
                <summary>
                  <Monogram tekst={a.monogram} merk={a.merk} naam={a.naam} />
                  <div className='cvi-kaart-naam'><strong>{a.naam}</strong><span className='cvi-richting'>{cloudTekst(CLOUD_RICHTING_LABEL[a.richting], lang)}</span></div>
                  {standBadge(a)}
                </summary>
                <div className='cvi-kaart-inhoud'>
                  <p>{cloudTekst(a.uitleg, lang)}</p>
                  <p className='cvn-hint'>{cloudTekst(a.detail, lang)}</p>
                  {a.stand === 'sleutels-nodig' ? (
                    <>
                      <SleutelsChecklist lang={lang} aanbieder={a} m4={data?.m4 || null} />
                      {m4rij?.accounts.length ? (
                        <ul className='cvi-accounts'>
                          {m4rij.accounts.map((acc) => (
                            <li key={acc.id} data-cvi-account={acc.id}>
                              <span className={`cvi-stip is-${acc.status === 'connected' ? 'ok' : 'uit'}`} aria-hidden='true' />
                              <span className='cvi-account-mail'>{acc.label}</span>
                              <span className='cvi-account-status'>{accountStatusTekst(lang, acc.status)}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {allesJa && !m4rij?.accounts.length ? <p className='cvn-melding is-info'>{tr(lang, 'Ключі на сервері встановлені, підключення увімкнено — облікових записів ще немає.', 'De sleutels staan op de server en de koppeling staat aan — er zijn nog geen accounts gekoppeld.')}</p> : null}
                    </>
                  ) : null}
                  {a.stand === 'webdav' && (a.id === 'nextcloud' || a.id === 'nas-webdav') ? (
                    <WebdavAanbiederVeld
                      lang={lang}
                      aanbieder={a.id as CloudWebdavAanbieder}
                      koppelingen={webdavLijst}
                      opGewijzigd={async () => { await laad(); }}
                    />
                  ) : null}
                  {a.omweg ? <p className='cvi-omweg'>{cloudTekst(a.omweg, lang)}</p> : null}
                  <a className='cvi-site' href={a.site} target='_blank' rel='noreferrer noopener'><ExternalLink aria-hidden='true' />{a.site.replace(/^https:\/\//, '')}</a>
                </div>
              </details>
            );
          })}
        </div>
      </section>

      <AutomatiseringenSectie
        lang={lang}
        googleAccounts={data?.google.accounts || []}
        opRegelsAantal={setActieveRegels}
      />

      <ZevenGroepenDienstenCentrum lang={lang} />

      {/* ---- synchronisatie en richtingen: alleen wat echt zo werkt ---- */}
      <section className='cvn-blok' aria-labelledby='cvi-sync-kop'>
        <h3 id='cvi-sync-kop'><FolderSync aria-hidden='true' />{tr(lang, 'Синхронізація і напрямки', 'Synchronisatie en richtingen')}</h3>
        <ul className='cvi-sync'>
          <li data-cvi-sync='drive'><Check aria-hidden='true' />{tr(lang, 'Google Drive: метадані синхронізуються у фоні кожні 5 хв (проєкція на сервері); читання і запис — через сторінку Google Drive.', 'Google Drive: metadata synchroniseert elke 5 min op de achtergrond (projectie op de server); lezen en schrijven via de pagina Google Drive.')}</li>
          <li data-cvi-sync='zoek-cloud'>{data?.zoekIndex.cloud ? <Check aria-hidden='true' /> : <X aria-hidden='true' />}{tr(lang, `Пошуковий індекс знає власну хмару: ${data?.zoekIndex.cloud ? 'так' : 'ні'}.`, `De zoekindex kent de eigen cloud: ${data?.zoekIndex.cloud ? 'ja' : 'nee'}.`)}</li>
          <li data-cvi-sync='zoek-drive'>{data?.zoekIndex.drive ? <Check aria-hidden='true' /> : <X aria-hidden='true' />}{tr(lang, `Пошуковий індекс знає Google Drive: ${data?.zoekIndex.drive ? 'так' : 'ні'}.`, `De zoekindex kent Google Drive: ${data?.zoekIndex.drive ? 'ja' : 'nee'}.`)}</li>
          <li data-cvi-sync='fotos'><Check aria-hidden='true' />{tr(lang, 'Google Photos: перенесення за вашим вибором у вікні Google — автоматичного читання всієї бібліотеки Google не надає.', 'Google Photos: import op uw keuze in het Google-venster — volledige bibliotheeksynchronisatie geeft Google aan niemand.')}</li>
          <li data-cvi-sync='webdav'><Check aria-hidden='true' />{tr(lang, 'Nextcloud та власний NAS: захищене читання тек за протоколом WebDAV (HTTPS) із шифруванням пароля сховищем ключів.', 'Nextcloud en eigen NAS: beveiligd lezen van mappen via WebDAV (HTTPS) met wachtwoordversleuteling in de sleutelkluis.')}</li>
          <li data-cvi-sync='tokens'><Lock aria-hidden='true' />{tr(lang, 'Ключі доступу зашифровані на сервері (AES-256-GCM) і ніколи не потрапляють у оглядач чи у відповіді цієї сторінки.', 'Toegangssleutels zijn op de server versleuteld (AES-256-GCM) en komen nooit in de browser of in de antwoorden van deze pagina.')}</li>
          <li data-cvi-sync='automatisering'><Check aria-hidden='true' />{tr(lang, 'Правила автоматизацій виконують перевірені фонові передачі між власним сховищем та підключеним Google Диском у межах поточного простору.', 'Automatiseringsregels voeren gecontroleerde achtergrondoverdrachten uit tussen uw eigen opslag en gekoppelde Google Drive binnen de huidige ruimte.')}</li>
        </ul>
      </section>
    </div>
  );
}

function ZevenGroepenDienstenCentrum({ lang }: { lang: Lang }) {
  const [actieveGroep, setActieveGroep] = useState<ExterneDienstGroepId | 'alle'>('alle');
  const [levendKaart, setLevendKaart] = useState<Record<string, boolean>>({});
  const [sftpLijst, setSftpLijst] = useState<Array<{ id: string; naam: string; host: string; poort: number }>>([]);
  const [sftpHost, setSftpHost] = useState('');
  const [sftpPoort, setSftpPoort] = useState('22');
  const [sftpGebruiker, setSftpGebruiker] = useState('');
  const [sftpWachtwoord, setSftpWachtwoord] = useState('');
  const [hostKeyFingerprint, setHostKeyFingerprint] = useState('');
  const [monobankToken, setMonobankToken] = useState('');
  const [novaposhtaSleutel, setNovaposhtaSleutel] = useState('');
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');
  const [fout, setFout] = useState('');
  const docInvoerRef = useRef<HTMLInputElement | null>(null);
  const [docDienstId, setDocDienstId] = useState('cm');

  const haalDienstenOverzicht = useCallback(async () => {
    try {
      const ov = await cloudClient.diensten({ actie: 'overzicht' });
      const lijst = Array.isArray(ov.diensten) ? (ov.diensten as Array<Record<string, unknown>>) : [];
      const kaart: Record<string, boolean> = {};
      for (const d of lijst) {
        if (typeof d.id === 'string') kaart[d.id] = d.gekoppeld === true;
      }
      setLevendKaart(kaart);
      if (Array.isArray(ov.sftpKoppelingen)) {
        setSftpLijst(ov.sftpKoppelingen as Array<{ id: string; naam: string; host: string; poort: number }>);
      }
    } catch {
      // Каталог лишається чесним навіть за відсутності живого відгуку: gekoppeld = false
    }
  }, []);

  useEffect(() => {
    void haalDienstenOverzicht();
  }, [haalDienstenOverzicht]);

  const verbindSftp = async () => {
    if (!sftpHost.trim() || !sftpGebruiker.trim() || !hostKeyFingerprint.trim()) {
      setFout(tr(lang, 'Вкажіть вузол SFTP, користувача та обов’язковий відбиток ключа сервера (SHA256:…).', 'Vul de SFTP-server, gebruiker en verplichte servervingerafdruk (SHA256:…) in.'));
      return;
    }
    setBezig(true); setFout(''); setMelding('');
    try {
      await cloudClient.diensten({
        actie: 'sftp-verbind',
        naam: sftpHost.trim(),
        host: sftpHost.trim(),
        poort: Number(sftpPoort) || 22,
        gebruiker: sftpGebruiker.trim(),
        gebruikersnaam: sftpGebruiker.trim(),
        wachtwoord: sftpWachtwoord,
        hostKeyFingerprint: hostKeyFingerprint.trim(),
      });
      setSftpWachtwoord('');
      setMelding(tr(lang, 'Вузол SFTP перевірено й зашифровано у сховищі ключів.', 'SFTP-server gecontroleerd en versleuteld in de sleutelkluis.'));
      await haalDienstenOverzicht();
    } catch (e) {
      setFout(foutTekst(lang, e instanceof CloudFout ? e.code : 'FOUT', e instanceof CloudFout ? e.data : undefined));
    } finally {
      setBezig(false);
    }
  };

  const bewaarSleutel = async (actie: 'monobank-verbind' | 'novaposhta-verbind', waarde: string, wis: () => void) => {
    if (!waarde.trim()) return;
    setBezig(true); setFout(''); setMelding('');
    try {
      await cloudClient.diensten({ actie, token: waarde.trim(), apiKey: waarde.trim() });
      wis();
      setMelding(tr(lang, 'Ключ зашифровано у сховищі ключів простору.', 'Sleutel versleuteld opgeslagen in de sleutelkluis van de ruimte.'));
      await haalDienstenOverzicht();
    } catch (e) {
      setFout(foutTekst(lang, e instanceof CloudFout ? e.code : 'FOUT', e instanceof CloudFout ? e.data : undefined));
    } finally {
      setBezig(false);
    }
  };

  const importeerOfficieelDocument = async (bestand: File) => {
    setBezig(true); setFout(''); setMelding('');
    try {
      const b64 = await new Promise<string>((los, breek) => {
        const lezer = new FileReader();
        lezer.onerror = () => breek(new Error('FOUT'));
        lezer.onload = () => los(String(lezer.result || '').split(',')[1] || '');
        lezer.readAsDataURL(bestand);
      });
      await cloudClient.diensten({
        actie: 'officieel-document-invoer',
        dienstId: docDienstId,
        naam: bestand.name,
        mime: bestand.type || 'application/octet-stream',
        data: b64,
      });
      setMelding(tr(lang, `Документ «${bestand.name}» прийнято, перевірено й розпізнано у «Вхідних».`, `Stuk «${bestand.name}» ontvangen, gecontroleerd en herkend in «Postvak in».`));
    } catch (e) {
      setFout(foutTekst(lang, e instanceof CloudFout ? e.code : 'FOUT', e instanceof CloudFout ? e.data : undefined));
    } finally {
      setBezig(false);
    }
  };

  const zichtbareGroepen = actieveGroep === 'alle'
    ? EXTERNE_DIENST_GROEPEN
    : EXTERNE_DIENST_GROEPEN.filter((g) => g.id === actieveGroep);

  return (
    <section className='cvn-blok' aria-labelledby='cvi-zeven-groepen-kop' data-cvi-zeven-groepen=''>
      <h3 id='cvi-zeven-groepen-kop'>{tr(lang, 'Керівний центр зовнішніх служб (7 предметних груп)', 'Beheercentrum voor externe diensten (7 vakgroepen)')}</h3>
      <p className='cvn-hint'>
        {tr(
          lang,
          'Усі 7 груп екосистеми, європейських, українських та бельгійських служб з 8 перевіреними полями прозорості стану без вигаданих зелених позначок.',
          'Alle 7 groepen van ecosysteem-, Europese, Oekraïense en Belgische diensten met 8 gecontroleerde statusvelden zonder schijnkoppelingen.',
        )}
      </p>

      <div className='cvn-chips' role='tablist' aria-label={tr(lang, 'Предметні групи служб', 'Vakgroepen van diensten')}>
        <button
          type='button'
          role='tab'
          aria-selected={actieveGroep === 'alle'}
          className={`cvn-knop is-klein${actieveGroep === 'alle' ? ' is-actief' : ''}`}
          onClick={() => setActieveGroep('alle')}
        >
          {tr(lang, `Усі групи (${CLOUD_EXTERNE_DIENSTEN.length})`, `Alle groepen (${CLOUD_EXTERNE_DIENSTEN.length})`)}
        </button>
        {EXTERNE_DIENST_GROEPEN.map((g) => (
          <button
            key={g.id}
            type='button'
            role='tab'
            aria-selected={actieveGroep === g.id}
            className={`cvn-knop is-klein${actieveGroep === g.id ? ' is-actief' : ''}`}
            onClick={() => setActieveGroep(g.id)}
          >
            {g.naam[lang]}
          </button>
        ))}
      </div>

      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
      {melding ? <p className='cvn-melding is-ok' role='status'>{melding}</p> : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 'var(--ruimte-3)', marginTop: 'var(--ruimte-3)' }}>
        <article className='cvi-kaart is-open' data-cvi-sftp-paneel=''>
          <div className='cvi-kaart-kop'>
            <Server aria-hidden='true' />
            <div className='cvi-kaart-naam'>
              <strong>{tr(lang, 'Захищений SFTP-сервер (із перевіркою відбитка ключа)', 'Beveiligde SFTP-server (met vingerafdrukcontrole)')}</strong>
              <span className='cvi-richting'>SSH / SFTP</span>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
            <input value={sftpHost} onChange={(e) => setSftpHost(e.target.value)} placeholder={tr(lang, 'Адреса сервера (напр. nas.example.org)', 'Serveradres (bijv. nas.example.org)')} />
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={sftpPoort} onChange={(e) => setSftpPoort(e.target.value)} style={{ width: 84 }} placeholder='22' />
              <input value={sftpGebruiker} onChange={(e) => setSftpGebruiker(e.target.value)} style={{ flex: 1 }} placeholder={tr(lang, 'Користувач', 'Gebruiker')} />
            </div>
            <input type='password' value={sftpWachtwoord} onChange={(e) => setSftpWachtwoord(e.target.value)} placeholder={tr(lang, 'Пароль або ключ доступу', 'Wachtwoord of toegangssleutel')} />
            <input value={hostKeyFingerprint} onChange={(e) => setHostKeyFingerprint(e.target.value)} placeholder='SHA256:… (hostKeyFingerprint)' />
            <button type='button' className='cvn-knop is-klein is-hoofd' disabled={bezig} onClick={() => void verbindSftp()}>
              {tr(lang, 'Зберегти підключення SFTP', 'SFTP-koppeling bewaren')}
            </button>
            {sftpLijst.length > 0 ? (
              <p className='cvn-hint'>{tr(lang, `Збережених вузлів SFTP: ${sftpLijst.length}`, `Bewaarde SFTP-servers: ${sftpLijst.length}`)}</p>
            ) : null}
          </div>
        </article>

        <article className='cvi-kaart is-open' data-cvi-ua-be-invoer=''>
          <div className='cvi-kaart-kop'>
            <FileUp aria-hidden='true' />
            <div className='cvi-kaart-naam'>
              <strong>{tr(lang, 'Прийом офіційних документів України та Бельгії', 'Invoer van officiële stukken Oekraïne en België')}</strong>
              <span className='cvi-richting'>{tr(lang, 'Дія · КЕП .p7s · CM · MyMinfin · CODA/CAMT', 'Diia · .p7s · CM · MyMinfin · CODA/CAMT')}</span>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
            <select value={docDienstId} onChange={(e) => setDocDienstId(e.target.value)}>
              <option value='cm'>CM / Ziekenfonds (BE)</option>
              <option value='myminfin'>MyMinfin / Tax-on-web (BE)</option>
              <option value='myebox'>My eBox / Doccle (BE)</option>
              <option value='belgische-banken'>KBC / Belfius / BNP CODA & CAMT.053 (BE)</option>
              <option value='diia'>Дія / КЕП .p7s (UA)</option>
              <option value='privatbank'>ПриватБанк / Монобанк виписка (UA)</option>
              <option value='helsi-medisch-ua'>Медична довідка / Helsi (UA)</option>
            </select>
            <input
              ref={docInvoerRef}
              type='file'
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void importeerOfficieelDocument(f);
              }}
            />
            <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => docInvoerRef.current?.click()}>
              <FileUp aria-hidden='true' />{tr(lang, 'Завантажити документ на розпізнавання', 'Document aanleveren voor herkenning')}
            </button>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type='password' value={monobankToken} onChange={(e) => setMonobankToken(e.target.value)} style={{ flex: 1 }} placeholder={tr(lang, 'Особистий ключ Monobank (читання)', 'Persoonlijke Monobank-leessleutel')} />
              <button type='button' className='cvn-knop is-klein' disabled={bezig || !monobankToken.trim()} onClick={() => void bewaarSleutel('monobank-verbind', monobankToken, () => setMonobankToken(''))}>
                <KeyRound aria-hidden='true' />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type='password' value={novaposhtaSleutel} onChange={(e) => setNovaposhtaSleutel(e.target.value)} style={{ flex: 1 }} placeholder={tr(lang, 'Ключ відстеження Нової пошти', 'Volgsleutel Nova Poshta')} />
              <button type='button' className='cvn-knop is-klein' disabled={bezig || !novaposhtaSleutel.trim()} onClick={() => void bewaarSleutel('novaposhta-verbind', novaposhtaSleutel, () => setNovaposhtaSleutel(''))}>
                <KeyRound aria-hidden='true' />
              </button>
            </div>
          </div>
        </article>
      </div>

      {zichtbareGroepen.map((groep) => {
        const diensten = CLOUD_EXTERNE_DIENSTEN.filter((d) => d.groep === groep.id);
        return (
          <div key={groep.id} style={{ marginTop: 'var(--ruimte-3)' }} data-cvi-groep={groep.id}>
            <h4>{groep.naam[lang]}</h4>
            <p className='cvn-hint'>{groep.beschrijving[lang]}</p>
            <div className='cvi-kaarten'>
              {diensten.map((d) => {
                const isNuLevend = levendKaart[d.id] === true;
                return (
                  <details key={d.id} className='cvi-kaart' data-cvi-dienst={d.id}>
                    <summary>
                      <span className='cvi-monogram is-merk' aria-hidden='true'>
                        <MerkLogo id={d.id} naam={d.naam} logo={d.merk} maat={28} />
                      </span>
                      <div className='cvi-kaart-naam'>
                        <strong>{d.naamTweetalig[lang]}</strong>
                        <span className='cvi-richting'>{d.verbindingsWijze} · {d.richting}</span>
                      </div>
                      <span className={`cvi-stand${isNuLevend ? ' is-levend' : ''}`}>
                        {isNuLevend
                          ? tr(lang, 'підключено', 'gekoppeld')
                          : d.standaardStatus === 'werkt-nu'
                            ? tr(lang, 'готово до входу', 'klaar om te koppelen')
                            : d.standaardStatus === 'sleutels-of-server'
                              ? tr(lang, 'потрібен ключ', 'sleutel nodig')
                              : tr(lang, 'прийом документів', 'documentinvoer')}
                      </span>
                    </summary>
                    <div className='cvi-kaart-inhoud'>
                      <p><strong>{tr(lang, 'Що працює зараз:', 'Wat nu werkt:')}</strong> {d.watWerktNu[lang]}</p>
                      <p className='cvn-hint'><strong>{tr(lang, 'Що потрібно:', 'Wat nodig is:')}</strong> {d.vereistVanGebruiker[lang]}</p>
                      <p className='cvn-hint'><strong>{tr(lang, 'Обмін даними:', 'Gegevensuitwisseling:')}</strong> {d.synchronisatieWijze[lang]}</p>
                      <p className='cvn-hint'><strong>{tr(lang, 'Приватність і зберігання:', 'Privacy en opslag:')}</strong> {d.privacyEnOpslag[lang]}</p>
                      <p className='cvn-hint'><strong>{tr(lang, 'Чесні межі:', 'Eerlijke grenzen:')}</strong> {d.beperkingenEnEerlijkheid[lang]}</p>
                      <a className='cvi-site' href={d.site} target='_blank' rel='noreferrer noopener'>
                        <ExternalLink aria-hidden='true' />{d.site.replace(/^https?:\/\//, '')}
                      </a>
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}
