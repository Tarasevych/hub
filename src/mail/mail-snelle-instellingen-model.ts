import type { BijlageMaat } from '../../shared/bijlage-voorbeeld-maat';
import type { MailActieId } from '../../shared/mail-acties';
import type { MailKanaalPaspoort } from '../../shared/mail-aanbieder-grenzen';
import type { CognitiveDensity } from '../CognitiefContext';
import { defaultMailDensityProfiles, type MailDensityProfiles } from '../mail-dichtheid-profiel';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import type { MailSleepPayload } from './mail-groepen-werkruimte-staat';

export type MailInboxType = 'default' | 'important' | 'unread' | 'starred' | 'priority' | 'multiple';
export type MailReadingPane = 'none' | 'right' | 'below';
export type MailMultipleSection = 'unread' | 'important' | 'starred' | 'rest';

export const mailInboxPriorityIds = [
  'unread',
  'starred',
  'important',
  'importantPeople',
  'people',
  'importantSystem',
  'system',
  'snoozed',
] as const;
export type MailInboxPriorityId = (typeof mailInboxPriorityIds)[number];
export type MailInboxOrderPreference = {
  order: MailInboxPriorityId[];
  enabled: MailInboxPriorityId[];
  time: 'newest' | 'oldest';
};
export type MailNavigationZone = 'primary' | 'more' | 'labels';
export type MailNavigationItemPreference = {
  key: string;
  visible: boolean;
  zone: MailNavigationZone;
  order: number;
};
export type MailNavigationVisit = {
  key: string;
  visitedAt: number;
  attentionSeenAt: number;
  activityAt: number;
  seenUnread?: number;
};

export const mailReaderToolbarActionIds = [
  'archive',
  'read',
  'star',
  'trash',
  'snooze',
  'unsubscribe',
  'move',
  'labels',
  'spam',
  'previous',
  'next',
  'reply-all',
  'emoji-reply',
  'block',
  'phishing',
  'illegal',
  'translate',
  'tasks',
  'event',
  'filter-similar',
  'ignore-thread',
  'copy-from',
  'details',
  'print',
  'popout',
  'forward-attachment',
] as const satisfies readonly MailActieId[];
export type MailReaderToolbarActionId = (typeof mailReaderToolbarActionIds)[number];
export type MailReaderActionSurface = 'header' | 'body' | 'tools' | 'reply' | 'overflow';
export type MailReaderActionDisplay = 'icon' | 'label';
export type MailReaderActionPlacement = {
  id: MailReaderToolbarActionId;
  surface: MailReaderActionSurface;
  display: MailReaderActionDisplay;
};
export type MailReaderToolbarPreference = { placements: MailReaderActionPlacement[] };

const mailReaderDefaultDirect = new Set<MailReaderToolbarActionId>(['archive', 'trash', 'read', 'star']);
export const defaultMailReaderToolbarPreference: MailReaderToolbarPreference = {
  placements: mailReaderToolbarActionIds.map((id) => ({
    id,
    surface: mailReaderDefaultDirect.has(id) ? 'header' : 'overflow',
    display: mailReaderDefaultDirect.has(id) ? 'icon' : 'label',
  })),
};

export const mailRowQuickActionIds = [
  'preview',
  'popout',
  'snooze',
  'archive',
  'trash',
  'read',
  'star',
  'group-assign',
  'classifyPeople',
  'classifySystem',
  'unsubscribe',
  'attention',
] as const satisfies readonly MailActieId[];
export type MailRowQuickActionId = (typeof mailRowQuickActionIds)[number];
export type MailRowQuickActionContext = 'default' | 'groups' | 'people' | 'system' | 'systemPriority';
export type MailRowQuickActionProfile = { order: MailRowQuickActionId[]; visible: MailRowQuickActionId[] };
export type MailRowQuickActionsPreference = Record<MailRowQuickActionContext, MailRowQuickActionProfile>;

const mailRowDefaultVisible = new Set<MailRowQuickActionId>(['preview', 'popout', 'snooze', 'archive', 'trash', 'read']);
const defaultMailRowQuickActionProfile = (): MailRowQuickActionProfile => ({
  order: [...mailRowQuickActionIds],
  visible: mailRowQuickActionIds.filter((id) => mailRowDefaultVisible.has(id)),
});

export const defaultMailRowQuickActionsPreference: MailRowQuickActionsPreference = {
  default: defaultMailRowQuickActionProfile(),
  groups: defaultMailRowQuickActionProfile(),
  people: defaultMailRowQuickActionProfile(),
  system: defaultMailRowQuickActionProfile(),
  systemPriority: defaultMailRowQuickActionProfile(),
};

export type MailSenderRule = { email: string; color: string; avatarPath?: string };
export type MailClassificationOverrides = {
  peopleSenders: Array<{ accountId: string; email: string }>;
  peopleMessages: Array<{ accountId: string; messageId: string }>;
  systemSenders: Array<{ accountId: string; email: string }>;
  systemMessages: Array<{ accountId: string; messageId: string }>;
};
export type MailAttentionOverrides = {
  importantSenders: Array<{ accountId: string; email: string }>;
  ordinarySenders: Array<{ accountId: string; email: string }>;
};
export type MailSectionKey = 'unread' | 'snoozed' | 'rest' | 'unreadPeople' | 'unreadSystem';
export type MailSectionPageSize = 0 | 5 | 10 | 15 | 20 | 25 | 30 | 50 | 100;
export type MailSectionPageSizes = Record<MailSectionKey, MailSectionPageSize>;
export type MailSectionHidden = Record<MailSectionKey, boolean>;
export type MailListPagingPreference = { pageSize: number; fetchBatchSize: number };
export type MailSettingsDevice = 'desktop' | 'mobile';
export type MailMobileOverrides = {
  density?: CognitiveDensity;
  densityProfiles?: MailDensityProfiles;
  inboxOrder?: MailInboxOrderPreference;
  readingPane?: MailReadingPane;
  threadGrouping?: boolean;
  canvasColor?: string;
  readColor?: string;
  unreadColor?: string;
  starredColor?: string;
  importantColor?: string;
  listPaging?: MailListPagingPreference;
};

export const mailThemeColorKeys = [
  'canvasColor',
  'readColor',
  'unreadColor',
  'starredColor',
  'importantColor',
] as const;
export type MailColorKey = (typeof mailThemeColorKeys)[number];
export type MailThemeColors = Record<MailColorKey, string>;
export type MailThemeColorProfiles = Record<string, MailThemeColors>;

const blankMailThemeColors = (): MailThemeColors => ({
  canvasColor: '',
  readColor: '',
  unreadColor: '',
  starredColor: '',
  importantColor: '',
});

export const mailThemeKey = (value: unknown) => {
  const key = String(value || 'system').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,31}$/.test(key) ? key : 'system';
};

export type MailViewPreferences = {
  density: CognitiveDensity;
  densityProfiles: MailDensityProfiles;
  inboxType: MailInboxType;
  inboxOrder: MailInboxOrderPreference;
  readingPane: MailReadingPane;
  threadGrouping: boolean;
  canvasColor: string;
  readColor: string;
  unreadColor: string;
  starredColor: string;
  importantColor: string;
  themeColors: MailThemeColorProfiles;
  senderRules: MailSenderRule[];
  prioritySignals: { unread: boolean; important: boolean; starred: boolean };
  multipleSections: MailMultipleSection[];
  navigationMoreOpen: boolean;
  labelsExpanded: boolean;
  navigationItems: MailNavigationItemPreference[];
  navigationActivityBaselineAt: number;
  navigationUpdatesFirst: boolean;
  navigationVisits: MailNavigationVisit[];
  sectionCollapsed: {
    unread: boolean;
    snoozed: boolean;
    rest: boolean;
    unreadPeople: boolean;
    unreadSystem: boolean;
  };
  sectionPageSize: MailSectionPageSizes;
  sectionHideEmpty: MailSectionHidden;
  listPaging: MailListPagingPreference;
  classificationOverrides: MailClassificationOverrides;
  attentionOverrides: MailAttentionOverrides;
  labelIcons: Array<{ key: string; icon: string }>;
  readerToolbar: MailReaderToolbarPreference;
  rowQuickActions: MailRowQuickActionsPreference;
  mobileOverrides: MailMobileOverrides;
  attachmentHoverSize: BijlageMaat;
  updatedAt: number;
};

export const defaultMailViewPreferences: MailViewPreferences = {
  density: 'normal',
  densityProfiles: defaultMailDensityProfiles,
  inboxType: 'default',
  inboxOrder: { order: [...mailInboxPriorityIds], enabled: [], time: 'newest' },
  readingPane: 'none',
  threadGrouping: true,
  canvasColor: '',
  readColor: '',
  unreadColor: '',
  starredColor: '',
  importantColor: '',
  themeColors: {},
  senderRules: [],
  prioritySignals: { unread: true, important: true, starred: true },
  multipleSections: ['unread', 'important', 'starred', 'rest'],
  navigationMoreOpen: false,
  labelsExpanded: false,
  navigationItems: [],
  navigationActivityBaselineAt: 0,
  navigationUpdatesFirst: false,
  navigationVisits: [],
  sectionCollapsed: {
    unread: false,
    snoozed: false,
    rest: false,
    unreadPeople: false,
    unreadSystem: false,
  },
  sectionPageSize: { unread: 25, snoozed: 25, rest: 25, unreadPeople: 25, unreadSystem: 25 },
  sectionHideEmpty: {
    unread: false,
    snoozed: false,
    rest: false,
    unreadPeople: false,
    unreadSystem: false,
  },
  listPaging: { pageSize: 10, fetchBatchSize: 25 },
  classificationOverrides: {
    peopleSenders: [],
    peopleMessages: [],
    systemSenders: [],
    systemMessages: [],
  },
  attentionOverrides: { importantSenders: [], ordinarySenders: [] },
  labelIcons: [],
  readerToolbar: {
    placements: defaultMailReaderToolbarPreference.placements.map((item) => ({ ...item })),
  },
  rowQuickActions: {
    default: defaultMailRowQuickActionProfile(),
    groups: defaultMailRowQuickActionProfile(),
    people: defaultMailRowQuickActionProfile(),
    system: defaultMailRowQuickActionProfile(),
    systemPriority: defaultMailRowQuickActionProfile(),
  },
  mobileOverrides: {},
  attachmentHoverSize: 'S',
  updatedAt: 0,
};

export const mailThemeColors = (preferences: MailViewPreferences, theme: unknown): MailThemeColors => {
  const profiles = preferences.themeColors || {};
  const profile = profiles[mailThemeKey(theme)];
  const legacy = Object.keys(profiles).length
    ? blankMailThemeColors()
    : {
        canvasColor: preferences.canvasColor,
        readColor: preferences.readColor,
        unreadColor: preferences.unreadColor,
        starredColor: preferences.starredColor,
        importantColor: preferences.importantColor,
      };
  return { ...blankMailThemeColors(), ...legacy, ...profile };
};

export const resolveMailThemePreferences = (
  preferences: MailViewPreferences,
  theme: unknown,
): MailViewPreferences => ({
  ...preferences,
  ...mailThemeColors(preferences, theme),
});

export const withMailThemeColors = (
  preferences: MailViewPreferences,
  theme: unknown,
  patch: Partial<MailThemeColors>,
): MailViewPreferences => ({
  ...preferences,
  canvasColor: '',
  readColor: '',
  unreadColor: '',
  starredColor: '',
  importantColor: '',
  themeColors: {
    ...(preferences.themeColors || {}),
    [mailThemeKey(theme)]: { ...mailThemeColors(preferences, theme), ...patch },
  },
});

export const migrateLegacyMailThemeColors = (
  preferences: MailViewPreferences,
  theme: unknown,
): MailViewPreferences => {
  if (Object.keys(preferences.themeColors || {}).length) return preferences;
  const legacy = mailThemeColors(preferences, theme);
  return Object.values(legacy).some(Boolean)
    ? withMailThemeColors(preferences, theme, legacy)
    : preferences;
};

export const resolveMailDevicePreferences = (
  preferences: MailViewPreferences,
  device: MailSettingsDevice,
): MailViewPreferences => {
  if (device === 'desktop') return preferences;
  const {
    canvasColor: _canvasColor,
    readColor: _readColor,
    unreadColor: _unreadColor,
    starredColor: _starredColor,
    importantColor: _importantColor,
    ...overrides
  } = preferences.mobileOverrides || {};
  const __resolvedDP = overrides.densityProfiles || preferences.densityProfiles;
  const __baseDP = preferences.densityProfiles;
  const __densityProfiles = (
    overrides.densityProfiles
      ? Object.keys(__resolvedDP).reduce((acc: Record<string, unknown>, key) => {
          const resolved = (__resolvedDP as Record<string, Record<string, unknown>>)[key];
          const base = (__baseDP as Record<string, Record<string, unknown>>)[key];
          acc[key] = { ...resolved, showAvatar: (base || resolved).showAvatar };
          return acc;
        }, {})
      : __resolvedDP
  ) as typeof preferences.densityProfiles;
  return {
    ...preferences,
    ...overrides,
    densityProfiles: __densityProfiles,
    inboxOrder: overrides.inboxOrder || preferences.inboxOrder,
    listPaging: overrides.listPaging || preferences.listPaging,
    mobileOverrides: preferences.mobileOverrides || {},
  };
};

export type MailGroeperingInstellingen = {
  actief: boolean;
  groepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  actieveGroepId: string;
  actiefKanaalFilter: string;
  zonderGroepAantal: number;
  totaalEenheden: number;
  oudeRegelsVoorbeeld?: boolean;
  openVensterGroepIds?: readonly string[];
  groepBerichtIds?: ReadonlyMap<string, readonly string[]>;
  opKiesGroep: (id: string) => void;
  opKiesKanaal: (sleutel: string) => void;
  opNieuweGroep: (ouderId?: string | null, vooraf?: MailSleepPayload | null) => void;
  opBewerkGroep: (g: MailGroepOverzichtRij) => void;
  opAntwoordGroep: (g: MailGroepOverzichtRij) => void;
  opOpenGroepVenster?: (g: MailGroepOverzichtRij) => void;
  opDropOpGroep?: (doelGroepId: string, payload: MailSleepPayload) => void;
  opHerverbindKanaal: (k: MailKanaalPaspoort) => void;
  opOpenInstellingen?: () => void;
};
