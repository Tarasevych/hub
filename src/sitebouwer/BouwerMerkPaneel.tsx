// SITEBOUWER-009 — студія глобального «Бренду» (SB-VNEXT-18..21):
// 2 основні кольори + 3 відтінки з блокуванням + 4 акценти + збережені, живий WCAG AA/AAA чекер + 1-клік фікс,
// 9 токенів типографіки (H1-H6, P1-P3) із каскадом, 3×4×6 конструктор кнопок, пресети карток і ліній.
import { useState } from 'react';
import {
  CheckCircle2, ChevronDown, Lock, Palette, Plus, Sparkles, Trash2, Type, Unlock, Wand2, X,
} from 'lucide-react';
import {
  BRAND_KITS_V2,
  KNOP_ACCORDEONS,
  KNOP_STATEN,
  KNOP_VARIANTEN,
  TYPO_TOKEN_VOLGORDE,
  controleerContrast,
  losContrastOp,
  maakStandaardMerkSysteem,
  pasTypoCascadeToe,
  werkMerkPrimairKleurBij,
  type KnopAccordeonId,
  type KnopStaat,
  type KnopVariant,
  type MerkOntwerpSysteem,
  type TypoTokenId,
} from '../../shared/sitebouwer-merk';
import type { BouwerTaal, SiteDocument } from '../../shared/sitebouwer-model';

export interface BouwerMerkPaneelProps {
  taal: BouwerTaal;
  doc: SiteDocument;
  onUpdateDocument: (nieuwDoc: SiteDocument) => void;
  onSluiten?: () => void;
}

type MerkTab = 'kleuren' | 'typografie' | 'knoppen' | 'kaders';

const FONT_KEUZES = [
  '"Segoe UI", system-ui, -apple-system, sans-serif',
  'Georgia, "Times New Roman", serif',
  '"Courier New", monospace',
  'Verdana, sans-serif',
];

const ACCORDEON_LABELS: Record<KnopAccordeonId, { uk: string; nl: string }> = {
  vulling: { uk: 'Заливка (Vulling)', nl: 'Vulling' },
  rand: { uk: 'Рамка (Rand)', nl: 'Rand' },
  hoekradius: { uk: 'Скруглення кутів (Hoekradius)', nl: 'Hoekradius' },
  schaduw: { uk: 'Тінь (Schaduw)', nl: 'Schaduw' },
  intervallen: { uk: 'Відступи (Intervallen)', nl: 'Intervallen' },
  indeling: { uk: 'Компонування іконки (Indeling)', nl: 'Indeling' },
};

const STAAT_LABELS: Record<KnopStaat, { uk: string; nl: string }> = {
  regulier: { uk: 'Звичайний', nl: 'Regulier' },
  zweef: { uk: 'Наведення (Hover)', nl: 'Zweef' },
  actief: { uk: 'Натискання (Active)', nl: 'Actief' },
  uitgeschakeld: { uk: 'Вимкнено (Disabled)', nl: 'Uitgeschakeld' },
};

const VARIANT_LABELS: Record<KnopVariant, { uk: string; nl: string }> = {
  primair: { uk: 'Основна', nl: 'Primair' },
  secundair: { uk: 'Другорядна', nl: 'Secundair' },
  extra: { uk: 'Додаткова', nl: 'Extra' },
};

export default function BouwerMerkPaneel({
  taal,
  doc,
  onUpdateDocument,
  onSluiten,
}: BouwerMerkPaneelProps) {
  const uk = taal === 'uk';
  const merk: MerkOntwerpSysteem = doc.site.merkSysteem ?? maakStandaardMerkSysteem(doc.site.thema);
  const [tab, setTab] = useState<MerkTab>('kleuren');
  const [actiefTypo, setActiefTypo] = useState<TypoTokenId>('H1');
  const [knopVariant, setKnopVariant] = useState<KnopVariant>('primair');
  const [knopStaat, setKnopStaat] = useState<KnopStaat>('regulier');
  const [openAccordeon, setOpenAccordeon] = useState<KnopAccordeonId>('vulling');
  const [nieuwKleur, setNieuwKleur] = useState<string>('#0f766e');

  const bewaarMerk = (volgendMerk: MerkOntwerpSysteem, extraThema = true) => {
    onUpdateDocument({
      ...doc,
      site: {
        ...doc.site,
        merkSysteem: volgendMerk,
        thema: extraThema
          ? {
            ...doc.site.thema,
            primair: volgendMerk.primair[0].basisHex,
            secundair: volgendMerk.primair[1].basisHex,
            kopLettertype: volgendMerk.typografie.H1.lettertype,
            tekstLettertype: volgendMerk.typografie.P2.lettertype,
          }
          : doc.site.thema,
      },
    });
  };

  const wisselTintLock = (slotIdx: 0 | 1, tintIdx: 0 | 1 | 2) => {
    const kopieTinten = merk.primair[slotIdx].tinten.map((t, i) =>
      i === tintIdx ? { ...t, vergrendeld: !t.vergrendeld } : t,
    ) as MerkOntwerpSysteem['primair'][0]['tinten'];
    const primair: MerkOntwerpSysteem['primair'] = slotIdx === 0
      ? [{ ...merk.primair[0], tinten: kopieTinten }, merk.primair[1]]
      : [merk.primair[0], { ...merk.primair[1], tinten: kopieTinten }];
    bewaarMerk({ ...merk, primair }, false);
  };

  const contrastParen = [
    {
      id: 'prim-btn',
      label: uk ? 'Основна кнопка (текст / тло)' : 'Primaire knop (tekst / vulling)',
      fg: merk.knoppen.primair.regulier.vulling.tekstKleur || '#ffffff',
      bg: merk.primair[0].basisHex,
      fix: () => {
        const fixed = losContrastOp(
          merk.knoppen.primair.regulier.vulling.tekstKleur || '#ffffff',
          merk.primair[0].basisHex,
          4.5,
        );
        bewaarMerk({
          ...merk,
          knoppen: {
            ...merk.knoppen,
            primair: {
              ...merk.knoppen.primair,
              regulier: {
                ...merk.knoppen.primair.regulier,
                vulling: { ...merk.knoppen.primair.regulier.vulling, tekstKleur: fixed },
              },
            },
          },
        }, false);
      },
    },
    {
      id: 'tekst-bg',
      label: uk ? 'Основний текст / тло сайту' : 'Tekst / site-achtergrond',
      fg: doc.site.thema.tekst,
      bg: doc.site.thema.achtergrond,
      fix: () => {
        const fixed = losContrastOp(doc.site.thema.tekst, doc.site.thema.achtergrond, 4.5);
        onUpdateDocument({
          ...doc,
          site: { ...doc.site, thema: { ...doc.site.thema, tekst: fixed } },
        });
      },
    },
    {
      id: 'accent-bg',
      label: uk ? 'Акцент 1 / світле тло' : 'Accent 1 / lichte achtergrond',
      fg: merk.accenten[0],
      bg: doc.site.thema.achtergrond,
      fix: () => {
        const fixed = losContrastOp(merk.accenten[0], doc.site.thema.achtergrond, 4.5);
        const accenten: MerkOntwerpSysteem['accenten'] = [fixed, merk.accenten[1], merk.accenten[2], merk.accenten[3]];
        bewaarMerk({ ...merk, accenten }, false);
      },
    },
  ];

  const actStaat = merk.knoppen[knopVariant][knopStaat];
  const updateKnopVeld = (groep: KnopAccordeonId, sleutel: string, waarde: string) => {
    const nextStaat = {
      ...actStaat,
      [groep]: { ...actStaat[groep], [sleutel]: waarde },
    };
    bewaarMerk({
      ...merk,
      knoppen: {
        ...merk.knoppen,
        [knopVariant]: {
          ...merk.knoppen[knopVariant],
          [knopStaat]: nextStaat,
        },
      },
    }, false);
  };

  const actTypoObj = merk.typografie[actiefTypo];

  return (
    <aside className='sb-merk-paneel' aria-label={uk ? 'Дизайн-система бренду' : 'Merksysteem'}>
      <header className='sb-merk-kop'>
        <div className='sb-merk-titel'>
          <Palette size={16} />
          <strong>{uk ? 'Бренд і стиль сайту' : 'Merk & Ontwerpsysteem'}</strong>
        </div>
        {onSluiten && (
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
            <X size={15} />
          </button>
        )}
      </header>

      <div className='sb-merk-kits'>
        <label>
          <span>{uk ? 'Швидкий пресет бренду' : 'Merkpreset'}</span>
          <select
            value=''
            onChange={(e) => {
              const gekozen = BRAND_KITS_V2.find((k) => k.id === e.target.value);
              if (gekozen) bewaarMerk(gekozen.merk, true);
            }}
          >
            <option value=''>{uk ? 'Оберіть пресет…' : 'Kies preset…'}</option>
            {BRAND_KITS_V2.map((k) => (
              <option key={k.id} value={k.id}>{uk ? k.naam.uk : k.naam.nl}</option>
            ))}
          </select>
        </label>
      </div>

      <div className='sb-merk-tabs' role='tablist'>
        <button type='button' role='tab' aria-selected={tab === 'kleuren'} className={tab === 'kleuren' ? 'is-actief' : ''} onClick={() => setTab('kleuren')}>
          {uk ? 'Кольори' : 'Kleuren'}
        </button>
        <button type='button' role='tab' aria-selected={tab === 'typografie'} className={tab === 'typografie' ? 'is-actief' : ''} onClick={() => setTab('typografie')}>
          {uk ? 'Типографіка' : 'Typografie'}
        </button>
        <button type='button' role='tab' aria-selected={tab === 'knoppen'} className={tab === 'knoppen' ? 'is-actief' : ''} onClick={() => setTab('knoppen')}>
          {uk ? 'Кнопки' : 'Knoppen'}
        </button>
        <button type='button' role='tab' aria-selected={tab === 'kaders'} className={tab === 'kaders' ? 'is-actief' : ''} onClick={() => setTab('kaders')}>
          {uk ? 'Контейнери' : 'Kaders'}
        </button>
      </div>

      <div className='sb-merk-inhoud'>
        {tab === 'kleuren' && (
          <div className='sb-merk-sectie'>
            <h4>{uk ? 'Основні кольори (2 × 3 відтінки)' : 'Primaire kleuren (2 × 3 tinten)'}</h4>
            {([0, 1] as const).map((slotIdx) => {
              const slot = merk.primair[slotIdx];
              return (
                <div key={slotIdx} className='sb-merk-kleur-kaart'>
                  <div className='sb-merk-kleur-basis'>
                    <span>{uk ? `Основний ${slotIdx + 1}` : `Primair ${slotIdx + 1}`}</span>
                    <input
                      type='color'
                      value={/^#[0-9a-f]{6}$/i.test(slot.basisHex) ? slot.basisHex : '#0f766e'}
                      onChange={(e) => bewaarMerk(werkMerkPrimairKleurBij(merk, slotIdx, e.target.value))}
                    />
                    <code>{slot.basisHex}</code>
                  </div>
                  <div className='sb-merk-tinten-rij'>
                    {slot.tinten.map((t, tintIdx) => (
                      <div key={tintIdx} className='sb-merk-tint-chip'>
                        <span className='sb-merk-swatch' style={{ background: t.hex }} />
                        <small>{t.hex}</small>
                        <button
                          type='button'
                          className='sb-merk-lock'
                          title={t.vergrendeld ? (uk ? 'Розблокувати відтінок' : 'Tint ontgrendelen') : (uk ? 'Заблокувати відтінок' : 'Tint vergrendelen')}
                          onClick={() => wisselTintLock(slotIdx, tintIdx as 0 | 1 | 2)}
                        >
                          {t.vergrendeld ? <Lock size={11} /> : <Unlock size={11} />}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            <h4>{uk ? '4 акцентні кольори' : '4 accentkleuren'}</h4>
            <div className='sb-merk-accenten-rij'>
              {merk.accenten.map((hex, i) => (
                <label key={i} className='sb-merk-accent-item'>
                  <input
                    type='color'
                    value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#0f766e'}
                    onChange={(e) => {
                      const next = [...merk.accenten] as MerkOntwerpSysteem['accenten'];
                      next[i] = e.target.value;
                      bewaarMerk({ ...merk, accenten: next }, false);
                    }}
                  />
                  <small>A{i + 1}</small>
                </label>
              ))}
            </div>

            <h4>{uk ? 'Збережені кольори' : 'Opgeslagen kleuren'}</h4>
            <div className='sb-merk-opgeslagen'>
              {merk.opgeslagenKleuren.map((hex, idx) => (
                <div key={`${hex}-${idx}`} className='sb-merk-opg-chip'>
                  <span className='sb-merk-swatch' style={{ background: hex }} />
                  <code>{hex}</code>
                  <button
                    type='button'
                    title={uk ? 'Прибрати' : 'Verwijderen'}
                    onClick={() => bewaarMerk({
                      ...merk,
                      opgeslagenKleuren: merk.opgeslagenKleuren.filter((_, i) => i !== idx),
                    }, false)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
              <div className='sb-merk-opg-nieuw'>
                <input type='color' value={nieuwKleur} onChange={(e) => setNieuwKleur(e.target.value)} />
                <button
                  type='button'
                  className='sb-actie-btn'
                  onClick={() => {
                    if (!merk.opgeslagenKleuren.includes(nieuwKleur)) {
                      bewaarMerk({ ...merk, opgeslagenKleuren: [...merk.opgeslagenKleuren, nieuwKleur] }, false);
                    }
                  }}
                >
                  <Plus size={12} /> {uk ? 'Додати' : 'Toevoegen'}
                </button>
              </div>
            </div>

            <h4>{uk ? 'Живий контроль контрасту WCAG AA / AAA' : 'Live WCAG AA / AAA contrastcontrole'}</h4>
            <div className='sb-merk-wcag-lijst'>
              {contrastParen.map((p) => {
                const res = controleerContrast(p.fg, p.bg);
                return (
                  <div key={p.id} className={`sb-merk-wcag-rij ${res.aaNormaal ? 'is-ok' : 'is-laag'}`}>
                    <div>
                      <strong>{p.label}</strong>
                      <div className='sb-merk-wcag-badges'>
                        <span>{res.ratio.toFixed(2)}:1</span>
                        <span className={res.aaNormaal ? 'is-pass' : 'is-fail'}>AA {res.aaNormaal ? 'OK' : '<4.5'}</span>
                        <span className={res.aaaNormaal ? 'is-pass' : 'is-fail'}>AAA {res.aaaNormaal ? 'OK' : '<7.0'}</span>
                      </div>
                    </div>
                    {!res.aaNormaal ? (
                      <button type='button' className='sb-actie-btn' onClick={p.fix}>
                        <Wand2 size={12} /> {uk ? 'Виправити (1 клік)' : '1-klik herstel'}
                      </button>
                    ) : (
                      <CheckCircle2 size={15} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'typografie' && (
          <div className='sb-merk-sectie'>
            <div className='sb-merk-typo-chips'>
              {TYPO_TOKEN_VOLGORDE.map((tok) => (
                <button
                  key={tok}
                  type='button'
                  className={actiefTypo === tok ? 'is-actief' : ''}
                  onClick={() => setActiefTypo(tok)}
                >
                  {tok}
                </button>
              ))}
            </div>

            <div className='sb-insp-veldengroep'>
              <label>{uk ? 'Шрифт' : 'Lettertype'}
                <select
                  value={actTypoObj.lettertype}
                  onChange={(e) => {
                    const next = {
                      ...merk,
                      typografie: { ...merk.typografie, [actiefTypo]: { ...actTypoObj, lettertype: e.target.value } },
                    };
                    bewaarMerk(next, true);
                  }}
                >
                  {FONT_KEUZES.map((f) => <option key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</option>)}
                </select>
              </label>

              <div className='sb-insp-grid2'>
                <label>{uk ? 'Комп’ютер (px)' : 'Desktop (px)'}
                  <input
                    type='number'
                    min={11}
                    max={120}
                    value={actTypoObj.groottePx}
                    onChange={(e) => bewaarMerk({
                      ...merk,
                      typografie: { ...merk.typografie, [actiefTypo]: { ...actTypoObj, groottePx: Math.max(11, Number(e.target.value) || 16) } },
                    }, false)}
                  />
                </label>
                <label>{uk ? 'Мобільний (px)' : 'Mobiel (px)'}
                  <input
                    type='number'
                    min={12}
                    max={80}
                    value={actTypoObj.mobielGroottePx}
                    onChange={(e) => bewaarMerk({
                      ...merk,
                      typografie: { ...merk.typografie, [actiefTypo]: { ...actTypoObj, mobielGroottePx: Math.max(12, Number(e.target.value) || 14) } },
                    }, false)}
                  />
                </label>
              </div>

              <div className='sb-insp-grid2'>
                <label>{uk ? 'Насиченість' : 'Gewicht'}
                  <select
                    value={actTypoObj.gewicht}
                    onChange={(e) => bewaarMerk({
                      ...merk,
                      typografie: { ...merk.typografie, [actiefTypo]: { ...actTypoObj, gewicht: Number(e.target.value) || 400 } },
                    }, false)}
                  >
                    {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </label>
                <label>{uk ? 'Інтервал рядків' : 'Regelhoogte'}
                  <input
                    type='number'
                    min={0.9}
                    max={2.6}
                    step={0.05}
                    value={actTypoObj.regelhoogte}
                    onChange={(e) => bewaarMerk({
                      ...merk,
                      typografie: { ...merk.typografie, [actiefTypo]: { ...actTypoObj, regelhoogte: Number(e.target.value) || 1.4 } },
                    }, false)}
                  />
                </label>
              </div>

              <div className='sb-insp-grid2'>
                <label>{uk ? 'Трекінг (px)' : 'Letterspatiëring (px)'}
                  <input
                    type='number'
                    min={-4}
                    max={20}
                    step={0.2}
                    value={actTypoObj.letterSpatieringPx}
                    onChange={(e) => bewaarMerk({
                      ...merk,
                      typografie: { ...merk.typografie, [actiefTypo]: { ...actTypoObj, letterSpatieringPx: Number(e.target.value) || 0 } },
                    }, false)}
                  />
                </label>
                <label>{uk ? 'Регістр' : 'Teksttransform'}
                  <select
                    value={actTypoObj.tekstTransform ?? 'none'}
                    onChange={(e) => bewaarMerk({
                      ...merk,
                      typografie: { ...merk.typografie, [actiefTypo]: { ...actTypoObj, tekstTransform: e.target.value as 'none' | 'uppercase' | 'lowercase' | 'capitalize' } },
                    }, false)}
                  >
                    <option value='none'>None</option>
                    <option value='uppercase'>UPPERCASE</option>
                    <option value='lowercase'>lowercase</option>
                    <option value='capitalize'>Capitalize</option>
                  </select>
                </label>
              </div>

              <button
                type='button'
                className='sb-btn-pub'
                onClick={() => onUpdateDocument(pasTypoCascadeToe(doc, actiefTypo, merk))}
              >
                <Type size={14} /> {uk ? `Застосувати ${actiefTypo} до сайту (зберігає локальні правки)` : `${actiefTypo} toepassen op hele site`}
              </button>
            </div>
          </div>
        )}

        {tab === 'knoppen' && (
          <div className='sb-merk-sectie'>
            <div className='sb-merk-typo-chips'>
              {KNOP_VARIANTEN.map((v) => (
                <button key={v} type='button' className={knopVariant === v ? 'is-actief' : ''} onClick={() => setKnopVariant(v)}>
                  {uk ? VARIANT_LABELS[v].uk : VARIANT_LABELS[v].nl}
                </button>
              ))}
            </div>
            <div className='sb-merk-typo-chips'>
              {KNOP_STATEN.map((st) => (
                <button key={st} type='button' className={knopStaat === st ? 'is-actief' : ''} onClick={() => setKnopStaat(st)}>
                  {uk ? STAAT_LABELS[st].uk : STAAT_LABELS[st].nl}
                </button>
              ))}
            </div>

            <div className='sb-merk-knop-preview'>
              <button
                type='button'
                style={{
                  background: actStaat.vulling.achtergrond,
                  color: actStaat.vulling.tekstKleur,
                  opacity: Number(actStaat.vulling.opacity || '1'),
                  border: `${actStaat.rand.breedtePx || 0}px ${actStaat.rand.stijl || 'solid'} ${actStaat.rand.kleur || 'transparent'}`,
                  borderRadius: `${actStaat.hoekradius.straalPx || 10}px`,
                  boxShadow: actStaat.schaduw.css || 'none',
                  padding: `${actStaat.intervallen.paddingY || 12}px ${actStaat.intervallen.paddingX || 22}px`,
                  gap: `${actStaat.intervallen.gapPx || 8}px`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  flexDirection: actStaat.indeling.icoonPlaats === 'rechts' ? 'row-reverse' : 'row',
                }}
              >
                <Sparkles size={14} />
                <span>{uk ? 'Приклад кнопки' : 'Voorbeeldknop'}</span>
              </button>
            </div>

            <div className='sb-merk-accordeons'>
              {KNOP_ACCORDEONS.map((acc) => {
                const open = openAccordeon === acc;
                return (
                  <div key={acc} className='sb-merk-acc'>
                    <button type='button' className='sb-merk-acc-kop' onClick={() => setOpenAccordeon(acc)}>
                      <span>{uk ? ACCORDEON_LABELS[acc].uk : ACCORDEON_LABELS[acc].nl}</span>
                      <ChevronDown size={14} />
                    </button>
                    {open && (
                      <div className='sb-merk-acc-body'>
                        {acc === 'vulling' && (
                          <div className='sb-insp-grid2'>
                            <label>{uk ? 'Тло' : 'Achtergrond'}
                              <input type='color' value={/^#[0-9a-f]{6}$/i.test(actStaat.vulling.achtergrond || '') ? actStaat.vulling.achtergrond : '#0f766e'} onChange={(e) => updateKnopVeld('vulling', 'achtergrond', e.target.value)} />
                            </label>
                            <label>{uk ? 'Текст' : 'Tekstkleur'}
                              <input type='color' value={/^#[0-9a-f]{6}$/i.test(actStaat.vulling.tekstKleur || '') ? actStaat.vulling.tekstKleur : '#ffffff'} onChange={(e) => updateKnopVeld('vulling', 'tekstKleur', e.target.value)} />
                            </label>
                          </div>
                        )}
                        {acc === 'rand' && (
                          <div className='sb-insp-grid2'>
                            <label>{uk ? 'Товщина (px)' : 'Breedte (px)'}
                              <input type='number' min={0} max={8} value={Number(actStaat.rand.breedtePx || 0)} onChange={(e) => updateKnopVeld('rand', 'breedtePx', e.target.value)} />
                            </label>
                            <label>{uk ? 'Колір' : 'Kleur'}
                              <input type='color' value={/^#[0-9a-f]{6}$/i.test(actStaat.rand.kleur || '') ? actStaat.rand.kleur : '#0f766e'} onChange={(e) => updateKnopVeld('rand', 'kleur', e.target.value)} />
                            </label>
                          </div>
                        )}
                        {acc === 'hoekradius' && (
                          <label>{uk ? 'Радіус кутів (px)' : 'Hoekradius (px)'}
                            <input type='number' min={0} max={999} value={Number(actStaat.hoekradius.straalPx || 12)} onChange={(e) => updateKnopVeld('hoekradius', 'straalPx', e.target.value)} />
                          </label>
                        )}
                        {acc === 'schaduw' && (
                          <label>{uk ? 'Тінь CSS' : 'Schaduw CSS'}
                            <input value={actStaat.schaduw.css || 'none'} onChange={(e) => updateKnopVeld('schaduw', 'css', e.target.value)} />
                          </label>
                        )}
                        {acc === 'intervallen' && (
                          <div className='sb-insp-grid2'>
                            <label>Padding X (px)<input type='number' min={4} max={80} value={Number(actStaat.intervallen.paddingX || 20)} onChange={(e) => updateKnopVeld('intervallen', 'paddingX', e.target.value)} /></label>
                            <label>Padding Y (px)<input type='number' min={4} max={48} value={Number(actStaat.intervallen.paddingY || 12)} onChange={(e) => updateKnopVeld('intervallen', 'paddingY', e.target.value)} /></label>
                          </div>
                        )}
                        {acc === 'indeling' && (
                          <div className='sb-insp-grid2'>
                            <label>{uk ? 'Іконка' : 'Icoonpositie'}
                              <select value={actStaat.indeling.icoonPlaats || 'links'} onChange={(e) => updateKnopVeld('indeling', 'icoonPlaats', e.target.value)}>
                                <option value='links'>{uk ? 'Зліва' : 'Links'}</option>
                                <option value='rechts'>{uk ? 'Справа' : 'Rechts'}</option>
                              </select>
                            </label>
                            <label>{uk ? 'Ширина' : 'Breedtemodus'}
                              <select value={actStaat.indeling.breedteModus || 'auto'} onChange={(e) => updateKnopVeld('indeling', 'breedteModus', e.target.value)}>
                                <option value='auto'>Auto</option>
                                <option value='volledig'>{uk ? 'Повна ширина' : 'Volledige breedte'}</option>
                              </select>
                            </label>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'kaders' && (
          <div className='sb-merk-sectie'>
            <h4>{uk ? 'Пресет контейнера (Kader)' : 'Containerpreset'}</h4>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Тло' : 'Achtergrond'}
                <input type='color' value={/^#[0-9a-f]{6}$/i.test(merk.kaderPreset.achtergrond || '') ? merk.kaderPreset.achtergrond : '#f8fafc'} onChange={(e) => bewaarMerk({ ...merk, kaderPreset: { ...merk.kaderPreset, achtergrond: e.target.value } }, false)} />
              </label>
              <label>{uk ? 'Рамка' : 'Randkleur'}
                <input type='color' value={/^#[0-9a-f]{6}$/i.test(merk.kaderPreset.randKleur || '') ? merk.kaderPreset.randKleur : '#cbd5e1'} onChange={(e) => bewaarMerk({ ...merk, kaderPreset: { ...merk.kaderPreset, randKleur: e.target.value } }, false)} />
              </label>
              <label>{uk ? 'Радіус (px)' : 'Straal (px)'}
                <input type='number' min={0} max={64} value={Number(merk.kaderPreset.hoekradiusPx || 12)} onChange={(e) => bewaarMerk({ ...merk, kaderPreset: { ...merk.kaderPreset, hoekradiusPx: e.target.value } }, false)} />
              </label>
              <label>{uk ? 'Відступ (px)' : 'Padding (px)'}
                <input type='number' min={0} max={80} value={Number(merk.kaderPreset.paddingPx || 24)} onChange={(e) => bewaarMerk({ ...merk, kaderPreset: { ...merk.kaderPreset, paddingPx: e.target.value } }, false)} />
              </label>
            </div>

            <h4>{uk ? 'Пресет роздільної лінії (Lijn)' : 'Lijnpreset'}</h4>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Колір лінії' : 'Lijnkleur'}
                <input type='color' value={/^#[0-9a-f]{6}$/i.test(merk.lijnPreset.kleur || '') ? merk.lijnPreset.kleur : '#cbd5e1'} onChange={(e) => bewaarMerk({ ...merk, lijnPreset: { ...merk.lijnPreset, kleur: e.target.value } }, false)} />
              </label>
              <label>{uk ? 'Товщина (px)' : 'Dikte (px)'}
                <input type='number' min={1} max={12} value={Number(merk.lijnPreset.diktePx || 1)} onChange={(e) => bewaarMerk({ ...merk, lijnPreset: { ...merk.lijnPreset, diktePx: e.target.value } }, false)} />
              </label>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
