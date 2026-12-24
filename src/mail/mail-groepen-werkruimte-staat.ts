// Стійкий спільний стан плаваючих вікон гнучкого групування пошти, швидких налаштувань та перетягування (MAILGROEP-001).
// Blijvende gedeelde toestand voor zwevende groepsvensters, snelle instellingen en slepen-en-neerzetten tussen mappen en groepen.
import { useSyncExternalStore } from 'react';
import {
  berekenGroepLidmaatschap,
  type MailBerichtVoorGroep,
  type MailLijstEenheid,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import type { MailKanaalPaspoort } from '../../shared/mail-aanbieder-grenzen';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import { huidigeRuimte, opRuimteWissel } from '../tech/ruimtes/ruimte-signaal';
import { vensterBeheer } from '../platform/vensters';

export type MailSleepModus = 'verplaatsen' | 'kopieren';

export type MailSleepPayload = {
  soort: 'berichten' | 'hele-groep';
  berichtIds: string[];
  onderwerpen: string[];
  bronGroepId: string;
  bronGroepNaam?: string;
};

export type MailGroepKlembord = {
  berichtIds: string[];
  onderwerpen: string[];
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
  openGroepVensterIds: string[];
  bewerkerStaat: MailBewerkerStaat;
  antwoordGroepId: string | null;
  snelleInstellingenOpen: boolean;
  sleepModus: MailSleepModus;
  actieveSleep: MailSleepPayload | null;
  klembord: MailGroepKlembord | null;
  actieveBron: MailActieveSelectieBron;
  overzichtSnapshot: MailOverzichtSnapshot | null;
  herlaadTeller: number;
};

const OPSLAG_PREFIX = 'mr-mail-groepen-werkruimte-v1:';
const VENSTERS_OPSLAG_KEY = 'mijn-ruimte-vensters-v1';
const VENSTER_GROUP_PREFIX = 'mail-groep-werk-';
export const VENSTER_SNELLE_INSTELLINGEN_ID = 'mail-snelle-instellingen';
export const VENSTER_GROEP_BEWERKER_ID = 'mail-groep-bewerker';
export const VENSTER_GROEP_ANTWOORD_ID = 'mail-groep-antwoord';

type OpgeslagenRuimte = {
  openGroepVensterIds?: string[];
  bewerkerOpen?: boolean;
  bewerkerGroepId?: string | null;
  bewerkerOuderId?: string | null;
  antwoordGroepId?: string | null;
  snelleInstellingenOpen?: boolean;
  sleepModus?: MailSleepModus;
};

function opslagSleutel(): string {
  try {
    return `${OPSLAG_PREFIX}${huidigeRuimte()}`;
  } catch {
    return `${OPSLAG_PREFIX}prive`;
  }
}

function leesPersistStaat(): OpgeslagenRuimte {
  try {
    if (typeof sessionStorage === 'undefined') return {};
    const raw = sessionStorage.getItem(opslagSleutel());
    if (!raw) return {};
    const p = JSON.parse(raw) as OpgeslagenRuimte;
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}

function bewaarPersistStaat(s: MailGroepenWerkruimteStaat): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const data: OpgeslagenRuimte = {
      openGroepVensterIds: s.openGroepVensterIds,
      bewerkerOpen: s.bewerkerStaat.open,
      bewerkerGroepId: s.bewerkerStaat.groep?.id || null,
      bewerkerOuderId: s.bewerkerStaat.ouderId || null,
      antwoordGroepId: s.antwoordGroepId,
      snelleInstellingenOpen: s.snelleInstellingenOpen,
      sleepModus: s.sleepModus,
    };
    sessionStorage.setItem(opslagSleutel(), JSON.stringify(data));
  } catch {
    // negeer opslagbeperkingen
  }
}

function initStaat(): MailGroepenWerkruimteStaat {
  const op = leesPersistStaat();
  return {
    openGroepVensterIds: Array.isArray(op.openGroepVensterIds) ? op.openGroepVensterIds.filter((x) => typeof x === 'string' && x) : [],
    bewerkerStaat: {
      open: Boolean(op.bewerkerOpen),
      groep: null,
      ouderId: op.bewerkerOuderId || null,
    },
    antwoordGroepId: typeof op.antwoordGroepId === 'string' && op.antwoordGroepId ? op.antwoordGroepId : null,
    snelleInstellingenOpen: Boolean(op.snelleInstellingenOpen),
    sleepModus: op.sleepModus === 'kopieren' ? 'kopieren' : 'verplaatsen',
    actieveSleep: null,
    klembord: null,
    actieveBron: null,
    overzichtSnapshot: null,
    herlaadTeller: 0,
  };
}

let huidigeStaat: MailGroepenWerkruimteStaat = initStaat();
const luisteraars = new Set<() => void>();

function meld(): void {
  for (const l of luisteraars) l();
}

function zet(patch: Partial<MailGroepenWerkruimteStaat> | ((prev: MailGroepenWerkruimteStaat) => MailGroepenWerkruimteStaat), bewaar = true): void {
  const volgende = typeof patch === 'function' ? patch(huidigeStaat) : { ...huidigeStaat, ...patch };
  if (volgende === huidigeStaat) return;
  huidigeStaat = volgende;
  if (bewaar) bewaarPersistStaat(huidigeStaat);
  meld();
}

if (typeof window !== 'undefined') {
  try {
    opRuimteWissel(() => {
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
    zet((prev) => ({
      ...prev,
      actieveBron: { soort: 'groep', groepId },
      openGroepVensterIds: prev.openGroepVensterIds.includes(groepId)
        ? prev.openGroepVensterIds
        : [...prev.openGroepVensterIds.slice(-5), groepId],
    }));
  },
  sluitGroepVenster(groepId: string): void {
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
        actieveBron,
      };
    });
  },
  wisselGroepVenster(groepId: string): void {
    if (huidigeStaat.openGroepVensterIds.includes(groepId)) {
      this.sluitGroepVenster(groepId);
    } else {
      this.openGroepVenster(groepId);
    }
  },
  openBewerker(groep: MailGroepOverzichtRij | null, ouderId: string | null = null): void {
    zorgVensterInitGeometrie(VENSTER_GROEP_BEWERKER_ID, { breedte: 660, hoogte: 640 });
    vensterBeheer.naarVoren(VENSTER_GROEP_BEWERKER_ID);
    zet({
      bewerkerStaat: { open: true, groep, ouderId },
    });
  },
  sluitBewerker(): void {
    zet({
      bewerkerStaat: { open: false, groep: null, ouderId: null },
    });
  },
  openAntwoord(groepId: string): void {
    if (!groepId) return;
    zorgVensterInitGeometrie(VENSTER_GROEP_ANTWOORD_ID, { breedte: 760, hoogte: 640 });
    vensterBeheer.naarVoren(VENSTER_GROEP_ANTWOORD_ID);
    zet({ antwoordGroepId: groepId });
  },
  sluitAntwoord(): void {
    zet({ antwoordGroepId: null });
  },
  zetSnelleInstellingen(open: boolean): void {
    if (open) {
      zorgVensterInitGeometrie(VENSTER_SNELLE_INSTELLINGEN_ID, {
        breedte: 396,
        hoogte: 680,
        voorkeurRechts: true,
      });
      vensterBeheer.naarVoren(VENSTER_SNELLE_INSTELLINGEN_ID);
    }
    zet({ snelleInstellingenOpen: open });
  },
  wisselSnelleInstellingen(): void {
    this.zetSnelleInstellingen(!huidigeStaat.snelleInstellingenOpen);
  },
  zetSleepModus(sleepModus: MailSleepModus): void {
    zet({ sleepModus });
  },
  zetActieveSleep(actieveSleep: MailSleepPayload | null): void {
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

const SLEEP_MIME = 'application/x-mr-mail-sleep';

export function zetMailSleepGegevens(
  dataTransfer: DataTransfer | null | undefined,
  payload: MailSleepPayload,
): void {
  mailGroepenWerkruimteBeheer.zetActieveSleep(payload);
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
    if (!perId.has(b.id)) {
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
    }
  }
  return [...perId.values()];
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
