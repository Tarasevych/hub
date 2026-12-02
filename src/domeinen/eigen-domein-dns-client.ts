// DOMEIN-001, Віха 4, частина 4.9 — клієнт інтерфейсу DNS і з'єднувача: шляхи, запити, різниця «було → стане»,
// розбір бажаних записів із тексту і повідомлення, які називають конкретну причину (uk і nl). Без DOM.
// DOMEIN-001, mijlpaal 4, deel 4.9 — client voor DNS en koppeling: paden, verzoeken, verschil «was → wordt»,
// gewenste records uit tekst en meldingen met de concrete oorzaak (uk en nl). Zonder DOM.
import { api } from '../platform/client';
import { DNS_AANBIEDER_INFO } from '../../shared/dns-aanbieders-merk';

export const DNS_API = {
  lijst: '/api/owner/domeinen/lijst',
  plan: '/api/owner/domeinen/dns/plan',
  toepassen: '/api/owner/domeinen/dns/toepassen',
  momentopnamen: '/api/owner/domeinen/dns/momentopnamen',
  herstel: '/api/owner/domeinen/dns/herstel',
  bind: '/api/owner/domeinen/dns/bind',
  beschikbaarheid: '/api/owner/domeinen/beschikbaarheid',
  koppelingMaken: '/api/owner/domeinen/dns/koppeling',
  koppelingIntrekken: '/api/owner/domeinen/dns/koppeling/intrekken',
  koppelingStand: '/api/owner/domeinen/dns/koppeling/stand',
} as const;

export const DNS_TYPES_UI = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'CAA', 'NS'] as const;
export const TTL_STANDAARD = 3600;

export type DnsRecordUi = { naam: string; type: string; waarde: string; ttl: number; prioriteit?: number };
export type KaartUi = { actie: 'toevoegen' | 'verwijderen'; naam: string; naamRelatief: string; type: string; waarde: string; ttl: number; prioriteit?: number };
export type PlanUi = { samenvatting: string; toevoegen: DnsRecordUi[]; verwijderen: DnsRecordUi[]; ongewijzigd: number; handmatig: boolean; kaarten?: KaartUi[] };
export type UitvoerUi = { plan: PlanUi; momentopnameId?: string | null; toegepast: boolean; gecontroleerd: boolean; ontbrekend: DnsRecordUi[] };
export type MomentopnameUi = { id: string; bron: string; samenvatting: string; aangemaaktOp: string; aantal: number };
export type DomeinUi = { id: string; domeinAscii: string; domeinUnicode: string; status: string; ruimte: 'prive' | 'technisch'; aanbieder: string | null; etiket: string | null;
  /** Частина 4.10: стан TLS і піддомени. · Deel 4.10: TLS-stand en subdomeinen. */
  tls?: { status: string; verlooptOp: string | null; fout: string }; subdomeinen?: Array<{ ascii: string; unicode: string; dienst: string; actief: boolean }> };
export type RdapUi = { domein: string; stand: 'bezet' | 'vrij' | 'gereserveerd' | 'onbekend' | 'niet_ondersteund'; bron: 'dns' | 'rdap' | 'geen'; reden?: string; rdapServer?: string };
export type KoppelingStandUi = { id: string; aanbieder: string; etiket: string; openbareConfig: Record<string, unknown>; laatstGoedOp: string | null; laatsteFout: string; aangemaaktOp: string } | null;
export type KoppelingMakenUi = { koppeling: { id: string; aanbieder: string; etiket: string }; controle?: { goed: true; records: number } | { goed: false; code: string } };
export type BindInUi = { records: DnsRecordUi[]; overgeslagen: number; momentopnameId: string; plan: PlanUi };

export type Context = { service: string; tabContext: string; sourceOrigin: string };
export type Post = (url: string, data?: unknown) => Promise<{ data: unknown }>;
const standaardPost: Post = (url, data) => api.post(url, data);

/** Запити до сервера; post можна підмінити в тестах і на макетних знімках. · Verzoeken; post is vervangbaar. */
export function maakDnsClient(ctx: Context, post: Post = standaardPost) {
  const p = async <T>(url: string, data: Record<string, unknown> = {}): Promise<T> => (await post(url, { ...ctx, ...data })).data as T;
  return {
    lijst: async () => (await p<{ domeinen: DomeinUi[] }>(DNS_API.lijst)).domeinen,
    /** Домени разом зі змінними сервера (частина 4.10). · Domeinen samen met servervariabelen. */
    overzicht: async () => p<{ domeinen: DomeinUi[]; variabelen?: { ipv4: string; ipv6: string; cnameDoel: string; appNaam: [string, string] } }>(DNS_API.lijst),
    plan: async (domeinId: string, gewenst: DnsRecordUi[]) => (await p<{ plan: PlanUi }>(DNS_API.plan, { domeinId, gewenst })).plan,
    toepassen: (domeinId: string, gewenst: DnsRecordUi[], verwacht: string) => p<UitvoerUi>(DNS_API.toepassen, { domeinId, gewenst, verwacht }),
    momentopnamen: async (domeinId: string) => (await p<{ momentopnamen: MomentopnameUi[] }>(DNS_API.momentopnamen, { domeinId })).momentopnamen,
    /** Перегляд відновлення: сервер без «verwacht» повертає 409 з планом. · Voorbeeld: 409 met plan. */
    herstelVoorbeeld: async (domeinId: string, momentopnameId: string): Promise<PlanUi> => {
      try { return (await p<UitvoerUi>(DNS_API.herstel, { domeinId, momentopnameId, verwacht: '' })).plan; }
      catch (e) { const plan = planUitFout(e); if (plan) return plan; throw e; }
    },
    herstel: (domeinId: string, momentopnameId: string, verwacht: string) => p<UitvoerUi>(DNS_API.herstel, { domeinId, momentopnameId, verwacht }),
    bindUit: (domeinId: string) => p<{ bestandsnaam: string; tekst: string }>(DNS_API.bind, { domeinId, actie: 'uitvoer' }),
    bindIn: (domeinId: string, tekst: string) => p<BindInUi>(DNS_API.bind, { domeinId, actie: 'invoer', tekst }),
    beschikbaarheid: async (domein: string) => (await p<{ uitslag: RdapUi }>(DNS_API.beschikbaarheid, { domein })).uitslag,
    koppelingStand: async (domeinId: string) => (await p<{ koppeling: KoppelingStandUi }>(DNS_API.koppelingStand, { domeinId })).koppeling,
    koppelingMaken: (domeinId: string, v: { aanbieder: string; etiket: string; geheim: Record<string, string>; openbareConfig: Record<string, string>; controleer: boolean }) =>
      p<KoppelingMakenUi>(DNS_API.koppelingMaken, { domeinId, ...v }),
    koppelingIntrekken: async (domeinId: string) => (await p<{ ingetrokken: boolean }>(DNS_API.koppelingIntrekken, { domeinId })).ingetrokken,
  };
}
export type DnsClient = ReturnType<typeof maakDnsClient>;

type FoutVorm = { message?: string; status?: number; retryAfter?: number; response?: { data?: unknown } };
/** Код помилки сервера або мережі. · Foutcode van server of netwerk. */
export function foutCode(e: unknown): string {
  const f = (e || {}) as FoutVorm;
  const data = f.response?.data as { error?: unknown } | undefined;
  const code = String(data?.error || f.message || '');
  return /^[A-Z0-9_]{2,64}$/.test(code) ? code : 'NETWERK';
}
/** План із відповіді 409 DNS_PLAN_VEROUDERD. · Plan uit een 409-antwoord. */
export function planUitFout(e: unknown): PlanUi | null {
  const f = (e || {}) as FoutVorm;
  const d = f.response?.data as { error?: string; plan?: PlanUi } | undefined;
  return d?.error === 'DNS_PLAN_VEROUDERD' && d.plan && Array.isArray(d.plan.toevoegen) ? d.plan : null;
}

type T = (uk: string, nl: string) => string;
/** Кожне повідомлення називає конкретну причину. · Elke melding noemt de concrete oorzaak. */
export const FOUT_TEKSTEN: Readonly<Record<string, readonly [string, string]>> = Object.freeze({
  NOT_FOUND: ['Функцію власних доменів вимкнено прапорцем «eigen-domeinen-v1».', 'Eigen domeinen staan uit via de vlag «eigen-domeinen-v1».'],
  RATE_LIMITED: ['Забагато запитів за короткий час. Зачекайте й спробуйте ще раз.', 'Te veel verzoeken in korte tijd. Wacht even en probeer opnieuw.'],
  NETWERK: ['Немає зв’язку із сервером: запит не дійшов.', 'Geen verbinding met de server: het verzoek kwam niet aan.'],
  STEP_UP_REQUIRED: ['Потрібне повторне підтвердження входу ключем доступу.', 'Opnieuw bevestigen met een passkey is nodig.'],
  DOMEIN_ID_ONGELDIG: ['Ідентифікатор домену має неправильний вигляд.', 'De domein-id heeft een ongeldige vorm.'],
  DOMEIN_ONBEKEND: ['Цього домену немає серед ваших доменів.', 'Dit domein staat niet bij uw domeinen.'],
  DOMEIN_OPGESCHORT: ['Домен призупинено, тому зміни DNS заблоковано.', 'Het domein is opgeschort, dus DNS-wijzigingen zijn geblokkeerd.'],
  DNS_PLAN_VEROUDERD: ['Зона змінилася після перегляду. Ось новий план — перевірте його ще раз.', 'De zone is na het voorbeeld gewijzigd. Hier is het nieuwe plan — controleer het opnieuw.'],
  DNS_GEWENST_ONGELDIG: ['Список записів порожній або довший за 200 рядків.', 'De lijst is leeg of langer dan 200 regels.'],
  DNS_NAAM_ONGELDIG: ['Ім’я запису має недопустимі знаки або задовге.', 'De recordnaam bevat ongeldige tekens of is te lang.'],
  DNS_NAAM_BUITEN_ZONE: ['Ім’я запису не належить до цього домену.', 'De recordnaam hoort niet bij dit domein.'],
  DNS_TYPE_ONGELDIG: ['Невідомий тип запису; дозволено A, AAAA, CNAME, MX, TXT, SRV, CAA, NS.', 'Onbekend recordtype; toegestaan: A, AAAA, CNAME, MX, TXT, SRV, CAA, NS.'],
  DNS_WAARDE_ONGELDIG: ['Значення запису не відповідає його типу (наприклад, A без адреси IPv4).', 'De waarde past niet bij het type (bijvoorbeeld A zonder IPv4-adres).'],
  DNS_ZONE_ONGELDIG: ['Назва зони має неправильний вигляд.', 'De zonenaam heeft een ongeldige vorm.'],
  DNS_ZONE_TE_GROOT: ['Зона має понад 500 записів — це більше за межу.', 'De zone heeft meer dan 500 records — boven de grens.'],
  DNS_ZONE_NIET_GEVONDEN: ['Постачальник не знає цієї зони: домен не додано до облікового запису постачальника.', 'De aanbieder kent deze zone niet: het domein staat niet in uw account daar.'],
  DNS_ZONE_ID_ONGELDIG: ['Ідентифікатор зони має неправильний вигляд.', 'De zone-id heeft een ongeldige vorm.'],
  DNS_TYPE_NIET_ONDERSTEUND: ['Цей постачальник не дозволяє записувати такий тип запису через API.', 'Deze aanbieder staat dit recordtype niet toe via de API.'],
  DNS_RECORD_ID_ONTBREEKT: ['Постачальник не повернув ідентифікатор запису, тому видалити його не можна.', 'De aanbieder gaf geen record-id terug, dus verwijderen kan niet.'],
  DNS_AANBIEDER_ONBEKEND: ['Цього постачальника немає в списку підтриманих.', 'Deze aanbieder staat niet in de lijst van ondersteunde.'],
  DNS_AANBIEDER_NIET_BESCHIKBAAR: ['З’єднувач не вдалося відкрити: ключ сховища закритий або запис пошкоджено.', 'De koppeling kon niet worden geopend: de kluis is dicht of het record is beschadigd.'],
  DNS_AANBIEDER_SLEUTEL_GEWEIGERD: ['Постачальник відхилив ключ: він хибний, відкликаний або без права на DNS.', 'De aanbieder weigerde de sleutel: fout, ingetrokken of zonder DNS-recht.'],
  DNS_AANBIEDER_TE_VEEL: ['Постачальник обмежив кількість запитів. Спробуйте пізніше.', 'De aanbieder beperkt het aantal verzoeken. Probeer later.'],
  DNS_AANBIEDER_FOUT: ['Постачальник повернув помилку на своєму боці.', 'De aanbieder gaf een fout aan zijn kant.'],
  DNS_AANBIEDER_ONBEREIKBAAR: ['Постачальник не відповів вчасно.', 'De aanbieder antwoordde niet op tijd.'],
  DNS_AANBIEDER_ANTWOORD_ONGELDIG: ['Відповідь постачальника має несподіваний вигляд, тож її не прийнято.', 'Het antwoord van de aanbieder had een onverwachte vorm en is geweigerd.'],
  DNS_SLEUTEL_ONGELDIG: ['Ключ має неправильний вигляд для цього постачальника.', 'De sleutel heeft een ongeldige vorm voor deze aanbieder.'],
  DNS_GEHEIM_ONGELDIG: ['Бракує обов’язкового поля ключа, або є зайве чи задовге поле.', 'Een verplicht sleutelveld ontbreekt, of er is een extra of te lang veld.'],
  DNS_CONFIG_ONGELDIG: ['Відкрите налаштування з’єднувача хибне або зайве.', 'Een openbare instelling van de koppeling is fout of overbodig.'],
  DNS_CLIENT_IP_ONGELDIG: ['Адреса IP для Namecheap має неправильний вигляд (потрібна IPv4 зі списку дозволених).', 'Het IP-adres voor Namecheap is ongeldig (IPv4 van de toegestane lijst nodig).'],
  DNS_EINDPUNT_ONGELDIG: ['Невідома область OVH; дозволено eu, ca або us.', 'Onbekende OVH-regio; toegestaan: eu, ca of us.'],
  DNS_NICUA_NS_NIET_ACTIEF: ['Сервери імен NIC.UA ще не обслуговують цей домен.', 'De naamservers van NIC.UA bedienen dit domein nog niet.'],
  DNS_KOPPELING_INGETROKKEN: ['З’єднувач уже відкликано.', 'De koppeling is al ingetrokken.'],
  DNS_MOMENTOPNAME_MISLUKT: ['Знімок зони перед зміною не збережено, тому зміну не застосовано.', 'De momentopname vóór de wijziging is niet bewaard, dus er is niets toegepast.'],
  DNS_GEEN_NETWERK_BIJ_AANMAKEN: ['Під час створення з’єднувача мережу заборонено; перевірка йде окремим кроком.', 'Bij het aanmaken is netwerk verboden; de controle is een aparte stap.'],
  DNS_STORING: ['Постачальника тимчасово вимкнено через збій.', 'De aanbieder is tijdelijk uitgeschakeld door een storing.'],
  DNS_FOUT: ['Внутрішня помилка сервера DNS; подробиці записано в журнал.', 'Interne fout van de DNS-server; details staan in het logboek.'],
  MOMENTOPNAME_ID_ONGELDIG: ['Ідентифікатор знімка має неправильний вигляд.', 'De id van de momentopname heeft een ongeldige vorm.'],
  MOMENTOPNAME_ONBEKEND: ['Цього знімка немає: він видалений або належить іншому домену.', 'Deze momentopname bestaat niet of hoort bij een ander domein.'],
  BIND_ACTIE_ONGELDIG: ['Невідома дія з файлом BIND.', 'Onbekende actie met het BIND-bestand.'],
  BIND_TEKST_ONGELDIG: ['Файл зони порожній або більший за 256 КБ.', 'Het zonebestand is leeg of groter dan 256 KB.'],
  SLEUTELKLUIS_UIT: ['Сховище ключів вимкнене на сервері.', 'De sleutelkluis staat uit op de server.'],
  SLEUTELKLUIS_GESLOTEN: ['Сховище ключів закрите: відкрийте його ключем доступу.', 'De sleutelkluis is dicht: open hem met een passkey.'],
  SLEUTELKLUIS_NODIG: ['Спершу треба створити сховище ключів.', 'Eerst moet de sleutelkluis worden aangemaakt.'],
  SLEUTELKLUIS_DEK_ONGELDIG: ['Ключ сховища для домену пошкоджений.', 'De kluissleutel voor het domein is beschadigd.'],
  ENVELOP_ONGELDIG: ['Конверт ключа пошкоджений, тому його не відкрито.', 'De sleutelenvelop is beschadigd en niet geopend.'],
  RDAP_ONBEREIKBAAR: ['Служба RDAP реєстру не відповіла.', 'De RDAP-dienst van het register antwoordde niet.'],
  RDAP_BOOTSTRAP_ONBEREIKBAAR: ['Довідник IANA для RDAP недоступний.', 'De IANA-lijst voor RDAP is onbereikbaar.'],
  RDAP_BOOTSTRAP_ONGELDIG: ['Довідник IANA для RDAP має несподіваний вигляд.', 'De IANA-lijst voor RDAP heeft een onverwachte vorm.'],
  RDAP_DOORVERWIJZING_ONGELDIG: ['Реєстр переслав запит на недопустиму адресу.', 'Het register verwees door naar een ongeldig adres.'],
  RDAP_TE_VEEL_DOORVERWIJZINGEN: ['Реєстр пересилав запит забагато разів.', 'Het register verwees te vaak door.'],
  RDAP_TE_VEEL: ['Реєстр обмежив кількість запитів.', 'Het register beperkt het aantal verzoeken.'],
  STAND_SOORT_ONGELDIG: ['Невідомий вид перевірки: можливі DNS, сертифікат, доступність і пошта.', 'Onbekende soort controle: mogelijk zijn DNS, certificaat, bereikbaarheid en post.'],
  SUBDOMEIN_ONGELDIG: ['Назва піддомена неправильна: лише літери, цифри й дефіс, щонайбільше 3 частини через крапку.', 'De naam van het subdomein is ongeldig: alleen letters, cijfers en koppelteken, hoogstens 3 delen met punten.'],
  SUBDOMEIN_DIENST_ONGELDIG: ['Оберіть службу зі списку, куди вестиме піддомен.', 'Kies uit de lijst de dienst waarheen het subdomein leidt.'],
  SUBDOMEIN_BESTAAT: ['Такий піддомен уже є в цього домену.', 'Dit subdomein bestaat al bij dit domein.'],
  SUBDOMEIN_TE_VEEL: ['У домену вже 50 піддоменів — це найбільше.', 'Het domein heeft al 50 subdomeinen — het maximum.'],
  DOMEIN_NIET_ACTIEF: ['Домен ще не підтверджено записом TXT, тому піддомен додати не можна.', 'Het domein is nog niet bevestigd met een TXT-record, dus een subdomein toevoegen kan niet.'],
  RDAP_GESPIEGELD_GERESERVEERD: ['Ця назва зарезервована реєстром.', 'Deze naam is gereserveerd door het register.'],
});

export function foutTekst(e: unknown, t: T): string {
  const code = typeof e === 'string' ? e : foutCode(e);
  const paar = FOUT_TEKSTEN[code];
  const wacht = Number((e as FoutVorm | null)?.retryAfter) || 0;
  if (paar) return t(paar[0], paar[1]) + (code === 'RATE_LIMITED' && wacht > 0 ? t(` Через ${wacht} с.`, ` Over ${wacht} s.`) : '');
  return t(`Сервер повернув код ${code}, для якого ще немає опису.`, `De server gaf code ${code}, waarvoor nog geen omschrijving is.`);
}

/** Значення запису для показу: пріоритет MX і SRV спереду. · Waarde met prioriteit vooraan. */
export const recordWaarde = (r: Pick<DnsRecordUi, 'type' | 'waarde' | 'prioriteit'>) =>
  (r.type === 'MX' || r.type === 'SRV') && r.prioriteit !== undefined ? `${r.prioriteit} ${r.waarde}` : r.waarde;

/** Відносне ім'я: «@» для вершини зони. · Relatieve naam: «@» voor de zonetop. */
export function relatieveNaam(naam: string, zone: string): string {
  const n = naam.replace(/\.$/, '').toLowerCase(); const z = zone.replace(/\.$/, '').toLowerCase();
  if (n === z) return '@';
  return n.endsWith(`.${z}`) ? n.slice(0, -(z.length + 1)) : n;
}

export type VerschilRij = { sleutel: string; naam: string; type: string; was: string[]; wordt: string[]; soort: 'nieuw' | 'weg' | 'gewijzigd'; ttlWas?: number; ttlWordt?: number };
/** Різниця «було → стане», згрупована за іменем і типом. · Verschil gegroepeerd per naam en type. */
export function verschilRijen(plan: Pick<PlanUi, 'toevoegen' | 'verwijderen'>, zone: string): VerschilRij[] {
  const m = new Map<string, VerschilRij>();
  const rij = (r: DnsRecordUi) => {
    const sleutel = `${r.naam.toLowerCase()}|${r.type}`;
    let v = m.get(sleutel);
    if (!v) { v = { sleutel, naam: relatieveNaam(r.naam, zone), type: r.type, was: [], wordt: [], soort: 'gewijzigd' }; m.set(sleutel, v); }
    return v;
  };
  for (const r of plan.verwijderen) { const v = rij(r); v.was.push(recordWaarde(r)); v.ttlWas = r.ttl; }
  for (const r of plan.toevoegen) { const v = rij(r); v.wordt.push(recordWaarde(r)); v.ttlWordt = r.ttl; }
  for (const v of m.values()) v.soort = !v.was.length ? 'nieuw' : !v.wordt.length ? 'weg' : 'gewijzigd';
  const volg = { gewijzigd: 0, nieuw: 1, weg: 2 } as const;
  return [...m.values()].sort((a, b) => volg[a.soort] - volg[b.soort] || a.naam.localeCompare(b.naam) || a.type.localeCompare(b.type));
}

export type LeesFout = { regel: number; tekst: string };
/**
 * Бажані записи з тексту, один на рядок: «ім'я тип [пріоритет] значення [ttl=N]». «@» — вершина зони, «#» — примітка.
 * Gewenste records uit tekst, één per regel: «naam type [prioriteit] waarde [ttl=N]». «@» is de zonetop, «#» een opmerking.
 */
export function gewenstLezen(tekst: string, zone: string, t: T): { records: DnsRecordUi[]; fouten: LeesFout[] } {
  const z = zone.replace(/\.$/, '').toLowerCase();
  const records: DnsRecordUi[] = []; const fouten: LeesFout[] = [];
  tekst.split(/\r?\n/).forEach((ruw, i) => {
    const regel = i + 1; const s = ruw.trim();
    if (!s || s.startsWith('#')) return;
    const delen = s.split(/\s+/);
    let ttl = TTL_STANDAARD;
    const laatste = delen[delen.length - 1];
    const ttlTreffer = /^ttl=(\d{1,6})$/i.exec(laatste);
    if (ttlTreffer) { ttl = Number(ttlTreffer[1]); delen.pop(); }
    if (delen.length < 3) { fouten.push({ regel, tekst: t(`Рядок ${regel}: потрібно щонайменше ім'я, тип і значення.`, `Regel ${regel}: naam, type en waarde zijn nodig.`) }); return; }
    const [naamRuw, typeRuw, ...rest] = delen;
    const type = typeRuw.toUpperCase();
    if (!(DNS_TYPES_UI as readonly string[]).includes(type)) { fouten.push({ regel, tekst: t(`Рядок ${regel}: тип «${typeRuw}» не підтримується.`, `Regel ${regel}: type «${typeRuw}» wordt niet ondersteund.`) }); return; }
    if (ttl < 60 || ttl > 86400) { fouten.push({ regel, tekst: t(`Рядок ${regel}: TTL ${ttl} поза межами 60–86400.`, `Regel ${regel}: TTL ${ttl} valt buiten 60–86400.`) }); return; }
    const naam = naamRuw === '@' ? z : naamRuw.endsWith('.') ? naamRuw.slice(0, -1).toLowerCase() : `${naamRuw.toLowerCase()}.${z}`;
    if (naam !== z && !naam.endsWith(`.${z}`)) { fouten.push({ regel, tekst: t(`Рядок ${regel}: ім'я «${naamRuw}» не належить до ${z}.`, `Regel ${regel}: naam «${naamRuw}» hoort niet bij ${z}.`) }); return; }
    let prioriteit: number | undefined;
    if (type === 'MX' || type === 'SRV') {
      if (!/^\d{1,5}$/.test(rest[0] || '') || rest.length < 2) { fouten.push({ regel, tekst: t(`Рядок ${regel}: для ${type} спершу потрібен пріоритет (число), потім значення.`, `Regel ${regel}: bij ${type} eerst de prioriteit (getal), dan de waarde.`) }); return; }
      prioriteit = Number(rest.shift());
    }
    let waarde = rest.join(' ');
    if (type === 'TXT' && /^".*"$/.test(waarde)) waarde = waarde.slice(1, -1);
    records.push({ naam, type, waarde, ttl, ...(prioriteit !== undefined ? { prioriteit } : {}) });
  });
  return { records, fouten };
}

/** Записи назад у текст для поля вводу. · Records terug naar tekst. */
export function gewenstTekst(records: DnsRecordUi[], zone: string): string {
  return records.map((r) => {
    const w = r.type === 'TXT' && /\s/.test(r.waarde) ? `"${r.waarde}"` : r.waarde;
    const p = (r.type === 'MX' || r.type === 'SRV') && r.prioriteit !== undefined ? `${r.prioriteit} ` : '';
    return `${relatieveNaam(r.naam, zone)} ${r.type} ${p}${w}${r.ttl !== TTL_STANDAARD ? ` ttl=${r.ttl}` : ''}`;
  }).join('\n');
}

/** Назва постачальника для рядка. · Naam van de aanbieder. */
export const aanbiederNaam = (id: string | null) => (id && (DNS_AANBIEDER_INFO as Record<string, { naam: string }>)[id]?.naam) || '';

/** Короткий стан домену для рядка. · Korte stand voor de rij. */
export function domeinStandKort(d: Pick<DomeinUi, 'status' | 'aanbieder'>, t: T): { tekst: string; toon: 'goed' | 'wacht' | 'fout' | 'stil' } {
  if (d.status === 'opgeschort_gebruiker' || d.status === 'opgeschort_beheer') return { tekst: t('Призупинено', 'Opgeschort'), toon: 'fout' };
  if (d.status === 'fout') return { tekst: t('Помилка перевірки', 'Controlefout'), toon: 'fout' };
  if (d.status === 'wacht_op_txt') return { tekst: t('Чекає запису TXT', 'Wacht op TXT-record'), toon: 'wacht' };
  return d.aanbieder ? { tekst: aanbiederNaam(d.aanbieder), toon: 'goed' } : { tekst: t('Ручний режим', 'Handmatig'), toon: 'stil' };
}

/** Висновок перевірки доступності. · Uitkomst van de beschikbaarheidscontrole. */
export function rdapTekst(u: RdapUi, t: T): { kop: string; reden: string } {
  const bron = u.bron === 'rdap' ? t(`за даними RDAP${u.rdapServer ? ` (${u.rdapServer})` : ''}`, `volgens RDAP${u.rdapServer ? ` (${u.rdapServer})` : ''}`)
    : u.bron === 'dns' ? t('бо домен уже має сервери імен у DNS', 'omdat het domein al naamservers in DNS heeft') : t('реєстр не дав відповіді', 'het register gaf geen antwoord');
  const kop = {
    bezet: t('Зайнятий', 'Bezet'), vrij: t('Вільний', 'Vrij'), gereserveerd: t('Зарезервований', 'Gereserveerd'),
    onbekend: t('Невідомо', 'Onbekend'), niet_ondersteund: t('Зона без RDAP', 'Zone zonder RDAP'),
  }[u.stand];
  const reden = u.stand === 'niet_ondersteund' ? t('Реєстр цієї зони не має служби RDAP, тож перевірити можна лише на сайті реєстру.', 'Het register van deze zone heeft geen RDAP; controleer op de site van het register.')
    : u.reden && FOUT_TEKSTEN[u.reden] ? foutTekst(u.reden, t) : bron;
  return { kop, reden };
}

/** Мітка джерела знімка. · Label voor de bron van een momentopname. */
export const bronLabel = (bron: string, t: T) => ({
  voor_wijziging: t('Перед зміною', 'Vóór wijziging'), handmatig: t('Вручну', 'Handmatig'),
  bind_import: t('Файл BIND', 'BIND-bestand'), herstel: t('Перед відновленням', 'Vóór herstel'),
} as Record<string, string>)[bron] || bron;
