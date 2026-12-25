// Ієрархічна картка групи сповіщень (MELDGROEP-001): показує найновішу подію, лічильник непрочитаних у групі,
// ліниво розгортає решту подій по 15 штук (0 дочірніх вузлів у згорнутому стані) та надає групові дії в 1 клік.

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Archive, CheckCheck, ChevronDown, Search, ShieldAlert } from 'lucide-react';
import {
  bepaalOntvangstStaat,
  isMeldingMetGeluid,
  isMeldingOngelezen,
  type AiAanbiederKeuze,
  type MeldingActie,
  type MeldingAiSamenvatting,
  type MeldingEcosysteemGebeurtenis,
  type MeldingEcosysteemProfiel,
  type MeldingGebeurtenisStatus,
  type MeldingGeluidContext,
} from '../../../shared/meldingen-ecosysteem';
import type { MeldingGroep } from '../../../shared/meldingen-groepering';
import { verrijkGebeurtenisVoorPuls, type VoorwaardelijkUitstelSoort } from '../../../shared/meldingen-puls/kern';
import { vertaalAanmeldMethode } from '../../../shared/meldingen-ecosysteem/tolk';
import { PulsBronTeken, PulsOntvangstVinkjes } from '../puls/PulsVisueelAnker';
import MeldingVeegKaart, { bepaalKaartStaat, schoonKaartTitel } from './MeldingVeegKaart';

export type MeldingGroepKaartProps = {
  lang: 'uk' | 'nl';
  groep: MeldingGroep;
  profiel: MeldingEcosysteemProfiel;
  geluidContext?: MeldingGeluidContext;
  geselecteerdId?: string;
  geforceerdOpen?: boolean;
  zichtActief?: boolean;
  handmatigOngelezenIds?: ReadonlySet<string>;
  uitgevoerdeActieSleutels?: ReadonlySet<string>;
  stroomVoorBeschikbaarheid?: ReadonlyArray<MeldingEcosysteemGebeurtenis>;
  onSelectGebeurtenis: (geb: MeldingEcosysteemGebeurtenis) => void;
  onMarkeerGroepGelezen: (groep: MeldingGroep) => Promise<void> | void;
  onArchiveerGroep: (groep: MeldingGroep) => Promise<void> | void;
  onGebeurtenisStatus: (
    geb: MeldingEcosysteemGebeurtenis,
    status: MeldingGebeurtenisStatus,
    uitstelMinuten?: number,
  ) => Promise<void> | void;
  onVoorwaardelijkUitstel?: (geb: MeldingEcosysteemGebeurtenis, soort: VoorwaardelijkUitstelSoort) => void;
  onZichtGelezen?: (geb: MeldingEcosysteemGebeurtenis) => void;
  onHandmatigOngelezen?: (geb: MeldingEcosysteemGebeurtenis) => void;
  onRegistreerUitgevoerdeActie?: (geb: MeldingEcosysteemGebeurtenis, actieId: string) => void;
  onOntleden: (
    geb: MeldingEcosysteemGebeurtenis,
    modus: 'intern' | 'extern',
    aanbieder?: AiAanbiederKeuze,
  ) => Promise<MeldingAiSamenvatting>;
  onOpenBijlageModaal: (geb: MeldingEcosysteemGebeurtenis, index: number) => void;
  onOpenActie?: (actie: MeldingActie) => void;
  kluisInlineSlot?: (geb: MeldingEcosysteemGebeurtenis) => ReactNode;
};

const CHILD_BATCH = 15;

function relatieveTijd(ts: number, lang: 'uk' | 'nl'): string {
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return lang === 'nl' ? 'zojuist' : 'щойно';
  if (min < 60) return lang === 'nl' ? `${min} min` : `${min} хв`;
  const uren = Math.floor(min / 60);
  if (uren < 24) return lang === 'nl' ? `${uren} u` : `${uren} год`;
  const dagen = Math.floor(uren / 24);
  return lang === 'nl' ? `${dagen} d` : `${dagen} дн`;
}

export default function MeldingGroepKaart({
  lang,
  groep,
  profiel,
  geluidContext,
  geselecteerdId,
  geforceerdOpen,
  zichtActief = false,
  handmatigOngelezenIds,
  uitgevoerdeActieSleutels,
  stroomVoorBeschikbaarheid,
  onSelectGebeurtenis,
  onMarkeerGroepGelezen,
  onArchiveerGroep,
  onGebeurtenisStatus,
  onVoorwaardelijkUitstel,
  onZichtGelezen,
  onHandmatigOngelezen,
  onRegistreerUitgevoerdeActie,
  onOntleden,
  onOpenBijlageModaal,
  onOpenActie,
  kluisInlineSlot,
}: MeldingGroepKaartProps) {
  const t = (uk: string, nl: string) => (lang === 'nl' ? nl : uk);
  // Картка групи ЗАВЖДИ згорнута за замовчуванням, навіть коли profiel.standaardUitgeklapt === true.
  const [open, setOpen] = useState(() => Boolean(geforceerdOpen));
  const [zichtbareLeden, setZichtbareLeden] = useState(CHILD_BATCH);

  useEffect(() => {
    if (typeof geforceerdOpen === 'boolean') {
      setOpen(geforceerdOpen);
      if (!geforceerdOpen) setZichtbareLeden(CHILD_BATCH);
    }
  }, [geforceerdOpen]);

  useEffect(() => {
    setZichtbareLeden(CHILD_BATCH);
  }, [groep.sleutel]);

  const hoofd = groep.hoofd;
  const verrijktHoofd = useMemo(() => verrijkGebeurtenisVoorPuls(hoofd, lang), [hoofd, lang]);
  // SNELHEID-001: усі хуки мусять виконуватися безумовно ДО раннього виходу для одиничної картки (інакше React #310 при зміні 1 ↔ ≥2 елементів групи).
  const [offsetX, setOffsetX] = useState(0);
  const sleep = useRef<{ actief: boolean; id: number; startX: number; startY: number; laatsteDx: number; locked: 'hor' | 'vert' | null }>({
    actief: false,
    id: -1,
    startX: 0,
    startY: 0,
    laatsteDx: 0,
    locked: null,
  });
  const negeerKlikRef = useRef(false);

  // Поодинока подія рендериться безпосередньо як MeldingVeegKaart без зайвої обгортки групи.
  if (groep.leden.length <= 1) {
    if (!hoofd) return null;
    return (
      <MeldingVeegKaart
        lang={lang}
        gebeurtenis={hoofd}
        profiel={profiel}
        geluidContext={geluidContext}
        geselecteerd={geselecteerdId === hoofd.id}
        geforceerdOpen={geforceerdOpen}
        zichtActief={zichtActief}
        handmatigOngelezen={handmatigOngelezenIds?.has(hoofd.id)}
        uitgevoerdeActieSleutels={uitgevoerdeActieSleutels}
        stroomVoorBeschikbaarheid={stroomVoorBeschikbaarheid}
        bijlageVoorkeur={profiel.bijlageWeergave}
        onSelect={() => onSelectGebeurtenis(hoofd)}
        onZichtGelezen={() => onZichtGelezen?.(hoofd)}
        onHandmatigOngelezen={() => onHandmatigOngelezen?.(hoofd)}
        onRegistreerUitgevoerdeActie={(actieId) => onRegistreerUitgevoerdeActie?.(hoofd, actieId)}
        onStatus={(status, min) => onGebeurtenisStatus(hoofd, status, min)}
        onVoorwaardelijkUitstel={onVoorwaardelijkUitstel ? (soort) => onVoorwaardelijkUitstel(hoofd, soort) : undefined}
        onOntleden={(modus, aanbieder) => onOntleden(hoofd, modus, aanbieder)}
        onOpenBijlageModaal={(idx) => onOpenBijlageModaal(hoofd, idx)}
        onOpenActie={onOpenActie}
        kluisInlineSlot={kluisInlineSlot ? kluisInlineSlot(hoofd) : undefined}
      />
    );
  }

  const groepTitel = lang === 'nl' ? groep.titelNl : groep.titelUk;
  const hoofdTitel = schoonKaartTitel(hoofd.titel);
  const kaartStaat = bepaalKaartStaat(hoofd, verrijktHoofd.niveau);
  const heeftOngelezen = groep.ongelezenAantal > 0;
  const isGeselecteerd = Boolean(geselecteerdId && groep.leden.some((lid) => lid.id === geselecteerdId));
  const kanArchiveren = groep.leden.some((lid) => lid.status !== 'archief');

  const groepMetGeluid =
    heeftOngelezen &&
    groep.leden.some((lid) => isMeldingOngelezen(lid) && isMeldingMetGeluid(lid, geluidContext ?? { profiel }));

  const groepOntvangstStaat = groep.leden.every((lid) => bepaalOntvangstStaat(lid) === 'gelezen')
    ? 'gelezen'
    : bepaalOntvangstStaat(hoofd);

  const hoofdSubTekst = (() => {
    const ruw = (hoofd.contextLabel || hoofd.bericht || '').trim();
    if (!ruw || /^[a-z_]+\s*·\s*[a-z_]+$/i.test(ruw)) return '';
    const delen = ruw
      .split(/\s*·\s*/)
      .map((stuk) => vertaalAanmeldMethode(stuk, lang) || stuk.trim())
      .filter(Boolean)
      .join(' · ');
    if (!delen || delen.toLowerCase() === hoofdTitel.toLowerCase()) return '';
    return delen.slice(0, 96);
  })();

  const anker = verrijktHoofd.anker.merkSleutel
    ? verrijktHoofd.anker
    : {
        merkSleutel: groep.merkSleutel,
        icoon: groep.icoon,
        toon: groep.toon,
        label: groepTitel,
      };

  const wisselOpen = () => {
    onSelectGebeurtenis(hoofd);
    setOpen((v) => {
      const volgende = !v;
      if (!volgende) setZichtbareLeden(CHILD_BATCH);
      return volgende;
    });
  };

  const veegRegels = profiel.veeg;
  const veegRichting: 'links' | 'rechts' | null = offsetX > 12 ? 'rechts' : offsetX < -12 ? 'links' : null;
  const linksGeblokkeerd = veegRichting === 'links' && (groep.heeftKritiek && heeftOngelezen);

  const onGroepPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!veegRegels.actief || e.button > 0) return;
    const doel = e.target as HTMLElement | null;
    const geblokkeerd = doel?.closest('button,a,input,select,textarea,[data-geen-veeg]');
    if (geblokkeerd && !geblokkeerd.classList.contains('mel-groep-titel-knop')) return;
    sleep.current = { actief: true, id: e.pointerId, startX: e.clientX, startY: e.clientY, laatsteDx: 0, locked: null };
  };

  const onGroepPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!sleep.current.actief || sleep.current.id !== e.pointerId) return;
    const dx = e.clientX - sleep.current.startX;
    const dy = e.clientY - sleep.current.startY;
    if (!sleep.current.locked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        sleep.current.locked = 'vert';
        sleep.current.actief = false;
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
        sleep.current.locked = 'hor';
        if (typeof window !== 'undefined') window.getSelection?.()?.removeAllRanges?.();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* не критично */
        }
      }
    }
    if (sleep.current.locked === 'hor') {
      const begrensd = Math.max(-150, Math.min(150, dx));
      sleep.current.laatsteDx = begrensd;
      setOffsetX(begrensd);
    }
  };

  const rondGroepVeegAf = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!sleep.current.actief || sleep.current.id !== e.pointerId) return;
    const wasHor = sleep.current.locked === 'hor';
    const rawDx = e.type === 'pointercancel' ? sleep.current.laatsteDx : e.clientX - sleep.current.startX;
    const dx = Math.max(-150, Math.min(150, Math.abs(rawDx) > 0 ? rawDx : sleep.current.laatsteDx));
    sleep.current.actief = false;
    sleep.current.locked = null;
    sleep.current.laatsteDx = 0;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ігноруємо */
    }
    setOffsetX(0);
    if (!wasHor) return;
    if (Math.abs(dx) > 12) {
      negeerKlikRef.current = true;
      window.setTimeout(() => {
        negeerKlikRef.current = false;
      }, 150);
    }
    if (Math.abs(dx) < veegRegels.drempelPx) return;
    if (dx < 0) {
      if (groep.heeftKritiek && heeftOngelezen) return;
      if (kanArchiveren) void onArchiveerGroep(groep);
    } else if (dx > 0) {
      if (heeftOngelezen) void onMarkeerGroepGelezen(groep);
      else wisselOpen();
    }
  };

  const zichtbaarStuk = open ? groep.leden.slice(0, zichtbareLeden) : [];
  const restAantal = Math.max(0, groep.leden.length - zichtbaarStuk.length);

  return (
    <section
      className={`mel-groep-houder${open ? ' is-open' : ' is-ingeklapt'}${heeftOngelezen ? ' is-ongelezen' : ' is-gelezen'}${groep.heeftKritiek ? ' is-kritiek' : ''} is-staat-${kaartStaat}${isGeselecteerd ? ' is-geselecteerd' : ''}`}
      data-testid={`mel-groep-${groep.sleutel}`}
      data-groep-open={open ? '1' : '0'}
      data-groep-soort={groep.soort}
      data-groep-type={groep.typeSleutel}
      aria-label={groepTitel}
    >
      <div className={`mel-veeg-kapsel-baan${open ? ' is-open' : ' is-ingeklapt'}`}>
        {veegRichting && (
          <div
            className={`mel-veeg-achtergrond is-${veegRichting}${linksGeblokkeerd ? ' is-geblokkeerd' : ''}`}
            aria-hidden='true'
          >
            {veegRichting === 'links' ? (
              linksGeblokkeerd ? (
                <>
                  <ShieldAlert size={15} aria-hidden='true' />
                  <span>{t('Захист безпеки', 'Beveiligingsblokkade')}</span>
                </>
              ) : (
                <>
                  <Archive size={15} aria-hidden='true' />
                  <span>{t('В архів', 'Archiveren')}</span>
                </>
              )
            ) : heeftOngelezen ? (
              <>
                <CheckCheck size={15} aria-hidden='true' />
                <span>{t('Прочитана', 'Alles gelezen')}</span>
              </>
            ) : (
              <>
                <ChevronDown size={15} aria-hidden='true' />
                <span>{open ? t('Згорнути', 'Inklappen') : t('Розгорнути', 'Uitklappen')}</span>
              </>
            )}
          </div>
        )}

      <article
        className={`mel-kaart puls-kaart mel-groep-kaart${open ? ' is-open' : ' is-ingeklapt'}${heeftOngelezen ? ' is-ongelezen' : ' is-gelezen'}${groep.heeftKritiek ? ' is-niveau-gevaar' : ''} is-staat-${kaartStaat}${isGeselecteerd ? ' is-geselecteerd' : ''}`}
        style={offsetX ? { transform: `translate3d(${offsetX}px, 0, 0)` } : undefined}
        onPointerDown={onGroepPointerDown}
        onPointerMove={onGroepPointerMove}
        onPointerUp={rondGroepVeegAf}
        onPointerCancel={rondGroepVeegAf}
        onClick={(e) => {
          if (negeerKlikRef.current) return;
          const doel = e.target as HTMLElement | null;
          if (doel?.closest('button,a,input,select,[data-geen-veeg]')) return;
          wisselOpen();
        }}
      >
        <div className='mel-groep-kop-rij'>
          <PulsBronTeken anker={anker} maat={30} />

          <button
            type='button'
            className='mel-groep-titel-knop'
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              if (negeerKlikRef.current) return;
              wisselOpen();
            }}
          >
            <span className='mel-groep-dienst-rij'>
              <span className='mel-groep-dienst-naam'>{groepTitel}</span>
              {typeof groep.zoekHits === 'number' && groep.zoekHits > 0 && (
                <span className='mel-groep-zoek-pil' data-qa-id='mel-groep-zoek-hits'>
                  <Search aria-hidden='true' />
                  <span>{t(`Збігів: ${groep.zoekHits}`, `Treffers: ${groep.zoekHits}`)}</span>
                </span>
              )}
            </span>
            <strong className='mel-groep-hoofd-titel'>{hoofdTitel}</strong>
            {!open && hoofdSubTekst ? <span className='mel-groep-hoofd-sub'>{hoofdSubTekst}</span> : null}
          </button>

          <div className='mel-groep-rechts'>
            {heeftOngelezen && (
              <span
                className={`mel-groep-ongelezen-pil ${groepMetGeluid ? 'is-met-geluid' : 'is-stil'}`}
                data-qa-id='mel-groep-ongelezen'
                title={t(
                  `Непрочитаних у цій групі: ${groep.ongelezenAantal} з ${groep.leden.length}`,
                  `Ongelezen in deze groep: ${groep.ongelezenAantal} van ${groep.leden.length}`,
                )}
              >
                {t(`${groep.ongelezenAantal} нових`, `${groep.ongelezenAantal} nieuw`)}
              </span>
            )}

            <button
              type='button'
              className='mel-groep-klap-pil'
              data-qa-id='mel-groep-klap'
              aria-expanded={open}
              title={
                open
                  ? t(`Згорнути групу (${groep.leden.length})`, `Groep inklappen (${groep.leden.length})`)
                  : t(`Розгорнути групу (${groep.leden.length})`, `Groep uitklappen (${groep.leden.length})`)
              }
              onClick={(e) => {
                e.stopPropagation();
                wisselOpen();
              }}
            >
              <span>
                {open
                  ? t(`Усього ${groep.leden.length}`, `Totaal ${groep.leden.length}`)
                  : t(`Ще ${groep.leden.length - 1} у групі`, `Nog ${groep.leden.length - 1} in groep`)}
              </span>
              <ChevronDown className={`mel-pijl-klap${open ? ' is-open' : ''}`} aria-hidden='true' />
            </button>

            <span className='mel-tijd'>{relatieveTijd(groep.laatstBijgewerktOp, lang)}</span>

            <PulsOntvangstVinkjes
              staat={groepOntvangstStaat}
              afgeleverdOp={hoofd.afgeleverdOp}
              gelezenOp={hoofd.gelezenOp}
              lang={lang}
            />
          </div>
        </div>

        {(heeftOngelezen || kanArchiveren) && (
          <div className='mel-groep-acties' data-geen-veeg='1'>
            {heeftOngelezen && (
              <button
                type='button'
                className='mel-groep-actie-knop is-gelezen'
                data-qa-id='mel-groep-gelezen'
                onClick={(e) => {
                  e.stopPropagation();
                  void onMarkeerGroepGelezen(groep);
                }}
              >
                <CheckCheck aria-hidden='true' />
                <span>{t('Позначити всю групу прочитаною', 'Hele groep als gelezen markeren')}</span>
              </button>
            )}
            {kanArchiveren && (
              <button
                type='button'
                className='mel-groep-actie-knop is-archief'
                data-qa-id='mel-groep-archief'
                onClick={(e) => {
                  e.stopPropagation();
                  void onArchiveerGroep(groep);
                }}
              >
                <Archive aria-hidden='true' />
                <span>{t('Очистити всю групу в архів', 'Hele groep archiveren')}</span>
              </button>
            )}
          </div>
        )}
      </article>
      </div>

      {open && (
        <div className='mel-groep-leden' data-qa-id='mel-groep-leden' data-geen-veeg='1'>
          {zichtbaarStuk.map((lid) => (
            <MeldingVeegKaart
              key={lid.id}
              lang={lang}
              gebeurtenis={lid}
              profiel={profiel}
              geluidContext={geluidContext}
              geselecteerd={geselecteerdId === lid.id}
              standaardOpen={false}
              zichtActief={zichtActief}
              handmatigOngelezen={handmatigOngelezenIds?.has(lid.id)}
              inGroep
              uitgevoerdeActieSleutels={uitgevoerdeActieSleutels}
              stroomVoorBeschikbaarheid={stroomVoorBeschikbaarheid}
              bijlageVoorkeur={profiel.bijlageWeergave}
              onSelect={() => onSelectGebeurtenis(lid)}
              onZichtGelezen={() => onZichtGelezen?.(lid)}
              onHandmatigOngelezen={() => onHandmatigOngelezen?.(lid)}
              onRegistreerUitgevoerdeActie={(actieId) => onRegistreerUitgevoerdeActie?.(lid, actieId)}
              onStatus={(status, min) => onGebeurtenisStatus(lid, status, min)}
              onVoorwaardelijkUitstel={onVoorwaardelijkUitstel ? (soort) => onVoorwaardelijkUitstel(lid, soort) : undefined}
              onOntleden={(modus, aanbieder) => onOntleden(lid, modus, aanbieder)}
              onOpenBijlageModaal={(idx) => onOpenBijlageModaal(lid, idx)}
              onOpenActie={onOpenActie}
              kluisInlineSlot={kluisInlineSlot ? kluisInlineSlot(lid) : undefined}
            />
          ))}

          {restAantal > 0 && (
            <div className='mel-groep-meer-rij'>
              <button
                type='button'
                className='mel-groep-meer-knop'
                data-qa-id='mel-groep-meer'
                onClick={(e) => {
                  e.stopPropagation();
                  setZichtbareLeden((c) => c + CHILD_BATCH);
                }}
              >
                {t(`Показати ще в групі (${restAantal})`, `Meer in groep tonen (${restAantal})`)}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
