// Спільна чиста предметна модель служби «Connect для родини» (CONNECT-001, Фаза 7, P0–P1).
// Не імпортує жодних серверних модулів Node.js (node:*) і модулів прапорців, придатна для сервера та оглядача.
// Gedeeld puur domeinmodel van de dienst «Connect voor familie» (CONNECT-001, Fase 7, P0–P1).
// Importeert geen enkele Node.js-module (node:*) of vlaggenmodule; geschikt voor zowel server als browser.

export const CONNECT_FAMILIE_VLAG = 'connect-familie-v1' as const;

/** Статутна межа комісії платформи: завжди 0 базисних пунктів (0 %, вимога T36). */
export const PLATFORM_VERGOEDING_BPS = 0 as const;

/** Мінімальна кількість унікальних вузлів у регіоні перед показом окремого рядка (вимога T13). */
export const REGIO_MIN_KNOOPPUNTEN = 5 as const;

export const GI_BYTES = 1_073_741_824 as const;
export const GB_DECIMAAL_BYTES = 1_000_000_000 as const;
export const STANDAARD_FAMILIE_QUOTA_GIB = 50 as const;
export const LOKALE_PAUZE_OPSLAG_SLEUTEL = 'mr:verbinden:lokale-pauze-wachtrij:v1' as const;
export const SAMENGEVOEGD_REGIO_CODE = 'SAMENGEVOEGD_REGIO' as const;

export type ConnectRol = 'eigenaar' | 'familie' | 'gastheer' | 'sponsor' | 'operator';

export const CONNECT_ROLLEN: readonly ConnectRol[] = [
  'eigenaar',
  'familie',
  'gastheer',
  'sponsor',
  'operator',
] as const;

export function isConnectRol(waarde: unknown): waarde is ConnectRol {
  return typeof waarde === 'string' && (CONNECT_ROLLEN as readonly string[]).includes(waarde);
}

/** Служби екосистеми, доступ до яких власник родини може адресно надавати чи відкликати запрошеному родичу (Директива 7). */
export const CONNECT_BEHEERBARE_DIENSTEN = [
  'hub',
  'huis',
  'mail',
  'cloud',
  'ai',
  'github',
  'crm',
] as const;

export type ConnectBeheerbareDienst = (typeof CONNECT_BEHEERBARE_DIENSTEN)[number];

export const CONNECT_VERPLICHTE_BASIS_DIENSTEN = ['connect', 'identity'] as const;

export type ConnectToegestaneDienst =
  | (typeof CONNECT_VERPLICHTE_BASIS_DIENSTEN)[number]
  | ConnectBeheerbareDienst;

const ALLE_TOEGESTANE_FAMILIE_DIENSTEN = new Set<string>([
  ...CONNECT_VERPLICHTE_BASIS_DIENSTEN,
  ...CONNECT_BEHEERBARE_DIENSTEN,
]);

export function standaardDienstenVoorConnectRol(rol: ConnectRol): ConnectToegestaneDienst[] {
  if (rol === 'gastheer') {
    return ['connect', 'identity', 'hub', 'huis'];
  }
  return ['connect', 'identity', 'hub'];
}

export function normaliseerFamilieDiensten(
  invoer: unknown,
  rol: ConnectRol = 'familie',
  opties: { sluitConnectIn?: boolean } = {},
): ConnectToegestaneDienst[] {
  const sluitConnectIn = opties.sluitConnectIn !== false;
  const resultaat = new Set<ConnectToegestaneDienst>(['identity']);
  if (sluitConnectIn) {
    resultaat.add('connect');
  }
  if (Array.isArray(invoer)) {
    for (const item of invoer) {
      const schoon = String(item || '').trim().toLowerCase();
      if (!sluitConnectIn && schoon === 'connect') continue;
      if (ALLE_TOEGESTANE_FAMILIE_DIENSTEN.has(schoon)) {
        resultaat.add(schoon as ConnectToegestaneDienst);
      }
    }
  } else {
    for (const d of standaardDienstenVoorConnectRol(rol)) {
      if (!sluitConnectIn && d === 'connect') continue;
      resultaat.add(d);
    }
  }
  return [...resultaat];
}

export type ConnectArchitectuur = 'amd64' | 'arm64';

export type ConnectEngineCapabilities = {
  motorSoort: string;
  versie: string;
  licentie: string;
  bronUrl: string;
  architecturen: readonly ('amd64' | 'arm64')[];
  individualRevocation: boolean;
  rxTxCounters: boolean;
  verifiedOnStand: boolean;
  status: 'verified_stand' | 'candidate';
};

/**
 * Каталог кандидатів транспортних рушіїв (вимоги T22, T37).
 * Лише mtg-2.3.0 перевірений на стенді (verified_stand); решта кандидатів мають статус candidate
 * і ніколи не обіцяються людині як готова можливість.
 */
export const CONNECT_MOTOR_CATALOGUS: readonly ConnectEngineCapabilities[] = Object.freeze([
  Object.freeze({
    motorSoort: 'mtg-2.3.0',
    versie: '2.3.0',
    licentie: 'MIT',
    bronUrl: 'https://github.com/9seconds/mtg',
    architecturen: Object.freeze(['amd64', 'arm64'] as const),
    individualRevocation: true,
    rxTxCounters: true,
    verifiedOnStand: true,
    status: 'verified_stand' as const,
  }),
  Object.freeze({
    motorSoort: 'telemt-kandidaat',
    versie: '0.0.0-kandidaat',
    licentie: 'MIT',
    bronUrl: 'https://github.com/telemt/telemt',
    architecturen: Object.freeze(['amd64'] as const),
    individualRevocation: false,
    rxTxCounters: false,
    verifiedOnStand: false,
    status: 'candidate' as const,
  }),
  Object.freeze({
    motorSoort: 'shadowtls-kandidaat',
    versie: '0.0.0-kandidaat',
    licentie: 'MIT',
    bronUrl: 'https://github.com/ihciah/shadow-tls',
    architecturen: Object.freeze(['amd64', 'arm64'] as const),
    individualRevocation: false,
    rxTxCounters: false,
    verifiedOnStand: false,
    status: 'candidate' as const,
  }),
  Object.freeze({
    motorSoort: 'wireguard-relais-kandidaat',
    versie: '0.0.0-kandidaat',
    licentie: 'GPL-2.0',
    bronUrl: 'https://www.wireguard.com/',
    architecturen: Object.freeze(['amd64', 'arm64'] as const),
    individualRevocation: false,
    rxTxCounters: true,
    verifiedOnStand: false,
    status: 'candidate' as const,
  }),
]);

export function bepaalMotorCapabilities(
  motorSoort = 'mtg-2.3.0',
  opties: { gedeeldePoortModus?: boolean } = {},
): ConnectEngineCapabilities {
  const gevonden =
    CONNECT_MOTOR_CATALOGUS.find((item) => item.motorSoort === motorSoort) ?? CONNECT_MOTOR_CATALOGUS[0];
  if (gevonden.motorSoort === 'mtg-2.3.0' && opties.gedeeldePoortModus === true) {
    return {
      ...gevonden,
      individualRevocation: false,
    };
  }
  return { ...gevonden };
}

export type ConnectBesturingssysteem = 'linux' | 'win32' | 'darwin';

export type ConnectModuleDefinitie = {
  code: string;
  titelUk: string;
  titelNl: string;
  besturingssystemen: readonly ConnectBesturingssysteem[];
  architecturen: readonly ConnectArchitectuur[];
  vereistContainerMotor: boolean;
  vereistPosixRechten: boolean;
  vereistMtgBinair: boolean;
  verifiedOnStand: boolean;
  status: 'verified_stand' | 'candidate';
};

export type ConnectOmgevingProfiel = {
  platform: string;
  architectuur?: string;
  heeftContainerMotor?: boolean;
  heeftPosixRechten?: boolean;
  heeftMtgBinair?: boolean;
};

export const CONNECT_MODULEN_CATALOGUS: readonly ConnectModuleDefinitie[] = Object.freeze([
  Object.freeze({
    code: 'mtg-loopback-proces',
    titelUk: 'Ізольовані петльові слоти mtg 2.3.0 (по одному порту на пристрій)',
    titelNl: 'Geïsoleerde loopback-sloten mtg 2.3.0 (één poort per apparaat)',
    besturingssystemen: Object.freeze(['linux', 'win32', 'darwin'] as const),
    architecturen: Object.freeze(['amd64', 'arm64'] as const),
    vereistContainerMotor: false,
    vereistPosixRechten: false,
    vereistMtgBinair: true,
    verifiedOnStand: true,
    status: 'verified_stand' as const,
  }),
  Object.freeze({
    code: 'mtg-oci-container',
    titelUk: 'Контейнерний слот mtg 2.3.0 (Docker або rootless Podman)',
    titelNl: 'Containerslot mtg 2.3.0 (Docker of rootless Podman)',
    besturingssystemen: Object.freeze(['linux', 'win32', 'darwin'] as const),
    architecturen: Object.freeze(['amd64', 'arm64'] as const),
    vereistContainerMotor: true,
    vereistPosixRechten: false,
    vereistMtgBinair: false,
    verifiedOnStand: true,
    status: 'verified_stand' as const,
  }),
  Object.freeze({
    code: 'edge-posix-systemd-wachter',
    titelUk: 'Локальний системний сторож вузла Linux (POSIX 0600 + systemd)',
    titelNl: 'Lokale systeemwachter voor Linux-knooppunt (POSIX 0600 + systemd)',
    besturingssystemen: Object.freeze(['linux'] as const),
    architecturen: Object.freeze(['amd64', 'arm64'] as const),
    vereistContainerMotor: false,
    vereistPosixRechten: true,
    vereistMtgBinair: true,
    verifiedOnStand: true,
    status: 'verified_stand' as const,
  }),
  Object.freeze({
    code: 'telemt-experimenteel-relais',
    titelUk: 'Неперевірений кандидат ретранслятора telemt',
    titelNl: 'Ongeverifieerde kandidaat voor telemt-relais',
    besturingssystemen: Object.freeze(['linux'] as const),
    architecturen: Object.freeze(['amd64'] as const),
    vereistContainerMotor: true,
    vereistPosixRechten: true,
    vereistMtgBinair: false,
    verifiedOnStand: false,
    status: 'candidate' as const,
  }),
]);

export function normaliseerConnectArchitectuur(raw?: string): ConnectArchitectuur | null {
  const waarde = String(raw || '').trim().toLowerCase();
  if (waarde === 'amd64' || waarde === 'x64' || waarde === 'x86_64' || waarde === 'x86-64') return 'amd64';
  if (waarde === 'arm64' || waarde === 'aarch64') return 'arm64';
  return null;
}

/**
 * Фільтрує модулі за ОС, архітектурою, наявністю контейнерного рушія та статусом перевірки на стенді (T22, T37).
 * Непідтримуваний на поточній ОС або неперевірений кандидат ніколи не пропонується людині.
 */
export function filterOndersteundeModulen(omgeving: ConnectOmgevingProfiel): ConnectModuleDefinitie[] {
  const platform = String(omgeving?.platform || '').trim().toLowerCase();
  const arch =
    omgeving?.architectuur === undefined ? 'amd64' : normaliseerConnectArchitectuur(omgeving.architectuur);
  if (!arch) return [];
  const heeftPosix = omgeving.heeftPosixRechten ?? platform !== 'win32';
  const heeftContainer = omgeving.heeftContainerMotor === true;
  const heeftMtg = omgeving.heeftMtgBinair !== false;

  return CONNECT_MODULEN_CATALOGUS.filter((mod) => {
    if (mod.status !== 'verified_stand' || !mod.verifiedOnStand) return false;
    if (!(mod.besturingssystemen as readonly string[]).includes(platform)) return false;
    if (!mod.architecturen.includes(arch)) return false;
    if (mod.vereistPosixRechten && !heeftPosix) return false;
    if (mod.vereistContainerMotor && !heeftContainer) return false;
    if (mod.vereistMtgBinair && !heeftMtg) return false;
    return true;
  }).map((mod) => ({ ...mod }));
}

export function filterGeverifieerdeMotoren(archRaw?: string): ConnectEngineCapabilities[] {
  const arch = archRaw === undefined ? 'amd64' : normaliseerConnectArchitectuur(archRaw);
  if (!arch) return [];
  return CONNECT_MOTOR_CATALOGUS.filter(
    (motor) => motor.status === 'verified_stand' && motor.verifiedOnStand && motor.architecturen.includes(arch),
  ).map((motor) => ({ ...motor }));
}

export type ConnectVoorwaardeKnoop = {
  code: string;
  titelUk: string;
  titelNl: string;
  voorwaarden: readonly string[];
  vereisteTest: string;
};

/**
 * Суворо ациклічний граф передумов усіх 27 вимог пілоту Connect P0–P1 (T18, T20, T50).
 */
export const CONNECT_VOORWAARDEN_GRAAF: Readonly<Record<string, ConnectVoorwaardeKnoop>> = Object.freeze({
  T18: {
    code: 'T18',
    titelUk: 'Стартові ворота зупинки пілоту та перевірка відновлення',
    titelNl: 'Startpoort voor pilotstop en herstelcontrole',
    voorwaarden: Object.freeze([]),
    vereisteTest: 'TS-11',
  },
  T20: {
    code: 'T20',
    titelUk: 'Реєстр критичних ризиків із призначеним відповідальним',
    titelNl: 'Register van kritieke risico’s met aangewezen verantwoordelijke',
    voorwaarden: Object.freeze(['T18']),
    vereisteTest: 'TS-11',
  },
  T22: {
    code: 'T22',
    titelUk: 'Паспорт можливостей транспортного рушія',
    titelNl: 'Mogelijkhedenpaspoort van de transportmotor',
    voorwaarden: Object.freeze(['T18']),
    vereisteTest: 'TS-06',
  },
  T50: {
    code: 'T50',
    titelUk: 'Ациклічна таблиця передумов можливостей Connect',
    titelNl: 'Acyclische voorwaardentabel van Connect-functies',
    voorwaarden: Object.freeze(['T18']),
    vereisteTest: 'TS-11',
  },
  T21: {
    code: 'T21',
    titelUk: 'Ізольований стендовий запуск слотів без впливу на Hub',
    titelNl: 'Geïsoleerde stand-uitvoering van sloten zonder invloed op Hub',
    voorwaarden: Object.freeze(['T18', 'T22']),
    vereisteTest: 'TS-06',
  },
  T80: {
    code: 'T80',
    titelUk: 'Наскрізний відтворюваний пакет доказів і відкату',
    titelNl: 'Reproduceerbaar eind-tot-eind bewijs- en terugdraaipakket',
    voorwaarden: Object.freeze(['T18', 'T21', 'T50']),
    vereisteTest: 'TS-11',
  },
  T36: {
    code: 'T36',
    titelUk: 'Безоплатний маршрут родини з 0 % комісії платформи',
    titelNl: 'Kosteloze gezinsroute met 0 % platformvergoeding',
    voorwaarden: Object.freeze(['T18']),
    vereisteTest: 'TS-03',
  },
  T15: {
    code: 'T15',
    titelUk: 'Відсутність відкритих секретів і міжродинна ізоляція рядків',
    titelNl: 'Geen onversleutelde geheimen en rij-isolatie tussen families',
    voorwaarden: Object.freeze(['T20']),
    vereisteTest: 'TS-04',
  },
  T23: {
    code: 'T23',
    titelUk: 'Розмежування власника обладнання та господаря місця',
    titelNl: 'Scheiding tussen eigenaar van apparatuur en gastheer van locatie',
    voorwaarden: Object.freeze(['T15']),
    vereisteTest: 'TS-03',
  },
  T03: {
    code: 'T03',
    titelUk: 'Вузькі серверні ролі родини, спонсора, господаря й оператора',
    titelNl: 'Smalle serverrollen voor familie, sponsor, gastheer en operator',
    voorwaarden: Object.freeze(['T15', 'T23', 'T36']),
    vereisteTest: 'TS-03',
  },
  T02: {
    code: 'T02',
    titelUk: 'Окрема служба Connect і незалежність квоти трафіку від Хмари',
    titelNl: 'Losse dienst Connect en onafhankelijkheid van verkeersquotum ten opzichte van Cloud',
    voorwaarden: Object.freeze(['T03', 'T15']),
    vereisteTest: 'TS-12',
  },
  T58: {
    code: 'T58',
    titelUk: 'Добровільні по-рольові перемикачі згоди та вихід без видалення профілю',
    titelNl: 'Vrijwillige toestemmingsschakelaars per rol en uittreden zonder accountverwijdering',
    voorwaarden: Object.freeze(['T03', 'T36']),
    vereisteTest: 'TS-03',
  },
  T59: {
    code: 'T59',
    titelUk: 'Переносиме вивантаження даних зі структурованими строками зберігання',
    titelNl: 'Overdraagbare gegevensexport met gestructureerde bewaartermijnen',
    voorwaarden: Object.freeze(['T36', 'T58']),
    vereisteTest: 'TS-05',
  },
  T01: {
    code: 'T01',
    titelUk: 'Публічна безскриптова довідка та автономна HTML-копія до входу',
    titelNl: 'Publieke scriptloze hulppagina en offline HTML-kopie vóór aanmelding',
    voorwaarden: Object.freeze(['T02', 'T36']),
    vereisteTest: 'TS-01',
  },
  T62: {
    code: 'T62',
    titelUk: 'Незалежний вебвхід без Telegram, сімейне запрошення та ротація ключа',
    titelNl: 'Onafhankelijke webaanmelding zonder Telegram, gezinsuitnodiging en sleutelrotatie',
    voorwaarden: Object.freeze(['T01', 'T03']),
    vereisteTest: 'TS-02',
  },
  T37: {
    code: 'T37',
    titelUk: 'Фільтрація модулів за середовищем та збереження локальних файлів',
    titelNl: 'Filteren van modulen op omgeving en behoud van lokale bestanden',
    voorwaarden: Object.freeze(['T02', 'T22']),
    vereisteTest: 'TS-06',
  },
  T04: {
    code: 'T04',
    titelUk: 'Локальна пауза домашнього вузла та спливання дозволу без центрального API',
    titelNl: 'Lokale pauze van thuisknooppunt en verloop van toestemming zonder centrale API',
    voorwaarden: Object.freeze(['T15', 'T37']),
    vereisteTest: 'TS-07',
  },
  T05: {
    code: 'T05',
    titelUk: 'Поіменне відкликання одного пристрою без зупинки сусідніх',
    titelNl: 'Intrekking per benoemd apparaat zonder onderbreking van andere apparaten',
    voorwaarden: Object.freeze(['T21', 'T37', 'T62']),
    vereisteTest: 'TS-06',
  },
  T14: {
    code: 'T14',
    titelUk: 'Кабінет Connect, картка Hub та журнал причин і часу паузи UTC',
    titelNl: 'Connect-kabinet, Hub-kaart en logboek van pauzetijd en reden in UTC',
    voorwaarden: Object.freeze(['T02', 'T03', 'T04', 'T05', 'T62']),
    vereisteTest: 'TS-07',
  },
  T16: {
    code: 'T16',
    titelUk: 'Повторостійкі інтервали споживання зі стійкістю до перезапуску лічильника',
    titelNl: 'Idempotente verbruiksintervallen bestand tegen herstart van de teller',
    voorwaarden: Object.freeze(['T04']),
    vereisteTest: 'TS-08',
  },
  T49: {
    code: 'T49',
    titelUk: 'Транзакційне бронювання спільної сімейної квоти під блокуванням рядка',
    titelNl: 'Transactionele reservering van gedeeld gezinsquotum onder rijvergrendeling',
    voorwaarden: Object.freeze(['T02', 'T16']),
    vereisteTest: 'TS-09',
  },
  T63: {
    code: 'T63',
    titelUk: 'Строкові локальні частки вузлів із замороженням до звірки',
    titelNl: 'Tijdelijke lokale knooppuntaandelen met bevriezing tot afstemming',
    voorwaarden: Object.freeze(['T05', 'T16', 'T49']),
    vereisteTest: 'TS-10',
  },
  T13: {
    code: 'T13',
    titelUk: 'Зведення регіональної користі з об’єднанням малих груп (< 5 вузлів)',
    titelNl: 'Overzicht van regionaal voordeel met samenvoeging van kleine groepen (< 5 knooppunten)',
    voorwaarden: Object.freeze(['T14', 'T16']),
    vereisteTest: 'TS-10',
  },
  T29: {
    code: 'T29',
    titelUk: 'Облік одного інциденту втрати активу та окремих простоїв служб',
    titelNl: 'Registratie van één actiefverlies met afzonderlijke dienststoringen',
    voorwaarden: Object.freeze(['T20', 'T23']),
    vereisteTest: 'TS-10',
  },
  T17: {
    code: 'T17',
    titelUk: 'Автономне розгортання без жорсткої прив’язки до домену засновника',
    titelNl: 'Zelfstandige installatie zonder vaste koppeling aan het oprichtersdomein',
    voorwaarden: Object.freeze(['T15', 'T37', 'T58']),
    vereisteTest: 'TS-02',
  },
  T48: {
    code: 'T48',
    titelUk: 'Життєвий цикл шаблону з вивантаженням та каскадним відкликанням доступів',
    titelNl: 'Levenscyclus van sjabloon met export en trapsgewijze intrekking van toegangen',
    voorwaarden: Object.freeze(['T17', 'T22', 'T37', 'T59']),
    vereisteTest: 'TS-11',
  },
  T61: {
    code: 'T61',
    titelUk: 'Передача зміни новому оператору зі звіркою балансу квот',
    titelNl: 'Overdracht van dienst aan nieuwe operator met controle van quotumbalans',
    voorwaarden: Object.freeze(['T17', 'T18', 'T49', 'T50', 'T80']),
    vereisteTest: 'TS-11',
  },
});

export function isVoorwaardenGraafAcyclisch(): boolean {
  const staat = new Map<string, 1 | 2>();
  const bezoek = (code: string): boolean => {
    const huidig = staat.get(code);
    if (huidig === 1) return false;
    if (huidig === 2) return true;
    staat.set(code, 1);
    const knoop = CONNECT_VOORWAARDEN_GRAAF[code];
    if (!knoop) return false;
    for (const req of knoop.voorwaarden) {
      if (!CONNECT_VOORWAARDEN_GRAAF[req] || !bezoek(req)) return false;
    }
    staat.set(code, 2);
    return true;
  };
  return Object.keys(CONNECT_VOORWAARDEN_GRAAF).every(bezoek);
}

export type ConnectPoortOfRisicoInvoer = {
  soort: 'herstel_poort' | 'risico' | 'sjabloon' | string;
  code: string;
  titel?: string;
  verantwoordelijke?: string | null;
  status: 'open' | 'gesloten' | 'actief' | 'uitgeschakeld' | string;
};

export type ConnectVoorwaardenInvoer = {
  poorten?: readonly ConnectPoortOfRisicoInvoer[];
  actieveFuncties?: Readonly<Record<string, boolean>>;
  voltooideVoorwaarden?: readonly string[];
};

export type ConnectVoorwaardenBesluit = {
  besluit: 'doorgaan' | 'stop';
  geblokkeerd: boolean;
  foutCode: 'RECOVERY_GATE_OPEN' | 'RISK_OWNER_REQUIRED' | 'PREREQUISITE_MISSING' | null;
  verantwoordelijke: string;
  vereisteTest: string | null;
  geblokkeerdeCode: string | null;
  ontbrekendeVoorwaarde: string | null;
  redenUk: string;
  redenNl: string;
};

/**
 * Перевіряє ворота зупинки пілоту, призначення відповідальних за ризики та передумови функцій (T18, T20, T50).
 */
export function controleerConnectVoorwaarden(invoer: ConnectVoorwaardenInvoer = {}): ConnectVoorwaardenBesluit {
  const poorten = Array.isArray(invoer.poorten) ? invoer.poorten : [];

  for (const item of poorten) {
    if (item.soort === 'risico' && item.status !== 'uitgeschakeld' && item.status !== 'gesloten') {
      const eigenaar = String(item.verantwoordelijke || '').trim();
      if (!eigenaar) {
        return {
          besluit: 'stop',
          geblokkeerd: true,
          foutCode: 'RISK_OWNER_REQUIRED',
          verantwoordelijke: '',
          vereisteTest: 'TS-11',
          geblokkeerdeCode: item.code,
          ontbrekendeVoorwaarde: null,
          redenUk: `Критичний ризик «${item.code}» не має призначеного відповідального — запуск заблоковано.`,
          redenNl: `Kritiek risico «${item.code}» heeft geen aangewezen verantwoordelijke — start geblokkeerd.`,
        };
      }
    }
  }

  for (const item of poorten) {
    if (item.soort === 'herstel_poort' && item.status === 'open') {
      const verantwoordelijke = String(item.verantwoordelijke || '').trim() || 'eigenaar';
      return {
        besluit: 'stop',
        geblokkeerd: true,
        foutCode: 'RECOVERY_GATE_OPEN',
        verantwoordelijke,
        vereisteTest: 'TS-11',
        geblokkeerdeCode: item.code,
        ontbrekendeVoorwaarde: null,
        redenUk: `Відкрито критичну перевірку відновлення «${item.code}» (відповідальний: ${verantwoordelijke}) — діє стан «стоп».`,
        redenNl: `Kritieke herstelpoort «${item.code}» staat open (verantwoordelijke: ${verantwoordelijke}) — status «stop» actief.`,
      };
    }
  }

  if (invoer.actieveFuncties && typeof invoer.actieveFuncties === 'object') {
    const voltooidSet = invoer.voltooideVoorwaarden ? new Set(invoer.voltooideVoorwaarden) : null;
    for (const [functieCode, actief] of Object.entries(invoer.actieveFuncties)) {
      if (!actief) continue;
      const knoop = CONNECT_VOORWAARDEN_GRAAF[functieCode];
      if (!knoop) continue;
      for (const vereist of knoop.voorwaarden) {
        const voldaan = voltooidSet
          ? voltooidSet.has(vereist)
          : invoer.actieveFuncties[vereist] === true;
        if (!voldaan) {
          const vereistKnoop = CONNECT_VOORWAARDEN_GRAAF[vereist];
          const vereisteTest = vereistKnoop?.vereisteTest || knoop.vereisteTest;
          return {
            besluit: 'stop',
            geblokkeerd: true,
            foutCode: 'PREREQUISITE_MISSING',
            verantwoordelijke: '',
            vereisteTest,
            geblokkeerdeCode: functieCode,
            ontbrekendeVoorwaarde: vereist,
            redenUk: `Можливість «${functieCode}» заблокована: не виконано передумову «${vereist}» (потрібне випробування ${vereisteTest}).`,
            redenNl: `Functie «${functieCode}» is geblokkeerd: voorwaarde «${vereist}» ontbreekt (vereiste toets ${vereisteTest}).`,
          };
        }
      }
    }
  }

  return {
    besluit: 'doorgaan',
    geblokkeerd: false,
    foutCode: null,
    verantwoordelijke: '',
    vereisteTest: null,
    geblokkeerdeCode: null,
    ontbrekendeVoorwaarde: null,
    redenUk: 'Усі перевірені ворота готовності та передумови пілоту виконано.',
    redenNl: 'Aan alle gecontroleerde gereedheidspoorten en voorwaarden van de pilot is voldaan.',
  };
}

export type VerkeerLaagEenheden = {
  bytes: number;
  gib: number;
  gb: number;
};

export type DrieLagenVerkeerOverzicht = {
  klant: VerkeerLaagEenheden;
  wanKnooppunt: VerkeerLaagEenheden & { bron: 'gemeten' | 'geschat_tweezijdig' };
  providerRaming: VerkeerLaagEenheden & {
    opmerkingUk: string;
    opmerkingNl: string;
  };
  wan: VerkeerLaagEenheden & { bron: 'gemeten' | 'geschat_tweezijdig' };
  isp: VerkeerLaagEenheden & {
    opmerkingUk: string;
    opmerkingNl: string;
  };
  garanties: {
    inkomstenGegarandeerd: false;
    anonimiteitGegarandeerd: false;
    volledigeBeschikbaarheidGegarandeerd: false;
  };
};

const afrondenVier = (waarde: number): number => Math.round(waarde * 10_000) / 10_000;

const veiligeBytes = (waarde: unknown): number => {
  const n = Number(waarde);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.trunc(n);
};

/**
 * Узгоджений перерахунок трьох рівнів трафіку (клієнт / двосторонній WAN RX+TX вузла / орієнтир лінії провайдера)
 * у точних байтах, двійкових GiB (2^30) та десяткових GB (10^9) без гарантій доходу, анонімності чи 100 % доступності.
 */
export function rekenVerkeerDrieLagen(klantBytes: number, wanBytes?: number): DrieLagenVerkeerOverzicht {
  const kBytes = veiligeBytes(klantBytes);
  const heeftGemetenWan = wanBytes !== undefined && wanBytes !== null && Number.isFinite(Number(wanBytes));
  const wBytes = heeftGemetenWan ? veiligeBytes(wanBytes) : Math.round(kBytes * 2.05);

  const wanLaag = {
    bytes: wBytes,
    gib: afrondenVier(wBytes / GI_BYTES),
    gb: afrondenVier(wBytes / GB_DECIMAAL_BYTES),
    bron: (heeftGemetenWan ? 'gemeten' : 'geschat_tweezijdig') as 'gemeten' | 'geschat_tweezijdig',
  };
  const ispLaag = {
    bytes: wBytes,
    gib: afrondenVier(wBytes / GI_BYTES),
    gb: afrondenVier(wBytes / GB_DECIMAAL_BYTES),
    opmerkingUk:
      'Орієнтир трафіку лінії провайдера (1 GiB = 1 073 741 824 байти; 1 GB = 1 000 000 000 байтів). Служба не є платіжним рахунком і не гарантує доходу, анонімності чи 100 % доступності.',
    opmerkingNl:
      'Indicatie voor de internetlijn van de provider (1 GiB = 1 073 741 824 bytes; 1 GB = 1 000 000 000 bytes). Dit overzicht is geen factuur en biedt geen garantie op inkomsten, anonimiteit of 100 % beschikbaarheid.',
  };

  return {
    klant: {
      bytes: kBytes,
      gib: afrondenVier(kBytes / GI_BYTES),
      gb: afrondenVier(kBytes / GB_DECIMAAL_BYTES),
    },
    wanKnooppunt: wanLaag,
    providerRaming: ispLaag,
    wan: wanLaag,
    isp: ispLaag,
    garanties: {
      inkomstenGegarandeerd: false,
      anonimiteitGegarandeerd: false,
      volledigeBeschikbaarheidGegarandeerd: false,
    },
  };
}

export type RegioIntervalRij = {
  regioCode?: string | null;
  knooppuntId: string;
  klantBytes?: number | null;
  rxBytes?: number | null;
  txBytes?: number | null;
  wanBytes?: number | null;
};

export type RegioVoordeelGroep = {
  regioCode: string;
  labelUk: string;
  labelNl: string;
  samengevoegd: boolean;
  uniekeKnooppunten: number;
  knooppuntenAantal: number;
  klantBytes: number;
  wanBytes: number;
  klantGib: number;
  wanGib: number;
  oorspronkelijkeRegios: string[];
};

export type RegioVoordeelOverzicht = {
  status: 'geen_gegevens' | 'beschikbaar';
  drempelKnooppunten: number;
  groepen: RegioVoordeelGroep[];
  totaalKlantBytes: number | null;
  totaalWanBytes: number | null;
};

/**
 * Агрегація регіональної користі трафіку з порогом k >= 5 вузлів (T13).
 * На порожній вибірці повертає status: 'geen_gegevens' та null замість вигаданих нулів!
 */
export function aggregeerRegioVoordeel(rijen: readonly RegioIntervalRij[] | null | undefined): RegioVoordeelOverzicht {
  if (!Array.isArray(rijen) || rijen.length === 0) {
    return {
      status: 'geen_gegevens',
      drempelKnooppunten: REGIO_MIN_KNOOPPUNTEN,
      groepen: [],
      totaalKlantBytes: null,
      totaalWanBytes: null,
    };
  }

  const perRegio = new Map<
    string,
    { knooppunten: Set<string>; klantBytes: number; wanBytes: number }
  >();

  let totaalKlant = 0;
  let totaalWan = 0;
  let geldigeRijen = 0;

  for (const rij of rijen) {
    const knooppunt = String(rij?.knooppuntId || '').trim();
    if (!knooppunt) continue;
    geldigeRijen += 1;
    const ruweRegio = String(rij?.regioCode || 'ONBEKEND').trim().toUpperCase();
    const regio = /^[A-Z0-9_-]{2,32}$/.test(ruweRegio) ? ruweRegio : 'ONBEKEND';
    const klant = veiligeBytes(rij.klantBytes);
    const wan =
      rij.wanBytes !== undefined && rij.wanBytes !== null
        ? veiligeBytes(rij.wanBytes)
        : veiligeBytes(rij.rxBytes) + veiligeBytes(rij.txBytes);

    let emmer = perRegio.get(regio);
    if (!emmer) {
      emmer = { knooppunten: new Set<string>(), klantBytes: 0, wanBytes: 0 };
      perRegio.set(regio, emmer);
    }
    emmer.knooppunten.add(knooppunt);
    emmer.klantBytes += klant;
    emmer.wanBytes += wan;
    totaalKlant += klant;
    totaalWan += wan;
  }

  if (geldigeRijen === 0) {
    return {
      status: 'geen_gegevens',
      drempelKnooppunten: REGIO_MIN_KNOOPPUNTEN,
      groepen: [],
      totaalKlantBytes: null,
      totaalWanBytes: null,
    };
  }

  const groepen: RegioVoordeelGroep[] = [];
  const samengevoegdKnooppunten = new Set<string>();
  let samengevoegdKlant = 0;
  let samengevoegdWan = 0;
  const samengevoegdeRegios: string[] = [];

  for (const [regio, emmer] of [...perRegio.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (emmer.knooppunten.size >= REGIO_MIN_KNOOPPUNTEN) {
      groepen.push({
        regioCode: regio,
        labelUk: `Регіон ${regio}`,
        labelNl: `Regio ${regio}`,
        samengevoegd: false,
        uniekeKnooppunten: emmer.knooppunten.size,
        knooppuntenAantal: emmer.knooppunten.size,
        klantBytes: emmer.klantBytes,
        wanBytes: emmer.wanBytes,
        klantGib: afrondenVier(emmer.klantBytes / GI_BYTES),
        wanGib: afrondenVier(emmer.wanBytes / GI_BYTES),
        oorspronkelijkeRegios: [regio],
      });
    } else {
      samengevoegdeRegios.push(regio);
      samengevoegdKlant += emmer.klantBytes;
      samengevoegdWan += emmer.wanBytes;
      for (const k of emmer.knooppunten) samengevoegdKnooppunten.add(k);
    }
  }

  if (samengevoegdeRegios.length > 0) {
    groepen.push({
      regioCode: SAMENGEVOEGD_REGIO_CODE,
      labelUk: 'Об’єднаний регіон (< 5 вузлів)',
      labelNl: 'Samengevoegde regio (< 5 knooppunten)',
      samengevoegd: true,
      uniekeKnooppunten: samengevoegdKnooppunten.size,
      knooppuntenAantal: samengevoegdKnooppunten.size,
      klantBytes: samengevoegdKlant,
      wanBytes: samengevoegdWan,
      klantGib: afrondenVier(samengevoegdKlant / GI_BYTES),
      wanGib: afrondenVier(samengevoegdWan / GI_BYTES),
      oorspronkelijkeRegios: samengevoegdeRegios,
    });
  }

  return {
    status: 'beschikbaar',
    drempelKnooppunten: REGIO_MIN_KNOOPPUNTEN,
    groepen,
    totaalKlantBytes: totaalKlant,
    totaalWanBytes: totaalWan,
  };
}

export type GenormaliseerdePeriode = {
  sleutel: string;
  startIso: string;
  eindIso: string;
};

const PERIODE_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function huidigPeriodeSleutel(nu: Date = new Date()): string {
  const jaar = nu.getUTCFullYear();
  const maand = String(nu.getUTCMonth() + 1).padStart(2, '0');
  return `${jaar}-${maand}`;
}

export function isGeldigePeriodeSleutel(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const m = PERIODE_RE.exec(raw.trim());
  if (!m) return false;
  const jaar = Number(m[1]);
  return jaar >= 2020 && jaar <= 2100;
}

export function normaliseerPeriodeSleutel(raw?: unknown, nu: Date = new Date()): GenormaliseerdePeriode {
  const kandidaat = typeof raw === 'string' ? raw.trim() : '';
  const sleutel = isGeldigePeriodeSleutel(kandidaat) ? kandidaat : huidigPeriodeSleutel(nu);
  const m = PERIODE_RE.exec(sleutel)!;
  const jaar = Number(m[1]);
  const maandIndex = Number(m[2]) - 1;
  const startUtc = new Date(Date.UTC(jaar, maandIndex, 1, 0, 0, 0, 0));
  const eindUtc = new Date(Date.UTC(jaar, maandIndex + 1, 1, 0, 0, 0, 0));
  return {
    sleutel,
    startIso: startUtc.toISOString(),
    eindIso: eindUtc.toISOString(),
  };
}

// =========================================================================
// Канонічні контракти відповідей API Connect між сервером та інтерфейсом
// =========================================================================

export type QuotaToestand = 'geen_gegevens' | 'beschikbaar' | 'uitgeput';

export type ConnectToegangWeergave = {
  id: string;
  userId?: string;
  apparaatNaam: string;
  motorSoort: string;
  slotPoort: number | null;
  metriekPoort: number | null;
  slotTcpOpen?: boolean;
  knooppuntBereik?: 'publiek' | 'lokaal_loopback';
  publiekHost?: string | null;
  publiekPoort?: number | null;
  status: 'wacht_op_bevestiging' | 'actief' | 'ingetrokken';
  rotatieVolgnummer: number;
  ingetrokkenOp: string | null;
  ingetrokkenReden: string;
  aangemaaktOp: string | null;
};

export type ConnectLidWeergave = {
  id: string;
  userId: string;
  rol: ConnectRol;
  status: 'uitgenodigd' | 'actief' | 'uitgetreden' | 'ingetrokken';
  uitnodigingEmail: string;
  toestemmingSpiegel: boolean;
  toestemmingRelais: boolean;
  toestemmingBetaald: boolean;
  toegestaneDiensten: ConnectToegestaneDienst[];
  platformVergoedingBps: number;
  lijnLimietBytes: number;
  aangemaaktOp: string | null;
};

export type ConnectQuotaWeergave = {
  periodeSleutel: string;
  periodeStart: string | null;
  periodeEind: string | null;
  limietBytes: number;
  gereserveerdBytes: number;
  verbruiktBytes: number;
  beschikbaarBytes: number;
  klantBytes: number;
  wanBytes: number;
  ispBytes: number;
};

export type ConnectRegioGroepWeergave = {
  regioCode: string;
  knooppuntenAantal: number;
  klantBytes: number;
  wanBytes: number;
  samengevoegd: boolean;
};

export type ConnectPauzeWeergave = {
  id: string;
  knooppuntId: string;
  gepauzeerdOpUtc: string;
  hervatOpUtc: string | null;
  reden: string;
  thuisVoorrangActief: boolean;
  bronGebeurtenisId: string;
};

export type ConnectActiefWeergave = {
  id: string;
  naam: string;
  serieCode: string;
  eigenaarUserId: string;
  gastheerUserId: string;
  betalerUserId: string;
  operatorUserId: string;
  status: 'actief' | 'gepauzeerd' | 'verloren' | 'ingetrokken';
  verliesGemeldOp: string | null;
  verliesReden: string;
};

export type ConnectIncidentWeergave = {
  id: string;
  actiefId: string;
  titel: string;
  actiefVerlies: boolean;
  dienstStoringen: Array<{ dienst: string; startUtc: string; eindUtc: string; omschrijving: string }>;
  aangemaaktOp: string | null;
};

export type ConnectPoortWeergave = {
  id: string;
  soort: 'herstel_poort' | 'risico' | 'sjabloon';
  code: string;
  titel: string;
  verantwoordelijke: string;
  status: string;
  limietTekst: string;
};

export type ConnectLeaseWeergave = {
  id: string;
  knooppuntId: string;
  leaseSleutel: string;
  leaseBytes: number;
  verbruiktBytes: number;
  status: 'actief' | 'bevroren' | 'afgestemd';
  verlooptOp: string | null;
};

export type ConnectOverzichtWeergave = {
  rol: ConnectRol;
  familieEigenaarId: string;
  periodeSleutel: string;
  laatstAfgestemdOp: string | null;
  knooppuntVerbonden: boolean;
  knooppuntId: string;
  knooppuntGepauzeerd: boolean;
  thuisVoorrangActief: boolean;
  motor: {
    motorSoort: string;
    versie: string;
    individualRevocation: boolean;
    rxTxCounters: boolean;
    verifiedOnStand: boolean;
  };
  voorwaarden: {
    besluit: 'ok' | 'stop';
    geblokkeerd: boolean;
    verantwoordelijke: string;
    vereisteTest: string;
    foutCode: string;
  };
  quotaStatus: QuotaToestand;
  quota: ConnectQuotaWeergave | null;
  regioVoordeel: {
    status: 'geen_gegevens' | 'ok';
    groepen: ConnectRegioGroepWeergave[];
  };
  sponsorLijnLimietBytes: number | null;
  platformVergoedingBps: number;
  toestemming: {
    spiegel: boolean;
    relais: boolean;
    betaald: boolean;
  };
  toegangen: ConnectToegangWeergave[];
  familieLeden: ConnectLidWeergave[];
  pauzes: ConnectPauzeWeergave[];
  actieven: ConnectActiefWeergave[];
  incidenten: ConnectIncidentWeergave[];
  poorten: ConnectPoortWeergave[];
  leases: ConnectLeaseWeergave[];
};

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function leesConnectOverzichtAntwoord(
  data: unknown,
  fallbackPeriode: string,
  gebruiker: { id: string; role?: string },
): ConnectOverzichtWeergave {
  const r = rec(data);
  const rol: ConnectRol = isConnectRol(r.rol)
    ? r.rol
    : gebruiker.role === 'owner'
      ? 'eigenaar'
      : 'familie';
  const periodeKandidaat = String(r.periodeSleutel || rec(r.periode).sleutel || '');
  const periodeSleutel = isGeldigePeriodeSleutel(periodeKandidaat) ? periodeKandidaat : fallbackPeriode;

  const ap = rec(r.actievePauze);
  const heeftActievePauze = Boolean(r.actievePauze && typeof r.actievePauze === 'object' && ap.actief !== false);
  const m = rec(r.motor ?? r.capabilities);
  const vw = rec(r.voorwaarden);
  const geblokkeerd = Boolean(vw.geblokkeerd || vw.besluit === 'stop');

  let quota: ConnectQuotaWeergave | null = null;
  let quotaStatus: QuotaToestand = 'geen_gegevens';
  if (r.quota && typeof r.quota === 'object' && r.quotaStatus !== 'geen_gegevens') {
    const q = rec(r.quota);
    const limietBytes = veiligeBytes(q.limietBytes);
    const gereserveerdBytes = veiligeBytes(q.gereserveerdBytes);
    const verbruiktBytes = veiligeBytes(q.verbruiktBytes);
    const beschikbaarBytes =
      q.beschikbaarBytes !== undefined && q.beschikbaarBytes !== null
        ? veiligeBytes(q.beschikbaarBytes)
        : Math.max(0, limietBytes - gereserveerdBytes - verbruiktBytes);
    const klantBytes = veiligeBytes(q.klantBytes ?? verbruiktBytes);
    const wanBytes = veiligeBytes(
      q.wanBytes ?? (klantBytes > 0 ? Math.round(klantBytes * 2.05) : verbruiktBytes),
    );
    const ispBytes = veiligeBytes(q.ispBytes ?? wanBytes);
    quota = {
      periodeSleutel: String(q.periodeSleutel || periodeSleutel),
      periodeStart: q.periodeStart ? String(q.periodeStart) : null,
      periodeEind: q.periodeEind ? String(q.periodeEind) : null,
      limietBytes,
      gereserveerdBytes,
      verbruiktBytes,
      beschikbaarBytes,
      klantBytes,
      wanBytes,
      ispBytes,
    };
    quotaStatus = r.quotaStatus === 'uitgeput' || beschikbaarBytes <= 0 ? 'uitgeput' : 'beschikbaar';
  }

  const rv = rec(r.regioVoordeel);
  const ruweGroepen = Array.isArray(rv.groepen) ? rv.groepen : [];
  const groepen: ConnectRegioGroepWeergave[] = ruweGroepen.map((g) => {
    const go = rec(g);
    const regioCode = String(go.regioCode || 'ONBEKEND');
    const knooppuntenAantal = veiligeBytes(go.uniekeKnooppunten ?? go.knooppuntenAantal);
    return {
      regioCode,
      knooppuntenAantal,
      klantBytes: veiligeBytes(go.klantBytes),
      wanBytes: veiligeBytes(go.wanBytes),
      samengevoegd: Boolean(
        go.samengevoegd || regioCode === SAMENGEVOEGD_REGIO_CODE || (knooppuntenAantal > 0 && knooppuntenAantal < REGIO_MIN_KNOOPPUNTEN),
      ),
    };
  });

  const ruweToegangen = Array.isArray(r.toegangen) ? r.toegangen : [];
  const toegangen: ConnectToegangWeergave[] =
    rol === 'sponsor'
      ? []
      : ruweToegangen.map((item) => {
          const it = rec(item);
          const st = String(it.status || 'wacht_op_bevestiging');
          return {
            id: String(it.id || ''),
            userId: it.userId ? String(it.userId) : undefined,
            apparaatNaam: String(it.apparaatNaam || ''),
            motorSoort: String(it.motorSoort || 'mtg-2.3.0'),
            slotPoort: it.slotPoort !== null && it.slotPoort !== undefined ? Number(it.slotPoort) : null,
            metriekPoort: it.metriekPoort !== null && it.metriekPoort !== undefined ? Number(it.metriekPoort) : null,
            slotTcpOpen: Boolean(it.slotTcpOpen),
            knooppuntBereik: it.knooppuntBereik === 'publiek' ? 'publiek' : 'lokaal_loopback',
            publiekHost: it.publiekHost ? String(it.publiekHost) : null,
            publiekPoort: it.publiekPoort !== null && it.publiekPoort !== undefined ? Number(it.publiekPoort) : null,
            status:
              st === 'actief' || st === 'ingetrokken' || st === 'wacht_op_bevestiging'
                ? st
                : 'wacht_op_bevestiging',
            rotatieVolgnummer: Math.max(1, veiligeBytes(it.rotatieVolgnummer) || 1),
            ingetrokkenOp: it.ingetrokkenOp ? String(it.ingetrokkenOp) : null,
            ingetrokkenReden: String(it.ingetrokkenReden || ''),
            aangemaaktOp: it.aangemaaktOp ? String(it.aangemaaktOp) : null,
          };
        });

  const ruweLeden = Array.isArray(r.leden) ? r.leden : Array.isArray(r.familieLeden) ? r.familieLeden : [];
  const familieLeden: ConnectLidWeergave[] = ruweLeden.map((item) => {
    const it = rec(item);
    const lidRol: ConnectRol = isConnectRol(it.rol) ? it.rol : 'familie';
    const st = String(it.status || 'actief');
    const itTs = rec(it.toestemming);
    return {
      id: String(it.id || ''),
      userId: String(it.userId || ''),
      rol: lidRol,
      status: st === 'uitgenodigd' || st === 'actief' || st === 'uitgetreden' || st === 'ingetrokken' ? st : 'actief',
      uitnodigingEmail: String(it.uitnodigingEmail || ''),
      toestemmingSpiegel: Boolean(itTs.spiegel ?? it.toestemmingSpiegel),
      toestemmingRelais: Boolean(itTs.relais ?? it.toestemmingRelais),
      toestemmingBetaald: Boolean(itTs.betaald ?? it.toestemmingBetaald),
      toegestaneDiensten: normaliseerFamilieDiensten(it.toegestaneDiensten, lidRol),
      platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
      lijnLimietBytes: veiligeBytes(it.lijnLimietBytes),
      aangemaaktOp: it.aangemaaktOp ? String(it.aangemaaktOp) : null,
    };
  });

  const mijnLid = familieLeden.find((l) => l.userId === gebruiker.id);
  const tsObj = rec(r.toestemming ?? r.mijnToestemming);
  const ruwePauzes = Array.isArray(r.pauzes) ? r.pauzes : [];
  const ruweActieven = Array.isArray(r.actieven) ? r.actieven : [];
  const ruweIncidenten = Array.isArray(r.incidenten) ? r.incidenten : [];
  const ruwePoorten = Array.isArray(r.poorten) ? r.poorten : [];
  const ruweLeases = Array.isArray(r.leases) ? r.leases : [];

  return {
    rol,
    familieEigenaarId: String(r.familieEigenaarId || gebruiker.id),
    periodeSleutel,
    laatstAfgestemdOp: r.laatsteAfstemmingOp || r.laatstAfgestemdOp ? String(r.laatsteAfstemmingOp || r.laatstAfgestemdOp) : null,
    knooppuntVerbonden: r.knooppuntVerbonden === true,
    knooppuntId: String(r.knooppuntId || ap.knooppuntId || ''),
    knooppuntGepauzeerd: Boolean(heeftActievePauze || r.knooppuntGepauzeerd),
    thuisVoorrangActief: Boolean((heeftActievePauze ? ap.thuisVoorrangActief : undefined) ?? r.thuisVoorrangActief),
    motor: {
      motorSoort: String(m.motorSoort || 'mtg-2.3.0'),
      versie: String(m.versie || '2.3.0'),
      individualRevocation: m.individualRevocation !== false && r.gedeeldePoortModus !== true,
      rxTxCounters: m.rxTxCounters !== false,
      verifiedOnStand: m.verifiedOnStand !== false,
    },
    voorwaarden: {
      besluit: vw.besluit === 'stop' || geblokkeerd ? 'stop' : 'ok',
      geblokkeerd,
      verantwoordelijke: String(vw.verantwoordelijke || ''),
      vereisteTest: String(vw.vereisteTest || ''),
      foutCode: String(vw.foutCode || ''),
    },
    quotaStatus,
    quota,
    regioVoordeel: {
      status: groepen.length > 0 && rv.status !== 'geen_gegevens' ? 'ok' : 'geen_gegevens',
      groepen,
    },
    sponsorLijnLimietBytes:
      r.lijnLimietBytes !== undefined && r.lijnLimietBytes !== null
        ? veiligeBytes(r.lijnLimietBytes)
        : mijnLid
          ? mijnLid.lijnLimietBytes
          : null,
    platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
    toestemming: {
      spiegel: Boolean(tsObj.spiegel ?? mijnLid?.toestemmingSpiegel),
      relais: Boolean(tsObj.relais ?? mijnLid?.toestemmingRelais),
      betaald: Boolean(tsObj.betaald ?? mijnLid?.toestemmingBetaald),
    },
    toegangen,
    familieLeden,
    pauzes: ruwePauzes.map((item) => {
      const it = rec(item);
      return {
        id: String(it.id || it.bronGebeurtenisId || ''),
        knooppuntId: String(it.knooppuntId || ''),
        gepauzeerdOpUtc: String(it.gepauzeerdOpUtc || ''),
        hervatOpUtc: it.hervatOpUtc ? String(it.hervatOpUtc) : null,
        reden: String(it.reden || ''),
        thuisVoorrangActief: Boolean(it.thuisVoorrangActief),
        bronGebeurtenisId: String(it.bronGebeurtenisId || ''),
      };
    }),
    actieven:
      rol === 'sponsor'
        ? []
        : ruweActieven.map((item) => {
            const it = rec(item);
            const st = String(it.status || 'actief');
            return {
              id: String(it.id || ''),
              naam: String(it.naam || ''),
              serieCode: String(it.serieCode || ''),
              eigenaarUserId: String(it.eigenaarUserId || ''),
              gastheerUserId: String(it.gastheerUserId || ''),
              betalerUserId: String(it.betalerUserId || ''),
              operatorUserId: String(it.operatorUserId || ''),
              status: st === 'actief' || st === 'gepauzeerd' || st === 'verloren' || st === 'ingetrokken' ? st : 'actief',
              verliesGemeldOp: it.verliesGemeldOp ? String(it.verliesGemeldOp) : null,
              verliesReden: String(it.verliesReden || ''),
            };
          }),
    incidenten: ruweIncidenten.map((item) => {
      const it = rec(item);
      const stLijst = Array.isArray(it.dienstStoringen) ? it.dienstStoringen : [];
      return {
        id: String(it.id || ''),
        actiefId: String(it.actiefId || ''),
        titel: String(it.titel || ''),
        actiefVerlies: Boolean(it.actiefVerlies),
        dienstStoringen: stLijst.map((st) => {
          const so = rec(st);
          return {
            dienst: String(so.dienst || 'connect'),
            startUtc: String(so.startUtc || ''),
            eindUtc: String(so.eindUtc || ''),
            omschrijving: String(so.omschrijving || ''),
          };
        }),
        aangemaaktOp: it.aangemaaktOp ? String(it.aangemaaktOp) : null,
      };
    }),
    poorten: ruwePoorten.map((item) => {
      const it = rec(item);
      const soortRuw = String(it.soort || 'risico');
      return {
        id: String(it.id || it.code || ''),
        soort: soortRuw === 'herstel_poort' || soortRuw === 'sjabloon' ? soortRuw : 'risico',
        code: String(it.code || ''),
        titel: String(it.titel || ''),
        verantwoordelijke: String(it.verantwoordelijke || ''),
        status: String(it.status || 'open'),
        limietTekst: String(it.limietTekst || ''),
      };
    }),
    leases: ruweLeases.map((item) => {
      const it = rec(item);
      const st = String(it.status || 'actief');
      return {
        id: String(it.id || it.leaseSleutel || ''),
        knooppuntId: String(it.knooppuntId || ''),
        leaseSleutel: String(it.leaseSleutel || ''),
        leaseBytes: veiligeBytes(it.leaseBytes),
        verbruiktBytes: veiligeBytes(it.verbruiktBytes),
        status: st === 'bevroren' || st === 'afgestemd' ? st : 'actief',
        verlooptOp: it.verlooptOp ? String(it.verlooptOp) : null,
      };
    }),
  };
}
