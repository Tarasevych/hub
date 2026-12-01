// Повноцінне робоче середовище керування окремим підключеним агентом із 15 обов'язковими розділами (AGENTEN-001, Розділ 7).
// Volledige beheeromgeving per afzonderlijke AI-agent met alle 15 canonieke beheersecties.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody } from '../../agenten-gegevens';
import type { Tr } from '../../mcp-ui';
import Merk from '../../merk/Merk';
import AgentVerbinden from '../AgentVerbinden';
import AgentKleuren from '../AgentKleuren';
import VaardighedenBeheer from '../VaardighedenBeheer';
import BevestigingenPaneel from '../../ai-bevestiging/BevestigingenPaneel';
import { AgentInstellingen, standVanAgent, type Data as V2Data } from '../../connector-v2/ConnectorsTab';
import MogelijkhedenRegisterPaneel from './MogelijkhedenRegisterPaneel';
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
}: {
  tr: Tr;
  slug: AgentSlug;
  terug: () => void;
  naarSectie?: (sectie: string) => void;
  sectieProp?: AgentBeheerSectieId;
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const info = v2Agent(slug);
  const sectie: AgentBeheerSectieId = sectieProp ?? 'basis';
  const [dossier, setDossier] = useState<AgentDossier | null>(null);
  const [v2Data, setV2Data] = useState<V2Data | null>(null);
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
    try {
      const [dosAntw, v2Antw] = await Promise.all([
        api.post('/api/owner/agenten-systeem/agent/dossier', {
          ...sessionBody(),
          agent: slug,
          journaalPagina: jPag,
          journaalLimiet: 20,
        }),
        api.post('/api/owner/connector-v2/overzicht', sessionBody()),
      ]);
      const dosRes = dosAntw.data as AgentDossier;
      setDossier(dosRes);
      setV2Data((v2Antw.data as V2Data | undefined) ?? null);
      setWeergaveNaam(dosRes.instellingen.weergaveNaam);
      setIcoonId(dosRes.instellingen.icoonId);
      setBeschrijving(dosRes.instellingen.beschrijving);
      setKleur(dosRes.instellingen.kleur);
      setSysteemInstructie(dosRes.instellingen.systeemInstructie);
      setPauzeReden(dosRes.instellingen.gepauzeerdReden);
    } catch (e) {
      setMelding({ ok: false, tekst: String((e as Error)?.message || 'DOSSIER_LAAD_FOUT') });
    }
  }, [slug, journaalPagina]);

  useEffect(() => {
    void laad(journaalPagina);
  }, [laad, journaalPagina]);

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

  const v2Stand = useMemo(() => (v2Data?.agenten ?? []).find((a) => a.slug === slug) ?? null, [v2Data, slug]);
  const wareStand = v2Stand ? standVanAgent(v2Stand) : null;
  const inst = dossier?.instellingen;
  const titelNaam = inst?.weergaveNaam || info.naam;
  const gekozenMerk = inst?.icoonId || slug;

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

  const zetTermijnUren = (uren: number | null) => {
    const iso = uren === null ? null : new Date(Date.now() + uren * 3600_000).toISOString();
    void opslaanActie(
      'termijn',
      { toegangVerlooptOp: iso },
      uren === null
        ? tr('Обмеження за часом знято.', 'Tijdsbeperking opgeheven.')
        : tr(`Строк дії доступу встановлено (+${uren} год).`, `Toegangstermijn ingesteld (+${uren} u).`),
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
    const lijst = dossier?.zichtbareTools ?? [];
    const q = zoekTool.trim().toLowerCase();
    if (!q) return lijst;
    return lijst.filter((t) => `${t.name} ${t.title} ${t.description}`.toLowerCase().includes(q));
  }, [dossier?.zichtbareTools, zoekTool]);

  const actieveSectieMeta = AGENT_BEHEER_SECTIES.find((s) => s.id === sectie) ?? AGENT_BEHEER_SECTIES[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }} data-acs-agent-detail={slug}>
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
                {inst?.gepauzeerd ? (
                  <span className='acs-pil acs-pil-warn'>{tr('Призупинено', 'Gepauzeerd')}</span>
                ) : wareStand?.verbonden ? (
                  <span className='acs-pil acs-pil-ok'>{uk ? wareStand.uk : wareStand.nl}</span>
                ) : (
                  <span className='acs-pil'>{wareStand ? (uk ? wareStand.uk : wareStand.nl) : tr('Не підключено', 'Niet gekoppeld')}</span>
                )}
              </h2>
              <p>
                <code>{agentUrl(slug)}</code>
                {inst?.beschrijving ? ` · ${inst.beschrijving}` : ''}
              </p>
            </div>
          </div>

          <div className='acs-knoppen-rij'>
            {inst?.gepauzeerd ? (
              <button
                type='button'
                className='acs-knop acs-knop-primair'
                disabled={bezig}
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
                disabled={bezig}
                data-agent-pauzeer={slug}
                onClick={() => void opslaanActie('pauzeer', { gepauzeerdReden: pauzeReden }, tr(`Роботу ${titelNaam} тимчасово призупинено.`, `${titelNaam} is tijdelijk gepauzeerd.`))}
              >
                <Pause size={14} aria-hidden='true' />
                <span>{tr('Призупинити', 'Pauzeren')}</span>
              </button>
            )}
            <button type='button' className='acs-knop' disabled={bezig} onClick={() => void laad(journaalPagina)}>
              <RefreshCw size={14} aria-hidden='true' />
              <span>{tr('Оновити стан', 'Vernieuwen')}</span>
            </button>
          </div>
        </div>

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
                <div className='acs-melding acs-melding-warn' style={{ gridColumn: '1 / -1' }}>
                  <ShieldAlert size={16} aria-hidden='true' />
                  <div>
                    <strong>{tr('Обмеження виробника та ручні кроки:', 'Beperkingen van de aanbieder:')} </strong>
                    <span>{uk ? dossier.basis.klantProfiel.beperkingUk : dossier.basis.klantProfiel.beperkingNl}</span>
                  </div>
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
              <div className='acs-form-raster'>
                <div className='acs-rij'>
                  <strong>{tr('Живий операційний стан', 'Actuele operationele status')}</strong>
                  <p className='acs-agent-uitleg'>
                    {inst?.gepauzeerd
                      ? tr(`Роботу призупинено користувачем${inst.gepauzeerdReden ? ` («${inst.gepauzeerdReden}»)` : ''}. Сервер повертає порожній tools/list та відхиляє виклики з AGENT_PAUSED.`, 'Gepauzeerd door gebruiker: tools/list is leeg en aanroepen krijgen AGENT_PAUSED.')
                      : tr('Агент не призупинений і проходить стандартну перевірку прав та простору.', 'Niet gepauzeerd; reguliere controle op rechten en ruimte is actief.')}
                  </p>
                </div>
                <div className='acs-rij'>
                  <strong>{tr('Строк дії доступу', 'Geldigheidstermijn')}</strong>
                  <p className='acs-agent-uitleg'>
                    {inst?.toegangVerlooptOp
                      ? `${tr('Діє до:', 'Geldig tot:')} ${new Date(inst.toegangVerlooptOp).toLocaleString(uk ? 'uk-UA' : 'nl-BE')}`
                      : tr('Без додаткового часового обмеження (діє строк маркера OAuth).', 'Geen extra eindtijd ingesteld (volgt OAuth-looptijd).')}
                  </p>
                </div>
                <div className='acs-rij'>
                  <strong>{tr('Видимі інструменти просто зараз', 'Nu zichtbare hulpmiddelen')}</strong>
                  <p className='acs-agent-uitleg'>
                    {tr(`Доступно у списку MCP: ${dossier.zichtbareTools.length} інструментів у просторі «${dossier.ruimte}».`, `Beschikbaar in MCP-lijst: ${dossier.zichtbareTools.length} hulpmiddelen in ruimte «${dossier.ruimte}».`)}
                  </p>
                </div>
                <div className='acs-rij'>
                  <strong>{tr('Діагностика шарів доступу', 'Diagnose van toegangslagen')}</strong>
                  <p className='acs-agent-uitleg'>
                    {v2Stand?.diagnose?.denialCode
                      ? `${v2Stand.diagnose.denialCode}`
                      : tr('Жодних блокувань політики або сесії не виявлено.', 'Geen blokkades in beleid of sessie gedetecteerd.')}
                  </p>
                </div>
              </div>
            ) : null}

            {/* 4. Можливості */}
            {sectie === 'mogelijkheden' ? (
              <MogelijkhedenRegisterPaneel tr={tr} vastAgent={slug} />
            ) : null}

            {/* 5. Інструменти */}
            {sectie === 'hulpmiddelen' && dossier ? (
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
                  <p className='acs-agent-uitleg'>{tr('Зараз агент не бачить інструментів (призупинений або ще не надано дозволів).', 'Deze agent ziet momenteel geen hulpmiddelen (gepauzeerd of geen rechten toegekend).')}</p>
                ) : (
                  gefilterdeTools.slice(0, 60).map((t) => (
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
              v2Data && v2Stand ? (
                <AgentInstellingen tr={tr} uk={uk} a={v2Stand} eigenaar={Boolean(v2Data.account?.eigenaar)} naWijziging={() => laad(journaalPagina)} />
              ) : (
                <p className='acs-agent-uitleg'>{tr('Завантаження дерева дозволів…', 'Rechtenkiezer laden…')}</p>
              )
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

                <div className='acs-rij'>
                  <strong><Clock size={15} aria-hidden='true' style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />{tr('Керування строком дії доступу', 'Toegangstermijn beheren')}</strong>
                  <p className='acs-agent-uitleg'>
                    {inst.toegangVerlooptOp
                      ? `${tr('Поточне обмеження діє до:', 'Huidige termijn verloopt op:')} ${new Date(inst.toegangVerlooptOp).toLocaleString(uk ? 'uk-UA' : 'nl-BE')}`
                      : tr('Обмеження за часом зараз не встановлено.', 'Momenteel geen eindtijd ingesteld.')}
                  </p>
                  <div className='acs-knoppen-rij'>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => zetTermijnUren(1)}>{tr('На 1 годину', '1 uur')}</button>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => zetTermijnUren(24)}>{tr('На 24 години', '24 uur')}</button>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => zetTermijnUren(24 * 7)}>{tr('На 7 днів', '7 dagen')}</button>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => zetTermijnUren(24 * 30)}>{tr('На 30 днів', '30 dagen')}</button>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => zetTermijnUren(null)}>{tr('Без обмеження', 'Onbeperkt')}</button>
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
