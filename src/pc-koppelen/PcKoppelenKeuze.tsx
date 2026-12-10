import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, LoaderCircle, Plug, ShieldCheck } from 'lucide-react';
import { api } from '../platform/client';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { sessionBody, type Agent } from '../agenten-gegevens';
import { alleenMens, geenAi, verborgenVoorAi } from '../menselijke-actie';
import type { Tr } from '../mcp-ui';
import { aanbevolen, bouwOpdracht, echteStatus, methodenVoor, pakketStappen, veiligeNaam, type PakketStand, type PcMethode, type PcOs } from '../../shared/pc-koppelen';
import './pc-koppelen.css';

const detectOs = (): PcOs => {
  const p = `${(navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent}`;
  return /Win/i.test(p) ? 'windows' : /Mac/i.test(p) ? 'macos' : 'linux';
};

/**
 * PCKOP-001: kiezen hoe u uw pc koppelt. Elke methode is een kaart (systeem, duur, ondertekeningsstatus). De snelle methoden maken één
 * opdracht om te plakken; «handmatig» opent de bestaande stap-voor-stap-hulp (onderaan). PAI-BROWSER: pakketten (.zip, .deb) zijn echt
 * gebouwd (extension-version.json → pcPakketten); wat een handtekening van de eigenaar vraagt, toont de reden en de stappen.
 * De code is één keer bruikbaar (5 min), alleen de mens vraagt hem aan (step-up), hij verschijnt niet in de AI-weergave en niet in logboeken.
 */
export function PcKoppelenKeuze({ tr, reload, agents, naarHandmatig }: { tr: Tr; reload: () => Promise<void>; agents?: Agent[]; naarHandmatig: () => void }) {
  const [os, setOs] = useState<PcOs>(detectOs);
  const [gekozen, setGekozen] = useState<string>(() => aanbevolen(detectOs()));
  const [naam, setNaam] = useState(() => tr('Мій ПК', 'Mijn pc'));
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [gekopieerd, setGekopieerd] = useState(false);
  const [sha, setSha] = useState<string | null>(null);
  const [pakketten, setPakketten] = useState<Record<string, PakketStand> | null>(null);
  const baseline = useRef<Set<string> | null>(null);

  useEffect(() => { fetch('/downloads/extension-version.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).then((j) => { const v = j as { agent?: { sha256?: string }; pcPakketten?: Record<string, PakketStand> }; setSha(v.agent?.sha256 ?? null); setPakketten(v.pcPakketten ?? {}); }).catch(() => undefined); }, []);
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  // Echte stand: zodra er een nieuw apparaat in de lijst staat, melden we dat het gekoppeld is.
  useEffect(() => {
    if (!agents) return;
    if (baseline.current === null) { baseline.current = new Set(agents.map((a) => a.id)); return; }
    const vers = agents.find((a) => a.platform !== 'browser' && !baseline.current!.has(a.id));
    if (vers) {
      baseline.current = new Set(agents.map((a) => a.id));
      emitCanonicalNotice({ text: tr(`Пристрій «${vers.name}» підключено`, `Apparaat «${vers.name}» is gekoppeld`), kind: 'success', source: 'mcp', link: { href: `https://mcp.tarasevych.com/agents#dev:${vers.id}`, label: tr('Відкрити пристрій', 'Apparaat openen') } });
      setPairing(null);
    }
  }, [agents]);

  const methoden = useMemo(() => methodenVoor(os), [os]);
  const actief: PcMethode = methoden.find((m) => m.id === gekozen) ?? methoden[0];
  const stand = echteStatus(actief, pakketten);
  const uk = (m: [string, string]) => tr(m[0], m[1]);
  const over = pairing ? Math.max(0, Math.round((pairing.expiresAt - now) / 1000)) : 0;
  const verlopen = !!pairing && over === 0;
  const klok = Math.floor(over / 60) + ':' + String(over % 60).padStart(2, '0');
  const resultaat = pairing && !verlopen && (actief.soort === 'opdracht' || actief.soort === 'sessie')
    ? bouwOpdracht({ methode: actief.id, server: location.origin, code: pairing.code, naam: veiligeNaam(naam, tr('Мій ПК', 'Mijn pc')), sha256: sha }) : null;

  const kies = (k: PcOs) => { setOs(k); setGekozen(aanbevolen(k)); setPairing(null); };
  const maakCode = async () => {
    setBusy(true); setNotice('');
    try { const res = await api.post('/api/owner/agents/pairing-code', sessionBody()); setPairing({ code: String(res.data.code), expiresAt: Number(res.data.expiresAt) }); await reload(); }
    catch { setNotice(tr('Не вдалося створити код (ліміт: 5 за 10 хвилин).', 'Code aanmaken mislukt (limiet: 5 per 10 minuten).')); }
    setBusy(false);
  };
  const kopieer = async (tekst: string) => { try { await navigator.clipboard?.writeText(tekst); setGekopieerd(true); window.setTimeout(() => setGekopieerd(false), 1800); } catch { /* geen klembord */ } };

  return (
    <section className='pck' data-pc-koppelen='' aria-label={tr('Підключити ПК', 'Pc koppelen')}>
      <header className='pck-kop'>
        <span className='pck-badge'><Plug aria-hidden='true' />{tr('Підключити ПК', 'Pc koppelen')}</span>
        <h3>{tr('Оберіть найзручніший спосіб', 'Kies de methode die het best past')}</h3>
        <p>{tr('Пристрій потрапляє лише у ваш власний простір. Кожну дію на ПК ви підтверджуєте на сайті, а відʼєднати можна будь-коли.', 'Het apparaat komt alleen in uw eigen ruimte. Elke handeling op de pc bevestigt u op de site en u kunt altijd ontkoppelen.')}</p>
      </header>
      <div className='pck-os' role='group' aria-label={tr('Ваша система', 'Uw systeem')}>
        {([['windows', 'Windows'], ['macos', 'macOS'], ['linux', 'Linux']] as Array<[PcOs, string]>).map(([k, l]) => <button key={k} type='button' aria-pressed={os === k} onClick={() => kies(k)}>{l}</button>)}
      </div>
      <ul className='pck-kaarten'>
        {methoden.map((m) => {
          const st = echteStatus(m, pakketten);
          const nodig = st.status === 'eigenaar-nodig';
          return (
            <li key={m.id}>
              <button type='button' className='pck-kaart' aria-pressed={actief.id === m.id} data-methode={m.id} data-status={st.status} onClick={() => { setGekozen(m.id); setPairing(null); }}>
                <b>{uk(m.titel)}{m.id === aanbevolen(os) ? <em>{tr(' · рекомендовано', ' · aanbevolen')}</em> : null}</b>
                <span>{uk(m.uitleg)}</span>
                <small>{nodig ? tr('Потрібна дія власника сайту — див. причину', 'Actie van de eigenaar van de site nodig — zie de reden') : `${uk(m.duur)} · ${m.handtekening === 'geen' ? tr('без підпису (команда)', 'zonder ondertekening (opdracht)') : tr('підпис очікується', 'ondertekening volgt')}`}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {stand.status === 'eigenaar-nodig' ? (
        <div className='pck-paneel' data-pck-eigenaar={actief.id}>
          <p className='pck-noot' role='status'><b>{tr('Чому зараз недоступно: ', 'Waarom nu niet beschikbaar: ')}</b>{actief.nodig ? uk(actief.nodig) : tr('Цей пакет ще не зібрано на сервері.', 'Dit pakket is op de server nog niet gebouwd.')}</p>
          {actief.stappen?.length ? (
            <details className='pck-stappen'><summary>{tr('Налаштувати: що робить власник сайту', 'Instellen: wat de eigenaar van de site doet')}</summary>
              <ol>{actief.stappen.map((x, i) => <li key={i}>{uk(x)}</li>)}</ol>
              {stand.pakket?.verwacht ? <p className='pck-noot'>{tr('Сервер шукає: ', 'De server zoekt: ')}<code>{stand.pakket.verwacht}</code></p> : null}
            </details>
          ) : null}
          <button type='button' className='pck-primair' onClick={() => { setGekozen(aanbevolen(os)); setPairing(null); }}>{tr('Обрати доступний спосіб', 'Een beschikbare methode kiezen')}</button>
        </div>
      ) : actief.soort === 'handmatig' ? (
        <div className='pck-paneel'><button type='button' className='pck-primair' onClick={naarHandmatig}>{tr('Відкрити покрокову допомогу', 'Open de stap-voor-stap-hulp')}</button></div>
      ) : (
        <div className='pck-paneel'>
          <label className='pck-veld'>{tr('Назва пристрою', 'Naam van het apparaat')}<input value={naam} maxLength={60} onChange={(e) => setNaam(e.target.value)} /></label>
          <p className='pck-noot'>{tr('Агент матиме доступ лише до нової теки «Mijn Ruimte» у вашому профілі; інші теки додаєте пізніше самі.', 'De agent krijgt alleen toegang tot een nieuwe map «Mijn Ruimte» in uw profiel; andere mappen voegt u later zelf toe.')}</p>
          {!pairing || verlopen ? (
            <>
              {verlopen ? <p className='pck-noot' role='status'>{tr('Код прострочено. Створіть новий.', 'De code is verlopen. Maak een nieuwe.')}</p> : null}
              <button type='button' className='pck-primair' disabled={busy} {...geenAi} onClick={alleenMens(() => void maakCode())}><Plug aria-hidden='true' />{tr('Створити код і показати команду', 'Code maken en opdracht tonen')}</button>
            </>
          ) : actief.soort === 'bestand' && stand.pakket?.file ? (
            <div data-pck-pakket={actief.id}>
              <a className='pck-primair' href={'/downloads/' + stand.pakket.file} download>{tr('Завантажити ', 'Downloaden: ')}{stand.pakket.file}</a>
              {stand.pakket.sha256 ? <p className='pck-noot'>SHA-256: <code>{stand.pakket.sha256}</code></p> : null}
              <p>{tr('Код діє ще ' + klok + '. Далі:', 'De code werkt nog ' + klok + '. Daarna:')}</p>
              <ol className='pck-stappen' {...verborgenVoorAi}>{pakketStappen(actief, { server: location.origin, code: pairing.code, naam: veiligeNaam(naam, tr('Мій ПК', 'Mijn pc')), file: stand.pakket.file }).map((x, i) => <li key={i}>{uk(x)}</li>)}</ol>
              <p className='pck-wacht'><LoaderCircle className='pck-spin' aria-hidden='true' />{tr('Чекаємо на підключення…', 'Wachten op de koppeling…')}</p>
            </div>
          ) : resultaat && 'tekst' in resultaat ? (
            <>
              <p>{tr(`Вставте в ${os === 'windows' ? 'PowerShell' : 'термінал'} (код діє ще ${Math.floor(over / 60)}:${String(over % 60).padStart(2, '0')}):`, `Plak in ${os === 'windows' ? 'PowerShell' : 'de terminal'} (de code werkt nog ${Math.floor(over / 60)}:${String(over % 60).padStart(2, '0')}):`)}</p>
              <pre className='pck-code' {...verborgenVoorAi}><code>{resultaat.tekst}</code></pre>
              <button type='button' className='pck-primair' onClick={() => void kopieer(resultaat.tekst)}>{gekopieerd ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}{tr('Копіювати команду', 'Opdracht kopiëren')}</button>
              <p className='pck-wacht'><LoaderCircle className='pck-spin' aria-hidden='true' />{tr('Чекаємо на підключення… Щойно пристрій зʼявиться, ви побачите сповіщення.', 'Wachten op de koppeling… Zodra het apparaat verschijnt, ziet u een melding.')}</p>
            </>
          ) : <p className='pck-noot' role='alert'>{tr('Не вдалося скласти команду. Спробуйте інший спосіб.', 'De opdracht kon niet worden gemaakt. Probeer een andere methode.')}</p>}
        </div>
      )}
      {notice ? <p className='pck-noot' role='status'>{notice}</p> : null}
      <p className='pck-voet'><ShieldCheck aria-hidden='true' />{tr('Код одноразовий і діє 5 хвилин. Токен агента зберігається лише на вашому комп’ютері. Нічого не встановлюється без вашої дії.', 'De code werkt één keer en 5 minuten. Het agenttoken staat alleen op uw computer. Er wordt niets zonder uw handeling geïnstalleerd.')}</p>
    </section>
  );
}
