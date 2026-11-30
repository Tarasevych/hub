// ThinQ для Huis vNext. Самодостатній модуль: наступний крок — вклеїти THINQ_KAARTEN у INTEGRATIE_CATALOGUS.
// Станів пристроїв тут немає.

export type Tweetalig = readonly [string, string];

const KIC = new Set(["AU", "BD", "CN", "HK", "ID", "IN", "JP", "KH", "KR", "LA", "LK", "MM", "MY", "NP", "NZ", "PH", "SG", "TH", "TW", "VN"]);
const AIC = new Set(["AG", "AR", "AW", "BB", "BO", "BR", "BS", "BZ", "CA", "CL", "CO", "CR", "CU", "DM", "DO", "EC", "GD", "GT", "GY", "HN", "HT", "JM", "KN", "LC", "MX", "NI", "PA", "PE", "PR", "PY", "SR", "SV", "TT", "US", "UY", "VC", "VE"]);

/** Публічний ключ ThinQ Connect з офіційного SDK. Не секрет власника. */
export const THINQ_PUBLIEKE_API_SLEUTEL = "v6GFvkweNo7DK7yD3ylIZ9w52aKBU0eJ7wLXkSR3";

export function thinqRegio(land: string): "kic" | "aic" | "eic" {
  const c = land.trim().toUpperCase();
  if (KIC.has(c)) return "kic";
  if (AIC.has(c)) return "aic";
  return "eic";
}

export function thinqBasis(land: string): string {
  return `https://api-${thinqRegio(land)}.lgthinq.com`;
}

export const THINQ_HOSTS = new Set(["api-kic.lgthinq.com", "api-aic.lgthinq.com", "api-eic.lgthinq.com"]);

export type ThinqToestelSoort = { id: string; naam: Tweetalig; kamer: Tweetalig };

export const THINQ_SOORTEN: readonly ThinqToestelSoort[] = Object.freeze([
  { id: "DEVICE_REFRIGERATOR", naam: ["Холодильник", "Koelkast"], kamer: ["Кухня", "Keuken"] },
  { id: "DEVICE_OVEN", naam: ["Духовка", "Oven"], kamer: ["Кухня", "Keuken"] },
  { id: "DEVICE_DISH_WASHER", naam: ["Посудомийка", "Vaatwasser"], kamer: ["Кухня", "Keuken"] },
  { id: "DEVICE_WASHER", naam: ["Пральна машина", "Wasmachine"], kamer: ["Пральня", "Wasruimte"] },
  { id: "DEVICE_DRYER", naam: ["Сушарка", "Droger"], kamer: ["Пральня", "Wasruimte"] },
  { id: "DEVICE_WASHTOWER", naam: ["WashTower", "WashTower"], kamer: ["Пральня", "Wasruimte"] },
  { id: "DEVICE_AIR_CONDITIONER", naam: ["Кондиціонер", "Airco"], kamer: ["Вітальня", "Woonkamer"] },
  { id: "DEVICE_AIR_PURIFIER", naam: ["Очищувач повітря", "Luchtreiniger"], kamer: ["Спальня", "Slaapkamer"] },
  { id: "DEVICE_WATER_HEATER", naam: ["Водонагрівач", "Boiler"], kamer: ["Ванна", "Badkamer"] },
  { id: "DEVICE_ROBOT_CLEANER", naam: ["Робот-пилосос", "Robotstofzuiger"], kamer: ["Дім", "Huis"] },
  { id: "HVAC", naam: ["HVAC будівлі", "Gebouw-HVAC"], kamer: ["Спільна зона", "Gemeenschappelijke zone"] },
  { id: "SIGNAGE", naam: ["Вивіска", "Signage"], kamer: ["Вхід", "Ingang"] },
]);

export function thinqSoort(id: string): ThinqToestelSoort {
  return THINQ_SOORTEN.find((s) => s.id === id) ?? { id, naam: [id, id], kamer: ["Без кімнати", "Zonder kamer"] };
}

/** Картки для INTEGRATIE_CATALOGUS. stand лишається gepland, доки майстер не викликає адаптер. */
export const THINQ_KAARTEN = Object.freeze([
  {
    id: "lg-thinq",
    naam: "LG ThinQ",
    stand: "gepland" as const,
    lokaal: ["вихідне https на api-<regio>.lgthinq.com", "uitgaand https naar api-<regio>.lgthinq.com"] as Tweetalig,
    mogelijkheden: ["читання списку й стану після PAT", "lijst en toestand lezen na PAT"] as Tweetalig,
    vereisten: ["PAT з LG Smart Solution, країна акаунта, унікальний client id", "PAT van LG Smart Solution, land van het account, unieke client-id"] as Tweetalig,
    wat: ["Адаптер є (backend/huis-adapter-thinq.ts), майстер на сторінці ще ні.", "Adapter bestaat (backend/huis-adapter-thinq.ts), de wizard op de pagina nog niet."] as Tweetalig,
    bron: "https://smartsolution.developer.lge.com/en/apiManage/thinq_connect",
  },
  {
    id: "lg-thinq-business",
    naam: "LG ThinQ Business",
    stand: "gepland" as const,
    lokaal: ["шлюз, який видає LG партнеру", "gateway die LG aan de partner geeft"] as Tweetalig,
    mogelijkheden: ["HVAC, signage, Demand Response — після договору", "HVAC, signage, Demand Response — na overeenkomst"] as Tweetalig,
    vereisten: ["окремі client id і секрет, публічний https-шлюз", "aparte client-id en geheim, publieke https-gateway"] as Tweetalig,
    wat: ["Без шлюзу партнера нічого не опитуємо й не вигадуємо.", "Zonder partnergateway vragen we niets en verzinnen we niets."] as Tweetalig,
    bron: "https://smartsolution.developer.lge.com",
  },
  {
    id: "athom-homey",
    naam: "Athom Homey",
    stand: "gepland" as const,
    lokaal: ["лише публічний https; LAN — через довірений список сервера", "alleen publieke https; LAN via de vertrouwde lijst van de server"] as Tweetalig,
    mogelijkheden: ["перевірка відповіді Homey, не імпорт 1000 програм", "antwoord van Homey testen, geen import van 1000 apps"] as Tweetalig,
    vereisten: ["токен Homey; Philips Hue і Aqara лишаються в каталозі Athom", "Homey-token; Philips Hue en Aqara blijven in de Athom-catalogus"] as Tweetalig,
    wat: ["Магазин Athom (~1000 програм) не встановлено в дім автоматично.", "De Athom-winkel (~1000 apps) wordt niet automatisch in huis gezet."] as Tweetalig,
    bron: "https://homey.app",
  },
]);
