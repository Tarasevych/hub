// Paginabouwer — bovenste werkbalk van de visuele editor.
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Globe,
  Grid3x3,
  History,
  Monitor,
  Palette,
  Plus,
  Redo2,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Undo2,
  Upload,
} from 'lucide-react';
import type { BouwerApparaat, BouwerKnoop, BouwerStijl } from '../../shared/paginabouwer-model';
import type { BouwerTaal } from '../../shared/paginabouwer-sjablonen';
import type { PaginabouwerBladRij, PaginabouwerRuimteRij } from './paginabouwer-klant';

const tr = (taal: BouwerTaal, uk: string, nl: string) => (taal === 'uk' ? uk : nl);

export interface BouwerBovenbalkProps {
  taal: BouwerTaal;
  ruimte: PaginabouwerRuimteRij;
  bladen: PaginabouwerBladRij[];
  actiefBladId: string;
  onKiesBlad: (bladId: string) => void;
  apparaat: BouwerApparaat;
  onApparaat: (apparaat: BouwerApparaat) => void;
  zoom: number;
  onZoom: (zoom: number) => void;
  kanOngedaan: boolean;
  kanOpnieuw: boolean;
  onOngedaan: () => void;
  onOpnieuw: () => void;
  vuil: boolean;
  bezig: boolean;
  magBewerken: boolean;
  voorvertoning: boolean;
  onVoorvertoning: () => void;
  onOpslaan: () => void;
  onOpenOpnamen: () => void;
  onOpenPublicatie: () => void;
  onExporteerJson: () => void;
  onExporteerHtml: () => void;
  onImporteerJsonBestand: (bestand: File) => void;
  onTerug: () => void;
  toonLeidraden?: boolean;
  onToggleLeidraden?: () => void;
  geselecteerdeKnoop?: BouwerKnoop | null;
  onOpenLinkerTab?: (tab: 'elementen' | 'secties' | 'thema' | 'ai') => void;
  onContextPatchStijl?: (patch: Partial<BouwerStijl>) => void;
}

export default function BouwerBovenbalk({
  taal,
  ruimte,
  bladen,
  actiefBladId,
  onKiesBlad,
  apparaat,
  onApparaat,
  zoom,
  onZoom,
  kanOngedaan,
  kanOpnieuw,
  onOngedaan,
  onOpnieuw,
  vuil,
  bezig,
  magBewerken,
  voorvertoning,
  onVoorvertoning,
  onOpslaan,
  onOpenOpnamen,
  onOpenPublicatie,
  onExporteerJson,
  onExporteerHtml,
  onImporteerJsonBestand,
  onTerug,
  toonLeidraden = false,
  onToggleLeidraden,
  geselecteerdeKnoop = null,
  onOpenLinkerTab,
  onContextPatchStijl,
}: BouwerBovenbalkProps) {
  const publiekeHref = `/p/${encodeURIComponent(ruimte.slug)}`;
  const isTekstKnoop = Boolean(geselecteerdeKnoop && ['kop', 'tekst', 'knop'].includes(geselecteerdeKnoop.soort));
  const isContainerKnoop = Boolean(geselecteerdeKnoop && ['doos', 'kolommen', 'kaart'].includes(geselecteerdeKnoop.soort));
  const bgHex =
    geselecteerdeKnoop && typeof geselecteerdeKnoop.stijl.achtergrond === 'string' && /^#[0-9a-fA-F]{6}$/.test(geselecteerdeKnoop.stijl.achtergrond)
      ? geselecteerdeKnoop.stijl.achtergrond
      : '#ffffff';
  const tekstHex =
    geselecteerdeKnoop?.stijl.kleur && /^#[0-9a-fA-F]{6}$/.test(geselecteerdeKnoop.stijl.kleur)
      ? geselecteerdeKnoop.stijl.kleur
      : '#0f172a';

  return (
    <header className="pb-bovenbalk" data-pb-bovenbalk="1">
      <div className="pb-bovenbalk-hoofd">
      <div className="pb-bovenbalk-groep">
        <button
          type="button"
          className="pb-knop-secundair pb-knop-klein"
          onClick={onTerug}
          data-pb-actie="terug"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>{tr(taal, 'До списку', 'Overzicht')}</span>
        </button>

        <span className="pb-bovenbalk-titel" title={ruimte.titel}>
          {ruimte.titel}
        </span>

        <label className="sr-only" htmlFor="pb-blad-kiezer">
          {tr(taal, 'Сторінка', 'Pagina')}
        </label>
        <select
          id="pb-blad-kiezer"
          className="pb-bovenbalk-select"
          value={actiefBladId}
          onChange={(e) => onKiesBlad(e.target.value)}
          data-pb-blad-kiezer="1"
        >
          {bladen.map((b) => (
            <option key={b.id} value={b.id}>
              {b.titel} {b.isStartpagina ? '★' : ''}
            </option>
          ))}
        </select>

        <span
          className={`pb-badge ${vuil ? 'is-warn' : 'is-ok'}`}
          role="status"
          data-pb-opslagstaat={vuil ? 'vuil' : 'opgeslagen'}
        >
          {bezig
            ? tr(taal, 'Збереження…', 'Opslaan…')
            : vuil
              ? tr(taal, 'Не збережено', 'Niet opgeslagen')
              : tr(taal, 'Збережено', 'Opgeslagen')}
        </span>
      </div>

      <div className="pb-bovenbalk-groep">
        <div className="pb-segment" role="group" aria-label={tr(taal, 'Режим пристрою', 'Apparaatweergave')}>
          <button
            type="button"
            className={apparaat === 'computer' ? 'is-actief' : ''}
            onClick={() => onApparaat('computer')}
            aria-pressed={apparaat === 'computer'}
            data-pb-apparaat="computer"
            title={tr(taal, 'Комп’ютер (1200 px)', 'Computer (1200 px)')}
          >
            <Monitor size={14} aria-hidden="true" />
            <span>{tr(taal, 'ПК', 'PC')}</span>
          </button>
          <button
            type="button"
            className={apparaat === 'tablet' ? 'is-actief' : ''}
            onClick={() => onApparaat('tablet')}
            aria-pressed={apparaat === 'tablet'}
            data-pb-apparaat="tablet"
            title={tr(taal, 'Планшет (768 px)', 'Tablet (768 px)')}
          >
            <Tablet size={14} aria-hidden="true" />
            <span>{tr(taal, 'Планшет', 'Tablet')}</span>
          </button>
          <button
            type="button"
            className={apparaat === 'telefoon' ? 'is-actief' : ''}
            onClick={() => onApparaat('telefoon')}
            aria-pressed={apparaat === 'telefoon'}
            data-pb-apparaat="telefoon"
            title={tr(taal, 'Телефон (375 px)', 'Telefoon (375 px)')}
          >
            <Smartphone size={14} aria-hidden="true" />
            <span>{tr(taal, 'Телефон', 'Mobiel')}</span>
          </button>
        </div>

        <label className="sr-only" htmlFor="pb-zoom-kiezer">
          {tr(taal, 'Масштаб полотна', 'Zoomniveau')}
        </label>
        <select
          id="pb-zoom-kiezer"
          className="pb-bovenbalk-select"
          value={zoom}
          onChange={(e) => onZoom(Number(e.target.value))}
          data-pb-zoom="1"
        >
          {[50, 75, 100, 125, 150].map((z) => (
            <option key={z} value={z}>
              {z}%
            </option>
          ))}
        </select>

        <button
          type="button"
          className="pb-knop-stil pb-knop-klein"
          disabled={!kanOngedaan || !magBewerken}
          onClick={onOngedaan}
          title={`${tr(taal, 'Скасувати дію', 'Ongedaan maken')} (Ctrl+Z)`}
          aria-label={tr(taal, 'Скасувати дію', 'Ongedaan maken')}
          data-pb-actie="ongedaan"
        >
          <Undo2 size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="pb-knop-stil pb-knop-klein"
          disabled={!kanOpnieuw || !magBewerken}
          onClick={onOpnieuw}
          title={`${tr(taal, 'Повторити дію', 'Opnieuw uitvoeren')} (Ctrl+Y)`}
          aria-label={tr(taal, 'Повторити дію', 'Opnieuw uitvoeren')}
          data-pb-actie="opnieuw"
        >
          <Redo2 size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="pb-bovenbalk-groep">
        <button
          type="button"
          className="pb-knop-secundair pb-knop-klein"
          onClick={onOpenOpnamen}
          data-pb-actie="opnamen"
        >
          <History size={14} aria-hidden="true" />
          <span>{tr(taal, 'Знімки', 'Opnamen')}</span>
        </button>

        <button
          type="button"
          className={`pb-knop-secundair pb-knop-klein ${voorvertoning ? 'is-actief' : ''}`}
          onClick={onVoorvertoning}
          aria-pressed={voorvertoning}
          data-pb-actie="voorvertoning"
        >
          {voorvertoning ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
          <span>{voorvertoning ? tr(taal, 'Редагувати', 'Bewerken') : tr(taal, 'Перегляд', 'Voorbeeld')}</span>
        </button>

        <button
          type="button"
          className="pb-knop-secundair pb-knop-klein"
          onClick={onExporteerJson}
          title={tr(taal, 'Завантажити відкритий пакет JSON (BYOS)', 'Open JSON-pakket downloaden (BYOS)')}
          data-pb-actie="export-json"
        >
          <Download size={14} aria-hidden="true" />
          <span>JSON</span>
        </button>

        <button
          type="button"
          className="pb-knop-secundair pb-knop-klein"
          onClick={onExporteerHtml}
          title={tr(taal, 'Завантажити статичний HTML + CSS', 'Statische HTML + CSS downloaden')}
          data-pb-actie="export-html"
        >
          <FileCode2 size={14} aria-hidden="true" />
          <span>HTML+CSS</span>
        </button>

        {magBewerken ? (
          <label
            className="pb-knop-secundair pb-knop-klein"
            title={tr(taal, 'Імпортувати пакет JSON у цей сайт', 'JSON-pakket in deze site importeren')}
            data-pb-actie="import-json"
          >
            <Upload size={14} aria-hidden="true" />
            <span>{tr(taal, 'Імпорт', 'Import')}</span>
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImporteerJsonBestand(f);
                e.currentTarget.value = '';
              }}
            />
          </label>
        ) : null}

        {magBewerken ? (
          <button
            type="button"
            className="pb-knop-secundair pb-knop-klein"
            disabled={bezig || !vuil}
            onClick={onOpslaan}
            data-pb-actie="opslaan"
          >
            <Save size={14} aria-hidden="true" />
            <span>{tr(taal, 'Зберегти', 'Opslaan')}</span>
          </button>
        ) : null}

        {magBewerken ? (
          <button
            type="button"
            className="pb-knop-primair pb-knop-klein"
            onClick={onOpenPublicatie}
            data-pb-actie="publiceren"
          >
            <Globe size={14} aria-hidden="true" />
            <span>
              {ruimte.gepubliceerd
                ? tr(taal, 'Опубліковано', 'Gepubliceerd')
                : tr(taal, 'Опублікувати', 'Publiceren')}
            </span>
          </button>
        ) : null}

        {ruimte.gepubliceerd ? (
          <a
            className="pb-knop-stil pb-knop-klein"
            href={publiekeHref}
            target="_blank"
            rel="noreferrer"
            data-pb-publiek-link="1"
          >
            {publiekeHref}
          </a>
        ) : null}
      </div>
      </div>

      {!voorvertoning ? (
        <div className="pb-contextbalk" role="toolbar" aria-label={tr(taal, 'Швидкі дії полотна', 'Snelle werkbladacties')} data-pb-contextbalk="1">
          <div className="pb-bovenbalk-groep">
            <button
              type="button"
              className="pb-knop-primair pb-knop-klein"
              onClick={() => onOpenLinkerTab?.('elementen')}
              data-pb-snel-toevoegen="1"
            >
              <Plus size={14} aria-hidden="true" />
              <span>{tr(taal, 'Додати', 'Toevoegen')}</span>
            </button>

            <button
              type="button"
              className="pb-knop-secundair pb-knop-klein"
              onClick={() => onOpenLinkerTab?.('thema')}
              data-pb-snel-merk="1"
            >
              <Palette size={14} aria-hidden="true" />
              <span>{tr(taal, 'Бренд', 'Merk')}</span>
            </button>

            <button
              type="button"
              className={`pb-knop-secundair pb-knop-klein ${toonLeidraden ? 'is-actief' : ''}`}
              aria-pressed={toonLeidraden}
              onClick={() => onToggleLeidraden?.()}
              data-pb-leidraden-knop="1"
            >
              <Grid3x3 size={14} aria-hidden="true" />
              <span>{tr(taal, 'Напрямні макета', 'Hulplijnen')}</span>
            </button>
          </div>

          {geselecteerdeKnoop ? (
            <div className="pb-bovenbalk-groep" data-pb-context-selectie={geselecteerdeKnoop.id}>
              <span className="pb-badge is-accent" title={geselecteerdeKnoop.soort}>
                {geselecteerdeKnoop.naam || geselecteerdeKnoop.soort}
              </span>

              <button
                type="button"
                className="pb-knop-secundair pb-knop-klein"
                onClick={() => onOpenLinkerTab?.('ai')}
                data-pb-snel-ai="1"
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>{tr(taal, 'ШІ для блоку', 'AI voor blok')}</span>
              </button>

              {magBewerken && onContextPatchStijl ? (
                <>
                  {isContainerKnoop ? (
                    <div className="pb-segment" role="group" aria-label={tr(taal, 'Швидкий макет', 'Snelle indeling')}>
                      <button
                        type="button"
                        className={geselecteerdeKnoop.stijl.indeling === 'kolom' ? 'is-actief' : ''}
                        onClick={() => onContextPatchStijl({ indeling: 'kolom' })}
                      >
                        {tr(taal, 'Колонка', 'Kolom')}
                      </button>
                      <button
                        type="button"
                        className={geselecteerdeKnoop.stijl.indeling === 'rij' ? 'is-actief' : ''}
                        onClick={() => onContextPatchStijl({ indeling: 'rij' })}
                      >
                        {tr(taal, 'Ряд', 'Rij')}
                      </button>
                      <button
                        type="button"
                        className={geselecteerdeKnoop.stijl.indeling === 'raster' && (geselecteerdeKnoop.stijl.kolommen ?? 3) === 2 ? 'is-actief' : ''}
                        onClick={() => onContextPatchStijl({ indeling: 'raster', kolommen: 2 })}
                      >
                        {tr(taal, 'Сітка 2', 'Grid 2')}
                      </button>
                      <button
                        type="button"
                        className={geselecteerdeKnoop.stijl.indeling === 'raster' && (geselecteerdeKnoop.stijl.kolommen ?? 3) === 3 ? 'is-actief' : ''}
                        onClick={() => onContextPatchStijl({ indeling: 'raster', kolommen: 3 })}
                      >
                        {tr(taal, 'Сітка 3', 'Grid 3')}
                      </button>
                    </div>
                  ) : null}

                  {isTekstKnoop ? (
                    <div className="pb-segment" role="group" aria-label={tr(taal, 'Швидка типографіка', 'Snelle typografie')}>
                      <button
                        type="button"
                        title={tr(taal, 'Менший шрифт', 'Kleiner')}
                        onClick={() => onContextPatchStijl({ tekstgrootte: Math.max(11, (geselecteerdeKnoop.stijl.tekstgrootte ?? 16) - 2) })}
                      >
                        A−
                      </button>
                      <button
                        type="button"
                        title={tr(taal, 'Більший шрифт', 'Groter')}
                        onClick={() => onContextPatchStijl({ tekstgrootte: Math.min(96, (geselecteerdeKnoop.stijl.tekstgrootte ?? 16) + 2) })}
                      >
                        A+
                      </button>
                      <button
                        type="button"
                        className={(geselecteerdeKnoop.stijl.lettergewicht ?? 400) >= 700 ? 'is-actief' : ''}
                        aria-label={tr(taal, 'Жирний', 'Vet')}
                        onClick={() =>
                          onContextPatchStijl({
                            lettergewicht: (geselecteerdeKnoop.stijl.lettergewicht ?? 400) >= 700 ? 400 : 700,
                          })
                        }
                      >
                        <Bold size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={geselecteerdeKnoop.stijl.tekstUitlijning === 'links' ? 'is-actief' : ''}
                        aria-label={tr(taal, 'Ліворуч', 'Links')}
                        onClick={() => onContextPatchStijl({ tekstUitlijning: 'links' })}
                      >
                        <AlignLeft size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={geselecteerdeKnoop.stijl.tekstUitlijning === 'midden' ? 'is-actief' : ''}
                        aria-label={tr(taal, 'По центру', 'Midden')}
                        onClick={() => onContextPatchStijl({ tekstUitlijning: 'midden' })}
                      >
                        <AlignCenter size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={geselecteerdeKnoop.stijl.tekstUitlijning === 'rechts' ? 'is-actief' : ''}
                        aria-label={tr(taal, 'Праворуч', 'Rechts')}
                        onClick={() => onContextPatchStijl({ tekstUitlijning: 'rechts' })}
                      >
                        <AlignRight size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}

                  <label className="pb-kleur-pil" title={tr(taal, 'Колір тла блоку', 'Achtergrondkleur')}>
                    <span>{tr(taal, 'Тло', 'Bg')}</span>
                    <input
                      type="color"
                      aria-label={tr(taal, 'Колір тла блоку', 'Achtergrondkleur')}
                      value={bgHex}
                      onChange={(e) => onContextPatchStijl({ achtergrond: e.target.value })}
                    />
                  </label>

                  {isTekstKnoop ? (
                    <label className="pb-kleur-pil" title={tr(taal, 'Колір тексту', 'Tekstkleur')}>
                      <span>{tr(taal, 'Текст', 'Tekst')}</span>
                      <input
                        type="color"
                        aria-label={tr(taal, 'Колір тексту', 'Tekstkleur')}
                        value={tekstHex}
                        onChange={(e) => onContextPatchStijl({ kleur: e.target.value })}
                      />
                    </label>
                  ) : null}

                  <select
                    className="pb-bovenbalk-select"
                    aria-label={tr(taal, 'Заокруглення / Маска', 'Afronding / Masker')}
                    value={String(geselecteerdeKnoop.stijl.straal ?? 0)}
                    onChange={(e) => onContextPatchStijl({ straal: Number(e.target.value) })}
                    data-pb-snel-straal="1"
                  >
                    <option value="0">{tr(taal, 'Маска: 0 px', 'Masker: 0 px')}</option>
                    <option value="12">{tr(taal, 'Маска: 12 px', 'Masker: 12 px')}</option>
                    <option value="24">{tr(taal, 'Маска: 24 px', 'Masker: 24 px')}</option>
                    <option value="999">{tr(taal, 'Маска: пігулка', 'Masker: pil')}</option>
                  </select>
                </>
              ) : null}
            </div>
          ) : (
            <span className="pb-meta-rij">
              {tr(taal, 'Оберіть блок на полотні для швидкого редагування або запиту до ШІ.', 'Klik op een blok voor snelle opmaak of AI-hulp.')}
            </span>
          )}
        </div>
      ) : null}
    </header>
  );
}
