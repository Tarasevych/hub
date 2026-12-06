// Панель Єдиного розуміння Mijn Ruimte — керування знаннями та перевірка контексту для агентів (AGENTEN-001, Розділ 4).
// Paneel voor het gedeelde kennismodel van Mijn Ruimte: doorzoeken, herindexeren en per ruimte en agent beheren.

import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Check, Plus, RefreshCw, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody } from '../../agenten-gegevens';
import type { Tr } from '../../mcp-ui';
import { V2_AGENTEN, type AgentSlug } from '../../../shared/connector-v2/agenten';
import { zichtbareV2Agenten } from '../../connector-v2/zichtbare-agenten';
import {
  KENNIS_AFDELINGEN,
  KENNIS_AFDELING_LABELS,
  type AgentKennisToegang,
  type KennisAfdeling,
  type MijnRuimteKennisBron,
} from '../../../shared/agenten-systeem-model';

interface KennisAntwoord {
  ruimte: 'prive' | 'technisch';
  agent: AgentSlug | null;
  toegang: AgentKennisToegang | null;
  items: MijnRuimteKennisBron[];
  lopendeTakenSamenvatting: Array<{ taakSleutel: string; titel: string; status: string; huidigeAgent: string }>;
}

const LEEG_FORM = {
  sleutel: '',
  afdeling: 'documentatie' as KennisAfdeling,
  titelUk: '',
  titelNl: '',
  samenvattingUk: '',
  samenvattingNl: '',
  inhoudUk: '',
  inhoudNl: '',
  bronPad: '',
  tagsTekst: '',
  toegestaneAgenten: [] as AgentSlug[],
};

export default function KennisModelPaneel({
  tr,
  vastAgent,
}: {
  tr: Tr;
  vastAgent?: AgentSlug;
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const [zoek, setZoek] = useState('');
  const [afdeling, setAfdeling] = useState('');
  const [voorbeeldAgent, setVoorbeeldAgent] = useState<string>(vastAgent ?? '');
  const [data, setData] = useState<KennisAntwoord | null>(null);
  const [openSleutel, setOpenSleutel] = useState<string | null>(null);
  const [toonForm, setToonForm] = useState(false);
  const [form, setForm] = useState(LEEG_FORM);
  const [laden, setLaden] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string } | null>(null);

  useEffect(() => {
    if (vastAgent) setVoorbeeldAgent(vastAgent);
  }, [vastAgent]);

  const laad = useCallback(async () => {
    setLaden(true);
    try {
      const antw = await api.post('/api/owner/agenten-systeem/kennis/zoeken', {
        ...sessionBody(),
        zoek: zoek.trim() || undefined,
        afdeling: afdeling || undefined,
        agent: voorbeeldAgent || undefined,
        limiet: 40,
      });
      setData(antw.data as KennisAntwoord);
    } catch (e) {
      setMelding({ ok: false, tekst: String((e as Error)?.message || 'KENNIS_FOUT') });
    } finally {
      setLaden(false);
    }
  }, [zoek, afdeling, voorbeeldAgent]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const herindexeer = async () => {
    setBezig(true);
    setMelding(null);
    try {
      const antw = await api.post('/api/owner/agenten-systeem/kennis/indexeer', { ...sessionBody() });
      const res = antw.data as { gecontroleerd: number; bijgewerkt: number; ingebouwd: number };
      setMelding({
        ok: true,
        tekst: tr(
          `Переіндексовано: перевірено власних джерел — ${res.gecontroleerd}, оновлено відбитків SHA-256 — ${res.bijgewerkt}, системних канонічних джерел — ${res.ingebouwd}.`,
          `Geherindexeerd: ${res.gecontroleerd} eigen bronnen gecontroleerd, ${res.bijgewerkt} SHA-256-controlesommen bijgewerkt, ${res.ingebouwd} ingebouwde bronnen actief.`,
        ),
      });
      await laad();
    } catch (e) {
      setMelding({ ok: false, tekst: String((e as Error)?.message || 'INDEXEER_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const bewaar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBezig(true);
    setMelding(null);
    try {
      await api.post('/api/owner/agenten-systeem/kennis/opslaan', {
        ...sessionBody(),
        sleutel: form.sleutel.trim().toLowerCase(),
        afdeling: form.afdeling,
        titelUk: form.titelUk.trim(),
        titelNl: form.titelNl.trim() || form.titelUk.trim(),
        samenvattingUk: form.samenvattingUk.trim(),
        samenvattingNl: form.samenvattingNl.trim() || form.samenvattingUk.trim(),
        inhoudUk: form.inhoudUk.trim(),
        inhoudNl: form.inhoudNl.trim() || form.inhoudUk.trim(),
        bronPad: form.bronPad.trim(),
        tags: form.tagsTekst.split(',').map((s) => s.trim()).filter(Boolean),
        toegestaneAgenten: form.toegestaneAgenten,
      });
      setMelding({ ok: true, tekst: tr('Джерело знань збережено й проіндексовано.', 'Kennisbron opgeslagen en geïndexeerd.') });
      setToonForm(false);
      setForm(LEEG_FORM);
      await laad();
    } catch (err) {
      setMelding({ ok: false, tekst: String((err as Error)?.message || 'OPSLAAN_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const verwijder = async (sleutel: string) => {
    setBezig(true);
    setMelding(null);
    try {
      await api.post('/api/owner/agenten-systeem/kennis/verwijderen', { ...sessionBody(), sleutel });
      setMelding({ ok: true, tekst: tr(`Джерело «${sleutel}» вилучено.`, `Kennisbron «${sleutel}» verwijderd.`) });
      await laad();
    } catch (err) {
      setMelding({ ok: false, tekst: String((err as Error)?.message || 'VERWIJDER_FOUT') });
    } finally {
      setBezig(false);
    }
  };

  const bewerkBron = (b: MijnRuimteKennisBron) => {
    setForm({
      sleutel: b.sleutel,
      afdeling: b.afdeling,
      titelUk: b.titelUk,
      titelNl: b.titelNl,
      samenvattingUk: b.samenvattingUk,
      samenvattingNl: b.samenvattingNl,
      inhoudUk: b.inhoudUk,
      inhoudNl: b.inhoudNl,
      bronPad: b.bronPad,
      tagsTekst: b.tags.join(', '),
      toegestaneAgenten: b.toegestaneAgenten.filter((x): x is AgentSlug => V2_AGENTEN.some((a) => a.slug === x)),
    });
    setToonForm(true);
  };

  const wisselAgentInForm = (slug: AgentSlug) => {
    setForm((f) => ({
      ...f,
      toegestaneAgenten: f.toegestaneAgenten.includes(slug)
        ? f.toegestaneAgenten.filter((x) => x !== slug)
        : [...f.toegestaneAgenten, slug],
    }));
  };

  return (
    <section className='acs-kaart' data-acs-kennis='1'>
      <header className='acs-kaart-kop'>
        <div>
          <h2>{tr('Єдине розуміння Mijn Ruimte (модель знань)', 'Gedeeld begrip van Mijn Ruimte (kennismodel)')}</h2>
          <p>
            {tr(
              'Дозволений контекст про будову сайту, навігацію, служби, інструкції та правила взаємодії. Знання ніколи не передаються всім агентам без розбору: особисті та технічні розділи вимкнені за замовчуванням і контролюються окремо.',
              'Toegestane context over site-opbouw, navigatie, diensten, richtlijnen en samenwerkingsregels. Kennis gaat nooit automatisch naar elke agent: persoonlijke en technische afdelingen staan standaard uit.',
            )}
          </p>
        </div>
        <div className='acs-knoppen-rij'>
          <button type='button' className='acs-knop' disabled={bezig} onClick={() => void herindexeer()} data-kennis-indexeer='1'>
            <RefreshCw size={14} aria-hidden='true' />
            <span>{tr('Перевірити актуальність (SHA-256)', 'Actualiteit controleren (SHA-256)')}</span>
          </button>
          <button type='button' className='acs-knop acs-knop-primair' onClick={() => { setForm(LEEG_FORM); setToonForm((v) => !v); }} data-kennis-nieuw='1'>
            <Plus size={14} aria-hidden='true' />
            <span>{toonForm ? tr('Сховати форму', 'Formulier sluiten') : tr('Додати джерело знань', 'Kennisbron toevoegen')}</span>
          </button>
        </div>
      </header>

      {melding ? (
        <div className={`acs-melding ${melding.ok ? 'acs-melding-ok' : 'acs-melding-fout'}`} role='status'>
          {melding.ok ? <Check size={16} aria-hidden='true' /> : <ShieldAlert size={16} aria-hidden='true' />}
          <span>{melding.tekst}</span>
        </div>
      ) : null}

      {toonForm ? (
        <form className='acs-rij' onSubmit={(e) => void bewaar(e)} data-kennis-form='1'>
          <h3>{tr('Створення або оновлення джерела знань простору', 'Kennisbron van deze ruimte aanmaken of bijwerken')}</h3>
          <div className='acs-form-raster'>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-sleutel'>{tr('Сталий ключ джерела', 'Vaste sleutel')}</label>
              <input
                id='acs-kennis-sleutel'
                className='acs-veld'
                required
                value={form.sleutel}
                onChange={(e) => setForm({ ...form, sleutel: e.target.value })}
                placeholder='mijn-ruimte.eigen-richtlijn'
              />
            </div>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-afdeling'>{tr('Розділ знань', 'Kennisafdeling')}</label>
              <select
                id='acs-kennis-afdeling'
                className='acs-select'
                value={form.afdeling}
                onChange={(e) => setForm({ ...form, afdeling: e.target.value as KennisAfdeling })}
              >
                {KENNIS_AFDELINGEN.filter((k) => data?.ruimte === 'technisch' || k !== 'technisch').map((k) => (
                  <option key={k} value={k}>
                    {uk ? KENNIS_AFDELING_LABELS[k].uk : KENNIS_AFDELING_LABELS[k].nl}
                  </option>
                ))}
              </select>
            </div>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-bronpad'>{tr('Посилання на першоджерело', 'Verwijzing naar bron')}</label>
              <input
                id='acs-kennis-bronpad'
                className='acs-veld'
                value={form.bronPad}
                onChange={(e) => setForm({ ...form, bronPad: e.target.value })}
                placeholder='docs/agenten/...'
              />
            </div>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-tags'>{tr('Тематичні мітки (через кому)', 'Labels (kommagescheiden)')}</label>
              <input
                id='acs-kennis-tags'
                className='acs-veld'
                value={form.tagsTekst}
                onChange={(e) => setForm({ ...form, tagsTekst: e.target.value })}
                placeholder='structuur, mail, regels'
              />
            </div>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-titel-uk'>{tr('Заголовок українською', 'Titel (Oekraïens)')}</label>
              <input
                id='acs-kennis-titel-uk'
                className='acs-veld'
                required
                value={form.titelUk}
                onChange={(e) => setForm({ ...form, titelUk: e.target.value })}
              />
            </div>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-titel-nl'>{tr('Заголовок нідерландською', 'Titel (Nederlands)')}</label>
              <input
                id='acs-kennis-titel-nl'
                className='acs-veld'
                value={form.titelNl}
                onChange={(e) => setForm({ ...form, titelNl: e.target.value })}
              />
            </div>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-sam-uk'>{tr('Короткий опис українською', 'Samenvatting (Oekraïens)')}</label>
              <input
                id='acs-kennis-sam-uk'
                className='acs-veld'
                value={form.samenvattingUk}
                onChange={(e) => setForm({ ...form, samenvattingUk: e.target.value })}
              />
            </div>
            <div className='acs-veld-groep'>
              <label htmlFor='acs-kennis-sam-nl'>{tr('Короткий опис нідерландською', 'Samenvatting (Nederlands)')}</label>
              <input
                id='acs-kennis-sam-nl'
                className='acs-veld'
                value={form.samenvattingNl}
                onChange={(e) => setForm({ ...form, samenvattingNl: e.target.value })}
              />
            </div>
            <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
              <label htmlFor='acs-kennis-inhoud-uk'>{tr('Зміст українською (без секретів і приватного листування)', 'Inhoud in het Oekraïens (zonder geheimen of privéberichten)')}</label>
              <textarea
                id='acs-kennis-inhoud-uk'
                className='acs-tekstvak'
                required
                value={form.inhoudUk}
                onChange={(e) => setForm({ ...form, inhoudUk: e.target.value })}
              />
            </div>
            <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
              <label htmlFor='acs-kennis-inhoud-nl'>{tr('Зміст нідерландською (необов’язково — інакше дублюється основний)', 'Inhoud in het Nederlands (optioneel)')}</label>
              <textarea
                id='acs-kennis-inhoud-nl'
                className='acs-tekstvak'
                value={form.inhoudNl}
                onChange={(e) => setForm({ ...form, inhoudNl: e.target.value })}
              />
            </div>
            <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
              <label>{tr('Обмежити доступ лише вибраним агентам (порожньо = за правилами розділу знань)', 'Toegang beperken tot specifieke agenten (leeg = volgens afdelingsrechten)')}</label>
              <div className='acs-knoppen-rij'>
                {zichtbareV2Agenten().map((ag) => {
                  const aan = form.toegestaneAgenten.includes(ag.slug);
                  return (
                    <button
                      key={ag.slug}
                      type='button'
                      className={`acs-knop acs-knop-klein${aan ? ' acs-knop-primair' : ''}`}
                      onClick={() => wisselAgentInForm(ag.slug)}
                    >
                      {ag.naam}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className='acs-knoppen-rij'>
            <button type='submit' className='acs-knop acs-knop-primair' disabled={bezig}>
              {tr('Зберегти джерело знань', 'Kennisbron opslaan')}
            </button>
            <button type='button' className='acs-knop' onClick={() => setToonForm(false)}>
              {tr('Скасувати', 'Annuleren')}
            </button>
          </div>
        </form>
      ) : null}

      <div className='acs-filter-balk'>
        <div style={{ position: 'relative', flex: '1 1 240px', display: 'flex', alignItems: 'center' }}>
          <Search size={15} aria-hidden='true' style={{ position: 'absolute', left: 12, color: 'var(--muted)', pointerEvents: 'none' }} />
          <input
            type='search'
            className='acs-veld acs-veld-zoek'
            style={{ paddingLeft: 34, width: '100%' }}
            value={zoek}
            onChange={(e) => setZoek(e.target.value)}
            placeholder={tr('Пошук у базі знань Mijn Ruimte…', 'Zoeken in de Mijn Ruimte-kennisbank…')}
            aria-label={tr('Пошук у базі знань', 'Zoeken in kennisbank')}
          />
        </div>

        <select className='acs-select' value={afdeling} onChange={(e) => setAfdeling(e.target.value)} aria-label={tr('Розділ знань', 'Kennisafdeling')}>
          <option value=''>{tr('Усі розділи знань', 'Alle kennisafdelingen')}</option>
          {KENNIS_AFDELINGEN.map((k) => (
            <option key={k} value={k}>{uk ? KENNIS_AFDELING_LABELS[k].uk : KENNIS_AFDELING_LABELS[k].nl}</option>
          ))}
        </select>

        {!vastAgent ? (
          <select className='acs-select' value={voorbeeldAgent} onChange={(e) => setVoorbeeldAgent(e.target.value)} aria-label={tr('Перевірити видимість очима агента', 'Zichtbaarheid bekijken vanuit agent')}>
            <option value=''>{tr('Очима власника простору (усе)', 'Weergave van eigenaar (volledig)')}</option>
            {zichtbareV2Agenten().map((a) => (
              <option key={a.slug} value={a.slug}>{tr(`Очима агента: ${a.naam}`, `Zichtbaar voor: ${a.naam}`)}</option>
            ))}
          </select>
        ) : null}
      </div>

      {laden && !data ? <p className='acs-agent-uitleg'>{tr('Завантаження джерел знань…', 'Kennisbronnen laden…')}</p> : null}

      {data && data.items.length === 0 ? (
        <p className='acs-agent-uitleg'>{tr('Джерел знань для обраного фільтра або агента немає.', 'Geen kennisbronnen beschikbaar voor dit filter of deze agent.')}</p>
      ) : null}

      {data && data.items.length > 0 ? (
        <div className='acs-lijst'>
          {data.items.map((b) => {
            const open = openSleutel === b.sleutel;
            const afdInfo = KENNIS_AFDELING_LABELS[b.afdeling];
            return (
              <article key={b.id} className='acs-rij' data-kennis-sleutel={b.sleutel}>
                <div className='acs-rij-hoofd'>
                  <div className='acs-rij-titel'>
                    <BookOpen size={16} aria-hidden='true' />
                    <span>{uk ? b.titelUk : b.titelNl}</span>
                    <code className='acs-code'>{b.sleutel}</code>
                    <span className={`acs-pil ${afdInfo.persoonlijk ? 'acs-pil-warn' : 'acs-pil-info'}`}>
                      {uk ? afdInfo.uk : afdInfo.nl}
                    </span>
                    <span className='acs-pil'>{b.ingebouwd ? tr('Канонічне джерело', 'Ingebouwd') : tr(`Власне · v${b.versie}`, `Eigen · v${b.versie}`)}</span>
                  </div>
                  <div className='acs-knoppen-rij'>
                    <button type='button' className='acs-knop acs-knop-klein' onClick={() => setOpenSleutel(open ? null : b.sleutel)}>
                      {open ? tr('Згорнути текст', 'Inhoud sluiten') : tr('Читати джерело', 'Bron lezen')}
                    </button>
                    {!b.ingebouwd ? (
                      <>
                        <button type='button' className='acs-knop acs-knop-klein' onClick={() => bewerkBron(b)}>
                          {tr('Редагувати', 'Bewerken')}
                        </button>
                        <button type='button' className='acs-knop acs-knop-klein acs-knop-gevaar' disabled={bezig} onClick={() => void verwijder(b.sleutel)}>
                          <Trash2 size={13} aria-hidden='true' />
                          <span>{tr('Вилучити', 'Verwijderen')}</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
                <p className='acs-agent-uitleg'>{uk ? b.samenvattingUk : b.samenvattingNl}</p>
                <div className='acs-agent-meta'>
                  {b.bronPad ? <span>{tr('Першоджерело:', 'Bronpad:')} <code>{b.bronPad}</code></span> : null}
                  <span>SHA-256: <code>{b.bronHash.slice(0, 16)}…</code></span>
                  <span>MCP URI: <code>mr://kennis/bron/{b.sleutel}</code></span>
                  {b.toegestaneAgenten.length > 0 ? (
                    <span>{tr('Лише агенти:', 'Beperkt tot:')} {b.toegestaneAgenten.join(', ')}</span>
                  ) : null}
                </div>
                {open ? (
                  <pre className='acs-code' style={{ whiteSpace: 'pre-wrap', padding: 12, margin: 0, lineHeight: 1.55 }}>
                    {uk ? b.inhoudUk : b.inhoudNl}
                  </pre>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}

      {data && data.lopendeTakenSamenvatting.length > 0 ? (
        <div className='acs-rij'>
          <strong>{tr('Живий контекст активних завдань простору', 'Actuele context van lopende ruimtetaken')}</strong>
          <div className='acs-knoppen-rij'>
            {data.lopendeTakenSamenvatting.map((t) => (
              <span key={t.taakSleutel} className='acs-pil'>
                {t.taakSleutel}: {t.titel} ({t.status}{t.huidigeAgent ? ` · ${t.huidigeAgent}` : ''})
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
