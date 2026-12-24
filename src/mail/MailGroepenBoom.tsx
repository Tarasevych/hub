// Ієрархічне дерево гнучких поштових груп і фільтр каналів у єдиному мультипровайдерному просторі (MAILGROEP-001).
// Hiërarchische boom van flexibele mailgroepen en multi-provider kanalenfilter in één werkruimte.
import { useState } from 'react';
import { AppWindow, ChevronRight, FolderPlus, Inbox, Layers, Pencil, Send, Tag } from 'lucide-react';
import Merk from '../merk/Merk';
import type { MailKanaalPaspoort, MailVerzendingModus } from '../../shared/mail-aanbieder-grenzen';
import type { MailGroepDefinitie } from '../../shared/mail-groepering';
import { kanaalStatusTekst } from '../../shared/mail-aanbieder-grenzen';
import {
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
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
  opNieuweGroep: (ouderGroepId?: string | null) => void;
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
  const [sleepOverId, setSleepOverId] = useState('');
  const openSet = new Set(openVensterGroepIds);
  const knopen = bouwPlatteBoom(groepen);
  const actieveGroep = groepen.find((g) => g.id === actieveGroepId) || null;

  return (
    <section className="mail-groepen-paneel" aria-label={t('Групи та канали пошти', 'Mailgroepen en kanalen')}>
      <div className="mail-kanalen-filter-strook" role="region" aria-label={t('Підключені поштові канали', 'Gekoppelde e-mailkanalen')}>
        <button
          type="button"
          className={actiefKanaalFilter === 'all' || !actiefKanaalFilter ? 'mail-kanaal-filter-pil active' : 'mail-kanaal-filter-pil'}
          onClick={() => opKiesKanaal('all')}
        >
          <Layers size={15} aria-hidden="true" />
          <span>{t('Усі канали', 'Alle kanalen')}</span>
          <em>{kanalen.length}</em>
        </button>

        {kanalen.map((k) => {
          const ontkoppeld = k.status !== 'verbonden';
          const actief = actiefKanaalFilter === k.sleutel;
          const uitleg = kanaalStatusTekst(k.status, k.email, k.dienstNaam)[taal === 'uk' ? 0 : 1];
          return (
            <div
              key={k.sleutel}
              className={[
                'mail-kanaal-filter-wrap',
                ontkoppeld ? 'is-ontkoppeld' : '',
                actief ? 'is-actief' : '',
              ].filter(Boolean).join(' ')}
            >
              <button
                type="button"
                className={actief ? 'mail-kanaal-filter-pil active' : 'mail-kanaal-filter-pil'}
                title={uitleg}
                onClick={() => opKiesKanaal(k.sleutel)}
              >
                <Merk merk={k.merk} naam={k.dienstNaam} maat={16} vorm="rond" />
                <span className="mail-kanaal-filter-adres">{k.email}</span>
                {k.verzondenVandaagOntvangers > 0 && (
                  <small title={t('Надіслано сьогодні', 'Vandaag verzonden')}>
                    {k.verzondenVandaagOntvangers}
                  </small>
                )}
              </button>
              {ontkoppeld && opHerverbindKanaal && (
                <button
                  type="button"
                  className="mail-kanaal-filter-herstel"
                  title={uitleg}
                  onClick={() => opHerverbindKanaal(k)}
                >
                  {k.status === 'kluis_gesloten' ? t('Сховище', 'Kluis') : t('Підключити', 'Herstel')}
                </button>
              )}
            </div>
          );
        })}
      </div>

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
              <button
                type="button"
                className="mail-groep-actie-primair"
                onClick={() => opAntwoordGroep(actieveGroep)}
              >
                <Send size={14} aria-hidden="true" />
                <span>{t('Відповісти групі', 'Groep beantwoorden')}</span>
              </button>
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
            className="mail-groep-actie"
            onClick={() => opNieuweGroep(null)}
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
          return (
            <div
              key={groep.id}
              className={[
                'mail-groep-rij-houder',
                actief ? 'active' : '',
                sleepDoel ? 'is-sleep-doel' : '',
              ].filter(Boolean).join(' ')}
              data-diepte={visueelNiveau}
              draggable={groepIdsVoorSleep.length > 0}
              onDragStart={(e) => {
                if (!groepIdsVoorSleep.length) return;
                zetMailSleepGegevens(e.dataTransfer, {
                  soort: 'hele-groep',
                  berichtIds: [...groepIdsVoorSleep],
                  onderwerpen: [groep.naam],
                  bronGroepId: groep.id,
                  bronGroepNaam: groep.naam,
                });
              }}
              onDragEnd={() => mailGroepenWerkruimteBeheer.zetActieveSleep(null)}
              onDragOver={(e) => {
                if (!opDropOpGroep) return;
                e.preventDefault();
                if (sleepOverId !== groep.id) setSleepOverId(groep.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOverId === groep.id) {
                  setSleepOverId('');
                }
              }}
              onDrop={(e) => {
                if (!opDropOpGroep) return;
                e.preventDefault();
                setSleepOverId('');
                mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                const payload = leesMailSleepGegevens(e.dataTransfer);
                if (!payload?.berichtIds.length) return;
                if (payload.soort === 'hele-groep' && payload.bronGroepId === groep.id) return;
                opDropOpGroep(groep.id, payload);
              }}
            >
              <button
                type="button"
                className={actief ? 'mail-groep-rij active' : 'mail-groep-rij'}
                title={pad.join(' → ')}
                onClick={() => opKiesGroep(groep.id)}
              >
                <span
                  className="mail-groep-kleur-stip"
                  style={{ backgroundColor: groep.kleur || '#2563eb' }}
                  aria-hidden="true"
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
                <button
                  type="button"
                  title={t('Відповісти групі', 'Groep beantwoorden')}
                  aria-label={`${t('Відповісти групі', 'Groep beantwoorden')} ${groep.naam}`}
                  onClick={() => opAntwoordGroep(groep)}
                >
                  <Send size={13} aria-hidden="true" />
                </button>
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
    </section>
  );
}
