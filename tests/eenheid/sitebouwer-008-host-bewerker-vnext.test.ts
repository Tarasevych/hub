// SITEBOUWER-008 (Трек 4) — перевірка HostEditorShell vNext (SB-VNEXT-18 .. SB-VNEXT-22):
// безпечне редагування складених заголовків <h1> і кнопок зі <svg> (React 19 Fiber-safe),
// 5 слотів + каталог секцій vNext без витоку редакторських контролів у режимі відвідувача,
// власні сторінки порталу, каскад бренд-токенів --sb-merk-*, інспектор шарів, ревізії та режим «Очима відвідувача».
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  HOST_SLOT_LABELS,
  HOST_SLOT_VOLGORDE,
  HOST_VNEXT_SECTIE_CATALOGUS,
  maakHostPaginaSleutel,
  maakHostSectieVanCatalogus,
  maakLeegHostOntwerp,
  pasHostElementOverrideToe,
  pasHostThemaEnMerkToe,
  schakelHostOverrideUit,
  telHostWijzigingen,
  updateHostAangepastePagina,
  valideerHostOntwerp,
  verplaatsHostSectieNaarPlaats,
  verwijderHostAangepastePagina,
  voegHostAangepastePaginaToe,
  voegHostSectieToe,
  type HostSiteOntwerp,
} from '../../shared/sitebouwer-host-model';
import { BRAND_KITS, themaVoor } from '../../shared/sitebouwer-sjablonen';
import { geheugenHostOntwerpOpslag, maakPgHostOntwerpOpslag } from '../../backend/sitebouwer-host-opslag';
import { createSiteBouwerHostRoutes } from '../../backend/sitebouwer-host-routes';
import {
  berekenElementSleutel,
  berekenHostThemaCssVariabelen,
  magTekstInlineVervangen,
  pasHostOverridesOpDomToe,
  pasHostThemaToe,
  vindKlikDoelElement,
  wijzigVeiligeTextNodes,
} from '../../src/sitebouwer/HostDomApplicator';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

interface MockText {
  nodeType: 3;
  nodeValue: string | null;
  parentNode: MockEl | null;
}

interface MockEl {
  nodeType: 1;
  tagName: string;
  id: string;
  attributes: Map<string, string>;
  styleObj: Record<string, string>;
  style: Record<string, string>;
  classList: { contains: (c: string) => boolean };
  children: MockEl[];
  childNodes: Array<MockEl | MockText>;
  parentElement: MockEl | null;
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, val: string) => void;
  hasAttribute: (name: string) => boolean;
  removeAttribute: (name: string) => void;
  closest: (sel: string) => MockEl | null;
  appendChild: (n: MockEl | MockText) => void;
  removeChild: (n: MockEl | MockText) => void;
  ownerDocument?: unknown;
}

function maakMockText(tekst: string, parent: MockEl | null = null): MockText {
  return { nodeType: 3, nodeValue: tekst, parentNode: parent };
}

function maakMockEl(
  tag: string,
  children: Array<MockEl | MockText> = [],
  opts: { classes?: string[]; attrs?: Record<string, string>; id?: string } = {},
): MockEl {
  const attrs = new Map<string, string>(Object.entries(opts.attrs || {}));
  const classes = new Set(opts.classes || []);
  const styleProxy: Record<string, string> = {};
  const el: MockEl = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    id: opts.id || '',
    attributes: attrs,
    styleObj: styleProxy,
    style: styleProxy,
    classList: { contains: (c: string) => classes.has(c) },
    children: [],
    childNodes: [],
    parentElement: null,
    getAttribute: (n: string) => {
      if (n === 'style') return attrs.get('style') ?? null;
      return attrs.get(n) ?? null;
    },
    setAttribute: (n: string, v: string) => { attrs.set(n, v); },
    hasAttribute: (n: string) => attrs.has(n),
    removeAttribute: (n: string) => {
      attrs.delete(n);
      if (n === 'style') {
        for (const k of Object.keys(styleProxy)) delete styleProxy[k];
      }
    },
    closest: (sel: string) => {
      const selectors = sel.split(',').map((s) => s.trim());
      let cur: MockEl | null = el;
      while (cur) {
        for (const s of selectors) {
          if (s.startsWith('.') && cur.classList.contains(s.slice(1))) return cur;
          if (s.startsWith('[') && s.endsWith(']') && cur.hasAttribute(s.slice(1, -1))) return cur;
          if (/^[a-z0-9]+$/i.test(s) && cur.tagName.toLowerCase() === s.toLowerCase()) return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    },
    appendChild: (n: MockEl | MockText) => {
      el.childNodes.push(n);
      if (n.nodeType === 1) {
        el.children.push(n);
        n.parentElement = el;
      } else {
        n.parentNode = el;
      }
    },
    removeChild: (n: MockEl | MockText) => {
      el.childNodes = el.childNodes.filter((x) => x !== n);
      if (n.nodeType === 1) el.children = el.children.filter((x) => x !== n);
    },
  };
  for (const ch of children) el.appendChild(ch);
  return el;
}

function leesMockTekst(el: MockEl): string {
  let out = '';
  for (const ch of el.childNodes) {
    if (ch.nodeType === 3) out += ch.nodeValue ?? '';
    else if (ch.nodeType === 1 && ch.tagName !== 'SCRIPT' && ch.tagName !== 'STYLE') out += leesMockTekst(ch);
  }
  return out;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-host-bewerker-vnext');
  const wortel = process.cwd();

  // 1. SB-VNEXT-18: Безпечна заміна тексту в складених заголовках <h1> та кнопках зі <svg>
  const t1 = maakMockText('Керуйте ');
  const brNode = maakMockEl('br');
  const t2 = maakMockText(' ');
  const emText = maakMockText('простором');
  const emNode = maakMockEl('em', [emText]);
  const t3 = maakMockText(' щодня');
  const h1Node = maakMockEl('h1', [t1, brNode, t2, emNode, t3], {
    classes: ['mq-held-titel'],
    attrs: { 'data-sb-sleutel': 'held-kop' },
  });

  const btnSpaceBefore = maakMockText('\n  ');
  const pathNode = maakMockEl('path');
  const svgNode = maakMockEl('svg', [pathNode]);
  const btnSpanText = maakMockText('Зберегти зміни');
  const btnSpanNode = maakMockEl('span', [btnSpanText]);
  const btnNode = maakMockEl('button', [btnSpaceBefore, svgNode, btnSpanNode], {
    attrs: { 'data-sb-sleutel': 'bewaar-knop' },
  });

  const slechteDivKop = maakMockEl('h2', [maakMockEl('div', [maakMockText('Блок')])]);
  const labelMetInput = maakMockEl('label', [maakMockText('Поле'), maakMockEl('input')]);

  check(
    'SB-VNEXT-18: magTekstInlineVervangen дозволяє складений <h1> (з <br>/<em>) і <button> (зі <svg>/<span>), але відхиляє структурні обгортки',
    magTekstInlineVervangen(h1Node as unknown as HTMLElement)
      && magTekstInlineVervangen(btnNode as unknown as HTMLElement)
      && !magTekstInlineVervangen(slechteDivKop as unknown as HTMLElement)
      && !magTekstInlineVervangen(labelMetInput as unknown as HTMLElement),
  );

  const gScope = globalThis as unknown as { document?: unknown; CSS?: unknown };
  const prevDoc = gScope.document;
  const prevCss = gScope.CSS;
  try {
    const selectorMap = new Map<string, MockEl[]>([
      ['[data-sb-sleutel="held-kop"]', [h1Node]],
      ['[data-sb-sleutel="bewaar-knop"]', [btnNode]],
    ]);
    const docStyle = new Map<string, string>();
    gScope.document = {
      body: maakMockEl('body'),
      documentElement: {
        style: {
          getPropertyValue: (k: string) => docStyle.get(k) ?? '',
          setProperty: (k: string, v: string) => { docStyle.set(k, v); },
          removeProperty: (k: string) => { docStyle.delete(k); },
        },
      },
      querySelectorAll: (sel: string) => selectorMap.get(sel) ?? [],
      createTextNode: (t: string) => maakMockText(t),
    };
    gScope.CSS = { escape: (s: string) => s };

    const cleanupDom = pasHostOverridesOpDomToe(
      {
        '[data-sb-sleutel="held-kop"]': {
          sleutel: '[data-sb-sleutel="held-kop"]',
          tekst: 'Мій оновлений заголовок',
          volgorde: 2,
          stijl: { tekstKleur: '#0f766e', x: 12, y: -6, randDiktePx: 0 },
        },
        '[data-sb-sleutel="bewaar-knop"]': {
          sleutel: '[data-sb-sleutel="bewaar-knop"]',
          tekst: 'Опубліковано',
        },
        '[data-sb-sleutel="pauze"]': {
          sleutel: '[data-sb-sleutel="held-kop"]',
          tekst: 'НЕ ПОВИННО ЗАСТОСУВАТИСЬ',
          uitgeschakeld: true,
        },
      },
      'computer',
      true,
    );

    const h1Bijgewerkt = leesMockTekst(h1Node) === 'Мій оновлений заголовок';
    const btnBijgewerkt = leesMockTekst(btnNode) === 'Опубліковано';
    const elementenBehouden = h1Node.children[0] === brNode
      && h1Node.children[1] === emNode
      && btnNode.children[0] === svgNode
      && btnNode.children[1] === btnSpanNode
      && svgNode.children[0] === pathNode;
    const stijlenToegepast = h1Node.style.color === '#0f766e'
      && h1Node.style.order === '2'
      && h1Node.style.transform === 'translate(12px, -6px)'
      && h1Node.style.border === 'none';

    check(
      'SB-VNEXT-18: pasHostOverridesOpDomToe оновлює видимий текст складених <h1> та <button> зі збереженням ідентичності Element-вузлів React',
      h1Bijgewerkt && btnBijgewerkt && elementenBehouden && stijlenToegepast,
      `h1="${leesMockTekst(h1Node)}", btn="${leesMockTekst(btnNode)}"`,
    );

    cleanupDom();
    const h1Hersteld = leesMockTekst(h1Node) === 'Керуйте  простором щодня'
      && t1.nodeValue === 'Керуйте '
      && t2.nodeValue === ' '
      && emText.nodeValue === 'простором'
      && t3.nodeValue === ' щодня';
    const btnHersteld = btnSpaceBefore.nodeValue === '\n  ' && btnSpanText.nodeValue === 'Зберегти зміни';
    check(
      'SB-VNEXT-18: cleanup() на 100% точно відновлює початкові nodeValue кожного Text-вузла та зберігає елементи',
      h1Hersteld && btnHersteld && elementenBehouden,
    );

    // Окрема перевірка wijzigVeiligeTextNodes та vindKlikDoelElement
    const losHerstel = wijzigVeiligeTextNodes(h1Node as unknown as Element, 'Тимчасовий текст');
    const naLosWijzig = leesMockTekst(h1Node) === 'Тимчасовий текст' && h1Node.children[1] === emNode;
    losHerstel();
    const naLosHerstel = t1.nodeValue === 'Керуйте ' && emText.nodeValue === 'простором';
    const klikVanPath = vindKlikDoelElement(pathNode as unknown as Element);
    check(
      'SB-VNEXT-18: wijzigVeiligeTextNodes і vindKlikDoelElement (клік по <path> обирає <button>) працюють точно',
      naLosWijzig && naLosHerstel && (klikVanPath as unknown as MockEl) === btnNode,
    );

    // 2. SB-VNEXT-19: підтримка всіх служб (paginaSleutel), якорів .canonical-sidebar та ізоляції .sb-host-pagina-kern
    const contentWrap = maakMockEl('div', [], { classes: ['canonical-content'] });
    const slotSibling = maakMockEl('div', [], { classes: ['sb-host-slot'] });
    const kernWrap = maakMockEl('div', [], { classes: ['sb-host-pagina-kern'] });
    const innerH1 = maakMockEl('h1', [maakMockText('Робочий стіл')]);
    kernWrap.appendChild(innerH1);
    contentWrap.appendChild(slotSibling);
    contentWrap.appendChild(kernWrap);
    const kernSleutelVoor = berekenElementSleutel(innerH1 as unknown as HTMLElement);
    contentWrap.appendChild(maakMockEl('div', [], { classes: ['sb-host-el-balk'] }));
    const kernSleutelNa = berekenElementSleutel(innerH1 as unknown as HTMLElement);

    const sidebarContainer = maakMockEl('aside', [], { classes: ['canonical-sidebar'] });
    const navBtn = maakMockEl('button', [maakMockText('Нотатки')]);
    sidebarContainer.appendChild(navBtn);
    const sidebarSleutel = berekenElementSleutel(navBtn as unknown as HTMLElement);
    const sleutelMail = maakHostPaginaSleutel('mail', 'inbox');
    const sleutelAi = maakHostPaginaSleutel('ai', 'workspace');
    const sleutelAdmin = maakHostPaginaSleutel('admin', 'audit');
    check(
      'SB-VNEXT-19: maakHostPaginaSleutel і berekenElementSleutel підтримують усі служби, .canonical-sidebar і .sb-host-pagina-kern',
      sleutelMail === 'mail:inbox'
        && sleutelAi === 'ai:workspace'
        && sleutelAdmin === 'admin:audit'
        && kernSleutelVoor === '.sb-host-pagina-kern > h1'
        && kernSleutelNa === kernSleutelVoor
        && sidebarSleutel.startsWith('.canonical-sidebar > button'),
    );

    // 3. SB-VNEXT-21: каскадне застосування глобальних змінних теми і --sb-merk-*
    const leegVars = berekenHostThemaCssVariabelen({});
    const themaKit = BRAND_KITS[1];
    const vars = berekenHostThemaCssVariabelen(themaKit);
    const cleanupThema = pasHostThemaToe(themaKit);
    const docZetCheck = docStyle.get('--accent') === themaKit.primair
      && docStyle.get('--bg') === themaKit.achtergrond
      && docStyle.get('--panel') === themaKit.oppervlak
      && docStyle.get('--text') === themaKit.tekst
      && docStyle.get('--radius') === `${themaKit.straalPx}px`
      && docStyle.get('--sb-merk-primair-1') === themaKit.primair
      && Boolean(docStyle.get('--sb-merk-afgeleid-licht'))
      && Boolean(docStyle.get('--sb-merk-h1-grootte'));
    cleanupThema();
    check(
      'SB-VNEXT-21: pasHostThemaToe не перетирає порожню тему, каскадує --bg..--font-sans + --sb-merk-* і чисто відновлює DOM',
      Object.keys(leegVars).length === 0
        && Object.keys(vars).length >= 30
        && docZetCheck
        && docStyle.size === 0,
    );
  } finally {
    gScope.document = prevDoc;
    gScope.CSS = prevCss;
  }

  // 4. SB-VNEXT-20: 5 слотів вставки, каталог секцій vNext і переміщення між слотами
  let ontwerp: HostSiteOntwerp = maakLeegHostOntwerp();
  for (const pl of HOST_SLOT_VOLGORDE) {
    const sec = maakHostSectieVanCatalogus(
      pl === 'onder-held' ? 'blog-overzicht' : pl === 'boven-inhoud' ? 'aanbod-vitrine' : 'faq-accordeon',
      'uk',
      themaVoor('harmony-warm'),
    );
    ontwerp = voegHostSectieToe(ontwerp, 'hub:overview', pl, sec);
  }
  const eersteSecId = ontwerp.paginas['hub:overview'].secties.find((s) => s.plaats === 'boven-held')!.sectie.id;
  ontwerp = verplaatsHostSectieNaarPlaats(ontwerp, 'hub:overview', eersteSecId, 'voet');
  const verplaatstNaarVoet = ontwerp.paginas['hub:overview'].secties.find((s) => s.sectie.id === eersteSecId)?.plaats === 'voet';
  check(
    'SB-VNEXT-20: Усі 5 слотів HOST_SLOT_LABELS, каталог HOST_VNEXT_SECTIE_CATALOGUS (20+ секцій) і переміщення між слотами валідні',
    HOST_SLOT_VOLGORDE.length === 5
      && Object.keys(HOST_SLOT_LABELS).length === 5
      && HOST_VNEXT_SECTIE_CATALOGUS.length >= 21
      && verplaatstNaarVoet
      && valideerHostOntwerp(ontwerp).ok,
  );

  // 5. SB-VNEXT-21 + SB-VNEXT-22: Власні сторінки, бренд-система, інспектор шарів та серверні маршрути
  const pRes = voegHostAangepastePaginaToe(ontwerp, {
    titel: 'Послуги команди',
    sjabloonId: 'blog',
    taal: 'uk',
    seoBeschrijving: 'Опис послуг',
  });
  ontwerp = pRes.ontwerp;
  ontwerp = updateHostAangepastePagina(ontwerp, pRes.pagina.id, { titel: 'Послуги vNext', pad: '/poslugy-vnext' });
  ontwerp = pasHostThemaEnMerkToe(ontwerp, { primair: '#0f766e', straalPx: 16 });
  ontwerp = pasHostElementOverrideToe(ontwerp, 'crm:klanten', {
    sleutel: '.crm-held h1',
    label: 'h1 · Клієнти',
    tekst: 'Наші партнери',
    stijl: { x: 8, y: 4 },
  });
  ontwerp = schakelHostOverrideUit(ontwerp, 'crm:klanten', '.crm-held h1', true);
  const stats = telHostWijzigingen(ontwerp);
  const chkNaAlles = valideerHostOntwerp(ontwerp);
  const zonderPag = verwijderHostAangepastePagina(ontwerp, pRes.pagina.id);
  check(
    'SB-VNEXT-21/22: Власні сторінки порталу, pasHostThemaEnMerkToe, schakelHostOverrideUit і telHostWijzigingen працюють чисто',
    chkNaAlles.ok
      && Boolean(ontwerp.merkSysteem?.palet.primair1 === '#0f766e')
      && stats.uitgeschakeld === 1
      && stats.aangepastePaginas === 1
      && zonderPag.aangepastePaginas.length === 0,
    chkNaAlles.fouten.join(', '),
  );

  // Перевірка серверного сховища (послідовні збереження -> ревізії!) і нових маршрутів vNext
  const mem = geheugenHostOntwerpOpslag();
  const s1 = await mem.bewaarConcept({ doc: ontwerp, verwachteVersie: 1, auteurId: 'u-owner' });
  const s2 = await mem.bewaarConcept({ doc: { ...s1.concept, thema: { primair: '#1d4ed8' } }, verwachteVersie: 2, auteurId: 'u-owner' });
  const revs = await mem.lijstRevisies!();
  check(
    'SB-VNEXT-22: Кожне послідовне збереження чернетки записує ревізію (виправлено баг % 5 === 0) й зберігає merkSysteem',
    Boolean(s1.revisie) && Boolean(s2.revisie) && revs.length >= 2 && s1.concept.merkSysteem?.palet.primair1 === '#0f766e',
  );

  // Перевірка маршрутів createSiteBouwerHostRoutes: /pagina/maken та /revisies
  const mem2 = geheugenHostOntwerpOpslag();
  const routes = createSiteBouwerHostRoutes({
    requireSession: async () => ({ user: { id: 'u-owner', role: 'owner' } }),
    vlagAan: async () => true,
    vlagPubliekAan: async () => true,
    magBewerkenFn: async (u) => u.role === 'owner',
    opslag: mem2,
    auditFn: async () => undefined,
    rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
  });
  const maakPagRes = await routes['POST /api/owner/sitebouwer/host/pagina/maken'][0]({
    event: {},
    body: { titel: 'Про нас vNext', sjabloonId: 'contact', taal: 'uk' },
  });
  const maakPagData = JSON.parse(maakPagRes.body);
  const revsRouteRes = await routes['POST /api/owner/sitebouwer/host/revisies'][0]({ event: {}, body: {} });
  const revsRouteData = JSON.parse(revsRouteRes.body);
  check(
    'SB-VNEXT-21/22: Маршрути /host/pagina/maken і /host/revisies працюють з перевіркою доступу та версіонування',
    maakPagRes.statusCode === 200
      && Boolean(maakPagData.pagina?.id)
      && maakPagData.concept.aangepastePaginas.length === 1
      && revsRouteRes.statusCode === 200
      && Array.isArray(revsRouteData.revisies) && revsRouteData.revisies.length >= 1,
  );

  // Перевірка SQL normaliseerDoc зі збереженням merkSysteem
  const pgRowId = randomUUID();
  let pgRow: { id: string; omgeving_sleutel: string; concept_json: unknown; gepubliceerd_json: unknown; status: string; versie: number } | null = null;
  const pgOps = maakPgHostOntwerpOpslag(() => ({
    query: async (sql: string, params: unknown[] = []) => {
      if (/SELECT id, omgeving_sleutel/i.test(sql) || /SELECT id, concept_json/i.test(sql)) return { rows: pgRow ? [pgRow] : [], rowCount: pgRow ? 1 : 0 };
      if (/INSERT INTO app\.sitebouwer_host_ontwerpen/i.test(sql)) {
        pgRow = { id: pgRowId, omgeving_sleutel: String(params[0]), concept_json: JSON.parse(String(params[1])), gepubliceerd_json: null, status: 'concept', versie: 1 };
        return { rows: [pgRow], rowCount: 1 };
      }
      if (/UPDATE app\.sitebouwer_host_ontwerpen/i.test(sql)) {
        pgRow = { ...pgRow!, concept_json: JSON.parse(String(params[1])), versie: pgRow!.versie + 1 };
        return { rows: [pgRow], rowCount: 1 };
      }
      if (/INSERT INTO app\.sitebouwer_host_revisies/i.test(sql)) {
        return { rows: [{ id: randomUUID(), ontwerp_id: pgRowId, bron: 'handmatig', omschrijving: 'ok', auteur_id: 'u-owner', aangemaakt_op: new Date().toISOString() }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  }));
  const pgInit = await pgOps.laadActief();
  const pgSaved = await pgOps.bewaarConcept({ doc: pasHostThemaEnMerkToe(pgInit.concept, { primair: '#15803d' }), verwachteVersie: 1, auteurId: 'u-owner' });
  check(
    'SB-VNEXT-21: maakPgHostOntwerpOpslag зберігає й відновлює merkSysteem та створює ревізію без % 5',
    Boolean(pgSaved.revisie) && pgSaved.concept.merkSysteem?.palet.primair1 === '#15803d',
  );

  // 6. Контракти чистоти UI/CSS/Shared/Мовного закону по всіх файлах Треку 4
  const hostEditorSrc = readFileSync(join(wortel, 'src/sitebouwer/HostBewerkerSchil.tsx'), 'utf8');
  const hostSlotSrc = readFileSync(join(wortel, 'src/sitebouwer/HostSectieSlot.tsx'), 'utf8');
  const sharedHostSrc = readFileSync(join(wortel, 'shared/sitebouwer-host-model.ts'), 'utf8');
  const sharedVerboden = /\bfrom\s+['"]node:|\bwindow\.|\bdocument\.|\.at\(|\.replaceAll\(|from\s+['"][^'"]*vlaggen['"]/.test(sharedHostSrc);

  const bezoekersModusGecontroleerd = hostEditorSrc.includes("data-sb-bezoeker-modus")
    && hostEditorSrc.includes("data-sb-host-ui='bezoeker-toggle'")
    && hostEditorSrc.includes("data-sb-host-ui='stijl-accordeon'")
    && hostSlotSrc.includes("bewerkModus ? `sb-sectie sb-host-sectie")
    && hostSlotSrc.includes("'sb-host-el-pub'");

  const aantalNumVelden = hostEditorSrc.split("type='number'").length - 1;

  check(
    'SB-VNEXT-19/20/22: HostEditorShell має 6-акордеонні швидкі стилі, режим «Очима відвідувача», чистий рендер відвідувача й рівно 5 type=number (сумісно з 007)',
    bezoekersModusGecontroleerd && aantalNumVelden === 5,
    `aantalNumVelden=${aantalNumVelden}`,
  );
  check(
    'shared/sitebouwer-host-model.ts дотримується чистоти модуля (без node:*, DOM, .at, .replaceAll, vlaggen)',
    !sharedVerboden,
  );

  const checkBestanden = [
    'shared/sitebouwer-host-model.ts',
    'backend/sitebouwer-host-opslag.ts',
    'backend/sitebouwer-host-routes.ts',
    'src/sitebouwer/HostDomApplicator.ts',
    'src/sitebouwer/HostSectieSlot.tsx',
    'src/sitebouwer/HostBewerkerSchil.tsx',
    'tests/eenheid/sitebouwer-008-host-bewerker-vnext.test.ts',
  ];
  let heeftRu = false;
  let heeftVerbodenCss = false;
  for (const rel of checkBestanden) {
    const txt = readFileSync(join(wortel, rel), 'utf8');
    if (RU_LETTERS.test(txt)) heeftRu = true;
    if (rel.startsWith('src/sitebouwer/') && (/!important/i.test(txt) || /position:\s*fixed/i.test(txt) || /zoom\s*:/i.test(txt))) {
      heeftVerbodenCss = true;
    }
  }
  check('Жодної російської літери та заборонених CSS-правил (!important, position: fixed, zoom:) у всіх файлах Треку 4', !heeftRu && !heeftVerbodenCss);

  return einde();
}
