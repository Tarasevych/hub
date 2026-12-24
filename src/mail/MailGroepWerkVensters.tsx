// Плаваючі незалежні вікна відкритих поштових груп: можна тримати 2+ вікна поруч, виділяти, копіювати/вставляти й перетягувати як листи, так і цілу групу (MAILGROEP-001).
// Meerdere zwevende groepsvensters tegelijk met volledige venster-drop, meervoudige selectie, Ctrl+A/C/X/V en gehele-groep-acties.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ClipboardPaste,
  Copy,
  FolderPlus,
  GripVertical,
  Mail,
  Paperclip,
  Pencil,
  Scissors,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import Merk from '../merk/Merk';
import { api } from '../platform/client';
import { Venster } from '../platform/vensters';
import {
  berekenGroepLidmaatschap,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import {
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  mailGroepVensterId,
  type MailSleepPayload,
  useMailGroepenWerkruimte,
  verzamelClientPlusIndexBerichten,
  zetMailSleepGegevens,
} from './mail-groepen-werkruimte-staat';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

type Taal = 'uk' | 'nl';
type FilterModus = 'all' | 'unread' | 'attachments';

type LedenMutatie = {
  soort?: 'berichten' | 'draden' | 'afzenders';
  waarden: string[];
  toevoegenGroepIds?: string[];
  verwijderenGroepIds?: string[];
  uitsluitenBijVerwijderen?: boolean;
};

type Props = {
  taal: Taal;
  opWijzigLeden?: (opts: LedenMutatie) => Promise<void> | void;
  opOpenBericht?: (bericht: MailOndubbeldBericht) => void;
};

function korteAfzender(van: string): string {
  const s = String(van || '').trim();
  if (!s) return '—';
  if (s.includes('<')) {
    const naam = s.slice(0, s.indexOf('<')).replace(/^"|"$/g, '').trim();
    if (naam) return naam;
  }
  return s;
}

function korteDatum(ts: number, nl: boolean): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(nl ? 'nl-BE' : 'uk-UA', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export default function MailGroepWerkVensters({ taal, opWijzigLeden, opOpenBericht }: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const staat = useMailGroepenWerkruimte();
  const [filterPerGroep, setFilterPerGroep] = useState<Record<string, FilterModus>>({});
  const [sleepOverId, setSleepOverId] = useState('');
  const [selectiePerGroep, setSelectiePerGroep] = useState<Record<string, string[]>>({});
  const [laatsteKlikPerGroep, setLaatsteKlikPerGroep] = useState<Record<string, string>>({});
  const [foutPerGroep, setFoutPerGroep] = useState<Record<string, string>>({});

  const snapshot = staat.overzichtSnapshot;
  const groepen = snapshot?.groepen || [];
  const alleBerichten = useMemo(() => verzamelClientPlusIndexBerichten(snapshot), [snapshot]);

  const lidmaatschap = useMemo(
    () => (groepen.length ? berekenGroepLidmaatschap(alleBerichten, groepen) : null),
    [alleBerichten, groepen],
  );

  const berichtenPerId = useMemo(
    () => new Map(alleBerichten.map((b) => [b.id, b])),
    [alleBerichten],
  );

  const groepPerId = useMemo(
    () => new Map<string, MailGroepOverzichtRij>(groepen.map((g) => [g.id, g])),
    [groepen],
  );

  const berichtenVoorGroep = (gid: string): MailOndubbeldBericht[] => {
    const matchIds = lidmaatschap?.perGroep.get(gid) || [];
    return matchIds
      .map((id) => berichtenPerId.get(id))
      .filter((b): b is MailOndubbeldBericht => Boolean(b))
      .sort((a, b) => Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0));
  };

  const zichtbareVoorGroep = (gid: string): MailOndubbeldBericht[] => {
    const modus: FilterModus = filterPerGroep[gid] || 'all';
    return berichtenVoorGroep(gid).filter((b) => {
      if (modus === 'unread') return Boolean(b.ongelezen);
      if (modus === 'attachments') return Boolean(b.heeftBijlage);
      return true;
    });
  };

  const voerMutatieUit = async (mut: LedenMutatie) => {
    if (opWijzigLeden) {
      await opWijzigLeden(mut);
      return;
    }
    const resp = await api.post('/api/owner/mail/groepen/leden', mut);
    const d = (resp.data || {}) as { ok?: boolean; groepen?: MailGroepOverzichtRij[] };
    if (d.ok && Array.isArray(d.groepen)) {
      const tellers = new Map(groepen.map((g) => [g.id, { t: g.totaalAantal, o: g.ongelezenAantal }]));
      mailGroepenWerkruimteBeheer.bewerkGroepenOptimistisch(
        d.groepen.map((g) => ({
          ...g,
          totaalAantal: tellers.get(g.id)?.t ?? g.totaalAantal ?? 0,
          ongelezenAantal: tellers.get(g.id)?.o ?? g.ongelezenAantal ?? 0,
        })),
      );
      mailGroepenWerkruimteBeheer.vraagHerlaad();
    }
  };

  const verplaatsOfKopieerBerichten = async (opts: {
    berichtIds: readonly string[];
    doelGroepId: string;
    bronGroepId?: string;
    verplaatsen: boolean;
  }) => {
    const waarden = [...new Set(opts.berichtIds.filter(Boolean))];
    if (!waarden.length) return;
    if (opts.bronGroepId === opts.doelGroepId && opts.verplaatsen) return;
    const verwijderen =
      opts.verplaatsen
      && opts.bronGroepId
      && opts.bronGroepId !== opts.doelGroepId
      && opts.bronGroepId !== 'zonder_groep'
        ? [opts.bronGroepId]
        : [];
    await voerMutatieUit({
      soort: 'berichten',
      waarden,
      toevoegenGroepIds: [opts.doelGroepId],
      verwijderenGroepIds: verwijderen,
      uitsluitenBijVerwijderen: true,
    });
    if (verwijderen.length) {
      const rmSet = new Set(waarden);
      setSelectiePerGroep((prev) => {
        const cur = prev[verwijderen[0]];
        if (!cur?.length) return prev;
        return { ...prev, [verwijderen[0]]: cur.filter((id) => !rmSet.has(id)) };
      });
    }
  };

  const verwerkDropOpGroep = async (doelGroepId: string, payload: MailSleepPayload | null) => {
    setSleepOverId('');
    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
    if (!payload) return;
    if (payload.soort === 'hele-groep' && payload.bronGroepId === doelGroepId) return;
    if (!payload.berichtIds.length) {
      setFoutPerGroep((p) => ({
        ...p,
        [doelGroepId]: t(
          'У перетягнутій групі поки немає листів для перенесення.',
          'De gesleepte groep bevat nog geen berichten om over te zetten.',
        ),
      }));
      return;
    }
    await verplaatsOfKopieerBerichten({
      berichtIds: payload.berichtIds,
      doelGroepId,
      bronGroepId: payload.bronGroepId,
      verplaatsen: staat.sleepModus === 'verplaatsen',
    });
  };

  const verwijderSelectieUitGroep = async (gid: string, ids: readonly string[]) => {
    const waarden = [...new Set(ids.filter(Boolean))];
    if (!waarden.length) return;
    await voerMutatieUit({
      soort: 'berichten',
      waarden,
      verwijderenGroepIds: [gid],
      uitsluitenBijVerwijderen: true,
    });
    const rmSet = new Set(waarden);
    setSelectiePerGroep((prev) => ({
      ...prev,
      [gid]: (prev[gid] || []).filter((id) => !rmSet.has(id)),
    }));
  };

  const plakKlembordInGroep = async (doelGroepId: string) => {
    const klem = staat.klembord;
    if (!klem?.berichtIds.length) return;
    const knippen = klem.modus === 'knippen';
    if (knippen && klem.bronGroepId === doelGroepId) {
      mailGroepenWerkruimteBeheer.zetKlembord(null);
      return;
    }
    await verplaatsOfKopieerBerichten({
      berichtIds: klem.berichtIds,
      doelGroepId,
      bronGroepId: klem.bronGroepId,
      verplaatsen: knippen,
    });
    if (knippen) mailGroepenWerkruimteBeheer.zetKlembord(null);
  };

  const maakOnderGroep = async (bronGroep: MailGroepOverzichtRij, doelOuderId: string | null) => {
    setFoutPerGroep((p) => ({ ...p, [bronGroep.id]: '' }));
    try {
      const resp = await api.post('/api/owner/mail/groepen/opslaan', {
        id: bronGroep.id,
        naam: bronGroep.naam,
        beschrijving: bronGroep.beschrijving || '',
        kleur: bronGroep.kleur || '#2563eb',
        icoon: bronGroep.icoon || '',
        volgorde: bronGroep.volgorde ?? 0,
        ouderGroepId: doelOuderId,
        actief: bronGroep.actief !== false,
        standaardAntwoordModus: bronGroep.standaardAntwoordModus || 'verborgen_bcc',
        standaardKanaalSleutel: bronGroep.standaardKanaalSleutel || '',
        filter: bronGroep.filter,
        uitgesloten: bronGroep.uitgesloten,
      });
      const d = (resp.data || {}) as {
        ok?: boolean;
        fout?: readonly [string, string];
        groep?: MailGroepOverzichtRij;
      };
      if (!d.ok) {
        const tekst = Array.isArray(d.fout) ? d.fout[nl ? 1 : 0] : '';
        setFoutPerGroep((p) => ({
          ...p,
          [bronGroep.id]: tekst || t('Не вдалося вкласти групу.', 'Kon groep niet als subgroep plaatsen.'),
        }));
        return;
      }
      mailGroepenWerkruimteBeheer.bewerkGroepenOptimistisch(
        groepen.map((g) => (g.id === bronGroep.id ? { ...g, ouderGroepId: doelOuderId } : g)),
      );
      mailGroepenWerkruimteBeheer.vraagHerlaad();
    } catch (err) {
      const f = (err as { response?: { data?: { fout?: readonly [string, string] } } })?.response?.data?.fout;
      const tekst = Array.isArray(f) ? f[nl ? 1 : 0] : '';
      setFoutPerGroep((p) => ({
        ...p,
        [bronGroep.id]: tekst || t('Не вдалося змінити вкладення групи.', 'Fout bij verplaatsen naar subgroep.'),
      }));
    }
  };

  const zetKlembordVanSelectie = (
    gid: string,
    groepNaam: string,
    berichtIds: readonly string[],
    modus: 'kopieren' | 'knippen',
  ) => {
    const schoon = [...new Set(berichtIds.filter(Boolean))];
    if (!schoon.length) return;
    const onderwerpen = schoon.map(
      (id) => berichtenPerId.get(id)?.onderwerp || t('Без теми', 'Geen onderwerp'),
    );
    mailGroepenWerkruimteBeheer.zetKlembord({
      berichtIds: schoon,
      onderwerpen,
      bronGroepId: gid,
      bronGroepNaam: groepNaam,
      modus,
    });
  };

  const wisselRijSelectie = (
    gid: string,
    berichtId: string,
    zichtbare: readonly MailOndubbeldBericht[],
    metShift: boolean,
  ) => {
    mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: gid });
    const ankerId = laatsteKlikPerGroep[gid];
    if (metShift && ankerId) {
      const i1 = zichtbare.findIndex((b) => b.id === ankerId);
      const i2 = zichtbare.findIndex((b) => b.id === berichtId);
      if (i1 !== -1 && i2 !== -1) {
        const [start, eind] = i1 <= i2 ? [i1, i2] : [i2, i1];
        const bereik = zichtbare.slice(start, eind + 1).map((b) => b.id);
        setSelectiePerGroep((prev) => ({
          ...prev,
          [gid]: [...new Set([...(prev[gid] || []), ...bereik])],
        }));
        setLaatsteKlikPerGroep((prev) => ({ ...prev, [gid]: berichtId }));
        return;
      }
    }
    setSelectiePerGroep((prev) => {
      const cur = prev[gid] || [];
      const next = cur.includes(berichtId)
        ? cur.filter((id) => id !== berichtId)
        : [...cur, berichtId];
      return { ...prev, [gid]: next };
    });
    setLaatsteKlikPerGroep((prev) => ({ ...prev, [gid]: berichtId }));
  };

  // Захищений ref для обробника клавіатури без повторної перепідписки на кожну зміну стану
  const actieRef = useRef({
    staat,
    groepen,
    groepPerId,
    selectiePerGroep,
    zichtbareVoorGroep,
    zetKlembordVanSelectie,
    plakKlembordInGroep,
    verwijderSelectieUitGroep,
  });
  actieRef.current = {
    staat,
    groepen,
    groepPerId,
    selectiePerGroep,
    zichtbareVoorGroep,
    zetKlembordVanSelectie,
    plakKlembordInGroep,
    verwijderSelectieUitGroep,
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !staat.openGroepVensterIds.length) return;
    const opToets = (e: KeyboardEvent) => {
      const ref = actieRef.current;
      const bron = ref.staat.actieveBron;
      if (!bron || bron.soort !== 'groep') return;
      const gid = bron.groepId;
      if (!ref.staat.openGroepVensterIds.includes(gid)) return;

      const doel = e.target as HTMLElement | null;
      if (
        doel &&
        ((doel.tagName === 'INPUT' && (doel as HTMLInputElement).type !== 'checkbox')
          || doel.tagName === 'TEXTAREA'
          || doel.tagName === 'SELECT'
          || doel.isContentEditable)
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const k = String(e.key || '').toLowerCase();
      const selIds = ref.selectiePerGroep[gid] || [];
      const groep = ref.groepPerId.get(gid);
      if (!groep) return;

      if (mod && (e.code === 'KeyA' || k === 'a' || k === 'ф')) {
        e.preventDefault();
        const zichtIds = ref.zichtbareVoorGroep(gid).map((b) => b.id);
        setSelectiePerGroep((prev) => ({ ...prev, [gid]: zichtIds }));
        return;
      }
      if (mod && (e.code === 'KeyC' || k === 'c' || k === 'с')) {
        if (!selIds.length) return;
        e.preventDefault();
        ref.zetKlembordVanSelectie(gid, groep.naam, selIds, 'kopieren');
        return;
      }
      if (mod && (e.code === 'KeyX' || k === 'x' || k === 'ч')) {
        if (!selIds.length) return;
        e.preventDefault();
        ref.zetKlembordVanSelectie(gid, groep.naam, selIds, 'knippen');
        return;
      }
      if (mod && (e.code === 'KeyV' || k === 'v' || k === 'м')) {
        if (!ref.staat.klembord?.berichtIds.length) return;
        e.preventDefault();
        void ref.plakKlembordInGroep(gid);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !mod && selIds.length > 0) {
        e.preventDefault();
        void ref.verwijderSelectieUitGroep(gid, selIds);
        return;
      }
      if (e.key === 'Escape') {
        const heeftKnip =
          ref.staat.klembord?.modus === 'knippen' && ref.staat.klembord.bronGroepId === gid;
        if (selIds.length > 0 || heeftKnip) {
          e.preventDefault();
          e.stopPropagation();
          if (selIds.length > 0) {
            setSelectiePerGroep((prev) => ({ ...prev, [gid]: [] }));
          }
          if (heeftKnip) {
            mailGroepenWerkruimteBeheer.zetKlembord(null);
          }
        }
      }
    };
    window.addEventListener('keydown', opToets, true);
    return () => window.removeEventListener('keydown', opToets, true);
  }, [staat.openGroepVensterIds.length]);

  if (!staat.openGroepVensterIds.length || typeof document === 'undefined') return null;

  return (
    <>
      {staat.openGroepVensterIds.map((gid) => {
        const groep = groepPerId.get(gid);
        if (!groep) return null;
        const modus: FilterModus = filterPerGroep[gid] || 'all';
        const groepBerichten = berichtenVoorGroep(gid);
        const zichtbaar = zichtbareVoorGroep(gid);

        const selRaw = selectiePerGroep[gid] || [];
        const zichtbaarIds = new Set(zichtbaar.map((b) => b.id));
        const selZichtbaar = selRaw.filter((id) => zichtbaarIds.has(id));
        const selSet = new Set(selRaw);
        const allesGeselecteerd = zichtbaar.length > 0 && selZichtbaar.length === zichtbaar.length;
        const deelsGeselecteerd = selZichtbaar.length > 0 && !allesGeselecteerd;

        const isActiefVenster =
          staat.actieveBron?.soort === 'groep' && staat.actieveBron.groepId === gid;
        const isSleepDoel = sleepOverId === gid;
        const gekniptIds =
          staat.klembord?.modus === 'knippen' && staat.klembord.bronGroepId === gid
            ? new Set(staat.klembord.berichtIds)
            : null;

        const bronNaam =
          staat.actieveSleep?.bronGroepId && staat.actieveSleep.bronGroepId !== gid
            ? staat.actieveSleep.bronGroepNaam || groepPerId.get(staat.actieveSleep.bronGroepId)?.naam || ''
            : '';

        const openSet = new Set(staat.openGroepVensterIds);
        const andereGroepen = [...groepen]
          .filter((g) => g.id !== gid)
          .sort((a, b) => Number(openSet.has(b.id)) - Number(openSet.has(a.id)));

        const fout = foutPerGroep[gid] || '';

        return (
          <Venster
            key={gid}
            id={mailGroepVensterId(gid)}
            titel={`${groep.naam} (${zichtbaar.length})`}
            kop={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <span
                  className="mail-groep-kleur-stip"
                  style={{ backgroundColor: groep.kleur || '#2563eb' }}
                  aria-hidden="true"
                />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {groep.naam} ({groepBerichten.length})
                </span>
              </span>
            }
            modaal={false}
            breedte={480}
            hoogte={540}
            onSluit={() => mailGroepenWerkruimteBeheer.sluitGroepVenster(gid)}
            lang={taal}
            className={[
              'mail-werk-venster-kader',
              isSleepDoel ? 'is-venster-sleep-doel' : '',
              isActiefVenster ? 'is-actief-werkvenster' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onFocusCapture={() => mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: gid })}
            onDragOver={(e) => {
              e.preventDefault();
              if (e.dataTransfer) {
                e.dataTransfer.dropEffect = staat.sleepModus === 'kopieren' ? 'copy' : 'move';
              }
              if (sleepOverId !== gid) setSleepOverId(gid);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOverId === gid) {
                setSleepOverId('');
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              void verwerkDropOpGroep(gid, leesMailSleepGegevens(e.dataTransfer));
            }}
          >
            <div className="mail-werk-venster-balk">
              <div className="mail-werk-venster-filters" role="group" aria-label={t('Фільтр у групі', 'Filter in groep')}>
                <button
                  type="button"
                  className={modus === 'all' ? 'active' : ''}
                  onClick={() => setFilterPerGroep((p) => ({ ...p, [gid]: 'all' }))}
                >
                  {t('Усі', 'Alles')} ({groepBerichten.length})
                </button>
                <button
                  type="button"
                  className={modus === 'unread' ? 'active' : ''}
                  onClick={() => setFilterPerGroep((p) => ({ ...p, [gid]: 'unread' }))}
                >
                  {t('Непрочитані', 'Ongelezen')}
                </button>
                <button
                  type="button"
                  className={modus === 'attachments' ? 'active' : ''}
                  onClick={() => setFilterPerGroep((p) => ({ ...p, [gid]: 'attachments' }))}
                >
                  <Paperclip size={11} aria-hidden="true" />
                </button>
              </div>

              <div className="mail-werk-venster-sleep-modus" role="group" aria-label={t('Дія при перетягуванні між групами', 'Sleepactie tussen groepen')}>
                <button
                  type="button"
                  className={staat.sleepModus === 'verplaatsen' ? 'active' : ''}
                  title={t('При перетягуванні з іншої групи перемістити сюди', 'Bij slepen uit een andere groep verplaatsen')}
                  onClick={() => mailGroepenWerkruimteBeheer.zetSleepModus('verplaatsen')}
                >
                  ⇄ {t('Перемістити', 'Verplaats')}
                </button>
                <button
                  type="button"
                  className={staat.sleepModus === 'kopieren' ? 'active' : ''}
                  title={t('Додати у групу без вилучення з попередньої', 'Toevoegen zonder uit bron te halen')}
                  onClick={() => mailGroepenWerkruimteBeheer.zetSleepModus('kopieren')}
                >
                  ＋ {t('В обидві', 'Beide')}
                </button>
              </div>

              <div className="mail-groep-snelknoppen">
                <span
                  className="mail-werk-venster-hele-groep"
                  draggable={groepBerichten.length > 0}
                  title={t(
                    'Потягніть цю кнопку на інше вікно або рядок групи, щоб перенести всю групу цілком',
                    'Sleep dit handvat naar een ander venster om de hele groep over te zetten',
                  )}
                  onDragStart={(e) => {
                    if (!groepBerichten.length) return;
                    const payload: MailSleepPayload = {
                      soort: 'hele-groep',
                      berichtIds: groepBerichten.map((b) => b.id),
                      onderwerpen: [groep.naam],
                      bronGroepId: gid,
                      bronGroepNaam: groep.naam,
                    };
                    zetMailSleepGegevens(e.dataTransfer, payload);
                  }}
                  onDragEnd={() => mailGroepenWerkruimteBeheer.zetActieveSleep(null)}
                >
                  <GripVertical size={12} aria-hidden="true" />
                  <span>{t(`Уся група (${groepBerichten.length})`, `Hele groep (${groepBerichten.length})`)}</span>
                </span>

                {andereGroepen.length > 0 && (
                  <details className="mail-werk-venster-groep-actie">
                    <summary
                      title={t('Перемістити або вкласти всю групу в іншу', 'Hele groep verplaatsen of als subgroep instellen')}
                    >
                      <span>⇄ {t('Уся група', 'Hele groep')}</span>
                      <ChevronDown size={12} aria-hidden="true" />
                    </summary>
                    <div className="mail-werk-venster-groep-menu" role="menu">
                      {groep.ouderGroepId && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                            void maakOnderGroep(groep, null);
                          }}
                        >
                          ↖ {t('Підняти на верхній рівень', 'Naar hoofdniveau verplaatsen')}
                        </button>
                      )}
                      {andereGroepen.map((doel) => (
                        <div key={doel.id} className="mail-werk-venster-groep-menu-blok">
                          <div className="mail-werk-venster-groep-menu-doel">
                            <span
                              className="mail-groep-kleur-stip"
                              style={{ backgroundColor: doel.kleur || '#2563eb' }}
                              aria-hidden="true"
                            />
                            <strong>{doel.naam}</strong>
                            {openSet.has(doel.id) && (
                              <small>{t('відкрито', 'open')}</small>
                            )}
                          </div>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={!groepBerichten.length}
                            onClick={(e) => {
                              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                              void verplaatsOfKopieerBerichten({
                                berichtIds: groepBerichten.map((b) => b.id),
                                doelGroepId: doel.id,
                                bronGroepId: gid,
                                verplaatsen: true,
                              });
                            }}
                          >
                            ⇄ {t(`Перемістити всі листи (${groepBerichten.length})`, `Alle berichten verplaatsen (${groepBerichten.length})`)}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={!groepBerichten.length}
                            onClick={(e) => {
                              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                              void verplaatsOfKopieerBerichten({
                                berichtIds: groepBerichten.map((b) => b.id),
                                doelGroepId: doel.id,
                                bronGroepId: gid,
                                verplaatsen: false,
                              });
                            }}
                          >
                            ＋ {t('Додати всі листи в обидві', 'Alle berichten in beide groepen')}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={groep.ouderGroepId === doel.id}
                            onClick={(e) => {
                              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                              void maakOnderGroep(groep, doel.id);
                            }}
                          >
                            ↳ {t('Зробити підгрупою всередині', 'Subgroep maken binnen deze groep')}
                          </button>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                <button
                  type="button"
                  title={t('Відповісти групі', 'Groep beantwoorden')}
                  aria-label={t('Відповісти групі', 'Groep beantwoorden')}
                  onClick={() => mailGroepenWerkruimteBeheer.openAntwoord(gid)}
                >
                  <Send size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title={t('Налаштувати групу', 'Groep bewerken')}
                  aria-label={t('Налаштувати групу', 'Groep bewerken')}
                  onClick={() => mailGroepenWerkruimteBeheer.openBewerker(groep, groep.ouderGroepId)}
                >
                  <Pencil size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title={t('Нова підгрупа', 'Nieuwe subgroep')}
                  aria-label={t('Нова підгрупа', 'Nieuwe subgroep')}
                  onClick={() => mailGroepenWerkruimteBeheer.openBewerker(null, gid)}
                >
                  <FolderPlus size={13} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className={isSleepDoel ? 'mail-werk-venster-sleepzone is-over' : 'mail-werk-venster-sleepzone'}>
              <span>
                {staat.actieveSleep
                  ? staat.actieveSleep.soort === 'hele-groep' && bronNaam
                    ? staat.sleepModus === 'verplaatsen'
                      ? t(`Відпустіть у будь-якому місці вікна: перенести всю групу «${bronNaam}» (${staat.actieveSleep.berichtIds.length}) сюди`, `Laat overal in dit venster los: verplaats hele groep ‘${bronNaam}’ (${staat.actieveSleep.berichtIds.length})`)
                      : t(`Відпустіть у будь-якому місці вікна: додати всю групу «${bronNaam}» (${staat.actieveSleep.berichtIds.length})`, `Laat overal in dit venster los: voeg hele groep ‘${bronNaam}’ toe (${staat.actieveSleep.berichtIds.length})`)
                    : bronNaam
                      ? staat.sleepModus === 'verplaatsen'
                        ? t(`Відпустіть будь-де у вікні, щоб перемістити з «${bronNaam}» (${staat.actieveSleep.berichtIds.length}) сюди`, `Laat overal in venster los om uit ‘${bronNaam}’ (${staat.actieveSleep.berichtIds.length}) te verplaatsen`)
                        : t(`Відпустіть будь-де у вікні, щоб додати (${staat.actieveSleep.berichtIds.length}) також у «${groep.naam}»`, `Laat overal in venster los om (${staat.actieveSleep.berichtIds.length}) ook aan ‘${groep.naam}’ toe te voegen`)
                      : t(`Відпустіть будь-де у вікні, щоб додати (${staat.actieveSleep.berichtIds.length}) до «${groep.naam}»`, `Laat overal in venster los om (${staat.actieveSleep.berichtIds.length}) aan ‘${groep.naam}’ toe te voegen`)
                  : t('Кидайте листи або «Уся група» у будь-яке місце вікна · Ctrl+A / Ctrl+C / Ctrl+X / Ctrl+V', 'Sleep berichten of ‘Hele groep’ overal in dit venster · Ctrl+A / Ctrl+C / Ctrl+X / Ctrl+V')}
              </span>
            </div>

            <div className="mail-werk-venster-selectiebalk">
              <label className="mail-werk-venster-alles-vink">
                <input
                  type="checkbox"
                  checked={allesGeselecteerd}
                  ref={(el) => {
                    if (el) el.indeterminate = deelsGeselecteerd;
                  }}
                  aria-label={t('Виділити або зняти всі видимі листи (Ctrl+A)', 'Alles selecteren of deselecteren (Ctrl+A)')}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => {
                    mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: gid });
                    setSelectiePerGroep((prev) => ({
                      ...prev,
                      [gid]: allesGeselecteerd ? [] : zichtbaar.map((b) => b.id),
                    }));
                  }}
                />
                <span>
                  {selZichtbaar.length > 0
                    ? t(`Вибрано: ${selZichtbaar.length}`, `Geselecteerd: ${selZichtbaar.length}`)
                    : t('Усі', 'Alles')}
                </span>
              </label>

              {selZichtbaar.length > 0 && (
                <div className="mail-werk-venster-selectie-acties">
                  <button
                    type="button"
                    title={t('Копіювати вибрані листи (Ctrl+C)', 'Geselecteerde berichten kopiëren (Ctrl+C)')}
                    onClick={() => zetKlembordVanSelectie(gid, groep.naam, selZichtbaar, 'kopieren')}
                  >
                    <Copy size={12} aria-hidden="true" />
                    <span>{t('Копіювати', 'Kopiëren')}</span>
                  </button>
                  <button
                    type="button"
                    title={t('Вирізати вибрані листи для перенесення (Ctrl+X)', 'Geselecteerde berichten knippen (Ctrl+X)')}
                    onClick={() => zetKlembordVanSelectie(gid, groep.naam, selZichtbaar, 'knippen')}
                  >
                    <Scissors size={12} aria-hidden="true" />
                    <span>{t('Вирізати', 'Knippen')}</span>
                  </button>
                  <button
                    type="button"
                    className="is-waarschuwing"
                    title={t('Прибрати вибрані листи з цієї групи (Delete)', 'Geselecteerde berichten uit groep halen (Delete)')}
                    onClick={() => void verwijderSelectieUitGroep(gid, selZichtbaar)}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>{t('Прибрати', 'Verwijderen')}</span>
                  </button>
                  <button
                    type="button"
                    title={t('Зняти виділення (Esc)', 'Selectie wissen (Esc)')}
                    aria-label={t('Зняти виділення', 'Selectie wissen')}
                    onClick={() => setSelectiePerGroep((p) => ({ ...p, [gid]: [] }))}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              )}

              {staat.klembord && staat.klembord.berichtIds.length > 0 && (
                <div className="mail-werk-venster-plak-houder">
                  <button
                    type="button"
                    className="mail-werk-venster-plak-knop"
                    title={t(
                      staat.klembord.modus === 'knippen'
                        ? `Перенести сюди ${staat.klembord.berichtIds.length} вирізаних листів (Ctrl+V)`
                        : `Вставити сюди ${staat.klembord.berichtIds.length} скопійованих листів (Ctrl+V)`,
                      staat.klembord.modus === 'knippen'
                        ? `Plak en verplaats ${staat.klembord.berichtIds.length} geknipte berichten (Ctrl+V)`
                        : `Plak ${staat.klembord.berichtIds.length} gekopieerde berichten (Ctrl+V)`,
                    )}
                    onClick={() => void plakKlembordInGroep(gid)}
                  >
                    <ClipboardPaste size={12} aria-hidden="true" />
                    <span>
                      {t(
                        `Вставити (${staat.klembord.berichtIds.length})`,
                        `Plakken (${staat.klembord.berichtIds.length})`,
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="mail-werk-venster-plak-wis"
                    title={t('Очистити буфер', 'Klembord wissen')}
                    aria-label={t('Очистити буфер', 'Klembord wissen')}
                    onClick={() => mailGroepenWerkruimteBeheer.zetKlembord(null)}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {fout && (
              <div className="mail-werk-venster-fout" role="alert">
                <span>{fout}</span>
                <button
                  type="button"
                  aria-label={t('Закрити повідомлення', 'Sluiten')}
                  onClick={() => setFoutPerGroep((p) => ({ ...p, [gid]: '' }))}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="mail-werk-venster-lijst">
              {zichtbaar.map((b) => {
                const geselecteerd = selSet.has(b.id);
                const geknipt = Boolean(gekniptIds?.has(b.id));
                return (
                  <div
                    key={b.id}
                    className={[
                      'mail-werk-venster-rij',
                      b.ongelezen ? 'is-ongelezen' : '',
                      b.kanaalStatus !== 'verbonden' ? 'mail-rij-ontkoppeld' : '',
                      geselecteerd ? 'is-geselecteerd' : '',
                      geknipt ? 'is-geknipt' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    draggable
                    onDragStart={(e) => {
                      const batch =
                        geselecteerd && selZichtbaar.length > 1
                          ? zichtbaar.filter((x) => selSet.has(x.id))
                          : [b];
                      const payload: MailSleepPayload = {
                        soort: 'berichten',
                        berichtIds: batch.map((x) => x.id),
                        onderwerpen: batch.map((x) => x.onderwerp || t('Без теми', 'Geen onderwerp')),
                        bronGroepId: gid,
                        bronGroepNaam: groep.naam,
                      };
                      zetMailSleepGegevens(e.dataTransfer, payload);
                    }}
                    onDragEnd={() => mailGroepenWerkruimteBeheer.zetActieveSleep(null)}
                  >
                    <input
                      type="checkbox"
                      className="mail-werk-venster-rij-vink"
                      checked={geselecteerd}
                      aria-label={`${t('Вибрати лист', 'Bericht selecteren')}: ${b.onderwerp || b.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        wisselRijSelectie(gid, b.id, zichtbaar, e.shiftKey);
                      }}
                      onChange={() => undefined}
                    />
                    <Merk merk={b.merk || 'gmail'} naam={b.accountAdres || b.aanbieder} maat={15} vorm="rond" />
                    <button
                      type="button"
                      className="mail-werk-venster-rij-kern"
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey || e.shiftKey) {
                          e.preventDefault();
                          wisselRijSelectie(gid, b.id, zichtbaar, e.shiftKey);
                          return;
                        }
                        mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: gid });
                        opOpenBericht?.(b);
                      }}
                    >
                      <strong>{b.onderwerp || t('Без теми', 'Geen onderwerp')}</strong>
                      <small>{korteAfzender(b.van)} · {korteDatum(b.ontvangenOp, nl)}</small>
                    </button>
                    <button
                      type="button"
                      className="mail-werk-venster-verwijder"
                      title={t('Прибрати лист із цієї групи', 'Bericht uit deze groep halen')}
                      aria-label={t('Прибрати лист із цієї групи', 'Bericht uit deze groep halen')}
                      onClick={() =>
                        void voerMutatieUit({
                          soort: 'berichten',
                          waarden: [b.id],
                          verwijderenGroepIds: [gid],
                          uitsluitenBijVerwijderen: true,
                        })
                      }
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
              {!zichtbaar.length && (
                <div className="mail-gv-leeg">
                  <Mail size={16} aria-hidden="true" />
                  <span>
                    {t(
                      'У цій групі поки немає листів за поточним фільтром. Кидайте листи у будь-яке місце цього вікна або вставте через Ctrl+V.',
                      'Nog geen berichten voor dit filter. Sleep berichten overal in dit venster of plak met Ctrl+V.',
                    )}
                  </span>
                </div>
              )}
            </div>
          </Venster>
        );
      })}
    </>
  );
}
