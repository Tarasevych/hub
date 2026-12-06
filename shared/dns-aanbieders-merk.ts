// DOMEIN-001, Віха 4, частина 4.3в — постачальники DNS для інтерфейсу: назва, ключ знака в реєстрі src/merk/ і власний сайт.
// DOMEIN-001, mijlpaal 4, deel 4.3c — DNS-aanbieders voor de interface: naam, sleutel van het beeldmerk in src/merk/ en eigen site.
//
// Знаки — лише через <Merk merk="…"> (src/merk/Merk.tsx), жодних намальованих форм і жодних плиток з літерами:
//   • Cloudflare, Hetzner, OVH, DigitalOcean, Namecheap, Porkbun — файл у src/merk/officieel/ з відкритого пакета (CC0);
//   • TransIP, deSEC, NIC.UA, adm.tools — у відкритих пакетах знака немає; `merk` порожній, інтерфейс показує лише назву, доки
//     власник не вибере справжній файл із сайту постачальника (scripts/merk-officieel-maken.mjs --ua, soort 'officiele-site').
// Zonder echt beeldmerk blijft `merk` leeg en toont de interface alleen de naam. Puur: geen DOM.
import type { DnsAanbiederId } from '../backend/dns-aanbieders/poort';

export type DnsAanbiederInfo = { id: DnsAanbiederId; naam: string; merk: string; site: string };

export const DNS_AANBIEDER_INFO: Readonly<Record<DnsAanbiederId, DnsAanbiederInfo>> = Object.freeze({
  cloudflare: { id: 'cloudflare', naam: 'Cloudflare', merk: 'cloudflare', site: 'https://www.cloudflare.com' },
  desec: { id: 'desec', naam: 'deSEC', merk: '', site: 'https://desec.io' },
  hetzner: { id: 'hetzner', naam: 'Hetzner DNS', merk: 'hetzner', site: 'https://www.hetzner.com' },
  transip: { id: 'transip', naam: 'TransIP', merk: '', site: 'https://www.transip.nl' },
  porkbun: { id: 'porkbun', naam: 'Porkbun', merk: 'porkbun', site: 'https://porkbun.com' },
  namecheap: { id: 'namecheap', naam: 'Namecheap', merk: 'namecheap', site: 'https://www.namecheap.com' },
  ovh: { id: 'ovh', naam: 'OVHcloud', merk: 'ovh', site: 'https://www.ovhcloud.com' },
  digitalocean: { id: 'digitalocean', naam: 'DigitalOcean', merk: 'digitalocean', site: 'https://www.digitalocean.com' },
  admtools: { id: 'admtools', naam: 'adm.tools (Ukraine.com.ua)', merk: '', site: 'https://adm.tools' },
  nicua: { id: 'nicua', naam: 'NIC.UA', merk: '', site: 'https://nic.ua' },
});
/** Постачальники, чий знак ще треба взяти з власного сайту. · Aanbieders waarvan het beeldmerk nog van de eigen site moet komen. */
export const DNS_ZONDER_BEELDMERK: readonly DnsAanbiederId[] = Object.freeze((Object.values(DNS_AANBIEDER_INFO)).filter((i) => !i.merk).map((i) => i.id));
