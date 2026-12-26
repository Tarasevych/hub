import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Layers, Plus, Settings2 } from 'lucide-react';
import StableAvatar from './StabielAvatar';
import { Logo } from './merk/DienstLogo';
import MerkLogo from './merk/MerkLogo';
import type { MailConnector } from './MailAccountWisselaar';
import type { MailImapKoppelingPubliek } from '../shared/mail-aanbieders';
import { wisselRijen, wisselUitleg } from './mail/mail-wisselaar-model';
import './mail-account-kenteken.css';
import { focusTerug, focusVerloren, menuToets } from './platform/toegankelijk';

type Lang = 'uk' | 'nl';
type Account = { id: string; email: string; displayName: string; picture: string; accountRole: 'primary' | 'additional' };
type Props = { lang: Lang; accounts: Account[]; activeAccountId: string; connectors: MailConnector[]; imap?: MailImapKoppelingPubliek[]; onSelect: (id: string) => void; onManage: () => void; onAdd: () => void; onOpen?: () => void; activeImapId?: string; onSelectImap?: (id: string) => void; activeMicrosoftId?: string; onSelectMicrosoft?: (id: string) => void; alleKanalenActief?: boolean; onSelectAlleKanalen?: () => void };

const initialsOf = (a?: Account) => ((a?.displayName || a?.email || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('') || '?').toUpperCase();

/**
 * 21.10: клас «small» на фото в меню перейменовано на «is-klein» — глобальний модифікатор кнопки .small (index.css: padding .4rem .7rem,
 * min-height 44px) стискав фото до 17,6×40 (овал замість кола). Ініціали — у власному span, щоб логотип не ставав «першою дитиною».
 * Круглий аватар ПОШТОВОГО облікового запису (не всього сервісу) у правому куті, з логотипом сервісу (Google/Microsoft) на краю: одразу видно, яка пошта
 * зараз відкрита. Дотик відкриває список підключених скриньок для швидкого перемикання. Показується лише на вузьких екранах (на широких є перемикач у контекстній панелі).
 */
export default function MailAccountBadge({ lang, accounts, activeAccountId, connectors, imap = [], onSelect, onManage, onAdd, onOpen, activeImapId = '', onSelectImap, activeMicrosoftId = '', onSelectMicrosoft, alleKanalenActief = false, onSelectAlleKanalen }: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; right: number; maxHeight: number } | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const active = accounts.find((a) => a.id === activeAccountId) || accounts[0];
  // 15.11.2026: усі джерела (Google, Microsoft, IMAP: Ukr.net, I.ua, iCloud…) — одна модель src/mail/mail-wisselaar-model.ts.
  const rijen = useMemo(() => wisselRijen({ taal: lang, google: accounts, connectors, imap }), [lang, accounts, connectors, imap]);
  const extra = rijen.filter((r) => r.soort !== 'google');
  // MAIL-IMAP-LEZEN-001 + MAILGROEP-001: een gekozen IMAP- of Microsoft-mailbox is de actieve — de avatar toont dan haar letter en dienstlogo.
  const actiefExtra = (activeImapId ? rijen.find((r) => r.soort === 'imap' && r.id === activeImapId) : undefined)
    || (activeMicrosoftId ? rijen.find((r) => r.soort === 'microsoft' && r.id === activeMicrosoftId) : undefined);
  const actiefOfEersteExtra = actiefExtra || (!active ? extra[0] : undefined);

  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const plaatsBijwerken = () => {
      if (!trigger.current) return;
      const rect = trigger.current.getBoundingClientRect();
      const vv = window.visualViewport;
      const height = vv ? vv.height : window.innerHeight;
      const width = vv ? vv.width : window.innerWidth;
      const right = Math.max(8, Math.min(Math.max(8, width - 348), Math.round(width - rect.right)));
      setPlace({
        top: Math.round(rect.bottom + 8),
        right,
        maxHeight: Math.max(160, Math.round(height - rect.bottom - 16)),
      });
    };
    plaatsBijwerken();
    window.addEventListener('resize', plaatsBijwerken, { passive: true });
    return () => window.removeEventListener('resize', plaatsBijwerken);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open]);

  // Toegankelijkheid 21.10 (WAI-ARIA menu): open → focus op de gekozen mailbox (of het eerste item); ↑/↓/Home/End; Esc/Tab sluiten;
  // dicht → focus terug op de avatar (tenzij een actie de focus elders zette).
  const menuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open || !place) return;
    const r = requestAnimationFrame(() => { const m = menuRef.current; (m?.querySelector<HTMLElement>('[role=menuitemradio][aria-checked=true]') || m?.querySelector<HTMLElement>('[role^=menuitem]'))?.focus(); });
    return () => cancelAnimationFrame(r);
  }, [open, place]);
  useEffect(() => { if (!open) return; return () => { requestAnimationFrame(() => { if (focusVerloren()) focusTerug(trigger.current); }); }; }, [open]);
  const menuToetsen = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role^=menuitem]') || [])];
    if (menuToets(e, items)) return;
    if (e.key === 'Tab') { setOpen(false); trigger.current?.focus(); }
  };
  if (!active && !actiefOfEersteExtra && !alleKanalenActief) return null;
  return (
    <div ref={root} className="mail-account-badge">
      <button ref={trigger} type="button" className="mail-account-badge-trigger" aria-haspopup="menu" aria-expanded={open}
        aria-label={`${t('Поштовий обліковий запис', 'Mailaccount')}: ${alleKanalenActief ? t('Усі підключені скриньки', 'Alle gekoppelde mailboxen') : (actiefOfEersteExtra?.email || active?.email || '')}. ${t('Змінити', 'Wijzigen')}`} onClick={() => setOpen((v) => { if (!v) onOpen?.(); return !v; })}>
        {alleKanalenActief ? <>
          <span className="mail-account-badge-photo"><span className="mail-account-badge-initial"><Layers size={16} /></span></span>
        </> : actiefOfEersteExtra ? <>
          <span className="mail-account-badge-photo"><span className="mail-account-badge-initial">{(actiefOfEersteExtra.email[0] || '?').toUpperCase()}</span></span>
          <span className="mail-account-badge-logo is-merk" aria-hidden="true"><MerkLogo id={actiefOfEersteExtra.id} naam={actiefOfEersteExtra.dienst} logo={actiefOfEersteExtra.merk} maat={16} /></span>
        </> : active ? <>
          <span className="mail-account-badge-photo"><StableAvatar src={active.picture} fallback={initialsOf(active)} alt="" /></span>
          <span className="mail-account-badge-logo" aria-hidden="true"><Logo kind="google" size={14} /></span>
        </> : null}
      </button>
      {open && place && (
        <div ref={menuRef} className="mail-account-badge-menu" role="menu" aria-label={t('Поштові скриньки', 'Mailboxen')} onKeyDown={menuToetsen} style={{ top: place.top, right: place.right, maxHeight: place.maxHeight }}>
          <header role="none"><strong>{t('Поштові скриньки', 'Mailboxen')}</strong><small>{t('Оберіть, яку пошту показувати', 'Kies welke mailbox wordt getoond')}</small></header>
          <div className="mail-account-badge-list">
            {onSelectAlleKanalen && (
              <button key="alle-kanalen" type="button" role="menuitemradio" aria-checked={alleKanalenActief} className={alleKanalenActief ? 'active' : ''}
                onClick={() => { setOpen(false); onSelectAlleKanalen(); }}>
                <span className="mail-account-badge-photo is-klein" aria-hidden="true"><span className="mail-account-badge-initial"><Layers size={15} /></span></span>
                <span><strong>{t('Усі підключені скриньки', 'Alle gekoppelde mailboxen')}</strong><small>{t('Об’єднана пошта всіх каналів', 'Gecombineerde post van alle kanalen')}</small></span>
                {alleKanalenActief ? <Check size={18} /> : null}
              </button>
            )}
            {accounts.map((a) => (
              <button key={`g:${a.id}`} type="button" role="menuitemradio" aria-checked={!alleKanalenActief && !actiefExtra && a.id === activeAccountId} className={!alleKanalenActief && !actiefExtra && a.id === activeAccountId ? 'active' : ''}
                onClick={() => { setOpen(false); if (alleKanalenActief || actiefExtra || a.id !== activeAccountId) onSelect(a.id); }}>
                <span className="mail-account-badge-photo is-klein" aria-hidden="true"><StableAvatar src={a.picture} fallback={<span className="mail-account-badge-initial">{initialsOf(a)}</span>} alt="" /><span className="mail-account-badge-logo"><Logo kind="google" size={12} /></span></span>
                <span><strong>{a.displayName || a.email}</strong><small>{a.email}{a.accountRole === 'primary' ? ` · ${t('основний', 'primair')}` : ''}</small></span>
                {!alleKanalenActief && !actiefExtra && a.id === activeAccountId ? <Check size={18} /> : null}
              </button>
            ))}
            {extra.map((r) => {
              const isActief = !alleKanalenActief && ((r.soort === 'imap' && r.id === activeImapId) || (r.soort === 'microsoft' && r.id === activeMicrosoftId));
              return (
              <button key={r.sleutel} type="button" role={r.kiesbaar ? 'menuitemradio' : 'menuitem'} aria-checked={r.kiesbaar ? isActief : undefined} title={wisselUitleg(r, lang)}
                className={[r.aandacht ? 'aandacht' : '', isActief ? 'active' : ''].filter(Boolean).join(' ')}
                onClick={() => { setOpen(false); if (r.kiesbaar && r.soort === 'imap' && onSelectImap) onSelectImap(r.id); else if (r.kiesbaar && r.soort === 'microsoft' && onSelectMicrosoft) onSelectMicrosoft(r.id); else onManage(); }}>
                <span className="mail-account-badge-photo is-klein" aria-hidden="true"><span className="mail-account-badge-initial">{(r.email[0] || '?').toUpperCase()}</span><span className="mail-account-badge-logo is-merk"><MerkLogo id={r.id} naam={r.dienst} logo={r.merk} maat={16} /></span></span>
                <span><strong>{r.titel}</strong><small>{r.stand}</small></span>
                {isActief ? <Check size={18} /> : r.kiesbaar ? null : <Settings2 size={18} />}
              </button>
              );
            })}
          </div>
          <footer role="none"><button type="button" role="menuitem" onClick={() => { setOpen(false); onAdd(); }}><Plus size={18} /><span>{t('Додати обліковий запис', 'Account toevoegen')}</span></button></footer>
        </div>
      )}
    </div>
  );
}
