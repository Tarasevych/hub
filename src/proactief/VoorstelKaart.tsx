// PROACTIEF-003 — kaart van een ПАІ-voorstel, voor het meldingencentrum en het journaal. Uit zichzelf begrijpelijk:
// wie (AI-асистент + regel), wat (titel), wanneer, waarom (samenvatting), wat nu («Схвалити» / «Відхилити» of «niets te doen»).
// Icoon van de bron (post, agenda, advertenties); uitklappen toont de details van de server. «Схвалити» stuurt de hash terug;
// klopt die niet meer (PROACTIEF_HASH_KLOPT_NIET), dan haalt de kaart de nieuwe versie op en zegt dat eerlijk. Vraagt de uitvoering
// nog de bestaande bevestiging (bevestigingId), dan opent hier het bestaande paneel «Запити ШІ на підтвердження».
import { Suspense, lazy, useEffect, useState } from 'react';
import { CalendarDays, Mail, Tag } from 'lucide-react';
import type { Voorstel } from '../../shared/proactief/contract';
import { voorstelIsAfgerond, type Taal, type VoorstelSoort } from '../../shared/proactief/model';
import { KNOP, RISICO_NAAM, VOORSTEL_STATUS_NAAM, VOORTGANG, proactiefTekst as pt } from '../../shared/proactief/teksten';
import { foutTekst, proactiefAanroep, tijdTekst } from './proactief-client';
import { regelNaam as regelNaamVan } from './RegelBlok';
import { VoortgangTekst } from './TermijnKiezer';
import { UI } from '../../shared/proactief/teksten';
import { useProactief, type Voortgang } from './useProactief';
import './proactief.css';

const BevestigingenPaneel = lazy(() => import('../ai-bevestiging/BevestigingenPaneel'));

export const bronVanVoorstel = (soort: VoorstelSoort | string): 'mail' | 'agenda' | 'advertenties' =>
  soort.startsWith('agenda') ? 'agenda' : soort.startsWith('advert') ? 'advertenties' : 'mail';
export const bronPad = (b: ReturnType<typeof bronVanVoorstel>): string => (b === 'agenda' ? '/agenda' : '/mail');

export function BronIcoon({ bron }: { bron: ReturnType<typeof bronVanVoorstel> }) {
  const P = { size: 18, 'aria-hidden': true } as const;
  return bron === 'agenda' ? <CalendarDays {...P} /> : bron === 'advertenties' ? <Tag {...P} /> : <Mail {...P} />;
}

export function VoorstelKaart({ taal, voorstel, regelNaam, onVerandering, annuleerTekst }: {
  taal: Taal; voorstel: Voorstel; regelNaam: string; onVerandering?: () => void; annuleerTekst?: readonly [string, string];
}) {
  const [v, setV] = useState(voorstel);
  useEffect(() => setV(voorstel), [voorstel]);
  const [open, setOpen] = useState(false);
  const [voortgang, setVoortgang] = useState<Voortgang | undefined>();
  const [bevestiging, setBevestiging] = useState(false);
  const bron = bronVanVoorstel(v.soort);
  const wacht = v.status === 'wacht-op-eigenaar';
  const besluit = async (keuze: 'goedkeuren' | 'afwijzen') => {
    setVoortgang({ stand: 'bezig', tekst: pt(VOORTGANG.bezig, taal) });
    const u = await proactiefAanroep('voorstel/besluit', { id: v.id, keuze, hash: v.hash });
    if (u.ok) {
      setV(u.voorstel);
      if (u.bevestigingId) { setBevestiging(true); setVoortgang({ stand: 'gelukt', tekst: pt(UI.bevestigingOpen, taal) }); }
      else setVoortgang({ stand: 'gelukt', tekst: pt(VOORSTEL_STATUS_NAAM[u.voorstel.status], taal) });
      onVerandering?.();
      return;
    }
    if (u.code === 'PROACTIEF_HASH_KLOPT_NIET') {
      const n = await proactiefAanroep('voorstellen', {});
      const vers = n.ok ? n.voorstellen.find((x) => x.id === v.id) : undefined;
      if (vers) setV(vers);
      setOpen(true);
      setVoortgang({ stand: 'mislukt', tekst: pt(UI.hashVernieuwd, taal), code: u.code });
      return;
    }
    setVoortgang({ stand: 'mislukt', tekst: foutTekst(u.code, taal), code: u.code });
  };
  const regelUit = async () => {
    setVoortgang({ stand: 'bezig', tekst: pt(VOORTGANG.bezig, taal) });
    const u = await proactiefAanroep('regel/stoppen', { id: v.regelId });
    setVoortgang(u.ok ? { stand: 'gelukt', tekst: pt(UI.regelUitGedaan, taal) } : { stand: 'mislukt', tekst: foutTekst(u.code, taal), code: u.code });
    if (u.ok) onVerandering?.();
  };
  return <article className='pai-kaart' data-pai-voorstel={v.id} data-pai-status={v.status} aria-label={pt(v.titel, taal)}>
    <div className='pai-kaart-kop'>
      <BronIcoon bron={bron} />
      <div className='pai-groei' style={{ display: 'grid', gap: 2, minWidth: 0 }}>
        <p className='pai-kaart-titel'>{pt(v.titel, taal)}</p>
        <p className='pai-klein'>{pt(UI.wie, taal)}{regelNaam ? ' \u00b7 ' + regelNaam : ''} \u00b7 {tijdTekst(v.aangemaakt, taal)}</p>
      </div>
      <span className='pai-badge' data-soort={wacht ? 'let' : voorstelIsAfgerond(v.status) && v.status !== 'uitgevoerd' ? 'fout' : 'goed'}>{pt(VOORSTEL_STATUS_NAAM[v.status], taal)}</span>
    </div>
    <p className='pai-klein' style={{ color: 'var(--text)' }}>{pt(v.samenvatting, taal)}</p>
    <p className='pai-klein'><b>{pt(UI.watNu, taal)}:</b> {pt(wacht ? UI.watNuWacht : UI.watNuKlaar, taal)}</p>
    {open && <dl className='pai-details'>
      {v.details.map((d, i) => <div key={i} style={{ display: 'contents' }}><dt>{pt(d.label, taal)}</dt><dd>{d.waarde}</dd></div>)}
      <dt>{pt(UI.risico, taal)}</dt><dd>{pt(RISICO_NAAM[v.risico], taal)}</dd>
      {wacht && <><dt>{pt(UI.wachtTot, taal)}</dt><dd>{tijdTekst(v.verlooptOp, taal)}</dd></>}
    </dl>}
    <div className='pai-knoppen'>
      {wacht && <button type='button' className='pai-knop hoofd' disabled={voortgang?.stand === 'bezig'} onClick={() => void besluit('goedkeuren')} data-pai-goedkeuren>{pt(KNOP.goedkeuren, taal)}</button>}
      {wacht && <button type='button' className='pai-knop' disabled={voortgang?.stand === 'bezig'} onClick={() => void besluit('afwijzen')} data-pai-afwijzen>{pt(annuleerTekst ?? KNOP.afwijzen, taal)}</button>}
      <button type='button' className='pai-knop' aria-expanded={open} onClick={() => setOpen((x) => !x)}>{pt(open ? UI.minder : UI.uitleg, taal)}</button>
      <a className='pai-knop' href={bronPad(bron)} style={{ display: 'inline-flex', alignItems: 'center' }}>{pt(KNOP.bronOpenen, taal)}</a>
      <button type='button' className='pai-knop' disabled={voortgang?.stand === 'bezig'} onClick={() => void regelUit()}>{pt(KNOP.regelUit, taal)}</button>
    </div>
    <VoortgangTekst v={voortgang} />
    {bevestiging && <Suspense fallback={<p className='pai-klein'>{pt(UI.laden, taal)}</p>}><BevestigingenPaneel tr={(uk: string, nl: string) => (taal === 'nl' ? nl : uk)} /></Suspense>}
  </article>;
}

/** Voor MeldingenPortaal: kaart bij een melding met kanaal «proactief». Haalt het voorstel bij meta.voorstelId; zonder voorstel (een
 * gewone bevinding) toont hij niets extra en blijft de gewone melding staan. */
export default function VoorstelMeldingKaart({ taal, voorstelId }: { taal: Taal; voorstelId: string }) {
  const s = useProactief(taal);
  const [v, setV] = useState<Voorstel | null>(null);
  useEffect(() => {
    if (!s.vlag) return;
    let weg = false;
    void proactiefAanroep('voorstellen', {}).then((u) => { if (!weg && u.ok) setV(u.voorstellen.find((x) => x.id === voorstelId) ?? null); });
    return () => { weg = true; };
  }, [s.vlag, voorstelId]);
  if (!s.vlag || !v) return null;
  const regel = s.overzicht?.regels.find((r) => r.id === v.regelId);
  return <VoorstelKaart taal={taal} voorstel={v} regelNaam={regel ? regelNaamVan(regel, taal) : ''} onVerandering={() => void s.herlaad()} />;
}
