// Afstemming vNext (api/afstemming): OPRUIM-001 зафіксував єдину сторінку AfstemmingPagina без старої матриці реалізації.
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CircleCheckBig,
  GitCompareArrows,
  History,
  LayoutDashboard,
  Library,
  Plug2,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Sparkles,
} from 'lucide-react';
import type { AfstemmingSectie } from '../shared/afstemming-model';
import { canonicalNavigationUrl } from './canoniek-navigatie';
import {
  MaquetteAnkerRail,
  MaquetteHeld,
  abonneerOpenLaag,
  type MaquetteAnkerItem,
  type MaquetteHeldStatistiek,
} from './maquette-kern';
import { useIsMaquette } from './thema/gebruikThema';
import './afstemming-vnext/afstemming-maquette.css';
import './afstemming-vnext/afstemming-klassiek.css';

const Nieuw = lazy(() => import('./afstemming-vnext/AfstemmingPagina'));

const LAAG_OPEN_SELECTOR =
  ".afv-laag, .venster-achter, .venster:not([hidden]), [data-mq-laag-open='1'], dialog[open], [role='dialog'][aria-modal='true']";

type AfvStand = {
  sectie: AfstemmingSectie;
  kaarten?: number;
  aandacht?: number;
  conflicten?: number;
  kandidaten?: number;
};

const HELD_TEKSTEN = {
  uk: {
    bovenregel: 'ПРОГРАМНІ ШЛЮЗИ · ЗВІРКА ПРОДУКТУ',
    titelVoor: 'Задум, код і',
    titelCursief: 'підтверджені докази',
    beschrijving:
      'Єдиний простір звірки між ідеями власника, канонічним кодом та перевіреними свідченнями роботи продукту без припущень і самовільних схвалень.',
    primair: 'До доступу',
    secundair: 'Сховище таємниць',
    railTitelVnext: 'Розділи звірки',
    statOnderdelen: 'розділів картотеки',
    statAssen: 'незалежні осі стану',
    statBewijs: 'перевірка доказів',
  },
  nl: {
    bovenregel: 'PROGRAMMAPOORTEN · PRODUCTAFSTEMMING',
    titelVoor: 'Ontwerp, broncode en',
    titelCursief: 'bevestigd bewijs',
    beschrijving:
      'Eén afstemmingsruimte voor ideeën van de eigenaar, canonieke broncode en getoetste bewijzen van werking zonder aannames of eigenmachtige goedkeuring.',
    primair: 'Naar toegang',
    secundair: 'Geheimenkluis',
    railTitelVnext: 'Onderdelen afstemming',
    statOnderdelen: 'onderdelen',
    statAssen: 'onafhankelijke assen',
    statBewijs: 'bewijscontrole',
  },
} as const;

type Props = { lang: 'uk' | 'nl'; sourceOrigin: string; tabContext: string };
export default function AfstemmingWissel({ lang, sourceOrigin, tabContext }: Props) {
  const isMaquette = useIsMaquette();
  const [laagOpen, setLaagOpen] = useState(false);
  const [stand, setStand] = useState<AfvStand>({ sectie: 'overzicht' });

  const taal = lang === 'nl' ? 'nl' : 'uk';
  const uk = taal === 'uk';
  const teksten = HELD_TEKSTEN[taal];

  useEffect(() => {
    if (typeof document === 'undefined') {
      setLaagOpen(false);
      return;
    }
    return abonneerOpenLaag(LAAG_OPEN_SELECTOR, setLaagOpen, {
      wortel: 'beide',
      attributeFilter: ['class', 'open', 'hidden', 'aria-modal', 'data-mq-laag-open'],
      htmlAttributeFilter: ['data-mq-laag-open'],
    });
  }, []);

  useEffect(() => {
    const bijStand = (ev: Event) => {
      const d = (ev as CustomEvent<AfvStand>).detail;
      if (d?.sectie) setStand(d);
    };
    window.addEventListener('tsv:afstemming-stand', bijStand);
    window.dispatchEvent(new CustomEvent('tsv:afstemming-vraag-stand'));
    return () => window.removeEventListener('tsv:afstemming-stand', bijStand);
  }, []);

  const stuurVnextNav = useCallback(
    (payload: { sectie?: AfstemmingSectie; actie?: 'toevoegen' | 'vernieuw' | 'zoek' }) => {
      window.dispatchEvent(new CustomEvent('tsv:afstemming-nav', { detail: payload }));
    },
    [],
  );

  const ankerItems = useMemo<ReadonlyArray<MaquetteAnkerItem>>(() => {
    const aandachtTeller = (stand.aandacht || 0) + (stand.conflicten || 0);
    return [
      {
        id: 'overzicht',
        label: uk ? 'Огляд' : 'Overzicht',
        icoon: LayoutDashboard,
        badge: aandachtTeller > 0 ? aandachtTeller : undefined,
      },
      {
        id: 'kartotheek',
        label: uk ? 'Картотека' : 'Kartotheek',
        icoon: Library,
        badge: stand.kaarten || undefined,
      },
      {
        id: 'kaart-grafiek',
        label: uk ? 'Мапа зв’язків' : 'Relatiekaart',
        icoon: GitCompareArrows,
      },
      {
        id: 'controles',
        label: uk ? 'Перевірки' : 'Controles',
        icoon: CircleCheckBig,
      },
      {
        id: 'releases',
        label: uk ? 'Випуски' : 'Releases',
        icoon: Rocket,
      },
      {
        id: 'mogelijkheden',
        label: uk ? 'Можливості' : 'Mogelijkheden',
        icoon: Sparkles,
      },
      {
        id: 'geschiedenis',
        label: uk ? 'Історія' : 'Geschiedenis',
        icoon: History,
      },
      {
        id: 'bronnen',
        label: uk ? 'Джерела' : 'Bronnen',
        icoon: Plug2,
        badge: stand.kandidaten || undefined,
      },
      {
        id: 'groep-afv-acties',
        label: uk ? 'Швидкі дії' : 'Snelle acties',
        icoon: Plus,
        soort: 'groep',
        openStandaard: false,
        kiesbaar: false,
        kinderen: [
          {
            id: 'afv-actie-nieuw',
            label: uk ? 'Додати ідею' : 'Idee toevoegen',
            icoon: Plus,
            soort: 'actie',
            onActie: () => stuurVnextNav({ actie: 'toevoegen' }),
          },
          {
            id: 'afv-actie-zoek',
            label: uk ? 'Знайти картку' : 'Kaart zoeken',
            icoon: Search,
            soort: 'actie',
            onActie: () => stuurVnextNav({ actie: 'zoek' }),
          },
          {
            id: 'afv-actie-vernieuw',
            label: uk ? 'Оновити зведення' : 'Overzicht verversen',
            icoon: RefreshCw,
            soort: 'actie',
            onActie: () => stuurVnextNav({ actie: 'vernieuw' }),
          },
        ],
      },
    ];
  }, [uk, stand, stuurVnextNav]);

  const statistieken = useMemo<ReadonlyArray<MaquetteHeldStatistiek>>(
    () => [
      { waarde: stand.kaarten ?? 8, label: teksten.statOnderdelen },
      { waarde: 2, label: teksten.statAssen },
      { waarde: '1:1', label: teksten.statBewijs },
    ],
    [stand.kaarten, teksten],
  );

  const toonAnkerRail = !laagOpen;

  return (
    <div className='mq-schil afv-mq-schil' data-mq-dienst={isMaquette ? 'api' : undefined}>
      {isMaquette ? (
        <MaquetteHeld
          dienst='api'
          lang={taal}
          modus='compact'
          opslagSleutel='api-reconciliation'
          bovenregel={teksten.bovenregel}
          titelVoor={teksten.titelVoor}
          titelCursief={teksten.titelCursief}
          beschrijving={teksten.beschrijving}
          statistieken={statistieken}
          primair={{
            label: teksten.primair,
            onClick: () => location.assign(canonicalNavigationUrl('api', 'access', taal)),
          }}
          secundair={{
            label: teksten.secundair,
            onClick: () => location.assign(canonicalNavigationUrl('api', 'vault', taal)),
          }}
        />
      ) : null}
      {toonAnkerRail ? (
        <MaquetteAnkerRail
          lang={taal}
          titel={teksten.railTitelVnext}
          ondertitel='api.tarasevych.com'
          items={ankerItems}
          actief={stand.sectie}
          onKies={(id) => stuurVnextNav({ sectie: id as AfstemmingSectie })}
          opslagSleutel='api-afstemming-vnext'
        />
      ) : null}
      <Suspense fallback={<p role='status' aria-busy='true' style={{ margin: 16 }}>{uk ? 'Завантаження...' : 'Laden...'}</p>}>
        <Nieuw lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext} />
      </Suspense>
    </div>
  );
}
