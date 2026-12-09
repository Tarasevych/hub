// AFSPRAAK-001 — панель керування профілями запису на зустріч і бронюваннями в Календарі v3.
// Рендериться всередині компонента Laag (без фіксованого позиціювання) з переходами до CRM та публічної сторінки.
import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, CheckCircle2, Copy, ExternalLink, Plus, Trash2, UserRound, XCircle } from 'lucide-react';
import {
  AFSPRAAK_FOUT_TEKST,
  AFSPRAAK_STATUS_LABEL,
  standaardWerkdagen,
  type AfspraakBoeking,
} from '../../../../shared/afspraak-boeking-model';
import { canonicalNavigationUrl } from '../../../canoniek-navigatie';
import * as client from '../../agenda-client';
import { tr, type Lang } from '../tekst';
import Laag from './Laag';

type Props = {
  lang: Lang;
  smal: boolean;
  tijdzone: string;
  geselecteerdBoekingId?: string | null;
  onSluit: () => void;
  onVernieuwAgenda: () => void;
};

export default function BoekingPaneel({
  lang,
  smal,
  tijdzone,
  geselecteerdBoekingId,
  onSluit,
  onVernieuwAgenda,
}: Props) {
  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  const [profielen, setProfielen] = useState<client.AfspraakProfielMetKoppeling[]>([]);
  const [boekingen, setBoekingen] = useState<AfspraakBoeking[]>([]);

  const [titel, setTitel] = useState('');
  const [slug, setSlug] = useState('');
  const [omschrijving, setOmschrijving] = useState('');
  const [duurMinuten, setDuurMinuten] = useState(30);
  const [bufferMinuten, setBufferMinuten] = useState(10);
  const [kalenderDoel, setKalenderDoel] = useState<'auto' | 'google' | 'caldav' | 'spiegel'>('auto');

  const laadAlles = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const res = await client.afspraakOverzicht();
      if (res.ok) {
        setProfielen(res.profielen || []);
        setBoekingen(res.boekingen || []);
      }
    } catch {
      setFout(tr(lang, 'Не вдалося завантажити налаштування запису на зустріч.', 'Afsprakenboeking kon niet worden geladen.'));
    } finally {
      setLaden(false);
    }
  }, [lang]);

  useEffect(() => {
    void laadAlles();
  }, [laadAlles]);

  const foutNaarTekst = (code: string) => {
    const paar = AFSPRAAK_FOUT_TEKST[code];
    return paar ? (lang === 'nl' ? paar[1] : paar[0]) : code;
  };

  const maakProfiel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bezig) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      const res = await client.afspraakProfielOpslaan({
        titel,
        slug,
        omschrijving,
        duurMinuten,
        bufferMinuten,
        tijdzone,
        werkdagen: standaardWerkdagen(),
        kalenderDoel,
        actief: true,
      });
      if (!res.ok || !res.profiel) {
        setFout(foutNaarTekst(res.error || 'AFSPRAAK_TITEL_VEREIST'));
        return;
      }
      setTitel('');
      setSlug('');
      setOmschrijving('');
      setMelding(tr(lang, 'Сторінку запису збережено.', 'Boekingsprofiel opgeslagen.'));
      await laadAlles();
    } catch {
      setFout(tr(lang, 'Не вдалося зберегти профіль запису.', 'Het boekingsprofiel kon niet worden opgeslagen.'));
    } finally {
      setBezig(false);
    }
  };

  const verwijderProfiel = async (id: string) => {
    if (bezig) return;
    setBezig(true);
    setFout('');
    try {
      await client.afspraakProfielVerwijderen(id);
      await laadAlles();
    } catch {
      setFout(tr(lang, 'Не вдалося видалити профіль.', 'Het profiel kon niet worden verwijderd.'));
    } finally {
      setBezig(false);
    }
  };

  const bevestigBoeking = async (id: string) => {
    if (bezig) return;
    setBezig(true);
    setFout('');
    try {
      const res = await client.afspraakBoekingBevestigen(id);
      if (res.ok) {
        setMelding(tr(lang, 'Бронювання підтверджено.', 'Boeking bevestigd.'));
        await laadAlles();
      }
    } catch {
      setFout(tr(lang, 'Не вдалося підтвердити бронювання.', 'De boeking kon niet worden bevestigd.'));
    } finally {
      setBezig(false);
    }
  };

  const annuleerBoeking = async (id: string) => {
    if (bezig) return;
    setBezig(true);
    setFout('');
    try {
      const res = await client.afspraakBoekingAnnuleren(id);
      if (res.ok) {
        setMelding(tr(lang, 'Бронювання скасовано, подію прибрано з Календаря.', 'Boeking geannuleerd en uit Agenda verwijderd.'));
        await laadAlles();
        onVernieuwAgenda();
      }
    } catch {
      setFout(tr(lang, 'Не вдалося скасувати бронювання.', 'De boeking kon niet worden geannuleerd.'));
    } finally {
      setBezig(false);
    }
  };

  const kopieer = async (tekst: string) => {
    try {
      await navigator.clipboard.writeText(tekst);
      setMelding(tr(lang, 'Посилання скопійовано.', 'Link gekopieerd.'));
    } catch {
      setMelding(tekst);
    }
  };

  const crmBasisUrl = canonicalNavigationUrl('crm', '', lang);

  return (
    <Laag
      lang={lang}
      soort={smal ? 'blad' : 'paneel'}
      breed
      titel={tr(lang, 'Запис на зустріч', 'Afsprakenboeking')}
      onSluit={onSluit}
      data={{ 'agenda-v3-boeking-paneel': '1' }}
    >
      <div className='agv-boeking-paneel'>
        {fout ? <p className='agv-balk is-fout' role='alert'><span>{fout}</span></p> : null}
        {melding ? <p className='agv-balk is-info' role='status'><span>{melding}</span></p> : null}

        <section className='agv-boeking-sectie'>
          <h3>{tr(lang, 'Нова сторінка запису', 'Nieuwe boekingspagina')}</h3>
          <form className='agv-boeking-form' onSubmit={(e) => void maakProfiel(e)}>
            <label className='agv-veld'>
              <span>{tr(lang, 'Назва зустрічі', 'Titel van de afspraak')}</span>
              <input
                type='text'
                value={titel}
                onChange={(e) => setTitel(e.target.value)}
                placeholder={tr(lang, 'Наприклад: Консультація 30 хв', 'Bijvoorbeeld: Kennismaking 30 min')}
                required
                data-boeking-titel='1'
              />
            </label>
            <div className='agv-boeking-rij'>
              <label className='agv-veld'>
                <span>{tr(lang, 'Коротка адреса (slug)', 'Korte URL (slug)')}</span>
                <input
                  type='text'
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder='konsultaciya-30'
                  data-boeking-slug='1'
                />
              </label>
              <label className='agv-veld'>
                <span>{tr(lang, 'Тривалість (хв)', 'Duur (min)')}</span>
                <input
                  type='number'
                  min={10}
                  max={240}
                  value={duurMinuten}
                  onChange={(e) => setDuurMinuten(Number(e.target.value) || 30)}
                />
              </label>
              <label className='agv-veld'>
                <span>{tr(lang, 'Перерва (хв)', 'Buffertijd (min)')}</span>
                <input
                  type='number'
                  min={0}
                  max={120}
                  value={bufferMinuten}
                  onChange={(e) => setBufferMinuten(Number(e.target.value) || 0)}
                />
              </label>
            </div>
            <label className='agv-veld'>
              <span>{tr(lang, 'Календар запису', 'Doelagenda')}</span>
              <select value={kalenderDoel} onChange={(e) => setKalenderDoel(e.target.value as 'auto' | 'google' | 'caldav' | 'spiegel')}>
                <option value='auto'>{tr(lang, 'Автоматично (Google / CalDAV / дзеркало)', 'Automatisch (Google / CalDAV / spiegel)')}</option>
                <option value='google'>Google Calendar</option>
                <option value='caldav'>CalDAV</option>
                <option value='spiegel'>{tr(lang, 'Лише внутрішній календар', 'Alleen interne agenda')}</option>
              </select>
            </label>
            <label className='agv-veld'>
              <span>{tr(lang, 'Опис для гостя', 'Omschrijving voor de gast')}</span>
              <textarea
                rows={2}
                value={omschrijving}
                onChange={(e) => setOmschrijving(e.target.value)}
                placeholder={tr(lang, 'Коротко про формат або підготовку до зустрічі…', 'Kort over het gesprek of voorbereiding…')}
              />
            </label>
            <button type='submit' className='agv-knop is-hoofd' disabled={bezig} data-boeking-profiel-opslaan='1'>
              <Plus aria-hidden='true' />{tr(lang, 'Створити сторінку запису', 'Boekingspagina aanmaken')}
            </button>
          </form>
        </section>

        <section className='agv-boeking-sectie'>
          <h3>{tr(lang, 'Активні посилання для запису', 'Actieve boekingslinks')}</h3>
          {laden ? (
            <p className='agv-klein'>{tr(lang, 'Завантаження…', 'Laden…')}</p>
          ) : profielen.length === 0 ? (
            <p className='agv-klein'>{tr(lang, 'Ще немає створених сторінок запису.', 'Nog geen boekingsprofielen.')}</p>
          ) : (
            <ul className='agv-boeking-lijst'>
              {profielen.map((p) => {
                const pad = `/afspraak/${encodeURIComponent(p.slug)}`;
                return (
                  <li key={p.id} className='agv-boeking-kaart' data-boeking-profiel={p.slug}>
                    <div className='agv-boeking-kaart-kop'>
                      <strong>{p.titel}</strong>
                      <span className='agv-pil is-aan'>{p.duurMinuten} {tr(lang, 'хв', 'min')}</span>
                    </div>
                    <small className='agv-klein'>{pad} · {p.tijdzone}</small>
                    <div className='agv-sprongen'>
                      <a className='agv-knop is-kompakt' href={pad} target='_blank' rel='noreferrer'>
                        <ExternalLink aria-hidden='true' />{tr(lang, 'Відкрити сторінку', 'Pagina openen')}
                      </a>
                      <button type='button' className='agv-knop is-kompakt' onClick={() => void kopieer(p.koppeling?.url || pad)}>
                        <Copy aria-hidden='true' />{tr(lang, 'Копіювати адресу', 'Link kopiëren')}
                      </button>
                      <button type='button' className='agv-knop is-kompakt' onClick={() => void kopieer(p.koppeling?.embedHtml || pad)}>
                        <CalendarCheck aria-hidden='true' />{tr(lang, 'Код для SiteBouwer', 'Code voor SiteBouwer')}
                      </button>
                      <button type='button' className='agv-knop is-kompakt is-stil-gevaar' disabled={bezig} onClick={() => void verwijderProfiel(p.id)}>
                        <Trash2 aria-hidden='true' />{tr(lang, 'Видалити', 'Verwijderen')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className='agv-boeking-sectie'>
          <h3>{tr(lang, 'Заброньовані зустрічі', 'Geboekte afspraken')}</h3>
          {boekingen.length === 0 ? (
            <p className='agv-klein'>{tr(lang, 'Поки що немає бронювань.', 'Nog geen boekingen.')}</p>
          ) : (
            <ul className='agv-boeking-lijst'>
              {boekingen.map((b) => {
                const actiefGemarkeerd = geselecteerdBoekingId === b.id;
                const statusLabel = AFSPRAAK_STATUS_LABEL[b.status]?.[lang === 'nl' ? 1 : 0] || b.status;
                const klantUrl = b.klantId ? `${crmBasisUrl}?klant=${encodeURIComponent(b.klantId)}` : '';
                return (
                  <li
                    key={b.id}
                    className={`agv-boeking-kaart${actiefGemarkeerd ? ' is-gekozen' : ''}`}
                    data-boeking-item={b.id}
                  >
                    <div className='agv-boeking-kaart-kop'>
                      <strong>{b.gastNaam}</strong>
                      <span className={`agv-pil${b.status === 'geannuleerd' ? '' : ' is-aan'}`}>{statusLabel}</span>
                    </div>
                    <small className='agv-klein'>
                      {b.profielTitel ? `${b.profielTitel} · ` : ''}
                      {b.startTijd.slice(0, 16).replace('T', ' ')} · {b.gastEmail}
                    </small>
                    {b.notitie ? <p className='agv-boeking-notitie'>{b.notitie}</p> : null}
                    <div className='agv-sprongen'>
                      {klantUrl ? (
                        <a className='agv-knop is-kompakt' href={klantUrl} data-boeking-crm={b.klantId || ''}>
                          <UserRound aria-hidden='true' />{tr(lang, 'Картка клієнта в CRM', 'CRM-klantkaart')}
                        </a>
                      ) : null}
                      {b.status === 'gepland' ? (
                        <button type='button' className='agv-knop is-kompakt is-hoofd' disabled={bezig} onClick={() => void bevestigBoeking(b.id)}>
                          <CheckCircle2 aria-hidden='true' />{tr(lang, 'Підтвердити', 'Bevestigen')}
                        </button>
                      ) : null}
                      {b.status !== 'geannuleerd' ? (
                        <button type='button' className='agv-knop is-kompakt is-stil-gevaar' disabled={bezig} onClick={() => void annuleerBoeking(b.id)}>
                          <XCircle aria-hidden='true' />{tr(lang, 'Скасувати зустріч', 'Afspraak annuleren')}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Laag>
  );
}
