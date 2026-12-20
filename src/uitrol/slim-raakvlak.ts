// Рушій точного дотику Voronoi + еліпс контакту для компактних кнопок · Voronoi / Touch-Ellipse precisie-raakvlakengine
export interface RaakDoel {
  id: string;
  rect: { left: number; top: number; right: number; bottom: number };
  prioriteit?: number;
  disabled?: boolean;
}

export interface RaakPunt {
  x: number;
  y: number;
  radiusX?: number;
  radiusY?: number;
}

export interface RaakResultaat {
  winnaarId: string;
  overlapAandeel: number;
  afstandPx: number;
  viaUitbreiding: boolean;
}

interface GenormaliseerdDoel {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  cx: number;
  cy: number;
  prioriteit: number;
  index: number;
  directAfstandSq: number;
  directAfstandPx: number;
}

const STANDAARD_MAX_STRAAL_PX = 22;
const STANDAARD_ELLIPS_STRAAL_PX = 20;
const ROOSTER_HALVE_BREEDTE = 7; // 15x15 симетрична сітка всередині еліпса · 15x15 symmetrisch rooster in ellips
const MIN_OVERLAP_DREMPEL = 0.01;
const NEGEER_INVOER_SELECTOR = 'input, textarea, select, option, label, summary, [contenteditable], [contenteditable="true"], [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [role="combobox"], [role="menuitem"], [role="link"]';
const RIJ_CONTAINER_SELECTOR = '[data-slim-rij], [role="toolbar"], .uitrol-acties, .ut-acties, .ut-pakket-knoppen, .ut-cmt-actions, .ut-cmt-hdr-acts, .ut-cmt-composer-side, .ut-page-nav, .ut-hdr-seg, .ut-p-row-head, .ut-kop-rechts, .ut-gh-kop-titel-rij, .ut-gh-keuze-balk, .ut-stroom-compact-knoppen, .ut-stroom-kop-acties, .ut-terminal-knoppen, .ut-chips, .canonical-account-anchor, .plaats-actiestapel, .canonical-topbar, nav, header, footer';

function isEindigGetal(waarde: unknown): waarde is number {
  return typeof waarde === 'number' && Number.isFinite(waarde);
}

function afstandTotRectSq(x: number, y: number, rect: Pick<GenormaliseerdDoel, 'left' | 'top' | 'right' | 'bottom'>): number {
  const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
  const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
  return dx * dx + dy * dy;
}

function afstandTotCentrumSq(x: number, y: number, doel: Pick<GenormaliseerdDoel, 'cx' | 'cy'>): number {
  const dx = x - doel.cx;
  const dy = y - doel.cy;
  return dx * dx + dy * dy;
}

function bepaalVoronoiEigenaar(
  sx: number,
  sy: number,
  kandidaten: GenormaliseerdDoel[],
  maxStraalSq: number
): GenormaliseerdDoel | null {
  let beste: GenormaliseerdDoel | null = null;
  let besteDistSq = Infinity;
  let besteCentrumSq = Infinity;

  for (let i = 0; i < kandidaten.length; i += 1) {
    const doel = kandidaten[i];
    const distSq = afstandTotRectSq(sx, sy, doel);
    if (distSq > maxStraalSq) continue;

    const vers = distSq - besteDistSq;
    if (vers < -1e-6) {
      beste = doel;
      besteDistSq = distSq;
      besteCentrumSq = afstandTotCentrumSq(sx, sy, doel);
      continue;
    }

    if (Math.abs(vers) <= 1e-6 && beste) {
      if (doel.prioriteit !== beste.prioriteit) {
        if (doel.prioriteit > beste.prioriteit) {
          beste = doel;
          besteDistSq = distSq;
          besteCentrumSq = afstandTotCentrumSq(sx, sy, doel);
        }
        continue;
      }
      const centrumSq = afstandTotCentrumSq(sx, sy, doel);
      if (centrumSq + 1e-6 < besteCentrumSq || (Math.abs(centrumSq - besteCentrumSq) <= 1e-6 && doel.index < beste.index)) {
        beste = doel;
        besteDistSq = distSq;
        besteCentrumSq = centrumSq;
      }
    }
  }

  return beste;
}

export function berekenVoronoiRaakvlak(
  punt: RaakPunt,
  doelen: RaakDoel[],
  opties?: { maxStraalPx?: number; standaardStraalPx?: number }
): RaakResultaat | null {
  if (!punt || !isEindigGetal(punt.x) || !isEindigGetal(punt.y) || !Array.isArray(doelen) || doelen.length === 0) {
    return null;
  }

  const maxStraal =
    opties?.maxStraalPx !== undefined && isEindigGetal(opties.maxStraalPx)
      ? Math.max(0, opties.maxStraalPx)
      : STANDAARD_MAX_STRAAL_PX;
  const maxStraalSq = maxStraal * maxStraal;

  const standaardStraal =
    opties?.standaardStraalPx !== undefined && isEindigGetal(opties.standaardStraalPx) && opties.standaardStraalPx > 0
      ? opties.standaardStraalPx
      : STANDAARD_ELLIPS_STRAAL_PX;

  const rx = Math.max(
    1,
    isEindigGetal(punt.radiusX) && punt.radiusX > 0 ? punt.radiusX : standaardStraal
  );
  const ry = Math.max(
    1,
    isEindigGetal(punt.radiusY) && punt.radiusY > 0 ? punt.radiusY : standaardStraal
  );

  const geldigeDoelen: GenormaliseerdDoel[] = [];
  for (let i = 0; i < doelen.length; i += 1) {
    const raw = doelen[i];
    if (!raw || raw.disabled || !raw.id || !raw.rect) continue;
    const { left, top, right, bottom } = raw.rect;
    if (!isEindigGetal(left) || !isEindigGetal(top) || !isEindigGetal(right) || !isEindigGetal(bottom)) continue;
    if (right <= left || bottom <= top) continue;

    const directAfstandSq = afstandTotRectSq(punt.x, punt.y, { left, top, right, bottom });
    geldigeDoelen.push({
      id: raw.id,
      left,
      top,
      right,
      bottom,
      cx: (left + right) * 0.5,
      cy: (top + bottom) * 0.5,
      prioriteit: isEindigGetal(raw.prioriteit) ? raw.prioriteit : 0,
      index: i,
      directAfstandSq,
      directAfstandPx: Math.sqrt(directAfstandSq),
    });
  }

  if (geldigeDoelen.length === 0) return null;

  // Жодна ціль не досягається з точки дотику в межах R · Geen doel binnen maxStraalPx bereikbaar vanaf aanraakpunt
  const bereikbareDoelen = geldigeDoelen.filter((d) => d.directAfstandSq <= maxStraalSq + 1e-6);
  if (bereikbareDoelen.length === 0) return null;

  // Якщо вимкнене розширення (R = 0), перемагає пряме влучання у прямокутник · Bij R = 0 geldt alleen directe treffer
  if (maxStraal === 0) {
    const direct = bereikbareDoelen.slice().sort((a, b) => {
      if (a.prioriteit !== b.prioriteit) return b.prioriteit - a.prioriteit;
      return afstandTotCentrumSq(punt.x, punt.y, a) - afstandTotCentrumSq(punt.x, punt.y, b) || a.index - b.index;
    })[0];
    return direct
      ? {
          winnaarId: direct.id,
          overlapAandeel: 1,
          afstandPx: 0,
          viaUitbreiding: false,
        }
      : null;
  }

  // Підрахунок перекриття еліпса контакту з комірками Вороного 50/50 · Overlap tussen contactellips en 50/50 Voronoi-cellen
  const trefferTelling = new Map<string, number>();
  let totaalEllipsPunten = 0;
  const norm = ROOSTER_HALVE_BREEDTE + 0.5;

  for (let gy = -ROOSTER_HALVE_BREEDTE; gy <= ROOSTER_HALVE_BREEDTE; gy += 1) {
    const ny = gy / norm;
    const nySq = ny * ny;
    for (let gx = -ROOSTER_HALVE_BREEDTE; gx <= ROOSTER_HALVE_BREEDTE; gx += 1) {
      const nx = gx / norm;
      if (nx * nx + nySq > 1) continue;
      totaalEllipsPunten += 1;

      const sx = punt.x + nx * rx;
      const sy = punt.y + ny * ry;
      const eigenaar = bepaalVoronoiEigenaar(sx, sy, geldigeDoelen, maxStraalSq);
      if (eigenaar && eigenaar.directAfstandSq <= maxStraalSq + 1e-6) {
        trefferTelling.set(eigenaar.id, (trefferTelling.get(eigenaar.id) || 0) + 1);
      }
    }
  }

  if (totaalEllipsPunten === 0) return null;

  let winnaar: GenormaliseerdDoel | null = null;
  let besteOverlap = 0;

  for (let i = 0; i < bereikbareDoelen.length; i += 1) {
    const doel = bereikbareDoelen[i];
    const telling = trefferTelling.get(doel.id) || 0;
    const overlap = telling / totaalEllipsPunten;
    if (overlap < MIN_OVERLAP_DREMPEL) continue;

    if (!winnaar) {
      winnaar = doel;
      besteOverlap = overlap;
      continue;
    }

    const overlapVerschil = overlap - besteOverlap;
    if (overlapVerschil > 1e-6) {
      winnaar = doel;
      besteOverlap = overlap;
      continue;
    }

    if (Math.abs(overlapVerschil) <= 1e-6) {
      // Нічия за перекриттям -> точніша відстань -> пріоритет -> ближче до центру · Gelijkspel: kortere afstand -> prioriteit -> dichter bij centrum
      const distDiff = doel.directAfstandPx - winnaar.directAfstandPx;
      if (distDiff < -1e-6) {
        winnaar = doel;
        besteOverlap = overlap;
      } else if (Math.abs(distDiff) <= 1e-6) {
        if (doel.prioriteit !== winnaar.prioriteit) {
          if (doel.prioriteit > winnaar.prioriteit) {
            winnaar = doel;
            besteOverlap = overlap;
          }
        } else {
          const doelCentrum = afstandTotCentrumSq(punt.x, punt.y, doel);
          const winCentrum = afstandTotCentrumSq(punt.x, punt.y, winnaar);
          if (doelCentrum + 1e-6 < winCentrum || (Math.abs(doelCentrum - winCentrum) <= 1e-6 && doel.index < winnaar.index)) {
            winnaar = doel;
            besteOverlap = overlap;
          }
        }
      }
    }
  }

  if (!winnaar) return null;

  return {
    winnaarId: winnaar.id,
    overlapAandeel: Number(besteOverlap.toFixed(4)),
    afstandPx: Number(winnaar.directAfstandPx.toFixed(2)),
    viaUitbreiding: winnaar.directAfstandPx > 0,
  };
}

function isElementUitgeschakeld(el: Element): boolean {
  if ('disabled' in el && Boolean((el as HTMLButtonElement).disabled)) return true;
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if (el.closest('[hidden], [inert]')) return true;
  return false;
}

function isElementZichtbaarEnKlikbaar(el: HTMLElement): boolean {
  if (isElementUitgeschakeld(el)) return false;
  if (typeof getComputedStyle === 'function') {
    const stijl = getComputedStyle(el);
    if (stijl.display === 'none' || stijl.visibility === 'hidden' || stijl.pointerEvents === 'none') {
      return false;
    }
  }
  const rect = el.getBoundingClientRect();
  return Boolean(rect && rect.width > 0 && rect.height > 0);
}

function isInvoerElement(target: Element): boolean {
  if (target.closest(NEGEER_INVOER_SELECTOR)) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

function verzamelRijDoelen(
  container: HTMLElement,
  target: Element,
  selector: string,
  maxStraalPx: number
): { doelen: RaakDoel[]; elementen: Map<string, HTMLElement> } {
  const rij = target.closest(RIJ_CONTAINER_SELECTOR);
  const zoekBasis = rij && container.contains(rij) ? rij : container;
  const lijst = Array.from(zoekBasis.querySelectorAll<HTMLElement>(selector));
  const bronLijst = lijst.length > 0 || zoekBasis === container ? lijst : Array.from(container.querySelectorAll<HTMLElement>(selector));

  const doelen: RaakDoel[] = [];
  const elementen = new Map<string, HTMLElement>();

  const voegKandidaatToe = (el: HTMLElement, index: number, prefix: string) => {
    if (!isElementZichtbaarEnKlikbaar(el)) return;
    const rect = el.getBoundingClientRect();
    const id = el.dataset.slimDoel || el.id || `${prefix}-${index}`;
    const uniekeId = elementen.has(id) ? `${id}#${index}` : id;
    const prioriteitAttr = Number(el.dataset.slimPrioriteit);

    elementen.set(uniekeId, el);
    doelen.push({
      id: uniekeId,
      rect: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      },
      prioriteit: Number.isFinite(prioriteitAttr) ? prioriteitAttr : 0,
      disabled: false,
    });
  };

  for (let i = 0; i < bronLijst.length; i += 1) {
    voegKandidaatToe(bronLijst[i], i, 'slim-doel');
  }

  // Fallback до всіх видимих кандидатів контейнера, якщо вузький rij не дав цілей у межах R · Val terug op hele container indien nodig
  if (doelen.length === 0 && zoekBasis !== container && maxStraalPx > 0) {
    const alle = Array.from(container.querySelectorAll<HTMLElement>(selector));
    for (let i = 0; i < alle.length; i += 1) {
      voegKandidaatToe(alle[i], i, 'slim-doel-alle');
    }
  }

  return { doelen, elementen };
}

export function koppelSlimRaakvlak(
  container: HTMLElement,
  opties?: { selector?: string; maxStraalPx?: number }
): () => void {
  if (!container || typeof container.addEventListener !== 'function') {
    return () => {};
  }

  const selector = opties?.selector?.trim() || '[data-slim-doel], button:not(:disabled), a[href]';
  const maxStraalPx =
    opties?.maxStraalPx !== undefined && isEindigGetal(opties.maxStraalPx)
      ? Math.max(0, opties.maxStraalPx)
      : STANDAARD_MAX_STRAAL_PX;

  let laatsteAanraking: { x: number; y: number; rx: number; ry: number; tijd: number } | null = null;
  let isHerleidend = false;

  const bewaarTouch = (event: TouchEvent) => {
    const touch = event.changedTouches && event.changedTouches[0];
    if (!touch) return;
    const nu = Date.now();
    const rx = isEindigGetal(touch.radiusX) && touch.radiusX > 0 ? touch.radiusX : 0;
    const ry = isEindigGetal(touch.radiusY) && touch.radiusY > 0 ? touch.radiusY : 0;
    const zelfdeTik =
      laatsteAanraking &&
      nu - laatsteAanraking.tijd <= 800 &&
      Math.hypot(touch.clientX - laatsteAanraking.x, touch.clientY - laatsteAanraking.y) <= 32;
    laatsteAanraking = {
      x: touch.clientX,
      y: touch.clientY,
      rx: rx > 0 ? rx : zelfdeTik ? laatsteAanraking!.rx : 0,
      ry: ry > 0 ? ry : zelfdeTik ? laatsteAanraking!.ry : 0,
      tijd: nu,
    };
  };

  const bewaarPointer = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    const nu = Date.now();
    const rx = isEindigGetal(event.width) && event.width > 2 ? event.width * 0.5 : 0;
    const ry = isEindigGetal(event.height) && event.height > 2 ? event.height * 0.5 : 0;
    const zelfdeTik =
      laatsteAanraking &&
      nu - laatsteAanraking.tijd <= 800 &&
      Math.hypot(event.clientX - laatsteAanraking.x, event.clientY - laatsteAanraking.y) <= 32;
    laatsteAanraking = {
      x: event.clientX,
      y: event.clientY,
      rx: rx > 0 ? rx : zelfdeTik ? laatsteAanraking!.rx : 0,
      ry: ry > 0 ? ry : zelfdeTik ? laatsteAanraking!.ry : 0,
      tijd: nu,
    };
  };

  const heeftSelectie = () => {
    if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return false;
    const sel = window.getSelection();
    return Boolean(sel && !sel.isCollapsed && String(sel).trim().length > 0);
  };

  const verwerkKlik = (event: MouseEvent) => {
    if (isHerleidend || event.defaultPrevented) return;
    if (!(event.target instanceof Element)) return;
    const target = event.target;

    // Не перехоплюємо текстові поля, підписи, активне виділення тексту чи прямо натиснуті цільові кнопки · Sla invoervelden, selecties en directe doelklikken over
    if (heeftSelectie()) return;
    if (target.closest(selector)) return;
    if (isInvoerElement(target)) return;
    if (target.closest('button:disabled, [aria-disabled="true"]')) return;

    const nu = Date.now();
    const geldigeAanraking =
      laatsteAanraking &&
      nu - laatsteAanraking.tijd <= 1200 &&
      Math.hypot(event.clientX - laatsteAanraking.x, event.clientY - laatsteAanraking.y) <= 28
        ? laatsteAanraking
        : null;

    if (event.clientX === 0 && event.clientY === 0 && !geldigeAanraking) return;

    const punt: RaakPunt = {
      x: geldigeAanraking && event.clientX === 0 ? geldigeAanraking.x : event.clientX,
      y: geldigeAanraking && event.clientY === 0 ? geldigeAanraking.y : event.clientY,
      radiusX: geldigeAanraking?.rx,
      radiusY: geldigeAanraking?.ry,
    };

    const { doelen, elementen } = verzamelRijDoelen(container, target, selector, maxStraalPx);
    if (doelen.length === 0) return;

    const resultaat = berekenVoronoiRaakvlak(punt, doelen, { maxStraalPx });
    if (!resultaat) return;

    const winnaarEl = elementen.get(resultaat.winnaarId);
    if (!winnaarEl || !container.contains(winnaarEl) || isElementUitgeschakeld(winnaarEl)) return;

    event.preventDefault();
    event.stopPropagation();

    isHerleidend = true;
    try {
      winnaarEl.click();
    } finally {
      isHerleidend = false;
    }
  };

  container.addEventListener('touchstart', bewaarTouch, { passive: true, capture: true });
  container.addEventListener('touchend', bewaarTouch, { passive: true, capture: true });
  container.addEventListener('pointerdown', bewaarPointer, { passive: true, capture: true });
  container.addEventListener('click', verwerkKlik, { capture: true });

  return () => {
    container.removeEventListener('touchstart', bewaarTouch, { capture: true });
    container.removeEventListener('touchend', bewaarTouch, { capture: true });
    container.removeEventListener('pointerdown', bewaarPointer, { capture: true });
    container.removeEventListener('click', verwerkKlik, { capture: true });
  };
}
