// DOMEIN-001, Віха 4, частина 4.10 — живі стани власного домену й піддоменів (DNS, TLS, доступність, пошта), значок сайту
// і швидке додавання піддомена. Лише за прапорцем eigen-domeinen-v1.
//
//   POST /api/owner/domeinen/status     — одна перевірка {domeinId, subdomein?, soort: dns|tls|bereik|mail} · één controle
//   POST /api/owner/domeinen/favicon    — значок сайту як data: (кеш 6 год) або {geen: true} · favicon als data: of geen
//   POST /api/owner/domeinen/subdomein  — додати піддомен (маршрут до служби) · subdomein toevoegen
//
// Захист від підробки серверних запитів: перевіряється лише власний домен людини або його піддомен; спершу DNS, потім
// з'єднання саме з отриманою відкритою адресою (внутрішні, петльові, приватні й службові адреси заборонені); лише https,
// межа часу 5 с, значок щонайбільше 64 КБ і лише типи зображень, щонайбільше 2 перенаправлення, кожне перевіряється наново.
// DOMEIN-001, mijlpaal 4, deel 4.10 — live standen, favicon en subdomein toevoegen. SSRF-bescherming: alleen het eigen
// domein of een subdomein; eerst DNS, dan verbinden met precies dat openbare adres; alleen https; 5 s; favicon ≤ 64 KB.
import { promises as dnsBeloften } from 'node:dns';
import { connect as tlsVerbind } from 'node:tls';
import { request as httpsVerzoek } from 'node:https';
import { isIP } from 'node:net';
import { canoniekSubdomein } from '../shared/domein-idna';
import { laadDomein, veilig, type Ctx, type DnsAntwoord, type DnsBronnen, type DomeinRij } from './eigen-domein-dns';

export const STAND_PADEN = {
  status: '/api/owner/domeinen/status',
  favicon: '/api/owner/domeinen/favicon',
  subdomein: '/api/owner/domeinen/subdomein',
} as const;
export const STAND_SOORTEN = ['dns', 'tls', 'bereik', 'mail'] as const;
export type StandSoort = typeof STAND_SOORTEN[number];
export const DOEL_DIENSTEN = ['hub', 'identity', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'connect', 'api', 'admin', 'mcp', 'gedeeld_map', 'vitrine'] as const;
export const STAND_GRENZEN = { status: [120, 600], favicon: [60, 600], subdomein: [20, 600] } as const;
export const MAX_SUBDOMEINEN = 50;
export const FAVICON_MAX = 65536;
const TIJD_MS = 5000;
const FAVICON_TTL_MS = 6 * 3600_000;
const FAVICON_TYPES = /^image\/(png|x-icon|vnd\.microsoft\.icon|svg\+xml|gif|webp|jpeg)$/;

export type StandUitslag = { soort: StandSoort; host: string; toon: 'goed' | 'wacht' | 'fout' | 'stil'; code: string; waarden: string[]; gecontroleerdOp: string; dagen?: number };
export type CertInfo = { geldigTot: string; geautoriseerd: boolean; fout?: string; namen?: string[] };
export type HttpsAntwoord = { status: number; locatie: string; type: string; lichaam: Buffer };
export type DomeinNet = {
  a: (host: string) => Promise<string[]>;
  aaaa: (host: string) => Promise<string[]>;
  cname: (host: string) => Promise<string[]>;
  mx: (host: string) => Promise<Array<{ exchange: string; priority: number }>>;
  /** З'єднання TLS саме з адресою ip, ім'я сервера = host. · TLS-verbinding met precies dat adres. */
  cert: (ip: string, host: string) => Promise<CertInfo>;
  /** GET https://host{pad} через адресу ip, без переходів за перенаправленням. · Zonder redirects te volgen. */
  https: (ip: string, host: string, pad: string, max: number) => Promise<HttpsAntwoord>;
};
export type Variabelen = { ipv4: string; ipv6: string; cnameDoel: string; appNaam: [string, string] };
export type StandBronnen = Pick<DnsBronnen, 'vlagAan' | 'domein' | 'rateLimit' | 'audit'> & {
  net: DomeinNet;
  variabelen: () => Variabelen;
  subdomeinen: (d: DomeinRij) => Promise<Array<{ ascii: string; unicode: string; dienst: string }>>;
  subdomeinToevoegen: (d: DomeinRij, s: { ascii: string; unicode: string; dienst: string }) => Promise<'ok' | 'bestaat'>;
  nu?: () => number;
};

const ok = (data: Record<string, unknown>): DnsAntwoord => ({ status: 200, data });
const fout = (status: number, code: string, extra: Record<string, unknown> = {}): DnsAntwoord => ({ status, data: { error: code, ...extra } });

/** Чи адреса відкрита (не внутрішня, не петльова, не приватна, не службова). · Is het adres openbaar? */
export function isOpenbaarAdres(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && ip.startsWith('192.0.0.')) || (b === 0 && ip.startsWith('192.0.2.')))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && ip.startsWith('198.51.100.')))) return false;
    if (a === 203 && ip.startsWith('203.0.113.')) return false;
    return true;
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === '::' || s === '::1') return false;
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (m) return isOpenbaarAdres(m[1]!);
    if (/^(fc|fd)/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s) || s.startsWith('2001:db8') || s.startsWith('64:ff9b') || s.startsWith('100::')) return false;
    return true;
  }
  return false;
}

/** Ім'я вузла для перевірки: лише домен людини або його піддомен. · Alleen het eigen domein of een subdomein. */
export function standHost(d: DomeinRij, sub: unknown): string | null {
  const s = canoniekSubdomein(sub ?? '');
  if (!s.ok) return null;
  return s.ascii ? `${s.ascii}.${d.domeinAscii}` : d.domeinAscii;
}

async function openbareAdressen(net: DomeinNet, host: string): Promise<{ ips: string[]; geblokkeerd: string[] }> {
  const alle = [...await net.a(host).catch(() => [] as string[]), ...await net.aaaa(host).catch(() => [] as string[])];
  return { ips: alle.filter(isOpenbaarAdres), geblokkeerd: alle.filter((ip) => !isOpenbaarAdres(ip)) };
}

export function maakStandDienst(b: StandBronnen) {
  const nu = () => (b.nu ? b.nu() : Date.now());
  const favicons = new Map<string, { op: number; data: Record<string, unknown> }>();
  const voor = (soort: keyof typeof STAND_GRENZEN, werk: (c: Ctx, d: DomeinRij) => Promise<DnsAntwoord>) => async (c: Ctx): Promise<DnsAntwoord> => {
    if (!(await b.vlagAan().catch(() => false))) return fout(404, 'NOT_FOUND');
    const [max, venster] = STAND_GRENZEN[soort];
    const r = await b.rateLimit(`domein-stand-${soort}:${c.userId}`, max, venster);
    if (!r.ok) return fout(429, 'RATE_LIMITED', { retryAfter: r.retryAfter ?? venster });
    return veilig(async () => { const d = await laadDomein(b, c); return 'status' in d && 'data' in d ? d : werk(c, d as DomeinRij); });
  };
  const uitslag = (soort: StandSoort, host: string, toon: StandUitslag['toon'], code: string, waarden: string[] = [], extra: Partial<StandUitslag> = {}): StandUitslag =>
    ({ soort, host, toon, code, waarden: waarden.slice(0, 8), gecontroleerdOp: new Date(nu()).toISOString(), ...extra });

  async function controleer(soort: StandSoort, host: string): Promise<StandUitslag> {
    const v = b.variabelen();
    if (soort === 'mail') {
      const mx = await b.net.mx(host).catch(() => []);
      if (!mx.length) return uitslag(soort, host, 'stil', 'STAND_MAIL_GEEN_MX');
      return uitslag(soort, host, 'goed', 'STAND_MAIL_MX', mx.sort((x, y) => x.priority - y.priority).map((m) => `${m.priority} ${m.exchange}`));
    }
    const { ips, geblokkeerd } = await openbareAdressen(b.net, host);
    const cname = await b.net.cname(host).catch(() => [] as string[]);
    if (soort === 'dns') {
      if (!ips.length && !geblokkeerd.length) return uitslag(soort, host, 'fout', cname.length ? 'STAND_DNS_CNAME_ZONDER_ADRES' : 'STAND_DNS_GEEN_RECORD', cname);
      if (!ips.length) return uitslag(soort, host, 'fout', 'STAND_DNS_INTERN_ADRES', geblokkeerd);
      const verwacht = [v.ipv4, v.ipv6].filter(Boolean);
      if (!verwacht.length) return uitslag(soort, host, 'wacht', 'STAND_DNS_DOEL_ONBEKEND', ips);
      return ips.some((ip) => verwacht.includes(ip)) ? uitslag(soort, host, 'goed', 'STAND_DNS_WIJST_HIER', ips) : uitslag(soort, host, 'fout', 'STAND_DNS_WIJST_ELDERS', ips);
    }
    if (!ips.length) return uitslag(soort, host, 'fout', geblokkeerd.length ? 'STAND_DNS_INTERN_ADRES' : 'STAND_DNS_GEEN_RECORD', geblokkeerd);
    const ip = ips[0]!;
    if (soort === 'tls') {
      let c: CertInfo;
      try { c = await b.net.cert(ip, host); } catch { return uitslag(soort, host, 'fout', 'STAND_TLS_GEEN_VERBINDING', [ip]); }
      const tot = Date.parse(c.geldigTot);
      const dagen = Number.isFinite(tot) ? Math.floor((tot - nu()) / 86_400_000) : -1;
      if (!c.geautoriseerd) return uitslag(soort, host, 'fout', 'STAND_TLS_ONGELDIG', [String(c.fout || '').slice(0, 60)].filter(Boolean), { dagen });
      if (dagen < 0) return uitslag(soort, host, 'fout', 'STAND_TLS_VERLOPEN', [], { dagen });
      if (dagen < 14) return uitslag(soort, host, 'wacht', 'STAND_TLS_BIJNA_VERLOPEN', [], { dagen });
      return uitslag(soort, host, 'goed', 'STAND_TLS_GELDIG', [], { dagen });
    }
    let a: HttpsAntwoord;
    try { a = await b.net.https(ip, host, '/', 0); } catch { return uitslag(soort, host, 'fout', 'STAND_BEREIK_GEEN_ANTWOORD', [ip]); }
    if (a.status >= 300 && a.status < 400) {
      let doel = '';
      try { doel = new URL(a.locatie, `https://${host}/`).host; } catch { /* hieronder */ }
      return uitslag(soort, host, doel && doel !== host ? 'wacht' : 'goed', doel && doel !== host ? 'STAND_BEREIK_DOORGESTUURD' : 'STAND_BEREIK_OK', [String(a.status), doel].filter(Boolean));
    }
    if (a.status >= 200 && a.status < 300) return uitslag(soort, host, 'goed', 'STAND_BEREIK_OK', [String(a.status)]);
    return uitslag(soort, host, 'fout', 'STAND_BEREIK_HTTP_FOUT', [String(a.status)]);
  }

  async function haalFavicon(host: string): Promise<Record<string, unknown>> {
    let doelHost = host; let pad = '/favicon.ico';
    for (let stap = 0; stap < 3; stap++) {
      const { ips } = await openbareAdressen(b.net, doelHost);
      if (!ips.length) return { geen: true, reden: 'STAND_DNS_GEEN_RECORD' };
      let a: HttpsAntwoord;
      try { a = await b.net.https(ips[0]!, doelHost, pad, FAVICON_MAX); } catch { return { geen: true, reden: 'STAND_BEREIK_GEEN_ANTWOORD' }; }
      if (a.status >= 300 && a.status < 400 && a.locatie) {
        let u: URL;
        try { u = new URL(a.locatie, `https://${doelHost}${pad}`); } catch { return { geen: true, reden: 'FAVICON_DOORVERWIJZING_ONGELDIG' }; }
        if (u.protocol !== 'https:' || u.port && u.port !== '443' || isIP(u.hostname)) return { geen: true, reden: 'FAVICON_DOORVERWIJZING_ONGELDIG' };
        doelHost = u.hostname.toLowerCase(); pad = `${u.pathname}${u.search}`.slice(0, 300);
        continue;
      }
      if (a.status !== 200) return { geen: true, reden: 'STAND_BEREIK_HTTP_FOUT' };
      const type = a.type.split(';')[0]!.trim().toLowerCase();
      if (!FAVICON_TYPES.test(type)) return { geen: true, reden: 'FAVICON_TYPE_ONGELDIG' };
      if (!a.lichaam.length || a.lichaam.length > FAVICON_MAX) return { geen: true, reden: 'FAVICON_TE_GROOT' };
      return { data: `data:${type};base64,${a.lichaam.toString('base64')}`, type, bytes: a.lichaam.length };
    }
    return { geen: true, reden: 'FAVICON_TE_VEEL_DOORVERWIJZINGEN' };
  }

  return {
    status: voor('status', async (c, d) => {
      const soort = String(c.body.soort ?? '') as StandSoort;
      if (!STAND_SOORTEN.includes(soort)) return fout(400, 'STAND_SOORT_ONGELDIG');
      const host = standHost(d, c.body.subdomein);
      if (!host) return fout(400, 'SUBDOMEIN_ONGELDIG');
      return ok({ uitslag: await controleer(soort, host) });
    }),
    favicon: voor('favicon', async (c, d) => {
      const host = standHost(d, c.body.subdomein);
      if (!host) return fout(400, 'SUBDOMEIN_ONGELDIG');
      const k = favicons.get(host);
      if (k && nu() - k.op < FAVICON_TTL_MS) return ok({ ...k.data, uitKas: true });
      const data = await haalFavicon(host);
      if (favicons.size > 500) favicons.delete(favicons.keys().next().value as string);
      favicons.set(host, { op: nu(), data });
      return ok(data);
    }),
    subdomein: voor('subdomein', async (c, d) => {
      const s = canoniekSubdomein(c.body.subdomein ?? '');
      if (!s.ok || !s.ascii || s.ascii.split('.').length > 3) return fout(400, 'SUBDOMEIN_ONGELDIG', s.ok ? {} : { reden: s.code });
      const dienst = String(c.body.dienst ?? '');
      if (!(DOEL_DIENSTEN as readonly string[]).includes(dienst)) return fout(400, 'SUBDOMEIN_DIENST_ONGELDIG');
      if (d.status !== 'actief') return fout(409, 'DOMEIN_NIET_ACTIEF');
      const bestaand = await b.subdomeinen(d);
      if (bestaand.some((x) => x.ascii === s.ascii)) return fout(409, 'SUBDOMEIN_BESTAAT');
      if (bestaand.length >= MAX_SUBDOMEINEN) return fout(409, 'SUBDOMEIN_TE_VEEL');
      const r = await b.subdomeinToevoegen(d, { ascii: s.ascii, unicode: s.unicode, dienst });
      if (r === 'bestaat') return fout(409, 'SUBDOMEIN_BESTAAT');
      await b.audit(c.userId, 'owner.domein.dns.subdomein_toegevoegd', 'success', { domein: d.domeinAscii, subdomein: s.ascii, dienst });
      const v = b.variabelen();
      return ok({ subdomein: { ascii: s.ascii, unicode: s.unicode, dienst }, voorstel: { naam: s.ascii, type: 'CNAME', waarde: v.cnameDoel || `${d.domeinAscii}.` } });
    }),
  };
}

/** Змінні з оточення сервера; порожні — якщо адміністратор їх не задав. · Variabelen uit de serveromgeving. */
export function variabelenUitOmgeving(env: Record<string, string | undefined> = process.env): Variabelen {
  const ip4 = String(env.EIGEN_DOMEINEN_DOEL_IPV4 || '').trim(); const ip6 = String(env.EIGEN_DOMEINEN_DOEL_IPV6 || '').trim();
  const cn = String(env.EIGEN_DOMEINEN_DOEL_CNAME || '').trim().toLowerCase();
  return {
    ipv4: isIP(ip4) === 4 ? ip4 : '', ipv6: isIP(ip6) === 6 ? ip6 : '',
    cnameDoel: /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?$/.test(cn) ? (cn.endsWith('.') ? cn : `${cn}.`) : '',
    appNaam: ['Мій простір', 'Mijn ruimte'],
  };
}

/** Справжня мережа: DNS із межею часу, TLS і https лише до вже перевіреної адреси. · Echt netwerk. */
export function maakDomeinNet(): DomeinNet {
  const r = new dnsBeloften.Resolver({ timeout: 3000, tries: 1 });
  const https = (ip: string, host: string, pad: string, max: number) => new Promise<HttpsAntwoord>((ok2, nee) => {
    const v = httpsVerzoek({ host: ip, servername: host, port: 443, path: pad, method: 'GET', timeout: TIJD_MS, headers: { host, 'user-agent': 'MijnRuimte-domeincontrole/1', accept: max ? 'image/*' : '*/*' } }, (a) => {
      const stukken: Buffer[] = []; let n = 0;
      if (!max) { a.resume(); ok2({ status: a.statusCode || 0, locatie: String(a.headers.location || ''), type: String(a.headers['content-type'] || ''), lichaam: Buffer.alloc(0) }); v.destroy(); return; }
      a.on('data', (s: Buffer) => { n += s.length; if (n > max) { v.destroy(); nee(new Error('FAVICON_TE_GROOT')); return; } stukken.push(s); });
      a.on('end', () => ok2({ status: a.statusCode || 0, locatie: String(a.headers.location || ''), type: String(a.headers['content-type'] || ''), lichaam: Buffer.concat(stukken) }));
    });
    v.on('timeout', () => v.destroy(new Error('TIJD'))); v.on('error', nee); v.end();
  });
  const cert = (ip: string, host: string) => new Promise<CertInfo>((ok2, nee) => {
    const s = tlsVerbind({ host: ip, servername: host, port: 443, timeout: TIJD_MS, rejectUnauthorized: false }, () => {
      const c = s.getPeerCertificate();
      ok2({ geldigTot: c?.valid_to ? new Date(c.valid_to).toISOString() : '', geautoriseerd: s.authorized, fout: s.authorizationError ? String(s.authorizationError) : '' });
      s.end();
    });
    s.on('timeout', () => s.destroy(new Error('TIJD'))); s.on('error', nee);
  });
  return { a: (h) => r.resolve4(h), aaaa: (h) => r.resolve6(h), cname: (h) => r.resolveCname(h), mx: (h) => r.resolveMx(h), cert, https };
}

export type StandRouteDeps = {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<import('./eigen-domein-dns').Auth>;
  respond: (data: unknown, status?: number) => unknown;
  fail: (message: string, status?: number, extra?: Record<string, unknown>) => unknown;
  body: (body: unknown) => Record<string, unknown>;
  bronnen: () => StandBronnen;
};

export function eigenDomeinStandRoutes(deps: StandRouteDeps, diensten = new Set(['identity', 'hub', 'admin'])) {
  let dienst: ReturnType<typeof maakStandDienst> | null = null; // één dienst: de faviconkas blijft bewaard
  const route = (kies: (d: ReturnType<typeof maakStandDienst>) => (c: Ctx) => Promise<DnsAntwoord>) => [async (ctx: { event: Record<string, unknown>; body: unknown }) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return deps.fail(auth.errorCode, 401);
    if (auth.session?.scope === 'eigen_domein' || auth.session?.eigenDomeinId) return deps.fail('NOT_FOUND', 404);
    if (!diensten.has(String(auth.service || ''))) return deps.fail('SERVICE_NOT_ALLOWED', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return deps.fail('ACCOUNT_NOT_APPROVED', 403);
    dienst ??= maakStandDienst(deps.bronnen());
    const r = await kies(dienst)({ userId: auth.user.id, body: deps.body(ctx.body) });
    if (r.status === 200) return deps.respond(r.data);
    const { error: code, ...rest } = r.data as { error: string };
    return deps.fail(code, r.status, rest);
  }];
  return {
    [`POST ${STAND_PADEN.status}`]: route((d) => d.status),
    [`POST ${STAND_PADEN.favicon}`]: route((d) => d.favicon),
    [`POST ${STAND_PADEN.subdomein}`]: route((d) => d.subdomein),
  };
}
