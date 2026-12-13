/// <reference path="../scripts/age-versleutel.d.ts" />
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { schrijfBeheerAudit } from './audit-gebeurtenis';
import { meld } from './melder';

type AgeVersleutelModule = typeof import('../scripts/age-versleutel.mjs');

function resolveAgeScriptPath(): string {
  const kandidaten = [
    path.resolve(process.cwd(), 'scripts', 'age-versleutel.mjs'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'age-versleutel.mjs'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'age-versleutel.mjs'),
  ];
  for (const p of kandidaten) {
    if (existsSync(p)) return p;
  }
  throw new Error('KLUIS_AGE_SCRIPT_ONTBREEKT');
}

export const VERWACHTE_AGE_ONTVANGER =
  'age1st2ew4cecq2slgrx6vg22wzhwmfxqt706cdmlv5tuqwa49nk4cks0hjrmk';

const STANDAARD_WINDOWS_SLEUTEL = 'T:\\mijn-ruimte\\hulpmiddelen\\age\\backup-ontvanger.age.pub';
const STANDAARD_LINUX_SLEUTEL = '/etc/mijn-ruimte/backup-ontvanger.age.pub';
const STANDAARD_WINDOWS_BACKUP_ROOT = 'R:\\mijn-ruimte-reservekopie';
const STANDAARD_WINDOWS_PREBACKUP_DIR = 'R:\\mijn-ruimte-reservekopie\\geheimen\\kluis-voor-samenvoegen';

export type ReservekopieRecordInvoer = {
  id: string;
  keyName: string;
  purpose: string;
  usedBy?: string;
  createdAt?: number;
  updatedAt?: number;
  rotatedAt?: number;
  version?: number;
  deprecated?: boolean;
  canonicalId?: string;
  meta?: unknown;
  plaintext?: string | null;
  decryptError?: boolean;
  envelope?: {
    algorithm: string;
    keyVersion: number;
    keySource: string;
    ciphertext: string;
    iv: string;
    authTag: string;
  };
};

export type MaakKluisReservekopieOpties = {
  ownerUserId: string;
  actorUserId: string;
  actorEmail?: string;
  clusterKey: string;
  reason: 'delete' | 'merge_meta' | 'delete_deprecated' | 'manual';
  records: ReservekopieRecordInvoer[];
  audit?: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
};

export type MaakKluisReservekopieResultaat =
  | { ok: true; backupPath: string; itemCount: number }
  | { ok: false; error: string };

function resolvePublicKeyPath(): string {
  const envPath = String(process.env.KLUIS_BACKUP_AGE_PUB_FILE || '').trim();
  if (envPath) return envPath;
  if (existsSync(STANDAARD_WINDOWS_SLEUTEL)) return STANDAARD_WINDOWS_SLEUTEL;
  return STANDAARD_LINUX_SLEUTEL;
}

function resolveBackupDir(): string {
  const envDir = String(process.env.KLUIS_PREBACKUP_DIR || '').trim();
  if (envDir) return envDir;
  if (existsSync(STANDAARD_WINDOWS_BACKUP_ROOT)) return STANDAARD_WINDOWS_PREBACKUP_DIR;
  const baseDir = String(process.env.BACKUP_DIR || '/srv/backups/mijn-ruimte').trim();
  return path.join(baseDir, 'kluis-voor-samenvoegen');
}

function extractRecipientLine(raw: string): string {
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    return trimmed;
  }
  return '';
}

export async function maakKluisReservekopie(
  opties: MaakKluisReservekopieOpties
): Promise<MaakKluisReservekopieResultaat> {
  try {
    const pubPath = resolvePublicKeyPath();
    if (!existsSync(pubPath)) {
      return { ok: false, error: 'KLUIS_BACKUP_AGE_KEY_MISSING' };
    }
    const rawPub = readFileSync(pubPath, 'utf8');
    const recipientText = extractRecipientLine(rawPub);
    if (!recipientText) {
      return { ok: false, error: 'KLUIS_BACKUP_AGE_KEY_INVALID' };
    }
    if (recipientText !== VERWACHTE_AGE_ONTVANGER) {
      return { ok: false, error: 'KLUIS_BACKUP_AGE_RECIPIENT_MISMATCH' };
    }
    const { decodeRecipient, encrypt: encryptAge } = (await import(
      pathToFileURL(resolveAgeScriptPath()).href
    )) as AgeVersleutelModule;
    const recipientBytes = decodeRecipient(recipientText);

    const backupDir = resolveBackupDir();
    mkdirSync(backupDir, { recursive: true });

    const now = new Date();
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const slug =
      String(opties.clusterKey || 'vault')
        .replace(/[^A-Za-z0-9._-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60) || 'vault';
    const suffix = randomBytes(3).toString('hex');
    const fileName = `kluis-${slug}-${stamp}-${suffix}.json.age`;
    const backupPath = path.join(backupDir, fileName);

    const payload = {
      schema: 'mijn-ruimte-kluis-reservekopie-v1',
      createdAt: now.toISOString(),
      ownerUserId: opties.ownerUserId,
      actorUserId: opties.actorUserId,
      reason: opties.reason,
      clusterKey: opties.clusterKey,
      itemCount: opties.records.length,
      records: opties.records.map((r) => ({
        id: r.id,
        keyName: r.keyName,
        purpose: r.purpose,
        usedBy: r.usedBy || r.purpose,
        createdAt: r.createdAt || 0,
        updatedAt: r.updatedAt || 0,
        rotatedAt: r.rotatedAt || 0,
        version: r.version || 1,
        deprecated: Boolean(r.deprecated),
        canonicalId: r.canonicalId || '',
        meta: r.meta ?? null,
        decryptError: Boolean(r.decryptError),
        ...(typeof r.plaintext === 'string' ? { plaintext: r.plaintext } : {}),
        ...(r.envelope ? { envelope: r.envelope } : {}),
      })),
    };

    const plaintextBuf = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
    const ageCiphertext = encryptAge(plaintextBuf, recipientBytes);
    writeFileSync(backupPath, ageCiphertext, { mode: 0o600 });

    const auditDetails = {
      clusterKey: opties.clusterKey,
      backupPath,
      itemCount: opties.records.length,
      reason: opties.reason,
      recordIds: opties.records.map((r) => r.id),
    };

    try {
      if (opties.audit) {
        await opties.audit(opties.actorUserId, 'owner.kluis.backup.created', 'success', auditDetails);
      } else {
        await schrijfBeheerAudit({
          actor: { id: opties.actorUserId, email: opties.actorEmail },
          eigenaar: opties.ownerUserId,
          doel: { soort: 'kluis', naam: opties.clusterKey },
          actie: 'owner.kluis.backup.created',
          details: auditDetails,
        });
      }
    } catch {
      /* audit fout mag geldige backup niet laten mislukken */
    }

    try {
      await meld(
        opties.ownerUserId,
        'vault_backup_created',
        'Резервну копію сховища створено / Kluisreservekopie aangemaakt',
        `Збережено зашифровану резервну копію (${opties.records.length} зап.) для «${opties.clusterKey}» перед зміною сховища. / Versleutelde reservekopie (${opties.records.length} record(s)) opgeslagen voor «${opties.clusterKey}» vóór de kluiswijziging.`,
        'https://api.tarasevych.com/vault'
      );
    } catch {
      /* melding is best-effort */
    }

    return { ok: true, backupPath, itemCount: opties.records.length };
  } catch (err) {
    const code = err instanceof Error ? err.message : 'KLUIS_BACKUP_FAILED';
    return { ok: false, error: code || 'KLUIS_BACKUP_FAILED' };
  }
}
