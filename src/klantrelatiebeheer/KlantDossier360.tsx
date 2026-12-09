import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  FileText,
  FolderOpen,
  Link2,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { sleutelkluisOntgrendelAdres } from '../../shared/github-koppeling';
import { mrUriNaarRoute, RELATIE_NAAM, type EcosysteemRelatie } from '../../shared/ecosysteem-uri';
import { DIENST_NAAM, dienstOf } from '../../shared/ruimte-scheiding';
import { GekoppeldeMiddelenBalk } from '../ecosysteem/GekoppeldeMiddelenBalk';
import {
  veiligKoppelingDoelUrl,
  type EcosysteemKoppelingItemClient,
} from '../ecosysteem/ecosysteem-koppelingen-client';
import { useVlag } from '../functievlag-lezen';
import { api, ApiError } from '../platform/client';
import { dag, tekst, type Taal } from './relatietaal';
import {
  FACTUUR_STATUS_LABEL,
  formaatBedragCent,
  type FactuurKetenRoutes,
  type FactuurStatus,
} from '../../shared/eenvoudige-factuur-model';
import { dienstKetenHref } from './FactuurPaneel';

export const CRM_DOSSIER_VLAG_CLIENT = 'crm-ecosysteem-dossier-v1';

export interface KlantDossier360Props {
  lang: Taal;
  klantId: string;
  klantNaam: string;
  tabContext: string;
  sourceOrigin: string;
  magSchrijven: boolean;
}

interface DossierMailItem {
  id: string;
  onderwerp: string;
  afzender: string;
  ontvangenOp: string;
  bron: string;
  route: string | null;
}

interface DossierBestandItem {
  id: string;
  naam: string;
  mimeType: string;
  bytes: number;
  bron: string;
  bijgewerktOp: string;
  route: string | null;
}

interface DossierAfspraakItem {
  id: string;
  titel: string;
  begin: string;
  einde: string;
  bron: string;
  route: string | null;
}

interface DossierNotitieItem {
  id: string;
  titel: string;
  soort: string;
  bijgewerktOp: string;
  route: string | null;
}

interface DossierTaakItem {
  id: string;
  titel: string;
  klaar: boolean;
  status: string;
  termijn: string;
  bron: string;
  route: string | null;
}

interface DossierFactuurItem {
  id: string;
  factuurnummer: string;
  titel: string;
  totaalCent: number;
  valuta: string;
  status: FactuurStatus;
  mailBerichtId: string;
  aiVerwerkingId: string;
  verzondenOp: string | null;
  betaaldOp: string | null;
  routes: FactuurKetenRoutes;
}

interface DossierAntwoord {
  ok: boolean;
  ruimte: 'prive' | 'technisch';
  mails: DossierMailItem[];
  bestanden: DossierBestandItem[];
  afspraken: DossierAfspraakItem[];
  notities: DossierNotitieItem[];
  taken: DossierTaakItem[];
  facturen?: DossierFactuurItem[];
  koppelingen: EcosysteemKoppelingItemClient[];
  bronnenStatus?: Record<string, string>;
  samenvatting: {
    mails: number;
    bestanden: number;
    afspraken: number;
    notities: number;
    taken: number;
    facturen?: number;
    koppelingen: number;
  };
}

function veiligeInterneHref(route: string | null | undefined): string | null {
  if (!route || typeof route !== 'string') return null;
  if (!route.startsWith('/') || route.startsWith('//')) return null;
  return route;
}

function formaatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function KlantDossier360({
  lang,
  klantId,
  klantNaam,
  tabContext,
  sourceOrigin,
  magSchrijven,
}: KlantDossier360Props) {
  const actief = useVlag(CRM_DOSSIER_VLAG_CLIENT, false);
  const [dossier, setDossier] = useState<DossierAntwoord | null>(null);
  const [laden, setLaden] = useState(false);
  const [kluisDicht, setKluisDicht] = useState(false);
  const [fout, setFout] = useState('');

  const t = (uk: string, nl: string) => tekst(lang, uk, nl);

  const herlaad = useCallback(
    async (signal?: AbortSignal) => {
      if (!actief || !klantId) return;
      setLaden(true);
      setFout('');
      setKluisDicht(false);
      try {
        const res = await api.post(
          '/api/owner/klantrelatiebeheer/dossier',
          {
            service: 'crm',
            tabContext,
            sourceOrigin,
            klantId,
          },
          { signal },
        );
        if (signal?.aborted) return;
        setDossier(res.data as DossierAntwoord);
      } catch (err) {
        if (signal?.aborted) return;
        setDossier(null);
        if (err instanceof ApiError && err.status === 423) {
          setKluisDicht(true);
          setFout(
            t(
              'Особисте сховище ключів зачинене. Розблокуйте його, щоб відкрити 360°-досьє клієнта.',
              'De sleutelkluis is gesloten. Ontgrendel deze om het 360°-klantdossier te bekijken.',
            ),
          );
        } else {
          setFout(
            t(
              'Не вдалося завантажити 360°-досьє клієнта.',
              'Het 360°-klantdossier kon niet worden geladen.',
            ),
          );
        }
      } finally {
        if (!signal?.aborted) setLaden(false);
      }
    },
    [actief, klantId, tabContext, sourceOrigin],
  );

  useEffect(() => {
    if (!actief || !klantId) {
      setDossier(null);
      return;
    }
    const ctrl = new AbortController();
    void herlaad(ctrl.signal);
    return () => ctrl.abort();
  }, [actief, klantId, herlaad]);

  if (!actief || !klantId) return null;

  const dienstLabel = (d: string) => {
    const k = dienstOf(d);
    return k && DIENST_NAAM[k] ? DIENST_NAAM[k][lang] : d;
  };

  const relatieLabel = (r: EcosysteemRelatie) => RELATIE_NAAM[r]?.[lang] ?? r;

  return (
    <section
      className="kr-kader"
      aria-label={t('360°-досьє клієнта', '360°-klantdossier')}
      data-klant-dossier-360={klantId}
    >
      <header className="kr-kaderkop">
        <h3>
          {t('360°-досьє клієнта', '360°-klantdossier')} · {klantNaam}
        </h3>
        <button
          type="button"
          className="kr-rond"
          title={t('Оновити 360°-досьє', '360°-dossier vernieuwen')}
          aria-label={t('Оновити 360°-досьє', '360°-dossier vernieuwen')}
          disabled={laden}
          onClick={() => void herlaad()}
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </header>

      {laden && !dossier && (
        <p className="kr-leeg" role="status">
          {t('Збираємо листи, файли, події та зв’язки простору…', 'Berichten, bestanden, afspraken en koppelingen worden verzameld…')}
        </p>
      )}

      {fout && (
        <div role="alert" className="kr-fout">
          {kluisDicht && <Lock size={15} aria-hidden="true" />}{' '}
          {fout}{' '}
          {kluisDicht && (
            <a href={sleutelkluisOntgrendelAdres(sourceOrigin)}>
              {t('Відкрити сховище ключів', 'Naar de sleutelkluis')}
            </a>
          )}
        </div>
      )}

      {dossier && (
        <>
          <dl className="kr-uitkomst">
            <div>
              <dt>
                <Mail size={15} aria-hidden="true" /> {t('Листи', 'Berichten')}
              </dt>
              <dd>{dossier.samenvatting.mails}</dd>
            </div>
            <div>
              <dt>
                <FolderOpen size={15} aria-hidden="true" /> {t('Файли Хмари', 'Cloudbestanden')}
              </dt>
              <dd>{dossier.samenvatting.bestanden}</dd>
            </div>
            <div>
              <dt>
                <CalendarDays size={15} aria-hidden="true" /> {t('Події Календаря', 'Agenda-afspraken')}
              </dt>
              <dd>{dossier.samenvatting.afspraken}</dd>
            </div>
            <div>
              <dt>
                <FileText size={15} aria-hidden="true" /> {t('Нотатки', 'Notities')}
              </dt>
              <dd>{dossier.samenvatting.notities}</dd>
            </div>
            <div>
              <dt>
                <CheckSquare size={15} aria-hidden="true" /> {t('Завдання', 'Taken')}
              </dt>
              <dd>{dossier.samenvatting.taken}</dd>
            </div>
            <div>
              <dt>
                <Link2 size={15} aria-hidden="true" /> {t('Зв’язки mr://', 'mr://-koppelingen')}
              </dt>
              <dd>{dossier.samenvatting.koppelingen}</dd>
            </div>
          </dl>

          <div className="kr-tweekolom">
            <div>
              <h4>{t('Пов’язані листи', 'Gekoppelde berichten')}</h4>
              {dossier.mails.length ? (
                <ul className="kr-rijen">
                  {dossier.mails.map((m) => {
                    const href = veiligeInterneHref(m.route);
                    return (
                      <li key={m.id}>
                        {href ? <a href={href}>{m.onderwerp}</a> : <strong>{m.onderwerp}</strong>}{' '}
                        <small>{m.afzender}</small>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="kr-leeg">{t('Пов’язаних листів немає.', 'Geen gekoppelde berichten.')}</p>
              )}
            </div>

            <div>
              <h4>{t('Файли та вкладення', 'Bestanden en bijlagen')}</h4>
              {dossier.bestanden.length ? (
                <ul className="kr-rijen">
                  {dossier.bestanden.map((b) => {
                    const href = veiligeInterneHref(b.route);
                    return (
                      <li key={b.id}>
                        {href ? <a href={href}>{b.naam}</a> : <strong>{b.naam}</strong>}{' '}
                        <small>{formaatBytes(b.bytes)}</small>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="kr-leeg">{t('Файлів у Хмарі не знайдено.', 'Geen cloudbestanden gevonden.')}</p>
              )}
            </div>

            <div>
              <h4>{t('Події Календаря', 'Agenda-afspraken')}</h4>
              {dossier.afspraken.length ? (
                <ul className="kr-rijen">
                  {dossier.afspraken.map((a) => {
                    const href = veiligeInterneHref(a.route);
                    return (
                      <li key={a.id}>
                        {href ? <a href={href}>{a.titel}</a> : <strong>{a.titel}</strong>}{' '}
                        {a.begin && <small>{a.begin}</small>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="kr-leeg">{t('Запланованих подій немає.', 'Geen gekoppelde afspraken.')}</p>
              )}
            </div>

            <div>
              <h4>{t('Нотатки та завдання', 'Notities en taken')}</h4>
              {dossier.notities.length || dossier.taken.length ? (
                <ul className="kr-rijen">
                  {dossier.notities.map((n) => {
                    const href = veiligeInterneHref(n.route);
                    return (
                      <li key={`n-${n.id}`}>
                        {href ? <a href={href}>{n.titel}</a> : <strong>{n.titel}</strong>}{' '}
                        <small>{n.bijgewerktOp ? dag(lang, n.bijgewerktOp) : t('Нотатка', 'Notitie')}</small>
                      </li>
                    );
                  })}
                  {dossier.taken.map((tk) => {
                    const href = veiligeInterneHref(tk.route);
                    return (
                      <li key={`t-${tk.id}`}>
                        {href ? <a href={href}>{tk.titel}</a> : <strong>{tk.titel}</strong>}{' '}
                        <small>
                          {tk.klaar ? t('Виконано', 'Afgerond') : t('Відкрито', 'Open')}
                          {tk.termijn ? ` · ${tk.termijn}` : ''}
                        </small>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="kr-leeg">{t('Нотаток і завдань поки немає.', 'Nog geen notities of taken.')}</p>
              )}
            </div>
          </div>

          {dossier.koppelingen.length > 0 && (
            <div>
              <h4>{t('Граф ресурсів (mr://)', 'Brongraaf (mr://)')}</h4>
              <ul className="kr-rijen">
                {dossier.koppelingen.map((k) => {
                  const doelUrl =
                    veiligKoppelingDoelUrl(k.tegenpartijUri, lang) ??
                    veiligeInterneHref(mrUriNaarRoute(k.tegenpartijUri));
                  const label = `${dienstLabel(k.tegenpartijDienst)} · ${relatieLabel(k.relatie)} · ${
                    k.titel || k.tegenpartijId
                  }`;
                  return (
                    <li key={k.id} title={k.tegenpartijUri}>
                      {doelUrl ? <a href={doelUrl}>{label}</a> : <span>{label}</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {Array.isArray(dossier.facturen) && dossier.facturen.length > 0 && (
            <div className="kr-360-sectie" data-testid="dossier-facturen">
              <h4>
                <FileText size={14} aria-hidden="true" /> {t('Рахунки клієнта', 'Facturen van de klant')} (
                {dossier.facturen.length})
              </h4>
              <ul>
                {dossier.facturen.map((f) => {
                  const statusLabel = FACTUUR_STATUS_LABEL[f.status];
                  return (
                    <li key={f.id}>
                      <strong>{f.factuurnummer}</strong> · {f.titel} ·{' '}
                      <span>{formaatBedragCent(f.totaalCent, f.valuta, lang)}</span> ·{' '}
                      <span>{t(statusLabel.uk, statusLabel.nl)}</span>{' '}
                      <a href={dienstKetenHref('crm', f.routes.crm)}>CRM</a>
                      {f.routes.mail && (
                        <>
                          {' · '}
                          <a href={dienstKetenHref('mail', f.routes.mail)}>
                            {t('Лист у Пошті', 'Bericht in Post')}
                          </a>
                        </>
                      )}
                      {' · '}
                      <a href={dienstKetenHref('identity', f.routes.meldingen)}>
                        {t('Сповіщення', 'Meldingen')}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      <GekoppeldeMiddelenBalk
        dienst="crm"
        soort="klant"
        id={klantId}
        lang={lang}
        tabContext={tabContext}
        kanBewerken={magSchrijven}
        compact
      />
    </section>
  );
}
