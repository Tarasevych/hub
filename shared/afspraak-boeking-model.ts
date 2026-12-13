// AFSPRAAK-001 — спільна модель профілів запису на зустріч, часових слотів, бронювань та валідації.
// Чистий модуль без залежностей від Node.js (безпечний для переглядача і сервера).
// Gedeeld model voor afspraakprofielen, tijdslots, boekingen en validatie (zuiver voor browser en server).

export const AFSPRAAK_BOEKING_VLAG = 'afspraak-boeking-v1' as const;

export const AFSPRAAK_STATUSSEN = ['gepland', 'bevestigd', 'geannuleerd', 'afgerond'] as const;
export type AfspraakBoekingStatus = (typeof AFSPRAAK_STATUSSEN)[number];

export const AFSPRAAK_KALENDER_DOELEN = ['auto', 'google', 'caldav', 'spiegel'] as const;
export type AfspraakKalenderDoel = (typeof AFSPRAAK_KALENDER_DOELEN)[number];

export const AFSPRAAK_KALENDER_BRONNEN = ['spiegel', 'google', 'caldav'] as const;
export type AfspraakKalenderBron = (typeof AFSPRAAK_KALENDER_BRONNEN)[number];

export const AFSPRAAK_SLUG_RE = /^[a-z0-9]([a-z0-9-]{1,46}[a-z0-9])?$/;
export const AFSPRAAK_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export const AFSPRAAK_TIJD_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const AFSPRAAK_DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;

/** День тижня за ISO: 1 = Пн … 7 = Нд. */
export type AfspraakWerkdagConfig = {
  dag: number;
  actief: boolean;
  beginUur: string;
  eindUur: string;
};

export type AfspraakProfiel = {
  id: string;
  userId: string;
  ruimte: 'prive' | 'technisch';
  slug: string;
  titel: string;
  omschrijving: string;
  duurMinuten: number;
  bufferMinuten: number;
  tijdzone: string;
  werkdagen: AfspraakWerkdagConfig[];
  kalenderDoel: AfspraakKalenderDoel;
  kalenderId: string;
  actief: boolean;
  aangemaaktOp: string;
  bijgewerktOp: string;
};

export type AfspraakSlot = {
  startTijd: string;
  eindTijd: string;
  label: string;
  beschikbaar: boolean;
};

export type AfspraakBoeking = {
  id: string;
  userId: string;
  ruimte: 'prive' | 'technisch';
  profielId: string;
  profielSlug?: string;
  profielTitel?: string;
  klantId: string | null;
  klantHref: string | null;
  agendaUid: string | null;
  agendaHref: string | null;
  kalenderBron: AfspraakKalenderBron | null;
  status: AfspraakBoekingStatus;
  startTijd: string;
  eindTijd: string;
  gastNaam: string;
  gastEmail: string;
  notitie: string;
  aangemaaktOp: string;
  bijgewerktOp: string;
};

export const AFSPRAAK_STATUS_LABEL: Readonly<Record<AfspraakBoekingStatus, readonly [uk: string, nl: string]>> = {
  gepland: ['Заплановано', 'Ingepland'],
  bevestigd: ['Підтверджено', 'Bevestigd'],
  geannuleerd: ['Скасовано', 'Geannuleerd'],
  afgerond: ['Завершено', 'Afgerond'],
};

export const AFSPRAAK_DAG_NAMEN: Readonly<Record<number, readonly [uk: string, nl: string]>> = {
  1: ['Понеділок', 'Maandag'],
  2: ['Вівторок', 'Dinsdag'],
  3: ['Середа', 'Woensdag'],
  4: ['Четвер', 'Donderdag'],
  5: ['Пʼятниця', 'Vrijdag'],
  6: ['Субота', 'Zaterdag'],
  7: ['Неділя', 'Zondag'],
};

export const AFSPRAAK_FOUT_TEKST: Readonly<Record<string, readonly [uk: string, nl: string]>> = {
  AFSPRAAK_VLAG_UIT: ['Функцію запису на зустріч (afspraak-boeking-v1) ще не ввімкнено.', 'Afsprakenboeking (afspraak-boeking-v1) is nog niet ingeschakeld.'],
  AFSPRAAK_SLUG_ONGELDIG: ['Некоректна адреса запису (лише латинські літери, цифри та дефіс, 3–48 символів).', 'Ongeldige boekings-slug (alleen kleine letters, cijfers en streepjes, 3–48 tekens).'],
  AFSPRAAK_SLUG_BESTAAT: ['Така адреса запису вже зайнята.', 'Deze boekings-slug is al in gebruik.'],
  AFSPRAAK_TITEL_VEREIST: ['Вкажіть назву типу зустрічі.', 'Geef een titel voor het afspraakprofiel op.'],
  AFSPRAAK_DUUR_ONGELDIG: ['Тривалість зустрічі має бути від 10 до 240 хвилин.', 'De duur van de afspraak moet tussen 10 en 240 minuten liggen.'],
  AFSPRAAK_BUFFER_ONGELDIG: ['Перерва між зустрічами має бути від 0 до 120 хвилин.', 'De buffertijd moet tussen 0 en 120 minuten liggen.'],
  AFSPRAAK_PROFIEL_NIET_GEVONDEN: ['Сторінку запису не знайдено або вона вимкнена.', 'Boekingspagina niet gevonden of uitgeschakeld.'],
  AFSPRAAK_GAST_NAAM_VEREIST: ['Вкажіть ваше імʼя.', 'Vul uw naam in.'],
  AFSPRAAK_GAST_EMAIL_ONGELDIG: ['Вкажіть коректну електронну пошту.', 'Vul een geldig e-mailadres in.'],
  AFSPRAAK_TIJD_ONGELDIG: ['Некоректний часовий інтервал зустрічі.', 'Ongeldig tijdslot voor de afspraak.'],
  AFSPRAAK_SLOT_BEZET: ['Обраний час уже зайнято — виберіть інший вільний проміжок.', 'Het gekozen tijdstip is al bezet — kies een ander vrij slot.'],
  AFSPRAAK_BOEKING_NIET_GEVONDEN: ['Бронювання не знайдено.', 'Boeking niet gevonden.'],
  AFSPRAAK_REEDS_GEANNULEERD: ['Це бронювання вже скасовано.', 'Deze boeking is al geannuleerd.'],
};

const schoonTekst = (waarde: unknown, max: number): string =>
  String(waarde ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);

export function isGeldigeAfspraakSlug(waarde: unknown): boolean {
  return typeof waarde === 'string' && AFSPRAAK_SLUG_RE.test(waarde.trim());
}

export function isGeldigEmail(waarde: unknown): boolean {
  return typeof waarde === 'string' && AFSPRAAK_EMAIL_RE.test(waarde.trim()) && waarde.trim().length <= 254;
}

export function geldigeAfspraakTijdzone(waarde: unknown, terugval = 'Europe/Kyiv'): string {
  const tz = schoonTekst(waarde, 80);
  if (!tz) return terugval;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return terugval;
  }
}

export function standaardWerkdagen(): AfspraakWerkdagConfig[] {
  return [1, 2, 3, 4, 5, 6, 7].map((dag) => ({
    dag,
    actief: dag <= 5,
    beginUur: '09:00',
    eindUur: '17:00',
  }));
}

export function normaliseerWerkdagen(raw: unknown): AfspraakWerkdagConfig[] {
  const basis = standaardWerkdagen();
  if (!Array.isArray(raw) || raw.length === 0) return basis;
  const kaart = new Map<number, AfspraakWerkdagConfig>();
  for (const r of basis) kaart.set(r.dag, r);
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const dag = Math.trunc(Number(o.dag));
    if (dag < 1 || dag > 7) continue;
    const beginUur = AFSPRAAK_TIJD_RE.test(String(o.beginUur || '')) ? String(o.beginUur) : '09:00';
    const eindUur = AFSPRAAK_TIJD_RE.test(String(o.eindUur || '')) ? String(o.eindUur) : '17:00';
    if (beginUur >= eindUur) continue;
    kaart.set(dag, { dag, actief: o.actief !== false, beginUur, eindUur });
  }
  return [1, 2, 3, 4, 5, 6, 7].map((d) => kaart.get(d)!);
}

export function maakSlugUitTitel(titel: string): string {
  const schoon = String(titel || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 44);
  if (AFSPRAAK_SLUG_RE.test(schoon)) return schoon;
  return `zustrich-${Date.now().toString(36).slice(-6)}`;
}

export type GenormaliseerdProfielInvoer = {
  id?: string;
  slug: string;
  titel: string;
  omschrijving: string;
  duurMinuten: number;
  bufferMinuten: number;
  tijdzone: string;
  werkdagen: AfspraakWerkdagConfig[];
  kalenderDoel: AfspraakKalenderDoel;
  kalenderId: string;
  actief: boolean;
};

export function normaliseerProfielInvoer(
  invoer: Record<string, unknown>,
): { ok: true; data: GenormaliseerdProfielInvoer } | { ok: false; fout: string } {
  const titel = schoonTekst(invoer.titel, 140);
  if (!titel) return { ok: false, fout: 'AFSPRAAK_TITEL_VEREIST' };
  const ruweSlug = schoonTekst(invoer.slug, 48).toLowerCase();
  const slug = ruweSlug || maakSlugUitTitel(titel);
  if (!isGeldigeAfspraakSlug(slug)) return { ok: false, fout: 'AFSPRAAK_SLUG_ONGELDIG' };

  const duurMinuten = invoer.duurMinuten === undefined ? 30 : Math.trunc(Number(invoer.duurMinuten));
  if (!Number.isFinite(duurMinuten) || duurMinuten < 10 || duurMinuten > 240) {
    return { ok: false, fout: 'AFSPRAAK_DUUR_ONGELDIG' };
  }
  const bufferMinuten = invoer.bufferMinuten === undefined ? 10 : Math.trunc(Number(invoer.bufferMinuten));
  if (!Number.isFinite(bufferMinuten) || bufferMinuten < 0 || bufferMinuten > 120) {
    return { ok: false, fout: 'AFSPRAAK_BUFFER_ONGELDIG' };
  }

  const doel = String(invoer.kalenderDoel || 'auto').trim();
  const kalenderDoel: AfspraakKalenderDoel = (AFSPRAAK_KALENDER_DOELEN as readonly string[]).includes(doel)
    ? (doel as AfspraakKalenderDoel)
    : 'auto';

  return {
    ok: true,
    data: {
      ...(typeof invoer.id === 'string' && invoer.id.trim() ? { id: invoer.id.trim() } : {}),
      slug,
      titel,
      omschrijving: schoonTekst(invoer.omschrijving, 1200),
      duurMinuten,
      bufferMinuten,
      tijdzone: geldigeAfspraakTijdzone(invoer.tijdzone, 'Europe/Kyiv'),
      werkdagen: normaliseerWerkdagen(invoer.werkdagen),
      kalenderDoel,
      kalenderId: schoonTekst(invoer.kalenderId, 500) || 'primary',
      actief: invoer.actief !== false,
    },
  };
}

export type GenormaliseerdeBoekingInvoer = {
  slug: string;
  startTijd: string;
  eindTijd: string;
  gastNaam: string;
  gastEmail: string;
  notitie: string;
};

export function normaliseerBoekingInvoer(
  invoer: Record<string, unknown>,
  profielDuurMinuten?: number,
): { ok: true; data: GenormaliseerdeBoekingInvoer } | { ok: false; fout: string } {
  const slug = schoonTekst(invoer.slug, 48).toLowerCase();
  if (!isGeldigeAfspraakSlug(slug)) return { ok: false, fout: 'AFSPRAAK_SLUG_ONGELDIG' };
  const gastNaam = schoonTekst(invoer.gastNaam ?? invoer.naam, 160);
  if (!gastNaam) return { ok: false, fout: 'AFSPRAAK_GAST_NAAM_VEREIST' };
  const gastEmail = schoonTekst(invoer.gastEmail ?? invoer.email, 254).toLowerCase();
  if (!isGeldigEmail(gastEmail)) return { ok: false, fout: 'AFSPRAAK_GAST_EMAIL_ONGELDIG' };

  const startMs = Date.parse(String(invoer.startTijd || ''));
  if (!Number.isFinite(startMs)) return { ok: false, fout: 'AFSPRAAK_TIJD_ONGELDIG' };

  let eindMs = Date.parse(String(invoer.eindTijd || ''));
  if (!Number.isFinite(eindMs) && profielDuurMinuten && profielDuurMinuten > 0) {
    eindMs = startMs + profielDuurMinuten * 60_000;
  }
  if (!Number.isFinite(eindMs) || eindMs <= startMs) return { ok: false, fout: 'AFSPRAAK_TIJD_ONGELDIG' };
  if (eindMs - startMs > 8 * 3600_000) return { ok: false, fout: 'AFSPRAAK_TIJD_ONGELDIG' };

  return {
    ok: true,
    data: {
      slug,
      startTijd: new Date(startMs).toISOString(),
      eindTijd: new Date(eindMs).toISOString(),
      gastNaam,
      gastEmail,
      notitie: schoonTekst(invoer.notitie, 2000),
    },
  };
}

/** Вираховує зсув часового поясу відносно UTC у мілісекундах для заданого моменту часу. */
function tijdzoneOffsetMs(tijdzone: string, utcMs: number): number {
  const d = new Date(utcMs);
  const delen = new Intl.DateTimeFormat('en-CA', {
    timeZone: tijdzone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const pak = (type: string) => Number(delen.find((p) => p.type === type)?.value || '0');
  const lokaalAlsUtc = Date.UTC(pak('year'), pak('month') - 1, pak('day'), pak('hour'), pak('minute'), pak('second'));
  return lokaalAlsUtc - utcMs;
}

/** Перетворює локальні (YYYY-MM-DD, HH:MM) у вказаному часовому поясі в точний UTC timestamp (мс). */
export function lokaalNaarUtcMs(datumYmd: string, hhMm: string, tijdzone: string): number {
  const [j, m, d] = datumYmd.split('-').map(Number);
  const [u, min] = hhMm.split(':').map(Number);
  const gok = Date.UTC(j, m - 1, d, u, min, 0, 0);
  const off1 = tijdzoneOffsetMs(tijdzone, gok);
  const herzien = gok - off1;
  const off2 = tijdzoneOffsetMs(tijdzone, herzien);
  return gok - off2;
}

/** ISO-номер дня тижня (1=Пн .. 7=Нд) для дати YYYY-MM-DD. */
export function isoWeekdagVanDatum(datumYmd: string): number {
  if (!AFSPRAAK_DATUM_RE.test(datumYmd)) return 0;
  const [j, m, d] = datumYmd.split('-').map(Number);
  const wd = new Date(Date.UTC(j, m - 1, d, 12, 0, 0)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

function minuutUitHhMm(hhMm: string): number {
  const [u, m] = hhMm.split(':').map(Number);
  return u * 60 + m;
}

function hhMmUitMinuut(minuten: number): string {
  const u = Math.floor(minuten / 60);
  const m = minuten % 60;
  return `${String(u).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Обчислює доступні та зайняті часові проміжки (слоти) на вибрану дату з урахуванням
 * робочих годин профілю, тривалості, буферу та наявних подій/бронювань.
 */
export function berekenBeschikbareSloten(
  profiel: Pick<AfspraakProfiel, 'duurMinuten' | 'bufferMinuten' | 'tijdzone' | 'werkdagen'>,
  datumYmd: string,
  bezetteBlokken: ReadonlyArray<{ start: string; eind: string }>,
): AfspraakSlot[] {
  if (!AFSPRAAK_DATUM_RE.test(datumYmd)) return [];
  const isoDag = isoWeekdagVanDatum(datumYmd);
  const dagCfg = profiel.werkdagen.find((w) => w.dag === isoDag);
  if (!dagCfg || !dagCfg.actief) return [];

  const beginMin = minuutUitHhMm(dagCfg.beginUur);
  const eindMin = minuutUitHhMm(dagCfg.eindUur);
  const duur = Math.max(10, Math.min(240, Math.trunc(profiel.duurMinuten || 30)));
  const buffer = Math.max(0, Math.min(120, Math.trunc(profiel.bufferMinuten || 0)));
  const stap = duur + buffer;
  const tz = geldigeAfspraakTijdzone(profiel.tijdzone, 'Europe/Kyiv');

  const bezet = bezetteBlokken
    .map((b) => ({ s: Date.parse(b.start), e: Date.parse(b.eind) }))
    .filter((b) => Number.isFinite(b.s) && Number.isFinite(b.e) && b.e > b.s);

  const uit: AfspraakSlot[] = [];
  for (let m = beginMin; m + duur <= eindMin; m += stap) {
    const startHhMm = hhMmUitMinuut(m);
    const eindHhMm = hhMmUitMinuut(m + duur);
    const startMs = lokaalNaarUtcMs(datumYmd, startHhMm, tz);
    const eindMs = startMs + duur * 60_000;
    const bufferStart = startMs - buffer * 60_000;
    const bufferEind = eindMs + buffer * 60_000;
    const overlapt = bezet.some((b) => b.s < bufferEind && b.e > bufferStart);
    uit.push({
      startTijd: new Date(startMs).toISOString(),
      eindTijd: new Date(eindMs).toISOString(),
      label: `${startHhMm}–${eindHhMm}`,
      beschikbaar: !overlapt,
    });
  }
  return uit;
}
