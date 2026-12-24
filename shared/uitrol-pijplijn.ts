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

const HEX40_BASIS_RE = /^[0-9a-f]{40}$/i;
const HERKOMST_BASIS_RE = /\bbasis\s+\d{8}-\d{6}\s*@\s*([0-9a-f]{40})\b/i;

/** Визначає базовий коміт UITROL-BASIS пропозиції, ніколи не плутаючи його з новим BRON-COMMIT (voorstel.commit). */
export function bepaalVoorstelBasisCommit(
  voorstel: {
    pakketMeta?: {
      basisCommit?: string | null;
      manifest?: { herkomst?: string | null } | null;
    } | null;
    voorcontrole?: {
      controles?: Array<{ id: string; niveau: string }>;
    } | null;
  } | null | undefined,
  geinstalleerdCommit = '',
): string {
  if (!voorstel) return '';
  const rechtstreeks = String(voorstel.pakketMeta?.basisCommit || '').trim().toLowerCase();
  if (HEX40_BASIS_RE.test(rechtstreeks)) return rechtstreeks;
  const herkomst = String(voorstel.pakketMeta?.manifest?.herkomst || '');
  const mHerkomst = HERKOMST_BASIS_RE.exec(herkomst);
  if (mHerkomst?.[1]) return mHerkomst[1].toLowerCase();
  const basisControle = voorstel.voorcontrole?.controles?.find((c) => c.id === 'basis');
  const inst = String(geinstalleerdCommit || '').trim().toLowerCase();
  if (basisControle?.niveau === 'ok' && HEX40_BASIS_RE.test(inst)) return inst;
  return '';
}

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

// ---- Статуси версій у списку випусків (EXT095-001): що з кожною версією насправді відбулося, звідки вона, і де вона зараз.
export type StatusKleur = 'ok' | 'info' | 'warn' | 'err' | 'neutraal';
export type StatusIcoon = 'check' | 'history' | 'x' | 'ban' | 'clock' | 'server' | 'skip' | 'new' | 'github';
export type VersieStatus = { id: string; kleur: StatusKleur; icoon: StatusIcoon; tekst: [string, string] };
export type VersieGeschiedenis = { versie: string; status: string; code?: string };

/** Позначки версії: поточна / раніше встановлена / відхилена / невдала / скасована / чекає / на сервері / проміжна без спроб / новіша. */
export function versieStatussen(versie: string, ctx: { geinstalleerdVersie: string; geschiedenis: VersieGeschiedenis[]; opServer: boolean; isNieuwste: boolean; bron?: 'github' | 'handmatig' }): VersieStatus[] {
  const uit: VersieStatus[] = [];
  const eigen = ctx.geschiedenis.filter((g) => g.versie === versie).map((g) => g.status);
  const heeft = (s: string) => eigen.includes(s);
  if (versie === ctx.geinstalleerdVersie) uit.push({ id: 'huidig', kleur: 'ok', icoon: 'check', tekst: ['Встановлена (поточна)', 'Geïnstalleerd (huidig)'] });
  else if (heeft('geinstalleerd')) uit.push({ id: 'eerder', kleur: 'info', icoon: 'history', tekst: ['Раніше встановлювалась', 'Eerder geïnstalleerd'] });
  if (heeft('geweigerd') || heeft('afgewezen')) uit.push({ id: 'afgewezen', kleur: 'err', icoon: 'x', tekst: ['Відхилена адміністратором', 'Afgewezen door beheerder'] });
  if (heeft('mislukt')) uit.push({ id: 'mislukt', kleur: 'err', icoon: 'x', tekst: ['Встановлення не вдалося', 'Installatie mislukt'] });
  if (heeft('afgebroken') || heeft('verlopen')) uit.push({ id: 'afgebroken', kleur: 'warn', icoon: 'ban', tekst: ['Скасована або перервана', 'Geannuleerd of afgebroken'] });
  if (heeft('wacht-op-goedkeuring')) uit.push({ id: 'wacht', kleur: 'warn', icoon: 'clock', tekst: ['Чекає схвалення', 'Wacht op goedkeuring'] });
  if (heeft('goedgekeurd')) uit.push({ id: 'goedgekeurd', kleur: 'info', icoon: 'clock', tekst: ['Схвалена, ще не встановлена', 'Goedgekeurd, nog niet geïnstalleerd'] });
  if (ctx.opServer) uit.push({ id: 'opserver', kleur: 'info', icoon: 'server', tekst: ['Уже на сервері', 'Staat al op de server'] });
  if (!eigen.length && versie !== ctx.geinstalleerdVersie) {
    if (versie < ctx.geinstalleerdVersie) uit.push({ id: 'overgeslagen', kleur: 'neutraal', icoon: 'skip', tekst: ['Проміжна: не встановлювалась', 'Tussenliggend: nooit geïnstalleerd'] });
    else uit.push({ id: 'nieuwer', kleur: 'info', icoon: 'new', tekst: ['Новіша: ще не встановлювалась', 'Nieuwer: nog niet geïnstalleerd'] });
  }
  if (ctx.isNieuwste) uit.push({ id: 'nieuwste', kleur: 'ok', icoon: 'github', tekst: ['Найновіша на GitHub', 'Nieuwste op GitHub'] });
  return uit;
}

/** Підпис кнопки завантаження за справжнім місцем версії (не завжди «останню»). */
export function downloadLabel(versie: string, ctx: { geinstalleerdVersie: string; nieuwste: string; nieuwerAantal: number }): [string, string] {
  if (versie === ctx.nieuwste) return [`Завантажити найновішу ${versie}`, `Nieuwste ${versie} ophalen`];
  if (ctx.geinstalleerdVersie && versie < ctx.geinstalleerdVersie) return [`Завантажити старішу ${versie} (повернення)`, `Oudere ${versie} ophalen (terugzetten)`];
  return [`Завантажити ${versie} (є ще ${ctx.nieuwerAantal} новіших)`, `${versie} ophalen (nog ${ctx.nieuwerAantal} nieuwere)`];
}

/** Зрозуміла причина збою читання GitHub: що це, чи тимчасове, що робити. */
export function githubFoutUitleg(code: string): { wat: [string, string]; stap: [string, string]; tijdelijk: boolean } {
  const c = String(code || '');
  const m = /^GITHUB_HTTP_(\d{3})$/.exec(c);
  const st = m ? Number(m[1]) : 0;
  if (st === 429) return { tijdelijk: true,
    wat: ['Досягнуто ліміту запитів GitHub (' + c + '): сервер сам призупинив запити за правилами GitHub (без маркера доступу — 60 на годину на адресу, з маркером — 5000) і покаже останні відомі дані.', 'Limiet van GitHub-verzoeken bereikt (' + c + '): de server pauzeert zelf volgens de regels van GitHub (zonder token 60 per uur per adres, met token 5000) en toont de laatst bekende gegevens.'],
    stap: ['Уже завантажений пакет можна встановлювати без GitHub. Щоб піднятий ліміт діяв постійно — збережіть маркер доступу в «Налаштування → GitHub». Пауза мине сама.', 'Een al opgehaald pakket kunt u zonder GitHub installeren. Sla voor een blijvend hoger limiet een toegangstoken op bij «Instellingen → GitHub». De pauze verloopt vanzelf.'] };
  if (st === 403) return { tijdelijk: true,
    wat: ['GitHub відмовив у доступі (' + c + '): найчастіше досягнуто тимчасового ліміту запитів, або в маркера доступу немає права читати випуски.', 'GitHub weigert toegang (' + c + '): meestal is een tijdelijke aanvraaglimiet bereikt, of het toegangstoken mag geen releases lezen.'],
    stap: ['Зачекайте 5–10 хвилин і натисніть «оновити». Якщо повторюється — у «Налаштування → GitHub» перевірте маркер доступу та право читання випусків.', 'Wacht 5–10 minuten en klik op «vernieuwen». Blijft het gebeuren: controleer bij «Instellingen → GitHub» het toegangstoken en het leesrecht voor releases.'] };
  if (st === 401) return { tijdelijk: false,
    wat: ['GitHub не прийняв маркер доступу (' + c + '): він прострочений або відкликаний.', 'GitHub accepteert het toegangstoken niet (' + c + '): verlopen of ingetrokken.'],
    stap: ['У «Налаштування → GitHub» створіть новий маркер доступу з правом читання випусків і збережіть його.', 'Maak bij «Instellingen → GitHub» een nieuw token met leesrecht voor releases en sla het op.'] };
  if (st === 404) return { tijdelijk: false,
    wat: ['GitHub не знайшов сховище або випуск (' + c + '): назва неправильна або сховище закрите для цього маркера.', 'GitHub vindt de opslagplaats of release niet (' + c + '): verkeerde naam of geen toegang met dit token.'],
    stap: ['Перевірте назву сховища та права маркера в «Налаштування → GitHub».', 'Controleer de naam van de opslagplaats en de rechten van het token bij «Instellingen → GitHub».'] };
  if (st >= 500) return { tijdelijk: true,
    wat: ['На боці GitHub тимчасова несправність (' + c + ').', 'Tijdelijke storing bij GitHub (' + c + ').'],
    stap: ['Це не вада сайту. Спробуйте за кілька хвилин; стан GitHub — githubstatus.com.', 'Dit ligt niet aan de site. Probeer het over enkele minuten; status: githubstatus.com.'] };
  if (c === 'GITHUB_NETWERK' || c === 'GITHUB_ONBEREIKBAAR') return { tijdelijk: true,
    wat: ['Сервер не зміг з’єднатися з GitHub (' + c + '): мережа або DNS на сервері.', 'De server kon GitHub niet bereiken (' + c + '): netwerk of DNS op de server.'],
    stap: ['Спробуйте за хвилину. Якщо не минає — перевірте вихідне з’єднання сервера (діагностика → мережа).', 'Probeer het over een minuut. Blijft het: controleer de uitgaande verbinding van de server (diagnose → netwerk).'] };
  return { tijdelijk: true,
    wat: ['Не вдалося прочитати список випусків (' + (c || 'невідомий код') + ').', 'De releaselijst kon niet worden gelezen (' + (c || 'onbekende code') + ').'],
    stap: ['Натисніть «оновити»; якщо повторюється — надішліть код адміністратору (діагностика → журнал).', 'Klik op «vernieuwen»; blijft het gebeuren: geef de code door aan de beheerder (diagnose → logboek).'] };
}
