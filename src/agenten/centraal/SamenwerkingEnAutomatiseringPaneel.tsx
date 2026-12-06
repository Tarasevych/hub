// Панель контрольованої взаємодії між агентами (Розділ 9) та контрольованої автоматизації (Розділ 11) AGENTEN-001.
// Paneel voor gecontroleerde samenwerking tussen agenten en gecontroleerde automatisering binnen verleende rechten.

import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, Check, Pause, Play, Plus, RotateCcw, ShieldAlert, Square, Workflow, X } from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody } from '../../agenten-gegevens';
import type { Tr } from '../../mcp-ui';
import { v2Agent, type AgentSlug } from '../../../shared/connector-v2/agenten';
import { zichtbareV2Agenten } from '../../connector-v2/zichtbare-agenten';
import { MOGELIJKHEDEN_REGISTER } from '../../../shared/connector-v2/mogelijkheden-register';
import {
  AUTOMATISERING_SJABLONEN,
  type AiAutomatiseringRun,
  type AiAutomatiseringStroom,
  type AiSamenwerkingSessie,
  type AutomatiseringSjabloon,
} from '../../../shared/agenten-systeem-model';

export default function SamenwerkingEnAutomatiseringPaneel({
  tr,
  modus = 'beide',
}: {
  tr: Tr;
  modus?: 'samenwerking' | 'automatisering' | 'beide';
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const [sessies, setSessies] = useState<AiSamenwerkingSessie[]>([]);
  const [stromen, setStromen] = useState<AiAutomatiseringStroom[]>([]);
  const [runs, setRuns] = useState<AiAutomatiseringRun[]>([]);
  const [sjablonen, setSjablonen] = useState< readonly AutomatiseringSjabloon[]>(AUTOMATISERING_SJABLONEN);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string } | null>(null);

  // Стан конструктора нової сесії взаємодії між агентами
  const [toonNieuweSessie, setToonNieuweSessie] = useState(false);
  const [sessieTitel, setSessieTitel] = useState('');
  const [sessieDoel, setSessieDoel] = useState('');
  const [koordinator, setKoordinator] = useState<AgentSlug>('claude');
  const [uitvoerModus, setUitvoerModus] = useState<'volgorde' | 'parallel'>('volgorde');
  const [gedeeldeContext, setGedeeldeContext] = useState(true);
  const [stappenDraft, setStappenDraft] = useState<Array<{ vanAgent: AgentSlug; naarAgent: AgentSlug; opdracht: string; mogelijkheidId: string }>>([
    { vanAgent: 'claude', naarAgent: 'codex', opdracht: '', mogelijkheidId: '' },
  ]);

  // Стан конструктора власного потоку автоматизації
  const [toonNieuweStroom, setToonNieuweStroom] = useState(false);
  const [stroomSlug, setStroomSlug] = useState('');
  const [stroomTitel, setStroomTitel] = useState('');
  const [stroomDoel, setStroomDoel] = useState('');
  const [stroomAgent, setStroomAgent] = useState<AgentSlug>('claude');
  const [stroomMogelijkheid, setStroomMogelijkheid] = useState('mcp_board_list:gebruiker');
  const [stopVoorwaarde, setStopVoorwaarde] = useState<'bij_fout' | 'bij_bevestiging' | 'voltooid'>('bij_bevestiging');

  const laad = useCallback(async () => {
    try {
      const [samRes, autRes] = await Promise.all([
        modus !== 'automatisering'
          ? api.post('/api/owner/agenten-systeem/samenwerking/overzicht', { ...sessionBody(), limiet: 20 }).then((r) => r.data as { sessies: AiSamenwerkingSessie[] })
          : Promise.resolve({ sessies: [] as AiSamenwerkingSessie[] }),
        modus !== 'samenwerking'
          ? api.post('/api/owner/agenten-systeem/automatisering/overzicht', { ...sessionBody() }).then((r) => r.data as { stromen: AiAutomatiseringStroom[]; runs: AiAutomatiseringRun[]; sjablonen: readonly AutomatiseringSjabloon[] })
          : Promise.resolve({ stromen: [] as AiAutomatiseringStroom[], runs: [] as AiAutomatiseringRun[], sjablonen: AUTOMATISERING_SJABLONEN }),
      ]);
      setSessies(samRes.sessies ?? []);
      setStromen(autRes.stromen ?? []);
      setRuns(autRes.runs ?? []);
      if (autRes.sjablonen) setSjablonen(autRes.sjablonen);
    } catch (e) {
      setMelding({ ok: false, tekst: String((e as Error)?.message || 'LAAD_FOUT') });
    }
  }, [modus]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const startSamenwerking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBezig(true);
    setMelding(null);
    try {
      await api.post('/api/owner/agenten-systeem/samenwerking/starten', {
        ...sessionBody(),
        actie: 'starten',
        titel: sessieTitel.trim(),
        doel: sessieDoel.trim(),
        koordinatorAgent: koordinator,
        uitvoerModus,
        gedeeldeContextToegestaan: gedeeldeContext,
        stappen: stappenDraft.filter((s) => s.opdracht.trim()),
      });
      setMelding({ ok: true, tekst: tr('Сесію контрольованої взаємодії агентів створено.', 'Samenwerkingssessie tussen agenten aangemaakt.') });
      setSessieTitel('');
      setSessieDoel('');
      setToonNieuweSessie(false);
      await laad();
    } catch (err) {
      setMelding({ ok: false, tekst: String((err as Error)?.message || 'SAMENWERKING_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const samenwerkingActie = async (sessieId: string, actie: string, stapId?: string) => {
    setBezig(true);
    setMelding(null);
    try {
      await api.post('/api/owner/agenten-systeem/samenwerking/starten', {
        ...sessionBody(),
        actie,
        sessieId,
        ...(stapId ? { stapId } : {}),
      });
      await laad();
    } catch (err) {
      setMelding({ ok: false, tekst: String((err as Error)?.message || 'STAP_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const activeerSjabloon = async (sj: AutomatiseringSjabloon) => {
    setBezig(true);
    setMelding(null);
    try {
      await api.post('/api/owner/agenten-systeem/automatisering/uitvoeren', {
        ...sessionBody(),
        actie: 'opslaan',
        sjabloonId: sj.id,
        slug: sj.slug,
        titel: uk ? sj.titelUk : sj.titelNl,
        doel: uk ? sj.doelUk : sj.doelNl,
        agentSlug: sj.aanbevolenAgent,
      });
      setMelding({ ok: true, tekst: tr(`Шаблон «${sj.titelUk}» додано до потоків автоматизації простору.`, `Sjabloon «${sj.titelNl}» toegevoegd aan uw automatiseringsstromen.`) });
      await laad();
    } catch (err) {
      setMelding({ ok: false, tekst: String((err as Error)?.message || 'SJABLOON_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const bewaarEigenStroom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBezig(true);
    setMelding(null);
    try {
      const m = MOGELIJKHEDEN_REGISTER.find((x) => x.key === stroomMogelijkheid);
      await api.post('/api/owner/agenten-systeem/automatisering/uitvoeren', {
        ...sessionBody(),
        actie: 'opslaan',
        slug: stroomSlug.trim().toLowerCase(),
        titel: stroomTitel.trim(),
        doel: stroomDoel.trim(),
        agentSlug: stroomAgent,
        stopVoorwaarde,
        stappen: [
          {
            volgorde: 1,
            mogelijkheidId: stroomMogelijkheid,
            titelUk: m ? m.titel.uk : stroomTitel.trim(),
            titelNl: m ? m.titel.nl : stroomTitel.trim(),
            args: {},
          },
        ],
      });
      setMelding({ ok: true, tekst: tr('Власний потік контрольованої автоматизації збережено.', 'Eigen gecontroleerde automatiseringsstroom opgeslagen.') });
      setToonNieuweStroom(false);
      setStroomSlug('');
      setStroomTitel('');
      setStroomDoel('');
      await laad();
    } catch (err) {
      setMelding({ ok: false, tekst: String((err as Error)?.message || 'AUTOMATISERING_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const stroomActie = async (actie: 'starten' | 'pauzeer' | 'hervat' | 'intrekken' | 'annuleer_run', doel: string) => {
    setBezig(true);
    setMelding(null);
    try {
      const antw = await api.post('/api/owner/agenten-systeem/automatisering/uitvoeren', {
        ...sessionBody(),
        actie,
        ...(actie === 'annuleer_run' ? { runId: doel } : { slug: doel }),
      });
      const res = antw.data as { run?: AiAutomatiseringRun };
      if (actie === 'starten' && res.run) {
        setMelding({
          ok: res.run.status !== 'mislukt',
          tekst: tr(
            `Запуск завершено зі станом «${res.run.status}»${res.run.foutCode ? ` (${res.run.foutCode})` : ''}.`,
            `Uitvoering geëindigd met status «${res.run.status}»${res.run.foutCode ? ` (${res.run.foutCode})` : ''}.`,
          ),
        });
      }
      await laad();
    } catch (err) {
      setMelding({ ok: false, tekst: String((err as Error)?.message || 'ACTIE_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }}>
      {melding ? (
        <div className={`acs-melding ${melding.ok ? 'acs-melding-ok' : 'acs-melding-fout'}`} role='status'>
          {melding.ok ? <Check size={16} aria-hidden='true' /> : <ShieldAlert size={16} aria-hidden='true' />}
          <span>{melding.tekst}</span>
        </div>
      ) : null}

      {modus !== 'automatisering' ? (
        <section className='acs-kaart' data-acs-samenwerking='1'>
          <header className='acs-kaart-kop'>
            <div>
              <h2><ArrowRightLeft size={18} aria-hidden='true' style={{ verticalAlign: 'text-bottom', marginRight: 8 }} />{tr('Контрольована взаємодія між агентами', 'Gecontroleerde samenwerking tussen agenten')}</h2>
              <p>
                {tr(
                  'Передача доручень і результатів між підключеними агентами (послідовно або паралельно) з явною перевіркою результату, захистом від нескінченних циклів і можливістю повторити або скасувати будь-який крок.',
                  'Overdracht van opdrachten en resultaten tussen gekoppelde agenten (volgorde of parallel) met resultaatcontrole, lusbeveiliging en mogelijkheid tot herhalen of annuleren.',
                )}
              </p>
            </div>
            <button type='button' className='acs-knop acs-knop-primair' onClick={() => setToonNieuweSessie((v) => !v)} data-samenwerking-nieuw='1'>
              <Plus size={14} aria-hidden='true' />
              <span>{toonNieuweSessie ? tr('Закрити форму', 'Formulier sluiten') : tr('Нова сесія взаємодії', 'Nieuwe samenwerkingssessie')}</span>
            </button>
          </header>

          {toonNieuweSessie ? (
            <form className='acs-rij' onSubmit={(e) => void startSamenwerking(e)} data-samenwerking-form='1'>
              <div className='acs-form-raster'>
                <div className='acs-veld-groep'>
                  <label htmlFor='acs-sam-titel'>{tr('Назва сесії взаємодії', 'Titel van de sessie')}</label>
                  <input id='acs-sam-titel' className='acs-veld' required value={sessieTitel} onChange={(e) => setSessieTitel(e.target.value)} placeholder={tr('Аналіз пошти та підготовка плану на Дошці', 'E-mailanalyse en bordplan voorbereiden')} />
                </div>
                <div className='acs-veld-groep'>
                  <label htmlFor='acs-sam-koord'>{tr('Агент-координатор', 'Coördinerende agent')}</label>
                  <select id='acs-sam-koord' className='acs-select' value={koordinator} onChange={(e) => setKoordinator(e.target.value as AgentSlug)}>
                    {zichtbareV2Agenten().map((a) => <option key={a.slug} value={a.slug}>{a.naam}</option>)}
                  </select>
                </div>
                <div className='acs-veld-groep'>
                  <label htmlFor='acs-sam-modus'>{tr('Порядок виконання кроків', 'Uitvoeringswijze')}</label>
                  <select id='acs-sam-modus' className='acs-select' value={uitvoerModus} onChange={(e) => setUitvoerModus(e.target.value as 'volgorde' | 'parallel')}>
                    <option value='volgorde'>{tr('Послідовно (крок за кроком)', 'Op volgorde (stap voor stap)')}</option>
                    <option value='parallel'>{tr('Паралельно (незалежні гілки)', 'Parallel (gelijktijdige stappen)')}</option>
                  </select>
                </div>
                <div className='acs-veld-groep'>
                  <label>{tr('Спільний контекст у межах сесії', 'Gedeelde context binnen sessie')}</label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 'var(--tik-hoogte)' }}>
                    <input type='checkbox' checked={gedeeldeContext} onChange={(e) => setGedeeldeContext(e.target.checked)} />
                    <span>{tr('Дозволити учасникам читати передані ключі контексту', 'Deelnemers toegang geven tot opgegeven contextsleutels')}</span>
                  </label>
                </div>
                <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor='acs-sam-doel'>{tr('Мета та критерії перевірки результату', 'Doel en controlecriteria')}</label>
                  <textarea id='acs-sam-doel' className='acs-tekstvak' value={sessieDoel} onChange={(e) => setSessieDoel(e.target.value)} />
                </div>
              </div>

              <div className='acs-lijst'>
                <strong>{tr('Кроки передачі між агентами (самопередачі та цикли відхиляються сервером)', 'Overdrachtsstappen tussen agenten (zelflussen en pingpong worden geweigerd)')}</strong>
                {stappenDraft.map((st, idx) => (
                  <div key={idx} className='acs-form-raster' style={{ alignItems: 'end' }}>
                    <div className='acs-veld-groep'>
                      <label>{tr(`Крок ${idx + 1}: від кого`, `Stap ${idx + 1}: van`)}</label>
                      <select className='acs-select' value={st.vanAgent} onChange={(e) => {
                        const kopie = [...stappenDraft];
                        kopie[idx] = { ...st, vanAgent: e.target.value as AgentSlug };
                        setStappenDraft(kopie);
                      }}>
                        {zichtbareV2Agenten().map((a) => <option key={a.slug} value={a.slug}>{a.naam}</option>)}
                      </select>
                    </div>
                    <div className='acs-veld-groep'>
                      <label>{tr('Кому доручено', 'Naar agent')}</label>
                      <select className='acs-select' value={st.naarAgent} onChange={(e) => {
                        const kopie = [...stappenDraft];
                        kopie[idx] = { ...st, naarAgent: e.target.value as AgentSlug };
                        setStappenDraft(kopie);
                      }}>
                        {zichtbareV2Agenten().map((a) => <option key={a.slug} value={a.slug}>{a.naam}</option>)}
                      </select>
                    </div>
                    <div className='acs-veld-groep'>
                      <label>{tr('Доручення на кроці', 'Opdracht voor deze stap')}</label>
                      <input className='acs-veld' required value={st.opdracht} onChange={(e) => {
                        const kopie = [...stappenDraft];
                        kopie[idx] = { ...st, opdracht: e.target.value };
                        setStappenDraft(kopie);
                      }} placeholder={tr('Що саме виконати і що повернути…', 'Wat precies uitvoeren en terugkoppelen…')} />
                    </div>
                  </div>
                ))}
                <div className='acs-knoppen-rij'>
                  <button
                    type='button'
                    className='acs-knop acs-knop-klein'
                    disabled={stappenDraft.length >= 8}
                    onClick={() => setStappenDraft([...stappenDraft, { vanAgent: koordinator, naarAgent: 'gemini', opdracht: '', mogelijkheidId: '' }])}
                  >
                    <Plus size={13} aria-hidden='true' />
                    <span>{tr('Додати крок', 'Stap toevoegen')}</span>
                  </button>
                  {stappenDraft.length > 1 ? (
                    <button type='button' className='acs-knop acs-knop-klein' onClick={() => setStappenDraft(stappenDraft.slice(0, -1))}>
                      {tr('Прибрати останній крок', 'Laatste stap weghalen')}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className='acs-knoppen-rij'>
                <button type='submit' className='acs-knop acs-knop-primair' disabled={bezig}>
                  {tr('Запустити сесію взаємодії', 'Samenwerkingssessie starten')}
                </button>
              </div>
            </form>
          ) : null}

          {sessies.length === 0 ? (
            <p className='acs-agent-uitleg'>{tr('Активних сесій взаємодії між агентами ще немає.', 'Er zijn nog geen actieve samenwerkingssessies tussen agenten.')}</p>
          ) : (
            <div className='acs-lijst'>
              {sessies.map((s) => (
                <article key={s.id} className='acs-rij' data-samenwerking-sessie={s.id}>
                  <div className='acs-rij-hoofd'>
                    <div className='acs-rij-titel'>
                      <span>{s.titel}</span>
                      <span className={`acs-pil ${s.status === 'afgerond' ? 'acs-pil-ok' : s.status === 'geannuleerd' || s.status === 'mislukt' ? 'acs-pil-fout' : 'acs-pil-info'}`}>
                        {s.status}
                      </span>
                      <span className='acs-pil'>{s.uitvoerModus === 'parallel' ? tr('Паралельно', 'Parallel') : tr('Послідовно', 'Volgorde')}</span>
                      <span className='acs-pil'>{tr(`Координатор: ${s.koordinatorAgent}`, `Coördinator: ${s.koordinatorAgent}`)}</span>
                    </div>
                    {s.status !== 'afgerond' && s.status !== 'geannuleerd' ? (
                      <button type='button' className='acs-knop acs-knop-klein acs-knop-gevaar' disabled={bezig} onClick={() => void samenwerkingActie(s.id, 'annuleren')}>
                        <X size={13} aria-hidden='true' />
                        <span>{tr('Скасувати сесію', 'Sessie annuleren')}</span>
                      </button>
                    ) : null}
                  </div>
                  {s.doel ? <p className='acs-agent-uitleg'>{s.doel}</p> : null}
                  {s.stappen.length > 0 ? (
                    <div className='acs-lijst'>
                      {s.stappen.map((st) => (
                        <div key={st.id} className='acs-schakel-rij'>
                          <div>
                            <strong>#{st.volgorde} · {st.vanAgent} → {st.naarAgent}</strong>{' '}
                            <span className='acs-pil'>{st.status}</span>{' '}
                            <span className='acs-pil'>{tr(`спроба ${st.poging}`, `poging ${st.poging}`)}</span>
                            <p className='acs-agent-uitleg' style={{ marginTop: 4 }}>{st.opdracht}</p>
                            {st.resultaat ? <small>{tr('Результат:', 'Resultaat:')} {st.resultaat}</small> : null}
                          </div>
                          {s.status !== 'geannuleerd' && st.status !== 'goedgekeurd' ? (
                            <div className='acs-knoppen-rij'>
                              <button type='button' className='acs-knop acs-knop-klein acs-knop-primair' disabled={bezig} onClick={() => void samenwerkingActie(s.id, 'goedkeuren', st.id)}>
                                <Check size={13} aria-hidden='true' /><span>{tr('Схвалити крок', 'Goedkeuren')}</span>
                              </button>
                              <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => void samenwerkingActie(s.id, 'herhalen', st.id)}>
                                <RotateCcw size={13} aria-hidden='true' /><span>{tr('Повторити', 'Herhalen')}</span>
                              </button>
                              <button type='button' className='acs-knop acs-knop-klein acs-knop-gevaar' disabled={bezig} onClick={() => void samenwerkingActie(s.id, 'afwijzen', st.id)}>
                                {tr('Відхилити', 'Afwijzen')}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {modus !== 'samenwerking' ? (
        <section className='acs-kaart' data-acs-automatisering='1'>
          <header className='acs-kaart-kop'>
            <div>
              <h2><Workflow size={18} aria-hidden='true' style={{ verticalAlign: 'text-bottom', marginRight: 8 }} />{tr('Контрольована автоматизація та робочі послідовності', 'Gecontroleerde automatisering en werkstromen')}</h2>
              <p>
                {tr(
                  'Жодної безконтрольної фонової активності: кожна послідовність виконується виключно у межах дозволів відповідального агента, має часовий ліміт, умову зупинки та ставить дії із зовнішніми наслідками у чергу підтвердження власника.',
                  'Geen ongecontroleerde achtergrondacties: elke stroom draait strikt binnen de rechten van de gekozen agent, heeft een tijdslimiet en plaatst schrijfacties altijd in de goedkeuringsrij.',
                )}
              </p>
            </div>
            <button type='button' className='acs-knop acs-knop-primair' onClick={() => setToonNieuweStroom((v) => !v)} data-automatisering-nieuw='1'>
              <Plus size={14} aria-hidden='true' />
              <span>{toonNieuweStroom ? tr('Закрити конструктор', 'Samensteller sluiten') : tr('Власна послідовність', 'Eigen werkstroom')}</span>
            </button>
          </header>

          {toonNieuweStroom ? (
            <form className='acs-rij' onSubmit={(e) => void bewaarEigenStroom(e)} data-automatisering-form='1'>
              <div className='acs-form-raster'>
                <div className='acs-veld-groep'>
                  <label htmlFor='acs-aut-slug'>{tr('Ідентифікатор потоку (латиницею)', 'Sleutel van de stroom')}</label>
                  <input id='acs-aut-slug' className='acs-veld' required value={stroomSlug} onChange={(e) => setStroomSlug(e.target.value)} placeholder='ochtend-bord-controle' />
                </div>
                <div className='acs-veld-groep'>
                  <label htmlFor='acs-aut-titel'>{tr('Назва послідовності', 'Titel van de stroom')}</label>
                  <input id='acs-aut-titel' className='acs-veld' required value={stroomTitel} onChange={(e) => setStroomTitel(e.target.value)} />
                </div>
                <div className='acs-veld-groep'>
                  <label htmlFor='acs-aut-agent'>{tr('Відповідальний агент', 'Verantwoordelijke agent')}</label>
                  <select id='acs-aut-agent' className='acs-select' value={stroomAgent} onChange={(e) => setStroomAgent(e.target.value as AgentSlug)}>
                    {zichtbareV2Agenten().map((a) => <option key={a.slug} value={a.slug}>{a.naam}</option>)}
                  </select>
                </div>
                <div className='acs-veld-groep'>
                  <label htmlFor='acs-aut-stop'>{tr('Умова зупинки', 'Stopvoorwaarde')}</label>
                  <select id='acs-aut-stop' className='acs-select' value={stopVoorwaarde} onChange={(e) => setStopVoorwaarde(e.target.value as 'bij_fout' | 'bij_bevestiging' | 'voltooid')}>
                    <option value='bij_bevestiging'>{tr('Зупинятися на підтвердженні та помилках', 'Stoppen bij bevestiging en fouten')}</option>
                    <option value='bij_fout'>{tr('Зупинятися при першій помилці', 'Stoppen bij eerste fout')}</option>
                    <option value='voltooid'>{tr('Виконати всі кроки читання', 'Alle leesstappen voltooien')}</option>
                  </select>
                </div>
                <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor='acs-aut-mog'>{tr('Службова операція з Єдиного реєстру можливостей', 'Operatie uit het mogelijkhedenregister')}</label>
                  <select id='acs-aut-mog' className='acs-select' value={stroomMogelijkheid} onChange={(e) => setStroomMogelijkheid(e.target.value)}>
                    {MOGELIJKHEDEN_REGISTER.filter((m) => m.staat !== 'in-ontwikkeling' && m.vereisteRechten.kant === 'gebruiker').map((m) => (
                      <option key={m.key} value={m.key}>
                        {uk ? m.titel.uk : m.titel.nl} ({m.key})
                      </option>
                    ))}
                  </select>
                </div>
                <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor='acs-aut-doel'>{tr('Мета та обмеження', 'Doel en begrenzing')}</label>
                  <input id='acs-aut-doel' className='acs-veld' value={stroomDoel} onChange={(e) => setStroomDoel(e.target.value)} />
                </div>
              </div>
              <div className='acs-knoppen-rij'>
                <button type='submit' className='acs-knop acs-knop-primair' disabled={bezig}>
                  {tr('Зберегти робочу послідовність', 'Werkstroom opslaan')}
                </button>
              </div>
            </form>
          ) : null}

          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>{tr('Канонічні шаблони безпечної автоматизації', 'Canonieke sjablonen voor veilige automatisering')}</h3>
            <div className='acs-diensten-raster'>
              {sjablonen.map((sj) => (
                <article key={sj.id} className='acs-dienst-kaart' data-automatisering-sjabloon={sj.id}>
                  <div>
                    <strong>{uk ? sj.titelUk : sj.titelNl}</strong>
                    <p className='acs-agent-uitleg' style={{ marginTop: 4 }}>{uk ? sj.doelUk : sj.doelNl}</p>
                  </div>
                  <div className='acs-knoppen-rij'>
                    <span className='acs-pil'>{v2Agent(sj.aanbevolenAgent).naam}</span>
                    <span className='acs-pil'>{tr(`Кроків: ${sj.stappen.length}`, `Stappen: ${sj.stappen.length}`)}</span>
                    <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => void activeerSjabloon(sj)}>
                      <Plus size={13} aria-hidden='true' /><span>{tr('Увімкнути у просторі', 'Activeren')}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {stromen.length > 0 ? (
            <div className='acs-lijst'>
              <h3 style={{ margin: '8px 0 4px', fontSize: 15 }}>{tr('Налаштовані потоки автоматизації вашого простору', 'Ingerichte automatiseringsstromen in uw ruimte')}</h3>
              {stromen.map((st) => (
                <article key={st.id} className='acs-rij' data-automatisering-stroom={st.slug}>
                  <div className='acs-rij-hoofd'>
                    <div className='acs-rij-titel'>
                      <span>{st.titel}</span>
                      <code className='acs-code'>{st.slug}</code>
                      <span className={`acs-pil ${st.status === 'actief' ? 'acs-pil-ok' : st.status === 'gepauzeerd' ? 'acs-pil-warn' : 'acs-pil-fout'}`}>{st.status}</span>
                      <span className='acs-pil'>{v2Agent(st.agentSlug).naam}</span>
                      <span className='acs-pil'>{tr(`Ліміт: ${st.tijdslimietSec} с`, `Limiet: ${st.tijdslimietSec} s`)}</span>
                    </div>
                    <div className='acs-knoppen-rij'>
                      {st.status === 'actief' ? (
                        <>
                          <button type='button' className='acs-knop acs-knop-klein acs-knop-primair' disabled={bezig} onClick={() => void stroomActie('starten', st.slug)} data-stroom-start={st.slug}>
                            <Play size={13} aria-hidden='true' /><span>{tr('Виконати зараз', 'Nu uitvoeren')}</span>
                          </button>
                          <button type='button' className='acs-knop acs-knop-klein' disabled={bezig} onClick={() => void stroomActie('pauzeer', st.slug)}>
                            <Pause size={13} aria-hidden='true' /><span>{tr('Призупинити', 'Pauzeren')}</span>
                          </button>
                        </>
                      ) : st.status === 'gepauzeerd' ? (
                        <button type='button' className='acs-knop acs-knop-klein acs-knop-primair' disabled={bezig} onClick={() => void stroomActie('hervat', st.slug)}>
                          <Play size={13} aria-hidden='true' /><span>{tr('Відновити', 'Hervatten')}</span>
                        </button>
                      ) : null}
                      {st.status !== 'ingetrokken' ? (
                        <button type='button' className='acs-knop acs-knop-klein acs-knop-gevaar' disabled={bezig} onClick={() => void stroomActie('intrekken', st.slug)}>
                          <Square size={13} aria-hidden='true' /><span>{tr('Відкликати', 'Intrekken')}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {st.doel ? <p className='acs-agent-uitleg'>{st.doel}</p> : null}
                  <div className='acs-agent-meta'>
                    <span>{tr('Необхідні права:', 'Vereiste rechten:')} {st.vereisteRechten.join(', ')}</span>
                    <span>{tr('Зупинка:', 'Stopregel:')} {st.stopVoorwaarde}</span>
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          {runs.length > 0 ? (
            <div className='acs-lijst'>
              <h3 style={{ margin: '8px 0 4px', fontSize: 15 }}>{tr('Журнал запусків автоматизації', 'Uitvoeringslogboek van automatiseringen')}</h3>
              {runs.slice(0, 10).map((r) => (
                <div key={r.id} className='acs-schakel-rij'>
                  <div>
                    <strong>{v2Agent(r.agentSlug).naam}</strong> · <span className={`acs-pil ${r.status === 'geslaagd' ? 'acs-pil-ok' : r.status === 'wacht_op_bevestiging' ? 'acs-pil-warn' : 'acs-pil-fout'}`}>{r.status}</span>{' '}
                    <small>{new Date(r.gestartOp).toLocaleString(uk ? 'uk-UA' : 'nl-BE')}</small>
                    {r.foutCode ? <small> · {r.foutCode}</small> : null}
                    {r.stapResultaten.length > 0 ? (
                      <div className='acs-agent-meta' style={{ marginTop: 4 }}>
                        {r.stapResultaten.map((sr) => (
                          <span key={sr.volgorde} className='acs-pil'>
                            #{sr.volgorde} {sr.mogelijkheidId}: {sr.status} ({sr.duurMs} мс)
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {(r.status === 'bezig' || r.status === 'wacht_op_bevestiging') ? (
                    <button type='button' className='acs-knop acs-knop-klein acs-knop-gevaar' disabled={bezig} onClick={() => void stroomActie('annuleer_run', r.id)}>
                      {tr('Зупинити запуск', 'Uitvoering stoppen')}
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
