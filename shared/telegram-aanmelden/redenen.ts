// Справжні причини, чому спосіб підтвердження недоступний, і що робити далі (uk/nl). Чиста логіка без бази даних:
// сервер (backend/telegram-aanmelden/beleid-poort.ts) повертає лише коди, а відображення будує тексти звідси.
import type { Methode } from './beleid';
import type { Taal } from './model';

export const REDEN_CODES = [
  'PASSKEY_GEEN_SLEUTEL', 'PASSKEY_CONTROLE_MISLUKT',
  'TELEGRAM_NIET_GEKOPPELD', 'TELEGRAM_UIT', 'TELEGRAM_STORING', 'TELEGRAM_GESLOTEN',
  'CODE_NIET_INGESTELD', 'CODE_PAUZE',
  'APPARAAT_NIET_BESCHIKBAAR',
] as const;
export type RedenCode = typeof REDEN_CODES[number];
/** inEis: de handeling vraagt deze methode; vanGebruiker: de eis is door de gebruiker zelf ingesteld (dan hoort er een link om dat te wijzigen). */
export type Reden = { methode: Methode; code: RedenCode; inEis?: boolean };
export const WIJZIG_LINK = 'https://id.tarasevych.com/aanmeldmethoden';

type T2 = [string, string];
export const REDEN_TEKSTEN: Record<RedenCode, { wat: T2; stap: T2 }> = {
  PASSKEY_GEEN_SLEUTEL: {
    wat: ['У вашому обліковому записі не знайдено ключа доступу, прив’язаного до tarasevych.com.', 'In uw account is geen toegangssleutel voor tarasevych.com gevonden.'],
    stap: ['Додайте ключ доступу в «Способах входу та ключах» або підтвердьте іншим способом.', 'Voeg een toegangssleutel toe bij «Aanmeldmethoden en sleutels» of bevestig op een andere manier.'],
  },
  PASSKEY_CONTROLE_MISLUKT: {
    wat: ['Сервер не зміг перевірити ваші ключі доступу (тимчасова помилка читання). Це не означає, що ключа немає.', 'De server kon uw toegangssleutels niet controleren (tijdelijke leesfout). Dat betekent niet dat u geen sleutel heeft.'],
    stap: ['Оновіть сторінку й спробуйте ще раз за хвилину. Якщо повторюється — повідомте адміністратора з кодом PASSKEY_CONTROLE_MISLUKT.', 'Vernieuw de pagina en probeer over een minuut opnieuw. Blijft het gebeuren: meld de beheerder met code PASSKEY_CONTROLE_MISLUKT.'],
  },
  TELEGRAM_NIET_GEKOPPELD: {
    wat: ['Telegram не прив’язано або в прив’язки немає права «підтверджувати».', 'Telegram is niet gekoppeld of de koppeling heeft het recht «bevestigen» niet.'],
    stap: ['Прив’яжіть Telegram у «Способах входу» і дайте право підтверджувати.', 'Koppel Telegram bij «Aanmeldmethoden» en geef het recht om te bevestigen.'],
  },
  TELEGRAM_UIT: {
    wat: ['Підтвердження через Telegram вимкнено в налаштуваннях сайту.', 'Bevestigen via Telegram staat uit in de siteinstellingen.'],
    stap: ['Скористайтеся іншим способом або попросіть адміністратора ввімкнути Telegram.', 'Gebruik een andere manier of vraag de beheerder Telegram in te schakelen.'],
  },
  TELEGRAM_STORING: {
    wat: ['Служба Telegram зараз у збої.', 'De Telegram-dienst heeft nu een storing.'],
    stap: ['Зачекайте кілька хвилин або підтвердьте іншим способом.', 'Wacht enkele minuten of bevestig op een andere manier.'],
  },
  TELEGRAM_GESLOTEN: {
    wat: ['Підтвердження через Telegram закрито з міркувань безпеки (забагато хибних кодів або код побачено в чаті).', 'Bevestigen via Telegram is om veiligheidsredenen gesloten (te veel foute codes of code in de chat gezien).'],
    stap: ['Увійдіть із ключем доступу, щоб знову відкрити його, або скористайтеся іншим способом.', 'Meld u aan met een toegangssleutel om het te heropenen of gebruik een andere manier.'],
  },
  CODE_NIET_INGESTELD: {
    wat: ['Таємний код не встановлено або він вимкнений.', 'Er is geen geheime code ingesteld of hij staat uit.'],
    stap: ['Встановіть таємний код у «Способах входу» або підтвердьте іншим способом.', 'Stel een geheime code in bij «Aanmeldmethoden» of bevestig op een andere manier.'],
  },
  CODE_PAUZE: {
    wat: ['Таємний код тимчасово призупинено після хибних спроб.', 'De geheime code is tijdelijk gepauzeerd na foute pogingen.'],
    stap: ['Зачекайте до кінця паузи або підтвердьте іншим способом.', 'Wacht tot de pauze voorbij is of bevestig op een andere manier.'],
  },
  APPARAAT_NIET_BESCHIKBAAR: {
    wat: ['Немає іншого пристрою з відкритим сеансом, який міг би підтвердити.', 'Er is geen ander apparaat met een open sessie dat kan bevestigen.'],
    stap: ['Увійдіть на другому пристрої або підтвердьте іншим способом.', 'Meld u op een tweede apparaat aan of bevestig op een andere manier.'],
  },
};

export function isReden(v: unknown): v is Reden {
  return !!v && typeof v === 'object' && typeof (v as Reden).methode === 'string' && (REDEN_CODES as readonly string[]).includes((v as Reden).code);
}

/**
 * Один зрозумілий текст: КОЖЕН недоступний спосіб — чому він недоступний і що зробити; для способів, які вимагає сама дія,
 * окремо сказано, що їх можна змінити, і дано посилання. Нічого не ховається мовчки.
 */
export function redenenTekst(redenen: readonly Reden[], taal: Taal, opties: { vanGebruiker?: boolean } = {}): string {
  const i = taal === 'nl' ? 1 : 0;
  const naam = (m: Methode) => (taal === 'nl' ? { telegram: 'Telegram', passkey: 'toegangssleutel', code: 'geheime code', apparaat: 'ander apparaat' } : { telegram: 'Telegram', passkey: 'ключ доступу', code: 'таємний код', apparaat: 'інший пристрій' })[m];
  const uniek = redenen.filter((r, n) => redenen.findIndex((x) => x.code === r.code && x.methode === r.methode) === n);
  const deel = (r: Reden) => `${naam(r.methode)}${r.inEis ? (taal === 'nl' ? ' (vereist)' : ' (потрібен)') : ''}: ${REDEN_TEKSTEN[r.code].wat[i]} ${REDEN_TEKSTEN[r.code].stap[i]} [${r.code}]`;
  const vereist = uniek.some((r) => r.inEis);
  const slot = vereist && opties.vanGebruiker
    ? (taal === 'nl' ? ` Deze vereiste heeft u zelf ingesteld; wijzigen kan hier: ${WIJZIG_LINK}` : ` Цю вимогу задали ви самі; змінити її можна тут: ${WIJZIG_LINK}`)
    : vereist ? (taal === 'nl' ? ` Deze vereiste is door de beheerder ingesteld; kies een andere beschikbare manier of neem contact op met de beheerder. Instellingen: ${WIJZIG_LINK}` : ` Цю вимогу задав адміністратор; оберіть інший доступний спосіб або зверніться до адміністратора. Налаштування: ${WIJZIG_LINK}`) : '';
  return uniek.map(deel).join(' ') + slot;
}
