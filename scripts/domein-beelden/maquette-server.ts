// DOMEIN-001 — вбудована підставка сервера для самостійного перегляду «Власних доменів»: перехоплює fetch і відповідає
// на ті самі шляхи (DNS_API, STAND_API) тими самими формами, що й справжній сервер (backend/eigen-domein-dns.ts,
// backend/eigen-domein-stand.ts). Стан лише в пам’яті сторінки: після перезавантаження все як спочатку. Мережі немає:
// будь-який інший запит отримує 404 і записується в window.__perehliadOnbekend (для перевірки).
// DOMEIN-001 — ingebouwde nepserver voor de losse voorvertoning: vangt fetch op, dezelfde paden en vormen als de server;
// staat alleen in het geheugen; geen netwerk, elk ander verzoek krijgt 404 en wordt bijgehouden.
import { DNS_API, type DnsRecordUi, type KaartUi, type PlanUi, type MomentopnameUi } from '../../src/domeinen/eigen-domein-dns-client';
import { STAND_API, DIENST_LABELS, zoneTekstLezen, type StandSoortUi } from '../../src/domeinen/eigen-domein-stand-client';
import { canoniekSubdomein } from '../../shared/domein-idna';
import { DOMEINEN, ZONES, STANDEN, SVG, VARIABELEN, nu } from './maquette-gegevens';

type Rec = DnsRecordUi;
const kloon = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const domeinen = kloon(DOMEINEN);
const zones = new Map<string, Rec[]>();
for (const d of domeinen) zones.set(d.id, ZONES[d.id] ? zoneTekstLezen(ZONES[d.id]!, d.domeinAscii) : [{ naam: d.domeinAscii, type: 'A', waarde: VARIABELEN.ipv4, ttl: 3600 }]);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let teller = 10;
const opnamen = new Map<string, Array<MomentopnameUi & { records: Rec[] }>>();
for (const d of domeinen) {
  const z = zones.get(d.id)!;
  opnamen.set(d.id, [
    { id: uuid(++teller), bron: 'voor_wijziging', samenvatting: '+1 −1 =3', aangemaaktOp: new Date(nu - 36e5).toISOString(), aantal: z.length, records: kloon(z).slice(0, Math.max(1, z.length - 1)) },
    { id: uuid(++teller), bron: 'handmatig', samenvatting: '', aangemaaktOp: new Date(nu - 5 * 864e5).toISOString(), aantal: z.length, records: kloon(z) },
  ]);
}
const koppelingen = new Map<string, { aanbieder: string; etiket: string; sinds: number }>();
for (const d of domeinen) if (d.aanbieder) koppelingen.set(d.id, { aanbieder: d.aanbieder, etiket: d.etiket || '', sinds: nu - 3 * 864e5 });
const gewijzigdeHosts = new Set<string>();

// ------------------------------------------------------------------------------------------- та сама логіка, що berekenPlan
const zonder = (s: string) => s.replace(/\.$/, '').toLowerCase();
const paar = (r: Rec) => `${zonder(r.naam)}|${r.type}`;
const sleutel = (r: Rec) => `${paar(r)}|${r.prioriteit ?? ''}|${r.type === 'TXT' ? r.waarde : zonder(r.waarde)}|${r.ttl}`;
function berekenPlan(huidig: Rec[], gewenst: Rec[], extra: string[] = []) {
  const beheerd = new Set([...gewenst.map(paar), ...extra]);
  const h = new Set(huidig.map(sleutel)), g = new Set(gewenst.map(sleutel));
  const verwijderen = huidig.filter((r) => beheerd.has(paar(r)) && !g.has(sleutel(r)));
  const gezien = new Set<string>();
  const toevoegen = gewenst.filter((r) => { const k = sleutel(r); if (h.has(k) || gezien.has(k)) return false; gezien.add(k); return true; });
  const ongewijzigd = gewenst.length - toevoegen.length;
  return { toevoegen, verwijderen, ongewijzigd, samenvatting: `+${toevoegen.length} −${verwijderen.length} =${ongewijzigd}` };
}
const relatief = (naam: string, zone: string) => (zonder(naam) === zone ? '@' : zonder(naam).endsWith(`.${zone}`) ? zonder(naam).slice(0, -zone.length - 1) : naam);
function planUit(zone: string, p: ReturnType<typeof berekenPlan>, handmatig: boolean): PlanUi {
  const kaart = (actie: KaartUi['actie']) => (r: Rec): KaartUi => ({ actie, naam: r.naam, naamRelatief: relatief(r.naam, zone), type: r.type, waarde: r.waarde, ttl: r.ttl, ...(r.prioriteit !== undefined ? { prioriteit: r.prioriteit } : {}) });
  return { ...p, handmatig, ...(handmatig ? { kaarten: [...p.verwijderen.map(kaart('verwijderen')), ...p.toevoegen.map(kaart('toevoegen'))] } : {}) };
}
function pasToe(id: string, p: ReturnType<typeof berekenPlan>) {
  const weg = new Set(p.verwijderen.map(sleutel));
  const z = zones.get(id)!.filter((r) => !weg.has(sleutel(r)));
  z.push(...kloon(p.toevoegen));
  zones.set(id, z);
  for (const r of [...p.toevoegen, ...p.verwijderen]) gewijzigdeHosts.add(`${id}|${zonder(r.naam)}`);
}
const opname = (id: string, bron: string, records: Rec[], samenvatting: string) => {
  const m = { id: uuid(++teller), bron, samenvatting, aangemaaktOp: new Date().toISOString(), aantal: records.length, records: kloon(records) };
  opnamen.get(id)!.unshift(m); return m.id;
};
const bindTekst = (zone: string, rs: Rec[]) => [`$ORIGIN ${zone}.`, '$TTL 3600',
  ...[...rs].sort((a, b) => (a.naam === b.naam ? a.type.localeCompare(b.type) : a.naam.localeCompare(b.naam))).map((r) => {
    const w = r.type === 'TXT' ? `"${r.waarde.replace(/(["\\])/g, '\\$1')}"` : r.type === 'MX' || r.type === 'SRV' ? `${r.prioriteit ?? 10} ${r.waarde}` : r.waarde;
    return `${relatief(r.naam, zone)}\t${r.ttl}\tIN\t${r.type}\t${w}`;
  }), ''].join('\n');

// ------------------------------------------------------------------------------------------- живі стани
function stand(id: string, soort: StandSoortUi, sub: string) {
  const d = domeinen.find((x) => x.id === id)!;
  const host = sub ? `${sub}.${d.domeinAscii}` : d.domeinAscii;
  const basis = { soort, host, gecontroleerdOp: new Date().toISOString(), waarden: [] as string[] };
  // Змінений у перегляді хост: DNS рахується зі стану зони в пам’яті. · Gewijzigde host: DNS uit de zone in het geheugen.
  if (soort === 'dns' && (gewijzigdeHosts.has(`${id}|${host}`) || !STANDEN[`${id}|${sub}`])) {
    const rs = zones.get(id)!.filter((r) => zonder(r.naam) === host && ['A', 'AAAA', 'CNAME'].includes(r.type));
    if (!rs.length) return { ...basis, toon: 'fout', code: 'STAND_DNS_GEEN_RECORD' };
    const hier = rs.some((r) => r.waarde === VARIABELEN.ipv4 || r.waarde === VARIABELEN.ipv6 || zonder(r.waarde) === zonder(VARIABELEN.cnameDoel) || zonder(r.waarde) === d.domeinAscii);
    return hier ? { ...basis, toon: 'goed', code: 'STAND_DNS_WIJST_HIER', waarden: rs.map((r) => r.waarde) } : { ...basis, toon: 'fout', code: 'STAND_DNS_WIJST_ELDERS', waarden: rs.map((r) => r.waarde) };
  }
  const w = STANDEN[`${id}|${sub}`]?.[soort];
  if (w) return { ...basis, ...w };
  if (soort === 'tls') return { ...basis, toon: 'fout', code: 'STAND_TLS_GEEN_VERBINDING', waarden: [host] };
  if (soort === 'bereik') return { ...basis, toon: 'fout', code: 'STAND_BEREIK_GEEN_ANTWOORD', waarden: [host] };
  return { ...basis, toon: 'stil', code: 'STAND_MAIL_GEEN_MX' };
}

// ------------------------------------------------------------------------------------------- маршрути
type Antwoord = { status: number; lichaam: unknown };
const ok = (lichaam: unknown): Antwoord => ({ status: 200, lichaam });
const fout = (status: number, error: string, extra: Record<string, unknown> = {}): Antwoord => ({ status, lichaam: { error, ...extra } });
type B = Record<string, unknown>;
const domein = (b: B) => domeinen.find((d) => d.id === b.domeinId);
const isHandmatig = (id: string) => !koppelingen.has(id);
const gewenstUit = (b: B) => (Array.isArray(b.gewenst) ? (b.gewenst as Rec[]) : []);

const ROUTES: Record<string, (b: B) => Antwoord> = {
  // Прапорці: сторінка завжди питає eigen-domeinen-v1 (useVlag); у перегляді він увімкнений. · Vlag aan in de voorvertoning.
  '/api/flags': () => ok({ vlaggen: [{ key: 'eigen-domeinen-v1', value: true, reason: 'STATIC', variant: 'aan', metadata: {} }] }),
  [DNS_API.lijst]: () => ok({ domeinen: kloon(domeinen), variabelen: VARIABELEN }),
  [DNS_API.plan]: (b) => { const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND'); return ok({ plan: planUit(d.domeinAscii, berekenPlan(zones.get(d.id)!, gewenstUit(b)), isHandmatig(d.id)) }); },
  [DNS_API.toepassen]: (b) => {
    const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND');
    const p = berekenPlan(zones.get(d.id)!, gewenstUit(b));
    const plan = planUit(d.domeinAscii, p, isHandmatig(d.id));
    if (String(b.verwacht ?? '') !== p.samenvatting) return fout(409, 'DNS_PLAN_VEROUDERD', { plan });
    const id = opname(d.id, 'voor_wijziging', zones.get(d.id)!, p.samenvatting);
    if (isHandmatig(d.id)) return ok({ plan, momentopnameId: id, toegepast: true, gecontroleerd: false, ontbrekend: p.toevoegen });
    pasToe(d.id, p);
    return ok({ plan, momentopnameId: id, toegepast: true, gecontroleerd: true, ontbrekend: [] });
  },
  [DNS_API.momentopnamen]: (b) => ok({ momentopnamen: (opnamen.get(String(b.domeinId)) ?? []).map(({ records: _r, ...m }) => m) }),
  [DNS_API.herstel]: (b) => {
    const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND');
    const m = opnamen.get(d.id)!.find((x) => x.id === b.momentopnameId); if (!m) return fout(404, 'MOMENTOPNAME_ONBEKEND');
    const huidig = zones.get(d.id)!;
    const p = berekenPlan(huidig, m.records, [...new Set(huidig.map(paar))]);
    const plan = planUit(d.domeinAscii, p, isHandmatig(d.id));
    if (String(b.verwacht ?? '') !== p.samenvatting) return fout(409, 'DNS_PLAN_VEROUDERD', { plan });
    if (!p.toevoegen.length && !p.verwijderen.length) return ok({ plan, toegepast: false, gecontroleerd: true, ontbrekend: [] });
    const id = opname(d.id, 'herstel', huidig, p.samenvatting);
    if (!isHandmatig(d.id)) pasToe(d.id, p);
    return ok({ plan, momentopnameId: id, toegepast: true, gecontroleerd: !isHandmatig(d.id), ontbrekend: isHandmatig(d.id) ? p.toevoegen : [] });
  },
  [DNS_API.bind]: (b) => {
    const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND');
    if (b.actie === 'uitvoer') return ok({ bestandsnaam: `${d.domeinAscii}.zone`, tekst: bindTekst(d.domeinAscii, zones.get(d.id)!) });
    const tekst = String(b.tekst ?? ''); if (!tekst.trim()) return fout(400, 'BIND_TEKST_ONGELDIG');
    const records = zoneTekstLezen(tekst, d.domeinAscii);
    const regels = tekst.split(/\r?\n/).filter((x) => x.trim() && !/^\s*[;$]/.test(x)).length;
    const huidig = zones.get(d.id)!;
    const p = berekenPlan(huidig, records, [...new Set(huidig.map(paar))]);
    const id = opname(d.id, 'bind_import', records, p.samenvatting);
    return ok({ records, overgeslagen: Math.max(0, regels - records.length), momentopnameId: id, plan: planUit(d.domeinAscii, p, isHandmatig(d.id)) });
  },
  [DNS_API.beschikbaarheid]: (b) => {
    const naam = String(b.domein ?? '').trim().toLowerCase();
    if (!naam.includes('.')) return fout(400, 'DOMEIN_ONGELDIG');
    const bezet = domeinen.some((d) => d.domeinAscii === naam || d.domeinUnicode === naam);
    return ok({ uitslag: bezet ? { domein: naam, stand: 'bezet', bron: 'dns' } : { domein: naam, stand: 'vrij', bron: 'rdap', rdapServer: 'rdap.voorbeeld.invalid' } });
  },
  [DNS_API.koppelingStand]: (b) => {
    const k = koppelingen.get(String(b.domeinId));
    return ok({ koppeling: k ? { id: `k-${b.domeinId}`, aanbieder: k.aanbieder, etiket: k.etiket, openbareConfig: {}, laatstGoedOp: new Date(nu - 18e5).toISOString(), laatsteFout: '', aangemaaktOp: new Date(k.sinds).toISOString() } : null });
  },
  [DNS_API.koppelingMaken]: (b) => {
    const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND');
    const aanbieder = String(b.aanbieder ?? ''); if (!aanbieder) return fout(400, 'DNS_AANBIEDER_ONBEKEND');
    // Секрет із форми нікуди не йде й не зберігається. · Het geheim uit het formulier gaat nergens heen.
    const etiket = String(b.etiket ?? '') || aanbieder;
    koppelingen.set(d.id, { aanbieder, etiket, sinds: Date.now() }); d.aanbieder = aanbieder; d.etiket = etiket;
    return ok({ koppeling: { id: `k-${d.id}`, aanbieder, etiket }, ...(b.controleer ? { controle: { goed: true, records: zones.get(d.id)!.length } } : {}) });
  },
  [DNS_API.koppelingIntrekken]: (b) => {
    const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND');
    const was = koppelingen.delete(d.id); d.aanbieder = null; d.etiket = null;
    return ok({ ingetrokken: was });
  },
  [STAND_API.status]: (b) => { const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND'); return ok({ uitslag: stand(d.id, b.soort as StandSoortUi, String(b.subdomein ?? '')) }); },
  [STAND_API.favicon]: (b) => ok(b.domeinId === 'd1' && !b.subdomein ? { data: `data:image/svg+xml;base64,${btoa(SVG)}`, type: 'image/svg+xml', bytes: SVG.length } : { geen: true, reden: 'STAND_BEREIK_HTTP_FOUT' }),
  [STAND_API.subdomein]: (b) => {
    const d = domein(b); if (!d) return fout(404, 'DOMEIN_ONBEKEND');
    // Ті самі правила, що в backend/eigen-domein-stand.ts (canoniekSubdomein, до 3 міток, дозволені служби).
    const n = canoniekSubdomein(b.subdomein ?? '');
    if (!n.ok || !n.ascii || n.ascii.split('.').length > 3) return fout(400, 'SUBDOMEIN_ONGELDIG', n.ok ? {} : { reden: n.code });
    const dienst = String(b.dienst ?? '');
    if (!Object.prototype.hasOwnProperty.call(DIENST_LABELS, dienst)) return fout(400, 'SUBDOMEIN_DIENST_ONGELDIG');
    if (d.status !== 'actief') return fout(409, 'DOMEIN_NIET_ACTIEF');
    if ((d.subdomeinen ?? []).some((x) => x.ascii === n.ascii)) return fout(409, 'SUBDOMEIN_BESTAAT');
    (d.subdomeinen ??= []).push({ ascii: n.ascii, unicode: n.unicode, dienst, actief: true });
    return ok({ subdomein: { ascii: n.ascii, unicode: n.unicode, dienst }, voorstel: { naam: n.ascii, type: 'CNAME', waarde: VARIABELEN.cnameDoel } });
  },
};

declare global { interface Window { __perehliadOnbekend: string[]; __perehliadVerzoeken: number } }
/** Підмінити fetch; повертає нічого — після виклику сторінка бачить лише підставку. · fetch vervangen. */
export function installeerMaquetteServer(vertraging = 160) {
  window.__perehliadOnbekend = []; window.__perehliadVerzoeken = 0;
  const antwoord = (a: Antwoord) => new Response(JSON.stringify(a.lichaam), { status: a.status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (invoer: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof invoer === 'string' ? invoer : invoer instanceof URL ? invoer.href : invoer.url;
    const pad = url.replace(/^[a-z]+:\/\/[^/]*/i, '').split('?')[0]!;
    window.__perehliadVerzoeken++;
    const route = ROUTES[pad];
    if (!route) { window.__perehliadOnbekend.push(pad); return antwoord(fout(404, 'NOT_FOUND')); }
    let lichaam: B = {};
    try { lichaam = init?.body ? JSON.parse(String(init.body)) as B : {}; } catch { lichaam = {}; }
    await new Promise((k) => setTimeout(k, vertraging));
    return antwoord(route(lichaam));
  };
}
