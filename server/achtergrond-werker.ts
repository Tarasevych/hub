// PERF-001 (RELEASE-001 M2): achtergrondwerker (worker_thread) voor zwaar werk ZONDER DEK's.
//
// Draait niet-DEK achtergrondtaken (root-audit, diagnose-opruimen, apparaat-opruimen, Telegram-statusronde, SIEM-export)
// in een aparte Worker-thread zodat JSON-parsing, opschonen en serialisatie de hoofdthread van de HTTP-server nooit blokkeren.
// DEK-gebonden werk (sleutelkluisAchtergrondRonde) blijft strikt in het HTTP-proces (geen sleutel op schijf of over draad).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

export type AchtergrondTaakNaam = 'root-audit' | 'diag-opruimen' | 'apparaat-opruimen' | 'telegram-status' | 'siem';
export type AchtergrondWerkerVraag = { id: number; taak: AchtergrondTaakNaam };
export type AchtergrondWerkerAntwoord = { id: number; ok: true; uitslag: unknown } | { id: number; ok: false; fout: string };

export async function werkerTaakUitvoeren(taak: AchtergrondTaakNaam): Promise<unknown> {
  if (taak === 'root-audit') {
    const { neemRootGebeurtenissenOp } = await import('../backend/server-beheer');
    return neemRootGebeurtenissenOp();
  }
  if (taak === 'diag-opruimen') {
    const { purgeExpiredDiagnostics } = await import('../backend/browser-diag-archief');
    const { getPool } = await import('./platform/pg');
    return purgeExpiredDiagnostics((sql) => getPool('systeem').query(sql));
  }
  if (taak === 'apparaat-opruimen') {
    const { opruimen } = await import('../backend/apparaat-bevestiging/kern');
    return opruimen();
  }
  if (taak === 'telegram-status') {
    const { statusRonde } = await import('../backend/telegram-aanmelden/status');
    return statusRonde();
  }
  if (taak === 'siem') {
    const { siemConfig, siemRonde } = await import('../backend/siem');
    return siemRonde(siemConfig());
  }
  throw new Error(`ONBEKENDE_ACHTERGROND_TAAK:${String(taak)}`);
}

if (!isMainThread && parentPort) {
  const poort = parentPort;
  poort.on('message', (vraag: AchtergrondWerkerVraag) => {
    werkerTaakUitvoeren(vraag.taak)
      .then((uitslag) => {
        const antwoord: AchtergrondWerkerAntwoord = { id: vraag.id, ok: true, uitslag: uitslag ?? null };
        poort.postMessage(antwoord);
      })
      .catch((e) => {
        const antwoord: AchtergrondWerkerAntwoord = {
          id: vraag.id,
          ok: false,
          fout: String(e instanceof Error ? e.message : e).slice(0, 240),
        };
        poort.postMessage(antwoord);
      });
  });
}

function werkerPad(): string | null {
  const expliciet = String(process.env.ACHTERGROND_WERKER_PAD || '').trim();
  if (expliciet) {
    const abs = resolve(expliciet);
    return existsSync(abs) ? abs : null;
  }
  try {
    const hier = fileURLToPath(import.meta.url);
    // Alleen de gebouwde .mjs-bundel als aparte worker_thread starten (in tsx-ontwikkelmodus terugvallen op in-proces).
    if (!hier.endsWith('.mjs')) return null;
    for (const rel of ['../achtergrond-werker.mjs', './achtergrond-werker.mjs']) {
      const kandidaat = fileURLToPath(new URL(rel, import.meta.url));
      if (existsSync(kandidaat)) return kandidaat;
    }
    const vanuitCwd = resolve(process.cwd(), 'dist-server/achtergrond-werker.mjs');
    if (existsSync(vanuitCwd)) return vanuitCwd;
  } catch { /* geen import.meta */ }
  return null;
}

class AchtergrondWerkerBeheer {
  private readonly pad: string;
  private w: Worker | null = null;
  private volgnr = 0;
  private ketting: Promise<unknown> = Promise.resolve();

  constructor(pad: string) {
    this.pad = pad;
  }

  private start(): Worker {
    if (this.w) return this.w;
    const w = new Worker(this.pad, {
      resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 },
      stdout: false,
      stderr: false,
    });
    w.unref();
    w.on('error', () => { if (this.w === w) this.w = null; });
    w.on('exit', () => { if (this.w === w) this.w = null; });
    this.w = w;
    return w;
  }

  taak<T>(taak: AchtergrondTaakNaam, timeoutMs = 60_000): Promise<T> {
    const uit = this.ketting.then(() => this.eenTaak<T>(taak, timeoutMs));
    this.ketting = uit.catch(() => undefined);
    return uit;
  }

  private eenTaak<T>(taak: AchtergrondTaakNaam, timeoutMs: number): Promise<T> {
    const id = ++this.volgnr;
    const w = this.start();
    return new Promise<T>((res, rej) => {
      let klaar = false;
      const opruimen = () => {
        clearTimeout(timer);
        w.off('message', opBericht);
        w.off('error', opFout);
        w.off('exit', opExit);
      };
      const stop = (reden: string) => {
        if (klaar) return;
        klaar = true;
        opruimen();
        this.w = null;
        w.terminate().catch(() => undefined);
        rej(new Error(reden));
      };
      const timer = setTimeout(() => stop(`ACHTERGROND_WERKER_TIJDSLIMIET:${taak}`), timeoutMs);
      timer.unref?.();
      const opBericht = (a: AchtergrondWerkerAntwoord) => {
        if (a.id !== id || klaar) return;
        klaar = true;
        opruimen();
        if (a.ok) res(a.uitslag as T);
        else rej(new Error(a.fout));
      };
      const opFout = (e: Error) => stop(e?.message || 'ACHTERGROND_WERKER_FOUT');
      const opExit = (code: number) => stop(`ACHTERGROND_WERKER_GESTOPT:${code}`);
      w.on('message', opBericht);
      w.on('error', opFout);
      w.on('exit', opExit);
      try {
        w.postMessage({ id, taak } satisfies AchtergrondWerkerVraag);
      } catch (e) {
        stop(String((e as Error)?.message || e));
      }
    });
  }

  async sluiten(): Promise<void> {
    const w = this.w;
    this.w = null;
    if (w) await w.terminate().catch(() => undefined);
  }
}

export function maakAchtergrondWerker() {
  const pad = werkerPad();
  const werker = pad ? new AchtergrondWerkerBeheer(pad) : null;
  return {
    heeftThread: Boolean(werker),
    voerUit: async <T>(taak: AchtergrondTaakNaam, terugval: () => Promise<T>, timeoutMs = 60_000): Promise<T> => {
      if (werker) {
        try {
          return await werker.taak<T>(taak, timeoutMs);
        } catch (err) {
          // Als de thread crashte/stopte, val veilig terug op in-proces zodat geen taak stil uitvalt.
          console.warn(`[achtergrond-werker] ${taak} terugval in-proces:`, (err as Error)?.message || err);
        }
      }
      return terugval();
    },
    sluiten: async () => { if (werker) await werker.sluiten(); },
  };
}
