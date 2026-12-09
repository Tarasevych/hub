// Paginabouwer — hoofdwerkruimte van de visuele editor:
// geschiedenis (Undo/Redo), toetsenbordverplaatsing, automatisch/handmatig bewaren met 409-conflictbanner,
// momentopnamen/terugdraaien, publicatie, BYOS JSON/HTML-uitvoer en AI-voorbeeldweergave.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Globe, History, RefreshCw, X } from 'lucide-react';
import {
  kloonBladBoom,
  maakKnoopId,
  normaliseerBladBoom,
  normaliseerSiteThema,
  standaardBladBoom,
  standaardSiteThema,
  vindKnoop,
  type BladBoom,
  type BouwerApparaat,
  type BouwerKnoop,
  type SiteThema,
} from '../../shared/paginabouwer-model';
import { PAGINABOUWER_SECTIES, type BouwerTaal } from '../../shared/paginabouwer-sjablonen';
import type { AiVoorstel } from '../../shared/paginabouwer-ai';
import { importeerPakket } from '../../shared/paginabouwer-uitvoer';
import BouwerBovenbalk from './BouwerBovenbalk';
import BouwerLinkerBalk, { type LinkerTab } from './BouwerLinkerBalk';
import BouwerDoek from './BouwerDoek';
import BouwerSchouw from './BouwerSchouw';
import {
  PaginabouwerVersieConflict,
  bewerkBlad,
  bewerkCmsRij,
  bewerkCollectie,
  draaiTerug,
  foutCodeUitFout,
  genereerAiVoorstel,
  haalOpnamen,
  haalUitvoerVoorbeeld,
  importeerPakketNaarRuimte,
  laadRuimte,
  maakOpname,
  publiceer,
  slaOp,
  vertaalBouwerFout,
  type GeladenRuimte,
  type PaginabouwerBladRij,
  type PaginabouwerOpnameRij,
} from './paginabouwer-klant';

const tr = (taal: BouwerTaal, uk: string, nl: string) => (taal === 'uk' ? uk : nl);

interface GeschiedenisStap {
  boom: BladBoom;
  thema: SiteThema;
}

function kloonKnoopMetNieuweIds(knoop: BouwerKnoop): BouwerKnoop {
  return {
    ...JSON.parse(JSON.stringify(knoop)) as BouwerKnoop,
    id: maakKnoopId(knoop.soort.slice(0, 4)),
    ...(knoop.kinderen?.length
      ? { kinderen: knoop.kinderen.map((k) => kloonKnoopMetNieuweIds(k)) }
      : {}),
  };
}

function pasKnoopAanInLijst(
  knopen: BouwerKnoop[],
  knoopId: string,
  updater: (oud: BouwerKnoop) => BouwerKnoop,
): { lijst: BouwerKnoop[]; geraakt: boolean } {
  let geraakt = false;
  const lijst = knopen.map((k) => {
    if (k.id === knoopId) {
      geraakt = true;
      return updater(k);
    }
    if (k.kinderen?.length) {
      const sub = pasKnoopAanInLijst(k.kinderen, knoopId, updater);
      if (sub.geraakt) {
        geraakt = true;
        return { ...k, kinderen: sub.lijst };
      }
    }
    return k;
  });
  return { lijst, geraakt };
}

function verwijderKnoopInLijst(knopen: BouwerKnoop[], knoopId: string): { lijst: BouwerKnoop[]; geraakt: boolean } {
  let geraakt = false;
  const lijst: BouwerKnoop[] = [];
  for (const k of knopen) {
    if (k.id === knoopId) {
      geraakt = true;
      continue;
    }
    if (k.kinderen?.length) {
      const sub = verwijderKnoopInLijst(k.kinderen, knoopId);
      if (sub.geraakt) {
        geraakt = true;
        lijst.push({ ...k, kinderen: sub.lijst });
        continue;
      }
    }
    lijst.push(k);
  }
  return { lijst, geraakt };
}

function verplaatsKnoopInLijst(
  knopen: BouwerKnoop[],
  knoopId: string,
  richting: -1 | 1,
): { lijst: BouwerKnoop[]; geraakt: boolean } {
  const idx = knopen.findIndex((k) => k.id === knoopId);
  if (idx >= 0) {
    const doel = idx + richting;
    if (doel < 0 || doel >= knopen.length) return { lijst: knopen, geraakt: false };
    const kopie = [...knopen];
    [kopie[idx], kopie[doel]] = [kopie[doel], kopie[idx]];
    return { lijst: kopie, geraakt: true };
  }
  let geraakt = false;
  const lijst = knopen.map((k) => {
    if (!k.kinderen?.length) return k;
    const sub = verplaatsKnoopInLijst(k.kinderen, knoopId, richting);
    if (sub.geraakt) {
      geraakt = true;
      return { ...k, kinderen: sub.lijst };
    }
    return k;
  });
  return { lijst, geraakt };
}

function dupliceerKnoopInLijst(knopen: BouwerKnoop[], knoopId: string): { lijst: BouwerKnoop[]; nieuwId: string | null } {
  const idx = knopen.findIndex((k) => k.id === knoopId);
  if (idx >= 0) {
    const kloon = kloonKnoopMetNieuweIds(knopen[idx]);
    const lijst = [...knopen];
    lijst.splice(idx + 1, 0, kloon);
    return { lijst, nieuwId: kloon.id };
  }
  let nieuwId: string | null = null;
  const lijst = knopen.map((k) => {
    if (!k.kinderen?.length || nieuwId) return k;
    const sub = dupliceerKnoopInLijst(k.kinderen, knoopId);
    if (sub.nieuwId) {
      nieuwId = sub.nieuwId;
      return { ...k, kinderen: sub.lijst };
    }
    return k;
  });
  return { lijst, nieuwId };
}

function downloadTekstBestand(bestandsnaam: string, inhoud: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([inhoud], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = bestandsnaam;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface PaginabouwerWerkruimteProps {
  ruimteId: string;
  taal: BouwerTaal;
  magBewerken?: boolean;
  onTerug: () => void;
}

export default function PaginabouwerWerkruimte({
  ruimteId,
  taal,
  magBewerken = true,
  onTerug,
}: PaginabouwerWerkruimteProps) {
  const [geladen, setGeladen] = useState<GeladenRuimte | null>(null);
  const [actiefBladId, setActiefBladId] = useState<string>('');
  const [boom, setBoom] = useState<BladBoom>(standaardBladBoom);
  const [thema, setThema] = useState<SiteThema>(standaardSiteThema);
  const [geselecteerdId, setGeselecteerdId] = useState<string | null>(null);
  const [apparaat, setApparaat] = useState<BouwerApparaat>('computer');
  const [zoom, setZoom] = useState<number>(100);
  const [linkerTab, setLinkerTab] = useState<LinkerTab>('elementen');
  const [voorvertoning, setVoorvertoning] = useState(false);
  const [toonLeidraden, setToonLeidraden] = useState(false);

  const [geschiedenis, setGeschiedenis] = useState<GeschiedenisStap[]>([]);
  const [toekomst, setToekomst] = useState<GeschiedenisStap[]>([]);
  const [vuil, setVuil] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [ladenBezig, setLadenBezig] = useState(true);
  const [melding, setMelding] = useState<{ soort: 'info' | 'fout' | 'ok'; tekst: string } | null>(null);
  const [conflict, setConflict] = useState<{ actueleVersie: number } | null>(null);

  const [opnamenOpen, setOpnamenOpen] = useState(false);
  const [opnamen, setOpnamen] = useState<PaginabouwerOpnameRij[]>([]);
  const [opnameLabel, setOpnameLabel] = useState('');

  const [publicatieOpen, setPublicatieOpen] = useState(false);
  const [eigenDomeinInvoer, setEigenDomeinInvoer] = useState('');

  const [aiBezig, setAiBezig] = useState(false);
  const [aiVoorstel, setAiVoorstel] = useState<{
    bron: 'ai' | 'offline_synthese';
    voorstel: AiVoorstel;
    voorbeeldBoom: BladBoom;
    voorbeeldThema: SiteThema;
  } | null>(null);

  const slaKetenRef = useRef<Promise<unknown>>(Promise.resolve());

  const actiefBlad = useMemo<PaginabouwerBladRij | null>(() => {
    if (!geladen?.bladen.length) return null;
    return (
      geladen.bladen.find((b) => b.id === actiefBladId) ??
      geladen.bladen.find((b) => b.isStartpagina) ??
      geladen.bladen[0]
    );
  }, [geladen, actiefBladId]);

  const geselecteerdeKnoop = useMemo(
    () => (geselecteerdId ? vindKnoop(boom, geselecteerdId) : null),
    [boom, geselecteerdId],
  );

  const pasGeladenToe = useCallback((data: GeladenRuimte, behoudBladId?: string) => {
    setGeladen(data);
    setOpnamen(data.opnamen);
    setEigenDomeinInvoer(data.ruimte.eigenDomein ?? '');
    const blad =
      (behoudBladId ? data.bladen.find((b) => b.id === behoudBladId) : undefined) ??
      data.bladen.find((b) => b.isStartpagina) ??
      data.bladen[0];
    if (blad) {
      setActiefBladId(blad.id);
      setBoom(normaliseerBladBoom(blad.boom));
    }
    setThema(normaliseerSiteThema(data.ruimte.thema));
    setGeschiedenis([]);
    setToekomst([]);
    setVuil(false);
    setConflict(null);
  }, []);

  const herlaadVanServer = useCallback(
    async (behoudBladId?: string) => {
      setLadenBezig(true);
      try {
        const data = await laadRuimte(ruimteId);
        pasGeladenToe(data, behoudBladId);
      } catch (err) {
        setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) });
      } finally {
        setLadenBezig(false);
      }
    },
    [ruimteId, taal, pasGeladenToe],
  );

  useEffect(() => {
    void herlaadVanServer();
  }, [herlaadVanServer]);

  const zetBoomEnGeschiedenis = useCallback(
    (volgendeBoom: BladBoom, volgendeThema: SiteThema = thema, naarGeschiedenis = true) => {
      if (naarGeschiedenis) {
        setGeschiedenis((g) => [...g.slice(-49), { boom: kloonBladBoom(boom), thema }]);
        setToekomst([]);
      }
      setBoom(normaliseerBladBoom(volgendeBoom));
      setThema(normaliseerSiteThema(volgendeThema));
      setVuil(true);
    },
    [boom, thema],
  );

  const ongedaanMaken = useCallback(() => {
    if (!magBewerken) return;
    setGeschiedenis((g) => {
      if (!g.length) return g;
      const vorig = g[g.length - 1];
      setToekomst((t) => [...t.slice(-49), { boom: kloonBladBoom(boom), thema }]);
      setBoom(vorig.boom);
      setThema(vorig.thema);
      setVuil(true);
      return g.slice(0, -1);
    });
  }, [boom, thema, magBewerken]);

  const opnieuwUitvoeren = useCallback(() => {
    if (!magBewerken) return;
    setToekomst((t) => {
      if (!t.length) return t;
      const volgend = t[t.length - 1];
      setGeschiedenis((g) => [...g.slice(-49), { boom: kloonBladBoom(boom), thema }]);
      setBoom(volgend.boom);
      setThema(volgend.thema);
      setVuil(true);
      return t.slice(0, -1);
    });
  }, [boom, thema, magBewerken]);

  const voerOpslagUit = useCallback(
    async (geforceerdeVersie?: number) => {
      if (!geladen || !actiefBlad || !magBewerken) return;
      const versieOmTeSturen = geforceerdeVersie ?? actiefBlad.versie;
      setBezig(true);
      try {
        const res = await slaOp({
          ruimteId: geladen.ruimte.id,
          bladId: actiefBlad.id,
          verwachteVersie: versieOmTeSturen,
          ruimteVersie: geladen.ruimte.versie,
          boom,
          thema,
        });
        setGeladen((oud) => {
          if (!oud) return oud;
          return {
            ...oud,
            ruimte: res.ruimte,
            bladen: res.blad
              ? oud.bladen.map((b) => (b.id === res.blad!.id ? res.blad! : b))
              : oud.bladen,
          };
        });
        setVuil(false);
        setConflict(null);
      } catch (err) {
        if (err instanceof PaginabouwerVersieConflict) {
          setConflict({ actueleVersie: err.actueleVersie });
          setMelding({ soort: 'fout', tekst: vertaalBouwerFout('VERSIE_CONFLICT', taal) });
        } else {
          setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) });
        }
      } finally {
        setBezig(false);
      }
    },
    [geladen, actiefBlad, boom, thema, magBewerken, taal],
  );

  // Debounced automatische opslag
  useEffect(() => {
    if (!vuil || conflict || !magBewerken || voorvertoning) return;
    const timer = window.setTimeout(() => {
      slaKetenRef.current = slaKetenRef.current.catch(() => undefined).then(() => voerOpslagUit());
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [vuil, conflict, magBewerken, voorvertoning, voerOpslagUit]);

  // Sneltoetsen (Ctrl+S / Ctrl+D / Ctrl+Z / Ctrl+Y / Escape / Pijltjes / Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (magBewerken && !voorvertoning && vuil && !bezig) {
          void voerOpslagUit();
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const inInvoer = Boolean(
        target &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable),
      );
      if (inInvoer) return;

      if (e.key === 'Escape') {
        if (aiVoorstel) {
          setAiVoorstel(null);
          return;
        }
        if (geselecteerdId) {
          setGeselecteerdId(null);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) opnieuwUitvoeren();
        else ongedaanMaken();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        opnieuwUitvoeren();
        return;
      }
      if (!geselecteerdId || !magBewerken || voorvertoning) return;

      const geselecteerd = vindKnoop(boom, geselecteerdId);
      if (!geselecteerd || geselecteerd.vergrendeld) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const res = dupliceerKnoopInLijst(boom.wortels, geselecteerdId);
        if (res.nieuwId) {
          setGeselecteerdId(res.nieuwId);
          zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const res = verwijderKnoopInLijst(boom.wortels, geselecteerdId);
        if (res.geraakt) {
          setGeselecteerdId(null);
          zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
        }
        return;
      }

      const stap = e.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -stap;
      else if (e.key === 'ArrowRight') dx = stap;
      else if (e.key === 'ArrowUp') dy = -stap;
      else if (e.key === 'ArrowDown') dy = stap;
      if (dx !== 0 || dy !== 0) {
        e.preventDefault();
        const res = pasKnoopAanInLijst(boom.wortels, geselecteerdId, (oud) => ({
          ...oud,
          stijl: {
            ...oud.stijl,
            x: (oud.stijl.x ?? 0) + dx,
            y: (oud.stijl.y ?? 0) + dy,
          },
        }));
        if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [boom, geselecteerdId, magBewerken, voorvertoning, vuil, bezig, aiVoorstel, ongedaanMaken, opnieuwUitvoeren, zetBoomEnGeschiedenis, voerOpslagUit]);

  const handleKiesBlad = (bladId: string) => {
    if (!geladen) return;
    const doel = geladen.bladen.find((b) => b.id === bladId);
    if (!doel) return;
    setActiefBladId(doel.id);
    setBoom(normaliseerBladBoom(doel.boom));
    setGeselecteerdId(null);
    setGeschiedenis([]);
    setToekomst([]);
    setVuil(false);
    setConflict(null);
  };

  if (ladenBezig && !geladen) {
    return (
      <section className="pb-sectie-kaart" aria-busy="true">
        <p>{tr(taal, 'Завантаження конструктора…', 'Paginabouwer wordt geladen…')}</p>
      </section>
    );
  }

  if (!geladen || !actiefBlad) {
    return (
      <section className="pb-sectie-kaart">
        <p>{melding?.tekst || tr(taal, 'Сайт не знайдено.', 'Site niet gevonden.')}</p>
        <button type="button" className="pb-knop-secundair" onClick={onTerug}>
          {tr(taal, 'Повернутися до списку', 'Terug naar overzicht')}
        </button>
      </section>
    );
  }

  const effectieveBoom = aiVoorstel ? aiVoorstel.voorbeeldBoom : boom;
  const effectiefThema = aiVoorstel ? aiVoorstel.voorbeeldThema : thema;

  return (
    <section className="pb-werkruimte" data-pb-werkruimte={geladen.ruimte.id}>
      <BouwerBovenbalk
        taal={taal}
        ruimte={geladen.ruimte}
        bladen={geladen.bladen}
        actiefBladId={actiefBlad.id}
        onKiesBlad={handleKiesBlad}
        apparaat={apparaat}
        onApparaat={setApparaat}
        zoom={zoom}
        onZoom={setZoom}
        kanOngedaan={geschiedenis.length > 0}
        kanOpnieuw={toekomst.length > 0}
        onOngedaan={ongedaanMaken}
        onOpnieuw={opnieuwUitvoeren}
        vuil={vuil}
        bezig={bezig}
        magBewerken={magBewerken}
        voorvertoning={voorvertoning}
        onVoorvertoning={() => setVoorvertoning((v) => !v)}
        onOpslaan={() => void voerOpslagUit()}
        onOpenOpnamen={() => {
          setOpnamenOpen(true);
          void haalOpnamen(geladen.ruimte.id).then((r) => setOpnamen(r.opnamen)).catch(() => undefined);
        }}
        onOpenPublicatie={() => setPublicatieOpen(true)}
        onExporteerJson={() => {
          void haalUitvoerVoorbeeld(geladen.ruimte.id, taal, 'json')
            .then((uit) => {
              downloadTekstBestand(
                `${geladen.ruimte.slug}.paginabouwer.json`,
                JSON.stringify(uit.pakket, null, 2),
                'application/json;charset=utf-8',
              );
              setMelding({ soort: 'ok', tekst: tr(taal, 'Відкритий пакет JSON завантажено.', 'Open JSON-pakket gedownload.') });
            })
            .catch((e) => setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(e), taal) }));
        }}
        onExporteerHtml={() => {
          void haalUitvoerVoorbeeld(geladen.ruimte.id, taal, 'html')
            .then((uit) => {
              const bestanden = Object.entries(uit.statisch);
              for (const [naam, inhoud] of bestanden) {
                const mime = naam.endsWith('.css')
                  ? 'text/css;charset=utf-8'
                  : naam.endsWith('.js')
                    ? 'application/javascript;charset=utf-8'
                    : naam.endsWith('.xml')
                      ? 'application/xml;charset=utf-8'
                      : 'text/html;charset=utf-8';
                downloadTekstBestand(`${geladen.ruimte.slug}-${naam}`, inhoud, mime);
              }
              setMelding({
                soort: 'ok',
                tekst: tr(
                  taal,
                  `Завантажено ${bestanden.length} статичних файлів HTML+CSS.`,
                  `${bestanden.length} statische HTML+CSS-bestanden gedownload.`,
                ),
              });
            })
            .catch((e) => setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(e), taal) }));
        }}
        onImporteerJsonBestand={(bestand) => {
          void bestand
            .text()
            .then(async (txt) => {
              const parsed = JSON.parse(txt);
              const check = importeerPakket(parsed);
              if (!check.ok) {
                setMelding({ soort: 'fout', tekst: check.fout });
                return;
              }
              const nieuw = await importeerPakketNaarRuimte(check.pakket, geladen.ruimte.id);
              pasGeladenToe(nieuw);
              setMelding({ soort: 'ok', tekst: tr(taal, 'Пакет BYOS успішно імпортовано.', 'BYOS-pakket geïmporteerd.') });
            })
            .catch((e) => setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(e), taal) }));
        }}
        onTerug={onTerug}
        toonLeidraden={toonLeidraden}
        onToggleLeidraden={() => setToonLeidraden((v) => !v)}
        geselecteerdeKnoop={geselecteerdeKnoop}
        onOpenLinkerTab={(tabDoel) => setLinkerTab(tabDoel)}
        onContextPatchStijl={(patch) => {
          if (!geselecteerdId || !magBewerken) return;
          const res = pasKnoopAanInLijst(boom.wortels, geselecteerdId, (oud) => ({
            ...oud,
            stijl: { ...oud.stijl, ...patch },
          }));
          if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
        }}
      />

      {conflict ? (
        <div className="pb-melding is-waarschuwing" role="alert" data-pb-conflict="1">
          <span>
            {tr(
              taal,
              `Конфлікт версій (на сервері v${conflict.actueleVersie}). Оберіть дію:`,
              `Versieconflict (server heeft v${conflict.actueleVersie}). Kies een actie:`,
            )}
          </span>
          <div className="pb-actie-rij">
            <button
              type="button"
              className="pb-knop-secundair pb-knop-klein"
              onClick={() => void herlaadVanServer(actiefBlad.id)}
              data-pb-conflict-herlaad="1"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>{tr(taal, 'Завантажити з сервера', 'Herladen van server')}</span>
            </button>
            <button
              type="button"
              className="pb-knop-primair pb-knop-klein"
              onClick={() => void voerOpslagUit(conflict.actueleVersie)}
              data-pb-conflict-overschrijf="1"
            >
              <span>{tr(taal, 'Перезаписати моїми змінами', 'Overschrijven met mijn wijzigingen')}</span>
            </button>
          </div>
        </div>
      ) : null}

      {melding ? (
        <div
          className={`pb-melding ${melding.soort === 'fout' ? 'is-fout' : melding.soort === 'ok' ? 'is-ok' : ''}`}
          role="status"
          data-pb-melding="1"
        >
          <span>{melding.tekst}</span>
          <button
            type="button"
            className="pb-ikoon-knop"
            onClick={() => setMelding(null)}
            aria-label={tr(taal, 'Закрити повідомлення', 'Melding sluiten')}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className={`pb-hoofd-raster ${voorvertoning ? 'is-voorvertoning' : ''}`}>
        {!voorvertoning ? (
          <BouwerLinkerBalk
            taal={taal}
            tab={linkerTab}
            onTab={setLinkerTab}
            ruimte={geladen.ruimte}
            bladen={geladen.bladen}
            actiefBlad={actiefBlad}
            boom={effectieveBoom}
            thema={effectiefThema}
            geselecteerdId={geselecteerdId}
            collecties={geladen.collecties}
            gegevens={geladen.gegevens}
            magBewerken={magBewerken}
            onVoegKnoopToe={(knoop) => {
              const targetContainer = geselecteerdeKnoop && ['doos', 'kolommen'].includes(geselecteerdeKnoop.soort)
                ? geselecteerdeKnoop.id
                : null;
              if (targetContainer) {
                const res = pasKnoopAanInLijst(boom.wortels, targetContainer, (oud) => ({
                  ...oud,
                  kinderen: [...(oud.kinderen ?? []), knoop],
                }));
                if (res.geraakt) {
                  setGeselecteerdId(knoop.id);
                  zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
                  return;
                }
              }
              setGeselecteerdId(knoop.id);
              zetBoomEnGeschiedenis({ ...boom, wortels: [...boom.wortels, knoop] });
            }}
            onVoegSectieToe={(sectieId) => {
              const sec = PAGINABOUWER_SECTIES.find((s) => s.id === sectieId);
              if (!sec) return;
              const knoop = sec.bouw(taal, thema);
              setGeselecteerdId(knoop.id);
              zetBoomEnGeschiedenis({ ...boom, wortels: [...boom.wortels, knoop] });
            }}
            onSelecteerKnoop={setGeselecteerdId}
            onToggleVerberg={(id) => {
              const res = pasKnoopAanInLijst(boom.wortels, id, (o) => ({ ...o, verborgen: !o.verborgen }));
              if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
            }}
            onToggleVergrendel={(id) => {
              const res = pasKnoopAanInLijst(boom.wortels, id, (o) => ({ ...o, vergrendeld: !o.vergrendeld }));
              if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
            }}
            onVerplaatsKnoop={(id, dir) => {
              const res = verplaatsKnoopInLijst(boom.wortels, id, dir);
              if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
            }}
            onVerwijderKnoop={(id) => {
              const res = verwijderKnoopInLijst(boom.wortels, id);
              if (res.geraakt) {
                if (geselecteerdId === id) setGeselecteerdId(null);
                zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
              }
            }}
            onWijzigThema={(volgend) => {
              zetBoomEnGeschiedenis(boom, volgend);
            }}
            onKiesBlad={handleKiesBlad}
            onBewerkBlad={async (inv) => {
              try {
                const res = await bewerkBlad({ ruimteId: geladen.ruimte.id, ...inv });
                setGeladen((oud) => (oud ? { ...oud, bladen: res.bladen } : oud));
                if (res.blad && inv.actie === 'toevoegen') {
                  setActiefBladId(res.blad.id);
                  setBoom(normaliseerBladBoom(res.blad.boom));
                } else if (
                  inv.actie === 'verwijderen' &&
                  (inv.bladId === actiefBlad.id || !res.bladen.some((b) => b.id === actiefBladId))
                ) {
                  const fallback = res.bladen.find((b) => b.isStartpagina) ?? res.bladen[0];
                  if (fallback) {
                    setActiefBladId(fallback.id);
                    setBoom(normaliseerBladBoom(fallback.boom));
                    setGeselecteerdId(null);
                    setGeschiedenis([]);
                    setToekomst([]);
                    setVuil(false);
                    setConflict(null);
                  }
                }
              } catch (err) {
                setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) });
              }
            }}
            onUpdateRuimteMeta={async (inv) => {
              try {
                const res = await slaOp({
                  ruimteId: geladen.ruimte.id,
                  verwachteVersie: geladen.ruimte.versie,
                  ruimteVersie: geladen.ruimte.versie,
                  ...inv,
                });
                setGeladen((oud) => (oud ? { ...oud, ruimte: res.ruimte } : oud));
                setMelding({ soort: 'ok', tekst: tr(taal, 'Налаштування сайту оновлено.', 'Site-instellingen bijgewerkt.') });
              } catch (err) {
                if (err instanceof PaginabouwerVersieConflict) {
                  setConflict({ actueleVersie: err.actueleVersie });
                  setMelding({ soort: 'fout', tekst: vertaalBouwerFout('VERSIE_CONFLICT', taal) });
                } else {
                  setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) });
                }
              }
            }}
            onBewerkCollectie={async (inv) => {
              try {
                const res = await bewerkCollectie({ ruimteId: geladen.ruimte.id, ...inv });
                setGeladen((oud) => (oud ? { ...oud, collecties: res.collecties } : oud));
              } catch (err) {
                setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) });
              }
            }}
            onBewerkCmsRij={async (inv) => {
              try {
                const res = await bewerkCmsRij({ ruimteId: geladen.ruimte.id, ...inv });
                setGeladen((oud) => {
                  if (!oud) return oud;
                  const overige = oud.gegevens.filter((g) => g.collectieId !== inv.collectieId);
                  return { ...oud, gegevens: [...overige, ...res.rijen] };
                });
              } catch (err) {
                setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) });
              }
            }}
            aiBezig={aiBezig}
            aiVoorstel={aiVoorstel}
            onVraagAi={async (opdracht) => {
              setAiBezig(true);
              try {
                const res = await genereerAiVoorstel({
                  ruimteId: geladen.ruimte.id,
                  bladId: actiefBlad.id,
                  opdracht,
                  geselecteerdId,
                  taal,
                });
                setAiVoorstel({
                  bron: res.bron,
                  voorstel: res.voorstel,
                  voorbeeldBoom: res.voorbeeldBoom,
                  voorbeeldThema: res.voorbeeldThema,
                });
              } catch (err) {
                setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) });
              } finally {
                setAiBezig(false);
              }
            }}
            onPasAiToe={() => {
              if (!aiVoorstel) return;
              zetBoomEnGeschiedenis(aiVoorstel.voorbeeldBoom, aiVoorstel.voorbeeldThema);
              setAiVoorstel(null);
              setMelding({ soort: 'ok', tekst: tr(taal, 'Зміни ШІ-майстра застосовано.', 'AI-voorstel toegepast.') });
            }}
            onVerwerpAi={() => setAiVoorstel(null)}
          />
        ) : null}

        <BouwerDoek
          taal={taal}
          boom={effectieveBoom}
          thema={effectiefThema}
          apparaat={apparaat}
          zoom={zoom}
          geselecteerdId={geselecteerdId}
          voorvertoning={voorvertoning}
          magBewerken={magBewerken && !aiVoorstel}
          collecties={geladen.collecties}
          gegevens={geladen.gegevens}
          onSelecteer={setGeselecteerdId}
          onPatchStijl={(knoopId, patch, commit = true) => {
            const res = pasKnoopAanInLijst(boom.wortels, knoopId, (oud) => ({
              ...oud,
              stijl: { ...oud.stijl, ...patch },
            }));
            if (res.geraakt) {
              zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst }, thema, commit);
            }
          }}
          onPatchTekstInhoud={(knoopId, veld, waarde) => {
            const res = pasKnoopAanInLijst(boom.wortels, knoopId, (oud) => ({
              ...oud,
              inhoud: { ...oud.inhoud, [veld]: waarde },
            }));
            if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
          }}
          onDupliceer={(id) => {
            const res = dupliceerKnoopInLijst(boom.wortels, id);
            if (res.nieuwId) {
              setGeselecteerdId(res.nieuwId);
              zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
            }
          }}
          onVerplaats={(id, dir) => {
            const res = verplaatsKnoopInLijst(boom.wortels, id, dir);
            if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
          }}
          onToggleVergrendel={(id) => {
            const res = pasKnoopAanInLijst(boom.wortels, id, (o) => ({ ...o, vergrendeld: !o.vergrendeld }));
            if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
          }}
          onVerwijder={(id) => {
            const res = verwijderKnoopInLijst(boom.wortels, id);
            if (res.geraakt) {
              if (geselecteerdId === id) setGeselecteerdId(null);
              zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
            }
          }}
          onVoegEersteSectieToe={() => {
            const hero = PAGINABOUWER_SECTIES.find((s) => s.id === 'held_klassiek');
            if (!hero) return;
            const knoop = hero.bouw(taal, thema);
            setGeselecteerdId(knoop.id);
            zetBoomEnGeschiedenis({ ...boom, wortels: [...boom.wortels, knoop] });
          }}
          toonLeidraden={toonLeidraden}
          actiefBladTitel={actiefBlad.titel}
          siteSlug={geladen.ruimte.slug}
          eigenDomein={geladen.ruimte.eigenDomein}
          onOpenPublicatie={() => setPublicatieOpen(true)}
          onOpenAiVoorKnoop={(id) => {
            setGeselecteerdId(id);
            setLinkerTab('ai');
          }}
          onVoegSectieNa={(wortelId) => {
            const sec = PAGINABOUWER_SECTIES.find((s) => s.categorie === 'inhoud') ?? PAGINABOUWER_SECTIES[1] ?? PAGINABOUWER_SECTIES[0];
            if (!sec) return;
            const knoop = sec.bouw(taal, thema);
            const idx = boom.wortels.findIndex((w) => w.id === wortelId);
            const kopie = [...boom.wortels];
            if (idx >= 0) kopie.splice(idx + 1, 0, knoop);
            else kopie.push(knoop);
            setGeselecteerdId(knoop.id);
            zetBoomEnGeschiedenis({ ...boom, wortels: kopie });
          }}
        />

        {!voorvertoning ? (
          <BouwerSchouw
            taal={taal}
            knoop={geselecteerdeKnoop}
            thema={effectiefThema}
            apparaat={apparaat}
            collecties={geladen.collecties}
            magBewerken={magBewerken}
            onUpdateKnoop={(knoopId, updater) => {
              const res = pasKnoopAanInLijst(boom.wortels, knoopId, updater);
              if (res.geraakt) zetBoomEnGeschiedenis({ ...boom, wortels: res.lijst });
            }}
          />
        ) : null}
      </div>

      {opnamenOpen ? (
        <div
          className="pb-laag-dekking"
          role="dialog"
          aria-modal="true"
          aria-label={tr(taal, 'Знімки та відкат версій', 'Opnamen en terugdraaien')}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpnamenOpen(false); }}
        >
          <div className="pb-laag-venster">
            <div className="pb-laag-kop">
              <h3>
                <History size={16} aria-hidden="true" /> {tr(taal, 'Знімки версій', 'Versieopnamen')}
              </h3>
              <button type="button" className="pb-ikoon-knop" onClick={() => setOpnamenOpen(false)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {magBewerken ? (
              <form
                className="pb-actie-rij"
                onSubmit={(e) => {
                  e.preventDefault();
                  void maakOpname({
                    ruimteId: geladen.ruimte.id,
                    reden: 'handmatig',
                    label: opnameLabel.trim() || undefined,
                  })
                    .then((r) => {
                      setOpnamen((lijst) => [r.opname, ...lijst]);
                      setOpnameLabel('');
                    })
                    .catch((err) => setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) }));
                }}
              >
                <input
                  value={opnameLabel}
                  onChange={(e) => setOpnameLabel(e.target.value)}
                  placeholder={tr(taal, 'Назва нового знімка…', 'Label van nieuwe opname…')}
                />
                <button type="submit" className="pb-knop-primair pb-knop-klein">
                  {tr(taal, 'Зробити знімок', 'Opname maken')}
                </button>
              </form>
            ) : null}

            <div className="pb-lagen-lijst">
              {opnamen.map((op) => (
                <div key={op.id} className="pb-lijst-rij">
                  <div>
                    <strong>{op.label || op.reden}</strong>
                    <div className="pb-meta-rij">
                      <span>{op.reden}</span>
                      <span>{new Date(op.aangemaaktOp).toLocaleString()}</span>
                    </div>
                  </div>
                  {magBewerken ? (
                    <button
                      type="button"
                      className="pb-knop-secundair pb-knop-klein"
                      onClick={() => {
                        void draaiTerug(geladen.ruimte.id, op.id)
                          .then((hersteld) => {
                            pasGeladenToe(hersteld);
                            setOpnamenOpen(false);
                            setMelding({ soort: 'ok', tekst: tr(taal, 'Версію відновлено.', 'Teruggedraaid naar opname.') });
                          })
                          .catch((err) => setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) }));
                      }}
                    >
                      {tr(taal, 'Відкотити', 'Terugdraaien')}
                    </button>
                  ) : null}
                </div>
              ))}
              {!opnamen.length ? (
                <p>{tr(taal, 'Знімків поки немає.', 'Nog geen opnamen.')}</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {publicatieOpen ? (
        <div
          className="pb-laag-dekking"
          role="dialog"
          aria-modal="true"
          aria-label={tr(taal, 'Публікація сайту', 'Site publiceren')}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setPublicatieOpen(false); }}
        >
          <div className="pb-laag-venster">
            <div className="pb-laag-kop">
              <h3>
                <Globe size={16} aria-hidden="true" /> {tr(taal, 'Публікація сайту', 'Publicatie-instellingen')}
              </h3>
              <button type="button" className="pb-ikoon-knop" onClick={() => setPublicatieOpen(false)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="pb-meta-rij">
              {tr(taal, 'Публічна адреса:', 'Publiek adres:')} <code>/p/{geladen.ruimte.slug}</code>
            </p>
            <label className="pb-veld">
              <span>{tr(taal, 'Власний домен (необов’язково)', 'Eigen domein (optioneel)')}</span>
              <input
                value={eigenDomeinInvoer}
                onChange={(e) => setEigenDomeinInvoer(e.target.value)}
                placeholder="mijnsite.example.com"
              />
            </label>
            <div className="pb-actie-rij">
              <button
                type="button"
                className="pb-knop-primair"
                onClick={() => {
                  void publiceer({
                    ruimteId: geladen.ruimte.id,
                    gepubliceerd: true,
                    eigenDomein: eigenDomeinInvoer.trim() || null,
                  })
                    .then((res) => {
                      setGeladen((oud) => (oud ? { ...oud, ruimte: res.ruimte } : oud));
                      setPublicatieOpen(false);
                      setMelding({
                        soort: 'ok',
                        tekst: tr(taal, `Сайт опубліковано: ${res.publiekeUrl}`, `Site gepubliceerd: ${res.publiekeUrl}`),
                      });
                    })
                    .catch((err) => setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) }));
                }}
              >
                {tr(taal, 'Опублікувати зараз', 'Nu publiceren')}
              </button>

              {geladen.ruimte.gepubliceerd ? (
                <button
                  type="button"
                  className="pb-knop-secundair"
                  onClick={() => {
                    void publiceer({
                      ruimteId: geladen.ruimte.id,
                      gepubliceerd: false,
                    })
                      .then((res) => {
                        setGeladen((oud) => (oud ? { ...oud, ruimte: res.ruimte } : oud));
                        setPublicatieOpen(false);
                        setMelding({
                          soort: 'info',
                          tekst: tr(taal, 'Публікацію знято.', 'Publicatie ingetrokken.'),
                        });
                      })
                      .catch((err) => setMelding({ soort: 'fout', tekst: vertaalBouwerFout(foutCodeUitFout(err), taal) }));
                  }}
                >
                  {tr(taal, 'Зняти з публікації', 'Publicatie intrekken')}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
