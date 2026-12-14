// SITEBOUWER-002 (Етап 2) — конструктор форм Wix Form Schemas v4 (13 типів полів, кроки, CRM-міст, honeypot) та вхідні заявки.
import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  HelpCircle,
  Inbox,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../platform/client';
import BouwerHulpPaneel from './BouwerHulpPaneel';
import { klantHrefVoor, meldingHrefVoor } from '../../shared/sitebouwer-hulp-model';
import {
  FORMULIER_VELD_LABELS_V4,
  FORMULIER_VELD_SOORTEN_V4,
  exporteerInzendingenCsv,
  normaliseerCmsSleutel,
  normaliseerVeldSleutel,
  renderFormulierV4Html,
  standaardFormulierSchema,
  type ContactMappingVeld,
  type FormulierConditieOperator,
  type FormulierInzending,
  type FormulierStapV4,
  type FormulierVeldSoortV4,
  type FormulierVeldV4,
  type SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import { maakId, type BouwerTaal } from '../../shared/sitebouwer-model';

export interface BouwerFormulierenPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  siteId: string;
  onPlaatsFormulier?: (formulier: SiteFormulierSchema) => void;
  onSluiten?: () => void;
}

type FormTab = 'bouwer' | 'inzendingen' | 'voorvertoning' | 'hulp';

export default function BouwerFormulierenPaneel({
  taal,
  tabContext,
  siteId,
  onPlaatsFormulier,
  onSluiten,
}: BouwerFormulierenPaneelProps) {
  const uk = taal === 'uk';
  const [formulieren, setFormulieren] = useState<SiteFormulierSchema[]>([]);
  const [actiefId, setActiefId] = useState<string>('');
  const [concept, setConcept] = useState<SiteFormulierSchema | null>(null);
  const [inzendingen, setInzendingen] = useState<FormulierInzending[]>([]);
  const [inzStatusFilter, setInzStatusFilter] = useState<FormulierInzending['status'] | 'alle'>('alle');
  const [tab, setTab] = useState<FormTab>('bouwer');
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  // Додавання нового поля v4
  const [nieuwLabel, setNieuwLabel] = useState('');
  const [nieuwSoort, setNieuwSoort] = useState<FormulierVeldSoortV4>('TEXT_INPUT');
  const [nieuwMapping, setNieuwMapping] = useState<ContactMappingVeld>('geen');
  const [nieuwKolomBreedte, setNieuwKolomBreedte] = useState<number>(12);
  const [nieuwOpties, setNieuwOpties] = useState('');
  const [nieuweStapTitel, setNieuweStapTitel] = useState('');

  // Тестовий режим перевірки форми (без CRM/Пошти)
  const [testWaarden, setTestWaarden] = useState<Record<string, unknown>>({});
  const [testBezig, setTestBezig] = useState(false);

  const post = useCallback(
    async <T,>(pad: string, lichaam: Record<string, unknown> = {}): Promise<T> => {
      const res = await api.post(pad, { ...lichaam, service: 'hub', tabContext, siteId });
      return res.data as T;
    },
    [tabContext, siteId],
  );

  const laadFormulieren = useCallback(async () => {
    setFout(null);
    try {
      const res = await post<{ ok: boolean; formulieren: SiteFormulierSchema[] }>('/api/owner/sitebouwer/formulieren/overzicht');
      const lijst = res.formulieren || [];
      setFormulieren(lijst);
      if (lijst.length > 0 && !lijst.some((f) => f.id === actiefId)) {
        setActiefId(lijst[0].id);
        setConcept(lijst[0]);
      } else if (lijst.length === 0) {
        setActiefId('');
        setConcept(null);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [post, actiefId]);

  const laadInzendingen = useCallback(async () => {
    try {
      const res = await post<{ ok: boolean; inzendingen: FormulierInzending[] }>(
        '/api/owner/sitebouwer/formulieren/inzendingen/overzicht',
        { formulierId: actiefId || undefined, status: inzStatusFilter },
      );
      setInzendingen(res.inzendingen || []);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [post, actiefId, inzStatusFilter]);

  useEffect(() => {
    void laadFormulieren();
  }, [laadFormulieren]);

  useEffect(() => {
    if (tab === 'inzendingen') void laadInzendingen();
  }, [tab, laadInzendingen]);

  useEffect(() => {
    const gevonden = formulieren.find((f) => f.id === actiefId) ?? null;
    setConcept(gevonden);
  }, [actiefId, formulieren]);

  const maakStandaardFormulier = async () => {
    setFout(null);
    setMelding(null);
    try {
      const basis = standaardFormulierSchema(siteId, taal);
      const bezet = new Set(formulieren.map((f) => f.sleutel));
      let idx = formulieren.length + 1;
      let sleutel = normaliseerCmsSleutel(`${basis.sleutel}_${idx}`, 'contact_v4');
      while (bezet.has(sleutel)) {
        idx += 1;
        sleutel = normaliseerCmsSleutel(`${basis.sleutel}_${idx}`, 'contact_v4');
      }
      const res = await post<{ ok: boolean; formulier: SiteFormulierSchema }>('/api/owner/sitebouwer/formulieren/maken', {
        sleutel,
        titel: basis.titel,
        omschrijving: basis.omschrijving,
        velden: basis.velden,
        stappen: basis.stappen,
        instellingen: basis.instellingen,
        actief: true,
      });
      await laadFormulieren();
      setActiefId(res.formulier.id);
      setMelding(uk ? 'Нову форму v4 створено.' : 'Nieuw v4-formulier aangemaakt.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const bewaarFormulier = async () => {
    if (!concept) return;
    setFout(null);
    setMelding(null);
    try {
      const res = await post<{ ok: boolean; formulier: SiteFormulierSchema }>('/api/owner/sitebouwer/formulieren/bewaren', {
        formulierId: concept.id,
        verwachteVersie: concept.versie,
        titel: concept.titel,
        omschrijving: concept.omschrijving,
        velden: concept.velden,
        stappen: concept.stappen,
        instellingen: concept.instellingen,
        actief: concept.actief,
      });
      setFormulieren((prev) => prev.map((f) => (f.id === res.formulier.id ? res.formulier : f)));
      setConcept(res.formulier);
      setMelding(uk ? 'Схему форми збережено.' : 'Formulierschema opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const voegVeldToe = () => {
    if (!concept || !nieuwLabel.trim()) return;
    setFout(null);
    const isKeuze = nieuwSoort === 'DROPDOWN' || nieuwSoort === 'RADIO_GROUP' || nieuwSoort === 'CHECKBOX_GROUP';
    let opties: FormulierVeldV4['opties'];
    if (isKeuze) {
      const ruwe = nieuwOpties.split(',').map((s) => s.trim()).filter(Boolean);
      if (ruwe.length === 0) {
        setFout(uk ? 'Вкажіть варіанти через кому для вибраного типу поля.' : 'Geef minstens één optie op (komma-gescheiden).');
        return;
      }
      const gebruikteWaarden = new Set<string>();
      opties = ruwe.map((s, idx) => {
        const basisW = normaliseerCmsSleutel(s, `opt_${idx + 1}`);
        let w = basisW;
        let t = 2;
        while (gebruikteWaarden.has(w)) {
          w = `${basisW.slice(0, 42)}_${t}`;
          t += 1;
        }
        gebruikteWaarden.add(w);
        return { waarde: w, label: s };
      });
    }
    const basisSleutel = normaliseerVeldSleutel(nieuwLabel, `veld_${concept.velden.length + 1}`);
    const bezet = new Set(concept.velden.map((f) => f.sleutel));
    let sleutel = basisSleutel;
    let teller = 2;
    while (bezet.has(sleutel)) {
      sleutel = `${basisSleutel.slice(0, 42)}_${teller}`;
      teller += 1;
    }
    const nieuwVeld: FormulierVeldV4 = {
      id: maakId('fv'),
      sleutel,
      soort: nieuwSoort,
      label: nieuwLabel.trim(),
      verplicht: false,
      stapId: concept.stappen[0]?.id,
      kolomBreedte: nieuwKolomBreedte,
      contactMapping: nieuwMapping,
      ...(opties ? { opties } : {}),
    };
    setConcept({ ...concept, velden: [...concept.velden, nieuwVeld] });
    setNieuwLabel('');
    setNieuwOpties('');
    setNieuwKolomBreedte(12);
  };

  const stuurTestInzending = async () => {
    if (!concept) return;
    setFout(null);
    setMelding(null);
    setTestBezig(true);
    try {
      const res = await post<{ ok: boolean; isTestModus: boolean; inzendingId: string; bericht: string }>(
        '/api/owner/sitebouwer/formulieren/test-inzending',
        {
          formulierId: concept.id,
          formulierSleutel: concept.sleutel,
          waarden: testWaarden,
          bronPad: '/voorvertoning',
        },
      );
      setMelding(
        uk
          ? `Тестову заявку #${res.inzendingId.slice(0, 8)} збережено (без CRM і Пошти).`
          : `Testinzending #${res.inzendingId.slice(0, 8)} opgeslagen (CRM & Mail overgeslagen).`,
      );
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setTestBezig(false);
    }
  };

  const verwijderHuidigFormulier = async () => {
    if (!concept) return;
    setFout(null);
    setMelding(null);
    try {
      await post('/api/owner/sitebouwer/formulieren/verwijderen', { formulierId: concept.id });
      await laadFormulieren();
      setMelding(uk ? 'Форму видалено.' : 'Formulier verwijderd.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const voegStapToe = () => {
    if (!concept || !nieuweStapTitel.trim()) return;
    const stap: FormulierStapV4 = { id: maakId('stap'), titel: nieuweStapTitel.trim() };
    setConcept({ ...concept, stappen: [...concept.stappen, stap] });
    setNieuweStapTitel('');
  };

  const downloadInzendingenCsv = () => {
    if (!concept) return;
    const inhoud = exporteerInzendingenCsv(concept, inzendingen);
    const blob = new Blob([inhoud], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${concept.sleutel}-inzendingen.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const previewSrcDoc = concept
    ? `<!DOCTYPE html><html lang="${taal}"><head><meta charset="utf-8"><style>body{margin:14px;font-family:system-ui,sans-serif;color:#0f172a;background:#fff}.sb-form-v4{display:grid;gap:12px}.sb-form-stap{border:1px solid #cbd5e1;border-radius:10px;padding:12px;display:grid;gap:10px}.sb-form-veld{display:grid;gap:4px;font-size:14px}.sb-form-veld input,.sb-form-veld textarea,.sb-form-veld select{padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font:inherit}.sb-form-groep{border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;display:grid;gap:6px}.sb-form-optie,.sb-form-gdpr{display:flex;align-items:center;gap:8px;font-size:14px}.sb-form-submit{padding:10px 16px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;justify-self:start}</style></head><body>${renderFormulierV4Html(concept, { taal })}</body></html>`
    : '';

  return (
    <section className='sb-beheer'>
      <header className='sb-beheer-kop'>
        <div>
          <h2><ClipboardList size={20} /> {uk ? 'Форми v4 та вхідні заявки' : 'Formulieren v4 & inzendingen'}</h2>
          <p>
            {uk
              ? 'Конструктор багатоетапних форм із 13 типами полів, прихованим захистом від ботів (honeypot) та автоматичним CRM-мостом.'
              : 'Bouw meerstapsformulieren met 13 veldtypes, honeypot-spambeveiliging en automatische CRM-koppeling.'}
          </p>
        </div>
        <div className='sb-boven-rechts'>
          <button type='button' className='primary' onClick={() => void maakStandaardFormulier()}>
            <Plus size={15} /> {uk ? 'Нова форма v4' : 'Nieuw formulier v4'}
          </button>
          {onSluiten && (
            <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {fout && <div className='sb-fout-strook'>{fout}</div>}
      {melding && <div className='sb-status-toast'><span>{melding}</span></div>}

      <div className='sb-actiebalk'>
        {formulieren.map((f) => (
          <button
            key={f.id}
            type='button'
            className={`sb-actie-btn ${f.id === actiefId ? 'is-actief' : ''}`}
            onClick={() => setActiefId(f.id)}
          >
            {f.titel} ({f.velden.length})
          </button>
        ))}
      </div>

      {concept && (
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'bouwer' ? 'is-actief' : ''} onClick={() => setTab('bouwer')}>
            {uk ? 'Конструктор полів' : 'Velden & stappen'}
          </button>
          <button type='button' className={tab === 'voorvertoning' ? 'is-actief' : ''} onClick={() => setTab('voorvertoning')}>
            <Eye size={14} /> {uk ? 'Перегляд HTML' : 'HTML-voorbeeld'}
          </button>
          <button type='button' className={tab === 'inzendingen' ? 'is-actief' : ''} onClick={() => setTab('inzendingen')}>
            <Inbox size={14} /> {uk ? 'Вхідні заявки' : 'Inzendingen'}
          </button>
          <button type='button' className={tab === 'hulp' ? 'is-actief' : ''} onClick={() => setTab('hulp')}>
            <HelpCircle size={14} /> {taal === 'uk' ? 'Міні-довідка' : 'Minihulp'}
          </button>
        </div>
      )}

      {!concept && (
        <div className='sb-leeg-kaart'>
          <ClipboardList size={28} />
          <strong>{uk ? 'Форм ще немає' : 'Nog geen formulieren'}</strong>
          <p>{uk ? 'Натисніть «Нова форма v4», щоб створити форму з CRM-мостом і GDPR-згодою.' : 'Klik op «Nieuw formulier v4» om een formulier met CRM-koppeling te maken.'}</p>
          <button type='button' className='secondary' onClick={() => setTab((t) => (t === 'hulp' ? 'bouwer' : 'hulp'))}>
            <HelpCircle size={14} /> {taal === 'uk' ? 'Міні-довідка та звернення' : 'Minihulp & aanvragen'}
          </button>
        </div>
      )}

      {tab === 'hulp' && (
        <BouwerHulpPaneel taal={taal} tabContext={tabContext} siteId={siteId} compact />
      )}

      {concept && tab === 'bouwer' && (
        <div className='sb-nieuw-kaart'>
          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Назва форми' : 'Formuliertitel'}</span>
              <input value={concept.titel} onChange={(e) => setConcept({ ...concept, titel: e.target.value })} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Текст кнопки' : 'Knoptekst'}</span>
              <input
                value={concept.instellingen.knopTekst}
                onChange={(e) => setConcept({ ...concept, instellingen: { ...concept.instellingen, knopTekst: e.target.value } })}
              />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Повідомлення після відправлення' : 'Succesbericht'}</span>
              <input
                value={concept.instellingen.succesBericht}
                onChange={(e) => setConcept({ ...concept, instellingen: { ...concept.instellingen, succesBericht: e.target.value } })}
              />
            </label>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={concept.instellingen.crmSync !== false}
                onChange={(e) => setConcept({ ...concept, instellingen: { ...concept.instellingen, crmSync: e.target.checked } })}
              />
              <span>{uk ? 'Автоматично створювати лід у CRM' : 'Automatisch doorsturen naar CRM'}</span>
            </label>
          </div>

          <div className='sb-insp-veldengroep'>
            <h4>{uk ? 'Кроки форми (Multi-step)' : 'Formulierstappen'}</h4>
            <div className='sb-merk-chips'>
              {concept.stappen.map((st, idx) => (
                <button
                  key={st.id}
                  type='button'
                  onClick={() => setConcept({ ...concept, stappen: concept.stappen.filter((_, i) => i !== idx) })}
                >
                  {idx + 1}. {st.titel} ×
                </button>
              ))}
            </div>
            <div className='sb-boven-links'>
              <input
                className='sb-zoek-invoer'
                value={nieuweStapTitel}
                onChange={(e) => setNieuweStapTitel(e.target.value)}
                placeholder={uk ? 'Назва нового кроку' : 'Naam nieuwe stap'}
              />
              <button type='button' className='secondary' onClick={voegStapToe}><Plus size={14} /> {uk ? 'Додати крок' : 'Stap toevoegen'}</button>
            </div>
          </div>

          <div className='sb-insp-veldengroep'>
            <h4>{uk ? 'Поля форми (13 типів v4 · 12-колонкова сітка · умовна логіка)' : 'Formuliervelden (13 v4-types · 12-koloms · voorwaardelijke logica)'}</h4>
            {concept.velden.map((v, idx) => {
              const eersteRegel = v.voorwaardelijkeLogica?.regels?.[0];
              const andereVelden = concept.velden.filter((x) => x.sleutel !== v.sleutel);
              return (
              <div key={v.id} className='sb-revisie-rij' style={{ flexWrap: 'wrap', gap: 8 }}>
                <div style={{ flex: '1 1 220px' }}>
                  <strong>{v.label}</strong>
                  <small>
                    {v.sleutel} · {FORMULIER_VELD_LABELS_V4[v.soort][taal]} · {v.kolomBreedte ?? 12}/12 · CRM: {v.contactMapping || 'geen'}
                  </small>
                </div>
                <div className='sb-boven-rechts' style={{ flexWrap: 'wrap' }}>
                  <select
                    className='sb-actie-select'
                    aria-label={uk ? 'Ширина колонки' : 'Kolombreedte'}
                    value={v.kolomBreedte ?? 12}
                    onChange={(e) => {
                      const kol = Number(e.target.value) || 12;
                      const volgende = concept.velden.map((x, i) => (i === idx ? { ...x, kolomBreedte: kol } : x));
                      setConcept({ ...concept, velden: volgende });
                    }}
                  >
                    <option value={12}>12/12</option>
                    <option value={6}>6/12 (→12 mob)</option>
                    <option value={4}>4/12</option>
                    <option value={3}>3/12</option>
                    <option value={8}>8/12</option>
                  </select>
                  {andereVelden.length > 0 && (
                    <select
                      className='sb-actie-select'
                      aria-label={uk ? 'Умова показу' : 'Toon als veld'}
                      value={eersteRegel?.veldSleutel || ''}
                      onChange={(e) => {
                        const targetSleutel = e.target.value;
                        const volgende = concept.velden.map((x, i) => {
                          if (i !== idx) return x;
                          if (!targetSleutel) return { ...x, voorwaardelijkeLogica: undefined };
                          return {
                            ...x,
                            voorwaardelijkeLogica: {
                              modus: 'alle' as const,
                              regels: [{ veldSleutel: targetSleutel, op: (eersteRegel?.op || 'not_empty') as FormulierConditieOperator, waarde: eersteRegel?.waarde || '' }],
                            },
                          };
                        });
                        setConcept({ ...concept, velden: volgende });
                      }}
                    >
                      <option value=''>{uk ? 'Завжди показувати' : 'Altijd tonen'}</option>
                      {andereVelden.map((af) => (
                        <option key={af.id} value={af.sleutel}>
                          {uk ? `Умова: ${af.label}` : `Als: ${af.label}`}
                        </option>
                      ))}
                    </select>
                  )}
                  {eersteRegel?.veldSleutel && (
                    <>
                      <select
                        className='sb-actie-select'
                        value={eersteRegel.op}
                        onChange={(e) => {
                          const op = e.target.value as FormulierConditieOperator;
                          const volgende = concept.velden.map((x, i) =>
                            i === idx
                              ? { ...x, voorwaardelijkeLogica: { modus: 'alle' as const, regels: [{ ...eersteRegel, op }] } }
                              : x,
                          );
                          setConcept({ ...concept, velden: volgende });
                        }}
                      >
                        <option value='not_empty'>{uk ? 'заповнено' : 'gevuld'}</option>
                        <option value='eq'>{uk ? 'дорівнює' : 'is gelijk'}</option>
                        <option value='neq'>{uk ? 'не дорівнює' : 'ongelijk'}</option>
                        <option value='contains'>{uk ? 'містить' : 'bevat'}</option>
                        <option value='empty'>{uk ? 'порожнє' : 'leeg'}</option>
                      </select>
                      {(eersteRegel.op === 'eq' || eersteRegel.op === 'neq' || eersteRegel.op === 'contains') && (
                        <input
                          className='sb-actie-url'
                          style={{ width: 96 }}
                          value={eersteRegel.waarde || ''}
                          placeholder={uk ? 'Значення' : 'Waarde'}
                          onChange={(e) => {
                            const waarde = e.target.value;
                            const volgende = concept.velden.map((x, i) =>
                              i === idx
                                ? { ...x, voorwaardelijkeLogica: { modus: 'alle' as const, regels: [{ ...eersteRegel, waarde }] } }
                                : x,
                            );
                            setConcept({ ...concept, velden: volgende });
                          }}
                        />
                      )}
                    </>
                  )}
                  <label className='sb-check'>
                    <input
                      type='checkbox'
                      checked={Boolean(v.verplicht)}
                      onChange={(e) => {
                        const volgende = concept.velden.map((x, i) => (i === idx ? { ...x, verplicht: e.target.checked } : x));
                        setConcept({ ...concept, velden: volgende });
                      }}
                    />
                    <span>{uk ? 'Обов’язкове' : 'Verplicht'}</span>
                  </label>
                  <button
                    type='button'
                    className='secondary'
                    onClick={() => setConcept({ ...concept, velden: concept.velden.filter((_, i) => i !== idx) })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              );
            })}
          </div>

          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Назва нового поля' : 'Veldlabel'}</span>
              <input value={nieuwLabel} onChange={(e) => setNieuwLabel(e.target.value)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Тип поля v4' : 'Veldtype v4'}</span>
              <select value={nieuwSoort} onChange={(e) => setNieuwSoort(e.target.value as FormulierVeldSoortV4)}>
                {FORMULIER_VELD_SOORTEN_V4.map((s) => (
                  <option key={s} value={s}>{FORMULIER_VELD_LABELS_V4[s][taal]}</option>
                ))}
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Поле CRM (contactMapping)' : 'CRM-koppeling'}</span>
              <select value={nieuwMapping} onChange={(e) => setNieuwMapping(e.target.value as ContactMappingVeld)}>
                <option value='geen'>{uk ? 'Без прив’язки' : 'Geen'}</option>
                <option value='naam'>{uk ? 'Повне ім’я' : 'Volledige naam'}</option>
                <option value='voornaam'>{uk ? 'Ім’я' : 'Voornaam'}</option>
                <option value='achternaam'>{uk ? 'Прізвище' : 'Achternaam'}</option>
                <option value='email'>{uk ? 'Ел. пошта' : 'E-mail'}</option>
                <option value='telefoon'>{uk ? 'Телефон' : 'Telefoon'}</option>
                <option value='bedrijf'>{uk ? 'Компанія' : 'Bedrijf'}</option>
                <option value='notitie'>{uk ? 'Нотатка' : 'Notitie'}</option>
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Ширина в сітці (12 колонок)' : 'Gridbreedte (12 kolommen)'}</span>
              <select value={nieuwKolomBreedte} onChange={(e) => setNieuwKolomBreedte(Number(e.target.value) || 12)}>
                <option value={12}>12/12 ({uk ? 'повна ширина' : 'volledige breedte'})</option>
                <option value={6}>6/12 ({uk ? 'половина, 12 на моб.' : 'half, 12 op mobiel'})</option>
                <option value={4}>4/12 (1/3)</option>
                <option value={3}>3/12 (1/4)</option>
              </select>
            </label>
            {(nieuwSoort === 'DROPDOWN' || nieuwSoort === 'RADIO_GROUP' || nieuwSoort === 'CHECKBOX_GROUP') && (
              <label className='sb-veld'>
                <span>{uk ? 'Варіанти через кому' : 'Opties (komma-gescheiden)'}</span>
                <input value={nieuwOpties} onChange={(e) => setNieuwOpties(e.target.value)} placeholder='A, B, C' />
              </label>
            )}
          </div>

          <div className='sb-nieuw-acties'>
            <button type='button' className='secondary' onClick={() => void verwijderHuidigFormulier()}>
              <Trash2 size={14} /> {uk ? 'Видалити форму' : 'Verwijderen'}
            </button>
            <button type='button' className='secondary' onClick={voegVeldToe}>
              <Plus size={14} /> {uk ? 'Додати поле' : 'Veld toevoegen'}
            </button>
            {onPlaatsFormulier && (
              <button type='button' className='secondary' onClick={() => onPlaatsFormulier(concept)}>
                <CheckCircle2 size={14} /> {uk ? 'Вставити на сторінку' : 'Op pagina plaatsen'}
              </button>
            )}
            <button type='button' className='primary' onClick={() => void bewaarFormulier()}>
              <Save size={14} /> {uk ? 'Зберегти форму' : 'Formulier opslaan'}
            </button>
          </div>
        </div>
      )}

      {concept && tab === 'voorvertoning' && (
        <div className='sb-nieuw-kaart'>
          <h3><Eye size={16} /> {uk ? 'Статична розмітка форми v4 та безпечний тестовий запуск' : 'Statische HTML-weergave v4 & veilige testmodus'}</h3>
          <iframe
            sandbox=''
            title='Form v4 Preview'
            className='sb-zandbak-frame'
            style={{ minHeight: 320, border: '1px solid var(--line)', borderRadius: 8 }}
            srcDoc={previewSrcDoc}
          />
          <div className='sb-insp-veldengroep'>
            <h4>{uk ? 'Перевірка форми в тестовому режимі (працює і для чернеток, без CRM/Пошти)' : 'Formulier testen in testmodus (werkt op concepten, zonder CRM/Mail)'}</h4>
            <div className='sb-insp-grid2'>
              {concept.velden.map((v) => (
                <label key={v.id} className='sb-veld'>
                  <span>{v.label}{v.verplicht ? ' *' : ''}</span>
                  {v.soort === 'GDPR_CONSENT' ? (
                    <input
                      type='checkbox'
                      checked={Boolean(testWaarden[v.sleutel])}
                      onChange={(e) => setTestWaarden((p) => ({ ...p, [v.sleutel]: e.target.checked }))}
                    />
                  ) : (
                    <input
                      type={v.soort === 'EMAIL' ? 'email' : v.soort === 'NUMBER' ? 'number' : 'text'}
                      value={String(testWaarden[v.sleutel] ?? '')}
                      onChange={(e) => setTestWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                    />
                  )}
                </label>
              ))}
            </div>
            <div className='sb-nieuw-acties'>
              <button type='button' className='primary' disabled={testBezig} onClick={() => void stuurTestInzending()}>
                <CheckCircle2 size={14} /> {uk ? 'Надіслати тестову заявку' : 'Testinzending versturen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {concept && tab === 'inzendingen' && (
        <div className='sb-nieuw-kaart'>
          <div className='sb-beheer-kop'>
            <h3><Inbox size={16} /> {uk ? 'Отримані заявки' : 'Inzendingen'} ({inzendingen.length})</h3>
            <div className='sb-boven-rechts'>
              <select
                className='sb-actie-select'
                value={inzStatusFilter}
                onChange={(e) => setInzStatusFilter(e.target.value as FormulierInzending['status'] | 'alle')}
              >
                <option value='alle'>{uk ? 'Усі' : 'Alle'}</option>
                <option value='nieuw'>{uk ? 'Нові' : 'Nieuw'}</option>
                <option value='gelezen'>{uk ? 'Прочитані' : 'Gelezen'}</option>
                <option value='afgehandeld'>{uk ? 'Опрацьовані' : 'Afgehandeld'}</option>
                <option value='spam'>{uk ? 'Спам' : 'Spam'}</option>
              </select>
              <button type='button' className='secondary' onClick={downloadInzendingenCsv}>
                <Download size={14} /> {uk ? 'Експорт CSV' : 'CSV exporteren'}
              </button>
            </div>
          </div>

          {inzendingen.length === 0 ? (
            <p>{uk ? 'Заявок для цього фільтра поки немає.' : 'Nog geen inzendingen voor dit filter.'}</p>
          ) : (
            <div className='sb-sites-rooster'>
              {inzendingen.map((inz) => (
                <article key={inz.id} className='sb-site-kaart'>
                  <div className='sb-site-kaart-kop'>
                    <div>
                      <strong>{inz.contact?.naam || inz.contact?.email || inz.id.slice(0, 8)}</strong>
                      <code>{inz.contact?.email || inz.bronPad}</code>
                    </div>
                    <div className='sb-boven-rechts'>
                      {inz.isTestModus && (
                        <span className='sb-status-pil' data-testid='sb-test-modus-badge'>
                          {uk ? 'Тест' : 'Testmodus'}
                        </span>
                      )}
                      <span className='sb-status-pil'>{inz.status}</span>
                    </div>
                  </div>
                  {!inz.isTestModus && (
                  <div className='sb-hulp-bruggen-rij'>
                    {inz.klantId ? (
                      <a
                        className='sb-brug-link'
                        data-brug-doel='crm-klant'
                        href={inz.klantHref || klantHrefVoor(inz.klantId)}
                      >
                        <Users size={13} aria-hidden='true' /> {uk ? 'Картка в CRM' : 'CRM-klantkaart'}
                      </a>
                    ) : (
                      <button
                        type='button'
                        className='secondary'
                        onClick={async () => {
                          setFout(null);
                          try {
                            await post('/api/owner/sitebouwer/formulieren/inzendingen/crm-sync', { inzendingId: inz.id });
                            await laadInzendingen();
                          } catch (err) {
                            setFout(err instanceof Error ? err.message : String(err));
                          }
                        }}
                      >
                        <Users size={13} aria-hidden='true' /> {taal === 'uk' ? 'Передати в CRM' : 'Naar CRM'}
                      </button>
                    )}
                    <a
                      className='sb-brug-link'
                      data-brug-doel='meldingencentrum'
                      href={inz.meldingHref || meldingHrefVoor(inz.meldingEventId)}
                    >
                      <Bell size={13} aria-hidden='true' /> {uk ? 'Центр сповіщень' : 'Meldingencentrum'}
                    </a>
                  </div>
                  )}
                  <div className='sb-site-kaart-acties'>
                    <select
                      className='sb-actie-select'
                      value={inz.status}
                      onChange={async (e) => {
                        setFout(null);
                        try {
                          await post('/api/owner/sitebouwer/formulieren/inzendingen/status', {
                            inzendingId: inz.id,
                            status: e.target.value,
                          });
                          await laadInzendingen();
                        } catch (err) {
                          setFout(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      <option value='nieuw'>nieuw</option>
                      <option value='gelezen'>gelezen</option>
                      <option value='afgehandeld'>afgehandeld</option>
                      <option value='spam'>spam</option>
                    </select>
                    <button
                      type='button'
                      className='secondary'
                      onClick={async () => {
                        setFout(null);
                        try {
                          await post('/api/owner/sitebouwer/formulieren/inzendingen/verwijderen', { inzendingId: inz.id });
                          await laadInzendingen();
                        } catch (err) {
                          setFout(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
