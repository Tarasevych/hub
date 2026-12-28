// Спільне контекстне меню (ПКМ) та інформаційна підказка відключеного каналу (i) зі швидким перевходом на місці (MAILGROEP-002).
// Gedeeld contextmenu (rechtermuisklik) en info-popover voor losgekoppelde kanalen met inline herverbinden.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, RefreshCw, X } from 'lucide-react';
import Merk from '../merk/Merk';
import { kanaalStatusTekst, type MailKanaalStatus } from '../../shared/mail-aanbieder-grenzen';

export type ContextMenuActie = {
  id: string;
  label: string;
  icoon?: ReactNode;
  gevaar?: boolean;
  uitgeschakeld?: boolean;
  scheiderErna?: boolean;
  opKlik: () => void;
};

export type ContextMenuStaat = {
  x: number;
  y: number;
  titel?: string;
  acties: ContextMenuActie[];
};

export function MailGroepContextMenu({
  menu,
  opSluit,
}: {
  menu: ContextMenuStaat | null;
  opSluit: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu || typeof window === 'undefined') {
      setPos(null);
      return;
    }
    const el = ref.current;
    const w = el?.offsetWidth || 240;
    const h = el?.offsetHeight || Math.min(360, menu.acties.length * 38 + 40);
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const left = Math.max(8, Math.min(vw - w - 8, menu.x));
    const top = Math.max(8, Math.min(vh - h - 8, menu.y));
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const buiten = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) opSluit();
    };
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        opSluit();
      }
    };
    const scroll = () => opSluit();
    document.addEventListener('pointerdown', buiten, true);
    document.addEventListener('keydown', toets, true);
    window.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('pointerdown', buiten, true);
      document.removeEventListener('keydown', toets, true);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [menu, opSluit]);

  if (!menu || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={ref}
      role="menu"
      data-mail-context-menu="1"
      className="mail-groep-ctx-menu"
      style={{
        position: 'fixed',
        left: pos ? pos.left : Math.max(8, menu.x),
        top: pos ? pos.top : Math.max(8, menu.y),
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      {menu.titel && <div className="mail-groep-ctx-titel">{menu.titel}</div>}
      {menu.acties.map((a) => (
        <div key={a.id} className="mail-groep-ctx-item-wrap">
          <button
            type="button"
            role="menuitem"
            disabled={a.uitgeschakeld}
            className={a.gevaar ? 'mail-groep-ctx-item is-gevaar' : 'mail-groep-ctx-item'}
            onClick={() => {
              if (a.uitgeschakeld) return;
              opSluit();
              a.opKlik();
            }}
          >
            {a.icoon && <span className="mail-groep-ctx-icoon" aria-hidden="true">{a.icoon}</span>}
            <span>{a.label}</span>
          </button>
          {a.scheiderErna && <div className="mail-groep-ctx-scheider" aria-hidden="true" />}
        </div>
      ))}
    </div>,
    document.body,
  );
}

export type KanaalPopoverDoel = {
  kanaalSleutel: string;
  email: string;
  merk: string;
  aanbieder: string;
  status: MailKanaalStatus;
  ankerRect: DOMRect;
};

function redenDetail(status: MailKanaalStatus, taal: 'uk' | 'nl'): string {
  const nl = taal === 'nl';
  if (status === 'kluis_gesloten') {
    return nl
      ? 'De sleutelkluis is gesloten. Daardoor kunnen opgeslagen aanmeldgegevens voor dit kanaal nu niet worden gelezen.'
      : 'Сховище ключів зачинене, тому збережені дані доступу для цього каналу тимчасово недоступні.';
  }
  if (status === 'herverbinden_nodig') {
    return nl
      ? 'De sessie of het app-wachtwoord is verlopen of ingetrokken door de provider. Alle eerdere berichten blijven veilig bewaard.'
      : 'Токен доступу або пароль застосунку протерміновано чи відкликано провайдером. Усі попередні листи безпечно збережено.';
  }
  return nl
    ? 'Deze postbus is losgekoppeld. U kunt berichten nog lezen, maar antwoorden via dit adres werkt pas na opnieuw koppelen.'
    : 'Цю скриньку відключено. Листи залишаються доступними для читання, а відповіді з цієї адреси запрацюють після повторного входу.';
}

export function MailKanaalInfoPopover({
  taal,
  doel,
  opSluit,
  opHerverbind,
}: {
  taal: 'uk' | 'nl';
  doel: KanaalPopoverDoel | null;
  opSluit: () => void;
  opHerverbind?: (kanaalSleutel: string) => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!doel || typeof window === 'undefined') {
      setPos(null);
      return;
    }
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const w = Math.min(320, vw - 16);
    const h = ref.current?.offsetHeight || 190;
    const left = Math.max(8, Math.min(vw - w - 8, doel.ankerRect.left));
    const onderRuimte = vh - doel.ankerRect.bottom;
    const top = onderRuimte >= h + 14
      ? doel.ankerRect.bottom + 8
      : Math.max(8, doel.ankerRect.top - h - 8);
    setPos({ left, top });
  }, [doel]);

  useEffect(() => {
    if (!doel) return;
    const buiten = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) opSluit();
    };
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        opSluit();
      }
    };
    document.addEventListener('pointerdown', buiten, true);
    document.addEventListener('keydown', toets, true);
    return () => {
      document.removeEventListener('pointerdown', buiten, true);
      document.removeEventListener('keydown', toets, true);
    };
  }, [doel, opSluit]);

  if (!doel || typeof document === 'undefined') return null;

  const statusTitel = kanaalStatusTekst(doel.status, doel.email, doel.aanbieder)[nl ? 1 : 0];
  const isKluis = doel.status === 'kluis_gesloten';

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={t('Інформація про поштовий канал', 'Informatie over e-mailkanaal')}
      data-mail-kanaal-popover="1"
      className="mail-kanaal-info-popover"
      style={{
        position: 'fixed',
        left: pos ? pos.left : 12,
        top: pos ? pos.top : 80,
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <div className="mail-kanaal-info-kop">
        <span className="mail-kanaal-info-merk">
          <Merk merk={doel.merk} naam={doel.aanbieder || doel.email} maat={20} vorm="rond" />
          <strong>{doel.email || doel.aanbieder}</strong>
        </span>
        <button type="button" className="mail-kanaal-info-sluit" onClick={opSluit} aria-label={t('Закрити', 'Sluiten')}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="mail-kanaal-info-status">{statusTitel}</div>
      <p className="mail-kanaal-info-tekst">{redenDetail(doel.status, taal)}</p>
      {doel.status !== 'verbonden' && opHerverbind && (
        <div className="mail-kanaal-info-acties">
          <button
            type="button"
            className="mail-groep-actie-primair"
            onClick={() => {
              const sleutel = doel.kanaalSleutel;
              opSluit();
              opHerverbind(sleutel);
            }}
          >
            {isKluis ? <KeyRound size={14} aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
            <span>{isKluis ? t('Відкрити сховище', 'Kluis openen') : t('Перепідключити зараз', 'Nu opnieuw koppelen')}</span>
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
