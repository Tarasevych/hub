// Paginabouwer — оглядова сторінка сайтів: створення з 4 шаблонів, порожній сайт,
// імпорт BYOS JSON, 1-клік запуск редактора порталу «Мій простір», відкриття /p/:slug та видалення.
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FilePlus2, Globe, Layers, LayoutGrid, Plus, Trash2, Upload } from 'lucide-react';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { PAGINABOUWER_SJABLONEN, type BouwerTaal } from '../../shared/paginabouwer-sjablonen';
import { importeerPakket } from '../../shared/paginabouwer-uitvoer';
import type { ApparaatKlasse, CanvasLayout } from '../../shared/werkblad-v3-types';
import { laadV3, type LaagStand } from '../werkblad/api-v3';
import PaginabouwerWerkruimte from './PaginabouwerWerkruimte';
import {
  foutCodeUitFout,
  haalOverzicht,
  maakNieuweRuimte,
  vertaalBouwerFout,
  verwijderRuimte,
  type PaginabouwerRuimteRij,
  type SjabloonOverzicht,
} from './paginabouwer-klant';
import './paginabouwer.css';

const tr = (taal: BouwerTaal, uk: string, nl: string) => (taal === 'uk' ? uk : nl);

export const PB_OPEN_RUIMTE_SLEUTEL = 'mr-pb-open-ruimte';

export interface PaginabouwerOverzichtProps {
  lang: BouwerTaal;
  magBewerken?: boolean;
  werkruimteId?: string;
  werkruimteNaam?: string;
  onTerugNaarWerkblad?: () => void;
}

export default function PaginabouwerOverzicht({
  lang,
  magBewerken = true,
  werkruimteId: _werkruimteId = 'prive',
  werkruimteNaam = '',
}: PaginabouwerOverzichtProps) {
  const [ruimtes, setRuimtes] = useState<PaginabouwerRuimteRij[]>([]);
  const [sjablonen, setSjablonen] = useState<SjabloonOverzicht[]>(() =>
    PAGINABOUWER_SJABLONEN.map((s) => ({
      id: s.id,
      naam: s.naam,
      beschrijving: s.beschrijving,
      categorie: s.categorie,
      bladenAantal: s.bladen.length,
    })),
  );
  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ soort: 'info' | 'fout' | 'ok'; tekst: string } | null>(null);
  const [actieveRuimteId, setActieveRuimteId] = useState<string | null>(null);
  const [nieuwOpen, setNieuwOpen] = useState(false);
  const [nieuwTitel, setNieuwTitel] = useState('');
  const [nieuwSlug, setNieuwSlug] = useState('');
  const [wisDoel, setWisDoel] = useState<PaginabouwerRuimteRij | null>(null);

  const vernieuw = useCallback(async () => {
    setLaden(true);
    try {
      const ov = await haalOverzicht();
      setRuimtes(ov.ruimtes);
      if (ov.sjablonen?.length) setSjablonen(ov.sjablonen);
    } catch (err) {
      setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), lang) });
    } finally {
      setLaden(false);
    }
  }, [lang]);

  useEffect(() => {
    void vernieuw();
  }, [vernieuw]);

  // Автоматичне відкриття цільової ruimteId із sessionStorage або ?ruimteId=
  useEffect(() => {
    try {
      const uitOpslag = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PB_OPEN_RUIMTE_SLEUTEL) : null;
      if (uitOpslag) {
        sessionStorage.removeItem(PB_OPEN_RUIMTE_SLEUTEL);
        setActieveRuimteId(uitOpslag);
        return;
      }
      if (typeof location !== 'undefined') {
        const q = new URLSearchParams(location.search).get('ruimteId');
        if (q) setActieveRuimteId(q);
      }
    } catch {
      /* negeren buiten browser */
    }
  }, []);

  if (actieveRuimteId) {
    return (
      <div className="pb-schil" data-pb-root="werkruimte">
        <PaginabouwerWerkruimte
          ruimteId={actieveRuimteId}
          taal={lang}
          magBewerken={magBewerken}
          onTerug={() => {
            setActieveRuimteId(null);
            void vernieuw();
          }}
        />
      </div>
    );
  }

  const startVanSjabloon = async (sjabloonId?: string) => {
    if (!magBewerken || bezig) return;
    setBezig(true);
    setMelding(null);
    try {
      const nieuw = await maakNieuweRuimte({
        sjabloonId,
        titel: nieuwTitel.trim() || undefined,
        slug: nieuwSlug.trim() || undefined,
        taal: lang,
      });
      setNieuwOpen(false);
      setNieuwTitel('');
      setNieuwSlug('');
      setActieveRuimteId(nieuw.ruimte.id);
    } catch (err) {
      setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), lang) });
    } finally {
      setBezig(false);
    }
  };

  const openPortaalInBouwer = async () => {
    if (!magBewerken || bezig) return;
    setBezig(true);
    setMelding(null);
    try {
      const layouts: Partial<Record<ApparaatKlasse, CanvasLayout>> = {};
      let portaalWerkruimteId = 'prive';
      try {
        const v3 = await laadV3();
        if (v3.aan) {
          portaalWerkruimteId = v3.ruimte;
          for (const [k, v] of Object.entries(v3.layouts) as Array<[ApparaatKlasse, LaagStand | undefined]>) {
            if (v?.layout) layouts[k] = v.layout;
          }
        }
      } catch {
        portaalWerkruimteId = 'prive';
      }
      const nieuw = await maakNieuweRuimte({
        soort: 'portaal',
        titel: werkruimteNaam || tr(lang, 'Мій портал «Мій простір»', 'Mijn Ruimte-portaal'),
        portaalWerkruimteId,
        werkbladLayouts: layouts,
        hergebruikBestaand: true,
        taal: lang,
      });
      setActieveRuimteId(nieuw.ruimte.id);
    } catch (err) {
      setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), lang) });
    } finally {
      setBezig(false);
    }
  };

  const importeerJson = async (bestand: File) => {
    if (!magBewerken || bezig) return;
    setBezig(true);
    setMelding(null);
    try {
      const ruw = JSON.parse(await bestand.text());
      const check = importeerPakket(ruw);
      if (!check.ok) {
        setMelding({ soort: 'fout', tekst: check.fout });
        return;
      }
      const nieuw = await maakNieuweRuimte({ pakket: check.pakket, taal: lang });
      setActieveRuimteId(nieuw.ruimte.id);
    } catch (err) {
      setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), lang) });
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className="pb-schil" data-pb-root="overzicht">
      <header className="pb-overzicht-kop">
        <div className="pb-overzicht-kop-tekst">
          <h2>
            <Layers size={20} aria-hidden="true" />{' '}
            {tr(lang, 'Відкритий конструктор «Paginabouwer»', 'Open Paginabouwer')}
          </h2>
          <p>
            {tr(
              lang,
              'Створюйте автономні сайти й редагуйте портал «Мій простір» без прив’язки: власний PostgreSQL, CMS, знімки, ШІ-віджети в пісочниці та експорт HTML/JSON.',
              'Bouw zelfstandige webstekken en bewerk uw Mijn Ruimte-portaal zonder leveranciersbinding: eigen PostgreSQL, CMS, opnamen, zandbak-AI en HTML/JSON-export.',
            )}
          </p>
        </div>

        {magBewerken ? (
          <div className="pb-actie-rij">
            <button
              type="button"
              className="pb-knop-primair"
              disabled={bezig}
              onClick={() => setNieuwOpen((v) => !v)}
              data-pb-nieuw-knop="1"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{tr(lang, 'Новий сайт', 'Nieuwe site')}</span>
            </button>

            <button
              type="button"
              className="pb-knop-secundair"
              disabled={bezig}
              onClick={() => void openPortaalInBouwer()}
              data-pb-portaal-knop="1"
            >
              <LayoutGrid size={16} aria-hidden="true" />
              <span>{tr(lang, 'Редагувати портал (1 клік)', 'Portaal bewerken (1 klik)')}</span>
            </button>

            <label className="pb-knop-secundair" data-pb-import-knop="1">
              <Upload size={16} aria-hidden="true" />
              <span>{tr(lang, 'Імпорт BYOS JSON', 'BYOS JSON importeren')}</span>
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                disabled={bezig}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importeerJson(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        ) : null}

        {nieuwOpen && magBewerken ? (
          <form
            className="pb-nieuw-form"
            onSubmit={(e) => {
              e.preventDefault();
              void startVanSjabloon(undefined);
            }}
          >
            <label className="pb-veld">
              <span>{tr(lang, 'Назва нового сайту', 'Titel van nieuwe site')}</span>
              <input
                value={nieuwTitel}
                onChange={(e) => setNieuwTitel(e.target.value)}
                placeholder={tr(lang, 'Мій проєкт', 'Mijn webstek')}
              />
            </label>
            <label className="pb-veld">
              <span>{tr(lang, 'Адреса /p/… (необов’язково)', 'Slug /p/… (optioneel)')}</span>
              <input
                value={nieuwSlug}
                onChange={(e) => setNieuwSlug(e.target.value)}
                placeholder="mijn-project"
              />
            </label>
            <button type="submit" className="pb-knop-primair" disabled={bezig}>
              <FilePlus2 size={15} aria-hidden="true" />
              <span>{tr(taalOr(lang), 'Створити порожній', 'Lege site maken')}</span>
            </button>
          </form>
        ) : null}
      </header>

      {melding ? (
        <div className={`pb-melding ${melding.soort === 'fout' ? 'is-fout' : melding.soort === 'ok' ? 'is-ok' : ''}`} role="status">
          <span>{melding.tekst}</span>
        </div>
      ) : null}

      <section className="pb-sectie-kaart" aria-labelledby="pb-mijn-sites-kop">
        <h3 id="pb-mijn-sites-kop">{tr(lang, 'Ваші сайти та портали', 'Uw sites en portalen')}</h3>
        {laden ? (
          <p>{tr(lang, 'Завантаження списку…', 'Lijst laden…')}</p>
        ) : ruimtes.length === 0 ? (
          <p className="pb-meta-rij">
            {tr(
              lang,
              'У вас ще немає створених сайтів. Оберіть один із 4 шаблонів нижче або запустіть 1-клік редактор порталу.',
              'U hebt nog geen sites aangemaakt. Kies een van de 4 sjablonen hieronder of start de 1-klik portaalbewerker.',
            )}
          </p>
        ) : (
          <div className="pb-ruimtes-raster">
            {ruimtes.map((r) => (
              <article key={r.id} className="pb-kaart" data-pb-ruimte-kaart={r.id}>
                <div>
                  <div className="pb-kaart-kop">
                    <h4>{r.titel}</h4>
                    <span className={`pb-badge ${r.gepubliceerd ? 'is-ok' : ''}`}>
                      {r.gepubliceerd
                        ? tr(lang, 'Опубліковано', 'Gepubliceerd')
                        : tr(lang, 'Чернетка', 'Concept')}
                    </span>
                  </div>
                  <div className="pb-meta-rij">
                    <span>{r.soort === 'portaal' ? tr(lang, 'Портал', 'Portaal') : tr(lang, 'Вебсайт', 'Webstek')}</span>
                    <span>/p/{r.slug}</span>
                    {r.bladenAantal !== undefined ? (
                      <span>{r.bladenAantal} {tr(lang, 'стор.', 'pag.')}</span>
                    ) : null}
                  </div>
                </div>

                <div className="pb-actie-rij">
                  <button
                    type="button"
                    className="pb-knop-primair pb-knop-klein"
                    onClick={() => setActieveRuimteId(r.id)}
                    data-pb-open-editor={r.id}
                  >
                    {tr(lang, 'Відкрити редактор', 'Bewerker openen')}
                  </button>

                  {r.gepubliceerd ? (
                    <a
                      className="pb-knop-secundair pb-knop-klein"
                      href={`/p/${encodeURIComponent(r.slug)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Globe size={13} aria-hidden="true" />
                      <span>{tr(lang, 'Відкрити сайт', 'Live bekijken')}</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  ) : null}

                  {magBewerken ? (
                    <button
                      type="button"
                      className="pb-knop-stil pb-knop-klein"
                      onClick={() => setWisDoel(r)}
                      aria-label={tr(lang, `Видалити ${r.titel}`, `${r.titel} verwijderen`)}
                      data-pb-wis={r.id}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {magBewerken ? (
        <section className="pb-sectie-kaart" aria-labelledby="pb-sjablonen-kop">
          <h3 id="pb-sjablonen-kop">{tr(lang, 'Стартові шаблони (4 готові варіанти)', 'Startsjablonen (4 keuzes)')}</h3>
          <div className="pb-sjablonen-raster">
            {sjablonen.map((sj) => (
              <article key={sj.id} className="pb-kaart" data-pb-sjabloon={sj.id}>
                <div>
                  <div className="pb-kaart-kop">
                    <h4>{sj.naam[lang]}</h4>
                    <span className="pb-badge is-accent">
                      {sj.bladenAantal} {tr(lang, 'стор.', 'pag.')}
                    </span>
                  </div>
                  <p>{sj.beschrijving[lang]}</p>
                </div>
                <button
                  type="button"
                  className="pb-knop-secundair pb-knop-klein"
                  disabled={bezig}
                  onClick={() => void startVanSjabloon(sj.id)}
                  data-pb-start-sjabloon={sj.id}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{tr(lang, 'Створити із шаблону', 'Starten met sjabloon')}</span>
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <BevestigDialoog
        open={Boolean(wisDoel)}
        id="paginabouwer-verwijderen"
        lang={lang}
        gevaarlijk
        bezig={bezig}
        titel={tr(lang, `Видалити «${wisDoel?.titel ?? ''}»?`, `«${wisDoel?.titel ?? ''}» verwijderen?`)}
        uitleg={tr(
          lang,
          'Усі сторінки, знімки версій, колекції CMS та публічна адреса цього сайту буде незворотно видалено.',
          'Alle pagina’s, versieopnamen, CMS-collecties en het publieke adres van deze site worden blijvend verwijderd.',
        )}
        bevestigTekst={tr(lang, 'Так, видалити', 'Ja, verwijderen')}
        onAnnuleer={() => setWisDoel(null)}
        onBevestig={async () => {
          if (!wisDoel) return;
          setBezig(true);
          try {
            await verwijderRuimte(wisDoel.id);
            setWisDoel(null);
            await vernieuw();
          } catch (err) {
            setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), lang) });
          } finally {
            setBezig(false);
          }
        }}
      />
    </div>
  );
}

function taalOr(lang: BouwerTaal): BouwerTaal {
  return lang === 'uk' ? 'uk' : 'nl';
}
