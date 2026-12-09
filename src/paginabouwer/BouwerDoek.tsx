// Paginabouwer — interactief visueel doek (canvas) met slepen, 8 formaatgrepen,
// magneetlijnen (8px drempel), adaptieve containers, dubbelklik-tekstbewerking,
// live CMS-herhaler en zandbakvensters.
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Globe, Lock, Plus, Sparkles, Trash2, Unlock } from 'lucide-react';
import {
  PAGINABOUWER_APPARAAT_BREEDTE,
  isVeiligeKleur,
  isVeiligeUrl,
  type BladBoom,
  type BouwerApparaat,
  type BouwerKleurVlak,
  type BouwerKnoop,
  type BouwerStijl,
  type SiteThema,
} from '../../shared/paginabouwer-model';
import type { BouwerTaal } from '../../shared/paginabouwer-sjablonen';
import type { PaginabouwerCollectieRij, PaginabouwerGegevenRij } from './paginabouwer-klant';
import ZandbakVenster from './ZandbakVenster';

const tr = (taal: BouwerTaal, uk: string, nl: string) => (taal === 'uk' ? uk : nl);

type Greep = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const GREPEN: readonly Greep[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MAGNEET_DREMPEL = 8;

const SCHADUW_CSS: Record<string, string> = {
  geen: 'none',
  licht: '0 2px 8px rgba(15, 23, 42, 0.08)',
  middel: '0 8px 24px rgba(15, 23, 42, 0.12)',
  diep: '0 18px 42px rgba(15, 23, 42, 0.18)',
};

const UITLIJNING_CSS: Record<string, string> = {
  start: 'flex-start',
  midden: 'center',
  eind: 'flex-end',
  uitgerekt: 'stretch',
};

const VERDELING_CSS: Record<string, string> = {
  start: 'flex-start',
  midden: 'center',
  eind: 'flex-end',
  tussen: 'space-between',
};

function kleurVlakNaarCss(vlak?: string | BouwerKleurVlak): string | undefined {
  if (!vlak) return undefined;
  if (typeof vlak === 'string') return isVeiligeKleur(vlak) ? vlak : undefined;
  if (vlak.soort === 'effen' && isVeiligeKleur(vlak.kleur)) return vlak.kleur;
  if (vlak.soort === 'verloop' && isVeiligeKleur(vlak.van) && isVeiligeKleur(vlak.naar)) {
    return `linear-gradient(${Math.round(vlak.hoek)}deg, ${vlak.van}, ${vlak.naar})`;
  }
  return undefined;
}

function effectieveStijl(knoop: BouwerKnoop, apparaat: BouwerApparaat): { verborgen: boolean; stijl: BouwerStijl } {
  const ov = knoop.perApparaat?.[apparaat];
  const verborgen = ov?.verborgen !== undefined ? ov.verborgen : Boolean(knoop.verborgen);
  const stijl: BouwerStijl = ov?.stijl ? { ...knoop.stijl, ...ov.stijl } : { ...knoop.stijl };
  return { verborgen, stijl };
}

function stijlNaarCss(s: BouwerStijl, thema: SiteThema, voorvertoning: boolean, verborgen: boolean): CSSProperties {
  const out: CSSProperties = {};
  if (s.x !== undefined || s.y !== undefined) {
    out.position = 'relative';
    if (s.x !== undefined) out.left = `${s.x}px`;
    if (s.y !== undefined) out.top = `${s.y}px`;
  }
  if (s.breedte !== undefined) {
    out.width = `${s.breedte}px`;
    out.maxWidth = '100%';
  }
  if (s.hoogte !== undefined) out.height = `${s.hoogte}px`;
  if (s.minHoogte !== undefined) out.minHeight = `${s.minHoogte}px`;
  if (s.z !== undefined) out.zIndex = s.z;

  if (s.indeling === 'rij') {
    out.display = 'flex';
    out.flexDirection = 'row';
    out.flexWrap = 'wrap';
  } else if (s.indeling === 'kolom') {
    out.display = 'flex';
    out.flexDirection = 'column';
  } else if (s.indeling === 'raster') {
    const kol = Math.max(1, Math.min(12, s.kolommen ?? 3));
    out.display = 'grid';
    out.gridTemplateColumns = `repeat(${kol}, minmax(0, 1fr))`;
  }

  if (s.gat !== undefined) out.gap = `${s.gat}px`;
  if (s.uitlijning) out.alignItems = UITLIJNING_CSS[s.uitlijning];
  if (s.verdeling) out.justifyContent = VERDELING_CSS[s.verdeling];
  if (s.opvulling) out.padding = s.opvulling.map((n) => `${n}px`).join(' ');
  if (s.marge) out.margin = s.marge.map((n) => `${n}px`).join(' ');

  const bg = kleurVlakNaarCss(s.achtergrond);
  if (bg) out.background = bg;
  if (s.dekking !== undefined) out.opacity = s.dekking;
  if (s.kleur && isVeiligeKleur(s.kleur)) out.color = s.kleur;
  if (s.lettertype) out.fontFamily = s.lettertype;
  else out.fontFamily = thema.tekstFont;
  if (s.tekstgrootte !== undefined) out.fontSize = `${s.tekstgrootte}px`;
  if (s.lettergewicht !== undefined) out.fontWeight = s.lettergewicht;
  if (s.regelhoogte !== undefined) out.lineHeight = s.regelhoogte;
  if (s.letterafstand !== undefined) out.letterSpacing = `${s.letterafstand}px`;
  if (s.tekstUitlijning) {
    out.textAlign = s.tekstUitlijning === 'midden' ? 'center' : s.tekstUitlijning === 'rechts' ? 'right' : 'left';
  }
  if (s.straal !== undefined) out.borderRadius = `${s.straal}px`;
  if (s.randBreedte && s.randBreedte > 0) {
    const randKleur = s.randKleur && isVeiligeKleur(s.randKleur) ? s.randKleur : '#cbd5e1';
    out.border = `${s.randBreedte}px ${s.randStijl ?? 'solid'} ${randKleur}`;
  }
  if (s.schaduw && SCHADUW_CSS[s.schaduw]) out.boxShadow = SCHADUW_CSS[s.schaduw];

  if (verborgen && voorvertoning) out.display = 'none';
  return out;
}

function vervangCmsVelden(tekst: string, rij: Record<string, unknown>): string {
  return tekst.replace(/\{\{\s*([a-zA-Z0-9_-]{1,40})\s*\}\}/g, (_, k: string) => {
    if (!Object.prototype.hasOwnProperty.call(rij, k)) return '';
    const val = rij[k];
    return val === undefined || val === null ? '' : String(val);
  });
}

function pasRijToeOpKnoop(knoop: BouwerKnoop, rij: Record<string, unknown>): BouwerKnoop {
  return {
    ...knoop,
    inhoud: {
      ...knoop.inhoud,
      ...(typeof knoop.inhoud.tekst === 'string' ? { tekst: vervangCmsVelden(knoop.inhoud.tekst, rij) } : {}),
      ...(typeof knoop.inhoud.label === 'string' ? { label: vervangCmsVelden(knoop.inhoud.label, rij) } : {}),
      ...(typeof knoop.inhoud.prijs === 'string' ? { prijs: vervangCmsVelden(knoop.inhoud.prijs, rij) } : {}),
    },
    ...(knoop.kinderen ? { kinderen: knoop.kinderen.map((k) => pasRijToeOpKnoop(k, rij)) } : {}),
  };
}

export interface BouwerDoekProps {
  taal: BouwerTaal;
  boom: BladBoom;
  thema: SiteThema;
  apparaat: BouwerApparaat;
  zoom: number;
  geselecteerdId: string | null;
  voorvertoning: boolean;
  magBewerken: boolean;
  collecties: PaginabouwerCollectieRij[];
  gegevens: PaginabouwerGegevenRij[];
  onSelecteer: (knoopId: string | null) => void;
  onPatchStijl: (knoopId: string, stijlPatch: Partial<BouwerStijl>, commit?: boolean) => void;
  onPatchTekstInhoud: (knoopId: string, veld: 'tekst' | 'label', waarde: string) => void;
  onDupliceer: (knoopId: string) => void;
  onVerplaats: (knoopId: string, richting: -1 | 1) => void;
  onToggleVergrendel: (knoopId: string) => void;
  onVerwijder: (knoopId: string) => void;
  onVoegEersteSectieToe: () => void;
  toonLeidraden?: boolean;
  actiefBladTitel?: string;
  siteSlug?: string;
  eigenDomein?: string | null;
  onOpenPublicatie?: () => void;
  onOpenAiVoorKnoop?: (knoopId: string) => void;
  onVoegSectieNa?: (wortelId: string) => void;
}

export default function BouwerDoek({
  taal,
  boom,
  thema,
  apparaat,
  zoom,
  geselecteerdId,
  voorvertoning,
  magBewerken,
  collecties,
  gegevens,
  onSelecteer,
  onPatchStijl,
  onPatchTekstInhoud,
  onDupliceer,
  onVerplaats,
  onToggleVergrendel,
  onVerwijder,
  onVoegEersteSectieToe,
  toonLeidraden = false,
  actiefBladTitel,
  siteSlug,
  eigenDomein,
  onOpenPublicatie,
  onOpenAiVoorKnoop,
  onVoegSectieNa,
}: BouwerDoekProps) {
  const doekRef = useRef<HTMLDivElement>(null);
  const [inlijnBewerk, setInlijnBewerk] = useState<{ id: string; veld: 'tekst' | 'label'; waarde: string } | null>(null);
  const [magneetX, setMagneetX] = useState<number | null>(null);
  const [magneetY, setMagneetY] = useState<number | null>(null);

  const canvasBreedte = PAGINABOUWER_APPARAAT_BREEDTE[apparaat];
  const schaal = Math.max(0.5, Math.min(1.5, zoom / 100));

  const parentMap = useMemo(() => {
    const map = new Map<string, string>();
    const loop = (lijst: BouwerKnoop[], ouderId?: string) => {
      for (const k of lijst) {
        if (ouderId) map.set(k.id, ouderId);
        if (k.kinderen?.length) loop(k.kinderen, k.id);
      }
    };
    loop(boom.wortels);
    return map;
  }, [boom.wortels]);

  const cmsPerSlug = useMemo(() => {
    const map: Record<string, Array<Record<string, unknown>>> = {};
    const slugById = new Map(collecties.map((c) => [c.id, c.slug]));
    for (const g of gegevens) {
      const slug = slugById.get(g.collectieId);
      if (!slug) continue;
      if (!map[slug]) map[slug] = [];
      map[slug].push(g.waarden);
    }
    return map;
  }, [collecties, gegevens]);

  const startSleep = (
    e: ReactPointerEvent<HTMLElement>,
    knoop: BouwerKnoop,
    soortGebaar: 'verplaats' | Greep,
  ) => {
    if (voorvertoning || !magBewerken || knoop.vergrendeld) return;
    e.stopPropagation();
    const target = e.currentTarget;
    const rectEl = doekRef.current?.querySelector<HTMLElement>(`[data-pb-knoop="${knoop.id}"]`);
    const doekRect = doekRef.current?.getBoundingClientRect();
    const knoopRect = rectEl?.getBoundingClientRect();

    const { stijl } = effectieveStijl(knoop, apparaat);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = stijl.x ?? 0;
    const origY = stijl.y ?? 0;
    const origW = stijl.breedte ?? (knoopRect && doekRect ? Math.round(knoopRect.width / schaal) : 280);
    const origH = stijl.hoogte ?? (knoopRect && doekRect ? Math.round(knoopRect.height / schaal) : 80);

    // Verzamel referentiepunten van het doek en zusterknopen voor magneetlijnen
    const xAnkers = [0, Math.round(canvasBreedte / 2), canvasBreedte];
    const yAnkers = [0, 300, 600];
    if (doekRect && doekRef.current) {
      doekRef.current.querySelectorAll<HTMLElement>('[data-pb-knoop]').forEach((el) => {
        if (el.dataset.pbKnoop === knoop.id) return;
        const r = el.getBoundingClientRect();
        const lx = Math.round((r.left - doekRect.left) / schaal);
        const rx = Math.round((r.right - doekRect.left) / schaal);
        const cx = Math.round((lx + rx) / 2);
        const ty = Math.round((r.top - doekRect.top) / schaal);
        const by = Math.round((r.bottom - doekRect.top) / schaal);
        xAnkers.push(lx, cx, rx);
        yAnkers.push(ty, by);
      });
    }

    let laatstePatch: Partial<BouwerStijl> | null = null;
    target.setPointerCapture?.(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const dx = Math.round((ev.clientX - startX) / schaal);
      const dy = Math.round((ev.clientY - startY) / schaal);
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && !laatstePatch) return;

      if (soortGebaar === 'verplaats') {
        let nx = origX + dx;
        let ny = origY + dy;
        let snapX: number | null = null;
        let snapY: number | null = null;

        if (doekRect && knoopRect) {
          const basisLinks = Math.round((knoopRect.left - doekRect.left) / schaal) - origX;
          const basisTop = Math.round((knoopRect.top - doekRect.top) / schaal) - origY;
          const linkerRand = basisLinks + nx;
          const middenX = linkerRand + Math.round(origW / 2);
          for (const ax of xAnkers) {
            if (Math.abs(linkerRand - ax) <= MAGNEET_DREMPEL) {
              nx = ax - basisLinks;
              snapX = ax;
              break;
            }
            if (Math.abs(middenX - ax) <= MAGNEET_DREMPEL) {
              nx = ax - Math.round(origW / 2) - basisLinks;
              snapX = ax;
              break;
            }
          }
          const bovenRand = basisTop + ny;
          for (const ay of yAnkers) {
            if (Math.abs(bovenRand - ay) <= MAGNEET_DREMPEL) {
              ny = ay - basisTop;
              snapY = ay;
              break;
            }
          }
        }

        setMagneetX(snapX);
        setMagneetY(snapY);
        laatstePatch = { x: nx, y: ny };
        onPatchStijl(knoop.id, laatstePatch, false);
        return;
      }

      let nx = origX;
      let ny = origY;
      let nw = origW;
      let nh = origH;

      if (soortGebaar.includes('e')) nw = Math.max(32, origW + dx);
      if (soortGebaar.includes('s')) nh = Math.max(24, origH + dy);
      if (soortGebaar.includes('w')) {
        const candW = Math.max(32, origW - dx);
        nx = origX + (origW - candW);
        nw = candW;
      }
      if (soortGebaar.includes('n')) {
        const candH = Math.max(24, origH - dy);
        ny = origY + (origH - candH);
        nh = candH;
      }

      laatstePatch = {
        ...(nx !== origX ? { x: nx } : {}),
        ...(ny !== origY ? { y: ny } : {}),
        breedte: nw,
        hoogte: nh,
      };
      onPatchStijl(knoop.id, laatstePatch, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setMagneetX(null);
      setMagneetY(null);
      if (laatstePatch) {
        onPatchStijl(knoop.id, laatstePatch, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const renderInhoud = (knoop: BouwerKnoop, stijl: BouwerStijl) => {
    const bewerktDit = inlijnBewerk && inlijnBewerk.id === knoop.id;
    const kinderen = (knoop.kinderen ?? []).map((k) => renderKnoop(k));

    if (werktMetInlijn(knoop.soort) && bewerktDit && inlijnBewerk) {
      return (
        <input
          className="pb-inlijn-invoer"
          autoFocus
          value={inlijnBewerk.waarde}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setInlijnBewerk({ ...inlijnBewerk, waarde: e.target.value })}
          onBlur={() => {
            onPatchTekstInhoud(knoop.id, inlijnBewerk.veld, inlijnBewerk.waarde);
            setInlijnBewerk(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              onPatchTekstInhoud(knoop.id, inlijnBewerk.veld, inlijnBewerk.waarde);
              setInlijnBewerk(null);
            } else if (e.key === 'Escape') {
              setInlijnBewerk(null);
            }
          }}
        />
      );
    }

    switch (knoop.soort) {
      case 'kop': {
        const niv = knoop.inhoud.kopNiveau ?? 2;
        const txt = knoop.inhoud.tekst ?? knoop.inhoud.label ?? '';
        if (niv === 1) return <h1 style={{ margin: 0, fontFamily: thema.kopFont }}>{txt}</h1>;
        if (niv === 3) return <h3 style={{ margin: 0, fontFamily: thema.kopFont }}>{txt}</h3>;
        if (niv === 4) return <h4 style={{ margin: 0, fontFamily: thema.kopFont }}>{txt}</h4>;
        return <h2 style={{ margin: 0, fontFamily: thema.kopFont }}>{txt}</h2>;
      }
      case 'tekst':
        return <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{knoop.inhoud.tekst ?? ''}</p>;
      case 'knop':
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
            {knoop.inhoud.label ?? knoop.inhoud.tekst ?? tr(taal, 'Кнопка', 'Knop')}
          </span>
        );
      case 'afbeelding': {
        const src = knoop.inhoud.url && isVeiligeUrl(knoop.inhoud.url, true) ? knoop.inhoud.url : '';
        if (!src) {
          return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: stijl.hoogte ?? 180, color: thema.gedempt }}>
              {knoop.inhoud.alt || tr(taal, 'Вкажіть URL зображення в інспекторі', 'Geef een afbeeldings-URL op in de inspector')}
            </div>
          );
        }
        return (
          <img
            src={src}
            alt={knoop.inhoud.alt ?? ''}
            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: `${stijl.straal ?? 0}px`, display: 'block' }}
          />
        );
      }
      case 'vorm':
        return (
          <div
            style={{
              width: '100%',
              height: '100%',
              minHeight: stijl.hoogte ?? 120,
              borderRadius: knoop.inhoud.vorm === 'cirkel' ? '50%' : knoop.inhoud.vorm === 'pil' ? '999px' : undefined,
            }}
          />
        );
      case 'scheider':
        return <hr style={{ border: 0, borderTop: `${stijl.randBreedte ?? 1}px solid ${stijl.randKleur ?? '#cbd5e1'}`, width: '100%', margin: 0 }} />;
      case 'kaart':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {knoop.inhoud.label ? <strong style={{ fontSize: '1.05em' }}>{knoop.inhoud.label}</strong> : null}
            {knoop.inhoud.prijs ? <div style={{ fontWeight: 800, color: thema.primair }}>{knoop.inhoud.prijs}</div> : null}
            {knoop.inhoud.tekst ? <p style={{ margin: 0, opacity: 0.88 }}>{knoop.inhoud.tekst}</p> : null}
            {kinderen}
          </div>
        );
      case 'navigatie':
        return (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px', width: '100%' }}>
            <strong>{knoop.inhoud.label ?? tr(taal, 'Бренд', 'Merk')}</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' }}>
              {(knoop.inhoud.items ?? []).map((it) => (
                <span key={it.id}>{it.titel}</span>
              ))}
              {knoop.inhoud.knopTekst ? (
                <span style={{ background: thema.primair, color: '#fff', padding: '6px 14px', borderRadius: `${thema.basisStraal}px`, fontWeight: 600 }}>
                  {knoop.inhoud.knopTekst}
                </span>
              ) : null}
            </div>
          </div>
        );
      case 'accordeon':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {(knoop.inhoud.items ?? []).map((it) => (
              <details key={it.id} style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 12px' }}>
                <summary style={{ fontWeight: 600, cursor: 'pointer' }}>{it.titel}</summary>
                <p style={{ margin: '6px 0 0' }}>{it.tekst}</p>
              </details>
            ))}
          </div>
        );
      case 'prijzen':
        return (
          <>
            {(knoop.inhoud.items ?? []).map((it) => (
              <div
                key={it.id}
                style={{
                  background: thema.oppervlak,
                  border: it.uitgelicht ? `2px solid ${thema.primair}` : '1px solid #cbd5e1',
                  borderRadius: `${thema.basisStraal}px`,
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <strong>{it.titel}</strong>
                <div style={{ fontSize: '22px', fontWeight: 800, color: thema.primair }}>{it.prijs}</div>
                <p style={{ margin: 0, fontSize: '14px' }}>{it.tekst}</p>
                {(it.kenmerken ?? []).length ? (
                  <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '13px' }}>
                    {(it.kenmerken ?? []).map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </>
        );
      case 'formulier':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {(knoop.inhoud.velden ?? []).map((v) => (
              <label key={v.sleutel} style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '13px' }}>
                <span>{v.label}</span>
                {v.soort === 'lang_tekst' ? (
                  <textarea rows={2} readOnly placeholder={v.label} style={{ padding: '6px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                ) : (
                  <input type="text" readOnly placeholder={v.label} style={{ padding: '6px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                )}
              </label>
            ))}
            <span
              style={{
                display: 'inline-block',
                alignSelf: 'flex-start',
                background: thema.primair,
                color: '#fff',
                padding: '8px 16px',
                borderRadius: `${thema.basisStraal}px`,
                fontWeight: 600,
              }}
            >
              {knoop.inhoud.knopTekst ?? tr(taal, 'Надіслати', 'Versturen')}
            </span>
          </div>
        );
      case 'herhaler': {
        const slug = knoop.cmsKoppeling?.collectieSlug ?? '';
        const rijen = slug ? cmsPerSlug[slug] ?? [] : [];
        const limiet = knoop.cmsKoppeling?.limiet ?? 12;
        const sjabloon = knoop.kinderen ?? [];
        if (!rijen.length || !sjabloon.length) {
          return (
            <>
              <div style={{ gridColumn: '1 / -1', fontSize: '13px', opacity: 0.75 }}>
                {knoop.inhoud.tekst || tr(taal, 'Повторювач CMS (поки без записів)', 'CMS-herhaler (nog geen rijen)')}
              </div>
              {kinderen}
            </>
          );
        }
        return (
          <>
            {rijen.slice(0, limiet).map((rij, idx) =>
              sjabloon.map((sj) => {
                const gevuld = pasRijToeOpKnoop(sj, rij);
                return (
                  <div key={`${sj.id}-${idx}`} data-pb-cms-herhaald="1" style={stijlNaarCss(gevuld.stijl, thema, voorvertoning, false)}>
                    {renderInhoud(gevuld, gevuld.stijl)}
                  </div>
                );
              }),
            )}
          </>
        );
      }
      case 'zandbak': {
        const zb = knoop.inhoud.zandbak ?? { html: '', css: '', js: '', hoogte: 260, titel: 'Zandbak' };
        return (
          <ZandbakVenster
            html={zb.html}
            css={zb.css}
            js={zb.js}
            titel={zb.titel || knoop.naam || 'Interactieve module'}
            hoogte={zb.hoogte ?? 260}
          />
        );
      }
      case 'doos':
      case 'kolommen':
      default:
        return <>{kinderen}</>;
    }
  };

  const renderKnoop = (knoop: BouwerKnoop) => {
    const { verborgen, stijl } = effectieveStijl(knoop, apparaat);
    if (verborgen && voorvertoning) return null;

    const isGeselecteerd = !voorvertoning && geselecteerdId === knoop.id;
    const ouderId = parentMap.get(knoop.id) ?? null;
    const isWortelSectie = ouderId === null;
    const css = stijlNaarCss(stijl, thema, voorvertoning, verborgen);

    return (
      <div
        key={knoop.id}
        data-pb-knoop={knoop.id}
        data-pb-soort={knoop.soort}
        className={`pb-knoop-wikkel${!voorvertoning && magBewerken ? ' is-bewerkbaar' : ''}${isGeselecteerd ? ' is-geselecteerd' : ''}${verborgen ? ' is-verborgen' : ''}`}
        style={css}
        onClick={(e) => {
          if (voorvertoning) return;
          e.stopPropagation();
          onSelecteer(knoop.id);
        }}
        onPointerDown={(e) => {
          if (voorvertoning || !magBewerken || knoop.vergrendeld) return;
          // Niet slepen als er een greep of snelactie is aangeklikt
          if ((e.target as HTMLElement).closest('.pb-greep, .pb-snelacties, .pb-inlijn-invoer, .pb-sectie-tussen-rij')) return;
          onSelecteer(knoop.id);
          startSleep(e, knoop, 'verplaats');
        }}
        onDoubleClick={(e) => {
          if (voorvertoning || !magBewerken || knoop.vergrendeld) return;
          if (!werktMetInlijn(knoop.soort)) return;
          e.stopPropagation();
          const veld = knoop.soort === 'knop' ? 'label' : 'tekst';
          const waarde = knoop.soort === 'knop' ? (knoop.inhoud.label ?? '') : (knoop.inhoud.tekst ?? '');
          setInlijnBewerk({ id: knoop.id, veld, waarde });
        }}
      >
        {isGeselecteerd && magBewerken ? (
          <div className="pb-snelacties" role="toolbar" aria-label={tr(taal, 'Швидкі дії елемента', 'Snelle elementacties')}>
            {ouderId ? (
              <button
                type="button"
                className="pb-knop-pil-klein"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelecteer(ouderId);
                }}
                title={tr(taal, 'До батьківського розділу', 'Naar bovenliggende sectie')}
                data-pb-snel="ouder"
              >
                <ArrowLeft size={12} aria-hidden="true" />
                <span>{tr(taal, 'Розділ', 'Sectie')}</span>
              </button>
            ) : null}
            {onOpenAiVoorKnoop ? (
              <button
                type="button"
                className="pb-knop-pil-klein is-accent"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAiVoorKnoop(knoop.id);
                }}
                title={tr(taal, 'Запитати ШІ про цей блок', 'Vraag AI over dit blok')}
                data-pb-snel="ai"
              >
                <Sparkles size={12} aria-hidden="true" />
                <span>{tr(taal, 'ШІ', 'AI')}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="pb-ikoon-knop"
              onClick={(e) => { e.stopPropagation(); onDupliceer(knoop.id); }}
              title={tr(taal, 'Дублювати (Ctrl+D)', 'Dupliceren (Ctrl+D)')}
              data-pb-snel="dupliceer"
            >
              <Copy size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="pb-ikoon-knop"
              onClick={(e) => { e.stopPropagation(); onVerplaats(knoop.id, -1); }}
              title={tr(taal, 'Перемістити вище', 'Omhoog verplaatsen')}
              data-pb-snel="omhoog"
            >
              <ArrowUp size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="pb-ikoon-knop"
              onClick={(e) => { e.stopPropagation(); onVerplaats(knoop.id, 1); }}
              title={tr(taal, 'Перемістити нижче', 'Omlaag verplaatsen')}
              data-pb-snel="omlaag"
            >
              <ArrowDown size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="pb-ikoon-knop"
              onClick={(e) => { e.stopPropagation(); onToggleVergrendel(knoop.id); }}
              title={knoop.vergrendeld ? tr(taal, 'Розблокувати', 'Ontgrendelen') : tr(taal, 'Заблокувати', 'Vergrendelen')}
              data-pb-snel="vergrendel"
            >
              {knoop.vergrendeld ? <Unlock size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="pb-ikoon-knop"
              onClick={(e) => { e.stopPropagation(); onVerwijder(knoop.id); }}
              title={tr(taal, 'Видалити', 'Verwijderen')}
              data-pb-snel="verwijder"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {isGeselecteerd && magBewerken && !knoop.vergrendeld
          ? GREPEN.map((g) => (
              <span
                key={g}
                className={`pb-greep pb-greep-${g}`}
                data-pb-greep={g}
                onPointerDown={(e) => startSleep(e, knoop, g)}
              />
            ))
          : null}

        {renderInhoud(knoop, stijl)}

        {isWortelSectie && isGeselecteerd && magBewerken && !voorvertoning && onVoegSectieNa ? (
          <div className="pb-sectie-tussen-rij">
            <button
              type="button"
              className="pb-sectie-tussen-knop"
              onClick={(e) => {
                e.stopPropagation();
                onVoegSectieNa(knoop.id);
              }}
              data-pb-sectie-onder-toevoegen="1"
            >
              <Plus size={13} aria-hidden="true" />
              <span>{tr(taal, 'Додати розділ тут', 'Sectie hieronder toevoegen')}</span>
            </button>
            <div className="pb-segment pb-hoogte-schakelaar" role="group" aria-label={tr(taal, 'Висота розділу', 'Sectiehoogte')}>
              <button
                type="button"
                className={stijl.minHoogte === 180 ? 'is-actief' : ''}
                onClick={(e) => {
                  e.stopPropagation();
                  onPatchStijl(knoop.id, { minHoogte: 180 });
                }}
              >
                {tr(taal, 'Компакт', 'Compact')}
              </button>
              <button
                type="button"
                className={stijl.minHoogte === 360 ? 'is-actief' : ''}
                onClick={(e) => {
                  e.stopPropagation();
                  onPatchStijl(knoop.id, { minHoogte: 360 });
                }}
              >
                {tr(taal, 'Стандарт', 'Normaal')}
              </button>
              <button
                type="button"
                className={stijl.minHoogte === 620 ? 'is-actief' : ''}
                onClick={(e) => {
                  e.stopPropagation();
                  onPatchStijl(knoop.id, { minHoogte: 620 });
                }}
              >
                {tr(taal, 'Високий', 'Hoog')}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  const paginaBg = kleurVlakNaarCss(boom.achtergrond) ?? thema.achtergrond;
  const zichtbareUrl = eigenDomein || (siteSlug ? `/p/${siteSlug}` : '/p/site');

  return (
    <div
      className="pb-doek-gebied"
      onClick={() => {
        if (!voorvertoning) onSelecteer(null);
      }}
      data-pb-doek-gebied="1"
    >
      <div
        className="pb-doek-schaal-drager"
        style={{ width: `${Math.round(canvasBreedte * schaal)}px` }}
      >
        {!voorvertoning ? (
          <div className="pb-doek-vensterbalk" data-pb-vensterbalk="1" onClick={(e) => e.stopPropagation()}>
            <div className="pb-venster-knoppen" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span className="pb-venster-pagina" title={actiefBladTitel || ''}>
              {tr(taal, 'Сторінка', 'Pagina')}: <strong>{actiefBladTitel || tr(taal, 'Головна', 'Start')}</strong>
            </span>
            <span className="pb-venster-adres" title={zichtbareUrl}>
              {zichtbareUrl}
            </span>
            {onOpenPublicatie ? (
              <button
                type="button"
                className="pb-knop-pil-klein"
                onClick={onOpenPublicatie}
                data-pb-venster-domein="1"
              >
                <Globe size={12} aria-hidden="true" />
                <span>{eigenDomein ? eigenDomein : tr(taal, 'Підключити домен', 'Domein koppelen')}</span>
              </button>
            ) : null}
            <span className="pb-badge">{canvasBreedte} px</span>
          </div>
        ) : null}

        <div
          ref={doekRef}
          className="pb-doek"
          data-pb-doek="1"
          data-pb-apparaat-breedte={canvasBreedte}
          style={{
            width: `${canvasBreedte}px`,
            transform: `scale(${schaal})`,
            background: paginaBg,
            color: thema.tekst,
            fontFamily: thema.tekstFont,
          }}
        >
          {toonLeidraden && !voorvertoning ? (
            <div className="pb-leidraden-laag" data-pb-leidraden="1" aria-hidden="true">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="pb-leidraad-kol" />
              ))}
            </div>
          ) : null}

          {magneetX !== null ? (
            <div className="pb-magneet-lijn-x" style={{ left: `${magneetX}px` }} aria-hidden="true" />
          ) : null}
          {magneetY !== null ? (
            <div className="pb-magneet-lijn-y" style={{ top: `${magneetY}px` }} aria-hidden="true" />
          ) : null}

          {boom.wortels.length === 0 ? (
            <div className="pb-doek-leeg">
              <p>
                {tr(
                  taal,
                  'Ця сторінка поки порожня. Додайте готову секцію, елемент або зверніться до ШІ-майстра ліворуч.',
                  'Deze pagina is nog leeg. Voeg een kant-en-klare sectie, een element of een AI-voorstel toe vanuit het linkerpaneel.',
                )}
              </p>
              {magBewerken ? (
                <button
                  type="button"
                  className="pb-knop-primair pb-knop-klein"
                  onClick={(e) => {
                    e.stopPropagation();
                    onVoegEersteSectieToe();
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{tr(taal, 'Додати перший екран (Hero)', 'Held-sectie toevoegen')}</span>
                </button>
              ) : null}
            </div>
          ) : (
            boom.wortels.map((w) => renderKnoop(w))
          )}
        </div>
      </div>
    </div>
  );
}

function werktMetInlijn(soort: BouwerKnoop['soort']): boolean {
  return soort === 'kop' || soort === 'tekst' || soort === 'knop';
}
