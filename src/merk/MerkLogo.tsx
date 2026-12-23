// 20.10.2026: dit bestand stond in src/integraties/ en viel daarmee onder TECH_MAPPEN (shared/tech-bundels.ts). Gevolg: de chunk
// met de grote merkentabel werd naar dist/assets/tech/ geschreven en die map serveert de server ALLEEN met een geldige technische
// cookie. Een gewone gebruiker kreeg 403 en zag dus geen enkel merklogo op «Облікові записи» (klacht van de eigenaar 20.10: «немає
// поштових логотипів»). Merkvormen zijn niet technisch — ze horen bij src/merk/. Alleen de beheerpagina's blijven technisch.
// Merklogo in een tegel op de koppelingenpagina; bij een onbekend merk een monogram. Decoratief (de naam staat ernaast).
// Tekent niet meer zelf: dat doet het ene merkcomponent (src/merk/Merk.tsx). Hier blijft alleen het luie laden van de GROTE
// merkentabel (src/merk/merk-logos.ts, ±128 merken): die wordt pas opgehaald als er echt een logo nodig is. De merken die de rest van de site óók gebruikt (agents, browsers, Apple, Google, Docker, GitHub, en de merken
// die hier eerder helemaal geen embleem hadden) staan in het register en worden door <Merk> zelf opgehaald.
import { useEffect, useState } from 'react';
import Merk, { type MerkVormSoort } from './Merk';
import { isDirectOfficieel, laadMerken, merkDef, merkSleutel, type MerkDef } from './merk-register';
import { OFFICIEEL_SLEUTELS } from './officieel-sleutels';

type Tabel = Readonly<Record<string, readonly [string, string]>>;
let belofte: Promise<Tabel> | null = null;
/** De grote merkentabel (±43 kB gzip) wordt pas geladen als een niet-direct merk zichtbaar wordt; één keer per sessie. */
const laadGroot = (): Promise<Tabel> => (belofte ??= import('./merk-logos').then((m) => m.LOGOS).catch(() => { belofte = null; return {} as Tabel; }));

export default function Logo({
  id,
  naam,
  logo,
  maat = 44,
  vorm,
  className,
  zonderGebruiker,
}: {
  id: string;
  naam: string;
  logo: string;
  maat?: number;
  vorm?: MerkVormSoort;
  className?: string;
  zonderGebruiker?: boolean;
}) {
  const [tabel, setTabel] = useState<Tabel | null>(null);
  const [zichtbaar, setZichtbaar] = useState(false);

  // Het register en officiële bestanden gaan vóór de grote SVG-tabel (88 kB): enkel onbekende merken laden het extra pakket.
  const sleutel = logo ? merkSleutel(logo) : '';
  let def: MerkDef | null = sleutel ? merkDef(sleutel) : null;
  const direct = Boolean(sleutel && isDirectOfficieel(sleutel));
  const hoeftGrootNiet = Boolean(def || direct || (sleutel && OFFICIEEL_SLEUTELS.has(sleutel)));

  useEffect(() => {
    if (!zichtbaar || !sleutel || direct) return;
    if (!merkDef(sleutel)) void laadMerken();
    if (hoeftGrootNiet) return;
    let leeft = true;
    void laadGroot().then((t) => { if (leeft) setTabel(t); });
    return () => { leeft = false; };
  }, [sleutel, zichtbaar, direct, hoeftGrootNiet]);

  const hit = !def && sleutel && tabel ? (tabel[sleutel] ?? tabel[logo]) : undefined;
  if (hit) def = { naam, kleur: `#${hit[1]}`, d: hit[0] };

  return (
    <Merk
      def={def}
      merk={logo}
      naam={naam || id}
      maat={maat}
      vorm={vorm}
      className={className}
      zonderGebruiker={zonderGebruiker}
      onZichtbaar={() => setZichtbaar(true)}
    />
  );
}
