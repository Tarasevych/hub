// TELEGRAM-AANMELDEN v1 — meldingen naar de site (meldingencentrum) en naar alle gekoppelde Telegrams van een account, en het
// rode alarm naar de beheerder. Elke melding zegt: wie, wat, wanneer, waarom, wat het betekent en wat nu.
import { auditToevoegen } from '../../server/platform/audit';
import { meld } from '../melder';
import { eigenaarUserId } from '../integraties-kluis';
import { brusselsTijd } from '../nieuw-apparaat';
import { koppelingenVanGebruiker, sql } from './opslag';
import { knoppenMaken, SITE_BASIS, strook, stuur, taalVoor, type Knop } from './berichten';
import type { KaartSoort } from '../../shared/telegram-aanmelden/model';
import type { BotTekst } from '../../shared/telegram-aanmelden/teksten';
import { TEKST, t } from '../../shared/telegram-aanmelden/teksten';
import { SERVICE_HOSTS } from '../deployment-identiteit';

/** Tijdzone van de getoonde tijd als verschil met UTC («UTC+1», zomer «UTC+2»). Bewust GEEN stadsnaam (eis van de eigenaar 16.11.2026):
 *  «(Брюссель)» achter de tijd werd gelezen als de plaats van het verzoek, terwijl die op een eigen regel staat. */
export const tijdzoneTekst = (ms = Date.now()): string => {
  const deel = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', timeZoneName: 'shortOffset' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value || 'GMT';
  return deel.replace('GMT', 'UTC');
};
export const tijdTekst = (taal: 'uk' | 'nl' | 'beide', ms = Date.now()): string =>
  taal === 'beide' ? `${brusselsTijd(ms, 'uk')} · ${brusselsTijd(ms, 'nl')}` : `${brusselsTijd(ms, taal)} (${tijdzoneTekst(ms)})`;

/** Leesbare accountnaam voor de strook (naam of e-mail; nooit iets geheims). */
export async function accountNaam(userId: string): Promise<string> {
  const [r] = await sql<{ naam: string; email: string }>("SELECT data->>'name' AS naam, data->>'email' AS email FROM app.records WHERE tbl = 'users' AND id = $1", [userId]).catch(() => []);
  return String(r?.naam || r?.email || '').slice(0, 60);
}

export async function siteMelding(userId: string, titel: BotTekst, tekst: BotTekst, link = '/aanmeldmethoden'): Promise<void> {
  await meld(userId, 'security', `${titel.uk} / ${titel.nl}`, `${tekst.uk} / ${tekst.nl}`, `${SITE_BASIS()}${link}`).catch(() => undefined);
}

/** Rood alarm naar de beheerder (eigenaar van de site) + auditregel. */
export async function beheerAlarm(soort: string, details: Record<string, unknown>, tekst: BotTekst): Promise<void> {
  const eigenaar = await eigenaarUserId().catch(() => '');
  await auditToevoegen({ ownerId: eigenaar || null, action: `telegram.alarm.${soort}`.slice(0, 120), type: 'identity', result: 'alarm', details }).catch(() => undefined);
  if (eigenaar) await meld(eigenaar, 'security', '🚨 Telegram: тривога безпеки / beveiligingsalarm', `${tekst.uk} / ${tekst.nl}`, `https://${SERVICE_HOSTS.admin}/sso#telegram-beheer`).catch(() => undefined);
}

/** Закриває попередні непрочитані картки про збій входу Telegram, коли зв’язок уже відновлено. */
export async function sluitOpenTelegramStoringMeldingen(eigenaarId: string): Promise<void> {
  if (!eigenaarId) return;
  await sql(
    `UPDATE app.records
        SET data = jsonb_set(
              jsonb_set(data, '{read}', 'true'::jsonb, true),
              '{readAt}',
              COALESCE(data->'readAt', to_jsonb((extract(epoch from now()) * 1000)::bigint)),
              true
            ),
            updated_at = now()
      WHERE tbl = 'site_notifications'
        AND data->>'recipientUserId' = $1
        AND COALESCE(
              CASE
                WHEN jsonb_typeof(data->'read') = 'boolean' THEN (data->>'read')::boolean
                WHEN lower(COALESCE(data->>'read', '')) IN ('true', 'false') THEN (data->>'read')::boolean
                ELSE false
              END,
              false
            ) = false
        AND (
          COALESCE(data->>'message', '') LIKE '%Вхід через Telegram не працює%'
          OR COALESCE(data->>'message', '') LIKE '%Aanmelden met Telegram werkt niet%'
          OR COALESCE(data->>'message', '') LIKE '%Aanmelden met Telegram werkt al meer dan%'
        )`,
    [eigenaarId],
  ).catch(() => undefined);
  await sql(
    `UPDATE app.melding_ecosysteem_gebeurtenissen
        SET status = 'opgelost',
            bijgewerkt_op = now()
      WHERE user_id = $1
        AND status IN ('nieuw', 'gelezen', 'uitgesteld')
        AND (
          bericht LIKE '%Вхід через Telegram не працює%'
          OR bericht LIKE '%Aanmelden met Telegram werkt niet%'
          OR bericht LIKE '%Aanmelden met Telegram werkt al meer dan%'
        )`,
    [eigenaarId],
  ).catch(() => undefined);
}

/** Спокійне сповіщення про відновлення зв’язку лише після підтвердженого тривалого чи стійкого збою. */
export async function beheerHerstelMelding(details: Record<string, unknown>, tekst: BotTekst): Promise<void> {
  const eigenaar = await eigenaarUserId().catch(() => '');
  if (eigenaar) await sluitOpenTelegramStoringMeldingen(eigenaar);
  await auditToevoegen({ ownerId: eigenaar || null, action: 'telegram.status.hersteld', type: 'identity', result: 'ok', details }).catch(() => undefined);
  if (eigenaar) {
    await meld(
      eigenaar,
      'security',
      '✅ Telegram: зв’язок відновлено / verbinding hersteld',
      `${tekst.uk} / ${tekst.nl}`,
      `https://${SERVICE_HOSTS.admin}/sso#telegram-beheer`,
    ).catch(() => undefined);
  }
}

/** Kaart naar alle gekoppelde Telegrams van een account met recht «meldingen». Fouten per chat stoppen de rest niet. */
export async function naarTelegrams(userId: string, inhoud: (taal: 'uk' | 'nl' | 'beide') => string, kaart: KaartSoort, knoppen?: (telegramId: string, taal: 'uk' | 'nl' | 'beide') => Promise<Knop[][]>, alleenKoppeling?: string, opties?: { stil?: boolean }): Promise<number> {
  const naam = await accountNaam(userId);
  let n = 0;
  for (const k of await koppelingenVanGebruiker(userId)) {
    if (alleenKoppeling && k.id !== alleenKoppeling) continue;
    const verplicht = (k as { beveiliging_melding_verplicht?: boolean }).beveiliging_melding_verplicht !== false;
    if (!verplicht && !k.rechten.includes('meldingen') && !alleenKoppeling) continue;
    try {
      const { taal } = await taalVoor(k.telegram_id);
      const extra = knoppen ? await knoppen(k.telegram_id, taal) : [[{ url: `${SITE_BASIS()}/aanmeldmethoden`, tekst: t(TEKST.knopOpenSite, taal) }]];
      await stuur(k.chat_id, `${strook(naam, k.kleur, taal)}\n\n${inhoud(taal)}`, taal, { kaart, stil: opties?.stil === true, knoppen: await knoppenMaken(k.telegram_id, `melding-${k.id}-${Date.now()}`, extra) });
      n++;
    } catch { /* volgende chat */ }
  }
  return n;
}

export async function audit(userId: string | null, actie: string, resultaat: string, details: Record<string, unknown> = {}): Promise<void> {
  await auditToevoegen({ ownerId: userId, actorId: userId, action: `telegram.${actie}`.slice(0, 120), type: 'identity', result: resultaat, details }).catch(() => undefined);
}
