// Єдина дворівнева пам’ять паралельних чернеток пошти (браузер localStorage + сервер PostgreSQL / «Чернетки» + стан робочого простору).
// Гарантує миттєве створення чернетки навіть при перенесенні або вставці отримувачів («Кому» / «Копія» / «Прихована») без тексту листа,
// синхронізацію між усіма редакторами й режимами вікон, накопичувальне «Відповісти» та об’єднання чернеток (MAILGROEP-002).
import { useSyncExternalStore } from 'react';
import type { MailVerzendingModus } from '../../shared/mail-aanbieder-grenzen';
import {
  normaliseerAntwoordOnderwerp,
  normaliseerOnderwerpKern,
  type MailGroepAntwoordConcept,
} from '../../shared/mail-groepering';
import { abonneerWeergave, weergaveAccountNu, weergaveRuimteNu } from '../gedeelde-voorkeuren';
import { conceptScope, nieuwConceptId } from '../mail-concept-lokaal';
import {
  deleteDraftRemote,
  listDraftsRemote,
  saveDraftRemote,
  type Context as OpstelApiContext,
} from '../mail-opstel-api';
import type { MailBijlageOpstelItem } from './mail-bijlage-acties';
import {
  mailGroepenWerkruimteBeheer,
  mailGroepVerzoekContext,
} from './mail-groepen-werkruimte-staat';
import {
  combineerOntvangerTekst,
  ontleedOntvangerTekst,
  type OntvangerRol,
  voegOntvangerTekstenSamen,
  voegOntvangerToeAanTekst,
} from './mail-ontvanger-adres-hulp';

export type VerenigdConceptBronSoort = 'groep' | 'subgroep' | 'draad' | 'bericht' | 'nieuw';
export type VerenigdConceptDoel = 'groep' | 'subgroep' | 'selectie' | 'allen' | 'bericht';

export type VerenigdMailConcept = {
  id: string;
  sleutel: string;
  titel: string;
  bronSoort: VerenigdConceptBronSoort;
  doel: VerenigdConceptDoel;
  groepId: string;
  subgroepId: string;
  extraGroepIds: string[];
  berichtIds: string[];
  draadIds: string[];
  modus: MailVerzendingModus;
  to: string;
  cc: string;
  bcc: string;
  ontvangerAangepast: boolean;
  rolPerEmail: Record<string, OntvangerRol>;
  aangepasteEmails: Record<string, string>;
  uitgeslotenEmails: string[];
  onderwerp: string;
  bewaarDraadOnderwerp: boolean;
  onderwerpPils: string[];
  onderwerpPerEmail: Record<string, string>;
  draadIdPerEmail: Record<string, string>;
  html: string;
  plainText: string;
  vasteAfzenderKanaal: string;
  accountId: string;
  bijlagen: MailBijlageOpstelItem[];
  aangemaaktOp: number;
  bijgewerktOp: number;
  serverOp: number;
  syncStatus: 'idle' | 'lokaal' | 'bezig' | 'server' | 'fout';
};

export type VerenigdConceptSnapshot = {
  items: readonly VerenigdMailConcept[];
  actiefId: string;
  scope: string;
  aanvulModus: boolean;
};

type SerialiseerbaarBijlageMeta = {
  id: string;
  filename: string;
  contentType: string;
  bytes: number;
};

const OPSLAG_PREFIX = 'tsv:mail-verenigde-concepten:v1:';
const AANVUL_PREFIX = 'tsv:mail-aanvul-modus:v1:';
const MAX_CONCEPTEN = 18;
const SERVER_SYNC_VERTRAGING_MS = 320;
const GELDIG_ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

function isAnonScope(scope: string): boolean {
  const s = String(scope || '').trim().toLowerCase();
  return !s || s === 'anon' || s.startsWith('anon:') || s.startsWith('anon|');
}

function actieveScope(): string {
  const acc = sessieEigenaarSleutel || weergaveAccountNu() || 'anon';
  const r = weergaveRuimteNu() === 'technisch' ? 'technisch' : 'prive';
  return conceptScope(acc, r);
}

export function normaliseerConceptLokaalId(raw?: string): string {
  const s = String(raw || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
  if (GELDIG_ID_RE.test(s)) return s;
  const gen = nieuwConceptId().replace(/[^A-Za-z0-9_-]/g, '');
  if (GELDIG_ID_RE.test(gen)) return gen;
  return `mc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function platteTekstUitHtmlSnel(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function schoonVerontreinigdeGroepOnderwerp(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = /^\s*(?:відповідь\s+(?:у\s+)?груп[іа][м]?\s*(?:\(\d+\))?\s*:|antwoord\s+aan\s+groep(?:en)?\s*(?:\(\d+\))?\s*:)\s*(.*)$/i.exec(s);
  if (m) {
    const rest = (m[1] || '').trim();
    if (!rest || (!/[:—·]/.test(rest) && !/\b(?:re|fw|fwd|відп|пер)\s*:/i.test(rest))) return '';
    return normaliseerOnderwerpKern(s);
  }
  return s;
}

export function conceptHeeftBetekenis(c: Partial<VerenigdMailConcept> | null | undefined): boolean {
  if (!c) return false;
  if (String(c.cc || '').trim() || String(c.bcc || '').trim()) return true;
  if (c.ontvangerAangepast && String(c.to || '').trim()) return true;
  if (c.rolPerEmail && Object.keys(c.rolPerEmail).length > 0) return true;
  if (c.aangepasteEmails && Object.keys(c.aangepasteEmails).length > 0) return true;
  if ((c.uitgeslotenEmails?.length || 0) > 0) return true;
  if ((c.extraGroepIds?.length || 0) > 0) return true;
  if (String(c.onderwerp || '').trim()) return true;
  if (platteTekstUitHtmlSnel(c.html || '') || String(c.plainText || '').trim()) return true;
  if ((c.bijlagen?.length || 0) > 0) return true;
  return false;
}

function uniekStrengen(list?: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list || []) {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function sanitiseerVoorOpslag(c: VerenigdMailConcept): Record<string, unknown> {
  const bijlagenMeta: SerialiseerbaarBijlageMeta[] = (c.bijlagen || []).map((b) => ({
    id: b.id,
    filename: b.filename,
    contentType: b.contentType,
    bytes: b.bytes,
  }));
  return {
    id: c.id,
    sleutel: c.sleutel,
    titel: c.titel,
    bronSoort: c.bronSoort,
    doel: c.doel,
    groepId: c.groepId,
    subgroepId: c.subgroepId,
    extraGroepIds: c.extraGroepIds,
    berichtIds: c.berichtIds,
    draadIds: c.draadIds,
    modus: c.modus,
    to: c.to,
    cc: c.cc,
    bcc: c.bcc,
    ontvangerAangepast: c.ontvangerAangepast,
    rolPerEmail: c.rolPerEmail,
    aangepasteEmails: c.aangepasteEmails,
    uitgeslotenEmails: c.uitgeslotenEmails,
    onderwerp: c.onderwerp,
    bewaarDraadOnderwerp: c.bewaarDraadOnderwerp,
    onderwerpPils: c.onderwerpPils,
    onderwerpPerEmail: c.onderwerpPerEmail,
    draadIdPerEmail: c.draadIdPerEmail,
    html: String(c.html || '').slice(0, 200_000),
    plainText: String(c.plainText || '').slice(0, 50_000),
    vasteAfzenderKanaal: c.vasteAfzenderKanaal,
    accountId: c.accountId,
    bijlagenMeta,
    aangemaaktOp: c.aangemaaktOp,
    bijgewerktOp: c.bijgewerktOp,
    serverOp: c.serverOp,
  };
}

function herstelUitOpslag(raw: unknown, ramBijlagen?: Map<string, MailBijlageOpstelItem[]>): VerenigdMailConcept | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const id = String(o.id || '').trim();
  if (!GELDIG_ID_RE.test(id)) return null;
  const sleutel = String(o.sleutel || `id:${id}`).slice(0, 180);
  const bronSoort =
    o.bronSoort === 'groep' || o.bronSoort === 'subgroep' || o.bronSoort === 'draad' || o.bronSoort === 'bericht'
      ? o.bronSoort
      : 'nieuw';
  const doel: VerenigdConceptDoel =
    o.doel === 'subgroep' || o.doel === 'selectie' || o.doel === 'allen' || o.doel === 'bericht'
      ? o.doel
      : 'groep';
  const modus: MailVerzendingModus =
    o.modus === 'persoonlijk_1op1' || o.modus === 'open_cc' ? o.modus : 'verborgen_bcc';
  const rolPerEmail: Record<string, OntvangerRol> = {};
  if (o.rolPerEmail && typeof o.rolPerEmail === 'object' && !Array.isArray(o.rolPerEmail)) {
    for (const [k, v] of Object.entries(o.rolPerEmail as Record<string, unknown>)) {
      if (v === 'to' || v === 'cc' || v === 'bcc') rolPerEmail[k.toLowerCase()] = v;
    }
  }
  const aangepasteEmails: Record<string, string> = {};
  if (o.aangepasteEmails && typeof o.aangepasteEmails === 'object' && !Array.isArray(o.aangepasteEmails)) {
    for (const [k, v] of Object.entries(o.aangepasteEmails as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) aangepasteEmails[k.toLowerCase()] = v.trim().toLowerCase();
    }
  }
  const onderwerpPerEmail: Record<string, string> = {};
  if (o.onderwerpPerEmail && typeof o.onderwerpPerEmail === 'object' && !Array.isArray(o.onderwerpPerEmail)) {
    for (const [k, v] of Object.entries(o.onderwerpPerEmail as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) onderwerpPerEmail[k.toLowerCase()] = v.trim();
    }
  }
  const draadIdPerEmail: Record<string, string> = {};
  if (o.draadIdPerEmail && typeof o.draadIdPerEmail === 'object' && !Array.isArray(o.draadIdPerEmail)) {
    for (const [k, v] of Object.entries(o.draadIdPerEmail as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) draadIdPerEmail[k.toLowerCase()] = v.trim();
    }
  }
  const parsed: VerenigdMailConcept = {
    id,
    sleutel,
    titel: String(o.titel || '').slice(0, 160),
    bronSoort,
    doel,
    groepId: String(o.groepId || '').slice(0, 120),
    subgroepId: String(o.subgroepId || '').slice(0, 120),
    extraGroepIds: uniekStrengen(Array.isArray(o.extraGroepIds) ? (o.extraGroepIds as string[]) : []),
    berichtIds: uniekStrengen(Array.isArray(o.berichtIds) ? (o.berichtIds as string[]) : []),
    draadIds: uniekStrengen(Array.isArray(o.draadIds) ? (o.draadIds as string[]) : []),
    modus,
    to: String(o.to || ''),
    cc: String(o.cc || ''),
    bcc: String(o.bcc || ''),
    ontvangerAangepast: Boolean(o.ontvangerAangepast),
    rolPerEmail,
    aangepasteEmails,
    uitgeslotenEmails: uniekStrengen(Array.isArray(o.uitgeslotenEmails) ? (o.uitgeslotenEmails as string[]) : []),
    onderwerp: schoonVerontreinigdeGroepOnderwerp(String(o.onderwerp || '')),
    bewaarDraadOnderwerp: o.bewaarDraadOnderwerp !== false,
    onderwerpPils: uniekStrengen(Array.isArray(o.onderwerpPils) ? (o.onderwerpPils as string[]) : []),
    onderwerpPerEmail,
    draadIdPerEmail,
    html: String(o.html || ''),
    plainText: String(o.plainText || ''),
    vasteAfzenderKanaal: String(o.vasteAfzenderKanaal || ''),
    accountId: String(o.accountId || ''),
    bijlagen: ramBijlagen?.get(id) || [],
    aangemaaktOp: Number(o.aangemaaktOp) || Date.now(),
    bijgewerktOp: Number(o.bijgewerktOp) || Date.now(),
    serverOp: Number(o.serverOp) || 0,
    syncStatus: Number(o.serverOp) > 0 ? 'server' : 'lokaal',
  };
  return conceptHeeftBetekenis(parsed) ? parsed : null;
}

function defaultTitelVoor(c: Partial<VerenigdMailConcept>): string {
  const titel = String(c.titel || '').trim();
  if (titel) return titel;
  const sub = String(c.onderwerp || '').trim();
  if (sub) return sub;
  const eerste = ontleedOntvangerTekst(`${c.to || ''},${c.cc || ''},${c.bcc || ''}`)[0];
  if (eerste) return eerste.naam || eerste.email;
  return 'Чернетка';
}

function bouwenOpstelServerPayload(
  c: VerenigdMailConcept,
  fallbackAccountId: string,
): Parameters<typeof saveDraftRemote>[1] {
  const plainText = String(c.plainText || '').trim() || platteTekstUitHtmlSnel(c.html);
  const cleanSub = schoonVerontreinigdeGroepOnderwerp(c.onderwerp);
  const fallbackSub = cleanSub || c.onderwerpPils[0] || '';
  return {
    localId: c.id,
    accountId: c.accountId || c.vasteAfzenderKanaal || fallbackAccountId || 'g-main',
    ...(c.draadIds[0] ? { threadId: c.draadIds[0] } : {}),
    to: c.to,
    cc: c.cc,
    bcc: c.bcc,
    subject: fallbackSub,
    html: c.html,
    plainText,
  };
}

let sessieEigenaarSleutel = '';
let magServerSyncFn: () => boolean = () => false;
let huidigContextFn: () => OpstelApiContext = () =>
  mailGroepVerzoekContext() as OpstelApiContext;
let fallbackAccountId = '';
let gehydrateerdVoorScope = '';
const ramBijlagenPerId = new Map<string, MailBijlageOpstelItem[]>();
const syncTimers = new Map<string, number>();
const laatstServerSigPerId = new Map<string, string>();
const verwijderdIds = new Set<string>();
const parallelSleutelPerId = new Map<string, string>();

function leesUitLocalStorage(scope: string): { items: VerenigdMailConcept[]; actiefId: string; aanvulModus: boolean } {
  let aanvulModus = true;
  if (typeof localStorage === 'undefined') return { items: [], actiefId: '', aanvulModus };
  try {
    const amRaw = localStorage.getItem(`${AANVUL_PREFIX}${scope}`);
    if (amRaw === '0') aanvulModus = false;
  } catch {}
  try {
    const raw = localStorage.getItem(`${OPSLAG_PREFIX}${scope}`);
    if (!raw) return { items: [], actiefId: '', aanvulModus };
    const parsed = JSON.parse(raw) as { items?: unknown[]; actiefId?: string };
    const items = (Array.isArray(parsed?.items) ? parsed.items : [])
      .map((x) => herstelUitOpslag(x, ramBijlagenPerId))
      .filter((x): x is VerenigdMailConcept => Boolean(x))
      .sort((a, b) => b.bijgewerktOp - a.bijgewerktOp)
      .slice(0, MAX_CONCEPTEN);
    const actiefId =
      typeof parsed?.actiefId === 'string' && items.some((x) => x.id === parsed.actiefId)
        ? parsed.actiefId
        : items[0]?.id || '';
    return { items, actiefId, aanvulModus };
  } catch {
    return { items: [], actiefId: '', aanvulModus };
  }
}

function schrijfNaarLocalStorage(snap: VerenigdConceptSnapshot): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${AANVUL_PREFIX}${snap.scope}`, snap.aanvulModus ? '1' : '0');
    const clean = snap.items.slice(0, MAX_CONCEPTEN).map(sanitiseerVoorOpslag);
    if (!clean.length) {
      localStorage.removeItem(`${OPSLAG_PREFIX}${snap.scope}`);
      return;
    }
    localStorage.setItem(
      `${OPSLAG_PREFIX}${snap.scope}`,
      JSON.stringify({ actiefId: snap.actiefId, items: clean }),
    );
  } catch {
    // negeer quota-fouten
  }
}

let huidigeSnap: VerenigdConceptSnapshot = (() => {
  const sc = actieveScope();
  const lokaal = leesUitLocalStorage(sc);
  return { scope: sc, ...lokaal };
})();

const luisteraars = new Set<() => void>();
function meld(): void {
  for (const fn of [...luisteraars]) fn();
}

function serverHandtekening(c: VerenigdMailConcept): string {
  return JSON.stringify([
    c.id,
    c.accountId,
    c.to,
    c.cc,
    c.bcc,
    c.onderwerp,
    c.onderwerpPils[0] || '',
    c.html,
    c.plainText,
  ]);
}

async function stuurNaarServerNu(id: string): Promise<void> {
  if (!magServerSyncFn() || isAnonScope(huidigeSnap.scope)) return;
  if (verwijderdIds.has(id)) return;
  const target = huidigeSnap.items.find((x) => x.id === id);
  if (!target || !conceptHeeftBetekenis(target)) return;
  const sig = serverHandtekening(target);
  if (laatstServerSigPerId.get(id) === sig && target.serverOp > 0) return;

  huidigeSnap = {
    ...huidigeSnap,
    items: huidigeSnap.items.map((x) => (x.id === id ? { ...x, syncStatus: 'bezig' } : x)),
  };
  meld();

  try {
    const out = await saveDraftRemote(
      huidigContextFn(),
      bouwenOpstelServerPayload(target, fallbackAccountId),
    );
    if (verwijderdIds.has(id)) return;
    const nu = Number((out?.draft as { updatedAt?: number } | undefined)?.updatedAt) || Date.now();
    laatstServerSigPerId.set(id, sig);
    huidigeSnap = {
      ...huidigeSnap,
      items: huidigeSnap.items.map((x) =>
        x.id === id
          ? {
              ...x,
              serverOp: nu,
              syncStatus: 'server',
            }
          : x,
      ),
    };
    schrijfNaarLocalStorage(huidigeSnap);
    meld();
  } catch {
    huidigeSnap = {
      ...huidigeSnap,
      items: huidigeSnap.items.map((x) => (x.id === id ? { ...x, syncStatus: 'lokaal' } : x)),
    };
    meld();
  }
}

function planServerOpslag(id: string, direct = false): void {
  const oud = syncTimers.get(id);
  if (oud !== undefined && typeof window !== 'undefined') {
    window.clearTimeout(oud);
    syncTimers.delete(id);
  }
  if (!magServerSyncFn() || isAnonScope(huidigeSnap.scope)) return;
  if (direct) {
    void stuurNaarServerNu(id);
    return;
  }
  if (typeof window === 'undefined') return;
  const timer = window.setTimeout(() => {
    syncTimers.delete(id);
    void stuurNaarServerNu(id);
  }, SERVER_SYNC_VERTRAGING_MS);
  syncTimers.set(id, timer);
}

function wisselScopeIndienNodig(): void {
  const sc = actieveScope();
  if (sc === huidigeSnap.scope) return;
  for (const [, t] of syncTimers) {
    if (typeof window !== 'undefined') window.clearTimeout(t);
  }
  syncTimers.clear();
  if (isAnonScope(huidigeSnap.scope) && !isAnonScope(sc) && huidigeSnap.items.length > 0) {
    huidigeSnap = { ...huidigeSnap, scope: sc };
    schrijfNaarLocalStorage(huidigeSnap);
    meld();
    return;
  }
  const lokaal = leesUitLocalStorage(sc);
  huidigeSnap = { scope: sc, ...lokaal };
  meld();
}

if (typeof window !== 'undefined') {
  abonneerWeergave(() => wisselScopeIndienNodig());
  const flushAlles = () => {
    mailVerenigdConceptBeheer.flushAlleNaarServer();
  };
  window.addEventListener('pagehide', flushAlles);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAlles();
  });
}

function spiegelNaarGroepWerkStaat(c: VerenigdMailConcept): void {
  const gid = c.groepId;
  if (!gid) return;
  const cur = mailGroepenWerkruimteBeheer.momentopname().antwoordConcepten[gid];
  if (
    cur
    && !cur.gewist
    && cur.conceptId === c.id
    && cur.toTekst === c.to
    && cur.ccTekst === c.cc
    && cur.bccTekst === c.bcc
    && cur.onderwerp === c.onderwerp
    && cur.tekst === c.html
    && cur.modus === c.modus
    && cur.vasteAfzenderKanaal === c.vasteAfzenderKanaal
    && cur.bewaarDraadOnderwerp === c.bewaarDraadOnderwerp
  ) {
    return;
  }
  mailGroepenWerkruimteBeheer.bewaarAntwoordConcept({
    groepId: gid,
    conceptId: c.id,
    bijgewerktOp: c.bijgewerktOp,
    doelGroepId: c.groepId,
    modus: c.modus,
    onderwerp: c.onderwerp,
    tekst: c.html,
    uitgeslotenEmails: c.uitgeslotenEmails,
    extraAdressenTekst: '',
    vasteAfzenderKanaal: c.vasteAfzenderKanaal,
    toTekst: c.to,
    ccTekst: c.cc,
    bccTekst: c.bcc,
    ontvangerAangepast: c.ontvangerAangepast,
    rolPerEmail: c.rolPerEmail,
    aangepasteEmails: c.aangepasteEmails,
    extraGroepIds: c.extraGroepIds,
    extraBerichtIds: c.berichtIds,
    bewaarDraadOnderwerp: c.bewaarDraadOnderwerp,
    onderwerpPils: c.onderwerpPils,
    open: true,
    doel: c.doel,
    ...(c.subgroepId ? { subgroepId: c.subgroepId } : {}),
  });
}

function mergeRolMap(
  target: Record<string, OntvangerRol>,
  to: string,
  cc: string,
  bcc: string,
): Record<string, OntvangerRol> {
  const out = { ...target };
  for (const it of ontleedOntvangerTekst(to)) {
    if (it.email) out[it.email.toLowerCase()] = 'to';
  }
  for (const it of ontleedOntvangerTekst(cc)) {
    if (it.email) out[it.email.toLowerCase()] = 'cc';
  }
  for (const it of ontleedOntvangerTekst(bcc)) {
    if (it.email) out[it.email.toLowerCase()] = 'bcc';
  }
  return out;
}

export const mailVerenigdConceptBeheer = {
  abonneer(fn: () => void): () => void {
    luisteraars.add(fn);
    return () => luisteraars.delete(fn);
  },

  momentopname(): VerenigdConceptSnapshot {
    return huidigeSnap;
  },

  koppelSessie(opts: {
    eigenaarSleutel: string;
    magServerSync: () => boolean;
    context: OpstelApiContext;
    accountId: string;
  }): void {
    sessieEigenaarSleutel = opts.eigenaarSleutel || '';
    magServerSyncFn = opts.magServerSync;
    huidigContextFn = () => opts.context;
    fallbackAccountId = opts.accountId || '';
    wisselScopeIndienNodig();
    if (opts.magServerSync() && !isAnonScope(huidigeSnap.scope) && gehydrateerdVoorScope !== huidigeSnap.scope) {
      gehydrateerdVoorScope = huidigeSnap.scope;
      void this.hydrateerVanServer();
    }
  },

  async hydrateerVanServer(): Promise<void> {
    if (!magServerSyncFn() || isAnonScope(huidigeSnap.scope)) return;
    try {
      const resp = await listDraftsRemote(huidigContextFn());
      const serverDrafts = Array.isArray(resp?.drafts) ? resp.drafts : [];
      if (!serverDrafts.length) return;
      let gewijzigd = false;
      const perId = new Map(huidigeSnap.items.map((x) => [x.id, x]));
      for (const sd of serverDrafts) {
        const sid = normaliseerConceptLokaalId(sd.localId);
        if (!sid || verwijderdIds.has(sid)) continue;
        const ts = Number(sd.updatedAt) || Date.now();
        const bestaand = perId.get(sid);
        if (bestaand && bestaand.bijgewerktOp >= ts) continue;
        const to = String(sd.to || '');
        const cc = String(sd.cc || '');
        const bcc = String(sd.bcc || '');
        const onderwerp = schoonVerontreinigdeGroepOnderwerp(String(sd.subject || ''));
        const html = String(sd.html || '');
        const plainText = String(sd.plainText || '') || platteTekstUitHtmlSnel(html);
        if (!to.trim() && !cc.trim() && !bcc.trim() && !onderwerp && !plainText) continue;
        gewijzigd = true;
        const volgende: VerenigdMailConcept = {
          ...(bestaand || {
            id: sid,
            sleutel: `server:${sid}`,
            titel: defaultTitelVoor({ onderwerp, to }),
            bronSoort: 'nieuw',
            doel: 'bericht',
            groepId: '',
            subgroepId: '',
            extraGroepIds: [],
            berichtIds: [],
            draadIds: sd.threadId ? [sd.threadId] : [],
            modus: 'verborgen_bcc',
            to,
            cc,
            bcc,
            ontvangerAangepast: Boolean(to || cc || bcc),
            rolPerEmail: {},
            aangepasteEmails: {},
            uitgeslotenEmails: [],
            onderwerp,
            bewaarDraadOnderwerp: true,
            onderwerpPils: onderwerp ? [normaliseerAntwoordOnderwerp(onderwerp, true)] : [],
            onderwerpPerEmail: {},
            draadIdPerEmail: {},
            html,
            plainText,
            vasteAfzenderKanaal: '',
            accountId: String(sd.accountId || fallbackAccountId || ''),
            bijlagen: [],
            aangemaaktOp: ts,
            bijgewerktOp: ts,
            serverOp: ts,
            syncStatus: 'server',
          }),
          to: to || bestaand?.to || '',
          cc: cc || bestaand?.cc || '',
          bcc: bcc || bestaand?.bcc || '',
          onderwerp: onderwerp || bestaand?.onderwerp || '',
          html: html || bestaand?.html || '',
          plainText: plainText || bestaand?.plainText || '',
          bijgewerktOp: Math.max(ts, bestaand?.bijgewerktOp || 0),
          serverOp: ts,
          syncStatus: 'server',
        };
        volgende.rolPerEmail = mergeRolMap(volgende.rolPerEmail, volgende.to, volgende.cc, volgende.bcc);
        perId.set(sid, volgende);
      }
      if (gewijzigd) {
        const nextItems = [...perId.values()]
          .sort((a, b) => b.bijgewerktOp - a.bijgewerktOp)
          .slice(0, MAX_CONCEPTEN);
        huidigeSnap = {
          ...huidigeSnap,
          items: nextItems,
          actiefId: huidigeSnap.actiefId || nextItems[0]?.id || '',
        };
        schrijfNaarLocalStorage(huidigeSnap);
        meld();
      }
    } catch {
      // stil negeren
    }
  },

  zetAanvulModus(aan: boolean): void {
    if (huidigeSnap.aanvulModus === aan) return;
    huidigeSnap = { ...huidigeSnap, aanvulModus: Boolean(aan) };
    schrijfNaarLocalStorage(huidigeSnap);
    meld();
  },

  zoekConceptVoorSleutel(sleutel: string): VerenigdMailConcept | null {
    if (!sleutel) return null;
    return huidigeSnap.items.find((x) => x.sleutel === sleutel) || null;
  },

  zoekConceptOpId(id: string): VerenigdMailConcept | null {
    if (!id) return null;
    return huidigeSnap.items.find((x) => x.id === id) || null;
  },

  zetActiefConcept(id: string): VerenigdMailConcept | null {
    const match = huidigeSnap.items.find((x) => x.id === id) || null;
    if (!match) return null;
    if (huidigeSnap.actiefId === id) return match;
    huidigeSnap = { ...huidigeSnap, actiefId: id };
    schrijfNaarLocalStorage(huidigeSnap);
    meld();
    return match;
  },

  slaConceptOp(
    invoer: Partial<VerenigdMailConcept> & { sleutel: string },
    opts: { forceerServerNu?: boolean; spiegelGroepWerkStaat?: boolean; zetAlsActief?: boolean } = {},
  ): VerenigdMailConcept {
    const nu = Date.now();
    const explicitId = invoer.id ? normaliseerConceptLokaalId(invoer.id) : '';
    const parallelSleutel = explicitId ? parallelSleutelPerId.get(explicitId) : undefined;
    const bestaandOpId = explicitId ? huidigeSnap.items.find((x) => x.id === explicitId) : undefined;
    const sleutelBezetDoorAnder = Boolean(
      explicitId
      && !bestaandOpId
      && huidigeSnap.items.some((x) => x.sleutel === invoer.sleutel && x.id !== explicitId),
    );
    const bestaandOpSleutel =
      !bestaandOpId && !parallelSleutel && !sleutelBezetDoorAnder
        ? huidigeSnap.items.find((x) => x.sleutel === invoer.sleutel)
        : undefined;
    const prev = bestaandOpId || bestaandOpSleutel;
    const id = explicitId || normaliseerConceptLokaalId(prev?.id);
    const effectieveSleutel =
      parallelSleutel
      || (bestaandOpId ? bestaandOpId.sleutel : '')
      || (sleutelBezetDoorAnder ? `${invoer.sleutel || 'parallel'}:${id}` : (invoer.sleutel || prev?.sleutel || `id:${id}`));
    if (sleutelBezetDoorAnder && !parallelSleutel) {
      parallelSleutelPerId.set(id, effectieveSleutel);
    }
    verwijderdIds.delete(id);

    const nextBijlagen = invoer.bijlagen ?? prev?.bijlagen ?? ramBijlagenPerId.get(id) ?? [];
    if (nextBijlagen.length) ramBijlagenPerId.set(id, nextBijlagen);
    else ramBijlagenPerId.delete(id);

    const html = invoer.html !== undefined ? invoer.html : (prev?.html || '');
    const plainText = invoer.plainText !== undefined
      ? invoer.plainText
      : (html !== prev?.html ? platteTekstUitHtmlSnel(html) : (prev?.plainText || platteTekstUitHtmlSnel(html)));

    const to = invoer.to !== undefined ? invoer.to : (prev?.to || '');
    const cc = invoer.cc !== undefined ? invoer.cc : (prev?.cc || '');
    const bcc = invoer.bcc !== undefined ? invoer.bcc : (prev?.bcc || '');
    const rawOnd = invoer.onderwerp !== undefined ? invoer.onderwerp : (prev?.onderwerp || '');
    const onderwerp = schoonVerontreinigdeGroepOnderwerp(rawOnd);
    const rolMapBasis = invoer.rolPerEmail !== undefined ? invoer.rolPerEmail : (prev?.rolPerEmail || {});
    const rolPerEmail = mergeRolMap(rolMapBasis, to, cc, bcc);

    const volgende: VerenigdMailConcept = {
      id,
      sleutel: effectieveSleutel,
      titel: defaultTitelVoor({
        titel: invoer.titel !== undefined ? invoer.titel : prev?.titel,
        onderwerp,
        to,
        cc,
        bcc,
      }),
      bronSoort: invoer.bronSoort ?? prev?.bronSoort ?? 'nieuw',
      doel: invoer.doel ?? prev?.doel ?? 'groep',
      groepId: invoer.groepId !== undefined ? invoer.groepId : (prev?.groepId || ''),
      subgroepId: invoer.subgroepId !== undefined ? invoer.subgroepId : (prev?.subgroepId || ''),
      extraGroepIds: uniekStrengen(invoer.extraGroepIds ?? prev?.extraGroepIds),
      berichtIds: uniekStrengen(invoer.berichtIds ?? prev?.berichtIds),
      draadIds: uniekStrengen(invoer.draadIds ?? prev?.draadIds),
      modus: invoer.modus ?? prev?.modus ?? 'verborgen_bcc',
      to,
      cc,
      bcc,
      ontvangerAangepast: invoer.ontvangerAangepast ?? prev?.ontvangerAangepast ?? Boolean(cc.trim() || bcc.trim()),
      rolPerEmail,
      aangepasteEmails: { ...(prev?.aangepasteEmails || {}), ...(invoer.aangepasteEmails || {}) },
      uitgeslotenEmails: uniekStrengen(invoer.uitgeslotenEmails ?? prev?.uitgeslotenEmails),
      onderwerp,
      bewaarDraadOnderwerp: invoer.bewaarDraadOnderwerp ?? prev?.bewaarDraadOnderwerp ?? true,
      onderwerpPils: uniekStrengen(invoer.onderwerpPils ?? prev?.onderwerpPils),
      onderwerpPerEmail: { ...(prev?.onderwerpPerEmail || {}), ...(invoer.onderwerpPerEmail || {}) },
      draadIdPerEmail: { ...(prev?.draadIdPerEmail || {}), ...(invoer.draadIdPerEmail || {}) },
      html,
      plainText,
      vasteAfzenderKanaal: invoer.vasteAfzenderKanaal !== undefined ? invoer.vasteAfzenderKanaal : (prev?.vasteAfzenderKanaal || ''),
      accountId: invoer.accountId !== undefined ? invoer.accountId : (prev?.accountId || ''),
      bijlagen: nextBijlagen,
      aangemaaktOp: prev?.aangemaaktOp || nu,
      bijgewerktOp: nu,
      serverOp: prev?.serverOp || 0,
      syncStatus: prev?.syncStatus === 'server' && serverHandtekening({ ...(prev as VerenigdMailConcept), to, cc, bcc, onderwerp, html, plainText }) === laatstServerSigPerId.get(id)
        ? 'server'
        : 'lokaal',
    };

    if (!conceptHeeftBetekenis(volgende)) {
      if (prev) {
        this.wisConcept(id, true);
      }
      return volgende;
    }

    if (
      prev
      && !opts.forceerServerNu
      && prev.sleutel === volgende.sleutel
      && prev.to === volgende.to
      && prev.cc === volgende.cc
      && prev.bcc === volgende.bcc
      && prev.ontvangerAangepast === volgende.ontvangerAangepast
      && prev.onderwerp === volgende.onderwerp
      && prev.bewaarDraadOnderwerp === volgende.bewaarDraadOnderwerp
      && prev.html === volgende.html
      && prev.modus === volgende.modus
      && prev.doel === volgende.doel
      && prev.groepId === volgende.groepId
      && prev.subgroepId === volgende.subgroepId
      && prev.vasteAfzenderKanaal === volgende.vasteAfzenderKanaal
      && prev.bijlagen.length === volgende.bijlagen.length
      && prev.uitgeslotenEmails.join('|') === volgende.uitgeslotenEmails.join('|')
      && prev.extraGroepIds.join('|') === volgende.extraGroepIds.join('|')
      && JSON.stringify(prev.rolPerEmail) === JSON.stringify(volgende.rolPerEmail)
      && JSON.stringify(prev.aangepasteEmails) === JSON.stringify(volgende.aangepasteEmails)
      && (!opts.zetAlsActief || huidigeSnap.actiefId === id)
    ) {
      return prev;
    }

    const overige = huidigeSnap.items.filter((x) => x.id !== id && x.sleutel !== volgende.sleutel);
    const volgendeLijst = [volgende, ...overige].slice(0, MAX_CONCEPTEN);
    huidigeSnap = {
      ...huidigeSnap,
      items: volgendeLijst,
      actiefId: opts.zetAlsActief === false ? (huidigeSnap.actiefId || id) : id,
    };
    schrijfNaarLocalStorage(huidigeSnap);
    if (opts.spiegelGroepWerkStaat !== false && (!volgende.groepId || effectieveSleutel === `groep:${volgende.groepId}`)) {
      spiegelNaarGroepWerkStaat(volgende);
    }
    meld();
    planServerOpslag(id, Boolean(opts.forceerServerNu));
    return volgende;
  },

  vulConceptAanMetAntwoord(opts: {
    sleutel: string;
    doelId?: string;
    basisInit?: Partial<VerenigdMailConcept>;
    toevoegenTo?: string;
    toevoegenCc?: string;
    onderwerpBron?: string;
    draadId?: string;
    berichtId?: string;
    groepId?: string;
    subgroepId?: string;
    titel?: string;
    kanaalSleutel?: string;
    forceerNieuw?: boolean;
  }): VerenigdMailConcept {
    const doel =
      !opts.forceerNieuw && huidigeSnap.aanvulModus
        ? (opts.doelId ? this.zoekConceptOpId(opts.doelId) : null)
          || this.zoekConceptVoorSleutel(opts.sleutel)
          || this.zoekConceptOpId(huidigeSnap.actiefId)
        : null;

    const cleanSub = opts.onderwerpBron ? normaliseerAntwoordOnderwerp(opts.onderwerpBron, true) : '';
    const bestaandeTo = doel?.to ?? opts.basisInit?.to ?? '';
    const bestaandeCc = doel?.cc ?? opts.basisInit?.cc ?? '';
    const bestaandeBcc = doel?.bcc ?? opts.basisInit?.bcc ?? '';

    const bekendSet = new Set<string>(
      [
        ...ontleedOntvangerTekst(bestaandeTo),
        ...ontleedOntvangerTekst(bestaandeCc),
        ...ontleedOntvangerTekst(bestaandeBcc),
      ].map((x) => x.email.toLowerCase()),
    );

    let nextTo = voegOntvangerTekstenSamen(bestaandeTo, opts.toevoegenTo || '', bekendSet);
    for (const it of ontleedOntvangerTekst(nextTo)) bekendSet.add(it.email.toLowerCase());
    const nextCc = voegOntvangerTekstenSamen(bestaandeCc, opts.toevoegenCc || '', bekendSet);

    const nextOnderwerpPerEmail = {
      ...(opts.basisInit?.onderwerpPerEmail || {}),
      ...(doel?.onderwerpPerEmail || {}),
    };
    const nextDraadIdPerEmail = {
      ...(opts.basisInit?.draadIdPerEmail || {}),
      ...(doel?.draadIdPerEmail || {}),
    };
    if (cleanSub || opts.draadId) {
      for (const it of ontleedOntvangerTekst(`${opts.toevoegenTo || ''},${opts.toevoegenCc || ''}`)) {
        const em = it.email.toLowerCase();
        if (cleanSub) nextOnderwerpPerEmail[em] = cleanSub;
        if (opts.draadId) nextDraadIdPerEmail[em] = opts.draadId;
      }
    }

    const pils = uniekStrengen([
      ...(doel?.onderwerpPils || []),
      ...(opts.basisInit?.onderwerpPils || []),
      ...(cleanSub ? [cleanSub] : []),
    ]);

    return this.slaConceptOp(
      {
        ...(opts.basisInit || {}),
        ...(doel || {}),
        id: doel?.id || (opts.forceerNieuw ? normaliseerConceptLokaalId() : undefined),
        sleutel: doel?.sleutel || opts.sleutel,
        titel: doel?.titel || opts.titel || opts.basisInit?.titel || '',
        groepId: doel?.groepId || opts.groepId || opts.basisInit?.groepId || '',
        subgroepId: opts.subgroepId || doel?.subgroepId || '',
        extraGroepIds: uniekStrengen([
          ...(doel?.extraGroepIds || []),
          ...(opts.basisInit?.extraGroepIds || []),
          ...(opts.groepId && doel?.groepId && doel.groepId !== opts.groepId ? [opts.groepId] : []),
        ]),
        berichtIds: uniekStrengen([
          ...(doel?.berichtIds || []),
          ...(opts.basisInit?.berichtIds || []),
          ...(opts.berichtId ? [opts.berichtId] : []),
        ]),
        draadIds: uniekStrengen([
          ...(doel?.draadIds || []),
          ...(opts.basisInit?.draadIds || []),
          ...(opts.draadId ? [opts.draadId] : []),
        ]),
        to: nextTo,
        cc: nextCc,
        bcc: bestaandeBcc,
        ontvangerAangepast: true,
        bewaarDraadOnderwerp: doel?.bewaarDraadOnderwerp ?? opts.basisInit?.bewaarDraadOnderwerp ?? true,
        onderwerpPils: pils,
        onderwerpPerEmail: nextOnderwerpPerEmail,
        draadIdPerEmail: nextDraadIdPerEmail,
        vasteAfzenderKanaal: doel?.vasteAfzenderKanaal || opts.kanaalSleutel || opts.basisInit?.vasteAfzenderKanaal || '',
      },
      { forceerServerNu: true, zetAlsActief: true },
    );
  },

  startNieuwParallelConcept(basis: {
    sleutel?: string;
    titel?: string;
    bronSoort?: VerenigdConceptBronSoort;
    groepId?: string;
    subgroepId?: string;
    vasteAfzenderKanaal?: string;
    accountId?: string;
  } = {}): VerenigdMailConcept {
    if (huidigeSnap.actiefId) {
      planServerOpslag(huidigeSnap.actiefId, true);
    }
    const id = normaliseerConceptLokaalId();
    const nu = Date.now();
    const parallelSleutel =
      basis.sleutel && !huidigeSnap.items.some((x) => x.sleutel === basis.sleutel)
        ? basis.sleutel
        : `${basis.sleutel || 'parallel'}:${id}`;
    parallelSleutelPerId.set(id, parallelSleutel);
    const leeg: VerenigdMailConcept = {
      id,
      sleutel: parallelSleutel,
      titel: basis.titel || 'Нова чернетка',
      bronSoort: basis.bronSoort || 'nieuw',
      doel: basis.groepId ? 'groep' : 'bericht',
      groepId: basis.groepId || '',
      subgroepId: basis.subgroepId || '',
      extraGroepIds: [],
      berichtIds: [],
      draadIds: [],
      modus: 'verborgen_bcc',
      to: '',
      cc: '',
      bcc: '',
      ontvangerAangepast: false,
      rolPerEmail: {},
      aangepasteEmails: {},
      uitgeslotenEmails: [],
      onderwerp: '',
      bewaarDraadOnderwerp: true,
      onderwerpPils: [],
      onderwerpPerEmail: {},
      draadIdPerEmail: {},
      html: '',
      plainText: '',
      vasteAfzenderKanaal: basis.vasteAfzenderKanaal || '',
      accountId: basis.accountId || '',
      bijlagen: [],
      aangemaaktOp: nu,
      bijgewerktOp: nu,
      serverOp: 0,
      syncStatus: 'idle',
    };
    return leeg;
  },

  voegConceptenSamen(doelId: string, bronId: string): VerenigdMailConcept | null {
    if (!doelId || !bronId || doelId === bronId) return null;
    const doel = huidigeSnap.items.find((x) => x.id === doelId);
    const bron = huidigeSnap.items.find((x) => x.id === bronId);
    if (!doel || !bron) return null;

    const alBekend = new Set<string>(
      [
        ...ontleedOntvangerTekst(doel.to),
        ...ontleedOntvangerTekst(doel.cc),
        ...ontleedOntvangerTekst(doel.bcc),
      ].map((x) => x.email.toLowerCase()),
    );
    const nextTo = voegOntvangerTekstenSamen(doel.to, bron.to, alBekend);
    for (const it of ontleedOntvangerTekst(nextTo)) alBekend.add(it.email.toLowerCase());
    const nextCc = voegOntvangerTekstenSamen(doel.cc, bron.cc, alBekend);
    for (const it of ontleedOntvangerTekst(nextCc)) alBekend.add(it.email.toLowerCase());
    const nextBcc = voegOntvangerTekstenSamen(doel.bcc, bron.bcc, alBekend);

    const aTekst = platteTekstUitHtmlSnel(doel.html);
    const bTekst = platteTekstUitHtmlSnel(bron.html);
    let nextHtml = doel.html;
    if (bTekst && (!aTekst || !aTekst.includes(bTekst))) {
      nextHtml = aTekst ? `${doel.html}${bron.html}` : bron.html;
    }

    const bijlagenGezien = new Set(doel.bijlagen.map((b) => `${b.filename}:${b.bytes}`));
    const mergedBijlagen = [
      ...doel.bijlagen,
      ...bron.bijlagen.filter((b) => !bijlagenGezien.has(`${b.filename}:${b.bytes}`)),
    ];

    const extraGroepen = uniekStrengen([
      ...(doel.extraGroepIds || []),
      ...(bron.extraGroepIds || []),
      ...(bron.groepId && bron.groepId !== doel.groepId ? [bron.groepId] : []),
    ]);

    const pils = uniekStrengen([
      ...doel.onderwerpPils,
      ...bron.onderwerpPils,
      ...(doel.onderwerp ? [doel.onderwerp] : []),
      ...(bron.onderwerp ? [bron.onderwerp] : []),
    ]);

    const merged = this.slaConceptOp(
      {
        ...doel,
        to: nextTo,
        cc: nextCc,
        bcc: nextBcc,
        ontvangerAangepast: true,
        rolPerEmail: mergeRolMap(
          { ...bron.rolPerEmail, ...doel.rolPerEmail },
          nextTo,
          nextCc,
          nextBcc,
        ),
        aangepasteEmails: { ...bron.aangepasteEmails, ...doel.aangepasteEmails },
        uitgeslotenEmails: doel.uitgeslotenEmails.filter((e) => !alBekend.has(e.toLowerCase())),
        extraGroepIds: extraGroepen,
        berichtIds: uniekStrengen([...doel.berichtIds, ...bron.berichtIds]),
        draadIds: uniekStrengen([...doel.draadIds, ...bron.draadIds]),
        onderwerp:
          doel.onderwerp
          || bron.onderwerp
          || (pils.length === 1 ? pils[0] : ''),
        onderwerpPils: pils,
        onderwerpPerEmail: { ...bron.onderwerpPerEmail, ...doel.onderwerpPerEmail },
        draadIdPerEmail: { ...bron.draadIdPerEmail, ...doel.draadIdPerEmail },
        html: nextHtml,
        plainText: platteTekstUitHtmlSnel(nextHtml),
        bijlagen: mergedBijlagen,
      },
      { forceerServerNu: true, zetAlsActief: true },
    );
    this.wisConcept(bronId, false);
    return merged;
  },

  wisConcept(id: string, alleenLokaal = false): void {
    if (!id) return;
    verwijderdIds.add(id);
    const t = syncTimers.get(id);
    if (t !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(t);
      syncTimers.delete(id);
    }
    const target = huidigeSnap.items.find((x) => x.id === id);
    ramBijlagenPerId.delete(id);
    laatstServerSigPerId.delete(id);
    parallelSleutelPerId.delete(id);
    const rest = huidigeSnap.items.filter((x) => x.id !== id);
    const nextActief =
      huidigeSnap.actiefId === id ? (rest[0]?.id || '') : huidigeSnap.actiefId;
    huidigeSnap = {
      ...huidigeSnap,
      items: rest,
      actiefId: nextActief,
    };
    schrijfNaarLocalStorage(huidigeSnap);
    if (target?.groepId && !rest.some((x) => x.groepId === target.groepId)) {
      mailGroepenWerkruimteBeheer.wisAntwoordConcept(target.groepId);
    }
    meld();
    if (!alleenLokaal && magServerSyncFn() && !isAnonScope(huidigeSnap.scope)) {
      void deleteDraftRemote(huidigContextFn(), id).catch(() => undefined);
    }
  },

  flushAlleNaarServer(): void {
    for (const [id, t] of syncTimers) {
      if (typeof window !== 'undefined') window.clearTimeout(t);
      syncTimers.delete(id);
      void stuurNaarServerNu(id);
    }
  },
};

export function useVerenigdeConcepten(): VerenigdConceptSnapshot {
  return useSyncExternalStore(
    mailVerenigdConceptBeheer.abonneer,
    mailVerenigdConceptBeheer.momentopname,
    mailVerenigdConceptBeheer.momentopname,
  );
}

export function verenigdeConceptenUitGroepWerkStaat(
  sc: MailGroepAntwoordConcept,
): { to: string; cc: string; bcc: string } {
  if (sc.toTekst !== undefined || sc.ccTekst !== undefined || sc.bccTekst !== undefined) {
    return {
      to: String(sc.toTekst || ''),
      cc: String(sc.ccTekst || ''),
      bcc: String(sc.bccTekst || ''),
    };
  }
  return {
    to: String(sc.extraAdressenTekst || ''),
    cc: '',
    bcc: '',
  };
}

export function formatteerOntvangersMetRol(
  lijst: ReadonlyArray<{ email: string; naam?: string }>,
  rolMap: Readonly<Record<string, OntvangerRol>>,
  standaardRol: OntvangerRol,
): { to: string; cc: string; bcc: string } {
  const b: Record<OntvangerRol, string> = { to: '', cc: '', bcc: '' };
  for (const o of lijst) {
    const email = String(o.email || '').trim().toLowerCase();
    if (!email) continue;
    const r = rolMap[email] || standaardRol;
    b[r] = voegOntvangerToeAanTekst(b[r], { naam: o.naam, email });
  }
  return {
    to: combineerOntvangerTekst(ontleedOntvangerTekst(b.to)),
    cc: combineerOntvangerTekst(ontleedOntvangerTekst(b.cc)),
    bcc: combineerOntvangerTekst(ontleedOntvangerTekst(b.bcc)),
  };
}
