// Bestandskaart na de Nederlandse hernoeming (24.10.2026, pakket 1 «Adaptive Mail Canvas»). Draaien: node scripts/eenheidstests.mjs bestandskaart
// Wens van de eigenaar: «перейменувати всі файли нідерландською мовою, і щоб система знала де що».
//  A. kaart: elk nieuw pad bestaat, geen oud pad bestaat nog, geen dubbele of hoofdletterbotsende doelen, extensie ongewijzigd.
//  B. scripts/kaart-controle.mjs: 0 fouten op de echte boom; een nepbestand met een oud pad wordt WEL gevonden (ook zonder extensie).
//  C. sleutelbestanden die de eigenaar bij naam noemde (GoogleMailWorkspace, MailThreadContent, MailReaderToolbar, MailMessageBody,
//     dichtheidsprofielen) staan in de kaart, met hun componentnaam ongewijzigd (alleen het bestand heet anders).
//  D. uitzonderingen (door de installer bij naam gebruikt) houden hun naam en staan met reden in de kaart.
//  E. techregels: alle Beheer*-weergaven zijn technisch; geen gewoon bestand begint met «Beheer»/«beheer-» in src/.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { checker } from './hulp/nep-google';
// @ts-expect-error — .mjs zonder typen
import { controleer, woordenVan } from '../../scripts/kaart-controle.mjs';

type Kaart = { bestanden: { oud: string; nieuw: string }[]; behouden: { pad: string; reden: string }[]; mappen: Record<string, string>; woorden: Record<string, string>; toegevoegd?: { pad: string; wat: string; sinds: string }[] };

export async function main(): Promise<number> {
  const { check, einde } = checker('bestandskaart-20261024');
  const kaart: Kaart = JSON.parse(readFileSync('docs/kaart/bestandskaart.json', 'utf8'));
  const h = kaart.bestanden;

  // A
  check('A kaart heeft honderden hernoemingen', h.length > 400, String(h.length));
  check('A elk nieuw pad bestaat', h.every((x) => existsSync(x.nieuw)), h.filter((x) => !existsSync(x.nieuw)).slice(0, 3).map((x) => x.nieuw).join(', '));
  check('A geen oud pad bestaat nog', h.every((x) => !existsSync(x.oud)), h.filter((x) => existsSync(x.oud)).slice(0, 3).map((x) => x.oud).join(', '));
  const lager = h.map((x) => x.nieuw.toLowerCase());
  check('A geen dubbele of alleen-hoofdletter-verschillende doelen', new Set(lager).size === lager.length);
  const ext = (p: string) => (p.match(/(\.(test|e2e|d|generated))?\.[a-z0-9]+$/) || [''])[0];
  check('A extensie ongewijzigd', h.every((x) => ext(x.oud) === ext(x.nieuw)));
  check('A alle nieuw-bestemmingen bestaan en oude bronpaden zijn opgeruimd', h.every((x) => existsSync(x.nieuw) && !existsSync(x.oud)));
  const mappen = Object.entries(kaart.mappen);
  check('A mappen: alle 9 hernoemde bronmappen bestaan op het nieuwe pad en het oude pad is weg',
    mappen.length >= 9 && mappen.every(([oud, nieuw]) => existsSync(nieuw) && !existsSync(oud)),
    mappen.filter(([oud, nieuw]) => !existsSync(nieuw) || existsSync(oud)).map(([oud, nieuw]) => `${oud}->${nieuw}`).join(', '));

  // B
  const echt = controleer(process.cwd());
  check('B kaart-controle: 0 fouten op de boom', echt.fouten.length === 0, echt.fouten.slice(0, 3).join(' · '));
  check('B kaart-controle: geen Engelse namen meer (waarschuwingen)', echt.waarschuwingen.length === 0, echt.waarschuwingen.slice(0, 3).join(' · '));
  const proef0 = h[0], proef1 = h[1];
  const zonderExt = (p: string) => p.replace(/\.(tsx?|mts|mjs|js)$/, '');
  const nep = controleer(process.cwd(), { extra: { 'tests/eenheid/__nep-kaart.ts': `import X from '../../${zonderExt(proef0.oud)}';\nconst p = '${proef1.oud}';` } });
  check('B nepbestand met oude paden: beide verwijzingen gevonden', nep.fouten.filter((f: string) => f.startsWith('tests/eenheid/__nep-kaart.ts')).length === 2, nep.fouten.join(' · '));
  check('B woordenVan splitst PascalCase en kebab-case', JSON.stringify(woordenVan('MailLezerWerkbalk.tsx')) === '["mail","lezer","werkbalk"]' && JSON.stringify(woordenVan('mail-dichtheid-profiel.ts')) === '["mail","dichtheid","profiel"]');

  // C
  const vanNieuw = (nieuw: string) => h.find((x) => x.nieuw === nieuw);
  const sleutel: [string, RegExp][] = [
    ['src/GoogleMailWerkruimte.tsx', /export default function GoogleMailWorkspace\b/],
    ['src/MailGesprekInhoud.tsx', /export default function MailThreadContent\b/],
    ['src/MailLezerWerkbalk.tsx', /export default function MailReaderToolbar\b/],
    ['src/MailBerichtTekst.tsx', /export default function MailMessageBody\b/],
    ['src/mail-dichtheid-profiel.ts', /export /],
    ['src/MailDichtheidProfielBewerker.tsx', /export default function MailDensityProfileEditor\b/],
  ];
  for (const [n, re] of sleutel) {
    const rec = vanNieuw(n);
    check(`C ${rec?.oud || '?'} → ${n} (componentnaam blijft)`, Boolean(rec && rec.oud && rec.oud !== n && !existsSync(rec.oud)) && re.test(readFileSync(n, 'utf8')));
  }

  // D
  check('D kaart.behouden bevat 0 codebestanden (alleen binaire media)', !kaart.behouden.some((b) => /\.(ts|tsx|mts|mjs|js|cjs|css|sh|ps1|cmd)$/.test(b.pad)));
  for (const b of kaart.behouden) check(`D media behouden met reden: ${b.pad}`, existsSync(b.pad) && Boolean(b.reden));
  for (const p of ['backend/uitrol-identiteit.ts', 'scripts/rook-controle.mjs', 'server/pg-versie.ts', 'server/apparaat-koppelcode.ts', 'server/migreer.ts', 'scripts/bouw-server.mjs', 'scripts/installatie/Installeer-MijnRuimte.cmd', 'scripts/installatie/installeer-mijn-ruimte.sh'])
    check(`D canonieke Nederlandse ingang bestaat: ${p}`, existsSync(p));
  const bouwSrv = readFileSync('scripts/bouw-server.mjs', 'utf8');
  check('D bouwingangen dist-server op Nederlandse paden (start, cron, migreer, zoek-werker, rook, apparaat-koppelcode, achtergrond-werker, migratie-proef)',
    /start: 'server\/start\.ts'/.test(bouwSrv) && /cron: 'server\/cron\.ts'/.test(bouwSrv) && /migreer: 'server\/migreer\.ts'/.test(bouwSrv)
    && /'zoek-werker': 'backend\/zoek\/tekst-werker\.ts'/.test(bouwSrv) && /rook: 'server\/rook\.ts'/.test(bouwSrv)
    && /'apparaat-koppelcode': 'server\/apparaat-koppelcode\.ts'/.test(bouwSrv) && /'achtergrond-werker': 'server\/achtergrond-werker\.ts'/.test(bouwSrv)
    && /'migratie-proef': 'server\/migratie-proef\.ts'/.test(bouwSrv));

  // E
  const tb = readFileSync('shared/tech-bundels.ts', 'utf8');
  const beheerSrc = readdirSync('src').filter((f) => /^Beheer[A-Z]/.test(f) || /^beheer-/.test(f));
  check('E techregels op de nieuwe namen (Beheer*, beheer-*, src/vlaggen/, src/extern/)', tb.includes('/^src\\/Beheer[A-Z][A-Za-z]*\\.tsx$/') && tb.includes('/^src\\/beheer-[a-z0-9-]+\\.(tsx?|css)$/') && tb.includes("'src/vlaggen/'") && tb.includes("'src/extern/'") && !tb.includes("'src/flags/'"));
  const toe = kaart.toegevoegd || [];
  check('E alle Beheer*/beheer-* in src stonden in de kaart of in toegevoegd (geen gewoon bestand wordt technisch)',
    beheerSrc.every((f) => h.some((x) => x.nieuw === `src/${f}` && x.oud !== x.nieuw) || toe.some((t) => t.pad === `src/${f}` && /beheer/i.test(t.wat))),
    beheerSrc.join(', '));

  // ------------------------------------------------------------------ F. bijgekomen na de hernoeming (pakket 1 en later)
  check('F «toegevoegd»: elk bijgekomen bestand bestaat, zegt wat erin staat en sinds wanneer (het kader van het leesvenster staat erbij)',
    toe.length >= 5 && toe.every((t) => existsSync(t.pad) && t.wat.length > 20 && !!t.sinds) && ['src/mail/LeesVenster.tsx', 'src/mail/lees-modus.ts', 'src/mail/lees-venster.css'].every((p) => toe.some((t) => t.pad === p)), toe.filter((t) => !existsSync(t.pad)).map((t) => t.pad).join(', '));
  const nepToe = controleer('.', { extra: {} });
  check('F kaart-controle kent «toegevoegd» (een ontbrekend bijgekomen bestand is een fout)', readFileSync('scripts/kaart-controle.mjs', 'utf8').includes('toegevoegd maar ontbreekt') && nepToe.fouten.length === 0);
  return einde();
}
