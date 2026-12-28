import { AppWindow, Archive, Download, File, FilePlus2, Forward, Layers, MailPlus, Reply, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type DragEvent as ReactDragEvent } from 'react';
import { createPortal } from 'react-dom';
import { toonLabel } from './bijlage-weergave/labels';
import { emitCanonicalNotice } from './canoniek-meldingen';
import { MailBijlageOpslaanKiezer } from './MailExternOpslaanDialoog';
import MailAttachmentMiniature, { type MailAttachmentDensity } from './MailBijlageMiniatuur';
import {
  describeMailAttachment,
  formatMailAttachmentSize,
  loadMailAttachmentPreview,
  revokeMailAttachmentPreview,
  type MailAttachment,
  type MailAttachmentPreview,
} from './MailBijlageVoorbeeld';
import {
  isOpstelVensterOpen,
  openMailBijlageInVenster,
  schrijfBijlageSleepGegevens,
  stuurMailBijlageDoorAlsNieuwBericht,
  stuurMailBijlageNaarVensterOfGroep,
  voegMailBijlageToeAanOpenOpstel,
  zetActieveBijlageSleep,
} from './mail/mail-bijlage-acties';
import { mailGroepenWerkruimteBeheer } from './mail/mail-groepen-werkruimte-staat';
import type { MailAttachmentPresentation } from './mail-dichtheid-profiel';
import './mail/mail-lezer-opstel.css';

/* de kaart laadt een rijk voorbeeld pas als ze zichtbaar is én het formaat daadwerkelijk inline inhoud in de kaart toont;
 grotere bestanden alleen uit de lokale cache tot de eigenaar klikt */
const KAART_AUTO_NETWERK_MAX_BYTES = 256 * 1024;
const KAART_INLINE_SOORTEN = new Set(['image', 'video', 'archive', 'text', 'calendar', 'contact']);
const KAART_MENU_EVENT = 'mail:bijlage-kaart-menu';

type Props = {
  lang?: 'uk' | 'nl';
  item: MailAttachment;
  density: MailAttachmentDensity;
  presentation: MailAttachmentPresentation;
  showName: boolean;
  showSize: boolean;
  context: Record<string, string>;
  accountId: string;
  cacheAccountId: string;
  messageId: string;
  subject?: string;
  searchMatch?: boolean;
  searchMatchLabel?: string;
  /** pakket 2: versie van hetzelfde document in dit gesprek («v3 · остання») */
  versie?: { nummer: number; totaal: number; laatste: boolean } | null;
  onOpen: () => void;
  onSave?: () => void;
  onDownload: () => void;
  onAddToReply?: () => void;
  onForward?: () => void;
  onWindow?: () => void;
};

type ActiefMenu = 'opslaan' | 'deel' | null;

export default function MailAttachmentCard({
  lang = 'uk',
  item,
  density,
  presentation,
  showName,
  showSize,
  context,
  accountId,
  cacheAccountId,
  messageId,
  subject = '',
  searchMatch = false,
  searchMatchLabel = '',
  versie = null,
  onOpen,
  onDownload,
  onAddToReply,
  onForward,
  onWindow,
}: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const kaartMenuId = useId();
  const kaartRef=useRef<HTMLElement|null>(null),[zichtbaar,setZichtbaar]=useState(false);
  useEffect(()=>{if(zichtbaar)return;const el=kaartRef.current;if(!el||typeof IntersectionObserver==='undefined'){setZichtbaar(true);return}const io=new IntersectionObserver(items=>{if(items.some(x=>x.isIntersecting)){setZichtbaar(true);io.disconnect()}},{rootMargin:'160px'});io.observe(el);return()=>io.disconnect()},[zichtbaar]);

  const [preview, setPreview] = useState<MailAttachmentPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [actiefMenu, setActiefMenu] = useState<ActiefMenu>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number; maxH: number; width: number }>({
    left: 16,
    top: 16,
    maxH: 420,
    width: 340,
  });
  const [sleepActief, setSleepActief] = useState(false);
  const opslaanKnopRef = useRef<HTMLButtonElement | null>(null);
  const deelKnopRef = useRef<HTMLButtonElement | null>(null);
  const portaalRef = useRef<HTMLDivElement | null>(null);

  const descriptor = describeMailAttachment(item);
  const toontInlineVoorbeeld = presentation === 'preview' && KAART_INLINE_SOORTEN.has(descriptor.kind);
  const sizeText = formatMailAttachmentSize(item.sizeBytes, lang);
  const formatLabel = toonLabel(preview?.descriptor.label || descriptor.label, lang);
  const contentType = preview?.descriptor.contentType || descriptor.contentType;
  const tooltip = `${item.filename} · ${formatLabel} · ${contentType} · ${sizeText}`;
  const textLimit = density === 'minimum' ? 120 : density === 'detailed' ? 240 : density === 'normal' ? 440 : 700;
  const entryLimit = density === 'minimum' ? 1 : density === 'detailed' ? 2 : density === 'normal' ? 3 : 5;

  useEffect(() => {
    let live = true;
    let current: MailAttachmentPreview | null = null;
    let idleId: number | undefined;
    let timerId: number | undefined;
    setPreview(null);
    if (!toontInlineVoorbeeld || !zichtbaar) {
      setLoading(false);
      return () => {
        live = false;
      };
    }
    const alleenKesh = Number(item.sizeBytes || 0) > KAART_AUTO_NETWERK_MAX_BYTES;
    const start = () => {
      if (!live) return;
      setLoading(!alleenKesh);
      void loadMailAttachmentPreview({
        context,
        accountId,
        cacheAccountId,
        messageId,
        item,
        ...(alleenKesh ? { cacheOnly: true } : {}),
      })
        .then((value) => {
          current = value;
          if (live) setPreview(value);
          else revokeMailAttachmentPreview(value);
        })
        .catch(() => {})
        .finally(() => {
          if (live) setLoading(false);
        });
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) idleId = w.requestIdleCallback(start, { timeout: 600 });
    else timerId = window.setTimeout(start, 160);
    return () => {
      live = false;
      if (idleId !== undefined) w.cancelIdleCallback?.(idleId);
      if (timerId !== undefined) window.clearTimeout(timerId);
      if (current) revokeMailAttachmentPreview(current);
    };
  },[accountId,cacheAccountId,messageId,item.providerAttachmentId,toontInlineVoorbeeld,zichtbaar]);

  useEffect(() => {
    const opAnderMenu = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== kaartMenuId) {
        setActiefMenu(null);
      }
    };
    window.addEventListener(KAART_MENU_EVENT, opAnderMenu);
    return () => window.removeEventListener(KAART_MENU_EVENT, opAnderMenu);
  }, [kaartMenuId]);

  useEffect(() => {
    if (!actiefMenu) return;
    const sluitBuiten = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (portaalRef.current?.contains(target)) return;
      if (opslaanKnopRef.current?.contains(target) || deelKnopRef.current?.contains(target)) return;
      setActiefMenu(null);
    };
    const opEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setActiefMenu(null);
      }
    };
    document.addEventListener('pointerdown', sluitBuiten, true);
    document.addEventListener('keydown', opEsc, true);
    return () => {
      document.removeEventListener('pointerdown', sluitBuiten, true);
      document.removeEventListener('keydown', opEsc, true);
    };
  }, [actiefMenu]);

  const openMenu = (menu: Exclude<ActiefMenu, null>, anker: HTMLButtonElement | null) => {
    if (actiefMenu === menu) {
      setActiefMenu(null);
      return;
    }
    window.dispatchEvent(new CustomEvent(KAART_MENU_EVENT, { detail: kaartMenuId }));
    if (anker && typeof window !== 'undefined') {
      const r = anker.getBoundingClientRect();
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const width = menu === 'opslaan' ? Math.min(368, vw - 16) : Math.min(310, vw - 16);
      const maxEstH = menu === 'opslaan' ? 450 : 340;
      const spaceBelow = vh - r.bottom - 10;
      const flipUp = spaceBelow < 220 && r.top > spaceBelow;
      const left = Math.max(8, Math.min(vw - width - 8, r.right - width));
      const top = flipUp
        ? Math.max(8, r.top - Math.min(maxEstH, r.top - 12) - 6)
        : Math.max(8, Math.min(vh - 180, r.bottom + 6));
      const maxH = Math.max(170, flipUp ? r.top - top - 6 : vh - top - 10);
      setMenuPos({ left, top, maxH, width });
    }
    setActiefMenu(menu);
  };

  const resolvedKind: string = preview ? (preview.embeddedPdf ? 'pdf' : preview.descriptor.kind) : descriptor.kind;
  const visualToontMiniatuur =
    presentation === 'compact'
    || !preview
    || resolvedKind === 'pdf'
    || !(['image', 'video', 'audio', 'archive', 'text', 'calendar', 'contact'].includes(resolvedKind));

  // Прибираємо дублювання типу файла (PDF тощо), коли мініатюра або сама назва файла вже чітко показує тип
  const extNaam = (item.filename || '').toLowerCase();
  const normFmt = formatLabel.toLowerCase().trim();
  const toonFormaatInVoet = !showName || (!visualToontMiniatuur && (!normFmt || !extNaam.endsWith(`.${normFmt}`)));

  const visual = () => {
    if(presentation==='compact')return <MailAttachmentMiniature descriptor={descriptor} density={density} variant='row' />;
    if (!preview) return <MailAttachmentMiniature descriptor={descriptor} density={density} variant='reader' loading={loading} />;
    const kind:string=preview.embeddedPdf?'pdf':preview.descriptor.kind;
    if (kind === 'image') return <img src={preview.renderUrl} alt='' />;
    if(kind==='pdf')return <MailAttachmentMiniature descriptor={preview.descriptor} density={density} variant='reader'/>;
    if (kind === 'video') return <video src={preview.renderUrl} muted preload='metadata' />;
    if (kind === 'audio') return <div className='mail-attachment-card-glyph'><File /></div>;
    if (kind === 'archive') {
      return (
        <div className='mail-attachment-card-archive'>
          <Archive />
          <ul>{preview.archiveEntries.slice(0, entryLimit).map((entry) => <li key={`${entry.localOffset}:${entry.name}`}>{entry.name}</li>)}</ul>
        </div>
      );
    }
    if (kind === 'text' || kind === 'calendar' || kind === 'contact') return <pre>{preview.text.slice(0, textLimit)}</pre>;
    return <MailAttachmentMiniature descriptor={preview.descriptor} density={density} variant='reader' />;
  };

  const lblOpslaan=t('Зберегти','Opslaan');
  const lblDownload=t('Завантажити','Downloaden');
  const opslaanLabel = `${lblOpslaan} / ${lblDownload.toLowerCase()}…`;
  const vensterKnopBeschikbaar = Boolean(onWindow || (accountId && messageId));
  const deelKnopBeschikbaar = Boolean(onAddToReply || onForward || (accountId && messageId));

  const openVensterActie = () => {
    if (onWindow) {
      onWindow();
      return;
    }
    void openMailBijlageInVenster({ context, accountId, cacheAccountId, messageId, item, taal: lang });
  };

  const stuurDoorActie = () => {
    if (onForward) {
      onForward();
      return;
    }
    void stuurMailBijlageDoorAlsNieuwBericht({ context, accountId, cacheAccountId, messageId, item, subject, taal: lang });
  };

  const handleDragStart = (e: ReactDragEvent<HTMLElement>) => {
    if ((e.target as HTMLElement | null)?.closest('button')) {
      // Перетягувати зручно за картку й прев’ю; окремі кнопки дій не блокуємо
    }
    setActiefMenu(null);
    setSleepActief(true);
    schrijfBijlageSleepGegevens(e.dataTransfer, {
      accountId,
      cacheAccountId,
      messageId,
      item,
      onderwerp: subject,
    });
  };

  const handleDragEnd = () => {
    setSleepActief(false);
    zetActieveBijlageSleep(null);
  };

  const werkSnapshot = actiefMenu === 'deel' ? mailGroepenWerkruimteBeheer.momentopname() : null;
  const openVenstersVoorDeel = werkSnapshot
    ? [
        ...werkSnapshot.openGroepVensterIds.map((gid) => ({
          sleutel: `groep:${gid}`,
          groepId: gid,
          naam: werkSnapshot.overzichtSnapshot?.groepen?.find((g) => g.id === gid)?.naam || gid,
          ingeklapt:
            werkSnapshot.ingeklapteVensterIds.includes(`groep:${gid}`)
            || werkSnapshot.geminimaliseerdIds.includes(`groep:${gid}`),
        })),
        ...werkSnapshot.openMiniVensters.map((mv) => ({
          sleutel: `mini:${mv.vensterId}`,
          groepId: mv.bronGroepId || '',
          naam: mv.titel,
          ingeklapt:
            werkSnapshot.ingeklapteVensterIds.includes(`mini:${mv.vensterId}`)
            || werkSnapshot.geminimaliseerdIds.includes(`mini:${mv.vensterId}`),
        })),
      ]
    : [];

  return (
    <article
      ref={kaartRef}
      draggable
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      className={`mail-attachment-card${searchMatch ? ' search-match' : ''}${sleepActief ? ' is-bijlage-sleep' : ''}`}
      data-bijlage-id={item.providerAttachmentId}
      data-attachment-density={density}
      data-presentation={presentation}
      data-preview-state={preview ? 'full' : loading ? 'metadata-loading' : 'metadata'}
      data-search-attachment-match={searchMatch ? 'true' : undefined}
    >
      {searchMatch && (
        <span className='mail-attachment-search-match'>
          {searchMatchLabel || t('Збіг пошуку', 'Zoekresultaat')}
        </span>
      )}
      <button
        type='button'
        className='mail-attachment-card-preview'
        aria-label={tooltip}
        title={tooltip}
        onClick={onOpen}
      >
        {visual()}
      </button>
      <footer>
        <button
          type='button'
          className='mail-attachment-card-name'
          aria-label={tooltip}
          title={tooltip}
          onClick={onOpen}
        >
          <strong>{showName ? item.filename : formatLabel}</strong>
          {(versie || toonFormaatInVoet || showSize) && (
            <small>
              {versie && (
                <span
                  className='mail-attachment-versie'
                  data-laatste={versie.laatste ? 'ja' : undefined}
                  title={
                    lang === 'uk'
                      ? `Версія ${versie.nummer} з ${versie.totaal} цього документа в гілці`
                      : `Versie ${versie.nummer} van ${versie.totaal} van dit document in het gesprek`
                  }
                >
                  v{versie.nummer}
                  {versie.laatste
                    ? (lang === 'uk' ? ' · остання' : ' · laatste')
                    : (lang === 'uk' ? ` з ${versie.totaal}` : ` van ${versie.totaal}`)}
                </span>
              )}
              {toonFormaatInVoet && <span>{showName ? formatLabel : contentType}</span>}
              {showSize && <span>{sizeText}</span>}
            </small>
          )}
        </button>
        <div>
          <button
            ref={opslaanKnopRef}
            type='button'
            data-vk-opslaan-menu='1'
            aria-haspopup='dialog'
            aria-expanded={actiefMenu === 'opslaan'}
            title={opslaanLabel}
            aria-label={`${opslaanLabel} ${item.filename}`}
            onClick={(e) => {
              e.stopPropagation();
              openMenu('opslaan', e.currentTarget);
            }}
          >
            <Download />
          </button>

          {vensterKnopBeschikbaar && (
            <button
              type='button'
              title={t('Відкрити в окремому вікні', 'In een eigen venster openen')}
              aria-label={`${t('Відкрити в окремому вікні', 'In een eigen venster openen')}: ${item.filename}`}
              data-vk-venster
              onClick={(e) => {
                e.stopPropagation();
                setActiefMenu(null);
                openVensterActie();
              }}
            >
              <AppWindow />
            </button>
          )}

          {deelKnopBeschikbaar && (
            <button
              ref={deelKnopRef}
              type='button'
              data-vk-deel-menu='1'
              aria-haspopup='menu'
              aria-expanded={actiefMenu === 'deel'}
              title={t('Додати до відповіді або переслати…', 'Aan antwoord toevoegen of doorsturen…')}
              aria-label={`${t('Додати до відповіді або переслати', 'Aan antwoord toevoegen of doorsturen')}: ${item.filename}`}
              onClick={(e) => {
                e.stopPropagation();
                openMenu('deel', e.currentTarget);
              }}
            >
              {onAddToReply ? <Reply /> : <Forward />}
            </button>
          )}
        </div>
      </footer>

      {actiefMenu && typeof document !== 'undefined' && createPortal(
        <div
          ref={portaalRef}
          className={`mail-bijlage-kaart-portaal is-${actiefMenu}`}
          data-mail-bijlage-kaart-portaal={actiefMenu}
          role={actiefMenu === 'opslaan' ? 'dialog' : 'menu'}
          aria-label={item.filename}
          style={{
            position: 'fixed',
            left: `${Math.round(menuPos.left)}px`,
            top: `${Math.round(menuPos.top)}px`,
            width: `${Math.round(menuPos.width)}px`,
            maxHeight: `${Math.round(menuPos.maxH)}px`,
            zIndex: 270020,
          } as CSSProperties}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className='mail-bijlage-kaart-portaal-kop'>
            <strong title={item.filename}>{item.filename}</strong>
            <button
              type='button'
              className='mail-bijlage-kaart-portaal-sluit'
              aria-label={t('Закрити меню', 'Menu sluiten')}
              onClick={() => setActiefMenu(null)}
            >
              <X size={13} aria-hidden='true' />
            </button>
          </div>

          {actiefMenu === 'opslaan' ? (
            <MailBijlageOpslaanKiezer
              compact
              lang={lang}
              context={context}
              mailAccountId={accountId}
              items={[
                {
                  kind: 'attachment',
                  messageId,
                  attachmentId: item.providerAttachmentId,
                  filename: item.filename,
                  contentType: item.contentType,
                  sizeBytes: item.sizeBytes,
                  accountId,
                  cacheAccountId,
                },
              ]}
              onDownloadLocal={onDownload}
              onClose={() => setActiefMenu(null)}
              onSaved={(msg) => emitCanonicalNotice({ text: msg, kind: 'success', source: 'mail' })}
            />
          ) : (
            <div className='mail-bijlage-deel-lijst'>
              {onAddToReply && (
                <button
                  type='button'
                  role='menuitem'
                  className='mail-bijlage-deel-item'
                  data-vk-antwoord='1'
                  onClick={() => {
                    setActiefMenu(null);
                    onAddToReply();
                  }}
                >
                  <Reply size={14} aria-hidden='true' />
                  <span>
                    <strong>{t('Додати до поточної відповіді', 'Aan huidig antwoord toevoegen')}</strong>
                    <small>{t('Прикріпити до відповіді у цьому відкритому вікні', 'Toevoegen aan het antwoord hier')}</small>
                  </span>
                </button>
              )}

              <button
                type='button'
                role='menuitem'
                className='mail-bijlage-deel-item'
                data-vk-doorsturen='1'
                onClick={() => {
                  setActiefMenu(null);
                  stuurDoorActie();
                }}
              >
                <Forward size={14} aria-hidden='true' />
                <span>
                  <strong>{t('Переслати це вкладення новим листом', 'Deze bijlage als nieuw bericht doorsturen')}</strong>
                  <small>{t('Створити лист із прикріпленим файлом', 'Nieuw bericht openen met dit bestand')}</small>
                </span>
              </button>

              {isOpstelVensterOpen() && (
                <button
                  type='button'
                  role='menuitem'
                  className='mail-bijlage-deel-item'
                  data-vk-open-opstel='1'
                  onClick={() => {
                    setActiefMenu(null);
                    void voegMailBijlageToeAanOpenOpstel({
                      context,
                      accountId,
                      cacheAccountId,
                      messageId,
                      item,
                      taal: lang,
                    });
                  }}
                >
                  <FilePlus2 size={14} aria-hidden='true' />
                  <span>
                    <strong>{t('Додати у відкритий новий лист', 'Aan geopend nieuw bericht toevoegen')}</strong>
                    <small>{t('Вставити без втрати тексту й отримувачів', 'Invoegen in de open concept-e-mail')}</small>
                  </span>
                </button>
              )}

              {openVenstersVoorDeel.length > 0 && (
                <>
                  <div className='mail-bijlage-deel-scheider'>
                    {t('Додати в інше відкрите чи згорнуте вікно', 'Toevoegen aan een ander venster')}
                  </div>
                  {openVenstersVoorDeel.map((v) => (
                    <button
                      key={v.sleutel}
                      type='button'
                      role='menuitem'
                      className='mail-bijlage-deel-item'
                      data-vk-naar-venster={v.sleutel}
                      onClick={() => {
                        setActiefMenu(null);
                        void stuurMailBijlageNaarVensterOfGroep({
                          context,
                          accountId,
                          cacheAccountId,
                          messageId,
                          item,
                          vensterId: v.sleutel,
                          doelSleutel: v.sleutel,
                          groepId: v.groepId || undefined,
                          taal: lang,
                        });
                      }}
                    >
                      {v.sleutel.startsWith('groep:') ? <Layers size={14} aria-hidden='true' /> : <MailPlus size={14} aria-hidden='true' />}
                      <span>
                        <strong>{v.naam}</strong>
                        <small>
                          {v.ingeklapt
                            ? t('Згорнуте — розгорнеться й прикріпить у відповідь', 'Ingeklapt — klapt uit en voegt toe')
                            : t('Прикріпити до відповіді в цьому вікні', 'Toevoegen aan het antwoord in dit venster')}
                        </small>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}
    </article>
  );
}
