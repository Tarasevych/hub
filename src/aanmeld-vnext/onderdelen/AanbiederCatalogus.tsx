// UI-015 — de EERLIJKE catalogus van toekomstige aanbieders (dossier §2.2 + gebruikerseis §4): Apple, Telegram, Discord,
// WhatsApp, Microsoft en SMS staan hier met hun echte stand uit de levende statusroute. Een koppelknop bestaat ALLEEN
// wanneer de server «klaarVoorKoppeling: true» zegt (alle sleutels aanwezig én de zelftest geslaagd) — tot die tijd toont
// de kaart de sleutelchecklist (alleen NAMEN, nooit geheimen) en de eerlijke uitleg of omweg. Merktekens uit het ene merkregister (src/merk), monogram alleen als het register het merk niet kent.
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../platform/client';
import { pauzeBericht, useTelegramPauze } from '../../telegram-aanmelden/api';
import { AANBIEDER_STAND_LABEL, AANMELD_AANBIEDERS, aanmeldTekst, type AanbiederKoppelingRij } from '../../../shared/aanmeld-vnext-model';
import type { Lang } from '../../toegangslaag-teksten';
import MethodeMerk from '../../merk/MethodeMerk'; // REESTR-LOGO-001: het merk uit het ene register, monogram alleen als terugval
import AanbiederSleutelFormulier from './AanbiederSleutelFormulier';

const tr = (lang: Lang, uk: string, nl: string) => (lang === 'nl' ? nl : uk);

type Levend = {
  id: string;
  stand: string;
  sleutels: Array<{ naam: string; aanwezig: boolean }>;
  vormFouten?: string[];
  zelftest: 'ok' | 'niet-uitgevoerd' | 'fout';
  zelftestCode?: string;
  zelftestDetails?: string[];
  klaarVoorKoppeling: boolean;
  gekoppeld?: { label: string; op: string } | null;
  sleutelsCompleet?: boolean;
  koppelingen?: AanbiederKoppelingRij[];
  bron?: string | null;
  clientId?: string;
  tenant?: string;
  heeftSecret?: boolean;
  voorGebruikers?: boolean;
  uitgeschakeldDoorBeheer?: boolean;
};

const adminSsoAdres = (lang: Lang): string => {
  try {
    if (typeof window !== 'undefined' && window.__TSV_CANONICAL_SERVICE__) {
      const url = new URL(window.__TSV_CANONICAL_SERVICE__.canonicalUrl('admin', 'sso', lang, { explicitTab: true }));
      if (lang === 'nl') url.searchParams.set('lang', 'nl');
      return url.toString();
    }
  } catch { /* terugval naar standaardadres */ }
  return lang === 'nl' ? 'https://admin.tarasevych.com/sso?lang=nl' : 'https://admin.tarasevych.com/sso';
};

/** `zonder` — aanbieders die elders op dezelfde pagina al met hun LEVENDE stand staan (oude paneel: Telegram), zodat er geen tweede, tegenstrijdige stand komt. */
/** `beheer` / `adminWeergave` — KOPPEL-001: op admin/sso (adminWeergave=true) beheert de eigenaar sleutels en zelftest; op id.* (adminWeergave=false) blijft alleen 1-klik koppelen zichtbaar. */
export default function AanbiederCatalogus({
  lang,
  context: invoerContext,
  zonder = [],
  beheer = true,
  adminWeergave,
}: {
  lang: Lang;
  context: Record<string, unknown>;
  zonder?: readonly string[];
  beheer?: boolean;
  adminWeergave?: boolean;
}) {
  const context = useMemo(
    () => (adminWeergave === false ? { ...invoerContext, weergave: 'klant' } : invoerContext),
    [adminWeergave, invoerContext],
  );
  const [levend, setLevend] = useState<Levend[] | null>(null);
  const [serverAdmin, setServerAdmin] = useState<boolean | null>(null);
  const [serverKanBeheer, setServerKanBeheer] = useState<boolean | null>(null);
  const [fout, setFout] = useState(false);
  const [melding, setMelding] = useState('');
  const [pauzeId, setPauzeId] = useState('');
  const [zelftestBezigId, setZelftestBezigId] = useState('');
  const pauze = useTelegramPauze();
  const laad = useCallback(async () => {
    try {
      const r = await api.post('/api/owner/aanmeld/vnext/aanbieders', context);
      const d = r.data as { aanbieders?: Levend[]; admin?: boolean; kanBeheer?: boolean };
      const lijst = d?.aanbieders;
      setLevend(Array.isArray(lijst) ? lijst : []);
      setServerAdmin(typeof d?.admin === 'boolean' ? d.admin : null);
      setServerKanBeheer(typeof d?.kanBeheer === 'boolean' ? d.kanBeheer : null);
      setFout(false);
    } catch {
      setLevend(null);
      setFout(true);
    }
  }, [context]);
  useEffect(() => { void laad(); }, [laad]);
  useEffect(() => { if (!pauze.actief && !pauze.zojuistVrij) setPauzeId(''); }, [pauze.actief, pauze.zojuistVrij]);

  const toonBeheerStatus = adminWeergave === false
    ? false
    : adminWeergave === true
      ? true
      : (serverAdmin === false ? false : beheer);
  const magSchrijven = adminWeergave === false
    ? false
    : adminWeergave === true
      ? Boolean(serverKanBeheer)
      : (serverAdmin === null ? beheer : serverAdmin);

  // De koppelknop doet het ECHTE werk: voor Telegram schuiven we naar de volledige sectie [data-telegram-sectie] onderaan
  // de pagina; andere aanbieders krijgen hun authorize-adres van de server.
  const koppel = useCallback(async (id: string) => {
    if (pauze.actief) return;
    setMelding('');
    if (id === 'telegram') {
      const sectie = document.querySelector<HTMLElement>('[data-telegram-sectie]');
      if (sectie) {
        sectie.scrollIntoView({ behavior: 'smooth', block: 'start' });
        sectie.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
        return;
      }
    }
    try {
      const r = await api.post('/api/owner/aanmeld/vnext/start', { ...context, id });
      const url = (r.data as { url?: string })?.url;
      if (url) { pauze.wis(); window.location.assign(url); return; }
      setMelding(id === 'telegram'
        ? tr(lang, 'Скористайтеся розділом «Telegram» нижче на цій сторінці.', 'Gebruik de sectie «Telegram» hieronder op deze pagina.')
        : tr(lang, 'Цей спосіб підключається на окремій сторінці — інтеграцію заплановано наступним кроком.', 'Deze methode koppelt op een eigen pagina — de inbedding is de geplande volgende stap.'));
    } catch (caught) {
      const p = pauze.vangPauze(caught);
      if (p.isPauze) { setPauzeId(id); return; }
      setMelding(tr(lang, 'Не вдалося почати підключення. Спробуйте ще раз.', 'Het koppelen kon niet starten. Probeer het opnieuw.'));
    }
  }, [context, lang, pauze]);

  const voerZelftestUit = useCallback(async (id: string) => {
    if (zelftestBezigId) return;
    setZelftestBezigId(id);
    setMelding('');
    try {
      const r = await api.post('/api/owner/aanmeld/vnext/zelftest', { ...context, id });
      const uit = r.data as { zelftest?: string; details?: string[] } | undefined;
      setMelding(
        uit?.zelftest === 'ok'
          ? tr(lang, `Самоперевірку контуру ${id} успішно пройдено.`, `Zelftest van contour ${id} geslaagd.`)
          : tr(lang, `Самоперевірка контуру ${id} виявила зауваження: ${(uit?.details || []).join('; ')}`, `Zelftest van contour ${id} meldde: ${(uit?.details || []).join('; ')}`),
      );
      await laad();
    } catch {
      setMelding(tr(lang, 'Не вдалося виконати самоперевірку (потрібні права власника або адміністратора).', 'Zelftest kon niet worden uitgevoerd (rechten van eigenaar of beheerder vereist).'));
    } finally {
      setZelftestBezigId('');
    }
  }, [context, laad, lang, zelftestBezigId]);

  const pauzeTekst = pauze.actief || pauze.zojuistVrij ? pauzeBericht(Math.max(1, pauze.resterend), lang, 'koppelen') : null;
  const zichtbareMelding = pauze.actief && pauzeTekst
    ? pauzeTekst.melding
    : pauze.zojuistVrij && pauzeTekst
      ? pauzeTekst.vrij
      : melding;

  return (
    <section className='amv-sectie' data-amv-catalogus='' aria-labelledby='amv-catalogus-kop'>
      <header className='amv-sectie-kop'>
        <h3 id='amv-catalogus-kop'>
          {adminWeergave
            ? tr(lang, 'Зовнішні постачальники входу', 'Externe aanmeldproviders')
            : tr(lang, 'Інші способи — чесно', 'Andere methoden — eerlijk')}
        </h3>
        <p className='amv-hint'>
          {adminWeergave
            ? tr(
                lang,
                'Налаштування ключів OAuth, перевірка з’єднання з постачальниками та ввімкнення способів входу для користувачів. Власник може тестувати вимкнені методи на id.tarasevych.com.',
                'OAuth-sleutels instellen, verbinding met providers controleren en aanmeldmethoden voor gebruikers in- of uitschakelen. De eigenaar kan uitgeschakelde methoden testen op id.tarasevych.com.',
              )
            : tr(
                lang,
                'Що в коді вже є і чого бракує. Жоден спосіб не з’явиться серед доступних, доки сервер не підтвердить ключі та самотест.',
                'Wat al in de code staat en wat ontbreekt. Geen methode wordt beschikbaar vóór de server de sleutels en de zelftest bevestigt.',
              )}
        </p>
      </header>
      {!toonBeheerStatus && serverKanBeheer ? (
        <p className='amv-melding is-info' data-amv-beheer-verwijzing=''>
          <span>
            {tr(
              lang,
              'Ключі постачальників (Microsoft Entra, GitHub, Discord, Apple) та перемикачі доступності для користувачів налаштовуються в Консолі адміністрування. Тут ви можете перевірити прив’язку одним натисканням як користувач.',
              'Providersleutels (Microsoft Entra, GitHub, Discord, Apple) en schakelaars voor gebruikers beheert u in de Beheerconsole. Hier kunt u de directe koppeling testen als gebruiker.',
            )}
          </span>
          <a className='amv-knop is-klein' href={adminSsoAdres(lang)}>
            <ExternalLink size={14} aria-hidden='true' />
            <span>{tr(lang, 'Керувати в admin/sso', 'Beheren in admin/sso')}</span>
          </a>
        </p>
      ) : null}
      {zichtbareMelding ? <p className='amv-melding is-info' role='status' aria-live='polite' data-amv-koppel-melding=''>{zichtbareMelding}</p> : null}
      {fout ? (
        <p className='amv-melding is-fout' role='alert'>
          {tr(lang, 'Стан не вдалося перевірити.', 'De status kon niet worden gecontroleerd.')}
          <button type='button' className='amv-knop is-klein' data-amv-catalogus-opnieuw='' onClick={() => void laad()}><RefreshCw aria-hidden='true' />{tr(lang, 'Повторити', 'Opnieuw')}</button>
        </p>
      ) : null}
      <div className='amv-tegels' role='list'>
        {AANMELD_AANBIEDERS.filter((a) => !zonder.includes(a.id)).map((a) => {
          const live = levend?.find((l) => l.id === a.id) || null;
          const klaar = Boolean(live?.klaarVoorKoppeling);
          const isGekoppeld = Boolean(live?.gekoppeld) || (Array.isArray(live?.koppelingen) && live.koppelingen.length > 0);
          const sleutelsAanwezig =
            Boolean(live?.sleutelsCompleet) ||
            Boolean(
              a.vereist?.length &&
                Array.isArray(live?.sleutels) &&
                live.sleutels.length >= a.vereist.length &&
                live.sleutels.every((s) => s.aanwezig),
            );
          const standTekst = isGekoppeld
            ? tr(lang, 'Прив’язано', 'Gekoppeld')
            : klaar
              ? tr(lang, 'Готово до підключення', 'Klaar om te koppelen')
              : live?.uitgeschakeldDoorBeheer && sleutelsAanwezig
                ? tr(lang, 'Тимчасово вимкнено', 'Tijdelijk uitgeschakeld')
                : sleutelsAanwezig && a.stand === 'sleutels-nodig'
                  ? tr(lang, 'Потрібна самоперевірка', 'Zelftest vereist')
                  : aanmeldTekst(AANBIEDER_STAND_LABEL[a.stand], lang);
          const standKlas = isGekoppeld ? ' is-active' : klaar ? ' is-ready' : '';
          const opPauze = pauze.actief && (!pauzeId || pauzeId === a.id);
          return (
            <article key={a.id} className={`amv-tegel is-${a.stand}`} role='listitem' data-amv-aanbieder={a.id}>
              <span className='amv-tegel-kop'>
                <MethodeMerk merk={a.id} naam={a.naam} maat={28} terugval={<span className='amv-brand is-neutraal' aria-hidden='true'>{a.monogram}</span>} />
                <strong>{a.naam}</strong>
                <span className={`amv-staat is-catalogus${standKlas}`} data-amv-catalogus-staat={isGekoppeld ? 'gekoppeld' : klaar ? 'klaar' : a.stand}>{standTekst}</span>
              </span>
              <small>{aanmeldTekst(a.uitleg, lang)}</small>
              {a.omweg ? <small className='amv-hint'>{aanmeldTekst(a.omweg, lang)}</small> : null}
              {toonBeheerStatus && a.vereist?.length ? (
                <ul className='amv-sleutels' aria-label={tr(lang, 'Потрібні ключі власника', 'Vereiste sleutels van de eigenaar')}>
                  {a.vereist.map((naam) => {
                    const aanwezig = Boolean(Array.isArray(live?.sleutels) && live.sleutels.find((s) => s.naam === naam)?.aanwezig);
                    return <li key={naam} data-amv-sleutel={naam} data-amv-aanwezig={aanwezig ? 'ja' : 'nee'}><i aria-hidden='true'>{aanwezig ? '✓' : '✗'}</i><code>{naam}</code></li>;
                  })}
                </ul>
              ) : null}
              {!toonBeheerStatus && live && a.vereist?.length && !klaar ? (
                live.uitgeschakeldDoorBeheer ? (
                  <small className='amv-hint' data-amv-uitgeschakeld={a.id}>
                    {tr(lang, 'Тимчасово вимкнено адміністратором — прив’язка поки недоступна.', 'Tijdelijk uitgeschakeld door de beheerder — koppelen is nog niet beschikbaar.')}
                  </small>
                ) : (
                  <small className='amv-hint' data-amv-niet-ingesteld={a.id}>
                    {tr(lang, 'Ще не налаштовано власником сайту — прив’язати поки не можна.', 'Nog niet ingesteld door de site-eigenaar — koppelen kan nog niet.')}
                  </small>
                )
              ) : null}
              {toonBeheerStatus && live?.uitgeschakeldDoorBeheer ? (
                <small className='amv-hint' data-amv-uitgeschakeld={a.id}>
                  {tr(lang, 'Вимкнено для користувачів (власник усе одно може тестувати).', 'Uitgeschakeld voor gebruikers (eigenaar kan wel blijven testen).')}
                </small>
              ) : null}
              {toonBeheerStatus && Array.isArray(live?.vormFouten) && live.vormFouten.length > 0 ? (
                <small className='amv-hint' role='status' data-amv-vormfouten={a.id}>
                  {tr(lang, 'Попередження формату:', 'Formaatmelding:')} {live.vormFouten.join('; ')}
                </small>
              ) : null}
              {toonBeheerStatus && live && a.vereist?.length ? <small className='amv-hint'>{tr(lang, 'Самоперевірка:', 'Zelftest:')} {live.zelftest === 'ok' ? tr(lang, 'пройдено', 'geslaagd') : live.zelftest === 'fout' ? tr(lang, 'не пройдено', 'mislukt') : tr(lang, 'ще не виконувався', 'nog niet uitgevoerd')}</small> : null}
              {toonBeheerStatus && live?.zelftest === 'fout' && Array.isArray(live.zelftestDetails) && live.zelftestDetails.length > 0 ? (
                <small className='amv-hint' role='status' data-amv-zelftest-details={a.id}>
                  {live.zelftestDetails.join(' · ')}
                </small>
              ) : null}
              {toonBeheerStatus && a.stand === 'sleutels-nodig' ? (
                <button type='button' className='amv-knop is-klein' data-amv-zelftestknop={a.id} disabled={zelftestBezigId === a.id} onClick={() => void voerZelftestUit(a.id)}>
                  <RefreshCw aria-hidden='true' />
                  {tr(lang, 'Перевірити контур', 'Contour testen')}
                </button>
              ) : null}
              {klaar ? <button type='button' className='amv-knop is-hoofd is-klein' data-amv-koppelknop={a.id} disabled={pauze.actief} onClick={() => void koppel(a.id)}>{opPauze && pauzeTekst ? pauzeTekst.knop : tr(lang, 'Підключити', 'Koppelen')}</button> : null}
              {live?.gekoppeld ? <small className='amv-hint' data-amv-gekoppeld={a.id}>{tr(lang, 'Прив’язано:', 'Gekoppeld:')} <code>{live.gekoppeld.label}</code></small> : null}
              <AanbiederSleutelFormulier
                id={a.id}
                lang={lang}
                context={context}
                beheer={magSchrijven}
                klaar={klaar}
                bron={live?.bron}
                clientId={live?.clientId}
                tenant={live?.tenant}
                heeftSecret={live?.heeftSecret}
                voorGebruikers={live?.voorGebruikers}
                uitgeschakeldDoorBeheer={live?.uitgeschakeldDoorBeheer}
                zelftestCode={live?.zelftestCode}
                kanBeheer={Boolean(serverKanBeheer)}
                koppelingen={live?.koppelingen}
                pauzeActief={pauze.actief}
                onHerladen={laad}
                onStartUrl={(url) => { pauze.wis(); window.location.assign(url); }}
              />
            </article>
          );
        })}
      </div>
    </section>
  );
}
