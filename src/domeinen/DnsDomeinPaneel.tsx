// DOMEIN-001, Віха 4, частина 4.9 — бічна панель домену: план «було → стане» і застосування, картки для копіювання
// (ручний режим і NIC.UA), знімки з відновленням, файл BIND, з'єднувач. На вузькому екрані — на весь екран.
// DOMEIN-001, mijlpaal 4, deel 4.9 — zijpaneel van een domein: plan «was → wordt» en toepassen, kopieerkaarten,
// momentopnamen met herstel, BIND-bestand, koppeling. Op een smal scherm beeldvullend.
// Частина 4.10: довідка «?» як картка з кроками й посиланнями на поля; готові записи зі змінних сервера (копіювати / вставити
// в список); назви в картках Unicode, Punycode — дрібна технічна мітка. · Deel 4.10: hulpkaarten met stappen en verwijzingen;
// kant-en-klare records uit servervariabelen; namen in Unicode, Punycode als kleine technische label.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Laag from '../aanmeld-vnext/Laag';
import '../aanmeld-vnext/aanmeld-vnext.css';
import { InfoTip } from '../InfoTip';
import Merk from '../merk/Merk';
import GeheimInvoer from '../geheim/GeheimInvoer';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { kopieerTekst, KOPIEER_MISLUKT } from '../platform/klembord';
import { DNS_AANBIEDER_INFO } from '../../shared/dns-aanbieders-merk';
import { GEHEIM_VELDEN, OPEN_VELDEN, PEM_VELDEN, veldNaam, veldVerplicht } from '../../shared/dns-koppeling-velden';
import {
  foutTekst, planUitFout, verschilRijen, gewenstLezen, gewenstTekst, aanbiederNaam, bronLabel, relatieveNaam,
  type DnsClient, type DomeinUi, type PlanUi, type UitvoerUi, type MomentopnameUi, type KoppelingStandUi, type LeesFout, type KaartUi,
} from './eigen-domein-dns-client';
import { gereedRecords, recordRegel, toonNaam, isPunycode, GEEN_VARIABELEN, type VariabelenUi } from './eigen-domein-stand-client';
import { Stappen, lichtOp } from './DomeinHulp';
import DnsRecords from './DnsRecords';
import { lijstMetSets, type PaarSet } from './dns-recordvorm';

export type PaneelTab = 'zone' | 'momentopnamen' | 'bind' | 'koppeling';
type T = (uk: string, nl: string) => string;
type Props = { lang: 'uk' | 'nl'; t: T; c: DnsClient; domein: DomeinUi; tab: PaneelTab; onTab: (t: PaneelTab) => void; onSluit: () => void; onGewijzigd: () => void;
  /** Змінні сервера для готових записів. · Servervariabelen. */ variabelen?: VariabelenUi;
  /** Початковий текст списку (напр. запис нового піддомена). · Begintekst van de lijst. */ voorvullen?: string };

const smal = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px)').matches;

export default function DnsDomeinPaneel(p: Props) {
  const { t } = p;
  const tabs: Array<[PaneelTab, string]> = [['zone', t('Записи', 'Records')], ['momentopnamen', t('Знімки', 'Momentopnamen')], ['bind', 'BIND'], ['koppeling', t('З’єднувач', 'Koppeling')]];
  return (
    <Laag lang={p.lang} soort={smal() ? 'scherm' : 'paneel'} titel={p.domein.domeinUnicode} onSluit={p.onSluit} data={{ 'edd-paneel': p.domein.domeinAscii }}>
      <div className='edd edd-paneel'>
        <div className='edd-tabs' role='tablist' aria-label={t('Розділи домену', 'Onderdelen van het domein')}>
          {tabs.map(([id, label]) => (
            <button key={id} id={`edd-tab-${id}`} type='button' role='tab' aria-selected={p.tab === id} className={`edd-tab${p.tab === id ? ' is-actief' : ''}`} onClick={() => p.onTab(id)}>{label}</button>
          ))}
        </div>
        {p.tab === 'zone' ? <ZoneTab {...p} /> : p.tab === 'momentopnamen' ? <MomentTab {...p} /> : p.tab === 'bind' ? <BindTab {...p} /> : <KoppelingTab {...p} />}
      </div>
    </Laag>
  );
}

/** Таблиця «було → стане». · Tabel «was → wordt». */
export function Verschil({ plan, zone, t }: { plan: PlanUi; zone: string; t: T }) {
  const rijen = verschilRijen(plan, zone);
  if (!rijen.length) return <p className='edd-stil'>{t(`Змін немає: зона вже така, як треба (${plan.ongewijzigd} записів без змін).`, `Geen wijzigingen: de zone is al zoals gewenst (${plan.ongewijzigd} records ongewijzigd).`)}</p>;
  const soort = { nieuw: t('нове', 'nieuw'), weg: t('видалити', 'weg'), gewijzigd: t('змінити', 'wijzigen') };
  return (
    <div className='edd-verschil'>
      <p className='edd-stil'>{t(`Додати ${plan.toevoegen.length}, видалити ${plan.verwijderen.length}, без змін ${plan.ongewijzigd}.`, `Toevoegen ${plan.toevoegen.length}, verwijderen ${plan.verwijderen.length}, ongewijzigd ${plan.ongewijzigd}.`)}</p>
      <ul className='edd-rijen'>
        {rijen.map((r) => (
          <li key={r.sleutel} className={`edd-verschil-rij is-${r.soort}`}>
            <span className='edd-verschil-kop'><code>{r.naam}</code> <span className='edd-type'>{r.type}</span> <span className='edd-soort'>{soort[r.soort]}</span></span>
            <span className='edd-verschil-was'>{r.was.length ? r.was.map((w) => <code key={w}>{w}</code>) : <em>{t('немає', 'geen')}</em>}{r.ttlWas !== undefined ? <small> TTL {r.ttlWas}</small> : null}</span>
            <span className='edd-pijl' aria-label={t('стане', 'wordt')}>→</span>
            <span className='edd-verschil-wordt'>{r.wordt.length ? r.wordt.map((w) => <code key={w}>{w}</code>) : <em>{t('немає', 'geen')}</em>}{r.ttlWordt !== undefined ? <small> TTL {r.ttlWordt}</small> : null}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Kaarten({ kaarten, t }: { kaarten: KaartUi[]; t: T }) {
  const [gekopieerd, setGekopieerd] = useState('');
  const kopieer = async (sleutel: string, tekst: string) => setGekopieerd((await kopieerTekst(tekst)) ? sleutel : `fout:${sleutel}`);
  return (
    <ul className='edd-kaarten'>
      {kaarten.map((k, i) => {
        const s = `${i}`;
        const waarde = k.prioriteit !== undefined ? `${k.prioriteit} ${k.waarde}` : k.waarde;
        return (
          <li key={s} className={`edd-kaart is-${k.actie}`}>
            <span className='edd-soort'>{k.actie === 'toevoegen' ? t('Додати', 'Toevoegen') : t('Видалити', 'Verwijderen')} · {k.type} · TTL {k.ttl}</span>
            <span className='edd-kaart-veld'><small>{t('Ім’я', 'Naam')}</small><span className='edd-naamcel'><code>{toonNaam(k.naamRelatief)}</code>{isPunycode(k.naamRelatief) ? <small className='edd-puny' title='Punycode'>{k.naamRelatief}</small> : null}</span>
              <button type='button' className='edd-knop is-klein' onClick={() => void kopieer(`${s}n`, k.naamRelatief)}>{gekopieerd === `${s}n` ? t('Скопійовано', 'Gekopieerd') : t('Копіювати', 'Kopiëren')}</button></span>
            <span className='edd-kaart-veld'><small>{t('Значення', 'Waarde')}</small><code>{waarde}</code>
              <button type='button' className='edd-knop is-klein' onClick={() => void kopieer(`${s}w`, waarde)}>{gekopieerd === `${s}w` ? t('Скопійовано', 'Gekopieerd') : t('Копіювати', 'Kopiëren')}</button></span>
            {gekopieerd.startsWith('fout:') && gekopieerd.slice(5, -1) === s ? <span className='edd-melding is-fout'>{t(KOPIEER_MISLUKT[0], KOPIEER_MISLUKT[1])}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

function Uitslag({ u, zone, t }: { u: UitvoerUi; zone: string; t: T }) {
  if (!u.toegepast) return <p className='edd-melding' role='status'>{t('Нічого не застосовано: змін немає.', 'Niets toegepast: er zijn geen wijzigingen.')}</p>;
  if (u.gecontroleerd) return <p className='edd-melding is-goed' role='status'>{t(`Застосовано й перевірено повторним читанням зони: ${u.plan.samenvatting}. Знімок до зміни збережено.`, `Toegepast en gecontroleerd door de zone opnieuw te lezen: ${u.plan.samenvatting}. Momentopname vooraf bewaard.`)}</p>;
  return (
    <div className='edd-melding is-fout' role='alert'>
      {t(`Застосовано, але постачальник ще не показує ${u.ontbrekend.length} записів (можлива затримка поширення). Знімок до зміни збережено — його можна відновити.`, `Toegepast, maar de aanbieder toont ${u.ontbrekend.length} records nog niet (mogelijk vertraging). De momentopname vooraf is bewaard en kan worden hersteld.`)}
      <ul>{u.ontbrekend.map((r) => <li key={`${r.naam}|${r.type}|${r.waarde}`}><code>{relatieveNaam(r.naam, zone)} {r.type} {r.waarde}</code></li>)}</ul>
    </div>
  );
}

/** Готові записи зі змінних сервера: копіювати або вставити в список. · Kant-en-klare records: kopiëren of invoegen. */
function Gereed({ domein, variabelen, t, onVoeg }: { domein: DomeinUi; variabelen: VariabelenUi; t: T; onVoeg: (regel: string) => void }) {
  const { records, ontbreekt } = gereedRecords(domein.domeinAscii, variabelen, domein.subdomeinen ?? []);
  const [gekopieerd, setGekopieerd] = useState('');
  return (
    <div className='edd-gereed' id='edd-gereed'>
      <span className='edd-gereed-kop'>{t('Готові записи для «', 'Kant-en-klare records voor «')}{t(variabelen.appNaam[0], variabelen.appNaam[1])}»</span>
      {records.length ? (
        <ul className='edd-kaarten'>
          {records.map((r) => (
            <li key={r.sleutel} className='edd-kaart is-gereed'>
              <span className='edd-soort'>{t(r.uitleg[0], r.uitleg[1])}</span>
              <span className='edd-gereed-rij'>
                <code>{toonNaam(r.naam)} <span className='edd-type'>{r.type}</span> {r.waarde}</code>
                <span className='edd-acties'>
                  <button type='button' className='edd-knop is-klein' onClick={async () => setGekopieerd((await kopieerTekst(recordRegel(r))) ? r.sleutel : '')}>{gekopieerd === r.sleutel ? t('Скопійовано', 'Gekopieerd') : t('Копіювати', 'Kopiëren')}</button>
                  <button type='button' className='edd-knop is-klein' onClick={() => onVoeg(recordRegel(r))}>{t('У список', 'In de lijst')}</button>
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {ontbreekt.length === 3 ? <p className='edd-melding is-fout'>{t(`Сервер не задав своєї адреси (${ontbreekt.join(', ')}), тож готових записів немає. Попросіть адміністратора задати ці змінні.`, `De server heeft geen eigen adres ingesteld (${ontbreekt.join(', ')}), dus er zijn geen kant-en-klare records. Vraag de beheerder deze variabelen in te stellen.`)}</p>
        : ontbreekt.length ? <p className='edd-stil'>{t(`Не задано: ${ontbreekt.join(', ')} — відповідні записи пропущено.`, `Niet ingesteld: ${ontbreekt.join(', ')} — die records zijn overgeslagen.`)}</p> : null}
    </div>
  );
}

function ZoneTab({ lang, t, c, domein, onGewijzigd, variabelen = GEEN_VARIABELEN, voorvullen = '' }: Props) {
  const zone = domein.domeinAscii;
  const [tekst, setTekst] = useState(voorvullen);
  const [geavanceerd, setGeavanceerd] = useState(!!voorvullen);
  useEffect(() => { if (voorvullen) { setTekst(voorvullen); setGeavanceerd(true); } }, [voorvullen]); // eslint-disable-line react-hooks/exhaustive-deps
  const voeg = (regel: string) => { setTekst((x) => (x.split(/\r?\n/).includes(regel) ? x : `${x.replace(/\s+$/, '')}${x.trim() ? '\n' : ''}${regel}`)); };
  const [fouten, setFouten] = useState<LeesFout[]>([]);
  const [plan, setPlan] = useState<PlanUi | null>(null);
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  const [bevestig, setBevestig] = useState(false);
  const [uitslag, setUitslag] = useState<UitvoerUi | null>(null);
  const gelezen = useMemo(() => gewenstLezen(tekst, zone, t), [tekst, zone, t]);
  const opgeschort = domein.status !== 'actief';
  const bekijk = async (records = gelezen.records, leesFouten = gelezen.fouten) => {
    setFout(''); setUitslag(null); setPlan(null); setFouten(leesFouten);
    if (leesFouten.length) return;
    if (!records.length) { setFout(t('Список порожній: додайте хоча б один запис.', 'De lijst is leeg: voeg minstens één record toe.')); return; }
    setBezig(true);
    try { setPlan(await c.plan(domein.id, records)); } catch (e) { setFout(foutTekst(e, t)); } finally { setBezig(false); }
  };
  // Частина 4.12: результат форми — у той самий список; «було → стане» показується одразу. · Formulier → dezelfde lijst, meteen het voorbeeld.
  const [laatste, setLaatste] = useState('');
  const paar = (sets: PaarSet[], wat: 'nieuw' | 'gewijzigd' | 'weg') => {
    if (gelezen.fouten.length) { setGeavanceerd(true); setFouten(gelezen.fouten); setFout(t('Спершу виправте рядки в розділі «Для досвідчених».', 'Verbeter eerst de regels in «Voor gevorderden».')); return; }
    const records = lijstMetSets(gelezen.records, sets);
    setTekst(gewenstTekst(records, zone));
    setLaatste(wat === 'weg' ? t('Видалення додано до списку змін.', 'Verwijdering in de lijst gezet.') : wat === 'nieuw' ? t('Новий запис додано до списку змін.', 'Nieuw record in de lijst gezet.') : t('Зміну додано до списку змін.', 'Wijziging in de lijst gezet.'));
    void bekijk(records, []);
  };
  const leeg = () => { setTekst(''); setPlan(null); setFouten([]); setFout(''); setUitslag(null); setLaatste(''); };
  // Після «Застосувати» таблиця поточних записів читає зону заново. · Na «Toepassen» leest de tabel de zone opnieuw.
  const [versie, setVersie] = useState(0);
  const pasToe = async () => {
    if (!plan) return;
    setBezig(true);
    try { const u = await c.toepassen(domein.id, gelezen.records, plan.samenvatting); setUitslag(u); setPlan(u.plan); setBevestig(false); setVersie((v) => v + 1); onGewijzigd(); }
    catch (e) { const nieuw = planUitFout(e); if (nieuw) setPlan(nieuw); setFout(foutTekst(e, t)); setBevestig(false); }
    finally { setBezig(false); }
  };
  const aantal = plan ? plan.toevoegen.length + plan.verwijderen.length : 0;
  return (
    <section className='edd-blok' aria-labelledby='edd-kop-zone'>
      <header className='edd-blok-kop'>
        <h3 id='edd-kop-zone'>{t('Записи зони', 'Records van de zone')}</h3>
        <InfoTip label={t('Як вписувати', 'Hoe invullen')} kaart={t('Записи: переглянути й змінити', 'Records: bekijken en wijzigen')} sluitLabel={t('Закрити', 'Sluiten')}>
          <Stappen stappen={[
            { icoon: 'tabel', tekst: t('Угорі — поточні записи зони. Фільтруйте за типом, ховайте колонки; натиск на рядок розгортає форму зміни на місці.', 'Bovenaan staan de huidige records. Filter per type, verberg kolommen; een tik op een rij opent het formulier ter plekke.'), naar: { veld: 'edd-records-zoek', label: t('До пошуку записів', 'Naar zoeken in records') } },
            { icoon: 'plus', tekst: t('«Додати запис» відкриває форму: тип і TTL — зі списку, вручну лише ім’я та значення.', '«Record toevoegen» opent het formulier: type en TTL uit een lijst, alleen naam en waarde typt u zelf.'), naar: { veld: 'edd-record-nieuw', label: t('Кнопка «Додати запис»', 'Knop «Record toevoegen»') } },
            { icoon: 'kopie', tekst: variabelen.ipv4 || variabelen.cnameDoel
              ? t(`Візьміть готовий запис: адреса нашого сервера «${variabelen.ipv4 || '—'}»${variabelen.cnameDoel ? `, ціль CNAME «${variabelen.cnameDoel}»` : ''} — уже підставлені.`, `Neem een kant-en-klaar record: adres van onze server «${variabelen.ipv4 || '—'}»${variabelen.cnameDoel ? `, CNAME-doel «${variabelen.cnameDoel}»` : ''} — al ingevuld.`)
              : t('Готових записів немає: сервер не знає своєї адреси (EIGEN_DOMEINEN_DOEL_IPV4).', 'Geen kant-en-klare records: de server kent zijn adres niet (EIGEN_DOMEINEN_DOEL_IPV4).'),
              naar: { veld: 'edd-gereed', label: t('Готові записи', 'Kant-en-klare records') } },
            { icoon: 'oog', tekst: <>{t('Після «Зберегти» одразу видно «було → стане». Для досвідчених — рядки на зразок ', 'Na «Bewaren» ziet u meteen «was → wordt». Voor gevorderden: regels als ')}<code>@ A 192.0.2.10</code>{t(' у згорнутому розділі нижче.', ' in het ingeklapte deel hieronder.')}</>,
              naar: { veld: 'edd-gevorderd', label: t('Розділ «Для досвідчених»', 'Deel «Voor gevorderden»') } },
            { icoon: 'vink', tekst: t('«Застосувати» — і підтвердьте. Перед зміною зберігається знімок, тож усе можна відкотити.', '«Toepassen» — en bevestig. Vooraf wordt een momentopname bewaard, dus terugdraaien kan.') },
          ]} tip={t('Інші записи вашої зони не чіпаються: змінюються лише пари «ім’я + тип» зі списку.', 'Andere records in uw zone blijven: alleen paren «naam + type» uit de lijst wijzigen.')} />
        </InfoTip>
      </header>
      <DnsRecords t={t} c={c} domein={domein} versie={versie} lang={lang} variabelen={variabelen} gewenst={gelezen.records} onPaar={paar} opgeschort={opgeschort} />
      <Gereed domein={domein} variabelen={variabelen} t={t} onVoeg={(regel) => { voeg(regel); setGeavanceerd(true); lichtOp('edd-gewenst'); }} />
      {laatste ? <p className='edd-melding is-goed' role='status'>{laatste}</p> : null}
      <details className='edd-gevorderd' id='edd-gevorderd' open={geavanceerd} onToggle={(e) => setGeavanceerd((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>{t('Для досвідчених: вставити рядки', 'Voor gevorderden: regels plakken')}{gelezen.records.length ? ` · ${gelezen.records.length}` : ''}</summary>
        <label className='edd-verborgen' htmlFor='edd-gewenst'>{t('Бажані записи', 'Gewenste records')}</label>
        <textarea id='edd-gewenst' className='edd-veld edd-tekstvak' rows={5} spellCheck={false} value={tekst} onChange={(e) => setTekst(e.target.value)}
          placeholder={'@ A 192.0.2.10\nwww CNAME @\n@ MX 10 mail\n@ TXT "v=spf1 -all" ttl=300'} />
        <p className='edd-stil'>{t('Один запис на рядок: ім’я, тип, значення; «ttl=300» у кінці — TTL. Пара «ім’я + тип» зі списку замінює такі самі в зоні.', 'Eén record per regel: naam, type, waarde; «ttl=300» aan het eind is de TTL. Een paar «naam + type» vervangt dezelfde in de zone.')}</p>
      </details>
      {fouten.length ? <ul className='edd-melding is-fout' role='alert'>{fouten.map((f) => <li key={f.regel}>{f.tekst}</li>)}</ul> : null}
      <div className='edd-acties'>
        <button type='button' id='edd-bekijk' className='edd-knop' onClick={() => void bekijk()} disabled={bezig}>{t('Показати «було → стане»', 'Toon «was → wordt»')}</button>
        {tekst.trim() ? <button type='button' className='edd-knop' onClick={leeg} disabled={bezig}>{t('Очистити список', 'Lijst wissen')}</button> : null}
        {plan && !plan.handmatig && aantal > 0 ? <button type='button' className='edd-knop is-hoofd' disabled={bezig || opgeschort} onClick={() => setBevestig(true)}>{t(`Застосувати (${aantal})`, `Toepassen (${aantal})`)}</button> : null}
      </div>
      {opgeschort ? <p className='edd-melding is-fout'>{t('Домен не активний, тому застосувати зміни не можна.', 'Het domein is niet actief, dus toepassen kan niet.')}</p> : null}
      {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
      {plan ? <Verschil plan={plan} zone={zone} t={t} /> : null}
      {plan?.handmatig && plan.kaarten?.length ? (
        <>
          <p className='edd-melding'>{domein.aanbieder === 'nicua'
            ? t('NIC.UA не має API для запису: внесіть ці зміни в панелі NIC.UA, потім знову натисніть «Показати».', 'NIC.UA heeft geen schrijf-API: voer deze wijzigingen in het paneel van NIC.UA in en tik daarna opnieuw op «Toon».')
            : t('Ручний режим: з’єднувача немає. Внесіть ці зміни в панелі вашого постачальника DNS, потім знову натисніть «Показати».', 'Handmatig: er is geen koppeling. Voer deze wijzigingen in bij uw DNS-aanbieder en tik daarna opnieuw op «Toon».')}</p>
          <Kaarten kaarten={plan.kaarten} t={t} />
        </>
      ) : null}
      {uitslag ? <Uitslag u={uitslag} zone={zone} t={t} /> : null}
      <BevestigDialoog open={bevestig && !!plan} lang={lang} bezig={bezig} id='edd-toepassen' aantal={aantal}
        titel={t(`Застосувати зміни до ${domein.domeinUnicode}?`, `Wijzigingen op ${domein.domeinUnicode} toepassen?`)}
        uitleg={t(`Постачальник ${aanbiederNaam(domein.aanbieder)} отримає ці зміни. Перед цим зберігається знімок поточної зони.`, `Aanbieder ${aanbiederNaam(domein.aanbieder)} krijgt deze wijzigingen. Vooraf wordt de huidige zone bewaard.`)}
        gevolgen={plan ? verschilRijen(plan, zone).slice(0, 6).map((r) => `${r.naam} ${r.type}: ${r.was.join(', ') || '—'} → ${r.wordt.join(', ') || '—'}`) : []}
        bevestigTekst={t('Застосувати', 'Toepassen')} annuleerTekst={t('Скасувати', 'Annuleren')} onBevestig={pasToe} onAnnuleer={() => setBevestig(false)} />
    </section>
  );
}

const tijd = (iso: string, lang: 'uk' | 'nl') => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(lang === 'nl' ? 'nl-NL' : 'uk-UA', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function MomentTab({ lang, t, c, domein, onGewijzigd }: Props) {
  const [lijst, setLijst] = useState<MomentopnameUi[] | null>(null);
  const [fout, setFout] = useState('');
  const [open, setOpen] = useState<{ id: string; plan: PlanUi } | null>(null);
  const [bevestig, setBevestig] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [uitslag, setUitslag] = useState<UitvoerUi | null>(null);
  const laad = useCallback(async () => { try { setLijst(await c.momentopnamen(domein.id)); } catch (e) { setFout(foutTekst(e, t)); setLijst([]); } }, [c, domein.id, t]);
  useEffect(() => { void laad(); }, [laad]);
  const bekijk = async (id: string) => {
    setFout(''); setUitslag(null); setBezig(true);
    try { setOpen({ id, plan: await c.herstelVoorbeeld(domein.id, id) }); } catch (e) { setFout(foutTekst(e, t)); } finally { setBezig(false); }
  };
  const herstel = async () => {
    if (!open) return;
    setBezig(true);
    try { const u = await c.herstel(domein.id, open.id, open.plan.samenvatting); setUitslag(u); setBevestig(false); setOpen(null); await laad(); onGewijzigd(); }
    catch (e) { const nieuw = planUitFout(e); if (nieuw) setOpen({ id: open.id, plan: nieuw }); setFout(foutTekst(e, t)); setBevestig(false); }
    finally { setBezig(false); }
  };
  const aantal = open ? open.plan.toevoegen.length + open.plan.verwijderen.length : 0;
  return (
    <section className='edd-blok' aria-labelledby='edd-kop-moment'>
      <header className='edd-blok-kop'>
        <h3 id='edd-kop-moment'>{t('Знімки зони', 'Momentopnamen van de zone')}</h3>
        <InfoTip label={t('Що таке знімок', 'Wat is een momentopname')} kaart={t('Знімки: кнопка «назад»', 'Momentopnamen: de knop «terug»')} sluitLabel={t('Закрити', 'Sluiten')}>
          <Stappen stappen={[
            { icoon: 'kopie', tekst: t('Знімок — копія всієї зони. Він робиться сам перед кожною зміною.', 'Een momentopname is een kopie van de hele zone. Hij ontstaat vanzelf vóór elke wijziging.') },
            { icoon: 'oog', tekst: t('«Переглянути» показує, що саме зміниться при відновленні.', '«Bekijken» toont wat herstel precies wijzigt.') },
            { icoon: 'vink', tekst: t('«Відновити» повертає зону; перед цим теж зберігається знімок.', '«Herstellen» zet de zone terug; ook dan wordt eerst een momentopname bewaard.') },
          ]} tip={t('Зберігаються 20 останніх знімків.', 'De laatste 20 momentopnamen blijven bewaard.')} />
        </InfoTip>
      </header>
      {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
      {uitslag ? <Uitslag u={uitslag} zone={domein.domeinAscii} t={t} /> : null}
      {lijst === null ? <p className='edd-stil'>{t('Завантаження знімків…', 'Momentopnamen laden…')}</p>
        : !lijst.length ? <p className='edd-stil'>{t('Знімків ще немає: перший з’явиться перед першою зміною.', 'Nog geen momentopnamen: de eerste ontstaat vóór de eerste wijziging.')}</p>
          : (
            <ul className='edd-rijen'>
              {lijst.map((m) => (
                <li key={m.id} className={`edd-rij${open?.id === m.id ? ' is-open' : ''}`}>
                  <span className='edd-rij-hoofd is-tekst'>
                    <span className='edd-rij-naam'>{tijd(m.aangemaaktOp, lang)}</span>
                    <span className='edd-stand'>{bronLabel(m.bron, t)} · {t(`${m.aantal} записів`, `${m.aantal} records`)}{m.samenvatting ? ` · ${m.samenvatting}` : ''}</span>
                  </span>
                  <button type='button' className='edd-knop is-klein' disabled={bezig} onClick={() => void bekijk(m.id)}>{t('Переглянути', 'Bekijken')}</button>
                  {open?.id === m.id ? (
                    <div className='edd-rij-onder'>
                      <Verschil plan={open.plan} zone={domein.domeinAscii} t={t} />
                      {aantal > 0 ? <button type='button' className='edd-knop is-gevaar' disabled={bezig || domein.status !== 'actief'} onClick={() => setBevestig(true)}>{t(`Відновити (${aantal})`, `Herstellen (${aantal})`)}</button> : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
      <BevestigDialoog open={bevestig && !!open} lang={lang} bezig={bezig} gevaarlijk id='edd-herstel' aantal={aantal}
        titel={t('Відновити зону з цього знімка?', 'Zone herstellen uit deze momentopname?')}
        uitleg={t('Зона стане такою, як у знімку. Поточний стан спершу збережеться окремим знімком.', 'De zone wordt zoals in de momentopname. De huidige stand wordt eerst apart bewaard.')}
        gevolgen={open ? verschilRijen(open.plan, domein.domeinAscii).slice(0, 6).map((r) => `${r.naam} ${r.type}: ${r.was.join(', ') || '—'} → ${r.wordt.join(', ') || '—'}`) : []}
        bevestigTekst={t('Відновити', 'Herstellen')} annuleerTekst={t('Скасувати', 'Annuleren')} onBevestig={herstel} onAnnuleer={() => setBevestig(false)} />
    </section>
  );
}

function BindTab({ t, c, domein }: Props) {
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  const [uit, setUit] = useState<{ bestandsnaam: string; tekst: string } | null>(null);
  const [invoer, setInvoer] = useState('');
  const [gelezen, setGelezen] = useState<{ aantal: number; overgeslagen: number; plan: PlanUi } | null>(null);
  const exporteer = async () => {
    setFout(''); setBezig(true);
    try {
      const b = await c.bindUit(domein.id); setUit(b);
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b.tekst], { type: 'text/dns' })); a.download = b.bestandsnaam;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } catch (e) { setFout(foutTekst(e, t)); } finally { setBezig(false); }
  };
  const leesIn = async () => {
    setFout(''); setGelezen(null); setBezig(true);
    try { const r = await c.bindIn(domein.id, invoer); setGelezen({ aantal: r.records.length, overgeslagen: r.overgeslagen, plan: r.plan }); }
    catch (e) { setFout(foutTekst(e, t)); } finally { setBezig(false); }
  };
  const bestand = async (f: File | undefined) => { if (!f) return; if (f.size > 262144) { setFout(foutTekst('BIND_TEKST_ONGELDIG', t)); return; } setInvoer(await f.text()); };
  return (
    <section className='edd-blok' aria-labelledby='edd-kop-bind'>
      <header className='edd-blok-kop'>
        <h3 id='edd-kop-bind'>{t('Файл зони BIND', 'BIND-zonebestand')}</h3>
        <InfoTip label={t('Навіщо BIND', 'Waarvoor BIND')} kaart={t('Файл BIND: копія й переїзд', 'BIND-bestand: kopie en overstap')} sluitLabel={t('Закрити', 'Sluiten')}>
          <Stappen stappen={[
            { icoon: 'kopie', tekst: t('«Експорт» — файл усієї зони: резервна копія чи переїзд до іншого постачальника.', '«Exporteren» — een bestand van de hele zone: reservekopie of overstap.') },
            { icoon: 'dns', tekst: t('Вставте файл від старого постачальника — нічого не запишеться, лише з’явиться знімок і різниця.', 'Plak het bestand van de oude aanbieder — er wordt niets geschreven, u krijgt een momentopname en het verschil.'), naar: { veld: 'edd-bind-in', label: t('До поля файлу', 'Naar het bestandsveld') } },
            { icoon: 'vink', tekst: t('Застосувати можна у вкладці «Знімки».', 'Toepassen kan in het tabblad «Momentopnamen».'), naar: { veld: 'edd-tab-momentopnamen', tab: 'momentopnamen', label: t('Знімки', 'Momentopnamen') } },
          ]} />
        </InfoTip>
      </header>
      {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
      <div className='edd-rij'>
        <span className='edd-rij-hoofd is-tekst'><span className='edd-rij-naam'>{`${domein.domeinAscii}.zone`}</span><span className='edd-stand'>{uit ? t(`Завантажено: ${uit.tekst.split('\n').length} рядків`, `Gedownload: ${uit.tekst.split('\n').length} regels`) : t('Поточна зона', 'Huidige zone')}</span></span>
        <button type='button' className='edd-knop is-klein' disabled={bezig} onClick={() => void exporteer()}>{t('Експорт', 'Exporteren')}</button>
      </div>
      {uit ? <pre className='edd-voorbeeld'>{uit.tekst.split('\n').slice(0, 12).join('\n')}</pre> : null}
      <label className='edd-verborgen' htmlFor='edd-bind-in'>{t('Текст файлу BIND', 'Tekst van het BIND-bestand')}</label>
      <textarea id='edd-bind-in' className='edd-veld edd-tekstvak' rows={4} spellCheck={false} value={invoer} onChange={(e) => setInvoer(e.target.value)} placeholder={'$ORIGIN voorbeeld.nl.\n@ 3600 IN A 192.0.2.10'} />
      <div className='edd-acties'>
        <label className='edd-knop'>{t('Вибрати файл', 'Bestand kiezen')}<input type='file' accept='.zone,.txt,.db,text/plain' className='edd-verborgen' onChange={(e) => void bestand(e.target.files?.[0])} /></label>
        <button type='button' className='edd-knop is-hoofd' disabled={bezig || !invoer.trim()} onClick={() => void leesIn()}>{t('Прочитати й порівняти', 'Lezen en vergelijken')}</button>
      </div>
      {gelezen ? (
        <>
          <p className='edd-melding is-goed' role='status'>{t(`Прочитано ${gelezen.aantal} записів, пропущено ${gelezen.overgeslagen} (SOA, невідомі типи або чужі імена). Збережено як знімок.`, `${gelezen.aantal} records gelezen, ${gelezen.overgeslagen} overgeslagen (SOA, onbekende types of vreemde namen). Bewaard als momentopname.`)}</p>
          <Verschil plan={gelezen.plan} zone={domein.domeinAscii} t={t} />
        </>
      ) : null}
    </section>
  );
}

const VELD_LABEL: Record<string, [string, string]> = {
  token: ['Токен API', 'API-token'], apikey: ['Ключ API', 'API-sleutel'], secretapikey: ['Секретний ключ API', 'Geheime API-sleutel'],
  login: ['Ім’я входу', 'Inlognaam'], privateKey: ['Приватний ключ (PEM)', 'Privésleutel (PEM)'],
  applicationKey: ['Ключ застосунку', 'Applicatiesleutel'], applicationSecret: ['Секрет застосунку', 'Applicatiegeheim'], consumerKey: ['Ключ споживача', 'Consumentensleutel'],
  apiUser: ['Користувач API', 'API-gebruiker'], apiKey: ['Ключ API', 'API-sleutel'], userName: ['Ім’я облікового запису', 'Accountnaam'],
  authToken: ['Токен доступу', 'Toegangstoken'], domainId: ['Номер домену в adm.tools', 'Domeinnummer in adm.tools'],
  zoneId: ['Ідентифікатор зони', 'Zone-id'], eindpunt: ['Область (eu, ca, us)', 'Regio (eu, ca, us)'], clientIp: ['Дозволена адреса IPv4', 'Toegestaan IPv4-adres'],
  namen: ['Сервери імен', 'Naamservers'],
};

function KoppelingTab({ lang, t, c, domein, onGewijzigd }: Props) {
  const [stand, setStand] = useState<KoppelingStandUi | undefined>(undefined);
  const [aanbieder, setAanbieder] = useState<string>(domein.aanbieder || 'desec');
  const [etiket, setEtiket] = useState('');
  const [geheim, setGeheim] = useState<Record<string, string>>({});
  const [openC, setOpenC] = useState<Record<string, string>>({});
  const [controleer, setControleer] = useState(true);
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  const [bezig, setBezig] = useState(false);
  useEffect(() => { c.koppelingStand(domein.id).then(setStand, (e) => { setFout(foutTekst(e, t)); setStand(null); }); }, [c, domein.id, t]);
  const gVelden = GEHEIM_VELDEN[aanbieder as keyof typeof GEHEIM_VELDEN] ?? [];
  const oVelden = OPEN_VELDEN[aanbieder as keyof typeof OPEN_VELDEN] ?? [];
  const ontbreekt = [...gVelden.filter((v) => veldVerplicht(v) && !geheim[veldNaam(v)]?.trim()), ...oVelden.filter((v) => veldVerplicht(v) && !openC[veldNaam(v)]?.trim())];
  const kies = (id: string) => { setAanbieder(id); setGeheim({}); setOpenC({}); setFout(''); };
  const maak = async (e: React.FormEvent) => {
    e.preventDefault(); setFout(''); setMelding('');
    if (ontbreekt.length) { setFout(t(`Заповніть поле: ${ontbreekt.map((v) => VELD_LABEL[veldNaam(v)]?.[0] ?? v).join(', ')}.`, `Vul het veld in: ${ontbreekt.map((v) => VELD_LABEL[veldNaam(v)]?.[1] ?? v).join(', ')}.`)); return; }
    setBezig(true);
    const schoon = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    try {
      const u = await c.koppelingMaken(domein.id, { aanbieder, etiket: etiket.trim(), geheim: schoon(geheim), openbareConfig: schoon(openC), controleer });
      setGeheim({});
      const ctl = u.controle;
      setMelding(!ctl ? t('З’єднувач збережено. Перевірку зони пропущено.', 'Koppeling bewaard. Zonecontrole overgeslagen.')
        : ctl.goed ? t(`З’єднувач збережено й перевірено: зона читається, ${ctl.records} записів.`, `Koppeling bewaard en gecontroleerd: de zone is leesbaar, ${ctl.records} records.`)
          : t(`З’єднувач збережено, але перевірка не вдалася: ${foutTekst(ctl.code, t)}`, `Koppeling bewaard, maar de controle mislukte: ${foutTekst(ctl.code, t)}`));
      setStand(await c.koppelingStand(domein.id)); onGewijzigd();
    } catch (er) { setFout(foutTekst(er, t)); } finally { setBezig(false); }
  };
  const info = (id: string) => (DNS_AANBIEDER_INFO as Record<string, { naam: string; merk: string; site: string }>)[id];
  return (
    <section className='edd-blok' aria-labelledby='edd-kop-koppeling'>
      <header className='edd-blok-kop'>
        <h3 id='edd-kop-koppeling'>{t('З’єднувач із постачальником DNS', 'Koppeling met de DNS-aanbieder')}</h3>
        <InfoTip label={t('Як працює з’єднувач', 'Hoe werkt de koppeling')} kaart={t('Підключити постачальника DNS', 'De DNS-aanbieder koppelen')} sluitLabel={t('Закрити', 'Sluiten')}>
          <Stappen stappen={[
            { icoon: 'dns', tekst: t('Оберіть свого постачальника DNS — там, де куплено домен або де лежить зона.', 'Kies uw DNS-aanbieder — waar het domein gekocht is of waar de zone staat.'), naar: { veld: 'edd-aanbieders', label: t('До списку постачальників', 'Naar de aanbieders') } },
            { icoon: 'sleutel', tekst: t('У кабінеті постачальника створіть ключ API лише з правом на DNS цього домену й вставте сюди.', 'Maak in het portaal van de aanbieder een API-sleutel met alleen DNS-recht voor dit domein en plak hem hier.'), naar: { veld: 'edd-geheim-velden', label: t('До поля ключа', 'Naar het sleutelveld') } },
            { icoon: 'slot', tekst: t('Ключ шифрується ключем вашого сховища й більше ніколи не показується. Збереження просить ключ доступу.', 'De sleutel wordt versleuteld met uw kluissleutel en nooit meer getoond. Bewaren vraagt uw passkey.') },
            { icoon: 'oog', tekst: t('«Одразу перевірити» лише читає зону, нічого не змінює.', '«Meteen controleren» leest de zone alleen, er wijzigt niets.') },
          ]} tip={t('NIC.UA без API для запису: зміни прийдуть як картки для копіювання. Новий з’єднувач замінює попередній.', 'NIC.UA heeft geen schrijf-API: wijzigingen komen als kaarten om te kopiëren. Een nieuwe koppeling vervangt de vorige.')} />
        </InfoTip>
      </header>
      {stand === undefined ? <p className='edd-stil'>{t('Завантаження стану…', 'Stand laden…')}</p> : stand ? (
        <div className='edd-rij'>
          <span className='edd-rij-hoofd is-tekst'>
            <span className='edd-rij-naam'>{info(stand.aanbieder)?.merk ? <Merk merk={info(stand.aanbieder)!.merk} naam={aanbiederNaam(stand.aanbieder)} maat={16} vorm='gliefje' terugval={null} /> : null}{aanbiederNaam(stand.aanbieder)} · {stand.etiket}</span>
            <span className={`edd-stand${stand.laatsteFout ? ' is-fout' : stand.laatstGoedOp ? ' is-goed' : ''}`}>
              {stand.laatsteFout ? foutTekst(stand.laatsteFout, t) : stand.laatstGoedOp ? t(`Остання вдала перевірка: ${tijd(stand.laatstGoedOp, lang)}`, `Laatste geslaagde controle: ${tijd(stand.laatstGoedOp, lang)}`) : t('Ще не перевірено', 'Nog niet gecontroleerd')}
            </span>
          </span>
        </div>
      ) : <p className='edd-stil'>{t('З’єднувача немає — домен у ручному режимі.', 'Geen koppeling — het domein staat op handmatig.')}</p>}
      {melding ? <p className='edd-melding is-goed' role='status'>{melding}</p> : null}
      <form className='edd-vorm' onSubmit={maak}>
        <div className='edd-aanbieders' id='edd-aanbieders' role='radiogroup' aria-label={t('Постачальник', 'Aanbieder')}>
          {Object.keys(DNS_AANBIEDER_INFO).map((id) => (
            <button key={id} type='button' role='radio' aria-checked={aanbieder === id} className={`edd-aanbieder${aanbieder === id ? ' is-actief' : ''}`} onClick={() => kies(id)}>
              {info(id).merk ? <Merk merk={info(id).merk} naam={info(id).naam} maat={16} vorm='gliefje' terugval={null} /> : null}<span>{info(id).naam}</span>
            </button>
          ))}
        </div>
        <label className='edd-veldrij'><span>{t('Назва з’єднувача', 'Naam van de koppeling')}</span>
          <input className='edd-veld' value={etiket} maxLength={80} onChange={(e) => setEtiket(e.target.value)} placeholder={info(aanbieder)?.naam} /></label>
        <div id='edd-geheim-velden' className='edd-vorm'>
        {gVelden.map((v) => {
          const n = veldNaam(v); const pem = PEM_VELDEN.includes(n);
          return (
            <div key={n} className='edd-veldrij'>
              <span id={`edd-g-${n}`}>{t(VELD_LABEL[n]?.[0] ?? n, VELD_LABEL[n]?.[1] ?? n)}{veldVerplicht(v) ? '' : t(' (необов’язково)', ' (optioneel)')}</span>
              <GeheimInvoer lang={lang} value={geheim[n] ?? ''} onChange={(w) => setGeheim((g) => ({ ...g, [n]: w }))} ariaLabelledBy={`edd-g-${n}`} soort='dns-sleutel'
                max={pem ? 8192 : 512} rijen={pem ? 5 : undefined} data={{ 'edd-geheim': n }} />
            </div>
          );
        })}
        </div>
        {oVelden.map((v) => {
          const n = veldNaam(v);
          return (
            <label key={n} className='edd-veldrij'><span>{t(VELD_LABEL[n]?.[0] ?? n, VELD_LABEL[n]?.[1] ?? n)}{veldVerplicht(v) ? '' : t(' (необов’язково)', ' (optioneel)')}</span>
              <input className='edd-veld' value={openC[n] ?? ''} maxLength={64} spellCheck={false} onChange={(e) => setOpenC((o) => ({ ...o, [n]: e.target.value }))} /></label>
          );
        })}
        {aanbieder === 'nicua' ? <p className='edd-stil'>{t('Для NIC.UA ключ не потрібен: зона читається з серверів імен ns10–ns12.uadns.com.', 'Voor NIC.UA is geen sleutel nodig: de zone wordt gelezen van de naamservers ns10–ns12.uadns.com.')}</p> : null}
        <label className='edd-vink'><input type='checkbox' checked={controleer} onChange={(e) => setControleer(e.target.checked)} />{t('Одразу перевірити зону (лише читання)', 'Meteen de zone controleren (alleen lezen)')}</label>
        {fout ? <p className='edd-melding is-fout' role='alert'>{fout}</p> : null}
        <div className='edd-acties'>
          <button type='submit' className='edd-knop is-hoofd' disabled={bezig || domein.status !== 'actief'}>{bezig ? t('Зберігаю…', 'Bewaren…') : stand ? t('Замінити з’єднувач', 'Koppeling vervangen') : t('Підключити', 'Koppelen')}</button>
        </div>
      </form>
    </section>
  );
}
