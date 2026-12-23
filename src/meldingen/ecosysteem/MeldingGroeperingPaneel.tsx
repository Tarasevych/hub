// Інтуїтивний конструктор правил ієрархічного групування сповіщень (MELDGROEP-001).
// Працює як усередині єдиного Пульта уваги (MeldingenPortaal), так і на сторінці налаштувань /melding.

import { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  ChevronDown,
  Cpu,
  KeyRound,
  Layers,
  Laptop,
  Pencil,
  Puzzle,
  Rocket,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BEL_TELLER_MODI,
  GROEP_DIMENSIES,
  GROEP_MODI,
  GROEP_TIJD_VENSTERS,
  GROEP_TYPESLEUTELS,
  standaardGroeperingVoorkeuren,
  type BelTellerModus,
  type MeldingAangepasteBundel,
  type MeldingEcosysteemGebeurtenis,
  type MeldingGroepDimensie,
  type MeldingGroepModus,
  type MeldingGroepPerTypeRegel,
  type MeldingGroepTijdVenster,
  type MeldingGroepTypeSleutel,
  type MeldingGroeperingVoorkeuren,
} from '../../../shared/meldingen-ecosysteem';
import { berekenBelTeller, groepeerMeldingen } from '../../../shared/meldingen-groepering';
import MerkLogo from '../../merk/MerkLogo';

export type MeldingGroeperingPaneelProps = {
  lang: 'uk' | 'nl';
  voorkeuren: MeldingGroeperingVoorkeuren;
  stroom: ReadonlyArray<MeldingEcosysteemGebeurtenis>;
  onWijzigVoorkeuren: (volgende: MeldingGroeperingVoorkeuren) => void;
  onSluiten?: () => void;
  compact?: boolean;
};

type TypeMeta = {
  uk: string;
  nl: string;
  uitlegUk: string;
  uitlegNl: string;
  merkSleutel: string | null;
  icoon: 'beveiliging' | 'sleutel' | 'uitrol' | 'pc' | 'extensie' | 'mcp' | 'systeem';
};

const TYPE_META: Record<MeldingGroepTypeSleutel, TypeMeta> = {
  beveiliging: {
    uk: 'Безпека',
    nl: 'Beveiliging',
    uitlegUk: 'Стан захисту, попередження й перевірки',
    uitlegNl: 'Beveiligingsmeldingen en controles',
    merkSleutel: null,
    icoon: 'beveiliging',
  },
  aanmelding: {
    uk: 'Вхід і доступ',
    nl: 'Aanmeldingen',
    uitlegUk: 'Сеанси входу через Passkey, Google, Microsoft, GitHub',
    uitlegNl: 'Aanmeldingen via Passkey, Google, Microsoft, GitHub',
    merkSleutel: 'passkey',
    icoon: 'sleutel',
  },
  sleutelkluis: {
    uk: 'Сховище ключів',
    nl: 'Sleutelkluis',
    uitlegUk: 'Розблокування й операції зі сховищем секретів',
    uitlegNl: 'Ontgrendelen en bewerkingen van de sleutelkluis',
    merkSleutel: null,
    icoon: 'sleutel',
  },
  github: {
    uk: 'GitHub',
    nl: 'GitHub',
    uitlegUk: 'Коміти, PR, випуски та події сховищ коду',
    uitlegNl: 'Commits, PR’s, releases en opslagplaatsen',
    merkSleutel: 'github',
    icoon: 'systeem',
  },
  mail: {
    uk: 'Пошта',
    nl: 'Post',
    uitlegUk: 'Синхронізація скриньок, листи та черги відправлення',
    uitlegNl: 'Postbussen, e-mail en verzendwachtrij',
    merkSleutel: 'gmail',
    icoon: 'systeem',
  },
  telegram: {
    uk: 'Telegram',
    nl: 'Telegram',
    uitlegUk: 'Повідомлення бота та сповіщення в Telegram',
    uitlegNl: 'Botmeldingen en berichten via Telegram',
    merkSleutel: 'telegram',
    icoon: 'systeem',
  },
  uitrol: {
    uk: 'Оновлення та випуски',
    nl: 'Updates en uitrol',
    uitlegUk: 'Пакети випусків, перевірки та кроки оновлення',
    uitlegNl: 'Uitrolpakketten, voorcontrole en installatiestappen',
    merkSleutel: null,
    icoon: 'uitrol',
  },
  ai: {
    uk: 'ШІ-агенти',
    nl: 'AI-agenten',
    uitlegUk: 'Завдання й доручення Claude, Gemini, Codex, Grok',
    uitlegNl: 'Opdrachten van Claude, Gemini, Codex, Grok',
    merkSleutel: 'claude',
    icoon: 'mcp',
  },
  cloud: {
    uk: 'Хмара й файли',
    nl: 'Cloud en bestanden',
    uitlegUk: 'Файли, спільні теки та календарні події',
    uitlegNl: 'Bestanden, gedeelde mappen en agenda',
    merkSleutel: 'googledrive',
    icoon: 'systeem',
  },
  mcp: {
    uk: 'З’єднувачі MCP',
    nl: 'MCP-connectoren',
    uitlegUk: 'Дозволи та виклики інструментів агентів',
    uitlegNl: 'Toestemmingen en hulpmiddelen van agenten',
    merkSleutel: null,
    icoon: 'mcp',
  },
  huis: {
    uk: 'Розумний дім',
    nl: 'Slimme woning',
    uitlegUk: 'Датчики, сценарії та події оселі',
    uitlegNl: 'Sensoren, scènes en woningmeldingen',
    merkSleutel: 'homeassistant',
    icoon: 'systeem',
  },
  pc_agent: {
    uk: 'Вузол ПК',
    nl: 'Pc-agent',
    uitlegUk: 'Зв’язок і команди локального комп’ютера',
    uitlegNl: 'Verbinding en opdrachten op uw lokale computer',
    merkSleutel: null,
    icoon: 'pc',
  },
  extensie: {
    uk: 'Розширення',
    nl: 'Extensie',
    uitlegUk: 'Стан і оновлення розширення оглядача',
    uitlegNl: 'Status en updates van de browserextensie',
    merkSleutel: null,
    icoon: 'extensie',
  },
  systeem: {
    uk: 'Система й мережа',
    nl: 'Systeem en netwerk',
    uitlegUk: 'Робота служб, мережа та технічні зведення',
    uitlegNl: 'Dienststatus, netwerk en systeemoverzichten',
    merkSleutel: null,
    icoon: 'systeem',
  },
};

const MODUS_TEKST: Record<
  MeldingGroepModus,
  { uk: string; nl: string; beschrijvingUk: string; beschrijvingNl: string }
> = {
  slim: {
    uk: 'Розумне групування (рекомендовано)',
    nl: 'Slim groeperen (aanbevolen)',
    beschrijvingUk: 'Автоматично збирає однотипні події та ланцюжки причин, залишаючи критичну безпеку окремо.',
    beschrijvingNl: 'Bundelt automatisch gelijkaardige meldingen en oorzaakketens en houdt kritieke beveiliging apart.',
  },
  per_dienst: {
    uk: 'За сервісами',
    nl: 'Per dienst',
    beschrijvingUk: 'Одна охайна група на кожен сервіс (GitHub, Пошта, Вхід, Сховище ключів, ШІ).',
    beschrijvingNl: 'Eén overzichtelijke groep per dienst (GitHub, Post, Aanmelding, Sleutelkluis, AI).',
  },
  aangepast: {
    uk: 'Власні комбінації',
    nl: 'Aangepaste combinaties',
    beschrijvingUk: 'Ваші власні правила, осі групування та об’єднані групи з кількох типів.',
    beschrijvingNl: 'Uw eigen regels, groeperingsassen en gecombineerde groepen uit meerdere soorten.',
  },
  uit: {
    uk: 'Не групувати',
    nl: 'Niet groeperen',
    beschrijvingUk: 'Показувати кожне сповіщення окремою карткою без згортання в групи.',
    beschrijvingNl: 'Elke melding afzonderlijk tonen zonder samenvoegen in groepen.',
  },
};

const DIMENSIE_LABELS: Record<MeldingGroepDimensie, [string, string]> = {
  dienst: ['Сервіс', 'Dienst'],
  soort: ['Тип події', 'Gebeurtenistype'],
  bronOfAccount: ['Джерело / обліковий запис', 'Bron of account'],
  subdomein: ['Піддомен', 'Subdomein'],
  ernst: ['Важливість', 'Ernst'],
};

const VENSTER_LABELS: Record<MeldingGroepTijdVenster, [string, string]> = {
  '15m': ['15 хв', '15 min'],
  '1u': ['1 год', '1 u'],
  '6u': ['6 год', '6 u'],
  '24u': ['24 год', '24 u'],
  alles: ['Усі', 'Alles'],
};

const BUNDEL_ICONEN = [
  { id: 'github', uk: 'Код / GitHub', nl: 'Code / GitHub' },
  { id: 'passkey', uk: 'Ключі / Вхід', nl: 'Sleutels / Toegang' },
  { id: 'gmail', uk: 'Пошта / Зв’язок', nl: 'Post / Contact' },
  { id: 'claude', uk: 'ШІ / Автоматика', nl: 'AI / Automatisering' },
  { id: 'homeassistant', uk: 'Дім / Пристрої', nl: 'Huis / Apparaten' },
  { id: 'systeem', uk: 'Система', nl: 'Systeem' },
] as const;

function maakVoorbeeldStroom(lang: 'uk' | 'nl'): MeldingEcosysteemGebeurtenis[] {
  const nu = 1_765_700_000_000;
  const uk = lang === 'uk';
  const base = (
    id: string,
    kanaal: MeldingEcosysteemGebeurtenis['kanaal'],
    subdomein: MeldingEcosysteemGebeurtenis['subdomein'],
    bron: string,
    prioriteit: MeldingEcosysteemGebeurtenis['prioriteit'],
    titelUk: string,
    titelNl: string,
    offsetMin: number,
  ): MeldingEcosysteemGebeurtenis => ({
    id,
    ruimte: 'prive',
    externeSleutel: id,
    kanaal,
    subdomein,
    bron,
    prioriteit,
    status: 'nieuw',
    titel: uk ? titelUk : titelNl,
    bericht: uk ? 'Зразкова подія для попереднього перегляду групування.' : 'Voorbeeldmelding voor live voorbeeld van groepering.',
    uitleg: '',
    contextLabel: subdomein,
    herhalingen: 1,
    uitgesteldTot: null,
    afgeleverdOp: nu - offsetMin * 60_000,
    gelezenOp: null,
    bijlagen: [],
    acties: [],
    meta: {},
    aiSamenvatting: null,
    aangemaaktOp: nu - offsetMin * 60_000,
    bijgewerktOp: nu - offsetMin * 60_000,
  });

  return [
    base('demo-gh-1', 'github', 'github', 'github:push', 'normaal', 'Нові коміти у гілці main', 'Nieuwe commits op main', 4),
    base('demo-gh-2', 'github', 'github', 'github:release', 'normaal', 'Зібрано випуск vNext', 'Uitgave vNext gebouwd', 12),
    base('demo-sk-1', 'beveiliging', 'id', 'sleutelkluis.ontsleutel', 'normaal', 'Сховище ключів розблоковано', 'Sleutelkluis ontgrendeld', 18),
    base('demo-sk-2', 'beveiliging', 'id', 'sleutelkluis.ontsleutel', 'normaal', 'Ключ сеансу підтверджено', 'Sessiesleutel bevestigd', 25),
    base('demo-mail-1', 'mail', 'mail', 'mail:sync', 'normaal', 'Вхідний лист від команди', 'Nieuwe e-mail van team', 32),
    base('demo-mail-2', 'mail', 'mail', 'mail:sync', 'normaal', 'Лист синхронізовано з архівом', 'E-mail gesynchroniseerd', 44),
    base('demo-login-1', 'beveiliging', 'id', 'aanmelden.passkey', 'normaal', 'Вхід через Passkey', 'Aangemeld met Passkey', 50),
    base('demo-krit-1', 'beveiliging', 'id', 'apparaat.nieuw', 'kritiek', 'Новий вхід з незнайомого пристрою', 'Nieuwe aanmelding vanaf onbekend apparaat', 2),
  ];
}

function TypeIcoon({ meta }: { meta: TypeMeta }) {
  if (meta.merkSleutel && meta.merkSleutel !== 'passkey') {
    return <MerkLogo id={meta.merkSleutel} logo={meta.merkSleutel} naam={meta.nl} maat={20} vorm='rond' />;
  }
  if (meta.merkSleutel === 'passkey') return <KeyRound className='mel-gp-type-svg' aria-hidden='true' />;
  if (meta.icoon === 'beveiliging') return <ShieldAlert className='mel-gp-type-svg' aria-hidden='true' />;
  if (meta.icoon === 'sleutel') return <KeyRound className='mel-gp-type-svg' aria-hidden='true' />;
  if (meta.icoon === 'uitrol') return <Rocket className='mel-gp-type-svg' aria-hidden='true' />;
  if (meta.icoon === 'pc') return <Laptop className='mel-gp-type-svg' aria-hidden='true' />;
  if (meta.icoon === 'extensie') return <Puzzle className='mel-gp-type-svg' aria-hidden='true' />;
  if (meta.icoon === 'mcp') return <Cpu className='mel-gp-type-svg' aria-hidden='true' />;
  return <Bell className='mel-gp-type-svg' aria-hidden='true' />;
}

function maakVeiligBundelId(naam: string, bestaande: ReadonlyArray<MeldingAangepasteBundel>): string {
  const slug = naam
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const basis = slug.length >= 2 ? slug : 'groep';
  let kand = basis;
  let teller = 2;
  const ids = new Set(bestaande.map((b) => b.id));
  while (ids.has(kand)) {
    kand = `${basis.slice(0, 32)}-${teller}`;
    teller += 1;
  }
  return kand;
}

export default function MeldingGroeperingPaneel({
  lang,
  voorkeuren,
  stroom,
  onWijzigVoorkeuren,
  onSluiten,
  compact = false,
}: MeldingGroeperingPaneelProps) {
  const t = (uk: string, nl: string) => (lang === 'nl' ? nl : uk);
  const [uitgeklaptType, setUitgeklaptType] = useState<MeldingGroepTypeSleutel | null>(null);
  const [bouwerOpen, setBouwerOpen] = useState(false);
  const [bewerkBundelId, setBewerkBundelId] = useState<string | null>(null);
  const [bundelNaam, setBundelNaam] = useState('');
  const [bundelIcoon, setBundelIcoon] = useState<string>('github');
  const [bundelTypen, setBundelTypen] = useState<MeldingGroepTypeSleutel[]>(['github', 'uitrol']);

  const voorbeeldStroom = useMemo(() => maakVoorbeeldStroom(lang), [lang]);
  const actieveEchteStroom = useMemo(
    () => stroom.filter((g) => g.status !== 'archief' && g.status !== 'opgelost'),
    [stroom],
  );
  const gebruiktVoorbeeld = actieveEchteStroom.length === 0;
  const stroomVoorPreview = gebruiktVoorbeeld ? voorbeeldStroom : actieveEchteStroom;

  const previewResultaat = useMemo(
    () => groepeerMeldingen(stroomVoorPreview, voorkeuren, { lang, tab: 'actief' }),
    [stroomVoorPreview, voorkeuren, lang],
  );
  const previewBelTeller = useMemo(
    () => berekenBelTeller(stroomVoorPreview, voorkeuren, { lang }),
    [stroomVoorPreview, voorkeuren, lang],
  );

  const slaVoorkeurenOp = (volgende: MeldingGroeperingVoorkeuren) => {
    onWijzigVoorkeuren(volgende);
  };

  const zetModus = (modus: MeldingGroepModus) => {
    slaVoorkeurenOp({ ...voorkeuren, modus });
  };

  const zetBelTellerModus = (belTellerModus: BelTellerModus) => {
    slaVoorkeurenOp({ ...voorkeuren, belTellerModus });
  };

  const wisselGlobaleDimensie = (dim: MeldingGroepDimensie) => {
    const heeft = voorkeuren.dimensies.includes(dim);
    const volgende = heeft
      ? voorkeuren.dimensies.filter((d) => d !== dim)
      : [...voorkeuren.dimensies, dim];
    slaVoorkeurenOp({
      ...voorkeuren,
      dimensies: volgende.length > 0 ? volgende : ['dienst'],
    });
  };

  const haalTypeRegel = (ts: MeldingGroepTypeSleutel): MeldingGroepPerTypeRegel => {
    const bestaand = voorkeuren.perTypeRegels[ts];
    return {
      groeperen: bestaand?.groeperen ?? true,
      dimensies: bestaand?.dimensies?.length ? bestaand.dimensies : voorkeuren.dimensies,
      tijdVenster: bestaand?.tijdVenster ?? voorkeuren.tijdVenster,
      ...(bestaand?.customBundelId ? { customBundelId: bestaand.customBundelId } : {}),
    };
  };

  const werkTypeRegelBij = (ts: MeldingGroepTypeSleutel, patch: Partial<MeldingGroepPerTypeRegel>) => {
    const huidig = haalTypeRegel(ts);
    const volgendeRegel: MeldingGroepPerTypeRegel = {
      ...huidig,
      ...patch,
      dimensies:
        patch.dimensies && patch.dimensies.length === 0 && (patch.groeperen ?? huidig.groeperen)
          ? ['dienst']
          : (patch.dimensies ?? huidig.dimensies),
    };
    slaVoorkeurenOp({
      ...voorkeuren,
      perTypeRegels: {
        ...voorkeuren.perTypeRegels,
        [ts]: volgendeRegel,
      },
    });
  };

  const openNieuweBundel = () => {
    setBewerkBundelId(null);
    setBundelNaam('');
    setBundelIcoon('github');
    setBundelTypen(['github', 'uitrol']);
    setBouwerOpen(true);
  };

  const openBewerkBundel = (bundel: MeldingAangepasteBundel) => {
    setBewerkBundelId(bundel.id);
    setBundelNaam(lang === 'nl' ? bundel.naamNl : bundel.naamUk);
    setBundelIcoon(bundel.icoon || 'systeem');
    setBundelTypen([...bundel.types]);
    setBouwerOpen(true);
  };

  const slaBundelOp = () => {
    const schoneNaam = bundelNaam.trim().slice(0, 80);
    if (!schoneNaam || bundelTypen.length === 0) return;

    const id = bewerkBundelId || maakVeiligBundelId(schoneNaam, voorkeuren.aangepasteBundels);
    const nieuwBundel: MeldingAangepasteBundel = {
      id,
      naamUk: schoneNaam,
      naamNl: schoneNaam,
      icoon: bundelIcoon,
      types: Array.from(new Set(bundelTypen)),
    };

    const gekozenSet = new Set(nieuwBundel.types);
    const zonderOud = voorkeuren.aangepasteBundels
      .filter((b) => b.id !== id)
      .map((b) => {
        const overige = b.types.filter((typeItem) => !gekozenSet.has(typeItem));
        return overige.length === b.types.length ? b : { ...b, types: overige };
      })
      .filter((b) => b.types.length > 0);
    const volgendeBundels = [...zonderOud, nieuwBundel].slice(0, 20);

    const volgendeRegels = { ...voorkeuren.perTypeRegels };
    for (const ts of GROEP_TYPESLEUTELS) {
      const reg = volgendeRegels[ts];
      if (reg?.customBundelId === id && !nieuwBundel.types.includes(ts)) {
        const kopie = { ...reg };
        delete kopie.customBundelId;
        volgendeRegels[ts] = kopie;
      }
    }
    for (const ts of nieuwBundel.types) {
      const basis = haalTypeRegel(ts);
      volgendeRegels[ts] = { ...basis, groeperen: true, customBundelId: id };
    }

    slaVoorkeurenOp({
      ...voorkeuren,
      modus: voorkeuren.modus === 'uit' ? 'aangepast' : voorkeuren.modus,
      aangepasteBundels: volgendeBundels,
      perTypeRegels: volgendeRegels,
    });
    setBouwerOpen(false);
    setBewerkBundelId(null);
  };

  const verwijderBundel = (id: string) => {
    const volgendeBundels = voorkeuren.aangepasteBundels.filter((b) => b.id !== id);
    const volgendeRegels = { ...voorkeuren.perTypeRegels };
    for (const ts of GROEP_TYPESLEUTELS) {
      const reg = volgendeRegels[ts];
      if (reg?.customBundelId === id) {
        const kopie = { ...reg };
        delete kopie.customBundelId;
        volgendeRegels[ts] = kopie;
      }
    }
    slaVoorkeurenOp({
      ...voorkeuren,
      aangepasteBundels: volgendeBundels,
      perTypeRegels: volgendeRegels,
    });
  };

  const vindBundelVoorType = (ts: MeldingGroepTypeSleutel): MeldingAangepasteBundel | undefined => {
    const ruleBundelId = voorkeuren.perTypeRegels[ts]?.customBundelId;
    if (ruleBundelId) {
      return voorkeuren.aangepasteBundels.find((b) => b.id === ruleBundelId);
    }
    return voorkeuren.aangepasteBundels.find((b) => b.types.includes(ts));
  };

  return (
    <section
      className={`mel-groepering-paneel${compact ? ' is-compact' : ''}`}
      data-qa-id='mel-groepering-paneel'
      aria-label={t('Конструктор правил групування сповіщень', 'Regels voor meldingsgroepering')}
    >
      <div className='mel-gp-kop'>
        <div className='mel-gp-kop-titel'>
          <span className='mel-gp-kop-icoon' aria-hidden='true'>
            <Layers />
          </span>
          <div>
            <strong>{t('Групування та правила поєднання', 'Groepering en combinatieregels')}</strong>
            <small>
              {t(
                'Налаштуйте, як однотипні сповіщення збираються в групи та що показує лічильник на дзвіночку.',
                'Bepaal hoe gelijkaardige meldingen worden gebundeld en wat de bel-teller toont.',
              )}
            </small>
          </div>
        </div>
        <div className='mel-gp-kop-acties'>
          <button
            type='button'
            className='mel-knop mel-knop-zacht mel-gp-reset'
            data-qa-id='gp-reset'
            onClick={() => slaVoorkeurenOp(standaardGroeperingVoorkeuren())}
          >
            <RotateCcw aria-hidden='true' />
            <span>{t('Скинути до типових', 'Standaardwaarden herstellen')}</span>
          </button>
          {onSluiten && (
            <button
              type='button'
              className='mel-knop mel-knop-zacht mel-gp-sluit'
              data-qa-id='gp-sluit'
              aria-label={t('Повернутися до списку', 'Terug naar lijst')}
              onClick={onSluiten}
            >
              <X aria-hidden='true' />
              <span>{t('Готово', 'Klaar')}</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. Живий попередній перегляд */}
      <div className='mel-gp-preview' data-qa-id='gp-live-preview' role='status' aria-live='polite'>
        <Sparkles className='mel-gp-preview-icoon' aria-hidden='true' />
        <div className='mel-gp-preview-tekst'>
          <strong>
            {t(
              `За вашими правилами зараз: ${previewResultaat.totaalMeldingen} активних подій зібрано у ${previewResultaat.totaalGroepen} груп (на дзвіночку: ${previewBelTeller.belTeller})`,
              `Volgens uw regels nu: ${previewResultaat.totaalMeldingen} actieve meldingen gebundeld in ${previewResultaat.totaalGroepen} groepen (op de bel: ${previewBelTeller.belTeller})`,
            )}
          </strong>
          {gebruiktVoorbeeld && (
            <small>
              {t(
                'Пораховано на зразковому потоці (активних непрочитаних подій зараз немає).',
                'Berekend op basis van een voorbeeldstroom (momenteel geen actieve ongelezen meldingen).',
              )}
            </small>
          )}
        </div>
      </div>

      {/* 2. Верхні картки швидких режимів (1 клік) */}
      <div className='mel-gp-blok'>
        <div className='mel-gp-blok-kop'>
          <strong>{t('Швидкий режим групування', 'Snelle groeperingsmodus')}</strong>
        </div>
        <div className='mel-gp-modi' role='radiogroup' aria-label={t('Режим групування', 'Groeperingsmodus')}>
          {GROEP_MODI.map((modus) => {
            const actief = voorkeuren.modus === modus;
            const info = MODUS_TEKST[modus];
            return (
              <button
                key={modus}
                type='button'
                role='radio'
                aria-checked={actief}
                data-qa-id={`gp-modus-${modus}`}
                className={`mel-gp-modus-kaart${actief ? ' is-actief' : ''}`}
                onClick={() => zetModus(modus)}
              >
                <span className='mel-gp-modus-kop'>
                  <strong>{t(info.uk, info.nl)}</strong>
                  {actief && <Check aria-hidden='true' />}
                </span>
                <small>{t(info.beschrijvingUk, info.beschrijvingNl)}</small>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Перемикач лічильника на дзвіночку + захист критичної безпеки */}
      <div className='mel-gp-blok'>
        <div className='mel-gp-blok-kop'>
          <strong>{t('Лічильник на дзвіночку та захист безпеки', 'Bel-teller en beveiligingsisolatie')}</strong>
        </div>
        <div className='mel-gp-bel-keuze' role='radiogroup' aria-label={t('Режим лічильника на дзвіночку', 'Bel-tellermodus')}>
          {BEL_TELLER_MODI.map((m) => {
            const actief = voorkeuren.belTellerModus === m;
            const isGroepen = m === 'groepen';
            return (
              <button
                key={m}
                type='button'
                role='radio'
                aria-checked={actief}
                data-qa-id={`gp-bel-${m}`}
                className={`mel-gp-bel-kaart${actief ? ' is-actief' : ''}`}
                onClick={() => zetBelTellerModus(m)}
              >
                <span className='mel-gp-bel-voorbeeld' aria-hidden='true'>
                  <BellRing />
                  <b>{isGroepen ? '3' : '31'}</b>
                </span>
                <span className='mel-gp-bel-tekst'>
                  <strong>
                    {isGroepen
                      ? t('Показувати на дзвіночку кількість груп (рекомендовано, без 99+)', 'Aantal groepen op de bel tonen (aanbevolen, zonder 99+)')
                      : t('Показувати загальну кількість усіх подій', 'Totaal aantal afzonderlijke meldingen tonen')}
                  </strong>
                  <small>
                    {isGroepen
                      ? t('18 подій GitHub + 9 ключів + 4 листи = охайне число 3 на дзвіночку.', '18 GitHub + 9 sleutels + 4 e-mails = rustig getal 3 op de bel.')
                      : t('Лічильник рахуватиме кожну окрему непрочитану подію (напр. 31).', 'De teller telt elke afzonderlijke ongelezen melding (bijv. 31).')}
                  </small>
                </span>
              </button>
            );
          })}
        </div>

        <label className='mel-gp-veilig-schakel'>
          <input
            id='gp-beveiliging-apart'
            name='gp-beveiliging-apart'
            type='checkbox'
            data-qa-id='gp-beveiliging-apart'
            checked={voorkeuren.beveiligingKritiekApart}
            onChange={(e) => slaVoorkeurenOp({ ...voorkeuren, beveiligingKritiekApart: e.target.checked })}
          />
          <span>
            <ShieldCheck aria-hidden='true' />
            <span>
              <strong>{t('Критичні запити безпеки завжди окремо', 'Kritieke beveiligingsverzoeken altijd apart')}</strong>
              <small>
                {t(
                  'Запити «Це не я / Це я» та критичні тривоги ніколи не губляться всередині тихих груп входу чи сховища ключів.',
                  '«Dit was ik niet / Dit was ik» en kritieke alarmen verdwijnen nooit in gewone aanmeld- of kluisgroepen.',
                )}
              </small>
            </span>
          </span>
        </label>
      </div>

      {/* 4. Глобальні осі комбінування та часове вікно */}
      {voorkeuren.modus !== 'uit' && (
        <div className='mel-gp-blok'>
          <div className='mel-gp-blok-kop'>
            <strong>{t('Загальні осі поєднання та часове вікно', 'Algemene groeperingsassen en tijdvenster')}</strong>
          </div>
          <div className='mel-gp-globale-regels'>
            <div className='mel-gp-dim-rij'>
              <span className='mel-gp-dim-label'>{t('Групувати за:', 'Groeperen op:')}</span>
              <div className='mel-gp-dim-chips'>
                {GROEP_DIMENSIES.map((dim) => {
                  const aan = voorkeuren.dimensies.includes(dim);
                  return (
                    <button
                      key={dim}
                      type='button'
                      aria-pressed={aan}
                      data-qa-id={`gp-global-dim-${dim}`}
                      className={`mel-gp-dim-chip${aan ? ' is-actief' : ''}`}
                      onClick={() => wisselGlobaleDimensie(dim)}
                    >
                      {aan && <Check aria-hidden='true' />}
                      <span>{t(...DIMENSIE_LABELS[dim])}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className='mel-gp-venster-veld'>
              <span>{t('Часове вікно:', 'Tijdvenster:')}</span>
              <select
                id='gp-global-venster'
                name='gp-global-venster'
                data-qa-id='gp-global-venster'
                value={voorkeuren.tijdVenster}
                onChange={(e) =>
                  slaVoorkeurenOp({ ...voorkeuren, tijdVenster: e.target.value as MeldingGroepTijdVenster })
                }
              >
                {GROEP_TIJD_VENSTERS.map((tv) => (
                  <option key={tv} value={tv}>
                    {t(...VENSTER_LABELS[tv])}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      {/* 5. Матриця сервісів і типів сповіщень з логотипами <Merk> */}
      <div className='mel-gp-blok'>
        <div className='mel-gp-blok-kop'>
          <strong>{t('Правила за сервісами та типами подій', 'Regels per dienst en meldingssoort')}</strong>
          <small>
            {t(
              'Вмикайте або вимикайте групування для окремого сервісу й налаштовуйте власні осі чи вікно.',
              'Schakel groepering per dienst in of uit en stel eigen assen en tijdvensters in.',
            )}
          </small>
        </div>

        <div className='mel-gp-matrix'>
          {GROEP_TYPESLEUTELS.map((ts) => {
            const meta = TYPE_META[ts];
            const regel = haalTypeRegel(ts);
            const openNu = uitgeklaptType === ts;
            const gekoppeldeBundel = vindBundelVoorType(ts);
            const isUit = voorkeuren.modus === 'uit' || !regel.groeperen;

            return (
              <div
                key={ts}
                className={`mel-gp-rij${isUit ? ' is-uit' : ''}${openNu ? ' is-open' : ''}`}
                data-qa-id={`gp-type-rij-${ts}`}
              >
                <div className='mel-gp-rij-kop'>
                  <span className='mel-gp-type-tegel'>
                    <TypeIcoon meta={meta} />
                  </span>
                  <div className='mel-gp-type-info'>
                    <span className='mel-gp-type-naam-rij'>
                      <strong>{t(meta.uk, meta.nl)}</strong>
                      {gekoppeldeBundel && (
                        <span className='mel-gp-bundel-pil'>
                          {lang === 'nl' ? gekoppeldeBundel.naamNl : gekoppeldeBundel.naamUk}
                        </span>
                      )}
                    </span>
                    <small>{t(meta.uitlegUk, meta.uitlegNl)}</small>
                  </div>

                  <div className='mel-gp-type-bediening'>
                    <label className='mel-gp-type-schakel'>
                      <input
                        id={`gp-type-toggle-${ts}`}
                        name={`gp-type-toggle-${ts}`}
                        type='checkbox'
                        data-qa-id={`gp-type-toggle-${ts}`}
                        checked={regel.groeperen}
                        disabled={voorkeuren.modus === 'uit'}
                        onChange={(e) => werkTypeRegelBij(ts, { groeperen: e.target.checked })}
                      />
                      <span>{regel.groeperen ? t('Групувати', 'Groeperen') : t('Окремо', 'Apart')}</span>
                    </label>

                    <button
                      type='button'
                      className='mel-gp-expand-knop'
                      data-qa-id={`gp-type-expand-${ts}`}
                      aria-expanded={openNu}
                      disabled={voorkeuren.modus === 'uit' || !regel.groeperen}
                      onClick={() => setUitgeklaptType(openNu ? null : ts)}
                    >
                      <SlidersHorizontal aria-hidden='true' />
                      <span>{t('Осі', 'Assen')}</span>
                      <ChevronDown className={openNu ? 'is-open' : undefined} aria-hidden='true' />
                    </button>
                  </div>
                </div>

                {openNu && regel.groeperen && voorkeuren.modus !== 'uit' && (
                  <div className='mel-gp-rij-details'>
                    <div className='mel-gp-dim-rij'>
                      <span className='mel-gp-dim-label'>{t('Групувати за:', 'Groeperen op:')}</span>
                      <div className='mel-gp-dim-chips'>
                        {GROEP_DIMENSIES.map((dim) => {
                          const aan = regel.dimensies.includes(dim);
                          return (
                            <button
                              key={dim}
                              type='button'
                              aria-pressed={aan}
                              data-qa-id={`gp-type-${ts}-dim-${dim}`}
                              className={`mel-gp-dim-chip${aan ? ' is-actief' : ''}`}
                              onClick={() => {
                                const volgende = aan
                                  ? regel.dimensies.filter((d) => d !== dim)
                                  : [...regel.dimensies, dim];
                                werkTypeRegelBij(ts, { dimensies: volgende.length > 0 ? volgende : ['dienst'] });
                              }}
                            >
                              {aan && <Check aria-hidden='true' />}
                              <span>{t(...DIMENSIE_LABELS[dim])}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className='mel-gp-venster-veld'>
                      <span>{t('Вікно:', 'Venster:')}</span>
                      <select
                        id={`gp-type-venster-${ts}`}
                        name={`gp-type-venster-${ts}`}
                        data-qa-id={`gp-type-venster-${ts}`}
                        value={regel.tijdVenster}
                        onChange={(e) =>
                          werkTypeRegelBij(ts, { tijdVenster: e.target.value as MeldingGroepTijdVenster })
                        }
                      >
                        {GROEP_TIJD_VENSTERS.map((tv) => (
                          <option key={tv} value={tv}>
                            {t(...VENSTER_LABELS[tv])}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 6. Конструктор власних об’єднаних груп */}
      <div className='mel-gp-blok'>
        <div className='mel-gp-blok-kop-rij'>
          <div className='mel-gp-blok-kop'>
            <strong>{t('Власні об’єднані групи', 'Aangepaste gecombineerde groepen')}</strong>
            <small>
              {t(
                'Об’єднайте кілька сервісів чи типів (наприклад, GitHub + Оновлення) в одну спільну картку.',
                'Voeg meerdere diensten of soorten samen (bijv. GitHub + Updates) in één gedeelde groepskaart.',
              )}
            </small>
          </div>
          <button
            type='button'
            className='mel-knop mel-knop-primair mel-gp-nieuwe-knop'
            data-qa-id='gp-nieuwe-bundel'
            onClick={openNieuweBundel}
          >
            <Layers aria-hidden='true' />
            <span>{t('+ Створити власну групу', '+ Aangepaste groep maken')}</span>
          </button>
        </div>

        {voorkeuren.aangepasteBundels.length > 0 && (
          <div className='mel-gp-bundels-lijst'>
            {voorkeuren.aangepasteBundels.map((b) => (
              <div key={b.id} className='mel-gp-bundel-kaart' data-qa-id={`gp-bundel-${b.id}`}>
                <div className='mel-gp-bundel-hoofd'>
                  <span className='mel-gp-type-tegel'>
                    {b.icoon && b.icoon !== 'systeem' && b.icoon !== 'passkey' ? (
                      <MerkLogo id={b.icoon} logo={b.icoon} naam={b.naamNl} maat={18} vorm='rond' />
                    ) : b.icoon === 'passkey' ? (
                      <KeyRound className='mel-gp-type-svg' aria-hidden='true' />
                    ) : (
                      <Layers className='mel-gp-type-svg' aria-hidden='true' />
                    )}
                  </span>
                  <div className='mel-gp-bundel-info'>
                    <strong>{lang === 'nl' ? b.naamNl : b.naamUk}</strong>
                    <div className='mel-gp-bundel-chips'>
                      {b.types.map((ts) => (
                        <span key={ts} className='mel-gp-bundel-type-chip'>
                          {t(TYPE_META[ts].uk, TYPE_META[ts].nl)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className='mel-gp-bundel-acties'>
                    <button
                      type='button'
                      className='mel-knop mel-knop-zacht'
                      data-qa-id={`gp-bewerk-bundel-${b.id}`}
                      aria-label={t('Змінити групу', 'Groep bewerken')}
                      onClick={() => openBewerkBundel(b)}
                    >
                      <Pencil aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='mel-knop mel-knop-zacht'
                      data-qa-id={`gp-verwijder-bundel-${b.id}`}
                      aria-label={t('Видалити групу', 'Groep verwijderen')}
                      onClick={() => verwijderBundel(b.id)}
                    >
                      <Trash2 aria-hidden='true' />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {bouwerOpen && (
          <div className='mel-gp-bundel-bouwer' data-qa-id='gp-bundel-bouwer'>
            <label className='mel-gp-bundel-naam-veld'>
              <span>{t('Назва спільної групи', 'Naam van de gecombineerde groep')}</span>
              <input
                id='gp-bundel-naam'
                name='gp-bundel-naam'
                type='text'
                maxLength={80}
                data-qa-id='gp-bundel-naam'
                value={bundelNaam}
                onChange={(e) => setBundelNaam(e.target.value)}
                placeholder={t('Напр.: Розробка та випуски', 'Bijv.: Ontwikkeling en releases')}
              />
            </label>

            <div className='mel-gp-dim-rij'>
              <span className='mel-gp-dim-label'>{t('Піктограма групи:', 'Groepsicoon:')}</span>
              <div className='mel-gp-dim-chips'>
                {BUNDEL_ICONEN.map((ic) => {
                  const aan = bundelIcoon === ic.id;
                  return (
                    <button
                      key={ic.id}
                      type='button'
                      aria-pressed={aan}
                      className={`mel-gp-dim-chip${aan ? ' is-actief' : ''}`}
                      onClick={() => setBundelIcoon(ic.id)}
                    >
                      {ic.id === 'passkey' ? (
                        <KeyRound aria-hidden='true' />
                      ) : ic.id !== 'systeem' ? (
                        <MerkLogo id={ic.id} logo={ic.id} naam={ic.nl} maat={14} vorm='rond' />
                      ) : (
                        <Layers aria-hidden='true' />
                      )}
                      <span>{t(ic.uk, ic.nl)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className='mel-gp-dim-rij'>
              <span className='mel-gp-dim-label'>
                {t('Оберіть сервіси й типи для об’єднання:', 'Kies diensten en soorten om te bundelen:')}
              </span>
              <div className='mel-gp-dim-chips'>
                {GROEP_TYPESLEUTELS.map((ts) => {
                  const aan = bundelTypen.includes(ts);
                  return (
                    <button
                      key={ts}
                      type='button'
                      aria-pressed={aan}
                      data-qa-id={`gp-bundel-type-${ts}`}
                      className={`mel-gp-dim-chip${aan ? ' is-actief' : ''}`}
                      onClick={() =>
                        setBundelTypen((cur) =>
                          cur.includes(ts) ? cur.filter((x) => x !== ts) : [...cur, ts],
                        )
                      }
                    >
                      {aan && <Check aria-hidden='true' />}
                      <span>{t(TYPE_META[ts].uk, TYPE_META[ts].nl)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className='mel-gp-bouwer-voet'>
              <button
                type='button'
                className='mel-knop mel-knop-primair'
                data-qa-id='gp-bundel-opslaan'
                disabled={!bundelNaam.trim() || bundelTypen.length === 0}
                onClick={slaBundelOp}
              >
                <Check aria-hidden='true' />
                <span>{t('Зберегти групу', 'Groep opslaan')}</span>
              </button>
              <button
                type='button'
                className='mel-knop mel-knop-zacht'
                onClick={() => {
                  setBouwerOpen(false);
                  setBewerkBundelId(null);
                }}
              >
                <span>{t('Скасувати', 'Annuleren')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
