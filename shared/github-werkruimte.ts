// Gedeeld contract en zuivere hulpfuncties voor de volledige tweerichtings-GitHub-werkruimte:
//  • éénkliks koppelen zonder handmatig sleutels te kopiëren (platform-OAuth, GitHub App Manifest Flow, apparaatcode);
//  • verkenner voor bestanden, mappen, takken, markeringen (tags) en ingebouwde webeditor met regel-voor-regel verschilweergave;
//  • volledige werkvensters voor vraagstukken (issues), samenvoegingsverzoeken (pull requests), CI-werkstromen en uitgaven;
//  • geïsoleerde tweerichtingsspiegel per accountruimte, brug naar het takenbord, gedeelde AI-context, verbonden apparaten
//    en éénkliks zelfstandige uitrol vanuit een gekoppelde opslagplaats.
//
// Zuiver (geen React, geen DOM, geen netwerk, geen vaste domeinnamen).

export type GithubEenklikModus = 'platform-oauth' | 'eigen-oauth' | 'eigen-app' | 'manifest';

export const GITHUB_EENKLIK_MANIFEST_PAD = '/api/owner/github/eenklik/callback';

export type GithubEenklikFeiten = {
  /** Welke éénkliks route nu direct klaarstaat zonder dat de gebruiker zelf een sleutel hoeft in te voeren. */
  modus: GithubEenklikModus;
  /** Kan de gebruiker direct met één klik starten? (Altijd waar: of via geregistreerde OAuth-app, of via App-manifest.) */
  directKlaar: boolean;
  /** Staat er een platformbrede OAuth-app ingesteld op de server? */
  platformOauthKlaar: boolean;
  /** Kan aanmelding met een korte apparaatcode (Device Flow) gestart worden? */
  apparaatCodeKlaar: boolean;
  /** Heeft deze eigen ruimte al een geregistreerde GitHub App uit een eerder éénkliks manifest? */
  eigenAppKlaar: boolean;
};

export type GithubBoomKnoop = {
  path: string;
  name: string;
  type: 'blob' | 'tree';
  size: number;
  sha: string;
};

export type GithubBestandInhoud = {
  repo: string;
  ref: string;
  path: string;
  name: string;
  sha: string;
  size: number;
  binair: boolean;
  afgekapt: boolean;
  inhoud: string;
  htmlUrl: string;
};

export type DiffRegelSoort = 'kop' | 'erbij' | 'eraf' | 'ongewijzigd';

export type DiffRegel = {
  soort: DiffRegelSoort;
  oudRegel: number | null;
  nieuwRegel: number | null;
  tekst: string;
};

export type GithubGewijzigdBestand = {
  filename: string;
  status: 'added' | 'modified' | 'removed' | 'renamed' | string;
  additions: number;
  deletions: number;
  changes: number;
  previousFilename?: string;
  patch: string;
};

export type GithubTakInfo = {
  name: string;
  sha: string;
  protected: boolean;
  standaard: boolean;
};

export type GithubTagInfo = {
  name: string;
  sha: string;
};

export type GithubLabelInfo = {
  name: string;
  color: string;
  description: string;
};

export type GithubReactie = {
  id: number;
  author: string;
  avatar: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  url: string;
};

export type GithubZaakDetail = {
  number: number;
  title: string;
  state: 'open' | 'closed';
  isPull: boolean;
  author: string;
  avatar: string;
  body: string;
  labels: GithubLabelInfo[];
  assignees: string[];
  commentsCount: number;
  createdAt: string;
  updatedAt: string;
  closedAt: string;
  url: string;
  comments: GithubReactie[];
  bordItemId?: string;
};

export type GithubReview = {
  id: number;
  author: string;
  avatar: string;
  state: string;
  body: string;
  submittedAt: string;
};

export type GithubControleRun = {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  url: string;
};

export type GithubSamenvoegingDetail = {
  number: number;
  title: string;
  state: 'open' | 'closed';
  merged: boolean;
  mergeable: boolean | null;
  draft: boolean;
  author: string;
  avatar: string;
  body: string;
  headRef: string;
  headSha: string;
  baseRef: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  commits: number;
  createdAt: string;
  updatedAt: string;
  mergedAt: string;
  url: string;
  labels: GithubLabelInfo[];
  files: GithubGewijzigdBestand[];
  reviews: GithubReview[];
  comments: GithubReactie[];
  checks: GithubControleRun[];
};

export type GithubWerkstroom = {
  id: number;
  name: string;
  path: string;
  state: string;
  url: string;
};

export type GithubUitgaveAsset = {
  id: number;
  name: string;
  size: number;
  downloadCount: number;
  downloadUrl: string;
  updatedAt: string;
};

export type GithubUitgave = {
  id: number;
  tagName: string;
  name: string;
  body: string;
  draft: boolean;
  prerelease: boolean;
  author: string;
  createdAt: string;
  publishedAt: string;
  url: string;
  assets: GithubUitgaveAsset[];
};

export type GithubSpiegelRepo = {
  id: string;
  fullName: string;
  standaardTak: string;
  priveRepo: boolean;
  beschrijving: string;
  taal: string;
  sterren: number;
  openZaken: number;
  webhookActief: boolean;
  webhookId: number;
  webhookUrl: string;
  apparaatId: string;
  lokaalPad: string;
  bordSync: boolean;
  aiContextSync: boolean;
  uitrolConfig: Record<string, unknown>;
  samenvatting: Record<string, unknown>;
  laatstGesynchroniseerd: string | null;
  bijgewerktOp: string;
};

export type GithubSpiegelGebeurtenis = {
  id: string;
  fullName: string;
  richting: 'inkomend' | 'uitgaand';
  soort: string;
  samenvatting: string;
  details: Record<string, unknown>;
  aangemaaktOp: string;
};

const VEILIG_PAD_DEEL = /^[^\\\u0000-\u001f\u007f]+$/;
const VEILIG_TAK = /^(?!\/|.*\/\/|.*\.\.|.*@\{|.*[\\ ~^:?*[\]]|.*\.lock$|.*\.$)[A-Za-z0-9._/-]{1,120}$/;
const VEILIG_REPO_NAAM = /^[A-Za-z0-9._-]{1,100}$/;

/** Valideert en normaliseert een relatief bestandspad binnen een opslagplaats (geen traversal of nulbytes). */
export function veiligBestandPad(invoer: unknown): string {
  const rauw = String(invoer ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!rauw || rauw.length > 400) return '';
  const delen = rauw.split('/');
  if (delen.some((d) => !d || d === '.' || d === '..' || !VEILIG_PAD_DEEL.test(d))) return '';
  return delen.join('/');
}

/** Valideert een tak- of tagnaam volgens Git-regels. */
export function veiligTakNaam(invoer: unknown): string {
  const s = String(invoer ?? '').trim();
  if (!VEILIG_TAK.test(s)) return '';
  // SEC-002 (integraties-10): de naam komt ook in een git-opdracht op het apparaat van de gebruiker. Een naam die met «-» begint
  // werd daar een optie (`git push origin --mirror` wist alle takken op GitHub). Zoals geldigeBranch (shared/github-pr.ts):
  // niet met «-» beginnen, geen deel dat met «.» begint, niet eindigen op «/», niet «HEAD».
  if (s.startsWith('-') || s.endsWith('/') || s === 'HEAD' || s.split('/').some((d) => !d || d.startsWith('.'))) return '';
  return s;
}

/** Valideert een nieuwe opslagplaatsnaam (zonder eigenaar-voorvoegsel). */
export function veiligRepoNaam(invoer: unknown): string {
  const s = String(invoer ?? '').trim();
  if (!VEILIG_REPO_NAAM.test(s) || s === '.' || s === '..') return '';
  return s;
}

/**
 * Zet een unified-diff patch van GitHub om in gestructureerde regels met oude en nieuwe regelnummers
 * voor de ingebouwde verschilweergave.
 */
export function ontleedDiffPatch(patch: string, maxRegels = 600): DiffRegel[] {
  if (!patch || typeof patch !== 'string') return [];
  const regels = patch.split(/\r?\n/);
  const uit: DiffRegel[] = [];
  let oud = 0;
  let nieuw = 0;
  for (const r of regels) {
    if (uit.length >= maxRegels) break;
    const kop = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(r);
    if (kop) {
      oud = Number(kop[1]);
      nieuw = Number(kop[2]);
      uit.push({ soort: 'kop', oudRegel: null, nieuwRegel: null, tekst: r });
      continue;
    }
    if (r.startsWith('+')) {
      uit.push({ soort: 'erbij', oudRegel: null, nieuwRegel: nieuw++, tekst: r.slice(1) });
    } else if (r.startsWith('-')) {
      uit.push({ soort: 'eraf', oudRegel: oud++, nieuwRegel: null, tekst: r.slice(1) });
    } else if (r.startsWith('\\')) {
      uit.push({ soort: 'kop', oudRegel: null, nieuwRegel: null, tekst: r });
    } else {
      uit.push({ soort: 'ongewijzigd', oudRegel: oud || null, nieuwRegel: nieuw || null, tekst: r.startsWith(' ') ? r.slice(1) : r });
      if (oud > 0) oud++;
      if (nieuw > 0) nieuw++;
    }
  }
  return uit;
}

/**
 * Maakt een regel-voor-regel voorvertoning tussen de oorspronkelijke en de bewerkte tekst in de webeditor,
 * zodat de gebruiker vóór het vastleggen direct ziet wat er verandert.
 */
export function berekenTekstVerschil(oudTekst: string, nieuwTekst: string, maxRegels = 400): { erbij: number; eraf: number; regels: DiffRegel[] } {
  const a = oudTekst.replace(/\r\n/g, '\n').split('\n');
  const b = nieuwTekst.replace(/\r\n/g, '\n').split('\n');
  // Begrensde LCS op venster als het bestand compact is; voor zeer grote bestanden snelle voorloop/achterloop-vergelijking.
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffixA = a.length - 1;
  let suffixB = b.length - 1;
  while (suffixA >= prefix && suffixB >= prefix && a[suffixA] === b[suffixB]) {
    suffixA--;
    suffixB--;
  }
  const regels: DiffRegel[] = [];
  let erbij = 0;
  let eraf = 0;
  const contextStart = Math.max(0, prefix - 3);
  if (contextStart > 0) {
    regels.push({ soort: 'kop', oudRegel: null, nieuwRegel: null, tekst: `@@ -${contextStart + 1} +${contextStart + 1} @@` });
  }
  for (let i = contextStart; i < prefix && regels.length < maxRegels; i++) {
    regels.push({ soort: 'ongewijzigd', oudRegel: i + 1, nieuwRegel: i + 1, tekst: a[i] });
  }
  const midA = a.slice(prefix, suffixA + 1);
  const midB = b.slice(prefix, suffixB + 1);
  if (midA.length * midB.length <= 90_000) {
    const dp: Uint16Array[] = Array.from({ length: midA.length + 1 }, () => new Uint16Array(midB.length + 1));
    for (let i = midA.length - 1; i >= 0; i--) {
      for (let j = midB.length - 1; j >= 0; j--) {
        dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while ((i < midA.length || j < midB.length) && regels.length < maxRegels) {
      if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
        regels.push({ soort: 'ongewijzigd', oudRegel: prefix + i + 1, nieuwRegel: prefix + j + 1, tekst: midA[i] });
        i++;
        j++;
      } else if (j < midB.length && (i === midA.length || dp[i][j + 1] >= dp[i + 1][j])) {
        erbij++;
        regels.push({ soort: 'erbij', oudRegel: null, nieuwRegel: prefix + j + 1, tekst: midB[j] });
        j++;
      } else {
        eraf++;
        regels.push({ soort: 'eraf', oudRegel: prefix + i + 1, nieuwRegel: null, tekst: midA[i] });
        i++;
      }
    }
  } else {
    for (let i = 0; i < midA.length && regels.length < maxRegels; i++) {
      eraf++;
      regels.push({ soort: 'eraf', oudRegel: prefix + i + 1, nieuwRegel: null, tekst: midA[i] });
    }
    for (let j = 0; j < midB.length && regels.length < maxRegels; j++) {
      erbij++;
      regels.push({ soort: 'erbij', oudRegel: null, nieuwRegel: prefix + j + 1, tekst: midB[j] });
    }
  }
  const contextEind = Math.min(a.length, suffixA + 4);
  for (let k = suffixA + 1; k < contextEind && regels.length < maxRegels; k++) {
    const nieuwIdx = suffixB + 1 + (k - (suffixA + 1));
    regels.push({ soort: 'ongewijzigd', oudRegel: k + 1, nieuwRegel: nieuwIdx + 1, tekst: a[k] });
  }
  return { erbij, eraf, regels };
}

/**
 * Bouwt het officiële GitHub App Manifest voor éénkliks koppelen op het eigen domein van deze installatie,
 * zodat een gebruiker op zowel onze server als eigen ijzer zonder handmatige sleutels in één klik koppelt.
 */
export function bouwGithubAppManifest(githubHost: string, naamSuffix = ''): Record<string, unknown> | null {
  const host = String(githubHost ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!host || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) return null;
  const basis = `https://${host}`;
  const kort = host.split('.')[0] === 'github' ? host.split('.').slice(1).join('.') : host;
  const ruweNaam = `Mijn Ruimte ${kort}${naamSuffix ? ` ${naamSuffix}` : ''}`.replace(/[^A-Za-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 34);
  return {
    name: ruweNaam || 'Mijn Ruimte Brug',
    url: `${basis}/`,
    hook_attributes: { active: false },
    redirect_url: `${basis}${GITHUB_EENKLIK_MANIFEST_PAD}`,
    callback_urls: [`${basis}/api/owner/github/oauth/callback`, `${basis}${GITHUB_EENKLIK_MANIFEST_PAD}`],
    setup_url: `${basis}/accounts?github=ok`,
    public: false,
    default_permissions: {
      contents: 'write',
      issues: 'write',
      pull_requests: 'write',
      actions: 'write',
      workflows: 'write',
      metadata: 'read',
      members: 'read',
    },
    default_events: ['push', 'issues', 'issue_comment', 'pull_request', 'pull_request_review', 'workflow_run', 'release'],
  };
}

/**
 * Genereert een kant-en-klaar recept voor zelfstandige uitrol vanuit een gekoppelde GitHub-opslagplaats
 * (zowel op een verbonden apparaat via onze site als op volledig eigen ijzer met Docker Compose).
 */
export function bouwGithubUitrolRecept(invoer: {
  repo: string;
  tak?: string;
  poort?: number;
  domein?: string;
  eigenHost?: string;
}): {
  appNaam: string;
  tak: string;
  poort: number;
  dockerCompose: string;
  opdrachtEigenServer: string;
} {
  const stuk = String(invoer.repo || 'mijn-app').split('/')[1] || 'mijn-app';
  const appNaam = stuk.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mijn-app';
  const tak = veiligTakNaam(invoer.tak) || 'main';
  const poort = Math.min(65535, Math.max(1024, Math.floor(Number(invoer.poort) || 3000)));
  const domeinRegel = invoer.domein ? `      - VIRTUAL_HOST=${invoer.domein}\n` : '';
  const hubRegel = invoer.eigenHost ? `      - MIJN_RUIMTE_HOST=https://${invoer.eigenHost}\n` : '';
  const dockerCompose = [
    'services:',
    `  ${appNaam}:`,
    `    build:`,
    `      context: https://github.com/${invoer.repo}.git#${tak}`,
    '    restart: unless-stopped',
    '    ports:',
    `      - "127.0.0.1:${poort}:${poort}"`,
    '    environment:',
    '      - NODE_ENV=production',
    `      - PORT=${poort}`,
    `${domeinRegel}${hubRegel}`.trimEnd(),
  ].filter(Boolean).join('\n');
  const opdrachtEigenServer = `git clone --branch ${tak} https://github.com/${invoer.repo}.git ${appNaam} && docker compose -f ${appNaam}/docker-compose.yml up -d --build`;
  return { appNaam, tak, poort, dockerCompose, opdrachtEigenServer };
}

export const GITHUB_WERKRUIMTE_TOOL_NAMEN = [
  'github_list_branches',
  'github_list_tree',
  'github_read_file',
  'github_compare',
  'github_list_releases',
  'github_save_file',
  'github_sync_mirror',
] as const;

export const GITHUB_WERKRUIMTE_SCHRIJF_TOOL_NAMEN = [
  'github_save_file',
  'github_sync_mirror',
] as const;

// ------------------------------------------------------------------------------------------------ GITHUB-001: повна інтеграція робочого простору

export const GITHUB_VOLLEDIG_VLAG = 'github-werkruimte-volledig' as const;

export const GITHUB_EXTRA_LEES_TOOL_NAMEN = [
  'github_pull_detail',
  'github_issue_detail',
  'github_release_notes_context',
] as const;

export const GITHUB_EXTRA_SCHRIJF_TOOL_NAMEN = [
  'github_review_pull',
  'github_prepare_release',
] as const;

export const GITHUB_VOLLEDIG_TOOL_NAMEN = [
  ...GITHUB_EXTRA_LEES_TOOL_NAMEN,
  ...GITHUB_EXTRA_SCHRIJF_TOOL_NAMEN,
] as const;

export type GithubMijlpaal = {
  number: number;
  title: string;
  description: string;
  state: 'open' | 'closed';
  dueOn: string;
  openIssues: number;
  closedIssues: number;
  url: string;
};

export type GithubDeelnemer = {
  login: string;
  avatar: string;
  roleName: string;
  permissions: {
    admin: boolean;
    maintain: boolean;
    push: boolean;
    triage: boolean;
    pull: boolean;
  };
};

export type GithubBestandGeschiedenisRij = {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  url: string;
  verwijzingen: number[];
};

export type GithubInlineReactie = {
  id: number;
  path: string;
  line: number | null;
  author: string;
  avatar: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  url: string;
};

export type GithubTakStatusSamenvatting = {
  branch: string;
  baseBranch: string;
  protected: boolean;
  aheadBy: number;
  behindBy: number;
  status: string;
  laatsteCommit: {
    sha: string;
    shortSha: string;
    message: string;
    author: string;
    date: string;
  } | null;
  openSamenvoegingen: Array<{
    number: number;
    title: string;
    draft: boolean;
    baseRef: string;
    url: string;
  }>;
};

export type GithubProjectV2VeldOptie = {
  id: string;
  name: string;
};

export type GithubProjectV2Veld = {
  id: string;
  name: string;
  dataType: 'SINGLE_SELECT' | 'TEXT' | 'NUMBER' | 'DATE' | 'ITERATION' | string;
  options: GithubProjectV2VeldOptie[];
};

export type GithubProjectV2Item = {
  id: string;
  contentId: string;
  type: 'Issue' | 'PullRequest' | 'DraftIssue' | string;
  number: number | null;
  repo: string;
  title: string;
  state: string;
  url: string;
  assignees: string[];
  labels: string[];
  status: string;
  statusOptionId: string;
  prioriteit: string;
  vervaldatum: string;
  iteratie: string;
  veldWaarden: Record<string, string>;
};

export type GithubProjectV2Detail = {
  id: string;
  number: number;
  title: string;
  shortDescription: string;
  closed: boolean;
  url: string;
  updatedAt: string;
  statusVeldId: string;
  velden: GithubProjectV2Veld[];
  items: GithubProjectV2Item[];
};

export type GithubAccountProfiel = {
  id: string;
  login: string;
  naam: string;
  accountSoort: 'User' | 'Organization' | 'Bot';
  avatar: string;
  via: 'oauth' | 'app' | 'pat';
  scopes: string[];
  toegestaneRepos: string[];
  installatieId: number;
  verlooptOp: number;
  actief: boolean;
  bijgewerktOp: string;
};

export type GithubToestemmingLaagId =
  | 'persoonlijk'
  | 'organisatie'
  | 'opslagplaats'
  | 'ai'
  | 'browser'
  | 'apparaten'
  | 'beheer';

export type GithubActieSoort = 'lezen' | 'schrijven' | 'uitvoeren' | 'samenvoegen' | 'uitgeven';

export type GithubToestemmingRij = {
  laag: GithubToestemmingLaagId;
  titelUk: string;
  titelNl: string;
  actief: boolean;
  rechten: Record<GithubActieSoort, 'toegestaan' | 'met_bevestiging' | 'geweigerd'>;
  toelichtingUk: string;
  toelichtingNl: string;
};

export type GithubOntbrekendRecht = {
  code: string;
  titelUk: string;
  titelNl: string;
  uitlegUk: string;
  uitlegNl: string;
  herstelActie: 'oauth_herautoriseren' | 'app_bijwerken' | 'kluis_openen' | 'ai_rechten' | 'geen';
};

export type GithubToestemmingenOverzicht = {
  gekoppeld: boolean;
  ruimte: 'prive' | 'technisch';
  via: 'oauth' | 'app' | 'pat' | '';
  scopes: string[];
  toegestaneRepos: string[];
  rijen: GithubToestemmingRij[];
  ontbrekend: GithubOntbrekendRecht[];
};

export type GithubAandachtItem = {
  id: string;
  soort: 'ci_mislukt' | 'beoordeling_gevraagd' | 'samenvoeging_open' | 'vervaldatum_nabij' | 'sleutel_verloopt';
  prioriteit: 'kritiek' | 'hoog' | 'normaal';
  repo: string;
  nummer?: number;
  titelUk: string;
  titelNl: string;
  detail: string;
  doelTab: string;
  href: string;
};

export type GithubAgendaKoppelingRij = {
  id: string;
  sleutel: string;
  bronSoort: 'issue' | 'pull' | 'milestone' | 'release';
  fullName: string;
  nummer: number;
  titel: string;
  vervaldatum: string;
  tijdzone: string;
  agendaId: string;
  eventId: string;
  eventBron: 'google' | 'caldav' | 'ics' | 'lokaal';
  doelUrl: string;
  bijgewerktOp: string;
};

export type GithubMailVerwijzing = {
  accountId: string;
  messageId: string;
  onderwerp: string;
  van: string;
  datum: string;
  ongelezen: boolean;
  soort: 'pull' | 'issue' | 'mention' | 'review' | 'ci' | 'release' | 'algemeen';
  gevondenNummers: number[];
  mailHref: string;
};

export type GithubActieveWerkcontext = {
  ruimte: 'prive' | 'technisch';
  afdeling: string;
  repo: string;
  tak: string;
  pad: string;
  zaakNummer: number | null;
  zaakTitel: string;
  samenvoegingNummer: number | null;
  samenvoegingTitel: string;
  mislukteControles: string[];
  bijgewerktOp: number;
};

export type GithubConnectorKetenStaat = {
  volgorde: ReadonlyArray<{
    stap: number;
    id: 'github_api' | 'server_adapter' | 'mcp' | 'browser_connector' | 'eerlijke_grens';
    naamUk: string;
    naamNl: string;
    actief: boolean;
    detailUk: string;
    detailNl: string;
  }>;
  externeMcpVerbindingen: Array<{
    id: string;
    naam: string;
    adres: string;
    actief: boolean;
    staat: string;
    aantalTools: number;
  }>;
  witteLijstHosts: string[];
  standaardMcpUrl: string;
};

const GITHUB_AFDELING_NAAR_SLUG: Record<string, string> = {
  overview: 'overzicht',
  repositories: 'opslagplaatsen',
  code: 'code',
  issues: 'vraagstukken',
  pulls: 'samenvoegingen',
  actions: 'werkstromen-ci',
  releases: 'uitgaven',
  sync: 'spiegel',
  projects: 'projecten',
  documentation: 'documentatie',
  research: 'onderzoek',
  activity: 'activiteit',
  accounts: 'accounts',
};

/**
 * Будує канонічне глибоке посилання на розділ GitHub у Моєму просторі (наприклад /samenvoegingen?repo=eigenaar/naam&nr=42)
 * без жорстко зашитого домену — підтримує як основний домен платформи, так і власні домени користувача.
 */
export function bouwGithubDiepeLink(invoer: {
  githubHost: string;
  afdeling?: string;
  repo?: string;
  nummer?: number | null;
  tak?: string;
  pad?: string;
}): string {
  const host = String(invoer.githubHost ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const slug = GITHUB_AFDELING_NAAR_SLUG[String(invoer.afdeling || 'overview')] || 'overzicht';
  const basis = host ? `https://${host}` : '';
  const padDeel = slug === 'overzicht' ? '/' : `/${encodeURIComponent(slug)}`;
  const zoek = new URLSearchParams();
  if (invoer.repo && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(invoer.repo)) {
    zoek.set('repo', invoer.repo);
  }
  if (typeof invoer.nummer === 'number' && Number.isInteger(invoer.nummer) && invoer.nummer > 0) {
    zoek.set('nr', String(invoer.nummer));
  }
  if (invoer.tak) {
    const t = veiligTakNaam(invoer.tak);
    if (t) zoek.set('tak', t);
  }
  if (invoer.pad) {
    const p = veiligBestandPad(invoer.pad);
    if (p) zoek.set('pad', p);
  }
  const q = zoek.toString();
  return `${basis}${padDeel}${q ? `?${q}` : ''}`;
}

/** Витягує з тексту фіксації змін, опису чи теми листа згадані номери завдань або запитів на злиття (#123, GH-123, owner/repo#123). */
export function haalVerwijzingenUitTekst(tekst: unknown, max = 12): number[] {
  const bron = String(tekst ?? '').slice(0, 20_000);
  if (!bron) return [];
  const gevonden = new Set<number>();
  const re = /(?:^|[\s([{:;,]|[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)(?:#|GH-)([1-9][0-9]{0,6})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bron)) !== null && gevonden.size < max) {
    const n = Number(m[1]);
    if (Number.isInteger(n) && n > 0) gevonden.add(n);
  }
  return [...gevonden];
}

/** Класифікує поштове сповіщення GitHub за темою та відправником без читання приватних вкладень. */
export function classificeerGithubMailMelding(onderwerp: unknown, van: unknown, samenvatting = ''): GithubMailVerwijzing['soort'] {
  const s = `${String(onderwerp ?? '')} ${String(samenvatting ?? '')}`.toLowerCase();
  const afz = String(van ?? '').toLowerCase();
  if (s.includes('review requested') || s.includes('requested your review') || afz.includes('review_requested')) return 'review';
  if (s.includes('@') && (s.includes('mentioned you') || afz.includes('mention'))) return 'mention';
  if (s.includes('run failed') || s.includes('workflow') || s.includes('check suite') || s.includes('ci failed')) return 'ci';
  if (s.includes('release ') || s.includes('new release') || /\bv\d+\.\d+/.test(s)) return 'release';
  if (s.includes('pr #') || s.includes('pull request') || /\(pr #\d+\)/.test(s)) return 'pull';
  if (s.includes('issue #') || /#\d+/.test(s)) return 'issue';
  return 'algemeen';
}

const ONVERTROUWD_GEHEIM_PATROON =
  /(?:-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj|live|test)-[A-Za-z0-9_-]{16,}|mcpa_[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._~+/=-]{20,})/gi;

/**
 * Очищує текст зі сховища GitHub від випадкових ключів і явно позначає його як недовірені зовнішні дані,
 * щоб вміст README, задач чи коментарів ніколи не сприймався моделлю ШІ як системна вказівка.
 */
export function reinigOnvertrouwdeGithubTekst(tekst: unknown, maxLengte = 6000): string {
  const schoon = String(tekst ?? '')
    .replace(/\u0000/g, '')
    .replace(ONVERTROUWD_GEHEIM_PATROON, '[ПРИХОВАНО_ТАЄМНИЦЮ]')
    .trim()
    .slice(0, maxLengte);
  return schoon;
}

/**
 * Будує узгоджену 7-рівневу матрицю дозволів GitHub у Моєму просторі та список відсутніх прав із поясненнями,
 * поєднуючи факти підключення (OAuth / GitHub App / PAT), права ШІ, підключені пристрої, оглядачевий з'єднувач та роль користувача.
 */
export function bouwGithubToestemmingenMatrix(invoer: {
  gekoppeld: boolean;
  ruimte: 'prive' | 'technisch';
  via: 'oauth' | 'app' | 'pat' | '';
  scopes: readonly string[];
  toegestaneRepos?: readonly string[];
  aiLezenActief?: boolean;
  aiSchrijvenActief?: boolean;
  browserActief?: boolean;
  apparatenAantal?: number;
  isBeheerder?: boolean;
  sleutelVerlooptBinnenkort?: boolean;
}): GithubToestemmingenOverzicht {
  const scopes = [...new Set(invoer.scopes.map((s) => String(s).trim()).filter(Boolean))];
  const heeftScope = (code: string) =>
    invoer.via === 'app' ||
    scopes.includes(code) ||
    (code.startsWith('read:') && scopes.includes(code.slice(5))) ||
    (code === 'workflow' && scopes.includes('repo') && invoer.via === 'pat');

  const heeftRepo = invoer.gekoppeld && (invoer.via === 'app' || scopes.length === 0 || heeftScope('repo') || heeftScope('public_repo'));
  const heeftSchrijfRepo = invoer.gekoppeld && (invoer.via === 'app' || scopes.includes('repo') || (invoer.via === 'pat' && scopes.length === 0));
  const heeftOrg = invoer.gekoppeld && (invoer.via === 'app' || heeftScope('read:org') || heeftScope('admin:org'));
  const heeftProject = invoer.gekoppeld && (invoer.via === 'app' || heeftScope('read:project') || heeftScope('project'));
  const heeftWorkflow = invoer.gekoppeld && (invoer.via === 'app' || heeftScope('workflow') || heeftSchrijfRepo);
  const toegestaneRepos = [...(invoer.toegestaneRepos ?? [])];

  const geenRechten = (): Record<GithubActieSoort, 'toegestaan' | 'met_bevestiging' | 'geweigerd'> => ({
    lezen: 'geweigerd',
    schrijven: 'geweigerd',
    uitvoeren: 'geweigerd',
    samenvoegen: 'geweigerd',
    uitgeven: 'geweigerd',
  });

  const rijen: GithubToestemmingRij[] = [
    {
      laag: 'persoonlijk',
      titelUk: 'Особистий доступ користувача',
      titelNl: 'Persoonlijke gebruikerstoegang',
      actief: invoer.gekoppeld,
      rechten: !invoer.gekoppeld
        ? geenRechten()
        : {
            lezen: heeftRepo ? 'toegestaan' : 'geweigerd',
            schrijven: heeftSchrijfRepo ? 'toegestaan' : 'geweigerd',
            uitvoeren: heeftWorkflow ? 'toegestaan' : 'geweigerd',
            samenvoegen: heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
            uitgeven: heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
          },
      toelichtingUk: invoer.gekoppeld
        ? `Активний шлях: ${invoer.via.toUpperCase()}; злиття та публікація випусків вимагають явного підтвердження.`
        : 'Обліковий запис GitHub ще не підключено до цього простору.',
      toelichtingNl: invoer.gekoppeld
        ? `Actieve weg: ${invoer.via.toUpperCase()}; samenvoegen en uitgaven vereisen uitdrukkelijke bevestiging.`
        : 'Er is nog geen GitHub-account gekoppeld aan deze ruimte.',
    },
    {
      laag: 'organisatie',
      titelUk: 'Організаційний доступ та дошки проєктів',
      titelNl: 'Organisatietoegang en projectborden',
      actief: heeftOrg || heeftProject,
      rechten: {
        lezen: heeftOrg || heeftProject ? 'toegestaan' : 'geweigerd',
        schrijven: heeftProject && heeftSchrijfRepo ? 'toegestaan' : 'geweigerd',
        uitvoeren: heeftOrg && heeftWorkflow ? 'toegestaan' : 'geweigerd',
        samenvoegen: heeftOrg && heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
        uitgeven: heeftOrg && heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
      },
      toelichtingUk:
        heeftOrg && heeftProject
          ? 'Доступні сховища організацій та проєкти GitHub Projects v2.'
          : 'Для сховищ організацій і проєктів v2 потрібні дозволи read:org та read:project.',
      toelichtingNl:
        heeftOrg && heeftProject
          ? 'Opslagplaatsen van organisaties en GitHub Projects v2 zijn beschikbaar.'
          : 'Voor organisatie-opslagplaatsen en Projects v2 zijn read:org en read:project nodig.',
    },
    {
      laag: 'opslagplaats',
      titelUk: 'Межі дозволених сховищ у просторі',
      titelNl: 'Grenzen van toegestane opslagplaatsen',
      actief: heeftRepo,
      rechten: !heeftRepo
        ? geenRechten()
        : {
            lezen: 'toegestaan',
            schrijven: heeftSchrijfRepo ? 'toegestaan' : 'geweigerd',
            uitvoeren: heeftWorkflow ? 'toegestaan' : 'geweigerd',
            samenvoegen: heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
            uitgeven: heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
          },
      toelichtingUk:
        toegestaneRepos.length > 0
          ? `Доступ обмежено білим списком (${toegestaneRepos.length} сховищ) для цього простору.`
          : 'Доступні всі сховища, дозволені поточним підключенням GitHub.',
      toelichtingNl:
        toegestaneRepos.length > 0
          ? `Toegang beperkt tot ${toegestaneRepos.length} gekozen opslagplaatsen in deze ruimte.`
          : 'Alle door de huidige GitHub-koppeling toegestane opslagplaatsen zijn zichtbaar.',
    },
    {
      laag: 'ai',
      titelUk: 'Доступ помічників штучного інтелекту',
      titelNl: 'Toegang voor AI-assistenten',
      actief: Boolean(invoer.gekoppeld && (invoer.aiLezenActief ?? true)),
      rechten: !invoer.gekoppeld
        ? geenRechten()
        : {
            lezen: invoer.aiLezenActief !== false ? 'toegestaan' : 'geweigerd',
            schrijven: invoer.aiSchrijvenActief !== false && heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
            uitvoeren: 'geweigerd',
            samenvoegen: 'geweigerd',
            uitgeven: invoer.aiSchrijvenActief !== false && heeftSchrijfRepo ? 'met_bevestiging' : 'geweigerd',
          },
      toelichtingUk:
        'ШІ ніколи не змінює захищені гілки, не зливає запити й не випускає бойові версії без підтвердження людини.',
      toelichtingNl:
        'AI wijzigt nooit beschermde takken, voegt niets zelfstandig samen en publiceert geen uitgave zonder bevestiging.',
    },
    {
      laag: 'browser',
      titelUk: 'Дозволений оглядачевий з’єднувач',
      titelNl: 'Toegestane browserconnector',
      actief: Boolean(invoer.browserActief),
      rechten: invoer.browserActief
        ? {
            lezen: 'toegestaan',
            schrijven: 'met_bevestiging',
            uitvoeren: 'geweigerd',
            samenvoegen: 'geweigerd',
            uitgeven: 'geweigerd',
          }
        : geenRechten(),
      toelichtingUk: invoer.browserActief
        ? 'Додатковий оглядачевий канал підключений у межах вкладки користувача без обходу обмежень GitHub.'
        : 'Розширення оглядача зараз не підключене; усі операції виконуються через офіційний API GitHub.',
      toelichtingNl: invoer.browserActief
        ? 'Aanvullend browserkanaal verbonden binnen het gebruikerstabblad zonder GitHub-grenzen te omzeilen.'
        : 'Browserextensie is nu niet verbonden; alle bewerkingen lopen via de officiële GitHub-API.',
    },
    {
      laag: 'apparaten',
      titelUk: 'Підключені робочі пристрої простору',
      titelNl: 'Verbonden werkapparaten van de ruimte',
      actief: Number(invoer.apparatenAantal || 0) > 0,
      rechten:
        Number(invoer.apparatenAantal || 0) > 0
          ? {
              lezen: 'toegestaan',
              schrijven: 'met_bevestiging',
              uitvoeren: 'met_bevestiging',
              samenvoegen: 'geweigerd',
              uitgeven: 'met_bevestiging',
            }
          : geenRechten(),
      toelichtingUk:
        Number(invoer.apparatenAantal || 0) > 0
          ? `Підключено пристроїв: ${invoer.apparatenAantal}. Кожна локальна дія в робочій теці вимагає явного підтвердження.`
          : 'У цьому просторі наразі немає підключених локальних пристроїв (agent.mjs).',
      toelichtingNl:
        Number(invoer.apparatenAantal || 0) > 0
          ? `Verbonden apparaten: ${invoer.apparatenAantal}. Elke lokale handeling in een werkmap vereist bevestiging.`
          : 'Er zijn momenteel geen lokale apparaten (agent.mjs) gekoppeld in deze ruimte.',
    },
    {
      laag: 'beheer',
      titelUk: 'Адміністративний нагляд платформи',
      titelNl: 'Beheerderstoezicht op het platform',
      actief: Boolean(invoer.isBeheerder),
      rechten: invoer.isBeheerder
        ? {
            lezen: 'toegestaan',
            schrijven: 'met_bevestiging',
            uitvoeren: 'met_bevestiging',
            samenvoegen: 'geweigerd',
            uitgeven: 'met_bevestiging',
          }
        : geenRechten(),
      toelichtingUk: invoer.isBeheerder
        ? 'Доступний пульт адміністратора: квоти API, приймач випусків, журнали аудиту та аварійне відкликання.'
        : 'Звичайний користувацький сеанс; адміністративне керування відокремлене на консолі адміністрування.',
      toelichtingNl: invoer.isBeheerder
        ? 'Beheerpaneel beschikbaar: API-limieten, release-ontvanger, auditlogboeken en noodintrekking.'
        : 'Gewone gebruikerssessie; platformbeheer is gescheiden in de beheerconsole.',
    },
  ];

  const ontbrekend: GithubOntbrekendRecht[] = [];
  if (!invoer.gekoppeld) {
    ontbrekend.push({
      code: 'koppeling',
      titelUk: 'Немає активного підключення GitHub',
      titelNl: 'Geen actieve GitHub-koppeling',
      uitlegUk: 'Натисніть «Підключити GitHub» для офіційного входу через OAuth, застосунок GitHub App або сховище ключів.',
      uitlegNl: 'Klik op «GitHub koppelen» voor officiële aanmelding via OAuth, GitHub App of de sleutelkluis.',
      herstelActie: 'oauth_herautoriseren',
    });
  } else {
    if (!heeftSchrijfRepo) {
      ontbrekend.push({
        code: 'repo',
        titelUk: 'Відсутній повний дозвіл «repo» на запис і приватні сховища',
        titelNl: 'Volledig recht «repo» voor schrijven en privé-opslagplaatsen ontbreekt',
        uitlegUk: 'Без цього дозволу неможливо створювати гілки, зберігати файли, відкривати запити на злиття та бачити приватні сховища.',
        uitlegNl: 'Zonder dit recht kunt u geen takken aanmaken, bestanden opslaan, samenvoegingsverzoeken openen of privé-opslagplaatsen inzien.',
        herstelActie: invoer.via === 'oauth' ? 'oauth_herautoriseren' : invoer.via === 'app' ? 'app_bijwerken' : 'kluis_openen',
      });
    }
    if (!heeftOrg) {
      ontbrekend.push({
        code: 'read:org',
        titelUk: 'Відсутній дозвіл «read:org» для організацій',
        titelNl: 'Recht «read:org» voor organisaties ontbreekt',
        uitlegUk: 'Додайте цей дозвіл під час повторної авторизації, щоб бачити сховища та команди організацій.',
        uitlegNl: 'Voeg dit recht toe via herautorisatie om opslagplaatsen en teams van organisaties te zien.',
        herstelActie: invoer.via === 'oauth' ? 'oauth_herautoriseren' : 'kluis_openen',
      });
    }
    if (!heeftProject) {
      ontbrekend.push({
        code: 'read:project',
        titelUk: 'Відсутній дозвіл «read:project» для дощок GitHub Projects v2',
        titelNl: 'Recht «read:project» voor GitHub Projects v2 ontbreekt',
        uitlegUk: 'Без цього дозволу розділ «Проєкти» не зможе завантажити дошки, поля та елементи планування.',
        uitlegNl: 'Zonder dit recht kan het onderdeel «Projecten» geen borden, velden en planningsitems ophalen.',
        herstelActie: invoer.via === 'oauth' ? 'oauth_herautoriseren' : 'kluis_openen',
      });
    }
    if (invoer.sleutelVerlooptBinnenkort) {
      ontbrekend.push({
        code: 'termijn',
        titelUk: 'Строк дії ключа доступу добігає кінця',
        titelNl: 'Geldigheid van de toegangssleutel loopt binnenkort af',
        uitlegUk: 'Оновіть авторизацію OAuth або замініть ключ у сховищі до завершення строку дії, щоб уникнути переривання роботи.',
        uitlegNl: 'Vernieuw de OAuth-autorisatie of vervang de sleutel in de kluis vóór het verstrijken van de termijn.',
        herstelActie: invoer.via === 'oauth' ? 'oauth_herautoriseren' : 'kluis_openen',
      });
    }
  }

  return {
    gekoppeld: invoer.gekoppeld,
    ruimte: invoer.ruimte,
    via: invoer.via,
    scopes,
    toegestaneRepos,
    rijen,
    ontbrekend,
  };
}

type GhVertaalFn = (uk: string, nl: string) => string;

/** Локалізує двомовні назви конвеєрів («Пошук таємниць · Geheimenscan») відповідно до обраної мови сайту (R22). */
export function ghWerkstroomNaam(naam: string, tr: GhVertaalFn): string {
  const schoon = String(naam || '').trim();
  const deelIdx = schoon.indexOf(' · ');
  if (deelIdx > 0) {
    const links = schoon.slice(0, deelIdx).trim();
    const rechts = schoon.slice(deelIdx + 3).trim();
    if (/[\u0400-\u04FF]/.test(links) && /[A-Za-z]/.test(rechts)) {
      return tr(links, rechts);
    }
  }
  return schoon;
}

const WERKSTROOM_EVENT_LABELS: Record<string, [string, string]> = {
  push: ['відправлення змін', 'push'],
  pull_request: ['запит на злиття', 'samenvoegingsverzoek'],
  pull_request_target: ['запит на злиття (ціль)', 'samenvoegingsverzoek (doel)'],
  schedule: ['за розкладом', 'volgens schema'],
  workflow_dispatch: ['ручний запуск', 'handmatige start'],
  repository_dispatch: ['зовнішній виклик', 'externe oproep'],
  release: ['випуск версії', 'uitgave'],
  create: ['створення гілки/позначки', 'aanmaken tak/label'],
  delete: ['видалення гілки/позначки', 'verwijderen tak/label'],
  dynamic: ['автоматична перевірка', 'automatische controle'],
  merge_group: ['черга злиття', 'samenvoegwachtrij'],
  workflow_call: ['вкладений конвеєр', 'aangeroepen werkstroom'],
  workflow_run: ['після конвеєра', 'na werkstroom'],
  issue_comment: ['коментар до задачі', 'opmerking bij vraagstuk'],
  issues: ['подія задачі', 'vraagstukgebeurtenis'],
  deployment: ['розгортання', 'uitrol'],
  deployment_status: ['стан розгортання', 'uitrolstatus'],
  page_build: ['складання сторінки', 'paginabouw'],
};

export function ghWerkstroomEventLabel(event: string, tr: GhVertaalFn): string {
  const key = String(event || '').trim().toLowerCase();
  const paar = WERKSTROOM_EVENT_LABELS[key];
  return paar ? tr(paar[0], paar[1]) : String(event || '');
}

const WERKSTROOM_UITKOMST_LABELS: Record<string, [string, string]> = {
  success: ['успішно', 'geslaagd'],
  failure: ['збій', 'mislukt'],
  cancelled: ['скасовано', 'geannuleerd'],
  skipped: ['пропущено', 'overgeslagen'],
  timed_out: ['перевищено час', 'tijd verstreken'],
  action_required: ['потрібна дія', 'actie vereist'],
  neutral: ['нейтрально', 'neutraal'],
  stale: ['застаріло', 'verouderd'],
  startup_failure: ['збій запуску', 'startfout'],
  in_progress: ['виконується', 'bezig'],
  queued: ['у черзі', 'in wachtrij'],
  waiting: ['очікує', 'wachtend'],
  requested: ['запитано', 'aangevraagd'],
  pending: ['очікує', 'in afwachting'],
  completed: ['завершено', 'voltooid'],
};

export function ghWerkstroomUitkomstLabel(waarde: string | null | undefined, tr: GhVertaalFn): string {
  const key = String(waarde || '').trim().toLowerCase();
  if (!key) return tr('очікує', 'wachtend');
  const paar = WERKSTROOM_UITKOMST_LABELS[key];
  return paar ? tr(paar[0], paar[1]) : String(waarde || '');
}

const WERKSTROOM_STAAT_LABELS: Record<string, [string, string]> = {
  active: ['активний', 'actief'],
  disabled_manually: ['вимкнено вручну', 'handmatig uitgeschakeld'],
  disabled_inactivity: ['вимкнено через неактивність', 'uitgeschakeld wegens inactiviteit'],
  disabled_fork: ['вимкнено у відгалуженні', 'uitgeschakeld in afsplitsing'],
  deleted: ['видалено', 'verwijderd'],
};

export function ghWerkstroomStaatLabel(staat: string | null | undefined, tr: GhVertaalFn): string {
  const key = String(staat || '').trim().toLowerCase();
  const paar = WERKSTROOM_STAAT_LABELS[key];
  return paar ? tr(paar[0], paar[1]) : String(staat || '');
}


