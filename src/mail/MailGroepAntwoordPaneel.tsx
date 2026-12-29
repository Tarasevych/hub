// Гнучкий редактор групової/комбінованої/персональної відповіді з урахуванням лімітів провайдерів, без підмін та зі згортанням (MAILGROEP-002).
// Підтримує кошик відповіді (antwoordMandje), згортальні акордеони груп/підгруп, комбінований вибір отримувачів з різних груп і окремих листів,
// дедуплікацію email, українські ролі (Кому / Копія / Приховано), drop-зону data-mail-drop-antwoord та (i) підказку відключеного каналу.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronRight,
  Copy,
  Eye,
  Info,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import AfzenderFoto from '../afzenders/AfzenderFoto';
import Merk from '../merk/Merk';
import {
  MailOntvangerChip,
  MailOntvangerChipsRij,
  heeftMailGroepOfBerichtSleep,
  heeftOntvangerSleep,
  leesActieveOntvangerSleep,
  ontleedOntvangerTekst,
  schrijfOntvangerSleepGegevens,
  trekOntvangersUitMailSleep,
  verrijkOntvangerMetNaam,
  voegOntvangerToeAanTekst,
  zetActieveOntvangerSleep,
  type OntvangerSleepPayload,
} from './MailOntvangerChipsVeld';
import MailScheduleMenu from '../MailPlanningMenu';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { api } from '../platform/client';
import { Venster } from '../platform/vensters';
import {
  GroepIcoonWeergave,
} from './mail-groep-icoon-catalogus';
import {
  MailGroepContextMenu,
  MailKanaalInfoPopover,
  type ContextMenuStaat,
  type KanaalPopoverDoel,
} from './mail-groep-contextmenu';
import {
  bouwGroepOntvangerKandidaten,
  leesMailGroepApiFout,
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  mailGroepVerzoekContext,
  schrijfSysteemKlembord,
  useMailGroepenWerkruimte,
  VENSTER_GROEP_ANTWOORD_ID,
} from './mail-groepen-werkruimte-staat';
import {
  OPEN_CC_VEILIGE_GRENS,
  type GroepOntvangerDoel,
  type GroepsverzendingVluchtplan,
  type MailKanaalPaspoort,
  type MailVerzendingModus,
} from '../../shared/mail-aanbieder-grenzen';
import {
  normaliseerAntwoordOnderwerp,
  verzamelDraadOnderwerpenVoorBerichten,
  vulPersoonlijkSjabloonIn,
  type MailGroepsverzendingKaart,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import {
  formatteerOntvangersMetRol,
  mailVerenigdConceptBeheer,
  normaliseerConceptLokaalId,
  schoonVerontreinigdeGroepOnderwerp,
  type VerenigdMailConcept,
} from './mail-verenigd-concepten';
import {
  MailVerenigdeOpstelBalk,
  MailVerenigdOnderwerpBlok,
} from './MailVerenigdeOpstelBalk';
import { openOpstelMetVooraf } from './MailGroepAntwoordMenuKnop';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import { ontcijferAfzenderKeuze, OpstelAfzenderRij } from './MailOpstelGroepEnBijlagen';
import {
  heeftBijlageSleepInDragEvent,
  laadBijlageBlobVeilig,
  leesBijlageSleepGegevens,
  zetActieveBijlageSleep,
  type MailBijlageOpstelItem,
} from './mail-bijlage-acties';
import { leesBase64 } from '../../shared/bestand-lezen';
import MailRijkAntwoordBlok, {
  heeftRijkeInhoud,
  platteTekstUitHtml,
  type MailRijkAntwoordBlokHandle,
} from './MailRijkAntwoordBlok';

type Taal = 'uk' | 'nl';
type OntvangerRol = 'to' | 'cc' | 'bcc';

type Props = {
  taal: Taal;
  open: boolean;
  groep: MailGroepOverzichtRij | null;
  alleGroepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  bronBerichten: readonly MailOndubbeldBericht[];
  lidmaatschapPerGroep?: ReadonlyMap<string, readonly string[]>;
  opSluiten: () => void;
  opVerzonden: (kaart: MailGroepsverzendingKaart) => void;
  opHerverbindKanaal?: (kanaalSleutel: string) => void;
};

const VARIABELEN = [
  { token: "{{ім'я}}", uk: "Ім'я", nl: 'Naam' },
  { token: '{{ел_пошта}}', uk: 'Пошта', nl: 'E-mail' },
  { token: '{{компанія}}', uk: 'Компанія', nl: 'Bedrijf' },
  { token: '{{тема}}', uk: 'Тема', nl: 'Onderwerp' },
  { token: '{{останній_лист}}', uk: 'Цитата останнього листа', nl: 'Laatste bericht' },
];

export default function MailGroepAntwoordPaneel({
  taal,
  open,
  groep,
  alleGroepen,
  kanalen,
  bronBerichten,
  lidmaatschapPerGroep,
  opSluiten,
  opVerzonden,
  opHerverbindKanaal,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const [geselecteerdeGroepIds, setGeselecteerdeGroepIds] = useState<string[]>([]);
  const [geselecteerdeBerichtIds, setGeselecteerdeBerichtIds] = useState<string[]>([]);
  const [openSectieIds, setOpenSectieIds] = useState<string[]>([]);
  const [ingeklapteHoofdSecties, setIngeklapteHoofdSecties] = useState<{
    ontvangers: boolean;
    afzender: boolean;
    vluchtplan: boolean;
  }>({ ontvangers: false, afzender: false, vluchtplan: false });
  const [toonExtraAdressen, setToonExtraAdressen] = useState(false);
  const [dedupEmails, setDedupEmails] = useState(true);
  const [rolPerEmail, setRolPerEmail] = useState<Record<string, OntvangerRol>>({});
  const [aangepasteEmails, setAangepasteEmails] = useState<Record<string, string>>({});
  const [bewerkEmailSleutel, setBewerkEmailSleutel] = useState('');
  const [bewerkEmailTekst, setBewerkEmailTekst] = useState('');
  const [dropRolOver, setDropRolOver] = useState<OntvangerRol | null>(null);
  const [modus, setModus] = useState<MailVerzendingModus>('verborgen_bcc');
  const [onderwerp, setOnderwerp] = useState('');
  const [bewaarDraadOnderwerp, setBewaarDraadOnderwerp] = useState(true);
  const [actiefConceptId, setActiefConceptId] = useState<string>(() => normaliseerConceptLokaalId());
  const [syncStatus, setSyncStatus] = useState<'idle' | 'lokaal' | 'bezig' | 'server' | 'fout'>('idle');
  const [tekst, setTekst] = useState('');
  const [uitgeslotenEmails, setUitgeslotenEmails] = useState<string[]>([]);
  const [extraAdressenTekst, setExtraAdressenTekst] = useState('');
  const [vasteAfzenderKanaal, setVasteAfzenderKanaal] = useState('');
  const [vluchtplan, setVluchtplan] = useState<GroepsverzendingVluchtplan | null>(null);
  const [planBezig, setPlanBezig] = useState(false);
  const [verzendBezig, setVerzendBezig] = useState(false);
  const [bijlagen, setBijlagen] = useState<MailBijlageOpstelItem[]>([]);
  const [sleepOverAntwoord, setSleepOverAntwoord] = useState(false);
  const [kanaalInfo, setKanaalInfo] = useState<KanaalPopoverDoel | null>(null);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuStaat | null>(null);
  const [fout, setFout] = useState('');
  const rijkEditorRef = useRef<MailRijkAntwoordBlokHandle | null>(null);
  const rolEmmersRef = useRef<HTMLDivElement | null>(null);

  const werkruimteStaat = useMailGroepenWerkruimte();
  const antwoordIngeklapt = werkruimteStaat.ingeklapteVensterIds.includes('antwoord');
  const isGeminimaliseerd = werkruimteStaat.geminimaliseerdIds.includes('antwoord');
  const antwoordKlaarRef = useRef(false);
  const antwoordLaatstOpRef = useRef(0);
  const laatstBewaardSigRef = useRef('');
  const serverAntwoordConcept = groep ? werkruimteStaat.antwoordConcepten[groep.id] : undefined;

  const doelGroepId = geselecteerdeGroepIds[0] || groep?.id || '';

  useEffect(() => {
    if (!open || !groep || isGeminimaliseerd) {
      antwoordKlaarRef.current = false;
      return;
    }
    const snap = mailGroepenWerkruimteBeheer.momentopname();
    const sc = snap.antwoordConcepten[groep.id];
    const vc = mailVerenigdConceptBeheer.zoekConceptVoorSleutel(`groep:${groep.id}`);
    const gebruikVc = Boolean(vc && (!sc || sc.gewist || vc.bijgewerktOp >= sc.bijgewerktOp));
    const mandjeGroepen = snap.antwoordMandje.groepIds.filter((id) => alleGroepen.some((g) => g.id === id));
    const mandjeBerichten = snap.antwoordMandje.berichtIds;
    const initGroepen = [...new Set([groep.id, ...mandjeGroepen])];

    if (gebruikVc && vc) {
      setActiefConceptId(vc.id);
      setGeselecteerdeGroepIds(
        [...new Set([vc.groepId || groep.id, ...(vc.extraGroepIds || []), ...mandjeGroepen])].filter(Boolean),
      );
      setGeselecteerdeBerichtIds([...new Set([...(vc.berichtIds || []), ...mandjeBerichten])]);
      setOpenSectieIds([groep.id, ...(mandjeBerichten.length || vc.berichtIds.length ? ['__losse__'] : [])]);
      setIngeklapteHoofdSecties({ ontvangers: false, afzender: false, vluchtplan: false });
      const extraUitTo = (vc.ontvangerAangepast && vc.to) ? `${vc.to}${vc.cc ? `, ${vc.cc}` : ''}${vc.bcc ? `, ${vc.bcc}` : ''}` : '';
      setToonExtraAdressen(Boolean(extraUitTo.trim()));
      setModus(vc.modus || groep.standaardAntwoordModus || 'verborgen_bcc');
      setOnderwerp(schoonVerontreinigdeGroepOnderwerp(vc.onderwerp));
      setBewaarDraadOnderwerp(vc.bewaarDraadOnderwerp !== false);
      setTekst(vc.html || '');
      setUitgeslotenEmails(vc.uitgeslotenEmails || []);
      setExtraAdressenTekst('');
      setRolPerEmail(vc.rolPerEmail || {});
      setAangepasteEmails(vc.aangepasteEmails || {});
      if (vc.bijlagen.length) setBijlagen(vc.bijlagen);
      setVasteAfzenderKanaal(vc.vasteAfzenderKanaal || groep.standaardKanaalSleutel || '');
      setSyncStatus(vc.syncStatus);
      antwoordLaatstOpRef.current = vc.bijgewerktOp || Date.now();
    } else if (sc && !sc.gewist) {
      setActiefConceptId(normaliseerConceptLokaalId(sc.conceptId));
      setGeselecteerdeGroepIds(
        [...new Set([sc.doelGroepId || groep.id, ...(sc.extraGroepIds || []), ...mandjeGroepen])].filter(Boolean),
      );
      setGeselecteerdeBerichtIds([...new Set([...(sc.extraBerichtIds || []), ...mandjeBerichten])]);
      setOpenSectieIds([groep.id, ...(mandjeBerichten.length ? ['__losse__'] : [])]);
      setIngeklapteHoofdSecties({ ontvangers: false, afzender: false, vluchtplan: false });
      setToonExtraAdressen(Boolean((sc.extraAdressenTekst || '').trim()));
      setModus(sc.modus || groep.standaardAntwoordModus || 'verborgen_bcc');
      setOnderwerp(schoonVerontreinigdeGroepOnderwerp(sc.onderwerp || ''));
      setBewaarDraadOnderwerp(sc.bewaarDraadOnderwerp !== false);
      setTekst(sc.tekst || '');
      setUitgeslotenEmails(sc.uitgeslotenEmails || []);
      setExtraAdressenTekst(sc.extraAdressenTekst || '');
      setRolPerEmail(sc.rolPerEmail || {});
      setAangepasteEmails(sc.aangepasteEmails || {});
      setVasteAfzenderKanaal(sc.vasteAfzenderKanaal || groep.standaardKanaalSleutel || '');
      setSyncStatus('server');
      antwoordLaatstOpRef.current = sc.bijgewerktOp || Date.now();
    } else {
      setActiefConceptId(normaliseerConceptLokaalId());
      setGeselecteerdeGroepIds(initGroepen);
      setGeselecteerdeBerichtIds(mandjeBerichten);
      setOpenSectieIds([groep.id, ...mandjeGroepen.slice(0, 1), ...(mandjeBerichten.length ? ['__losse__'] : [])]);
      setIngeklapteHoofdSecties({ ontvangers: false, afzender: false, vluchtplan: false });
      setToonExtraAdressen(false);
      setModus(groep.standaardAntwoordModus || 'verborgen_bcc');
      setOnderwerp('');
      setBewaarDraadOnderwerp(true);
      setTekst('');
      setUitgeslotenEmails([]);
      setExtraAdressenTekst('');
      setRolPerEmail({});
      setAangepasteEmails({});
      const grpAlias = !groep.standaardKanaalSleutel
        ? snap.verzendAliassen.find((a) => a.groepIds?.includes(groep.id))
        : undefined;
      setVasteAfzenderKanaal(
        groep.standaardKanaalSleutel || (grpAlias ? `alias:${grpAlias.id}` : ''),
      );
      setSyncStatus('idle');
      antwoordLaatstOpRef.current = 0;
    }
    setBewerkEmailSleutel('');
    setFout('');
    window.setTimeout(() => {
      antwoordKlaarRef.current = true;
    }, 0);
  }, [open, groep?.id, isGeminimaliseerd]); // eslint-disable-line react-hooks/exhaustive-deps

  // Підхоплюємо зміни кошика відповіді (коли користувач докидає групу або лист у відкритий композитор).
  useEffect(() => {
    if (!open || !groep || !antwoordKlaarRef.current) return;
    const mg = werkruimteStaat.antwoordMandje.groepIds;
    const mb = werkruimteStaat.antwoordMandje.berichtIds;
    if (mg.length) {
      setGeselecteerdeGroepIds((prev) => [...new Set([...prev, ...mg.filter((id) => alleGroepen.some((g) => g.id === id))])]);
    }
    if (mb.length) {
      setGeselecteerdeBerichtIds((prev) => [...new Set([...prev, ...mb])]);
      setOpenSectieIds((prev) => (prev.includes('__losse__') ? prev : [...prev, '__losse__']));
    }
  }, [open, groep?.id, werkruimteStaat.antwoordMandje.groepIds.join('|'), werkruimteStaat.antwoordMandje.berichtIds.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !groep || !serverAntwoordConcept || isGeminimaliseerd) return;
    if (serverAntwoordConcept.bijgewerktOp <= antwoordLaatstOpRef.current + 50) return;
    antwoordLaatstOpRef.current = serverAntwoordConcept.bijgewerktOp;
    if (serverAntwoordConcept.gewist) {
      setTekst('');
      setExtraAdressenTekst('');
      setUitgeslotenEmails([]);
      setRolPerEmail({});
      setAangepasteEmails({});
      return;
    }
    if (serverAntwoordConcept.conceptId) setActiefConceptId(serverAntwoordConcept.conceptId);
    if (serverAntwoordConcept.doelGroepId) {
      setGeselecteerdeGroepIds((prev) => [...new Set([serverAntwoordConcept.doelGroepId, ...prev])]);
    }
    setModus(serverAntwoordConcept.modus || 'verborgen_bcc');
    setOnderwerp(schoonVerontreinigdeGroepOnderwerp(serverAntwoordConcept.onderwerp || ''));
    if (typeof serverAntwoordConcept.bewaarDraadOnderwerp === 'boolean') {
      setBewaarDraadOnderwerp(serverAntwoordConcept.bewaarDraadOnderwerp);
    }
    setTekst(serverAntwoordConcept.tekst || '');
    setUitgeslotenEmails(serverAntwoordConcept.uitgeslotenEmails || []);
    setExtraAdressenTekst(serverAntwoordConcept.extraAdressenTekst || '');
    if (serverAntwoordConcept.rolPerEmail) setRolPerEmail(serverAntwoordConcept.rolPerEmail);
    if (serverAntwoordConcept.aangepasteEmails) setAangepasteEmails(serverAntwoordConcept.aangepasteEmails);
    setVasteAfzenderKanaal(serverAntwoordConcept.vasteAfzenderKanaal || '');
  }, [open, groep?.id, isGeminimaliseerd, serverAntwoordConcept?.bijgewerktOp]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !groep || !antwoordKlaarRef.current) return;
    const standaardSub = `${t('Відповідь групі', 'Antwoord aan groep')}: ${groep.naam}`;
    const heeftInhoud =
      heeftRijkeInhoud(tekst)
      || Boolean(extraAdressenTekst.trim())
      || uitgeslotenEmails.length > 0
      || (onderwerp.trim() !== '' && onderwerp.trim() !== standaardSub);
    if (!heeftInhoud) {
      mailGroepenWerkruimteBeheer.wisAntwoordConcept(groep.id);
      return;
    }
    const nu = Date.now();
    antwoordLaatstOpRef.current = nu;
    mailGroepenWerkruimteBeheer.bewaarAntwoordConcept({
      groepId: groep.id,
      bijgewerktOp: nu,
      doelGroepId: doelGroepId || groep.id,
      modus,
      onderwerp,
      tekst,
      uitgeslotenEmails,
      extraAdressenTekst,
      vasteAfzenderKanaal,
    });
  }, [open, groep?.id, doelGroepId, modus, onderwerp, tekst, uitgeslotenEmails, extraAdressenTekst, vasteAfzenderKanaal]); // eslint-disable-line react-hooks/exhaustive-deps

  const eigenAdressen = useMemo(
    () => new Set(kanalen.map((k) => k.email.toLowerCase()).filter(Boolean)),
    [kanalen],
  );

  const betrokkenBerichten = useMemo(() => {
    const ids = new Set<string>(geselecteerdeBerichtIds);
    for (const gid of geselecteerdeGroepIds) {
      for (const id of lidmaatschapPerGroep?.get(gid) || []) ids.add(id);
    }
    return bronBerichten.filter((b) => ids.has(b.id));
  }, [bronBerichten, geselecteerdeGroepIds, geselecteerdeBerichtIds, lidmaatschapPerGroep]);

  const draadInfo = useMemo(
    () => verzamelDraadOnderwerpenVoorBerichten(betrokkenBerichten, eigenAdressen),
    [betrokkenBerichten, eigenAdressen],
  );

  const berichtPerId = useMemo(
    () => new Map(bronBerichten.map((b) => [b.id, b])),
    [bronBerichten],
  );

  const kanaalPerSleutel = useMemo(
    () => new Map(kanalen.map((k) => [k.sleutel, k])),
    [kanalen],
  );

  const bouwKandidatenVoorBerichten = (berichten: readonly MailOndubbeldBericht[]): GroepOntvangerDoel[] =>
    bouwGroepOntvangerKandidaten(berichten, eigenAdressen);

  // Акордеон-секції: активна група + підгрупи + усі інші групи з можливістю комбінованого вибору
  const sectieLijst = useMemo(() => {
    const bekend = new Set(alleGroepen.map((g) => g.id));
    const sorted: Array<{ g: MailGroepOverzichtRij; diepte: number; kandidaten: GroepOntvangerDoel[] }> = [];
    const bezocht = new Set<string>();

    const loop = (ouderId: string, diepte: number) => {
      const kinderen = alleGroepen
        .filter((g) => (g.ouderGroepId && bekend.has(g.ouderGroepId) ? g.ouderGroepId : '') === ouderId)
        .sort((a, b) => a.volgorde - b.volgorde || a.naam.localeCompare(b.naam, nl ? 'nl' : 'uk'));
      for (const k of kinderen) {
        if (bezocht.has(k.id)) continue;
        bezocht.add(k.id);
        const ids = lidmaatschapPerGroep?.get(k.id) || [];
        const bLijst = ids.map((id) => berichtPerId.get(id)).filter((b): b is MailOndubbeldBericht => Boolean(b));
        sorted.push({ g: k, diepte, kandidaten: bouwKandidatenVoorBerichten(bLijst) });
        loop(k.id, diepte + 1);
      }
    };
    loop('', 0);
    return sorted;
  }, [alleGroepen, lidmaatschapPerGroep, berichtPerId, eigenAdressen, nl]); // eslint-disable-line react-hooks/exhaustive-deps

  const extraOntvangers = useMemo<GroepOntvangerDoel[]>(() => {
    const verbondenStandaard = kanalen.find((k) => k.status === 'verbonden')?.sleutel || '';
    const gekozen = vasteAfzenderKanaal || verbondenStandaard;
    const uit: GroepOntvangerDoel[] = [];
    for (const item of ontleedOntvangerTekst(extraAdressenTekst)) {
      if (!item.geldig) continue;
      uit.push({ email: item.email, ...(item.naam ? { naam: item.naam } : {}), bronKanaalSleutel: gekozen });
    }
    return uit;
  }, [extraAdressenTekst, kanalen, vasteAfzenderKanaal]);

  const losseBerichtKandidaten = useMemo(() => {
    const bLijst = geselecteerdeBerichtIds
      .map((id) => berichtPerId.get(id))
      .filter((b): b is MailOndubbeldBericht => Boolean(b));
    return bouwKandidatenVoorBerichten(bLijst);
  }, [geselecteerdeBerichtIds, berichtPerId, eigenAdressen]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiefEmailVan = (rawEmail: string) => aangepasteEmails[rawEmail] || rawEmail;

  const gecombineerdeKandidaten = useMemo(() => {
    const excl = new Set(uitgeslotenEmails);
    const gekozenGroepSet = new Set(geselecteerdeGroepIds);
    const lijst: GroepOntvangerDoel[] = [];
    const gezien = new Set<string>();
    const voeg = (item: GroepOntvangerDoel) => {
      const eff = aangepasteEmails[item.email] || item.email;
      if (excl.has(item.email) || excl.has(eff)) return;
      if (dedupEmails && gezien.has(eff)) return;
      gezien.add(eff);
      lijst.push({ ...item, email: eff });
    };
    for (const sec of sectieLijst) {
      if (!gekozenGroepSet.has(sec.g.id)) continue;
      for (const k of sec.kandidaten) voeg(k);
    }
    for (const k of losseBerichtKandidaten) voeg(k);
    for (const e of extraOntvangers) voeg(e);
    return lijst;
  }, [sectieLijst, geselecteerdeGroepIds, losseBerichtKandidaten, extraOntvangers, uitgeslotenEmails, dedupEmails, aangepasteEmails]);

  const standaardRol: OntvangerRol =
    modus === 'verborgen_bcc' ? 'bcc' : modus === 'open_cc' ? 'cc' : 'to';

  const rolVan = (email: string): OntvangerRol => rolPerEmail[email.toLowerCase()] || standaardRol;

  const wisselRol = (email: string, rol: OntvangerRol) => {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return;
    setRolPerEmail((prev) => ({ ...prev, [clean]: rol }));
  };

  const heeftConceptInhoud = Boolean(
    heeftRijkeInhoud(tekst)
    || bijlagen.length > 0
    || extraAdressenTekst.trim()
    || uitgeslotenEmails.length > 0
    || Object.keys(rolPerEmail).length > 0
    || Object.keys(aangepasteEmails).length > 0
    || schoonVerontreinigdeGroepOnderwerp(onderwerp).trim() !== ''
    || geselecteerdeGroepIds.length > 1
    || geselecteerdeBerichtIds.length > 0,
  );

  const rolSig = useMemo(() => JSON.stringify(rolPerEmail), [rolPerEmail]);
  const aangepastSig = useMemo(() => JSON.stringify(aangepasteEmails), [aangepasteEmails]);

  useEffect(() => {
    if (!open || !groep || isGeminimaliseerd || !antwoordKlaarRef.current) return;
    if (!heeftConceptInhoud) {
      laatstBewaardSigRef.current = '';
      return;
    }
    const sig = JSON.stringify([
      actiefConceptId,
      groep.id,
      doelGroepId,
      modus,
      onderwerp,
      bewaarDraadOnderwerp,
      tekst,
      uitgeslotenEmails.join('|'),
      extraAdressenTekst,
      vasteAfzenderKanaal,
      rolSig,
      aangepastSig,
      geselecteerdeGroepIds.join('|'),
      geselecteerdeBerichtIds.join('|'),
      bijlagen.length,
    ]);
    if (laatstBewaardSigRef.current === sig) return;
    laatstBewaardSigRef.current = sig;
    const formatted = formatteerOntvangersMetRol(gecombineerdeKandidaten, rolPerEmail, standaardRol);
    const nu = Date.now();
    antwoordLaatstOpRef.current = nu;
    const titel = `${groep.icoon && !groep.icoon.startsWith('eigen:') ? `${groep.icoon} ` : ''}${groep.naam}`;
    const saved = mailVerenigdConceptBeheer.slaConceptOp(
      {
        id: actiefConceptId,
        sleutel: `groep:${groep.id}`,
        titel,
        bronSoort: groep.ouderGroepId ? 'subgroep' : 'groep',
        doel: 'groep',
        groepId: doelGroepId || groep.id,
        subgroepId: groep.ouderGroepId ? groep.id : '',
        extraGroepIds: geselecteerdeGroepIds.filter((id) => id !== (doelGroepId || groep.id)),
        berichtIds: geselecteerdeBerichtIds,
        draadIds: [...new Set(betrokkenBerichten.map((b) => b.draadId).filter(Boolean))],
        modus,
        to: formatted.to,
        cc: formatted.cc,
        bcc: formatted.bcc,
        ontvangerAangepast: Boolean(
          Object.keys(rolPerEmail).length
          || Object.keys(aangepasteEmails).length
          || uitgeslotenEmails.length
          || extraAdressenTekst.trim(),
        ),
        rolPerEmail,
        aangepasteEmails,
        uitgeslotenEmails,
        onderwerp: schoonVerontreinigdeGroepOnderwerp(onderwerp),
        bewaarDraadOnderwerp,
        onderwerpPils: draadInfo.uniekeOnderwerpen,
        onderwerpPerEmail: draadInfo.onderwerpPerEmail,
        draadIdPerEmail: draadInfo.draadIdPerEmail,
        html: tekst,
        plainText: platteTekstUitHtml(tekst),
        vasteAfzenderKanaal,
        accountId: ontcijferAfzenderKeuze(vasteAfzenderKanaal, kanalen, werkruimteStaat.verzendAliassen).accountId || kanalen[0]?.accountId || '',
        bijlagen,
      },
      {
        forceerServerNu: Object.keys(rolPerEmail).length > 0 && !heeftRijkeInhoud(tekst),
      },
    );
    if (saved.id !== actiefConceptId) setActiefConceptId(saved.id);
    setSyncStatus(saved.syncStatus);
  }, [
    open,
    groep?.id,
    isGeminimaliseerd,
    heeftConceptInhoud,
    actiefConceptId,
    doelGroepId,
    modus,
    onderwerp,
    bewaarDraadOnderwerp,
    tekst,
    uitgeslotenEmails,
    extraAdressenTekst,
    vasteAfzenderKanaal,
    rolSig,
    aangepastSig,
    geselecteerdeGroepIds,
    geselecteerdeBerichtIds,
    bijlagen.length,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const voegMailSleepToeAanRol = (mPayload: ReturnType<typeof leesMailSleepGegevens>, doelRol: OntvangerRol) => {
    if (!mPayload) return;
    const contacten = trekOntvangersUitMailSleep(mPayload);
    if (!contacten.length) return;
    setUitgeslotenEmails((prev) => {
      const set = new Set(contacten.map((c) => c.email.toLowerCase()));
      return prev.filter((e) => !set.has(e.toLowerCase()));
    });
    setExtraAdressenTekst((cur) => {
      let next = cur;
      for (const c of contacten) {
        next = voegOntvangerToeAanTekst(next, { naam: c.naam, email: c.email });
      }
      return next;
    });
    setRolPerEmail((prev) => {
      const next = { ...prev };
      for (const c of contacten) {
        next[c.email.toLowerCase()] = doelRol;
      }
      return next;
    });
    setToonExtraAdressen(true);
  };
  const voegMailSleepToeAanRolRef = useRef(voegMailSleepToeAanRol);
  voegMailSleepToeAanRolRef.current = voegMailSleepToeAanRol;

  useEffect(() => {
    const el = rolEmmersRef.current;
    if (!el) return;
    const opTouchDrop = (e: Event) => {
      const d = (e as CustomEvent<{ payload?: ReturnType<typeof leesMailSleepGegevens>; doelEl?: HTMLElement }>).detail;
      const rolAttr = (d?.doelEl?.getAttribute('data-ontvanger-drop-rol') || (e.target as HTMLElement | null)?.closest?.('[data-ontvanger-drop-rol]')?.getAttribute('data-ontvanger-drop-rol')) as OntvangerRol | null;
      if (!d?.payload || (rolAttr !== 'to' && rolAttr !== 'cc' && rolAttr !== 'bcc')) return;
      e.stopPropagation();
      voegMailSleepToeAanRolRef.current(d.payload, rolAttr);
    };
    el.addEventListener('tsv:mail-drop-op-ontvanger-rij', opTouchDrop);
    return () => el.removeEventListener('tsv:mail-drop-op-ontvanger-rij', opTouchDrop);
  }, [open, modus, gecombineerdeKandidaten.length]);

  useEffect(() => {
    if (!open || !doelGroepId) return;
    let actief = true;
    const timer = window.setTimeout(async () => {
      setPlanBezig(true);
      try {
        const resp = await api.post('/api/owner/mail/groepen/vluchtplan', {
          ...mailGroepVerzoekContext(),
          groepId: doelGroepId,
          modus,
          uitgeslotenEmails,
          vasteAfzenderKanaalSleutel: vasteAfzenderKanaal,
          ontvangers: gecombineerdeKandidaten,
        });
        if (!actief) return;
        const d = (resp.data || {}) as { ontvangersAantal?: number; vluchtplan?: GroepsverzendingVluchtplan };
        setVluchtplan(d.vluchtplan || null);
      } catch {
        if (actief) setVluchtplan(null);
      } finally {
        if (actief) setPlanBezig(false);
      }
    }, 180);
    return () => {
      actief = false;
      window.clearTimeout(timer);
    };
  }, [open, doelGroepId, modus, uitgeslotenEmails, vasteAfzenderKanaal, gecombineerdeKandidaten]);

  if (!open || !groep || isGeminimaliseerd || typeof document === 'undefined') return null;

  const actieveAantal = gecombineerdeKandidaten.length;
  const openCcGeblokkeerd = actieveAantal > OPEN_CC_VEILIGE_GRENS;
  const voorbeeldOntvanger =
    gecombineerdeKandidaten[0] || {
      email: 'dealer@voorbeeld.nl',
      naam: 'Олена Коваль',
      bedrijf: 'AutoDealer BV',
      laatsteBerichtCitaat: 'Прошу надіслати оновлений прайс.',
    };
  const persoonlijkVoorbeeld = vulPersoonlijkSjabloonIn({
    onderwerpSjabloon: onderwerp || draadInfo.uniekeOnderwerpen[0] || groep.naam,
    tekstSjabloon: platteTekstUitHtml(tekst) || t("Добрий день, {{ім'я}}!", 'Goedendag, {{naam}}!'),
    htmlSjabloon: heeftRijkeInhoud(tekst) ? tekst : undefined,
    context: {
      email: voorbeeldOntvanger.email,
      naam: voorbeeldOntvanger.naam,
      bedrijf: voorbeeldOntvanger.bedrijf,
      laatsteBerichtCitaat: voorbeeldOntvanger.laatsteBerichtCitaat,
      onderwerp: draadInfo.onderwerpPerEmail[voorbeeldOntvanger.email] || onderwerp || groep.naam,
    },
  });

  const toggleSectieOpen = (gid: string) => {
    setOpenSectieIds((prev) =>
      prev.includes(gid) ? prev.filter((id) => id !== gid) : [...prev, gid],
    );
  };

  const wisselHoofdSectie = (sleutel: 'ontvangers' | 'afzender' | 'vluchtplan') => {
    setIngeklapteHoofdSecties((prev) => ({ ...prev, [sleutel]: !prev[sleutel] }));
  };

  const afzenderKeuzeInfo = ontcijferAfzenderKeuze(vasteAfzenderKanaal, kanalen, werkruimteStaat.verzendAliassen);
  const afzenderLabelKort = afzenderKeuzeInfo.fromAliasEmail
    || kanaalPerSleutel.get(afzenderKeuzeInfo.kanaalSleutel)?.email
    || t('Оригінальні канали', 'Per berichtkanaal');
  const modusLabelKort = modus === 'verborgen_bcc'
    ? t('Прихована розсилка', 'Verborgen verzending')
    : modus === 'persoonlijk_1op1'
      ? t('Окремий лист кожному', 'Apart 1-op-1')
      : t('Групова відповідь', 'Groepsantwoord');
  const vluchtplanHeeftMelding = Boolean(
    vluchtplan && (!vluchtplan.ok || vluchtplan.waarschuwingen.length > 0 || vluchtplan.overgeslagenOntkoppeld.length > 0),
  );
  const vluchtplanOpen = !ingeklapteHoofdSecties.vluchtplan || vluchtplanHeeftMelding;

  const zetAlleUitGroep = (secKandidaten: readonly GroepOntvangerDoel[], aan: boolean, gid: string) => {
    const emails = secKandidaten.map((k) => k.email);
    if (aan) {
      setGeselecteerdeGroepIds((prev) => (prev.includes(gid) ? prev : [...prev, gid]));
      setUitgeslotenEmails((prev) => prev.filter((e) => !emails.includes(e)));
    } else {
      setGeselecteerdeGroepIds((prev) => prev.filter((id) => id !== gid));
    }
  };

  const pasVerenigdConceptToe = (vc: VerenigdMailConcept) => {
    setActiefConceptId(vc.id);
    if (vc.groepId) {
      setGeselecteerdeGroepIds([vc.groepId, ...(vc.extraGroepIds || [])]);
    }
    if (vc.berichtIds.length) setGeselecteerdeBerichtIds(vc.berichtIds);
    setModus(vc.modus);
    setOnderwerp(schoonVerontreinigdeGroepOnderwerp(vc.onderwerp));
    setBewaarDraadOnderwerp(vc.bewaarDraadOnderwerp !== false);
    setTekst(vc.html || '');
    setUitgeslotenEmails(vc.uitgeslotenEmails || []);
    setRolPerEmail(vc.rolPerEmail || {});
    setAangepasteEmails(vc.aangepasteEmails || {});
    if (vc.bijlagen.length) setBijlagen(vc.bijlagen);
    if (vc.vasteAfzenderKanaal) setVasteAfzenderKanaal(vc.vasteAfzenderKanaal);
    setSyncStatus(vc.syncStatus);
    setFout('');
    window.requestAnimationFrame(() => rijkEditorRef.current?.focus());
  };

  const parkeerEnStartNieuw = () => {
    const nieuw = mailVerenigdConceptBeheer.startNieuwParallelConcept({
      sleutel: `groep:${groep.id}:${Date.now().toString(36)}`,
      titel: `${groep.naam} · ${t('Нова чернетка', 'Nieuw concept')}`,
      bronSoort: groep.ouderGroepId ? 'subgroep' : 'groep',
      groepId: doelGroepId || groep.id,
      vasteAfzenderKanaal,
      accountId: afzenderKeuzeInfo.accountId || kanalen[0]?.accountId || '',
    });
    setActiefConceptId(nieuw.id);
    setTekst('');
    setOnderwerp('');
    setBijlagen([]);
    setFout('');
    window.requestAnimationFrame(() => rijkEditorRef.current?.focus());
  };

  const wisHuidigPaneelConcept = () => {
    mailVerenigdConceptBeheer.wisConcept(actiefConceptId);
    mailGroepenWerkruimteBeheer.wisAntwoordConcept(groep.id);
    setActiefConceptId(normaliseerConceptLokaalId());
    setTekst('');
    setOnderwerp('');
    setBijlagen([]);
    setUitgeslotenEmails([]);
    setExtraAdressenTekst('');
    setRolPerEmail({});
    setAangepasteEmails({});
    setFout('');
  };

  const verstuur = async (geplandOpMs?: number) => {
    if (verzendBezig) return;
    const schoonOnderwerp = schoonVerontreinigdeGroepOnderwerp(onderwerp.trim());
    const effectiefOnderwerpFallback =
      schoonOnderwerp
      || (bewaarDraadOnderwerp ? (draadInfo.uniekeOnderwerpen[0] || '') : '')
      || normaliseerAntwoordOnderwerp(groep.naam, true);
    if ((!schoonOnderwerp && !bewaarDraadOnderwerp) || (!heeftRijkeInhoud(tekst) && !bijlagen.length)) {
      setFout(t('Заповніть тему та текст відповіді.', 'Vul zowel een onderwerp als berichttekst in.'));
      return;
    }
    if (!gecombineerdeKandidaten.length) {
      setFout(t('Оберіть хоча б одного отримувача або групу.', 'Selecteer minstens één ontvanger of groep.'));
      return;
    }
    if (modus === 'open_cc' && openCcGeblokkeerd) {
      setFout(t(
        `Режим «Групова відповідь» заблоковано понад ${OPEN_CC_VEILIGE_GRENS} адрес для захисту конфіденційності.`,
        `Groepsantwoord is boven ${OPEN_CC_VEILIGE_GRENS} ontvangers geblokkeerd ter bescherming van privacy.`,
      ));
      return;
    }
    const platteTekst =
      platteTekstUitHtml(tekst) ||
      (bijlagen.length ? bijlagen.map((b) => b.filename).join(', ') : effectiefOnderwerpFallback);
    const effectiefGeplandMs =
      geplandOpMs && Number.isFinite(geplandOpMs) && geplandOpMs > Date.now()
        ? Math.floor(geplandOpMs)
        : 0;
    const rolMap: Record<string, OntvangerRol> = {};
    if (modus !== 'persoonlijk_1op1') {
      for (const k of gecombineerdeKandidaten) {
        rolMap[k.email] = rolVan(k.email);
      }
    }
    setVerzendBezig(true);
    setFout('');
    try {
      const afzKeuze = ontcijferAfzenderKeuze(vasteAfzenderKanaal, kanalen, werkruimteStaat.verzendAliassen);
      const resp = await api.post('/api/owner/mail/groepen/verzenden', {
        ...mailGroepVerzoekContext(),
        groepId: doelGroepId,
        extraGroepIds: geselecteerdeGroepIds.filter((id) => id !== doelGroepId),
        modus,
        onderwerp: schoonOnderwerp,
        bewaarDraadOnderwerp,
        ...(Object.keys(draadInfo.onderwerpPerEmail).length ? { onderwerpPerEmail: draadInfo.onderwerpPerEmail } : {}),
        ...(Object.keys(draadInfo.draadIdPerEmail).length ? { draadIdPerEmail: draadInfo.draadIdPerEmail } : {}),
        tekst: platteTekst,
        ...(heeftRijkeInhoud(tekst) ? { html: tekst } : {}),
        uitgeslotenEmails,
        vasteAfzenderKanaalSleutel: afzKeuze.kanaalSleutel,
        ...(afzKeuze.fromAliasEmail
          ? {
              fromAliasEmail: afzKeuze.fromAliasEmail,
              ...(afzKeuze.fromDisplayName ? { fromDisplayName: afzKeuze.fromDisplayName } : {}),
            }
          : {}),
        ...(modus !== 'persoonlijk_1op1' && Object.keys(rolMap).length ? { rolPerEmail: rolMap } : {}),
        ...(bijlagen.length
          ? {
              bijlagen: bijlagen.map((b) => ({
                filename: b.filename,
                contentType: b.contentType,
                data: b.data,
              })),
            }
          : {}),
        ...(effectiefGeplandMs > 0
          ? { geplandOp: effectiefGeplandMs, directUitvoeren: false }
          : { directUitvoeren: true }),
        ontvangers: gecombineerdeKandidaten,
      });
      const d = (resp.data || {}) as { ok?: boolean; fout?: readonly [string, string]; verzending?: MailGroepsverzendingKaart };
      if (!d.ok || !d.verzending) {
        const msg = leesMailGroepApiFout(d, nl, ['Не вдалося запустити групове відправлення.', 'Groepsverzending starten is mislukt.']);
        setFout(msg);
        if (effectiefGeplandMs > 0) throw new Error(msg);
        return;
      }
      if (effectiefGeplandMs > 0) {
        emitCanonicalNotice({
          text: t(
            `Груповий лист заплановано на ${new Date(effectiefGeplandMs).toLocaleString('uk-UA')}`,
            `Groepsbericht gepland op ${new Date(effectiefGeplandMs).toLocaleString('nl-BE')}`,
          ),
          kind: 'success',
          source: 'mail',
        });
      }
      setBijlagen([]);
      mailVerenigdConceptBeheer.wisConcept(actiefConceptId);
      mailGroepenWerkruimteBeheer.wisAntwoordConcept(groep.id);
      mailGroepenWerkruimteBeheer.wisAntwoordMandje();
      opVerzonden(d.verzending);
    } catch (err: unknown) {
      const msg = leesMailGroepApiFout(err, nl, ['Помилка під час запуску розсилки.', 'Fout bij starten van verzending.']);
      setFout(msg);
      if (effectiefGeplandMs > 0) throw err;
    } finally {
      setVerzendBezig(false);
    }
  };

  const antwoordTitel = `${t('Комбінована відповідь', 'Gecombineerd antwoord')}: ${groep.naam}`;

  return (
    <Venster
      id={VENSTER_GROEP_ANTWOORD_ID}
      titel={antwoordTitel}
      ingeklapt={antwoordIngeklapt}
      onOntklap={() => mailGroepenWerkruimteBeheer.zetVensterIngeklapt('antwoord', false)}
      onKopKlik={() => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt('antwoord')}
      onKopContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setCtxMenu({
          x: e.clientX,
          y: e.clientY,
          titel: antwoordTitel,
          acties: [
            { id: 'copy', label: t('Копіювати заголовок', 'Titel kopiëren'), icoon: <Copy size={14} />, opKlik: () => void schrijfSysteemKlembord(antwoordTitel) },
            { id: 'fold', label: antwoordIngeklapt ? t('Розгорнути вікно', 'Venster uitklappen') : t('Згорнути в смужку', 'Venster inklappen'), icoon: <ChevronsDownUp size={14} />, opKlik: () => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt('antwoord') },
          ],
        });
      }}
      kop={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <GroepIcoonWeergave icoon={groep.icoon} kleur={groep.kleur} eigenLogos={werkruimteStaat.eigenLogos} maat={16} taal={taal} />
          <span className="mail-selecteerbare-tekst" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {antwoordTitel}
          </span>
        </span>
      }
      modaal={false}
      breedte={780}
      hoogte={680}
      onMinimaliseer={() => {
        mailVerenigdConceptBeheer.flushAlleNaarServer();
        mailGroepenWerkruimteBeheer.minimaliseerOfVouwVenster('antwoord');
      }}
      onSluit={opSluiten}
      sluitenUit={verzendBezig}
      lang={taal}
      className={sleepOverAntwoord ? 'mail-groep-venster-kader is-breed is-venster-sleep-doel' : 'mail-groep-venster-kader is-breed'}
      onDragOver={(e) => {
        if (!heeftBijlageSleepInDragEvent(e) && !e.dataTransfer?.types?.length) return;
        e.preventDefault();
        if (antwoordIngeklapt) mailGroepenWerkruimteBeheer.zetVensterIngeklapt('antwoord', false);
        if (!sleepOverAntwoord) setSleepOverAntwoord(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOverAntwoord) setSleepOverAntwoord(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setSleepOverAntwoord(false);
        const pBijlage = leesBijlageSleepGegevens(e.dataTransfer);
        zetActieveBijlageSleep(null);
        mailGroepenWerkruimteBeheer.zetActieveSleep(null);
        if (pBijlage) {
          mailGroepenWerkruimteBeheer.zetVensterIngeklapt('antwoord', false);
          void laadBijlageBlobVeilig({
            context: mailGroepVerzoekContext() as Record<string, string>,
            accountId: pBijlage.accountId || vasteAfzenderKanaal || kanalen[0]?.sleutel || '',
            cacheAccountId: pBijlage.cacheAccountId,
            messageId: pBijlage.messageId,
            item: pBijlage.item,
          }).then(async (bron) => {
            const data = await leesBase64(bron.blob);
            setBijlagen((prev) =>
              prev.some((x) => x.filename === bron.filename && x.bytes === bron.sizeBytes)
                ? prev
                : [...prev, { id: `vk-${Date.now().toString(36)}-${bron.filename}`.slice(0, 120), filename: bron.filename, contentType: bron.contentType, bytes: bron.sizeBytes, data, blob: bron.blob }],
            );
          }).catch(() => undefined);
          return;
        }
        const payload = leesMailSleepGegevens(e.dataTransfer);
        if (!payload) return;
        if (payload.soort === 'hele-groep' && payload.bronGroepId) {
          setGeselecteerdeGroepIds((prev) => [...new Set([...prev, payload.bronGroepId])]);
          setOpenSectieIds((prev) => [...new Set([...prev, payload.bronGroepId])]);
        } else if (payload.berichtIds.length) {
          setGeselecteerdeBerichtIds((prev) => [...new Set([...prev, ...payload.berichtIds])]);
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
            {t('Відповідь', 'Antwoord')}: {geselecteerdeGroepIds.length}
          </span>
          {werkruimteStaat.openGroepVensterIds.map((ogId) => {
            const og = alleGroepen.find((g) => g.id === ogId);
            if (!og) return null;
            return (
              <button
                key={`ant-sw:${og.id}`}
                type="button"
                data-mail-drop-groep={og.id}
                className="mail-mobiel-wisselaar-chip"
                onClick={() => mailGroepenWerkruimteBeheer.herstelVenster(`groep:${og.id}`)}
              >
                <span>{og.icoon && !og.icoon.startsWith('eigen:') ? `${og.icoon} ` : ''}{og.naam}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mail-groep-venster-scroll" data-mail-drop-antwoord="1">
        <div className="mail-groep-venster-inhoud">
          <section className="mail-antwoord-sectie-kaart">
            <div className="mail-antwoord-sectie-kop">
              <button
                type="button"
                className="mail-antwoord-hoofdkop-actie"
                aria-expanded={!ingeklapteHoofdSecties.ontvangers}
                data-antwoord-sectie-toggle="ontvangers"
                onClick={() => wisselHoofdSectie('ontvangers')}
              >
                {ingeklapteHoofdSecties.ontvangers ? (
                  <ChevronRight size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
                <span className="mail-antwoord-stap-nummer">1</span>
                <Users size={15} aria-hidden="true" />
                <strong>{t('Комбіновані отримувачі', 'Gecombineerde ontvangers')}</strong>
                <em className="mail-antwoord-teller-pil">
                  {t(`груп: ${geselecteerdeGroepIds.length} · адрес: ${actieveAantal}`, `groepen: ${geselecteerdeGroepIds.length} · adressen: ${actieveAantal}`)}
                </em>
              </button>
              <div className="mail-antwoord-kop-rechts" onClick={(e) => e.stopPropagation()}>
                {!ingeklapteHoofdSecties.ontvangers && (
                  <button
                    type="button"
                    className="mail-wv-mini-pil"
                    data-antwoord-groepen-vouw-alles="1"
                    onClick={() => {
                      if (openSectieIds.length > 0) {
                        setOpenSectieIds([]);
                      } else {
                        const doel = [
                          ...(geselecteerdeGroepIds.length ? geselecteerdeGroepIds : sectieLijst.map((s) => s.g.id)),
                          ...(losseBerichtKandidaten.length ? ['__losse__'] : []),
                        ];
                        setOpenSectieIds(doel);
                      }
                    }}
                  >
                    {openSectieIds.length > 0
                      ? t('Згорнути групи', 'Groepen inklappen')
                      : t('Розгорнути вибрані', 'Geselecteerde uitklappen')}
                  </button>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={dedupEmails}
                  className={dedupEmails ? 'mail-antwoord-dedup-toggle is-aan' : 'mail-antwoord-dedup-toggle'}
                  onClick={() => setDedupEmails((v) => !v)}
                >
                  <span className="mail-antwoord-dedup-stip" aria-hidden="true">
                    {dedupEmails ? <Check size={11} aria-hidden="true" /> : null}
                  </span>
                  <span>{t('Об’єднувати повтори email', 'Dubbele e-mails samenvoegen')}</span>
                </button>
              </div>
            </div>

            {ingeklapteHoofdSecties.ontvangers ? (
              <div className="mail-antwoord-ingeklapte-samenvatting">
                {sectieLijst
                  .filter((s) => geselecteerdeGroepIds.includes(s.g.id))
                  .map(({ g, kandidaten }) => {
                    const cnt = kandidaten.filter((k) => !uitgeslotenEmails.includes(k.email)).length;
                    return (
                      <span
                        key={`sum:${g.id}`}
                        className="mail-antwoord-samenvatting-pil"
                        style={{ '--groep-kleur': g.kleur || 'var(--mq-accent, var(--accent))' } as CSSProperties}
                      >
                        <GroepIcoonWeergave
                          icoon={g.icoon}
                          kleur={g.kleur}
                          eigenLogos={werkruimteStaat.eigenLogos}
                          maat={13}
                          taal={taal}
                        />
                        <span>{g.naam}</span>
                        <em>{cnt}</em>
                      </span>
                    );
                  })}
                {losseBerichtKandidaten.length > 0 && (
                  <span className="mail-antwoord-samenvatting-pil">
                    <span>{t('Окремі листи', 'Losse berichten')}</span>
                    <em>{losseBerichtKandidaten.filter((k) => !uitgeslotenEmails.includes(k.email)).length}</em>
                  </span>
                )}
                {extraOntvangers.length > 0 && (
                  <span className="mail-antwoord-samenvatting-pil">
                    <span>{t('Додаткові', 'Extra')}</span>
                    <em>{extraOntvangers.length}</em>
                  </span>
                )}
                <button
                  type="button"
                  className="mail-wv-mini-pil"
                  onClick={() => wisselHoofdSectie('ontvangers')}
                >
                  {t('Розгорнути список', 'Lijst uitklappen')}
                </button>
              </div>
            ) : (
              <>
                <div className="mail-antwoord-accordeon-lijst">
                  {sectieLijst.map(({ g, diepte, kandidaten }) => {
                    const isOpen = openSectieIds.includes(g.id);
                    const groepAan = geselecteerdeGroepIds.includes(g.id);
                    const actiefInGroep = groepAan
                      ? kandidaten.filter((k) => !uitgeslotenEmails.includes(k.email)).length
                      : 0;
                    const groepKleur = g.kleur || 'var(--mq-accent, var(--accent))';
                    return (
                      <div
                        key={g.id}
                        data-diepte={Math.min(diepte, 3)}
                        data-antwoord-groep-id={g.id}
                        className={[
                          'mail-antwoord-groep-blok',
                          groepAan ? 'is-actief' : '',
                          isOpen ? 'is-open' : '',
                        ].filter(Boolean).join(' ')}
                        style={{ '--groep-kleur': groepKleur } as CSSProperties}
                      >
                        <div
                          className="mail-antwoord-groep-kop"
                          role="button"
                          tabIndex={0}
                          aria-expanded={isOpen}
                          onClick={() => toggleSectieOpen(g.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleSectieOpen(g.id);
                            }
                          }}
                        >
                          <span className="mail-antwoord-groep-titel">
                            {diepte > 0 && (
                              <span className="mail-antwoord-subgroep-tak" aria-hidden="true">↳</span>
                            )}
                            {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                            <GroepIcoonWeergave
                              icoon={g.icoon}
                              kleur={g.kleur}
                              eigenLogos={werkruimteStaat.eigenLogos}
                              maat={15}
                              taal={taal}
                            />
                            <strong>{g.naam}</strong>
                            <em className="mail-antwoord-teller-pil">
                              {actiefInGroep}/{kandidaten.length}
                            </em>
                          </span>
                          <span className="mail-antwoord-groep-acties" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className={groepAan ? 'mail-wv-mini-pil active' : 'mail-wv-mini-pil'}
                              onClick={() => zetAlleUitGroep(kandidaten, true, g.id)}
                            >
                              {t('Усі', 'Alle')}
                            </button>
                            <button
                              type="button"
                              className="mail-wv-mini-pil"
                              onClick={() => zetAlleUitGroep(kandidaten, false, g.id)}
                            >
                              {t('Очистити', 'Geen')}
                            </button>
                          </span>
                        </div>

                        {isOpen && (
                          <div className="mail-antwoord-groep-lijsten">
                            {kandidaten.length === 0 && (
                              <small className="mail-regel-leeg-hint">
                                {t('У цій групі ще немає зовнішніх адрес для відповіді.', 'Geen externe adressen in deze groep.')}
                              </small>
                            )}
                            {kandidaten.map((k) => {
                              const effEmail = effectiefEmailVan(k.email);
                              const aan = groepAan && !uitgeslotenEmails.includes(k.email) && !uitgeslotenEmails.includes(effEmail);
                              const kObj = kanaalPerSleutel.get(k.bronKanaalSleutel);
                              const ontkoppeld = kObj && kObj.status !== 'verbonden';
                              const rol = rolVan(effEmail);
                              const edKey = `${g.id}:${k.email}`;
                              const isBewerk = bewerkEmailSleutel === edKey;
                              return (
                                <div
                                  key={`${g.id}:${k.email}`}
                                  className={[
                                    'mail-antwoord-ontvanger-rij',
                                    aan ? 'is-aan' : '',
                                    ontkoppeld ? 'is-ontkoppeld' : '',
                                  ].filter(Boolean).join(' ')}
                                  draggable={aan && !isBewerk}
                                  onDragStart={(e) => {
                                    if (!aan) return;
                                    schrijfOntvangerSleepGegevens(e.dataTransfer, {
                                      bronId: `gp:${g.id}`,
                                      rol,
                                      naam: k.naam || '',
                                      email: effEmail,
                                      groepId: g.id,
                                    });
                                  }}
                                  onDragEnd={() => zetActieveOntvangerSleep(null)}
                                >
                                  <button
                                    type="button"
                                    className={aan ? 'mail-wv-rij-toggle-pil active' : 'mail-wv-rij-toggle-pil'}
                                    aria-pressed={aan}
                                    aria-label={k.naam ? `${k.naam} (${effEmail})` : effEmail}
                                    onClick={() => {
                                      if (!groepAan) {
                                        setGeselecteerdeGroepIds((prev) => [...prev, g.id]);
                                        setUitgeslotenEmails((prev) => prev.filter((x) => x !== k.email && x !== effEmail));
                                      } else if (aan) {
                                        setUitgeslotenEmails((prev) => [...new Set([...prev, k.email])]);
                                      } else {
                                        setUitgeslotenEmails((prev) => prev.filter((x) => x !== k.email && x !== effEmail));
                                      }
                                    }}
                                  >
                                    {aan ? '✓' : '+'}
                                  </button>
                                  <AfzenderFoto adres={effEmail} naam={k.naam || effEmail} maat={24} />
                                  {kObj && (
                                    <Merk merk={kObj.merk} naam={kObj.dienstNaam} maat={14} vorm="rond" />
                                  )}
                                  <div className="mail-antwoord-ontvanger-meta">
                                    <strong>{k.naam || effEmail}</strong>
                                    {isBewerk ? (
                                      <input
                                        type="email"
                                        className="mail-antwoord-bewerk-email-invoer"
                                        data-antwoord-bewerk-invoer={k.email}
                                        value={bewerkEmailTekst}
                                        autoFocus
                                        aria-label={t('Змінити адресу отримувача', 'Ontvangeradres wijzigen')}
                                        onChange={(e) => setBewerkEmailTekst(e.target.value)}
                                        onBlur={() => {
                                          const clean = bewerkEmailTekst.trim().toLowerCase();
                                          setBewerkEmailSleutel('');
                                          if (clean && clean !== effEmail) {
                                            setAangepasteEmails((prev) => ({ ...prev, [k.email]: clean }));
                                          }
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === 'Tab') {
                                            e.preventDefault();
                                            const clean = bewerkEmailTekst.trim().toLowerCase();
                                            setBewerkEmailSleutel('');
                                            if (clean && clean !== effEmail) {
                                              setAangepasteEmails((prev) => ({ ...prev, [k.email]: clean }));
                                            }
                                          } else if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setBewerkEmailSleutel('');
                                          }
                                        }}
                                      />
                                    ) : (
                                      <button
                                        type="button"
                                        className="mail-antwoord-bewerk-email-veld"
                                        data-antwoord-bewerk-email={k.email}
                                        title={t('Натисніть, щоб виправити email', 'Klik om e-mailadres te wijzigen')}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setBewerkEmailSleutel(edKey);
                                          setBewerkEmailTekst(effEmail);
                                        }}
                                      >
                                        {effEmail}
                                      </button>
                                    )}
                                  </div>
                                  {ontkoppeld && kObj && (
                                    <button
                                      type="button"
                                      className="mail-kanaal-info-knop is-mini"
                                      title={t('Канал відключено — подробиці та перевхід', 'Kanaal losgekoppeld — details')}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setKanaalInfo({
                                          kanaalSleutel: kObj.sleutel,
                                          email: kObj.email,
                                          merk: kObj.merk,
                                          aanbieder: kObj.dienstNaam,
                                          status: kObj.status,
                                          ankerRect: e.currentTarget.getBoundingClientRect(),
                                        });
                                      }}
                                    >
                                      <Info size={12} aria-hidden="true" />
                                    </button>
                                  )}
                                  {aan && (
                                    <>
                                      <div className="mail-antwoord-rol-pils" role="group" aria-label={t('Роль отримувача', 'Rol van ontvanger')}>
                                        {(['to', 'cc', 'bcc'] as const).map((r) => (
                                          <button
                                            key={r}
                                            type="button"
                                            className={rol === r ? 'active' : ''}
                                            onClick={() => wisselRol(effEmail, r)}
                                          >
                                            {r === 'to'
                                              ? t('Кому', 'Aan')
                                              : r === 'cc'
                                                ? t('Копія', 'Kopie')
                                                : t('Приховано', 'Verborgen')}
                                          </button>
                                        ))}
                                      </div>
                                      <button
                                        type="button"
                                        className="mail-antwoord-verwijder-actie"
                                        data-antwoord-verwijder-ontvanger={k.email}
                                        aria-label={t(`Видалити ${effEmail}`, `${effEmail} verwijderen`)}
                                        title={t('Видалити зі списку', 'Uit lijst verwijderen')}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setUitgeslotenEmails((prev) => [...new Set([...prev, k.email])]);
                                        }}
                                      >
                                        <X size={12} aria-hidden="true" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {losseBerichtKandidaten.length > 0 && (() => {
                    const isOpen = openSectieIds.includes('__losse__');
                    const actiefLos = losseBerichtKandidaten.filter((k) => !uitgeslotenEmails.includes(k.email)).length;
                    return (
                      <div
                        key="__losse_berichten__"
                        data-antwoord-groep-id="__losse__"
                        className={[
                          'mail-antwoord-groep-blok',
                          actiefLos > 0 ? 'is-actief' : '',
                          isOpen ? 'is-open' : '',
                        ].filter(Boolean).join(' ')}
                      >
                        <div
                          className="mail-antwoord-groep-kop"
                          role="button"
                          tabIndex={0}
                          aria-expanded={isOpen}
                          onClick={() => toggleSectieOpen('__losse__')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleSectieOpen('__losse__');
                            }
                          }}
                        >
                          <span className="mail-antwoord-groep-titel">
                            {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                            <strong>{t('Окремі вибрані листи', 'Losse geselecteerde berichten')}</strong>
                            <em className="mail-antwoord-teller-pil">
                              {actiefLos}/{losseBerichtKandidaten.length}
                            </em>
                          </span>
                        </div>
                        {isOpen && (
                          <div className="mail-antwoord-groep-lijsten">
                            {losseBerichtKandidaten.map((k) => {
                              const effEmail = effectiefEmailVan(k.email);
                              const aan = !uitgeslotenEmails.includes(k.email) && !uitgeslotenEmails.includes(effEmail);
                              const kObj = kanaalPerSleutel.get(k.bronKanaalSleutel);
                              const rol = rolVan(effEmail);
                              const edKey = `__losse__:${k.email}`;
                              const isBewerk = bewerkEmailSleutel === edKey;
                              return (
                                <div
                                  key={`los:${k.email}`}
                                  className={aan ? 'mail-antwoord-ontvanger-rij is-aan' : 'mail-antwoord-ontvanger-rij'}
                                  draggable={aan && !isBewerk}
                                  onDragStart={(e) => {
                                    if (!aan) return;
                                    schrijfOntvangerSleepGegevens(e.dataTransfer, {
                                      bronId: 'gp:__losse__',
                                      rol,
                                      naam: k.naam || '',
                                      email: effEmail,
                                    });
                                  }}
                                  onDragEnd={() => zetActieveOntvangerSleep(null)}
                                >
                                  <button
                                    type="button"
                                    className={aan ? 'mail-wv-rij-toggle-pil active' : 'mail-wv-rij-toggle-pil'}
                                    aria-pressed={aan}
                                    aria-label={k.naam ? `${k.naam} (${effEmail})` : effEmail}
                                    onClick={() => {
                                      if (aan) setUitgeslotenEmails((prev) => [...new Set([...prev, k.email])]);
                                      else setUitgeslotenEmails((prev) => prev.filter((x) => x !== k.email && x !== effEmail));
                                    }}
                                  >
                                    {aan ? '✓' : '+'}
                                  </button>
                                  <AfzenderFoto adres={effEmail} naam={k.naam || effEmail} maat={24} />
                                  {kObj && <Merk merk={kObj.merk} naam={kObj.dienstNaam} maat={14} vorm="rond" />}
                                  <div className="mail-antwoord-ontvanger-meta">
                                    <strong>{k.naam || effEmail}</strong>
                                    {isBewerk ? (
                                      <input
                                        type="email"
                                        className="mail-antwoord-bewerk-email-invoer"
                                        data-antwoord-bewerk-invoer={k.email}
                                        value={bewerkEmailTekst}
                                        autoFocus
                                        aria-label={t('Змінити адресу отримувача', 'Ontvangeradres wijzigen')}
                                        onChange={(e) => setBewerkEmailTekst(e.target.value)}
                                        onBlur={() => {
                                          const clean = bewerkEmailTekst.trim().toLowerCase();
                                          setBewerkEmailSleutel('');
                                          if (clean && clean !== effEmail) {
                                            setAangepasteEmails((prev) => ({ ...prev, [k.email]: clean }));
                                          }
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === 'Tab') {
                                            e.preventDefault();
                                            const clean = bewerkEmailTekst.trim().toLowerCase();
                                            setBewerkEmailSleutel('');
                                            if (clean && clean !== effEmail) {
                                              setAangepasteEmails((prev) => ({ ...prev, [k.email]: clean }));
                                            }
                                          } else if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setBewerkEmailSleutel('');
                                          }
                                        }}
                                      />
                                    ) : (
                                      <button
                                        type="button"
                                        className="mail-antwoord-bewerk-email-veld"
                                        data-antwoord-bewerk-email={k.email}
                                        title={t('Натисніть, щоб виправити email', 'Klik om e-mailadres te wijzigen')}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setBewerkEmailSleutel(edKey);
                                          setBewerkEmailTekst(effEmail);
                                        }}
                                      >
                                        {effEmail}
                                      </button>
                                    )}
                                  </div>
                                  {aan && (
                                    <>
                                      <div className="mail-antwoord-rol-pils" role="group" aria-label={t('Роль отримувача', 'Rol van ontvanger')}>
                                        {(['to', 'cc', 'bcc'] as const).map((r) => (
                                          <button
                                            key={r}
                                            type="button"
                                            className={rol === r ? 'active' : ''}
                                            onClick={() => wisselRol(effEmail, r)}
                                          >
                                            {r === 'to'
                                              ? t('Кому', 'Aan')
                                              : r === 'cc'
                                                ? t('Копія', 'Kopie')
                                                : t('Приховано', 'Verborgen')}
                                          </button>
                                        ))}
                                      </div>
                                      <button
                                        type="button"
                                        className="mail-antwoord-verwijder-actie"
                                        data-antwoord-verwijder-ontvanger={k.email}
                                        aria-label={t(`Видалити ${effEmail}`, `${effEmail} verwijderen`)}
                                        title={t('Видалити зі списку', 'Uit lijst verwijderen')}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setUitgeslotenEmails((prev) => [...new Set([...prev, k.email])]);
                                        }}
                                      >
                                        <X size={12} aria-hidden="true" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {gecombineerdeKandidaten.length > 0 && (
                  <div ref={rolEmmersRef} className="mail-antwoord-rol-emmers" data-antwoord-rol-emmers="1">
                    {modus === 'persoonlijk_1op1' && (
                      <small className="mail-regel-leeg-hint">
                        {t(
                          'У персональному режимі кожному вибраному отримувачу піде окремий лист 1-на-1; розподіл Кому / Копія / Прихована збережено для перемикання.',
                          'In 1-op-1-modus ontvangt elke ontvanger een apart bericht; de verdeling Aan / Cc / Bcc blijft bewaard.',
                        )}
                      </small>
                    )}
                    {(['to', 'cc', 'bcc'] as const).map((bucketRol) => {
                      const items = gecombineerdeKandidaten.filter((k) => rolVan(k.email) === bucketRol);
                      const rolTitel = bucketRol === 'to'
                        ? t('Кому', 'Aan')
                        : bucketRol === 'cc'
                          ? t('Копія (Cc)', 'Kopie (Cc)')
                          : t('Прихована', 'Verborgen');
                      return (
                        <div
                          key={bucketRol}
                          className={`mail-antwoord-rol-emmer${dropRolOver === bucketRol ? ' is-drop-over' : ''}`}
                          data-ontvanger-drop-rol={bucketRol}
                          onDragOver={(e) => {
                            const isChip = heeftOntvangerSleep(e.dataTransfer);
                            const isMail = heeftMailGroepOfBerichtSleep(e.dataTransfer);
                            if (!isChip && !isMail) return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (dropRolOver !== bucketRol) setDropRolOver(bucketRol);
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node) && dropRolOver === bucketRol) {
                              setDropRolOver(null);
                            }
                          }}
                          onDrop={(e) => {
                            const p: OntvangerSleepPayload | null = leesActieveOntvangerSleep(e.dataTransfer);
                            const mPayload = !p ? leesMailSleepGegevens(e.dataTransfer) : null;
                            setDropRolOver(null);
                            if (!p && !mPayload) return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (p) {
                              zetActieveOntvangerSleep(null);
                              const em = p.email.toLowerCase();
                              setUitgeslotenEmails((prev) => prev.filter((e) => e.toLowerCase() !== em));
                              const bestaatInCand = gecombineerdeKandidaten.some((c) => c.email.toLowerCase() === em);
                              if (!bestaatInCand) {
                                setExtraAdressenTekst((cur) => voegOntvangerToeAanTekst(cur, { naam: p.naam, email: em }));
                              }
                              wisselRol(em, bucketRol);
                              return;
                            }
                            mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                            if (mPayload) voegMailSleepToeAanRol(mPayload, bucketRol);
                          }}
                        >
                          <span className="mail-antwoord-rol-emmer-titel">{rolTitel}</span>
                          <div className="mail-antwoord-rol-emmer-chips">
                            {items.length === 0 ? (
                              <span className="mail-antwoord-rol-emmer-leeg">
                                {t('Перетягніть отримувача сюди…', 'Sleep een ontvanger hierheen…')}
                              </span>
                            ) : items.map((k) => (
                              <MailOntvangerChip
                                key={`emmer:${bucketRol}:${k.email}`}
                                taal={taal}
                                compact
                                bronId={`emmer:${bucketRol}`}
                                rol={bucketRol}
                                item={{
                                  id: k.email,
                                  naam: k.naam || '',
                                  email: k.email,
                                  ruw: verrijkOntvangerMetNaam(k.email, k.naam || ''),
                                  geldig: k.email.includes('@'),
                                }}
                                opBewerk={(nieuwRaw) => {
                                  const cleanList = ontleedOntvangerTekst(nieuwRaw);
                                  const origKey = Object.entries(aangepasteEmails).find(([, v]) => v === k.email)?.[0] || k.email;
                                  if (!cleanList.length) {
                                    setUitgeslotenEmails((prev) => [...new Set([...prev, origKey])]);
                                    return;
                                  }
                                  const nieuwEmail = cleanList[0].email.toLowerCase();
                                  setAangepasteEmails((prev) => ({ ...prev, [origKey]: nieuwEmail }));
                                  wisselRol(nieuwEmail, bucketRol);
                                }}
                                opVerwijder={() => {
                                  const origKey = Object.entries(aangepasteEmails).find(([, v]) => v === k.email)?.[0] || k.email;
                                  setUitgeslotenEmails((prev) => [...new Set([...prev, origKey, k.email])]);
                                  setExtraAdressenTekst((cur) => {
                                    const list = ontleedOntvangerTekst(cur).filter((x) => x.email !== k.email);
                                    return list.map((x) => verrijkOntvangerMetNaam(x.email, x.naam)).join(', ');
                                  });
                                }}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {toonExtraAdressen || extraAdressenTekst.trim() ? (
                  <div className="mail-antwoord-extra-wrap">
                    <div className="mail-groep-veld">
                      <span>{t('Додаткові адреси (через кому або Enter)', 'Extra ontvangers (komma of Enter)')}</span>
                      <MailOntvangerChipsRij
                        taal={taal}
                        rol={modus === 'open_cc' ? 'cc' : modus === 'persoonlijk_1op1' ? 'to' : 'bcc'}
                        value={extraAdressenTekst}
                        placeholder="dealer1@example.com, dealer2@example.com"
                        ariaLabel={t('Додаткові адреси', 'Extra ontvangers')}
                        onChange={setExtraAdressenTekst}
                      />
                    </div>
                    {!extraAdressenTekst.trim() && (
                      <button
                        type="button"
                        className="mail-wv-mini-pil"
                        onClick={() => setToonExtraAdressen(false)}
                      >
                        {t('Сховати поле', 'Veld verbergen')}
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="mail-antwoord-extra-pil"
                    data-antwoord-extra-toggle="1"
                    onClick={() => setToonExtraAdressen(true)}
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>{t('Додати адреси вручну', 'Handmatig adressen toevoegen')}</span>
                  </button>
                )}
              </>
            )}
          </section>

          <section className="mail-antwoord-sectie-kaart">
            <div className="mail-antwoord-sectie-kop">
              <button
                type="button"
                className="mail-antwoord-hoofdkop-actie"
                aria-expanded={!ingeklapteHoofdSecties.afzender}
                data-antwoord-sectie-toggle="afzender"
                onClick={() => wisselHoofdSectie('afzender')}
              >
                {ingeklapteHoofdSecties.afzender ? (
                  <ChevronRight size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
                <span className="mail-antwoord-stap-nummer">2</span>
                <strong>{t('Відправник та режим відповіді', 'Afzender en antwoordmodus')}</strong>
              </button>
              <span className="mail-antwoord-kop-rechts">
                <em className="mail-antwoord-status-pil">{afzenderLabelKort} · {modusLabelKort}</em>
              </span>
            </div>

            {!ingeklapteHoofdSecties.afzender && (
              <div className="mail-antwoord-sectie-lichaam">
                <div className="mail-groep-veld">
                  <span>{t('Скринька та адреса відправника', 'Afzender en postbus')}</span>
                  <OpstelAfzenderRij
                    verbergLabel
                    toonAutoModus
                    autoModusLabel={t('Зі скриньки кожного листування (оригінальні канали)', 'Per oorspronkelijk kanaal van het bericht')}
                    taal={taal}
                    kanalen={kanalen}
                    aliassen={werkruimteStaat.verzendAliassen}
                    groepen={alleGroepen}
                    groepContextId={doelGroepId}
                    gekozenKanaalSleutel={vasteAfzenderKanaal}
                    opKiesKanaal={setVasteAfzenderKanaal}
                  />
                </div>

                <div className="mail-groep-veld">
                  <span>{t('Режим відповіді', 'Antwoordmodus')}</span>
                  <div className="mail-modus-keuze" role="radiogroup" aria-label={t('Режим групової відповіді', 'Modus voor groepsantwoord')}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={modus === 'verborgen_bcc'}
                      className={modus === 'verborgen_bcc' ? 'mail-modus-knop active' : 'mail-modus-knop'}
                      onClick={() => setModus('verborgen_bcc')}
                    >
                      <strong>{t('Прихована розсилка', 'Verborgen verzending')}</strong>
                      <small>{t('Отримувачі не бачать адрес одне одного', 'Ontvangers zien elkaars adres niet')}</small>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={modus === 'persoonlijk_1op1'}
                      className={modus === 'persoonlijk_1op1' ? 'mail-modus-knop active' : 'mail-modus-knop'}
                      onClick={() => setModus('persoonlijk_1op1')}
                    >
                      <strong>{t('Окремий лист кожному', 'Apart bericht per persoon')}</strong>
                      <small>{t('Індивідуальна персоналізована копія 1-на-1', '1-op-1 gepersonaliseerde verzending')}</small>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={modus === 'open_cc'}
                      disabled={openCcGeblokkeerd}
                      className={modus === 'open_cc' ? 'mail-modus-knop active' : 'mail-modus-knop'}
                      onClick={() => setModus('open_cc')}
                    >
                      <strong>{t('Групова відповідь', 'Groepsantwoord')}</strong>
                      <small>
                        {openCcGeblokkeerd
                          ? t(`Заблоковано понад ${OPEN_CC_VEILIGE_GRENS} адрес`, `Geblokkeerd > ${OPEN_CC_VEILIGE_GRENS} adressen`)
                          : t(`Відкритий список (до ${OPEN_CC_VEILIGE_GRENS})`, `Open lijst (max ${OPEN_CC_VEILIGE_GRENS})`)}
                      </small>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="mail-antwoord-sectie-kaart is-bericht-kaart">
            <div className="mail-antwoord-sectie-kop">
              <span className="mail-antwoord-hoofdkop-titel">
                <span className="mail-antwoord-stap-nummer">3</span>
                <strong>{t('Повідомлення', 'Bericht')}</strong>
              </span>
              {heeftRijkeInhoud(tekst) && (
                <span className="mail-antwoord-kop-rechts">
                  <button
                    type="button"
                    className="mail-wv-mini-pil"
                    data-groep-concept-parkeer-en-nieuw="1"
                    onClick={parkeerEnStartNieuw}
                  >
                    <span>{t('Новий лист / очистити, зберігши чернетку', 'Nieuw bericht (concept bewaren)')}</span>
                  </button>
                </span>
              )}
            </div>

            <div className="mail-antwoord-sectie-lichaam">
              <MailVerenigdeOpstelBalk
                taal={taal}
                compact
                actiefConceptId={heeftConceptInhoud ? actiefConceptId : ''}
                contextLabel={`${t('Відповідь у групі', 'Antwoord in groep')}: ${groep.icoon && !groep.icoon.startsWith('eigen:') ? `${groep.icoon} ` : ''}${groep.naam}${geselecteerdeGroepIds.length > 1 ? ` (+${geselecteerdeGroepIds.length - 1})` : ''}`}
                syncStatus={syncStatus}
                heeftInhoud={heeftConceptInhoud}
                onKiesConcept={pasVerenigdConceptToe}
                onNieuwConcept={parkeerEnStartNieuw}
                onSamengevoegd={pasVerenigdConceptToe}
                onWisHuidig={wisHuidigPaneelConcept}
                onOpenInVenster={() => {
                  const formatted = formatteerOntvangersMetRol(gecombineerdeKandidaten, rolPerEmail, standaardRol);
                  openOpstelMetVooraf({
                    conceptId: actiefConceptId,
                    to: formatted.to,
                    cc: formatted.cc,
                    bcc: formatted.bcc,
                    onderwerp: schoonVerontreinigdeGroepOnderwerp(onderwerp),
                    html: tekst,
                    groepIds: geselecteerdeGroepIds,
                    modus: modus === 'persoonlijk_1op1' ? 'persoonlijk_1op1' : modus === 'open_cc' ? 'cc' : 'verborgen_bcc',
                    onderwerpPils: draadInfo.uniekeOnderwerpen,
                    bewaarDraadOnderwerp,
                  });
                }}
              />
              <MailVerenigdOnderwerpBlok
                taal={taal}
                onderwerp={onderwerp}
                onChangeOnderwerp={setOnderwerp}
                bewaarDraadOnderwerp={bewaarDraadOnderwerp}
                onChangeBewaarDraadOnderwerp={setBewaarDraadOnderwerp}
                onderwerpPils={draadInfo.uniekeOnderwerpen}
                toonBewaarVink
              />

              <div className="mail-groep-veld">
                <span>{t('Текст повідомлення', 'Berichttekst')}</span>
                {modus === 'persoonlijk_1op1' && (
                  <div className="mail-sjabloon-chips">
                    {VARIABELEN.map((v) => (
                      <button
                        key={v.token}
                        type="button"
                        className="mail-groep-actie"
                        onClick={() => {
                          if (rijkEditorRef.current) {
                            rijkEditorRef.current.insertText(` ${v.token}`);
                          } else {
                            setTekst((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${v.token}`);
                          }
                        }}
                      >
                        {v.token} · {nl ? v.nl : v.uk}
                      </button>
                    ))}
                  </div>
                )}
                <MailRijkAntwoordBlok
                  ref={rijkEditorRef}
                  taal={taal}
                  waarde={tekst}
                  opWijzig={(html) => setTekst(html)}
                  placeholder={
                    modus === 'persoonlijk_1op1'
                      ? t("Добрий день, {{ім'я}}! Пишемо щодо {{тема}}…", 'Beste {{naam}}, dit betreft {{onderwerp}}…')
                      : t('Напишіть відповідь для вибраних груп…', 'Schrijf een antwoord voor de geselecteerde groepen…')
                  }
                  bijlagen={bijlagen}
                  opWijzigBijlagen={setBijlagen}
                  accountId={afzenderKeuzeInfo.accountId || kanalen[0]?.accountId || ''}
                  disabled={verzendBezig}
                  opCtrlEnter={() => void verstuur()}
                  opFout={setFout}
                  veldDataAttribuut={{ 'data-mail-groep-antwoord-veld': '1' }}
                />
              </div>

              {modus === 'persoonlijk_1op1' && (
                <div className="mail-vluchtplan-kader is-subblok">
                  <strong><Eye size={14} aria-hidden="true" /> {t(`Попередній перегляд для ${voorbeeldOntvanger.email}`, `Voorbeeld voor ${voorbeeldOntvanger.email}`)}</strong>
                  <div><strong>{persoonlijkVoorbeeld.onderwerp}</strong></div>
                  <pre className="mail-persoonlijk-voorbeeld">{persoonlijkVoorbeeld.plainText}</pre>
                </div>
              )}
            </div>
          </section>

          <section className="mail-antwoord-sectie-kaart mail-vluchtplan-kader" aria-live="polite">
            <div className="mail-antwoord-sectie-kop">
              <button
                type="button"
                className="mail-antwoord-hoofdkop-actie"
                aria-expanded={vluchtplanOpen}
                data-antwoord-sectie-toggle="vluchtplan"
                onClick={() => wisselHoofdSectie('vluchtplan')}
              >
                {vluchtplanOpen ? (
                  <ChevronDown size={15} aria-hidden="true" />
                ) : (
                  <ChevronRight size={15} aria-hidden="true" />
                )}
                <span className="mail-antwoord-stap-nummer">4</span>
                <Users size={15} aria-hidden="true" />
                <strong>{t('План відправки по скриньках', 'Verzendplan per postbus')}</strong>
              </button>
              <span className="mail-antwoord-kop-rechts">
                {planBezig ? (
                  <em className="mail-antwoord-status-pil">{t('Розрахунок…', 'Berekenen…')}</em>
                ) : vluchtplan && !vluchtplan.ok ? (
                  <em className="mail-antwoord-status-pil is-fout">{t('Потрібна увага', 'Actie vereist')}</em>
                ) : vluchtplanHeeftMelding ? (
                  <em className="mail-antwoord-status-pil is-letop">{t('Попередження', 'Let op')}</em>
                ) : vluchtplan?.ok ? (
                  <em className="mail-antwoord-status-pil is-ok">{t('Готово', 'Klaar')}</em>
                ) : null}
              </span>
            </div>

            {vluchtplanOpen && (
              <div className="mail-antwoord-sectie-lichaam">
                {vluchtplan && !vluchtplan.ok && (
                  <div className="mail-gv-fout">
                    <ShieldAlert size={14} aria-hidden="true" /> {vluchtplan.uitleg[nl ? 1 : 0]}
                  </div>
                )}

                {vluchtplan && vluchtplan.ok && (
                  <>
                    <p className="mail-vluchtplan-samenvatting">{vluchtplan.samenvatting[nl ? 1 : 0]}</p>
                    {vluchtplan.kanalRoutes.map((r) => (
                      <div key={r.kanaalSleutel} className="mail-vluchtplan-route">
                        <span className="mail-kanaal-pil">
                          <Merk merk={r.merk} naam={r.dienstNaam} maat={16} vorm="rond" />
                          <strong>{r.email}</strong>
                        </span>
                        <small>{r.uitleg[nl ? 1 : 0]}</small>
                      </div>
                    ))}

                    {vluchtplan.waarschuwingen.map((w, idx) => (
                      <p key={idx} className="mail-vluchtplan-waarschuwing">
                        <AlertTriangle size={14} aria-hidden="true" /> {w[nl ? 1 : 0]}
                      </p>
                    ))}

                    {vluchtplan.handmatigeOverloopOpties.length > 0 && (
                      <div className="mail-overloop-opties">
                        <small>{t('За бажанням можете вручну перемкнути всю розсилку на іншу вільну скриньку (автопідміни немає):', 'U kunt de verzending desgewenst handmatig naar een andere vrije postbus verzetten:')}</small>
                        <div className="mail-sjabloon-chips">
                          {vluchtplan.handmatigeOverloopOpties.map((opt) => (
                            <button
                              key={opt.naarKanaalSleutel}
                              type="button"
                              className="mail-groep-actie"
                              onClick={() => setVasteAfzenderKanaal(opt.naarKanaalSleutel)}
                            >
                              <Merk merk={opt.merk} naam={opt.email} maat={14} vorm="rond" />
                              <span>{opt.email} (+{opt.vrijeCapaciteitVandaag})</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {vluchtplan && vluchtplan.overgeslagenOntkoppeld.length > 0 && (
                  <div className="mail-vluchtplan-ontkoppeld">
                    {vluchtplan.overgeslagenOntkoppeld.map((o) => (
                      <div key={o.kanaalSleutel} className="mail-lezer-ontkoppeld-strook">
                        <span className="mail-kanaal-pil mail-kanaal-pil-ontkoppeld">
                          <Merk merk={o.merk} naam={o.dienstNaam} maat={16} vorm="rond" />
                          <span>{o.uitleg[nl ? 1 : 0]}</span>
                        </span>
                        {opHerverbindKanaal && (
                          <button
                            type="button"
                            className="mail-groep-actie"
                            onClick={() => opHerverbindKanaal(o.kanaalSleutel)}
                          >
                            <RefreshCw size={13} aria-hidden="true" />
                            <span>{t('Перепідключити', 'Opnieuw koppelen')}</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {fout && <p className="mail-gv-fout" role="alert">{fout}</p>}
        </div>
      </div>

      <div className="mail-groep-venster-voet">
        <small>{t(`Обрано: ${actieveAantal} адрес`, `Geselecteerd: ${actieveAantal} adressen`)}</small>
        <div className="mail-groepen-kop-acties">
          <button type="button" className="mail-groep-actie" disabled={verzendBezig} onClick={opSluiten}>
            {t('Скасувати', 'Annuleren')}
          </button>
          <MailScheduleMenu
            lang={taal}
            context={mailGroepVerzoekContext() as { service: string; tabContext: string; sourceOrigin: string }}
            canSchedule={Boolean(
              (onderwerp.trim() || bewaarDraadOnderwerp)
              && (heeftRijkeInhoud(tekst) || bijlagen.length)
              && actieveAantal > 0
              && !(modus === 'open_cc' && openCcGeblokkeerd)
              && (!vluchtplan || vluchtplan.ok),
            )}
            onSchedule={(at) => verstuur(at)}
            busy={verzendBezig}
          />
          <button
            type="button"
            className="mail-groep-actie-primair"
            disabled={verzendBezig || (vluchtplan !== null && !vluchtplan.ok)}
            onClick={() => void verstuur()}
          >
            <Send size={14} aria-hidden="true" />
            <span>
              {verzendBezig
                ? t('Запуск черги…', 'Wachtrij starten…')
                : t(`Надіслати (${actieveAantal})`, `Verzenden (${actieveAantal})`)}
            </span>
          </button>
        </div>
      </div>

      <MailGroepContextMenu menu={ctxMenu} opSluit={() => setCtxMenu(null)} />
      <MailKanaalInfoPopover
        taal={taal}
        doel={kanaalInfo}
        opSluit={() => setKanaalInfo(null)}
        opHerverbind={(sleutel) => {
          if (opHerverbindKanaal) opHerverbindKanaal(sleutel);
        }}
      />
    </Venster>
  );
}
