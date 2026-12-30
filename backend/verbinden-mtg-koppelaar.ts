// Серверний петльовий перехідник для реального бінарника mtg 2.3.0 (CONNECT-001, Фаза 7, T05, T15, T21, T22).
// Прив’язує слоти виключно до 127.0.0.1:19441..19449 та метрики Prometheus до 127.0.0.1:19541..19549.
// Ніколи не торкається порту :8091 або зовнішніх інтерфейсів 0.0.0.0, а тимчасовий файл TOML з відкритим
// секретом затирає й вилучає одразу після відкриття сокета слота.
//
// Server-loopback-koppelaar voor het echte binaire bestand mtg 2.3.0 (CONNECT-001, Fase 7, T05, T15, T21, T22).
// Bindt sloten uitsluitend aan 127.0.0.1:19441..19449 en Prometheus-metrieken aan 127.0.0.1:19541..19549.
// Raakt poort :8091 of 0.0.0.0 nooit aan en wist het tijdelijke TOML-bestand meteen na het openen van de poort.

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import {
  bepaalMotorCapabilities,
  type ConnectEngineCapabilities,
} from '../shared/verbinden-familie-model';

export const MTG_STANDAARD_BINAIR_PAD =
  process.platform === 'win32' ? 'T:\\Program Files\\Connect-Tools\\mtg\\mtg.exe' : '/usr/local/bin/mtg';
export const MTG_STANDAARD_WERKMAP =
  process.platform === 'win32'
    ? 'T:\\mijn-ruimte\\tijdelijke-bestanden\\connect-stand\\mtg'
    : '/tmp/mijn-ruimte-mtg-slots';
export const MTG_LOOPBACK_ADRES = '127.0.0.1' as const;
export const MTG_SLOT_POORT_MIN = 19441 as const;
export const MTG_SLOT_POORT_MAX = 19449 as const;
export const MTG_METRIEK_POORT_MIN = 19541 as const;
export const MTG_METRIEK_POORT_MAX = 19549 as const;
export const VERBODEN_PRODUCTIE_TUNNEL_POORT = 8091 as const;

const VEILIGE_KIND_ENV_SLEUTELS = [
  'PATH',
  'HOME',
  'USERPROFILE',
  'SYSTEMROOT',
  'WINDIR',
  'TEMP',
  'TMP',
  'TMPDIR',
  'TZ',
  'LANG',
  'LC_ALL',
] as const;

export function bouwVeiligeMtgKindOmgeving(werkmap: string): NodeJS.ProcessEnv {
  const schoon: NodeJS.ProcessEnv = {};
  for (const sleutel of VEILIGE_KIND_ENV_SLEUTELS) {
    const waarde = process.env[sleutel];
    if (typeof waarde === 'string' && waarde.length > 0) {
      schoon[sleutel] = waarde;
    }
  }
  schoon.TEMP = werkmap;
  schoon.TMP = werkmap;
  schoon.TMPDIR = werkmap;
  return schoon;
}

export type MtgKnooppuntBereik = 'publiek' | 'lokaal_loopback';

export type MtgVerbindingInfo = {
  knooppuntBereik: MtgKnooppuntBereik;
  serverHost: string;
  serverPoort: number;
  publiekHost: string | null;
  publiekPoort: number | null;
  tgProxyUrl: string | null;
  tMeProxyUrl: string | null;
};

export function leesConnectPubliekHost(): string | null {
  const ruw = String(
    process.env.MR_CONNECT_PUBLIEK_HOST || process.env.CONNECT_PUBLIC_HOST || '',
  )
    .trim()
    .toLowerCase();
  if (!ruw) return null;
  if (ruw === '127.0.0.1' || ruw === 'localhost' || ruw === '::1' || ruw === '[::1]') {
    return null;
  }
  if (!/^[a-z0-9](?:[a-z0-9.-]{0,240}[a-z0-9])?$/.test(ruw)) {
    return null;
  }
  return ruw;
}

export function bouwMtgVerbindingInfo(
  slotPoort: number | null,
  eenmaligGeheim?: string | null,
): MtgVerbindingInfo {
  const publiekHost = leesConnectPubliekHost();
  const poortBasis = Number(process.env.MR_CONNECT_PUBLIEK_POORT_BASIS || 0);
  const offset =
    slotPoort !== null && Number.isInteger(slotPoort) ? Math.max(0, slotPoort - MTG_SLOT_POORT_MIN) : 0;
  const publiekPoort =
    slotPoort === null
      ? null
      : Number.isInteger(poortBasis) && poortBasis >= 1 && poortBasis + offset <= 65535
        ? poortBasis + offset
        : slotPoort;
  const geheim = typeof eenmaligGeheim === 'string' && eenmaligGeheim.trim() ? eenmaligGeheim.trim() : '';

  if (publiekHost && publiekPoort !== null) {
    const qs = geheim
      ? `server=${encodeURIComponent(publiekHost)}&port=${publiekPoort}&secret=${encodeURIComponent(geheim)}`
      : '';
    return {
      knooppuntBereik: 'publiek',
      serverHost: publiekHost,
      serverPoort: publiekPoort,
      publiekHost,
      publiekPoort,
      tgProxyUrl: qs ? `tg://proxy?${qs}` : null,
      tMeProxyUrl: qs ? `https://t.me/proxy?${qs}` : null,
    };
  }

  return {
    knooppuntBereik: 'lokaal_loopback',
    serverHost: MTG_LOOPBACK_ADRES,
    serverPoort: slotPoort ?? MTG_SLOT_POORT_MIN,
    publiekHost: null,
    publiekPoort: null,
    tgProxyUrl: null,
    tMeProxyUrl: null,
  };
}

export class MtgKoppelaarFout extends Error {
  constructor(
    public readonly code: string,
    public readonly status = 400,
    bericht?: string,
  ) {
    super(bericht ?? code);
    this.name = 'MtgKoppelaarFout';
  }
}

export function mtgBinairPad(): string {
  return String(process.env.MR_CONNECT_MTG_PAD || process.env.MR_MTG_PAD || MTG_STANDAARD_BINAIR_PAD).trim();
}

export function mtgWerkmapPad(): string {
  const ruw = String(
    process.env.MR_CONNECT_MTG_MAP || process.env.MR_MTG_WERKMAP || MTG_STANDAARD_WERKMAP,
  ).trim();
  if (/^[Cc]:[\\/]/.test(ruw)) {
    throw new MtgKoppelaarFout('MTG_SCHIJF_C_VERBODEN', 500);
  }
  const gekozen = path.resolve(ruw);
  if (/^[Cc]:[\\/]/.test(gekozen)) {
    throw new MtgKoppelaarFout('MTG_SCHIJF_C_VERBODEN', 500);
  }
  return gekozen;
}

export type MtgTestSlotProces = {
  pid: number | null;
   readonly exitCode: number | null;
   readonly killed: boolean;
  kill: () => void;
  once: (gebeurtenis: 'exit', luisteraar: () => void) => void;
};

type MtgTestRunnerFn = (invoer: {
  toegangId: string;
  slotPoort: number;
  metriekPoort: number;
  tomlPad: string;
  geheim: string;
}) => MtgTestSlotProces;

let actieveTestRunner: MtgTestRunnerFn | null = null;

/** Лише для модульних випробувань без запуску зовнішнього виконуваного файла mtg на диску. */
export function zetMtgTestRunner(runner: MtgTestRunnerFn | null): void {
  actieveTestRunner = runner;
}

export function isMtgBinairBeschikbaar(): boolean {
  if (actieveTestRunner !== null) return true;
  try {
    return existsSync(mtgBinairPad());
  } catch {
    return false;
  }
}

let gedeeldePoortModusActief = false;

export function zetGedeeldePoortModus(aan: boolean): void {
  gedeeldePoortModusActief = aan === true;
}

export function isGedeeldePoortModus(): boolean {
  return gedeeldePoortModusActief;
}

export function leesMtgCapabilities(
  opties: { gedeeldePoortModus?: boolean } = {},
): ConnectEngineCapabilities {
  const gedeeld =
    opties.gedeeldePoortModus !== undefined ? opties.gedeeldePoortModus : gedeeldePoortModusActief;
  return bepaalMotorCapabilities('mtg-2.3.0', { gedeeldePoortModus: gedeeld });
}

export function valideerMtgPoortenEnAdres(
  slotPoort: number,
  metriekPoort: number,
  bindAdres: string = MTG_LOOPBACK_ADRES,
): void {
  if (
    slotPoort === VERBODEN_PRODUCTIE_TUNNEL_POORT ||
    metriekPoort === VERBODEN_PRODUCTIE_TUNNEL_POORT
  ) {
    throw new MtgKoppelaarFout('MTG_POORT_8091_VERBODEN', 400);
  }
  if (String(bindAdres || '').trim() !== MTG_LOOPBACK_ADRES) {
    throw new MtgKoppelaarFout('MTG_ALLEEN_LOOPBACK_TOEGESTAAN', 400);
  }
  if (
    !Number.isInteger(slotPoort) ||
    slotPoort < MTG_SLOT_POORT_MIN ||
    slotPoort > MTG_SLOT_POORT_MAX
  ) {
    throw new MtgKoppelaarFout('MTG_SLOT_POORT_BUITEN_BEREIK', 400);
  }
  if (
    !Number.isInteger(metriekPoort) ||
    metriekPoort < MTG_METRIEK_POORT_MIN ||
    metriekPoort > MTG_METRIEK_POORT_MAX
  ) {
    throw new MtgKoppelaarFout('MTG_METRIEK_POORT_BUITEN_BEREIK', 400);
  }
  if (slotPoort === metriekPoort) {
    throw new MtgKoppelaarFout('MTG_POORTEN_OVERLAPPEN', 400);
  }
}

type ActieveSlot = {
  toegangId: string;
  slotPoort: number;
  metriekPoort: number;
  tomlPad: string;
  proces: ChildProcess | MtgTestSlotProces;
  gestartOp: string;
  laatsteStderr: string;
  startFout: string;
};

const actieveSlotenPerPoort = new Map<number, ActieveSlot>();
const poortPerToegangId = new Map<string, number>();

export function kiesVrijeMtgSlotPoorten(
  bezetteSlotPoorten: Iterable<number> = [],
): { slotPoort: number; metriekPoort: number } | null {
  const bezet = new Set<number>();
  for (const p of bezetteSlotPoorten) {
    if (Number.isInteger(p)) bezet.add(p);
  }
  for (const p of actieveSlotenPerPoort.keys()) {
    bezet.add(p);
  }
  for (let offset = 0; offset <= MTG_SLOT_POORT_MAX - MTG_SLOT_POORT_MIN; offset += 1) {
    const slotPoort = MTG_SLOT_POORT_MIN + offset;
    const metriekPoort = MTG_METRIEK_POORT_MIN + offset;
    if (!bezet.has(slotPoort)) {
      return { slotPoort, metriekPoort };
    }
  }
  return null;
}

function sha256Hex(invoer: string): string {
  return createHash('sha256').update(invoer, 'utf8').digest('hex');
}

function veiligeHostNaam(hostNaam: string): string {
  const schoon = String(hostNaam || 'localhost').trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9.-]{0,120}[a-z0-9])?$/.test(schoon)) {
    return 'localhost';
  }
  return schoon;
}

function bouwTerugvalGeheim(hostNaam: string): string {
  return `ee${randomBytes(16).toString('hex')}${Buffer.from(hostNaam, 'utf8').toString('hex')}`;
}

function voerMtgGenerateSecretUit(binair: string, hostNaam: string): Promise<string> {
  const werkmap = mtgWerkmapPad();
  mkdirSync(werkmap, { recursive: true, mode: 0o700 });
  return new Promise((resolve, reject) => {
    execFile(
      binair,
      ['generate-secret', '--hex', hostNaam],
      {
        timeout: 5000,
        windowsHide: true,
        env: bouwVeiligeMtgKindOmgeving(werkmap),
      },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        const geheim = String(stdout || '').trim();
        if (!/^(?:ee|dd)?[0-9a-fA-F]{32,320}$/.test(geheim)) {
          reject(new MtgKoppelaarFout('MTG_GEHEIM_UITVOER_ONGELDIG', 500));
          return;
        }
        resolve(geheim.toLowerCase());
      },
    );
  });
}

export async function genereerMtgGeheim(
  hostNaam = 'localhost',
): Promise<{ geheim: string; geheimHash: string; bron: 'mtg-binair' | 'crypto-terugval' }> {
  const veiligeHost = veiligeHostNaam(hostNaam);
  const binair = mtgBinairPad();
  if (existsSync(binair)) {
    try {
      const geheim = await voerMtgGenerateSecretUit(binair, veiligeHost);
      return {
        geheim,
        geheimHash: sha256Hex(geheim),
        bron: 'mtg-binair',
      };
    } catch {
      // Перехід на криптографічну генерацію формату mtg ee-hex, якщо виклик бінарника недоступний у модульному тесті.
    }
  }
  const geheim = bouwTerugvalGeheim(veiligeHost);
  return {
    geheim,
    geheimHash: sha256Hex(geheim),
    bron: 'crypto-terugval',
  };
}

function wisTomlVeilig(tomlPad: string): void {
  try {
    if (existsSync(tomlPad)) {
      const grootte = Math.max(512, statSync(tomlPad).size);
      writeFileSync(tomlPad, Buffer.alloc(grootte, 0), { mode: 0o600 });
      rmSync(tomlPad, { force: true });
    }
  } catch {
    // Помилка повторного затирання не блокує зупинку слота.
  }
}

export function controleerTcpPoortOpen(poort: number, timeoutMs = 400): Promise<boolean> {
  if (poort === VERBODEN_PRODUCTIE_TUNNEL_POORT) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let klaar = false;
    const afronden = (open: boolean) => {
      if (klaar) return;
      klaar = true;
      try {
        socket.destroy();
      } catch {
        // Сокет уже закрито.
      }
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => afronden(true));
    socket.once('timeout', () => afronden(false));
    socket.once('error', () => afronden(false));
    socket.connect(poort, MTG_LOOPBACK_ADRES);
  });
}

async function wachtOpTcpPoortStand(
  poort: number,
  gewenstOpen: boolean,
  maxWachtMs: number,
  proces?: ChildProcess | MtgTestSlotProces,
  heeftStartFout?: () => boolean,
): Promise<boolean> {
  const deadline = Date.now() + maxWachtMs;
  while (Date.now() < deadline) {
    if (gewenstOpen && (heeftStartFout?.() || (proces && proces.exitCode !== null))) {
      return false;
    }
    const open = await controleerTcpPoortOpen(poort, 250);
    if (open === gewenstOpen) return true;
    await new Promise((r) => setTimeout(r, 60));
  }
  if (gewenstOpen && heeftStartFout?.()) return false;
  return (await controleerTcpPoortOpen(poort, 250)) === gewenstOpen;
}

export type StartMtgSlotInvoer = {
  toegangId: string;
  geheim: string;
  slotPoort: number;
  metriekPoort?: number;
  bindAdres?: string;
};

export type MtgSlotStatus = {
  bekend: boolean;
  actief: boolean;
  tcpOpen: boolean;
  toegangId: string | null;
  slotPoort: number | null;
  metriekPoort: number | null;
  pid: number | null;
  gestartOp: string | null;
  capabilities: ConnectEngineCapabilities;
};

function bouwSlotToml(geheim: string, slotPoort: number, metriekPoort: number): string {
  return [
    `secret = "${geheim}"`,
    `bind-to = "${MTG_LOOPBACK_ADRES}:${slotPoort}"`,
    '',
    '[network]',
    `public-ipv4 = "${MTG_LOOPBACK_ADRES}"`,
    '',
    '[stats.prometheus]',
    'enabled = true',
    `bind-to = "${MTG_LOOPBACK_ADRES}:${metriekPoort}"`,
    'http-path = "/metrics"',
    '',
  ].join('\n');
}

export async function startMtgSlot(invoer: StartMtgSlotInvoer): Promise<MtgSlotStatus> {
  const toegangId = String(invoer.toegangId || '').trim();
  if (!toegangId || toegangId.length > 160) {
    throw new MtgKoppelaarFout('MTG_TOEGANG_ID_ONGELDIG', 400);
  }
  const slotPoort = Number(invoer.slotPoort);
  const metriekPoort =
    invoer.metriekPoort !== undefined
      ? Number(invoer.metriekPoort)
      : MTG_METRIEK_POORT_MIN + (slotPoort - MTG_SLOT_POORT_MIN);

  valideerMtgPoortenEnAdres(slotPoort, metriekPoort, invoer.bindAdres ?? MTG_LOOPBACK_ADRES);

  const geheim = String(invoer.geheim || '').trim();
  if (!/^(?:ee|dd)?[0-9a-fA-F]{32,320}$|^[A-Za-z0-9_-]{22,240}$/.test(geheim)) {
    throw new MtgKoppelaarFout('MTG_GEHEIM_ONGELDIG', 400);
  }

  const binair = mtgBinairPad();
  if (actieveTestRunner === null && !existsSync(binair)) {
    throw new MtgKoppelaarFout('MTG_BINAIR_ONTBREEKT', 503);
  }

  const bestaandeOpPoort = actieveSlotenPerPoort.get(slotPoort);
  if (bestaandeOpPoort && bestaandeOpPoort.toegangId !== toegangId) {
    if (bestaandeOpPoort.proces.exitCode === null && !bestaandeOpPoort.proces.killed) {
      throw new MtgKoppelaarFout('MTG_SLOT_POORT_BEZET', 409);
    }
    actieveSlotenPerPoort.delete(slotPoort);
  }
  if (bestaandeOpPoort && bestaandeOpPoort.toegangId === toegangId) {
    await stopMtgSlot(slotPoort, toegangId);
  }
  const oudePoortVoorToegang = poortPerToegangId.get(toegangId);
  if (oudePoortVoorToegang !== undefined && oudePoortVoorToegang !== slotPoort) {
    await stopMtgSlot(oudePoortVoorToegang, toegangId);
  }

  const werkmap = mtgWerkmapPad();
  mkdirSync(werkmap, { recursive: true, mode: 0o700 });
  const tomlPad = path.join(werkmap, `slot-${slotPoort}.toml`);
  const tomlInhoud = bouwSlotToml(geheim, slotPoort, metriekPoort);
  writeFileSync(tomlPad, tomlInhoud, { encoding: 'utf8', mode: 0o600 });

  let proces: ChildProcess | MtgTestSlotProces;
  try {
    if (actieveTestRunner !== null) {
      proces = actieveTestRunner({
        toegangId,
        slotPoort,
        metriekPoort,
        tomlPad,
        geheim,
      });
    } else {
      proces = spawn(binair, ['run', tomlPad], {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
        env: bouwVeiligeMtgKindOmgeving(werkmap),
      });
    }
  } catch (err) {
    wisTomlVeilig(tomlPad);
    throw new MtgKoppelaarFout('MTG_NIET_BESCHIKBAAR', 503, (err as Error)?.message);
  }

  const slot: ActieveSlot = {
    toegangId,
    slotPoort,
    metriekPoort,
    tomlPad,
    proces,
    gestartOp: new Date().toISOString(),
    laatsteStderr: '',
    startFout: '',
  };

  if ('on' in proces && typeof proces.on === 'function') {
    proces.on('error', (err: Error) => {
      slot.startFout = String(err?.message || 'MTG_SPAWN_ERROR').slice(0, 240);
      wisTomlVeilig(tomlPad);
      if (actieveSlotenPerPoort.get(slotPoort)?.proces === proces) {
        actieveSlotenPerPoort.delete(slotPoort);
      }
      if (poortPerToegangId.get(toegangId) === slotPoort) {
        poortPerToegangId.delete(toegangId);
      }
    });
  }

  if ('stderr' in proces && proces.stderr) {
    proces.stderr.on('data', (chunk: Buffer) => {
      slot.laatsteStderr = (slot.laatsteStderr + chunk.toString('utf8')).slice(-1024);
    });
  }

  proces.once('exit', () => {
    wisTomlVeilig(tomlPad);
    if (actieveSlotenPerPoort.get(slotPoort)?.proces === proces) {
      actieveSlotenPerPoort.delete(slotPoort);
    }
    if (poortPerToegangId.get(toegangId) === slotPoort) {
      poortPerToegangId.delete(toegangId);
    }
  });

  const geopend = await wachtOpTcpPoortStand(
    slotPoort,
    true,
    3000,
    proces,
    () => slot.startFout.length > 0,
  );
  // Негайно затираємо TOML з відкритим секретом після зчитування конфігурації процесом mtg!
  wisTomlVeilig(tomlPad);

  if (!geopend || slot.startFout.length > 0 || proces.exitCode !== null) {
    try {
      proces.kill();
    } catch {
      // Процес уже завершився.
    }
    throw new MtgKoppelaarFout(
      'MTG_NIET_BESCHIKBAAR',
      503,
      slot.startFout || slot.laatsteStderr || 'MTG_POORT_NIET_GEOPEND',
    );
  }

  actieveSlotenPerPoort.set(slotPoort, slot);
  poortPerToegangId.set(toegangId, slotPoort);

  return {
    bekend: true,
    actief: true,
    tcpOpen: true,
    toegangId,
    slotPoort,
    metriekPoort,
    pid: proces.pid ?? null,
    gestartOp: slot.gestartOp,
    capabilities: leesMtgCapabilities(),
  };
}

function zoekSlot(toegangIdOfPoort: string | number): ActieveSlot | undefined {
  if (typeof toegangIdOfPoort === 'number' || /^\d+$/.test(String(toegangIdOfPoort))) {
    const poort = Number(toegangIdOfPoort);
    if (poort === VERBODEN_PRODUCTIE_TUNNEL_POORT) {
      throw new MtgKoppelaarFout('MTG_POORT_8091_VERBODEN', 400);
    }
    return actieveSlotenPerPoort.get(poort);
  }
  const sleutel = String(toegangIdOfPoort || '').trim();
  const poort = poortPerToegangId.get(sleutel);
  return poort !== undefined ? actieveSlotenPerPoort.get(poort) : undefined;
}

export async function stopMtgSlot(
  toegangIdOrPoort: string | number,
  verwachtToegangId?: string,
): Promise<{
  gestopt: boolean;
  toegangId: string | null;
  slotPoort: number | null;
  geweigerdVreemdeToegang?: boolean;
}> {
  const verwacht = typeof verwachtToegangId === 'string' ? verwachtToegangId.trim() : '';
  const slot = zoekSlot(toegangIdOrPoort);
  if (!slot) {
    if (
      typeof toegangIdOrPoort === 'number' &&
      toegangIdOrPoort >= MTG_SLOT_POORT_MIN &&
      toegangIdOrPoort <= MTG_SLOT_POORT_MAX &&
      !actieveSlotenPerPoort.has(toegangIdOrPoort)
    ) {
      wisTomlVeilig(path.join(mtgWerkmapPad(), `slot-${toegangIdOrPoort}.toml`));
    }
    return { gestopt: false, toegangId: null, slotPoort: null };
  }

  // Сувора прив’язка слота до toegangId: відкликання в одній родині ніколи не зупинить живий слот іншого toegangId.
  if (verwacht && slot.toegangId !== verwacht) {
    return {
      gestopt: false,
      toegangId: null,
      slotPoort: null,
      geweigerdVreemdeToegang: true,
    };
  }

  const { toegangId, slotPoort, tomlPad, proces } = slot;
  wisTomlVeilig(tomlPad);
  actieveSlotenPerPoort.delete(slotPoort);
  if (poortPerToegangId.get(toegangId) === slotPoort) {
    poortPerToegangId.delete(toegangId);
  }

  if (proces.exitCode === null) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 1500);
      proces.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        proces.kill();
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }

  await wachtOpTcpPoortStand(slotPoort, false, 1500);
  return { gestopt: true, toegangId, slotPoort };
}

export async function leesMtgSlotStatus(toegangIdOrPoort: string | number): Promise<MtgSlotStatus> {
  const slot = zoekSlot(toegangIdOrPoort);
  const capabilities = leesMtgCapabilities();
  if (!slot) {
    const kandidaatPoort =
      typeof toegangIdOrPoort === 'number' &&
      toegangIdOrPoort >= MTG_SLOT_POORT_MIN &&
      toegangIdOrPoort <= MTG_SLOT_POORT_MAX
        ? toegangIdOrPoort
        : null;
    const tcpOpen = kandidaatPoort !== null ? await controleerTcpPoortOpen(kandidaatPoort) : false;
    return {
      bekend: false,
      actief: false,
      tcpOpen,
      toegangId: null,
      slotPoort: kandidaatPoort,
      metriekPoort:
        kandidaatPoort !== null
          ? MTG_METRIEK_POORT_MIN + (kandidaatPoort - MTG_SLOT_POORT_MIN)
          : null,
      pid: null,
      gestartOp: null,
      capabilities,
    };
  }
  const procesLevend = slot.proces.exitCode === null && !slot.proces.killed;
  const tcpOpen = procesLevend ? await controleerTcpPoortOpen(slot.slotPoort) : false;
  return {
    bekend: true,
    actief: procesLevend && tcpOpen,
    tcpOpen,
    toegangId: slot.toegangId,
    slotPoort: slot.slotPoort,
    metriekPoort: slot.metriekPoort,
    pid: slot.proces.pid ?? null,
    gestartOp: slot.gestartOp,
    capabilities,
  };
}

export type MtgPrometheusOverzicht = {
  bereikbaar: boolean;
  statusCode: number;
  metriekPoort: number;
  tellers: Record<string, number>;
  klantBytes: number;
  telegramBytes: number;
  actieveVerbindingen: number;
};

export function leesMtgPrometheusMetriek(metriekPoort: number): Promise<MtgPrometheusOverzicht> {
  if (metriekPoort === VERBODEN_PRODUCTIE_TUNNEL_POORT) {
    return Promise.reject(new MtgKoppelaarFout('MTG_POORT_8091_VERBODEN', 400));
  }
  if (
    !Number.isInteger(metriekPoort) ||
    metriekPoort < MTG_METRIEK_POORT_MIN ||
    metriekPoort > MTG_METRIEK_POORT_MAX
  ) {
    return Promise.reject(new MtgKoppelaarFout('MTG_METRIEK_POORT_BUITEN_BEREIK', 400));
  }

  return new Promise((resolve) => {
    const req = http.get(
      {
        host: MTG_LOOPBACK_ADRES,
        port: metriekPoort,
        path: '/metrics',
        timeout: 2000,
      },
      (res) => {
        const stukken: Buffer[] = [];
        res.on('data', (d: Buffer) => {
          if (stukken.length < 64) stukken.push(d);
        });
        res.on('end', () => {
          const tekst = Buffer.concat(stukken).toString('utf8');
          const tellers: Record<string, number> = {};
          let klantBytes = 0;
          let telegramBytes = 0;
          let actieveVerbindingen = 0;

          for (const regel of tekst.split('\n')) {
            const schoon = regel.trim();
            if (!schoon || schoon.startsWith('#')) continue;
            const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{([^}]*)\})?\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.exec(
              schoon,
            );
            if (!match) continue;
            const naam = match[1];
            const waarde = Number(match[3]);
            if (!Number.isFinite(waarde)) continue;
            tellers[naam] = (tellers[naam] || 0) + waarde;
            if (naam.includes('client_traffic')) klantBytes += Math.max(0, Math.trunc(waarde));
            if (naam.includes('telegram_traffic')) telegramBytes += Math.max(0, Math.trunc(waarde));
            if (naam.includes('active_connections') || naam.includes('client_connections')) {
              actieveVerbindingen += Math.max(0, Math.trunc(waarde));
            }
          }

          resolve({
            bereikbaar: (res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300,
            statusCode: res.statusCode || 0,
            metriekPoort,
            tellers,
            klantBytes,
            telegramBytes,
            actieveVerbindingen,
          });
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({
        bereikbaar: false,
        statusCode: 0,
        metriekPoort,
        tellers: {},
        klantBytes: 0,
        telegramBytes: 0,
        actieveVerbindingen: 0,
      });
    });
    req.on('error', () => {
      resolve({
        bereikbaar: false,
        statusCode: 0,
        metriekPoort,
        tellers: {},
        klantBytes: 0,
        telegramBytes: 0,
        actieveVerbindingen: 0,
      });
    });
  });
}

export async function stopAlleMtgSloten(): Promise<{ gestoptePoorten: number[] }> {
  const poorten = [...actieveSlotenPerPoort.keys()];
  const gestoptePoorten: number[] = [];
  for (const poort of poorten) {
    const uit = await stopMtgSlot(poort);
    if (uit.gestopt && uit.slotPoort !== null) {
      gestoptePoorten.push(uit.slotPoort);
    }
  }
  try {
    const werkmap = mtgWerkmapPad();
    if (existsSync(werkmap)) {
      for (const naam of readdirSync(werkmap)) {
        if (/^slot-\d+\.toml$/.test(naam)) {
          wisTomlVeilig(path.join(werkmap, naam));
        }
      }
    }
  } catch {
    // Тимчасова тека вже порожня або відсутня.
  }
  return { gestoptePoorten };
}

export const stopAlleMtgoten = stopAlleMtgSloten;

export function aantalActieveMtgSloten(): number {
  let aantal = 0;
  for (const slot of actieveSlotenPerPoort.values()) {
    if (slot.proces.exitCode === null && !slot.proces.killed) aantal += 1;
  }
  return aantal;
}

export const aantalActieveMtgoten = aantalActieveMtgSloten;
