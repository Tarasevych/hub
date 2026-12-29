// Eén venster «Налаштувати меню» met tabbladen (punt 4): vervangt de losse ⚙ (instellingen) en ✎ (bewerken) in de werkbalk.
//  • Редагування — wat je kunt doen en één knop om het bewerken te starten (slepen, verplaatsen, Ctrl+slepen = kopie, terugzetten).
//  • Вигляд — weergave van de zijbalk als duidelijke keuzekaarten met icoon, en de stijl van de iconen.
//  • Сповіщення й швидкість — korte uitleg + link naar de volledige pagina /menu op id-host (met de juiste sectie open).
// Het venster gebruikt het gezamenlijke vensterbeheer (bovenaan, verplaatsbaar, minimaliseerbaar, Esc sluit).
import { useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from 'react';
import { BellRing, MousePointer2, Palette, PanelLeftClose, PanelLeftOpen, PencilRuler } from 'lucide-react';
import type { ZijbalkModus } from '../shared/menu-model';
import { Venster } from './platform/vensters';
import { useZijbalkVoorkeuren, zetZijbalk } from './zijbalk-voorkeuren';
import './ui-golf-11.css';

type Tab = 'bewerken' | 'snel' | 'weergave' | 'meer';
type Props = { lang: 'uk' | 'nl'; modus: ZijbalkModus; onModus: (m: ZijbalkModus) => void; onBewerken?: () => void; instellingenHref: string; onInstellingen: (e: { preventDefault: () => void }) => void; onSluit: () => void; /** Punt 17: de uitdrukkelijke bewerker van de snelle toegang (CanonicalChrome maakt hem, want daar zijn de rechten bekend). */snelleToegang?: ReactNode };

export default function MenuInstellingenVenster({ lang, modus, onModus, onBewerken, instellingenHref, onInstellingen, onSluit, snelleToegang }: Props) {
  const tr = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const v = useZijbalkVoorkeuren();
  const [tab, setTab] = useState<Tab>(onBewerken ? 'bewerken' : 'weergave');
  const tabs: Array<[Tab, string]> = [
    ...(onBewerken ? [['bewerken', tr('Редагування', 'Bewerken')] as [Tab, string]] : []),
    ...(snelleToegang ? [['snel', tr('Швидкий доступ', 'Snelle toegang')] as [Tab, string]] : []),
    ['weergave', tr('Вигляд', 'Weergave')],
    ['meer', tr('Сповіщення й швидкість', 'Meldingen en snelheid')],
  ];
  const knoppen = useRef<Array<HTMLButtonElement | null>>([]);
  const pijl = (e: RKeyboardEvent) => {
    const i = tabs.findIndex(([t]) => t === tab), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return; e.preventDefault(); const n = (i + d + tabs.length) % tabs.length; setTab(tabs[n][0]); knoppen.current[n]?.focus();
  };
  const modi: Array<[ZijbalkModus, string, string, typeof MousePointer2]> = [
    ['auto', tr('Автоматично', 'Automatisch'), tr('Вузька смужка; розгортається, коли наводите мишу', 'Smalle strook; klapt open als u de muis erop zet'), MousePointer2],
    ['open', tr('Завжди розгорнута', 'Altijd uitgeklapt'), tr('Меню зливається зі сторінкою, як у Google', 'Het menu loopt naadloos over in de pagina, zoals bij Google'), PanelLeftOpen],
    ['dicht', tr('Завжди згорнута', 'Altijd ingeklapt'), tr('Лише іконки, без розгортання', 'Alleen iconen, zonder openklappen'), PanelLeftClose],
  ];
  return <Venster id='menu-instellingen' titel={tr('Налаштувати меню', 'Menu instellen')} modaal={false} breedte={600} onSluit={onSluit} lang={lang} className='menu-instellingen-venster'>
    <div className='miv' data-menu-instellingen-venster>
      <div className='miv-tabs' role='tablist' aria-label={tr('Розділи налаштувань меню', 'Onderdelen van de menu-instellingen')} onKeyDown={pijl}>
        {tabs.map(([id, naam], i) => <button key={id} ref={(b) => { knoppen.current[i] = b; }} type='button' role='tab' id={`miv-tab-${id}`} aria-controls={`miv-paneel-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} className={tab === id ? 'actief' : ''} onClick={() => setTab(id)} data-miv-tab={id}>{naam}</button>)}
      </div>
      {tab === 'bewerken' && onBewerken && <div className='miv-paneel' role='tabpanel' id='miv-paneel-bewerken' aria-labelledby='miv-tab-bewerken'>
        <p>{tr('У режимі редагування можна:', 'In de bewerkmodus kunt u:')}</p>
        <ul>
          <li>{tr('перетягувати пункти, щоб змінити порядок;', 'items slepen om de volgorde te wijzigen;')}</li>
          <li>{tr('переносити пункти між розділами (Швидкий доступ, основне меню);', 'items verplaatsen tussen secties (Snelle toegang, hoofdmenu);')}</li>
          <li>{tr('Ctrl + перетягнути — дублювати пункт (копія зберігає колір свого розділу);', 'Ctrl + slepen — een item dupliceren (de kopie houdt de kleur van zijn onderdeel);')}</li>
          <li>{tr('повертати пункт до початкового вигляду через його меню «⋯».', 'een item terugzetten via zijn menu «⋯».')}</li>
        </ul>
        <button type='button' className='miv-hoofdknop' data-menu-bewerken-knop aria-pressed='false' onClick={() => { onBewerken(); onSluit(); }}><PencilRuler aria-hidden='true' />{tr('Почати редагування', 'Bewerken starten')}</button>
      </div>}
      {tab === 'snel' && snelleToegang && <div className='miv-paneel' role='tabpanel' id='miv-paneel-snel' aria-labelledby='miv-tab-snel'>{snelleToegang}</div>}
      {tab === 'weergave' && <div className='miv-paneel' role='tabpanel' id='miv-paneel-weergave' aria-labelledby='miv-tab-weergave'>
        <fieldset className='miv-keuzes' data-miv-modus>
          <legend>{tr('Бічна панель', 'Zijbalk')}</legend>
          {modi.map(([id, naam, uitleg, I]) => <label key={id} className={modus === id ? 'actief' : ''}>
            <input type='radio' name='miv-modus' checked={modus === id} onChange={() => onModus(id)} data-miv-modus-keuze={id} />
            <I aria-hidden='true' /><span><strong>{naam}</strong><small>{uitleg}</small></span>
          </label>)}
        </fieldset>
        <fieldset className='miv-keuzes miv-twee miv-drie'>
          <legend><Palette aria-hidden='true' />{tr('Іконки', 'Iconen')}</legend>
          {([['klassiek', tr('Класичні', 'Klassiek'), tr('Колір розділу — лише при наведенні й в активного', 'Kleur van het onderdeel alleen bij aanwijzen en actief')], ['kleur', tr('Кольорові', 'Kleurrijk'), tr('Кожен розділ завжди у своєму кольорі', 'Elk onderdeel altijd in zijn eigen kleur')], ['tint', tr('У відтінку', 'In tint'), tr('Усі іконки — в улюбленому відтінку; кольори розділів у меню не показуються', 'Alle iconen in de voorkeurstint; kleuren van onderdelen worden in het menu niet getoond')]] as const).map(([id, naam, uitleg]) => <label key={id} className={v.icoonStijl === id ? 'actief' : ''}>
            <input type='radio' name='miv-stijl' checked={v.icoonStijl === id} onChange={() => zetZijbalk({ icoonStijl: id })} />
            <span><strong>{naam}</strong><small>{uitleg}</small></span>
          </label>)}
        </fieldset>
        <label className='zijbalk-schakel' data-meld-schakel='sluit-bij-actief' style={{ marginTop: 10 }}>
          <input type='checkbox' role='switch' checked={v.snelheid.sluitBijActief !== false} onChange={(e) => zetZijbalk((cur) => ({ ...cur, snelheid: { ...cur.snelheid, sluitBijActief: e.target.checked } }))} />
          <span className='zijbalk-schakel-spoor' aria-hidden='true'><i /></span>
          <span>
            <strong>{tr('Автоматично згортати меню при натисканні на поточний розділ', 'Menu automatisch inklappen bij klik op huidig onderdeel')}</strong>
            <small>{tr('Якщо ви натискаєте на розділ або теку, в якій уже перебуваєте, меню згортається, даючи зрозуміти, що ви вже тут.', 'Als u op het onderdeel of de map klikt waarin u al bent, klapt het menu in zodat u direct ziet dat u er al bent.')}</small>
          </span>
        </label>
      </div>}
      {tab === 'meer' && <div className='miv-paneel' role='tabpanel' id='miv-paneel-meer' aria-labelledby='miv-tab-meer'>
        <div className='zijbalk-meldingen-groep'>
          <label className='zijbalk-schakel' data-miv-snel-schakel='meldingen-aan'>
            <input type='checkbox' role='switch' checked={v.meldingen.aan} onChange={(e) => zetZijbalk((cur) => ({ ...cur, meldingen: { ...cur.meldingen, aan: e.target.checked } }))} />
            <span className='zijbalk-schakel-spoor' aria-hidden='true'><i /></span>
            <span>
              <strong>{tr('Показувати індикатори сповіщень на пунктах меню', 'Meldingsindicatoren op menu-items tonen')}</strong>
              <small>{tr('Лічильник або крапка біля розділів із непрочитаними подіями чи листами.', 'Teller of stip bij onderdelen met ongelezen gebeurtenissen of berichten.')}</small>
            </span>
          </label>
          <label className='zijbalk-schakel' data-miv-snel-schakel='meldingen-bellen'>
            <input type='checkbox' role='switch' disabled={!v.meldingen.aan} checked={v.meldingen.bellen} onChange={(e) => zetZijbalk((cur) => ({ ...cur, meldingen: { ...cur.meldingen, bellen: e.target.checked } }))} />
            <span className='zijbalk-schakel-spoor' aria-hidden='true'><i /></span>
            <span>
              <strong>{tr('Спливна картка при наведенні на індикатор сповіщення', 'Pop-upkaart bij aanwijzen van de meldingsindicator')}</strong>
              <small>{tr('Показує суть сповіщення при наведенні на кружечок індикатора, не перехоплюючи клік по розділу.', 'Toont de melding bij aanwijzen van de indicatorstip zonder de klik op het onderdeel te blokkeren.')}</small>
            </span>
          </label>
          <label className='zijbalk-schakel' data-miv-snel-schakel='meldingen-knipperen'>
            <input type='checkbox' role='switch' disabled={!v.meldingen.aan} checked={v.meldingen.knipperen} onChange={(e) => zetZijbalk((cur) => ({ ...cur, meldingen: { ...cur.meldingen, knipperen: e.target.checked } }))} />
            <span className='zijbalk-schakel-spoor' aria-hidden='true'><i /></span>
            <span>
              <strong>{tr('М’який імпульс при новому сповіщенні', 'Zachte puls bij een nieuwe melding')}</strong>
              <small>{tr('Коротко підсвічує нову подію поза тихими годинами.', 'Licht een nieuwe gebeurtenis kort uit buiten stille uren.')}</small>
            </span>
          </label>
          <label className='zijbalk-schakel' data-miv-snel-schakel='meldingen-stil'>
            <input type='checkbox' role='switch' disabled={!v.meldingen.aan} checked={v.meldingen.stil.aan} onChange={(e) => zetZijbalk((cur) => ({ ...cur, meldingen: { ...cur.meldingen, stil: { ...cur.meldingen.stil, aan: e.target.checked } } }))} />
            <span className='zijbalk-schakel-spoor' aria-hidden='true'><i /></span>
            <span>
              <strong>{tr(`Тихі години (${v.meldingen.stil.van}–${v.meldingen.stil.tot})`, `Stille uren (${v.meldingen.stil.van}–${v.meldingen.stil.tot})`)}</strong>
              <small>{tr('Вимикає миготіння та звукові нагадування в обраний час.', 'Schakelt knipperen en herinneringen uit in de gekozen periode.')}</small>
            </span>
          </label>
          <label className='zijbalk-schakel' data-miv-snel-schakel='snelheid-voortgang'>
            <input type='checkbox' role='switch' checked={v.snelheid.voortgang} onChange={(e) => zetZijbalk((cur) => ({ ...cur, snelheid: { ...cur.snelheid, voortgang: e.target.checked } }))} />
            <span className='zijbalk-schakel-spoor' aria-hidden='true'><i /></span>
            <span>
              <strong>{tr('Смужка переходу в кольорі розділу', 'Voortgangsbalk in de kleur van het onderdeel')}</strong>
              <small>{tr('Тонкий індикатор зверху екрана під час відкриття іншого піддомену.', 'Dunne voortgangsindicator bovenaan bij het openen van een ander subdomein.')}</small>
            </span>
          </label>
          <label className='zijbalk-schakel' data-miv-snel-schakel='snelheid-vooruitladen'>
            <input type='checkbox' role='switch' checked={v.snelheid.vooruitladen} onChange={(e) => zetZijbalk((cur) => ({ ...cur, snelheid: { ...cur.snelheid, vooruitladen: e.target.checked } }))} />
            <span className='zijbalk-schakel-spoor' aria-hidden='true'><i /></span>
            <span>
              <strong>{tr('Попереднє підвантаження при наведенні курсора', 'Vooraf laden bij aanwijzen met de muis')}</strong>
              <small>{tr('Прискорює відкриття розділу, на якому затримався курсор.', 'Versnelt het openen van het onderdeel waarop de aanwijzer even rust.')}</small>
            </span>
          </label>
        </div>
        <p><BellRing aria-hidden='true' className='miv-inline' />{tr('Детальний вибір категорій сповіщень, розклад тихих годин і розташування док-панелі — у повному розділі налаштувань меню.', 'Gedetailleerde categorieën, tijdschema voor stille uren en dockpositie — op de volledige pagina met menu-instellingen.')}</p>
        <a className='miv-hoofdknop' href={instellingenHref} data-zijbalk-instellingen-knop onClick={(e) => { onSluit(); onInstellingen(e); }}>{tr('Відкрити всі налаштування меню', 'Alle menu-instellingen openen')}</a>
      </div>}
    </div>
  </Venster>;
}
