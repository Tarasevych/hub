// Внутрішня згортана бічна панель розумного простору Mijn Ruimte Cloud (CLOUD-002, КТ-5):
//   • 11 головних предметних розділів простору;
//   • 8 швидких фільтрів для «Мої файли» (alle, favorieten, recent, archief, inkomend, gedeeld, externe-diensten, prullenbak);
//   • доступний стан згортання (ingeklapt / aria-expanded) та гаряча клавіша "[" поза полями введення.
// Inklapbare interne zijbalk van Mijn Ruimte Cloud met 11 hoofdsecties, 8 snelfilters en sneltoets "[".

import { useEffect } from 'react';
import {
  Activity,
  Archive,
  BrainCircuit,
  Clock3,
  Cloud,
  FolderOpen,
  Inbox,
  LayoutDashboard,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  Share2,
  Star,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import type { CloudSnelfilter } from '../../shared/cloud-slimme-model';
import type { CloudTab } from './CloudPagina';
import { tr, type Lang } from './tekst';

export type ZijbalkSectieItem = {
  tab: CloudTab;
  uk: string;
  nl: string;
  icoon: typeof Cloud;
};

export const ZIJBALK_HOOFDSECTIES: readonly ZijbalkSectieItem[] = [
  { tab: 'overview', uk: 'Огляд', nl: 'Overzicht', icoon: LayoutDashboard },
  { tab: 'files', uk: 'Файли', nl: 'Bestanden', icoon: FolderOpen },
  { tab: 'workspaces', uk: 'Справи', nl: 'Zaken', icoon: Users },
  { tab: 'inbox', uk: 'Вхідні', nl: 'Inkomend', icoon: Inbox },
  { tab: 'assistant', uk: 'ШІ та контекст', nl: 'AI en context', icoon: BrainCircuit },
  { tab: 'accounts', uk: 'Зовнішні служби', nl: 'Externe diensten', icoon: Link2 },
  { tab: 'automations', uk: 'Автоматизації', nl: 'Automatiseringen', icoon: Workflow },
  { tab: 'shared', uk: 'Спільний доступ', nl: 'Gedeeld', icoon: Share2 },
  { tab: 'search', uk: 'Пошук', nl: 'Zoeken', icoon: Search },
  { tab: 'activity', uk: 'Історія й події', nl: 'Activiteit', icoon: Activity },
  { tab: 'settings', uk: 'Налаштування', nl: 'Instellingen', icoon: Settings2 },
];

export type SnelfilterDef = {
  id: CloudSnelfilter;
  uk: string;
  nl: string;
  icoon: typeof Cloud;
};

export const ZIJBALK_SNELFILTERS: readonly SnelfilterDef[] = [
  { id: 'alle', uk: 'Усі файли', nl: 'Alle bestanden', icoon: FolderOpen },
  { id: 'favorieten', uk: 'Обране', nl: 'Favorieten', icoon: Star },
  { id: 'recent', uk: 'Нещодавні', nl: 'Recent', icoon: Clock3 },
  { id: 'archief', uk: 'Архів', nl: 'Archief', icoon: Archive },
  { id: 'inkomend', uk: 'Нові надходження', nl: 'Nieuw binnengekomen', icoon: Inbox },
  { id: 'gedeeld', uk: 'Поширені', nl: 'Gedeeld', icoon: Share2 },
  { id: 'externe-diensten', uk: 'Зовнішні диски', nl: 'Externe schijven', icoon: Cloud },
  { id: 'prullenbak', uk: 'Кошик', nl: 'Prullenbak', icoon: Trash2 },
];

export type CloudZijbalkProps = {
  lang: Lang;
  huidig: CloudTab;
  ingeklapt: boolean;
  actiefSnelfilter: CloudSnelfilter;
  inkomendAantal?: number;
  prullenbakAantal?: number;
  onWisselIngeklapt: () => void;
  onKiesTab: (tab: CloudTab) => void;
  onKiesSnelfilter: (f: CloudSnelfilter) => void;
};

function isInInvoerVeld(doel: EventTarget | null): boolean {
  if (!(doel instanceof HTMLElement)) return false;
  const tag = doel.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return doel.isContentEditable;
}

export default function CloudZijbalk({
  lang,
  huidig,
  ingeklapt,
  actiefSnelfilter,
  inkomendAantal = 0,
  prullenbakAantal = 0,
  onWisselIngeklapt,
  onKiesTab,
  onKiesSnelfilter,
}: CloudZijbalkProps) {
  useEffect(() => {
    const opToets = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isInInvoerVeld(e.target)) return;
      if (e.key === '[') {
        e.preventDefault();
        onWisselIngeklapt();
      }
    };
    window.addEventListener('keydown', opToets);
    return () => window.removeEventListener('keydown', opToets);
  }, [onWisselIngeklapt]);

  return (
    <aside
      className={`cvn-zijbalk${ingeklapt ? ' is-ingeklapt' : ''}`}
      data-cvn-zijbalk={ingeklapt ? 'ingeklapt' : 'open'}
      aria-label={tr(lang, 'Навігація розумного простору Хмара', 'Navigatie van uw slimme opslagruimte')}
    >
      <div className='cvn-zijbalk-kop'>
        {!ingeklapt ? (
          <strong className='cvn-zijbalk-titel'>{tr(lang, 'Розумний простір', 'Slimme ruimte')}</strong>
        ) : null}
        <button
          type='button'
          className='cvn-icoonknop'
          aria-expanded={!ingeklapt}
          aria-label={
            ingeklapt
              ? tr(lang, 'Розгорнути бічну панель ([)', 'Zijbalk uitklappen ([)')
              : tr(lang, 'Згорнути бічну панель ([)', 'Zijbalk inklappen ([)')
          }
          title={tr(lang, 'Клавіша [ — згорнути або розгорнути', 'Sneltoets [ — inklappen of uitklappen')}
          onClick={onWisselIngeklapt}
          data-cvn-zijbalk-schakel=''
        >
          {ingeklapt ? <PanelLeftOpen aria-hidden='true' /> : <PanelLeftClose aria-hidden='true' />}
        </button>
      </div>

      <nav className='cvn-zijbalk-groep' aria-label={tr(lang, 'Головні розділи', 'Hoofdonderdelen')}>
        {ZIJBALK_HOOFDSECTIES.map((s) => {
          const Icoon = s.icoon;
          const actief = huidig === s.tab;
          const teller = s.tab === 'inbox' && inkomendAantal > 0 ? inkomendAantal : 0;
          return (
            <button
              key={s.tab}
              type='button'
              className={`cvn-zijbalk-knop${actief ? ' is-actief' : ''}`}
              aria-current={actief ? 'page' : undefined}
              title={ingeklapt ? tr(lang, s.uk, s.nl) : undefined}
              aria-label={tr(lang, s.uk, s.nl)}
              onClick={() => onKiesTab(s.tab)}
              data-cvn-zijbalk-tab={s.tab}
            >
              <Icoon aria-hidden='true' />
              {!ingeklapt ? <span className='cvn-zijbalk-label'>{tr(lang, s.uk, s.nl)}</span> : null}
              {!ingeklapt && teller > 0 ? <span className='cvn-zijbalk-pil'>{teller}</span> : null}
            </button>
          );
        })}
      </nav>

      {!ingeklapt ? (
        <div className='cvn-zijbalk-groep cvn-zijbalk-filters' role='group' aria-label={tr(lang, 'Швидкі фільтри файлів', 'Snelfilters voor bestanden')}>
          <span className='cvn-zijbalk-subkop'>{tr(lang, 'Швидкі фільтри', 'Snelfilters')}</span>
          {ZIJBALK_SNELFILTERS.map((f) => {
            const Icoon = f.icoon;
            const actief = huidig === 'files' && actiefSnelfilter === f.id;
            const teller = f.id === 'prullenbak' && prullenbakAantal > 0 ? prullenbakAantal : 0;
            return (
              <button
                key={f.id}
                type='button'
                className={`cvn-zijbalk-knop is-filter${actief ? ' is-actief' : ''}`}
                aria-pressed={actief}
                onClick={() => onKiesSnelfilter(f.id)}
                data-cvn-snelfilter={f.id}
              >
                <Icoon aria-hidden='true' />
                <span className='cvn-zijbalk-label'>{tr(lang, f.uk, f.nl)}</span>
                {teller > 0 ? <span className='cvn-zijbalk-pil'>{teller}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </aside>
  );
}
