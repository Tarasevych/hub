// PROACTIEF-003 — «Центр конфіденційності»: alle bronnen met hun toestemmingen en termijnen («без строку» bij Завжди), één tik
// «Відключити» per bron (toestemming/intrekken met bron), «Скинути всі дозволи» en «Зупинити все» (met bevestiging), de motor
// met «куди йдуть дані», Telegram (recht + «Показувати назви»), een aanwijzing voor de assistent en wat er gelezen wordt en waar het staat.
import { useState } from 'react';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { InfoTip } from '../InfoTip';
import { MAX_INSTRUCTIE, toestemmingActief, type Taal } from '../../shared/proactief/model';
import { MOTOR_TEKST, RECHT_NAAM, SCHERM, STAND_NAAM, STOP_ALLES_KNOP, STOP_ALLES_UITLEG, proactiefTekst as pt } from '../../shared/proactief/teksten';
import { VoortgangTekst } from './TermijnKiezer';
import { JOURNAAL_EERLIJK, WAT_GELEZEN_EERLIJK, WIS_KEUZES, WIS_KNOP, WIS_NIETS, wisResultaat } from './journaal-tekst';
import { TelegramBlok } from './TelegramBlok';
import { GROEP_NAAM, HULP, UI } from '../../shared/proactief/teksten';
import type { ProactiefStaat } from './useProactief';

export function PrivacyCentrum({ s, taal }: { s: ProactiefStaat; taal: Taal }) {
  const o = s.overzicht!;
  const nu = Date.now();
  const [vraag, setVraag] = useState<null | 'intrekken' | 'stoppen' | 'wissen'>(null);
  const [wis, setWis] = useState<readonly string[]>([]);
  const eerste = o.regels.find((r) => r.soort === 'prijs-mail') ?? o.regels[0];
  const [instructie, setInstructie] = useState(eerste?.criteria.instructie ?? '');
  const telegram = o.bronnen.find((b) => b.soort === 'telegram');
  const allesIntrekken = async () => {
    const bronnen = [...new Set(o.toestemmingen.filter((t) => toestemmingActief(t, nu)).map((t) => t.bron))];
    let ok = true;
    for (const b of bronnen) { const u = await s.doe('alles-intrekken', 'toestemming/intrekken', { bron: b }, { herladen: false }); ok = ok && u.ok; }
    if (!bronnen.length) s.zet('alles-intrekken', { stand: 'gelukt', tekst: pt(UI.geenRechten, taal) });
    void s.herlaad();
    setVraag(null);
    return ok;
  };
  const bewaarInstructie = () => eerste && s.doe('instructie', 'regel/opslaan', {
    id: eerste.id, soort: eerste.soort, aan: eerste.aan, bronnen: eerste.bronnen, criteria: { ...eerste.criteria, instructie: instructie.trim().slice(0, MAX_INSTRUCTIE) }, intervalMin: eerste.intervalMin,
  });
  return <div className='pai' data-pai-privacy>
    <h3 className='pai-kop'>{pt(SCHERM.privacy, taal)} <InfoTip label={pt(SCHERM.privacy, taal)}>{pt(HULP.privacy, taal)}</InfoTip></h3>
    <p className='pai-sub'>{pt(SCHERM.privacyUitleg, taal)}</p>
    <div className='pai-blok'>
      <h4>{pt(UI.bronnenKop, taal)}</h4>
      {o.bronnen.filter((b) => b.soort !== 'telegram').map((b) => {
        const rechten = o.toestemmingen.filter((t) => t.bron === b.id && t.ingetrokkenOp == null);
        const sleutel = 'los-' + b.id;
        return <div key={b.id} className='pai-kaart' data-pai-bron={b.id}>
          <span className='pai-rij'><strong className='pai-groei'>{b.label}</strong>
            {!b.bruikbaar && <span className='pai-badge' data-soort='let'>{pt(UI.bronNietBruikbaar, taal)}</span>}
            <button type='button' className='pai-knop gevaar' disabled={!rechten.length || s.voortgang[sleutel]?.stand === 'bezig'} onClick={() => void s.doe(sleutel, 'toestemming/intrekken', { bron: b.id })}>{pt(UI.loskoppelen, taal)}</button></span>
          {rechten.length ? <ul className='pai-lijst'>{rechten.map((t) => <li key={t.id} className='pai-klein'>
            {t.uitroepteken && <span className='pai-uitroep' aria-hidden='true'>!</span>} <b>{pt(RECHT_NAAM[t.recht], taal)}</b> · {pt(STAND_NAAM[t.stand], taal)} · {pt(t.uitleg, taal)}
          </li>)}</ul> : <p className='pai-klein'>{pt(UI.geenRechten, taal)}</p>}
          {!b.bruikbaar && b.reden && <p className='pai-klein'>{pt(b.reden, taal)}</p>}
          <p className='pai-klein'>{pt(UI.loskoppelenUitleg, taal)}</p>
          <VoortgangTekst v={s.voortgang[sleutel]} />
        </div>;
      })}
    </div>
    <div className='pai-blok'>
      <h4>{pt(GROEP_NAAM.motor, taal)}</h4>
      <p>{o.instelling.motor ? pt(MOTOR_TEKST[o.instelling.motor].naam, taal) : pt(UI.nietsGekozen, taal)}</p>
      {o.instelling.motor && <p className='pai-klein'><b>{pt(UI.dataWaarheen, taal)}:</b> {pt(MOTOR_TEKST[o.instelling.motor].dataWaarheen, taal)}</p>}
    </div>
    {telegram && <TelegramBlok taal={taal} titels={<>
      <label className='pai-schakel-rij'><input type='checkbox' role='switch' className='pai-schakel' checked={o.instelling.telegramTitels}
        onChange={(e) => void s.doe('telegram-titels', 'instellen/opslaan', { telegramTitels: e.target.checked })} /> <span>{pt(UI.telegramTitels, taal)}</span></label>
      <VoortgangTekst v={s.voortgang['telegram-titels']} /></>} />}
    {eerste && <div className='pai-blok'>
      <h4>{pt(UI.instructie, taal)}</h4>
      <p className='pai-klein'>{pt(UI.instructieUitleg, taal)}</p>
      <label className='pai-veld'><span className='pai-klein'>{instructie.length}/{MAX_INSTRUCTIE}</span>
        <textarea value={instructie} maxLength={MAX_INSTRUCTIE} onChange={(e) => setInstructie(e.target.value)} disabled={o.instelling.ingesteldOp == null} /></label>
      <button type='button' className='pai-knop' disabled={o.instelling.ingesteldOp == null || s.voortgang['instructie']?.stand === 'bezig'} onClick={() => void bewaarInstructie()}>{pt(UI.instructieOpslaan, taal)}</button>
      <VoortgangTekst v={s.voortgang['instructie']} />
    </div>}
    <div className='pai-blok'>
      <h4>{pt(UI.watGelezen, taal)}</h4>
      <p className='pai-klein' data-pai-watgelezen>{pt(WAT_GELEZEN_EERLIJK, taal)}</p>
      <p className='pai-klein' data-pai-journaal-eerlijk>{pt(JOURNAAL_EERLIJK, taal)}</p>
    </div>
    <div className='pai-blok' data-pai-wissen>
      <h4>{pt(UI.wisVraag, taal)}</h4>
      <p className='pai-klein'>{pt(UI.wisUitleg, taal)}</p>
      {WIS_KEUZES.map((k) => <label key={k.id} className='pai-schakel-rij'><input type='checkbox' role='switch' className='pai-schakel' checked={wis.includes(k.id)} data-pai-wis={k.id}
        onChange={(e) => setWis((x) => (e.target.checked ? [...x, k.id] : x.filter((y) => y !== k.id)))} /> <span>{pt(k.naam, taal)}</span></label>)}
      <button type='button' className='pai-knop gevaar' disabled={!wis.length || s.voortgang['wissen']?.stand === 'bezig'} onClick={() => setVraag('wissen')} data-pai-wis-knop>{pt(WIS_KNOP, taal)}</button>
      {!wis.length && <p className='pai-klein'>{pt(WIS_NIETS, taal)}</p>}
      <VoortgangTekst v={s.voortgang['wissen']} />
    </div>
    <div className='pai-knoppen'>
      <button type='button' className='pai-knop gevaar' onClick={() => setVraag('intrekken')}>{pt(UI.allesIntrekken, taal)}</button>
      <button type='button' className='pai-knop gevaar' onClick={() => setVraag('stoppen')}>{pt(STOP_ALLES_KNOP, taal)}</button>
    </div>
    <VoortgangTekst v={s.voortgang['alles-intrekken'] ?? s.voortgang['alles-stoppen']} />
    <BevestigDialoog open={vraag !== null} titel={pt(vraag === 'stoppen' ? UI.stopVraag : vraag === 'wissen' ? UI.wisVraag : UI.allesIntrekken, taal)}
      uitleg={pt(vraag === 'stoppen' ? STOP_ALLES_UITLEG : vraag === 'wissen' ? UI.wisUitleg : UI.allesIntrekkenUitleg, taal)} bevestigTekst={pt(vraag === 'stoppen' ? STOP_ALLES_KNOP : vraag === 'wissen' ? WIS_KNOP : UI.allesIntrekken, taal)}
      annuleerTekst={pt(UI.annuleren, taal)} gevaarlijk onAnnuleer={() => setVraag(null)} lang={taal} id='pai-privacy-bevestig'
      onBevestig={async () => {
        if (vraag === 'wissen') {
          const u = await s.doe('wissen', 'gegevens/wissen', { wat: wis as never }, { gelukt: undefined });
          if (u.ok) { s.zet('wissen', { stand: 'gelukt', tekst: pt(wisResultaat(u), taal) }); setWis([]); }
          setVraag(null); return;
        }
        if (vraag === 'stoppen') { await s.doe('alles-stoppen', 'alles-stoppen', {}); setVraag(null); } else await allesIntrekken(); }} />
  </div>;
}
