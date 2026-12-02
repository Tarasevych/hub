// Робочі простори (Werkruimtes): kaarten uit het overzicht (titel + aantal), «Відкрити» zet het werkruimtefilter
// voor «Мої файли» (sessionStorage 'cvn-ws-filter'), en «Створити» praat RECHTSTREEKS met de bestaande route
// /api/owner/cloud/workspaces/create (geen vNext-route; dezelfde drie regels dienst/tabblad/herkomst als cloud-client).
// Eerlijk: beheren (hernoemen, archiveren, secties) zit in deze release niet hier — dat blijft bij de bestaande stroom.
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Briefcase, FolderOpen, Layers, Plus, Users } from 'lucide-react';
import { api, ApiError } from '../../platform/client';
import { ecosystemTabContext } from '../../tab-context';
import { sessieDienst } from '../../canoniek-navigatie';
import { STANDAARD_CLOUD_CATEGORIEEN } from '../../../shared/cloud-slimme-model';
import type { OnderdeelProps } from '../CloudPagina';
import Laag from '../Laag';
import { sessieZet } from '../hulp';
import { tr } from '../tekst';
import { weigeringZin } from '../../../shared/weigering-tekst';

const ZaakWerkruimte = lazy(() => import('../ZaakWerkruimte'));

// Dezelfde envelop als src/cloud-vnext/cloud-client.ts meegeeft (dat bestand blijft onaangeroerd).
const envelop = (extra: Record<string, unknown> = {}) => ({ service: sessieDienst(), tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ...extra });
const SJABLONEN = ['project', 'documentation', 'meeting', 'personal'] as const;
const SJABLOON_LABEL: Record<(typeof SJABLONEN)[number], [string, string]> = {
  project: ['Проєкт', 'Project'], documentation: ['Документація', 'Documentatie'], meeting: ['Зустрічі', 'Vergaderingen'], personal: ['Особисте', 'Persoonlijk'],
};

type ZaakRij = {
  id: string;
  titel: string;
  omschrijving?: string;
  categorieId?: string | null;
  belangrijkheid?: string;
  status?: string;
  aantalBestanden?: number;
};

export default function Werkruimtes({ lang, ov, vernieuw, toon, naarTab, zaakId, zetZaakId }: OnderdeelProps) {
  const [actieveZaakId, setActieveZaakId] = useState<string>(() => zaakId || '');
  const [zakenLijst, setZakenLijst] = useState<ZaakRij[]>([]);
  const [maakZaakOpen, setMaakZaakOpen] = useState(false);
  const [zaakTitel, setZaakTitel] = useState('');
  const [zaakOmschrijving, setZaakOmschrijving] = useState('');
  const [zaakCategorie, setZaakCategorie] = useState('persoonlijk');

  const [maakOpen, setMaakOpen] = useState(false);
  const [titel, setTitel] = useState('');
  const [omschrijving, setOmschrijving] = useState('');
  const [sjabloon, setSjabloon] = useState<(typeof SJABLONEN)[number]>('project');
  const [besig, setBesig] = useState(false);
  const [mis, setMis] = useState('');

  const laadZaken = useCallback(async () => {
    try {
      const res = await api.post('/api/owner/cloud/vnext/zaken', envelop({ actie: 'lijst' }));
      const rijen = Array.isArray(res.data?.zaken) ? (res.data.zaken as ZaakRij[]) : [];
      setZakenLijst(rijen);
    } catch {
      // Резервно показуємо ov.zaken, якщо маршрут у процесі завантаження
    }
  }, []);

  useEffect(() => {
    void laadZaken();
  }, [laadZaken]);

  useEffect(() => {
    if (zaakId && zaakId !== actieveZaakId) {
      setActieveZaakId(zaakId);
    }
  }, [zaakId, actieveZaakId]);

  const openZaak = (id: string) => {
    setActieveZaakId(id);
    zetZaakId?.(id);
  };

  const sluitZaak = () => {
    setActieveZaakId('');
    zetZaakId?.('');
    void laadZaken();
    void vernieuw();
  };

  const maakNieuweZaak = async () => {
    const naam = zaakTitel.trim();
    if (naam.length < 2) {
      setMis(tr(lang, 'Назва Справи закоротка (від 2 символів).', 'De titel van de Zaak is te kort (vanaf 2 tekens).'));
      return;
    }
    setBesig(true);
    setMis('');
    try {
      const res = await api.post(
        '/api/owner/cloud/vnext/zaken',
        envelop({
          actie: 'nieuw',
          titel: naam.slice(0, 140),
          omschrijving: zaakOmschrijving.trim().slice(0, 600),
          categorieId: zaakCategorie || null,
        }),
      );
      const nieuwId = String(res.data?.zaak?.id || res.data?.id || '');
      setMaakZaakOpen(false);
      setZaakTitel('');
      setZaakOmschrijving('');
      toon(tr(lang, `Справу «${naam}» створено.`, `Zaak «${naam}» aangemaakt.`));
      await laadZaken();
      await vernieuw();
      if (nieuwId) openZaak(nieuwId);
    } catch (e) {
      const code = e instanceof ApiError ? e.message : 'FOUT';
      setMis(weigeringZin(lang, code) ?? tr(lang, `Не вдалося створити Справу (${code}).`, `Zaak aanmaken mislukt (${code}).`));
    } finally {
      setBesig(false);
    }
  };

  const open = (id: string) => { sessieZet('cvn-ws-filter', id); naarTab('files'); };
  const maak = async () => {
    const naam = titel.trim();
    if (naam.length < 2) { setMis(tr(lang, 'Назва закоротка (від 2 символів).', 'De titel is te kort (vanaf 2 tekens).')); return; }
    setBesig(true); setMis('');
    try {
      await api.post('/api/owner/cloud/workspaces/create', envelop({ title: naam.slice(0, 100), description: omschrijving.trim().slice(0, 500), template: sjabloon }));
      setMaakOpen(false); setTitel(''); setOmschrijving('');
      toon(tr(lang, `Простір «${naam}» створено.`, `Werkruimte «${naam}» aangemaakt.`));
      await vernieuw();
    } catch (e) {
      const code = e instanceof ApiError ? e.message : 'FOUT';
      setMis(code === 'CLOUD_WORKSPACE_ALREADY_EXISTS' ? tr(lang, 'Простір із такою назвою вже є.', 'Een werkruimte met deze titel bestaat al.')
        : code === 'CLOUD_WORKSPACE_LIMIT_REACHED' ? tr(lang, 'Досягнуто ліміт просторів.', 'De grens aan werkruimtes is bereikt.')
        : code === 'CLOUD_WORKSPACE_TITLE_REQUIRED' ? tr(lang, 'Назва закоротка (від 2 символів).', 'De titel is te kort (vanaf 2 tekens).')
        : weigeringZin(lang, code) ?? tr(lang, `Не вдалося (${code}).`, `Mislukt (${code}).`));
    } finally { setBesig(false); }
  };

  if (actieveZaakId) {
    return (
      <Suspense fallback={<p className='cvn-hint'>{tr(lang, 'Відкриваємо Справу…', 'Zaak openen…')}</p>}>
        <ZaakWerkruimte
          lang={lang}
          zaakId={actieveZaakId}
          onTerug={sluitZaak}
          naarTab={(t) => naarTab(t)}
          toon={toon}
        />
      </Suspense>
    );
  }

  const zichtbareZaken = zakenLijst.length > 0 ? zakenLijst : (ov?.zaken || []);

  return (
    <div className='cvn-werkruimtes' data-cvn-werkruimtes=''>
      <section className='cvn-blok' aria-label={tr(lang, 'Життєві справи', 'Levenszaken')}>
        <h3>
          <Briefcase aria-hidden='true' />
          {tr(lang, 'Життєві Справи (документи, строки, платежі, ШІ)', 'Levenszaken (documenten, termijnen, betalingen, AI)')}
          <button type='button' className='cvn-knop is-klein is-hoofd' data-cvn-zaak-nieuw='' onClick={() => { setMis(''); setMaakZaakOpen(true); }}>
            <Plus aria-hidden='true' />
            {tr(lang, 'Нова Справа', 'Nieuwe Zaak')}
          </button>
        </h3>
        {zichtbareZaken.length === 0 ? (
          <p className='cvn-hint'>
            {tr(
              lang,
              'Створіть першу життєву Справу (наприклад, «Здоров’я та CM», «Податки Бельгія», «Документи Україна»), щоб об’єднати файли, строки оплати, нотатки та підсумок ШІ.',
              'Maak uw eerste Zaak aan (bv. «Gezondheid & CM», «Belastingen België», «Documenten Oekraïne») om bestanden, termijnen, betalingen en AI-samenvattingen te bundelen.',
            )}
          </p>
        ) : (
          <div className='cvn-ws-kaarten' role='list'>
            {zichtbareZaken.map((z) => (
              <article key={z.id} className='cvn-ws-kaart' role='listitem' data-cvn-zaak-kaart={z.id}>
                <strong>{z.titel}</strong>
                <span className='cvn-hint'>
                  {tr(lang, `${z.aantalBestanden ?? 0} файл(ів)`, `${z.aantalBestanden ?? 0} bestand(en)`)}
                  {z.categorieId ? ` · ${z.categorieId}` : ''}
                </span>
                <button type='button' className='cvn-knop is-klein is-hoofd' onClick={() => openZaak(z.id)} data-cvn-open-zaak={z.id}>
                  <Layers aria-hidden='true' />
                  {tr(lang, 'Відкрити Справу', 'Zaak openen')}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className='cvn-blok'>
        <h3><Users aria-hidden='true' />{tr(lang, 'Робочі простори', 'Werkruimtes')}
          <button type='button' className='cvn-knop is-klein' data-cvn-ws-nieuw='' onClick={() => { setMis(''); setMaakOpen(true); }}><Plus aria-hidden='true' />{tr(lang, 'Створити', 'Aanmaken')}</button>
        </h3>
        {!ov ? <p className='cvn-melding is-info' role='status' data-cvn-bouw=''>{tr(lang, 'Серверна частина огляду ще збирається — список просторів з’явиться, щойно сервер буде готовий. Створення вже працює (стара перевірена дорога).', 'De serverkant van het overzicht is nog in aanbouw — de lijst volgt zodra de server klaar is. Aanmaken werkt al (de bestaande, beproefde route).')}</p> : null}
        {ov && !ov.workspaces.length ? (
          <div className='cvn-leeg' data-cvn-leeg='werkruimtes'><p>{tr(lang, 'Просторів ще немає. Простір — це тематична полиця (проєкт, дім, навчання), куди «Швидко зберегти» розкладає знахідки.', 'Nog geen werkruimtes. Een werkruimte is een themaplank (project, huis, studie) waar «Snel opslaan» vondsten op legt.')}</p></div>
        ) : null}
        {ov?.workspaces.length ? (
          <div className='cvn-ws-kaarten' role='list'>
            {ov.workspaces.map((w) => (
              <article key={w.id} className='cvn-ws-kaart' role='listitem' data-cvn-ws={w.id}>
                <strong>{w.titel}</strong>
                <span className='cvn-hint'>{tr(lang, `${w.aantal} файл(ів)`, `${w.aantal} bestand(en)`)}</span>
                <button type='button' className='cvn-knop is-klein' data-cvn-ws-filter={w.id} onClick={() => open(w.id)}><FolderOpen aria-hidden='true' />{tr(lang, 'Відкрити у «Мої файли»', 'Openen in «Mijn bestanden»')}</button>
              </article>
            ))}
          </div>
        ) : null}
      </section>

      {maakZaakOpen ? (
        <Laag lang={lang} soort='venster' titel={tr(lang, 'Нова життєва Справа', 'Nieuwe Levenszaak')} onSluit={() => setMaakZaakOpen(false)} data={{ 'cvn-zaak-nieuw': 'laag' }}>
          <form className='cvn-laag-vorm' onSubmit={(e) => { e.preventDefault(); void maakNieuweZaak(); }}>
            {mis ? <p className='cvn-melding is-fout' role='alert'>{mis}</p> : null}
            <label>{tr(lang, 'Назва Справи', 'Titel van de Zaak')}
              <input value={zaakTitel} maxLength={140} data-cvn-eerste='' onChange={(e) => { setZaakTitel(e.target.value); setMis(''); }} placeholder={tr(lang, 'Напр., Страхування CM та здоров’я', 'Bv. Ziekenfonds CM en gezondheid')} />
            </label>
            <label>{tr(lang, 'Життєва категорія', 'Levenscategorie')}
              <select value={zaakCategorie} onChange={(e) => setZaakCategorie(e.target.value)}>
                {STANDAARD_CLOUD_CATEGORIEEN.map((c) => (
                  <option key={c.id} value={c.id}>{tr(lang, c.naam.uk, c.naam.nl)}</option>
                ))}
              </select>
            </label>
            <label>{tr(lang, 'Опис (не обов’язково)', 'Omschrijving (optioneel)')}
              <input value={zaakOmschrijving} maxLength={500} onChange={(e) => setZaakOmschrijving(e.target.value)} />
            </label>
            <div className='cvn-laag-knoppen'>
              <button type='submit' className='cvn-knop is-hoofd' disabled={besig}>{besig ? tr(lang, 'Створення…', 'Aanmaken…') : tr(lang, 'Створити Справу', 'Zaak aanmaken')}</button>
              <button type='button' className='cvn-knop' onClick={() => setMaakZaakOpen(false)}>{tr(lang, 'Скасувати', 'Annuleren')}</button>
            </div>
          </form>
        </Laag>
      ) : null}

      {maakOpen ? (
        <Laag lang={lang} soort='venster' titel={tr(lang, 'Новий простір', 'Nieuwe werkruimte')} onSluit={() => setMaakOpen(false)} data={{ 'cvn-ws-nieuw': 'laag' }}>
          <form className='cvn-laag-vorm' onSubmit={(e) => { e.preventDefault(); void maak(); }}>
            {mis ? <p className='cvn-melding is-fout' role='alert'>{mis}</p> : null}
            <label>{tr(lang, 'Назва', 'Titel')}
              <input value={titel} maxLength={100} data-cvn-eerste='' onChange={(e) => { setTitel(e.target.value); setMis(''); }} placeholder={tr(lang, 'Напр., Ремонт кухні', 'Bv. Keukenrenovatie')} />
            </label>
            <label>{tr(lang, 'Опис (не обов’язково)', 'Omschrijving (niet verplicht)')}
              <input value={omschrijving} maxLength={500} onChange={(e) => setOmschrijving(e.target.value)} />
            </label>
            <label>{tr(lang, 'Шаблон', 'Sjabloon')}
              <select value={sjabloon} onChange={(e) => setSjabloon(e.target.value as (typeof SJABLONEN)[number])}>
                {SJABLONEN.map((s) => <option key={s} value={s}>{tr(lang, SJABLOON_LABEL[s][0], SJABLOON_LABEL[s][1])}</option>)}
              </select>
            </label>
            <div className='cvn-laag-knoppen'>
              <button type='submit' className='cvn-knop is-hoofd' disabled={besig}>{besig ? tr(lang, 'Створення…', 'Aanmaken…') : tr(lang, 'Створити', 'Aanmaken')}</button>
              <button type='button' className='cvn-knop' onClick={() => setMaakOpen(false)}>{tr(lang, 'Скасувати', 'Annuleren')}</button>
            </div>
          </form>
        </Laag>
      ) : null}
    </div>
  );
}
