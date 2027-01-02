// UPD-010 + SITE-001 (P43): глобальний рухомий компактний індикатор фонового завантаження та встановлення оновлень.
// Працює у власному корені React (src/hoofd.tsx) на всіх піддоменах (hub, mail, admin, ai тощо),
// тому процес оновлення не зникає при переході на іншу вкладку або інший піддомен.
// Можливості P43:
// 1) Компактний вузький овальний боксик-капсула (у стилі капсули завантаження сторінки / оновлення пошти).
// 2) Вільне переміщення за край або ручку капсули в будь-яку частину вікна (щоб не перекривати функціональні кнопки на сторінці)
//    із збереженням позиції та швидким поверненням у початкове місце (подвійним натисканням на ручку або кнопкою скидання позиції).
// 3) Кнопка хрестика «✕» із захистом від випадкового натискання (подвійна дія з таймером 5 с):
//    перше натискання на «✕» розширює вузьку овальну капсулу підтвердження («Скасувати завантаження? [Так (5с)] [Ні]» або
//    для вже запущеного серверного встановлення — «Сховати індикатор? [Так (5с)] [Ні]»), і лише повторне підтвердження виконує дію.
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, CheckCircle2, ChevronDown, ChevronUp, CloudDownload, Fingerprint, GripVertical, Loader2, Rocket, RotateCcw, UploadCloud, X, XCircle } from 'lucide-react';
import { routeLang } from '../canoniek-navigatie';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { api } from './client';
import {
  annuleerGithubAchtergrondUpload,
  begrensBandPlek,
  huidigeDienstUitHost,
  startUitrolAchtergrondPolling,
  useUitrolAchtergrond,
  verbergBandEven,
  verversServerAchtergrondStand,
  vraagUploadAfbreken,
  zetBandIngeklapt,
  type BandPlek,
} from './uitrol-achtergrond-beheer';
import './uitrol-achtergrond-band.css';

const mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const UPDATES_URL = 'https://admin.tarasevych.com/updates';
const PLEK_SLEUTEL = 'tsv:uitrol-band-plek:v1';
const GEMELD_SLEUTEL = 'tsv:uitrol-band-gemeld:v1';
const GEMELD_MAX = 120;
const BEVESTIG_SECONDEN = 5;

function leesGemeldeBandSleutels(): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = JSON.parse(localStorage.getItem(GEMELD_SLEUTEL) || '[]');
    return Array.isArray(raw) ? new Set(raw.map(String).filter(Boolean)) : new Set();
  } catch {
    return new Set();
  }
}

function bewaarGemeldeBandSleutel(sleutel: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const lijst = [...leesGemeldeBandSleutels()].filter((k) => k !== sleutel);
    lijst.push(sleutel);
    localStorage.setItem(GEMELD_SLEUTEL, JSON.stringify(lijst.slice(-GEMELD_MAX)));
  } catch { /* приватний режим */ }
}

export { begrensBandPlek, type BandPlek };

function leesOpgeslagenPlek(): BandPlek | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(PLEK_SLEUTEL);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BandPlek;
    if (!parsed || typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return null;
    if (typeof window === 'undefined') return parsed;
    return begrensBandPlek(parsed, window.innerWidth || 390, window.innerHeight || 800);
  } catch {
    return null;
  }
}

function bewaarOpgeslagenPlek(plek: BandPlek | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (plek) sessionStorage.setItem(PLEK_SLEUTEL, JSON.stringify(plek));
    else sessionStorage.removeItem(PLEK_SLEUTEL);
  } catch { /* приватний режим */ }
}

export default function UitrolAchtergrondBand() {
  const lang = routeLang() === 'nl' ? 'nl' : 'uk';
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const snap = useUitrolAchtergrond();
  const bandRef = useRef<HTMLElement | null>(null);
  const sleepRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    basisX: number;
    basisY: number;
    bewogen: boolean;
  } | null>(null);
  const netGesleeptRef = useRef(false);

  const [plek, setPlek] = useState<BandPlek | null>(() => leesOpgeslagenPlek());
  const [sleepActief, setSleepActief] = useState(false);
  const [bevestigSluit, setBevestigSluit] = useState(false);
  const [aftelSec, setAftelSec] = useState(BEVESTIG_SECONDEN);
  const [bezigAnnuleer, setBezigAnnuleer] = useState(false);
  // Vensterbehoud: tussen twee fasen (ophalen → wachten op de passkey → root pakt op → installeren → klaar) is er soms even geen
  // «lopend» item. Het venster mag dan NIET verdwijnen: het houdt de laatste stand vast met «volgende fase», tot echt alles klaar is.
  const laatsteRef = useRef<{ titel: string; kortTitel: string; pct: number | null; soort: 'upload' | 'github' | 'installatie'; ts: number } | null>(null);
  const vorigWachtendRef = useRef(0);
  const [, setTik] = useState(0);
  const heeftLopendOfVast = Boolean(
    snap.lokaal.bezigUpload
    || snap.externLokaal
    || snap.server?.run?.staat === 'bezig'
    || (snap.server?.goedgekeurd?.length ?? 0) > 0
    || (snap.server?.lopendeUploads?.length ?? 0) > 0
    || (snap.server?.githubBezig?.length ?? 0) > 0
    || laatsteRef.current !== null,
  );
  // UITROL-003: не перерендерюємо компонент кожні 3 с у повному простої, коли жодного оновлення не відбувається.
  useEffect(() => {
    if (!heeftLopendOfVast) return undefined;
    const i = window.setInterval(() => setTik((x) => x + 1), 3000);
    return () => window.clearInterval(i);
  }, [heeftLopendOfVast]);

  useEffect(() => startUitrolAchtergrondPolling(), []);

  // UITROL-005 (Б5): живі сповіщення та оновлення дзвіночка на будь-якому маршруті (включно з /updates).
  const gemeldGebeurtenissen = useRef<Set<string>>(leesGemeldeBandSleutels());
  const vorigeRunStaat = useRef<{ id: string; staat: string }>({ id: '', staat: '' });
  useEffect(() => {
    const srv = snap.server;
    if (!srv) return;
    const r = srv.run;
    const wachtVer = srv.laatsteWachtendVersie || '';
    if ((srv.wachtend || 0) > 0 && wachtVer && (!srv.actieveVersie || wachtVer > srv.actieveVersie)) {
      const wSleutel = `wacht:${wachtVer}`;
      if (!gemeldGebeurtenissen.current.has(wSleutel)) {
        gemeldGebeurtenissen.current.add(wSleutel);
        bewaarGemeldeBandSleutel(wSleutel);
        emitCanonicalNotice({
          text: lang === 'uk' ? `Оновлення ${wachtVer} чекає схвалення` : `Update ${wachtVer} wacht op goedkeuring`,
          kind: 'info',
          source: 'uitrol',
          kanaal: 'systeem',
          subdomein: 'systeem',
          topic: `uitrol|wacht|${wachtVer}`,
          meldingId: `uitrol:${wSleutel}`,
          dedupeSeconds: 120,
          link: { href: UPDATES_URL, label: lang === 'uk' ? 'Схвалити' : 'Goedkeuren' },
        });
        window.dispatchEvent(new Event('mijn-ruimte:meldingen-ververs'));
      }
    }
    if (r) {
      const runBijgewerktMs = Date.parse(r.bijgewerkt);
      const runEindeTijd = Number.isFinite(runBijgewerktMs) ? runBijgewerktMs : undefined;
      const netKlaar = vorigeRunStaat.current.id === r.id && vorigeRunStaat.current.staat === 'bezig';
      const nieuwEinde = r.staat !== 'bezig' && (netKlaar || (typeof runEindeTijd === 'number' && Date.now() - runEindeTijd < 45_000));
      vorigeRunStaat.current = { id: r.id, staat: r.staat };
      if (nieuwEinde) {
        const eindSleutel = `run:${r.id}:${r.staat}`;
        if (!gemeldGebeurtenissen.current.has(eindSleutel)) {
          gemeldGebeurtenissen.current.add(eindSleutel);
          bewaarGemeldeBandSleutel(eindSleutel);
          const ok = r.staat === 'klaar';
          emitCanonicalNotice({
            text: ok
              ? (lang === 'uk' ? `Оновлення ${r.versie || ''} встановлено`.trim() : `Update ${r.versie || ''} geïnstalleerd`.trim())
              : (lang === 'uk' ? `Оновлення ${r.versie || ''} не встановлено`.trim() : `Update ${r.versie || ''} mislukt`.trim()),
            explain: (lang === 'uk' ? r.uk : r.nl) || undefined,
            kind: ok ? 'success' : 'error',
            source: 'uitrol',
            kanaal: 'systeem',
            subdomein: 'systeem',
            topic: `uitrol|run|${r.versie || r.id}`,
            meldingId: `uitrol:${eindSleutel}`,
            ...(runEindeTijd ? { createdAt: runEindeTijd } : {}),
            dedupeSeconds: 120,
            link: { href: UPDATES_URL, label: lang === 'uk' ? 'Деталі' : 'Details' },
          });
          window.dispatchEvent(new Event('mijn-ruimte:meldingen-ververs'));
        }
      }
    }
  }, [lang, snap.server?.actieveVersie, snap.server?.run?.id, snap.server?.run?.staat, snap.server?.run?.bijgewerkt, snap.server?.wachtend, snap.server?.laatsteWachtendVersie]);

  // При зміні розміру екрана утримуємо переміщений боксик у видимих межах вікна.
  useEffect(() => {
    if (!plek || typeof window === 'undefined') return;
    const opResize = () => {
      const rect = bandRef.current?.getBoundingClientRect();
      setPlek((huidig) => (huidig ? begrensBandPlek(huidig, window.innerWidth, window.innerHeight, rect?.width || 250, rect?.height || 44) : null));
    };
    window.addEventListener('resize', opResize);
    return () => window.removeEventListener('resize', opResize);
  }, [plek]);

  // Двокрокове підтвердження після натискання на хрестик «✕»: автоматично згортається назад за 5 секунд, якщо не натиснуто вдруге.
  useEffect(() => {
    if (!bevestigSluit) {
      setAftelSec(BEVESTIG_SECONDEN);
      return;
    }
    setAftelSec(BEVESTIG_SECONDEN);
    const interval = window.setInterval(() => {
      setAftelSec((s) => {
        if (s <= 1) {
          setBevestigSluit(false);
          return BEVESTIG_SECONDEN;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [bevestigSluit]);

  if (snap.verborgenTot && Date.now() < snap.verborgenTot) {
    return null;
  }

  const lokaal = snap.lokaal.bezigUpload ? snap.lokaal : null;
  const extern = !lokaal && snap.externLokaal && Date.now() - snap.externLokaal.tijd <= 15_000 ? snap.externLokaal : null;
  const run = snap.server?.run && snap.server.run.staat === 'bezig' ? snap.server.run : null;
  const goedgekeurd = snap.server?.goedgekeurd?.[0] || null;
  const ghBezig = snap.server?.githubBezig?.[0] || null;
  const srvUpload = !lokaal && !extern ? snap.server?.lopendeUploads?.[0] || null : null;
  if (vorigWachtendRef.current > 0 && (snap.server?.wachtend || 0) === 0 && !goedgekeurd && !run && !lokaal && !ghBezig && !srvUpload) {
    laatsteRef.current = null;
  }
  vorigWachtendRef.current = snap.server?.wachtend || 0;

  let titel = '';
  let kortTitel = '';
  let detail = '';
  let pct: number | null = null;
  let soort: 'upload' | 'github' | 'installatie' = 'installatie';
  let kanEchtAnnuleren = false;
  let vastgehouden = false;

  if (run) {
    soort = 'installatie';
    pct = Math.max(0, Math.min(100, Number(run.pct || 0)));
    titel = t(`Встановлення ${run.versie || 'оновлення'}`, `Installatie van ${run.versie || 'update'}`);
    kortTitel = t(`Встановлення ${run.versie || ''}`.trim(), `Installatie ${run.versie || ''}`.trim());
    detail = (lang === 'uk' ? run.uk : run.nl) || t('Сервер виконує розгортання у фоні.', 'De server voert de uitrol op de achtergrond uit.');
    kanEchtAnnuleren = false;
  } else if (goedgekeurd) {
    soort = 'installatie';
    pct = null;
    titel = t(`Оновлення ${goedgekeurd.versie} схвалено`, `Update ${goedgekeurd.versie} goedgekeurd`);
    kortTitel = t(`Схвалено ${goedgekeurd.versie}`, `Goedgekeurd ${goedgekeurd.versie}`);
    detail = t('Сервер щойно підхоплює пакунок для встановлення…', 'De server pakt het pakket zo op voor installatie…');
    kanEchtAnnuleren = false;
  } else if (lokaal) {
    soort = 'upload';
    pct = lokaal.voortgang ?? 0;
    titel = t(`Завантаження ${lokaal.versie || lokaal.bestandNaam}`, `Uploaden van ${lokaal.versie || lokaal.bestandNaam}`);
    kortTitel = t(`Завантаження ${lokaal.versie || ''}`.trim(), `Uploaden ${lokaal.versie || ''}`.trim());
    detail = t(
      `Передано ${mb(lokaal.verzonden)} з ${mb(lokaal.grootte)}. Можна перемикати вкладки адмінки — не закривайте цю вкладку до завершення.`,
      `${mb(lokaal.verzonden)} van ${mb(lokaal.grootte)} verzonden. U kunt tussen beheertabs wisselen — sluit dit tabblad niet voor het klaar is.`,
    );
    kanEchtAnnuleren = true;
  } else if (extern) {
    soort = 'upload';
    pct = extern.pct;
    titel = t(`Завантаження ${extern.versie || extern.bestandNaam}`, `Uploaden van ${extern.versie || extern.bestandNaam}`);
    kortTitel = t(`Завантаження ${extern.versie || ''}`.trim(), `Uploaden ${extern.versie || ''}`.trim());
    detail = t(
      `Триває в іншій вкладці: ${mb(extern.verzonden)} з ${mb(extern.bytes)}.`,
      `Loopt in een ander tabblad: ${mb(extern.verzonden)} van ${mb(extern.bytes)}.`,
    );
    kanEchtAnnuleren = false;
  } else if (ghBezig) {
    soort = 'github';
    pct = typeof ghBezig.pct === 'number' ? Math.max(0, Math.min(100, ghBezig.pct)) : null;
    const isVoorcontrole = ghBezig.fase === 'voorcontrole' || ghBezig.fase === 'klaar' || pct === 100;
    titel = isVoorcontrole
      ? t(`Перевірка сайту (${ghBezig.versie || ghBezig.tag})`, `Voorcontrole (${ghBezig.versie || ghBezig.tag})`)
      : t(`Завантаження з GitHub (${ghBezig.versie || ghBezig.tag})`, `Ophalen uit GitHub (${ghBezig.versie || ghBezig.tag})`);
    kortTitel = isVoorcontrole
      ? t(`Перевірка ${ghBezig.versie || ghBezig.tag}`, `Controle ${ghBezig.versie || ghBezig.tag}`)
      : t(`GitHub ${ghBezig.versie || ghBezig.tag}`, `GitHub ${ghBezig.versie || ghBezig.tag}`);
    const bytesTekst = ghBezig.totaalBytes && ghBezig.totaalBytes > 0
      ? `${mb(ghBezig.ontvangenBytes || 0)} / ${mb(ghBezig.totaalBytes)} · `
      : '';
    const liveSub = (lang === 'uk' ? (ghBezig.substapUk || ghBezig.uk) : (ghBezig.substapNl || ghBezig.nl))
      || t('Сервер завантажує й перевіряє випуск у фоні.', 'De server haalt de release op de achtergrond op en controleert die.');
    detail = `${bytesTekst}${liveSub}`;
    kanEchtAnnuleren = !isVoorcontrole;
  } else if (srvUpload) {
    soort = 'upload';
    pct = srvUpload.pct;
    titel = t(`Завантаження ${srvUpload.versie} на сервер`, `Uploaden van ${srvUpload.versie} naar server`);
    kortTitel = t(`Завантаження ${srvUpload.versie}`, `Uploaden ${srvUpload.versie}`);
    detail = t(
      `${srvUpload.voorbereider ? `${srvUpload.voorbereider} · ` : ''}${mb(srvUpload.ontvangen)} з ${mb(srvUpload.bytes)}`,
      `${srvUpload.voorbereider ? `${srvUpload.voorbereider} · ` : ''}${mb(srvUpload.ontvangen)} van ${mb(srvUpload.bytes)}`,
    );
    kanEchtAnnuleren = true;
  } else if ((snap.server?.wachtend || 0) > 0) {
    soort = 'installatie';
    pct = null;
    const v = snap.server?.laatsteWachtendVersie || '';
    titel = t(`Оновлення ${v} чекає вашого підтвердження`.replace('  ', ' '), `Update ${v} wacht op uw bevestiging`.replace('  ', ' '));
    kortTitel = t('Чекає підтвердження', 'Wacht op bevestiging');
    detail = t('Підтвердіть встановлення ключем доступу на сторінці «Оновлення».', 'Bevestig de installatie met uw passkey op de pagina «Updates».');
    kanEchtAnnuleren = false;
  } else if (snap.server?.run && snap.server.run.staat !== 'bezig' && Date.now() - Date.parse(snap.server.run.bijgewerkt) < 45_000) {
    const r = snap.server.run;
    soort = 'installatie';
    const gelukt = r.staat === 'klaar';
    pct = gelukt ? 100 : Math.max(0, Math.min(100, Number(r.pct || 0)));
    titel = gelukt ? t(`Встановлення ${r.versie || ''} завершено`.replace('  ', ' '), `Installatie ${r.versie || ''} voltooid`.replace('  ', ' ')) : t(`Встановлення ${r.versie || ''} не вдалося`.replace('  ', ' '), `Installatie ${r.versie || ''} mislukt`.replace('  ', ' '));
    kortTitel = gelukt ? t('Встановлено', 'Geïnstalleerd') : t('Не вдалося', 'Mislukt');
    detail = (lang === 'uk' ? r.uk : r.nl) || (gelukt ? t('Усі етапи завершено.', 'Alle fasen zijn afgerond.') : t('Подробиці — на сторінці «Оновлення».', 'Details staan op de pagina «Updates».'));
    kanEchtAnnuleren = false;
    laatsteRef.current = null; // eindstand: daarna mag het venster verdwijnen
  } else if (laatsteRef.current && Date.now() - laatsteRef.current.ts < 180_000) {
    const l = laatsteRef.current;
    soort = l.soort; pct = l.pct; titel = l.titel; kortTitel = l.kortTitel;
    detail = t('Очікуємо наступний етап — процес триває, нічого робити не потрібно.', 'We wachten op de volgende fase — het proces loopt door, u hoeft niets te doen.');
    kanEchtAnnuleren = false;
    vastgehouden = true;
  } else {
    return null;
  }
  if (!vastgehouden && titel && !(snap.server?.run && snap.server.run.staat !== 'bezig' && !run)) laatsteRef.current = { titel, kortTitel, pct, soort, ts: Date.now() };

  const isMensenWacht = !vastgehouden && !run && !goedgekeurd && !lokaal && !extern && !ghBezig && !srvUpload && (snap.server?.wachtend || 0) > 0;
  const isAfgerond = !vastgehouden && !run && !goedgekeurd && !lokaal && !extern && !ghBezig && !srvUpload && (snap.server?.wachtend || 0) === 0 && Boolean(snap.server?.run && snap.server.run.staat !== 'bezig');
  const Icoon = isMensenWacht ? Fingerprint : isAfgerond ? (snap.server?.run?.staat === 'klaar' ? CheckCircle2 : XCircle) : soort === 'github' ? CloudDownload : soort === 'upload' ? UploadCloud : Rocket;
  const opUpdatesPagina = typeof window !== 'undefined'
    && window.location.hostname.startsWith('admin.')
    && window.location.pathname.startsWith('/updates');

  const naarUpdates = () => {
    if (opUpdatesPagina) {
      window.dispatchEvent(new CustomEvent('tsv:uitrol-nav', {
        detail: { tab: 'overzicht', anker: soort === 'installatie' ? 'ut-live-titel' : 'uitrol-upload-anchor' },
      }));
      return;
    }
    if (lokaal) {
      window.open(UPDATES_URL, '_blank', 'noopener');
      return;
    }
    window.location.href = UPDATES_URL;
  };

  const herstelStandaardPlek = () => {
    setPlek(null);
    bewaarOpgeslagenPlek(null);
  };

  const bijPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const doel = e.target as HTMLElement | null;
    if (doel?.closest('button, a, input') && !doel.closest('[data-ut-band-greep]')) return;
    const el = bandRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    sleepRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      basisX: rect.left,
      basisY: rect.top,
      bewogen: false,
    };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ігноруємо */ }
  };

  const bijPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = sleepRef.current;
    if (!s || s.pointerId !== e.pointerId || typeof window === 'undefined') return;
    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;
    if (!s.bewogen && Math.hypot(dx, dy) < 5) return;
    s.bewogen = true;
    netGesleeptRef.current = true;
    setSleepActief(true);
    const rect = bandRef.current?.getBoundingClientRect();
    const volgende = begrensBandPlek(
      { x: s.basisX + dx, y: s.basisY + dy },
      window.innerWidth,
      window.innerHeight,
      rect?.width || 250,
      rect?.height || 44,
    );
    setPlek(volgende);
  };

  const bijPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const s = sleepRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    sleepRef.current = null;
    setSleepActief(false);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ігноруємо */ }
    if (s.bewogen && plek) {
      bewaarOpgeslagenPlek(plek);
      window.setTimeout(() => { netGesleeptRef.current = false; }, 120);
    } else {
      netGesleeptRef.current = false;
    }
  };

  const voerBevestigdeSluitActieUit = async () => {
    if (bezigAnnuleer) return;
    setBezigAnnuleer(true);
    laatsteRef.current = null;
    try {
      if (lokaal) {
        vraagUploadAfbreken();
      } else if (ghBezig) {
        const { ecosystemTabContext } = await import('../tab-context');
        const service = huidigeDienstUitHost(typeof window !== 'undefined' ? window.location.hostname : 'admin.tarasevych.com');
        await annuleerGithubAchtergrondUpload(
          { service, tabContext: ecosystemTabContext(), sourceOrigin: typeof window !== 'undefined' ? window.location.origin : '' },
          { ontvangstId: ghBezig.id },
        ).catch(() => undefined);
      } else if (srvUpload) {
        const { ecosystemTabContext } = await import('../tab-context');
        const service = huidigeDienstUitHost(typeof window !== 'undefined' ? window.location.hostname : 'admin.tarasevych.com');
        await api.post('/api/uitrol/voorstel/annuleren', {
          service,
          tabContext: ecosystemTabContext(),
          sourceOrigin: typeof window !== 'undefined' ? window.location.origin : '',
          id: srvUpload.id,
        }).catch(() => undefined);
        void verversServerAchtergrondStand();
      } else {
        verbergBandEven(60_000);
      }
    } finally {
      setBezigAnnuleer(false);
      setBevestigSluit(false);
    }
  };

  const bandStijl: React.CSSProperties | undefined = plek
    ? { left: `${plek.x}px`, top: `${plek.y}px`, right: 'auto', bottom: 'auto' }
    : undefined;

  const bevestigBalk = bevestigSluit && (
    <div className='ut-bg-bevestig-pil' data-ut-band-bevestig='ja' role='alertdialog' aria-label={kanEchtAnnuleren ? t('Підтвердіть скасування завантаження', 'Annuleren van upload bevestigen') : t('Підтвердіть приховування індикатора', 'Verbergen van indicator bevestigen')}>
      <span className='ut-bg-bevestig-tekst'>
        {kanEchtAnnuleren
          ? t('Скасувати завантаження?', 'Upload annuleren?')
          : t('Сховати індикатор (1 хв)?', 'Indicator 1 min verbergen?')}
      </span>
      <button
        type='button'
        className='ut-bg-bevestig-ja'
        data-ut-band-bevestig-ja='1'
        disabled={bezigAnnuleer}
        onClick={() => void voerBevestigdeSluitActieUit()}
      >
        {kanEchtAnnuleren
          ? t(`Скасувати (${aftelSec}с)`, `Annuleren (${aftelSec}s)`)
          : t(`Сховати (${aftelSec}с)`, `Verbergen (${aftelSec}s)`)}
      </button>
      <button
        type='button'
        className='ut-bg-bevestig-nee'
        data-ut-band-bevestig-nee='1'
        disabled={bezigAnnuleer}
        onClick={() => setBevestigSluit(false)}
      >
        {t('Ні', 'Nee')}
      </button>
    </div>
  );

  if (snap.ingeklapt) {
    return (
      <aside
        ref={bandRef}
        className='ut-bg-band'
        data-ut-achtergrond-band
        data-ingeklapt='ja'
        data-versleept={plek ? 'ja' : 'nee'}
        data-sleep-actief={sleepActief ? 'ja' : undefined}
        data-bevestig-open={bevestigSluit ? 'ja' : 'nee'}
        style={bandStijl}
        role='status'
        aria-live='polite'
        onPointerDown={bijPointerDown}
        onPointerMove={bijPointerMove}
        onPointerUp={bijPointerUp}
        onPointerCancel={bijPointerUp}
      >
        {bevestigSluit ? (
          bevestigBalk
        ) : (
          <div className='ut-bg-kapsel-rij'>
            <span
              className='ut-bg-greep'
              data-ut-band-greep='1'
              title={t('Потягніть, щоб перемістити капсулу (подвійне натискання — повернути на місце)', 'Sleep om de capsule te verplaatsen (dubbeltik — standaardplek)')}
              onDoubleClick={herstelStandaardPlek}
              aria-hidden='true'
            >
              <GripVertical size={13} />
            </span>
            <button
              type='button'
              className='ut-bg-chip'
              onClick={() => { if (!netGesleeptRef.current) zetBandIngeklapt(false); }}
              aria-label={t('Розгорнути стан оновлення', 'Updatestatus uitklappen')}
              title={titel}
            >
              {isMensenWacht
                ? <Fingerprint className='ut-bg-icoon' aria-hidden='true' />
                : isAfgerond
                  ? (snap.server?.run?.staat === 'klaar' ? <CheckCircle2 className='ut-bg-icoon' aria-hidden='true' /> : <XCircle className='ut-bg-icoon' aria-hidden='true' />)
                  : <Loader2 className='ut-bg-icoon ut-bg-draai' aria-hidden='true' />}
              <span className='ut-bg-chip-tekst'>{kortTitel || titel}</span>
              {pct !== null && <span className='ut-bg-pct'>{pct}%</span>}
              <ChevronUp size={14} aria-hidden='true' />
            </button>
            {plek && (
              <button
                type='button'
                className='ut-bg-mini-knop'
                data-ut-band-herstel-plek='1'
                onClick={herstelStandaardPlek}
                aria-label={t('Повернути капсулу на початкове місце', 'Capsule terugzetten op standaardplek')}
                title={t('Повернути на місце', 'Terugzetten')}
              >
                <RotateCcw size={12} aria-hidden='true' />
              </button>
            )}
            <button
              type='button'
              className='ut-bg-mini-knop is-sluit'
              data-ut-band-sluit-knop='1'
              onClick={() => setBevestigSluit(true)}
              aria-label={kanEchtAnnuleren ? t('Скасувати завантаження (потребує підтвердження)', 'Upload annuleren (vraagt bevestiging)') : t('Сховати індикатор оновлення (потребує підтвердження)', 'Update-indicator verbergen (vraagt bevestiging)')}
              title={kanEchtAnnuleren ? t('Скасувати…', 'Annuleren…') : t('Сховати…', 'Verbergen…')}
            >
              <X size={13} aria-hidden='true' />
            </button>
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside
      ref={bandRef}
      className='ut-bg-band'
      data-ut-achtergrond-band
      data-soort={soort}
      data-versleept={plek ? 'ja' : 'nee'}
      data-sleep-actief={sleepActief ? 'ja' : undefined}
      data-bevestig-open={bevestigSluit ? 'ja' : 'nee'}
      style={bandStijl}
      role='status'
      aria-live='polite'
      onPointerDown={bijPointerDown}
      onPointerMove={bijPointerMove}
      onPointerUp={bijPointerUp}
      onPointerCancel={bijPointerUp}
    >
      <div className='ut-bg-kop'>
        <span
          className='ut-bg-greep'
          data-ut-band-greep='1'
          title={t('Потягніть за край, щоб перемістити боксик у будь-яке місце вікна', 'Sleep aan de rand om de capsule naar elke plek te verplaatsen')}
          onDoubleClick={herstelStandaardPlek}
          aria-hidden='true'
        >
          <GripVertical size={13} />
        </span>
        <Icoon className='ut-bg-icoon' aria-hidden='true' />
        <span className='ut-bg-titel' title={titel}>{kortTitel || titel}</span>
        {pct !== null
          ? <span className='ut-bg-pct'>{pct}%</span>
          : isMensenWacht
            ? <Fingerprint className='ut-bg-icoon' aria-hidden='true' />
            : isAfgerond
              ? (snap.server?.run?.staat === 'klaar' ? <CheckCircle2 className='ut-bg-icoon' aria-hidden='true' /> : <XCircle className='ut-bg-icoon' aria-hidden='true' />)
              : <Loader2 className='ut-bg-icoon ut-bg-draai' aria-hidden='true' />}
        {plek && (
          <button
            type='button'
            className='ut-bg-mini-knop'
            data-ut-band-herstel-plek='1'
            onClick={herstelStandaardPlek}
            aria-label={t('Повернути боксик на початкове місце', 'Capsule terugzetten op standaardplek')}
            title={t('Повернути на місце', 'Terugzetten')}
          >
            <RotateCcw size={12} aria-hidden='true' />
          </button>
        )}
        <button
          type='button'
          className='ut-bg-knop'
          onClick={() => zetBandIngeklapt(true)}
          aria-label={t('Згорнути індикатор оновлення', 'Update-indicator inklappen')}
          title={t('Згорнути', 'Inklappen')}
        >
          <ChevronDown size={14} aria-hidden='true' />
        </button>
        <button
          type='button'
          className='ut-bg-mini-knop is-sluit'
          data-ut-band-sluit-knop='1'
          onClick={() => setBevestigSluit((v) => !v)}
          aria-expanded={bevestigSluit}
          aria-label={kanEchtAnnuleren ? t('Скасувати завантаження (потребує підтвердження)', 'Upload annuleren (vraagt bevestiging)') : t('Сховати індикатор оновлення (потребує підтвердження)', 'Update-indicator verbergen (vraagt bevestiging)')}
          title={kanEchtAnnuleren ? t('Скасувати…', 'Annuleren…') : t('Сховати…', 'Verbergen…')}
        >
          <X size={13} aria-hidden='true' />
        </button>
      </div>
      {bevestigBalk}
      <div className='ut-bg-balk' data-onbepaald={pct === null ? 'ja' : undefined} aria-hidden='true'>
        <span style={pct !== null ? { width: `${pct}%` } : undefined} />
      </div>
      <p className='ut-bg-sub'>{detail}</p>
      <div className='ut-bg-acties'>
        <button type='button' className='ut-bg-link' onClick={naarUpdates}>
          {t('Відкрити «Оновлення»', '«Updates» openen')}
          <ArrowUpRight size={13} aria-hidden='true' />
        </button>
        {snap.server && snap.server.wachtend > 0 && (
          <span className='ut-bg-sub'>
            {t(`У черзі: ${snap.server.wachtend}`, `In wachtrij: ${snap.server.wachtend}`)}
          </span>
        )}
      </div>
    </aside>
  );
}

