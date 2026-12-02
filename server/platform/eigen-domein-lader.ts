// DOMEIN-001, Віха 2, частина 2.5 — наповнення сховища власних доменів із бази та оновлення через LISTEN/NOTIFY.
// DOMEIN-001, mijlpaal 2, deel 2.5 — het register van eigen domeinen vullen uit de database en verversen via LISTEN/NOTIFY.
//
// Порядок · Werking:
//   • раз на хвилину (і одразу під час старту) читається загальний стан прапорця eigen-domeinen-v1 (app.feature_flags.aan);
//     elke minuut (en meteen bij de start) wordt de algemene vlagstand gelezen;
//   • прапорець вимкнено або помилка = сховище порожнє, поріг нічого не обробляє (поведінка як раніше);
//     vlag uit of fout = leeg register, de poort handelt niets af (oud gedrag);
//   • прапорець увімкнено = читаються лише активні домени з підтвердженим TXT (системна роль, без ключів і секретів);
//     vlag aan = alleen actieve domeinen met bevestigde TXT worden gelezen (systeemrol, zonder sleutels of geheimen);
//   • спускові обробники міграцій 0344 і 0346 надсилають pg_notify('eigen_domeinen_gewijzigd'); окреме з'єднання слухає канал
//     і перечитує сховище не частіше ніж раз на 250 мс; обрив з'єднання = нова спроба через 5 с, а хвилинне перечитування
//     лишається запасним шляхом.
//     de triggers uit 0344 en 0346 sturen pg_notify; een aparte verbinding luistert en herleest hoogstens eens per 250 ms;
//     bij een verbroken verbinding een nieuwe poging na 5 s, en de herlezing per minuut blijft als reserve.
import pg from 'pg';
import { getPool, poolUrl } from './pg';
import type { EigenDomeinRegister, RegisterInvoer } from './eigen-domein-poort';

export const EIGEN_DOMEINEN_VLAG = 'eigen-domeinen-v1';
export const EIGEN_DOMEINEN_KANAAL = 'eigen_domeinen_gewijzigd';
/** Запобіжна межа кількості рядків. · Veiligheidsgrens voor het aantal rijen. */
export const MAX_DOMEINEN_IN_GEHEUGEN = 5000;

/** Лише поля для маршрутизації; жодних конвертів dek1. чи маркерів. · Alleen routeringsvelden; geen enveloppen of tokens. */
export const DOMEINEN_SQL = `
SELECT d.id::text AS id, d.user_id, d.domein_ascii, d.domein_unicode, d.routering_modus, d.taal_bundel, d.status, d.txt_bevestigd_op,
  COALESCE((
    SELECT json_agg(json_build_object(
      'subdomein_ascii', r.subdomein_ascii, 'pad_voorvoegsel', r.pad_voorvoegsel, 'doel_dienst', r.doel_dienst,
      'vaste_tab', r.vaste_tab, 'doel_pad_code', r.doel_pad_code, 'tab_aliassen', r.tab_aliassen, 'actief', r.actief
    ) ORDER BY r.subdomein_ascii, r.pad_voorvoegsel)
    FROM app.eigen_domein_routes r
    WHERE r.domein_id = d.id AND r.user_id = d.user_id AND r.ruimte = d.ruimte
  ), '[]'::json) AS routes,
  (
    SELECT json_build_object('mta_sts_modus', m.mta_sts_modus, 'mta_sts_mx', m.mta_sts_mx, 'mta_sts_max_age', m.mta_sts_max_age)
    FROM app.eigen_domein_mail_profiel m
    WHERE m.domein_id = d.id AND m.user_id = d.user_id AND m.ruimte = d.ruimte
  ) AS mail
FROM app.eigen_domeinen d
WHERE d.status = 'actief' AND d.txt_bevestigd_op IS NOT NULL
ORDER BY d.aangemaakt_op
LIMIT ${MAX_DOMEINEN_IN_GEHEUGEN}`;

type Rij = RegisterInvoer['domein'] & { routes: RegisterInvoer['routes'] | null; mail: RegisterInvoer['mail'] };
export const rijNaarInvoer = (r: Rij): RegisterInvoer => {
  const { routes, mail, ...domein } = r;
  return { domein, routes: Array.isArray(routes) ? routes : [], mail: mail ?? null };
};

export type LaderBronnen = {
  leesVlag: () => Promise<boolean>;
  leesDomeinen: () => Promise<RegisterInvoer[]>;
  /** Підписка на зміни; повертає функцію відписки. · Abonnement op wijzigingen; geeft een afmeldfunctie terug. */
  luister: (opWijziging: () => void, opFout: (fout: Error) => void) => Promise<() => Promise<void>>;
};

/** Справжні джерела: база PostgreSQL під системною роллю. · Echte bronnen: PostgreSQL onder de systeemrol. */
export const databaseBronnen = (): LaderBronnen => ({
  leesVlag: async () => {
    const { rows } = await getPool('systeem').query('SELECT aan FROM app.feature_flags WHERE sleutel = $1', [EIGEN_DOMEINEN_VLAG]);
    return (rows[0] as { aan?: boolean } | undefined)?.aan === true;
  },
  leesDomeinen: async () => {
    const { rows } = await getPool('systeem').query(DOMEINEN_SQL);
    return (rows as Rij[]).map(rijNaarInvoer);
  },
  luister: async (opWijziging, opFout) => {
    const client = new pg.Client({ connectionString: poolUrl('systeem'), application_name: 'mijn-ruimte-eigen-domeinen' });
    client.on('notification', (n) => { if (n.channel === EIGEN_DOMEINEN_KANAAL) opWijziging(); });
    client.on('error', (e) => opFout(e));
    client.on('end', () => opFout(new Error('VERBINDING_GESLOTEN')));
    await client.connect();
    await client.query(`LISTEN ${EIGEN_DOMEINEN_KANAAL}`);
    return async () => { client.removeAllListeners('end'); await client.end().catch(() => undefined); };
  },
});

export type LaderStand = { vlagAan: boolean; domeinen: number; hosts: number; luistert: boolean; laatsteFout: string };

/**
 * Керує одним сховищем. zetVlag передає стан прапорця порогу (server/start.ts → zetEigenDomeinenVlag).
 * Beheert één register. zetVlag geeft de vlagstand door aan de poort.
 */
export function maakEigenDomeinLader(register: EigenDomeinRegister, zetVlag: (aan: boolean) => void, bronnen: LaderBronnen, opties: { debounceMs?: number; herverbindMs?: number } = {}) {
  const debounceMs = opties.debounceMs ?? 250, herverbindMs = opties.herverbindMs ?? 5000;
  const stand: LaderStand = { vlagAan: false, domeinen: 0, hosts: 0, luistert: false, laatsteFout: '' };
  let afmelden: (() => Promise<void>) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let herverbind: ReturnType<typeof setTimeout> | null = null;
  let bezig: Promise<void> | null = null, opnieuw = false, gestopt = false;

  const leeg = () => { register.vervang([]); stand.domeinen = 0; stand.hosts = 0; };

  async function verversEenmaal(): Promise<void> {
    let aan = false;
    try { aan = (await bronnen.leesVlag()) === true; } catch (e) { stand.laatsteFout = `vlag: ${(e as Error).message}`; aan = false; }
    if (!aan) { stand.vlagAan = false; zetVlag(false); leeg(); await stopLuisteren(); return; }
    try {
      const invoer = await bronnen.leesDomeinen();
      register.vervang(invoer);
      stand.domeinen = invoer.length; stand.hosts = register.aantalHosts;
      stand.vlagAan = true; zetVlag(true);
      stand.laatsteFout = '';
    } catch (e) {
      // Помилка читання: поріг вимикається, щоб не віддати застарілу карту. · Leesfout: poort uit, geen verouderde kaart.
      stand.laatsteFout = `domeinen: ${(e as Error).message}`; stand.vlagAan = false; zetVlag(false); leeg();
      return;
    }
    await beginLuisteren();
  }

  /** Перечитати зараз; паралельні виклики зливаються в один наступний прохід. · Nu herlezen; gelijktijdige aanroepen worden samengevoegd. */
  function ververs(): Promise<void> {
    if (bezig) { opnieuw = true; return bezig; }
    bezig = (async () => {
      do { opnieuw = false; await verversEenmaal(); } while (opnieuw && !gestopt);
    })().finally(() => { bezig = null; });
    return bezig;
  }

  function wijzigingOntvangen(): void {
    if (gestopt) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void ververs(); }, debounceMs);
  }

  async function beginLuisteren(): Promise<void> {
    if (afmelden || gestopt || herverbind) return;
    try {
      afmelden = await bronnen.luister(wijzigingOntvangen, (fout) => {
        stand.laatsteFout = `luisteren: ${fout.message}`; stand.luistert = false;
        const oud = afmelden; afmelden = null; if (oud) void oud();
        if (!gestopt && !herverbind) herverbind = setTimeout(() => { herverbind = null; void ververs(); }, herverbindMs);
      });
      stand.luistert = true;
    } catch (e) {
      stand.laatsteFout = `luisteren: ${(e as Error).message}`; stand.luistert = false;
      if (!gestopt && !herverbind) herverbind = setTimeout(() => { herverbind = null; void ververs(); }, herverbindMs);
    }
  }

  async function stopLuisteren(): Promise<void> {
    const oud = afmelden; afmelden = null; stand.luistert = false;
    if (oud) await oud().catch(() => undefined);
  }

  async function stop(): Promise<void> {
    gestopt = true;
    if (timer) clearTimeout(timer);
    if (herverbind) clearTimeout(herverbind);
    timer = null; herverbind = null;
    await stopLuisteren();
  }

  return { ververs, wijzigingOntvangen, stop, stand: (): LaderStand => ({ ...stand }) };
}

let gestart = false;
/** Під час старту сервера: одразу прочитати й далі щохвилини. Ніколи не зупиняє старт. · Bij de start; faalt nooit. */
export function startEigenDomeinLader(register: EigenDomeinRegister, zetVlag: (aan: boolean) => void, intervalMs = 60_000): void {
  if (gestart) return;
  gestart = true;
  const lader = maakEigenDomeinLader(register, zetVlag, databaseBronnen());
  const ronde = () => { lader.ververs().catch((e) => console.error('[eigen-domeinen] verversen mislukt:', (e as Error).message)); };
  ronde();
  setInterval(ronde, intervalMs).unref();
}
