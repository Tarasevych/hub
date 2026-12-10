// PROACTIEF-003 — wizard «Налаштування AI-асистента» over het hele scherm, stap voor stap (WIZARD_STAPPEN):
// welkom → motor → bronnen → acties → briefing → samenvatting. NIETS vooraf gekozen: «Далі» blijft dicht tot de mens kiest waar een
// keuze nodig is (motor; briefingtijd of bewust «Без брифінгу»). Elke keuze gaat meteen naar de server (geen verborgen tussenstand),
// de samenvatting toont wat er werkelijk op de server staat en «Завершити й увімкнути» roept instellen/afronden aan.
// Toegankelijk: role=dialog, aria-modal, focus naar de kop bij elke stap, Esc of «Закрити» sluit zonder iets aan te zetten.
import { useEffect, useRef, useState } from 'react';
import { WIZARD_STAPPEN, toestemmingActief, type MotorId, type Taal, type WizardStap } from '../../shared/proactief/model';
import { MOTOR_TEKST, WIZARD_KNOPPEN, WIZARD_TEKST, proactiefTekst as pt, wizardStapNummer } from '../../shared/proactief/teksten';
import { InfoTip } from '../InfoTip';
import { foutTekst, wizardVolgendeMag, type WizardKeuzes } from './proactief-client';
import { ExternAkkoord, MotorKiezer, motorKiesbaar } from './MotorKiezer';
import { ToestemmingBlok } from './ToestemmingBlok';
import { VoortgangTekst } from './TermijnKiezer';
import { HULP, UI } from '../../shared/proactief/teksten';
import type { ProactiefStaat } from './useProactief';
import './proactief.css';

const TIJDEN = ['06:30', '07:00', '07:30', '08:00'];
const HULP_VAN: Record<WizardStap, readonly [string, string]> = {
  welkom: HULP.instellingen, motor: HULP.motor, bronnen: HULP.bronnen, acties: HULP.acties, briefing: HULP.briefing, samenvatting: HULP.samenvatting,
};

export function InrichtWizard({ s, taal, onSluit }: { s: ProactiefStaat; taal: Taal; onSluit: () => void }) {
  const o = s.overzicht;
  const [stap, setStap] = useState<WizardStap>(o?.wizardStap ?? 'welkom');
  const [keuzes, setKeuzes] = useState<WizardKeuzes>(() => ({
    motor: o?.instelling.motor ?? null,
    externAkkoord: false,
    briefingTijd: o?.instelling.briefingTijd ?? null,
  }));
  const kop = useRef<HTMLHeadingElement>(null);
  useEffect(() => { kop.current?.focus(); }, [stap]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onSluit(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onSluit]);
  if (!o) return null;
  const nu = Date.now();
  const externActief = o.toestemmingen.some((t) => t.recht === 'analyse.extern' && toestemmingActief(t, nu));
  const k: WizardKeuzes = { ...keuzes, externAkkoord: externActief };
  const i = WIZARD_STAPPEN.indexOf(stap);
  const mailBronnen = o.bronnen.filter((b) => b.soort === 'mail');
  const agendaBronnen = o.bronnen.filter((b) => b.soort === 'agenda');
  const telegram = o.bronnen.find((b) => b.soort === 'telegram');
  const v = s.voortgang['wizard'];
  const kanVerder = wizardVolgendeMag(stap, k, (m) => motorKiesbaar(s, m)) && v?.stand !== 'bezig';

  const volgende = async () => {
    if (stap === 'motor' && k.motor && k.motor !== 'extern' && o.instelling.motor !== k.motor) {
      const u = await s.doe('wizard', 'instellen/opslaan', { motor: k.motor });
      if (!u.ok) return;
    }
    if (stap === 'briefing') {
      const tijd = k.briefingTijd === 'geen' ? null : k.briefingTijd;
      const u = await s.doe('wizard', 'instellen/opslaan', { briefingTijd: tijd });
      if (!u.ok) return;
    }
    setStap(WIZARD_STAPPEN[Math.min(i + 1, WIZARD_STAPPEN.length - 1)]);
  };
  const afronden = async () => {
    const u = await s.doe('wizard', 'instellen/afronden', {});
    if (u.ok) onSluit();
  };
  const kiesMotor = (m: MotorId) => setKeuzes((x) => ({ ...x, motor: m }));
  const actief = o.toestemmingen.filter((t) => toestemmingActief(t, nu));

  return <div className='pai-wizard-laag' data-pai-wizard={stap}>
    <div className='pai-wizard pai' role='dialog' aria-modal='true' aria-labelledby='pai-wizard-kop'>
      <div className='pai-wizard-kop'>
        <div className='pai-rij'>
          <span className='pai-klein pai-groei'>{pt(UI.stapVan(wizardStapNummer(stap), WIZARD_STAPPEN.length), taal)}</span>
          <button type='button' className='pai-knop' onClick={onSluit} aria-label={pt(UI.sluiten, taal)}>{'\u00d7'}</button>
        </div>
        <div className='pai-wizard-balk' aria-hidden='true'><span style={{ width: ((i + 1) / WIZARD_STAPPEN.length) * 100 + '%' }} /></div>
        <h2 id='pai-wizard-kop' ref={kop} tabIndex={-1} className='pai-kop'>{pt(WIZARD_TEKST[stap].titel, taal)} <InfoTip label={pt(WIZARD_TEKST[stap].titel, taal)}>{pt(HULP_VAN[stap], taal)}</InfoTip></h2>
        <p className='pai-sub'>{pt(WIZARD_TEKST[stap].uitleg, taal)}</p>
      </div>
      <div className='pai-wizard-inhoud'>
        {stap === 'welkom' && <p className='pai-sub'>{pt(UI.welkomLijst, taal)}</p>}
        {stap === 'motor' && <>
          <MotorKiezer s={s} taal={taal} gekozen={k.motor} onKies={kiesMotor} />
          {k.motor === 'extern' && <ExternAkkoord s={s} taal={taal} onKlaar={() => setKeuzes((x) => ({ ...x, motor: 'extern' }))} />}
          {!k.motor && <p className='pai-klein'>{pt(UI.kiesEerst, taal)}</p>}
        </>}
        {stap === 'bronnen' && <>
          {mailBronnen.map((b) => <div key={b.id} className='pai-blok'>
            <ToestemmingBlok s={s} taal={taal} bron={b} recht='lezen.koppen' />
            <ToestemmingBlok s={s} taal={taal} bron={b} recht='lezen.inhoud' />
          </div>)}
          {agendaBronnen.map((b) => <div key={b.id} className='pai-blok'><strong>{b.label}</strong><p className='pai-klein'>{pt(UI.agendaLezen, taal)}</p></div>)}
          {!mailBronnen.length && !agendaBronnen.length && <p className='pai-klein'>{pt(UI.geenBronnen, taal)}</p>}
        </>}
        {stap === 'acties' && <>
          {mailBronnen.map((b) => <div key={b.id} className='pai-blok'>
            <ToestemmingBlok s={s} taal={taal} bron={b} recht='concept.mail' />
            <ToestemmingBlok s={s} taal={taal} bron={b} recht='mail.verzenden' />
          </div>)}
          {agendaBronnen.map((b) => <div key={b.id} className='pai-blok'><ToestemmingBlok s={s} taal={taal} bron={b} recht='agenda.verplaatsen' /></div>)}
        </>}
        {stap === 'briefing' && <>
          <div className='pai-filter' role='radiogroup' aria-label={pt(UI.briefingTijd, taal)}>
            {TIJDEN.map((t) => <button key={t} type='button' role='radio' className='pai-chip' aria-checked={k.briefingTijd === t} onClick={() => setKeuzes((x) => ({ ...x, briefingTijd: t }))}>{t}</button>)}
            <button type='button' role='radio' className='pai-chip' aria-checked={k.briefingTijd === 'geen'} onClick={() => setKeuzes((x) => ({ ...x, briefingTijd: 'geen' }))}>{pt(UI.briefingGeen, taal)}</button>
          </div>
          <label className='pai-veld'>{pt(UI.eigenTijd, taal)}
            <input type='time' value={k.briefingTijd && k.briefingTijd !== 'geen' ? k.briefingTijd : ''} onChange={(e) => setKeuzes((x) => ({ ...x, briefingTijd: e.target.value || null }))} />
          </label>
          {telegram && k.briefingTijd && k.briefingTijd !== 'geen' && <div className='pai-blok'>
            <ToestemmingBlok s={s} taal={taal} bron={telegram} recht='kanaal.telegram' />
          </div>}
        </>}
        {stap === 'samenvatting' && <>
          <div className='pai-blok'>
            <p><strong>{pt(UI.motorGekozen, taal)}:</strong> {o.instelling.motor ? pt(MOTOR_TEKST[o.instelling.motor].naam, taal) : pt(UI.nietsGekozen, taal)}</p>
            <p><strong>{pt(UI.briefingTijd, taal)}:</strong> {o.instelling.briefingTijd ?? pt(UI.briefingGeen, taal)}</p>
          </div>
          <ul className='pai-lijst'>
            {actief.map((t) => <li key={t.id} className='pai-kaart'>{t.uitroepteken && <span className='pai-uitroep' aria-hidden='true'>!</span>} {pt(t.uitleg, taal)}</li>)}
          </ul>
          {!actief.length && <p className='pai-klein'>{pt(UI.geenToestemmingen, taal)}</p>}
        </>}
        {v?.stand === 'mislukt' && v.code && <p className='pai-status' data-stand='mislukt' role='alert'>{foutTekst(v.code, taal)}</p>}
      </div>
      <div className='pai-wizard-voet'>
        <button type='button' className='pai-knop' disabled={i === 0} onClick={() => setStap(WIZARD_STAPPEN[Math.max(i - 1, 0)])}>{pt(WIZARD_KNOPPEN.terug, taal)}</button>
        <VoortgangTekst v={v?.stand === 'mislukt' ? undefined : v} />
        {stap !== 'samenvatting'
          ? <button type='button' className='pai-knop hoofd' disabled={!kanVerder} onClick={() => void volgende()} data-pai-volgende>{pt(WIZARD_KNOPPEN.volgende, taal)}</button>
          : <button type='button' className='pai-knop hoofd' disabled={v?.stand === 'bezig'} onClick={() => void afronden()} data-pai-afronden>{pt(WIZARD_KNOPPEN.afronden, taal)}</button>}
      </div>
    </div>
  </div>;
}
