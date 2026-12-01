// DOMEIN-001, Віха 3, частини 3.5 і 3.3 (клієнт) — вікно входу на власному домені та пропозиція додати прямий ключ доступу.
// DOMEIN-001, mijlpaal 3, delen 3.5 en 3.3 (client) — aanmeldvenster op een eigen domein en het aanbod een directe passkey toe te voegen.
//
// Показується лише на власному домені (є window.__TSV_DOMEIN_KAART__). Без сеансу: «Увійти через id.tarasevych.com» (PKCE-обмін)
// і, якщо для домену вже є прямі ключі, «Увійти ключем доступу цього домену». Після входу через id.tarasevych.com — один раз
// пропозиція додати прямий ключ доступу, щоб наступні входи на цьому домені не залежали від id.tarasevych.com.
// Alleen op een eigen domein. Zonder sessie: aanmelden via id.tarasevych.com of met een directe passkey; daarna eenmalig het aanbod.
import { useEffect, useId, useRef, useState } from 'react';
import { foutCode, kanPasskey } from '../platform/webauthn';
import { EIGEN_STATUS_PAD, aanmeldenMetDomeinSleutel, domeinSleutelToevoegen, eigenDomeinKaart, eigenStartUrl, type EigenStatus } from './eigen-domein-client';
import '../geheim/codewoord-poort.css';

const AANBOD = (basis: string) => `tsv_eigen_sleutel_aanbod_v1:${basis}`;
type Stand = 'laden' | 'aanmelden' | 'aanbod' | 'klaar';

export default function EigenDomeinAanmelden() {
  const kaart = eigenDomeinKaart();
  const [stand, setStand] = useState<Stand>('laden');
  const [status, setStatus] = useState<EigenStatus | null>(null);
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  const titel = useId();
  const dialoog = useRef<HTMLDialogElement | null>(null);
  const lang = typeof document !== 'undefined' && document.documentElement.lang === 'nl' ? 'nl' as const : 'uk' as const;
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  useEffect(() => {
    if (!kaart) return;
    let weg = false;
    void fetch(EIGEN_STATUS_PAD, { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.json()).then((s: EigenStatus & { authMethode?: string }) => {
      if (weg) return;
      setStatus(s);
      if (!s.aangemeld) { setStand('aanmelden'); return; }
      let later = false;
      try { later = localStorage.getItem(AANBOD(kaart.basisAscii)) === 'later'; } catch { /* geen opslag */ }
      setStand(!later && kanPasskey() && Number(s.directeSleutels || 0) === 0 && s.authMethode !== 'passkey-eigen-domein' ? 'aanbod' : 'klaar');
    }).catch(() => { if (!weg) setStand('klaar'); });
    return () => { weg = true; };
  }, [kaart?.basisAscii]);
  useEffect(() => {
    const el = dialoog.current;
    if (!el || (stand !== 'aanmelden' && stand !== 'aanbod')) return;
    if (!el.open) el.showModal();
    return () => { if (el.open) el.close(); };
  }, [stand]);
  if (!kaart || (stand !== 'aanmelden' && stand !== 'aanbod')) return null;

  const viaId = () => { setBezig(true); location.assign(eigenStartUrl(location.pathname, location.search)); };
  const metSleutel = async () => {
    setBezig(true); setFout('');
    try { await aanmeldenMetDomeinSleutel(); location.reload(); return; }
    catch (e) {
      const code = foutCode(e);
      setFout(code === 'NotAllowedError' || code === 'AbortError'
        ? t('Вхід ключем доступу скасовано.', 'Aanmelden met de passkey is geannuleerd.')
        : t('Цей ключ доступу не підійшов. Увійдіть через id.tarasevych.com.', 'Deze passkey werkte niet. Meld u aan via id.tarasevych.com.'));
    }
    setBezig(false);
  };
  const later = () => { try { localStorage.setItem(AANBOD(kaart.basisAscii), 'later'); } catch { /* geen opslag */ } setStand('klaar'); };
  const toevoegen = async () => {
    setBezig(true); setFout('');
    try { await domeinSleutelToevoegen(`${kaart.basisUnicode}`.slice(0, 60)); setStand('klaar'); return; }
    catch (e) {
      const code = foutCode(e);
      setFout(code === 'NotAllowedError' || code === 'AbortError'
        ? t('Додавання ключа доступу скасовано.', 'Het toevoegen van de passkey is geannuleerd.')
        : code === 'PASSKEY_LIMIET'
          ? t('Для цього домену вже є 10 ключів доступу.', 'Voor dit domein zijn er al 10 passkeys.')
          : t('Не вдалося додати ключ доступу. Спробуйте ще раз.', 'De passkey kon niet worden toegevoegd. Probeer het opnieuw.'));
    }
    setBezig(false);
  };

  return (
    <dialog ref={dialoog} className='codewoord-poort' data-eigen-domein-aanmelden={stand} aria-labelledby={titel}
      onCancel={(e) => { e.preventDefault(); if (stand === 'aanbod') later(); }}>
      {stand === 'aanmelden' ? (
        <form onSubmit={(e) => { e.preventDefault(); if (!bezig) viaId(); }}>
          <h2 id={titel}>{t('Вхід', 'Aanmelden')} · <span dir='ltr'>{kaart.basisUnicode}</span></h2>
          <p>{t('Увійдіть через id.tarasevych.com. Після підтвердження ви повернетеся на цю сторінку.', 'Meld u aan via id.tarasevych.com. Na de bevestiging keert u terug naar deze pagina.')}</p>
          {fout ? <p role='alert'>{fout}</p> : null}
          <div className='codewoord-poort-knoppen'>
            <button type='submit' disabled={bezig} autoFocus>{t('Увійти через id.tarasevych.com', 'Aanmelden via id.tarasevych.com')}</button>
            {Number(status?.directeSleutels || 0) > 0 && kanPasskey()
              ? <button type='button' disabled={bezig} onClick={() => void metSleutel()}>{t('Увійти ключем доступу цього домену', 'Aanmelden met een passkey van dit domein')}</button>
              : null}
          </div>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (!bezig) void toevoegen(); }}>
          <h2 id={titel}>{t('Прямий ключ доступу для цього домену', 'Directe passkey voor dit domein')}</h2>
          <p>{t('З ним вхід на', 'Daarmee werkt aanmelden op')} <strong dir='ltr'>{kaart.basisUnicode}</strong> {t('працюватиме без id.tarasevych.com.', 'zonder id.tarasevych.com.')}</p>
          {fout ? <p role='alert'>{fout}</p> : null}
          <div className='codewoord-poort-knoppen'>
            <button type='submit' disabled={bezig} autoFocus>{t('Додати ключ доступу', 'Passkey toevoegen')}</button>
            <button type='button' disabled={bezig} onClick={later}>{t('Не зараз', 'Niet nu')}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
