// Перемикач 8 режимів відображення файлів та чиста детермінована функція групування (CLOUD-002, КТ-5):
//   • Режими: 'lijst', 'raster', 'galerij', 'op-datum', 'op-categorie', 'op-zaak', 'op-bron', 'op-label';
//   • groepeerBestanden зберігає 100% вхідних елементів і коректно обробляє порожній список [] та записи без метаданих.
// Weergavekiezer met 8 modi en pure groeperingsfunctie groepeerBestanden zonder elementverlies.

import { CalendarDays, FolderKanban, Globe2, Images, Layers, LayoutGrid, List, Tag } from 'lucide-react';
import {
  CLOUD_WEERGAVE_MODI,
  STANDAARD_CLOUD_CATEGORIEEN,
  type CloudWeergaveModus,
} from '../../shared/cloud-slimme-model';
import { tr, type Lang } from './tekst';

export type BestandsGroep<T> = {
  sleutel: string;
  titel: string;
  items: T[];
  bestanden: T[];
};

const MODUS_METADATA: Record<CloudWeergaveModus, { uk: string; nl: string; icoon: typeof List }> = {
  lijst: { uk: 'Список', nl: 'Lijst', icoon: List },
  raster: { uk: 'Сітка', nl: 'Raster', icoon: LayoutGrid },
  galerij: { uk: 'Галерея', nl: 'Galerij', icoon: Images },
  'op-datum': { uk: 'За датами', nl: 'Op datum', icoon: CalendarDays },
  'op-categorie': { uk: 'За категоріями', nl: 'Op categorie', icoon: Layers },
  'op-zaak': { uk: 'За справами', nl: 'Op zaak', icoon: FolderKanban },
  'op-bron': { uk: 'За джерелом', nl: 'Op bron', icoon: Globe2 },
  'op-label': { uk: 'За мітками', nl: 'Op label', icoon: Tag },
};

const CATEGORIE_TITELS: Record<string, [string, string]> = Object.fromEntries(
  STANDAARD_CLOUD_CATEGORIEEN.map((c) => [c.id, [c.naam.uk, c.naam.nl]]),
);

const BRON_TITELS: Record<string, [string, string]> = {
  eigen: ['Власне сховище', 'Eigen opslag'],
  mail: ['Пошта', 'E-mail'],
  github: ['GitHub', 'GitHub'],
  'google-drive': ['Google Drive', 'Google Drive'],
  onedrive: ['OneDrive', 'OneDrive'],
  dropbox: ['Dropbox', 'Dropbox'],
  sftp: ['Сервер SFTP', 'SFTP-server'],
  scanner: ['Сканер пристрою', 'Apparaatscanner'],
  ai: ['Створено ШІ', 'Gemaakt met AI'],
  externe_dienst: ['Зовнішня служба', 'Externe dienst'],
};

function datumGroepSleutel(item: Record<string, any>): string {
  const ruw = String(item.bijgewerktOp || item.updatedAt || item.aangemaaktOp || item.createdAt || '');
  const ms = Date.parse(ruw);
  if (!Number.isFinite(ms)) return 'zonder-datum';
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Детерміноване групування списку файлів для всіх режимів відображення без жодної втрати елементів (L1-070, L2-088).
 */
export function groepeerBestanden<T extends Record<string, any>>(
  items: readonly T[],
  modus: string,
  lang: Lang = 'uk',
  zaakTitels: Record<string, string> = {},
): BestandsGroep<T>[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  if (modus === 'lijst' || modus === 'raster' || modus === 'galerij') {
    const kopie = [...items];
    return [
      {
        sleutel: 'alle',
        titel: tr(lang, 'Усі файли', 'Alle bestanden'),
        items: kopie,
        bestanden: kopie,
      },
    ];
  }

  const groepenMap = new Map<string, { titel: string; items: T[] }>();
  const voegToeAanGroep = (sleutel: string, titel: string, item: T) => {
    const best = groepenMap.get(sleutel);
    if (best) {
      best.items.push(item);
    } else {
      groepenMap.set(sleutel, { titel, items: [item] });
    }
  };

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;

    if (modus === 'op-datum') {
      const sl = datumGroepSleutel(item);
      const titel = sl === 'zonder-datum' ? tr(lang, 'Без дати', 'Zonder datum') : sl;
      voegToeAanGroep(sl, titel, item);
      continue;
    }

    if (modus === 'op-categorie') {
      const cat = String(item.categorieId || '').trim();
      if (!cat) {
        voegToeAanGroep('zonder-categorie', tr(lang, 'Без категорії', 'Zonder categorie'), item);
      } else {
        const paar = CATEGORIE_TITELS[cat];
        voegToeAanGroep(cat, paar ? tr(lang, paar[0], paar[1]) : cat, item);
      }
      continue;
    }

    if (modus === 'op-zaak') {
      const zId = String(item.zaakId || item.workspaceId || '').trim();
      if (!zId) {
        voegToeAanGroep('zonder-zaak', tr(lang, 'Поза справами', 'Los van zaken'), item);
      } else {
        voegToeAanGroep(zId, zaakTitels[zId] || `${tr(lang, 'Справа', 'Zaak')} · ${zId.slice(0, 8)}`, item);
      }
      continue;
    }

    if (modus === 'op-bron') {
      const br = String(item.bron || 'eigen').trim() || 'eigen';
      const paar = BRON_TITELS[br];
      voegToeAanGroep(br, paar ? tr(lang, paar[0], paar[1]) : br, item);
      continue;
    }

    if (modus === 'op-label') {
      const tags = Array.isArray(item.tags) ? item.tags.map((x: unknown) => String(x || '').trim()).filter(Boolean) : [];
      if (tags.length === 0) {
        voegToeAanGroep('zonder-label', tr(lang, 'Без міток', 'Zonder labels'), item);
      } else {
        for (const t of tags) {
          voegToeAanGroep(`tag:${t}`, `#${t}`, item);
        }
      }
      continue;
    }

    voegToeAanGroep('overig', tr(lang, 'Файли', 'Bestanden'), item);
  }

  return [...groepenMap.entries()].map(([sleutel, g]) => ({
    sleutel,
    titel: g.titel,
    items: g.items,
    bestanden: g.items,
  }));
}

export type WeergaveKiezerProps = {
  lang: Lang;
  waarde: CloudWeergaveModus;
  onKies: (modus: CloudWeergaveModus) => void;
};

export default function WeergaveKiezer({ lang, waarde, onKies }: WeergaveKiezerProps) {
  return (
    <div
      className='cvn-weergave-kiezer'
      role='group'
      aria-label={tr(lang, 'Режим відображення файлів', 'Weergavemodus voor bestanden')}
      data-cvn-weergave-kiezer={waarde}
    >
      {CLOUD_WEERGAVE_MODI.map((m) => {
        const meta = MODUS_METADATA[m];
        const Icoon = meta.icoon;
        const actief = waarde === m;
        return (
          <button
            key={m}
            type='button'
            className={`cvn-knop is-klein${actief ? ' is-actief' : ''}`}
            aria-pressed={actief}
            title={tr(lang, meta.uk, meta.nl)}
            onClick={() => onKies(m)}
            data-cvn-weergave-optie={m}
          >
            <Icoon aria-hidden='true' />
            <span className='cvn-verberg-smal'>{tr(lang, meta.uk, meta.nl)}</span>
          </button>
        );
      })}
    </div>
  );
}
