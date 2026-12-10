// Блокові нотатки-коментарі до записів сховища, підключень і майстра (R4).
// Puur (geen node:* imports): gedeeld tussen backend/kluis-notities.ts en src/kluis/.

export const KLUIS_NOTITIE_SCOPES = ['vault', 'connection', 'wizard'] as const;
export type KluisNotitieScope = typeof KLUIS_NOTITIE_SCOPES[number];

export const KLUIS_NOTITIE_MIN_TEKST = 1;
export const KLUIS_NOTITIE_MAX_TEKST = 1500;
export const KLUIS_NOTITIE_MAX_KEY = 160;

export type KluisNotitieAuteur = {
  userId: string;
  naam: string;
  email: string;
  foto: string;
};

export type KluisNotitie = {
  id: string;
  ownerUserId: string;
  recordScope: KluisNotitieScope;
  recordKey: string;
  authorUserId: string;
  auteur: KluisNotitieAuteur;
  tekst: string;
  createdAt: number;
  updatedAt: number;
  editedAt: number | null;
  canEdit: boolean;
  canDelete: boolean;
};

export type KluisNotitieLijstAntwoord = {
  ok: true;
  items: KluisNotitie[];
};

export type KluisNotitieToevoegenVerzoek = {
  recordScope: KluisNotitieScope;
  recordKey: string;
  tekst: string;
};

export type KluisNotitieBewerkenVerzoek = {
  id: string;
  tekst: string;
};

export type KluisNotitieVerwijderenVerzoek = {
  id: string;
};

export type KluisNotitieMutatieAntwoord = {
  ok: true;
  item: KluisNotitie;
};

export type KluisNotitieVerwijderAntwoord = {
  ok: true;
  id: string;
};

const STUURTEKENS_ZONDER_NL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/g;
const RECORD_KEY_PATROON = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,159}$/;

export function isKluisNotitieScope(v: unknown): v is KluisNotitieScope {
  return typeof v === 'string' && (KLUIS_NOTITIE_SCOPES as readonly string[]).includes(v);
}

export function normaliseerRecordKey(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(STUURTEKENS_ZONDER_NL, '')
    .trim()
    .slice(0, KLUIS_NOTITIE_MAX_KEY);
  return RECORD_KEY_PATROON.test(s) ? s : '';
}

export function saniteerNotitieTekst(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(STUURTEKENS_ZONDER_NL, '')
    .trim();
}

export type NotitieValidatieUitkomst =
  | { ok: true; tekst: string }
  | { ok: false; code: 'NOTITIE_LEEG' | 'NOTITIE_TE_LANG'; fout: readonly [uk: string, nl: string] };

export function valideerNotitieInvoer(raw: unknown): NotitieValidatieUitkomst {
  const tekst = saniteerNotitieTekst(raw);
  if (tekst.length < KLUIS_NOTITIE_MIN_TEKST) {
    return {
      ok: false,
      code: 'NOTITIE_LEEG',
      fout: [
        'Введіть текст нотатки (щонайменше 1 символ).',
        'Voer de tekst van de notitie in (minimaal 1 teken).',
      ],
    };
  }
  if (tekst.length > KLUIS_NOTITIE_MAX_TEKST) {
    return {
      ok: false,
      code: 'NOTITIE_TE_LANG',
      fout: [
        `Нотатка занадто довга (максимум ${KLUIS_NOTITIE_MAX_TEKST} символів).`,
        `De notitie is te lang (maximaal ${KLUIS_NOTITIE_MAX_TEKST} tekens).`,
      ],
    };
  }
  return { ok: true, tekst };
}
