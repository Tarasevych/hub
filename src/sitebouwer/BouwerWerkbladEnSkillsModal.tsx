// SITEBOUWER-001 (Етап 3) — діалог мосту з Werkblad v3 (відправка/імпорт в 1 клік) та переглядач відкритого SKILL.md і JSON-схем інструментів ШІ.
import { useMemo, useState } from 'react';
import {
  Check, Copy, Download, FileCode2, Layers, Send, ShieldCheck, Sparkles, X,
} from 'lucide-react';
import { api } from '../platform/client';
import {
  sectieNaarWerkbladBlok,
  werkbladBlokNaarSectie,
  type BouwerTaal,
  type SiteDocument,
  type SiteSectie,
} from '../../shared/sitebouwer-model';
import {
  SITEBOUWER_AI_HULPMIDDELEN,
  genereerSiteBouwerSkillMd,
} from '../../shared/sitebouwer-vaardigheden';
import type { BlokInhoud } from '../../shared/werkblad-blokken';
import { valideerBlok } from '../../shared/werkblad-blokken-boom';
import { REGISTER_V3_HAKEN } from '../../shared/werkblad-register';

export interface BouwerWerkbladEnSkillsModalProps {
  open?: boolean;
  taal: BouwerTaal;
  tabContext: string;
  doc: SiteDocument;
  sectie: SiteSectie | null;
  onImporteerSectie: (sectie: SiteSectie) => void;
  onSluiten: () => void;
}

type ModalTab = 'werkblad' | 'skills';

export default function BouwerWerkbladEnSkillsModal({
  open = true,
  taal,
  tabContext,
  doc,
  sectie,
  onImporteerSectie,
  onSluiten,
}: BouwerWerkbladEnSkillsModalProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<ModalTab>('werkblad');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);
  const [gekopieerd, setGekopieerd] = useState(false);

  // Werkblad v3 стан
  const [uitgevoerdBlok, setUitgevoerdBlok] = useState<BlokInhoud | null>(null);
  const [importJson, setImportJson] = useState('');

  // Open AI Skills стан
  const [gekozenTool, setGekozenTool] = useState<string>(SITEBOUWER_AI_HULPMIDDELEN[0].methodName);

  const skillMd = useMemo(
    () => genereerSiteBouwerSkillMd(doc, taal, { publiekeUrl: `/s/${doc.site.slug}` }),
    [doc, taal],
  );

  if (!open) return null;

  const kopieerTekst = async (tekst: string) => {
    try {
      await navigator.clipboard?.writeText(tekst);
    } catch {
      /* без буфера все одно підтверджуємо дію */
    }
    setGekopieerd(true);
    window.setTimeout(() => setGekopieerd(false), 2000);
  };

  const stuurSectieNaarWerkblad = async () => {
    if (!sectie) {
      setFout(uk ? 'Спочатку виберіть секцію на полотні.' : 'Selecteer eerst een sectie op het doek.');
      return;
    }
    setBezig(true);
    setFout(null);
    setMelding(null);
    try {
      const res = await api.post('/api/owner/sitebouwer/werkblad/sectie-sturen', {
        sectie,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { blok: BlokInhoud };
      setUitgevoerdBlok(data.blok);
      setImportJson(JSON.stringify(data.blok, null, 2));
      setMelding(uk ? 'Секцію перевірено та підготовлено для експорту структури.' : 'Sectie gevalideerd en klaargezet voor structuurexport.');
    } catch {
      // Безпечний локальний перегляд через канонічний адаптер
      const lokaal = sectieNaarWerkbladBlok(sectie);
      setUitgevoerdBlok(lokaal);
      setImportJson(JSON.stringify(lokaal, null, 2));
      setMelding(uk ? 'Підготовлено локальний структурований блок.' : 'Lokaal structuurblok gegenereerd.');
    } finally {
      setBezig(false);
    }
  };

  const importeerBlokAlsSectie = async () => {
    setFout(null);
    setMelding(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(importJson);
    } catch {
      setFout(uk ? 'Некоректний JSON структурованого блока.' : 'Ongeldige JSON voor het structuurblok.');
      return;
    }
    setBezig(true);
    try {
      const res = await api.post('/api/owner/sitebouwer/werkblad/blok-importeren', {
        blok: parsed,
        taal,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { sectie: SiteSectie };
      onImporteerSectie(data.sectie);
      setMelding(uk ? 'Блок імпортовано як нову секцію сторінки.' : 'Blok geïmporteerd als nieuwe paginasectie.');
    } catch {
      const chk = valideerBlok(parsed, (id, cfg) =>
        REGISTER_V3_HAKEN.itemToegestaan(id, id.startsWith('wdg:') ? 'widget' : 'shortcut', 'prive', 'computer', cfg));
      if (!chk.ok) {
        setFout(`${uk ? 'Блок відхилено:' : 'Blok geweigerd:'} ${chk.fouten.join(', ')}`);
      } else {
        onImporteerSectie(werkbladBlokNaarSectie(chk.waarde, taal));
        setMelding(uk ? 'Блок імпортовано локально.' : 'Blok lokaal geïmporteerd.');
      }
    } finally {
      setBezig(false);
    }
  };

  const downloadSkillMd = () => {
    const blob = new Blob([skillMd], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.site.slug}.SKILL.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const actieveTool = SITEBOUWER_AI_HULPMIDDELEN.find((t) => t.methodName === gekozenTool) ?? SITEBOUWER_AI_HULPMIDDELEN[0];

  return (
    <div
      className='sb-nieuw-kaart'
      role='dialog'
      aria-modal='true'
      aria-label={uk ? 'Експорт структури та відкриті інструкції ШІ' : 'Structuurexport en open AI-instructies'}
      style={{ position: 'absolute', inset: '16px', zIndex: 45, overflow: 'auto', boxShadow: '0 24px 60px rgba(15,23,42,0.28)' }}
    >
      <header className='sb-insp-kop'>
        <div>
          <h3>
            <Sparkles size={16} />{' '}
            {uk ? 'Структура блоків та відкриті ШІ-інструкції (без прив’язки до платформи)' : 'Blokstructuur & open AI-instructies (zonder lock-in)'}
          </h3>
          <small>{doc.site.titel} · /s/{doc.site.slug}</small>
        </div>
        <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
          <X size={16} />
        </button>
      </header>

      <div className='sb-ai-modus'>
        <button type='button' className={tab === 'werkblad' ? 'is-actief' : ''} onClick={() => setTab('werkblad')}>
          <Layers size={14} /> {uk ? 'Обмін структурою блоків' : 'Blokstructuur uitwisselen'}
        </button>
        <button type='button' className={tab === 'skills' ? 'is-actief' : ''} onClick={() => setTab('skills')}>
          <FileCode2 size={14} /> {uk ? 'Відкрита інструкція ШІ' : 'Open AI-instructies'}
        </button>
      </div>

      {fout && <div className='sb-fout-strook'>{fout}</div>}
      {melding && <div className='sb-status-toast'><span>{melding}</span></div>}

      {tab === 'werkblad' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-insp-werkblad-kaart'>
            <strong>{uk ? '1. Експортувати вибрану секцію у структурований блок' : '1. Geselecteerde sectie als structuurblok exporteren'}</strong>
            <p style={{ margin: 0 }}>
              {sectie
                ? (uk ? `Вибрана секція: «${sectie.naam}» (${sectie.kinderen.length} елементів).` : `Geselecteerde sectie: «${sectie.naam}» (${sectie.kinderen.length} elementen).`)
                : (uk ? 'Секцію не вибрано — клацніть секцію на полотні.' : 'Geen sectie geselecteerd — klik eerst op een sectie.')}
            </p>
            <div className='sb-site-kaart-acties'>
              <button type='button' className='primary' disabled={!sectie || bezig} onClick={() => void stuurSectieNaarWerkblad()}>
                <Send size={14} /> {uk ? 'Експортувати у формат блока' : 'Naar blokformaat exporteren'}
              </button>
              {uitgevoerdBlok && (
                <button type='button' className='secondary' onClick={() => void kopieerTekst(JSON.stringify(uitgevoerdBlok, null, 2))}>
                  {gekopieerd ? <Check size={14} /> : <Copy size={14} />} {uk ? 'Копіювати JSON' : 'JSON kopiëren'}
                </button>
              )}
            </div>
          </div>

          <div className='sb-insp-werkblad-kaart'>
            <strong>{uk ? '2. Імпортувати структурований блок на сторінку' : '2. Structuurblok importeren als sectie'}</strong>
            <textarea
              rows={8}
              value={importJson}
              placeholder={uk ? 'Вставте JSON структурованого блока (schema: 1, wortel: ...)' : 'Plak hier JSON van het structuurblok (schema: 1, wortel: ...)'}
              onChange={(e) => setImportJson(e.target.value)}
              style={{ width: '100%', fontFamily: 'monospace', fontSize: '0.78rem', padding: 10, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)' }}
            />
            <div className='sb-site-kaart-acties'>
              <button type='button' className='primary' disabled={!importJson.trim() || bezig} onClick={() => void importeerBlokAlsSectie()}>
                <Layers size={14} /> {uk ? 'Імпортувати на полотно' : 'Importeren op doek'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'skills' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-site-kaart-acties'>
            <button type='button' className='primary' onClick={downloadSkillMd}>
              <Download size={14} /> {uk ? 'Завантажити інструкцію (.md)' : 'Instructie downloaden (.md)'}
            </button>
            <button type='button' className='secondary' onClick={() => void kopieerTekst(skillMd)}>
              {gekopieerd ? <Check size={14} /> : <Copy size={14} />} {uk ? 'Копіювати інструкцію' : 'Instructie kopiëren'}
            </button>
          </div>

          <div className='sb-insp-grid2'>
            <div className='sb-insp-werkblad-kaart'>
              <strong><ShieldCheck size={14} /> {uk ? `Інструменти ШІ (${SITEBOUWER_AI_HULPMIDDELEN.length})` : `AI-hulpmiddelen (${SITEBOUWER_AI_HULPMIDDELEN.length})`}</strong>
              <div style={{ display: 'grid', gap: 6 }}>
                {SITEBOUWER_AI_HULPMIDDELEN.map((t) => (
                  <button
                    key={t.methodName}
                    type='button'
                    className={`sb-merk-rij ${t.methodName === actieveTool.methodName ? 'is-actief' : ''}`}
                    onClick={() => setGekozenTool(t.methodName)}
                  >
                    <strong>{t.methodName}</strong>
                    <small style={{ opacity: 0.75 }}>{t.displayName[taal]}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className='sb-insp-werkblad-kaart'>
              <strong>{actieveTool.methodName} — {actieveTool.displayName[taal]}</strong>
              <p style={{ margin: 0, fontSize: '0.8rem' }}>{actieveTool.description}</p>
              <small><code>POST {actieveTool.endpoint}</code> · {actieveTool.veiligheidsKlasse}</small>
              <pre style={{ margin: 0, padding: 8, borderRadius: 8, background: 'var(--panel)', border: '1px solid var(--line)', fontSize: '0.72rem', overflow: 'auto', maxHeight: 210 }}>
                {JSON.stringify({ requestSchema: actieveTool.requestSchema, responseSchema: actieveTool.responseSchema }, null, 2)}
              </pre>
            </div>
          </div>

          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
              {uk ? 'Повний відкритий файл інструкції' : 'Volledige open AI-instructie bekijken'}
            </summary>
            <pre style={{ marginTop: 8, padding: 10, borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--line)', fontSize: '0.74rem', overflow: 'auto', maxHeight: 240 }}>
              {skillMd}
            </pre>
          </details>
        </div>
      )}
    </div>
  );
}
