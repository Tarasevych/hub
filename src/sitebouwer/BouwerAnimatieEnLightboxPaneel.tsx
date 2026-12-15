// SITEBOUWER-004 / 008 — конфігуратор SVG-роздільників секцій, 22 анімацій появи, ефектів прокручування
// (IntersectionObserver + prefers-reduced-motion) та чисто-CSS / React Lightbox без трекерів і скриптів.
import { useState } from 'react';
import { Eye, Layers, Plus, Sparkles, Trash2, Wand2 } from 'lucide-react';
import {
  bouwAnimatiesCss,
  bouwLightboxHtmlEnCss,
  bouwScrollEffectenCss,
  bouwSectieVerdelerSvg,
  normaliseerAnimatie,
  normaliseerScrollEffect,
  normaliseerVerdeler,
  type AnimatieInstelling,
  type AnimatieSoort,
  type ScrollEffectSoort,
  type SectieVerdeler,
  type SiteLightbox,
  type VerdelerSoort,
} from '../../shared/sitebouwer-animaties';
import {
  ANIMATIE_UITGEBREID_PRESETS,
  SCROLL_EFFECT_PRESETS,
} from '../../shared/sitebouwer-maskers-en-catalogus';
import { maakId, type BouwerTaal } from '../../shared/sitebouwer-model';
import { RijkLightboxWeergave } from './BouwerRijkeOnderdelen';

export interface BouwerAnimatieEnLightboxPaneelProps {
  taal: BouwerTaal;
  verdeler: SectieVerdeler;
  animatie: AnimatieInstelling;
  lightboxes: SiteLightbox[];
  onWijzigVerdeler: (next: SectieVerdeler) => void;
  onWijzigAnimatie: (next: AnimatieInstelling) => void;
  onWijzigLightboxes: (next: SiteLightbox[]) => void;
}

const VERDELER_OPTIES: ReadonlyArray<{ id: VerdelerSoort; uk: string; nl: string }> = [
  { id: 'geen', uk: 'Без роздільника', nl: 'Geen verdeler' },
  { id: 'golf', uk: 'Плавна хвиля', nl: 'Golf' },
  { id: 'schuin', uk: 'Діагональ', nl: 'Schuin' },
  { id: 'boog', uk: 'М’яка арка', nl: 'Boog' },
  { id: 'zigzag', uk: 'Зигзаг', nl: 'Zigzag' },
];

const SVG_PADEN: Record<Exclude<VerdelerSoort, 'geen'>, string> = {
  golf: 'M0,48 C240,116 480,0 720,56 C960,112 1080,28 1200,52 L1200,120 L0,120 Z',
  schuin: 'M0,16 L1200,108 L1200,120 L0,120 Z',
  boog: 'M0,120 Q600,0 1200,120 Z',
  zigzag: 'M0,84 L120,36 L240,84 L360,36 L480,84 L600,36 L720,84 L840,36 L960,84 L1080,36 L1200,84 L1200,120 L0,120 Z',
};

export default function BouwerAnimatieEnLightboxPaneel({
  taal,
  verdeler,
  animatie,
  lightboxes,
  onWijzigVerdeler,
  onWijzigAnimatie,
  onWijzigLightboxes,
}: BouwerAnimatieEnLightboxPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<'verdeler' | 'animatie' | 'scroll' | 'lightbox'>('verdeler');
  const [previewActief, setPreviewActief] = useState(false);
  const [liveLbOpen, setLiveLbOpen] = useState(false);

  const normVerdeler = normaliseerVerdeler(verdeler);
  const normAnimatie = normaliseerAnimatie(animatie);
  const normScroll = normaliseerScrollEffect(normAnimatie.scrollEffect);
  const svgVoorbeeldCode = bouwSectieVerdelerSvg(normVerdeler);
  const animCssCode = bouwAnimatiesCss([{ selector: '.sb-el-actief', animatie: normAnimatie }]);
  const scrollCssCode = bouwScrollEffectenCss();
  const lbUitvoer = bouwLightboxHtmlEnCss(lightboxes, taal);

  const voegLightboxToe = () => {
    const nieuw: SiteLightbox = {
      id: maakId('lb'),
      naam: uk ? `Вікно ${lightboxes.length + 1}` : `Lightbox ${lightboxes.length + 1}`,
      titel: uk ? 'Спеціальна пропозиція' : 'Speciale aanbieding',
      tekst: uk
        ? 'Це спливне вікно працює на чистому CSS без скриптів і не порушує суворий CSP.'
        : 'Deze lightbox werkt volledig met pure CSS zonder scripts en voldoet aan een strikte CSP.',
      knopTekst: uk ? 'Дізнатися більше' : 'Meer informatie',
      knopHref: '#contact',
      trigger: 'knop',
      vertragingSec: 4,
      achtergrond: '#ffffff',
      tekstKleur: '#0f172a',
    };
    onWijzigLightboxes([...lightboxes, nieuw]);
  };

  const werkLbBij = (id: string, patch: Partial<SiteLightbox>) => {
    onWijzigLightboxes(lightboxes.map((lb) => (lb.id === id ? { ...lb, ...patch } : lb)));
  };

  const verwijderLb = (id: string) => {
    onWijzigLightboxes(lightboxes.filter((lb) => lb.id !== id));
  };

  return (
    <section className='sb-nieuw-kaart sb-anim-paneel' aria-label={uk ? 'Анімації, роздільники та спливні вікна' : 'Animaties, verdelers en lightboxes'} style={{ position: 'relative' }}>
      <header className='sb-beheer-kop'>
        <div>
          <h3><Wand2 size={18} /> {uk ? 'Ефекти, роздільники та Lightbox' : 'Effecten, verdelers en Lightbox'}</h3>
          <p>
            {uk
              ? 'Плавні SVG-переходи, 22 анімації появи, Scroll Effects із повагою до prefers-reduced-motion і чисті вікна Lightbox.'
              : 'Vloeiende SVG-overgangen, 22 ingangsanimaties, Scroll Effects met respect voor prefers-reduced-motion en Lightboxes.'}
          </p>
        </div>
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'verdeler' ? 'is-actief' : ''} onClick={() => setTab('verdeler')}>
            <Layers size={14} /> {uk ? 'Роздільники' : 'Verdelers'}
          </button>
          <button type='button' className={tab === 'animatie' ? 'is-actief' : ''} onClick={() => setTab('animatie')}>
            <Sparkles size={14} /> {uk ? 'Анімації (22)' : 'Animaties (22)'}
          </button>
          <button type='button' className={tab === 'scroll' ? 'is-actief' : ''} onClick={() => setTab('scroll')}>
            {uk ? 'Прокручування' : 'Scroll'}
          </button>
          <button type='button' className={tab === 'lightbox' ? 'is-actief' : ''} onClick={() => setTab('lightbox')}>
            <Eye size={14} /> Lightbox ({lightboxes.length})
          </button>
        </div>
      </header>

      {tab === 'verdeler' && (
        <div className='sb-insp-veldengroep'>
          <label>
            {uk ? 'Форма переходу між секціями' : 'Vorm van de sectieverdeler'}
            <select
              value={normVerdeler.soort}
              onChange={(e) => onWijzigVerdeler({ ...normVerdeler, soort: e.target.value as VerdelerSoort })}
            >
              {VERDELER_OPTIES.map((o) => (
                <option key={o.id} value={o.id}>{uk ? o.uk : o.nl}</option>
              ))}
            </select>
          </label>

          <div className='sb-insp-grid2'>
            <label>
              {uk ? 'Колір нижньої секції' : 'Kleur van volgende sectie'}
              <input
                type='color'
                value={/^#[0-9a-f]{6}$/i.test(normVerdeler.kleur) ? normVerdeler.kleur : '#ffffff'}
                onChange={(e) => onWijzigVerdeler({ ...normVerdeler, kleur: e.target.value })}
              />
            </label>
            <label>
              {uk ? `Висота хвилі: ${normVerdeler.hoogtePx} px` : `Hoogte: ${normVerdeler.hoogtePx} px`}
              <input
                type='range'
                min={20}
                max={200}
                value={normVerdeler.hoogtePx}
                onChange={(e) => onWijzigVerdeler({ ...normVerdeler, hoogtePx: Number(e.target.value) })}
              />
            </label>
          </div>

          <label className='sb-check'>
            <input
              type='checkbox'
              checked={Boolean(normVerdeler.omgekeerd)}
              onChange={(e) => onWijzigVerdeler({ ...normVerdeler, omgekeerd: e.target.checked })}
            />
            <span>{uk ? 'Віддзеркалити по горизонталі' : 'Horizontaal spiegelen'}</span>
          </label>

          {normVerdeler.soort !== 'geen' && (
            <div style={{ border: '1px solid var(--line)', borderRadius: '10px', overflow: 'hidden', background: '#0f172a' }}>
              <svg
                viewBox='0 0 1200 120'
                preserveAspectRatio='none'
                style={{
                  display: 'block',
                  width: '100%',
                  height: `${normVerdeler.hoogtePx}px`,
                  transform: normVerdeler.omgekeerd ? 'scaleX(-1)' : undefined,
                }}
              >
                <path d={SVG_PADEN[normVerdeler.soort]} fill={normVerdeler.kleur} />
              </svg>
              <small style={{ display: 'block', padding: '6px 10px', color: '#cbd5e1' }}>
                {uk ? `Згенеровано SVG (${svgVoorbeeldCode.length} символів)` : `Gegenereerde SVG (${svgVoorbeeldCode.length} tekens)`}
              </small>
            </div>
          )}
        </div>
      )}

      {tab === 'animatie' && (
        <div className='sb-insp-veldengroep'>
          <label>
            {uk ? 'Ефект появи елемента (22 пресети)' : 'Ingangsanimatie van element (22 presets)'}
            <select
              value={normAnimatie.soort}
              onChange={(e) => onWijzigAnimatie({ ...normAnimatie, soort: e.target.value as AnimatieSoort })}
            >
              <option value='geen'>{uk ? 'Без анімації' : 'Geen animatie'}</option>
              {ANIMATIE_UITGEBREID_PRESETS.map((o) => (
                <option key={o.id} value={o.id}>{o.naam[taal]}</option>
              ))}
            </select>
          </label>

          <div className='sb-insp-grid2'>
            <label>
              {uk ? 'Запуск ефекту' : 'Startmoment'}
              <select
                value={normAnimatie.trigger ?? 'direct'}
                onChange={(e) => onWijzigAnimatie({ ...normAnimatie, trigger: e.target.value as 'direct' | 'scroll' })}
              >
                <option value='direct'>{uk ? 'Одразу при завантаженні' : 'Direct bij laden'}</option>
                <option value='scroll'>{uk ? 'У полі зору (IntersectionObserver)' : 'In beeld (IntersectionObserver)'}</option>
              </select>
            </label>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={normAnimatie.eenmalig !== false}
                onChange={(e) => onWijzigAnimatie({ ...normAnimatie, eenmalig: e.target.checked })}
              />
              <span>{uk ? 'Програвати одноразово' : 'Eenmalig afspelen'}</span>
            </label>
          </div>

          <div className='sb-insp-grid2'>
            <label>
              {uk ? `Тривалість: ${normAnimatie.duurMs} мс` : `Duur: ${normAnimatie.duurMs} ms`}
              <input
                type='range'
                min={150}
                max={2000}
                step={50}
                value={normAnimatie.duurMs}
                onChange={(e) => onWijzigAnimatie({ ...normAnimatie, duurMs: Number(e.target.value) })}
              />
            </label>
            <label>
              {uk ? `Затримка: ${normAnimatie.vertragingMs} мс` : `Vertraging: ${normAnimatie.vertragingMs} ms`}
              <input
                type='range'
                min={0}
                max={1500}
                step={50}
                value={normAnimatie.vertragingMs}
                onChange={(e) => onWijzigAnimatie({ ...normAnimatie, vertragingMs: Number(e.target.value) })}
              />
            </label>
          </div>

          <small style={{ color: 'var(--muted)' }}>
            {uk
              ? 'Доступність WCAG: правило @media (prefers-reduced-motion: reduce) автоматично вимикає рух без примусових перевизначень.'
              : 'WCAG-toegankelijkheid: @media (prefers-reduced-motion: reduce) schakelt beweging automatisch uit zonder geforceerde CSS-regels.'}
          </small>

          <pre style={{ margin: 0, padding: '10px', borderRadius: '8px', background: 'var(--surface)', overflowX: 'auto', fontSize: '12px', maxHeight: '160px' }}>
            {animCssCode}
          </pre>
        </div>
      )}

      {tab === 'scroll' && (
        <div className='sb-insp-veldengroep'>
          <label>
            {uk ? 'Ефект прокручування (Scroll Effect)' : 'Scrolleffect'}
            <select
              value={normScroll.soort}
              onChange={(e) => onWijzigAnimatie({
                ...normAnimatie,
                trigger: e.target.value === 'geen' ? normAnimatie.trigger : 'scroll',
                scrollEffect: { ...normScroll, soort: e.target.value as ScrollEffectSoort },
              })}
            >
              {SCROLL_EFFECT_PRESETS.map((sc) => (
                <option key={sc.id} value={sc.id}>{sc.naam[taal]}</option>
              ))}
            </select>
          </label>

          <div className='sb-insp-grid2'>
            <label>
              {uk ? `Інтенсивність: ${normScroll.intensiteitPct ?? 50}%` : `Intensiteit: ${normScroll.intensiteitPct ?? 50}%`}
              <input
                type='range'
                min={10}
                max={100}
                step={5}
                value={normScroll.intensiteitPct ?? 50}
                onChange={(e) => onWijzigAnimatie({
                  ...normAnimatie,
                  scrollEffect: { ...normScroll, intensiteitPct: Number(e.target.value) },
                })}
              />
            </label>
            <label>
              {uk ? `Поріг видимості: ${Math.round((normScroll.drempel ?? 0.12) * 100)}%` : `Drempel: ${Math.round((normScroll.drempel ?? 0.12) * 100)}%`}
              <input
                type='range'
                min={5}
                max={60}
                step={5}
                value={Math.round((normScroll.drempel ?? 0.12) * 100)}
                onChange={(e) => onWijzigAnimatie({
                  ...normAnimatie,
                  scrollEffect: { ...normScroll, drempel: Number(e.target.value) / 100 },
                })}
              />
            </label>
          </div>

          <small style={{ color: 'var(--muted)' }}>
            {uk
              ? 'Захист від швидкого скролу: елементи вище межі вікна миттєво отримують клас .is-zichtbaar і ніколи не зависають невидимими.'
              : 'Bescherming tegen snel scrollen: elementen boven het zichtvenster krijgen direct .is-zichtbaar en blijven nooit onzichtbaar hangen.'}
          </small>

          <pre style={{ margin: 0, padding: '10px', borderRadius: '8px', background: 'var(--surface)', overflowX: 'auto', fontSize: '12px', maxHeight: '160px' }}>
            {scrollCssCode}
          </pre>
        </div>
      )}

      {tab === 'lightbox' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-nieuw-acties'>
            {lightboxes.length > 0 && (
              <button type='button' className='secondary' onClick={() => setLiveLbOpen(true)}>
                <Eye size={14} /> {uk ? 'Відкрити прев’ю Lightbox' : 'Lightbox voorvertonen'}
              </button>
            )}
            <button type='button' className='secondary' onClick={() => setPreviewActief((v) => !v)}>
              <Eye size={14} /> {previewActief ? (uk ? 'Сховати CSS-код' : 'CSS verbergen') : (uk ? 'Показати чистий CSS/HTML' : 'Pure CSS/HTML tonen')}
            </button>
            <button type='button' className='primary' onClick={voegLightboxToe}>
              <Plus size={14} /> {uk ? 'Додати Lightbox' : 'Lightbox toevoegen'}
            </button>
          </div>

          {lightboxes.length === 0 ? (
            <div className='sb-leeg-kaart'>
              <span>{uk ? 'Ще не створено жодного спливного вікна.' : 'Nog geen lightbox-vensters aangemaakt.'}</span>
            </div>
          ) : (
            <div className='sb-insp-veldengroep'>
              {lightboxes.map((lb) => (
                <article key={lb.id} className='sb-site-kaart'>
                  <div className='sb-beheer-kop'>
                    <strong>{lb.naam}</strong>
                    <button
                      type='button'
                      className='secondary'
                      aria-label={uk ? `Видалити ${lb.naam}` : `${lb.naam} verwijderen`}
                      onClick={() => verwijderLb(lb.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className='sb-insp-grid2'>
                    <label>
                      {uk ? 'Назва кнопки / тригера' : 'Naam van knop / trigger'}
                      <input value={lb.naam} onChange={(e) => werkLbBij(lb.id, { naam: e.target.value })} />
                    </label>
                    <label>
                      {uk ? 'Спосіб показу' : 'Trigger'}
                      <select
                        value={lb.trigger}
                        onChange={(e) => werkLbBij(lb.id, { trigger: e.target.value as SiteLightbox['trigger'] })}
                      >
                        <option value='knop'>{uk ? 'Кнопка (натискання)' : 'Knop (klik)'}</option>
                        <option value='tijd'>{uk ? 'Затримка часу (секунди)' : 'Tijdvertraging (sec)'}</option>
                        <option value='uitgang'>{uk ? 'Намір виходу курсора' : 'Exit-intent (cursor)'}</option>
                        <option value='scroll_pct'>{uk ? 'Відсоток прокручування' : 'Scrollpercentage'}</option>
                      </select>
                    </label>
                  </div>
                  {(lb.trigger === 'tijd' || lb.trigger === 'scroll_pct') && (
                    <div className='sb-insp-grid2'>
                      {lb.trigger === 'tijd' && (
                        <label>
                          {uk ? 'Затримка (сек)' : 'Vertraging (sec)'}
                          <input
                            type='number'
                            min={0}
                            max={120}
                            value={lb.vertragingSec ?? Math.round((lb.vertragingMs ?? 4000) / 1000)}
                            onChange={(e) => {
                              const sec = Math.max(0, Math.min(120, Number(e.target.value) || 0));
                              werkLbBij(lb.id, { vertragingSec: sec, vertragingMs: sec * 1000 });
                            }}
                          />
                        </label>
                      )}
                      {lb.trigger === 'scroll_pct' && (
                        <label>
                          {uk ? 'Поріг прокрутки (%)' : 'Scrolldrempel (%)'}
                          <input
                            type='number'
                            min={5}
                            max={100}
                            value={lb.scrollPctDrempel ?? lb.scrollPct ?? 50}
                            onChange={(e) => {
                              const pct = Math.max(5, Math.min(100, Number(e.target.value) || 50));
                              werkLbBij(lb.id, { scrollPctDrempel: pct, scrollPct: pct });
                            }}
                          />
                        </label>
                      )}
                    </div>
                  )}
                  <label className='sb-check'>
                    <input
                      type='checkbox'
                      checked={Boolean(lb.eenmaligPerSessie)}
                      onChange={(e) => werkLbBij(lb.id, { eenmaligPerSessie: e.target.checked })}
                    />
                    <span>{uk ? 'Показувати один раз за сесію' : 'Eenmaal per sessie tonen'}</span>
                  </label>
                  <label>
                    {uk ? 'Заголовок вікна' : 'Titel van venster'}
                    <input value={lb.titel} onChange={(e) => werkLbBij(lb.id, { titel: e.target.value })} />
                  </label>
                  <label>
                    {uk ? 'Текст повідомлення' : 'Berichttekst'}
                    <textarea rows={2} value={lb.tekst} onChange={(e) => werkLbBij(lb.id, { tekst: e.target.value })} />
                  </label>
                  <div className='sb-insp-grid2'>
                    <label>
                      {uk ? 'Текст кнопки дії' : 'Knoptekst'}
                      <input value={lb.knopTekst} onChange={(e) => werkLbBij(lb.id, { knopTekst: e.target.value })} />
                    </label>
                    <label>
                      {uk ? 'Посилання кнопки' : 'Doel-URL van knop'}
                      <input value={lb.knopHref} onChange={(e) => werkLbBij(lb.id, { knopHref: e.target.value })} />
                    </label>
                  </div>
                </article>
              ))}
            </div>
          )}

          {previewActief && lbUitvoer.html && (
            <pre style={{ margin: 0, padding: '10px', borderRadius: '8px', background: 'var(--surface)', overflowX: 'auto', fontSize: '12px' }}>
              {`${lbUitvoer.triggerKnoppenHtml}\n${lbUitvoer.html}`}
            </pre>
          )}
        </div>
      )}

      <RijkLightboxWeergave
        open={liveLbOpen}
        taal={taal}
        lightboxes={lightboxes}
        onSluiten={() => setLiveLbOpen(false)}
      />
    </section>
  );
}
