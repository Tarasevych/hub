// Студійне плаваюче вікно створення та редагування гнучкої поштової групи (Теки/канали, Відправники, Закріплені листи, Правила, MAILGROEP-001).
// Moderne Studio-Maquette werkvenster met blijvend lokaal concept, metadata per bericht, vrije tekstselectie en betrouwbare opslag.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronUp,
  Copy,
  ExternalLink,
  Folder,
  GripVertical,
  Inbox,
  Mail,
  MessageSquareText,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import Merk from '../merk/Merk';
import KeuzeMenu from '../ontwerp/KeuzeMenu';
import { api } from '../platform/client';
import { Venster } from '../platform/vensters';
import { MailGroepContextMenu, type ContextMenuStaat } from './mail-groep-contextmenu';
import { huidigeRuimte } from '../tech/ruimtes/ruimte-signaal';
import { avatarKleurVoor, initialenVan } from './mail-groep-opmaak';
import {
  GroepIcoonWeergave,
  MailGroepIcoonKiezer,
  MailGroepKleurKiezer,
  STANDAARD_GROEP_KLEUREN,
} from './mail-groep-icoon-catalogus';
import type { MailKanaalPaspoort, MailVerzendingModus } from '../../shared/mail-aanbieder-grenzen';
import {
  berekenGroepLidmaatschap,
  MAIL_GROEP_MAP_BRONNEN,
  mailAdressenUitTekst,
  normaliseerOnderwerpKern,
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
  type MailVastgezetBerichtMeta,
} from '../../shared/mail-groepering';
import {
  bepaalRijDropZone,
  formateerBerichtenTekst,
  leesMailGroepApiFout,
  leesMailSleepGegevens,
  maakGroepSnapshot,
  type MailGroepVoorafInsluiten,
  mailGroepenWerkruimteBeheer,
  mailGroepVerzoekContext,
  markeerAvatarGreep,
  schrijfSysteemKlembord,
  startAanraakRijHoldSleep,
  startAvatarHoldSleep,
  toonInvoegLijn,
  useMailGroepenWerkruimte,
  VENSTER_GROEP_BEWERKER_ID,
  verbergInvoegLijn,
  zetMailSleepGegevens,
} from './mail-groepen-werkruimte-staat';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

type Taal = 'uk' | 'nl';
type TabId = 'mappen' | 'afzenders' | 'onderwerpen' | 'berichten' | 'regels';
type KopieerModus = 'klembord' | 'tekst' | 'adressen' | 'onderwerpen';

type ConceptOpslag = {
  v: 1;
  opgeslagenOp: number;
  tab: TabId;
  naam: string;
  icoon?: string;
  beschrijving: string;
  kleur: string;
  ouderGroepId: string;
  actief: boolean;
  standaardModus: MailVerzendingModus;
  standaardKanaal: string;
  filterBoom: Extract<MailGroepFilterKnoop, { soort: 'groep' }>;
  uitgesloten: MailGroepUitsluitingen;
};

type Props = {
  taal: Taal;
  open: boolean;
  groep: MailGroepOverzichtRij | null;
  initieelOuderId?: string | null;
  voorafInsluiten?: MailGroepVoorafInsluiten | null;
  alleGroepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  bronBerichten?: readonly MailOndubbeldBericht[];
  beschikbareLabels?: readonly { id: string; naam: string }[];
  opLaadOntbrekendeMeta?: (ids: readonly string[]) => Promise<Record<string, MailVastgezetBerichtMeta>>;
  opOpenBericht?: (bericht: MailOndubbeldBericht) => void;
  opSluiten: () => void;
  opOpgeslagen: (groep: MailGroepOverzichtRij) => void;
  opVerwijderd: (groepId: string) => void;
};

const KLEUREN = STANDAARD_GROEP_KLEUREN;

const pinAvatarKleur = avatarKleurVoor;
const pinInitialen = (van: string): string => initialenVan(van, true);

const TEKST_VELDEN: ReadonlyArray<{ id: MailTekstVeld; uk: string; nl: string }> = [
  { id: 'van', uk: 'Відправник', nl: 'Afzender' },
  { id: 'aan', uk: 'Отримувач (Кому)', nl: 'Ontvanger (Aan)' },
  { id: 'cc', uk: 'Копія', nl: 'Kopie' },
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

function conceptOpslagSleutel(groepId?: string | null): string {
  let r = 'prive';
  try {
    r = huidigeRuimte();
  } catch {
    r = 'prive';
  }
  return `mr-mail-groep-concept-v1:${r}:${groepId || 'nieuw'}`;
}

function leesConceptUitOpslag(sleutel: string): ConceptOpslag | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(sleutel);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<ConceptOpslag>;
    if (!p || p.v !== 1 || typeof p.naam !== 'string') return null;
    return p as ConceptOpslag;
  } catch {
    return null;
  }
}

function wisConceptUitOpslag(sleutel: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(sleutel);
  } catch {
    // negeer opslagbeperkingen
  }
}

function korteDatumLabel(ts: number | undefined, nl: boolean): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '';
  try {
    return new Intl.DateTimeFormat(nl ? 'nl-BE' : 'uk-UA', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function snijdMetaOpActieveIds(
  boom: Extract<MailGroepFilterKnoop, { soort: 'groep' }>,
): Extract<MailGroepFilterKnoop, { soort: 'groep' }> {
  const op = boom.opgenomen;
  if (!op?.berichtenMeta) return boom;
  const actiefSet = new Set([...(op.berichten || []), ...(op.draden || [])]);
  const nextMeta: Record<string, MailVastgezetBerichtMeta> = {};
  let teller = 0;
  for (const [id, m] of Object.entries(op.berichtenMeta)) {
    if (teller >= 1000) break;
    if (actiefSet.has(id) && m && (m.onderwerp || m.van)) {
      nextMeta[id] = m;
      teller += 1;
    }
  }
  const nieuwOp = { ...op };
  if (teller > 0) nieuwOp.berichtenMeta = nextMeta;
  else delete nieuwOp.berichtenMeta;
  return { ...boom, opgenomen: Object.keys(nieuwOp).length ? nieuwOp : undefined };
}

export default function MailGroepBewerkerVenster({
  taal,
  open,
  groep,
  initieelOuderId = null,
  voorafInsluiten = null,
  alleGroepen,
  kanalen,
  bronBerichten = [],
  beschikbareLabels = [],
  opLaadOntbrekendeMeta,
  opOpenBericht,
  opSluiten,
  opOpgeslagen,
  opVerwijderd,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const [tab, setTab] = useState<TabId>('mappen');
  const [naam, setNaam] = useState('');
  const [icoon, setIcoon] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [metaOpen, setMetaOpen] = useState(true);
  const [uitlegOpen, setUitlegOpen] = useState(false);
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
  const [onderwerpZoek, setOnderwerpZoek] = useState('');
  const [berichtZoek, setBerichtZoek] = useState('');
  const [geselecteerdePinIds, setGeselecteerdePinIds] = useState<string[]>([]);
  const [sleepOverPinId, setSleepOverPinId] = useState('');
  const [nieuweUitsluitAfzender, setNieuweUitsluitAfzender] = useState('');
  const [opgelosteMeta, setOpgelosteMeta] = useState<Record<string, MailVastgezetBerichtMeta>>({});
  const [metaLadenIds, setMetaLadenIds] = useState<ReadonlySet<string>>(new Set());
  const [conceptHersteld, setConceptHersteld] = useState(false);
  const [conceptGewijzigd, setConceptGewijzigd] = useState(false);
  const [gekopieerdTekst, setGekopieerdTekst] = useState('');
  const [afzenderGekopieerd, setAfzenderGekopieerd] = useState('');
  const [voorafAantal, setVoorafAantal] = useState(0);
  const [sleepOver, setSleepOver] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [mobielKopOpen, setMobielKopOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuStaat | null>(null);

  const werkruimteStaat = useMailGroepenWerkruimte();
  const bewerkerIngeklapt = werkruimteStaat.ingeklapteVensterIds.includes('bewerker');
  const serverSleutel = groep?.id || 'nieuw';
  const serverConcept = werkruimteStaat.bewerkerConcepten[serverSleutel];
  const isGeminimaliseerd = werkruimteStaat.geminimaliseerdIds.includes('bewerker');
  const voorafSleutel = voorafInsluiten?.berichtIds?.slice(0, 3).join(',') || '';
  const sessieSleutel = open ? `${groep?.id || '__nieuw__'}:${initieelOuderId || ''}:${voorafSleutel}` : '';
  const vorigeSessieRef = useRef('');
  const klaarVoorAutoOpslagRef = useRef(false);
  const lokaleLaatstOpRef = useRef(0);
  const opgevraagdMetaRef = useRef<Set<string>>(new Set());

  const vulVeldenVanBasis = () => {
    const heeftVooraf = Boolean(!groep && (voorafInsluiten?.berichtIds?.length || voorafInsluiten?.afzenders?.length || voorafInsluiten?.onderwerpenPatronen?.length));
    setTab(heeftVooraf ? 'berichten' : 'mappen');
    setNaam(groep?.naam || '');
    setIcoon(groep?.icoon || '');
    setEmojiOpen(false);
    setUitlegOpen(false);
    setBeschrijving(groep?.beschrijving || '');
    setKleur(groep?.kleur || KLEUREN[0]);
    setOuderGroepId(groep ? groep.ouderGroepId || '' : initieelOuderId || '');
    setActief(groep ? groep.actief !== false : true);
    setStandaardModus(groep?.standaardAntwoordModus || 'verborgen_bcc');
    setStandaardKanaal(groep?.standaardKanaalSleutel || '');
    if (heeftVooraf && voorafInsluiten) {
      const knoop = legeGroepKnoop();
      knoop.opgenomen = {
        ...(voorafInsluiten.berichtIds?.length ? { berichten: [...voorafInsluiten.berichtIds].slice(0, 1000) } : {}),
        ...(voorafInsluiten.berichtenMeta ? { berichtenMeta: voorafInsluiten.berichtenMeta } : {}),
        ...(voorafInsluiten.afzenders?.length ? { afzenders: [...voorafInsluiten.afzenders] } : {}),
        ...(voorafInsluiten.onderwerpenPatronen?.length ? { onderwerpen: [...voorafInsluiten.onderwerpenPatronen] } : {}),
      };
      setFilterBoom(snijdMetaOpActieveIds(knoop));
      setVoorafAantal(voorafInsluiten.berichtIds?.length || 0);
    } else {
      setFilterBoom(normaliseerKnoop(groep?.filter));
      setVoorafAantal(0);
    }
    setUitgesloten(groep?.uitgesloten || { afzenders: [], draden: [], berichten: [] });
    setAfzenderZoek('');
    setOnderwerpZoek('');
    setBerichtZoek('');
    setGeselecteerdePinIds([]);
    setNieuweUitsluitAfzender('');
    setConceptHersteld(false);
    setConceptGewijzigd(false);
    setSleepOver(false);
    setFout('');
  };

  useEffect(() => {
    if (!open) {
      vorigeSessieRef.current = '';
      klaarVoorAutoOpslagRef.current = false;
      opgevraagdMetaRef.current.clear();
      return;
    }
    if (vorigeSessieRef.current === sessieSleutel) return;
    vorigeSessieRef.current = sessieSleutel;
    klaarVoorAutoOpslagRef.current = false;
    opgevraagdMetaRef.current.clear();

    const sleutel = conceptOpslagSleutel(groep?.id);
    const lokaalConcept = leesConceptUitOpslag(sleutel);
    const sConcept = mailGroepenWerkruimteBeheer.momentopname().bewerkerConcepten[groep?.id || 'nieuw'];
    const sTijd = sConcept ? Number(sConcept.bijgewerktOp || 0) : 0;
    const lTijd = lokaalConcept ? Number(lokaalConcept.opgeslagenOp || 0) : 0;
    const gewistOpServer = Boolean(sConcept?.gewist && sTijd >= lTijd);
    const gekozenConcept = gewistOpServer
      ? null
      : (sConcept && !sConcept.gewist && sTijd >= lTijd)
        ? {
            tab: sConcept.tab,
            naam: sConcept.naam,
            icoon: sConcept.icoon,
            beschrijving: sConcept.beschrijving,
            kleur: sConcept.kleur,
            ouderGroepId: sConcept.ouderGroepId,
            actief: sConcept.actief,
            standaardModus: sConcept.standaardModus,
            standaardKanaal: sConcept.standaardKanaal,
            filterBoom: sConcept.filterBoom,
            uitgesloten: sConcept.uitgesloten,
            tijd: sTijd,
          }
        : lokaalConcept
          ? { ...lokaalConcept, tijd: lTijd }
          : null;
    const heeftVooraf = Boolean(!groep && (voorafInsluiten?.berichtIds?.length || voorafInsluiten?.afzenders?.length));
    if (gekozenConcept && !heeftVooraf) {
      setTab(gekozenConcept.tab || 'mappen');
      setNaam(gekozenConcept.naam || '');
      setIcoon(gekozenConcept.icoon || '');
      setEmojiOpen(false);
      setUitlegOpen(false);
      setBeschrijving(gekozenConcept.beschrijving || '');
      setKleur(gekozenConcept.kleur || KLEUREN[0]);
      setOuderGroepId(gekozenConcept.ouderGroepId || '');
      setActief(gekozenConcept.actief !== false);
      setStandaardModus(gekozenConcept.standaardModus || 'verborgen_bcc');
      setStandaardKanaal(gekozenConcept.standaardKanaal || '');
      setFilterBoom(normaliseerKnoop(gekozenConcept.filterBoom));
      setUitgesloten(gekozenConcept.uitgesloten || { afzenders: [], draden: [], berichten: [] });
      setAfzenderZoek('');
      setOnderwerpZoek('');
      setBerichtZoek('');
      setGeselecteerdePinIds([]);
      setNieuweUitsluitAfzender('');
      setVoorafAantal(0);
      setConceptHersteld(true);
      setConceptGewijzigd(true);
      setSleepOver(false);
      setFout('');
      lokaleLaatstOpRef.current = gekozenConcept.tijd || Date.now();
    } else {
      vulVeldenVanBasis();
      lokaleLaatstOpRef.current = 0;
    }
    window.setTimeout(() => {
      klaarVoorAutoOpslagRef.current = true;
    }, 0);
  }, [open, sessieSleutel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Якщо сервер підтягнув свіжішу чернетку з іншого пристрою (ПК ↔ Смартфон)
  useEffect(() => {
    if (!open || !serverConcept) return;
    if (serverConcept.bijgewerktOp <= lokaleLaatstOpRef.current + 50) return;
    lokaleLaatstOpRef.current = serverConcept.bijgewerktOp;
    if (serverConcept.gewist) {
      wisConceptUitOpslag(conceptOpslagSleutel(groep?.id));
      vulVeldenVanBasis();
      return;
    }
    setTab(serverConcept.tab || 'mappen');
    setNaam(serverConcept.naam || '');
    setIcoon(serverConcept.icoon || '');
    setBeschrijving(serverConcept.beschrijving || '');
    setKleur(serverConcept.kleur || KLEUREN[0]);
    setOuderGroepId(serverConcept.ouderGroepId || '');
    setActief(serverConcept.actief !== false);
    setStandaardModus(serverConcept.standaardModus || 'verborgen_bcc');
    setStandaardKanaal(serverConcept.standaardKanaal || '');
    setFilterBoom(normaliseerKnoop(serverConcept.filterBoom));
    setUitgesloten(serverConcept.uitgesloten || { afzenders: [], draden: [], berichten: [] });
    setConceptHersteld(true);
    setConceptGewijzigd(true);
  }, [open, serverConcept?.bijgewerktOp]); // eslint-disable-line react-hooks/exhaustive-deps

  // Автоматичне збереження чернетки в localStorage та на сервер для ПК ↔ Смартфон
  useEffect(() => {
    if (!open || !klaarVoorAutoOpslagRef.current) return;
    const sleutel = conceptOpslagSleutel(groep?.id);
    const heeftInhoud =
      Boolean(naam.trim())
      || Boolean(icoon.trim())
      || Boolean(beschrijving.trim())
      || Boolean(filterBoom.mappen?.length)
      || Boolean(filterBoom.kanalen?.length)
      || Boolean(filterBoom.labels?.length)
      || Boolean(filterBoom.kinderen?.length)
      || Boolean(filterBoom.opgenomen?.afzenders?.length)
      || Boolean(filterBoom.opgenomen?.onderwerpen?.length)
      || Boolean(filterBoom.opgenomen?.berichten?.length)
      || Boolean(filterBoom.opgenomen?.draden?.length)
      || Boolean(uitgesloten.afzenders.length)
      || Boolean(uitgesloten.berichten.length);
    if (!heeftInhoud && !groep?.id) {
      wisConceptUitOpslag(sleutel);
      mailGroepenWerkruimteBeheer.wisBewerkerConcept(serverSleutel);
      setConceptGewijzigd(false);
      return;
    }
    const nu = Date.now();
    lokaleLaatstOpRef.current = nu;
    const schoonFilter = snijdMetaOpActieveIds(filterBoom);
    try {
      const payload: ConceptOpslag = {
        v: 1,
        opgeslagenOp: nu,
        tab,
        naam,
        icoon,
        beschrijving,
        kleur,
        ouderGroepId,
        actief,
        standaardModus,
        standaardKanaal,
        filterBoom: schoonFilter,
        uitgesloten,
      };
      localStorage.setItem(sleutel, JSON.stringify(payload));
      setConceptGewijzigd(true);
    } catch {
      // negeer opslaglimiet
    }
    mailGroepenWerkruimteBeheer.bewaarBewerkerConcept({
      sleutel: serverSleutel,
      bijgewerktOp: nu,
      tab,
      naam,
      icoon,
      beschrijving,
      kleur,
      ouderGroepId,
      actief,
      standaardModus,
      standaardKanaal,
      filterBoom: schoonFilter,
      uitgesloten,
    });
  }, [
    open,
    groep?.id,
    tab,
    naam,
    icoon,
    beschrijving,
    kleur,
    ouderGroepId,
    actief,
    standaardModus,
    standaardKanaal,
    filterBoom,
    uitgesloten,
  ]);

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

  const berichtPerId = useMemo(
    () => new Map(bronBerichten.map((b) => [b.id, b])),
    [bronBerichten],
  );

  const berichtMetaPerId = useMemo(() => {
    const m = new Map<string, MailVastgezetBerichtMeta>();
    const opgeslagenMeta = filterBoom.opgenomen?.berichtenMeta;
    if (opgeslagenMeta) {
      for (const [id, meta] of Object.entries(opgeslagenMeta)) {
        if (meta && (meta.onderwerp || meta.van)) m.set(id, meta);
      }
    }
    for (const [id, meta] of Object.entries(opgelosteMeta)) {
      if (meta && (meta.onderwerp || meta.van)) m.set(id, meta);
    }
    for (const b of bronBerichten) {
      m.set(b.id, {
        onderwerp: b.onderwerp || '',
        van: b.van || '',
        ontvangenOp: b.ontvangenOp,
        merk: b.merk,
        accountAdres: b.accountAdres,
      });
    }
    return m;
  }, [bronBerichten, filterBoom.opgenomen?.berichtenMeta, opgelosteMeta]);

  const gekozenBerichten = filterBoom.opgenomen?.berichten || [];
  const gekozenDraden = filterBoom.opgenomen?.draden || [];

  // Довантаження реальних тем і відправників для старих закріплених ID без метаданих (напр., 1a2a73fea6613e)
  useEffect(() => {
    if (!open || !opLaadOntbrekendeMeta || !gekozenBerichten.length) return;
    const ontbrekend = gekozenBerichten
      .filter((id) => !berichtMetaPerId.has(id) && !opgevraagdMetaRef.current.has(id))
      .slice(0, 40);
    if (!ontbrekend.length) return;
    for (const id of ontbrekend) opgevraagdMetaRef.current.add(id);
    setMetaLadenIds(new Set(ontbrekend));
    let actiefEffect = true;
    void opLaadOntbrekendeMeta(ontbrekend)
      .then((res) => {
        if (!actiefEffect || !res || !Object.keys(res).length) return;
        setOpgelosteMeta((prev) => ({ ...prev, ...res }));
        setFilterBoom((cur) => {
          const curOp = { ...(cur.opgenomen || {}) };
          return {
            ...cur,
            opgenomen: {
              ...curOp,
              berichtenMeta: { ...(curOp.berichtenMeta || {}), ...res },
            },
          };
        });
      })
      .finally(() => {
        if (actiefEffect) setMetaLadenIds(new Set());
      });
    return () => {
      actiefEffect = false;
    };
  }, [open, gekozenBerichten, berichtMetaPerId, opLaadOntbrekendeMeta]);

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

  const gefilterdePinBerichten = useMemo(() => {
    const q = berichtZoek.trim().toLowerCase();
    return gekozenBerichten.filter((id) => {
      if (!q) return true;
      const m = berichtMetaPerId.get(id);
      const zoekTekst = `${m?.onderwerp || ''} ${m?.van || ''} ${id}`.toLowerCase();
      return zoekTekst.includes(q);
    });
  }, [gekozenBerichten, berichtZoek, berichtMetaPerId]);

  const gekozenOnderwerpen = filterBoom.opgenomen?.onderwerpen || [];
  const gekozenOnderwerpSet = useMemo(
    () => new Set(gekozenOnderwerpen.map((o) => normaliseerOnderwerpKern(o).toLowerCase())),
    [gekozenOnderwerpen],
  );

  const onderwerpOverzicht = useMemo(() => {
    const map = new Map<
      string,
      { kern: string; kernL: string; aantal: number; merk: string; vanVoorbeeld: string; laatsteOp: number }
    >();
    for (const b of bronBerichten) {
      const kern = normaliseerOnderwerpKern(b.onderwerp || '');
      const kernL = kern.toLowerCase();
      if (!kern || !kernL) continue;
      const cur = map.get(kernL);
      if (cur) {
        cur.aantal += 1;
        if (Number(b.ontvangenOp || 0) > cur.laatsteOp) {
          cur.laatsteOp = Number(b.ontvangenOp || 0);
          if (b.van) cur.vanVoorbeeld = b.van;
        }
      } else {
        map.set(kernL, {
          kern,
          kernL,
          aantal: 1,
          merk: b.merk || 'gmail',
          vanVoorbeeld: b.van || '',
          laatsteOp: Number(b.ontvangenOp || 0),
        });
      }
    }
    for (const ond of gekozenOnderwerpen) {
      const kern = normaliseerOnderwerpKern(ond) || ond.trim();
      const kernL = kern.toLowerCase();
      if (kernL && !map.has(kernL)) {
        map.set(kernL, { kern, kernL, aantal: 0, merk: 'gmail', vanVoorbeeld: '', laatsteOp: 0 });
      }
    }
    const q = onderwerpZoek.trim().toLowerCase();
    return [...map.values()]
      .filter((it) => !q || it.kernL.includes(q) || it.vanVoorbeeld.toLowerCase().includes(q))
      .sort((a, b) => b.aantal - a.aantal || a.kern.localeCompare(b.kern));
  }, [bronBerichten, gekozenOnderwerpen, onderwerpZoek]);

  const voorafAfzendersKandidaten = useMemo(() => {
    if (!gekozenBerichten.length) return [];
    const uit = new Set<string>();
    for (const id of gekozenBerichten) {
      const m = berichtMetaPerId.get(id);
      if (m?.van) for (const a of mailAdressenUitTekst(m.van)) uit.add(a);
    }
    const curSet = new Set((filterBoom.opgenomen?.afzenders || []).map((x) => x.toLowerCase()));
    return [...uit].filter((a) => !curSet.has(a));
  }, [gekozenBerichten, berichtMetaPerId, filterBoom.opgenomen?.afzenders]);

  if (!open || isGeminimaliseerd || typeof document === 'undefined') return null;

  const gekozenMappen = new Set(filterBoom.mappen || []);
  const gekozenKanalen = new Set((filterBoom.kanalen || []).map((k) => k.toLowerCase()));
  const gekozenLabels = new Set((filterBoom.labels || []).map((l) => l.toUpperCase()));
  const gekozenAfzenders = new Set((filterBoom.opgenomen?.afzenders || []).map((a) => a.toLowerCase()));
  const kandidaatAdressenUitZoek = mailAdressenUitTekst(afzenderZoek).filter((a) => !gekozenAfzenders.has(a));
  const handmatigOnderwerpTekst = normaliseerOnderwerpKern(onderwerpZoek) || onderwerpZoek.trim();
  const handmatigOnderwerpBestaat =
    Boolean(handmatigOnderwerpTekst) && gekozenOnderwerpSet.has(handmatigOnderwerpTekst.toLowerCase());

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

  const voegAfzendersToe = (adressen: readonly string[]) => {
    const clean = [...new Set(adressen.map((x) => x.trim().toLowerCase()).filter((x) => x.includes('@')))];
    if (!clean.length) return;
    const nextAfz = new Set(gekozenAfzenders);
    for (const a of clean) nextAfz.add(a);
    setUitgesloten((u) => ({ ...u, afzenders: u.afzenders.filter((x) => !clean.includes(x)) }));
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      curOp.afzenders = [...nextAfz];
      return { ...cur, opgenomen: curOp };
    });
    setAfzenderZoek('');
  };

  const toggleOnderwerpInGroep = (ondRaw: string) => {
    const kern = normaliseerOnderwerpKern(ondRaw) || ondRaw.trim();
    const kernL = kern.toLowerCase();
    if (!kernL) return;
    const lijst = filterBoom.opgenomen?.onderwerpen || [];
    const bestaat = lijst.some((x) => normaliseerOnderwerpKern(x).toLowerCase() === kernL);
    const volgende = bestaat
      ? lijst.filter((x) => normaliseerOnderwerpKern(x).toLowerCase() !== kernL)
      : [...lijst, kern];
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      if (volgende.length) curOp.onderwerpen = volgende;
      else delete curOp.onderwerpen;
      return { ...cur, opgenomen: Object.keys(curOp).length ? curOp : undefined };
    });
  };

  const voegHandmatigOnderwerpToe = () => {
    if (!handmatigOnderwerpTekst) return;
    if (!handmatigOnderwerpBestaat) toggleOnderwerpInGroep(handmatigOnderwerpTekst);
    setOnderwerpZoek('');
  };

  const voegBerichtenPinToe = (
    ids: readonly string[],
    inkomendeMeta?: Record<string, MailVastgezetBerichtMeta>,
  ) => {
    const clean = [...new Set(ids.map((x) => String(x || '').trim()).filter(Boolean))];
    if (!clean.length) return;
    setUitgesloten((u) => ({ ...u, berichten: u.berichten.filter((id) => !clean.includes(id)) }));
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      const setB = new Set([...(curOp.berichten || []), ...clean]);
      curOp.berichten = [...setB].slice(0, 1000);
      const nextMeta: Record<string, MailVastgezetBerichtMeta> = { ...(curOp.berichtenMeta || {}) };
      for (const id of clean) {
        if (inkomendeMeta?.[id]) {
          nextMeta[id] = inkomendeMeta[id];
        } else if (!nextMeta[id]) {
          const b = berichtPerId.get(id);
          if (b) {
            nextMeta[id] = {
              onderwerp: b.onderwerp || '',
              van: b.van || '',
              ontvangenOp: b.ontvangenOp,
              merk: b.merk,
              accountAdres: b.accountAdres,
            };
          }
        }
      }
      if (Object.keys(nextMeta).length) curOp.berichtenMeta = nextMeta;
      return snijdMetaOpActieveIds({ ...cur, opgenomen: curOp });
    });
  };

  const voegBerichtenPinOpPositie = (
    ids: readonly string[],
    inkomendeMeta: Record<string, MailVastgezetBerichtMeta> | undefined,
    ankerId: string,
    zone: 'boven' | 'onder',
  ) => {
    const clean = [...new Set(ids.map((x) => String(x || '').trim()).filter(Boolean))];
    if (!clean.length) return;
    setUitgesloten((u) => ({ ...u, berichten: u.berichten.filter((id) => !clean.includes(id)) }));
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      const bestaande = (curOp.berichten || []).filter((x) => !clean.includes(x));
      const baseHandmatig = (Array.isArray(cur.handmatigeVolgorde) && cur.handmatigeVolgorde.length ? cur.handmatigeVolgorde : (curOp.berichten || []))
        .filter((x) => !clean.includes(x));
      const insertAt = (arr: string[]) => {
        const idx = arr.indexOf(ankerId);
        if (idx >= 0) arr.splice(zone === 'boven' ? idx : idx + 1, 0, ...clean);
        else arr.push(...clean);
        return arr;
      };
      curOp.berichten = insertAt([...bestaande]).slice(0, 1000);
      const nextMeta: Record<string, MailVastgezetBerichtMeta> = { ...(curOp.berichtenMeta || {}) };
      for (const id of clean) {
        if (inkomendeMeta?.[id]) nextMeta[id] = inkomendeMeta[id];
      }
      if (Object.keys(nextMeta).length) curOp.berichtenMeta = nextMeta;
      return snijdMetaOpActieveIds({
        ...cur,
        opgenomen: curOp,
        handmatigeVolgorde: insertAt([...baseHandmatig]).slice(0, 1000),
      });
    });
  };

  const verwijderPinBerichten = (idsToRemove: readonly string[]) => {
    const rmSet = new Set(idsToRemove);
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      const rest = (curOp.berichten || []).filter((x) => !rmSet.has(x));
      if (rest.length) curOp.berichten = rest;
      else delete curOp.berichten;
      return snijdMetaOpActieveIds({ ...cur, opgenomen: Object.keys(curOp).length ? curOp : undefined });
    });
    setGeselecteerdePinIds((prev) => prev.filter((id) => !rmSet.has(id)));
  };

  const verwijderPinBericht = (id: string) => verwijderPinBerichten([id]);

  const verwijderPinDraad = (id: string) => {
    setFilterBoom((cur) => {
      const curOp = { ...(cur.opgenomen || {}) };
      const rest = (curOp.draden || []).filter((x) => x !== id);
      if (rest.length) curOp.draden = rest;
      else delete curOp.draden;
      return snijdMetaOpActieveIds({ ...cur, opgenomen: Object.keys(curOp).length ? curOp : undefined });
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

  const kopieerMetModus = (modus: KopieerModus) => {
    const doelIds = geselecteerdePinIds.length > 0 ? geselecteerdePinIds : gefilterdePinBerichten;
    if (!doelIds.length) return;
    const items = doelIds.map((id) => {
      const m = berichtMetaPerId.get(id);
      return {
        id,
        onderwerp: m?.onderwerp || id,
        van: m?.van || '',
        ontvangenOp: m?.ontvangenOp || 0,
        merk: m?.merk,
        accountAdres: m?.accountAdres,
      };
    });
    let payloadTekst = '';
    if (modus === 'adressen') {
      const uniq = new Set<string>();
      for (const it of items) for (const a of mailAdressenUitTekst(it.van)) uniq.add(a);
      payloadTekst = [...uniq].join('\n');
    } else if (modus === 'onderwerpen') {
      const uniq = new Set<string>();
      for (const it of items) {
        const kern = normaliseerOnderwerpKern(it.onderwerp) || it.onderwerp;
        if (kern) uniq.add(kern);
      }
      payloadTekst = [...uniq].join('\n');
    } else {
      payloadTekst = formateerBerichtenTekst(items, nl);
    }

    if (modus === 'klembord') {
      const mMap: Record<string, MailVastgezetBerichtMeta> = {};
      for (const it of items) {
        mMap[it.id] = {
          onderwerp: it.onderwerp,
          van: it.van,
          ontvangenOp: it.ontvangenOp,
          merk: it.merk,
          accountAdres: it.accountAdres,
        };
      }
      mailGroepenWerkruimteBeheer.zetKlembord({
        berichtIds: doelIds,
        onderwerpen: items.map((x) => x.onderwerp),
        berichtenMeta: mMap,
        bronGroepId: groep?.id || '',
        bronGroepNaam: naam || groep?.naam || undefined,
        modus: 'kopieren',
      });
    }

    if (!payloadTekst) return;
    void schrijfSysteemKlembord(payloadTekst).then((ok) => {
      if (ok || modus === 'klembord') {
        const label =
          modus === 'klembord'
            ? t(`Готово для Ctrl+V (${doelIds.length})`, `Klaar voor Ctrl+V (${doelIds.length})`)
            : modus === 'adressen'
              ? t('E-mail адреси скопійовано', 'E-mails gekopieerd')
              : modus === 'onderwerpen'
                ? t('Теми скопійовано', 'Onderwerpen gekopieerd')
                : t('Список скопійовано', 'Lijst gekopieerd');
        setGekopieerdTekst(label);
        window.setTimeout(() => setGekopieerdTekst(''), 2000);
      }
    });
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
            <KeuzeMenu
              value={knoop.operator}
              ariaLabel={t('Логічний оператор групи', 'Logische operator')}
              onChange={(val) => update({ ...knoop, operator: val === 'EEN_VAN' ? 'EEN_VAN' : 'ALLE' })}
              options={[
                { value: 'ALLE', label: t('Усі умови виконуються (І / ALLE)', 'Alle voorwaarden (EN / ALLE)') },
                { value: 'EEN_VAN', label: t('Хоча б одна умова (АБО / EEN_VAN)', 'Minstens één voorwaarde (OF / EEN_VAN)') },
              ]}
            />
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
                'Додаткові текстові правила не задані — працюють вибрані теки, канали, відправники та закріплені листи.',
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
          <KeuzeMenu
            value={knoop.veld}
            ariaLabel={t('Поле', 'Veld')}
            onChange={(nieuwVeld) => {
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
            options={[
              ...TEKST_VELDEN.map((v) => ({ value: v.id, label: nl ? v.nl : v.uk })),
              ...BOOL_VELDEN.map((v) => ({ value: v.id, label: nl ? v.nl : v.uk })),
              { value: 'datum_bereik', label: t('Діапазон дат', 'Datumbereik') },
            ]}
          />

          {isBool && !isDatum && 'operator' in knoop ? (
            <KeuzeMenu
              value={knoop.operator}
              ariaLabel={t('Значення', 'Waarde')}
              onChange={(val) => update({ ...knoop, operator: val === 'onwaar' ? 'onwaar' : 'waar' })}
              options={[
                { value: 'waar', label: t('Так', 'Waar') },
                { value: 'onwaar', label: t('Ні', 'Niet waar') },
              ]}
            />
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
              <KeuzeMenu
                value={tekstOp}
                ariaLabel={t('Оператор', 'Operator')}
                onChange={(val) =>
                  update({
                    soort: 'voorwaarde',
                    veld: (tekstKnoop?.veld || 'onderwerp') as MailTekstVeld,
                    operator: val as MailTekstOperator,
                    waarde: tekstWaarde,
                    ...(tekstKnoop?.waarden ? { waarden: tekstKnoop.waarden } : {}),
                  })
                }
                options={TEKST_OPS.map((op) => ({ value: op.id, label: nl ? op.nl : op.uk }))}
              />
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
      const schoonFilter = snijdMetaOpActieveIds(filterBoom);
      const resp = await api.post('/api/owner/mail/groepen/opslaan', {
        ...mailGroepVerzoekContext(),
        id: groep?.id,
        naam: naam.trim(),
        icoon: icoon.trim(),
        beschrijving: beschrijving.trim(),
        kleur,
        ouderGroepId: ouderGroepId || null,
        actief,
        standaardAntwoordModus: standaardModus,
        standaardKanaalSleutel: standaardKanaal,
        filter: schoonFilter,
        uitgesloten,
      });
      const d = (resp.data || {}) as { ok?: boolean; fout?: readonly [string, string]; groep?: MailGroepOverzichtRij };
      if (!d.ok || !d.groep) {
        setFout(leesMailGroepApiFout(d, nl, ['Не вдалося зберегти групу.', 'Opslaan van de groep is mislukt.']));
        return;
      }
      wisConceptUitOpslag(conceptOpslagSleutel(groep?.id));
      mailGroepenWerkruimteBeheer.wisBewerkerConcept(serverSleutel);
      setConceptHersteld(false);
      setConceptGewijzigd(false);
      opOpgeslagen({
        ...d.groep,
        totaalAantal: geschatteMatches ?? groep?.totaalAantal ?? 0,
        ongelezenAantal: groep?.ongelezenAantal ?? 0,
      });
    } catch (err: unknown) {
      setFout(leesMailGroepApiFout(err, nl, ['Не вдалося зберегти групу.', 'Opslaan van de groep is mislukt.']));
    } finally {
      setBezig(false);
    }
  };

  const verwijderGroep = async () => {
    if (!groep?.id || bezig) return;
    setBezig(true);
    setFout('');
    try {
      const snap = maakGroepSnapshot(groep);
      await api.post('/api/owner/mail/groepen/verwijderen', {
        ...mailGroepVerzoekContext(),
        id: groep.id,
      });
      mailGroepenWerkruimteBeheer.registreerOngedaan({
        doelGroepId: groep.ouderGroepId || '',
        beschrijvingUk: `Розгруповано «${groep.naam}»`,
        beschrijvingNl: `Groep ‘${groep.naam}’ ontbonden`,
        herstelGroepen: [snap],
      });
      wisConceptUitOpslag(conceptOpslagSleutel(groep.id));
      mailGroepenWerkruimteBeheer.wisBewerkerConcept(serverSleutel);
      opVerwijderd(groep.id);
    } catch (err: unknown) {
      setFout(leesMailGroepApiFout(err, nl, ['Не вдалося розгрупувати групу.', 'Ontbinden is mislukt.']));
    } finally {
      setBezig(false);
    }
  };

  const wisConceptEnHerstel = () => {
    wisConceptUitOpslag(conceptOpslagSleutel(groep?.id));
    mailGroepenWerkruimteBeheer.wisBewerkerConcept(serverSleutel);
    lokaleLaatstOpRef.current = Date.now();
    vulVeldenVanBasis();
  };

  const gefilterdeSet = new Set(gefilterdePinBerichten);
  const geselecteerdeZichtbarePin = geselecteerdePinIds.filter((id) => gefilterdeSet.has(id));
  const allesGefilterdePin =
    gefilterdePinBerichten.length > 0 && geselecteerdeZichtbarePin.length === gefilterdePinBerichten.length;
  const deelsGefilterdePin =
    geselecteerdeZichtbarePin.length > 0 && !allesGefilterdePin;

  const titel = groep
    ? `${t('Група', 'Groep')}: ${naam || groep.naam}`
    : naam.trim()
      ? `${t('Нова група', 'Nieuwe groep')}: ${naam.trim()}`
      : t('Нова поштова група', 'Nieuwe mailgroep');

  return (
    <Venster
      id={VENSTER_GROEP_BEWERKER_ID}
      titel={titel}
      ingeklapt={bewerkerIngeklapt}
      onOntklap={() => mailGroepenWerkruimteBeheer.zetVensterIngeklapt('bewerker', false)}
      onKopKlik={() => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt('bewerker')}
      onKopContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setCtxMenu({
          x: e.clientX,
          y: e.clientY,
          titel,
          acties: [
            { id: 'copy', label: t('Копіювати назву групи', 'Groepsnaam kopiëren'), icoon: <Copy size={14} />, opKlik: () => void schrijfSysteemKlembord(naam.trim() || titel) },
            { id: 'fold', label: bewerkerIngeklapt ? t('Розгорнути вікно', 'Venster uitklappen') : t('Згорнути в смужку', 'Venster inklappen'), icoon: <ChevronsDownUp size={14} />, opKlik: () => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt('bewerker') },
          ],
        });
      }}
      kop={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <GroepIcoonWeergave icoon={icoon} kleur={kleur} eigenLogos={werkruimteStaat.eigenLogos} maat={16} taal={taal} />
          <span className="mail-selecteerbare-tekst" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {titel}
          </span>
        </span>
      }
      modaal={false}
      breedte={740}
      hoogte={680}
      onMinimaliseer={() => mailGroepenWerkruimteBeheer.minimaliseerOfVouwVenster('bewerker')}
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
          voegBerichtenPinToe(payload.berichtIds, payload.berichtenMeta);
          if (tab !== 'berichten') setTab('berichten');
        }
      }}
    >
      <div className="mail-mobiel-venster-wisselaar" role="navigation" aria-label={t('Перемикач вікон груп', 'Vensterwisselaar')}>
        <button
          type="button"
          className="mail-mobiel-wisselaar-terug"
          onClick={() => mailGroepenWerkruimteBeheer.minimaliseerAlleZichtbare()}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>{t('До пошти', 'Naar post')}</span>
        </button>
        <div className="mail-mobiel-wisselaar-chips">
          <span className="mail-mobiel-wisselaar-chip active">
            {icoon ? `${icoon} ` : ''}{naam.trim() || t('Редактор', 'Editor')}
          </span>
          {werkruimteStaat.openGroepVensterIds.map((ogId) => {
            const og = alleGroepen.find((g) => g.id === ogId);
            if (!og) return null;
            return (
              <button
                key={`bew-sw:${og.id}`}
                type="button"
                data-mail-drop-groep={og.id}
                className="mail-mobiel-wisselaar-chip"
                onClick={() => mailGroepenWerkruimteBeheer.herstelVenster(`groep:${og.id}`)}
              >
                <span>{og.icoon ? `${og.icoon} ` : ''}{og.naam}</span>
              </button>
            );
          })}
          {werkruimteStaat.antwoordGroepId && (
            <button
              type="button"
              className="mail-mobiel-wisselaar-chip"
              onClick={() => mailGroepenWerkruimteBeheer.herstelVenster('antwoord')}
            >
              <span>{t('Відповідь', 'Antwoord')}</span>
            </button>
          )}
        </div>
      </div>

      <div className={`${mobielKopOpen ? 'mail-groep-venster-boven' : 'mail-groep-venster-boven is-mobiel-ingeklapt'}${metaOpen ? '' : ' is-meta-ingeklapt'}`}>
        <div className="mail-groep-boven-actierij">
          <button
            type="button"
            className="mail-groep-meta-toggle"
            aria-expanded={metaOpen}
            onClick={() => setMetaOpen((v) => !v)}
          >
            <Settings2 size={13} aria-hidden="true" />
            <GroepIcoonWeergave icoon={icoon} kleur={kleur} eigenLogos={werkruimteStaat.eigenLogos} maat={14} taal={taal} />
            <span className="mail-groep-meta-toggle-tekst">
              {metaOpen
                ? t('Сховати назву, значок і колір', 'Naam, pictogram en kleur verbergen')
                : `${naam.trim() || t('Назва, значок і колір', 'Naam, pictogram en kleur')}`}
            </span>
            {metaOpen ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
          </button>
          <div className="mail-groep-meta-rechts">
            {(conceptHersteld || conceptGewijzigd) && (
              <span className="mail-groep-concept-pil" title={t('Зміни автоматично зберігаються локально на випадок оновлення сторінки', 'Wijzigingen worden lokaal bewaard')}>
                <span>{conceptHersteld ? t('Чернетку відновлено', 'Concept hersteld') : t('Чернетка збережена', 'Concept bewaard')}</span>
                <button
                  type="button"
                  className="mail-groep-concept-reset"
                  title={t('Очистити незбережену чернетку', 'Concept wissen')}
                  onClick={wisConceptEnHerstel}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>{t('Скинути', 'Wissen')}</span>
                </button>
              </span>
            )}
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
        </div>

        <button
          type="button"
          className="mail-groep-mobiel-kop-wissel"
          aria-expanded={mobielKopOpen}
          onClick={() => setMobielKopOpen((v) => !v)}
        >
          <span className="mail-groep-mobiel-kop-samenvatting">
            <GroepIcoonWeergave icoon={icoon} kleur={kleur} eigenLogos={werkruimteStaat.eigenLogos} maat={15} taal={taal} />
            <strong>{naam.trim() || t('Назва та параметри групи', 'Groepsnaam en instellingen')}</strong>
            {geschatteMatches !== null && <em>{geschatteMatches}</em>}
          </span>
          <span className="mail-groep-mobiel-kop-knop">
            <span>{mobielKopOpen ? t('Згорнути поля', 'Inklappen') : t('Налаштувати поля', 'Velden')}</span>
            {mobielKopOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </span>
        </button>

        {metaOpen && (
          <>
            <div className="mail-groep-kop-strook">
              <div className="mail-groep-veld mail-groep-naam-veld">
                <span>{t('Назва групи й значок', 'Groepsnaam & pictogram')}</span>
                <div className="mail-groep-naam-rij">
                  <div className="mail-groep-emoji-wrap">
                    <button
                      type="button"
                      className={emojiOpen ? 'mail-groep-emoji-knop active' : 'mail-groep-emoji-knop'}
                      title={t('Обрати значок або власний логотип', 'Pictogram of eigen logo kiezen')}
                      aria-label={t('Обрати значок або власний логотип', 'Pictogram of eigen logo kiezen')}
                      aria-expanded={emojiOpen}
                      onClick={() => setEmojiOpen((v) => !v)}
                    >
                      {icoon ? (
                        <GroepIcoonWeergave icoon={icoon} kleur={kleur} eigenLogos={werkruimteStaat.eigenLogos} maat={18} taal={taal} toonStipAlsLeeg={false} />
                      ) : (
                        <span className="mail-groep-icoon-leeg-teken" title={t('Без значка', 'Geen')}>Ø</span>
                      )}
                    </button>
                    {emojiOpen && (
                      <div className="mail-groep-emoji-popover is-breed" role="dialog" aria-label={t('Вибір значка або логотипу', 'Pictogram kiezen')}>
                        <MailGroepIcoonKiezer
                          taal={taal}
                          icoon={icoon}
                          kleur={kleur}
                          recenteIconen={werkruimteStaat.recenteIconen}
                          populaireIconen={werkruimteStaat.populaireIconen}
                          eigenLogos={werkruimteStaat.eigenLogos}
                          compact
                          opKies={(nieuwIcoon) => {
                            setIcoon(nieuwIcoon);
                            if (nieuwIcoon) mailGroepenWerkruimteBeheer.registreerIcoonGebruik(nieuwIcoon);
                            setEmojiOpen(false);
                          }}
                          opUploadEigenLogo={(logo) => mailGroepenWerkruimteBeheer.voegEigenLogoToe(logo)}
                        />
                      </div>
                    )}
                  </div>
                  <input
                    type="text"
                    value={naam}
                    maxLength={120}
                    placeholder={t('Напр., Дилери або Важливі проєкти', 'Bijv., Dealers of Belangrijke projecten')}
                    onChange={(e) => setNaam(e.target.value)}
                  />
                </div>
              </div>

              <div className="mail-groep-veld">
                <span className="mail-groep-veld-kop-met-bel">
                  <span>{t('Вкласти в іншу групу', 'Nesten onder groep')}</span>
                  <span
                    className={uitlegOpen ? 'mail-uitleg-bel is-open' : 'mail-uitleg-bel'}
                    onMouseLeave={() => setUitlegOpen(false)}
                  >
                    <button
                      type="button"
                      className="mail-uitleg-teken"
                      aria-label={t('Пояснення вкладення групи', 'Uitleg over groepen nesten')}
                      aria-expanded={uitlegOpen}
                      onClick={() => setUitlegOpen((v) => !v)}
                    >
                      i
                    </button>
                    <span role="tooltip" className="mail-uitleg-wolk">
                      {t(
                        'Якщо обрати групу тут, поточна стане її підгрупою і показуватиметься всередині неї — наприклад: «Страхування авто» → «Peugeot 2008». Листи залишаються у спільній структурі без дублювання.',
                        'Als u hier een groep kiest, wordt deze groep eronder genest als subgroep — bijv. ‘Autoverzekering’ → ‘Peugeot 2008’. Berichten blijven netjes gekoppeld.',
                      )}
                    </span>
                  </span>
                </span>
                <KeuzeMenu
                  breed
                  ariaLabel={t('Вкласти в іншу групу', 'Nesten onder groep')}
                  value={ouderGroepId}
                  onChange={(val) => setOuderGroepId(val)}
                  options={[
                    { value: '', label: t('Самостійна група (верхній рівень)', 'Zelfstandige groep (bovenste niveau)') },
                    ...mogelijkeOuders.map((cand) => ({
                      value: cand.id,
                      label: `${cand.icoon && !cand.icoon.startsWith('eigen:') ? `${cand.icoon} ` : ''}${cand.naam}`,
                    })),
                  ]}
                />
              </div>
            </div>

            <div className="mail-groep-meta-rij">
              <MailGroepKleurKiezer
                taal={taal}
                kleur={kleur}
                recenteKleuren={werkruimteStaat.recenteKleuren}
                opKies={(c) => {
                  setKleur(c);
                  mailGroepenWerkruimteBeheer.registreerKleurGebruik(c);
                }}
              />
            </div>
          </>
        )}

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
            aria-selected={tab === 'onderwerpen'}
            className={tab === 'onderwerpen' ? 'active' : ''}
            onClick={() => setTab('onderwerpen')}
          >
            <MessageSquareText size={14} aria-hidden="true" />
            <span>{t('Теми', 'Onderwerpen')}</span>
            {gekozenOnderwerpen.length > 0 && <em>{gekozenOnderwerpen.length}</em>}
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
      </div>

      <div className="mail-groep-venster-scroll">
        <div className="mail-groep-venster-inhoud">
          {tab === 'mappen' && (
            <div className="mail-groep-tab-paneel" role="tabpanel">
              <div className="mail-groep-veld">
                <span>{t('Оберіть теки та ознаки зі списку', 'Kies mappen en kenmerken direct uit de lijst')}</span>
                <div className="mail-groep-keuze-raster">
                  {MAIL_GROEP_MAP_BRONNEN.map((src) => {
                    const aan = gekozenMappen.has(src.id);
                    return (
                      <label key={src.id} className={aan ? 'mail-groep-keuze-kaart active' : 'mail-groep-keuze-kaart'}>
                        <input type="checkbox" checked={aan} onChange={() => toggleMap(src.id)} />
                        <Inbox size={14} aria-hidden="true" />
                        <span className="mail-selecteerbare-tekst">{nl ? src.labelNl : src.labelUk}</span>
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
                          <Merk merk={k.merk} naam={k.dienstNaam} maat={16} vorm="rond" />
                          <span className="mail-groep-keuze-tekst mail-selecteerbare-tekst">{k.email}</span>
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
                          <span className="mail-selecteerbare-tekst">{lbl.naam}</span>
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
                  placeholder={t(
                    'Пошук серед листування або вставте нову e-mail адресу (Enter — додати)…',
                    'Zoek in correspondenten of plak een nieuw e-mailadres (Enter om toe te voegen)…',
                  )}
                  onChange={(e) => setAfzenderZoek(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && kandidaatAdressenUitZoek.length) {
                      e.preventDefault();
                      voegAfzendersToe(kandidaatAdressenUitZoek);
                    }
                  }}
                />
              </div>

              {kandidaatAdressenUitZoek.length > 0 && (
                <button
                  type="button"
                  className="mail-groep-voorstel-knop"
                  onClick={() => voegAfzendersToe(kandidaatAdressenUitZoek)}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>
                    {t(
                      `Додати ${kandidaatAdressenUitZoek.length === 1 ? 'адресу' : 'адреси'} «${kandidaatAdressenUitZoek.join(', ')}» до групи`,
                      `${kandidaatAdressenUitZoek.length === 1 ? 'Adres' : 'Adressen'} ‘${kandidaatAdressenUitZoek.join(', ')}’ toevoegen`,
                    )}
                  </span>
                </button>
              )}

              {gekozenAfzenders.size > 0 && (
                <div className="mail-sjabloon-chips">
                  {[...gekozenAfzenders].map((em) => (
                    <div key={`afz-chip:${em}`} className="mail-uitsluit-chip">
                      <span className="mail-selecteerbare-tekst">{em}</span>
                      <button
                        type="button"
                        className="mail-uitsluit-chip-wis"
                        aria-label={t('Прибрати відправника', 'Afzender verwijderen')}
                        onClick={() => toggleAfzenderInGroep(em)}
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mail-groep-afzenders-lijst">
                {afzenderOverzicht.slice(0, 60).map((item) => {
                  const aan = gekozenAfzenders.has(item.email);
                  return (
                    <div key={item.email} className={aan ? 'mail-groep-afzender-rij active' : 'mail-groep-afzender-rij'}>
                      <span
                        className="mail-rij-sleep-greep"
                        draggable
                        title={t('Перетягніть відправника у вікно іншої групи', 'Sleep afzender naar een andere groep')}
                        aria-label={t('Перетягнути відправника', 'Afzender slepen')}
                        onDragStart={(e) => {
                          const matchIds = bronBerichten
                            .filter((b) => mailAdressenUitTekst(b.van).includes(item.email))
                            .map((b) => b.id);
                          zetMailSleepGegevens(e.dataTransfer, {
                            soort: 'berichten',
                            berichtIds: matchIds.length ? matchIds : [item.email],
                            onderwerpen: [item.naam],
                            afzenders: [item.email],
                            bronGroepId: groep?.id || '',
                            bronGroepNaam: naam || groep?.naam,
                          }, e.currentTarget);
                        }}
                        onDragEnd={() => mailGroepenWerkruimteBeheer.zetActieveSleep(null)}
                      >
                        <GripVertical size={13} aria-hidden="true" />
                      </span>
                      <input
                        type="checkbox"
                        checked={aan}
                        aria-label={`${item.naam} <${item.email}>`}
                        onChange={() => toggleAfzenderInGroep(item.email)}
                      />
                      <Merk merk={item.merk} naam={item.naam} maat={16} vorm="rond" />
                      <div className="mail-groep-afzender-meta mail-selecteerbare-tekst">
                        <strong>{item.naam}</strong>
                        <small>&lt;{item.email}&gt;</small>
                      </div>
                      {item.aantal > 0 && <em className="mail-groep-teller">{item.aantal}</em>}
                      <button
                        type="button"
                        className="mail-groep-vastgezet-knop"
                        title={afzenderGekopieerd === item.email ? t('Адресу скопійовано', 'Gekopieerd') : t(`Копіювати ${item.email}`, `${item.email} kopiëren`)}
                        aria-label={t(`Копіювати ${item.email}`, `${item.email} kopiëren`)}
                        onClick={() => {
                          void schrijfSysteemKlembord(item.email).then((ok) => {
                            if (ok) {
                              setAfzenderGekopieerd(item.email);
                              window.setTimeout(() => setAfzenderGekopieerd(''), 1500);
                            }
                          });
                        }}
                      >
                        {afzenderGekopieerd === item.email ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                      </button>
                    </div>
                  );
                })}
                {!afzenderOverzicht.length && (
                  <p className="mail-regel-leeg-hint">
                    {t(
                      'Не знайдено у завантажених листах — просто введіть або вставте будь-яку e-mail адресу в поле пошуку вище й натисніть Enter.',
                      'Niet gevonden in geladen berichten — typ of plak hierboven een e-mailadres en druk op Enter.',
                    )}
                  </p>
                )}
              </div>
            </div>
          )}

          {tab === 'onderwerpen' && (
            <div className="mail-groep-tab-paneel" role="tabpanel">
              <div className="mail-groep-zoek-rij">
                <Search size={14} aria-hidden="true" />
                <input
                  type="search"
                  value={onderwerpZoek}
                  placeholder={t(
                    'Оберіть тему зі списку або введіть ключову тему (Enter — додати)…',
                    'Kies een onderwerp uit de lijst of typ een nieuw onderwerp (Enter)…',
                  )}
                  onChange={(e) => setOnderwerpZoek(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && handmatigOnderwerpTekst) {
                      e.preventDefault();
                      voegHandmatigOnderwerpToe();
                    }
                  }}
                />
              </div>

              {handmatigOnderwerpTekst && !handmatigOnderwerpBestaat && (
                <button
                  type="button"
                  className="mail-groep-voorstel-knop"
                  onClick={voegHandmatigOnderwerpToe}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>
                    {t(
                      `Додати тему або ключову фразу «${handmatigOnderwerpTekst}» до групи`,
                      `Onderwerp ‘${handmatigOnderwerpTekst}’ toevoegen aan groep`,
                    )}
                  </span>
                </button>
              )}

              {gekozenOnderwerpen.length > 0 && (
                <div className="mail-sjabloon-chips">
                  {gekozenOnderwerpen.map((ond) => (
                    <div key={`ond-chip:${ond}`} className="mail-uitsluit-chip">
                      <span className="mail-selecteerbare-tekst">{ond}</span>
                      <button
                        type="button"
                        className="mail-uitsluit-chip-wis"
                        aria-label={t('Прибрати тему', 'Onderwerp verwijderen')}
                        onClick={() => toggleOnderwerpInGroep(ond)}
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mail-groep-afzenders-lijst">
                {onderwerpOverzicht.slice(0, 60).map((item) => {
                  const aan = gekozenOnderwerpSet.has(item.kernL);
                  return (
                    <label key={item.kernL} className={aan ? 'mail-groep-afzender-rij active' : 'mail-groep-afzender-rij'}>
                      <span
                        className="mail-rij-sleep-greep"
                        draggable
                        title={t('Перетягніть тему у вікно іншої групи', 'Sleep onderwerp naar een andere groep')}
                        aria-label={t('Перетягнути тему', 'Onderwerp slepen')}
                        onClick={(e) => e.preventDefault()}
                        onDragStart={(e) => {
                          const matchIds = bronBerichten
                            .filter((b) => normaliseerOnderwerpKern(b.onderwerp || '').toLowerCase() === item.kernL)
                            .map((b) => b.id);
                          zetMailSleepGegevens(e.dataTransfer, {
                            soort: 'berichten',
                            berichtIds: matchIds.length ? matchIds : [item.kern],
                            onderwerpen: [item.kern],
                            onderwerpenPatronen: [item.kern],
                            bronGroepId: groep?.id || '',
                            bronGroepNaam: naam || groep?.naam,
                          }, e.currentTarget);
                        }}
                        onDragEnd={() => mailGroepenWerkruimteBeheer.zetActieveSleep(null)}
                      >
                        <GripVertical size={13} aria-hidden="true" />
                      </span>
                      <input type="checkbox" checked={aan} onChange={() => toggleOnderwerpInGroep(item.kern)} />
                      <Merk merk={item.merk} naam={item.kern} maat={16} vorm="rond" />
                      <span className="mail-groep-afzender-meta mail-selecteerbare-tekst">
                        <strong>{item.kern}</strong>
                        {item.vanVoorbeeld && <small>{item.vanVoorbeeld}</small>}
                      </span>
                      {item.aantal > 0 && <em className="mail-groep-teller">{item.aantal}</em>}
                    </label>
                  );
                })}
                {!onderwerpOverzicht.length && (
                  <p className="mail-regel-leeg-hint">
                    {t(
                      'Немає збігів серед завантажених тем — введіть будь-яку тему вище, і всі відповіді з «Re: / Fwd:» збиратимуться автоматично.',
                      'Geen onderwerpen gevonden — typ hierboven een onderwerp; antwoorden met Re:/Fwd: worden automatisch meegegroepeerd.',
                    )}
                  </p>
                )}
              </div>
            </div>
          )}

          {tab === 'berichten' && (
            <div className="mail-groep-tab-paneel" role="tabpanel">
              <div className={sleepOver ? 'mail-groep-sleepzone is-over' : 'mail-groep-sleepzone'}>
                <Mail size={16} aria-hidden="true" />
                <span className="mail-selecteerbare-tekst">
                  {t(
                    'Перетягніть лист (за ручку ⠿ або аватар) зі списку пошти чи іншого вікна групи прямо у це вікно. Текст праворуч можна вільно виділяти й копіювати.',
                    'Sleep een bericht (via handvat ⠿ of avatar) uit de maillijst of een ander venster overal naar dit venster. Alle tekst blijft vrij selecteerbaar.',
                  )}
                </span>
              </div>

              {voorafAantal > 0 && voorafAfzendersKandidaten.length > 0 && (
                <div className="mail-groep-vooraf-balk">
                  <span className="mail-selecteerbare-tekst">
                    {t(
                      `Додано ${voorafAantal} вибраних листів до нової групи`,
                      `${voorafAantal} geselecteerde berichten aan nieuwe groep toegevoegd`,
                    )}
                  </span>
                  <button
                    type="button"
                    className="mail-groep-actie"
                    onClick={() => voegAfzendersToe(voorafAfzendersKandidaten)}
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>
                      {t(
                        `Також включити всіх їхніх відправників (${voorafAfzendersKandidaten.length})`,
                        `Ook al hun afzenders toevoegen (${voorafAfzendersKandidaten.length})`,
                      )}
                    </span>
                  </button>
                </div>
              )}

              {(gekozenBerichten.length > 0 || gekozenDraden.length > 0) && (
                <div className="mail-groep-veld">
                  <div className="mail-groep-vastgezet-kop">
                    <span>
                      {t(
                        `Закріплені вручну листи й гілки (${gekozenBerichten.length + gekozenDraden.length})`,
                        `Handmatig vastgezette berichten & gesprekken (${gekozenBerichten.length + gekozenDraden.length})`,
                      )}
                    </span>
                    <div className="mail-groep-vastgezet-actie-knoppen">
                      <details className="mail-kopieer-menu">
                        <summary className="mail-groep-actie">
                          <Copy size={13} aria-hidden="true" />
                          <span>
                            {gekopieerdTekst ||
                              (geselecteerdePinIds.length > 0
                                ? t(`Копіювати вибрані листи (${geselecteerdePinIds.length})`, `Geselecteerde kopiëren (${geselecteerdePinIds.length})`)
                                : t(`Копіювати зі списку (${gefilterdePinBerichten.length})`, `Uit lijst kopiëren (${gefilterdePinBerichten.length})`))}
                          </span>
                          <ChevronDown size={12} aria-hidden="true" />
                        </summary>
                        <div className="mail-kopieer-popover" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                              kopieerMetModus('klembord');
                            }}
                          >
                            {t('Листи в буфер для вставки в іншу групу (Ctrl+V)', 'Berichten kopiëren om in andere groep te plakken (Ctrl+V)')}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                              kopieerMetModus('tekst');
                            }}
                          >
                            {t('Список: тема, відправник і дата', 'Lijst: onderwerp, afzender en datum')}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                              kopieerMetModus('adressen');
                            }}
                          >
                            {t('Лише e-mail адреси відправників', 'Alleen e-mailadressen van afzenders')}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                              kopieerMetModus('onderwerpen');
                            }}
                          >
                            {t('Лише теми листів', 'Alleen onderwerpen van berichten')}
                          </button>
                        </div>
                      </details>
                      {geselecteerdePinIds.length > 0 && (
                        <>
                          <button
                            type="button"
                            className="mail-rij-plaats-hier"
                            title={t('Закріпити вибрані листи для перенесення зверху (зручно на смартфоні)', 'Geselecteerde berichten vastpinnen om bovenin te verplaatsen')}
                            onClick={() => {
                              const mMap: Record<string, MailVastgezetBerichtMeta> = {};
                              for (const bid of geselecteerdePinIds) {
                                const bm = berichtMetaPerId.get(bid);
                                if (bm) mMap[bid] = bm;
                              }
                              mailGroepenWerkruimteBeheer.zetVastgehoudenSleep({
                                soort: 'berichten',
                                berichtIds: [...geselecteerdePinIds],
                                onderwerpen: geselecteerdePinIds.map((bid) => berichtMetaPerId.get(bid)?.onderwerp || bid),
                                ...(Object.keys(mMap).length ? { berichtenMeta: mMap } : {}),
                                bronGroepId: groep?.id || '',
                                bronGroepNaam: naam || groep?.naam,
                                label: `${geselecteerdePinIds.length} ${t('лист(ів)', 'bericht(en)')}`,
                                vastgehoudenOp: Date.now(),
                              });
                            }}
                          >
                            ✋ {t('Перенести', 'Verplaatsen')} ({geselecteerdePinIds.length})
                          </button>
                          <button
                            type="button"
                            className="mail-groep-actie is-waarschuwing"
                            onClick={() => verwijderPinBerichten(geselecteerdePinIds)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                            <span>{t(`Прибрати (${geselecteerdePinIds.length})`, `Verwijderen (${geselecteerdePinIds.length})`)}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {gekozenBerichten.length > 0 && (
                    <>
                      <div className="mail-groep-vastgezet-hulprij">
                        <button
                          type="button"
                          className={allesGefilterdePin ? 'mail-wv-sel-pil active' : 'mail-wv-sel-pil'}
                          aria-pressed={allesGefilterdePin}
                          onClick={() =>
                            setGeselecteerdePinIds(allesGefilterdePin ? [] : gefilterdePinBerichten)
                          }
                        >
                          {allesGefilterdePin ? <X size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}
                          <span>
                            {deelsGefilterdePin
                              ? `${geselecteerdeZichtbarePin.length}/${gefilterdePinBerichten.length}`
                              : t('Усі', 'Alles')}
                          </span>
                        </button>
                        <div className="mail-groep-zoek-rij">
                          <Search size={14} aria-hidden="true" />
                          <input
                            type="search"
                            value={berichtZoek}
                            placeholder={t('Пошук серед закріплених за темою чи відправником…', 'Zoek vastgezette op onderwerp of afzender…')}
                            onChange={(e) => setBerichtZoek(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="mail-groep-vastgezet-lijst">
                        {gefilterdePinBerichten.map((id) => {
                          const meta = berichtMetaPerId.get(id);
                          const bekende = berichtPerId.get(id);
                          const gekozen = geselecteerdePinIds.includes(id);
                          const laadtNu = metaLadenIds.has(id);
                          const datum = korteDatumLabel(meta?.ontvangenOp, nl);
                          const onderwerpTekst = meta?.onderwerp
                            ? meta.onderwerp
                            : laadtNu
                              ? t('Завантаження теми листа…', 'Onderwerp laden…')
                              : t('Лист поза поточним знімком скриньки', 'Bericht buiten huidige snapshot');
                          const afzenderTekst = meta?.van
                            ? meta.van
                            : laadtNu
                              ? t('Отримуємо ім’я та адресу…', 'Afzender ophalen…')
                              : `#${id.slice(0, 12)}`;
                          const vastgehoudenPin = werkruimteStaat.vastgehoudenSleep;
                          const isSleepBronPin = Boolean(
                            werkruimteStaat.actieveSleep?.berichtIds.includes(id)
                            || vastgehoudenPin?.berichtIds.includes(id),
                          );
                          const kanPlaatsenOpPin = Boolean(
                            vastgehoudenPin
                            && !(
                              vastgehoudenPin.soort === 'berichten'
                              && vastgehoudenPin.berichtIds.length === 1
                              && vastgehoudenPin.berichtIds[0] === id
                            ),
                          );
                          return (
                            <div
                              key={`inb:${id}`}
                              data-mail-drop-bericht={id}
                              data-mail-drop-onderwerp={onderwerpTekst}
                              className={[
                                'mail-groep-vastgezet-rij',
                                gekozen ? 'is-geselecteerd' : '',
                                isSleepBronPin ? 'is-sleep-bron' : '',
                                sleepOverPinId === id ? 'is-sleep-doel' : '',
                              ].filter(Boolean).join(' ')}
                              onClick={(e) => {
                                const el = e.target as HTMLElement;
                                if (e.defaultPrevented || el.closest('button,a,input,label,summary,.mail-rij-sleep-greep,.mail-rij-avatar-greep')) return;
                                if ((getSelection()?.toString() || '').trim().length > 1) return;
                                if (bekende && opOpenBericht) opOpenBericht(bekende);
                              }}
                              onPointerDown={(e) => {
                                if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                                const doelEl = e.target as HTMLElement | null;
                                if (doelEl?.closest('button,input,label,a,summary,details,.mail-rij-sleep-greep')) return;
                                const batchIds = gekozen && geselecteerdePinIds.length > 1 ? geselecteerdePinIds : [id];
                                const mMap: Record<string, MailVastgezetBerichtMeta> = {};
                                for (const bid of batchIds) {
                                  const bm = berichtMetaPerId.get(bid);
                                  if (bm) mMap[bid] = bm;
                                }
                                startAanraakRijHoldSleep(e, {
                                  label: batchIds.length > 1
                                    ? t(`${batchIds.length} закріплених листів`, `${batchIds.length} vastgezette berichten`)
                                    : onderwerpTekst,
                                  payload: () => ({
                                    soort: 'berichten',
                                    berichtIds: batchIds,
                                    onderwerpen: batchIds.map((bid) => berichtMetaPerId.get(bid)?.onderwerp || bid),
                                    ...(Object.keys(mMap).length ? { berichtenMeta: mMap } : {}),
                                    bronGroepId: groep?.id || '',
                                    bronGroepNaam: naam || groep?.naam,
                                  }),
                                });
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                const zone = bepaalRijDropZone(rect, e.clientY);
                                if (zone === 'boven' || zone === 'onder') {
                                  setSleepOverPinId('');
                                  toonInvoegLijn(
                                    rect.left,
                                    rect.width,
                                    zone === 'boven' ? rect.top - 2 : rect.bottom + 1,
                                    t('↕ Вставити тут', '↕ Hier invoegen'),
                                  );
                                } else {
                                  verbergInvoegLijn();
                                  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                                  if (sleepOverPinId !== id) setSleepOverPinId(id);
                                }
                              }}
                              onDragLeave={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                  verbergInvoegLijn();
                                  if (sleepOverPinId === id) setSleepOverPinId('');
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                const zone = bepaalRijDropZone(rect, e.clientY);
                                verbergInvoegLijn();
                                setSleepOverPinId('');
                                mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                                const payload = leesMailSleepGegevens(e.dataTransfer);
                                if (!payload?.berichtIds.length) return;
                                if (payload.soort === 'berichten' && payload.berichtIds.length === 1 && payload.berichtIds[0] === id) return;
                                if ((zone === 'boven' || zone === 'onder') && payload.soort === 'berichten') {
                                  voegBerichtenPinOpPositie(payload.berichtIds, payload.berichtenMeta, id, zone);
                                  return;
                                }
                                mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'bericht', doelBerichtId: id, doelGroepId: groep?.id });
                              }}
                            >
                              <button
                                type="button"
                                className={gekozen ? 'mail-rij-avatar-greep is-geselecteerd' : 'mail-rij-avatar-greep'}
                                style={{ backgroundColor: gekozen ? undefined : pinAvatarKleur(afzenderTekst) }}
                                aria-pressed={gekozen}
                                aria-label={onderwerpTekst}
                                title={t('Натисніть — обрати; утримайте або потягніть — перенести', 'Klik: selecteren; houd vast of sleep: verplaatsen')}
                                draggable
                                data-mail-avatar-greep="1"
                                onPointerDown={(e) => {
                                  const batchIds = gekozen && geselecteerdePinIds.length > 1 ? geselecteerdePinIds : [id];
                                  const mMap: Record<string, MailVastgezetBerichtMeta> = {};
                                  for (const bid of batchIds) {
                                    const bm = berichtMetaPerId.get(bid);
                                    if (bm) mMap[bid] = bm;
                                  }
                                  startAvatarHoldSleep(e, {
                                    label: batchIds.length > 1
                                      ? t(`${batchIds.length} закріплених листів`, `${batchIds.length} vastgezette berichten`)
                                      : onderwerpTekst,
                                    payload: () => ({
                                      soort: 'berichten',
                                      berichtIds: batchIds,
                                      onderwerpen: batchIds.map((bid) => berichtMetaPerId.get(bid)?.onderwerp || bid),
                                      ...(Object.keys(mMap).length ? { berichtenMeta: mMap } : {}),
                                      bronGroepId: groep?.id || '',
                                      bronGroepNaam: naam || groep?.naam,
                                    }),
                                  });
                                }}
                                onDragStart={(e) => {
                                  markeerAvatarGreep(e.currentTarget, true);
                                  const rij = e.currentTarget.closest('.mail-groep-vastgezet-rij');
                                  if (rij && e.dataTransfer?.setDragImage) e.dataTransfer.setDragImage(rij, 24, 18);
                                  const batchIds = gekozen && geselecteerdePinIds.length > 1 ? geselecteerdePinIds : [id];
                                  const mMap: Record<string, MailVastgezetBerichtMeta> = {};
                                  for (const bid of batchIds) {
                                    const bm = berichtMetaPerId.get(bid);
                                    if (bm) mMap[bid] = bm;
                                  }
                                  zetMailSleepGegevens(e.dataTransfer, {
                                    soort: 'berichten',
                                    berichtIds: batchIds,
                                    onderwerpen: batchIds.map((bid) => berichtMetaPerId.get(bid)?.onderwerp || bid),
                                    ...(Object.keys(mMap).length ? { berichtenMeta: mMap } : {}),
                                    bronGroepId: groep?.id || '',
                                    bronGroepNaam: naam || groep?.naam,
                                  }, e.currentTarget);
                                }}
                                onDragEnd={(e) => {
                                  markeerAvatarGreep(e.currentTarget, false);
                                  verbergInvoegLijn();
                                  mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                                }}
                                onClick={() =>
                                  setGeselecteerdePinIds((prev) =>
                                    prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                                  )
                                }
                              >
                                {gekozen ? <Check size={15} aria-hidden="true" /> : <span>{pinInitialen(afzenderTekst)}</span>}
                                <span className="mail-rij-avatar-merk" aria-hidden="true">
                                  <Merk merk={meta?.merk || 'gmail'} naam={meta?.accountAdres || meta?.van || ''} maat={13} vorm="rond" />
                                </span>
                                <span className="mail-avatar-greep-laag" aria-hidden="true">
                                  <GripVertical size={15} aria-hidden="true" />
                                </span>
                              </button>
                              <div className="mail-groep-vastgezet-tekst mail-selecteerbare-tekst">
                                <strong>{onderwerpTekst}</strong>
                                <small>
                                  {afzenderTekst}
                                  {datum ? ` · ${datum}` : ''}
                                </small>
                              </div>
                              {kanPlaatsenOpPin && (
                                <button
                                  type="button"
                                  className="mail-rij-plaats-hier"
                                  title={t('Нанести утримувані листи на цей лист', 'Vastgehouden berichten op dit bericht plaatsen')}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    mailGroepenWerkruimteBeheer.plaatsVastgehoudenOpDoel({
                                      soort: 'bericht',
                                      doelBerichtId: id,
                                    });
                                  }}
                                >
                                  ⊕ {t('Нанести сюди', 'Hier plaatsen')}
                                </button>
                              )}
                              <div className="mail-groep-vastgezet-acties">
                                {bekende && opOpenBericht && (
                                  <button
                                    type="button"
                                    className="mail-groep-vastgezet-knop"
                                    title={t('Відкрити лист', 'Bericht openen')}
                                    aria-label={t('Відкрити лист', 'Bericht openen')}
                                    onClick={() => opOpenBericht(bekende)}
                                  >
                                    <ExternalLink size={13} aria-hidden="true" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="mail-groep-vastgezet-knop is-verwijder"
                                  title={t('Відкріпити лист із групи', 'Bericht losmaken uit groep')}
                                  aria-label={t('Відкріпити лист із групи', 'Bericht losmaken uit groep')}
                                  onClick={() => verwijderPinBericht(id)}
                                >
                                  <X size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {!gefilterdePinBerichten.length && (
                          <p className="mail-regel-leeg-hint">
                            {t('За цим фільтром серед закріплених листів нічого не знайдено.', 'Geen vastgezette berichten gevonden voor deze zoekopdracht.')}
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  {gekozenDraden.length > 0 && (
                    <div className="mail-sjabloon-chips">
                      {gekozenDraden.map((id) => (
                        <div key={`ind:${id}`} className="mail-uitsluit-chip">
                          <span className="mail-selecteerbare-tekst">{t('Гілка', 'Gesprek')}: {id.slice(0, 14)}</span>
                          <button
                            type="button"
                            className="mail-uitsluit-chip-wis"
                            aria-label={t('Видалити гілку', 'Gesprek verwijderen')}
                            onClick={() => verwijderPinDraad(id)}
                          >
                            <X size={12} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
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
                      <div key={`a:${a}`} className="mail-uitsluit-chip">
                        <span className="mail-selecteerbare-tekst">{a}</span>
                        <button
                          type="button"
                          className="mail-uitsluit-chip-wis"
                          aria-label={t('Прибрати виняток', 'Uitzondering verwijderen')}
                          onClick={() => setUitgesloten({ ...uitgesloten, afzenders: uitgesloten.afzenders.filter((x) => x !== a) })}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {uitgesloten.draden.map((d) => (
                      <div key={`d:${d}`} className="mail-uitsluit-chip">
                        <span className="mail-selecteerbare-tekst">{t('Гілка', 'Gesprek')}: {d.slice(0, 14)}</span>
                        <button
                          type="button"
                          className="mail-uitsluit-chip-wis"
                          aria-label={t('Прибрати виняток', 'Uitzondering verwijderen')}
                          onClick={() => setUitgesloten({ ...uitgesloten, draden: uitgesloten.draden.filter((x) => x !== d) })}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {uitgesloten.berichten.map((m) => (
                      <div key={`m:${m}`} className="mail-uitsluit-chip">
                        <span className="mail-selecteerbare-tekst">
                          {berichtMetaPerId.get(m)?.onderwerp || `${t('Лист', 'Bericht')}: ${m.slice(0, 14)}`}
                        </span>
                        <button
                          type="button"
                          className="mail-uitsluit-chip-wis"
                          aria-label={t('Прибрати виняток', 'Uitzondering verwijderen')}
                          onClick={() => setUitgesloten({ ...uitgesloten, berichten: uitgesloten.berichten.filter((x) => x !== m) })}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'regels' && (
            <div className="mail-groep-tab-paneel" role="tabpanel">
              <div className="mail-groep-veld-grid">
                <div className="mail-groep-veld">
                  <span>{t('Типовий спосіб групової відповіді', 'Standaard antwoordmodus')}</span>
                  <KeuzeMenu
                    breed
                    ariaLabel={t('Типовий спосіб групової відповіді', 'Standaard antwoordmodus')}
                    value={standaardModus}
                    onChange={(val) => setStandaardModus(val as MailVerzendingModus)}
                    options={[
                      { value: 'verborgen_bcc', label: t('Прихована копія (Bcc — без розкриття адрес)', 'Verborgen kopie (Bcc — privé)') },
                      { value: 'persoonlijk_1op1', label: t('Персонально 1-на-1 (окремий лист кожному)', 'Persoonlijk 1-op-1 (apart bericht)') },
                      { value: 'open_cc', label: t('Відкрито (Cc, до 50 адрес)', 'Open Cc (tot 50 adressen)') },
                    ]}
                  />
                </div>

                <div className="mail-groep-veld">
                  <span>{t('Типовий канал відправника', 'Standaard afzendkanaal')}</span>
                  <KeuzeMenu
                    breed
                    ariaLabel={t('Типовий канал відправника', 'Standaard afzendkanaal')}
                    value={standaardKanaal}
                    onChange={(val) => setStandaardKanaal(val)}
                    options={[
                      { value: '', label: t('Автоматично за каналом листа (жодних підмін)', 'Automatisch per kanaal van bericht (geen wissel)') },
                      ...kanalen.filter((k) => k.status === 'verbonden').map((k) => ({
                        value: k.sleutel,
                        label: `${k.email} (${k.dienstNaam})`,
                      })),
                    ]}
                  />
                </div>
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
      </div>

      <div className="mail-groep-venster-voet">
        <div>
          {groep?.id ? (
            <button type="button" className="mail-groep-actie is-waarschuwing" disabled={bezig} onClick={() => void verwijderGroep()}>
              <Trash2 size={14} aria-hidden="true" />
              <span>{t('Розгрупувати', 'Groep ontbinden')}</span>
            </button>
          ) : (conceptGewijzigd || conceptHersteld) ? (
            <button type="button" className="mail-groep-actie" disabled={bezig} onClick={wisConceptEnHerstel}>
              <RotateCcw size={13} aria-hidden="true" />
              <span>{t('Скинути чернетку', 'Concept wissen')}</span>
            </button>
          ) : null}
        </div>
        <div className="mail-groepen-kop-acties">
          <button type="button" className="mail-groep-actie" disabled={bezig} onClick={opSluiten}>
            {t('Закрити', 'Sluiten')}
          </button>
          <button type="button" className="mail-groep-actie-primair" disabled={bezig} onClick={() => void opslaan()}>
            {bezig ? t('Збереження…', 'Opslaan…') : t('Зберегти групу', 'Groep opslaan')}
          </button>
        </div>
      </div>
      <MailGroepContextMenu menu={ctxMenu} opSluit={() => setCtxMenu(null)} />
    </Venster>
  );
}
