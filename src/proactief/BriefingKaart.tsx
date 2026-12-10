// PROACTIEF-003 — kaart «Ранковий брифінг»: alleen als hoofdvlag + briefingvlag aan, wizard klaar en de regel aan (briefingZichtbaar).
// Blokken uit de server (Briefing.blokken), en eerlijk wat er met Telegram gebeurde (telegram.status/reden).
import { useEffect, useState } from 'react';
import { InfoTip } from '../InfoTip';
import type { Briefing } from '../../shared/proactief/contract';
import type { Taal } from '../../shared/proactief/model';
import { SCHERM, proactiefTekst as pt } from '../../shared/proactief/teksten';
import { briefingZichtbaar, foutTekst, proactiefAanroep, tijdTekst } from './proactief-client';
import { HULP, UI } from '../../shared/proactief/teksten';
import { useProactief } from './useProactief';
import './proactief.css';

export function telegramRegel(b: Briefing): readonly [string, string] {
  const t = b.telegram;
  if (t.status === 'verstuurd') return [UI.telegramStatus.verstuurd[0] + ' (' + t.chats + ')', UI.telegramStatus.verstuurd[1] + ' (' + t.chats + ')'];
  if (t.status === 'niet-gevraagd') return UI.telegramStatus['niet-gevraagd'];
  if (t.status === 'uitgesteld') return UI.telegramStatus[t.reden];
  return UI.telegramStatus[t.reden];
}

export default function BriefingKaart({ lang }: { lang: Taal }) {
  const s = useProactief(lang);
  const zichtbaar = briefingZichtbaar(s.overzicht);
  const [b, setB] = useState<Briefing | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  useEffect(() => {
    if (!zichtbaar) return;
    let weg = false;
    void proactiefAanroep('briefing', {}).then((u) => { if (weg) return; if (u.ok) { setB(u.briefing); setFout(null); } else setFout(foutTekst(u.code, lang)); });
    return () => { weg = true; };
  }, [zichtbaar, lang]);
  if (!zichtbaar) return null;
  return <section className='pai pai-kaart' data-pai-briefing aria-labelledby='pai-briefing-kop'>
    <h3 id='pai-briefing-kop' className='pai-kop'>{pt(SCHERM.briefing, lang)} <InfoTip label={pt(SCHERM.briefing, lang)}>{pt(HULP.briefingKaart, lang)}</InfoTip></h3>
    {!b && !fout && <p className='pai-status' role='status'>{pt(UI.laden, lang)}</p>}
    {fout && <p className='pai-status' data-stand='mislukt' role='alert'>{fout}</p>}
    {b && <>
      <p className='pai-klein'>{b.datum} · {tijdTekst(b.gegenereerdOp, lang)}</p>
      {b.blokken.map((blok) => <div key={blok.soort} className='pai-blok' data-pai-briefing-blok={blok.soort}>
        <strong>{pt(blok.titel, lang)}</strong>
        <ul className='pai-lijst'>{blok.items.map((it, i) => <li key={i} className='pai-klein' style={{ color: 'var(--text)' }}>{it.tijd ? <b>{it.tijd} </b> : null}{it.link ? <a href={it.link}>{it.tekst}</a> : it.tekst}</li>)}</ul>
        {!blok.items.length && <p className='pai-klein'>{pt(SCHERM.leeg, lang)}</p>}
      </div>)}
      <p className='pai-klein' data-pai-telegram={b.telegram.status}>{pt(telegramRegel(b), lang)}</p>
    </>}
  </section>;
}
