// Werkblad v3 — vrij canvas (Etappe C). Gecontroleerde component: de ouder geeft `layout`, krijgt bij elke afgeronde wijziging
// precies één `onCommit(layout)` (pointerup, menu-actie, of na 600 ms toetsenbordrust) en toont de opslagstatus via `status`.
//
// z-index-schaal (alles BINNEN .wbc, dat `isolation:isolate` heeft — het canvas is als geheel één laag van de pagina, dus
// CanonicalChrome, dialogen en systeempanelen liggen er altijd boven):
//   1 … n      items (DesktopEntry.z, genormaliseerd)
//   8000       geest (doelplek tijdens slepen)
//   8100       het gesleepte/geselecteerde item tijdens het gebaar
//   9000       contextmenu
//   9100       statusbalk (opslaan / fout / 409)
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { WERKBLAD_V3_LIMIETEN, type ApparaatKlasse, type CanvasLayout, type DesktopEntry } from '../../../shared/werkblad-v3-types';
import * as K from './kern';
import { useContainerBreedte, usePointerGestures, type Actief } from './hooks';
import './canvas.css';

export type CanvasStatus = 'idle' | 'saving' | 'error' | 'conflict';
export type ExtraMenuActie = { id: string; label: string; actief?: boolean };
export type CanvasProps = {
  layout: CanvasLayout;
  render: (entry: DesktopEntry, ctx: { bewerken: boolean; schaal: number; rect?: K.Rect }) => ReactNode;
  limieten?: K.LimietenFn;
  standaardAfm?: (itemId: string) => { w: number; h: number } | undefined;
  onCommit: (layout: CanvasLayout) => void;
  editMode: boolean;
  /** «Додати»: zonder plek (menu) of met de logische plek waar de gebruiker iets wil toevoegen. */
  onRequestAdd?: (plek?: { x: number; y: number }) => void;
  /** Bewerkmodus inschakelen vanuit het rechtermuisknopmenu buiten de bewerkmodus. */
  onRequestEdit?: () => void;
  /** Extra opties specifiek voor dit blok (bijv. «Відкрити розділ», «Тільки лічильники / Список», «Усі / Закріплені»). */
  extraActies?: (entry: DesktopEntry) => ExtraMenuActie[];
  onExtraActie?: (entry: DesktopEntry, actieId: string) => void;
  status?: CanvasStatus;
  onRetry?: () => void;
  onReload?: () => void;
  lang?: K.Taal;
  /** Overschrijft het beleid uit layout.mode (bijv. de schakelaar «Прив'язка до сітки»). */
  beleid?: Partial<K.Beleid>;
  /** Toegankelijke naam per item (anders itemId). */
  titel?: (entry: DesktopEntry) => string;
  /** Echte containerbreedte + klasse (ResizeObserver), voor de keuze van de indeling per apparaat. */
  onApparaat?: (klasse: ApparaatKlasse, breedte: number) => void;
  className?: string;
  /** Werkblad-blokken: inhoud van dit object blijft bedienbaar in de bewerkmodus (geen inert). */
  interactief?: (entry: DesktopEntry) => boolean;
  /** Map of blok op het werkblad hernoemen vanuit het contextmenu of met F2. */
  onRename?: (instanceId: string) => void;
};

type Menu = { id: string; x: number; y: number };
const TOETS_RUST_MS = 600;

export function Canvas(p: CanvasProps) {
  const lang = p.lang || 'uk', T = K.TEKST[lang];
  const wortel = useRef<HTMLDivElement>(null);
  const breedte = useContainerBreedte(wortel);
  const [werk, zetWerk] = useState(p.layout);
  const werkRef = useRef(werk); werkRef.current = werk;
  const [, tik] = useState(0);
  const [gekozen, zetGekozen] = useState<string | null>(null);
  const [menu, zetMenu] = useState<Menu | null>(null);
  const [plaats, zetPlaats] = useState<string | null>(null);
  const [melding, zetMelding] = useState('');
  const hist = useRef(K.legeGeschiedenis());
  const toetsTimer = useRef<number | undefined>(undefined);
  const toetsBasis = useRef<CanvasLayout | null>(null);

  // Nieuwe layout van de ouder (server, andere tab, ongedaan) → overnemen, behalve midden in een gebaar.
  const gebaarRef = useRef<{ actief: React.RefObject<Actief | null> } | null>(null);
  useEffect(() => { if (!gebaarRef.current?.actief.current && !toetsBasis.current) zetWerk(p.layout); }, [p.layout]);

  const schaal = breedte ? K.schaalVoor(breedte, werk) : 1;
  const schaalRef = useRef(schaal); schaalRef.current = schaal;
  const beleid = useMemo(() => K.beleidVoor(werk, p.beleid), [werk, p.beleid]);
  const beleidRef = useRef(beleid); beleidRef.current = beleid;
  const naam = useCallback((id: string) => { const e = K.zoek(werkRef.current, id); return e ? (p.titel?.(e) || e.titleOverride || e.itemId) : id; }, [p.titel]);

  useEffect(() => { if (breedte) p.onApparaat?.(K.apparaatVoorBreedte(breedte), breedte); }, [breedte]); // eslint-disable-line react-hooks/exhaustive-deps

  const zeg = (t: string) => zetMelding((o) => (o === t ? `${t}\u00a0` : t));
  const commit = useCallback((oud: CanvasLayout, nieuw: CanvasLayout) => {
    hist.current = K.vastleggen(hist.current, oud); zetWerk(nieuw); werkRef.current = nieuw; p.onCommit(nieuw);
  }, [p.onCommit]); // eslint-disable-line react-hooks/exhaustive-deps

  const naarLogisch = useCallback((cx: number, cy: number) => {
    const r = wortel.current!.getBoundingClientRect(), s = schaalRef.current;
    return { x: (cx - r.left) / s, y: (cy - r.top) / s };
  }, []);

  const gebaar = usePointerGestures(wortel, {
    bewerken: p.editMode,
    layout: () => werkRef.current,
    beleid: () => beleidRef.current,
    limieten: p.limieten,
    naarLogisch,
    opStart: (a) => { zetMenu(null); zetGekozen(a.g.id); zeg(T.opgepakt(naam(a.g.id))); tik((n) => n + 1); },
    opBeweeg: () => tik((n) => n + 1),
    opEinde: (a, uitkomst) => {
      if (uitkomst === 'geannuleerd') { zeg(T.geannuleerd(naam(a.g.id))); tik((n) => n + 1); return; }
      const e = K.eindGebaar(a.g, a.start, beleidRef.current);
      if (e.gewijzigd) { commit(a.start, e.layout); const r = K.zoek(e.layout, a.g.id)!; zeg(a.g.soort === 'formaat' ? T.formaat(naam(a.g.id), r) : T.verplaatst(naam(a.g.id), r)); }
      else if (!a.g.doel) zeg(T.geblokkeerd(naam(a.g.id)));
      tik((n) => n + 1);
    },
    opMenu: (id, cx, cy) => { const r = wortel.current!.getBoundingClientRect(); zetGekozen(id); zetMenu({ id, x: cx - r.left, y: cy - r.top }); },
  });
  gebaarRef.current = gebaar;
  const a = gebaar.actief.current;

  // Toetsenbord: lokale stappen direct, één commit na rust (of bij blur/unmount).
  const spoelToetsen = useCallback(() => {
    clearTimeout(toetsTimer.current); const basis = toetsBasis.current; toetsBasis.current = null;
    if (basis && basis !== werkRef.current) commit(basis, werkRef.current);
  }, [commit]);
  useEffect(() => () => spoelToetsen(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const voerUit = (nieuw: CanvasLayout, tekst?: string) => { spoelToetsen(); if (nieuw !== werkRef.current) commit(werkRef.current, nieuw); if (tekst) zeg(tekst); };
  const ongedaanMaken = () => { spoelToetsen(); const u = K.ongedaan(hist.current, werkRef.current); if (!u) return; hist.current = u.h; zetWerk(u.layout); werkRef.current = u.layout; p.onCommit(u.layout); zeg(T.ongedaan); };
  const opnieuwDoen = () => { spoelToetsen(); const u = K.opnieuw(hist.current, werkRef.current); if (!u) return; hist.current = u.h; zetWerk(u.layout); werkRef.current = u.layout; p.onCommit(u.layout); zeg(T.opnieuw); };

  const opToets = (e: React.KeyboardEvent, id: string) => {
    if (!p.editMode || a) return;
    if (e.key === 'F2' && p.onRename) {
      const obj = K.zoek(werkRef.current, id);
      if (obj && !obj.locked && obj.kind === 'folder') { e.preventDefault(); p.onRename(id); return; }
    }
    if (e.key === 'Enter' || e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault(); const el = e.currentTarget as HTMLElement, r = wortel.current!.getBoundingClientRect(), b = el.getBoundingClientRect();
      zetMenu({ id, x: b.left - r.left + 8, y: b.top - r.top + 8 }); return;
    }
    if (e.key === 'Delete') { e.preventDefault(); const t = naam(id); voerUit(K.verwijder(werkRef.current, id), T.verwijderd(t)); zetGekozen(null); wortel.current?.focus({ preventScroll: true }); return; }
    if (e.key === 'PageUp') { e.preventDefault(); voerUit(K.stapNaarVoren(werkRef.current, id), T.voorgrond(naam(id))); return; }
    const res = K.toetsStap(werkRef.current, id, { key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey }, beleidRef.current, p.limieten);
    if (!res) return;
    e.preventDefault();
    if (!res.gewijzigd) { zeg(T.geblokkeerd(naam(id))); return; }
    if (!toetsBasis.current) toetsBasis.current = werkRef.current;
    zetWerk(res.layout); werkRef.current = res.layout;
    const r = K.zoek(res.layout, id)!; zeg(e.shiftKey ? T.formaat(naam(id), r) : T.verplaatst(naam(id), r));
    clearTimeout(toetsTimer.current); toetsTimer.current = window.setTimeout(spoelToetsen, TOETS_RUST_MS);
  };
  const opWortelToets = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { if (plaats) { zeg(T.geannuleerd(naam(plaats))); zetPlaats(null); } if (menu) sluitMenu(); return; }
    if (!p.editMode) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); ongedaanMaken(); }
    else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); opnieuwDoen(); }
  };
  const sluitMenu = () => { const id = menu?.id; zetMenu(null); if (id) requestAnimationFrame(() => wortel.current?.querySelector<HTMLElement>(`[data-wbc-id="${CSS.escape(id)}"]`)?.focus()); };

  const opVlakKlik = (e: React.MouseEvent) => {
    if (!plaats) return;
    const q = naarLogisch(e.clientX, e.clientY), id = plaats; zetPlaats(null);
    const r = K.plaatsOp(werkRef.current, id, Math.round(q.x), Math.round(q.y), beleidRef.current);
    if (r.gewijzigd) voerUit(r.layout, T.verplaatst(naam(id), K.zoek(r.layout, id)!)); else zeg(T.geblokkeerd(naam(id)));
  };

  // Menu: focus op het eerste item, pijltjes binnen het menu.
  const menuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (menu) menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus(); }, [menu]);
  const menuToets = (e: React.KeyboardEvent) => {
    const knoppen = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') || [])]; const i = knoppen.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); knoppen[(i + 1) % knoppen.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); knoppen[(i - 1 + knoppen.length) % knoppen.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); knoppen[0]?.focus(); } else if (e.key === 'End') { e.preventDefault(); knoppen[knoppen.length - 1]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); sluitMenu(); }
  };
  const menuActie = (soort: string) => {
    const id = menu!.id, t = naam(id), l = werkRef.current; zetMenu(null);
    const focus = () => requestAnimationFrame(() => wortel.current?.querySelector<HTMLElement>(`[data-wbc-id="${CSS.escape(id)}"]`)?.focus());
    if (soort.startsWith('extra:')) {
      const e = K.zoek(l, id);
      if (e) p.onExtraActie?.(e, soort.slice(6));
      focus(); return;
    }
    switch (soort) {
      case 'bewerkenAan': p.onRequestEdit?.(); focus(); break;
      case 'toevoegen': { p.onRequestEdit?.(); const e = K.zoek(l, id); p.onRequestAdd?.(e ? { x: e.x, y: e.y + e.h + 8 } : undefined); break; }
      case 'hernoem': p.onRename?.(id); break;
      case 'inklappen': {
        const e = K.zoek(l, id); if (!e || e.locked) break;
        const gr = K.grenzenVan(p.limieten, e.itemId, l.canvasWidth);
        const ingeklapt = Boolean(e.config?.ingeklapt);
        if (!ingeklapt) {
          const doelH = Math.max(gr.minH, Math.min(e.h, 64));
          const cfg = { ...(e.config || {}), ingeklapt: true, vorigeH: e.h };
          voerUit(K.vervang(l, id, { h: doelH, config: cfg }), T.ingeklapt(t));
        } else {
          const std = p.standaardAfm?.(e.itemId);
          const herstelH = K.klem(typeof e.config?.vorigeH === 'number' ? Number(e.config.vorigeH) : (std?.h ?? e.h), gr.minH, gr.maxH);
          const { ingeklapt: _i, vorigeH: _v, ...rest } = (e.config || {}) as Record<string, unknown>;
          void _i; void _v;
          const d: K.Rect = { x: e.x, y: e.y, w: e.w, h: herstelH };
          let nieuw = K.vervang(l, id, { h: herstelH, config: Object.keys(rest).length ? rest : undefined });
          if (!beleidRef.current.overlap && K.botsingen(nieuw, id, d).length) nieuw = K.schuifLagereBurenOmlaag(nieuw, id, d);
          voerUit({ ...nieuw, canvasHeight: K.benodigdeHoogte(nieuw) }, T.uitgeklapt(t));
        }
        focus(); break;
      }
      case 'plaats': p.onRequestEdit?.(); zetPlaats(id); zeg(T.plaatsKies(t)); wortel.current?.focus({ preventScroll: true }); break;
      case 'formaat': p.onRequestEdit?.(); zeg(T.hulp); focus(); break;
      case 'kleiner': { const res = K.stapProportioneel(l, id, 0.85, beleidRef.current, p.limieten); if (res.gewijzigd) voerUit(res.layout, T.formaat(t, K.zoek(res.layout, id)!)); else zeg(T.geblokkeerd(t)); focus(); break; }
      case 'groter': { const res = K.stapProportioneel(l, id, 1.18, beleidRef.current, p.limieten); if (res.gewijzigd) voerUit(res.layout, T.formaat(t, K.zoek(res.layout, id)!)); else zeg(T.geblokkeerd(t)); focus(); break; }
      case 'smaller': { const res = K.stapZijde(l, id, -48, 0, beleidRef.current, p.limieten); if (res.gewijzigd) voerUit(res.layout, T.formaat(t, K.zoek(res.layout, id)!)); else zeg(T.geblokkeerd(t)); focus(); break; }
      case 'breder': { const res = K.stapZijde(l, id, 48, 0, beleidRef.current, p.limieten); if (res.gewijzigd) voerUit(res.layout, T.formaat(t, K.zoek(res.layout, id)!)); else zeg(T.geblokkeerd(t)); focus(); break; }
      case 'korter': { const res = K.stapZijde(l, id, 0, -48, beleidRef.current, p.limieten); if (res.gewijzigd) voerUit(res.layout, T.formaat(t, K.zoek(res.layout, id)!)); else zeg(T.geblokkeerd(t)); focus(); break; }
      case 'langer': { const res = K.stapZijde(l, id, 0, 48, beleidRef.current, p.limieten); if (res.gewijzigd) voerUit(res.layout, T.formaat(t, K.zoek(res.layout, id)!)); else zeg(T.geblokkeerd(t)); focus(); break; }
      case 'standaardMaat': {
        const e = K.zoek(l, id); const std = e && p.standaardAfm?.(e.itemId);
        if (e && std) {
          const w = Math.min(std.w, l.canvasWidth - e.x), h = std.h;
          const d: K.Rect = { x: e.x, y: e.y, w, h };
          const { ingeklapt: _i, vorigeH: _v, ...rest } = (e.config || {}) as Record<string, unknown>;
          void _i; void _v;
          let nieuw = K.vervang(l, id, { ...d, config: Object.keys(rest).length ? rest : undefined });
          if (!beleidRef.current.overlap && K.botsingen(nieuw, id, d).length) nieuw = K.schuifLagereBurenOmlaag(nieuw, id, d);
          voerUit({ ...nieuw, canvasHeight: K.benodigdeHoogte(nieuw) }, T.formaat(t, K.zoek(nieuw, id)!));
        }
        focus(); break;
      }
      case 'voren': voerUit(K.stapNaarVoren(l, id), T.voorgrond(t)); focus(); break;
      case 'voorgrond': voerUit(K.naarVoorgrond(l, id), T.voorgrond(t)); focus(); break;
      case 'achtergrond': voerUit(K.naarAchtergrond(l, id), T.achteruit(t)); focus(); break;
      case 'vast': { const n = K.wisselVergrendeling(l, id); voerUit(n, K.zoek(n, id)?.locked ? T.vergrendeld(t) : T.ontgrendeld(t)); focus(); break; }
      case 'verwijder': voerUit(K.verwijder(l, id), T.verwijderd(t)); zetGekozen(null); wortel.current?.focus({ preventScroll: true }); break;
    }
  };

  // ── Hoogte van het veld (VELD-001): ручка знизу + «Прибрати порожнє» ──
  // Buiten de instelmodus: alleen wat de blokken innemen (geen lege staart). In de instelmodus: de gekozen hoogte (canvasHeight),
  // nooit lager dan de blokken. Tijdens het slepen van de ручка leeft de hoogte in `veldLive` (logisch px); bij loslaten één commit.
  const [veldLive, zetVeldLive] = useState<number | null>(null);
  const veldSleep = useRef<{ pointerId: number; y0: number; h0: number } | null>(null);
  const veldOpDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!p.editMode || e.button > 0) return;
    e.preventDefault(); e.stopPropagation(); spoelToetsen();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* al los */ }
    veldSleep.current = { pointerId: e.pointerId, y0: e.clientY, h0: K.benodigdeHoogte(werkRef.current) };
    zetVeldLive(veldSleep.current.h0);
  };
  const veldOpMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = veldSleep.current; if (!s || s.pointerId !== e.pointerId) return;
    const doel = s.h0 + (e.clientY - s.y0) / schaalRef.current;
    zetVeldLive(Math.round(K.klem(doel, K.inhoudHoogte(werkRef.current), WERKBLAD_V3_LIMIETEN.maxCanvas)));
  };
  const veldOpEinde = (e: React.PointerEvent<HTMLElement>, annuleren = false) => {
    const s = veldSleep.current; if (!s || s.pointerId !== e.pointerId) return;
    veldSleep.current = null;
    try { if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* al los */ }
    const h = veldLive; zetVeldLive(null);
    if (annuleren || h === null) return;
    const nieuw = K.zetVeldHoogte(werkRef.current, h);
    if (nieuw !== werkRef.current) voerUit(nieuw, T.veld.hoogte(nieuw.canvasHeight));
    else if (h <= K.inhoudHoogte(werkRef.current)) zeg(T.veld.minimum);
  };
  const veldOpToets = (e: React.KeyboardEvent<HTMLElement>) => {
    const huidig = K.benodigdeHoogte(werkRef.current), stap = K.VELD_STAP * (e.shiftKey ? 5 : 1);
    const doel = e.key === 'ArrowDown' ? huidig + stap : e.key === 'ArrowUp' ? huidig - stap : e.key === 'Home' ? 0
      : e.key === 'PageDown' ? huidig + K.VELD_STAP * 10 : e.key === 'PageUp' ? huidig - K.VELD_STAP * 10 : null;
    if (doel === null) return;
    e.preventDefault(); e.stopPropagation();
    const nieuw = K.zetVeldHoogte(werkRef.current, doel);
    if (nieuw === werkRef.current) { zeg(T.veld.minimum); return; }
    if (!toetsBasis.current) toetsBasis.current = werkRef.current;
    zetWerk(nieuw); werkRef.current = nieuw; zeg(T.veld.hoogte(nieuw.canvasHeight));
    clearTimeout(toetsTimer.current); toetsTimer.current = window.setTimeout(spoelToetsen, TOETS_RUST_MS);
  };
  const veldPassend = () => { const n = K.veldPassend(werkRef.current); if (n === werkRef.current) { zeg(T.veld.passendNiets); return; } voerUit(n, T.veld.hoogte(n.canvasHeight)); };
  const veldHoogte = veldLive ?? (p.editMode ? K.benodigdeHoogte(werk) : K.inhoudHoogte(werk));
  const legeStaart = K.heeftLegeStaart(werk);

  // Open menu: het canvas groeit mee zodat geen menu-item buiten beeld of onder de rand valt (13 × 44 px + marge).
  const hoogte = Math.max(veldHoogte * schaal, a ? (a.g.live.y + a.g.live.h + 24) * schaal : 0, menu ? menu.y + 13 * 44 + 24 : 0);
  const helpId = useMemo(() => `wbc-hulp-${Math.random().toString(36).slice(2, 8)}`, []);
  const zichtbaar = werk.items.filter((e) => !e.parent);
  const menuItem = menu ? K.zoek(werk, menu.id) : undefined;
  const menuExtra = useMemo(() => (menuItem && p.extraActies ? p.extraActies(menuItem) : []), [menuItem, p]);
  const st = p.status && p.status !== 'idle' ? p.status : null;

  return (
    <div className={`wbc${p.editMode ? ' wbc-bewerken' : ''}${a ? ' wbc-gebaar' : ''}${plaats ? ' wbc-plaatsen' : ''}${p.className ? ` ${p.className}` : ''}`}
      ref={wortel} role="region" aria-label={T.canvas} tabIndex={-1} onKeyDown={opWortelToets} onClick={opVlakKlik}
      data-schaal={schaal.toFixed(4)} data-apparaat={breedte ? K.apparaatVoorBreedte(breedte) : undefined}
      style={{ height: `${Math.ceil(hoogte)}px` }}>
      {p.editMode && <p id={helpId} className="wbc-sr">{T.hulp}</p>}
      {zichtbaar.map((e) => {
        const bezig = a?.g.id === e.instanceId, r = bezig ? a!.g.live : K.rechthoek(e);
        return (
          <div key={e.instanceId} data-wbc-id={e.instanceId} data-kind={e.kind} data-wbc-ingeklapt={e.config?.ingeklapt ? '1' : undefined}
            className={`wbc-item${bezig ? ' wbc-bezig' : ''}${gekozen === e.instanceId ? ' wbc-gekozen' : ''}${e.locked ? ' wbc-vast' : ''}${e.config?.ingeklapt ? ' wbc-ingeklapt' : ''}`}
            style={{ left: r.x * schaal, top: r.y * schaal, width: r.w * schaal, height: r.h * schaal, zIndex: bezig ? 8100 : e.z }}
            tabIndex={p.editMode ? 0 : undefined} role={p.editMode ? 'button' : undefined}
            aria-roledescription={p.editMode ? (lang === 'uk' ? 'об’єкт столу' : 'werkbladobject') : undefined}
            aria-label={p.editMode ? naam(e.instanceId) : undefined} aria-describedby={p.editMode ? helpId : undefined}
            onFocus={() => p.editMode && zetGekozen(e.instanceId)} onBlur={() => spoelToetsen()}
            onKeyDown={(ev) => opToets(ev, e.instanceId)}>
            <div className="wbc-inhoud" inert={(p.editMode && !p.interactief?.(e)) || undefined}>{p.render(e, { bewerken: p.editMode, schaal, rect: r })}</div>
            {p.editMode && !e.locked && K.RANDEN.map((rd) => (
              <span key={rd} className={`wbc-greep wbc-greep-${rd} ${K.isHoekRand(rd) ? 'wbc-greep-hoek' : 'wbc-greep-zijde'}`}
                data-wbc-rand={rd} data-wbc-greep-soort={K.isHoekRand(rd) ? 'hoek-proportioneel' : 'zijde-vrij'}
                aria-hidden="true" title={T.greep(rd)} />
            ))}
            {e.locked && p.editMode && <span className="wbc-slot" aria-hidden="true">🔒</span>}
          </div>
        );
      })}
      {a && (
        <div className={`wbc-geest${a.g.doel ? '' : ' wbc-geest-ongeldig'}`} aria-hidden="true"
          style={(() => { const d = a.g.doel || a.g.start; return { left: d.x * schaal, top: d.y * schaal, width: d.w * schaal, height: d.h * schaal }; })()} />
      )}
      {menu && menuItem && (
        <div ref={menuRef} className="wbc-menu" role="menu" aria-label={naam(menu.id)} data-wbc-menu="" onKeyDown={menuToets}
          style={{ left: Math.min(menu.x, Math.max(0, (breedte || 300) - 248)), top: menu.y }} onClick={(e) => e.stopPropagation()}>
          <div className="wbc-menu-kop" aria-hidden="true">{naam(menu.id)}</div>
          {menuExtra.map((act) => (
            <button key={act.id} role="menuitem" type="button" data-wbc-extra={act.id} aria-checked={act.actief}
              onClick={() => menuActie(`extra:${act.id}`)}>{act.actief ? `✓ ${act.label}` : act.label}</button>
          ))}
          {!p.editMode && p.onRequestEdit && <button role="menuitem" type="button" data-wbc-actie="bewerken-aan" onClick={() => menuActie('bewerkenAan')}>{T.menu.bewerkenAan}</button>}
          {p.onRequestAdd && <button role="menuitem" type="button" onClick={() => menuActie('toevoegen')}>{T.menu.toevoegen}</button>}
          {!menuItem.locked && menuItem.kind === 'folder' && p.onRename && <button role="menuitem" type="button" onClick={() => menuActie('hernoem')}>{T.menu.hernoem}</button>}
          {!menuItem.locked && menuItem.kind === 'widget' && (
            <button role="menuitem" type="button" data-wbc-actie="inklappen" onClick={() => menuActie('inklappen')}>
              {menuItem.config?.ingeklapt ? T.menu.uitklappen : T.menu.inklappen}
            </button>
          )}
          {!menuItem.locked && <button role="menuitem" type="button" onClick={() => menuActie('plaats')}>{T.menu.plaats}</button>}
          {!menuItem.locked && <button role="menuitem" type="button" onClick={() => menuActie('formaat')}>{T.menu.formaat}</button>}
          {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="kleiner" onClick={() => menuActie('kleiner')}>{T.menu.kleiner}</button>}
          {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="groter" onClick={() => menuActie('groter')}>{T.menu.groter}</button>}
          {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="smaller" onClick={() => menuActie('smaller')}>{T.menu.smaller}</button>}
          {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="breder" onClick={() => menuActie('breder')}>{T.menu.breder}</button>}
          {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="korter" onClick={() => menuActie('korter')}>{T.menu.korter}</button>}
          {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="langer" onClick={() => menuActie('langer')}>{T.menu.langer}</button>}
          {!menuItem.locked && p.standaardAfm && <button role="menuitem" type="button" data-wbc-actie="standaard-maat" onClick={() => menuActie('standaardMaat')}>{T.menu.standaardMaat}</button>}
          <button role="menuitem" type="button" onClick={() => menuActie('voren')}>{T.menu.voren}</button>
          <button role="menuitem" type="button" onClick={() => menuActie('voorgrond')}>{T.menu.voorgrond}</button>
          <button role="menuitem" type="button" data-wbc-actie="achtergrond" onClick={() => menuActie('achtergrond')}>{T.menu.achtergrond}</button>
          <button role="menuitem" type="button" onClick={() => menuActie('vast')}>{menuItem.locked ? T.menu.los : T.menu.vast}</button>
          <button role="menuitem" type="button" className="wbc-gevaar" data-wbc-actie="verwijder" onClick={() => menuActie('verwijder')}>{T.menu.verwijder}</button>
        </div>
      )}
      {menu && <div className="wbc-menu-achter" aria-hidden="true" onPointerDown={(e) => { e.stopPropagation(); sluitMenu(); }} />}
      {st && (
        <div className={`wbc-status wbc-status-${st}`} role={st === 'saving' ? 'status' : 'alert'} data-wbc-menu="">
          <span>{T.status[st]}</span>
          {st === 'error' && p.onRetry && <button type="button" onClick={p.onRetry}>{T.opnieuwProberen}</button>}
          {st === 'conflict' && p.onReload && <button type="button" onClick={p.onReload}>{T.herladen}</button>}
        </div>
      )}
      {p.editMode && (
        <div className={`wbc-veld${veldLive !== null ? ' wbc-veld-actief' : ''}`} data-wbc-veld="" onClick={(e) => e.stopPropagation()}>
          <span className="wbc-veld-greep" role="separator" aria-orientation="horizontal" tabIndex={0}
            aria-label={T.veld.greep} aria-valuemin={K.inhoudHoogte(werk)} aria-valuemax={WERKBLAD_V3_LIMIETEN.maxCanvas} aria-valuenow={Math.round(veldHoogte)}
            aria-valuetext={T.veld.hoogte(Math.round(veldHoogte))} title={T.veld.tip} data-wbc-veld-greep=""
            onPointerDown={veldOpDown} onPointerMove={veldOpMove} onPointerUp={(e) => veldOpEinde(e)} onPointerCancel={(e) => veldOpEinde(e, true)}
            onKeyDown={veldOpToets} onBlur={() => spoelToetsen()}>
            <span className="wbc-veld-streep" aria-hidden="true" />
          </span>
          <button type="button" className="wbc-veld-passend" data-wbc-veld-passend="" aria-disabled={!legeStaart || undefined}
            title={legeStaart ? T.veld.passendTip : T.veld.passendNiets} onClick={veldPassend}>{T.veld.passend}</button>
        </div>
      )}
      <div className="wbc-sr" aria-live="polite" aria-atomic="true">{melding}</div>
    </div>
  );
}
export default Canvas;
