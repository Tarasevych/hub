// Детальне виявлення та сповіщення про нові вхідні листи (відповіді в гілці, вкладення, особисті звернення)
// із миттєвим записом у центр сповіщень і швидкими діями («Відповісти», «Відкрити лист», «Архівувати»).
// Чисті класифікатори працюють і в оглядачі, і в модульних тестах без DOM/мережі.

import type { MailMeldingVoorkeuren, MeldingActie } from '../../shared/meldingen-ecosysteem';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { leesLokaalProfiel } from '../meldingen/ecosysteem/ecosysteem-opslag';
import { api } from '../platform/client';

export type InkomendMailBericht = {
  id: string;
  threadId?: string;
  from: string;
  to?: string;
  cc?: string;
  subject: string;
  snippet?: string;
  receivedAt: number;
  labelIds?: readonly string[];
  unread: boolean;
  starred?: boolean;
  inReplyTo?: string;
  attachmentTypes?: readonly string[];
  sourceAccountId?: string;
  sourceAccountEmail?: string;
  unsubscribe?: { available?: boolean; oneClick?: boolean };
};

export type InkomendMailClassificatie = {
  isVanEigenAdres: boolean;
  isAntwoord: boolean;
  heeftBijlage: boolean;
  isMassaalOfNieuwsbrief: boolean;
  isSpamOfPrullenbak: boolean;
  isBelangrijk: boolean;
  afzenderNaam: string;
  afzenderAdres: string;
};

export const MAIL_OPEN_ACTIE_EVENT = 'mijn-ruimte:mail-open-actie';

const ANTWOORD_ONDERWERP_RE = /^\s*(?:re|fwd|fw|antw|aw|sv|відп|відпов|на)\s*:/i;
const NO_REPLY_RE = /(?:^|<|\b)(?:no-?reply|donotreply|noreply|newsletter|mailer-daemon|notifications?|updates?|bounce)@/i;
const GEZIEN_OPSLAG_VOORVOEGSEL = 'mr-inkomende-post-gezien:v1:';
const MAX_GEZIEN_PER_ACCOUNT = 250;
const MAX_MELDINGEN_PER_VERVERS = 4;

export function scheidAfzender(rauw: string): { naam: string; adres: string } {
  const s = String(rauw || '').trim();
  if (!s) return { naam: '', adres: '' };
  const haak = /^(?:"?([^"<]+?)"?\s*)?<([^>\s]+@[^>\s]+)>$/.exec(s);
  if (haak) {
    return {
      naam: (haak[1] || '').trim() || haak[2].split('@')[0] || haak[2],
      adres: haak[2].trim().toLowerCase(),
    };
  }
  const email = /([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i.exec(s)?.[1]?.toLowerCase() || '';
  return {
    naam: s.replace(/<[^>]+>/g, '').trim() || email,
    adres: email,
  };
}

export function classificeerInkomendBericht(
  bericht: InkomendMailBericht,
  context: { eigenAdressen: readonly string[]; eigenVerzondenThreads?: ReadonlySet<string> } = { eigenAdressen: [] },
): InkomendMailClassificatie {
  const { naam, adres } = scheidAfzender(bericht.from);
  const eigenSet = new Set(context.eigenAdressen.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  const isVanEigenAdres = Boolean(adres && eigenSet.has(adres));
  const labels = new Set((bericht.labelIds || []).map((l) => String(l).toUpperCase()));
  const isSpamOfPrullenbak = labels.has('SPAM') || labels.has('TRASH');
  const isMassaalOfNieuwsbrief =
    NO_REPLY_RE.test(bericht.from) ||
    Boolean(bericht.unsubscribe?.oneClick) ||
    labels.has('CATEGORY_PROMOTIONS') ||
    labels.has('CATEGORY_SOCIAL') ||
    labels.has('CATEGORY_FORUMS');
  const heeftBijlage = Array.isArray(bericht.attachmentTypes) && bericht.attachmentTypes.length > 0;
  const eigenThreadAntwoord = Boolean(
    bericht.threadId && context.eigenVerzondenThreads && context.eigenVerzondenThreads.has(bericht.threadId),
  );
  const isAntwoord =
    !isVanEigenAdres &&
    (ANTWOORD_ONDERWERP_RE.test(bericht.subject || '') || Boolean(bericht.inReplyTo?.trim()) || eigenThreadAntwoord);
  const isBelangrijk =
    !isVanEigenAdres &&
    !isSpamOfPrullenbak &&
    !isMassaalOfNieuwsbrief &&
    (isAntwoord || heeftBijlage || labels.has('IMPORTANT') || Boolean(bericht.starred) || labels.has('INBOX'));

  return {
    isVanEigenAdres,
    isAntwoord,
    heeftBijlage,
    isMassaalOfNieuwsbrief,
    isSpamOfPrullenbak,
    isBelangrijk,
    afzenderNaam: naam || adres || 'Onbekend',
    afzenderAdres: adres,
  };
}

export function moetInkomendBerichtMelden(
  c: InkomendMailClassificatie,
  voorkeuren: MailMeldingVoorkeuren,
): { inPaneel: boolean; popUp: boolean } {
  if (c.isVanEigenAdres || c.isSpamOfPrullenbak) {
    return { inPaneel: false, popUp: false };
  }
  if (voorkeuren.modus === 'uit' || voorkeuren.modus === 'alleen_teller') {
    return { inPaneel: false, popUp: false };
  }
  let inPaneel = false;
  if (voorkeuren.modus === 'alleen_antwoorden') {
    inPaneel = c.isAntwoord && voorkeuren.antwoordenOpMij;
  } else if (voorkeuren.modus === 'antwoorden_en_belangrijk') {
    inPaneel = (c.isAntwoord && voorkeuren.antwoordenOpMij) || c.isBelangrijk;
  } else if (voorkeuren.modus === 'alle') {
    inPaneel = true;
  }
  const popUp = inPaneel && (c.isAntwoord ? voorkeuren.popUpVoorAntwoorden : true);
  return { inPaneel, popUp };
}

export function bouwInkomendePostMeldingLink(
  berichtId: string,
  opties: { accountId?: string; actie?: 'openen' | 'antwoorden' } = {},
): string {
  const params = new URLSearchParams();
  params.set('open_message_id', berichtId);
  if (opties.accountId) params.set('open_mail_account', opties.accountId);
  if (opties.actie === 'antwoorden') params.set('mail_actie', 'antwoorden');
  return `/postvak-in?${params.toString()}`;
}

export function bouwInkomendePostMeldingPayload(
  bericht: InkomendMailBericht,
  c: InkomendMailClassificatie,
  voorkeuren: MailMeldingVoorkeuren,
  lang: 'uk' | 'nl',
  accountId: string,
) {
  const onderwerp = String(bericht.subject || '').trim() || (lang === 'uk' ? '(Без теми)' : '(Geen onderwerp)');
  const titelUk = c.isAntwoord
    ? `Відповідь від ${c.afzenderNaam}: ${onderwerp}`
    : `Новий лист від ${c.afzenderNaam}: ${onderwerp}`;
  const titelNl = c.isAntwoord
    ? `Antwoord van ${c.afzenderNaam}: ${onderwerp}`
    : `Nieuw bericht van ${c.afzenderNaam}: ${onderwerp}`;

  const bijlageDeelUk =
    voorkeuren.metBijlagen && c.heeftBijlage
      ? `📎 Вкладення: ${(bericht.attachmentTypes || []).slice(0, 3).join(', ')}`
      : '';
  const bijlageDeelNl =
    voorkeuren.metBijlagen && c.heeftBijlage
      ? `📎 Bijlagen: ${(bericht.attachmentTypes || []).slice(0, 3).join(', ')}`
      : '';

  const snippet = String(bericht.snippet || '').trim().slice(0, 140);
  const berichtUk = [bijlageDeelUk, snippet].filter(Boolean).join(' · ') || c.afzenderAdres;
  const berichtNl = [bijlageDeelNl, snippet].filter(Boolean).join(' · ') || c.afzenderAdres;
  const openHref = bouwInkomendePostMeldingLink(bericht.id, { accountId, actie: 'openen' });
  const antwoordHref = bouwInkomendePostMeldingLink(bericht.id, { accountId, actie: 'antwoorden' });

  const acties: MeldingActie[] = [];
  if (voorkeuren.snelleActiesInPaneel !== false) {
    acties.push(
      {
        id: 'mail-antwoorden',
        labelUk: 'Відповісти',
        labelNl: 'Antwoorden',
        soort: 'navigeer',
        href: antwoordHref,
      },
      {
        id: 'mail-openen',
        labelUk: 'Відкрити лист',
        labelNl: 'Bericht openen',
        soort: 'navigeer',
        href: openHref,
      },
      {
        id: 'mail-archief',
        labelUk: 'В архів',
        labelNl: 'Archiveren',
        soort: 'status',
        statusDoel: 'archief',
      },
    );
  }

  return {
    externeSleutel: `mail-inkomend:${accountId || 'standaard'}:${bericht.id}`,
    bron: 'mail-inkomend',
    kanaal: 'mail' as const,
    subdomein: 'mail' as const,
    soort: c.isAntwoord ? 'mail_antwoord' : 'mail_inkomend',
    ernst: c.isAntwoord ? 'waarschuwing' : 'info',
    titel: lang === 'uk' ? titelUk : titelNl,
    titelUk,
    titelNl,
    bericht: lang === 'uk' ? berichtUk : berichtNl,
    contextLabel: `${c.afzenderNaam}${c.afzenderAdres ? ` (${c.afzenderAdres})` : ''}`,
    link: openHref,
    acties,
    aangemaaktOp: Number(bericht.receivedAt) || Date.now(),
    meta: {
      bron: 'mail-inkomend',
      berichtId: bericht.id,
      threadId: bericht.threadId || bericht.id,
      accountId: accountId || '',
      afzender: c.afzenderAdres || c.afzenderNaam,
      isAntwoord: c.isAntwoord,
      heeftBijlage: c.heeftBijlage,
      actieCode: c.isAntwoord ? 'owner.mail.antwoord' : 'owner.mail.inkomend',
    },
  };
}

function leesGezienSet(scope: string, accountId: string): { hadBasis: boolean; set: Set<string> } {
  const sleutel = `${GEZIEN_OPSLAG_VOORVOEGSEL}${scope || 'standaard'}:${accountId || 'standaard'}`;
  try {
    if (typeof sessionStorage === 'undefined') return { hadBasis: false, set: new Set() };
    const rauw = sessionStorage.getItem(sleutel);
    if (!rauw) return { hadBasis: false, set: new Set() };
    const lijst = JSON.parse(rauw);
    if (!Array.isArray(lijst)) return { hadBasis: false, set: new Set() };
    return {
      hadBasis: true,
      set: new Set(lijst.filter((x): x is string => typeof x === 'string')),
    };
  } catch {
    return { hadBasis: false, set: new Set() };
  }
}

function schrijfGezienSet(scope: string, accountId: string, set: Set<string>): void {
  const sleutel = `${GEZIEN_OPSLAG_VOORVOEGSEL}${scope || 'standaard'}:${accountId || 'standaard'}`;
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(sleutel, JSON.stringify(Array.from(set).slice(-MAX_GEZIEN_PER_ACCOUNT)));
  } catch {
    /* приватний режим */
  }
}

export async function verwerkNieuweInkomendeBerichten(invoer: {
  lang: 'uk' | 'nl';
  scope: string;
  ruimte: 'prive' | 'technisch';
  accountId: string;
  alleBerichten: readonly InkomendMailBericht[];
  nieuweBerichtIds?: ReadonlySet<string>;
  eigenAdressen: readonly string[];
  context: { service?: string; tabContext?: string; sourceOrigin?: string };
}): Promise<{ verwerkt: number; modus: string }> {
  const profiel = leesLokaalProfiel(invoer.scope, invoer.ruimte);
  const voorkeuren = profiel.mailMeldingen;
  const kanaalVoorkeur = profiel.kanalen.mail;

  const { hadBasis, set: gezien } = leesGezienSet(invoer.scope, invoer.accountId);
  if (!hadBasis) {
    for (const m of invoer.alleBerichten) gezien.add(m.id);
    schrijfGezienSet(invoer.scope, invoer.accountId, gezien);
    return { verwerkt: 0, modus: voorkeuren.modus };
  }

  const kandidaten = invoer.alleBerichten.filter((m) => {
    if (!m.id || !m.unread || gezien.has(m.id)) return false;
    if (invoer.nieuweBerichtIds && invoer.nieuweBerichtIds.size > 0) {
      return invoer.nieuweBerichtIds.has(m.id);
    }
    return true;
  });

  for (const m of invoer.alleBerichten) gezien.add(m.id);
  schrijfGezienSet(invoer.scope, invoer.accountId, gezien);

  if (!kandidaten.length || kanaalVoorkeur?.actief === false || voorkeuren.modus === 'uit') {
    return { verwerkt: 0, modus: voorkeuren.modus };
  }

  const eigenSet = new Set(invoer.eigenAdressen.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  const eigenVerzondenThreads = new Set<string>();
  for (const m of invoer.alleBerichten) {
    const { adres } = scheidAfzender(m.from);
    if (m.threadId && adres && eigenSet.has(adres)) {
      eigenVerzondenThreads.add(m.threadId);
    }
  }

  let verwerkt = 0;
  for (const bericht of kandidaten.slice(0, MAX_MELDINGEN_PER_VERVERS)) {
    const classif = classificeerInkomendBericht(bericht, {
      eigenAdressen: invoer.eigenAdressen,
      eigenVerzondenThreads,
    });
    const besluit = moetInkomendBerichtMelden(classif, voorkeuren);
    if (!besluit.inPaneel) continue;

    const acc = bericht.sourceAccountId || invoer.accountId;
    const payload = bouwInkomendePostMeldingPayload(bericht, classif, voorkeuren, invoer.lang, acc);
    verwerkt += 1;

    try {
      await api.post('/api/owner/meldingen/ecosysteem/gebeurtenis', {
        service: invoer.context.service || 'mail',
        tabContext: invoer.context.tabContext,
        sourceOrigin: invoer.context.sourceOrigin,
        ...payload,
      });
    } catch {
      /* подія збережеться при наступному циклі або лишиться у локальному тості */
    }

    if (besluit.popUp && kanaalVoorkeur?.popUp !== false) {
      const titel = invoer.lang === 'uk' ? payload.titelUk : payload.titelNl;
      emitCanonicalNotice({
        text: titel,
        explain: payload.bericht,
        context: payload.contextLabel,
        kind: classif.isAntwoord ? 'warning' : 'info',
        type: 'post',
        kanaal: 'mail',
        subdomein: 'mail',
        source: 'mail-inkomend',
        topic: `mail|${bericht.id}`,
        meldingId: `mail-inkomend:${bericht.id}`,
        ...(voorkeuren.snelleActiesInPaneel !== false
          ? {
              action: {
                label: invoer.lang === 'uk' ? 'Відповісти' : 'Antwoorden',
                onAction: () => {
                  if (typeof window === 'undefined') return;
                  if (window.location.hostname.startsWith('mail.')) {
                    window.dispatchEvent(
                      new CustomEvent(MAIL_OPEN_ACTIE_EVENT, {
                        detail: { messageId: bericht.id, accountId: acc, actie: 'antwoorden' },
                      }),
                    );
                  } else {
                    window.location.assign(`https://mail.tarasevych.com${bouwInkomendePostMeldingLink(bericht.id, { accountId: acc, actie: 'antwoorden' })}`);
                  }
                },
              },
            }
          : {}),
      });
    }
  }

  if (verwerkt > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('mijn-ruimte:meldingen-ververs'));
  }

  return { verwerkt, modus: voorkeuren.modus };
}
