// Єдина розгортувана картка запису сховища та кластера дублікатів/конфліктів (R1, R2, R3, R4).
import { lazy, Suspense, useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  GitCompareArrows,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../platform/client';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { verborgenVoorAi } from '../menselijke-actie';
import GeheimInvoer from '../geheim/GeheimInvoer';
import HulpVraag from '../hulp/HulpVraag';
import { VaultMetaRegel, VaultMetaVelden } from '../KluisMeta';
import { DIENSTEN, DOEL_INFO, STAAT_NAAM, VAULT_DOELEN, isVaultDoel } from '../../shared/geheimen';
import { leegMeta, type VaultMeta } from '../../shared/kluis-meta';
import { CONFLICT_KIND_LABELS, type ConflictCluster } from '../../shared/kluis-conflicten';
import KluisActieBalk from './KluisActieBalk';
import {
  KluisDienstLogo,
  apiFoutCode,
  bronVariantLabel,
  datumTijdTekst,
  kies,
  kluisFoutTekst,
  kopieerMetMelding,
  losDienstOp,
  opslagLabel,
  tr,
  type KluisContext,
  type KluisKaartRecord,
  type Lang,
} from './kluis-taal';

const KluisNotitiesLazy = lazy(() => import('./KluisNotities'));

export default function KluisKaart({
  lang,
  context,
  record,
  cluster,
  standaardOpen = false,
  onVernieuw,
  onOpenConflict,
  onVerwijder,
  onNotitieToggle,
  dataAttributen,
}: {
  lang: Lang;
  context: KluisContext;
  record: KluisKaartRecord;
  cluster?: ConflictCluster;
  standaardOpen?: boolean;
  onVernieuw: () => Promise<void> | void;
  onOpenConflict?: (cluster: ConflictCluster) => void;
  onVerwijder?: (record: KluisKaartRecord) => void;
  onNotitieToggle?: boolean;
  dataAttributen?: Record<string, string>;
}) {
  const [open, setOpen] = useState(standaardOpen || Boolean(cluster?.hasConflict));
  const [bewerkOpen, setBewerkOpen] = useState(false);
  const [onthuldWaarde, setOnthuldWaarde] = useState('');
  const [onthuldTot, setOnthuldTot] = useState(0);
  const [secondenOver, setSecondenOver] = useState(0);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const [naamDraft, setNaamDraft] = useState(record.naam);
  const [doelDraft, setDoelDraft] = useState(record.doel || 'other');
  const [gebruiktDoorDraft, setGebruiktDoorDraft] = useState(record.gebruiktDoor || '');
  const [waardeDraft, setWaardeDraft] = useState('');
  const [metaDraft, setMetaDraft] = useState<VaultMeta>(record.meta ?? leegMeta());
  const ctxService = context.service;
  const ctxTabContext = context.tabContext;
  const ctxSourceOrigin = context.sourceOrigin;
  const stabieleContext = useMemo<KluisContext>(
    () => ({
      service: ctxService,
      tabContext: ctxTabContext,
      ...(ctxSourceOrigin ? { sourceOrigin: ctxSourceOrigin } : {}),
    }),
    [ctxService, ctxTabContext, ctxSourceOrigin],
  );
  const meervoudigRegel =
    doelDraft === 'github-app' || doelDraft === 'github-oauth' || doelDraft === 'google' || doelDraft === 'ssh';

  const lichaamId = useId();

  useEffect(() => {
    setNaamDraft(record.naam);
    setDoelDraft(record.doel || 'other');
    setGebruiktDoorDraft(record.gebruiktDoor || '');
    setMetaDraft(record.meta ?? leegMeta());
  }, [record.naam, record.doel, record.gebruiktDoor, record.meta]);

  useEffect(() => {
    if (!onthuldTot) {
      setSecondenOver(0);
      return;
    }
    const tick = () => {
      const rest = Math.max(0, Math.ceil((onthuldTot - Date.now()) / 1000));
      setSecondenOver(rest);
      if (rest <= 0) {
        setOnthuldTot(0);
        setOnthuldWaarde('');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [onthuldTot]);

  useEffect(() => {
    const verbergBijWissel = () => {
      if (document.visibilityState === 'hidden') {
        setOnthuldTot(0);
        setOnthuldWaarde('');
      }
    };
    document.addEventListener('visibilitychange', verbergBijWissel);
    return () => document.removeEventListener('visibilitychange', verbergBijWissel);
  }, []);

  const onthul = async () => {
    if (bezig || !record.onthulbaar || record.bron !== 'vault') return;
    setBezig(true);
    setFout('');
    try {
      const res = await api.post(`/api/owner/api-platform/vault/${encodeURIComponent(record.id)}/reveal`, {
        ...stabieleContext,
        confirm: 'REVEAL_SECRET',
      });
      const val = String(res?.data?.revealedValue || '');
      if (!val) throw new Error('OWNER_VAULT_REVEAL_LEEG');
      setOnthuldWaarde(val);
      setOnthuldTot(Date.now() + Number(res?.data?.ttlSeconds || 30) * 1000);
      setOpen(true);
    } catch (e) {
      const msg = kluisFoutTekst(apiFoutCode(e), lang);
      setFout(msg);
      emitCanonicalNotice({ kind: 'error', source: 'kluis.bewerkt', text: msg, dedupeSeconds: 3 });
    } finally {
      setBezig(false);
    }
  };

  const slaBewerkingOp = async () => {
    if (bezig || record.bron !== 'vault') return;
    setBezig(true);
    setFout('');
    try {
      await api.post(`/api/owner/api-platform/vault/${encodeURIComponent(record.id)}/edit`, {
        ...stabieleContext,
        name: naamDraft.trim(),
        purpose: doelDraft,
        usedBy: gebruiktDoorDraft.trim(),
        ...(waardeDraft ? { value: waardeDraft } : {}),
        meta: metaDraft,
        ...(typeof record.versie === 'number' ? { expectedVersion: record.versie } : {}),
      });
      setWaardeDraft('');
      setBewerkOpen(false);
      emitCanonicalNotice({
        kind: 'success',
        source: 'kluis.bewerkt',
        text: tr(
          lang,
          `Запис «${naamDraft.trim()}» оновлено на місці без дублікатів.`,
          `Record «${naamDraft.trim()}» ter plaatse bijgewerkt zonder duplicaten.`,
        ),
        dedupeSeconds: 3,
      });
      await onVernieuw();
    } catch (e) {
      const msg = kluisFoutTekst(apiFoutCode(e), lang);
      setFout(msg);
      emitCanonicalNotice({ kind: 'error', source: 'kluis.bewerkt', text: msg, dedupeSeconds: 3 });
    } finally {
      setBezig(false);
    }
  };

  const heeftConflict = Boolean(cluster?.hasConflict);
  const conflictInfo = cluster?.conflictKind ? CONFLICT_KIND_LABELS[cluster.conflictKind] : null;
  const staatTekst = record.verouderd
    ? tr(lang, 'Застарілий варіант', 'Verouderde variant')
    : record.staat && STAAT_NAAM[record.staat]
      ? kies(lang, STAAT_NAAM[record.staat])
      : tr(lang, 'Активний', 'Actief');
  const staatClass =
    record.verouderd || record.staat === 'nog-niet'
      ? 'is-muted'
      : record.staat === 'verlopen' || record.staat === 'ontbreekt' || record.staat === 'ingetrokken'
        ? 'is-fout'
        : record.staat === 'bijna'
          ? 'is-warn'
          : 'is-ok';

  const dienstId = losDienstOp({ dienst: record.dienst, doel: record.doel, naam: record.naam });
  const dienstNaam = kies(lang, (DIENSTEN[dienstId] ?? DIENSTEN.overig).naam);
  const doelLabel = isVaultDoel(record.doel)
    ? kies(lang, DOEL_INFO[record.doel].naam)
    : record.gebruiktDoor || record.doel;
  const kaartTitel = cluster
    ? kies(lang, cluster.label)
    : dienstId !== 'overig' && dienstId !== 'site'
      ? dienstNaam
      : doelLabel && doelLabel.toLowerCase() !== record.naam.toLowerCase()
        ? doelLabel
        : record.naam;
  const toonCodeNaastTitel = kaartTitel.trim().toLowerCase() !== record.naam.trim().toLowerCase();

  const notitiesSleutel = cluster?.clusterKey || record.clusterId || record.naam || record.id;
  const toonNotities = onNotitieToggle ?? record.bron === 'vault';

  return (
    <article
      className={`kl-kaart${heeftConflict ? (conflictInfo?.ernst === 'fout' ? ' is-fout' : ' is-conflict') : ''}`}
      data-kluis-kaart={record.id}
      data-kluis-cluster={cluster?.clusterKey || undefined}
      {...dataAttributen}
    >
      <header className='kl-kaart-kop'>
        <div className='kl-kaart-ident'>
          <KluisDienstLogo dienst={record.dienst} doel={record.doel} naam={record.naam} grootte={40} />
          <div className='kl-kaart-tekst'>
            <div className='kl-kaart-naam-rij'>
              {toonCodeNaastTitel ? (
                <>
                  <span className='kl-kaart-naam'>{kaartTitel}</span>
                  <code>{record.naam}</code>
                </>
              ) : (
                <code className='kl-kaart-naam'>{record.naam}</code>
              )}
              <span className={`kl-badge ${staatClass}`}>
                {staatClass === 'is-ok' ? (
                  <ShieldCheck aria-hidden='true' size={13} />
                ) : staatClass === 'is-fout' ? (
                  <ShieldAlert aria-hidden='true' size={13} />
                ) : null}
                {staatTekst}
              </span>
              {heeftConflict && conflictInfo ? (
                <span className={`kl-badge ${conflictInfo.ernst === 'fout' ? 'is-fout' : 'is-warn'}`}>
                  <AlertTriangle aria-hidden='true' size={13} />
                  {kies(lang, conflictInfo.titel)} ({cluster?.variants.length})
                </span>
              ) : null}
            </div>
            <div className='kl-kaart-meta-rij'>
              <span className='kl-badge is-muted'>{opslagLabel(record.opslag, lang)}</span>
              {record.versleutelingSleutel ? (
                <span className={`kl-badge ${record.fallbackSleutel ? 'is-warn' : 'is-muted'}`}>
                  <Lock aria-hidden='true' size={12} />
                  {record.versleutelingSleutel}
                </span>
              ) : null}
              <span>· {doelLabel}</span>
              {record.bijgewerktOp ? (
                <span>
                  · {tr(lang, 'оновлено', 'bijgewerkt')} {datumTijdTekst(record.bijgewerktOp, lang)}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className='kl-kaart-acties'>
          {heeftConflict && cluster && onOpenConflict ? (
            <button
              type='button'
              className='kl-knop is-primair'
              onClick={() => onOpenConflict(cluster)}
              data-kluis-conflict-knop={cluster.clusterKey}
            >
              <GitCompareArrows aria-hidden='true' size={16} />
              {tr(lang, 'Вирішити конфлікт', 'Conflict oplossen')}
            </button>
          ) : null}

          <KluisActieBalk
            lang={lang}
            doel={record.doel}
            naam={record.naam}
            kopieerWaarde={record.naam}
            bewerkbaar={Boolean(record.bewerkbaar && record.bron === 'vault')}
            bewerktOpen={bewerkOpen}
            onBewerk={() => {
              setBewerkOpen((v) => !v);
              setOpen(true);
            }}
            onthulbaar={Boolean(record.onthulbaar && record.bron === 'vault')}
            onthuldWaarde={onthuldWaarde}
            onthuldSeconden={secondenOver}
            onOnthul={() => void onthul()}
            onVerberg={() => {
              setOnthuldTot(0);
              setOnthuldWaarde('');
            }}
            verwijderbaar={Boolean(record.verwijderbaar && onVerwijder)}
            onVerwijder={onVerwijder ? () => onVerwijder(record) : undefined}
            bezig={bezig}
          />

          <button
            type='button'
            className='kl-knop'
            aria-expanded={open}
            aria-controls={lichaamId}
            onClick={() => setOpen((v) => !v)}
            data-kluis-kaart-toggle={record.id}
          >
            {open ? <ChevronDown aria-hidden='true' size={16} /> : <ChevronRight aria-hidden='true' size={16} />}
            {open ? tr(lang, 'Згорнути', 'Inklappen') : tr(lang, 'Розгорнути', 'Uitklappen')}
          </button>
        </div>
      </header>

      {fout ? (
        <p className='kl-melding is-fout' role='alert'>
          {fout}
        </p>
      ) : null}

      {onthuldWaarde ? (
        <div className='kl-onthuld-blok' data-kluis-onthuld={record.id} {...verborgenVoorAi}>
          <div>
            <strong>
              {tr(lang, `Розшифроване значення (${secondenOver} с):`, `Ontsleutelde waarde (${secondenOver} s):`)}
            </strong>{' '}
            <code>{onthuldWaarde}</code>
          </div>
          <div className='kl-kaart-acties'>
            <button
              type='button'
              className='kl-knop'
              onClick={() =>
                void kopieerMetMelding(onthuldWaarde, `значення «${record.naam}»`, `waarde van «${record.naam}»`, lang)
              }
            >
              {tr(lang, 'Копіювати', 'Kopiëren')}
            </button>
            <button
              type='button'
              className='kl-knop'
              onClick={() => {
                setOnthuldTot(0);
                setOnthuldWaarde('');
              }}
            >
              {tr(lang, 'Приховати', 'Verbergen')}
            </button>
          </div>
        </div>
      ) : null}

      {open ? (
        <div id={lichaamId} className='kl-kaart-lichaam'>
          {bewerkOpen && record.bron === 'vault' ? (
            <form
              className='kl-bewerk-vorm'
              data-kluis-bewerk-vorm={record.id}
              onSubmit={(e) => {
                e.preventDefault();
                void slaBewerkingOp();
              }}
            >
              <div className='kl-kop-titel'>
                <h4>{tr(lang, 'Редагувати запис без створення дублікатів', 'Record bewerken zonder duplicaten')}</h4>
                <HulpVraag k='kluis.bewerken' lang={lang} />
              </div>

              <div className='kl-bewerk-velden'>
                <label className='kl-veld'>
                  <span>{tr(lang, 'Назва ключа', 'Sleutelnaam')}</span>
                  <input
                    type='text'
                    value={naamDraft}
                    onChange={(e) => setNaamDraft(e.target.value)}
                    required
                    disabled={bezig}
                  />
                </label>

                <label className='kl-veld'>
                  <span>{tr(lang, 'Призначення', 'Doel')}</span>
                  <select
                    value={doelDraft}
                    onChange={(e) => setDoelDraft(e.target.value)}
                    data-hulp='kluis.bewerken'
                    disabled={bezig}
                  >
                    {VAULT_DOELEN.map((d) => (
                      <option key={d} value={d}>
                        {kies(lang, DOEL_INFO[d].naam)} ({d})
                      </option>
                    ))}
                  </select>
                </label>

                <label className='kl-veld'>
                  <span>{tr(lang, 'Де використовується', 'Gebruikt door')}</span>
                  <input
                    type='text'
                    value={gebruiktDoorDraft}
                    onChange={(e) => setGebruiktDoorDraft(e.target.value)}
                    disabled={bezig}
                  />
                </label>

                <label className='kl-veld'>
                  <span>
                    {tr(
                      lang,
                      'Нове секретне значення (порожнє = лишити поточне)',
                      'Nieuwe geheime waarde (leeg laten = ongewijzigd)',
                    )}
                  </span>
                  <GeheimInvoer
                    lang={lang}
                    autoComplete='new-password'
                    spellCheck={false}
                    rijen={meervoudigRegel ? (doelDraft === 'github-app' || doelDraft === 'ssh' ? 6 : 3) : undefined}
                    max={meervoudigRegel ? 16384 : 8192}
                    soort={doelDraft === 'github-app' || doelDraft === 'ssh' ? 'pem' : 'kluis'}
                    verborgen={meervoudigRegel}
                    value={waardeDraft}
                    onChange={setWaardeDraft}
                    placeholder='••••••••••••'
                    data={{ 'kluis-veld': 'bewerk-waarde' }}
                  />
                </label>
              </div>

              <VaultMetaVelden lang={lang} waarde={metaDraft} onChange={setMetaDraft} />

              <div className='kl-vorm-acties'>
                <button type='button' className='kl-knop' onClick={() => setBewerkOpen(false)} disabled={bezig}>
                  {tr(lang, 'Скасувати', 'Annuleren')}
                </button>
                <button type='submit' className='kl-knop is-primair' disabled={bezig}>
                  {tr(lang, 'Зберегти зміни', 'Wijzigingen opslaan')}
                </button>
              </div>
            </form>
          ) : null}

          <dl className='kl-detail-raster'>
            <div>
              <dt>{tr(lang, 'Назва в сховищі', 'Naam in kluis')}</dt>
              <dd><code>{record.naam}</code></dd>
            </div>
            <div>
              <dt>{tr(lang, 'Призначення', 'Doel')}</dt>
              <dd>{doelLabel}</dd>
            </div>
            <div>
              <dt>{tr(lang, 'Де зберігається', 'Opslaglocatie')}</dt>
              <dd>{opslagLabel(record.opslag, lang)}</dd>
            </div>
            <div>
              <dt>{tr(lang, 'Шифрування та ключ', 'Versleuteling en sleutel')}</dt>
              <dd>
                {record.algoritme || 'AES-256-GCM'} · {record.versleutelingSleutel || 'OWNER_VAULT_ENCRYPTION_KEY_V1'}
              </dd>
            </div>
            <div>
              <dt>{tr(lang, 'Створено / Ротовано', 'Aangemaakt / Geroteerd')}</dt>
              <dd>
                {datumTijdTekst(record.aangemaaktOp, lang)} / {datumTijdTekst(record.geroteerdOp || record.bijgewerktOp, lang)}
              </dd>
            </div>
            <div>
              <dt>{tr(lang, 'Останній редактор', 'Laatste bewerker')}</dt>
              <dd>
                {record.laatstBewerktDoor?.naam ||
                  record.laatstBewerktDoor?.email ||
                  tr(lang, 'Власник простору', 'Eigenaar')}
              </dd>
            </div>
          </dl>

          {record.meta ? <VaultMetaRegel lang={lang} meta={record.meta} /> : null}
          {record.uitleg ? <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.86rem' }}>{record.uitleg}</p> : null}

          {cluster && cluster.variants.length > 0 ? (
            <section aria-label={tr(lang, 'Варіанти у групі', 'Varianten in dit cluster')}>
              <div className='kl-kop-balk' style={{ marginBottom: 8 }}>
                <strong>
                  {tr(lang, `Варіанти у кластері (${cluster.variants.length})`, `Varianten in cluster (${cluster.variants.length})`)}
                </strong>
                {onOpenConflict ? (
                  <button
                    type='button'
                    className='kl-knop'
                    onClick={() => onOpenConflict(cluster)}
                  >
                    <GitCompareArrows aria-hidden='true' size={15} />
                    {tr(lang, 'Порівняти й вирішити', 'Vergelijken en oplossen')}
                  </button>
                ) : null}
              </div>
              <ul className='kl-varianten-lijst'>
                {cluster.variants.map((v) => (
                  <li
                    key={v.recordId}
                    className={`kl-variant-rij${v.isCanonical ? ' is-canoniek' : ''}${v.deprecated ? ' is-deprecated' : ''}`}
                  >
                    <div>
                      <code>{v.keyName}</code> ·{' '}
                      <span className='kl-badge is-muted'>{bronVariantLabel(v.source, lang)}</span>{' '}
                      <span className='kl-badge is-muted'>#{v.fingerprintShort || '—'}</span>
                      {v.isCanonical ? (
                        <span className='kl-badge is-ok' style={{ marginLeft: 6 }}>
                          {tr(lang, 'Канонічний', 'Canoniek')}
                        </span>
                      ) : null}
                      {v.deprecated ? (
                        <span className='kl-badge is-muted' style={{ marginLeft: 6 }}>
                          {tr(lang, 'Застарілий', 'Verouderd')}
                        </span>
                      ) : null}
                      {v.formatError ? (
                        <span className='kl-badge is-fout' style={{ marginLeft: 6 }}>
                          {kluisFoutTekst(v.formatError, lang)}
                        </span>
                      ) : null}
                    </div>
                    <small style={{ color: 'var(--muted)' }}>
                      {datumTijdTekst(v.updatedAt, lang)}
                      {v.lastEditedBy?.naam ? ` · ${v.lastEditedBy.naam}` : ''}
                    </small>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {toonNotities ? (
            <Suspense
              fallback={
                <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.84rem' }}>
                  {tr(lang, 'Завантаження нотаток…', 'Notities laden…')}
                </p>
              }
            >
              <KluisNotitiesLazy
                lang={lang}
                context={stabieleContext}
                recordScope='vault'
                recordKey={notitiesSleutel}
              />
            </Suspense>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
