// DOMEIN-001, Віха 4, частина 4.10 — дерево домену: рядок домену зі значком сайту, живі кнопки стану (DNS, сертифікат,
// доступність, пошта) з крапкою і «Зараз: …», під ним піддомени з вертикальною лінією і швидке додавання піддомена.
// Натиск на кнопку стану — повторна перевірка на сервері й конкретна причина під рядком.
// DOMEIN-001, mijlpaal 4, deel 4.10 — domeinboom: favicon, live standknoppen met stip en «Nu: …», subdomeinen met
// verticale lijn en snel een subdomein toevoegen. Tikken op een standknop: opnieuw controleren en de concrete oorzaak.
import { useEffect, useRef, useState } from 'react';
import Merk from '../merk/Merk';
import {
  standTekst, dienstLabel, beginLetter, toonNaam, isPunycode, SOORT_LABELS, DIENST_LABELS,
  type StandClient, type StandUi, type StandSoortUi, type FaviconUi,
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
export function Favicoon({ s, domeinId, sub = '', naam, merk, merkNaam, auto = true }: { s: StandClient; domeinId: string; sub?: string; naam: string; merk?: string; merkNaam?: string; auto?: boolean }) {
  const [data, setData] = useState('');
  useEffect(() => {
    if (!auto) return;
    let weg = false;
    const sleutel = `${domeinId}|${sub}`;
    if (!faviconKas.has(sleutel)) faviconKas.set(sleutel, inRij(() => s.favicon(domeinId, sub)).catch(() => null));
    void faviconKas.get(sleutel)!.then((f) => { if (!weg && f && 'data' in f && f.data.startsWith('data:image/')) setData(f.data); });
    return () => { weg = true; };
  }, [s, domeinId, sub, auto]);
  if (data) return <img className='edd-favicon' src={data} alt='' width={20} height={20} />;
  if (merk) return <span className='edd-favicon is-merk'><Merk merk={merk} naam={merkNaam || naam} maat={14} vorm='gliefje' terugval={<span>{beginLetter(naam)}</span>} /></span>;
  return <span className='edd-favicon is-letter' aria-hidden='true'>{beginLetter(naam)}</span>;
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
