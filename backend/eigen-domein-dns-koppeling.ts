// DOMEIN-001, Віха 4, частина 4.8 — з'єднувач постачальника DNS для власного домену: створення, відкликання, стан.
// DOMEIN-001, mijlpaal 4, deel 4.8 — koppeling met een DNS-aanbieder voor een eigen domein: aanmaken, intrekken, stand.
//
//   POST /api/owner/domeinen/dns/koppeling             — створити (сильне підтвердження) · aanmaken (sterke bevestiging)
//   POST /api/owner/domeinen/dns/koppeling/intrekken   — відкликати (сильне підтвердження) · intrekken (sterke bevestiging)
//   POST /api/owner/domeinen/dns/koppeling/stand       — стан без секрету · stand zonder geheim
//
// Правила · Regels:
//   • ключ запечатується лише особистим ключем даних простору (`dek1.`, AAD = domeinDnsKoppelingAad з id з'єднувача);
//     закрите сховище — 423, вимкнене — 409; серверного ключа як запасного шляху немає;
//   • форма ключа перевіряється тим самим шляхом, що й під час роботи (koppelingFabriek), але з мережею, що завжди відмовляє —
//     під час створення жодного звернення до постачальника; перевірка зв'язку — лише коли людина просить (`controleer: true`);
//   • ні відповідь, ні журнал, ні повідомлення про помилку не містять ключа; у журналі — лише код постачальника й ASCII-ім'я домену;
//   • новий з'єднувач відкликає попередній з'єднувач цього домену (один діючий на домен);
//   • прапорець eigen-domeinen-v1 вимкнено — 404 ще до сильного підтвердження; на власному домені — 404 (міст ці шляхи не пропускає).
import { randomUUID } from 'node:crypto';
import { DNS_AANBIEDERS, DnsFout, zoneAscii, type DnsAanbiederId, type DnsFetch } from './dns-aanbieders/poort';
import { koppelingFabriek, type AanbiederFabriek, type KoppelingRij } from './eigen-domein-dns-bronnen';
import { DNS_DIENSTEN, DNS_GRENZEN, laadDomein, veilig, type Auth, type Ctx, type DnsAntwoord, type DnsBronnen, type DomeinRij } from './eigen-domein-dns';
import type { NicuaResolver } from './dns-aanbieders/nicua';

export const KOPPELING_PADEN = {
  maken: '/api/owner/domeinen/dns/koppeling',
  intrekken: '/api/owner/domeinen/dns/koppeling/intrekken',
  stand: '/api/owner/domeinen/dns/koppeling/stand',
} as const;

/** Поля секрету для кожного постачальника; «?» — необов'язкове. · Velden van het geheim per aanbieder. */
export const GEHEIM_VELDEN: Readonly<Record<DnsAanbiederId, readonly string[]>> = {
  cloudflare: ['token'], desec: ['token'], hetzner: ['token'], digitalocean: ['token'],
  porkbun: ['apikey', 'secretapikey'], transip: ['login', 'privateKey'],
  ovh: ['applicationKey', 'applicationSecret', 'consumerKey'], namecheap: ['apiUser', 'apiKey', 'userName?'],
  admtools: ['authToken', 'domainId?'], nicua: [],
};
/** Відкриті (не секретні) налаштування. · Openbare instellingen. */
export const OPEN_VELDEN: Readonly<Record<DnsAanbiederId, readonly string[]>> = {
  cloudflare: ['zoneId?'], desec: [], hetzner: [], digitalocean: [], porkbun: [], transip: [],
  ovh: ['eindpunt?'], namecheap: ['clientIp'], admtools: ['domainId?'], nicua: ['namen?'],
};
const MAX_VELD = 512;
const MAX_PEM = 8192;

export type NieuweKoppeling = { id: string; aanbieder: DnsAanbiederId; etiket: string; openbareConfig: Record<string, unknown>; geheimEnvelop: string };
export type KoppelingStand = { id: string; aanbieder: string; etiket: string; openbareConfig: Record<string, unknown>; laatstGoedOp: string | null; laatsteFout: string; aangemaaktOp: string };
export type KoppelingBronnen = Pick<DnsBronnen, 'vlagAan' | 'domein' | 'rateLimit' | 'audit'> & {
  verzegel: (d: DomeinRij, koppelingId: string, klartekst: string) => Promise<string>;
  /** Вставити, відкликати попередній з'єднувач домену й прив'язати новий — одна транзакція. · Eén transactie. */
  opslaan: (d: DomeinRij, k: NieuweKoppeling) => Promise<void>;
  intrekken: (d: DomeinRij) => Promise<boolean>;
  stand: (d: DomeinRij) => Promise<KoppelingStand | null>;
  /** Справжня фабрика (з мережею) для перевірки зв'язку на прохання людини. · Echte fabriek voor de controle. */
  fabriek: AanbiederFabriek;
  controleUitslag: (d: DomeinRij, koppelingId: string, goed: boolean, code: string) => Promise<void>;
};

const ok = (data: Record<string, unknown>): DnsAntwoord => ({ status: 200, data });
const fout = (status: number, code: string, extra: Record<string, unknown> = {}): DnsAntwoord => ({ status, data: { error: code, ...extra } });
const geenNetwerk: DnsFetch = async () => { throw new DnsFout('DNS_GEEN_NETWERK_BIJ_AANMAKEN', 500); };
const geenResolver = async (): Promise<NicuaResolver> => async () => { throw new DnsFout('DNS_GEEN_NETWERK_BIJ_AANMAKEN', 500); };

/** Velden uit een object volgens de lijst; onbekende velden → fout. · Поля за списком; невідомі — помилка. */
function velden(bron: unknown, lijst: readonly string[], code: string, max = MAX_VELD): Record<string, string | string[]> {
  const obj = bron === undefined || bron === null ? {} : bron;
  if (typeof obj !== 'object' || Array.isArray(obj)) throw new DnsFout(code, 400);
  const toegestaan = new Map(lijst.map((v) => [v.replace(/\?$/, ''), !v.endsWith('?')]));
  const uit: Record<string, string | string[]> = {};
  for (const [k, w] of Object.entries(obj as Record<string, unknown>)) {
    if (!toegestaan.has(k)) throw new DnsFout(code, 400);
    if (k === 'namen') {
      if (!Array.isArray(w) || w.length > 50 || !w.every((n) => typeof n === 'string' && n.length <= 253)) throw new DnsFout(code, 400);
      uit[k] = w as string[]; continue;
    }
    if (typeof w !== 'string' || !w.trim() || w.length > (k === 'privateKey' ? MAX_PEM : max)) throw new DnsFout(code, 400);
    uit[k] = k === 'privateKey' ? w : w.trim();
  }
  for (const [k, verplicht] of toegestaan) if (verplicht && uit[k] === undefined) throw new DnsFout(code, 400);
  return uit;
}

export function maakKoppelingDienst(b: KoppelingBronnen) {
  const voor = (soort: keyof typeof DNS_GRENZEN, sleutel: string, werk: (c: Ctx, d: DomeinRij) => Promise<DnsAntwoord>) => async (c: Ctx): Promise<DnsAntwoord> => {
    if (!(await b.vlagAan().catch(() => false))) return fout(404, 'NOT_FOUND');
    const [max, venster] = DNS_GRENZEN[soort];
    const r = await b.rateLimit(`domein-dns-koppeling-${sleutel}:${c.userId}`, max, venster);
    if (!r.ok) return fout(429, 'RATE_LIMITED', { retryAfter: r.retryAfter ?? venster });
    return veilig(async () => { const d = await laadDomein(b, c); return 'status' in d && 'data' in d ? d : werk(c, d as DomeinRij); });
  };
  return {
    maken: voor('schrijven', 'maken', async (c, d) => {
      const aanbieder = String(c.body.aanbieder ?? '') as DnsAanbiederId;
      if (!(DNS_AANBIEDERS as readonly string[]).includes(aanbieder)) return fout(400, 'DNS_AANBIEDER_ONBEKEND');
      const etiket = String(c.body.etiket ?? '').trim().slice(0, 80) || aanbieder;
      const geheim = velden(c.body.geheim, GEHEIM_VELDEN[aanbieder], 'DNS_GEHEIM_ONGELDIG');
      const openbareConfig = velden(c.body.openbareConfig, OPEN_VELDEN[aanbieder], 'DNS_CONFIG_ONGELDIG', 64);
      if (JSON.stringify(openbareConfig).length > 2000) return fout(400, 'DNS_CONFIG_ONGELDIG');
      const klartekst = JSON.stringify(geheim);
      const id = randomUUID();
      // Перевірка форми тим самим шляхом, що й під час роботи, без мережі. · Vormcontrole via dezelfde fabriek, zonder netwerk.
      const proefRij: KoppelingRij = { id, aanbieder, openbareConfig, geheimEnvelop: 'dek1.proef.proef.proef', ingetrokken: false };
      await koppelingFabriek({ lees: async () => proefRij, ontzegel: async () => klartekst, fetcher: geenNetwerk, nicuaResolver: geenResolver })({ ...d, dnsKoppelingId: id });
      const geheimEnvelop = await b.verzegel(d, id, klartekst);
      if (!/^dek1\./.test(geheimEnvelop)) return fout(500, 'ENVELOP_ONGELDIG');
      await b.opslaan(d, { id, aanbieder, etiket, openbareConfig, geheimEnvelop });
      await b.audit(c.userId, 'owner.domein.dns.koppeling_gemaakt', 'success', { domein: d.domeinAscii, aanbieder, vervangen: !!d.dnsKoppelingId });
      const antwoord: Record<string, unknown> = { koppeling: { id, aanbieder, etiket, openbareConfig } };
      if (c.body.controleer === true) {
        try {
          const a = await b.fabriek({ ...d, dnsKoppelingId: id });
          const n = a ? (await a.leesZone(zoneAscii(d.domeinAscii))).length : 0;
          await b.controleUitslag(d, id, true, '');
          antwoord.controle = { goed: true, records: n };
        } catch (e) {
          const code = e instanceof DnsFout ? e.code : 'DNS_FOUT';
          await b.controleUitslag(d, id, false, code);
          antwoord.controle = { goed: false, code };
        }
      }
      return ok(antwoord);
    }),
    intrekken: voor('schrijven', 'intrekken', async (c, d) => {
      const weg = await b.intrekken(d);
      if (weg) await b.audit(c.userId, 'owner.domein.dns.koppeling_ingetrokken', 'success', { domein: d.domeinAscii });
      return ok({ ingetrokken: weg });
    }),
    stand: voor('plan', 'stand', async (_c, d) => ok({ koppeling: await b.stand(d) })),
  };
}

export type KoppelingRouteDeps = {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<Auth>;
  sterkeStapOp: (ctx: unknown, auth: never) => Promise<unknown | null>;
  respond: (data: unknown, status?: number) => unknown;
  fail: (message: string, status?: number, extra?: Record<string, unknown>) => unknown;
  body: (body: unknown) => Record<string, unknown>;
  bronnen: () => KoppelingBronnen;
};

export function eigenDomeinDnsKoppelingRoutes(deps: KoppelingRouteDeps) {
  const route = (sterk: boolean, kies: (d: ReturnType<typeof maakKoppelingDienst>) => (c: Ctx) => Promise<DnsAntwoord>) => [async (ctx: { event: Record<string, unknown>; body: unknown }) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return deps.fail(auth.errorCode, 401);
    if (auth.session?.scope === 'eigen_domein' || auth.session?.eigenDomeinId) return deps.fail('NOT_FOUND', 404);
    if (!DNS_DIENSTEN.has(String(auth.service || ''))) return deps.fail('SERVICE_NOT_ALLOWED', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return deps.fail('ACCOUNT_NOT_APPROVED', 403);
    const bronnen = deps.bronnen();
    if (!(await bronnen.vlagAan().catch(() => false))) return deps.fail('NOT_FOUND', 404);
    if (sterk) { const su = await deps.sterkeStapOp(ctx, auth as never); if (su) return su; }
    const r = await kies(maakKoppelingDienst(bronnen))({ userId: auth.user.id, body: deps.body(ctx.body) });
    if (r.status === 200) return deps.respond(r.data);
    const { error: code, ...rest } = r.data as { error: string };
    return deps.fail(code, r.status, rest);
  }];
  return {
    [`POST ${KOPPELING_PADEN.maken}`]: route(true, (d) => d.maken),
    [`POST ${KOPPELING_PADEN.intrekken}`]: route(true, (d) => d.intrekken),
    [`POST ${KOPPELING_PADEN.stand}`]: route(false, (d) => d.stand),
  };
}
