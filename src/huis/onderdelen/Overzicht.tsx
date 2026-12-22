// Overzicht: kanaal, eerlijke lege toestand, kerncijfers ALLEEN uit waarnemingen (temperatuur met bron/tijd, licht aan als ACK'd,
// energie gemeten, beveiliging «onbekend» zonder officiële status), scènes, kleine plattegrond, drie recente gebeurtenissen.
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Gauge, Lightbulb, MailOpen, Plug, ShieldCheck, Sparkles, Thermometer } from 'lucide-react';
import { VERSHEID_LABEL, versheid, type Apparaat } from '../../../shared/huis-model';
import type { OnderdeelProps } from '../HuisPagina';
import { HuisFout, huisClient, idem } from '../huis-client';
import { foutTekst, gebeurtenisBerichtTekst, gebeurtenisBronTekst, geledenTekst, hoofdTekst, toestandVan, tr } from '../tekst';
import { useIsMaquette } from '../../thema/gebruikThema';
import Plattegrond from './Plattegrond';

export default function Overzicht({ lang, smal, woningId, ov, vernieuw, toon, naarTab }: OnderdeelProps) {
  const isMaquette = useIsMaquette();
  const [bezig, setBezig] = useState('');
  const aparaten = ov.apparaten;
  const temp = useMemo(() => aparaten.map((a) => ({ a, t: toestandVan(a, 'temperatuur') })).filter((x) => x.t && typeof x.t.waarde === 'number'), [aparaten]);
  const lichten = useMemo(() => aparaten.filter((a) => a.soort === 'light'), [aparaten]);
  const lichtAan = lichten.filter((a) => toestandVan(a, 'aan')?.waarde === true && versheid(toestandVan(a, 'aan')) === 'vers');
  const vermogen = useMemo(() => aparaten.map((a) => toestandVan(a, 'vermogen')).filter((t) => t && typeof t.waarde === 'number' && versheid(t) === 'vers'), [aparaten]);
  const energie = useMemo(() => aparaten.map((a) => toestandVan(a, 'energie')).filter((t) => t && typeof t.waarde === 'number' && versheid(t) === 'vers'), [aparaten]);
  const meters = aparaten.filter((a) => a.mogelijkheden.some((m) => m.soort === 'energie' || m.soort === 'vermogen')).length;
  const alarm = aparaten.find((a) => a.mogelijkheden.some((m) => m.soort === 'alarm'));
  const alarmT = alarm ? toestandVan(alarm, 'alarm') : undefined;
  const verouderdAantal = useMemo(
    () => aparaten.filter((a) => {
      const m = a.mogelijkheden[0];
      const t = m ? toestandVan(a, m.soort) : undefined;
      return !t || versheid(t) !== 'vers';
    }).length,
    [aparaten],
  );
  const huisZin = useMemo(() => {
    if (!ov.integraties.length) {
      return tr(lang, 'Оселя в очікуванні: підключіть шлюз, щоб бачити реальний стан кімнат і пристроїв.', 'Woning in afwachting: koppel een gateway om de actuele staat van kamers en apparaten te zien.');
    }
    const delen: string[] = [];
    if (lichten.length) {
      delen.push(
        lichtAan.length
          ? tr(lang, `увімкнено світла: ${lichtAan.length} з ${lichten.length}`, `${lichtAan.length} van ${lichten.length} lampen aan`)
          : tr(lang, 'усе підтверджене світло вимкнено', 'alle bevestigde verlichting is uit'),
      );
    }
    if (temp.length && versheid(temp[0].t) === 'vers') {
      delen.push(`${temp[0].a.naam}: ${temp[0].t!.waarde} ${temp[0].t!.eenheid}`);
    }
    if (vermogen.length) {
      const watt = vermogen.reduce((s, t) => s + Number(t!.waarde), 0).toFixed(0);
      delen.push(tr(lang, `потужність ${watt} W`, `vermogen ${watt} W`));
    }
    if (verouderdAantal > 0) {
      delen.push(tr(lang, `${verouderdAantal} пристр. без свіжого контакту`, `${verouderdAantal} apparaten zonder recent contact`));
    }
    return delen.length
      ? delen.join(' · ')
      : tr(lang, 'Очікуємо перші підтверджені показання від підключеного шлюзу.', 'Wachten op de eerste bevestigde metingen van de gekoppelde gateway.');
  }, [ov.integraties.length, lang, lichten.length, lichtAan.length, temp, vermogen, verouderdAantal]);
  const kamerSnel = useMemo(
    () =>
      ov.ruimtes.slice(0, 6).map((r) => {
        const inR = aparaten.filter((a) => a.ruimteId === r.id);
        const aanR = inR.filter((a) => a.soort === 'light' && toestandVan(a, 'aan')?.waarde === true && versheid(toestandVan(a, 'aan')) === 'vers').length;
        const tempR = inR.map((a) => toestandVan(a, 'temperatuur')).find((t) => t && typeof t.waarde === 'number' && versheid(t) === 'vers');
        return { id: r.id, naam: r.naam, totaal: inR.length, aanR, tempR };
      }),
    [ov.ruimtes, aparaten],
  );
  const runScene = async (id: string) => {
    setBezig(id);
    try { const r = await huisClient.sceneUitvoeren(woningId, id, idem('scene')); toon(r.uitkomst === 'voltooid' ? tr(lang, 'Сцену виконано й підтверджено.', 'Scène uitgevoerd en bevestigd.') : r.uitkomst === 'gedeeltelijk' ? tr(lang, 'Сцену виконано частково — див. Сцени.', 'Scène gedeeltelijk — zie Scènes.') : tr(lang, 'Сцена не виконана — див. Сцени.', 'Scène mislukt — zie Scènes.')); await vernieuw(); }
    catch (e) { toon(foutTekst(lang, e instanceof HuisFout ? e.code : 'FOUT'), 'fout'); } finally { setBezig(''); }
  };
  // SEC-002 (g02, opm. 12): een open uitnodiging voor een ANDERE woning staat alleen onder «Налаштування» — hier een herinnering.
  const [uitnodigingen, setUitnodigingen] = useState(0);
  useEffect(() => { let actief = true; huisClient.uitnodigingenVoorMij().then((l) => { if (actief) setUitnodigingen(l.length); }).catch(() => undefined); return () => { actief = false; }; }, [woningId]);
  const geenIntegratie = !ov.integraties.length;
  return (
    <div className={`hv-overzicht${isMaquette ? ' is-maquette' : ''}`}>
      <section className='hv-blok hv-huiszin' data-hv-huiszin='1' aria-live='polite'>
        <div className='hv-huiszin-tekst'>
          <span className='hv-huiszin-etiket'>{tr(lang, 'Живий стан оселі', 'Actuele woningstatus')}</span>
          <strong>{huisZin}</strong>
        </div>
        {kamerSnel.length ? (
          <div className='hv-chips'>
            {kamerSnel.map((k) => (
              <button key={k.id} type='button' className={`hv-chip${k.aanR ? ' is-actief' : ''}`} onClick={() => naarTab('rooms')}>
                <span>{k.naam}</span>
                <small>
                  {k.tempR ? ` ${k.tempR.waarde}${k.tempR.eenheid}` : ''}
                  {k.aanR ? ` · ${k.aanR}💡` : k.totaal ? ` · ${k.totaal}` : ''}
                </small>
              </button>
            ))}
          </div>
        ) : null}
      </section>
      {uitnodigingen > 0 ? (
        <p className='hv-hint' role='status' data-hv-uitnodigingen-herinnering={uitnodigingen}>
          <MailOpen aria-hidden='true' /> {tr(lang, `Для вас є запрошення до іншої оселі (${uitnodigingen}). Прийняти чи відхилити можна в «Налаштування» → «Запрошення для вас»; доти ви не учасник.`, `Er ${uitnodigingen === 1 ? 'is een uitnodiging' : 'zijn uitnodigingen'} voor een andere woning voor u (${uitnodigingen}). Aanvaarden of afwijzen kan bij «Instellingen» → «Uitnodigingen voor u»; tot dan bent u geen lid.`)}
          {' '}<button type='button' className='hv-knop' onClick={() => naarTab('settings')} data-hv-uitnodigingen-open='1'><ArrowRight aria-hidden='true' />{tr(lang, 'Відкрити налаштування', 'Instellingen openen')}</button>
        </p>
      ) : null}
      {geenIntegratie ? (
        <section className='hv-leeg' data-hv-leeg='geen-integratie'>
          <Plug aria-hidden='true' />
          <h2>{tr(lang, 'Шлюз ще не підключено', 'Nog geen gateway gekoppeld')}</h2>
          <p>{tr(lang, 'Ця сторінка не показує вигаданих температур чи станів. Підключіть Home Assistant — єдиний адаптер цього випуску — і пристрої з’являться з реальними, датованими значеннями.', 'Deze pagina toont geen verzonnen temperaturen of toestanden. Koppel Home Assistant — de enige adapter van deze release — en apparaten verschijnen met echte, gedateerde waarden.')}</p>
          <button type='button' className='hv-knop is-hoofd' onClick={() => naarTab('integrations')} data-hv-cta='integraties'><Plug aria-hidden='true' />{tr(lang, 'Налаштувати перший шлюз', 'Eerste gateway instellen')}</button>
        </section>
      ) : null}
      <div id='hv-ov-tegels' className='hv-tegels'>
        <button type='button' className={`hv-tegel${isMaquette ? ' mq-accent-coral' : ''}`} onClick={() => naarTab('devices')} data-hv-tegel='temperatuur'>
          <Thermometer aria-hidden='true' /><strong>{temp.length ? `${temp[0].t!.waarde} ${temp[0].t!.eenheid}` : '—'}</strong>
          <span>{temp.length ? `${temp[0].a.naam} · ${geledenTekst(lang, temp[0].t!.waargenomenOp || temp[0].t!.ontvangenOp)}` : tr(lang, 'температура: немає вимірів', 'temperatuur: geen meting')}</span>
        </button>
        <button type='button' className={`hv-tegel${isMaquette ? ' mq-accent-amber' : ''}`} onClick={() => naarTab('devices')} data-hv-tegel='licht'>
          <Lightbulb aria-hidden='true' /><strong>{lichten.length ? `${lichtAan.length}/${lichten.length}` : '—'}</strong>
          <span>{lichten.length ? tr(lang, 'світильників увімкнено (підтверджено)', 'lampen aan (bevestigd)') : tr(lang, 'світло: немає пристроїв', 'licht: geen apparaten')}</span>
        </button>
        <button type='button' className={`hv-tegel${isMaquette ? ' mq-accent-emerald' : ''}`} onClick={() => naarTab('energy')} data-hv-tegel='energie'>
          <Gauge aria-hidden='true' /><strong>{vermogen.length ? `${vermogen.reduce((s, t) => s + Number(t!.waarde), 0).toFixed(0)} W` : energie.length ? `${energie[0]!.waarde} ${energie[0]!.eenheid || 'kWh'}` : '—'}</strong>
          <span>{vermogen.length ? tr(lang, 'виміряна потужність зараз', 'gemeten vermogen nu') : energie.length ? tr(lang, 'лічильник енергії (сумарно)', 'energiemeter (totaal)') : meters ? tr(lang, 'лічильник є, актуального виміру немає', 'meter aanwezig, geen actuele meting') : tr(lang, 'енергія: немає лічильника', 'energie: geen meter')}</span>
        </button>
        <button type='button' className={`hv-tegel${isMaquette ? ' mq-accent-blue' : ''}`} onClick={() => naarTab('security')} data-hv-tegel='beveiliging'>
          <ShieldCheck aria-hidden='true' /><strong>{alarmT && alarmT.waarde && versheid(alarmT) === 'vers' ? String(alarmT.waarde) : tr(lang, 'невідомо', 'onbekend')}</strong>
          <span>{alarm ? tr(lang, `охорона · ${geledenTekst(lang, alarmT?.waargenomenOp || alarmT?.ontvangenOp || null)}`, `alarm · ${geledenTekst(lang, alarmT?.waargenomenOp || alarmT?.ontvangenOp || null)}`) : tr(lang, 'охорона: офіційного статусу немає', 'alarm: geen officiële status')}</span>
        </button>
      </div>
      <div className={`hv-kolommen${smal ? ' is-een' : ''}`}>
        <section className='hv-blok' aria-labelledby='hv-ov-plan'>
          {isMaquette ? <span className='hv-mq-bovenlijn'>{tr(lang, '01 · ПРОСТОРОВЕ КРЕСЛЕННЯ', '01 · RUIMTELIJK PLAN')}</span> : null}
          <h3 id='hv-ov-plan'>{tr(lang, 'План', 'Plattegrond')}</h3>
          {ov.ruimtes.length ? <Plattegrond lang={lang} ruimtes={ov.ruimtes} apparaten={aparaten} verdieping={ov.woning.verdiepingen[0]?.id ?? '0'} onKies={() => naarTab('rooms')} compact />
            : <p className='hv-hint'>{tr(lang, 'Кімнат ще немає.', 'Nog geen kamers.')} <button type='button' className='hv-knop is-klein' onClick={() => naarTab('rooms')}>{tr(lang, 'Додати кімнати', 'Kamers toevoegen')}<ArrowRight aria-hidden='true' /></button></p>}
        </section>
        <section className='hv-blok' aria-labelledby='hv-ov-scenes'>
          {isMaquette ? <span className='hv-mq-bovenlijn'>{tr(lang, '02 · ШВИДКІ СЦЕНАРІЇ', '02 · SNELLE SCÈNES')}</span> : null}
          <h3 id='hv-ov-scenes'>{tr(lang, 'Сцени', 'Scènes')}</h3>
          {ov.scenes.length ? (
            <div className='hv-scenes-rij'>{ov.scenes.slice(0, 6).map((s) => (
              <button key={s.id} type='button' className='hv-scene-kaart' disabled={Boolean(bezig) || !ov.lid.magSchrijven} onClick={() => void runScene(s.id)} data-hv-scene={s.id}>
                <Sparkles aria-hidden='true' /><strong>{s.naam}</strong><small>{s.stappen.length} {tr(lang, 'дій', 'stappen')}{s.laatsteRun && (s.laatsteRun as any).uitkomst ? ` · ${(s.laatsteRun as any).uitkomst}` : ''}</small>
              </button>
            ))}</div>
          ) : <p className='hv-hint'>{tr(lang, 'Сцен ще немає.', 'Nog geen scènes.')} <button type='button' className='hv-knop is-klein' onClick={() => naarTab('scenes')}>{tr(lang, 'Створити', 'Maken')}<ArrowRight aria-hidden='true' /></button></p>}
        </section>
      </div>
      <section className='hv-blok' aria-labelledby='hv-ov-recent'>
        {isMaquette ? <span className='hv-mq-bovenlijn'>{tr(lang, '03 · ХРОНІКА ОСЕЛІ', '03 · HUISKRONIEK')}</span> : null}
        <h3 id='hv-ov-recent'>{tr(lang, 'Останні події', 'Recente gebeurtenissen')}</h3>
        {ov.gebeurtenissen.length ? <ul className='hv-gebeurtenissen is-klein'>{ov.gebeurtenissen.slice(0, 3).map((g) => <li key={g.id} className={`is-${g.ernst}`}><span>{geledenTekst(lang, g.ontvangenOp)}</span><strong>{gebeurtenisBerichtTekst(lang, g.bericht)}</strong><small>{gebeurtenisBronTekst(lang, g.bron)}</small></li>)}</ul> : <p className='hv-hint'>{tr(lang, 'Подій ще немає.', 'Nog geen gebeurtenissen.')}</p>}
        <button type='button' className='hv-knop is-klein is-stil' onClick={() => naarTab('activity')}>{tr(lang, 'Усі події', 'Alle gebeurtenissen')}<ArrowRight aria-hidden='true' /></button>
      </section>
      {ov.voorstellenWacht ? <p className='hv-melding is-info'><AlertCircle aria-hidden='true' />{tr(lang, `${ov.voorstellenWacht} пропозицій ШІ чекають на ваше рішення.`, `${ov.voorstellenWacht} AI-voorstellen wachten op uw besluit.`)} <button type='button' className='hv-knop is-klein' onClick={() => naarTab('assistant')}>{tr(lang, 'Переглянути', 'Bekijken')}</button></p> : null}
      {aparaten.some((a) => versheid(a.toestanden[0]) === 'verouderd') ? <p className='hv-hint'><AlertCircle aria-hidden='true' />{tr(lang, `Деякі значення застарілі (${VERSHEID_LABEL.verouderd[0]}): натисніть «Оновити» або перевірте шлюз.`, `Sommige waarden zijn verouderd: ververs of controleer de gateway.`)}</p> : null}
      <DeviceTeller lang={lang} apparaten={aparaten} />
    </div>
  );
}
function DeviceTeller({ lang, apparaten }: { lang: 'uk' | 'nl'; apparaten: Apparaat[] }) {
  if (!apparaten.length) return null;
  const vers = apparaten.filter((a) => versheid(a.toestanden[0]) === 'vers').length;
  return <p className='hv-hint' data-hv-teller={apparaten.length}>{tr(lang, `${apparaten.length} пристроїв, ${vers} з актуальними даними`, `${apparaten.length} apparaten, ${vers} met actuele gegevens`)} · {hoofdTekst(lang, apparaten[0]).tekst}</p>;
}
