// PROACTIEF-003 — één regel: naam, uitleg, slanke schakelaar Увімкнено/Вимкнено, laatste en volgende controle, «Перевірити зараз».
// Plus het formulier voor «Оголошення»: sites waarvan meldingsmails komen, prijs van/tot, plaats en straal, trefwoorden, welke mailbox.
// Niets vooraf ingevuld; «Зберегти умови» controleert eerst zelf (minstens één site en één mailbox, prijs van ≤ tot) en zegt wat ontbreekt.
import { useId, useState } from 'react';
import type { ProactiefBron, ProactiefRegel } from '../../shared/proactief/contract';
import { KNOP, REGEL_NAAM, REGEL_UITLEG, proactiefTekst as pt } from '../../shared/proactief/teksten';
import type { RegelSoort, Taal } from '../../shared/proactief/model';
import { tijdTekst } from './proactief-client';
import { VoortgangTekst } from './TermijnKiezer';
import { ADVERTENTIE_SITES, ADVERTENTIE_SOORT, type AdvertentieCriteria } from '../../shared/proactief/model';
import { ADVERTENTIE_TEKST, GROEP_NAAM, UI } from '../../shared/proactief/teksten';
import type { ProactiefStaat } from './useProactief';

const isAdvertentie = (r: { soort: string }) => r.soort === ADVERTENTIE_SOORT;
export const regelNaam = (r: { soort: string }, taal: Taal): string =>
  isAdvertentie(r) ? pt(ADVERTENTIE_TEKST.naam, taal) : pt(REGEL_NAAM[r.soort as RegelSoort] ?? [r.soort, r.soort], taal);

export function RegelBlok({ s, taal, regel }: { s: ProactiefStaat; taal: Taal; regel: ProactiefRegel }) {
  const sleutel = 'regel-' + regel.id;
  const nuSleutel = 'nu-' + regel.id;
  const id = useId();
  const uit = s.voortgang[nuSleutel];
  const ingesteld = s.overzicht?.instelling.ingesteldOp != null;
  const nuControleren = async () => {
    const u = await s.doe(nuSleutel, 'regel/nu', { id: regel.id });
    if (u.ok) s.zet(nuSleutel, { stand: 'gelukt', tekst: pt(UI.uitslag(u.uitslag.gecontroleerd, u.uitslag.gevonden, u.uitslag.voorstellen), taal) });
  };
  return <div className='pai-regel' data-pai-regel={regel.soort}>
    <label className='pai-schakel-rij' htmlFor={id}>
      <input id={id} type='checkbox' role='switch' className='pai-schakel' checked={regel.aan} disabled={!ingesteld || s.voortgang[sleutel]?.stand === 'bezig'}
        onChange={(e) => void s.zetRegel(regel, e.target.checked)} />
      <span className='pai-groei'><strong>{regelNaam(regel, taal)}</strong> <span className='pai-klein'>· {pt(regel.aan ? UI.regelAan : UI.regelUit, taal)}</span></span>
    </label>
    <p className='pai-klein'>{isAdvertentie(regel) ? pt(ADVERTENTIE_TEKST.uitleg, taal) : pt(REGEL_UITLEG[regel.soort as RegelSoort], taal)}</p>
    <p className='pai-klein'>{pt(UI.laatst, taal)}: {regel.laatstOp ? tijdTekst(regel.laatstOp, taal) : pt(UI.nooit, taal)}{regel.aan && regel.volgendeOp ? ' \u00b7 ' + pt(UI.volgende, taal) + ': ' + tijdTekst(regel.volgendeOp, taal) : ''}</p>
    <div className='pai-knoppen'>
      <button type='button' className='pai-knop' disabled={!ingesteld || !regel.aan || uit?.stand === 'bezig'} onClick={() => void nuControleren()}>{pt(KNOP.nu, taal)}</button>
    </div>
    <VoortgangTekst v={s.voortgang[sleutel]} />
    <VoortgangTekst v={uit} />
    {isAdvertentie(regel) && <AdvertentieFormulier s={s} taal={taal} regel={regel} />}
  </div>;
}

const getal = (v: string): number | undefined => { const n = Number(v.replace(',', '.')); return v.trim() && Number.isFinite(n) && n >= 0 ? n : undefined; };

/** Controle vóór het bewaren; null = in orde, anders de tekst voor de mens. */
export function advertentieFout(c: AdvertentieCriteria, bronnen: string[]): readonly [string, string] | null {
  if (!c.sites.length) return ADVERTENTIE_TEKST.geenSite;
  if (!bronnen.length) return UI.geenBronnen;
  if (c.prijsMin != null && c.prijsMax != null && c.prijsMin > c.prijsMax) return ADVERTENTIE_TEKST.prijsFout;
  return null;
}

export function AdvertentieFormulier({ s, taal, regel }: { s: ProactiefStaat; taal: Taal; regel?: ProactiefRegel }) {
  const oud = (regel?.criteria ?? {}) as Partial<AdvertentieCriteria>;
  const mailBronnen: ProactiefBron[] = (s.overzicht?.bronnen ?? []).filter((b) => b.soort === 'mail');
  const [sites, setSites] = useState<string[]>(oud.sites ?? []);
  const [eigen, setEigen] = useState('');
  const [min, setMin] = useState(oud.prijsMin != null ? String(oud.prijsMin) : '');
  const [max, setMax] = useState(oud.prijsMax != null ? String(oud.prijsMax) : '');
  const [plaats, setPlaats] = useState(oud.plaats ?? '');
  const [straal, setStraal] = useState(oud.straalKm != null ? String(oud.straalKm) : '');
  const [woorden, setWoorden] = useState((oud.trefwoorden ?? []).join(', '));
  const [bronnen, setBronnen] = useState<string[]>(regel?.bronnen ?? []);
  const [melding, setMelding] = useState<string | null>(null);
  const sleutel = 'advertentie-' + (regel?.id ?? 'nieuw');
  const alle = [...ADVERTENTIE_SITES, ...sites.filter((x) => !ADVERTENTIE_SITES.includes(x))];
  const wissel = (lijst: string[], x: string) => (lijst.includes(x) ? lijst.filter((y) => y !== x) : [...lijst, x]);
  const bewaar = async () => {
    const criteria: AdvertentieCriteria = {
      sites, prijsMin: getal(min), prijsMax: getal(max), plaats: plaats.trim() || undefined, straalKm: getal(straal),
      trefwoorden: woorden.split(',').map((w) => w.trim()).filter(Boolean).slice(0, 20),
    };
    const f = advertentieFout(criteria, bronnen);
    setMelding(f ? pt(f, taal) : null);
    if (f) return;
    await s.doe(sleutel, 'regel/opslaan', { ...(regel ? { id: regel.id } : {}), soort: ADVERTENTIE_SOORT, aan: regel ? regel.aan : true, bronnen, criteria });
  };
  return <fieldset className='pai-blok' data-pai-advertentie={regel?.id ?? 'nieuw'}>
    <legend className='pai-klein'>{pt(ADVERTENTIE_TEKST.sites, taal)}</legend>
    <div className='pai-filter' role='group' aria-label={pt(ADVERTENTIE_TEKST.sites, taal)}>
      {alle.map((x) => <button key={x} type='button' className='pai-chip' role='checkbox' aria-checked={sites.includes(x)} onClick={() => setSites((l) => wissel(l, x))}>{x}</button>)}
    </div>
    <div className='pai-rij'>
      <label className='pai-veld pai-groei'>{pt(ADVERTENTIE_TEKST.eigenSite, taal)}<input value={eigen} onChange={(e) => setEigen(e.target.value)} inputMode='url' maxLength={80} /></label>
      <button type='button' className='pai-knop' disabled={!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(eigen.trim())} onClick={() => { const x = eigen.trim().toLowerCase(); setSites((l) => (l.includes(x) ? l : [...l, x])); setEigen(''); }}>{pt(ADVERTENTIE_TEKST.toevoegen, taal)}</button>
    </div>
    <div className='pai-velden'>
      <label className='pai-veld'>{pt(ADVERTENTIE_TEKST.prijsMin, taal)}<input value={min} onChange={(e) => setMin(e.target.value)} inputMode='decimal' /></label>
      <label className='pai-veld'>{pt(ADVERTENTIE_TEKST.prijsMax, taal)}<input value={max} onChange={(e) => setMax(e.target.value)} inputMode='decimal' /></label>
      <label className='pai-veld'>{pt(ADVERTENTIE_TEKST.plaats, taal)}<input value={plaats} onChange={(e) => setPlaats(e.target.value)} maxLength={80} /></label>
      <label className='pai-veld'>{pt(ADVERTENTIE_TEKST.straal, taal)}<input value={straal} onChange={(e) => setStraal(e.target.value)} inputMode='numeric' /></label>
    </div>
    <label className='pai-veld'>{pt(ADVERTENTIE_TEKST.trefwoorden, taal)}<input value={woorden} onChange={(e) => setWoorden(e.target.value)} maxLength={400} /></label>
    <div className='pai-filter' role='group' aria-label={pt(GROEP_NAAM.mail, taal)}>
      {mailBronnen.map((b) => <button key={b.id} type='button' className='pai-chip' role='checkbox' aria-checked={bronnen.includes(b.id)} onClick={() => setBronnen((l) => wissel(l, b.id))}>{b.label}</button>)}
    </div>
    {!mailBronnen.length && <p className='pai-klein'>{pt(UI.geenBronnen, taal)}</p>}
    {melding && <p className='pai-status' data-stand='mislukt' role='alert'>{melding}</p>}
    <button type='button' className='pai-knop hoofd' disabled={s.voortgang[sleutel]?.stand === 'bezig'} onClick={() => void bewaar()}>{pt(ADVERTENTIE_TEKST.opslaan, taal)}</button>
    <VoortgangTekst v={s.voortgang[sleutel]} />
  </fieldset>;
}
