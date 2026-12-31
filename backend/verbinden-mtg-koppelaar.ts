// Серверний петльовий перехідник для справжнього виконуваного файла mtg 2.3.0 та TCP TLS SNI-маршрутизатор (CONNECT-001 / CONNECT-002).
// Прив’язує слоти виключно до 127.0.0.1:19441..19540 та метрики Prometheus до 127.0.0.1:19541..19640.
// Ніколи не торкається портів :8080, :8090, :8091, а тимчасовий файл TOML з відкритим
// секретом затирає й вилучає одразу після відкриття сокета слота.
//
// Server-loopback-koppelaar voor het echte binaire bestand mtg 2.3.0 en TCP TLS SNI-router (CONNECT-001 / CONNECT-002).
// Bindt sloten uitsluitend aan 127.0.0.1:19441..19540 en Prometheus-metrieken aan 127.0.0.1:19541..19640.
// Raakt poorten :8080, :8090 en :8091 nooit aan en wist het tijdelijke TOML-bestand meteen na het openen van de poort.

import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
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
export const MTG_SLOT_POORT_MAX = 19540 as const;
export const MTG_METRIEK_POORT_MIN = 19541 as const;
export const MTG_METRIEK_POORT_MAX = 19640 as const;
export const VERBODEN_PRODUCTIE_TUNNEL_POORT = 8091 as const;
const VERBODEN_KERN_HTTP_POORTEN = new Set<number>([8080, 8090, VERBODEN_PRODUCTIE_TUNNEL_POORT]);
const MAX_TLS_CLIENT_HELLO_BUFFER_BYTES = 16_389;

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
  sniHost: string | null;
  gedeeldeSniPoort: boolean;
  tgProxyUrl: string | null;
  tMeProxyUrl: string | null;
};

const GELDIGE_SNI_HOST_RE = /^[a-z0-9](?:[a-z0-9.-]{0,240}[a-z0-9])?$/;

/** Витягує домен маскування Fake-TLS (SNI) із секрету mtg 2.3.0 (ee-hex або base64/base64url). */
export function ontleedMtgFakeTlsSni(geheimRuw: string | null | undefined): string | null {
  const s = String(geheimRuw || '').trim();
  if (!s) return null;
  if (/^ee[0-9a-fA-F]{34,320}$/.test(s) && s.length % 2 === 0) {
    try {
      const host = Buffer.from(s.slice(34), 'hex').toString('utf8').trim().toLowerCase();
      return GELDIGE_SNI_HOST_RE.test(host) ? host : null;
    } catch {
      return null;
    }
  }
  if (/^[A-Za-z0-9+/_-]{24,260}={0,2}$/.test(s) && !/^(?:ee|dd)[0-9a-fA-F]+$/.test(s)) {
    try {
      const norm = s.replace(/-/g, '+').replace(/_/g, '/');
      const buf = Buffer.from(norm, 'base64');
      if (buf.length >= 18 && buf[0] === 0xee) {
        const host = buf.subarray(17).toString('utf8').trim().toLowerCase();
        return GELDIGE_SNI_HOST_RE.test(host) ? host : null;
      }
    } catch {
      return null;
    }
  }
  return null;
}

let actieveSniRouterPoort: number | null = null;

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
  if (!GELDIGE_SNI_HOST_RE.test(ruw)) {
    return null;
  }
  return ruw;
}

export function bouwMtgVerbindingInfo(
  slotPoort: number | null,
  eenmaligGeheim?: string | null,
): MtgVerbindingInfo {
  const publiekHost = leesConnectPubliekHost();
  const gedeeldeEnvPoort = Number(
    process.env.MR_CONNECT_PUBLIEK_POORT || process.env.MR_CONNECT_SNI_PUBLIEK_POORT || 0,
  );
  const heeftGeldigeGedeeldeEnvPoort =
    Number.isInteger(gedeeldeEnvPoort) &&
    gedeeldeEnvPoort >= 1 &&
    gedeeldeEnvPoort <= 65535 &&
    !VERBODEN_KERN_HTTP_POORTEN.has(gedeeldeEnvPoort);
  const poortBasis = Number(process.env.MR_CONNECT_PUBLIEK_POORT_BASIS || 0);
  const offset =
    slotPoort !== null && Number.isInteger(slotPoort) ? Math.max(0, slotPoort - MTG_SLOT_POORT_MIN) : 0;
  const geheim = typeof eenmaligGeheim === 'string' && eenmaligGeheim.trim() ? eenmaligGeheim.trim() : '';
  const sniHost = geheim ? ontleedMtgFakeTlsSni(geheim) : null;

  let publiekPoort: number | null = null;
  let gedeeldeSniPoort = false;
  if (heeftGeldigeGedeeldeEnvPoort) {
    publiekPoort = gedeeldeEnvPoort;
    gedeeldeSniPoort = true;
  } else if (
    slotPoort !== null &&
    Number.isInteger(poortBasis) &&
    poortBasis >= 1 &&
    poortBasis + offset <= 65535
  ) {
    publiekPoort = poortBasis + offset;
  } else if (actieveSniRouterPoort !== null) {
    publiekPoort = actieveSniRouterPoort;
    gedeeldeSniPoort = true;
  } else {
    publiekPoort = slotPoort;
  }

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
      sniHost,
      gedeeldeSniPoort,
      tgProxyUrl: qs ? `tg://proxy?${qs}` : null,
      tMeProxyUrl: qs ? `https://t.me/proxy?${qs}` : null,
    };
  }

  const lokaalServerPoort = actieveSniRouterPoort ?? slotPoort ?? MTG_SLOT_POORT_MIN;
  return {
    knooppuntBereik: 'lokaal_loopback',
    serverHost: MTG_LOOPBACK_ADRES,
    serverPoort: lokaalServerPoort,
    publiekHost: null,
    publiekPoort: null,
    sniHost,
    gedeeldeSniPoort: actieveSniRouterPoort !== null,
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

const WSL_DISTRO_RE = /^[A-Za-z0-9._-]{2,64}$/;
const wslBinairCache = new Map<string, boolean>();

export function leesWslMtgDistro(): string | null {
  if (process.platform !== 'win32') return null;
  const ruw = String(process.env.MR_CONNECT_WSL_DISTRO || '').trim();
  return WSL_DISTRO_RE.test(ruw) ? ruw : null;
}

export function winPadNaarWslPad(winPad: string): string {
  const opgelost = path.resolve(winPad).replace(/\\/g, '/');
  const schijfMatch = /^([A-Za-z]):\/(.*)$/.exec(opgelost);
  if (!schijfMatch) {
    throw new MtgKoppelaarFout('MTG_WSL_PAD_ONGELDIG', 500);
  }
  const schijf = schijfMatch[1].toLowerCase();
  if (schijf === 'c') {
    throw new MtgKoppelaarFout('MTG_SCHIJF_C_VERBODEN', 500);
  }
  return `/mnt/${schijf}/${schijfMatch[2]}`;
}

export function mtgBinairPad(): string {
  const expliciet = String(process.env.MR_CONNECT_MTG_PAD || process.env.MR_MTG_PAD || '').trim();
  if (expliciet) return expliciet;
  if (leesWslMtgDistro() !== null) return '/usr/local/bin/mtg';
  return MTG_STANDAARD_BINAIR_PAD;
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
  const binair = mtgBinairPad();
  const wslDistro = leesWslMtgDistro();
  if (wslDistro && binair.startsWith('/')) {
    const sleutel = `${wslDistro}|${binair}`;
    const gecachet = wslBinairCache.get(sleutel);
    if (gecachet !== undefined) return gecachet;
    try {
      execFileSync('wsl.exe', ['-d', wslDistro, '--', 'test', '-x', binair], {
        timeout: 4000,
        windowsHide: true,
        stdio: 'ignore',
      });
      wslBinairCache.set(sleutel, true);
      return true;
    } catch {
      wslBinairCache.set(sleutel, false);
      return false;
    }
  }
  try {
    return existsSync(binair);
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
  bootId: string;
  sniHost: string | null;
  tomlPad: string;
  proces: ChildProcess | MtgTestSlotProces;
  gestartOp: string;
  laatsteStderr: string;
  startFout: string;
};

const actieveSlotenPerPoort = new Map<number, ActieveSlot>();
const poortPerToegangId = new Map<string, number>();
const actieveSniSocketsPerToegangId = new Map<string, Set<net.Socket>>();

function sluitSniVerbindingenVoorToegang(toegangId: string): number {
  const verzameling = actieveSniSocketsPerToegangId.get(toegangId);
  if (!verzameling) return 0;
  actieveSniSocketsPerToegangId.delete(toegangId);
  let gesloten = 0;
  for (const sock of verzameling) {
    try {
      sock.destroy();
      gesloten += 1;
    } catch {
      // Сокет уже закрито.
    }
  }
  return gesloten;
}

const BEKENDE_SNI_SUBDOMEINEN = [
  'connect',
  'hub',
  'id',
  'cloud',
  'mail',
  'ai',
  'github',
  'crm',
  'huis',
  'api',
  'admin',
  'dashboard',
  'mcp',
] as const;

/** Генерує унікальний домен маскування Fake-TLS (SNI) для окремого слота, коли власник не вказав власний hostNaam. */
export function maakUniekeMtgSniHost(
  basisDomein?: string | null,
  extraBezette: Iterable<string> = [],
): string {
  const bezet = new Set<string>();
  for (const h of extraBezette) {
    const s = String(h || '').trim().toLowerCase();
    if (s) bezet.add(s);
  }
  for (const slot of actieveSlotenPerPoort.values()) {
    if (slot.sniHost && slot.proces.exitCode === null && !slot.proces.killed) {
      bezet.add(slot.sniHost);
    }
  }
  const ruwBasis = String(basisDomein || leesConnectPubliekHost() || 'connect.localhost')
    .trim()
    .toLowerCase();
  const schoonBasis = /^[a-z0-9](?:[a-z0-9.-]{0,90}[a-z0-9])?$/.test(ruwBasis)
    ? ruwBasis
    : 'connect.localhost';
  if (schoonBasis !== 'connect.localhost' && schoonBasis !== 'localhost' && schoonBasis.includes('.')) {
    for (const sub of BEKENDE_SNI_SUBDOMEINEN) {
      const kandidaat = schoonBasis.startsWith(`${sub}.`) ? schoonBasis : `${sub}.${schoonBasis}`;
      if (kandidaat.length <= 120 && !bezet.has(kandidaat)) {
        return kandidaat;
      }
    }
    if (!bezet.has(schoonBasis)) {
      return schoonBasis;
    }
  }
  for (let poging = 0; poging < 16; poging += 1) {
    const kandidaat = `s-${randomBytes(4).toString('hex')}.${schoonBasis}`.slice(0, 120);
    if (!bezet.has(kandidaat)) return kandidaat;
  }
  return `s-${randomBytes(6).toString('hex')}.${schoonBasis}`.slice(0, 120);
}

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
  const wslDistro = leesWslMtgDistro();
  const uitvoerPad = wslDistro && binair.startsWith('/') ? 'wsl.exe' : binair;
  const uitvoerArgs =
    wslDistro && binair.startsWith('/')
      ? ['-d', wslDistro, '--', binair, 'generate-secret', '--hex', hostNaam]
      : ['generate-secret', '--hex', hostNaam];
  return new Promise((resolve, reject) => {
    execFile(
      uitvoerPad,
      uitvoerArgs,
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
  const wslDistro = leesWslMtgDistro();
  const kanBinairAanroepen =
    wslDistro && binair.startsWith('/') ? isMtgBinairBeschikbaar() : existsSync(binair);
  if (kanBinairAanroepen) {
    try {
      const geheim = await voerMtgGenerateSecretUit(binair, veiligeHost);
      return {
        geheim,
        geheimHash: sha256Hex(geheim),
        bron: 'mtg-binair',
      };
    } catch {
      // Перехід на криптографічну генерацію формату mtg ee-hex, якщо виклик виконуваного файла недоступний у модульному випробуванні.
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
  vereisUniekeSni?: boolean;
};

export type MtgSlotStatus = {
  bekend: boolean;
  actief: boolean;
  tcpOpen: boolean;
  toegangId: string | null;
  slotPoort: number | null;
  metriekPoort: number | null;
  bootId: string | null;
  sniHost: string | null;
  pid: number | null;
  gestartOp: string | null;
  capabilities: ConnectEngineCapabilities;
};

export type ActieveMtgSlotMomentopname = {
  toegangId: string;
  slotPoort: number;
  metriekPoort: number;
  bootId: string;
  sniHost: string | null;
  pid: number | null;
  gestartOp: string;
};

export function lijstActieveMtgSloten(): ActieveMtgSlotMomentopname[] {
  const uit: ActieveMtgSlotMomentopname[] = [];
  for (const slot of actieveSlotenPerPoort.values()) {
    if (slot.proces.exitCode === null && !slot.proces.killed) {
      uit.push({
        toegangId: slot.toegangId,
        slotPoort: slot.slotPoort,
        metriekPoort: slot.metriekPoort,
        bootId: slot.bootId,
        sniHost: slot.sniHost,
        pid: slot.proces.pid ?? null,
        gestartOp: slot.gestartOp,
      });
    }
  }
  return uit;
}

function bouwSlotToml(geheim: string, slotPoort: number, metriekPoort: number): string {
  const regels = [
    `secret = "${geheim}"`,
    `bind-to = "${MTG_LOOPBACK_ADRES}:${slotPoort}"`,
    `public-ipv4 = "${MTG_LOOPBACK_ADRES}"`,
  ];
  const dfHost = String(process.env.MR_CONNECT_DOMAIN_FRONTING_HOST || '').trim();
  const dfPoort = Number(process.env.MR_CONNECT_DOMAIN_FRONTING_POORT || 0);
  if (
    (dfHost && GELDIGE_SNI_HOST_RE.test(dfHost.toLowerCase())) ||
    (Number.isInteger(dfPoort) && dfPoort >= 1 && dfPoort <= 65535 && !VERBODEN_KERN_HTTP_POORTEN.has(dfPoort))
  ) {
    regels.push('', '[domain-fronting]');
    if (dfHost && GELDIGE_SNI_HOST_RE.test(dfHost.toLowerCase())) {
      regels.push(`host = "${dfHost.toLowerCase()}"`);
    }
    if (Number.isInteger(dfPoort) && dfPoort >= 1 && dfPoort <= 65535 && !VERBODEN_KERN_HTTP_POORTEN.has(dfPoort)) {
      regels.push(`port = ${dfPoort}`);
    }
  }
  regels.push(
    '',
    '[stats.prometheus]',
    'enabled = true',
    `bind-to = "${MTG_LOOPBACK_ADRES}:${metriekPoort}"`,
    'http-path = "/metrics"',
    '',
  );
  return regels.join('\n');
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
  const sniHost = ontleedMtgFakeTlsSni(geheim);
  if ((actieveSniRouterPoort !== null || invoer.vereisUniekeSni === true) && sniHost) {
    for (const ander of actieveSlotenPerPoort.values()) {
      if (
        ander.toegangId !== toegangId &&
        ander.sniHost === sniHost &&
        ander.proces.exitCode === null &&
        !ander.proces.killed
      ) {
        throw new MtgKoppelaarFout('MTG_SNI_HOST_BEZET', 409);
      }
    }
  }

  const binair = mtgBinairPad();
  const wslDistro = leesWslMtgDistro();
  const gebruikWslBinair = Boolean(actieveTestRunner === null && wslDistro && binair.startsWith('/'));
  if (actieveTestRunner === null) {
    const beschikbaar = gebruikWslBinair ? isMtgBinairBeschikbaar() : existsSync(binair);
    if (!beschikbaar) {
      throw new MtgKoppelaarFout('MTG_BINAIR_ONTBREEKT', 503);
    }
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
    } else if (gebruikWslBinair && wslDistro) {
      const wslTomlPad = winPadNaarWslPad(tomlPad);
      proces = spawn('wsl.exe', ['-d', wslDistro, '--', binair, 'run', wslTomlPad], {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
        env: bouwVeiligeMtgKindOmgeving(werkmap),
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

  const bootId = `mtg-${slotPoort}-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
  const slot: ActieveSlot = {
    toegangId,
    slotPoort,
    metriekPoort,
    bootId,
    sniHost,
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
      sluitSniVerbindingenVoorToegang(toegangId);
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
    bootId,
    sniHost,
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
  sluitSniVerbindingenVoorToegang(toegangId);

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
      bootId: null,
      sniHost: null,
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
    bootId: slot.bootId,
    sniHost: slot.sniHost,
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
  domainFrontingBytes: number;
  vanKlantBytes: number;
  naarKlantBytes: number;
  wanRxBytes: number;
  wanTxBytes: number;
  actieveVerbindingen: number;
};

function leegPrometheusOverzicht(metriekPoort: number): MtgPrometheusOverzicht {
  return {
    bereikbaar: false,
    statusCode: 0,
    metriekPoort,
    tellers: {},
    klantBytes: 0,
    telegramBytes: 0,
    domainFrontingBytes: 0,
    vanKlantBytes: 0,
    naarKlantBytes: 0,
    wanRxBytes: 0,
    wanTxBytes: 0,
    actieveVerbindingen: 0,
  };
}

export function ontleedMtgPrometheusTekst(
  tekst: string,
  metriekPoort: number,
  statusCode = 200,
): MtgPrometheusOverzicht {
  const tellers: Record<string, number> = {};
  let explicietKlantBytes = 0;
  let tgVanKlant = 0;
  let tgNaarKlant = 0;
  let tgOnbepaald = 0;
  let dfVanKlant = 0;
  let dfNaarKlant = 0;
  let dfOnbepaald = 0;
  let actieveVerbindingen = 0;

  for (const regel of tekst.split('\n')) {
    const schoon = regel.trim();
    if (!schoon || schoon.startsWith('#')) continue;
    const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{([^}]*)\})?\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.exec(
      schoon,
    );
    if (!match) continue;
    const naam = match[1];
    const etiketten = match[2] || '';
    const waarde = Number(match[3]);
    if (!Number.isFinite(waarde)) continue;
    const veilig = Math.max(0, Math.trunc(waarde));
    tellers[naam] = (tellers[naam] || 0) + waarde;

    const richtingMatch = /\bdirection="([^"]+)"/.exec(etiketten);
    const richting = richtingMatch ? richtingMatch[1].toLowerCase() : '';

    if (naam.includes('client_traffic')) {
      explicietKlantBytes += veilig;
    }
    if (naam.includes('telegram_traffic')) {
      if (richting === 'from_client' || richting === 'rx') tgVanKlant += veilig;
      else if (richting === 'to_client' || richting === 'tx') tgNaarKlant += veilig;
      else tgOnbepaald += veilig;
    }
    if (naam.includes('domain_fronting_traffic')) {
      if (richting === 'from_client' || richting === 'rx') dfVanKlant += veilig;
      else if (richting === 'to_client' || richting === 'tx') dfNaarKlant += veilig;
      else dfOnbepaald += veilig;
    }
    if (
      naam.includes('active_connections') ||
      naam.includes('client_connections') ||
      naam.includes('telegram_connections')
    ) {
      if (naam.includes('client_connections') || naam.includes('active_connections')) {
        actieveVerbindingen += veilig;
      }
    }
  }

  const telegramBytes = tgVanKlant + tgNaarKlant + tgOnbepaald;
  const domainFrontingBytes = dfVanKlant + dfNaarKlant + dfOnbepaald;
  const onbepaaldSamen = tgOnbepaald + dfOnbepaald;
  const vanKlantBytes = tgVanKlant + dfVanKlant + Math.floor(onbepaaldSamen / 2);
  const naarKlantBytes = tgNaarKlant + dfNaarKlant + Math.ceil(onbepaaldSamen / 2);
  // У реальному mtg 2.3.0 метрика client_traffic відсутня — трафік слота вимірюють mtg_telegram_traffic та mtg_domain_fronting_traffic.
  const klantBytes = explicietKlantBytes > 0 ? explicietKlantBytes : telegramBytes + domainFrontingBytes;
  const tweezijdigBasis =
    explicietKlantBytes > 0 && telegramBytes === 0 && domainFrontingBytes === 0
      ? explicietKlantBytes
      : vanKlantBytes + naarKlantBytes;

  return {
    bereikbaar: statusCode >= 200 && statusCode < 300,
    statusCode,
    metriekPoort,
    tellers,
    klantBytes,
    telegramBytes,
    domainFrontingBytes,
    vanKlantBytes: vanKlantBytes || (explicietKlantBytes > 0 ? Math.floor(explicietKlantBytes / 2) : 0),
    naarKlantBytes: naarKlantBytes || (explicietKlantBytes > 0 ? Math.ceil(explicietKlantBytes / 2) : 0),
    wanRxBytes: tweezijdigBasis,
    wanTxBytes: tweezijdigBasis,
    actieveVerbindingen,
  };
}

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
          resolve(ontleedMtgPrometheusTekst(tekst, metriekPoort, res.statusCode || 0));
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(leegPrometheusOverzicht(metriekPoort));
    });
    req.on('error', () => {
      resolve(leegPrometheusOverzicht(metriekPoort));
    });
  });
}

export type TlsClientHelloSniUitkomst =
  | { status: 'wacht_op_meer_bytes' }
  | { status: 'geen_tls' }
  | { status: 'geen_sni' }
  | { status: 'gevonden'; sni: string };

/**
 * Безпечний розбір поля server_name (SNI, розширення 0x0000) із початкових байтів TLS ClientHello
 * без розшифрування TLS і без зміни буфера (зберігає HMAC Fake-TLS у ClientHello.random недоторканим).
 */
export function ontleedTlsClientHelloSni(buf: Buffer): TlsClientHelloSniUitkomst {
  if (!Buffer.isBuffer(buf) || buf.length < 5) {
    return { status: 'wacht_op_meer_bytes' };
  }
  if (buf[0] !== 0x16 || buf[1] !== 0x03 || buf[2] > 0x04) {
    return { status: 'geen_tls' };
  }

  // Збираємо байти рукостискання з одного або кількох записів TLS 0x16 (до 16 КіБ).
  const handshakeStukken: Buffer[] = [];
  let offset = 0;
  let verwachtHandshakeTotaal = -1;
  let verzameld = 0;

  while (offset < buf.length) {
    if (buf.length - offset < 5) {
      return { status: 'wacht_op_meer_bytes' };
    }
    if (buf[offset] !== 0x16 || buf[offset + 1] !== 0x03 || buf[offset + 2] > 0x04) {
      return { status: 'geen_tls' };
    }
    const recLen = buf.readUInt16BE(offset + 3);
    if (recLen < 1 || recLen > 16_384) {
      return { status: 'geen_tls' };
    }
    if (buf.length - offset < 5 + recLen) {
      return buf.length > MAX_TLS_CLIENT_HELLO_BUFFER_BYTES
        ? { status: 'geen_tls' }
        : { status: 'wacht_op_meer_bytes' };
    }
    const stuk = buf.subarray(offset + 5, offset + 5 + recLen);
    handshakeStukken.push(stuk);
    verzameld += stuk.length;
    offset += 5 + recLen;

    if (verwachtHandshakeTotaal < 0 && verzameld >= 4) {
      const kop = handshakeStukken.length === 1 ? handshakeStukken[0] : Buffer.concat(handshakeStukken, 4);
      if (kop[0] !== 0x01) {
        return { status: 'geen_tls' };
      }
      const hsLen = (kop[1] << 16) | (kop[2] << 8) | kop[3];
      if (hsLen < 38 || hsLen > 16_380) {
        return { status: 'geen_tls' };
      }
      verwachtHandshakeTotaal = 4 + hsLen;
    }
    if (verwachtHandshakeTotaal > 0 && verzameld >= verwachtHandshakeTotaal) {
      break;
    }
    if (verzameld > MAX_TLS_CLIENT_HELLO_BUFFER_BYTES) {
      return { status: 'geen_tls' };
    }
  }

  if (verwachtHandshakeTotaal < 0 || verzameld < verwachtHandshakeTotaal) {
    return buf.length >= MAX_TLS_CLIENT_HELLO_BUFFER_BYTES
      ? { status: 'geen_tls' }
      : { status: 'wacht_op_meer_bytes' };
  }

  const hs = handshakeStukken.length === 1 ? handshakeStukken[0] : Buffer.concat(handshakeStukken, verzameld);
  const chEind = verwachtHandshakeTotaal;
  // 4 байти заголовка Handshake + 2 байти версії + 32 байти random = 38
  let pos = 38;
  if (pos >= chEind) return { status: 'geen_tls' };

  const sessionIdLen = hs[pos];
  pos += 1 + sessionIdLen;
  if (pos + 2 > chEind) return { status: 'geen_tls' };

  const cipherSuitesLen = hs.readUInt16BE(pos);
  if (cipherSuitesLen < 2 || cipherSuitesLen % 2 !== 0) return { status: 'geen_tls' };
  pos += 2 + cipherSuitesLen;
  if (pos + 1 > chEind) return { status: 'geen_tls' };

  const compMethodsLen = hs[pos];
  if (compMethodsLen < 1) return { status: 'geen_tls' };
  pos += 1 + compMethodsLen;

  if (pos === chEind) return { status: 'geen_sni' };
  if (pos + 2 > chEind) return { status: 'geen_tls' };

  const extTotaalLen = hs.readUInt16BE(pos);
  pos += 2;
  const extEind = Math.min(chEind, pos + extTotaalLen);

  while (pos + 4 <= extEind) {
    const extType = hs.readUInt16BE(pos);
    const extLen = hs.readUInt16BE(pos + 2);
    pos += 4;
    if (pos + extLen > extEind) return { status: 'geen_tls' };

    if (extType === 0x0000) {
      if (extLen < 2) return { status: 'geen_sni' };
      const lijstLen = hs.readUInt16BE(pos);
      let sniPos = pos + 2;
      const sniEind = Math.min(pos + extLen, sniPos + lijstLen);
      while (sniPos + 3 <= sniEind) {
        const naamType = hs[sniPos];
        const naamLen = hs.readUInt16BE(sniPos + 1);
        sniPos += 3;
        if (sniPos + naamLen > sniEind) return { status: 'geen_tls' };
        if (naamType === 0x00 && naamLen > 0) {
          const sni = hs
            .subarray(sniPos, sniPos + naamLen)
            .toString('ascii')
            .trim()
            .toLowerCase();
          return GELDIGE_SNI_HOST_RE.test(sni) ? { status: 'gevonden', sni } : { status: 'geen_sni' };
        }
        sniPos += naamLen;
      }
      return { status: 'geen_sni' };
    }
    pos += extLen;
  }

  return { status: 'geen_sni' };
}

export type MtgSniRouterOpties = {
  poort?: number;
  bindAdres?: string;
  handshakeTimeoutMs?: number;
};

export type MtgSniRouterStatus = {
  actief: boolean;
  bindAdres: string | null;
  poort: number | null;
  geregistreerdeSniHosts: Array<{ sniHost: string; toegangId: string; slotPoort: number }>;
};

let sniRouterServer: net.Server | null = null;
let sniRouterBindAdres: string | null = null;
const alleOpenSniRouterSockets = new Set<net.Socket>();

function zoekActieveSlotOpSni(sni: string): ActieveSlot | null {
  const doel = sni.trim().toLowerCase();
  if (!doel) return null;
  for (const slot of actieveSlotenPerPoort.values()) {
    if (
      slot.sniHost === doel &&
      slot.proces.exitCode === null &&
      !slot.proces.killed
    ) {
      return slot;
    }
  }
  return null;
}

export function leesMtgSniRouterStatus(): MtgSniRouterStatus {
  const geregistreerdeSniHosts: Array<{ sniHost: string; toegangId: string; slotPoort: number }> = [];
  for (const slot of actieveSlotenPerPoort.values()) {
    if (slot.sniHost && slot.proces.exitCode === null && !slot.proces.killed) {
      geregistreerdeSniHosts.push({
        sniHost: slot.sniHost,
        toegangId: slot.toegangId,
        slotPoort: slot.slotPoort,
      });
    }
  }
  return {
    actief: sniRouterServer !== null && actieveSniRouterPoort !== null,
    bindAdres: sniRouterBindAdres,
    poort: actieveSniRouterPoort,
    geregistreerdeSniHosts,
  };
}

export async function startMtgSniRouter(opties: MtgSniRouterOpties = {}): Promise<MtgSniRouterStatus> {
  const gevraagdePoort =
    opties.poort !== undefined
      ? Number(opties.poort)
      : Number(process.env.MR_CONNECT_SNI_ROUTER_POORT ?? 0);
  const bindAdres = String(
    opties.bindAdres ?? process.env.MR_CONNECT_SNI_ROUTER_BIND ?? MTG_LOOPBACK_ADRES,
  ).trim();
  const handshakeTimeoutMs = Math.max(250, Math.min(30_000, Number(opties.handshakeTimeoutMs) || 5000));

  if (!Number.isInteger(gevraagdePoort) || gevraagdePoort < 0 || gevraagdePoort > 65535) {
    throw new MtgKoppelaarFout('MTG_SNI_POORT_ONGELDIG', 400);
  }
  if (VERBODEN_KERN_HTTP_POORTEN.has(gevraagdePoort)) {
    throw new MtgKoppelaarFout('MTG_POORT_8091_VERBODEN', 400);
  }
  if (
    gevraagdePoort >= MTG_SLOT_POORT_MIN &&
    gevraagdePoort <= MTG_METRIEK_POORT_MAX
  ) {
    throw new MtgKoppelaarFout('MTG_POORTEN_OVERLAPPEN', 400);
  }

  if (sniRouterServer !== null) {
    if (
      sniRouterBindAdres === bindAdres &&
      (gevraagdePoort === 0 || actieveSniRouterPoort === gevraagdePoort)
    ) {
      return leesMtgSniRouterStatus();
    }
    await stopMtgSniRouter();
  }

  // Перевіряємо, що серед уже запущених слотів немає дублікатів SNI перед відкриттям спільного порту.
  const gezieneSni = new Set<string>();
  for (const slot of actieveSlotenPerPoort.values()) {
    if (!slot.sniHost || slot.proces.exitCode !== null || slot.proces.killed) continue;
    if (gezieneSni.has(slot.sniHost)) {
      throw new MtgKoppelaarFout('MTG_SNI_HOST_BEZET', 409);
    }
    gezieneSni.add(slot.sniHost);
  }

  const srv = net.createServer({ allowHalfOpen: false }, (klantSocket) => {
    alleOpenSniRouterSockets.add(klantSocket);
    klantSocket.setNoDelay(true);

    let gekoppeld = false;
    let gesloten = false;
    let gebufferd: Buffer = Buffer.alloc(0);
    let gekoppeldToegangId = '';
    let doelSocket: net.Socket | null = null;

    const opruimen = () => {
      if (gesloten) return;
      gesloten = true;
      clearTimeout(wachtTimer);
      alleOpenSniRouterSockets.delete(klantSocket);
      if (gekoppeldToegangId) {
        const set = actieveSniSocketsPerToegangId.get(gekoppeldToegangId);
        if (set) {
          set.delete(klantSocket);
          if (doelSocket) set.delete(doelSocket);
          if (set.size === 0) actieveSniSocketsPerToegangId.delete(gekoppeldToegangId);
        }
      }
      try {
        klantSocket.destroy();
      } catch {
        // Уже закрито.
      }
      if (doelSocket) {
        alleOpenSniRouterSockets.delete(doelSocket);
        try {
          doelSocket.destroy();
        } catch {
          // Уже закрито.
        }
      }
    };

    const wachtTimer = setTimeout(() => {
      if (!gekoppeld) opruimen();
    }, handshakeTimeoutMs);
    wachtTimer.unref?.();

    const opDataVoorKoppeling = (stuk: Buffer) => {
      if (gekoppeld || gesloten) return;
      if (gebufferd.length + stuk.length > MAX_TLS_CLIENT_HELLO_BUFFER_BYTES) {
        opruimen();
        return;
      }
      gebufferd = gebufferd.length === 0 ? stuk : Buffer.concat([gebufferd, stuk]);
      const uitkomst = ontleedTlsClientHelloSni(gebufferd);
      if (uitkomst.status === 'wacht_op_meer_bytes') {
        return;
      }
      if (uitkomst.status !== 'gevonden') {
        opruimen();
        return;
      }
      const doelSlot = zoekActieveSlotOpSni(uitkomst.sni);
      if (!doelSlot) {
        opruimen();
        return;
      }

      gekoppeld = true;
      clearTimeout(wachtTimer);
      klantSocket.removeListener('data', opDataVoorKoppeling);
      klantSocket.pause();

      gekoppeldToegangId = doelSlot.toegangId;
      let perToegangSet = actieveSniSocketsPerToegangId.get(gekoppeldToegangId);
      if (!perToegangSet) {
        perToegangSet = new Set<net.Socket>();
        actieveSniSocketsPerToegangId.set(gekoppeldToegangId, perToegangSet);
      }
      perToegangSet.add(klantSocket);

      const eerstePakket = gebufferd;
      gebufferd = Buffer.alloc(0);

      const upstream = net.createConnection(
        { host: MTG_LOOPBACK_ADRES, port: doelSlot.slotPoort },
        () => {
          if (gesloten) {
            upstream.destroy();
            return;
          }
          upstream.setNoDelay(true);
          upstream.write(eerstePakket);
          klantSocket.pipe(upstream);
          upstream.pipe(klantSocket);
          klantSocket.resume();
        },
      );
      doelSocket = upstream;
      alleOpenSniRouterSockets.add(upstream);
      perToegangSet.add(upstream);

      upstream.on('error', opruimen);
      upstream.on('close', opruimen);
    };

    klantSocket.on('data', opDataVoorKoppeling);
    klantSocket.on('error', opruimen);
    klantSocket.on('close', opruimen);
  });

  await new Promise<void>((resolve, reject) => {
    const opFout = (err: Error) => {
      srv.removeListener('listening', opLuisteren);
      reject(new MtgKoppelaarFout('MTG_SNI_ROUTER_NIET_BESCHIKBAAR', 503, err.message));
    };
    const opLuisteren = () => {
      srv.removeListener('error', opFout);
      resolve();
    };
    srv.once('error', opFout);
    srv.once('listening', opLuisteren);
    srv.listen(gevraagdePoort, bindAdres);
  });

  const adres = srv.address();
  sniRouterServer = srv;
  sniRouterBindAdres = bindAdres;
  actieveSniRouterPoort =
    adres && typeof adres === 'object' && typeof adres.port === 'number'
      ? adres.port
      : gevraagdePoort;

  return leesMtgSniRouterStatus();
}

export async function stopMtgSniRouter(): Promise<{ gestopt: boolean; poort: number | null }> {
  const srv = sniRouterServer;
  const oudePoort = actieveSniRouterPoort;
  sniRouterServer = null;
  sniRouterBindAdres = null;
  actieveSniRouterPoort = null;

  for (const sock of [...alleOpenSniRouterSockets]) {
    try {
      sock.destroy();
    } catch {
      // Уже закрито.
    }
  }
  alleOpenSniRouterSockets.clear();
  actieveSniSocketsPerToegangId.clear();

  if (!srv) {
    return { gestopt: false, poort: null };
  }
  await new Promise<void>((resolve) => {
    srv.close(() => resolve());
  });
  return { gestopt: true, poort: oudePoort };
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
