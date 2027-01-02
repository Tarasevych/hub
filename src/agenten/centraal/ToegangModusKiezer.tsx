// EENHEID-004 (01.01.2027): keuze van de toegangsmodus — dezelfde kaarten in het paneel «Доступ агента» en bij het koppelen van een
// agent (src/connector-v2/KoppelStappenplan.tsx). Gecontroleerde component: de ouder bewaart de ModusKeuze. Elke kaart zegt in één
// zin wat er gebeurt; onder de kaarten staan de extra regels (inactiviteit, pauze, afmelden) — altijd zichtbaar, nooit verborgen.
//
// Вибір режиму доступу за часом: ті самі картки в панелі «Доступ агента» і під час підключення агента. Ризиковані варіанти
// позначено чесним попередженням, але не заборонено.
import { useId, type ReactElement } from 'react';
import { AlertTriangle, CalendarClock, Clock3, Infinity as Oneindig, LogOut, Wrench } from 'lucide-react';
import {
  INACTIEF_PANEEL, MODUS_KAARTEN, TERMIJN_VAN_MODUS, TIJD_SNEL, zichtbareRegels,
  type ModusKeuze, type ToegangModus,
} from '../../../shared/agent-toegang-modus';
import { AFMELDEN_NAAM, GEVAAR_UITLEG, PAUZE_NAAM, PAUZE_UITLEG, gevaren, inactiefNaam, type BijAfmelden, type BijPauze } from '../../../shared/ai-delegatie';
import './agent-toegang-paneel.css';

type Taal = 'uk' | 'nl';
const ICOON: Record<ToegangModus, ReactElement> = {
  onbeperkt: <Oneindig size={18} aria-hidden='true' />,
  'tot-afmelden': <LogOut size={18} aria-hidden='true' />,
  tijd: <Clock3 size={18} aria-hidden='true' />,
  'technische-sessie': <Wrench size={18} aria-hidden='true' />,
};

/** ms → waarde voor <input type=datetime-local> in de lokale tijdzone. */
export const naarLokaal = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

/** Nieuwe keuze voor een kaart: de zichtbare regels van die kaart; «На час» begint op 8 год. */
export function keuzeVoorKaart(modus: ToegangModus, vorige?: ModusKeuze | null): ModusKeuze {
  const regels = zichtbareRegels(modus);
  const basis: ModusKeuze = { modus, regels: vorige && modus !== 'onbeperkt' && modus !== 'tot-afmelden' ? { ...regels, bijPauze: vorige.regels.bijPauze } : regels };
  if (modus === 'tijd') basis.minuten = vorige?.modus === 'tijd' && (vorige.minuten || vorige.eindOp) ? vorige.minuten ?? null : 480;
  if (modus === 'tijd' && vorige?.modus === 'tijd' && vorige.eindOp) basis.eindOp = vorige.eindOp;
  return basis;
}

/** Foutmelding voor een ongeldige keuze (dezelfde grenzen als de server). */
export function keuzeFout(k: ModusKeuze | null, nu: number, taal: Taal): string {
  if (!k) return taal === 'uk' ? 'Оберіть режим доступу.' : 'Kies een toegangsmodus.';
  if (k.modus === 'tijd') {
    const eind = k.eindOp ?? (k.minuten ? nu + k.minuten * 60_000 : null);
    if (!eind || eind < nu + 15 * 60_000) return taal === 'uk' ? 'Виберіть момент щонайменше через 15 хв.' : 'Kies een moment minstens 15 min vanaf nu.';
  }
  if (k.modus === 'tot-afmelden' && k.regels.inactiefMinuten === null) return taal === 'uk' ? 'Для цього режиму виберіть строк бездіяльності.' : 'Kies voor deze modus een inactiviteitstermijn.';
  return '';
}

export default function ToegangModusKiezer({ taal, waarde, onChange, nu, compact = false, huidige = null }: {
  taal: Taal; waarde: ModusKeuze | null; onChange: (k: ModusKeuze) => void; nu: number; compact?: boolean; huidige?: ToegangModus | null;
}) {
  const uk = taal === 'uk';
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const k = waarde;
  const zet = (p: Partial<ModusKeuze>) => k && onChange({ ...k, ...p, regels: { ...k.regels, ...(p.regels ?? {}) } });
  const risico = k ? gevaren({ termijn: TERMIJN_VAN_MODUS[k.modus], eindOp: k.modus === 'tijd' ? (k.eindOp ?? (k.minuten ? nu + k.minuten * 60_000 : null)) : null, regels: k.regels }, nu) : [];
  const datumWaarde = k?.modus === 'tijd' ? naarLokaal(k.eindOp ?? nu + (k.minuten ?? 480) * 60_000) : '';
  const fout = keuzeFout(k, nu, taal);
  return (
    <div className={`atp-kiezer${compact ? ' is-compact' : ''}`} data-atp-kiezer='1'>
      <div className='atp-kaarten' role='radiogroup' aria-label={uk ? 'Режим доступу за часом' : 'Toegangsmodus in de tijd'}>
        {MODUS_KAARTEN.map((kaart) => {
          const gekozen = k?.modus === kaart.id;
          return (
            <button key={kaart.id} type='button' role='radio' aria-checked={gekozen} className={`atp-kaart${gekozen ? ' is-gekozen' : ''}${kaart.gevaar ? ' is-gevaar' : ''}`}
              data-atp-modus={kaart.id} onClick={() => onChange(keuzeVoorKaart(kaart.id, k))}>
              <span className='atp-kaart-kop'>
                <span className='atp-kaart-icoon'>{ICOON[kaart.id]}</span>
                <b>{kaart.naam[taal]}</b>
                {huidige === kaart.id ? <small className='acs-pil acs-pil-ok'>{uk ? 'зараз' : 'nu'}</small> : null}
                {kaart.gevaar ? <span className='atp-uitroep' role='img' aria-label={GEVAAR_UITLEG.onbepaald[taal]} title={GEVAAR_UITLEG['nooit-inactief'][taal]}>!</span> : null}
              </span>
              <span className='atp-kaart-zin'>{kaart.zin[taal]}</span>
            </button>
          );
        })}
      </div>

      {k?.modus === 'tijd' ? (
        <div className='atp-tijd' data-atp-tijd='1'>
          <div className='atp-chips' role='radiogroup' aria-label={uk ? 'Тривалість' : 'Duur'}>
            {TIJD_SNEL.map((s) => (
              <button key={s.id} type='button' role='radio' aria-checked={!k.eindOp && k.minuten === s.minuten} className='atp-chip' data-atp-snel={s.id}
                onClick={() => onChange({ ...k, minuten: s.minuten, eindOp: null })}>{s.label[taal]}</button>
            ))}
          </div>
          <label className='atp-datum' htmlFor={`${id}-datum`}>
            <CalendarClock size={15} aria-hidden='true' />
            <span>{uk ? 'або до дати й години' : 'of tot datum en uur'}</span>
            <input id={`${id}-datum`} type='datetime-local' value={datumWaarde} min={naarLokaal(nu + 15 * 60_000)} max={naarLokaal(nu + 5 * 366 * 864e5)}
              onChange={(e) => { const m = Date.parse(e.target.value); if (Number.isFinite(m)) onChange({ ...k, eindOp: m, minuten: null }); }} data-atp-datum='1' />
          </label>
        </div>
      ) : null}

      {k ? (
        <details className='atp-regels' open={!compact} data-atp-regels='1'>
          <summary>{uk ? 'Додаткові правила' : 'Extra regels'}</summary>
          <div className='atp-regel'>
            <span className='atp-regel-naam' id={`${id}-inactief`}>{uk ? 'Бездіяльність: якщо агент нічого не викликає через з’єднувач' : 'Inactiviteit: als de agent niets via de connector aanroept'}</span>
            <div className='atp-chips' role='radiogroup' aria-labelledby={`${id}-inactief`}>
              {INACTIEF_PANEEL.slice(0, 4).map((m) => {
                const verboden = (k.modus === 'onbeperkt' && m !== null) || (k.modus === 'tot-afmelden' && m === null);
                return (
                  <button key={String(m)} type='button' role='radio' aria-checked={k.regels.inactiefMinuten === m} disabled={verboden} className={`atp-chip${m === null ? ' is-gevaar' : ''}`}
                    data-atp-inactief={String(m)} onClick={() => zet({ regels: { ...k.regels, inactiefMinuten: m } })}
                    title={verboden ? (k.modus === 'onbeperkt' ? (uk ? 'У режимі «Без обмежень за часом» бездіяльність доступ не скидає.' : 'In de modus «Zonder tijdslimiet» trekt inactiviteit niets in.') : (uk ? 'Для «До виходу з облікового запису» потрібен строк бездіяльності; без нього оберіть «Без обмежень за часом».' : 'Voor «Tot afmelden» is een inactiviteitstermijn nodig; zonder kies «Zonder tijdslimiet».')) : undefined}>
                    {m === null ? (uk ? 'Ніколи' : 'Nooit') : inactiefNaam(m)[taal]}
                  </button>
                );
              })}
            </div>
            <p className='atp-uitleg'>{uk ? 'Активністю вважається будь-який виклик цього агента через з’єднувач: приватні й технічні інструменти, читання ресурсів і підказок.' : 'Elke aanroep van deze agent via de connector telt als activiteit: privé en technische hulpmiddelen, bronnen en prompts lezen.'}</p>
          </div>
          <div className='atp-regel'>
            <span className='atp-regel-naam' id={`${id}-pauze`}>{uk ? 'Пауза технічного режиму' : 'Pauze van de technische modus'}</span>
            <div className='atp-chips' role='radiogroup' aria-labelledby={`${id}-pauze`}>
              {(['pauzeren', 'intrekken', 'doorwerken'] as BijPauze[]).map((p) => (
                <button key={p} type='button' role='radio' aria-checked={k.regels.bijPauze === p} className={`atp-chip${p === 'doorwerken' ? ' is-gevaar' : ''}`} data-atp-pauze={p}
                  title={PAUZE_UITLEG[p][taal]} onClick={() => zet({ regels: { ...k.regels, bijPauze: p } })}>
                  {p === 'pauzeren' ? (uk ? 'Чекати' : 'Wachten') : p === 'intrekken' ? (uk ? 'Скинути' : 'Intrekken') : PAUZE_NAAM.doorwerken[taal]}
                </button>
              ))}
            </div>
          </div>
          {k.modus === 'onbeperkt' || k.modus === 'tijd' ? (
            <div className='atp-regel'>
              <span className='atp-regel-naam' id={`${id}-afm`}>{uk ? 'Вихід з облікового запису на всіх пристроях' : 'Overal afmelden van het account'}</span>
              <div className='atp-chips' role='radiogroup' aria-labelledby={`${id}-afm`}>
                {(['intrekken', 'blijven'] as BijAfmelden[]).map((a) => (
                  <button key={a} type='button' role='radio' aria-checked={k.regels.bijAfmelden === a} className={`atp-chip${a === 'blijven' ? ' is-gevaar' : ''}`} data-atp-afmelden={a}
                    onClick={() => zet({ regels: { ...k.regels, bijAfmelden: a } })}>{a === 'intrekken' ? (uk ? 'Скинути' : 'Intrekken') : AFMELDEN_NAAM.blijven[taal]}</button>
                ))}
              </div>
            </div>
          ) : <p className='atp-uitleg'>{uk ? 'Вихід з облікового запису на всіх пристроях завжди знімає цей доступ.' : 'Overal afmelden trekt deze toegang altijd in.'}</p>}
        </details>
      ) : null}

      {risico.length ? (
        <div className='acs-melding acs-melding-warn atp-risico' role='note' data-atp-risico={risico.join(',')}>
          <AlertTriangle size={16} aria-hidden='true' />
          <div>
            <b>{uk ? 'Ви свідомо вибираєте ширший доступ' : 'U kiest bewust voor ruimere toegang'}</b>
            <ul>{risico.map((r) => <li key={r}>{GEVAAR_UITLEG[r][taal]}</li>)}</ul>
          </div>
        </div>
      ) : null}
      {fout && k ? <p className='atp-fout' role='alert' data-atp-fout='1'>{fout}</p> : null}
    </div>
  );
}
