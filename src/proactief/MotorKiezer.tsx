// PROACTIEF-003 — keuze van de analysemotor: drie kaarten, altijd alle drie zichtbaar, niets vooraf gekozen.
// Per kaart: wat hij doet, «куди йдуть дані» meteen leesbaar, en de ECHTE toestand van de server (motor/status: «Працює»,
// «Модель не знайдено», «Не налаштовано» …) met «Налаштувати» naar het bestaande scherm en «Перевірити ще раз».
// Een motor die niet werkt is niet te kiezen (aria-disabled + uitleg). Externe AI opent een aparte stap voor de uitdrukkelijke
// toestemming: welke gegevens, welke aanbieder, welke termijn, «!» met het risico en een verse bevestiging van de aanmelding.
import { useState } from 'react';
import { AI_AANBIEDERS, type AiAanbiederId } from '../../shared/ai-aanbieders';
import { MOTOREN, TERMIJN_KEUZES, toestemmingActief, type MotorId, type Taal, type TermijnKeuze } from '../../shared/proactief/model';
import { BESCHIKBAARHEID_TEKST, MOTOR_TEKST, STOP_KNOP, proactiefTekst as pt, rechtRisicoTekst, rechtToelichting, TERMIJN_NAAM } from '../../shared/proactief/teksten';
import { tijdTekst } from './proactief-client';
import { TermijnKiezer, VoortgangTekst } from './TermijnKiezer';
import { motorStatusBruikbaar } from '../../shared/proactief/model';
import { MOTOR_STATUS_NAAM, MOTOR_STATUS_UITLEG, UI } from '../../shared/proactief/teksten';
import type { ProactiefStaat } from './useProactief';
import type { SamenhangItem } from '../../shared/samenhang';
import { SamenhangRij } from '../gedeeld/Samenhang';

/** Kan deze motor nu gekozen worden? Server zegt «beschikbaar» én (als gemeten) de status is «werkt». */
export function motorKiesbaar(s: ProactiefStaat, m: MotorId): boolean {
  const info = s.overzicht?.motoren.find((x) => x.id === m);
  const st = s.statusVan(m);
  return info?.beschikbaarheid === 'beschikbaar' && (st ? motorStatusBruikbaar(st) : true);
}

/** Een motor die niet werkt of niet beschikbaar is, krijgt GEEN keuzeknop (besluit t527u): de samenhangrij van de server met reden,
 *  «Перейти» (of «лише власник»), plussen en minnen; zonder samenhangantwoord de status van motor/status met «Налаштувати». */
export function MotorKiezer({ s, taal, gekozen, onKies, items = [], herlaadSamenhang }: { s: ProactiefStaat; taal: Taal; gekozen: MotorId | null; onKies: (m: MotorId) => void; items?: readonly SamenhangItem[]; herlaadSamenhang?: () => Promise<void> }) {
  return <div className='pai-motoren' role='radiogroup' aria-label={pt(UI.kiezen, taal)}>
    {MOTOREN.map((m) => {
      const info = s.overzicht?.motoren.find((x) => x.id === m);
      const st = s.statusVan(m);
      const kan = motorKiesbaar(s, m);
      const tekst = MOTOR_TEKST[m];
      const badge = st ? pt(MOTOR_STATUS_NAAM[st.code], taal) : info ? pt(BESCHIKBAARHEID_TEKST[info.beschikbaarheid], taal) : pt(UI.statusOnbekend, taal);
      const soort = st ? (st.code === 'werkt' ? 'goed' : 'let') : info?.beschikbaarheid === 'beschikbaar' ? 'goed' : 'let';
      const item = items.find((i) => i.id === 'motor.' + m);
      if (!kan && item && item.staat === 'onbeschikbaar') return <div key={m} className='pai-motor-wrap' data-pai-motor={m} data-pai-motor-onbeschikbaar>
        <SamenhangRij taal={taal} item={item} isEigenaar={false} onVernieuwd={herlaadSamenhang ?? (async () => undefined)} />
        <span className='pai-data'><b>{pt(UI.dataWaarheen, taal)}:</b> {pt(tekst.dataWaarheen, taal)}</span>
      </div>;
      return <div key={m} className='pai-motor-wrap' data-pai-motor={m}>
        <div role={kan ? 'radio' : undefined} tabIndex={kan ? 0 : undefined} className='pai-motor' aria-checked={kan ? gekozen === m : undefined}
          onClick={() => kan && onKies(m)} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && kan) { e.preventDefault(); onKies(m); } }}>
          <span className='pai-rij'><strong className='pai-groei'>{pt(tekst.naam, taal)}</strong>
            <span className='pai-badge' data-soort={soort} data-pai-motorstatus={st?.code ?? info?.beschikbaarheid}>{badge}</span></span>
          <span className='pai-klein'>{pt(tekst.beschrijving, taal)}</span>
          <span className='pai-data'><b>{pt(UI.dataWaarheen, taal)}:</b> {pt(tekst.dataWaarheen, taal)}</span>
          {gekozen === m && <span className='pai-badge' data-soort='goed'>{pt(UI.gekozen, taal)}</span>}
        </div>
        {st && st.code !== 'werkt' && <div className='pai-klein' style={{ display: 'grid', gap: 6, marginTop: 6 }}>
          <span>{pt(st.detail ?? MOTOR_STATUS_UITLEG[st.code], taal)}</span>
          <span className='pai-rij'>
            {st.instellenPad && <a className='pai-knop' href={st.instellenPad} data-pai-instellen={m}>{pt(UI.instellen, taal)}</a>}
            <button type='button' className='pai-knop' disabled={s.voortgang['motor-status']?.stand === 'bezig'} onClick={() => void s.controleerMotoren()}>{pt(UI.opnieuwControleren, taal)}</button>
          </span>
          {st.instellenPad && <span>{pt(UI.instellenUitleg, taal)}</span>}
        </div>}
        {st && <p className='pai-klein' style={{ marginTop: 4 }}>{pt(UI.gecontroleerd, taal)}: {tijdTekst(st.gecontroleerdOp, taal)}</p>}
      </div>;
    })}
    <VoortgangTekst v={s.voortgang['motor-status']} />
  </div>;
}

/** Uitdrukkelijke toestemming voor externe AI. Niets vooraf: geen aanbieder, geen termijn, vakje leeg. */
export function ExternAkkoord({ s, taal, onKlaar }: { s: ProactiefStaat; taal: Taal; onKlaar: (aanbieder: AiAanbiederId) => void }) {
  const o = s.overzicht;
  const actief = (o?.toestemmingen ?? []).find((t) => t.recht === 'analyse.extern' && toestemmingActief(t, Date.now()));
  const [aanbieder, setAanbieder] = useState<AiAanbiederId | ''>(o?.instelling.externAanbieder ?? '');
  const [termijn, setTermijn] = useState<TermijnKeuze | null>(null);
  const [akkoord, setAkkoord] = useState(false);
  const v = s.voortgang['extern-akkoord'];
  const geef = async () => {
    if (!aanbieder || !termijn || termijn === 'uit' || !akkoord) return;
    const u = await s.doe('extern-akkoord', 'toestemming/verlenen', { bron: 'analyse', recht: 'analyse.extern', termijn }, { herladen: false });
    if (!u.ok) return;
    const w = await s.doe('extern-akkoord', 'instellen/opslaan', { motor: 'extern', externAanbieder: aanbieder });
    if (w.ok) onKlaar(aanbieder);
  };
  if (actief) return <div className='pai-blok' data-pai-extern-akkoord='actief'>
    <p className='pai-klein'>{pt(actief.uitleg, taal)}</p>
    <button type='button' className='pai-knop gevaar' onClick={() => void s.doe('extern-akkoord', 'toestemming/intrekken', { id: actief.id })}>{pt(STOP_KNOP, taal)}</button>
    <VoortgangTekst v={v} />
  </div>;
  return <fieldset className='pai-blok' data-pai-extern-akkoord='vraag'>
    <legend className='pai-kop'><span className='pai-uitroep' aria-hidden='true'>!</span> {pt(UI.welkeData, taal)}</legend>
    <p className='pai-klein'>{pt(MOTOR_TEKST.extern.dataWaarheen, taal)}</p>
    <p className='pai-klein'>{pt(rechtToelichting('analyse.extern'), taal)}</p>
    <p className='pai-risico'>{pt(rechtRisicoTekst('analyse.extern'), taal)}</p>
    <label className='pai-veld'>{pt(UI.externAanbieder, taal)}
      <select value={aanbieder} onChange={(e) => setAanbieder(e.target.value as AiAanbiederId)}>
        <option value='' disabled>{pt(UI.nietsGekozen, taal)}</option>
        {AI_AANBIEDERS.map((a) => <option key={a.id} value={a.id}>{taal === 'nl' ? a.naamNl : a.naamUk}</option>)}
      </select>
    </label>
    <div className='pai-veld'><span>{pt(UI.externTermijn, taal)}</span>
      <TermijnKiezer taal={taal} recht='analyse.extern' waarde={termijn} onKies={setTermijn} label={pt(UI.externTermijn, taal)} />
    </div>
    <label className='pai-schakel-rij'><input type='checkbox' checked={akkoord} onChange={(e) => setAkkoord(e.target.checked)} /> <span>{pt(UI.externAkkoord, taal)}</span></label>
    <p className='pai-klein'>{pt(UI.stapOp, taal)}</p>
    <button type='button' className='pai-knop hoofd' disabled={!aanbieder || !termijn || termijn === 'uit' || !akkoord || v?.stand === 'bezig'} onClick={() => void geef()}>{pt(UI.externGeven, taal)}{termijn && termijn !== 'uit' ? ' \u00b7 ' + pt(TERMIJN_NAAM[termijn], taal) : ''}</button>
    <VoortgangTekst v={v} />
  </fieldset>;
}
export { TERMIJN_KEUZES };
