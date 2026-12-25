// «?» uit het centrale register (shared/hulp-register.ts): wat / gevolg / risico, en «Для розробників» ingeklapt met de sleutel
// en het bestand. Elke optie en schakelaar van het technisch profiel en het beheer gebruikt dit (afgedwongen door
// tests/eenheid/hulp-register.test.ts).
// SNELHEID-001: het 245 KB grote register wordt pas bij het eerste aanwijzen, focussen of tikken op «?» lui geladen,
// zodat gewone pagina's geen 245 KB hulpteksten in het startpakket downloaden.
import { useEffect, useState } from 'react';
import type { HelpLagen } from '../../shared/tech-rollen';
import { routeLang } from '../canoniek-navigatie';
import Vraag from '../tech/Vraag';
import '../tech/tech.css';
import './hulp-knop.css';
import HulpTeken from './HulpTeken';

type HulpZoeker = (sleutel: string) => (HelpLagen & { bron: string }) | undefined;

let geladenHulpVan: HulpZoeker | null = null;
let registerBelofte: Promise<HulpZoeker> | null = null;

function laadHulpRegister(): Promise<HulpZoeker> {
  if (geladenHulpVan) return Promise.resolve(geladenHulpVan);
  if (!registerBelofte) {
    registerBelofte = import('../../shared/hulp-register').then((m) => {
      geladenHulpVan = m.hulpVan;
      return m.hulpVan;
    });
  }
  return registerBelofte;
}

/** meer (29.10.2026, «één (?) per kop»): [sleutel, naam uk, naam nl] van de bedieningselementen in het blok onder deze kop. Hun
 * uitleg komt als korte alinea's in dezelfde (?) — geen rij vraagtekens meer (scripts/hulp-vraagtekens-controle.mjs). */
export type HulpMeer = ReadonlyArray<readonly [string, string, string]>;

/** naam: de naam van het element van `k` zelf; dan staat ook `k` als alinea met naam (alle elementen gelijk), anders is `k` de uitleg
 * van de kop zelf en volgen de alinea's van `meer`. */
export default function HulpVraag({ k, uk, lang, label, meer, naam }: { k: string; uk?: boolean; lang?: string; label?: string; meer?: HulpMeer; naam?: readonly [string, string] }) {
  const [hulpVan, setHulpVan] = useState<HulpZoeker | null>(() => geladenHulpVan);
  const [gevraagd, setGevraagd] = useState<'geen' | 'open' | 'vast'>('geen');
  const isUk = uk ?? (lang ? lang !== 'nl' : routeLang() !== 'nl');

  useEffect(() => {
    if (hulpVan || gevraagd === 'geen') return undefined;
    let actief = true;
    void laadHulpRegister().then((fn) => {
      if (actief) setHulpVan(() => fn);
    });
    return () => {
      actief = false;
    };
  }, [hulpVan, gevraagd]);

  if (!hulpVan) {
    const ariaLabel = label ? `${isUk ? 'Пояснення' : 'Uitleg'}: ${label}` : (isUk ? 'Пояснення' : 'Uitleg');
    return (
      <span
        className='tech-vraag'
        onMouseEnter={() => setGevraagd((v) => (v === 'vast' ? 'vast' : 'open'))}
        onPointerEnter={() => setGevraagd((v) => (v === 'vast' ? 'vast' : 'open'))}
      >
        <button
          type='button'
          className='tech-vraag-knop'
          aria-expanded={false}
          aria-label={ariaLabel}
          onFocus={() => setGevraagd((v) => (v === 'vast' ? 'vast' : 'open'))}
          onClick={() => setGevraagd('vast')}
        >
          <HulpTeken />
        </button>
      </span>
    );
  }

  const h = hulpVan(k);
  if (!h) return null;
  const onderdelen = [...(naam ? [[k, naam[0], naam[1]] as const] : []), ...(meer || [])].flatMap(([s, nUk, nNl]) => {
    const o = hulpVan(s);
    return o ? [{ naam: isUk ? nUk : nNl, help: o, sleutel: s }] : [];
  });
  return (
    <Vraag
      help={naam ? { wat: ['', ''], gevolg: ['', ''], dev: h.dev } : h}
      uk={isUk}
      label={label}
      sleutel={k}
      bron={h.bron}
      devAltijd
      onderdelen={onderdelen}
      beginOpen={gevraagd !== 'geen'}
      beginVast={gevraagd === 'vast'}
    />
  );
}
