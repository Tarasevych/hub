// DOMEIN-001, редизайн «Власні домени», частина 4.12 — логіка форми одного запису DNS (орієнтир — форма запису в Cloudflare):
// перелік типів із поясненням, чому тип неактивний; TTL зі списку; перевірка кожного поля на льоту з конкретною причиною;
// перетворення форми на запис і назад; набір пари «ім’я + тип» для наявного списку змін «було → стане». Сервер не змінюється:
// він і далі отримує лише список бажаних записів і замінює кожну пару з нього повністю.
// DOMEIN-001, herontwerp, deel 4.12 — logica van het formulier voor één DNS-record: typen met reden waarom een type uit staat,
// TTL uit een lijst, directe controle per veld met een concrete reden, formulier ↔ record, en de set van een paar
// «naam + type» voor de bestaande lijst «was → wordt». De server blijft ongewijzigd.
import { naarPunycode } from '../../shared/domein-idna';
import { relatieveNaam, TTL_STANDAARD, DNS_TYPES_UI, type DnsRecordUi } from './eigen-domein-dns-client';
import { toonNaam } from './eigen-domein-stand-client';

export type Tw = readonly [string, string];
export type CaaTag = 'issue' | 'issuewild' | 'iodef';
export type Vorm = { type: string; naam: string; waarde: string; ttl: string; prioriteit: string; gewicht: string; poort: string; caaVlag: '0' | '128'; caaTag: CaaTag };
export type Veld = 'type' | 'naam' | 'waarde' | 'prioriteit' | 'gewicht' | 'poort' | 'ttl';
export type Uitslag = { fouten: Partial<Record<Veld, Tw>>; waarschuwingen: Partial<Record<Veld, Tw>> };
type Rij = { naam: string; type: string; waarde: string; ttl: number; prioriteit?: number };

/** Усі типи зі списку Cloudflare, у тому ж порядку. · Alle typen uit de lijst van Cloudflare. */
export const ALLE_TYPES = ['A', 'AAAA', 'CAA', 'CERT', 'CNAME', 'DNSKEY', 'DS', 'HTTPS', 'LOC', 'MX', 'NAPTR', 'NS', 'OPENPGPKEY', 'PTR', 'SMIMEA', 'SRV', 'SSHFP', 'SVCB', 'TLSA', 'TXT', 'URI'] as const;

/** Коротке пояснення типу в списку. · Korte uitleg per type. */
export const TYPE_UITLEG: Record<string, Tw> = {
  A: ['Адреса IPv4', 'IPv4-adres'], AAAA: ['Адреса IPv6', 'IPv6-adres'], CAA: ['Хто видає сертифікати', 'Wie certificaten uitgeeft'],
  CNAME: ['Інша назва', 'Andere naam'], MX: ['Поштовий сервер', 'Mailserver'], NS: ['Сервер імен', 'Naamserver'],
  SRV: ['Служба й порт', 'Dienst en poort'], TXT: ['Текст: SPF, DKIM, підтвердження', 'Tekst: SPF, DKIM, verificatie'],
};

const ZONDER_SRV: Record<string, string> = { namecheap: 'Namecheap', admtools: 'admin.tools' };

/** Чи можна вибрати тип для цього постачальника — і чому ні. · Of een type kan voor deze aanbieder, en waarom niet. */
export function typeStaat(type: string, aanbieder: string | null): { actief: boolean; reden?: Tw } {
  if (type === 'DS' || type === 'DNSKEY') return { actief: false, reden: ['DNSSEC: ключі веде постачальник DNS, а DS вносить реєстратор — не вручну тут.', 'DNSSEC: de sleutels beheert de DNS-aanbieder, DS zet de registrar — niet hier met de hand.'] };
  if (type === 'PTR') return { actief: false, reden: ['PTR живе у зворотній зоні власника IP-адреси, не у вашому домені.', 'PTR hoort in de omgekeerde zone van de eigenaar van het IP-adres, niet in uw domein.'] };
  if (!(DNS_TYPES_UI as readonly string[]).includes(type)) return { actief: false, reden: [`Наш сервер і перехідники поки не пишуть цей тип. Доступні: ${DNS_TYPES_UI.join(', ')}.`, `Onze server en adapters schrijven dit type nog niet. Beschikbaar: ${DNS_TYPES_UI.join(', ')}.`] };
  if (type === 'SRV' && aanbieder && ZONDER_SRV[aanbieder]) return { actief: false, reden: [`API ${ZONDER_SRV[aanbieder]} не дозволяє писати SRV.`, `De API van ${ZONDER_SRV[aanbieder]} laat geen SRV schrijven.`] };
  return { actief: true };
}

/** TTL зі списку; «авто» — стандарт сервера (1 год). · TTL uit een lijst; «automatisch» = serverstandaard. */
export const TTL_KEUZES: Array<{ id: string; sec: number; label: Tw }> = [
  { id: 'auto', sec: TTL_STANDAARD, label: ['Авто', 'Automatisch'] },
  ...([[60, '1 хв', '1 min'], [120, '2 хв', '2 min'], [300, '5 хв', '5 min'], [600, '10 хв', '10 min'], [900, '15 хв', '15 min'], [1800, '30 хв', '30 min'],
    [3600, '1 год', '1 uur'], [7200, '2 год', '2 uur'], [18000, '5 год', '5 uur'], [43200, '12 год', '12 uur'], [86400, '1 доба', '1 dag']] as const)
    .map(([sec, uk, nl]) => ({ id: String(sec), sec, label: [uk, nl] as Tw })),
];
export const ttlSec = (id: string): number => TTL_KEUZES.find((k) => k.id === id)?.sec ?? (Number(id) || TTL_STANDAARD);
export const ttlId = (sec: number): string => (sec === TTL_STANDAARD ? 'auto' : String(sec));

/** Чи можна вибрати TTL для цього постачальника. · Of deze TTL kan bij deze aanbieder. */
export function ttlStaat(id: string, aanbieder: string | null): { actief: boolean; reden?: Tw } {
  if (aanbieder === 'admtools' && id !== 'auto') return { actief: false, reden: ['API admin.tools не задає TTL: діє стандарт постачальника.', 'De API van admin.tools stelt geen TTL in: de standaard van de aanbieder geldt.'] };
  if (aanbieder === 'desec' && ttlSec(id) < 3600) return { actief: false, reden: ['У deSEC найменший TTL — 1 год.', 'Bij deSEC is de kleinste TTL 1 uur.'] };
  return { actief: true };
}

export const LEGE_VORM: Vorm = { type: 'A', naam: '', waarde: '', ttl: 'auto', prioriteit: '10', gewicht: '5', poort: '', caaVlag: '0', caaTag: 'issue' };

const zonderPunt = (s: string) => s.trim().replace(/\.+$/, '');
const labelAscii = (l: string) => (/^[\x00-\x7f]*$/.test(l) ? l.toLowerCase() : `xn--${naarPunycode(l.normalize('NFC').toLocaleLowerCase('uk'))}`);
/** Назва вузла в ASCII (Punycode для Unicode). · Hostnaam in ASCII. */
export const hostAscii = (s: string) => zonderPunt(s).split('.').map(labelAscii).join('.');

/** Ім’я з поля → повне ім’я в ASCII (або причина). · Naam uit het veld → volledige naam. */
export function naamAbsoluut(invoer: string, zone: string): { naam?: string; fout?: Tw } {
  const z = zone.replace(/\.$/, '').toLowerCase();
  let s = invoer.trim().replace(/\.+$/, '');
  if (!s || s === '@') return { naam: z };
  const zu = toonNaam(z);
  const laag = s.toLocaleLowerCase('uk');
  if (laag === z || laag === zu) return { naam: z };
  if (laag.endsWith(`.${z}`)) s = s.slice(0, -(z.length + 1)); else if (laag.endsWith(`.${zu}`)) s = s.slice(0, -(zu.length + 1));
  if (/\s/.test(s)) return { fout: ['Ім’я без пробілів: частини розділяються крапкою.', 'Naam zonder spaties: delen scheiden met een punt.'] };
  const labels = s.split('.');
  for (const [i, l] of labels.entries()) {
    if (!l) return { fout: ['Порожня частина імені між крапками.', 'Leeg deel van de naam tussen punten.'] };
    if (l === '*') { if (i !== 0) return { fout: ['«*» можна лише на початку імені.', '«*» mag alleen vooraan in de naam.'] }; continue; }
    const a = labelAscii(l);
    if (a.length > 63) return { fout: [`Частина «${l}» довша за 63 знаки.`, `Deel «${l}» is langer dan 63 tekens.`] };
    const vreemd = /[^a-z0-9_-]/.exec(a.replace(/^xn--/, ''));
    if (vreemd && /^[\x00-\x7f]*$/.test(l)) return { fout: [`Недозволений знак «${vreemd[0]}»: лише літери, цифри, «-» і «_».`, `Teken «${vreemd[0]}» mag niet: alleen letters, cijfers, «-» en «_».`] };
    if (/^-|-$/.test(l)) return { fout: [`Частина «${l}» не може починатися чи закінчуватися дефісом.`, `Deel «${l}» mag niet met een streepje beginnen of eindigen.`] };
  }
  const naam = `${labels.map((l) => (l === '*' ? l : labelAscii(l))).join('.')}.${z}`;
  if (naam.length > 253) return { fout: ['Повне ім’я довше за 253 знаки.', 'De volledige naam is langer dan 253 tekens.'] };
  return { naam };
}

/** IPv4: причина або null. · IPv4: reden of null. */
export function ipv4Fout(s: string): Tw | null {
  const w = s.trim();
  if (!w) return ['Вкажіть адресу IPv4, напр. 192.0.2.10.', 'Vul een IPv4-adres in, bv. 192.0.2.10.'];
  if (w.includes(':')) return ['Це адреса IPv6 — для неї тип AAAA.', 'Dit is een IPv6-adres — kies type AAAA.'];
  const d = w.split('.');
  if (d.length !== 4 || d.some((x) => !/^\d{1,3}$/.test(x))) return ['Це не IPv4-адреса: потрібні чотири числа через крапку.', 'Dit is geen IPv4-adres: vier getallen met punten nodig.'];
  const te = d.find((x) => Number(x) > 255);
  return te ? [`Число «${te}» поза межами 0–255.`, `Getal «${te}» valt buiten 0–255.`] : null;
}
/** Приватна чи службова IPv4. · Privé- of speciaal IPv4-adres. */
export function ipv4Prive(s: string): boolean {
  const [a, b] = s.trim().split('.').map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

/** IPv6: причина або null. · IPv6: reden of null. */
export function ipv6Fout(s: string): Tw | null {
  const w = s.trim().toLowerCase();
  if (!w) return ['Вкажіть адресу IPv6, напр. 2001:db8::10.', 'Vul een IPv6-adres in, bv. 2001:db8::10.'];
  if (!w.includes(':') && !ipv4Fout(w)) return ['Це адреса IPv4 — для неї тип A.', 'Dit is een IPv4-adres — kies type A.'];
  if (w.includes('.')) return ['Запишіть IPv6 лише шістнадцятковими групами, без крапок.', 'Schrijf IPv6 alleen in hexadecimale groepen, zonder punten.'];
  if (/[^0-9a-f:]/.test(w)) return ['У IPv6 лише цифри 0–9, літери a–f і двокрапки.', 'IPv6 bevat alleen 0–9, a–f en dubbele punten.'];
  const dubbel = w.split('::');
  if (dubbel.length > 2) return ['«::» можна лише раз.', '«::» mag maar één keer.'];
  const groepen = dubbel.flatMap((x) => (x ? x.split(':') : []));
  if (groepen.some((g) => !g || g.length > 4)) return ['Кожна група IPv6 — від 1 до 4 знаків.', 'Elke IPv6-groep heeft 1 tot 4 tekens.'];
  if (dubbel.length === 1 ? groepen.length !== 8 : groepen.length > 7) return ['В IPv6 вісім груп (або менше з «::»).', 'IPv6 heeft acht groepen (of minder met «::»).'];
  return null;
}

/** Назва вузла (ціль): причина або null. · Hostnaam (doel): reden of null. */
export function hostFout(s: string, wat: Tw = ['ціль', 'doel']): Tw | null {
  const w = zonderPunt(s);
  if (!w) return [`Вкажіть ${wat[0]}: повне ім’я вузла, напр. mail.voorbeeld.nl.`, `Vul het ${wat[1]} in: volledige hostnaam, bv. mail.voorbeeld.nl.`];
  if (!ipv4Fout(w) || (w.includes(':') && !ipv6Fout(w))) return ['Тут потрібне ім’я вузла, а не IP-адреса.', 'Hier hoort een hostnaam, geen IP-adres.'];
  if (/\s|\/|:/.test(w)) return ['Ім’я вузла без пробілів, «/» і «:» (без https://).', 'Hostnaam zonder spaties, «/» en «:» (zonder https://).'];
  const a = hostAscii(w);
  if (!a.includes('.')) return ['Потрібне повне ім’я з крапкою, напр. app.voorbeeld.nl.', 'Volledige naam met een punt nodig, bv. app.voorbeeld.nl.'];
  if (a.split('.').some((l) => !l || l.length > 63 || /[^a-z0-9_-]/.test(l) || /^-|-$/.test(l))) return ['Ім’я вузла має недозволені знаки або порожню частину.', 'De hostnaam heeft ongeldige tekens of een leeg deel.'];
  return null;
}

const getal = (s: string, min: number, max: number, wat: Tw): Tw | null => {
  if (!/^\d{1,5}$/.test(s.trim())) return [`${wat[0]}: потрібне ціле число ${min}–${max}.`, `${wat[1]}: heel getal ${min}–${max} nodig.`];
  const n = Number(s); return n < min || n > max ? [`${wat[0]}: ${n} поза межами ${min}–${max}.`, `${wat[1]}: ${n} valt buiten ${min}–${max}.`] : null;
};

/** Перевіряє форму. rijen — поточні записи зони; oud — запис, що змінюється. · Controleert het formulier. */
export function controleer(v: Vorm, zone: string, rijen: readonly Rij[] = [], oud: Rij | null = null): Uitslag {
  const fouten: Uitslag['fouten'] = {}; const waarschuwingen: Uitslag['waarschuwingen'] = {};
  if (!(DNS_TYPES_UI as readonly string[]).includes(v.type)) fouten.type = ['Виберіть доступний тип.', 'Kies een beschikbaar type.'];
  const n = naamAbsoluut(v.naam, zone);
  if (n.fout) fouten.naam = n.fout;
  const z = zone.replace(/\.$/, '').toLowerCase();
  const w = v.waarde.trim();
  switch (v.type) {
    case 'A': { const f = ipv4Fout(w); if (f) fouten.waarde = f; else if (ipv4Prive(w)) waarschuwingen.waarde = ['Приватна чи службова адреса: з інтернету до неї не дістатися.', 'Privé- of speciaal adres: vanaf internet niet bereikbaar.']; break; }
    case 'AAAA': { const f = ipv6Fout(w); if (f) fouten.waarde = f; break; }
    case 'CNAME': case 'NS': { const f = hostFout(w); if (f) fouten.waarde = f; break; }
    case 'MX': { const f = hostFout(w, ['поштовий сервер', 'mailserver']); if (f) fouten.waarde = f; const p = getal(v.prioriteit, 0, 65535, ['Пріоритет', 'Prioriteit']); if (p) fouten.prioriteit = p; break; }
    case 'SRV': {
      const f = hostFout(w); if (f) fouten.waarde = f;
      const p = getal(v.prioriteit, 0, 65535, ['Пріоритет', 'Prioriteit']); if (p) fouten.prioriteit = p;
      const g = getal(v.gewicht, 0, 65535, ['Вага', 'Gewicht']); if (g) fouten.gewicht = g;
      const po = getal(v.poort, 1, 65535, ['Порт', 'Poort']); if (po) fouten.poort = po;
      if (!fouten.naam && !/^_[a-z0-9-]+\._(tcp|udp|tls)(\.|$)/i.test(v.naam.trim())) waarschuwingen.naam = ['Для SRV ім’я зазвичай «_служба._протокол», напр. _sip._tcp.', 'Bij SRV is de naam meestal «_dienst._protocol», bv. _sip._tcp.'];
      break;
    }
    case 'CAA': {
      if (v.caaTag === 'iodef') { if (!/^(mailto:[^\s@]+@[^\s@]+\.[^\s@]+|https?:\/\/\S+\.\S+)$/i.test(w)) fouten.waarde = ['Для iodef — адреса «mailto:…» або «https://…».', 'Bij iodef een adres «mailto:…» of «https://…».']; }
      else if (w !== ';') { const doel = w.split(';')[0]!.trim(); const f = hostFout(doel, ['видавця', 'uitgever']); if (f) fouten.waarde = !w ? ['Вкажіть видавця, напр. letsencrypt.org (або «;» — нікому).', 'Vul de uitgever in, bv. letsencrypt.org (of «;» — niemand).'] : f; }
      if (/"/.test(w)) fouten.waarde = ['Без лапок: їх додамо самі.', 'Zonder aanhalingstekens: die zetten wij.'];
      break;
    }
    case 'TXT': {
      if (!w) fouten.waarde = ['Вкажіть текст запису.', 'Vul de tekst van het record in.'];
      else if (w.length > 2048) fouten.waarde = ['Текст довший за 2048 знаків.', 'De tekst is langer dan 2048 tekens.'];
      else if (/^".*"$/.test(w)) waarschuwingen.waarde = ['Лапки навколо не потрібні: їх додамо самі.', 'Aanhalingstekens rondom zijn niet nodig.'];
      break;
    }
    default: break;
  }
  if (!ttlStaat(v.ttl, null).actief) fouten.ttl = ['Виберіть TTL зі списку.', 'Kies een TTL uit de lijst.'];
  if (n.naam) {
    const elders = rijen.filter((r) => r.naam === n.naam && !(oud && zelfde(r, oud)));
    if (v.type === 'CNAME' && n.naam === z) waarschuwingen.naam = ['CNAME на самому домені суперечить стандарту; не всі постачальники його приймуть.', 'CNAME op het domein zelf wijkt af van de norm; niet elke aanbieder neemt het aan.'];
    else if (v.type === 'CNAME' && elders.length) waarschuwingen.naam = [`Поруч із CNAME не може бути інших записів, а тут уже є: ${[...new Set(elders.map((r) => r.type))].join(', ')}.`, `Naast een CNAME horen geen andere records, en hier staan al: ${[...new Set(elders.map((r) => r.type))].join(', ')}.`];
    else if (v.type !== 'CNAME' && elders.some((r) => r.type === 'CNAME')) waarschuwingen.naam = ['На цьому імені вже є CNAME: інші записи поруч із ним не працюватимуть.', 'Op deze naam staat al een CNAME: andere records ernaast werken niet.'];
    else if (v.type === 'NS' && n.naam === z) waarschuwingen.naam = ['NS самого домену змінюють у реєстратора, не в зоні.', 'De NS van het domein zelf wijzigt u bij de registrar, niet in de zone.'];
    if (!Object.keys(fouten).length) {
      const r = naarRecord(v, zone);
      if (rijen.some((x) => zelfde(x, r) && !(oud && zelfde(x, oud)))) fouten.waarde = ['Такий запис уже є в зоні.', 'Dit record staat al in de zone.'];
    }
  }
  return { fouten, waarschuwingen };
}

/** Форма → запис у вигляді сервера. · Formulier → record in servervorm. */
export function naarRecord(v: Vorm, zone: string): DnsRecordUi {
  const naam = naamAbsoluut(v.naam, zone).naam ?? zone;
  const w = v.waarde.trim();
  const ttl = ttlSec(v.ttl);
  switch (v.type) {
    case 'AAAA': return { naam, type: v.type, waarde: w.toLowerCase(), ttl };
    case 'CNAME': case 'NS': return { naam, type: v.type, waarde: hostAscii(w), ttl };
    case 'MX': return { naam, type: v.type, waarde: hostAscii(w), ttl, prioriteit: Number(v.prioriteit) };
    case 'SRV': return { naam, type: v.type, waarde: `${Number(v.gewicht)} ${Number(v.poort)} ${hostAscii(w)}`, ttl, prioriteit: Number(v.prioriteit) };
    case 'CAA': return { naam, type: v.type, waarde: `${v.caaVlag} ${v.caaTag} "${v.caaTag === 'iodef' || w === ';' ? w : hostAscii(w.split(';')[0]!) + (w.includes(';') ? w.slice(w.indexOf(';')) : '')}"`, ttl };
    // Рядковий список зберігає TXT з одинарними пробілами. · De regellijst bewaart TXT met enkele spaties.
    case 'TXT': return { naam, type: v.type, waarde: w.replace(/^"(.*)"$/, '$1').replace(/\s+/g, ' '), ttl };
    default: return { naam, type: v.type, waarde: w, ttl };
  }
}

/** Запис → форма (для зміни наявного). · Record → formulier. */
export function vanRecord(r: Rij, zone: string): Vorm {
  const v: Vorm = { ...LEGE_VORM, type: r.type, naam: relatieveNaam(r.naam, zone) === '@' ? '@' : toonNaam(relatieveNaam(r.naam, zone)), ttl: ttlId(r.ttl) };
  const doel = (s: string) => toonNaam(zonderPunt(s));
  if (r.type === 'MX') return { ...v, waarde: doel(r.waarde), prioriteit: String(r.prioriteit ?? 10) };
  if (r.type === 'SRV') { const [g, p, d] = r.waarde.split(/\s+/); return { ...v, prioriteit: String(r.prioriteit ?? 10), gewicht: g ?? '0', poort: p ?? '', waarde: doel(d ?? '') }; }
  if (r.type === 'CAA') { const m = /^(\d+)\s+(\S+)\s+"?(.*?)"?$/.exec(r.waarde); const tag = (['issue', 'issuewild', 'iodef'].includes(m?.[2] ?? '') ? m![2] : 'issue') as CaaTag; return { ...v, caaVlag: m?.[1] === '128' ? '128' : '0', caaTag: tag, waarde: m?.[3] ?? '' }; }
  if (r.type === 'CNAME' || r.type === 'NS') return { ...v, waarde: doel(r.waarde) };
  return { ...v, waarde: r.waarde };
}

const DOEL = new Set(['CNAME', 'NS', 'MX', 'SRV']);
const norm = (r: Rij) => {
  let w = r.waarde.trim();
  if (DOEL.has(r.type)) w = w.toLowerCase().replace(/\.+$/, '');
  if (r.type === 'AAAA') w = w.toLowerCase();
  return `${r.naam.replace(/\.$/, '').toLowerCase()}|${r.type}|${r.type === 'MX' || r.type === 'SRV' ? (r.prioriteit ?? 10) : ''}|${w}`;
};
/** Той самий запис (без TTL). · Hetzelfde record (zonder TTL). */
export const zelfde = (a: Rij, b: Rij) => norm(a) === norm(b);
const alsUi = (r: Rij): DnsRecordUi => ({ naam: r.naam, type: r.type, waarde: r.waarde, ttl: r.ttl, ...(r.prioriteit !== undefined ? { prioriteit: r.prioriteit } : {}) });

export type PaarSet = { naam: string; type: string; records: DnsRecordUi[] };

/**
 * Нові набори пар для списку змін. Сервер замінює кожну пару зі списку повністю, тож у набір ідуть і сусідні записи пари.
 * Останній запис пари сервер через список видалити не вміє (пара без записів у списку не керується) — тоді причина.
 * Nieuwe paarsets voor de lijst. Het laatste record van een paar kan de server via de lijst niet verwijderen — dan een reden.
 */
export function paarWijziging(gewenst: readonly DnsRecordUi[], zoneRijen: readonly Rij[], oud: Rij | null, nieuw: DnsRecordUi | null): { sets: PaarSet[]; fout?: Tw } {
  const setVan = (naam: string, type: string): DnsRecordUi[] => {
    const uitLijst = gewenst.filter((r) => r.naam === naam && r.type === type);
    return (uitLijst.length ? uitLijst : zoneRijen.filter((r) => r.naam === naam && r.type === type)).map(alsUi);
  };
  const laatste: Tw = ['Це останній запис цієї пари «ім’я + тип»: сервер поки не видаляє його через список. Приберіть його в панелі постачальника.', 'Dit is het laatste record van dit paar «naam + type»: de server verwijdert het nog niet via de lijst. Verwijder het in het paneel van de aanbieder.'];
  if (oud && (!nieuw || oud.naam !== nieuw.naam || oud.type !== nieuw.type)) {
    const rest = setVan(oud.naam, oud.type).filter((r) => !zelfde(r, oud));
    if (!rest.length) return { sets: [], fout: nieuw ? ['Ім’я чи тип останнього запису пари змінити не можна: старий запис лишився б. Додайте новий запис, а старий приберіть у панелі постачальника.', 'Naam of type van het laatste record van een paar kan niet wijzigen: het oude bleef staan. Voeg een nieuw record toe en verwijder het oude bij de aanbieder.'] : laatste };
    const sets: PaarSet[] = [{ naam: oud.naam, type: oud.type, records: rest }];
    if (nieuw) sets.push({ naam: nieuw.naam, type: nieuw.type, records: [...setVan(nieuw.naam, nieuw.type).filter((r) => !zelfde(r, nieuw)), nieuw] });
    return { sets };
  }
  if (!nieuw) return { sets: [] };
  const basis = setVan(nieuw.naam, nieuw.type).filter((r) => !zelfde(r, nieuw) && !(oud && zelfde(r, oud)));
  return { sets: [{ naam: nieuw.naam, type: nieuw.type, records: [...basis, nieuw] }] };
}

/** Набори пар у список: інші пари лишаються. · Paarsets in de lijst; andere paren blijven. */
export function lijstMetSets(gewenst: readonly DnsRecordUi[], sets: readonly PaarSet[]): DnsRecordUi[] {
  const weg = (r: DnsRecordUi) => sets.some((s) => s.naam === r.naam && s.type === r.type);
  return [...gewenst.filter((r) => !weg(r)), ...sets.flatMap((s) => s.records)];
}

/** Чи можна видалити запис через список (є сусіди в парі). · Of verwijderen via de lijst kan. */
export const kanVerwijderen = (gewenst: readonly DnsRecordUi[], zoneRijen: readonly Rij[], r: Rij) => !paarWijziging(gewenst, zoneRijen, r, null).fout;
