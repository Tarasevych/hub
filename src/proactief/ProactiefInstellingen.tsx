// PROACTIEF-003 — tabblad «AI-асистент» in het instellingencentrum (naast «Персоналізація»).
// Hoofdvlag uit → niets (ook geen overzicht-aanroep). Wizard niet klaar → kaart «Завершіть налаштування» bovenaan; de rest is zichtbaar
// maar uitgeschakeld (eerlijk: de assistent doet niets tot de wizard klaar is). Inklapbare groepen: Пошта і підписки · Календар і план дня ·
// Оголошення · Брифінг · Рушій аналізу · Дозволи. Eén «?» per blok. «Зупинити все» met de gedeelde BevestigDialoog (geen native dialoog).
// Bovenaan drie knoppen voor de schermen van de assistent: instellingen, journaal, privacycentrum (in hetzelfde tabblad).
import { useState, type ReactNode } from 'react';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { InfoTip } from '../InfoTip';
import type { ProactiefRegel } from '../../shared/proactief/contract';
import { toestemmingActief, type Taal } from '../../shared/proactief/model';
import {
  ONDERTITEL, RECHT_NAAM, SCHERM, STOP_ALLES_KNOP, STOP_ALLES_UITLEG, STOP_KNOP, TITEL, WIZARD_KNOPPEN, proactiefTekst as pt,
} from '../../shared/proactief/teksten';
import { useProactief, type ProactiefStaat } from './useProactief';
import { InrichtWizard } from './InrichtWizard';
import { ExternAkkoord, MotorKiezer } from './MotorKiezer';
import { AdvertentieFormulier, RegelBlok } from './RegelBlok';
import { ToestemmingBlok } from './ToestemmingBlok';
import { VoortgangTekst } from './TermijnKiezer';
import { JournaalScherm } from './JournaalScherm';
import { PrivacyCentrum } from './PrivacyCentrum';
import { ADVERTENTIE_SOORT } from '../../shared/proactief/model';
import { GROEP_NAAM, HULP, UI } from '../../shared/proactief/teksten';
import './proactief.css';

type Scherm = 'instellingen' | 'journaal' | 'privacy';

export default function ProactiefInstellingen({ lang, begin = 'instellingen' }: { lang: Taal; begin?: Scherm }) {
  const s = useProactief(lang);
  const [scherm, setScherm] = useState<Scherm>(begin);
  const [wizard, setWizard] = useState(false);
  if (!s.vlag) return null;
  const taal = lang;
  const o = s.overzicht;
  return <section className='pai' data-pai-tab aria-labelledby='pai-titel'>
    <h2 id='pai-titel' className='pai-kop'>{pt(TITEL, taal)} <InfoTip label={pt(TITEL, taal)}>{pt(HULP.instellingen, taal)}</InfoTip></h2>
    <p className='pai-sub'>{pt(ONDERTITEL, taal)}</p>
    <div className='pai-filter' role='tablist' aria-label={pt(TITEL, taal)}>
      {(['instellingen', 'journaal', 'privacy'] as const).map((x) => <button key={x} type='button' role='tab' className='pai-chip' aria-selected={scherm === x} aria-checked={scherm === x}
        onClick={() => setScherm(x)}>{pt(x === 'instellingen' ? SCHERM.instellingen : x === 'journaal' ? SCHERM.journaal : SCHERM.privacy, taal)}{x === 'journaal' && o?.openVoorstellen ? ' (' + o.openVoorstellen + ')' : ''}</button>)}
    </div>
    {s.laden && !o && <p className='pai-status' role='status'>{pt(UI.laden, taal)}</p>}
    {s.fout && <p className='pai-status' data-stand='mislukt' role='alert'>{s.fout} <button type='button' className='pai-knop' onClick={() => void s.herlaad()}>{pt(UI.opnieuwControleren, taal)}</button></p>}
    {o && o.wizardStap !== null && <div className='pai-kaart' data-pai-nog-instellen>
      <p className='pai-kaart-titel'>{pt(WIZARD_KNOPPEN.nogTeDoen, taal)}</p>
      <p className='pai-klein'>{pt(SCHERM.uitgeschakeld, taal)}</p>
      <button type='button' className='pai-knop hoofd' onClick={() => setWizard(true)}>{pt(WIZARD_KNOPPEN.nogTeDoen, taal)}</button>
    </div>}
    {o && scherm === 'instellingen' && <InstellingenInhoud s={s} taal={taal} onWizard={() => setWizard(true)} />}
    {o && scherm === 'journaal' && <JournaalScherm s={s} taal={taal} />}
    {o && scherm === 'privacy' && <PrivacyCentrum s={s} taal={taal} />}
    {wizard && o && <InrichtWizard s={s} taal={taal} onSluit={() => { setWizard(false); void s.herlaad(); }} />}
  </section>;
}

function Groep({ titel, hulp, taal, children, open }: { titel: readonly [string, string]; hulp: readonly [string, string]; taal: Taal; children: ReactNode; open?: boolean }) {
  return <details className='pai-blok' open={open}>
    <summary>{pt(titel, taal)}</summary>
    <div className='pai-rij'><InfoTip label={pt(titel, taal)}>{pt(hulp, taal)}</InfoTip><span className='pai-klein pai-groei'>{pt(hulp, taal).split('.')[0]}.</span></div>
    {children}
  </details>;
}

function InstellingenInhoud({ s, taal, onWizard }: { s: ProactiefStaat; taal: Taal; onWizard: () => void }) {
  const o = s.overzicht!;
  const [stopVraag, setStopVraag] = useState(false);
  const [extern, setExtern] = useState(false);
  const nu = Date.now();
  const klaar = o.instelling.ingesteldOp != null;
  const mail = o.bronnen.filter((b) => b.soort === 'mail');
  const agenda = o.bronnen.filter((b) => b.soort === 'agenda');
  const telegram = o.bronnen.find((b) => b.soort === 'telegram');
  const regels = (soort: string): ProactiefRegel[] => o.regels.filter((r) => r.soort === soort);
  const actief = o.toestemmingen.filter((t) => toestemmingActief(t, nu));
  const stopAlles = async () => { await s.doe('alles-stoppen', 'alles-stoppen', {}); setStopVraag(false); };
  return <>
    <Groep titel={GROEP_NAAM.mail} hulp={HULP.bronnen} taal={taal} open>
      {regels('prijs-mail').map((r) => <RegelBlok key={r.id} s={s} taal={taal} regel={r} />)}
      {mail.map((b) => <div key={b.id} className='pai-blok'>
        {(['lezen.koppen', 'lezen.inhoud', 'concept.mail', 'mail.verzenden'] as const).map((rc) => <ToestemmingBlok key={rc} s={s} taal={taal} bron={b} recht={rc} />)}
      </div>)}
      {!mail.length && <p className='pai-klein'>{pt(UI.geenBronnen, taal)}</p>}
    </Groep>
    <Groep titel={GROEP_NAAM.agenda} hulp={HULP.acties} taal={taal}>
      {regels('agenda-overlap').map((r) => <RegelBlok key={r.id} s={s} taal={taal} regel={r} />)}
      {agenda.map((b) => <div key={b.id} className='pai-blok'><ToestemmingBlok s={s} taal={taal} bron={b} recht='agenda.verplaatsen' /></div>)}
    </Groep>
    <Groep titel={GROEP_NAAM.advertenties} hulp={HULP.advertenties} taal={taal}>
      {regels(ADVERTENTIE_SOORT).map((r) => <RegelBlok key={r.id} s={s} taal={taal} regel={r} />)}
      {klaar && <AdvertentieFormulier s={s} taal={taal} />}
    </Groep>
    <Groep titel={GROEP_NAAM.briefing} hulp={HULP.briefing} taal={taal}>
      {regels('ochtend-briefing').map((r) => <RegelBlok key={r.id} s={s} taal={taal} regel={r} />)}
      <label className='pai-veld'>{pt(UI.briefingTijd, taal)}
        <input type='time' defaultValue={o.instelling.briefingTijd ?? ''} onChange={(e) => { if (/^\d\d:\d\d$/.test(e.target.value)) void s.doe('briefing-tijd', 'instellen/opslaan', { briefingTijd: e.target.value }); }} />
      </label>
      <VoortgangTekst v={s.voortgang['briefing-tijd']} />
      {telegram && <ToestemmingBlok s={s} taal={taal} bron={telegram} recht='kanaal.telegram' />}
      <label className='pai-schakel-rij'><input type='checkbox' role='switch' className='pai-schakel' checked={o.instelling.telegramTitels}
        onChange={(e) => void s.doe('telegram-titels', 'instellen/opslaan', { telegramTitels: e.target.checked })} /> <span>{pt(UI.telegramTitels, taal)}</span></label>
      <VoortgangTekst v={s.voortgang['telegram-titels']} />
    </Groep>
    <Groep titel={GROEP_NAAM.motor} hulp={HULP.motor} taal={taal}>
      <MotorKiezer s={s} taal={taal} gekozen={o.instelling.motor} onKies={(m) => { if (m === 'extern') setExtern(true); else { setExtern(false); void s.doe('motor', 'instellen/opslaan', { motor: m }); } }} />
      {(extern || o.instelling.motor === 'extern') && <ExternAkkoord s={s} taal={taal} onKlaar={() => setExtern(false)} />}
      <VoortgangTekst v={s.voortgang['motor']} />
    </Groep>
    <Groep titel={GROEP_NAAM.rechten} hulp={HULP.acties} taal={taal}>
      <ul className='pai-lijst'>
        {actief.map((t) => <li key={t.id} className='pai-kaart' data-pai-toestemming={t.recht}>
          <span className='pai-rij'>{t.uitroepteken && <span className='pai-uitroep' aria-hidden='true'>!</span>}<strong className='pai-groei'>{pt(RECHT_NAAM[t.recht], taal)}</strong>
            <button type='button' className='pai-knop gevaar' onClick={() => void s.doe('stop-' + t.id, 'toestemming/intrekken', { id: t.id })}>{pt(STOP_KNOP, taal)}</button></span>
          <span className='pai-klein'>{pt(t.uitleg, taal)}</span>
          <VoortgangTekst v={s.voortgang['stop-' + t.id]} />
        </li>)}
      </ul>
      {!actief.length && <p className='pai-klein'>{pt(UI.geenToestemmingen, taal)}</p>}
    </Groep>
    <div className='pai-knoppen'>
      <button type='button' className='pai-knop' onClick={onWizard}>{pt(WIZARD_KNOPPEN.opnieuw, taal)}</button>
      <button type='button' className='pai-knop gevaar' onClick={() => setStopVraag(true)} data-pai-alles-stoppen>{pt(STOP_ALLES_KNOP, taal)}</button>
    </div>
    <VoortgangTekst v={s.voortgang['alles-stoppen']} />
    <BevestigDialoog open={stopVraag} titel={pt(UI.stopVraag, taal)} uitleg={pt(STOP_ALLES_UITLEG, taal)} bevestigTekst={pt(STOP_ALLES_KNOP, taal)}
      annuleerTekst={pt(UI.annuleren, taal)} gevaarlijk bezig={s.voortgang['alles-stoppen']?.stand === 'bezig'} onBevestig={stopAlles} onAnnuleer={() => setStopVraag(false)} lang={taal} id='pai-alles-stoppen' />
  </>;
}
