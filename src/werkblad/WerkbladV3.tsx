// WERKBLAD v3 («Робочий стіл», vrij canvas) — integratie (etappe D). Alleen geladen als de vlag `werkblad-v3` voor deze
// gebruiker aan staat (zie de poort onderaan Werkblad.tsx). Bouwstenen:
//   • data: src/werkblad/api-v3.ts (laden/bewaren met versie per laag, 409 → WerkbladV3Verouderd, terugdraaien), cache voor de 1e weergave;
//   • canvas: src/werkblad/canvas/Canvas.tsx (vrije x/y/w/h, één commit per gebaar, Escape/pointercancel = niets bewaren, ongedaan/opnieuw);
//   • bibliotheek: src/werkblad/bibliotheek/* (register «Все на сайті», ShortcutTegel/MapTegel, contract `werkblad-bibliotheek:toevoegen`);
//   • widgets: dezelfde live widgets als v2 (Inhoud uit Werkblad.tsx, lui geladen, eigen gegevensbronnen ongewijzigd).
// Apparaatklasse komt uit de ECHTE containerbreedte (ResizeObserver), niet uit window.innerWidth. Elke klasse heeft een eigen laag;
// een ontbrekende tablet-/telefoonlaag wordt één keer afgeleid van de computerlaag (aanpassenVanaf) en daarna onafhankelijk bewaard.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CalendarDays, Check, HardDrive, Image, Layers, LayoutGrid, Library, Mail, Plus, RotateCcw, Settings2, Undo2, X } from 'lucide-react';
import { api } from '../platform/client';
import { hubAuthBody } from '../useCanoniekHubAuth';
import { canonicalNavigationUrl } from '../canoniek-navigatie';
import { profielVan, useTech } from '../tech/tech-opslag';
import { ACHTERGRONDEN, standaardWerkblad, werkbladTekst, werkbladWidget, type WerkbladContext, type WerkbladWidgetId } from '../../shared/werkblad-indeling';
import { migreerV2NaarV3, normaliseerLaag, leegLaag } from '../../shared/werkblad-v3';
import type { ApparaatKlasse, CanvasLayout, DesktopEntry } from '../../shared/werkblad-v3-types';
import {
  MAP_ITEM, REGISTER_V3_HAKEN, USR_ID, persoonlijkItem, registerItem, registerItemVoorEntry, toegestaanVoor,
  type PersoonlijkInvoer, type RegisterContext, type RegisterRegel,
} from '../../shared/werkblad-register';
import { bewaarV3, draaiV3Terug, eigenSnelkoppelingen, laadV3, schrijfCacheV3, wisCacheV3, WerkbladV3Verouderd, type LaagStand, type V3Antwoord } from './api-v3';
import { useVlag } from '../functievlag-lezen';
import { haalWerkblad } from './api';
import { weigeringZinUitFout } from '../../shared/weigering-tekst';
import { pasPaginaAchtergrondToe } from './pagina-achtergrond';
import { useZichtbaar } from './gegevens';
import { tr, type Acties, type Dienst, type Lang } from './soorten';
import { Skelet } from './widgets/Vlak';
import { Inhoud, KAAL, WIDGET_ICOON, type WerkbladProps } from './Werkblad';
import HulpVraag from '../hulp/HulpVraag';
import { Canvas, type CanvasStatus } from './canvas/Canvas';
import * as K from './canvas/kern';
import { useContainerBreedte } from './canvas/hooks';
import { Bibliotheek } from './bibliotheek/Bibliotheek';
import { ShortcutTegel } from './bibliotheek/ShortcutTegel';
import { MapTegel } from './bibliotheek/MapTegel';
import { BIBLIOTHEEK_EVENT, BIBLIOTHEEK_MIME, leesSleepData, leesVerzoek, type BibliotheekVerzoek } from './bibliotheek/contract';
import { useWerkbladBlokken } from './blokken/useWerkbladBlokken';
import { heeftBlok, SNEL_TOEGANG, SNEL_TOEGANG_ITEMS } from './blokken/koppeling';
import './werkblad.css';
import './werkblad-maquette.css';
import { useIsMaquette } from '../thema/useThema';

type Lagen = Partial<Record<ApparaatKlasse, LaagStand>>;
const soortVan = (itemId: string) => (itemId.startsWith('wdg:') ? 'widget' : itemId.startsWith('map:') ? 'folder' : 'shortcut') as DesktopEntry['kind'];
/** Grenzen per item uit het register (dezelfde haak als de server). */
export const limietenV3: K.LimietenFn = (itemId) => {
  const g = REGISTER_V3_HAKEN.grenzen(itemId, soortVan(itemId));
  return g ? { minW: g.min.w, minH: g.min.h, maxW: g.max.w, maxH: g.max.h } : undefined;
};
const USR_CACHE_SLEUTEL = (uid: string, ruimte: string) => `tsv:werkblad-v3-usr:${uid}:${ruimte}`;
const USR_OUDE_SLEUTEL = (uid: string) => `tsv:werkblad-v3-usr:${uid}`;
const nieuweId = (l: CanvasLayout) => { for (;;) { const id = `i-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; if (!l.items.some((e) => e.instanceId === id)) return id; } };

function leesUsrCache(uid: string, ruimte: string): PersoonlijkInvoer[] {
  try {
    const raw = localStorage.getItem(USR_CACHE_SLEUTEL(uid, ruimte)) ?? (ruimte === 'prive' ? localStorage.getItem(USR_OUDE_SLEUTEL(uid)) : null);
    const lijst = JSON.parse(raw || '[]');
    return Array.isArray(lijst) ? lijst.slice(0, 100) : [];
  } catch {
    return [];
  }
}

/** Persoonlijke snelkoppelingen: van de server (eigenSnelkoppelingen), aangevuld met wat al op bewaarde lagen staat (config.basis). */
function persoonlijkUit(lagen: Lagen, eigenLijst: readonly PersoonlijkInvoer[]): RegisterRegel[] {
  const uit = new Map<string, RegisterRegel>();
  for (const p of eigenLijst) if (!uit.has(p.id)) { const r = persoonlijkItem(p); if (r) uit.set(r.id, r); }
  for (const l of Object.values(lagen)) for (const e of l?.layout.items || []) {
    if (!USR_ID.test(e.itemId) || uit.has(e.itemId)) continue;
    const r = persoonlijkItem({ id: e.itemId, basis: String(e.config?.basis ?? ''), titel: e.titleOverride, icoon: e.iconOverride });
    if (r) uit.set(r.id, r);
  }
  return [...uit.values()];
}

/** Standaardafmeting van een register-item op dit apparaat (voor 100 %-herstel en proportionele inhoudschaal).
 *  Voor v2-widgets telt naast r × 96 ook de v2-rijtussenruimte (r - 1) × 12 px + 14 px ademruimte voor kaarten
 *  zodat «Стандартний розмір (100 %)» altijd het volledige blok zonder interne schuifbalk toont. */
export function standaardAfmVoor(itemId: string, klasse?: ApparaatKlasse | null): { w: number; h: number } | undefined {
  const r = registerItemVoorEntry(itemId) ?? registerItem(itemId);
  if (!r) return undefined;
  let stdH = r.standaardAfm.h;
  if (r.kind === 'widget') {
    const wid = itemId.slice(4) as WerkbladWidgetId;
    const def = werkbladWidget(wid);
    if (def) {
      const kaal = KAAL.has(wid);
      stdH = Math.max(stdH, def.r * 96 + Math.max(0, def.r - 1) * 12 + (kaal ? 8 : 16));
    }
  }
  if (klasse === 'telefoon' && r.kind === 'widget') return { w: 366, h: stdH };
  if (klasse === 'tablet' && r.kind === 'widget') return { w: Math.min(744, r.standaardAfm.w), h: stdH };
  return { w: r.standaardAfm.w, h: stdH };
}

/** Proportionele inhoudschaal: ALLEEN wanneer een blok langs BEIDE assen tegelijk kleiner (of in proportionele modus groter)
 *  is gemaakt via een HOEKGREEP (nw, ne, sw, se) of de knoppen «Зменшити (−12 %) / Збільшити (+12 %)», schaalt de binnenkant
 *  proportioneel mee. Bij het versmallen of verbreden aan een ZIJGREEP (links/rechts/boven/onder) blijft de tekstgrootte 100 %
 *  en past het blok alleen zijn breedte of hoogte aan (met container-queries / flex-wrap). */
export function inhoudSchaalVoor(
  itemId: string,
  w: number,
  h: number,
  klasse: ApparaatKlasse | null,
  proportioneel: boolean,
  actieveRand?: K.Rand,
): number {
  if (actieveRand && !K.isHoekRand(actieveRand)) return 1;
  const std = standaardAfmVoor(itemId, klasse);
  if (!std || std.w <= 0 || std.h <= 0) return 1;
  const fw = w / std.w, fh = h / std.h;
  const beideKleiner = fw < 0.985 && fh < 0.985;
  const beideGroter = fw > 1.015 && fh > 1.015;
  if (beideKleiner) {
    const f = Math.min(fw, fh);
    return Math.max(0.45, Math.min(1, Number(f.toFixed(3))));
  }
  if (proportioneel && beideGroter) {
    const f = Math.min(fw, fh);
    return Math.min(1.65, Number(f.toFixed(3)));
  }
  return 1;
}

/** Eén live widget op het canvas (zelfde inhoud en gegevensbron als v2, pas laden als in beeld). */
function WidgetV3({ entry, rect, inhoudSchaal, lang, acties, basis, kolommen, bewerken, rctx, vak }: {
  entry: DesktopEntry; rect?: K.Rect; inhoudSchaal: number; vak?: React.ReactNode; lang: Lang; acties: Acties; kolommen: number; bewerken: boolean; rctx: RegisterContext;
  basis: { ctx: WerkbladContext; naam: string; ownerUserId: string; techProfiel: boolean; apiPlatform: boolean; eigenaar: boolean };
}) {
  const id = entry.itemId.slice(4) as WerkbladWidgetId;
  const def = werkbladWidget(id);
  const [ref, zichtbaar] = useZichtbaar<HTMLElement>();
  const reg = registerItem(entry.itemId);
  const t = toegestaanVoor(reg, rctx);
  const kaal = KAAL.has(id);
  const titel = def ? (id === 'oud-blok' || id === 'snelkoppeling' ? String(entry.config?.titel || werkbladTekst(def.titel, lang)) : werkbladTekst(def.titel, lang)) : entry.itemId;
  const Icoon = def ? WIDGET_ICOON[id] : LayoutGrid;
  // legacy (oud-blok/snelkoppeling uit v2) blijft werken: alleen planned/denied (buiten legacy) tonen we als zodanig.
  const geblokkeerd = !t.ok && !reg?.legacy;
  const ew = rect?.w ?? entry.w, eh = rect?.h ?? entry.h;
  const std = standaardAfmVoor(entry.itemId, null);
  const opStandaardMaat = Boolean(std && ew >= std.w - 2 && eh >= std.h - 2);
  const ingeklapt = Boolean(entry.config?.ingeklapt);
  const item = useMemo(() => ({ tid: entry.instanceId, id, k: Math.max(1, Math.min(12, Math.round(ew / 100))), r: Math.max(1, Math.min(8, Math.round(eh / 96))), ...(entry.config ? { inst: entry.config as never } : {}) }), [entry.instanceId, id, ew, eh, entry.config]);
  const schaalStijl: CSSProperties | undefined = inhoudSchaal !== 1
    ? ({ '--wb3-inhoud-schaal': String(inhoudSchaal), zoom: inhoudSchaal, width: '100%', height: '100%' } as CSSProperties)
    : undefined;
  return (
    <article ref={ref} className={`wb-tegel wb3-widget${kaal ? ' is-kaal' : ' is-kaart'}${bewerken ? ' is-instellen' : ''}${inhoudSchaal !== 1 ? ' is-geschaald' : ''}${ingeklapt ? ' is-ingeklapt' : ''}${opStandaardMaat ? ' is-standaard-maat' : ''}`}
      style={schaalStijl} data-wb3-widget={id} data-wb3-standaard-maat={opStandaardMaat ? '1' : undefined} data-wb3-ingeklapt={ingeklapt ? '1' : undefined} data-wb3-schaal={inhoudSchaal !== 1 ? inhoudSchaal.toFixed(2) : undefined} aria-label={titel}>
      {(!kaal || ingeklapt) ? <header className='wb-tegel-kop'><Icoon aria-hidden='true' className='wb-tegel-icoon' /><span className='wb-tegel-titel'>{titel}</span></header> : null}
      {!ingeklapt ? (
        <div className='wb-tegel-inhoud'>
          {!def ? <p className='bib-leeg'>{tr(lang, 'Невідомий віджет.', 'Onbekende widget.')}</p>
            : geblokkeerd ? <p className='wb3-niet' data-wb3-stand={t.ok ? 'ready' : t.beschikbaarheid}>{t.ok ? '' : `${t.beschikbaarheid === 'planned' ? tr(lang, 'Скоро. ', 'Binnenkort. ') : ''}${t.reden[lang]}`}</p>
              : vak ? vak : <Suspense fallback={<Skelet rijen={3} />}><Inhoud {...basis} lang={lang} item={item} acties={acties} zichtbaar={zichtbaar} kolommen={kolommen} /></Suspense>}
        </div>
      ) : null}
    </article>
  );
}

export default function WerkbladV3({ lang, ownerUserId, naam, magBewerken, rechten, onHubTab, eerste, liveV3, vanuitCache = false }: WerkbladProps & { eerste: Extract<V3Antwoord, { aan: true }>; liveV3?: Extract<V3Antwoord, { aan: true }> | null; vanuitCache?: boolean }) {
  const isMaquette = useIsMaquette();
  const tech = useTech();
  const techProfiel = profielVan(tech) === 'technisch';
  const profiel = techProfiel ? 'technisch' : 'gebruiker';
  const [ruimte, zetRuimte] = useState(eerste.ruimte);
  const [lagen, zetLagen] = useState<Lagen>(() => eerste.layouts);
  const lagenRef = useRef(lagen); lagenRef.current = lagen;
  const [achtergrond, zetAchtergrond] = useState(eerste.achtergrond);
  const [achtergrondEigen, zetAchtergrondEigen] = useState('');
  const [status, zetStatus] = useState<CanvasStatus>('idle');
  const [bewerken, zetBewerken] = useState(false);
  const [proportioneel, zetProportioneel] = useState(true);
  const [bib, zetBib] = useState(false);
  const [instellingen, zetInstellingen] = useState(false);
  const [bevestig, zetBevestig] = useState<'' | 'reset' | 'v2'>('');
  const [melding, zetMelding] = useState('');
  const [liveGeladen, zetLiveGeladen] = useState(() => !vanuitCache || Boolean(liveV3));
  const gebruikerBewerktRef = useRef(false);
  const snelkoppelingenSynchroon = useVlag('werkblad-snelkoppelingen-v1', false);
  const paginabouwerAan = useVlag('paginabouwer-v1', false);
  const [pbBezig, zetPbBezig] = useState(false);
  const [eigenUsr, zetEigenUsr] = useState<PersoonlijkInvoer[]>(() =>
    eerste.persoonlijk?.length ? eerste.persoonlijk : leesUsrCache(ownerUserId, ruimte),
  );
  const [hernoemVerzoek, zetHernoemVerzoek] = useState<{ id: string; teller: number } | null>(null);
  const [blokMapHernoem, zetBlokMapHernoem] = useState<{ id: string; waarde: string } | null>(null);
  const houder = useRef<HTMLDivElement>(null);
  const breedte = useContainerBreedte(houder);
  const klasse: ApparaatKlasse | null = breedte ? K.apparaatVoorBreedte(breedte) : null;
  const klasseRef = useRef(klasse); klasseRef.current = klasse;
  const keten = useRef<Promise<unknown>>(Promise.resolve());
  const conflict = useRef<{ klasse: ApparaatKlasse; actueel: LaagStand | null } | null>(null);
  const mislukt = useRef<{ klasse: ApparaatKlasse; layout: CanvasLayout; extra: { achtergrond?: string } } | null>(null);
  const usrGemigreerd = useRef(false);

  // BIB-002: технічний доступ = у облікового запису є технічний профіль (його дає власник). Тоді ярлики технічних сторінок можна ставити й на
  // приватний стіл — як двері; сама сторінка однаково відкривається лише через браму технічного профілю.
  const techToegang = techProfiel || !!tech.profiel;
  const rctx = useMemo<RegisterContext>(() => ({ ruimte, rechten: { apiPlatform: rechten.apiPlatform, eigenaar: rechten.eigenaar }, techToegang }), [ruimte, rechten.apiPlatform, rechten.eigenaar, techToegang]);
  const wctx = useMemo<WerkbladContext>(() => ({ ruimte, eigenaar: rechten.eigenaar, apiPlatform: rechten.apiPlatform }), [ruimte, rechten.eigenaar, rechten.apiPlatform]);
  const persoonlijk = useMemo(() => persoonlijkUit(lagen, eigenUsr), [lagen, eigenUsr]);
  const persoonlijkRef = useRef(persoonlijk); persoonlijkRef.current = persoonlijk;

  useEffect(() => {
    if (!liveV3) return;
    zetLiveGeladen(true);
    if (gebruikerBewerktRef.current) return;
    zetRuimte(liveV3.ruimte);
    lagenRef.current = liveV3.layouts;
    zetLagen(liveV3.layouts);
    zetAchtergrond(liveV3.achtergrond);
    if (liveV3.persoonlijk?.length) zetEigenUsr(liveV3.persoonlijk);
  }, [liveV3]);

  // Cache voor de eerste weergave bij een volgend bezoek (de server blijft de waarheid).
  useEffect(() => { for (const [a, l] of Object.entries(lagen) as [ApparaatKlasse, LaagStand][]) if (l) schrijfCacheV3(ownerUserId, profiel, a, { ruimte, laag: l, achtergrond }); }, [lagen, achtergrond, ownerUserId, profiel, ruimte]);
  useEffect(() => { try { localStorage.setItem(USR_CACHE_SLEUTEL(ownerUserId, ruimte), JSON.stringify(eigenUsr.slice(0, 100))); } catch { /* leeg */ } }, [eigenUsr, ownerUserId, ruimte]);
  useEffect(() => {
    if (!liveGeladen || !snelkoppelingenSynchroon || usrGemigreerd.current || !magBewerken) return;
    const bronPersoonlijk = (liveV3 ?? eerste).persoonlijk;
    if ((bronPersoonlijk?.length ?? 0) === 0 && eigenUsr.length > 0) {
      usrGemigreerd.current = true;
      void eigenSnelkoppelingen(eigenUsr).then((opgeslagen) => { if (opgeslagen.length) zetEigenUsr(opgeslagen); }).catch(() => undefined);
    }
  }, [eerste, liveV3, liveGeladen, eigenUsr, magBewerken, snelkoppelingenSynchroon]);

  // Achtergrond: keuze uit v3; de eigen afbeelding blijft in de v2-kolom (achtergrond_eigen) en wordt daar gelezen.
  useEffect(() => {
    if (achtergrond !== 'eigen') { pasPaginaAchtergrondToe({ achtergrond, achtergrondEigen: '' }); return; }
    let leeft = true;
    haalWerkblad(false, ownerUserId, profiel).then((a) => { if (leeft) { zetAchtergrondEigen(a.achtergrondEigen); pasPaginaAchtergrondToe({ achtergrond, achtergrondEigen: a.achtergrondEigen }); } }).catch(() => undefined);
    return () => { leeft = false; };
  }, [achtergrond, ownerUserId, profiel]);

  const zetLaag = useCallback((a: ApparaatKlasse, l: LaagStand) => { zetLagen((o) => { const n = { ...o, [a]: l }; lagenRef.current = n; return n; }); }, []);

  /** Eén laag atomair bewaren (keten: nooit twee tegelijk). 409 → conflictbalk, NIETS overschreven. */
  const bewaar = useCallback((a: ApparaatKlasse, layout: CanvasLayout, extra: { achtergrond?: string } = {}) => {
    gebruikerBewerktRef.current = true;
    const oud = lagenRef.current[a];
    zetLaag(a, { layout, versie: oud?.versie ?? 0, bijgewerktOp: oud?.bijgewerktOp ?? 0 });
    if (!magBewerken) return;
    if (conflict.current) { zetStatus('conflict'); return; }
    zetStatus('saving');
    keten.current = keten.current.catch(() => undefined).then(async () => {
      if (conflict.current) return;
      try {
        const r = await bewaarV3(a, layout, lagenRef.current[a]?.versie ?? 0, extra);
        mislukt.current = null;
        zetLagen((o) => { const huidig = o[a]; const n = { ...o, [a]: huidig && huidig.layout !== layout ? { ...huidig, versie: r.laag.versie } : r.laag }; lagenRef.current = n; return n; });
        zetAchtergrond(r.achtergrond);
        zetStatus('idle');
      } catch (e) {
        if (e instanceof WerkbladV3Verouderd) { conflict.current = { klasse: a, actueel: e.actueel }; zetStatus('conflict'); return; }
        mislukt.current = { klasse: a, layout, extra }; zetStatus('error');
      }
    });
  }, [magBewerken, zetLaag]);

  const herladen = useCallback(async () => {
    const c = conflict.current; conflict.current = null;
    try {
      const a = await laadV3(undefined, true, ownerUserId, profiel);
      if (a.aan) { lagenRef.current = a.layouts; zetLagen(a.layouts); zetAchtergrond(a.achtergrond); zetEigenUsr(a.persoonlijk); }
      else if (c?.actueel) zetLaag(c.klasse, c.actueel);
      zetStatus('idle'); zetMelding(tr(lang, 'Показано новішу версію з сервера.', 'De nieuwere versie van de server wordt getoond.'));
    } catch { conflict.current = c; zetStatus('conflict'); }
  }, [lang, zetLaag, ownerUserId, profiel]);
  // Werkblad-blokken (vlag `werkblad-blokken`): uit = blk.aan false = niets verandert aan de weergave.
  const zetVersie = useCallback((a: ApparaatKlasse, versie: number) => { zetLagen((o) => { const l = o[a]; if (!l) return o; const n = { ...o, [a]: { ...l, versie } }; lagenRef.current = n; return n; }); }, []);
  const blk = useWerkbladBlokken({ lang, klasse, magBewerken, bewerken, rctx, persoonlijk, lagenRef, zetVersie, bewaarLaag: bewaar, keten, houder, melding: zetMelding,
    herladenV3: async () => { try { const a = await laadV3(undefined, true, ownerUserId, profiel); if (a.aan) { conflict.current = null; lagenRef.current = a.layouts; zetLagen(a.layouts); zetEigenUsr(a.persoonlijk); zetStatus('idle'); } } catch { /* leeg */ } }, snelToegangItems: [...SNEL_TOEGANG_ITEMS], ownerUserId, profiel });
  const opnieuw = useCallback(() => { const m = mislukt.current; if (m) bewaar(m.klasse, m.layout, m.extra); }, [bewaar]);

  // Eerste bezoek op een klasse zonder eigen laag → één keer afleiden van de computerlaag en bewaren (daarna onafhankelijk).
  useEffect(() => {
    if (!liveGeladen || !klasse || lagenRef.current[klasse]) return;
    const pc = lagenRef.current.computer?.layout;
    // Telefoon: flow (geen overlap, zoals de v2→v3-overzetting); tablet erft de modus van de PC.
    const afgeleid = klasse === 'computer' || !pc ? leegLaag(klasse) : { ...K.aanpassenVanaf(pc, K.STANDAARD_CANVASBREEDTE[klasse], limietenV3), ...(klasse === 'telefoon' ? { mode: 'flow' as const } : {}) };
    const schoon = normaliseerLaag(afgeleid, klasse, { ruimte, ...REGISTER_V3_HAKEN });
    bewaar(klasse, schoon);
  }, [liveGeladen, klasse, ruimte, bewaar]);

  const laag = klasse ? lagen[klasse] : undefined;

  /** Commit van het canvas. Een snelkoppeling die op een map is neergezet gaat de map in (parent). */
  const opCommit = useCallback((nieuw: CanvasLayout) => {
    const a = klasseRef.current; if (!a) return;
    const oud = lagenRef.current[a]?.layout;
    let uit = nieuw;
    if (oud) {
      const mappen = nieuw.items.filter((e) => e.kind === 'folder' && !e.parent);
      for (const e of nieuw.items) {
        if (e.kind !== 'shortcut' || e.parent) continue;
        const o = oud.items.find((x) => x.instanceId === e.instanceId);
        if (!o || (o.x === e.x && o.y === e.y)) continue;
        const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
        const m = mappen.find((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h);
        if (m) {
          uit = { ...uit, items: uit.items.map((x) => (x.instanceId === e.instanceId ? { ...x, parent: m.instanceId } : x)) };
          zetMelding(tr(lang, `Додано до теки «${m.titleOverride || 'Тека'}».`, `Toegevoegd aan map «${m.titleOverride || 'Map'}».`));
        }
      }
      // Een verwijderde map laat haar inhoud niet verdwijnen: die komt terug op het werkblad.
      const weg = oud.items.filter((x) => x.kind === 'folder' && !uit.items.some((y) => y.instanceId === x.instanceId)).map((x) => x.instanceId);
      if (weg.length) uit = { ...uit, items: uit.items.map((x) => (x.parent && weg.includes(x.parent) ? (({ parent, ...r }) => { void parent; return r; })(x) : x)) };
      // Werkblad-blokken: snelkoppeling losgelaten boven «Швидкий доступ» gaat het blok in (bewaart zelf laag + blok).
      if (blk.opCanvasCommit(oud, uit)) return;
    }
    bewaar(a, uit);
  }, [bewaar, lang, blk]);

  const uitnemen = useCallback((instanceId: string) => {
    const a = klasseRef.current; const l = a && lagenRef.current[a]?.layout; if (!a || !l) return;
    const e = l.items.find((x) => x.instanceId === instanceId); const m = e && l.items.find((x) => x.instanceId === e.parent);
    if (!e || !m) return;
    const plek = K.vrijePlek(l, instanceId, { x: m.x + m.w + 8, y: m.y, w: e.w, h: e.h }) || { x: m.x, y: m.y + m.h + 8, w: e.w, h: e.h };
    bewaar(a, { ...l, items: l.items.map((x) => (x.instanceId === instanceId ? (({ parent, ...r }) => { void parent; return { ...r, ...plek }; })(x) : x)) });
  }, [bewaar]);

  const hernoemMap = useCallback((instanceId: string, ruweTitel: string) => {
    const a = klasseRef.current; const l = a && lagenRef.current[a]?.layout;
    if (!a || !l || !magBewerken) return;
    const schoon = ruweTitel.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60);
    if (!schoon) return;
    const doel = l.items.find((x) => x.instanceId === instanceId && x.kind === 'folder');
    if (!doel || doel.titleOverride === schoon) return;
    const nieuw = normaliseerLaag(
      { ...l, items: l.items.map((x) => (x.instanceId === instanceId ? { ...x, titleOverride: schoon } : x)) },
      a,
      { ruimte, ...REGISTER_V3_HAKEN },
    );
    bewaar(a, nieuw);
    blk.hernoemBlok(instanceId, schoon);
    zetMelding(tr(lang, `Теку перейменовано на «${schoon}».`, `Map hernoemd naar «${schoon}».`));
  }, [bewaar, blk, lang, magBewerken, ruimte]);

  const vraagMapHernoem = useCallback((instanceId: string) => {
    const a = klasseRef.current; const l = a && lagenRef.current[a]?.layout;
    const doel = l?.items.find((x) => x.instanceId === instanceId && x.kind === 'folder');
    if (!doel || !magBewerken) return;
    if (blk.aan) {
      zetBlokMapHernoem({ id: instanceId, waarde: doel.titleOverride || tr(lang, 'Тека', 'Map') });
      return;
    }
    zetHernoemVerzoek((oud) => ({ id: instanceId, teller: (oud?.teller || 0) + 1 }));
  }, [blk.aan, lang, magBewerken]);

  /** Toevoegen uit de bibliotheek (knop, toetsenbord of slepen). Altijd opnieuw tegen het register + rechten gecontroleerd. */
  const voegToe = useCallback((v: BibliotheekVerzoek) => {
    const a = klasseRef.current; const l = a && lagenRef.current[a]?.layout;
    if (!a || !l || !magBewerken) return;
    const isMap = v.kind === 'folder' || v.itemId.startsWith('map:');
    const item = isMap ? MAP_ITEM : registerItem(v.itemId, persoonlijkRef.current);
    if (!item || (!isMap && item.kind !== v.kind)) { zetMelding(tr(lang, 'Цей елемент не можна додати.', 'Dit item kan niet worden toegevoegd.')); return; }
    const t = toegestaanVoor(item, rctx);
    if (!t.ok) { zetMelding(t.reden[lang]); return; }
    if (item.singleton && l.items.some((e) => e.itemId === item.id)) { zetMelding(tr(lang, 'Цей віджет уже є на столі.', 'Deze widget staat al op het werkblad.')); return; }
    let itemId = item.id;
    if (isMap) { for (let n = 1; ; n += 1) { const k = `map:m${n}`; if (!l.items.some((e) => e.itemId === k)) { itemId = k; break; } } }
    const w = Math.min(item.standaardAfm.w, l.canvasWidth), h = item.standaardAfm.h;
    const instanceId = nieuweId(l);
    const start = v.point ? { x: Math.round(v.point.x - w / 2), y: Math.round(v.point.y - h / 2) } : { x: 16, y: 16 };
    const ruw = K.klemInCanvas({ ...start, w, h }, l);
    const plek = K.vrijePlek(l, instanceId, ruw, 8, 6000) || { ...ruw, y: K.benodigdeHoogte(l) };
    const usr = USR_ID.test(itemId) ? persoonlijkRef.current.find((p) => p.id === itemId) : undefined;
    const entry: DesktopEntry = {
      instanceId, itemId, kind: isMap ? 'folder' : item.kind, ...plek, z: l.items.reduce((m, e) => Math.max(m, e.z), 0) + 1,
      ...(isMap ? { titleOverride: v.titleOverride || item.titel[lang] } : v.titleOverride ? { titleOverride: v.titleOverride } : usr ? { titleOverride: usr.titel[lang] } : {}),
      ...(v.iconOverride ? { iconOverride: v.iconOverride } : usr ? { iconOverride: usr.icoon } : {}),
      ...(usr ? { config: { basis: String(usr.basis), titel: usr.titel[lang], ...(usr.icoon ? { icoon: usr.icoon } : {}) } } : {}),
    };
    bewaar(a, normaliseerLaag({ ...l, items: [...l.items, entry] }, a, { ruimte, ...REGISTER_V3_HAKEN }));
    zetMelding(tr(lang, `«${entry.titleOverride || item.titel.uk}» додано на стіл.`, `«${entry.titleOverride || item.titel.nl}» toegevoegd aan het werkblad.`));
    requestAnimationFrame(() => houder.current?.querySelector<HTMLElement>(`[data-wbc-id="${instanceId}"]`)?.focus());
  }, [bewaar, lang, magBewerken, rctx, ruimte]);
  const voegToeRef = useRef(voegToe); voegToeRef.current = voegToe;

  // Contract: CustomEvent van de bibliotheek (knop / toetsenbord).
  useEffect(() => {
    const f = (e: Event) => { const v = leesVerzoek((e as CustomEvent).detail); if (v) voegToeRef.current(v); };
    addEventListener(BIBLIOTHEEK_EVENT, f);
    return () => removeEventListener(BIBLIOTHEEK_EVENT, f);
  }, []);
  // Contract: slepen uit het paneel (HTML5 drag & drop) → logische canvas-px via de schaal van het canvas.
  const opDrop = (e: React.DragEvent) => {
    const v = leesSleepData(e.dataTransfer); if (!v) return;
    e.preventDefault();
    const wbc = houder.current?.querySelector<HTMLElement>('.wbc'); if (!wbc) return;
    const r = wbc.getBoundingClientRect(), s = Number(wbc.dataset.schaal) || 1;
    voegToe({ ...v, point: { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s } });
  };

  const acties = useMemo<Acties>(() => ({
    hubTab: (tab) => onHubTab(tab),
    dienst: (dienst: Dienst, tab = '') => { location.assign(canonicalNavigationUrl(dienst, tab, lang)); },
    zoek: (vraag) => { const u = new URL(canonicalNavigationUrl('hub', 'zoek', lang)); if (vraag) u.searchParams.set('q', vraag); location.assign(u.toString()); },
    instellen: () => zetBewerken(true),
    catalogus: () => { zetBewerken(true); zetBib(true); },
  }), [lang, onHubTab]);
  const basis = { ctx: wctx, naam, ownerUserId, techProfiel, apiPlatform: rechten.apiPlatform, eigenaar: rechten.eigenaar };
  const kolommen = klasse === 'telefoon' ? 1 : klasse === 'tablet' ? 6 : 12;

  const render = useCallback((e: DesktopEntry, c: { bewerken: boolean; schaal: number; rect?: K.Rect; actieveRand?: K.Rand }) => {
    const ew = c.rect?.w ?? e.w, eh = c.rect?.h ?? e.h;
    const iSchaal = inhoudSchaalVoor(e.itemId, ew, eh, klasse, proportioneel, c.actieveRand);
    if (e.kind === 'widget') return <WidgetV3 entry={e} rect={c.rect} inhoudSchaal={iSchaal} lang={lang} acties={acties} basis={basis} kolommen={kolommen} bewerken={c.bewerken} rctx={rctx} vak={blk.aan && e.itemId === SNEL_TOEGANG ? blk.vakVoor(e, c.bewerken) : undefined} />;
    const tegelStijl: CSSProperties | undefined = iSchaal !== 1 ? ({ '--wb3-inhoud-schaal': String(iSchaal), zoom: iSchaal, width: '100%', height: '100%' } as CSSProperties) : undefined;
    if (e.kind === 'folder' && blk.aan) {
      const bewerkNaam = blokMapHernoem?.id === e.instanceId;
      return (
        <div className='wb3-tegel wb3-map-blok' style={tegelStijl} data-wb3-map-blok={e.instanceId} data-wb3-schaal={iSchaal !== 1 ? iSchaal.toFixed(2) : undefined}>
          {bewerkNaam && magBewerken ? (
            <form className='bib-map-hernoem' onSubmit={(ev) => { ev.preventDefault(); hernoemMap(e.instanceId, blokMapHernoem.waarde); zetBlokMapHernoem(null); }}>
              <input type='text' maxLength={60} autoFocus value={blokMapHernoem.waarde} aria-label={tr(lang, 'Нова назва теки', 'Nieuwe naam van de map')}
                onChange={(ev) => zetBlokMapHernoem({ id: e.instanceId, waarde: ev.target.value.replace(/[<>]/g, '') })}
                onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); zetBlokMapHernoem(null); } }} />
              <button type='submit' className='bib-ikoonknop' aria-label={tr(lang, 'Зберегти назву теки', 'Mapnaam opslaan')}><Check aria-hidden='true' /></button>
              <button type='button' className='bib-ikoonknop' aria-label={tr(lang, 'Скасувати перейменування', 'Hernoemen annuleren')} onClick={() => zetBlokMapHernoem(null)}><X aria-hidden='true' /></button>
            </form>
          ) : (
            <span className='wb3-map-titel' onDoubleClick={() => magBewerken && zetBlokMapHernoem({ id: e.instanceId, waarde: e.titleOverride || tr(lang, 'Тека', 'Map') })}>
              {e.titleOverride || tr(lang, 'Тека', 'Map')}
            </span>
          )}
          {blk.vakVoor(e, c.bewerken)}
        </div>
      );
    }
    if (e.kind === 'shortcut' && blk.aan) { const los = blk.losseTegel(e, c.bewerken); if (los) return <div className='wb3-tegel' style={tegelStijl} data-wb3-schaal={iSchaal !== 1 ? iSchaal.toFixed(2) : undefined}>{los}</div>; }
    if (e.kind === 'folder') {
      const kinderen = (lagenRef.current[klasseRef.current!]?.layout.items || []).filter((x) => x.parent === e.instanceId);
      return (
        <div className='wb3-tegel' style={tegelStijl} data-wb3-schaal={iSchaal !== 1 ? iSchaal.toFixed(2) : undefined}>
          <MapTegel map={e} kinderen={kinderen} lang={lang} ctx={rctx} persoonlijk={persoonlijk} instellen={c.bewerken}
            onUitnemen={magBewerken ? uitnemen : undefined}
            onHernoem={magBewerken ? hernoemMap : undefined}
            hernoemTrigger={hernoemVerzoek?.id === e.instanceId ? hernoemVerzoek.teller : undefined} />
        </div>
      );
    }
    return <div className='wb3-tegel' style={tegelStijl} data-wb3-schaal={iSchaal !== 1 ? iSchaal.toFixed(2) : undefined}><ShortcutTegel itemId={e.itemId} lang={lang} ctx={rctx} titleOverride={e.titleOverride} iconOverride={e.iconOverride} persoonlijk={persoonlijk} instellen={c.bewerken} /></div>;
  }, [lang, acties, kolommen, rctx, persoonlijk, magBewerken, uitnemen, hernoemMap, hernoemVerzoek, blokMapHernoem, lagen, blk, klasse, proportioneel]); // eslint-disable-line react-hooks/exhaustive-deps
  const titel = useCallback((e: DesktopEntry) => {
    if (e.titleOverride) return e.titleOverride;
    const r = registerItemVoorEntry(e.itemId, e.config) ?? registerItem(e.itemId, persoonlijk);
    return r ? r.titel[lang] : e.itemId;
  }, [lang, persoonlijk]);
  const stdAfm = useCallback((itemId: string) => standaardAfmVoor(itemId, klasseRef.current), []);

  const extraActiesVoor = useCallback((e: DesktopEntry) => {
    const lijst: Array<{ id: string; label: string; actief?: boolean }> = [];
    const r = registerItemVoorEntry(e.itemId, e.config) ?? registerItem(e.itemId, persoonlijkRef.current);
    const id = e.kind === 'widget' ? e.itemId.slice(4) : '';
    const heeftOpen = Boolean(r?.doel) || ['post', 'agenda', 'taken', 'notities', 'bord', 'bestanden', 'opslag', 'zoek-recent', 'ai', 'github', 'tech-server', 'tech-updates', 'tech-diagnostiek'].includes(id);
    if (heeftOpen) lijst.push({ id: 'open', label: tr(lang, 'Відкрити розділ', 'Onderdeel openen') });
    if (id === 'post' || id === 'taken' || id === 'bord') {
      const tellers = e.config?.weergave === 'tellers';
      lijst.push({ id: 'weergave:lijst', label: tr(lang, 'Вигляд: список елементів', 'Weergave: lijst met items'), actief: !tellers });
      lijst.push({ id: 'weergave:tellers', label: tr(lang, 'Вигляд: лише лічильники', 'Weergave: alleen tellers'), actief: tellers });
    }
    if (id === 'notities') {
      const vast = e.config?.filter === 'vast';
      lijst.push({ id: 'filter:alle', label: tr(lang, 'Показувати: усі нотатки', 'Tonen: alle notities'), actief: !vast });
      lijst.push({ id: 'filter:vast', label: tr(lang, 'Показувати: лише закріплені', 'Tonen: alleen vastgezette'), actief: vast });
    }
    return lijst;
  }, [lang]);

  const voerExtraActieUit = useCallback((e: DesktopEntry, actieId: string) => {
    if (actieId === 'open') {
      const r = registerItemVoorEntry(e.itemId, e.config) ?? registerItem(e.itemId, persoonlijkRef.current);
      if (r?.doel) {
        if (r.doel.dienst === 'hub' && (r.doel.tab === 'calendar' || r.doel.tab === 'tasks' || r.doel.tab === 'notes' || r.doel.tab === 'recent' || r.doel.tab === 'photos')) {
          acties.hubTab(r.doel.tab);
        } else {
          acties.dienst(r.doel.dienst as Dienst, r.doel.tab);
        }
        return;
      }
      const id = e.kind === 'widget' ? e.itemId.slice(4) : '';
      if (id === 'post') acties.dienst('mail', 'inbox');
      else if (id === 'agenda') acties.hubTab('calendar');
      else if (id === 'taken') acties.hubTab('tasks');
      else if (id === 'notities') acties.hubTab('notes');
      else if (id === 'bord') acties.dienst('mcp', 'board');
      else if (id === 'bestanden' || id === 'opslag') acties.dienst('cloud', 'overview');
      else if (id === 'zoek-recent') acties.zoek();
      else if (id === 'ai') acties.dienst('ai', 'workspace');
      else if (id === 'github') acties.dienst('github', 'overview');
      else if (id === 'tech-server') acties.dienst('admin', 'overview');
      else if (id === 'tech-updates') acties.dienst('admin', 'updates');
      else if (id === 'tech-diagnostiek') acties.dienst('admin', 'diagnostics');
      return;
    }
    const a = klasseRef.current; const l = a && lagenRef.current[a]?.layout;
    if (!a || !l || !magBewerken) return;
    if (actieId === 'weergave:tellers' || actieId === 'weergave:lijst') {
      const cfg = { ...(e.config || {}) } as Record<string, unknown>;
      if (actieId === 'weergave:tellers') cfg.weergave = 'tellers'; else delete cfg.weergave;
      bewaar(a, K.vervang(l, e.instanceId, { config: Object.keys(cfg).length ? cfg : undefined }));
    } else if (actieId === 'filter:vast' || actieId === 'filter:alle') {
      const cfg = { ...(e.config || {}) } as Record<string, unknown>;
      if (actieId === 'filter:vast') cfg.filter = 'vast'; else delete cfg.filter;
      bewaar(a, K.vervang(l, e.instanceId, { config: Object.keys(cfg).length ? cfg : undefined }));
    }
  }, [acties, bewaar, magBewerken]);

  const reset = async () => {
    zetBevestig('');
    try {
      await draaiV3Terug({ v3Wissen: true }); wisCacheV3(ownerUserId, profiel);
      const a = await laadV3(undefined, true, ownerUserId, profiel);
      if (a.aan) { conflict.current = null; lagenRef.current = a.layouts; zetLagen(a.layouts); zetAchtergrond(a.achtergrond); zetEigenUsr(a.persoonlijk); zetStatus('idle'); }
      zetMelding(tr(lang, 'Стіл скинуто до перенесеної розкладки v2.', 'Het werkblad is teruggezet naar de overgezette v2-indeling.'));
    } catch (e) { zetMelding(tr(lang, `Не вдалося скинути (${String((e as Error)?.message || e)}).`, `Terugzetten mislukt (${String((e as Error)?.message || e)}).`)); }
  };
  const naarV2 = async () => {
    zetBevestig('');
    try {
      const r = await draaiV3Terug({ v3Wissen: false });
      zetMelding(r.hersteld
        ? tr(lang, `Розкладку v2 відновлено (версія ${r.v2Versie}). Щоб бачити старий стіл, вимкніть прапорець «werkblad-v3». Дані v3 збережено.`, `De v2-indeling is hersteld (versie ${r.v2Versie}). Zet de vlag «werkblad-v3» uit om het oude werkblad te zien. De v3-gegevens blijven bewaard.`)
        : tr(lang, 'Резервної копії v2 немає — нічого відновлювати.', 'Er is geen v2-back-up — niets te herstellen.'));
    } catch (e) { zetMelding(weigeringZinUitFout(lang, e) ?? tr(lang, `Не вдалося (${String((e as Error)?.message || e)}).`, `Mislukt (${String((e as Error)?.message || e)}).`)); }
  };
  const kiesAchtergrond = (nieuw: string) => { const a = klasseRef.current; const l = a && lagenRef.current[a]?.layout; if (a && l) bewaar(a, l, { achtergrond: nieuw }); zetAchtergrond(nieuw); };
  const openInPaginabouwer = async () => {
    if (!magBewerken || pbBezig) return;
    zetPbBezig(true);
    try {
      const layouts: Partial<Record<ApparaatKlasse, CanvasLayout>> = {};
      for (const [k, v] of Object.entries(lagenRef.current) as Array<[ApparaatKlasse, LaagStand | undefined]>) {
        if (v?.layout) layouts[k] = v.layout;
      }
      const res = await api.post('/api/owner/paginabouwer/nieuw', hubAuthBody({
        soort: 'portaal',
        titel: naam || tr(lang, 'Мій портал', 'Mijn portaal'),
        portaalWerkruimteId: ruimte,
        werkbladLayouts: layouts,
        hergebruikBestaand: true,
        taal: lang,
      }));
      const nieuwId = String((res.data as { ruimte?: { id?: unknown } })?.ruimte?.id || '');
      if (nieuwId && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('mr-pb-open-ruimte', nieuwId);
      }
      onHubTab('paginabouwer');
    } catch (e) {
      zetMelding(weigeringZinUitFout(lang, e) ?? tr(lang, 'Не вдалося відкрити Paginabouwer.', 'Paginabouwer openen is mislukt.'));
    } finally {
      zetPbBezig(false);
    }
  };
  const standaardPlaatsen = () => {
    const a = klasseRef.current; if (!a || !magBewerken) return;
    const { v3 } = migreerV2NaarV3(standaardWerkblad({ ruimte }), { ruimte, eigenaar: rechten.eigenaar, ...REGISTER_V3_HAKEN });
    const l = v3.layouts[a];
    if (l) bewaar(a, l);
  };
  const topAantal = laag ? laag.layout.items.filter((x) => !x.parent).length : 0;

  const stijl = achtergrond === 'eigen' && achtergrondEigen ? ({ '--wb-eigen': `url("${achtergrondEigen}")` } as CSSProperties) : undefined;
  const leegOpCanvas = Boolean(klasse && laag && !bewerken && !laag.layout.items.some((e) => !e.parent));
  return (
    <section className={`werkblad wb3 wb-achtergrond-${achtergrond}${bewerken ? ' is-instellen' : ''}${isMaquette ? ' is-maquette' : ''}`} style={stijl} data-mq-dienst={isMaquette ? 'hub' : undefined} data-werkblad='klaar' data-werkblad-versie='3'
      data-wb-ruimte={ruimte} data-wb-aantal={topAantal} data-wb3-klasse={klasse || ''} data-wb3-status={status} data-wb3-leeg={leegOpCanvas ? '1' : '0'} data-wb3-proportioneel={proportioneel ? '1' : '0'} aria-labelledby='werkblad-kop'>
      <div className='wb-balk'>
        <span id='werkblad-kop' className='sr-only'>{tr(lang, 'Робочий стіл', 'Werkblad')}</span>
        {ruimte === 'technisch' ? <span className='pil pil-info wb-ruimte-pil'><LayoutGrid aria-hidden='true' />{tr(lang, 'Технічний простір: окрема розкладка', 'Technische ruimte: eigen indeling')}</span>
          : leegOpCanvas ? <span className='wb3-leeg-kop-label'>{tr(lang, 'Вільна композиція', 'Vrije compositie')}</span> : null}
        {!liveGeladen ? <span className='pil pil-stil wb3-sync-laden' role='status' aria-live='polite'>{tr(lang, 'Завантаження...', 'Laden...')}</span> : null}
        <div className='wb-balk-acties'>
          {magBewerken && paginabouwerAan ? (
            <button type='button' className='knop-secundair is-klein' data-wb3='paginabouwer' disabled={pbBezig}
              data-tooltip={tr(lang, 'Відкрити поточну розкладку порталу у візуальному конструкторі Paginabouwer', 'De huidige portaalindeling openen in Paginabouwer')}
              onClick={() => void openInPaginabouwer()}><Layers aria-hidden='true' /><span>{tr(lang, 'Редагувати у Paginabouwer', 'Bewerken in Paginabouwer')}</span></button>
          ) : null}
          {magBewerken ? (bewerken ? (
            <>
              <button type='button' className='knop-secundair is-klein' data-wb3='bibliotheek' aria-expanded={bib}
                data-tooltip={tr(lang, 'Відкрити бібліотеку віджетів, тек і ярликів', 'Bibliotheek van widgets, mappen en snelkoppelingen openen')}
                onClick={() => zetBib((b) => !b)}><Library aria-hidden='true' />{tr(lang, 'Бібліотека', 'Bibliotheek')}</button>
              <button type='button' className={`knop-stil is-klein${proportioneel ? ' is-actief' : ''}`} data-wb3='proportioneel' aria-pressed={proportioneel}
                data-tooltip={tr(lang, 'Кути змінюють розмір пропорційно без обрізання вмісту, а бокові сторони розтягують або звужують лише ширину чи висоту', 'Hoeken schalen proportioneel zonder inhoud af te snijden; zijden rekken of versmallen alleen de breedte of hoogte')}
                onClick={() => zetProportioneel((v) => !v)}><LayoutGrid aria-hidden='true' /><span>{tr(lang, 'Кути пропорційно', 'Hoeken proportioneel')}</span></button>
              <button type='button' className='knop-stil is-klein' data-wb3='instellingen' aria-expanded={instellingen}
                data-tooltip={tr(lang, 'Фон робочого столу та відновлення розкладки', 'Achtergrond van het werkblad en herstel van de indeling')}
                onClick={() => zetInstellingen((b) => !b)}><Settings2 aria-hidden='true' /><span>{tr(lang, 'Параметри', 'Instellingen')}</span></button>
              <button type='button' className='knop-primair is-klein' data-wb3='klaar'
                data-tooltip={tr(lang, 'Завершити налаштування столу та зняти рамку виділення', 'Bewerken van het werkblad afronden en selectiekader wissen')}
                onClick={() => { zetBewerken(false); zetBib(false); zetInstellingen(false); }}><Check aria-hidden='true' />{tr(lang, 'Готово', 'Klaar')}</button>
            </>
          ) : /* WB-HOEK-001: замість широкої кнопки з підписом — маленька піктограма в куті; назва й наслідок — у підказці та для читачів екрана.
             Klein icoon in de hoek i.p.v. een brede knop met tekst; naam en gevolg staan in de tooltip en voor schermlezers. */
            <button type='button' className='knop-stil is-klein wb3-instellen-icoon' data-wb3='instellen' onClick={() => zetBewerken(true)}
              aria-label={tr(lang, 'Налаштувати робочий стіл', 'Werkblad instellen')}
              data-tooltip={tr(lang, 'Налаштувати робочий стіл: переставляти й змінювати розмір блоків, додавати нові з бібліотеки, змінити фон.', 'Werkblad instellen: blokken verplaatsen en van formaat veranderen, nieuwe toevoegen uit de bibliotheek, de achtergrond wijzigen.')}><Settings2 aria-hidden='true' /></button>) : null}
        </div>
      </div>
      {bewerken ? <p className='wb-uitleg'>{tr(lang, 'Перетягуйте бокси куди завгодно: тягніть за КУТИ для пропорційного зменшення або збільшення бокса, а за БОКОВІ СТОРОНИ (вліво/вправо/вгору/вниз) — щоб розширити або звузити лише ширину чи висоту. Права кнопка миші або довге натискання й утримання на сенсорі відкриває меню управління боксом (додаткові опції бокса, сховати/згорнути, прибрати зі столу тощо).', 'Sleep blokken waar u wilt: trek aan de HOEKEN voor proportioneel verkleinen of vergroten, en aan de ZIJDEN (links/rechts/boven/onder) om alleen de breedte of hoogte uit te rekken of te versmallen. Rechtermuisknop of lang indrukken op het aanraakscherm opent het beheermenu van het blok (extra opties, inklappen/verbergen, van het werkblad halen enz.).')}{blk.aan ? ` ${tr(lang, 'Блоки: клік по значку в «Швидкому доступі» чи теці — властивості; Shift+клік — вибрати кілька; утримайте й перетягніть значок в інший блок, на стіл або в меню; M — «Перемістити в…».', 'Blokken: klik op een icoon in «Snelle toegang» of een map — eigenschappen; Shift+klik — meerdere kiezen; houd vast en sleep een icoon naar een ander blok, het werkblad of het menu; M — «Verplaatsen naar…».')}` : ''}</p> : null}
      {bewerken && instellingen ? (
        <div className='wb3-instellingen' data-wb3-paneel='instellingen'>
          <label className='wb3-veld'><Image aria-hidden='true' />{tr(lang, 'Фон', 'Achtergrond')}
            <select data-hulp='werkblad.achtergrond' value={achtergrond} onChange={(e) => kiesAchtergrond(e.target.value)} data-wb3='achtergrond'>
              {ACHTERGRONDEN.filter((a) => a !== 'eigen' || achtergrondEigen || achtergrond === 'eigen').map((a) => <option key={a} value={a}>{a === 'geen' ? tr(lang, 'Без фону', 'Geen') : a === 'nacht' ? tr(lang, 'Ніч', 'Nacht') : a === 'zee' ? tr(lang, 'Море', 'Zee') : a === 'woud' ? tr(lang, 'Ліс', 'Woud') : a === 'avond' ? tr(lang, 'Вечір', 'Avond') : tr(lang, 'Власне', 'Eigen')}</option>)}
            </select>
          </label>
          {/* «?» naast het veld, niet in het label: een klik op de knop mag de select niet openen. */}
          <HulpVraag k='werkblad.achtergrond' lang={lang} />
          <button type='button' className='knop-stil is-klein' data-wb3='reset' onClick={() => zetBevestig('reset')}><RotateCcw aria-hidden='true' />{tr(lang, 'Скинути стіл', 'Werkblad terugzetten')}</button>
          {blk.aan ? <button type='button' className='knop-stil is-klein' data-wb3='blokken-herstellen' data-tooltip={tr(lang, 'Повертає блоки зі збереженої копії — наприклад, після встановлення старішої версії сайту.', 'Zet de blokken terug uit de bewaarde kopie — bijvoorbeeld na het installeren van een oudere versie van de site.')} onClick={() => void blk.herstel('na')}><RotateCcw aria-hidden='true' />{tr(lang, 'Відновити блоки', 'Blokken herstellen')}</button> : null}
          {rechten.eigenaar ? <button type='button' className='knop-stil is-klein' data-wb3='naar-v2' onClick={() => zetBevestig('v2')}><Undo2 aria-hidden='true' />{tr(lang, 'Повернути розкладку v2', 'v2-indeling herstellen')}</button> : null}
          {bevestig ? (
            <div className='melding melding-warn wb3-bevestig' role='alertdialog' aria-label={tr(lang, 'Підтвердження', 'Bevestiging')} data-wb3-bevestig={bevestig}>
              <p>{bevestig === 'reset'
                ? tr(lang, 'Усі три розкладки (ПК, планшет, телефон) буде видалено й заново перенесено з вашого столу v2. Продовжити?', 'Alle drie de indelingen (computer, tablet, telefoon) worden gewist en opnieuw overgezet vanuit uw v2-werkblad. Doorgaan?')
                : tr(lang, 'Збережену копію розкладки v2 буде записано назад у v2. Дані v3 лишаються. Продовжити?', 'De bewaarde kopie van de v2-indeling wordt teruggezet in v2. De v3-gegevens blijven. Doorgaan?')}</p>
              <div className='knoppen'>
                <button type='button' className='knop-primair is-klein' data-wb3='bevestig-ja' onClick={() => void (bevestig === 'reset' ? reset() : naarV2())}><Check aria-hidden='true' />{tr(lang, 'Так', 'Ja')}</button>
                <button type='button' className='knop-stil is-klein' data-wb3='bevestig-nee' onClick={() => zetBevestig('')}><X aria-hidden='true' />{tr(lang, 'Скасувати', 'Annuleren')}</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {bewerken && bib ? (
        <div className='wb3-bibliotheek' data-wb3-paneel='bibliotheek'>
          <Bibliotheek lang={lang} ctx={rctx} persoonlijk={persoonlijk} opWerkblad={new Set((klasse && lagen[klasse]?.layout.items || []).map((e) => e.itemId))}
            onPersoonlijk={(lijst) => {
              const nieuw: PersoonlijkInvoer[] = lijst.filter((r) => r.basis).map((r) => ({ id: r.id, basis: String(r.basis), titel: r.titel.uk, icoon: r.icoon }));
              zetEigenUsr(nieuw);
              if (magBewerken && snelkoppelingenSynchroon) {
                void eigenSnelkoppelingen(nieuw).then((opgeslagen) => zetEigenUsr(opgeslagen)).catch(() => undefined);
              }
            }}
            onSluiten={() => zetBib(false)} />
        </div>
      ) : null}
      <p className='sr-only' aria-live='polite' data-wb3-melding=''>{melding}</p>
      {melding ? <p className='wb3-melding melding melding-info' data-wb3-zichtbaar-melding=''>{melding}<button type='button' className='wb-tip-sluit' aria-label={tr(lang, 'Закрити', 'Sluiten')} onClick={() => zetMelding('')}><X aria-hidden='true' /></button></p> : null}
      <div className='wb3-houder' ref={houder} data-wb3-houder='' onDragOver={(e) => { if (bewerken && [...e.dataTransfer.types].includes(BIBLIOTHEEK_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }} onDrop={opDrop}>
        {leegOpCanvas ? (
          <div className='wb3-leeg-kaart wb3-leeg-eiland wb-leeg-stol' data-wb-leeg='1' data-wb3-leeg-kaart='1'>
            <div className='wb3-leeg-hoofd'>
              <div className='wb3-leeg-koprij'>
                <span className='wb3-leeg-icoon' aria-hidden='true'><LayoutGrid /></span>
                <strong>{tr(lang, 'Віджети на столі', 'Widgets op het werkblad')}</strong>
                <span className='wb3-leeg-streep' aria-hidden='true' />
              </div>
              <p>{tr(lang, 'Швидкий доступ до найважливішого: пошта, календар, файли, ярлики.', 'Snelle toegang tot wat telt: e-mail, agenda, bestanden en snelkoppelingen.')}</p>
              <div className='wb3-leeg-actierij'>
                {magBewerken ? (
                  <>
                    <button type='button' className='knop-primair is-klein wb3-leeg-knop is-bloemblad-knop' data-wb3='leeg-toevoegen' onClick={() => { zetBewerken(true); zetBib(true); }}>
                      <Plus aria-hidden='true' />
                      <span>{tr(lang, 'Додати віджет', 'Widget toevoegen')}</span>
                    </button>
                    <button type='button' className='knop-secundair is-klein wb3-leeg-knop' data-wb3='leeg-standaard' onClick={standaardPlaatsen}>
                      <RotateCcw aria-hidden='true' />
                      <span>{tr(lang, 'Стандартна розкладка', 'Standaardindeling')}</span>
                    </button>
                  </>
                ) : null}
                <div className='wb3-snel-kapsel' role='toolbar' aria-label={tr(lang, 'Швидкі дії простору', 'Snelle acties van de ruimte')}>
                  {magBewerken ? (
                    <button type='button' onClick={() => { zetBewerken(true); zetBib(true); }} aria-label={tr(lang, 'Відкрити бібліотеку віджетів', 'Widgetbibliotheek openen')} data-tooltip={tr(lang, 'Бібліотека віджетів', 'Widgetbibliotheek')}>
                      <Plus aria-hidden='true' />
                    </button>
                  ) : null}
                  <button type='button' onClick={() => acties.dienst('mail')} aria-label={tr(lang, 'Відкрити пошту', 'E-mail openen')} data-tooltip={tr(lang, 'Пошта', 'E-mail')}>
                    <Mail aria-hidden='true' />
                  </button>
                  <button type='button' onClick={() => acties.hubTab('calendar')} aria-label={tr(lang, 'Відкрити календар', 'Agenda openen')} data-tooltip={tr(lang, 'Календар', 'Agenda')}>
                    <CalendarDays aria-hidden='true' />
                  </button>
                  <button type='button' onClick={() => acties.dienst('cloud')} aria-label={tr(lang, 'Відкрити хмарне сховище', 'Cloudopslag openen')} data-tooltip={tr(lang, 'Хмара', 'Cloud')}>
                    <HardDrive aria-hidden='true' />
                  </button>
                </div>
              </div>
            </div>

            <div className='wb3-leeg-modules-vlak'>
              <svg className='wb3-vloei-golf' viewBox='0 0 360 150' preserveAspectRatio='none' aria-hidden='true'>
                <path d='M 16 62 C 88 22, 148 110, 218 52 C 266 12, 316 44, 344 76 C 324 126, 250 144, 178 128 C 110 112, 52 132, 16 62 Z' />
              </svg>
              <div className='wb3-leeg-modules' aria-label={tr(lang, 'Доступні модулі робочого столу', 'Beschikbare werkbladmodules')}>
                <button type='button' className='wb3-mini-module is-mod-1' disabled={!magBewerken} onClick={() => { zetBewerken(true); zetBib(true); }}>
                  <span className='wb3-mini-icoon' aria-hidden='true'><Mail /></span>
                  <span className='wb3-mini-tekst'>
                    <b>{tr(lang, 'Пошта', 'E-mail')}</b>
                    <small>{tr(lang, 'Листи', 'Berichten')}</small>
                  </span>
                </button>
                <button type='button' className='wb3-mini-module is-mod-2' disabled={!magBewerken} onClick={() => { zetBewerken(true); zetBib(true); }}>
                  <span className='wb3-mini-icoon' aria-hidden='true'><CalendarDays /></span>
                  <span className='wb3-mini-tekst'>
                    <b>{tr(lang, 'Календар', 'Agenda')}</b>
                    <small>{tr(lang, 'Події', 'Afspraken')}</small>
                  </span>
                </button>
                <button type='button' className='wb3-mini-module is-mod-3' disabled={!magBewerken} onClick={() => { zetBewerken(true); zetBib(true); }}>
                  <span className='wb3-mini-icoon' aria-hidden='true'><HardDrive /></span>
                  <span className='wb3-mini-tekst'>
                    <b>{tr(lang, 'Диск', 'Drive')}</b>
                    <small>{tr(lang, 'Файли та сховище', 'Bestanden en opslag')}</small>
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : klasse && laag ? (
          <Canvas key={klasse} layout={laag.layout} editMode={bewerken && magBewerken} limieten={limietenV3} standaardAfm={stdAfm} beleid={proportioneel ? { proportioneel: true } : undefined} lang={lang} status={status}
            onCommit={opCommit} onRetry={opnieuw} onReload={() => void herladen()} onRequestAdd={() => zetBib(true)}
            onRequestEdit={magBewerken ? () => zetBewerken(true) : undefined}
            extraActies={extraActiesVoor} onExtraActie={voerExtraActieUit}
            onRename={magBewerken ? vraagMapHernoem : undefined} titel={titel} render={render}
            interactief={blk.aan ? heeftBlok : undefined} />
        ) : <Skelet rijen={4} />}
      </div>
      {blk.paneel}
      {blk.kiezerVenster}
    </section>
  );
}

