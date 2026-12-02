// Клієнтська картка розпізнаних реквізитів, життєвої категорії та 4 рівнів важливості документа (CLOUD-002, КТ-5, L1-072).
// Weergave van herkende documentvelden (UA/BE), 4 urgentieniveaus met belangRedenen en knoppen voor bevestigen / afwijzen.

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  STANDAARD_CLOUD_CATEGORIEEN,
  type CloudBelangrijkheid,
} from '../../shared/cloud-slimme-model';
import { cloudClient } from './cloud-client';
import { cloudFoutTekst } from './hulp';
import { tr, type Lang } from './tekst';

export type HerkenningEnBelangProps = {
  lang: Lang;
  bestandId: string;
  onVeranderd?: () => void;
};

const BELANG_LABEL: Record<CloudBelangrijkheid, [string, string]> = {
  dringend: ['Терміново', 'Dringend'],
  belangrijk: ['Важливо', 'Belangrijk'],
  aandacht: ['Потребує уваги', 'Vraagt aandacht'],
  gewoon: ['Звичайний', 'Gewoon'],
};

function bedragTekst(centen: number | null | undefined, valuta: string | undefined): string {
  if (centen === null || centen === undefined || !Number.isFinite(Number(centen))) return '';
  const waarde = (Number(centen) / 100).toFixed(2);
  return `${waarde} ${(valuta || 'EUR').toUpperCase()}`;
}

export default function HerkenningEnBelang({ lang, bestandId, onVeranderd }: HerkenningEnBelangProps) {
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [laden, setLaden] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const haal = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const r = await cloudClient.herkenning({ actie: 'lees', bestandId });
      setData(r.herkenning || r.resultaat || null);
    } catch {
      setData(null);
    } finally {
      setLaden(false);
    }
  }, [bestandId]);

  useEffect(() => {
    void haal();
  }, [haal]);

  const voerActieUit = async (actie: 'analyseer' | 'bevestig' | 'wijs-af', extra: Record<string, unknown> = {}) => {
    setBezig(true);
    setFout('');
    try {
      const r = await cloudClient.herkenning({ actie, bestandId, ...extra });
      setData(r.herkenning || r.resultaat || data);
      onVeranderd?.();
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const wijzigVeld = async (patch: Record<string, unknown>) => {
    setBezig(true);
    setFout('');
    try {
      const r = await cloudClient.herkenning({ actie: 'wijzig', bestandId, ...patch });
      setData(r.herkenning || r.resultaat || data);
      onVeranderd?.();
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const belangrijkheid = (String(data?.belangrijkheid || 'gewoon') as CloudBelangrijkheid) || 'gewoon';
  const belangRedenen: Array<{ uk?: string; nl?: string } | string> = Array.isArray(data?.belangRedenen)
    ? data.belangRedenen
    : [];
  const categorieId = String(data?.categorieId || '');
  const status = String(data?.status || '');

  return (
    <section
      className={`cvn-herkenning is-${belangrijkheid}`}
      data-cvn-herkenning={bestandId}
      aria-label={tr(lang, 'Розпізнаний зміст і важливість', 'Herkende inhoud en urgentie')}
    >
      <div className='cvn-herkenning-kop'>
        <h3>
          <Sparkles aria-hidden='true' />
          {tr(lang, 'Розумне розпізнавання', 'Slimme herkenning')}
        </h3>
        <span className={`cvn-belang-pil is-${belangrijkheid}`} data-cvn-belang={belangrijkheid}>
          {belangrijkheid === 'dringend' ? <AlertTriangle aria-hidden='true' /> : null}
          {tr(lang, BELANG_LABEL[belangrijkheid]?.[0] || 'Звичайний', BELANG_LABEL[belangrijkheid]?.[1] || 'Gewoon')}
        </span>
        <button
          type='button'
          className='cvn-knop is-klein'
          disabled={bezig || laden}
          onClick={() => void voerActieUit('analyseer')}
          data-cvn-herkenning-analyseer=''
        >
          <RefreshCw aria-hidden='true' />
          {data ? tr(lang, 'Оновити аналіз', 'Analyse vernieuwen') : tr(lang, 'Розпізнати зміст', 'Inhoud herkennen')}
        </button>
      </div>

      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}

      {data ? (
        <>
          <dl className='cvn-herkenning-velden'>
            {data.instelling ? (
              <div>
                <dt>{tr(lang, 'Установа / відправник', 'Instelling / afzender')}</dt>
                <dd>{String(data.instelling)}</dd>
              </div>
            ) : null}
            {data.documentSoort ? (
              <div>
                <dt>{tr(lang, 'Вид документа', 'Documentsoort')}</dt>
                <dd>{String(data.documentSoort)}</dd>
              </div>
            ) : null}
            {data.documentNummer ? (
              <div>
                <dt>{tr(lang, 'Номер документа', 'Documentnummer')}</dt>
                <dd>{String(data.documentNummer)}</dd>
              </div>
            ) : null}
            {bedragTekst(data.bedragCenten, data.valuta) ? (
              <div>
                <dt>{tr(lang, 'Сума', 'Bedrag')}</dt>
                <dd>{bedragTekst(data.bedragCenten, data.valuta)}</dd>
              </div>
            ) : null}
            {data.iban ? (
              <div>
                <dt>IBAN</dt>
                <dd>{String(data.iban)}</dd>
              </div>
            ) : null}
            {data.gestructureerdeMededeling ? (
              <div>
                <dt>{tr(lang, 'Бельгійське OGM / VCS', 'Belgische OGM / VCS')}</dt>
                <dd>{String(data.gestructureerdeMededeling)}</dd>
              </div>
            ) : null}
            {data.documentDatum ? (
              <div>
                <dt>{tr(lang, 'Дата документа', 'Documentdatum')}</dt>
                <dd>{String(data.documentDatum)}</dd>
              </div>
            ) : null}
            {data.uitersteDatum ? (
              <div>
                <dt>{tr(lang, 'Кінцевий строк дії / оплати', 'Uiterste vervaldatum')}</dt>
                <dd><strong>{String(data.uitersteDatum)}</strong></dd>
              </div>
            ) : null}
            {data.digitaalOndertekend ? (
              <div>
                <dt>{tr(lang, 'Кваліфікований підпис', 'Digitale handtekening')}</dt>
                <dd className='cvn-upload-ok'><ShieldCheck aria-hidden='true' /> {tr(lang, 'Підтверджено (.p7s / КЕП)', 'Geverifieerd (.p7s)')}</dd>
              </div>
            ) : null}
          </dl>

          {belangRedenen.length > 0 ? (
            <ul className='cvn-belang-redenen' aria-label={tr(lang, 'Пояснення рівня важливості', 'Toelichting op urgentie')}>
              {belangRedenen.map((r, idx) => {
                const tekst = typeof r === 'string' ? r : tr(lang, r.uk || '', r.nl || '');
                return tekst ? <li key={idx}>{tekst}</li> : null;
              })}
            </ul>
          ) : null}

          <div className='cvn-herkenning-keuzes'>
            <label>
              <span>{tr(lang, 'Життєва категорія', 'Levenscategorie')}</span>
              <select
                value={categorieId}
                disabled={bezig}
                onChange={(e) => void wijzigVeld({ categorieId: e.target.value })}
              >
                <option value=''>{tr(lang, '— Не обрано —', '— Niet gekozen —')}</option>
                {STANDAARD_CLOUD_CATEGORIEEN.map((c) => (
                  <option key={c.id} value={c.id}>{tr(lang, c.naam.uk, c.naam.nl)}</option>
                ))}
              </select>
            </label>
            <label>
              <span>{tr(lang, 'Рівень важливості', 'Urgentieniveau')}</span>
              <select
                value={belangrijkheid}
                disabled={bezig}
                onChange={(e) => void wijzigVeld({ belangrijkheid: e.target.value })}
              >
                {(['dringend', 'belangrijk', 'aandacht', 'gewoon'] as CloudBelangrijkheid[]).map((niv) => (
                  <option key={niv} value={niv}>{tr(lang, BELANG_LABEL[niv][0], BELANG_LABEL[niv][1])}</option>
                ))}
              </select>
            </label>
          </div>

          {status !== 'bevestigd' && status !== 'afgewezen' ? (
            <div className='cvn-herkenning-acties'>
              <button
                type='button'
                className='cvn-knop is-klein is-hoofd'
                disabled={bezig}
                onClick={() => void voerActieUit('bevestig')}
                data-cvn-herkenning-bevestig=''
              >
                <Check aria-hidden='true' />
                {tr(lang, 'Підтвердити реквізити', 'Gegevens bevestigen')}
              </button>
              <button
                type='button'
                className='cvn-knop is-klein'
                disabled={bezig}
                onClick={() => void voerActieUit('wijs-af')}
                data-cvn-herkenning-afwijzen=''
              >
                <X aria-hidden='true' />
                {tr(lang, 'Відхилити пропозицію', 'Voorstel afwijzen')}
              </button>
            </div>
          ) : null}
        </>
      ) : !laden ? (
        <p className='cvn-hint'>
          {tr(
            lang,
            'Натисніть «Розпізнати зміст», щоб автоматично визначити установу, суму, IBAN, строк оплати та життєву категорію документа.',
            'Kies «Inhoud herkennen» om automatisch instelling, bedrag, IBAN, vervaldatum en levenscategorie te bepalen.',
          )}
        </p>
      ) : null}
    </section>
  );
}
