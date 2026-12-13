/**
 * FACTUUR-001: Панель простих рахунків у картці клієнта CRM.
 * Працює за прапорцем `eenvoudige-facturen-v1`, повторно використовує `berekenFactuurTotalen`
 * та `leesHonderdsten`, і забезпечує переходи в 1 клік «CRM ↔ Пошта ↔ Сповіщення».
 *
 * Paneel voor eenvoudige facturen op de CRM-klantenkaart achter vlag `eenvoudige-facturen-v1`.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, FileText, Mail, Plus, Send } from 'lucide-react';
import {
  EENVOUDIGE_FACTUREN_VLAG,
  FACTUUR_STATUS_LABEL,
  berekenFactuurTotalen,
  formaatBedragCent,
  leesHonderdsten,
  type EenvoudigeFactuur,
} from '../../shared/eenvoudige-factuur-model';
import { useVlag } from '../functievlag-lezen';
import { api, ApiError } from '../platform/client';
import { tekst, type Taal } from './relatietaal';

export type FactuurPaneelProps = {
  lang: Taal;
  tabContext: string;
  sourceOrigin: string;
  magSchrijven: boolean;
  klantId: string;
  klantNaam: string;
  klantMail: string;
  naWijziging?: () => Promise<void> | void;
};

export function dienstKetenHref(dienst: 'crm' | 'mail' | 'identity', padMetQuery: string): string {
  if (!padMetQuery) return '/';
  try {
    const canon = (window as unknown as { __TSV_CANONICAL_SERVICE__?: { domains?: Record<string, string> } }).__TSV_CANONICAL_SERVICE__;
    const host = canon?.domains?.[dienst];
    if (host && host !== location.host) {
      return `https://${host}${padMetQuery}`;
    }
  } catch {
    // Безпечне відносне посилання без глобального вікна.
  }
  return padMetQuery;
}

export default function FactuurPaneel({
  lang,
  tabContext,
  sourceOrigin,
  magSchrijven,
  klantId,
  klantNaam,
  klantMail,
  naWijziging,
}: FactuurPaneelProps) {
  const vlagAan = useVlag(EENVOUDIGE_FACTUREN_VLAG, false);
  const t = (uk: string, nl: string) => tekst(lang, uk, nl);

  const [facturen, setFacturen] = useState<EenvoudigeFactuur[]>([]);
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [bezigId, setBezigId] = useState('');

  const [titel, setTitel] = useState('');
  const [omschrijving, setOmschrijving] = useState('');
  const [aantal, setAantal] = useState('1');
  const [prijs, setPrijs] = useState('100,00');
  const [btw, setBtw] = useState('21');
  const [notitie, setNotitie] = useState('');

  const geselecteerdeFactuurId = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('factuur') || '';
    } catch {
      return '';
    }
  }, [klantId]);

  const voorbeeldTotalen = useMemo(() => {
    const a = Number(String(aantal).replace(',', '.'));
    const p = leesHonderdsten(prijs);
    const btwH = leesHonderdsten(btw);
    if (!Number.isFinite(a) || a <= 0 || p === null || btwH === null) return null;
    return berekenFactuurTotalen([
      {
        omschrijving: omschrijving.trim() || titel.trim() || t('Послуга', 'Dienst'),
        aantal: a,
        stukprijsCent: p,
        btwHonderdsten: btwH,
      },
    ]);
  }, [aantal, btw, omschrijving, prijs, titel, lang]);

  const laadFacturen = useCallback(async () => {
    if (!vlagAan || !klantId) return;
    setLaden(true);
    setFout('');
    try {
      const r = await api.post('/api/owner/facturen/lijst', {
        service: 'crm',
        sourceOrigin,
        tabContext,
        klantId,
      });
      setFacturen(Array.isArray(r.data?.facturen) ? r.data.facturen : []);
    } catch {
      setFout(t('Не вдалося завантажити рахунки.', 'Facturen konden niet worden geladen.'));
    } finally {
      setLaden(false);
    }
  }, [vlagAan, klantId, sourceOrigin, tabContext, lang]);

  useEffect(() => {
    void laadFacturen();
  }, [laadFacturen]);

  if (!vlagAan) return null;

  async function maakFactuur(e: FormEvent) {
    e.preventDefault();
    if (!voorbeeldfoutCheck()) return;
    setBezigId('__nieuw__');
    setFout('');
    setMelding('');
    try {
      const a = Number(String(aantal).replace(',', '.'));
      const stukprijsCent = leesHonderdsten(prijs) ?? 0;
      const btwHonderdsten = leesHonderdsten(btw) ?? 0;
      const r = await api.post('/api/owner/facturen/maak', {
        service: 'crm',
        sourceOrigin,
        tabContext,
        klantId,
        titel: titel.trim(),
        notitie: notitie.trim(),
        regels: [
          {
            omschrijving: omschrijving.trim() || titel.trim(),
            aantal: a,
            stukprijsCent,
            btwHonderdsten,
          },
        ],
      });
      const nieuw = r.data?.factuur as EenvoudigeFactuur | undefined;
      if (nieuw) {
        setFacturen((oud) => [nieuw, ...oud]);
        setTitel('');
        setOmschrijving('');
        setNotitie('');
        setFormOpen(false);
        setMelding(t(`Рахунок ${nieuw.factuurnummer} створено як чернетку.`, `Factuur ${nieuw.factuurnummer} opgeslagen als concept.`));
        await naWijziging?.();
      }
    } catch (err) {
      setFout(
        err instanceof ApiError
          ? err.message
          : t('Не вдалося створити рахунок.', 'De factuur kon niet worden aangemaakt.'),
      );
    } finally {
      setBezigId('');
    }
  }

  function voorbeeldfoutCheck(): boolean {
    if (!titel.trim() || !voorbeeldTotalen) {
      setFout(t('Перевірте назву, кількість, ціну та ПДВ.', 'Controleer titel, aantal, prijs en btw.'));
      return false;
    }
    return true;
  }

  async function stuurPerMail(factuur: EenvoudigeFactuur) {
    setBezigId(factuur.id);
    setFout('');
    setMelding('');
    try {
      const r = await api.post('/api/owner/facturen/verzend', {
        service: 'crm',
        sourceOrigin,
        tabContext,
        factuurId: factuur.id,
        ontvangerMail: klantMail,
        taal: lang,
      });
      const bijgewerkt = r.data?.factuur as EenvoudigeFactuur | undefined;
      if (bijgewerkt) {
        setFacturen((oud) => oud.map((f) => (f.id === bijgewerkt.id ? bijgewerkt : f)));
        setMelding(
          t(
            `Рахунок ${bijgewerkt.factuurnummer} надіслано клієнту «${klantNaam}».`,
            `Factuur ${bijgewerkt.factuurnummer} verzonden naar klant «${klantNaam}».`,
          ),
        );
        await naWijziging?.();
      }
    } catch (err) {
      setFout(
        err instanceof ApiError && err.code === 'FACTUUR_ONTBREEKT_MAILADRES'
          ? t('У картці клієнта бракує електронної пошти.', 'Er ontbreekt een e-mailadres op de klantenkaart.')
          : t('Не вдалося надіслати рахунок Поштою.', 'Factuur verzenden via Post is mislukt.'),
      );
    } finally {
      setBezigId('');
    }
  }

  async function markeerBetaald(factuur: EenvoudigeFactuur) {
    setBezigId(factuur.id);
    setFout('');
    setMelding('');
    try {
      const r = await api.post('/api/owner/facturen/betaald', {
        service: 'crm',
        sourceOrigin,
        tabContext,
        factuurId: factuur.id,
      });
      const bijgewerkt = r.data?.factuur as EenvoudigeFactuur | undefined;
      if (bijgewerkt) {
        setFacturen((oud) => oud.map((f) => (f.id === bijgewerkt.id ? bijgewerkt : f)));
        setMelding(
          t(
            `Рахунок ${bijgewerkt.factuurnummer} позначено оплаченим.`,
            `Factuur ${bijgewerkt.factuurnummer} gemarkeerd als betaald.`,
          ),
        );
        await naWijziging?.();
      }
    } catch {
      setFout(t('Не вдалося оновити статус оплати.', 'Betaalstatus bijwerken is mislukt.'));
    } finally {
      setBezigId('');
    }
  }

  return (
    <section className="kr-kader kr-facturen" aria-label={t('Прості рахунки', 'Eenvoudige facturen')}>
      <div className="kr-facturen-kop">
        <h3>
          <FileText size={16} aria-hidden="true" /> {t('Прості рахунки', 'Eenvoudige facturen')}
        </h3>
        {magSchrijven && (
          <button
            type="button"
            className="kr-knop"
            onClick={() => setFormOpen((v) => !v)}
            data-testid="factuur-nieuw-toggle"
          >
            <Plus size={14} aria-hidden="true" />{' '}
            {formOpen ? t('Згорнути форму', 'Formulier sluiten') : t('Виставити рахунок', 'Factuur opmaken')}
          </button>
        )}
      </div>

      {fout && <p role="alert" className="kr-factuur-fout">{fout}</p>}
      {melding && <p role="status" className="kr-factuur-melding">{melding}</p>}

      {magSchrijven && formOpen && (
        <form onSubmit={maakFactuur} className="kr-factuur-form" data-testid="factuur-maak-form">
          <fieldset disabled={bezigId === '__nieuw__'} className="kr-velden">
            <legend>{t('Новий простий рахунок', 'Nieuwe eenvoudige factuur')}</legend>
            <label>
              {t('Назва рахунку', 'Titel')}
              <input
                value={titel}
                onChange={(e) => setTitel(e.target.value)}
                placeholder={t('Наприклад: Консультація за грудень', 'Bijv. Advies december')}
                maxLength={180}
                required
              />
            </label>
            <label>
              {t('Позиція / послуга', 'Omschrijving')}
              <input
                value={omschrijving}
                onChange={(e) => setOmschrijving(e.target.value)}
                placeholder={t('Повний супровід проєкту', 'Volledige projectbegeleiding')}
                maxLength={200}
              />
            </label>
            <div className="kr-factuur-grid">
              <label>
                {t('Кількість', 'Aantal')}
                <input value={aantal} onChange={(e) => setAantal(e.target.value)} inputMode="decimal" required />
              </label>
              <label>
                {t('Ціна (EUR)', 'Prijs (EUR)')}
                <input value={prijs} onChange={(e) => setPrijs(e.target.value)} inputMode="decimal" required />
              </label>
              <label>
                {t('ПДВ (%)', 'Btw (%)')}
                <input value={btw} onChange={(e) => setBtw(e.target.value)} inputMode="decimal" required />
              </label>
            </div>
            <label>
              {t('Примітка', 'Notitie')}
              <input value={notitie} onChange={(e) => setNotitie(e.target.value)} maxLength={400} />
            </label>
            {voorbeeldTotalen && (
              <p className="kr-factuur-samenvatting">
                {t('Разом без ПДВ', 'Subtotaal')}: {formaatBedragCent(voorbeeldTotalen.subtotaalCent, 'EUR', lang)} ·{' '}
                {t('ПДВ', 'Btw')}: {formaatBedragCent(voorbeeldTotalen.btwCent, 'EUR', lang)} ·{' '}
                <strong>
                  {t('До сплати', 'Totaal')}: {formaatBedragCent(voorbeeldTotalen.totaalCent, 'EUR', lang)}
                </strong>
              </p>
            )}
            <button type="submit" className="kr-knop" data-testid="factuur-opslaan">
              {t('Створити чернетку рахунку', 'Conceptfactuur aanmaken')}
            </button>
          </fieldset>
        </form>
      )}

      {laden ? (
        <p role="status">{t('Завантажуємо рахунки…', 'Facturen laden…')}</p>
      ) : facturen.length === 0 ? (
        <p>{t('Для цього клієнта ще немає рахунків.', 'Nog geen facturen voor deze klant.')}</p>
      ) : (
        <ul className="kr-factuur-lijst" data-testid="factuur-lijst">
          {facturen.map((f) => {
            const label = FACTUUR_STATUS_LABEL[f.status];
            const gekozen = geselecteerdeFactuurId === f.id;
            return (
              <li
                key={f.id}
                className={`kr-factuur-rij${gekozen ? ' kr-factuur-gekozen' : ''}`}
                data-testid={`factuur-item-${f.id}`}
              >
                <div className="kr-factuur-rij-kop">
                  <strong>{f.factuurnummer}</strong> · <span>{f.titel}</span>
                  <span className={`kr-factuur-status kr-factuur-status-${f.status}`}>
                    {t(label.uk, label.nl)}
                  </span>
                </div>
                <div className="kr-factuur-rij-meta">
                  <span>{formaatBedragCent(f.totaalCent, f.valuta, lang)}</span>
                  <span className="kr-factuur-links">
                    <a href={dienstKetenHref('crm', f.routes.crm)}>
                      {t('У картці CRM', 'In CRM-kaart')} <ExternalLink size={12} aria-hidden="true" />
                    </a>
                    {f.routes.mail && (
                      <a href={dienstKetenHref('mail', f.routes.mail)} data-testid={`factuur-mail-link-${f.id}`}>
                        <Mail size={12} aria-hidden="true" /> {t('Лист у Пошті', 'Bericht in Post')}
                      </a>
                    )}
                    <a href={dienstKetenHref('identity', f.routes.meldingen)} data-testid={`factuur-melding-link-${f.id}`}>
                      {t('Сповіщення', 'Meldingen')} <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </span>
                </div>
                {magSchrijven && (
                  <div className="kr-factuur-acties">
                    {f.status === 'concept' && (
                      <button
                        type="button"
                        className="kr-knop"
                        disabled={bezigId === f.id}
                        onClick={() => void stuurPerMail(f)}
                        data-testid={`factuur-verzend-${f.id}`}
                      >
                        <Send size={13} aria-hidden="true" /> {t('Надіслати Поштою', 'Verzenden via Post')}
                      </button>
                    )}
                    {f.status !== 'betaald' && (
                      <button
                        type="button"
                        className="kr-knop"
                        disabled={bezigId === f.id}
                        onClick={() => void markeerBetaald(f)}
                        data-testid={`factuur-betaald-${f.id}`}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" /> {t('Позначити оплаченим', 'Markeren als betaald')}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
