// Центр вхідних матеріалів розумного простору Хмари (/postvak-in, CLOUD-002, КТ-7, L1-083, L2-089).
// Inkomend centrum op de serverroute /api/owner/cloud/vnext/inkomend met alle 9 snelle verwerkingsacties zonder 200-bestandenplafond.

import { useCallback, useEffect, useState } from 'react';
import {
  Archive, BellPlus, Briefcase, CheckSquare, Clock3, Folder, GitMerge, Inbox,
  LoaderCircle, MailPlus, Star, X,
} from 'lucide-react';
import type { CloudBestand } from '../../../shared/cloud-vnext-model';
import { cloudClient } from '../cloud-client';
import type { OnderdeelProps } from '../CloudPagina';
import { SOORT_ICOON, cloudFoutTekst, isBouwFout, sessieZet } from '../hulp';
import Laag from '../Laag';
import MapKiezer from '../MapKiezer';
import { bytesTekst, geledenTekst, tr } from '../tekst';

type InkomendRij = {
  id: string;
  bestandId: string;
  naam: string;
  bronKanaal: string;
  afzender: string;
  bytes: number;
  soort: CloudBestand['soort'];
  favoriet: boolean;
  aangemaaktOp: string;
  categorieId?: string | null;
  belangrijkheid?: string;
  bestand?: CloudBestand;
};

export default function PostvakIn({ lang, ov, vernieuw, toon, naarTab, zetZaakId }: OnderdeelProps) {
  const [rijen, setRijen] = useState<InkomendRij[]>([]);
  const [gekozenIds, setGekozenIds] = useState<string[]>([]);
  const [laden, setLaden] = useState(true);
  const [bouw, setBouw] = useState(false);
  const [fout, setFout] = useState('');
  const [besig, setBesig] = useState(false);

  const [kiesMapVoor, setKiesMapVoor] = useState<InkomendRij | null>(null);
  const [kiesZaakVoor, setKiesZaakVoor] = useState<InkomendRij | null>(null);
  const [gekozenZaakId, setGekozenZaakId] = useState('');
  const [samenTitel, setSamenTitel] = useState('');

  const laad = useCallback(async () => {
    setLaden(true);
    try {
      const inkRes = await cloudClient.inkomend({ actie: 'lijst', stand: 'nieuw' });
      const serverItems = Array.isArray(inkRes.items || inkRes.inkomend) ? (inkRes.items || inkRes.inkomend) : [];
      const uitServer: InkomendRij[] = serverItems.map((it: Record<string, any>) => ({
        id: String(it.id),
        bestandId: String(it.bestandId || it.bestand_id || it.bestand?.id || ''),
        naam: String(it.naam || it.titel || it.bestand?.naam || tr(lang, 'Вхідний матеріал', 'Inkomend stuk')),
        bronKanaal: String(it.bronKanaal || it.bron_kanaal || it.bron || 'upload'),
        afzender: String(it.afzender || ''),
        bytes: Number(it.bytes ?? it.bestand?.bytes ?? 0),
        soort: (it.bestand?.soort || 'document') as CloudBestand['soort'],
        favoriet: Boolean(it.bestand?.favoriet),
        aangemaaktOp: String(it.aangemaaktOp || it.aangemaakt_op || new Date().toISOString()),
        categorieId: it.categorieId ?? it.categorie_id ?? null,
        belangrijkheid: String(it.belangrijkheid || 'gewoon'),
        bestand: it.bestand as CloudBestand | undefined,
      }));

      // Доповнюємо також нерозкладеними файлами без папки та без простору для зворотної сумісності
      const bestRes = await cloudClient.bestanden({ prullenbak: false, sorteer: 'datum', oplopend: false }).catch(() => null);
      const gezieneBestandIds = new Set(uitServer.map((x) => x.bestandId).filter(Boolean));
      const losseBestanden: InkomendRij[] = (bestRes?.bestanden || [])
        .filter((b) => !b.workspaceId && !b.zaakId && !b.mapId && !gezieneBestandIds.has(b.id))
        .map((b) => ({
          id: b.id,
          bestandId: b.id,
          naam: b.naam,
          bronKanaal: b.bron || 'eigen',
          afzender: '',
          bytes: b.bytes,
          soort: b.soort,
          favoriet: b.favoriet,
          aangemaaktOp: b.aangemaaktOp,
          categorieId: b.categorieId ?? null,
          belangrijkheid: b.belangrijkheid || 'gewoon',
          bestand: b,
        }));

      setBouw(false);
      setFout('');
      setRijen([...uitServer, ...losseBestanden]);
    } catch (e) {
      if (isBouwFout(e)) {
        setBouw(true);
        setFout('');
        setRijen([]);
      } else {
        setFout(cloudFoutTekst(lang, e));
      }
    } finally {
      setLaden(false);
    }
  }, [lang]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const openBestand = (r: InkomendRij) => {
    if (r.bestand) sessieZet('cvn-open', JSON.stringify(r.bestand));
    else if (r.bestandId) sessieZet('cvn-open', r.bestandId);
    naarTab('files');
  };

  const wisselKeuze = (id: string) => {
    setGekozenIds((oud) => (oud.includes(id) ? oud.filter((x) => x !== id) : [...oud, id]));
  };

  const voerInkomendActieUit = async (
    actie:
      | 'plaats-in-zaak'
      | 'bewaar-in-map'
      | 'maak-taak'
      | 'maak-herinnering'
      | 'maak-mail-concept'
      | 'voeg-samen'
      | 'stel-uit'
      | 'archiveer'
      | 'verwijder',
    payload: Record<string, unknown>,
    meldingUk: string,
    meldingNl: string,
  ) => {
    setBesig(true);
    setFout('');
    try {
      await cloudClient.inkomend({ actie, ...payload });
      toon(tr(lang, meldingUk, meldingNl));
      await laad();
      await vernieuw();
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBesig(false);
    }
  };

  const naarMap = (r: InkomendRij, mapId: string | null) => {
    setKiesMapVoor(null);
    void voerInkomendActieUit(
      'bewaar-in-map',
      { id: r.id, bestandId: r.bestandId, mapId },
      `«${r.naam}» збережено у вибраній теці.`,
      `«${r.naam}» opgeborgen in de gekozen map.`,
    );
  };

  const plaatsInZaak = () => {
    if (!kiesZaakVoor || !gekozenZaakId) return;
    const doel = kiesZaakVoor;
    const zId = gekozenZaakId;
    setKiesZaakVoor(null);
    void voerInkomendActieUit(
      'plaats-in-zaak',
      { id: doel.id, bestandId: doel.bestandId, zaakId: zId },
      `«${doel.naam}» прикріплено до Справи.`,
      `«${doel.naam}» toegevoegd aan de Zaak.`,
    ).then(() => {
      zetZaakId?.(zId);
    });
  };

  const voegGekozenSamen = () => {
    if (gekozenIds.length === 0) return;
    const titel = samenTitel.trim() || tr(lang, 'Об’єднана справа вхідних', 'Gebundelde zaak uit inkomend');
    void voerInkomendActieUit(
      'voeg-samen',
      { ids: gekozenIds, titel },
      `Об’єднано матеріалів у Справу: ${gekozenIds.length}.`,
      `${gekozenIds.length} inkomende stukken samengevoegd in een Zaak.`,
    ).then(() => {
      setGekozenIds([]);
      setSamenTitel('');
    });
  };

  const ster = (r: InkomendRij) => {
    if (!r.bestandId) return;
    setBesig(true);
    setFout('');
    cloudClient
      .bestandFavoriet([r.bestandId], !r.favoriet)
      .then(() => {
        setRijen((rs) => rs.map((x) => (x.id === r.id ? { ...x, favoriet: !r.favoriet } : x)));
        void vernieuw();
      })
      .catch((e) => setFout(cloudFoutTekst(lang, e)))
      .finally(() => setBesig(false));
  };

  const beschikbareZaken = ov?.zaken || [];

  return (
    <section className='cvn-blok cvn-postvak' data-cvn-postvak='' aria-label={tr(lang, 'Центр вхідних матеріалів', 'Inkomend centrum')}>
      <h3>
        <Inbox aria-hidden='true' />
        {tr(lang, 'Центр вхідних матеріалів (пошта, GitHub, сканер, пристрої)', 'Inkomend centrum (e-mail, GitHub, scanner, apparaten)')}
      </h3>

      {gekozenIds.length > 0 ? (
        <div className='cvn-ai-snel' role='group' aria-label={tr(lang, 'Групова дія над вибраними вхідними', 'Groepsactie op geselecteerde stukken')}>
          <input
            value={samenTitel}
            onChange={(e) => setSamenTitel(e.target.value)}
            placeholder={tr(lang, 'Назва Справи для об’єднання…', 'Titel van Zaak voor samenvoegen…')}
            aria-label={tr(lang, 'Назва нової Справи', 'Titel van nieuwe Zaak')}
          />
          <button type='button' className='cvn-knop is-klein is-hoofd' disabled={besig} onClick={voegGekozenSamen} data-cvn-inkomend-samen=''>
            <GitMerge aria-hidden='true' />
            {tr(lang, `Об’єднати у Справу (${gekozenIds.length})`, `Samenvoegen in Zaak (${gekozenIds.length})`)}
          </button>
        </div>
      ) : null}

      {bouw ? (
        <p className='cvn-melding is-info' role='status' data-cvn-bouw=''>
          {tr(lang, 'Серверна частина цього розділу ще збирається — список з’явиться, щойно сервер буде готовий.', 'De serverkant van dit onderdeel is nog in aanbouw — de lijst volgt zodra de server klaar is.')}
        </p>
      ) : null}
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
      {laden && !rijen.length ? (
        <p className='cvn-hint' role='status' aria-busy='true'>
          <LoaderCircle className='cvn-draai' aria-hidden='true' />
          {tr(lang, 'Завантаження черги надходжень…', 'Wachtrij van binnenkomsten laden…')}
        </p>
      ) : null}
      {!laden && !bouw && !rijen.length ? (
        <div className='cvn-leeg' data-cvn-leeg='postvak'>
          <p>{tr(lang, 'Усе розкладено — нових необроблених надходжень немає.', 'Alles is verwerkt — er liggen geen onverdeelde stukken.')}</p>
        </div>
      ) : null}

      {rijen.length > 0 ? (
        <ul className='cvn-postvak-rijen' role='list'>
          {rijen.map((r) => {
            const Icoon = SOORT_ICOON[r.soort] || SOORT_ICOON.document;
            const gekozen = gekozenIds.includes(r.id);
            return (
              <li key={r.id} data-cvn-kaart={r.id}>
                <input
                  type='checkbox'
                  checked={gekozen}
                  onChange={() => wisselKeuze(r.id)}
                  aria-label={tr(lang, `Вибрати ${r.naam}`, `${r.naam} selecteren`)}
                />
                <button
                  type='button'
                  className='cvn-postvak-open'
                  onClick={() => openBestand(r)}
                  aria-label={tr(lang, `Відкрити ${r.naam}`, `${r.naam} openen`)}
                >
                  <Icoon aria-hidden='true' />
                  <span className='cvn-mini-naam'>{r.naam}</span>
                  <span className='cvn-mini-meta'>
                    {r.bronKanaal}
                    {r.afzender ? ` · ${r.afzender}` : ''} · {bytesTekst(lang, r.bytes)} · {geledenTekst(lang, r.aangemaaktOp)}
                  </span>
                </button>

                <span className='cvn-postvak-acties' data-cvn-acties={r.id}>
                  <button
                    type='button'
                    className='cvn-knop is-klein'
                    disabled={besig}
                    onClick={() => {
                      setKiesZaakVoor(r);
                      if (beschikbareZaken[0]?.id && !gekozenZaakId) setGekozenZaakId(beschikbareZaken[0].id);
                    }}
                  >
                    <Briefcase aria-hidden='true' />
                    {tr(lang, 'У Справу', 'In Zaak')}
                  </button>
                  <button type='button' className='cvn-knop is-klein' disabled={besig} onClick={() => setKiesMapVoor(r)}>
                    <Folder aria-hidden='true' />
                    {tr(lang, 'До теки', 'Naar map')}
                  </button>
                  <button
                    type='button'
                    className='cvn-knop is-klein'
                    disabled={besig}
                    onClick={() =>
                      void voerInkomendActieUit(
                        'maak-taak',
                        { id: r.id, bestandId: r.bestandId, titel: r.naam },
                        `Створено завдання за матеріалом «${r.naam}».`,
                        `Taak aangemaakt voor «${r.naam}».`,
                      )
                    }
                  >
                    <CheckSquare aria-hidden='true' />
                    {tr(lang, 'Завдання', 'Taak')}
                  </button>
                  <button
                    type='button'
                    className='cvn-knop is-klein'
                    disabled={besig}
                    onClick={() =>
                      void voerInkomendActieUit(
                        'maak-herinnering',
                        { id: r.id, bestandId: r.bestandId, titel: r.naam },
                        'Нагадування додано до Календаря.',
                        'Herinnering toegevoegd aan Agenda.',
                      )
                    }
                  >
                    <BellPlus aria-hidden='true' />
                    {tr(lang, 'Нагадування', 'Herinnering')}
                  </button>
                  <button
                    type='button'
                    className='cvn-knop is-klein'
                    disabled={besig}
                    onClick={() =>
                      void voerInkomendActieUit(
                        'maak-mail-concept',
                        { id: r.id, bestandId: r.bestandId, onderwerp: `Re: ${r.naam}` },
                        'Чернетку відповіді створено у Пошті (без автонадсилання).',
                        'Conceptantwoord aangemaakt in Post (zonder automatisch verzenden).',
                      )
                    }
                  >
                    <MailPlus aria-hidden='true' />
                    {tr(lang, 'Чернетка листа', 'E-mailconcept')}
                  </button>
                  <button
                    type='button'
                    className='cvn-knop is-klein'
                    disabled={besig}
                    onClick={() =>
                      void voerInkomendActieUit(
                        'stel-uit',
                        { id: r.id, bestandId: r.bestandId },
                        `Розгляд «${r.naam}» відкладено.`,
                        `Beoordeling van «${r.naam}» uitgesteld.`,
                      )
                    }
                  >
                    <Clock3 aria-hidden='true' />
                    {tr(lang, 'Відкласти', 'Uitstellen')}
                  </button>
                  <button
                    type='button'
                    className='cvn-knop is-klein'
                    disabled={besig}
                    onClick={() =>
                      void voerInkomendActieUit(
                        'archiveer',
                        { id: r.id, bestandId: r.bestandId },
                        `«${r.naam}» перенесено до архіву.`,
                        `«${r.naam}» gearchiveerd.`,
                      )
                    }
                  >
                    <Archive aria-hidden='true' />
                    {tr(lang, 'В архів', 'Archiveren')}
                  </button>
                  <button
                    type='button'
                    className='cvn-icoonknop'
                    disabled={besig}
                    aria-label={tr(lang, `Пропустити ${r.naam}`, `${r.naam} negeren`)}
                    onClick={() =>
                      void voerInkomendActieUit(
                        'verwijder',
                        { id: r.id, actieReden: 'negeer' },
                        `«${r.naam}» прибрано з черги вхідних.`,
                        `«${r.naam}» uit de wachtrij verwijderd.`,
                      )
                    }
                  >
                    <X aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className={`cvn-icoonknop cvn-ster${r.favoriet ? ' is-aan' : ''}`}
                    data-cvn-favoriet={r.id}
                    aria-pressed={r.favoriet}
                    disabled={besig}
                    aria-label={
                      r.favoriet
                        ? tr(lang, `Прибрати ${r.naam} з обраного`, `${r.naam} uit favorieten`)
                        : tr(lang, `Додати ${r.naam} до обраного`, `${r.naam} favoriet maken`)
                    }
                    onClick={() => ster(r)}
                  >
                    <Star aria-hidden='true' />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {kiesMapVoor ? (
        <Laag
          lang={lang}
          soort='venster'
          titel={tr(lang, `До теки — ${kiesMapVoor.naam}`, `Naar een map — ${kiesMapVoor.naam}`)}
          onSluit={() => setKiesMapVoor(null)}
        >
          {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
          <MapKiezer lang={lang} bezig={besig} onKies={(mapId) => naarMap(kiesMapVoor, mapId)} />
        </Laag>
      ) : null}

      {kiesZaakVoor ? (
        <Laag
          lang={lang}
          soort='venster'
          titel={tr(lang, `Прикріпити до Справи — ${kiesZaakVoor.naam}`, `In Zaak plaatsen — ${kiesZaakVoor.naam}`)}
          onSluit={() => setKiesZaakVoor(null)}
        >
          <div className='cvn-laag-vorm'>
            {beschikbareZaken.length === 0 ? (
              <p className='cvn-hint'>
                {tr(lang, 'Спершу створіть Справу у розділі «Справи й простори».', 'Maak eerst een Zaak aan bij «Zaken en werkruimtes».')}
              </p>
            ) : (
              <label>
                <span>{tr(lang, 'Цільова Справа', 'Doelzaak')}</span>
                <select value={gekozenZaakId} onChange={(e) => setGekozenZaakId(e.target.value)}>
                  <option value=''>{tr(lang, '— оберіть Справу —', '— kies een Zaak —')}</option>
                  {beschikbareZaken.map((z) => (
                    <option key={z.id} value={z.id}>{z.titel}</option>
                  ))}
                </select>
              </label>
            )}
            <div className='cvn-laag-knoppen'>
              <button type='button' className='cvn-knop is-hoofd' disabled={besig || !gekozenZaakId} onClick={plaatsInZaak}>
                {tr(lang, 'Додати у Справу', 'Toevoegen aan Zaak')}
              </button>
              <button type='button' className='cvn-knop' onClick={() => setKiesZaakVoor(null)}>
                {tr(lang, 'Скасувати', 'Annuleren')}
              </button>
            </div>
          </div>
        </Laag>
      ) : null}
    </section>
  );
}
