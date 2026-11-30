// DOMEIN-001, Віха 4, частина 4.9 — поля секрету й відкриті налаштування з'єднувача DNS для кожного постачальника.
// Спільні для сервера (backend/eigen-domein-dns-koppeling.ts) і форми в src/domeinen/. «?» — необов'язкове поле.
// DOMEIN-001, mijlpaal 4, deel 4.9 — velden van het geheim en openbare instellingen per aanbieder; gedeeld door server en formulier.
import type { DnsAanbiederId } from '../backend/dns-aanbieders/poort';

/** Поля секрету для кожного постачальника. · Velden van het geheim per aanbieder. */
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

/** Поле з довгим значенням (ключ PEM). · Veld met lange waarde (PEM-sleutel). */
export const PEM_VELDEN: readonly string[] = ['privateKey'];
/** Назва поля без «?». · Veldnaam zonder «?». */
export const veldNaam = (v: string) => v.replace(/\?$/, '');
export const veldVerplicht = (v: string) => !v.endsWith('?');
