// DOMEIN-001, Віха 4, частина 4.10 — дерево домену: рядок домену зі значком сайту, живі кнопки стану (DNS, сертифікат,
// доступність, пошта) з крапкою і «Зараз: …», під ним піддомени з вертикальною лінією і швидке додавання піддомена.
// Натиск на кнопку стану — повторна перевірка на сервері й конкретна причина під рядком.
// DOMEIN-001, mijlpaal 4, deel 4.10 — domeinboom: favicon, live standknoppen met stip en «Nu: …», subdomeinen met
// verticale lijn en snel een subdomein toevoegen. Tikken op een standknop: opnieuw controleren en de concrete oorzaak.
// Редизайн (за прототипом Павла, docs/domeinen/ontwerp/): живі стани зберігаються на рівні сторінки (useLiveStanden), щоб
// зведення, фільтри й картки бачили ті самі дані; StandChips — лише вигляд; HostStand — пігулки й примітка з порадою.
// Herontwerp: live standen op paginaniveau; StandChips is alleen weergave; HostStand toont pillen en een notitie met advies.
import { useCallback, useEffect, useRef, useState } from 'react';
import Merk from '../merk/Merk';
import {
  standTekst, dienstLabel, beginLetter, toonNaam, isPunycode, SOORT_LABELS, DIENST_LABELS, HERSTEL, standSleutel, domeinHosts, eersteProbleem,
  type StandClient, type StandUi, type StandSoortUi, type FaviconUi, type StandWaarde,
} from './eigen-domein-stand-client';
import { foutTekst } from './eigen-domein-dns-client';
import { Teken } from './DomeinHulp';

type T = (uk: string, nl: string) => string;

// Черга перевірок: щонайбільше дві одночасно, щоб не впертися в межу запитів. · Wachtrij: hoogstens twee tegelijk.
let bezigAantal = 0; const wachtrij: Array<() => void> = [];
function inRij<R>(taak: () => Promise<R>): Promise<R> {
  return new Promise<R>((ok, nee) => {
    const start = () => { bezigAantal++; taak().then(ok, nee).finally(() => { bezigAantal--; wachtrij.shift()?.(); }); };
    if (bezigAantal < 2) start(); else wachtrij.push(start);
  });
}
const faviconKas = new Map<string, Promise<FaviconUi | null>>();

/** Значок сайту з сервера; замінник — логотип постачальника або літера. · Favicon; anders logo of letter. */
export function Favicoon({ s, domeinId, sub = '', naam, merk, merkNaam, auto = true, groot = false }: { s: StandClient; domeinId: string; sub?: string; naam: string; merk?: string; merkNaam?: string; auto?: boolean; groot?: boolean }) {
  const [data, setData] = useState('');
  useEffect(() => {
    if (!auto) return;
    let weg = false;
    const sleutel = `${domeinId}|${sub}`;
    if (!faviconKas.has(sleutel)) faviconKas.set(sleutel, inRij(() => s.favicon(domeinId, sub)).catch(() => null));
    void faviconKas.get(sleutel)!.then((f) => { if (!weg && f && 'data' in f && f.data.startsWith('data:image/')) setData(f.data); });
    return () => { weg = true; };
  }, [s, domeinId, sub, auto]);
  const g = groot ? ' is-groot' : '';
  if (data) return <span className={`edd-favicon is-beeld${g}`}><img src={data} alt='' width={groot ? 22 : 16} height={groot ? 22 : 16} /></span>;
  if (merk) return <span className={`edd-favicon is-merk${g}`}><Merk merk={merk} naam={merkNaam || naam} maat={groot ? 18 : 14} vorm='gliefje' terugval={<span>{beginLetter(naam)}</span>} /></span>;
  return <span className={`edd-favicon is-letter${g}`} aria-hidden='true'>{beginLetter(naam)}</span>;
}

/** Ряд живих кнопок стану для одного хоста. · Rij live standknoppen voor één host. */
export function Standen({ s, t, domeinId, sub = '', soorten, auto = true, begin }: { s: StandClient; t: T; domeinId: string; sub?: string; soorten: StandSoortUi[]; auto?: boolean; begin?: Partial<Record<StandSoortUi, StandUi>> }) {
  const [st, setSt] = useState<Partial<Record<StandSoortUi, StandUi | 'bezig' | { fout: string }>>>(begin ?? {});
  const [gekozen, setGekozen] = useState<StandSoortUi | null>(null);
  const gestart = useRef(false);
  const controleer = async (soort: StandSoortUi) => {
    setSt((x) => ({ ...x, [soort]: 'bezig' }));
    try { const u = await inRij(() => s.status(domeinId, soort, sub)); setSt((x) => ({ ...x, [soort]: u })); }
    catch (e) { setSt((x) => ({ ...x, [soort]: { fout: foutTekst(e, t) } })); }
  };
  useEffect(() => {
    if (!auto || gestart.current) return; gestart.current = true;
    for (const soort of soorten) if (!begin?.[soort]) void controleer(soort);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  const g = gekozen ? st[gekozen] : undefined;
  const reden = !gekozen ? '' : g === 'bezig' ? t('Перевіряю…', 'Controleren…') : g && 'fout' in g ? g.fout : standTekst((g as StandUi) ?? null, t).reden;
  return (
    <div className='edd-standen'>
      <div className='edd-standen-rij' role='group' aria-label={t('Живі стани', 'Live standen')}>
        {soorten.map((soort) => {
          const w = st[soort];
          const toon = w === 'bezig' ? 'bezig' : !w ? 'stil' : 'fout' in w ? 'fout' : w.toon;
          const kort = w === 'bezig' ? t('перевіряю…', 'controleren…') : w && 'fout' in w ? t('помилка перевірки', 'controle mislukt') : standTekst((w as StandUi) ?? null, t).kort;
          const label = t(SOORT_LABELS[soort][0], SOORT_LABELS[soort][1]);
          return (
            <button key={soort} type='button' className={`edd-chip is-${toon}${gekozen === soort ? ' is-gekozen' : ''}`} data-stand={soort}
              aria-pressed={gekozen === soort} aria-label={t(`${label}: зараз ${kort}. Натисніть, щоб перевірити ще раз`, `${label}: nu ${kort}. Tik om opnieuw te controleren`)}
              onClick={() => { setGekozen(soort); void controleer(soort); }}>
              <span className='edd-stip' aria-hidden='true' /><span className='edd-chip-soort'>{label}</span><span className='edd-chip-nu'>{t('Зараз: ', 'Nu: ')}{kort}</span>
            </button>
          );
        })}
      </div>
      {gekozen ? <p className={`edd-oorzaak is-${typeof g === 'object' && g && !('fout' in g) ? g.toon : g === 'bezig' ? 'bezig' : 'fout'}`} role='status'>{reden}</p> : null}
    </div>
  );
}

/** Швидке додавання піддомена. · Snel een subdomein toevoegen. */
export function SubdomeinVorm({ s, t, domeinId, domeinUnicode, onKlaar, onAnnuleer }: { s: StandClient; t: T; domeinId: string; domeinUnicode: string;
  onKlaar: (r: { ascii: string; unicode: string; dienst: string; regel: string }) => void; onAnnuleer: () => void }) {
  const [naam, setNaam] = useState('');
  const [dienst, setDienst] = useState('hub');
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  const stuur = async (e: React.FormEvent) => {
    e.preventDefault(); setFout('');
    const n = naam.trim().replace(/\.$/, '');
    if (!n) { setFout(t('Впишіть назву піддомена, наприклад «пошта» або «shop».', 'Vul de naam van het subdomein in, bijvoorbeeld «shop».')); return; }
    setBezig(true);
    try { const r = await s.subdomeinMaken(domeinId, n, dienst); onKlaar({ ...r.subdomein, regel: `${r.voorstel.naam} ${r.voorstel.type} ${r.voorstel.waarde}` }); }
    catch (er) { setFout(foutTekst(er, t)); } finally { setBezig(false); }
  };
  return (
    <form className='edd-subvorm' onSubmit={stuur}>
      <label className='edd-subvorm-naam'>
        <span className='edd-verborgen'>{t('Назва піддомена', 'Naam van het subdomein')}</span>
        <input id={`edd-sub-veld-${domeinId}`} className='edd-veld' value={naam} onChange={(e) => setNaam(e.target.value)} placeholder={t('пошта', 'shop')} autoComplete='off' spellCheck={false} maxLength={120} autoFocus />
        <span className='edd-subvorm-zone'>.{domeinUnicode}</span>
      </label>
      <label className='edd-subvorm-dienst'>
        <span className='edd-verborgen'>{t('Куди веде', 'Waarheen')}</span>
        <select id={`edd-sub-dienst-${domeinId}`} className='edd-veld' value={dienst} onChange={(e) => setDienst(e.target.value)}>
          {Object.keys(DIENST_LABELS).map((d) => <option key={d} value={d}>{dienstLabel(d, t)}</option>)}
        </select>
      </label>
      <span className='edd-acties'>
        <button type='submit' className='edd-knop is-hoofd is-klein' disabled={bezig}>{bezig ? t('Додаю…', 'Toevoegen…') : t('Додати', 'Toevoegen')}</button>
        <button type='button' className='edd-knop is-klein' onClick={onAnnuleer}>{t('Скасувати', 'Annuleren')}</button>
      </span>
      {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
    </form>
  );
}

/** Назва з дрібною міткою Punycode. · Naam met kleine Punycode-label. */
export function Naam({ ascii, unicode, zone }: { ascii: string; unicode?: string; zone?: string }) {
  return (
    <span className='edd-naam'>
      <span className='edd-rij-naam'>{unicode || toonNaam(ascii)}{zone ? <span className='edd-zone'>.{zone}</span> : null}</span>
      {isPunycode(ascii) ? <small className='edd-puny' title='Punycode'>{ascii}</small> : null}
    </span>
  );
}
export { Teken };

// ---------------------------------------------------------------------------------------------- живі стани сторінки
type DomeinVoorStand = { id: string; status: string; domeinAscii: string; domeinUnicode: string; ruimte: string; aanbieder: string | null; etiket: string | null; subdomeinen?: Array<{ ascii: string; unicode: string; dienst: string }> };
/** Сховище живих станів сторінки: сама перевіряє активні домени (до 12 хостів), решта — на натиск. · Opslag van live standen. */
export function useLiveStanden(s: StandClient, t: T, domeinen: DomeinVoorStand[] | null, auto = true) {
  const [standen, setStanden] = useState<Record<string, StandWaarde>>({});
  const [laatste, setLaatste] = useState<string | null>(null);
  const gevraagd = useRef(new Set<string>());
  const controleer = useCallback(async (domeinId: string, sub: string, soort: StandSoortUi) => {
    const k = standSleutel(domeinId, sub, soort);
    gevraagd.current.add(k);
    setStanden((x) => ({ ...x, [k]: 'bezig' }));
    try {
      const u = await inRij(() => s.status(domeinId, soort, sub));
      setStanden((x) => ({ ...x, [k]: u })); setLaatste(u.gecontroleerdOp || new Date().toISOString());
    } catch (e) { setStanden((x) => ({ ...x, [k]: { fout: foutTekst(e, t) } })); }
  }, [s, t]);
  const controleerDomein = useCallback((d: DomeinVoorStand) => {
    for (const h of domeinHosts(d)) for (const soort of h.soorten) void controleer(d.id, h.sub, soort);
  }, [controleer]);
  useEffect(() => {
    if (!auto || !domeinen) return;
    let hosts = 0;
    for (const d of domeinen) {
      if (d.status !== 'actief') continue;
      for (const h of domeinHosts(d)) {
        if (++hosts > 12) return;
        for (const soort of h.soorten) if (!gevraagd.current.has(standSleutel(d.id, h.sub, soort))) void controleer(d.id, h.sub, soort);
      }
    }
  }, [auto, domeinen, controleer]);
  return { standen, laatste, controleer, controleerDomein };
}

/** Пігулки станів — лише вигляд. · Standpillen, alleen weergave. */
export function StandChips({ t, soorten, waarden, gekozen, onKies }: { t: T; soorten: StandSoortUi[]; waarden: Partial<Record<StandSoortUi, StandWaarde>>; gekozen?: StandSoortUi | null; onKies: (s: StandSoortUi) => void }) {
  return (
    <div className='edd-standen-rij' role='group' aria-label={t('Стан зараз', 'Stand nu')}>
      {soorten.map((soort) => {
        const w = waarden[soort];
        const toon = w === 'bezig' ? 'bezig' : !w ? 'stil' : 'fout' in w ? 'fout' : w.toon;
        const kort = w === 'bezig' ? t('Перевіряю…', 'Controleren…') : w && 'fout' in w ? t('Не вдалося перевірити', 'Controle mislukt') : standTekst((w as StandUi) ?? null, t).kort;
        const label = t(SOORT_LABELS[soort][0], SOORT_LABELS[soort][1]);
        return (
          <button key={soort} type='button' className={`edd-chip is-${toon}${gekozen === soort ? ' is-gekozen' : ''}`} data-stand={soort}
            aria-pressed={gekozen === soort} title={t(`Зараз: ${kort}. Натисніть, щоб перевірити ще раз`, `Nu: ${kort}. Tik om opnieuw te controleren`)}
            aria-label={t(`${label}: зараз ${kort}. Натисніть, щоб перевірити ще раз`, `${label}: nu ${kort}. Tik om opnieuw te controleren`)}
            onClick={() => onKies(soort)}>
            <span className='edd-stip' aria-hidden='true' /><span className='edd-chip-soort'>{label}</span><span className='edd-chip-nu'>{kort}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Пігулки й примітка одного хоста. Примітка видно одразу для першої проблеми (спершу DNS) з порадою й кнопками; натиск на
 * пігулку — повторна перевірка й показ саме її причини. · Pillen en notitie van één host.
 */
export function HostStand({ t, domeinId, sub = '', soorten, standen, controleer, onGereed }: { t: T; domeinId: string; sub?: string; soorten: StandSoortUi[];
  standen: Readonly<Record<string, StandWaarde>>; controleer: (domeinId: string, sub: string, soort: StandSoortUi) => void; onGereed: () => void }) {
  const [gekozen, setGekozen] = useState<StandSoortUi | null>(null);
  const waarden = Object.fromEntries(soorten.map((x) => [x, standen[standSleutel(domeinId, sub, x)]])) as Partial<Record<StandSoortUi, StandWaarde>>;
  const toon = gekozen ?? eersteProbleem(waarden, soorten);
  const w = toon ? waarden[toon] : undefined;
  let notitie: { soort: string; kop: string; reden: string; herstel?: readonly [string, string, string] } | null = null;
  if (toon && w) {
    const label = t(SOORT_LABELS[toon][0], SOORT_LABELS[toon][1]);
    if (w === 'bezig') notitie = { soort: 'bezig', kop: label, reden: t('Перевіряю…', 'Controleren…') };
    else if ('fout' in w) notitie = { soort: 'fout', kop: label, reden: w.fout };
    else { const tk = standTekst(w, t); notitie = { soort: w.toon, kop: `${label}: ${tk.kort}`, reden: tk.reden, herstel: w.toon === 'fout' || w.toon === 'wacht' ? HERSTEL[w.code] : undefined }; }
  }
  return (
    <div className='edd-standen'>
      <StandChips t={t} soorten={soorten} waarden={waarden} gekozen={gekozen} onKies={(x) => { setGekozen(x); controleer(domeinId, sub, x); }} />
      {notitie ? (
        <div className={`edd-notitie is-${notitie.soort}`} role='status'>
          <p><strong>{notitie.kop}.</strong> {notitie.reden}{notitie.herstel ? <> {t(notitie.herstel[0], notitie.herstel[1])}</> : null}</p>
          {notitie.soort === 'fout' || notitie.soort === 'wacht' ? (
            <span className='edd-acties'>
              {notitie.herstel?.[2] === 'gereed' ? <button type='button' className='edd-knop is-klein is-hoofd' onClick={onGereed}>{t('Виправити: готові записи', 'Herstellen: kant-en-klare records')}</button> : null}
              <button type='button' className='edd-knop is-klein' onClick={() => toon && controleer(domeinId, sub, toon)}>{t('Перевірити ще раз', 'Opnieuw controleren')}</button>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
