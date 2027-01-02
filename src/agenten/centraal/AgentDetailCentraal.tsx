// Повноцінне робоче середовище керування окремим підключеним агентом із 15 обов'язковими розділами (AGENTEN-001, Розділ 7).
// Volledige beheeromgeving per afzonderlijke AI-agent met alle 15 canonieke beheersecties.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  ExternalLink,
  Fingerprint,
  Info,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Wrench,
  Zap,
} from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody } from '../../agenten-gegevens';
import { canonicalNavigationUrl } from '../../canoniek-navigatie';
import type { Tr } from '../../mcp-ui';
import Merk from '../../merk/Merk';
import AgentVerbinden from '../AgentVerbinden';
import AgentKleuren from '../AgentKleuren';
import VaardighedenBeheer from '../VaardighedenBeheer';
import BevestigingenPaneel from '../../ai-bevestiging/BevestigingenPaneel';
import { ondertekenAgentBeleidInPlaats } from '../beleid-ondertekenen';
import { openTechVenster, techVernieuwen } from '../../tech/tech-opslag';
import { ruimtesVernieuwen, wissel } from '../../tech/ruimtes/ruimtes-opslag';
import { AgentInstellingen, standVanAgent, type AgentStand } from '../../connector-v2/ConnectorsTab';
import { WEIGER_UITLEG, type DiagnoseBlokkade } from '../../../shared/ai-toegang-diagnose';
import { STANDAARD } from '../../../shared/connector-v2/rechten';
import MogelijkhedenRegisterPaneel from './MogelijkhedenRegisterPaneel';
import AgentToegangPaneel from './AgentToegangPaneel';
import { activeerTechMetModus, ModusKiezenNodig, MODUS_KIEZEN_TEKST, TOEGANG_PANEEL_ANKER } from '../toegang-activeren';
import { agentUrl, v2Agent, type AgentSlug } from '../../../shared/connector-v2/agenten';
import {
  AGENT_BEHEER_SECTIES,
  AGENT_ICOON_KEUZES,
  AGENT_KLEUREN,
  AGENT_KLEUR_LABELS,
  KENNIS_AFDELINGEN,
  KENNIS_AFDELING_LABELS,
  type AgentBeheerSectieId,
  type AgentKennisToegang,
  type AgentKleur,
  type AgentKlantProfiel,
  type AgentMeldingenInstellingen,
  type AiAgentInstellingen,
  type AiAutomatiseringStroom,
  type AiSamenwerkingSessie,
  type KennisAfdeling,
} from '../../../shared/agenten-systeem-model';

interface AgentDossier {
  ruimte: 'prive' | 'technisch';
  basis: {
    slug: AgentSlug;
    naam: string;
    connectorAdres: string;
    paginaAdres: string;
    klantProfiel: AgentKlantProfiel;
  };
  instellingen: AiAgentInstellingen;
  v2Staat: AgentStand | null;
  zichtbareTools: Array<{ name: string; title: string; description: string; readOnly: boolean }>;
  diensten: Array<{
    id: string;
    uk: string;
    nl: string;
    verbonden: boolean;
    detail: string;
    aantalMogelijkheden: number;
    toegestaanVoorAgent: boolean;
  }>;
  kennis: {
    toegang: AgentKennisToegang;
    bronnen: Array<{ sleutel: string; afdeling: KennisAfdeling; titelUk: string; titelNl: string; bronPad: string; versie: number; ingebouwd: boolean }>;
  };
  vaardigheden: {
    aantalIngebouwd: number;
    aantalEigen: number;
    gekoppeld: Array<{ id: string; titelUk: string; titelNl: string; versie: string; bron: 'systeem' | 'eigen' }>;
  };
  geheugen: Array<{ id: string; sleutel: string; soort: string; titel: string; bronDienst: string; vastgepind: boolean; bijgewerktOp: string }>;
  ruimtes: {
    actieveRuimte: 'prive' | 'technisch';
    technischBeschikbaar: boolean;
    gekoppeldeWerkruimtes: Array<{ id: string; naam: string; beschrijving: string; omgeving: string }>;
  };
  taken: {
    doorlopend: Array<{ taakSleutel: string; titel: string; status: string; prioriteit: string; huidigeAgent: string; bijgewerktOp: string }>;
    samenwerking: AiSamenwerkingSessie[];
    automatiseringStromen: AiAutomatiseringStroom[];
  };
  meldingen: {
    openGoedkeuringen: Array<{ id: string; tool: string; createdAt: string }>;
    recenteMeldingen: Array<{ id: string; kanaal: string; prioriteit: string; status: string; titel: string; aangemaaktOp: string }>;
  };
  journaal: {
    pagina: number;
    limiet: number;
    items: Array<{ id: string; actie: string; resultaat: string; tijd: string; hulpmiddel: string; reden: string; ruimte: string }>;
  };
}

export default function AgentDetailCentraal({
  tr,
  slug,
  terug,
  naarSectie,
  sectieProp,
  versie = 0,
}: {
  tr: Tr;
  slug: AgentSlug;
  terug: () => void;
  naarSectie?: (sectie: string) => void;
  sectieProp?: AgentBeheerSectieId;
  versie?: number;
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const info = v2Agent(slug);
  const sectie: AgentBeheerSectieId = sectieProp ?? 'basis';
  const [dossier, setDossier] = useState<AgentDossier | null>(null);
  const verzoek = useRef(0);
  const [laden, setLaden] = useState(true);
  const [laadFout, setLaadFout] = useState(false);
  const [journaalPagina, setJournaalPagina] = useState(1);
  const [zoekTool, setZoekTool] = useState('');
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string } | null>(null);

  // Поля редагування налаштувань агента (розділ 15)
  const [weergaveNaam, setWeergaveNaam] = useState('');
  const [icoonId, setIcoonId] = useState('');
  const [beschrijving, setBeschrijving] = useState('');
  const [kleur, setKleur] = useState<AgentKleur>('standaard');
  const [systeemInstructie, setSysteemInstructie] = useState('');
  const [pauzeReden, setPauzeReden] = useState('');

  const laad = useCallback(async (jPag = journaalPagina) => {
    const volgnummer = ++verzoek.current;
    setLaden(true);
    setLaadFout(false);
    try {
      // Стан і перелік інструментів мають походити з однієї перевірки.
      const dosAntw = await api.post('/api/owner/agenten-systeem/agent/dossier', {
        ...sessionBody(),
        agent: slug,
        journaalPagina: jPag,
        journaalLimiet: 20,
        taal: uk ? 'uk' : 'nl',
      });
      if (volgnummer !== verzoek.current) return;
      const dosRes = dosAntw.data as AgentDossier;
      if (dosRes.basis.slug !== slug || dosRes.v2Staat?.slug !== slug) throw new Error('DOSSIER_ONGELDIG');
      setDossier(dosRes);
      setWeergaveNaam(dosRes.instellingen.weergaveNaam);
      setIcoonId(dosRes.instellingen.icoonId);
      setBeschrijving(dosRes.instellingen.beschrijving);
      setKleur(dosRes.instellingen.kleur);
      setSysteemInstructie(dosRes.instellingen.systeemInstructie);
      setPauzeReden(dosRes.instellingen.gepauzeerdReden);
    } catch {
      if (volgnummer !== verzoek.current) return;
      setDossier(null);
      setLaadFout(true);
    } finally {
      if (volgnummer === verzoek.current) setLaden(false);
    }
  }, [slug, journaalPagina, uk]);

  useEffect(() => {
    void laad(journaalPagina);
    return () => { verzoek.current++; };
  }, [laad, journaalPagina, versie]);

  const opslaanActie = async (actie: string, payload: Record<string, unknown>, succesTekst: string) => {
    setBezig(true);
    setMelding(null);
    try {
      await api.post('/api/owner/agenten-systeem/agent/actie', {
        ...sessionBody(),
        agent: slug,
        actie,
        ...payload,
      });
      setMelding({ ok: true, tekst: succesTekst });
      await laad(journaalPagina);
    } catch (e) {
      setMelding({ ok: false, tekst: String((e as Error)?.message || 'ACTIE_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const v2Stand = dossier?.v2Staat;
  const diagnose = v2Stand?.diagnose;
  const wareStand = v2Stand ? standVanAgent(v2Stand) : null;
  const inst = dossier?.instellingen;
  const verlopen = !!inst?.toegangVerlooptOp && Date.parse(inst.toegangVerlooptOp) <= Date.now();
  const gekoppeld = diagnose?.connectionGranted.verbonden === true;
  const uitleg = diagnose?.denialCode ? WEIGER_UITLEG[diagnose.denialCode]?.[uk ? 'uk' : 'nl'] : null;
  const zonderVerbinding = wareStand?.verbonden
    ? tr('Старе підключення до сервера не дає списку інструментів для цієї адреси MCP.', 'De oude serververbinding biedt geen lijst voor dit MCP-adres.')
    : tr('Підключення ще немає. Увійдіть і підтвердьте вибрані дозволи.', 'Nog niet gekoppeld. Meld u aan en bevestig de gekozen rechten.');
  const titelNaam = inst?.weergaveNaam || info.naam;
  const gekozenMerk = inst?.icoonId || slug;
  const taal: 'uk' | 'nl' = uk ? 'uk' : 'nl';
  const adminAiUrl = canonicalNavigationUrl('admin', 'ai', taal) || 'https://admin.tarasevych.com/ai';
  const githubKoppelUrl = canonicalNavigationUrl('github', 'accounts', taal) || 'https://github.tarasevych.com/accounts';
  const doelSleutels = useMemo(
    () => v2Stand?.voorkeur?.sleutels ?? v2Stand?.actief?.sleutels ?? STANDAARD(),
    [v2Stand?.actief?.sleutels, v2Stand?.voorkeur?.sleutels],
  );
  const wilBeheer = Boolean(
    diagnose && (
      diagnose.connectionGranted.beheer > 0 ||
      diagnose.connectionGranted.kanten.includes('beheer') ||
      v2Stand?.voorkeur?.kanten.includes('beheer') ||
      v2Stand?.actief?.kanten.includes('beheer')
    ),
  );
  const dienstActief = diagnose?.aiServiceState === 'eigen' || diagnose?.aiServiceState === 'gedeeld';
  const beleidOk = Boolean(
    diagnose &&
      (diagnose.aiPolicyState === 'toegestaan' || diagnose.aiPolicyState === 'niet-ingesteld') &&
      diagnose.aiPolicyBlockedCount === 0,
  );

  const voerGereedheidActieUit = async (fn: () => Promise<string>) => {
    setBezig(true);
    setMelding(null);
    try {
      const tekst = await fn();
      await Promise.all([
        techVernieuwen().catch(() => undefined),
        ruimtesVernieuwen().catch(() => undefined),
        laad(journaalPagina),
      ]);
      setMelding({ ok: true, tekst });
    } catch (e) {
      if (e instanceof ModusKiezenNodig) { setMelding({ ok: false, tekst: MODUS_KIEZEN_TEKST[uk ? 'uk' : 'nl'] }); return; }
      const code = String((e as Error)?.message || 'ACTIE_FOUT');
      setMelding({
        ok: false,
        tekst: /STEP_UP|NotAllowedError/i.test(code)
          ? tr('Підтвердження ключем доступу скасовано — стан не змінено.', 'Passkey-bevestiging geannuleerd — de staat is niet gewijzigd.')
          : code,
      });
    } finally {
      setBezig(false);
    }
  };

  const activeerTechDelegatieNu = () =>
    voerGereedheidActieUit(async () => {
      // EENHEID-004: de gekozen modus (of de bewaarde regels) — nooit meer de stille standaard van de server.
      await activeerTechMetModus(slug, {
        ...(diagnose?.connectionGranted.grantId ? { verbindingId: diagnose.connectionGranted.grantId } : {}),
        naam: info.naam,
      });
      return tr(
        `Технічне делегування для ${titelNaam} увімкнено за обраним вами режимом доступу — технічні інструменти вже доступні.`,
        `Technische delegatie voor ${titelNaam} ingeschakeld volgens de door u gekozen toegangsmodus — technische hulpmiddelen zijn nu beschikbaar.`,
      );
    });

  const pasVoorkeurNuToe = () =>
    voerGereedheidActieUit(async () => {
      const r = await api.post('/api/owner/connector-v2/toepassen', { ...sessionBody(), agent: slug });
      return tr(
        `Збережені дозволи застосовано до активного підключення (${r.data?.bijgewerkt ?? 1}).`,
        `Opgeslagen rechten toegepast op de actieve koppeling (${r.data?.bijgewerkt ?? 1}).`,
      );
    });

  const zetAiDienstNuAan = () =>
    voerGereedheidActieUit(async () => {
      await api.post('/api/owner/connector-v2/activeer-tech', {
        ...sessionBody(),
        agent: slug,
        actie: 'dienst-eigen',
      });
      return tr(
        'Службу «Підключення ШІ» увімкнено у технічному просторі даних власника.',
        'Dienst «AI-koppelingen» is ingeschakeld in de technische gegevensruimte van de eigenaar.',
      );
    });

  const hervatTechSessieNu = () =>
    voerGereedheidActieUit(async () => {
      await wissel('technisch');
      return tr('Технічний сеанс власника відновлено з паузи.', 'Technische sessie van de eigenaar hervat uit pauze.');
    });

  const ondertekenBeleidNu = () =>
    voerGereedheidActieUit(async () => {
      const pol = await ondertekenAgentBeleidInPlaats({
        slug,
        naam: info.naam,
        sleutels: doelSleutels,
        lang: taal,
      });
      return tr(
        `Політику «Доступ ШІ» підписано ключем доступу${pol.getekend ? ` (версія ${pol.seq})` : ''}.`,
        `Beleid «AI-toegang» ondertekend met Passkey${pol.getekend ? ` (versie ${pol.seq})` : ''}.`,
      );
    });

  const renderBlokkadeActie = (b: DiagnoseBlokkade) => {
    const lbl = b.actieLabel[taal];
    switch (b.actie) {
      case 'zet_ai_sessie_toegang':
        return (
          <button
            type='button'
            className='acs-knop acs-knop-primair'
            disabled={bezig}
            data-blokkade-actie={b.actie}
            onClick={() => void activeerTechDelegatieNu()}
          >
            <Zap size={14} aria-hidden='true' />
            <span>{lbl}</span>
          </button>
        );
      case 'pas_voorkeur_toe':
        return (
          <button
            type='button'
            className='acs-knop acs-knop-primair'
            disabled={bezig}
            data-blokkade-actie={b.actie}
            onClick={() => void pasVoorkeurNuToe()}
          >
            <Check size={14} aria-hidden='true' />
            <span>{lbl}</span>
          </button>
        );
      case 'zet_ai_dienst_aan':
        return (
          <button
            type='button'
            className='acs-knop acs-knop-primair'
            disabled={bezig}
            data-blokkade-actie={b.actie}
            onClick={() => void zetAiDienstNuAan()}
          >
            <Wrench size={14} aria-hidden='true' />
            <span>{lbl}</span>
          </button>
        );
      case 'open_ai_beleid':
        return (
          <div className='acs-knoppen-rij'>
            {diagnose?.eigenaar && diagnose.aiPolicyState !== 'ongeldig' ? (
              <button
                type='button'
                className='acs-knop acs-knop-primair'
                disabled={bezig}
                data-blokkade-actie='onderteken_ai_beleid'
                onClick={() => void ondertekenBeleidNu()}
              >
                <Fingerprint size={14} aria-hidden='true' />
                <span>{tr('Підписати на місці ключем доступу', 'Ter plaatse met Passkey ondertekenen')}</span>
              </button>
            ) : null}
            <a className='acs-knop' href={b.url || adminAiUrl} data-blokkade-actie={b.actie}>
              <span>{lbl}</span>
              <ExternalLink size={13} aria-hidden='true' />
            </a>
          </div>
        );
      case 'open_ai_schakelaars':
        return (
          <a className='acs-knop acs-knop-primair' href={`#agent/${slug}/rechten`} data-blokkade-actie={b.actie}>
            <span>{lbl}</span>
          </a>
        );
      case 'koppel_github':
        return (
          <a className='acs-knop acs-knop-primair' href={b.url || githubKoppelUrl} data-blokkade-actie={b.actie}>
            <span>{lbl}</span>
            <ExternalLink size={13} aria-hidden='true' />
          </a>
        );
      case 'start_tech_sessie':
        return (
          <button
            type='button'
            className='acs-knop acs-knop-primair'
            disabled={bezig}
            data-blokkade-actie={b.actie}
            onClick={() => openTechVenster('activeren')}
          >
            <Wrench size={14} aria-hidden='true' />
            <span>{lbl}</span>
          </button>
        );
      case 'hervat_tech_sessie':
        return (
          <button
            type='button'
            className='acs-knop acs-knop-primair'
            disabled={bezig}
            data-blokkade-actie={b.actie}
            onClick={() => void hervatTechSessieNu()}
          >
            <Play size={14} aria-hidden='true' />
            <span>{lbl}</span>
          </button>
        );
      case 'ontvries_ai_dienst':
      case 'aanmelden_site':
        return (
          <a className='acs-knop acs-knop-primair' href={b.url || '/'} data-blokkade-actie={b.actie}>
            <span>{lbl}</span>
          </a>
        );
      default:
        return null;
    }
  };

  const wisselKennisAfdeling = (afd: KennisAfdeling) => {
    if (!inst) return;
    const nieuw: AgentKennisToegang = { ...inst.kennisToegang, [afd]: !inst.kennisToegang[afd] };
    void opslaanActie(
      'opslaan',
      { kennisToegang: nieuw },
      tr('Матрицю доступу агента до знань збережено.', 'Kennistoegang voor deze agent opgeslagen.'),
    );
  };

  const wisselDienstToegang = (dienstId: string) => {
    if (!inst || !dossier) return;
    const alleIds = dossier.diensten.map((d) => d.id);
    const basis = inst.toegestaneDiensten.length === 0 ? alleIds : [...inst.toegestaneDiensten];
    const nieuw = basis.includes(dienstId) ? basis.filter((x) => x !== dienstId) : [...basis, dienstId];
    const normaliseer = nieuw.length === alleIds.length ? [] : nieuw;
    void opslaanActie(
      'opslaan',
      { toegestaneDiensten: normaliseer },
      tr('Перелік дозволених служб агента оновлено на сервері.', 'Toegestane diensten van de agent op de server bijgewerkt.'),
    );
  };

  const wisselWerkruimte = (wid: string) => {
    if (!inst) return;
    const nieuw = inst.werkruimteIds.includes(wid)
      ? inst.werkruimteIds.filter((x) => x !== wid)
      : [...inst.werkruimteIds, wid];
    void opslaanActie(
      'opslaan',
      { werkruimteIds: nieuw },
      tr('Прив’язку ізольованого простору збережено.', 'Koppeling met werkruimte opgeslagen.'),
    );
  };

  const wisselMeldingRegel = (veld: keyof AgentMeldingenInstellingen) => {
    if (!inst) return;
    const nieuw: AgentMeldingenInstellingen = { ...inst.meldingenInstellingen, [veld]: !inst.meldingenInstellingen[veld] };
    void opslaanActie(
      'opslaan',
      { meldingenInstellingen: nieuw },
      tr('Правила сповіщень агента збережено.', 'Meldingsvoorkeuren van de agent opgeslagen.'),
    );
  };

  const trekAlleVerbindingenIn = async () => {
    setBezig(true);
    setMelding(null);
    try {
      await api.post('/api/owner/connector-v2/intrekken', { ...sessionBody(), agent: slug });
      setMelding({ ok: true, tekst: tr(`Усі активні підключення ${titelNaam} відкликано.`, `Alle actieve koppelingen van ${titelNaam} zijn ingetrokken.`) });
      await laad(journaalPagina);
    } catch (e) {
      setMelding({ ok: false, tekst: String((e as Error)?.message || 'INTREKKEN_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const gefilterdeTools = useMemo(() => {
    const lijst = gekoppeld ? dossier?.zichtbareTools ?? [] : [];
    const q = zoekTool.trim().toLowerCase();
    if (!q) return lijst;
    return lijst.filter((t) => `${t.name} ${t.title} ${t.description}`.toLowerCase().includes(q));
  }, [dossier?.zichtbareTools, gekoppeld, zoekTool]);

  const actieveSectieMeta = AGENT_BEHEER_SECTIES.find((s) => s.id === sectie) ?? AGENT_BEHEER_SECTIES[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }} data-acs-agent-detail={slug} aria-busy={laden}>
      {/* Верхня картка паспорта агента зі швидкими діями */}
      <section className='acs-kaart'>
        <div className='acs-kaart-kop'>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <button type='button' className='acs-knop acs-knop-klein' onClick={terug} data-acs-terug='1'>
              <ArrowLeft size={14} aria-hidden='true' />
              <span>{tr('До всіх агентів', 'Naar alle agenten')}</span>
            </button>
            <Merk merk={gekozenMerk} naam={titelNaam} maat={38} />
            <div>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>{titelNaam}</span>
                {inst?.weergaveNaam ? <small className='acs-pil'>{info.naam}</small> : null}
                {laden || !wareStand ? (
                  <span className='acs-pil' role='status'>{laden ? tr('Перевіряємо…', 'Controleren…') : tr('Стан невідомий', 'Status onbekend')}</span>
                ) : inst?.gepauzeerd ? (
                  <span className='acs-pil acs-pil-warn'>{tr('Призупинено', 'Gepauzeerd')}</span>
                ) : verlopen ? (
                  <span className='acs-pil acs-pil-warn'>{tr('Строк доступу минув', 'Toegang verlopen')}</span>
                ) : (
                  <span className={`acs-pil${wareStand.code === 'v2' ? ' acs-pil-ok' : ''}`}>{uk ? wareStand.uk : wareStand.nl}</span>
                )}
              </h2>
              <p>
                <code>{agentUrl(slug)}</code>
                {inst?.beschrijving ? ` · ${inst.beschrijving}` : ''}
              </p>
            </div>
          </div>

          <div className='acs-knoppen-rij'>
            {wareStand && sectie !== 'verbinding' && (!gekoppeld || wareStand.alleenOud || wareStand.code === 'wacht') ? (
              <a className='acs-knop acs-knop-primair' href={`#agent/${slug}/verbinding`}>
                {wareStand.verbonden ? tr('Перепідключити', 'Opnieuw koppelen') : tr(`Підключити ${titelNaam}`, `${titelNaam} koppelen`)}
              </a>
            ) : null}
            {dossier && sectie !== 'staat' ? (
              <a className='acs-knop' href={`#agent/${slug}/staat`}>{tr('Стан доступу', 'Toegangsstatus')}</a>
            ) : null}
            {inst?.gepauzeerd ? (
              <button
                type='button'
                className='acs-knop acs-knop-primair'
                disabled={bezig || laden}
                data-agent-hervat={slug}
                onClick={() => void opslaanActie('hervat', {}, tr(`Роботу ${titelNaam} відновлено.`, `${titelNaam} is hervat.`))}
              >
                <Play size={14} aria-hidden='true' />
                <span>{tr('Відновити роботу', 'Agent hervatten')}</span>
              </button>
            ) : (
              <button
                type='button'
                className='acs-knop'
                disabled={bezig || laden || !inst}
                data-agent-pauzeer={slug}
                onClick={() => void opslaanActie('pauzeer', { gepauzeerdReden: pauzeReden }, tr(`Роботу ${titelNaam} тимчасово призупинено.`, `${titelNaam} is tijdelijk gepauzeerd.`))}
              >
                <Pause size={14} aria-hidden='true' />
                <span>{tr('Призупинити', 'Pauzeren')}</span>
              </button>
            )}
            <button type='button' className='acs-knop' disabled={bezig || laden} onClick={() => void laad(journaalPagina)}>
              <RefreshCw size={14} aria-hidden='true' />
              <span>{tr('Оновити стан', 'Vernieuwen')}</span>
            </button>
          </div>
        </div>

        {laadFout ? (
          <div className='acs-melding acs-melding-fout' role='alert'>
            {tr('Не вдалося перевірити підключення. Натисніть «Оновити стан», щоб спробувати ще раз.', 'Kan de verbinding niet controleren. Klik op «Vernieuwen» om het opnieuw te proberen.')}
          </div>
        ) : null}
        {melding ? (
          <div className={`acs-melding ${melding.ok ? 'acs-melding-ok' : 'acs-melding-fout'}`} role='status'>
            {melding.ok ? <Check size={16} aria-hidden='true' /> : <ShieldAlert size={16} aria-hidden='true' />}
            <span>{melding.tekst}</span>
          </div>
        ) : null}
      </section>

      {/* Вміст вибраного розділу (усі 15 розділів керуються через канонічне меню «Положення якорів») */}
      <section className='acs-kaart' data-agent-sectie-paneel={sectie}>
        <header className='acs-kaart-kop'>
          <div>
            <h3>{actieveSectieMeta.nummer}. {uk ? actieveSectieMeta.uk : actieveSectieMeta.nl}</h3>
            <p>{uk ? actieveSectieMeta.doelUk : actieveSectieMeta.doelNl}</p>
          </div>
        </header>

            {/* 1. Основні відомості */}
            {sectie === 'basis' && dossier ? (
              <div className='acs-form-raster'>
                <div className='acs-rij'>
                  <strong>{tr('Постачальник та ідентифікатор', 'Aanbieder en kenmerk')}</strong>
                  <p className='acs-agent-uitleg'>{dossier.basis.klantProfiel.aanbieder} · <code>{slug}</code></p>
                  <small>{tr('Персональна адреса MCP:', 'Persoonlijk MCP-adres:')} <code>{dossier.basis.connectorAdres}</code></small>
                </div>
                <div className='acs-rij'>
                  <strong>{tr('Підтримувані способи підключення', 'Ondersteunde koppelwijzen')}</strong>
                  <div className='acs-knoppen-rij'>
                    {dossier.basis.klantProfiel.ondersteundeMethoden.map((m) => {
                      const methodeLabels: Record<string, [string, string]> = {
                        oauth_pkce_web: ['OAuth 2.1 PKCE (вебоглядач)', 'OAuth 2.1 PKCE (webbrowser)'],
                        oauth_pkce_lokaal: ['OAuth 2.1 PKCE (настільна програма)', 'OAuth 2.1 PKCE (bureaublad)'],
                        mcp_streamable_http: ['Потоковий з’єднувач MCP (HTTP)', 'MCP Streamable HTTP'],
                        handmatig_config: ['Файл налаштувань клієнта', 'Configuratiebestand'],
                        bearer_token: ['Персональний ключ доступу', 'Persoonlijke toegangssleutel'],
                        pc_agent_ws: ['Місцева програма ПК', 'Lokale pc-toepassing'],
                        browser_extensie: ['Розширення оглядача', 'Browserextensie'],
                        externe_mcp: ['Зовнішній сервер MCP', 'Externe MCP-server'],
                      };
                      const paar = methodeLabels[m];
                      return (
                        <span key={m} className='acs-pil'>{paar ? tr(paar[0], paar[1]) : m}</span>
                      );
                    })}
                  </div>
                </div>
                <div className='acs-rij' style={{ gridColumn: '1 / -1' }}>
                  <strong>{tr('Що підтримує цей клієнт ШІ', 'Wat deze AI-klant ondersteunt')}</strong>
                  <p className='acs-agent-uitleg'>{uk ? dossier.basis.klantProfiel.watKanUk : dossier.basis.klantProfiel.watKanNl}</p>
                </div>
                <div className='acs-rij' data-agent-koppelingskenmerken={slug} style={{ gridColumn: '1 / -1' }}>
                  <strong className='acs-rij-titel'>
                    <Info size={16} aria-hidden='true' />
                    <span>{tr('Особливості підключення клієнта та керування правами', 'Koppelingskenmerken en rechtenbeheer')}</span>
                  </strong>
                  <p className='acs-agent-uitleg'>{uk ? dossier.basis.klantProfiel.beperkingUk : dossier.basis.klantProfiel.beperkingNl}</p>
                </div>
              </div>
            ) : null}

            {/* 2. Підключення */}
            {sectie === 'verbinding' ? (
              <div className='acs-lijst'>
                <AgentVerbinden tr={tr} slug={slug} />
                {v2Stand && v2Stand.koppelingen.length > 0 ? (
                  <div className='acs-rij'>
                    <strong>{tr(`Активні підключення OAuth 2.1 (${v2Stand.koppelingen.length})`, `Actieve OAuth 2.1-koppelingen (${v2Stand.koppelingen.length})`)}</strong>
                    {v2Stand.koppelingen.map((k) => (
                      <div key={k.id} className='acs-schakel-rij'>
                        <div>
                          <b>{k.clientName}</b> · <span className='acs-pil'>{tr(`${k.sleutels.length} прав`, `${k.sleutels.length} rechten`)}</span>
                        </div>
                        <small>{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString(uk ? 'uk-UA' : 'nl-BE') : tr('ще не викликався', 'nog niet gebruikt')}</small>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 3. Стан */}
            {sectie === 'staat' && dossier ? (
              <div className='acs-lijst'>
                {/* EENHEID-004: Єдина панель «Доступ агента» — перше, що бачить власник (якір #agent/<slug>/toegang). */}
                {diagnose?.eigenaar ? (
                  <AgentToegangPaneel tr={tr} slug={slug} naam={titelNaam} grantId={diagnose.connectionGranted.grantId ?? null} beleidSleutels={doelSleutels} onGewijzigd={() => void laad(journaalPagina)} />
                ) : null}
                <div className='acs-form-raster'>
                  <div className='acs-rij'>
                    <strong>{tr('Підключення MCP', 'MCP-verbinding')}</strong>
                    <p className='acs-agent-uitleg'>
                      {!diagnose
                        ? tr('Дані перевірки недоступні.', 'Geen controlegegevens beschikbaar.')
                        : !gekoppeld ? zonderVerbinding
                        : tr(`Підключення підтверджено. Надано дозволів — ${diagnose.connectionGranted.totaal}.`, `Koppeling bevestigd. Aantal verleende rechten — ${diagnose.connectionGranted.totaal}.`)}
                    </p>
                    {inst?.gepauzeerd && (
                      <p className='acs-agent-uitleg'>{tr('Роботу призупинено.', 'De agent is gepauzeerd.')} {inst.gepauzeerdReden}</p>
                    )}
                  </div>
                  <div className='acs-rij'>
                    <strong>{tr('Строк дії доступу', 'Geldigheidstermijn')}</strong>
                    <p className='acs-agent-uitleg'>
                      {inst?.toegangVerlooptOp
                        ? `${verlopen ? tr('Строк минув', 'Verlopen op') : tr('Діє до', 'Geldig tot')} ${new Date(inst.toegangVerlooptOp).toLocaleString(uk ? 'uk-UA' : 'nl-BE')}`
                        : tr('Додаткового обмеження часу не встановлено.', 'Geen extra tijdslimiet ingesteld.')}
                    </p>
                  </div>
                  <div className='acs-rij' data-agent-zichtbaar-echt={diagnose?.effectiveVisibleToolsCount}>
                    <strong>{tr('Доступні інструменти', 'Beschikbare hulpmiddelen')}</strong>
                    {gekoppeld && diagnose ? (
                      <>
                        <p className='acs-agent-uitleg'>
                          {tr(`Усього ${diagnose.effectiveVisibleToolsCount} · приватних ${diagnose.effectiveGebruikerVisibleCount} · технічних ${diagnose.effectiveBeheerVisibleCount}`,
                            `Totaal ${diagnose.effectiveVisibleToolsCount} · privé ${diagnose.effectiveGebruikerVisibleCount} · technisch ${diagnose.effectiveBeheerVisibleCount}`)}
                        </p>
                        <a href={`#agent/${slug}/hulpmiddelen`}>{tr('Переглянути інструменти', 'Hulpmiddelen bekijken')}</a>
                      </>
                    ) : (
                      <p className='acs-agent-uitleg'>{tr('Перелік з’явиться після перевірки підключення.', 'De lijst verschijnt zodra de koppeling is bevestigd.')}</p>
                    )}
                  </div>
                </div>

                {/* П’ятикроковий «Провідник готовності агента» (EENHEID-003, Блок А) */}
                <div
                  className='acs-rij'
                  data-agent-gereedheidsgids={slug}
                  data-agent-diagnose={diagnose?.denialCode ?? (gekoppeld ? 'OK' : 'onbekend')}
                >
                  <div className='acs-rij-hoofd'>
                    <strong>{tr('Провідник готовності агента', 'Gereedheidsgids van de agent')}</strong>
                    {diagnose ? (
                      <span className={`acs-pil ${!diagnose.denialCode && gekoppeld ? 'acs-pil-ok' : 'acs-pil-warn'}`}>
                        {!diagnose.denialCode && gekoppeld ? (
                          <><Check size={13} aria-hidden='true' /> {tr('Усі ланки готові', 'Alle schakels gereed')}</>
                        ) : (
                          <><AlertTriangle size={13} aria-hidden='true' /> {tr('Потрібна дія', 'Actie vereist')}</>
                        )}
                      </span>
                    ) : null}
                  </div>
                  <p className='acs-agent-uitleg'>
                    {uitleg ?? (!gekoppeld
                      ? tr('Перевірте п’ять ланок нижче, щоб агент отримав усі вибрані вами інструменти.', 'Controleer de vijf schakels hieronder zodat de agent alle gekozen hulpmiddelen ontvangt.')
                      : tr('Усі п’ять ланок перевірено: додаткових обмежень сеансу або політики немає.', 'Alle vijf schakels gecontroleerd: geen extra sessie- of beleidsbeperkingen.'))}
                  </p>

                  {diagnose ? (
                    <div className='acs-lijst' style={{ marginTop: 10 }}>
                      {/* Ланка 1: Підключення OAuth 2.1 */}
                      <div className='acs-schakel-rij' data-gids-stap='1' data-gids-ok={gekoppeld ? '1' : '0'}>
                        <div>
                          <strong>
                            {gekoppeld ? '✓ ' : '⚠ '}
                            {tr('1. Підключення OAuth 2.1', '1. OAuth 2.1-koppeling')}
                          </strong>
                          <p className='acs-agent-uitleg'>
                            {gekoppeld
                              ? tr(
                                  `Підключено. Надано прав: ${diagnose.connectionGranted.totaal} (приватних: ${diagnose.connectionGranted.gebruiker}, технічних: ${diagnose.connectionGranted.beheer}).`,
                                  `Verbonden. Verleende rechten: ${diagnose.connectionGranted.totaal} (privé: ${diagnose.connectionGranted.gebruiker}, technisch: ${diagnose.connectionGranted.beheer}).`,
                                )
                              : zonderVerbinding}
                          </p>
                        </div>
                        {gekoppeld ? (
                          <span className='acs-pil acs-pil-ok'>{tr('Виконано', 'Voldaan')}</span>
                        ) : (
                          <a className='acs-knop acs-knop-primair' href={`#agent/${slug}/verbinding`} data-gids-actie='open_verbinding'>
                            {tr('Перейти до підключення', 'Naar koppeling')}
                          </a>
                        )}
                      </div>

                      {/* Ланка 2: Політика власника «Доступ ШІ» */}
                      <div className='acs-schakel-rij' data-gids-stap='2' data-gids-ok={beleidOk ? '1' : '0'}>
                        <div>
                          <strong>
                            {beleidOk ? '✓ ' : '⚠ '}
                            {tr('2. Політика власника «Доступ ШІ»', '2. Beleid «AI-toegang» van de eigenaar')}
                          </strong>
                          <p className='acs-agent-uitleg'>
                            {beleidOk
                              ? diagnose.aiPolicyState === 'niet-ingesteld'
                                ? tr('Підписана політика не обмежує вибрані інструменти цього агента.', 'Het ondertekende beleid beperkt de gekozen hulpmiddelen van deze agent niet.')
                                : tr('Підписана політика власника дозволяє роботу цього агента.', 'Het ondertekende beleid van de eigenaar staat deze agent toe.')
                              : diagnose.aiPolicyState === 'agent-onbekend'
                                ? WEIGER_UITLEG.BELEID_AGENT_ONBEKEND[taal]
                                : diagnose.aiPolicyState === 'agent-uit'
                                  ? WEIGER_UITLEG.BELEID_AGENT_UIT[taal]
                                  : diagnose.aiPolicyState === 'verlopen'
                                    ? WEIGER_UITLEG.BELEID_VERLOPEN[taal]
                                    : diagnose.aiPolicyState === 'ongeldig'
                                      ? WEIGER_UITLEG.BELEID_ONGELDIG[taal]
                                      : WEIGER_UITLEG.BELEID_UIT[taal]}
                          </p>
                        </div>
                        {beleidOk ? (
                          <span className='acs-pil acs-pil-ok'>{tr('Виконано', 'Voldaan')}</span>
                        ) : (
                          <div className='acs-knoppen-rij'>
                            {diagnose.eigenaar && diagnose.aiPolicyState !== 'ongeldig' ? (
                              <button
                                type='button'
                                className='acs-knop acs-knop-primair'
                                disabled={bezig}
                                data-gids-actie='onderteken_ai_beleid'
                                onClick={() => void ondertekenBeleidNu()}
                              >
                                <Fingerprint size={14} aria-hidden='true' />
                                <span>{tr('Підписати політику на місці', 'Beleid hier ondertekenen')}</span>
                              </button>
                            ) : null}
                            <a className='acs-knop' href={`#agent/${slug}/rechten`} data-gids-actie='open_rechten'>
                              {tr('Дозволи агента', 'Agentrechten')}
                            </a>
                            <a className='acs-knop' href={adminAiUrl} data-gids-actie='open_admin_ai'>
                              <span>{tr('Політика «Доступ ШІ»', 'Beleid «AI-toegang»')}</span>
                              <ExternalLink size={13} aria-hidden='true' />
                            </a>
                          </div>
                        )}
                      </div>

                      {/* Ланка 3: Застосування вибраних дозволів */}
                      <div className='acs-schakel-rij' data-gids-stap='3' data-gids-ok={!diagnose.pendingExpansion.wacht ? '1' : '0'}>
                        <div>
                          <strong>
                            {!diagnose.pendingExpansion.wacht ? '✓ ' : '⚠ '}
                            {tr('3. Застосування вибраних дозволів', '3. Toepassing van gekozen rechten')}
                          </strong>
                          <p className='acs-agent-uitleg'>
                            {!diagnose.pendingExpansion.wacht
                              ? tr('Усі вибрані дозволи вже застосовано до активного підключення.', 'Alle gekozen rechten zijn al toegepast op de actieve koppeling.')
                              : tr(
                                  `Очікує застосування нових прав: +${diagnose.pendingExpansion.toegevoegdAantal}. Натисніть кнопку праворуч, щоб застосувати без розриву з’єднання.`,
                                  `Nieuwe rechten wachten op toepassing: +${diagnose.pendingExpansion.toegevoegdAantal}. Klik rechts om ze zonder verbreken toe te passen.`,
                                )}
                          </p>
                        </div>
                        {!diagnose.pendingExpansion.wacht ? (
                          <span className='acs-pil acs-pil-ok'>{tr('Виконано', 'Voldaan')}</span>
                        ) : (
                          <button
                            type='button'
                            className='acs-knop acs-knop-primair'
                            disabled={bezig}
                            data-gids-actie='pas_voorkeur_toe'
                            onClick={() => void pasVoorkeurNuToe()}
                          >
                            <Check size={14} aria-hidden='true' />
                            <span>{tr('Застосувати дозволи зараз', 'Rechten nu toepassen')}</span>
                          </button>
                        )}
                      </div>

                      {/* Ланка 4: Технічний сеанс власника та служба «Підключення ШІ» (лише для власника) */}
                      {diagnose.eigenaar ? (() => {
                        const stap4Ok = diagnose.profileSessionActive && !diagnose.profileSessionPaused && dienstActief;
                        return (
                          <div className='acs-schakel-rij' data-gids-stap='4' data-gids-ok={stap4Ok ? '1' : '0'}>
                            <div>
                              <strong>
                                {stap4Ok ? '✓ ' : '⚠ '}
                                {tr('4. Технічний сеанс власника та служба «Підключення ШІ»', '4. Technische sessie van de eigenaar en dienst «AI-koppelingen»')}
                              </strong>
                              <p className='acs-agent-uitleg'>
                                {stap4Ok
                                  ? tr('Технічний сеанс відкритий, служба «Підключення ШІ» активна у технічному просторі даних.', 'De technische sessie is geopend en de dienst «AI-koppelingen» is actief in de technische gegevensruimte.')
                                  : diagnose.profileSessionPaused
                                    ? WEIGER_UITLEG.PAUZE[taal]
                                    : !diagnose.profileSessionActive
                                      ? WEIGER_UITLEG.GEEN_TECH_SESSIE[taal]
                                      : diagnose.aiServiceState === 'bevroren'
                                        ? WEIGER_UITLEG.BEVROREN[taal]
                                        : !diagnose.ruimteKeuzeGemaakt
                                          ? WEIGER_UITLEG.KEUZE_ONTBREEKT[taal]
                                          : WEIGER_UITLEG.DIENST_UIT[taal]}
                              </p>
                            </div>
                            {stap4Ok ? (
                              <span className='acs-pil acs-pil-ok'>{tr('Виконано', 'Voldaan')}</span>
                            ) : (
                              <div className='acs-knoppen-rij'>
                                {diagnose.profileSessionPaused ? (
                                  <button
                                    type='button'
                                    className='acs-knop acs-knop-primair'
                                    disabled={bezig}
                                    data-gids-actie='hervat_tech_sessie'
                                    onClick={() => void hervatTechSessieNu()}
                                  >
                                    <Play size={14} aria-hidden='true' />
                                    <span>{tr('Відновити технічний сеанс', 'Technische sessie hervatten')}</span>
                                  </button>
                                ) : !diagnose.profileSessionActive ? (
                                  <button
                                    type='button'
                                    className='acs-knop acs-knop-primair'
                                    disabled={bezig}
                                    data-gids-actie='start_tech_sessie'
                                    onClick={() => openTechVenster('activeren')}
                                  >
                                    <Wrench size={14} aria-hidden='true' />
                                    <span>{tr('Увімкнути технічний простір', 'Technische ruimte aanzetten')}</span>
                                  </button>
                                ) : null}
                                {diagnose.aiServiceState === 'bevroren' ? (
                                  <a className='acs-knop acs-knop-primair' href={diagnose.nextAction?.url || '/'} data-gids-actie='ontvries_ai_dienst'>
                                    {tr('Розморозити службу', 'Dienst ontvriezen')}
                                  </a>
                                ) : !dienstActief ? (
                                  <button
                                    type='button'
                                    className='acs-knop acs-knop-primair'
                                    disabled={bezig}
                                    data-gids-actie='zet_ai_dienst_aan'
                                    onClick={() => void zetAiDienstNuAan()}
                                  >
                                    <Wrench size={14} aria-hidden='true' />
                                    <span>{tr('Увімкнути службу «Підключення ШІ»', 'Dienst «AI-koppelingen» aanzetten')}</span>
                                  </button>
                                ) : null}
                              </div>
                            )}
                          </div>
                        );
                      })() : null}

                      {/* Ланка 5: Делегування технічного простору цьому агентові на поточний сеанс */}
                      {(() => {
                        const stap5Ok = diagnose.aiSessionDelegationActive || !wilBeheer;
                        return (
                          <div className='acs-schakel-rij' data-gids-stap='5' data-gids-ok={stap5Ok ? '1' : '0'}>
                            <div>
                              <strong>
                                {stap5Ok ? '✓ ' : '⚠ '}
                                {tr('5. Делегування технічного простору цьому агентові на поточний сеанс', '5. Delegatie van technische ruimte aan deze agent voor deze sessie')}
                              </strong>
                              <p className='acs-agent-uitleg'>
                                {!wilBeheer
                                  ? tr('Для цього агента вибрано лише приватний простір — технічне делегування не потрібне.', 'Voor deze agent is alleen de privéruimte gekozen — technische delegatie is niet nodig.')
                                  : diagnose.aiSessionDelegationActive
                                    ? tr(`Технічний простір делеговано саме для ${titelNaam} на поточний сеанс.`, `De technische ruimte is voor deze sessie specifiek aan ${titelNaam} gedelegeerd.`)
                                    : WEIGER_UITLEG.AI_NIET_TOEGESTAAN[taal]}
                              </p>
                            </div>
                            {stap5Ok ? (
                              <span className='acs-pil acs-pil-ok'>{tr('Виконано', 'Voldaan')}</span>
                            ) : (
                              <button
                                type='button'
                                className='acs-knop acs-knop-primair'
                                style={{ fontWeight: 700, padding: '8px 14px' }}
                                disabled={bezig}
                                data-gids-actie='activeer_tech_delegatie'
                                onClick={() => void activeerTechDelegatieNu()}
                              >
                                <Zap size={15} aria-hidden='true' />
                                <span>{tr('Увімкнути технічне делегування на цей сеанс', 'Technische delegatie voor deze sessie inschakelen')}</span>
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ) : null}

                  {/* Активні перешкоди з diagnose.blokkades людською мовою з кнопками дії в один дотик */}
                  {diagnose && diagnose.blokkades.length > 0 ? (
                    <div className='acs-lijst' style={{ marginTop: 12 }} data-agent-blokkades-lijst={slug}>
                      <strong>{tr(`Активні перешкоди доступу (${diagnose.blokkades.length})`, `Actieve toegangsblokkades (${diagnose.blokkades.length})`)}</strong>
                      {diagnose.blokkades.map((b) => (
                        <div key={b.code} className='acs-melding acs-melding-warn' data-agent-blokkade={b.code} style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flex: '1 1 260px' }}>
                            <AlertTriangle size={16} aria-hidden='true' style={{ flexShrink: 0, marginTop: 2 }} />
                            <div>
                              <span>{b.uitleg[taal]}</span>
                              {b.getroffenAantal > 0 ? (
                                <small style={{ display: 'block', opacity: 0.85 }}>
                                  {tr(`Зачіпає інструментів: ${b.getroffenAantal}`, `Getroffen hulpmiddelen: ${b.getroffenAantal}`)}
                                </small>
                              ) : null}
                            </div>
                          </div>
                          {renderBlokkadeActie(b)}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className='acs-knoppen-rij' style={{ marginTop: 10 }}>
                    <a className='acs-knop' href={`#agent/${slug}/rechten`}>{tr('Переглянути дозволи', 'Rechten bekijken')}</a>
                    <a className='acs-knop' href={`#agent/${slug}/hulpmiddelen`}>{tr('Переглянути інструменти', 'Hulpmiddelen bekijken')}</a>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 4. Можливості */}
            {sectie === 'mogelijkheden' ? (
              <MogelijkhedenRegisterPaneel tr={tr} vastAgent={slug} />
            ) : null}

            {/* 5. Інструменти */}
            {sectie === 'hulpmiddelen' && dossier && !gekoppeld ? (
              <p className='acs-agent-uitleg'>{diagnose ? zonderVerbinding : tr('Дані перевірки недоступні.', 'Geen controlegegevens beschikbaar.')}</p>
            ) : null}
            {sectie === 'hulpmiddelen' && dossier && gekoppeld ? (
              <div className='acs-lijst'>
                <div className='acs-filter-balk'>
                  <Search size={15} aria-hidden='true' />
                  <input
                    type='search'
                    className='acs-veld acs-veld-zoek'
                    value={zoekTool}
                    onChange={(e) => setZoekTool(e.target.value)}
                    placeholder={tr('Фільтр видимих інструментів MCP цього агента…', 'Filter zichtbare MCP-hulpmiddelen van deze agent…')}
                  />
                  <span className='acs-pil'>{gefilterdeTools.length} / {dossier.zichtbareTools.length}</span>
                </div>
                {gefilterdeTools.length === 0 ? (
                  <p className='acs-agent-uitleg'>
                    {dossier.zichtbareTools.length > 0
                      ? tr('За цим запитом інструментів не знайдено.', 'Geen hulpmiddelen gevonden voor deze zoekopdracht.')
                      : tr('Зараз доступних інструментів немає. Перевірте стан доступу.', 'Er zijn nu geen hulpmiddelen beschikbaar. Controleer de toegangsstatus.')}
                  </p>
                ) : (
                  gefilterdeTools.map((t) => (
                    <div key={t.name} className='acs-rij'>
                      <div className='acs-rij-hoofd'>
                        <div className='acs-rij-titel'>
                          <span>{t.title}</span>
                          <code className='acs-code'>{t.name}</code>
                        </div>
                        <span className={`acs-pil ${t.readOnly ? 'acs-pil-ok' : 'acs-pil-warn'}`}>
                          {t.readOnly ? tr('Читання', 'Lezen') : tr('Запис / дія', 'Schrijven / actie')}
                        </span>
                      </div>
                      <p className='acs-agent-uitleg'>{t.description}</p>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {/* 6. Дозволи */}
            {sectie === 'rechten' ? (
              v2Stand ? (
                <AgentInstellingen tr={tr} uk={uk} a={v2Stand} eigenaar={diagnose?.eigenaar === true} naWijziging={() => laad(journaalPagina)} />
              ) : laden ? (
                <p className='acs-agent-uitleg'>{tr('Завантаження дерева дозволів…', 'Rechtenkiezer laden…')}</p>
              ) : null
            ) : null}

            {/* 7. Знання */}
            {sectie === 'kennis' && dossier && inst ? (
              <div className='acs-lijst'>
                <p className='acs-agent-uitleg'>
                  {tr(
                    'Визначте, які розділи знань про Mijn Ruimte цей агент має право читати та оновлювати. Особисті знання вимкнені за замовчуванням.',
                    'Bepaal welke kennisafdelingen over Mijn Ruimte deze agent mag raadplegen en bijwerken. Persoonlijke kennis staat standaard uit.',
                  )}
                </p>
                <div className='acs-diensten-raster'>
                  {KENNIS_AFDELINGEN.filter((k) => dossier.ruimte === 'technisch' || k !== 'technisch').map((k) => {
                    const aan = inst.kennisToegang[k];
                    const lbl = KENNIS_AFDELING_LABELS[k];
                    return (
                      <div key={k} className='acs-schakel-rij' data-agent-kennis-afd={k}>
                        <div>
                          <strong>{uk ? lbl.uk : lbl.nl}</strong>
                          {lbl.persoonlijk ? <small style={{ display: 'block', color: 'var(--warn)' }}>{tr('Особисті дані простору', 'Persoonlijke ruimtegegevens')}</small> : null}
                        </div>
                        <button
                          type='button'
                          className={`acs-knop acs-knop-klein${aan ? ' acs-knop-primair' : ''}`}
                          disabled={bezig}
                          onClick={() => wisselKennisAfdeling(k)}
                        >
                          {aan ? tr('Дозволено', 'Toegestaan') : tr('Вимкнено', 'Uit')}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className='acs-rij'>
                  <strong>{tr(`Джерела знань, доступні ${titelNaam} зараз (${dossier.kennis.bronnen.length})`, `Kennisbronnen nu zichtbaar voor ${titelNaam} (${dossier.kennis.bronnen.length})`)}</strong>
                  <div className='acs-knoppen-rij'>
                    {dossier.kennis.bronnen.map((b) => (
                      <span key={b.sleutel} className='acs-pil'>{uk ? b.titelUk : b.titelNl} ({b.afdeling})</span>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {/* 8. Навички */}
            {sectie === 'vaardigheden' ? (
              <VaardighedenBeheer tr={tr} vastAgent={slug} />
            ) : null}

            {/* 9. Пам'ять */}
            {sectie === 'geheugen' && dossier ? (
              <div className='acs-lijst'>
                <div className='acs-rij-hoofd'>
                  <span>{tr(`Активні вузли Стріму пам’яті у просторі «${dossier.ruimte}»: ${dossier.geheugen.length}`, `Actieve geheugenknopen in ruimte «${dossier.ruimte}»: ${dossier.geheugen.length}`)}</span>
                  {naarSectie ? (
                    <button type='button' className='acs-knop acs-knop-klein' onClick={() => naarSectie('geheugen')}>
                      {tr('Відкрити повний Стрім пам’яті', 'Volledige geheugenstroom openen')}
                    </button>
                  ) : null}
                </div>
                {dossier.geheugen.length === 0 ? (
                  <p className='acs-agent-uitleg'>{tr('Збережених вузлів пам’яті у поточному просторі ще немає.', 'Nog geen opgeslagen geheugenknopen in deze ruimte.')}</p>
                ) : (
                  dossier.geheugen.map((k) => (
                    <div key={k.id} className='acs-schakel-rij'>
                      <div>
                        <strong>{k.titel}</strong> <code className='acs-code'>{k.sleutel}</code>
                        <div className='acs-agent-meta'>
                          <span>{k.soort}</span>
                          <span>{k.bronDienst}</span>
                          {k.vastgepind ? <span className='acs-pil acs-pil-info'>{tr('Закріплено', 'Vastgezet')}</span> : null}
                        </div>
                      </div>
                      <small>{new Date(k.bijgewerktOp).toLocaleDateString(uk ? 'uk-UA' : 'nl-BE')}</small>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {/* 10. Простори */}
            {sectie === 'ruimtes' && dossier && inst ? (
              <div className='acs-lijst'>
                <div className='acs-rij'>
                  <strong>{tr('Активний контур даних', 'Actieve gegevenscontour')}</strong>
                  <p className='acs-agent-uitleg'>
                    {dossier.ruimtes.actieveRuimte === 'technisch'
                      ? tr('Технічний контур (управління сервером та інфраструктурою власника).', 'Technische contour (server- en infrastructuurbeheer van de eigenaar).')
                      : tr('Приватний особистий контур (особисті дані ніколи не змішуються з технічним контуром).', 'Persoonlijke privécontour (gescheiden van technisch beheer).')}
                  </p>
                </div>
                <div className='acs-rij'>
                  <strong>{tr('Прив’язані ізольовані робочі простори', 'Gekoppelde geïsoleerde werkruimtes')}</strong>
                  {dossier.ruimtes.gekoppeldeWerkruimtes.length === 0 ? (
                    <p className='acs-agent-uitleg'>{tr('Окремих ізольованих робочих областей ще не створено; агент працює в межах поточного контуру.', 'Nog geen aparte werkruimtes aangemaakt; de agent werkt binnen de huidige contour.')}</p>
                  ) : (
                    dossier.ruimtes.gekoppeldeWerkruimtes.map((w) => {
                      const gekoppeld = inst.werkruimteIds.includes(w.id);
                      return (
                        <div key={w.id} className='acs-schakel-rij'>
                          <div>
                            <strong>{w.naam}</strong> <span className='acs-pil'>{w.omgeving}</span>
                            {w.beschrijving ? <p className='acs-agent-uitleg'>{w.beschrijving}</p> : null}
                          </div>
                          <button type='button' className={`acs-knop acs-knop-klein${gekoppeld ? ' acs-knop-primair' : ''}`} disabled={bezig} onClick={() => wisselWerkruimte(w.id)}>
                            {gekoppeld ? tr('Прив’язано', 'Gekoppeld') : tr('Прив’язати', 'Koppelen')}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}

            {/* 11. Завдання */}
            {sectie === 'taken' && dossier ? (
              <div className='acs-lijst'>
                <div className='acs-rij'>
                  <strong>{tr(`Наскрізні задачі (${dossier.taken.doorlopend.length})`, `Doorlopende taken (${dossier.taken.doorlopend.length})`)}</strong>
                  {dossier.taken.doorlopend.length === 0 ? (
                    <p className='acs-agent-uitleg'>{tr('Відкритих наскрізних задач для цього агента немає.', 'Geen doorlopende taken voor deze agent.')}</p>
                  ) : (
                    dossier.taken.doorlopend.map((t) => (
                      <div key={t.taakSleutel} className='acs-schakel-rij'>
                        <div>
                          <code className='acs-code'>{t.taakSleutel}</code> <strong>{t.titel}</strong>
                        </div>
                        <span className='acs-pil'>{t.status} · {t.prioriteit}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className='acs-rij'>
                  <strong>{tr(`Сесії взаємодії з іншими агентами (${dossier.taken.samenwerking.length})`, `Samenwerkingssessies (${dossier.taken.samenwerking.length})`)}</strong>
                  {dossier.taken.samenwerking.length === 0 ? (
                    <p className='acs-agent-uitleg'>{tr('Сесій взаємодії за участю цього агента ще немає.', 'Nog geen samenwerkingssessies met deze agent.')}</p>
                  ) : (
                    dossier.taken.samenwerking.map((s) => (
                      <div key={s.id} className='acs-schakel-rij'>
                        <span><strong>{s.titel}</strong> ({s.deelnemers.join(' → ')})</span>
                        <span className='acs-pil'>{s.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {/* 12. Інтеграції (доступні агентові служби Mijn Ruimte) */}
            {sectie === 'integraties' && dossier ? (
              <div className='acs-lijst'>
                <p className='acs-agent-uitleg'>
                  {tr(
                    'Керуйте доступом цього агента до кожної служби Mijn Ruimte окремо. Вимкнена тут служба негайно зникає з MCP tools/list цього агента і відхиляється на сервері з кодом SERVICE_NOT_ALLOWED.',
                    'Beheer de toegang van deze agent per Mijn Ruimte-dienst. Een uitgeschakelde dienst verdwijnt direct uit MCP tools/list en wordt op de server geweigerd met SERVICE_NOT_ALLOWED.',
                  )}
                </p>
                <div className='acs-diensten-raster'>
                  {dossier.diensten.map((d) => (
                    <article key={d.id} className='acs-dienst-kaart' data-agent-dienst={d.id}>
                      <div>
                        <div className='acs-rij-hoofd'>
                          <strong>{uk ? d.uk : d.nl}</strong>
                          <span className={`acs-pil ${d.verbonden ? 'acs-pil-ok' : ''}`}>
                            {d.verbonden ? tr('Підключена', 'Gekoppeld') : tr('Не налаштована', 'Niet gekoppeld')}
                          </span>
                        </div>
                        <p className='acs-agent-uitleg' style={{ marginTop: 4 }}>{d.detail}</p>
                        <small className='acs-agent-meta'>{tr(`Операцій у реєстрі: ${d.aantalMogelijkheden}`, `Operaties in register: ${d.aantalMogelijkheden}`)}</small>
                      </div>
                      <button
                        type='button'
                        className={`acs-knop acs-knop-klein${d.toegestaanVoorAgent ? ' acs-knop-primair' : ''}`}
                        disabled={bezig}
                        data-agent-dienst-schakel={d.id}
                        onClick={() => wisselDienstToegang(d.id)}
                      >
                        {d.toegestaanVoorAgent ? tr('Дозволено агентові', 'Toegestaan') : tr('Доступ вимкнено', 'Geblokkeerd')}
                      </button>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 13. Сповіщення */}
            {sectie === 'meldingen' && dossier && inst ? (
              <div className='acs-lijst'>
                <div className='acs-diensten-raster'>
                  {([
                    ['goedkeuring', tr('Запити на підтвердження дій', 'Goedkeuringsverzoeken')],
                    ['fouten', tr('Відмови у доступі та збої', 'Geweigerde acties en fouten')],
                    ['overdracht', tr('Передача завдань між агентами', 'Taakoverdracht tussen agenten')],
                    ['automatisering', tr('Завершення потоків автоматизації', 'Afloop van automatiseringen')],
                  ] as const).map(([veld, label]) => (
                    <div key={veld} className='acs-schakel-rij'>
                      <strong>{label}</strong>
                      <button
                        type='button'
                        className={`acs-knop acs-knop-klein${inst.meldingenInstellingen[veld] ? ' acs-knop-primair' : ''}`}
                        disabled={bezig}
                        onClick={() => wisselMeldingRegel(veld)}
                      >
                        {inst.meldingenInstellingen[veld] ? tr('Увімкнено', 'Aan') : tr('Вимкнено', 'Uit')}
                      </button>
                    </div>
                  ))}
                </div>
                <BevestigingenPaneel tr={tr} agent={slug} />
              </div>
            ) : null}

            {/* 14. Журнал дій агента з пагінацією */}
            {sectie === 'journaal' && dossier ? (
              <div className='acs-lijst'>
                {dossier.journaal.items.length === 0 ? (
                  <p className='acs-agent-uitleg'>{tr('Записів журналу для цього агента ще немає.', 'Nog geen logboekregels voor deze agent.')}</p>
                ) : (
                  dossier.journaal.items.map((j) => (
                    <div key={j.id} className='acs-schakel-rij'>
                      <div>
                        <strong>{j.actie}</strong> {j.hulpmiddel ? <code className='acs-code'>{j.hulpmiddel}</code> : null}
                        {j.reden ? <span className='acs-pil acs-pil-warn' style={{ marginLeft: 6 }}>{j.reden}</span> : null}
                      </div>
                      <div className='acs-knoppen-rij'>
                        <span className={`acs-pil ${j.resultaat === 'success' ? 'acs-pil-ok' : 'acs-pil-fout'}`}>{j.resultaat}</span>
                        <small>{new Date(j.tijd).toLocaleString(uk ? 'uk-UA' : 'nl-BE')}</small>
                      </div>
                    </div>
                  ))
                )}
                <footer className='acs-paginering'>
                  <span>{tr(`Сторінка журналу: ${dossier.journaal.pagina}`, `Logboekpagina: ${dossier.journaal.pagina}`)}</span>
                  <div className='acs-knoppen-rij'>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={journaalPagina <= 1} onClick={() => setJournaalPagina((p) => Math.max(1, p - 1))}>
                      {tr('Новіші', 'Nieuwer')}
                    </button>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={dossier.journaal.items.length < dossier.journaal.limiet} onClick={() => setJournaalPagina((p) => p + 1)}>
                      {tr('Старіші', 'Ouder')}
                    </button>
                  </div>
                </footer>
              </div>
            ) : null}

            {/* 15. Налаштування (перейменування, піктограма, опис, колір, строк доступу, призупинення, відкликання) */}
            {sectie === 'instellingen' && inst ? (
              <div className='acs-lijst'>
                <form
                  className='acs-rij'
                  onSubmit={(e) => {
                    e.preventDefault();
                    void opslaanActie(
                      'opslaan',
                      { weergaveNaam, icoonId, beschrijving, kleur, systeemInstructie, gepauzeerdReden: pauzeReden },
                      tr('Особисті налаштування агента збережено на сервері.', 'Agentinstellingen op de server opgeslagen.'),
                    );
                  }}
                >
                  <div className='acs-form-raster'>
                    <div className='acs-veld-groep'>
                      <label htmlFor='acs-inst-naam'>{tr('Власна назва (перейменування агента)', 'Weergavenaam (agent hernoemen)')}</label>
                      <input id='acs-inst-naam' className='acs-veld' value={weergaveNaam} onChange={(e) => setWeergaveNaam(e.target.value)} placeholder={info.naam} />
                    </div>
                    <div className='acs-veld-groep'>
                      <label htmlFor='acs-inst-icoon'>{tr('Піктограма з реєстру марок', 'Icoon uit merkregister')}</label>
                      <select id='acs-inst-icoon' className='acs-select' value={icoonId} onChange={(e) => setIcoonId(e.target.value)}>
                        <option value=''>{tr('Типовий знак агента', 'Standaard agentlogo')}</option>
                        {AGENT_ICOON_KEUZES.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                      </select>
                    </div>
                    <div className='acs-veld-groep'>
                      <label htmlFor='acs-inst-kleur'>{tr('Акцент картки в системі', 'Kaartaccent')}</label>
                      <select id='acs-inst-kleur' className='acs-select' value={kleur} onChange={(e) => setKleur(e.target.value as AgentKleur)}>
                        {AGENT_KLEUREN.map((kl) => (
                          <option key={kl} value={kl}>{uk ? AGENT_KLEUR_LABELS[kl].uk : AGENT_KLEUR_LABELS[kl].nl}</option>
                        ))}
                      </select>
                    </div>
                    <div className='acs-veld-groep'>
                      <label htmlFor='acs-inst-pauze-reden'>{tr('Примітка призупинення (необов’язково)', 'Reden bij pauzeren (optioneel)')}</label>
                      <input id='acs-inst-pauze-reden' className='acs-veld' value={pauzeReden} onChange={(e) => setPauzeReden(e.target.value)} />
                    </div>
                    <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
                      <label htmlFor='acs-inst-beschr'>{tr('Власний опис ролі цього агента', 'Eigen rolbeschrijving van deze agent')}</label>
                      <input id='acs-inst-beschr' className='acs-veld' value={beschrijving} onChange={(e) => setBeschrijving(e.target.value)} placeholder={tr('Наприклад: головний помічник для розбору пошти та календаря', 'Bijvoorbeeld: hoofdassistent voor e-mail en agenda')} />
                    </div>
                    <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
                      <label htmlFor='acs-inst-sys'>{tr('Додаткова робоча настанова агентові (передається під час ініціалізації MCP, без таємниць)', 'Aanvullende werkinstructie voor MCP-initialisatie (zonder geheimen)')}</label>
                      <textarea id='acs-inst-sys' className='acs-tekstvak' value={systeemInstructie} onChange={(e) => setSysteemInstructie(e.target.value)} />
                    </div>
                  </div>
                  <div className='acs-knoppen-rij'>
                    <button type='submit' className='acs-knop acs-knop-primair' disabled={bezig} data-agent-instellingen-opslaan={slug}>
                      {tr('Зберегти налаштування агента', 'Agentinstellingen opslaan')}
                    </button>
                  </div>
                </form>

                <div className='acs-rij' data-agent-termijn-samenvatting={slug}>
                  <strong><Clock size={15} aria-hidden='true' style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />{tr('Строк дії доступу', 'Toegangstermijn')}</strong>
                  <p className='acs-agent-uitleg'>
                    {inst.toegangVerlooptOp
                      ? `${verlopen ? tr('Окремий строк агента минув:', 'Aparte termijn van de agent verlopen op:') : tr('Окремий строк агента діє до:', 'Aparte termijn van de agent geldig tot:')} ${new Date(inst.toegangVerlooptOp).toLocaleString(uk ? 'uk-UA' : 'nl-BE')}`
                      : tr('Окремого строку агента не встановлено.', 'Geen aparte termijn voor de agent ingesteld.')}
                    {' '}{tr('Строки й правила доступу змінюються лише в одному місці — у панелі «Доступ агента».', 'Termijnen en toegangsregels wijzigt u op één plek — in het paneel «Toegang van de agent».')}
                  </p>
                  <div className='acs-knoppen-rij'>
                    <a className='acs-knop acs-knop-primair' href={TOEGANG_PANEEL_ANKER(slug)} data-agent-open-toegang={slug}>{tr('Відкрити панель доступу агента', 'Paneel met agenttoegang openen')}</a>
                  </div>
                </div>

                <AgentKleuren tr={tr} />

                <div className='acs-rij'>
                  <strong>{tr('Негайне відкликання підключень агента', 'Directe intrekking van agentkoppelingen')}</strong>
                  <p className='acs-agent-uitleg'>
                    {tr(
                      'Негайно скасовує всі видані маркери OAuth 2.1 цього агента. Подальші звернення відхилятимуться до повторної авторизації користувачем.',
                      'Trekt direct alle uitgegeven OAuth 2.1-toegangsbewijzen van deze agent in totdat u opnieuw koppelt.',
                    )}
                  </p>
                  <div className='acs-knoppen-rij'>
                    <button type='button' className='acs-knop acs-knop-gevaar' disabled={bezig} onClick={() => void trekAlleVerbindingenIn()} data-agent-alles-intrekken={slug}>
                      {tr(`Відкликати всі підключення ${titelNaam}`, `Alle koppelingen van ${titelNaam} intrekken`)}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
      </section>
    </div>
  );
}
