// Ієрархічне дерево гнучких поштових груп і фільтр каналів у єдиному мультипровайдерному просторі (MAILGROEP-001).
// Hiërarchische boom van flexibele mailgroepen en multi-provider kanalenfilter in één werkruimte.
import { useMemo, useRef, useState } from 'react';
import { AppWindow, ChevronDown, ChevronRight, FolderPlus, GripVertical, Inbox, Pencil, Reply, Send, Tag } from 'lucide-react';
import type { MailKanaalPaspoort, MailVerzendingModus } from '../../shared/mail-aanbieder-grenzen';
import type { MailGroepDefinitie } from '../../shared/mail-groepering';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import { MailKanaalInfoPopover, type KanaalPopoverDoel } from './mail-groep-contextmenu';
import MailGroepAntwoordMenuKnop, { openOpstelVoorGroep } from './MailGroepAntwoordMenuKnop';
import {
  alleKanalenSamenvattingTekst,
  KanaalProfielAvatar,
  KanalenOrbitaEmbleem,
  losKanaalProfielOp,
  MailKanalenInlineStrook,
  MailKanalenKiezerPortaal,
  usePastKanalenInEenRij,
} from './MailKanalenKiezerOnderdelen';
import {
  bepaalRijDropZone,
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  startAanraakGroepSleep,
  toonInvoegLijn,
  useMailGroepenWerkruimte,
  verbergInvoegLijn,
  verzamelClientPlusIndexBerichten,
  type MailSleepPayload,
  zetMailSleepGegevens,
} from './mail-groepen-werkruimte-staat';

type Taal = 'uk' | 'nl';

export type MailGroepOverzichtRij = MailGroepDefinitie & {
  totaalAantal: number;
  ongelezenAantal: number;
  beschrijving?: string;
  standaardAntwoordModus?: MailVerzendingModus;
  standaardKanaalSleutel?: string;
};

type Props = {
  taal: Taal;
  groepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  actieveGroepId: string;
  actiefKanaalFilter: string;
  zonderGroepAantal: number;
  totaalEenheden: number;
  oudeRegelsVoorbeeld?: boolean;
  opKiesGroep: (groepId: string) => void;
  opKiesKanaal: (kanaalSleutel: string) => void;
  opNieuweGroep: (ouderGroepId?: string | null, vooraf?: MailSleepPayload | null) => void;
  opBewerkGroep: (groep: MailGroepOverzichtRij) => void;
  opAntwoordGroep: (groep: MailGroepOverzichtRij) => void;
  opHerverbindKanaal?: (kanaal: MailKanaalPaspoort) => void;
  openVensterGroepIds?: readonly string[];
  groepBerichtIds?: ReadonlyMap<string, readonly string[]>;
  opOpenGroepVenster?: (groep: MailGroepOverzichtRij) => void;
  opDropOpGroep?: (doelGroepId: string, payload: MailSleepPayload) => void;
};

type BoomNode = {
  groep: MailGroepOverzichtRij;
  diepte: number;
  pad: string[];
};

export function bouwPlatteBoom(groepen: readonly MailGroepOverzichtRij[]): BoomNode[] {
  const perOuder = new Map<string, MailGroepOverzichtRij[]>();
  const bekend = new Set(groepen.map((g) => g.id));
  for (const g of groepen) {
    const sleutel = g.ouderGroepId && bekend.has(g.ouderGroepId) ? g.ouderGroepId : '';
    const lijst = perOuder.get(sleutel) || [];
    lijst.push(g);
    perOuder.set(sleutel, lijst);
  }
  const uit: BoomNode[] = [];
  const bezocht = new Set<string>();

  const loop = (ouderId: string, diepte: number, pad: string[]) => {
    const kinderen = (perOuder.get(ouderId) || []).slice().sort((a, b) => a.volgorde - b.volgorde);
    for (const k of kinderen) {
      if (bezocht.has(k.id)) continue;
      bezocht.add(k.id);
      const nieuwPad = [...pad, k.naam];
      uit.push({ groep: k, diepte, pad: nieuwPad });
      loop(k.id, diepte + 1, nieuwPad);
    }
  };

  loop('', 0, []);
  return uit;
}

export default function MailGroepenBoom({
  taal,
  groepen,
  kanalen,
  actieveGroepId,
  actiefKanaalFilter,
  zonderGroepAantal,
  totaalEenheden,
  oudeRegelsVoorbeeld = false,
  opKiesGroep,
  opKiesKanaal,
  opNieuweGroep,
  opBewerkGroep,
  opAntwoordGroep,
  opHerverbindKanaal,
  openVensterGroepIds = [],
  groepBerichtIds,
  opOpenGroepVenster,
  opDropOpGroep,
}: Props) {
  const t = (uk: string, nl: string) => (taal === 'uk' ? uk : nl);
  const ws = useMailGroepenWerkruimte();
  const vastgehoudenSleep = ws.vastgehoudenSleep;
  const [sleepOverId, setSleepOverId] = useState('');
  const [nieuwSleepOver, setNieuwSleepOver] = useState(false);
  const [kanaalInfo, setKanaalInfo] = useState<KanaalPopoverDoel | null>(null);
  const [kanaalKiezerOpen, setKanaalKiezerOpen] = useState(false);
  const paneelRef = useRef<HTMLElement | null>(null);
  const boomMeetHouderRef = useRef<HTMLDivElement | null>(null);
  const boomMeetRijRef = useRef<HTMLDivElement | null>(null);
  const boomKiezerAnkerRef = useRef<HTMLButtonElement | null>(null);
  const alleBerichten = useMemo(() => verzamelClientPlusIndexBerichten(ws.overzichtSnapshot), [ws.overzichtSnapshot]);
  const boomMeetSleutel = `${taal}:${kanalen.map((k) => `${k.sleutel}:${k.status}:${k.naam || ''}:${k.verzondenVandaagOntvangers}`).join('|')}`;
  const boomPastInEenRij = usePastKanalenInEenRij(paneelRef, boomMeetHouderRef, boomMeetRijRef, boomMeetSleutel);
  const openSet = new Set(openVensterGroepIds);
  const mandjeSet = new Set(ws.antwoordMandje.groepIds);
  const knopen = bouwPlatteBoom(groepen);
  const actieveGroep = groepen.find((g) => g.id === actieveGroepId) || null;
  const actiefBoomKanaal = actiefKanaalFilter && actiefKanaalFilter !== 'all'
    ? kanalen.find((k) => k.sleutel === actiefKanaalFilter) || null
    : null;
  const actiefBoomProf = actiefBoomKanaal ? losKanaalProfielOp(actiefBoomKanaal, ws.kanaalProfielen, alleBerichten) : null;
  const openBoomKanaalInfo = (k: MailKanaalPaspoort, rect: DOMRect) => {
    setKanaalInfo({
      kanaalSleutel: k.sleutel,
      email: k.email,
      merk: k.merk,
      aanbieder: k.dienstNaam,
      status: k.status,
      ankerRect: rect,
    });
  };

  return (
    <section ref={paneelRef} className="mail-groepen-paneel" aria-label={t('Групи та канали пошти', 'Mailgroepen en kanalen')}>
      <div ref={boomMeetHouderRef} className="mail-kanalen-meet-houder" aria-hidden="true">
        <div ref={boomMeetRijRef} className="mail-kanalen-meet-rij-ankor">
          <MailKanalenInlineStrook
            meetModus
            taal={taal}
            kanalen={kanalen}
            kanaalProfielen={ws.kanaalProfielen}
            alleBerichten={alleBerichten}
            actiefKanaalFilter={actiefKanaalFilter}
            toonVerzendTeller
            opHerverbindKanaal={opHerverbindKanaal}
          />
        </div>
      </div>

      {boomPastInEenRij ? (
        <MailKanalenInlineStrook
          taal={taal}
          kanalen={kanalen}
          kanaalProfielen={ws.kanaalProfielen}
          alleBerichten={alleBerichten}
          actiefKanaalFilter={actiefKanaalFilter}
          toonVerzendTeller
          opKiesKanaal={opKiesKanaal}
          opOpenKanaalInfo={openBoomKanaalInfo}
          opHerverbindKanaal={opHerverbindKanaal}
        />
      ) : (
        <div className="mail-kanalen-boom-kiezer-rij">
          <button
            ref={boomKiezerAnkerRef}
            type="button"
            className="mail-kanalen-actief-samenvatting is-boom-kiezer"
            aria-haspopup="dialog"
            aria-expanded={kanaalKiezerOpen}
            onClick={() => setKanaalKiezerOpen((v) => !v)}
          >
            {actiefBoomKanaal && actiefBoomProf ? (
              <>
                <KanaalProfielAvatar
                  kanaal={actiefBoomKanaal}
                  naam={actiefBoomProf.naam}
                  foto={actiefBoomProf.foto}
                  maat={32}
                />
                <span className="mail-kanaal-profiel-tekst">
                  <strong className="mail-kanaal-profiel-naam">{actiefBoomProf.naam}</strong>
                  <small className="mail-kanaal-profiel-adres">{actiefBoomKanaal.email}</small>
                </span>
              </>
            ) : (
              <>
                <KanalenOrbitaEmbleem
                  kanalen={kanalen}
                  kanaalProfielen={ws.kanaalProfielen}
                  alleBerichten={alleBerichten}
                  maat={34}
                />
                <span className="mail-kanaal-profiel-tekst">
                  <strong className="mail-kanaal-profiel-naam">{t('Усі канали', 'Alle kanalen')}</strong>
                  <small className="mail-kanaal-profiel-adres">{alleKanalenSamenvattingTekst(taal, kanalen)}</small>
                </span>
              </>
            )}
            <em className="mail-groep-teller">{kanalen.length}</em>
            <ChevronDown
              size={14}
              className={kanaalKiezerOpen ? 'mail-kanalen-samenvatting-pijl is-open' : 'mail-kanalen-samenvatting-pijl'}
              aria-hidden="true"
            />
          </button>

          <MailKanalenKiezerPortaal
            taal={taal}
            open={kanaalKiezerOpen}
            ankerRef={boomKiezerAnkerRef}
            kanalen={kanalen}
            kanaalProfielen={ws.kanaalProfielen}
            alleBerichten={alleBerichten}
            actiefKanaalFilter={actiefKanaalFilter}
            toonVerzendTeller
            opKiesKanaal={opKiesKanaal}
            opOpenKanaalInfo={openBoomKanaalInfo}
            opHerverbindKanaal={opHerverbindKanaal}
            opSluit={() => setKanaalKiezerOpen(false)}
          />
        </div>
      )}

      <div className="mail-groepen-kop">
        <div className="mail-groepen-titel">
          <Tag size={15} aria-hidden="true" />
          <strong>{t('Гнучкі групи пошти', 'Flexibele mailgroepen')}</strong>
          {oudeRegelsVoorbeeld && (
            <small className="mail-groepen-oud-tip">
              {t('Попередній перегляд зі старих правил', 'Voorbeeld op basis van oude regels')}
            </small>
          )}
        </div>
        <div className="mail-groepen-kop-acties">
          {actieveGroep && (
            <>
              <MailGroepAntwoordMenuKnop
                taal={taal}
                weergave="pil"
                icoonMaat={14}
                knopTekst={t('Відповісти групі', 'Groep beantwoorden')}
                knopTitel={t('Відповісти або переслати групі', 'Groep beantwoorden of doorsturen')}
                menuTitel={actieveGroep.naam}
                className="mail-groep-actie-primair"
                actiefInMandje={mandjeSet.has(actieveGroep.id)}
                opties={[
                  {
                    id: 'antwoord-groep',
                    label: t('Відповісти групі', 'Groep beantwoorden'),
                    icoon: 'antwoord-groep',
                    opKlik: () => opAntwoordGroep(actieveGroep),
                  },
                  {
                    id: 'doorsturen-groep',
                    label: t('Написати / переслати в групу', 'Schrijven / doorsturen naar groep'),
                    icoon: 'doorsturen-groep',
                    scheiderErvoor: true,
                    opKlik: () =>
                      openOpstelVoorGroep({
                        groepId: actieveGroep.id,
                        groepNaam: actieveGroep.naam,
                        taal,
                      }),
                  },
                  {
                    id: 'mandje',
                    label: mandjeSet.has(actieveGroep.id)
                      ? t('Прибрати групу з відповіді (✓)', 'Uit antwoordselectie halen (✓)')
                      : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                    icoon: 'mandje',
                    actief: mandjeSet.has(actieveGroep.id),
                    scheiderErvoor: true,
                    opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(actieveGroep.id),
                  },
                ]}
              />
              <button
                type="button"
                className="mail-groep-actie"
                onClick={() => opNieuweGroep(actieveGroep.id)}
              >
                <FolderPlus size={14} aria-hidden="true" />
                <span>{t('Підгрупа', 'Subgroep')}</span>
              </button>
              <button
                type="button"
                className="mail-groep-actie"
                onClick={() => opBewerkGroep(actieveGroep)}
              >
                <Pencil size={14} aria-hidden="true" />
                <span>{t('Налаштувати', 'Bewerken')}</span>
              </button>
            </>
          )}
          <button
            type="button"
            data-mail-drop-nieuwe-groep="1"
            className={nieuwSleepOver ? 'mail-groep-actie is-sleep-doel' : 'mail-groep-actie'}
            title={t('Натисніть або перетягніть сюди листи, щоб створити нову групу з ними', 'Klik of sleep berichten hierheen om direct een nieuwe groep te maken')}
            onClick={() => opNieuweGroep(null)}
            onDragOver={(e) => {
              e.preventDefault();
              if (!nieuwSleepOver) setNieuwSleepOver(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setNieuwSleepOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setNieuwSleepOver(false);
              mailGroepenWerkruimteBeheer.zetActieveSleep(null);
              const payload = leesMailSleepGegevens(e.dataTransfer);
              if (payload?.berichtIds.length) opNieuweGroep(null, payload);
            }}
          >
            <FolderPlus size={14} aria-hidden="true" />
            <span>{t('Нова група', 'Nieuwe groep')}</span>
          </button>
        </div>
      </div>

      <nav className="mail-groepen-boom" aria-label={t('Список груп пошти', 'Lijst van mailgroepen')}>
        <button
          type="button"
          className={!actieveGroepId ? 'mail-groep-rij active' : 'mail-groep-rij'}
          onClick={() => opKiesGroep('')}
        >
          <Inbox size={15} aria-hidden="true" />
          <span className="mail-groep-naam">{t('Усі вхідні', 'Alle inkomende')}</span>
          <em className="mail-groep-teller">{totaalEenheden}</em>
        </button>

        <button
          type="button"
          className={actieveGroepId === 'zonder_groep' ? 'mail-groep-rij active' : 'mail-groep-rij'}
          onClick={() => opKiesGroep('zonder_groep')}
        >
          <span className="mail-groep-kleur-stip is-leeg" aria-hidden="true" />
          <span className="mail-groep-naam">{t('Поза групами', 'Zonder groep')}</span>
          <em className="mail-groep-teller">{zonderGroepAantal}</em>
        </button>

        {knopen.map(({ groep, diepte, pad }) => {
          const actief = actieveGroepId === groep.id;
          const visueelNiveau = Math.min(2, diepte);
          const vensterOpen = openSet.has(groep.id);
          const sleepDoel = sleepOverId === groep.id;
          const groepIdsVoorSleep = groepBerichtIds?.get(groep.id) || [];
          const opAfzenders = groep.filter.soort === 'groep' ? groep.filter.opgenomen?.afzenders : undefined;
          const opOnderwerpen = groep.filter.soort === 'groep' ? groep.filter.opgenomen?.onderwerpen : undefined;
          const kanPlaatsenInGroep = Boolean(
            vastgehoudenSleep
            && !(vastgehoudenSleep.soort === 'hele-groep' && vastgehoudenSleep.bronGroepId === groep.id),
          );
          return (
            <div
              key={groep.id}
              data-mail-drop-groep={groep.id}
              data-mail-drop-groep-naam={groep.naam}
              className={[
                'mail-groep-rij-houder',
                actief ? 'active' : '',
                sleepDoel ? 'is-sleep-doel' : '',
              ].filter(Boolean).join(' ')}
              data-diepte={visueelNiveau}
              title={t('Киньте сюди лист або іншу групу, щоб об’єднати', 'Sleep een bericht of groep hierheen om samen te voegen')}
              onDragOver={(e) => {
                if (!opDropOpGroep) return;
                e.preventDefault();
                e.stopPropagation();
                if (ws.actieveSleep?.soort === 'hele-groep' && ws.actieveSleep.bronGroepId !== groep.id) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const zone = bepaalRijDropZone(rect, e.clientY);
                  if (zone === 'boven' || zone === 'onder') {
                    setSleepOverId('');
                    toonInvoegLijn(
                      rect.left,
                      rect.width,
                      zone === 'boven' ? rect.top - 2 : rect.bottom + 1,
                      t(`↕ Вставити ${zone === 'boven' ? 'перед' : 'після'} «${groep.naam}»`, `↕ ${zone === 'boven' ? 'Voor' : 'Na'} ‘${groep.naam}’ plaatsen`),
                    );
                    return;
                  }
                }
                verbergInvoegLijn();
                if (sleepOverId !== groep.id) setSleepOverId(groep.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  verbergInvoegLijn();
                  if (sleepOverId === groep.id) setSleepOverId('');
                }
              }}
              onDrop={(e) => {
                if (!opDropOpGroep) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const zone = bepaalRijDropZone(rect, e.clientY);
                verbergInvoegLijn();
                setSleepOverId('');
                mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                const payload = leesMailSleepGegevens(e.dataTransfer);
                if (!payload || (!payload.berichtIds.length && !payload.afzenders?.length && !payload.onderwerpenPatronen?.length && payload.soort !== 'hele-groep')) return;
                if (payload.soort === 'hele-groep' && payload.bronGroepId === groep.id) return;
                if (payload.soort === 'hele-groep' && payload.bronGroepId && (zone === 'boven' || zone === 'onder')) {
                  mailGroepenWerkruimteBeheer.voerBoomHerordenUit(payload.bronGroepId, groep.id, zone);
                  return;
                }
                opDropOpGroep(groep.id, payload);
              }}
            >
              <span
                className="mail-rij-sleep-greep"
                draggable
                title={t('Потягніть групу на іншу групу або у відкрите вікно, щоб об’єднати', 'Sleep deze groep naar een andere groep of venster om samen te voegen')}
                aria-label={t('Перетягнути групу', 'Groep slepen')}
                onPointerDown={(e) => {
                  startAanraakGroepSleep(e, {
                    label: `${t('Група', 'Groep')}: ${groep.naam}`,
                    payload: () => ({
                      soort: 'hele-groep',
                      berichtIds: [...groepIdsVoorSleep],
                      onderwerpen: [groep.naam],
                      ...(opAfzenders?.length ? { afzenders: [...opAfzenders] } : {}),
                      ...(opOnderwerpen?.length ? { onderwerpenPatronen: [...opOnderwerpen] } : {}),
                      bronGroepId: groep.id,
                      bronGroepNaam: groep.naam,
                    }),
                    onDropOpGroep: opDropOpGroep,
                  });
                }}
                onDragStart={(e) => {
                  const houder = e.currentTarget.closest('.mail-groep-rij-houder');
                  if (houder && e.dataTransfer?.setDragImage) e.dataTransfer.setDragImage(houder, 20, 18);
                  zetMailSleepGegevens(e.dataTransfer, {
                    soort: 'hele-groep',
                    berichtIds: [...groepIdsVoorSleep],
                    onderwerpen: [groep.naam],
                    ...(opAfzenders?.length ? { afzenders: [...opAfzenders] } : {}),
                    ...(opOnderwerpen?.length ? { onderwerpenPatronen: [...opOnderwerpen] } : {}),
                    bronGroepId: groep.id,
                    bronGroepNaam: groep.naam,
                  }, e.currentTarget);
                }}
                onDragEnd={() => {
                  verbergInvoegLijn();
                  mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                }}
              >
                <GripVertical size={12} aria-hidden="true" />
              </span>
              <button
                type="button"
                className={actief ? 'mail-groep-rij active' : 'mail-groep-rij'}
                title={pad.join(' → ')}
                onClick={() => opKiesGroep(groep.id)}
              >
                <GroepIcoonWeergave
                  icoon={groep.icoon}
                  kleur={groep.kleur || '#2563eb'}
                  eigenLogos={ws.eigenLogos}
                  maat={15}
                  taal={taal}
                />
                {diepte >= 2 && (
                  <span className="mail-groep-pad" aria-hidden="true">
                    {pad[0]}
                    <ChevronRight size={12} />
                  </span>
                )}
                <span className="mail-groep-naam">{groep.naam}</span>
                {!groep.actief && <small className="mail-groep-uit">{t('вимк.', 'uit')}</small>}
                <em className="mail-groep-teller">
                  {groep.ongelezenAantal > 0 ? `${groep.ongelezenAantal}/${groep.totaalAantal}` : groep.totaalAantal}
                </em>
              </button>
              {kanPlaatsenInGroep && (
                <button
                  type="button"
                  className="mail-rij-plaats-hier"
                  title={t('Нанести утримуване у цю групу', 'Vastgehouden items in deze groep plaatsen')}
                  onClick={() =>
                    mailGroepenWerkruimteBeheer.plaatsVastgehoudenOpDoel({
                      soort: 'groep',
                      doelGroepId: groep.id,
                    })
                  }
                >
                  ⊕ {t('Нанести', 'Plaatsen')}
                </button>
              )}
              <div className="mail-groep-snelknoppen">
                {opOpenGroepVenster && (
                  <button
                    type="button"
                    className={vensterOpen ? 'is-actief' : undefined}
                    title={t('Відкрити в окремому вікні (можна тримати кілька поруч)', 'In zwevend venster openen')}
                    aria-label={`${t('Відкрити у вікні', 'Openen in venster')} ${groep.naam}`}
                    aria-pressed={vensterOpen}
                    onClick={() => opOpenGroepVenster(groep)}
                  >
                    <AppWindow size={13} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  title={t('Додати підгрупу', 'Subgroep toevoegen')}
                  aria-label={`${t('Додати підгрупу до', 'Subgroep toevoegen aan')} ${groep.naam}`}
                  onClick={() => opNieuweGroep(groep.id)}
                >
                  <FolderPlus size={13} aria-hidden="true" />
                </button>
                <MailGroepAntwoordMenuKnop
                  taal={taal}
                  weergave="icoon"
                  icoonMaat={13}
                  actiefInMandje={mandjeSet.has(groep.id)}
                  knopTitel={t('Відповісти або переслати групі', 'Groep beantwoorden of doorsturen')}
                  menuTitel={groep.naam}
                  opties={[
                    {
                      id: 'antwoord-groep',
                      label: t('Відповісти групі', 'Groep beantwoorden'),
                      icoon: 'antwoord-groep',
                      opKlik: () => opAntwoordGroep(groep),
                    },
                    {
                      id: 'doorsturen-groep',
                      label: t('Написати / переслати в групу', 'Schrijven / doorsturen naar groep'),
                      icoon: 'doorsturen-groep',
                      scheiderErvoor: true,
                      opKlik: () =>
                        openOpstelVoorGroep({
                          groepId: groep.id,
                          groepNaam: groep.naam,
                          taal,
                        }),
                    },
                    {
                      id: 'mandje',
                      label: mandjeSet.has(groep.id)
                        ? t('Прибрати групу з відповіді (✓)', 'Uit antwoordselectie halen (✓)')
                        : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                      icoon: 'mandje',
                      actief: mandjeSet.has(groep.id),
                      scheiderErvoor: true,
                      opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(groep.id),
                    },
                  ]}
                />
                <button
                  type="button"
                  title={t('Редагувати групу', 'Groep bewerken')}
                  aria-label={`${t('Редагувати групу', 'Groep bewerken')} ${groep.naam}`}
                  onClick={() => opBewerkGroep(groep)}
                >
                  <Pencil size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </nav>
      <MailKanaalInfoPopover
        taal={taal}
        doel={kanaalInfo}
        opSluit={() => setKanaalInfo(null)}
        opHerverbind={(sleutel) => {
          const gevonden = kanalen.find((x) => x.sleutel === sleutel);
          if (gevonden && opHerverbindKanaal) opHerverbindKanaal(gevonden);
        }}
      />
    </section>
  );
}
