// TELEGRAM-AANMELDEN v1 + ADR-001 (Етап 1) — відв'язування та зміна прив'язки з універсальним захистом
// останнього способу входу (LAST_LOGIN_METHOD_PROTECTED) і запобіжником обов'язкових сповіщень безпеки.
import { getPool } from '../../server/platform/pg';
import { laatsteWegFout } from '../aanmeld-wegen';
import { passkeyRp } from '../toegangssleutels';
import { koppeling as koppelingLezen, koppelingenVanGebruiker, sql, standZetten } from './opslag';
import { audit, siteMelding, accountNaam } from './meldingen';
import { stuur, strook, taalVoor } from './berichten';
import { t, TEKST } from '../../shared/telegram-aanmelden/teksten';
import { isKoppelRecht, type KoppelRecht } from '../../shared/telegram-aanmelden/model';
import { NAAM_RE } from './koppelen';

/** Чи лишається в облікового запису інша активна прив'язка Telegram із правом входу або інший робочий спосіб входу? */
export async function heeftAndereMethode(userId: string, zonderKoppelingId = ''): Promise<boolean> {
  const overigeTg = (await koppelingenVanGebruiker(userId).catch(() => [])).filter(
    (item) => item.id !== zonderKoppelingId && item.stand === 'actief' && item.rechten.includes('aanmelden'),
  );
  if (overigeTg.length > 0) return true;

  const uRij = await getPool('systeem')
    .query<{ sub: string; email: string; role: string }>(
      "SELECT COALESCE(data->>'sub','') AS sub, COALESCE(data->>'email','') AS email, COALESCE(data->>'role','') AS role FROM app.records WHERE tbl = 'users' AND id = $1",
      [userId],
    )
    .catch(() => ({ rows: [] as Array<{ sub: string; email: string; role: string }> }));
  const u = uRij.rows[0];
  const fout = await laatsteWegFout({ id: userId, email: u?.email, role: u?.role }, 'telegram');
  if (fout === 'LAST_LOGIN_METHOD_PROTECTED') return false;
  if (fout === '') {
    if (String(u?.sub || '')) return true;
    const [pk] = await sql('SELECT count(*)::int AS n FROM app.passkeys WHERE user_id = $1 AND rp_id = $2', [userId, passkeyRp().rpId]).catch(() => [{ n: 0 }]);
    if (Number(pk?.n || 0) > 0) return true;
  }
  return fout === '';
}

export async function ontkoppelen(koppelingId: string, door: { userId?: string; telegramId?: string }, bron: 'site' | 'bot' | 'beheer'): Promise<'ok' | 'onbekend' | 'laatste'> {
  const k = await koppelingLezen(koppelingId);
  if (!k || k.stand === 'uitgeschakeld') return 'onbekend';
  if (door.userId && door.userId !== k.user_id && bron !== 'beheer') return 'onbekend';
  if (door.telegramId && door.telegramId !== k.telegram_id) return 'onbekend';
  if (bron !== 'beheer' && k.rechten.includes('aanmelden') && !(await heeftAndereMethode(k.user_id, k.id))) return 'laatste';
  await standZetten(k.id, 'uitgeschakeld', bron === 'beheer' ? 'door-beheer' : 'ontkoppeld');
  await sql("UPDATE app.tg_wijzigingen SET status = 'verlopen', afgehandeld_op = now() WHERE koppeling_id = $1 AND status IN ('open','gezien')", [k.id]);
  await audit(k.user_id, `ontkoppelen.${bron}`, 'success', { koppeling: k.id, telegramId: k.telegram_id });
  await siteMelding(k.user_id, { uk: 'Telegram відв’язано', nl: 'Telegram ontkoppeld' },
    { uk: `Telegram ${k.gebruikersnaam ? `@${k.gebruikersnaam}` : k.telegram_id} відв’язано (${bron === 'bot' ? 'з бота' : bron === 'beheer' ? 'адміністратором' : 'на сайті'}). Якщо це були не ви, перевірте сеанси.`,
      nl: `Telegram ${k.gebruikersnaam ? `@${k.gebruikersnaam}` : k.telegram_id} ontkoppeld (${bron === 'bot' ? 'vanuit de bot' : bron === 'beheer' ? 'door de beheerder' : 'op de site'}). Was u dit niet, controleer dan uw sessies.` });
  if (bron !== 'bot') {
    try { const { taal } = await taalVoor(k.telegram_id); await stuur(k.chat_id, `${strook(await accountNaam(k.user_id), k.kleur, taal)}

${t(TEKST.ontkoppeld, taal)}`, taal); } catch { /* extra */ }
  }
  return 'ok';
}

type KoppelRijMetWaarborg = { beveiliging_melding_verplicht?: boolean };

/** Назва і дозволи власної прив'язки із захистом LAST_LOGIN_METHOD_PROTECTED та beveiliging_melding_verplicht (ADR-001 §2.2, §4.1). */
export async function koppelingAanpassen(userId: string, koppelingId: string, o: { naam?: unknown; rechten?: unknown }): Promise<void> {
  const k = await koppelingLezen(koppelingId);
  if (!k || k.user_id !== userId || k.stand === 'uitgeschakeld') throw new Error('KOPPELING_ONBEKEND');
  const naam = o.naam === undefined ? k.naam : String(o.naam).trim().slice(0, 40);
  if (!NAAM_RE.test(naam)) throw new Error('NAAM_ONGELDIG');
  const rechten: KoppelRecht[] = o.rechten === undefined ? k.rechten : Array.isArray(o.rechten) ? [...new Set(o.rechten.filter(isKoppelRecht))] : k.rechten;
  if (!rechten.length) throw new Error('RECHTEN_LEEG');
  const verplichtMelding = (k as KoppelRijMetWaarborg).beveiliging_melding_verplicht !== false;
  if (verplichtMelding && !rechten.includes('meldingen')) {
    throw new Error('BEVEILIGING_MELDING_VERPLICHT');
  }
  if (k.rechten.includes('aanmelden') && !rechten.includes('aanmelden') && !(await heeftAndereMethode(userId, k.id))) {
    throw new Error('LAST_LOGIN_METHOD_PROTECTED');
  }
  await sql('UPDATE app.tg_koppelingen SET naam = $2, rechten = $3::text[] WHERE id = $1', [k.id, naam, rechten]);
  await audit(userId, 'koppeling.aangepast', 'success', { koppeling: k.id, naam, rechten });
}
