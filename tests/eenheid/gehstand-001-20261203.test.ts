// GEHSTAND-001 (03.12.2026) — echte geheugenbezetting uit /proc/meminfo (MemAvailable), cache en swap;
// met uitgeschakelde vlag blijft het oude cijfer (os.freemem) zichtbaar.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import {
  GEHEUGEN_TIP, GEHEUGEN_TIP_LABEL, VLAG_GEHEUGENSTAND, cijfersUitMeminfo, cijfersUitOs,
  formaatOmvangMb, geheugenPil, geheugenWeergave, meminfoSleutel, veldenVoorTech,
} from '../../shared/geheugen-cijfers';

const lees = (p: string) => readFileSync(p, 'utf8');

/**
 * Getallen uit het verslag van de eigenaar (03.12.2026, `free -h` op beheer@mijn-ruimte-webserver):
 * Mem 5,3Gi, used 1,0Gi, free 471Mi, buff/cache 4,2Gi, available 4,3Gi; Swap 2,0Gi, used 258Mi.
 */
const PAVLO_MEMINFO = [
  'MemTotal:        5560916 kB',
  'MemFree:          482304 kB',
  'MemAvailable:    4508876 kB',
  'Buffers:          204800 kB',
  'Cached:          3800000 kB',
  'SReclaimable:     405504 kB',
  'SwapTotal:       2097152 kB',
  'SwapFree:        1835008 kB',
  '',
].join('\n');

export async function main(): Promise<number> {
  const { check, einde } = checker('gehstand-001');

  check('meminfoSleutel leest kB; ontbrekende sleutel is NaN', meminfoSleutel(PAVLO_MEMINFO, 'MemAvailable') === 4508876
    && meminfoSleutel(PAVLO_MEMINFO, 'MemTotal') === 5560916 && Number.isNaN(meminfoSleutel(PAVLO_MEMINFO, 'Nope')));

  const c = cijfersUitMeminfo(PAVLO_MEMINFO);
  check('Pavlo: MemAvailable levert echte bezetting ±19 %, niet 91 %', !!c && c.bron === 'meminfo' && c.bezetPct === 19
    && c.totaalKb === 5560916 && c.beschikbaarKb === 4508876);
  check('Pavlo: cache = Buffers+Cached+SReclaimable (±4,2 Gi)', !!c && c.cacheKb === 204800 + 3800000 + 405504);
  check('Pavlo: swap gebruikt = 256 Mi van 2,0 Gi', !!c && c.swapTotaalKb === 2097152 && c.swapGebruiktKb === 262144);

  const osTotaal = 5560916 * 1024, osVrij = 482304 * 1024; // zelfde getallen, os.freemem = MemFree
  const oud = cijfersUitOs(osTotaal, osVrij);
  check('oude formule (os.freemem) telt cache mee en geeft ±91 %', oud.bron === 'os' && oud.bezetPct === 91);

  const velden = veldenVoorTech(c, osTotaal, osVrij);
  check('veldenVoorTech: geheugenPct blijft 91 (vlag uit); geheugenBezetPct is 19', velden.geheugenPct === 91
    && velden.geheugenBezetPct === 19 && velden.geheugenBron === 'meminfo' && velden.geheugenTotaalMb === 5431);

  const uit = geheugenWeergave(velden, false);
  check('weergave vlag uit: één cijfer 91 % van 5,3 GB, geen cache/swap, geen tip', uit.nieuw === false
    && uit.pct === 91 && uit.totaal === '5.3 GB' && uit.cache === null && uit.swap === null && uit.pil === 'warn');

  const aan = geheugenWeergave(velden, true);
  check('weergave vlag aan: 19 % (ok), cache en swap zichtbaar, tip aan', aan.nieuw === true && aan.pct === 19
    && aan.pil === 'ok' && aan.totaal === '5.3 GB' && aan.cache === '4.2 GB' && !!aan.swap
    && aan.swap.gebruikt === '256 MB' && aan.swap.totaal === '2 GB' && aan.swap.pil === 'ok');

  check('zonder MemAvailable geen cijfers uit meminfo', cijfersUitMeminfo('MemTotal: 1000 kB\nMemFree: 100 kB\n') === null);
  check('lege of kapotte tekst → null', cijfersUitMeminfo('') === null && cijfersUitMeminfo('geen sleutels') === null);

  const alleenOs = veldenVoorTech(null, osTotaal, osVrij);
  const osAan = geheugenWeergave(alleenOs, true);
  check('zonder /proc/meminfo: ook met vlag geen cache/swap, cijfer = oude formule', alleenOs.geheugenBron === 'os'
    && osAan.pct === 91 && osAan.cache === null && osAan.swap === null && osAan.nieuw === true);

  check('formaatOmvangMb: GB vanaf 1024 MB, anders MB', formaatOmvangMb(5431) === '5.3 GB' && formaatOmvangMb(256) === '256 MB'
    && formaatOmvangMb(1024) === '1 GB' && formaatOmvangMb(-1) === '—');
  check('geheugenPil: 91 is let-op, 19 is ok, 97 is fout', geheugenPil(91) === 'warn' && geheugenPil(19) === 'ok' && geheugenPil(97) === 'fout');

  const uitleg = VLAG_UITLEG[VLAG_GEHEUGENSTAND];
  check('VLAG_UITLEG heeft naam/wat/wanneer/gevolg uk+nl', !!uitleg && [uitleg.naam, uitleg.wat, uitleg.wanneer, uitleg.gevolg]
    .every((p) => p[0].trim().length > 8 && p[1].trim().length > 8));
  check('tipteksten uk+nl aanwezig en zonder verboden letters', GEHEUGEN_TIP[0].includes('Кеш звільняється сам')
    && GEHEUGEN_TIP[1].includes('vanzelf vrijgegeven') && GEHEUGEN_TIP_LABEL[0].includes('пам’яті')
    && !/[ЁёЪъЫыЭэ]/.test(GEHEUGEN_TIP.join(' ') + GEHEUGEN_TIP_LABEL.join(' ')));

  const sql = lees('migrations/0356_geheugenstand_vlag.sql');
  check('migratie 0356: sleutel, aan false, standaard false, ON CONFLICT DO NOTHING', /geheugenstand-v1/.test(sql)
    && /false,\s*false/.test(sql) && /ON CONFLICT \(sleutel\) DO NOTHING/.test(sql) && !/\btrue\b/.test(sql));

  const widget = lees('src/werkblad/onderdelen/Overig.tsx');
  check('widget: useVlag bovenaan TechWidget, InfoTip slechts één keer, oude cijfer zonder vlag',
    /const geheugenVlag = useVlag\(VLAG_GEHEUGENSTAND\)/.test(widget)
    && (widget.match(/<InfoTip\b/g) || []).length === 1
    && /geheugenWeergave\(s, geheugenVlag\)/.test(widget)
    && /Запас на диску/.test(widget) && /Reserve op schijf/.test(widget));
  check('backend leest /proc/meminfo en spreidt veldenVoorTech; oude totale/vrije som verdween uit de tegel', (() => {
    const b = lees('backend/werkblad.ts');
    return /cijfersUitMeminfo/.test(b) && /veldenVoorTech/.test(b) && /\/proc\/meminfo/.test(b)
      && !/\(\(totaal - vrij\) \/ totaal\)/.test(b);
  })());

  return einde();
}
