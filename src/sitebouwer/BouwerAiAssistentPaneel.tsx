// SITEBOUWER-009 — панель ШІ-асистента класу Aria (SB-VNEXT-41):
// активний контекстний чіп (сторінка/розділ/елемент/CMS/SEO), 5 швидких дій, індикатор рушія (Ollama / Офлайн / BYOK),
// попередній перегляд дифу операцій і застосування за 1 клік як єдиний атомарний крок Undo.
import { useMemo, useState } from 'react';
import {
  Check, HelpCircle, Layers, LayoutGrid, Palette, Pencil, RotateCcw,
  ShieldCheck, Sparkles, Type, X,
} from 'lucide-react';
import { siteBouwerKlant } from './sitebouwer-client';
import {
  filterPromptInjectie,
  genereerOfflineAiPatch,
  maakAiPatchTransactie,
  maakContextChipVoorSelectie,
  valideerAiPatch,
  type AriaContextChip,
  type AriaSnelleActie,
  type SiteAiPatchTransactie,
} from '../../shared/sitebouwer-ai-patch';
import type { BouwerTaal, SiteDocument, SitePagina } from '../../shared/sitebouwer-model';

export interface BouwerAiAssistentPaneelProps {
  taal: BouwerTaal;
  tabContext?: string;
  doc: SiteDocument;
  actiefPagina: SitePagina;
  geselecteerdSectieId?: string | null;
  geselecteerdElementId?: string | null;
  focusContext?: 'cms' | 'seo' | null;
  onPreviewTransactie?: (transactie: SiteAiPatchTransactie) => void;
  onToepassenTransactie: (transactie: SiteAiPatchTransactie) => void;
  onAnnulerenPreview?: () => void;
  onSluiten?: () => void;
  onVraagAi?: (aanvraag: {
    opdracht: string;
    actie: AriaSnelleActie;
    contextChip: AriaContextChip;
    modus: 'blokken' | 'zandbak';
    motorVoorkeur: 'auto' | 'byok' | 'ollama' | 'offline';
  }) => Promise<SiteAiPatchTransactie>;
}

const SNELLE_ACTIES: ReadonlyArray<{
  id: AriaSnelleActie;
  uk: string;
  nl: string;
  standaardPromptUk: string;
  standaardPromptNl: string;
}> = [
  {
    id: 'genereer_sectie',
    uk: 'Згенерувати розділ',
    nl: 'Sectie genereren',
    standaardPromptUk: 'Додай структурований розділ з картками переваг у стилі сайту',
    standaardPromptNl: 'Voeg een gestructureerde sectie met voordeelkaarten toe in merkstijl',
  },
  {
    id: 'herschrijf_tekst',
    uk: 'Переписати текст',
    nl: 'Tekst herschrijven',
    standaardPromptUk: 'Перепиши текст виразно та лаконічно для високої довіри',
    standaardPromptNl: 'Herschrijf de tekst krachtig en beknopt voor meer vertrouwen',
  },
  {
    id: 'ontwerp_merk',
    uk: 'Підібрати дизайн/палітру',
    nl: 'Ontwerp & palet kiezen',
    standaardPromptUk: 'Підбери гармонійну палітру та бренд-дизайн з WCAG-контрастом',
    standaardPromptNl: 'Kies een harmonieus kleurenpalet en merkontwerp met WCAG-contrast',
  },
  {
    id: 'controleer_seo_a11y',
    uk: 'Перевірити доступність і SEO',
    nl: 'Toegankelijkheid & SEO controleren',
    standaardPromptUk: 'Перевір контраст WCAG, H1-ієрархію, alt-описи та SEO-метатеги',
    standaardPromptNl: 'Controleer WCAG-contrast, H1-hiërarchie, alt-teksten en SEO-metatags',
  },
  {
    id: 'uitleg',
    uk: 'Як це зробити?',
    nl: 'Hoe werkt dit?',
    standaardPromptUk: 'Як найкраще налаштувати вибраний елемент або сторінку?',
    standaardPromptNl: 'Hoe kan ik het geselecteerde element of deze pagina het beste inrichten?',
  },
];

function providerBadgeLabel(bron: SiteAiPatchTransactie['bronProvider'], uk: boolean): string {
  if (bron === 'ollama') return 'Ollama';
  if (bron === 'byok') return 'BYOK';
  return uk ? 'Офлайн' : 'Offline';
}

function chipSoortLabel(soort: AriaContextChip['soort'], uk: boolean): string {
  switch (soort) {
    case 'element':
      return uk ? 'Елемент' : 'Element';
    case 'sectie':
      return uk ? 'Розділ' : 'Sectie';
    case 'cms':
      return 'CMS';
    case 'seo':
      return 'SEO';
    default:
      return uk ? 'Сторінка' : 'Pagina';
  }
}

export default function BouwerAiAssistentPaneel({
  taal,
  tabContext = '',
  doc,
  actiefPagina,
  geselecteerdSectieId = null,
  geselecteerdElementId = null,
  focusContext = null,
  onPreviewTransactie,
  onToepassenTransactie,
  onAnnulerenPreview,
  onSluiten,
  onVraagAi,
}: BouwerAiAssistentPaneelProps) {
  const uk = taal === 'uk';
  const [modus, setModus] = useState<'blokken' | 'zandbak'>('blokken');
  const [motorVoorkeur, setMotorVoorkeur] = useState<'auto' | 'byok' | 'ollama' | 'offline'>('auto');
  const [actieveActie, setActieveActie] = useState<AriaSnelleActie>('genereer_sectie');
  const [opdracht, setOpdracht] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [negeerSelectieVoorPagina, setNegeerSelectieVoorPagina] = useState(false);
  const [previewTransactie, setPreviewTransactie] = useState<SiteAiPatchTransactie | null>(null);

  const contextChip = useMemo<AriaContextChip>(() => {
    if (negeerSelectieVoorPagina) {
      return maakContextChipVoorSelectie(doc, actiefPagina, {});
    }
    return maakContextChipVoorSelectie(doc, actiefPagina, {
      sectieId: geselecteerdSectieId,
      elementId: geselecteerdElementId,
      focus: focusContext ?? undefined,
    });
  }, [doc, actiefPagina, geselecteerdSectieId, geselecteerdElementId, focusContext, negeerSelectieVoorPagina]);

  const voerActieUit = async (actie: AriaSnelleActie, aangepasteOpdracht?: string) => {
    const def = SNELLE_ACTIES.find((a) => a.id === actie) ?? SNELLE_ACTIES[0];
    const ruweTekst = (aangepasteOpdracht !== undefined ? aangepasteOpdracht : opdracht).trim()
      || (uk ? def.standaardPromptUk : def.standaardPromptNl);

    const injectie = filterPromptInjectie(ruweTekst);
    if (injectie.geblokkeerd) {
      setFout(uk
        ? 'Запит відхилено політикою безпеки (виявлено спробу системної ін’єкції).'
        : 'Verzoek geweigerd door beveiligingsbeleid (prompt-injectie gedetecteerd).');
      return;
    }

    setActieveActie(actie);
    setBezig(true);
    setFout(null);

    try {
      let transactie: SiteAiPatchTransactie;

      if (onVraagAi) {
        transactie = await onVraagAi({
          opdracht: injectie.schoon,
          actie,
          contextChip,
          modus,
          motorVoorkeur,
        });
      } else if (
        motorVoorkeur === 'offline'
        || actie === 'controleer_seo_a11y'
        || actie === 'ontwerp_merk'
        || actie === 'uitleg'
      ) {
        transactie = genereerOfflineAiPatch({
          opdracht: injectie.schoon,
          doc,
          pagina: actiefPagina,
          thema: doc.site.thema,
          actie,
          contextChip,
          geselecteerdSectieId: contextChip.soort === 'sectie' ? contextChip.id : geselecteerdSectieId,
          geselecteerdElementId: contextChip.soort === 'element' ? contextChip.id : geselecteerdElementId,
          modus,
          taal,
        });
      } else {
        try {
          const ant = await siteBouwerKlant.aiVoorstel(tabContext, {
            opdracht: injectie.schoon,
            pagina: actiefPagina,
            thema: doc.site.thema,
            geselecteerdSectieId: contextChip.soort === 'sectie' ? contextChip.id : geselecteerdSectieId,
            geselecteerdElementId: contextChip.soort === 'element' ? contextChip.id : geselecteerdElementId,
            modus,
            motorVoorkeur,
            taal,
          });
          const gebouwd = maakAiPatchTransactie({
            voorDoc: doc,
            paginaId: actiefPagina.id,
            voorstel: ant.voorstel,
            actie,
            contextChip,
            bronProvider: ant.bron,
            taal,
          });
          transactie = gebouwd.ok
            ? gebouwd.transactie
            : genereerOfflineAiPatch({
              opdracht: injectie.schoon,
              doc,
              pagina: actiefPagina,
              thema: doc.site.thema,
              actie,
              contextChip,
              geselecteerdSectieId,
              geselecteerdElementId,
              modus,
              taal,
            });
        } catch {
          transactie = genereerOfflineAiPatch({
            opdracht: injectie.schoon,
            doc,
            pagina: actiefPagina,
            thema: doc.site.thema,
            actie,
            contextChip,
            geselecteerdSectieId,
            geselecteerdElementId,
            modus,
            taal,
          });
        }
      }

      const valid = valideerAiPatch(transactie);
      if (!valid.ok) {
        setFout(uk ? `Невалідний патч ШІ: ${valid.fouten.join(', ')}` : `Ongeldige AI-patch: ${valid.fouten.join(', ')}`);
        return;
      }

      setPreviewTransactie(transactie);
      if (transactie.operaties.length > 0 && onPreviewTransactie) {
        onPreviewTransactie(transactie);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  };

  const pasToe = () => {
    if (!previewTransactie) return;
    const chk = valideerAiPatch(previewTransactie);
    if (!chk.ok) {
      setFout(uk ? 'Зміни не пройшли перевірку цілісності.' : 'Wijzigingen zijn niet geldig.');
      return;
    }
    onToepassenTransactie(previewTransactie);
    setPreviewTransactie(null);
    setOpdracht('');
  };

  const annuleer = () => {
    setPreviewTransactie(null);
    setFout(null);
    if (onAnnulerenPreview) onAnnulerenPreview();
  };

  const actieIcoon = (id: AriaSnelleActie) => {
    switch (id) {
      case 'genereer_sectie':
        return <LayoutGrid size={13} />;
      case 'herschrijf_tekst':
        return <Type size={13} />;
      case 'ontwerp_merk':
        return <Palette size={13} />;
      case 'controleer_seo_a11y':
        return <ShieldCheck size={13} />;
      case 'uitleg':
        return <HelpCircle size={13} />;
    }
  };

  const actieveBron: SiteAiPatchTransactie['bronProvider'] =
    previewTransactie?.bronProvider
    ?? (motorVoorkeur === 'ollama' ? 'ollama' : motorVoorkeur === 'byok' ? 'byok' : 'offline');

  return (
    <aside
      className='sb-ai-lade'
      aria-label={uk ? 'ШІ-асистент Aria' : 'Aria AI-assistent'}
      data-testid='sb-aria-paneel'
    >
      <header className='sb-ai-kop'>
        <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={15} />
          <span>{uk ? 'Aria · ШІ-асистент' : 'Aria · AI-assistent'}</span>
        </strong>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            data-testid='sb-aria-provider-badge'
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: 999,
              border: '1px solid var(--line, #cbd5e1)',
              background: 'var(--surface, #f8fafc)',
              color: 'var(--text, #0f172a)',
            }}
          >
            {providerBadgeLabel(actieveBron, uk)}
          </span>
          {onSluiten && (
            <button
              type='button'
              className='sb-icon-btn'
              aria-label={uk ? 'Закрити панель Aria' : 'Aria-paneel sluiten'}
              onClick={onSluiten}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Активний контекстний чіп Aria */}
      <div
        data-testid='sb-aria-context-chip'
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '7px 9px',
          borderRadius: 8,
          border: '1px solid var(--line, #cbd5e1)',
          background: 'var(--surface, #f8fafc)',
          fontSize: '0.78rem',
        }}
      >
        <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Layers size={13} />
            <span>{chipSoortLabel(contextChip.soort, uk)}:</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{contextChip.titel}</span>
          </span>
          {contextChip.samenvatting && (
            <small style={{ color: 'var(--muted, #64748b)', fontSize: '0.71rem' }}>
              {contextChip.samenvatting}
            </small>
          )}
        </div>
        {(geselecteerdSectieId || geselecteerdElementId) && (
          <button
            type='button'
            className='sb-icon-btn'
            title={negeerSelectieVoorPagina
              ? (uk ? 'Повернути фокус до вибраного блока' : 'Focus terugzetten op selectie')
              : (uk ? 'Застосувати до всієї сторінки' : 'Op hele pagina richten')}
            onClick={() => setNegeerSelectieVoorPagina((v) => !v)}
          >
            {negeerSelectieVoorPagina ? <Pencil size={13} /> : <RotateCcw size={13} />}
          </button>
        )}
      </div>

      {/* Режим та вибір рушія */}
      <div className='sb-ai-keuzes'>
        <div className='sb-ai-modus'>
          <button
            type='button'
            className={modus === 'blokken' ? 'is-actief' : ''}
            onClick={() => setModus('blokken')}
          >
            {uk ? 'Секції полотна' : 'Secties & blokken'}
          </button>
          <button
            type='button'
            className={modus === 'zandbak' ? 'is-actief' : ''}
            onClick={() => setModus('zandbak')}
          >
            {uk ? 'Код у пісочниці' : 'Code in zandbak'}
          </button>
        </div>

        <label className='sb-ai-motor'>
          <span>{uk ? 'Рушій:' : 'Motor:'}</span>
          <select
            value={motorVoorkeur}
            onChange={(e) => setMotorVoorkeur(e.target.value as typeof motorVoorkeur)}
          >
            <option value='auto'>{uk ? 'Авто (Ollama → BYOK → Офлайн)' : 'Auto (Ollama → BYOK → Offline)'}</option>
            <option value='ollama'>{uk ? 'Локальна Ollama (0 ₴)' : 'Lokale Ollama (€ 0)'}</option>
            <option value='byok'>{uk ? 'Власний ключ (BYOK)' : 'Eigen sleutel (BYOK)'}</option>
            <option value='offline'>{uk ? 'Миттєвий офлайн-синтез' : 'Directe offline-synthese'}</option>
          </select>
        </label>
      </div>

      {/* 5 швидких дій Aria */}
      <div className='sb-ai-chips' role='group' aria-label={uk ? 'Швидкі дії Aria' : 'Snelle Aria-acties'}>
        {SNELLE_ACTIES.map((a) => (
          <button
            key={a.id}
            type='button'
            disabled={bezig}
            data-testid={`sb-aria-actie-${a.id}`}
            className={actieveActie === a.id ? 'is-actief' : ''}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => void voerActieUit(a.id)}
          >
            {actieIcoon(a.id)}
            <span>{uk ? a.uk : a.nl}</span>
          </button>
        ))}
      </div>

      {/* Поле опиту */}
      <label style={{ display: 'grid', gap: 5, fontSize: '0.78rem' }}>
        <span>{uk ? 'Опишіть завдання для Aria:' : 'Beschrijf uw opdracht voor Aria:'}</span>
        <textarea
          rows={3}
          placeholder={uk
            ? 'Наприклад: «Додай розділ тарифів» або «Зроби заголовок лаконічнішим»…'
            : 'Bijv.: «Voeg een tarievensectie toe» of «Maak de koptekst krachtiger»…'}
          value={opdracht}
          onChange={(e) => setOpdracht(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && opdracht.trim()) {
              e.preventDefault();
              void voerActieUit(actieveActie);
            }
          }}
        />
      </label>

      <button
        type='button'
        className='primary'
        disabled={bezig}
        data-testid='sb-aria-genereer'
        onClick={() => void voerActieUit(actieveActie)}
      >
        <Sparkles size={15} />
        <span>
          {bezig
            ? (uk ? 'Aria готує пропозицію…' : 'Aria bereidt voorstel voor…')
            : (uk ? 'Згенерувати пропозицію' : 'Voorstel genereren')}
        </span>
      </button>

      {fout && (
        <div
          role='alert'
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            border: '1px solid #dc2626',
            background: 'rgba(220, 38, 38, 0.08)',
            color: '#b91c1c',
            fontSize: '0.78rem',
          }}
        >
          {fout}
        </div>
      )}

      {/* Попередній перегляд дифу транзакції + 1-клік Застосувати / Скасувати */}
      {previewTransactie && (
        <section
          data-testid='sb-aria-preview'
          aria-label={uk ? 'Попередній перегляд змін Aria' : 'Voorbeeld van Aria-wijzigingen'}
          style={{
            display: 'grid',
            gap: 8,
            padding: 10,
            borderRadius: 10,
            border: '1px solid var(--accent, #0f766e)',
            background: 'var(--surface, #f8fafc)',
            fontSize: '0.8rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <strong>{uk ? 'Попередній перегляд' : 'Voorbeeld'}</strong>
            <span style={{ fontSize: '0.72rem', color: 'var(--muted, #64748b)' }}>
              {providerBadgeLabel(previewTransactie.bronProvider, uk)} · {previewTransactie.operaties.length}{' '}
              {uk ? 'змін(и)' : 'wijziging(en)'}
            </span>
          </div>

          <p style={{ margin: 0, lineHeight: 1.45 }}>
            {previewTransactie.samenvatting[taal]}
          </p>

          {previewTransactie.uitleg && (
            <div
              data-testid='sb-aria-uitleg'
              style={{
                padding: '7px 9px',
                borderRadius: 7,
                border: '1px solid var(--line, #cbd5e1)',
                background: 'var(--panel, #ffffff)',
                fontSize: '0.76rem',
                lineHeight: 1.5,
              }}
            >
              {previewTransactie.uitleg[taal]}
            </div>
          )}

          {previewTransactie.operaties.length > 0 && (
            <ul
              data-testid='sb-aria-diff-lijst'
              style={{
                margin: 0,
                paddingInlineStart: 16,
                display: 'grid',
                gap: 3,
                fontSize: '0.72rem',
                color: 'var(--muted, #64748b)',
                maxHeight: 120,
                overflow: 'auto',
              }}
            >
              {previewTransactie.operaties.slice(0, 8).map((op, idx) => (
                <li key={`${op.pad}-${idx}`}>
                  <code>{op.op}</code> · <code>{op.pad}</code>
                </li>
              ))}
            </ul>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {previewTransactie.operaties.length > 0 && (
              <button
                type='button'
                className='primary'
                data-testid='sb-aria-toepassen'
                style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                onClick={pasToe}
              >
                <Check size={14} />
                <span>{uk ? 'Застосувати (1 крок Undo)' : 'Toepassen (1 Undo-stap)'}</span>
              </button>
            )}
            <button
              type='button'
              className='secondary'
              data-testid='sb-aria-annuleren'
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
              onClick={annuleer}
            >
              <X size={14} />
              <span>{uk ? 'Скасувати' : 'Annuleren'}</span>
            </button>
          </div>
        </section>
      )}
    </aside>
  );
}
