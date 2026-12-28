import { api, ApiError } from './platform/client';

export type Lang = 'uk' | 'nl';
export type Context = { service: string; tabContext: string; sourceOrigin: string };
export type DraftSync = 'idle' | 'saving' | 'synced' | 'local' | 'error';
export type ScheduledItem = {
  id: string; accountId: string; sendAt: number; status: 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled'; attempts: number; lastError: string;
  sentAt: number | null; to: string; subject: string; preview: string;
};
export type DraftSummary = { localId: string; accountId?: string; threadId?: string; to: string; cc?: string; bcc?: string; subject: string; html?: string; plainText?: string; syncStatus: 'local' | 'synced' | 'error'; updatedAt: number };
export type Compose = {
  attachments?: Array<{ filename: string; contentType: string; data: string }>; to: string; cc: string; bcc: string; subject: string; html: string; plainText: string; accountId: string; localId: string; threadId?: string; fromAliasEmail?: string; fromDisplayName?: string;
};

/** Foutcodes van de server -> uitleg in de taal van de site (nooit de ruwe code of Engelse tekst). */
export function composeErrorText(error: unknown, t: (uk: string, nl: string) => string): string {
  const code = error instanceof ApiError
    ? String(error.response?.data?.error || error.message)
    : typeof error === 'string'
      ? error
      : String((error as Error)?.message || '');
  const map: Record<string, [string, string]> = {
    MAIL_RECIPIENT_INVALID: ['Одна з адрес одержувачів недійсна.', 'Een van de ontvangeradressen is ongeldig.'],
    MAIL_SENDER_ALIAS_INVALID: ['Некоректна адреса надсилання (Send-As).', 'Ongeldig afzenderadres (Send-As).'],
    GOOGLE_MAIL_REPLY_RECIPIENT_INVALID: ['Не вдалося визначити адресу одержувача у цій гілці листування.', 'Het ontvangeradres in dit gesprek kon niet worden bepaald.'],
    MAIL_RECIPIENT_REQUIRED: ['Вкажіть хоча б одного одержувача.', 'Geef minstens één ontvanger op.'],
    MAIL_BODY_REQUIRED: ['Лист порожній.', 'Het bericht is leeg.'],
    GOOGLE_MAIL_REPLY_INVALID: ['Текст відповіді порожній або ідентифікатор гілки недійсний.', 'De antwoordtekst is leeg of de gespreks-id is ongeldig.'],
    MAIL_TOO_MANY_RECIPIENTS: ['Забагато одержувачів (максимум 50).', 'Te veel ontvangers (maximaal 50).'],
    MAIL_SCHEDULE_TIME_INVALID: ['Час має бути щонайменше за 10 секунд у майбутньому.', 'De tijd moet minstens 10 seconden in de toekomst liggen.'],
    MAIL_SCHEDULE_TOO_FAR: ['Заплановувати можна не далі ніж на рік уперед.', 'Plannen kan maximaal een jaar vooruit.'],
    MAIL_ACCOUNT_NOT_CONNECTED: ['Поштовий обліковий запис Google не підключений або потребує нового входу.', 'Het Google-mailaccount is niet gekoppeld of moet opnieuw worden aangemeld.'],
    GOOGLE_MAIL_ACCOUNT_NOT_CONNECTED: ['Поштовий обліковий запис Google не підключений або потребує нового входу.', 'Het Google-mailaccount is niet gekoppeld of moet opnieuw worden aangemeld.'],
    GOOGLE_MAIL_REPLY_REAUTH_REQUIRED: ['Потрібно повторно підтвердити доступ до поштової скриньки Google.', 'Toegang tot het Google-postvak moet opnieuw worden bevestigd.'],
    GOOGLE_MAIL_REPLY_PERMISSION_REQUIRED: ['Бракує дозволу Google на надсилання листів. Перепідключіть поштову скриньку.', 'Toestemming van Google om berichten te verzenden ontbreekt. Koppel het postvak opnieuw.'],
    GMAIL_SEND_401: ['Сеанс доступу до Gmail завершився. Перепідключіть поштову скриньку.', 'De toegangssessie voor Gmail is verlopen. Koppel het postvak opnieuw.'],
    GMAIL_SEND_403: ['Google відхилив надсилання через брак дозволу. Перепідключіть поштову скриньку з правом надсилання.', 'Google weigerde het verzenden wegens ontbrekende rechten. Koppel het postvak opnieuw met verzendrechten.'],
    GMAIL_SEND_400: ['Сервер Gmail не прийняв формат листа або адресу одержувача.', 'De Gmail-server weigerde de berichtopmaak of het ontvangeradres.'],
    GOOGLE_MAIL_REPLY_REJECTED: ['Сервер Gmail не прийняв відповідь. Перевірте адресу одержувача або вкладення.', 'De Gmail-server heeft het antwoord geweigerd. Controleer het ontvangeradres of de bijlagen.'],
    GOOGLE_MAIL_REPLY_UNCERTAIN: ['Сервер Gmail тимчасово не відповів. Спробуйте повторити надсилання.', 'De Gmail-server reageerde tijdelijk niet. Probeer het opnieuw te verzenden.'],
    GOOGLE_MAIL_THREAD_FAILED: ['Не вдалося завантажити гілку листування з Gmail для формування відповіді.', 'Het gesprek kon niet uit Gmail worden geladen om het antwoord op te bouwen.'],
    GOOGLE_MAIL_REPLY_TOO_LARGE: ['Сумарний розмір вкладень перевищує безпечний ліміт (22 МБ).', 'De totale grootte van de bijlagen overschrijdt de veilige limiet (22 MB).'],
    MAIL_ATTACHMENTS_TOO_LARGE: ['Сумарний розмір вкладень перевищує безпечний ліміт.', 'De totale grootte van de bijlagen overschrijdt de veilige limiet.'],
    SIZE: ['Сумарний розмір нових вкладень перевищує безпечний ліміт відповіді.', 'De totale grootte van de nieuwe bijlagen overschrijdt de veilige limiet voor antwoorden.'],
    RATE_LIMITED: ['Забагато запитів. Зачекайте кілька хвилин.', 'Te veel verzoeken. Wacht enkele minuten.'],
    NETWORK_ERROR: ['Тимчасовий обрив мережевого з’єднання під час надсилання.', 'Tijdelijke netwerkonderbreking tijdens het verzenden.'],
    OWNER_MAIL_SESSION_REQUIRED: ['Сеанс пошти потребує оновлення сторінки або повторного входу.', 'De mailsessie vereist het vernieuwen van de pagina of opnieuw aanmelden.'],
    AI_KEY_MISSING: ['Додайте власний ключ Anthropic: Кабінет → API-платформа → Сховище ключів (призначення «anthropic»).', 'Voeg uw eigen Anthropic-sleutel toe: Kabinet → API-platform → Sleutelkluis (doel "anthropic").'],
    AI_PROVIDER_ERROR: ['Постачальник ШІ не відповів або відхилив запит (перевірте ключ і ліміт).', 'De AI-aanbieder antwoordde niet of weigerde het verzoek (controleer sleutel en limiet).'],
    AI_INVALID: ['Немає що обробляти: перевірте текст.', 'Er is niets te verwerken: controleer de tekst.'],
    AI_TOO_LONG: ['Текст задовгий для ШІ (максимум 20 000 символів).', 'De tekst is te lang voor de AI (maximaal 20 000 tekens).'],
    MAIL_SCHEDULED_NOT_CANCELLABLE: ['Цей лист уже не можна скасувати.', 'Dit bericht kan niet meer worden geannuleerd.'],
    // SEC-002 (g10c-toets-2/-4): nieuwe codes van de server, met uitleg wat de gebruiker kan doen.
    MAIL_BODY_TOO_LARGE: ['Лист завеликий (понад 2 млн знаків). Зменште зображення або додайте його вкладенням.', 'Het bericht is te groot (meer dan 2 miljoen tekens). Verklein de afbeelding of voeg haar toe als bijlage.'],
    ...WACHTRIJ_FOUTEN,
  };
  const hit = map[code];
  return hit ? t(hit[0], hit[1]) : t('Не вдалося виконати дію. Спробуйте ще раз.', 'De actie is niet gelukt. Probeer het opnieuw.');
}

/** SEC-002 (g10c-toets-2): redenen waarom het systeem een gepland bericht niet verstuurde of annuleerde (last_error van de wachtrij). */
const WACHTRIJ_FOUTEN: Record<string, [string, string]> = {
  MAIL_SENDER_NOT_ALLOWED: ['Не надіслано: ваш обліковий запис на момент надсилання не був схвалений (заблоковано або очікує рішення).', 'Niet verzonden: uw account was op het moment van verzenden niet goedgekeurd (geblokkeerd of in afwachting).'],
  MAIL_SENDER_NO_WRITE: ['Не надіслано: у вас тепер лише перегляд пошти — надсилати не можна.', 'Niet verzonden: u hebt nu alleen leesrechten voor post — verzenden kan niet.'],
  MAIL_SENDER_BLOCKED: ['Скасовано: обліковий запис заблоковано адміністратором.', 'Geannuleerd: het account is door de beheerder geblokkeerd.'],
  MAIL_SPACE_DIENST_UIT: ['Не надіслано: пошту в технічному просторі вимкнено.', 'Niet verzonden: post is in de technische ruimte uitgeschakeld.'],
  MAIL_SPACE_BEVROREN: ['Не надіслано: технічний простір пошти заморожено.', 'Niet verzonden: de technische postruimte is bevroren.'],
  MAIL_SPACE_KEUZE_ONTBREEKT: ['Не надіслано: для технічного простору не зроблено вибір даних.', 'Niet verzonden: voor de technische ruimte is geen gegevenskeuze gemaakt.'],
  MAIL_SPACE_GEEN_GEBRUIKER: ['Не надіслано: обліковий запис не знайдено.', 'Niet verzonden: het account is niet gevonden.'],
  MAIL_SPACE_DIENST_ONBEKEND: ['Не надіслано: простір пошти недоступний.', 'Niet verzonden: de postruimte is niet beschikbaar.'],
};
/** Tekst bij een mislukt of geannuleerd gepland bericht; onbekende code → algemene «помилка/fout». */
export function wachtrijFoutTekst(code: string, t: (uk: string, nl: string) => string): string {
  const hit = WACHTRIJ_FOUTEN[String(code || '')];
  return hit ? t(hit[0], hit[1]) : t('помилка', 'fout');
}

const post = async (path: string, context: Context, body: Record<string, unknown>, keepalive = false) =>
  (await api.post(path, { ...context, ...body }, keepalive ? { keepalive: true, achtergrond: true } : undefined)).data;
const base = '/api/owner/mail/compose';

export const saveDraftRemote = (ctx: Context, c: Compose) => post(`${base}/draft/save`, ctx, { ...c }, true);
export const listDraftsRemote = (ctx: Context): Promise<{ drafts: DraftSummary[] }> => post(`${base}/draft/list`, ctx, {});
export const getDraftRemote = (ctx: Context, localId: string): Promise<{ draft: Compose & { syncStatus: string; threadId?: string } }> => post(`${base}/draft/get`, ctx, { localId });
export const deleteDraftRemote = (ctx: Context, localId: string) => post(`${base}/draft/delete`, ctx, { localId }, true);
export const sendRemote = (ctx: Context, c: Compose, requestId: string) => post(`${base}/send`, ctx, { ...c, requestId }, true);
export const scheduleRemote = (ctx: Context, c: Compose, sendAt: number, requestId: string): Promise<{ item: ScheduledItem }> => post(`${base}/schedule`, ctx, { ...c, sendAt, requestId }, true);
export const listScheduledRemote = (ctx: Context): Promise<{ items: ScheduledItem[] }> => post(`${base}/scheduled/list`, ctx, {});
export const cancelScheduledRemote = (ctx: Context, id: string) => post(`${base}/scheduled/cancel`, ctx, { id });

export type AiAction = 'fix' | 'shorten' | 'expand' | 'rephrase' | 'formal' | 'friendly' | 'translate' | 'emoji' | 'structure' | 'smart_format' | 'template' | 'custom';
export const aiTransform = (ctx: Context, body: { action: AiAction; text: string; language?: string; template?: string; instruction?: string }): Promise<{ text: string; html: string }> => post(`${base}/ai/transform`, ctx, body);
export const aiTone = (ctx: Context, text: string, language: Lang): Promise<{ tone: string; formality: number; warmth: number; issues: string[]; suggestion: string }> => post(`${base}/ai/tone`, ctx, { text, language });
export const aiReply = (ctx: Context, body: { messages: Array<{ from?: string; date?: string; html?: string; text?: string }>; instruction?: string; language?: string; tone?: string }): Promise<{ text: string; html: string }> => post(`${base}/ai/reply`, ctx, body);
export const aiSummarize = (ctx: Context, body: { messages: Array<{ from?: string; date?: string; html?: string; text?: string }>; language?: string }): Promise<{ text: string; html: string }> => post(`${base}/ai/summarize`, ctx, body);

/** Voorgestelde tijden voor "later versturen", in de tijdzone van het apparaat. */
export function schedulePresets(now = new Date(), t: (uk: string, nl: string) => string): Array<{ id: string; label: string; at: number }> {
  const at = (d: Date, h: number, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x.getTime(); };
  const plusDays = (n: number) => { const d = new Date(now); d.setDate(d.getDate() + n); return d; };
  const out: Array<{ id: string; label: string; at: number }> = [{ id: '1h', label: t('Через годину', 'Over een uur'), at: now.getTime() + 3600_000 }];
  const evening = at(now, 18);
  if (evening > now.getTime() + 15 * 60_000) out.push({ id: 'evening', label: t('Сьогодні ввечері (18:00)', 'Vanavond (18:00)'), at: evening });
  out.push({ id: 'tomorrow', label: t('Завтра вранці (08:00)', 'Morgen ochtend (08:00)'), at: at(plusDays(1), 8) });
  const monday = plusDays(((8 - now.getDay()) % 7) || 7);
  out.push({ id: 'monday', label: t('У понеділок (08:00)', 'Maandag (08:00)'), at: at(monday, 8) });
  return out;
}
