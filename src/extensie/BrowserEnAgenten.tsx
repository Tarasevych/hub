// «Оглядач і розширення» / «Браузер і агенти» — ЄДИНИЙ екран для всього, що ШІ може робити через розширення оглядача
// (zone E, 22.10.2026; EXT098-001 Варіант Б, 25.12.2026; hub mcp.*/agents#browser та #integraties/browser).
//
// У режимі `verenigd` (центральна система агентів) об’єднує колишні «Розширення оглядача» та «Оглядач і агенти» на одному екрані:
//   0. шапка стану розширення (ExtensieHero: встановлення в цьому оглядачі, зв’язок із сервером, доступ ШІ, де працює);
//   1. підключені оглядачі (приватний і технічний слоти), перевірка зв’язку «Тест», відключення застарілих прив’язок і майстер встановлення;
//   2. два слоти доступу (приватний / технічний) зі строками до року та «без обмеження», власними сторінками, зовнішніми сайтами ШІ
//      та миттєвим оновленням сторінок без скидання строку;
//   3. матриця слот × можливість × агент (claude, gpt, grok, gemini, copilot, cursor, «усі») з перепідписанням чинного розблокування;
//   4. готовність контуру та одноклікове делегування технічного простору на поточний сеанс (усунення AI_NIET_TOEGESTAAN);
//   5. живий журнал дій і відмов агентів в оглядачі зі зрозумілими поясненнями, цільовою адресою та позначкою «Вирішено»;
//   6. колір підсвітки кожного агента (рамка, рух вказівника, підсвітка елемента, групи вкладок Chrome) і компактний блок вбудованого ШІ Chrome.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, Ban, Bot, Bug, Check, CheckCircle2, Eye, FlaskConical, Globe, Hand, KeyRound,
  Lock, LockOpen, Monitor, Plug, RefreshCw, Save, Settings2, ShieldCheck, ShieldOff, Trash2, User,
} from 'lucide-react';
import HulpVraag from '../hulp/HulpVraag';
import HostSchakelaar from './HostSchakelaar';
import ExtensieHero from './ExtensieHero';
import LokaleAiPaneel from './LokaleAiPaneel';
import BrowserExtensionPanel from '../BrowserExtensiePaneel';
import AgentKleuren from '../agenten/AgentKleuren';
import { DIAG_REGEL } from '../agenten/TabExtensie';
import type { Agent } from '../agenten-gegevens';
import { api } from '../platform/client';
import { activeerTechMetModus, ModusKiezenNodig, MODUS_KIEZEN_TEKST } from '../agenten/toegang-activeren';
import { foutTekst } from '../agenten/fouten';
import { openTechVenster, profielVan, techActief, techBody, useTech } from '../tech/tech-opslag';
import { sendToExtension } from '../extensie-toestand';
import { vergelijkVersie } from '../../shared/extensie-bijwerken';
import { zelftestWeergave, type Zelftest } from './zelftest';
import type { AiRuimte } from '../../shared/ai-ruimte';
import {
  ADMIN_HOSTS_STANDAARD, ADMIN_HOSTS_TOEGESTAAN, AI_SITE_HOSTS, DIAG_PAKKET, EXTENSIE_VERSIE_098,
  PRIVE_HOSTS, PRIVE_MAX_DAGEN, STAAT_TEKST, isAiSiteHost, type BrowserCap, type ExtensieStaat,
} from '../../shared/extensie-ontgrendeling';
import {
  BROWSER_BEHEER_URL, CAP_INFO, MATRIX_AGENTEN, MATRIX_AGENT_ALLE, SNEL_SETS, capsVoorAgent, capsVoorRuimte, eindeWeergave, termijnenVoorRuimte,
  type BrowserActieRegel, type Matrix, type MatrixAgent, type MatrixStand, type TermijnId,
} from '../../shared/extensie-matrix';
import {
  VAST_EXTENSIE_ID, combineer, openAiSitesOpties, slotVan, useExtensieLiveToestand, vernieuwExtensieStatus, type ExtensieLive,
} from './extensie-live';
import { V2_OPTIES } from '../../shared/connector-v2/catalogus';
import { agentSlugUitNaam } from '../../shared/markering-agenten';
import { domeinenBijwerken, intrekken, ontgrendelen, ontgrendelenPrive, type Weigering } from './ExtensieOntgrendeling';
import { restLang } from './ExtensiePrive';
import './ExtensieOntgrendeling.css';
import './BrowserEnAgenten.css';
import { alleenMens, geenAi } from '../menselijke-actie';
import '../agenten/agenten-pagina.css';
import '../agenten/agenten.css';

type Tr = (uk: string, nl: string) => string;
type PanelAgents = Parameters<typeof BrowserExtensionPanel>[0]['agentsExtern'];
const RUIMTES: AiRuimte[] = ['prive', 'technisch'];
const kort = (c: BrowserCap) => c.replace('browser.', '');
const body = () => techBody();
const datumTijd = (ms: number, uk: boolean) => new Date(ms).toLocaleString(uk ? 'uk-UA' : 'nl-NL', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

/** Matrix (één ruimte) als bewerkbare kaart: agent → set caps. */
type Kaart = Record<MatrixAgent, Set<BrowserCap>>;
function kaartVan(m: Matrix, ruimte: AiRuimte): Kaart {
  const k = {} as Kaart;
  for (const a of MATRIX_AGENTEN) k[a] = new Set(capsVoorAgent(m, ruimte, a === MATRIX_AGENT_ALLE ? null : a) ?? []);
  return k;
}
const gelijk = (a: Kaart, b: Kaart) => MATRIX_AGENTEN.every((x) => a[x].size === b[x].size && [...a[x]].every((c) => b[x].has(c)));

type LokaleLogRegel = {
  at: number; ruimte: string; type: string; ok: boolean; duurMs?: number;
  slug?: string | null; agent?: string | null; doel?: string; code?: string; fout?: string;
};

export default function BrowserEnAgenten({
  tr,
  naarExtensie,
  openSlot = '',
  verenigd = false,
  agents = [],
  techAgents = [],
  naActie,
  versie = 0,
  koppel = '',
}: {
  tr: Tr;
  naarExtensie?: () => void;
  openSlot?: '' | 'prive' | 'technisch';
  verenigd?: boolean;
  agents?: Agent[];
  techAgents?: Agent[];
  naActie?: () => Promise<void>;
  versie?: number;
  koppel?: '' | 'prive' | 'technisch';
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const tech = useTech();
  const t = useExtensieLiveToestand();
  const [stand, setStand] = useState<MatrixStand | null>(null);
  const [laadFout, setLaadFout] = useState('');
  const [ruimte, setRuimte] = useState<AiRuimte>(openSlot || 'prive');
  const [kaart, setKaart] = useState<Kaart | null>(null);
  const [inst, setInst] = useState<{ zonderBevestiging: boolean; devtoolsNamen: boolean } | null>(null);
  const [bezig, setBezig] = useState('');
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string } | null>(null);
  const [bevestigAlles, setBevestigAlles] = useState(false);
  const [kolom, setKolom] = useState<MatrixAgent>(MATRIX_AGENT_ALLE);
  const [logWeergave, setLogWeergave] = useState<'weigeringen' | 'acties'>('weigeringen');
  const [lokaleActies, setLokaleActies] = useState<LokaleLogRegel[]>([]);
  const [zelftest, setZelftest] = useState<Zelftest | null>(null);
  const [nu, setNu] = useState(() => Date.now());
  useEffect(() => { const i = window.setInterval(() => setNu(Date.now()), 15_000); return () => window.clearInterval(i); }, []);

  useEffect(() => {
    if (!openSlot) return;
    setRuimte(openSlot);
    let n = 0;
    const timer = window.setInterval(() => {
      n += 1;
      const termijn = document.querySelector(`[data-bea-termijn="${openSlot}"]`);
      const slot = document.getElementById(`bea-slot-${openSlot}`);
      if (termijn instanceof HTMLElement) {
        try { termijn.focus(); termijn.scrollIntoView({ block: 'center' }); } catch { /* geen DOM */ }
        window.clearInterval(timer);
      } else if (slot && n === 1) {
        try { slot.scrollIntoView({ block: 'center' }); } catch { /* geen DOM */ }
      } else if (n > 25) window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [openSlot]);

  const extId = t.extensieId || t.lokaal?.extensieId || VAST_EXTENSIE_ID;

  const laadLokaleLog = useCallback(async () => {
    try {
      const res = await sendToExtension<{ ok?: boolean; regels?: LokaleLogRegel[] }>(extId, { type: 'ACTIE_LOG' }, 2500);
      if (res?.ok && Array.isArray(res.regels)) setLokaleActies(res.regels);
    } catch { /* extensie niet aanwezig of ouder dan 0.9.8 */ }
  }, [extId]);

  const laden = useCallback(async () => {
    try {
      const r = await api.post('/api/owner/agents/extensie-matrix', body());
      const d = r.data as MatrixStand | null | undefined;
      if (
        d &&
        d.matrix?.instellingen?.prive &&
        d.matrix?.instellingen?.technisch &&
        Array.isArray(d.matrix.rijen) &&
        d.ingesteld &&
        d.erfenis &&
        Array.isArray(d.agenten) &&
        Array.isArray(d.keten) &&
        Array.isArray(d.weigeringen)
      ) {
        setStand(d);
        setLaadFout('');
      }
    } catch (e) {
      setLaadFout(foutTekst(e, tr, ['Не вдалося завантажити матрицю', 'Matrix laden mislukt']));
    }
    if (verenigd) void laadLokaleLog();
  }, [tr, verenigd, laadLokaleLog]);

  useEffect(() => { void laden(); }, [laden]);
  useEffect(() => {
    if (!stand) return;
    setKaart(kaartVan(stand.matrix, ruimte));
    setInst({ ...stand.matrix.instellingen[ruimte] });
  }, [stand, ruimte]);

  const herlaadAlles = useCallback(async () => {
    await Promise.all([
      laden(),
      vernieuwExtensieStatus().catch(() => undefined),
      naActie ? naActie().catch(() => undefined) : Promise.resolve(),
    ]);
  }, [laden, naActie]);

  const basis = useMemo(() => (stand ? kaartVan(stand.matrix, ruimte) : null), [stand, ruimte]);
  const dirty = !!(kaart && basis && (!gelijk(kaart, basis) || (inst && stand && (inst.zonderBevestiging !== stand.matrix.instellingen[ruimte].zonderBevestiging || inst.devtoolsNamen !== stand.matrix.instellingen[ruimte].devtoolsNamen))));
  const caps = capsVoorRuimte(ruimte);
  const agentNaam = (a: MatrixAgent) => (a === MATRIX_AGENT_ALLE ? tr('усі агенти', 'alle agenten') : (stand?.agenten.find((x) => x.slug === a)?.naam ?? a));
  const live: Record<AiRuimte, ExtensieLive> = { prive: combineer(t, undefined, nu, 'prive'), technisch: combineer(t, undefined, nu, 'technisch') };
  const techProfiel = live.prive.techProfiel ?? live.technisch.techProfiel ?? (tech.geladen ? !!tech.profiel : false);
  const actief = techActief(tech);
  const profiel = profielVan(tech);

  const zet = (agent: MatrixAgent, c: BrowserCap, aan: boolean) => setKaart((k) => {
    if (!k) return k;
    const n = { ...k, [agent]: new Set(k[agent]) } as Kaart;
    if (aan) n[agent].add(c); else n[agent].delete(c);
    return n;
  });
  const groepCaps = (g: 'veilig' | 'gevaarlijk' | 'alles') => caps.filter((c) => g === 'alles' || (g === 'veilig' ? !CAP_INFO[c].gevaarlijk : !!CAP_INFO[c].gevaarlijk));
  const groepAllesAan = (g: 'veilig' | 'gevaarlijk' | 'alles') => { const lijst = groepCaps(g); const set = kaart?.[kolom]; return lijst.length > 0 && !!set && lijst.every((c) => set.has(c)); };
  const zetGroep = (g: 'veilig' | 'gevaarlijk' | 'alles', aan: boolean) => setKaart((k) => {
    if (!k) return k;
    const n = { ...k, [kolom]: new Set(k[kolom]) } as Kaart;
    for (const c of groepCaps(g)) { if (aan) n[kolom].add(c); else n[kolom].delete(c); }
    return n;
  });

  const opslaan = async () => {
    if (!kaart || !inst) return;
    setBezig('opslaan'); setMelding(null);
    try {
      const r = await api.post('/api/owner/agents/extensie-matrix/zet', { ...body(), ruimte, rijen: MATRIX_AGENTEN.map((agent) => ({ agent, caps: caps.filter((c) => kaart[agent].has(c)) })), instellingen: inst });
      const d = r.data as MatrixStand & { herzien?: number };
      setStand(d);
      setMelding({ ok: true, tekst: d.herzien ? tr(`Збережено. Чинне розблокування перепідписано (${d.herzien}) — агентам нічого не треба робити заново.`, `Opgeslagen. De lopende ontgrendeling is opnieuw ondertekend (${d.herzien}) — agenten hoeven niets opnieuw te doen.`) : tr('Збережено.', 'Opgeslagen.') });
    } catch (e) { setMelding({ ok: false, tekst: foutTekst(e, tr, ['Не вдалося зберегти', 'Opslaan mislukt']) }); }
    setBezig('');
  };

  const snel = async (set: keyof typeof SNEL_SETS) => {
    setBezig(`snel:${set}`); setMelding(null); setBevestigAlles(false);
    try {
      const r = await api.post('/api/owner/agents/extensie-matrix/snel', { ...body(), ruimte, set });
      setStand(r.data as MatrixStand);
      setMelding({ ok: true, tekst: tr(`Застосовано: ${SNEL_SETS[set].uk}.`, `Toegepast: ${SNEL_SETS[set].nl}.`) });
    } catch (e) { setMelding({ ok: false, tekst: foutTekst(e, tr, ['Не вдалося застосувати', 'Toepassen mislukt']) }); }
    setBezig('');
  };

  const activeerTechVoorAgent = async (slug: string, naam: string) => {
    setBezig(`tech:${slug}`); setMelding(null);
    try {
      // EENHEID-004: de gekozen toegangsmodus (of de bewaarde regels), nooit de stille standaard; zonder keuze opent het paneel.
      await activeerTechMetModus(slug, { naam }, body());
      await herlaadAlles();
      setMelding({ ok: true, tekst: tr(`Технічний простір дозволено для ${naam} за обраним режимом доступу.`, `Technische ruimte toegestaan voor ${naam} volgens de gekozen toegangsmodus.`) });
    } catch (e) {
      if (e instanceof ModusKiezenNodig) { setMelding({ ok: false, tekst: tr(MODUS_KIEZEN_TEKST.uk, MODUS_KIEZEN_TEKST.nl) }); setBezig(''); return; }
      setMelding({ ok: false, tekst: foutTekst(e, tr, ['Не вдалося делегувати технічний сеанс', 'Technische sessie machtigen mislukt']) });
    }
    setBezig('');
  };

  const voerZelftestUit = async () => {
    setBezig('zelftest'); setZelftest(null);
    try {
      const res = await sendToExtension<Zelftest>(extId, { type: 'SELF_TEST' }, 10_000);
      await herlaadAlles();
      setZelftest(res && res.checks ? res : { ok: false, checks: [{ id: 'extension', ok: false, detail: tr('розширення не відповідає', 'de extensie antwoordt niet') }] });
    } catch {
      setZelftest({ ok: false, checks: [{ id: 'extension', ok: false, detail: tr('розширення не відповідає', 'de extensie antwoordt niet') }] });
    }
    setBezig('');
  };

  const ontkoppelBrowser = async (id: string, naam: string) => {
    setBezig(`revoke:${id}`); setMelding(null);
    try {
      await api.post(`/api/owner/agents/${id}/revoke`, body());
      await herlaadAlles();
      setMelding({ ok: true, tekst: tr(`Прив’язку оглядача «${naam}» відключено.`, `Koppeling van browser «${naam}» losgekoppeld.`) });
    } catch (e) {
      setMelding({ ok: false, tekst: foutTekst(e, tr, ['Не вдалося відключити оглядач', 'Browser loskoppelen mislukt']) });
    }
    setBezig('');
  };

  const priveBrowsers = useMemo(() => agents.filter((a) => a.platform === 'browser' && (a.ruimte === 'prive' || !a.ruimte)), [agents]);
  const techBrowsers = useMemo(
    () => [...techAgents, ...agents.filter((a) => a.ruimte === 'technisch')].filter((a, i, arr) => a.platform === 'browser' && arr.findIndex((x) => x.id === a.id) === i),
    [agents, techAgents],
  );
  const gekoppeldeBrowsers = useMemo(() => {
    if (priveBrowsers.length || techBrowsers.length) return [...priveBrowsers, ...(techProfiel ? techBrowsers : [])];
    return (t.antwoord?.agenten ?? [])
      .filter((a) => techProfiel || slotVan(a.ruimte) === 'prive')
      .map((a) => ({
        id: a.agentId,
        name: a.naam,
        platform: 'browser',
        status: a.online ? ('connected' as const) : ('disconnected' as const),
        lastSeenAt: a.laatstGezien,
        createdAt: null,
        policy: { autoApprove: [] },
        enabled: true,
        armedUntil: null,
        ruimte: slotVan(a.ruimte),
        version: a.versie ?? undefined,
      }));
  }, [priveBrowsers, techBrowsers, techProfiel, t.antwoord?.agenten]);

  const scrollNaarKoppel = () => {
    const el = document.getElementById('extension-lokaal');
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    naarExtensie?.();
  };

  const diag = live.technisch.diagnostiek ?? live.prive.diagnostiek;
  const serverActies: BrowserActieRegel[] = stand?.acties ?? [];
  const heeftLokaleExtensie = !!(t.lokaal?.versie || live.prive.dezeBrowser || live.technisch.dezeBrowser);

  return (
    <div className='bea ag2-blokken' data-tab-inhoud='browser' data-bea-ruimte={ruimte} data-bea-verenigd={verenigd ? '1' : undefined} {...geenAi}>
      {laadFout ? <p className='ag-melding ag-melding-fout' role='alert'>{laadFout}</p> : null}

      {verenigd ? <ExtensieHero tr={tr} live={live.prive} nieuwste={EXTENSIE_VERSIE_098} /> : null}

      {/* ---------------------------------------------------------------- 0. gekoppelde browsers & installatie (Варіант Б) */}
      {verenigd ? (
        <section className='ag-blok' id='extension-lokaal' data-ag-blok='browser-verbinding' data-ext-sectie='gebruiker' aria-labelledby='bea-verbinding-kop'>
          <header className='ag-blok-kop'>
            <h3 className='ag-blok-titel' id='bea-verbinding-kop'><Plug aria-hidden='true' /> {tr('Підключені оглядачі та встановлення розширення', 'Gekoppelde browsers en installatie van de extensie')}</h3>
            <p className='ag-blok-uitleg'>{tr('Тут видно кожен підключений слот оглядача, його версію та живий зв’язок із сервером, а також встановлення або перевстановлення розширення.', 'Hier ziet u elk gekoppeld browserslot, de versie en de live verbinding met de server, plus installatie of herinstallatie van de extensie.')}</p>
            <div className='ag-knoppen'>
              <button type='button' className='ag-knop' disabled={!!bezig || !heeftLokaleExtensie} onClick={() => void voerZelftestUit()} data-bea-zelftest='1'
                title={heeftLokaleExtensie ? tr('Перевіряє зв’язок розширення в цьому оглядачі із сервером та слотами', 'Controleert de verbinding van de extensie in deze browser met de server en sloten') : tr('Перевірка доступна в оглядачі, де встановлено розширення', 'De test werkt in de browser waarin de extensie is geïnstalleerd')}>
                <FlaskConical size={15} aria-hidden='true' />{bezig === 'zelftest' ? tr('Перевіряю…', 'Controleren…') : tr('Перевірити зв’язок', 'Verbinding testen')}
              </button>
              {heeftLokaleExtensie ? (
                <button type='button' className='ag-knop' onClick={() => { void sendToExtension(extId, { type: 'OPEN_OPTIONS' }); }} data-bea-ext-opties='1'>
                  <Settings2 size={15} aria-hidden='true' />{tr('Налаштування розширення', 'Instellingen van de extensie')}
                </button>
              ) : null}
              <button type='button' className='ag-knop' disabled={!!bezig} onClick={() => void herlaadAlles()} data-bea-ververs='1'>
                <RefreshCw size={15} aria-hidden='true' />{tr('Оновити', 'Vernieuwen')}
              </button>
            </div>
          </header>

          <p className='ag-rij ag2-rij is-let ag-ext-profiel' role='status' data-profiel-tab={profiel}>
            {profiel === 'technisch' ? <ShieldCheck aria-hidden='true' /> : <User aria-hidden='true' />}
            <span>
              {tr('Профіль цієї вкладки: ', 'Profiel van dit tabblad: ')}
              <b>{profiel === 'technisch' ? tr('Технічний', 'Technisch') : tr('Користувач', 'Gebruiker')}</b>.{' '}
              {profiel === 'technisch'
                ? tr('Технічний слот працює на вкладках із активним технічним профілем, а приватний слот — на ваших особистих сторінках і вибраних сайтах ШІ.', 'Het technische slot werkt op tabbladen met een actief technisch profiel, en het privéslot op uw persoonlijke pagina’s en gekozen AI-sites.')
                : tr('Приватний слот відкриває доступ до ваших сторінок та обраних сайтів ШІ; для адмін-сторінок активуйте технічний профіль.', 'Het privéslot opent toegang tot uw pagina’s en gekozen AI-sites; activeer voor beheerpagina’s het technisch profiel.')}
            </span>
            {techProfiel && !actief ? (
              <button type='button' className='eo-actie' onClick={() => openTechVenster('activeren')} data-bea-kop-tech-aan='1'>
                <ShieldCheck size={15} aria-hidden='true' />{tr('Активувати технічний профіль', 'Technisch profiel activeren')}
              </button>
            ) : null}
          </p>

          {zelftest ? (() => {
            const z = zelftestWeergave(zelftest, tr);
            return (
              <ul className='ext-test' aria-label={tr('Результат перевірки', 'Testresultaat')} data-ext-test={z.ok ? 'ok' : 'fout'}>
                <li><b>{z.ok ? tr('Перевірку пройдено', 'Test geslaagd') : tr('Перевірку не пройдено', 'Test niet geslaagd')}</b>{z.versie ? ` · v${z.versie}` : ''}{z.verplicht ? ` · ${tr(`обов’язкових: ${z.verplicht - z.mislukt}/${z.verplicht}`, `verplicht: ${z.verplicht - z.mislukt}/${z.verplicht}`)}` : ''}</li>
                {z.regels.map((r) => (
                  <li key={r.id} className={r.ok ? 'ok' : r.soort === 'info' ? 'info' : 'bad'} data-ext-check={r.id}>
                    {r.ok ? '✓' : r.soort === 'info' ? '○' : '✗'} {r.tekst}{r.detail ? ` — ${r.detail}` : ''}{!r.ok && r.soort === 'info' ? ` (${tr('довідково', 'ter info')})` : ''}
                  </li>
                ))}
              </ul>
            );
          })() : null}

          {gekoppeldeBrowsers.length > 0 ? (
            <ul className='bea-browsers-raster' data-bea-browsers={gekoppeldeBrowsers.length}>
              {gekoppeldeBrowsers.map((b) => {
                const bSlot = slotVan(b.ruimte);
                const bLive = combineer(t, b.id, nu, bSlot);
                const bVersie = bLive.versie || b.version || '';
                const verouderd = !!bVersie && vergelijkVersie(bVersie, EXTENSIE_VERSIE_098) < 0;
                const bOpen = (bLive.staat === 'ontgrendeld' || bLive.staat === 'agent') && !!bLive.ontgrendeling;
                const isOnline = bLive.online || b.status === 'connected';
                return (
                  <li key={b.id} className={`bea-browser-kaart${isOnline ? ' is-online' : ' is-offline'}`} data-bea-browser={b.id} data-ruimte={bSlot}>
                    <div className='bea-browser-kop'>
                      <span className='bea-browser-icoon' aria-hidden='true'><Monitor size={18} /></span>
                      <div className='bea-browser-titel'>
                        <strong>{b.name || 'Chrome'}</strong>
                        <small>
                          {bSlot === 'technisch' ? tr('Технічний слот', 'Technisch slot') : tr('Приватний слот', 'Privéslot')}
                          {bLive.dezeBrowser ? ` · ${tr('цей оглядач', 'deze browser')}` : ''}
                        </small>
                      </div>
                      <span className={`ag-badge ${isOnline ? 'ag-ok' : 'ag-off'}`}>
                        {isOnline ? tr('у мережі', 'online') : tr('не в мережі', 'offline')}
                      </span>
                    </div>
                    <div className='bea-browser-chips'>
                      {bVersie ? (
                        <span className={`ag-badge ${verouderd ? 'ag-warn' : 'ag-ok'}`} data-bea-versie={bVersie}>
                          v{bVersie}{verouderd ? ` → ${tr(`оновіть до ${EXTENSIE_VERSIE_098}`, `werk bij naar ${EXTENSIE_VERSIE_098}`)}` : ''}
                        </span>
                      ) : null}
                      <span className={`ag-badge ${bOpen ? 'ag-ok' : 'ag-off'}`}>
                        {bOpen ? tr('доступ відкрито', 'toegang open') : tr('заблоковано', 'vergrendeld')}
                      </span>
                      {b.lastSeenAt ? (
                        <small className='hub-meta'>{tr('востаннє: ', 'laatst: ')}{datumTijd(b.lastSeenAt, uk)}</small>
                      ) : null}
                    </div>
                    <div className='bea-browser-acties'>
                      <button type='button' className='eo-knop is-gevaar' disabled={!!bezig} data-bea-ontkoppel={b.id}
                        onClick={alleenMens(() => void ontkoppelBrowser(b.id, b.name || 'Browser'))}>
                        <Trash2 size={14} aria-hidden='true' />
                        {isOnline ? tr('Відключити слот', 'Slot loskoppelen') : tr('Прибрати застарілу прив’язку', 'Verouderde koppeling verwijderen')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <div className='ag2-paneel' data-paneel='extensie'>
            <BrowserExtensionPanel
              tr={tr}
              part='install'
              ruimte='prive'
              autoKoppel={koppel === 'prive'}
              agentsExtern={priveBrowsers as unknown as PanelAgents}
              reloadExtern={herlaadAlles}
              versie={versie}
            />
          </div>

          {techProfiel && actief && (!live.technisch.heeftBrowser || koppel === 'technisch') ? (
            <div className='ag2-paneel bea-tech-koppel' data-paneel='extensie-technisch'>
              <p className='ag2-noot'><b>{tr('Підключення технічного слота в цьому оглядачі:', 'Koppeling van het technische slot in deze browser:')}</b></p>
              <BrowserExtensionPanel
                tr={tr}
                part='koppel'
                ruimte='technisch'
                autoKoppel={koppel === 'technisch'}
                agentsExtern={techBrowsers as unknown as PanelAgents}
                reloadExtern={herlaadAlles}
                versie={versie}
              />
            </div>
          ) : null}

          {techProfiel && diag ? (
            <p className='ag-rij ag2-rij is-let' data-ext-diag={diag.stand} role='status'>
              <Bug size={16} aria-hidden='true' />
              <span>{tr(DIAG_REGEL[diag.stand][0], DIAG_REGEL[diag.stand][1])}{diag.actief ? tr(' Зараз іде діагностика.', ' Er loopt nu een diagnose.') : ''}</span>
              {diag.stand === 'niet-aanvraagbaar' || diag.stand === 'geweigerd'
                ? <a className='ag-knop ag2-link-knop' data-ext-diag-pakket='1' href={`/downloads/${DIAG_PAKKET}`}>{tr('Пакет «діагностика»', 'Pakket «diagnose»')}</a>
                : null}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* ---------------------------------------------------------------- 1. sloten */}
      <section className='ag-blok' data-ag-blok='browser-sloten' aria-labelledby='bea-sloten-kop'>
        <header className='ag-blok-kop'>
          <h3 className='ag-blok-titel' id='bea-sloten-kop'><LockOpen aria-hidden='true' /> {tr('Доступ розширення зараз', 'Toegang van de extensie nu')}</h3>
          <p className='ag-blok-uitleg'>{tr('Приватний слот відкриває ваші сторінки та вибрані сайти ШІ, технічний — адмін-сторінки; кожен відкривається на обраний строк (до року або без обмеження) і блокується одним натиском.', 'Het privéslot opent uw pagina’s en gekozen AI-sites, het technische de beheerpagina’s; elk gaat open voor de gekozen termijn (tot een jaar of onbeperkt) en gaat met één klik weer dicht.')}</p>
        </header>
        <div className='bea-sloten' aria-label={tr('Слоти розширення', 'Sloten van de extensie')}>
          {RUIMTES.map((r) => (
            <SlotKaart
              key={r}
              tr={tr}
              uk={uk}
              ruimte={r}
              live={live[r]}
              nu={nu}
              stand={stand}
              techProfiel={live[r].techProfiel ?? techProfiel}
              techActief={actief}
              naarExtensie={verenigd ? scrollNaarKoppel : naarExtensie}
              naLaden={laden}
            />
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- 2. matrix */}
      <section className='ag-blok' aria-labelledby='bea-matrix-kop' data-ag-blok='browser-matrix' data-bea-matrix={ruimte}>
        <header className='ag-blok-kop'>
          <h3 className='ag-blok-titel' id='bea-matrix-kop'><Bot aria-hidden='true' /> {tr('Що може кожен агент', 'Wat elke agent mag')} <HulpVraag k='browser.matrix.agent' uk={uk} label={tr('Що може кожен агент', 'Wat elke agent mag')} /></h3>
          <p className='ag-blok-uitleg'>{tr('Усі агенти (Claude, ChatGPT, Grok, Gemini, Copilot, Cursor) отримують інструменти оглядача та групування вкладок — що саме кожен може у слоті й на сайтах ШІ, вирішує ця матриця.', 'Alle agenten (Claude, ChatGPT, Grok, Gemini, Copilot, Cursor) krijgen de browserhulpmiddelen en tabbladgroepen — wat elk precies mag in het slot en op AI-sites, beslist deze matrix.')}</p>
          <div className='ag-knoppen ag2-vol-telefoon'>
            <div className='ag2-slotkeuze' role='radiogroup' aria-label={tr('Слот', 'Slot')}>
              {RUIMTES.map((r) => (
                <button key={r} type='button' role='radio' aria-checked={ruimte === r} data-hulp-vrij='keuze' data-bea-slotkeuze={r} onClick={() => { if (!dirty || window.confirm(tr('Незбережені зміни буде втрачено. Перейти?', 'Niet-opgeslagen wijzigingen gaan verloren. Doorgaan?'))) setRuimte(r); }}>
                  {r === 'prive' ? <User aria-hidden='true' /> : <ShieldCheck aria-hidden='true' />}<span>{r === 'prive' ? tr('Приватний слот', 'Privéslot') : tr('Технічний слот', 'Technisch slot')}</span>
                </button>
              ))}
            </div>
          </div>
        </header>
        <div className='ag2-matrix'>
          {stand && !stand.ingesteld[ruimte] ? (
            <p className='bea-erfenis' role='status' data-bea-erfenis={ruimte}>
              <Eye size={16} aria-hidden='true' />
              <span>{tr('Матрицю для цього слота ще не збережено: діють старі дозволи «Що може ШІ» на кожному оглядачі', 'De matrix voor dit slot is nog niet opgeslagen: de oude toestemmingen «Wat mag de AI» per browser gelden')}
                {stand.erfenis[ruimte].length ? ` (${stand.erfenis[ruimte].map((c) => (uk ? CAP_INFO[c].uk[0] : CAP_INFO[c].nl[0])).join(', ')})` : tr(' (жодного)', ' (geen)')}. {tr('Позначте потрібне й натисніть «Зберегти» — відтоді керує ця матриця.', 'Vink aan wat nodig is en klik «Opslaan» — vanaf dan beslist deze matrix.')}</span>
            </p>
          ) : null}
          <div className='bea-snel' role='group' aria-label={tr('Швидкі набори для всіх агентів', 'Snelle sets voor alle agenten')}>
            <span className='ag2-noot'>{tr('Швидко для всіх агентів:', 'Snel voor alle agenten:')}</span>
            <button type='button' className='eo-knop' disabled={!!bezig} data-bea-snel='alles' onClick={() => setBevestigAlles(true)}><LockOpen aria-hidden='true' />{tr(SNEL_SETS.alles.uk, SNEL_SETS.alles.nl)}</button>
            <button type='button' className='eo-knop' disabled={!!bezig} data-bea-snel='lezen' onClick={() => void snel('lezen')}><Eye aria-hidden='true' />{tr(SNEL_SETS.lezen.uk, SNEL_SETS.lezen.nl)}</button>
            <button type='button' className='eo-knop is-gevaar' disabled={!!bezig} data-bea-snel='niets' onClick={() => void snel('niets')}><Lock aria-hidden='true' />{tr(SNEL_SETS.niets.uk, SNEL_SETS.niets.nl)}</button>
          </div>
          {bevestigAlles ? (
            <div className='bea-waarschuwing' role='alertdialog' aria-label={tr('Підтвердження', 'Bevestiging')} data-bea-waarschuwing='alles'>
              <AlertTriangle aria-hidden='true' />
              <p>{ruimte === 'technisch'
                ? tr('Усі агенти зможуть читати, відкривати вкладки й групи, натискати, робити знімки, читати консоль, запускати глибоку діагностику й виконувати скрипти в технічних вкладках. Сервер попросить підтвердити вхід.', 'Alle agenten kunnen lezen, tabbladen en groepen openen, klikken, schermafdrukken maken, de console lezen, diepe diagnose draaien en scripts uitvoeren in technische tabbladen. De server vraagt een bevestiging van de aanmelding.')
                : tr('Усі агенти зможуть читати, відкривати вкладки й групи, натискати, робити знімки й читати консоль на ваших сторінках та обраних сайтах ШІ (із живою кольоровою підсвіткою кожної дії). Сервер попросить підтвердити вхід.', 'Alle agenten kunnen lezen, tabbladen en groepen openen, klikken, schermafdrukken maken en de console lezen op uw pagina’s en gekozen AI-sites (met live gekleurde markering van elke actie). De server vraagt een bevestiging van de aanmelding.')}</p>
              <div className='eo-knoppen'>
                <button type='button' className='eo-knop is-hoofd' onClick={alleenMens(() => void snel('alles'))} data-bea-snel-ok='1'><Check aria-hidden='true' />{tr('Так, дозволити все', 'Ja, alles toestaan')}</button>
                <button type='button' className='eo-knop' onClick={() => setBevestigAlles(false)}>{tr('Скасувати', 'Annuleren')}</button>
              </div>
            </div>
          ) : null}

          {kaart ? (
            <label className='eo-veld bea-kolomkeuze'>
              <span>{tr('Показати стовпчик', 'Kolom tonen')} <HulpVraag k='browser.matrix.kolom' uk={uk} label={tr('Стовпчик агента', 'Kolom van de agent')} /></span>
              <select data-hulp='browser.matrix.kolom' value={kolom} onChange={(e) => setKolom(e.target.value as MatrixAgent)} data-bea-kolomkeuze='1'>
                {MATRIX_AGENTEN.map((a) => {
                  const ag = stand?.agenten.find((x) => x.slug === a);
                  return <option key={a} value={a}>{a === MATRIX_AGENT_ALLE ? tr('Усі агенти — типово для решти', 'Alle agenten — standaard voor de rest') : `${ag?.naam ?? a} — ${ag?.verbonden ? tr('підключено', 'gekoppeld') : tr('не підключено', 'niet gekoppeld')}`}</option>;
                })}
              </select>
            </label>
          ) : null}
          {kaart ? (
            <div className='bea-tabel-wrap'>
              <div className='ag2-matrix-groepen' data-bea-groepen={kolom}>
                <small className='hub-meta'>{tr('Для:', 'Voor:')} <b>{agentNaam(kolom)}</b></small>
                {(['veilig', 'gevaarlijk'] as const).map((g) => {
                  const aan = groepAllesAan(g);
                  return (
                    <button key={g} type='button' className='eo-knop' disabled={!!bezig} data-bea-groep={g} data-bea-groep-aan={aan ? 'ja' : 'nee'} onClick={() => zetGroep(g, !aan)}>
                      {aan ? <Ban aria-hidden='true' /> : <ShieldCheck aria-hidden='true' />}
                      {g === 'veilig'
                        ? (aan ? tr('Безпечні: зняти всі', 'Veilige: alles intrekken') : tr('Безпечні: дозволити всі', 'Veilige: alles toestaan'))
                        : (aan ? tr('Небезпечні: зняти всі', 'Gevaarlijke: alles intrekken') : tr('Небезпечні: дозволити всі', 'Gevaarlijke: alles toestaan'))}
                    </button>
                  );
                })}
                <button type='button' className='eo-knop' disabled={!!bezig} data-bea-groep='alles' data-bea-groep-aan={groepAllesAan('alles') ? 'ja' : 'nee'} onClick={() => zetGroep('alles', !groepAllesAan('alles'))}>
                  {groepAllesAan('alles') ? <Ban aria-hidden='true' /> : <ShieldCheck aria-hidden='true' />}
                  {groepAllesAan('alles') ? tr('Усе зняти', 'Alles intrekken') : tr('Усе дозволити', 'Alles toestaan')}
                </button>
                <small className='hub-meta'>{tr('Зміни діють після «Зберегти».', 'Wijzigingen gelden na «Opslaan».')}</small>
              </div>
              <table className='bea-tabel' data-bea-tabel={ruimte} data-bea-kolom={kolom}>
                <thead>
                  <tr>
                    <th scope='col'>{tr('Можливість', 'Mogelijkheid')}</th>
                    {MATRIX_AGENTEN.map((a) => {
                      const ag = stand?.agenten.find((x) => x.slug === a);
                      return (
                        <th key={a} scope='col' data-bea-agent={a} className={[ag?.verbonden ? 'is-verbonden' : '', a === kolom ? 'is-gekozen' : ''].filter(Boolean).join(' ') || undefined}>
                          <span className='bea-agent-naam'>{a === MATRIX_AGENT_ALLE ? tr('усі', 'alle') : ag?.naam ?? a}</span>
                          {a !== MATRIX_AGENT_ALLE ? <small className='bea-agent-stand'>{ag?.verbonden ? tr('підключено', 'gekoppeld') : tr('не підключено', 'niet gekoppeld')}</small> : <small className='bea-agent-stand'>{tr('типово для решти', 'standaard voor de rest')}</small>}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {caps.map((c) => (
                    <tr key={c} data-bea-cap={c} className={CAP_INFO[c].gevaarlijk ? 'is-gevaarlijk' : ''}>
                      <th scope='row'>
                        <span className='bea-cap-naam'>{uk ? CAP_INFO[c].uk[0] : CAP_INFO[c].nl[0]} <HulpVraag k={`browser.matrix.${kort(c)}`} uk={uk} label={uk ? CAP_INFO[c].uk[0] : CAP_INFO[c].nl[0]} /></span>
                        <small className='bea-cap-uitleg'>{uk ? CAP_INFO[c].uk[1] : CAP_INFO[c].nl[1]}</small>
                      </th>
                      {MATRIX_AGENTEN.map((a) => (
                        <td key={a} data-bea-cel={`${a}:${c}`} className={a === kolom ? 'is-gekozen' : undefined}>
                          <label className='bea-cel'>
                            <input type='checkbox' data-hulp={`browser.matrix.${kort(c)}`} checked={kaart[a].has(c)} disabled={!!bezig} onChange={(e) => zet(a, c, e.target.checked)}
                              aria-label={`${uk ? CAP_INFO[c].uk[0] : CAP_INFO[c].nl[0]} — ${agentNaam(a)}`} />
                            <span className='bea-vink' aria-hidden='true'>
                              {!kaart[a].has(c) ? <Ban size={14} /> : CAP_INFO[c].gevaarlijk && inst && !inst.zonderBevestiging ? <Hand size={14} /> : <ShieldCheck size={14} />}
                            </span>
                          </label>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className='hub-meta ag2-legenda' data-bea-legenda='1'>
                <span><Ban size={13} aria-hidden='true' /> {tr('заборонено', 'verboden')}</span>
                <span><ShieldCheck size={13} aria-hidden='true' /> {tr('дозволено', 'toegestaan')}</span>
                <span><Hand size={13} aria-hidden='true' /> {tr('дозволено, але кожна небезпечна дія спершу чекає вашого підтвердження (якщо нижче не ввімкнено «Без підтвердження»)', 'toegestaan, maar elke gevaarlijke stap vraagt eerst uw bevestiging (tenzij «Zonder bevestiging» hieronder aan staat)')}</span>
              </p>
            </div>
          ) : <p className='hub-meta'>{tr('Завантаження…', 'Laden…')}</p>}

          {inst ? (
            <div className='bea-instellingen'>
              <label className='bea-schakel'>
                <button type='button' role='switch' aria-checked={inst.zonderBevestiging} data-hulp='browser.matrix.zonder-bevestiging' data-bea-schakel='zonder-bevestiging' disabled={!!bezig} className={`hub-toggle${inst.zonderBevestiging ? ' is-aan' : ''}`} onClick={() => setInst({ ...inst, zonderBevestiging: !inst.zonderBevestiging })} aria-label={tr('Без підтвердження кожної дії', 'Zonder bevestiging per actie')} />
                <span>{tr('Дії без підтвердження кожного кроку (клік/введення, знімок екрана, діагностика, скрипти)', 'Acties zonder bevestiging per stap (klikken/typen, schermafdruk, diagnose, scripts)')}</span>
                <HulpVraag k='browser.matrix.zonder-bevestiging' uk={uk} label={tr('Без підтвердження', 'Zonder bevestiging')} />
              </label>
              <label className='bea-schakel'>
                <button type='button' role='switch' aria-checked={inst.devtoolsNamen} data-hulp='browser.matrix.devtools-namen' data-bea-schakel='devtools-namen' disabled={!!bezig} className={`hub-toggle${inst.devtoolsNamen ? ' is-aan' : ''}`} onClick={() => setInst({ ...inst, devtoolsNamen: !inst.devtoolsNamen })} aria-label={tr('Назви як у chrome-devtools-mcp', 'Namen zoals chrome-devtools-mcp')} />
                <span>{tr('Показувати агентам також назви як у chrome-devtools-mcp (navigate_page, take_snapshot, click, fill, evaluate_script…)', 'Agenten ook de namen van chrome-devtools-mcp tonen (navigate_page, take_snapshot, click, fill, evaluate_script…)')}</span>
                <HulpVraag k='browser.matrix.devtools-namen' uk={uk} label={tr('Назви devtools', 'Devtools-namen')} />
              </label>
            </div>
          ) : null}
          <div className='eo-knoppen bea-opslaan'>
            <button type='submit' className='eo-knop is-hoofd' disabled={!dirty || !!bezig} aria-busy={bezig === 'opslaan' || undefined} data-bea-opslaan='1' onClick={alleenMens(() => void opslaan())}>
              <Save aria-hidden='true' />{bezig === 'opslaan' ? tr('Зберігаю…', 'Opslaan…') : tr('Зберегти', 'Opslaan')}
            </button>
            {dirty ? <small className='hub-meta'>{tr('Є незбережені зміни. Розширення прав попросить підтвердити вхід; звуження — ні.', 'Er zijn niet-opgeslagen wijzigingen. Ruimer vraagt een bevestiging van de aanmelding; strenger niet.')}</small> : null}
            <button type='button' className='eo-knop' disabled={!!bezig} onClick={() => void laden()} aria-label={tr('Оновити', 'Verversen')}><RefreshCw aria-hidden='true' />{tr('Оновити', 'Verversen')}</button>
          </div>
          {melding ? <p className={`eo-melding${melding.ok ? ' is-ok' : ''}`} role={melding.ok ? 'status' : 'alert'} data-bea-melding={melding.ok ? 'ok' : 'fout'}>{melding.tekst}</p> : null}
        </div>
      </section>

      {/* ---------------------------------------------------------------- 2b. ketting + technische sessiedelegatie */}
      {stand && stand.keten.length ? (
        <Keten
          tr={tr}
          uk={uk}
          stand={stand}
          techProfiel={techProfiel}
          bezig={bezig}
          onActiveerTech={activeerTechVoorAgent}
        />
      ) : null}

      {/* ---------------------------------------------------------------- 3. weigeringen & actielogboek */}
      <section className='ag-blok' aria-labelledby='bea-weig-kop' data-ag-blok='browser-weigeringen' data-bea-weigeringen={stand?.weigeringen.length ?? 0}>
        <header className='ag-blok-kop'>
          <h3 className='ag-blok-titel' id='bea-weig-kop'><ShieldOff aria-hidden='true' /> {tr('Журнал дій та останні відмови агентам', 'Actielogboek en laatste weigeringen aan agenten')}</h3>
          <p className='ag-blok-uitleg'>{tr('Тут видно кожну дію та кожну зупинку агента в оглядачі — хто звертався, до якої сторінки, у якому слоті та що саме треба увімкнути.', 'Hier ziet u elke actie en elke weigering van een agent in de browser — wie het vroeg, op welke pagina, in welk slot en wat er nodig is.')}</p>
          {stand && (stand.weigeringen.length > 0 || serverActies.length > 0 || lokaleActies.length > 0) ? (
            <div className='ag-knoppen'>
              <div className='ag2-slotkeuze' role='radiogroup' aria-label={tr('Режим журналу', 'Logboekweergave')}>
                <button type='button' role='radio' aria-checked={logWeergave === 'weigeringen'} data-hulp-vrij='keuze' data-bea-logkeuze='weigeringen' onClick={() => setLogWeergave('weigeringen')}>
                  <ShieldOff size={15} aria-hidden='true' /><span>{tr(`Відмови (${stand.weigeringen.length})`, `Weigeringen (${stand.weigeringen.length})`)}</span>
                </button>
                <button type='button' role='radio' aria-checked={logWeergave === 'acties'} data-hulp-vrij='keuze' data-bea-logkeuze='acties' onClick={() => { setLogWeergave('acties'); void laadLokaleLog(); }}>
                  <Activity size={15} aria-hidden='true' /><span>{tr(`Усі дії (${serverActies.length || lokaleActies.length})`, `Alle acties (${serverActies.length || lokaleActies.length})`)}</span>
                </button>
              </div>
            </div>
          ) : null}
        </header>

        {logWeergave === 'weigeringen' ? (
          stand && stand.weigeringen.length ? (
            <ul className='bea-weig-lijst'>
              {stand.weigeringen.map((w, i) => (
                <li key={`${w.at}-${i}`} className={w.opgelost ? 'is-opgelost' : undefined} data-bea-weigering={w.code}>
                  <time dateTime={new Date(w.at).toISOString()}>{datumTijd(w.at, uk)}</time>
                  <b>{w.agent}</b>
                  <span className='bea-weig-meta'>
                    {w.ruimte ? (
                      <span className={`ag-badge ${w.ruimte === 'technisch' ? 'ag-warn' : 'ag-off'}`}>
                        {w.ruimte === 'technisch' ? tr('Технічний слот', 'Technisch slot') : tr('Приватний слот', 'Privéslot')}
                      </span>
                    ) : null}
                    {uk && w.titelUk ? <strong>{w.titelUk}</strong> : !uk && w.titelNl ? <strong>{w.titelNl}</strong> : null}
                    {w.tool ? <code>{w.tool}</code> : null}
                    {w.doel ? <code className='bea-weig-doel'>{w.doel}</code> : null}
                    <span className='bea-weig-code'>{w.code}</span>
                    {w.opgelost ? <span className='ag-badge ag-ok' data-bea-opgelost='1'><Check size={12} aria-hidden='true' /> {tr('Вже вирішено', 'Al opgelost')}</span> : null}
                  </span>
                  <span className='bea-weig-tekst'>
                    <span>{uk ? w.uk : w.nl}</span>
                    {!w.opgelost ? (
                      <button
                        type='button'
                        className='eo-actie'
                        data-bea-herstel={w.code}
                        onClick={() => {
                          const doelRuimte: AiRuimte = w.ruimte === 'technisch' ? 'technisch' : 'prive';
                          setRuimte(doelRuimte);
                          const elId = w.code === 'EXTENSIE_CAP' || w.code === 'EXTENSIE_AGENT' ? 'bea-matrix-kop' : `bea-slot-${doelRuimte}`;
                          document.getElementById(elId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }}
                      >
                        {w.code === 'EXTENSIE_CAP' || w.code === 'EXTENSIE_AGENT'
                          ? tr('Перейти до матриці слота', 'Naar matrix van dit slot')
                          : tr('Перейти до налаштування слота', 'Naar instellingen van dit slot')}
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className='ag-leeg' data-bea-geen-weigeringen='1'>{tr('Жодної відмови останнім часом.', 'Geen weigering de laatste tijd.')}</p>
        ) : (
          (serverActies.length > 0 || lokaleActies.length > 0) ? (
            <ul className='bea-actie-lijst' data-bea-acties='1'>
              {(serverActies.length > 0 ? serverActies : lokaleActies.map((l): BrowserActieRegel => ({
                at: l.at,
                ruimte: l.ruimte === 'technisch' ? 'technisch' : 'prive',
                agent: l.agent || l.slug || 'ШІ',
                slug: agentSlugUitNaam(l.slug) ?? null,
                tool: l.type,
                type: l.type,
                titelUk: l.type,
                titelNl: l.type,
                doel: l.doel ?? null,
                ok: l.ok,
                code: l.code ?? null,
                fout: l.fout ?? null,
              }))).map((a, idx) => {
                const status = a.ok ? 'uitgevoerd' : 'geweigerd';
                return (
                <li key={`${a.at}-${a.type}-${idx}`} className={`bea-actie-rij is-${status}`} data-bea-actie={status}>
                  <time dateTime={new Date(a.at).toISOString()}>{datumTijd(a.at, uk)}</time>
                  <b>{a.agent}</b>
                  <span className={`ag-badge ${a.ok ? 'ag-ok' : 'ag-off'}`}>
                    {a.ok ? tr('виконано', 'uitgevoerd') : tr('відмова', 'geweigerd')}
                  </span>
                  <span className='bea-actie-wat'>
                    <strong>{uk ? a.titelUk : a.titelNl}</strong> <code>{a.type}</code>
                    {a.ruimte ? <small> · {a.ruimte === 'technisch' ? tr('технічний слот', 'technisch slot') : tr('приватний слот', 'privéslot')}</small> : null}
                    {a.doel ? <> · <code>{a.doel}</code></> : null}
                  </span>
                  {a.fout ? <small className='bea-actie-fout'>{a.code ? `${a.code}: ` : ''}{a.fout}</small> : null}
                </li>
                );
              })}
            </ul>
          ) : <p className='ag-leeg'>{tr('Жодної дії в оглядачі ще не зафіксовано.', 'Nog geen browseracties geregistreerd.')}</p>
        )}
      </section>

      {/* ---------------------------------------------------------------- 3b. kleur per agent & ingebouwde AI van Chrome (Варіант Б) */}
      {verenigd ? (
        <>
          <AgentKleuren tr={tr} blok />
          <LokaleAiPaneel
            tr={tr}
            keuze={t.lokaal?.lokaleAi ?? null}
            extVersie={t.lokaal?.versie ?? live.prive.versie ?? ''}
            extId={t.lokaal?.extensieId ?? t.extensieId ?? ''}
            compact
          />
        </>
      ) : null}

      {/* ---------------------------------------------------------------- 4. voor agenten */}
      <section className='ag-blok' aria-labelledby='bea-ag-kop' data-ag-blok='browser-uitleg'>
        <header className='ag-blok-kop'>
          <h3 className='ag-blok-titel' id='bea-ag-kop'><Bot aria-hidden='true' /> {tr('Як агент працює з оглядачем', 'Hoe een agent met de browser werkt')}</h3>
          <p className='ag-blok-uitleg'>{tr('Чотири принципи прозорої роботи ШІ у вашому оглядачі без жодних дій наосліп.', 'Vier principes voor transparant AI-werk in uw browser zonder blinde acties.')}</p>
        </header>
        <ol className='ag2-stappen'>
          <li>{tr('Підключіть агента та дозвольте йому групу «Оглядач» у приватній або технічній частині, а в матриці вище позначте конкретні можливості.', 'Koppel de agent, sta hem de groep «Browser» toe in het privé- of technische deel en vink in de matrix hierboven de gewenste mogelijkheden aan.')}</li>
          <li>{tr('Відкрийте потрібний слот на обраний строк (від 15 хвилин до року або «без обмеження») і оберіть сторінки простору чи зовнішні сайти ШІ.', 'Open het gewenste slot voor de gekozen termijn (van 15 minuten tot een jaar of «onbeperkt») en kies de pagina’s van uw ruimte of externe AI-sites.')}</li>
          <li>{tr('Кожна дія агента ілюструється на екрані в реальному часі його власним кольором: світіння країв вікна, рух вказівника з підписом агента, підсвітка елемента, хвиля кліку та напрямок прокрутки.', 'Elke actie van een agent wordt realtime op het scherm getoond in zijn eigen kleur: vensterrand, bewegende aanwijzer met agentnaam, elementkader, klikgolf en scrollrichting.')}</li>
          <li>{tr('Агенти можуть організовувати вкладки у кольорові групи Chrome (browser_tab_group) і читати діагностичний журнал дій та відмов (browser_action_log), щоб самостійно знаходити причину збою.', 'Agenten kunnen tabbladen bundelen in gekleurde Chrome-groepen (browser_tab_group) en het diagnostische actielogboek lezen (browser_action_log) om zelf de oorzaak van een fout te vinden.')}</li>
        </ol>
        <p className='hub-meta'>{tr('Повний опис із прикладами викликів: docs/agenten/BROWSER-VIA-CONNECTOR.md у пакеті сайту. Адреса цього екрана, яку агент отримує в кожній відмові: ', 'Volledige beschrijving met voorbeeldaanroepen: docs/agenten/BROWSER-VIA-CONNECTOR.md in het sitepakket. Het adres van dit scherm, dat de agent in elke weigering krijgt: ')}<code>{BROWSER_BEHEER_URL}</code></p>
      </section>
    </div>
  );
}

// ================================================================== ketting per agent («що ще має бути дозволено»)
const titelVan = (intern: string, uk: boolean) => { const o = V2_OPTIES.find((x) => x.intern === intern); return o ? (uk ? o.uk[0] : o.nl[0]) : intern; };
function Keten({
  tr, uk, stand, techProfiel, bezig, onActiveerTech,
}: {
  tr: Tr; uk: boolean; stand: MatrixStand; techProfiel: boolean; bezig: string;
  onActiveerTech: (slug: string, naam: string) => Promise<void>;
}) {
  const bron = stand.keten[0]?.bron ?? 'site';
  const ontbrekendeTech = stand.techDelegatie?.actief
    ? stand.techDelegatie.agenten.filter((a) => !a.toegestaan)
    : [];

  return (
    <section className='ag-blok' aria-labelledby='bea-keten-kop' data-ag-blok='browser-keten' data-bea-keten={bron}>
      <header className='ag-blok-kop'>
        <h3 className='ag-blok-titel' id='bea-keten-kop'><ShieldCheck aria-hidden='true' /> {tr('Що ще має бути дозволено', 'Wat er verder nog toegestaan moet zijn')}</h3>
        <p className='ag-blok-uitleg'>{tr('Окрім матриці, агентові потрібні права з’єднувача, політика ШІ та делегування технічного сеансу — тут видно, чого бракує кожному.', 'Naast de matrix heeft een agent verbindingsrechten, het AI-beleid en sessiemachtiging nodig — hier ziet u wat elk mist.')}</p>
        {bron !== 'site' ? (
          <div className='ag-knoppen'>
            <a className='ag-knop ag2-link-knop' href='https://admin.tarasevych.com/ai' data-bea-beleid-link='1'>{tr('Відкрити «Доступ ШІ»', 'Open «AI-toegang»')}</a>
          </div>
        ) : null}
      </header>

      {ontbrekendeTech.length > 0 ? (
        <div className='bea-waarschuwing bea-tech-delegatie' role='status' data-bea-tech-delegatie={ontbrekendeTech.length}>
          <AlertTriangle aria-hidden='true' />
          <div>
            <p>
              <b>{tr('Технічний сеанс ще не делеговано підключеним агентам:', 'Technische sessie nog niet gemachtigd voor gekoppelde agenten:')}</b>{' '}
              {tr('навіть за відкритого технічного слота ці агенти бачать лише приватний контур (саме через це виникає відмова AI_NIET_TOEGESTAAN або EXTENSIE_HOST на admin.*). Дозвольте технічний простір одним натиском:', 'ook bij een geopend technisch slot zien deze agenten alleen de privéruimte (daardoor ontstaat AI_NIET_TOEGESTAAN of EXTENSIE_HOST op admin.*). Sta de technische ruimte met één klik toe:')}
            </p>
            <div className='eo-knoppen'>
              {ontbrekendeTech.map((a) => (
                <button
                  key={a.slug}
                  type='button'
                  className='eo-knop is-hoofd'
                  disabled={!!bezig}
                  data-bea-activeer-tech={a.slug}
                  onClick={alleenMens(() => void onActiveerTech(a.slug, a.naam))}
                >
                  <ShieldCheck size={15} aria-hidden='true' />
                  {bezig === `tech:${a.slug}`
                    ? tr(`Вмикаю для ${a.naam}…`, `Inschakelen voor ${a.naam}…`)
                    : tr(`Дозволити технічний простір для ${a.naam}`, `Technische ruimte toestaan voor ${a.naam}`)}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <p className='ag2-noot'>{bron === 'ondertekend'
        ? tr('Діє ваша підписана політика ШІ (admin → «Доступ ШІ»): вона визначає, які інструменти оглядача бачить кожен агент. Змінити політику можна там із підтвердженням ключем доступу.', 'Uw ondertekende AI-beleid geldt (admin → «AI-toegang»): dat bepaalt welke browserhulpmiddelen elke agent ziet. Wijzigen kan daar met passkey-bevestiging.')
        : bron === 'ongeldig'
          ? tr('Підписану політику ШІ не вдалося перевірити — усі дії ШІ заблоковано, доки ви її не виправите (admin → «Доступ ШІ»).', 'Het ondertekende AI-beleid kon niet worden gecontroleerd — alle AI-acties zijn geblokkeerd tot u het herstelt (admin → «AI-toegang»).')
          : tr('Ризикові інструменти оглядача (клік, введення, знімок екрана, діагностика, скрипти) на сайті типово вимкнені. Збереження матриці вмикає їх саме для дозволених можливостей: «з підтвердженням» або, з перемикачем вище, без нього.', 'Riskante browserhulpmiddelen (klikken, typen, schermafdruk, diagnose, scripts) staan op de site standaard uit. Opslaan van de matrix zet ze aan voor precies de toegestane mogelijkheden: «met bevestiging» of, met de schakelaar hierboven, zonder.')}</p>
      <ul className='bea-keten-lijst'>
        {stand.keten.map((a) => {
          const kanten = a.kanten.filter((k) => k.kant === 'gebruiker' || techProfiel);
          const uit = [...new Set(kanten.flatMap((k) => k.uit))];
          const delegatie = stand.techDelegatie?.agenten.find((x) => x.slug === a.slug);
          return (
            <li key={a.slug} data-bea-keten-agent={a.slug}>
              <b className='bea-keten-naam'>{a.naam}</b>
              <div>
                <small className='bea-keten-kop'>{tr('З’єднувач (права)', 'Verbinder (rechten)')}</small>
                {kanten.map((k) => (
                  <span key={k.kant} className='bea-keten-regel' data-bea-keten-rechten={`${k.kant}:${k.rechten ?? 'geen'}`}>
                    {k.kant === 'gebruiker' ? tr('приватно', 'privé') : tr('технічно', 'technisch')}: {k.rechten === null ? tr('не підключено через адресу агента', 'niet gekoppeld via het agentadres') : `${k.rechten}/${k.totaal}`}
                  </span>
                ))}
                {techProfiel && delegatie ? (
                  <span className='bea-keten-regel'>
                    {tr('технічний сеанс: ', 'technische sessie: ')}
                    <b>{delegatie.toegestaan ? tr('делеговано', 'gemachtigd') : tr('не делеговано', 'niet gemachtigd')}</b>
                  </span>
                ) : null}
              </div>
              <div>
                <small className='bea-keten-kop'>{tr('Вимкнено режимом', 'Uit door de modus')}</small>
                {uit.length ? <span className='bea-keten-uit' data-bea-keten-uit={uit.length}>{uit.map((t) => titelVan(t, uk)).join(', ')}</span> : <span className='hub-meta'>{tr('нічого', 'niets')}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      <p className='ag2-noot'>{tr('Права з’єднувача кожного агента змінюються у досьє агента («Агенти та огляд → Керувати → Дозволи») або в «Масові дозволи з’єднувачів».', 'De verbindingsrechten van elke agent wijzigt u in het agentdossier («Agenten en overzicht → Beheren → Rechten») of bij «Bulkrechten verbinders».')}</p>
    </section>
  );
}

// ================================================================== één slot: stand + termijn + openen/blokkeren + live domeinen
function SlotKaart({ tr, uk, ruimte, live, nu, stand, techProfiel, techActief: actief, naarExtensie, naLaden }: {
  tr: Tr; uk: boolean; ruimte: AiRuimte; live: ExtensieLive; nu: number; stand: MatrixStand | null; techProfiel: boolean; techActief: boolean; naarExtensie?: () => void; naLaden: () => Promise<void>;
}) {
  const termijnen = termijnenVoorRuimte(ruimte);
  const [termijn, setTermijn] = useState<TermijnId>(ruimte === 'technisch' ? 'tech-einde' : '30d');
  const eigenToegestaan = ruimte === 'prive' ? [...PRIVE_HOSTS] : [...ADMIN_HOSTS_TOEGESTAAN];
  const alleToegestaan = ruimte === 'prive' ? [...PRIVE_HOSTS, ...AI_SITE_HOSTS] : [...ADMIN_HOSTS_TOEGESTAAN];
  const [domeinen, setDomeinen] = useState<string[]>(() => (
    live.ontgrendeling?.domeinen?.length
      ? live.ontgrendeling.domeinen.filter((h) => alleToegestaan.includes(h))
      : ruimte === 'prive' ? [...PRIVE_HOSTS] : [...ADMIN_HOSTS_STANDAARD]
  ));
  const [bezig, setBezig] = useState<'' | 'open' | 'dicht' | 'domeinen'>('');
  const [stap, setStap] = useState('');
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string; weigering?: Weigering } | null>(null);
  const staat: ExtensieStaat = live.staat === 'onbekend' ? 'vergrendeld' : live.staat;
  const o = live.ontgrendeling;
  const open = (staat === 'ontgrendeld' || staat === 'agent') && !!o;

  // Синхронізуємо вибрані сторінки з чинним розблокуванням, щоб 10/11 активних піддоменів ніколи не скидалися до 4 типових.
  const actieveDomeinenSleutel = open && o ? `${o.gid}:${o.domeinen.slice().sort().join(',')}` : '';
  useEffect(() => {
    if (!open || !o?.domeinen?.length) return;
    setDomeinen(o.domeinen.filter((h) => alleToegestaan.includes(h)));
  }, [actieveDomeinenSleutel]); // eslint-disable-line react-hooks/exhaustive-deps

  const rest = o ? Math.max(0, o.eind - (nu + live.scheef)) : 0;
  const gekozen = termijnen.find((x) => x.id === termijn) ?? termijnen[0];
  const kan = live.heeftBrowser && !!live.agentId && (ruimte === 'prive' || (techProfiel && actief));
  const domeinenGewijzigd = open && !!o && domeinen.slice().sort().join(',') !== o.domeinen.slice().sort().join(',');
  const aiRecht = live.extensie?.aiSitesRecht === true;
  const gekozenAiSites = ruimte === 'prive' ? domeinen.filter((h) => isAiSiteHost(h)) : [];
  const priveBeleidPlafond = ruimte === 'prive' && live.rechtPrive && live.rechtPrive.maxDagen < PRIVE_MAX_DAGEN ? live.rechtPrive.maxDagen : null;
  const vereistUpdate098 = !!(live.agent?.vereist098 || (live.versie && vergelijkVersie(live.versie, EXTENSIE_VERSIE_098) < 0));

  const wisselHost = (h: string, aan: boolean) => {
    setDomeinen((prev) => (aan ? [...new Set([...prev, h])] : prev.filter((x) => x !== h)));
  };

  const doeOpen = async () => {
    if (!live.agentId || bezig) return;
    setBezig('open'); setMelding(null);
    const r = ruimte === 'prive'
      ? await ontgrendelenPrive({ agentId: live.agentId, dagen: 1, domeinen, lokaal: o?.lokaal ?? false, termijn })
      : await ontgrendelen({ agentId: live.agentId, minuten: 60, domeinen, lokaal: o?.lokaal ?? false, termijn }, (s) => setStap(s));
    setBezig(''); setStap('');
    if (r.ok) {
      const gekaptTekst = r.gekapt
        ? tr(' Доступ відкрито, але політика вашого облікового запису обмежила максимальний строк (змініть межу в розділі «Доступи»).', ' Toegang geopend, maar het beleid van uw account begrensde de maximale termijn (wijzig de grens bij «Toegang»).')
        : '';
      setMelding({ ok: true, tekst: `${tr('Доступ відкрито.', 'Toegang open.')}${gekaptTekst}` });
    } else {
      setMelding({ ok: false, tekst: uk ? r.weigering.uk : r.weigering.nl, weigering: r.weigering });
    }
    void naLaden();
  };

  const doeDomeinen = async () => {
    if (!live.agentId || bezig || !domeinen.length) return;
    setBezig('domeinen'); setMelding(null);
    const r = await domeinenBijwerken(live.agentId, ruimte, domeinen);
    setBezig('');
    setMelding(r.ok
      ? { ok: true, tekst: tr('Перелік дозволених сторінок оновлено й перепідписано без зміни строку.', 'De lijst met toegestane pagina’s is bijgewerkt en opnieuw ondertekend zonder de termijn te wijzigen.') }
      : { ok: false, tekst: uk ? r.weigering.uk : r.weigering.nl, weigering: r.weigering });
    void naLaden();
  };

  const doeDicht = async () => {
    if (!live.agentId || bezig) return;
    setBezig('dicht'); setMelding(null);
    const r = await intrekken(live.agentId, o?.gid || undefined);
    setBezig('');
    setMelding(r.ok ? { ok: true, tekst: tr('Заблоковано.', 'Vergrendeld.') } : { ok: false, tekst: uk ? r.weigering.uk : r.weigering.nl, weigering: r.weigering });
    void naLaden();
  };

  return (
    <article className={`eo bea-slot ag2-slot is-${staat}`} data-bea-slot={ruimte} data-eo-staat={staat} aria-labelledby={`bea-slot-${ruimte}`}>
      <h3 className='ag2-slot-titel' id={`bea-slot-${ruimte}`}>{ruimte === 'prive' ? <User aria-hidden='true' /> : <ShieldCheck aria-hidden='true' />} {ruimte === 'prive' ? tr('Приватний слот — ваші сторінки та сайти ШІ', 'Privéslot — uw pagina’s en AI-sites') : tr('Технічний слот — адміністрування', 'Technisch slot — beheer')}</h3>
      <div className={`eo-kaart is-${staat}`} role='status' aria-live='polite'>
        <span className='eo-icoon' aria-hidden='true'>{staat === 'agent' ? <Bot /> : open ? <LockOpen /> : <Lock />}</span>
        <div className='eo-kaart-tekst'>
          <b>{uk ? STAAT_TEKST[staat][0] : STAAT_TEKST[staat][1]}</b>
          {open && o ? <span className='eo-rest' data-bea-rest='1'>{(() => {
            const datum = datumTijd(o.eind - live.scheef, uk);
            const w = eindeWeergave(o.eindeSoort, { uk: `ще ${restLang(rest, true)} · до ${datum}`, nl: `nog ${restLang(rest, false)} · tot ${datum}` }, datum);
            return `${uk ? w.uk : w.nl}${o.overleeftActivatie ? tr(' · переживає активацію', ' · overleeft de activering') : ''}`;
          })()}</span> : null}
          {open && o ? <span className='eo-meta'>{o.caps.map((c) => (uk ? CAP_INFO[c]?.uk[0] : CAP_INFO[c]?.nl[0]) ?? c).join(', ')} · {o.domeinen.join(', ')}</span> : null}
          {!live.heeftBrowser ? <span className='eo-meta'>{tr('У цьому слоті ще не підключено розширення.', 'In dit slot is nog geen extensie gekoppeld.')} {naarExtensie ? <button type='button' className='eo-actie' onClick={naarExtensie} data-bea-naar-extensie={ruimte}>{tr('Підключити', 'Koppelen')}</button> : null}</span> : null}
          {!live.online && live.heeftBrowser ? <span className='eo-meta'>{tr('Розширення зараз не з’єднане із сервером.', 'De extensie is nu niet met de server verbonden.')}</span> : null}
          {live.ai.verbonden ? <span className='eo-meta' data-bea-ai='1'>{tr('Працює зараз: ', 'Nu actief: ')}{live.ai.agenten.map((a) => a.naam).join(', ')}</span> : null}
        </div>
      </div>

      {vereistUpdate098 && live.heeftBrowser ? (
        <p className='eo-meta bea-update-letop' role='status' data-bea-vereist-098='1'>
          <AlertTriangle size={15} aria-hidden='true' />
          <span>{tr(`Підключене розширення має версію ${live.versie || 'старішу за 0.9.8'}. Оновіть його до v${EXTENSIE_VERSIE_098}, щоб працювали дії на зовнішніх сайтах ШІ, групи вкладок та піддомен crm.tarasevych.com.`, `De gekoppelde extensie heeft versie ${live.versie || 'ouder dan 0.9.8'}. Werk bij naar v${EXTENSIE_VERSIE_098} voor acties op externe AI-sites, tabbladgroepen en crm.tarasevych.com.`)}</span>
        </p>
      ) : null}

      {priveBeleidPlafond !== null ? (
        <p className='pk-grens' data-bea-beleid-grens={priveBeleidPlafond}>
          {tr(`Політика вашого облікового запису зараз обмежує максимальний строк до ${priveBeleidPlafond} дн. `, `Het beleid van uw account begrenst de maximale termijn nu op ${priveBeleidPlafond} dagen. `)}
          <a href='#toegang'>{tr('Зняти обмеження в «Доступи»', 'Grens verruimen bij «Toegang»')}</a>
        </p>
      ) : null}

      {ruimte === 'technisch' && !techProfiel ? <p className='eo-meta'>{tr('У вашого облікового запису немає технічного профілю — технічний слот недоступний.', 'Uw account heeft geen technisch profiel — het technische slot bestaat niet.')}</p> : null}
      {ruimte === 'technisch' && techProfiel && !actief ? (
        <p className='eo-meta bea-tech-regel'>
          <span>{tr('Технічний профіль не активний у цій вкладці. Активуйте його, щоб відкрити технічний слот — і пам’ятайте: кожен технічний інструмент вимагає активного профілю, навіть якщо розблокування триває довше.', 'Het technische profiel is in dit tabblad niet actief. Activeer het om het technische slot te openen — en onthoud: elk technisch hulpmiddel eist een actief profiel, ook als de ontgrendeling langer loopt.')}</span>
          <button type='button' className='eo-actie' onClick={() => openTechVenster('activeren')} data-bea-tech-aan='1'><ShieldCheck size={16} aria-hidden='true' />{tr('Активувати', 'Activeren')}</button>
        </p>
      ) : null}
      {kan ? (
        <form className='eo-form' onSubmit={(e) => { e.preventDefault(); alleenMens(() => void doeOpen())(e); }} data-bea-form={ruimte}>
          <label className='eo-veld'>
            <span>{tr('Строк', 'Termijn')} <HulpVraag k='browser.matrix.termijn' uk={uk} label={tr('Строк', 'Termijn')} /></span>
            <select data-hulp='browser.matrix.termijn' value={termijn} disabled={!!bezig} onChange={(e) => setTermijn(e.target.value as TermijnId)} data-bea-termijn={ruimte}>
              {termijnen.map((x) => <option key={x.id} value={x.id}>{uk ? x.uk : x.nl}</option>)}
            </select>
            <small data-bea-termijn-risico='1'>{uk ? gekozen.risico.uk : gekozen.risico.nl}{ruimte === 'technisch' && gekozen.soort !== 'tech-einde' ? tr(' Переживає кінець активації; технічні інструменти працюють лише з активним профілем.', ' Overleeft het einde van de activering; technische hulpmiddelen werken alleen met een actief profiel.') : ''}</small>
          </label>
          <details className='bea-domeinen' open={domeinenGewijzigd || gekozenAiSites.length > 0 || undefined}>
            <summary>
              {tr('Сторінки', 'Pagina’s')} ({domeinen.length})
              {ruimte === 'prive' && gekozenAiSites.length > 0 ? ` · ${tr(`сайтів ШІ: ${gekozenAiSites.length}`, `AI-sites: ${gekozenAiSites.length}`)}` : ''}
              {' '}<HulpVraag k='browser.matrix.domeinen' uk={uk} label={tr('Сторінки', 'Pagina’s')} />
            </summary>
            <div className='eo-domeinen'>
              {eigenToegestaan.map((h) => (
                <HostSchakelaar key={h} host={h} uk={uk} aan={domeinen.includes(h)} disabled={!!bezig}
                  onChange={(aan) => wisselHost(h, aan)}
                  uitleg={tr('Увімкнено — ця сторінка входить у доступ цього слота на обраний строк. Вимкнено — розширення її не торкається.', 'Aan — deze pagina valt onder de toegang van dit slot voor de gekozen termijn. Uit — de extensie raakt ze niet aan.')}
                  hulp='browser.matrix.domeinen' data={{ 'data-bea-domein': `${ruimte}:${h}` }} />
              ))}
            </div>
            {ruimte === 'prive' ? (
              <div className='bea-ai-sites-groep' data-bea-ai-sites='1'>
                <div className='bea-ai-sites-kop'>
                  <strong><Globe size={15} aria-hidden='true' /> {tr('Зовнішні сайти ШІ (дії за матрицею прав)', 'Externe AI-sites (acties volgens rechtenmatrix)')} <HulpVraag k='extensie.prive.ai-sites' uk={uk} label={tr('Зовнішні сайти ШІ', 'Externe AI-sites')} /></strong>
                  {aiRecht ? (
                    <span className='ag-badge ag-ok' data-bea-ai-recht='ja'><CheckCircle2 size={12} aria-hidden='true' /> {tr('Дозвіл Chrome надано', 'Chrome-recht verleend')}</span>
                  ) : (
                    <button type='button' className='eo-actie' onClick={() => void openAiSitesOpties(live.extensie?.extensieId)} data-bea-ai-recht-knop='1'>
                      {tr('Надати дозвіл Chrome для сайтів ШІ', 'Chrome-recht voor AI-sites verlenen')}
                    </button>
                  )}
                </div>
                <small className='bea-ai-sites-uitleg'>
                  {tr('Увімкніть потрібні сайти ШІ, щоб дозволені матрицею агенти могли читати, відкривати вкладки, натискати й вводити там текст із живою кольоровою ілюстрацією дій.', 'Zet de gewenste AI-sites aan zodat door de matrix toegestane agenten daar kunnen lezen, tabbladen openen, klikken en typen met live gekleurde actie-illustratie.')}
                </small>
                <div className='eo-domeinen'>
                  {AI_SITE_HOSTS.map((h) => (
                    <HostSchakelaar key={h} host={h} uk={uk} aan={domeinen.includes(h)} disabled={!!bezig}
                      onChange={(aan) => wisselHost(h, aan)}
                      uitleg={tr('Увімкнено — агенти зможуть виконувати на цьому сайті дії, дозволені матрицею прав, із живою підсвіткою на екрані.', 'Aan — agenten kunnen op deze site de door de rechtenmatrix toegestane acties uitvoeren, met live markering op het scherm.')}
                      hulp='extensie.prive.ai-sites' data={{ 'data-bea-domein': `prive:${h}`, 'data-bea-ai-site': h }} />
                  ))}
                </div>
              </div>
            ) : null}
          </details>
          <div className='eo-knoppen'>
            <button type='submit' className='eo-knop is-hoofd' disabled={!!bezig || !domeinen.length} aria-busy={bezig === 'open' || undefined} data-bea-open={ruimte} onClick={alleenMens(() => undefined)}>
              <KeyRound aria-hidden='true' />{bezig === 'open' ? (stap === 'passkey' ? tr('Підтвердіть ключ доступу…', 'Bevestig de passkey…') : tr('Відкриваю…', 'Openen…')) : open ? tr('Відкрити заново на цей строк', 'Opnieuw openen voor deze termijn') : ruimte === 'technisch' ? tr('Розблокувати ключем доступу', 'Ontgrendelen met passkey') : tr('Відкрити доступ', 'Toegang openen')}
            </button>
            {domeinenGewijzigd ? (
              <button type='button' className='eo-knop' disabled={!!bezig || !domeinen.length} aria-busy={bezig === 'domeinen' || undefined} data-bea-domeinen-opslaan={ruimte} onClick={alleenMens(() => void doeDomeinen())}>
                <Save aria-hidden='true' />{bezig === 'domeinen' ? tr('Оновлюю сторінки…', 'Pagina’s bijwerken…') : tr('Оновити сторінки без зміни строку', 'Pagina’s bijwerken zonder termijnwissel')}
              </button>
            ) : null}
            {open ? <button type='button' className='eo-knop is-gevaar' disabled={!!bezig} onClick={() => void doeDicht()} data-bea-dicht={ruimte}><Lock aria-hidden='true' />{tr('Заблокувати', 'Blokkeren')}</button> : null}
          </div>
        </form>
      ) : null}
      {melding ? (melding.ok ? <p className='eo-melding is-ok' role='status'>{melding.tekst}</p> : (
        <div className='eo-weigering' role='alert' data-eo-weigering={melding.weigering?.code}><ShieldOff aria-hidden='true' /><p>{melding.tekst}</p>
          {melding.weigering?.actie ? <a className='eo-actie' href={melding.weigering.actie.url}>{uk ? melding.weigering.actie.uk : melding.weigering.actie.nl}</a> : null}</div>
      )) : null}
      {stand ? <p className='eo-meta' data-bea-ingesteld={stand.ingesteld[ruimte] ? '1' : '0'}>{stand.ingesteld[ruimte] ? tr('Матриця для цього слота збережена — вона вирішує, що може кожен агент.', 'De matrix voor dit slot is opgeslagen — zij beslist wat elke agent mag.') : tr('Матриця ще не збережена: діють старі дозволи на кожному оглядачі.', 'De matrix is nog niet opgeslagen: de oude toestemmingen per browser gelden.')}</p> : null}
    </article>
  );
}
