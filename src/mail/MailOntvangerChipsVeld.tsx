// Спільні редаговані чіпи отримувачів із фотографією контакту, видаленням, виправленням адреси та перетягуванням між полями «Кому» / «Копія» / «Прихована копія».
import {
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';
import { GripVertical, X } from 'lucide-react';
import AfzenderFoto from '../afzenders/AfzenderFoto';
import {
  adressenGeldig,
  combineerOntvangerTekst,
  formatteerOntvangerItem,
  ontleedEenOntvanger,
  ontleedOntvangerTekst,
  verrijkOntvangerMetNaam,
  verwijderOntvangerUitTekst,
  voegOntvangerToeAanTekst,
  type OntvangerChipItem,
  type OntvangerRol,
} from './mail-ontvanger-adres-hulp';
export {
  adressenGeldig,
  combineerOntvangerTekst,
  formatteerOntvangerItem,
  ontleedEenOntvanger,
  ontleedOntvangerTekst,
  verrijkOntvangerMetNaam,
  verwijderOntvangerUitTekst,
  voegOntvangerToeAanTekst,
  type OntvangerChipItem,
  type OntvangerRol,
};
import {
  berekenGroepLidmaatschap,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import {
  MAIL_SLEEP_MIME,
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  trekAdresEnNaam,
  useMailGroepenWerkruimte,
  verzamelClientPlusIndexBerichten,
  type MailSleepPayload,
} from './mail-groepen-werkruimte-staat';
import './mail-opstel-groepen.css';

export type OntvangerSleepPayload = {
  bronId: string;
  rol: OntvangerRol;
  naam: string;
  email: string;
  groepId?: string;
};

const MIME_ONTVANGER = 'application/x-mijn-ruimte-ontvanger';
const SLEEP_EVENT = 'tsv:mail-ontvanger-sleep';

let actieveSleep: OntvangerSleepPayload | null = null;

export function zetActieveOntvangerSleep(payload: OntvangerSleepPayload | null): void {
  actieveSleep = payload;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SLEEP_EVENT, { detail: payload }));
  }
}

export function leesActieveOntvangerSleep(dt?: DataTransfer | null): OntvangerSleepPayload | null {
  if (dt) {
    try {
      const raw = dt.getData(MIME_ONTVANGER);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<OntvangerSleepPayload>;
        if (parsed && typeof parsed.email === 'string' && parsed.email.trim()) {
          return {
            bronId: String(parsed.bronId || ''),
            rol: parsed.rol === 'cc' || parsed.rol === 'bcc' ? parsed.rol : 'to',
            naam: String(parsed.naam || ''),
            email: String(parsed.email || '').trim().toLowerCase(),
            ...(parsed.groepId ? { groepId: String(parsed.groepId) } : {}),
          };
        }
      }
    } catch {
      // Ігноруємо пошкоджений MIME-вміст
    }
  }
  return actieveSleep;
}

export function schrijfOntvangerSleepGegevens(
  dt: DataTransfer | null,
  payload: OntvangerSleepPayload,
): void {
  zetActieveOntvangerSleep(payload);
  if (!dt) return;
  try {
    dt.effectAllowed = 'copyMove';
    dt.setData(MIME_ONTVANGER, JSON.stringify(payload));
    dt.setData('text/plain', formatteerOntvangerItem(payload));
  } catch {
    // Ігноруємо обмеження середовища
  }
}

export function heeftMailGroepOfBerichtSleep(dt?: DataTransfer | null): boolean {
  if (mailGroepenWerkruimteBeheer.momentopname().actieveSleep) return true;
  if (!dt?.types) return false;
  const types = Array.from(dt.types);
  return types.includes(MAIL_SLEEP_MIME) || types.includes('application/x-mijn-ruimte-mail-groep');
}

export function trekOntvangersUitMailSleep(
  payload: MailSleepPayload | null | undefined,
): Array<{ naam: string; email: string }> {
  if (!payload) return [];
  const snap = mailGroepenWerkruimteBeheer.momentopname().overzichtSnapshot;
  const eigenSet = new Set(
    (snap?.kanalen || []).map((k) => String(k.email || '').trim().toLowerCase()).filter(Boolean),
  );
  const alleBerichten = verzamelClientPlusIndexBerichten(snap);
  const berichtMap = new Map<string, MailOndubbeldBericht>();
  for (const b of alleBerichten) berichtMap.set(b.id, b);

  const doelBerichtIds = new Set<string>(payload.berichtIds || []);
  if (payload.soort === 'hele-groep' && payload.bronGroepId && snap?.groepen?.length) {
    const lid = berekenGroepLidmaatschap(alleBerichten, snap.groepen);
    const bezocht = new Set<string>();
    const verzamel = (gid: string) => {
      if (!gid || bezocht.has(gid)) return;
      bezocht.add(gid);
      for (const id of lid.perGroep.get(gid) || []) doelBerichtIds.add(id);
      for (const child of snap.groepen) {
        if (child.actief !== false && child.ouderGroepId === gid) verzamel(child.id);
      }
    };
    verzamel(payload.bronGroepId);
  }

  const externLijst: Array<{ naam: string; email: string }> = [];
  const externGezien = new Set<string>();
  const ruwLijst: Array<{ naam: string; email: string }> = [];
  const ruwGezien = new Set<string>();

  const voegKandidaat = (rawNaam: string, rawEmail: string) => {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email || !adressenGeldig(email)) return;
    const naam = String(rawNaam || '').trim();
    if (!ruwGezien.has(email)) {
      ruwGezien.add(email);
      ruwLijst.push({ naam, email });
    }
    if (!eigenSet.has(email) && !externGezien.has(email)) {
      externGezien.add(email);
      externLijst.push({ naam, email });
    }
  };

  for (const bid of doelBerichtIds) {
    const b = berichtMap.get(bid);
    if (b) {
      const sender = trekAdresEnNaam(b.van);
      const isEigenUitgaand = Boolean(b.uitgaand || (sender.email && eigenSet.has(sender.email)));
      if (!isEigenUitgaand && sender.email) {
        voegKandidaat(sender.naam, sender.email);
      }
      if (isEigenUitgaand || !sender.email || eigenSet.has(sender.email)) {
        for (const it of ontleedOntvangerTekst(b.aan || '')) {
          if (it.geldig) voegKandidaat(it.naam, it.email);
        }
        for (const it of ontleedOntvangerTekst(b.cc || '')) {
          if (it.geldig) voegKandidaat(it.naam, it.email);
        }
      }
      continue;
    }
    const meta = payload.berichtenMeta?.[bid];
    if (meta?.van) {
      const parsed = trekAdresEnNaam(meta.van);
      if (parsed.email) voegKandidaat(parsed.naam, parsed.email);
    }
  }

  for (const afz of payload.afzenders || []) {
    const parsed = trekAdresEnNaam(afz);
    if (parsed.email) voegKandidaat(parsed.naam, parsed.email);
    else {
      for (const it of ontleedOntvangerTekst(afz)) {
        if (it.geldig) voegKandidaat(it.naam, it.email);
      }
    }
  }

  return externLijst.length > 0 ? externLijst : ruwLijst;
}

export function heeftOntvangerSleep(dt?: DataTransfer | null): boolean {
  if (actieveSleep) return true;
  if (!dt?.types) return false;
  return Array.from(dt.types).includes(MIME_ONTVANGER);
}

export function useActieveOntvangerSleep(): OntvangerSleepPayload | null {
  const [staat, setStaat] = useState<OntvangerSleepPayload | null>(() => actieveSleep);
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<OntvangerSleepPayload | null>).detail ?? null;
      setStaat(detail);
    };
    window.addEventListener(SLEEP_EVENT, handler);
    return () => window.removeEventListener(SLEEP_EVENT, handler);
  }, []);
  return staat;
}

let rijTeller = 0;

export function MailOntvangerChip({
  taal,
  item,
  bronId,
  rol,
  groepId,
  compact = false,
  disabled = false,
  opBewerk,
  opVerwijder,
}: {
  taal: 'uk' | 'nl';
  item: OntvangerChipItem;
  bronId: string;
  rol: OntvangerRol;
  groepId?: string;
  compact?: boolean;
  disabled?: boolean;
  opBewerk?: (nieuwWaarde: string) => void;
  opVerwijder?: () => void;
}) {
  const t = (uk: string, nl: string) => (taal === 'uk' ? uk : nl);
  const [bewerkOpen, setBewerkOpen] = useState(false);
  const [bewerkTekst, setBewerkTekst] = useState('');
  const editInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (bewerkOpen) {
      window.setTimeout(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      }, 0);
    }
  }, [bewerkOpen]);

  const startBewerk = () => {
    if (disabled || !opBewerk) return;
    setBewerkTekst(formatteerOntvangerItem(item));
    setBewerkOpen(true);
  };

  const sluitMetOpslaan = () => {
    setBewerkOpen(false);
    if (!opBewerk) return;
    const schoon = bewerkTekst.trim();
    if (schoon !== formatteerOntvangerItem(item)) {
      opBewerk(schoon);
    }
  };

  if (bewerkOpen) {
    return (
      <span
        className={`mail-ontvanger-chip is-bewerk${compact ? ' is-compact' : ''}`}
        data-ontvanger-chip={item.email}
        data-ontvanger-rol={rol}
      >
        <AfzenderFoto adres={item.email} naam={item.naam || item.email} maat={compact ? 18 : 20} />
        <input
          ref={editInputRef}
          type="text"
          className="mail-ontvanger-chip-invoer"
          data-ontvanger-invoer={item.email}
          value={bewerkTekst}
          aria-label={t('Змінити адресу отримувача', 'Ontvangeradres wijzigen')}
          onChange={(e) => setBewerkTekst(e.target.value)}
          onBlur={sluitMetOpslaan}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              sluitMetOpslaan();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setBewerkOpen(false);
            }
          }}
        />
      </span>
    );
  }

  return (
    <span
      className={[
        'mail-ontvanger-chip',
        compact ? 'is-compact' : '',
        !item.geldig ? 'is-ongeldig' : '',
      ].filter(Boolean).join(' ')}
      data-ontvanger-chip={item.email}
      data-ontvanger-rol={rol}
      draggable={!disabled}
      title={
        disabled
          ? item.email
          : t(
              `${formatteerOntvangerItem(item)} — натисніть, щоб змінити, або перетягніть у «Кому» / «Копія» / «Прихована»`,
              `${formatteerOntvangerItem(item)} — klik om te bewerken of sleep naar Aan / Cc / Bcc`,
            )
      }
      onDragStart={(e) => {
        if (disabled) return;
        e.stopPropagation();
        schrijfOntvangerSleepGegevens(e.dataTransfer, {
          bronId,
          rol,
          naam: item.naam,
          email: item.email,
          ...(groepId ? { groepId } : {}),
        });
      }}
      onDragEnd={() => zetActieveOntvangerSleep(null)}
    >
      <span className="mail-ontvanger-chip-greep" aria-hidden="true">
        <GripVertical size={11} />
      </span>
      <AfzenderFoto adres={item.email} naam={item.naam || item.email} maat={compact ? 18 : 20} />
      <button
        type="button"
        className="mail-ontvanger-chip-tekst"
        data-ontvanger-bewerk={item.email}
        disabled={disabled || !opBewerk}
        onClick={(e) => {
          e.stopPropagation();
          startBewerk();
        }}
      >
        {item.naam && item.naam.toLowerCase() !== item.email.toLowerCase() ? (
          <>
            <strong>{item.naam}</strong>
            <small>{item.email}</small>
          </>
        ) : (
          <span>{item.email}</span>
        )}
      </button>
      {opVerwijder && !disabled && (
        <button
          type="button"
          className="mail-ontvanger-chip-wis"
          data-ontvanger-wis={item.email}
          aria-label={t(`Видалити отримувача ${item.email}`, `Ontvanger ${item.email} verwijderen`)}
          title={t('Прибрати зі списку', 'Verwijderen')}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            opVerwijder();
          }}
        >
          <X size={11} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

export function MailOntvangerChipsRij({
  taal,
  rol,
  value,
  onChange,
  onDropOntvanger,
  onDropMailSleep,
  onZoekTekstChange,
  inputId,
  inputRef,
  placeholder,
  autoFocus,
  disabled = false,
  compact = false,
  ariaInvalid,
  ariaDescribedBy,
  ariaLabel,
  onInputFocus,
  onInputBlurCapture,
  renderInput,
  rechtsActies,
}: {
  taal: 'uk' | 'nl';
  rol: OntvangerRol;
  value: string;
  onChange: (nextValue: string) => void;
  onDropOntvanger?: (payload: OntvangerSleepPayload, targetRol: OntvangerRol) => void;
  onDropMailSleep?: (payload: MailSleepPayload, targetRol: OntvangerRol) => boolean | void;
  onZoekTekstChange?: (zoekTekst: string) => void;
  inputId?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  compact?: boolean;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
  ariaLabel?: string;
  onInputFocus?: () => void;
  onInputBlurCapture?: () => void;
  renderInput?: (attrs: InputHTMLAttributes<HTMLInputElement> & { ref: (el: HTMLInputElement | null) => void }) => ReactNode;
  rechtsActies?: ReactNode;
}) {
  const [bronId] = useState(() => `orow-${++rijTeller}`);
  const rijElRef = useRef<HTMLDivElement | null>(null);
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const [committedItems, setCommittedItems] = useState<OntvangerChipItem[]>(() => {
    const raw = String(value || '').trim();
    if (!raw) return [];
    const parsed = ontleedOntvangerTekst(raw);
    return parsed.every((x) => x.geldig) || /[,;]\s*$/.test(raw) ? parsed : [];
  });
  const [invoerTekst, setInvoerTekst] = useState<string>(() => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const parsed = ontleedOntvangerTekst(raw);
    return parsed.every((x) => x.geldig) || /[,;]\s*$/.test(raw) ? '' : raw;
  });
  const [dropOver, setDropOver] = useState(false);
  const laatsteUitRef = useRef<string>(value);

  useEffect(() => {
    if (value === laatsteUitRef.current) return;
    laatsteUitRef.current = value;
    const raw = String(value || '');
    const trimmed = raw.trim();
    if (!trimmed) {
      setCommittedItems([]);
      setInvoerTekst('');
      return;
    }
    const parsed = ontleedOntvangerTekst(trimmed);
    if (/[,;]\s*$/.test(raw) || parsed.every((x) => x.geldig)) {
      setCommittedItems(parsed);
      setInvoerTekst('');
    } else if (parsed.length > 1 && parsed.slice(0, -1).every((x) => x.geldig)) {
      setCommittedItems(parsed.slice(0, -1));
      setInvoerTekst(parsed[parsed.length - 1].ruw);
    } else {
      setCommittedItems([]);
      setInvoerTekst(trimmed);
    }
  }, [value]);

  const stuurWijziging = (nextItems: OntvangerChipItem[], nextInvoer: string) => {
    setCommittedItems(nextItems);
    setInvoerTekst(nextInvoer);
    onZoekTekstChange?.(nextInvoer);
    const full = combineerOntvangerTekst(nextItems, nextInvoer);
    laatsteUitRef.current = full;
    onChange(full);
  };

  const voegMeerdereOntvangersToe = (lijst: ReadonlyArray<{ naam?: string; email: string }>) => {
    if (!lijst.length) return;
    let tekst = combineerOntvangerTekst(committedItems, invoerTekst);
    for (const item of lijst) {
      tekst = voegOntvangerToeAanTekst(tekst, item);
    }
    stuurWijziging(ontleedOntvangerTekst(tekst), '');
  };
  const voegMeerdereOntvangersToeRef = useRef(voegMeerdereOntvangersToe);
  voegMeerdereOntvangersToeRef.current = voegMeerdereOntvangersToe;
  const onDropMailSleepRef = useRef(onDropMailSleep);
  onDropMailSleepRef.current = onDropMailSleep;

  useEffect(() => {
    const el = rijElRef.current;
    if (!el) return;
    const opMailSleepDrop = (e: Event) => {
      const mPayload = (e as CustomEvent<{ payload?: MailSleepPayload }>).detail?.payload;
      if (!mPayload) return;
      e.stopPropagation();
      if (onDropMailSleepRef.current?.(mPayload, rol) === true) return;
      const gevonden = trekOntvangersUitMailSleep(mPayload);
      if (gevonden.length) voegMeerdereOntvangersToeRef.current(gevonden);
    };
    el.addEventListener('tsv:mail-drop-op-ontvanger-rij', opMailSleepDrop);
    return () => el.removeEventListener('tsv:mail-drop-op-ontvanger-rij', opMailSleepDrop);
  }, [rol]);

  const commitInvoer = (forceInvalid = false) => {
    const clean = invoerTekst.trim();
    if (!clean) return;
    const nieuwe = ontleedOntvangerTekst(clean);
    if (!nieuwe.length) {
      stuurWijziging(committedItems, '');
      return;
    }
    if (!forceInvalid && !nieuwe.every((x) => x.geldig)) return;
    const bekend = new Set(committedItems.map((x) => x.email.toLowerCase()));
    const merged = [...committedItems];
    for (const item of nieuwe) {
      const sleutel = item.email.toLowerCase();
      if (!bekend.has(sleutel)) {
        bekend.add(sleutel);
        merged.push({ ...item, id: `${sleutel}:${merged.length}` });
      }
    }
    stuurWijziging(merged, '');
  };

  const setInputRef = (el: HTMLInputElement | null) => {
    localInputRef.current = el;
    if (inputRef && 'current' in inputRef) {
      (inputRef as { current: HTMLInputElement | null }).current = el;
    }
  };

  const inputAttrs: InputHTMLAttributes<HTMLInputElement> & { ref: (el: HTMLInputElement | null) => void } = {
    ref: setInputRef,
    id: inputId,
    type: 'text',
    inputMode: 'email',
    autoComplete: 'email',
    className: 'mail-ontvanger-rij-invoer',
    value: invoerTekst,
    placeholder: committedItems.length === 0 ? placeholder : '',
    autoFocus,
    disabled,
    'aria-label': ariaLabel,
    'aria-invalid': ariaInvalid,
    'aria-describedby': ariaDescribedBy,
    onFocus: () => onInputFocus?.(),
    onBlurCapture: () => onInputBlurCapture?.(),
    onBlur: () => commitInvoer(false),
    onChange: (e) => {
      const v = e.target.value;
      if (/[,;]\s*$/.test(v)) {
        const parsed = ontleedOntvangerTekst(v);
        if (parsed.length && parsed.every((x) => x.geldig)) {
          const bekend = new Set(committedItems.map((x) => x.email.toLowerCase()));
          const merged = [...committedItems];
          for (const it of parsed) {
            if (!bekend.has(it.email.toLowerCase())) {
              bekend.add(it.email.toLowerCase());
              merged.push({ ...it, id: `${it.email}:${merged.length}` });
            }
          }
          stuurWijziging(merged, '');
          return;
        }
      }
      stuurWijziging(committedItems, v);
    },
    onKeyDown: (e) => {
      if ((e.key === 'Enter' || e.key === ',' || e.key === ';') && invoerTekst.trim()) {
        e.preventDefault();
        commitInvoer(true);
      } else if (e.key === 'Backspace' && !invoerTekst && committedItems.length > 0) {
        e.preventDefault();
        stuurWijziging(committedItems.slice(0, -1), '');
      }
    },
  };

  const handleDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    const isChip = heeftOntvangerSleep(e.dataTransfer);
    const isMail = heeftMailGroepOfBerichtSleep(e.dataTransfer);
    if (!isChip && !isMail) return;
    if (
      !isChip
      && isMail
      && rijElRef.current?.closest('[data-mail-drop-opstel="aan"]')
      && mailGroepenWerkruimteBeheer.momentopname().actieveSleep?.soort === 'hele-groep'
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = isChip ? 'move' : 'copy';
    if (!dropOver) setDropOver(true);
  };

  const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    const p = leesOntvangerSleepPayloadSafe(e.dataTransfer);
    const mPayload = !p ? leesMailSleepGegevens(e.dataTransfer) : null;
    setDropOver(false);
    if (!p && !mPayload) return;
    if (mPayload?.soort === 'hele-groep' && rijElRef.current?.closest('[data-mail-drop-opstel="aan"]')) return;
    e.preventDefault();
    e.stopPropagation();
    if (p) {
      zetActieveOntvangerSleep(null);
      if (p.bronId === bronId) return;
      if (onDropOntvanger) {
        onDropOntvanger(p, rol);
        return;
      }
      voegMeerdereOntvangersToe([{ naam: p.naam, email: p.email }]);
      return;
    }
    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
    if (mPayload) {
      if (onDropMailSleep?.(mPayload, rol) === true) return;
      const gevonden = trekOntvangersUitMailSleep(mPayload);
      if (gevonden.length) voegMeerdereOntvangersToe(gevonden);
    }
  };

  return (
    <div
      ref={rijElRef}
      className={[
        'mail-ontvanger-rij',
        compact ? 'is-compact' : '',
        dropOver ? 'is-drop-over' : '',
      ].filter(Boolean).join(' ')}
      data-ontvanger-drop-rol={rol}
      onClick={() => localInputRef.current?.focus()}
      onDragOver={handleDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node) && dropOver) setDropOver(false);
      }}
      onDrop={handleDrop}
    >
      <div className="mail-ontvanger-rij-chips">
        {committedItems.map((item, idx) => (
          <MailOntvangerChip
            key={`${item.id}:${idx}`}
            taal={taal}
            item={item}
            bronId={bronId}
            rol={rol}
            compact={compact}
            disabled={disabled}
            opBewerk={(nieuwRaw) => {
              if (!nieuwRaw.trim()) {
                stuurWijziging(committedItems.filter((_, i) => i !== idx), invoerTekst);
                return;
              }
              const parsed = ontleedOntvangerTekst(nieuwRaw);
              if (!parsed.length) {
                stuurWijziging(committedItems.filter((_, i) => i !== idx), invoerTekst);
                return;
              }
              const copy = [...committedItems];
              copy.splice(idx, 1, ...parsed);
              stuurWijziging(copy, invoerTekst);
            }}
            opVerwijder={() => {
              stuurWijziging(committedItems.filter((_, i) => i !== idx), invoerTekst);
            }}
          />
        ))}
        {renderInput ? renderInput(inputAttrs) : <input {...inputAttrs} />}
      </div>
      {rechtsActies ? (
        <div className="mail-ontvanger-rij-rechts" onClick={(e) => e.stopPropagation()}>
          {rechtsActies}
        </div>
      ) : null}
    </div>
  );
}

function leesOntvangerSleepPayloadSafe(dt?: DataTransfer | null): OntvangerSleepPayload | null {
  return leesActieveOntvangerSleep(dt);
}

export function MailOntvangerChipsBalk({
  taal,
  to,
  cc,
  bcc,
  onChange,
  compact = false,
  tonCcStandaard = false,
  disabled = false,
}: {
  taal: 'uk' | 'nl';
  to: string;
  cc: string;
  bcc: string;
  onChange: (next: { to: string; cc: string; bcc: string }) => void;
  compact?: boolean;
  tonCcStandaard?: boolean;
  disabled?: boolean;
}) {
  const t = (uk: string, nl: string) => (taal === 'uk' ? uk : nl);
  const actieveSleepNu = useActieveOntvangerSleep();
  const werkruimteSleep = useMailGroepenWerkruimte().actieveSleep;
  const [ccOpen, setCcOpen] = useState(() => Boolean(tonCcStandaard || cc.trim() || bcc.trim()));
  const toonExtra =
    ccOpen ||
    Boolean(cc.trim()) ||
    Boolean(bcc.trim()) ||
    Boolean(actieveSleepNu) ||
    Boolean(werkruimteSleep);

  const verplaatsTussenRollen = (p: OntvangerSleepPayload, doelRol: OntvangerRol) => {
    const waarden: Record<OntvangerRol, string> = { to, cc, bcc };
    if (p.rol !== doelRol) {
      waarden[p.rol] = verwijderOntvangerUitTekst(waarden[p.rol], p.email);
    }
    waarden[doelRol] = voegOntvangerToeAanTekst(waarden[doelRol], { naam: p.naam, email: p.email });
    onChange(waarden);
  };

  return (
    <div
      className={`mail-ontvanger-balk${compact ? ' is-compact' : ''}`}
      data-mail-ontvanger-balk="1"
    >
      <div className="mail-ontvanger-balk-rij">
        <span className="mail-ontvanger-balk-label">{t('Кому:', 'Aan:')}</span>
        <MailOntvangerChipsRij
          taal={taal}
          rol="to"
          value={to}
          compact={compact}
          disabled={disabled}
          placeholder={t('Додати отримувача…', 'Ontvanger toevoegen…')}
          ariaLabel={t('Кому', 'Aan')}
          onChange={(nextTo) => onChange({ to: nextTo, cc, bcc })}
          onDropOntvanger={verplaatsTussenRollen}
          rechtsActies={
            !toonExtra ? (
              <button
                type="button"
                className="mail-wv-mini-pil"
                data-ontvanger-cc-toggle="1"
                onClick={() => setCcOpen(true)}
              >
                {t('Копія / Прихована', 'Cc / Bcc')}
              </button>
            ) : null
          }
        />
      </div>
      {toonExtra && (
        <>
          <div className="mail-ontvanger-balk-rij">
            <span className="mail-ontvanger-balk-label">{t('Копія:', 'Cc:')}</span>
            <MailOntvangerChipsRij
              taal={taal}
              rol="cc"
              value={cc}
              compact={compact}
              disabled={disabled}
              placeholder={t('Копія (Cc)…', 'Kopie (Cc)…')}
              ariaLabel={t('Копія', 'Cc')}
              onChange={(nextCc) => onChange({ to, cc: nextCc, bcc })}
              onDropOntvanger={verplaatsTussenRollen}
            />
          </div>
          <div className="mail-ontvanger-balk-rij">
            <span className="mail-ontvanger-balk-label">{t('Прихована:', 'Bcc:')}</span>
            <MailOntvangerChipsRij
              taal={taal}
              rol="bcc"
              value={bcc}
              compact={compact}
              disabled={disabled}
              placeholder={t('Прихована копія (Bcc)…', 'Verborgen (Bcc)…')}
              ariaLabel={t('Прихована копія', 'Verborgen kopie')}
              onChange={(nextBcc) => onChange({ to, cc, bcc: nextBcc })}
              onDropOntvanger={verplaatsTussenRollen}
            />
          </div>
        </>
      )}
    </div>
  );
}
