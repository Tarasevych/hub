// Спільний повнофункціональний блок редактора відповіді для усіх поштових вікон і групових відповідей (MAILGROEP-002).
// Використовує єдиний ProseMirror-редактор сайту (MailComposeEditor), 5-вкладкове меню вкладень (MailOpstelBijlageBronMenu),
// ШІ-помічник (MailAiToolbar) та інструменти введення (MailInputTools) без дублювання логіки чи <textarea>.
import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { ChevronsUpDown, Keyboard, Paperclip, X } from 'lucide-react';
import IcoonActieKnop from '../ontwerp/IcoonActieKnop';
import MailComposeEditor, { type MailComposeEditorHandle } from '../MailOpstelBewerker';
import MailAiToolbar from '../MailAiWerkbalk';
import MailInputTools from '../MailInvoerHulpmiddelen';
import './mail-lezer-opstel.css';
import './mail-opstel-groepen.css';
import { isLeesfout, leesBase64 } from '../../shared/bestand-lezen';
import { bestandLeesfoutCode, bestandLeesUitleg } from '../../shared/foutuitleg';
import {
  bouwGroepOntvangerKandidaten,
  leesMailSleepGegevens,
  mailGroepVerzoekContext,
} from './mail-groepen-werkruimte-staat';
import {
  bouwGroepInhoudHtml,
  MailOpstelBijlageBronMenu,
  OpstelGroepInhoudBalk,
  useOpstelGroepContext,
  type OpstelBijlageUploadItem,
  type OpstelGroepInhoudSjabloon,
} from './MailOpstelGroepEnBijlagen';
import {
  heeftBijlageSleepInDragEvent,
  laadBijlageBlobVeilig,
  leesBijlageSleepGegevens,
  zetActieveBijlageSleep,
  type MailBijlageOpstelItem,
} from './mail-bijlage-acties';
import type { GroepOntvangerDoel } from '../../shared/mail-aanbieder-grenzen';
import type { MailOndubbeldBericht } from '../../shared/mail-groepering';

const MAX_BIJLAGE_TOTAAL_BYTES = 20 * 1024 * 1024;
const MAX_INLINE_AFBEELDING_BYTES = 4 * 1024 * 1024;

export type MailRijkAntwoordBlokHandle = {
  focus: () => void;
  insertText: (tekst: string) => void;
  insertHtml: (html: string) => void;
  getPlainText: () => string;
  getHtml: () => string;
};

type Props = {
  taal: 'uk' | 'nl';
  waarde: string;
  opWijzig: (html: string, platteTekst: string) => void;
  placeholder: string;
  bijlagen: readonly MailBijlageOpstelItem[];
  opWijzigBijlagen: (updater: (prev: MailBijlageOpstelItem[]) => MailBijlageOpstelItem[]) => void;
  accountId?: string;
  compact?: boolean;
  disabled?: boolean;
  opCtrlEnter?: () => void;
  opFout?: (tekst: string) => void;
  veldDataAttribuut?: Record<string, string>;
  rechtsActies?: ReactNode;
};

const escHtmlBasis = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function platteTekstUitHtml(waarde: string): string {
  const raw = String(waarde || '');
  if (!raw.trim()) return '';
  if (!/<[a-z][\s\S]*>/i.test(raw)) {
    return raw.replace(/\u200b/g, '').trim();
  }
  const norm = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre|header|footer)>/gi, '\n');
  try {
    const doc = new DOMParser().parseFromString(norm, 'text/html');
    const txt = (doc.body?.textContent || '').replace(/\u200b/g, '').replace(/\n{3,}/g, '\n\n');
    return txt.trim();
  } catch {
    return norm.replace(/<[^>]*>/g, '').replace(/\u200b/g, '').trim();
  }
}

export function heeftRijkeInhoud(waarde: string): boolean {
  const s = String(waarde || '');
  return Boolean(platteTekstUitHtml(s) || /<(img|hr|table)\b/i.test(s));
}

export function naarEditorHtml(waarde: string): string {
  const s = String(waarde || '');
  if (!s.trim()) return '';
  if (/<(div|p|h[1-6]|ul|ol|table|blockquote|pre|span|strong|em|u|s|a|img|br)\b/i.test(s)) {
    return s;
  }
  return s
    .split(/\r?\n\r?\n/)
    .map((para) => `<p>${escHtmlBasis(para).replace(/\r?\n/g, '<br>')}</p>`)
    .join('');
}

export const MailRijkAntwoordBlok = forwardRef<MailRijkAntwoordBlokHandle, Props>(
  function MailRijkAntwoordBlok(
    {
      taal,
      waarde,
      opWijzig,
      placeholder,
      bijlagen,
      opWijzigBijlagen,
      accountId = '',
      compact = false,
      disabled = false,
      opCtrlEnter,
      opFout,
      veldDataAttribuut,
      rechtsActies,
    },
    ref,
  ) {
    const t = (uk: string, nl: string) => (taal === 'uk' ? uk : nl);
    const editorRef = useRef<MailComposeEditorHandle | null>(null);
    const bijlageKnopRef = useRef<HTMLButtonElement | null>(null);
    const bestandRef = useRef<HTMLInputElement | null>(null);
    const imageInputRef = useRef<HTMLInputElement | null>(null);

    const [bijlageMenuOpen, setBijlageMenuOpen] = useState(false);
    const [hulpenOpen, setHulpenOpen] = useState(false);
    const [heelTekst, setHeelTekst] = useState(false);
    const [sleepActief, setSleepActief] = useState(false);
    const [inhoudBlokDrop, setInhoudBlokDrop] = useState<{
      titel: string;
      berichten: MailOndubbeldBericht[];
      kandidaten: GroepOntvangerDoel[];
      sjabloon: OpstelGroepInhoudSjabloon;
    } | null>(null);

    const verzoekCtx = useMemo(() => mailGroepVerzoekContext(), []);
    const effectiefAccountId = accountId || '';
    const groepCtx = useOpstelGroepContext(bijlageMenuOpen, verzoekCtx, effectiefAccountId);
    const kanaalAccountId = effectiefAccountId || groepCtx.kanalen[0]?.accountId || '';
    const eigenAdressen = useMemo(
      () => new Set(groepCtx.kanalen.map((k) => k.email.toLowerCase()).filter(Boolean)),
      [groepCtx.kanalen],
    );

    useImperativeHandle(
      ref,
      () => ({
        focus: () => editorRef.current?.focus(),
        insertText: (tekst: string) => editorRef.current?.insertText(tekst),
        insertHtml: (html: string) => editorRef.current?.insertHtml(html),
        getPlainText: () => editorRef.current?.getPlainText() || platteTekstUitHtml(waarde),
        getHtml: () => editorRef.current?.getHtml() || naarEditorHtml(waarde),
      }),
      [waarde],
    );

    const voegBijlagenToe = async (items: OpstelBijlageUploadItem[]) => {
      if (!items.length) return;
      let totaal = bijlagen.reduce((sum, b) => sum + b.bytes, 0);
      const toevoegen: MailBijlageOpstelItem[] = [];
      for (const item of items) {
        if (totaal + item.blob.size > MAX_BIJLAGE_TOTAAL_BYTES) {
          opFout?.(
            t(
              'Загальний розмір вкладень перевищує 20 МБ.',
              'De totale grootte van bijlagen overschrijdt 20 MB.',
            ),
          );
          break;
        }
        try {
          const data = await leesBase64(item.blob);
          const bestaat = bijlagen.some(
            (b) => b.filename === item.filename && b.bytes === item.blob.size,
          );
          if (bestaat) continue;
          totaal += item.blob.size;
          toevoegen.push({
            id: `rb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
            filename: item.filename,
            contentType: item.contentType || item.blob.type || 'application/octet-stream',
            bytes: item.blob.size,
            data,
            blob: item.blob,
          });
        } catch (err) {
          if (isLeesfout(err)) {
            const u = bestandLeesUitleg(taal, bestandLeesfoutCode(err));
            opFout?.(`${item.filename}: ${u.waarom} ${u.doen}`);
          } else {
            opFout?.(
              t(
                `Не вдалося прочитати файл «${item.filename}».`,
                `Bestand «${item.filename}» kon niet worden gelezen.`,
              ),
            );
          }
        }
      }
      if (toevoegen.length) {
        opWijzigBijlagen((prev) => {
          const out = [...prev];
          for (const n of toevoegen) {
            if (!out.some((x) => x.filename === n.filename && x.bytes === n.bytes)) {
              out.push(n);
            }
          }
          return out;
        });
      }
    };

    const handleDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
      const types = Array.from(e.dataTransfer?.types || []);
      const heeftDrop =
        heeftBijlageSleepInDragEvent(e) ||
        types.includes('application/x-mijn-ruimte-mail-groep') ||
        types.includes('Files');
      if (!heeftDrop) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      if (!sleepActief) setSleepActief(true);
    };

    const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
      setSleepActief(false);
      const mailPayload = leesMailSleepGegevens(e.dataTransfer);
      if (mailPayload) {
        e.preventDefault();
        e.stopPropagation();
        const berichten: MailOndubbeldBericht[] = [];
        let kandidaten: GroepOntvangerDoel[] = [];
        let titel = mailPayload.bronGroepNaam || mailPayload.onderwerpen?.[0] || t('Листи', 'Berichten');
        if (mailPayload.soort === 'hele-groep' && mailPayload.bronGroepId) {
          const gid = mailPayload.bronGroepId;
          const gBer = groepCtx.berichtenPerGroep.get(gid) || [];
          const gKan = groepCtx.kandidatenPerGroep.get(gid) || [];
          berichten.push(...gBer);
          kandidaten = [...gKan];
          const grpObj = groepCtx.groepen.find((x) => x.id === gid);
          if (grpObj) titel = grpObj.naam;
        }
        if (!berichten.length && mailPayload.berichtIds?.length) {
          const idSet = new Set(mailPayload.berichtIds);
          for (const b of groepCtx.alleBerichten) {
            if (idSet.has(b.id)) berichten.push(b);
          }
          if (!kandidaten.length) {
            kandidaten = bouwGroepOntvangerKandidaten(berichten, eigenAdressen);
          }
          if (berichten.length === 1 && berichten[0].onderwerp) {
            titel = berichten[0].onderwerp;
          }
        }
        const sjabloon: OpstelGroepInhoudSjabloon = 'overzicht';
        const html = bouwGroepInhoudHtml({ taal, titel, berichten, kandidaten, sjabloon });
        setInhoudBlokDrop({ titel, berichten, kandidaten, sjabloon });
        if (editorRef.current && heeftRijkeInhoud(waarde)) {
          editorRef.current.insertHtml(html);
        } else {
          opWijzig(html, platteTekstUitHtml(html));
        }
        return;
      }

      const pBijlage = leesBijlageSleepGegevens(e.dataTransfer);
      if (pBijlage) {
        e.preventDefault();
        e.stopPropagation();
        zetActieveBijlageSleep(null);
        void laadBijlageBlobVeilig({
          context: verzoekCtx,
          accountId: pBijlage.accountId || kanaalAccountId,
          cacheAccountId: pBijlage.cacheAccountId,
          messageId: pBijlage.messageId,
          item: pBijlage.item,
        })
          .then((bron) =>
            voegBijlagenToe([
              { blob: bron.blob, filename: bron.filename, contentType: bron.contentType },
            ]),
          )
          .catch(() => undefined);
        return;
      }

      const files = e.dataTransfer?.files;
      if (files && files.length && !e.defaultPrevented) {
        e.preventDefault();
        e.stopPropagation();
        void voegBijlagenToe(
          Array.from(files).map((f) => ({
            blob: f,
            filename: f.name,
            contentType: f.type || 'application/octet-stream',
          })),
        );
      }
    };

    const handleKeyDownCapture = (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !disabled && opCtrlEnter) {
        e.preventDefault();
        opCtrlEnter();
      }
    };

    return (
      <div
        className={`mail-rijk-antwoord-blok${compact ? ' is-compact' : ''}${heelTekst ? ' heel-tekst' : ''}`}
        onKeyDownCapture={handleKeyDownCapture}
      >
        {inhoudBlokDrop && (
          <OpstelGroepInhoudBalk
            taal={taal}
            titel={inhoudBlokDrop.titel}
            sjabloon={inhoudBlokDrop.sjabloon}
            opWisselSjabloon={(sjabloon) => {
              const html = bouwGroepInhoudHtml({
                taal,
                titel: inhoudBlokDrop.titel,
                berichten: inhoudBlokDrop.berichten,
                kandidaten: inhoudBlokDrop.kandidaten,
                sjabloon,
              });
              opWijzig(html, platteTekstUitHtml(html));
              setInhoudBlokDrop({ ...inhoudBlokDrop, sjabloon });
            }}
            opSluit={() => setInhoudBlokDrop(null)}
          />
        )}

        <div
          {...(veldDataAttribuut || {})}
          className={`mail-rijk-antwoord-editor-kader${sleepActief ? ' is-sleep-actief' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={() => setSleepActief(false)}
          onDrop={handleDrop}
        >
          <MailComposeEditor
            ref={editorRef}
            lang={taal}
            value={naarEditorHtml(waarde)}
            minHoogte={compact ? 110 : 165}
            maxHoogte={heelTekst ? undefined : compact ? 190 : 280}
            onChange={(html) => opWijzig(html, platteTekstUitHtml(html))}
            placeholder={placeholder}
            onRequestImage={() => imageInputRef.current?.click()}
          />
          <button
            type="button"
            className="mail-rijk-antwoord-hoek"
            aria-pressed={heelTekst}
            title={
              heelTekst
                ? t('Прокрутка всередині редактора', 'Scrollen in de editor')
                : t('Розгорнути весь текст', 'Hele tekst tonen')
            }
            aria-label={
              heelTekst
                ? t('Прокрутка всередині редактора', 'Scrollen in de editor')
                : t('Розгорнути весь текст', 'Hele tekst tonen')
            }
            onClick={() => setHeelTekst((v) => !v)}
          >
            <ChevronsUpDown size={15} aria-hidden="true" />
          </button>
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (!file.type.startsWith('image/') || file.size > MAX_INLINE_AFBEELDING_BYTES) {
              opFout?.(
                t(
                  'Оберіть зображення до 4 МБ.',
                  'Kies een afbeelding van maximaal 4 MB.',
                ),
              );
              return;
            }
            void leesBase64(file)
              .then((b64) => {
                editorRef.current?.insertImage(`data:${file.type};base64,${b64}`, file.name);
              })
              .catch((err) => {
                if (isLeesfout(err)) {
                  const u = bestandLeesUitleg(taal, bestandLeesfoutCode(err));
                  opFout?.(`${file.name}: ${u.waarom} ${u.doen}`);
                }
              });
          }}
        />
        <input
          ref={bestandRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const list = Array.from(e.target.files || []);
            e.target.value = '';
            if (!list.length) return;
            void voegBijlagenToe(
              list.map((f) => ({
                blob: f,
                filename: f.name,
                contentType: f.type || 'application/octet-stream',
              })),
            );
          }}
        />

        {hulpenOpen && (
          <MailInputTools
            lang={taal}
            context={verzoekCtx}
            onInsert={(value) => editorRef.current?.insertText(value)}
            onBackspace={() => editorRef.current?.backspace()}
          />
        )}

        {bijlagen.length > 0 && (
          <div className="mail-onder-antwoord-bijlagen" data-mail-onder-antwoord-bijlagen="1">
            {bijlagen.map((b) => (
              <span key={b.id} className="mail-onder-antwoord-bijlage-chip">
                <Paperclip size={11} aria-hidden="true" />
                <span title={b.filename}>{b.filename}</span>
                <small>
                  {b.bytes > 1048576
                    ? `${taal === 'nl' ? (b.bytes / 1048576).toFixed(1) : (b.bytes / 1048576).toFixed(1).replace('.', ',')} ${taal === 'nl' ? 'MB' : 'МБ'}`
                    : `${Math.max(1, Math.round(b.bytes / 1024))} ${taal === 'nl' ? 'KB' : 'КБ'}`}
                </small>
                <button
                  type="button"
                  aria-label={t(`Прибрати ${b.filename}`, `${b.filename} verwijderen`)}
                  onClick={() => opWijzigBijlagen((prev) => prev.filter((x) => x.id !== b.id))}
                >
                  <X size={11} aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="mail-rijk-antwoord-werkbalk">
          <div className="mail-rijk-antwoord-gereedschap">
            <IcoonActieKnop
              buttonRef={bijlageKnopRef as never}
              icoon={<Paperclip size={15} aria-hidden="true" />}
              label={t(
                'Додати файл, сховище чи матеріали групи',
                'Bestand, opslag of groepsmateriaal toevoegen',
              )}
              ariaLabel={t('Додати файл або джерело', 'Bestand of bron toevoegen')}
              className="mail-rijk-bijlage-actie"
              data-rijk-bijlage-knop="1"
              disabled={disabled}
              aria-haspopup="dialog"
              aria-expanded={bijlageMenuOpen}
              onClick={() => setBijlageMenuOpen((v) => !v)}
            />

            <MailAiToolbar
              lang={taal}
              context={verzoekCtx as never}
              getPlain={() => editorRef.current?.getPlainText() || platteTekstUitHtml(waarde)}
              getHtml={() => naarEditorHtml(waarde)}
              onApply={(html) => opWijzig(html, platteTekstUitHtml(html))}
              disabled={disabled}
            />

            <button
              type="button"
              className="mail-rijk-hulpen-pil"
              data-rijk-hulpen-knop="1"
              disabled={disabled}
              aria-expanded={hulpenOpen}
              aria-label={t('Інструменти введення', 'Invoerhulpmiddelen')}
              title={t(
                'Інструменти введення: укр./NL, трансліт, клавіатура, рукопис',
                'Invoerhulpmiddelen: Oekr./NL, translit, toetsenbord, handschrift',
              )}
              onClick={() => setHulpenOpen((v) => !v)}
            >
              <Keyboard size={15} aria-hidden="true" />
              <span>{t('Введення', 'Invoer')}</span>
            </button>
          </div>

          {rechtsActies && <div className="mail-rijk-antwoord-rechts">{rechtsActies}</div>}
        </div>

        <MailOpstelBijlageBronMenu
          taal={taal}
          open={bijlageMenuOpen}
          ankerRef={bijlageKnopRef}
          context={verzoekCtx}
          accountId={kanaalAccountId}
          groepen={groepCtx.groepen}
          berichtenPerGroep={groepCtx.berichtenPerGroep}
          kandidatenPerGroep={groepCtx.kandidatenPerGroep}
          alleBerichten={groepCtx.alleBerichten}
          opVoegBijlagenToe={voegBijlagenToe}
          opInsertHtml={(html) => editorRef.current?.insertHtml(html)}
          opKiesLokaalBestand={() => bestandRef.current?.click()}
          opKiesInlineAfbeelding={() => imageInputRef.current?.click()}
          opFout={(msg) => opFout?.(msg)}
          opSluit={() => setBijlageMenuOpen(false)}
        />
      </div>
    );
  },
);

export default MailRijkAntwoordBlok;
