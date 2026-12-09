// SITEBOUWER-004 (Етап 4) — панель медіакаталогу: завантаження (PNG/JPEG/WebP/AVIF/GIF), квота 50 файлів / 25 МБ,
// редактор alt-тексту, підказка LCP fetchpriority="high" та вбудовані чисті градієнтні обкладинки без SVG.
import { useState, type ChangeEvent } from 'react';
import { AlertTriangle, Check, Image as ImageIcon, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import type { BouwerTaal } from '../../shared/sitebouwer-model';

export interface MediaCatalogusItem {
  id: string;
  siteId: string;
  bestandsnaam: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/avif' | 'image/gif';
  bytes: number;
  breedte: number | null;
  hoogte: number | null;
  altTekst: string;
  dataUri: string;
  sha256: string;
  aangemaaktOp: string;
}

export interface MediaVoorraadPreset {
  id: string;
  titel: { uk: string; nl: string };
  categorie: { uk: string; nl: string };
  achtergrond: string;
  tekstKleur: string;
  accent: string;
  alt: { uk: string; nl: string };
}

export interface BouwerMediaPaneelProps {
  taal: BouwerTaal;
  siteId: string;
  items: MediaCatalogusItem[];
  totaalBytes: number;
  maxBytes?: number;
  maxAantal?: number;
  voorraad?: readonly MediaVoorraadPreset[];
  bezig?: boolean;
  onUploaden: (invoer: {
    siteId: string;
    bestandsnaam: string;
    dataBase64: string;
    altTekst: string;
    breedte?: number | null;
    hoogte?: number | null;
  }) => Promise<void> | void;
  onVerwijderen: (mediaId: string) => Promise<void> | void;
  onWijzigAlt?: (mediaId: string, altTekst: string) => void;
  onInvoegenAfbeelding: (item: MediaCatalogusItem, lcpPrioriteit: boolean) => void;
  onInvoegenVoorraad?: (preset: MediaVoorraadPreset) => void;
}

const STANDAARD_VOORRAAD: readonly MediaVoorraadPreset[] = [
  {
    id: 'voorraad-smaragd-golf',
    titel: { uk: 'Смарагдовий градієнт', nl: 'Smaragd verloop' },
    categorie: { uk: 'Hero', nl: 'Hero' },
    achtergrond: 'linear-gradient(135deg, #0f766e 0%, #115e59 55%, #134e4a 100%)',
    tekstKleur: '#f0fdfa',
    accent: '#2dd4bf',
    alt: { uk: 'Глибокий смарагдовий градієнт', nl: 'Diep smaragdgroen verloop' },
  },
  {
    id: 'voorraad-oceaan-diepte',
    titel: { uk: 'Океанський горизонт', nl: 'Oceaanhorizon' },
    categorie: { uk: 'Бізнес', nl: 'Zakelijk' },
    achtergrond: 'linear-gradient(135deg, #1d4ed8 0%, #0369a1 50%, #0f172a 100%)',
    tekstKleur: '#f8fafc',
    accent: '#38bdf8',
    alt: { uk: 'Синій абстрактний градієнт океану', nl: 'Blauw abstract oceaanverloop' },
  },
  {
    id: 'voorraad-zand-warmte',
    titel: { uk: 'Теплий камінь', nl: 'Warme zandsteen' },
    categorie: { uk: 'Мінімалізм', nl: 'Minimaal' },
    achtergrond: 'linear-gradient(135deg, #f5f5f4 0%, #e7e5e4 55%, #d6d3d1 100%)',
    tekstKleur: '#1c1917',
    accent: '#0f766e',
    alt: { uk: 'Світлий теплий мінеральний фон', nl: 'Lichte warme minerale achtergrond' },
  },
  {
    id: 'voorraad-grafiet-studio',
    titel: { uk: 'Графітова студія', nl: 'Grafietstudio' },
    categorie: { uk: 'Портфоліо', nl: 'Portfolio' },
    achtergrond: 'linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #334155 100%)',
    tekstKleur: '#f8fafc',
    accent: '#818cf8',
    alt: { uk: 'Темний графітовий студійний фон', nl: 'Donkere grafietachtergrond' },
  },
  {
    id: 'voorraad-indigo-aurora',
    titel: { uk: 'Північне сяйво', nl: 'Noorderlicht' },
    categorie: { uk: 'Продукт', nl: 'Product' },
    achtergrond: 'linear-gradient(135deg, #312e81 0%, #4c1d95 52%, #0f766e 100%)',
    tekstKleur: '#f5f3ff',
    accent: '#c084fc',
    alt: { uk: 'Абстрактний індиго-бірюзовий градієнт', nl: 'Abstract indigo-turkoois verloop' },
  },
  {
    id: 'voorraad-munt-licht',
    titel: { uk: 'Свіжа м’ята', nl: 'Frisse munt' },
    categorie: { uk: 'Природа', nl: 'Natuur' },
    achtergrond: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 55%, #a7f3d0 100%)',
    tekstKleur: '#064e3b',
    accent: '#059669',
    alt: { uk: 'М’який світло-зелений абстрактний фон', nl: 'Zachte lichtgroene abstracte achtergrond' },
  },
];

const formatMb = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

export default function BouwerMediaPaneel({
  taal,
  siteId,
  items,
  totaalBytes,
  maxBytes = 25 * 1024 * 1024,
  maxAantal = 50,
  voorraad = STANDAARD_VOORRAAD,
  bezig = false,
  onUploaden,
  onVerwijderen,
  onWijzigAlt,
  onInvoegenAfbeelding,
  onInvoegenVoorraad,
}: BouwerMediaPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<'bestanden' | 'voorraad'>('bestanden');
  const [altConcept, setAltConcept] = useState('');
  const [lcpPrioriteit, setLcpPrioriteit] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [bewerkteAlt, setBewerkteAlt] = useState<Record<string, string>>({});

  const quotumPct = Math.min(100, Math.round((totaalBytes / Math.max(1, maxBytes)) * 100));

  const leesBestand = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setFout(null);

    if (file.size > 2 * 1024 * 1024) {
      setFout(uk ? 'Файл перевищує обмеження 2 МБ.' : 'Bestand is groter dan 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setFout(uk ? 'Помилка читання файлу.' : 'Fout bij het lezen van het bestand.');
    };
    reader.onload = async () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setFout(uk ? 'Не вдалося прочитати файл.' : 'Bestand kon niet worden gelezen.');
        return;
      }
      try {
        await onUploaden({
          siteId,
          bestandsnaam: file.name,
          dataBase64: result,
          altTekst: altConcept.trim() || file.name.replace(/\.[^.]+$/, ''),
        });
        setAltConcept('');
      } catch (err) {
        setFout(err instanceof Error ? err.message : String(err));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <section className='sb-nieuw-kaart' aria-label={uk ? 'Медіакаталог сайту' : 'Mediacatalogus van de site'}>
      <header className='sb-beheer-kop'>
        <div>
          <h3><ImageIcon size={18} /> {uk ? 'Медіатека сайту' : 'Mediabibliotheek'}</h3>
          <p>
            {uk
              ? 'Растрові зображення PNG, JPEG, WebP, AVIF і GIF проходять перевірку magic-bytes на сервері.'
              : 'Afbeeldingen (PNG, JPEG, WebP, AVIF en GIF) worden op de server via magic-bytes gecontroleerd.'}
          </p>
        </div>
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'bestanden' ? 'is-actief' : ''} onClick={() => setTab('bestanden')}>
            <Upload size={14} /> {uk ? `Файли (${items.length}/${maxAantal})` : `Bestanden (${items.length}/${maxAantal})`}
          </button>
          <button type='button' className={tab === 'voorraad' ? 'is-actief' : ''} onClick={() => setTab('voorraad')}>
            <Sparkles size={14} /> {uk ? 'Чисті фони (6)' : 'Achtergronden (6)'}
          </button>
        </div>
      </header>

      <div className='sb-insp-veldengroep'>
        <small>
          {uk
            ? `Використано: ${formatMb(totaalBytes)} з ${formatMb(maxBytes)} (${quotumPct}%)`
            : `Gebruikt: ${formatMb(totaalBytes)} van ${formatMb(maxBytes)} (${quotumPct}%)`}
        </small>
        <progress value={totaalBytes} max={maxBytes} style={{ width: '100%' }} />
      </div>

      {fout && (
        <div className='sb-fout-strook' role='alert'>
          <AlertTriangle size={15} /> {fout}
        </div>
      )}

      {tab === 'bestanden' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-veld'>
            <label>
              {uk ? 'Опис нового зображення (alt для доступності й SEO)' : 'Alt-tekst voor nieuwe afbeelding (toegankelijkheid en SEO)'}
              <input
                value={altConcept}
                placeholder={uk ? 'Наприклад: Головне фото майстерні' : 'Bijv. Hoofdfoto van de studio'}
                onChange={(e) => setAltConcept(e.target.value)}
              />
            </label>
          </div>

          <label className='sb-check'>
            <input
              type='checkbox'
              checked={lcpPrioriteit}
              onChange={(e) => setLcpPrioriteit(e.target.checked)}
            />
            <span>
              {uk
                ? 'Позначити наступну вставку як головне LCP-фото (fetchpriority="high" без lazy)'
                : 'Volgende invoeging markeren als LCP-hoofdfoto (fetchpriority="high")'}
            </span>
          </label>

          <label className='sb-sjabloon-optie' style={{ cursor: bezig ? 'wait' : 'pointer' }}>
            <strong><Upload size={15} /> {uk ? 'Завантажити зображення (до 2 МБ)' : 'Afbeelding uploaden (max. 2 MB)'}</strong>
            <span>PNG, JPEG, WebP, AVIF, GIF · {uk ? 'SVG та скрипти автоматично блокуються' : 'SVG en scripts worden geblokkeerd'}</span>
            <input
              type='file'
              accept='image/png,image/jpeg,image/webp,image/avif,image/gif'
              disabled={bezig || items.length >= maxAantal}
              onChange={(e) => void leesBestand(e)}
              style={{ display: 'none' }}
            />
          </label>

          {items.length === 0 ? (
            <div className='sb-leeg-kaart'>
              <ImageIcon size={24} />
              <span>{uk ? 'У медіатеці цього сайту ще немає зображень.' : 'Nog geen afbeeldingen in deze mediabibliotheek.'}</span>
            </div>
          ) : (
            <div className='sb-sites-rooster'>
              {items.map((it) => {
                const huidigAlt = bewerkteAlt[it.id] ?? it.altTekst;
                return (
                  <article key={it.id} className='sb-site-kaart'>
                    <img
                      src={it.dataUri}
                      alt={huidigAlt || it.bestandsnaam}
                      loading='lazy'
                      style={{ width: '100%', height: '140px', objectFit: 'cover', borderRadius: '10px' }}
                    />
                    <div>
                      <strong>{it.bestandsnaam}</strong>
                      <small style={{ display: 'block', opacity: 0.75 }}>
                        {it.mimeType} · {Math.max(1, Math.round(it.bytes / 1024))} KB
                        {it.breedte && it.hoogte ? ` · ${it.breedte}×${it.hoogte}` : ''}
                      </small>
                    </div>
                    <label className='sb-veld'>
                      <small>{uk ? 'Alt-текст зображення' : 'Alt-tekst van afbeelding'}</small>
                      <input
                        value={huidigAlt}
                        onChange={(e) => {
                          const v = e.target.value;
                          setBewerkteAlt((prev) => ({ ...prev, [it.id]: v }));
                          onWijzigAlt?.(it.id, v);
                        }}
                      />
                    </label>
                    <div className='sb-nieuw-acties'>
                      <button
                        type='button'
                        className='primary'
                        onClick={() => onInvoegenAfbeelding({ ...it, altTekst: huidigAlt }, lcpPrioriteit)}
                      >
                        <Plus size={14} /> {uk ? 'Вставити' : 'Invoegen'}
                      </button>
                      <button
                        type='button'
                        className='secondary'
                        aria-label={uk ? `Видалити ${it.bestandsnaam}` : `${it.bestandsnaam} verwijderen`}
                        onClick={() => void onVerwijderen(it.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'voorraad' && (
        <div className='sb-sites-rooster'>
          {voorraad.map((preset) => (
            <article key={preset.id} className='sb-site-kaart'>
              <div
                aria-label={preset.alt[taal]}
                style={{
                  background: preset.achtergrond,
                  color: preset.tekstKleur,
                  height: '110px',
                  borderRadius: '10px',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                }}
              >
                <small>{preset.categorie[taal]}</small>
                <strong>{preset.titel[taal]}</strong>
              </div>
              <div className='sb-nieuw-acties'>
                <button
                  type='button'
                  className='secondary'
                  onClick={() => onInvoegenVoorraad?.(preset)}
                >
                  <Check size={14} /> {uk ? 'Застосувати фон' : 'Achtergrond toepassen'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
