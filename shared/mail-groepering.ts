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

export type MailGroepInsluitingen = {
  afzenders: string[];
  draden: string[];
  berichten: string[];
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

    const heeftBronScope = mappen.length > 0 || labels.length > 0 || kanalen.size > 0;
    const heeftDirectePinnen = opgenomenBerichten.size > 0 || opgenomenDraden.size > 0;
    const heeftAfz = opgenomenAfz.size > 0;
    const heeftRegels = kinderen.length > 0;

    if (!heeftBronScope && !heeftDirectePinnen && !heeftAfz && !heeftRegels) {
      return () => false;
    }

    return (b, m) => {
      if (heeftDirectePinnen) {
        if (berichtSleutelsVoorGroep(b).some((s) => opgenomenBerichten.has(s))) return true;
        if (b.draadId && opgenomenDraden.has(b.draadId)) return true;
      }
      if (!heeftBronScope && !heeftAfz && !heeftRegels) return false;

      if (mappen.length > 0 && !mappen.some((mb) => pastBerichtBijMapBron(b, mb))) return false;
      if (labels.length > 0) {
        const bLabels = new Set((b.labelIds || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean));
        if (!labels.some((lbl) => bLabels.has(lbl))) return false;
      }
      if (kanalen.size > 0) {
        const sleutel = normaal(b.accountSleutel || b.accountAdres);
        if (!kanalen.has(sleutel)) return false;
      }

      if (!heeftAfz && !heeftRegels) return true;

      const afzMatch = heeftAfz && mailAdressenUitTekst(b.van).some((a) => opgenomenAfz.has(a));
      let regelMatch = false;
      if (heeftRegels) {
        if (knoop.operator === 'EEN_VAN') {
          regelMatch = kinderen.some((fn) => fn(b, m));
        } else {
          regelMatch = kinderen.every((fn) => fn(b, m));
        }
      }
      if (heeftAfz && heeftRegels) {
        return knoop.operator === 'EEN_VAN' ? afzMatch || regelMatch : afzMatch && regelMatch;
      }
      return heeftAfz ? afzMatch : regelMatch;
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
