// Сучасне модальне вікно гнучких налаштувань усіх сповіщень (Wave 3B, стиль «Контрастні капсули 2026»).
// Керує видимістю в панелі, спливанням, тихими/звуковими типами, групуванням, детальними поштовими тригерами,
// підпорядкуванням системних банерів і розшифрування, а також позначками перегляду ✓✓ — із двосторонньою синхронізацією.

import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import './meldingen-ecosysteem.css';
import {
  Bell,
  BellOff,
  BellRing,
  Bot,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronsDownUp,
  Cloud,
  EyeOff,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MonitorSmartphone,
  Play,
  Plug,
  Rocket,
  Search,
  Server,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import {
  MAIL_MELDING_MODI,
  standaardGroeperingVoorkeuren,
  standaardMailMeldingVoorkeuren,
  type MailMeldingModus,
  type MailMeldingVoorkeuren,
  type MeldingEcosysteemGebeurtenis,
  type MeldingEcosysteemProfiel,
  type MeldingGroepTypeSleutel,
  type MeldingKanaal,
  type RuimteType,
} from '../../../shared/meldingen-ecosysteem';
import {
  MELDING_TYPE_IDS,
  typeInfo,
  voorkeurVoor,
  type MeldingType,
} from '../../../shared/melding-typen';
import { emitCanonicalNotice, type MeldingInstellingenTab } from '../../canoniek-meldingen';
import { zetZijbalk, useZijbalkVoorkeuren } from '../../zijbalk-voorkeuren';
import { zetAlgemeen, zetTypeSeconden, zetTypeVoorkeur } from '../MeldingVoorkeurenPaneel';
import type { Duur } from '../voorkeur-algemeen';
import { usePortaalUiterlijk } from '../weergave-keuze';
import MeldingGroeperingPaneel from './MeldingGroeperingPaneel';

export type MeldingInstellingenVensterProps = {
  lang: 'uk' | 'nl';
  open: boolean;
  initialTab?: MeldingInstellingenTab;
  ruimte: RuimteType;
  profiel: MeldingEcosysteemProfiel;
  stroom: ReadonlyArray<MeldingEcosysteemGebeurtenis>;
  techTypen?: boolean;
  onWerkProfielBij: (updater: (oud: MeldingEcosysteemProfiel) => MeldingEcosysteemProfiel, directOpslaan?: boolean) => void;
  onSluiten: () => void;
  volledigePaginaHref?: string;
};

type CategorieDef = {
  id: string;
  kanaal: MeldingKanaal;
  meldingTypen: readonly MeldingType[];
  voorbeeldType: MeldingType;
  groepSleutel?: MeldingGroepTypeSleutel;
  kritiek?: boolean;
  techOnly?: boolean;
  naamUk: string;
  naamNl: string;
  uitlegUk: string;
  uitlegNl: string;
  Icoon: typeof Bell;
};

const CATEGORIE_RIJEN: readonly CategorieDef[] = [
  {
    id: 'post',
    kanaal: 'mail',
    meldingTypen: ['post'],
    voorbeeldType: 'post',
    groepSleutel: 'mail',
    naamUk: 'Пошта й відповіді на листи',
    naamNl: 'E-mail en antwoorden',
    uitlegUk: 'Нові відповіді в гілці, вкладення та швидка дія «Відповісти»',
    uitlegNl: 'Antwoorden in gesprekken, bijlagen en snelle actie «Antwoorden»',
    Icoon: Mail,
  },
  {
    id: 'beveiliging',
    kanaal: 'beveiliging',
    meldingTypen: ['beveiliging', 'inzage'],
    voorbeeldType: 'beveiliging',
    groepSleutel: 'beveiliging',
    kritiek: true,
    naamUk: 'Безпека, розшифрування й тривоги',
    naamNl: 'Beveiliging, kluis en waarschuwingen',
    uitlegUk: 'Ключі доступу, сховище ключів і попередження безпеки (завжди в панелі)',
    uitlegNl: 'Passkeys, sleutelkluis en beveiliging (altijd zichtbaar in het paneel)',
    Icoon: ShieldCheck,
  },
  {
    id: 'aanmelding',
    kanaal: 'beveiliging',
    meldingTypen: ['toegang'],
    voorbeeldType: 'toegang',
    groepSleutel: 'aanmelding',
    naamUk: 'Вхід, сеанси й запити доступу',
    naamNl: 'Aanmeldingen en toegangsverzoeken',
    uitlegUk: 'Підтвердження нових пристроїв та запити гостей',
    uitlegNl: 'Nieuwe apparaten en toegangsverzoeken',
    Icoon: KeyRound,
  },
  {
    id: 'systeem',
    kanaal: 'systeem',
    meldingTypen: ['systeem'],
    voorbeeldType: 'systeem',
    groepSleutel: 'systeem',
    naamUk: 'З’єднання, оновлення сторінки та сайт',
    naamNl: 'Verbinding, pagina-updates en site',
    uitlegUk: 'Перерва зв’язку під час оновлення, підказка оновити вкладку',
    uitlegNl: 'Verbindingsonderbreking bij uitrol en melding voor nieuwe versie',
    Icoon: Globe,
  },
  {
    id: 'agenda',
    kanaal: 'app',
    meldingTypen: ['agenda'],
    voorbeeldType: 'agenda',
    naamUk: 'Календар і нагадування',
    naamNl: 'Agenda en afspraken',
    uitlegUk: 'Зустрічі, бронювання й нагадування про події',
    uitlegNl: 'Afspraken, boekingen en agendaherinneringen',
    Icoon: CalendarDays,
  },
  {
    id: 'cloud',
    kanaal: 'cloud',
    meldingTypen: ['cloud'],
    voorbeeldType: 'cloud',
    groepSleutel: 'cloud',
    naamUk: 'Хмара, Диск і фото',
    naamNl: 'Cloud, Drive en foto’s',
    uitlegUk: 'Завантаження, передачі файлів та медіа',
    uitlegNl: 'Uploads, bestandsoverdrachten en media',
    Icoon: Cloud,
  },
  {
    id: 'ai',
    kanaal: 'ai',
    meldingTypen: ['ai'],
    voorbeeldType: 'ai',
    groepSleutel: 'ai',
    naamUk: 'ШІ-агенти й помічники',
    naamNl: 'AI-agenten en assistenten',
    uitlegUk: 'Запити на дозвіл і результати виконання агентів',
    uitlegNl: 'Toestemmingsverzoeken en resultaten van AI-agenten',
    Icoon: Bot,
  },
  {
    id: 'mcp',
    kanaal: 'mcp',
    meldingTypen: ['ai'],
    voorbeeldType: 'ai',
    groepSleutel: 'mcp',
    naamUk: 'Підключення, MCP і GitHub',
    naamNl: 'Koppelingen, MCP en GitHub',
    uitlegUk: 'Зовнішні конектори, репозиторії та завдання',
    uitlegNl: 'Externe connectors, repositories en taken',
    Icoon: Plug,
  },
  {
    id: 'delen',
    kanaal: 'app',
    meldingTypen: ['delen'],
    voorbeeldType: 'delen',
    naamUk: 'Спільний доступ і простори',
    naamNl: 'Delen en ruimtes',
    uitlegUk: 'Запрошення, зміна ролей і посилання спільного доступу',
    uitlegNl: 'Uitnodigingen, rolwijzigingen en deellinks',
    Icoon: Share2,
  },
  {
    id: 'apparaten',
    kanaal: 'extensie',
    meldingTypen: ['apparaten'],
    voorbeeldType: 'apparaten',
    groepSleutel: 'extensie',
    naamUk: 'Пристрої й розширення оглядача',
    naamNl: 'Apparaten en browserextensie',
    uitlegUk: 'Оновлення розширення Chrome і стан локальних пристроїв',
    uitlegNl: 'Extensie-updates en status van lokale apparaten',
    Icoon: MonitorSmartphone,
  },
  {
    id: 'tech-uitrol',
    kanaal: 'systeem',
    meldingTypen: ['tech.uitrol', 'tech.uitrol-mislukt'],
    voorbeeldType: 'tech.uitrol',
    groepSleutel: 'uitrol',
    techOnly: true,
    naamUk: 'Розгортання й випуски сайту',
    naamNl: 'Uitrol en releases',
    uitlegUk: 'Схвалення passkey, перебіг збірки, відкати й коментарі',
    uitlegNl: 'Passkey-goedkeuring, buildvoortgang, rollbacks en reacties',
    Icoon: Rocket,
  },
  {
    id: 'tech-server',
    kanaal: 'pc_agent',
    meldingTypen: ['tech.server', 'tech.diagnose', 'tech.bescherming'],
    voorbeeldType: 'tech.server',
    groepSleutel: 'pc_agent',
    techOnly: true,
    naamUk: 'Сервер, служби та діагностика',
    naamNl: 'Server, diensten en diagnose',
    uitlegUk: 'Моніторинг служб, журнал захисту та ПК-агенти',
    uitlegNl: 'Dienstmonitoring, beveiligingslog en pc-agenten',
    Icoon: Server,
  },
];

const DUUR_KEUZES: ReadonlyArray<{ sec: number; duur: Duur; uk: string; nl: string }> = [
  { sec: 2, duur: '0', uk: '2 с (типово)', nl: '2 s (standaard)' },
  { sec: 5, duur: '5', uk: '5 с', nl: '5 s' },
  { sec: 10, duur: '10', uk: '10 с', nl: '10 s' },
  { sec: 30, duur: '30', uk: '30 с', nl: '30 s' },
  { sec: 0, duur: 'vast', uk: 'Доки не закрию', nl: 'Tot ik sluit' },
];

const MAIL_MODUS_OPTIES: ReadonlyArray<{ id: MailMeldingModus; uk: string; nl: string; uitlegUk: string; uitlegNl: string }> = [
  {
    id: 'antwoorden_en_belangrijk',
    uk: 'Відповіді мені та важливі листи',
    nl: 'Antwoorden en belangrijke e-mails',
    uitlegUk: 'Сповіщати про відповіді в гілці, вкладення та важливі особисті листи (без спаму розсилок)',
    uitlegNl: 'Melden bij antwoorden in gesprekken, bijlagen en belangrijke berichten (zonder nieuwsbriefruis)',
  },
  {
    id: 'alleen_antwoorden',
    uk: 'Лише відповіді мені в гілці',
    nl: 'Alleen antwoorden aan mij',
    uitlegUk: 'Надсилати сповіщення лише тоді, коли хтось відповів на ваше повідомлення або у спільній гілці',
    uitlegNl: 'Alleen melden wanneer iemand reageert op uw bericht of binnen een bestaand gesprek',
  },
  {
    id: 'alle',
    uk: 'Усі нові вхідні листи',
    nl: 'Alle nieuwe inkomende berichten',
    uitlegUk: 'Детальна картка для кожного нового листа у «Вхідних» із дією швидкої відповіді',
    uitlegNl: 'Gedetailleerde meldingskaart voor elk nieuw bericht in Postvak IN met snelle antwoordactie',
  },
  {
    id: 'alleen_teller',
    uk: 'Лише тихий лічильник непрочитаних',
    nl: 'Alleen stille ongelezenteller',
    uitlegUk: 'Без спливних вікон на кожен лист — лише зведений лічильник непрочитаних у панелі та меню',
    uitlegNl: 'Geen pop-up per bericht — alleen de verzamelde ongelezenteller in paneel en menu',
  },
  {
    id: 'uit',
    uk: 'Вимкнути поштові сповіщення',
    nl: 'E-mailmeldingen uitschakelen',
    uitlegUk: 'Приховати і картку лічильника, і спливні сповіщення про нові листи',
    uitlegNl: 'Zowel de tellertabel als losse meldingen voor nieuwe e-mails verbergen',
  },
];

// Джерело живої палітри й теми синхронізується через usePortaalUiterlijk(open).

export default function MeldingInstellingenVenster({
  lang,
  open,
  initialTab = 'filter',
  ruimte,
  profiel,
  stroom,
  techTypen = false,
  onWerkProfielBij,
  onSluiten,
  volledigePaginaHref = 'https://id.tarasevych.com/melding',
}: MeldingInstellingenVensterProps) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const titelId = useId();
  const [actieveTab, setActieveTab] = useState<MeldingInstellingenTab>(initialTab);
  const [zoek, setZoek] = useState('');
  const [openRijDetailId, setOpenRijDetailId] = useState<string | null>(null);
  const zijbalkSoorten = useZijbalkVoorkeuren().meldingen.soorten;

  useEffect(() => {
    if (open) setActieveTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const opToets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onSluiten();
      }
    };
    window.addEventListener('keydown', opToets, true);
    return () => window.removeEventListener('keydown', opToets, true);
  }, [open, onSluiten]);

  const mailVoorkeuren: MailMeldingVoorkeuren = profiel.mailMeldingen ?? standaardMailMeldingVoorkeuren();
  const groepering = profiel.groepering ?? standaardGroeperingVoorkeuren();

  const zichtbareRijen = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    return CATEGORIE_RIJEN.filter((rij) => {
      if (rij.techOnly && !techTypen) return false;
      if (!q) return true;
      const hay = `${rij.naamUk} ${rij.naamNl} ${rij.uitlegUk} ${rij.uitlegNl} ${rij.kanaal}`.toLowerCase();
      return hay.includes(q);
    });
  }, [zoek, techTypen]);

  const uiterlijk = usePortaalUiterlijk(open);

  if (!open) return null;

  const alleZijbalkTypen = techTypen
    ? MELDING_TYPE_IDS
    : MELDING_TYPE_IDS.filter((id) => typeInfo(id).ruimte === 'prive');

  const actieveDuurKeuze: Duur =
    zijbalkSoorten[alleZijbalkTypen[0]]?.vast && zijbalkSoorten[alleZijbalkTypen[0]]?.vastGekozen
      ? 'vast'
      : profiel.toastSeconden >= 25
        ? '30'
        : profiel.toastSeconden >= 8
          ? '10'
          : profiel.toastSeconden >= 4
            ? '5'
            : '0';

  const wisselKanaalVeld = (rij: CategorieDef, veld: 'actief' | 'popUp' | 'geluid', waarde: boolean) => {
    if (veld === 'actief' && rij.kritiek && !waarde) return;
    onWerkProfielBij((oud) => {
      const huidige = oud.kanalen[rij.kanaal];
      return {
        ...oud,
        kanalen: {
          ...oud.kanalen,
          [rij.kanaal]: {
            ...huidige,
            [veld]: waarde,
          },
        },
      };
    }, true);
    const zijbalkVeld = veld === 'actief' ? 'tonen' : veld === 'popUp' ? 'opduiken' : 'geluid';
    for (const mt of rij.meldingTypen) {
      zetTypeVoorkeur(mt, zijbalkVeld, waarde);
    }
  };

  const zetKanaalModus = (rij: CategorieDef, modus: 'popup' | 'stil' | 'verberg') => {
    if (rij.kritiek && modus === 'verberg') return;
    const actief = modus !== 'verberg';
    const popUp = modus === 'popup';
    onWerkProfielBij((oud) => {
      const huidige = oud.kanalen[rij.kanaal];
      return {
        ...oud,
        kanalen: {
          ...oud.kanalen,
          [rij.kanaal]: {
            ...huidige,
            actief,
            popUp,
          },
        },
      };
    }, true);
    for (const mt of rij.meldingTypen) {
      zetTypeVoorkeur(mt, 'tonen', actief);
      zetTypeVoorkeur(mt, 'opduiken', popUp);
    }
  };

  const wisselGroeperenVoorRij = (rij: CategorieDef, waarde: boolean) => {
    if (!rij.groepSleutel) return;
    const gs = rij.groepSleutel;
    onWerkProfielBij((oud) => {
      const grp = oud.groepering ?? standaardGroeperingVoorkeuren();
      const huidigeRegel = grp.perTypeRegels[gs];
      return {
        ...oud,
        groepering: {
          ...grp,
          perTypeRegels: {
            ...grp.perTypeRegels,
            [gs]: {
              groeperen: waarde,
              dimensies: huidigeRegel?.dimensies?.length ? huidigeRegel.dimensies : [...grp.dimensies],
              tijdVenster: huidigeRegel?.tijdVenster ?? grp.tijdVenster,
              ...(huidigeRegel?.customBundelId ? { customBundelId: huidigeRegel.customBundelId } : {}),
            },
          },
        },
      };
    }, true);
  };

  const zetPopupDuur = (opt: (typeof DUUR_KEUZES)[number]) => {
    onWerkProfielBij((oud) => ({ ...oud, toastSeconden: opt.sec > 0 ? opt.sec : 30 }), true);
    zetAlgemeen(alleZijbalkTypen, { duur: opt.duur });
    if (opt.duur === 'vast') {
      for (const id of alleZijbalkTypen) zetTypeVoorkeur(id, 'vast', true);
    } else {
      for (const id of alleZijbalkTypen) {
        zetTypeVoorkeur(id, 'vast', false);
        zetTypeSeconden(id, opt.sec);
      }
    }
  };

  const werkMailBij = (patch: Partial<MailMeldingVoorkeuren>) => {
    onWerkProfielBij((oud) => {
      const cur = oud.mailMeldingen ?? standaardMailMeldingVoorkeuren();
      const volgende = { ...cur, ...patch };
      return {
        ...oud,
        mailMeldingen: volgende,
        kanalen: {
          ...oud.kanalen,
          mail: {
            ...oud.kanalen.mail,
            actief: volgende.modus !== 'uit',
            popUp: volgende.modus !== 'uit' && volgende.modus !== 'alleen_teller',
          },
        },
      };
    }, true);
    if (patch.modus !== undefined) {
      zetZijbalk((cur) => ({
        ...cur,
        meldingen: {
          ...cur.meldingen,
          soorten: {
            ...cur.meldingen.soorten,
            post: {
              ...voorkeurVoor(cur.meldingen.soorten, 'post'),
              tonen: patch.modus !== 'uit',
              opduiken: patch.modus !== 'uit' && patch.modus !== 'alleen_teller',
            },
          },
        },
      }));
    }
  };

  const toonVoorbeeldVoor = (rij: CategorieDef) => {
    const naam = lang === 'nl' ? rij.naamNl : rij.naamUk;
    emitCanonicalNotice({
      text: t(`Приклад: «${naam}»`, `Voorbeeld: «${naam}»`),
      explain: t(
        'Перевірка поточного фільтра спливання та звуку для цієї категорії.',
        'Controle van de huidige pop-up- en geluidsinstelling voor deze categorie.',
      ),
      kind: 'info',
      type: rij.voorbeeldType,
      transient: true,
      voorbeeld: true,
      source: 'voorbeeld',
    });
  };

  const uiterlijkKlassen = uiterlijk.omlijstKlassen.join(' ');
  const uiterlijkStijl = uiterlijk.inlineTokens as CSSProperties;

  const dialoog = (
    <div
      className='mel-bijlage-portaal mel-instellingen-venster-laag'
      data-qa-id='mel-instellingen-venster-laag'
      onClick={(e) => {
        if (e.target === e.currentTarget) onSluiten();
      }}
    >
      <section
        className={`mel-instellingen-venster${uiterlijkKlassen ? ` ${uiterlijkKlassen}` : ''}`}
        data-qa-id='mel-instellingen-venster'
        data-accent={uiterlijk.dataAccent || undefined}
        style={uiterlijkStijl}
        role='dialog'
        aria-modal='true'
        aria-labelledby={titelId}
        onClick={(e) => e.stopPropagation()}
      >
        <header className='mel-instellingen-kop'>
          <div className='mel-instellingen-kop-tekst'>
            <span className='mel-instellingen-kop-icoon' aria-hidden='true'>
              <SlidersHorizontal size={17} />
            </span>
            <div>
              <h2 id={titelId}>{t('Гнучкі налаштування сповіщень', 'Flexibele meldingsinstellingen')}</h2>
              <small>
                {ruimte === 'technisch'
                  ? t('Технічний простір · миттєве збереження в профілі й меню', 'Technische ruimte · direct bewaard in profiel en menu')
                  : t('Особистий простір · фільтр панелі, спливання, тихі типи й пошта', 'Privéruimte · paneelfilter, pop-ups, stille soorten en e-mail')}
              </small>
            </div>
          </div>
          <button
            type='button'
            className='mel-instellingen-sluit'
            data-qa-id='mel-instellingen-sluit-boven'
            onClick={onSluiten}
            aria-label={t('Закрити налаштування', 'Instellingen sluiten')}
          >
            <X size={16} aria-hidden='true' />
          </button>
        </header>

        <nav className='mel-instellingen-tabs' role='tablist' aria-label={t('Розділи налаштувань', 'Instellingentabs')}>
          {(
            [
              ['filter', SlidersHorizontal, t('Фільтр і спливання', 'Filter en pop-ups')],
              ['mail', Mail, t('Вхідні листи', 'Inkomende e-mail')],
              ['groepering', Layers, t('Групування', 'Groepering')],
              ['systeem', ShieldCheck, t('Системні вікна й ✓✓', 'Systeem en ✓✓')],
            ] as const
          ).map(([id, Icoon, label]) => (
            <button
              key={id}
              type='button'
              role='tab'
              aria-selected={actieveTab === id}
              data-qa-id={`mel-instellingen-tab-${id}`}
              className={`mel-instellingen-tab${actieveTab === id ? ' is-actief' : ''}`}
              onClick={() => setActieveTab(id)}
            >
              <Icoon size={14} aria-hidden='true' />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className='mel-instellingen-inhoud'>
          {actieveTab === 'filter' && (
            <div className='mel-instellingen-sectie' data-qa-id='mel-instellingen-inhoud-filter'>
              <div className='mel-instellingen-filter-boven'>
                <label className='mel-instellingen-zoek' htmlFor='mel-instellingen-zoek-input'>
                  <Search size={14} aria-hidden='true' />
                  <input
                    id='mel-instellingen-zoek-input'
                    data-qa-id='mel-instellingen-zoek'
                    type='search'
                    value={zoek}
                    onChange={(e) => setZoek(e.target.value)}
                    placeholder={t('Знайти категорію або сервіс…', 'Categorie of dienst zoeken…')}
                  />
                </label>

                <div className='mel-instellingen-duur-blok'>
                  <span>{t('Час спливання:', 'Pop-upduur:')}</span>
                  <div className='mel-instellingen-duur-pils' role='group' aria-label={t('Тривалість спливання', 'Duur van pop-ups')}>
                    {DUUR_KEUZES.map((opt) => (
                      <button
                        key={opt.duur}
                        type='button'
                        data-qa-id={`mel-instellingen-duur-${opt.duur}`}
                        aria-pressed={actieveDuurKeuze === opt.duur}
                        className={`mel-kapsel-miniknop${actieveDuurKeuze === opt.duur ? ' is-actief' : ''}`}
                        onClick={() => zetPopupDuur(opt)}
                      >
                        {lang === 'nl' ? opt.nl : opt.uk}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className='mel-instellingen-rijen' role='list'>
                {zichtbareRijen.map((rij) => {
                  const Icoon = rij.Icoon;
                  const vk = profiel.kanalen[rij.kanaal];
                  const z = voorkeurVoor(zijbalkSoorten, rij.meldingTypen[0]);
                  const inPaneel = rij.kritiek ? true : vk?.actief !== false && z.tonen;
                  const popUpAan = inPaneel && vk?.popUp !== false && z.opduiken;
                  const geluidAan = inPaneel && (vk?.geluid ?? true) && z.geluid;
                  const modus: 'popup' | 'stil' | 'verberg' = !inPaneel ? 'verberg' : popUpAan ? 'popup' : 'stil';
                  const groepAan = rij.groepSleutel
                    ? groepering.modus !== 'uit' && groepering.perTypeRegels[rij.groepSleutel]?.groeperen !== false
                    : false;
                  const isDetailOpen = openRijDetailId === rij.id;

                  return (
                    <div
                      key={rij.id}
                      role='listitem'
                      className={`mel-instellingen-rij${inPaneel ? '' : ' is-uit'}${isDetailOpen ? ' is-open' : ''}`}
                      data-qa-id={`mel-instellingen-rij-${rij.id}`}
                    >
                      <div className='mel-instellingen-rij-kop'>
                        <div className='mel-instellingen-rij-info'>
                          <span className='mel-instellingen-rij-icoon' aria-hidden='true'>
                            <Icoon size={15} />
                          </span>
                          <div>
                            <strong>
                              {lang === 'nl' ? rij.naamNl : rij.naamUk}
                              {rij.kritiek && (
                                <span className='mel-instellingen-slot-pil'>
                                  <Lock size={10} aria-hidden='true' />
                                  {t('завжди', 'altijd')}
                                </span>
                              )}
                            </strong>
                            <small>{lang === 'nl' ? rij.uitlegNl : rij.uitlegUk}</small>
                          </div>
                        </div>

                        <div className='mel-instellingen-rij-bediening'>
                          <div
                            className='mel-instellingen-rij-modus'
                            role='radiogroup'
                            aria-label={t(`Режим для «${rij.naamUk}»`, `Modus voor «${rij.naamNl}»`)}
                          >
                            <button
                              type='button'
                              role='radio'
                              aria-checked={modus === 'popup'}
                              data-qa-id={`mel-instellingen-${rij.id}-modus-popup`}
                              className={`mel-instellingen-modus-knop${modus === 'popup' ? ' is-actief' : ''}`}
                              onClick={() => zetKanaalModus(rij, 'popup')}
                              title={t('Показувати у панелі й спливати поверх екрана', 'In paneel en als pop-up tonen')}
                            >
                              <BellRing size={13} aria-hidden='true' />
                              <span>{t('Спливати', 'Pop-up')}</span>
                            </button>
                            <button
                              type='button'
                              role='radio'
                              aria-checked={modus === 'stil'}
                              data-qa-id={`mel-instellingen-${rij.id}-modus-stil`}
                              className={`mel-instellingen-modus-knop${modus === 'stil' ? ' is-actief' : ''}`}
                              onClick={() => zetKanaalModus(rij, 'stil')}
                              title={t('Лише в панелі без спливних вікон', 'Alleen in paneel zonder pop-ups')}
                            >
                              <Bell size={13} aria-hidden='true' />
                              <span>{t('Тихо', 'Stil')}</span>
                            </button>
                            <button
                              type='button'
                              role='radio'
                              aria-checked={modus === 'verberg'}
                              disabled={rij.kritiek}
                              data-qa-id={`mel-instellingen-${rij.id}-modus-verberg`}
                              className={`mel-instellingen-modus-knop${modus === 'verberg' ? ' is-actief' : ''}`}
                              onClick={() => zetKanaalModus(rij, 'verberg')}
                              title={
                                rij.kritiek
                                  ? t('Сповіщення безпеки завжди залишаються в панелі', 'Beveiligingsmeldingen blijven altijd in het paneel')
                                  : t('Ховати в автоархів без показу в активному списку', 'Stil verbergen in archief')
                              }
                            >
                              <EyeOff size={13} aria-hidden='true' />
                              <span>{t('Сховати', 'Verbergen')}</span>
                            </button>
                          </div>

                          <button
                            type='button'
                            className={`mel-instellingen-rij-meer${isDetailOpen ? ' is-open' : ''}`}
                            aria-expanded={isDetailOpen}
                            data-qa-id={`mel-instellingen-${rij.id}-meer`}
                            title={t('Точніші параметри: звук, групування й перевірка', 'Fijnere opties: geluid, bundeling en test')}
                            aria-label={t(`Точніші параметри: ${rij.naamUk}`, `Fijnere opties: ${rij.naamNl}`)}
                            onClick={() => setOpenRijDetailId((cur) => (cur === rij.id ? null : rij.id))}
                          >
                            <SlidersHorizontal size={14} aria-hidden='true' />
                          </button>
                        </div>
                      </div>

                      {isDetailOpen && (
                        <div className='mel-instellingen-rij-details' data-qa-id={`mel-instellingen-${rij.id}-details`}>
                          <label className='mel-instellingen-detail-item'>
                            <span className='mel-instellingen-detail-label'>
                              <Volume2 size={14} aria-hidden='true' />
                              <span>{t('Звуковий сигнал', 'Geluidssignaal')}</span>
                            </span>
                            <button
                              type='button'
                              role='switch'
                              aria-checked={geluidAan}
                              disabled={!inPaneel}
                              data-qa-id={`mel-instellingen-${rij.id}-geluid`}
                              className={`mel-schakelaar-2026${geluidAan ? ' is-aan' : ''}`}
                              onClick={() => wisselKanaalVeld(rij, 'geluid', !geluidAan)}
                            >
                              <span className='mel-schakelaar-duim' aria-hidden='true' />
                              <span className='mr-sr'>{geluidAan ? t('Звук', 'Geluid') : t('Тихо', 'Stil')}</span>
                            </button>
                          </label>

                          {rij.groepSleutel && (
                            <label className='mel-instellingen-detail-item'>
                              <span className='mel-instellingen-detail-label'>
                                <Layers size={14} aria-hidden='true' />
                                <span>{t('Групувати однотипні', 'Gelijkaardige bundelen')}</span>
                              </span>
                              <button
                                type='button'
                                role='switch'
                                aria-checked={groepAan}
                                disabled={!inPaneel || groepering.modus === 'uit'}
                                data-qa-id={`mel-instellingen-${rij.id}-groep`}
                                className={`mel-schakelaar-2026${groepAan ? ' is-aan' : ''}`}
                                onClick={() => wisselGroeperenVoorRij(rij, !groepAan)}
                              >
                                <span className='mel-schakelaar-duim' aria-hidden='true' />
                                <span className='mr-sr'>{t('Групувати', 'Bundelen')}</span>
                              </button>
                            </label>
                          )}

                          <button
                            type='button'
                            className='mel-instellingen-test-knop'
                            disabled={!inPaneel}
                            data-qa-id={`mel-instellingen-${rij.id}-voorbeeld`}
                            onClick={() => toonVoorbeeldVoor(rij)}
                          >
                            <Play size={12} aria-hidden='true' />
                            <span>{t('Перевірити приклад', 'Voorbeeld testen')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {actieveTab === 'mail' && (
            <div className='mel-instellingen-sectie' data-qa-id='mel-instellingen-inhoud-mail'>
              <div className='mel-instellingen-mail-modi' role='radiogroup' aria-label={t('Режим сповіщень вхідної пошти', 'Modus voor inkomende e-mailmeldingen')}>
                {MAIL_MODUS_OPTIES.map((opt) => {
                  const gekozen = mailVoorkeuren.modus === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type='button'
                      role='radio'
                      aria-checked={gekozen}
                      data-qa-id={`mel-instellingen-mail-modus-${opt.id}`}
                      className={`mel-instellingen-modus-kaart${gekozen ? ' is-actief' : ''}`}
                      onClick={() => werkMailBij({ modus: opt.id })}
                    >
                      <div className='mel-instellingen-modus-kop'>
                        <strong>{lang === 'nl' ? opt.nl : opt.uk}</strong>
                        {gekozen && <Check size={15} aria-hidden='true' />}
                      </div>
                      <small>{lang === 'nl' ? opt.uitlegNl : opt.uitlegUk}</small>
                    </button>
                  );
                })}
              </div>

              <div className='mel-instellingen-schakel-lijst'>
                <label className={`mel-instellingen-schakel${mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller' ? ' is-uit' : ''}`}>
                  <span>
                    <strong>{t('Детальні сповіщення, коли хтось відповів у гілці', 'Gedetailleerde melding bij antwoord in een gesprek')}</strong>
                    <small>{t('Показує тему, автора відповіді й уривок тексту прямо в панелі сповіщень.', 'Toont onderwerp, afzender en tekstfragment direct in het paneel.')}</small>
                  </span>
                  <input
                    type='checkbox'
                    className='mr-sr'
                    data-qa-id='mel-instellingen-mail-antwoorden'
                    checked={mailVoorkeuren.antwoordenOpMij}
                    disabled={mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller'}
                    onChange={(e) => werkMailBij({ antwoordenOpMij: e.target.checked })}
                  />
                  <span className={`mel-schakelaar-2026${mailVoorkeuren.antwoordenOpMij ? ' is-aan' : ''}`} aria-hidden='true'>
                    <span className='mel-schakelaar-duim' />
                  </span>
                </label>

                <label className={`mel-instellingen-schakel${mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller' ? ' is-uit' : ''}`}>
                  <span>
                    <strong>{t('Спливати на екрані при новій відповіді мені', 'Pop-up op het scherm tonen bij nieuw antwoord')}</strong>
                    <small>{t('Якщо вимкнено — лист потрапляє тихо в панель без відволікання на екрані.', 'Uitgeschakeld betekent stil in het paneel zonder pop-up.')}</small>
                  </span>
                  <input
                    type='checkbox'
                    className='mr-sr'
                    data-qa-id='mel-instellingen-mail-popup'
                    checked={mailVoorkeuren.popUpVoorAntwoorden}
                    disabled={mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller'}
                    onChange={(e) => werkMailBij({ popUpVoorAntwoorden: e.target.checked })}
                  />
                  <span className={`mel-schakelaar-2026${mailVoorkeuren.popUpVoorAntwoorden ? ' is-aan' : ''}`} aria-hidden='true'>
                    <span className='mel-schakelaar-duim' />
                  </span>
                </label>

                <label className={`mel-instellingen-schakel${mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller' ? ' is-uit' : ''}`}>
                  <span>
                    <strong>{t('Виділяти вкладення в картці листа (PDF, фото, документи)', 'Bijlagen markeren in de meldingskaart (PDF, foto, documenten)')}</strong>
                    <small>{t('Відображає перелік типів вкладень, щоб одразу бачити файли у листі.', 'Toont de soorten bijlagen meteen in de melding.')}</small>
                  </span>
                  <input
                    type='checkbox'
                    className='mr-sr'
                    data-qa-id='mel-instellingen-mail-bijlagen'
                    checked={mailVoorkeuren.metBijlagen}
                    disabled={mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller'}
                    onChange={(e) => werkMailBij({ metBijlagen: e.target.checked })}
                  />
                  <span className={`mel-schakelaar-2026${mailVoorkeuren.metBijlagen ? ' is-aan' : ''}`} aria-hidden='true'>
                    <span className='mel-schakelaar-duim' />
                  </span>
                </label>

                <label className={`mel-instellingen-schakel${mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller' ? ' is-uit' : ''}`}>
                  <span>
                    <strong>{t('Швидкі кнопки «Відповісти» та «Відкрити лист» у панелі', 'Snelle knoppen «Antwoorden» en «Bericht openen» in het paneel')}</strong>
                    <small>{t('Дозволяє одразу перейти до відповіді прямо з панелі або тоста.', 'Opent meteen de antwoordweergave vanuit paneel of pop-up.')}</small>
                  </span>
                  <input
                    type='checkbox'
                    className='mr-sr'
                    data-qa-id='mel-instellingen-mail-acties'
                    checked={mailVoorkeuren.snelleActiesInPaneel}
                    disabled={mailVoorkeuren.modus === 'uit' || mailVoorkeuren.modus === 'alleen_teller'}
                    onChange={(e) => werkMailBij({ snelleActiesInPaneel: e.target.checked })}
                  />
                  <span className={`mel-schakelaar-2026${mailVoorkeuren.snelleActiesInPaneel ? ' is-aan' : ''}`} aria-hidden='true'>
                    <span className='mel-schakelaar-duim' />
                  </span>
                </label>
              </div>
            </div>
          )}

          {actieveTab === 'groepering' && (
            <div className='mel-instellingen-sectie' data-qa-id='mel-instellingen-inhoud-groepering'>
              <MeldingGroeperingPaneel
                lang={lang}
                voorkeuren={groepering}
                stroom={stroom}
                onWijzigVoorkeuren={(volgende) => onWerkProfielBij((oud) => ({ ...oud, groepering: volgende }), true)}
              />
            </div>
          )}

          {actieveTab === 'systeem' && (
            <div className='mel-instellingen-sectie' data-qa-id='mel-instellingen-inhoud-systeem'>
              <div className='mel-instellingen-schakel-lijst'>
                <label className='mel-instellingen-schakel'>
                  <span>
                    <strong>{t('Підпорядкувати обрив з’єднання, оновлення сторінки та розшифрування панелі сповіщень', 'Verbindingsonderbreking, pagina-update en ontsleuteling onderbrengen in het paneel')}</strong>
                    <small>{t('Під час перевстановлення сайту чи закритого ключа доступу на екрані не висять окремі вікна — усе керується через єдину панель і підпорядковується фільтрам.', 'Tijdens serverupdates of vergrendelde sleutelkluis verschijnen geen losse vensters op het scherm; alles werkt rechtstreeks in en volgens het meldingenpaneel.')}</small>
                  </span>
                  <input
                    type='checkbox'
                    className='mr-sr'
                    data-qa-id='mel-instellingen-ondergeschiktheid'
                    checked={profiel.toonBannersInCentrum !== false}
                    onChange={(e) => onWerkProfielBij((oud) => ({ ...oud, toonBannersInCentrum: e.target.checked }), true)}
                  />
                  <span className={`mel-schakelaar-2026${profiel.toonBannersInCentrum !== false ? ' is-aan' : ''}`} aria-hidden='true'>
                    <span className='mel-schakelaar-duim' />
                  </span>
                </label>

                <label className='mel-instellingen-schakel'>
                  <span>
                    <strong>
                      <CheckCheck size={14} aria-hidden='true' />{' '}
                      {t('Позначки доставки й перегляду як у чаті (⏳ → ✓ → ✓✓)', 'Bezorg- en leesvinkjes zoals in chat (⏳ → ✓ → ✓✓)')}
                    </strong>
                    <small>{t('✓ означає, що сповіщення доставлено в панель; ✓✓ ставиться автоматично через 0,6 с після реальної появи картки на очах без впливу на швидкість відкриття.', '✓ betekent afgeleverd in het paneel; ✓✓ verschijnt automatisch 0,6 s nadat u de melding echt ziet zonder vertraging.')}</small>
                  </span>
                  <input
                    type='checkbox'
                    className='mr-sr'
                    data-qa-id='mel-instellingen-auto-gelezen'
                    checked={profiel.autoGelezenBijZicht !== false}
                    onChange={(e) => onWerkProfielBij((oud) => ({ ...oud, autoGelezenBijZicht: e.target.checked }), true)}
                  />
                  <span className={`mel-schakelaar-2026${profiel.autoGelezenBijZicht !== false ? ' is-aan' : ''}`} aria-hidden='true'>
                    <span className='mel-schakelaar-duim' />
                  </span>
                </label>

                <div className='mel-instellingen-schakel is-blok'>
                  <div className='mel-instellingen-kop-rij'>
                    <ChevronsDownUp size={15} aria-hidden='true' />
                    <strong>{t('Стан звичайних карток при відкритті панелі', 'Standaardweergave van kaarten bij openen')}</strong>
                  </div>
                  <div className='mel-instellingen-duur-pils'>
                    <button
                      type='button'
                      data-qa-id='puls-standaard-ingeklapt'
                      aria-pressed={!profiel.standaardUitgeklapt}
                      className={`mel-kapsel-miniknop${!profiel.standaardUitgeklapt ? ' is-actief' : ''}`}
                      onClick={() => onWerkProfielBij((oud) => ({ ...oud, standaardUitgeklapt: false }), true)}
                    >
                      {t('Компактні капсули', 'Compacte capsules')}
                    </button>
                    <button
                      type='button'
                      data-qa-id='puls-standaard-uitgeklapt'
                      aria-pressed={Boolean(profiel.standaardUitgeklapt)}
                      className={`mel-kapsel-miniknop${profiel.standaardUitgeklapt ? ' is-actief' : ''}`}
                      onClick={() => onWerkProfielBij((oud) => ({ ...oud, standaardUitgeklapt: true }), true)}
                    >
                      {t('Розгорнуті картки', 'Uitgeklapte kaarten')}
                    </button>
                  </div>
                </div>

                <div className='mel-instellingen-schakel is-blok'>
                  <label className='mel-instellingen-inline-label'>
                    <input
                      type='checkbox'
                      data-qa-id='mel-instellingen-stille-uren'
                      checked={Boolean(profiel.stilleUren?.actief)}
                      onChange={(e) =>
                        onWerkProfielBij(
                          (oud) => ({
                            ...oud,
                            stilleUren: { ...oud.stilleUren, actief: e.target.checked },
                          }),
                          true,
                        )
                      }
                    />
                    <BellOff size={14} aria-hidden='true' />
                    <strong>{t('Тихі години за розкладом', 'Stille uren op schema')}</strong>
                  </label>
                  <div className='mel-instellingen-tijd-rij'>
                    <label>
                      <span>{t('З', 'Van')}</span>
                      <input
                        type='time'
                        value={profiel.stilleUren?.van || '23:00'}
                        onChange={(e) =>
                          onWerkProfielBij(
                            (oud) => ({ ...oud, stilleUren: { ...oud.stilleUren, van: e.target.value || '23:00' } }),
                            true,
                          )
                        }
                      />
                    </label>
                    <label>
                      <span>{t('До', 'Tot')}</span>
                      <input
                        type='time'
                        value={profiel.stilleUren?.tot || '07:30'}
                        onChange={(e) =>
                          onWerkProfielBij(
                            (oud) => ({ ...oud, stilleUren: { ...oud.stilleUren, tot: e.target.value || '07:30' } }),
                            true,
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className='mel-instellingen-voet'>
          <a
            href={volledigePaginaHref}
            className='mel-instellingen-pagina-link'
            data-qa-id='mel-instellingen-volledige-pagina'
            onClick={onSluiten}
          >
            {t('Уся сторінка налаштувань /melding', 'Volledige pagina /melding')}
          </a>
          <button
            type='button'
            className='mel-instellingen-klaar'
            data-qa-id='mel-instellingen-sluit'
            onClick={onSluiten}
          >
            {t('Готово', 'Klaar')}
          </button>
        </footer>
      </section>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(dialoog, document.body);
  }
  return dialoog;
}
