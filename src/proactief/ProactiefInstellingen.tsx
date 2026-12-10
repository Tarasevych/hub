// PROACTIEF-003 — inhoud van de vaste plek van de assistent: «Підключення ШІ» → «Асистент» (/agents#asistent), naast «Доступи»
// en «Журнал» (besluit van de eigenaar t527u: één plek, geen tweede instellingenpagina; het blok in «Персоналізація» is weg).
// • Bovenaan de samenhang van de server (shared/samenhang.ts): wat de assistent nodig heeft en wat hem beperkt. Een onbeschikbare
//   optie heeft GEEN schakelaar: reden, «Перейти» naar de exacte plek (met «Повернутися»), plussen en minnen.
// • Wijzigingen die iets anders uitzetten, vragen eerst in de pagina «Ця зміна вимкне також: …».
// • Dozvoly gebruiken de gedeelde termijnkeuze; «Стоп» is dezelfde stop als in «Доступи» (achterkant: gedeelde noodstop).
// • Journaal: het gedeelde journaal van deze pagina met filter «AI-асистент» (#journaal/proactief). Privacy: uitklapbaar blok hier.
// • Kanaal en stille uren van de briefing: in «Сповіщення» (link); de tijd zelf hoort bij de assistent.
import { useState, type ReactNode } from 'react';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { InfoTip } from '../InfoTip';
import type { ProactiefRegel } from '../../shared/proactief/contract';
import { ADVERTENTIE_SOORT, toestemmingActief, type Taal } from '../../shared/proactief/model';
import {
  GROEP_NAAM, HULP, ONDERTITEL, SCHERM, RECHT_NAAM, STOP_ALLES_KNOP, STOP_ALLES_UITLEG, STOP_KNOP, TITEL, UI, WIZARD_KNOPPEN, proactiefTekst as pt,
} from '../../shared/proactief/teksten';
import { watValtUit, type SamenhangItem } from '../../shared/samenhang';
import { resterendTekst } from '../../shared/toestemming-termijn';
import { SamenhangRij, UitschakelWaarschuwing, useSamenhang, foutTekstSamenhang } from '../gedeeld/Samenhang';
import { afgeleideRijen } from './afhankelijkheid';
import { useProactief, type ProactiefStaat } from './useProactief';
import { InrichtWizard } from './InrichtWizard';
import { ExternAkkoord, MotorKiezer } from './MotorKiezer';
import { AdvertentieFormulier, RegelBlok } from './RegelBlok';
import { ToestemmingBlok } from './ToestemmingBlok';
import { VoortgangTekst } from './TermijnKiezer';
import { PrivacyCentrum } from './PrivacyCentrum';
import './proactief.css';

const T = {
  afhankelijk: ['Від чого залежить асистент', 'Waar de assistent van afhangt'] as const,
  afhankelijkHulp: ['Стан береться із сервера: що увімкнено, що недоступне і чому. Недоступне не має перемикача — лише причина, кнопка «Перейти» до точного налаштування, плюси й мінуси.', 'De toestand komt van de server: wat aan staat, wat niet beschikbaar is en waarom. Wat niet beschikbaar is, heeft geen schakelaar — alleen de reden, «Openen» naar de exacte instelling, plussen en minnen.'] as const,
  journaal: ['Журнал дій асистента', 'Logboek van de assistent'] as const,
  meldingen: ['Канал і тихі години — у «Сповіщення»', 'Kanaal en stille uren — in «Meldingen»'] as const,
  privacy: ['Приватність', 'Privacy'] as const,
};

/** Adres van de instellingen «Сповіщення» (vaste tab melding van het instellingencentrum). */
const MELDINGEN_PAD = '/instellingen#melding';

export default function ProactiefInstellingen({ lang }: { lang: Taal }) {
  const s = useProactief(lang);
  const sh = useSamenhang('proactief');
  const [wizard, setWizard] = useState(false);
  if (!s.vlag) return null;
  const taal = lang;
  const o = s.overzicht;
  return <section className='pai' data-pai-tab aria-labelledby='pai-titel'>
    <h3 id='pai-titel' className='pai-kop'>{pt(TITEL, taal)} <InfoTip label={pt(TITEL, taal)}>{pt(HULP.instellingen, taal)}</InfoTip></h3>
    <p className='pai-sub'>{pt(ONDERTITEL, taal)}</p>
    {s.laden && !o && <p className='pai-status' role='status'>{pt(UI.laden, taal)}</p>}
    {s.fout && <p className='pai-status' data-stand='mislukt' role='alert'>{s.fout} <button type='button' className='pai-knop' onClick={() => void s.herlaad()}>{pt(UI.opnieuwControleren, taal)}</button></p>}
    {o && o.wizardStap !== null && <div className='pai-kaart' data-pai-nog-instellen>
      <p className='pai-kaart-titel'>{pt(WIZARD_KNOPPEN.nogTeDoen, taal)}</p>
      <p className='pai-klein'>{pt(SCHERM.uitgeschakeld, taal)}</p>
      <button type='button' className='pai-knop hoofd' onClick={() => setWizard(true)}>{pt(WIZARD_KNOPPEN.nogTeDoen, taal)}</button>
    </div>}
    <details className='pai-blok' open data-pai-samenhang>
      <summary>{pt(T.afhankelijk, taal)}</summary>
      <div className='pai-rij'><InfoTip label={pt(T.afhankelijk, taal)}>{pt(T.afhankelijkHulp, taal)}</InfoTip><span className='pai-klein pai-groei'>{pt(T.afhankelijkHulp, taal).split('.')[0]}.</span></div>
      {sh.laden && !sh.data && <p className='pai-status' role='status'>{taal === 'uk' ? 'Перевіряю залежності…' : 'Samenhang controleren…'}</p>}
      {sh.fout && <p className='pai-status' data-stand='mislukt' role='alert'>{foutTekstSamenhang(sh.fout, taal)} <button type='button' className='pai-knop' onClick={() => void sh.herlaad()}>{pt(UI.opnieuwControleren, taal)}</button></p>}
      {sh.data?.items.filter((i) => i.id !== 'pai').map((i) => <SamenhangRij key={i.id} taal={taal} item={i} isEigenaar={false} onVernieuwd={sh.herlaad} />)}
    </details>
    {o && <InstellingenInhoud s={s} taal={taal} items={sh.data?.items ?? []} herlaadSamenhang={sh.herlaad} onWizard={() => setWizard(true)} />}
    {wizard && o && <InrichtWizard s={s} taal={taal} onSluit={() => { setWizard(false); void s.herlaad(); void sh.herlaad(); }} />}
  </section>;
}

function Groep({ titel, hulp, taal, children, open }: { titel: readonly [string, string]; hulp: readonly [string, string]; taal: Taal; children: ReactNode; open?: boolean }) {
  return <details className='pai-blok' open={open}>
    <summary>{pt(titel, taal)}</summary>
    <div className='pai-rij'><InfoTip label={pt(titel, taal)}>{pt(hulp, taal)}</InfoTip><span className='pai-klein pai-groei'>{pt(hulp, taal).split('.')[0]}.</span></div>
    {children}
  </details>;
}

type Vraag = { wat: SamenhangItem[]; doe: () => Promise<unknown> } | null;

function InstellingenInhoud({ s, taal, items, herlaadSamenhang, onWizard }: { s: ProactiefStaat; taal: Taal; items: SamenhangItem[]; herlaadSamenhang: () => Promise<void>; onWizard: () => void }) {
  const o = s.overzicht!;
  const [stopVraag, setStopVraag] = useState(false);
  const [extern, setExtern] = useState(false);
  const [vraag, setVraag] = useState<Vraag>(null);
  const [bezig, setBezig] = useState(false);
  const nu = Date.now();
  const klaar = o.instelling.ingesteldOp != null;
  const mail = o.bronnen.filter((b) => b.soort === 'mail');
  const agenda = o.bronnen.filter((b) => b.soort === 'agenda');
  const regels = (soort: string): ProactiefRegel[] => o.regels.filter((r) => r.soort === soort);
  const actief = o.toestemmingen.filter((t) => toestemmingActief(t, nu));
  /** Vóór elke wijziging die iets anders uitzet: eerst in de pagina vragen (geen dialoog van de browser). */
  const metWaarschuwing = (id: string, doe: () => Promise<unknown>) => {
    const wat = watValtUit([...items, ...afgeleideRijen(o, nu)], id);
    if (!wat.length) { void doe().then(() => herlaadSamenhang()); return; }
    setVraag({ wat, doe });
  };
  const stopAlles = async () => { await s.doe('alles-stoppen', 'alles-stoppen', {}); setStopVraag(false); await herlaadSamenhang(); };
  return <>
    {vraag && <UitschakelWaarschuwing taal={taal} wat={vraag.wat} bezig={bezig}
      onJa={() => { setBezig(true); void vraag.doe().then(() => herlaadSamenhang()).finally(() => { setBezig(false); setVraag(null); }); }} onNee={() => setVraag(null)} />}
    <Groep titel={GROEP_NAAM.mail} hulp={HULP.bronnen} taal={taal} open>
      {regels('prijs-mail').map((r) => <RegelBlok key={r.id} s={s} taal={taal} regel={r} />)}
      {mail.map((b) => <div key={b.id} className='pai-blok' data-pai-bron-blok={b.id}>
        {(['lezen.koppen', 'lezen.inhoud', 'concept.mail', 'mail.verzenden'] as const).map((rc) => <ToestemmingBlok key={rc} s={s} taal={taal} bron={b} recht={rc}
          voorUit={(doe) => metWaarschuwing(rc === 'lezen.koppen' ? 'bron.' + b.id : 'recht.' + rc, doe)} />)}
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
        <input type='time' defaultValue={o.instelling.briefingTijd ?? ''} onChange={(e) => { if (/^\d\d:\d\d$/.test(e.target.value)) void s.doe('briefing-tijd', 'instellen/opslaan', { briefingTijd: e.target.value }).then(() => herlaadSamenhang()); }} />
      </label>
      <VoortgangTekst v={s.voortgang['briefing-tijd']} />
      <label className='pai-schakel-rij'><input type='checkbox' role='switch' className='pai-schakel' checked={o.instelling.telegramTitels}
        onChange={(e) => void s.doe('telegram-titels', 'instellen/opslaan', { telegramTitels: e.target.checked })} /> <span>{pt(UI.telegramTitels, taal)}</span></label>
      <VoortgangTekst v={s.voortgang['telegram-titels']} />
      <a className='pai-knop' href={MELDINGEN_PAD} data-pai-meldingen>{pt(T.meldingen, taal)}</a>
    </Groep>
    <Groep titel={GROEP_NAAM.motor} hulp={HULP.motor} taal={taal}>
      <MotorKiezer s={s} taal={taal} gekozen={o.instelling.motor} items={items} herlaadSamenhang={herlaadSamenhang}
        onKies={(m) => { if (m === 'extern') setExtern(true); else { setExtern(false); metWaarschuwing('motor.' + (o.instelling.motor ?? ''), () => s.doe('motor', 'instellen/opslaan', { motor: m })); } }} />
      {(extern || o.instelling.motor === 'extern') && <ExternAkkoord s={s} taal={taal} onKlaar={() => setExtern(false)} />}
      <VoortgangTekst v={s.voortgang['motor']} />
    </Groep>
    <Groep titel={GROEP_NAAM.rechten} hulp={HULP.acties} taal={taal}>
      <ul className='pai-lijst'>
        {actief.map((t) => <li key={t.id} className='pai-kaart' data-pai-toestemming={t.recht}>
          <span className='pai-rij'>{t.uitroepteken && <span className='pai-uitroep' aria-hidden='true'>!</span>}<strong className='pai-groei'>{pt(RECHT_NAAM[t.recht], taal)}</strong>
            <span className='pai-klein'>{resterendTekst(t.verlooptOp, nu, taal)}</span>
            <button type='button' className='pai-knop gevaar' onClick={() => metWaarschuwing(t.recht === 'lezen.koppen' ? 'bron.' + t.bron : 'recht.' + t.recht, () => s.doe('stop-' + t.id, 'toestemming/intrekken', { id: t.id }))}>{pt(STOP_KNOP, taal)}</button></span>
          <span className='pai-klein'>{pt(t.uitleg, taal)}</span>
          <VoortgangTekst v={s.voortgang['stop-' + t.id]} />
        </li>)}
      </ul>
      {!actief.length && <p className='pai-klein'>{pt(UI.geenToestemmingen, taal)}</p>}
    </Groep>
    <Groep titel={T.privacy} hulp={HULP.privacy} taal={taal}>
      <PrivacyCentrum s={s} taal={taal} />
    </Groep>
    <div className='pai-knoppen'>
      <a className='pai-knop' href='#journaal/proactief' data-pai-journaal>{pt(T.journaal, taal)}{o.openVoorstellen ? ' (' + o.openVoorstellen + ')' : ''}</a>
      <button type='button' className='pai-knop' onClick={onWizard}>{pt(WIZARD_KNOPPEN.opnieuw, taal)}</button>
      <button type='button' className='pai-knop gevaar' onClick={() => setStopVraag(true)} data-pai-alles-stoppen>{pt(STOP_ALLES_KNOP, taal)}</button>
    </div>
    <VoortgangTekst v={s.voortgang['alles-stoppen']} />
    <BevestigDialoog open={stopVraag} titel={pt(UI.stopVraag, taal)} uitleg={pt(STOP_ALLES_UITLEG, taal)} bevestigTekst={pt(STOP_ALLES_KNOP, taal)}
      annuleerTekst={pt(UI.annuleren, taal)} gevaarlijk bezig={s.voortgang['alles-stoppen']?.stand === 'bezig'} onBevestig={stopAlles} onAnnuleer={() => setStopVraag(false)} lang={taal} id='pai-alles-stoppen' />
  </>;
}
