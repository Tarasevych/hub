// Модальне вікно створення та редагування гнучкої поштової групи (ALLE/EEN_VAN/NIET, ReDoS-safe regex, винятки, MAILGROEP-001).
// Modaal venster voor aanmaken en bewerken van flexibele mailgroepen met geneste regels en uitzonderingen.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import { api } from '../platform/client';
import { focusbaar, focusTerug, houdTab } from '../platform/toegankelijk';
import type { MailKanaalPaspoort, MailVerzendingModus } from '../../shared/mail-aanbieder-grenzen';
import {
  valideerEnCompileerVeiligeRegex,
  valideerGroepBoomGeenCyclus,
  type MailBooleaanseVeld,
  type MailGroepDefinitie,
  type MailGroepFilterKnoop,
  type MailGroepUitsluitingen,
  type MailTekstOperator,
  type MailTekstVeld,
} from '../../shared/mail-groepering';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

type Taal = 'uk' | 'nl';

type Props = {
  taal: Taal;
  open: boolean;
  groep: MailGroepOverzichtRij | null;
  initieelOuderId?: string | null;
  alleGroepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  opSluiten: () => void;
  opOpgeslagen: (groep: MailGroepOverzichtRij) => void;
  opVerwijderd: (groepId: string) => void;
};

const KLEUREN = ['#2563eb', '#0d9488', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#475569'];

const TEKST_VELDEN: ReadonlyArray<{ id: MailTekstVeld; uk: string; nl: string }> = [
  { id: 'van', uk: 'Відправник', nl: 'Afzender' },
  { id: 'aan', uk: 'Отримувач (Кому)', nl: 'Ontvanger (Aan)' },
  { id: 'cc', uk: 'Копія (Cc)', nl: 'Kopie (Cc)' },
  { id: 'deelnemer', uk: 'Будь-який учасник', nl: 'Elke deelnemer' },
  { id: 'onderwerp', uk: 'Тема листа', nl: 'Onderwerp' },
  { id: 'tekst', uk: 'Текст / фрагмент', nl: 'Tekst / fragment' },
  { id: 'domein', uk: 'Домен пошти', nl: 'E-maildomein' },
  { id: 'adres_lijst', uk: 'Список адрес', nl: 'Adressenlijst' },
  { id: 'categorie', uk: 'Категорія', nl: 'Categorie' },
  { id: 'account_sleutel', uk: 'Ключ каналу', nl: 'Kanaalsleutel' },
  { id: 'aanbieder', uk: 'Провайдер (gmail/outlook/ukrnet…)', nl: 'Aanbieder' },
];

const BOOL_VELDEN: ReadonlyArray<{ id: MailBooleaanseVeld; uk: string; nl: string }> = [
  { id: 'heeft_bijlage', uk: 'Є вкладення', nl: 'Heeft bijlage' },
  { id: 'ongelezen', uk: 'Непрочитаний', nl: 'Ongelezen' },
  { id: 'ster', uk: 'Із зірочкою', nl: 'Met ster' },
];

const TEKST_OPS: ReadonlyArray<{ id: MailTekstOperator; uk: string; nl: string }> = [
  { id: 'bevat', uk: 'містить', nl: 'bevat' },
  { id: 'gelijk', uk: 'дорівнює', nl: 'is gelijk aan' },
  { id: 'begint_met', uk: 'починається з', nl: 'begint met' },
  { id: 'eindigt_met', uk: 'закінчується на', nl: 'eindigt op' },
  { id: 'in_lijst', uk: 'у списку адрес', nl: 'in lijst' },
  { id: 'regex', uk: 'безпечний regex', nl: 'veilige regex' },
];

const legeVoorwaarde = (): MailGroepFilterKnoop => ({
  soort: 'voorwaarde',
  veld: 'van',
  operator: 'bevat',
  waarde: '',
});

const legeGroepKnoop = (): Extract<MailGroepFilterKnoop, { soort: 'groep' }> => ({
  soort: 'groep',
  operator: 'ALLE',
  kinderen: [legeVoorwaarde()],
});

function normaliseerKnoop(raw: MailGroepFilterKnoop | undefined): Extract<MailGroepFilterKnoop, { soort: 'groep' }> {
  if (raw && raw.soort === 'groep') return raw;
  if (raw) return { soort: 'groep', operator: 'ALLE', kinderen: [raw] };
  return legeGroepKnoop();
}

export default function MailGroepBewerkerVenster({
  taal,
  open,
  groep,
  initieelOuderId = null,
  alleGroepen,
  kanalen,
  opSluiten,
  opOpgeslagen,
  opVerwijderd,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const [naam, setNaam] = useState('');
  const [beschrijving, setBeschrijving] = useState('');
  const [kleur, setKleur] = useState(KLEUREN[0]);
  const [ouderGroepId, setOuderGroepId] = useState<string>('');
  const [actief, setActief] = useState(true);
  const [standaardModus, setStandaardModus] = useState<MailVerzendingModus>('verborgen_bcc');
  const [standaardKanaal, setStandaardKanaal] = useState('');
  const [filterBoom, setFilterBoom] = useState<Extract<MailGroepFilterKnoop, { soort: 'groep' }>>(legeGroepKnoop);
  const [uitgesloten, setUitgesloten] = useState<MailGroepUitsluitingen>({ afzenders: [], draden: [], berichten: [] });
  const [nieuweUitsluitAfzender, setNieuweUitsluitAfzender] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const dialoogRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    setNaam(groep?.naam || '');
    setBeschrijving(groep?.beschrijving || '');
    setKleur(groep?.kleur || KLEUREN[0]);
    setOuderGroepId(groep ? groep.ouderGroepId || '' : initieelOuderId || '');
    setActief(groep ? groep.actief !== false : true);
    setStandaardModus(groep?.standaardAntwoordModus || 'verborgen_bcc');
    setStandaardKanaal(groep?.standaardKanaalSleutel || '');
    setFilterBoom(normaliseerKnoop(groep?.filter));
    setUitgesloten(groep?.uitgesloten || { afzenders: [], draden: [], berichten: [] });
    setNieuweUitsluitAfzender('');
    setFout('');
    const id = requestAnimationFrame(() => focusbaar(dialoogRef.current)[0]?.focus());
    return () => {
      cancelAnimationFrame(id);
      focusTerug(openerRef.current);
    };
  }, [open, groep, initieelOuderId]);

  const mogelijkeOuders = useMemo(() => {
    const zelfId = groep?.id || '__nieuw__';
    return alleGroepen.filter((cand) => {
      if (cand.id === zelfId) return false;
      const testLijst: MailGroepDefinitie[] = [
        ...alleGroepen.filter((g) => g.id !== zelfId),
        {
          id: zelfId,
          naam: naam || 'temp',
          kleur,
          ouderGroepId: cand.id,
          volgorde: 0,
          actief: true,
          filter: filterBoom,
          uitgesloten,
        },
      ];
      return valideerGroepBoomGeenCyclus(testLijst).ok;
    });
  }, [alleGroepen, groep?.id, naam, kleur, filterBoom, uitgesloten]);

  if (!open || typeof document === 'undefined') return null;

  const tekenKnoop = (
    knoop: MailGroepFilterKnoop,
    update: (nieuw: MailGroepFilterKnoop) => void,
    verwijder: (() => void) | null,
    diepte = 0,
  ) => {
    if (knoop.soort === 'niet') {
      return (
        <div className="mail-regel-knoop mail-regel-niet" data-diepte={diepte}>
          <div className="mail-regel-knoop-kop">
            <span className="mail-gv-kenteken">{t('НЕ (виключення умови)', 'NIET (omgekeerd)')}</span>
            <div className="mail-regel-knoop-acties">
              <button
                type="button"
                className="mail-groep-actie"
                onClick={() => update(knoop.kind)}
              >
                {t('Зняти «НЕ»', 'NIET weghalen')}
              </button>
              {verwijder && (
                <button type="button" className="mail-groep-actie is-waarschuwing" aria-label={t('Видалити', 'Verwijderen')} onClick={verwijder}>
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {tekenKnoop(knoop.kind, (n) => update({ soort: 'niet', kind: n }), null, diepte + 1)}
        </div>
      );
    }

    if (knoop.soort === 'groep') {
      return (
        <div className="mail-regel-knoop" data-diepte={diepte}>
          <div className="mail-regel-knoop-kop">
            <select
              value={knoop.operator}
              aria-label={t('Логічний оператор групи', 'Logische operator')}
              onChange={(e) => update({ ...knoop, operator: e.target.value === 'EEN_VAN' ? 'EEN_VAN' : 'ALLE' })}
            >
              <option value="ALLE">{t('Усі умови виконуються (І / ALLE)', 'Alle voorwaarden (EN / ALLE)')}</option>
              <option value="EEN_VAN">{t('Хоча б одна умова (АБО / EEN_VAN)', 'Minstens één voorwaarde (OF / EEN_VAN)')}</option>
            </select>
            <div className="mail-regel-knoop-acties">
              <button
                type="button"
                className="mail-groep-actie"
                onClick={() => update({ ...knoop, kinderen: [...knoop.kinderen, legeVoorwaarde()] })}
              >
                <Plus size={13} aria-hidden="true" />
                <span>{t('Умова', 'Voorwaarde')}</span>
              </button>
              {diepte < 4 && (
                <button
                  type="button"
                  className="mail-groep-actie"
                  onClick={() => update({ ...knoop, kinderen: [...knoop.kinderen, legeGroepKnoop()] })}
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>{t('Підправило', 'Subregel')}</span>
                </button>
              )}
              {verwijder && (
                <button type="button" className="mail-groep-actie is-waarschuwing" aria-label={t('Видалити блок', 'Blok verwijderen')} onClick={verwijder}>
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="mail-regel-kinderen">
            {knoop.kinderen.map((kind, idx) => (
              <div key={idx}>
                {tekenKnoop(
                  kind,
                  (n) => {
                    const kopie = knoop.kinderen.slice();
                    kopie[idx] = n;
                    update({ ...knoop, kinderen: kopie });
                  },
                  knoop.kinderen.length > 1 || diepte > 0
                    ? () => {
                        const kopie = knoop.kinderen.filter((_, j) => j !== idx);
                        update({ ...knoop, kinderen: kopie.length ? kopie : [legeVoorwaarde()] });
                      }
                    : null,
                  diepte + 1,
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    const isBool = knoop.veld === 'heeft_bijlage' || knoop.veld === 'ongelezen' || knoop.veld === 'ster';
    const isDatum = knoop.veld === 'datum_bereik';
    const regexFout =
      !isBool && !isDatum && knoop.operator === 'regex' && knoop.waarde.trim()
        ? valideerEnCompileerVeiligeRegex(knoop.waarde)
        : null;

    return (
      <div className="mail-regel-voorwaarde-wrap">
        <div className="mail-regel-voorwaarde">
          <select
            value={knoop.veld}
            aria-label={t('Поле умови', 'Veld')}
            onChange={(e) => {
              const nieuwVeld = e.target.value;
              if (nieuwVeld === 'heeft_bijlage' || nieuwVeld === 'ongelezen' || nieuwVeld === 'ster') {
                update({ soort: 'voorwaarde', veld: nieuwVeld, operator: 'waar' });
              } else if (nieuwVeld === 'datum_bereik') {
                update({ soort: 'voorwaarde', veld: 'datum_bereik', vanafMs: null, totMs: null });
              } else {
                update({
                  soort: 'voorwaarde',
                  veld: nieuwVeld as MailTekstVeld,
                  operator: !isBool && !isDatum ? knoop.operator : 'bevat',
                  waarde: !isBool && !isDatum ? knoop.waarde : '',
                });
              }
            }}
          >
            {TEKST_VELDEN.map((v) => (
              <option key={v.id} value={v.id}>{nl ? v.nl : v.uk}</option>
            ))}
            {BOOL_VELDEN.map((v) => (
              <option key={v.id} value={v.id}>{nl ? v.nl : v.uk}</option>
            ))}
            <option value="datum_bereik">{t('Діапазон дат', 'Datumbereik')}</option>
          </select>

          {isBool ? (
            <select
              value={knoop.operator}
              aria-label={t('Значення', 'Waarde')}
              onChange={(e) => update({ ...knoop, operator: e.target.value === 'onwaar' ? 'onwaar' : 'waar' })}
            >
              <option value="waar">{t('Так', 'Waar')}</option>
              <option value="onwaar">{t('Ні', 'Niet waar')}</option>
            </select>
          ) : isDatum ? (
            <div className="mail-regel-datum-rij">
              <input
                type="date"
                aria-label={t('Дата від', 'Vanaf datum')}
                value={knoop.vanafMs ? new Date(knoop.vanafMs).toISOString().slice(0, 10) : ''}
                onChange={(e) => update({ ...knoop, vanafMs: e.target.value ? Date.parse(`${e.target.value}T00:00:00Z`) : null })}
              />
              <input
                type="date"
                aria-label={t('Дата до', 'Tot datum')}
                value={knoop.totMs ? new Date(knoop.totMs).toISOString().slice(0, 10) : ''}
                onChange={(e) => update({ ...knoop, totMs: e.target.value ? Date.parse(`${e.target.value}T23:59:59Z`) : null })}
              />
            </div>
          ) : (
            <>
              <select
                value={knoop.operator}
                aria-label={t('Оператор', 'Operator')}
                onChange={(e) => update({ ...knoop, operator: e.target.value as MailTekstOperator })}
              >
                {TEKST_OPS.map((op) => (
                  <option key={op.id} value={op.id}>{nl ? op.nl : op.uk}</option>
                ))}
              </select>
              <input
                type="text"
                value={knoop.waarde}
                placeholder={
                  knoop.operator === 'in_lijst' || knoop.veld === 'adres_lijst'
                    ? t('d1@ex.com, d2@ex.com…', 'd1@ex.com, d2@ex.com…')
                    : t('Значення…', 'Waarde…')
                }
                aria-label={t('Значення умови', 'Voorwaardewaarde')}
                onChange={(e) => {
                  const val = e.target.value;
                  const waarden =
                    knoop.operator === 'in_lijst' || knoop.veld === 'adres_lijst'
                      ? val.split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean)
                      : undefined;
                  update({ ...knoop, waarde: val, ...(waarden ? { waarden } : { waarden: undefined }) });
                }}
              />
            </>
          )}

          <div className="mail-regel-rij-knoppen">
            {diepte < 5 && (
              <button
                type="button"
                className="mail-groep-actie"
                title={t('Заперечити умову (НЕ)', 'Voorwaarde omkeren (NIET)')}
                onClick={() => update({ soort: 'niet', kind: knoop })}
              >
                {t('НЕ', 'NIET')}
              </button>
            )}
            {verwijder && (
              <button type="button" className="mail-groep-actie is-waarschuwing" aria-label={t('Видалити умову', 'Voorwaarde verwijderen')} onClick={verwijder}>
                <Trash2 size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {regexFout && !regexFout.ok && (
          <small className="mail-gv-fout" role="alert">
            <AlertTriangle size={12} aria-hidden="true" /> {regexFout.fout[nl ? 1 : 0]}
          </small>
        )}
      </div>
    );
  };

  const opslaan = async () => {
    if (bezig) return;
    if (!naam.trim()) {
      setFout(t('Вкажіть назву групи.', 'Geef de groep een naam.'));
      return;
    }
    setBezig(true);
    setFout('');
    try {
      const resp = await api.post('/api/owner/mail/groepen/opslaan', {
        id: groep?.id,
        naam: naam.trim(),
        beschrijving: beschrijving.trim(),
        kleur,
        ouderGroepId: ouderGroepId || null,
        actief,
        standaardAntwoordModus: standaardModus,
        standaardKanaalSleutel: standaardKanaal,
        filter: filterBoom,
        uitgesloten,
      });
      const d = (resp.data || {}) as { ok?: boolean; fout?: readonly [string, string]; groep?: MailGroepOverzichtRij };
      if (!d.ok || !d.groep) {
        setFout(d.fout ? d.fout[nl ? 1 : 0] : t('Не вдалося зберегти групу.', 'Opslaan van de groep is mislukt.'));
        return;
      }
      opOpgeslagen({
        ...d.groep,
        totaalAantal: groep?.totaalAantal ?? 0,
        ongelezenAantal: groep?.ongelezenAantal ?? 0,
      });
    } catch (err: unknown) {
      const respData = (err as { response?: { data?: { fout?: readonly [string, string] } } })?.response?.data;
      setFout(respData?.fout ? respData.fout[nl ? 1 : 0] : t('Не вдалося зберегти групу.', 'Opslaan is mislukt.'));
    } finally {
      setBezig(false);
    }
  };

  const verwijderGroep = async () => {
    if (!groep?.id || bezig) return;
    setBezig(true);
    setFout('');
    try {
      await api.post('/api/owner/mail/groepen/verwijderen', { id: groep.id });
      opVerwijderd(groep.id);
    } catch {
      setFout(t('Не вдалося видалити групу.', 'Verwijderen is mislukt.'));
    } finally {
      setBezig(false);
    }
  };

  const voegUitgeslotenAfzenderToe = () => {
    const schoon = nieuweUitsluitAfzender.trim().toLowerCase();
    if (!schoon || !schoon.includes('@')) return;
    if (!uitgesloten.afzenders.includes(schoon)) {
      setUitgesloten({ ...uitgesloten, afzenders: [...uitgesloten.afzenders, schoon] });
    }
    setNieuweUitsluitAfzender('');
  };

  return createPortal(
    <div
      className="mail-groep-venster-scherm"
      onClick={(e) => {
        if (e.target === e.currentTarget) opSluiten();
      }}
    >
      <div
        ref={dialoogRef}
        className="mail-groep-venster"
        role="dialog"
        aria-modal="true"
        aria-label={groep ? t('Редагувати групу пошти', 'Mailgroep bewerken') : t('Нова група пошти', 'Nieuwe mailgroep')}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            opSluiten();
            return;
          }
          houdTab(e, focusbaar(dialoogRef.current), { houder: dialoogRef.current });
        }}
      >
        <header className="mail-groep-venster-kop">
          <div>
            <h3>{groep ? t('Налаштування поштової групи', 'Mailgroep instellen') : t('Створити поштову групу', 'Nieuwe mailgroep maken')}</h3>
            <small>{t('Один лист може належати кільком групам або жодній; групи вільно вкладаються одна в одну.', 'Eén bericht kan in meerdere groepen of in geen enkele zitten; subgroepen kunnen vrij worden genest.')}</small>
          </div>
          <button type="button" className="mail-groep-sluit" aria-label={t('Закрити', 'Sluiten')} onClick={opSluiten}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="mail-groep-venster-inhoud">
          <div className="mail-groep-veld-grid">
            <label className="mail-groep-veld">
              <span>{t('Назва групи', 'Groepsnaam')}</span>
              <input
                type="text"
                value={naam}
                maxLength={120}
                placeholder={t('Напр., Розсилка дилерам', 'Bijv., Dealerverzending')}
                onChange={(e) => setNaam(e.target.value)}
              />
            </label>

            <label className="mail-groep-veld">
              <span>{t('Батьківська група (вкладення)', 'Bovenliggende groep (nesten)')}</span>
              <select value={ouderGroepId} onChange={(e) => setOuderGroepId(e.target.value)}>
                <option value="">{t('Без батьківської (верхній рівень)', 'Geen (bovenste niveau)')}</option>
                {mogelijkeOuders.map((cand) => (
                  <option key={cand.id} value={cand.id}>{cand.naam}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="mail-groep-veld-grid">
            <label className="mail-groep-veld">
              <span>{t('Типовий спосіб групової відповіді', 'Standaard antwoordmodus')}</span>
              <select value={standaardModus} onChange={(e) => setStandaardModus(e.target.value as MailVerzendingModus)}>
                <option value="verborgen_bcc">{t('Прихована копія (Bcc — без розкриття адрес)', 'Verborgen kopie (Bcc — privé)')}</option>
                <option value="persoonlijk_1op1">{t('Персонально 1-на-1 (окремий лист кожному)', 'Persoonlijk 1-op-1 (apart bericht)')}</option>
                <option value="open_cc">{t('Відкрито (Cc, до 50 адрес)', 'Open Cc (tot 50 adressen)')}</option>
              </select>
            </label>

            <label className="mail-groep-veld">
              <span>{t('Типовий канал відправника', 'Standaard afzendkanaal')}</span>
              <select value={standaardKanaal} onChange={(e) => setStandaardKanaal(e.target.value)}>
                <option value="">{t('Автоматично за каналом листа (жодних підмін)', 'Automatisch per kanaal van bericht (geen wissel)')}</option>
                {kanalen.filter((k) => k.status === 'verbonden').map((k) => (
                  <option key={k.sleutel} value={k.sleutel}>{k.email} ({k.dienstNaam})</option>
                ))}
              </select>
            </label>
          </div>

          <div className="mail-groep-veld">
            <span>{t('Колір мітки та активність', 'Kleur en status')}</span>
            <div className="mail-groep-kleuren-rij">
              {KLEUREN.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={kleur === c ? 'mail-groep-kleur-knop active' : 'mail-groep-kleur-knop'}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                  aria-pressed={kleur === c}
                  onClick={() => setKleur(c)}
                />
              ))}
              <label className="mail-groep-actief-vink">
                <input type="checkbox" checked={actief} onChange={(e) => setActief(e.target.checked)} />
                <span>{t('Правило активне', 'Regel actief')}</span>
              </label>
            </div>
          </div>

          <label className="mail-groep-veld">
            <span>{t('Короткий опис (необов’язково)', 'Korte omschrijving (optioneel)')}</span>
            <input type="text" value={beschrijving} maxLength={500} onChange={(e) => setBeschrijving(e.target.value)} />
          </label>

          <div className="mail-groep-veld">
            <span>{t('Правила добору листів', 'Selectieregels')}</span>
            {tekenKnoop(filterBoom, (n) => setFilterBoom(normaliseerKnoop(n)), null, 0)}
          </div>

          <div className="mail-groep-veld">
            <span>{t('Точкові винятки з групи', 'Gerichte uitzonderingen')}</span>
            <div className="mail-groep-uitsluit-invoer">
              <input
                type="email"
                value={nieuweUitsluitAfzender}
                placeholder={t('Виключити адресу (напр., dealer@example.com)…', 'Adres uitsluiten (bijv. dealer@example.com)…')}
                onChange={(e) => setNieuweUitsluitAfzender(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    voegUitgeslotenAfzenderToe();
                  }
                }}
              />
              <button type="button" className="mail-groep-actie" onClick={voegUitgeslotenAfzenderToe}>
                {t('Виключити', 'Uitsluiten')}
              </button>
            </div>
            {(uitgesloten.afzenders.length > 0 || uitgesloten.draden.length > 0 || uitgesloten.berichten.length > 0) && (
              <div className="mail-sjabloon-chips">
                {uitgesloten.afzenders.map((a) => (
                  <button
                    key={`a:${a}`}
                    type="button"
                    className="mail-uitsluit-chip"
                    onClick={() => setUitgesloten({ ...uitgesloten, afzenders: uitgesloten.afzenders.filter((x) => x !== a) })}
                  >
                    <span>{a}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                ))}
                {uitgesloten.draden.map((d) => (
                  <button
                    key={`d:${d}`}
                    type="button"
                    className="mail-uitsluit-chip"
                    onClick={() => setUitgesloten({ ...uitgesloten, draden: uitgesloten.draden.filter((x) => x !== d) })}
                  >
                    <span>{t('Гілка', 'Gesprek')}: {d.slice(0, 14)}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                ))}
                {uitgesloten.berichten.map((m) => (
                  <button
                    key={`m:${m}`}
                    type="button"
                    className="mail-uitsluit-chip"
                    onClick={() => setUitgesloten({ ...uitgesloten, berichten: uitgesloten.berichten.filter((x) => x !== m) })}
                  >
                    <span>{t('Лист', 'Bericht')}: {m.slice(0, 14)}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {fout && <p className="mail-gv-fout" role="alert">{fout}</p>}
        </div>

        <footer className="mail-groep-venster-voet">
          <div>
            {groep?.id && (
              <button type="button" className="mail-groep-actie is-waarschuwing" disabled={bezig} onClick={() => void verwijderGroep()}>
                <Trash2 size={14} aria-hidden="true" />
                <span>{t('Видалити групу', 'Groep verwijderen')}</span>
              </button>
            )}
          </div>
          <div className="mail-groepen-kop-acties">
            <button type="button" className="mail-groep-actie" disabled={bezig} onClick={opSluiten}>
              {t('Скасувати', 'Annuleren')}
            </button>
            <button type="button" className="mail-groep-actie-primair" disabled={bezig} onClick={() => void opslaan()}>
              {bezig ? t('Збереження…', 'Opslaan…') : t('Зберегти групу', 'Groep opslaan')}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
