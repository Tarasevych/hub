// Головний екран «Огляд» розумного простору Mijn Ruimte Cloud з усіма 6 предметними зонами (CLOUD-002, КТ-5, L1-068):
//   1. На розгляд і нові надходження (terBeoordeling);
//   2. Термінові документи й кінцеві строки (dringend);
//   3. Активні життєві Справи (zaken);
//   4. Швидкі дії простору (cvn-ov-acties);
//   5. Останні й обрані файли (cvn-ov-recent, cvn-ov-favorieten);
//   6. Чесний стан сховища й розподіл за типами (cvn-ov-statistiek).
// Slim overzicht met alle 6 zones en behoud van alle cvn-ov-*-ankers en data-cvn-*-contracten.

import { AlertTriangle, BrainCircuit, Clock3, FolderKanban, FolderOpen, FolderPlus, Inbox, Search, Star, Trash2, Upload } from 'lucide-react';
import { CLOUD_SOORT_LABEL, type CloudBestand, type CloudSoort } from '../../../shared/cloud-vnext-model';
import type { OnderdeelProps } from '../CloudPagina';
import { SOORT_ICOON, sessieZet } from '../hulp';
import { bytesTekst, geledenTekst, tr } from '../tekst';

export default function Overzicht({ lang, ov, naarTab }: OnderdeelProps) {
  const openBestand = (b: CloudBestand) => { sessieZet('cvn-open', JSON.stringify(b)); naarTab('files'); };
  const openKosh = () => { sessieZet('cvn-prullenbak', '1'); naarTab('files'); };
  const nieuweMap = () => { sessieZet('cvn-nieuwe-map', '1'); naarTab('files'); };
  const openZaak = (zaakId: string) => { sessieZet('cvn-zaak-open', zaakId); naarTab('workspaces'); };

  if (!ov) {
    return (
      <section className='cvn-blok' aria-label={tr(lang, 'Огляд', 'Overzicht')}>
        <p className='cvn-melding is-info' role='status' data-cvn-bouw=''>{tr(lang, 'Серверна частина цього розділу ще збирається — щойно вона буде готова, тут з’являться ваші реальні цифри.', 'De serverkant van dit onderdeel is nog in aanbouw — zodra die klaar is, staan hier uw echte cijfers.')}</p>
        <div className='cvn-snel' data-cvn-snel=''>
          <button type='button' className='cvn-knop' onClick={() => naarTab('files')}><FolderOpen aria-hidden='true' />{tr(lang, 'Мої файли', 'Mijn bestanden')}</button>
          <button type='button' className='cvn-knop' onClick={() => naarTab('capture')}><Upload aria-hidden='true' />{tr(lang, 'Швидко зберегти', 'Snel opslaan')}</button>
          <button type='button' className='cvn-knop' onClick={() => naarTab('search')}><Search aria-hidden='true' />{tr(lang, 'Пошук', 'Zoeken')}</button>
        </div>
      </section>
    );
  }

  const soorten = (Object.keys(ov.stats.perSoort) as CloudSoort[])
    .map((s) => ({ s, ...(ov.stats.perSoort[s] || { aantal: 0, bytes: 0 }) }))
    .filter((x) => x.aantal > 0)
    .sort((a, b) => b.bytes - a.bytes);
  const totaalBytes = Math.max(1, ov.stats.bytes);

  const terBeoordeling = ov.terBeoordeling || [];
  const dringend = ov.dringend || [];
  const zaken = ov.zaken || [];
  const heeftSlimmeItems = terBeoordeling.length > 0 || dringend.length > 0 || zaken.length > 0;

  return (
    <div className='cvn-overzicht' data-cvn-overzicht=''>
      {ov.stats.aantal === 0 && !heeftSlimmeItems ? (
        <section className='cvn-leeg' data-cvn-leeg='overzicht'>
          <FolderOpen aria-hidden='true' />
          <p>{tr(lang, 'Тут ще порожньо — і це нормальний початок. Завантажте перший файл, створіть Справу або збережіть нотатку.', 'Hier is het nog leeg — een prima begin. Upload een eerste bestand, maak een Zaak aan of bewaar een notitie.')}</p>
          <div className='cvn-snel'>
            <button type='button' className='cvn-knop is-hoofd' onClick={() => naarTab('files')}><Upload aria-hidden='true' />{tr(lang, 'Завантажити файл', 'Bestand uploaden')}</button>
            <button type='button' className='cvn-knop' onClick={() => naarTab('workspaces')}><FolderKanban aria-hidden='true' />{tr(lang, 'Нова справа', 'Nieuwe zaak')}</button>
            <button type='button' className='cvn-knop' onClick={() => naarTab('capture')}>{tr(lang, 'Швидко зберегти', 'Snel opslaan')}</button>
          </div>
        </section>
      ) : (
        <>
          <div className='cvn-overzicht-lijsten cvn-overzicht-slim'>
            {/* Зона 1: На розгляд та нові вхідні документи */}
            <section id='cvn-ov-beoordeling' className='cvn-blok' aria-label={tr(lang, 'На розгляд', 'Ter beoordeling')}>
              <h3>
                <Inbox aria-hidden='true' />
                {tr(lang, 'На розгляд і вхідні', 'Ter beoordeling en inkomend')}
                <button type='button' className='cvn-knop is-klein is-stil' onClick={() => naarTab('inbox')}>
                  {tr(lang, 'До вхідних', 'Naar inkomend')}
                </button>
              </h3>
              {terBeoordeling.length ? (
                <ul className='cvn-mini-lijst' data-cvn-beoordeling=''>
                  {terBeoordeling.slice(0, 6).map((b) => {
                    const Icoon = SOORT_ICOON[b.soort];
                    return (
                      <li key={b.id}>
                        <button type='button' onClick={() => openBestand(b)} aria-label={tr(lang, `Розглянути ${b.naam}`, `${b.naam} beoordelen`)}>
                          <Icoon aria-hidden='true' />
                          <span className='cvn-mini-naam'>{b.naam}</span>
                          <span className='cvn-mini-meta'>{geledenTekst(lang, b.bijgewerktOp)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className='cvn-hint'>{tr(lang, 'Немає нерозглянутих надходжень — усі нові документи впорядковано.', 'Geen onbeoordeelde binnenkomsten — alle nieuwe stukken zijn geordend.')}</p>
              )}
            </section>

            {/* Зона 2: Термінові документи та кінцеві строки оплати/дії */}
            <section id='cvn-ov-dringend' className='cvn-blok' aria-label={tr(lang, 'Термінове та строки', 'Dringend en vervaldatums')}>
              <h3>
                <AlertTriangle aria-hidden='true' />
                {tr(lang, 'Термінове та строки', 'Dringend en vervaldatums')}
              </h3>
              {dringend.length ? (
                <ul className='cvn-mini-lijst' data-cvn-dringend=''>
                  {dringend.slice(0, 6).map((b) => {
                    const Icoon = SOORT_ICOON[b.soort];
                    return (
                      <li key={b.id}>
                        <button type='button' onClick={() => openBestand(b)} aria-label={tr(lang, `Відкрити терміновий документ ${b.naam}`, `Dringend document ${b.naam} openen`)}>
                          <Icoon aria-hidden='true' />
                          <span className='cvn-mini-naam'>{b.naam}</span>
                          <span className='cvn-belang-pil is-dringend'>{tr(lang, 'Терміново', 'Dringend')}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className='cvn-hint'>{tr(lang, 'Прострочених або невідкладних зобов’язань не виявлено.', 'Geen verlopen of dringende verplichtingen gevonden.')}</p>
              )}
            </section>
          </div>

          {/* Зона 3: Активні Справи користувача */}
          <section id='cvn-ov-zaken' className='cvn-blok' aria-label={tr(lang, 'Мої справи', 'Mijn zaken')}>
            <h3>
              <FolderKanban aria-hidden='true' />
              {tr(lang, 'Мої справи', 'Mijn zaken')}
              <button type='button' className='cvn-knop is-klein is-stil' onClick={() => naarTab('workspaces')}>
                {tr(lang, 'Усі справи', 'Alle zaken')}
              </button>
            </h3>
            {zaken.length ? (
              <div className='cvn-ws-kaarten' data-cvn-zaken='overzicht'>
                {zaken.slice(0, 6).map((z) => (
                  <button key={z.id} type='button' className='cvn-ws-kaart' onClick={() => openZaak(z.id)}>
                    <strong>{z.titel}</strong>
                    <span className='cvn-hint'>
                      {z.volgendeTermijnOp
                        ? `${tr(lang, 'Строк:', 'Termijn:')} ${z.volgendeTermijnOp}`
                        : tr(lang, 'Активна справа', 'Actieve zaak')}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className='cvn-hint'>
                {tr(
                  lang,
                  'Об’єднуйте договори, листи, рахунки й нотатки в життєві Справи (оселя, податки, медицина, робота).',
                  'Bundel contracten, brieven, facturen en notities in overzichtelijke Zaken (woning, belastingen, zorg, werk).',
                )}
              </p>
            )}
          </section>

          {/* Зона 4: Швидкі дії простору */}
          <section id='cvn-ov-acties' className='cvn-blok' aria-label={tr(lang, 'Швидкі дії', 'Snelle acties')}>
            <h3>{tr(lang, 'Швидкі дії', 'Snelle acties')}</h3>
            <div className='cvn-snel' data-cvn-snel=''>
              <button type='button' className='cvn-knop is-hoofd' onClick={() => naarTab('files')}><Upload aria-hidden='true' />{tr(lang, 'Завантажити', 'Uploaden')}</button>
              <button type='button' className='cvn-knop' data-cvn-nieuwe-map='overzicht' onClick={nieuweMap}><FolderPlus aria-hidden='true' />{tr(lang, 'Нова тека', 'Nieuwe map')}</button>
              <button type='button' className='cvn-knop' onClick={() => naarTab('workspaces')}><FolderKanban aria-hidden='true' />{tr(lang, 'Справи', 'Zaken')}</button>
              <button type='button' className='cvn-knop' onClick={() => naarTab('assistant')}><BrainCircuit aria-hidden='true' />{tr(lang, 'Запитати ШІ', 'AI raadplegen')}</button>
              <button type='button' className='cvn-knop' onClick={() => naarTab('capture')}>{tr(lang, 'Швидко зберегти', 'Snel opslaan')}</button>
              <button type='button' className='cvn-knop' onClick={() => naarTab('search')}><Search aria-hidden='true' />{tr(lang, 'Пошук', 'Zoeken')}</button>
              <button type='button' className='cvn-knop is-stil' onClick={openKosh}><Trash2 aria-hidden='true' />{tr(lang, 'Кошик', 'Prullenbak')}</button>
            </div>
          </section>

          {/* Зона 5: Останні й обрані файли */}
          <div className='cvn-overzicht-lijsten'>
            <section id='cvn-ov-recent' className='cvn-blok' aria-label={tr(lang, 'Останні', 'Recent')}>
              <h3><Clock3 aria-hidden='true' />{tr(lang, 'Останні', 'Recent')}
                <button type='button' className='cvn-knop is-klein is-stil' onClick={() => naarTab('recent')}>{tr(lang, 'Усі', 'Alle')}</button>
              </h3>
              {ov.recent.length ? (
                <ul className='cvn-mini-lijst' data-cvn-recent=''>
                  {ov.recent.slice(0, 8).map((b) => {
                    const Icoon = SOORT_ICOON[b.soort];
                    return (
                      <li key={b.id}>
                        <button type='button' onClick={() => openBestand(b)} aria-label={tr(lang, `Відкрити ${b.naam}`, `${b.naam} openen`)}>
                          <Icoon aria-hidden='true' /><span className='cvn-mini-naam'>{b.naam}</span>
                          <span className='cvn-mini-meta'>{geledenTekst(lang, b.bijgewerktOp)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className='cvn-hint'>{tr(lang, 'Ще нічого не відкривали й не змінювали.', 'Nog niets geopend of gewijzigd.')}</p>}
            </section>

            <section id='cvn-ov-favorieten' className='cvn-blok' aria-label={tr(lang, 'Обрані', 'Favorieten')}>
              <h3><Star aria-hidden='true' />{tr(lang, 'Обрані', 'Favorieten')}</h3>
              {ov.favorieten.length ? (
                <ul className='cvn-mini-lijst' data-cvn-favoriet='overzicht'>
                  {ov.favorieten.slice(0, 8).map((b) => {
                    const Icoon = SOORT_ICOON[b.soort];
                    return (
                      <li key={b.id}>
                        <button type='button' onClick={() => openBestand(b)} aria-label={tr(lang, `Відкрити ${b.naam}`, `${b.naam} openen`)}>
                          <Icoon aria-hidden='true' /><span className='cvn-mini-naam'>{b.naam}</span>
                          <span className='cvn-mini-meta'>{bytesTekst(lang, b.bytes)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className='cvn-hint'>{tr(lang, 'Позначайте важливе зірочкою — воно з’явиться тут.', 'Markeer het belangrijke met een ster — het verschijnt hier.')}</p>}
            </section>
          </div>

          {/* Зона 6: Сховище та чесний розподіл за видами даних */}
          <section id='cvn-ov-statistiek' className='cvn-blok' aria-label={tr(lang, 'Сховище', 'Opslag')}>
            <h3>{tr(lang, 'Сховище', 'Opslag')}</h3>
            <div className='cvn-tegels' data-cvn-tegels=''>
              <button type='button' className='cvn-tegel' onClick={() => naarTab('files')} data-cvn-tegel='bestanden'>
                <strong>{ov.stats.aantal}</strong><span>{tr(lang, 'файлів у сховищі', 'bestanden in de opslag')}</span>
              </button>
              <button type='button' className='cvn-tegel' onClick={() => naarTab('files')} data-cvn-tegel='bytes'>
                <strong>{bytesTekst(lang, ov.stats.bytes)}</strong><span>{tr(lang, 'займають на сервері', 'op de server in gebruik')}</span>
              </button>
              <button type='button' className='cvn-tegel' onClick={() => { sessieZet('cvn-favoriet', '1'); naarTab('files'); }} data-cvn-tegel='favorieten'>
                <strong>{ov.favorieten.length}</strong><span>{tr(lang, 'в обраному', 'favorieten')}</span>
              </button>
              <button type='button' className='cvn-tegel' onClick={openKosh} data-cvn-tegel='prullenbak' data-cvn-prullenbak='tegel'>
                <strong>{ov.prullenbak}</strong><span>{tr(lang, 'у кошику (30 днів)', 'in de prullenbak (30 dagen)')}</span>
              </button>
            </div>
            <p className='cvn-hint'>{tr(lang, 'Чесно: сервер не повідомляє ліміт диска, тому показуємо лише факт — скільки зайнято.', 'Eerlijk: de server meldt geen schijfgrens, dus tonen we alleen het feit — wat er in gebruik is.')}</p>
            {soorten.length ? (
              <div className='cvn-soort-balken' data-cvn-soort='balken' role='list' aria-label={tr(lang, 'Розподіл за типами', 'Verdeling per soort')}>
                {soorten.map((x, i) => {
                  const Icoon = SOORT_ICOON[x.s];
                  return (
                    <div key={x.s} className='cvn-balk-rij' role='listitem'>
                      <span className='cvn-balk-naam'><Icoon aria-hidden='true' />{tr(lang, CLOUD_SOORT_LABEL[x.s][0], CLOUD_SOORT_LABEL[x.s][1])}</span>
                      <span className='cvn-balk' aria-hidden='true'><i style={{ width: `${Math.max(2, Math.round((x.bytes / totaalBytes) * 100))}%`, opacity: Math.max(0.35, 1 - i * 0.12) }} /></span>
                      <span className='cvn-balk-cijfer'>{x.aantal} · {bytesTekst(lang, x.bytes)}</span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
