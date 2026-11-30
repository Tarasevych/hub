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
  huis: ['Дім', 'Huis'], api: ['Програмний доступ (API)', 'Programmatoegang (API)'], admin: ['Керування', 'Beheer'],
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
  STAND_DNS_WIJST_HIER: ['вказує сюди', 'wijst hierheen', 'Запис вказує на наш сервер ({0}). Нічого робити не треба.', 'Het record wijst naar onze server ({0}). Niets te doen.'],
  STAND_DNS_WIJST_ELDERS: ['вказує деінде', 'wijst elders', 'Запис вказує на {0}, а не на наш сервер. Замініть значення готовим записом нижче.', 'Het record wijst naar {0}, niet naar onze server. Vervang de waarde door het kant-en-klare record hieronder.'],
  STAND_DNS_GEEN_RECORD: ['запису немає', 'geen record', 'Для цієї назви немає запису A, AAAA чи CNAME. Додайте готовий запис нижче.', 'Voor deze naam is er geen A-, AAAA- of CNAME-record. Voeg het kant-en-klare record hieronder toe.'],
  STAND_DNS_CNAME_ZONDER_ADRES: ['CNAME без адреси', 'CNAME zonder adres', 'CNAME вказує на {0}, але та назва не має адреси. Перевірте ціль CNAME.', 'CNAME wijst naar {0}, maar die naam heeft geen adres. Controleer het doel van de CNAME.'],
  STAND_DNS_INTERN_ADRES: ['внутрішня адреса', 'intern adres', 'Запис вказує на внутрішню чи приватну адресу ({0}): з інтернету її не видно.', 'Het record wijst naar een intern of privé-adres ({0}): vanaf internet onzichtbaar.'],
  STAND_DNS_DOEL_ONBEKEND: ['ціль не задано', 'doel niet ingesteld', 'Адреса є ({0}), але сервер не знає своєї адреси: не задано EIGEN_DOMEINEN_DOEL_IPV4 / EIGEN_DOMEINEN_DOEL_CNAME.', 'Er is een adres ({0}), maar de server kent zijn eigen adres niet: EIGEN_DOMEINEN_DOEL_IPV4 / EIGEN_DOMEINEN_DOEL_CNAME ontbreekt.'],
  STAND_TLS_GELDIG: ['дійсний', 'geldig', 'Сертифікат дійсний ще {d} дн.', 'Het certificaat is nog {d} dagen geldig.'],
  STAND_TLS_BIJNA_VERLOPEN: ['скоро сплине', 'verloopt bijna', 'Сертифікат спливає через {d} дн. Оновлення має відбутися саме; якщо ні — перевірте запис DNS.', 'Het certificaat verloopt over {d} dagen. Vernieuwen gaat vanzelf; zo niet, controleer het DNS-record.'],
  STAND_TLS_VERLOPEN: ['сплив', 'verlopen', 'Сертифікат уже сплив: браузери покажуть попередження.', 'Het certificaat is verlopen: browsers tonen een waarschuwing.'],
  STAND_TLS_ONGELDIG: ['недійсний', 'ongeldig', 'Сертифікат не підходить до цієї назви або не довірений ({0}).', 'Het certificaat past niet bij deze naam of is niet vertrouwd ({0}).'],
  STAND_TLS_GEEN_VERBINDING: ['немає з’єднання', 'geen verbinding', 'На {0}:443 ніхто не відповів, тож сертифікат не прочитано.', 'Op {0}:443 antwoordde niemand, dus het certificaat is niet gelezen.'],
  STAND_BEREIK_OK: ['відкривається', 'opent', 'Сайт відповідає (код {0}).', 'De site antwoordt (code {0}).'],
  STAND_BEREIK_DOORGESTUURD: ['переспрямовує', 'stuurt door', 'Сайт переспрямовує на {1} (код {0}).', 'De site stuurt door naar {1} (code {0}).'],
  STAND_BEREIK_HTTP_FOUT: ['помилка {0}', 'fout {0}', 'Сервер відповів кодом {0}: сторінка не відкривається.', 'De server antwoordde met code {0}: de pagina opent niet.'],
  STAND_BEREIK_GEEN_ANTWOORD: ['не відповідає', 'antwoordt niet', 'На {0} за 5 с ніхто не відповів через https.', 'Op {0} antwoordde binnen 5 s niemand via https.'],
  STAND_MAIL_MX: ['є MX', 'MX aanwezig', 'Пошту приймає: {0}.', 'Post wordt ontvangen door: {0}.'],
  STAND_MAIL_GEEN_MX: ['пошти немає', 'geen post', 'Запису MX немає: пошта на цю назву не надходить. Якщо пошта не потрібна — усе гаразд.', 'Geen MX-record: post voor deze naam komt niet aan. Geen post nodig? Dan is alles in orde.'],
  FAVICON_TYPE_ONGELDIG: ['не зображення', 'geen afbeelding', 'Сайт віддав не зображення.', 'De site gaf geen afbeelding.'],
  FAVICON_TE_GROOT: ['завеликий', 'te groot', 'Значок порожній або більший за 64 КБ.', 'Het pictogram is leeg of groter dan 64 kB.'],
  FAVICON_DOORVERWIJZING_ONGELDIG: ['хибне переспрямування', 'ongeldige doorverwijzing', 'Значок переспрямовано не на https:443 або на голу адресу IP.', 'Het pictogram verwijst door naar iets anders dan https:443 of naar een kaal IP-adres.'],
  FAVICON_TE_VEEL_DOORVERWIJZINGEN: ['забагато переспрямувань', 'te veel doorverwijzingen', 'Більше двох переспрямувань до значка.', 'Meer dan twee doorverwijzingen naar het pictogram.'],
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
