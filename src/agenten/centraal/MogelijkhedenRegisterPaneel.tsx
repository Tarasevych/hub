// Панель перегляду, пошуку й перевірки Єдиного реєстру можливостей Mijn Ruimte (AGENTEN-001, Розділ 3).
// Paneel voor het doorzoeken en inspecteren van het canonieke mogelijkhedenregister van Mijn Ruimte.

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Lock, Search, ShieldAlert } from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody } from '../../agenten-gegevens';
import type { Tr } from '../../mcp-ui';
import { type AgentSlug } from '../../../shared/connector-v2/agenten';
import { zichtbareV2Agenten } from '../../connector-v2/zichtbare-agenten';
import { V2_GROEPEN } from '../../../shared/connector-v2/catalogus';
import {
  MIJN_RUIMTE_DIENSTEN_CATALOGUS,
  type MijnRuimteMogelijkheid,
} from '../../../shared/connector-v2/mogelijkheden-register';

interface RegisterAntwoord {
  ruimte: 'prive' | 'technisch';
  totaal: number;
  pagina: number;
  perPagina: number;
  items: MijnRuimteMogelijkheid[];
  samenvatting: {
    actief: number;
    beperkt: number;
    inOntwikkeling: number;
    groepen: Record<string, number>;
  };
}

export default function MogelijkhedenRegisterPaneel({
  tr,
  vastAgent,
}: {
  tr: Tr;
  vastAgent?: AgentSlug;
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const [zoek, setZoek] = useState('');
  const [categorie, setCategorie] = useState('');
  const [dienst, setDienst] = useState('');
  const [agent, setAgent] = useState<string>(vastAgent ?? '');
  const [risico, setRisico] = useState('');
  const [staat, setStaat] = useState('');
  const [pagina, setPagina] = useState(1);
  const [openSleutel, setOpenSleutel] = useState<string | null>(null);
  const [data, setData] = useState<RegisterAntwoord | null>(null);
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState('');

  useEffect(() => {
    if (vastAgent) setAgent(vastAgent);
  }, [vastAgent]);

  const laad = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/agenten-systeem/mogelijkheden', {
        ...sessionBody(),
        zoek: zoek.trim() || undefined,
        categorie: categorie || undefined,
        dienst: dienst || undefined,
        agent: agent || undefined,
        risico: risico || undefined,
        staat: staat || undefined,
        pagina,
        perPagina: 30,
      });
      setData(res.data as RegisterAntwoord);
    } catch (e) {
      setFout(String((e as Error)?.message || 'REGISTER_FOUT'));
    } finally {
      setLaden(false);
    }
  }, [zoek, categorie, dienst, agent, risico, staat, pagina]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const totaalPaginas = data ? Math.max(1, Math.ceil(data.totaal / data.perPagina)) : 1;

  const risicoPil = (r: string) => {
    if (r === 'kritiek') return <span className='acs-pil acs-pil-fout'>{tr('Критичний ризик', 'Kritiek risico')}</span>;
    if (r === 'hoog') return <span className='acs-pil acs-pil-warn'>{tr('Високий ризик', 'Hoog risico')}</span>;
    if (r === 'midden') return <span className='acs-pil acs-pil-info'>{tr('Середній ризик', 'Middelmatig risico')}</span>;
    return <span className='acs-pil acs-pil-ok'>{tr('Низький ризик', 'Laag risico')}</span>;
  };

  const staatPil = (s: string) => {
    if (s === 'actief') return <span className='acs-pil acs-pil-ok'><Check size={12} aria-hidden='true' />{tr('Активна', 'Actief')}</span>;
    if (s === 'beperkt') return <span className='acs-pil acs-pil-warn'><Lock size={12} aria-hidden='true' />{tr('Із обмеженням', 'Met beperking')}</span>;
    return <span className='acs-pil'>{tr('У розробці', 'In ontwikkeling')}</span>;
  };

  const bevestigingTekst = (b: MijnRuimteMogelijkheid['bevestiging']) => {
    if (b === 'passkey_eigenaar') return tr('Підтвердження ключем доступу власника', 'Bevestiging met passkey van eigenaar');
    if (b === 'gebruiker_klik') return tr('Підтвердження користувачем на сайті', 'Bevestiging door gebruiker op de site');
    return tr('Без додаткового запиту (читання в межах прав)', 'Geen extra klik (lezen binnen rechten)');
  };

  return (
    <section className='acs-kaart' data-acs-mogelijkheden='1'>
      <header className='acs-kaart-kop'>
        <div>
          <h2>{tr('Єдиний реєстр можливостей Mijn Ruimte', 'Uniform mogelijkhedenregister van Mijn Ruimte')}</h2>
          <p>
            {tr(
              'Канонічний перелік усіх службових операцій платформи: єдине джерело для MCP tools/list, MCP tools/call, дозволів користувача, діагностики та перевірок сумісності. Жодна можливість не позначається активною без реального серверного обробника.',
              'Canonieke reeks van alle dienstenoperaties van het platform: één bron voor MCP tools/list, MCP tools/call, gebruikersrechten, diagnose en geschiktheidscontrole. Geen enkele mogelijkheid heet actief zonder echte serveruitvoering.',
            )}
          </p>
        </div>
        {data ? (
          <div className='acs-knoppen-rij'>
            <span className='acs-pil acs-pil-ok'>{tr(`Активних: ${data.samenvatting.actief}`, `Actief: ${data.samenvatting.actief}`)}</span>
            <span className='acs-pil acs-pil-warn'>{tr(`Із умовами: ${data.samenvatting.beperkt}`, `Beperkt: ${data.samenvatting.beperkt}`)}</span>
            {data.samenvatting.inOntwikkeling > 0 ? (
              <span className='acs-pil'>{tr(`У розробці: ${data.samenvatting.inOntwikkeling}`, `In aanbouw: ${data.samenvatting.inOntwikkeling}`)}</span>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className='acs-filter-balk'>
        <div style={{ position: 'relative', flex: '1 1 240px', display: 'flex', alignItems: 'center' }}>
          <Search size={15} aria-hidden='true' style={{ position: 'absolute', left: 12, color: 'var(--muted)', pointerEvents: 'none' }} />
          <input
            type='search'
            className='acs-veld acs-veld-zoek'
            style={{ paddingLeft: 34, width: '100%' }}
            value={zoek}
            onChange={(e) => { setZoek(e.target.value); setPagina(1); }}
            placeholder={tr('Пошук за назвою, ідентифікатором, маршрутом або файлом реалізації…', 'Zoek op titel, kenmerk, serverroute of bronbestand…')}
            aria-label={tr('Пошук у реєстрі можливостей', 'Zoeken in mogelijkhedenregister')}
          />
        </div>

        <select className='acs-select' value={dienst} onChange={(e) => { setDienst(e.target.value); setPagina(1); }} aria-label={tr('Фільтр за службою', 'Filter op dienst')}>
          <option value=''>{tr('Усі служби', 'Alle diensten')}</option>
          {MIJN_RUIMTE_DIENSTEN_CATALOGUS.map((d) => (
            <option key={d.id} value={d.id}>{uk ? d.uk : d.nl}</option>
          ))}
        </select>

        <select className='acs-select' value={categorie} onChange={(e) => { setCategorie(e.target.value); setPagina(1); }} aria-label={tr('Фільтр за групою', 'Filter op categorie')}>
          <option value=''>{tr('Усі категорії', 'Alle categorieën')}</option>
          {V2_GROEPEN.map((g) => (
            <option key={g.id} value={g.id}>{uk ? g.uk : g.nl}</option>
          ))}
        </select>

        {!vastAgent ? (
          <select className='acs-select' value={agent} onChange={(e) => { setAgent(e.target.value); setPagina(1); }} aria-label={tr('Фільтр за агентом', 'Filter op agent')}>
            <option value=''>{tr('Усі 14 агентів', 'Alle 14 agenten')}</option>
            {zichtbareV2Agenten().map((a) => (
              <option key={a.slug} value={a.slug}>{a.naam}</option>
            ))}
          </select>
        ) : null}

        <select className='acs-select' value={risico} onChange={(e) => { setRisico(e.target.value); setPagina(1); }} aria-label={tr('Фільтр за ризиком', 'Filter op risico')}>
          <option value=''>{tr('Будь-який ризик', 'Elk risiconiveau')}</option>
          <option value='laag'>{tr('Низький', 'Laag')}</option>
          <option value='midden'>{tr('Середній', 'Middelmatig')}</option>
          <option value='hoog'>{tr('Високий', 'Hoog')}</option>
          <option value='kritiek'>{tr('Критичний', 'Kritiek')}</option>
        </select>

        <select className='acs-select' value={staat} onChange={(e) => { setStaat(e.target.value); setPagina(1); }} aria-label={tr('Фільтр за станом', 'Filter op status')}>
          <option value=''>{tr('Усі стани', 'Alle statussen')}</option>
          <option value='actief'>{tr('Активна', 'Actief')}</option>
          <option value='beperkt'>{tr('Із обмеженням', 'Met beperking')}</option>
          <option value='in-ontwikkeling'>{tr('У розробці', 'In ontwikkeling')}</option>
        </select>
      </div>

      {fout ? (
        <div className='acs-melding acs-melding-fout' role='alert'>
          <ShieldAlert size={16} aria-hidden='true' />
          <span>{tr(`Не вдалося завантажити реєстр можливостей (${fout}).`, `Mogelijkhedenregister laden mislukt (${fout}).`)}</span>
        </div>
      ) : null}

      {laden && !data ? (
        <p className='acs-agent-uitleg'>{tr('Завантаження реєстру можливостей…', 'Mogelijkhedenregister laden…')}</p>
      ) : null}

      {data && data.items.length === 0 ? (
        <p className='acs-agent-uitleg'>{tr('За обраними фільтрами можливостей не знайдено.', 'Geen mogelijkheden gevonden voor de gekozen filters.')}</p>
      ) : null}

      {data && data.items.length > 0 ? (
        <div className='acs-lijst'>
          {data.items.map((m) => {
            const isOpen = openSleutel === m.key;
            return (
              <article key={m.key} className='acs-rij' data-mogelijkheid-key={m.key}>
                <div className='acs-rij-hoofd'>
                  <div className='acs-rij-titel'>
                    <button
                      type='button'
                      className='acs-knop acs-knop-klein'
                      aria-expanded={isOpen}
                      onClick={() => setOpenSleutel(isOpen ? null : m.key)}
                    >
                      {isOpen ? <ChevronDown size={14} aria-hidden='true' /> : <ChevronRight size={14} aria-hidden='true' />}
                      <span>{uk ? m.titel.uk : m.titel.nl}</span>
                    </button>
                    <code className='acs-code'>{m.key}</code>
                    <span className='acs-pil'>{uk ? m.categorieLabel.uk : m.categorieLabel.nl}</span>
                    {staatPil(m.staat)}
                    {risicoPil(m.risico)}
                  </div>
                  <div className='acs-knoppen-rij'>
                    <span className='acs-pil'>
                      {m.operatieSoort === 'lezen'
                        ? tr('Читання', 'Lezen')
                        : m.operatieSoort === 'schrijven'
                          ? tr('Запис', 'Schrijven')
                          : m.operatieSoort === 'wissen'
                            ? tr('Вилучення', 'Wissen')
                            : tr('Виконання', 'Uitvoeren')}
                    </span>
                    <span className='acs-pil'>v{m.versie}</span>
                  </div>
                </div>

                <p className='acs-agent-uitleg'>{uk ? m.doel.uk : m.doel.nl}</p>

                {m.beperkingReden ? (
                  <div className='acs-melding acs-melding-warn'>
                    <Lock size={15} aria-hidden='true' />
                    <span>{uk ? m.beperkingReden.uk : m.beperkingReden.nl}</span>
                  </div>
                ) : null}

                {isOpen ? (
                  <div className='acs-form-raster' style={{ paddingTop: 8 }}>
                    <div className='acs-veld-groep'>
                      <label>{tr('Серверний маршрут', 'Serverroute')}</label>
                      <code className='acs-code'>{m.serverRoute}</code>
                    </div>
                    <div className='acs-veld-groep'>
                      <label>{tr('Джерело реалізації', 'Implementatiebron')}</label>
                      <code className='acs-code'>{m.implementatieBron}</code>
                    </div>
                    <div className='acs-veld-groep'>
                      <label>{tr('Тип результату', 'Resultaatvorm')}</label>
                      <code className='acs-code'>{m.resultaatVorm}</code>
                    </div>
                    <div className='acs-veld-groep'>
                      <label>{tr('Вимоги до дозволів і підтвердження', 'Vereiste rechten en bevestiging')}</label>
                      <small>
                        {tr('Контур:', 'Kant:')} <b>{m.vereisteRechten.kant === 'beheer' ? tr('Технічний (_beheer)', 'Technisch (_beheer)') : tr('Приватний (_gebruiker)', 'Privé (_gebruiker)')}</b>
                        {m.vereisteRechten.scope ? ` · Scope: ${m.vereisteRechten.scope}` : ''}
                        {' · '}
                        {bevestigingTekst(m.bevestiging)}
                      </small>
                    </div>
                    <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
                      <label>{tr(`Параметри виклику (${m.parameters.length})`, `Aanroepparameters (${m.parameters.length})`)}</label>
                      {m.parameters.length === 0 ? (
                        <small>{tr('Операція не потребує вхідних параметрів.', 'Deze handeling vereist geen invoerparameters.')}</small>
                      ) : (
                        <div className='acs-lijst'>
                          {m.parameters.map((par) => (
                            <div key={par.naam} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
                              <code className='acs-code'>{par.naam}</code>
                              <span className='acs-pil'>{par.type}{par.verplicht ? ' *' : ''}</span>
                              <small>{uk ? par.uk : par.nl}</small>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className='acs-veld-groep' style={{ gridColumn: '1 / -1' }}>
                      <label>{tr(`Сумісні агенти (${m.compatibeleAgenten.length})`, `Compatibele agenten (${m.compatibeleAgenten.length})`)}</label>
                      <div className='acs-knoppen-rij'>
                        {m.compatibeleAgenten.map((sl) => (
                          <span key={sl} className='acs-pil'>{sl}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}

      {data ? (
        <footer className='acs-paginering'>
          <span>
            {tr(
              `Показано ${data.items.length} із ${data.totaal} можливостей · Сторінка ${data.pagina} із ${totaalPaginas}`,
              `${data.items.length} van ${data.totaal} mogelijkheden getoond · Pagina ${data.pagina} van ${totaalPaginas}`,
            )}
          </span>
          <div className='acs-knoppen-rij'>
            <button
              type='button'
              className='acs-knop acs-knop-klein'
              disabled={pagina <= 1 || laden}
              onClick={() => setPagina((p) => Math.max(1, p - 1))}
            >
              {tr('Попередня', 'Vorige')}
            </button>
            <button
              type='button'
              className='acs-knop acs-knop-klein'
              disabled={pagina >= totaalPaginas || laden}
              onClick={() => setPagina((p) => p + 1)}
            >
              {tr('Наступна', 'Volgende')}
            </button>
          </div>
        </footer>
      ) : null}
    </section>
  );
}
