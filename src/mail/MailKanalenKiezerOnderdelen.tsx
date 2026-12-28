// Спільні компоненти адаптивного вибору поштових каналів (MAILGROEP-002):
// - аватар профілю скриньки з кутовою піктограмою поштового сервісу
// - орбітальна емблема «Усі канали» (іконка шарів у колі акаунтів та їхніх сервісів)
// - автоматична перевірка вміщення в 1 рядок; якщо канали не вміщаються — широке спливаюче вікно вибору без горизонтальної прокрутки.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, Info, Layers, X } from 'lucide-react';
import type { MailKanaalPaspoort } from '../../shared/mail-aanbieder-grenzen';
import type { MailOndubbeldBericht } from '../../shared/mail-groepering';
import AfzenderFoto from '../afzenders/AfzenderFoto';
import { splitsAfzender } from '../mail-afzender-weergave';
import Merk from '../merk/Merk';
import { leesMailSleepGegevens, mailGroepenWerkruimteBeheer } from './mail-groepen-werkruimte-staat';

export type KanaalProfielMap = Readonly<Record<string, { naam?: string; foto?: string }>>;

export type KanaalProfielOpgelost = {
  naam: string;
  email: string;
  foto: string;
};

export function kanaalInitialen(naam?: string | null, email?: string | null): string {
  const schoon = String(naam || '')
    .replace(/<[^>]*>/g, '')
    .trim();
  if (schoon) {
    const delen = schoon
      .split(/[\s·@._-]+/)
      .map((d) => d.replace(/^[^\p{L}\p{N}]+/gu, ''))
      .filter((d) => d.length > 0 && /[\p{L}\p{N}]/u.test(d[0]));
    if (delen.length >= 2) return `${delen[0][0]}${delen[1][0]}`.toUpperCase();
    if (delen.length === 1) return delen[0].slice(0, 2).toUpperCase();
  }
  const em = String(email || '').trim();
  return (em ? em.slice(0, 2) : 'MR').toUpperCase();
}

export function ukSkrivnytsWoord(aantal: number): string {
  const m10 = aantal % 10;
  const m100 = aantal % 100;
  if (m10 === 1 && m100 !== 11) return 'скринька';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'скриньки';
  return 'скриньок';
}

export function nlPostbusWoord(aantal: number): string {
  return aantal === 1 ? 'postbus' : 'postbussen';
}

export function losKanaalProfielOp(
  kanaal: MailKanaalPaspoort,
  kanaalProfielen?: KanaalProfielMap,
  alleBerichten?: readonly MailOndubbeldBericht[],
): KanaalProfielOpgelost {
  const email = String(kanaal.email || '').trim();
  const emailLow = email.toLowerCase();
  const slRec = kanaalProfielen?.[kanaal.sleutel];
  const emRec = emailLow ? kanaalProfielen?.[emailLow] : undefined;

  let naam = '';
  const directNaam = String(kanaal.naam || '').trim();
  if (directNaam && directNaam.toLowerCase() !== emailLow) {
    naam = directNaam;
  } else {
    const slNaam = String(slRec?.naam || '').trim();
    if (slNaam && slNaam.toLowerCase() !== emailLow) {
      naam = slNaam;
    } else {
      const emNaam = String(emRec?.naam || '').trim();
      if (emNaam && emNaam.toLowerCase() !== emailLow) {
        const dienst = String(kanaal.dienstNaam || '').trim();
        naam =
          dienst && !emNaam.toLowerCase().includes(dienst.toLowerCase())
            ? `${emNaam} · ${dienst}`
            : emNaam;
      }
    }
  }

  if (!naam && alleBerichten?.length && emailLow) {
    for (const b of alleBerichten) {
      const parsed = splitsAfzender(b.van || '');
      if (parsed.adres.toLowerCase() === emailLow && parsed.naam && parsed.naam.toLowerCase() !== emailLow) {
        naam = parsed.naam.trim();
        break;
      }
    }
  }

  if (!naam) {
    naam = String(kanaal.dienstNaam || kanaal.aanbieder || email || 'Пошта').trim();
  }

  const foto = String(kanaal.foto || slRec?.foto || emRec?.foto || '').trim();
  return { naam, email, foto };
}

export function alleKanalenSamenvattingTekst(
  taal: 'uk' | 'nl',
  kanalen: readonly MailKanaalPaspoort[],
): string {
  const nl = taal === 'nl';
  const merkNamen: string[] = [];
  for (const k of kanalen) {
    const raw = String(k.dienstNaam || k.aanbieder || '').split('·')[0].trim();
    if (raw && !merkNamen.includes(raw)) merkNamen.push(raw);
    if (merkNamen.length >= 3) break;
  }
  const tel = kanalen.length;
  const eenheid = nl ? nlPostbusWoord(tel) : ukSkrivnytsWoord(tel);
  const rest = merkNamen.join(', ');
  return rest ? `${tel} ${eenheid} · ${rest}` : `${tel} ${eenheid}`;
}

export function KanaalProfielAvatar({
  kanaal,
  naam,
  foto,
  maat = 32,
}: {
  kanaal: MailKanaalPaspoort;
  naam: string;
  foto?: string;
  maat?: number;
}) {
  const merkMaat = Math.max(11, Math.min(15, Math.round(maat * 0.4)));
  return (
    <span
      className="mail-kanaal-profiel-avatar"
      style={{ width: maat, height: maat }}
      aria-hidden="true"
    >
      {foto ? (
        <img src={foto} alt="" className="mail-kanaal-profiel-img" decoding="async" referrerPolicy="no-referrer" />
      ) : (
        <AfzenderFoto adres={kanaal.email} naam={naam} maat={maat} />
      )}
      <span className="mail-kanaal-profiel-merk">
        <Merk merk={kanaal.merk} naam={kanaal.dienstNaam} maat={merkMaat} vorm="rond" />
      </span>
    </span>
  );
}

export function KanalenOrbitaEmbleem({
  kanalen,
  kanaalProfielen,
  alleBerichten,
  maat = 40,
}: {
  kanalen: readonly MailKanaalPaspoort[];
  kanaalProfielen?: KanaalProfielMap;
  alleBerichten?: readonly MailOndubbeldBericht[];
  maat?: number;
}) {
  const maxSatellieten = kanalen.length > 6 ? 5 : kanalen.length;
  const zichtbare = kanalen.slice(0, maxSatellieten);
  const restAantal = Math.max(0, kanalen.length - zichtbare.length);
  const totaalSlots = zichtbare.length + (restAantal > 0 ? 1 : 0);
  const straal = Math.max(9, Math.round(maat * 0.3));
  const kernMaat = Math.max(16, Math.round(maat * 0.44));
  const satMaat = Math.max(13, Math.round(maat * 0.38));
  const merkMaat = Math.max(8, Math.round(satMaat * 0.56));

  const hoeken = (() => {
    if (totaalSlots <= 0) return [];
    if (totaalSlots === 1) return [0];
    if (totaalSlots === 2) return [180, 0];
    if (totaalSlots === 3) return [-90, 30, 150];
    if (totaalSlots === 4) return [-45, 45, 135, -135];
    return Array.from({ length: totaalSlots }, (_, i) => -90 + (360 / totaalSlots) * i);
  })();

  return (
    <span
      className="mail-kanalen-orbita-embleem"
      data-mail-kanalen-orbita="1"
      style={{ width: maat, height: maat }}
      aria-hidden="true"
    >
      <span className="mail-kanalen-orbita-ring" />
      <span className="mail-kanalen-orbita-kern" style={{ width: kernMaat, height: kernMaat }}>
        <Layers size={Math.max(10, Math.round(kernMaat * 0.64))} aria-hidden="true" />
      </span>
      {zichtbare.map((k, idx) => {
        const rad = ((hoeken[idx] ?? 0) * Math.PI) / 180;
        const leftPct = 50 + (straal / maat) * 100 * Math.cos(rad);
        const topPct = 50 + (straal / maat) * 100 * Math.sin(rad);
        const prof = losKanaalProfielOp(k, kanaalProfielen, alleBerichten);
        const ontkoppeld = k.status !== 'verbonden';
        return (
          <span
            key={k.sleutel}
            data-mail-orbita-satelliet={k.sleutel}
            className={`mail-kanalen-orbita-satelliet${ontkoppeld ? ' is-ontkoppeld' : ''}`}
            style={{
              width: satMaat,
              height: satMaat,
              left: `${leftPct.toFixed(2)}%`,
              top: `${topPct.toFixed(2)}%`,
            }}
          >
            {prof.foto ? (
              <img src={prof.foto} alt="" className="mail-kanalen-orbita-satelliet-img" />
            ) : (
              <span>{kanaalInitialen(prof.naam, k.email)}</span>
            )}
            <span className="mail-kanalen-orbita-satelliet-merk">
              <Merk merk={k.merk} naam={k.dienstNaam} maat={merkMaat} vorm="rond" />
            </span>
          </span>
        );
      })}
      {restAantal > 0 && (() => {
        const rad = ((hoeken[hoeken.length - 1] ?? 90) * Math.PI) / 180;
        const leftPct = 50 + (straal / maat) * 100 * Math.cos(rad);
        const topPct = 50 + (straal / maat) * 100 * Math.sin(rad);
        return (
          <span
            className="mail-kanalen-orbita-satelliet is-meer"
            style={{
              width: satMaat,
              height: satMaat,
              left: `${leftPct.toFixed(2)}%`,
              top: `${topPct.toFixed(2)}%`,
            }}
          >
            +{restAantal}
          </span>
        );
      })()}
    </span>
  );
}

export function usePastKanalenInEenRij(
  houderRef: RefObject<HTMLElement | null>,
  meetHouderRef: RefObject<HTMLElement | null>,
  meetRijRef: RefObject<HTMLElement | null>,
  sleutel: string,
): boolean {
  const [past, setPast] = useState(false);

  useLayoutEffect(() => {
    const kontroleer = () => {
      const mh = meetHouderRef.current;
      const mr = meetRijRef.current;
      if (!mh || !mr) return;
      const beschikbaar = mh.clientWidth;
      const nodig = mr.scrollWidth;
      const ok = beschikbaar > 120 && nodig <= beschikbaar;
      setPast((cur) => (cur === ok ? cur : ok));
    };

    kontroleer();
    const raf = typeof window !== 'undefined' ? window.requestAnimationFrame(kontroleer) : 0;
    const target = houderRef.current;
    let ro: ResizeObserver | null = null;
    if (target && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(kontroleer);
      ro.observe(target);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', kontroleer);
    }
    return () => {
      if (raf && typeof window !== 'undefined') window.cancelAnimationFrame(raf);
      ro?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', kontroleer);
      }
    };
  }, [houderRef, meetHouderRef, meetRijRef, sleutel]);

  return past;
}

export function MailKanalenKiezerPortaal({
  taal,
  open,
  ankerRef,
  kanalen,
  kanaalProfielen,
  alleBerichten,
  actiefKanaalFilter,
  tellersPerKanaal,
  totaalAantal,
  toonVerzendTeller = false,
  opKiesKanaal,
  opOpenKanaalInfo,
  opHerverbindKanaal,
  opDropOpKanaal,
  opSluit,
}: {
  taal: 'uk' | 'nl';
  open: boolean;
  ankerRef: RefObject<HTMLElement | null>;
  kanalen: readonly MailKanaalPaspoort[];
  kanaalProfielen?: KanaalProfielMap;
  alleBerichten?: readonly MailOndubbeldBericht[];
  actiefKanaalFilter: string;
  tellersPerKanaal?: ReadonlyMap<string, number>;
  totaalAantal?: number;
  toonVerzendTeller?: boolean;
  opKiesKanaal: (sleutel: string) => void;
  opOpenKanaalInfo?: (kanaal: MailKanaalPaspoort, rect: DOMRect) => void;
  opHerverbindKanaal?: (kanaal: MailKanaalPaspoort) => void;
  opDropOpKanaal?: (sleutel: string) => void;
  opSluit: () => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const portaalRef = useRef<HTMLDivElement | null>(null);
  const [sleepOver, setSleepOver] = useState('');
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number }>({
    left: 14,
    top: 120,
    maxHeight: 460,
  });

  const plaats = () => {
    const anker = ankerRef.current;
    if (!anker || typeof window === 'undefined') return;
    const ar = anker.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const pad = 8;
    const actualW = portaalRef.current?.offsetWidth || 336;
    const estW = Math.min(384, Math.max(220, Math.min(actualW, vw - pad * 2)));
    const actualH = portaalRef.current?.offsetHeight || 236;
    const estH = Math.min(440, actualH);
    const spaceBelow = vh - (ar.bottom + 5) - pad;
    const spaceAbove = ar.top - 5 - pad;
    const flip = estH > spaceBelow && spaceAbove > spaceBelow;
    const maxHeight = Math.max(200, Math.min(440, flip ? spaceAbove : spaceBelow));
    const top = flip
      ? Math.max(pad, ar.top - 5 - Math.min(estH, maxHeight))
      : Math.min(vh - Math.min(estH, maxHeight) - pad, ar.bottom + 5);
    const left = Math.min(Math.max(pad, ar.left), Math.max(pad, vw - estW - pad));
    setPos({
      left: Math.round(left),
      top: Math.round(top),
      maxHeight: Math.round(maxHeight),
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    plaats();
    const raf = window.requestAnimationFrame(plaats);
    window.addEventListener('resize', plaats);
    window.addEventListener('scroll', plaats, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', plaats);
      window.removeEventListener('scroll', plaats, true);
    };
  }, [open, kanalen.length]);

  useEffect(() => {
    if (!open) return;
    const buiten = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (portaalRef.current?.contains(target) || ankerRef.current?.contains(target)) return;
      if (target.closest('[data-mail-kanaal-popover="1"]')) return;
      opSluit();
    };
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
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
  }, [open, opSluit]);

  if (!open || typeof document === 'undefined') return null;

  const alleActief = !actiefKanaalFilter || actiefKanaalFilter === 'all';
  const alleBadge = totaalAantal ?? kanalen.length;

  return createPortal(
    <div
      ref={portaalRef}
      role="dialog"
      aria-modal="false"
      aria-label={t('Вибір поштового каналу', 'E-mailkanaal kiezen')}
      data-mail-kanalen-kiezer-portaal="1"
      className="mail-kanalen-kiezer-portaal"
      style={{
        position: 'fixed',
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        maxWidth: 'calc(100vw - 16px)',
        maxHeight: `${pos.maxHeight}px`,
        zIndex: 266000,
      }}
    >
      <div className="mail-kanalen-kiezer-kop">
        <span className="mail-kanalen-kiezer-kop-titel">{t('Поштові канали', 'E-mailkanalen')}</span>
        <button
          type="button"
          className="mail-kanaal-info-sluit is-compact is-icoon"
          aria-label={t('Закрити вибір каналів', 'Kanaalkiezer sluiten')}
          onClick={opSluit}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <div className="mail-kanalen-kiezer-lijst" role="tablist" aria-label={t('Фільтр за каналами', 'Filter op kanaal')}>
        <div
          role="tab"
          tabIndex={0}
          aria-selected={alleActief}
          className={alleActief ? 'mail-kanaal-kiezer-kaart mail-kanaal-filter-pil active' : 'mail-kanaal-kiezer-kaart mail-kanaal-filter-pil'}
          onClick={() => {
            opKiesKanaal('all');
            opSluit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              opKiesKanaal('all');
              opSluit();
            }
          }}
        >
          <KanalenOrbitaEmbleem
            kanalen={kanalen}
            kanaalProfielen={kanaalProfielen}
            alleBerichten={alleBerichten}
            maat={32}
          />
          <span className="mail-kanaal-kiezer-tekst">
            <strong className="mail-kanaal-kiezer-naam">{t('Усі канали', 'Alle kanalen')}</strong>
            <small className="mail-kanaal-kiezer-adres">
              {alleKanalenSamenvattingTekst(taal, kanalen)}
            </small>
          </span>
          <span className="mail-kanaal-pil-rechts">
            <em className="mail-groep-teller">{alleBadge}</em>
            {alleActief && <Check size={13} className="mail-kanaal-kiezer-vink" aria-hidden="true" />}
          </span>
        </div>

        {kanalen.map((k) => {
          const ontkoppeld = k.status !== 'verbonden';
          const actief = actiefKanaalFilter === k.sleutel;
          const prof = losKanaalProfielOp(k, kanaalProfielen, alleBerichten);
          const aantal = tellerVoorKanaal(k, tellersPerKanaal, toonVerzendTeller);
          return (
            <div
              key={k.sleutel}
              data-mail-drop-kanaal={k.sleutel}
              className={[
                'mail-kanaal-kiezer-rij-wrap',
                'mail-kanaal-filter-wrap',
                ontkoppeld ? 'is-ontkoppeld' : '',
                actief ? 'is-actief' : '',
                sleepOver === k.sleutel ? 'is-sleep-doel' : '',
              ].filter(Boolean).join(' ')}
              onDragOver={opDropOpKanaal ? (e) => {
                e.preventDefault();
                if (sleepOver !== k.sleutel) setSleepOver(k.sleutel);
              } : undefined}
              onDragLeave={opDropOpKanaal ? (e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOver === k.sleutel) {
                  setSleepOver('');
                }
              } : undefined}
              onDrop={opDropOpKanaal ? (e) => {
                e.preventDefault();
                e.stopPropagation();
                setSleepOver('');
                mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                const payload = leesMailSleepGegevens(e.dataTransfer);
                if (payload) {
                  opDropOpKanaal(k.sleutel);
                  opSluit();
                }
              } : undefined}
            >
              <div
                role="tab"
                tabIndex={0}
                aria-selected={actief}
                className={[
                  'mail-kanaal-kiezer-kaart',
                  'mail-kanaal-filter-pil',
                  actief ? 'active' : '',
                  ontkoppeld ? 'is-ontkoppeld' : '',
                ].filter(Boolean).join(' ')}
                onClick={() => {
                  opKiesKanaal(k.sleutel);
                  opSluit();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    opKiesKanaal(k.sleutel);
                    opSluit();
                  }
                }}
              >
                <KanaalProfielAvatar kanaal={k} naam={prof.naam} foto={prof.foto} maat={32} />
                <span className="mail-kanaal-kiezer-tekst">
                  <strong className="mail-kanaal-kiezer-naam">{prof.naam}</strong>
                  <small className="mail-kanaal-kiezer-adres">
                    <span>{k.email}</span>
                    {ontkoppeld && (
                      <span className="mail-kanaal-status-inline">
                        {' · '}{t('потрібен вхід', 'herstel nodig')}
                      </span>
                    )}
                  </small>
                </span>
                <span className="mail-kanaal-pil-rechts">
                  {aantal !== null && <em className="mail-groep-teller">{aantal}</em>}
                  {ontkoppeld && opOpenKanaalInfo && (
                    <button
                      type="button"
                      className="mail-kanaal-info-knop is-in-pil is-icoon"
                      title={t('Чому канал відключено — подробиці та перепідключення', 'Waarom losgekoppeld — details en herstellen')}
                      aria-label={`${t('Статус каналу', 'Kanaalstatus')}: ${k.email}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        opOpenKanaalInfo(k, e.currentTarget.getBoundingClientRect());
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                      }}
                    >
                      <Info size={12} aria-hidden="true" />
                    </button>
                  )}
                  {ontkoppeld && opHerverbindKanaal && (
                    <button
                      type="button"
                      className="mail-kanaal-filter-herstel is-in-pil"
                      onClick={(e) => {
                        e.stopPropagation();
                        opHerverbindKanaal(k);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                      }}
                    >
                      {k.status === 'kluis_gesloten' ? t('Сховище', 'Kluis') : t('Підключити', 'Herstel')}
                    </button>
                  )}
                  {actief && <Check size={13} className="mail-kanaal-kiezer-vink" aria-hidden="true" />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}

function tellerVoorKanaal(
  k: MailKanaalPaspoort,
  tellersPerKanaal: ReadonlyMap<string, number> | undefined,
  toonVerzendTeller: boolean,
): number | null {
  if (tellersPerKanaal) return tellersPerKanaal.get(k.sleutel) || 0;
  if (toonVerzendTeller) return k.verzondenVandaagOntvangers > 0 ? k.verzondenVandaagOntvangers : null;
  return null;
}

export function MailKanalenInlineStrook({
  taal,
  kanalen,
  kanaalProfielen,
  alleBerichten,
  actiefKanaalFilter,
  tellersPerKanaal,
  totaalAantal,
  toonVerzendTeller = false,
  meetModus = false,
  opKiesKanaal,
  opOpenKanaalInfo,
  opHerverbindKanaal,
  opDropOpKanaal,
}: {
  taal: 'uk' | 'nl';
  kanalen: readonly MailKanaalPaspoort[];
  kanaalProfielen?: KanaalProfielMap;
  alleBerichten?: readonly MailOndubbeldBericht[];
  actiefKanaalFilter: string;
  tellersPerKanaal?: ReadonlyMap<string, number>;
  totaalAantal?: number;
  toonVerzendTeller?: boolean;
  meetModus?: boolean;
  opKiesKanaal?: (sleutel: string) => void;
  opOpenKanaalInfo?: (kanaal: MailKanaalPaspoort, rect: DOMRect) => void;
  opHerverbindKanaal?: (kanaal: MailKanaalPaspoort) => void;
  opDropOpKanaal?: (sleutel: string) => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [sleepOver, setSleepOver] = useState('');
  const alleActief = !actiefKanaalFilter || actiefKanaalFilter === 'all';
  const alleBadge = totaalAantal ?? kanalen.length;

  return (
    <div
      className={meetModus ? 'mail-kanalen-meet-rij' : 'mail-kanalen-filter-strook is-een-rij'}
      role={meetModus ? undefined : 'tablist'}
      aria-label={meetModus ? undefined : t('Фільтр за каналами', 'Filter op kanaal')}
    >
      <div
        role={meetModus ? undefined : 'tab'}
        tabIndex={meetModus ? -1 : 0}
        aria-selected={meetModus ? undefined : alleActief}
        className={`${meetModus ? 'mail-kanaal-meet-pil' : 'mail-kanaal-filter-pil'} is-tweeregel${alleActief ? ' active' : ''}`}
        onClick={meetModus || !opKiesKanaal ? undefined : () => opKiesKanaal('all')}
        onKeyDown={meetModus || !opKiesKanaal ? undefined : (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            opKiesKanaal('all');
          }
        }}
      >
        <KanalenOrbitaEmbleem
          kanalen={kanalen}
          kanaalProfielen={kanaalProfielen}
          alleBerichten={alleBerichten}
          maat={30}
        />
        <span className="mail-kanaal-filter-tekst">
          <strong className="mail-kanaal-filter-naam">{t('Усі канали', 'Alle kanalen')}</strong>
          <small className="mail-kanaal-filter-adres">
            {t(`${kanalen.length} ${nl ? nlPostbusWoord(kanalen.length) : ukSkrivnytsWoord(kanalen.length)}`, `${kanalen.length} kanalen`)}
          </small>
        </span>
        <span className="mail-kanaal-pil-rechts">
          <em>{alleBadge}</em>
        </span>
      </div>

      {kanalen.map((k) => {
        const ontkoppeld = k.status !== 'verbonden';
        const actief = actiefKanaalFilter === k.sleutel;
        const prof = losKanaalProfielOp(k, kanaalProfielen, alleBerichten);
        const aantal = tellerVoorKanaal(k, tellersPerKanaal, toonVerzendTeller);
        return (
          <div
            key={k.sleutel}
            data-mail-drop-kanaal={meetModus ? undefined : k.sleutel}
            className={[
              'mail-kanaal-filter-wrap',
              ontkoppeld ? 'is-ontkoppeld' : '',
              actief ? 'is-actief' : '',
              !meetModus && sleepOver === k.sleutel ? 'is-sleep-doel' : '',
            ].filter(Boolean).join(' ')}
            onDragOver={!meetModus && opDropOpKanaal ? (e) => {
              e.preventDefault();
              if (sleepOver !== k.sleutel) setSleepOver(k.sleutel);
            } : undefined}
            onDragLeave={!meetModus && opDropOpKanaal ? (e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOver === k.sleutel) {
                setSleepOver('');
              }
            } : undefined}
            onDrop={!meetModus && opDropOpKanaal ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              setSleepOver('');
              mailGroepenWerkruimteBeheer.zetActieveSleep(null);
              const payload = leesMailSleepGegevens(e.dataTransfer);
              if (payload) opDropOpKanaal(k.sleutel);
            } : undefined}
          >
            <div
              role={meetModus ? undefined : 'tab'}
              tabIndex={meetModus ? -1 : 0}
              aria-selected={meetModus ? undefined : actief}
              className={[
                meetModus ? 'mail-kanaal-meet-pil' : 'mail-kanaal-filter-pil',
                'is-tweeregel',
                actief ? 'active' : '',
                ontkoppeld ? 'is-ontkoppeld' : '',
              ].filter(Boolean).join(' ')}
              onClick={meetModus || !opKiesKanaal ? undefined : () => opKiesKanaal(k.sleutel)}
              onKeyDown={meetModus || !opKiesKanaal ? undefined : (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  opKiesKanaal(k.sleutel);
                }
              }}
            >
              <KanaalProfielAvatar kanaal={k} naam={prof.naam} foto={prof.foto} maat={30} />
              <span className="mail-kanaal-filter-tekst">
                <strong className="mail-kanaal-filter-naam">{prof.naam}</strong>
                <small className="mail-kanaal-filter-adres">
                  <span>{k.email}</span>
                  {ontkoppeld && (
                    <span className="mail-kanaal-status-inline">
                      {' · '}{t('потрібен вхід', 'herstel nodig')}
                    </span>
                  )}
                </small>
              </span>
              <span className="mail-kanaal-pil-rechts">
                {aantal !== null && <em>{aantal}</em>}
                {ontkoppeld && opOpenKanaalInfo && (
                  <button
                    type="button"
                    tabIndex={meetModus ? -1 : undefined}
                    className="mail-kanaal-info-knop is-in-pil is-icoon"
                    title={t('Чому канал відключено — подробиці та перепідключення', 'Waarom losgekoppeld — details en herstellen')}
                    aria-label={`${t('Статус каналу', 'Kanaalstatus')}: ${k.email}`}
                    onClick={meetModus ? undefined : (e) => {
                      e.stopPropagation();
                      opOpenKanaalInfo(k, e.currentTarget.getBoundingClientRect());
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                    }}
                  >
                    <Info size={12} aria-hidden="true" />
                  </button>
                )}
                {ontkoppeld && opHerverbindKanaal && (
                  <button
                    type="button"
                    tabIndex={meetModus ? -1 : undefined}
                    className="mail-kanaal-filter-herstel is-in-pil"
                    onClick={meetModus ? undefined : (e) => {
                      e.stopPropagation();
                      opHerverbindKanaal(k);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                    }}
                  >
                    {k.status === 'kluis_gesloten' ? t('Сховище', 'Kluis') : t('Підключити', 'Herstel')}
                  </button>
                )}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
