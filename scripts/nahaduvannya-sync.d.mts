export interface NahaduvannyaItem {
  externId: string;
  titel: string;
  beschrijving?: string;
  status: string;
  prioriteit?: string;
  inhoudHash?: string;
  toegevoegdOp?: string | null;
  voltooidOp?: string | null;
  [key: string]: unknown;
}

export interface NahaduvannyaDoc {
  sha256: string;
  actieve: NahaduvannyaItem[];
  afgeronde: NahaduvannyaItem[];
  secties?: string[];
  [key: string]: unknown;
}

export function sha256Tekst(tekst: string): string;
export function detecteerGeheimen(tekst: string): string[];
export function parseNahaduvannyaMd(rauweTekst: string): NahaduvannyaDoc;
export function serializeNahaduvannyaMd(
  doc: NahaduvannyaDoc | Record<string, unknown>,
  opties?: Record<string, unknown>,
): string;
export function pasNahaduvannyaMutatieToe(
  huidigeTekst: string,
  opties: Record<string, unknown>,
):
  | {
      ok: true;
      status: number;
      tekst: string;
      sha256: string;
      item: NahaduvannyaItem;
      doc: NahaduvannyaDoc;
    }
  | { ok: false; error: string; status: number; huidigSha256?: string };
export function leesNahaduvannyaBestand(bestandPad: string): Promise<{
  sha256: string;
  tekst: string;
  doc: NahaduvannyaDoc;
}>;
export function schrijfNahaduvannyaMetMutatie(
  bestandPad: string,
  opties: Record<string, unknown>,
): Promise<ReturnType<typeof pasNahaduvannyaMutatieToe>>;
