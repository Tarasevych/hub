// Оформлення сторінки облікового запису (завдання IDENTITY-002): один екран для тринадцяти базових сторінок категорії «ідентичність».
// Перелік відповідає 13 основним вкладкам у shared/menu-model.ts і public/canonical-service.js; «netwerken» обслуговує SocialOverzicht, а «domeinen» вмикається динамічно прапорцем eigen-domeinen-v1 у VerenigdDienstApp.tsx.
export type IdentiteitTab =
  | 'personalization' | 'menu' | 'themes' | 'languages' | 'widgets' | 'melding' | 'sharing'
  | 'identity' | 'account' | 'sessions' | 'methods' | 'security' | 'recovery';

export type IdentiteitTabTitel = { id: IdentiteitTab; uk: string; nl: string };

export const IDENTITEIT_TABS: readonly IdentiteitTabTitel[] = [
  { id: 'personalization', uk: 'Персоналізація', nl: 'Personalisatie' },
  { id: 'menu', uk: 'Меню', nl: 'Menu' },
  { id: 'themes', uk: 'Вигляд і кольори', nl: 'Weergave en kleuren' },
  { id: 'languages', uk: 'Мови', nl: 'Talen' },
  { id: 'widgets', uk: 'Блоки', nl: 'Blokken' },
  { id: 'melding', uk: 'Сповіщення', nl: 'Meldingen' },
  { id: 'sharing', uk: 'Спільний доступ', nl: 'Delen' },
  { id: 'identity', uk: 'Ідентичності', nl: 'Identiteiten' },
  { id: 'account', uk: 'Обліковий запис і дані', nl: 'Account en gegevens' },
  { id: 'sessions', uk: 'Сесії та пристрої', nl: 'Sessies en apparaten' },
  { id: 'methods', uk: 'Способи входу', nl: 'Aanmeldmethoden' },
  { id: 'security', uk: 'Безпека', nl: 'Beveiliging' },
  { id: 'recovery', uk: 'Відновлення доступу', nl: 'Toegangsherstel' },
];

export const isIdentiteitTab = (id: string): id is IdentiteitTab =>
  IDENTITEIT_TABS.some((t) => t.id === id);

/** Заголовок секції мовою інтерфейсу; невідомий id не вигадує текст, а повертає сам id. */
export const identiteitTitel = (id: string, lang: 'uk' | 'nl'): string => {
  const tab = IDENTITEIT_TABS.find((t) => t.id === id);
  return tab ? tab[lang] : id;
};
