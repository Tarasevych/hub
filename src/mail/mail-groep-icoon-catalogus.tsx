// Єдиний каталог значків (200+ емодзі + власні логотипи), 1-рядковий вибір кольору LRU (7 свотчів + «+»)
// та уніфіковане відображення значка групи (без усміхненого смайла при порожньому значку, MAILGROEP-002).
// Gedeelde pictogram- en kleurkiezer (7-stalen LRU-rij, eigen logo's en doorzoekbare emojicatalogus).
import { useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Search, X } from 'lucide-react';
import type { MailGroepEigenLogo } from '../../shared/mail-groepering';

export const STANDAARD_GROEP_KLEUREN: readonly string[] = [
  '#2563eb',
  '#0d9488',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#16a34a',
  '#475569',
];

export type EmojiCategorie = {
  id: string;
  labelUk: string;
  labelNl: string;
  iconen: readonly { teken: string; tags: string }[];
};

export const EMOJI_CATALOGUS: readonly EmojiCategorie[] = [
  {
    id: 'auto',
    labelUk: 'Авто й транспорт',
    labelNl: 'Auto en vervoer',
    iconen: [
      { teken: '🚗', tags: 'авто машина car auto' },
      { teken: '🚙', tags: 'джип позашляховик suv' },
      { teken: '🚕', tags: 'таксі taxi' },
      { teken: '🚌', tags: 'автобус bus' },
      { teken: '🚐', tags: 'мікроавтобус van' },
      { teken: '🚚', tags: 'вантажівка доставка truck' },
      { teken: '🚛', tags: 'фура логістика' },
      { teken: '🚜', tags: 'трактор' },
      { teken: '🏎️', tags: 'спорт авто' },
      { teken: '🏍️', tags: 'мотоцикл moto' },
      { teken: '🚲', tags: 'велосипед bike' },
      { teken: '🛴', tags: 'самокат' },
      { teken: '⛽', tags: 'пальне бензин заправка fuel' },
      { teken: '🔌', tags: 'електро зарядка ev' },
      { teken: '🔋', tags: 'батарея акумулятор' },
      { teken: '🛞', tags: 'колесо шина' },
      { teken: '🔧', tags: 'ремонт сервіс сто wrench' },
      { teken: '🛠️', tags: 'інструменти техогляд' },
      { teken: '🔩', tags: 'запчастини' },
      { teken: '🧰', tags: 'майстерня' },
      { teken: '🅿️', tags: 'паркінг parking' },
      { teken: '🚦', tags: 'світлофор штраф' },
      { teken: '🚧', tags: 'дорога ремонт' },
      { teken: '🛡️', tags: 'страхування захист shield verzekering' },
      { teken: '🚨', tags: 'дтп аварія сигнал' },
      { teken: '🔑', tags: 'ключ ключі key' },
      { teken: '🚆', tags: 'потяг залізниця train' },
      { teken: '🚇', tags: 'метро metro' },
      { teken: '🚢', tags: 'корабель пором' },
      { teken: '🚁', tags: 'гелікоптер' },
    ],
  },
  {
    id: 'docs',
    labelUk: 'Документи й фінанси',
    labelNl: 'Documenten en financiën',
    iconen: [
      { teken: '📄', tags: 'документ файл поліс doc document' },
      { teken: '📃', tags: 'сторінка договір' },
      { teken: '📑', tags: 'закладки документи' },
      { teken: '🧾', tags: 'чек рахунок квитанція factuur receipt' },
      { teken: '📋', tags: 'список бланк' },
      { teken: '📝', tags: 'нотатка заява' },
      { teken: '📁', tags: 'тека папка folder' },
      { teken: '📂', tags: 'відкрита тека' },
      { teken: '🗂️', tags: 'архів каталог' },
      { teken: '🗄️', tags: 'шафа сховище' },
      { teken: '📊', tags: 'звіт графік аналітика' },
      { teken: '📈', tags: 'ріст дохід прибуток' },
      { teken: '📉', tags: 'витрати спад' },
      { teken: '💶', tags: 'євро гроші euro geld' },
      { teken: '💵', tags: 'долар гроші' },
      { teken: '💷', tags: 'фунт валюта' },
      { teken: '💰', tags: 'бюджет гроші фінанси' },
      { teken: '💳', tags: 'картка оплата банк card' },
      { teken: '🏦', tags: 'банк кредити bank' },
      { teken: '💸', tags: 'платіж переказ' },
      { teken: '🪙', tags: 'монета кешбек' },
      { teken: '🧮', tags: 'податки бухгалтерія' },
      { teken: '⚖️', tags: 'право суд юрист legal' },
      { teken: '🖊️', tags: 'підпис ручка' },
      { teken: '🔏', tags: 'захищений документ' },
      { teken: '📌', tags: 'закріплено важливо' },
      { teken: '📎', tags: 'вкладення скріпка bijlage' },
      { teken: '🗞️', tags: 'преса новини' },
      { teken: '🏷️', tags: 'мітка тег ярлик label' },
      { teken: '📚', tags: 'довідник архів книги' },
    ],
  },
  {
    id: 'work',
    labelUk: 'Робота й проєкти',
    labelNl: 'Werk en projecten',
    iconen: [
      { teken: '💼', tags: 'робота бізнес портфель work werk' },
      { teken: '🏢', tags: 'офіс компанія' },
      { teken: '🏭', tags: 'виробництво завод' },
      { teken: '💻', tags: 'ноутбук комп’ютер розробка' },
      { teken: '🖥️', tags: 'монітор сервер' },
      { teken: '⌨️', tags: 'клавіатура код' },
      { teken: '📱', tags: 'телефон смартфон' },
      { teken: '🖨️', tags: 'друк принтер' },
      { teken: '⚙️', tags: 'налаштування система' },
      { teken: '🧪', tags: 'тести перевірка' },
      { teken: '🔬', tags: 'дослідження аналіз' },
      { teken: '🧩', tags: 'модуль інтеграція' },
      { teken: '🚀', tags: 'запуск реліз старт' },
      { teken: '🎯', tags: 'ціль завдання фокус' },
      { teken: '🏆', tags: 'перемога результат' },
      { teken: '🤝', tags: 'партнери клієнти угода' },
      { teken: '👔', tags: 'зустріч ділове' },
      { teken: '🎓', tags: 'навчання курси диплом' },
      { teken: '🧠', tags: 'ідеї ші ai' },
      { teken: '💡', tags: 'ідея підказка' },
      { teken: '📐', tags: 'креслення план' },
      { teken: '🏗️', tags: 'будівництво' },
      { teken: '📦', tags: 'посилка товар замовлення pakket' },
      { teken: '🛍️', tags: 'покупки магазин' },
      { teken: '🛒', tags: 'кошик замовлення' },
      { teken: '🧾', tags: 'рахунок фактура' },
      { teken: '🗓️', tags: 'календар план дата' },
      { teken: '⏱️', tags: 'таймер дедлайн' },
      { teken: '🔐', tags: 'безпека доступ пароль' },
      { teken: '🌐', tags: 'сайт домен інтернет' },
    ],
  },
  {
    id: 'home',
    labelUk: 'Дім і побут',
    labelNl: 'Thuis en wonen',
    iconen: [
      { teken: '🏠', tags: 'дім будинок житло home thuis' },
      { teken: '🏡', tags: 'будинок сад' },
      { teken: '🏢', tags: 'квартира жк' },
      { teken: '🛏️', tags: 'меблі спальня' },
      { teken: '🛋️', tags: 'вітальня інтер’єр' },
      { teken: '🚿', tags: 'вода сантехніка' },
      { teken: '⚡', tags: 'електрика світло комуналка' },
      { teken: '🔥', tags: 'газ опалення тепло' },
      { teken: '❄️', tags: 'кондиціонер холодильник' },
      { teken: '🌡️', tags: 'термостат температура' },
      { teken: '📶', tags: 'інтернет роутер wifi' },
      { teken: '🧹', tags: 'прибирання' },
      { teken: '🧺', tags: 'прання' },
      { teken: '🪴', tags: 'рослини квіти' },
      { teken: '🔨', tags: 'ремонт молоток' },
      { teken: '🪛', tags: 'викрутка монтаж' },
      { teken: '🏥', tags: 'лікарня здоров’я страховка' },
      { teken: '🩺', tags: 'лікар візит' },
      { teken: '💊', tags: 'аптека ліки' },
      { teken: '🦷', tags: 'стоматолог' },
      { teken: '🍎', tags: 'продукти їжа' },
      { teken: '☕', tags: 'кава кафе' },
      { teken: '🍽️', tags: 'ресторан вечеря' },
      { teken: '👶', tags: 'дитина школа' },
      { teken: '🐶', tags: 'собака ветеринар' },
      { teken: '🐱', tags: 'кіт тварини' },
      { teken: '🎁', tags: 'подарунок свято' },
      { teken: '🎉', tags: 'подія святкування' },
      { teken: '🔐', tags: 'охорона сигналізація' },
      { teken: '🛋️', tags: 'оренда' },
    ],
  },
  {
    id: 'travel',
    labelUk: 'Подорожі',
    labelNl: 'Reizen',
    iconen: [
      { teken: '✈️', tags: 'літак рейс авіа flight' },
      { teken: '🛫', tags: 'виліт' },
      { teken: '🛬', tags: 'приліт' },
      { teken: '🧳', tags: 'валіза багаж' },
      { teken: '🛂', tags: 'паспорт віза кордон' },
      { teken: '🏨', tags: 'готель бронювання hotel' },
      { teken: '🏕️', tags: 'кемпінг природа' },
      { teken: '🗺️', tags: 'мапа маршрут' },
      { teken: '📍', tags: 'локація адреса' },
      { teken: '🧭', tags: 'напрямок навігація' },
      { teken: '🏖️', tags: 'пляж відпустка море' },
      { teken: '🏔️', tags: 'гори похід' },
      { teken: '🎡', tags: 'розваги екскурсія' },
      { teken: '🎫', tags: 'квиток білет ticket' },
      { teken: '🎟️', tags: 'подія концерт' },
      { teken: '🗽', tags: 'світ подорож' },
      { teken: '🌍', tags: 'європа світ' },
      { teken: '🇺🇦', tags: 'україна ua' },
      { teken: '🇧🇪', tags: 'бельгія be' },
      { teken: '🇳🇱', tags: 'нідерланди nl' },
      { teken: '🇵🇱', tags: 'польща pl' },
      { teken: '🇩🇪', tags: 'німеччина de' },
      { teken: '🇫🇷', tags: 'франція fr' },
      { teken: '🇬🇧', tags: 'британія uk' },
      { teken: '🇺🇸', tags: 'сша us' },
    ],
  },
  {
    id: 'people',
    labelUk: 'Спілкування й люди',
    labelNl: 'Contacten en mensen',
    iconen: [
      { teken: '📬', tags: 'пошта скринька mail' },
      { teken: '📧', tags: 'лист email' },
      { teken: '✉️', tags: 'конверт повідомлення' },
      { teken: '📨', tags: 'вхідні' },
      { teken: '📩', tags: 'запит лист' },
      { teken: '💬', tags: 'чат коментар' },
      { teken: '🗣️', tags: 'розмова переговори' },
      { teken: '📞', tags: 'дзвінок телефон' },
      { teken: '🔔', tags: 'сповіщення нагадування bell' },
      { teken: '🔕', tags: 'тиша без звуку' },
      { teken: '📣', tags: 'розсилка оголошення' },
      { teken: '👥', tags: 'група команда люди' },
      { teken: '👤', tags: 'особа контакт' },
      { teken: '👨‍👩‍👧', tags: 'сім’я родина' },
      { teken: '🧑‍💼', tags: 'брокер менеджер' },
      { teken: '🧑‍🔧', tags: 'майстер сервіс' },
      { teken: '🧑‍⚕️', tags: 'лікар медик' },
      { teken: '🧑‍⚖️', tags: 'юрист нотаріус' },
      { teken: '🙋', tags: 'питання звернення' },
      { teken: '👍', tags: 'ок схвалено' },
      { teken: '❤️', tags: 'важливе близькі' },
      { teken: '🙏', tags: 'подяка' },
      { teken: '👋', tags: 'привітання' },
      { teken: '📢', tags: 'новини канал' },
      { teken: '💌', tags: 'особисте' },
    ],
  },
  {
    id: 'status',
    labelUk: 'Статуси й знаки',
    labelNl: 'Status en tekens',
    iconen: [
      { teken: '⭐', tags: 'зірка улюблене важливе star' },
      { teken: '🌟', tags: 'топ пріоритет' },
      { teken: '🔥', tags: 'терміново гаряче' },
      { teken: '⚠️', tags: 'увага попередження' },
      { teken: '❗', tags: 'важливо негайно' },
      { teken: '❓', tags: 'питання уточнити' },
      { teken: '✅', tags: 'готово виконано' },
      { teken: '☑️', tags: 'перевірено' },
      { teken: '⏳', tags: 'очікування в процесі' },
      { teken: '⌛', tags: 'строк завершено' },
      { teken: '🔄', tags: 'оновлення повтор' },
      { teken: '🆕', tags: 'нове' },
      { teken: '🔒', tags: 'приватне закрито' },
      { teken: '🔓', tags: 'відкрито' },
      { teken: '🚩', tags: 'прапорець увага' },
      { teken: '🏁', tags: 'фініш завершення' },
      { teken: '🔵', tags: 'синій маркер' },
      { teken: '🟢', tags: 'зелений маркер' },
      { teken: '🟡', tags: 'жовтий маркер' },
      { teken: '🟠', tags: 'помаранчевий маркер' },
      { teken: '🔴', tags: 'червоний маркер' },
      { teken: '🟣', tags: 'фіолетовий маркер' },
      { teken: '⚫', tags: 'чорний маркер' },
      { teken: '⚪', tags: 'білий маркер' },
      { teken: '💎', tags: 'преміум цінне' },
    ],
  },
  {
    id: 'hobby',
    labelUk: 'Природа й хобі',
    labelNl: "Natuur en hobby's",
    iconen: [
      { teken: '🎵', tags: 'музика звук' },
      { teken: '🎬', tags: 'кіно відео' },
      { teken: '📷', tags: 'фото камера' },
      { teken: '🎨', tags: 'дизайн мистецтво' },
      { teken: '🎮', tags: 'ігри розваги' },
      { teken: '⚽', tags: 'футбол спорт' },
      { teken: '🏀', tags: 'баскетбол спорт' },
      { teken: '🏋️', tags: 'тренування зал' },
      { teken: '🚴', tags: 'вело спорт' },
      { teken: '🌿', tags: 'еко природа' },
      { teken: '🌻', tags: 'квітка літо' },
      { teken: '🌲', tags: 'ліс дерево' },
      { teken: '☀️', tags: 'сонце погода' },
      { teken: '🌙', tags: 'ніч спокій' },
      { teken: '🌧️', tags: 'дощ' },
      { teken: '🌈', tags: 'веселка колір' },
      { teken: '🌊', tags: 'хвиля вода' },
      { teken: '📖', tags: 'книга читання' },
      { teken: '🎧', tags: 'подкаст аудіо' },
      { teken: '🔭', tags: 'наука космос' },
      { teken: '🎲', tags: 'настільні ігри' },
      { teken: '🏆', tags: 'кубок' },
      { teken: '🥇', tags: 'перше місце' },
      { teken: '🧘', tags: 'відпочинок спокій' },
      { teken: '🕯️', tags: 'затишок' },
    ],
  },
];

export const POPULAIRE_STANDAARD_ICONEN: readonly string[] = [
  '🚗', '🛡️', '📄', '💼', '🏠', '💶', '🧾', '📦', '⭐', '🔔', '✈️', '🔧',
];

export function voegRecenteKleurLru(huidige: readonly string[], kleur: string): string[] {
  const schoon = String(kleur || '').trim().toLowerCase();
  const basis = huidige.length
    ? huidige.map((c) => String(c || '').trim().toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c))
    : [...STANDAARD_GROEP_KLEUREN];
  if (!/^#[0-9a-f]{6}$/.test(schoon)) return basis.slice(0, 7);
  const zonder = basis.filter((c) => c !== schoon);
  return [schoon, ...zonder].slice(0, 7);
}

export async function leesEigenLogoBestand(file: File): Promise<MailGroepEigenLogo | null> {
  if (!file || !/^image\/(png|jpeg|webp|svg\+xml)$/i.test(file.type)) return null;
  if (file.size <= 0 || file.size > 4 * 1024 * 1024) return null;

  const id = `logo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const naam = (file.name || 'Logo').replace(/\.[a-z0-9]+$/i, '').slice(0, 48) || 'Logo';

  const readAsDataUrl = () =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('LOGO_LEES_FOUT'));
      reader.readAsDataURL(file);
    });

  const ruw = await readAsDataUrl();
  if (/^data:image\/svg\+xml;base64,/i.test(ruw) && ruw.length <= 85_000) {
    return { id, naam, dataUrl: ruw };
  }
  if (/^data:image\/(png|jpeg|webp);base64,/i.test(ruw) && ruw.length <= 64_000) {
    return { id, naam, dataUrl: ruw };
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return ruw.length <= 88_000 && /^data:image\/(png|jpeg|webp|svg\+xml);base64,/i.test(ruw)
      ? { id, naam, dataUrl: ruw }
      : null;
  }

  // Зменшуємо растровий логотип до 64×64 PNG, щоб синхронізувати між пристроями без роздування стану.
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('LOGO_AFBEELDING_FOUT'));
    img.src = ruw;
  });
  const canvas = document.createElement('canvas');
  const max = 64;
  const schaal = Math.min(1, max / Math.max(img.width || max, img.height || max));
  canvas.width = Math.max(16, Math.round((img.width || max) * schaal));
  canvas.height = Math.max(16, Math.round((img.height || max) * schaal));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const verkleind = canvas.toDataURL('image/png');
  if (verkleind.length > 88_000) return null;
  return { id, naam, dataUrl: verkleind };
}

export function GroepIcoonWeergave({
  icoon,
  kleur,
  eigenLogos = [],
  maat = 16,
  taal = 'uk',
  toonStipAlsLeeg = true,
}: {
  icoon?: string;
  kleur?: string;
  eigenLogos?: readonly MailGroepEigenLogo[];
  maat?: number;
  taal?: 'uk' | 'nl';
  toonStipAlsLeeg?: boolean;
}) {
  const schoon = String(icoon || '').trim();
  const nl = taal === 'nl';
  if (!schoon) {
    if (!toonStipAlsLeeg) return null;
    return (
      <span
        className="mail-groep-kleur-stip"
        style={{ backgroundColor: kleur || '#2563eb' }}
        title={nl ? 'Groepskleur' : 'Колір групи'}
        aria-hidden="true"
      />
    );
  }
  if (schoon.startsWith('eigen:')) {
    const logoId = schoon.slice(6);
    const gevonden = eigenLogos.find((l) => l.id === logoId);
    if (gevonden) {
      return (
        <img
          src={gevonden.dataUrl}
          alt={gevonden.naam}
          className="mail-groep-eigen-logo"
          style={{ width: maat, height: maat }}
        />
      );
    }
    if (!toonStipAlsLeeg) return null;
    return (
      <span
        className="mail-groep-kleur-stip"
        style={{ backgroundColor: kleur || '#2563eb' }}
        title={nl ? 'Groepskleur' : 'Колір групи'}
        aria-hidden="true"
      />
    );
  }
  return (
    <span className="mail-groep-icoon-teken" style={{ fontSize: Math.max(13, maat - 1) }} aria-hidden="true">
      {schoon}
    </span>
  );
}

export function MailGroepKleurKiezer({
  taal,
  kleur,
  recenteKleuren,
  opKies,
}: {
  taal: 'uk' | 'nl';
  kleur: string;
  recenteKleuren: readonly string[];
  opKies: (nieuweKleur: string) => void;
}) {
  const nl = taal === 'nl';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const swatchLijst = useMemo(() => {
    const bron = recenteKleuren.length ? recenteKleuren : STANDAARD_GROEP_KLEUREN;
    const norm = kleur.toLowerCase();
    const uniek = [...new Set(bron.map((c) => c.toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c)))];
    if (/^#[0-9a-f]{6}$/.test(norm) && !uniek.includes(norm)) {
      return [norm, ...uniek].slice(0, 7);
    }
    for (const st of STANDAARD_GROEP_KLEUREN) {
      if (uniek.length >= 7) break;
      if (!uniek.includes(st)) uniek.push(st);
    }
    return uniek.slice(0, 7);
  }, [kleur, recenteKleuren]);

  return (
    <div className="mail-groep-kleur-rij-lru" role="radiogroup" aria-label={nl ? 'Groepskleur' : 'Колір групи'}>
      {swatchLijst.map((hex) => {
        const actief = hex === kleur.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            role="radio"
            aria-checked={actief}
            aria-label={hex}
            title={hex}
            className={actief ? 'mail-groep-kleur-knop active' : 'mail-groep-kleur-knop'}
            style={{ backgroundColor: hex }}
            onClick={() => opKies(hex)}
          />
        );
      })}
      <button
        type="button"
        className="mail-groep-kleur-plus"
        title={nl ? 'Elke eigen kleur kiezen' : 'Обрати будь-який свій колір'}
        aria-label={nl ? 'Elke eigen kleur kiezen' : 'Обрати будь-який свій колір'}
        onClick={() => inputRef.current?.click()}
      >
        <Plus size={13} aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        type="color"
        className="mail-groep-kleur-input-verborgen"
        value={/^#[0-9a-f]{6}$/i.test(kleur) ? kleur : '#2563eb'}
        aria-label={nl ? 'Eigen kleurkiezer' : 'Палітра власного кольору'}
        onChange={(e) => opKies(e.target.value.toLowerCase())}
      />
    </div>
  );
}

export function MailGroepIcoonKiezer({
  taal,
  icoon,
  kleur,
  recenteIconen,
  populaireIconen,
  eigenLogos,
  opKies,
  opUploadEigenLogo,
  compact = false,
}: {
  taal: 'uk' | 'nl';
  icoon: string;
  kleur: string;
  recenteIconen: readonly string[];
  populaireIconen: Readonly<Record<string, number>>;
  eigenLogos: readonly MailGroepEigenLogo[];
  opKies: (nieuwIcoon: string) => void;
  opUploadEigenLogo: (logo: MailGroepEigenLogo) => void;
  compact?: boolean;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [zoek, setZoek] = useState('');
  const [actieveCat, setActieveCat] = useState('alle');
  const [uitgeklapt, setUitgeklapt] = useState(!compact);
  const [uploadFout, setUploadFout] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const populaireLijst = useMemo(() => {
    const gesorteerd = Object.entries(populaireIconen)
      .filter(([k, n]) => Boolean(k) && n > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
    return [...new Set([...gesorteerd, ...POPULAIRE_STANDAARD_ICONEN])].slice(0, 12);
  }, [populaireIconen]);

  const gefilterdeCategorieen = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    return EMOJI_CATALOGUS
      .filter((cat) => actieveCat === 'alle' || cat.id === actieveCat)
      .map((cat) => ({
        ...cat,
        iconen: q
          ? cat.iconen.filter((it) => it.teken.includes(q) || it.tags.toLowerCase().includes(q))
          : cat.iconen,
      }))
      .filter((cat) => cat.iconen.length > 0);
  }, [zoek, actieveCat]);

  const handelUpload = async (file: File | undefined) => {
    setUploadFout('');
    if (!file) return;
    try {
      const logo = await leesEigenLogoBestand(file);
      if (!logo) {
        setUploadFout(t('Підтримуються PNG, JPEG, WebP або SVG (до 4 МБ).', 'Ondersteund: PNG, JPEG, WebP of SVG (max 4 MB).'));
        return;
      }
      opUploadEigenLogo(logo);
      opKies(`eigen:${logo.id}`);
    } catch {
      setUploadFout(t('Не вдалося завантажити логотип.', 'Kon logo niet laden.'));
    }
  };

  return (
    <div className="mail-icoon-kiezer">
      <div className="mail-icoon-actie-strook">
        <button
          type="button"
          className={!icoon ? 'mail-icoon-geen active' : 'mail-icoon-geen'}
          title={t('Без значка (показувати лише колір групи)', 'Zonder pictogram (alleen groepskleur)')}
          onClick={() => opKies('')}
        >
          <span>Ø</span>
          <small>{t('Без значка', 'Geen')}</small>
        </button>
        <button
          type="button"
          className="mail-icoon-upload-knop"
          onClick={() => fileRef.current?.click()}
        >
          <ImagePlus size={14} aria-hidden="true" />
          <span>{t('Свій логотип', 'Eigen logo')}</span>
        </button>
        {compact && (
          <button
            type="button"
            className="mail-icoon-meer-knop"
            onClick={() => setUitgeklapt((v) => !v)}
          >
            <span>{uitgeklapt ? t('Згорнути список', 'Lijst inklappen') : t('Усі значки (200+)', 'Alle pictogrammen (200+)')}</span>
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="mail-groep-kleur-input-verborgen"
          onChange={(e) => {
            void handelUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {uploadFout && <small className="mail-icoon-fout" role="alert">{uploadFout}</small>}

      {eigenLogos.length > 0 && (
        <div className="mail-icoon-sectie">
          <span className="mail-icoon-sectie-kop">{t('Власні логотипи', "Eigen logo's")}</span>
          <div className="mail-icoon-strip">
            {eigenLogos.map((logo) => {
              const refKey = `eigen:${logo.id}`;
              return (
                <button
                  key={logo.id}
                  type="button"
                  title={logo.naam}
                  className={icoon === refKey ? 'mail-icoon-cel active' : 'mail-icoon-cel'}
                  onClick={() => opKies(refKey)}
                >
                  <img src={logo.dataUrl} alt={logo.naam} className="mail-groep-eigen-logo" style={{ width: 20, height: 20 }} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {recenteIconen.length > 0 && (
        <div className="mail-icoon-sectie">
          <span className="mail-icoon-sectie-kop">{t('Останні', 'Recent')}</span>
          <div className="mail-icoon-strip">
            {recenteIconen.slice(0, 12).map((ic) => (
              <button
                key={`rec:${ic}`}
                type="button"
                className={icoon === ic ? 'mail-icoon-cel active' : 'mail-icoon-cel'}
                onClick={() => opKies(ic)}
              >
                <GroepIcoonWeergave icoon={ic} kleur={kleur} eigenLogos={eigenLogos} maat={18} taal={taal} toonStipAlsLeeg={false} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mail-icoon-sectie">
        <span className="mail-icoon-sectie-kop">{t('Популярні', 'Populair')}</span>
        <div className="mail-icoon-strip">
          {populaireLijst.map((ic) => (
            <button
              key={`pop:${ic}`}
              type="button"
              className={icoon === ic ? 'mail-icoon-cel active' : 'mail-icoon-cel'}
              onClick={() => opKies(ic)}
            >
              <GroepIcoonWeergave icoon={ic} kleur={kleur} eigenLogos={eigenLogos} maat={18} taal={taal} toonStipAlsLeeg={false} />
            </button>
          ))}
        </div>
      </div>

      {uitgeklapt && (
        <div className="mail-icoon-catalogus">
          <div className="mail-icoon-zoek">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={zoek}
              onChange={(e) => setZoek(e.target.value)}
              placeholder={t('Пошук значка (авто, дім, рахунок…)', 'Pictogram zoeken (auto, huis, factuur…)')}
              aria-label={t('Пошук значка', 'Pictogram zoeken')}
            />
            {zoek && (
              <button type="button" className="mail-icoon-zoek-wis" onClick={() => setZoek('')} aria-label={t('Очистити', 'Wissen')}>
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="mail-icoon-cats" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={actieveCat === 'alle'}
              className={actieveCat === 'alle' ? 'active' : ''}
              onClick={() => setActieveCat('alle')}
            >
              {t('Усі', 'Alle')}
            </button>
            {EMOJI_CATALOGUS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={actieveCat === cat.id}
                className={actieveCat === cat.id ? 'active' : ''}
                onClick={() => setActieveCat(cat.id)}
              >
                {nl ? cat.labelNl : cat.labelUk}
              </button>
            ))}
          </div>
          <div className="mail-icoon-grid-scroll">
            {gefilterdeCategorieen.map((cat) => (
              <div key={cat.id} className="mail-icoon-cat-blok">
                <small>{nl ? cat.labelNl : cat.labelUk}</small>
                <div className="mail-icoon-grid">
                  {cat.iconen.map((it, idx) => (
                    <button
                      key={`${cat.id}:${idx}:${it.teken}`}
                      type="button"
                      title={it.tags.split(' ')[0]}
                      className={icoon === it.teken ? 'mail-icoon-cel active' : 'mail-icoon-cel'}
                      onClick={() => opKies(it.teken)}
                    >
                      {it.teken}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!gefilterdeCategorieen.length && (
              <p className="mail-icoon-leeg">{t('За цим запитом значків не знайдено.', 'Geen pictogrammen gevonden.')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
