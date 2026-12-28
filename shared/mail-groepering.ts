// Єдиний спільний рушій гнучкого ієрархічного групування пошти, дедуплікації між скриньками,
// згортання групових відправлень та безпечної персоналізації відповідей (MAILGROEP-001).
// Gedeelde zuivere kern voor flexibele e-mailgroepering, ontdubbeling tussen postbussen,
// samenvouwen van groepsverzendingen en veilige gepersonaliseerde sjablonen.
//
// БЕЗ Node/DOM-залежностей — працює однаково на сервері, у браузері та в тестах.

import type { MailFilterRegel } from './mail-acties';
import type { MailKanaalStatus } from './mail-aanbieder-grenzen';

export type MailTekstVeld =
  | 'van'
  | 'aan'
  | 'cc'
  | 'deelnemer'
  | 'onderwerp'
  | 'tekst'
  | 'domein'
  | 'categorie'
  | 'account_sleutel'
  | 'aanbieder'
  | 'adres_lijst';

export type MailTekstOperator =
  | 'bevat'
  | 'gelijk'
  | 'begint_met'
  | 'eindigt_met'
  | 'in_lijst'
  | 'regex';

export type MailBooleaanseVeld = 'heeft_bijlage' | 'ongelezen' | 'ster';

export type MailGroepVoorwaarde =
  | {
      soort: 'voorwaarde';
      veld: MailTekstVeld;
      operator: MailTekstOperator;
      waarde: string;
      /** Для operator === 'in_lijst' або кількох значень. */
      waarden?: string[];
    }
  | {
      soort: 'voorwaarde';
      veld: MailBooleaanseVeld;
      operator: 'waar' | 'onwaar';
    }
  | {
      soort: 'voorwaarde';
      veld: 'datum_bereik';
      vanafMs?: number | null;
      totMs?: number | null;
    };

export type MailGroepMapBron =
  | 'inbox'
  | 'sent'
  | 'unread'
  | 'starred'
  | 'drafts'
  | 'important'
  | 'attachments'
  | 'archive'
  | 'all';

export const MAIL_GROEP_MAP_BRONNEN: readonly {
  id: MailGroepMapBron;
  labelUk: string;
  labelNl: string;
}[] = [
  { id: 'inbox', labelUk: 'Вхідні', labelNl: 'Postvak IN' },
  { id: 'sent', labelUk: 'Надіслані', labelNl: 'Verzonden' },
  { id: 'unread', labelUk: 'Непрочитані', labelNl: 'Ongelezen' },
  { id: 'starred', labelUk: 'Із зірочкою', labelNl: 'Met ster' },
  { id: 'drafts', labelUk: 'Чернетки', labelNl: 'Concepten' },
  { id: 'important', labelUk: 'Важливі', labelNl: 'Belangrijk' },
  { id: 'attachments', labelUk: 'З вкладеннями', labelNl: 'Met bijlagen' },
  { id: 'archive', labelUk: 'Архів', labelNl: 'Archief' },
  { id: 'all', labelUk: 'Уся пошта', labelNl: 'Alle e-mail' },
];

export type MailVastgezetBerichtMeta = {
  onderwerp: string;
  van: string;
  ontvangenOp?: number;
  merk?: string;
  accountAdres?: string;
};

export type MailGroepInsluitingen = {
  afzenders: string[];
  onderwerpen?: string[];
  draden: string[];
  berichten: string[];
  berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
};

export type MailGroepFilterKnoop =
  | MailGroepVoorwaarde
  | {
      soort: 'groep';
      operator: 'ALLE' | 'EEN_VAN';
      kinderen: MailGroepFilterKnoop[];
      mappen?: MailGroepMapBron[];
      labels?: string[];
      kanalen?: string[];
      opgenomen?: Partial<MailGroepInsluitingen>;
      handmatigeVolgorde?: string[];
    }
  | {
      soort: 'niet';
      kind: MailGroepFilterKnoop;
    };

export type MailGroepUitsluitingen = {
  afzenders: string[];
  draden: string[];
  berichten: string[];
};

export type MailGroepDefinitie = {
  id: string;
  naam: string;
  kleur: string;
  icoon?: string;
  ouderGroepId: string | null;
  volgorde: number;
  actief: boolean;
  filter: MailGroepFilterKnoop;
  uitgesloten: MailGroepUitsluitingen;
};

export type MailKanaalVerwijzing = {
  kanaalSleutel: string;
  accountId: string;
  berichtId: string;
  email: string;
  merk: string;
  aanbieder: string;
  status: MailKanaalStatus;
};

export type MailBerichtVoorGroep = {
  id: string;
  draadId: string;
  rfcBerichtId?: string;
  accountSleutel: string;
  accountAdres: string;
  aanbieder: string;
  merk: string;
  kanaalStatus: MailKanaalStatus;
  van: string;
  aan: string;
  cc?: string;
  onderwerp: string;
  uittreksel?: string;
  categorie?: string;
  ontvangenOp: number;
  ongelezen?: boolean;
  ster?: boolean;
  heeftBijlage?: boolean;
  labelIds?: readonly string[];
  uitgaand?: boolean;
  verzendingId?: string;
};

export type MailOndubbeldBericht<T extends MailBerichtVoorGroep = MailBerichtVoorGroep> = T & {
  ontvangenOpKanalen: MailKanaalVerwijzing[];
  dubbelAantal: number;
};

export type MailGroepsverzendingKaart = {
  id: string;
  groepId: string | null;
  modus: 'verborgen_bcc' | 'persoonlijk_1op1' | 'open_cc';
  onderwerp: string;
  totaalOntvangers: number;
  verzondenAantal: number;
  wachtrijAantal: number;
  misluktAantal: number;
  geannuleerdAantal: number;
  antwoordAantal: number;
  aangemaaktOp: number;
  volgendeGeplandOp: number | null;
  kanalen: MailKanaalVerwijzing[];
};

export type MailLijstEenheid<T extends MailBerichtVoorGroep = MailBerichtVoorGroep> =
  | {
      soort: 'bericht';
      sleutel: string;
      sorteerOp: number;
      bericht: MailOndubbeldBericht<T>;
      groepIds: string[];
    }
  | {
      soort: 'groepsverzending';
      sleutel: string;
      sorteerOp: number;
      verzending: MailGroepsverzendingKaart;
      groepIds: string[];
    };

// ------------------------------------------------------------------ 1. Захист регулярних виразів (ReDoS-safe)

export const REGEX_MAX_LENGTE = 240;
const REGEX_TEKST_LIMIET = 1024;
const ACHTERUIT_VERWIJZING_RE = /\\[1-9]|\\k</;
const KIJK_ACHTER_RE = /\(\?<[=!]/;

/**
 * Статичний структурний аналіз регулярного виразу перед компіляцією:
 * відхиляє вкладені квантифікатори на кшталт `(a+)+`, `(.*)*`, `(a|a)+` та зворотні посилання,
 * щоб 10 000 листів не могли заморозити браузер чи сервер.
 */
export function valideerEnCompileerVeiligeRegex(
  patroon: string,
): { ok: true; regex: RegExp } | { ok: false; foutCode: string; fout: readonly [uk: string, nl: string] } {
  const bron = String(patroon ?? '').trim();
  if (!bron) {
    return {
      ok: false,
      foutCode: 'REGEX_LEEG',
      fout: ['Вкажіть регулярний вираз.', 'Geef een reguliere expressie op.'],
    };
  }
  if (bron.length > REGEX_MAX_LENGTE) {
    return {
      ok: false,
      foutCode: 'REGEX_TE_LANG',
      fout: [
        `Регулярний вираз не може перевищувати ${REGEX_MAX_LENGTE} символів.`,
        `Een reguliere expressie mag maximaal ${REGEX_MAX_LENGTE} tekens zijn.`,
      ],
    };
  }
  if (ACHTERUIT_VERWIJZING_RE.test(bron) || KIJK_ACHTER_RE.test(bron)) {
    return {
      ok: false,
      foutCode: 'REGEX_ONVEILIGE_SYNTAX',
      fout: [
        'Заборонені зворотні посилання або ретроспективні перевірки в шаблоні.',
        'Terugverwijzingen of lookbehinds zijn niet toegestaan in een patroon.',
      ],
    };
  }

  // Перевірка глибини дужок та наявності квантифікаторів всередині групи, яку теж квантифікують: ( ... + ... )+
  const stapel: Array<{ heeftKwant: boolean; heeftAlternatief: boolean }> = [];
  let inKlasse = false;
  let laatsteWasKwant = false;
  for (let i = 0; i < bron.length; i += 1) {
    const c = bron[i];
    if (c === '\\') {
      i += 1;
      laatsteWasKwant = false;
      continue;
    }
    if (inKlasse) {
      if (c === ']') inKlasse = false;
      continue;
    }
    if (c === '[') {
      inKlasse = true;
      laatsteWasKwant = false;
      continue;
    }
    if (c === '(') {
      stapel.push({ heeftKwant: false, heeftAlternatief: false });
      laatsteWasKwant = false;
      continue;
    }
    if (c === ')') {
      const groep = stapel.pop();
      const volgende = bron[i + 1] || '';
      const groepGekwantificeerd = volgende === '+' || volgende === '*' || volgende === '?' || volgende === '{';
      if (groep && groepGekwantificeerd && (groep.heeftKwant || groep.heeftAlternatief)) {
        return {
          ok: false,
          foutCode: 'REGEX_REDOS_RISICO',
          fout: [
            'Шаблон містить вкладені повторення (ризик зависання на великих листах). Спростіть групу без зовнішнього +, * або {n}.',
            'Het patroon bevat geneste herhalingen (risico op vastlopen). Vereenvoudig de groep zonder buitenste +, * of {n}.',
          ],
        };
      }
      if (stapel.length > 0 && (groep?.heeftKwant || groepGekwantificeerd)) {
        stapel[stapel.length - 1].heeftKwant = true;
      }
      laatsteWasKwant = false;
      continue;
    }
    if (c === '|' && stapel.length > 0) {
      stapel[stapel.length - 1].heeftAlternatief = true;
      laatsteWasKwant = false;
      continue;
    }
    if (c === '+' || c === '*' || c === '{') {
      if (c === '{' && !/^\{\d+,?\d*\}/.test(bron.slice(i))) {
        laatsteWasKwant = false;
        continue;
      }
      if (laatsteWasKwant) {
        return {
          ok: false,
          foutCode: 'REGEX_REDOS_RISICO',
          fout: [
            'Подвійні повторення поспіль заборонені в шаблоні.',
            'Opeenvolgende kwantoren zijn niet toegestaan in het patroon.',
          ],
        };
      }
      if (stapel.length > 0) stapel[stapel.length - 1].heeftKwant = true;
      laatsteWasKwant = true;
      continue;
    }
    laatsteWasKwant = c === '?';
  }

  try {
    return { ok: true, regex: new RegExp(bron, 'i') };
  } catch {
    return {
      ok: false,
      foutCode: 'REGEX_ONGELDIG',
      fout: ['Некоректний синтаксис регулярного виразу.', 'Ongeldige syntaxis van de reguliere expressie.'],
    };
  }
}

// ------------------------------------------------------------------ 2. Валідація дерева груп (цикли та топологія)

export const MAX_GROEP_BOOM_DIEPTE = 32;

export function valideerGroepBoomGeenCyclus(
  groepen: readonly Pick<MailGroepDefinitie, 'id' | 'ouderGroepId' | 'volgorde' | 'naam'>[],
):
  | { ok: true; gesorteerdeIds: string[]; dieptes: Map<string, number> }
  | { ok: false; foutCode: 'GROEP_CYCLUS' | 'GROEP_TE_DIEP' | 'GROEP_DUBBELE_ID'; groepId: string } {
  const perId = new Map<string, Pick<MailGroepDefinitie, 'id' | 'ouderGroepId' | 'volgorde' | 'naam'>>();
  for (const g of groepen) {
    if (perId.has(g.id)) return { ok: false, foutCode: 'GROEP_DUBBELE_ID', groepId: g.id };
    perId.set(g.id, g);
  }

  const staat = new Map<string, 'bezig' | 'klaar'>();
  const dieptes = new Map<string, number>();
  const uit: string[] = [];

  const bezoek = (id: string, pad: number): { ok: true } | { ok: false; foutCode: 'GROEP_CYCLUS' | 'GROEP_TE_DIEP'; groepId: string } => {
    const s = staat.get(id);
    if (s === 'klaar') return { ok: true };
    if (s === 'bezig') return { ok: false, foutCode: 'GROEP_CYCLUS', groepId: id };
    if (pad > MAX_GROEP_BOOM_DIEPTE) return { ok: false, foutCode: 'GROEP_TE_DIEP', groepId: id };

    const g = perId.get(id);
    if (!g) return { ok: true };
    if (g.ouderGroepId && g.ouderGroepId === g.id) return { ok: false, foutCode: 'GROEP_CYCLUS', groepId: g.id };

    staat.set(id, 'bezig');
    let eigenDiepte = 0;
    if (g.ouderGroepId && perId.has(g.ouderGroepId)) {
      const res = bezoek(g.ouderGroepId, pad + 1);
      if (!res.ok) return res;
      eigenDiepte = (dieptes.get(g.ouderGroepId) ?? 0) + 1;
      if (eigenDiepte >= MAX_GROEP_BOOM_DIEPTE) {
        return { ok: false, foutCode: 'GROEP_TE_DIEP', groepId: id };
      }
    }
    staat.set(id, 'klaar');
    dieptes.set(id, eigenDiepte);
    uit.push(id);
    return { ok: true };
  };

  const gesorteerd = [...groepen].sort((a, b) => a.volgorde - b.volgorde || a.naam.localeCompare(b.naam));
  for (const g of gesorteerd) {
    const res = bezoek(g.id, 0);
    if (!res.ok) return res;
  }
  return { ok: true, gesorteerdeIds: uit, dieptes };
}

// ------------------------------------------------------------------ 3. Компіляція й обчислення фільтра групи на льоту

function normaal(v: unknown): string {
  return String(v ?? '').trim().toLowerCase();
}

export function domeinenUitAdresTekst(raw: string): string[] {
  const s = String(raw || '').toLowerCase();
  const uit = new Set<string>();
  for (const m of s.matchAll(/[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,63})/g)) {
    uit.add(m[1]);
  }
  return [...uit];
}

const GROEP_PREFIX_SNEEUWBAL_RE =
  /^\s*(?:відповідь\s+(?:у\s+)?груп[іа][м]?\s*(?:\(\d+\))?\s*:|antwoord\s+aan\s+groep(?:en)?\s*(?:\(\d+\))?\s*:)\s*(?:[^:—·\n]{1,80}?\s*(?::|—|·)\s*(?=\S))?/i;

export function normaliseerOnderwerpKern(onderwerp: string): string {
  let s = String(onderwerp || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 8; i += 1) {
    const volgende = s
      .replace(/^(?:\s*(?:re|fw|fwd|aw|tr|sv|vs|відп|пер)\s*(?:\[\d+\])?\s*:\s*)+/i, '')
      .replace(GROEP_PREFIX_SNEEUWBAL_RE, '')
      .trim();
    if (volgende === s) break;
    s = volgende;
  }
  return s;
}

export function normaliseerAntwoordOnderwerp(
  ruw: string,
  metRePrefix = true,
): string {
  const kern = normaliseerOnderwerpKern(ruw);
  if (!kern) return '';
  return metRePrefix ? `Re: ${kern}` : kern;
}

export function verzamelDraadOnderwerpenVoorBerichten(
  berichten: readonly Pick<MailBerichtVoorGroep, 'id' | 'draadId' | 'onderwerp' | 'van' | 'aan' | 'cc' | 'ontvangenOp' | 'uitgaand'>[],
  eigenAdressen?: ReadonlySet<string>,
): {
  uniekeOnderwerpen: string[];
  onderwerpPerEmail: Record<string, string>;
  draadIdPerEmail: Record<string, string>;
} {
  const gesorteerd = [...berichten].sort((a, b) => (b.ontvangenOp || 0) - (a.ontvangenOp || 0));
  const gezienOnd = new Set<string>();
  const uniekeOnderwerpen: string[] = [];
  const onderwerpPerEmail: Record<string, string> = {};
  const draadIdPerEmail: Record<string, string> = {};

  const bareEmails = (raw: string): string[] => {
    const out: string[] = [];
    for (const m of String(raw || '').toLowerCase().matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}/g)) {
      if (!out.includes(m[0])) out.push(m[0]);
    }
    return out;
  };

  for (const b of gesorteerd) {
    const genorm = normaliseerAntwoordOnderwerp(b.onderwerp || '', true);
    const kernL = normaliseerOnderwerpKern(b.onderwerp || '').toLowerCase();
    if (genorm && kernL && !gezienOnd.has(kernL)) {
      gezienOnd.add(kernL);
      uniekeOnderwerpen.push(genorm);
    }
    const kandidaten = [
      ...(b.uitgaand ? [] : bareEmails(b.van)),
      ...bareEmails(b.aan || ''),
      ...bareEmails(b.cc || ''),
    ].filter((em) => !eigenAdressen || !eigenAdressen.has(em));
    for (const email of kandidaten) {
      if (genorm && !onderwerpPerEmail[email]) onderwerpPerEmail[email] = genorm;
      if (b.draadId && !draadIdPerEmail[email]) draadIdPerEmail[email] = b.draadId;
    }
  }
  return { uniekeOnderwerpen, onderwerpPerEmail, draadIdPerEmail };
}

export function mailAdressenUitTekst(raw: string): string[] {
  const s = String(raw || '').toLowerCase();
  const uit = new Set<string>();
  for (const m of s.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}/g)) {
    uit.add(m[0]);
  }
  return [...uit];
}

type GecompileerdeFilter = (bericht: MailBerichtVoorGroep, meta: {
  vanL: string;
  aanL: string;
  ccL: string;
  deelnemersL: string;
  onderwerpL: string;
  tekstL: string;
  domeinen: string[];
  adressen: string[];
}) => boolean;

export function berichtSleutelsVoorGroep(
  b: Pick<MailBerichtVoorGroep, 'id' | 'rfcBerichtId'>,
): string[] {
  const uit = [String(b.id || '').trim()];
  const rfc = normaliseerRfcBerichtId(b.rfcBerichtId);
  if (rfc) uit.push(`rfc:${rfc}`);
  return [...new Set(uit.filter(Boolean))];
}

export function verzamelVoorouderGroepIds(
  groepen: readonly Pick<MailGroepDefinitie, 'id' | 'ouderGroepId'>[],
  groepId: string,
): string[] {
  const perId = new Map(groepen.map((g) => [g.id, g]));
  const keten: string[] = [];
  const gezien = new Set<string>();
  let cur: string | null = groepId;
  while (cur && !gezien.has(cur) && perId.has(cur)) {
    gezien.add(cur);
    keten.push(cur);
    cur = perId.get(cur)?.ouderGroepId || null;
  }
  return keten;
}

export function pastBerichtBijMapBron(
  b: MailBerichtVoorGroep,
  mapBron: MailGroepMapBron,
): boolean {
  const labels = new Set((b.labelIds || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean));
  if (mapBron === 'all') return !labels.has('TRASH') && !labels.has('SPAM');
  if (mapBron === 'unread') return Boolean(b.ongelezen) || labels.has('UNREAD');
  if (mapBron === 'starred') return Boolean(b.ster) || labels.has('STARRED');
  if (mapBron === 'attachments') return Boolean(b.heeftBijlage);
  if (mapBron === 'sent') return Boolean(b.uitgaand) || labels.has('SENT');
  if (mapBron === 'drafts') return labels.has('DRAFT') || labels.has('DRAFTS');
  if (mapBron === 'important') return labels.has('IMPORTANT');
  if (mapBron === 'archive') {
    return (
      !labels.has('INBOX')
      && !labels.has('SENT')
      && !labels.has('DRAFT')
      && !labels.has('DRAFTS')
      && !labels.has('TRASH')
      && !labels.has('SPAM')
    );
  }
  if (labels.has('TRASH') || labels.has('SPAM')) return false;
  if (labels.has('INBOX')) return true;
  return !labels.size && !b.uitgaand;
}

export function heeftActieveFilterVoorwaarden(knoop: MailGroepFilterKnoop): boolean {
  if (!knoop || typeof knoop !== 'object') return false;
  if (knoop.soort === 'niet') return heeftActieveFilterVoorwaarden(knoop.kind);
  if (knoop.soort === 'groep') {
    return (knoop.kinderen || []).some(heeftActieveFilterVoorwaarden);
  }
  if (knoop.veld === 'datum_bereik') {
    return (
      (typeof knoop.vanafMs === 'number' && Number.isFinite(knoop.vanafMs))
      || (typeof knoop.totMs === 'number' && Number.isFinite(knoop.totMs))
    );
  }
  if (knoop.veld === 'heeft_bijlage' || knoop.veld === 'ongelezen' || knoop.veld === 'ster') return true;
  if (!('waarde' in knoop)) return false;
  if (Array.isArray(knoop.waarden) && knoop.waarden.some((v) => String(v || '').trim().length > 0)) return true;
  return String(knoop.waarde || '').trim().length > 0;
}

export function compileerGroepFilter(knoop: MailGroepFilterKnoop): GecompileerdeFilter {
  if (!knoop || typeof knoop !== 'object') return () => false;
  if (knoop.soort === 'niet') {
    const kindFn = compileerGroepFilter(knoop.kind);
    return (b, m) => !kindFn(b, m);
  }
  if (knoop.soort === 'groep') {
    const actieveKinderen = (knoop.kinderen || []).filter(heeftActieveFilterVoorwaarden);
    const kinderen = actieveKinderen.map(compileerGroepFilter);
    const mappen = (knoop.mappen || []).filter(Boolean);
    const labels = (knoop.labels || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
    const kanalen = new Set((knoop.kanalen || []).map(normaal).filter(Boolean));
    const opgenomen = knoop.opgenomen || {};
    const opgenomenBerichten = new Set((opgenomen.berichten || []).map((x) => String(x || '').trim()).filter(Boolean));
    const opgenomenDraden = new Set((opgenomen.draden || []).map((x) => String(x || '').trim()).filter(Boolean));
    const opgenomenAfz = new Set((opgenomen.afzenders || []).map(normaal).filter(Boolean));
    const opgenomenOnd = (opgenomen.onderwerpen || [])
      .map((x) => normaliseerOnderwerpKern(String(x || '')).toLowerCase())
      .filter(Boolean);

    const heeftBronScope = mappen.length > 0 || labels.length > 0 || kanalen.size > 0;
    const heeftDirectePinnen = opgenomenBerichten.size > 0 || opgenomenDraden.size > 0;
    const heeftAfz = opgenomenAfz.size > 0;
    const heeftOnd = opgenomenOnd.length > 0;
    const heeftInsluit = heeftAfz || heeftOnd;
    const heeftRegels = kinderen.length > 0;

    if (!heeftBronScope && !heeftDirectePinnen && !heeftInsluit && !heeftRegels) {
      return () => false;
    }

    return (b, m) => {
      if (heeftDirectePinnen) {
        if (berichtSleutelsVoorGroep(b).some((s) => opgenomenBerichten.has(s))) return true;
        if (b.draadId && opgenomenDraden.has(b.draadId)) return true;
      }
      if (!heeftBronScope && !heeftInsluit && !heeftRegels) return false;

      if (mappen.length > 0 && !mappen.some((mb) => pastBerichtBijMapBron(b, mb))) return false;
      if (labels.length > 0) {
        const bLabels = new Set((b.labelIds || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean));
        if (!labels.some((lbl) => bLabels.has(lbl))) return false;
      }
      if (kanalen.size > 0) {
        const sleutel = normaal(b.accountSleutel || b.accountAdres);
        if (!kanalen.has(sleutel)) return false;
      }

      if (!heeftInsluit && !heeftRegels) return true;

      const afzMatch = heeftAfz && mailAdressenUitTekst(b.van).some((a) => opgenomenAfz.has(a));
      const ondMatch =
        heeftOnd &&
        (() => {
          const kernL = normaliseerOnderwerpKern(b.onderwerp || '').toLowerCase();
          return opgenomenOnd.some((pat) => (kernL && kernL === pat) || m.onderwerpL.includes(pat));
        })();
      const insluitMatch = (heeftAfz && afzMatch) || (heeftOnd && ondMatch);
      let regelMatch = false;
      if (heeftRegels) {
        if (knoop.operator === 'EEN_VAN') {
          regelMatch = kinderen.some((fn) => fn(b, m));
        } else {
          regelMatch = kinderen.every((fn) => fn(b, m));
        }
      }
      if (heeftInsluit && heeftRegels) {
        return knoop.operator === 'EEN_VAN' ? insluitMatch || regelMatch : insluitMatch && regelMatch;
      }
      return heeftInsluit ? insluitMatch : regelMatch;
    };
  }

  // Листок: voorwaarde
  if (knoop.veld === 'datum_bereik') {
    const vanaf = typeof knoop.vanafMs === 'number' && Number.isFinite(knoop.vanafMs) ? knoop.vanafMs : null;
    const tot = typeof knoop.totMs === 'number' && Number.isFinite(knoop.totMs) ? knoop.totMs : null;
    if (vanaf === null && tot === null) return () => true;
    return (b) => {
      const ts = Number(b.ontvangenOp || 0);
      if (vanaf !== null && ts < vanaf) return false;
      if (tot !== null && ts > tot) return false;
      return true;
    };
  }
  if (knoop.veld === 'heeft_bijlage' || knoop.veld === 'ongelezen' || knoop.veld === 'ster') {
    const verwacht = knoop.operator === 'waar';
    const veld = knoop.veld;
    return (b) => {
      const v = veld === 'heeft_bijlage' ? Boolean(b.heeftBijlage) : veld === 'ongelezen' ? Boolean(b.ongelezen) : Boolean(b.ster);
      return v === verwacht;
    };
  }

  if (!('waarde' in knoop)) {
    return () => false;
  }
  const tk = knoop;
  const lijst = (tk.waarden && tk.waarden.length ? tk.waarden : String(tk.waarde || '').split(/[\s,;]+/))
    .map(normaal)
    .filter(Boolean);
  const lijstSet = new Set(lijst);
  const enkele = normaal(tk.waarde);
  const regexComp = tk.operator === 'regex' ? valideerEnCompileerVeiligeRegex(tk.waarde) : null;
  const regex = regexComp && regexComp.ok ? regexComp.regex : null;

  return (b, m) => {
    if (tk.operator === 'regex' && !regex) return false;
    if (tk.veld === 'domein') {
      if (tk.operator === 'in_lijst') return m.domeinen.some((d) => lijstSet.has(d));
      if (tk.operator === 'gelijk') return Boolean(enkele) && m.domeinen.includes(enkele);
      if (tk.operator === 'regex' && regex) return m.domeinen.some((d) => regex.test(d.slice(0, REGEX_TEKST_LIMIET)));
      return Boolean(enkele) && m.domeinen.some((d) => d.includes(enkele));
    }
    if (tk.veld === 'adres_lijst') {
      return m.adressen.some((a) => {
        if (tk.operator === 'in_lijst' || tk.operator === 'gelijk') return lijstSet.has(a) || a === enkele;
        if (tk.operator === 'regex' && regex) return regex.test(a.slice(0, REGEX_TEKST_LIMIET));
        if (tk.operator === 'begint_met') return a.startsWith(enkele);
        if (tk.operator === 'eindigt_met') return a.endsWith(enkele);
        return a.includes(enkele);
      });
    }

    let bron = '';
    if (tk.veld === 'van') bron = m.vanL;
    else if (tk.veld === 'aan') bron = m.aanL;
    else if (tk.veld === 'cc') bron = m.ccL;
    else if (tk.veld === 'deelnemer') bron = m.deelnemersL;
    else if (tk.veld === 'onderwerp') bron = m.onderwerpL;
    else if (tk.veld === 'tekst') bron = m.tekstL;
    else if (tk.veld === 'categorie') bron = normaal(b.categorie || '');
    else if (tk.veld === 'account_sleutel') bron = normaal(b.accountSleutel || b.accountAdres);
    else if (tk.veld === 'aanbieder') bron = normaal(b.aanbieder);

    if (tk.operator === 'in_lijst') {
      for (const item of lijst) if (bron === item || bron.includes(item)) return true;
      return false;
    }
    if (!enkele && tk.operator !== 'regex') return false;
    if (tk.operator === 'gelijk') return bron === enkele || (tk.veld === 'van' && mailAdressenUitTekst(bron).includes(enkele));
    if (tk.operator === 'begint_met') return bron.startsWith(enkele);
    if (tk.operator === 'eindigt_met') return bron.endsWith(enkele);
    if (tk.operator === 'regex' && regex) return regex.test(bron.slice(0, REGEX_TEKST_LIMIET));
    return bron.includes(enkele);
  };
}

function isUitgesloten(b: MailBerichtVoorGroep, uitgesloten: MailGroepUitsluitingen, vanAdressen: string[]): boolean {
  if (uitgesloten.berichten.length && berichtSleutelsVoorGroep(b).some((s) => uitgesloten.berichten.includes(s))) return true;
  if (uitgesloten.draden.length && b.draadId && uitgesloten.draden.includes(b.draadId)) return true;
  if (uitgesloten.afzenders.length) {
    const afzSet = new Set(uitgesloten.afzenders.map(normaal));
    if (vanAdressen.some((a) => afzSet.has(a))) return true;
  }
  return false;
}

export type GroepLidmaatschapUitkomst = {
  perBericht: Map<string, string[]>;
  perGroep: Map<string, string[]>;
  zonderGroepIds: string[];
  duurMs: number;
};

/**
 * Обчислює належність усіх листів до дерева груп на льоту (без копіювання листів).
 * Гарантії:
 *  - підгрупа перевіряється ТІЛЬКИ якщо лист увійшов до її батьківської групи (успадкування дерева);
 *  - один лист може належати 0, 1 або багатьом групам одночасно;
 *  - листи, що не підійшли жодній групі, потрапляють у `zonderGroepIds` і ніколи не губляться.
 */
export function berekenGroepLidmaatschap(
  berichten: readonly MailBerichtVoorGroep[],
  groepen: readonly MailGroepDefinitie[],
): GroepLidmaatschapUitkomst {
  const t0 = performance.now();
  const actieve = groepen.filter((g) => g.actief !== false);
  const boom = valideerGroepBoomGeenCyclus(actieve);
  const volgordeIds = boom.ok ? boom.gesorteerdeIds : actieve.map((g) => g.id);

  const groepPerId = new Map<string, MailGroepDefinitie>();
  const compiled = new Map<string, GecompileerdeFilter>();
  const perGroep = new Map<string, string[]>();

  for (const g of actieve) {
    groepPerId.set(g.id, g);
    compiled.set(g.id, compileerGroepFilter(g.filter));
    perGroep.set(g.id, []);
  }

  const perBericht = new Map<string, string[]>();
  const zonderGroepIds: string[] = [];

  for (let i = 0; i < berichten.length; i += 1) {
    const b = berichten[i];
    const vanL = normaal(b.van);
    const aanL = normaal(b.aan);
    const ccL = normaal(b.cc || '');
    const deelnemersL = `${vanL} ${aanL} ${ccL}`;
    const onderwerpL = normaal(b.onderwerp);
    const tekstL = normaal(b.uittreksel || '');
    const vanAdressen = mailAdressenUitTekst(vanL);
    const adressen = mailAdressenUitTekst(deelnemersL);
    const domeinen = domeinenUitAdresTekst(deelnemersL);
    const meta = { vanL, aanL, ccL, deelnemersL, onderwerpL, tekstL, domeinen, adressen };

    const pastInGroep = new Map<string, boolean>();
    const gematcht: string[] = [];

    for (let k = 0; k < volgordeIds.length; k += 1) {
      const gid = volgordeIds[k];
      const g = groepPerId.get(gid);
      if (!g) continue;
      if (g.ouderGroepId && groepPerId.has(g.ouderGroepId) && !pastInGroep.get(g.ouderGroepId)) {
        pastInGroep.set(gid, false);
        continue;
      }
      if (isUitgesloten(b, g.uitgesloten || { afzenders: [], draden: [], berichten: [] }, vanAdressen)) {
        pastInGroep.set(gid, false);
        continue;
      }
      const fn = compiled.get(gid);
      const ok = fn ? fn(b, meta) : false;
      pastInGroep.set(gid, ok);
      if (ok) {
        gematcht.push(gid);
        perGroep.get(gid)!.push(b.id);
      }
    }

    perBericht.set(b.id, gematcht);
    if (gematcht.length === 0) zonderGroepIds.push(b.id);
  }

  return { perBericht, perGroep, zonderGroepIds, duurMs: performance.now() - t0 };
}

/** Адаптер зворотної сумісності: перетворює старе правило `MailFilterRegel` у нову групу єдиного рушія. */
export function vanOudeMailFilterRegel(oud: MailFilterRegel): MailGroepDefinitie {
  const c = oud.conditions || {};
  const kinderen: MailGroepFilterKnoop[] = [];
  if (c.fromEmail) kinderen.push({ soort: 'voorwaarde', veld: 'van', operator: 'gelijk', waarde: c.fromEmail });
  if (c.fromDomain) kinderen.push({ soort: 'voorwaarde', veld: 'domein', operator: 'gelijk', waarde: c.fromDomain });
  if (c.subjectContains) kinderen.push({ soort: 'voorwaarde', veld: 'onderwerp', operator: 'bevat', waarde: c.subjectContains });
  return {
    id: `regel:${oud.id}`,
    naam: oud.name,
    kleur: '#2F6F73',
    ouderGroepId: null,
    volgorde: 0,
    actief: oud.enabled !== false,
    filter: {
      soort: 'groep',
      operator: oud.match === 'any' ? 'EEN_VAN' : 'ALLE',
      kinderen,
    },
    uitgesloten: { afzenders: [], draden: [], berichten: [] },
  };
}

// ------------------------------------------------------------------ 4. Дедуплікація вхідних і згортання групових відправлень

export function normaliseerRfcBerichtId(raw: unknown): string {
  return String(raw ?? '').trim().replace(/^<+|>+$/g, '').toLowerCase();
}

/**
 * Склеює точні вхідні копії одного зовнішнього листа (однаковий `rfcBerichtId`), який прийшов
 * на дві різні скриньки власника одночасно. Вибирає основний активний канал, зберігаючи всі бейджі каналів.
 */
export function ontdubbelInkomendeBerichten<T extends MailBerichtVoorGroep>(
  berichten: readonly T[],
): MailOndubbeldBericht<T>[] {
  const perSleutel = new Map<string, MailOndubbeldBericht<T>>();
  const resultaat: MailOndubbeldBericht<T>[] = [];

  for (const b of berichten) {
    const rfc = normaliseerRfcBerichtId(b.rfcBerichtId);
    const kanaal: MailKanaalVerwijzing = {
      kanaalSleutel: b.accountSleutel,
      accountId: b.accountSleutel,
      berichtId: b.id,
      email: b.accountAdres,
      merk: b.merk,
      aanbieder: b.aanbieder,
      status: b.kanaalStatus,
    };

    if (!rfc || b.verzendingId) {
      resultaat.push({ ...b, ontvangenOpKanalen: [kanaal], dubbelAantal: 1 });
      continue;
    }

    const sleutel = `${b.uitgaand ? 'out' : 'in'}:${rfc}`;
    const bestaand = perSleutel.get(sleutel);
    if (!bestaand) {
      const nieuw: MailOndubbeldBericht<T> = { ...b, ontvangenOpKanalen: [kanaal], dubbelAantal: 1 };
      perSleutel.set(sleutel, nieuw);
      resultaat.push(nieuw);
      continue;
    }

    if (!bestaand.ontvangenOpKanalen.some((k) => k.kanaalSleutel === kanaal.kanaalSleutel)) {
      bestaand.ontvangenOpKanalen.push(kanaal);
      bestaand.dubbelAantal = bestaand.ontvangenOpKanalen.length;
    }
    // Якщо поточна копія з активної скриньки, а перша була з відключеної — робимо активну основною, не гублячи обидва значки.
    if (bestaand.kanaalStatus !== 'verbonden' && b.kanaalStatus === 'verbonden') {
      const idx = resultaat.indexOf(bestaand);
      const bijgewerkt: MailOndubbeldBericht<T> = {
        ...b,
        ontvangenOpKanalen: bestaand.ontvangenOpKanalen,
        dubbelAantal: bestaand.dubbelAantal,
      };
      perSleutel.set(sleutel, bijgewerkt);
      if (idx >= 0) resultaat[idx] = bijgewerkt;
    }
  }

  return resultaat;
}

/**
 * Згортає всі вихідні персоналізовані/пакетні листи зі спільним `verzendingId` в одну картку групового відправлення,
 * щоб 10 000 персональних листів ніколи не плодили 10 000 двійників у списку.
 */
export function vouwGroepsverzendingenSamen<T extends MailBerichtVoorGroep>(invoer: {
  berichten: readonly MailOndubbeldBericht<T>[];
  lidmaatschap: GroepLidmaatschapUitkomst;
  verzendingen: readonly MailGroepsverzendingKaart[];
}): MailLijstEenheid<T>[] {
  const verzendingMap = new Map<string, MailGroepsverzendingKaart>();
  for (const v of invoer.verzendingen) verzendingMap.set(v.id, v);
  const ingevouwen = new Set<string>();
  const eenheden: MailLijstEenheid<T>[] = [];

  for (const b of invoer.berichten) {
    const vid = b.verzendingId ? String(b.verzendingId) : '';
    const vKaart = vid ? verzendingMap.get(vid) : undefined;
    if (vid && vKaart) {
      if (ingevouwen.has(vid)) continue;
      ingevouwen.add(vid);
      eenheden.push({
        soort: 'groepsverzending',
        sleutel: `gv:${vid}`,
        sorteerOp: Math.max(vKaart.aangemaaktOp, Number(b.ontvangenOp || 0)),
        verzending: vKaart,
        groepIds: vKaart.groepId ? [vKaart.groepId] : (invoer.lidmaatschap.perBericht.get(b.id) || []),
      });
      continue;
    }
    eenheden.push({
      soort: 'bericht',
      sleutel: `b:${b.id}`,
      sorteerOp: Number(b.ontvangenOp || 0),
      bericht: b,
      groepIds: invoer.lidmaatschap.perBericht.get(b.id) || [],
    });
  }

  for (const v of invoer.verzendingen) {
    if (!ingevouwen.has(v.id)) {
      eenheden.push({
        soort: 'groepsverzending',
        sleutel: `gv:${v.id}`,
        sorteerOp: v.aangemaaktOp,
        verzending: v,
        groepIds: v.groepId ? [v.groepId] : [],
      });
    }
  }

  eenheden.sort((a, b) => b.sorteerOp - a.sorteerOp);
  return eenheden;
}

// ------------------------------------------------------------------ 5. Персоналізовані групові відповіді (без витоку й XSS)

export type PersoonlijkeSjabloonContext = {
  naam?: string;
  email: string;
  bedrijf?: string;
  laatsteBerichtCitaat?: string;
  onderwerp?: string;
};

const htmlOntsnap = (s: string) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function vulPersoonlijkSjabloonIn(invoer: {
  onderwerpSjabloon: string;
  tekstSjabloon: string;
  htmlSjabloon?: string;
  context: PersoonlijkeSjabloonContext;
}): { onderwerp: string; plainText: string; html: string } {
  const email = String(invoer.context.email || '').trim().toLowerCase();
  const ruweNaam = String(invoer.context.naam || '').trim() || email.split('@')[0] || '';
  const voornaam = ruweNaam.split(/\s+/)[0] || ruweNaam;
  const bedrijf = String(invoer.context.bedrijf || '').trim() || (email.includes('@') ? email.split('@')[1] : '');
  const citaat = String(invoer.context.laatsteBerichtCitaat || '').trim();
  const bronOnderwerp = String(invoer.context.onderwerp || '').trim();

  const vervang = (tekst: string, alsHtml: boolean): string =>
    String(tekst ?? '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, ruweSleutel) => {
      const k = String(ruweSleutel || '').trim().toLowerCase();
      let waarde = '';
      if (k === "ім'я" || k === 'ім’я' || k === 'naam' || k === 'повне_ім_я') waarde = ruweNaam;
      else if (k === "перше_ім'я" || k === 'перше_ім’я' || k === 'voornaam') waarde = voornaam;
      else if (k === 'ел_пошта' || k === 'пошта' || k === 'email') waarde = email;
      else if (k === 'компанія' || k === 'фірма' || k === 'bedrijf') waarde = bedrijf;
      else if (k === 'останній_лист' || k === 'контекст' || k === 'laatste_bericht') waarde = citaat;
      else if (k === 'тема' || k === 'onderwerp') waarde = bronOnderwerp;
      return alsHtml ? htmlOntsnap(waarde) : waarde;
    });

  const onderwerp = vervang(invoer.onderwerpSjabloon, false).replace(/[\r\n\0]+/g, ' ').trim();
  const plainText = vervang(invoer.tekstSjabloon, false).trim();
  const htmlBasis = invoer.htmlSjabloon && invoer.htmlSjabloon.trim()
    ? vervang(invoer.htmlSjabloon, true)
    : `<p>${htmlOntsnap(plainText).replace(/\r?\n\r?\n/g, '</p><p>').replace(/\r?\n/g, '<br>')}</p>`;

  return { onderwerp, plainText, html: htmlBasis };
}

// ------------------------------------------------------------------ 6. Міжпристроєва серверна пам'ять станів робочого простору (ПК ↔ Смартфон)

export type MailGroepBewerkerTab = 'mappen' | 'afzenders' | 'onderwerpen' | 'berichten' | 'regels';
export type MailGroepVensterSleutel = `groep:${string}` | 'bewerker' | 'antwoord' | 'snelle-instellingen';

export type MailGroepBewerkerConcept = {
  sleutel: string;
  bijgewerktOp: number;
  tab: MailGroepBewerkerTab;
  naam: string;
  icoon: string;
  beschrijving: string;
  kleur: string;
  ouderGroepId: string;
  actief: boolean;
  standaardModus: 'verborgen_bcc' | 'persoonlijk_1op1' | 'open_cc';
  standaardKanaal: string;
  filterBoom: Extract<MailGroepFilterKnoop, { soort: 'groep' }>;
  uitgesloten: MailGroepUitsluitingen;
  gewist?: boolean;
};

export type MailGroepAntwoordConcept = {
  groepId: string;
  bijgewerktOp: number;
  doelGroepId: string;
  modus: 'verborgen_bcc' | 'persoonlijk_1op1' | 'open_cc';
  onderwerp: string;
  tekst: string;
  uitgeslotenEmails: string[];
  extraAdressenTekst: string;
  vasteAfzenderKanaal: string;
  conceptId?: string;
  toTekst?: string;
  ccTekst?: string;
  bccTekst?: string;
  ontvangerAangepast?: boolean;
  rolPerEmail?: Record<string, 'to' | 'cc' | 'bcc'>;
  aangepasteEmails?: Record<string, string>;
  extraGroepIds?: string[];
  extraBerichtIds?: string[];
  bewaarDraadOnderwerp?: boolean;
  onderwerpPils?: string[];
  open?: boolean;
  doel?: 'groep' | 'subgroep' | 'selectie' | 'allen' | 'bericht';
  subgroepId?: string;
  focusBerichtId?: string;
  gewist?: boolean;
};

export type MailGroepenSorteerModus = 'handmatig' | 'az' | 'aantal' | 'recent' | 'activiteit';

export type MailGroepEigenLogo = {
  id: string;
  naam: string;
  dataUrl: string;
};

export type MailGroepAntwoordMandje = {
  groepIds: string[];
  berichtIds: string[];
};

export type MailVerzendAlias = {
  id: string;
  email: string;
  weergaveNaam: string;
  viaKanaalSleutel: string;
  groepIds?: string[];
};

export type MailGroepenWerkruimteServerStaat = {
  v: 1;
  bijgewerktOp: number;
  actieveGroepId: string;
  actiefKanaalFilter: string;
  openGroepVensterIds: string[];
  geminimaliseerdIds: string[];
  dokPositie: { left: number; top: number } | null;
  bewerkerOpen: boolean;
  bewerkerGroepId: string | null;
  bewerkerOuderId: string | null;
  antwoordGroepId: string | null;
  snelleInstellingenOpen: boolean;
  sleepModus: 'verplaatsen' | 'kopieren';
  bewerkerConcepten: Record<string, MailGroepBewerkerConcept>;
  antwoordConcepten: Record<string, MailGroepAntwoordConcept>;
  groepenSorteerModus?: MailGroepenSorteerModus;
  ingeklapteGroepIds?: string[];
  ingeklapteVensterIds?: string[];
  groepenSectieOpen?: boolean;
  kanalenBalkOpen?: boolean;
  groeperenInMappen?: boolean;
  recenteKleuren?: string[];
  recenteIconen?: string[];
  populaireIconen?: Record<string, number>;
  eigenLogos?: MailGroepEigenLogo[];
  antwoordMandje?: MailGroepAntwoordMandje;
  verzendAliassen?: MailVerzendAlias[];
};

const SCHOON_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function schoonStaatTekst(v: unknown, max: number): string {
  return String(v ?? '').replace(SCHOON_CTRL_RE, '').trim().slice(0, max);
}

function normTijd(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(9_999_999_999_999, Math.trunc(n));
}

function normModus(v: unknown): 'verborgen_bcc' | 'persoonlijk_1op1' | 'open_cc' {
  if (v === 'persoonlijk_1op1' || v === 'open_cc') return v;
  return 'verborgen_bcc';
}

function normTab(v: unknown): MailGroepBewerkerTab {
  if (v === 'mappen' || v === 'afzenders' || v === 'onderwerpen' || v === 'berichten' || v === 'regels') return v;
  return 'mappen';
}

function normStrengLijst(raw: unknown, maxLen: number, maxItems: number, lower = false): string[] {
  if (!Array.isArray(raw)) return [];
  const uit: string[] = [];
  const gezien = new Set<string>();
  for (const item of raw) {
    if (uit.length >= maxItems) break;
    let s = schoonStaatTekst(item, maxLen);
    if (lower) s = s.toLowerCase();
    if (!s || gezien.has(s)) continue;
    gezien.add(s);
    uit.push(s);
  }
  return uit;
}

function normUitsluitingenStaat(raw: unknown): MailGroepUitsluitingen {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    afzenders: normStrengLijst(o.afzenders, 320, 500, true),
    draden: normStrengLijst(o.draden, 300, 500),
    berichten: normStrengLijst(o.berichten, 300, 1000),
  };
}

function normMetaStaat(
  raw: unknown,
  toegestaan: ReadonlySet<string>,
): Record<string, MailVastgezetBerichtMeta> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const uit: Record<string, MailVastgezetBerichtMeta> = {};
  let teller = 0;
  for (const [rawId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (teller >= 1000) break;
    const id = schoonStaatTekst(rawId, 300);
    if (!id || !toegestaan.has(id) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const o = val as Record<string, unknown>;
    const onderwerp = schoonStaatTekst(o.onderwerp, 240);
    const van = schoonStaatTekst(o.van, 240);
    if (!onderwerp && !van) continue;
    const item: MailVastgezetBerichtMeta = { onderwerp, van };
    const ts = normTijd(o.ontvangenOp);
    if (ts > 0) item.ontvangenOp = ts;
    const merk = schoonStaatTekst(o.merk, 32).toLowerCase();
    if (merk) item.merk = merk;
    const adres = schoonStaatTekst(o.accountAdres, 140);
    if (adres) item.accountAdres = adres;
    uit[id] = item;
    teller += 1;
  }
  return teller > 0 ? uit : undefined;
}

const GELDIGE_MAP_BRONNEN = new Set<string>(MAIL_GROEP_MAP_BRONNEN.map((b) => b.id));
const GELDIGE_TEKST_VELDEN = new Set<string>([
  'van', 'aan', 'cc', 'deelnemer', 'onderwerp', 'tekst',
  'domein', 'categorie', 'account_sleutel', 'aanbieder', 'adres_lijst',
]);
const GELDIGE_TEKST_OPS = new Set<string>(['bevat', 'gelijk', 'begint_met', 'eindigt_met', 'in_lijst', 'regex']);

function normFilterKnoop(raw: unknown, diepte = 0): MailGroepFilterKnoop {
  if (diepte > 8 || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { soort: 'groep', operator: 'ALLE', kinderen: [] };
  }
  const o = raw as Record<string, unknown>;
  if (o.soort === 'niet') {
    return { soort: 'niet', kind: normFilterKnoop(o.kind, diepte + 1) };
  }
  if (o.soort === 'groep') {
    const operator = o.operator === 'EEN_VAN' ? 'EEN_VAN' : 'ALLE';
    const ruweKinderen = Array.isArray(o.kinderen) ? o.kinderen.slice(0, 60) : [];
    const kinderen = ruweKinderen.map((k) => normFilterKnoop(k, diepte + 1));
    const mappen = Array.isArray(o.mappen)
      ? [...new Set(o.mappen.map((m) => String(m || '').trim()).filter((m): m is MailGroepMapBron => GELDIGE_MAP_BRONNEN.has(m)))]
      : [];
    const labels = normStrengLijst(o.labels, 80, 100).map((l) => l.toUpperCase());
    const kanalen = normStrengLijst(o.kanalen, 140, 100, true);
    const ruwOp = o.opgenomen && typeof o.opgenomen === 'object' && !Array.isArray(o.opgenomen)
      ? (o.opgenomen as Record<string, unknown>)
      : null;
    const afzenders = ruwOp ? normStrengLijst(ruwOp.afzenders, 320, 500, true) : [];
    const onderwerpen = ruwOp ? normStrengLijst(ruwOp.onderwerpen, 300, 500) : [];
    const draden = ruwOp ? normStrengLijst(ruwOp.draden, 300, 500) : [];
    const berichten = ruwOp ? normStrengLijst(ruwOp.berichten, 300, 1000) : [];
    const toegestaan = new Set([...berichten, ...draden]);
    const berichtenMeta = ruwOp ? normMetaStaat(ruwOp.berichtenMeta, toegestaan) : undefined;
    const handmatigeVolgorde = Array.isArray(o.handmatigeVolgorde)
      ? normStrengLijst(o.handmatigeVolgorde, 300, 1000)
      : [];
    const uit: Extract<MailGroepFilterKnoop, { soort: 'groep' }> = { soort: 'groep', operator, kinderen };
    if (mappen.length) uit.mappen = mappen;
    if (labels.length) uit.labels = labels;
    if (kanalen.length) uit.kanalen = kanalen;
    if (handmatigeVolgorde.length) uit.handmatigeVolgorde = handmatigeVolgorde;
    if (afzenders.length || onderwerpen.length || draden.length || berichten.length) {
      const op: Partial<MailGroepInsluitingen> = {};
      if (afzenders.length) op.afzenders = afzenders;
      if (onderwerpen.length) op.onderwerpen = onderwerpen;
      if (draden.length) op.draden = draden;
      if (berichten.length) op.berichten = berichten;
      if (berichtenMeta) op.berichtenMeta = berichtenMeta;
      uit.opgenomen = op;
    }
    return uit;
  }
  const veldRaw = String(o.veld || 'onderwerp');
  if (veldRaw === 'datum_bereik') {
    return {
      soort: 'voorwaarde',
      veld: 'datum_bereik',
      vanafMs: typeof o.vanafMs === 'number' && Number.isFinite(o.vanafMs) ? o.vanafMs : null,
      totMs: typeof o.totMs === 'number' && Number.isFinite(o.totMs) ? o.totMs : null,
    };
  }
  if (veldRaw === 'heeft_bijlage' || veldRaw === 'ongelezen' || veldRaw === 'ster') {
    return {
      soort: 'voorwaarde',
      veld: veldRaw,
      operator: o.operator === 'onwaar' ? 'onwaar' : 'waar',
    };
  }
  const veld = (GELDIGE_TEKST_VELDEN.has(veldRaw) ? veldRaw : 'onderwerp') as MailTekstVeld;
  const opRaw = String(o.operator || 'bevat');
  const operator = (GELDIGE_TEKST_OPS.has(opRaw) ? opRaw : 'bevat') as MailTekstOperator;
  const waarde = schoonStaatTekst(o.waarde, 400);
  const waarden = Array.isArray(o.waarden) ? normStrengLijst(o.waarden, 240, 200) : undefined;
  return {
    soort: 'voorwaarde',
    veld,
    operator,
    waarde,
    ...(waarden?.length ? { waarden } : {}),
  };
}

function normGroepFilterBoom(raw: unknown): Extract<MailGroepFilterKnoop, { soort: 'groep' }> {
  const k = normFilterKnoop(raw, 0);
  if (k.soort === 'groep') return k;
  return { soort: 'groep', operator: 'ALLE', kinderen: [k] };
}

function isGeldigVensterSleutel(s: string): boolean {
  return s === 'bewerker' || s === 'antwoord' || s === 'snelle-instellingen' || (s.startsWith('groep:') && s.length > 6 && s.length <= 128);
}

export function maakLegeWerkruimteServerStaat(): MailGroepenWerkruimteServerStaat {
  return {
    v: 1,
    bijgewerktOp: 0,
    actieveGroepId: '',
    actiefKanaalFilter: '',
    openGroepVensterIds: [],
    geminimaliseerdIds: [],
    dokPositie: null,
    bewerkerOpen: false,
    bewerkerGroepId: null,
    bewerkerOuderId: null,
    antwoordGroepId: null,
    snelleInstellingenOpen: false,
    sleepModus: 'verplaatsen',
    groeperenInMappen: true,
    verzendAliassen: [],
    bewerkerConcepten: {},
    antwoordConcepten: {},
  };
}

function normaliseerBewerkerConcept(sleutel: string, raw: unknown): MailGroepBewerkerConcept | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const ts = normTijd(o.bijgewerktOp);
  const kleur = /^#[0-9a-fA-F]{3,8}$/.test(String(o.kleur || '').trim()) ? String(o.kleur).trim() : '#2563eb';
  if (o.gewist === true) {
    return {
      sleutel,
      bijgewerktOp: ts,
      tab: 'mappen',
      naam: '',
      icoon: '',
      beschrijving: '',
      kleur: '#2563eb',
      ouderGroepId: '',
      actief: true,
      standaardModus: 'verborgen_bcc',
      standaardKanaal: '',
      filterBoom: { soort: 'groep', operator: 'ALLE', kinderen: [] },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
      gewist: true,
    };
  }
  return {
    sleutel,
    bijgewerktOp: ts,
    tab: normTab(o.tab),
    naam: schoonStaatTekst(o.naam, 120),
    icoon: schoonStaatTekst(o.icoon, 64),
    beschrijving: schoonStaatTekst(o.beschrijving, 500),
    kleur,
    ouderGroepId: schoonStaatTekst(o.ouderGroepId, 120),
    actief: o.actief !== false,
    standaardModus: normModus(o.standaardModus),
    standaardKanaal: schoonStaatTekst(o.standaardKanaal, 140),
    filterBoom: normGroepFilterBoom(o.filterBoom),
    uitgesloten: normUitsluitingenStaat(o.uitgesloten),
  };
}

function normRolPerEmailMap(raw: unknown): Record<string, 'to' | 'cc' | 'bcc'> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const uit: Record<string, 'to' | 'cc' | 'bcc'> = {};
  let teller = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (teller >= 120) break;
    const email = schoonStaatTekst(k, 320).toLowerCase();
    if (!email || (v !== 'to' && v !== 'cc' && v !== 'bcc')) continue;
    uit[email] = v;
    teller += 1;
  }
  return teller > 0 ? uit : undefined;
}

function normAangepasteEmailsMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const uit: Record<string, string> = {};
  let teller = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (teller >= 120) break;
    const oud = schoonStaatTekst(k, 320).toLowerCase();
    const nieuw = schoonStaatTekst(v, 320).toLowerCase();
    if (!oud || !nieuw) continue;
    uit[oud] = nieuw;
    teller += 1;
  }
  return teller > 0 ? uit : undefined;
}

function normAntwoordDoel(v: unknown): MailGroepAntwoordConcept['doel'] | undefined {
  if (v === 'groep' || v === 'subgroep' || v === 'selectie' || v === 'allen' || v === 'bericht') return v;
  return undefined;
}

export function normaliseerAntwoordConcept(groepId: string, raw: unknown): MailGroepAntwoordConcept | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const ts = normTijd(o.bijgewerktOp);
  if (o.gewist === true) {
    return {
      groepId,
      bijgewerktOp: ts,
      doelGroepId: groepId,
      modus: 'verborgen_bcc',
      onderwerp: '',
      tekst: '',
      uitgeslotenEmails: [],
      extraAdressenTekst: '',
      vasteAfzenderKanaal: '',
      gewist: true,
    };
  }
  const conceptId = schoonStaatTekst(o.conceptId, 120);
  const toTekst = String(o.toTekst ?? '').replace(SCHOON_CTRL_RE, '').slice(0, 16_000);
  const ccTekst = String(o.ccTekst ?? '').replace(SCHOON_CTRL_RE, '').slice(0, 16_000);
  const bccTekst = String(o.bccTekst ?? '').replace(SCHOON_CTRL_RE, '').slice(0, 16_000);
  const rolPerEmail = normRolPerEmailMap(o.rolPerEmail);
  const aangepasteEmails = normAangepasteEmailsMap(o.aangepasteEmails);
  const extraGroepIds = normStrengLijst(o.extraGroepIds, 120, 64);
  const extraBerichtIds = normStrengLijst(o.extraBerichtIds, 300, 120);
  const onderwerpPils = normStrengLijst(o.onderwerpPils, 300, 32);
  const doel = normAntwoordDoel(o.doel);
  const subgroepId = schoonStaatTekst(o.subgroepId, 120);
  const focusBerichtId = schoonStaatTekst(o.focusBerichtId, 300);

  return {
    groepId,
    bijgewerktOp: ts,
    doelGroepId: schoonStaatTekst(o.doelGroepId, 120) || groepId,
    modus: normModus(o.modus),
    onderwerp: schoonStaatTekst(o.onderwerp, 500),
    tekst: String(o.tekst ?? '').replace(SCHOON_CTRL_RE, '').slice(0, 40_000),
    uitgeslotenEmails: normStrengLijst(o.uitgeslotenEmails, 320, 500, true),
    extraAdressenTekst: String(o.extraAdressenTekst ?? '').replace(SCHOON_CTRL_RE, '').slice(0, 8000),
    vasteAfzenderKanaal: schoonStaatTekst(o.vasteAfzenderKanaal, 140),
    ...(conceptId ? { conceptId } : {}),
    ...(toTekst ? { toTekst } : {}),
    ...(ccTekst ? { ccTekst } : {}),
    ...(bccTekst ? { bccTekst } : {}),
    ...(o.ontvangerAangepast === true ? { ontvangerAangepast: true } : {}),
    ...(rolPerEmail ? { rolPerEmail } : {}),
    ...(aangepasteEmails ? { aangepasteEmails } : {}),
    ...(extraGroepIds.length ? { extraGroepIds } : {}),
    ...(extraBerichtIds.length ? { extraBerichtIds } : {}),
    ...(typeof o.bewaarDraadOnderwerp === 'boolean' ? { bewaarDraadOnderwerp: o.bewaarDraadOnderwerp } : {}),
    ...(onderwerpPils.length ? { onderwerpPils } : {}),
    ...(typeof o.open === 'boolean' ? { open: o.open } : {}),
    ...(doel ? { doel } : {}),
    ...(subgroepId ? { subgroepId } : {}),
    ...(focusBerichtId ? { focusBerichtId } : {}),
  };
}

export function normaliseerWerkruimteServerStaat(raw: unknown): MailGroepenWerkruimteServerStaat {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return maakLegeWerkruimteServerStaat();
  }
  const o = raw as Record<string, unknown>;
  const clampCoord = (v: unknown): number | null => {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return Math.round(Math.max(-2000, Math.min(10_000, n)));
  };
  let dokPositie: { left: number; top: number } | null = null;
  if (o.dokPositie && typeof o.dokPositie === 'object' && !Array.isArray(o.dokPositie)) {
    const dp = o.dokPositie as Record<string, unknown>;
    const left = clampCoord(dp.left);
    const top = clampCoord(dp.top);
    if (left !== null && top !== null) dokPositie = { left, top };
  }

  const bewerkerConcepten: Record<string, MailGroepBewerkerConcept> = {};
  if (o.bewerkerConcepten && typeof o.bewerkerConcepten === 'object' && !Array.isArray(o.bewerkerConcepten)) {
    const entries = Object.entries(o.bewerkerConcepten as Record<string, unknown>)
      .map(([k, v]) => {
        const sleutel = schoonStaatTekst(k, 120);
        if (!sleutel) return null;
        return normaliseerBewerkerConcept(sleutel, v);
      })
      .filter((x): x is MailGroepBewerkerConcept => Boolean(x))
      .sort((a, b) => b.bijgewerktOp - a.bijgewerktOp)
      .slice(0, 12);
    for (const item of entries) bewerkerConcepten[item.sleutel] = item;
  }

  const antwoordConcepten: Record<string, MailGroepAntwoordConcept> = {};
  if (o.antwoordConcepten && typeof o.antwoordConcepten === 'object' && !Array.isArray(o.antwoordConcepten)) {
    const entries = Object.entries(o.antwoordConcepten as Record<string, unknown>)
      .map(([k, v]) => {
        const gid = schoonStaatTekst(k, 120);
        if (!gid) return null;
        return normaliseerAntwoordConcept(gid, v);
      })
      .filter((x): x is MailGroepAntwoordConcept => Boolean(x))
      .sort((a, b) => b.bijgewerktOp - a.bijgewerktOp)
      .slice(0, 12);
    for (const item of entries) antwoordConcepten[item.groepId] = item;
  }

  const rawBewId = schoonStaatTekst(o.bewerkerGroepId, 120);
  const rawOudId = schoonStaatTekst(o.bewerkerOuderId, 120);
  const rawAntId = schoonStaatTekst(o.antwoordGroepId, 120);

  return {
    v: 1,
    bijgewerktOp: normTijd(o.bijgewerktOp),
    actieveGroepId: schoonStaatTekst(o.actieveGroepId, 120),
    actiefKanaalFilter: schoonStaatTekst(o.actiefKanaalFilter, 140),
    openGroepVensterIds: normStrengLijst(o.openGroepVensterIds, 120, 8),
    geminimaliseerdIds: normStrengLijst(o.geminimaliseerdIds, 128, 12).filter(isGeldigVensterSleutel),
    dokPositie,
    bewerkerOpen: Boolean(o.bewerkerOpen),
    bewerkerGroepId: rawBewId || null,
    bewerkerOuderId: rawOudId || null,
    antwoordGroepId: rawAntId || null,
    snelleInstellingenOpen: Boolean(o.snelleInstellingenOpen),
    sleepModus: o.sleepModus === 'kopieren' ? 'kopieren' : 'verplaatsen',
    bewerkerConcepten,
    antwoordConcepten,
    ...(normGroepenSorteerModus(o.groepenSorteerModus) ? { groepenSorteerModus: normGroepenSorteerModus(o.groepenSorteerModus) } : {}),
    ...(Array.isArray(o.ingeklapteGroepIds) ? { ingeklapteGroepIds: normStrengLijst(o.ingeklapteGroepIds, 120, 120) } : {}),
    ...(Array.isArray(o.ingeklapteVensterIds) ? { ingeklapteVensterIds: normStrengLijst(o.ingeklapteVensterIds, 128, 16) } : {}),
    ...(typeof o.groepenSectieOpen === 'boolean' ? { groepenSectieOpen: o.groepenSectieOpen } : {}),
    ...(typeof o.kanalenBalkOpen === 'boolean' ? { kanalenBalkOpen: o.kanalenBalkOpen } : {}),
    ...(typeof o.groeperenInMappen === 'boolean' ? { groeperenInMappen: o.groeperenInMappen } : {}),
    ...(Array.isArray(o.recenteKleuren) ? { recenteKleuren: normRecenteKleuren(o.recenteKleuren) } : {}),
    ...(Array.isArray(o.recenteIconen) ? { recenteIconen: normStrengLijst(o.recenteIconen, 64, 24) } : {}),
    ...(normPopulaireIconen(o.populaireIconen) ? { populaireIconen: normPopulaireIconen(o.populaireIconen) } : {}),
    ...(normEigenLogos(o.eigenLogos) ? { eigenLogos: normEigenLogos(o.eigenLogos) } : {}),
    ...(normAntwoordMandje(o.antwoordMandje) ? { antwoordMandje: normAntwoordMandje(o.antwoordMandje) } : {}),
    ...(normVerzendAliassen(o.verzendAliassen) ? { verzendAliassen: normVerzendAliassen(o.verzendAliassen) } : {}),
  };
}

function normGroepenSorteerModus(v: unknown): MailGroepenSorteerModus | undefined {
  if (v === 'handmatig' || v === 'az' || v === 'aantal' || v === 'recent' || v === 'activiteit') return v;
  return undefined;
}

function normRecenteKleuren(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const uit: string[] = [];
  const gezien = new Set<string>();
  for (const item of raw) {
    if (uit.length >= 7) break;
    const hex = String(item || '').trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(hex) || gezien.has(hex)) continue;
    gezien.add(hex);
    uit.push(hex);
  }
  return uit;
}

function normPopulaireIconen(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw as Record<string, unknown>)
    .map(([k, v]) => {
      const sleutel = schoonStaatTekst(k, 64);
      const count = Math.trunc(Number(v));
      if (!sleutel || !Number.isFinite(count) || count <= 0) return null;
      return [sleutel, Math.min(99999, count)] as const;
    })
    .filter((x): x is readonly [string, number] => Boolean(x))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 64);
  if (!entries.length) return undefined;
  const uit: Record<string, number> = {};
  for (const [k, v] of entries) uit[k] = v;
  return uit;
}

const EIGEN_LOGO_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

function normEigenLogos(raw: unknown): MailGroepEigenLogo[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const uit: MailGroepEigenLogo[] = [];
  const gezien = new Set<string>();
  for (const item of raw) {
    if (uit.length >= 24) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const id = schoonStaatTekst(o.id, 64).replace(/[^a-zA-Z0-9_-]/g, '');
    const naam = schoonStaatTekst(o.naam, 80) || 'Logo';
    const dataUrl = String(o.dataUrl || '').trim();
    if (!id || gezien.has(id) || dataUrl.length > 90_000 || !EIGEN_LOGO_DATA_URL_RE.test(dataUrl)) continue;
    gezien.add(id);
    uit.push({ id, naam, dataUrl });
  }
  return uit.length ? uit : undefined;
}

function normAntwoordMandje(raw: unknown): MailGroepAntwoordMandje | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const groepIds = normStrengLijst(o.groepIds, 120, 40);
  const berichtIds = normStrengLijst(o.berichtIds, 300, 200);
  if (!groepIds.length && !berichtIds.length) return undefined;
  return { groepIds, berichtIds };
}

function normVerzendAliassen(raw: unknown): MailVerzendAlias[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const uit: MailVerzendAlias[] = [];
  const gezien = new Set<string>();
  for (const item of raw) {
    if (uit.length >= 24) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const id = schoonStaatTekst(o.id, 64).replace(/[^a-zA-Z0-9_:-]/g, '');
    const email = schoonStaatTekst(o.email, 240).toLowerCase();
    const weergaveNaam = schoonStaatTekst(o.weergaveNaam, 120);
    const viaKanaalSleutel = schoonStaatTekst(o.viaKanaalSleutel, 140);
    const groepIds = normStrengLijst(o.groepIds, 120, 20);
    if (!id || !email.includes('@') || !viaKanaalSleutel || gezien.has(id)) continue;
    gezien.add(id);
    uit.push({
      id,
      email,
      weergaveNaam: weergaveNaam || email,
      viaKanaalSleutel,
      ...(groepIds.length ? { groepIds } : {}),
    });
  }
  return uit.length ? uit : undefined;
}

export function voegWerkruimteServerStaatSamen(
  ruweA: MailGroepenWerkruimteServerStaat,
  ruweB: MailGroepenWerkruimteServerStaat,
): MailGroepenWerkruimteServerStaat {
  const a = normaliseerWerkruimteServerStaat(ruweA);
  const b = normaliseerWerkruimteServerStaat(ruweB);
  const hoofd = b.bijgewerktOp >= a.bijgewerktOp ? b : a;

  const bewerkerMap = new Map<string, MailGroepBewerkerConcept>();
  for (const sleutel of new Set([...Object.keys(a.bewerkerConcepten), ...Object.keys(b.bewerkerConcepten)])) {
    const va = a.bewerkerConcepten[sleutel];
    const vb = b.bewerkerConcepten[sleutel];
    const gekozen = va && vb ? (vb.bijgewerktOp >= va.bijgewerktOp ? vb : va) : (vb || va);
    if (gekozen) bewerkerMap.set(sleutel, gekozen);
  }
  const bewerkerConcepten: Record<string, MailGroepBewerkerConcept> = {};
  for (const item of [...bewerkerMap.values()].sort((x, y) => y.bijgewerktOp - x.bijgewerktOp).slice(0, 12)) {
    bewerkerConcepten[item.sleutel] = item;
  }

  const antwoordMap = new Map<string, MailGroepAntwoordConcept>();
  for (const gid of new Set([...Object.keys(a.antwoordConcepten), ...Object.keys(b.antwoordConcepten)])) {
    const va = a.antwoordConcepten[gid];
    const vb = b.antwoordConcepten[gid];
    const gekozen = va && vb ? (vb.bijgewerktOp >= va.bijgewerktOp ? vb : va) : (vb || va);
    if (gekozen) antwoordMap.set(gid, gekozen);
  }
  const antwoordConcepten: Record<string, MailGroepAntwoordConcept> = {};
  for (const item of [...antwoordMap.values()].sort((x, y) => y.bijgewerktOp - x.bijgewerktOp).slice(0, 12)) {
    antwoordConcepten[item.groepId] = item;
  }

  return {
    v: 1,
    bijgewerktOp: Math.max(a.bijgewerktOp, b.bijgewerktOp),
    actieveGroepId: hoofd.actieveGroepId,
    actiefKanaalFilter: hoofd.actiefKanaalFilter,
    openGroepVensterIds: [...hoofd.openGroepVensterIds],
    geminimaliseerdIds: [...hoofd.geminimaliseerdIds],
    dokPositie: hoofd.dokPositie ? { ...hoofd.dokPositie } : null,
    bewerkerOpen: hoofd.bewerkerOpen,
    bewerkerGroepId: hoofd.bewerkerGroepId,
    bewerkerOuderId: hoofd.bewerkerOuderId,
    antwoordGroepId: hoofd.antwoordGroepId,
    snelleInstellingenOpen: hoofd.snelleInstellingenOpen,
    sleepModus: hoofd.sleepModus,
    bewerkerConcepten,
    antwoordConcepten,
    ...(hoofd.groepenSorteerModus ? { groepenSorteerModus: hoofd.groepenSorteerModus } : {}),
    ...(hoofd.ingeklapteGroepIds ? { ingeklapteGroepIds: [...hoofd.ingeklapteGroepIds] } : {}),
    ...(hoofd.ingeklapteVensterIds ? { ingeklapteVensterIds: [...hoofd.ingeklapteVensterIds] } : {}),
    ...(typeof hoofd.groepenSectieOpen === 'boolean' ? { groepenSectieOpen: hoofd.groepenSectieOpen } : {}),
    ...(typeof hoofd.kanalenBalkOpen === 'boolean' ? { kanalenBalkOpen: hoofd.kanalenBalkOpen } : {}),
    ...(typeof hoofd.groeperenInMappen === 'boolean' ? { groeperenInMappen: hoofd.groeperenInMappen } : {}),
    ...(hoofd.recenteKleuren ? { recenteKleuren: [...hoofd.recenteKleuren] } : {}),
    ...(hoofd.recenteIconen ? { recenteIconen: [...hoofd.recenteIconen] } : {}),
    ...(hoofd.populaireIconen ? { populaireIconen: { ...hoofd.populaireIconen } } : {}),
    ...(hoofd.eigenLogos ? { eigenLogos: hoofd.eigenLogos.map((l) => ({ ...l })) } : {}),
    ...(hoofd.antwoordMandje ? { antwoordMandje: { groepIds: [...hoofd.antwoordMandje.groepIds], berichtIds: [...hoofd.antwoordMandje.berichtIds] } } : {}),
    ...(hoofd.verzendAliassen ? { verzendAliassen: hoofd.verzendAliassen.map((a) => ({ ...a, ...(a.groepIds ? { groepIds: [...a.groepIds] } : {}) })) } : {}),
  };
}
