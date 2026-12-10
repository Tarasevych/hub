// PROACTIEF-002 (10.12.2026) — de POORT van de Proactieve AI-assistent (ПАІ): vlaggen, ruimte, rollen, gebruikerscontext.
// Elke lees- en schrijfactie op app.proactief_* gaat via metGebruiker(): een transactie als mijnruimte_app met app.user_id (strikte RLS).
// De systeempool (mijnruimte_system) heeft BYPASSRLS en wordt in backend/proactief/ NOOIT gebruikt (de test proactief-rls bewaakt dit).
// Zijn de rollen niet gescheiden (appRolActief() onwaar, bv. een server zonder DATABASE_URL_APP), dan WEIGERT de assistent te werken:
// liever niets doen dan als beheerder alle rijen zien.
import { appRolActief } from '../../server/platform/pg';
import { metVerzoek, zetGebruiker, zetRuimte } from '../../server/platform/context';
import { alsGebruiker } from '../ai-toestemmingen';
import { berekenen } from '../vlaggen';
import {
  PROACTIEF_FOUTEN, PROACTIEF_VLAG, PROACTIEF_VLAG_BRIEFING, PROACTIEF_VLAG_BRIEFING_TELEGRAM, PROACTIEF_VLAGGEN,
  type ProactiefFoutCode, type ProactiefVlag,
} from '../../shared/proactief/model';

export type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>;

export class ProactiefFout extends Error {
  readonly code: ProactiefFoutCode;
  readonly status: number;
  /** Korte technische reden zonder persoonsgegevens (bv. «rollen»), alleen voor het antwoord en het journaal. */
  readonly reden?: string;
  constructor(code: ProactiefFoutCode, reden?: string) {
    super(code);
    this.code = code;
    this.status = PROACTIEF_FOUTEN[code];
    this.reden = reden;
  }
}
export const fout = (code: ProactiefFoutCode, reden?: string): never => { throw new ProactiefFout(code, reden); };

type PoortDeps = {
  rollenGescheiden: () => boolean;
  vlaggen: (userId: string) => Promise<Partial<Record<ProactiefVlag, boolean>>>;
  /** De vlag telegram-v2 van de bestaande Telegram-integratie (vereist door proactief-briefing-telegram-v1). Niet in het register = aan,
   *  zoals backend/samenhang/kern.ts het leest. */
  telegramV2: (userId: string) => Promise<boolean>;
  nu: () => number;
};
const standaard: PoortDeps = {
  rollenGescheiden: appRolActief,
  vlaggen: async (userId) => {
    const rijen = await berekenen({ id: userId } as never, [...PROACTIEF_VLAGGEN]);
    const uit: Partial<Record<ProactiefVlag, boolean>> = {};
    for (const r of rijen as Array<{ key?: string; sleutel?: string; value?: unknown }>) {
      const k = String(r.key ?? r.sleutel ?? '') as ProactiefVlag;
      if ((PROACTIEF_VLAGGEN as readonly string[]).includes(k)) uit[k] = r.value === true;
    }
    return uit;
  },
  telegramV2: async (userId) => {
    const rijen = (await berekenen({ id: userId } as never, ['telegram-v2'])) as Array<{ key?: string; sleutel?: string; value?: unknown }>;
    const r = rijen.find((x) => String(x.key ?? x.sleutel ?? '') === 'telegram-v2');
    return r ? r.value === true : true;
  },
  nu: () => Date.now(),
};
let deps: PoortDeps = standaard;
/** Alleen voor tests. null = terug naar de echte afhankelijkheden. */
export function zetPoortDeps(d: Partial<PoortDeps> | null): void { deps = d ? { ...standaard, ...d } : standaard; }
export const nu = (): number => deps.nu();
export const rollenGescheiden = (): boolean => deps.rollenGescheiden();
export const telegramV2Aan = (userId: string): Promise<boolean> => deps.telegramV2(userId).catch(() => false);

/**
 * Vlaggen voor deze mens, met de afhankelijkheden van het register toegepast: een deelvlag telt alleen als de hoofdvlag aan staat,
 * Telegram alleen als de briefing aan staat. Alles wat niet «true» is, is uit.
 */
export async function vlaggenVoor(userId: string): Promise<Record<ProactiefVlag, boolean>> {
  const ruw = await deps.vlaggen(userId).catch(() => ({} as Partial<Record<ProactiefVlag, boolean>>));
  const hoofd = ruw[PROACTIEF_VLAG] === true;
  const uit = {} as Record<ProactiefVlag, boolean>;
  for (const k of PROACTIEF_VLAGGEN) uit[k] = hoofd && ruw[k] === true;
  uit[PROACTIEF_VLAG_BRIEFING_TELEGRAM] = uit[PROACTIEF_VLAG_BRIEFING_TELEGRAM] && uit[PROACTIEF_VLAG_BRIEFING];
  return uit;
}

/** Eén transactie als mijnruimte_app met app.user_id = userId en app.ruimte = prive. Weigert zonder gescheiden rollen. */
export async function metGebruiker<T>(userId: string, fn: (q: Q) => Promise<T>): Promise<T> {
  if (!rollenGescheiden()) fout('PROACTIEF_VLAG_UIT', 'rollen');
  return alsGebruiker(userId, async (q) => {
    await q("SELECT set_config('app.ruimte', 'prive', true)");
    return fn(q as Q);
  });
}

/** Achtergrondwerk (cron) voor één mens: een eigen verzoekcontext met deze gebruiker en ruimte prive, zodat ALLE bestaande
 * modules (meldingen, post, agenda) onder RLS van deze mens werken en nooit als systeem. */
export function inGebruikersContext<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return metVerzoek('CRON proactief-ronde', async () => {
    zetGebruiker(userId, 'proactief');
    zetRuimte('prive');
    return fn();
  });
}
