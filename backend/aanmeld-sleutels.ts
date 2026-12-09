// AANMELD-001 · Шифроване веб-сховище ключів зовнішнього входу (GitHub, Microsoft, Apple, Discord) у owner_vault_v1
// із пріоритетом середовища (env) та прозорим читанням для серверного OAuth без SSH.
// Жодних секретів у відповідях браузеру чи журналах.
import { alsSysteem } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import { ownerEmail } from '../server/platform';
import { leesOauthApp } from '../shared/github-koppeling';

const CACHE_MS = 30_000;
export const MS_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MICROSOFT_TENANT_RE = /^(?:common|organizations|consumers|[a-z0-9-]+(?:\.[a-z0-9-]+)+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export type OAuthAanbiederMetSleutels = 'github' | 'microsoft' | 'apple' | 'discord';
export type SleutelBron = 'omgeving' | 'kluis' | 'gedeeld-github' | null;

export type AanbiederSleutelSet = {
  bron: SleutelBron;
  clientId: string;
  clientSecret: string;
  tenant?: string;
  teamId?: string;
  keyId?: string;
  privateKey?: string;
  uitGedeeldGithub?: boolean;
};

export type AanbiederSleutelMeta = {
  clientId: string;
  tenant?: string;
  heeftSecret: boolean;
  bron: 'vault' | 'env' | 'ontbreekt';
};

type VaultLezer = {
  eigenaarId?: () => Promise<string>;
  lees?: (userId: string, keyName: string, purpose: string) => Promise<string>;
  bewaar?: (userId: string, keyName: string, purpose: string, usedBy: string, value: string) => Promise<unknown>;
  verwijder?: (userId: string, keyName: string) => Promise<boolean>;
};

let testOverride: VaultLezer | null = null;
const cache = new Map<string, { data: AanbiederSleutelSet; tot: number }>();

export function zetAanmeldSleutelsTestOverride(d: VaultLezer | null): void {
  testOverride = d;
  wisAanmeldSleutelsCache();
}

export function wisAanmeldSleutelsCache(aanbieder?: OAuthAanbiederMetSleutels): void {
  if (aanbieder) cache.delete(aanbieder);
  else cache.clear();
}

async function eigenaarId(): Promise<string> {
  if (testOverride?.eigenaarId) return testOverride.eigenaarId();
  const email = ownerEmail();
  try {
    if (email) {
      const { rows } = await getPool('systeem').query(
        `SELECT id FROM app.records
         WHERE tbl = 'users'
           AND COALESCE(data->>'status', '') = 'approved'
           AND COALESCE(data->>'role', '') = 'owner'
         ORDER BY (lower(COALESCE(data->>'email', '')) = lower($1)) DESC, created_at ASC
         LIMIT 1`,
        [email],
      );
      if (rows[0]) return String(rows[0].id);
    }
    const { rows } = await getPool('systeem').query(
      `SELECT id FROM app.records
       WHERE tbl = 'users'
         AND COALESCE(data->>'status', '') = 'approved'
         AND COALESCE(data->>'role', '') = 'owner'
       ORDER BY created_at ASC
       LIMIT 1`,
    );
    return rows[0] ? String(rows[0].id) : '';
  } catch {
    return '';
  }
}

async function kluisLees(userId: string, naam: string, doel: string): Promise<string> {
  if (!userId) return '';
  if (testOverride?.lees) return testOverride.lees(userId, naam, doel);
  try {
    const m = await import('./api-platform-kluis');
    const v = await alsSysteem(() => m.readOwnerVaultPlaintext(userId, naam, doel as never));
    return typeof v === 'string' ? v.trim() : '';
  } catch {
    return '';
  }
}

async function kluisBewaar(userId: string, naam: string, doel: string, usedBy: string, waarde: string): Promise<void> {
  if (testOverride?.bewaar) {
    await testOverride.bewaar(userId, naam, doel, usedBy, waarde);
    return;
  }
  const m = await import('./api-platform-kluis');
  await alsSysteem(() => m.ownerVaultBewarenIntern(userId, naam, doel, usedBy, waarde));
}

async function kluisVerwijder(userId: string, naam: string): Promise<void> {
  if (testOverride?.verwijder) {
    await testOverride.verwijder(userId, naam);
    return;
  }
  const m = await import('./api-platform-kluis');
  await alsSysteem(() => m.ownerVaultVerwijderenIntern(userId, naam));
}

const VELDEN = {
  github: {
    doel: 'github-oauth',
    usedBy: 'aanmeld-github',
    sleutels: ['aanmeld-github-client-id', 'aanmeld-github-client-secret'] as const,
  },
  microsoft: {
    doel: 'microsoft',
    usedBy: 'aanmeld-microsoft',
    sleutels: ['aanmeld-microsoft-client-id', 'aanmeld-microsoft-client-secret', 'aanmeld-microsoft-tenant'] as const,
  },
  apple: {
    doel: 'other',
    usedBy: 'aanmeld-apple',
    sleutels: ['aanmeld-apple-client-id', 'aanmeld-apple-team-id', 'aanmeld-apple-key-id', 'aanmeld-apple-private-key'] as const,
  },
  discord: {
    doel: 'other',
    usedBy: 'aanmeld-discord',
    sleutels: ['aanmeld-discord-client-id', 'aanmeld-discord-client-secret'] as const,
  },
} as const;

async function kluisSleutelsVoorEigenaar(id: OAuthAanbiederMetSleutels, uid: string): Promise<AanbiederSleutelSet> {
  if (!uid) return { bron: null, clientId: '', clientSecret: '' };
  if (id === 'microsoft') {
    const [cid, csec, ten] = await Promise.all([
      kluisLees(uid, 'aanmeld-microsoft-client-id', 'microsoft'),
      kluisLees(uid, 'aanmeld-microsoft-client-secret', 'microsoft'),
      kluisLees(uid, 'aanmeld-microsoft-tenant', 'microsoft'),
    ]);
    if (cid || csec || ten) {
      return {
        bron: cid || csec ? 'kluis' : null,
        clientId: cid,
        clientSecret: csec,
        tenant: MICROSOFT_TENANT_RE.test(ten) ? ten : 'common',
      };
    }
  } else if (id === 'discord') {
    const [cid, csec] = await Promise.all([
      kluisLees(uid, 'aanmeld-discord-client-id', 'other'),
      kluisLees(uid, 'aanmeld-discord-client-secret', 'other'),
    ]);
    if (cid || csec) return { bron: 'kluis', clientId: cid, clientSecret: csec };
  } else if (id === 'apple') {
    const [cid, team, kid, priv] = await Promise.all([
      kluisLees(uid, 'aanmeld-apple-client-id', 'other'),
      kluisLees(uid, 'aanmeld-apple-team-id', 'other'),
      kluisLees(uid, 'aanmeld-apple-key-id', 'other'),
      kluisLees(uid, 'aanmeld-apple-private-key', 'other'),
    ]);
    if (cid || team || kid || priv) {
      return { bron: 'kluis', clientId: cid, clientSecret: '', teamId: team, keyId: kid, privateKey: priv };
    }
  } else if (id === 'github') {
    const [cid, csec] = await Promise.all([
      kluisLees(uid, 'aanmeld-github-client-id', 'github-oauth'),
      kluisLees(uid, 'aanmeld-github-client-secret', 'github-oauth'),
    ]);
    if (cid && csec) {
      return { bron: 'kluis', clientId: cid, clientSecret: csec };
    }
    const gedeeldRuw = await kluisLees(uid, 'github-oauth', 'github-oauth');
    const gedeeld = gedeeldRuw ? leesOauthApp(gedeeldRuw) : null;
    if (cid || csec) {
      return {
        bron: 'kluis',
        clientId: cid || gedeeld?.clientId || '',
        clientSecret: csec || gedeeld?.clientSecret || '',
        uitGedeeldGithub: (!cid && Boolean(gedeeld?.clientId)) || (!csec && Boolean(gedeeld?.clientSecret)),
      };
    }
    if (gedeeld) {
      return { bron: 'gedeeld-github', clientId: gedeeld.clientId, clientSecret: gedeeld.clientSecret, uitGedeeldGithub: true };
    }
  }
  return { bron: null, clientId: '', clientSecret: '' };
}

export async function aanbiederSleutelsOphalen(id: OAuthAanbiederMetSleutels, nu = Date.now()): Promise<AanbiederSleutelSet> {
  // Спочатку перевіряємо змінні середовища; якщо задано лише половину в env — доповнюємо іншою половиною зі сховища.
  let envSet: Partial<AanbiederSleutelSet> = {};
  let heeftEnv = false;
  let envCompleet = false;

  if (id === 'microsoft') {
    const envId = String(process.env.AANMELD_MICROSOFT_CLIENT_ID || '').trim();
    const envSec = String(process.env.AANMELD_MICROSOFT_CLIENT_SECRET || '').trim();
    const envTenant = String(process.env.AANMELD_MICROSOFT_TENANT || '').trim();
    heeftEnv = Boolean(envId || envSec);
    envCompleet = Boolean(envId && envSec);
    envSet = {
      clientId: envId,
      clientSecret: envSec,
      ...(MICROSOFT_TENANT_RE.test(envTenant) ? { tenant: envTenant } : {}),
    };
    if (envCompleet) {
      return {
        bron: 'omgeving',
        clientId: envId,
        clientSecret: envSec,
        tenant: MICROSOFT_TENANT_RE.test(envTenant) ? envTenant : 'common',
      };
    }
  } else if (id === 'discord') {
    const envId = String(process.env.AANMELD_DISCORD_CLIENT_ID || '').trim();
    const envSec = String(process.env.AANMELD_DISCORD_CLIENT_SECRET || '').trim();
    heeftEnv = Boolean(envId || envSec);
    envCompleet = Boolean(envId && envSec);
    envSet = { clientId: envId, clientSecret: envSec };
    if (envCompleet) return { bron: 'omgeving', clientId: envId, clientSecret: envSec };
  } else if (id === 'apple') {
    const envId = String(process.env.AANMELD_APPLE_CLIENT_ID || process.env.AANMELD_APPLE_SERVICES_ID || '').trim();
    const envTeam = String(process.env.AANMELD_APPLE_TEAM_ID || '').trim();
    const envKey = String(process.env.AANMELD_APPLE_KEY_ID || '').trim();
    const envPriv = String(process.env.AANMELD_APPLE_PRIVATE_KEY || '').trim();
    heeftEnv = Boolean(envId || envTeam || envKey || envPriv);
    envCompleet = Boolean(envId && envTeam && envKey && envPriv);
    envSet = { clientId: envId, clientSecret: '', teamId: envTeam, keyId: envKey, privateKey: envPriv };
    if (envCompleet) {
      return { bron: 'omgeving', clientId: envId, clientSecret: '', teamId: envTeam, keyId: envKey, privateKey: envPriv };
    }
  } else if (id === 'github') {
    const envId = String(process.env.AANMELD_GITHUB_CLIENT_ID || '').trim();
    const envSec = String(process.env.AANMELD_GITHUB_CLIENT_SECRET || '').trim();
    heeftEnv = Boolean(envId || envSec);
    envCompleet = Boolean(envId && envSec);
    envSet = { clientId: envId, clientSecret: envSec };
    if (envCompleet) return { bron: 'omgeving', clientId: envId, clientSecret: envSec };
  }

  const c = cache.get(id);
  let kluisRes: AanbiederSleutelSet;
  if (c && c.tot > nu && !testOverride) {
    kluisRes = c.data;
  } else {
    const uid = await eigenaarId();
    kluisRes = await kluisSleutelsVoorEigenaar(id, uid);
    if (!testOverride && kluisRes.bron) cache.set(id, { data: kluisRes, tot: nu + CACHE_MS });
  }

  if (id === 'microsoft') {
    const clientId = envSet.clientId || kluisRes.clientId;
    const clientSecret = envSet.clientSecret || kluisRes.clientSecret;
    const tenant = envSet.tenant || kluisRes.tenant || 'common';
    if (!clientId && !clientSecret) return { bron: null, clientId: '', clientSecret: '' };
    return {
      bron: heeftEnv ? 'omgeving' : (kluisRes.bron || null),
      clientId,
      clientSecret,
      tenant,
    };
  }
  if (id === 'apple') {
    const clientId = envSet.clientId || kluisRes.clientId;
    const teamId = envSet.teamId || kluisRes.teamId || '';
    const keyId = envSet.keyId || kluisRes.keyId || '';
    const privateKey = envSet.privateKey || kluisRes.privateKey || '';
    if (!clientId && !teamId && !keyId && !privateKey) return { bron: null, clientId: '', clientSecret: '' };
    return {
      bron: heeftEnv ? 'omgeving' : (kluisRes.bron || null),
      clientId,
      clientSecret: '',
      teamId,
      keyId,
      privateKey,
    };
  }
  const clientId = envSet.clientId || kluisRes.clientId;
  const clientSecret = envSet.clientSecret || kluisRes.clientSecret;
  if (!clientId && !clientSecret) return { bron: null, clientId: '', clientSecret: '' };
  return {
    bron: heeftEnv ? 'omgeving' : (kluisRes.bron || null),
    clientId,
    clientSecret,
    ...(!heeftEnv && kluisRes.uitGedeeldGithub ? { uitGedeeldGithub: true } : {}),
  };
}

export async function aanbiederSleutelMetaOphalen(id: OAuthAanbiederMetSleutels): Promise<AanbiederSleutelMeta> {
  const s = await aanbiederSleutelsOphalen(id);
  const bron: AanbiederSleutelMeta['bron'] =
    s.bron === 'omgeving' ? 'env' : s.bron === 'kluis' || s.bron === 'gedeeld-github' ? 'vault' : 'ontbreekt';
  const heeftSecret = id === 'apple' ? Boolean(s.privateKey) : Boolean(s.clientSecret);
  return {
    clientId: s.clientId || '',
    ...(id === 'microsoft' ? { tenant: s.tenant || 'common' } : {}),
    heeftSecret,
    bron,
  };
}

export type SleutelsOpslaanInvoer = {
  id: OAuthAanbiederMetSleutels;
  clientId?: string;
  clientSecret?: string;
  tenant?: string;
  teamId?: string;
  keyId?: string;
  privateKey?: string;
  wis?: boolean;
};

export async function aanbiederSleutelsBewaren(ownerUserId: string, invoer: SleutelsOpslaanInvoer): Promise<{ ok: boolean; bron: SleutelBron }> {
  const cfg = VELDEN[invoer.id];
  if (!cfg) throw new Error('AANBIEDER_ONBEKEND');
  if (!ownerUserId) throw new Error('EIGENAAR_VEREIST');

  if (invoer.wis) {
    for (const s of cfg.sleutels) await kluisVerwijder(ownerUserId, s);
    wisAanmeldSleutelsCache(invoer.id);
    return { ok: true, bron: null };
  }

  const trim = (s: unknown) => String(s ?? '').trim();
  const bestaand = await kluisSleutelsVoorEigenaar(invoer.id, ownerUserId);

  if (invoer.id === 'apple') {
    const cid = trim(invoer.clientId) || bestaand.clientId;
    const tid = trim(invoer.teamId) || trim(bestaand.teamId);
    const kid = trim(invoer.keyId) || trim(bestaand.keyId);
    const priv = trim(invoer.privateKey) || trim(bestaand.privateKey);
    if (!cid || !tid || !kid || !priv) throw new Error('SLEUTEL_ONGELDIG');
    if (cid.includes('~') || (cid && priv && cid === priv)) throw new Error('SLEUTEL_ONGELDIG');
    await kluisBewaar(ownerUserId, 'aanmeld-apple-client-id', cfg.doel, cfg.usedBy, cid);
    await kluisBewaar(ownerUserId, 'aanmeld-apple-team-id', cfg.doel, cfg.usedBy, tid);
    await kluisBewaar(ownerUserId, 'aanmeld-apple-key-id', cfg.doel, cfg.usedBy, kid);
    if (trim(invoer.privateKey) || !bestaand.privateKey) {
      await kluisBewaar(ownerUserId, 'aanmeld-apple-private-key', cfg.doel, cfg.usedBy, priv);
    }
  } else if (invoer.id === 'microsoft') {
    const cid = trim(invoer.clientId) || bestaand.clientId;
    const csec = trim(invoer.clientSecret) || bestaand.clientSecret;
    const ten = trim(invoer.tenant) || trim(bestaand.tenant) || 'common';
    if (!MICROSOFT_TENANT_RE.test(ten)) throw new Error('TENANT_ONGELDIG');
    if (!cid || !csec) throw new Error('SLEUTEL_ONGELDIG');
    if (cid === csec || cid.includes('~')) throw new Error('SLEUTEL_ONGELDIG');
    if (!String(process.env.AANMELD_MICROSOFT_BASIS || '').trim() && !MS_UUID_RE.test(cid)) {
      throw new Error('SLEUTEL_ONGELDIG');
    }
    await kluisBewaar(ownerUserId, 'aanmeld-microsoft-client-id', cfg.doel, cfg.usedBy, cid);
    if (trim(invoer.clientSecret) || !bestaand.clientSecret) {
      await kluisBewaar(ownerUserId, 'aanmeld-microsoft-client-secret', cfg.doel, cfg.usedBy, csec);
    }
    await kluisBewaar(ownerUserId, 'aanmeld-microsoft-tenant', cfg.doel, cfg.usedBy, ten);
  } else {
    const cid = trim(invoer.clientId) || bestaand.clientId;
    const csec = trim(invoer.clientSecret) || bestaand.clientSecret;
    if (!cid || !csec) throw new Error('SLEUTEL_ONGELDIG');
    if (cid === csec || cid.includes('~')) throw new Error('SLEUTEL_ONGELDIG');
    await kluisBewaar(ownerUserId, cfg.sleutels[0], cfg.doel, cfg.usedBy, cid);
    if (trim(invoer.clientSecret) || !bestaand.clientSecret || (invoer.id === 'github' && bestaand.uitGedeeldGithub)) {
      await kluisBewaar(ownerUserId, cfg.sleutels[1], cfg.doel, cfg.usedBy, csec);
    }
  }

  wisAanmeldSleutelsCache(invoer.id);
  const vers = await aanbiederSleutelsOphalen(invoer.id);
  return { ok: true, bron: vers.bron };
}
