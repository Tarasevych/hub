// Стійкий спільний стан плаваючих вікон гнучкого групування пошти, швидких налаштувань та перетягування (MAILGROEP-001).
// Blijvende gedeelde toestand voor zwevende groepsvensters, snelle instellingen en slepen-en-neerzetten tussen mappen en groepen.
import { useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react';
import {
  berekenGroepLidmaatschap,
  maakLegeWerkruimteServerStaat,
  normaliseerWerkruimteServerStaat,
  voegWerkruimteServerStaatSamen,
  type MailBerichtVoorGroep,
  type MailGroepAntwoordConcept,
  type MailGroepAntwoordMandje,
  type MailGroepBewerkerConcept,
  type MailGroepEigenLogo,
  type MailGroepenSorteerModus,
  type MailGroepFilterKnoop,
  type MailGroepUitsluitingen,
  type MailGroepenWerkruimteServerStaat,
  type MailLijstEenheid,
  type MailOndubbeldBericht,
  type MailVastgezetBerichtMeta,
  type MailVerzendAlias,
} from '../../shared/mail-groepering';
import type { GroepOntvangerDoel, MailKanaalPaspoort, MailVerzendingModus } from '../../shared/mail-aanbieder-grenzen';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import { api } from '../platform/client';
import { huidigeRuimte, opRuimteWissel } from '../tech/ruimtes/ruimte-signaal';
import { vensterBeheer } from '../platform/vensters';
import { huidigTabblad } from './mail-koppel-model';

export type MailSleepModus = 'verplaatsen' | 'kopieren';

import { MAIL_NAVIGEER_TAB_EVENT } from '../platform/navigatie-gebeurtenissen';
export { MAIL_NAVIGEER_TAB_EVENT };
export const MAIL_KANAAL_ACTIE_EVENT = 'mail:kanaal-actie';
export const MAIL_OPEN_TOP_KANALEN_HUB_EVENT = 'mr:mail-open-top-kanalen-hub';

export type MailKanaalHubActieDetail =
  | { soort: 'kies'; kanaalSleutel: string }
  | { soort: 'herverbind'; kanaal: MailKanaalPaspoort }
  | { soort: 'toevoegen'; aanbiederSoort: 'google' | 'microsoft' | 'imap' }
  | { soort: 'verwijder'; kanaal: MailKanaalPaspoort };

export type MailSleepPayload = {
  soort: 'berichten' | 'hele-groep';
  berichtIds: string[];
  onderwerpen: string[];
  berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
  afzenders?: string[];
  onderwerpenPatronen?: string[];
  bronGroepId: string;
  bronGroepNaam?: string;
};

export type MailGroepVoorafInsluiten = {
  berichtIds: string[];
  berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
  afzenders?: string[];
  onderwerpenPatronen?: string[];
  bronNaam?: string;
};

export type MailGroepOngedaanGroepSnapshot = {
  id: string;
  naam: string;
  kleur: string;
  icoon?: string;
  beschrijving?: string;
  volgorde: number;
  ouderGroepId: string | null;
  actief: boolean;
  standaardAntwoordModus?: MailVerzendingModus;
  standaardKanaalSleutel?: string;
  filter: MailGroepFilterKnoop;
  uitgesloten: MailGroepUitsluitingen;
};

export type MailGroepOngedaanItem = {
  id: string;
  tijd: number;
  beschrijvingUk: string;
  beschrijvingNl: string;
  doelGroepId: string;
  herstelGroepen: MailGroepOngedaanGroepSnapshot[];
  verwijderGroepIds?: string[];
};

export type MailDropKeuzeDoel =
  | { soort: 'bericht'; doelBerichtId: string; doelGroepId?: string; subgroepId?: string }
  | { soort: 'groep'; doelGroepId: string; voorgesteldSubgroepId?: string; vanKopSleep?: boolean }
  | { soort: 'zonder-subgroep'; ouderGroepId: string }
  | { soort: 'nieuwe-groep' }
  | { soort: 'map'; mapSleutel: string; mapNaam: string };

export type RijDropZone = 'boven' | 'midden' | 'onder';

export type MailInvoegSlot =
  | {
      soort: 'tussen-berichten';
      doelGroepId: string;
      doelGroepNaam: string;
      ankerBerichtId: string;
      zone: 'boven' | 'onder';
      lineLeft: number;
      lineWidth: number;
      lineTop: number;
    }
  | {
      soort: 'tussen-subgroepen';
      ouderGroepId: string;
      ouderGroepNaam: string;
      ankerSubId: string;
      zone: 'boven' | 'onder';
      lineLeft: number;
      lineWidth: number;
      lineTop: number;
    }
  | {
      soort: 'tussen-boom-groepen';
      ankerGroepId: string;
      ankerGroepNaam: string;
      zone: 'boven' | 'onder';
      lineLeft: number;
      lineWidth: number;
      lineTop: number;
    }
  | {
      soort: 'doel-element';
      el: HTMLElement;
      enclosingGroepId?: string;
      enclosingGroepNaam?: string;
      vensterOuderGroepId?: string;
      vensterOuderGroepNaam?: string;
      onderliggendBerichtId?: string;
    };

export function bepaalRijDropZone(rect: DOMRect, clientY: number): RijDropZone {
  const h = Math.max(1, rect.height);
  const ratio = (clientY - rect.top) / h;
  if (ratio <= 0.27) return 'boven';
  if (ratio >= 0.73) return 'onder';
  return 'midden';
}

let invoegLijnEl: HTMLDivElement | null = null;
let invoegLabelEl: HTMLSpanElement | null = null;
let kopDoelPilEl: HTMLDivElement | null = null;

export function toonInvoegLijn(left: number, width: number, top: number, label?: string): void {
  if (typeof document === 'undefined') return;
  if (!invoegLijnEl) {
    invoegLijnEl = document.createElement('div');
    invoegLijnEl.id = 'mailSleepInvoegLijn';
    invoegLijnEl.className = 'mail-sleep-invoeg-lijn';
    invoegLijnEl.setAttribute('aria-hidden', 'true');
    invoegLijnEl.style.position = 'fixed';
    invoegLabelEl = document.createElement('span');
    invoegLabelEl.id = 'mailSleepInvoegLabel';
    invoegLabelEl.className = 'mail-sleep-invoeg-label';
    invoegLabelEl.style.display = 'none';
    invoegLijnEl.appendChild(invoegLabelEl);
    document.body.appendChild(invoegLijnEl);
  }
  const vw = window.innerWidth || 1280;
  const veiligeLeft = Math.max(6, Math.min(vw - 40, Math.round(left)));
  const veiligeWidth = Math.max(40, Math.min(vw - veiligeLeft - 6, Math.round(width)));
  invoegLijnEl.style.display = 'block';
  invoegLijnEl.style.left = `${veiligeLeft}px`;
  invoegLijnEl.style.width = `${veiligeWidth}px`;
  invoegLijnEl.style.top = `${Math.round(top)}px`;
  if (invoegLabelEl) {
    const schoon = String(label || '').trim();
    if (schoon) {
      invoegLabelEl.textContent = schoon;
      invoegLabelEl.style.display = 'inline-flex';
    } else {
      invoegLabelEl.style.display = 'none';
      invoegLabelEl.textContent = '';
    }
  }
}

export function verbergInvoegLijn(): void {
  if (invoegLijnEl) {
    invoegLijnEl.style.display = 'none';
  }
  if (invoegLabelEl) {
    invoegLabelEl.style.display = 'none';
    invoegLabelEl.textContent = '';
  }
}

export function toonKopSleepDoelPil(x: number, y: number, tekst: string): void {
  if (typeof document === 'undefined' || !tekst) return;
  if (!kopDoelPilEl) {
    kopDoelPilEl = document.createElement('div');
    kopDoelPilEl.id = 'mailKopSleepDoelPil';
    kopDoelPilEl.className = 'mail-kop-sleep-doel-pil';
    kopDoelPilEl.setAttribute('aria-hidden', 'true');
    kopDoelPilEl.style.position = 'fixed';
    kopDoelPilEl.style.pointerEvents = 'none';
    kopDoelPilEl.style.zIndex = '269000';
    document.body.appendChild(kopDoelPilEl);
  }
  const vw = window.innerWidth || 1280;
  kopDoelPilEl.textContent = tekst;
  kopDoelPilEl.style.display = 'inline-flex';
  kopDoelPilEl.style.left = `${Math.max(8, Math.min(vw - 280, Math.round(x - 90)))}px`;
  kopDoelPilEl.style.top = `${Math.max(8, Math.round(y - 42))}px`;
}

export function verbergKopSleepDoelPil(): void {
  if (kopDoelPilEl) {
    kopDoelPilEl.style.display = 'none';
    kopDoelPilEl.textContent = '';
  }
}

export function vindInvoegSlotOpPunt(
  x: number,
  y: number,
  opts: {
    payloadSoort: 'berichten' | 'hele-groep';
    bronGroepId?: string;
    enkelBerichtId?: string;
    negeerVensterId?: string;
  },
): MailInvoegSlot | null {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return null;
  const stapels = document.elementsFromPoint(x, y);
  const bronGid = opts.bronGroepId || '';

  const skipEl = (el: Element): boolean => {
    if (!(el instanceof HTMLElement)) return true;
    if (el.id === 'mailSleepInvoegLijn' || el.id === 'mailSleepInvoegLabel' || el.id === 'mailKopSleepDoelPil') return true;
    if (el.closest('[data-mail-touch-ghost], #mailSleepInvoegLijn, #mailKopSleepDoelPil')) return true;
    if (opts.negeerVensterId && el.closest(`[data-venster="${opts.negeerVensterId}"]`)) return true;
    return false;
  };

  // 0) Цілі всередині полів отримувачів і вікна «Новий лист» завжди мають найвищий пріоритет
  for (const raw of stapels) {
    if (skipEl(raw)) continue;
    const ontvangerRijEl = (raw as HTMLElement).closest('[data-ontvanger-drop-rol]') as HTMLElement | null;
    if (ontvangerRijEl && !(opts.payloadSoort === 'hele-groep' && ontvangerRijEl.closest('[data-mail-drop-opstel="aan"]'))) {
      return { soort: 'doel-element', el: ontvangerRijEl };
    }
    const opstelZoneEl = (raw as HTMLElement).closest('[data-mail-drop-opstel]') as HTMLElement | null;
    if (opstelZoneEl) return { soort: 'doel-element', el: opstelZoneEl };
    if ((raw as HTMLElement).closest('.venster, .mail-new-message')) break;
  }

  // 1) Дерева груп у бічній панелі, налаштуваннях та фільтрах (вставка між групами для hele-groep)
  if (opts.payloadSoort === 'hele-groep') {
    for (const raw of stapels) {
      if (skipEl(raw)) continue;
      const boomWrap = (raw as HTMLElement).closest('.mail-sidebar-groepen-lijst, .mail-groepen-boom, .mzv2-lijst-items') as HTMLElement | null;
      if (!boomWrap) continue;
      const rijen = [...boomWrap.querySelectorAll('.mail-zijbalk-groep-rij[data-mail-drop-groep], .mail-groep-rij-houder[data-mail-drop-groep], .mzv2-groep-rij[data-mail-drop-groep]')] as HTMLElement[];
      if (rijen.length) {
        const box = boomWrap.getBoundingClientRect();
        if (x >= box.left - 8 && x <= box.right + 8) {
          for (let i = 0; i < rijen.length; i += 1) {
            const rij = rijen[i];
            const gid = rij.getAttribute('data-mail-drop-groep') || '';
            const naam = rij.getAttribute('data-mail-drop-groep-naam') || gid;
            const rect = rij.getBoundingClientRect();
            const prevRect = i > 0 ? rijen[i - 1].getBoundingClientRect() : null;
            const nextRect = i + 1 < rijen.length ? rijen[i + 1].getBoundingClientRect() : null;
            if (i === 0 && y >= rect.top - 12 && y <= rect.top + rect.height * 0.26 && gid !== bronGid) {
              return { soort: 'tussen-boom-groepen', ankerGroepId: gid, ankerGroepNaam: naam, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: rect.top - 2 };
            }
            if (prevRect && y > prevRect.bottom && y < rect.top) {
              const prevGid = rijen[i - 1].getAttribute('data-mail-drop-groep') || '';
              if (gid !== bronGid && prevGid !== bronGid) {
                return { soort: 'tussen-boom-groepen', ankerGroepId: gid, ankerGroepNaam: naam, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: Math.round((prevRect.bottom + rect.top) / 2) };
              }
            }
            if (y >= rect.top && y <= rect.bottom && gid !== bronGid) {
              const ratio = (y - rect.top) / Math.max(1, rect.height);
              if (ratio <= 0.26) {
                return { soort: 'tussen-boom-groepen', ankerGroepId: gid, ankerGroepNaam: naam, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: prevRect ? Math.round((prevRect.bottom + rect.top) / 2) : rect.top - 2 };
              }
              if (ratio >= 0.74) {
                return { soort: 'tussen-boom-groepen', ankerGroepId: gid, ankerGroepNaam: naam, zone: 'onder', lineLeft: rect.left, lineWidth: rect.width, lineTop: nextRect ? Math.round((rect.bottom + nextRect.top) / 2) : rect.bottom + 2 };
              }
              return { soort: 'doel-element', el: rij, enclosingGroepId: gid, enclosingGroepNaam: naam };
            }
          }
          const last = rijen[rijen.length - 1];
          const lastGid = last.getAttribute('data-mail-drop-groep') || '';
          const lastRect = last.getBoundingClientRect();
          if (y > lastRect.bottom && y <= lastRect.bottom + 14 && lastGid && lastGid !== bronGid) {
            return { soort: 'tussen-boom-groepen', ankerGroepId: lastGid, ankerGroepNaam: last.getAttribute('data-mail-drop-groep-naam') || lastGid, zone: 'onder', lineLeft: lastRect.left, lineWidth: lastRect.width, lineTop: lastRect.bottom + 2 };
          }
        }
      }
      break;
    }
  }

  // 2) Вставка листів у зазорах між рядками та на верхньому/нижньому краї рядків
  if (opts.payloadSoort === 'berichten') {
    for (const raw of stapels) {
      if (skipEl(raw)) continue;
      const lijst = (raw as HTMLElement).closest('[data-mail-lijst-groep]') as HTMLElement | null;
      if (!lijst) continue;
      const gid = lijst.getAttribute('data-mail-lijst-groep') || '';
      const gnaam = lijst.getAttribute('data-mail-lijst-groep-naam') || gid;
      const rijen = [...lijst.querySelectorAll(':scope > [data-mail-drop-bericht]')] as HTMLElement[];
      if (rijen.length > 0) {
        const lRect = lijst.getBoundingClientRect();
        if (x >= lRect.left - 8 && x <= lRect.right + 8) {
          for (let i = 0; i < rijen.length; i += 1) {
            const rij = rijen[i];
            const bid = rij.getAttribute('data-mail-drop-bericht') || '';
            const rect = rij.getBoundingClientRect();
            const prevRect = i > 0 ? rijen[i - 1].getBoundingClientRect() : null;
            const nextRect = i + 1 < rijen.length ? rijen[i + 1].getBoundingClientRect() : null;
            if (i === 0 && y >= rect.top - 16 && y <= rect.top + rect.height * 0.28) {
              return { soort: 'tussen-berichten', doelGroepId: gid, doelGroepNaam: gnaam, ankerBerichtId: bid, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: rect.top - 2 };
            }
            if (prevRect && y > prevRect.bottom && y < rect.top) {
              const prevBid = rijen[i - 1].getAttribute('data-mail-drop-bericht') || '';
              const dichterBijVolgende = (rect.top - y) <= (y - prevRect.bottom);
              return {
                soort: 'tussen-berichten',
                doelGroepId: gid,
                doelGroepNaam: gnaam,
                ankerBerichtId: dichterBijVolgende ? bid : prevBid,
                zone: dichterBijVolgende ? 'boven' : 'onder',
                lineLeft: rect.left,
                lineWidth: rect.width,
                lineTop: Math.round((prevRect.bottom + rect.top) / 2),
              };
            }
            if (y >= rect.top && y <= rect.bottom) {
              const zone = bepaalRijDropZone(rect, y);
              if (zone === 'boven') {
                return { soort: 'tussen-berichten', doelGroepId: gid, doelGroepNaam: gnaam, ankerBerichtId: bid, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: prevRect ? Math.round((prevRect.bottom + rect.top) / 2) : rect.top - 2 };
              }
              if (zone === 'onder') {
                return { soort: 'tussen-berichten', doelGroepId: gid, doelGroepNaam: gnaam, ankerBerichtId: bid, zone: 'onder', lineLeft: rect.left, lineWidth: rect.width, lineTop: nextRect ? Math.round((rect.bottom + nextRect.top) / 2) : rect.bottom + 2 };
              }
              if (!opts.enkelBerichtId || bid !== opts.enkelBerichtId) {
                return { soort: 'doel-element', el: rij, enclosingGroepId: gid, enclosingGroepNaam: gnaam, onderliggendBerichtId: bid };
              }
              return null;
            }
          }
          const last = rijen[rijen.length - 1];
          const lastRect = last.getBoundingClientRect();
          if (y > lastRect.bottom && y <= lastRect.bottom + 22) {
            return { soort: 'tussen-berichten', doelGroepId: gid, doelGroepNaam: gnaam, ankerBerichtId: last.getAttribute('data-mail-drop-bericht') || '', zone: 'onder', lineLeft: lastRect.left, lineWidth: lastRect.width, lineTop: lastRect.bottom + 2 };
          }
        }
      }
      break;
    }
  }

  // 3) Вставка групи МІЖ підгрупами (у зазорах і на межах блоків підгруп)
  if (opts.payloadSoort === 'hele-groep') {
    for (const raw of stapels) {
      if (skipEl(raw)) continue;
      const subsHouder = (raw as HTMLElement).closest('[data-mail-subgroepen-ouder]') as HTMLElement | null;
      if (!subsHouder) continue;
      const ouderGid = subsHouder.getAttribute('data-mail-subgroepen-ouder') || '';
      if (!ouderGid || ouderGid === bronGid) continue;
      const ouderNaam = subsHouder.getAttribute('data-mail-subgroepen-ouder-naam') || ouderGid;
      const subs = [...subsHouder.querySelectorAll(':scope > .mail-subgroep-blok[data-mail-drop-groep]')] as HTMLElement[];
      if (subs.length > 0) {
        const sRect = subsHouder.getBoundingClientRect();
        if (x >= sRect.left - 8 && x <= sRect.right + 8) {
          for (let i = 0; i < subs.length; i += 1) {
            const sb = subs[i];
            const sgid = sb.getAttribute('data-mail-drop-groep') || '';
            const rect = sb.getBoundingClientRect();
            const prevRect = i > 0 ? subs[i - 1].getBoundingClientRect() : null;
            const nextRect = i + 1 < subs.length ? subs[i + 1].getBoundingClientRect() : null;
            const kop = sb.querySelector('.mail-subgroep-kop') as HTMLElement | null;
            const kopH = kop ? kop.getBoundingClientRect().height : 38;
            if (i === 0 && y >= rect.top - 22 && y <= rect.top + Math.min(14, kopH * 0.34) && sgid !== bronGid) {
              return { soort: 'tussen-subgroepen', ouderGroepId: ouderGid, ouderGroepNaam: ouderNaam, ankerSubId: sgid, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: rect.top - 3 };
            }
            if (prevRect && y > prevRect.bottom && y < rect.top) {
              const prevSgid = subs[i - 1].getAttribute('data-mail-drop-groep') || '';
              if (sgid !== bronGid && prevSgid !== bronGid) {
                return { soort: 'tussen-subgroepen', ouderGroepId: ouderGid, ouderGroepNaam: ouderNaam, ankerSubId: sgid, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: Math.round((prevRect.bottom + rect.top) / 2) };
              }
            }
            if (y >= rect.top && y <= rect.bottom && sgid !== bronGid) {
              if (y <= rect.top + Math.min(14, kopH * 0.32)) {
                return { soort: 'tussen-subgroepen', ouderGroepId: ouderGid, ouderGroepNaam: ouderNaam, ankerSubId: sgid, zone: 'boven', lineLeft: rect.left, lineWidth: rect.width, lineTop: prevRect ? Math.round((prevRect.bottom + rect.top) / 2) : rect.top - 3 };
              }
              if (y >= rect.bottom - 14) {
                return { soort: 'tussen-subgroepen', ouderGroepId: ouderGid, ouderGroepNaam: ouderNaam, ankerSubId: sgid, zone: 'onder', lineLeft: rect.left, lineWidth: rect.width, lineTop: nextRect ? Math.round((rect.bottom + nextRect.top) / 2) : rect.bottom + 3 };
              }
            }
          }
          const last = subs[subs.length - 1];
          const lastSgid = last.getAttribute('data-mail-drop-groep') || '';
          const lastRect = last.getBoundingClientRect();
          if (y > lastRect.bottom && y <= lastRect.bottom + 14 && lastSgid && lastSgid !== bronGid) {
            return { soort: 'tussen-subgroepen', ouderGroepId: ouderGid, ouderGroepNaam: ouderNaam, ankerSubId: lastSgid, zone: 'onder', lineLeft: lastRect.left, lineWidth: lastRect.width, lineTop: lastRect.bottom + 3 };
          }
        }
      }
      break;
    }
  }

  // 4) Загальна ціль під курсором (група, підгрупа, вікно групи, лист, канал, тека)
  for (const raw of stapels) {
    if (skipEl(raw)) continue;
    const cand = (raw as HTMLElement).closest('[data-mail-drop-zonder-subgroep], [data-mail-drop-kanaal], [data-mail-drop-antwoord], [data-mail-drop-bericht], [data-mail-drop-map], [data-mail-drop-nieuwe-groep], [data-mail-drop-groep]') as HTMLElement | null;
    if (!cand) continue;
    if (opts.payloadSoort === 'hele-groep') {
      const dg = cand.getAttribute('data-mail-drop-groep');
      if (dg && dg === bronGid) continue;
      if (cand.hasAttribute('data-mail-drop-bericht') || cand.hasAttribute('data-mail-drop-zonder-subgroep')) {
        const enclosing = (raw as HTMLElement).closest('[data-mail-drop-groep]') as HTMLElement | null;
        const egid = enclosing?.getAttribute('data-mail-drop-groep') || '';
        if (enclosing && egid && egid !== bronGid) {
          const vensterOuder = enclosing.closest('[data-mail-subgroepen-ouder]') as HTMLElement | null;
          const voId = vensterOuder?.getAttribute('data-mail-subgroepen-ouder') || '';
          const voNaam = vensterOuder?.getAttribute('data-mail-subgroepen-ouder-naam') || voId;
          return {
            soort: 'doel-element',
            el: enclosing,
            enclosingGroepId: egid,
            enclosingGroepNaam: enclosing.getAttribute('data-mail-drop-groep-naam') || egid,
            ...(voId && voId !== bronGid && voId !== egid ? { vensterOuderGroepId: voId, vensterOuderGroepNaam: voNaam } : {}),
            onderliggendBerichtId: cand.getAttribute('data-mail-drop-bericht') || undefined,
          };
        }
        continue;
      }
      const vensterOuder = cand.closest('[data-mail-subgroepen-ouder]') as HTMLElement | null;
      const voId = vensterOuder?.getAttribute('data-mail-subgroepen-ouder') || '';
      const voNaam = vensterOuder?.getAttribute('data-mail-subgroepen-ouder-naam') || voId;
      return {
        soort: 'doel-element',
        el: cand,
        enclosingGroepId: dg || undefined,
        enclosingGroepNaam: cand.getAttribute('data-mail-drop-groep-naam') || dg || undefined,
        ...(voId && voId !== bronGid && voId !== dg ? { vensterOuderGroepId: voId, vensterOuderGroepNaam: voNaam } : {}),
      };
    }
    const db = cand.getAttribute('data-mail-drop-bericht') || '';
    if (db && opts.enkelBerichtId && db === opts.enkelBerichtId) continue;
    const enc = cand.closest('[data-mail-drop-groep]') as HTMLElement | null;
    return {
      soort: 'doel-element',
      el: cand,
      enclosingGroepId: cand.getAttribute('data-mail-drop-groep') || enc?.getAttribute('data-mail-drop-groep') || undefined,
      enclosingGroepNaam: cand.getAttribute('data-mail-drop-groep-naam') || enc?.getAttribute('data-mail-drop-groep-naam') || undefined,
      onderliggendBerichtId: db || undefined,
    };
  }
  return null;
}

export type MailDropKeuzeStaat = {
  payload: MailSleepPayload;
  doel: MailDropKeuzeDoel;
};

export type MailVastgehoudenSleep = MailSleepPayload & {
  label: string;
  vastgehoudenOp: number;
};

export type MailGroepKlembord = {
  berichtIds: string[];
  onderwerpen: string[];
  berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
  bronGroepId: string;
  bronGroepNaam?: string;
  modus: 'kopieren' | 'knippen';
};

export type MailActieveSelectieBron =
  | { soort: 'groep'; groepId: string }
  | { soort: 'postvak' }
  | null;

export type MailBewerkerStaat = {
  open: boolean;
  groep: MailGroepOverzichtRij | null;
  ouderId: string | null;
  voorafInsluiten?: MailGroepVoorafInsluiten | null;
};

export type MailMiniLezerVenster = {
  vensterId: string;
  soort: 'bericht' | 'cluster';
  titel: string;
  berichtIds: string[];
  focusBerichtId?: string;
  bronGroepId?: string;
  bronGroepNaam?: string;
  kleur?: string;
};

export type MailGroepInLezerOpties = {
  subgroepId?: string;
  sorteerModus?: 'subgroepen_datum' | 'onderwerp_datum' | 'datum' | 'ontvangers_datum' | 'afzenders_datum';
  focusOnderwerpKern?: string;
};

export type MailOverzichtSnapshot = {
  kanalen: MailKanaalPaspoort[];
  groepen: MailGroepOverzichtRij[];
  eenheden: MailLijstEenheid[];
  zonderGroepAantal: number;
  oudeRegelsVoorbeeld?: boolean;
  bronBerichten: MailOndubbeldBericht[];
  clientBerichten: MailBerichtVoorGroep[];
};

export type MailGroepenWerkruimteStaat = {
  bijgewerktOp: number;
  actieveGroepId: string;
  actiefKanaalFilter: string;
  openGroepVensterIds: string[];
  openMiniVensters: MailMiniLezerVenster[];
  geminimaliseerdIds: string[];
  dokPositie: { left: number; top: number } | null;
  bewerkerStaat: MailBewerkerStaat;
  antwoordGroepId: string | null;
  snelleInstellingenOpen: boolean;
  sleepModus: MailSleepModus;
  actieveSleep: MailSleepPayload | null;
  vastgehoudenSleep: MailVastgehoudenSleep | null;
  dropKeuze: MailDropKeuzeStaat | null;
  klembord: MailGroepKlembord | null;
  actieveBron: MailActieveSelectieBron;
  overzichtSnapshot: MailOverzichtSnapshot | null;
  ongedaanStapel: MailGroepOngedaanItem[];
  bewerkerConcepten: Record<string, MailGroepBewerkerConcept>;
  antwoordConcepten: Record<string, MailGroepAntwoordConcept>;
  groepenSorteerModus: MailGroepenSorteerModus;
  ingeklapteGroepIds: string[];
  ingeklapteVensterIds: string[];
  groepenSectieOpen: boolean;
  kanalenBalkOpen: boolean;
  groeperenInMappen: boolean;
  standaardInkomendKanaal: string;
  hubMeta: { actieveTab: string; actiefEffectiefKanaal: string };
  kanaalProfielen: Record<string, { naam?: string; foto?: string }>;
  recenteKleuren: string[];
  recenteIconen: string[];
  populaireIconen: Record<string, number>;
  eigenLogos: MailGroepEigenLogo[];
  antwoordMandje: MailGroepAntwoordMandje;
  verzendAliassen: MailVerzendAlias[];
  actiefMenuId: string | null;
  serverSyncStatus: 'idle' | 'bezig' | 'gesynchroniseerd' | 'lokaal';
  herlaadTeller: number;
};

const OPSLAG_PREFIX = 'mr-mail-groepen-werkruimte-v1:';
const VENSTERS_OPSLAG_KEY = 'mijn-ruimte-vensters-v1';
const VENSTER_GROUP_PREFIX = 'mail-groep-werk-';
export const VENSTER_SNELLE_INSTELLINGEN_ID = 'mail-snelle-instellingen';
export const VENSTER_GROEP_BEWERKER_ID = 'mail-groep-bewerker';
export const VENSTER_GROEP_ANTWOORD_ID = 'mail-groep-antwoord';

export function isSmalMobielScherm(): boolean {
  try {
    return typeof window !== 'undefined' && window.innerWidth <= 720;
  } catch {
    return false;
  }
}

export function mailVensterNaarServerStaat(s: MailGroepenWerkruimteStaat): MailGroepenWerkruimteServerStaat {
  return normaliseerWerkruimteServerStaat({
    v: 1,
    bijgewerktOp: s.bijgewerktOp,
    actieveGroepId: s.actieveGroepId,
    actiefKanaalFilter: s.actiefKanaalFilter,
    openGroepVensterIds: s.openGroepVensterIds,
    geminimaliseerdIds: s.geminimaliseerdIds,
    dokPositie: s.dokPositie,
    bewerkerOpen: s.bewerkerStaat.open,
    bewerkerGroepId: s.bewerkerStaat.groep?.id || null,
    bewerkerOuderId: s.bewerkerStaat.ouderId || null,
    antwoordGroepId: s.antwoordGroepId,
    snelleInstellingenOpen: s.snelleInstellingenOpen,
    sleepModus: s.sleepModus,
    bewerkerConcepten: s.bewerkerConcepten,
    antwoordConcepten: s.antwoordConcepten,
    groepenSorteerModus: s.groepenSorteerModus,
    ingeklapteGroepIds: s.ingeklapteGroepIds,
    ingeklapteVensterIds: s.ingeklapteVensterIds,
    groepenSectieOpen: s.groepenSectieOpen,
    kanalenBalkOpen: s.kanalenBalkOpen,
    groeperenInMappen: s.groeperenInMappen,
    recenteKleuren: s.recenteKleuren,
    recenteIconen: s.recenteIconen,
    populaireIconen: s.populaireIconen,
    eigenLogos: s.eigenLogos,
    antwoordMandje: s.antwoordMandje,
    verzendAliassen: s.verzendAliassen,
  });
}

function opslagSleutel(): string {
  try {
    return `${OPSLAG_PREFIX}${huidigeRuimte()}`;
  } catch {
    return `${OPSLAG_PREFIX}prive`;
  }
}

function standaardKanaalOpslagSleutel(): string {
  try {
    return `tsv:mail-standaard-kanaal:v1:${huidigeRuimte()}`;
  } catch {
    return 'tsv:mail-standaard-kanaal:v1:prive';
  }
}

function leesStandaardInkomendKanaal(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return String(localStorage.getItem(standaardKanaalOpslagSleutel()) || '').trim();
  } catch {
    return '';
  }
}

function bewaarStandaardInkomendKanaal(sleutel: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const schoon = String(sleutel || '').trim();
    if (schoon) localStorage.setItem(standaardKanaalOpslagSleutel(), schoon);
    else localStorage.removeItem(standaardKanaalOpslagSleutel());
  } catch {
    // negeer opslagbeperkingen
  }
}

export function leesPersistStaat(): MailGroepenWerkruimteServerStaat & {
  bewerkerGroepId?: string | null;
  bewerkerOuderId?: string | null;
} {
  try {
    const sleutel = opslagSleutel();
    const sRaw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(sleutel) : null;
    const lRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(sleutel) : null;
    const raw = lRaw || sRaw;
    if (!raw) return maakLegeWerkruimteServerStaat();
    return normaliseerWerkruimteServerStaat(JSON.parse(raw));
  } catch {
    return maakLegeWerkruimteServerStaat();
  }
}

let syncTimer: number | null = null;
let serverSyncMagFn: () => boolean = () => false;
let laatsteServerLadenOp = 0;
let geregistreerdeTouchDropOpGroep: ((doelGroepId: string, payload: MailSleepPayload) => void) | null = null;
let geregistreerdeTouchDropNieuweGroep: ((payload: MailSleepPayload) => void) | null = null;
let geregistreerdeTouchDropOpBericht: ((doelBerichtId: string, payload: MailSleepPayload) => void) | null = null;
let geregistreerdeTouchDropOpMap: ((mapSleutel: string, mapNaam: string, payload: MailSleepPayload) => void) | null = null;
let geregistreerdeTouchDropOpZonder: ((ouderGroepId: string, payload: MailSleepPayload) => void) | null = null;
let geregistreerdeTouchDropOpKanaal: ((kanaalSleutel: string, payload: MailSleepPayload) => void) | null = null;
let geregistreerdeTouchDropOpAntwoord: ((payload: MailSleepPayload) => void) | null = null;
let geregistreerdeTouchDropOpRijZone: ((doelBerichtId: string, zone: RijDropZone, payload: MailSleepPayload, doelGroepId?: string) => void) | null = null;
let geregistreerdeTouchSlotDrop: ((slot: MailInvoegSlot, payload: MailSleepPayload) => void) | null = null;
let geregistreerdeBoomHerorden: ((bronGroepId: string, ankerGroepId: string, zone: 'boven' | 'onder') => void) | null = null;
export type MailOpstelDropZone = 'aan' | 'onderwerp' | 'inhoud' | 'bijlagen';

let geregistreerdeOpenGroepInLezer: ((groepId: string, opties?: MailGroepInLezerOpties) => void) | null = null;
let geregistreerdeOpstelDrop: ((zone: MailOpstelDropZone, payload: MailSleepPayload) => void) | null = null;
let html5AutoScrollRaf: number | null = null;
let html5DragX = 0;
let html5DragY = 0;
let html5DragActief = false;
let html5BronScrollers: HTMLElement[] = [];

function stopHtml5AutoScroll(): void {
  html5DragActief = false;
  html5DragX = 0;
  html5DragY = 0;
  html5BronScrollers = [];
  if (typeof window !== 'undefined') {
    window.removeEventListener('dragover', opHtml5DragOver, true);
    window.removeEventListener('dragend', stopHtml5AutoScroll, true);
    window.removeEventListener('drop', stopHtml5AutoScroll, true);
    if (html5AutoScrollRaf !== null) {
      window.cancelAnimationFrame(html5AutoScrollRaf);
      html5AutoScrollRaf = null;
    }
  }
}

function html5AutoScrollStap(): void {
  if (!html5DragActief || typeof window === 'undefined') {
    html5AutoScrollRaf = null;
    return;
  }
  if (html5DragX > 0 || html5DragY > 0) {
    voerSleepAutoScrollUit(html5DragX, html5DragY, html5BronScrollers);
  }
  html5AutoScrollRaf = window.requestAnimationFrame(html5AutoScrollStap);
}

function opHtml5DragOver(ev: DragEvent): void {
  html5DragX = ev.clientX;
  html5DragY = ev.clientY;
}

function startHtml5AutoScroll(bronEl?: Element | null): void {
  if (typeof window === 'undefined') return;
  if (bronEl) html5BronScrollers = verzamelScrollVoorouders(bronEl);
  if (html5DragActief) return;
  html5DragActief = true;
  window.addEventListener('dragover', opHtml5DragOver, { capture: true, passive: true });
  window.addEventListener('dragend', stopHtml5AutoScroll, { capture: true });
  window.addEventListener('drop', stopHtml5AutoScroll, { capture: true });
  if (html5AutoScrollRaf === null) {
    html5AutoScrollRaf = window.requestAnimationFrame(html5AutoScrollStap);
  }
}

async function stuurNaarServerNu(): Promise<void> {
  if (!serverSyncMagFn() || typeof window === 'undefined') return;
  const payload = mailVensterNaarServerStaat(huidigeStaat);
  huidigeStaat = { ...huidigeStaat, serverSyncStatus: 'bezig' };
  meld();
  try {
    const resp = await api.post('/api/owner/mail/groepen/werkruimte-staat/opslaan', {
      ...mailGroepVerzoekContext(),
      staat: payload,
    });
    const d = (resp.data || {}) as { ok?: boolean; staat?: unknown };
    if (d.ok && d.staat) {
      const genorm = normaliseerWerkruimteServerStaat(d.staat);
      const lokaal = mailVensterNaarServerStaat(huidigeStaat);
      if (genorm.bijgewerktOp > lokaal.bijgewerktOp) {
        pasServerStaatToe(genorm, false);
      } else {
        huidigeStaat = { ...huidigeStaat, serverSyncStatus: 'gesynchroniseerd' };
        meld();
      }
      return;
    }
    huidigeStaat = { ...huidigeStaat, serverSyncStatus: 'lokaal' };
    meld();
  } catch {
    huidigeStaat = { ...huidigeStaat, serverSyncStatus: 'lokaal' };
    meld();
  }
}

function planServerOpslag(): void {
  if (!serverSyncMagFn() || typeof window === 'undefined') return;
  if (syncTimer !== null) window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    void stuurNaarServerNu();
  }, 450);
}

function bewaarPersistStaat(s: MailGroepenWerkruimteStaat, syncServer = true): void {
  try {
    const sleutel = opslagSleutel();
    const genorm = mailVensterNaarServerStaat(s);
    const payload = JSON.stringify(genorm);
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(sleutel, payload);
    if (typeof localStorage !== 'undefined') localStorage.setItem(sleutel, payload);
  } catch {
    // negeer opslagbeperkingen
  }
  if (syncServer) planServerOpslag();
}

export function mailGroepVerzoekContext(override?: {
  service?: string;
  tabContext?: string;
  sourceOrigin?: string;
}): { service: string; tabContext: string; sourceOrigin: string } {
  return {
    service: override?.service || 'mail',
    tabContext: override?.tabContext || huidigTabblad(),
    sourceOrigin: override?.sourceOrigin || (typeof location !== 'undefined' ? location.origin : ''),
  };
}

export function leesMailGroepApiFout(
  errOrData: unknown,
  nl: boolean,
  terugval: readonly [string, string],
): string {
  const t = (uk: string, n: string) => (nl ? n : uk);
  const obj =
    errOrData && typeof errOrData === 'object'
      ? (errOrData as {
          message?: unknown;
          response?: { data?: { fout?: unknown; error?: unknown; errorCode?: unknown; foutCode?: unknown } };
          fout?: unknown;
          error?: unknown;
          errorCode?: unknown;
          foutCode?: unknown;
        })
      : null;
  const data = obj?.response?.data || obj;
  if (data && Array.isArray(data.fout) && typeof data.fout[0] === 'string' && typeof data.fout[1] === 'string') {
    return data.fout[nl ? 1 : 0];
  }
  const code = String(data?.foutCode || data?.errorCode || data?.error || obj?.message || '').trim();
  switch (code) {
    case 'OWNER_MAIL_SESSION_REQUIRED':
    case 'OWNER_SESSION_CONTEXT_REQUIRED':
    case 'OWNER_SESSION_INVALID':
    case 'OWNER_SESSION_EXPIRED':
      return t(
        'Сесія пошти потребує контексту вкладки або повторного входу. Оновіть сторінку на mail.tarasevych.com і збережіть ще раз (чернетка збережена).',
        'De mailsessie mist tabcontext of moet vernieuwd worden. Vernieuw de pagina op mail en sla opnieuw op (concept blijft bewaard).',
      );
    case 'MAIL_GROEPERING_NIET_ACTIEF':
      return t(
        'Прапорець гнучких груп пошти (mail-groepering-v1) вимкнений на сервері.',
        'De vlag voor flexibele mailgroepen (mail-groepering-v1) staat uit op de server.',
      );
    case 'SLEUTELKLUIS_GESLOTEN':
      return t(
        'Ключове сховище заблоковане. Розблокуйте доступ і повторіть збереження.',
        'De sleutelkluis is vergrendeld. Ontgrendel deze en probeer opnieuw op te slaan.',
      );
    case 'NETWORK_ERROR':
      return t(
        'Втрачено з’єднання із сервером. Чернетку збережено локально — натисніть «Зберегти» ще раз, коли зв’язок повернеться.',
        'Geen verbinding met de server. Het concept blijft lokaal bewaard — probeer opnieuw zodra de verbinding terug is.',
      );
    case 'STEP_UP_REQUIRED':
    case 'STEP_UP_STRONG_REQUIRED':
      return t('Дію скасовано або потрібне додаткове підтвердження доступу.', 'Extra toegangsbevestiging vereist of geannuleerd.');
    default:
      if (code && code !== 'ABORTED' && !/^HTTP_\d+$/.test(code)) {
        return `${terugval[nl ? 1 : 0]} (${code})`;
      }
      return terugval[nl ? 1 : 0];
  }
}

export async function schrijfSysteemKlembord(tekst: string): Promise<boolean> {
  if (!tekst || typeof document === 'undefined') return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(tekst);
      return true;
    }
  } catch {
    // val terug op textarea-kopie
  }
  try {
    const area = document.createElement('textarea');
    area.value = tekst;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function formateerBerichtenTekst(
  berichten: readonly Pick<MailOndubbeldBericht, 'onderwerp' | 'van' | 'ontvangenOp'>[],
  nl: boolean,
): string {
  return berichten
    .map((b) => {
      const onderwerp = String(b.onderwerp || '').trim() || (nl ? 'Geen onderwerp' : 'Без теми');
      const van = String(b.van || '').trim();
      const datum =
        b.ontvangenOp && Number.isFinite(b.ontvangenOp)
          ? new Date(b.ontvangenOp).toLocaleDateString(nl ? 'nl-BE' : 'uk-UA', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '';
      return [onderwerp, van, datum].filter(Boolean).join(' · ');
    })
    .join('\n');
}

function initStaat(): MailGroepenWerkruimteStaat {
  const op = leesPersistStaat();
  return {
    bijgewerktOp: op.bijgewerktOp || 0,
    actieveGroepId: op.actieveGroepId || '',
    actiefKanaalFilter: op.actiefKanaalFilter || '',
    openGroepVensterIds: [...op.openGroepVensterIds],
    openMiniVensters: [],
    geminimaliseerdIds: [...op.geminimaliseerdIds],
    dokPositie: op.dokPositie ? { ...op.dokPositie } : null,
    bewerkerStaat: {
      open: Boolean(op.bewerkerOpen),
      groep: null,
      ouderId: op.bewerkerOuderId || null,
    },
    antwoordGroepId: op.antwoordGroepId || null,
    snelleInstellingenOpen: Boolean(op.snelleInstellingenOpen),
    sleepModus: op.sleepModus === 'kopieren' ? 'kopieren' : 'verplaatsen',
    actieveSleep: null,
    vastgehoudenSleep: null,
    dropKeuze: null,
    klembord: null,
    actieveBron: null,
    overzichtSnapshot: null,
    ongedaanStapel: [],
    bewerkerConcepten: op.bewerkerConcepten || {},
    antwoordConcepten: op.antwoordConcepten || {},
    groepenSorteerModus: op.groepenSorteerModus || 'handmatig',
    ingeklapteGroepIds: Array.isArray(op.ingeklapteGroepIds) ? [...op.ingeklapteGroepIds] : [],
    ingeklapteVensterIds: Array.isArray(op.ingeklapteVensterIds) ? [...op.ingeklapteVensterIds] : [],
    groepenSectieOpen: op.groepenSectieOpen !== false,
    kanalenBalkOpen: op.kanalenBalkOpen === true,
    groeperenInMappen: op.groeperenInMappen !== false,
    standaardInkomendKanaal: leesStandaardInkomendKanaal(),
    hubMeta: { actieveTab: 'inbox', actiefEffectiefKanaal: op.actiefKanaalFilter || '' },
    kanaalProfielen: {},
    recenteKleuren: Array.isArray(op.recenteKleuren) ? [...op.recenteKleuren] : [],
    recenteIconen: Array.isArray(op.recenteIconen) ? [...op.recenteIconen] : [],
    populaireIconen: op.populaireIconen ? { ...op.populaireIconen } : {},
    eigenLogos: Array.isArray(op.eigenLogos) ? op.eigenLogos.map((l) => ({ ...l })) : [],
    antwoordMandje: op.antwoordMandje
      ? { groepIds: [...op.antwoordMandje.groepIds], berichtIds: [...op.antwoordMandje.berichtIds] }
      : { groepIds: [], berichtIds: [] },
    verzendAliassen: Array.isArray(op.verzendAliassen)
      ? op.verzendAliassen.map((a) => ({ ...a, ...(a.groepIds ? { groepIds: [...a.groepIds] } : {}) }))
      : [],
    actiefMenuId: null,
    serverSyncStatus: 'idle',
    herlaadTeller: 0,
  };
}

let huidigeStaat: MailGroepenWerkruimteStaat = initStaat();
const luisteraars = new Set<() => void>();

function meld(): void {
  for (const l of luisteraars) l();
}

function andereOpenSleutelsVoorMobiel(s: MailGroepenWerkruimteStaat, actiefSleutel: string): string[] {
  const lijst: string[] = [];
  for (const gid of s.openGroepVensterIds) {
    const sl = `groep:${gid}`;
    if (sl !== actiefSleutel) lijst.push(sl);
  }
  if (s.bewerkerStaat.open && actiefSleutel !== 'bewerker') lijst.push('bewerker');
  if (s.antwoordGroepId && actiefSleutel !== 'antwoord') lijst.push('antwoord');
  if (s.snelleInstellingenOpen && actiefSleutel !== 'snelle-instellingen') lijst.push('snelle-instellingen');
  return lijst;
}

function zetMetMobielFocus(
  patch: Partial<MailGroepenWerkruimteStaat> | ((prev: MailGroepenWerkruimteStaat) => MailGroepenWerkruimteStaat),
  actiefSleutel: string,
): void {
  zet((prev) => {
    const basis = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
    const minSet = new Set(basis.geminimaliseerdIds.filter((x) => x !== actiefSleutel));
    if (isSmalMobielScherm()) {
      for (const andere of andereOpenSleutelsVoorMobiel(basis, actiefSleutel)) {
        minSet.add(andere);
      }
    }
    return {
      ...basis,
      geminimaliseerdIds: [...minSet].slice(-12),
      ingeklapteVensterIds: basis.ingeklapteVensterIds.filter((x) => x !== actiefSleutel),
    };
  });
}

function kompakteerVoorMobielZonderServer(s: MailGroepenWerkruimteStaat): MailGroepenWerkruimteStaat {
  if (!isSmalMobielScherm()) return s;
  const openAlle: string[] = [
    ...s.openGroepVensterIds.map((gid) => `groep:${gid}`),
    ...(s.antwoordGroepId ? ['antwoord'] : []),
    ...(s.bewerkerStaat.open ? ['bewerker'] : []),
    ...(s.snelleInstellingenOpen ? ['snelle-instellingen'] : []),
  ];
  const minSet = new Set(s.geminimaliseerdIds);
  const zichtbaar = openAlle.filter((k) => !minSet.has(k));
  if (zichtbaar.length <= 1) return s;
  // Залишаємо лише найактуальніше вікно (редактор -> відповідь -> останнє вікно групи), решту паркуємо у бокс.
  const prio =
    (zichtbaar.includes('bewerker') && 'bewerker')
    || (zichtbaar.includes('antwoord') && 'antwoord')
    || zichtbaar[zichtbaar.length - 1];
  for (const k of zichtbaar) {
    if (k !== prio) minSet.add(k);
  }
  return { ...s, geminimaliseerdIds: [...minSet].slice(-12) };
}

function pasServerStaatToe(serverStaat: MailGroepenWerkruimteServerStaat, trigSync = false): void {
  const s = huidigeStaat;
  const samengevoegd = voegWerkruimteServerStaatSamen(mailVensterNaarServerStaat(s), serverStaat);
  const snap = s.overzichtSnapshot;
  const bewerkerMatch =
    samengevoegd.bewerkerGroepId && snap
      ? snap.groepen.find((g) => g.id === samengevoegd.bewerkerGroepId) || null
      : s.bewerkerStaat.groep && s.bewerkerStaat.groep.id === samengevoegd.bewerkerGroepId
        ? s.bewerkerStaat.groep
        : null;
  let volgende: MailGroepenWerkruimteStaat = {
    ...s,
    bijgewerktOp: samengevoegd.bijgewerktOp,
    actieveGroepId: samengevoegd.actieveGroepId,
    actiefKanaalFilter: samengevoegd.actiefKanaalFilter,
    openGroepVensterIds: samengevoegd.openGroepVensterIds,
    geminimaliseerdIds: samengevoegd.geminimaliseerdIds,
    dokPositie: samengevoegd.dokPositie,
    bewerkerStaat: {
      open: samengevoegd.bewerkerOpen,
      groep: bewerkerMatch,
      ouderId: samengevoegd.bewerkerOuderId,
      voorafInsluiten: s.bewerkerStaat.voorafInsluiten || null,
    },
    antwoordGroepId: samengevoegd.antwoordGroepId,
    snelleInstellingenOpen: samengevoegd.snelleInstellingenOpen,
    sleepModus: samengevoegd.sleepModus,
    bewerkerConcepten: samengevoegd.bewerkerConcepten,
    antwoordConcepten: samengevoegd.antwoordConcepten,
    groepenSorteerModus: samengevoegd.groepenSorteerModus || s.groepenSorteerModus,
    ingeklapteGroepIds: samengevoegd.ingeklapteGroepIds ? [...samengevoegd.ingeklapteGroepIds] : s.ingeklapteGroepIds,
    ingeklapteVensterIds: samengevoegd.ingeklapteVensterIds ? [...samengevoegd.ingeklapteVensterIds] : s.ingeklapteVensterIds,
    groepenSectieOpen: typeof samengevoegd.groepenSectieOpen === 'boolean' ? samengevoegd.groepenSectieOpen : s.groepenSectieOpen,
    kanalenBalkOpen: typeof samengevoegd.kanalenBalkOpen === 'boolean' ? samengevoegd.kanalenBalkOpen : s.kanalenBalkOpen,
    groeperenInMappen: typeof samengevoegd.groeperenInMappen === 'boolean' ? samengevoegd.groeperenInMappen : s.groeperenInMappen,
    recenteKleuren: samengevoegd.recenteKleuren ? [...samengevoegd.recenteKleuren] : s.recenteKleuren,
    recenteIconen: samengevoegd.recenteIconen ? [...samengevoegd.recenteIconen] : s.recenteIconen,
    populaireIconen: samengevoegd.populaireIconen ? { ...samengevoegd.populaireIconen } : s.populaireIconen,
    eigenLogos: samengevoegd.eigenLogos ? samengevoegd.eigenLogos.map((l) => ({ ...l })) : s.eigenLogos,
    antwoordMandje: samengevoegd.antwoordMandje
      ? { groepIds: [...samengevoegd.antwoordMandje.groepIds], berichtIds: [...samengevoegd.antwoordMandje.berichtIds] }
      : s.antwoordMandje,
    verzendAliassen: samengevoegd.verzendAliassen
      ? samengevoegd.verzendAliassen.map((a) => ({ ...a, ...(a.groepIds ? { groepIds: [...a.groepIds] } : {}) }))
      : s.verzendAliassen,
    serverSyncStatus: 'gesynchroniseerd',
  };
  volgende = kompakteerVoorMobielZonderServer(volgende);
  if (JSON.stringify(mailVensterNaarServerStaat(volgende)) === JSON.stringify(mailVensterNaarServerStaat(s)) && s.serverSyncStatus === 'gesynchroniseerd') {
    return;
  }
  huidigeStaat = volgende;
  bewaarPersistStaat(huidigeStaat, trigSync);
  meld();
}

function zet(patch: Partial<MailGroepenWerkruimteStaat> | ((prev: MailGroepenWerkruimteStaat) => MailGroepenWerkruimteStaat), bewaar = true): void {
  const ruwe = typeof patch === 'function' ? patch(huidigeStaat) : { ...huidigeStaat, ...patch };
  if (ruwe === huidigeStaat) return;
  const volgende = bewaar ? { ...ruwe, bijgewerktOp: Math.max(Date.now(), (ruwe.bijgewerktOp || 0) + 1) } : ruwe;
  huidigeStaat = volgende;
  if (bewaar) bewaarPersistStaat(huidigeStaat, true);
  meld();
}

if (typeof window !== 'undefined') {
  try {
    opRuimteWissel(() => {
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
        syncTimer = null;
      }
      huidigeStaat = initStaat();
      meld();
    });
  } catch {
    // buiten browsercontext negeren
  }
}

export function mailGroepVensterId(groepId: string): string {
  return `${VENSTER_GROUP_PREFIX}${groepId}`;
}

export function mailMiniVensterId(vensterId: string): string {
  return `mail-mini-lezer-${vensterId}`;
}

/**
 * Коли користувач уперше відкриває «Швидкі налаштування», розміщуємо плаваюче вікно ліворуч від
 * вертикальної рейки якорів (`.mq-anker-rail`) і вище панелі дій (`.plaats-actiestapel`), без накладання.
 */
export function zorgVensterInitGeometrie(
  vensterId: string,
  opties: { breedte: number; hoogte: number; voorkeurRechts?: boolean },
): void {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(VENSTERS_OPSLAG_KEY);
    const alle = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    if (alle && typeof alle === 'object' && alle[vensterId]) return;

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const b = Math.min(opties.breedte, Math.max(280, vw - 20));
    const h = Math.min(opties.hoogte, Math.max(260, vh - 80));

    let x = Math.round((vw - b) / 2);
    if (opties.voorkeurRechts) {
      const rail = document.querySelector('.mq-anker-rail') as HTMLElement | null;
      const railLinks = rail ? rail.getBoundingClientRect().left : vw;
      const rechtsGrens = rail && rail.getBoundingClientRect().width > 0 && railLinks > vw * 0.5 ? railLinks - 14 : vw - 18;
      x = Math.max(12, Math.min(vw - b - 12, Math.round(rechtsGrens - b)));
    }
    const y = Math.max(16, Math.min(vh - h - 16, 56));
    alle[vensterId] = { b, h, x, y, max: false };
    localStorage.setItem(VENSTERS_OPSLAG_KEY, JSON.stringify(alle));
  } catch {
    // negeer localStorage-fout
  }
}

export const mailGroepenWerkruimteBeheer = {
  abonneer(fn: () => void): () => void {
    luisteraars.add(fn);
    return () => luisteraars.delete(fn);
  },
  momentopname(): MailGroepenWerkruimteStaat {
    return huidigeStaat;
  },
  openGroepVenster(groepId: string): void {
    if (!groepId) return;
    const vid = mailGroepVensterId(groepId);
    const idx = huidigeStaat.openGroepVensterIds.length;
    zorgVensterInitGeometrie(vid, {
      breedte: 460,
      hoogte: 520,
      voorkeurRechts: idx % 2 === 1,
    });
    vensterBeheer.naarVoren(vid);
    zetMetMobielFocus((prev) => ({
      ...prev,
      actieveBron: { soort: 'groep', groepId },
      openGroepVensterIds: prev.openGroepVensterIds.includes(groepId)
        ? prev.openGroepVensterIds
        : [...prev.openGroepVensterIds.slice(-7), groepId],
    }), `groep:${groepId}`);
  },
  sluitGroepVenster(groepId: string): void {
    const sleutel = `groep:${groepId}`;
    zet((prev) => {
      const volgendeOpen = prev.openGroepVensterIds.filter((id) => id !== groepId);
      const actieveBron: MailActieveSelectieBron =
        prev.actieveBron?.soort === 'groep' && prev.actieveBron.groepId === groepId
          ? volgendeOpen.length
            ? { soort: 'groep', groepId: volgendeOpen[volgendeOpen.length - 1] }
            : null
          : prev.actieveBron;
      return {
        ...prev,
        openGroepVensterIds: volgendeOpen,
        geminimaliseerdIds: prev.geminimaliseerdIds.filter((x) => x !== sleutel),
        actieveBron,
      };
    });
  },
  wisselGroepVenster(groepId: string): void {
    const sleutel = `groep:${groepId}`;
    if (huidigeStaat.openGroepVensterIds.includes(groepId)) {
      if (huidigeStaat.geminimaliseerdIds.includes(sleutel)) {
        this.herstelVenster(sleutel);
      } else {
        this.sluitGroepVenster(groepId);
      }
    } else {
      this.openGroepVenster(groepId);
    }
  },
  openBewerker(
    groep: MailGroepOverzichtRij | null,
    ouderId: string | null = null,
    voorafInsluiten: MailGroepVoorafInsluiten | null = null,
  ): void {
    zorgVensterInitGeometrie(VENSTER_GROEP_BEWERKER_ID, { breedte: 740, hoogte: 680 });
    vensterBeheer.naarVoren(VENSTER_GROEP_BEWERKER_ID);
    zetMetMobielFocus({
      bewerkerStaat: { open: true, groep, ouderId, voorafInsluiten },
    }, 'bewerker');
  },
  sluitBewerker(): void {
    zet((prev) => ({
      ...prev,
      geminimaliseerdIds: prev.geminimaliseerdIds.filter((x) => x !== 'bewerker'),
      bewerkerStaat: { open: false, groep: null, ouderId: null, voorafInsluiten: null },
    }));
  },
  registreerOngedaan(item: Omit<MailGroepOngedaanItem, 'id' | 'tijd'>): void {
    const id = `undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    zet(
      (prev) => ({
        ...prev,
        ongedaanStapel: [...prev.ongedaanStapel, { ...item, id, tijd: Date.now() }].slice(-15),
      }),
      false,
    );
  },
  neemLaatsteOngedaan(): MailGroepOngedaanItem | null {
    if (!huidigeStaat.ongedaanStapel.length) return null;
    const item = huidigeStaat.ongedaanStapel[huidigeStaat.ongedaanStapel.length - 1];
    zet((prev) => ({ ...prev, ongedaanStapel: prev.ongedaanStapel.slice(0, -1) }), false);
    return item;
  },
  wisOngedaan(id: string): void {
    zet(
      (prev) => ({ ...prev, ongedaanStapel: prev.ongedaanStapel.filter((x) => x.id !== id) }),
      false,
    );
  },
  openAntwoord(groepId: string): void {
    if (!groepId) return;
    zorgVensterInitGeometrie(VENSTER_GROEP_ANTWOORD_ID, { breedte: 760, hoogte: 640 });
    vensterBeheer.naarVoren(VENSTER_GROEP_ANTWOORD_ID);
    zetMetMobielFocus({ antwoordGroepId: groepId }, 'antwoord');
  },
  sluitAntwoord(): void {
    zet((prev) => ({
      ...prev,
      antwoordGroepId: null,
      geminimaliseerdIds: prev.geminimaliseerdIds.filter((x) => x !== 'antwoord'),
    }));
  },
  zetSnelleInstellingen(open: boolean): void {
    if (open) {
      zorgVensterInitGeometrie(VENSTER_SNELLE_INSTELLINGEN_ID, {
        breedte: 396,
        hoogte: 680,
        voorkeurRechts: true,
      });
      vensterBeheer.naarVoren(VENSTER_SNELLE_INSTELLINGEN_ID);
      zetMetMobielFocus({ snelleInstellingenOpen: true }, 'snelle-instellingen');
      return;
    }
    zet((prev) => ({
      ...prev,
      snelleInstellingenOpen: false,
      geminimaliseerdIds: prev.geminimaliseerdIds.filter((x) => x !== 'snelle-instellingen'),
    }));
  },
  wisselSnelleInstellingen(): void {
    if (huidigeStaat.snelleInstellingenOpen && huidigeStaat.geminimaliseerdIds.includes('snelle-instellingen')) {
      this.herstelVenster('snelle-instellingen');
      return;
    }
    this.zetSnelleInstellingen(!huidigeStaat.snelleInstellingenOpen);
  },
  minimaliseerVenster(sleutel: string): void {
    if (!sleutel) return;
    zet((prev) => {
      const bestaat =
        (sleutel === 'bewerker' && prev.bewerkerStaat.open)
        || (sleutel === 'antwoord' && Boolean(prev.antwoordGroepId))
        || (sleutel === 'snelle-instellingen' && prev.snelleInstellingenOpen)
        || (sleutel.startsWith('groep:') && prev.openGroepVensterIds.includes(sleutel.slice(6)))
        || (sleutel.startsWith('mini:') && prev.openMiniVensters.some((x) => x.vensterId === sleutel.slice(5)));
      if (!bestaat) return prev;
      if (prev.geminimaliseerdIds.includes(sleutel)) return prev;
      return {
        ...prev,
        geminimaliseerdIds: [...prev.geminimaliseerdIds, sleutel].slice(-12),
      };
    });
  },
  minimaliseerAlleZichtbare(): void {
    zet((prev) => {
      const alle = new Set(prev.geminimaliseerdIds);
      for (const gid of prev.openGroepVensterIds) alle.add(`groep:${gid}`);
      if (prev.bewerkerStaat.open) alle.add('bewerker');
      if (prev.antwoordGroepId) alle.add('antwoord');
      if (prev.snelleInstellingenOpen) alle.add('snelle-instellingen');
      if (alle.size === prev.geminimaliseerdIds.length) return prev;
      return { ...prev, geminimaliseerdIds: [...alle].slice(-12) };
    });
  },
  herstelVenster(sleutel: string): void {
    if (!sleutel) return;
    if (sleutel === 'bewerker') vensterBeheer.naarVoren(VENSTER_GROEP_BEWERKER_ID);
    else if (sleutel === 'antwoord') vensterBeheer.naarVoren(VENSTER_GROEP_ANTWOORD_ID);
    else if (sleutel === 'snelle-instellingen') vensterBeheer.naarVoren(VENSTER_SNELLE_INSTELLINGEN_ID);
    else if (sleutel.startsWith('groep:')) vensterBeheer.naarVoren(mailGroepVensterId(sleutel.slice(6)));
    else if (sleutel.startsWith('mini:')) vensterBeheer.naarVoren(mailMiniVensterId(sleutel.slice(5)));
    zetMetMobielFocus((prev) => ({
      ...prev,
      ...(sleutel.startsWith('groep:') ? { actieveBron: { soort: 'groep', groepId: sleutel.slice(6) } } : {}),
    }), sleutel);
  },
  sluitGeminimaliseerdVenster(sleutel: string): void {
    if (!sleutel) return;
    if (sleutel === 'bewerker') {
      this.sluitBewerker();
    } else if (sleutel === 'antwoord') {
      this.sluitAntwoord();
    } else if (sleutel === 'snelle-instellingen') {
      this.zetSnelleInstellingen(false);
    } else if (sleutel.startsWith('groep:')) {
      this.sluitGroepVenster(sleutel.slice(6));
    } else if (sleutel.startsWith('mini:')) {
      this.sluitMiniVenster(sleutel.slice(5));
    }
  },
  zetDokPositie(dokPositie: { left: number; top: number } | null): void {
    const huidig = huidigeStaat.dokPositie;
    if (huidig?.left === dokPositie?.left && huidig?.top === dokPositie?.top) return;
    zet({ dokPositie: dokPositie ? { left: Math.round(dokPositie.left), top: Math.round(dokPositie.top) } : null });
  },
  zetActieveGroepFilter(actieveGroepId: string): void {
    if (huidigeStaat.actieveGroepId === actieveGroepId) return;
    zet({ actieveGroepId });
  },
  zetActiefKanaalFilter(actiefKanaalFilter: string): void {
    if (huidigeStaat.actiefKanaalFilter === actiefKanaalFilter) return;
    zet({ actiefKanaalFilter });
  },
  bewaarBewerkerConcept(concept: MailGroepBewerkerConcept): void {
    if (!concept?.sleutel) return;
    const nu = Math.max(Date.now(), Number(concept.bijgewerktOp || 0));
    zet((prev) => {
      const nextMap = { ...prev.bewerkerConcepten, [concept.sleutel]: { ...concept, bijgewerktOp: nu, gewist: undefined } };
      return { ...prev, bewerkerConcepten: nextMap };
    });
  },
  wisBewerkerConcept(sleutel: string): void {
    if (!sleutel) return;
    const nu = Date.now();
    zet((prev) => {
      const bestaand = prev.bewerkerConcepten[sleutel];
      if (!bestaand || bestaand.gewist) return prev;
      return {
        ...prev,
        bewerkerConcepten: {
          ...prev.bewerkerConcepten,
          [sleutel]: {
            ...bestaand,
            bijgewerktOp: nu,
            naam: '',
            beschrijving: '',
            filterBoom: { soort: 'groep', operator: 'ALLE', kinderen: [] },
            uitgesloten: { afzenders: [], draden: [], berichten: [] },
            gewist: true,
          },
        },
      };
    });
  },
  bewaarAntwoordConcept(concept: MailGroepAntwoordConcept): void {
    if (!concept?.groepId) return;
    const nu = Math.max(Date.now(), Number(concept.bijgewerktOp || 0));
    zet((prev) => ({
      ...prev,
      antwoordConcepten: {
        ...prev.antwoordConcepten,
        [concept.groepId]: { ...concept, bijgewerktOp: nu, gewist: undefined },
      },
    }));
  },
  wisAntwoordConcept(groepId: string): void {
    if (!groepId) return;
    const nu = Date.now();
    zet((prev) => {
      const bestaand = prev.antwoordConcepten[groepId];
      if (!bestaand || bestaand.gewist) return prev;
      return {
        ...prev,
        antwoordConcepten: {
          ...prev.antwoordConcepten,
          [groepId]: {
            ...bestaand,
            bijgewerktOp: nu,
            onderwerp: '',
            tekst: '',
            uitgeslotenEmails: [],
            extraAdressenTekst: '',
            gewist: true,
          },
        },
      };
    });
  },
  registreerTouchDropHandlers(opties: {
    onDropOpGroep: (doelGroepId: string, payload: MailSleepPayload) => void;
    onDropNieuweGroep: (payload: MailSleepPayload) => void;
    onDropOpBericht?: (doelBerichtId: string, payload: MailSleepPayload) => void;
    onDropOpMap?: (mapSleutel: string, mapNaam: string, payload: MailSleepPayload) => void;
    onDropOpZonder?: (ouderGroepId: string, payload: MailSleepPayload) => void;
    onDropOpKanaal?: (kanaalSleutel: string, payload: MailSleepPayload) => void;
    onDropOpAntwoord?: (payload: MailSleepPayload) => void;
    onDropOpRijZone?: (doelBerichtId: string, zone: RijDropZone, payload: MailSleepPayload, doelGroepId?: string) => void;
    onDropOpInvoegSlot?: (slot: MailInvoegSlot, payload: MailSleepPayload) => void;
    onBoomHerorden?: (bronGroepId: string, ankerGroepId: string, zone: 'boven' | 'onder') => void;
  }): () => void {
    geregistreerdeTouchDropOpGroep = opties.onDropOpGroep;
    geregistreerdeTouchDropNieuweGroep = opties.onDropNieuweGroep;
    geregistreerdeTouchDropOpBericht = opties.onDropOpBericht || null;
    geregistreerdeTouchDropOpMap = opties.onDropOpMap || null;
    geregistreerdeTouchDropOpZonder = opties.onDropOpZonder || null;
    geregistreerdeTouchDropOpKanaal = opties.onDropOpKanaal || null;
    geregistreerdeTouchDropOpAntwoord = opties.onDropOpAntwoord || null;
    geregistreerdeTouchDropOpRijZone = opties.onDropOpRijZone || null;
    geregistreerdeTouchSlotDrop = opties.onDropOpInvoegSlot || null;
    geregistreerdeBoomHerorden = opties.onBoomHerorden || null;
    return () => {
      if (geregistreerdeTouchDropOpGroep === opties.onDropOpGroep) geregistreerdeTouchDropOpGroep = null;
      if (geregistreerdeTouchDropNieuweGroep === opties.onDropNieuweGroep) geregistreerdeTouchDropNieuweGroep = null;
      if (geregistreerdeTouchDropOpBericht === (opties.onDropOpBericht || null)) geregistreerdeTouchDropOpBericht = null;
      if (geregistreerdeTouchDropOpMap === (opties.onDropOpMap || null)) geregistreerdeTouchDropOpMap = null;
      if (geregistreerdeTouchDropOpZonder === (opties.onDropOpZonder || null)) geregistreerdeTouchDropOpZonder = null;
      if (geregistreerdeTouchDropOpKanaal === (opties.onDropOpKanaal || null)) geregistreerdeTouchDropOpKanaal = null;
      if (geregistreerdeTouchDropOpAntwoord === (opties.onDropOpAntwoord || null)) geregistreerdeTouchDropOpAntwoord = null;
      if (geregistreerdeTouchDropOpRijZone === (opties.onDropOpRijZone || null)) geregistreerdeTouchDropOpRijZone = null;
      if (geregistreerdeTouchSlotDrop === (opties.onDropOpInvoegSlot || null)) geregistreerdeTouchSlotDrop = null;
      if (geregistreerdeBoomHerorden === (opties.onBoomHerorden || null)) geregistreerdeBoomHerorden = null;
    };
  },
  voerBoomHerordenUit(bronGroepId: string, ankerGroepId: string, zone: 'boven' | 'onder'): void {
    stopHtml5AutoScroll();
    verbergInvoegLijn();
    if (!bronGroepId || !ankerGroepId || bronGroepId === ankerGroepId) return;
    if (geregistreerdeBoomHerorden) {
      geregistreerdeBoomHerorden(bronGroepId, ankerGroepId, zone);
    }
  },
  registreerSlotEnBoomHandlers(opties: {
    onDropOpInvoegSlot?: (slot: MailInvoegSlot, payload: MailSleepPayload) => void;
    onBoomHerorden?: (bronGroepId: string, ankerGroepId: string, zone: 'boven' | 'onder') => void;
  }): () => void {
    geregistreerdeTouchSlotDrop = opties.onDropOpInvoegSlot || null;
    geregistreerdeBoomHerorden = opties.onBoomHerorden || null;
    return () => {
      if (geregistreerdeTouchSlotDrop === (opties.onDropOpInvoegSlot || null)) geregistreerdeTouchSlotDrop = null;
      if (geregistreerdeBoomHerorden === (opties.onBoomHerorden || null)) geregistreerdeBoomHerorden = null;
    };
  },
  behandelDropOpZonder(ouderGroepId: string, payload: MailSleepPayload): void {
    if (!ouderGroepId || !payload) return;
    stopHtml5AutoScroll();
    verbergInvoegLijn();
    if (huidigeStaat.vastgehoudenSleep) zet({ vastgehoudenSleep: null }, false);
    if (geregistreerdeTouchDropOpZonder) {
      geregistreerdeTouchDropOpZonder(ouderGroepId, payload);
      return;
    }
    this.openDropKeuze(payload, { soort: 'zonder-subgroep', ouderGroepId });
  },
  behandelDropOpKanaal(kanaalSleutel: string, payload: MailSleepPayload): void {
    if (!kanaalSleutel || !payload) return;
    stopHtml5AutoScroll();
    verbergInvoegLijn();
    if (geregistreerdeTouchDropOpKanaal) {
      geregistreerdeTouchDropOpKanaal(kanaalSleutel, payload);
      return;
    }
    this.zetActiefKanaalFilter(kanaalSleutel);
  },
  behandelDropOpAntwoord(payload: MailSleepPayload): void {
    if (!payload) return;
    stopHtml5AutoScroll();
    verbergInvoegLijn();
    if (geregistreerdeTouchDropOpAntwoord) {
      geregistreerdeTouchDropOpAntwoord(payload);
      return;
    }
    if (payload.soort === 'hele-groep' && payload.bronGroepId) {
      this.voegGroepToeAanMandje(payload.bronGroepId);
      this.openAntwoord(payload.bronGroepId);
    } else if (payload.berichtIds.length) {
      this.voegBerichtenToeAanMandje(payload.berichtIds);
      if (payload.bronGroepId) this.openAntwoord(payload.bronGroepId);
    }
  },
  registreerOpstelDrop(fn: ((zone: MailOpstelDropZone, payload: MailSleepPayload) => void) | null): () => void {
    geregistreerdeOpstelDrop = fn;
    return () => {
      if (geregistreerdeOpstelDrop === fn) geregistreerdeOpstelDrop = null;
    };
  },
  behandelDropOpOpstel(zone: MailOpstelDropZone, payload: MailSleepPayload): void {
    if (!payload) return;
    stopHtml5AutoScroll();
    verbergInvoegLijn();
    if (huidigeStaat.vastgehoudenSleep) zet({ vastgehoudenSleep: null }, false);
    geregistreerdeOpstelDrop?.(zone, payload);
  },
  behandelDropOpRijZone(doelBerichtId: string, zone: RijDropZone, payload: MailSleepPayload, doelGroepId?: string): void {
    verbergInvoegLijn();
    stopHtml5AutoScroll();
    if (geregistreerdeTouchDropOpRijZone) {
      geregistreerdeTouchDropOpRijZone(doelBerichtId, zone, payload, doelGroepId);
      return;
    }
    this.openDropKeuze(payload, { soort: 'bericht', doelBerichtId, doelGroepId });
  },
  zetGroepenSorteerModus(groepenSorteerModus: MailGroepenSorteerModus): void {
    zet({ groepenSorteerModus });
  },
  wisselGroepIngeklapt(groepId: string): void {
    if (!groepId) return;
    zet((prev) => {
      const heeft = prev.ingeklapteGroepIds.includes(groepId);
      const next = heeft
        ? prev.ingeklapteGroepIds.filter((id) => id !== groepId)
        : [...prev.ingeklapteGroepIds, groepId].slice(-120);
      return { ...prev, ingeklapteGroepIds: next };
    });
  },
  zetGroepIngeklapt(groepId: string, dicht: boolean): void {
    if (!groepId) return;
    zet((prev) => {
      const heeft = prev.ingeklapteGroepIds.includes(groepId);
      if (dicht && heeft) return prev;
      if (!dicht && !heeft) return prev;
      return {
        ...prev,
        ingeklapteGroepIds: dicht
          ? [...prev.ingeklapteGroepIds, groepId].slice(-120)
          : prev.ingeklapteGroepIds.filter((id) => id !== groepId),
      };
    });
  },
  zetGroepenIngeklaptVeel(groepIds: readonly string[], dicht: boolean): void {
    if (!groepIds.length) return;
    zet((prev) => {
      const set = new Set(prev.ingeklapteGroepIds);
      for (const id of groepIds) {
        if (dicht) set.add(id);
        else set.delete(id);
      }
      return { ...prev, ingeklapteGroepIds: [...set].slice(-120) };
    });
  },
  wisselVensterIngeklapt(vensterSleutel: string): void {
    if (!vensterSleutel) return;
    zet((prev) => {
      const heeft = prev.ingeklapteVensterIds.includes(vensterSleutel);
      return {
        ...prev,
        ingeklapteVensterIds: heeft
          ? prev.ingeklapteVensterIds.filter((id) => id !== vensterSleutel)
          : [...prev.ingeklapteVensterIds, vensterSleutel].slice(-16),
      };
    });
  },
  zetVensterIngeklapt(vensterSleutel: string, ingeklapt: boolean): void {
    if (!vensterSleutel) return;
    const sleutel = vensterSleutel.startsWith(VENSTER_GROUP_PREFIX)
      ? `groep:${vensterSleutel.slice(VENSTER_GROUP_PREFIX.length)}`
      : vensterSleutel;
    zet((prev) => {
      const heeft = prev.ingeklapteVensterIds.includes(sleutel);
      if (heeft === ingeklapt) return prev;
      return {
        ...prev,
        ingeklapteVensterIds: ingeklapt
          ? [...prev.ingeklapteVensterIds, sleutel].slice(-16)
          : prev.ingeklapteVensterIds.filter((id) => id !== sleutel),
      };
    });
  },
  minimaliseerGroepVenster(groepId: string): void {
    if (!groepId) return;
    vensterBeheer.minimaliseer(mailGroepVensterId(groepId));
  },
  minimaliseerOfVouwVenster(sleutel: string, onMobielFallback?: () => void): void {
    if (!sleutel) return;
    if (isSmalMobielScherm()) {
      if (onMobielFallback) onMobielFallback();
      else this.minimaliseerVenster(sleutel);
      return;
    }
    this.wisselVensterIngeklapt(sleutel);
  },
  minimaliseerAlleOpenGroepVensters(): void {
    for (const gid of huidigeStaat.openGroepVensterIds) {
      vensterBeheer.minimaliseer(mailGroepVensterId(gid));
    }
    for (const mv of huidigeStaat.openMiniVensters) {
      vensterBeheer.minimaliseer(mailMiniVensterId(mv.vensterId));
    }
  },
  herstelOpenGroepVenstersUitDok(): void {
    const minSet = new Set(huidigeStaat.geminimaliseerdIds);
    for (const gid of huidigeStaat.openGroepVensterIds) {
      if (!minSet.has(`groep:${gid}`)) vensterBeheer.naarVoren(mailGroepVensterId(gid));
    }
    for (const mv of huidigeStaat.openMiniVensters) {
      if (!minSet.has(`mini:${mv.vensterId}`)) vensterBeheer.naarVoren(mailMiniVensterId(mv.vensterId));
    }
  },
  openBerichtMiniVenster(opts: {
    berichtId: string;
    titel: string;
    bronGroepId?: string;
    bronGroepNaam?: string;
    kleur?: string;
  }): void {
    if (!opts.berichtId) return;
    const vensterId = `msg-${opts.berichtId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const vid = mailMiniVensterId(vensterId);
    zorgVensterInitGeometrie(vid, {
      breedte: 460,
      hoogte: 470,
      voorkeurRechts: true,
    });
    vensterBeheer.naarVoren(vid);
    const entry: MailMiniLezerVenster = {
      vensterId,
      soort: 'bericht',
      titel: opts.titel || opts.berichtId,
      berichtIds: [opts.berichtId],
      focusBerichtId: opts.berichtId,
      bronGroepId: opts.bronGroepId,
      bronGroepNaam: opts.bronGroepNaam,
      kleur: opts.kleur,
    };
    zet((prev) => ({
      ...prev,
      openMiniVensters: [
        ...prev.openMiniVensters.filter((x) => x.vensterId !== vensterId),
        entry,
      ].slice(-6),
      ingeklapteVensterIds: prev.ingeklapteVensterIds.filter((x) => x !== `mini:${vensterId}`),
    }), false);
  },
  openClusterMiniVenster(opts: {
    sleutel: string;
    titel: string;
    berichtIds: readonly string[];
    bronGroepId?: string;
    bronGroepNaam?: string;
    kleur?: string;
  }): void {
    const ids = [...new Set(opts.berichtIds.filter(Boolean))];
    if (!ids.length) return;
    const vensterId = `cls-${opts.sleutel.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const vid = mailMiniVensterId(vensterId);
    zorgVensterInitGeometrie(vid, {
      breedte: 470,
      hoogte: 500,
      voorkeurRechts: true,
    });
    vensterBeheer.naarVoren(vid);
    const entry: MailMiniLezerVenster = {
      vensterId,
      soort: 'cluster',
      titel: opts.titel,
      berichtIds: ids,
      focusBerichtId: ids[0],
      bronGroepId: opts.bronGroepId,
      bronGroepNaam: opts.bronGroepNaam,
      kleur: opts.kleur,
    };
    zet((prev) => ({
      ...prev,
      openMiniVensters: [
        ...prev.openMiniVensters.filter((x) => x.vensterId !== vensterId),
        entry,
      ].slice(-6),
      ingeklapteVensterIds: prev.ingeklapteVensterIds.filter((x) => x !== `mini:${vensterId}`),
    }), false);
  },
  sluitMiniVenster(vensterId: string): void {
    zet((prev) => ({
      ...prev,
      openMiniVensters: prev.openMiniVensters.filter((x) => x.vensterId !== vensterId),
      geminimaliseerdIds: prev.geminimaliseerdIds.filter((x) => x !== `mini:${vensterId}`),
    }), false);
  },
  wisselMiniVensterBericht(
    vensterId: string,
    opts: { berichtId: string; titel: string },
  ): void {
    if (!vensterId || !opts.berichtId) return;
    zet((prev) => ({
      ...prev,
      openMiniVensters: prev.openMiniVensters.map((x) => {
        if (x.vensterId !== vensterId) return x;
        if (x.soort === 'bericht') {
          return {
            ...x,
            titel: opts.titel || opts.berichtId,
            berichtIds: [opts.berichtId],
            focusBerichtId: opts.berichtId,
          };
        }
        const ids = x.berichtIds.includes(opts.berichtId)
          ? x.berichtIds
          : [opts.berichtId, ...x.berichtIds];
        return {
          ...x,
          berichtIds: ids,
          focusBerichtId: opts.berichtId,
        };
      }),
    }), false);
  },
  registreerOpenGroepInLezer(fn: ((groepId: string, opties?: MailGroepInLezerOpties) => void) | null): () => void {
    geregistreerdeOpenGroepInLezer = fn;
    return () => {
      if (geregistreerdeOpenGroepInLezer === fn) geregistreerdeOpenGroepInLezer = null;
    };
  },
  openGroepInLezer(groepId: string, opties?: MailGroepInLezerOpties): void {
    if (!groepId) return;
    if (geregistreerdeOpenGroepInLezer) {
      geregistreerdeOpenGroepInLezer(groepId, opties);
      return;
    }
    this.openGroepVenster(groepId);
  },
  zetGroepenSectieOpen(groepenSectieOpen: boolean): void {
    if (huidigeStaat.groepenSectieOpen === groepenSectieOpen) return;
    zet({ groepenSectieOpen });
  },
  zetKanalenBalkOpen(kanalenBalkOpen: boolean): void {
    if (huidigeStaat.kanalenBalkOpen === kanalenBalkOpen) return;
    zet({ kanalenBalkOpen });
  },
  zetGroeperenInMappen(groeperenInMappen: boolean): void {
    if (huidigeStaat.groeperenInMappen === groeperenInMappen) return;
    zet({ groeperenInMappen });
  },
  voegVerzendAliasToe(alias: MailVerzendAlias): void {
    const email = String(alias?.email || '').trim().toLowerCase();
    const viaKanaalSleutel = String(alias?.viaKanaalSleutel || '').trim();
    if (!email.includes('@') || !viaKanaalSleutel) return;
    const id = String(alias?.id || '').trim() || `alias-${email.replace(/[^a-z0-9]/g, '-')}`;
    const schoon: MailVerzendAlias = {
      id,
      email,
      weergaveNaam: String(alias?.weergaveNaam || '').trim() || email,
      viaKanaalSleutel,
      ...(alias?.groepIds?.length
        ? { groepIds: [...new Set(alias.groepIds.map((g) => String(g || '').trim()).filter(Boolean))] }
        : {}),
    };
    zet((prev) => ({
      ...prev,
      verzendAliassen: [schoon, ...prev.verzendAliassen.filter((a) => a.id !== id && a.email !== email)].slice(0, 24),
    }));
  },
  verwijderVerzendAlias(aliasId: string): void {
    if (!aliasId) return;
    zet((prev) => {
      const next = prev.verzendAliassen.filter((a) => a.id !== aliasId);
      if (next.length === prev.verzendAliassen.length) return prev;
      return { ...prev, verzendAliassen: next };
    });
  },
  zetStandaardInkomendKanaal(kanaalSleutel: string): void {
    const schoon = String(kanaalSleutel || '').trim();
    bewaarStandaardInkomendKanaal(schoon);
    if (huidigeStaat.standaardInkomendKanaal === schoon) return;
    zet({ standaardInkomendKanaal: schoon }, false);
  },
  zetHubMeta(meta: { actieveTab: string; actiefEffectiefKanaal: string }): void {
    const cur = huidigeStaat.hubMeta;
    if (cur.actieveTab === meta.actieveTab && cur.actiefEffectiefKanaal === meta.actiefEffectiefKanaal) return;
    zet({ hubMeta: { actieveTab: meta.actieveTab, actiefEffectiefKanaal: meta.actiefEffectiefKanaal } }, false);
  },
  zetKanaalProfielen(
    items: ReadonlyArray<{ sleutel?: string; email?: string; naam?: string; foto?: string }>,
  ): void {
    const cur = huidigeStaat.kanaalProfielen;
    let gewijzigd = false;
    const volgende: Record<string, { naam?: string; foto?: string }> = { ...cur };
    const werkBij = (k: string, naam: string, foto: string) => {
      const prev = volgende[k];
      const nextNaam = naam || prev?.naam || '';
      const nextFoto = foto || prev?.foto || '';
      if (!nextNaam && !nextFoto) return;
      if (prev && (prev.naam || '') === nextNaam && (prev.foto || '') === nextFoto) return;
      volgende[k] = {
        ...(nextNaam ? { naam: nextNaam } : {}),
        ...(nextFoto ? { foto: nextFoto } : {}),
      };
      gewijzigd = true;
    };
    for (const item of items) {
      const sl = String(item.sleutel || '').trim();
      const em = String(item.email || '').trim().toLowerCase();
      const naam = String(item.naam || '').trim();
      const foto = String(item.foto || '').trim();
      if (!naam && !foto) continue;
      if (sl) werkBij(sl, naam, foto);
      if (em) werkBij(em, naam, foto);
    }
    if (!gewijzigd) return;
    zet({ kanaalProfielen: volgende }, false);
  },
  navigeerTab(tab: string): void {
    if (typeof window === 'undefined' || !tab) return;
    window.dispatchEvent(new CustomEvent(MAIL_NAVIGEER_TAB_EVENT, { detail: { tab } }));
  },
  kiesKanaalVanHub(kanaalSleutel: string): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent<MailKanaalHubActieDetail>(MAIL_KANAAL_ACTIE_EVENT, {
      detail: { soort: 'kies', kanaalSleutel },
    }));
  },
  herverbindKanaalVanHub(kanaal: MailKanaalPaspoort): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent<MailKanaalHubActieDetail>(MAIL_KANAAL_ACTIE_EVENT, {
      detail: { soort: 'herverbind', kanaal },
    }));
  },
  voegKanaalToeVanHub(aanbiederSoort: 'google' | 'microsoft' | 'imap'): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent<MailKanaalHubActieDetail>(MAIL_KANAAL_ACTIE_EVENT, {
      detail: { soort: 'toevoegen', aanbiederSoort },
    }));
  },
  verwijderKanaalVanHub(kanaal: MailKanaalPaspoort): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent<MailKanaalHubActieDetail>(MAIL_KANAAL_ACTIE_EVENT, {
      detail: { soort: 'verwijder', kanaal },
    }));
  },
  openTopKanalenHub(modus: 'kiezer' | 'kanalen' = 'kanalen'): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(MAIL_OPEN_TOP_KANALEN_HUB_EVENT, { detail: { modus } }));
  },
  registreerKleurGebruik(kleur: string): void {
    const hex = String(kleur || '').trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(hex)) return;
    zet((prev) => {
      const basis = prev.recenteKleuren.length
        ? prev.recenteKleuren
        : ['#2563eb', '#0d9488', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#475569'];
      const next = [hex, ...basis.filter((c) => c.toLowerCase() !== hex)].slice(0, 7);
      return { ...prev, recenteKleuren: next };
    });
  },
  registreerIcoonGebruik(icoon: string): void {
    const schoon = String(icoon || '').trim();
    if (!schoon) return;
    zet((prev) => {
      const recent = [schoon, ...prev.recenteIconen.filter((x) => x !== schoon)].slice(0, 24);
      const pop = { ...prev.populaireIconen, [schoon]: Math.min(99999, (prev.populaireIconen[schoon] || 0) + 1) };
      return { ...prev, recenteIconen: recent, populaireIconen: pop };
    });
  },
  voegEigenLogoToe(logo: MailGroepEigenLogo): void {
    if (!logo?.id || !logo?.dataUrl) return;
    zet((prev) => ({
      ...prev,
      eigenLogos: [logo, ...prev.eigenLogos.filter((l) => l.id !== logo.id)].slice(0, 24),
    }));
  },
  voegGroepToeAanMandje(groepId: string): void {
    if (!groepId) return;
    zet((prev) => {
      const cur = prev.antwoordMandje;
      if (cur.groepIds.includes(groepId)) return prev;
      return { ...prev, antwoordMandje: { ...cur, groepIds: [...cur.groepIds, groepId].slice(-40) } };
    });
  },
  wisselGroepInMandje(groepId: string): void {
    if (!groepId) return;
    zet((prev) => {
      const cur = prev.antwoordMandje;
      const groepIds = cur.groepIds.includes(groepId)
        ? cur.groepIds.filter((x) => x !== groepId)
        : [...cur.groepIds, groepId].slice(-40);
      return { ...prev, antwoordMandje: { ...cur, groepIds } };
    });
  },
  voegBerichtenToeAanMandje(berichtIds: readonly string[]): void {
    const schoon = berichtIds.map((x) => String(x || '').trim()).filter(Boolean);
    if (!schoon.length) return;
    zet((prev) => {
      const cur = prev.antwoordMandje;
      const next = [...new Set([...cur.berichtIds, ...schoon])].slice(-200);
      return { ...prev, antwoordMandje: { ...cur, berichtIds: next } };
    });
  },
  wisselBerichtenInMandje(berichtIds: readonly string[]): void {
    const schoon = [...new Set(berichtIds.map((x) => String(x || '').trim()).filter(Boolean))];
    if (!schoon.length) return;
    zet((prev) => {
      const cur = prev.antwoordMandje;
      const set = new Set(cur.berichtIds);
      const allesAanwezig = schoon.every((id) => set.has(id));
      const next = allesAanwezig
        ? cur.berichtIds.filter((id) => !schoon.includes(id))
        : [...new Set([...cur.berichtIds, ...schoon])].slice(-200);
      return { ...prev, antwoordMandje: { ...cur, berichtIds: next } };
    });
  },
  verwijderBerichtUitMandje(berichtId: string): void {
    zet((prev) => ({
      ...prev,
      antwoordMandje: {
        ...prev.antwoordMandje,
        berichtIds: prev.antwoordMandje.berichtIds.filter((x) => x !== berichtId),
      },
    }));
  },
  wisAntwoordMandje(): void {
    zet((prev) => {
      if (!prev.antwoordMandje.groepIds.length && !prev.antwoordMandje.berichtIds.length) return prev;
      return { ...prev, antwoordMandje: { groepIds: [], berichtIds: [] } };
    });
  },
  zetActiefMenu(actiefMenuId: string | null): void {
    if (huidigeStaat.actiefMenuId === actiefMenuId) return;
    zet({ actiefMenuId }, false);
  },
  openDropKeuze(payload: MailSleepPayload, doel: MailDropKeuzeDoel): void {
    if (!payload) return;
    if (!payload.berichtIds.length && !payload.afzenders?.length && !payload.onderwerpenPatronen?.length && payload.soort !== 'hele-groep') {
      return;
    }
    if (doel.soort === 'groep' && payload.soort === 'hele-groep' && payload.bronGroepId === doel.doelGroepId) return;
    if (doel.soort === 'bericht' && payload.soort === 'berichten' && payload.berichtIds.length === 1 && payload.berichtIds[0] === doel.doelBerichtId) {
      return;
    }
    stopHtml5AutoScroll();
    zet({ actieveSleep: null, vastgehoudenSleep: null, dropKeuze: { payload, doel } }, false);
  },
  sluitDropKeuze(): void {
    if (!huidigeStaat.dropKeuze) return;
    zet({ dropKeuze: null }, false);
  },
  behandelDropOpMap(mapSleutel: string, mapNaam: string, payload: MailSleepPayload): void {
    if (!mapSleutel || !payload) return;
    stopHtml5AutoScroll();
    if (huidigeStaat.vastgehoudenSleep) zet({ vastgehoudenSleep: null }, false);
    if (geregistreerdeTouchDropOpMap) {
      geregistreerdeTouchDropOpMap(mapSleutel, mapNaam, payload);
      return;
    }
    if (mapSleutel.startsWith('label:')) {
      this.openDropKeuze(payload, { soort: 'map', mapSleutel, mapNaam });
    }
  },
  zetVastgehoudenSleep(vastgehoudenSleep: MailVastgehoudenSleep | null): void {
    stopHtml5AutoScroll();
    zet({ actieveSleep: null, vastgehoudenSleep }, false);
  },
  wisVastgehoudenSleep(): void {
    if (!huidigeStaat.vastgehoudenSleep) return;
    zet({ vastgehoudenSleep: null }, false);
  },
  plaatsVastgehoudenOpDoel(doel: MailDropKeuzeDoel): void {
    const vh = huidigeStaat.vastgehoudenSleep;
    if (!vh) return;
    if (doel.soort === 'groep' && vh.soort === 'hele-groep' && vh.bronGroepId === doel.doelGroepId) return;
    if (doel.soort === 'bericht' && vh.soort === 'berichten' && vh.berichtIds.length === 1 && vh.berichtIds[0] === doel.doelBerichtId) {
      return;
    }
    zet({ vastgehoudenSleep: null }, false);
    if (doel.soort === 'nieuwe-groep') {
      if (geregistreerdeTouchDropNieuweGroep) geregistreerdeTouchDropNieuweGroep(vh);
      else this.openDropKeuze(vh, doel);
      return;
    }
    if (doel.soort === 'map') {
      this.behandelDropOpMap(doel.mapSleutel, doel.mapNaam, vh);
      return;
    }
    if (doel.soort === 'groep') {
      if (geregistreerdeTouchDropOpGroep) geregistreerdeTouchDropOpGroep(doel.doelGroepId, vh);
      else this.openDropKeuze(vh, doel);
      return;
    }
    if (doel.soort === 'zonder-subgroep') {
      this.behandelDropOpZonder(doel.ouderGroepId, vh);
      return;
    }
    if (geregistreerdeTouchDropOpBericht) geregistreerdeTouchDropOpBericht(doel.doelBerichtId, vh);
    else this.openDropKeuze(vh, doel);
  },
  hydrateerVanServer(serverStaatRaw: unknown): void {
    if (!serverStaatRaw || typeof serverStaatRaw !== 'object') return;
    const genorm = normaliseerWerkruimteServerStaat(serverStaatRaw);
    pasServerStaatToe(genorm, false);
  },
  async haalVanServer(): Promise<void> {
    if (!serverSyncMagFn() || typeof window === 'undefined') return;
    const nu = Date.now();
    if (nu - laatsteServerLadenOp < 4000) return;
    laatsteServerLadenOp = nu;
    try {
      const resp = await api.post('/api/owner/mail/groepen/werkruimte-staat/laden', {
        ...mailGroepVerzoekContext(),
      });
      const d = (resp.data || {}) as { ok?: boolean; staat?: unknown };
      if (d.ok && d.staat) {
        this.hydrateerVanServer(d.staat);
      }
    } catch {
      // stil negeren bij tijdelijk netwerkverlies
    }
  },
  koppelServerSync(opties: { magSync: () => boolean }): () => void {
    serverSyncMagFn = opties.magSync;
    if (typeof window === 'undefined') return () => undefined;
    const opFocus = () => {
      if (serverSyncMagFn()) void this.haalVanServer();
    };
    const opVis = () => {
      if (!serverSyncMagFn()) return;
      if (document.visibilityState === 'hidden') {
        if (syncTimer !== null) {
          window.clearTimeout(syncTimer);
          syncTimer = null;
          void stuurNaarServerNu();
        }
      } else if (document.visibilityState === 'visible') {
        void this.haalVanServer();
      }
    };
    window.addEventListener('focus', opFocus);
    document.addEventListener('visibilitychange', opVis);
    return () => {
      window.removeEventListener('focus', opFocus);
      document.removeEventListener('visibilitychange', opVis);
      serverSyncMagFn = () => false;
    };
  },
  zetSleepModus(sleepModus: MailSleepModus): void {
    zet({ sleepModus });
  },
  zetActieveSleep(actieveSleep: MailSleepPayload | null, bronEl?: Element | null): void {
    if (actieveSleep) startHtml5AutoScroll(bronEl);
    else {
      stopHtml5AutoScroll();
      verbergInvoegLijn();
    }
    zet({ actieveSleep }, false);
  },
  zetKlembord(klembord: MailGroepKlembord | null): void {
    zet({ klembord }, false);
  },
  zetActieveBron(actieveBron: MailActieveSelectieBron): void {
    zet({ actieveBron }, false);
  },
  bewerkGroepenOptimistisch(groepen: MailGroepOverzichtRij[]): void {
    zet((prev) => {
      if (!prev.overzichtSnapshot) return prev;
      return {
        ...prev,
        overzichtSnapshot: {
          ...prev.overzichtSnapshot,
          groepen,
        },
      };
    }, false);
  },
  markeerBerichtenGelezenLokaal(berichtIds: readonly string[]): void {
    const idSet = new Set(berichtIds.map((x) => String(x || '').trim()).filter(Boolean));
    if (!idSet.size) return;
    zet((prev) => {
      const snap = prev.overzichtSnapshot;
      if (!snap) return prev;
      const patchBericht = <T extends { id: string; ongelezen?: boolean; labelIds?: readonly string[] }>(b: T): T => {
        if (!idSet.has(b.id)) return b;
        const wasUnread = Boolean(b.ongelezen) || (b.labelIds || []).includes('UNREAD');
        if (!wasUnread) return b;
        return {
          ...b,
          ongelezen: false,
          labelIds: (b.labelIds || []).filter((l) => l !== 'UNREAD'),
        };
      };
      let gewijzigd = false;
      const bronBerichten = snap.bronBerichten.map((b) => {
        const nb = patchBericht(b);
        if (nb !== b) gewijzigd = true;
        return nb;
      });
      const clientBerichten = snap.clientBerichten.map((b) => {
        const nb = patchBericht(b);
        if (nb !== b) gewijzigd = true;
        return nb;
      });
      const eenheden = snap.eenheden.map((u) => {
        if (u.soort !== 'bericht') return u;
        const nb = patchBericht(u.bericht);
        if (nb === u.bericht) return u;
        gewijzigd = true;
        return { ...u, bericht: nb };
      });
      if (!gewijzigd) return prev;
      const nextSnapBasis: MailOverzichtSnapshot = {
        ...snap,
        bronBerichten,
        clientBerichten,
        eenheden,
      };
      const alleNa = verzamelClientPlusIndexBerichten(nextSnapBasis);
      const berichtMap = new Map(alleNa.map((b) => [b.id, b]));
      const lid = berekenGroepLidmaatschap(alleNa, snap.groepen);
      const groepen = snap.groepen.map((g) => {
        const ids = lid.perGroep.get(g.id) || [];
        let unread = 0;
        for (const id of ids) {
          const m = berichtMap.get(id);
          if (m && (m.ongelezen || (m.labelIds || []).includes('UNREAD'))) unread += 1;
        }
        return g.ongelezenAantal === unread ? g : { ...g, ongelezenAantal: unread };
      });
      return {
        ...prev,
        overzichtSnapshot: {
          ...nextSnapBasis,
          groepen,
        },
      };
    }, false);
  },
  zetOverzichtSnapshot(overzichtSnapshot: MailOverzichtSnapshot | null): void {
    const op = leesPersistStaat();
    zet((prev) => {
      let bewerkerStaat = prev.bewerkerStaat;
      if (bewerkerStaat.open && !bewerkerStaat.groep && op.bewerkerGroepId && overzichtSnapshot) {
        const match = overzichtSnapshot.groepen.find((g) => g.id === op.bewerkerGroepId) || null;
        if (match) bewerkerStaat = { ...bewerkerStaat, groep: match };
      }
      return {
        ...prev,
        bewerkerStaat,
        overzichtSnapshot,
      };
    }, false);
  },
  vraagHerlaad(): void {
    zet((prev) => ({ ...prev, herlaadTeller: prev.herlaadTeller + 1 }), false);
  },
};

export function useMailGroepenWerkruimte(): MailGroepenWerkruimteStaat {
  return useSyncExternalStore(
    mailGroepenWerkruimteBeheer.abonneer,
    mailGroepenWerkruimteBeheer.momentopname,
    mailGroepenWerkruimteBeheer.momentopname,
  );
}

export const MAIL_SLEEP_MIME = 'application/x-mr-mail-sleep';
const SLEEP_MIME = MAIL_SLEEP_MIME;

export function zetMailSleepGegevens(
  dataTransfer: DataTransfer | null | undefined,
  payload: MailSleepPayload,
  bronEl?: Element | null,
): void {
  const actieveBronEl = bronEl || (typeof document !== 'undefined' ? document.activeElement : null);
  mailGroepenWerkruimteBeheer.zetActieveSleep(payload, actieveBronEl);
  if (!dataTransfer) return;
  try {
    dataTransfer.effectAllowed = 'copyMove';
    const raw = JSON.stringify(payload);
    dataTransfer.setData(SLEEP_MIME, raw);
    dataTransfer.setData('text/plain', payload.berichtIds.join(','));
  } catch {
    // negeer browserbeperking
  }
}

export function leesMailSleepGegevens(
  dataTransfer: DataTransfer | null | undefined,
): MailSleepPayload | null {
  try {
    const raw = dataTransfer?.getData(SLEEP_MIME);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MailSleepPayload>;
      if (
        parsed &&
        (parsed.soort === 'berichten' || parsed.soort === 'hele-groep') &&
        Array.isArray(parsed.berichtIds) &&
        parsed.berichtIds.length
      ) {
        return {
          soort: parsed.soort,
          berichtIds: parsed.berichtIds.map(String).filter(Boolean),
          onderwerpen: Array.isArray(parsed.onderwerpen) ? parsed.onderwerpen.map(String) : [],
          ...(parsed.berichtenMeta && typeof parsed.berichtenMeta === 'object' ? { berichtenMeta: parsed.berichtenMeta } : {}),
          ...(Array.isArray(parsed.afzenders) ? { afzenders: parsed.afzenders.map(String).filter(Boolean) } : {}),
          ...(Array.isArray(parsed.onderwerpenPatronen) ? { onderwerpenPatronen: parsed.onderwerpenPatronen.map(String).filter(Boolean) } : {}),
          bronGroepId: String(parsed.bronGroepId || ''),
          bronGroepNaam: parsed.bronGroepNaam ? String(parsed.bronGroepNaam) : undefined,
        };
      }
    }
  } catch {
    // val terug op geheugenstaat
  }
  return mailGroepenWerkruimteBeheer.momentopname().actieveSleep;
}

export function verzamelClientPlusIndexBerichten(
  snapshot: MailOverzichtSnapshot | null,
): MailOndubbeldBericht[] {
  if (!snapshot) return [];
  const perId = new Map<string, MailOndubbeldBericht>();
  for (const b of snapshot.bronBerichten) perId.set(b.id, b);
  for (const b of snapshot.clientBerichten) {
    const bestaand = perId.get(b.id);
    if (!bestaand) {
      perId.set(b.id, {
        ...b,
        ontvangenOpKanalen: [
          {
            kanaalSleutel: b.accountSleutel,
            accountId: b.accountSleutel,
            berichtId: b.id,
            email: b.accountAdres,
            merk: b.merk,
            aanbieder: b.aanbieder,
            status: b.kanaalStatus,
          },
        ],
        dubbelAantal: 1,
      });
    } else {
      perId.set(b.id, {
        ...bestaand,
        ...(b.ongelezen !== undefined ? { ongelezen: b.ongelezen } : {}),
        ...(b.ster !== undefined ? { ster: b.ster } : {}),
        ...(b.labelIds !== undefined ? { labelIds: b.labelIds } : {}),
      });
    }
  }
  return [...perId.values()];
}

export function maakGroepSnapshot(g: MailGroepOverzichtRij): MailGroepOngedaanGroepSnapshot {
  return {
    id: g.id,
    naam: g.naam,
    kleur: g.kleur || '#2563eb',
    icoon: g.icoon || '',
    beschrijving: g.beschrijving || '',
    volgorde: g.volgorde ?? 0,
    ouderGroepId: g.ouderGroepId || null,
    actief: g.actief !== false,
    standaardAntwoordModus: g.standaardAntwoordModus || 'verborgen_bcc',
    standaardKanaalSleutel: g.standaardKanaalSleutel || '',
    filter: JSON.parse(JSON.stringify(g.filter)) as MailGroepFilterKnoop,
    uitgesloten: JSON.parse(JSON.stringify(g.uitgesloten)) as MailGroepUitsluitingen,
  };
}

export async function herstelGroepSnapshotViaApi(item: MailGroepOngedaanItem): Promise<void> {
  for (const verwijderId of item.verwijderGroepIds || []) {
    if (!verwijderId) continue;
    await api.post('/api/owner/mail/groepen/verwijderen', {
      ...mailGroepVerzoekContext(),
      id: verwijderId,
    });
  }
  for (const g of item.herstelGroepen) {
    await api.post('/api/owner/mail/groepen/opslaan', {
      ...mailGroepVerzoekContext(),
      ...g,
    });
  }
  mailGroepenWerkruimteBeheer.vraagHerlaad();
}

export function berichtenInGroepNu(
  groepId: string,
  groepen: readonly MailGroepOverzichtRij[],
  berichten: readonly MailOndubbeldBericht[],
): MailOndubbeldBericht[] {
  const lid = berekenGroepLidmaatschap(berichten, groepen);
  const ids = new Set(lid.perGroep.get(groepId) || []);
  return berichten
    .filter((b) => ids.has(b.id))
    .sort((a, b) => Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0));
}

export function verzamelScrollVoorouders(startEl: Element | null): HTMLElement[] {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !startEl) return [];
  const gevonden: HTMLElement[] = [];
  let cur: HTMLElement | null = startEl instanceof HTMLElement ? startEl : startEl.parentElement;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const cs = window.getComputedStyle(cur);
    const oy = cs.overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && cur.scrollHeight > cur.clientHeight + 2) {
      gevonden.push(cur);
    }
    cur = cur.parentElement;
  }
  return gevonden;
}

export function voerSleepAutoScrollUit(
  clientX: number,
  clientY: number,
  bronScrollers?: readonly HTMLElement[],
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  let bewogen = false;
  let vertBewogen = false;
  const stapels = typeof document.elementsFromPoint === 'function'
    ? document.elementsFromPoint(clientX, clientY)
    : (() => {
        const een = document.elementFromPoint(clientX, clientY);
        return een ? [een] : [];
      })();
  const bronSet = new Set<HTMLElement>();
  const kandidaten: HTMLElement[] = [];
  const gezien = new Set<HTMLElement>();
  if (bronScrollers) {
    for (const bs of bronScrollers) {
      if (bs instanceof HTMLElement && bs.isConnected && !gezien.has(bs)) {
        gezien.add(bs);
        bronSet.add(bs);
        kandidaten.push(bs);
      }
    }
  }
  for (const rawEl of stapels) {
    if (!(rawEl instanceof HTMLElement)) continue;
    if (rawEl.closest('[data-mail-touch-ghost], [data-mail-sleep-dock]')) continue;
    let el: HTMLElement | null = rawEl;
    while (el && el !== document.body && el !== document.documentElement) {
      if (!gezien.has(el)) {
        gezien.add(el);
        kandidaten.push(el);
      }
      el = el.parentElement;
    }
  }

  for (const el of kandidaten) {
    const cs = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const isBron = bronSet.has(el);
    if (
      !vertBewogen
      && (cs.overflowY === 'auto' || cs.overflowY === 'scroll' || cs.overflowY === 'overlay')
      && el.scrollHeight > el.clientHeight + 2
      && rect.height > 40
    ) {
      const zoneY = Math.min(96, Math.max(48, Math.round(rect.height * 0.26)));
      if (clientY <= rect.top + zoneY && (isBron || clientY >= rect.top - 48) && el.scrollTop > 0) {
        const afstand = Math.max(0, clientY - rect.top);
        const r = Math.max(0, 1 - afstand / zoneY);
        el.scrollTop = Math.max(0, el.scrollTop - Math.ceil(4 + r * r * 22));
        bewogen = true;
        vertBewogen = true;
      } else if (
        clientY >= rect.bottom - zoneY
        && (isBron || clientY <= rect.bottom + 48)
        && el.scrollTop < el.scrollHeight - el.clientHeight - 1
      ) {
        const afstand = Math.max(0, rect.bottom - clientY);
        const r = Math.max(0, 1 - afstand / zoneY);
        el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + Math.ceil(4 + r * r * 22));
        bewogen = true;
        vertBewogen = true;
      }
    }
    if (
      (cs.overflowX === 'auto' || cs.overflowX === 'scroll')
      && el.scrollWidth > el.clientWidth + 2
      && rect.width > 60
    ) {
      const zoneX = Math.min(56, Math.max(28, Math.round(rect.width * 0.2)));
      if (clientX >= rect.left && clientX <= rect.left + zoneX && el.scrollLeft > 0) {
        const r = Math.max(0, 1 - (clientX - rect.left) / zoneX);
        el.scrollLeft = Math.max(0, el.scrollLeft - Math.ceil(3 + r * r * 14));
        bewogen = true;
      } else if (clientX <= rect.right && clientX >= rect.right - zoneX && el.scrollLeft < el.scrollWidth - el.clientWidth - 1) {
        const r = Math.max(0, 1 - (rect.right - clientX) / zoneX);
        el.scrollLeft = Math.min(el.scrollWidth - el.clientWidth, el.scrollLeft + Math.ceil(3 + r * r * 14));
        bewogen = true;
      }
    }
  }

  if (!vertBewogen) {
    const scroller = (document.scrollingElement || document.documentElement) as HTMLElement;
    const topZone = Math.min(126, Math.max(72, Math.round(window.innerHeight * 0.17)));
    const botZone = Math.min(108, Math.max(64, Math.round(window.innerHeight * 0.15)));
    if (clientY <= topZone && scroller.scrollTop > 0) {
      const r = Math.max(0, 1 - Math.max(0, clientY) / topZone);
      window.scrollBy(0, -Math.ceil(5 + r * r * 22));
      bewogen = true;
    } else if (clientY >= window.innerHeight - botZone && scroller.scrollTop + window.innerHeight < scroller.scrollHeight - 1) {
      const r = Math.max(0, 1 - Math.max(0, window.innerHeight - clientY) / botZone);
      window.scrollBy(0, Math.ceil(5 + r * r * 22));
      bewogen = true;
    }
  }

  return bewogen;
}

function leesDoelBeschrijving(doel: HTMLElement | null): { tekst: string; klaar: boolean } {
  if (!doel) {
    return { tekst: '↕ Тягніть до цілі або відпустіть — лист утримається зверху', klaar: false };
  }
  const ontvRol = doel.getAttribute('data-ontvanger-drop-rol');
  if (ontvRol === 'to' || ontvRol === 'cc' || ontvRol === 'bcc') {
    const rolNaam = ontvRol === 'cc' ? 'Копія' : ontvRol === 'bcc' ? 'Прихована' : 'Кому';
    return { tekst: `➕ Додати отримувачів у «${rolNaam}» — відпустіть`, klaar: true };
  }
  const opstelZone = doel.getAttribute('data-mail-drop-opstel');
  if (opstelZone === 'aan') {
    return { tekst: '🎯 Додати отримувачів / групу в «Кому» — відпустіть', klaar: true };
  }
  if (opstelZone === 'onderwerp') {
    return { tekst: '🎯 Підставити тему або обрати із теми групи — відпустіть', klaar: true };
  }
  if (opstelZone === 'inhoud') {
    return { tekst: '🎯 Вставити огляд/список листів у текст — відпустіть', klaar: true };
  }
  if (opstelZone === 'bijlagen') {
    return { tekst: '🎯 Додати файли, .eml або звіт у вкладення — відпустіть', klaar: true };
  }
  const zId = doel.getAttribute('data-mail-drop-zonder-subgroep') || '';
  if (zId) {
    return { tekst: '🎯 В «Інші листи без підгрупи» — відпустіть', klaar: true };
  }
  const kId = doel.getAttribute('data-mail-drop-kanaal') || '';
  if (kId) {
    return { tekst: `🎯 Канал: ${kId.slice(0, 32)} — відпустіть`, klaar: true };
  }
  if (doel.hasAttribute('data-mail-drop-antwoord')) {
    return { tekst: '🎯 Додати до відповіді — відпустіть', klaar: true };
  }
  const bId = doel.getAttribute('data-mail-drop-bericht') || '';
  if (bId) {
    const ruw = doel.getAttribute('data-mail-drop-onderwerp')
      || doel.querySelector('strong, .mail-minimum-subject')?.textContent
      || bId;
    const kort = ruw.trim().slice(0, 48);
    return { tekst: `🎯 На лист: «${kort}» — відпустіть для вибору`, klaar: true };
  }
  const mapSleutel = doel.getAttribute('data-mail-drop-map') || '';
  if (mapSleutel) {
    const naam = (doel.getAttribute('data-mail-drop-map-naam') || doel.textContent || mapSleutel).trim().slice(0, 36);
    return { tekst: `🎯 У теку: «${naam}» — відпустіть`, klaar: true };
  }
  if (doel.hasAttribute('data-mail-drop-nieuwe-groep')) {
    return { tekst: '🎯 + Створити нову групу — відпустіть', klaar: true };
  }
  const gId = doel.getAttribute('data-mail-drop-groep') || '';
  if (gId) {
    const naam = (
      doel.getAttribute('data-mail-drop-groep-naam')
      || doel.querySelector('.mail-groep-naam, .mail-compact-groep-naam, .mzv2-item-tekst strong, .venster-titel')?.textContent
      || doel.textContent
      || gId
    ).trim().slice(0, 40);
    return { tekst: `🎯 У групу: «${naam}» — відпустіть`, klaar: true };
  }
  return { tekst: '↕ Тягніть до цілі або відпустіть — лист утримається зверху', klaar: false };
}

function plaatsSpookKaart(spookEl: HTMLElement, clientX: number, clientY: number): void {
  const vw = window.innerWidth || 390;
  const vh = window.innerHeight || 844;
  const rect = spookEl.getBoundingClientRect();
  const cardW = rect.width || Math.min(280, Math.round(vw * 0.78));
  const cardH = rect.height || 58;
  const bovenY = Math.round(clientY - cardH - 30);
  const top = bovenY >= 10
    ? bovenY
    : Math.min(Math.max(10, vh - cardH - 10), Math.max(10, Math.round(clientY + 32)));
  const left = Math.min(Math.max(10, vw - cardW - 10), Math.max(10, Math.round(clientX - cardW / 2)));
  spookEl.style.left = `${left}px`;
  spookEl.style.top = `${top}px`;
}

export function startAanraakGroepSleep(
  event: ReactPointerEvent<HTMLElement>,
  opties: {
    payload: () => MailSleepPayload | null;
    label: string;
    startDirect?: boolean;
    onDropOpGroep?: (doelGroepId: string, payload: MailSleepPayload) => void;
    onDropNieuweGroep?: (payload: MailSleepPayload) => void;
    onDropOpBericht?: (doelBerichtId: string, payload: MailSleepPayload) => void;
    onEinde?: () => void;
  },
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;

  const payload = opties.payload();
  if (!payload || (!payload.berichtIds.length && !payload.afzenders?.length && !payload.onderwerpenPatronen?.length)) {
    return;
  }

  const startEl = event.currentTarget as HTMLElement;
  const bronRijEl = startEl.closest('.google-mail-row, .mail-werk-venster-rij, .mail-groep-vastgezet-rij, .mail-compact-groep-rij-wrap, .mail-groep-rij-houder, .mzv2-groep-rij') as HTMLElement | null;
  const bronScrollers = verzamelScrollVoorouders(startEl);

  const startX = event.clientX;
  const startY = event.clientY;
  let laatsteX = startX;
  let laatsteY = startY;
  const pointerId = event.pointerId;
  let actief = false;
  let geannuleerd = false;
  let rafId: number | null = null;
  let spookEl: HTMLDivElement | null = null;
  let doelLabelEl: HTMLDivElement | null = null;
  let laatsteDoelEl: HTMLElement | null = null;

  let laatsteSlot: MailInvoegSlot | null = null;

  const ruimDoelOp = () => {
    if (laatsteDoelEl) {
      laatsteDoelEl.classList.remove('is-sleep-doel');
      laatsteDoelEl = null;
    }
  };

  const vindDropDoel = (x: number, y: number): HTMLElement | null => {
    const slot = vindInvoegSlotOpPunt(x, y, {
      payloadSoort: payload.soort,
      bronGroepId: payload.bronGroepId,
      enkelBerichtId: payload.soort === 'berichten' && payload.berichtIds.length === 1 ? payload.berichtIds[0] : undefined,
    });
    return slot?.soort === 'doel-element' ? slot.el : null;
  };

  const werkDoelBij = (x: number, y: number) => {
    const slot = vindInvoegSlotOpPunt(x, y, {
      payloadSoort: payload.soort,
      bronGroepId: payload.bronGroepId,
      enkelBerichtId: payload.soort === 'berichten' && payload.berichtIds.length === 1 ? payload.berichtIds[0] : undefined,
    });
    if (slot && (slot.soort === 'tussen-berichten' || slot.soort === 'tussen-subgroepen' || slot.soort === 'tussen-boom-groepen')) {
      laatsteSlot = slot;
      ruimDoelOp();
      const lbl = slot.soort === 'tussen-berichten'
        ? `↕ Вставити у «${slot.doelGroepNaam}» тут`
        : slot.soort === 'tussen-subgroepen'
          ? `↳ Вставити підгрупу в «${slot.ouderGroepNaam}» тут`
          : `↕ Вставити ${slot.zone === 'boven' ? 'перед' : 'після'} «${slot.ankerGroepNaam}»`;
      toonInvoegLijn(slot.lineLeft, slot.lineWidth, slot.lineTop, lbl);
      if (doelLabelEl) {
        doelLabelEl.textContent = lbl;
        doelLabelEl.style.background = 'color-mix(in srgb, var(--mq-accent, #2563eb) 22%, var(--mq-oppervlak-2, #f1f5f9))';
        doelLabelEl.style.color = 'var(--mq-accent, #2563eb)';
      }
      return;
    }
    laatsteSlot = null;
    verbergInvoegLijn();
    const doel = slot?.soort === 'doel-element' ? slot.el : null;
    if (doel !== laatsteDoelEl) {
      ruimDoelOp();
      if (doel) {
        doel.classList.add('is-sleep-doel');
        laatsteDoelEl = doel;
      }
    }
    if (doelLabelEl) {
      const info = leesDoelBeschrijving(doel);
      doelLabelEl.textContent = info.tekst;
      doelLabelEl.style.background = info.klaar
        ? 'color-mix(in srgb, var(--mq-accent, #2563eb) 22%, var(--mq-oppervlak-2, #f1f5f9))'
        : 'var(--mq-oppervlak-2, rgba(148,163,184,.16))';
      doelLabelEl.style.color = info.klaar
        ? 'var(--mq-accent, #2563eb)'
        : 'var(--mq-gedempt, #475569)';
    }
  };

  const bouwSpookKaart = (cx: number, cy: number) => {
    actief = true;
    mailGroepenWerkruimteBeheer.zetActieveSleep(payload, startEl);
    if (bronRijEl) bronRijEl.classList.add('is-sleep-bron');

    spookEl = document.createElement('div');
    spookEl.setAttribute('data-mail-touch-ghost', '1');
    Object.assign(spookEl.style, {
      position: 'fixed',
      left: '10px',
      top: '10px',
      zIndex: '210000',
      pointerEvents: 'none',
      display: 'grid',
      gap: '4px',
      padding: '8px 11px',
      borderRadius: '14px',
      border: '1.5px solid var(--mq-accent, #2563eb)',
      background: 'var(--mq-popover-glas, var(--mq-oppervlak, #ffffff))',
      color: 'var(--mq-tekst, #0f172a)',
      boxShadow: '0 16px 38px rgba(0, 0, 0, 0.34)',
      maxWidth: 'min(290px, 78vw)',
      backdropFilter: 'blur(16px)',
    });

    const rij1 = document.createElement('div');
    rij1.setAttribute('data-ghost-bron', '1');
    Object.assign(rij1.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      minWidth: '0',
    });
    const badge = document.createElement('span');
    badge.textContent = payload.soort === 'hele-groep'
      ? `✋ Група (${payload.berichtIds.length})`
      : payload.berichtIds.length > 1
        ? `✋ ${payload.berichtIds.length} листів`
        : '✋ Переносимо';
    Object.assign(badge.style, {
      flex: '0 0 auto',
      padding: '2px 7px',
      borderRadius: '999px',
      background: 'var(--mq-accent, #2563eb)',
      color: 'var(--mq-accent-op, #fff)',
      fontSize: '10.5px',
      fontWeight: '700',
      whiteSpace: 'nowrap',
    });
    const tekst = document.createElement('strong');
    tekst.textContent = opties.label;
    Object.assign(tekst.style, {
      flex: '1 1 auto',
      minWidth: '0',
      fontSize: '12.5px',
      fontWeight: '660',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    });
    rij1.append(badge, tekst);

    doelLabelEl = document.createElement('div');
    doelLabelEl.setAttribute('data-ghost-doel', '1');
    doelLabelEl.textContent = '↕ Тягніть до цілі або відпустіть — лист утримається зверху';
    Object.assign(doelLabelEl.style, {
      padding: '3px 7px',
      borderRadius: '8px',
      fontSize: '11px',
      fontWeight: '620',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    });

    spookEl.append(rij1, doelLabelEl);
    document.body.appendChild(spookEl);
    werkDoelBij(cx, cy);
    plaatsSpookKaart(spookEl, cx, cy);
    rafId = window.requestAnimationFrame(autoScrollStap);
  };

  const autoScrollStap = () => {
    if (!actief) {
      rafId = null;
      return;
    }
    if (voerSleepAutoScrollUit(laatsteX, laatsteY, bronScrollers)) {
      werkDoelBij(laatsteX, laatsteY);
    }
    rafId = window.requestAnimationFrame(autoScrollStap);
  };

  const opBeweeg = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    laatsteX = ev.clientX;
    laatsteY = ev.clientY;
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!actief) {
      if (Math.hypot(dx, dy) < 8) return;
      bouwSpookKaart(ev.clientX, ev.clientY);
    }
    if (ev.cancelable) ev.preventDefault();
    werkDoelBij(ev.clientX, ev.clientY);
    if (spookEl) plaatsSpookKaart(spookEl, ev.clientX, ev.clientY);
  };

  const opToetsAnnuleer = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      geannuleerd = true;
      stopAlles();
    }
  };

  const stopAlles = () => {
    window.removeEventListener('pointermove', opBeweeg, true);
    window.removeEventListener('pointerup', opEinde, true);
    window.removeEventListener('pointercancel', opAnnuleer, true);
    window.removeEventListener('keydown', opToetsAnnuleer, true);
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    verbergInvoegLijn();
    ruimDoelOp();
    if (bronRijEl) bronRijEl.classList.remove('is-sleep-bron');
    if (spookEl) {
      spookEl.remove();
      spookEl = null;
      doelLabelEl = null;
    }
    if (actief) {
      mailGroepenWerkruimteBeheer.zetActieveSleep(null);
    }
    opties.onEinde?.();
  };

  const opEinde = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const wasActief = actief;
    const slotEinde = wasActief && !geannuleerd ? laatsteSlot : null;
    const doel = wasActief && !geannuleerd && !slotEinde ? vindDropDoel(ev.clientX, ev.clientY) : null;
    laatsteSlot = null;
    stopAlles();
    if (!wasActief || geannuleerd) return;
    if (slotEinde && slotEinde.soort !== 'doel-element') {
      if (geregistreerdeTouchSlotDrop) {
        geregistreerdeTouchSlotDrop(slotEinde, payload);
        return;
      }
      if (slotEinde.soort === 'tussen-boom-groepen' && payload.bronGroepId && geregistreerdeBoomHerorden) {
        geregistreerdeBoomHerorden(payload.bronGroepId, slotEinde.ankerGroepId, slotEinde.zone);
        return;
      }
    }
    if (!doel) {
      mailGroepenWerkruimteBeheer.zetVastgehoudenSleep({
        ...payload,
        label: opties.label,
        vastgehoudenOp: Date.now(),
      });
      return;
    }
    if (doel.hasAttribute('data-ontvanger-drop-rol')) {
      doel.dispatchEvent(new CustomEvent('tsv:mail-drop-op-ontvanger-rij', { bubbles: true, detail: { payload, doelEl: doel } }));
      return;
    }
    const doelOpstel = doel.getAttribute('data-mail-drop-opstel') as MailOpstelDropZone | null;
    if (doelOpstel) {
      mailGroepenWerkruimteBeheer.behandelDropOpOpstel(doelOpstel, payload);
      return;
    }
    const doelZonder = doel.getAttribute('data-mail-drop-zonder-subgroep') || '';
    if (doelZonder) {
      mailGroepenWerkruimteBeheer.behandelDropOpZonder(doelZonder, payload);
      return;
    }
    const doelKanaal = doel.getAttribute('data-mail-drop-kanaal') || '';
    if (doelKanaal) {
      mailGroepenWerkruimteBeheer.behandelDropOpKanaal(doelKanaal, payload);
      return;
    }
    if (doel.hasAttribute('data-mail-drop-antwoord')) {
      mailGroepenWerkruimteBeheer.behandelDropOpAntwoord(payload);
      return;
    }
    const doelBerichtId = doel.getAttribute('data-mail-drop-bericht') || '';
    if (doelBerichtId) {
      const cb = opties.onDropOpBericht || geregistreerdeTouchDropOpBericht;
      if (cb) cb(doelBerichtId, payload);
      else mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'bericht', doelBerichtId });
      return;
    }
    const doelMapSleutel = doel.getAttribute('data-mail-drop-map') || '';
    if (doelMapSleutel) {
      const doelMapNaam = doel.getAttribute('data-mail-drop-map-naam') || doel.textContent?.trim() || doelMapSleutel;
      mailGroepenWerkruimteBeheer.behandelDropOpMap(doelMapSleutel, doelMapNaam, payload);
      return;
    }
    const doelGid = doel.getAttribute('data-mail-drop-groep') || '';
    const dropOpGroep = opties.onDropOpGroep || geregistreerdeTouchDropOpGroep;
    if (doelGid && dropOpGroep) {
      dropOpGroep(doelGid, payload);
      return;
    }
    const dropNieuweGroep = opties.onDropNieuweGroep || geregistreerdeTouchDropNieuweGroep;
    if (doel.hasAttribute('data-mail-drop-nieuwe-groep') && dropNieuweGroep) {
      dropNieuweGroep(payload);
    }
  };

  const opAnnuleer = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    geannuleerd = true;
    stopAlles();
  };

  window.addEventListener('pointermove', opBeweeg, { capture: true, passive: false });
  window.addEventListener('pointerup', opEinde, { capture: true });
  window.addEventListener('pointercancel', opAnnuleer, { capture: true });
  window.addEventListener('keydown', opToetsAnnuleer, { capture: true });

  if (opties.startDirect) {
    bouwSpookKaart(startX, startY);
  }
}

export function startAanraakRijHoldSleep(
  event: ReactPointerEvent<HTMLElement>,
  opties: {
    payload: () => MailSleepPayload | null;
    label: string;
    onDropOpGroep?: (doelGroepId: string, payload: MailSleepPayload) => void;
    onDropNieuweGroep?: (payload: MailSleepPayload) => void;
    onDropOpBericht?: (doelBerichtId: string, payload: MailSleepPayload) => void;
    onEinde?: () => void;
  },
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
  const target = event.target as HTMLElement | null;
  if (!target || target.closest('button, input, a, label, summary, [role="button"], [role="checkbox"], .mail-rij-sleep-greep')) {
    return;
  }
  const pointerId = event.pointerId;
  const x0 = event.clientX;
  const y0 = event.clientY;
  const currentTarget = event.currentTarget;
  let cleared = false;

  const clean = () => {
    if (cleared) return;
    cleared = true;
    window.clearTimeout(timer);
    window.removeEventListener('pointermove', onPreMove, true);
    window.removeEventListener('pointerup', clean, true);
    window.removeEventListener('pointercancel', clean, true);
  };

  const onPreMove = (mv: PointerEvent) => {
    if (mv.pointerId !== pointerId) return;
    if (Math.hypot(mv.clientX - x0, mv.clientY - y0) > 9) {
      clean();
    }
  };

  const timer = window.setTimeout(() => {
    clean();
    const swallowClick = (e: MouseEvent) => {
      const el = e.target as Element | null;
      if (el?.closest('.mail-drop-keuze-venster, [data-mail-context-menu], [data-mail-kanaal-popover]')) {
        document.removeEventListener('click', swallowClick, true);
        return;
      }
      document.removeEventListener('click', swallowClick, true);
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('click', swallowClick, true);
    const cleanupClick = () => {
      window.setTimeout(() => document.removeEventListener('click', swallowClick, true), 120);
    };
    window.addEventListener('pointerup', cleanupClick, { capture: true, once: true });
    window.addEventListener('pointercancel', cleanupClick, { capture: true, once: true });
    try { navigator.vibrate?.(12); } catch {}
    startAanraakGroepSleep(
      { ...event, currentTarget, clientX: x0, clientY: y0, pointerId } as ReactPointerEvent<HTMLElement>,
      { ...opties, startDirect: true },
    );
  }, 260);

  window.addEventListener('pointermove', onPreMove, { capture: true, passive: true });
  window.addEventListener('pointerup', clean, { capture: true });
  window.addEventListener('pointercancel', clean, { capture: true });
}

export function markeerAvatarGreep(el: Element | null | undefined, actief: boolean): void {
  if (!el) return;
  if (actief) {
    el.setAttribute('data-avatar-greep-actief', '1');
    el.classList.add('is-avatar-greep');
  } else {
    el.removeAttribute('data-avatar-greep-actief');
    el.classList.remove('is-avatar-greep');
  }
}

export function startAvatarHoldSleep(
  event: ReactPointerEvent<HTMLElement>,
  opties: {
    payload: () => MailSleepPayload | null;
    label: string;
    holdMs?: number;
    onDropOpGroep?: (doelGroepId: string, payload: MailSleepPayload) => void;
    onDropNieuweGroep?: (payload: MailSleepPayload) => void;
    onDropOpBericht?: (doelBerichtId: string, payload: MailSleepPayload) => void;
  },
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;

  const startEl = event.currentTarget as HTMLElement;
  const pointerId = event.pointerId;
  const x0 = event.clientX;
  const y0 = event.clientY;
  const isTouch = event.pointerType === 'touch' || event.pointerType === 'pen';
  const holdMs = opties.holdMs ?? 220;

  let held = false;
  let dragStarted = false;
  let cleaned = false;

  const installeerClickSwallow = (wachtOpPointerEinde: boolean) => {
    const swallowClick = (e: MouseEvent) => {
      const el = e.target as Element | null;
      if (el?.closest('.mail-drop-keuze-venster, [data-mail-context-menu], [data-mail-kanaal-popover]')) {
        document.removeEventListener('click', swallowClick, true);
        return;
      }
      document.removeEventListener('click', swallowClick, true);
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('click', swallowClick, true);
    if (wachtOpPointerEinde) {
      const cleanupClick = () => {
        window.setTimeout(() => document.removeEventListener('click', swallowClick, true), 120);
      };
      window.addEventListener('pointerup', cleanupClick, { capture: true, once: true });
      window.addEventListener('pointercancel', cleanupClick, { capture: true, once: true });
    } else {
      window.setTimeout(() => document.removeEventListener('click', swallowClick, true), 120);
    }
  };

  const clean = () => {
    if (cleaned) return;
    cleaned = true;
    window.clearTimeout(timer);
    window.removeEventListener('pointermove', onPreMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    startEl.removeEventListener('dragstart', onDragStartEl, true);
  };

  const onDragStartEl = () => {
    dragStarted = true;
    markeerAvatarGreep(startEl, true);
    clean();
  };

  const onPreMove = (mv: PointerEvent) => {
    if (mv.pointerId !== pointerId || held) return;
    if (Math.hypot(mv.clientX - x0, mv.clientY - y0) > 8) {
      clean();
    }
  };

  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const wasHeld = held;
    const wasDrag = dragStarted;
    clean();
    if (wasHeld && !wasDrag && !isTouch) {
      markeerAvatarGreep(startEl, false);
      installeerClickSwallow(false);
    }
  };

  const timer = window.setTimeout(() => {
    const p = opties.payload();
    if (!p || (!p.berichtIds.length && !p.afzenders?.length && !p.onderwerpenPatronen?.length)) {
      clean();
      return;
    }
    held = true;
    markeerAvatarGreep(startEl, true);
    if (isTouch) {
      clean();
      installeerClickSwallow(true);
      try { navigator.vibrate?.(12); } catch {}
      startAanraakGroepSleep(
        { ...event, currentTarget: startEl, clientX: x0, clientY: y0, pointerId } as ReactPointerEvent<HTMLElement>,
        {
          ...opties,
          startDirect: true,
          onEinde: () => markeerAvatarGreep(startEl, false),
        },
      );
    }
  }, holdMs);

  window.addEventListener('pointermove', onPreMove, { capture: true, passive: true });
  window.addEventListener('pointerup', onUp, { capture: true });
  window.addEventListener('pointercancel', onUp, { capture: true });
  startEl.addEventListener('dragstart', onDragStartEl, true);
}

export function trekAdresEnNaam(van: string): { email: string; naam: string } {
  const s = String(van || '').trim();
  const m = /<([^<>@\s]+@[^<>@\s]+)>/.exec(s) || /^([^<>\s@]+@[^<>\s@]+)$/.exec(s);
  const email = (m ? m[1] : '').trim().toLowerCase();
  const naam = s.includes('<') ? s.slice(0, s.indexOf('<')).replace(/^"|"$/g, '').trim() : '';
  return { email, naam };
}

export function bouwGroepOntvangerKandidaten(
  berichten: readonly MailOndubbeldBericht[],
  eigenAdressen: ReadonlySet<string>,
): GroepOntvangerDoel[] {
  const out: GroepOntvangerDoel[] = [];
  const gezien = new Set<string>();
  for (const b of berichten) {
    if (b.uitgaand || b.verzendingId) continue;
    const { email, naam } = trekAdresEnNaam(b.van);
    if (!email || eigenAdressen.has(email) || gezien.has(email)) continue;
    gezien.add(email);
    out.push({
      email,
      naam,
      bedrijf: email.split('@')[1] || '',
      bronKanaalSleutel: b.accountSleutel,
      bronBerichtId: b.id,
      laatsteBerichtCitaat: String(b.uittreksel || '').slice(0, 240),
      categorie: b.categorie || '',
    });
  }
  return out;
}
