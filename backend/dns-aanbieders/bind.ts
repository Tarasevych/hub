// DOMEIN-001, Віха 4, частина 4.1 — ручний режим: файл зони BIND (RFC 1035) — формування, розбір і картки копіювання.
// DOMEIN-001, mijlpaal 4, deel 4.1 — handmatige modus: BIND-zonebestand (RFC 1035) maken en lezen, en kopieerkaarten.
//
// Для будь-якого реєстратора без програмного інтерфейсу: людина бачить різницю «було → стане» і картки з полями (ім'я, тип,
// значення, TTL, пріоритет) для копіювання в один натиск, або завантажує/вивантажує стандартний файл зони.
// Voor elke registrar zonder API: verschil en kopieerkaarten, of een standaard zonebestand.
import { DnsFout, normaliseerRecord, txtVoorZone, zoneAscii, type DnsAanbieder, type DnsRecord, type DnsWijzigingPlan } from './poort';

const relatief = (naam: string, zone: string) => (naam === zone ? '@' : naam.endsWith(`.${zone}`) ? naam.slice(0, -(zone.length + 1)) : `${naam}.`);
const absoluutDoel = (w: string) => `${w.replace(/\.+$/, '')}.`;

/** Значення запису у вигляді зони. · Recordwaarde in zonevorm. */
export function waardeVoorZone(r: DnsRecord): string {
  if (r.type === 'TXT') return txtVoorZone(r.waarde);
  if (r.type === 'CNAME' || r.type === 'NS') return absoluutDoel(r.waarde);
  if (r.type === 'MX') return `${r.prioriteit ?? 10} ${absoluutDoel(r.waarde)}`;
  if (r.type === 'SRV') return `${r.prioriteit ?? 10} ${r.waarde.replace(/\s+(\S+?)\.?$/, ' $1.')}`;
  return r.waarde;
}

/** Файл зони: $ORIGIN, $TTL, записи в сталому порядку. · Zonebestand met $ORIGIN, $TTL en records in vaste volgorde. */
export function zoneBestandMaken(zone: string, records: readonly DnsRecord[], ttl = 3600): string {
  const z = zoneAscii(zone);
  const rijen = [...records].sort((a, b) => (a.naam === b.naam ? (a.type === b.type ? a.waarde.localeCompare(b.waarde) : a.type.localeCompare(b.type)) : a.naam.localeCompare(b.naam)))
    .map((r) => `${relatief(r.naam, z)}\t${r.ttl}\tIN\t${r.type}\t${waardeVoorZone(r)}`);
  return [`$ORIGIN ${z}.`, `$TTL ${ttl}`, ...rijen, ''].join('\n');
}

/** Розбір файла зони (без SOA; дужки, коментарі, лапки, $ORIGIN, $TTL, пропущене ім'я). · Zonebestand lezen. */
export function zoneBestandLezen(tekst: string, zone: string): { records: DnsRecord[]; overgeslagen: number } {
  let origin = zoneAscii(zone);
  let standaardTtl = 3600;
  let vorigeNaam = origin;
  const records: DnsRecord[] = [];
  let overgeslagen = 0;
  // Дужки: склеїти багаторядкові записи; коментарі ; поза лапками прибрати. · Haakjes samenvoegen, commentaar weg.
  const logisch: string[] = [];
  let buffer = '', diepte = 0;
  for (const ruw of String(tekst).split(/\r?\n/)) {
    let r = '', inLapk = false;
    for (let i = 0; i < ruw.length; i++) {
      const c = ruw[i];
      if (c === '\\' && inLapk) { r += c + (ruw[i + 1] ?? ''); i++; continue; }
      if (c === '"') inLapk = !inLapk;
      if (c === ';' && !inLapk) break;
      if (!inLapk && c === '(') { diepte++; r += ' '; continue; }
      if (!inLapk && c === ')') { diepte = Math.max(0, diepte - 1); r += ' '; continue; }
      r += c;
    }
    buffer += (buffer ? ' ' : '') + (diepte > 0 || buffer ? r.trim() : r);
    if (diepte === 0) { if (buffer.trim()) logisch.push(buffer); buffer = ''; }
  }
  if (buffer.trim()) logisch.push(buffer);
  for (const regel of logisch) {
    const begintMetRuimte = /^\s/.test(regel);
    const tokens = regel.trim().match(/"(?:[^"\\]|\\.)*"|\S+/g) || [];
    const eerste = tokens[0];
    if (eerste === undefined) continue;
    if (eerste.toUpperCase() === '$ORIGIN') { origin = zoneAscii(tokens[1] || origin); continue; }
    if (eerste.toUpperCase() === '$TTL') { standaardTtl = Number(tokens[1]) || standaardTtl; continue; }
    if (eerste.startsWith('$')) { overgeslagen++; continue; }
    let i = 0;
    let naam = vorigeNaam;
    if (!begintMetRuimte) { naam = eerste === '@' ? origin : eerste.endsWith('.') ? eerste : `${eerste}.${origin}.`; i = 1; }
    let ttl = standaardTtl;
    for (let k = 0; k < 2 && i < tokens.length; k++) {
      const t = tokens[i] ?? '';
      if (/^\d+$/.test(t)) { ttl = Number(t); i++; } else if (/^(IN|CH|HS)$/i.test(t)) i++;
    }
    const type = (tokens[i++] || '').toUpperCase();
    const rest = tokens.slice(i);
    vorigeNaam = naam;
    // Цілі CNAME/NS/MX/SRV: «@» і відносні імена доповнюються $ORIGIN (RFC 1035). · Doelen aanvullen met $ORIGIN.
    const doel = (w: string | undefined) => (!w ? '' : w === '@' ? `${origin}.` : w.endsWith('.') ? w : `${w}.${origin}.`);
    try {
      if (type === 'SOA') { overgeslagen++; continue; }
      if (type === 'MX') { records.push(normaliseerRecord({ naam, type, prioriteit: Number(rest[0]), waarde: doel(rest[1]), ttl }, zone)); continue; }
      if (type === 'SRV') { records.push(normaliseerRecord({ naam, type, prioriteit: Number(rest[0]), waarde: [...rest.slice(1, 3), doel(rest[3])].join(' ').replace(/\.$/, ''), ttl }, zone)); continue; }
      if (type === 'TXT') { records.push(normaliseerRecord({ naam, type, waarde: rest.join(' '), ttl }, zone)); continue; }
      if (type === 'CAA') { records.push(normaliseerRecord({ naam, type, waarde: rest.join(' '), ttl }, zone)); continue; }
      records.push(normaliseerRecord({ naam, type: type as DnsRecord['type'], waarde: type === 'CNAME' || type === 'NS' ? doel(rest[0]) : (rest[0] ?? ''), ttl }, zone));
    } catch (e) { if (e instanceof DnsFout) overgeslagen++; else throw e; }
  }
  return { records, overgeslagen };
}

/** Картка для ручного внесення: поля так, як їх просять кабінети реєстраторів. · Kopieerkaart met velden. */
export type KopieerKaart = { actie: 'toevoegen' | 'verwijderen'; naam: string; naamRelatief: string; type: string; waarde: string; ttl: number; prioriteit?: number };
export function kopieerKaarten(zone: string, plan: DnsWijzigingPlan): KopieerKaart[] {
  const z = zoneAscii(zone);
  const kaart = (actie: KopieerKaart['actie'], r: DnsRecord): KopieerKaart => ({
    actie, naam: r.naam, naamRelatief: relatief(r.naam, z), type: r.type, ttl: r.ttl,
    waarde: r.type === 'TXT' ? r.waarde : r.type === 'CNAME' || r.type === 'NS' || r.type === 'MX' ? absoluutDoel(r.waarde) : r.waarde,
    ...(r.prioriteit !== undefined ? { prioriteit: r.prioriteit } : {}),
  });
  return [...plan.verwijderen.map((r) => kaart('verwijderen', r)), ...plan.toevoegen.map((r) => kaart('toevoegen', r))];
}

/**
 * Ручний «постачальник» для того самого конвеєра: зону читає з останнього відомого стану (знімок або файл), а застосування —
 * це картки для людини; після внесення людина натискає «Перевірити» (жива перевірка DNS у наступній частині).
 * Handmatige «aanbieder» voor dezelfde pijplijn: toepassen = kaarten voor de mens.
 */
export class HandmatigeAanbieder implements DnsAanbieder {
  readonly id = 'handmatig' as const;
  kaarten: KopieerKaart[] = [];
  constructor(private bekend: DnsRecord[]) {}
  async leesZone(): Promise<DnsRecord[]> { return this.bekend.map((r) => ({ ...r })); }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> { this.kaarten = kopieerKaarten(zone, plan); }
}
