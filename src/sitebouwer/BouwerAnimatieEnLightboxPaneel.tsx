// SITEBOUWER-004 (Етап 4) — конфігуратор SVG-роздільників секцій, анімацій появи (з prefers-reduced-motion)
// та чисто-CSS спливних вікон (Lightbox), сумісних із суворим VITRINE_CSP без JavaScript.
import { useState } from 'react';
import { Eye, Layers, Plus, Sparkles, Trash2, Wand2 } from 'lucide-react';
import {
  bouwAnimatiesCss,
  bouwLightboxHtmlEnCss,
  bouwSectieVerdelerSvg,
  normaliseerAnimatie,
  normaliseerVerdeler,
  type AnimatieInstelling,
  type AnimatieSoort,
  type SectieVerdeler,
  type SiteLightbox,
  type VerdelerSoort,
} from '../../shared/sitebouwer-animaties';
import { maakId, type BouwerTaal } from '../../shared/sitebouwer-model';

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

const ANIMATIE_OPTIES: ReadonlyArray<{ id: AnimatieSoort; uk: string; nl: string }> = [
  { id: 'geen', uk: 'Без анімації', nl: 'Geen animatie' },
  { id: 'fade-in', uk: 'Плавна поява (Fade In)', nl: 'Vervagen (Fade In)' },
  { id: 'fade-up', uk: 'Виїзд знизу (Fade Up)', nl: 'Omhoog zweven (Fade Up)' },
  { id: 'zoom-in', uk: 'Наближення (Zoom In)', nl: 'Inzoomen (Zoom In)' },
  { id: 'slide-links', uk: 'Зсув зліва (Slide Left)', nl: 'Van links schuiven' },
  { id: 'slide-rechts', uk: 'Зсув справа (Slide Right)', nl: 'Van rechts schuiven' },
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
  const [tab, setTab] = useState<'verdeler' | 'animatie' | 'lightbox'>('verdeler');
  const [previewActief, setPreviewActief] = useState(false);

  const normVerdeler = normaliseerVerdeler(verdeler);
  const normAnimatie = normaliseerAnimatie(animatie);
  const svgVoorbeeldCode = bouwSectieVerdelerSvg(normVerdeler);
  const animCssCode = bouwAnimatiesCss([{ selector: '.sb-el-actief', animatie: normAnimatie }]);
  const lbUitvoer = bouwLightboxHtmlEnCss(lightboxes, taal);

  const voegLightboxToe = () => {
    const nieuw: SiteLightbox = {
      id: maakId('lb'),
      naam: uk ? `Вікно ${lightboxes.length + 1}` : `Lightbox ${lightboxes.length + 1}`,
      titel: uk ? 'Спеціальна пропозиція' : 'Speciale aanbieding',
      tekst: uk
        ? 'Це спливне вікно працює виключно на чистому CSS без скриптів і не порушує суворий CSP.'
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
    <section className='sb-nieuw-kaart' aria-label={uk ? 'Анімації, роздільники та спливні вікна' : 'Animaties, verdelers en lightboxes'}>
      <header className='sb-beheer-kop'>
        <div>
          <h3><Wand2 size={18} /> {uk ? 'Ефекти, роздільники та Lightbox' : 'Effecten, verdelers en Lightbox'}</h3>
          <p>
            {uk
              ? 'Плавні SVG-переходи між секціями, повага до prefers-reduced-motion і чисто-CSS вікна без <script>.'
              : 'Vloeiende SVG-sectieovergangen, respect voor prefers-reduced-motion en pure-CSS lightboxes zonder <script>.'}
          </p>
        </div>
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'verdeler' ? 'is-actief' : ''} onClick={() => setTab('verdeler')}>
            <Layers size={14} /> {uk ? 'Роздільники' : 'Verdelers'}
          </button>
          <button type='button' className={tab === 'animatie' ? 'is-actief' : ''} onClick={() => setTab('animatie')}>
            <Sparkles size={14} /> {uk ? 'Анімації' : 'Animaties'}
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
            {uk ? 'Ефект появи елемента' : 'Ingangsanimatie van element'}
            <select
              value={normAnimatie.soort}
              onChange={(e) => onWijzigAnimatie({ ...normAnimatie, soort: e.target.value as AnimatieSoort })}
            >
              {ANIMATIE_OPTIES.map((o) => (
                <option key={o.id} value={o.id}>{uk ? o.uk : o.nl}</option>
              ))}
            </select>
          </label>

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

          <pre style={{ margin: 0, padding: '10px', borderRadius: '8px', background: 'var(--surface)', overflowX: 'auto', fontSize: '12px' }}>
            {animCssCode}
          </pre>
        </div>
      )}

      {tab === 'lightbox' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-nieuw-acties'>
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
                        <option value='knop'>{uk ? 'Після натискання кнопки (:target)' : 'Na klik op knop (:target)'}</option>
                        <option value='tijd'>{uk ? 'Автоматично за таймером CSS' : 'Automatisch via CSS-timer'}</option>
                      </select>
                    </label>
                  </div>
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
    </section>
  );
}
