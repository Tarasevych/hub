// Сучасне плаваюче вікно створення та редагування гнучкої поштової групи (Теки/канали, Відправники, Перетягнуті листи, Правила, MAILGROEP-001).
// Modern niet-blokkerend venster voor mailgroepen met directe vinkjes voor mappen/kanalen/afzenders, slepen en AST-regels.
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Folder,
  Inbox,
  Mail,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import Merk from '../merk/Merk';
import { api } from '../platform/client';
import { Venster } from '../platform/vensters';
import type { MailKanaalPaspoort, MailVerzendingModus } from '../../shared/mail-aanbieder-grenzen';
import {
  berekenGroepLidmaatschap,
  MAIL_GROEP_MAP_BRONNEN,
  mailAdressenUitTekst,
  valideerEnCompileerVeiligeRegex,
  valideerGroepBoomGeenCyclus,
  type MailBooleaanseVeld,
  type MailGroepDefinitie,
  type MailGroepFilterKnoop,
  type MailGroepMapBron,
  type MailGroepUitsluitingen,
  type MailOndubbeldBericht,
  type MailTekstOperator,
  type MailTekstVeld,
} from '../../shared/mail-groepering';
import {
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  VENSTER_GROEP_BEWERKER_ID,
} from './mail-groepen-werkruimte-staat';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

type Taal = 'uk' | 'nl';
type TabId = 'mappen' | 'afzenders' | 'berichten' | 'regels';

type Props = {
  taal: Taal;
  open: boolean;
  groep: MailGroepOverzichtRij | null;
  initieelOuderId?: string | null;
  alleGroepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  bronBerichten?: readonly MailOndubbeldBericht[];
  beschikbareLabels?: readonly { id: string; naam: string }[];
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
  veld: 'onderwerp',
  operator: 'bevat',
  waarde: '',
});

const legeGroepKnoop = (): Extract<MailGroepFilterKnoop, { soort: 'groep' }> => ({
  soort: 'groep',
  operator: 'ALLE',
  kinderen: [],
});

function normaliseerKnoop(
  raw: MailGroepFilterKnoop | undefined,
): Extract<MailGroepFilterKnoop, { soort: 'groep' }> {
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
  bronBerichten = [],
  beschikbareLabels = [],
  opSluiten,
  opOpgeslagen,
  opVerwijderd,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const [tab, setTab] = useState<TabId>('mappen');
  const [naam, setNaam] = useState('');
  const [beschrijving, setBeschrijving] = useState('');
  const [kleur, setKleur] = useState(KLEUREN[0]);
  const [ouderGroepId, setOuderGroepId] = useState<string>('');
  const [actief, setActief] = useState(true);
  const [standaardModus, setStandaardModus] = useState<MailVerzendingModus>('verborgen_bcc');
  const [standaardKanaal, setStandaardKanaal] = useState('');
  const [filterBoom, setFilterBoom] = useState<Extract<MailGroepFilterKnoop, { soort: 'groep' }>>(legeGroepKnoop);
  const [uitgesloten, setUitgesloten] = useState<MailGroepUitsluitingen>({
    afzenders: [],
    draden: [],
    berichten: [],
  });
  const [afzenderZoek, setAfzenderZoek] = useState('');
  const [nieuweOpgenomenAfzender, setNieuweOpgenomenAfzender] = useState('');
  const [nieuweUitsluitAfzender, setNieuweUitsluitAfzender] = useState('');
  const [sleepOver, setSleepOver] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab('mappen');
    setNaam(groep?.naam || '');
    setBeschrijving(groep?.beschrijving || '');
    setKleur(groep?.kleur || KLEUREN[0]);
    setOuderGroepId(groep ? groep.ouderGroepId || '' : initieelOuderId || '');
    setActief(groep ? groep.actief !== false : true);
    setStandaardModus(groep?.standaardAntwoordModus || 'verborgen_bcc');
    setStandaardKanaal(groep?.standaardKanaalSleutel || '');
    setFilterBoom(normaliseerKnoop(groep?.filter));
    setUitgesloten(groep?.uitgesloten || { afzenders: [], draden: [], berichten: [] });
    setAfzenderZoek('');
    setNieuweOpgenomenAfzender('');
    setNieuweUitsluitAfzender('');
    setSleepOver(false);
    setFout('');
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

  const afzenderOverzicht = useMemo(() => {
    const map = new Map<
      string,
      { email: string; naam: string; aantal: number; merk: string; kanaalNaam: string }
    >();
    for (const b of bronBerichten) {
      const adressen = mailAdressenUitTekst(b.van);
      const email = adressen[0];
      if (!email) continue;
      const ruwNaam = b.van.includes('<') ? b.van.slice(0, b.van.indexOf('<')).replace(/^"|"$/g, '').trim() : '';
      const cur = map.get(email);
      if (cur) {
        cur.aantal += 1;
        if (!cur.naam && ruwNaam) cur.naam = ruwNaam;
      } else {
        map.set(email, {
          email,
          naam: ruwNaam || email,
          aantal: 1,
          merk: b.merk || 'gmail',
          kanaalNaam: b.accountAdres || '',
        });
      }
    }
    for (const email of filterBoom.opgenomen?.afzenders || []) {
      const schoon = email.toLowerCase();
      if (schoon && !map.has(schoon)) {
        map.set(schoon, { email: schoon, naam: schoon, aantal: 0, merk: 'gmail', kanaalNaam: '' });
      }
    }
    const q = afzenderZoek.trim().toLowerCase();
    return [...map.values()]
      .filter((item) => !q || item.email.includes(q) || item.naam.toLowerCase().includes(q))
      .sort((a, b) => b.aantal - a.aantal || a.email.localeCompare(b.email));
  }, [bronBerichten, filterBoom.opgenomen?.afzenders, afzenderZoek]);

  const berichtTitelPerId = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of bronBerichten) {
      m.set(b.id, `${b.onderwerp || t('Без теми', 'Geen onderwerp')} — ${b.van}`);
    }
    return m;
  }, [bronBerichten, nl]);

  const geschatteMatches = useMemo(() => {
    if (!bronBerichten.length) return null;
    const zelfId = groep?.id || '__nieuw_voorbeeld__';
    const kandidaatGroep: MailGroepDefinitie = {
      id: zelfId,
      naam: naam || t('Група', 'Groep'),
      kleur,
      ouderGroepId: ouderGroepId || null,
      volgorde: 0,
      actief: true,
      filter: filterBoom,
      uitgesloten,
    };
    const groepenVoorTest = [
      ...alleGroepen.filter((g) => g.id !== zelfId),
      kandidaatGroep,
    ];
    const lid = berekenGroepLidmaatschap(bronBerichten, groepenVoorTest);
    return (lid.perGroep.get(zelfId) || []).length;
  }, [bronBerichten, alleGroepen, groep?.id, naam, kleur, ouderGroepId, filterBoom, uitgesloten, nl]);

  if (!open || typeof document === 'undefined') return null;

  const gekozenMappen = new Set(filterBoom.mappen || []);
  const gekozenKanalen = new Set((filterBoom.kanalen || []).map((k) => k.toLowerCase()));
  const gekozenLabels = new Set((filterBoom.labels || []).map((l) => l.toUpperCase()));
  const gekozenAfzenders = new Set((filterBoom.opgenomen?.afzenders || []).map((a) => a.toLowerCase()));
  const gekozenBerichten = filterBoom.opgenomen?.berichten || [];
  const gekozenDraden = filterBoom.opgenomen?.draden || [];

  const toggleMap = (mapId: MailGroepMapBron) => {
    const next = new Set(gekozenMappen);
    if (next.has(mapId)) next.delete(mapId);
    else next.add(mapId);
    setFilterBoom((cur) => ({ ...cur, mappen: next.size ? [...next] : undefined }));
  };

  const toggleKanaal = (sleutel: string) => {
    const norm = sleutel.toLowerCase();
    const next = new Set(gekozenKanalen);
    if (next.has(norm)) next.delete(norm);
    else next.add(norm);
    setFilterBoom((cur) => ({ ...cur, kanalen: next.size ? [...next] : undefined }));
  };

  const toggleLabel = (lblId: string) => {
    const norm = lblId.toUpperCase();
    const next = new Set(gekozenLabels);
    if (next.has(norm)) next.delete(norm);
    else next.add(norm);
    setFilterBoom((cur) => ({ ...cur, labels: next.size ? [...next] : undefined }));
  };

  const toggleAfzenderInGroep = (emailRaw: string) => {
    const email = emailRaw.trim().toLowerCase();
    if (!email) return;
    const nextAfz = new Set(gekozenAfzenders);
    if (nextAfz.has(email)) {
      nextAfz.delete(email);
    } else {
      nextAfz.add(email);
      setUitgesloten((u) => ({ ...u, afzenders: u.afzenders.filter((x) => x !== email) }));
    }
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      if (nextAfz.size) curOp.afzenders = [...nextAfz];
      else delete curOp.afzenders;
      return { ...cur, opgenomen: Object.keys(curOp).length ? curOp : undefined };
    });
  };

  const voegOpgenomenAfzenderHandmatigToe = () => {
    const schoon = nieuweOpgenomenAfzender.trim().toLowerCase();
    if (!schoon || !schoon.includes('@')) return;
    if (!gekozenAfzenders.has(schoon)) toggleAfzenderInGroep(schoon);
    setNieuweOpgenomenAfzender('');
  };

  const voegBerichtenPinToe = (ids: readonly string[]) => {
    const clean = [...new Set(ids.map((x) => String(x || '').trim()).filter(Boolean))];
    if (!clean.length) return;
    setUitgesloten((u) => ({ ...u, berichten: u.berichten.filter((id) => !clean.includes(id)) }));
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      const setB = new Set([...(curOp.berichten || []), ...clean]);
      curOp.berichten = [...setB].slice(0, 1000);
      return { ...cur, opgenomen: curOp };
    });
  };

  const verwijderPinBericht = (id: string) => {
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      const rest = (curOp.berichten || []).filter((x) => x !== id);
      if (rest.length) curOp.berichten = rest;
      else delete curOp.berichten;
      return { ...cur, opgenomen: Object.keys(curOp).length ? curOp : undefined };
    });
  };

  const verwijderPinDraad = (id: string) => {
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      const rest = (curOp.draden || []).filter((x) => x !== id);
      if (rest.length) curOp.draden = rest;
      else delete curOp.draden;
      return { ...cur, opgenomen: Object.keys(curOp).length ? curOp : undefined };
    });
  };

  const voegUitgeslotenAfzenderToe = () => {
    const schoon = nieuweUitsluitAfzender.trim().toLowerCase();
    if (!schoon || !schoon.includes('@')) return;
    if (!uitgesloten.afzenders.includes(schoon)) {
      setUitgesloten({ ...uitgesloten, afzenders: [...uitgesloten.afzenders, schoon] });
    }
    setNieuweUitsluitAfzender('');
  };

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
              <button type="button" className="mail-groep-actie" onClick={() => update(knoop.kind)}>
                {t('Зняти «НЕ»', 'NIET weghalen')}
              </button>
              {verwijder && (
                <button
                  type="button"
                  className="mail-groep-actie is-waarschuwing"
                  aria-label={t('Видалити', 'Verwijderen')}
                  onClick={verwijder}
                >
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
                  onClick={() => update({ ...knoop, kinderen: [...knoop.kinderen, { soort: 'groep', operator: 'ALLE', kinderen: [legeVoorwaarde()] }] })}
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>{t('Підправило', 'Subregel')}</span>
                </button>
              )}
              {verwijder && (
                <button
                  type="button"
                  className="mail-groep-actie is-waarschuwing"
                  aria-label={t('Видалити блок', 'Blok verwijderen')}
                  onClick={verwijder}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {knoop.kinderen.length > 0 ? (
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
                    () => {
                      const kopie = knoop.kinderen.filter((_, j) => j !== idx);
                      update({ ...knoop, kinderen: kopie });
                    },
                    diepte + 1,
                  )}
                </div>
              ))}
            </div>
          ) : (
            <small className="mail-regel-leeg-hint">
              {t(
                'Додаткові текстові правила не задані — працюють вибрані теки, канали, відправники та перетягнуті листи.',
                'Geen extra tekstregels ingesteld — geselecteerde mappen, kanalen, afzenders en vastgezette berichten worden gebruikt.',
              )}
            </small>
          )}
        </div>
      );
    }

    const isBool = knoop.veld === 'heeft_bijlage' || knoop.veld === 'ongelezen' || knoop.veld === 'ster';
    const isDatum = knoop.veld === 'datum_bereik';
    const tekstKnoop = !isBool && !isDatum && 'waarde' in knoop ? knoop : null;
    const tekstOp: MailTekstOperator = tekstKnoop ? tekstKnoop.operator : 'bevat';
    const tekstWaarde = tekstKnoop ? tekstKnoop.waarde : '';
    const regexFout =
      tekstKnoop && tekstOp === 'regex' && tekstWaarde.trim()
        ? valideerEnCompileerVeiligeRegex(tekstWaarde)
        : null;

    return (
      <div className="mail-regel-blad">
        <div className="mail-regel-rij">
          <select
            value={knoop.veld}
            aria-label={t('Поле', 'Veld')}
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
                  operator: tekstOp,
                  waarde: tekstWaarde,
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

          {isBool && !isDatum && 'operator' in knoop ? (
            <select
              value={knoop.operator}
              aria-label={t('Значення', 'Waarde')}
              onChange={(e) => update({ ...knoop, operator: e.target.value === 'onwaar' ? 'onwaar' : 'waar' })}
            >
              <option value="waar">{t('Так', 'Waar')}</option>
              <option value="onwaar">{t('Ні', 'Niet waar')}</option>
            </select>
          ) : isDatum && knoop.veld === 'datum_bereik' ? (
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
                value={tekstOp}
                aria-label={t('Оператор', 'Operator')}
                onChange={(e) =>
                  update({
                    soort: 'voorwaarde',
                    veld: (tekstKnoop?.veld || 'onderwerp') as MailTekstVeld,
                    operator: e.target.value as MailTekstOperator,
                    waarde: tekstWaarde,
                    ...(tekstKnoop?.waarden ? { waarden: tekstKnoop.waarden } : {}),
                  })
                }
              >
                {TEKST_OPS.map((op) => (
                  <option key={op.id} value={op.id}>{nl ? op.nl : op.uk}</option>
                ))}
              </select>
              <input
                type="text"
                value={tekstWaarde}
                placeholder={
                  tekstOp === 'in_lijst' || knoop.veld === 'adres_lijst'
                    ? t('d1@ex.com, d2@ex.com…', 'd1@ex.com, d2@ex.com…')
                    : t('Значення…', 'Waarde…')
                }
                aria-label={t('Значення умови', 'Voorwaardewaarde')}
                onChange={(e) => {
                  const val = e.target.value;
                  const waarden =
                    tekstOp === 'in_lijst' || knoop.veld === 'adres_lijst'
                      ? val.split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean)
                      : undefined;
                  update({
                    soort: 'voorwaarde',
                    veld: (tekstKnoop?.veld || 'onderwerp') as MailTekstVeld,
                    operator: tekstOp,
                    waarde: val,
                    ...(waarden ? { waarden } : {}),
                  });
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
              <button
                type="button"
                className="mail-groep-actie is-waarschuwing"
                aria-label={t('Видалити умову', 'Voorwaarde verwijderen')}
                onClick={verwijder}
              >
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
        totaalAantal: geschatteMatches ?? groep?.totaalAantal ?? 0,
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

  const titel = groep
    ? `${t('Група', 'Groep')}: ${groep.naam}`
    : t('Нова поштова група', 'Nieuwe mailgroep');

  return (
    <Venster
      id={VENSTER_GROEP_BEWERKER_ID}
      titel={titel}
      modaal={false}
      breedte={660}
      hoogte={640}
      onSluit={opSluiten}
      sluitenUit={bezig}
      lang={taal}
      className={sleepOver ? 'mail-groep-venster-kader is-venster-sleep-doel' : 'mail-groep-venster-kader'}
      onDragOver={(e) => {
        e.preventDefault();
        if (!sleepOver) setSleepOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOver) setSleepOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setSleepOver(false);
        mailGroepenWerkruimteBeheer.zetActieveSleep(null);
        const payload = leesMailSleepGegevens(e.dataTransfer);
        if (payload?.berichtIds.length) {
          voegBerichtenPinToe(payload.berichtIds);
          if (tab !== 'berichten') setTab('berichten');
        }
      }}
    >
      <div className="mail-groep-venster-inhoud">
        <div className="mail-groep-kop-strook">
          <label className="mail-groep-veld mail-groep-naam-veld">
            <span>{t('Назва групи', 'Groepsnaam')}</span>
            <input
              type="text"
              value={naam}
              maxLength={120}
              placeholder={t('Напр., Дилери або Важливі проєкти', 'Bijv., Dealers of Belangrijke projecten')}
              onChange={(e) => setNaam(e.target.value)}
            />
          </label>

          <label className="mail-groep-veld">
            <span>{t('Батьківська група', 'Bovenliggende groep')}</span>
            <select value={ouderGroepId} onChange={(e) => setOuderGroepId(e.target.value)}>
              <option value="">{t('Без батьківської (верхній рівень)', 'Geen (bovenste niveau)')}</option>
              {mogelijkeOuders.map((cand) => (
                <option key={cand.id} value={cand.id}>{cand.naam}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="mail-groep-meta-rij">
          <div className="mail-groep-kleuren-rij" aria-label={t('Колір мітки', 'Kleur')}>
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
          </div>

          <label className="mail-groep-actief-vink">
            <input type="checkbox" checked={actief} onChange={(e) => setActief(e.target.checked)} />
            <span>{t('Активна', 'Actief')}</span>
          </label>

          {geschatteMatches !== null && (
            <span className="mail-groep-match-pil" data-mail-groep-matches={geschatteMatches}>
              {t(`Збігів зараз: ${geschatteMatches}`, `Nu in groep: ${geschatteMatches}`)}
            </span>
          )}
        </div>

        <nav className="mail-groep-tabs" role="tablist" aria-label={t('Розділи налаштування групи', 'Secties van groepsinstellingen')}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mappen'}
            className={tab === 'mappen' ? 'active' : ''}
            onClick={() => setTab('mappen')}
          >
            <Folder size={14} aria-hidden="true" />
            <span>{t('Теки й канали', 'Mappen & kanalen')}</span>
            {gekozenMappen.size + gekozenKanalen.size + gekozenLabels.size > 0 && (
              <em>{gekozenMappen.size + gekozenKanalen.size + gekozenLabels.size}</em>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'afzenders'}
            className={tab === 'afzenders' ? 'active' : ''}
            onClick={() => setTab('afzenders')}
          >
            <UserCheck size={14} aria-hidden="true" />
            <span>{t('Відправники', 'Afzenders')}</span>
            {gekozenAfzenders.size > 0 && <em>{gekozenAfzenders.size}</em>}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'berichten'}
            className={tab === 'berichten' ? 'active' : ''}
            onClick={() => setTab('berichten')}
          >
            <Mail size={14} aria-hidden="true" />
            <span>{t('Листи й винятки', 'Berichten & uitz.')}</span>
            {gekozenBerichten.length + gekozenDraden.length + uitgesloten.afzenders.length + uitgesloten.berichten.length > 0 && (
              <em>
                {gekozenBerichten.length + gekozenDraden.length + uitgesloten.afzenders.length + uitgesloten.berichten.length}
              </em>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'regels'}
            className={tab === 'regels' ? 'active' : ''}
            onClick={() => setTab('regels')}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>{t('Правила й відповідь', 'Regels & antwoord')}</span>
          </button>
        </nav>

        {tab === 'mappen' && (
          <div className="mail-groep-tab-paneel" role="tabpanel">
            <div className="mail-groep-veld">
              <span>{t('Оберіть теки та ознаки зі списку (без ручного вводу)', 'Kies mappen en kenmerken direct uit de lijst')}</span>
              <div className="mail-groep-keuze-raster">
                {MAIL_GROEP_MAP_BRONNEN.map((src) => {
                  const aan = gekozenMappen.has(src.id);
                  return (
                    <label key={src.id} className={aan ? 'mail-groep-keuze-kaart active' : 'mail-groep-keuze-kaart'}>
                      <input type="checkbox" checked={aan} onChange={() => toggleMap(src.id)} />
                      <Inbox size={14} aria-hidden="true" />
                      <span>{nl ? src.labelNl : src.labelUk}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {kanalen.length > 0 && (
              <div className="mail-groep-veld">
                <span>{t('Поштові скриньки / канали', 'Postbussen / kanalen')}</span>
                <div className="mail-groep-keuze-raster">
                  {kanalen.map((k) => {
                    const aan = gekozenKanalen.has(k.sleutel.toLowerCase());
                    return (
                      <label key={k.sleutel} className={aan ? 'mail-groep-keuze-kaart active' : 'mail-groep-keuze-kaart'}>
                        <input type="checkbox" checked={aan} onChange={() => toggleKanaal(k.sleutel)} />
                        <Merk merk={k.merk} naam={k.dienstNaam} maat={15} vorm="rond" />
                        <span className="mail-groep-keuze-tekst">{k.email}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {beschikbareLabels.length > 0 && (
              <div className="mail-groep-veld">
                <span>{t('Мітки пошти', 'Labels')}</span>
                <div className="mail-groep-keuze-raster">
                  {beschikbareLabels.map((lbl) => {
                    const aan = gekozenLabels.has(lbl.id.toUpperCase());
                    return (
                      <label key={lbl.id} className={aan ? 'mail-groep-keuze-kaart active' : 'mail-groep-keuze-kaart'}>
                        <input type="checkbox" checked={aan} onChange={() => toggleLabel(lbl.id)} />
                        <Tag size={13} aria-hidden="true" />
                        <span>{lbl.naam}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'afzenders' && (
          <div className="mail-groep-tab-paneel" role="tabpanel">
            <div className="mail-groep-zoek-rij">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={afzenderZoek}
                placeholder={t('Пошук відправника за ім’ям або адресою…', 'Zoek afzender op naam of e-mail…')}
                onChange={(e) => setAfzenderZoek(e.target.value)}
              />
            </div>

            <div className="mail-groep-afzenders-lijst">
              {afzenderOverzicht.slice(0, 60).map((item) => {
                const aan = gekozenAfzenders.has(item.email);
                return (
                  <label key={item.email} className={aan ? 'mail-groep-afzender-rij active' : 'mail-groep-afzender-rij'}>
                    <input type="checkbox" checked={aan} onChange={() => toggleAfzenderInGroep(item.email)} />
                    <Merk merk={item.merk} naam={item.naam} maat={15} vorm="rond" />
                    <span className="mail-groep-afzender-meta">
                      <strong>{item.naam}</strong>
                      <small>{item.email}</small>
                    </span>
                    {item.aantal > 0 && <em className="mail-groep-teller">{item.aantal}</em>}
                  </label>
                );
              })}
              {!afzenderOverzicht.length && (
                <p className="mail-regel-leeg-hint">
                  {t('Немає завантажених відправників за цим запитом — додайте адресу нижче вручну.', 'Geen geladen afzenders gevonden — voeg hieronder handmatig toe.')}
                </p>
              )}
            </div>

            <div className="mail-groep-uitsluit-invoer">
              <input
                type="email"
                value={nieuweOpgenomenAfzender}
                placeholder={t('Додати адресу відправника вручну…', 'Afzenderadres handmatig toevoegen…')}
                onChange={(e) => setNieuweOpgenomenAfzender(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    voegOpgenomenAfzenderHandmatigToe();
                  }
                }}
              />
              <button type="button" className="mail-groep-actie" onClick={voegOpgenomenAfzenderHandmatigToe}>
                <Check size={13} aria-hidden="true" />
                <span>{t('Включити', 'Toevoegen')}</span>
              </button>
            </div>
          </div>
        )}

        {tab === 'berichten' && (
          <div className="mail-groep-tab-paneel" role="tabpanel">
            <div className={sleepOver ? 'mail-groep-sleepzone is-over' : 'mail-groep-sleepzone'}>
              <Mail size={16} aria-hidden="true" />
              <span>
                {t(
                  'Перетягніть сюди лист зі списку пошти або з іншого вікна групи, щоб закріпити його у цій групі.',
                  'Sleep hier een bericht uit de maillijst of een ander groepsvenster naartoe om het vast te zetten.',
                )}
              </span>
            </div>

            {(gekozenBerichten.length > 0 || gekozenDraden.length > 0) && (
              <div className="mail-groep-veld">
                <span>{t('Закріплені вручну листи й гілки', 'Handmatig vastgezette berichten & gesprekken')}</span>
                <div className="mail-sjabloon-chips">
                  {gekozenBerichten.map((id) => (
                    <button
                      key={`inb:${id}`}
                      type="button"
                      className="mail-uitsluit-chip"
                      onClick={() => verwijderPinBericht(id)}
                    >
                      <span>{berichtTitelPerId.get(id)?.slice(0, 42) || `${t('Лист', 'Bericht')}: ${id.slice(0, 14)}`}</span>
                      <X size={12} aria-hidden="true" />
                    </button>
                  ))}
                  {gekozenDraden.map((id) => (
                    <button
                      key={`ind:${id}`}
                      type="button"
                      className="mail-uitsluit-chip"
                      onClick={() => verwijderPinDraad(id)}
                    >
                      <span>{t('Гілка', 'Gesprek')}: {id.slice(0, 14)}</span>
                      <X size={12} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            )}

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
                      <span>{berichtTitelPerId.get(m)?.slice(0, 36) || `${t('Лист', 'Bericht')}: ${m.slice(0, 14)}`}</span>
                      <X size={12} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'regels' && (
          <div className="mail-groep-tab-paneel" role="tabpanel">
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

            <label className="mail-groep-veld">
              <span>{t('Короткий опис (необов’язково)', 'Korte omschrijving (optioneel)')}</span>
              <input type="text" value={beschrijving} maxLength={500} onChange={(e) => setBeschrijving(e.target.value)} />
            </label>

            <div className="mail-groep-veld">
              <span>{t('Розширені правила (І / АБО / НЕ / regex)', 'Geavanceerde regels (EN / OF / NIET / regex)')}</span>
              {tekenKnoop(filterBoom, (n) => setFilterBoom(normaliseerKnoop(n)), null, 0)}
            </div>
          </div>
        )}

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
    </Venster>
  );
}
