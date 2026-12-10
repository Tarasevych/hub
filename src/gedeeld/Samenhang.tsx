// Eén herbruikbare samenhangmelding voor alle pagina's (besluit van de eigenaar t529u): een uitklapbare melding IN de pagina
// (geen modaal venster, geen dialoog van de browser), gestuurd door de server (shared/samenhang.ts):
//   • wat de keuze beperkt en waarom;
//   • «Змінити тут»: eerst een voorbeeld van de gevolgen (wat aan- en uitgaat), dan dezelfde BESTAANDE route als de eigen pagina
//     (step-up opent client.ts zelf), dan voortgang, uitkomst en opnieuw de echte toestand van de server;
//   • of «Перейти» naar de exacte plek, met ?terug=… zodat die pagina «Повернутися» toont (TerugBalk).
// Plus: SamenhangRij (afhankelijkheidsrij zonder schakelaar als iets onbeschikbaar is: reden, «Перейти», plussen en minnen),
// UitschakelWaarschuwing (vóór het opslaan: wat er mee uitgaat) en SamenhangBlok (alle meldingen van één pagina).
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { NieuweSleutelBlok } from './TokenTermijn';
import { foutSleutelVernieuwen, leesVernieuwd, type VernieuwdeSleutel } from './sleutel-client';
import { metTerug, conflictenVoor, schakelbaar, terugUitAdres, type SamenhangConflict, type SamenhangItem, type SamenhangPlek, type SamenhangUit, type Taal, type Tweetalig } from '../../shared/samenhang';
import { haalSamenhang, voerActieUit, type SamenhangFout } from './samenhang-client';
import './gedeeld.css';

const t2 = (p: Tweetalig, taal: Taal): string => (taal === 'uk' ? p[0] : p[1]);
const T = {
  veranderHier: ['Змінити тут', 'Hier wijzigen'] as Tweetalig,
  ga: ['Перейти', 'Openen'] as Tweetalig,
  terug: ['Повернутися', 'Terug'] as Tweetalig,
  terugUitleg: ['Ви перейшли сюди, щоб змінити налаштування.', 'U kwam hier om een instelling te wijzigen.'] as Tweetalig,
  bevestig: ['Підтвердити зміну', 'Wijziging bevestigen'] as Tweetalig,
  annuleer: ['Скасувати', 'Annuleren'] as Tweetalig,
  gaatAan: ['Увімкнеться:', 'Gaat aan:'] as Tweetalig,
  gaatUit: ['Вимкнеться:', 'Gaat uit:'] as Tweetalig,
  stapOp: ['Сайт попросить ще раз підтвердити вхід.', 'De site vraagt nog eens de aanmelding te bevestigen.'] as Tweetalig,
  bezig: ['Виконую зміну…', 'Wijziging wordt uitgevoerd…'] as Tweetalig,
  vernieuwen: ['Перевіряю новий стан на сервері…', 'Nieuwe toestand op de server controleren…'] as Tweetalig,
  gelukt: ['Готово. Стан оновлено з сервера.', 'Klaar. De toestand is opnieuw van de server gelezen.'] as Tweetalig,
  geenConflict: ['Суперечностей між налаштуваннями більше немає.', 'Er zijn geen tegenstrijdige instellingen meer.'] as Tweetalig,
  plus: ['Переваги', 'Voordelen'] as Tweetalig,
  min: ['Недоліки', 'Nadelen'] as Tweetalig,
  alleenEigenaar: ['Змінити це може лише власник сайту.', 'Alleen de eigenaar van de site kan dit wijzigen.'] as Tweetalig,
  waarschuwingKop: ['Ця зміна вимкне також:', 'Deze wijziging zet ook uit:'] as Tweetalig,
  toch: ['Так, змінити', 'Ja, wijzigen'] as Tweetalig,
  laden: ['Перевіряю залежності…', 'Samenhang controleren…'] as Tweetalig,
  opnieuw: ['Перевірити ще раз', 'Opnieuw controleren'] as Tweetalig,
  staat: { aan: ['Увімкнено', 'Aan'], uit: ['Вимкнено', 'Uit'], onbeschikbaar: ['Недоступно', 'Niet beschikbaar'], deels: ['Обмежено', 'Beperkt'] } as Record<SamenhangItem['staat'], Tweetalig>,
};

export function foutTekstSamenhang(code: SamenhangFout, taal: Taal): string {
  const sleutel = foutSleutelVernieuwen(code, taal);
  if (sleutel) return sleutel;
  const m: Record<string, Tweetalig> = {
    GEEN_ROUTE: ['Сервер ще не вміє перевіряти залежності (оновлення сервера в роботі).', 'De server kan de samenhang nog niet controleren (serverupdate in aanbouw).'],
    GEEN_VERBINDING: ['Немає зв’язку із сервером. Перевірте мережу й спробуйте ще раз.', 'Geen verbinding met de server. Controleer het netwerk en probeer opnieuw.'],
    STEP_UP_STRONG_REQUIRED: ['Зміну не виконано: вхід не підтверджено.', 'Niet gewijzigd: de aanmelding werd niet bevestigd.'],
    ONGELDIG: ['Сервер дав незрозумілу відповідь — нічого не змінено.', 'De server gaf een onduidelijk antwoord — er is niets gewijzigd.'],
  };
  return t2(m[code] ?? ['Не вдалося (' + code + '). Нічого не змінено.', 'Mislukt (' + code + '). Er is niets gewijzigd.'], taal);
}

/** Samenhang van één pagina, met herladen na elke wijziging. */
export function useSamenhang(plek: SamenhangPlek) {
  const [data, setData] = useState<SamenhangUit | null>(null);
  const [fout, setFout] = useState<SamenhangFout | null>(null);
  const [laden, setLaden] = useState(true);
  const herlaad = useCallback(async () => {
    setLaden(true);
    const u = await haalSamenhang(plek);
    if (u.ok) { setData(u.data); setFout(null); } else setFout(u.code);
    setLaden(false);
  }, [plek]);
  useEffect(() => { void herlaad(); }, [herlaad]);
  return { data, fout, laden, herlaad };
}

const huidigAdres = () => (typeof location !== 'undefined' ? location.pathname + location.search + location.hash : '/');

function GaKnop({ taal, pad, terug }: { taal: Taal; pad: string; terug?: string | null }) {
  const href = metTerug(pad, terug ?? huidigAdres());
  return href ? <a className='tk-knop' href={href} data-sh-ga>{t2(T.ga, taal)}</a> : null;
}


export function SamenhangMelding({ taal, conflict, onVernieuwd, onGelukt, open: beginOpen = false }: { taal: Taal; conflict: SamenhangConflict; onVernieuwd: () => Promise<void>; /** De melding kan na het vernieuwen verdwijnen (conflict weg): de ouder toont dan het resultaat. */ onGelukt?: (tekst: string, nieuw: VernieuwdeSleutel | null) => void; open?: boolean }) {
  const [open, setOpen] = useState(beginOpen);
  const [fase, setFase] = useState<'rust' | 'voorbeeld' | 'bezig' | 'vernieuwen' | 'gelukt' | 'mislukt'>('rust');
  const [melding, setMelding] = useState('');
  const actie = conflict.oplossingActie ?? null;
  const voerUit = async () => {
    if (!actie) return;
    setFase('bezig'); setMelding(t2(T.bezig, taal));
    const u = await voerActieUit(actie);
    if (!u.ok) { setFase('mislukt'); setMelding(foutTekstSamenhang(u.code, taal)); return; }
    // De server geeft bij een nieuwe sleutel het geheim één keer terug; het moet zichtbaar blijven ook als het conflict verdwijnt.
    const nieuw = leesVernieuwd(u.antwoord);
    setFase('vernieuwen'); setMelding(t2(T.vernieuwen, taal));
    await onVernieuwd();
    setFase('gelukt'); setMelding(t2(T.gelukt, taal));
    onGelukt?.(t2(T.gelukt, taal) + ' (' + t2(actie.tekst, taal) + ')', nieuw);
  };
  const id = 'sh-' + conflict.met.replace(/[^a-z0-9-]/gi, '-');
  return <section className='sh' data-sh-conflict={conflict.met} aria-labelledby={id + '-kop'}>
    <button type='button' className='sh-kop' id={id + '-kop'} aria-expanded={open} aria-controls={id + '-inhoud'} onClick={() => setOpen(!open)}>
      <span className='tk-uitroep' aria-hidden='true'>!</span><span>{t2(conflict.beperkend, taal)}</span><span className='sh-pijl' aria-hidden='true'>{open ? '\u25BE' : '\u25B8'}</span>
    </button>
    {open ? <div className='sh-inhoud' id={id + '-inhoud'}>
      <p>{t2(conflict.reden, taal)}</p>
      {actie && fase === 'voorbeeld' ? <div className='sh-gevolgen' data-sh-voorbeeld>
        {actie.gevolgen.aan.length ? <><strong>{t2(T.gaatAan, taal)}</strong><ul className='sh-lijst'>{actie.gevolgen.aan.map((g, i) => <li key={i} className='sh-plus'>{t2(g, taal)}</li>)}</ul></> : null}
        {actie.gevolgen.uit.length ? <><strong>{t2(T.gaatUit, taal)}</strong><ul className='sh-lijst'>{actie.gevolgen.uit.map((g, i) => <li key={i} className='sh-min'>{t2(g, taal)}</li>)}</ul></> : null}
        {actie.stapOp ? <p className='tk-stand'>{t2(T.stapOp, taal)}</p> : null}
        <div className='sh-knoppen'>
          <button type='button' className='tk-knop hoofd' onClick={() => void voerUit()} data-sh-bevestig>{t2(T.bevestig, taal)}</button>
          <button type='button' className='tk-knop' onClick={() => setFase('rust')}>{t2(T.annuleer, taal)}</button>
        </div>
      </div> : null}
      <div className='sh-knoppen'>
        {actie && (fase === 'rust' || fase === 'mislukt') ? <button type='button' className='tk-knop hoofd' onClick={() => { setFase('voorbeeld'); setMelding(''); }} data-sh-hier>{t2(T.veranderHier, taal)}: {t2(actie.tekst, taal)}</button> : null}
        {conflict.deepLink && fase !== 'bezig' && fase !== 'vernieuwen' ? <GaKnop taal={taal} pad={conflict.deepLink} terug={conflict.terugPad} /> : null}
      </div>
      <p className='sh-status' role='status' aria-live='polite' data-stand={fase === 'gelukt' ? 'gelukt' : fase === 'mislukt' ? 'mislukt' : fase}>{melding}</p>
    </div> : null}
  </section>;
}

/** Rij van één afhankelijke instelling. Onbeschikbaar of alleen voor de eigenaar → GEEN schakelaar: reden, «Перейти», plussen/minnen. */
export function SamenhangRij({ taal, item, isEigenaar, schakelaar, onVernieuwd }: { taal: Taal; item: SamenhangItem; isEigenaar: boolean; schakelaar?: ReactNode; onVernieuwd: () => Promise<void> }) {
  const kan = schakelbaar(item, isEigenaar);
  return <div className='pai-blok sh-rij' data-sh-item={item.id} data-sh-staat={item.staat}>
    <div className='tk-rij'>
      <strong style={{ flex: '1 1 160px' }}>{t2(item.naam, taal)}</strong>
      <span className='pai-badge' data-soort={item.staat === 'aan' ? 'ok' : item.staat === 'onbeschikbaar' ? 'let' : ''}>{t2(T.staat[item.staat], taal)}</span>
      {kan && schakelaar ? schakelaar : null}
    </div>
    {item.reden ? <p className='pai-klein'>{t2(item.reden, taal)}</p> : null}
    {!kan ? <div className='sh-knoppen'>
      {item.wieKan === 'eigenaar' && !isEigenaar ? <p className='pai-klein'>{t2(T.alleenEigenaar, taal)}</p> : item.instellenPad ? <GaKnop taal={taal} pad={item.instellenPad} /> : null}
    </div> : null}
    {(item.voordelen.length || item.nadelen.length) ? <details className='sh-pm'>
      <summary className='pai-klein'>{t2(T.plus, taal)} / {t2(T.min, taal)}</summary>
      <ul className='sh-lijst'>{item.voordelen.map((v, i) => <li key={'p' + i} className='sh-plus'>+ {t2(v, taal)}</li>)}{item.nadelen.map((v, i) => <li key={'m' + i} className='sh-min'>− {t2(v, taal)}</li>)}</ul>
    </details> : null}
    {item.conflicten.map((c) => <SamenhangMelding key={c.met} taal={taal} conflict={c} onVernieuwd={onVernieuwd} />)}
  </div>;
}

/** Vóór het opslaan van een wijziging die andere instellingen uitzet: in de pagina, met de lijst van wat uitgaat. */
export function UitschakelWaarschuwing({ taal, wat, onJa, onNee, bezig }: { taal: Taal; wat: readonly SamenhangItem[]; onJa: () => void; onNee: () => void; bezig?: boolean }) {
  return <div className='sh' data-sh-soort='onbeschikbaar' role='alert' data-sh-waarschuwing>
    <p><strong>{t2(T.waarschuwingKop, taal)}</strong></p>
    <ul className='sh-lijst'>{wat.map((w) => <li key={w.id} className='sh-min'>{t2(w.naam, taal)}</li>)}</ul>
    <div className='sh-knoppen'>
      <button type='button' className='tk-knop gevaar' disabled={bezig} onClick={onJa} data-sh-toch>{t2(T.toch, taal)}</button>
      <button type='button' className='tk-knop' disabled={bezig} onClick={onNee}>{t2(T.annuleer, taal)}</button>
    </div>
  </div>;
}

/** Alle samenhangmeldingen van één pagina (#toegang, sleutels, MCP, meldingen). Geen conflicten of geen antwoord → niets. */
export function SamenhangBlok({ plek, taal }: { plek: SamenhangPlek; taal: Taal }) {
  const s = useSamenhang(plek);
  const [afgerond, setAfgerond] = useState('');
  const [sleutel, setSleutel] = useState<VernieuwdeSleutel | null>(null);
  if (!s.data) return null;
  const lijst = conflictenVoor(s.data.items, plek);
  if (!lijst.length && !afgerond && !sleutel) return null;
  return <div className='tk' data-sh-blok={plek}>
    {lijst.map(({ conflict }) => <SamenhangMelding key={conflict.met + conflict.reden[0]} taal={taal} conflict={conflict} onVernieuwd={s.herlaad} onGelukt={(tekst, nieuw) => { setAfgerond(tekst); if (nieuw) setSleutel(nieuw); }} />)}
    {sleutel ? <NieuweSleutelBlok taal={taal} naam={sleutel.token.name} token={sleutel.token.token} expiresAt={sleutel.token.expiresAt} onSluit={() => setSleutel(null)} /> : null}
    {afgerond && !lijst.length ? <p className='sh-status' role='status' aria-live='polite' data-stand='gelukt' data-sh-afgerond>{afgerond} {t2(T.geenConflict, taal)}</p> : null}
  </div>;
}

/** «Повернутися» op een pagina die via «Перейти» geopend werd (?terug=… in het adres of in het #anker). */
export function TerugBalk({ taal }: { taal: Taal }) {
  const [terug, setTerug] = useState<string | null>(null);
  useEffect(() => {
    const lees = () => setTerug(typeof location !== 'undefined' ? terugUitAdres(location.search, location.hash) : null);
    lees();
    window.addEventListener('hashchange', lees);
    return () => window.removeEventListener('hashchange', lees);
  }, []);
  if (!terug) return null;
  return <div className='terug-balk' data-terug-balk><span>{t2(T.terugUitleg, taal)}</span><a className='tk-knop hoofd' href={terug} data-terug>{t2(T.terug, taal)}</a></div>;
}

export const SAMENHANG_TEKST = T;
