// DOMEIN-001, частина 4.12 — форма одного запису DNS замість рядка «@ A 198.51.100.24» (орієнтир — Cloudflare): тип і TTL
// зі списку, вручну лише унікальні значення (ім’я, значення, поля типу), перевірка на льоту з причиною, швидкий вибір змінних
// сервера. «Зберегти» кладе зміну в наявний список «було → стане»; на сервер вона йде лише після «Застосувати».
// DOMEIN-001, deel 4.12 — formulier voor één DNS-record in plaats van een regel: type en TTL uit een lijst, alleen unieke waarden
// typen, directe controle met reden, snelle keuze uit servervariabelen. «Bewaren» zet de wijziging in de lijst «was → wordt».
import { useId, useMemo, useState, type FormEvent, type ReactElement } from 'react';
import { InfoTip } from '../InfoTip';
import { BevestigDialoog } from '../platform/BevestigDialoog';
import { Stappen } from './DomeinHulp';
import Keuzelijst, { type Keuze } from './Keuzelijst';
import type { DnsRecordUi } from './eigen-domein-dns-client';
import { toonNaam, type VariabelenUi } from './eigen-domein-stand-client';
import {
  ALLE_TYPES, TYPE_UITLEG, TTL_KEUZES, LEGE_VORM, typeStaat, ttlStaat, ttlSec, controleer, naarRecord, vanRecord, paarWijziging,
  type Vorm, type Veld, type PaarSet, type Tw, type CaaTag,
} from './dns-recordvorm';

type T = (uk: string, nl: string) => string;
type Rij = { naam: string; type: string; waarde: string; ttl: number; prioriteit?: number };
type Props = {
  t: T; lang: 'uk' | 'nl'; zone: string; zoneUnicode: string; aanbieder: string | null; variabelen: VariabelenUi;
  rijen: readonly Rij[]; gewenst: readonly DnsRecordUi[]; oud: Rij | null; opgeschort?: boolean;
  onOpslaan: (sets: PaarSet[], wat: 'nieuw' | 'gewijzigd' | 'weg') => void; onSluit: () => void;
};

const SNEL_WAARDE: Record<string, (v: VariabelenUi) => Array<[string, Tw]>> = {
  A: (v) => (v.ipv4 ? [[v.ipv4, ['Адреса нашого сервера', 'Adres van onze server']]] : []),
  AAAA: (v) => (v.ipv6 ? [[v.ipv6, ['IPv6 нашого сервера', 'IPv6 van onze server']]] : []),
  CNAME: (v) => (v.cnameDoel ? [[v.cnameDoel, ['Ціль нашого сервера', 'Doel van onze server']]] : []),
  CAA: () => [['letsencrypt.org', ['Let’s Encrypt', 'Let’s Encrypt']]],
  TXT: () => [['v=spf1 mx -all', ['SPF: пошта лише з MX', 'SPF: mail alleen via MX']]],
};

export default function DnsRecordVorm({ t, lang, zone, zoneUnicode, aanbieder, variabelen, rijen, gewenst, oud, opgeschort, onOpslaan, onSluit }: Props) {
  const id = useId().replace(/:/g, '');
  const [v, setV] = useState<Vorm>(() => (oud ? vanRecord(oud, zone) : { ...LEGE_VORM, ttl: aanbieder === 'desec' ? '3600' : 'auto' }));
  const [aangeraakt, setAangeraakt] = useState<Partial<Record<Veld, boolean>>>({});
  const [poging, setPoging] = useState(false);
  const [melding, setMelding] = useState<Tw | null>(null);
  const [bevestig, setBevestig] = useState(false);
  const zet = (veld: keyof Vorm, w: string) => { setV((x) => ({ ...x, [veld]: w })); setMelding(null); };
  const raak = (veld: Veld) => setAangeraakt((a) => ({ ...a, [veld]: true }));
  const uitslag = useMemo(() => controleer(v, zone, rijen, oud), [v, zone, rijen, oud]);
  const tw = (x?: Tw) => (x ? t(x[0], x[1]) : '');
  const toon = (veld: Veld) => {
    const f = uitslag.fouten[veld];
    const zichtbaar = poging || aangeraakt[veld] || (veld === 'waarde' ? v.waarde.trim() : veld === 'naam' ? v.naam.trim() : true);
    return f && zichtbaar ? { soort: 'fout' as const, tekst: tw(f) } : uitslag.waarschuwingen[veld] ? { soort: 'let' as const, tekst: tw(uitslag.waarschuwingen[veld]) } : null;
  };
  const kanWeg = oud ? !paarWijziging(gewenst, rijen, oud, null).fout : false;
  const wegReden = oud && !kanWeg ? tw(paarWijziging(gewenst, rijen, oud, null).fout) : '';

  const typeKeuzes: Keuze[] = ALLE_TYPES.map((ty) => { const s = typeStaat(ty, aanbieder); return { id: ty, tekst: ty, sub: TYPE_UITLEG[ty] ? tw(TYPE_UITLEG[ty]) : undefined, actief: s.actief, reden: tw(s.reden) }; });
  const ttlKeuzes: Keuze[] = TTL_KEUZES.map((k) => { const s = ttlStaat(k.id, aanbieder); return { id: k.id, tekst: tw(k.label), sub: k.id === 'auto' ? t('Стандарт сервера, 1 год', 'Serverstandaard, 1 uur') : undefined, actief: s.actief, reden: tw(s.reden) }; });
  if (!TTL_KEUZES.some((k) => k.id === v.ttl)) ttlKeuzes.push({ id: v.ttl, tekst: t(`${ttlSec(v.ttl)} с (поточний)`, `${ttlSec(v.ttl)} s (huidig)`), actief: true });
  const ttlUit = aanbieder === 'admtools';

  const opslaan = (e?: FormEvent) => {
    e?.preventDefault(); setPoging(true);
    if (Object.keys(uitslag.fouten).length) { setMelding(['Виправте позначені поля.', 'Verbeter de gemarkeerde velden.']); window.setTimeout(() => document.querySelector<HTMLElement>(`#${id}-vorm [aria-invalid="true"]`)?.focus(), 0); return; }
    const r = naarRecord(v, zone);
    const w = paarWijziging(gewenst, rijen, oud, r);
    if (w.fout) { setMelding(w.fout); return; }
    onOpslaan(w.sets, oud ? 'gewijzigd' : 'nieuw');
  };
  const verwijder = () => {
    if (!oud) return;
    const w = paarWijziging(gewenst, rijen, oud, null);
    setBevestig(false);
    if (w.fout) { setMelding(w.fout); return; }
    onOpslaan(w.sets, 'weg');
  };

  const veld = (naam: Veld, label: string, invoer: ReactElement, onder?: string) => {
    const m = toon(naam);
    return (
      <div className={`edd-veldrij edd-vorm-veld is-${naam}`}>
        <label htmlFor={`${id}-${naam}`}><span>{label}</span></label>
        {invoer}
        {onder ? <small className='edd-vorm-hint'>{onder}</small> : null}
        {m ? <small id={`${id}-${naam}-m`} className={`edd-vorm-melding is-${m.soort}`} role={m.soort === 'fout' ? 'alert' : undefined}>{m.tekst}</small> : null}
      </div>
    );
  };
  const tekstVeld = (naam: 'waarde' | 'prioriteit' | 'gewicht' | 'poort', p: { plaats?: string; modus?: 'numeric' | 'text' | 'decimal'; max?: number } = {}) => {
    const m = toon(naam);
    return (
      <input id={`${id}-${naam}`} className='edd-veld' value={v[naam]} onChange={(e) => zet(naam, e.target.value)} onBlur={() => raak(naam)}
        inputMode={p.modus ?? 'text'} placeholder={p.plaats} maxLength={p.max ?? 2048} autoComplete='off' autoCapitalize='off' spellCheck={false}
        aria-invalid={m?.soort === 'fout' || undefined} aria-describedby={m ? `${id}-${naam}-m` : undefined} />
    );
  };
  const waardeLabel = v.type === 'A' ? t('Адреса IPv4', 'IPv4-adres') : v.type === 'AAAA' ? t('Адреса IPv6', 'IPv6-adres') : v.type === 'MX' ? t('Поштовий сервер', 'Mailserver')
    : v.type === 'CNAME' || v.type === 'NS' || v.type === 'SRV' ? t('Ціль', 'Doel') : v.type === 'CAA' ? t('Значення', 'Waarde') : t('Текст', 'Tekst');
  const plaats = v.type === 'A' ? '192.0.2.10' : v.type === 'AAAA' ? '2001:db8::10' : v.type === 'TXT' ? 'v=spf1 -all' : v.type === 'CAA' ? (v.caaTag === 'iodef' ? 'mailto:beheer@voorbeeld.nl' : 'letsencrypt.org') : 'app.voorbeeld.nl';
  const snel = (SNEL_WAARDE[v.type]?.(variabelen) ?? []).filter(([w]) => !(v.type === 'CAA' && v.caaTag === 'iodef') && w !== v.waarde.trim());
  const naamMelding = toon('naam');

  return (
    <form className='edd-vorm' id={`${id}-vorm`} onSubmit={opslaan} noValidate aria-labelledby={`${id}-kop`} data-record-vorm={oud ? 'wijzig' : 'nieuw'}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !bevestig) { e.preventDefault(); onSluit(); } }}>
      <header className='edd-blok-kop'>
        <h4 id={`${id}-kop`}>{oud ? t(`Змінити запис ${oud.type}`, `Record ${oud.type} wijzigen`) : t('Новий запис', 'Nieuw record')}</h4>
        <InfoTip label={t('Як заповнити запис', 'Hoe een record invullen')} kaart={t('Запис DNS: поля', 'DNS-record: velden')} sluitLabel={t('Закрити', 'Sluiten')}>
          <Stappen stappen={[
            { icoon: 'dns', tekst: t('Тип — зі списку. Неактивні типи наш сервер чи ваш постачальник поки не пише; у списку сказано чому.', 'Type — uit de lijst. Uitgeschakelde typen schrijven onze server of uw aanbieder nog niet; de lijst zegt waarom.'), naar: { veld: `${id}-type`, label: t('До типу', 'Naar het type') } },
            { icoon: 'boom', tekst: t(`Ім’я — лише початок: «www», «пошта» або «@» для самого домену. Кінець «.${zoneUnicode}» додається сам.`, `Naam — alleen het begin: «www», «mail» of «@» voor het domein zelf. Het einde «.${zoneUnicode}» komt er vanzelf bij.`), naar: { veld: `${id}-naam`, label: t('До імені', 'Naar de naam') } },
            { icoon: 'kopie', tekst: t('Значення перевіряється одразу; кнопки під полем підставляють адресу нашого сервера.', 'De waarde wordt meteen gecontroleerd; knoppen onder het veld vullen het adres van onze server in.'), naar: { veld: `${id}-waarde`, label: t('До значення', 'Naar de waarde') } },
            { icoon: 'oog', tekst: t('«Зберегти» кладе зміну в список «було → стане». На сервер вона піде лише після «Застосувати».', '«Bewaren» zet de wijziging in de lijst «was → wordt». Naar de server gaat ze pas na «Toepassen».') },
          ]} tip={t('Коментар до запису поки не зберігається: сервер не має для нього поля.', 'Een opmerking bij het record wordt nog niet bewaard: de server heeft er geen veld voor.')} />
        </InfoTip>
      </header>
      <div className='edd-vorm-rooster'>
        <Keuzelijst id={`${id}-type`} label={t('Тип', 'Type')} waarde={v.type} keuzes={typeKeuzes} onKies={(ty) => { setV((x) => ({ ...x, type: ty, waarde: !oud && x.type !== ty ? '' : x.waarde })); setMelding(null); }} />
        <div className='edd-veldrij edd-vorm-veld is-naam'>
          <label htmlFor={`${id}-naam`}><span>{t('Ім’я', 'Naam')}</span></label>
          <span className='edd-naamveld'>
            <input id={`${id}-naam`} className='edd-veld' value={v.naam} onChange={(e) => zet('naam', e.target.value)} onBlur={() => raak('naam')} placeholder='@'
              autoComplete='off' autoCapitalize='off' spellCheck={false} maxLength={200} aria-invalid={naamMelding?.soort === 'fout' || undefined} aria-describedby={`${id}-naam-h${naamMelding ? ` ${id}-naam-m` : ''}`} />
            <span className='edd-naam-zone' aria-hidden='true'>.{zoneUnicode}</span>
          </span>
          <small id={`${id}-naam-h`} className='edd-vorm-hint'>{t(`@ = сам домен · повне ім’я: ${v.naam.trim() && v.naam.trim() !== '@' ? `${v.naam.trim()}.` : ''}${zoneUnicode}`, `@ = het domein zelf · volledige naam: ${v.naam.trim() && v.naam.trim() !== '@' ? `${v.naam.trim()}.` : ''}${zoneUnicode}`)}</small>
          {naamMelding ? <small id={`${id}-naam-m`} className={`edd-vorm-melding is-${naamMelding.soort}`} role={naamMelding.soort === 'fout' ? 'alert' : undefined}>{naamMelding.tekst}</small> : null}
        </div>
        {v.type === 'MX' || v.type === 'SRV' ? veld('prioriteit', t('Пріоритет', 'Prioriteit'), tekstVeld('prioriteit', { modus: 'numeric', max: 5, plaats: '10' }), t('Менше число — вищий пріоритет', 'Lager getal — hogere prioriteit')) : null}
        {v.type === 'SRV' ? veld('gewicht', t('Вага', 'Gewicht'), tekstVeld('gewicht', { modus: 'numeric', max: 5, plaats: '5' })) : null}
        {v.type === 'SRV' ? veld('poort', t('Порт', 'Poort'), tekstVeld('poort', { modus: 'numeric', max: 5, plaats: '5060' })) : null}
        {v.type === 'CAA' ? (
          <>
            <Keuzelijst id={`${id}-caavlag`} label={t('Прапорець', 'Vlag')} waarde={v.caaVlag} onKies={(x) => zet('caaVlag', x)}
              keuzes={[{ id: '0', tekst: t('0 — звичайний', '0 — gewoon'), actief: true }, { id: '128', tekst: t('128 — критичний', '128 — kritiek'), actief: true }]} />
            <Keuzelijst id={`${id}-caatag`} label={t('Мітка', 'Label')} waarde={v.caaTag} onKies={(x) => zet('caaTag', x as CaaTag)}
              keuzes={[{ id: 'issue', tekst: 'issue', sub: t('Хто видає сертифікати', 'Wie certificaten uitgeeft'), actief: true }, { id: 'issuewild', tekst: 'issuewild', sub: t('Для сертифікатів «*»', 'Voor «*»-certificaten'), actief: true }, { id: 'iodef', tekst: 'iodef', sub: t('Куди писати про порушення', 'Waar meldingen heen gaan'), actief: true }]} />
          </>
        ) : null}
        {veld('waarde', waardeLabel, v.type === 'TXT'
          ? <textarea id={`${id}-waarde`} className='edd-veld edd-tekstvak' rows={3} value={v.waarde} onChange={(e) => zet('waarde', e.target.value)} onBlur={() => raak('waarde')} placeholder={plaats} spellCheck={false} maxLength={2048}
              aria-invalid={toon('waarde')?.soort === 'fout' || undefined} aria-describedby={toon('waarde') ? `${id}-waarde-m` : undefined} />
          : tekstVeld('waarde', { plaats, modus: v.type === 'A' ? 'decimal' : 'text' }))}
        {snel.length ? (
          <div className='edd-snel' role='group' aria-label={t('Швидкий вибір значення', 'Snel een waarde kiezen')}>
            {snel.map(([w, l]) => <button key={w} type='button' className='edd-knop is-klein is-plat' onClick={() => { zet('waarde', w); raak('waarde'); }}>{tw(l)}: <code>{w}</code></button>)}
          </div>
        ) : null}
        <Keuzelijst id={`${id}-ttl`} label='TTL' waarde={v.ttl} keuzes={ttlKeuzes} onKies={(x) => zet('ttl', x)} uit={ttlUit} hint={ttlUit ? t('API admin.tools не задає TTL.', 'De API van admin.tools stelt geen TTL in.') : undefined} />
      </div>
      {melding ? <p className='edd-melding is-fout' role='alert'>{tw(melding)}</p> : null}
      <p className='edd-stil edd-vorm-noot'>{t('Зміна потрапить у список «було → стане» нижче; на сервер — лише після «Застосувати».', 'De wijziging komt in de lijst «was → wordt» hieronder; naar de server pas na «Toepassen».')}</p>
      <div className='edd-acties edd-vorm-acties'>
        <button type='submit' className='edd-knop is-hoofd' disabled={opgeschort}>{t('Зберегти', 'Bewaren')}</button>
        <button type='button' className='edd-knop' onClick={onSluit}>{t('Скасувати', 'Annuleren')}</button>
        {oud ? <button type='button' className='edd-knop is-gevaar edd-vorm-weg' disabled={opgeschort || !kanWeg} title={wegReden || undefined} aria-describedby={wegReden ? `${id}-weg-r` : undefined} onClick={() => setBevestig(true)}>{t('Видалити', 'Verwijderen')}</button> : null}
      </div>
      {wegReden ? <p id={`${id}-weg-r`} className='edd-stil edd-vorm-hint'>{wegReden}</p> : null}
      <BevestigDialoog open={bevestig && !!oud} lang={lang} id='edd-record-weg' gevaarlijk
        titel={t(`Видалити запис ${oud?.type ?? ''} ${oud ? toonNaam(oud.naam) : ''}?`, `Record ${oud?.type ?? ''} ${oud ? toonNaam(oud.naam) : ''} verwijderen?`)}
        uitleg={t('Запис потрапить у список змін як «видалити». Із зони він зникне лише після «Застосувати».', 'Het record komt in de lijst als «weg». Uit de zone verdwijnt het pas na «Toepassen».')}
        gevolgen={oud ? [`${toonNaam(oud.naam)} ${oud.type} ${oud.prioriteit !== undefined ? `${oud.prioriteit} ` : ''}${oud.waarde}`] : []}
        bevestigTekst={t('Видалити', 'Verwijderen')} annuleerTekst={t('Скасувати', 'Annuleren')} onBevestig={verwijder} onAnnuleer={() => setBevestig(false)} />
    </form>
  );
}
