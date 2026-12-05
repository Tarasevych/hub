// Єдиний конвеєр «завантажити → схвалити → встановити» (EXT095-001): чиста логіка, без мережі й бази.
// Eén pijplijn: uploaden → goedkeuren → installeren. Alleen pure logica; de UI toont uitsluitend de volgende zinvolle stap.

export type PijplijnStap = 'uploaden' | 'goedkeuren' | 'installeren' | 'klaar' | 'geblokkeerd';
export type PijplijnRechten = { uploaden: boolean; goedkeuren: boolean; installeren: boolean };
export type PijplijnStatus = 'uploaden' | 'wacht-op-goedkeuring' | 'goedgekeurd' | 'geinstalleerd' | 'mislukt' | 'geweigerd' | 'afgewezen' | 'verlopen' | 'afgebroken';
export type PijplijnActie = { stap: PijplijnStap; label: [string, string]; hoofd: boolean; reden?: [string, string] };
export type PijplijnVoorstel = { id: string; versie: string; status: PijplijnStatus; basis?: string };

const LABEL: Record<PijplijnStap, [string, string]> = {
  uploaden: ['Завантажити на сайт', 'Uploaden naar de site'],
  goedkeuren: ['Схвалити встановлення', 'Installatie goedkeuren'],
  installeren: ['Встановити', 'Installeren'],
  klaar: ['Готово', 'Klaar'],
  geblokkeerd: ['Недоступно', 'Niet beschikbaar'],
};

/** Яка дія наступна для цього пропозиції з урахуванням прав користувача (показується лише вона). */
export function volgendeActie(v: PijplijnVoorstel | null, r: PijplijnRechten): PijplijnActie {
  const alles = r.uploaden && r.goedkeuren && r.installeren;
  if (!v || v.status === 'mislukt' || v.status === 'afgebroken' || v.status === 'verlopen' || v.status === 'afgewezen' || v.status === 'geweigerd') {
    if (!r.uploaden) return { stap: 'geblokkeerd', label: LABEL.geblokkeerd, hoofd: false, reden: ['У вас немає права завантажувати пакети. Попросіть власника дати право «завантажувати».', 'U mag geen pakketten uploaden. Vraag de eigenaar om het recht «uploaden».'] };
    return { stap: 'uploaden', label: alles ? ['Завантажити, схвалити й встановити', 'Uploaden, goedkeuren en installeren'] : LABEL.uploaden, hoofd: true };
  }
  if (v.status === 'uploaden') return { stap: 'uploaden', label: ['Продовжити завантаження', 'Upload voortzetten'], hoofd: true };
  if (v.status === 'wacht-op-goedkeuring') {
    if (r.goedkeuren) return { stap: 'goedkeuren', label: LABEL.goedkeuren, hoofd: true };
    return { stap: 'geblokkeerd', label: LABEL.geblokkeerd, hoofd: false, reden: ['Пакет чекає схвалення. Ваша роль не має права схвалювати — це зробить уповноважена особа.', 'Het pakket wacht op goedkeuring. Uw rol mag niet goedkeuren; een bevoegde persoon doet dit.'] };
  }
  if (v.status === 'goedgekeurd') {
    if (r.installeren) return { stap: 'installeren', label: LABEL.installeren, hoofd: true };
    return { stap: 'geblokkeerd', label: LABEL.geblokkeerd, hoofd: false, reden: ['Схвалено; встановлює уповноважена особа.', 'Goedgekeurd; een bevoegde persoon installeert.'] };
  }
  return { stap: 'klaar', label: LABEL.klaar, hoofd: false };
}

export type ConflictSoort = 'geen' | 'verouderd' | 'parallel' | 'bezig';
export type ConflictUitkomst = { soort: ConflictSoort; keuzes: Array<'herbouwen' | 'parallel'>; commentaarVerplicht: boolean; uitleg: [string, string] };

/** Конфлікт основи: новий пакет проти встановленого / завантажуваного / очікуючого схвалення. */
export function beoordeelConflict(nieuw: { basis?: string }, geinstalleerdCommit: string, anderen: PijplijnVoorstel[]): ConflictUitkomst {
  const actief = anderen.filter((a) => a.status === 'uploaden' || a.status === 'wacht-op-goedkeuring' || a.status === 'goedgekeurd');
  const bezig = actief.find((a) => a.status === 'uploaden');
  if (bezig) return { soort: 'bezig', keuzes: ['herbouwen', 'parallel'], commentaarVerplicht: true, uitleg: [`Зараз завантажується ${bezig.versie}. Перезберіть на новішій основі або залиште паралельно з коментарем.`, `Er wordt nu ${bezig.versie} geüpload. Bouw opnieuw op een nieuwere basis of laat parallel staan met toelichting.`] };
  if (nieuw.basis && geinstalleerdCommit && nieuw.basis !== geinstalleerdCommit) return { soort: 'verouderd', keuzes: ['herbouwen', 'parallel'], commentaarVerplicht: true, uitleg: ['Основа пакета відрізняється від встановленої. Перезберіть на новішій основі або залиште паралельно з коментарем.', 'De basis van het pakket wijkt af van de geïnstalleerde. Bouw opnieuw op een nieuwere basis of laat parallel staan met toelichting.'] };
  const wacht = actief.find((a) => a.status !== 'uploaden');
  if (wacht) return { soort: 'parallel', keuzes: ['parallel', 'herbouwen'], commentaarVerplicht: true, uitleg: [`Уже є ${wacht.versie}, що чекає схвалення чи встановлення. Адміністратор обере, яку схвалювати.`, `Er staat al ${wacht.versie} te wachten op goedkeuring of installatie. De beheerder kiest welke wordt goedgekeurd.`] };
  return { soort: 'geen', keuzes: [], commentaarVerplicht: false, uitleg: ['Конфліктів немає.', 'Geen conflicten.'] };
}

/** Коментар обов'язковий, якщо обрано «паралельно» при конфлікті. */
export const keuzeGeldig = (c: ConflictUitkomst, keuze: 'herbouwen' | 'parallel' | null, commentaar: string): boolean =>
  c.soort === 'geen' || (keuze === 'herbouwen') || (keuze === 'parallel' && (!c.commentaarVerplicht || commentaar.trim().length >= 5));
