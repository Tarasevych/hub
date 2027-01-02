// EENHEID-004 (01.01.2027): één paneel «Доступ агента» + keuze van de toegangsmodus + vaststelling en herstel van de vaste vaders
// В1–В3. Pure regels (shared/agent-toegang-modus.ts, shared/ai-delegatie.ts) + echte router, kern en wegwerp-PostgreSQL 18.6
// (FORCE ROW LEVEL SECURITY via de rollen van testdb). / Набір перевірок EENHEID-004: одна панель доступу, вибір режиму, В1–В3.
//
//  В1: «Увімкнути технічне делегування» zonder regels mag de bewaarde regels van de eigenaar niet meer overschrijven;
//  В2: elke aanroep via de connector (tools/call privé, resources/read, prompts/get) telt als activiteit;
//  В3: «Змінити термін» — samenvatting en knop volgen de keuze, «Додати час» alleen bij een sessie op tijd;
//  plus: «Без обмежень за часом», de route toegang-modus (passkey, journaal, samenhangende stand), «vroegste einde» per timer en
//  statische controle dat andere plekken alleen nog een samenvatting met link tonen.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { beoordeel, type DelegatieFeit, type SessieFeit } from '../../shared/ai-delegatie';
import {
  agentTermijnKorter, blokkerendeTimer, eindeZin, leesModusKeuze, modusNaarInvoer, modusVanDelegatie, sessieKorterDanModus, vroegsteEinde, zichtbareRegels,
  type ToegangTimer,
} from '../../shared/agent-toegang-modus';
import { AiInvoerFout } from '../../shared/ai-delegatie';
import { termijnNaam } from '../../src/tech/ruimtes/teksten';
import { termijnOpties } from '../../shared/ruimte-toegang';
import { beschrijfStapOp, verzoekKern } from '../../shared/stap-op-beschrijving';
import { actieVoorPad } from '../../shared/stap-op-acties';
import { agentUrl } from '../../shared/connector-v2/agenten';
import { pasModusToe as rechtenModus } from '../../shared/connector-v2/rechten';
import { agentUitPlek } from '../../src/agenten/agenten-hash';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const tab = () => randomBytes(24).toString('hex');
const parseJson = (s: string) => (s ? JSON.parse(s) : null);
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const kopVan = (r: { headers: Record<string, string> }, n: string) => Object.entries(r.headers).find(([k]) => k.toLowerCase() === n)?.[1] ?? '';
const pkce = () => { const verifier = randomBytes(32).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }; };
const wacht = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function main(): Promise<number> {
  const { check, einde } = checker('eenheid-004-een-toegangspaneel');
  const nu = 50_000_000_000;
  const fout = (f: () => unknown) => { try { f(); return ''; } catch (e) { return e instanceof AiInvoerFout ? e.code : 'ANDERS'; } };

  // ================================================================== 1. puur: modi, invoer, «vroegste einde»
  check('modus «Без обмежень»: onbepaald + nooit inactief + pauze wacht + afmelden trekt in (zichtbare regels)',
    JSON.stringify(modusNaarInvoer(leesModusKeuze({ modus: 'onbeperkt' }))) === JSON.stringify({ termijn: 'onbepaald', regels: { bijPauze: 'pauzeren', inactiefMinuten: null, bijAfmelden: 'intrekken' } }));
  check('modus «До виходу»: tot-account-uitloggen met verplichte inactiviteit (ніколи → REGEL_ONGELDIG)',
    modusNaarInvoer(leesModusKeuze({ modus: 'tot-afmelden', regels: { inactiefMinuten: 480 } })).termijn === 'tot-account-uitloggen'
    && fout(() => leesModusKeuze({ modus: 'tot-afmelden', regels: { inactiefMinuten: null } })) === 'REGEL_ONGELDIG');
  check('modus «На час»: minuten of datum verplicht (DUUR_ONGELDIG zonder), «Лише на поточний сеанс» → tot-technisch-einde',
    fout(() => leesModusKeuze({ modus: 'tijd' })) === 'DUUR_ONGELDIG' && modusNaarInvoer(leesModusKeuze({ modus: 'tijd', minuten: 480 })).minuten === 480
    && modusNaarInvoer(leesModusKeuze({ modus: 'technische-sessie' })).termijn === 'tot-technisch-einde' && fout(() => leesModusKeuze({ modus: 'altijd' })) === 'MODUS_ONGELDIG');
  check('zichtbare regels per kaart zijn expliciet (geen verborgen 60 min bij «Без обмежень» of «На час»)',
    zichtbareRegels('onbeperkt').inactiefMinuten === null && zichtbareRegels('tijd').inactiefMinuten === null && zichtbareRegels('tot-afmelden').inactiefMinuten === 480);
  check('omgekeerde toewijzing delegatie → kaart', modusVanDelegatie({ termijn: 'onbepaald', regels: zichtbareRegels('onbeperkt') }) === 'onbeperkt'
    && modusVanDelegatie({ termijn: 'tot-account-uitloggen', regels: zichtbareRegels('tot-afmelden') }) === 'tot-afmelden' && modusVanDelegatie({ termijn: 'tijd', regels: zichtbareRegels('tijd') }) === 'tijd');

  const T = (soort: ToegangTimer['soort'], p: Partial<ToegangTimer> = {}): ToegangTimer => ({ soort, actief: true, eindOp: null, voorwaarde: null, sinds: null, telt: soort !== 'uitrol-recht', waarde: { uk: 'x', nl: 'x' }, ...p });
  const basis = [T('tech-sessie', { voorwaarde: 'afmelden' }), T('delegatie', { voorwaarde: 'afmelden' }), T('agent-termijn', { voorwaarde: 'geen' }), T('beleid', { voorwaarde: 'geen' }), T('uitrol-recht', { eindOp: nu + 60_000 })];
  check('vroegste einde: zonder klok → «ніколи за часом — лише коли ви вийдете з облікового запису»; het updaterecht telt niet mee',
    vroegsteEinde(basis, nu) === null && eindeZin(basis, nu, 'uk').startsWith('ніколи за часом') && eindeZin(basis, nu, 'nl').startsWith('nooit door de tijd'));
  for (const soort of ['tech-sessie', 'delegatie', 'agent-termijn', 'beleid'] as const) {
    const t = basis.map((x) => (x.soort === soort ? { ...x, eindOp: nu + 3 * 3600_000 } : x.soort === 'tech-sessie' && soort !== 'tech-sessie' ? { ...x, eindOp: nu + 5 * 3600_000 } : x));
    check(`vroegste einde: «${soort}» is de vroegste timer en de zin noemt hem`, vroegsteEinde(t, nu)?.soort === soort && /^до .* — /.test(eindeZin(t, nu, 'uk')));
  }
  const inact = basis.map((x) => (x.soort === 'delegatie' ? { ...x, eindOp: nu + 8 * 3600_000, doorInactiviteit: true } : x));
  check('vroegste einde door inactiviteit: «якщо агент до того нічого не робитиме»', /правило бездіяльності/.test(eindeZin(inact, nu, 'uk')));
  check('blokkerende timer in de volgorde van de server', blokkerendeTimer(basis.map((x) => (x.soort === 'delegatie' ? { ...x, actief: false } : x)))?.soort === 'delegatie'
    && blokkerendeTimer(basis.map((x) => (x.soort === 'tech-sessie' || x.soort === 'delegatie' ? { ...x, actief: false } : x)))?.soort === 'tech-sessie');
  const sessieTijd = { modus: 'tijd', eindOp: nu + 3600_000, sinds: nu, gepauzeerd: false, dezeSessie: true };
  check('voorstel sessietermijn: «Без обмежень» bij een sessie op tijd → ja; «Лише на поточний сеанс» → nee',
    sessieKorterDanModus({ modus: 'onbeperkt' }, sessieTijd, nu) && !sessieKorterDanModus({ modus: 'technische-sessie' }, sessieTijd, nu)
    && sessieKorterDanModus({ modus: 'tijd', minuten: 480 }, sessieTijd, nu) && !sessieKorterDanModus({ modus: 'tijd', minuten: 30 }, sessieTijd, nu));
  check('voorstel agenttermijn: een eerdere aparte termijn van de agent wordt gezien', agentTermijnKorter({ modus: 'tijd', minuten: 480 }, nu + 3600_000, nu) && !agentTermijnKorter({ modus: 'tijd', minuten: 30 }, nu + 3600_000, nu));

  // «Без обмежень за часом»: 48 u zonder aanroepen, eigenaar aangemeld → toegestaan; na afmelden → volgens de regel «afmelden».
  const onb: DelegatieFeit = { verbindingId: 'agent:claude', technisch: true, termijn: 'onbepaald', eindOp: null, ruimteSessieId: 'r1', siteSessieId: 'a1',
    regels: zichtbareRegels('onbeperkt'), gezetOp: nu - 48 * 3600_000, laatstGebruiktOp: null, ingetrokkenOp: null };
  const tech: SessieFeit = { id: 'r1', siteSessieId: 'a1', actief: 'technisch' };
  check('«Без обмежень»: 48 год без жодного виклику, вхід живий → toegestaan', beoordeel(onb, [tech], ['a1'], nu).soort === 'toegestaan');
  check('«Без обмежень»: пауза → wacht, «Продовжити» → знову toegestaan (без нового дозволу)',
    beoordeel(onb, [{ ...tech, actief: 'prive' }], ['a1'], nu).soort === 'wacht' && beoordeel(onb, [tech], ['a1'], nu).soort === 'toegestaan');
  check('«Без обмежень»: вихід усюди + правило «скинути» → intrekken account-afgemeld; «чекати» → wacht AI_WACHT_OP_AANMELDING',
    JSON.stringify(beoordeel(onb, [], [], nu)) === JSON.stringify({ soort: 'intrekken', reden: 'account-afgemeld' })
    && JSON.stringify(beoordeel({ ...onb, regels: { ...onb.regels, bijAfmelden: 'blijven' } }, [], [], nu)) === JSON.stringify({ soort: 'wacht', code: 'AI_WACHT_OP_AANMELDING' }));

  // В3 puur: «1 рік» eindigt op hetzelfde uur, maar de naam noemt nu de datum.
  const jaar = Date.now() + 365 * 864e5;
  check('В3: «На час» met een einde niet vandaag noemt de datum (niet alleen «до 22:00»)', /\d{2}\.\d{2}\.\d{4}/.test(termijnNaam('tijd', 'uk', jaar)) && /\d{2}[./-]\d{2}/.test(termijnNaam('tijd', 'nl', jaar)));
  check('В3: vandaag blijft het kort «На час (до HH:MM)»', /^На час \(до \d{2}:\d{2}\)$/.test(termijnNaam('tijd', 'uk', Date.now() + 5 * 60_000)) || new Date(Date.now() + 5 * 60_000).getDate() !== new Date().getDate());
  const start = readFileSync('src/tech/ruimtes/StartVenster.tsx', 'utf8');
  const opties = termijnOpties(['eigenaar'], 525600);
  check('В3: «1 рік» (і будь-який строк > 8 год) видно, але недоступний з причиною (межа бази 0115); 8 год і «до виходу» доступні',
    opties.find((o) => o.minuten === 525600)?.beschikbaar === false && /8 год/.test(opties.find((o) => o.minuten === 525600)?.reden?.uk ?? '')
    && opties.find((o) => o.minuten === 480)?.beschikbaar === true && opties.find((o) => o.modus === 'tot-site-uitloggen')?.beschikbaar === true);
  check('В3: «Додати час» alleen bij een sessie op tijd; knop en samenvatting volgen soortNu; uitleg bij overgang van zonder klok naar op tijd',
    /const bijtellenMag = lopendModus === 'tijd'/.test(start) && /gekozen\?\.modus === 'tijd' && bijtellenMag/.test(start) && /soortNu === 'bijtellen' \? `\$\{WOORDEN\.bijtellen/.test(start)
    && /data-rs-van-open='1'/.test(start) && /termijnWijzigen\(/.test(start) && !/'Цей сеанс без обмеження за часом — час до нього не додається\.'/.test(start));

  // Stap-op-venster: de nieuwe routes hebben een menselijke omschrijving.
  const TM = '/api/owner/connector-v2/toegang-modus', RT = '/api/owner/hub/tech/ruimtes/termijn';
  const so = beschrijfStapOp(actieVoorPad(TM), TM, verzoekKern({ agent: 'claude', modus: 'onbeperkt', techSessie: 'tot-afmelden' }));
  check('стап-оп: toegang-modus описано людською мовою (агент, режим, строк сеансу), з попередженням для «Без обмежень»',
    so.bekend && /Claude/.test(so.uk) && /без обмежень за часом/.test(so.uk) && /до виходу з облікового запису на сайті/.test(so.gevolgUk) && so.gevaar, JSON.stringify(so).slice(0, 300));
  const so2 = beschrijfStapOp(actieVoorPad(RT), RT, verzoekKern({ modus: 'tot-site-uitloggen' }));
  check('стап-оп: ruimtes/termijn описано', so2.bekend && /до виходу з облікового запису на сайті/.test(so2.uk), JSON.stringify(so2).slice(0, 300));

  // Statisch: de andere plekken tonen alleen een samenvatting en een link naar het paneel.
  const kaart = readFileSync('src/tech/ruimtes/AiToegangKaart.tsx', 'utf8');
  const pagina = readFileSync('src/tech/ruimtes/ToegangPagina.tsx', 'utf8');
  const detail = readFileSync('src/agenten/centraal/AgentDetailCentraal.tsx', 'utf8');
  check('ToegangPagina/AiToegangKaart: geen eigen termijn- of regelknoppen meer, wel «Відкрити панель доступу агента» en intrekken',
    !/AiEditor|data-ait-wijzig|data-ait-termijn|data-ait-snel|data-ait-inactief/.test(kaart) && !/ruimtesApi\.aiZetten/.test(pagina) && /data-ait-open-paneel/.test(kaart) && /Відкрити панель доступу агента/.test(kaart) && /data-ait-intrekken/.test(kaart));
  check('«15. Налаштування»: geen knoppen «На 1 годину … Без обмеження» en geen misleidend «Обмеження за часом знято» meer; wel samenvatting + link',
    !/zetTermijnUren/.test(detail) && !/Обмеження за часом знято/.test(detail) && /data-agent-open-toegang=\{slug\}/.test(detail) && /<AgentToegangPaneel /.test(detail));
  check('alle knoppen «Увімкнути технічне делегування» sturen de gekozen modus (modusVereist) via één helper',
    ['src/agenten/centraal/AgentDetailCentraal.tsx', 'src/connector-v2/ConnectorsTab.tsx', 'src/agenten/AgentPagina.tsx', 'src/extensie/BrowserEnAgenten.tsx'].every((f) => /activeerTechMetModus|modusVereist: true/.test(readFileSync(f, 'utf8')))
    && !/actie: 'alles-aan',\s*\}\);/.test(readFileSync('src/connector-v2/ConnectorsTab.tsx', 'utf8')));
  check('koppelvenster: blok «Режим доступу за часом» met dezelfde kaarten, alleen bij technisch', /data-v2-toegang-modus/.test(readFileSync('src/connector-v2/KoppelStappenplan.tsx', 'utf8'))
    && /ToegangModusKiezer/.test(readFileSync('src/connector-v2/KoppelStappenplan.tsx', 'utf8')) && /toegangModus/.test(readFileSync('backend/mcp-connector-routes.ts', 'utf8')));
  check('admin.*/ai: beleid blijft daar, met samenvatting + link naar het paneel', /data-aiz-naar-toegang/.test(readFileSync('src/BeheerAiBeleidWeergave.tsx', 'utf8')));
  const v2bron = readFileSync('backend/connector-v2.ts', 'utf8');
  check('В2 statisch: activiteit bij tools/call én resources/read/prompts/get in bericht()',
    /activiteit\(who\);\s*const uit = await v2Roep/.test(v2bron) && /msg\.method === 'resources\/read' \|\| msg\.method === 'prompts\/get'\) activiteit\(who\)/.test(v2bron));
  const klassiekAgent = readFileSync('src/agenten/AgentPagina.tsx', 'utf8');
  const delegatieRij = klassiekAgent.split("data-diagnose-laag='delegatie'")[1]?.split("data-diagnose-laag='dienst'")[0] ?? '';
  check('klassieke agentpagina: ondersteunt #agent/<slug>/toegang, toont <AgentToegangPaneel> en opent geen oude openTechVenster(toegang) in delegatierij',
    agentUitPlek('agent', 'claude/toegang') === 'claude' && agentUitPlek('connectors', 'claude/toegang') === null
    && /<AgentToegangPaneel /.test(klassiekAgent) && /ai_termijn_venster/.test(delegatieRij)
    && /TOEGANG_PANEEL_ANKER/.test(delegatieRij) && !/openTechVenster\('toegang'\)/.test(delegatieRij));

  // EENHEID-004 виправлення UI, тем, маніфесту, брами та каталогу ШІ
  const walkCss = (dir: string): string[] => {
    const out: string[] = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) out.push(...walkCss(p));
      else if (e.name.endsWith('.css')) out.push(p);
    }
    return out;
  };
  let cssCycles = 0;
  for (const cf of walkCss('src')) {
    for (const regel of readFileSync(cf, 'utf8').split('\n')) {
      for (const m of regel.matchAll(/(--[a-zA-Z0-9_-]+)\s*:\s*([^;}]*)/g)) {
        const esc = m[1].replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
        if (new RegExp(`var\\(\\s*${esc}(?![a-zA-Z0-9_-])`).test(m[2])) cssCycles += 1;
      }
    }
  }
  const beheerCss = readFileSync('src/beheer-console.css', 'utf8');
  check('CSS: жодних циклічних самопосилань (--x: var(--x)) і невидимого --accentText: var(--accent) у beheer-console.css',
    cssCycles === 0 && !/--accentText\s*:\s*var\(--accent\)/.test(beheerCss), `cycles=${cssCycles}`);
  check('admin SSO та форми: checkbox/radio не розтягуються правилом .admin-section input, а картки SSO мають 2-колонкову сітку',
    /\.admin-section input:not\(\[type='checkbox'\]\):not\(\[type='radio'\]\)/.test(beheerCss)
    && /\.admin-key-add input:not\(\[type='checkbox'\]\):not\(\[type='radio'\]\)/.test(beheerCss)
    && /\.admin-section \.amv-tegels\{grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,340px\),1fr\)\)/.test(beheerCss));
  const aiCatalogusRes = await (await import('../../backend/ai-beleid')).catalogus();
  check('admin.*/ai: усі публічні інструменти конектора розподілені за групами політики (0 незгрупованих)',
    aiCatalogusRes.zonderGroep.length === 0, JSON.stringify(aiCatalogusRes.zonderGroep));
  const appBron = readFileSync('src/VerenigdDienstApp.tsx', 'utf8');
  const posAuth = appBron.indexOf("if(state!=='authorized'||!user)return gate();");
  const posBeheer = appBron.indexOf('{const poort=beheerPoort();if(poort)return poort}', posAuth);
  const posFamilie = appBron.indexOf("if(service!=='identity'&&!dienstToegestaan(", posAuth);
  check('VerenigdDienstApp: beheerPoort перевіряється ДО родинної брами й брама має оформлення .service-gate.access-gate',
    posAuth > 0 && posBeheer > posAuth && posFamilie > posBeheer
    && /\.service-gate\.access-gate\{/.test(readFileSync('src/verenigd-dienst-inhoud.css', 'utf8')));
  check('mail .dock-paneel показує підписи й лічильники тек, а palet-klassiek-wit не форсує світлу тему в dark-режимі',
    /\.dock-paneel \.mail-sidebar-navigation[^\n]*\.canonical-local-label\{display:block/.test(readFileSync('src/mail/mail-kern.css', 'utf8'))
    && /html\.palet-klassiek-wit\[data-maquette-stijl="klassiek"\]:not\(\.theme-dark\)/.test(readFileSync('src/mail/mail-groepen-werk.css', 'utf8')));
  const { controleerUitrolManifestVorm } = await import('../../scripts/orch/pakket.mjs');
  const geldigeManifest = {
    schema: 1, versie: '20270102-100000', aangemaakt: '2027-01-02T10:00:00Z',
    herkomst: 'git: fix/eenheid-004@abc (basis 20270101-172500)', auteur: 'Павло Тарасевич', zonderAi: false,
    deelnemers: [{ soort: 'ai', naam: 'antigravity', platform: 'Google Antigravity', tool: 'AGY', model: { id: 'gpt-5', versie: '1', bron: 'omgeving' }, rollen: ['ontwikkeling'] }],
    beschrijving: {
      uk: { titel: 'Виправлення UI', samenvatting: 'Повний опис виправлень інтерфейсу та маніфесту українською мовою.', wijzigingen: ['Оновлення стилів'], fixes: ['Маніфест'], beperkingen: [] },
      nl: { titel: 'UI-herstel', samenvatting: 'Volledige beschrijving van UI-herstel en manifest in het Nederlands.', wijzigingen: ['Stijlherstel'], fixes: ['Manifest'], beperkingen: [] },
    },
  };
  check('scripts/orch/pakket.mjs: controleerUitrolManifestVorm відхиляє неповний маніфест і пропускає валідний',
    controleerUitrolManifestVorm({ schema: 1, versie: '20270102-100000', titel: 'x' }, '20270102-100000').length > 0
    && controleerUitrolManifestVorm(geldigeManifest, '20270102-100000').length === 0);

  if (!process.env.DATABASE_URL && !process.env.DATABASE_URL_SYSTEM) { console.log('OVERGESLAGEN eenheid-004 (database): geen DATABASE_URL'); return einde(); }

  // ================================================================== 2. database + router (PostgreSQL 18.6)
  const { getPool } = await import('../../server/platform/pg');
  const pool = getPool('systeem');
  const { handler } = await import('../../backend/index');
  const { ECOSYSTEM_COOKIE } = await import('../../backend/uitrol-identiteit');
  const { totpStapOpVastleggen } = await import('../../backend/stap-op');
  const { alsSysteem, metVerzoek, zetGebruiker } = await import('../../server/platform/context');
  const { auditToevoegen } = await import('../../server/platform/audit');
  const k = await import('../../backend/tech-ruimtes-kern');
  const dk = await import('../../backend/ai-delegatie-kern');
  const c = await import('../../backend/mcp-connector');
  const v2 = await import('../../backend/connector-v2');
  const as = await import('../../backend/agenten-systeem');

  const bestaand = (await pool.query(`SELECT id, data->>'email' AS email FROM app.records WHERE tbl='users' AND data->>'role'='owner' LIMIT 1`)).rows[0];
  const uid = bestaand ? String(bestaand.id) : randomUUID();
  if (bestaand) process.env.OWNER_EMAIL = String(bestaand.email);
  else { process.env.OWNER_EMAIL = process.env.OWNER_EMAIL || 'eigenaar@eenheid.test'; await pool.query('INSERT INTO app.records (tbl,id,data) VALUES ($1,$2,$3)', ['users', uid, { email: process.env.OWNER_EMAIL, role: 'owner', status: 'approved', name: 'Eigenaar' }]); }
  const sessie = async (host: string, dienst: string) => {
    const id = randomUUID(), token = randomBytes(32).toString('base64url'), n = Date.now();
    const ep = Number((await pool.query(`SELECT (data->>'epoch')::int AS e FROM app.records WHERE tbl='owner_revocation_state_v1' AND data->>'userId'=$1 ORDER BY (data->>'epoch')::int DESC LIMIT 1`, [uid])).rows[0]?.e || 0);
    const rec = { tokenHash: sha(token), userId: uid, service: dienst, sourceOrigin: `https://${host}`, tabHash: sha('ecosystem'), grantId: '', createdAt: n, authenticatedAt: n, lastSeenAt: n, idleExpiresAt: n + 7 * 864e5, absoluteExpiresAt: n + 30 * 864e5, rotation: 0, version: 1, revocationEpoch: ep, scope: 'ecosystem', authMethod: 'google', ip: '203.0.113.9', userAgent: 'eenheid', deviceLabel: 'Windows-ПК', browser: 'Chrome' };
    await pool.query('INSERT INTO app.records (tbl,id,data) VALUES ($1,$2,$3)', ['owner_service_sessions_v1', id, rec]);
    return { id, createdAt: n, host, dienst, cookie: `${ECOSYSTEM_COOKIE}=${encodeURIComponent(`${id}.${token}`)}` };
  };
  type S = Awaited<ReturnType<typeof sessie>>;
  const stapOp = (s: S) => alsSysteem(() => totpStapOpVastleggen({ user: { id: uid }, session: { id: s.id, createdAt: s.createdAt } } as never));
  const roep = async (pad: string, s: S, t: string, body: Record<string, unknown> = {}) => {
    const evt = { headers: { host: s.host, origin: `https://${s.host}`, 'content-type': 'application/json', cookie: s.cookie, 'user-agent': 'eenheid' }, body: JSON.stringify({ service: s.dienst, tabContext: t, sourceOrigin: `https://${s.host}`, ...body }), isBase64Encoded: false, rawPath: pad, rawQueryString: '', queryStringParameters: {}, requestContext: { http: { method: 'POST', path: pad, sourceIp: '203.0.113.9', userAgent: 'eenheid' } } };
    const r = await handler(evt as never);
    let data: any = {}; try { data = JSON.parse(String(r.body || '{}')); } catch { /* leeg */ }
    return { status: r.statusCode, data };
  };
  const R = (n: string) => `/api/owner/hub/tech/ruimtes/${n}`;
  const V = (n: string) => `/api/owner/connector-v2/${n}`;
  const rij = async (vid: string) => (await pool.query('SELECT * FROM app.tech_ruimte_ai WHERE user_id = $1 AND verbinding_id = $2', [uid, vid])).rows[0];
  const journaal = async (actie: string) => Number((await pool.query('SELECT count(*)::int AS n FROM app.audit WHERE owner_id = $1 AND action = $2', [uid, actie])).rows[0].n);
  const clients: string[] = [];
  const koppel = async () => {
    const redirect = 'https://claude.ai/api/mcp/auth_callback';
    const reg = parseJson((await c.registerClient(JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect] }))).body);
    clients.push(reg.client_id);
    const p = pkce();
    const a = await c.authorize({ response_type: 'code', client_id: reg.client_id, redirect_uri: redirect, code_challenge: p.challenge, code_challenge_method: 'S256', state: 'st', resource: agentUrl('claude') });
    const rid = new URL(kopVan(a as never, 'location')).searchParams.get('consent') || '';
    const d = await c.consentDecide(uid, rid, true, null, 'prive', { kanten: ['gebruiker', 'beheer'], sleutels: rechtenModus([], 'alles', ['gebruiker', 'beheer']) });
    const code = 'redirect' in d ? new URL(d.redirect).searchParams.get('code') || '' : '';
    const tok = parseJson((await c.token(form({ grant_type: 'authorization_code', code, code_verifier: p.verifier, client_id: reg.client_id, redirect_uri: redirect }))).body);
    const r = (await pool.query('SELECT id::text AS id FROM app.mcp_oauth_tokens WHERE access_hash = $1', [sha(String(tok?.access_token))])).rows[0];
    return { token: String(tok?.access_token), grantId: String(r?.id ?? '') };
  };
  const rpc = async (token: string, msg: unknown) => { const r = await v2.rpc('claude', `Bearer ${token}`, JSON.stringify(msg)); return parseJson(String(r.body || '')); };
  const laatstGebruikt = async (vid: string) => { for (let i = 0; i < 30; i++) { const x = (await rij(vid))?.laatst_gebruikt_op; if (x) return x; await wacht(100); } return null; };

  // Gedeelde staat vastleggen en in finally terugzetten (zoals ai-delegatie-20261115).
  const vlagVoor = (await pool.query(`SELECT aan, gebruikers FROM app.feature_flags WHERE sleutel = 'tech-ruimtes-v2'`)).rows[0] as { aan: boolean; gebruikers: string[] } | undefined;
  const profVoor = (await pool.query('SELECT 1 FROM app.tech_profielen WHERE user_id = $1', [uid])).rows.length > 0;
  const techVoor = (await pool.query('SELECT id::text AS id FROM app.tech_ruimte_sessies WHERE user_id = $1 AND beeindigd_op IS NULL', [uid])).rows.map((r) => String(r.id));
  const techAlle = (await pool.query('SELECT id::text AS id FROM app.tech_ruimte_sessies WHERE user_id = $1', [uid])).rows.map((r) => String(r.id));
  const siteVoor = (await pool.query(`SELECT id FROM app.records WHERE tbl = 'owner_service_sessions_v1' AND data->>'userId' = $1 AND NOT (data ? 'revokedAt')`, [uid])).rows.map((r) => String(r.id));
  const siteAlle = (await pool.query(`SELECT id FROM app.records WHERE tbl = 'owner_service_sessions_v1' AND data->>'userId' = $1`, [uid])).rows.map((r) => String(r.id));
  const aiVoor = (await pool.query('SELECT * FROM app.tech_ruimte_ai WHERE user_id = $1', [uid])).rows;
  const herstel = async () => {
    await pool.query('DELETE FROM app.tech_ruimte_ai WHERE user_id = $1', [uid]);
    for (const r of aiVoor) { const kol = Object.keys(r); await pool.query(`INSERT INTO app.tech_ruimte_ai (${kol.join(', ')}) VALUES (${kol.map((_, i) => `$${i + 1}`).join(', ')})`, kol.map((x) => r[x])); }
    await pool.query(`DELETE FROM app.records WHERE tbl = 'agent_toegang_modus_v1' AND id LIKE $1`, [`${uid}:%`]);
    await pool.query(`DELETE FROM app.connector_v2_rechten WHERE user_id = $1 AND grant_id IN (SELECT id FROM app.mcp_oauth_tokens WHERE client_id = ANY($2))`, [uid, clients]).catch(() => undefined);
    await pool.query('DELETE FROM app.mcp_oauth_tokens WHERE client_id = ANY($1)', [clients]).catch(() => undefined);
    await pool.query('DELETE FROM app.mcp_oauth_clients WHERE client_id = ANY($1)', [clients]).catch(() => undefined);
    await pool.query(`UPDATE app.tech_ruimte_sessies SET beeindigd_op = now(), beeindigd_reden = 'zelf' WHERE user_id = $1 AND beeindigd_op IS NULL AND NOT (id::text = ANY($2))`, [uid, techAlle]);
    await pool.query('UPDATE app.tech_ruimte_sessies SET beeindigd_op = NULL, beeindigd_reden = NULL WHERE id::text = ANY($1)', [techVoor]);
    await pool.query(`UPDATE app.records SET data = jsonb_set(data, '{revokedAt}', to_jsonb((extract(epoch FROM now()) * 1000)::bigint)) WHERE tbl = 'owner_service_sessions_v1' AND data->>'userId' = $1 AND NOT (id = ANY($2)) AND NOT (data ? 'revokedAt')`, [uid, siteAlle]);
    await pool.query(`UPDATE app.records SET data = data - 'revokedAt' WHERE tbl = 'owner_service_sessions_v1' AND id = ANY($1)`, [siteVoor]);
    if (vlagVoor) await pool.query(`UPDATE app.feature_flags SET aan = $1, gebruikers = $2 WHERE sleutel = 'tech-ruimtes-v2'`, [vlagVoor.aan, vlagVoor.gebruikers]);
    if (!profVoor) await pool.query('DELETE FROM app.tech_profielen WHERE user_id = $1', [uid]).catch(() => undefined);
    k._vlagCacheLeeg();
  };
  await pool.query(`UPDATE app.feature_flags SET aan = true, gebruikers = $1 WHERE sleutel = 'tech-ruimtes-v2'`, [[uid]]); k._vlagCacheLeeg();
  await pool.query('DELETE FROM app.tech_ruimte_ai WHERE user_id = $1', [uid]);
  await pool.query(`UPDATE app.tech_ruimte_sessies SET beeindigd_op = now(), beeindigd_reden = 'zelf' WHERE user_id = $1 AND beeindigd_op IS NULL`, [uid]);
  await pool.query(`UPDATE app.records SET data = jsonb_set(data, '{revokedAt}', to_jsonb((extract(epoch FROM now()) * 1000)::bigint)) WHERE tbl = 'owner_service_sessions_v1' AND data->>'userId' = $1`, [uid]);
  try {
    const sMcp = await sessie('mcp.tarasevych.com', 'mcp'); const tMcp = tab();
    await pool.query('DELETE FROM app.tech_profielen WHERE user_id = $1', [uid]).catch(() => undefined);
    const auditReentry = await Promise.race([
      metVerzoek('POST /api/owner/tech/test-audit-reentry', async () => {
        zetGebruiker(uid, 'mcp', tMcp, sMcp.id);
        return auditToevoegen({ ownerId: uid, actorId: uid, action: 'owner.agent.toegang.reentry_test', type: 'beveiliging', details: {} });
      }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
    check('audit contextVoor: geen deadlock bij herintredende auditToevoegen tijdens contextBron (profielVan)',
      !!auditReentry && typeof auditReentry.seq === 'number' && auditReentry.seq > 0, JSON.stringify(auditReentry));
    const { token, grantId } = await koppel();
    check('opzet: echte OAuth-koppeling van Claude (privé + technisch)', grantId.length === 36 && token.length > 10);

    // --- route toegang-modus: passkey verplicht
    const zonder = await roep(V('toegang-modus'), sMcp, tMcp, { agent: 'claude', modus: 'tot-afmelden', regels: { inactiefMinuten: 60, bijPauze: 'pauzeren', bijAfmelden: 'intrekken' } });
    check('toegang-modus zonder passkey → STEP_UP_REQUIRED, niets opgeslagen', zonder.status === 403 && /STEP_UP/.test(String(zonder.data.error)) && !(await rij('agent:claude')), JSON.stringify(zonder));
    await stapOp(sMcp);

    // --- В1 deel 1: zonder keuze en zonder rij vraagt de site de keuze (modusVereist) — vóór elke wijziging
    const kies = await roep(V('activeer-tech'), sMcp, tMcp, { agent: 'claude', actie: 'alles-aan', verbindingId: grantId, modusVereist: true });
    check('В1: geen keuze en geen rij + modusVereist → 409 TOEGANG_MODUS_KIEZEN, geen delegatie en geen sessie gestart',
      kies.status === 409 && kies.data.error === 'TOEGANG_MODUS_KIEZEN' && !(await rij(grantId)) && !(await rij('agent:claude'))
      && Number((await pool.query('SELECT count(*)::int AS n FROM app.tech_ruimte_sessies WHERE user_id = $1 AND beeindigd_op IS NULL', [uid])).rows[0].n) === 0, JSON.stringify(kies));

    // --- В1 deel 2: regels «бездіяльність: ніколи» bewaren, daarna de knop zonder regels → niets verandert
    const a1 = journaal('owner.agent.toegang.modus');
    const voor = await a1;
    const m1 = await roep(V('toegang-modus'), sMcp, tMcp, { agent: 'claude', verbindingId: grantId, modus: 'tijd', minuten: 240, regels: { inactiefMinuten: null, bijPauze: 'intrekken', bijAfmelden: 'intrekken' } });
    const r1 = await rij(grantId);
    check('toegang-modus met passkey: 200, rij met de gekozen regels, journaal + samenhangende stand van alle timers',
      m1.status === 200 && r1?.inactief_minuten === null && r1?.bij_pauze === 'intrekken' && r1?.termijn === 'tijd' && (await journaal('owner.agent.toegang.modus')) === voor + 1
      && Array.isArray(m1.data.overzicht?.timers) && m1.data.overzicht.timers.length === 5 && m1.data.overzicht.technischNu === true && m1.data.overzicht.huidigeModus === 'tijd', JSON.stringify(m1.data).slice(0, 600));
    const eindVoor = new Date(r1.eind_op).getTime();
    const b1 = await roep(V('activeer-tech'), sMcp, tMcp, { agent: 'claude', actie: 'alles-aan', verbindingId: grantId, naam: 'Claude' });
    const r1b = await rij(grantId);
    check('В1: «Увімкнути технічне делегування» zonder regels verandert inactief_minuten, bij_pauze, termijn en eind_op NIET',
      b1.status === 200 && b1.data.instelling === 'behouden' && r1b.inactief_minuten === null && r1b.bij_pauze === 'intrekken' && r1b.termijn === 'tijd' && new Date(r1b.eind_op).getTime() === eindVoor,
      JSON.stringify({ b1: b1.data, r: { i: r1b.inactief_minuten, p: r1b.bij_pauze, t: r1b.termijn, e: r1b.eind_op } }));
    // ook zonder verbindingId in het verzoek (bijv. na herverbinden): server vindt opgeslagen OAuth-delegatie via mcp_oauth_tokens
    await roep(V('activeer-tech'), sMcp, tMcp, { agent: 'claude', actie: 'delegatie-uit', verbindingId: grantId });
    const b3ZonderVid = await roep(V('activeer-tech'), sMcp, tMcp, { agent: 'claude', actie: 'alles-aan', modusVereist: true });
    const r1d = (await rij(grantId)) ?? (await rij('agent:claude'));
    check('В1: activeer-tech zonder verbindingId vindt bewaarde OAuth-delegatie (behouden, geen 409 en geen 60 min)',
      b3ZonderVid.status === 200 && b3ZonderVid.data.instelling === 'behouden' && r1d?.inactief_minuten === null && r1d?.bij_pauze === 'intrekken',
      JSON.stringify({ b3: b3ZonderVid.data, r: r1d ? { vid: r1d.verbinding_id, i: r1d.inactief_minuten, p: r1d.bij_pauze } : null }));
    // ook na intrekken: dezelfde knop geeft de bewaarde regels terug, niet de standaard
    await roep(V('activeer-tech'), sMcp, tMcp, { agent: 'claude', actie: 'delegatie-uit', verbindingId: grantId });
    const b2 = await roep(V('activeer-tech'), sMcp, tMcp, { agent: 'claude', actie: 'alles-aan', verbindingId: grantId, modusVereist: true });
    const r1c = await rij(grantId);
    check('В1: na «Зняти» zet de knop dezelfde regels terug (geen 60 min)', b2.status === 200 && !r1c.ingetrokken_op && r1c.inactief_minuten === null && r1c.bij_pauze === 'intrekken', JSON.stringify(b2.data));

    // --- В2: privé tools/call en resources/read tellen als activiteit
    await roep(V('toegang-modus'), sMcp, tMcp, { agent: 'claude', verbindingId: grantId, modus: 'tot-afmelden', regels: { inactiefMinuten: 60, bijPauze: 'pauzeren', bijAfmelden: 'intrekken' } });
    await pool.query('UPDATE app.tech_ruimte_ai SET laatst_gebruikt_op = NULL, gezet_op = now() - interval \'10 minutes\' WHERE user_id = $1 AND verbinding_id = $2', [uid, grantId]);
    dk._gebruiktLeeg();
    const who = await rpc(token, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'tonen_mijn_account_claude_ai_tarasevych_com_gebruiker', arguments: {} } });
    const lg1 = await laatstGebruikt(grantId);
    check('В2: приватний tools/call оновлює laatst_gebruikt_op', !!lg1 && !who?.result?.isError, JSON.stringify(who).slice(0, 300));
    await pool.query('UPDATE app.tech_ruimte_ai SET laatst_gebruikt_op = NULL WHERE user_id = $1 AND verbinding_id = $2', [uid, grantId]);
    dk._gebruiktLeeg();
    await rpc(token, { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'mr://kennis/overzicht' } });
    check('В2: resources/read оновлює laatst_gebruikt_op', !!(await laatstGebruikt(grantId)));
    // 61 min na het geven, alleen privé-aanroepen (laatste 11 min geleden) → regel 60 min trekt NIET in
    await pool.query(`UPDATE app.tech_ruimte_ai SET gezet_op = now() - interval '61 minutes', laatst_gebruikt_op = now() - interval '11 minutes' WHERE user_id = $1 AND verbinding_id = $2`, [uid, grantId]);
    await dk.veeg(uid);
    check('В2: через 61 хв лише з приватними викликами делегування з правилом 60 хв НЕ знімається', !(await rij(grantId)).ingetrokken_op && (await k.besluit(uid, { bron: 'mcp', verbindingId: grantId })).ruimte === 'technisch');
    await pool.query(`UPDATE app.tech_ruimte_ai SET gezet_op = now() - interval '61 minutes', laatst_gebruikt_op = NULL WHERE user_id = $1 AND verbinding_id = $2`, [uid, grantId]);
    await dk.veeg(uid);
    check('В2 (tegenproef): 61 хв зовсім без викликів → знято з причиною inactief', (await rij(grantId)).ingetrokken_reden === 'inactief');

    // --- «Без обмежень за часом» + aparte termijn van de agent + technische sessie op «tot afmelden»
    await as.bewaarAgentInstellingen({ userId: uid, ruimte: 'technisch' }, 'claude', { toegangVerlooptOp: new Date(Date.now() + 3600_000).toISOString() });
    const ov0 = (await roep(V('toegang-overzicht'), sMcp, tMcp, { agent: 'claude' })).data.overzicht;
    check('overzicht: een aparte agenttermijn van 1 u is de vroegste timer', !!ov0 && vroegsteEinde(ov0.timers, Date.now())?.soort === 'agent-termijn', JSON.stringify(ov0?.timers).slice(0, 400));
    // sessie eerst op tijd zetten (В3 server: vervangen vanuit zonder klok, in dezelfde rij)
    const rijVoorId = String((await pool.query('SELECT id::text AS id FROM app.tech_ruimte_sessies WHERE user_id = $1 AND beeindigd_op IS NULL', [uid])).rows[0]?.id);
    const bij = await roep(R('verlengen'), sMcp, tMcp, { minuten: 120, soort: 'bijtellen' });
    const verv = await roep(R('verlengen'), sMcp, tMcp, { minuten: 120, soort: 'vervangen' });
    const naVerv = (await pool.query('SELECT id::text AS id, modus FROM app.tech_ruimte_sessies WHERE user_id = $1 AND beeindigd_op IS NULL', [uid])).rows;
    check('В3 server: «Додати час» bij een sessie zonder klok → NIET_OP_TIJD; «Змінити термін» → dezelfde rij, nu op tijd',
      bij.data.error === 'NIET_OP_TIJD' && verv.status === 200 && naVerv.length === 1 && naVerv[0].id === rijVoorId && naVerv[0].modus === 'tijd', JSON.stringify({ bij: bij.data, verv: verv.status, naVerv }));
    const lang = await roep(R('verlengen'), sMcp, tMcp, { minuten: 1440, soort: 'vervangen' });
    check('В3 server: een dag op tijd → duidelijke code DUUR_BOVEN_SESSIEGRENS (geen kale databasefout), sessie blijft', lang.data.error === 'DUUR_BOVEN_SESSIEGRENS'
      && (await pool.query('SELECT count(*)::int AS n FROM app.tech_ruimte_sessies WHERE user_id = $1 AND beeindigd_op IS NULL', [uid])).rows[0].n === 1, JSON.stringify(lang.data));
    const mOnb = await roep(V('toegang-modus'), sMcp, tMcp, { agent: 'claude', verbindingId: grantId, modus: 'onbeperkt', techSessie: 'tot-afmelden', agentTermijn: 'behouden' });
    const rOnb = await rij(grantId);
    const sesNa = (await pool.query('SELECT id::text AS id, modus, eind_op FROM app.tech_ruimte_sessies WHERE user_id = $1 AND beeindigd_op IS NULL', [uid])).rows;
    const instNa = await as.leesAgentInstellingen(uid, 'claude', 'technisch');
    check('«Без обмежень»: delegatie onbepaald zonder inactiviteit, agenttermijn ALTIJD weg, sessie in dezelfde rij op «tot afmelden»',
      mOnb.status === 200 && rOnb.termijn === 'onbepaald' && rOnb.inactief_minuten === null && !rOnb.ingetrokken_op && instNa.toegangVerlooptOp === null
      && sesNa.length === 1 && sesNa[0].id === rijVoorId && sesNa[0].modus === 'tot-site-uitloggen' && sesNa[0].eind_op === null, JSON.stringify({ d: mOnb.data.overzicht?.code, sesNa, inst: instNa.toegangVerlooptOp }));
    check('«Без обмежень»: het paneel zegt «ніколи за часом»', eindeZin(mOnb.data.overzicht.timers, Date.now(), 'uk').startsWith('ніколи за часом') && mOnb.data.overzicht.technischNu === true);
    await pool.query(`UPDATE app.tech_ruimte_ai SET gezet_op = now() - interval '48 hours', laatst_gebruikt_op = NULL WHERE user_id = $1 AND verbinding_id = $2`, [uid, grantId]);
    await dk.veeg(uid);
    check('«Без обмежень»: 48 год без жодного виклику, вхід живий → technisch (beoordeel: toegestaan)', !(await rij(grantId)).ingetrokken_op && (await k.besluit(uid, { bron: 'mcp', verbindingId: grantId })).ruimte === 'technisch');
    // keuze bewaard voor het eerste aanzetten
    check('gekozen modus bewaard (app.records agent_toegang_modus_v1)', (await pool.query(`SELECT data->'keuze'->>'modus' AS m FROM app.records WHERE tbl = 'agent_toegang_modus_v1' AND id = $1`, [`${uid}:claude`])).rows[0]?.m === 'onbeperkt');
    // afmelden overal → regel «afmelden: скинути»
    await pool.query(`UPDATE app.records SET data = jsonb_set(data, '{revokedAt}', to_jsonb((extract(epoch FROM now()) * 1000)::bigint)) WHERE id = $1`, [sMcp.id]);
    await dk.veeg(uid);
    check('«Без обмежень»: na afmelden overal → ingetrokken (account-afgemeld), zoals de regel «вихід: скинути»', (await rij(grantId)).ingetrokken_reden === 'account-afgemeld');
  } finally {
    try {
      await herstel();
      const levend = Number((await pool.query('SELECT count(*)::int AS n FROM app.tech_ruimte_sessies WHERE user_id = $1 AND beeindigd_op IS NULL', [uid])).rows[0].n);
      check('opruimen: sessies, delegaties, gekozen modus en koppelingen zoals vóór de suite',
        levend === techVoor.length && Number((await pool.query('SELECT count(*)::int AS n FROM app.tech_ruimte_ai WHERE user_id = $1', [uid])).rows[0].n) === aiVoor.length
        && Number((await pool.query(`SELECT count(*)::int AS n FROM app.records WHERE tbl = 'agent_toegang_modus_v1' AND id LIKE $1`, [`${uid}:%`])).rows[0].n) === 0);
    } catch (e) { check('opruimen: gedeelde staat teruggezet', false, String((e as Error)?.message)); }
    // Een eigenaar die deze suite zelf aanmaakte, weer weg (app.records_een_eigenaar: één eigenaar per database).
    if (!bestaand) await pool.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [uid]).catch(() => undefined);
  }
  return einde();
}
