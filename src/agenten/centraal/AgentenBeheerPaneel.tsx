// Адміністративний розділ центральної системи керування агентами — лише для власника платформи (AGENTEN-001, Розділ 13).
// Beheeronderdeel van het centrale agentensysteem (uitsluitend toegankelijk voor de platformeigenaar).

import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody } from '../../agenten-gegevens';
import type { Tr } from '../../mcp-ui';
import Merk from '../../merk/Merk';
import TabOrch from '../TabOrch';
import TabTechnisch from '../TabTechnisch';
import type { AgentSlug } from '../../../shared/connector-v2/agenten';
import type { AgentKlantProfiel } from '../../../shared/agenten-systeem-model';

interface BeheerOverzichtData {
  ruimte: 'prive' | 'technisch';
  registerControle: {
    gezond: boolean;
    totaalMogelijkheden: number;
    totaalGroepen: number;
    ontbrekendInRegister: string[];
    zonderBron: string[];
  };
  apiLimieten: {
    mcpRpcPerMinuut: number;
    agentenSysteemPerMinuut: number;
    maxRpcBytes: number;
    goedkeuringWachtMs: number;
  };
  verbindingenStatistiek: {
    actieveGrants: number;
    v2Grants: number;
    ingetrokkenGrants: number;
    externeMcpServers: number;
    mcpAanroepen24u: number;
    mcpGeweigerd24u: number;
  };
  compatibiliteitMatrix: Array<{
    slug: AgentSlug;
    naam: string;
    adres: string;
    profiel: AgentKlantProfiel;
  }>;
  diensten: Array<{
    id: string;
    uk: string;
    nl: string;
    verbonden: boolean;
    detail: string;
    aantalMogelijkheden: number;
  }>;
  systeemVersie: {
    regelsVersie: string;
    connectorProtocol: string;
  };
}

export default function AgentenBeheerPaneel({
  tr,
  techAan,
  openAgent,
}: {
  tr: Tr;
  techAan: boolean;
  openAgent: (slug: AgentSlug) => void;
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const [data, setData] = useState<BeheerOverzichtData | null>(null);
  const [fout, setFout] = useState('');
  const [laden, setLaden] = useState(false);

  const laad = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/agenten-systeem/beheer/overzicht', { ...sessionBody() });
      setData(res.data as BeheerOverzichtData);
    } catch (e) {
      setFout(String((e as Error)?.message || 'BEHEER_FOUT'));
    } finally {
      setLaden(false);
    }
  }, []);

  useEffect(() => {
    void laad();
  }, [laad]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }} data-acs-beheer='1'>
      <section className='acs-kaart'>
        <header className='acs-kaart-kop'>
          <div>
            <h2><ShieldCheck size={18} aria-hidden='true' style={{ verticalAlign: 'text-bottom', marginRight: 8 }} />{tr('Адміністративний огляд платформи агентів (лише власник)', 'Beheeroverzicht van het agentenplatform (alleen eigenaar)')}</h2>
            <p>
              {tr(
                'Цілісність єдиного реєстру можливостей, статистика активних з’єднувачів і відмов за 24 години, ліміти API, готовність служб та матриця сумісності всіх 14 клієнтів ШІ.',
                'Integriteit van het mogelijkhedenregister, verbindingsstatistiek van de laatste 24 uur, API-limieten, dienststatus en compatibiliteitsmatrix van alle 14 AI-klanten.',
              )}
            </p>
          </div>
          <button type='button' className='acs-knop' disabled={laden} onClick={() => void laad()}>
            <RefreshCw size={14} aria-hidden='true' />
            <span>{tr('Перевірити зараз', 'Nu controleren')}</span>
          </button>
        </header>

        {fout ? (
          <div className='acs-melding acs-melding-fout' role='alert'>
            <ShieldAlert size={16} aria-hidden='true' />
            <span>{tr(`Адміністративний огляд недоступний (${fout}).`, `Beheeroverzicht niet beschikbaar (${fout}).`)}</span>
          </div>
        ) : null}

        {data ? (
          <>
            <div className='acs-stat-rij'>
              <div className='acs-rij'>
                <strong>{data.registerControle.totaalMogelijkheden}</strong>
                <span>{tr(`Операцій у реєстрі (${data.registerControle.totaalGroepen} груп)`, `Operaties in register (${data.registerControle.totaalGroepen} groepen)`)}</span>
                <span className={`acs-pil ${data.registerControle.gezond ? 'acs-pil-ok' : 'acs-pil-fout'}`}>
                  {data.registerControle.gezond ? <Check size={12} aria-hidden='true' /> : <ShieldAlert size={12} aria-hidden='true' />}
                  {data.registerControle.gezond ? tr('Реєстр цілісний', 'Register sluitend') : tr('Є розбіжності', 'Afwijking')}
                </span>
              </div>
              <div className='acs-rij'>
                <strong>{data.verbindingenStatistiek.v2Grants} / {data.verbindingenStatistiek.actieveGrants}</strong>
                <span>{tr('Активних персональних грантів v2 / усього OAuth', 'Actieve v2-grants / totaal OAuth')}</span>
                <small>{tr(`Відкликано: ${data.verbindingenStatistiek.ingetrokkenGrants}`, `Ingetrokken: ${data.verbindingenStatistiek.ingetrokkenGrants}`)}</small>
              </div>
              <div className='acs-rij'>
                <strong>{data.verbindingenStatistiek.mcpAanroepen24u}</strong>
                <span>{tr('Викликів інструментів MCP за 24 год', 'MCP-toolaanroepen laatste 24 u')}</span>
                <small>{tr(`Відхилено воротами безпеки: ${data.verbindingenStatistiek.mcpGeweigerd24u}`, `Geweigerd door poorten: ${data.verbindingenStatistiek.mcpGeweigerd24u}`)}</small>
              </div>
              <div className='acs-rij'>
                <strong>{data.apiLimieten.mcpRpcPerMinuut} / хв</strong>
                <span>{tr(`Ліміт MCP RPC · Система агентів: ${data.apiLimieten.agentenSysteemPerMinuut}/хв`, `MCP RPC-limiet · Systeem: ${data.apiLimieten.agentenSysteemPerMinuut}/min`)}</span>
                <small>{data.systeemVersie.connectorProtocol} · ORCH {data.systeemVersie.regelsVersie}</small>
              </div>
            </div>

            <div>
              <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>{tr('Матриця сумісності всіх 14 клієнтів ШІ', 'Compatibiliteitsmatrix van alle 14 AI-klanten')}</h3>
              <div className='acs-lijst'>
                {data.compatibiliteitMatrix.map((c) => (
                  <div key={c.slug} className='acs-rij'>
                    <div className='acs-rij-hoofd'>
                      <div className='acs-rij-titel'>
                        <Merk merk={c.slug} naam={c.naam} maat={24} />
                        <span>{c.naam}</span>
                        <small>({c.profiel.aanbieder})</small>
                        <code className='acs-code'>{c.adres}</code>
                      </div>
                      <div className='acs-knoppen-rij'>
                        <span className={`acs-pil ${c.profiel.handmatigeStapVereist ? 'acs-pil-warn' : 'acs-pil-ok'}`}>
                          {c.profiel.handmatigeStapVereist
                            ? tr('Потребує одноразового налаштування у клієнті', 'Eenmalige klantinstelling vereist')
                            : tr('Прямий запуск OAuth PKCE', 'Directe OAuth PKCE')}
                        </span>
                        <button type='button' className='acs-knop acs-knop-klein' onClick={() => openAgent(c.slug)}>
                          {tr('Налаштувати', 'Beheren')}
                        </button>
                      </div>
                    </div>
                    <p className='acs-agent-uitleg'>{uk ? c.profiel.watKanUk : c.profiel.watKanNl}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </section>

      <section className='acs-kaart'>
        <TabOrch tr={tr} />
      </section>

      {techAan ? (
        <section className='acs-kaart'>
          <TabTechnisch tr={tr} />
        </section>
      ) : null}
    </div>
  );
}
