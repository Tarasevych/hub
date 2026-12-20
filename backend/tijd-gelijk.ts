import { timingSafeEqual } from 'node:crypto';

/**
 * Порівнює два рядки (хеші, HMAC, токени) за сталий час, щоб усунути витік через timing-атаку.
 * Перевіряє однакову байтову довжину буферів ДО виклику timingSafeEqual (повертає false без RangeError).
 * Vergelijkt twee tekenreeksen (hashes, HMAC, tokens) in constante tijd tegen timing-aanvallen.
 */
export function gelijkeHash(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export const gelijkeTijdVeilig = gelijkeHash;
