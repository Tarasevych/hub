// PROACTIEF-003 — «Журнал активності»: bovenaan «За чим стежу зараз» (regels met «Перевірити зараз» en «Скасувати правило»),
// dan de wachtende voorstellen (met «Скасувати пропозицію» = afwijzen) en de stroom van records (journaal, «Показати старіші»).
// Records «автоматично за дозволом» die terug te draaien zijn krijgen «Скасувати»; elk record kan gewist worden (met bevestiging).
import { useCallback, useEffect, useState } from 'react';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { InfoTip } from '../InfoTip';
import type { JournaalRij, Voorstel } from '../../shared/proactief/contract';
import type { Taal } from '../../shared/proactief/model';
import { JOURNAAL_NAAM, KNOP, SCHERM, proactiefTekst as pt } from '../../shared/proactief/teksten';
import { foutTekst, proactiefAanroep, tijdTekst } from './proactief-client';
import { RegelBlok, regelNaam } from './RegelBlok';
import { VoortgangTekst } from './TermijnKiezer';
import { VoorstelKaart } from './VoorstelKaart';
import { HULP, UI } from '../../shared/proactief/teksten';
import type { ProactiefStaat } from './useProactief';

export function JournaalScherm({ s, taal }: { s: ProactiefStaat; taal: Taal }) {
  const o = s.overzicht!;
  const [rijen, setRijen] = useState<JournaalRij[]>([]);
  const [voor, setVoor] = useState<number | null>(null);
  const [voorstellen, setVoorstellen] = useState<Voorstel[]>([]);
  const [fout, setFout] = useState<string | null>(null);
  const [wis, setWis] = useState<JournaalRij | null>(null);
  const klaar = o.instelling.ingesteldOp != null;
  const laad = useCallback(async (meer?: number) => {
    const [j, v] = await Promise.all([proactiefAanroep('journaal', meer ? { voor: meer, limiet: 20 } : { limiet: 20 }), meer ? null : proactiefAanroep('voorstellen', { status: 'wacht-op-eigenaar' })]);
    if (j.ok) { setRijen((oud) => (meer ? [...oud, ...j.rijen] : j.rijen)); setVoor(j.volgendeVoor); setFout(null); } else setFout(foutTekst(j.code, taal));
    if (v && v.ok) setVoorstellen(v.voorstellen);
  }, [taal]);
  useEffect(() => { if (klaar) void laad(); }, [klaar, laad, o]);
  const wissen = async () => {
    if (!wis) return;
    const u = await s.doe('wis-' + wis.id, 'journaal/wissen', { ids: [wis.id] }, { herladen: false });
    if (u.ok) setRijen((r) => r.filter((x) => x.id !== wis.id));
    setWis(null);
  };
  const regelVan = (id: string | null) => o.regels.find((r) => r.id === id);
  return <div className='pai' data-pai-journaal>
    <h3 className='pai-kop'>{pt(SCHERM.journaal, taal)} <InfoTip label={pt(SCHERM.journaal, taal)}>{pt(HULP.journaal, taal)}</InfoTip></h3>
    <p className='pai-sub'>{pt(SCHERM.journaalUitleg, taal)}</p>
    {!klaar && <p className='pai-klein'>{pt(SCHERM.uitgeschakeld, taal)}</p>}
    <div className='pai-blok'>
      <h4>{pt(UI.bezigMet, taal)}</h4>
      {o.regels.filter((r) => r.aan).map((r) => <div key={r.id} className='pai-blok'>
        <RegelBlok s={s} taal={taal} regel={r} />
        <button type='button' className='pai-knop gevaar' onClick={() => void s.doe('stop-regel-' + r.id, 'regel/stoppen', { id: r.id })}>{pt(UI.regelAnnuleren, taal)}</button>
        <VoortgangTekst v={s.voortgang['stop-regel-' + r.id]} />
      </div>)}
      {!o.regels.some((r) => r.aan) && <p className='pai-klein'>{pt(SCHERM.leeg, taal)}</p>}
    </div>
    {voorstellen.length > 0 && <div className='pai-blok'>
      <h4>{pt(UI.openVoorstellen, taal)}</h4>
      {voorstellen.map((v) => <VoorstelKaart key={v.id} taal={taal} voorstel={v} regelNaam={regelVan(v.regelId) ? regelNaam(regelVan(v.regelId)!, taal) : ''} onVerandering={() => { void laad(); void s.herlaad(); }} annuleerTekst={UI.voorstelAnnuleren} />)}
    </div>}
    <div className='pai-blok'>
      <h4>{pt(UI.recent, taal)}</h4>
      {fout && <p className='pai-status' data-stand='mislukt' role='alert'>{fout}</p>}
      <ul className='pai-lijst'>
        {rijen.map((r) => <li key={r.id} className='pai-kaart' data-pai-journaal-soort={r.soort}>
          <span className='pai-rij'><span className='pai-badge'>{pt(JOURNAAL_NAAM[r.soort], taal)}</span><span className='pai-klein pai-groei'>{tijdTekst(r.op, taal)}</span></span>
          <span>{pt(r.samenvatting, taal)}{r.aantal > 1 ? ' (' + r.aantal + ')' : ''}</span>
          {regelVan(r.regelId) && <span className='pai-klein'>{pt(UI.regelNaam, taal)}: {regelNaam(regelVan(r.regelId)!, taal)}</span>}
          <span className='pai-knoppen'>
            {r.soort === 'automatisch' && r.terugdraaibaar && <button type='button' className='pai-knop' onClick={() => void s.doe('terug-' + r.id, 'journaal/terugdraaien', { id: r.id }).then((u) => { if (u.ok) void laad(); })}>{pt(KNOP.terugdraaien, taal)}</button>}
            <button type='button' className='pai-knop' onClick={() => setWis(r)}>{pt(KNOP.wissen, taal)}</button>
          </span>
          <VoortgangTekst v={s.voortgang['terug-' + r.id] ?? s.voortgang['wis-' + r.id]} />
        </li>)}
      </ul>
      {klaar && !rijen.length && !fout && <p className='pai-klein'>{pt(UI.geenJournaal, taal)}</p>}
      {voor != null && <button type='button' className='pai-knop' onClick={() => void laad(voor)}>{pt(UI.meer, taal)}</button>}
    </div>
    <BevestigDialoog open={!!wis} titel={pt(UI.wisVraag, taal)} uitleg={pt(UI.wisUitleg, taal)} bevestigTekst={pt(KNOP.wissen, taal)} annuleerTekst={pt(UI.annuleren, taal)}
      gevaarlijk onBevestig={wissen} onAnnuleer={() => setWis(null)} lang={taal} id='pai-journaal-wissen' />
  </div>;
}
