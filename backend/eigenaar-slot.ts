import { AsyncLocalStorage } from 'node:async_hooks';
import { getPool } from '../server/platform/pg';

/**
 * Персональний замок на власника ресурсу (ключ "<domein>:<ownerUserId>", ніколи не глобальний на таблицю).
 * У межах одного процесу серіалізує паралельні операції через чергу, а між процесами (наприклад під час
 * перемикання релізів) бере транзакційний замок PostgreSQL pg_advisory_xact_lock(hashtextextended(sleutel, 0)).
 */
const slotHouder = new AsyncLocalStorage<ReadonlySet<string>>();
const slotRij = new Map<string, Promise<void>>();

export function eigenaarSlotSleutel(domein: string, ownerUserId: string): string {
  return `${domein}:${ownerUserId}`;
}

export async function metEigenaarSlot<T>(domein: string, ownerUserId: string, fn: () => Promise<T>): Promise<T> {
  const sleutel = eigenaarSlotSleutel(domein, ownerUserId);
  const gehouden = slotHouder.getStore();
  if (gehouden?.has(sleutel)) return fn();
  const vorige = slotRij.get(sleutel) ?? Promise.resolve();
  let klaar!: () => void;
  const deze = new Promise<void>((r) => { klaar = r; });
  const staart = vorige.then(() => deze);
  slotRij.set(sleutel, staart);
  await vorige;
  try {
    return await slotHouder.run(new Set([...(gehouden || []), sleutel]), async () => {
      if (!process.env.DATABASE_URL_SYSTEM && !process.env.DATABASE_URL) return fn();
      const client = await getPool('systeem').connect();
      let open = false;
      let kapot = false;
      try {
        await client.query('BEGIN');
        open = true;
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [sleutel]);
        const uit = await fn();
        await client.query('COMMIT');
        open = false;
        return uit;
      } finally {
        if (open) await client.query('ROLLBACK').catch(() => { kapot = true; });
        client.release(kapot);
      }
    });
  } finally {
    klaar();
    if (slotRij.get(sleutel) === staart) slotRij.delete(sleutel);
  }
}
