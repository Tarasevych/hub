// Плаваючі незалежні вікна відкритих поштових груп: можна тримати 2+ вікна поруч і перетягувати листи (MAILGROEP-001).
// Meerdere zwevende groepsvensters tegelijk met slepen-en-neerzetten van berichten (verplaatsen of in beide groepen).
import { useMemo, useState } from 'react';
import { FolderPlus, Mail, Paperclip, Pencil, Send, X } from 'lucide-react';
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

  if (!staat.openGroepVensterIds.length || typeof document === 'undefined') return null;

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

  const verwerkDropOpGroep = async (doelGroepId: string, payload: MailSleepPayload | null) => {
    setSleepOverId('');
    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
    if (!payload?.berichtIds.length) return;
    const verwijderen =
      staat.sleepModus === 'verplaatsen'
      && payload.bronGroepId
      && payload.bronGroepId !== doelGroepId
      && payload.bronGroepId !== 'zonder_groep'
        ? [payload.bronGroepId]
        : [];
    await voerMutatieUit({
      soort: 'berichten',
      waarden: payload.berichtIds,
      toevoegenGroepIds: [doelGroepId],
      verwijderenGroepIds: verwijderen,
      uitsluitenBijVerwijderen: true,
    });
  };

  return (
    <>
      {staat.openGroepVensterIds.map((gid) => {
        const groep = groepPerId.get(gid);
        if (!groep) return null;
        const modus: FilterModus = filterPerGroep[gid] || 'all';
        const matchIds = lidmaatschap?.perGroep.get(gid) || [];
        const groepBerichten = matchIds
          .map((id) => berichtenPerId.get(id))
          .filter((b): b is MailOndubbeldBericht => Boolean(b))
          .sort((a, b) => Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0));

        const zichtbaar = groepBerichten.filter((b) => {
          if (modus === 'unread') return Boolean(b.ongelezen);
          if (modus === 'attachments') return Boolean(b.heeftBijlage);
          return true;
        });

        const bronNaam =
          staat.actieveSleep?.bronGroepId && staat.actieveSleep.bronGroepId !== gid
            ? groepPerId.get(staat.actieveSleep.bronGroepId)?.naam
            : '';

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
            breedte={460}
            hoogte={520}
            onSluit={() => mailGroepenWerkruimteBeheer.sluitGroepVenster(gid)}
            lang={taal}
            className="mail-werk-venster-kader"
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

            <div
              className={sleepOverId === gid ? 'mail-werk-venster-sleepzone is-over' : 'mail-werk-venster-sleepzone'}
              onDragOver={(e) => {
                e.preventDefault();
                if (sleepOverId !== gid) setSleepOverId(gid);
              }}
              onDragLeave={() => {
                if (sleepOverId === gid) setSleepOverId('');
              }}
              onDrop={(e) => {
                e.preventDefault();
                void verwerkDropOpGroep(gid, leesMailSleepGegevens(e.dataTransfer));
              }}
            >
              <span>
                {staat.actieveSleep
                  ? bronNaam
                    ? staat.sleepModus === 'verplaatsen'
                      ? t(`Відпустіть, щоб перемістити з «${bronNaam}» сюди`, `Laat los om uit ‘${bronNaam}’ hierheen te verplaatsen`)
                      : t(`Відпустіть, щоб додати також у «${groep.naam}»`, `Laat los om ook aan ‘${groep.naam}’ toe te voegen`)
                    : t(`Відпустіть, щоб додати лист до «${groep.naam}»`, `Laat los om bericht aan ‘${groep.naam}’ toe te voegen`)
                  : t('Перетягуйте листи сюди або у сусіднє вікно іншої групи', 'Sleep berichten hierheen of naar een ander groepsvenster')}
              </span>
            </div>

            <div
              className="mail-werk-venster-lijst"
              onDragOver={(e) => {
                e.preventDefault();
                if (sleepOverId !== gid) setSleepOverId(gid);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOverId === gid) setSleepOverId('');
              }}
              onDrop={(e) => {
                e.preventDefault();
                void verwerkDropOpGroep(gid, leesMailSleepGegevens(e.dataTransfer));
              }}
            >
              {zichtbaar.map((b) => (
                <div
                  key={b.id}
                  className={`mail-werk-venster-rij${b.ongelezen ? ' is-ongelezen' : ''}${b.kanaalStatus !== 'verbonden' ? ' mail-rij-ontkoppeld' : ''}`}
                  draggable
                  onDragStart={(e) => {
                    const payload: MailSleepPayload = {
                      soort: 'berichten',
                      berichtIds: [b.id],
                      onderwerpen: [b.onderwerp || ''],
                      bronGroepId: gid,
                    };
                    e.dataTransfer.setData('application/x-mr-mail-sleep', JSON.stringify(payload));
                    e.dataTransfer.setData('text/plain', b.id);
                    e.dataTransfer.effectAllowed = 'copyMove';
                    mailGroepenWerkruimteBeheer.zetActieveSleep(payload);
                  }}
                  onDragEnd={() => mailGroepenWerkruimteBeheer.zetActieveSleep(null)}
                >
                  <Merk merk={b.merk || 'gmail'} naam={b.accountAdres || b.aanbieder} maat={15} vorm="rond" />
                  <button
                    type="button"
                    className="mail-werk-venster-rij-kern"
                    onClick={() => opOpenBericht?.(b)}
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
              ))}
              {!zichtbaar.length && (
                <div className="mail-gv-leeg">
                  <Mail size={16} aria-hidden="true" />
                  <span>
                    {t(
                      'У цій групі поки немає листів за поточним фільтром. Перетягніть лист зі списку або змініть налаштування.',
                      'Nog geen berichten in deze groep voor dit filter. Sleep een bericht uit de lijst of pas de instellingen aan.',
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
