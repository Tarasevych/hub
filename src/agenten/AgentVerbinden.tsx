// «Підключити <ШІ>» — het blok bovenaan de pagina van één agent (20.10.2026): ÉÉN grote knop (de weg die de maker echt heeft),
// het eigen adres met kopieerknop, de stappen voor juist deze client en — eerlijk — de grens waar de maker geen eigen MCP-server
// toelaat. Het recept komt uit src/agenten/verbind-recepten.ts (puur); hier staat alleen de weergave.
import { TokenTermijnKiezer } from '../gedeeld/TokenTermijn';
import { useTokenTermijnen } from '../gedeeld/useServerTermijnen';
import { resterendTekst } from '../../shared/toestemming-termijn';
import { useState } from 'react';
import { Check, ClipboardCopy, Copy, ExternalLink, Info, KeyRound, Plug, TriangleAlert } from 'lucide-react';
import { agentUrl, v2Agent, type AgentSlug } from '../../shared/connector-v2/agenten';
import type { Tr } from '../mcp-ui';
import { recept, zcodeConfig, type ReceptKnop } from './verbind-recepten';
import { cursorSleutelMcpJson, VLAG_CURSOR } from '../../shared/connector-v2/koppelaar-cursor';
import { useVlag } from '../functievlag-lezen';
import { Knop } from './ui';
import { api } from '../platform/client';
import { sessionBody } from '../agenten-gegevens';
import { foutTekst } from './fouten';
// SEC-002 (zoals op het bord): een sleutel maakt alleen de mens; het verse geheim is verborgen voor elke AI op de pagina.
import { alleenMens, geenAi, verborgenVoorAi } from '../menselijke-actie';
import './agenten-kern-maquette.css';

function useKopieer() {
  const [welke, setWelke] = useState('');
  const kopieer = (sleutel: string, tekst: string) => { void navigator.clipboard?.writeText(tekst).then(() => { setWelke(sleutel); window.setTimeout(() => setWelke(''), 1800); }).catch(() => undefined); };
  return { welke, kopieer };
}

/**
 * KOPPELAARS-001 (03.12.2026): knop 'sleutel' — een handmatige sleutel tvh_ die alleen op het adres van deze agent werkt (ZCode, en
 * sinds KOPPELAAR-CURSOR-001 ook Cursor met «gebonden: true» achter de vlag koppelaar-cursor-v1; backend/mcp-connector-routes.ts → POST /api/owner/ai-bord/token met klant 'zcode'). Eén keer tonen, met de kant-en-klare
 * instellingen erbij; daarna is het geheim weg uit de pagina zodra die herlaadt.
 */
function SleutelKnop({ tr, slug, k, hoofd }: { tr: Tr; slug: AgentSlug; k: ReceptKnop; hoofd: boolean }) {
  const uk = tr('uk', 'nl') === 'uk';
  const [sleutel, setSleutel] = useState('');
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');
  const [termijn, setTermijn] = useState('');
  const opties = useTokenTermijnen();
  const { welke, kopieer } = useKopieer();
  const maak = () => {
    if (!termijn) { setMelding(tr('Оберіть строк дії ключа.', 'Kies hoe lang de sleutel geldt.')); return; }
    setBezig(true); setMelding('');
    api.post('/api/owner/ai-bord/token', { ...sessionBody(), klant: slug, naam: v2Agent(slug).naam, termijn, ...(slug === 'cursor' ? { gebonden: true } : {}) })
      .then((r) => { setSleutel(String(r.data?.token?.token || '')); const e = r.data?.token?.expiresAt as string | null | undefined; setMelding(tr('Ключ показано один раз. Скопіюйте його зараз. Діє: ', 'De sleutel wordt één keer getoond. Kopieer hem nu. Geldt: ') + resterendTekst(e ? Date.parse(e) : null, Date.now(), uk ? 'uk' : 'nl') + '.'); })
      .catch((e) => setMelding(foutTekst(e, tr, ['Не вдалося створити ключ', 'Sleutel maken mislukt'])))
      .finally(() => setBezig(false));
  };
  return (
    <div className='ag-verbind-sleutel' data-verbind-sleutel={slug} {...geenAi}>
      <TokenTermijnKiezer taal={uk ? 'uk' : 'nl'} opties={opties} waarde={termijn} onKies={setTermijn} bezig={bezig} data='verbind-sleutel-termijn' />
      <Knop toon={hoofd ? 'primary' : 'default'} icoon={<KeyRound />} data='verbind-sleutel' bezig={bezig} disabled={!termijn} onClick={alleenMens(() => maak())}>{uk ? k.label[0] : k.label[1]}</Knop>
      {melding ? <p className='hub-meta' role='status'>{melding}</p> : null}
      {sleutel ? (
        <div {...verborgenVoorAi}>
          <p className='ag-bord-url'><code data-sleutel-eenmaal='1'>{sleutel}</code></p>
          <Knop icoon={welke === 'cfg' ? <Check /> : <ClipboardCopy />} data='verbind-sleutel-config' onClick={() => kopieer('cfg', slug === 'cursor' ? cursorSleutelMcpJson(sleutel) : zcodeConfig(slug, sleutel))}>
            {welke === 'cfg' ? tr('Скопійовано', 'Gekopieerd') : tr('Скопіювати налаштування з цим ключем', 'Instellingen met deze sleutel kopiëren')}
          </Knop>
        </div>
      ) : null}
    </div>
  );
}

export default function AgentVerbinden({ tr, slug }: { tr: Tr; slug: AgentSlug }) {
  const uk = tr('uk', 'nl') === 'uk';
  const t = (p: readonly [string, string]) => (uk ? p[0] : p[1]);
  const info = v2Agent(slug);
  // KOPPELAAR-CURSOR-001: het recept met de plug-in alleen met de vlag koppelaar-cursor-v1 aan (anders het recept van de vorige uitgave).
  const cursorV1 = useVlag(VLAG_CURSOR);
  const r = recept(slug, { cursorV1 });
  const adres = agentUrl(slug);
  const { welke, kopieer } = useKopieer();

  const knop = (k: ReceptKnop, i: number) => {
    const hoofd = i === 0;
    const sleutel = `knop-${i}`;
    const cls = `ag-knop ${hoofd ? 'ag-knop-primary ag-verbind-groot' : 'ag-knop-default'}`;
    if (k.soort === 'sleutel') return <SleutelKnop key={sleutel} tr={tr} slug={slug} k={k} hoofd={hoofd} />;
    if (k.soort === 'deeplink' || k.soort === 'web') {
      // Een deeplink (cursor://, vscode:) opent de app; een webadres opent in een nieuw tabblad. Beide zonder JavaScript-omweg.
      const web = k.soort === 'web';
      return <a key={sleutel} className={cls} href={k.href} target={web ? '_blank' : undefined} rel={web ? 'noopener noreferrer' : undefined} data-verbind-knop={k.soort} data-verbind-hoofd={hoofd ? '1' : '0'}>
        <span className='ag-knop-icoon' aria-hidden='true'>{web ? <ExternalLink /> : <Plug />}</span><span>{t(k.label)}</span>
      </a>;
    }
    return <Knop key={sleutel} toon={hoofd ? 'primary' : 'default'} icoon={welke === sleutel ? <Check /> : <ClipboardCopy />} data={`verbind-${k.soort}`} onClick={() => kopieer(sleutel, k.kopieer ?? '')}>
      {welke === sleutel ? tr('Скопійовано', 'Gekopieerd') : t(k.label)}
    </Knop>;
  };

  return (
    <div className='ag-verbind-agent' data-agent-verbinden={slug} data-een-klik={r.knoppen.some((k) => k.soort === 'deeplink' || k.soort === 'opdracht') ? '1' : '0'}>
      <div className='ag-verbind-knoppen'>
        {r.knoppen.map(knop)}
      </div>
      {r.knoppen.map((k, i) => k.uitleg ? <p key={`u-${i}`} className='hub-meta ag-verbind-knop-uitleg'>{t(k.uitleg)}</p> : null)}
      <p className='ag-agent-adres' data-agent-adres-rij='1'>
        <span className='hub-meta'>{tr(`Адреса конектора для ${info.naam}:`, `Connectoradres voor ${info.naam}:`)}</span>
        <code data-verbind-adres={slug}>{adres}</code>
        <Knop icoon={welke === 'adres' ? <Check /> : <Copy />} data='agent-adres-kopieer' onClick={() => kopieer('adres', adres)}>{welke === 'adres' ? tr('Скопійовано', 'Gekopieerd') : tr('Скопіювати адресу', 'Adres kopiëren')}</Knop>
      </p>
      {r.vereist ? <p className='hub-meta ag-verbind-vereist' data-verbind-vereist='1'><Info size={14} aria-hidden='true' /> {t(r.vereist)}</p> : null}
      {r.grens ? <p className='ag-verbind-let ag-verbind-grens' role='note' data-verbind-grens='1'><TriangleAlert size={14} aria-hidden='true' /> {t(r.grens)}</p> : null}
      <ol className='ag-verbind-stappen' data-verbind-stappen={r.stappen.length}>
        {r.stappen.map((s, i) => <li key={i}>{t(s)}</li>)}
      </ol>
      {r.knoppen.some((k) => k.soort === 'config' || k.soort === 'opdracht') ? (
        <details className='ag-verbind-snippet' data-verbind-snippet='1'>
          <summary>{tr('Показати текст, який копіює кнопка', 'Toon de tekst die de knop kopieert')}</summary>
          {r.knoppen.filter((k) => k.kopieer).map((k, i) => <pre key={i}><code>{k.kopieer}</code></pre>)}
        </details>
      ) : null}
    </div>
  );
}
