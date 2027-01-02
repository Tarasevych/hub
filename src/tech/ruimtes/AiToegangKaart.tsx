// AI-TERMIJN-001 (15.11.2026) / EENHEID-004 (01.01.2027): kaart per AI-agent in «Доступ і терміни» → «Доступ ШІ».
// Sinds EENHEID-004 staan termijn en regels op ÉÉN plek: het paneel «Доступ агента» op de pagina van de agent
// (ai.* / mcp.*/agenten#agent/<slug>/toegang). Deze kaart toont alleen de stand en een samenvatting, met de knop
// «Відкрити панель доступу агента». Toegang intrekken kan hier nog wel: dat is de veilige richting.
//
// Картка доступу ШІ: логотип, назва, живий стан і підсумок. Змінювати строки й правила — лише в панелі «Доступ агента».
import type { ReactNode } from 'react';
import { AlertTriangle, ExternalLink, PauseCircle, ShieldCheck, ShieldOff, Users } from 'lucide-react';
import AgentLogo from '../../agenten/AgentLogo';
import { AGENT_NAAM as GEDEELDE_AGENT_NAAM } from '../../../shared/markering-agenten';
import { GEVAAR_UITLEG, INTREK_REDEN, PAUZE_NAAM, TERMIJN_NAAM, gevaren, inactiefNaam } from '../../../shared/ai-delegatie';
import type { AiDelegatieWeergave, ToegangRegel } from '../ruimtes-api';
import { restTekst, type Taal } from './teksten';
import { toegangPaneelUrl } from '../../agenten/toegang-activeren';
import './ruimtes.css';

export type AiKaartGroep = { sleutel: string; agent: string | null; naam: string; verbindingen: ToegangRegel[]; delegatie: AiDelegatieWeergave | null };

// Eén bron voor de namen (shared/markering-agenten.ts). De eigen lijst hier kende tot 16.11.2026 maar negen agenten, zodat
// Windsurf, Cline, Devin en OpenCode als kale code op de kaart stonden.
const AGENT_NAAM: Record<string, string> = GEDEELDE_AGENT_NAAM;

/** Rijen van het tabblad «Доступ ШІ» → één groep per agent; verbindingen zonder bekende agent elk apart; '*' als eigen groep. */
export function groepeerAi(regels: readonly ToegangRegel[]): AiKaartGroep[] {
  const uit = new Map<string, AiKaartGroep>();
  for (const r of regels) {
    if (r.soort !== 'ai') continue;
    const sleutel = r.id === '*' ? '*' : r.agent ? `agent:${r.agent}` : r.id;
    const g = uit.get(sleutel) ?? { sleutel, agent: r.id === '*' ? null : r.agent ?? null, naam: r.id === '*' ? '*' : r.agent ? AGENT_NAAM[r.agent] ?? r.agent : r.naam, verbindingen: [], delegatie: null };
    if (r.id !== '*' && !r.id.startsWith('agent:')) g.verbindingen.push(r);
    // De agentregel (of '*') wint als weergave; anders de eerste tokenregel.
    if (r.delegatie && (!g.delegatie || r.delegatie.sleutel === sleutel)) g.delegatie = r.delegatie;
    uit.set(sleutel, g);
  }
  return [...uit.values()].sort((a, b) => (a.sleutel === '*' ? 1 : b.sleutel === '*' ? -1 : a.naam.localeCompare(b.naam)));
}

const t = (uk: string, nl: string, taal: Taal) => (taal === 'uk' ? uk : nl);
const datumTijd = (ms: number, taal: Taal) => new Date(ms).toLocaleString(taal === 'uk' ? 'uk-UA' : 'nl-BE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const datumKort = (ms: number, taal: Taal) => new Date(ms).toLocaleDateString(taal === 'uk' ? 'uk-UA' : 'nl-BE', { day: '2-digit', month: '2-digit' });
/** ms → waarde voor <input type=datetime-local> in de lokale tijdzone. */
export const naarLokaal = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
/** Lange resttijd leesbaar: «ще 6 дн 3 год» / «nog 6 d 3 u». */
export function restLang(eind: number | null, nu: number, taal: Taal): string | null {
  if (!eind) return null;
  const m = Math.max(0, Math.round((eind - nu) / 60000));
  if (m < 48 * 60) return restTekst(eind, nu, taal);
  const d = Math.floor(m / 1440), u = Math.floor((m % 1440) / 60);
  return taal === 'uk' ? `ще ${d} дн${u ? ` ${u} год` : ''}` : `nog ${d} d${u ? ` ${u} u` : ''}`;
}

type Stand = { klasse: 'ok' | 'warn' | 'uit' | 'gevaar'; tekst: string; icoon: ReactNode };
export function standVan(d: AiDelegatieWeergave | null, nu: number, taal: Taal): Stand {
  if (!d || !d.technisch) return { klasse: 'uit', tekst: t('Лише звичайний простір', 'Alleen gewone ruimte', taal), icoon: <ShieldOff size={13} aria-hidden='true' /> };
  if (d.stand === 'ingetrokken' || d.ingetrokkenOp) {
    const reden = d.code && d.code in INTREK_REDEN ? INTREK_REDEN[d.code as keyof typeof INTREK_REDEN][taal] : '';
    return { klasse: 'uit', tekst: `${t('Знято', 'Ingetrokken', taal)}${reden ? ` · ${reden}` : ''}`, icoon: <ShieldOff size={13} aria-hidden='true' /> };
  }
  const rest = restLang(d.eindTijd, nu, taal);
  if (d.stand === 'actief') return { klasse: 'ok', tekst: `${t('Технічний доступ активний', 'Technische toegang actief', taal)}${rest ? ` · ${rest}` : ''}`, icoon: <ShieldCheck size={13} aria-hidden='true' /> };
  if (d.stand === 'doorwerken') return { klasse: 'gevaar', tekst: `${t('Працює, поки ви у звичайному профілі', 'Werkt terwijl u in de gewone ruimte zit', taal)}${rest ? ` · ${rest}` : ''}`, icoon: <AlertTriangle size={13} aria-hidden='true' /> };
  if (d.stand === 'wacht') {
    const w = d.code === 'AI_PAUZE' ? t('Чекає: ви на паузі', 'Wacht: u staat op pauze', taal)
      : d.code === 'AI_WACHT_OP_AANMELDING' ? t('Чекає вашого входу', 'Wacht op uw aanmelding', taal) : t('Чекає технічного сеансу', 'Wacht op een technische sessie', taal);
    return { klasse: 'warn', tekst: w, icoon: <PauseCircle size={13} aria-hidden='true' /> };
  }
  return { klasse: 'uit', tekst: t('Не дозволено', 'Niet toegestaan', taal), icoon: <ShieldOff size={13} aria-hidden='true' /> };
}

/** Eén regel samenvatting van termijn + regels, zoals de eigenaar ze leest. */
export function samenvatting(d: AiDelegatieWeergave, taal: Taal): string {
  const delen = [d.termijn === 'tijd' && d.eindTijd ? `${t('до', 'tot', taal)} ${datumTijd(d.eindTijd, taal)}` : TERMIJN_NAAM[d.termijn][taal]];
  delen.push(`${t('при перемиканні', 'bij wisselen', taal)}: ${PAUZE_NAAM[d.regels.bijPauze][taal].toLowerCase()}`);
  delen.push(d.regels.inactiefMinuten === null ? t('без скидання за неактивністю', 'zonder intrekken bij inactiviteit', taal) : `${t('скинути після', 'intrekken na', taal)} ${inactiefNaam(d.regels.inactiefMinuten)[taal]} ${t('без дій', 'zonder gebruik', taal)}`);
  return delen.join(' · ');
}

function Uitroep({ titel }: { titel: string }) {
  return <span className='ait-uitroep' role='img' aria-label={titel} title={titel}>!</span>;
}

export default function AiToegangKaart({ taal, groep, nu, bezig, onIntrekken }: {
  taal: Taal; groep: AiKaartGroep; nu: number; bezig: boolean; onIntrekken: (sleutel: string, naam: string) => void;
}) {
  const d = groep.delegatie;
  const stand = standVan(d, nu, taal);
  const actief = !!d && d.technisch && !d.ingetrokkenOp && d.stand !== 'ingetrokken';
  const alle = groep.sleutel === '*';
  const naam = alle ? t('Усі інші підключення ШІ', 'Alle andere AI-verbindingen', taal) : groep.naam;
  const gev = d && actief ? gevaren({ termijn: d.termijn, eindOp: d.eindTijd, regels: d.regels }, nu) : [];
  const slug = groep.agent ?? (groep.sleutel.startsWith('agent:') ? groep.sleutel.slice(6) : null);
  return (
    <article className='ait-kaart' data-ait-kaart={groep.sleutel} data-ait-stand={d?.stand ?? 'geen'}>
      <header className='ait-kop'>
        <span className='ait-logo'>{alle ? <span className='ait-logo-alle'><Users size={20} aria-hidden='true' /></span> : <AgentLogo agent={groep.agent ?? groep.naam} naam={groep.naam} size={40} />}</span>
        <div className='ait-wie'>
          <b>{naam}</b>
          <small>
            {alle ? t('Типове правило для ШІ без власного правила. Краще керувати кожним агентом окремо в його панелі доступу.', 'Standaard voor AI zonder eigen regel. Beheer liever elke agent apart in zijn toegangspaneel.', taal)
              : groep.verbindingen.length
                ? groep.verbindingen.map((v) => `${v.naam || 'MCP'}${v.tokenTot ? ` · ${t('підключення до', 'koppeling tot', taal)} ${datumKort(v.tokenTot, taal)}` : ''}`).join(' · ')
                : t('Зараз не підключено. Правило подіє, щойно ви підключите цей ШІ.', 'Nu niet gekoppeld. De regel geldt zodra u deze AI koppelt.', taal)}
          </small>
        </div>
        <span className={`ait-stand is-${stand.klasse}`} data-ait-standtekst='1'>{stand.icoon}{stand.tekst}</span>
      </header>
      {actief && d ? (
        <p className='ait-samen'>{samenvatting(d, taal)}{gev.length ? <span className='ait-samen-gevaar'><Uitroep titel={gev.map((g) => GEVAAR_UITLEG[g][taal]).join(' ')} />{t(gev.length === 1 ? 'свідомий ризик' : `свідомих ризиків: ${gev.length}`, gev.length === 1 ? 'bewust risico' : `bewuste risico's: ${gev.length}`, taal)}</span> : null}</p>
      ) : null}
      <div className='ait-knoppen'>
        {slug ? (
          <a className='ait-knop ait-knop-hoofd' href={toegangPaneelUrl(slug, taal)} data-ait-open-paneel={slug}
            title={t('Строки й правила доступу цього агента змінюються лише в одному місці — у панелі «Доступ агента».', 'Termijnen en regels van deze agent wijzigt u op één plek — in het paneel «Toegang van de agent».', taal)}>
            <ExternalLink size={15} aria-hidden='true' />{t('Відкрити панель доступу агента', 'Paneel met agenttoegang openen', taal)}
          </a>
        ) : null}
        {actief ? (
          <button type='button' className='ait-knop ait-knop-zacht-gevaar' disabled={bezig} onClick={() => onIntrekken(groep.sleutel, naam)} data-ait-intrekken={groep.sleutel}
            title={t('ШІ одразу втрачає технічні інструменти. Звичайний простір лишається. Повернути можна лише новим дозволом.', 'De AI verliest meteen de technische hulpmiddelen. De gewone ruimte blijft. Terug kan alleen met een nieuwe toestemming.', taal)}>
            <ShieldOff size={15} aria-hidden='true' />{t('Зняти доступ', 'Toegang intrekken', taal)}
          </button>
        ) : null}
      </div>
    </article>
  );
}
