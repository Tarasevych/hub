// Налаштування розумного простору Хмари (/instellingen): власні життєві категорії, авторозпізнавання та межі дозволів ШІ (CLOUD-002, L1-090).
// Ruimte-instellingen van Mijn Ruimte Cloud voor levenscategorieën, herkenning en AI-toegangsgrenzen.

import { useCallback, useEffect, useState } from 'react';
import { Plus, Settings2, ShieldCheck } from 'lucide-react';
import { STANDAARD_CLOUD_CATEGORIEEN } from '../../../shared/cloud-slimme-model';
import { cloudClient } from '../cloud-client';
import type { OnderdeelProps } from '../CloudPagina';
import { cloudFoutTekst } from '../hulp';
import { tr } from '../tekst';

export default function Instellingen({ lang, toon }: OnderdeelProps) {
  const [categorieen, setCategorieen] = useState<Array<Record<string, any>>>([...STANDAARD_CLOUD_CATEGORIEEN]);
  const [autoHerkenningAan, setAutoHerkenningAan] = useState(true);
  const [aiLezenToegestaan, setAiLezenToegestaan] = useState(true);
  const [gevoeligeWaarschuwingAan, setGevoeligeWaarschuwingAan] = useState(true);
  const [catNaamUk, setCatNaamUk] = useState('');
  const [catNaamNl, setCatNaamNl] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const laad = useCallback(async () => {
    try {
      const [instRes, catRes] = await Promise.all([
        cloudClient.gebeurtenissen({ actie: 'instellingen-lees' }),
        cloudClient.herkenning({ actie: 'categorieen-lijst' }).catch(() => ({ categorieen: STANDAARD_CLOUD_CATEGORIEEN })),
      ]);
      const inst = instRes.instellingen || {};
      if (typeof inst.autoHerkenningAan === 'boolean') setAutoHerkenningAan(inst.autoHerkenningAan);
      if (typeof inst.aiLezenToegestaan === 'boolean') setAiLezenToegestaan(inst.aiLezenToegestaan);
      if (typeof inst.gevoeligeWaarschuwingAan === 'boolean') setGevoeligeWaarschuwingAan(inst.gevoeligeWaarschuwingAan);
      if (Array.isArray(catRes.categorieen) && catRes.categorieen.length > 0) {
        setCategorieen(catRes.categorieen);
      }
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    }
  }, [lang]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const bewaarInstellingen = async () => {
    setBezig(true);
    setFout('');
    try {
      await cloudClient.gebeurtenissen({
        actie: 'instellingen-bewaar',
        autoHerkenningAan,
        aiLezenToegestaan,
        gevoeligeWaarschuwingAan,
      });
      toon(tr(lang, 'Налаштування простору збережено.', 'Ruimte-instellingen opgeslagen.'));
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const voegEigenCategorieToe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNaamUk.trim() && !catNaamNl.trim()) return;
    setBezig(true);
    setFout('');
    try {
      await cloudClient.herkenning({
        actie: 'categorie-bewaar',
        naamUk: catNaamUk.trim() || catNaamNl.trim(),
        naamNl: catNaamNl.trim() || catNaamUk.trim(),
      });
      setCatNaamUk('');
      setCatNaamNl('');
      toon(tr(lang, 'Власну категорію додано.', 'Eigen categorie toegevoegd.'));
      await laad();
    } catch (err) {
      setFout(cloudFoutTekst(lang, err));
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className='cvn-instellingen' data-cvn-instellingen=''>
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}

      <section className='cvn-blok' aria-label={tr(lang, 'Межі ШІ та безпеки поширення', 'AI-grenzen en deelbeveiliging')}>
        <h3>
          <ShieldCheck aria-hidden='true' />
          {tr(lang, 'Безпека, розпізнавання та межі дозволів ШІ', 'Beveiliging, herkenning en AI-rechten')}
        </h3>
        <div className='cvn-vast-vorm'>
          <label className='cvn-check-rij'>
            <input type='checkbox' checked={autoHerkenningAan} onChange={(e) => setAutoHerkenningAan(e.target.checked)} />
            <span>{tr(lang, 'Автоматично визначати установу, суму, IBAN та важливість нових документів', 'Automatisch instelling, bedrag, IBAN en urgentie van nieuwe documenten bepalen')}</span>
          </label>
          <label className='cvn-check-rij'>
            <input type='checkbox' checked={aiLezenToegestaan} onChange={(e) => setAiLezenToegestaan(e.target.checked)} />
            <span>{tr(lang, 'Дозволити контекстному ШІ читати лише явно обрані мною файли в кошику джерел', 'Contextuele AI alleen toegang geven tot door mij geselecteerde bronbestanden')}</span>
          </label>
          <label className='cvn-check-rij'>
            <input type='checkbox' checked={gevoeligeWaarschuwingAan} onChange={(e) => setGevoeligeWaarschuwingAan(e.target.checked)} />
            <span>{tr(lang, 'Попереджати перед поширенням документів із РНОКПП, RRN, IBAN або медичними даними', 'Waarschuwen vóór het delen van documenten met RNOKPP, RRN, IBAN of medische gegevens')}</span>
          </label>
          <div>
            <button type='button' className='cvn-knop is-hoofd' disabled={bezig} onClick={() => void bewaarInstellingen()}>
              {tr(lang, 'Зберегти налаштування', 'Instellingen bewaren')}
            </button>
          </div>
        </div>
      </section>

      <section className='cvn-blok' aria-label={tr(lang, 'Життєві категорії документів', 'Levenscategorieën van documenten')}>
        <h3>
          <Settings2 aria-hidden='true' />
          {tr(lang, 'Життєві категорії документів і справ', 'Levenscategorieën voor bestanden en zaken')}
        </h3>
        <div className='cvn-chips'>
          {categorieen.map((c) => (
            <span key={c.id} className='cvn-tag'>
              {c.naam ? tr(lang, c.naam.uk || c.id, c.naam.nl || c.id) : tr(lang, c.naamUk || c.id, c.naamNl || c.id)}
            </span>
          ))}
        </div>
        <form className='cvn-vast-vorm' onSubmit={(e) => void voegEigenCategorieToe(e)}>
          <label>
            <span>{tr(lang, 'Назва власної категорії (українською)', 'Naam eigen categorie (Oekraïens)')}</span>
            <input value={catNaamUk} onChange={(e) => setCatNaamUk(e.target.value)} placeholder={tr(lang, 'Наприклад: Автомобіль', 'Bijv.: Автомобіль')} />
          </label>
          <label>
            <span>{tr(lang, 'Назва власної категорії (нідерландською)', 'Naam eigen categorie (Nederlands)')}</span>
            <input value={catNaamNl} onChange={(e) => setCatNaamNl(e.target.value)} placeholder={tr(lang, 'Наприклад: Voertuig', 'Bijv.: Voertuig')} />
          </label>
          <div>
            <button type='submit' className='cvn-knop' disabled={bezig || (!catNaamUk.trim() && !catNaamNl.trim())}>
              <Plus aria-hidden='true' />
              {tr(lang, 'Додати категорію', 'Categorie toevoegen')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
