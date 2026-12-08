// AANMELD-001 · Шифроване веб-сховище ключів зовнішнього входу (GitHub, Microsoft, Apple, Discord) у owner_vault_v1
// із пріоритетом середовища (env) та прозорим читанням для серверного OAuth без SSH.
// Жодних секретів у відповідях браузеру чи журналах.
import { alsSysteem } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import { ownerEmail } from '../server/platform';
import { leesOauthApp } from '../shared/github-koppeling';

const CACHE_MS = 30_000;
const MICROSOFT_TENANT_RE = /^(?:common|organizations|consumers|[a-z0-9-]+(?:\.[a-z0-9-]+)*|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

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
  if (!email) return '';
  try {
    const { rows } = await getPool('systeem').query(
      `SELECT id FROM app.records WHERE tbl = 'users' AND lower(data->>'email') = $1 ORDER BY created_at ASC LIMIT 1`,
      [email],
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

export async function aanbiederSleutelsOphalen(id: OAuthAanbiederMetSleutels, nu = Date.now()): Promise<AanbiederSleutelSet> {
  // Спочатку синхронно перевіряємо змінні середовища (без 30-секундного кешування, щоб зміни env діяли миттєво).
  if (id === 'microsoft') {
    const envId = String(process.env.AANMELD_MICROSOFT_CLIENT_ID || '').trim();
    const envSec = String(process.env.AANMELD_MICROSOFT_CLIENT_SECRET || '').trim();
    const envTenant = String(process.env.AANMELD_MICROSOFT_TENANT || '').trim();
    if (envId || envSec) {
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
    if (envId || envSec) return { bron: 'omgeving', clientId: envId, clientSecret: envSec };
  } else if (id === 'apple') {
    const envId = String(process.env.AANMELD_APPLE_CLIENT_ID || '').trim();
    const envTeam = String(process.env.AANMELD_APPLE_TEAM_ID || '').trim();
    const envKey = String(process.env.AANMELD_APPLE_KEY_ID || '').trim();
    const envPriv = String(process.env.AANMELD_APPLE_PRIVATE_KEY || '').trim();
    if (envId || envTeam || envKey || envPriv) {
      return { bron: 'omgeving', clientId: envId, clientSecret: '', teamId: envTeam, keyId: envKey, privateKey: envPriv };
    }
  } else if (id === 'github') {
    const envId = String(process.env.AANMELD_GITHUB_CLIENT_ID || '').trim();
    const envSec = String(process.env.AANMELD_GITHUB_CLIENT_SECRET || '').trim();
    if (envId || envSec) return { bron: 'omgeving', clientId: envId, clientSecret: envSec };
  }

  const c = cache.get(id);
  if (c && c.tot > nu && !testOverride) return c.data;

  let res: AanbiederSleutelSet = { bron: null, clientId: '', clientSecret: '' };

  if (id === 'microsoft') {
    const uid = await eigenaarId();
    const [cid, csec, ten] = await Promise.all([
      kluisLees(uid, 'aanmeld-microsoft-client-id', 'microsoft'),
      kluisLees(uid, 'aanmeld-microsoft-client-secret', 'microsoft'),
      kluisLees(uid, 'aanmeld-microsoft-tenant', 'microsoft'),
    ]);
    if (cid || csec) {
      res = {
        bron: 'kluis',
        clientId: cid,
        clientSecret: csec,
        tenant: MICROSOFT_TENANT_RE.test(ten) ? ten : 'common',
      };
    }
  } else if (id === 'discord') {
    const uid = await eigenaarId();
    const [cid, csec] = await Promise.all([
      kluisLees(uid, 'aanmeld-discord-client-id', 'other'),
      kluisLees(uid, 'aanmeld-discord-client-secret', 'other'),
    ]);
    if (cid || csec) res = { bron: 'kluis', clientId: cid, clientSecret: csec };
  } else if (id === 'apple') {
    const uid = await eigenaarId();
    const [cid, team, kid, priv] = await Promise.all([
      kluisLees(uid, 'aanmeld-apple-client-id', 'other'),
      kluisLees(uid, 'aanmeld-apple-team-id', 'other'),
      kluisLees(uid, 'aanmeld-apple-key-id', 'other'),
      kluisLees(uid, 'aanmeld-apple-private-key', 'other'),
    ]);
    if (cid || team || kid || priv) {
      res = { bron: 'kluis', clientId: cid, clientSecret: '', teamId: team, keyId: kid, privateKey: priv };
    }
  } else if (id === 'github') {
    const uid = await eigenaarId();
    const [cid, csec] = await Promise.all([
      kluisLees(uid, 'aanmeld-github-client-id', 'github-oauth'),
      kluisLees(uid, 'aanmeld-github-client-secret', 'github-oauth'),
    ]);
    if (cid || csec) {
      res = { bron: 'kluis', clientId: cid, clientSecret: csec };
    } else {
      const gedeeldRuw = await kluisLees(uid, 'github-oauth', 'github-oauth');
      const gedeeld = gedeeldRuw ? leesOauthApp(gedeeldRuw) : null;
      if (gedeeld) {
        res = { bron: 'gedeeld-github', clientId: gedeeld.clientId, clientSecret: gedeeld.clientSecret, uitGedeeldGithub: true };
      }
    }
  }

  if (!testOverride && res.bron) cache.set(id, { data: res, tot: nu + CACHE_MS });
  return res;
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
  if (invoer.id === 'apple') {
    const cid = trim(invoer.clientId);
    const tid = trim(invoer.teamId);
    const kid = trim(invoer.keyId);
    const priv = trim(invoer.privateKey);
    if (cid) await kluisBewaar(ownerUserId, 'aanmeld-apple-client-id', cfg.doel, cfg.usedBy, cid);
    if (tid) await kluisBewaar(ownerUserId, 'aanmeld-apple-team-id', cfg.doel, cfg.usedBy, tid);
    if (kid) await kluisBewaar(ownerUserId, 'aanmeld-apple-key-id', cfg.doel, cfg.usedBy, kid);
    if (priv) await kluisBewaar(ownerUserId, 'aanmeld-apple-private-key', cfg.doel, cfg.usedBy, priv);
  } else if (invoer.id === 'microsoft') {
    const cid = trim(invoer.clientId);
    const csec = trim(invoer.clientSecret);
    const ten = trim(invoer.tenant) || 'common';
    if (!MICROSOFT_TENANT_RE.test(ten)) throw new Error('TENANT_ONGELDIG');
    if (cid) await kluisBewaar(ownerUserId, 'aanmeld-microsoft-client-id', cfg.doel, cfg.usedBy, cid);
    if (csec) await kluisBewaar(ownerUserId, 'aanmeld-microsoft-client-secret', cfg.doel, cfg.usedBy, csec);
    await kluisBewaar(ownerUserId, 'aanmeld-microsoft-tenant', cfg.doel, cfg.usedBy, ten);
  } else {
    const cid = trim(invoer.clientId);
    const csec = trim(invoer.clientSecret);
    if (cid) await kluisBewaar(ownerUserId, cfg.sleutels[0], cfg.doel, cfg.usedBy, cid);
    if (csec) await kluisBewaar(ownerUserId, cfg.sleutels[1], cfg.doel, cfg.usedBy, csec);
  }

  wisAanmeldSleutelsCache(invoer.id);
  const vers = await aanbiederSleutelsOphalen(invoer.id);
  return { ok: true, bron: vers.bron };
}
