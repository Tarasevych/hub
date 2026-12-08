// Paginabouwer — bovenste werkbalk van de visuele editor.
import {
  ArrowLeft,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Globe,
  History,
  Monitor,
  Redo2,
  Save,
  Smartphone,
  Tablet,
  Undo2,
  Upload,
} from 'lucide-react';
import type { BouwerApparaat } from '../../shared/paginabouwer-model';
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
}: BouwerBovenbalkProps) {
  const publiekeHref = `/p/${encodeURIComponent(ruimte.slug)}`;

  return (
    <header className="pb-bovenbalk" data-pb-bovenbalk="1">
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
    </header>
  );
}
