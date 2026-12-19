// SITEBOUWER-008 — двомовна панель керування дизайн-системою «Бренд» (SB-VNEXT-23..25):
// палітра (2 основні + 3 похідні з замком + 4 акцентні + збережені), живий контраст WCAG AA/AAA та 1-клік автовиправлення,
// 9 токенів типографіки (H1–H6, P1–P3) із каскадним оновленням усіх сторінок зі збереженням ручних правок,
// та редактори фірмових пресетів Кнопок (4 стани × 6 секцій), Контейнерів і Ліній.
import { useMemo, useState } from 'react';
import {
  Check,
  Lock,
  Palette,
  Plus,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Wand2,
  X,
} from 'lucide-react';
import {
  KNOP_INDELINGEN,
  KNOP_PRESET_IDS,
  KNOP_STATEN,
  TYPOGRAFIE_TOKENS_VOLGORDE,
  bouwMerkCssVariabelen,
  evalueerMerkContrast,
  herstelKleurContrastEenKlik,
  merkSysteemNaarThema,
  pasMerkTypografieCascadeToe,
  themaNaarMerkSysteem,
  voegAangepasteKleurToe,
  werkMerkPaletBij,
  type KnopIndelingModus,
  type KnopPresetId,
  type KnopStaatNaam,
  type KnopStaatStijl,
  type LijnPresetStijl,
  type MerkPalet,
  type MerkSysteemTokens,
  type TekstTransformSoort,
  type TypografieTokenDef,
  type TypografieTokenId,
  type VeldPresetStijl,
} from '../../shared/sitebouwer-merk';
import { BRAND_KITS } from '../../shared/sitebouwer-sjablonen';
import type { BouwerTaal, SiteDocument } from '../../shared/sitebouwer-model';

export interface BouwerMerkPaneelProps {
  taal: BouwerTaal;
  doc: SiteDocument;
  onUpdateDoc: (nextDoc: SiteDocument) => void;
  onSluiten?: () => void;
}

type MerkTab = 'kleuren' | 'typografie' | 'presets';

const LETTERTYPE_KEUZES: ReadonlyArray<{ label: { uk: string; nl: string }; waarde: string }> = [
  { label: { uk: 'Сучасний системний (Sans)', nl: 'Systeem Sans' }, waarde: '"Segoe UI", system-ui, -apple-system, sans-serif' },
  { label: { uk: 'Редакційна антиква (Serif)', nl: 'Klassiek Serif' }, waarde: 'Georgia, "Times New Roman", serif' },
  { label: { uk: 'Геометричний гротеск', nl: 'Geometrisch Sans' }, waarde: '"Inter", "Segoe UI", system-ui, sans-serif' },
  { label: { uk: 'Технічний моноширинний', nl: 'Monospace' }, waarde: '"Cascadia Code", "Consolas", monospace' },
];

const STAAT_LABELS: Record<KnopStaatNaam, { uk: string; nl: string }> = {
  standaard: { uk: 'Стандартний', nl: 'Standaard' },
  zweven: { uk: 'Наведення', nl: 'Zweven' },
  actief: { uk: 'Активний', nl: 'Actief' },
  uitgeschakeld: { uk: 'Вимкнено', nl: 'Uitgeschakeld' },
};

const INDELING_LABELS: Record<KnopIndelingModus, { uk: string; nl: string }> = {
  tekst: { uk: 'Лише текст', nl: 'Alleen tekst' },
  tekst_en_icoon: { uk: 'Текст і значок', nl: 'Tekst & icoon' },
  icoon: { uk: 'Лише значок', nl: 'Alleen icoon' },
};

function veiligeHex(raw: string | undefined, fallback = '#0f766e'): string {
  const s = String(raw || '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s : fallback;
}

export default function BouwerMerkPaneel({
  taal,
  doc,
  onUpdateDoc,
  onSluiten,
}: BouwerMerkPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<MerkTab>('kleuren');
  const [actiefToken, setActiefToken] = useState<TypografieTokenId>('h1');
  const [actiefKnopPreset, setActiefKnopPreset] = useState<KnopPresetId>('primair');
  const [actiefKnopStaat, setActiefKnopStaat] = useState<KnopStaatNaam>('standaard');
  const [nieuweKleur, setNieuweKleur] = useState('#0ea5e9');
  const [statusMelding, setStatusMelding] = useState<string | null>(null);
  const [toonCssVars, setToonCssVars] = useState(false);

  const merk: MerkSysteemTokens = useMemo(
    () => doc.site.merkSysteem ?? themaNaarMerkSysteem(doc.site.thema),
    [doc.site.merkSysteem, doc.site.thema],
  );

  const pasMerkToe = (nextMerk: MerkSysteemTokens, melding?: string) => {
    onUpdateDoc({
      ...doc,
      site: {
        ...doc.site,
        merkSysteem: nextMerk,
        thema: merkSysteemNaarThema(nextMerk),
      },
    });
    if (melding) setStatusMelding(melding);
  };

  const wijzigPalet = (patch: Partial<MerkPalet>, melding?: string) => {
    const nextPalet = werkMerkPaletBij(merk.palet, patch);
    pasMerkToe({ ...merk, palet: nextPalet }, melding);
  };

  const wisselAfgeleideSlot = (sleutel: 'afgeleidLicht' | 'afgeleidZacht' | 'afgeleidDonker') => {
    const huidig = merk.palet[sleutel];
    wijzigPalet({
      [sleutel]: { ...huidig, ontgrendeld: !huidig.ontgrendeld },
    });
  };

  const contrastParen = useMemo(() => {
    const priKnop = merk.knopPresets.primair.staten.standaard.vulling;
    return [
      {
        id: 'tekst-bg',
        label: uk ? 'Основний текст на фоні' : 'Basistekst op achtergrond',
        fg: merk.palet.tekst,
        bg: merk.palet.achtergrond,
        eval: evalueerMerkContrast(merk.palet.tekst, merk.palet.achtergrond),
      },
      {
        id: 'tekst-surf',
        label: uk ? 'Текст на картках / поверхні' : 'Tekst op oppervlak',
        fg: merk.palet.tekst,
        bg: merk.palet.oppervlak,
        eval: evalueerMerkContrast(merk.palet.tekst, merk.palet.oppervlak),
      },
      {
        id: 'gedempt-bg',
        label: uk ? 'Другорядний текст на фоні' : 'Gedempte tekst op achtergrond',
        fg: merk.palet.gedempt,
        bg: merk.palet.achtergrond,
        eval: evalueerMerkContrast(merk.palet.gedempt, merk.palet.achtergrond),
      },
      {
        id: 'knop-pri',
        label: uk ? 'Основна кнопка (текст / тло)' : 'Primaire knop (tekst / achtergrond)',
        fg: priKnop.tekstKleur,
        bg: priKnop.achtergrond,
        eval: evalueerMerkContrast(priKnop.tekstKleur, priKnop.achtergrond),
      },
    ];
  }, [merk, uk]);

  const herstelContrastPaar = (paarId: string, doelRatio: number) => {
    if (paarId === 'tekst-bg') {
      const res = herstelKleurContrastEenKlik(merk.palet.tekst, merk.palet.achtergrond, doelRatio);
      wijzigPalet(
        { tekst: res.voorgrond, achtergrond: res.achtergrond },
        uk ? `Контраст тексту виправлено до ${res.ratio.toFixed(2)}:1` : `Tekstcontrast hersteld naar ${res.ratio.toFixed(2)}:1`,
      );
      return;
    }
    if (paarId === 'tekst-surf') {
      const res = herstelKleurContrastEenKlik(merk.palet.tekst, merk.palet.oppervlak, doelRatio);
      wijzigPalet(
        { tekst: res.voorgrond, oppervlak: res.achtergrond },
        uk ? `Контраст на поверхні виправлено до ${res.ratio.toFixed(2)}:1` : `Oppervlakcontrast hersteld naar ${res.ratio.toFixed(2)}:1`,
      );
      return;
    }
    if (paarId === 'gedempt-bg') {
      const res = herstelKleurContrastEenKlik(merk.palet.gedempt, merk.palet.achtergrond, doelRatio);
      wijzigPalet(
        { gedempt: res.voorgrond, achtergrond: res.achtergrond },
        uk ? `Контраст підписів виправлено до ${res.ratio.toFixed(2)}:1` : `Contrast gedempte tekst hersteld naar ${res.ratio.toFixed(2)}:1`,
      );
      return;
    }
    if (paarId === 'knop-pri') {
      const cur = merk.knopPresets.primair.staten.standaard;
      const res = herstelKleurContrastEenKlik(cur.vulling.tekstKleur, cur.vulling.achtergrond, doelRatio);
      const bijgewerkt: MerkSysteemTokens = {
        ...merk,
        knopPresets: {
          ...merk.knopPresets,
          primair: {
            ...merk.knopPresets.primair,
            staten: {
              ...merk.knopPresets.primair.staten,
              standaard: {
                ...cur,
                vulling: { ...cur.vulling, tekstKleur: res.voorgrond, achtergrond: res.achtergrond },
              },
            },
          },
        },
      };
      pasMerkToe(
        bijgewerkt,
        uk ? `Контраст основної кнопки піднято до ${res.ratio.toFixed(2)}:1` : `Knopcontrast hersteld naar ${res.ratio.toFixed(2)}:1`,
      );
    }
  };

  const tokenDef = merk.typografie[actiefToken];
  const wijzigToken = (patch: Partial<TypografieTokenDef>) => {
    const huidig = merk.typografie[actiefToken];
    const volgendeGrootte = patch.groottePx !== undefined ? Math.max(10, Math.min(120, Number(patch.groottePx) || 16)) : huidig.groottePx;
    const nextToken: TypografieTokenDef = {
      ...huidig,
      ...patch,
      groottePx: volgendeGrootte,
      grootteCqw: Math.round((volgendeGrootte / 1280) * 10000) / 100,
    };
    pasMerkToe({
      ...merk,
      typografie: {
        ...merk.typografie,
        [actiefToken]: nextToken,
      },
    });
  };

  const voerTypografieCascadeUit = (alleenActief = false) => {
    const uitkomst = pasMerkTypografieCascadeToe(
      { ...doc, site: { ...doc.site, merkSysteem: merk, thema: merkSysteemNaarThema(merk) } },
      merk.typografie,
      alleenActief ? actiefToken : undefined,
    );
    onUpdateDoc(uitkomst.doc);
    setStatusMelding(
      uk
        ? `Каскад виконано: оновлено ${uitkomst.bijgewerktAantal} ел., збережено ручних правок: ${uitkomst.behoudenOverridesAantal}.`
        : `Cascade uitgevoerd: ${uitkomst.bijgewerktAantal} element(en) bijgewerkt, ${uitkomst.behoudenOverridesAantal} handmatige aanpassing(en) behouden.`,
    );
  };

  const knopPreset = merk.knopPresets[actiefKnopPreset];
  const knopStaat = knopPreset.staten[actiefKnopStaat];

  const wijzigKnopStaat = (updater: (cur: KnopStaatStijl) => KnopStaatStijl) => {
    const nextStaat = updater(knopStaat);
    pasMerkToe({
      ...merk,
      knopPresets: {
        ...merk.knopPresets,
        [actiefKnopPreset]: {
          ...knopPreset,
          staten: {
            ...knopPreset.staten,
            [actiefKnopStaat]: nextStaat,
          },
        },
      },
    });
  };

  const wijzigVeldPreset = (id: string, patch: Partial<VeldPresetStijl>) => {
    pasMerkToe({
      ...merk,
      veldPresets: merk.veldPresets.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    });
  };

  const wijzigLijnPreset = (id: string, patch: Partial<LijnPresetStijl>) => {
    pasMerkToe({
      ...merk,
      lijnPresets: merk.lijnPresets.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  };

  const cssVarsPreview = useMemo(() => (toonCssVars ? bouwMerkCssVariabelen(merk) : ''), [merk, toonCssVars]);

  return (
    <section className='sb-merk-paneel' aria-label={uk ? 'Дизайн-система бренду' : 'Merk-ontwerpsysteem'}>
      <header className='sb-merk-kop'>
        <div>
          <h3><Palette size={17} /> {uk ? 'Бренд і токени дизайну' : 'Merk & ontwerptokens'}</h3>
          <small>
            {uk
              ? 'Єдині кольори з контролем WCAG, 9 стилів типографіки та фірмові пресети.'
              : 'Centrale kleuren met WCAG-controle, 9 typografiestijlen en merkpresets.'}
          </small>
        </div>
        {onSluiten && (
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
            <X size={15} />
          </button>
        )}
      </header>

      <div className='sb-merk-tabs' role='tablist'>
        <button type='button' role='tab' aria-selected={tab === 'kleuren'} className={tab === 'kleuren' ? 'is-actief' : ''} onClick={() => setTab('kleuren')}>
          <Palette size={14} /> {uk ? 'Палітра і WCAG' : 'Palet & WCAG'}
        </button>
        <button type='button' role='tab' aria-selected={tab === 'typografie'} className={tab === 'typografie' ? 'is-actief' : ''} onClick={() => setTab('typografie')}>
          <Type size={14} /> {uk ? 'Типографіка (9)' : 'Typografie (9)'}
        </button>
        <button type='button' role='tab' aria-selected={tab === 'presets'} className={tab === 'presets' ? 'is-actief' : ''} onClick={() => setTab('presets')}>
          <Sliders size={14} /> {uk ? 'Кнопки, поля, лінії' : 'Knoppen, velden, lijnen'}
        </button>
      </div>

      {statusMelding && (
        <div className='sb-merk-melding' role='status'>
          <Check size={14} />
          <span>{statusMelding}</span>
        </div>
      )}

      {tab === 'kleuren' && (
        <div className='sb-merk-sectie'>
          <div className='sb-merk-blok'>
            <strong>{uk ? 'Готові бренд-набори' : 'Startpakketten (Brand Kits)'}</strong>
            <div className='sb-merk-chips'>
              {BRAND_KITS.map((kit) => (
                <button
                  key={kit.merkId}
                  type='button'
                  className={merk.merkId === kit.merkId ? 'is-actief' : ''}
                  onClick={() => pasMerkToe(themaNaarMerkSysteem(kit), uk ? `Застосовано набір «${kit.naam}»` : `Brand Kit «${kit.naam}» toegepast`)}
                >
                  <i style={{ background: kit.primair }} />
                  <span>{kit.naam}</span>
                </button>
              ))}
            </div>
          </div>

          <div className='sb-merk-blok'>
            <strong>{uk ? '2 основні кольори бренду' : '2 primaire merkkleuren'}</strong>
            <div className='sb-merk-grid2'>
              <label className='sb-merk-kleurveld'>
                <span>{uk ? 'Основний 1' : 'Primair 1'}</span>
                <div className='sb-merk-kleurrij'>
                  <input type='color' value={veiligeHex(merk.palet.primair1)} onChange={(e) => wijzigPalet({ primair1: e.target.value })} />
                  <input value={merk.palet.primair1} onChange={(e) => wijzigPalet({ primair1: e.target.value })} aria-label='Primair 1 hex' />
                </div>
              </label>
              <label className='sb-merk-kleurveld'>
                <span>{uk ? 'Основний 2' : 'Primair 2'}</span>
                <div className='sb-merk-kleurrij'>
                  <input type='color' value={veiligeHex(merk.palet.primair2)} onChange={(e) => wijzigPalet({ primair2: e.target.value })} />
                  <input value={merk.palet.primair2} onChange={(e) => wijzigPalet({ primair2: e.target.value })} aria-label='Primair 2 hex' />
                </div>
              </label>
            </div>
          </div>

          <div className='sb-merk-blok'>
            <strong>{uk ? '3 похідні відтінки (замок автоперерахунку)' : '3 afgeleide tinten (met handmatige ontgrendeling)'}</strong>
            <div className='sb-merk-grid3'>
              {(
                [
                  ['afgeleidLicht', uk ? 'Світлий' : 'Licht'],
                  ['afgeleidZacht', uk ? 'М’який' : 'Zacht'],
                  ['afgeleidDonker', uk ? 'Темний' : 'Donker'],
                ] as const
              ).map(([sleutel, titel]) => {
                const slot = merk.palet[sleutel];
                const ontgrendeld = Boolean(slot.ontgrendeld);
                return (
                  <div key={sleutel} className='sb-merk-afgeleid-kaart'>
                    <div className='sb-merk-afgeleid-kop'>
                      <span>{titel}</span>
                      <button
                        type='button'
                        className='sb-icon-btn'
                        aria-label={ontgrendeld ? (uk ? 'Заблокувати авторозрахунок' : 'Vergrendelen') : (uk ? 'Розблокувати для ручної зміни' : 'Ontgrendelen voor aanpassing')}
                        onClick={() => wisselAfgeleideSlot(sleutel)}
                      >
                        {ontgrendeld ? <Unlock size={13} /> : <Lock size={13} />}
                      </button>
                    </div>
                    <div className='sb-merk-kleurrij'>
                      <input
                        type='color'
                        disabled={!ontgrendeld}
                        value={veiligeHex(slot.kleur)}
                        onChange={(e) => wijzigPalet({ [sleutel]: { kleur: e.target.value, ontgrendeld: true } })}
                      />
                      <code>{slot.kleur}</code>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className='sb-merk-blok'>
            <strong>{uk ? '4 акцентні кольори та поверхні' : '4 accentkleuren & oppervlakken'}</strong>
            <div className='sb-merk-grid4'>
              {(['accent1', 'accent2', 'accent3', 'accent4'] as const).map((k, idx) => (
                <label key={k} className='sb-merk-kleurveld'>
                  <span>{uk ? `Акцент ${idx + 1}` : `Accent ${idx + 1}`}</span>
                  <input type='color' value={veiligeHex(merk.palet[k])} onChange={(e) => wijzigPalet({ [k]: e.target.value })} />
                </label>
              ))}
            </div>
            <div className='sb-merk-grid5'>
              {(
                [
                  ['achtergrond', uk ? 'Фон' : 'Achtergrond'],
                  ['oppervlak', uk ? 'Поверхня' : 'Oppervlak'],
                  ['tekst', uk ? 'Текст' : 'Tekst'],
                  ['gedempt', uk ? 'Приглушений' : 'Gedempt'],
                  ['rand', uk ? 'Рамка' : 'Rand'],
                ] as const
              ).map(([k, lbl]) => (
                <label key={k} className='sb-merk-kleurveld'>
                  <span>{lbl}</span>
                  <input type='color' value={veiligeHex(merk.palet[k], '#ffffff')} onChange={(e) => wijzigPalet({ [k]: e.target.value })} />
                </label>
              ))}
            </div>
          </div>

          <div className='sb-merk-blok'>
            <strong>{uk ? 'Збережені кольори палітри' : 'Opgeslagen eigen kleuren'}</strong>
            <div className='sb-merk-kleurrij'>
              <input type='color' value={nieuweKleur} onChange={(e) => setNieuweKleur(e.target.value)} aria-label={uk ? 'Новий колір' : 'Nieuwe kleur'} />
              <button
                type='button'
                className='secondary'
                onClick={() => pasMerkToe({ ...merk, palet: voegAangepasteKleurToe(merk.palet, nieuweKleur) })}
              >
                <Plus size={14} /> {uk ? 'Зберегти колір' : 'Kleur opslaan'}
              </button>
            </div>
            {merk.palet.aangepasteKleuren.length > 0 && (
              <div className='sb-merk-opgeslagen-lijst'>
                {merk.palet.aangepasteKleuren.map((kleur) => (
                  <span key={kleur} className='sb-merk-kleurchip'>
                    <i style={{ background: kleur }} />
                    <code>{kleur}</code>
                    <button
                      type='button'
                      aria-label={uk ? `Видалити ${kleur}` : `${kleur} verwijderen`}
                      onClick={() => wijzigPalet({ aangepasteKleuren: merk.palet.aangepasteKleuren.filter((c) => c !== kleur) })}
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className='sb-merk-blok sb-merk-wcag'>
            <strong><ShieldCheck size={15} /> {uk ? 'Живий індикатор контрасту WCAG AA / AAA' : 'Live WCAG AA / AAA-contrastcontrole'}</strong>
            <div className='sb-merk-wcag-lijst'>
              {contrastParen.map((paar) => (
                <div key={paar.id} className={`sb-merk-wcag-rij ${paar.eval.geldig ? 'is-ok' : 'is-fout'}`}>
                  <div className='sb-merk-wcag-info'>
                    <span>{paar.label}</span>
                    <small>{paar.eval.label[taal]}</small>
                  </div>
                  <div className='sb-merk-wcag-acties'>
                    <span className={`sb-wcag-badge is-${paar.eval.niveau.toLowerCase()}`}>{paar.eval.niveau}</span>
                    {!paar.eval.aaNormaal && (
                      <button type='button' className='primary' onClick={() => herstelContrastPaar(paar.id, 4.5)}>
                        <Wand2 size={13} /> {uk ? 'Автовиправити AA' : 'Herstel AA'}
                      </button>
                    )}
                    {paar.eval.aaNormaal && !paar.eval.aaaNormaal && (
                      <button type='button' className='secondary' onClick={() => herstelContrastPaar(paar.id, 7.0)}>
                        {uk ? 'Підняти до AAA' : 'Naar AAA'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'typografie' && (
        <div className='sb-merk-sectie'>
          <div className='sb-merk-token-knoppen'>
            {TYPOGRAFIE_TOKENS_VOLGORDE.map((tid) => (
              <button
                key={tid}
                type='button'
                className={actiefToken === tid ? 'is-actief' : ''}
                onClick={() => setActiefToken(tid)}
              >
                <strong>{tid.toUpperCase()}</strong>
                <small>{merk.typografie[tid].groottePx}px</small>
              </button>
            ))}
          </div>

          <div className='sb-merk-blok'>
            <strong>{tokenDef.naam[taal]} ({tokenDef.grootteCqw} cqw)</strong>
            <label className='sb-insp-veld'>
              <span>{uk ? 'Гарнітура шрифту' : 'Lettertype'}</span>
              <select
                value={LETTERTYPE_KEUZES.some((k) => k.waarde === tokenDef.lettertype) ? tokenDef.lettertype : '__custom'}
                onChange={(e) => {
                  if (e.target.value !== '__custom') wijzigToken({ lettertype: e.target.value });
                }}
              >
                {LETTERTYPE_KEUZES.map((k) => (
                  <option key={k.waarde} value={k.waarde}>{k.label[taal]}</option>
                ))}
                <option value='__custom'>{uk ? 'Власний стек шрифтів' : 'Eigen lettertype'}</option>
              </select>
            </label>
            <input
              value={tokenDef.lettertype}
              aria-label={uk ? 'CSS font-family' : 'CSS-lettertype'}
              onChange={(e) => wijzigToken({ lettertype: e.target.value })}
            />
            <div className='sb-merk-grid2'>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Розмір (px)' : 'Grootte (px)'}</span>
                <input type='number' min={10} max={120} value={tokenDef.groottePx} onChange={(e) => wijzigToken({ groottePx: Number(e.target.value) })} />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Насиченість' : 'Gewicht'}</span>
                <select value={tokenDef.gewicht} onChange={(e) => wijzigToken({ gewicht: Number(e.target.value) as TypografieTokenDef['gewicht'] })}>
                  {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </label>
            </div>
            <div className='sb-merk-grid3'>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Інтерліньяж' : 'Regelhoogte'}</span>
                <input type='number' min={0.9} max={2.4} step={0.05} value={tokenDef.regelhoogte} onChange={(e) => wijzigToken({ regelhoogte: Number(e.target.value) || 1.4 })} />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Міжлітерний (px)' : 'Letterafstand (px)'}</span>
                <input type='number' min={-4} max={16} step={0.1} value={tokenDef.letterAfstandPx} onChange={(e) => wijzigToken({ letterAfstandPx: Number(e.target.value) || 0 })} />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Регістр' : 'Transformatie'}</span>
                <select value={tokenDef.tekstTransform} onChange={(e) => wijzigToken({ tekstTransform: e.target.value as TekstTransformSoort })}>
                  <option value='none'>{uk ? 'Звичайний' : 'Normaal'}</option>
                  <option value='uppercase'>{uk ? 'ВЕЛИКІ' : 'HOOFDLETTERS'}</option>
                  <option value='lowercase'>{uk ? 'малі' : 'kleine letters'}</option>
                  <option value='capitalize'>{uk ? 'З Великої' : 'Beginhoofdletter'}</option>
                </select>
              </label>
            </div>

            <div
              className='sb-merk-typo-voorbeeld'
              style={{
                fontFamily: tokenDef.lettertype,
                fontSize: `${Math.min(40, tokenDef.groottePx)}px`,
                fontWeight: tokenDef.gewicht,
                lineHeight: tokenDef.regelhoogte,
                letterSpacing: `${tokenDef.letterAfstandPx}px`,
                textTransform: tokenDef.tekstTransform,
                color: merk.palet.tekst,
                background: merk.palet.oppervlak,
              }}
            >
              {uk ? 'Приклад оформлення тексту Mijn Ruimte' : 'Voorbeeldtekst van uw huisstijl'}
            </div>

            <div className='sb-merk-cascade-acties'>
              <button type='button' className='primary' onClick={() => voerTypografieCascadeUit(false)}>
                <Sparkles size={14} /> {uk ? 'Каскадно оновити всі сторінки' : 'Alle pagina’s bijwerken'}
              </button>
              <button type='button' className='secondary' onClick={() => voerTypografieCascadeUit(true)}>
                {uk ? `Оновити лише ${actiefToken.toUpperCase()}` : `Alleen ${actiefToken.toUpperCase()} bijwerken`}
              </button>
            </div>
            <small className='sb-merk-hint'>
              {uk
                ? 'Локальні ручні зміни елементів із позначкою «ручна правка» автоматично зберігаються.'
                : 'Handmatige element-aanpassingen blijven bij het bijwerken automatisch behouden.'}
            </small>
          </div>
        </div>
      )}

      {tab === 'presets' && (
        <div className='sb-merk-sectie'>
          <div className='sb-merk-blok'>
            <strong>{uk ? 'Пресети кнопок (4 стани × 6 блоків)' : 'Knoppresets (4 staten × 6 onderdelen)'}</strong>
            <div className='sb-merk-chips'>
              {KNOP_PRESET_IDS.map((pid) => (
                <button
                  key={pid}
                  type='button'
                  className={actiefKnopPreset === pid ? 'is-actief' : ''}
                  onClick={() => setActiefKnopPreset(pid)}
                >
                  {merk.knopPresets[pid].naam[taal]}
                </button>
              ))}
            </div>

            <div className='sb-merk-staten-rij'>
              {KNOP_STATEN.map((st) => (
                <button
                  key={st}
                  type='button'
                  className={actiefKnopStaat === st ? 'is-actief' : ''}
                  onClick={() => setActiefKnopStaat(st)}
                >
                  {STAAT_LABELS[st][taal]}
                </button>
              ))}
            </div>

            <div className='sb-merk-grid2'>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Заповнення (тло)' : 'Vulling (achtergrond)'}</span>
                <input
                  type='color'
                  value={veiligeHex(knopStaat.vulling.achtergrond, merk.palet.primair1)}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, vulling: { ...c.vulling, achtergrond: e.target.value } }))}
                />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Колір тексту' : 'Tekstkleur'}</span>
                <input
                  type='color'
                  value={veiligeHex(knopStaat.vulling.tekstKleur, '#ffffff')}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, vulling: { ...c.vulling, tekstKleur: e.target.value } }))}
                />
              </label>
            </div>

            <div className='sb-merk-grid3'>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Контур (px)' : 'Rand (px)'}</span>
                <input
                  type='number'
                  min={0}
                  max={8}
                  value={knopStaat.rand.diktePx}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, rand: { ...c.rand, diktePx: Math.max(0, Number(e.target.value) || 0) } }))}
                />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Кути (px)' : 'Hoeken (px)'}</span>
                <input
                  type='number'
                  min={0}
                  max={999}
                  value={knopStaat.hoeken.straalPx}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, hoeken: { straalPx: Math.max(0, Number(e.target.value) || 0) } }))}
                />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Тінь' : 'Schaduw'}</span>
                <select
                  value={knopStaat.schaduw.soort}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, schaduw: { ...c.schaduw, soort: e.target.value as 'geen' | 'zacht' | 'sterk' } }))}
                >
                  <option value='geen'>{uk ? 'Без тіні' : 'Geen'}</option>
                  <option value='zacht'>{uk ? 'М’яка' : 'Zacht'}</option>
                  <option value='sterk'>{uk ? 'Виразна' : 'Sterk'}</option>
                </select>
              </label>
            </div>

            <div className='sb-merk-grid3'>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Інтервал X (px)' : 'Padding X'}</span>
                <input
                  type='number'
                  min={4}
                  max={64}
                  value={knopStaat.afstand.paddingX}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, afstand: { ...c.afstand, paddingX: Math.max(4, Number(e.target.value) || 12) } }))}
                />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Інтервал Y (px)' : 'Padding Y'}</span>
                <input
                  type='number'
                  min={4}
                  max={48}
                  value={knopStaat.afstand.paddingY}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, afstand: { ...c.afstand, paddingY: Math.max(4, Number(e.target.value) || 8) } }))}
                />
              </label>
              <label className='sb-insp-veld'>
                <span>{uk ? 'Макет' : 'Indeling'}</span>
                <select
                  value={knopStaat.indeling}
                  onChange={(e) => wijzigKnopStaat((c) => ({ ...c, indeling: e.target.value as KnopIndelingModus }))}
                >
                  {KNOP_INDELINGEN.map((m) => (
                    <option key={m} value={m}>{INDELING_LABELS[m][taal]}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className='sb-merk-knop-voorbeeld'>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: `${knopStaat.afstand.gapPx}px`,
                  minHeight: `${Math.max(44, knopStaat.afstand.minHoogtePx)}px`,
                  padding: `${knopStaat.afstand.paddingY}px ${knopStaat.afstand.paddingX}px`,
                  borderRadius: `${knopStaat.hoeken.straalPx}px`,
                  background: knopStaat.vulling.achtergrond,
                  color: knopStaat.vulling.tekstKleur,
                  border: knopStaat.rand.stijl === 'none' ? 'none' : `${knopStaat.rand.diktePx}px ${knopStaat.rand.stijl} ${knopStaat.rand.kleur}`,
                  opacity: knopStaat.vulling.doorzichtigheid ?? 1,
                  fontWeight: 600,
                }}
              >
                {knopStaat.indeling !== 'icoon' && (uk ? 'Зразок кнопки' : 'Voorbeeldknop')}
                {knopStaat.indeling !== 'tekst' && <Sparkles size={14} />}
              </span>
            </div>
          </div>

          <div className='sb-merk-blok'>
            <strong>{uk ? 'Пресети контейнерів та карток' : 'Container- en veldpresets'}</strong>
            <div className='sb-merk-presets-lijst'>
              {merk.veldPresets.map((v) => (
                <div key={v.id} className='sb-merk-preset-kaart'>
                  <div className='sb-merk-preset-kop'>
                    <strong>{v.naam[taal]}</strong>
                    <small>{v.straalPx}px · {v.paddingPx}px</small>
                  </div>
                  <div className='sb-merk-grid3'>
                    <input type='color' value={veiligeHex(v.achtergrond, '#ffffff')} onChange={(e) => wijzigVeldPreset(v.id, { achtergrond: e.target.value })} aria-label={`${v.id} achtergrond`} />
                    <input type='color' value={veiligeHex(v.randKleur, '#cbd5e1')} onChange={(e) => wijzigVeldPreset(v.id, { randKleur: e.target.value })} aria-label={`${v.id} rand`} />
                    <input type='number' min={0} max={48} value={v.straalPx} onChange={(e) => wijzigVeldPreset(v.id, { straalPx: Math.max(0, Number(e.target.value) || 0) })} aria-label={`${v.id} straal`} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className='sb-merk-blok'>
            <strong>{uk ? 'Пресети ліній і роздільників' : 'Lijn- en verdelerpresets'}</strong>
            <div className='sb-merk-presets-lijst'>
              {merk.lijnPresets.map((l) => (
                <div key={l.id} className='sb-merk-preset-kaart'>
                  <div className='sb-merk-preset-kop'>
                    <strong>{l.naam[taal]}</strong>
                    <small>{l.diktePx}px · {l.breedtePct}%</small>
                  </div>
                  <div className='sb-merk-grid3'>
                    <input type='color' value={veiligeHex(l.kleur, '#cbd5e1')} onChange={(e) => wijzigLijnPreset(l.id, { kleur: e.target.value })} aria-label={`${l.id} kleur`} />
                    <input type='number' min={1} max={16} value={l.diktePx} onChange={(e) => wijzigLijnPreset(l.id, { diktePx: Math.max(1, Number(e.target.value) || 1) })} aria-label={`${l.id} dikte`} />
                    <select value={l.stijl} onChange={(e) => wijzigLijnPreset(l.id, { stijl: e.target.value as LijnPresetStijl['stijl'] })}>
                      <option value='solid'>{uk ? 'Суцільна' : 'Doorlopend'}</option>
                      <option value='dashed'>{uk ? 'Штрихова' : 'Gestreept'}</option>
                      <option value='dotted'>{uk ? 'Крапкова' : 'Gestippeld'}</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <footer className='sb-merk-voet'>
        <button type='button' className='secondary' onClick={() => setToonCssVars((v) => !v)}>
          {toonCssVars ? (uk ? 'Сховати CSS-змінні' : 'CSS-variabelen verbergen') : (uk ? 'Переглянути CSS-змінні' : 'CSS-variabelen tonen')}
        </button>
        {toonCssVars && (
          <pre className='sb-merk-css-code'>{cssVarsPreview}</pre>
        )}
      </footer>
    </section>
  );
}
