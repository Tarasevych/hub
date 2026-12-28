// Вбудований нижній термінал швидкої групової та індивідуальної відповіді (MAILGROEP-002).
// Рендериться внизу кожного вікна групи, міні-вікна та внизу відкритого листа без дублювань і тегу нижнього колонтитула.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Forward,
  PenLine,
  RefreshCw,
  Reply,
  ReplyAll,
  Send,
  Users,
} from 'lucide-react';
import {
  OPEN_CC_VEILIGE_GRENS,
  type GroepOntvangerDoel,
  type MailKanaalPaspoort,
  type MailVerzendingModus,
} from '../../shared/mail-aanbieder-grenzen';
import {
  normaliseerAntwoordOnderwerp,
  verzamelDraadOnderwerpenVoorBerichten,
  type MailGroepsverzendingKaart,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import {
  MailOntvangerChipsBalk,
  heeftMailGroepOfBerichtSleep,
  ontleedOntvangerTekst,
  trekOntvangersUitMailSleep,
  verrijkOntvangerMetNaam,
  voegOntvangerToeAanTekst,
  type OntvangerRol,
} from './MailOntvangerChipsVeld';
import { sendRemote } from '../mail-opstel-api';
import { api } from '../platform/client';
import { useLeesVenster } from './LeesVenster';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import {
  bepaalStandaardAfzenderVoorBericht,
  ontcijferAfzenderKeuze,
  OpstelAfzenderRij,
} from './MailOpstelGroepEnBijlagen';
import {
  MAIL_SLEEP_MIME,
  bouwGroepOntvangerKandidaten,
  leesMailGroepApiFout,
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  mailGroepVerzoekContext,
  trekAdresEnNaam,
  useMailGroepenWerkruimte,
} from './mail-groepen-werkruimte-staat';
import {
  mailVerenigdConceptBeheer,
  normaliseerConceptLokaalId,
  schoonVerontreinigdeGroepOnderwerp,
  verenigdeConceptenUitGroepWerkStaat,
  type VerenigdMailConcept,
} from './mail-verenigd-concepten';
import {
  MailVerenigdeOpstelBalk,
  MailVerenigdOnderwerpBlok,
} from './MailVerenigdeOpstelBalk';

import {
  openOpstelDoorsturenBericht,
  openOpstelDoorsturenSectie,
  openOpstelMetVooraf,
} from './MailGroepAntwoordMenuKnop';
import {
  MAIL_BIJLAGE_NAAR_ANTWOORD_EVENT,
  heeftBijlageSleepInDragEvent,
  laadBijlageBlobVeilig,
  leesBijlageSleepGegevens,
  neemWachtendeBijlagenVoorAntwoord,
  stuurMailBijlageDoorAlsNieuwBericht,
  zetActieveBijlageSleep,
  type MailBijlageNaarAntwoordDetail,
  type MailBijlageOpstelItem,
} from './mail-bijlage-acties';
import { leesBase64 } from '../../shared/bestand-lezen';
import MailRijkAntwoordBlok, {
  heeftRijkeInhoud,
  platteTekstUitHtml,
  type MailRijkAntwoordBlokHandle,
} from './MailRijkAntwoordBlok';

type Taal = 'uk' | 'nl';
export type OnderAntwoordDoel = 'groep' | 'subgroep' | 'selectie' | 'bericht' | 'allen';

export type OnderAntwoordSignaal = {
  n: number;
  doel?: OnderAntwoordDoel;
  bericht?: MailOndubbeldBericht | null;
  subgroepId?: string;
};

type Props = {
  taal: Taal;
  groep: MailGroepOverzichtRij | null;
  actieveSubgroep?: MailGroepOverzichtRij | null;
  alleGroepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  bronBerichten: readonly MailOndubbeldBericht[];
  lidmaatschapPerGroep?: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>;
  geselecteerdeBerichtIds?: readonly string[];
  focusBericht?: MailOndubbeldBericht | null;
  openSignaal?: OnderAntwoordSignaal | null;
  standaardOpen?: boolean;
  variant?: 'lezer' | 'venster' | 'in-gesprek';
  vensterId?: string;
  opOpenVolledigPaneel?: (groepId: string) => void;
  opVerzonden?: (verzending?: MailGroepsverzendingKaart) => void;
  opHerverbindKanaal?: (kanaalSleutel: string, email?: string, aanbieder?: string) => void;
};

function verzamelBoomBerichtIds(
  startId: string,
  alleGroepen: readonly MailGroepOverzichtRij[],
  lidmaatschap?: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>,
  gezien = new Set<string>(),
): Set<string> {
  const out = new Set<string>();
  if (!startId || gezien.has(startId)) return out;
  gezien.add(startId);
  const direct = lidmaatschap?.get(startId);
  if (direct) {
    for (const id of direct) out.add(id);
  }
  for (const kind of alleGroepen) {
    if (kind.actief !== false && kind.ouderGroepId === startId) {
      for (const id of verzamelBoomBerichtIds(kind.id, alleGroepen, lidmaatschap, gezien)) {
        out.add(id);
      }
    }
  }
  return out;
}

export default function MailGroepOnderAntwoordBalk({
  taal,
  groep,
  actieveSubgroep = null,
  alleGroepen,
  kanalen,
  bronBerichten,
  lidmaatschapPerGroep,
  geselecteerdeBerichtIds = [],
  focusBericht = null,
  openSignaal = null,
  standaardOpen = false,
  variant = 'lezer',
  vensterId = '',
  opOpenVolledigPaneel,
  opVerzonden,
  opHerverbindKanaal,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const lv = useLeesVenster();
  const werkStaat = useMailGroepenWerkruimte();

  const [open, setOpen] = useState(Boolean(standaardOpen));
  const [doel, setDoel] = useState<OnderAntwoordDoel>(
    groep ? (actieveSubgroep ? 'subgroep' : 'groep') : 'bericht',
  );
  const [subgroepDoel, setSubgroepDoel] = useState<MailGroepOverzichtRij | null>(actieveSubgroep);
  const [berichtDoel, setBerichtDoel] = useState<MailOndubbeldBericht | null>(focusBericht);
  const [modus, setModus] = useState<MailVerzendingModus>(
    groep?.standaardAntwoordModus || 'verborgen_bcc',
  );
  const [vasteAfzenderKanaal, setVasteAfzenderKanaal] = useState(
    groep?.standaardKanaalSleutel || '',
  );
  const [onderwerp, setOnderwerp] = useState('');
  const [bewaarDraadOnderwerp, setBewaarDraadOnderwerp] = useState(true);
  const [extraOnderwerpPils, setExtraOnderwerpPils] = useState<string[]>([]);
  const [extraOndPerEmail, setExtraOndPerEmail] = useState<Record<string, string>>({});
  const [extraDraadPerEmail, setExtraDraadPerEmail] = useState<Record<string, string>>({});
  const [extraGroepIds, setExtraGroepIds] = useState<string[]>([]);
  const [extraBerichtIds, setExtraBerichtIds] = useState<string[]>([]);
  const [extraDraadIds, setExtraDraadIds] = useState<string[]>([]);
  const [actiefConceptId, setActiefConceptId] = useState<string>(() => normaliseerConceptLokaalId());
  const [syncStatus, setSyncStatus] = useState<'idle' | 'lokaal' | 'bezig' | 'server' | 'fout'>('idle');
  const [tekst, setTekst] = useState('');
  const [ontvangerVelden, setOntvangerVelden] = useState<{ to: string; cc: string; bcc: string }>({
    to: '',
    cc: '',
    bcc: '',
  });
  const [ontvangerAangepast, setOntvangerAangepast] = useState(false);
  const [bijlagen, setBijlagen] = useState<MailBijlageOpstelItem[]>([]);
  const [bijlageDropActief, setBijlageDropActief] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [bevestiging, setBevestiging] = useState('');

  const rootRef = useRef<HTMLDivElement | null>(null);
  const rijkEditorRef = useRef<MailRijkAntwoordBlokHandle | null>(null);
  const laatsteSignaalRef = useRef(0);
  const conceptKlaarRef = useRef(false);
  const vorigHersteldVeldenSigRef = useRef('');

  const doelGroepObj =
    (doel === 'subgroep' || doel === 'allen') && subgroepDoel ? subgroepDoel : groep;
  const conceptSleutelGroepId = doelGroepObj?.id || groep?.id || '';
  const serverConcept = conceptSleutelGroepId
    ? werkStaat.antwoordConcepten[conceptSleutelGroepId]
    : undefined;
  const eigenSleutel = conceptSleutelGroepId || focusBericht?.id || 'bericht';
  const verenigdSleutel = conceptSleutelGroepId
    ? `groep:${conceptSleutelGroepId}`
    : focusBericht?.draadId
      ? `draad:${focusBericht.draadId}`
      : `bericht:${focusBericht?.id || 'algemeen'}`;

  useEffect(() => {
    setSubgroepDoel(actieveSubgroep);
    if (!actieveSubgroep && doel === 'subgroep') {
      setDoel(groep ? 'groep' : 'bericht');
    }
  }, [actieveSubgroep?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setBerichtDoel(focusBericht);
  }, [focusBericht?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Під час відкритого нижнього термінала у повноекранному читачі ховаємо нижню смугу швидких дій, щоб не накладалися
  useEffect(() => {
    if (variant === 'venster' || !open) return;
    lv?.zetReplyOpen(true);
    return () => {
      lv?.zetReplyOpen(false);
    };
  }, [open, variant, lv?.zetReplyOpen]);

  const initOnderwerp = (d: OnderAntwoordDoel, _sub: MailGroepOverzichtRij | null, br: MailOndubbeldBericht | null) => {
    if (d === 'bericht' && br?.onderwerp) {
      return normaliseerAntwoordOnderwerp(br.onderwerp, true);
    }
    return '';
  };

  // Завантаження наявної чернетки при відкритті або зміні групи / гілки без втрати «Кому» / «Копія» / «Прихована»
  useEffect(() => {
    conceptKlaarRef.current = false;
    const vc = mailVerenigdConceptBeheer.zoekConceptVoorSleutel(verenigdSleutel);
    const gebruikVc = Boolean(vc && (!serverConcept || serverConcept.gewist || vc.bijgewerktOp >= serverConcept.bijgewerktOp));
    if (gebruikVc && vc) {
      setActiefConceptId(vc.id);
      setModus(vc.modus || doelGroepObj?.standaardAntwoordModus || 'verborgen_bcc');
      setVasteAfzenderKanaal(
        vc.vasteAfzenderKanaal
        || bepaalStandaardAfzenderVoorBericht({
          bericht: berichtDoel || focusBericht,
          groepId: doelGroepObj?.id || groep?.id || '',
          kanalen,
          aliassen: werkStaat.verzendAliassen,
          fallbackKanaalSleutel: doelGroepObj?.standaardKanaalSleutel || '',
        }),
      );
      setOnderwerp(schoonVerontreinigdeGroepOnderwerp(vc.onderwerp));
      setBewaarDraadOnderwerp(vc.bewaarDraadOnderwerp !== false);
      setExtraOnderwerpPils(vc.onderwerpPils || []);
      setExtraOndPerEmail(vc.onderwerpPerEmail || {});
      setExtraDraadPerEmail(vc.draadIdPerEmail || {});
      setExtraGroepIds(vc.extraGroepIds || []);
      setExtraBerichtIds(vc.berichtIds || []);
      setExtraDraadIds(vc.draadIds || []);
      setTekst(vc.html || '');
      if (vc.bijlagen.length) setBijlagen(vc.bijlagen);
      const heeftVelden = Boolean(vc.ontvangerAangepast || vc.to.trim() || vc.cc.trim() || vc.bcc.trim());
      if (heeftVelden) {
        setOntvangerAangepast(true);
        setOntvangerVelden({ to: vc.to, cc: vc.cc, bcc: vc.bcc });
      } else {
        setOntvangerAangepast(false);
        setOntvangerVelden({ to: '', cc: '', bcc: '' });
      }
      setSyncStatus(vc.syncStatus);
    } else if (serverConcept && !serverConcept.gewist) {
      const nid = normaliseerConceptLokaalId(serverConcept.conceptId);
      setActiefConceptId(nid);
      setModus(serverConcept.modus || doelGroepObj?.standaardAntwoordModus || 'verborgen_bcc');
      setVasteAfzenderKanaal(
        serverConcept.vasteAfzenderKanaal
        || bepaalStandaardAfzenderVoorBericht({
          bericht: berichtDoel || focusBericht,
          groepId: doelGroepObj?.id || groep?.id || '',
          kanalen,
          aliassen: werkStaat.verzendAliassen,
          fallbackKanaalSleutel: doelGroepObj?.standaardKanaalSleutel || '',
        }),
      );
      setOnderwerp(schoonVerontreinigdeGroepOnderwerp(serverConcept.onderwerp || '') || initOnderwerp(doel, subgroepDoel, berichtDoel));
      setBewaarDraadOnderwerp(serverConcept.bewaarDraadOnderwerp !== false);
      setExtraOnderwerpPils(serverConcept.onderwerpPils || []);
      setExtraGroepIds(serverConcept.extraGroepIds || []);
      setExtraBerichtIds(serverConcept.extraBerichtIds || []);
      setTekst(serverConcept.tekst || '');
      const herstelde = verenigdeConceptenUitGroepWerkStaat(serverConcept);
      const heeftRolVelden = Boolean(
        serverConcept.ontvangerAangepast
        || serverConcept.toTekst !== undefined
        || serverConcept.ccTekst
        || serverConcept.bccTekst
        || Object.keys(serverConcept.rolPerEmail || {}).length,
      );
      if (heeftRolVelden) {
        setOntvangerAangepast(true);
        setOntvangerVelden(herstelde);
      } else {
        setOntvangerAangepast(false);
      }
      setSyncStatus('server');
    } else {
      setActiefConceptId(normaliseerConceptLokaalId());
      setOnderwerp(initOnderwerp(doel, subgroepDoel, berichtDoel));
      setBewaarDraadOnderwerp(true);
      setExtraOnderwerpPils([]);
      setExtraOndPerEmail({});
      setExtraDraadPerEmail({});
      setExtraGroepIds([]);
      setExtraBerichtIds([]);
      setExtraDraadIds([]);
      setTekst('');
      setOntvangerAangepast(false);
      setModus(doelGroepObj?.standaardAntwoordModus || 'verborgen_bcc');
      setVasteAfzenderKanaal(
        bepaalStandaardAfzenderVoorBericht({
          bericht: berichtDoel || focusBericht,
          groepId: doelGroepObj?.id || groep?.id || '',
          kanalen,
          aliassen: werkStaat.verzendAliassen,
          fallbackKanaalSleutel: doelGroepObj?.standaardKanaalSleutel || '',
        }),
      );
      setSyncStatus('idle');
    }
    const id = window.setTimeout(() => {
      conceptKlaarRef.current = true;
    }, 0);
    return () => window.clearTimeout(id);
  }, [verenigdSleutel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Початкове відновлення збереженої чернетки перенесено нижче, щоб бачити також розрахунок стандартних отримувачів
  // Синхронізацію зі спільною пам’яттю робочого простору розміщено після обчислення berekendeUitgesloten/berekendeExtraTekst.

  const scrollEnFokus = () => {
    const rafId = window.requestAnimationFrame(() => {
      rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      rijkEditorRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(rafId);
  };

  // Післямонтувальний фокус та підпрокручування поля вводу при відкритті термінала чи повторному сигналі
  useEffect(() => {
    if (!open) return;
    return scrollEnFokus();
  }, [open, openSignaal?.n]);

  // Зовнішній тригер «Відповісти цій групі» / «Відповісти підгрупі» / «Відповісти на лист»
  // За увімкненого режиму «Доповнювати Кому» нові отримувачі й теми гілок додаються до відкритої чернетки, не стираючи попередні «Кому» / «Копія».
  useEffect(() => {
    if (!openSignaal || !openSignaal.n || openSignaal.n === laatsteSignaalRef.current) return;
    laatsteSignaalRef.current = openSignaal.n;
    const subMatch = openSignaal.subgroepId
      ? alleGroepen.find((g) => g.id === openSignaal.subgroepId) || actieveSubgroep
      : actieveSubgroep;
    const brMatch = openSignaal.bericht !== undefined ? openSignaal.bericht : focusBericht;
    const nextDoel: OnderAntwoordDoel = openSignaal.doel
      || (brMatch && !groep ? 'bericht' : subMatch ? 'subgroep' : 'groep');

    const snapConcept = mailVerenigdConceptBeheer.momentopname();
    const heeftBestaand =
      open
      || ontvangerAangepast
      || Boolean(ontvangerVelden.cc.trim() || ontvangerVelden.bcc.trim() || heeftRijkeInhoud(tekst));

    if (snapConcept.aanvulModus && heeftBestaand) {
      const bronList: MailOndubbeldBericht[] = [];
      if (brMatch) bronList.push(brMatch);
      else if (nextDoel === 'subgroep' && subMatch) {
        for (const id of verzamelBoomBerichtIds(subMatch.id, alleGroepen, lidmaatschapPerGroep)) {
          const hit = bronBerichten.find((x) => x.id === id);
          if (hit) bronList.push(hit);
        }
      } else if (nextDoel === 'groep' && groep) {
        for (const id of verzamelBoomBerichtIds(groep.id, alleGroepen, lidmaatschapPerGroep)) {
          const hit = bronBerichten.find((x) => x.id === id);
          if (hit) bronList.push(hit);
        }
      } else if (nextDoel === 'selectie') {
        for (const id of geselecteerdeBerichtIds) {
          const hit = bronBerichten.find((x) => x.id === id);
          if (hit) bronList.push(hit);
        }
      }

      const nieuwKands = bronList.length
        ? (nextDoel === 'bericht' && brMatch
            ? (() => {
                const { email, naam } = trekAdresEnNaam(brMatch.van);
                if (email && !eigenAdressen.has(email)) return [{ email, naam }];
                const aan = trekAdresEnNaam(brMatch.aan);
                return aan.email && !eigenAdressen.has(aan.email) ? [{ email: aan.email, naam: aan.naam }] : [];
              })()
            : bouwGroepOntvangerKandidaten(bronList, eigenAdressen))
        : [];

      const genormOnderwerpen: string[] = [];
      const ondMap = { ...extraOndPerEmail };
      const draadMap = { ...extraDraadPerEmail };
      for (const m of bronList) {
        const cleanOnd = m.onderwerp ? normaliseerAntwoordOnderwerp(m.onderwerp, true) : '';
        if (cleanOnd && !genormOnderwerpen.includes(cleanOnd)) genormOnderwerpen.push(cleanOnd);
        const addr = trekAdresEnNaam(m.van);
        if (addr.email && !eigenAdressen.has(addr.email)) {
          if (cleanOnd) ondMap[addr.email] = cleanOnd;
          if (m.draadId) draadMap[addr.email] = m.draadId;
        }
      }

      if (nieuwKands.length || genormOnderwerpen.length) {
        setOntvangerAangepast(true);
        if (nieuwKands.length) {
          setOntvangerVelden((cur) => {
            const alInAndereRol = new Set<string>(
              [...ontleedOntvangerTekst(cur.cc), ...ontleedOntvangerTekst(cur.bcc)].map((x) => x.email.toLowerCase()),
            );
            let nextTo = cur.to;
            for (const c of nieuwKands) {
              if (!alInAndereRol.has(c.email.toLowerCase())) {
                nextTo = voegOntvangerToeAanTekst(nextTo, { naam: c.naam || '', email: c.email });
              }
            }
            return nextTo === cur.to ? cur : { ...cur, to: nextTo };
          });
        }
        if (genormOnderwerpen.length) {
          setExtraOnderwerpPils((prev) => [...new Set([...prev, ...genormOnderwerpen])]);
        }
        setExtraOndPerEmail(ondMap);
        setExtraDraadPerEmail(draadMap);
        if (subMatch && subMatch.id !== groep?.id) {
          setExtraGroepIds((prev) => (prev.includes(subMatch.id) ? prev : [...prev, subMatch.id]));
        }
        if (brMatch?.id) {
          setExtraBerichtIds((prev) => (prev.includes(brMatch.id) ? prev : [...prev, brMatch.id]));
        }
        if (brMatch?.draadId) {
          setExtraDraadIds((prev) => (prev.includes(brMatch.draadId) ? prev : [...prev, brMatch.draadId]));
        }
      }
      setBevestiging('');
      setFout('');
      setOpen(true);
      return;
    }

    setSubgroepDoel(subMatch || null);
    setBerichtDoel(brMatch || null);
    setDoel(nextDoel);
    if (nextDoel === 'allen') {
      setModus('open_cc');
    }
    setOnderwerp((prev) => schoonVerontreinigdeGroepOnderwerp(prev.trim()) || initOnderwerp(nextDoel, subMatch || null, brMatch || null));
    setBevestiging('');
    setFout('');
    setOpen(true);
  }, [openSignaal?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // Підхоплюємо зміни з інших вікон (напр. MailGroepAntwoordPaneel або об'єднання чернеток)
  useEffect(() => {
    if (!conceptKlaarRef.current || !serverConcept || serverConcept.gewist) return;
    const sig = JSON.stringify([
      serverConcept.bijgewerktOp,
      serverConcept.toTekst,
      serverConcept.ccTekst,
      serverConcept.bccTekst,
      serverConcept.onderwerp,
      serverConcept.tekst,
      serverConcept.modus,
      serverConcept.bewaarDraadOnderwerp,
    ]);
    if (vorigHersteldVeldenSigRef.current === sig) return;
    if (serverConcept.bijgewerktOp <= Number(laatstBewaardTsRef.current || 0) + 25) return;
    vorigHersteldVeldenSigRef.current = sig;
    if (serverConcept.conceptId) setActiefConceptId(serverConcept.conceptId);
    setModus(serverConcept.modus || 'verborgen_bcc');
    if (serverConcept.onderwerp !== undefined) setOnderwerp(schoonVerontreinigdeGroepOnderwerp(serverConcept.onderwerp));
    if (typeof serverConcept.bewaarDraadOnderwerp === 'boolean') setBewaarDraadOnderwerp(serverConcept.bewaarDraadOnderwerp);
    setTekst(serverConcept.tekst || '');
    if (serverConcept.toTekst !== undefined || serverConcept.ccTekst !== undefined || serverConcept.bccTekst !== undefined) {
      setOntvangerAangepast(true);
      setOntvangerVelden({
        to: serverConcept.toTekst || '',
        cc: serverConcept.ccTekst || '',
        bcc: serverConcept.bccTekst || '',
      });
    }
  }, [serverConcept?.bijgewerktOp]); // eslint-disable-line react-hooks/exhaustive-deps

  const laatstBewaardTsRef = useRef(0);

  useEffect(() => {
    const pastBijDezeBalk = (d: MailBijlageNaarAntwoordDetail): boolean => {
      const matchVenster = Boolean(d.vensterId && vensterId && d.vensterId === vensterId);
      const matchDoel = Boolean(d.doelSleutel && (d.doelSleutel === eigenSleutel || d.doelSleutel === vensterId || d.doelSleutel === `groep:${groep?.id || ''}`));
      const matchGroep = Boolean(!d.vensterId && !d.doelSleutel && d.groepId && (d.groepId === groep?.id || d.groepId === actieveSubgroep?.id));
      return matchVenster || matchDoel || matchGroep;
    };
    const verwerkBijlageDetail = (d: MailBijlageNaarAntwoordDetail & { verbruikt?: boolean }) => {
      if (!d?.blob || !pastBijDezeBalk(d)) return;
      d.verbruikt = true;
      void leesBase64(d.blob).then((data) => {
        const nid = `vk-${Date.now().toString(36)}-${d.filename}`.slice(0, 120);
        setBijlagen((prev) =>
          prev.some((x) => x.filename === d.filename && x.bytes === d.sizeBytes)
            ? prev
            : [...prev, { id: nid, filename: d.filename, contentType: d.contentType, bytes: d.sizeBytes || d.blob.size, data, blob: d.blob }],
        );
        if (d.doel) {
          setDoel(d.doel);
          if (d.doel === 'allen') setModus('open_cc');
        }
        setOnderwerp((prev) => (prev.trim() ? prev : initOnderwerp(d.doel || doel, subgroepDoel, berichtDoel)));
        setBevestiging('');
        setFout('');
        setOpen(true);
      }).catch(() => undefined);
    };
    neemWachtendeBijlagenVoorAntwoord(pastBijDezeBalk).forEach(verwerkBijlageDetail);
    const opBijlage = (e: Event) => {
      verwerkBijlageDetail((e as CustomEvent<MailBijlageNaarAntwoordDetail & { verbruikt?: boolean }>).detail);
    };
    window.addEventListener(MAIL_BIJLAGE_NAAR_ANTWOORD_EVENT, opBijlage);
    return () => window.removeEventListener(MAIL_BIJLAGE_NAAR_ANTWOORD_EVENT, opBijlage);
  }, [eigenSleutel, vensterId, groep?.id, actieveSubgroep?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const eigenAdressen = useMemo(
    () => new Set(kanalen.map((k) => k.email.toLowerCase()).filter(Boolean)),
    [kanalen],
  );
  const berichtPerId = useMemo(
    () => new Map(bronBerichten.map((b) => [b.id, b])),
    [bronBerichten],
  );
  const kanaalPerSleutel = useMemo(
    () => new Map(kanalen.map((k) => [k.sleutel, k])),
    [kanalen],
  );
  const verbondenKanalen = useMemo(
    () => kanalen.filter((k) => k.status === 'verbonden'),
    [kanalen],
  );

  const berichtenVoorDoel = useMemo(() => {
    if (doel === 'bericht') {
      return berichtDoel ? [berichtDoel] : [];
    }
    if (doel === 'selectie' && geselecteerdeBerichtIds.length > 0) {
      return geselecteerdeBerichtIds
        .map((id) => berichtPerId.get(id))
        .filter((b): b is MailOndubbeldBericht => Boolean(b));
    }
    const targetGid = (doel === 'subgroep' || doel === 'allen') && subgroepDoel ? subgroepDoel.id : groep?.id || '';
    if (!targetGid) return [];
    const ids = verzamelBoomBerichtIds(targetGid, alleGroepen, lidmaatschapPerGroep);
    const list: MailOndubbeldBericht[] = [];
    for (const id of ids) {
      const b = berichtPerId.get(id);
      if (b) list.push(b);
    }
    return list;
  }, [doel, berichtDoel, geselecteerdeBerichtIds, berichtPerId, subgroepDoel, groep, alleGroepen, lidmaatschapPerGroep]);

  const groepBerichtenVoorSamenvatting = useMemo(() => {
    const targetGid = subgroepDoel?.id || groep?.id || '';
    if (!targetGid) return focusBericht ? [focusBericht] : [];
    const ids = verzamelBoomBerichtIds(targetGid, alleGroepen, lidmaatschapPerGroep);
    return [...ids]
      .map((id) => berichtPerId.get(id))
      .filter((b): b is MailOndubbeldBericht => Boolean(b));
  }, [subgroepDoel, groep, alleGroepen, lidmaatschapPerGroep, berichtPerId, focusBericht]);

  const standaardOntvangers = useMemo<GroepOntvangerDoel[]>(() => {
    if (doel === 'bericht' && berichtDoel) {
      const { email, naam } = trekAdresEnNaam(berichtDoel.van);
      if (email && !eigenAdressen.has(email)) {
        return [
          {
            email,
            naam,
            bedrijf: email.split('@')[1] || '',
            bronKanaalSleutel: berichtDoel.accountSleutel,
            bronBerichtId: berichtDoel.id,
            laatsteBerichtCitaat: String(berichtDoel.uittreksel || '').slice(0, 240),
            categorie: berichtDoel.categorie || '',
          },
        ];
      }
      const { email: aanEmail, naam: aanNaam } = trekAdresEnNaam(berichtDoel.aan);
      if (aanEmail && !eigenAdressen.has(aanEmail)) {
        return [
          {
            email: aanEmail,
            naam: aanNaam,
            bedrijf: aanEmail.split('@')[1] || '',
            bronKanaalSleutel: berichtDoel.accountSleutel,
            bronBerichtId: berichtDoel.id,
            laatsteBerichtCitaat: String(berichtDoel.uittreksel || '').slice(0, 240),
            categorie: berichtDoel.categorie || '',
          },
        ];
      }
      return [];
    }
    return bouwGroepOntvangerKandidaten(berichtenVoorDoel, eigenAdressen);
  }, [doel, berichtDoel, berichtenVoorDoel, eigenAdressen]);

  const doelSleutelSig = `${doel}|${doelGroepObj?.id || ''}|${subgroepDoel?.id || ''}|${berichtDoel?.id || ''}|${doel === 'selectie' ? geselecteerdeBerichtIds.join(',') : ''}`;
  const vorigDoelSigRef = useRef('');
  const standaardSig = standaardOntvangers.map((o) => `${o.email}:${o.naam || ''}`).join('|');

  useEffect(() => {
    const doelGewisseld = vorigDoelSigRef.current !== doelSleutelSig;
    vorigDoelSigRef.current = doelSleutelSig;
    if (ontvangerAangepast) return;
    if (!doelGewisseld && ontvangerAangepast) return;

    const vc = mailVerenigdConceptBeheer.zoekConceptOpId(actiefConceptId)
      || mailVerenigdConceptBeheer.zoekConceptVoorSleutel(verenigdSleutel);
    if (vc && (vc.ontvangerAangepast || vc.cc.trim() || vc.bcc.trim() || vc.to.trim())) {
      setOntvangerAangepast(true);
      setOntvangerVelden({ to: vc.to, cc: vc.cc, bcc: vc.bcc });
      return;
    }

    const isGroepConcept = doel !== 'bericht' && Boolean(serverConcept && !serverConcept.gewist);
    if (
      isGroepConcept
      && serverConcept
      && (serverConcept.ontvangerAangepast
        || serverConcept.toTekst !== undefined
        || serverConcept.ccTekst
        || serverConcept.bccTekst
        || Object.keys(serverConcept.rolPerEmail || {}).length)
    ) {
      const hersteld = verenigdeConceptenUitGroepWerkStaat(serverConcept);
      setOntvangerAangepast(true);
      setOntvangerVelden(hersteld);
      return;
    }

    const exclSet = new Set(
      (isGroepConcept ? serverConcept?.uitgeslotenEmails : undefined)?.map((e) => e.toLowerCase()) || [],
    );
    let toStr = '';
    for (const o of standaardOntvangers) {
      if (exclSet.has(o.email.toLowerCase())) continue;
      toStr = voegOntvangerToeAanTekst(toStr, { naam: o.naam || '', email: o.email });
    }
    if (isGroepConcept && serverConcept?.extraAdressenTekst?.trim()) {
      for (const extra of ontleedOntvangerTekst(serverConcept.extraAdressenTekst)) {
        if (extra.geldig) {
          toStr = voegOntvangerToeAanTekst(toStr, { naam: extra.naam, email: extra.email });
        }
      }
    }
    setOntvangerVelden((prev) => (prev.to === toStr && !prev.cc && !prev.bcc ? prev : { to: toStr, cc: '', bcc: '' }));
  }, [doelSleutelSig, standaardSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const samenvattingKandidaten = useMemo(
    () => bouwGroepOntvangerKandidaten(groepBerichtenVoorSamenvatting, eigenAdressen),
    [groepBerichtenVoorSamenvatting, eigenAdressen],
  );

  const afzKeuze = useMemo(
    () => ontcijferAfzenderKeuze(vasteAfzenderKanaal, kanalen, werkStaat.verzendAliassen),
    [vasteAfzenderKanaal, kanalen, werkStaat.verzendAliassen],
  );
  const geselecteerdKanaal =
    afzKeuze.kanaal
    || (doel === 'bericht' && berichtDoel ? kanaalPerSleutel.get(berichtDoel.accountSleutel) : undefined)
    || verbondenKanalen[0]
    || kanalen[0]
    || null;
  const kanaalOntkoppeld = Boolean(geselecteerdKanaal && geselecteerdKanaal.status !== 'verbonden');

  const standaardMap = useMemo(() => {
    const m = new Map<string, GroepOntvangerDoel>();
    for (const o of standaardOntvangers) m.set(o.email.toLowerCase(), o);
    return m;
  }, [standaardOntvangers]);

  const {
    actieveOntvangers,
    rolPerEmail,
    berekendeUitgesloten,
    berekendeExtraTekst,
  } = useMemo(() => {
    const seen = new Set<string>();
    const lijst: GroepOntvangerDoel[] = [];
    const rolMap: Record<string, OntvangerRol> = {};
    const fallbackKanaal =
      vasteAfzenderKanaal || geselecteerdKanaal?.sleutel || verbondenKanalen[0]?.sleutel || kanalen[0]?.sleutel || '';

    const verwerk = (raw: string, bucketRol: OntvangerRol) => {
      for (const item of ontleedOntvangerTekst(raw)) {
        if (!item.geldig) continue;
        const email = item.email.toLowerCase();
        const basis = standaardMap.get(email);
        const effRol: OntvangerRol =
          modus === 'verborgen_bcc' ? (bucketRol === 'cc' ? 'cc' : 'bcc') : bucketRol;
        rolMap[email] = effRol;
        if (seen.has(email)) continue;
        seen.add(email);
        lijst.push(
          basis
            ? {
                ...basis,
                ...(item.naam && item.naam !== basis.naam ? { naam: item.naam } : {}),
              }
            : {
                email,
                naam: item.naam || '',
                bedrijf: email.split('@')[1] || '',
                bronKanaalSleutel: fallbackKanaal,
              },
        );
      }
    };

    verwerk(ontvangerVelden.to, 'to');
    verwerk(ontvangerVelden.cc, 'cc');
    verwerk(ontvangerVelden.bcc, 'bcc');

    const uitgesloten: string[] = [];
    for (const [email] of standaardMap) {
      if (!seen.has(email)) uitgesloten.push(email);
    }
    const extras: string[] = [];
    for (const item of [
      ...ontleedOntvangerTekst(ontvangerVelden.to),
      ...ontleedOntvangerTekst(ontvangerVelden.cc),
      ...ontleedOntvangerTekst(ontvangerVelden.bcc),
    ]) {
      if (item.geldig && !standaardMap.has(item.email.toLowerCase())) {
        extras.push(verrijkOntvangerMetNaam(item.email, item.naam || ''));
      }
    }

    return {
      actieveOntvangers: lijst,
      rolPerEmail: rolMap,
      berekendeUitgesloten: uitgesloten,
      berekendeExtraTekst: extras.join(', '),
    };
  }, [ontvangerVelden, standaardMap, modus, vasteAfzenderKanaal, geselecteerdKanaal?.sleutel, verbondenKanalen, kanalen]);

  const openCcGeblokkeerd = actieveOntvangers.length > OPEN_CC_VEILIGE_GRENS;
  const draadInfo = useMemo(
    () => verzamelDraadOnderwerpenVoorBerichten(berichtenVoorDoel, eigenAdressen),
    [berichtenVoorDoel, eigenAdressen],
  );
  const alleOnderwerpPils = useMemo(
    () => [...new Set([...extraOnderwerpPils, ...draadInfo.uniekeOnderwerpen])],
    [extraOnderwerpPils, draadInfo.uniekeOnderwerpen],
  );
  const gecombineerdOndPerEmail = useMemo(
    () => ({ ...draadInfo.onderwerpPerEmail, ...extraOndPerEmail }),
    [draadInfo.onderwerpPerEmail, extraOndPerEmail],
  );
  const gecombineerdDraadPerEmail = useMemo(
    () => ({ ...draadInfo.draadIdPerEmail, ...extraDraadPerEmail }),
    [draadInfo.draadIdPerEmail, extraDraadPerEmail],
  );
  const rolSig = useMemo(() => JSON.stringify(rolPerEmail), [rolPerEmail]);
  const berekendeUitgeslotenSig = berekendeUitgesloten.join('\u001f');
  const laatstBewaardSigRef = useRef('');

  const heeftEnigeWijziging = Boolean(
    heeftRijkeInhoud(tekst)
    || bijlagen.length > 0
    || ontvangerAangepast
    || ontvangerVelden.cc.trim()
    || ontvangerVelden.bcc.trim()
    || berekendeUitgesloten.length > 0
    || berekendeExtraTekst.trim()
    || onderwerp.trim()
    || extraGroepIds.length > 0,
  );

  // Миттєва синхронізація чернетки в браузерну та серверну пам'ять (навіть коли змінено лише Кому / Копія / Прихована без тексту)
  useEffect(() => {
    if (!conceptKlaarRef.current) return;
    if (!open && !heeftEnigeWijziging) return;
    if (!heeftEnigeWijziging) {
      laatstBewaardSigRef.current = '';
      return;
    }
    const sig = `${actiefConceptId}\u0000${verenigdSleutel}\u0000${doel}\u0000${modus}\u0000${onderwerp}\u0000${bewaarDraadOnderwerp}\u0000${tekst}\u0000${vasteAfzenderKanaal}\u0000${ontvangerVelden.to}\u0000${ontvangerVelden.cc}\u0000${ontvangerVelden.bcc}\u0000${ontvangerAangepast}\u0000${rolSig}\u0000${berekendeUitgeslotenSig}\u0000${berekendeExtraTekst}\u0000${bijlagen.length}`;
    if (laatstBewaardSigRef.current === sig) return;
    laatstBewaardSigRef.current = sig;
    const nu = Date.now();
    laatstBewaardTsRef.current = nu;
    const titel = doelGroepObj
      ? `${doelGroepObj.icoon && !doelGroepObj.icoon.startsWith('eigen:') ? `${doelGroepObj.icoon} ` : ''}${doelGroepObj.naam}`
      : (berichtDoel?.onderwerp || focusBericht?.onderwerp || t('Відповідь', 'Antwoord'));

    const saved = mailVerenigdConceptBeheer.slaConceptOp(
      {
        id: actiefConceptId,
        sleutel: verenigdSleutel,
        titel,
        bronSoort: subgroepDoel ? 'subgroep' : groep ? 'groep' : berichtDoel?.draadId ? 'draad' : 'bericht',
        doel,
        groepId: conceptSleutelGroepId,
        subgroepId: subgroepDoel?.id || '',
        extraGroepIds,
        berichtIds: [...new Set([...(berichtDoel ? [berichtDoel.id] : []), ...extraBerichtIds])],
        draadIds: [...new Set([...(berichtDoel?.draadId ? [berichtDoel.draadId] : []), ...extraDraadIds])],
        modus,
        to: ontvangerVelden.to,
        cc: ontvangerVelden.cc,
        bcc: ontvangerVelden.bcc,
        ontvangerAangepast,
        rolPerEmail,
        uitgeslotenEmails: berekendeUitgesloten,
        onderwerp: schoonVerontreinigdeGroepOnderwerp(onderwerp),
        bewaarDraadOnderwerp,
        onderwerpPils: alleOnderwerpPils,
        onderwerpPerEmail: gecombineerdOndPerEmail,
        draadIdPerEmail: gecombineerdDraadPerEmail,
        html: tekst,
        plainText: platteTekstUitHtml(tekst),
        vasteAfzenderKanaal,
        accountId: afzKeuze.accountId || geselecteerdKanaal?.accountId || '',
        bijlagen,
      },
      { forceerServerNu: ontvangerAangepast && !heeftRijkeInhoud(tekst) },
    );
    if (saved.id !== actiefConceptId) setActiefConceptId(saved.id);
    setSyncStatus(saved.syncStatus);
  }, [
    open,
    heeftEnigeWijziging,
    actiefConceptId,
    verenigdSleutel,
    doel,
    modus,
    onderwerp,
    bewaarDraadOnderwerp,
    tekst,
    vasteAfzenderKanaal,
    ontvangerVelden.to,
    ontvangerVelden.cc,
    ontvangerVelden.bcc,
    ontvangerAangepast,
    rolSig,
    berekendeUitgeslotenSig,
    berekendeExtraTekst,
    bijlagen.length,
    extraGroepIds.length,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!groep && !focusBericht) return null;

  const pasConceptToeInBalk = (vc: VerenigdMailConcept) => {
    setActiefConceptId(vc.id);
    setModus(vc.modus);
    setOnderwerp(schoonVerontreinigdeGroepOnderwerp(vc.onderwerp));
    setBewaarDraadOnderwerp(vc.bewaarDraadOnderwerp !== false);
    if (vc.onderwerpPils.length) setExtraOnderwerpPils(vc.onderwerpPils);
    if (Object.keys(vc.onderwerpPerEmail).length) setExtraOndPerEmail(vc.onderwerpPerEmail);
    if (Object.keys(vc.draadIdPerEmail).length) setExtraDraadPerEmail(vc.draadIdPerEmail);
    setExtraGroepIds(vc.extraGroepIds || []);
    setExtraBerichtIds(vc.berichtIds || []);
    setExtraDraadIds(vc.draadIds || []);
    setOntvangerAangepast(true);
    setOntvangerVelden({ to: vc.to, cc: vc.cc, bcc: vc.bcc });
    setTekst(vc.html || '');
    setBijlagen(vc.bijlagen || []);
    if (vc.vasteAfzenderKanaal) setVasteAfzenderKanaal(vc.vasteAfzenderKanaal);
    setSyncStatus(vc.syncStatus);
    setFout('');
    setBevestiging('');
    setOpen(true);
    window.requestAnimationFrame(() => rijkEditorRef.current?.focus());
  };

  const bouwStandaardToTekst = () => {
    let toStr = '';
    for (const o of standaardOntvangers) {
      toStr = voegOntvangerToeAanTekst(toStr, { naam: o.naam || '', email: o.email });
    }
    return toStr;
  };

  const parkeerEnStartNieuw = () => {
    const nieuw = mailVerenigdConceptBeheer.startNieuwParallelConcept({
      sleutel: `${verenigdSleutel}:${Date.now().toString(36)}`,
      titel: doelGroepObj?.naam || focusBericht?.onderwerp || t('Нова чернетка', 'Nieuw concept'),
      bronSoort: subgroepDoel ? 'subgroep' : groep ? 'groep' : 'bericht',
      groepId: conceptSleutelGroepId,
      subgroepId: subgroepDoel?.id || '',
      vasteAfzenderKanaal,
      accountId: afzKeuze.accountId || geselecteerdKanaal?.accountId || '',
    });
    laatstBewaardSigRef.current = '';
    setActiefConceptId(nieuw.id);
    setTekst('');
    setOnderwerp('');
    setBijlagen([]);
    setOntvangerAangepast(true);
    setOntvangerVelden({ to: '', cc: '', bcc: '' });
    setFout('');
    setBevestiging('');
    window.requestAnimationFrame(() => rijkEditorRef.current?.focus());
  };

  const wisHuidigeConceptBalk = () => {
    mailVerenigdConceptBeheer.wisConcept(actiefConceptId);
    if (conceptSleutelGroepId) mailGroepenWerkruimteBeheer.wisAntwoordConcept(conceptSleutelGroepId);
    laatstBewaardSigRef.current = '';
    setActiefConceptId(normaliseerConceptLokaalId());
    setTekst('');
    setOnderwerp('');
    setBijlagen([]);
    setOntvangerAangepast(false);
    setOntvangerVelden({ to: bouwStandaardToTekst(), cc: '', bcc: '' });
    setExtraOnderwerpPils([]);
    setExtraOndPerEmail({});
    setExtraDraadPerEmail({});
    setExtraGroepIds([]);
    setFout('');
    setBevestiging('');
  };

  const openHuidigInZwevendVenster = () => {
    const schoonOnd = schoonVerontreinigdeGroepOnderwerp(onderwerp) || alleOnderwerpPils[0] || '';
    const saved = mailVerenigdConceptBeheer.slaConceptOp(
      {
        id: actiefConceptId,
        sleutel: verenigdSleutel,
        doel,
        groepId: conceptSleutelGroepId,
        subgroepId: subgroepDoel?.id || '',
        modus,
        to: ontvangerVelden.to,
        cc: ontvangerVelden.cc,
        bcc: ontvangerVelden.bcc,
        ontvangerAangepast: true,
        rolPerEmail,
        uitgeslotenEmails: berekendeUitgesloten,
        onderwerp: schoonOnd,
        bewaarDraadOnderwerp,
        onderwerpPils: alleOnderwerpPils,
        onderwerpPerEmail: gecombineerdOndPerEmail,
        draadIdPerEmail: gecombineerdDraadPerEmail,
        html: tekst,
        plainText: platteTekstUitHtml(tekst),
        vasteAfzenderKanaal,
        bijlagen,
      },
      { forceerServerNu: true },
    );
    openOpstelMetVooraf({
      conceptId: saved.id,
      to: ontvangerVelden.to,
      cc: ontvangerVelden.cc,
      bcc: ontvangerVelden.bcc,
      onderwerp: schoonOnd,
      html: tekst,
      groepIds: conceptSleutelGroepId ? [conceptSleutelGroepId, ...extraGroepIds] : extraGroepIds,
      modus: modus === 'persoonlijk_1op1' ? 'persoonlijk_1op1' : modus === 'open_cc' ? 'cc' : 'verborgen_bcc',
      onderwerpPils: alleOnderwerpPils,
      bewaarDraadOnderwerp,
    });
  };

  const openTerminaalMet = (volgendDoel: OnderAntwoordDoel) => {
    setDoel(volgendDoel);
    if (volgendDoel === 'allen') {
      setModus(openCcGeblokkeerd ? 'verborgen_bcc' : 'open_cc');
    }
    if (!onderwerp.trim()) setOnderwerp(initOnderwerp(volgendDoel, subgroepDoel, berichtDoel));
    setBevestiging('');
    setFout('');
    setOpen(true);
    scrollEnFokus();
  };

  const voegDropBestandToe = async (blob: Blob, filename: string, contentType: string) => {
    try {
      const data = await leesBase64(blob);
      setBijlagen((prev) =>
        prev.some((x) => x.filename === filename && x.bytes === blob.size)
          ? prev
          : [...prev, { id: `vk-${Date.now().toString(36)}-${filename}`.slice(0, 120), filename, contentType, bytes: blob.size, data, blob }],
      );
    } catch {
      setFout(t(`Не вдалося прочитати «${filename}».`, `Kon ‘${filename}’ niet lezen.`));
    }
  };

  const dokDragHandlers = {
    onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
      const types = Array.from(e.dataTransfer?.types || []);
      const isMailSleep =
        heeftMailGroepOfBerichtSleep(e.dataTransfer) ||
        types.includes(MAIL_SLEEP_MIME);
      if (!heeftBijlageSleepInDragEvent(e) && !e.dataTransfer?.files?.length && !isMailSleep) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      if (!bijlageDropActief) setBijlageDropActief(true);
    },
    onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node) && bijlageDropActief) {
        setBijlageDropActief(false);
      }
    },
    onDrop: (e: React.DragEvent<HTMLDivElement>) => {
      const pBijlage = leesBijlageSleepGegevens(e.dataTransfer);
      const mPayload = !pBijlage ? leesMailSleepGegevens(e.dataTransfer) : null;
      const files = e.dataTransfer?.files;
      if (!pBijlage && !mPayload && (!files || !files.length)) return;
      e.preventDefault();
      e.stopPropagation();
      setBijlageDropActief(false);
      zetActieveBijlageSleep(null);
      const targetEl = e.target as HTMLElement | null;
      if (pBijlage) {
        if (targetEl?.closest('[data-mail-onder-antwoord-doorsturen]')) {
          void stuurMailBijlageDoorAlsNieuwBericht({
            context: mailGroepVerzoekContext() as Record<string, string>,
            accountId: pBijlage.accountId || geselecteerdKanaal?.sleutel || '',
            cacheAccountId: pBijlage.cacheAccountId,
            messageId: pBijlage.messageId,
            item: pBijlage.item,
            subject: pBijlage.onderwerp || onderwerp,
            taal,
          });
          return;
        }
        if (targetEl?.closest('.mail-onder-antwoord-meer-knop') && groep && opOpenVolledigPaneel) {
          opOpenVolledigPaneel(doelGroepObj?.id || groep.id);
        }
        const gewenstDoel: OnderAntwoordDoel = targetEl?.closest('[data-mail-onder-antwoord-allen]')
          ? 'allen'
          : (subgroepDoel ? 'subgroep' : groep ? 'groep' : 'bericht');
        void laadBijlageBlobVeilig({
          context: mailGroepVerzoekContext() as Record<string, string>,
          accountId: pBijlage.accountId || geselecteerdKanaal?.sleutel || '',
          cacheAccountId: pBijlage.cacheAccountId,
          messageId: pBijlage.messageId,
          item: pBijlage.item,
        }).then(async (bron) => {
          await voegDropBestandToe(bron.blob, bron.filename, bron.contentType);
          openTerminaalMet(gewenstDoel);
        }).catch(() => undefined);
        return;
      }
      if (mPayload) {
        mailGroepenWerkruimteBeheer.zetActieveSleep(null);
        const contacten = trekOntvangersUitMailSleep(mPayload);
        if (contacten.length) {
          setOntvangerAangepast(true);
          setOntvangerVelden((cur) => {
            let nextTo = cur.to;
            for (const c of contacten) {
              nextTo = voegOntvangerToeAanTekst(nextTo, { naam: c.naam, email: c.email });
            }
            return { ...cur, to: nextTo };
          });
        }
        const gewenstDoel: OnderAntwoordDoel = targetEl?.closest('[data-mail-onder-antwoord-allen]')
          ? 'allen'
          : (subgroepDoel ? 'subgroep' : groep ? 'groep' : 'bericht');
        openTerminaalMet(gewenstDoel);
        return;
      }
      if (files && files.length) {
        void (async () => {
          for (const f of Array.from(files)) {
            await voegDropBestandToe(f, f.name, f.type || 'application/octet-stream');
          }
          openTerminaalMet(subgroepDoel ? 'subgroep' : groep ? 'groep' : 'bericht');
        })();
      }
    },
  };

  const verstuur = async () => {
    if (bezig) return;
    if (!heeftRijkeInhoud(tekst) && !bijlagen.length) {
      setFout(t('Напишіть текст відповіді перед відправкою.', 'Schrijf een antwoordtekst voordat u verzendt.'));
      return;
    }
    if (!actieveOntvangers.length) {
      setFout(t('Оберіть або додайте хоча б одного отримувача.', 'Selecteer of voeg minstens één ontvanger toe.'));
      return;
    }
    const effectiefOnderwerp =
      schoonVerontreinigdeGroepOnderwerp(onderwerp.trim())
      || (bewaarDraadOnderwerp ? (alleOnderwerpPils[0] || '') : '')
      || initOnderwerp(doel, subgroepDoel, berichtDoel)
      || t('Відповідь', 'Antwoord');
    const platteTekst = platteTekstUitHtml(tekst) || (bijlagen.length ? bijlagen.map((b) => b.filename).join(', ') : effectiefOnderwerp);
    const rijkeHtml = heeftRijkeInhoud(tekst)
      ? tekst
      : `<p>${platteTekst.replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`;
    setBezig(true);
    setFout('');
    setBevestiging('');

    try {
      if ((doel === 'bericht' || !doelGroepObj) && actieveOntvangers.length <= 1 && !extraGroepIds.length) {
        const gekozen =
          (afzKeuze.kanaal && afzKeuze.kanaal.status === 'verbonden' ? afzKeuze.kanaal : null)
          || (berichtDoel?.kanaalStatus === 'verbonden' ? kanaalPerSleutel.get(berichtDoel.accountSleutel) || null : null)
          || verbondenKanalen[0]
          || null;
        const kanaalSleutel = gekozen?.sleutel || '';
        if (!kanaalSleutel) {
          setFout(t('Спочатку перепідключіть поштовий канал для відповіді.', 'Koppel eerst het mailkanaal opnieuw om te antwoorden.'));
          return;
        }
        const toWaarde = ontvangerVelden.to.trim()
          || (ontvangerVelden.cc.trim() || ontvangerVelden.bcc.trim()
            ? ''
            : actieveOntvangers.map((o) => verrijkOntvangerMetNaam(o.email, o.naam || '')).join(', '));
        await sendRemote(
          mailGroepVerzoekContext() as { service: string; tabContext: string; sourceOrigin: string },
          {
            accountId: kanaalSleutel,
            localId: actiefConceptId || `g-${Date.now()}`,
            ...(bewaarDraadOnderwerp && berichtDoel?.draadId ? { threadId: berichtDoel.draadId } : {}),
            to: toWaarde,
            cc: ontvangerVelden.cc.trim(),
            bcc: ontvangerVelden.bcc.trim(),
            subject: effectiefOnderwerp,
            plainText: platteTekst,
            html: rijkeHtml,
            ...(afzKeuze.fromAliasEmail
              ? {
                  fromAliasEmail: afzKeuze.fromAliasEmail,
                  ...(afzKeuze.fromDisplayName ? { fromDisplayName: afzKeuze.fromDisplayName } : {}),
                }
              : {}),
            attachments: bijlagen.map((b) => ({
              filename: b.filename,
              contentType: b.contentType,
              data: b.data,
            })),
          },
          `gr-${Date.now()}`,
        );
        mailVerenigdConceptBeheer.wisConcept(actiefConceptId);
        if (conceptSleutelGroepId) mailGroepenWerkruimteBeheer.wisAntwoordConcept(conceptSleutelGroepId);
        setActiefConceptId(normaliseerConceptLokaalId());
        setTekst('');
        setBijlagen([]);
        setBevestiging(t(`Відповідь надіслано (${actieveOntvangers.length})`, `Antwoord verzonden (${actieveOntvangers.length})`));
        opVerzonden?.();
        return;
      }

      if (modus === 'open_cc' && openCcGeblokkeerd) {
        setFout(t(
          `Режим «Відкрито Кому» заблоковано понад ${OPEN_CC_VEILIGE_GRENS} адрес для захисту конфіденційності.`,
          `Open groepsantwoord is boven ${OPEN_CC_VEILIGE_GRENS} adressen geblokkeerd.`,
        ));
        return;
      }

      const groepsDoelId = doelGroepObj?.id || extraGroepIds[0] || '';
      const resp = await api.post('/api/owner/mail/groepen/verzenden', {
        ...mailGroepVerzoekContext(),
        ...(groepsDoelId ? { groepId: groepsDoelId } : {}),
        extraGroepIds: extraGroepIds.filter((id) => id !== groepsDoelId),
        modus,
        onderwerp: schoonVerontreinigdeGroepOnderwerp(onderwerp.trim()),
        bewaarDraadOnderwerp,
        ...(Object.keys(gecombineerdOndPerEmail).length ? { onderwerpPerEmail: gecombineerdOndPerEmail } : {}),
        ...(Object.keys(gecombineerdDraadPerEmail).length ? { draadIdPerEmail: gecombineerdDraadPerEmail } : {}),
        tekst: platteTekst,
        html: rijkeHtml,
        uitgeslotenEmails: berekendeUitgesloten,
        vasteAfzenderKanaalSleutel: afzKeuze.kanaalSleutel || vasteAfzenderKanaal,
        ...(modus !== 'persoonlijk_1op1' && Object.keys(rolPerEmail).length ? { rolPerEmail } : {}),
        ...(afzKeuze.fromAliasEmail
          ? {
              fromAliasEmail: afzKeuze.fromAliasEmail,
              ...(afzKeuze.fromDisplayName ? { fromDisplayName: afzKeuze.fromDisplayName } : {}),
            }
          : {}),
        ...(bijlagen.length
          ? {
              bijlagen: bijlagen.map((b) => ({
                filename: b.filename,
                contentType: b.contentType,
                data: b.data,
              })),
            }
          : {}),
        directUitvoeren: true,
        ontvangers: actieveOntvangers,
      });
      const d = (resp.data || {}) as {
        ok?: boolean;
        fout?: readonly [string, string];
        verzending?: MailGroepsverzendingKaart;
      };
      if (!d.ok || !d.verzending) {
        setFout(leesMailGroepApiFout(d, nl, ['Не вдалося надіслати відповідь групі.', 'Groepsantwoord verzenden is mislukt.']));
        return;
      }
      mailVerenigdConceptBeheer.wisConcept(actiefConceptId);
      if (conceptSleutelGroepId) {
        mailGroepenWerkruimteBeheer.wisAntwoordConcept(conceptSleutelGroepId);
      }
      setActiefConceptId(normaliseerConceptLokaalId());
      setTekst('');
      setBijlagen([]);
      const groepLabelNaam = doelGroepObj?.naam || t('обраним отримувачам', 'geselecteerde ontvangers');
      setBevestiging(
        t(
          `Відправлено: «${groepLabelNaam}» (${actieveOntvangers.length})`,
          `Verzonden naar ‘${groepLabelNaam}’ (${actieveOntvangers.length})`,
        ),
      );
      opVerzonden?.(d.verzending);
    } catch (err) {
      setFout(leesMailGroepApiFout(err, nl, ['Помилка під час відправки відповіді.', 'Fout bij verzenden van antwoord.']));
    } finally {
      setBezig(false);
    }
  };

  const primaireDoelLabel = subgroepDoel
    ? t(`Відповісти підгрупі «${subgroepDoel.naam}»`, `Subgroep ‘${subgroepDoel.naam}’ beantwoorden`)
    : groep
      ? t('Відповісти цій групі', 'Deze groep beantwoorden')
      : focusBericht
        ? (() => {
            const addr = trekAdresEnNaam(focusBericht.van);
            const wie = addr.naam || addr.email || t('відправнику', 'afzender');
            return t(`Відповісти ${wie}`, `${wie} beantwoorden`);
          })()
        : t('Відповісти відправнику', 'Afzender beantwoorden');

  if (!open) {
    const conceptTekst = serverConcept && !serverConcept.gewist ? platteTekstUitHtml(serverConcept.tekst) : '';
    const tellerAantal = geselecteerdeBerichtIds.length > 0 && groep
      ? bouwGroepOntvangerKandidaten(
          geselecteerdeBerichtIds.map((id) => berichtPerId.get(id)).filter((b): b is MailOndubbeldBericht => Boolean(b)),
          eigenAdressen,
        ).length
      : (samenvattingKandidaten.length || (focusBericht ? 1 : 0));

    return (
      <div
        ref={rootRef}
        className={`mail-onder-antwoord-dok is-dicht is-${variant}${bijlageDropActief ? ' is-bijlage-drop-actief' : ''}`}
        data-mail-onder-antwoord-dok={eigenSleutel}
        {...dokDragHandlers}
      >
        <button
          type="button"
          className="mail-groep-actie-primair is-compact mail-onder-antwoord-start"
          data-mail-antwoord-deze-groep={conceptSleutelGroepId || 'bericht'}
          onClick={() => openTerminaalMet(subgroepDoel ? 'subgroep' : groep ? 'groep' : 'bericht')}
        >
          <Reply size={13} aria-hidden="true" />
          <span>{primaireDoelLabel}</span>
        </button>

        <button
          type="button"
          className="mail-wv-actie-pil mail-onder-antwoord-allen-knop"
          data-mail-onder-antwoord-allen="1"
          onClick={() => openTerminaalMet('allen')}
        >
          <ReplyAll size={13} aria-hidden="true" />
          <span>{t('Усім відповісти', 'Allen beantwoorden')}</span>
        </button>

        <button
          type="button"
          className="mail-wv-actie-pil mail-onder-antwoord-doorsturen-knop"
          data-mail-onder-antwoord-doorsturen="1"
          onClick={() => {
            if (focusBericht && !groep) {
              openOpstelDoorsturenBericht({ bericht: focusBericht, taal });
            } else {
              openOpstelDoorsturenSectie({
                titel: subgroepDoel ? `${groep?.naam || ''} · ${subgroepDoel.naam}` : (groep?.naam || focusBericht?.onderwerp || ''),
                berichten: berichtenVoorDoel.length ? berichtenVoorDoel : (focusBericht ? [focusBericht] : []),
                eigenAdressen,
                taal,
              });
            }
          }}
        >
          <Forward size={13} aria-hidden="true" />
          <span>{t('Переслати', 'Doorsturen')}</span>
        </button>

        {geselecteerdeBerichtIds.length > 0 && groep && (
          <button
            type="button"
            className="mail-wv-actie-pil mail-onder-antwoord-selectie-knop"
            onClick={() => openTerminaalMet('selectie')}
          >
            <span>{t(`Вибраним (${geselecteerdeBerichtIds.length})`, `Selectie (${geselecteerdeBerichtIds.length})`)}</span>
          </button>
        )}

        <button
          type="button"
          className="mail-onder-antwoord-prompt"
          onClick={() => openTerminaalMet(subgroepDoel ? 'subgroep' : groep ? 'groep' : 'bericht')}
        >
          <span className="mail-onder-antwoord-prompt-tekst">
            {bijlagen.length > 0
              ? t(`Вкладено файлів: ${bijlagen.length} · ${bijlagen[0].filename}`, `${bijlagen.length} bijlage(n) · ${bijlagen[0].filename}`)
              : conceptTekst
                ? `${t('Чернетка', 'Concept')}: ${conceptTekst.slice(0, 72)}`
                : groep
                  ? t('Написати відповідь групі…', 'Antwoord aan groep schrijven…')
                  : t('Написати відповідь…', 'Antwoord schrijven…')}
          </span>
          <em className="mail-onder-antwoord-teller">
            <Users size={11} aria-hidden="true" />
            <span>{tellerAantal}</span>
          </em>
        </button>

        {groep && opOpenVolledigPaneel && (
          <button
            type="button"
            className="mail-wv-icoon-knop mail-onder-antwoord-meer-knop"
            title={t('Розширений композитор отримувачів і груп', 'Gecombineerde groepscomponist openen')}
            aria-label={t('Розширений композитор групи', 'Gecombineerde groepscomponist')}
            onClick={() => opOpenVolledigPaneel(doelGroepObj?.id || groep.id)}
          >
            <PenLine size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`mail-onder-antwoord-dok is-open is-${variant}${bijlageDropActief ? ' is-bijlage-drop-actief' : ''}`}
      data-mail-onder-antwoord-dok={eigenSleutel}
      data-mail-onder-antwoord-open="1"
      {...dokDragHandlers}
    >
      <div className="mail-onder-antwoord-boven">
        <div className="mail-onder-antwoord-doel-pils" role="group" aria-label={t('Кому відповісти', 'Wie beantwoorden')}>
          {groep && (
            <button
              type="button"
              className={doel === 'groep' ? 'active' : ''}
              onClick={() => setDoel('groep')}
            >
              {t(`Групі «${groep.naam}»`, `Groep ‘${groep.naam}’`)}
            </button>
          )}
          {subgroepDoel && subgroepDoel.id !== groep?.id && (
            <button
              type="button"
              className={doel === 'subgroep' ? 'active' : ''}
              onClick={() => setDoel('subgroep')}
            >
              {t(`Підгрупі «${subgroepDoel.naam}»`, `Subgroep ‘${subgroepDoel.naam}’`)}
            </button>
          )}
          {geselecteerdeBerichtIds.length > 0 && groep && (
            <button
              type="button"
              className={doel === 'selectie' ? 'active' : ''}
              onClick={() => setDoel('selectie')}
            >
              {t(`Вибраним (${geselecteerdeBerichtIds.length})`, `Selectie (${geselecteerdeBerichtIds.length})`)}
            </button>
          )}
          {groep && (
            <button
              type="button"
              className={doel === 'allen' ? 'active' : ''}
              onClick={() => {
                setDoel('allen');
                if (!openCcGeblokkeerd) setModus('open_cc');
              }}
            >
              {t('Усім учасникам листа', 'Alle deelnemers')}
            </button>
          )}
          {berichtDoel && (
            <button
              type="button"
              className={doel === 'bericht' ? 'active' : ''}
              onClick={() => setDoel('bericht')}
            >
              {t('Відправнику листа', 'Afzender van bericht')}
            </button>
          )}
        </div>

        {(doel !== 'bericht' || actieveOntvangers.length > 1 || Boolean(groep)) && (
          <div className="mail-onder-antwoord-modus-pils" role="group" aria-label={t('Режим доставки', 'Verzendmodus')}>
            <button
              type="button"
              className={modus === 'verborgen_bcc' ? 'active' : ''}
              onClick={() => setModus('verborgen_bcc')}
            >
              {t('Приховано BCC', 'Verborgen BCC')}
            </button>
            <button
              type="button"
              className={modus === 'persoonlijk_1op1' ? 'active' : ''}
              onClick={() => setModus('persoonlijk_1op1')}
            >
              {t('Персонально', '1-op-1')}
            </button>
            <button
              type="button"
              className={modus === 'open_cc' ? 'active' : ''}
              disabled={openCcGeblokkeerd}
              onClick={() => setModus('open_cc')}
            >
              {t('Кому / Копія', 'Aan / CC')}
            </button>
          </div>
        )}

        <div className="mail-onder-antwoord-kanaal-wrap">
          <OpstelAfzenderRij
            compact
            verbergLabel
            toonAutoModus={doel !== 'bericht'}
            autoModusLabel={t('Оригінальні канали листів', 'Oorspronkelijke kanalen')}
            taal={taal}
            kanalen={kanalen}
            aliassen={werkStaat.verzendAliassen}
            groepen={alleGroepen}
            groepContextId={doelGroepObj?.id || groep?.id || ''}
            gekozenKanaalSleutel={vasteAfzenderKanaal}
            opKiesKanaal={setVasteAfzenderKanaal}
          />

          {kanaalOntkoppeld && geselecteerdKanaal && opHerverbindKanaal && (
            <button
              type="button"
              className="mail-wv-mini-pil"
              onClick={() => opHerverbindKanaal(geselecteerdKanaal.sleutel, geselecteerdKanaal.email, geselecteerdKanaal.dienstNaam)}
            >
              <RefreshCw size={11} aria-hidden="true" />
              <span>{t('Перепідключити', 'Herverbinden')}</span>
            </button>
          )}

          <button
            type="button"
            className="mail-wv-icoon-knop"
            title={t('Згорнути панель набору', 'Inklappen')}
            aria-label={t('Згорнути термінал відповіді', 'Antwoordbalk inklappen')}
            onClick={() => {
              mailVerenigdConceptBeheer.flushAlleNaarServer();
              setOpen(false);
            }}
          >
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <MailVerenigdeOpstelBalk
        taal={taal}
        compact
        actiefConceptId={heeftEnigeWijziging ? actiefConceptId : ''}
        contextLabel={
          doelGroepObj
            ? `${t('Відповідь у групі', 'Antwoord in groep')}: ${doelGroepObj.icoon && !doelGroepObj.icoon.startsWith('eigen:') ? `${doelGroepObj.icoon} ` : ''}${doelGroepObj.naam}${extraGroepIds.length ? ` (+${extraGroepIds.length})` : ''}`
            : berichtDoel
              ? `${t('Відповідь у гілці', 'Antwoord in gesprek')}: ${normaliseerAntwoordOnderwerp(berichtDoel.onderwerp, true)}`
              : ''
        }
        syncStatus={syncStatus}
        heeftInhoud={heeftEnigeWijziging}
        onKiesConcept={pasConceptToeInBalk}
        onNieuwConcept={parkeerEnStartNieuw}
        onSamengevoegd={pasConceptToeInBalk}
        onWisHuidig={wisHuidigeConceptBalk}
        onOpenInVenster={openHuidigInZwevendVenster}
      />

      <div className="mail-onder-antwoord-komu-rij" data-mail-onder-antwoord-komu="1" data-onder-antwoord-komu-chips="1">
        <MailOntvangerChipsBalk
          taal={taal}
          compact
          to={ontvangerVelden.to}
          cc={ontvangerVelden.cc}
          bcc={ontvangerVelden.bcc}
          disabled={bezig}
          onChange={(next) => {
            setOntvangerAangepast(true);
            setOntvangerVelden(next);
          }}
        />
      </div>

      <MailVerenigdOnderwerpBlok
        taal={taal}
        compact
        onderwerp={onderwerp}
        onChangeOnderwerp={setOnderwerp}
        bewaarDraadOnderwerp={bewaarDraadOnderwerp}
        onChangeBewaarDraadOnderwerp={setBewaarDraadOnderwerp}
        onderwerpPils={alleOnderwerpPils}
        toonBewaarVink={Boolean(doelGroepObj || alleOnderwerpPils.length > 0)}
      />

      <MailRijkAntwoordBlok
        ref={rijkEditorRef}
        compact
        taal={taal}
        waarde={tekst}
        opWijzig={(html) => setTekst(html)}
        placeholder={t(
          'Напишіть текст відповіді тут… (Ctrl+Enter — надіслати)',
          'Schrijf uw antwoord hier… (Ctrl+Enter om te verzenden)',
        )}
        bijlagen={bijlagen}
        opWijzigBijlagen={setBijlagen}
        accountId={afzKeuze.accountId || geselecteerdKanaal?.accountId || ''}
        disabled={bezig}
        opCtrlEnter={() => void verstuur()}
        opFout={setFout}
        veldDataAttribuut={{ 'data-mail-onder-antwoord-veld': '1' }}
        rechtsActies={
          <>
            <span className="mail-onder-antwoord-ontvangers-info">
              {bevestiging ? (
                <strong className="mail-onder-antwoord-ok">
                  <Check size={13} aria-hidden="true" />
                  <span>{bevestiging}</span>
                </strong>
              ) : fout ? (
                <strong className="mail-onder-antwoord-fout" role="alert">{fout}</strong>
              ) : (
                <small title={actieveOntvangers.map((o) => o.email).join(', ')}>
                  {t('Отримувачів', 'Ontvangers')}: <b>{actieveOntvangers.length}</b>
                  {actieveOntvangers.length > 0 && ` · ${actieveOntvangers.slice(0, 2).map((o) => o.email).join(', ')}`}
                  {actieveOntvangers.length > 2 ? ` +${actieveOntvangers.length - 2}` : ''}
                </small>
              )}
            </span>

            <div className="mail-onder-antwoord-knoppen">
              {groep && opOpenVolledigPaneel && (
                <button
                  type="button"
                  className="mail-wv-actie-pil"
                  onClick={() => opOpenVolledigPaneel(doelGroepObj?.id || groep.id)}
                >
                  <Users size={12} aria-hidden="true" />
                  <span>{t('Усі отримувачі', 'Alle ontvangers')}</span>
                </button>
              )}
              <button
                type="button"
                className="mail-groep-actie-primair is-compact"
                data-mail-onder-antwoord-verzend="1"
                disabled={bezig || (!heeftRijkeInhoud(tekst) && !bijlagen.length) || !actieveOntvangers.length}
                onClick={() => void verstuur()}
              >
                <Send size={13} aria-hidden="true" />
                <span>
                  {bezig
                    ? t('Надсилаємо…', 'Verzenden…')
                    : t(`Надіслати (${actieveOntvangers.length})`, `Verzenden (${actieveOntvangers.length})`)}
                </span>
              </button>
            </div>
          </>
        }
      />
    </div>
  );
}
