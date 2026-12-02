// Розділ Розумних автоматизацій простору Хмари (/automatiseringen): візуальний конструктор правил, пробний прогін proef без мутацій,
// режим ручного підтвердження bevestigingVereist та журнал виконань geschiedenis (CLOUD-002, L1-088).
// Slimme automatiseringen met visuele regelbouwer, mutatievrije proefloop (proef), handmatige bevestiging en uitvoeringsgeschiedenis.

import { useCallback, useEffect, useState } from 'react';
import { Check, Play, Plus, Trash2, Workflow } from 'lucide-react';
import { STANDAARD_CLOUD_CATEGORIEEN } from '../../../shared/cloud-slimme-model';
import { cloudClient } from '../cloud-client';
import type { OnderdeelProps } from '../CloudPagina';
import { cloudFoutTekst } from '../hulp';
import { datumTekst, tr } from '../tekst';

export default function Automatiseringen({ lang, ov, toon }: OnderdeelProps) {
  const [regels, setRegels] = useState<Array<Record<string, any>>>([]);
  const [geschiedenis, setGeschiedenis] = useState<Array<Record<string, any>>>([]);
  const [naam, setNaam] = useState('');
  const [instellingBevat, setInstellingBevat] = useState('');
  const [zetCategorieId, setZetCategorieId] = useState('gezondheid');
  const [bevestigingVereist, setBevestigingVereist] = useState(true);
  const [proefBestandId, setProefBestandId] = useState('');
  const [proefUitkomst, setProefUitkomst] = useState<Array<Record<string, any>> | null>(null);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const laad = useCallback(async () => {
    try {
      const [rLijst, rGesch] = await Promise.all([
        cloudClient.automatiseringenSlim({ actie: 'lijst' }),
        cloudClient.automatiseringenSlim({ actie: 'geschiedenis' }),
      ]);
      setRegels(Array.isArray(rLijst.regels) ? rLijst.regels : []);
      setGeschiedenis(Array.isArray(rGesch.geschiedenis) ? rGesch.geschiedenis : []);
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    }
  }, [lang]);

  useEffect(() => {
    void laad();
  }, [laad]);

  useEffect(() => {
    if (!proefBestandId && ov?.recent[0]?.id) {
      setProefBestandId(ov.recent[0].id);
    }
  }, [ov, proefBestandId]);

  const bewaarNieuweRegel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (naam.trim().length < 2) return;
    setBezig(true);
    setFout('');
    try {
      await cloudClient.automatiseringenSlim({
        actie: 'bewaar',
        naam: naam.trim(),
        actief: true,
        bevestigingVereist,
        uitvoerModus: bevestigingVereist ? 'bevestiging_vereist' : 'automatisch',
        voorwaarden: {
          ...(instellingBevat.trim() ? { instellingBevat: instellingBevat.trim() } : {}),
        },
        acties: {
          ...(zetCategorieId ? { zetCategorieId } : {}),
        },
      });
      setNaam('');
      setInstellingBevat('');
      toon(tr(lang, 'Правило автоматизації збережено.', 'Automatiseringsregel opgeslagen.'));
      await laad();
    } catch (err) {
      setFout(cloudFoutTekst(lang, err));
    } finally {
      setBezig(false);
    }
  };

  const draaiProef = async () => {
    if (!proefBestandId) return;
    setBezig(true);
    setFout('');
    try {
      const r = await cloudClient.automatiseringenSlim({
        actie: 'proef',
        bestandId: proefBestandId,
        regel: {
          naam: naam.trim() || 'Пробне правило',
          voorwaarden: {
            ...(instellingBevat.trim() ? { instellingBevat: instellingBevat.trim() } : {}),
          },
          acties: {
            ...(zetCategorieId ? { zetCategorieId } : {}),
          },
        },
      });
      setProefUitkomst(Array.isArray(r.geplandeWijzigingen) ? r.geplandeWijzigingen : []);
    } catch (err) {
      setFout(cloudFoutTekst(lang, err));
    } finally {
      setBezig(false);
    }
  };

  const schakelRegel = async (id: string, actief: boolean) => {
    setBezig(true);
    try {
      await cloudClient.automatiseringenSlim({ actie: 'schakel', id, actief });
      await laad();
    } catch (err) {
      setFout(cloudFoutTekst(lang, err));
    } finally {
      setBezig(false);
    }
  };

  const verwijderRegel = async (id: string) => {
    setBezig(true);
    try {
      await cloudClient.automatiseringenSlim({ actie: 'verwijder', id });
      await laad();
    } catch (err) {
      setFout(cloudFoutTekst(lang, err));
    } finally {
      setBezig(false);
    }
  };

  const bevestigVoorstel = async (regelId: string, bestandId: string) => {
    setBezig(true);
    try {
      await cloudClient.automatiseringenSlim({ actie: 'bevestig-run', regelId, bestandId });
      toon(tr(lang, 'Запропоновану дію підтверджено та виконано.', 'Voorgestelde actie bevestigd en uitgevoerd.'));
      await laad();
    } catch (err) {
      setFout(cloudFoutTekst(lang, err));
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className='cvn-automatiseringen' data-cvn-automatiseringen=''>
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}

      <section className='cvn-blok' aria-label={tr(lang, 'Конструктор правила автоматизації', 'Regelbouwer voor automatisering')}>
        <h3>
          <Workflow aria-hidden='true' />
          {tr(lang, 'Нове правило автоматизації', 'Nieuwe automatiseringsregel')}
        </h3>
        <form className='cvn-vast-vorm' onSubmit={(e) => void bewaarNieuweRegel(e)}>
          <label>
            <span>{tr(lang, 'Назва правила', 'Naam van de regel')}</span>
            <input
              value={naam}
              onChange={(e) => setNaam(e.target.value)}
              placeholder={tr(lang, 'Наприклад: Листи CM у категорію Медицина', 'Bijv.: CM-brieven naar Gezondheid')}
            />
          </label>
          <label>
            <span>{tr(lang, 'Умова: установа або назва містить', 'Voorwaarde: instelling of naam bevat')}</span>
            <input
              value={instellingBevat}
              onChange={(e) => setInstellingBevat(e.target.value)}
              placeholder='CM, FOD, Monobank…'
            />
          </label>
          <label>
            <span>{tr(lang, 'Дія: призначити категорію', 'Actie: categorie toewijzen')}</span>
            <select value={zetCategorieId} onChange={(e) => setZetCategorieId(e.target.value)}>
              {STANDAARD_CLOUD_CATEGORIEEN.map((c) => (
                <option key={c.id} value={c.id}>{tr(lang, c.naam.uk, c.naam.nl)}</option>
              ))}
            </select>
          </label>
          <label className='cvn-check-rij'>
            <input
              type='checkbox'
              checked={bevestigingVereist}
              onChange={(e) => setBevestigingVereist(e.target.checked)}
            />
            <span>{tr(lang, 'Вимагати мого підтвердження перед виконанням (рекомендовано)', 'Vraag eerst mijn bevestiging vóór uitvoering (aanbevolen)')}</span>
          </label>
          <div className='cvn-snel'>
            <button type='submit' className='cvn-knop is-hoofd' disabled={bezig || naam.trim().length < 2}>
              <Plus aria-hidden='true' />
              {tr(lang, 'Зберегти правило', 'Regel bewaren')}
            </button>
            {ov?.recent.length ? (
              <>
                <select
                  value={proefBestandId}
                  onChange={(e) => setProefBestandId(e.target.value)}
                  aria-label={tr(lang, 'Зразок файла для пробного прогону', 'Voorbeeldbestand voor proefloop')}
                >
                  {ov.recent.map((b) => (
                    <option key={b.id} value={b.id}>{b.naam}</option>
                  ))}
                </select>
                <button type='button' className='cvn-knop' disabled={bezig || !proefBestandId} onClick={() => void draaiProef()} data-cvn-proef=''>
                  <Play aria-hidden='true' />
                  {tr(lang, 'Випробувати на зразку (без змін)', 'Proefloop op voorbeeld (zonder wijziging)')}
                </button>
              </>
            ) : null}
          </div>
        </form>

        {proefUitkomst !== null ? (
          <div className='cvn-melding is-info' role='status' data-cvn-proef-uitkomst=''>
            {proefUitkomst.length === 0
              ? tr(lang, 'Пробний прогін завершено (0 мутацій): вибраний зразок не підпадає під умову правила.', 'Proefloop voltooid (0 mutaties): het gekozen bestand voldoet niet aan de voorwaarde.')
              : proefUitkomst.map((w, idx) => (
                  <div key={idx}>{tr(lang, w.uitleg?.uk || '', w.uitleg?.nl || '')}</div>
                ))}
          </div>
        ) : null}
      </section>

      <section className='cvn-blok' aria-label={tr(lang, 'Активні правила', 'Ingestelde regels')}>
        <h3>{tr(lang, 'Ваші правила', 'Uw regels')}</h3>
        {regels.length ? (
          <ul className='cvn-versie-rijen'>
            {regels.map((r) => (
              <li key={r.id}>
                <strong>{r.naam}</strong>
                <span className='cvn-hint'>
                  {r.bevestigingVereist
                    ? tr(lang, 'З підтвердженням', 'Met bevestiging')
                    : tr(lang, 'Автоматично', 'Automatisch')}
                </span>
                <span className='cvn-versie-acties'>
                  <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => void schakelRegel(String(r.id), !r.actief)}>
                    {r.actief ? tr(lang, 'Призупинити', 'Pauzeren') : tr(lang, 'Увімкнути', 'Inschakelen')}
                  </button>
                  <button type='button' className='cvn-icoonknop' disabled={bezig} aria-label={tr(lang, 'Видалити правило', 'Regel verwijderen')} onClick={() => void verwijderRegel(String(r.id))}>
                    <Trash2 aria-hidden='true' />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className='cvn-hint'>{tr(lang, 'Правил ще не створено.', 'Nog geen automatiseringsregels aangemaakt.')}</p>
        )}
      </section>

      <section className='cvn-blok' aria-label={tr(lang, 'Журнал запусків правил', 'Uitvoeringsgeschiedenis')}>
        <h3>{tr(lang, 'Історія виконань та очікувані рішення', 'Geschiedenis en wachtende voorstellen')}</h3>
        {geschiedenis.length ? (
          <ul className='cvn-versie-rijen' data-cvn-automatisering-geschiedenis=''>
            {geschiedenis.map((g) => (
              <li key={g.id}>
                <strong>{g.regelNaam || g.regelId}</strong>
                <span>{g.resultaat}</span>
                <span className='cvn-hint'>{datumTekst(lang, g.uitgevoerdOp)}</span>
                {g.resultaat === 'voorgesteld' && g.bestandId ? (
                  <span className='cvn-versie-acties'>
                    <button
                      type='button'
                      className='cvn-knop is-klein is-hoofd'
                      disabled={bezig}
                      onClick={() => void bevestigVoorstel(String(g.regelId), String(g.bestandId))}
                    >
                      <Check aria-hidden='true' />
                      {tr(lang, 'Підтвердити виконання', 'Uitvoering bevestigen')}
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className='cvn-hint'>{tr(lang, 'Історія запусків поки порожня.', 'Nog geen geregistreerde uitvoeringen.')}</p>
        )}
      </section>
    </div>
  );
}
