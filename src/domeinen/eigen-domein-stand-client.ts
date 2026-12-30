// DOMEIN-001, Віха 4, частина 4.10 — клієнт живих станів, значків сайту й піддоменів: шляхи, запити, короткі тексти
// «Зараз: …» з конкретною причиною, готові записи зі змінних сервера і назви для показу (Unicode, Punycode окремо). Без DOM.
// DOMEIN-001, mijlpaal 4, deel 4.10 — client voor live standen, favicons en subdomeinen: paden, verzoeken, korte teksten
// «Nu: …» met de concrete oorzaak, kant-en-klare records uit servervariabelen en weergavenamen. Zonder DOM.
import { api } from '../platform/client';
import { vanPunycodeStrikt } from '../../shared/domein-idna';
import type { Context, Post } from './eigen-domein-dns-client';

export const STAND_API = {
  status: '/api/owner/domeinen/status',
  favicon: '/api/owner/domeinen/favicon',
  subdomein: '/api/owner/domeinen/subdomein',
} as const;

export type StandSoortUi = 'dns' | 'tls' | 'bereik' | 'mail';
export const STAND_SOORTEN_UI: readonly StandSoortUi[] = ['dns', 'tls', 'bereik', 'mail'];
export type StandUi = { soort: StandSoortUi; host: string; toon: 'goed' | 'wacht' | 'fout' | 'stil'; code: string; waarden: string[]; gecontroleerdOp: string; dagen?: number };
export type FaviconUi = { data: string; type: string; bytes: number; uitKas?: boolean } | { geen: true; reden: string; uitKas?: boolean };
export type SubdomeinUi = { ascii: string; unicode: string; dienst: string; actief: boolean };
export type VoorstelUi = { naam: string; type: 'CNAME'; waarde: string };
export type VariabelenUi = { ipv4: string; ipv6: string; cnameDoel: string; appNaam: [string, string] };
export const GEEN_VARIABELEN: VariabelenUi = { ipv4: '', ipv6: '', cnameDoel: '', appNaam: ['Мій простір', 'Mijn ruimte'] };

const standaardPost: Post = (url, data) => api.post(url, data);
/** Запити до сервера; post можна підмінити. · Verzoeken; post is vervangbaar. */
export function maakStandClient(ctx: Context, post: Post = standaardPost) {
  const p = async <T>(url: string, data: Record<string, unknown>): Promise<T> => (await post(url, { ...ctx, ...data })).data as T;
  return {
    status: async (domeinId: string, soort: StandSoortUi, subdomein = '') => (await p<{ uitslag: StandUi }>(STAND_API.status, { domeinId, soort, subdomein })).uitslag,
    favicon: async (domeinId: string, subdomein = '') => p<FaviconUi>(STAND_API.favicon, { domeinId, subdomein }),
    subdomeinMaken: (domeinId: string, subdomein: string, dienst: string) =>
      p<{ subdomein: { ascii: string; unicode: string; dienst: string }; voorstel: VoorstelUi }>(STAND_API.subdomein, { domeinId, subdomein, dienst }),
  };
}
export type StandClient = ReturnType<typeof maakStandClient>;

type T = (uk: string, nl: string) => string;

/** Назви служб для піддоменів (як у backend/eigen-domein-stand.ts DOEL_DIENSTEN). · Namen van diensten. */
export const DIENST_LABELS: Readonly<Record<string, readonly [string, string]>> = Object.freeze({
  hub: ['Головна', 'Startpagina'], identity: ['Особа й вхід', 'Identiteit en inloggen'], ai: ['Помічник ШІ', 'AI-assistent'],
  mail: ['Пошта', 'Post'], cloud: ['Хмара', 'Cloud'], github: ['Код (GitHub)', 'Code (GitHub)'], crm: ['Клієнти', 'Klanten'],
  huis: ['Дім', 'Huis'], connect: ['Родинний зв’язок (Connect)', 'Gezinsverbinding (Connect)'], api: ['Програмний доступ (API)', 'Programmatoegang (API)'], admin: ['Керування', 'Beheer'],
  mcp: ['З’єднання помічників (MCP)', 'Koppelingen voor assistenten (MCP)'], gedeeld_map: ['Спільна тека', 'Gedeelde map'], vitrine: ['Вітрина', 'Etalage'],
});
export const dienstLabel = (d: string, t: T) => { const p = DIENST_LABELS[d]; return p ? t(p[0], p[1]) : d; };

/** Підписи видів перевірки. · Labels per soort controle. */
export const SOORT_LABELS: Readonly<Record<StandSoortUi, readonly [string, string]>> = Object.freeze({
  dns: ['DNS', 'DNS'], tls: ['Сертифікат', 'Certificaat'], bereik: ['Доступність', 'Bereikbaarheid'], mail: ['Пошта', 'Post'],
});

/**
 * Короткий стан «Зараз: …» і конкретна причина для кожного коду сервера; {0}, {1} — значення з відповіді.
 * Korte stand «Nu: …» en de concrete oorzaak per servercode; {0}, {1} zijn waarden uit het antwoord.
 */
export const STAND_TEKSTEN: Readonly<Record<string, readonly [string, string, string, string]>> = Object.freeze({
  // Короткі слова — без технічних позначок (редизайн, VERSCHILLEN 2.6); подробиці — у причині. · Korte woorden zonder technische termen.
  STAND_DNS_WIJST_HIER: ['Вказує сюди', 'Wijst hierheen', 'Запис вказує на наш сервер ({0}). Нічого робити не треба.', 'Het record wijst naar onze server ({0}). Niets te doen.'],
  STAND_DNS_WIJST_ELDERS: ['Вказує не туди', 'Wijst elders', 'Запис вказує на {0}, а не на наш сервер. Замініть значення готовим записом.', 'Het record wijst naar {0}, niet naar onze server. Vervang de waarde door het kant-en-klare record.'],
  STAND_DNS_GEEN_RECORD: ['Запису немає', 'Geen record', 'Для цієї назви немає запису A, AAAA чи CNAME. Додайте готовий запис.', 'Voor deze naam is er geen A-, AAAA- of CNAME-record. Voeg het kant-en-klare record toe.'],
  STAND_DNS_CNAME_ZONDER_ADRES: ['Ціль без адреси', 'Doel zonder adres', 'CNAME вказує на {0}, але та назва не має адреси. Перевірте ціль CNAME.', 'CNAME wijst naar {0}, maar die naam heeft geen adres. Controleer het doel van de CNAME.'],
  STAND_DNS_INTERN_ADRES: ['Внутрішня адреса', 'Intern adres', 'Запис вказує на внутрішню чи приватну адресу ({0}): з інтернету її не видно.', 'Het record wijst naar een intern of privé-adres ({0}): vanaf internet onzichtbaar.'],
  STAND_DNS_DOEL_ONBEKEND: ['Ціль не задано', 'Doel niet ingesteld', 'Адреса є ({0}), але сервер не знає своєї адреси: не задано EIGEN_DOMEINEN_DOEL_IPV4 / EIGEN_DOMEINEN_DOEL_CNAME.', 'Er is een adres ({0}), maar de server kent zijn eigen adres niet: EIGEN_DOMEINEN_DOEL_IPV4 / EIGEN_DOMEINEN_DOEL_CNAME ontbreekt.'],
  STAND_TLS_GELDIG: ['Дійсний', 'Geldig', 'Сертифікат дійсний ще {d} дн.', 'Het certificaat is nog {d} dagen geldig.'],
  STAND_TLS_BIJNA_VERLOPEN: ['Скоро спливе', 'Verloopt bijna', 'Сертифікат спливає через {d} дн. Оновлення має відбутися саме; якщо ні — перевірте запис DNS.', 'Het certificaat verloopt over {d} dagen. Vernieuwen gaat vanzelf; zo niet, controleer het DNS-record.'],
  STAND_TLS_VERLOPEN: ['Сплив', 'Verlopen', 'Сертифікат уже сплив: браузери покажуть попередження.', 'Het certificaat is verlopen: browsers tonen een waarschuwing.'],
  STAND_TLS_ONGELDIG: ['Недійсний', 'Ongeldig', 'Сертифікат не підходить до цієї назви або не довірений ({0}).', 'Het certificaat past niet bij deze naam of is niet vertrouwd ({0}).'],
  STAND_TLS_GEEN_VERBINDING: ['Немає з’єднання', 'Geen verbinding', 'На {0}:443 ніхто не відповів, тож сертифікат не прочитано.', 'Op {0}:443 antwoordde niemand, dus het certificaat is niet gelezen.'],
  STAND_BEREIK_OK: ['Відкривається', 'Opent', 'Сайт відповідає (код {0}).', 'De site antwoordt (code {0}).'],
  STAND_BEREIK_DOORGESTUURD: ['Переспрямовує', 'Stuurt door', 'Сайт переспрямовує на {1} (код {0}).', 'De site stuurt door naar {1} (code {0}).'],
  STAND_BEREIK_HTTP_FOUT: ['Сторінка з помилкою', 'Pagina met fout', 'Сервер відповів кодом {0}: сторінка не відкривається.', 'De server antwoordde met code {0}: de pagina opent niet.'],
  STAND_BEREIK_GEEN_ANTWOORD: ['Не відповідає', 'Antwoordt niet', 'На {0} за 5 с ніхто не відповів через https.', 'Op {0} antwoordde binnen 5 s niemand via https.'],
  STAND_MAIL_MX: ['Приймається', 'Wordt ontvangen', 'Пошту приймає: {0}.', 'Post wordt ontvangen door: {0}.'],
  STAND_MAIL_GEEN_MX: ['Не налаштована', 'Niet ingesteld', 'Запису MX немає: пошта на цю назву не надходить. Якщо пошта не потрібна — усе гаразд.', 'Geen MX-record: post voor deze naam komt niet aan. Geen post nodig? Dan is alles in orde.'],
  FAVICON_TYPE_ONGELDIG: ['Не зображення', 'Geen afbeelding', 'Сайт віддав не зображення.', 'De site gaf geen afbeelding.'],
  FAVICON_TE_GROOT: ['Завеликий', 'Te groot', 'Значок порожній або більший за 64 КБ.', 'Het pictogram is leeg of groter dan 64 kB.'],
  FAVICON_DOORVERWIJZING_ONGELDIG: ['Хибне переспрямування', 'Ongeldige doorverwijzing', 'Значок переспрямовано не на https:443 або на голу адресу IP.', 'Het pictogram verwijst door naar iets anders dan https:443 of naar een kaal IP-adres.'],
  FAVICON_TE_VEEL_DOORVERWIJZINGEN: ['Багато переспрямувань', 'Te veel doorverwijzingen', 'Більше двох переспрямувань до значка.', 'Meer dan twee doorverwijzingen naar het pictogram.'],
});

/**
 * Рекомендація для кожної проблеми: що зробити й яка кнопка допоможе. «gereed» — відкрити готові записи домену,
 * «opnieuw» — перевірити ще раз, «geen» — лише порада. · Aanbeveling per probleem en welke knop helpt.
 */
export type HerstelActie = 'gereed' | 'opnieuw' | 'geen';
export const HERSTEL: Readonly<Record<string, readonly [string, string, HerstelActie]>> = Object.freeze({
  STAND_DNS_WIJST_ELDERS: ['Візьміть готовий запис із вкладки «Записи» і внесіть його в DNS.', 'Neem het kant-en-klare record uit «Records» en zet het in DNS.', 'gereed'],
  STAND_DNS_GEEN_RECORD: ['Візьміть готовий запис із вкладки «Записи» і внесіть його в DNS.', 'Neem het kant-en-klare record uit «Records» en zet het in DNS.', 'gereed'],
  STAND_DNS_CNAME_ZONDER_ADRES: ['Замініть ціль CNAME готовим записом.', 'Vervang het CNAME-doel door het kant-en-klare record.', 'gereed'],
  STAND_DNS_INTERN_ADRES: ['Замініть внутрішню адресу готовим записом.', 'Vervang het interne adres door het kant-en-klare record.', 'gereed'],
  STAND_DNS_DOEL_ONBEKEND: ['Попросіть адміністратора задати адресу сервера — тоді перевірка знатиме, куди має вказувати запис.', 'Vraag de beheerder het serveradres in te stellen — dan weet de controle waarheen het record moet wijzen.', 'geen'],
  STAND_TLS_VERLOPEN: ['Сертифікат оновиться сам, щойно DNS вказуватиме сюди. Перевірте DNS, потім — ще раз.', 'Het certificaat vernieuwt vanzelf zodra DNS hierheen wijst. Controleer DNS en daarna opnieuw.', 'opnieuw'],
  STAND_TLS_ONGELDIG: ['Сертифікат оновиться сам, щойно DNS вказуватиме сюди. Перевірте DNS, потім — ще раз.', 'Het certificaat vernieuwt vanzelf zodra DNS hierheen wijst. Controleer DNS en daarna opnieuw.', 'opnieuw'],
  STAND_TLS_GEEN_VERBINDING: ['Спершу виправте DNS: сертифікат з’явиться, коли адреса вказуватиме на наш сервер.', 'Herstel eerst DNS: het certificaat komt zodra het adres naar onze server wijst.', 'opnieuw'],
  STAND_BEREIK_HTTP_FOUT: ['Перевірте, чи служба для цієї адреси ввімкнена, і спробуйте ще раз.', 'Controleer of de dienst voor dit adres aanstaat en probeer opnieuw.', 'opnieuw'],
  STAND_BEREIK_GEEN_ANTWOORD: ['Спершу виправте DNS і сертифікат вище, потім перевірте ще раз.', 'Herstel eerst DNS en het certificaat hierboven en controleer daarna opnieuw.', 'opnieuw'],
});

/** Текст кнопки стану й причина. · Tekst van de standknop en oorzaak. */
export function standTekst(s: StandUi | null, t: T): { kort: string; reden: string } {
  if (!s) return { kort: t('ще не перевірено', 'nog niet gecontroleerd'), reden: t('Натисніть, щоб перевірити зараз.', 'Tik om nu te controleren.') };
  const v = STAND_TEKSTEN[s.code];
  const vul = (x: string) => x.replace(/\{(\d)\}/g, (_, i: string) => s.waarden[Number(i)] ?? '—').replace('{d}', String(s.dagen ?? '—'));
  if (!v) return { kort: s.code, reden: t(`Сервер повернув код ${s.code}, для якого ще немає опису.`, `De server gaf code ${s.code}, waarvoor nog geen omschrijving is.`) };
  return { kort: vul(t(v[0], v[1])), reden: vul(t(v[2], v[3])) };
}

/** Назва для показу: кожна мітка xn-- у Unicode; Punycode — окремо дрібно. · Weergavenaam in Unicode. */
export function toonNaam(ascii: string): string {
  return ascii.split('.').map((l) => (l.startsWith('xn--') ? vanPunycodeStrikt(l.slice(4)) ?? l : l)).join('.');
}
export const isPunycode = (ascii: string) => ascii.split('.').some((l) => l.startsWith('xn--'));

/** Літера для значка-замінника. · Letter voor het vervangende pictogram. */
export function beginLetter(naam: string): string {
  const eerste = [...naam.replace(/^www\./, '')].find((c) => /\p{L}|\p{N}/u.test(c));
  return (eerste ?? '?').toLocaleUpperCase('uk');
}

export type GereedRecord = { sleutel: string; naam: string; type: 'A' | 'AAAA' | 'CNAME'; waarde: string; uitleg: readonly [string, string] };
/**
 * Готові записи зі змінних сервера: вершина (A/AAAA або CNAME-ціль), www і кожен піддомен. Порожня змінна → запис не
 * готується, а `ontbreekt` називає саму змінну середовища.
 * Kant-en-klare records uit servervariabelen; ontbrekende variabele → geen record, `ontbreekt` noemt de omgevingsvariabele.
 */
export function gereedRecords(domeinAscii: string, v: VariabelenUi, subs: Array<Pick<SubdomeinUi, 'ascii'>>): { records: GereedRecord[]; ontbreekt: string[] } {
  const records: GereedRecord[] = []; const ontbreekt: string[] = [];
  const cname = v.cnameDoel || `${domeinAscii}.`;
  if (v.ipv4) records.push({ sleutel: '@A', naam: '@', type: 'A', waarde: v.ipv4, uitleg: ['Сам домен → адреса сервера', 'Domein zelf → serveradres'] });
  else ontbreekt.push('EIGEN_DOMEINEN_DOEL_IPV4');
  if (v.ipv6) records.push({ sleutel: '@AAAA', naam: '@', type: 'AAAA', waarde: v.ipv6, uitleg: ['Сам домен → адреса IPv6', 'Domein zelf → IPv6-adres'] });
  else ontbreekt.push('EIGEN_DOMEINEN_DOEL_IPV6');
  if (!v.cnameDoel) ontbreekt.push('EIGEN_DOMEINEN_DOEL_CNAME');
  if (v.ipv4 || v.ipv6 || v.cnameDoel) records.push({ sleutel: 'wwwCNAME', naam: 'www', type: 'CNAME', waarde: cname, uitleg: ['www → туди ж', 'www → zelfde plek'] });
  for (const s of subs) {
    const naam = s.ascii.endsWith(`.${domeinAscii}`) ? s.ascii.slice(0, -(domeinAscii.length + 1)) : s.ascii;
    if (naam === 'www' || !naam) continue;
    if (v.ipv4 || v.ipv6 || v.cnameDoel) records.push({ sleutel: `${naam}CNAME`, naam, type: 'CNAME', waarde: cname, uitleg: ['Піддомен → наш сервер', 'Subdomein → onze server'] });
  }
  return { records, ontbreekt };
}
export const recordRegel = (r: Pick<GereedRecord, 'naam' | 'type' | 'waarde'>) => `${r.naam} ${r.type} ${r.waarde}`;

// ---------------------------------------------------------------------------------------------- редизайн: зведення
/** Значення живого стану в пам’яті сторінки. · Waarde van een live stand. */
export type StandWaarde = StandUi | 'bezig' | { fout: string };
export const standSleutel = (domeinId: string, sub: string, soort: StandSoortUi) => `${domeinId}|${sub}|${soort}`;
/** Які перевірки для хоста: вершина — усі чотири; піддомен пошти — DNS, сертифікат, пошта; інші — DNS, сертифікат, доступність. */
export const hostSoorten = (dienst?: string): StandSoortUi[] => (dienst === undefined ? ['dns', 'tls', 'bereik', 'mail'] : dienst === 'mail' ? ['dns', 'tls', 'mail'] : ['dns', 'tls', 'bereik']);
type DomeinKort = { id: string; status: string; domeinAscii: string; domeinUnicode: string; ruimte: string; aanbieder: string | null; etiket: string | null; subdomeinen?: Array<{ ascii: string; unicode: string; dienst: string }> };
/** Усі хости домену з перевірками. · Alle hosts van een domein met hun controles. */
export function domeinHosts(d: DomeinKort): Array<{ sub: string; soorten: StandSoortUi[] }> {
  return [{ sub: '', soorten: hostSoorten() }, ...(d.subdomeinen ?? []).map((x) => ({ sub: x.ascii, soorten: hostSoorten(x.dienst) }))];
}
const toonVan = (w: StandWaarde | undefined): 'goed' | 'wacht' | 'fout' | 'stil' | 'bezig' | 'leeg' => (w === undefined ? 'leeg' : w === 'bezig' ? 'bezig' : 'fout' in w ? 'fout' : w.toon);
/** Перший важливий стан хоста: спершу DNS, бо від нього залежать інші. · Eerste probleem van een host. */
export function eersteProbleem(waarden: Partial<Record<StandSoortUi, StandWaarde>>, soorten: StandSoortUi[]): StandSoortUi | null {
  return soorten.find((s) => toonVan(waarden[s]) === 'fout') ?? null;
}
export type Oordeel = { toon: 'goed' | 'wacht' | 'fout' | 'bezig' | 'leeg' | 'inactief'; problemen: number; gecontroleerd: number; totaal: number; goed: number };
/** Загальний стан домену разом із піддоменами. · Totaaloordeel van een domein met subdomeinen. */
export function domeinOordeel(d: DomeinKort, standen: Readonly<Record<string, StandWaarde>>): Oordeel {
  if (d.status !== 'actief') return { toon: 'inactief', problemen: 0, gecontroleerd: 0, totaal: 0, goed: 0 };
  let problemen = 0, gecontroleerd = 0, totaal = 0, goed = 0, bezig = 0, wacht = 0;
  for (const h of domeinHosts(d)) for (const s of h.soorten) {
    totaal++;
    const tn = toonVan(standen[standSleutel(d.id, h.sub, s)]);
    if (tn === 'bezig') bezig++;
    if (tn === 'leeg' || tn === 'bezig') continue;
    gecontroleerd++;
    if (tn === 'fout') problemen++; else if (tn === 'wacht') wacht++; else goed++;
  }
  const toon = problemen ? 'fout' : bezig ? 'bezig' : !gecontroleerd ? 'leeg' : wacht ? 'wacht' : 'goed';
  return { toon, problemen, gecontroleerd, totaal, goed: goed + wacht };
}
/** Зведення для всієї сторінки. · Overzicht voor de hele pagina. */
export function overzichtTellen(domeinen: DomeinKort[], standen: Readonly<Record<string, StandWaarde>>) {
  let subdomeinen = 0, aandacht = 0, inactief = 0, goedDomeinen = 0, gecontroleerd = 0, goed = 0, koppelingen = 0;
  for (const d of domeinen) {
    subdomeinen += d.subdomeinen?.length ?? 0;
    if (d.aanbieder) koppelingen++;
    const o = domeinOordeel(d, standen);
    if (o.toon === 'inactief') inactief++; else if (o.problemen) aandacht++; else if (o.toon === 'goed' || o.toon === 'wacht') goedDomeinen++;
    gecontroleerd += o.gecontroleerd; goed += o.goed;
  }
  return { domeinen: domeinen.length, subdomeinen, aandacht, inactief, goedDomeinen, gecontroleerd, goed, koppelingen,
    deel: gecontroleerd ? Math.round((goed / gecontroleerd) * 100) : null };
}
export type Filter = { zoek: string; stand: 'alle' | 'goed' | 'aandacht' | 'inactief'; ruimte: 'alle' | 'prive' | 'technisch'; beheer: 'alle' | 'koppeling' | 'handmatig' };
export const GEEN_FILTER: Filter = { zoek: '', stand: 'alle', ruimte: 'alle', beheer: 'alle' };
/** Чи показувати домен: пошук за Unicode, Punycode, піддоменами й з’єднувачем; фільтри стану, простору й керування. */
export function domeinPast(d: DomeinKort, f: Filter, standen: Readonly<Record<string, StandWaarde>>): boolean {
  const q = f.zoek.trim().toLocaleLowerCase('uk');
  if (q) {
    const namen = [d.domeinUnicode, d.domeinAscii, d.etiket ?? '', d.aanbieder ?? '', ...(d.subdomeinen ?? []).flatMap((x) => [`${x.unicode}.${d.domeinUnicode}`, `${x.ascii}.${d.domeinAscii}`])];
    if (!namen.some((n) => n.toLocaleLowerCase('uk').includes(q))) return false;
  }
  if (f.ruimte !== 'alle' && d.ruimte !== f.ruimte) return false;
  if (f.beheer === 'koppeling' && !d.aanbieder) return false;
  if (f.beheer === 'handmatig' && d.aanbieder) return false;
  if (f.stand === 'alle') return true;
  const o = domeinOordeel(d, standen);
  if (f.stand === 'inactief') return o.toon === 'inactief';
  if (f.stand === 'aandacht') return o.problemen > 0;
  return o.toon !== 'inactief' && o.problemen === 0;
}

/** Множина в українській і нідерландській. · Meervoud in het Oekraïens en Nederlands. */
export function meervoud(n: number, uk: readonly [string, string, string], nl: readonly [string, string], t: T): string {
  const m10 = n % 10, m100 = n % 100;
  const u = m10 === 1 && m100 !== 11 ? uk[0] : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? uk[1] : uk[2];
  return t(u, n === 1 ? nl[0] : nl[1]);
}

// ---------------------------------------------------------------------------------------------- редизайн: записи зони
/**
 * Поточні записи з експорту BIND, який робить сервер (backend/dns-aanbieders/bind.ts zoneBestandMaken): «ім’я TTL IN тип
 * значення», $ORIGIN і $TTL. Сервер для цього не змінюється. · Huidige records uit de BIND-export van de server.
 */
export function zoneTekstLezen(tekst: string, zone: string): Array<{ naam: string; type: string; waarde: string; ttl: number; prioriteit?: number }> {
  let origin = zone.replace(/\.$/, '').toLowerCase();
  let standaard = 3600;
  const uit: Array<{ naam: string; type: string; waarde: string; ttl: number; prioriteit?: number }> = [];
  for (const ruw of String(tekst).split(/\r?\n/)) {
    const regel = ruw.replace(/^\s+|\s+$/g, '');
    if (!regel || regel.startsWith(';')) continue;
    const tokens = regel.match(/"(?:[^"\\]|\\.)*"|\S+/g) || [];
    const kop = tokens[0]!.toUpperCase();
    if (kop === '$ORIGIN') { origin = (tokens[1] || origin).replace(/\.$/, '').toLowerCase(); continue; }
    if (kop === '$TTL') { standaard = Number(tokens[1]) || standaard; continue; }
    const naamRuw = tokens.shift()!;
    let ttl = standaard;
    if (/^\d+$/.test(tokens[0] ?? '')) ttl = Number(tokens.shift());
    if ((tokens[0] ?? '').toUpperCase() === 'IN') tokens.shift();
    const type = (tokens.shift() ?? '').toUpperCase();
    if (!type || !tokens.length) continue;
    const naam = naamRuw === '@' ? origin : naamRuw.endsWith('.') ? naamRuw.slice(0, -1).toLowerCase() : `${naamRuw.toLowerCase()}.${origin}`;
    let prioriteit: number | undefined;
    if ((type === 'MX' || type === 'SRV') && /^\d+$/.test(tokens[0] ?? '')) prioriteit = Number(tokens.shift());
    const waarde = type === 'TXT'
      ? tokens.map((x) => (x.startsWith('"') ? x.slice(1, -1).replace(/\\(.)/g, '$1') : x)).join('')
      : tokens.join(' ');
    uit.push({ naam, type, waarde, ttl, ...(prioriteit !== undefined ? { prioriteit } : {}) });
  }
  return uit;
}
