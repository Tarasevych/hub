// Werkblad v3 — vrij canvas (Etappe C). Gecontroleerde component: de ouder geeft `layout`, krijgt bij elke afgeronde wijziging
// precies één `onCommit(layout)` (pointerup, menu-actie, of na 600 ms toetsenbordrust) en toont de opslagstatus via `status`.
//
// z-index-schaal (alles BINNEN .wbc, dat `isolation:isolate` heeft — het canvas is als geheel één laag van de pagina, dus
// CanonicalChrome, dialogen en systeempanelen liggen er altijd boven):
//   1 … n      items (DesktopEntry.z, genormaliseerd)
//   8000       geest (doelplek tijdens slepen)
//   8080       richtlijnen & selectiekader
//   8100       het gesleepte/geselecteerde item tijdens het gebaar
//   8900       selectiebalk (groepsacties)
//   9000       contextmenu
//   9100       statusbalk (opslaan / fout / 409)
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { WERKBLAD_V3_LIMIETEN, type ApparaatKlasse, type CanvasLayout, type DesktopEntry } from '../../../shared/werkblad-v3-types';
import * as K from './kern';
import { useContainerBreedte, usePointerGestures, type Actief } from './hooks';
import './canvas.css';

export type CanvasStatus = 'idle' | 'saving' | 'error' | 'conflict';
export type ExtraMenuActie = { id: string; label: string; actief?: boolean };
export type MenuTab = 'acties' | 'formaat' | 'stijl' | 'groep';
export type CanvasProps = {
  layout: CanvasLayout;
  render: (entry: DesktopEntry, ctx: { bewerken: boolean; schaal: number; rect?: K.Rect; actieveRand?: K.Rand }) => ReactNode;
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
const THEMA_KLEUR: Record<K.BoxThema, string> = {
  standaard: 'var(--accent)',
  oceaan: '#0ea5e9',
  smaragd: '#10b981',
  amber: '#f59e0b',
  violet: '#8b5cf6',
  robijn: '#f43f5e',
  grafiet: '#64748b',
};

export function Canvas(p: CanvasProps) {
  const lang = p.lang || 'uk', T = K.TEKST[lang];
  const wortel = useRef<HTMLDivElement>(null);
  const breedte = useContainerBreedte(wortel);
  const [werk, zetWerk] = useState(p.layout);
  const werkRef = useRef(werk); werkRef.current = werk;
  const [, tik] = useState(0);
  const [gekozen, zetGekozen] = useState<string | null>(null);
  const [geselecteerd, zetGeselecteerd] = useState<Set<string>>(() => new Set());
  const geselecteerdRef = useRef(geselecteerd); geselecteerdRef.current = geselecteerd;
  const [selectieKader, zetSelectieKader] = useState<K.Rect | null>(null);
  const [menu, zetMenu] = useState<Menu | null>(null);
  const [menuTab, zetMenuTab] = useState<MenuTab>('acties');
  const [plaats, zetPlaats] = useState<string | null>(null);
  const [melding, zetMelding] = useState('');
  const hist = useRef(K.legeGeschiedenis());
  const toetsTimer = useRef<number | undefined>(undefined);
  const toetsBasis = useRef<CanvasLayout | null>(null);

  // SITE-001 P51: Bij verlaten van de bewerkmodus (editMode === false) direct elke selectiegloed, kader en open menu wissen.
  useEffect(() => {
    if (!p.editMode) {
      zetGekozen(null);
      zetGeselecteerd(new Set());
      zetSelectieKader(null);
      zetMenu(null);
      zetPlaats(null);
    }
  }, [p.editMode]);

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
    geselecteerd: () => geselecteerdRef.current,
    opWisselKeuze: (id, bijvoegen) => {
      zetGekozen(id);
      if (bijvoegen) {
        zetGeselecteerd((oud) => {
          const n = new Set(oud);
          if (gekozen && gekozen !== id) n.add(gekozen);
          if (n.has(id)) n.delete(id); else n.add(id);
          return n;
        });
      }
    },
    opKaderSelectie: (kader, klaar) => {
      if (!kader) { zetSelectieKader(null); return; }
      const treffers = new Set<string>();
      for (const item of werkRef.current.items) {
        if (item.parent) continue;
        if (K.overlapt(kader, K.rechthoek(item))) treffers.add(item.instanceId);
      }
      zetSelectieKader(klaar ? null : kader);
      zetGeselecteerd(treffers);
      if (klaar) {
        const eerste = [...treffers][0] || null;
        zetGekozen(eerste);
      }
    },
    opStart: (a) => {
      zetMenu(null);
      zetGekozen(a.g.id);
      if (!geselecteerdRef.current.has(a.g.id)) zetGeselecteerd(new Set([a.g.id]));
      zeg(T.opgepakt(naam(a.g.id)));
      tik((n) => n + 1);
    },
    opBeweeg: () => tik((n) => n + 1),
    opEinde: (a, uitkomst) => {
      if (uitkomst === 'geannuleerd') { zeg(T.geannuleerd(naam(a.g.id))); tik((n) => n + 1); return; }
      const e = K.eindGebaar(a.g, a.start, beleidRef.current);
      if (e.gewijzigd) { commit(a.start, e.layout); const r = K.zoek(e.layout, a.g.id)!; zeg(a.g.soort === 'formaat' ? T.formaat(naam(a.g.id), r) : T.verplaatst(naam(a.g.id), r)); }
      else if (!a.g.doel) zeg(T.geblokkeerd(naam(a.g.id)));
      tik((n) => n + 1);
    },
    opMenu: (id, cx, cy) => {
      const r = wortel.current!.getBoundingClientRect();
      zetGekozen(id);
      zetMenuTab('acties');
      zetMenu({ id, x: cx - r.left, y: cy - r.top });
    },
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

  const actieveSelectieIds = useCallback((hoofdId?: string): string[] => {
    const s = new Set(geselecteerdRef.current);
    if (hoofdId) s.add(hoofdId);
    else if (gekozen) s.add(gekozen);
    return [...s];
  }, [gekozen]);

  const opToets = (e: React.KeyboardEvent, id: string) => {
    if (!p.editMode || a) return;
    if (e.key === 'F2' && p.onRename) {
      const obj = K.zoek(werkRef.current, id);
      if (obj && !obj.locked && obj.kind === 'folder') { e.preventDefault(); p.onRename(id); return; }
    }
    if (e.key === 'Enter' || e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault(); const el = e.currentTarget as HTMLElement, r = wortel.current!.getBoundingClientRect(), b = el.getBoundingClientRect();
      zetMenuTab('acties');
      zetMenu({ id, x: b.left - r.left + 8, y: b.top - r.top + 8 }); return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      const ids = actieveSelectieIds(id);
      let nieuw = werkRef.current;
      for (const doelId of ids) nieuw = K.verwijder(nieuw, doelId);
      voerUit(nieuw, T.verwijderd(naam(id)));
      zetGekozen(null);
      zetGeselecteerd(new Set());
      wortel.current?.focus({ preventScroll: true });
      return;
    }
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
    if (e.key === 'Escape') {
      if (plaats) { zeg(T.geannuleerd(naam(plaats))); zetPlaats(null); }
      if (menu) sluitMenu();
      if (geselecteerdRef.current.size > 0) zetGeselecteerd(new Set());
      return;
    }
    if (!p.editMode) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      const alle = new Set(werkRef.current.items.filter((x) => !x.parent && !x.locked).map((x) => x.instanceId));
      zetGeselecteerd(alle);
      return;
    }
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

  // Menu: focus op het eerste zichtbare item, pijltjes binnen het menu.
  const menuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (menu) menuRef.current?.querySelector<HTMLElement>('.wbc-menu-paneel:not([hidden]) [role=menuitem], [role=menuitem]')?.focus();
  }, [menu, menuTab]);
  const menuToets = (e: React.KeyboardEvent) => {
    const knoppen = [...(menuRef.current?.querySelectorAll<HTMLElement>('.wbc-menu-paneel:not([hidden]) [role=menuitem]') || [])];
    const lijst = knoppen.length ? knoppen : [...(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') || [])];
    const i = lijst.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); lijst[(i + 1) % lijst.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); lijst[(i - 1 + lijst.length) % lijst.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); lijst[0]?.focus(); } else if (e.key === 'End') { e.preventDefault(); lijst[lijst.length - 1]?.focus(); }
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
    if (soort.startsWith('uitlijn:')) {
      const doel = soort.slice(8) as Parameters<typeof K.lijnSelectieUit>[2];
      const ids = actieveSelectieIds(id);
      const nieuw = K.lijnSelectieUit(l, ids, doel);
      if (nieuw !== l) voerUit(nieuw, T.verplaatst(t, K.zoek(nieuw, id)!));
      focus(); return;
    }
    if (soort.startsWith('thema:')) {
      const boxThema = soort.slice(6) as K.BoxThema;
      const ids = actieveSelectieIds(id);
      voerUit(K.zetBoxStijl(l, ids, { boxThema }));
      focus(); return;
    }
    if (soort.startsWith('vulling:')) {
      const boxVulling = soort.slice(8) as K.BoxVulling;
      const ids = actieveSelectieIds(id);
      voerUit(K.zetBoxStijl(l, ids, { boxVulling }));
      focus(); return;
    }
    if (soort.startsWith('animatie:')) {
      const boxAnimatie = soort.slice(9) as K.BoxAnimatie;
      const ids = actieveSelectieIds(id);
      voerUit(K.zetBoxStijl(l, ids, { boxAnimatie }));
      focus(); return;
    }
    if (soort.startsWith('inhoud-x:')) {
      const boxInhoudX = soort.slice(9) as K.BoxInhoudX;
      const ids = actieveSelectieIds(id);
      voerUit(K.zetBoxStijl(l, ids, { boxInhoudX }));
      focus(); return;
    }
    if (soort.startsWith('inhoud-y:')) {
      const boxInhoudY = soort.slice(9) as K.BoxInhoudY;
      const ids = actieveSelectieIds(id);
      voerUit(K.zetBoxStijl(l, ids, { boxInhoudY }));
      focus(); return;
    }
    if (soort === 'inhoud-midden-beide') {
      const ids = actieveSelectieIds(id);
      const e = K.zoek(l, id);
      const alMidden = e?.config?.boxInhoudX === 'midden' && e?.config?.boxInhoudY === 'midden';
      voerUit(K.zetBoxStijl(l, ids, alMidden ? { boxInhoudX: 'standaard', boxInhoudY: 'standaard' } : { boxInhoudX: 'midden', boxInhoudY: 'midden' }));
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
      case 'duwOmlaag': {
        const e = K.zoek(l, id); if (!e || e.locked) break;
        const gr = K.grenzenVan(p.limieten, e.itemId, l.canvasWidth);
        const h = K.klem(e.h + 72, gr.minH, gr.maxH);
        const d: K.Rect = { x: e.x, y: e.y, w: e.w, h };
        const nieuw = K.schuifBurenInRichting(K.vervang(l, id, d), id, d, 's');
        voerUit({ ...nieuw, canvasHeight: K.benodigdeHoogte(nieuw) }, T.formaat(t, K.zoek(nieuw, id)!));
        focus(); break;
      }
      case 'duwRechts': {
        const e = K.zoek(l, id); if (!e || e.locked) break;
        const gr = K.grenzenVan(p.limieten, e.itemId, l.canvasWidth);
        const w = K.klem(Math.min(e.w + 72, l.canvasWidth - e.x), gr.minW, gr.maxW);
        const d: K.Rect = { x: e.x, y: e.y, w, h: e.h };
        const nieuw = K.schuifBurenInRichting(K.vervang(l, id, d), id, d, 'e');
        voerUit({ ...nieuw, canvasHeight: K.benodigdeHoogte(nieuw) }, T.formaat(t, K.zoek(nieuw, id)!));
        focus(); break;
      }
      case 'standaardMaat': {
        const e = K.zoek(l, id); const std = e && p.standaardAfm?.(e.itemId);
        if (e && std) {
          const gr = K.grenzenVan(p.limieten, e.itemId, l.canvasWidth);
          // SITE-001 P51: Meet ook de werkelijke inhoudshoogte in de DOM zodat «Стандартний розмір (100 %)» gegarandeerd geen interne schuifbalk overlaat.
          let gemetenH = std.h;
          const domEl = wortel.current?.querySelector<HTMLElement>(`[data-wbc-id="${CSS.escape(id)}"]`);
          const inhoudEl = domEl?.querySelector<HTMLElement>('.wb-tegel-inhoud');
          const kopEl = domEl?.querySelector<HTMLElement>('.wb-tegel-kop');
          if (inhoudEl && schaalRef.current > 0) {
            const nodigPx = Math.ceil((inhoudEl.scrollHeight + (kopEl?.offsetHeight || 0) + 20) / schaalRef.current);
            if (Number.isFinite(nodigPx) && nodigPx > gemetenH) gemetenH = K.klem(nodigPx, std.h, gr.maxH);
          }
          const w = Math.min(std.w, l.canvasWidth - e.x), h = gemetenH;
          const d: K.Rect = { x: e.x, y: e.y, w, h };
          const { ingeklapt: _i, vorigeH: _v, ...rest } = (e.config || {}) as Record<string, unknown>;
          void _i; void _v;
          let nieuw = K.vervang(l, id, { ...d, config: Object.keys(rest).length ? rest : undefined });
          if (K.botsingen(nieuw, id, d).length) nieuw = K.schuifBurenInRichting(nieuw, id, d, 's');
          voerUit({ ...nieuw, canvasHeight: K.benodigdeHoogte(nieuw) }, T.formaat(t, K.zoek(nieuw, id)!));
        }
        focus(); break;
      }
      case 'stijlHerstel': {
        const ids = actieveSelectieIds(id);
        voerUit(K.zetBoxStijl(l, ids, 'reset'));
        focus(); break;
      }
      case 'stijlHerstelAlle': {
        voerUit(K.zetBoxStijl(l, [], 'reset', true));
        focus(); break;
      }
      case 'kiesAlle': {
        const alle = new Set(l.items.filter((x) => !x.parent && !x.locked).map((x) => x.instanceId));
        zetGeselecteerd(alle);
        focus(); break;
      }
      case 'wisSelectie': {
        zetGeselecteerd(new Set());
        zetGekozen(null);
        break;
      }
      case 'verwijderSelectie': {
        const ids = actieveSelectieIds(id);
        let nieuw = l;
        for (const doelId of ids) nieuw = K.verwijder(nieuw, doelId);
        voerUit(nieuw, T.verwijderd(t));
        zetGekozen(null);
        zetGeselecteerd(new Set());
        wortel.current?.focus({ preventScroll: true });
        break;
      }
      case 'voren': voerUit(K.stapNaarVoren(l, id), T.voorgrond(t)); focus(); break;
      case 'voorgrond': voerUit(K.naarVoorgrond(l, id), T.voorgrond(t)); focus(); break;
      case 'achtergrond': voerUit(K.naarAchtergrond(l, id), T.achteruit(t)); focus(); break;
      case 'vast': { const n = K.wisselVergrendeling(l, id); voerUit(n, K.zoek(n, id)?.locked ? T.vergrendeld(t) : T.ontgrendeld(t)); focus(); break; }
      case 'verwijder': voerUit(K.verwijder(l, id), T.verwijderd(t)); zetGekozen(null); zetGeselecteerd((oud) => { const n = new Set(oud); n.delete(id); return n; }); wortel.current?.focus({ preventScroll: true }); break;
    }
  };

  // ── Hoogte van het veld (VELD-001): ручка знизу + «Прибрати порожнє» ──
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

  const hoogte = Math.max(veldHoogte * schaal, a ? (a.g.live.y + a.g.live.h + 24) * schaal : 0, menu ? menu.y + 420 : 0);
  const helpId = useMemo(() => `wbc-hulp-${Math.random().toString(36).slice(2, 8)}`, []);
  const zichtbaar = werk.items.filter((e) => !e.parent);
  const menuItem = menu ? K.zoek(werk, menu.id) : undefined;
  const menuExtra = useMemo(() => (menuItem && p.extraActies ? p.extraActies(menuItem) : []), [menuItem, p]);
  const st = p.status && p.status !== 'idle' ? p.status : null;
  const aantalGekozen = geselecteerd.size;

  return (
    <div className={`wbc${p.editMode ? ' wbc-bewerken' : ''}${a ? ' wbc-gebaar' : ''}${plaats ? ' wbc-plaatsen' : ''}${p.className ? ` ${p.className}` : ''}`}
      ref={wortel} role="region" aria-label={T.canvas} tabIndex={-1} onKeyDown={opWortelToets} onClick={opVlakKlik}
      data-schaal={schaal.toFixed(4)} data-apparaat={breedte ? K.apparaatVoorBreedte(breedte) : undefined}
      style={{ height: `${Math.ceil(hoogte)}px` }}>
      {p.editMode && <p id={helpId} className="wbc-sr">{T.hulp}</p>}
      {p.editMode && aantalGekozen > 1 && (
        <div className="wbc-selectiebalk" role="toolbar" aria-label={T.menu.tabs.groep} data-wbc-selectiebalk="" onClick={(e) => e.stopPropagation()}>
          <span className="wbc-selectiebalk-teller">{lang === 'uk' ? `Обрано: ${aantalGekozen}` : `Gekozen: ${aantalGekozen}`}</span>
          <button type="button" data-wbc-groep-actie="uitlijn-midden-canvas" data-tooltip={T.menu.uitlijnMidden} onClick={() => voerUit(K.lijnSelectieUit(werkRef.current, [...geselecteerd], 'midden-canvas'))}>⌖ {T.menu.uitlijnMidden}</button>
          <button type="button" data-wbc-groep-actie="uitlijn-links" data-tooltip={T.menu.uitlijnLinks} onClick={() => voerUit(K.lijnSelectieUit(werkRef.current, [...geselecteerd], 'links'))}>⇤ {T.menu.uitlijnLinks}</button>
          <button type="button" data-wbc-groep-actie="uitlijn-boven" data-tooltip={T.menu.uitlijnBoven} onClick={() => voerUit(K.lijnSelectieUit(werkRef.current, [...geselecteerd], 'boven'))}>⤒ {T.menu.uitlijnBoven}</button>
          <button type="button" data-wbc-groep-actie="inhoud-midden-beide" data-tooltip={T.menu.inhoudMiddenBeide} onClick={() => voerUit(K.zetBoxStijl(werkRef.current, [...geselecteerd], { boxInhoudX: 'midden', boxInhoudY: 'midden' }))}>⊞ {T.menu.inhoudMiddenBeide}</button>
          <button type="button" data-wbc-groep-actie="stijl-herstel" data-tooltip={T.menu.stijlResetEen} onClick={() => voerUit(K.zetBoxStijl(werkRef.current, [...geselecteerd], 'reset'))}>↺ {T.menu.stijlResetEen}</button>
          <button type="button" data-wbc-groep-actie="kies-alle" data-tooltip={T.menu.kiesAlle} onClick={() => zetGeselecteerd(new Set(werkRef.current.items.filter((x) => !x.parent && !x.locked).map((x) => x.instanceId)))}>☑ {T.menu.kiesAlle}</button>
          <button type="button" className="wbc-gevaar" data-wbc-groep-actie="verwijder-selectie" data-tooltip={T.menu.verwijderSelectie(aantalGekozen)} onClick={() => { let nieuw = werkRef.current; for (const id of geselecteerd) nieuw = K.verwijder(nieuw, id); voerUit(nieuw); zetGeselecteerd(new Set()); zetGekozen(null); }}>🗑 {T.menu.verwijderSelectie(aantalGekozen)}</button>
          <button type="button" data-wbc-groep-actie="wis-selectie" data-tooltip={T.menu.wisSelectie} onClick={() => { zetGeselecteerd(new Set()); zetGekozen(null); }}>✕ {T.menu.wisSelectie}</button>
        </div>
      )}
      {zichtbaar.map((e) => {
        const bezig = a?.g.id === e.instanceId;
        const groepsDelta = !bezig && a?.g.soort === 'verplaats' && a.g.groepStart?.[e.instanceId]
          ? {
              x: K.klem(a.g.groepStart[e.instanceId].x + (a.g.live.x - a.g.start.x), 0, Math.max(0, werk.canvasWidth - e.w)),
              y: K.klem(a.g.groepStart[e.instanceId].y + (a.g.live.y - a.g.start.y), 0, WERKBLAD_V3_LIMIETEN.maxCanvas - e.h),
              w: e.w,
              h: e.h,
            }
          : null;
        const r = bezig ? a!.g.live : (groepsDelta || K.rechthoek(e));
        const isGekozen = p.editMode && (gekozen === e.instanceId || geselecteerd.has(e.instanceId));
        const boxThema = typeof e.config?.boxThema === 'string' ? e.config.boxThema : undefined;
        const boxVulling = typeof e.config?.boxVulling === 'string' ? e.config.boxVulling : undefined;
        const boxAnimatie = typeof e.config?.boxAnimatie === 'string' ? e.config.boxAnimatie : undefined;
        const boxInhoudX = typeof e.config?.boxInhoudX === 'string' ? e.config.boxInhoudX : undefined;
        const boxInhoudY = typeof e.config?.boxInhoudY === 'string' ? e.config.boxInhoudY : undefined;
        return (
          <div key={e.instanceId} data-wbc-id={e.instanceId} data-kind={e.kind} data-wbc-ingeklapt={e.config?.ingeklapt ? '1' : undefined}
            data-box-thema={boxThema} data-box-vulling={boxVulling} data-box-animatie={boxAnimatie}
            data-box-inhoud-x={boxInhoudX} data-box-inhoud-y={boxInhoudY}
            className={`wbc-item${bezig || groepsDelta ? ' wbc-bezig' : ''}${isGekozen ? ' wbc-gekozen' : ''}${e.locked ? ' wbc-vast' : ''}${e.config?.ingeklapt ? ' wbc-ingeklapt' : ''}`}
            style={{ left: r.x * schaal, top: r.y * schaal, width: r.w * schaal, height: r.h * schaal, zIndex: bezig ? 8100 : e.z }}
            tabIndex={p.editMode ? 0 : undefined} role={p.editMode ? 'button' : undefined}
            aria-roledescription={p.editMode ? (lang === 'uk' ? 'об’єкт столу' : 'werkbladobject') : undefined}
            aria-label={p.editMode ? naam(e.instanceId) : undefined} aria-describedby={p.editMode ? helpId : undefined}
            onFocus={() => p.editMode && zetGekozen(e.instanceId)} onBlur={() => spoelToetsen()}
            onKeyDown={(ev) => opToets(ev, e.instanceId)}>
            <div className="wbc-inhoud" inert={(p.editMode && !p.interactief?.(e)) || undefined}>{p.render(e, { bewerken: p.editMode, schaal, rect: r, actieveRand: bezig ? a?.g.rand : undefined })}</div>
            {p.editMode && !e.locked && K.RANDEN.map((rd) => (
              <span key={rd} className={`wbc-greep wbc-greep-${rd} ${K.isHoekRand(rd) ? 'wbc-greep-hoek' : 'wbc-greep-zijde'}`}
                data-wbc-rand={rd} data-wbc-greep-soort={K.isHoekRand(rd) ? 'hoek-proportioneel' : 'zijde-vrij'}
                aria-hidden="true" data-tooltip={T.greep(rd)} />
            ))}
            {p.editMode && !e.locked && (
              <>
                <span className="wbc-greep wbc-duw-greep wbc-duw-s" data-wbc-rand="s" data-wbc-duw="1" data-wbc-greep-soort="zijde-duw" aria-hidden="true" data-tooltip={T.duwGreep('s')}>⇊</span>
                <span className="wbc-greep wbc-duw-greep wbc-duw-e" data-wbc-rand="e" data-wbc-duw="1" data-wbc-greep-soort="zijde-duw" aria-hidden="true" data-tooltip={T.duwGreep('e')}>⇉</span>
              </>
            )}
            {e.locked && p.editMode && <span className="wbc-slot" aria-hidden="true">🔒</span>}
          </div>
        );
      })}
      {p.editMode && a?.g.richtlijnen?.map((rl, idx) => (
        <div key={`${rl.as}-${rl.pos}-${idx}`}
          className={`wbc-richtlijn wbc-richtlijn-${rl.as}${rl.soort === 'midden' ? ' is-midden' : ''}`}
          data-wbc-richtlijn={rl.as} data-wbc-richtlijn-soort={rl.soort} aria-hidden="true"
          style={rl.as === 'x'
            ? { left: `${rl.pos * schaal}px`, top: `${rl.van * schaal}px`, height: `${Math.max(24, (rl.tot - rl.van) * schaal)}px` }
            : { top: `${rl.pos * schaal}px`, left: `${rl.van * schaal}px`, width: `${Math.max(24, (rl.tot - rl.van) * schaal)}px` }} />
      ))}
      {p.editMode && selectieKader && (
        <div className="wbc-selectiekader" data-wbc-selectiekader="" aria-hidden="true"
          style={{ left: selectieKader.x * schaal, top: selectieKader.y * schaal, width: selectieKader.w * schaal, height: selectieKader.h * schaal }} />
      )}
      {a && (
        <div className={`wbc-geest${a.g.doel ? '' : ' wbc-geest-ongeldig'}`} aria-hidden="true"
          style={(() => { const d = a.g.doel || a.g.start; return { left: d.x * schaal, top: d.y * schaal, width: d.w * schaal, height: d.h * schaal }; })()} />
      )}
      {menu && menuItem && (
        <div ref={menuRef} className="wbc-menu" role="menu" aria-label={naam(menu.id)} data-wbc-menu="" data-wbc-menu-tab={menuTab} onKeyDown={menuToets}
          style={{ left: Math.min(menu.x, Math.max(0, (breedte || 320) - 296)), top: menu.y }} onClick={(e) => e.stopPropagation()}>
          <div className="wbc-menu-kop" aria-hidden="true">
            <span className="wbc-menu-kop-titel">{naam(menu.id)}</span>
            {aantalGekozen > 1 && <span className="wbc-menu-kop-badge">{aantalGekozen}</span>}
          </div>
          <div className="wbc-menu-tabs" role="tablist" data-wbc-menu-tabs="">
            <button type="button" role="tab" aria-selected={menuTab === 'acties'} className={menuTab === 'acties' ? 'is-actief' : ''} data-wbc-tab="acties" onClick={() => zetMenuTab('acties')}>⚡ {T.menu.tabs.acties}</button>
            <button type="button" role="tab" aria-selected={menuTab === 'formaat'} className={menuTab === 'formaat' ? 'is-actief' : ''} data-wbc-tab="formaat" onClick={() => zetMenuTab('formaat')}>📐 {T.menu.tabs.formaat}</button>
            <button type="button" role="tab" aria-selected={menuTab === 'stijl'} className={menuTab === 'stijl' ? 'is-actief' : ''} data-wbc-tab="stijl" onClick={() => zetMenuTab('stijl')}>🎨 {T.menu.tabs.stijl}</button>
            <button type="button" role="tab" aria-selected={menuTab === 'groep'} className={menuTab === 'groep' ? 'is-actief' : ''} data-wbc-tab="groep" onClick={() => zetMenuTab('groep')}>🗂 {T.menu.tabs.groep}</button>
          </div>

          <div className="wbc-menu-paneel" data-wbc-paneel="acties" hidden={menuTab !== 'acties'}>
            {menuExtra.map((act) => (
              <button key={act.id} role="menuitem" type="button" data-wbc-extra={act.id} aria-checked={act.actief}
                onClick={() => menuActie(`extra:${act.id}`)}>{act.actief ? `✓ ${act.label}` : act.label}</button>
            ))}
            {!p.editMode && p.onRequestEdit && <button role="menuitem" type="button" data-wbc-actie="bewerken-aan" onClick={() => menuActie('bewerkenAan')}><span className="wbc-mi-icoon" aria-hidden="true">⚙</span>{T.menu.bewerkenAan}</button>}
            {p.onRequestAdd && <button role="menuitem" type="button" data-wbc-actie="toevoegen" onClick={() => menuActie('toevoegen')}><span className="wbc-mi-icoon" aria-hidden="true">＋</span>{T.menu.toevoegen}</button>}
            {!menuItem.locked && menuItem.kind === 'folder' && p.onRename && <button role="menuitem" type="button" data-wbc-actie="hernoem" onClick={() => menuActie('hernoem')}><span className="wbc-mi-icoon" aria-hidden="true">✎</span>{T.menu.hernoem}</button>}
            {!menuItem.locked && menuItem.kind === 'widget' && (
              <button role="menuitem" type="button" data-wbc-actie="inklappen" onClick={() => menuActie('inklappen')}>
                <span className="wbc-mi-icoon" aria-hidden="true">{menuItem.config?.ingeklapt ? '▾' : '▴'}</span>
                {menuItem.config?.ingeklapt ? T.menu.uitklappen : T.menu.inklappen}
              </button>
            )}
            {!menuItem.locked && p.standaardAfm && <button role="menuitem" type="button" data-wbc-actie="standaard-maat" onClick={() => menuActie('standaardMaat')}><span className="wbc-mi-icoon" aria-hidden="true">⤢</span>{T.menu.standaardMaat}</button>}
            {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="plaats" onClick={() => menuActie('plaats')}><span className="wbc-mi-icoon" aria-hidden="true">✥</span>{T.menu.plaats}</button>}
            {!menuItem.locked && <button role="menuitem" type="button" data-wbc-actie="formaat" onClick={() => menuActie('formaat')}><span className="wbc-mi-icoon" aria-hidden="true">⬡</span>{T.menu.formaat}</button>}
            <button role="menuitem" type="button" data-wbc-actie="voren" onClick={() => menuActie('voren')}><span className="wbc-mi-icoon" aria-hidden="true">↑</span>{T.menu.voren}</button>
            <button role="menuitem" type="button" data-wbc-actie="vast" onClick={() => menuActie('vast')}><span className="wbc-mi-icoon" aria-hidden="true">{menuItem.locked ? '🔓' : '🔒'}</span>{menuItem.locked ? T.menu.los : T.menu.vast}</button>
            <button role="menuitem" type="button" className="wbc-gevaar" data-wbc-actie="verwijder" onClick={() => menuActie('verwijder')}><span className="wbc-mi-icoon" aria-hidden="true">🗑</span>{T.menu.verwijder}</button>
          </div>

          <div className="wbc-menu-paneel" data-wbc-paneel="formaat" hidden={menuTab !== 'formaat'}>
            {!menuItem.locked && p.standaardAfm && <button role="menuitem" type="button" data-wbc-actie="standaard-maat" onClick={() => menuActie('standaardMaat')}><span className="wbc-mi-icoon" aria-hidden="true">⤢</span>{T.menu.standaardMaat}</button>}
            {!menuItem.locked && (
              <div className="wbc-menu-grid">
                <button role="menuitem" type="button" data-wbc-actie="kleiner" onClick={() => menuActie('kleiner')}><span className="wbc-mi-icoon" aria-hidden="true">－</span>{T.menu.kleiner}</button>
                <button role="menuitem" type="button" data-wbc-actie="groter" onClick={() => menuActie('groter')}><span className="wbc-mi-icoon" aria-hidden="true">＋</span>{T.menu.groter}</button>
                <button role="menuitem" type="button" data-wbc-actie="smaller" onClick={() => menuActie('smaller')}><span className="wbc-mi-icoon" aria-hidden="true">⇤</span>{T.menu.smaller}</button>
                <button role="menuitem" type="button" data-wbc-actie="breder" onClick={() => menuActie('breder')}><span className="wbc-mi-icoon" aria-hidden="true">⇥</span>{T.menu.breder}</button>
                <button role="menuitem" type="button" data-wbc-actie="korter" onClick={() => menuActie('korter')}><span className="wbc-mi-icoon" aria-hidden="true">⤒</span>{T.menu.korter}</button>
                <button role="menuitem" type="button" data-wbc-actie="langer" onClick={() => menuActie('langer')}><span className="wbc-mi-icoon" aria-hidden="true">⤓</span>{T.menu.langer}</button>
              </div>
            )}
            {!menuItem.locked && (
              <>
                <button role="menuitem" type="button" data-wbc-actie="duw-omlaag" onClick={() => menuActie('duwOmlaag')}><span className="wbc-mi-icoon" aria-hidden="true">⇊</span>{T.menu.duwOmlaag}</button>
                <button role="menuitem" type="button" data-wbc-actie="duw-rechts" onClick={() => menuActie('duwRechts')}><span className="wbc-mi-icoon" aria-hidden="true">⇉</span>{T.menu.duwRechts}</button>
              </>
            )}
            <div className="wbc-menu-sectie-label">{T.menu.inhoudUitlijning}</div>
            <button role="menuitem" type="button"
              className={menuItem.config?.boxInhoudX === 'midden' && menuItem.config?.boxInhoudY === 'midden' ? 'is-actief' : ''}
              data-wbc-actie="inhoud-midden-beide" onClick={() => menuActie('inhoud-midden-beide')}>
              <span className="wbc-mi-icoon" aria-hidden="true">⊞</span>{T.menu.inhoudMiddenBeide}
            </button>
            <div className="wbc-menu-grid" data-wbc-inhoud-uitlijning-x="">
              {K.BOX_INHOUD_X.map((ix) => {
                const actief = (menuItem.config?.boxInhoudX || 'standaard') === ix;
                return (
                  <button key={`ix-${ix}`} role="menuitem" type="button" className={actief ? 'is-actief' : ''}
                    data-wbc-inhoud-x={ix} aria-checked={actief} onClick={() => menuActie(`inhoud-x:${ix}`)}>
                    {actief ? `✓ ${T.menu.inhoudX[ix]}` : T.menu.inhoudX[ix]}
                  </button>
                );
              })}
            </div>
            <div className="wbc-menu-grid" data-wbc-inhoud-uitlijning-y="">
              {K.BOX_INHOUD_Y.map((iy) => {
                const actief = (menuItem.config?.boxInhoudY || 'standaard') === iy;
                return (
                  <button key={`iy-${iy}`} role="menuitem" type="button" className={actief ? 'is-actief' : ''}
                    data-wbc-inhoud-y={iy} aria-checked={actief} onClick={() => menuActie(`inhoud-y:${iy}`)}>
                    {actief ? `✓ ${T.menu.inhoudY[iy]}` : T.menu.inhoudY[iy]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wbc-menu-paneel" data-wbc-paneel="stijl" hidden={menuTab !== 'stijl'}>
            <div className="wbc-menu-sectie-label">{T.menu.stijlThema}</div>
            <div className="wbc-stijl-chips" data-wbc-stijl-themas="">
              {K.BOX_THEMAS.map((th) => {
                const actief = (menuItem.config?.boxThema || 'standaard') === th;
                return (
                  <button key={th} role="menuitem" type="button" className={`wbc-stijl-chip${actief ? ' is-actief' : ''}`}
                    data-wbc-thema={th} aria-checked={actief} onClick={() => menuActie(`thema:${th}`)}>
                    <span className="wbc-kleur-stip" style={{ background: THEMA_KLEUR[th] }} aria-hidden="true" />
                    <span>{T.menu.themas[th]}</span>
                  </button>
                );
              })}
            </div>
            <div className="wbc-menu-sectie-label">{T.menu.stijlVulling}</div>
            <div className="wbc-menu-grid">
              {K.BOX_VULLINGEN.map((vl) => {
                const actief = (menuItem.config?.boxVulling || 'standaard') === vl;
                return (
                  <button key={vl} role="menuitem" type="button" className={actief ? 'is-actief' : ''}
                    data-wbc-vulling={vl} aria-checked={actief} onClick={() => menuActie(`vulling:${vl}`)}>
                    {actief ? `✓ ${T.menu.vullingen[vl]}` : T.menu.vullingen[vl]}
                  </button>
                );
              })}
            </div>
            <div className="wbc-menu-sectie-label">{T.menu.stijlAnimatie}</div>
            <div className="wbc-menu-grid">
              {K.BOX_ANIMATIES.map((an) => {
                const actief = (menuItem.config?.boxAnimatie || 'standaard') === an;
                return (
                  <button key={an} role="menuitem" type="button" className={actief ? 'is-actief' : ''}
                    data-wbc-animatie={an} aria-checked={actief} onClick={() => menuActie(`animatie:${an}`)}>
                    {actief ? `✓ ${T.menu.animaties[an]}` : T.menu.animaties[an]}
                  </button>
                );
              })}
            </div>
            <button role="menuitem" type="button" data-wbc-actie="stijl-herstel" onClick={() => menuActie('stijlHerstel')}><span className="wbc-mi-icoon" aria-hidden="true">↺</span>{T.menu.stijlResetEen}</button>
            <button role="menuitem" type="button" data-wbc-actie="stijl-herstel-alle" onClick={() => menuActie('stijlHerstelAlle')}><span className="wbc-mi-icoon" aria-hidden="true">⟲</span>{T.menu.stijlResetAlle}</button>
          </div>

          <div className="wbc-menu-paneel" data-wbc-paneel="groep" hidden={menuTab !== 'groep'}>
            {!menuItem.locked && (
              <>
                <button role="menuitem" type="button" data-wbc-actie="uitlijn-midden-canvas" onClick={() => menuActie('uitlijn:midden-canvas')}><span className="wbc-mi-icoon" aria-hidden="true">⌖</span>{T.menu.uitlijnMidden}</button>
                <div className="wbc-menu-grid">
                  <button role="menuitem" type="button" data-wbc-actie="uitlijn-links" onClick={() => menuActie('uitlijn:links')}><span className="wbc-mi-icoon" aria-hidden="true">⇤</span>{T.menu.uitlijnLinks}</button>
                  <button role="menuitem" type="button" data-wbc-actie="uitlijn-rechts" onClick={() => menuActie('uitlijn:rechts')}><span className="wbc-mi-icoon" aria-hidden="true">⇥</span>{T.menu.uitlijnRechts}</button>
                  <button role="menuitem" type="button" data-wbc-actie="uitlijn-boven" onClick={() => menuActie('uitlijn:boven')}><span className="wbc-mi-icoon" aria-hidden="true">⤒</span>{T.menu.uitlijnBoven}</button>
                  <button role="menuitem" type="button" data-wbc-actie="uitlijn-midden-x" onClick={() => menuActie('uitlijn:midden-x')}><span className="wbc-mi-icoon" aria-hidden="true">⫼</span>{T.menu.uitlijnHorizontaal}</button>
                  <button role="menuitem" type="button" data-wbc-actie="uitlijn-midden-y" onClick={() => menuActie('uitlijn:midden-y')}><span className="wbc-mi-icoon" aria-hidden="true">⫾</span>{T.menu.uitlijnVerticaal}</button>
                </div>
              </>
            )}
            <div className="wbc-menu-grid">
              <button role="menuitem" type="button" data-wbc-actie="voorgrond" onClick={() => menuActie('voorgrond')}><span className="wbc-mi-icoon" aria-hidden="true">⤊</span>{T.menu.voorgrond}</button>
              <button role="menuitem" type="button" data-wbc-actie="achtergrond" onClick={() => menuActie('achtergrond')}><span className="wbc-mi-icoon" aria-hidden="true">⤋</span>{T.menu.achtergrond}</button>
            </div>
            <button role="menuitem" type="button" data-wbc-actie="kies-alle" onClick={() => menuActie('kiesAlle')}><span className="wbc-mi-icoon" aria-hidden="true">☑</span>{T.menu.kiesAlle}</button>
            {aantalGekozen > 1 && (
              <>
                <button role="menuitem" type="button" data-wbc-actie="wis-selectie" onClick={() => menuActie('wisSelectie')}><span className="wbc-mi-icoon" aria-hidden="true">✕</span>{T.menu.wisSelectie}</button>
                <button role="menuitem" type="button" className="wbc-gevaar" data-wbc-actie="verwijder-selectie" onClick={() => menuActie('verwijderSelectie')}><span className="wbc-mi-icoon" aria-hidden="true">🗑</span>{T.menu.verwijderSelectie(aantalGekozen)}</button>
              </>
            )}
          </div>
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
            aria-valuetext={T.veld.hoogte(Math.round(veldHoogte))} data-tooltip={T.veld.tip} data-wbc-veld-greep=""
            onPointerDown={veldOpDown} onPointerMove={veldOpMove} onPointerUp={(e) => veldOpEinde(e)} onPointerCancel={(e) => veldOpEinde(e, true)}
            onKeyDown={veldOpToets} onBlur={() => spoelToetsen()}>
            <span className="wbc-veld-streep" aria-hidden="true" />
          </span>
          <button type="button" className="wbc-veld-passend" data-wbc-veld-passend="" aria-disabled={!legeStaart || undefined}
            data-tooltip={legeStaart ? T.veld.passendTip : T.veld.passendNiets} onClick={veldPassend}>{T.veld.passend}</button>
        </div>
      )}
      <div className="wbc-sr" aria-live="polite" aria-atomic="true">{melding}</div>
    </div>
  );
}
export default Canvas;
