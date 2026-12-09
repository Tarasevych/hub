// SITEBOUWER-001 (Етап 3) — відкритий реєстр інструментів ШІ (на кшталт Wix App Tools / AI Skills, але без vendor lock-in)
// та генератор відкритого файлу SKILL.md для будь-якого зовнішнього ШІ-асистента.
// Pure module (без серверних Node-модулів, без DOM, без Array.prototype.at / String.prototype.replaceAll).
import type { BouwerTaal, SiteDocument } from './sitebouwer-model';

export interface JsonSchemaObject {
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required?: readonly string[];
  additionalProperties?: boolean;
}

export interface SiteBouwerAiHulpmiddel {
  methodName: string;
  displayName: { uk: string; nl: string };
  description: string;
  categorie: 'site' | 'inhoud' | 'audit' | 'publicatie' | 'domein' | 'werkblad';
  endpoint: string;
  activated: boolean;
  veiligheidsKlasse: 'lezen' | 'schrijven' | 'publiceren';
  requestSchema: JsonSchemaObject;
  responseSchema: JsonSchemaObject;
}

/**
 * Відкриті типізовані схеми інструментів SiteBouwer (сумісні з концепцією APP_TOOLS та MCP/OpenAI/Claude tool-use).
 * Будь-який локальний або хмарний асистент може викликати їх через авторизований міст Mijn Ruimte.
 */
export const SITEBOUWER_AI_HULPMIDDELEN: readonly SiteBouwerAiHulpmiddel[] = [
  {
    methodName: 'create-site',
    displayName: { uk: 'Створити сайт із шаблону', nl: 'Nieuwe site aanmaken' },
    description:
      'Creates a new bilingual SiteBouwer website from a starter template (leeg, zakelijk, portfolio, or product) and brand kit. ' +
      'Use this tool when the owner asks to start a new site, landing page, or portfolio. Requires a title and optional template/brand identifiers.',
    categorie: 'site',
    endpoint: '/api/owner/sitebouwer/site/maken',
    activated: true,
    veiligheidsKlasse: 'schrijven',
    requestSchema: {
      type: 'object',
      properties: {
        titel: { type: 'string', description: 'Human-readable title of the new site' },
        slug: { type: 'string', description: 'Optional lowercase URL slug (3-48 chars)' },
        sjabloonId: { type: 'string', enum: ['leeg', 'zakelijk', 'portfolio', 'product'] },
        merkId: { type: 'string', description: 'Brand kit id such as harmony-warm or oceaan-ruimte' },
        taal: { type: 'string', enum: ['uk', 'nl'] },
      },
      required: ['titel'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        doc: { type: 'object', description: 'Full canonical SiteDocument with site metadata and pages' },
      },
    },
  },
  {
    methodName: 'update-site-meta',
    displayName: { uk: 'Оновити метадані й бренд сайту', nl: 'Sitemeta en merk bijwerken' },
    description:
      'Updates site-level metadata including title, description, slug, language, and brand theme tokens using optimistic version locking (409 on conflict). ' +
      'Use this tool when renaming a site or switching brand colors and typography. Requires siteId and verwachteVersie.',
    categorie: 'site',
    endpoint: '/api/owner/sitebouwer/site/bewaren',
    activated: true,
    veiligheidsKlasse: 'schrijven',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        verwachteVersie: { type: 'number', minimum: 1 },
        titel: { type: 'string' },
        beschrijving: { type: 'string' },
        slug: { type: 'string' },
        taal: { type: 'string', enum: ['uk', 'nl'] },
        thema: { type: 'object', description: 'Partial or complete SiteThemaTokens object' },
      },
      required: ['siteId', 'verwachteVersie'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        site: { type: 'object' },
      },
    },
  },
  {
    methodName: 'patch-page-sections',
    displayName: { uk: 'Змінити секції сторінки або застосувати ШІ-патч', nl: 'Paginasecties bijwerken' },
    description:
      'Saves updated page sections, path, title, and SEO metadata, or generates a safe previewable AI patch before committing. ' +
      'Use this tool whenever adding sections, rewriting headings/buttons, or updating layout properties. Requires siteId, paginaId, verwachteVersie, and secties.',
    categorie: 'inhoud',
    endpoint: '/api/owner/sitebouwer/pagina/bewaren',
    activated: true,
    veiligheidsKlasse: 'schrijven',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        paginaId: { type: 'string' },
        verwachteVersie: { type: 'number', minimum: 1 },
        titel: { type: 'string' },
        pad: { type: 'string' },
        seo: { type: 'object' },
        secties: { type: 'array', items: { type: 'object' } },
        bron: { type: 'string', enum: ['handmatig', 'ai'] },
      },
      required: ['siteId', 'paginaId', 'verwachteVersie', 'secties'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        pagina: { type: 'object' },
        revisie: { type: 'object' },
      },
    },
  },
  {
    methodName: 'seed-cms-data',
    displayName: { uk: 'Заповнити структурований контент (CMS-блоки)', nl: 'Gestructureerde inhoud vullen' },
    description:
      'Populates structured gallery, pricing, testimonial, or FAQ card collections inside a page section with validated safe URLs and bilingual copy. ' +
      'Use this tool when seeding demo products, services, portfolio entries, or FAQ lists on a page. Requires siteId, paginaId, sectieId, and items.',
    categorie: 'inhoud',
    endpoint: '/api/owner/sitebouwer/pagina/bewaren',
    activated: true,
    veiligheidsKlasse: 'schrijven',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        paginaId: { type: 'string' },
        sectieId: { type: 'string' },
        verwachteVersie: { type: 'number', minimum: 1 },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              titel: { type: 'string' },
              tekst: { type: 'string' },
              src: { type: 'string' },
              prijs: { type: 'string' },
            },
            required: ['titel'],
          },
        },
      },
      required: ['siteId', 'paginaId', 'sectieId', 'verwachteVersie', 'items'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        pagina: { type: 'object' },
      },
    },
  },
  {
    methodName: 'configure-contact-form',
    displayName: { uk: 'Налаштувати контактну форму', nl: 'Contactformulier configureren' },
    description:
      'Configures or updates form fields (text, email, tel, textarea), required flags, and submit button text on a SiteBouwer formulier element. ' +
      'Use this tool when the owner wants to add phone/message fields or localize a lead form. Requires siteId, paginaId, elementId, and velden.',
    categorie: 'inhoud',
    endpoint: '/api/owner/sitebouwer/pagina/bewaren',
    activated: true,
    veiligheidsKlasse: 'schrijven',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        paginaId: { type: 'string' },
        elementId: { type: 'string' },
        verwachteVersie: { type: 'number', minimum: 1 },
        titel: { type: 'string' },
        knopTekst: { type: 'string' },
        velden: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              type: { type: 'string', enum: ['text', 'email', 'tel', 'textarea'] },
              verplicht: { type: 'boolean' },
            },
            required: ['id', 'label', 'type'],
          },
        },
      },
      required: ['siteId', 'paginaId', 'elementId', 'verwachteVersie', 'velden'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        pagina: { type: 'object' },
      },
    },
  },
  {
    methodName: 'run-wcag-seo-audit',
    displayName: { uk: 'Запустити аудит WCAG + SEO «До / Після»', nl: 'WCAG- en SEO-audit uitvoeren' },
    description:
      'Analyzes a SiteBouwer page for WCAG 2.2 contrast/touch-target compliance and generates Wix-style Before/After SEO fixes (title, description, alt texts, H1-H6 hierarchy). ' +
      'Use this tool before publishing or when asked to optimize search rankings and accessibility. Requires siteId and paginaId.',
    categorie: 'audit',
    endpoint: '/api/owner/sitebouwer/vitrine/seo/optimaliseren',
    activated: true,
    veiligheidsKlasse: 'lezen',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        paginaId: { type: 'string' },
        taal: { type: 'string', enum: ['uk', 'nl'] },
        toepassen: { type: 'boolean', description: 'When true, applies all generated Before/After fixes cleanly' },
      },
      required: ['siteId', 'paginaId'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        voorstellen: { type: 'array', items: { type: 'object' } },
        pagina: { type: 'object' },
      },
    },
  },
  {
    methodName: 'manage-redirects-domain',
    displayName: { uk: 'Налаштувати перенаправлення і домен (vitrine)', nl: 'Omleidingen en domein beheren' },
    description:
      'Configures 301/302 URL redirects (rejecting self-loops and chains) and binds custom domains (DOMEIN-001 vitrine) to the published site. ' +
      'Use this tool when migrating old URLs or connecting a custom domain. Requires siteId and either redirect or domeinHost.',
    categorie: 'domein',
    endpoint: '/api/owner/sitebouwer/vitrine/overzicht',
    activated: true,
    veiligheidsKlasse: 'schrijven',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        actie: { type: 'string', enum: ['overzicht', 'redirect-opslaan', 'redirect-verwijderen', 'domein-koppelen', 'domein-ontkoppelen'] },
        vanPad: { type: 'string' },
        naarPad: { type: 'string' },
        statusCode: { type: 'number', enum: [301, 302] },
        domeinHost: { type: 'string' },
        isPrimair: { type: 'boolean' },
      },
      required: ['siteId', 'actie'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        redirects: { type: 'array', items: { type: 'object' } },
        domeinen: { type: 'array', items: { type: 'object' } },
      },
    },
  },
  {
    methodName: 'bridge-werkblad-v3',
    displayName: { uk: 'Міст із Werkblad v3 (відправка / імпорт блоку)', nl: 'Brug met Werkblad v3' },
    description:
      'Converts a SiteBouwer section into a strictly validated Werkblad v3 BlokInhoud container or imports a Werkblad v3 BlokInhoud back into a SiteSectie. ' +
      'Use this tool when reusing workspace dashboards or shortcuts inside a website and vice versa. Requires either sectie or blok.',
    categorie: 'werkblad',
    endpoint: '/api/owner/sitebouwer/werkblad/sectie-sturen',
    activated: true,
    veiligheidsKlasse: 'schrijven',
    requestSchema: {
      type: 'object',
      properties: {
        richting: { type: 'string', enum: ['sturen', 'importeren'] },
        sectie: { type: 'object' },
        blok: { type: 'object' },
        taal: { type: 'string', enum: ['uk', 'nl'] },
      },
      required: ['richting'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        blok: { type: 'object' },
        sectie: { type: 'object' },
      },
    },
  },
  {
    methodName: 'publish-site',
    displayName: { uk: 'Опублікувати незмінний випуск сайту', nl: 'Sitepublicatie vastleggen' },
    description:
      'Validates the entire SiteDocument and creates an immutable publication revision served under /s/<slug> and any connected vitrine custom domains. ' +
      'Use this tool only when the owner explicitly asks to publish live changes. Requires siteId.',
    categorie: 'publicatie',
    endpoint: '/api/owner/sitebouwer/site/publiceren',
    activated: true,
    veiligheidsKlasse: 'publiceren',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        omschrijving: { type: 'string', description: 'Optional release note' },
      },
      required: ['siteId'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        publiekeUrl: { type: 'string' },
        revisie: { type: 'object' },
      },
    },
  },
  {
    methodName: 'export-static-zip',
    displayName: { uk: 'Експортувати автономний статичний ZIP', nl: 'Zelfstandig statisch ZIP exporteren' },
    description:
      'Compiles the SiteDocument into deterministic static HTML, CSS, robots.txt, sitemap.xml, and open project.sitebouwer.json packaged inside a portable ZIP archive. ' +
      'Use this tool when the owner wants to back up, self-host, or migrate the website with zero vendor lock-in.',
    categorie: 'publicatie',
    endpoint: 'client:maakSiteZip',
    activated: true,
    veiligheidsKlasse: 'lezen',
    requestSchema: {
      type: 'object',
      properties: {
        siteId: { type: 'string' },
        basisPad: { type: 'string', description: 'Optional base path prefix for static asset links' },
      },
      required: ['siteId'],
      additionalProperties: false,
    },
    responseSchema: {
      type: 'object',
      properties: {
        bestanden: { type: 'array', items: { type: 'string' } },
        formaat: { type: 'string', enum: ['application/zip'] },
      },
    },
  },
];

/**
 * Генерує відкритий самодостатній SKILL.md для сайту власника:
 * будь-який зовнішній ШІ-асистент може керувати сайтом через відкриті маршрути без прив’язки до Wix.
 */
export function genereerSiteBouwerSkillMd(
  doc: SiteDocument,
  taal: BouwerTaal = doc.site.taal,
  opties: { publiekeUrl?: string; domeinHosts?: readonly string[] } = {},
): string {
  const uk = taal === 'uk';
  const publiekeUrl = opties.publiekeUrl || `/s/${doc.site.slug}`;
  const domeinen = opties.domeinHosts?.length ? opties.domeinHosts.join(', ') : (uk ? '(власний домен ще не прив’язано)' : '(nog geen eigen domein gekoppeld)');

  const paginasTabel = doc.paginas
    .map((p) => `| \`${p.id}\` | \`${p.pad}\` | ${p.titel.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|')} | v${p.versie} | ${p.secties.length} |`)
    .join('\n');

  const toolsTabel = SITEBOUWER_AI_HULPMIDDELEN
    .map((t) => `| \`${t.methodName}\` | ${t.displayName[taal]} | \`${t.endpoint}\` | \`${t.veiligheidsKlasse}\` |`)
    .join('\n');

  const toolSchemas = SITEBOUWER_AI_HULPMIDDELEN
    .map((t) => [
      `### \`${t.methodName}\` — ${t.displayName[taal]}`,
      '',
      t.description,
      '',
      `- **Endpoint:** \`${t.endpoint.startsWith('client:') ? t.endpoint : `POST ${t.endpoint}`}\``,
      `- **Activated:** \`${t.activated}\``,
      '',
      '```json',
      JSON.stringify({ requestSchema: t.requestSchema, responseSchema: t.responseSchema }, null, 2),
      '```',
    ].join('\n'))
    .join('\n\n');

  const veiligeYamlTitel = doc.site.titel.replace(/[\r\n\\]+/g, ' ').replace(/"/g, "'").trim();

  if (uk) {
    return [
      '---',
      `name: sitebouwer-${doc.site.slug}`,
      `description: "Відкрита навичка керування сайтом «${veiligeYamlTitel}» (${doc.site.slug}) у Mijn Ruimte SiteBouwer без прив’язки до сторонніх хмар."`,
      'license: open-self-hosted',
      'compatibility: Mijn Ruimte SiteBouwer v1+ / MCP / Open Agent Tools',
      '---',
      '',
      `# SiteBouwer Open Skill — ${veiligeYamlTitel}`,
      '',
      'Цей файл описує відкриту структуру сайту, доступні маршрути API та типізовані схеми інструментів (`SITEBOUWER_AI_HULPMIDDELEN`), щоб будь-який сумісний ШІ-асистент міг редагувати, перевіряти й експортувати сайт без vendor lock-in.',
      '',
      '## Контекст сайту',
      `- **ID сайту:** \`${doc.site.id}\``,
      `- **Slug:** \`${doc.site.slug}\``,
      `- **Мова:** \`${doc.site.taal}\``,
      `- **Статус:** \`${doc.site.status}\` (версія \`${doc.site.versie}\`)`,
      `- **Вітрина:** \`${publiekeUrl}\``,
      `- **Власні домени:** ${domeinen}`,
      `- **Активна тема:** \`${doc.site.thema.merkId}\` (основний колір \`${doc.site.thema.primair}\`, тло \`${doc.site.thema.achtergrond}\`)`,
      '',
      '## Сторінки сайту',
      '| ID сторінки | Шлях | Назва | Версія | Секцій |',
      '|---|---|---|---|---|',
      paginasTabel,
      '',
      '## Правила безпеки та якості',
      '1. **Ізоляція даних:** усі серверні операції виконуються під контролем `(user_id, ruimte)` і FORCE RLS; публічна вітрина (`VITRINE_CSP`) не містить жодних реп’яшків порталу.',
      '2. **Оптимістичне блокування:** перед збереженням передавайте актуальну `verwachteVersie` (конфлікт повертає `409 SITEBOUWER_VEROUDERD`).',
      '3. **Незалежність від платформи:** сайт у будь-який момент компілюється у статичні HTML/CSS/XML/JSON та автономний ZIP-архів (`project.sitebouwer.json`).',
      '4. **Перенаправлення та SEO:** завжди перевіряйте 301/302-правила на петлі й ланцюжки, а також запускайте `run-wcag-seo-audit` перед публікацією.',
      '',
      '## Каталог відкритих інструментів',
      '| Метод | Призначення | Маршрут | Клас |',
      '|---|---|---|---|',
      toolsTabel,
      '',
      '## JSON-схеми інструментів',
      toolSchemas,
      '',
    ].join('\n');
  }

  return [
    '---',
    `name: sitebouwer-${doc.site.slug}`,
    `description: "Open vaardigheid voor het beheren van website «${veiligeYamlTitel}» (${doc.site.slug}) in Mijn Ruimte SiteBouwer zonder vendor lock-in."`,
    'license: open-self-hosted',
    'compatibility: Mijn Ruimte SiteBouwer v1+ / MCP / Open Agent Tools',
    '---',
    '',
    `# SiteBouwer Open Skill — ${doc.site.titel}`,
    '',
    'Dit bestand beschrijft de open sitestructuur, API-routes en getypeerde hulpmiddelschema’s (`SITEBOUWER_AI_HULPMIDDELEN`), zodat elke externe AI-assistent de site kan beheren en exporteren zonder vendor lock-in.',
    '',
    '## Sitecontext',
    `- **Site-ID:** \`${doc.site.id}\``,
    `- **Slug:** \`${doc.site.slug}\``,
    `- **Taal:** \`${doc.site.taal}\``,
    `- **Status:** \`${doc.site.status}\` (versie \`${doc.site.versie}\`)`,
    `- **Etalage:** \`${publiekeUrl}\``,
    `- **Eigen domeinen:** ${domeinen}`,
    `- **Actief thema:** \`${doc.site.thema.merkId}\` (primair \`${doc.site.thema.primair}\`, achtergrond \`${doc.site.thema.achtergrond}\`)`,
    '',
    '## Pagina’s',
    '| Pagina-ID | Pad | Titel | Versie | Secties |',
    '|---|---|---|---|---|',
    paginasTabel,
    '',
    '## Veiligheids- en kwaliteitsregels',
    '1. **Gegevensscheiding:** alle serveraanroepen lopen onder `(user_id, ruimte)` en FORCE RLS; de publieke etalage (`VITRINE_CSP`) bevat geen portaalcookies.',
    '2. **Optimistische vergrendeling:** geef altijd de huidige `verwachteVersie` mee (`409 SITEBOUWER_VEROUDERD` bij conflict).',
    '3. **Geen lock-in:** de site compileert op elk moment naar statische HTML/CSS/XML/JSON en een zelfstandig ZIP-pakket (`project.sitebouwer.json`).',
    '4. **Omleidingen en SEO:** voorkom lussen/ketens in 301/302-regels en draai `run-wcag-seo-audit` vóór publicatie.',
    '',
    '## Overzicht van open hulpmiddelen',
    '| Methode | Doel | Route | Klasse |',
    '|---|---|---|---|',
    toolsTabel,
    '',
    '## JSON-schema’s per hulpmiddel',
    toolSchemas,
    '',
  ].join('\n');
}
