// Спільні мовні, форматні та логотипні утиліти для інтерфейсу сховища, підключень і майстра (R1–R5).
// Openbare (niet-technische) module: GEEN imports uit src/tech/, src/geheimen/ of src/integraties/.
import { createElement } from 'react';
import Logo from '../merk/MerkLogo';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import {
  DIENSTEN,
  DOEL_INFO,
  afleiden,
  isVaultDoel,
  type DienstId,
  type GeheimBron,
  type GeheimGroep,
  type GeheimStaat,
  type KluisBewerker,
  type OpslagBestemming,
} from '../../shared/geheimen';
import type { VaultMeta, VaultStaat } from '../../shared/kluis-meta';

export type Lang = 'uk' | 'nl';
export type KluisContext = { service: string; tabContext: string; sourceOrigin?: string };

export type KluisKaartRecord = {
  id: string;
  naam: string;
  doel: string;
  gebruiktDoor?: string;
  groep?: GeheimGroep;
  dienst?: DienstId;
  staat?: GeheimStaat;
  bron: GeheimBron | 'contour' | 'agent';
  opslag?: OpslagBestemming | string;
  versleutelingSleutel?: string;
  fallbackSleutel?: boolean;
  algoritme?: string;
  aangemaaktOp?: number;
  bijgewerktOp?: number;
  geroteerdOp?: number;
  laatstBewerktDoor?: KluisBewerker;
  meta?: VaultMeta;
  versie?: number;
  verouderd?: boolean;
  kanoniekId?: string;
  clusterId?: string;
  bewerkbaar?: boolean;
  onthulbaar?: boolean;
  verwijderbaar?: boolean;
  uitleg?: string;
  onderwerp?: string;
};

export const tr = (lang: Lang, uk: string, nl: string): string => (lang === 'uk' ? uk : nl);
export const kies = (lang: Lang, paar: readonly [string, string]): string => (lang === 'uk' ? paar[0] : paar[1]);

export const KLUIS_DIENST_MERK: Record<DienstId, string> = {
  google: 'google',
  microsoft: 'microsoft',
  github: 'github',
  anthropic: 'anthropic',
  openai: 'gpt',
  gemini: 'gemini',
  grok: 'grok',
  autoclaw: 'autoclaw',
  telegram: 'telegram',
  'home-assistant': 'homeassistant',
  webhook: 'webhook',
  postgres: 'postgresql',
  ssh: 'icoon-terminal',
  cloudflare: 'cloudflare',
  stripe: 'stripe',
  smtp: 'icoon-mail',
  scim: 'icoon-scim',
  site: 'internal',
  audit: 'icoon-journaal',
  versleuteling: 'icoon-slot',
  mcp: 'icoon-bot',
  api: 'icoon-api',
  overig: 'icoon-sleutel',
};

export function losDienstOp(input: { dienst?: DienstId; doel?: string; naam?: string }): DienstId {
  if (input.dienst && input.dienst in DIENSTEN) return input.dienst;
  const doel = String(input.doel || '').toLowerCase();
  if (isVaultDoel(doel)) return DOEL_INFO[doel].dienst;
  if (doel.includes('webhook')) return 'webhook';
  if (doel.includes('github')) return 'github';
  if (doel.includes('google')) return 'google';
  if (doel.includes('microsoft') || doel.includes('entra')) return 'microsoft';
  if (doel.includes('telegram')) return 'telegram';
  if (doel.includes('anthropic') || doel.includes('claude')) return 'anthropic';
  if (doel.includes('home-assistant')) return 'home-assistant';
  return afleiden(input.naam || doel || 'overig').dienst;
}

export function KluisDienstLogo({
  dienst,
  doel,
  naam,
  grootte = 38,
  titel,
}: {
  dienst?: DienstId;
  doel?: string;
  naam?: string;
  grootte?: number;
  titel?: string;
}) {
  const id = losDienstOp({ dienst, doel, naam });
  const info = DIENSTEN[id] ?? DIENSTEN.overig;
  const merk = KLUIS_DIENST_MERK[id] ?? 'icoon-sleutel';
  return createElement(
    'span',
    {
      className: 'kl-logo',
      'data-dienst': id,
      role: titel ? 'img' : undefined,
      'aria-label': titel,
      'aria-hidden': titel ? undefined : true,
      style: { width: grootte, height: grootte },
    },
    createElement(Logo, { id, naam: info.naam[0], logo: merk, maat: grootte }),
  );
}

export function datumTekst(ts: number | null | undefined, lang: Lang): string {
  if (!ts) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'nl-NL', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

export function datumTijdTekst(ts: number | null | undefined, lang: Lang): string {
  if (!ts) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'nl-NL', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export function geledenTekst(ts: number | null | undefined, lang: Lang): string {
  if (!ts) return '—';
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 60) return tr(lang, 'щойно', 'zojuist');
  const min = Math.round(sec / 60);
  if (min < 60) return tr(lang, `${min} хв тому`, `${min} min geleden`);
  const uur = Math.round(min / 60);
  if (uur < 48) return tr(lang, `${uur} год тому`, `${uur} uur geleden`);
  const dag = Math.round(uur / 24);
  return tr(lang, `${dag} дн тому`, `${dag} d geleden`);
}

export function initialen(naam?: string, email?: string): string {
  const bron = String(naam || email || '').trim();
  if (!bron) return '?';
  const delen = bron.split(/\s+/).filter(Boolean);
  if (delen.length >= 2) return `${delen[0][0] || ''}${delen[1][0] || ''}`.toUpperCase();
  return bron.slice(0, 2).toUpperCase();
}

export function vaultStaatNaarGeheimStaat(vs?: VaultStaat): GeheimStaat {
  if (vs === 'verlopen') return 'verlopen';
  if (vs === 'bijna') return 'bijna';
  if (vs === 'nog-niet') return 'nog-niet';
  return 'ingesteld';
}

export function opslagLabel(opslag: string | undefined, lang: Lang): string {
  switch (opslag) {
    case 'owner_vault_v1':
      return tr(lang, 'Сховище БД (owner_vault_v1)', 'Kluis-DB (owner_vault_v1)');
    case 'sleutelkluis_dek':
      return tr(lang, 'Особистий ключ (DEK)', 'Persoonlijke sleutelkluis (DEK)');
    case 'integraties_kluis':
      return tr(lang, 'Сховище інтеграцій', 'Integratiekluis');
    case 'server_env':
    case 'env':
      return tr(lang, 'Серверне оточення (.env)', 'Serveromgeving (.env)');
    case 'runtime_config':
      return tr(lang, 'Конфігурація сервера', 'Serverconfiguratie');
    case 'platform_secrets':
      return tr(lang, 'Платформа секретів', 'Platformgeheimen');
    default:
      return opslag || tr(lang, 'Сховище', 'Kluis');
  }
}

export function bronVariantLabel(bron: string | undefined, lang: Lang): string {
  switch (bron) {
    case 'vault':
      return tr(lang, 'Сховище секретів', 'Geheimenkluis');
    case 'wizard':
      return tr(lang, 'Майстер підключень', 'Koppelwizard');
    case 'verbindingen':
      return tr(lang, 'Реєстр підключень', 'Koppelingenregister');
    case 'env':
      return tr(lang, 'Змінна середовища (env)', 'Omgevingsvariabele (env)');
    case 'platform':
      return tr(lang, 'Платформа', 'Platform');
    default:
      return bron || tr(lang, 'Джерело', 'Bron');
  }
}

export function variantStatusLabel(status: string | undefined, lang: Lang): string {
  switch (status) {
    case 'active':
      return tr(lang, 'Активний', 'Actief');
    case 'expired':
      return tr(lang, 'Прострочений', 'Verlopen');
    case 'revoked':
      return tr(lang, 'Відкликаний', 'Ingetrokken');
    case 'deprecated':
      return tr(lang, 'Застарілий', 'Verouderd');
    case 'unreadable':
      return tr(lang, 'Нечитабельний', 'Onleesbaar');
    default:
      return status || tr(lang, 'Невідомо', 'Onbekend');
  }
}

const KLUIS_FOUTEN: Record<string, readonly [string, string]> = {
  OWNER_VAULT_ENCRYPTION_UNAVAILABLE: [
    'На сервері не задано ключ шифрування OWNER_VAULT_ENCRYPTION_KEY_V1.',
    'De server mist sleutel OWNER_VAULT_ENCRYPTION_KEY_V1.',
  ],
  OWNER_VAULT_VERSION_CONFLICT: [
    'Запис уже оновили в іншій вкладці або інший процес. Оновіть картку перед збереженням.',
    'Dit record is intussen bijgewerkt. Ververs de kaart voordat u opslaat.',
  ],
  OWNER_VAULT_DUPLICATE_CONFLICT: [
    'Для цього сервісу вже існує активний запис у сховищі. Оберіть: замінити канонічний чи вирішити конфлікт.',
    'Er bestaat al een actief record voor deze dienst. Kies: canoniek vervangen of conflict oplossen.',
  ],
  OWNER_VAULT_NAME_EXISTS: [
    'Секрет із такою назвою вже існує в сховищі.',
    'Er bestaat al een geheim met deze naam in de kluis.',
  ],
  OWNER_VAULT_NOT_FOUND: [
    'Запис сховища не знайдено або його вже видалено.',
    'Kluisrecord niet gevonden of reeds verwijderd.',
  ],
  OWNER_VAULT_REVEAL_CONFIRM_REQUIRED: [
    'Потрібне явне підтвердження перегляду секрету.',
    'Expliciete bevestiging voor het tonen van het geheim is vereist.',
  ],
  OWNER_VAULT_REVEAL_HOST_FORBIDDEN: [
    'Перегляд секрету дозволено лише на довіреному домені або локальному захищеному макеті.',
    'Het tonen van geheimen is alleen toegestaan op een vertrouwd domein of lokale preview.',
  ],
  OWNER_VAULT_REVEAL_FORBIDDEN: [
    'Немає доступу до перегляду цього секрету.',
    'Geen toegang om dit geheim te tonen.',
  ],
  OWNER_VAULT_META_DATE_INVALID: [
    'Некоректна дата у метаданих (очікується РРРР-ММ-ДД).',
    'Ongeldige datum in metadata (JJJJ-MM-DD verwacht).',
  ],
  OWNER_VAULT_META_RANGE_INVALID: [
    'Дата завершення («Діє до») не може бути раніше за дату початку.',
    'Einddatum («Geldig tot») kan niet vóór de begindatum liggen.',
  ],
  GITHUB_APP_OAUTH_ID_VERKEERD_VELD: [
    'Ідентифікатор Ov23… належить OAuth-застосунку GitHub, а не GitHub App. Використовуйте числовий App ID або Client ID Iv….',
    'ID Ov23… hoort bij een GitHub OAuth-app, niet bij een GitHub App. Gebruik het numerieke App ID of Client ID Iv….',
  ],
  GITHUB_APP_EC_KEY_NIET_ONDERSTEUND: [
    'Ключі EC / OpenSSH не підтримуються для GitHub App JWT (RS256): потрібен RSA або PKCS#8 PEM.',
    'EC- / OpenSSH-sleutels worden niet ondersteund voor GitHub App JWT (RS256): gebruik RSA of PKCS#8 PEM.',
  ],
  GITHUB_APP_ID_ONGELDIG: [
    'Невірний формат App ID або Client ID GitHub App (очікується число або Iv…).',
    'Ongeldig formaat van het GitHub App ID of Client ID (cijfer of Iv… verwacht).',
  ],
  GITHUB_APP_PEM_ONGELDIG: [
    'Невірний формат приватного ключа PEM (очікується BEGIN RSA PRIVATE KEY або BEGIN PRIVATE KEY).',
    'Ongeldig PEM-formaat (BEGIN RSA PRIVATE KEY of BEGIN PRIVATE KEY verwacht).',
  ],
  GITHUB_OAUTH_ONGELDIG: [
    'Некоректний формат облікових даних GitHub OAuth (очікуються client_id та client_secret).',
    'Ongeldig formaat voor GitHub OAuth-gegevens (client_id en client_secret verwacht).',
  ],
  GOOGLE_CLIENT_ONGELDIG: [
    'Некоректний формат клієнта Google OAuth (перевірте client_id і client_secret).',
    'Ongeldig formaat voor Google OAuth-client (controleer client_id en client_secret).',
  ],
  KLUIS_BACKUP_MISLUKT: [
    'Не вдалося створити зашифровану .age-копію перед зміною — операцію безпечно зупинено без втрати даних.',
    'De versleutelde .age-reservekopie vooraf is mislukt — de actie is veilig afgebroken zonder gegevensverlies.',
  ],
  KLUIS_DELETE_CONFIRMATION_REQUIRED: [
    'Для остаточного видалення застарілого дубліката потрібне підтвердження.',
    'Voor het definitief verwijderen van een verouderd duplicaat is expliciete bevestiging vereist.',
  ],
  KLUIS_DOELRECORDS_VEREIST: [
    'Оберіть принаймні один цільовий варіант у кластері для цієї дії.',
    'Selecteer minstens één doelrecord in het cluster voor deze actie.',
  ],
  NOTITIE_ALLEEN_AUTEUR: [
    'Редагувати або видаляти коментар може лише його автор.',
    'Alleen de auteur kan deze notitie bewerken of verwijderen.',
  ],
  NOTITIE_TOEGANG_GEWEIGERD: [
    'Немає прав на перегляд або зміну нотаток для цього блоку.',
    'Geen rechten voor notities bij dit blok.',
  ],
  STEP_UP_REQUIRED: [
    'Дія потребує підтвердження доступу (passkey, TOTP або код відновлення).',
    'Bevestig uw toegang (passkey, TOTP of herstelcode).',
  ],
  STEP_UP_STRONG_REQUIRED: [
    'Потрібне суворе разове підтвердження (passkey або TOTP).',
    'Sterke eenmalige bevestiging vereist (passkey of TOTP).',
  ],
  STEP_UP_MISLUKT: [
    'Підтвердження доступу скасовано або не завершено.',
    'Toegangsbevestiging geannuleerd of mislukt.',
  ],
  OWNER_REQUIRED: [
    'Дія доступна лише власнику простору.',
    'Alleen beschikbaar voor de eigenaar.',
  ],
};

export function apiFoutCode(err: unknown): string {
  const e = err as { response?: { data?: { error?: unknown; reasonCode?: unknown } }; message?: unknown };
  return String(e?.response?.data?.error || e?.response?.data?.reasonCode || e?.message || '').trim();
}

export function kluisFoutTekst(code: string, lang: Lang): string {
  const hit = KLUIS_FOUTEN[code];
  if (hit) return kies(lang, hit);
  if (!code) return tr(lang, 'Сталася невідома помилка.', 'Er is een onbekende fout opgetreden.');
  return code;
}

async function schrijfNaarKlembord(tekst: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(tekst);
      return;
    } catch {
      /* terugval naar execCommand('copy') wanneer het document geen focus heeft of HTTP zonder HTTPS */
    }
  }
  if (typeof document !== 'undefined' && document.body) {
    const ta = document.createElement('textarea');
    ta.value = tekst;
    ta.setAttribute('readonly', '');
    ta.setAttribute('aria-hidden', 'true');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    try {
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, tekst.length);
      if (document.execCommand('copy')) return;
    } finally {
      document.body.removeChild(ta);
    }
  }
  throw new Error('NO_CLIPBOARD');
}

export async function kopieerMetMelding(
  waarde: string,
  onderwerpUk: string,
  onderwerpNl: string,
  lang: Lang,
): Promise<boolean> {
  const schoon = String(waarde || '');
  if (!schoon) return false;
  try {
    await schrijfNaarKlembord(schoon);
    emitCanonicalNotice({
      kind: 'success',
      source: 'kluis.kopie',
      text: tr(lang, `Скопійовано: ${onderwerpUk}`, `Gekopieerd: ${onderwerpNl}`),
      dedupeSeconds: 3,
    });
    return true;
  } catch {
    emitCanonicalNotice({
      kind: 'error',
      source: 'kluis.kopie',
      text: tr(
        lang,
        `Не вдалося скопіювати ${onderwerpUk} у буфер обміну.`,
        `Kopiëren van ${onderwerpNl} is mislukt.`,
      ),
      dedupeSeconds: 3,
    });
    return false;
  }
}
