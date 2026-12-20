// HULPFORM-001 — панель міні-довідки та зворотного зв’язку SiteBouwer із 1-клік переходами в CRM і Центр сповіщень.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ExternalLink,
  HelpCircle,
  Lock,
  RefreshCw,
  Search,
  Send,
  Users,
} from 'lucide-react';
import { api } from '../platform/client';
import {
  SITEBOUWER_HULP_CATEGORIEEN,
  klantHrefVoor,
  meldingHrefVoor,
  zoekHulpKaarten,
  type HulpOnderwerpCategorie,
  type HulpVraagStatus,
  type SiteBouwerHulpVraag,
} from '../../shared/sitebouwer-hulp-model';
import type { BouwerTaal } from '../../shared/sitebouwer-model';

export interface BouwerHulpPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  siteId: string;
  compact?: boolean;
  onSluiten?: () => void;
}

export default function BouwerHulpPaneel(p: BouwerHulpPaneelProps) {
  const { taal } = p;
  const uk = taal === 'uk';
  const [zoek, setZoek] = useState('');
  const [categorie, setCategorie] = useState<HulpOnderwerpCategorie | 'alle'>('alle');
  const [vragen, setVragen] = useState<SiteBouwerHulpVraag[]>([]);
  const [vlagUit, setVlagUit] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [statusMelding, setStatusMelding] = useState<string | null>(null);

  const [afzenderNaam, setAfzenderNaam] = useState('');
  const [afzenderEmail, setAfzenderEmail] = useState('');
  const [onderwerp, setOnderwerp] = useState('');
  const [vraagTekst, setVraagTekst] = useState('');
  const [laatsteAntwoord, setLaatsteAntwoord] = useState<SiteBouwerHulpVraag | null>(null);

  const post = useCallback(
    async <T,>(pad: string, extra: Record<string, unknown> = {}): Promise<T> => {
      const res = await api.post(pad, { tabContext: p.tabContext, siteId: p.siteId, ...extra });
      return res.data as T;
    },
    [p.tabContext, p.siteId],
  );

  const laadOverzicht = useCallback(async () => {
    setBezig(true);
    setFout(null);
    try {
      const uit = await post<{ ok: boolean; vragen?: SiteBouwerHulpVraag[] }>(
        '/api/owner/sitebouwer/hulp/overzicht',
        { categorie, zoek },
      );
      setVlagUit(false);
      setVragen(Array.isArray(uit.vragen) ? uit.vragen : []);
    } catch (err) {
      const resp = (err as { response?: { data?: { error?: string; messageUk?: string; messageNl?: string } } })?.response?.data;
      if (resp?.error === 'VLAG_UIT') {
        setVlagUit(true);
        setVragen([]);
      } else {
        setFout(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBezig(false);
    }
  }, [post, categorie, zoek]);

  useEffect(() => {
    void laadOverzicht();
  }, [laadOverzicht]);

  const zichtbareKaarten = useMemo(() => zoekHulpKaarten(zoek, categorie), [zoek, categorie]);

  const verstuurVraag = async () => {
    setFout(null);
    setStatusMelding(null);
    try {
      const uit = await post<{ ok: boolean; vraag?: SiteBouwerHulpVraag }>(
        '/api/owner/sitebouwer/hulp/inzending',
        {
          afzenderNaam,
          afzenderEmail,
          onderwerp,
          vraagTekst,
          taal,
          bronPad: '/sites',
        },
      );
      if (uit.vraag) {
        setLaatsteAntwoord(uit.vraag);
        setVragen((oud) => [uit.vraag!, ...oud]);
      }
      setOnderwerp('');
      setVraagTekst('');
      setStatusMelding(
        taal === 'uk'
          ? 'Звернення збережено, передано до CRM і Центру сповіщень.'
          : 'Vraag opgeslagen en verbonden met CRM en het Meldingencentrum.',
      );
    } catch (err) {
      const resp = (err as { response?: { data?: { error?: string; details?: string[] } } })?.response?.data;
      const details = Array.isArray(resp?.details) ? ` (${resp.details.join(', ')})` : '';
      setFout((resp?.error || (err instanceof Error ? err.message : String(err))) + details);
    }
  };

  const syncNaarCrm = async (vraagId: string) => {
    setFout(null);
    try {
      const uit = await post<{ ok: boolean; vraag?: SiteBouwerHulpVraag }>(
        '/api/owner/sitebouwer/hulp/crm-sync',
        { vraagId },
      );
      if (uit.vraag) {
        setVragen((oud) => oud.map((item) => (item.id === vraagId ? uit.vraag! : item)));
        setStatusMelding(
          uit.vraag.klantId
            ? taal === 'uk'
              ? 'Картку клієнта в CRM пов’язано.'
              : 'CRM-klantkaart gekoppeld.'
            : taal === 'uk'
              ? 'Розблокуйте «Сховище ключів» у «Способах входу», щоб завершити запис у CRM.'
              : 'Ontgrendel eerst de Sleutelkluis bij «Aanmeldmethoden» om in CRM op te slaan.',
        );
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const wijzigStatus = async (vraagId: string, status: HulpVraagStatus) => {
    setFout(null);
    try {
      const uit = await post<{ ok: boolean; vraag?: SiteBouwerHulpVraag }>(
        '/api/owner/sitebouwer/hulp/status',
        { vraagId, status },
      );
      if (uit.vraag) {
        setVragen((oud) => oud.map((item) => (item.id === vraagId ? uit.vraag! : item)));
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className={`sb-hulp-paneel ${p.compact ? 'is-compact' : ''}`} data-sitebouwer-hulp='1'>
      <div className='sb-hulp-kop'>
        <div className='sb-hulp-titel'>
          <HelpCircle size={16} aria-hidden='true' />
          <strong>{taal === 'uk' ? 'Міні-довідка та звернення' : 'Minihulp & aanvragen'}</strong>
        </div>
        <button type='button' className='secondary' onClick={() => void laadOverzicht()} disabled={bezig}>
          <RefreshCw size={13} aria-hidden='true' /> {taal === 'uk' ? 'Оновити звернення' : 'Aanvragen vernieuwen'}
        </button>
      </div>

      {fout && <div className='sb-fout-balk' role='alert'>{fout}</div>}
      {statusMelding && <div className='sb-status-balk' role='status'>{statusMelding}</div>}

      <div className='sb-hulp-zoek'>
        <label className='sb-veld-label'>
          <span><Search size={13} aria-hidden='true' /> {taal === 'uk' ? 'Пошук підказок' : 'Zoek in tips'}</span>
          <input
            type='search'
            value={zoek}
            onChange={(e) => setZoek(e.target.value)}
            placeholder={taal === 'uk' ? 'Публікація, форма v4, CRM, домен…' : 'Publicatie, formulier v4, CRM, domein…'}
          />
        </label>
        <div className='sb-hulp-cats' role='tablist' aria-label={taal === 'uk' ? 'Теми довідки' : 'Onderwerpen'}>
          {SITEBOUWER_HULP_CATEGORIEEN.map((cat) => (
            <button
              key={cat.id}
              type='button'
              className={categorie === cat.id ? 'is-actief' : ''}
              onClick={() => setCategorie(cat.id)}
            >
              {uk ? cat.uk : cat.nl}
            </button>
          ))}
        </div>
      </div>

      <div className='sb-hulp-kaarten'>
        {zichtbareKaarten.map((kaart) => (
          <article key={kaart.id} className='sb-site-kaart sb-hulp-kaart'>
            <strong>{uk ? kaart.titel.uk : kaart.titel.nl}</strong>
            <p>{uk ? kaart.samenvatting.uk : kaart.samenvatting.nl}</p>
            <ol className='sb-hulp-stappen'>
              {(uk ? kaart.stappen.uk : kaart.stappen.nl).map((stap, idx) => (
                <li key={idx}>{stap}</li>
              ))}
            </ol>
            {kaart.actieRoute && kaart.actieLabel && (
              <div className='sb-site-kaart-acties'>
                <a className='sb-brug-link' href={kaart.actieRoute}>
                  <ExternalLink size={13} aria-hidden='true' /> {uk ? kaart.actieLabel.uk : kaart.actieLabel.nl}
                </a>
              </div>
            )}
          </article>
        ))}
      </div>

      {vlagUit ? (
        <div className='sb-fout-balk'>
          <Lock size={14} aria-hidden='true' />{' '}
          {taal === 'uk'
            ? 'Живий прийом звернень міні-довідки (прапорець sitebouwer-hulp-v1) зараз вимкнений.'
            : 'Live afhandeling van minihulp-vragen (vlag sitebouwer-hulp-v1) staat momenteel uit.'}
        </div>
      ) : (
        <>
          <div className='sb-hulp-formulier'>
            <h4>{taal === 'uk' ? 'Форма зворотного зв’язку' : 'Feedback- en vraagformulier'}</h4>
            <div className='sb-cms-velden-grid'>
              <label className='sb-veld-label'>
                <span>{taal === 'uk' ? 'Ім’я відправника' : 'Naam afzender'}</span>
                <input
                  value={afzenderNaam}
                  onChange={(e) => setAfzenderNaam(e.target.value)}
                  placeholder={taal === 'uk' ? 'Наприклад: Олена Коваль' : 'Bijv. Olena Koval'}
                />
              </label>
              <label className='sb-veld-label'>
                <span>{taal === 'uk' ? 'Ел. пошта' : 'E-mailadres'}</span>
                <input
                  type='email'
                  value={afzenderEmail}
                  onChange={(e) => setAfzenderEmail(e.target.value)}
                  placeholder='klant@example.com'
                />
              </label>
            </div>
            <label className='sb-veld-label'>
              <span>{taal === 'uk' ? 'Тема звернення' : 'Onderwerp'}</span>
              <input
                value={onderwerp}
                onChange={(e) => setOnderwerp(e.target.value)}
                placeholder={taal === 'uk' ? 'Наприклад: Налаштування форми чи домену' : 'Bijv. Formulier- of domeinvraag'}
              />
            </label>
            <label className='sb-veld-label'>
              <span>{taal === 'uk' ? 'Опис питання або відгуку' : 'Uw vraag of terugkoppeling'}</span>
              <textarea
                rows={3}
                value={vraagTekst}
                onChange={(e) => setVraagTekst(e.target.value)}
                placeholder={taal === 'uk' ? 'Коротко опишіть ситуацію…' : 'Beschrijf uw vraag in het kort…'}
              />
            </label>
            <button type='button' className='sb-primair-knop' onClick={() => void verstuurVraag()}>
              <Send size={14} aria-hidden='true' /> {taal === 'uk' ? 'Надіслати і зв’язати з CRM' : 'Verzenden en koppelen aan CRM'}
            </button>

            {laatsteAntwoord && (
              <div className='sb-hulp-antwoord' role='status'>
                <strong>{taal === 'uk' ? 'Швидка підказка довідки:' : 'Directe tip uit minihulp:'}</strong>
                <p>{laatsteAntwoord.aiAntwoord}</p>
                <div className='sb-hulp-bruggen-rij'>
                  {laatsteAntwoord.klantId ? (
                    <a className='sb-brug-link' href={laatsteAntwoord.klantHref || klantHrefVoor(laatsteAntwoord.klantId)}>
                      <Users size={13} aria-hidden='true' /> {taal === 'uk' ? 'Картка клієнта в CRM' : 'CRM-klantkaart'}
                    </a>
                  ) : null}
                  <a className='sb-brug-link' href={laatsteAntwoord.meldingHref || meldingHrefVoor(laatsteAntwoord.meldingEventId)}>
                    <Bell size={13} aria-hidden='true' /> {taal === 'uk' ? 'Центр сповіщень' : 'Meldingencentrum'}
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className='sb-hulp-vragen'>
            <h4>
              {taal === 'uk' ? `Отримані звернення (${vragen.length})` : `Ingekomen hulpvragen (${vragen.length})`}
            </h4>
            {vragen.length === 0 ? (
              <p className='sb-leeg-tekst'>
                {taal === 'uk' ? 'Поки немає звернень через міні-довідку.' : 'Nog geen vragen via de minihulp.'}
              </p>
            ) : (
              <div className='sb-sites-rooster'>
                {vragen.map((v) => (
                  <article key={v.id} className='sb-site-kaart' data-hulp-vraag-id={v.id}>
                    <div className='sb-site-kaart-kop'>
                      <div>
                        <strong>{v.onderwerp}</strong>
                        <div>
                          <span>{v.afzenderNaam}</span> · <code>{v.afzenderEmail}</code>
                        </div>
                      </div>
                      <span className='sb-status-pil'>{v.status}</span>
                    </div>
                    <p>{v.vraagTekst}</p>
                    <div className='sb-hulp-bruggen-rij'>
                      {v.klantId ? (
                        <a
                          className='sb-brug-link'
                          data-brug-doel='crm-klant'
                          href={v.klantHref || klantHrefVoor(v.klantId)}
                        >
                          <Users size={13} aria-hidden='true' /> {taal === 'uk' ? 'Картка в CRM' : 'CRM-klantkaart'}
                        </a>
                      ) : (
                        <button type='button' className='secondary' onClick={() => void syncNaarCrm(v.id)}>
                          <Users size={13} aria-hidden='true' /> {taal === 'uk' ? 'Синхронізувати з CRM' : 'Koppelen aan CRM'}
                        </button>
                      )}
                      <a
                        className='sb-brug-link'
                        data-brug-doel='meldingencentrum'
                        href={v.meldingHref || meldingHrefVoor(v.meldingEventId)}
                      >
                        <Bell size={13} aria-hidden='true' /> {taal === 'uk' ? 'Центр сповіщень' : 'Meldingencentrum'}
                      </a>
                    </div>
                    <div className='sb-site-kaart-acties'>
                      <select
                        className='sb-actie-select'
                        value={v.status}
                        onChange={(e) => void wijzigStatus(v.id, e.target.value as HulpVraagStatus)}
                      >
                        <option value='nieuw'>{taal === 'uk' ? 'нове' : 'nieuw'}</option>
                        <option value='gelezen'>{taal === 'uk' ? 'прочитано' : 'gelezen'}</option>
                        <option value='beantwoord'>{taal === 'uk' ? 'надано відповідь' : 'beantwoord'}</option>
                        <option value='afgehandeld'>{taal === 'uk' ? 'опрацьовано' : 'afgehandeld'}</option>
                        <option value='spam'>{taal === 'uk' ? 'спам' : 'spam'}</option>
                      </select>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
