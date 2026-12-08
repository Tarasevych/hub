// DOMEIN-001, Віха 3, частина 3.4 — підтвердження входу на власному домені на id.tarasevych.com/toegang?domein_overdracht=….
// DOMEIN-001, mijlpaal 3, deel 3.4 — bevestiging van de aanmelding op een eigen domein op id.tarasevych.com.
//
// Власний домен (backend/eigen-domein-aanmelden.ts, крок start) перенаправляє сюди з domein_overdracht, state і challenge.
// Людина бачить, на який домен входить, і підтверджує; лише тоді сервер видає одноразовий квиток на 60 с, а браузер переходить
// на адресу wissel того самого домену. Без підтвердження нічого не відбувається. Квиток діє лише у браузері, який почав вхід (PKCE).
// Het eigen domein stuurt hierheen; pas na bevestiging geeft de server een eenmalig kaartje (60 s) en gaat de browser naar wissel.
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../platform/client';
import { ecosystemTabContext } from '../tab-context';
import { KAARTJE_PAD, leesOverdracht, veiligeWisselUrl, vergeetOverdracht as vergeet, type Overdracht } from './eigen-domein-overdracht';
import '../geheim/codewoord-poort.css';

export default function EigenDomeinOverdracht() {
  const [o, setO] = useState<Overdracht | null>(() => leesOverdracht());
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  const titel = useId();
  const dialoog = useRef<HTMLDialogElement | null>(null);
  const lang = typeof document !== 'undefined' && document.documentElement.lang === 'nl' ? 'nl' as const : 'uk' as const;
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  useEffect(() => {
    const el = dialoog.current;
    if (!o || !el) return;
    if (!el.open) el.showModal();
    return () => { if (el.open) el.close(); };
  }, [o]);
  if (!o) return null;
  const sluit = () => { vergeet(); setO(null); };
  const bevestig = async () => {
    setBezig(true); setFout('');
    try {
      const r = await api.post(KAARTJE_PAD, { service: 'identity', tabContext: ecosystemTabContext(), sourceOrigin: location.origin, host: o.host, state: o.state, challenge: o.challenge });
      const naar = veiligeWisselUrl((r.data as { url?: unknown })?.url, o.host);
      if (!naar) throw Object.assign(new Error('URL'), { status: 0 });
      vergeet();
      location.assign(naar);
      return;
    } catch (e) {
      const status = Number((e as { status?: number }).status || 0);
      setFout(status === 401 || status === 410
        ? t('Спершу увійдіть на id.tarasevych.com, потім натисніть «Увійти» ще раз.', 'Meld u eerst aan op id.tarasevych.com en klik daarna opnieuw op «Aanmelden».')
        : status === 403
          ? t('Цей домен не прив’язано до вашого облікового запису або його ще не підтверджено.', 'Dit domein is niet aan uw account gekoppeld of nog niet bevestigd.')
          : status === 404
            ? t('Вхід на власних доменах ще не ввімкнено.', 'Aanmelden op eigen domeinen is nog niet ingeschakeld.')
            : status === 429
              ? t('Забагато спроб. Зачекайте хвилину.', 'Te veel pogingen. Wacht een minuut.')
              : t('Не вдалося підготувати вхід. Спробуйте ще раз.', 'De aanmelding kon niet worden voorbereid. Probeer het opnieuw.'));
    }
    setBezig(false);
  };
  return (
    <dialog ref={dialoog} className='codewoord-poort' data-eigen-domein-overdracht aria-labelledby={titel} onCancel={(e) => { e.preventDefault(); sluit(); }}>
      <form onSubmit={(e) => { e.preventDefault(); if (!bezig) void bevestig(); }}>
        <h2 id={titel}>{t('Вхід на власному домені', 'Aanmelden op eigen domein')}</h2>
        <p>{t('Ви входите на сайт', 'U meldt zich aan op')} <strong dir='ltr'>{o.unicode}</strong>{o.unicode !== o.host ? <> (<code dir='ltr'>{o.host}</code>)</> : null}.</p>
        <p>{t('Підтверджуйте лише тоді, коли самі щойно натиснули «Увійти» на цьому домені.', 'Bevestig alleen als u zelf net op «Aanmelden» op dit domein hebt geklikt.')}</p>
        {fout ? <p role='alert'>{fout}</p> : null}
        <div className='codewoord-poort-knoppen'>
          <button type='submit' disabled={bezig} autoFocus>{t('Увійти', 'Aanmelden')}</button>
          <button type='button' disabled={bezig} onClick={sluit}>{t('Скасувати', 'Annuleren')}</button>
        </div>
      </form>
    </dialog>
  );
}
