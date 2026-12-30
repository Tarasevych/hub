// ============================================================================
// ENIGE BRON voor de identiteit van deze deployment (zelf gehost).
//
// APP_ID stamt uit de AppDeploy-tijd en blijft alleen bestaan als deel van de cookienamen
// (wijzigen = iedereen opnieuw aanmelden). De technische AppDeploy-host en alle
// "technische"/QA-codepaden zijn verwijderd; de server bedient alleen de hostnamen hieronder.
//
// Dit bestand wordt ook in de frontend gebundeld: geen process.env of Node-API's gebruiken.
// ============================================================================
export const APP_ID = 'migrated-bg2v4h';

const DOMEIN_GELDIG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function normaliseerDomeinWaarde(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return s && DOMEIN_GELDIG_RE.test(s) ? s : '';
}

/**
 * Bepaalt het actieve publieke domein zonder Node-built-ins (geschikt voor zowel server als browser).
 * Volgorde: globalThis.__MR_PUBLIC_DOMAIN__ -> meta[name="mr-public-domain"] -> process.env.PUBLIC_DOMAIN -> 'tarasevych.com'.
 */
export function bepaalPubliekDomein(): string {
  const g = globalThis as {
    __MR_PUBLIC_DOMAIN__?: unknown;
    document?: { querySelector?: (sel: string) => { getAttribute?: (attr: string) => string | null } | null };
    process?: { env?: Record<string, string | undefined> };
  };
  const viaGlobal = normaliseerDomeinWaarde(g.__MR_PUBLIC_DOMAIN__);
  if (viaGlobal) return viaGlobal;

  try {
    const meta = g.document?.querySelector?.('meta[name="mr-public-domain"]')?.getAttribute?.('content');
    const viaMeta = normaliseerDomeinWaarde(meta);
    if (viaMeta) return viaMeta;
  } catch {
    /* negeer in omgevingen zonder DOM */
  }

  const viaEnv = normaliseerDomeinWaarde(g.process?.env?.PUBLIC_DOMAIN);
  if (viaEnv) return viaEnv;

  return 'tarasevych.com';
}

/** Bouwt alle canonieke dienst-hostnamen voor het opgegeven domein. */
export function bouwServiceHosts(domein = bepaalPubliekDomein()) {
  const schoon = normaliseerDomeinWaarde(domein) || 'tarasevych.com';
  return {
    hub: `hub.${schoon}`,
    identity: `id.${schoon}`,
    ai: `ai.${schoon}`,
    mail: `mail.${schoon}`,
    cloud: `cloud.${schoon}`,
    github: `github.${schoon}`,
    crm: `crm.${schoon}`,
    huis: `huis.${schoon}`,
    connect: `connect.${schoon}`,
    api: `api.${schoon}`,
    admin: `admin.${schoon}`,
    mcp: `mcp.${schoon}`,
  } as const;
}

/** Publiek domein waaronder alle diensten draaien. */
export const PUBLIC_DOMAIN = bepaalPubliekDomein();

/** Hostnamen die de app (SPA + same-origin /api) bedient. */
export const SERVICE_HOSTS = bouwServiceHosts(PUBLIC_DOMAIN);

/** Losse statische dashboard-site (geen API, geen sessie); wordt later gevuld. */
export const DASHBOARD_HOST = `dashboard.${PUBLIC_DOMAIN}`;

// Cookies: de API is nu same-origin op elke host. Eén aanmelding geldt voor alle
// *.tarasevych.com-subdomeinen via Domain=.tarasevych.com (vervangt de vroegere
// SameSite=None; Partitioned-cookies op de AppDeploy-API-host). Alle sessie-, grant- en
// tabcookies delen zo één "cookie-jar", net als vroeger op de ene API-host; daardoor blijven
// meerdere gebruikers, meerdere accounts per browser en accountwissel ongewijzigd werken.
export const COOKIE_DOMAIN = `.${PUBLIC_DOMAIN}`;
/** Pad + domein voor alle app-cookies. */
export const COOKIE_SCOPE = `Domain=${COOKIE_DOMAIN}; Path=/`;
/** Vroeger `/app/<APP_ID>/` (AppDeploy-API-pad); nu het hele domein. */
export const API_COOKIE_PATH = '/';
export const ECOSYSTEM_COOKIE = `__Secure-tsv_ecosystem_${APP_ID}`;
export const REDIRECT_COOKIE = `__Secure-tsv_redirect_${APP_ID}`;
