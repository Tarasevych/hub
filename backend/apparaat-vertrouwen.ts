// ADR-001 (Етап 4, §6.1–6.2, §10.2–10.8): спільна служба оцінки довіри пристроїв без клієнтських відбитків.
//   • Єдиний криптографічний сигнал відомого пристрою — HttpOnly cookie __Secure-tsv_apparaat (SHA-256 -> app.bekende_apparaten.sleutel).
//   • Повна відмова від клієнтських відбитків: Canvas, WebGL, розмір екрана та User-Agent НІКОЛИ не впливають на оцінку довіри.
//   • Повертає vertrouwensScore (0..100), рівень ('hoog' | 'middel' | 'laag'), рішення ('toestaan' | 'locatie_bevestigen' | 'extra_factor'),
//     рекомендовану контекстну сцену EmailCodeContext та прозорий перелік серверних чинників.
//   • Містить серверне 30-хвилинне сховище підтвердженого місцезнаходження для транзакції входу (округлені координати для приватності)
//     та перехідники AanmeldVertrouwenAdapter для всіх способів входу (password, google, passkey, telegram, oauth, email_code).
import { getPool } from '../server/platform/pg';
import { apparaatCookieHash } from './apparaat-cookie';
import type { EmailCodeContext } from './email-bevestiging-dienst';
import { apparaatCookieSleutel } from './nieuw-apparaat';

export type VertrouwensNiveau = 'hoog' | 'middel' | 'laag';
export type VertrouwensBeslissing = 'toestaan' | 'locatie_bevestigen' | 'extra_factor';
export type AanmeldVertrouwenMethode = 'password' | 'google' | 'passkey' | 'telegram' | 'oauth' | 'email_code';

export type TransactiePlaatsBewijs = {
  transactieId: string;
  userId: string;
  afgerondeLat: number;
  afgerondeLon: number;
  nauwkeurigheidM: number;
  bevestigdOp: number;
  verlooptOp: number;
};

export const PLAATS_CACHE_TTL_MS = 30 * 60 * 1000;
export const STANDAARD_INACTIEF_DAGEN = 90;

const transactiePlaatsGeheugen = new Map<string, TransactiePlaatsBewijs>();

function plaatsSleutel(transactieId: string, userId: string): string {
  return `${String(userId || '').trim()}|${String(transactieId || '').trim()}`;
}

/**
 * Зберігає підтвердження геолокації на сервері на 30 хвилин у прив’язці до транзакції входу (ADR-001 §6.2):
 * координати округлюються до 2 знаків після коми (~1,1 км) задля приватності й повторно використовуються після оновлення сторінки.
 */
export function bewaarTransactiePlaatsBevestiging(o: {
  transactieId: string;
  userId: string;
  lat: number;
  lon: number;
  nauwkeurigheidM?: number;
  nu?: number;
}): TransactiePlaatsBewijs | null {
  const tx = String(o.transactieId || '').trim().slice(0, 120);
  const uid = String(o.userId || '').trim().slice(0, 120);
  if (!tx || !uid || !Number.isFinite(o.lat) || !Number.isFinite(o.lon)) return null;
  if (o.lat < -90 || o.lat > 90 || o.lon < -180 || o.lon > 180) return null;
  const nu = o.nu ?? Date.now();
  // Очищення прострочених записів перед вставкою (захист пам’яті).
  if (transactiePlaatsGeheugen.size > 500) {
    for (const [k, v] of transactiePlaatsGeheugen) {
      if (v.verlooptOp <= nu) transactiePlaatsGeheugen.delete(k);
    }
  }
  const bewijs: TransactiePlaatsBewijs = {
    transactieId: tx,
    userId: uid,
    afgerondeLat: Math.round(o.lat * 100) / 100,
    afgerondeLon: Math.round(o.lon * 100) / 100,
    nauwkeurigheidM: Math.max(0, Math.min(50_000, Math.round(Number(o.nauwkeurigheidM || 0)))),
    bevestigdOp: nu,
    verlooptOp: nu + PLAATS_CACHE_TTL_MS,
  };
  transactiePlaatsGeheugen.set(plaatsSleutel(tx, uid), bewijs);
  return bewijs;
}

export function leesTransactiePlaatsBevestiging(
  transactieId: string,
  userId: string,
  nu = Date.now(),
): TransactiePlaatsBewijs | null {
  const k = plaatsSleutel(transactieId, userId);
  const hit = transactiePlaatsGeheugen.get(k);
  if (!hit) return null;
  if (hit.verlooptOp <= nu) {
    transactiePlaatsGeheugen.delete(k);
    return null;
  }
  return hit;
}

export function wisTransactiePlaatsCache(): void {
  transactiePlaatsGeheugen.clear();
}

export type ApparaatVertrouwenSignalen = {
  apparaatAanwezig: boolean;
  apparaatBevestigd: boolean;
  apparaatLeeftijdDagen: number;
  dagenSindsLaatstGezien: number | null;
  succesvolleSessiesAantal: number;
  bekendeLanden: ReadonlySet<string>;
  huidigLand: string;
  anderSchermOfAnoniemNetwerk: boolean;
  plaatsBevestigdInTransactie: boolean;
  actieveBlokkadesAantal: number;
  recentNee24uAantal: number;
  recentNee7dAantal: number;
  inactiefDrempelDagen: number;
};

export type ApparaatVertrouwenUitslag = {
  vertrouwensScore: number;
  niveau: VertrouwensNiveau;
  beslissing: VertrouwensBeslissing;
  contextAdvies: EmailCodeContext;
  apparaatCookieGeldig: boolean;
  apparaatVerlopenInactief: boolean;
  landGewijzigd: boolean;
  plaatsBevestigd: boolean;
  verplichtCodeVoorNieuw7d: boolean;
  factoren: string[];
};

export type ApparaatVertrouwenInvoer = {
  userId: string;
  event?: Record<string, unknown> | null;
  transactieId?: string;
  anderScherm?: boolean;
  stapOpActie?: boolean;
  inactiefDrempelDagen?: number;
  nu?: number;
  /** Необов’язкові вже зібрані серверні сигнали (для детермінованих модульних випробувань без БД). */
  voorgeladenSignalen?: Partial<ApparaatVertrouwenSignalen>;
};

function leesHeaderWaarde(event: Record<string, unknown> | null | undefined, naam: string): string {
  const headers = ((event as { headers?: Record<string, unknown> } | null)?.headers || {}) as Record<string, unknown>;
  const laag = naam.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === laag) return String(v ?? '').trim();
  }
  return '';
}

/** Зчитує поріг неактивності пристроїв із app.email_kanaal_bestuur (типово 90 днів, ADR-001 §10.8). */
export async function leesInactiefDrempelDagen(): Promise<number> {
  try {
    const r = await getPool('systeem').query<{ inactief_dagen: number }>(
      "SELECT inactief_dagen FROM app.email_kanaal_bestuur WHERE id = 'globaal' LIMIT 1",
    );
    const n = Number(r.rows[0]?.inactief_dagen || STANDAARD_INACTIEF_DAGEN);
    return Number.isFinite(n) && n >= 7 && n <= 730 ? Math.round(n) : STANDAARD_INACTIEF_DAGEN;
  } catch {
    return STANDAARD_INACTIEF_DAGEN;
  }
}

/** Чисте детерміноване обчислення оцінки довіри (0..100) виключно із серверних сигналів (ADR-001 §6.1, §10.0–10.9). */
export function berekenApparaatVertrouwenUitSignalen(
  s: ApparaatVertrouwenSignalen,
  opties: { methode?: AanmeldVertrouwenMethode; stapOpActie?: boolean } = {},
): ApparaatVertrouwenUitslag {
  const factoren: string[] = [];
  let score = 0;

  const drempel = Math.max(7, Math.min(730, s.inactiefDrempelDagen || STANDAARD_INACTIEF_DAGEN));
  const inactiefVerlopen =
    s.dagenSindsLaatstGezien !== null && s.dagenSindsLaatstGezien > drempel;

  const apparaatCookieGeldig = s.apparaatAanwezig && !inactiefVerlopen;
  if (inactiefVerlopen) {
    factoren.push('inactief_verlopen');
  } else if (s.apparaatAanwezig && s.apparaatBevestigd) {
    score += 55;
    factoren.push('apparaat_cookie_bevestigd');
    if (s.apparaatLeeftijdDagen >= 7) {
      score += 10;
      factoren.push('apparaat_leeftijd_7d_plus');
    }
  } else if (s.apparaatAanwezig) {
    score += 35;
    factoren.push('apparaat_cookie_aanwezig');
  } else {
    factoren.push('nieuw_apparaat_zonder_cookie');
  }

  if (s.succesvolleSessiesAantal >= 3) {
    score += 15;
    factoren.push('login_historie_3_plus');
  } else if (s.succesvolleSessiesAantal >= 1) {
    score += 8;
    factoren.push('login_historie_aanwezig');
  }

  const huidigLand = String(s.huidigLand || '').trim().toUpperCase();
  let landGewijzigd = false;
  if (huidigLand && huidigLand !== 'XX' && huidigLand !== 'T1') {
    if (s.bekendeLanden.size > 0) {
      if (s.bekendeLanden.has(huidigLand)) {
        score += 15;
        factoren.push('land_komt_overeen');
      } else {
        landGewijzigd = true;
        score -= 35;
        factoren.push('afwijkend_land');
      }
    } else {
      score += 5;
      factoren.push('eerste_land_registratie');
    }
  } else if (huidigLand === 'T1') {
    landGewijzigd = true;
    score -= 40;
    factoren.push('anoniem_netwerk_tor');
  }

  if (s.anderSchermOfAnoniemNetwerk) {
    score -= 35;
    factoren.push('afstand_of_ander_scherm');
  }

  if (s.plaatsBevestigdInTransactie) {
    score += 10;
    factoren.push('plaats_sessie_30m');
  }

  if (s.actieveBlokkadesAantal > 0) {
    score -= 30;
    factoren.push('actieve_blokkade');
  }

  const verplichtCodeVoorNieuw7d = s.recentNee24uAantal >= 2 || s.recentNee7dAantal >= 2;
  if (s.recentNee24uAantal > 0) {
    score -= 40;
    factoren.push('recent_dit_ben_ik_niet_24u');
  } else if (s.recentNee7dAantal > 0) {
    score -= 20;
    factoren.push('recent_dit_ben_ik_niet_7d');
  }

  if (opties.methode === 'passkey' && !s.anderSchermOfAnoniemNetwerk && !inactiefVerlopen) {
    score += 20;
    factoren.push('cryptografische_passkey');
  }

  const begrensd = Math.max(0, Math.min(100, Math.round(score)));

  // Визначення рівня довіри: 'hoog' вимагає підтвердженого cookie, >= 3 успішних входів і відсутності свіжих тривог (§10.2).
  let niveau: VertrouwensNiveau = 'laag';
  if (
    begrensd >= 75 &&
    apparaatCookieGeldig &&
    s.apparaatBevestigd &&
    s.succesvolleSessiesAantal >= 3 &&
    s.recentNee24uAantal === 0 &&
    !landGewijzigd &&
    !s.anderSchermOfAnoniemNetwerk
  ) {
    niveau = 'hoog';
  } else if (begrensd >= 45 && !inactiefVerlopen && (!s.anderSchermOfAnoniemNetwerk || s.plaatsBevestigdInTransactie)) {
    niveau = 'middel';
  }

  // Рекомендована контекстна сцена розділу 10 ADR-001.
  let contextAdvies: EmailCodeContext = 'nieuw_apparaat';
  if (opties.stapOpActie) {
    contextAdvies = 'stap_op_actie';
  } else if (inactiefVerlopen) {
    contextAdvies = 'terugkeer_inactief';
  } else if (landGewijzigd || s.anderSchermOfAnoniemNetwerk) {
    contextAdvies = 'afstand_inlog';
  } else if (apparaatCookieGeldig && begrensd >= 60 && !verplichtCodeVoorNieuw7d) {
    contextAdvies = 'bekend_apparaat';
  } else {
    contextAdvies = 'nieuw_apparaat';
  }

  // Рішення адаптера (§6.2): оцінка довіри може лише посилити вимоги таблиці §10.1, але ніколи їх не послаблює.
  let beslissing: VertrouwensBeslissing = 'extra_factor';
  if (opties.stapOpActie) {
    beslissing = opties.methode === 'passkey' && niveau === 'hoog' ? 'toestaan' : 'extra_factor';
  } else if (inactiefVerlopen || s.anderSchermOfAnoniemNetwerk || s.recentNee24uAantal > 0) {
    beslissing = 'extra_factor';
  } else if (landGewijzigd) {
    beslissing = s.plaatsBevestigdInTransactie && apparaatCookieGeldig && begrensd >= 50 ? 'locatie_bevestigen' : 'extra_factor';
  } else if (contextAdvies === 'bekend_apparaat' && begrensd >= 60) {
    beslissing = 'toestaan';
  } else if (opties.methode === 'passkey' && begrensd >= 60 && !verplichtCodeVoorNieuw7d) {
    beslissing = 'toestaan';
  } else if (opties.methode === 'telegram' && !s.plaatsBevestigdInTransactie && begrensd >= 45 && !verplichtCodeVoorNieuw7d) {
    beslissing = 'locatie_bevestigen';
  } else {
    beslissing = 'extra_factor';
  }

  return {
    vertrouwensScore: begrensd,
    niveau,
    beslissing,
    contextAdvies,
    apparaatCookieGeldig,
    apparaatVerlopenInactief: inactiefVerlopen,
    landGewijzigd,
    plaatsBevestigd: s.plaatsBevestigdInTransactie,
    verplichtCodeVoorNieuw7d,
    factoren,
  };
}

/** Збирає перевірені серверні сигнали з PostgreSQL і заголовків Cloudflare та обчислює оцінку довіри пристрою. */
export async function evalueerApparaatVertrouwen(
  invoer: ApparaatVertrouwenInvoer,
  methode?: AanmeldVertrouwenMethode,
): Promise<ApparaatVertrouwenUitslag> {
  const nu = invoer.nu ?? Date.now();
  const userId = String(invoer.userId || '').trim();
  const huidigLand = leesHeaderWaarde(invoer.event, 'cf-ipcountry').toUpperCase();
  const plaatsUitCache = invoer.transactieId
    ? leesTransactiePlaatsBevestiging(invoer.transactieId, userId, nu) !== null
    : false;

  if (invoer.voorgeladenSignalen && !userId) {
    const basis: ApparaatVertrouwenSignalen = {
      apparaatAanwezig: false,
      apparaatBevestigd: false,
      apparaatLeeftijdDagen: 0,
      dagenSindsLaatstGezien: null,
      succesvolleSessiesAantal: 0,
      bekendeLanden: new Set(),
      huidigLand,
      anderSchermOfAnoniemNetwerk: Boolean(invoer.anderScherm),
      plaatsBevestigdInTransactie: plaatsUitCache,
      actieveBlokkadesAantal: 0,
      recentNee24uAantal: 0,
      recentNee7dAantal: 0,
      inactiefDrempelDagen: invoer.inactiefDrempelDagen ?? STANDAARD_INACTIEF_DAGEN,
      ...invoer.voorgeladenSignalen,
    };
    return berekenApparaatVertrouwenUitSignalen(basis, { methode, stapOpActie: invoer.stapOpActie });
  }

  const pool = getPool('systeem');
  const cookieHash = invoer.event ? apparaatCookieHash(invoer.event) : '';
  const sleutel = userId && cookieHash ? apparaatCookieSleutel(userId, cookieHash) : '';
  const drempelDagen = invoer.inactiefDrempelDagen ?? (await leesInactiefDrempelDagen());

  let apparaatAanwezig = false;
  let apparaatBevestigd = false;
  let apparaatLeeftijdDagen = 0;
  let dagenSindsLaatstGezien: number | null = null;
  let succesvolleSessiesAantal = 0;
  const bekendeLanden = new Set<string>();
  let actieveBlokkadesAantal = 0;
  let recentNee24uAantal = 0;
  let recentNee7dAantal = 0;

  if (userId) {
    if (sleutel) {
      const ar = await pool
        .query<{ eerst_gezien: Date; laatst_gezien: Date; bevestigd_op: Date | null }>(
          `SELECT eerst_gezien, laatst_gezien, bevestigd_op
             FROM app.bekende_apparaten
            WHERE user_id = $1 AND sleutel = $2
            LIMIT 1`,
          [userId, sleutel],
        )
        .catch(() => ({ rows: [] }));
      const rij = ar.rows[0];
      if (rij) {
        apparaatAanwezig = true;
        apparaatBevestigd = Boolean(rij.bevestigd_op);
        apparaatLeeftijdDagen = Math.max(0, (nu - new Date(rij.eerst_gezien).getTime()) / 86_400_000);
        dagenSindsLaatstGezien = Math.max(0, (nu - new Date(rij.laatst_gezien).getTime()) / 86_400_000);
      }
    }

    if (dagenSindsLaatstGezien === null) {
      const laatstR = await pool
        .query<{ laatst: Date | null }>(
          'SELECT max(laatst_gezien) AS laatst FROM app.bekende_apparaten WHERE user_id = $1',
          [userId],
        )
        .catch(() => ({ rows: [] }));
      if (laatstR.rows[0]?.laatst) {
        dagenSindsLaatstGezien = Math.max(0, (nu - new Date(laatstR.rows[0].laatst).getTime()) / 86_400_000);
      }
    }

    const sessR = await pool
      .query<{ data: Record<string, unknown> }>(
        `SELECT data
           FROM app.records
          WHERE tbl = 'owner_service_sessions_v1' AND data->>'userId' = $1
          LIMIT 50`,
        [userId],
      )
      .catch(() => ({ rows: [] }));
    succesvolleSessiesAantal = sessR.rows.length;
    for (const sr of sessR.rows) {
      const land = String(
        (sr.data?.location as { country?: unknown } | undefined)?.country || sr.data?.country || '',
      )
        .trim()
        .toUpperCase();
      if (/^[A-Z]{2}$/.test(land) && land !== 'XX') bekendeLanden.add(land);
    }

    const [blkR, neeR] = await Promise.all([
      pool
        .query<{ n: number }>(
          `SELECT count(*)::int AS n
             FROM app.email_code_blokkades
            WHERE user_id = $1 AND vrijgegeven_op IS NULL
              AND (handmatig_vereist = true OR geblokkeerd_tot > now())`,
          [userId],
        )
        .catch(() => ({ rows: [{ n: 0 }] })),
      pool
        .query<{ n24: number; n7d: number }>(
          `SELECT
             count(*) FILTER (WHERE gebruikt_op > now() - interval '24 hours')::int AS n24,
             count(*) FILTER (WHERE gebruikt_op > now() - interval '7 days')::int AS n7d
           FROM app.email_aanmeld_codes
          WHERE user_id = $1 AND reden = 'email_actie_nee'`,
          [userId],
        )
        .catch(() => ({ rows: [{ n24: 0, n7d: 0 }] })),
    ]);
    actieveBlokkadesAantal = Number(blkR.rows[0]?.n || 0);
    recentNee24uAantal = Number(neeR.rows[0]?.n24 || 0);
    recentNee7dAantal = Number(neeR.rows[0]?.n7d || 0);
  }

  const signalen: ApparaatVertrouwenSignalen = {
    apparaatAanwezig,
    apparaatBevestigd,
    apparaatLeeftijdDagen,
    dagenSindsLaatstGezien,
    succesvolleSessiesAantal,
    bekendeLanden,
    huidigLand,
    anderSchermOfAnoniemNetwerk: Boolean(invoer.anderScherm),
    plaatsBevestigdInTransactie: plaatsUitCache,
    actieveBlokkadesAantal,
    recentNee24uAantal,
    recentNee7dAantal,
    inactiefDrempelDagen: drempelDagen,
    ...invoer.voorgeladenSignalen,
  };

  return berekenApparaatVertrouwenUitSignalen(signalen, {
    methode,
    stapOpActie: invoer.stapOpActie,
  });
}

// ------------------------------------------------------------------------------------------------ адаптери способів входу (§6.2)
export interface AanmeldVertrouwenAdapter {
  readonly methode: AanmeldVertrouwenMethode;
  evalueer(invoer: ApparaatVertrouwenInvoer): Promise<ApparaatVertrouwenUitslag>;
}

export function maakAanmeldVertrouwenAdapter(methode: AanmeldVertrouwenMethode): AanmeldVertrouwenAdapter {
  return Object.freeze({
    methode,
    evalueer: (invoer: ApparaatVertrouwenInvoer) => evalueerApparaatVertrouwen(invoer, methode),
  });
}

export const AANMELD_VERTROUWEN_ADAPTERS: Readonly<Record<AanmeldVertrouwenMethode, AanmeldVertrouwenAdapter>> =
  Object.freeze({
    password: maakAanmeldVertrouwenAdapter('password'),
    google: maakAanmeldVertrouwenAdapter('google'),
    passkey: maakAanmeldVertrouwenAdapter('passkey'),
    telegram: maakAanmeldVertrouwenAdapter('telegram'),
    oauth: maakAanmeldVertrouwenAdapter('oauth'),
    email_code: maakAanmeldVertrouwenAdapter('email_code'),
  });
