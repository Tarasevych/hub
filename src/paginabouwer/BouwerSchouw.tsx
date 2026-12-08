// Paginabouwer — rechter inspecteur (Schouw) met 5 tabbladen en live WCAG 2.x contrastmeter.
import { useState } from 'react';
import {
  berekenWcagContrast,
  contrastOordeel,
  type BouwerActie,
  type BouwerAnimatie,
  type BouwerApparaat,
  type BouwerIndeling,
  type BouwerKnoop,
  type BouwerStijl,
  type BouwerZweefStijl,
  type SiteThema,
} from '../../shared/paginabouwer-model';
import type { BouwerTaal } from '../../shared/paginabouwer-sjablonen';
import type { PaginabouwerCollectieRij } from './paginabouwer-klant';

const tr = (taal: BouwerTaal, uk: string, nl: string) => (taal === 'uk' ? uk : nl);

export type SchouwTab = 'inhoud' | 'stijl' | 'maat' | 'acties' | 'a11y';

export interface BouwerSchouwProps {
  taal: BouwerTaal;
  knoop: BouwerKnoop | null;
  thema: SiteThema;
  apparaat: BouwerApparaat;
  collecties: PaginabouwerCollectieRij[];
  magBewerken: boolean;
  onUpdateKnoop: (knoopId: string, updater: (oud: BouwerKnoop) => BouwerKnoop) => void;
}

function kleurStringUitVlak(vlak: BouwerStijl['achtergrond'], terug: string): string {
  if (!vlak) return terug;
  if (typeof vlak === 'string') return vlak;
  if (vlak.soort === 'effen') return vlak.kleur;
  return vlak.van;
}

export default function BouwerSchouw({
  taal,
  knoop,
  thema,
  apparaat,
  collecties,
  magBewerken,
  onUpdateKnoop,
}: BouwerSchouwProps) {
  const [tab, setTab] = useState<SchouwTab>('inhoud');

  if (!knoop) {
    return (
      <aside className="pb-schouw" aria-label={tr(taal, 'Інспектор властивостей', 'Eigenschappen-inspector')} data-pb-schouw="1">
        <div className="pb-schouw-inhoud">
          <h3>{tr(taal, 'Інспектор', 'Inspector')}</h3>
          <p className="pb-meta-rij">
            {tr(
              taal,
              'Оберіть будь-який елемент на полотні або в дереві шарів, щоб налаштувати вміст, вигляд, анімацію та доступність WCAG.',
              'Selecteer een element op het doek of in de lagenboom om inhoud, stijl, animatie en WCAG-toegankelijkheid te bewerken.',
            )}
          </p>
        </div>
      </aside>
    );
  }

  const update = (fn: (oud: BouwerKnoop) => BouwerKnoop) => {
    if (!magBewerken) return;
    onUpdateKnoop(knoop.id, fn);
  };

  const patchStijl = (patch: Partial<BouwerStijl>) => {
    update((oud) => ({ ...oud, stijl: { ...oud.stijl, ...patch } }));
  };

  const patchInhoud = (patch: Partial<BouwerKnoop['inhoud']>) => {
    update((oud) => ({ ...oud, inhoud: { ...oud.inhoud, ...patch } }));
  };

  const voorKleur = knoop.stijl.kleur ?? thema.tekst;
  const achterKleur = kleurStringUitVlak(knoop.stijl.achtergrond, thema.achtergrond);
  const ratio = berekenWcagContrast(voorKleur, achterKleur);
  const grootTekst = (knoop.stijl.tekstgrootte ?? 16) >= 18 || ((knoop.stijl.tekstgrootte ?? 16) >= 14 && (knoop.stijl.lettergewicht ?? 400) >= 700);
  const oordeel = ratio !== null ? contrastOordeel(ratio, grootTekst) : null;

  const appOverride = knoop.perApparaat?.[apparaat] ?? {};

  const tabItems: Array<{ id: SchouwTab; label: string }> = [
    { id: 'inhoud', label: tr(taal, 'Вміст', 'Inhoud') },
    { id: 'stijl', label: tr(taal, 'Вигляд', 'Stijl') },
    { id: 'maat', label: tr(taal, 'Макет', 'Maat') },
    { id: 'acties', label: tr(taal, 'Дії', 'Acties') },
    { id: 'a11y', label: 'A11y' },
  ];

  return (
    <aside className="pb-schouw" aria-label={tr(taal, 'Інспектор властивостей', 'Eigenschappen-inspector')} data-pb-schouw="1">
      <div className="pb-schouw-tabs" role="tablist">
        {tabItems.map((it) => (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={tab === it.id}
            className={`pb-schouw-tab ${tab === it.id ? 'is-actief' : ''}`}
            onClick={() => setTab(it.id)}
            data-pb-schouw-tab={it.id}
          >
            {it.label}
          </button>
        ))}
      </div>

      <div className="pb-schouw-inhoud">
        <label className="pb-veld">
          <span>{tr(taal, 'Назва шару', 'Laagnaam')}</span>
          <input
            disabled={!magBewerken}
            value={knoop.naam ?? ''}
            onChange={(e) => update((o) => ({ ...o, naam: e.target.value }))}
          />
        </label>

        {tab === 'inhoud' ? (
          <>
            {knoop.soort === 'kop' ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Рівень заголовка', 'Kopniveau')}</span>
                <select
                  disabled={!magBewerken}
                  value={knoop.inhoud.kopNiveau ?? 2}
                  onChange={(e) => patchInhoud({ kopNiveau: Number(e.target.value) as 1 | 2 | 3 | 4 })}
                >
                  <option value={1}>H1</option>
                  <option value={2}>H2</option>
                  <option value={3}>H3</option>
                  <option value={4}>H4</option>
                </select>
              </label>
            ) : null}

            {(knoop.soort === 'kop' || knoop.soort === 'tekst' || knoop.soort === 'kaart' || knoop.soort === 'herhaler') ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Текст', 'Tekst')}</span>
                <textarea
                  rows={3}
                  disabled={!magBewerken}
                  value={knoop.inhoud.tekst ?? ''}
                  onChange={(e) => patchInhoud({ tekst: e.target.value })}
                />
              </label>
            ) : null}

            {(knoop.soort === 'knop' || knoop.soort === 'kaart' || knoop.soort === 'navigatie') ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Підпис / Заголовок', 'Label / titel')}</span>
                <input
                  disabled={!magBewerken}
                  value={knoop.inhoud.label ?? ''}
                  onChange={(e) => patchInhoud({ label: e.target.value })}
                />
              </label>
            ) : null}

            {knoop.soort === 'kaart' ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Ціна / підрядок', 'Prijs / sublabel')}</span>
                <input
                  disabled={!magBewerken}
                  value={knoop.inhoud.prijs ?? ''}
                  onChange={(e) => patchInhoud({ prijs: e.target.value })}
                />
              </label>
            ) : null}

            {(knoop.soort === 'afbeelding' || knoop.soort === 'knop') ? (
              <label className="pb-veld">
                <span>URL</span>
                <input
                  disabled={!magBewerken}
                  value={knoop.inhoud.url ?? ''}
                  placeholder="https://…"
                  onChange={(e) => patchInhoud({ url: e.target.value })}
                />
              </label>
            ) : null}

            {knoop.soort === 'afbeelding' ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Опис (alt)', 'Alternatieve tekst (alt)')}</span>
                <input
                  disabled={!magBewerken}
                  value={knoop.inhoud.alt ?? ''}
                  onChange={(e) => patchInhoud({ alt: e.target.value })}
                />
              </label>
            ) : null}

            {knoop.soort === 'vorm' ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Форма фігури', 'Vormtype')}</span>
                <select
                  disabled={!magBewerken}
                  value={knoop.inhoud.vorm ?? 'rechthoek'}
                  onChange={(e) => patchInhoud({ vorm: e.target.value as 'rechthoek' | 'cirkel' | 'pil' | 'golf' })}
                >
                  <option value="rechthoek">{tr(taal, 'Прямокутник', 'Rechthoek')}</option>
                  <option value="cirkel">{tr(taal, 'Коло', 'Cirkel')}</option>
                  <option value="pil">{tr(taal, 'Капсула', 'Pil')}</option>
                  <option value="golf">{tr(taal, 'Хвиля', 'Golf')}</option>
                </select>
              </label>
            ) : null}

            {(knoop.soort === 'herhaler' || knoop.soort === 'formulier') ? (
              <>
                <label className="pb-veld">
                  <span>{tr(taal, 'Колекція CMS', 'CMS-collectie')}</span>
                  <select
                    disabled={!magBewerken}
                    value={knoop.cmsKoppeling?.collectieSlug ?? ''}
                    onChange={(e) =>
                      update((o) => ({
                        ...o,
                        cmsKoppeling: e.target.value
                          ? { ...(o.cmsKoppeling ?? {}), collectieSlug: e.target.value }
                          : undefined,
                      }))
                    }
                  >
                    <option value="">{tr(taal, '— Не прив’язано —', '— Niet gekoppeld —')}</option>
                    {collecties.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.naam} ({c.slug})
                      </option>
                    ))}
                  </select>
                </label>
                {knoop.soort === 'herhaler' ? (
                  <label className="pb-veld">
                    <span>{tr(taal, 'Ліміт записів', 'Maximaal aantal rijen')}</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      disabled={!magBewerken}
                      value={knoop.cmsKoppeling?.limiet ?? 12}
                      onChange={(e) =>
                        update((o) => ({
                          ...o,
                          cmsKoppeling: {
                            collectieSlug: o.cmsKoppeling?.collectieSlug ?? 'diensten',
                            ...o.cmsKoppeling,
                            limiet: Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </label>
                ) : null}
              </>
            ) : null}

            {knoop.soort === 'formulier' ? (
              <>
                <label className="pb-veld">
                  <span>{tr(taal, 'Текст кнопки форми', 'Knoptekst formulier')}</span>
                  <input
                    disabled={!magBewerken}
                    value={knoop.inhoud.knopTekst ?? ''}
                    onChange={(e) => patchInhoud({ knopTekst: e.target.value })}
                  />
                </label>
                <label className="pb-veld">
                  <span>{tr(taal, 'Повідомлення після надсилання', 'Succesmelding')}</span>
                  <input
                    disabled={!magBewerken}
                    value={knoop.inhoud.succesTekst ?? ''}
                    onChange={(e) => patchInhoud({ succesTekst: e.target.value })}
                  />
                </label>
              </>
            ) : null}

            {knoop.soort === 'zandbak' ? (
              (() => {
                const zb = { html: '', css: '', js: '', ...knoop.inhoud.zandbak };
                return (
                  <>
                    <label className="pb-veld">
                      <span>{tr(taal, 'Заголовок віджета', 'Titel van module')}</span>
                      <input
                        disabled={!magBewerken}
                        value={zb.titel ?? ''}
                        onChange={(e) => patchInhoud({ zandbak: { ...zb, titel: e.target.value } })}
                      />
                    </label>
                    <label className="pb-veld">
                      <span>{tr(taal, 'Висота (px)', 'Hoogte (px)')}</span>
                      <input
                        type="number"
                        min={120}
                        max={1600}
                        disabled={!magBewerken}
                        value={zb.hoogte ?? 260}
                        onChange={(e) => patchInhoud({ zandbak: { ...zb, hoogte: Number(e.target.value) } })}
                      />
                    </label>
                    <label className="pb-veld">
                      <span>HTML</span>
                      <textarea
                        rows={4}
                        disabled={!magBewerken}
                        value={zb.html}
                        onChange={(e) => patchInhoud({ zandbak: { ...zb, html: e.target.value } })}
                      />
                    </label>
                    <label className="pb-veld">
                      <span>CSS</span>
                      <textarea
                        rows={3}
                        disabled={!magBewerken}
                        value={zb.css}
                        onChange={(e) => patchInhoud({ zandbak: { ...zb, css: e.target.value } })}
                      />
                    </label>
                    <label className="pb-veld">
                      <span>JS ({tr(taal, 'ізольована пісочниця', 'geïsoleerde zandbak')})</span>
                      <textarea
                        rows={4}
                        disabled={!magBewerken}
                        value={zb.js}
                        onChange={(e) => patchInhoud({ zandbak: { ...zb, js: e.target.value } })}
                      />
                    </label>
                  </>
                );
              })()
            ) : null}
          </>
        ) : null}

        {tab === 'stijl' ? (
          <>
            <div className="pb-twee-kol">
              <label className="pb-veld">
                <span>{tr(taal, 'Колір тексту', 'Tekstkleur')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={/^#[0-9a-f]{6}$/i.test(voorKleur) ? voorKleur : '#0f172a'}
                  onChange={(e) => patchStijl({ kleur: e.target.value })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Колір фону', 'Achtergrond')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={/^#[0-9a-f]{6}$/i.test(achterKleur) ? achterKleur : '#ffffff'}
                  onChange={(e) => patchStijl({ achtergrond: e.target.value })}
                />
              </label>
            </div>

            <div className="pb-twee-kol">
              <label className="pb-veld">
                <span>{tr(taal, 'Розмір шрифту', 'Tekstgrootte')}</span>
                <input
                  type="number"
                  min={10}
                  max={120}
                  disabled={!magBewerken}
                  value={knoop.stijl.tekstgrootte ?? 16}
                  onChange={(e) => patchStijl({ tekstgrootte: Number(e.target.value) })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Товщина', 'Gewicht')}</span>
                <select
                  disabled={!magBewerken}
                  value={knoop.stijl.lettergewicht ?? 400}
                  onChange={(e) => patchStijl({ lettergewicht: Number(e.target.value) as 400 | 500 | 600 | 700 | 800 })}
                >
                  {[400, 500, 600, 700, 800].map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="pb-veld">
              <span>{tr(taal, 'Вирівнювання тексту', 'Tekstuitlijning')}</span>
              <select
                disabled={!magBewerken}
                value={knoop.stijl.tekstUitlijning ?? 'links'}
                onChange={(e) => patchStijl({ tekstUitlijning: e.target.value as 'links' | 'midden' | 'rechts' })}
              >
                <option value="links">{tr(taal, 'Ліворуч', 'Links')}</option>
                <option value="midden">{tr(taal, 'По центру', 'Midden')}</option>
                <option value="rechts">{tr(taal, 'Праворуч', 'Rechts')}</option>
              </select>
            </label>

            <div className="pb-twee-kol">
              <label className="pb-veld">
                <span>{tr(taal, 'Заокруглення', 'Straal')} (px)</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  disabled={!magBewerken}
                  value={knoop.stijl.straal ?? 0}
                  onChange={(e) => patchStijl({ straal: Number(e.target.value) })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Прозорість', 'Dekking')}</span>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={!magBewerken}
                  value={knoop.stijl.dekking ?? 1}
                  onChange={(e) => patchStijl({ dekking: Number(e.target.value) })}
                />
              </label>
            </div>

            <div className="pb-twee-kol">
              <label className="pb-veld">
                <span>{tr(taal, 'Рамка (px)', 'Randbreedte')}</span>
                <input
                  type="number"
                  min={0}
                  max={24}
                  disabled={!magBewerken}
                  value={knoop.stijl.randBreedte ?? 0}
                  onChange={(e) => patchStijl({ randBreedte: Number(e.target.value) })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Тінь', 'Schaduw')}</span>
                <select
                  disabled={!magBewerken}
                  value={knoop.stijl.schaduw ?? 'geen'}
                  onChange={(e) => patchStijl({ schaduw: e.target.value as 'geen' | 'licht' | 'middel' | 'diep' })}
                >
                  <option value="geen">{tr(taal, 'Без тіні', 'Geen')}</option>
                  <option value="licht">{tr(taal, 'Легка', 'Licht')}</option>
                  <option value="middel">{tr(taal, 'Середня', 'Middel')}</option>
                  <option value="diep">{tr(taal, 'Глибока', 'Diep')}</option>
                </select>
              </label>
            </div>

            <label className="pb-veld">
              <span>{tr(taal, 'Масштаб при наведенні', 'Zweefschaal (hover)')}</span>
              <input
                type="number"
                min={0.9}
                max={1.15}
                step={0.01}
                disabled={!magBewerken}
                value={knoop.zweefStijl?.schaal ?? 1}
                onChange={(e) =>
                  update((o) => ({
                    ...o,
                    zweefStijl: { ...(o.zweefStijl ?? {}), schaal: Number(e.target.value) } as BouwerZweefStijl,
                  }))
                }
              />
            </label>
          </>
        ) : null}

        {tab === 'maat' ? (
          <>
            <label className="pb-veld">
              <span>{tr(taal, 'Режим контейнера', 'Indeling')}</span>
              <select
                disabled={!magBewerken}
                value={knoop.stijl.indeling ?? 'vrij'}
                onChange={(e) => patchStijl({ indeling: e.target.value as BouwerIndeling })}
              >
                <option value="vrij">{tr(taal, 'Вільний', 'Vrij')}</option>
                <option value="rij">{tr(taal, 'Ряд (flex)', 'Rij (flex)')}</option>
                <option value="kolom">{tr(taal, 'Колонка (flex)', 'Kolom (flex)')}</option>
                <option value="raster">{tr(taal, 'Сітка (grid)', 'Raster (grid)')}</option>
              </select>
            </label>

            <div className="pb-twee-kol">
              <label className="pb-veld">
                <span>X (px)</span>
                <input
                  type="number"
                  disabled={!magBewerken}
                  value={knoop.stijl.x ?? 0}
                  onChange={(e) => patchStijl({ x: Number(e.target.value) })}
                />
              </label>
              <label className="pb-veld">
                <span>Y (px)</span>
                <input
                  type="number"
                  disabled={!magBewerken}
                  value={knoop.stijl.y ?? 0}
                  onChange={(e) => patchStijl({ y: Number(e.target.value) })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Ширина', 'Breedte')}</span>
                <input
                  type="number"
                  min={16}
                  max={4000}
                  disabled={!magBewerken}
                  value={knoop.stijl.breedte ?? ''}
                  placeholder="auto"
                  onChange={(e) => patchStijl({ breedte: e.target.value ? Number(e.target.value) : undefined })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Висота', 'Hoogte')}</span>
                <input
                  type="number"
                  min={16}
                  max={4000}
                  disabled={!magBewerken}
                  value={knoop.stijl.hoogte ?? ''}
                  placeholder="auto"
                  onChange={(e) => patchStijl({ hoogte: e.target.value ? Number(e.target.value) : undefined })}
                />
              </label>
              <label className="pb-veld">
                <span>Z-index</span>
                <input
                  type="number"
                  min={0}
                  max={9999}
                  disabled={!magBewerken}
                  value={knoop.stijl.z ?? 1}
                  onChange={(e) => patchStijl({ z: Number(e.target.value) })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Проміжок (gap)', 'Tussenruimte')}</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  disabled={!magBewerken}
                  value={knoop.stijl.gat ?? 16}
                  onChange={(e) => patchStijl({ gat: Number(e.target.value) })}
                />
              </label>
            </div>

            {knoop.stijl.indeling === 'raster' ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Кількість колонок', 'Aantal kolommen')}</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  disabled={!magBewerken}
                  value={knoop.stijl.kolommen ?? 3}
                  onChange={(e) => patchStijl({ kolommen: Number(e.target.value) })}
                />
              </label>
            ) : null}

            <div className="pb-veld">
              <span>{tr(taal, 'Внутрішній відступ (верх/право/низ/ліво)', 'Opvulling (boven/rechts/onder/links)')}</span>
              <div className="pb-vier-kol">
                {[0, 1, 2, 3].map((idx) => (
                  <input
                    key={idx}
                    type="number"
                    min={0}
                    max={400}
                    disabled={!magBewerken}
                    value={(knoop.stijl.opvulling ?? [0, 0, 0, 0])[idx]}
                    onChange={(e) => {
                      const pad: [number, number, number, number] = [...(knoop.stijl.opvulling ?? [0, 0, 0, 0])] as [number, number, number, number];
                      pad[idx] = Number(e.target.value);
                      patchStijl({ opvulling: pad });
                    }}
                  />
                ))}
              </div>
            </div>
          </>
        ) : null}

        {tab === 'acties' ? (
          <>
            <label className="pb-veld">
              <span>{tr(taal, 'Дія при натисканні', 'Klikactie')}</span>
              <select
                disabled={!magBewerken}
                value={knoop.actie?.soort ?? 'geen'}
                onChange={(e) =>
                  update((o) => ({
                    ...o,
                    actie: {
                      soort: e.target.value as BouwerActie['soort'],
                      doel: o.actie?.doel ?? '',
                      nieuwTabblad: o.actie?.nieuwTabblad,
                    },
                  }))
                }
              >
                <option value="geen">{tr(taal, 'Без дії', 'Geen actie')}</option>
                <option value="url">{tr(taal, 'Зовнішнє посилання', 'URL openen')}</option>
                <option value="blad">{tr(taal, 'Сторінка сайту', 'Naar pagina')}</option>
                <option value="anker">{tr(taal, 'Якір на сторінці (#…)', 'Anker op pagina (#…)')}</option>
                <option value="portaal_dienst">{tr(taal, 'Служба «Мій простір»', 'Mijn Ruimte-dienst')}</option>
              </select>
            </label>

            {knoop.actie && knoop.actie.soort !== 'geen' ? (
              <label className="pb-veld">
                <span>{tr(taal, 'Ціль (URL / slug / якір)', 'Doel (URL / slug / anker)')}</span>
                <input
                  disabled={!magBewerken}
                  value={knoop.actie.doel}
                  onChange={(e) =>
                    update((o) => ({
                      ...o,
                      actie: { soort: o.actie?.soort ?? 'url', ...o.actie, doel: e.target.value },
                    }))
                  }
                />
              </label>
            ) : null}

            <label className="pb-veld">
              <span>{tr(taal, 'Анімація появи', 'Animatie')}</span>
              <select
                disabled={!magBewerken}
                value={knoop.animatie?.soort ?? 'geen'}
                onChange={(e) =>
                  update((o) => ({
                    ...o,
                    animatie: {
                      soort: e.target.value as BouwerAnimatie['soort'],
                      duurMs: o.animatie?.duurMs ?? 400,
                      vertragingMs: o.animatie?.vertragingMs ?? 0,
                    },
                  }))
                }
              >
                <option value="geen">{tr(taal, 'Без анімації', 'Geen')}</option>
                <option value="opkomen">{tr(taal, 'Плавна поява', 'Opkomen')}</option>
                <option value="schuif_omhoog">{tr(taal, 'Зсув угору', 'Schuif omhoog')}</option>
                <option value="inzoomen">{tr(taal, 'Наближення', 'Inzoomen')}</option>
                <option value="zweef_puls">{tr(taal, 'Пульсація', 'Zweefpuls')}</option>
              </select>
            </label>

            {knoop.animatie && knoop.animatie.soort !== 'geen' ? (
              <div className="pb-twee-kol">
                <label className="pb-veld">
                  <span>{tr(taal, 'Тривалість (мс)', 'Duur (ms)')}</span>
                  <input
                    type="number"
                    min={80}
                    max={3000}
                    step={40}
                    disabled={!magBewerken}
                    value={knoop.animatie.duurMs ?? 400}
                    onChange={(e) =>
                      update((o) => ({
                        ...o,
                        animatie: { soort: o.animatie?.soort ?? 'opkomen', ...o.animatie, duurMs: Number(e.target.value) },
                      }))
                    }
                  />
                </label>
                <label className="pb-veld">
                  <span>{tr(taal, 'Затримка (мс)', 'Vertraging (ms)')}</span>
                  <input
                    type="number"
                    min={0}
                    max={3000}
                    step={40}
                    disabled={!magBewerken}
                    value={knoop.animatie.vertragingMs ?? 0}
                    onChange={(e) =>
                      update((o) => ({
                        ...o,
                        animatie: { soort: o.animatie?.soort ?? 'opkomen', ...o.animatie, vertragingMs: Number(e.target.value) },
                      }))
                    }
                  />
                </label>
              </div>
            ) : null}
          </>
        ) : null}

        {tab === 'a11y' ? (
          <>
            <div className="pb-contrast-kaart" data-pb-contrast-meter="1">
              <div className="pb-contrast-kop">
                <strong>{tr(taal, 'Контраст WCAG 2.x', 'WCAG 2.x contrastmeter')}</strong>
                {oordeel ? (
                  <span
                    className={`pb-badge ${oordeel.niveau === 'AAA' ? 'is-ok' : oordeel.niveau === 'AA' ? 'is-accent' : 'is-fout'}`}
                    data-pb-contrast-niveau={oordeel.niveau}
                  >
                    {oordeel.ratio}:1 · {oordeel.niveau}
                  </span>
                ) : (
                  <span className="pb-badge">{tr(taal, 'Недоступно', 'N.v.t.')}</span>
                )}
              </div>
              <small>
                {tr(taal, 'Текст:', 'Tekst:')} <code>{voorKleur}</code> · {tr(taal, 'Тло:', 'Achtergrond:')} <code>{achterKleur}</code>
              </small>
              {oordeel && !oordeel.aa && magBewerken ? (
                <button
                  type="button"
                  className="pb-knop-secundair pb-knop-klein"
                  onClick={() => patchStijl({ kleur: '#0f172a', achtergrond: '#ffffff' })}
                >
                  {tr(taal, 'Виправити контраст (#0f172a / #ffffff)', 'Contrast herstellen (#0f172a / #ffffff)')}
                </button>
              ) : null}
            </div>

            <div className="pb-sectie-kaart">
              <strong>
                {tr(taal, 'Перевизначення для пристрою:', 'Apparaatoverschrijving:')}{' '}
                {apparaat === 'computer'
                  ? tr(taal, 'ПК', 'Computer')
                  : apparaat === 'tablet'
                    ? tr(taal, 'Планшет', 'Tablet')
                    : tr(taal, 'Телефон', 'Telefoon')}
              </strong>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
                <input
                  type="checkbox"
                  disabled={!magBewerken}
                  checked={Boolean(appOverride.verborgen)}
                  onChange={(e) =>
                    update((o) => ({
                      ...o,
                      perApparaat: {
                        ...(o.perApparaat ?? {}),
                        [apparaat]: { ...(o.perApparaat?.[apparaat] ?? {}), verborgen: e.target.checked },
                      },
                    }))
                  }
                />
                <span>{tr(taal, 'Приховати на цьому пристрої', 'Verbergen op dit apparaat')}</span>
              </label>

              <div className="pb-twee-kol" style={{ marginTop: '8px' }}>
                <label className="pb-veld">
                  <span>{tr(taal, 'Ширина тут', 'Breedte hier')}</span>
                  <input
                    type="number"
                    min={16}
                    max={4000}
                    disabled={!magBewerken}
                    value={appOverride.stijl?.breedte ?? ''}
                    placeholder={String(knoop.stijl.breedte ?? 'auto')}
                    onChange={(e) =>
                      update((o) => ({
                        ...o,
                        perApparaat: {
                          ...(o.perApparaat ?? {}),
                          [apparaat]: {
                            ...(o.perApparaat?.[apparaat] ?? {}),
                            stijl: {
                              ...(o.perApparaat?.[apparaat]?.stijl ?? {}),
                              breedte: e.target.value ? Number(e.target.value) : undefined,
                            },
                          },
                        },
                      }))
                    }
                  />
                </label>
                <label className="pb-veld">
                  <span>{tr(taal, 'Шрифт тут', 'Tekstgrootte hier')}</span>
                  <input
                    type="number"
                    min={10}
                    max={120}
                    disabled={!magBewerken}
                    value={appOverride.stijl?.tekstgrootte ?? ''}
                    placeholder={String(knoop.stijl.tekstgrootte ?? 16)}
                    onChange={(e) =>
                      update((o) => ({
                        ...o,
                        perApparaat: {
                          ...(o.perApparaat ?? {}),
                          [apparaat]: {
                            ...(o.perApparaat?.[apparaat] ?? {}),
                            stijl: {
                              ...(o.perApparaat?.[apparaat]?.stijl ?? {}),
                              tekstgrootte: e.target.value ? Number(e.target.value) : undefined,
                            },
                          },
                        },
                      }))
                    }
                  />
                </label>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
}
