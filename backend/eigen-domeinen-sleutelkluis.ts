// Криптографічний модуль сховища ключів (Sleutelkluis) для підсистеми власних доменів (DOMEIN-001, міграції 0345–0346).
// Sleutelkluis-verzegeling en herversleutelaars voor eigen domeinen (uitsluitend dek1. onder de eigen gegevenssleutel per ruimte).

import { alsGebruiker } from './ai-toestemmingen';
import { envKey32 } from '../server/platform/beveiliging';
import {
  SleutelkluisFout,
  herversleutelEnvelop,
  isIngeschakeld,
  ontzegelMetDek,
  registreerHerversleutelaar,
  sleutelOpen,
  verzegelMetDek,
  type KluisLade,
} from './sleutelkluis';
import { SLEUTEL_GESLOTEN_CODE, isDekEnvelop, isServerEnvelop } from '../shared/sleutelkluis';
import type { AiRuimte } from '../shared/ai-ruimte';

export const TABEL_DOMEIN_DNS_KOPPELING = 'app.eigen_domein_dns_koppeling';
export const TABEL_DOMEIN_MAIL_PROFIEL = 'app.eigen_domein_mail_profiel';

export type DomeinDbVraag = (
  sql: string,
  params?: unknown[],
) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;

const SERVER_SLEUTEL_KANDIDATEN = [
  'SLEUTELKLUIS_SLEUTEL_V1',
  'AGENDA_ABONNEMENT_SLEUTEL_V1',
  'MAIL_APP_WACHTWOORD_SLEUTEL_V1',
  'TOTP_ENCRYPTION_KEY_V1',
] as const;

export const domeinRuimte = (ruimte: unknown): AiRuimte => {
  if (ruimte === 'prive' || ruimte === 'technisch') return ruimte;
  throw new SleutelkluisFout('ONGELDIGE_RUIMTE', 400);
};

function veiligeAadSleutel(waarde: string, veld: string): string {
  const schoon = String(waarde ?? '').trim();
  if (!schoon || schoon.includes('|')) {
    throw new SleutelkluisFout(`ONGELDIGE_AAD_${veld}`, 400);
  }
  return schoon;
}

/** Канонічний автентифікований контекст AAD для ключа постачальника DNS власного домену. */
export function domeinDnsKoppelingAad(userId: string, ruimte: AiRuimte, koppelingId: string): string {
  const u = veiligeAadSleutel(userId, 'GEBRUIKER');
  const k = veiligeAadSleutel(koppelingId, 'KOPPELING');
  return `eigen-domein-dns|${domeinRuimte(ruimte)}|${u}|${k}`;
}

/** Канонічний автентифікований контекст AAD для ключа програмного інтерфейсу поштового постачальника домену. */
export function domeinMailApiAad(userId: string, ruimte: AiRuimte, domeinId: string): string {
  const u = veiligeAadSleutel(userId, 'GEBRUIKER');
  const d = veiligeAadSleutel(domeinId, 'DOMEIN');
  return `eigen-domein-mail-api|${domeinRuimte(ruimte)}|${u}|${d}`;
}

/** Канонічний автентифікований контекст AAD для закритих ключів підпису DKIM (Ed25519 + RSA-2048) власного домену. */
export function domeinDkimPriveAad(userId: string, ruimte: AiRuimte, domeinId: string): string {
  const u = veiligeAadSleutel(userId, 'GEBRUIKER');
  const d = veiligeAadSleutel(domeinId, 'DOMEIN');
  return `eigen-domein-dkim|${domeinRuimte(ruimte)}|${u}|${d}`;
}

/** Виконує запити під роллю mijnruimte_app із явно встановленими локальними параметрами app.user_id та app.ruimte. */
export async function inDomeinRuimte<T>(
  userId: string,
  ruimte: AiRuimte,
  werk: (q: DomeinDbVraag) => Promise<T>,
): Promise<T> {
  const r = domeinRuimte(ruimte);
  return alsGebruiker(userId, async (q) => {
    await q("SELECT set_config('app.ruimte', $1, true)", [r]);
    return werk(q as DomeinDbVraag);
  });
}

/**
 * Запечатує секрет власного домену виключно особистим ключем даних простору (DEK -> 'dek1.…').
 * Якщо сховище ключів вимкнене або закрите, повертає чесну помилку без переходу до серверного ключа.
 */
export async function verzegelAlleenMetDek(
  lade: KluisLade,
  klartekst: string,
  aad: string,
): Promise<string> {
  domeinRuimte(lade.ruimte);
  if (!(await isIngeschakeld(lade))) {
    throw new SleutelkluisFout('SLEUTELKLUIS_UIT', 409);
  }
  const dek = sleutelOpen(lade);
  if (!dek) {
    throw new SleutelkluisFout(SLEUTEL_GESLOTEN_CODE, 423);
  }
  return verzegelMetDek(dek, klartekst, aad);
}

/**
 * Розпечатує конверт 'dek1.…' власного домену виключно особистим ключем даних простору (DEK).
 * Відхиляє будь-які не-DEK конверти та перевіряє автентифікований контекст AAD.
 */
export async function ontzegelAlleenMetDek(
  lade: KluisLade,
  envelop: string,
  aad: string,
): Promise<string> {
  domeinRuimte(lade.ruimte);
  if (!isDekEnvelop(envelop)) {
    throw new SleutelkluisFout('ENVELOP_ONGELDIG', 400);
  }
  if (!(await isIngeschakeld(lade))) {
    throw new SleutelkluisFout('SLEUTELKLUIS_UIT', 409);
  }
  const dek = sleutelOpen(lade);
  if (!dek) {
    throw new SleutelkluisFout(SLEUTEL_GESLOTEN_CODE, 423);
  }
  return ontzegelMetDek(dek, envelop, aad);
}

function herversleutelVeldIndienNodig(dek: Buffer, envelop: string, aad: string): string | null {
  for (const sleutelNaam of SERVER_SLEUTEL_KANDIDATEN) {
    if (!envKey32(sleutelNaam)) continue;
    try {
      return herversleutelEnvelop(dek, envelop, aad, sleutelNaam);
    } catch {
      /* інший кандидат ключа середовища */
    }
  }
  return null;
}

// Перевірка цілісності dek1.-конвертів і перешифрування можливих резервних конвертів для ключів постачальників DNS (0345).
registreerHerversleutelaar(TABEL_DOMEIN_DNS_KOPPELING, async (lade, dek) => {
  const ruimte = domeinRuimte(lade.ruimte);
  return inDomeinRuimte(lade.userId, ruimte, async (q) => {
    const { rows } = await q(
      'SELECT id::text AS id, geheim_envelop FROM app.eigen_domein_dns_koppeling WHERE user_id = $1 AND ruimte = $2',
      [lade.userId, ruimte],
    );
    let gevonden = 0;
    let herversleuteld = 0;
    for (const r of rows) {
      const id = String(r.id || '');
      const geheimEnvelop = String(r.geheim_envelop || '');
      if (!id || !geheimEnvelop) continue;
      const aad = domeinDnsKoppelingAad(lade.userId, ruimte, id);
      if (isDekEnvelop(geheimEnvelop)) {
        ontzegelMetDek(dek, geheimEnvelop, aad);
        continue;
      }
      if (!isServerEnvelop(geheimEnvelop)) continue;
      gevonden += 1;
      const nieuw = herversleutelVeldIndienNodig(dek, geheimEnvelop, aad);
      if (!nieuw) continue;
      await q(
        'UPDATE app.eigen_domein_dns_koppeling SET geheim_envelop = $4, bijgewerkt_op = now() WHERE user_id = $1 AND ruimte = $2 AND id = $3::uuid',
        [lade.userId, ruimte, id, nieuw],
      );
      herversleuteld += 1;
    }
    return { gevonden, herversleuteld };
  });
});

// Перевірка цілісності dek1.-конвертів і перешифрування можливих резервних конвертів поштового профілю власного домену (0346).
registreerHerversleutelaar(TABEL_DOMEIN_MAIL_PROFIEL, async (lade, dek) => {
  const ruimte = domeinRuimte(lade.ruimte);
  return inDomeinRuimte(lade.userId, ruimte, async (q) => {
    const { rows } = await q(
      'SELECT domein_id::text AS domein_id, mail_api_geheim_envelop, dkim_prive_envelop FROM app.eigen_domein_mail_profiel WHERE user_id = $1 AND ruimte = $2',
      [lade.userId, ruimte],
    );
    let gevonden = 0;
    let herversleuteld = 0;
    for (const r of rows) {
      const domeinId = String(r.domein_id || '');
      if (!domeinId) continue;
      const mailEnvelop = typeof r.mail_api_geheim_envelop === 'string' ? r.mail_api_geheim_envelop : null;
      const dkimEnvelop = typeof r.dkim_prive_envelop === 'string' ? r.dkim_prive_envelop : null;
      const mailAad = domeinMailApiAad(lade.userId, ruimte, domeinId);
      const dkimAad = domeinDkimPriveAad(lade.userId, ruimte, domeinId);

      if (mailEnvelop && isDekEnvelop(mailEnvelop)) {
        ontzegelMetDek(dek, mailEnvelop, mailAad);
      }
      if (dkimEnvelop && isDekEnvelop(dkimEnvelop)) {
        ontzegelMetDek(dek, dkimEnvelop, dkimAad);
      }

      const mailServer = Boolean(mailEnvelop && isServerEnvelop(mailEnvelop));
      const dkimServer = Boolean(dkimEnvelop && isServerEnvelop(dkimEnvelop));
      if (!mailServer && !dkimServer) continue;

      gevonden += 1;
      const nieuwMail = mailServer && mailEnvelop ? herversleutelVeldIndienNodig(dek, mailEnvelop, mailAad) : mailEnvelop;
      const nieuwDkim = dkimServer && dkimEnvelop ? herversleutelVeldIndienNodig(dek, dkimEnvelop, dkimAad) : dkimEnvelop;
      if ((mailServer && !nieuwMail) || (dkimServer && !nieuwDkim)) continue;

      await q(
        'UPDATE app.eigen_domein_mail_profiel SET mail_api_geheim_envelop = $4, dkim_prive_envelop = $5, bijgewerkt_op = now() WHERE domein_id = $1::uuid AND user_id = $2 AND ruimte = $3',
        [domeinId, lade.userId, ruimte, nieuwMail, nieuwDkim],
      );
      herversleuteld += 1;
    }
    return { gevonden, herversleuteld };
  });
});
