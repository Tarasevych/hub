// Спільні чисті помічники форматування тексту, дат і кольорових аватарів для вікон та читачів груп (MAILGROEP-002).
import type { MailOndubbeldBericht, MailVastgezetBerichtMeta } from '../../shared/mail-groepering';
import { splitsAfzender } from '../mail-afzender-weergave';
import { pluralUk } from './mail-slimme-datum';

export const AVATAR_KLEUREN = [
  '#2563eb', '#0d9488', '#7c3aed', '#be185d', '#b45309', '#15803d', '#475569', '#0369a1',
];

export function korteAfzender(van: string): string {
  const s = String(van || '').trim();
  if (!s) return '—';
  const parsed = splitsAfzender(s);
  return parsed.naam || parsed.adres || s;
}

export function avatarKleurVoor(naam: string): string {
  let h = 0;
  for (let i = 0; i < naam.length; i += 1) h = (h * 31 + naam.charCodeAt(i)) >>> 0;
  return AVATAR_KLEUREN[h % AVATAR_KLEUREN.length];
}

export function initialenVan(van: string, stipTags = false): string {
  const basis = stipTags ? String(van || '').replace(/<[^>]*>/g, '') : korteAfzender(van);
  const schoon = basis.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const delen = schoon.split(/\s+/).filter(Boolean);
  if (!delen.length) return '?';
  if (delen.length === 1) return delen[0].slice(0, 2).toUpperCase();
  return `${delen[0][0]}${delen[1][0]}`.toUpperCase();
}

export function korteDatum(ts: number, nl: boolean): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(nl ? 'nl-BE' : 'uk-UA', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function korteDatumTijd(ts: number, nl: boolean, metJaar = false): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(nl ? 'nl-BE' : 'uk-UA', {
      day: '2-digit',
      month: 'short',
      ...(metJaar ? { year: 'numeric' } : {}),
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function ukBerichtWoord(n: number): string {
  return pluralUk(n, 'лист', 'листи', 'листів');
}

export function eersteRegel(tekst?: string): string {
  return String(tekst || '').replace(/\s+/g, ' ').trim().slice(0, 140);
}

export function verzamelBerichtenMeta(
  lijst: readonly MailOndubbeldBericht[],
  standaardOnderwerp = 'Без теми',
): Record<string, MailVastgezetBerichtMeta> {
  const meta: Record<string, MailVastgezetBerichtMeta> = {};
  for (const x of lijst) {
    meta[x.id] = {
      onderwerp: x.onderwerp || standaardOnderwerp,
      van: x.van || '',
      ontvangenOp: x.ontvangenOp,
      merk: x.merk,
      accountAdres: x.accountAdres,
    };
  }
  return meta;
}
