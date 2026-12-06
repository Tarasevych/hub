// DOMEIN-001, Віха 3, частина 3.4 — модульні випробування сторінки підтвердження входу на власному домені (src/domeinen/eigen-domein-overdracht.ts).
// DOMEIN-001, mijlpaal 3, deel 3.4 — eenheidstests voor de bevestigingspagina op id.tarasevych.com.
import { idOverdrachtUrl, nieuwePkce, nieuwKaartje, wisselUrl } from '../../backend/eigen-domein-aanmelden';
import { leesOverdracht, overdrachtUitAdres, veiligeWisselUrl, vergeetOverdracht } from '../../src/domeinen/eigen-domein-overdracht';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };

export async function main() {
  const p = nieuwePkce();
  // heen: de URL die het eigen domein maakt, wordt hier gelezen
  const heen = new URL(idOverdrachtUrl('xn--80a1acn3a.xn--j1amh', p.state, p.challenge));
  const o = overdrachtUitAdres(heen.search, 1000);
  check('heen: URL van backend wordt gelezen', !!o && o.host === 'xn--80a1acn3a.xn--j1amh' && o.state === p.state && o.challenge === p.challenge);
  check('heen: Unicode-weergave voor de mens', o?.unicode === 'пошта.укр', o?.unicode);
  check('heen: geldig 10 minuten', o?.tot === 1000 + 600000);
  const uni = overdrachtUitAdres(`?domein_overdracht=${encodeURIComponent('Пошта.УКР')}&state=${p.state}&challenge=${p.challenge}`);
  check('heen: Unicode-invoer → punycode', uni?.host === 'xn--80a1acn3a.xn--j1amh');
  check('heen: Latijns domein', overdrachtUitAdres(`?domein_overdracht=voorbeeld.nl&state=${p.state}&challenge=${p.challenge}`)?.unicode === 'voorbeeld.nl');
  check('weigert: zonder domein', overdrachtUitAdres(`?state=${p.state}&challenge=${p.challenge}`) === null);
  check('weigert: eigen systeemdomein id.tarasevych.com', overdrachtUitAdres(`?domein_overdracht=id.tarasevych.com&state=${p.state}&challenge=${p.challenge}`) === null);
  check('weigert: IP-adres', overdrachtUitAdres(`?domein_overdracht=127.0.0.1&state=${p.state}&challenge=${p.challenge}`) === null);
  check('weigert: korte state', overdrachtUitAdres(`?domein_overdracht=voorbeeld.nl&state=kort&challenge=${p.challenge}`) === null);
  check('weigert: challenge met vreemde tekens', overdrachtUitAdres(`?domein_overdracht=voorbeeld.nl&state=${p.state}&challenge=${'a'.repeat(42)}=`) === null);
  check('weigert: gemengd schrift (misleiding)', overdrachtUitAdres(`?domein_overdracht=${encodeURIComponent('pаypal.com')}&state=${p.state}&challenge=${p.challenge}`) === null);

  // terug: alleen naar wissel op dezelfde host
  const k = nieuwKaartje();
  const terug = wisselUrl('xn--80a1acn3a.xn--j1amh', k.kaartje, p.state);
  check('terug: URL van backend aanvaard', veiligeWisselUrl(terug, 'xn--80a1acn3a.xn--j1amh') === new URL(terug).toString());
  check('terug: andere host geweigerd', veiligeWisselUrl(terug.replace('xn--80a1acn3a', 'xn--80a1acn3b'), 'xn--80a1acn3a.xn--j1amh') === null);
  check('terug: http geweigerd', veiligeWisselUrl(terug.replace('https:', 'http:'), 'xn--80a1acn3a.xn--j1amh') === null);
  check('terug: ander pad geweigerd', veiligeWisselUrl(terug.replace('/wissel', '/start'), 'xn--80a1acn3a.xn--j1amh') === null);
  check('terug: met poort geweigerd', veiligeWisselUrl(terug.replace('.xn--j1amh/', '.xn--j1amh:8443/'), 'xn--80a1acn3a.xn--j1amh') === null);
  check('terug: javascript: geweigerd', veiligeWisselUrl('javascript:alert(1)', 'xn--80a1acn3a.xn--j1amh') === null);
  check('terug: geen tekst geweigerd', veiligeWisselUrl(undefined, 'voorbeeld.nl') === null);

  // tabopslag met nagebootste browser
  const opslag = new Map<string, string>();
  const g = globalThis as any;
  g.window = g;
  g.sessionStorage = { getItem: (s: string) => opslag.get(s) ?? null, setItem: (s: string, w: string) => void opslag.set(s, String(w)), removeItem: (s: string) => void opslag.delete(s) };
  g.location = { hostname: 'id.tarasevych.com', search: heen.search };
  const eerst = leesOverdracht();
  check('tab: gelezen en bewaard', eerst?.host === 'xn--80a1acn3a.xn--j1amh' && opslag.size === 1);
  g.location = { hostname: 'id.tarasevych.com', search: '?tab=aanmelden' };
  check('tab: na aanmelden zonder parameters nog bekend', leesOverdracht()?.state === p.state);
  g.location = { hostname: 'mail.tarasevych.com', search: heen.search };
  check('tab: niet op een andere dienst', leesOverdracht() === null);
  g.location = { hostname: 'id.tarasevych.com', search: '' };
  opslag.set('tsv_domein_overdracht_v1', JSON.stringify({ ...eerst, tot: Date.now() - 1 }));
  check('tab: verlopen opslag gewist', leesOverdracht() === null && opslag.size === 0);
  opslag.set('tsv_domein_overdracht_v1', JSON.stringify({ ...eerst, host: 'id.tarasevych.com', tot: Date.now() + 1000 }));
  check('tab: vervalste opslag met systeemdomein geweigerd', leesOverdracht() === null);
  opslag.set('tsv_domein_overdracht_v1', JSON.stringify(eerst));
  vergeetOverdracht();
  check('tab: vergeten', opslag.size === 0);
  delete g.window; delete g.sessionStorage; delete g.location;

  const fout = resultaten.filter((r) => !r.ok).length;
  console.log(`\n${resultaten.length - fout}/${resultaten.length} geslaagd`);
  return fout ? 1 : 0;
}
