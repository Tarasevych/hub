// Чисті відкриті помічники для ter-plaatse підпису політики доступу ШІ (WYSIWYS-хеш та тексти помилок).
// Винесено з src/BeheerAiBeleidWeergave.tsx, щоб відкриті модулі src/agenten/ не тягнули статично
// технічну сторінку адмінки (assets/tech/BeheerAiBeleidWeergave) та assets/tech/fouten.
import { canonicalize } from '../../shared/ai-beleid/canoniek';
import type { Policy } from '../../shared/ai-beleid/model';

type Lang = 'uk' | 'nl';
const tr = (lang: Lang, uk: string, nl: string) => (lang === 'uk' ? uk : nl);

const FOUTEN: Record<string, [string, string]> = {
  BELEID_NIET_GESTART: ['Політику ще не встановлено на сервері (перша версія — через SSH).', 'Het beleid is nog niet op de server geïnstalleerd (eerste versie via SSH).'],
  BELEID_KETEN_ONGELDIG: ['Ланцюжок версій пошкоджено — увесь доступ ШІ закрито.', 'De keten van versies is beschadigd — alle AI-toegang is dicht.'],
  GEEN_PASSKEY: ['На сервері немає ключа доступу, яким можна підписувати (Адміністрування → Оновлення).', 'Er is op de server geen passkey om mee te tekenen (Beheer → Updates).'],
  ONTWERP_GEWIJZIGD: ['Чернетка змінилася після підпису — нічого не застосовано.', 'Het ontwerp is na het tekenen gewijzigd — niets toegepast.'],
  VERSIE_VERSCHILT_BELEID: ['Політику вже змінено іншим підписом. Сторінку оновлено — підготуйте зміни ще раз.', 'Het beleid is intussen gewijzigd. Pagina vernieuwd — bereid de wijzigingen opnieuw voor.'],
  ONTWERP_VERLOPEN: ['Чернетка застаріла (понад 15 хв). Підготуйте ще раз.', 'Het ontwerp is verouderd (meer dan 15 min). Bereid het opnieuw voor.'],
  UITDAGING_ONGELDIG: ['Запит застарів або вже використаний. Спробуйте ще раз.', 'Het verzoek is verlopen of al gebruikt. Probeer het opnieuw.'],
  UITDAGING_ANDERS: ['Сервер надіслав інший запит на підпис, ніж ви бачите. Підпис скасовано з міркувань безпеки.', 'De server stuurde een ander tekenverzoek dan u ziet. Tekenen geannuleerd voor de veiligheid.'],
  NotAllowedError: ['Підтвердження ключем доступу скасовано або час вийшов.', 'Passkey-bevestiging geannuleerd of de tijd is verstreken.'],
  PASSKEY_SLEUTEL_ONBEKEND: ['Цей ключ доступу не підтверджено на сервері.', 'Deze passkey is niet bevestigd op de server.'],
  PASSKEY_GEEN_VERIFICATIE: ['Потрібне розблокування (відбиток, обличчя або PIN).', 'Ontgrendeling is vereist (vingerafdruk, gezicht of pincode).'],
  OWNER_REQUIRED: ['Лише власник.', 'Alleen de eigenaar.'],
  ADMIN_SERVICE_REQUIRED: ['Змінювати можна лише на admin.tarasevych.com.', 'Wijzigen kan alleen op admin.tarasevych.com.'],
};

const isTijdelijkeFout = (code: string) => /^HTTP_(50[234]|52\d|530)$/.test(code) || code === 'NETWORK_ERROR';

function tijdelijkeFoutTekst(lang: Lang, code: string): string {
  if (code === 'NETWORK_ERROR') {
    return tr(
      lang,
      'Запит не дійшов до сервера: браузер обірвав зʼєднання, коду відповіді немає. Перевірте мережу — сторінка спробує ще раз сама.',
      'Het verzoek bereikte de server niet: de browser brak de verbinding af, er is geen antwoordcode. Controleer het netwerk — de pagina probeert het vanzelf opnieuw.',
    );
  }
  const n = code.replace('HTTP_', '');
  return tr(
    lang,
    `Проксі відповів кодом ${n}: процес сайту не дав відповіді, тому запит не виконано. Чи сервер перезапускається — сайт не підтверджував (стан розгортання не перевірено). Відкрийте журнал або натисніть «Повторити».`,
    `De proxy antwoordde met code ${n}: het proces van de site gaf geen antwoord, dus het verzoek is niet uitgevoerd. Of de server herstart, is niet bevestigd (de uitrolstand is niet nagekeken). Open het logboek of probeer opnieuw.`,
  );
}

const foutTekst = (lang: Lang, code: string): string => {
  const t = FOUTEN[code] ?? (code.startsWith('ONTWERP_') ? (['Зміна недійсна: ' + code, 'Wijziging ongeldig: ' + code] as [string, string]) : null);
  if (t) return tr(lang, t[0], t[1]);
  if (isTijdelijkeFout(code)) return tijdelijkeFoutTekst(lang, code);
  return tr(lang, 'Помилка: ', 'Fout: ') + (code || tr(lang, 'немає зв’язку', 'geen verbinding'));
};

/** Назва кроку підпису політики доступу ШІ, на якому виникла помилка (A3). */
export const deelFoutTekst = (lang: Lang, deel: 'overzicht' | 'voorstel' | 'ondertekenen', code: string): string => {
  const naam = {
    overzicht: ['Не вдалося завантажити огляд політики', 'Overzicht van het beleid laden mislukt'],
    voorstel: ['Не вдалося підготувати чернетку для підпису', 'Ontwerp voor ondertekening voorbereiden mislukt'],
    ondertekenen: ['Не вдалося підписати зміни', 'Wijzigingen ondertekenen mislukt'],
  }[deel];
  return `${tr(lang, naam[0], naam[1])}: ${foutTekst(lang, code)}`;
};

const b64u = (buf: ArrayBuffer) => {
  let s = '';
  const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = (t: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));

/** Та сама WYSIWYS-формула, що й у deploy/goedkeuring/webauthn-kern.mjs uitdagingVoor('ai-beleid', …). */
export async function verwachteUitdaging(ontwerp: Policy, nonce: string, verloopt: number): Promise<{ hash: string; challenge: string }> {
  const hash = hex(await sha(canonicalize(ontwerp)));
  const challenge = b64u(await sha(['mijn-ruimte-goedkeuring/v1', 'ai-beleid', hash, nonce, String(verloopt)].join('\n')));
  return { hash, challenge };
}
