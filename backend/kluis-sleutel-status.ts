import { secrets } from '../server/platform';
import { envSleutelBeschikbaar } from '../server/platform/beveiliging';
import { heeftApiRecht } from './api-recht';
import { kluisStand } from './sleutelkluis';
import type {
  SleutelStatusAntwoord,
  SleutelStatusItem,
  SleutelStatusMode,
} from '../shared/kluis-sleutel-status';

type SessionOk = {
  user: { id: string; email: string; role: string; status: string; entitlements?: unknown };
  service: string;
};
type SessionResult = { errorCode: string } | SessionOk;
type AdminContextResult = { errorCode: string } | (SessionOk & { adminRole?: string; capabilities?: string[] });

const TOEGESTANE_DIENSTEN = new Set(['api', 'admin', 'github', 'ai', 'mcp']);

type SleutelDefinitie = {
  envName: string;
  label: readonly [string, string];
  algorithm: SleutelStatusItem['algorithm'];
  affectsPurposes: string[];
  fallbackTarget?: string;
  helpText: readonly [string, string];
};

const SLEUTEL_DEFINITIES: readonly SleutelDefinitie[] = [
  {
    envName: 'OWNER_VAULT_ENCRYPTION_KEY_V1',
    label: ['Ключ сховища секретів (Vault)', 'Sleutel voor geheimenkluis (Vault)'],
    algorithm: 'AES-256-GCM',
    affectsPurposes: ['openai', 'anthropic', 'gemini', 'xai', 'github', 'github-app', 'google', 'telegram', 'other'],
    helpText: [
      'Шифрує всі записи в owner_vault_v1 (API-ключі ШІ, GitHub, Google тощо). Без нього сховище не може розшифрувати чи зберегти секрети.',
      'Versleutelt alle records in owner_vault_v1 (AI-API-sleutels, GitHub, Google enz.). Zonder deze sleutel kan de kluis geen geheimen ontsleutelen of opslaan.',
    ],
  },
  {
    envName: 'GITHUB_KOPPELING_SLEUTEL_V1',
    label: ['Ключ GitHub-зʼєднання та токенів', 'Sleutel voor GitHub-koppeling en tokens'],
    algorithm: 'AES-256-GCM',
    affectsPurposes: ['github', 'github-app'],
    fallbackTarget: 'TOTP_ENCRYPTION_KEY_V1',
    helpText: [
      'Захищає токени інсталяцій та стан підключення GitHub. Якщо не заданий, використовується резервний TOTP_ENCRYPTION_KEY_V1.',
      'Beschermt GitHub-installatietokens en koppelstatus. Indien niet ingesteld, wordt teruggevallen op TOTP_ENCRYPTION_KEY_V1.',
    ],
  },
  {
    envName: 'TOTP_ENCRYPTION_KEY_V1',
    label: ['Ключ двофакторної автентифікації (TOTP)', 'Sleutel voor TOTP-authenticatie'],
    algorithm: 'AES-256-GCM',
    affectsPurposes: ['totp', 'github'],
    helpText: [
      'Шифрує секрети TOTP-автентифікаторів та слугує резервом для GitHub-зʼєднання, якщо окремий ключ GitHub не задано.',
      'Versleutelt TOTP-geheimen en dient als reserve voor de GitHub-koppeling wanneer geen aparte GitHub-sleutel is ingesteld.',
    ],
  },
  {
    envName: 'GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1',
    label: ['Ключ токенів Google OAuth (Drive / Пошта)', 'Sleutel voor Google OAuth-tokens (Drive / Mail)'],
    algorithm: 'AES-256-GCM',
    affectsPurposes: ['google'],
    helpText: [
      'Шифрує надані дозволи (refresh-токени) підключених облікових записів Google.',
      'Versleutelt de opgeslagen refresh-tokens van gekoppelde Google-accounts.',
    ],
  },
  {
    envName: 'MAIL_APP_WACHTWOORD_SLEUTEL_V1',
    label: ['Ключ паролів поштових програм (IMAP/SMTP)', 'Sleutel voor mail-appwachtwoorden (IMAP/SMTP)'],
    algorithm: 'AES-256-GCM',
    affectsPurposes: ['mail'],
    helpText: [
      'Шифрує паролі застосунків для поштових облікових записів IMAP/SMTP.',
      'Versleutelt app-wachtwoorden voor gekoppelde IMAP/SMTP-mailaccounts.',
    ],
  },
  {
    envName: 'MAIL_TOKEN_ENCRYPTION_KEY_V1',
    label: ['Ключ OAuth-токенів пошти (Gmail / Microsoft)', 'Sleutel voor OAuth-mailtokens (Gmail / Microsoft)'],
    algorithm: 'AES-256-GCM',
    affectsPurposes: ['mail'],
    helpText: [
      'Шифрує OAuth-токени поштових зʼєднань Gmail та Microsoft Graph.',
      'Versleutelt OAuth-tokens van Gmail- en Microsoft Graph-mailkoppelingen.',
    ],
  },
  {
    envName: 'AGENDA_ABONNEMENT_SLEUTEL_V1',
    label: ['Ключ підписок календаря (ICS / CalDAV)', 'Sleutel voor agenda-abonnementen (ICS / CalDAV)'],
    algorithm: 'AES-256-GCM',
    affectsPurposes: ['calendar'],
    helpText: [
      'Шифрує URL та облікові дані зовнішніх календарних підписок.',
      'Versleutelt URL’s en referenties van externe agenda-abonnementen.',
    ],
  },
];

async function aanwezig(names: Set<string>, envName: string): Promise<boolean> {
  if (envSleutelBeschikbaar(envName)) return true;
  const rawEnv = process.env[envName];
  if (typeof rawEnv === 'string' && rawEnv.trim().length > 0) return true;
  if (!names.has(envName)) return false;
  try {
    const val = await secrets.readSecret(envName);
    return Boolean(val && val.trim().length > 0);
  } catch {
    return false;
  }
}

export function kluisSleutelStatusRoutes(deps: {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessionResult>;
  adminContext: (event: Record<string, unknown>, body: unknown, capability: 'admin.read') => Promise<AdminContextResult>;
  respond: (data: unknown, status?: number) => any;
  fail: (message: string, status?: number) => any;
  body: (body: unknown) => Record<string, unknown>;
}) {
  return {
    'POST /api/owner/kluis/sleutel-status': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        let userId = '';

        const adminAuth = await deps.adminContext(ctx.event, body, 'admin.read').catch(() => ({ errorCode: 'OWNER_ADMIN_REQUIRED' as const }));
        if (!('errorCode' in adminAuth)) {
          userId = adminAuth.user.id;
        } else {
          const auth = await deps.requireSession(ctx.event, body);
          if (
            'errorCode' in auth ||
            auth.user.status !== 'approved' ||
            !TOEGESTANE_DIENSTEN.has(auth.service) ||
            !heeftApiRecht(auth.user as never)
          ) {
            return deps.respond(
              {
                ok: false,
                error: 'OWNER_KLUIS_SLEUTEL_STATUS_FORBIDDEN',
                reasonCode: 'OWNER_KLUIS_SLEUTEL_STATUS_FORBIDDEN',
              },
              403
            );
          }
          userId = auth.user.id;
        }

        let secretNames = new Set<string>();
        try {
          secretNames = new Set(await secrets.listSecretNames());
        } catch {
          secretNames = new Set();
        }

        const presence = new Map<string, boolean>();
        for (const def of SLEUTEL_DEFINITIES) {
          presence.set(def.envName, await aanwezig(secretNames, def.envName));
        }

        const keys: SleutelStatusItem[] = SLEUTEL_DEFINITIES.map((def) => {
          const isPresent = presence.get(def.envName) === true;
          let mode: SleutelStatusMode = isPresent ? 'active' : 'missing';
          let fallbackTarget: string | undefined;

          if (!isPresent && def.fallbackTarget && presence.get(def.fallbackTarget) === true) {
            mode = 'fallback';
            fallbackTarget = def.fallbackTarget;
          }

          return {
            envName: def.envName,
            label: def.label,
            mode,
            ...(fallbackTarget ? { fallbackTarget } : {}),
            algorithm: def.algorithm,
            affectsPurposes: [...def.affectsPurposes],
            helpText: def.helpText,
          };
        });

        let staat: 'open' | 'dicht' | 'uit' = 'uit';
        try {
          const rawStand = await kluisStand({ userId, ruimte: 'prive' });
          staat = rawStand === 'open' ? 'open' : rawStand === 'gesloten' ? 'dicht' : 'uit';
        } catch {
          staat = 'uit';
        }

        const payload: SleutelStatusAntwoord = {
          ok: true,
          keys,
          sleutelkluis: { staat },
        };
        return deps.respond(payload, 200);
      },
    ],
  };
}
