// Tekst afkappen op een WOORDGRENS in plaats van midden in een woord («Your AWS free plan is endin…», «woensda…»), met de
// volledige tekst als title bij aanwijzen (audit пошти 18.10.2026). De hoeveelheid tekst hangt af van de dichtheid
// (shared/mail-uittreksel.ts: eerst lezen van alle breedtes in één gezamenlijke requestAnimationFrame-ronde, daarna pas schrijven,
// zodat honderden rijen geen gedwongen herberekening van de opmaak veroorzaken).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { knipOpWoord, voorbeeldProfiel, type Dichtheid } from '../../shared/mail-uittreksel';
import { pasOpWoorden } from './voorbeeld-hulp';
import './voorbeeld.css';
export { pasOpWoorden };

let doek: CanvasRenderingContext2D | null | undefined;
const maat = (font: string, tekst: string) => {
  if (doek === undefined) {
    try {
      doek = document.createElement('canvas').getContext('2d');
    } catch {
      doek = null;
    }
  }
  if (!doek) return tekst.length * 7;
  doek.font = font;
  return doek.measureText(tekst).width;
};

type MeetTaak = () => (() => void) | null;
const wachtendeTaken = new Set<MeetTaak>();
let gedeeldeRaf = 0;

function voerGedeeldeMetingenUit(): void {
  gedeeldeRaf = 0;
  if (wachtendeTaken.size === 0) return;
  const taken = Array.from(wachtendeTaken);
  wachtendeTaken.clear();
  // Fase 1: uitsluitend geometrie en stijlen lezen in één enkele opmaakpas van de browser.
  const schrijfTaken: Array<() => void> = [];
  for (const taak of taken) {
    const schrijf = taak();
    if (schrijf) schrijfTaken.push(schrijf);
  }
  // Fase 2: alle berekende tekstgrenzen samen toepassen zonder tussentijdse herberekening.
  for (const schrijf of schrijfTaken) {
    schrijf();
  }
}

function planWoordKnipMeting(taak: MeetTaak): () => void {
  wachtendeTaken.add(taak);
  if (!gedeeldeRaf) {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      gedeeldeRaf = window.requestAnimationFrame(voerGedeeldeMetingenUit);
    } else {
      voerGedeeldeMetingenUit();
    }
  }
  return () => {
    wachtendeTaken.delete(taak);
  };
}

type Props = {
  tekst: string;
  dichtheid?: Dichtheid | string;
  /** Maximaal aantal tekens (anders uit het dichtheidsprofiel). */
  max?: number;
  /** Zichtbare regels (anders uit het dichtheidsprofiel). */
  regels?: number;
  /** false = alleen op tekens afkappen (voor tekst die inline naast andere tekst staat). */
  meten?: boolean;
  render?: (zichtbaar: string) => ReactNode;
  className?: string;
};

export default function WoordKnip({ tekst, dichtheid = 'normal', max, regels, meten = true, render, className = '' }: Props) {
  const profiel = voorbeeldProfiel(dichtheid);
  const r = Math.max(1, regels ?? profiel.regels);
  const volledig = useMemo(() => String(tekst ?? '').replace(/\s+/g, ' ').trim(), [tekst]);
  const basis = useMemo(() => knipOpWoord(volledig, max ?? profiel.tekens), [volledig, max, profiel.tekens]);
  const [zicht, setZicht] = useState(basis);
  const ref = useRef<HTMLSpanElement | null>(null);
  const vorigBasisRef = useRef(basis);
  if (vorigBasisRef.current !== basis) {
    vorigBasisRef.current = basis;
    if (zicht !== basis) setZicht(basis);
  }

  useEffect(() => {
    const el = ref.current;
    if (!meten || !el || typeof ResizeObserver === 'undefined') return;
    let laatsteSleutel = '';
    let gecachedFont = '';
    const meetTaak: MeetTaak = () => {
      if (!el.isConnected) return null;
      const w = el.clientWidth;
      if (!w) return null;
      const sleutel = `${w}|${r}|${basis}`;
      if (sleutel === laatsteSleutel) return null;
      laatsteSleutel = sleutel;
      if (!gecachedFont) {
        const cs = getComputedStyle(el);
        gecachedFont = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      }
      const font = gecachedFont;
      const ruimte = r === 1 ? w - 1 : w * r * 0.92;
      const nieuw = pasOpWoorden(basis, ruimte, (t) => maat(font, t));
      return () => {
        setZicht((oud) => (oud === nieuw ? oud : nieuw));
      };
    };
    let annuleer = planWoordKnipMeting(meetTaak);
    const ro = new ResizeObserver(() => {
      annuleer();
      annuleer = planWoordKnipMeting(meetTaak);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      annuleer();
    };
  }, [basis, meten, r]);

  return (
    <span
      ref={ref}
      className={`woord-knip${meten ? ' woord-knip-gemeten' : ''} ${className}`.trim()}
      data-regels={r}
      style={{ ['--woord-knip-regels' as string]: r }}
      title={volledig || undefined}
    >
      {render ? render(zicht) : zicht}
    </span>
  );
}
