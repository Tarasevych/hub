// WERKBLAD («Робочий стіл») — головна сторінка хабу (hub.*/overzicht).
// OPRUIM-001: зафіксовано єдине вільне полотно WerkbladV3 без застарілої сітки WerkbladV2;
// спільні віджети (Inhoud, KAAL, WIDGET_ICOON) залишаються тут для імпорту з WerkbladV3.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Bot, CalendarDays, CheckSquare, Clock, Cpu, FolderOpen, HardDrive, LayoutGrid, Link2, Mail, NotebookPen, Package, RefreshCw, SquareKanban, Stethoscope, Sun, Zap, type LucideIcon } from 'lucide-react';
import type { HubTabId } from '../canoniek-navigatie';
import { profielVan, useTech } from '../tech/tech-opslag';
import type { AccountRechten } from '../account-rechten';
import type { OudBlok, WerkbladWidgetId } from '../../shared/werkblad-indeling';
import { tr, type Lang, type WidgetProps } from './soorten';
import { Ai, Begroeting, SnelToegang, SnelleActies, Tip } from './onderdelen/Start';
import { Skelet } from './onderdelen/Vlak';
import './werkblad.css';
import '../hub-functioneel-blokken.css';
import { laadV3, leesEersteV3UitCache, type V3Antwoord } from './api-v3';

const WerkbladV3 = lazy(() => import('./WerkbladV3'));

const Post = lazy(() => import('./onderdelen/Post'));
const Agenda = lazy(() => import('./onderdelen/Agenda'));
const Taken = lazy(() => import('./onderdelen/Taken'));
const Bestanden = lazy(() => import('./onderdelen/Bestanden'));
const Overig = lazy(() => import('./onderdelen/Overig').then((m) => ({ default: m.ZoekRecentWidget })));
const Diensten = lazy(() => import('./onderdelen/Overig').then((m) => ({ default: m.DienstenWidget })));
const Systeem = lazy(() => import('./onderdelen/Overig').then((m) => ({ default: m.SysteemWidget })));
const Tech = lazy(() => import('./onderdelen/Overig').then((m) => ({ default: m.TechWidget })));
const OudBlokW = lazy(() => import('./onderdelen/Overig').then((m) => ({ default: m.OudBlokWidget })));
const Snelkoppeling = lazy(() => import('./onderdelen/Overig').then((m) => ({ default: m.SnelkoppelingWidget })));
const GitHubWidget = lazy(() => import('./onderdelen/GitHubOnderdeel'));

export const WIDGET_ICOON: Record<WerkbladWidgetId, LucideIcon> = {
  begroeting: Sun, 'snel-toegang': LayoutGrid, 'snelle-acties': Zap, tip: Sun, post: Mail, agenda: CalendarDays, taken: CheckSquare, notities: NotebookPen, bord: SquareKanban,
  bestanden: FolderOpen, opslag: HardDrive, 'zoek-recent': Clock, diensten: Cpu, ai: Bot, systeem: Cpu, github: Package, 'tech-server': Cpu, 'tech-updates': Package, 'tech-diagnostiek': Stethoscope,
  'oud-blok': LayoutGrid, snelkoppeling: Link2,
};
/** Widgets zonder kaart (op de achtergrond zelf): begroeting en de tip-strook. */
export const KAAL = new Set<WerkbladWidgetId>(['begroeting', 'tip']);

export function Inhoud(p: WidgetProps) {
  switch (p.item.id) {
    case 'begroeting': return <Begroeting {...p} />;
    case 'snel-toegang': return <SnelToegang {...p} />;
    case 'snelle-acties': return <SnelleActies {...p} />;
    case 'tip': return <Tip {...p} />;
    case 'ai': return <Ai {...p} />;
    case 'post': return <Post {...p} />;
    case 'agenda': return <Agenda {...p} />;
    case 'taken': case 'notities': case 'bord': return <Taken {...p} />;
    case 'bestanden': case 'opslag': return <Bestanden {...p} />;
    case 'zoek-recent': return <Overig {...p} />;
    case 'diensten': return <Diensten {...p} />;
    case 'systeem': return <Systeem {...p} />;
    case 'github': return <GitHubWidget {...p} />;
    case 'tech-server': case 'tech-updates': case 'tech-diagnostiek': return <Tech {...p} />;
    case 'oud-blok': return <OudBlokW {...p} />;
    case 'snelkoppeling': return <Snelkoppeling {...p} />;
    default: return null;
  }
}

export type WerkbladProps = { lang: Lang; ownerUserId: string; naam: string; magBewerken: boolean; rechten: AccountRechten; oudeBlokken: readonly OudBlok[]; onHubTab: (tab: HubTabId) => void };

export default function Werkblad(p: WerkbladProps) {
  const tech = useTech();
  const profiel = profielVan(tech) === 'technisch' ? 'technisch' : 'gebruiker';
  const cacheSleutel = `${p.ownerUserId}:${profiel}`;
  const gecachteEerste = useMemo(
    () => leesEersteV3UitCache(p.ownerUserId, profiel),
    [p.ownerUserId, profiel],
  );
  const [v3, setV3] = useState<V3Antwoord | null>(null);
  const [v3Fout, setV3Fout] = useState(false);
  const [herlaadTeller, setHerlaadTeller] = useState(0);

  useEffect(() => {
    setV3(null);
    setV3Fout(false);
    let leeft = true;
    laadV3(undefined, herlaadTeller > 0, p.ownerUserId, profiel).then((a) => {
      if (!leeft) return;
      setV3(a);
      setV3Fout(false);
    }).catch(() => {
      if (!leeft) return;
      setV3Fout(true);
    });
    return () => { leeft = false; };
  }, [p.ownerUserId, profiel, herlaadTeller]);

  const ladenLabel = tr(p.lang, 'Завантаження...', 'Laden...');
  const v3LadenSkelet = (
    <section className='werkblad' data-werkblad='laden' aria-busy='true' aria-label={ladenLabel}>
      <p className='wb-uitleg' role='status'>{ladenLabel}</p>
      <Skelet rijen={4} />
    </section>
  );

  if (v3 && v3.aan) {
    return (
      <Suspense fallback={v3LadenSkelet}>
        <WerkbladV3 key={cacheSleutel} {...p} eerste={v3} liveV3={v3} vanuitCache={false} />
      </Suspense>
    );
  }
  if (gecachteEerste) {
    return (
      <Suspense fallback={v3LadenSkelet}>
        <WerkbladV3 key={cacheSleutel} {...p} eerste={gecachteEerste} liveV3={null} vanuitCache />
      </Suspense>
    );
  }
  if (v3Fout) {
    return (
      <section className='werkblad' data-werkblad='fout' role='alert'>
        <p className='wb-uitleg'>{tr(p.lang, 'Не вдалося завантажити робочий стіл.', 'Het werkblad kon niet worden geladen.')}</p>
        <button type='button' className='knop-primair is-klein' onClick={() => setHerlaadTeller((n) => n + 1)}>
          <RefreshCw aria-hidden='true' />{tr(p.lang, 'Спробувати знову', 'Opnieuw proberen')}
        </button>
      </section>
    );
  }

  return v3LadenSkelet;
}
