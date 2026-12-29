// Згорнута підсумкова картка групового відправлення (1 рядок замість 10 000 листів) + модальний інспектор отримувачів (MAILGROEP-001).
// Samengevouwen kaart voor groepsverzending (1 kaart voor 10.000 berichten) + gepagineerde ontvangers-inspectie.
import { useEffect, useState } from 'react';
import { Ban, CheckCircle2, ChevronsDownUp, Clock, Copy, LoaderCircle, Search, Users, XCircle } from 'lucide-react';
import { api } from '../platform/client';
import { Venster, vensterBeheer } from '../platform/vensters';
import type { MailGroepsverzendingKaart } from '../../shared/mail-groepering';
import { MailGroepContextMenu, type ContextMenuStaat } from './mail-groep-contextmenu';
import MailKanaalKenteken from './MailKanaalKenteken';
import KeuzeMenu from '../ontwerp/KeuzeMenu';
import {
  leesMailGroepApiFout,
  mailGroepenWerkruimteBeheer,
  mailGroepVerzoekContext,
  schrijfSysteemKlembord,
  useMailGroepenWerkruimte,
} from './mail-groepen-werkruimte-staat';

type Taal = 'uk' | 'nl';

type OntvangerRij = {
  id: string;
  email: string;
  naam: string;
  bedrijf: string;
  afzenderKanaalSleutel: string;
  afzenderEmail: string;
  onderwerp: string;
  status: string;
  geplandOp: number | null;
  verzondenOp: number | null;
  beantwoordOp: number | null;
  foutCode: string;
};

type Props = {
  taal: Taal;
  verzending: MailGroepsverzendingKaart;
  groepNaam?: string;
  opBijgewerkt?: (kaart: MailGroepsverzendingKaart) => void;
};

function modusTekst(modus: MailGroepsverzendingKaart['modus'], nl: boolean): string {
  if (modus === 'persoonlijk_1op1') return nl ? 'Persoonlijk 1-op-1' : 'Персонально 1-на-1';
  if (modus === 'open_cc') return nl ? 'Open Cc' : 'Відкрито (Cc)';
  return nl ? 'Verborgen Bcc' : 'Прихована копія (Bcc)';
}

function statusTekst(status: string, nl: boolean): string {
  if (status === 'verzonden') return nl ? 'Verzonden' : 'Надіслано';
  if (status === 'mislukt') return nl ? 'Mislukt' : 'Помилка';
  if (status === 'geannuleerd') return nl ? 'Geannuleerd' : 'Скасовано';
  return nl ? 'In wachtrij' : 'У черзі';
}

export default function MailGroepsverzendingOverzicht({ taal, verzending, groepNaam, opBijgewerkt }: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [zoek, setZoek] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pagina, setPagina] = useState(0);
  const [totaal, setTotaal] = useState(verzending.totaalOntvangers);
  const [rijen, setRijen] = useState<OntvangerRij[]>([]);
  const [laden, setLaden] = useState(false);
  const [annulerenBezig, setAnnulerenBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [ctxMenu, setCtxMenu] = useState<ContextMenuStaat | null>(null);
  const werkruimteStaat = useMailGroepenWerkruimte();
  const inspectSleutel = `gv-inspect:${verzending.id}`;
  const inspectIngeklapt = werkruimteStaat.ingeklapteVensterIds.includes(inspectSleutel);

  const percentage = verzending.totaalOntvangers > 0
    ? Math.min(100, Math.round((verzending.verzondenAantal / verzending.totaalOntvangers) * 100))
    : 0;

  const laadOntvangers = async (p = pagina, q = zoek, st = statusFilter) => {
    setLaden(true);
    setFout('');
    try {
      const resp = await api.post('/api/owner/mail/groepen/verzending/ontvangers', {
        ...mailGroepVerzoekContext(),
        verzendingId: verzending.id,
        zoek: q,
        status: st,
        pagina: p,
        limiet: 50,
      });
      const d = (resp.data || {}) as { totaal?: number; ontvangers?: OntvangerRij[] };
      setTotaal(Number(d.totaal || 0));
      setRijen(Array.isArray(d.ontvangers) ? d.ontvangers : []);
    } catch (err) {
      setFout(leesMailGroepApiFout(err, nl, ['Не вдалося завантажити список отримувачів.', 'Kon ontvangerslijst niet laden.']));
    } finally {
      setLaden(false);
    }
  };

  useEffect(() => {
    if (!inspectOpen) return;
    void laadOntvangers(0, zoek, statusFilter);
  }, [inspectOpen]);

  const annuleerRest = async () => {
    if (annulerenBezig) return;
    setAnnulerenBezig(true);
    setFout('');
    try {
      const resp = await api.post('/api/owner/mail/groepen/verzending/annuleren', {
        ...mailGroepVerzoekContext(),
        verzendingId: verzending.id,
      });
      const d = (resp.data || {}) as { verzending?: MailGroepsverzendingKaart };
      if (d.verzending && opBijgewerkt) opBijgewerkt(d.verzending);
      if (inspectOpen) void laadOntvangers(pagina, zoek, statusFilter);
    } catch (err) {
      setFout(leesMailGroepApiFout(err, nl, ['Не вдалося скасувати залишок черги.', 'Kon restwachtrij niet annuleren.']));
    } finally {
      setAnnulerenBezig(false);
    }
  };

  const volgendeDatum = verzending.volgendeGeplandOp
    ? new Date(verzending.volgendeGeplandOp).toLocaleString(nl ? 'nl-NL' : 'uk-UA', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <>
      <article className="mail-groepsverzending-kaart" aria-label={verzending.onderwerp}>
        <header className="mail-gv-kop">
          <div className="mail-gv-titel-blok">
            <span className="mail-gv-kenteken">
              <Users size={14} aria-hidden="true" />
              <span>{t('Групове відправлення', 'Groepsverzending')}</span>
            </span>
            {groepNaam && <span className="mail-gv-groep-naam">{groepNaam}</span>}
            <span className="mail-gv-modus">{modusTekst(verzending.modus, nl)}</span>
          </div>
          <MailKanaalKenteken taal={taal} kanalen={verzending.kanalen || []} compact />
        </header>

        <div className="mail-gv-onderwerp-rij">
          <strong>{verzending.onderwerp}</strong>
          <span>{new Date(verzending.aangemaaktOp).toLocaleString(nl ? 'nl-NL' : 'uk-UA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
        </div>

        <div className="mail-gv-voortgang-baan" role="progressbar" aria-valuenow={percentage} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${percentage}%` }} />
        </div>

        <div className="mail-gv-statistieken">
          <span>
            <CheckCircle2 size={14} aria-hidden="true" />
            <strong>{verzending.verzondenAantal}</strong> / {verzending.totaalOntvangers} {t('надіслано', 'verzonden')}
          </span>
          {verzending.wachtrijAantal > 0 && (
            <span>
              <Clock size={14} aria-hidden="true" />
              {verzending.wachtrijAantal} {t('у черзі', 'in wachtrij')}{volgendeDatum ? ` (${volgendeDatum})` : ''}
            </span>
          )}
          {verzending.antwoordAantal > 0 && (
            <span>{verzending.antwoordAantal} {t('відповіли', 'geantwoord')}</span>
          )}
          {verzending.misluktAantal > 0 && (
            <span className="is-fout">
              <XCircle size={14} aria-hidden="true" />
              {verzending.misluktAantal} {t('помилок', 'mislukt')}
            </span>
          )}
          {verzending.geannuleerdAantal > 0 && (
            <span>{verzending.geannuleerdAantal} {t('скасовано', 'geannuleerd')}</span>
          )}
        </div>

        {fout && <p className="mail-gv-fout" role="alert">{fout}</p>}

        <div className="mail-gv-acties">
          <button
            type="button"
            className="mail-groep-actie"
            onClick={() => setInspectOpen(true)}
          >
            <Users size={14} aria-hidden="true" />
            <span>{t('Переглянути отримувачів', 'Ontvangers bekijken')} ({verzending.totaalOntvangers})</span>
          </button>
          {verzending.wachtrijAantal > 0 && (
            <button
              type="button"
              className="mail-groep-actie is-waarschuwing"
              disabled={annulerenBezig}
              onClick={() => void annuleerRest()}
            >
              <Ban size={14} aria-hidden="true" />
              <span>{annulerenBezig ? t('Скасування…', 'Annuleren…') : t('Скасувати залишок черги', 'Restwachtrij annuleren')}</span>
            </button>
          )}
        </div>
      </article>

      {inspectOpen && typeof document !== 'undefined' && (
        <Venster
          id={`mail-gv-inspect-${verzending.id}`}
          titel={`${verzending.onderwerp} · ${t(`Усього: ${totaal}`, `Totaal: ${totaal}`)}`}
          ingeklapt={inspectIngeklapt}
          onOntklap={() => mailGroepenWerkruimteBeheer.zetVensterIngeklapt(inspectSleutel, false)}
          onMinimaliseer={() => mailGroepenWerkruimteBeheer.minimaliseerOfVouwVenster(inspectSleutel, () => vensterBeheer.minimaliseer(`mail-gv-inspect-${verzending.id}`))}
          onKopKlik={() => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt(inspectSleutel)}
          onKopContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const vTitel = `${verzending.onderwerp} · ${t(`Усього: ${totaal}`, `Totaal: ${totaal}`)}`;
            setCtxMenu({
              x: e.clientX,
              y: e.clientY,
              titel: verzending.onderwerp,
              acties: [
                { id: 'copy', label: t('Копіювати заголовок', 'Titel kopiëren'), icoon: <Copy size={14} />, opKlik: () => void schrijfSysteemKlembord(vTitel) },
                { id: 'fold', label: inspectIngeklapt ? t('Розгорнути вікно', 'Venster uitklappen') : t('Згорнути в смужку', 'Venster inklappen'), icoon: <ChevronsDownUp size={14} />, opKlik: () => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt(inspectSleutel) },
              ],
            });
          }}
          modaal={false}
          breedte={620}
          hoogte={560}
          onSluit={() => setInspectOpen(false)}
          lang={taal}
          className="mail-groep-venster-kader"
        >
            <div className="mail-groep-venster-boven">
              <div className="mail-gv-filter-balk">
                <label className="mail-gv-zoekveld">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    value={zoek}
                    placeholder={t('Пошук за поштою чи ім’ям…', 'Zoek op e-mail of naam…')}
                    onChange={(e) => {
                      const v = e.target.value;
                      setZoek(v);
                      setPagina(0);
                      void laadOntvangers(0, v, statusFilter);
                    }}
                  />
                </label>
                <KeuzeMenu
                  value={statusFilter}
                  ariaLabel={t('Фільтр статусу', 'Statusfilter')}
                  options={[
                    { value: '', label: t('Усі статуси', 'Alle statussen') },
                    { value: 'verzonden', label: t('Надіслано', 'Verzonden') },
                    { value: 'in_wachtrij', label: t('У черзі', 'In wachtrij') },
                    { value: 'mislukt', label: t('Помилка', 'Mislukt') },
                    { value: 'geannuleerd', label: t('Скасовано', 'Geannuleerd') },
                  ]}
                  onChange={(st) => {
                    setStatusFilter(st);
                    setPagina(0);
                    void laadOntvangers(0, zoek, st);
                  }}
                />
              </div>
            </div>

            <div className="mail-groep-venster-scroll">
              <div className="mail-groep-venster-inhoud">
                {laden ? (
                  <div className="mail-gv-laden"><LoaderCircle className="spin" size={18} /> <span>{t('Завантаження…', 'Laden…')}</span></div>
                ) : (
                  <ul className="mail-gv-ontvangers-lijst">
                    {rijen.map((r) => (
                      <li key={r.id} className="mail-gv-ontvanger-rij">
                        <div>
                          <strong>{r.naam || r.email}</strong>
                          <small>{r.email}{r.bedrijf ? ` · ${r.bedrijf}` : ''}</small>
                          <small>{t('Відправник', 'Afzender')}: {r.afzenderEmail}</small>
                        </div>
                        <div className="mail-gv-ontvanger-status">
                          <span className={`mail-gv-badge is-${r.status}`}>{statusTekst(r.status, nl)}</span>
                          {r.foutCode && <small>{r.foutCode}</small>}
                        </div>
                      </li>
                    ))}
                    {!rijen.length && <li className="mail-gv-leeg">{t('За цим фільтром отримувачів не знайдено.', 'Geen ontvangers gevonden.')}</li>}
                  </ul>
                )}
              </div>
            </div>

            <div className="mail-groep-venster-voet">
              <div className="mail-gv-paginatie">
                <button
                  type="button"
                  className="mail-groep-actie"
                  disabled={pagina <= 0 || laden}
                  onClick={() => {
                    const n = Math.max(0, pagina - 1);
                    setPagina(n);
                    void laadOntvangers(n, zoek, statusFilter);
                  }}
                >
                  {t('Попередня', 'Vorige')}
                </button>
                <span>{t(`Стор. ${pagina + 1}`, `Pagina ${pagina + 1}`)} · {totaal}</span>
                <button
                  type="button"
                  className="mail-groep-actie"
                  disabled={(pagina + 1) * 50 >= totaal || laden}
                  onClick={() => {
                    const n = pagina + 1;
                    setPagina(n);
                    void laadOntvangers(n, zoek, statusFilter);
                  }}
                >
                  {t('Наступна', 'Volgende')}
                </button>
              </div>
              <button type="button" className="mail-groep-actie" onClick={() => setInspectOpen(false)}>
                {t('Закрити', 'Sluiten')}
              </button>
            </div>
            <MailGroepContextMenu menu={ctxMenu} opSluit={() => setCtxMenu(null)} />
        </Venster>
      )}
    </>
  );
}
