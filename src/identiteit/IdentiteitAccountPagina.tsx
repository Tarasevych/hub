// Оформлення сторінки облікового запису (завдання IDENTITY-002): оболонка одного екрана з меню-змістом, тринадцятьма розділами й підсвічуванням під час прокрутки.
// Розділи наповнює наявний код сторінок категорії «ідентичність» — тут лише розкладка й перехід до розділу.
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Settings2, ShieldCheck, Palette, UsersRound, type LucideIcon } from 'lucide-react';
import '../maquette-kern/maquette-tokens.css';
import '../maquette-kern/maquette-oppervlakken.css';
import './identiteit-account.css';
import { MaquetteAnkerRail, type MaquetteAnkerItem } from '../maquette-kern/MaquetteAnkerRail';
import { IDENTITEIT_TABS } from './identiteit-tabs';
import { ATELIER_GROEPEN, ATELIER_SYMBOLEN } from './IdentiteitAtelier';
import { AtelierInhoud } from './atelier-inhoud';
import { isKlassiekMaquettePalet } from './identiteit-vormgeving';
import type { MaquetteGebruiker } from './maquette/IdentiteitMaquette';
import { IdentiteitKlassiekMaquette } from './IdentiteitKlassiekMaquette';
import { leesKeuze } from '../thema/kern';
import { useThemaStand } from '../thema/useThema';

export type IdentiteitSectie = { id: string; titel: string; inhoud: ReactNode };

type Props = {
  lang: 'uk' | 'nl';
  /** Поточна сторінка з адреси (`p.tab`); після завантаження прокручуємо до неї. */
  actief: string;
  /** Заголовок сторінки, який уже є в застосунку (не дублюємо тексти). */
  kop?: ReactNode;
  secties: readonly IdentiteitSectie[];
  /** Перехід до розділу: застосунок сам вирішує, чи це зміна адреси, чи лише прокрутка. */
  onKies: (id: string) => void;
  /** Ім'я та світлина облікового запису для аватарів у вигляді «Макет». */
  gebruiker?: MaquetteGebruiker;
  /** IDENTITEIT-015: справжня зміна мови сайту (cookie + обліковий запис) — для мовних кнопок картки «Мови» в «Макеті». */
  onTaal?: (lang: 'uk' | 'nl') => void;
};

const sectieId = (id: string) => `identity-sectie-${id}`;

/** Запобіжник шкіри «Біла/Чорна класика»: збій цього подання показує довгу класичну сторінку, а не порожній екран. */
class MaquetteGrens extends Component<{ terugval: ReactNode; children: ReactNode }, { fout: boolean }> {
  state = { fout: false };
  static getDerivedStateFromError() { return { fout: true }; }
  componentDidCatch(fout: unknown) { console.error('[identiteit] вигляд «Макет» впав, показано класичний вигляд:', fout); }
  render() { return this.state.fout ? this.props.terugval : this.props.children; }
}

/** ZAVYSANNIA-001: вміст розділу класичної сторінки монтується, коли розділ підходить до екрана (або його обрано), і далі лишається.
 *  Раніше вихід із «Макета» в іншу тему в один кадр монтував усі 12 розділів з їхніми запитами — телефон завмирав на секунди.
 *  Zonder IntersectionObserver (server, tests): meteen alles, zoals vroeger. */
function LuiInhoud({ open, children }: { open: boolean; children: ReactNode }) {
  const [gemount, setGemount] = useState(() => open || typeof IntersectionObserver !== 'function');
  const plek = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) setGemount(true); }, [open]);
  useEffect(() => {
    const el = plek.current;
    if (gemount || !el || typeof IntersectionObserver !== 'function') return;
    const w = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setGemount(true); w.disconnect(); } }, { rootMargin: '600px 0px' });
    w.observe(el);
    return () => w.disconnect();
  }, [gemount]);
  if (gemount) return <>{children}</>;
  return <div ref={plek} className='ia-lui' aria-busy='true' style={{ minHeight: 160 }} />;
}

/** UNIF-ANKER-001 (стара вада, знайдена стендом): перехід до далекого розділу зупинявся на півдорозі. Розділи вище монтуються
 *  ліниво (LuiInhoud) саме під час плавної прокрутки, сторінка росте (у стенді 6,9 → 13,4 тис. px), і браузер доїжджає до старої
 *  позиції. Тепер ціль тримається до 5 с: коли прокрутка стала, а розділ не на місці, — ще раз без анімації; будь-яка дія людини
 *  (колесо, дотик, клавіша) зупиняє утримання. Het doel blijft tot 5 s vastgehouden; gebruikersinvoer stopt dat meteen. */
function gaNaarSectie(id: string, vasthouden: { current: (() => void) | null }) {
  vasthouden.current?.();
  vasthouden.current = null;
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const zonderBeweging = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  // Розділ може ще не існувати (сторінка відкривається за прямим посиланням, поки відомі не всі прапорці) — тоді чекаємо його появи.
  // De sectie kan nog ontbreken bij een directe link; dan wachten we tot ze verschijnt.
  let gestart = false;
  const start = () => {
    const doel = document.getElementById(sectieId(id));
    if (!doel || typeof doel.scrollIntoView !== 'function') return false;
    doel.scrollIntoView({ block: 'start', behavior: zonderBeweging ? 'auto' : 'smooth' });
    gestart = true;
    return true;
  };
  start();
  const begin = Date.now();
  let vorige = Number.NaN, rustig = 0;
  const invoer = ['wheel', 'touchstart', 'keydown'] as const;
  const stop = () => {
    window.clearInterval(klok);
    invoer.forEach((soort) => window.removeEventListener(soort, stop, true));
    if (vasthouden.current === stop) vasthouden.current = null;
  };
  const klok = window.setInterval(() => {
    if (Date.now() - begin > 5000) return stop();
    if (!gestart && !start()) return;
    const el = document.getElementById(sectieId(id));
    if (!el) return stop();
    const top = el.getBoundingClientRect().top;
    if (Math.abs(top - vorige) >= 1) { vorige = top; rustig = 0; return; } // ще їде
    el.scrollIntoView({ block: 'start', behavior: 'auto' });
    const na = el.getBoundingClientRect().top;
    rustig = Math.abs(na - top) < 2 ? rustig + 1 : 0;
    vorige = na;
    if (rustig >= 4) stop();
  }, 120);
  invoer.forEach((soort) => window.addEventListener(soort, stop, { capture: true, passive: true }));
  vasthouden.current = stop;
}

export function IdentiteitAccountPagina({ lang, actief, kop, secties, onKies, gebruiker }: Props) {
  const [inBeeld, setInBeeld] = useState(actief);
  const vasthouden = useRef<(() => void) | null>(null);
  useEffect(() => () => vasthouden.current?.(), []);
  // Лише класичний вигляд. Збережений вибір «Макет» або «Студія» ігнорується: ті самі 13 розділів і їхні дії вже тут.
  // Палітри «Біла класика» та «Чорна класика» лишають свою класичну шкіру (фільтр, Ctrl+K, потік або один розділ).
  const themaStand = useThemaStand();
  const huidigPalet = String(leesKeuze(themaStand.theme, themaStand.palet).palet);
  const isKlassiekPalet = isKlassiekMaquettePalet(huidigPalet);

  // Адреса змінилася (наприклад, натискання в бічному меню або пряме посилання) — показуємо цей розділ.
  useEffect(() => {
    setInBeeld(actief);
    if (isKlassiekPalet) return;
    gaNaarSectie(actief, vasthouden);
  }, [actief, isKlassiekPalet]);

  // Підсвічування під час прокрутки: визначаємо розділ, який зараз найбільше видно. Без спостережника перетинів — тихо лишаємо як є.
  useEffect(() => {
    if (isKlassiekPalet || typeof IntersectionObserver !== 'function') return;
    const waarnemer = new IntersectionObserver(
      (entries) => {
        if (vasthouden.current) return; // під час переходу підсвічено обраний розділ, а не ті, що пролітають повз
        const beste = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const id = beste?.target.getAttribute('data-sectie');
        if (id) setInBeeld(id);
      },
      { rootMargin: '-15% 0px -55% 0px', threshold: [0, 0.2, 0.5, 0.8] },
    );
    for (const sectie of secties) {
      const el = document.getElementById(sectieId(sectie.id));
      if (el) waarnemer.observe(el);
    }
    return () => waarnemer.disconnect();
  }, [secties, isKlassiekPalet]);

  const kies = (id: string) => {
    setInBeeld(id);
    onKies(id);
    gaNaarSectie(id, vasthouden);
  };

  // Усі 13 розділів у меню якорів. Положення панелі, вміст кнопок і поведінка меню — у самій рейці
  // (те саме поле paginaNav, яке раніше змінював «Макет»). Перемикача «Макет / Студія / Класичний» більше немає.
  const ankerItems = useMemo<ReadonlyArray<MaquetteAnkerItem>>(() => {
    const GROEP_ICONEN: Record<(typeof ATELIER_GROEPEN)[number]['id'], LucideIcon> = { personal: Palette, social: UsersRound, account: Settings2, security: ShieldCheck };
    return ATELIER_GROEPEN.map((groep) => ({
      id: `groep-${groep.id}`,
      label: lang === 'uk' ? groep.ukKort : groep.nlKort,
      icoon: GROEP_ICONEN[groep.id],
      soort: 'groep' as const,
      badge: groep.bereik.replace(/\s+/g, ''),
      kiesbaar: false,
      kinderen: groep.ids.flatMap((atelierId) => {
        const id = atelierId === 'identities' ? 'identity' : atelierId;
        const index = IDENTITEIT_TABS.findIndex((t) => t.id === id);
        const sectie = secties.find((x) => x.id === id);
        if (!sectie || index < 0) return [];
        return [{ id, label: sectie.titel, icoon: ATELIER_SYMBOLEN[atelierId] ?? Settings2, badge: String(index + 1).padStart(2, '0') }];
      }),
    }));
  }, [lang, secties]);

  const klassiek = (
    <AtelierInhoud.Provider value={true}>
    <div className='ia-account mq-schil'>
      {kop}
      <MaquetteAnkerRail
        lang={lang}
        titel={lang === 'uk' ? 'Розділи' : 'Onderdelen'}
        items={ankerItems}
        actief={inBeeld}
        onKies={kies}
        opslagSleutel='identiteit-account'
      />
      <div className='ia-secties'>
        {secties.map((sectie) => (
          <section
            key={sectie.id}
            id={sectieId(sectie.id)}
            data-sectie={sectie.id}
            className='ia-sectie'
            aria-labelledby={`${sectieId(sectie.id)}-kop`}
          >
            <h2 id={`${sectieId(sectie.id)}-kop`}>{sectie.titel}</h2>
            <div className='ia-inhoud'><LuiInhoud open={inBeeld === sectie.id || actief === sectie.id}>{sectie.inhoud}</LuiInhoud></div>
          </section>
        ))}
      </div>
    </div>
    </AtelierInhoud.Provider>
  );
  // Палітри «Біла класика» та «Чорна класика»: та сама класична сторінка, але зі шкірою KLASSIEK-001.
  // Збій шкіри показує довгу класичну сторінку. «Макет» і «Студія» сюди більше не ведуть.
  if (isKlassiekPalet) {
    return <MaquetteGrens terugval={klassiek}><IdentiteitKlassiekMaquette lang={lang} actief={actief} inBeeld={inBeeld} secties={secties} onKies={kies} gebruiker={gebruiker} /></MaquetteGrens>;
  }
  return klassiek;
}
