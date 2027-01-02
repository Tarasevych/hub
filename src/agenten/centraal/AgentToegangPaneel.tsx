// EENHEID-004 (01.01.2027): het ENE paneel «Доступ агента / Toegang van de agent» op ai.* en mcp.*/agenten#agent/<slug>/toegang.
// Alle instellingen die de technische toegang van een agent kunnen laten vervallen staan hier; elders staat alleen een samenvatting
// met de knop «Відкрити панель доступу агента». Eén opslag, één passkey-bevestiging (POST /api/owner/connector-v2/toegang-modus).
//
// Єдина панель доступу агента: головний рядок стану, вибір режиму, одна кнопка збереження з одним підтвердженням ключем доступу
// та підсумки всіх таймерів із позначкою найранішого.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, ExternalLink, Fingerprint, Hourglass, Play, RefreshCw, ShieldCheck, ShieldOff, Wrench } from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody } from '../../agenten-gegevens';
import { canonicalNavigationUrl } from '../../canoniek-navigatie';
import { openTechVenster, techVernieuwen } from '../../tech/tech-opslag';
import { ruimtesVernieuwen, wissel } from '../../tech/ruimtes/ruimtes-opslag';
import { ondertekenAgentBeleidInPlaats } from '../beleid-ondertekenen';
import { STANDAARD } from '../../../shared/connector-v2/rechten';
import type { AgentSlug } from '../../../shared/connector-v2/agenten';
import {
  BLOKKADE_ZIN, HERSTEL_KNOP, TIMER_NAAM, agentTermijnKorter, duurTekst, eindeZin, momentTekst, sessieKorterDanModus, vroegsteEinde,
  type ModusKeuze, type ToegangOverzicht, type ToegangTimer,
} from '../../../shared/agent-toegang-modus';
import ToegangModusKiezer, { keuzeFout } from './ToegangModusKiezer';
import './agent-toegang-paneel.css';

type Tr = (uk: string, nl: string) => string;

/** Samenvatting van één timer: huidige waarde + «минуло / залишилось». Puur, ook gebruikt in de eenheidstest. */
export function timerRegel(x: ToegangTimer, nu: number, taal: 'uk' | 'nl'): string {
  const delen: string[] = [x.waarde[taal]];
  if (x.eindOp !== null) delen.push(x.eindOp > nu
    ? (taal === 'uk' ? `до ${momentTekst(x.eindOp, nu, taal)} · залишилось ${duurTekst(x.eindOp - nu, taal)}` : `tot ${momentTekst(x.eindOp, nu, taal)} · nog ${duurTekst(x.eindOp - nu, taal)}`)
    : (taal === 'uk' ? 'минув' : 'verlopen'));
  else if (x.voorwaarde === 'afmelden') delen.push(taal === 'uk' ? 'без годинника — до виходу з облікового запису' : 'zonder klok — tot afmelden');
  else if (x.voorwaarde === 'technisch-einde') delen.push(taal === 'uk' ? 'без годинника — до завершення технічного сеансу' : 'zonder klok — tot einde technische sessie');
  else if (x.voorwaarde === 'eigenaar') delen.push(taal === 'uk' ? 'без годинника — доки ви не знімете' : 'zonder klok — tot u intrekt');
  if (x.sinds) delen.push(taal === 'uk' ? `минуло ${duurTekst(nu - x.sinds, taal)}` : `verstreken ${duurTekst(nu - x.sinds, taal)}`);
  return delen.join(' · ');
}

/** Startkeuze: de bewaarde keuze, anders de huidige delegatie; anders GEEN (de eigenaar kiest zelf). */
export function startKeuze(o: ToegangOverzicht | null): ModusKeuze | null {
  if (!o) return null;
  if (o.gekozenModus) return o.gekozenModus;
  if (o.huidigeModus && o.delegatie) {
    const k: ModusKeuze = { modus: o.huidigeModus, regels: { ...o.delegatie.regels } };
    if (o.huidigeModus === 'tijd') k.eindOp = o.delegatie.eindOp;
    if (o.huidigeModus === 'onbeperkt') k.regels.inactiefMinuten = null;
    return k;
  }
  return null;
}

export default function AgentToegangPaneel({ tr, slug, naam, grantId, beleidSleutels, onGewijzigd }: {
  tr: Tr; slug: AgentSlug; naam: string; grantId?: string | null; beleidSleutels?: readonly string[]; onGewijzigd?: () => void;
}) {
  const taal: 'uk' | 'nl' = tr('uk', 'nl') === 'uk' ? 'uk' : 'nl';
  const [o, setO] = useState<ToegangOverzicht | null>(null);
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string } | null>(null);
  const [keuze, setKeuze] = useState<ModusKeuze | null>(null);
  const [sessieOok, setSessieOok] = useState(true);
  const [agentWissen, setAgentWissen] = useState(true);
  const [nu, setNu] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNu(Date.now()), 30_000); return () => clearInterval(i); }, []);

  const laad = useCallback(async () => {
    try {
      const r = await api.post('/api/owner/connector-v2/toegang-overzicht', { ...sessionBody(), agent: slug });
      const ov = (r.data as { overzicht: ToegangOverzicht }).overzicht;
      setO(ov); setFout(''); setNu(Date.now());
      setKeuze((k) => k ?? startKeuze(ov));
    } catch (e) { setFout(String((e as Error)?.message || 'FOUT')); }
  }, [slug]);
  useEffect(() => { setKeuze(null); setO(null); void laad(); }, [laad]);
  useEffect(() => {
    // Anker #agent/<slug>/toegang: het paneel in beeld brengen.
    if (typeof location !== 'undefined' && location.hash.endsWith('/toegang')) document.querySelector<HTMLElement>(`[data-atp-paneel="${slug}"]`)?.scrollIntoView({ block: 'start' });
  }, [slug, o !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const agentTimer = o?.timers.find((x) => x.soort === 'agent-termijn') ?? null;
  const beleidTimer = o?.timers.find((x) => x.soort === 'beleid') ?? null;
  // «Закінчиться найраніше» має сенс лише тоді, коли доступ зараз є.
  const vroegste = useMemo(() => (o && o.technischNu ? vroegsteEinde(o.timers, nu) : null), [o, nu]);
  const sessieVoorstel = !!keuze && !!o && sessieKorterDanModus(keuze, o.techSessie, nu);
  const agentVoorstel = !!keuze && !!agentTimer && agentTermijnKorter(keuze, agentTimer.eindOp, nu);
  const keuzeEind = keuze?.modus === 'tijd' ? (keuze.eindOp ?? (keuze.minuten ? nu + keuze.minuten * 60_000 : null)) : null;
  const beleidEerder = !!beleidTimer && beleidTimer.eindOp !== null && (keuzeEind === null || beleidTimer.eindOp < keuzeEind);
  const kFout = keuzeFout(keuze, nu, taal);

  const voer = async (fn: () => Promise<string>) => {
    setBezig(true); setMelding(null);
    try {
      const tekst = await fn();
      await Promise.all([techVernieuwen().catch(() => undefined), ruimtesVernieuwen().catch(() => undefined)]);
      await laad();
      onGewijzigd?.();
      setMelding({ ok: true, tekst });
    } catch (e) {
      const c = String((e as Error)?.message || 'FOUT');
      setMelding({ ok: false, tekst: /STEP_UP|NotAllowedError/i.test(c) ? tr('Підтвердження ключем доступу скасовано — нічого не змінено.', 'Passkey-bevestiging geannuleerd — niets gewijzigd.')
        : c === 'TERMIJN_NIET_BESCHIKBAAR' ? tr('Ваші технічні ролі не дозволяють сеанс без годинника — строк сеансу не змінено.', 'Uw technische rollen staan geen sessie zonder klok toe — de sessietermijn is niet gewijzigd.')
          : `${tr('Не вдалося', 'Mislukt')} (${c}). ${tr('Нічого не змінено.', 'Niets gewijzigd.')}` });
    } finally { setBezig(false); }
  };

  const opslaan = (extraWissen = false) => voer(async () => {
    if (!keuze) throw new Error('MODUS_ONGELDIG');
    await api.post('/api/owner/connector-v2/toegang-modus', {
      ...sessionBody(), agent: slug, modus: keuze.modus, regels: keuze.regels,
      ...(keuze.modus === 'tijd' ? (keuze.eindOp ? { eindOp: keuze.eindOp } : { minuten: keuze.minuten }) : {}),
      techSessie: sessieVoorstel && sessieOok ? 'tot-afmelden' : 'behouden',
      agentTermijn: (agentVoorstel && agentWissen) || extraWissen ? 'wissen' : 'behouden',
      ...(grantId ? { verbindingId: grantId } : {}),
    });
    return tr(`Режим доступу ${naam} збережено. Усі таймери узгоджено; запис додано в журнал і центр сповіщень.`, `Toegangsmodus van ${naam} opgeslagen. Alle timers zijn afgestemd; vastgelegd in journaal en meldingencentrum.`);
  });
  const intrekken = () => voer(async () => {
    await api.post('/api/owner/connector-v2/activeer-tech', { ...sessionBody(), agent: slug, actie: 'delegatie-uit', ...(grantId ? { verbindingId: grantId } : {}) });
    return tr(`Технічний доступ ${naam} знято. Звичайний простір лишається.`, `Technische toegang van ${naam} ingetrokken. De gewone ruimte blijft.`);
  });
  const ondertekenBeleid = () => voer(async () => {
    const pol = await ondertekenAgentBeleidInPlaats({ slug, naam, sleutels: beleidSleutels ?? STANDAARD(), lang: taal });
    return tr(`Політику «Доступ ШІ» підписано ключем доступу${pol.getekend ? ` (версія ${pol.seq})` : ''}.`, `Beleid «AI-toegang» ondertekend met Passkey${pol.getekend ? ` (versie ${pol.seq})` : ''}.`);
  });
  const herstel = () => {
    if (!o?.herstel) return;
    switch (o.herstel) {
      case 'tech-sessie-starten': openTechVenster('activeren'); return;
      case 'tech-sessie-hervatten': void voer(async () => { await wissel('technisch'); return tr('Технічний сеанс продовжено.', 'Technische sessie hervat.'); }); return;
      case 'agent-hervatten': void voer(async () => { await api.post('/api/owner/agenten-systeem/agent/actie', { ...sessionBody(), agent: slug, actie: 'hervat' }); return tr(`Роботу ${naam} відновлено.`, `${naam} is hervat.`); }); return;
      case 'beleid-ondertekenen': void ondertekenBeleid(); return;
      case 'verbinden': location.hash = `#agent/${slug}/verbinding`; return;
      case 'agent-termijn-wissen': if (keuze && !kFout) void opslaan(true); else document.querySelector<HTMLElement>(`[data-atp-paneel="${slug}"] [data-atp-kiezer]`)?.scrollIntoView({ block: 'center' }); return;
      default: document.querySelector<HTMLElement>(`[data-atp-paneel="${slug}"] [data-atp-kiezer]`)?.scrollIntoView({ block: 'center' });
    }
  };
  const adminAiUrl = canonicalNavigationUrl('admin', 'ai', taal) || 'https://admin.tarasevych.com/ai';

  return (
    <section className='atp-paneel' data-atp-paneel={slug} id={`toegang-${slug}`} aria-labelledby={`atp-titel-${slug}`} aria-busy={bezig}>
      <header className='atp-kop'>
        <h3 id={`atp-titel-${slug}`}><Hourglass size={18} aria-hidden='true' />{tr('Доступ агента', 'Toegang van de agent')}</h3>
        <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => void laad()} aria-label={tr('Оновити стан доступу', 'Toegangsstand vernieuwen')}><RefreshCw size={14} aria-hidden='true' /></button>
      </header>
      <p className='atp-intro'>{tr('Тут — і лише тут — ви вирішуєте, як довго агент має технічний доступ. Інші сторінки показують тільки підсумок і посилання сюди.', 'Hier — en alleen hier — bepaalt u hoe lang de agent technische toegang heeft. Andere pagina’s tonen alleen een samenvatting en een link hierheen.')}</p>

      {fout ? <div className='acs-melding acs-melding-fout' role='alert'>{tr('Не вдалося прочитати стан доступу', 'Toegangsstand niet gelezen')} ({fout}).</div> : null}
      {!o && !fout ? <p className='acs-agent-uitleg' role='status'>{tr('Перевіряємо всі таймери…', 'Alle timers worden gecontroleerd…')}</p> : null}

      {o ? (
        <div className={`atp-hoofd ${o.technischNu ? 'is-ja' : 'is-nee'}`} data-atp-hoofd={o.technischNu ? 'ja' : 'nee'} data-atp-blokkade={o.blokkade ?? ''} role='status'>
          <span className='atp-hoofd-icoon' aria-hidden='true'>{o.technischNu ? <ShieldCheck size={22} /> : <ShieldOff size={22} />}</span>
          <div className='atp-hoofd-tekst'>
            <b>{o.technischNu ? tr('Зараз агент має технічний доступ: так', 'De agent heeft nu technische toegang: ja') : tr('Зараз агент має технічний доступ: ні', 'De agent heeft nu technische toegang: nee')}</b>
            <span data-atp-einde='1'>{o.technischNu
              ? `${tr('Закінчиться найраніше', 'Stopt het vroegst')}: ${eindeZin(o.timers, nu, taal)}.`
              : o.blokkade ? BLOKKADE_ZIN[o.blokkade][taal] : tr('Технічний доступ для цього агента не ввімкнено.', 'Technische toegang is voor deze agent niet aangezet.')}</span>
            {!o.wilTechnisch && !o.technischNu ? <small>{tr('Для цього підключення вибрано лише приватний простір — технічний доступ не потрібен, доки ви не дозволите технічні інструменти у «6. Дозволи».', 'Voor deze koppeling is alleen de privéruimte gekozen — technische toegang is niet nodig tot u technische hulpmiddelen toestaat in «6. Rechten».')}</small> : null}
          </div>
          {!o.technischNu && o.herstel ? (
            <button type='button' className='acs-knop acs-knop-primair' disabled={bezig} onClick={herstel} data-atp-herstel={o.herstel}>
              {o.herstel === 'tech-sessie-hervatten' || o.herstel === 'agent-hervatten' ? <Play size={14} aria-hidden='true' /> : o.herstel === 'beleid-ondertekenen' ? <Fingerprint size={14} aria-hidden='true' /> : <Wrench size={14} aria-hidden='true' />}
              <span>{HERSTEL_KNOP[o.herstel][taal]}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {o ? (
        <div className='atp-blok'>
          <h4>{tr('Режим доступу за часом', 'Toegangsmodus in de tijd')}</h4>
          {!keuze ? <p className='acs-agent-uitleg' data-atp-geen-keuze='1'>{tr('Режим ще не обрано. Оберіть картку — сайт не ставить жодного типового строку мовчки.', 'Nog geen modus gekozen. Kies een kaart — de site zet nooit stil een standaardtermijn.')}</p> : null}
          <ToegangModusKiezer taal={taal} waarde={keuze} onChange={setKeuze} nu={nu} huidige={o.huidigeModus} />

          {sessieVoorstel ? (
            <label className='atp-optie' data-atp-optie='sessie'>
              <input type='checkbox' checked={sessieOok} onChange={(e) => setSessieOok(e.target.checked)} />
              <span><b>{tr('Також змінити строк мого технічного сеансу на «До виходу з облікового запису на сайті»', 'Ook de termijn van mijn technische sessie wijzigen naar «Tot afmelden op de site»')}</b>
                <small>{o.techSessie?.eindOp ? tr(`Зараз ваш технічний сеанс закінчиться о ${momentTekst(o.techSessie.eindOp, nu, taal)} — раніше за обраний режим, і разом із ним зупинився б технічний доступ агента.`, `Nu stopt uw technische sessie om ${momentTekst(o.techSessie.eindOp, nu, taal)} — eerder dan de gekozen modus, en daarmee zou ook de technische toegang van de agent stoppen.`)
                  : tr('Технічного сеансу зараз немає — його буде відкрито з цим строком.', 'Er is nu geen technische sessie — die wordt met deze termijn geopend.')}</small></span>
            </label>
          ) : null}
          {agentVoorstel ? (
            <label className='atp-optie' data-atp-optie='agent-termijn'>
              <input type='checkbox' checked={keuze?.modus === 'onbeperkt' ? true : agentWissen} disabled={keuze?.modus === 'onbeperkt'} onChange={(e) => setAgentWissen(e.target.checked)} />
              <span><b>{tr('Зняти окремий строк доступу агента', 'De aparte toegangstermijn van de agent opheffen')}</b>
                <small>{agentTimer?.eindOp ? tr(`Він закінчиться о ${momentTekst(agentTimer.eindOp, nu, taal)} і зупинив би всі виклики агента раніше за обраний режим.`, `Die stopt om ${momentTekst(agentTimer.eindOp, nu, taal)} en zou alle aanroepen van de agent eerder stoppen dan de gekozen modus.`) : tr('Окремий строк уже минув і блокує агента.', 'De aparte termijn is al verlopen en blokkeert de agent.')}
                  {keuze?.modus === 'onbeperkt' ? ` ${tr('У режимі «Без обмежень за часом» його знімається завжди.', 'In de modus «Zonder tijdslimiet» wordt hij altijd opgeheven.')}` : ''}</small></span>
            </label>
          ) : null}
          {beleidEerder && beleidTimer?.eindOp ? (
            <div className='acs-melding acs-melding-warn' data-atp-beleid-eerder='1'>
              <AlertTriangle size={16} aria-hidden='true' />
              <span>{tr(`У підписаній політиці «Доступ ШІ» для ${naam} стоїть таймер до ${momentTekst(beleidTimer.eindOp, nu, taal)} — він спливе раніше. Політику змінює лише ваш підпис; сайт не змінює її мовчки.`, `In het ondertekende beleid «AI-toegang» staat voor ${naam} een timer tot ${momentTekst(beleidTimer.eindOp, nu, taal)} — die loopt eerder af. Alleen uw handtekening wijzigt het beleid; de site doet dat nooit stil.`)}</span>
              <div className='acs-knoppen-rij'>
                <button type='button' className='acs-knop acs-knop-primair' disabled={bezig} onClick={() => void ondertekenBeleid()} data-atp-actie='onderteken_ai_beleid'><Fingerprint size={14} aria-hidden='true' /><span>{tr('Підписати на місці', 'Hier ondertekenen')}</span></button>
                <a className='acs-knop' href={adminAiUrl}><span>{tr('Політика «Доступ ШІ»', 'Beleid «AI-toegang»')}</span><ExternalLink size={13} aria-hidden='true' /></a>
              </div>
            </div>
          ) : null}

          <div className='atp-knoppen'>
            <button type='button' className='acs-knop acs-knop-primair atp-opslaan' disabled={bezig || !keuze || !!kFout} onClick={() => void opslaan()} data-atp-opslaan={slug}>
              <Check size={15} aria-hidden='true' />
              <span>{bezig ? tr('Зберігаю…', 'Opslaan…') : tr('Зберегти режим і підтвердити ключем доступу', 'Modus opslaan en bevestigen met Passkey')}</span>
            </button>
            {o.delegatie && !o.delegatie.ingetrokkenOp && o.delegatie.stand !== 'ingetrokken' ? (
              <button type='button' className='acs-knop acs-knop-gevaar' disabled={bezig} onClick={() => void intrekken()} data-atp-intrekken={slug}>
                <ShieldOff size={14} aria-hidden='true' /><span>{tr('Зняти технічний доступ', 'Technische toegang intrekken')}</span>
              </button>
            ) : null}
          </div>
          <small className='atp-noot'>{tr('Одне збереження узгоджує строк і правила делегування ШІ, окремий строк агента і — якщо ви позначили — строк технічного сеансу. Технічного доступу без вашого живого входу на сайт не буває.', 'Eén keer opslaan stemt de termijn en regels van de AI-delegatie, de aparte termijn van de agent en — als u dat aanvinkt — de termijn van de technische sessie op elkaar af. Technische toegang zonder uw levende aanmelding op de site bestaat niet.')}</small>
        </div>
      ) : null}

      {melding ? <div className={`acs-melding ${melding.ok ? 'acs-melding-ok' : 'acs-melding-fout'}`} role='status' data-atp-melding={melding.ok ? 'ok' : 'fout'}>{melding.tekst}</div> : null}

      {o ? (
        <div className='atp-blok'>
          <h4>{tr('Усі таймери доступу', 'Alle toegangstimers')}</h4>
          <ul className='atp-timers' data-atp-timers='1'>
            {o.timers.map((x) => (
              <li key={x.soort} className={`atp-timer${!x.actief && x.telt ? ' is-blok' : ''}${vroegste?.soort === x.soort ? ' is-vroegst' : ''}`} data-atp-timer={x.soort} data-atp-vroegst={vroegste?.soort === x.soort ? '1' : '0'}>
                <b>{TIMER_NAAM[x.soort][taal]}</b>
                <span>{timerRegel(x, nu, taal)}</span>
                {vroegste?.soort === x.soort ? <small className='acs-pil acs-pil-warn'>{tr('закінчиться найраніше', 'stopt het vroegst')}</small> : null}
                {!x.actief && x.telt ? <small className='acs-pil acs-pil-fout'>{tr('зараз обмежує', 'beperkt nu')}</small> : null}
                {!x.telt ? <small className='acs-pil'>{tr('окреме право, технічного доступу не обмежує', 'apart recht, beperkt de technische toegang niet')}</small> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
