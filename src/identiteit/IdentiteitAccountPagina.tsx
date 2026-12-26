// Єдиний центр налаштувань облікового запису (IDENTITEIT-016): три змістові групи, компактна навігація без нумерації,
// довідкові картки «?» біля заголовків і контекстне відображення лише обраного розділу без візуального та обчислювального перевантаження.
// Één samenhangend accountcentrum met drie thematische groepen, compacte navigatie, hulpkaarten «?» en directe sectieweergave.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { ArrowLeft, ArrowRight, Search, Share2, ShieldCheck, X } from 'lucide-react';
import { InfoTip } from '../InfoTip';
import IcoonActieKnop from '../ontwerp/IcoonActieKnop';
import './identiteit-account.css';
import {
  IDENTITEIT_GROEPEN,
  IDENTITEIT_ONDERDELEN,
  groepVanOnderdeel,
  onderdeelDefinitie,
  ruimVerouderdeVormgevingOp,
  type IdentiteitGroepDefinitie,
  type IdentiteitGroepId,
} from './identiteit-groepen';
import { IDENTITEIT_TABS, isIdentiteitTab, type IdentiteitTab } from './identiteit-tabbladen';

export type IdentiteitSectie = { id: string; titel: string; inhoud: ReactNode };

export type IdentiteitGebruiker = {
  naam: string;
  foto: string;
  email?: string;
  rol?: string;
} | null;

type Props = {
  lang: 'uk' | 'nl';
  /** Поточний розділ із адреси (`p.tab`). */
  actief: string;
  /** Залишено для зворотної сумісності викликів; сторінка формує власний узгоджений заголовок. */
  kop?: ReactNode;
  secties: readonly IdentiteitSectie[];
  /** Перехід до розділу (оновлює адресу та активну вкладку). */
  onKies: (id: string) => void;
  /** Дані поточного користувача для підпису профілю в шапці. */
  gebruiker?: IdentiteitGebruiker;
  /** Зміна мови сайту (залишено для зворотної сумісності викликів). */
  onTaal?: (lang: 'uk' | 'nl') => void;
};

const sectieId = (id: string) => `identity-sectie-${id}`;

function normeerZoektekst(waarde: string): string {
  return waarde
    .toLowerCase()
    .replace(/[’'ʼ`«»"„“]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function IdentiteitAccountPagina({ lang, actief, secties, onKies, gebruiker }: Props) {
  const uk = lang === 'uk';
  const tr = useCallback((u: string, n: string) => (uk ? u : n), [uk]);

  // Одноразово очищуємо застарілі ключі та параметри колишніх альтернативних макетів («Макет», «Студія»).
  useEffect(() => {
    ruimVerouderdeVormgevingOp();
  }, []);

  const geldigActief: IdentiteitTab = isIdentiteitTab(actief) ? actief : 'personalization';
  const actieveGroep = groepVanOnderdeel(geldigActief);

  // Пам'ятаємо останній відкритий розділ у кожній із 3 груп у межах поточного сеансу для миттєвого перемикання груп.
  const laatstePerGroep = useRef<Record<IdentiteitGroepId, IdentiteitTab>>({
    ruimte: 'personalization',
    profiel: 'account',
    beveiliging: 'sessions',
  });
  useEffect(() => {
    laatstePerGroep.current[actieveGroep.id] = geldigActief;
  }, [actieveGroep.id, geldigActief]);

  const [zoekvraag, setZoekvraag] = useState('');
  const zoekRef = useRef<HTMLInputElement>(null);
  const groepKnoppenRef = useRef<Array<HTMLButtonElement | null>>([]);
  const onderdeelKnoppenRef = useRef<Record<string, HTMLButtonElement | null>>({});

  // На вузькому екрані плавно доводимо активну пігулку розділу у видиму смугу без прокручування всієї сторінки.
  useEffect(() => {
    const knop = onderdeelKnoppenRef.current[geldigActief];
    if (!knop || typeof knop.scrollIntoView !== 'function') return;
    knop.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  }, [geldigActief]);

  const beschikbareIds = useMemo(() => new Set(secties.map((s) => s.id)), [secties]);

  const kiesOnderdeel = useCallback(
    (id: string) => {
      setZoekvraag('');
      onKies(id);
    },
    [onKies],
  );

  const kiesGroep = useCallback(
    (groepId: IdentiteitGroepId) => {
      const groep = IDENTITEIT_GROEPEN.find((g) => g.id === groepId) ?? IDENTITEIT_GROEPEN[0];
      const onthouden = laatstePerGroep.current[groep.id];
      const doel = groep.ids.includes(onthouden) && beschikbareIds.has(onthouden)
        ? onthouden
        : (groep.ids.find((id) => beschikbareIds.has(id)) ?? groep.ids[0]);
      kiesOnderdeel(doel);
    },
    [beschikbareIds, kiesOnderdeel],
  );

  const zoekResultaten = useMemo(() => {
    const vraag = normeerZoektekst(zoekvraag);
    if (!vraag) return [];
    const woorden = vraag.split(' ').filter(Boolean);
    const basisTreffers: Array<{
      id: string;
      icoon: typeof Search;
      kortUk: string;
      kortNl: string;
      samenvattingUk: string;
      samenvattingNl: string;
      groep: IdentiteitGroepDefinitie;
    }> = IDENTITEIT_GROEPEN.flatMap((groep) =>
      groep.ids.flatMap((id) => {
        if (!beschikbareIds.has(id)) return [];
        const def = IDENTITEIT_ONDERDELEN[id];
        const tab = IDENTITEIT_TABS.find((t) => t.id === id);
        const hooi = normeerZoektekst(
          `${def.kortUk} ${def.kortNl} ${tab?.uk ?? ''} ${tab?.nl ?? ''} ${def.samenvattingUk} ${def.samenvattingNl} ${def.zoekwoordenUk} ${def.zoekwoordenNl}`,
        );
        if (!woorden.every((w) => hooi.includes(w))) return [];
        return [{
          id,
          icoon: def.icoon,
          kortUk: def.kortUk,
          kortNl: def.kortNl,
          samenvattingUk: def.samenvattingUk,
          samenvattingNl: def.samenvattingNl,
          groep,
        }];
      }),
    );

    const netwerkenHooi = normeerZoektekst(
      'соціальні мережі канали профілі зовнішні сторінки sociale netwerken kanalen profielen externe links',
    );
    const profielGroep = IDENTITEIT_GROEPEN.find((g) => g.id === 'profiel') ?? IDENTITEIT_GROEPEN[1];
    if (woorden.every((w) => netwerkenHooi.includes(w))) {
      basisTreffers.push({
        id: 'netwerken',
        icoon: Share2,
        kortUk: 'Соціальні мережі',
        kortNl: 'Sociale netwerken',
        samenvattingUk: 'Пов’язані профілі та зовнішні канали екосистеми.',
        samenvattingNl: 'Gekoppelde profielen en externe kanalen van het ecosysteem.',
        groep: profielGroep,
      });
    }
    return basisTreffers;
  }, [beschikbareIds, zoekvraag]);

  const bijGroepToets = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const idx = IDENTITEIT_GROEPEN.findIndex((g) => g.id === actieveGroep.id);
    if (idx < 0) return;
    let nieuw = -1;
    if (e.key === 'ArrowRight') nieuw = (idx + 1) % IDENTITEIT_GROEPEN.length;
    else if (e.key === 'ArrowLeft') nieuw = (idx - 1 + IDENTITEIT_GROEPEN.length) % IDENTITEIT_GROEPEN.length;
    else if (e.key === 'Home') nieuw = 0;
    else if (e.key === 'End') nieuw = IDENTITEIT_GROEPEN.length - 1;
    if (nieuw >= 0) {
      e.preventDefault();
      const doelGroep = IDENTITEIT_GROEPEN[nieuw];
      groepKnoppenRef.current[nieuw]?.focus();
      kiesGroep(doelGroep.id);
    }
  };

  const groepsOnderdelen = useMemo(
    () => actieveGroep.ids.filter((id) => beschikbareIds.has(id)),
    [actieveGroep.ids, beschikbareIds],
  );

  const bijOnderdeelToets = (e: ReactKeyboardEvent<HTMLElement>) => {
    const idx = groepsOnderdelen.indexOf(geldigActief);
    if (idx < 0 || groepsOnderdelen.length < 2) return;
    let nieuw = -1;
    if (e.key === 'ArrowRight') nieuw = (idx + 1) % groepsOnderdelen.length;
    else if (e.key === 'ArrowLeft') nieuw = (idx - 1 + groepsOnderdelen.length) % groepsOnderdelen.length;
    else if (e.key === 'Home') nieuw = 0;
    else if (e.key === 'End') nieuw = groepsOnderdelen.length - 1;
    if (nieuw >= 0) {
      e.preventDefault();
      const doelId = groepsOnderdelen[nieuw];
      onderdeelKnoppenRef.current[doelId]?.focus();
      kiesOnderdeel(doelId);
    }
  };

  const actieveSectie = secties.find((s) => s.id === geldigActief) ?? secties[0];
  const actiefDef = onderdeelDefinitie(actieveSectie?.id ?? geldigActief) ?? IDENTITEIT_ONDERDELEN.personalization;
  const ActiefIcoon = actiefDef.icoon;

  const positieInGroep = groepsOnderdelen.indexOf(geldigActief);
  const vorigeInGroep = positieInGroep > 0 ? groepsOnderdelen[positieInGroep - 1] : null;
  const volgendeInGroep = positieInGroep >= 0 && positieInGroep < groepsOnderdelen.length - 1 ? groepsOnderdelen[positieInGroep + 1] : null;

  return (
    <div className='ia-account' data-identiteit-eenheid='1' data-actieve-groep={actieveGroep.id} data-actief-onderdeel={geldigActief}>
      <header className='ia-kop'>
        <div className='ia-kop-hoofd'>
          <div className='ia-kop-tekst'>
            <div className='ia-kop-titelrij'>
              <h1>{tr('Налаштування облікового запису', 'Accountinstellingen')}</h1>
              <InfoTip
                label={tr('Довідка про будову налаштувань', 'Uitleg over de opbouw van de instellingen')}
                kaart={tr('Як організовано налаштування', 'Hoe de instellingen zijn geordend')}
                sluitLabel={tr('Закрити довідку', 'Hulp sluiten')}
              >
                <ul className='ia-hulp-lijst'>
                  {IDENTITEIT_GROEPEN.map((g) => (
                    <li key={g.id}>
                      <strong>{uk ? g.uk : g.nl}:</strong> {uk ? g.uitlegUk : g.uitlegNl}.
                    </li>
                  ))}
                  <li>
                    {tr(
                      'На екрані відкривається лише вибраний розділ, щоб сторінка працювала миттєво й без зайвого прокручування. Детальні пояснення кожного розділу зібрані під знаком «?» біля його заголовка.',
                      'Alleen het gekozen onderdeel wordt getoond zodat de pagina rustig en razendsnel blijft zonder eindeloos scrollen. Uitgebreide toelichting vindt u onder het vraagteken «?» bij elke sectiekop.',
                    )}
                  </li>
                </ul>
              </InfoTip>
            </div>
            <p className='ia-kop-onderschrift' data-settings-subtitle>
              {gebruiker?.naam
                ? `${gebruiker.naam}${gebruiker.email ? ` · ${gebruiker.email}` : ''}${gebruiker.rol ? ` · ${gebruiker.rol}` : ''}`
                : tr('Ваш простір, профіль і захист в одному місці.', 'Uw ruimte, profiel en beveiliging op één plek.')}
            </p>
          </div>
        </div>

        <div className='ia-zoek-wikkel'>
          <div className='ia-zoek-veld'>
            <Search className='ia-zoek-icoon' aria-hidden='true' />
            <input
              id='ia-zoek-veld'
              name='identiteitZoek'
              ref={zoekRef}
              type='search'
              value={zoekvraag}
              onChange={(e) => setZoekvraag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && zoekvraag) {
                  e.stopPropagation();
                  setZoekvraag('');
                } else if (e.key === 'Enter' && zoekResultaten[0]) {
                  e.preventDefault();
                  kiesOnderdeel(zoekResultaten[0].id);
                }
              }}
              placeholder={tr('Знайти розділ або параметр…', 'Onderdeel of instelling zoeken…')}
              aria-label={tr('Пошук розділу налаштувань', 'Zoek een onderdeel van de instellingen')}
              data-identiteit-zoek='1'
            />
            {zoekvraag ? (
              <IcoonActieKnop
                className='ia-zoek-wis'
                icoon={<X size={14} aria-hidden='true' />}
                label={tr('Очистити пошук', 'Zoekopdracht wissen')}
                onClick={() => {
                  setZoekvraag('');
                  zoekRef.current?.focus();
                }}
              />
            ) : null}
          </div>

          {zoekvraag.trim() ? (
            <div className='ia-zoek-lijst' role='listbox' aria-label={tr('Знайдені розділи', 'Gevonden onderdelen')}>
              {zoekResultaten.length ? (
                zoekResultaten.map((treffer) => {
                  const Icoon = treffer.icoon;
                  return (
                    <button
                      key={treffer.id}
                      type='button'
                      role='option'
                      aria-selected={treffer.id === geldigActief}
                      className={`ia-zoek-optie${treffer.id === geldigActief ? ' is-actief' : ''}`}
                      onClick={() => kiesOnderdeel(treffer.id)}
                      data-zoek-treffer={treffer.id}
                    >
                      <span className='ia-zoek-optie-icoon' aria-hidden='true'>
                        <Icoon />
                      </span>
                      <span className='ia-zoek-optie-tekst'>
                        <strong>{uk ? treffer.kortUk : treffer.kortNl}</strong>
                        <small>{uk ? treffer.samenvattingUk : treffer.samenvattingNl}</small>
                      </span>
                      <span className='ia-zoek-optie-groep'>{uk ? treffer.groep.uk : treffer.groep.nl}</span>
                    </button>
                  );
                })
              ) : (
                <p className='ia-zoek-leeg' role='status'>
                  {tr('Нічого не знайдено. Спробуйте інше ключове слово.', 'Niets gevonden. Probeer een ander trefwoord.')}
                </p>
              )}
            </div>
          ) : null}
        </div>
      </header>

      <div className='ia-nav' data-identiteit-nav='1'>
        <div
          className='ia-groepen'
          role='tablist'
          aria-label={tr('Тематичні групи налаштувань', 'Thematische groepen van instellingen')}
          onKeyDown={bijGroepToets}
        >
          {IDENTITEIT_GROEPEN.map((groep, idx) => {
            const GroepIcoon = groep.icoon;
            const isActief = groep.id === actieveGroep.id;
            return (
              <button
                key={groep.id}
                type='button'
                ref={(el) => {
                  groepKnoppenRef.current[idx] = el;
                }}
                role='tab'
                aria-selected={isActief}
                tabIndex={isActief ? 0 : -1}
                className={`ia-groep-knop${isActief ? ' is-actief' : ''}`}
                onClick={() => kiesGroep(groep.id)}
                data-identiteit-groep={groep.id}
              >
                <span className='ia-groep-icoon' aria-hidden='true'>
                  <GroepIcoon />
                </span>
                <span className='ia-groep-tekst'>
                  <strong>{uk ? groep.uk : groep.nl}</strong>
                  <small>{uk ? groep.uitlegUk : groep.uitlegNl}</small>
                </span>
              </button>
            );
          })}
        </div>

        <nav
          className='ia-onderdelen'
          aria-label={uk ? `Розділи групи «${actieveGroep.uk}»` : `Onderdelen van «${actieveGroep.nl}»`}
          onKeyDown={bijOnderdeelToets}
        >
          {groepsOnderdelen.map((id) => {
            const def = IDENTITEIT_ONDERDELEN[id];
            const OnderdeelIcoon = def.icoon;
            const isActief = id === geldigActief;
            return (
              <button
                key={id}
                type='button'
                ref={(el) => {
                  onderdeelKnoppenRef.current[id] = el;
                }}
                aria-current={isActief ? 'page' : undefined}
                className={`ia-onderdeel-pil${isActief ? ' is-actief' : ''}`}
                onClick={() => kiesOnderdeel(id)}
                data-identiteit-onderdeel={id}
              >
                <OnderdeelIcoon aria-hidden='true' />
                <span>{uk ? def.kortUk : def.kortNl}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {actieveSectie ? (
        <section
          key={actieveSectie.id}
          id={sectieId(actieveSectie.id)}
          data-sectie={actieveSectie.id}
          className='ia-sectie ia-paneel'
          aria-labelledby={`${sectieId(actieveSectie.id)}-kop`}
        >
          <header className='ia-sectie-kop'>
            <span className='ia-sectie-icoon' aria-hidden='true'>
              <ActiefIcoon />
            </span>
            <div className='ia-sectie-koptekst'>
              <div className='ia-sectie-titelrij'>
                <h2 id={`${sectieId(actieveSectie.id)}-kop`}>{uk ? actiefDef.kortUk : actiefDef.kortNl}</h2>
                <InfoTip
                  label={uk ? actiefDef.hulpTitelUk : actiefDef.hulpTitelNl}
                  kaart={uk ? actiefDef.hulpTitelUk : actiefDef.hulpTitelNl}
                  sluitLabel={tr('Закрити довідку', 'Hulp sluiten')}
                >
                  <ul className='ia-hulp-lijst'>
                    {(uk ? actiefDef.hulpPuntenUk : actiefDef.hulpPuntenNl).map((punt, i) => (
                      <li key={i}>{punt}</li>
                    ))}
                  </ul>
                </InfoTip>
              </div>
              <p className='ia-sectie-samenvatting'>{uk ? actiefDef.samenvattingUk : actiefDef.samenvattingNl}</p>
            </div>
          </header>

          <div className='ia-inhoud'>{actieveSectie.inhoud}</div>

          <footer className='ia-sectie-voet'>
            <div className='ia-buur-nav'>
              {vorigeInGroep ? (
                <button
                  type='button'
                  className='ia-buur-knop'
                  onClick={() => kiesOnderdeel(vorigeInGroep)}
                  data-identiteit-vorige={vorigeInGroep}
                >
                  <ArrowLeft aria-hidden='true' />
                  <span>{uk ? IDENTITEIT_ONDERDELEN[vorigeInGroep].kortUk : IDENTITEIT_ONDERDELEN[vorigeInGroep].kortNl}</span>
                </button>
              ) : null}
              {volgendeInGroep ? (
                <button
                  type='button'
                  className='ia-buur-knop'
                  onClick={() => kiesOnderdeel(volgendeInGroep)}
                  data-identiteit-volgende={volgendeInGroep}
                >
                  <span>{uk ? IDENTITEIT_ONDERDELEN[volgendeInGroep].kortUk : IDENTITEIT_ONDERDELEN[volgendeInGroep].kortNl}</span>
                  <ArrowRight aria-hidden='true' />
                </button>
              ) : null}
            </div>

            {actieveGroep.id !== 'beveiliging' ? (
              <button
                type='button'
                className='ia-snel-beveiliging'
                onClick={() => kiesOnderdeel('security')}
                data-snel-beveiliging='1'
              >
                <ShieldCheck aria-hidden='true' />
                <span>{tr('Вхід і захист', 'Aanmelden en beveiliging')}</span>
              </button>
            ) : null}
          </footer>
        </section>
      ) : null}
    </div>
  );
}
