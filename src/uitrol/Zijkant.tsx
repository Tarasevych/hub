// Rechterkolom: «Стан системи» (live release, keten van goedkeuring, schijf), «Швидкі дії» en «Хто готує оновлення» (kort).
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Fingerprint, ScrollText, Settings2, Stethoscope, Upload, XCircle } from 'lucide-react';
import { api } from '../platform/client';
import { moetZijkantVersieHerladen } from '../platform/uitrol-achtergrond-beheer';
import { canonicalNavigationUrl } from '../canoniek-navigatie';
import AgentLogo from '../agenten/AgentLogo';
import Persoon from './Persoon';
import CommitTekst from './CommitTekst';
import ToegangBlok from './ToegangBlok';
import { useUitrolV2 } from './uitrol-vlag';
import UitgaveBeschrijving, { Deelnemers, mensWeergaveNaam } from './UitgaveBeschrijving';
import { datum, duur, mb, tr, type DiagnoseAntwoord, type Lang, type Overzicht, type Versie } from './types';

// UITROL-003: легкий монограм-аватар локально, щоб Zijkant не тягнув увесь модуль Voorbereiders у перший пакунок /updates.
const avatarHue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
function Avatar({ naam, id, klein = false }: { naam: string; id?: string; klein?: boolean }) {
  const h = avatarHue(id || naam);
  return <span className={`ut-avatar${klein ? ' is-klein' : ''}`} style={{ background: `linear-gradient(140deg,hsl(${h} 58% 30%),hsl(${(h + 50) % 360} 62% 26%))` }} aria-hidden='true'>{[...naam.trim()][0]?.toUpperCase() || '?'}</span>;
}

type Props = { actiefTab?: boolean; syncTick?: number; lang: Lang; context: Record<string, unknown>; data: Overzicht; kanPasskey: boolean; naarUpload: () => void; naarLog: () => void; naarDiagnose: () => void; naarInstellen: () => void; /** Naar «Налаштування» → «Хто готує оновлення» (scrollt naar de lijst). */ naarToegang?: () => void };

const Rij = ({ ok, children }: { ok: boolean | null; children: React.ReactNode }) => <li data-ok={ok === null ? 'n' : ok}>{ok === null ? <i aria-hidden='true' /> : ok ? <CheckCircle2 aria-hidden='true' /> : <XCircle aria-hidden='true' />}<span>{children}</span></li>;

export default function Zijkant({ actiefTab = true, syncTick, lang, context, data, kanPasskey, naarUpload, naarLog, naarDiagnose, naarInstellen, naarToegang }: Props) {
  const [versie, setVersie] = useState<Versie | null>(null);
  const v2 = useUitrolV2() === true;
  const [diag, setDiag] = useState<DiagnoseAntwoord | null>(null);
  // UITROL-003 / UITROL-005 (Б1): /api/version підвантажується за потребою і перечитується при зміні data.stand.versie після оновлення.
  const [versieGevraagd, setVersieGevraagd] = useState(false);
  const laatstGevraagdVoorVersie = useRef('');
  const versieCacheRef = useRef<Map<string, Versie>>(new Map());
  const versieInFlightRef = useRef<Promise<Versie | null> | null>(null);
  const diagInFlightRef = useRef(false);
  const laatsteDiagMsRef = useRef(0);
  const gecoordineerd = typeof syncTick === 'number';
  useEffect(() => {
    const standV = data.stand?.versie || '';
    const sleutel = standV || '__init__';
    if (versie?.versie && standV && versie.versie !== standV) setVersie(null);
    if (!moetZijkantVersieHerladen(versieGevraagd, standV, versie?.versie, laatstGevraagdVoorVersie.current)) return;
    const gecacht = versieCacheRef.current.get(sleutel);
    if (gecacht) {
      laatstGevraagdVoorVersie.current = sleutel;
      setVersie(gecacht);
      return;
    }
    laatstGevraagdVoorVersie.current = sleutel;
    if (versieInFlightRef.current) return;
    let actiefEffect = true;
    const req = api.get('/api/version').then((r) => {
      const v = r.data as Versie;
      if (v) versieCacheRef.current.set(v.versie || sleutel, v);
      if (actiefEffect) setVersie(v);
      return v;
    }).catch(() => {
      laatstGevraagdVoorVersie.current = '';
      return null;
    }).finally(() => {
      if (versieInFlightRef.current === req) versieInFlightRef.current = null;
    });
    versieInFlightRef.current = req;
    return () => { actiefEffect = false; };
  }, [versieGevraagd, data.stand?.versie, versie?.versie]);
  useEffect(() => {
    if (!actiefTab) return undefined;
    let weg = false;
    const haal = (forceer = false) => {
      if (document.visibilityState !== 'visible' || diagInFlightRef.current) return;
      if (!forceer && laatsteDiagMsRef.current > 0 && Date.now() - laatsteDiagMsRef.current < 45_000) return;
      diagInFlightRef.current = true;
      void api.post('/api/owner/uitrol/diagnose', context).then((r) => {
        laatsteDiagMsRef.current = Date.now();
        if (!weg) setDiag(r.data as DiagnoseAntwoord);
      }).catch(() => {
        if (!weg) setDiag((prev) => prev ?? ({ root: null } as unknown as DiagnoseAntwoord));
      }).finally(() => {
        diagInFlightRef.current = false;
      });
    };
    haal(laatsteDiagMsRef.current === 0);
    if (gecoordineerd) {
      return () => { weg = true; };
    }
    const bijZichtbaar = () => { if (document.visibilityState === 'visible') haal(false); };
    document.addEventListener('visibilitychange', bijZichtbaar);
    const t = window.setInterval(() => haal(true), 60_000);
    return () => { weg = true; document.removeEventListener('visibilitychange', bijZichtbaar); window.clearInterval(t); };
  }, [context, actiefTab, gecoordineerd, syncTick]);
  const root = diag?.root;
  const eenheid = (n: string) => root?.eenheden[n];
  const pathOk = eenheid('mijn-ruimte-goedkeuring.path')?.actief === 'active';
  const vers = root ? root.leeftijdSec < 180 : null;
  const vrij = root ? Math.min(...Object.values(root.schijf).map((s) => s.vrijMB)) : null;
  const actieveGrants = data.voorbereiders.filter((g) => g.status === 'actief');
  return <aside className='ut-zijkant' aria-label={tr(lang, 'Стан системи та швидкі дії', 'Systeemstatus en snelle acties')}>
    <section className='ut-kaart'>
      <h2>{tr(lang, 'Стан системи', 'Systeemstatus')}</h2>
      <dl className='ut-dl'>
        {(data.stand?.versie || versie?.versie) && <><dt>{tr(lang, 'Фіксація змін', 'Commit')}</dt><dd><CommitTekst lang={lang} commit={data.stand?.commit || versie?.commit} /></dd></>}
        {versie?.auteur && <><dt>{tr(lang, 'Автор', 'Auteur')}</dt><dd>{mensWeergaveNaam(versie.auteur, data.ik)}{versie.agent ? ` · ${versie.agent}` : ''}</dd></>}
        {(data.stand?.tijd || data.rootStatus?.tijd) && <><dt>{tr(lang, 'Останнє встановлення', 'Laatste installatie')}</dt><dd>{datum(lang, data.stand?.tijd || data.rootStatus?.tijd)}</dd></>}
      </dl>
      {data.stand && data.stand.afwijkingen.length > 0 && <button type='button' className='ut-stand-afw' onClick={naarDiagnose}>
        <XCircle aria-hidden='true' />{tr(lang, `Джерела статусу розходяться (${data.stand.afwijkingen.length}) — відкрити «Діагностика»`, `Statusbronnen lopen uiteen (${data.stand.afwijkingen.length}) — open «Діагностика»`)}</button>}
      {(versie?.samenvatting || versie?.manifest || data.stand?.versie) && <details onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) setVersieGevraagd(true); }}><summary data-slim-doel='zijkant-release-info'>{tr(lang, 'Про цей випуск', 'Over deze release')}</summary>{versie ? (<><UitgaveBeschrijving lang={lang} manifest={versie.manifest} samenvatting={versie.samenvatting} kort />{versie.manifest && <Deelnemers lang={lang} m={versie.manifest} account={data.ik} accounts={data.kandidaten.accounts} />}</>) : <p className='ut-hint'>{tr(lang, 'Завантажуємо опис випуску…', 'Releasebeschrijving laden…')}</p>}</details>}
      <ul className='ut-checks'>
        <Rij ok={data.schakelaar}>{data.schakelaar ? tr(lang, 'Схвалення ключем доступу увімкнено', 'Goedkeuren met passkey staat aan') : tr(lang, 'Схвалення ключем доступу вимкнено на сервері', 'Goedkeuren met passkey staat uit')}</Rij>
        <Rij ok={data.passkeys.length > 0}>{tr(lang, `Ключів доступу для схвалення: ${data.passkeys.length}`, `Passkeys die goedkeuren: ${data.passkeys.length}`)}{data.wachtend.length ? tr(lang, ` (+${data.wachtend.length} чекає)`, ` (+${data.wachtend.length} wacht)`) : ''}</Rij>
        {!kanPasskey && <Rij ok={false}>{tr(lang, 'Цей браузер без ключа доступу', 'Deze browser zonder passkey')}</Rij>}
        {diag === null ? (
          <Rij ok={null}>{tr(lang, 'Перевіряємо діагностику root…', 'Root-diagnose controleren…')}</Rij>
        ) : (
          <>
            <Rij ok={root ? pathOk : null}>{root ? (pathOk ? tr(lang, 'Спостерігач inbox активний', 'Inbox-bewaker actief') : tr(lang, 'Спостерігач inbox НЕ активний', 'Inbox-bewaker NIET actief')) : tr(lang, 'Діагностика root: ще немає даних', 'Root-diagnose: nog geen gegevens')}</Rij>
            <Rij ok={vers}>{root ? tr(lang, `Дані root свіжі: ${duur(root.leeftijdSec * 1000, lang)} тому`, `Root-gegevens vers: ${duur(root.leeftijdSec * 1000, lang)} geleden`) : tr(lang, 'Встановіть цей випуск через SSH один раз', 'Installeer deze release één keer via SSH')}</Rij>
          </>
        )}
        {vrij !== null && <Rij ok={vrij >= 800}>{tr(lang, `Вільно на диску: ${mb(vrij * 1048576)}`, `Vrij op schijf: ${mb(vrij * 1048576)}`)}</Rij>}
        {root && root.problemen.length > 0 && <Rij ok={false}>{tr(lang, `Проблем у ланцюзі: ${root.problemen.length}`, `Problemen in de keten: ${root.problemen.length}`)}</Rij>}
      </ul>
    </section>

    <section className='ut-kaart'>
      <h2>{tr(lang, 'Швидкі дії', 'Snelle acties')}</h2>
      <div className='ut-snel'>
        <button type='button' className='ut-knop ut-knop-primair' onClick={naarUpload}><Upload aria-hidden='true' />{tr(lang, 'Завантажити архів', 'Archief uploaden')}</button>
        <button type='button' className='ut-knop' onClick={naarLog}><ScrollText aria-hidden='true' />{tr(lang, 'Журнал', 'Logboek')}</button>
        <button type='button' className='ut-knop' onClick={naarDiagnose}><Stethoscope aria-hidden='true' />{tr(lang, 'Діагностика', 'Diagnose')}</button>
        <button type='button' className='ut-knop' onClick={naarInstellen}><Settings2 aria-hidden='true' />{tr(lang, 'Налаштування', 'Instellingen')}</button>
        <a className='ut-knop' href={canonicalNavigationUrl('identity', 'methods', lang)}><Fingerprint aria-hidden='true' />{tr(lang, 'Мої ключі доступу', 'Mijn passkeys')}<ExternalLink aria-hidden='true' /></a>
      </div>
    </section>

    {v2 ? <ToegangBlok lang={lang} data={data} naarInstellen={naarToegang || naarInstellen} /> : <section className='ut-kaart'>
      <h2>{tr(lang, 'Хто готує оновлення', 'Wie bereidt updates voor')}</h2>
      {actieveGrants.length === 0 ? <p className='ut-hint'>{tr(lang, 'Ніхто окремо. Власний архів можна завантажити завжди.', 'Niemand apart. Uw eigen archief kunt u altijd uploaden.')}</p>
        : <ul className='ut-lijst ut-lijst-klein ut-zij-agents'>{actieveGrants.map((g) => <li key={g.id}>{g.soort === 'account' && g.eigenaar ? <Persoon naam={g.eigenaar.naam || g.label} id={g.onderwerp} foto={g.eigenaar.foto} klein /> : g.soort !== 'account' ? <AgentLogo agent={g.soort === 'agent' ? g.onderwerp : g.label} naam={g.label} size={30} /> : <Avatar naam={g.label} id={g.onderwerp} klein />}<span><b>{g.soort === 'account' && g.eigenaar?.naam ? g.eigenaar.naam : g.label}</b><small>{g.onbepaald ? tr(lang, 'до відкликання', 'tot intrekking') : <>{tr(lang, 'до ', 'tot ')}{datum(lang, g.verlooptOp)}</>}</small></span></li>)}</ul>}
      <button type='button' className='ut-knop' onClick={naarToegang || naarInstellen}>{tr(lang, 'Керувати доступом', 'Toegang beheren')}</button>
    </section>}
  </aside>;
}
