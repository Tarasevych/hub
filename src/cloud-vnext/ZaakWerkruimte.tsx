// Повноцінний робочий простір життєвої Справи (Zaak / Dossier) у Mijn Ruimte Cloud (CLOUD-002, КТ-7, L1-081, L1-082).
// Volwaardige Zaak-werkruimte met gekoppelde documenten, termijnen, betalingen, notities, gecontroleerde aiSamenvatting, leden en gebeurtenissen.

import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Activity, ArrowLeft, BellPlus, BrainCircuit, CalendarClock, Check, CreditCard,
  FileText, FolderOpen, Layers, LoaderCircle, NotebookPen, Plus, Save, Users,
} from 'lucide-react';
import { STANDAARD_CLOUD_CATEGORIEEN, type CloudBelangrijkheid } from '../../shared/cloud-slimme-model';
import type { CloudBestand } from '../../shared/cloud-vnext-model';
import CloudAiPaneel from './CloudAiPaneel';
import { cloudClient } from './cloud-client';
import { cloudFoutTekst, sessieZet } from './hulp';
import { datumTekst, tr, type Lang } from './tekst';

const CloudBestandWerkbank = lazy(() => import('./CloudBestandWerkbank'));

export type ZaakWerkruimteProps = {
  lang: Lang;
  zaakId: string;
  onTerug: () => void;
  naarTab: (tab: 'files' | 'assistant' | 'shared') => void;
  toon: (melding: string) => void;
};

export default function ZaakWerkruimte({
  lang,
  zaakId,
  onTerug,
  naarTab,
  toon,
}: ZaakWerkruimteProps) {
  const [zaak, setZaak] = useState<Record<string, any> | null>(null);
  const [bestanden, setBestanden] = useState<CloudBestand[]>([]);
  const [termijnen, setTermijnen] = useState<Array<Record<string, any>>>([]);
  const [betalingen, setBetalingen] = useState<Array<Record<string, any>>>([]);
  const [notities, setNotities] = useState<Array<Record<string, any>>>([]);
  const [aiSamenvatting, setAiSamenvatting] = useState('');
  const [aiSamenvattingBronnen, setAiSamenvattingBronnen] = useState<string[]>([]);
  const [leden, setLeden] = useState<Array<Record<string, any>>>([]);
  const [gebeurtenissen, setGebeurtenissen] = useState<Array<Record<string, any>>>([]);
  const [werkbankBestand, setWerkbankBestand] = useState<CloudBestand | null>(null);

  // Поля швидкого додавання
  const [termijnTitel, setTermijnTitel] = useState('');
  const [termijnDatum, setTermijnDatum] = useState('');
  const [betalingOmschrijving, setBetalingOmschrijving] = useState('');
  const [betalingBedrag, setBetalingBedrag] = useState('');
  const [betalingValuta, setBetalingValuta] = useState('EUR');
  const [betalingIban, setBetalingIban] = useState('');
  const [betalingReferentie, setBetalingReferentie] = useState('');
  const [nieuweNotitie, setNieuweNotitie] = useState('');
  const [lidEmail, setLidEmail] = useState('');
  const [lidRol, setLidRol] = useState<'lezer' | 'bewerker'>('lezer');

  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const haalDetail = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const [detailRes, bestRes] = await Promise.all([
        cloudClient.zaken({ actie: 'detail', id: zaakId, zaakId }),
        cloudClient.bestanden({ zaakId, prullenbak: false }),
      ]);
      const z = (detailRes.zaak || detailRes) as Record<string, any>;
      setZaak(z);
      setBestanden(bestRes.bestanden || []);
      setTermijnen(Array.isArray(detailRes.termijnen || z.termijnen) ? (detailRes.termijnen || z.termijnen) : []);
      setBetalingen(Array.isArray(detailRes.betalingen || z.betalingen) ? (detailRes.betalingen || z.betalingen) : []);
      setNotities(Array.isArray(detailRes.notities || z.notities) ? (detailRes.notities || z.notities) : []);
      const aiSam = detailRes.aiSamenvatting ?? z.aiSamenvatting ?? '';
      setAiSamenvatting(typeof aiSam === 'string' ? aiSam : String(aiSam?.tekst || ''));
      setAiSamenvattingBronnen(Array.isArray(z.aiSamenvattingBronnen) ? z.aiSamenvattingBronnen : []);
      setLeden(Array.isArray(detailRes.leden || z.leden) ? (detailRes.leden || z.leden) : []);
      setGebeurtenissen(Array.isArray(detailRes.gebeurtenissen || z.gebeurtenissen) ? (detailRes.gebeurtenissen || z.gebeurtenissen) : []);
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setLaden(false);
    }
  }, [zaakId, lang]);

  useEffect(() => {
    void haalDetail();
  }, [haalDetail]);

  const doe = async (werk: () => Promise<void>) => {
    setBezig(true);
    setFout('');
    try {
      await werk();
      await haalDetail();
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const voegTermijnToe = () => {
    if (!termijnTitel.trim() || !termijnDatum) return;
    void doe(async () => {
      await cloudClient.zaken({
        actie: 'termijn-bewaar',
        zaakId,
        titel: termijnTitel.trim(),
        opDatum: termijnDatum,
        datum: termijnDatum,
      });
      setTermijnTitel('');
      setTermijnDatum('');
      toon(tr(lang, 'Строк додано до Справи.', 'Termijn toegevoegd aan Zaak.'));
    });
  };

  const vinkTermijnAf = (termijnId: string, afgerond: boolean) => {
    void doe(async () => {
      await cloudClient.zaken({
        actie: 'termijn-afvinken',
        zaakId,
        termijnId,
        id: termijnId,
        afgerond,
      });
    });
  };

  const maakHerinnering = (termijnId?: string) => {
    void doe(async () => {
      await cloudClient.zaken({
        actie: 'maak-agenda-herinnering',
        zaakId,
        ...(termijnId ? { termijnId } : {}),
      });
      toon(tr(lang, 'Нагадування додано до вашого Календаря.', 'Herinnering toegevoegd aan uw Agenda.'));
    });
  };

  const voegBetalingToe = () => {
    const waarde = Number(betalingBedrag.replace(',', '.'));
    if (!betalingOmschrijving.trim() || !Number.isFinite(waarde) || waarde <= 0) return;
    void doe(async () => {
      await cloudClient.zaken({
        actie: 'betaling-bewaar',
        zaakId,
        omschrijving: betalingOmschrijving.trim(),
        bedragCenten: Math.round(waarde * 100),
        valuta: betalingValuta,
        iban: betalingIban.trim() || undefined,
        referentie: betalingReferentie.trim() || undefined,
      });
      setBetalingOmschrijving('');
      setBetalingBedrag('');
      setBetalingIban('');
      setBetalingReferentie('');
      toon(tr(lang, 'Платіжний запис збережено у Справі.', 'Betalingsregel bewaard in Zaak.'));
    });
  };

  const voegNotitieToe = () => {
    if (!nieuweNotitie.trim()) return;
    void doe(async () => {
      await cloudClient.zaken({
        actie: 'notitie-bewaar',
        zaakId,
        tekst: nieuweNotitie.trim(),
      });
      setNieuweNotitie('');
      toon(tr(lang, 'Нотатку додано до Справи.', 'Notitie toegevoegd aan Zaak.'));
    });
  };

  const bewaarAiSamenvatting = () => {
    void doe(async () => {
      await cloudClient.zaken({
        actie: 'ai-samenvatting-bewaar',
        zaakId,
        aiSamenvatting,
        samenvatting: aiSamenvatting,
        bronnen: bestanden.map((b) => b.id),
      });
      toon(tr(lang, 'Перевірений підсумок ШІ збережено в картці Справи.', 'Gecontroleerde AI-samenvatting opgeslagen in Zaak.'));
    });
  };

  const voegLidToe = () => {
    if (!lidEmail.trim()) return;
    void doe(async () => {
      await cloudClient.zaken({
        actie: 'lid-bewaar',
        zaakId,
        email: lidEmail.trim().toLowerCase(),
        rol: lidRol,
      });
      setLidEmail('');
      toon(tr(lang, 'Учасника додано до Справи.', 'Deelnemer toegevoegd aan Zaak.'));
    });
  };

  const categorieNaam = (() => {
    const cid = String(zaak?.categorieId || zaak?.categorie_id || '');
    const gevonden = STANDAARD_CLOUD_CATEGORIEEN.find((c) => c.id === cid);
    if (!gevonden) return cid;
    return lang === 'uk' ? gevonden.naam.uk : gevonden.naam.nl;
  })();

  const belang = (String(zaak?.belangrijkheid || 'gewoon') as CloudBelangrijkheid) || 'gewoon';

  return (
    <div className='cvn-zaak-werkruimte' data-cvn-zaak-werkruimte={zaakId}>
      <section className='cvn-blok'>
        <div className='cvn-wb-kop'>
          <div className='cvn-wb-kop-links'>
            <button type='button' className='cvn-knop is-klein' onClick={onTerug}>
              <ArrowLeft aria-hidden='true' />
              {tr(lang, 'До списку справ', 'Terug naar zaken')}
            </button>
            <h3>{String(zaak?.titel || tr(lang, 'Життєва справа', 'Levenszaak'))}</h3>
            {categorieNaam ? <span className='cvn-tag'>{categorieNaam}</span> : null}
            <span className={`cvn-belang-pil is-${belang}`}>{belang}</span>
          </div>
          <div className='cvn-wb-kop-rechts'>
            <button
              type='button'
              className='cvn-knop is-klein'
              onClick={() => {
                sessieZet('cvn-ws-filter', zaakId);
                naarTab('files');
              }}
            >
              <FolderOpen aria-hidden='true' />
              {tr(lang, 'Відкрити файли справи', 'Bestanden van zaak openen')}
            </button>
            <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => maakHerinnering()}>
              <BellPlus aria-hidden='true' />
              {tr(lang, 'Нагадування у Календарі', 'Agendaherinnering maken')}
            </button>
          </div>
        </div>

        {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
        {laden ? (
          <p className='cvn-hint' role='status' aria-busy='true'>
            <LoaderCircle className='cvn-draai' aria-hidden='true' />
            {tr(lang, 'Завантажуємо матеріали Справи…', 'Onderdelen van Zaak laden…')}
          </p>
        ) : null}
      </section>

      <div className='cvn-wb-layout'>
        <div style={{ display: 'grid', gap: 'var(--ruimte-3, 12px)' }}>
          {/* Прив'язані документи Справи */}
          <section className='cvn-blok' aria-label={tr(lang, 'Документи справи', 'Documenten in zaak')}>
            <h3>
              <FileText aria-hidden='true' />
              {tr(lang, `Документи у Справі (${bestanden.length})`, `Documenten in Zaak (${bestanden.length})`)}
            </h3>
            {bestanden.length === 0 ? (
              <p className='cvn-hint'>{tr(lang, 'До цієї Справи ще не прикріплено файлів.', 'Nog geen bestanden gekoppeld aan deze Zaak.')}</p>
            ) : (
              <ul className='cvn-mini-lijst'>
                {bestanden.map((b) => (
                  <li key={b.id}>
                    <span>{b.naam}</span>
                    <button type='button' className='cvn-knop is-klein' onClick={() => setWerkbankBestand(b)} data-cvn-zaak-open-bestand={b.id}>
                      <Layers aria-hidden='true' />
                      {tr(lang, 'У верстат', 'Naar werkbank')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 1. Строки та контрольні дати (termijnen) */}
          <section className='cvn-blok' data-cvn-zaak-sectie='termijnen' aria-label={tr(lang, 'Строки та нагадування', 'Termijnen en herinneringen')}>
            <h3>
              <CalendarClock aria-hidden='true' />
              {tr(lang, 'Строки та контрольні дати', 'Termijnen en vervaldatums')}
            </h3>
            <div className='cvn-ai-snel'>
              <input
                value={termijnTitel}
                onChange={(e) => setTermijnTitel(e.target.value)}
                placeholder={tr(lang, 'Назва строку (напр. доплата CM)…', 'Titel van termijn (bv. betaling CM)…')}
                aria-label={tr(lang, 'Назва строку', 'Titel van termijn')}
              />
              <input
                type='date'
                value={termijnDatum}
                onChange={(e) => setTermijnDatum(e.target.value)}
                aria-label={tr(lang, 'Кінцева дата', 'Vervaldatum')}
              />
              <button type='button' className='cvn-knop is-klein is-hoofd' disabled={bezig} onClick={voegTermijnToe}>
                <Plus aria-hidden='true' />
                {tr(lang, 'Додати строк', 'Termijn toevoegen')}
              </button>
            </div>
            {termijnen.length > 0 ? (
              <ul className='cvn-mini-lijst'>
                {termijnen.map((t) => {
                  const id = String(t.id || t.termijnId || '');
                  const klaar = Boolean(t.afgerond);
                  return (
                    <li key={id}>
                      <span>
                        <strong>{String(t.titel || '')}</strong> · {String(t.opDatum || t.op_datum || t.datum || '').slice(0, 10)}
                      </span>
                      <div className='cvn-ai-snel'>
                        <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => vinkTermijnAf(id, !klaar)}>
                          <Check aria-hidden='true' />
                          {klaar ? tr(lang, 'Виконано', 'Afgerond') : tr(lang, 'Позначити виконаним', 'Afronden')}
                        </button>
                        <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => maakHerinnering(id)}>
                          <BellPlus aria-hidden='true' />
                          {tr(lang, 'У Календар', 'Naar Agenda')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>

          {/* 2. Платежі та реквізити (betalingen) */}
          <section className='cvn-blok' data-cvn-zaak-sectie='betalingen' aria-label={tr(lang, 'Платежі та рахунки', 'Betalingen en facturen')}>
            <h3>
              <CreditCard aria-hidden='true' />
              {tr(lang, 'Платежі, суми та реквізити (IBAN / OGM)', 'Betalingen, bedragen en gegevens (IBAN / OGM)')}
            </h3>
            <div className='cvn-ai-snel'>
              <input
                value={betalingOmschrijving}
                onChange={(e) => setBetalingOmschrijving(e.target.value)}
                placeholder={tr(lang, 'Призначення платежу…', 'Omschrijving betaling…')}
                aria-label={tr(lang, 'Призначення платежу', 'Omschrijving betaling')}
              />
              <input
                value={betalingBedrag}
                onChange={(e) => setBetalingBedrag(e.target.value)}
                placeholder='84.20'
                aria-label={tr(lang, 'Сума', 'Bedrag')}
              />
              <select value={betalingValuta} onChange={(e) => setBetalingValuta(e.target.value)} aria-label={tr(lang, 'Валюта', 'Valuta')}>
                <option value='EUR'>EUR</option>
                <option value='UAH'>UAH</option>
                <option value='USD'>USD</option>
              </select>
              <input
                value={betalingIban}
                onChange={(e) => setBetalingIban(e.target.value)}
                placeholder='IBAN (BE… / UA…)'
                aria-label='IBAN'
              />
              <input
                value={betalingReferentie}
                onChange={(e) => setBetalingReferentie(e.target.value)}
                placeholder='OGM +++…+++'
                aria-label={tr(lang, 'Платіжне посилання OGM', 'Gestructureerde mededeling OGM')}
              />
              <button type='button' className='cvn-knop is-klein is-hoofd' disabled={bezig} onClick={voegBetalingToe}>
                <Plus aria-hidden='true' />
                {tr(lang, 'Додати платіж', 'Betaling toevoegen')}
              </button>
            </div>
            {betalingen.length > 0 ? (
              <ul className='cvn-mini-lijst'>
                {betalingen.map((bt, idx) => (
                  <li key={String(bt.id || idx)}>
                    <span>
                      <strong>{String(bt.omschrijving || '')}</strong> · {(Number(bt.bedragCenten ?? bt.bedrag_centen ?? 0) / 100).toFixed(2)}{' '}
                      {String(bt.valuta || 'EUR')}
                      {bt.iban ? ` · ${String(bt.iban)}` : ''}
                      {bt.referentie || bt.ogm ? ` · ${String(bt.referentie || bt.ogm)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {/* 3. Нотатки Справи (notities) */}
          <section className='cvn-blok' data-cvn-zaak-sectie='notities' aria-label={tr(lang, 'Нотатки справи', 'Notities van zaak')}>
            <h3>
              <NotebookPen aria-hidden='true' />
              {tr(lang, 'Робочі нотатки та рішення', 'Werknotities en besluiten')}
            </h3>
            <div className='cvn-laag-vorm'>
              <textarea
                rows={2}
                value={nieuweNotitie}
                onChange={(e) => setNieuweNotitie(e.target.value)}
                placeholder={tr(lang, 'Зафіксуйте важливу домовленість, номер звернення або висновок…', 'Noteer een afspraak, dossiernummer of conclusie…')}
                aria-label={tr(lang, 'Нова нотатка справи', 'Nieuwe zaaknotitie')}
              />
              <button type='button' className='cvn-knop is-klein' disabled={bezig || !nieuweNotitie.trim()} onClick={voegNotitieToe}>
                <Plus aria-hidden='true' />
                {tr(lang, 'Додати нотатку', 'Notitie toevoegen')}
              </button>
            </div>
            {notities.length > 0 ? (
              <ul className='cvn-mini-lijst'>
                {notities.map((n, idx) => (
                  <li key={String(n.id || idx)}>
                    <span>{String(n.tekst || n.inhoud || '')}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {/* 4. Перевірений підсумок ШІ (aiSamenvatting) */}
          <section className='cvn-blok' data-cvn-zaak-sectie='aiSamenvatting' aria-label={tr(lang, 'Підсумок ШІ за справою', 'AI-samenvatting van zaak')}>
            <h3>
              <BrainCircuit aria-hidden='true' />
              {tr(lang, 'Перевірений підсумок Справи (aiSamenvatting)', 'Gecontroleerde Zaak-samenvatting (aiSamenvatting)')}
            </h3>
            <div className='cvn-laag-vorm'>
              <textarea
                rows={3}
                value={aiSamenvatting}
                onChange={(e) => setAiSamenvatting(e.target.value)}
                placeholder={tr(lang, 'Підсумок матеріалів Справи (перевіряється і підтверджується вами)…', 'Samenvatting van de stukken in deze Zaak (door u gecontroleerd)…')}
                aria-label={tr(lang, 'Перевірений підсумок ШІ', 'Gecontroleerde AI-samenvatting')}
              />
              {aiSamenvattingBronnen.length > 0 ? (
                <small className='cvn-hint'>
                  {tr(lang, `Джерел у підсумку: ${aiSamenvattingBronnen.length}`, `Bronnen in samenvatting: ${aiSamenvattingBronnen.length}`)}
                </small>
              ) : null}
              <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={bewaarAiSamenvatting}>
                <Save aria-hidden='true' />
                {tr(lang, 'Зберегти підсумок Справи', 'Samenvatting bewaren')}
              </button>
            </div>
          </section>

          {/* 5. Учасники Справи (leden) */}
          <section className='cvn-blok' data-cvn-zaak-sectie='leden' aria-label={tr(lang, 'Учасники та доступ до справи', 'Deelnemers en toegang')}>
            <h3>
              <Users aria-hidden='true' />
              {tr(lang, 'Учасники та спільна робота', 'Deelnemers en samenwerking')}
            </h3>
            <div className='cvn-ai-snel'>
              <input
                type='email'
                value={lidEmail}
                onChange={(e) => setLidEmail(e.target.value)}
                placeholder='persoon@voorbeeld.be'
                aria-label={tr(lang, 'Електронна пошта учасника', 'E-mailadres van deelnemer')}
              />
              <select value={lidRol} onChange={(e) => setLidRol(e.target.value as 'lezer' | 'bewerker')} aria-label={tr(lang, 'Роль учасника', 'Rol van deelnemer')}>
                <option value='lezer'>{tr(lang, 'Лише перегляд', 'Alleen lezen')}</option>
                <option value='bewerker'>{tr(lang, 'Редагування', 'Bewerken')}</option>
              </select>
              <button type='button' className='cvn-knop is-klein' disabled={bezig || !lidEmail.trim()} onClick={voegLidToe}>
                <Plus aria-hidden='true' />
                {tr(lang, 'Додати учасника', 'Deelnemer toevoegen')}
              </button>
            </div>
            {leden.length > 0 ? (
              <ul className='cvn-mini-lijst'>
                {leden.map((l, idx) => (
                  <li key={String(l.email || l.id || idx)}>
                    <span>{String(l.email || '')} · {String(l.rol || 'lezer')}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {/* 6. Хронологія подій Справи (gebeurtenissen) */}
          <section className='cvn-blok' data-cvn-zaak-sectie='gebeurtenissen' aria-label={tr(lang, 'Події справи', 'Gebeurtenissen van zaak')}>
            <h3>
              <Activity aria-hidden='true' />
              {tr(lang, 'Хронологія подій Справи', 'Chronologie van de Zaak')}
            </h3>
            {gebeurtenissen.length === 0 ? (
              <p className='cvn-hint'>{tr(lang, 'Журнал подій поповнюється автоматично з кожною дією у Справі.', 'Het gebeurtenissenlogboek groeit automatisch bij elke actie in deze Zaak.')}</p>
            ) : (
              <ul className='cvn-mini-lijst'>
                {gebeurtenissen.slice(0, 25).map((g, idx) => (
                  <li key={String(g.id || idx)}>
                    <span>
                      {String(g.actie || g.soort || '')} · {datumTekst(lang, String(g.op || g.aangemaaktOp || g.aangemaakt_op || ''))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <CloudAiPaneel
          lang={lang}
          bronnen={bestanden.map((b) => ({ id: b.id, naam: b.naam }))}
          zaakId={zaakId}
          toon={toon}
          onNieuwBestand={() => void haalDetail()}
        />
      </div>

      {werkbankBestand ? (
        <Suspense fallback={<p className='cvn-hint'>{tr(lang, 'Відкриваємо верстат файла…', 'Bestandswerkbank openen…')}</p>}>
          <CloudBestandWerkbank
            lang={lang}
            bestand={werkbankBestand}
            zaakId={zaakId}
            onSluit={() => setWerkbankBestand(null)}
            onBijgewerkt={(bij) => {
              setWerkbankBestand(bij);
              void haalDetail();
            }}
            toon={toon}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
