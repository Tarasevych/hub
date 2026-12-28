// Контекстна панель гнучких груп у вікні перегляду листа (MAILGROEP-002):
// показує всі гнучкі групи й підгрупи, до яких належить лист, підтримує сортування/кластеризацію
// («Підгрупи → дата», «Тема → дата», «За датою», «Отримувачі → дата», «Відправник → дата»)
// та дає миттєві кнопки відкриття в рідному читачі (⤢) і в малому спливаючому вікні (↗).
import { useEffect, useMemo, useState } from 'react';
import { AppWindow, ChevronDown, ChevronRight, Layers, Maximize2 } from 'lucide-react';
import {
  mailAdressenUitTekst,
  normaliseerOnderwerpKern,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import {
  bouwGroepInhoudClusters,
  type GroepInhoudSorteerModus,
} from './mail-groep-lezer-clusters';
import {
  mailGroepenWerkruimteBeheer,
  useMailGroepenWerkruimte,
} from './mail-groepen-werkruimte-staat';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import MailGroepAntwoordMenuKnop, { openOpstelVoorGroep } from './MailGroepAntwoordMenuKnop';
import { MailGroepSorteerKiezer } from './MailGroepWerkbalkKiezers';

type Taal = 'uk' | 'nl';

function korteAfzender(van: string): string {
  const s = String(van || '').trim();
  const m = s.match(/^"?([^"<]+)"?\s*</);
  return (m ? m[1] : s).trim() || s;
}

type Props = {
  taal: Taal;
  berichtId: string;
  onderwerp?: string;
  afzender?: string;
  groepen: readonly MailGroepOverzichtRij[];
  alleBerichten: readonly MailOndubbeldBericht[];
  lidmaatschapPerGroep: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>;
  opOpenBericht: (bericht: MailOndubbeldBericht) => void;
  opOpenGroepVenster: (groepId: string) => void;
  opOpenGroepLezer?: (groepId: string) => void;
  opAntwoordGroep?: (groepId: string) => void;
};

export function vindPassendeGroepenVoorBericht(params: {
  berichtId: string;
  onderwerp?: string;
  afzender?: string;
  groepen: readonly MailGroepOverzichtRij[];
  alleBerichten: readonly MailOndubbeldBericht[];
  lidmaatschapPerGroep: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>;
}): MailGroepOverzichtRij[] {
  const { berichtId, onderwerp = '', afzender = '', groepen, alleBerichten, lidmaatschapPerGroep } = params;
  if (!berichtId || !groepen.length) return [];
  const berichtPerId = new Map<string, MailOndubbeldBericht>();
  for (const b of alleBerichten) berichtPerId.set(b.id, b);
  const huidig = berichtPerId.get(berichtId);
  const draadId = huidig?.draadId || '';
  const senderEmails = new Set(mailAdressenUitTekst(afzender || huidig?.van || '').map((e) => e.toLowerCase()));
  const normSubj = normaliseerOnderwerpKern(onderwerp || huidig?.onderwerp || '');

  return groepen.filter((g) => {
    if (g.actief === false) return false;
    const raw = lidmaatschapPerGroep.get(g.id);
    const ids = raw ? [...raw] : [];
    const idSet = new Set(ids);
    if (idSet.has(berichtId)) return true;
    if (draadId && idSet.size > 0) {
      for (const id of idSet) {
        if (berichtPerId.get(id)?.draadId === draadId) return true;
      }
    }
    const opgenomen = g.filter.soort === 'groep' ? g.filter.opgenomen : undefined;
    if ((opgenomen?.afzenders || []).some((a) => senderEmails.has(a.toLowerCase()))) return true;
    if (normSubj && (opgenomen?.onderwerpen || []).some((o) => normaliseerOnderwerpKern(o) === normSubj)) return true;
    return false;
  });
}

export default function MailLezerGroepContextStrook({
  taal,
  berichtId,
  onderwerp = '',
  afzender = '',
  groepen,
  alleBerichten,
  lidmaatschapPerGroep,
  opOpenBericht,
  opOpenGroepVenster,
  opOpenGroepLezer,
  opAntwoordGroep,
}: Props) {
  const { eigenLogos, antwoordMandje } = useMailGroepenWerkruimte();
  const [actieveGroepId, setActieveGroepId] = useState('');
  const [uitgeklapt, setUitgeklapt] = useState(true);
  const [sorteerModus, setSorteerModus] = useState<GroepInhoudSorteerModus>('subgroepen_datum');
  const [geslotenClusters, setGeslotenClusters] = useState<Record<string, boolean>>({});
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const berichtPerId = useMemo(() => {
    const map = new Map<string, MailOndubbeldBericht>();
    for (const b of alleBerichten) map.set(b.id, b);
    return map;
  }, [alleBerichten]);

  const idsVanGroep = (groepId: string): string[] => {
    const raw = lidmaatschapPerGroep.get(groepId);
    return raw ? [...raw] : [];
  };

  const passendeGroepen = useMemo(
    () =>
      vindPassendeGroepenVoorBericht({
        berichtId,
        onderwerp,
        afzender,
        groepen,
        alleBerichten,
        lidmaatschapPerGroep,
      }),
    [afzender, alleBerichten, berichtId, groepen, lidmaatschapPerGroep, onderwerp],
  );

  useEffect(() => {
    if (!passendeGroepen.length) {
      setActieveGroepId('');
      return;
    }
    if (!passendeGroepen.some((g) => g.id === actieveGroepId)) {
      setActieveGroepId(passendeGroepen[0].id);
    }
  }, [actieveGroepId, passendeGroepen]);

  const actieveGroep = useMemo(
    () => passendeGroepen.find((g) => g.id === actieveGroepId) || null,
    [actieveGroepId, passendeGroepen],
  );

  const subgroepen = useMemo(() => {
    if (!actieveGroep) return [] as MailGroepOverzichtRij[];
    return groepen
      .filter((g) => g.actief !== false && g.ouderGroepId === actieveGroep.id)
      .sort((a, b) => a.volgorde - b.volgorde);
  }, [actieveGroep, groepen]);

  const groepBerichten = useMemo(() => {
    if (!actieveGroep) return [] as MailOndubbeldBericht[];
    const idSet = new Set<string>(idsVanGroep(actieveGroep.id));
    for (const sg of subgroepen) {
      for (const sid of idsVanGroep(sg.id)) idSet.add(sid);
    }
    if (!idSet.size) return [];
    const items: MailOndubbeldBericht[] = [];
    for (const id of idSet) {
      const b = berichtPerId.get(id);
      if (b) items.push(b);
    }
    items.sort((a, b) => (b.ontvangenOp || 0) - (a.ontvangenOp || 0));
    return items.slice(0, 30);
  }, [actieveGroep, subgroepen, berichtPerId, lidmaatschapPerGroep]);

  const clusters = useMemo(
    () =>
      bouwGroepInhoudClusters({
        berichten: groepBerichten,
        modus:
          sorteerModus === 'subgroepen_datum' && !subgroepen.length
            ? 'onderwerp_datum'
            : sorteerModus,
        richting: 'nieuwste',
        onderwerpVolgorde: 'datum',
        subgroepen,
        lidmaatschapPerGroep,
        taal,
      }),
    [groepBerichten, sorteerModus, subgroepen, lidmaatschapPerGroep, taal],
  );

  if (!passendeGroepen.length) return null;

  const SORTEER_OPTIES: ReadonlyArray<{ id: GroepInhoudSorteerModus; uk: string; nl: string; hideIf?: boolean }> = [
    { id: 'subgroepen_datum', uk: 'Підгрупи', nl: 'Subgroepen', hideIf: !subgroepen.length },
    { id: 'onderwerp_datum', uk: 'Тема → дата', nl: 'Onderwerp → datum' },
    { id: 'datum', uk: 'За датою', nl: 'Datum' },
    { id: 'ontvangers_datum', uk: 'Отримувачі', nl: 'Ontvangers' },
    { id: 'afzenders_datum', uk: 'Відправник', nl: 'Afzender' },
  ];

  const openLezer = (gid: string) => {
    if (opOpenGroepLezer) opOpenGroepLezer(gid);
    else mailGroepenWerkruimteBeheer.openGroepInLezer(gid);
  };

  const br = berichtPerId.get(berichtId);
  const huidigBericht = {
    van: br?.van || afzender || '',
    aan: br?.aan || '',
    onderwerp: br?.onderwerp || onderwerp || '',
    ontvangenOp: br?.ontvangenOp || 0,
    uittreksel: br?.uittreksel || '',
  };

  const optiesVoorGroep = (g: MailGroepOverzichtRij) => {
    const inM = antwoordMandje.groepIds.includes(g.id);
    return [
      {
        id: 'antwoord-groep',
        label: t('Відповісти цій групі', 'Deze groep beantwoorden'),
        sublabel: t('У нижньому терміналі', 'In onderste terminal'),
        icoon: 'antwoord-groep' as const,
        opKlik: () => opAntwoordGroep?.(g.id),
      },
      {
        id: 'doorsturen-groep',
        label: t(`Переслати цей лист у «${g.naam}»`, `Dit bericht doorsturen naar ‘${g.naam}’`),
        icoon: 'doorsturen-groep' as const,
        scheiderErvoor: true,
        opKlik: () =>
          openOpstelVoorGroep({
            groepId: g.id,
            groepNaam: g.naam,
            bericht: huidigBericht,
            taal,
          }),
      },
      {
        id: 'componist',
        label: t('Розширений композитор групи…', 'Gecombineerde groepscomponist…'),
        icoon: 'componist' as const,
        opKlik: () => mailGroepenWerkruimteBeheer.openAntwoord(g.id),
      },
      {
        id: 'mandje',
        label: inM
          ? t('Прибрати групу з відповіді (✓)', 'Uit selectie halen (✓)')
          : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
        icoon: 'mandje' as const,
        actief: inM,
        scheiderErvoor: true,
        opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(g.id),
      },
    ];
  };

  return (
    <div
      className="mail-lezer-groep-context"
      role="region"
      data-mail-lezer-groepen={passendeGroepen.length}
      aria-label={t('Гнучкі групи цього листа', 'Flexibele groepen van dit bericht')}
    >
      <div className="mail-lezer-groep-context-kop">
        <span className="mail-lezer-groep-context-titel">
          <Layers size={14} aria-hidden="true" />
          <span>{t('Гнучкі групи та підгрупи листа', 'Flexibele groepen en subgroepen')}</span>
        </span>
        {actieveGroep && (
          <div className="mail-lezer-groep-context-hulpen">
            {uitgeklapt && groepBerichten.length > 0 && (
              <MailGroepSorteerKiezer
                taal={taal}
                compact
                modi={SORTEER_OPTIES.map((o) => ({
                  id: o.id,
                  label: nl ? o.nl : o.uk,
                  hideIf: o.hideIf,
                }))}
                actieveModus={sorteerModus === 'subgroepen_datum' && !subgroepen.length ? 'onderwerp_datum' : sorteerModus}
                opKiesModus={(id) => setSorteerModus(id as GroepInhoudSorteerModus)}
                dataAttributen={{ 'data-mail-ctx-sorteer-knop': actieveGroep.id }}
              />
            )}
            {opAntwoordGroep && (
              <MailGroepAntwoordMenuKnop
                taal={taal}
                weergave="pil"
                icoonMaat={11}
                knopTekst={t('Відповісти цій групі', 'Groep beantwoorden')}
                knopTitel={t(`Дії для «${actieveGroep.naam}»`, `Acties voor ‘${actieveGroep.naam}’`)}
                menuTitel={actieveGroep.naam}
                className="mail-wv-mini-pil is-antwoord-primair"
                actiefInMandje={antwoordMandje.groepIds.includes(actieveGroep.id)}
                dataAttributen={{ 'data-mail-lezer-antwoord-groep': actieveGroep.id }}
                opties={optiesVoorGroep(actieveGroep)}
              />
            )}
            <button
              type="button"
              className="mail-wv-mini-pil"
              title={t('Відкрити групу в повному читачі', 'Groep in volledige lezer openen')}
              onClick={() => openLezer(actieveGroep.id)}
            >
              <Maximize2 size={11} aria-hidden="true" />
              <span>{t('У читачі', 'Lezer')}</span>
            </button>
            <button
              type="button"
              className="mail-wv-mini-pil"
              title={t('Відкрити групу у спливаючому вікні', 'Groep in zwevend venster openen')}
              onClick={() => opOpenGroepVenster(actieveGroep.id)}
            >
              <AppWindow size={11} aria-hidden="true" />
              <span>{t('У вікно', 'Venster')}</span>
            </button>
            <button
              type="button"
              className="mail-wv-mini-pil"
              onClick={() => setUitgeklapt((v) => !v)}
            >
              {uitgeklapt ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
              <span>{uitgeklapt ? t('Згорнути', 'Inklappen') : t(`Листи (${groepBerichten.length})`, `Lijst (${groepBerichten.length})`)}</span>
            </button>
          </div>
        )}
      </div>

      <div className="mail-lezer-groep-context-chips">
        {passendeGroepen.map((g) => {
          const isActief = g.id === actieveGroepId;
          const raw = lidmaatschapPerGroep.get(g.id);
          const aantal = (raw ? [...raw].length : 0) || g.totaalAantal || 0;
          const isSub = Boolean(g.ouderGroepId);
          return (
            <span key={g.id} className="mail-lezer-groep-chip-wrap">
              <button
                type="button"
                className={isActief ? 'mail-lezer-groep-chip is-actief' : 'mail-lezer-groep-chip'}
                onClick={() => {
                  if (isActief) setUitgeklapt((v) => !v);
                  else {
                    setActieveGroepId(g.id);
                    setUitgeklapt(true);
                  }
                }}
              >
                <GroepIcoonWeergave icoon={g.icoon} kleur={g.kleur} eigenLogos={eigenLogos} maat={14} taal={taal} />
                <span>{isSub ? `↳ ${g.naam}` : g.naam}</span>
                <em>{aantal}</em>
              </button>
              <button
                type="button"
                className="mail-lezer-groep-chip-open"
                title={t(`Відкрити «${g.naam}» у повному читачі`, `‘${g.naam}’ in lezer openen`)}
                aria-label={t(`Відкрити «${g.naam}» у читачі`, `‘${g.naam}’ in lezer openen`)}
                onClick={() => openLezer(g.id)}
              >
                <Maximize2 size={11} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="mail-lezer-groep-chip-open"
                title={t(`Відкрити «${g.naam}» у спливаючому вікні`, `‘${g.naam}’ in zwevend venster openen`)}
                aria-label={t(`Відкрити вікно групи «${g.naam}»`, `Venster ‘${g.naam}’ openen`)}
                onClick={() => opOpenGroepVenster(g.id)}
              >
                <AppWindow size={11} aria-hidden="true" />
              </button>
              {opAntwoordGroep && (
                <MailGroepAntwoordMenuKnop
                  taal={taal}
                  weergave="icoon"
                  icoonMaat={11}
                  className="mail-lezer-groep-chip-open is-antwoord"
                  actiefInMandje={antwoordMandje.groepIds.includes(g.id)}
                  knopTitel={t(`Відповісти або переслати «${g.naam}»`, `‘${g.naam}’ beantwoorden of doorsturen`)}
                  menuTitel={g.naam}
                  dataAttributen={{ 'data-mail-lezer-chip-antwoord': g.id }}
                  opties={optiesVoorGroep(g).map((opt) => ({
                    ...opt,
                    opKlik: () => {
                      setActieveGroepId(g.id);
                      opt.opKlik();
                    },
                  }))}
                />
              )}
            </span>
          );
        })}
      </div>

      {actieveGroep && uitgeklapt && groepBerichten.length > 0 && (
        <div className="mail-lezer-groep-context-lijst" role="list">
            {clusters.map((c) => {
              const isPlat = c.soort === 'plat';
              const gesloten = Boolean(geslotenClusters[c.sleutel]);
              return (
                <div key={c.sleutel} className="mail-lezer-groep-ctx-cluster">
                  {!isPlat && (
                    <div
                      className="mail-lezer-groep-ctx-cluster-kop"
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        setGeslotenClusters((prev) => ({ ...prev, [c.sleutel]: !prev[c.sleutel] }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setGeslotenClusters((prev) => ({ ...prev, [c.sleutel]: !prev[c.sleutel] }));
                        }
                      }}
                    >
                      <span className="mail-lezer-groep-ctx-cluster-naam">
                        {gesloten ? <ChevronRight size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
                        <strong>{c.titel}</strong>
                        <em>{c.berichten.length}</em>
                      </span>
                      <button
                        type="button"
                        className="mail-wv-mini-pil"
                        title={t('Відкрити цей розділ у спливаючому вікні', 'Sectie in venster openen')}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (c.subgroep) opOpenGroepVenster(c.subgroep.id);
                          else {
                            mailGroepenWerkruimteBeheer.openClusterMiniVenster({
                              sleutel: `${actieveGroep.id}-${c.sleutel}`,
                              titel: c.titel,
                              berichtIds: c.berichten.map((x) => x.id),
                              bronGroepId: actieveGroep.id,
                              bronGroepNaam: actieveGroep.naam,
                              kleur: actieveGroep.kleur,
                            });
                          }
                        }}
                      >
                        <AppWindow size={10} aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {!gesloten &&
                    c.berichten.map((b) => {
                      const huidig = b.id === berichtId;
                      return (
                        <div
                          key={b.id}
                          role="listitem"
                          className={huidig ? 'mail-lezer-groep-context-rij is-huidig' : 'mail-lezer-groep-context-rij'}
                          onClick={(e) => {
                            if ((e.target as HTMLElement).closest('button')) return;
                            opOpenBericht(b);
                          }}
                        >
                          <span className="mail-lezer-groep-context-rij-tekst">
                            <strong>{b.onderwerp || t('(без теми)', '(geen onderwerp)')}</strong>
                            <small>
                              {korteAfzender(b.van || b.accountAdres)} ·{' '}
                              {new Date(b.ontvangenOp || Date.now()).toLocaleDateString(taal === 'nl' ? 'nl-BE' : 'uk-UA')}
                            </small>
                          </span>
                          <span className="mail-lezer-groep-context-rij-acties">
                            <button
                              type="button"
                              className="mail-lezer-groep-chip-open"
                              title={t('Лист у спливаючому вікні', 'Bericht in zwevend venster')}
                              aria-label={t('Лист у спливаюче вікно', 'Bericht in venster')}
                              onClick={(e) => {
                                e.stopPropagation();
                                mailGroepenWerkruimteBeheer.openBerichtMiniVenster({
                                  berichtId: b.id,
                                  titel: b.onderwerp || t('(без теми)', '(geen onderwerp)'),
                                  bronGroepId: actieveGroep.id,
                                  bronGroepNaam: actieveGroep.naam,
                                  kleur: actieveGroep.kleur,
                                });
                              }}
                            >
                              <AppWindow size={11} aria-hidden="true" />
                            </button>
                            <ChevronRight size={13} aria-hidden="true" />
                          </span>
                        </div>
                      );
                    })}
                </div>
              );
            })}
          </div>
      )}
    </div>
  );
}
