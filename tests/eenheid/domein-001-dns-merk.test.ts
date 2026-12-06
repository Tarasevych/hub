// DOMEIN-001, Віха 4, частина 4.3в — знаки постачальників DNS: справжній знак із реєстру src/merk/ або лише назва, ніколи літери.
// DOMEIN-001, mijlpaal 4, deel 4.3c — beeldmerken van DNS-aanbieders: echt beeldmerk uit src/merk/ of alleen de naam, nooit letters.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DNS_AANBIEDERS } from '../../backend/dns-aanbieders/poort';
import { DNS_AANBIEDER_INFO, DNS_ZONDER_BEELDMERK } from '../../shared/dns-aanbieders-merk';
import { OFFICIEEL_SLEUTELS } from '../../src/merk/officieel-sleutels';
import { LOGOS } from '../../src/merk/merk-logos';
import { MERKEN } from '../../src/merk/merk-tabel';
import { merkSleutel } from '../../src/merk/merk-register';
import { galerijBronnen, galerijUit } from '../../src/merk/merk-galerij';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };

export async function main() {
  const herkomst = JSON.parse(readFileSync('src/merk/officieel/HERKOMST.json', 'utf8')) as { regels: Array<{ sleutel: string; bestand: string; licentie: string; pakket?: string; sha256: string }> };
  check('alle 10 aanbieders van de poort hebben een vermelding', DNS_AANBIEDERS.every((a) => DNS_AANBIEDER_INFO[a]?.id === a) && Object.keys(DNS_AANBIEDER_INFO).length === 10);
  for (const a of DNS_AANBIEDERS) {
    const i = DNS_AANBIEDER_INFO[a];
    if (i.merk) {
      const s = merkSleutel(i.merk);
      const r = herkomst.regels.find((x) => x.sleutel === s);
      const inhoud = r ? readFileSync(`src/merk/officieel/${r.bestand}`) : null;
      check(`${i.naam}: officieel bestand met open licentie en juiste sha256`, OFFICIEEL_SLEUTELS.has(s) && !!r && ['CC0-1.0', 'MIT', 'Apache-2.0'].includes(r.licentie) && !!inhoud && createHash('sha256').update(inhoud).digest('hex') === r.sha256, r?.licentie);
      check(`${i.naam}: geen tweede, nagetekende vorm in merk-logos.ts of merk-tabel.ts`, !(s in LOGOS) && !MERKEN[s]);
    } else {
      check(`${i.naam}: geen beeldmerk in een open pakket → alleen de naam, geen lettertegel`, !OFFICIEEL_SLEUTELS.has(a) && !(a in LOGOS) && !MERKEN[a] && DNS_ZONDER_BEELDMERK.includes(a));
    }
    check(`${i.naam}: site via https`, /^https:\/\/[a-z0-9.-]+(\/|$)/.test(i.site));
  }
  check('zonder beeldmerk precies: deSEC, TransIP, adm.tools, NIC.UA', [...DNS_ZONDER_BEELDMERK].sort().join() === 'admtools,desec,nicua,transip');
  check('Namecheap en Porkbun nieuw uit simple-icons 15.22.0', ['namecheap', 'porkbun'].every((s) => herkomst.regels.some((r) => r.sleutel === s && r.pakket === 'simple-icons' && r.licentie === 'CC0-1.0')));
  const bronnen = await galerijBronnen();
  const dns = bronnen.find((b) => b.bron === 'постачальники DNS');
  const galerij = galerijUit(MERKEN, OFFICIEEL_SLEUTELS, bronnen);
  check('galerij: catalogus «постачальники DNS» met zes beeldmerken en menselijke namen', dns?.merken.length === 6 && ['cloudflare', 'hetzner', 'ovh', 'digitalocean', 'namecheap', 'porkbun'].every((k) => galerij.some((g) => g.sleutel === k && g.naam && g.naam !== k)), JSON.stringify(dns?.merken));
  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-merk)`);
  return mis ? 1 : 0;
}
