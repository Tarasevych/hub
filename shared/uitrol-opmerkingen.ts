// Спільна чиста логіка адміністративного чату коментарів випусків (UITROL-006, R7–R14).
// Gedeelde zuivere logica voor administratieve uitrolopmerkingen (UITROL-006, R7–R14):
//   - R7: повнотекстовий пошук у межах одного випуску або впоперек усіх випусків;
//   - R8: канонічний запис квитанцій прочитання з контрольною сумою SHA-256 та версіонування правок;
//   - R10: ковзне вікно захисту від спаму з м’яким попередженням і сповільнений режим обговорення;
//   - R11: обчислення строку очікування відповіді (SLA) та сходинок ескалації moderator → admin → owner.

export type UitrolRol = 'owner' | 'admin' | 'moderator' | 'user';
export type UitrolToon = 'note' | 'ok' | 'warn' | 'danger' | 'idea';
export type EscalatieRol = 'moderator' | 'admin' | 'owner';

export const ROL_RANG: Readonly<Record<UitrolRol, number>> = Object.freeze({
  user: 1,
  moderator: 2,
  admin: 3,
  owner: 4,
});

export type UitrolBijlage = {
  id: string;
  naam: string;
  soort: 'bestand' | 'afbeelding' | 'code' | 'geheim' | 'koppeling';
  omvangTekst?: string;
  inhoud?: string;
  gemaskeerd?: boolean;
};

export type UitrolTaakPunt = {
  id: string;
  tekst: string;
  klaar: boolean;
  doorNaam?: string;
  tijdcodeSec?: number;
};

export type UitrolTakenlijst = {
  titel: string;
  punten: UitrolTaakPunt[];
};

export type UitrolOpmerkingVersie = {
  id?: string;
  versieNr: number;
  oudeTekst: string;
  oudeToon: UitrolToon;
  bewerktDoor: string;
  bewaardOp: string;
};

export type UitrolOpmerkingReactie = {
  gebruikerId: string;
  gebruikerNaam: string;
  emoji: string;
  aangemaaktOp: string;
};

export type UitrolOpmerkingGelezen = {
  gebruikerId: string;
  gebruikerNaam: string;
  gebruikerRol: UitrolRol;
  gelezenOp: string;
};

export type UitrolOpmerking = {
  id: string;
  uitrolSleutel: string;
  versie: string;
  auteurId: string;
  auteurNaam: string;
  auteurRol: UitrolRol;
  toon: UitrolToon;
  tekst: string;
  antwoordOpId: string | null;
  citaatTekst: string;
  bijlagen: UitrolBijlage[];
  takenlijst: UitrolTakenlijst | null;
  vastgezet: boolean;
  geplandVoor: string | null;
  geplaatstOp: string;
  bewerktOp: string | null;
  verwijderdOp: string | null;
  verwijderdDoor: string | null;
  moderatieVlag: boolean;
  moderatieDoor: string | null;
  slaAfgehandeldDoor: string | null;
  slaAfgehandeldOp: string | null;
  escalatieRol: EscalatieRol | null;
  escalatieOp: string | null;
  versiesAantal: number;
  reacties: UitrolOpmerkingReactie[];
  gelezenDoor: UitrolOpmerkingGelezen[];
  rijkeStaat?: Record<string, unknown>;
};

export type UitrolVerkennenArtefact = {
  id: string;
  sleutel: string;
  soort: 'config' | 'checklist' | 'prompt' | 'script';
  titelUk: string;
  titelNl: string;
  samenvattingUk: string;
  samenvattingNl: string;
  inhoud: string;
  auteurId: string;
  auteurNaam: string;
  etiketten: string[];
  aanpassingenTeller: number;
  bijgewerktOp: string;
};

export type UitrolDiscussieInstellingen = {
  uitrolSleutel: string;
  vertraagdSeconden: 0 | 10 | 30 | 60 | 120;
  gedempteDeelnemers: string[];
  kopieerBeveiligd: boolean;
};

export type UitrolAanwezigheid = {
  gebruikerId: string;
  gebruikerNaam: string;
  gebruikerRol: UitrolRol;
  uitrolSleutel: string;
  aanHetTypen: boolean;
  laatstGezienMs: number;
  online: boolean;
};

export type UitrolZoekFilter = {
  zoekterm?: string;
  bereik: 'huidig' | 'alle';
  huidigeSleutel?: string;
  auteurId?: string;
  toon?: UitrolToon | 'alle';
  vanDatum?: string;
  totDatum?: string;
};

export type FrequentieUitkomst = {
  toegestaan: boolean;
  waarschuwing: boolean;
  wachtSeconden: number;
  nieuweStempels: number[];
};

/** R10: Ковзне вікно обмеження частоти повідомлень або реакцій із м’яким попередженням перед тимчасовою паузою. */
export function evalueerFrequentieLimiet(
  stempelsMs: readonly number[],
  nuMs: number,
  vensterMs = 8000,
  waarschuwVanaf = 3,
  blokkeerVanaf = 5,
): FrequentieUitkomst {
  const vers = stempelsMs.filter((t) => Number.isFinite(t) && nuMs - t < vensterMs && nuMs >= t);
  if (vers.length >= blokkeerVanaf) {
    const oudste = vers[0] ?? nuMs;
    const wachtMs = Math.max(1000, vensterMs - (nuMs - oudste));
    return {
      toegestaan: false,
      waarschuwing: true,
      wachtSeconden: Math.ceil(wachtMs / 1000),
      nieuweStempels: vers,
    };
  }
  const bijgewerkt = [...vers, nuMs];
  return {
    toegestaan: true,
    waarschuwing: bijgewerkt.length >= waarschuwVanaf,
    wachtSeconden: 0,
    nieuweStempels: bijgewerkt,
  };
}

/** R10: Перевірка сповільненого режиму гілки обговорення (власник простору не блокується). */
export function evalueerVertraagdeModus(
  laatsteBerichtMs: number | null | undefined,
  nuMs: number,
  vertraagdSeconden: number,
  rol: UitrolRol,
): { toegestaan: boolean; wachtSeconden: number } {
  if (!vertraagdSeconden || vertraagdSeconden <= 0 || rol === 'owner') {
    return { toegestaan: true, wachtSeconden: 0 };
  }
  if (!laatsteBerichtMs || !Number.isFinite(laatsteBerichtMs)) {
    return { toegestaan: true, wachtSeconden: 0 };
  }
  const verstrekenMs = nuMs - laatsteBerichtMs;
  const vereistMs = vertraagdSeconden * 1000;
  if (verstrekenMs >= vereistMs) {
    return { toegestaan: true, wachtSeconden: 0 };
  }
  return {
    toegestaan: false,
    wachtSeconden: Math.max(1, Math.ceil((vereistMs - verstrekenMs) / 1000)),
  };
}

export type UitrolSlaStatus =
  | { staat: 'geen' }
  | { staat: 'afgehandeld'; door: string; op: string | null }
  | {
      staat: 'wacht_antwoord';
      verstrekenMs: number;
      doelRol: EscalatieRol;
      stap: 1 | 2 | 3;
    };

export const STANDAARD_SLA_DREMPEL_MS = 2 * 3600 * 1000;

/** R11: Обчислення стану SLA та автоматичної ескалації moderator → admin → owner для коментарів із тоном danger або warn. */
export function berekenSlaEnEscalatie(
  opmerking: Pick<
    UitrolOpmerking,
    | 'id'
    | 'auteurId'
    | 'auteurRol'
    | 'toon'
    | 'geplaatstOp'
    | 'verwijderdOp'
    | 'slaAfgehandeldDoor'
    | 'slaAfgehandeldOp'
    | 'reacties'
  > & { escalatieRol?: EscalatieRol | null },
  latereOpmerkingen: ReadonlyArray<
    Pick<UitrolOpmerking, 'id' | 'auteurId' | 'auteurRol' | 'antwoordOpId' | 'verwijderdOp'>
  >,
  nuMs = Date.now(),
  drempelMs = STANDAARD_SLA_DREMPEL_MS,
): UitrolSlaStatus {
  if (opmerking.verwijderdOp) return { staat: 'geen' };
  if (opmerking.toon !== 'danger' && opmerking.toon !== 'warn') return { staat: 'geen' };
  if (opmerking.slaAfgehandeldDoor) {
    return {
      staat: 'afgehandeld',
      door: opmerking.slaAfgehandeldDoor,
      op: opmerking.slaAfgehandeldOp,
    };
  }
  const auteurRang = ROL_RANG[opmerking.auteurRol] ?? 1;
  const vereisteRang = Math.max(2, auteurRang);

  const heeftHogerAntwoord = latereOpmerkingen.some((nx) => {
    if (nx.verwijderdOp || nx.auteurId === opmerking.auteurId) return false;
    const rRang = ROL_RANG[nx.auteurRol] ?? 1;
    if (rRang < vereisteRang) return false;
    return nx.antwoordOpId === opmerking.id || rRang >= 3;
  });
  if (heeftHogerAntwoord) return { staat: 'geen' };

  const geplaatstMs = Date.parse(opmerking.geplaatstOp);
  if (!Number.isFinite(geplaatstMs)) return { staat: 'geen' };
  const verstrekenMs = Math.max(0, nuMs - geplaatstMs);
  const veiligeDrempel = Math.max(1000, drempelMs);
  if (verstrekenMs < veiligeDrempel) {
    if (opmerking.escalatieRol) {
      const stap: 1 | 2 | 3 =
        opmerking.escalatieRol === 'owner' ? 3 : opmerking.escalatieRol === 'admin' ? 2 : 1;
      return {
        staat: 'wacht_antwoord',
        verstrekenMs,
        doelRol: opmerking.escalatieRol,
        stap,
      };
    }
    return { staat: 'geen' };
  }

  const ruweStap = Math.floor(verstrekenMs / veiligeDrempel);
  const stap: 1 | 2 | 3 = ruweStap >= 3 ? 3 : ruweStap === 2 ? 2 : 1;
  const doelRol: EscalatieRol = stap === 3 ? 'owner' : stap === 2 ? 'admin' : 'moderator';
  return {
    staat: 'wacht_antwoord',
    verstrekenMs,
    doelRol,
    stap,
  };
}

/** R7: Повнотекстовий пошук коментарів за словом, #тегом, @автором, тоном і діапазоном дат (в одному або в усіх випусках). */
export function filterOpmerkingenZoekopdracht(
  opmerkingen: readonly UitrolOpmerking[],
  filter: UitrolZoekFilter,
): UitrolOpmerking[] {
  const q = String(filter.zoekterm ?? '').trim().toLowerCase();
  const vanMs = filter.vanDatum ? Date.parse(`${filter.vanDatum}T00:00:00Z`) : 0;
  const totMs = filter.totDatum ? Date.parse(`${filter.totDatum}T23:59:59.999Z`) : 0;

  return opmerkingen.filter((c) => {
    if (c.verwijderdOp) return false;
    if (filter.bereik === 'huidig' && filter.huidigeSleutel && c.uitrolSleutel !== filter.huidigeSleutel) {
      return false;
    }
    if (filter.auteurId && filter.auteurId !== 'alle' && c.auteurId !== filter.auteurId) {
      return false;
    }
    if (filter.toon && filter.toon !== 'alle' && c.toon !== filter.toon) {
      return false;
    }
    const ts = Date.parse(c.geplaatstOp);
    if (vanMs && Number.isFinite(ts) && ts < vanMs) return false;
    if (totMs && Number.isFinite(ts) && ts > totMs) return false;
    if (!q) return true;

    const bijlagenTekst = c.bijlagen.map((b) => b.naam).join(' ');
    const takenTekst = c.takenlijst
      ? `${c.takenlijst.titel} ${c.takenlijst.punten.map((p) => p.tekst).join(' ')}`
      : '';
    const hooiberg = [
      c.tekst,
      c.citaatTekst,
      c.auteurNaam,
      `@${c.auteurNaam}`,
      c.versie,
      `#${c.versie}`,
      c.uitrolSleutel,
      bijlagenTekst,
      takenTekst,
    ]
      .join(' ')
      .toLowerCase();

    return hooiberg.includes(q);
  });
}

export type CanoniekLeesbewijsInvoer = {
  uitrolSleutel: string;
  versie: string;
  opmerkingId: string;
  auteurId: string;
  geplaatstOp: string;
  bewerktOp: string | null;
  lezers: readonly UitrolOpmerkingGelezen[];
};

export type OndertekendLeesBewijs = CanoniekLeesbewijsInvoer & {
  schema: 'mijn-ruimte.uitrol.leesbewijs.v1';
  sha256: string;
  uitgevoerdOp: string;
};

/** R8: Детермінований канонічний JSON-рядок квитанцій прочитання для обчислення SHA-256. */
export function bouwCanoniekeLeesbewijsString(invoer: CanoniekLeesbewijsInvoer): string {
  const gesorteerdeLezers = [...invoer.lezers]
    .map((l) => ({
      gebruikerId: l.gebruikerId,
      gebruikerNaam: l.gebruikerNaam,
      gebruikerRol: l.gebruikerRol,
      gelezenOp: l.gelezenOp,
    }))
    .sort((a, b) => a.gebruikerId.localeCompare(b.gebruikerId) || a.gelezenOp.localeCompare(b.gelezenOp));

  return JSON.stringify({
    schema: 'mijn-ruimte.uitrol.leesbewijs.v1',
    uitrolSleutel: invoer.uitrolSleutel,
    versie: invoer.versie,
    opmerkingId: invoer.opmerkingId,
    auteurId: invoer.auteurId,
    geplaatstOp: invoer.geplaatstOp,
    bewerktOp: invoer.bewerktOp,
    lezers: gesorteerdeLezers,
  });
}

/** Вилучає згадки @імені або групової згадки (@усі / @iedereen) з тексту коментаря. */
export function vindVermeldingenInTekst(tekstInvoer: string): { heeftGroep: boolean; termen: string[] } {
  const s = String(tekstInvoer ?? '');
  const heeftGroep = /(?:^|\s)@(усі|всі|iedereen|allen)\b/iu.test(s);
  const termen: string[] = [];
  for (const m of s.matchAll(/(?:^|\s)@([\p{L}\p{N}_.-]{2,40})/gu)) {
    const woord = m[1];
    if (woord && !/^(усі|всі|iedereen|allen)$/iu.test(woord) && !termen.includes(woord)) {
      termen.push(woord);
    }
  }
  return { heeftGroep, termen };
}
