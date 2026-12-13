// AANMELD-001 · Розумне керування спорідненими профілями, відновленням, негайним очищенням дублів
// та 8-рівневим правилом автовидалення через неактивність.
import { useCallback, useEffect, useState } from 'react';
import { Clock, GitMerge, RotateCcw, ShieldAlert, Trash2, Users } from 'lucide-react';
import { api } from '../../platform/client';
import {
  INACTIVITEIT_OPTIES,
  SAMENVOEG_WEERGAVE_OPTIES,
  type InactiviteitBeleidId,
  type SamenvoegWeergaveKeuze,
} from '../../../shared/profiel-slim-model';
import type { Lang } from '../../toegangslaag-teksten';

const tr = (lang: Lang, uk: string, nl: string) => (lang === 'nl' ? nl : uk);

type Verwant = {
  userId: string;
  labelMasker: string;
  naamMasker: string;
  status: string;
  herstelbaar: boolean;
  isEigenaar: boolean;
  score: number;
  vertrouwen: 'hoog' | 'middel' | 'laag';
  signalenUk: string[];
  signalenNl: string[];
  aantalKoppelingen: number;
};

type OverzichtData = {
  inactiviteit?: { beleid: InactiviteitBeleidId; laatstActiefOp: string };
  verwanten?: Verwant[];
  herstelbare?: Verwant[];
  genegeerdeAantal?: number;
};

export default function SlimmeProfielenSectie({
  lang,
  context,
}: {
  lang: Lang;
  context: Record<string, unknown>;
}) {
  const [data, setData] = useState<OverzichtData | null>(null);
  const [beleid, setBeleid] = useState<InactiviteitBeleidId>('nooit');
  const [melding, setMelding] = useState('');
  const [bezig, setBezig] = useState(false);
  const [actiefZlitId, setActiefZlitId] = useState('');
  const [weergaveKeuze, setWeergaveKeuze] = useState<SamenvoegWeergaveKeuze>('doel');
  const [wachtwoord, setWachtwoord] = useState('');
  const [toonGenegeerd, setToonGenegeerd] = useState(false);

  const laad = useCallback(async (metGenegeerd = toonGenegeerd) => {
    try {
      const r = await api.post('/api/owner/profiel/slim/overzicht', {
        ...context,
        toonGenegeerd: metGenegeerd,
      });
      const d = r.data as OverzichtData;
      setData(d);
      if (d?.inactiviteit?.beleid) setBeleid(d.inactiviteit.beleid);
    } catch {
      /* тихо ховаємо, якщо сеанс ще не підтверджено */
    }
  }, [context, toonGenegeerd]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const slaInactiviteitOp = async () => {
    if (bezig) return;
    setBezig(true);
    setMelding('');
    try {
      await api.post('/api/owner/profiel/inactiviteit/instellen', { ...context, beleid });
      setMelding(tr(lang, 'Правило автовидалення збережено.', 'Beleid voor inactiviteit opgeslagen.'));
      await laad();
    } catch {
      setMelding(tr(lang, 'Не вдалося оновити правило автовидалення.', 'Kon inactiviteitsbeleid niet opslaan.'));
    } finally {
      setBezig(false);
    }
  };

  const haalBewijsAlsNodig = async (doelProfielId: string): Promise<string | undefined> => {
    if (!wachtwoord.trim()) return undefined;
    const r = await api.post('/api/owner/profiel/verwantschap/bewijs', {
      ...context,
      doelProfielId,
      methode: 'wachtwoord',
      wachtwoord: wachtwoord.trim(),
    });
    return (r.data as { bewijsId?: string })?.bewijsId;
  };

  const voegSamen = async (bronUserId: string) => {
    if (bezig) return;
    setBezig(true);
    setMelding('');
    try {
      const bewijsToken = await haalBewijsAlsNodig(bronUserId);
      await api.post('/api/owner/profiel/verwantschap/samenvoegen', {
        ...context,
        bronUserId,
        weergaveKeuze,
        ...(bewijsToken ? { bewijsToken } : {}),
      });
      setWachtwoord('');
      setActiefZlitId('');
      setMelding(tr(lang, 'Профілі об’єднано без втрати даних.', 'Profielen verliesvrij samengevoegd.'));
      await laad();
    } catch {
      setMelding(tr(lang, 'Потрібне підтвердження володіння другим профілем (активний вхід у цьому браузері або пароль).', 'Eigendomsbewijs van het tweede profiel vereist (actief in deze browser of wachtwoord).'));
    } finally {
      setBezig(false);
    }
  };

  const verwijderExtra = async (doelProfielId: string) => {
    if (bezig) return;
    setBezig(true);
    setMelding('');
    try {
      const bewijsToken = await haalBewijsAlsNodig(doelProfielId);
      await api.post('/api/owner/profiel/verwantschap/verwijder-extra', {
        ...context,
        doelProfielId,
        ...(bewijsToken ? { bewijsToken } : {}),
      });
      setWachtwoord('');
      setMelding(tr(lang, 'Зайвий профіль остаточно видалено.', 'Overtollig profiel definitief verwijderd.'));
      await laad();
    } catch {
      setMelding(tr(lang, 'Для видалення зайвого профілю підтвердьте володіння ним (активний вхід або пароль).', 'Bevestig eigendom van het overtollige profiel om te verwijderen.'));
    } finally {
      setBezig(false);
    }
  };

  const herstelProfiel = async (doelProfielId: string) => {
    if (bezig) return;
    setBezig(true);
    setMelding('');
    try {
      const bewijsToken = await haalBewijsAlsNodig(doelProfielId);
      await api.post('/api/owner/profiel/verwantschap/herstellen', {
        ...context,
        doelProfielId,
        mode: 'restore',
        ...(bewijsToken ? { bewijsToken } : {}),
      });
      setMelding(tr(lang, 'Профіль відновлено.', 'Profiel hersteld.'));
      await laad();
    } catch {
      setMelding(tr(lang, 'Не вдалося відновити профіль.', 'Kon profiel niet herstellen.'));
    } finally {
      setBezig(false);
    }
  };

  const negeer = async (verwantUserId: string) => {
    if (bezig) return;
    setBezig(true);
    try {
      await api.post('/api/owner/profiel/verwantschap/negeer', { ...context, verwantUserId });
      await laad();
    } finally {
      setBezig(false);
    }
  };

  const verwanten = data?.verwanten ?? [];
  const herstelbare = data?.herstelbare ?? [];

  return (
    <section className='amv-sectie' data-amv-slimme-profielen='' aria-labelledby='amv-slim-kop'>
      <header className='amv-sectie-kop'>
        <h3 id='amv-slim-kop'>{tr(lang, 'Розумні профілі, об’єднання та строк активності', 'Slimme profielen, samenvoegen en activiteitsduur')}</h3>
        <p className='amv-hint'>
          {tr(
            lang,
            'Система ненав’язливо виявляє споріднені профілі за патернами, але ніколи не об’єднує їх автоматично без вашого підтвердження.',
            'Het systeem herkent verwante profielen via patronen zonder ooit stilzwijgend automatisch samen te voegen.',
          )}
        </p>
      </header>

      {melding ? <p className='amv-melding is-info' role='status' aria-live='polite'>{melding}</p> : null}

      <div className='amv-slim-grid'>
        <article className='amv-slim-kaart' data-amv-inactiviteit=''>
          <strong>
            <Clock aria-hidden='true' />{' '}
            {tr(lang, 'Автовидалення через неактивність', 'Automatische verwijdering bij inactiviteit')}
          </strong>
          <p className='amv-hint'>
            {tr(
              lang,
              'Оберіть термін без входів, після якого профіль та всі прив’язки буде очищено автоматично.',
              'Kies na hoeveel tijd zonder aanmelding dit profiel automatisch gewist wordt.',
            )}
          </p>
          <label className='amv-sleutel-veld' htmlFor='amv-inactiviteit-select'>
            <span>{tr(lang, 'Строк неактивності', 'Inactiviteitstermijn')}</span>
            <select
              id='amv-inactiviteit-select'
              name='amvInactiviteitBeleid'
              className='amv-profiel-select'
              data-amv-inactiviteit-select=''
              value={beleid}
              onChange={(e) => setBeleid(e.target.value as InactiviteitBeleidId)}
            >
              {INACTIVITEIT_OPTIES.map((o) => (
                <option key={o.id} value={o.id}>
                  {lang === 'nl' ? o.nl : o.uk}
                </option>
              ))}
            </select>
          </label>
          <div className='amv-slim-acties'>
            <button type='button' className='amv-knop is-hoofd is-klein' disabled={bezig} onClick={() => void slaInactiviteitOp()}>
              {tr(lang, 'Зберегти правило', 'Beleid opslaan')}
            </button>
          </div>
        </article>

        <article className='amv-slim-kaart' data-amv-verwanten=''>
          <strong>
            <Users aria-hidden='true' />{' '}
            {tr(lang, 'Споріднені та дубльовані профілі', 'Verwante en dubbele profielen')}
          </strong>
          {verwanten.length === 0 ? (
            <p className='amv-hint'>
              {tr(lang, 'Активних збігів із іншими профілями не знайдено.', 'Geen overeenkomsten met andere profielen gevonden.')}
            </p>
          ) : (
            verwanten.map((v) => (
              <div key={v.userId} className='amv-sleutel-form' data-amv-verwant={v.userId}>
                <strong>{v.naamMasker} ({v.labelMasker})</strong>
                <div className='amv-signaal-chips'>
                  {(lang === 'nl' ? v.signalenNl : v.signalenUk).map((s) => (
                    <span key={s} className='amv-signaal-chip'>{s}</span>
                  ))}
                </div>
                <div className='amv-slim-acties'>
                  <button
                    type='button'
                    className='amv-knop is-hoofd is-klein'
                    disabled={bezig || v.isEigenaar}
                    onClick={() => setActiefZlitId(actiefZlitId === v.userId ? '' : v.userId)}
                  >
                    <GitMerge aria-hidden='true' />
                    {tr(lang, 'Об’єднати без втрат', 'Verliesvrij samenvoegen')}
                  </button>
                  {!v.isEigenaar ? (
                    <button type='button' className='amv-knop is-klein' disabled={bezig} onClick={() => void verwijderExtra(v.userId)}>
                      <Trash2 aria-hidden='true' />
                      {tr(lang, 'Видалити зайвий назавжди', 'Overtollig definitief wissen')}
                    </button>
                  ) : null}
                  <button type='button' className='amv-knop is-klein' disabled={bezig} onClick={() => void negeer(v.userId)}>
                    {tr(lang, 'Прийняти рішення пізніше', 'Later beslissen')}
                  </button>
                </div>
                {actiefZlitId === v.userId ? (
                  <div className='amv-bereik-keuze'>
                    <strong>{tr(lang, 'Одноразовий вибір вигляду інтерфейсу після об’єднання', 'Eenmalige keuze van uiterlijk na samenvoegen')}</strong>
                    {SAMENVOEG_WEERGAVE_OPTIES.map((opt) => (
                      <label key={opt.id} className='amv-bereik-optie' htmlFor={`amv-weergave-${v.userId}-${opt.id}`}>
                        <input
                          id={`amv-weergave-${v.userId}-${opt.id}`}
                          type='radio'
                          name={`weergave-${v.userId}`}
                          checked={weergaveKeuze === opt.id}
                          onChange={() => setWeergaveKeuze(opt.id)}
                        />
                        <span>
                          <strong>{lang === 'nl' ? opt.nl : opt.uk}</strong>
                          <br />
                          <small>{lang === 'nl' ? opt.uitlegNl : opt.uitlegUk}</small>
                        </span>
                      </label>
                    ))}
                    <label className='amv-sleutel-veld' htmlFor={`amv-wachtwoord-${v.userId}`}>
                      <span>{tr(lang, 'Пароль другого профілю (якщо в нього не виконано вхід у цьому браузері)', 'Wachtwoord van het andere profiel (indien niet aangemeld in deze browser)')}</span>
                      <input id={`amv-wachtwoord-${v.userId}`} name={`amvTweedeProfielWachtwoord_${v.userId}`} type='password' value={wachtwoord} onChange={(e) => setWachtwoord(e.target.value)} autoComplete='current-password' />
                    </label>
                    <button type='button' className='amv-knop is-hoofd is-klein' disabled={bezig} onClick={() => void voegSamen(v.userId)}>
                      {tr(lang, 'Підтвердити об’єднання', 'Samenvoegen bevestigen')}
                    </button>
                  </div>
                ) : null}
              </div>
            ))
          )}
          {(data?.genegeerdeAantal || 0) > 0 && !toonGenegeerd ? (
            <button type='button' className='amv-knop is-klein' onClick={() => { setToonGenegeerd(true); void laad(true); }}>
              {tr(lang, `Показати відкладені (${data?.genegeerdeAantal})`, `Uitgestelde tonen (${data?.genegeerdeAantal})`)}
            </button>
          ) : null}
        </article>

        {herstelbare.length > 0 ? (
          <article className='amv-slim-kaart' data-amv-herstelbare=''>
            <strong>
              <ShieldAlert aria-hidden='true' />{' '}
              {tr(lang, 'Профілі, доступні для відновлення', 'Herstelbare profielen')}
            </strong>
            {herstelbare.map((h) => (
              <div key={h.userId} className='amv-sleutel-form'>
                <strong>{h.naamMasker} ({h.labelMasker})</strong>
                <div className='amv-slim-acties'>
                  <button type='button' className='amv-knop is-hoofd is-klein' disabled={bezig} onClick={() => void herstelProfiel(h.userId)}>
                    <RotateCcw aria-hidden='true' />
                    {tr(lang, 'Відновити доступ', 'Toegang herstellen')}
                  </button>
                </div>
              </div>
            ))}
          </article>
        ) : null}
      </div>
    </section>
  );
}
