// Адміністративний чат коментарів випусків оновлення сервера (UITROL-006, R1–R14, прапорець uitrol-opmerkingen-v1).
// Administratief besprekingspaneel per uitrol (UITROL-006, R1–R14, functievlag uitrol-opmerkingen-v1).

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  CheckCheck,
  Clock,
  Download,
  Eye,
  Flag,
  History,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Reply,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  SmilePlus,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import HulpVraag from '../hulp/HulpVraag';
import KluisHulpPopover from '../kluis/KluisHulpZweefvenster';
import Merk from '../merk/Merk';
import { api } from '../platform/client';
import {
  berekenSlaEnEscalatie,
  type OndertekendLeesBewijs,
  type UitrolAanwezigheid,
  type UitrolDiscussieInstellingen,
  type UitrolOpmerking,
  type UitrolOpmerkingVersie,
  type UitrolRol,
  type UitrolToon,
} from '../../shared/uitrol-opmerkingen';
import { datumLang, tr, type Lang } from './typen';
import './uitrol-opmerkingen.css';

const SNEL_EMOJIS = ['👍', '✅', '🔥', '❤️', '👀'] as const;
const TONEN_LIJST: ReadonlyArray<{ id: UitrolToon; uk: string; nl: string }> = [
  { id: 'note', uk: 'Нотатка', nl: 'Notitie' },
  { id: 'ok', uk: 'Підтверджено', nl: 'Bevestigd' },
  { id: 'warn', uk: 'Увага', nl: 'Let op' },
  { id: 'danger', uk: 'Критично', nl: 'Kritiek' },
  { id: 'idea', uk: 'Пропозиція', nl: 'Voorstel' },
];

function rolTekst(lang: Lang, rol: UitrolRol | string): string {
  if (rol === 'owner') return tr(lang, 'Власник', 'Eigenaar');
  if (rol === 'admin') return tr(lang, 'Адміністратор', 'Beheerder');
  if (rol === 'moderator') return tr(lang, 'Модератор', 'Moderator');
  return tr(lang, 'Учасник', 'Deelnemer');
}

function duurKort(lang: Lang, msVal: number): string {
  const sec = Math.max(1, Math.round(msVal / 1000));
  if (sec < 60) return `${sec} ${tr(lang, 'с', 's')}`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} ${tr(lang, 'хв', 'min')}`;
  const uren = Math.floor(min / 60);
  return `${uren} ${tr(lang, 'год', 'u')}`;
}

function speelZachteBevestigingToon(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(18);
    }
  } catch {
    /* вібрація недоступна */
  }
  try {
    const AudioKlas =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioKlas) return;
    const ctx = new AudioKlas();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 520;
    gain.gain.value = 0.03;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 160);
  } catch {
    /* звук недоступний */
  }
}

export type UitrolOpmerkingenPaneelProps = {
  lang: Lang;
  context: Record<string, unknown>;
  uitrolSleutel: string;
  versie: string;
  huidigeGebruikerId?: string;
  huidigeGebruikerNaam?: string;
  onSpringNaarUitrol?: (doelSleutel: string) => void;
};

export default function UitrolOpmerkingenPaneel({
  lang,
  context,
  uitrolSleutel,
  versie,
  huidigeGebruikerId = '',
  onSpringNaarUitrol,
}: UitrolOpmerkingenPaneelProps) {
  const [opmerkingen, setOpmerkingen] = useState<UitrolOpmerking[]>([]);
  const [instellingen, setInstellingen] = useState<UitrolDiscussieInstellingen>({
    uitrolSleutel,
    vertraagdSeconden: 0,
    gedempteDeelnemers: [],
    kopieerBeveiligd: false,
  });
  const [aanwezigheid, setAanwezigheid] = useState<UitrolAanwezigheid[]>([]);
  const [tekst, setTekst] = useState('');
  const [toon, setToon] = useState<UitrolToon>('note');
  const [geplandVoor, setGeplandVoor] = useState('');
  const [antwoordOp, setAntwoordOp] = useState<UitrolOpmerking | null>(null);
  const [bewerkId, setBewerkId] = useState('');
  const [bewerkTekst, setBewerkTekst] = useState('');
  const [meerOpenId, setMeerOpenId] = useState('');
  const [reactieKiezerId, setReactieKiezerId] = useState('');
  const [focusId, setFocusId] = useState('');
  const [zoekOpen, setZoekOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [instelOpen, setInstelOpen] = useState(false);
  const [toonKnopLabels, setToonKnopLabels] = useState(false);
  const [limietMelding, setLimietMelding] = useState('');
  const [liveMelding, setLiveMelding] = useState('');
  const [bezig, setBezig] = useState(false);

  // R7: Стан пошуку
  const [zoekterm, setZoekterm] = useState('');
  const [zoekBereik, setZoekBereik] = useState<'huidig' | 'alle'>('huidig');
  const [zoekAuteur, setZoekAuteur] = useState('alle');
  const [zoekToon, setZoekToon] = useState<UitrolToon | 'alle'>('alle');
  const [zoekVan, setZoekVan] = useState('');
  const [zoekTot, setZoekTot] = useState('');
  const [zoekTreffers, setZoekTreffers] = useState<UitrolOpmerking[] | null>(null);

  // R13: Стан вибіркового експорту
  const [exportFormaat, setExportFormaat] = useState<'json' | 'tekst'>('json');
  const [exportBereik, setExportBereik] = useState<'huidig' | 'alle'>('huidig');

  // R8: Нативні діалоги історії правок і підписаного журналу прочитання
  const versiesDialoogRef = useRef<HTMLDialogElement | null>(null);
  const leesbewijsDialoogRef = useRef<HTMLDialogElement | null>(null);
  const zoekVeldRef = useRef<HTMLInputElement | null>(null);
  const schrijfVeldRef = useRef<HTMLTextAreaElement | null>(null);
  const [versiesData, setVersiesData] = useState<{
    opmerkingId: string;
    vorigeVersies: UitrolOpmerkingVersie[];
    huidig: { tekst: string; toon: UitrolToon; auteurNaam: string; tijd: string };
  } | null>(null);
  const [leesbewijsData, setLeesbewijsData] = useState<OndertekendLeesBewijs | null>(null);
  const [onthuldGeheim, setOnthuldGeheim] = useState<Record<string, string>>({});

  // R14: Захищене утримання 1,2 с перед видаленням
  const [vasthoudId, setVasthoudId] = useState('');
  const [vasthoudPct, setVasthoudPct] = useState(0);
  const vasthoudTimerRef = useRef<number | null>(null);
  const kanaalRef = useRef<BroadcastChannel | null>(null);
  const conceptGeladenRef = useRef(false);

  const toonKennisgeving = useCallback(
    (bericht: string, soort: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      setLiveMelding(bericht);
      emitCanonicalNotice({
        source: 'uitrol',
        kind: soort,
        text: bericht,
      });
    },
    [],
  );

  const laden = useCallback(async () => {
    try {
      const r = (
        await api.post('/api/owner/uitrol/opmerkingen/lijst', {
          ...context,
          uitrolSleutel,
        })
      ).data as {
        opmerkingen: UitrolOpmerking[];
        instellingen: UitrolDiscussieInstellingen;
        concept: string;
        aanwezigheid: UitrolAanwezigheid[];
      };
      setOpmerkingen(r.opmerkingen || []);
      if (r.instellingen) setInstellingen(r.instellingen);
      if (r.aanwezigheid) setAanwezigheid(r.aanwezigheid);
      if (!conceptGeladenRef.current) {
        conceptGeladenRef.current = true;
        if (r.concept) setTekst(r.concept);
      }
      // Автоматична фіксація прочитання видимих коментарів.
      const ongelezenIds = (r.opmerkingen || [])
        .filter((c) => !c.verwijderdOp && (!huidigeGebruikerId || !c.gelezenDoor.some((g) => g.gebruikerId === huidigeGebruikerId)))
        .map((c) => c.id);
      if (ongelezenIds.length > 0) {
        void api
          .post('/api/owner/uitrol/opmerkingen/gelezen', { ...context, opmerkingIds: ongelezenIds })
          .catch(() => undefined);
      }
    } catch {
      /* тихе повторне опитування */
    }
  }, [context, huidigeGebruikerId, uitrolSleutel]);

  useEffect(() => {
    conceptGeladenRef.current = false;
    void laden();
    const iv = window.setInterval(() => {
      if (!document.hidden) {
        void laden();
        void api
          .post('/api/owner/uitrol/opmerkingen/escalatie-controle', { ...context, uitrolSleutel })
          .catch(() => undefined);
      }
    }, 10_000);
    return () => window.clearInterval(iv);
  }, [context, laden, uitrolSleutel]);

  // R9: Канал миттєвої синхронізації набору тексту й чернетки між вкладками оглядача
  useEffect(() => {
    if (typeof BroadcastChannel !== 'function') return undefined;
    const ch = new BroadcastChannel('mr-uitrol-opmerkingen-v1');
    kanaalRef.current = ch;
    ch.onmessage = (ev: MessageEvent) => {
      const d = ev.data as { soort?: string; sleutel?: string; concept?: string; naam?: string; typen?: boolean } | null;
      if (!d || d.sleutel !== uitrolSleutel) return;
      if (d.soort === 'concept' && typeof d.concept === 'string' && document.activeElement !== schrijfVeldRef.current) {
        setTekst(d.concept);
      }
      if (d.soort === 'ververs') {
        void laden();
      }
    };
    return () => {
      ch.close();
      kanaalRef.current = null;
    };
  }, [laden, uitrolSleutel]);

  // R9: Передавання стану набору тексту та збереження чернетки на сервері
  const bijTekstWijziging = (waarde: string) => {
    setTekst(waarde);
    kanaalRef.current?.postMessage({ soort: 'concept', sleutel: uitrolSleutel, concept: waarde });
    void api
      .post('/api/owner/uitrol/opmerkingen/aanwezigheid', {
        ...context,
        uitrolSleutel,
        aanHetTypen: waarde.trim().length > 0,
      })
      .then((res) => {
        const d = res.data as { aanwezigheid?: UitrolAanwezigheid[] };
        if (d?.aanwezigheid) setAanwezigheid(d.aanwezigheid);
      })
      .catch(() => undefined);
    void api
      .post('/api/owner/uitrol/opmerkingen/concept', {
        ...context,
        uitrolSleutel,
        tekst: waarde,
      })
      .catch(() => undefined);
  };

  // R7: Виконання пошуку
  const voerZoekopdrachtUit = useCallback(async () => {
    try {
      const r = (
        await api.post('/api/owner/uitrol/opmerkingen/zoeken', {
          ...context,
          uitrolSleutel,
          zoekterm,
          bereik: zoekBereik,
          auteurId: zoekAuteur,
          toon: zoekToon,
          vanDatum: zoekVan,
          totDatum: zoekTot,
        })
      ).data as { resultaten: UitrolOpmerking[] };
      setZoekTreffers(r.resultaten || []);
    } catch {
      setZoekTreffers([]);
    }
  }, [context, uitrolSleutel, zoekAuteur, zoekBereik, zoekToon, zoekTot, zoekVan, zoekterm]);

  useEffect(() => {
    if (!zoekOpen) return undefined;
    const t = window.setTimeout(() => {
      void voerZoekopdrachtUit();
    }, 180);
    return () => window.clearTimeout(t);
  }, [voerZoekopdrachtUit, zoekOpen]);

  const verzenden = async () => {
    if (!tekst.trim() || bezig) return;
    setBezig(true);
    setLimietMelding('');
    try {
      const r = (
        await api.post('/api/owner/uitrol/opmerkingen/plaatsen', {
          ...context,
          uitrolSleutel,
          versie,
          toon,
          tekst: tekst.trim(),
          antwoordOpId: antwoordOp?.id || null,
          citaatTekst: antwoordOp ? antwoordOp.tekst.slice(0, 240) : '',
          geplandVoor: geplandVoor || undefined,
        })
      ).data as { opmerking: UitrolOpmerking | null; frequentieWaarschuwing?: boolean };
      setTekst('');
      setAntwoordOp(null);
      setGeplandVoor('');
      if (r.frequentieWaarschuwing) {
        setLimietMelding(
          tr(
            lang,
            'Увага: висока частота повідомлень — подальше прискорення тимчасово призупинить публікацію.',
            'Let op: hoge berichtfrequentie — bij verder versnellen volgt een korte pauze.',
          ),
        );
      }
      kanaalRef.current?.postMessage({ soort: 'ververs', sleutel: uitrolSleutel });
      await laden();
      toonKennisgeving(
        geplandVoor
          ? tr(lang, 'Відкладений коментар заплановано.', 'Uitgestelde opmerking ingepland.')
          : tr(lang, 'Коментар додано до обговорення випуску.', 'Opmerking geplaatst bij uitgave.'),
        'success',
      );
    } catch (err) {
      const e = err as { response?: { data?: { error?: string; wachtSeconden?: number } } };
      const code = e.response?.data?.error || '';
      const wacht = e.response?.data?.wachtSeconden || 5;
      if (code === 'FREQUENTIE_BEGRENSD' || code === 'VERTRAAGDE_MODUS_ACTIEF') {
        setLimietMelding(
          tr(
            lang,
            `Захист від спаму: зачекайте ${wacht} с (вашу чернетку й попередні повідомлення збережено).`,
            `Spambeveiliging: wacht ${wacht} s (uw concept en eerdere berichten blijven bewaard).`,
          ),
        );
      } else if (code === 'DEELNEMER_GEDEMPT') {
        setLimietMelding(
          tr(
            lang,
            'Публікацію тимчасово приглушено модератором у цій гілці.',
            'Plaatsen in deze bespreking is tijdelijk gedempt door een moderator.',
          ),
        );
      }
    } finally {
      setBezig(false);
    }
  };

  const bewerkOpslaan = async (opmerkingId: string) => {
    if (!bewerkTekst.trim()) return;
    try {
      await api.post('/api/owner/uitrol/opmerkingen/bewerken', {
        ...context,
        opmerkingId,
        tekst: bewerkTekst.trim(),
      });
      setBewerkId('');
      setBewerkTekst('');
      kanaalRef.current?.postMessage({ soort: 'ververs', sleutel: uitrolSleutel });
      await laden();
      toonKennisgeving(
        tr(
          lang,
          'Коментар оновлено; попередню версію збережено в історії правок.',
          'Opmerking bijgewerkt; vorige versie bewaard in bewerkingsgeschiedenis.',
        ),
        'success',
      );
    } catch {
      /* помилка збереження */
    }
  };

  const openVersiesDialoog = async (opmerkingId: string) => {
    try {
      const r = (
        await api.post('/api/owner/uitrol/opmerkingen/versies', {
          ...context,
          opmerkingId,
        })
      ).data as {
        opmerkingId: string;
        vorigeVersies: UitrolOpmerkingVersie[];
        huidig: { tekst: string; toon: UitrolToon; auteurNaam: string; tijd: string };
      };
      setVersiesData(r);
      setMeerOpenId('');
      window.setTimeout(() => {
        if (versiesDialoogRef.current && !versiesDialoogRef.current.open) {
          versiesDialoogRef.current.showModal();
        }
      }, 20);
    } catch {
      /* не знайдено */
    }
  };

  const openLeesbewijsDialoog = async (opmerkingId: string) => {
    try {
      const r = (
        await api.post('/api/owner/uitrol/opmerkingen/gelezen-export', {
          ...context,
          opmerkingId,
        })
      ).data as OndertekendLeesBewijs;
      setLeesbewijsData(r);
      setMeerOpenId('');
      window.setTimeout(() => {
        if (leesbewijsDialoogRef.current && !leesbewijsDialoogRef.current.open) {
          leesbewijsDialoogRef.current.showModal();
        }
      }, 20);
    } catch {
      /* не знайдено */
    }
  };

  const wisselReactie = async (opmerkingId: string, emoji: string) => {
    try {
      await api.post('/api/owner/uitrol/opmerkingen/reactie', {
        ...context,
        opmerkingId,
        emoji,
      });
      setReactieKiezerId('');
      await laden();
    } catch {
      setLimietMelding(
        tr(lang, 'Обмеження частоти реакцій: зачекайте кілька секунд.', 'Frequentielimiet voor reacties: wacht even.'),
      );
    }
  };

  const wisselVastzetten = async (c: UitrolOpmerking) => {
    await api
      .post('/api/owner/uitrol/opmerkingen/vastzetten', {
        ...context,
        opmerkingId: c.id,
        vastgezet: !c.vastgezet,
      })
      .catch(() => undefined);
    setMeerOpenId('');
    await laden();
  };

  const voerModeratieUit = async (
    handeling: 'vertraagde-modus' | 'deelnemer-dempen' | 'markeer-moderatie' | 'sla-afhandelen',
    extra: Record<string, unknown>,
  ) => {
    await api
      .post('/api/owner/uitrol/opmerkingen/moderatie', {
        ...context,
        uitrolSleutel,
        handeling,
        ...extra,
      })
      .catch(() => undefined);
    setMeerOpenId('');
    await laden();
  };

  // R14: Утримання 1,2 с для м’якого видалення із звуковим/тактильним/екранним підтвердженням
  const startVasthoudenVerwijderen = (opmerkingId: string) => {
    if (vasthoudTimerRef.current) window.clearInterval(vasthoudTimerRef.current);
    const startMs = Date.now();
    setVasthoudId(opmerkingId);
    setVasthoudPct(5);
    vasthoudTimerRef.current = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - startMs) / 1200) * 100));
      setVasthoudPct(pct);
      if (pct >= 100) {
        if (vasthoudTimerRef.current) window.clearInterval(vasthoudTimerRef.current);
        vasthoudTimerRef.current = null;
        setVasthoudId('');
        setVasthoudPct(0);
        speelZachteBevestigingToon();
        void api
          .post('/api/owner/uitrol/opmerkingen/verwijderen', { ...context, opmerkingId })
          .then(() => {
            toonKennisgeving(
              tr(
                lang,
                'Коментар видалено із збереженням запису в журналі аудиту.',
                'Opmerking verwijderd met behoud van auditregistratie.',
              ),
              'info',
            );
            return laden();
          })
          .catch(() => undefined);
      }
    }, 50);
  };

  const annuleerVasthouden = () => {
    if (vasthoudTimerRef.current) window.clearInterval(vasthoudTimerRef.current);
    vasthoudTimerRef.current = null;
    setVasthoudId('');
    setVasthoudPct(0);
  };

  const exporteerSelectie = async () => {
    try {
      const r = (
        await api.post('/api/owner/uitrol/opmerkingen/exporteren', {
          ...context,
          uitrolSleutel,
          bereik: exportBereik,
          formaat: exportFormaat,
          zoekterm,
          auteurId: zoekAuteur,
          toon: zoekToon,
          vanDatum: zoekVan,
          totDatum: zoekTot,
        })
      ).data as { bestandsnaam: string; inhoud: string; totaal: number; ongelezenVermeldingenAantal: number };
      const blob = new Blob([r.inhoud], {
        type: exportFormaat === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = r.bestandsnaam;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      toonKennisgeving(
        tr(
          lang,
          `Вивантажено записів: ${r.totaal} (непрочитаних згадок: ${r.ongelezenVermeldingenAantal}).`,
          `Geëxporteerde berichten: ${r.totaal} (ongelezen vermeldingen: ${r.ongelezenVermeldingenAantal}).`,
        ),
        'success',
      );
    } catch {
      /* помилка експорту */
    }
  };

  const actieveOpmerkingen = useMemo(
    () => opmerkingen.filter((c) => !c.geplandVoor),
    [opmerkingen],
  );
  const zichtbareKaarten = useMemo(
    () => actieveOpmerkingen.filter((c) => !c.verwijderdOp),
    [actieveOpmerkingen],
  );
  const vastgezette = useMemo(
    () => zichtbareKaarten.filter((c) => c.vastgezet),
    [zichtbareKaarten],
  );
  const auteursLijst = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of actieveOpmerkingen) {
      if (c.auteurId && !m.has(c.auteurId)) m.set(c.auteurId, c.auteurNaam || c.auteurId);
    }
    return [...m.entries()];
  }, [actieveOpmerkingen]);

  // R13 + R14 5.5: Клавіатурні скорочення (/, j, k, r, a) та покрокове закриття рівно одного шару за Esc
  const opPaneelToets = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      if (reactieKiezerId) {
        e.preventDefault();
        e.stopPropagation();
        setReactieKiezerId('');
        return;
      }
      if (meerOpenId) {
        e.preventDefault();
        e.stopPropagation();
        setMeerOpenId('');
        return;
      }
      if (bewerkId) {
        e.preventDefault();
        e.stopPropagation();
        setBewerkId('');
        return;
      }
      if (exportOpen) {
        e.preventDefault();
        e.stopPropagation();
        setExportOpen(false);
        return;
      }
      if (instelOpen) {
        e.preventDefault();
        e.stopPropagation();
        setInstelOpen(false);
        return;
      }
      if (zoekOpen) {
        e.preventDefault();
        e.stopPropagation();
        setZoekOpen(false);
        return;
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const doel = e.target as HTMLElement | null;
    if (
      doel &&
      (doel.tagName === 'INPUT' ||
        doel.tagName === 'TEXTAREA' ||
        doel.tagName === 'SELECT' ||
        doel.isContentEditable)
    ) {
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      setZoekOpen(true);
      window.setTimeout(() => zoekVeldRef.current?.focus(), 20);
      return;
    }
    if ((e.key === 'j' || e.key === 'k') && zichtbareKaarten.length > 0) {
      e.preventDefault();
      const idx = zichtbareKaarten.findIndex((c) => c.id === focusId);
      const volgendeIdx =
        e.key === 'j'
          ? idx < 0
            ? 0
            : (idx + 1) % zichtbareKaarten.length
          : idx <= 0
            ? zichtbareKaarten.length - 1
            : idx - 1;
      const gekozen = zichtbareKaarten[volgendeIdx];
      if (gekozen) setFocusId(gekozen.id);
      return;
    }
    if (e.key === 'r' && zichtbareKaarten.length > 0) {
      e.preventDefault();
      const doelId = focusId || zichtbareKaarten[zichtbareKaarten.length - 1]?.id || '';
      if (doelId) setReactieKiezerId((prev) => (prev === doelId ? '' : doelId));
      return;
    }
    if (e.key === 'a' && zichtbareKaarten.length > 0) {
      const gekozen =
        zichtbareKaarten.find((c) => c.id === focusId && (c.toon === 'danger' || c.toon === 'warn')) ||
        zichtbareKaarten.find((c) => !c.slaAfgehandeldDoor && (c.toon === 'danger' || c.toon === 'warn'));
      if (gekozen) {
        e.preventDefault();
        void voerModeratieUit('sla-afhandelen', { opmerkingId: gekozen.id });
      }
    }
  };

  const typendeNamen = aanwezigheid
    .filter((a) => a.aanHetTypen && (!huidigeGebruikerId || a.gebruikerId !== huidigeGebruikerId))
    .map((a) => a.gebruikerNaam);

  const markeerZoekTekst = (inhoud: string) => {
    const q = zoekOpen ? zoekterm.trim() : '';
    if (!q) return inhoud;
    const idx = inhoud.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return inhoud;
    return (
      <>
        {inhoud.slice(0, idx)}
        <mark>{inhoud.slice(idx, idx + q.length)}</mark>
        {inhoud.slice(idx + q.length)}
      </>
    );
  };

  return (
    <section
      className='ut-opm-paneel'
      data-ut-opmerkingen-paneel={uitrolSleutel}
      tabIndex={-1}
      onKeyDown={opPaneelToets}
      aria-label={tr(lang, 'Адміністративне обговорення випуску', 'Administratieve uitrolbespreking')}
    >
      <div className='sr-only' aria-live='polite'>
        {liveMelding}
      </div>

      <header className='ut-opm-kop'>
        <div className='ut-opm-titel-rij'>
          <h3>
            <MessageSquare size={16} aria-hidden='true' />
            <span>{tr(lang, 'Обговорення випуску', 'Bespreking van de uitgave')}</span>
            <span className='ut-opm-rol-pil'>{zichtbareKaarten.length}</span>
            <HulpVraag k='uitrol.opmerkingen.vertraagd' lang={lang} naam={['Сповільнений режим', 'Vertraagde modus']} meer={[['uitrol.opmerkingen.knoplabels', 'Підписи кнопок дій', 'Knoplabels tonen']]} />
          </h3>
          {versie && (
            <span className='ut-opm-rol-pil'>
              <Merk merk='github' maat={13} vorm='gliefje' /> #{versie}
            </span>
          )}
          {instellingen.vertraagdSeconden > 0 && (
            <span className='ut-opm-rol-pil'>
              <Clock size={12} aria-hidden='true' /> {instellingen.vertraagdSeconden} {tr(lang, 'с', 's')}
            </span>
          )}
        </div>

        <div className='ut-opm-kop-knoppen'>
          <button
            type='button'
            className='ut-opm-icoon-knop'
            aria-pressed={zoekOpen}
            data-opm-zoek-knop
            onClick={() => {
              setZoekOpen((v) => !v);
              window.setTimeout(() => zoekVeldRef.current?.focus(), 20);
            }}
            title={tr(lang, 'Пошук у коментарях (/)', 'Zoeken in opmerkingen (/)')}
          >
            <Search size={14} aria-hidden='true' />
            <span>{tr(lang, 'Пошук', 'Zoeken')}</span>
          </button>

          <button
            type='button'
            className='ut-opm-icoon-knop'
            aria-pressed={exportOpen}
            onClick={() => setExportOpen((v) => !v)}
            title={tr(lang, 'Вибірковий експорт історії', 'Selectieve export')}
          >
            <Download size={14} aria-hidden='true' />
          </button>

          <button
            type='button'
            className='ut-opm-icoon-knop'
            aria-pressed={instelOpen}
            onClick={() => setInstelOpen((v) => !v)}
            title={tr(lang, 'Налаштування модерації та підписів', 'Moderatie en knoplabels')}
          >
            <SlidersHorizontal size={14} aria-hidden='true' />
          </button>

          <KluisHulpPopover
            lang={lang}
            doel='uitrol-opmerkingen-sneltoetsen'
            knopLabel={tr(lang, 'Клавіатурні скорочення чату', 'Sneltoetsen voor bespreking')}
          />
        </div>
      </header>

      {/* R7: Повнотекстовий пошук у поточному випуску або в усіх випусках */}
      {zoekOpen && (
        <div className='ut-opm-zoekbalk' role='search' data-opm-zoek-paneel>
          <div className='ut-opm-rij-flex'>
            <input
              ref={zoekVeldRef}
              type='search'
              className='ut-opm-invoer'
              value={zoekterm}
              onChange={(e) => setZoekterm(e.target.value)}
              placeholder={tr(
                lang,
                'Слово, #версія, @учасник або рішення…',
                'Woord, #versie, @deelnemer of besluit…',
              )}
              aria-label={tr(lang, 'Пошук по історії коментарів', 'Zoeken in opmerkingen')}
            />
            <button
              type='button'
              className='ut-opm-icoon-knop'
              aria-pressed={zoekBereik === 'huidig'}
              onClick={() => setZoekBereik('huidig')}
            >
              {tr(lang, 'У цьому випуску', 'In deze uitgave')}
            </button>
            <button
              type='button'
              className='ut-opm-icoon-knop'
              aria-pressed={zoekBereik === 'alle'}
              onClick={() => setZoekBereik('alle')}
            >
              {tr(lang, 'В усіх випусках', 'In alle uitgaven')}
            </button>
          </div>

          <div className='ut-opm-rij-flex'>
            <select
              data-hulp-vrij='filter'
              className='ut-opm-select'
              value={zoekAuteur}
              onChange={(e) => setZoekAuteur(e.target.value)}
              aria-label={tr(lang, 'Фільтр за автором', 'Filter op auteur')}
            >
              <option value='alle'>{tr(lang, 'Усі учасники', 'Alle deelnemers')}</option>
              {auteursLijst.map(([id, naam]) => (
                <option key={id} value={id}>
                  {naam}
                </option>
              ))}
            </select>

            <select
              data-hulp-vrij='filter'
              className='ut-opm-select'
              value={zoekToon}
              onChange={(e) => setZoekToon(e.target.value as UitrolToon | 'alle')}
              aria-label={tr(lang, 'Фільтр за тоном', 'Filter op toon')}
            >
              <option value='alle'>{tr(lang, 'Усі тони', 'Alle tonen')}</option>
              {TONEN_LIJST.map((t) => (
                <option key={t.id} value={t.id}>
                  {lang === 'uk' ? t.uk : t.nl}
                </option>
              ))}
            </select>

            <input
              type='date'
              className='ut-opm-select'
              value={zoekVan}
              onChange={(e) => setZoekVan(e.target.value)}
              aria-label={tr(lang, 'Від дати', 'Vanaf datum')}
            />
            <input
              type='date'
              className='ut-opm-select'
              value={zoekTot}
              onChange={(e) => setZoekTot(e.target.value)}
              aria-label={tr(lang, 'До дати', 'Tot datum')}
            />
          </div>

          {zoekTreffers && (
            <div className='ut-opm-zoek-treffers'>
              {zoekTreffers.length === 0 ? (
                <small className='ut-opm-tijd'>
                  {tr(lang, 'За цим запитом коментарів не знайдено.', 'Geen opmerkingen gevonden.')}
                </small>
              ) : (
                zoekTreffers.map((hit) => (
                  <button
                    key={hit.id}
                    type='button'
                    className='ut-opm-zoek-treffer'
                    onClick={() => {
                      if (hit.uitrolSleutel !== uitrolSleutel && onSpringNaarUitrol) {
                        onSpringNaarUitrol(hit.uitrolSleutel);
                      } else {
                        setFocusId(hit.id);
                      }
                    }}
                  >
                    <span>
                      <b>#{hit.versie || hit.uitrolSleutel}</b> · {hit.auteurNaam}: {hit.tekst.slice(0, 90)}
                    </span>
                    <span className='ut-opm-tijd'>{datumLang(lang, hit.geplaatstOp)}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* R10 + R14: Налаштування сповільненого режиму та видимих підписів дій */}
      {instelOpen && (
        <div className='ut-opm-instelbalk'>
          <div className='ut-opm-rij-flex'>
            <label className='ut-opm-rij-flex'>
              <span>{tr(lang, 'Сповільнений режим:', 'Vertraagde modus:')}</span>
              <select
                data-hulp='uitrol.opmerkingen.vertraagd'
                className='ut-opm-select'
                value={instellingen.vertraagdSeconden}
                onChange={(e) =>
                  void voerModeratieUit('vertraagde-modus', { vertraagdSeconden: Number(e.target.value) })
                }
              >
                <option value={0}>{tr(lang, 'Вимкнено', 'Uit')}</option>
                <option value={10}>10 {tr(lang, 'с', 's')}</option>
                <option value={30}>30 {tr(lang, 'с', 's')}</option>
                <option value={60}>60 {tr(lang, 'с', 's')}</option>
                <option value={120}>120 {tr(lang, 'с', 's')}</option>
              </select>
            </label>

            <label className='ut-opm-rij-flex'>
              <input
                type='checkbox'
                data-hulp='uitrol.opmerkingen.knoplabels'
                checked={toonKnopLabels}
                onChange={(e) => setToonKnopLabels(e.target.checked)}
              />
              <span>{tr(lang, 'Підписи кнопок дій без наведення', 'Knoplabels zonder aanwijzen')}</span>
            </label>
          </div>
        </div>
      )}

      {/* R13: Панель вибіркового експорту */}
      {exportOpen && (
        <div className='ut-opm-exportbalk'>
          <div className='ut-opm-rij-flex'>
            <select
              data-hulp-vrij='keuze'
              className='ut-opm-select'
              value={exportFormaat}
              onChange={(e) => setExportFormaat(e.target.value as 'json' | 'tekst')}
              aria-label={tr(lang, 'Формат вивантаження', 'Exportformaat')}
            >
              <option value='json'>JSON</option>
              <option value='tekst'>{tr(lang, 'Текстовий звіт (.txt)', 'Tekstverslag (.txt)')}</option>
            </select>
            <select
              data-hulp-vrij='filter'
              className='ut-opm-select'
              value={exportBereik}
              onChange={(e) => setExportBereik(e.target.value as 'huidig' | 'alle')}
              aria-label={tr(lang, 'Область вивантаження', 'Exportbereik')}
            >
              <option value='huidig'>{tr(lang, 'Лише цей випуск', 'Alleen deze uitgave')}</option>
              <option value='alle'>{tr(lang, 'Усі випуски', 'Alle uitgaven')}</option>
            </select>
            <button type='button' className='ut-opm-icoon-knop' onClick={() => void exporteerSelectie()}>
              <Download size={14} aria-hidden='true' />
              <span>{tr(lang, 'Вивантажити вибірку', 'Selectie exporteren')}</span>
            </button>
          </div>
        </div>
      )}

      {vastgezette.length > 0 && (
        <div className='ut-opm-vastgezet-strook'>
          <span>
            <Pin size={13} aria-hidden='true' />{' '}
            <b>{tr(lang, 'Закріплено:', 'Vastgezet:')}</b> {vastgezette[vastgezette.length - 1].tekst.slice(0, 110)}
          </span>
          <button
            type='button'
            className='ut-opm-actie-knop'
            onClick={() => setFocusId(vastgezette[vastgezette.length - 1].id)}
          >
            {tr(lang, 'Перейти', 'Tonen')}
          </button>
        </div>
      )}

      {/* Стрічка коментарів */}
      <ol className='ut-opm-lijst'>
        {actieveOpmerkingen.length === 0 && (
          <li className='ut-opm-tijd'>
            {tr(
              lang,
              'Коментарів до цього випуску ще немає — залиште першу нотатку або рішення нижче.',
              'Nog geen opmerkingen bij deze uitgave — plaats hieronder de eerste notitie.',
            )}
          </li>
        )}

        {actieveOpmerkingen.map((c, idx) => {
          if (c.verwijderdOp) {
            return (
              <li key={c.id} className='ut-opm-tijd' data-opm-verwijderd={c.id}>
                {tr(
                  lang,
                  `Коментар видалено (${c.verwijderdDoor || 'адміністратор'} · ${datumLang(lang, c.verwijderdOp)})`,
                  `Opmerking verwijderd (${c.verwijderdDoor || 'beheerder'} · ${datumLang(lang, c.verwijderdOp)})`,
                )}
              </li>
            );
          }

          const latere = actieveOpmerkingen.slice(idx + 1);
          const sla = berekenSlaEnEscalatie(c, latere);
          const isOnline = aanwezigheid.some((a) => a.gebruikerId === c.auteurId && a.online);
          const gegroepeerdeReacties = c.reacties.reduce<Record<string, string[]>>((acc, r) => {
            acc[r.emoji] = acc[r.emoji] || [];
            acc[r.emoji].push(r.gebruikerNaam || r.gebruikerId);
            return acc;
          }, {});

          return (
            <li
              key={c.id}
              className='ut-opm-kaart'
              data-opm-id={c.id}
              data-toon={c.toon}
              data-focus={focusId === c.id ? 'true' : 'false'}
            >
              <div className='ut-opm-kaart-kop'>
                <div className='ut-opm-meta'>
                  <span
                    className='ut-opm-aanwezig-punt'
                    data-online={isOnline ? 'true' : 'false'}
                    title={isOnline ? tr(lang, 'Зараз у мережі', 'Nu actief') : tr(lang, 'Поза мережею', 'Niet actief')}
                  />
                  <b>{c.auteurNaam}</b>
                  <span className='ut-opm-rol-pil'>{rolTekst(lang, c.auteurRol)}</span>
                  <span className='ut-opm-tijd'>{datumLang(lang, c.geplaatstOp)}</span>

                  {(c.bewerktOp || c.versiesAantal > 0) && (
                    <button
                      type='button'
                      className='ut-opm-bewerkt-knop'
                      onClick={() => void openVersiesDialoog(c.id)}
                    >
                      {tr(
                        lang,
                        `(ред. · ${c.versiesAantal + 1} верс.)`,
                        `(bew. · ${c.versiesAantal + 1} vers.)`,
                      )}
                    </button>
                  )}

                  {c.moderatieVlag && (
                    <span className='ut-opm-vlag-pil'>
                      <Flag size={11} aria-hidden='true' /> {tr(lang, 'На перевірці', 'Ter beoordeling')}
                    </span>
                  )}

                  {sla.staat === 'wacht_antwoord' && (
                    <span className='ut-opm-sla-pil' data-staat='wacht' data-opm-sla='wacht'>
                      ⏳ {tr(lang, 'Очікує відповіді', 'Wacht op antwoord')} · {duurKort(lang, sla.verstrekenMs)} →{' '}
                      {rolTekst(lang, sla.doelRol)}
                    </span>
                  )}

                  {sla.staat === 'afgehandeld' && (
                    <span className='ut-opm-sla-pil' data-staat='ok' data-opm-sla='ok'>
                      ✓ {tr(lang, 'Опрацьовано:', 'Afgehandeld:')} {sla.door}
                    </span>
                  )}
                </div>

                {/* R14: Рівно 4 компактні кнопки дій у рядку (Реакція, Відповісти, Змінити/Видалити, ⋯) */}
                <div className='ut-opm-acties'>
                  <button
                    type='button'
                    className='ut-opm-actie-knop'
                    onClick={() => setReactieKiezerId((prev) => (prev === c.id ? '' : c.id))}
                    aria-label={tr(lang, 'Додати реакцію', 'Reactie toevoegen')}
                    title={tr(lang, 'Швидка реакція (r)', 'Snelle reactie (r)')}
                  >
                    <SmilePlus size={14} aria-hidden='true' />
                    {toonKnopLabels && <span>{tr(lang, 'Реакція', 'Reactie')}</span>}
                  </button>

                  <button
                    type='button'
                    className='ut-opm-actie-knop'
                    onClick={() => {
                      setAntwoordOp(c);
                      schrijfVeldRef.current?.focus();
                    }}
                    aria-label={tr(lang, 'Відповісти на коментар', 'Opmerking beantwoorden')}
                    title={tr(lang, 'Відповісти', 'Antwoorden')}
                  >
                    <Reply size={14} aria-hidden='true' />
                    {toonKnopLabels && <span>{tr(lang, 'Відповісти', 'Antwoorden')}</span>}
                  </button>

                  <button
                    type='button'
                    className='ut-opm-actie-knop ut-opm-vasthoud-ring'
                    onPointerDown={() => startVasthoudenVerwijderen(c.id)}
                    onPointerUp={annuleerVasthouden}
                    onPointerLeave={annuleerVasthouden}
                    onPointerCancel={annuleerVasthouden}
                    aria-label={tr(lang, 'Видалити коментар (утримуйте 1,2 с)', 'Verwijderen (1,2 s vasthouden)')}
                    title={tr(lang, 'Утримуйте 1,2 с для видалення', 'Houd 1,2 s ingedrukt om te verwijderen')}
                  >
                    <Trash2 size={14} aria-hidden='true' />
                    {toonKnopLabels && <span>{tr(lang, 'Видалити', 'Wissen')}</span>}
                    {vasthoudId === c.id && (
                      <span className='ut-opm-vasthoud-balk' style={{ width: `${vasthoudPct}%` }} />
                    )}
                  </button>

                  <button
                    type='button'
                    className='ut-opm-actie-knop'
                    aria-expanded={meerOpenId === c.id}
                    onClick={() => setMeerOpenId((prev) => (prev === c.id ? '' : c.id))}
                    aria-label={tr(lang, 'Додаткові дії з коментарем', 'Meer acties')}
                    title={tr(lang, 'Інші дії (⋯)', 'Meer acties (⋯)')}
                  >
                    <MoreHorizontal size={14} aria-hidden='true' />
                    {toonKnopLabels && <span>{tr(lang, 'Ще', 'Meer')}</span>}
                  </button>
                </div>
              </div>

              {reactieKiezerId === c.id && (
                <div className='ut-opm-meer-menu' role='toolbar' aria-label={tr(lang, 'Вибір емодзі', 'Kies emoji')}>
                  {SNEL_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type='button'
                      className='ut-opm-meer-item'
                      onClick={() => void wisselReactie(c.id, em)}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              {c.citaatTekst && <blockquote className='ut-opm-citaat'>{c.citaatTekst}</blockquote>}

              {bewerkId === c.id ? (
                <div className='ut-opm-rij-flex'>
                  <input
                    type='text'
                    className='ut-opm-invoer'
                    value={bewerkTekst}
                    onChange={(e) => setBewerkTekst(e.target.value)}
                    aria-label={tr(lang, 'Текст редагування коментаря', 'Bewerkte opmerkingstekst')}
                  />
                  <button type='button' className='ut-opm-icoon-knop' onClick={() => void bewerkOpslaan(c.id)}>
                    {tr(lang, 'Зберегти', 'Opslaan')}
                  </button>
                  <button type='button' className='ut-opm-icoon-knop' onClick={() => setBewerkId('')}>
                    <X size={14} aria-hidden='true' />
                  </button>
                </div>
              ) : (
                <p className='ut-opm-tekst'>{markeerZoekTekst(c.tekst)}</p>
              )}

              {c.bijlagen.length > 0 && (
                <div className='ut-opm-rij-flex'>
                  {c.bijlagen.map((b) => {
                    const sleutelGeheim = `${c.id}:${b.id}`;
                    const onthuld = onthuldGeheim[sleutelGeheim];
                    return (
                      <span key={b.id} className='ut-opm-rol-pil'>
                        {b.naam}: <code>{onthuld || b.inhoud || b.omvangTekst || ''}</code>
                        {b.soort === 'geheim' && !onthuld && (
                          <button
                            type='button'
                            className='ut-opm-bewerkt-knop'
                            onClick={() => {
                              void api
                                .post('/api/owner/uitrol/opmerkingen/geheim-tonen', {
                                  ...context,
                                  opmerkingId: c.id,
                                  bijlageId: b.id,
                                })
                                .then((res) => {
                                  const d = res.data as { waarde?: string; ttlSeconden?: number };
                                  if (d?.waarde) {
                                    setOnthuldGeheim((prev) => ({ ...prev, [sleutelGeheim]: d.waarde! }));
                                    window.setTimeout(() => {
                                      setOnthuldGeheim((prev) => {
                                        const kopie = { ...prev };
                                        delete kopie[sleutelGeheim];
                                        return kopie;
                                      });
                                    }, (d.ttlSeconden || 15) * 1000);
                                  }
                                })
                                .catch(() => undefined);
                            }}
                          >
                            <Eye size={12} aria-hidden='true' /> {tr(lang, 'Показати', 'Tonen')}
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              )}

              <div className='ut-opm-voet'>
                <div className='ut-opm-reacties'>
                  {Object.entries(gegroepeerdeReacties).map(([em, wieLijst]) => (
                    <button
                      key={em}
                      type='button'
                      className='ut-opm-reactie-pil'
                      title={wieLijst.join(', ')}
                      onClick={() => void wisselReactie(c.id, em)}
                    >
                      <span>{em}</span>
                      <b>{wieLijst.length}</b>
                    </button>
                  ))}
                </div>

                <button
                  type='button'
                  className='ut-opm-bewerkt-knop'
                  onClick={() => void openLeesbewijsDialoog(c.id)}
                  title={tr(lang, 'Підписаний журнал прочитання (SHA-256)', 'Ondertekend leesbewijs (SHA-256)')}
                >
                  <CheckCheck size={13} aria-hidden='true' /> {c.gelezenDoor.length}
                </button>
              </div>

              {/* Другорядні дії у компактному меню «⋯» */}
              {meerOpenId === c.id && (
                <div className='ut-opm-meer-menu' role='menu'>
                  <button
                    type='button'
                    className='ut-opm-meer-item'
                    onClick={() => {
                      setBewerkId(c.id);
                      setBewerkTekst(c.tekst);
                      setMeerOpenId('');
                    }}
                  >
                    <Pencil size={12} aria-hidden='true' /> {tr(lang, 'Редагувати', 'Bewerken')}
                  </button>
                  <button type='button' className='ut-opm-meer-item' onClick={() => void wisselVastzetten(c)}>
                    <Pin size={12} aria-hidden='true' />{' '}
                    {c.vastgezet ? tr(lang, 'Відкріпити', 'Losmaken') : tr(lang, 'Закріпити', 'Vastzetten')}
                  </button>
                  <button type='button' className='ut-opm-meer-item' onClick={() => void openVersiesDialoog(c.id)}>
                    <History size={12} aria-hidden='true' /> {tr(lang, 'Історія правок', 'Bewerkingsgeschiedenis')}
                  </button>
                  <button type='button' className='ut-opm-meer-item' onClick={() => void openLeesbewijsDialoog(c.id)}>
                    <CheckCheck size={12} aria-hidden='true' /> {tr(lang, 'Журнал прочитання', 'Leeslogboek')}
                  </button>
                  <button
                    type='button'
                    className='ut-opm-meer-item'
                    onClick={() => void voerModeratieUit('markeer-moderatie', { opmerkingId: c.id })}
                  >
                    <Flag size={12} aria-hidden='true' />{' '}
                    {c.moderatieVlag
                      ? tr(lang, 'Зняти позначку перевірки', 'Vlag wissen')
                      : tr(lang, 'На модерацію', 'Markeren voor moderatie')}
                  </button>
                  {(c.toon === 'danger' || c.toon === 'warn') && !c.slaAfgehandeldDoor && (
                    <button
                      type='button'
                      className='ut-opm-meer-item'
                      onClick={() => void voerModeratieUit('sla-afhandelen', { opmerkingId: c.id })}
                    >
                      <ShieldAlert size={12} aria-hidden='true' /> {tr(lang, 'Опрацьовано (a)', 'Afgehandeld (a)')}
                    </button>
                  )}
                  {huidigeGebruikerId && c.auteurId !== huidigeGebruikerId && (
                    <button
                      type='button'
                      className='ut-opm-meer-item'
                      onClick={() => void voerModeratieUit('deelnemer-dempen', { doelGebruikerId: c.auteurId })}
                    >
                      <VolumeX size={12} aria-hidden='true' />{' '}
                      {instellingen.gedempteDeelnemers.includes(c.auteurId)
                        ? tr(lang, 'Зняти приглушення автора', 'Dempen opheffen')
                        : tr(lang, 'Приглушити автора в гілці', 'Auteur dempen')}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {typendeNamen.length > 0 && (
        <div className='ut-opm-typen-strook' role='status' data-opm-typen>
          <b>{typendeNamen.join(', ')}</b> {tr(lang, 'зараз пише…', 'is aan het typen…')}
        </div>
      )}

      {limietMelding && (
        <div className='ut-opm-limiet-strook' role='alert' data-opm-limiet>
          <ShieldAlert size={14} aria-hidden='true' />
          <span>{limietMelding}</span>
        </div>
      )}

      {/* Поле написання коментаря */}
      <div className='ut-opm-schrijver'>
        {antwoordOp && (
          <div className='ut-opm-rij-flex'>
            <small className='ut-opm-tijd'>
              ↩ {antwoordOp.auteurNaam}: «{antwoordOp.tekst.slice(0, 70)}»
            </small>
            <button type='button' className='ut-opm-bewerkt-knop' onClick={() => setAntwoordOp(null)}>
              {tr(lang, 'Скасувати відповідь', 'Antwoord wissen')}
            </button>
          </div>
        )}

        <textarea
          ref={schrijfVeldRef}
          className='ut-opm-schrijfveld'
          value={tekst}
          onChange={(e) => bijTekstWijziging(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void verzenden();
            }
          }}
          placeholder={tr(
            lang,
            'Напишіть коментар до випуску (@усі для групової згадки, Enter — надіслати)…',
            'Schrijf een opmerking bij deze uitgave (@iedereen voor groepsvermelding, Enter — plaatsen)…',
          )}
          aria-label={tr(lang, 'Текст нового коментаря до випуску', 'Nieuwe opmerking bij uitgave')}
        />

        <div className='ut-opm-kop'>
          <div className='ut-opm-rij-flex'>
            <select
              data-hulp-vrij='keuze'
              className='ut-opm-select'
              value={toon}
              onChange={(e) => setToon(e.target.value as UitrolToon)}
              aria-label={tr(lang, 'Тон повідомлення', 'Toon van bericht')}
            >
              {TONEN_LIJST.map((t) => (
                <option key={t.id} value={t.id}>
                  {lang === 'uk' ? t.uk : t.nl}
                </option>
              ))}
            </select>

            <input
              type='datetime-local'
              className='ut-opm-select'
              value={geplandVoor}
              onChange={(e) => setGeplandVoor(e.target.value)}
              aria-label={tr(lang, 'Відкладена публікація (необов’язково)', 'Uitgesteld plaatsen (optioneel)')}
              title={tr(lang, 'Відкласти публікацію на вибраний час', 'Opmerking inplannen voor later tijdstip')}
            />
          </div>

          <button
            type='button'
            className='ut-opm-icoon-knop'
            disabled={bezig || !tekst.trim()}
            onClick={() => void verzenden()}
          >
            <Send size={14} aria-hidden='true' />
            <span>
              {geplandVoor ? tr(lang, 'Запланувати', 'Inplannen') : tr(lang, 'Надіслати', 'Plaatsen')}
            </span>
          </button>
        </div>
      </div>

      {/* R8: Нативний <dialog> повної історії правок коментаря */}
      <dialog ref={versiesDialoogRef} className='ut-opm-dialoog' aria-label={tr(lang, 'Історія правок коментаря', 'Bewerkingsgeschiedenis')}>
        {versiesData && (
          <div>
            <div className='ut-opm-kop'>
              <strong>{tr(lang, 'Історія правок коментаря', 'Bewerkingsgeschiedenis van opmerking')}</strong>
              <button
                type='button'
                className='ut-opm-icoon-knop'
                onClick={() => versiesDialoogRef.current?.close()}
              >
                <X size={14} aria-hidden='true' />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.65rem' }}>
              {versiesData.vorigeVersies.map((v) => (
                <div key={v.versieNr} className='ut-opm-kaart'>
                  <small className='ut-opm-tijd'>
                    {tr(lang, `Версія №${v.versieNr} (попередня)`, `Versie #${v.versieNr} (vorige)`)} ·{' '}
                    {datumLang(lang, v.bewaardOp)}
                  </small>
                  <p className='ut-opm-tekst'>{v.oudeTekst}</p>
                </div>
              ))}
              <div className='ut-opm-kaart' data-focus='true'>
                <small className='ut-opm-tijd'>
                  {tr(lang, 'Поточна версія', 'Huidige versie')} · {datumLang(lang, versiesData.huidig.tijd)}
                </small>
                <p className='ut-opm-tekst'>{versiesData.huidig.tekst}</p>
              </div>
            </div>
          </div>
        )}
      </dialog>

      {/* R8: Нативний <dialog> підписаного SHA-256 запису прочитання */}
      <dialog ref={leesbewijsDialoogRef} className='ut-opm-dialoog' aria-label={tr(lang, 'Підписаний журнал прочитання', 'Ondertekend leesbewijs')}>
        {leesbewijsData && (
          <div>
            <div className='ut-opm-kop'>
              <strong>{tr(lang, 'Підписаний журнал прочитання (SHA-256)', 'Ondertekend leesbewijs (SHA-256)')}</strong>
              <button
                type='button'
                className='ut-opm-icoon-knop'
                onClick={() => leesbewijsDialoogRef.current?.close()}
              >
                <X size={14} aria-hidden='true' />
              </button>
            </div>
            <p className='ut-opm-tijd' style={{ wordBreak: 'break-all' }}>
              SHA-256: <code>{leesbewijsData.sha256}</code>
            </p>
            <pre
              style={{
                maxHeight: '190px',
                overflow: 'auto',
                padding: '0.55rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--background)',
                fontSize: '0.74rem',
              }}
            >
              {JSON.stringify(leesbewijsData, null, 2)}
            </pre>
            <div className='ut-opm-rij-flex' style={{ justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type='button'
                className='ut-opm-icoon-knop'
                onClick={() => {
                  const blob = new Blob([JSON.stringify(leesbewijsData, null, 2)], {
                    type: 'application/json;charset=utf-8',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `leesbewijs-${leesbewijsData.opmerkingId}.json`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
                }}
              >
                <Download size={14} aria-hidden='true' />
                <span>{tr(lang, 'Завантажити підписаний JSON', 'Ondertekende JSON downloaden')}</span>
              </button>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
