// Згортальний блок «Гнучкі групи» всередині рідної бічної панелі MailSidebarNavigation (MAILGROEP-002).
// Зберігає всі стандартні теки й мітки пошти поруч, додає 5 режимів сортування зі стабілізацією анти-стрибок,
// згортальні гілки, швидке додавання до відповіді (+↩), відкриття паралельних вікон (↗) і контекстне меню.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderPlus,
  GripVertical,
  Maximize2,
  Pencil,
  Plus,
  Reply,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  berekenGroepLidmaatschap,
  type MailGroepenSorteerModus,
} from '../../shared/mail-groepering';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import { MailGroepContextMenu, type ContextMenuStaat } from './mail-groep-contextmenu';
import MailGroepAntwoordMenuKnop, { openOpstelVoorGroep } from './MailGroepAntwoordMenuKnop';
import {
  bepaalRijDropZone,
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  schrijfSysteemKlembord,
  startAanraakGroepSleep,
  toonInvoegLijn,
  useMailGroepenWerkruimte,
  verbergInvoegLijn,
  verzamelClientPlusIndexBerichten,
  zetMailSleepGegevens,
} from './mail-groepen-werkruimte-staat';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

type Taal = 'uk' | 'nl';

const SORTEER_OPTIES: ReadonlyArray<{ id: MailGroepenSorteerModus; uk: string; nl: string }> = [
  { id: 'handmatig', uk: 'Вручну', nl: 'Handmatig' },
  { id: 'az', uk: 'А→Я', nl: 'A→Z' },
  { id: 'aantal', uk: 'За к-стю', nl: 'Aantal' },
  { id: 'recent', uk: 'Останні', nl: 'Recent' },
  { id: 'activiteit', uk: 'Активність', nl: 'Activiteit' },
];

export default function MailGroepenZijbalkSectie({ taal }: { taal: Taal }) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const staat = useMailGroepenWerkruimte();
  const snapshot = staat.overzichtSnapshot;
  const groepen = snapshot?.groepen || [];
  const [sleepOverId, setSleepOverId] = useState('');
  const [nieuwSleepOver, setNieuwSleepOver] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuStaat | null>(null);
  const [bevrorenVolgorde, setBevrorenVolgorde] = useState<string[]>([]);
  const vorigeModusRef = useRef<MailGroepenSorteerModus>(staat.groepenSorteerModus);

  const alleBerichten = useMemo(() => verzamelClientPlusIndexBerichten(snapshot), [snapshot]);
  const lidmaatschap = useMemo(
    () => (groepen.length ? berekenGroepLidmaatschap(alleBerichten, groepen) : null),
    [alleBerichten, groepen],
  );
  const laatsteTsPerGroep = useMemo(() => {
    const m = new Map<string, number>();
    const ongelezenMap = new Map<string, number>();
    if (!lidmaatschap) return { laatste: m, ongelezen: ongelezenMap };
    const bMap = new Map(alleBerichten.map((b) => [b.id, b]));
    for (const g of groepen) {
      const ids = lidmaatschap.perGroep.get(g.id) || [];
      let maxTs = 0;
      let unr = 0;
      for (const id of ids) {
        const b = bMap.get(id);
        if (!b) continue;
        if ((b.ontvangenOp || 0) > maxTs) maxTs = b.ontvangenOp || 0;
        if (b.ongelezen) unr += 1;
      }
      m.set(g.id, maxTs);
      ongelezenMap.set(g.id, unr);
    }
    return { laatste: m, ongelezen: ongelezenMap };
  }, [alleBerichten, groepen, lidmaatschap]);

  const sorteerKinderen = (lijst: MailGroepOverzichtRij[], modus: MailGroepenSorteerModus): MailGroepOverzichtRij[] => {
    const kopie = [...lijst];
    if (modus === 'az') return kopie.sort((a, b) => a.naam.localeCompare(b.naam, nl ? 'nl' : 'uk'));
    if (modus === 'aantal') return kopie.sort((a, b) => (b.totaalAantal - a.totaalAantal) || a.volgorde - b.volgorde);
    if (modus === 'recent') return kopie.sort((a, b) => ((laatsteTsPerGroep.laatste.get(b.id) || 0) - (laatsteTsPerGroep.laatste.get(a.id) || 0)) || a.volgorde - b.volgorde);
    if (modus === 'activiteit') {
      return kopie.sort((a, b) => {
        const ua = laatsteTsPerGroep.ongelezen.get(a.id) || a.ongelezenAantal || 0;
        const ub = laatsteTsPerGroep.ongelezen.get(b.id) || b.ongelezenAantal || 0;
        return (ub - ua) || ((laatsteTsPerGroep.laatste.get(b.id) || 0) - (laatsteTsPerGroep.laatste.get(a.id) || 0));
      });
    }
    return kopie.sort((a, b) => a.volgorde - b.volgorde || a.naam.localeCompare(b.naam, nl ? 'nl' : 'uk'));
  };

  const dynamischeVolgorde = useMemo(
    () => sorteerKinderen(groepen, staat.groepenSorteerModus).map((g) => g.id),
    [groepen, staat.groepenSorteerModus, laatsteTsPerGroep],
  );

  // Стабільне сортування: при зміні режиму оновлюємо знімок; коли приходить новий лист — не перестрибує саме.
  useEffect(() => {
    if (vorigeModusRef.current !== staat.groepenSorteerModus || !bevrorenVolgorde.length) {
      vorigeModusRef.current = staat.groepenSorteerModus;
      setBevrorenVolgorde(dynamischeVolgorde);
      return;
    }
    if (staat.groepenSorteerModus !== 'recent' && staat.groepenSorteerModus !== 'activiteit') {
      setBevrorenVolgorde(dynamischeVolgorde);
    }
  }, [staat.groepenSorteerModus, dynamischeVolgorde.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const heeftUitgesteldeWijziging = useMemo(() => {
    if (staat.groepenSorteerModus !== 'recent' && staat.groepenSorteerModus !== 'activiteit') return 0;
    const dynIds = dynamischeVolgorde.filter((id) => bevrorenVolgorde.includes(id));
    const bevIds = bevrorenVolgorde.filter((id) => dynamischeVolgorde.includes(id));
    let diff = 0;
    for (let i = 0; i < Math.min(dynIds.length, bevIds.length); i += 1) {
      if (dynIds[i] !== bevIds[i]) diff += 1;
    }
    return diff;
  }, [staat.groepenSorteerModus, dynamischeVolgorde, bevrorenVolgorde]);

  const boomRijen = useMemo(() => {
    const bekend = new Set(groepen.map((g) => g.id));
    const perOuder = new Map<string, MailGroepOverzichtRij[]>();
    for (const g of groepen) {
      const sleutel = g.ouderGroepId && bekend.has(g.ouderGroepId) ? g.ouderGroepId : '';
      const arr = perOuder.get(sleutel) || [];
      arr.push(g);
      perOuder.set(sleutel, arr);
    }
    const rang = new Map(bevrorenVolgorde.map((id, i) => [id, i]));
    const uit: Array<{ groep: MailGroepOverzichtRij; diepte: number; pad: string[]; kindAantal: number }> = [];
    const ingeklapt = new Set(staat.ingeklapteGroepIds);
    const bezocht = new Set<string>();

    const loop = (ouderId: string, diepte: number, pad: string[]) => {
      const basis = perOuder.get(ouderId) || [];
      const gesorteerd =
        staat.groepenSorteerModus === 'recent' || staat.groepenSorteerModus === 'activiteit'
          ? [...basis].sort((a, b) => (rang.get(a.id) ?? 9999) - (rang.get(b.id) ?? 9999) || a.volgorde - b.volgorde)
          : sorteerKinderen(basis, staat.groepenSorteerModus);
      for (const g of gesorteerd) {
        if (bezocht.has(g.id)) continue;
        bezocht.add(g.id);
        const kinderen = perOuder.get(g.id) || [];
        const nieuwPad = [...pad, g.naam];
        uit.push({ groep: g, diepte, pad: nieuwPad, kindAantal: kinderen.length });
        if (!ingeklapt.has(g.id) && kinderen.length) {
          loop(g.id, diepte + 1, nieuwPad);
        }
      }
    };
    loop('', 0, []);
    return uit;
  }, [groepen, bevrorenVolgorde, staat.groepenSorteerModus, staat.ingeklapteGroepIds, laatsteTsPerGroep]);

  if (!snapshot) return null;

  const openVensterSet = new Set(staat.openGroepVensterIds);
  const mandjeGroepSet = new Set(staat.antwoordMandje.groepIds);
  const ingeklaptSet = new Set(staat.ingeklapteGroepIds);
  const sectieOpen = staat.groepenSectieOpen;

  const openGroepCtx = (e: React.MouseEvent, g: MailGroepOverzichtRij, pad: string[]) => {
    e.preventDefault();
    e.stopPropagation();
    const inMandje = mandjeGroepSet.has(g.id);
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      titel: g.naam,
      acties: [
        {
          id: 'open-lezer',
          label: t('Відкрити в читачі пошти', 'In maillezer openen'),
          icoon: <Maximize2 size={14} />,
          opKlik: () => mailGroepenWerkruimteBeheer.openGroepInLezer(g.id),
        },
        {
          id: 'open-venster',
          label: t('Відкрити в окремому вікні (↗)', 'Openen in apart venster'),
          icoon: <AppWindow size={14} />,
          opKlik: () => mailGroepenWerkruimteBeheer.openGroepVenster(g.id),
        },
        {
          id: 'mandje',
          label: inMandje
            ? t('Прибрати з кошика відповіді', 'Uit antwoordselectie halen')
            : t('Додати групу до відповіді (+↩)', 'Groep aan antwoord toevoegen (+↩)'),
          icoon: <Reply size={14} />,
          opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(g.id),
        },
        {
          id: 'antwoord',
          label: t('Відповісти цій групі', 'Deze groep beantwoorden'),
          icoon: <Send size={14} />,
          scheiderErna: true,
          opKlik: () => mailGroepenWerkruimteBeheer.openAntwoord(g.id),
        },
        {
          id: 'copy-naam',
          label: t('Копіювати назву групи', 'Groepsnaam kopiëren'),
          icoon: <Copy size={14} />,
          opKlik: () => void schrijfSysteemKlembord(g.naam),
        },
        {
          id: 'copy-pad',
          label: t('Копіювати повний шлях', 'Volledig pad kopiëren'),
          icoon: <Copy size={14} />,
          scheiderErna: true,
          opKlik: () => void schrijfSysteemKlembord(pad.join(' → ')),
        },
        {
          id: 'nieuwe-sub',
          label: t('Створити підгрупу', 'Subgroep maken'),
          icoon: <FolderPlus size={14} />,
          opKlik: () => mailGroepenWerkruimteBeheer.openBewerker(null, g.id),
        },
        {
          id: 'bewerk',
          label: t('Редагувати групу', 'Groep bewerken'),
          icoon: <Pencil size={14} />,
          opKlik: () => mailGroepenWerkruimteBeheer.openBewerker(g, g.ouderGroepId),
        },
      ],
    });
  };

  return (
    <section
      className="mail-sidebar-groepen-sectie"
      data-mail-auto-open="groepen-sectie"
      aria-label={t('Гнучкі групи пошти', 'Flexibele mailgroepen')}
    >
      <div className="mail-sidebar-divider" />
      <header className="mail-sidebar-groepen-kop">
        <button
          type="button"
          className="mail-sidebar-groepen-toggle"
          aria-expanded={sectieOpen}
          onClick={() => mailGroepenWerkruimteBeheer.zetGroepenSectieOpen(!sectieOpen)}
        >
          {sectieOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
          <strong>{t('Гнучкі групи', 'Flexibele groepen')}</strong>
          <small className="mail-groep-teller">{groepen.length}</small>
        </button>
        <button
          type="button"
          data-mail-drop-nieuwe-groep="1"
          className={nieuwSleepOver ? 'mail-sidebar-groepen-nieuw is-sleep-doel' : 'mail-sidebar-groepen-nieuw'}
          title={t('Нова група (або перетягніть листи сюди)', 'Nieuwe groep (of sleep berichten hierheen)')}
          onClick={() => mailGroepenWerkruimteBeheer.openBewerker(null, null)}
          onDragOver={(e) => {
            e.preventDefault();
            if (!nieuwSleepOver) setNieuwSleepOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setNieuwSleepOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setNieuwSleepOver(false);
            mailGroepenWerkruimteBeheer.zetActieveSleep(null);
            const payload = leesMailSleepGegevens(e.dataTransfer);
            mailGroepenWerkruimteBeheer.openBewerker(
              null,
              null,
              payload?.berichtIds.length
                ? { berichtIds: payload.berichtIds, berichtenMeta: payload.berichtenMeta, bronNaam: payload.bronGroepNaam }
                : null,
            );
          }}
        >
          <Plus size={13} aria-hidden="true" />
          <span>{t('Нова', 'Nieuw')}</span>
        </button>
      </header>

      {sectieOpen && (
        <div className="mail-sidebar-groepen-inhoud">
          <div className="mail-sidebar-sorteer-pils" role="group" aria-label={t('Сортування груп', 'Groepen sorteren')}>
            {SORTEER_OPTIES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={staat.groepenSorteerModus === opt.id ? 'active' : ''}
                onClick={() => mailGroepenWerkruimteBeheer.zetGroepenSorteerModus(opt.id)}
              >
                {nl ? opt.nl : opt.uk}
              </button>
            ))}
          </div>

          {heeftUitgesteldeWijziging > 0 && (
            <button
              type="button"
              className="mail-sidebar-herorteer-pil"
              onClick={() => setBevrorenVolgorde(dynamischeVolgorde)}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>{t(`↑ Оновити порядок (${heeftUitgesteldeWijziging})`, `↑ Volgorde vernieuwen (${heeftUitgesteldeWijziging})`)}</span>
            </button>
          )}

          <div className="mail-sidebar-groepen-lijst">
            {boomRijen.map(({ groep, diepte, pad, kindAantal }) => {
              const ingeklapt = ingeklaptSet.has(groep.id);
              const inVenster = openVensterSet.has(groep.id);
              const inMandje = mandjeGroepSet.has(groep.id);
              const sleepIds = lidmaatschap?.perGroep.get(groep.id) || [];
              const actiefDoel = sleepOverId === groep.id;
              return (
                <div
                  key={groep.id}
                  data-mail-drop-groep={groep.id}
                  data-mail-drop-groep-naam={groep.naam}
                  className={[
                    'mail-zijbalk-groep-rij',
                    inVenster ? 'is-venster-open' : '',
                    inMandje ? 'is-in-mandje' : '',
                    actiefDoel ? 'is-sleep-doel' : '',
                  ].filter(Boolean).join(' ')}
                  style={{ paddingLeft: Math.min(diepte, 3) * 12 + 4 }}
                  onContextMenu={(e) => openGroepCtx(e, groep, pad)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (staat.actieveSleep?.soort === 'hele-groep' && staat.actieveSleep.bronGroepId !== groep.id) {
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
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const zone = bepaalRijDropZone(rect, e.clientY);
                    verbergInvoegLijn();
                    setSleepOverId('');
                    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                    const payload = leesMailSleepGegevens(e.dataTransfer);
                    if (!payload) return;
                    if (payload.soort === 'hele-groep' && payload.bronGroepId === groep.id) return;
                    if (payload.soort === 'hele-groep' && payload.bronGroepId && (zone === 'boven' || zone === 'onder')) {
                      mailGroepenWerkruimteBeheer.voerBoomHerordenUit(payload.bronGroepId, groep.id, zone);
                      return;
                    }
                    mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'groep', doelGroepId: groep.id });
                  }}
                >
                  {kindAantal > 0 ? (
                    <button
                      type="button"
                      className="mail-zijbalk-groep-vouw"
                      aria-expanded={!ingeklapt}
                      aria-label={ingeklapt ? t('Розгорнути підгрупи', 'Subgroepen uitklappen') : t('Згорнути підгрупи', 'Subgroepen inklappen')}
                      onClick={(e) => {
                        e.stopPropagation();
                        mailGroepenWerkruimteBeheer.wisselGroepIngeklapt(groep.id);
                      }}
                    >
                      {ingeklapt ? <ChevronRight size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
                    </button>
                  ) : (
                    <span className="mail-zijbalk-groep-vouw-leeg" aria-hidden="true" />
                  )}

                  <span
                    className="mail-rij-sleep-greep is-compact"
                    draggable
                    title={t('Потягніть групу на іншу групу або вікно', 'Sleep groep naar een andere groep of venster')}
                    aria-label={t('Перетягнути групу', 'Groep slepen')}
                    onPointerDown={(e) => {
                      startAanraakGroepSleep(e, {
                        label: `${t('Група', 'Groep')}: ${groep.naam}`,
                        payload: () => ({
                          soort: 'hele-groep',
                          berichtIds: [...sleepIds],
                          onderwerpen: [groep.naam],
                          bronGroepId: groep.id,
                          bronGroepNaam: groep.naam,
                        }),
                      });
                    }}
                    onDragStart={(e) => {
                      zetMailSleepGegevens(
                        e.dataTransfer,
                        {
                          soort: 'hele-groep',
                          berichtIds: [...sleepIds],
                          onderwerpen: [groep.naam],
                          bronGroepId: groep.id,
                          bronGroepNaam: groep.naam,
                        },
                        e.currentTarget,
                      );
                    }}
                    onDragEnd={() => {
                      verbergInvoegLijn();
                      mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                    }}
                  >
                    <GripVertical size={11} aria-hidden="true" />
                  </span>

                  <button
                    type="button"
                    className="mail-zijbalk-groep-kern"
                    title={`${pad.join(' → ')} · ${t('Натисніть, щоб відкрити групу в читачі', 'Klik om groep in lezer te openen')}`}
                    onClick={() => mailGroepenWerkruimteBeheer.openGroepInLezer(groep.id)}
                  >
                    <GroepIcoonWeergave
                      icoon={groep.icoon}
                      kleur={groep.kleur}
                      eigenLogos={staat.eigenLogos}
                      maat={15}
                      taal={taal}
                    />
                    <span className="mail-zijbalk-groep-naam">{groep.naam}</span>
                    <em className="mail-groep-teller">
                      {groep.totaalAantal}
                      {kindAantal > 0 ? ` · ${kindAantal}` : ''}
                    </em>
                  </button>

                  <div className="mail-zijbalk-groep-acties">
                    <MailGroepAntwoordMenuKnop
                      taal={taal}
                      weergave="icoon"
                      icoonMaat={11}
                      actiefInMandje={inMandje}
                      knopTitel={t('Відповісти, переслати або додати до відповіді', 'Beantwoorden, doorsturen of toevoegen')}
                      menuTitel={groep.naam}
                      dataAttributen={{ 'data-mail-zijbalk-antwoord-menu': groep.id }}
                      opties={[
                        {
                          id: 'antwoord-groep',
                          label: t('Відповісти групі', 'Groep beantwoorden'),
                          icoon: 'antwoord-groep',
                          opKlik: () => mailGroepenWerkruimteBeheer.openAntwoord(groep.id),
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
                          label: inMandje
                            ? t('Прибрати групу з відповіді (✓)', 'Uit antwoordselectie halen (✓)')
                            : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                          icoon: 'mandje',
                          actief: inMandje,
                          scheiderErvoor: true,
                          opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(groep.id),
                        },
                      ]}
                    />
                    <button
                      type="button"
                      title={t('Налаштувати групу', 'Groep bewerken')}
                      aria-label={t('Налаштувати групу', 'Groep bewerken')}
                      onClick={(e) => {
                        e.stopPropagation();
                        mailGroepenWerkruimteBeheer.openBewerker(groep, groep.ouderGroepId);
                      }}
                    >
                      <Pencil size={11} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={inVenster ? 'is-actief' : undefined}
                      title={t('Відкрити / повернути окреме вікно', 'Apart venster openen')}
                      aria-label={t('Відкрити вікно групи', 'Groepsvenster openen')}
                      onClick={(e) => {
                        e.stopPropagation();
                        mailGroepenWerkruimteBeheer.openGroepVenster(groep.id);
                      }}
                    >
                      <AppWindow size={11} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
            {!boomRijen.length && (
              <p className="mail-zijbalk-groepen-leeg">
                {t('Ще немає гнучких груп. Натисніть «+ Нова».', 'Nog geen flexibele groepen. Klik op ‘+ Nieuw’.')}
              </p>
            )}
          </div>
        </div>
      )}

      <MailGroepContextMenu menu={ctxMenu} opSluit={() => setCtxMenu(null)} />
    </section>
  );
}
