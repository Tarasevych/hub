export type ApiPlatformCapability = {
  id: string;
  status: 'published' | 'planned' | 'forbidden';
  actor: 'owner-session' | 'machine-token' | 'none';
  surface: string;
  descriptionUk: string;
  descriptionNl: string;
};

export const API_PLATFORM_VERSION = 'p5-access-bus';
export const API_PLATFORM_LEES_VLAG = 'api-platform-lees-v1' as const;
export const API_PLATFORM_SCHRIJF_WEBHOOKS_VLAG = 'api-v1-schrijf-en-webhooks-v1' as const;

export const API_PAT_BASE_SCOPES = ['identity.me.read', 'mail.read', 'calendar.read', 'files.metadata.read'] as const;
export const API_PAT_V2_READ_SCOPES = [
  'notes.read',
  'tasks.read',
  'search.read',
  'crm.read',
  'memory.read',
  'afstemming.read',
  'notifications.read',
] as const;
export const API_PAT_V2_WRITE_SCOPES = [
  'tasks.write',
  'notes.write',
  'files.upload',
  'crm.write',
] as const;
export const API_PAT_FORBIDDEN_SCOPES = ['site.deploy', 'source.write', 'vault.write', 'device.command'] as const;
export type ApiPatScope =
  | typeof API_PAT_BASE_SCOPES[number]
  | typeof API_PAT_V2_READ_SCOPES[number]
  | typeof API_PAT_V2_WRITE_SCOPES[number];

export const API_PLATFORM_CAPABILITIES: ApiPlatformCapability[] = [
  { id: 'identity.session.read', status: 'published', actor: 'owner-session', surface: '/access', descriptionUk: 'Читати власний контракт доступу з сеансу власника.', descriptionNl: 'Het eigen toegangscontract lezen vanuit de eigenaarssessie.' },
  { id: 'identity.me.read', status: 'published', actor: 'machine-token', surface: '/api/v1/me', descriptionUk: 'Машинний ключ доступу читає ідентифікатор власника та власні області через GET /api/v1/me.', descriptionNl: 'Machinesleutel leest eigenaar-id en eigen scopes via GET /api/v1/me.' },
  { id: 'vault.owner.manage', status: 'published', actor: 'owner-session', surface: '/vault', descriptionUk: 'Сеанс власника зберігає, перейменовує і видаляє інтеграційні таємниці. Значення в інтерфейсі не повертається.', descriptionNl: 'Eigenaarssessie slaat integratiegeheimen op, hernoemt en verwijdert ze. De waarde keert niet terug in de interface.' },
  { id: 'connections.owner.read', status: 'published', actor: 'owner-session', surface: '/connections', descriptionUk: 'Сеанс власника читає реєстр підключень і наступний крок картки. Google — лише посилання на наявний з’єднувач.', descriptionNl: 'Eigenaarssessie leest het koppelingenregister en de volgende stap per kaart. Google is alleen een verwijzing naar de bestaande koppeling.' },
  { id: 'mail.read', status: 'published', actor: 'machine-token', surface: '/api/v1/mail/messages', descriptionUk: 'Машинне читання пошти власника у приватному просторі через GET /api/v1/mail/messages.', descriptionNl: 'Machinelezen van e-mail van de eigenaar in de privéruimte via GET /api/v1/mail/messages.' },
  { id: 'calendar.read', status: 'published', actor: 'machine-token', surface: '/api/v1/calendar/events', descriptionUk: 'Машинне читання подій календаря у приватному просторі через GET /api/v1/calendar/events.', descriptionNl: 'Machinelezen van agenda-afspraken in de privéruimte via GET /api/v1/calendar/events.' },
  { id: 'files.metadata.read', status: 'published', actor: 'machine-token', surface: '/api/v1/files/metadata', descriptionUk: 'Машинне читання метаданих файлів (без вмісту і шляхів зберігання) через GET /api/v1/files/metadata.', descriptionNl: 'Machinelezen van bestandsmetadata (zonder inhoud en opslagpaden) via GET /api/v1/files/metadata.' },
  { id: 'notes.read', status: 'planned', actor: 'machine-token', surface: '/api/v1/notes', descriptionUk: 'Машинне читання нотаток у приватному просторі через GET /api/v1/notes.', descriptionNl: 'Machinelezen van notities in de privéruimte via GET /api/v1/notes.' },
  { id: 'tasks.read', status: 'planned', actor: 'machine-token', surface: '/api/v1/tasks', descriptionUk: 'Машинне читання задач у приватному просторі через GET /api/v1/tasks.', descriptionNl: 'Machinelezen van taken in de privéruimte via GET /api/v1/tasks.' },
  { id: 'search.read', status: 'planned', actor: 'machine-token', surface: '/api/v1/search', descriptionUk: 'Машинний пошук по відкритому індексу приватного простору через GET /api/v1/search.', descriptionNl: 'Machinezoeken in de niet-DEK-index van de privéruimte via GET /api/v1/search.' },
  { id: 'crm.read', status: 'planned', actor: 'machine-token', surface: '/api/v1/crm', descriptionUk: 'Машинне читання клієнтських взаємин у приватному просторі за відкритого Сховища ключів через GET /api/v1/crm.', descriptionNl: 'Machinelezen van CRM in de privéruimte bij geopende Sleutelkluis via GET /api/v1/crm.' },
  { id: 'memory.read', status: 'planned', actor: 'machine-token', surface: '/api/v1/memory', descriptionUk: 'Машинне читання вузлів пам’яті приватного простору через GET /api/v1/memory.', descriptionNl: 'Machinelezen van geheugenknopen van de privéruimte via GET /api/v1/memory.' },
  { id: 'afstemming.read', status: 'planned', actor: 'machine-token', surface: '/api/v1/afstemming', descriptionUk: 'Машинне читання карток звірки у приватному просторі через GET /api/v1/afstemming.', descriptionNl: 'Machinelezen van afstemmingskaarten in de privéruimte via GET /api/v1/afstemming.' },
  { id: 'notifications.read', status: 'planned', actor: 'machine-token', surface: '/api/v1/notifications', descriptionUk: 'Машинне читання сповіщень приватного простору через GET /api/v1/notifications.', descriptionNl: 'Machinelezen van meldingen in de privéruimte via GET /api/v1/notifications.' },
  { id: 'tasks.write', status: 'planned', actor: 'machine-token', surface: '/api/v1/tasks', descriptionUk: 'Ідемпотентне створення задач у приватному просторі через POST /api/v1/tasks.', descriptionNl: 'Idempotent taken aanmaken in de privéruimte via POST /api/v1/tasks.' },
  { id: 'notes.write', status: 'planned', actor: 'machine-token', surface: '/api/v1/notes', descriptionUk: 'Ідемпотентне створення нотаток у приватному просторі через POST /api/v1/notes.', descriptionNl: 'Idempotent notities aanmaken in de privéruimte via POST /api/v1/notes.' },
  { id: 'files.upload', status: 'planned', actor: 'machine-token', surface: '/api/v1/files/upload', descriptionUk: 'Ідемпотентне завантаження безпечних файлів у приватному просторі через POST /api/v1/files/upload.', descriptionNl: 'Idempotent veilige bestanden uploaden in de privéruimte via POST /api/v1/files/upload.' },
  { id: 'crm.write', status: 'planned', actor: 'machine-token', surface: '/api/v1/crm', descriptionUk: 'Ідемпотентний запис у клієнтські взаємини за відкритого Сховища ключів через POST /api/v1/crm.', descriptionNl: 'Idempotent schrijven naar CRM bij geopende Sleutelkluis via POST /api/v1/crm.' },
  { id: 'site.deploy', status: 'forbidden', actor: 'none', surface: '/access', descriptionUk: 'Розгортання сайту через зовнішній програмний інтерфейс заборонено.', descriptionNl: 'Site-uitrol via externe programmaverbinding is verboden.' },
  { id: 'source.write', status: 'forbidden', actor: 'none', surface: '/access', descriptionUk: 'Запис вихідного коду через зовнішній програмний інтерфейс заборонено.', descriptionNl: 'Schrijven van broncode via externe programmaverbinding is verboden.' },
  { id: 'vault.write', status: 'forbidden', actor: 'none', surface: '/access', descriptionUk: 'Запис у сховище таємниць через машинний ключ доступу заборонено.', descriptionNl: 'Schrijven naar de geheimenkluis via een machinesleutel is verboden.' },
  { id: 'device.command', status: 'forbidden', actor: 'none', surface: '/access', descriptionUk: 'Команди розумного дому та пристроїв через зовнішній програмний інтерфейс заборонені.', descriptionNl: 'Opdrachten voor slimme woning en apparaten via externe programmaverbinding zijn verboden.' },
];

export function apiPlatformContractPayload(
  user: { id: string; email: string; role: string },
  extras: { tokenCount?: number; vaultCount?: number; vaultReady?: boolean; connectionsConfigured?: number; writeScopesEnabled?: boolean } = {},
) {
  const tokenCount = Math.max(0, Number(extras.tokenCount || 0));
  const vaultCount = Math.max(0, Number(extras.vaultCount || 0));
  const connectionsConfigured = Math.max(0, Number(extras.connectionsConfigured || 0));
  const writeScopesEnabled = Boolean(extras.writeScopesEnabled);
  const v2Scopes = new Set<string>([...API_PAT_V2_READ_SCOPES, ...API_PAT_V2_WRITE_SCOPES]);
  const capabilities = API_PLATFORM_CAPABILITIES.map((cap) => {
    if (cap.status === 'forbidden') return cap;
    if (v2Scopes.has(cap.id)) return { ...cap, status: writeScopesEnabled ? ('published' as const) : ('planned' as const) };
    return cap;
  });
  return {
    version: API_PLATFORM_VERSION,
    tokenIssuance: 'hash-only' as const,
    pinnedRuimte: 'prive' as const,
    tokenCount,
    vaultCount,
    vaultReady: Boolean(extras.vaultReady),
    vaultEnabled: true,
    connectionsEnabled: true,
    connectionsConfigured,
    createTokenEnabled: true,
    machineTokensIssued: tokenCount > 0,
    writeScopesEnabled,
    publicBasePath: '/api/v1',
    publicBasePathStatus: 'live' as const,
    actors: [
      { id: 'owner-session', status: 'active', noteUk: 'Сеанс власника в оглядачі. Створення, перегляд переліку та відкликання особистих ключів доступу виконуються лише тут.', noteNl: 'Browsersessie van de eigenaar. PAT aanmaken/lijsten/intrekken alleen hier.' },
      { id: 'machine-token', status: 'issuable', noteUk: 'Машинний ключ доступу tsv_... лише для /api/v1 у приватному просторі. Відкрите значення показується лише один раз.', noteNl: 'PAT tsv_... Bearer alleen voor /api/v1 in de privéruimte (prive). Plaintext wordt één keer getoond.' },
    ],
    capabilities,
    forbidden: capabilities.filter((item) => item.status === 'forbidden').map((item) => item.id),
    user: { id: user.id, email: user.email, role: user.role },
  };
}
