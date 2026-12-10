// Модальне вікно порівняння та явного вирішення конфліктів сховища (R2) із обов'язковою .age-резервною копією.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { Venster } from '../platform/vensters';
import { api } from '../platform/client';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import HulpVraag from '../hulp/HulpVraag';
import {
  CONFLICT_KIND_LABELS,
  type ConflictCluster,
  type ConflictCompareResponse,
  type ConflictResolutionAction,
} from '../../shared/kluis-conflicten';
import {
  apiFoutCode,
  bronVariantLabel,
  datumTijdTekst,
  kies,
  kluisFoutTekst,
  tr,
  variantStatusLabel,
  type KluisContext,
  type Lang,
} from './kluis-taal';

export default function KluisConflictModal({
  lang,
  context,
  cluster,
  onSluit,
  onOpgelost,
}: {
  lang: Lang;
  context: KluisContext;
  cluster: ConflictCluster;
  onSluit: () => void;
  onOpgelost: (bijgewerkt?: ConflictCluster) => Promise<void> | void;
}) {
  const kluisVarianten = useMemo(
    () => cluster.variants.filter((v) => v.source !== 'env' && v.source !== 'platform'),
    [cluster.variants],
  );
  const standaardCanoniek = useMemo(() => {
    const huidig =
      kluisVarianten.find((v) => v.isCanonical && !v.deprecated) ??
      kluisVarianten.find((v) => !v.deprecated) ??
      kluisVarianten[0];
    return huidig?.recordId || '';
  }, [kluisVarianten]);

  const [vergelijk, setVergelijk] = useState<ConflictCompareResponse | null>(null);
  const [laden, setLaden] = useState(true);
  const [onthuldTot, setOnthuldTot] = useState<number>(0);
  const [secondenOver, setSecondenOver] = useState<number>(0);
  const [canoniekId, setCanoniekId] = useState<string>(standaardCanoniek);
  const [actie, setActie] = useState<ConflictResolutionAction>('mark_deprecated');
  const [doelIds, setDoelIds] = useState<string[]>(() =>
    kluisVarianten.filter((v) => v.recordId !== standaardCanoniek).map((v) => v.recordId),
  );
  const [reden, setReden] = useState('');
  const [bevestigVerwijderen, setBevestigVerwijderen] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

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

  const laadVergelijking = useCallback(
    async (includeSecrets = false) => {
      setLaden(true);
      setFout('');
      try {
        const res = await api.post('/api/owner/kluis/conflicten/vergelijk', {
          ...stabieleContext,
          clusterKey: cluster.clusterKey,
          includeSecrets,
          ...(includeSecrets ? { confirm: 'REVEAL_SECRET' } : {}),
        });
        const data = res?.data as ConflictCompareResponse | undefined;
        if (data?.ok && Array.isArray(data.variants)) {
          setVergelijk(data);
          if (includeSecrets && data.plaintextReturned) {
            setOnthuldTot(Date.now() + 30_000);
          } else {
            setOnthuldTot(0);
          }
        }
      } catch (e) {
        setFout(kluisFoutTekst(apiFoutCode(e), lang));
      } finally {
        setLaden(false);
      }
    },
    [cluster.clusterKey, lang, stabieleContext],
  );

  useEffect(() => {
    void laadVergelijking(false);
  }, [laadVergelijking]);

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
        setVergelijk((prev) =>
          prev
            ? {
                ...prev,
                plaintextReturned: false,
                variants: prev.variants.map((v) => ({ ...v, revealedValue: undefined })),
              }
            : null,
        );
      }
    };
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [onthuldTot]);

  useEffect(() => {
    if (actie === 'delete_deprecated') {
      setDoelIds(
        kluisVarianten
          .filter((v) => v.deprecated && v.recordId !== canoniekId)
          .map((v) => v.recordId),
      );
    } else {
      setDoelIds(kluisVarianten.filter((v) => v.recordId !== canoniekId).map((v) => v.recordId));
    }
    setBevestigVerwijderen(false);
  }, [actie, canoniekId, kluisVarianten]);

  const wisselDoelId = (id: string) => {
    setDoelIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const losOp = async () => {
    if (bezig || !canoniekId) return;
    if (actie === 'delete_deprecated' && !bevestigVerwijderen) {
      setFout(
        tr(
          lang,
          'Підтвердьте видалення застарілих дублікатів прапорцем нижче.',
          'Bevestig het verwijderen van de verouderde duplicaten met het selectievakje hieronder.',
        ),
      );
      return;
    }
    setBezig(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/kluis/conflicten/oplossen', {
        ...stabieleContext,
        clusterKey: cluster.clusterKey,
        actie,
        canonicalRecordId: canoniekId,
        targetRecordIds: doelIds,
        ...(reden.trim() ? { reason: reden.trim() } : {}),
        ...(actie === 'delete_deprecated' ? { confirmation: 'CONFIRM_ARCHIVE_DELETE' } : {}),
      });
      const backupPad = String(res?.data?.backupPath || '');
      emitCanonicalNotice({
        kind: 'success',
        source: 'kluis.conflict',
        text: backupPad
          ? tr(
              lang,
              `Конфлікт «${kies(lang, cluster.label)}» вирішено. Збережено .age-копію перед зміною.`,
              `Conflict «${kies(lang, cluster.label)}» opgelost. Versleutelde .age-reservekopie aangemaakt.`,
            )
          : tr(
              lang,
              `Конфлікт «${kies(lang, cluster.label)}» вирішено.`,
              `Conflict «${kies(lang, cluster.label)}» opgelost.`,
            ),
        dedupeSeconds: 3,
      });
      await onOpgelost(res?.data?.cluster as ConflictCluster | undefined);
      onSluit();
    } catch (e) {
      const msg = kluisFoutTekst(apiFoutCode(e), lang);
      setFout(msg);
      emitCanonicalNotice({
        kind: 'error',
        source: 'kluis.conflict',
        text: msg,
        dedupeSeconds: 3,
      });
    } finally {
      setBezig(false);
    }
  };

  const soortInfo = cluster.conflictKind ? CONFLICT_KIND_LABELS[cluster.conflictKind] : null;
  const variantenVoorWeergave = vergelijk?.variants ?? cluster.variants;

  return (
    <Venster
      id={`kl-conflict-${cluster.clusterKey}`}
      titel={`${tr(lang, 'Вирішення конфлікту', 'Conflict oplossen')}: ${kies(lang, cluster.label)}`}
      breedte={780}
      lang={lang}
      onSluit={onSluit}
    >
      <div className='kl-sectie' data-kluis-conflict-modal={cluster.clusterKey}>
        <div className='kl-kop-balk'>
          <div className='kl-kop-titel'>
            <h3>{tr(lang, 'Порівняння варіантів у кластері', 'Varianten in het cluster vergelijken')}</h3>
            <HulpVraag
              k='kluis.conflict.oplossen'
              lang={lang}
              meer={[
                ['kluis.conflict.canoniek', 'Канонічний запис', 'Canoniek record'],
                ['kluis.conflict.actie', 'Дія вирішення', 'Oplossingsactie'],
              ]}
            />
          </div>
          <div className='kl-kaart-acties'>
            {soortInfo ? (
              <span className={`kl-badge ${soortInfo.ernst === 'fout' ? 'is-fout' : soortInfo.ernst === 'waarschuwing' ? 'is-warn' : 'is-info'}`}>
                {kies(lang, soortInfo.titel)}
              </span>
            ) : null}
            {vergelijk ? (
              <span className={`kl-badge ${vergelijk.valueMatches ? 'is-ok' : 'is-warn'}`}>
                {vergelijk.valueMatches
                  ? tr(lang, 'Значення однакові', 'Waarden gelijk')
                  : tr(lang, 'Значення відрізняються', 'Waarden verschillen')}
              </span>
            ) : null}
          </div>
        </div>

        {soortInfo ? (
          <p className='kl-melding is-warn' style={{ margin: 0 }}>
            {kies(lang, soortInfo.uitleg)}
          </p>
        ) : null}

        <div className='kl-kaart-acties'>
          <button
            type='button'
            className='kl-knop'
            disabled={laden || bezig}
            onClick={() => void laadVergelijking(!vergelijk?.plaintextReturned)}
            data-kluis-conflict-onthul='true'
          >
            {vergelijk?.plaintextReturned ? <EyeOff aria-hidden='true' size={16} /> : <Eye aria-hidden='true' size={16} />}
            {vergelijk?.plaintextReturned
              ? tr(lang, `Приховати значення (${secondenOver} с)`, `Waarden verbergen (${secondenOver} s)`)
              : tr(lang, 'Показати значення для звірки (30 с)', 'Waarden tonen voor vergelijking (30 s)')}
          </button>
          <button
            type='button'
            className='kl-knop'
            disabled={laden || bezig}
            onClick={() => void laadVergelijking(false)}
          >
            <RefreshCw aria-hidden='true' size={16} />
            {tr(lang, 'Оновити звірку', 'Vergelijking verversen')}
          </button>
        </div>

        {fout ? (
          <p className='kl-melding is-fout' role='alert'>
            {fout}
          </p>
        ) : null}

        <div className='kl-vergelijk-raster'>
          {variantenVoorWeergave.map((v) => {
            const revealedValue = 'revealedValue' in v ? (v as { revealedValue?: string }).revealedValue : undefined;
            return (
              <article
                key={v.recordId}
                className={`kl-vergelijk-kaart${v.recordId === canoniekId ? ' is-canoniek' : ''}`}
                data-kluis-conflict-variant={v.recordId}
              >
                <div className='kl-kop-balk'>
                  <code>{v.keyName}</code>
                  <span className={`kl-badge ${v.deprecated ? 'is-muted' : v.status === 'active' ? 'is-ok' : 'is-fout'}`}>
                    {variantStatusLabel(v.deprecated ? 'deprecated' : v.status, lang)}
                  </span>
                </div>
                <div>
                  <strong>{tr(lang, 'Джерело:', 'Bron:')}</strong> {bronVariantLabel(v.source, lang)}
                </div>
                <div>
                  <strong>{tr(lang, 'Відбиток:', 'Vingerafdruk:')}</strong>{' '}
                  <code>{v.fingerprintShort || '—'}</code>
                </div>
                {v.parsedIdentity ? (
                  <div>
                    <strong>{tr(lang, 'Ідентифікатор:', 'Identiteit:')}</strong>{' '}
                    <code>{v.parsedIdentity}</code>
                  </div>
                ) : null}
                <div>
                  <strong>{tr(lang, 'Оновлено:', 'Bijgewerkt:')}</strong> {datumTijdTekst(v.updatedAt, lang)}
                </div>
                {v.lastEditedBy?.naam || v.lastEditedBy?.email ? (
                  <div>
                    <strong>{tr(lang, 'Змінив:', 'Bewerkt door:')}</strong>{' '}
                    {v.lastEditedBy.naam || v.lastEditedBy.email}
                  </div>
                ) : null}
                {v.formatError ? (
                  <p className='kl-melding is-fout'>
                    <AlertTriangle aria-hidden='true' size={14} /> {kluisFoutTekst(v.formatError, lang)}
                  </p>
                ) : null}
                {revealedValue ? (
                  <div className='kl-onthuld-blok'>
                    <code>{revealedValue}</code>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>

        {kluisVarianten.length > 0 ? (
          <form
            className='kl-bewerk-vorm'
            onSubmit={(e) => {
              e.preventDefault();
              void losOp();
            }}
          >
            <div className='kl-bewerk-velden'>
              <label className='kl-veld'>
                <span>{tr(lang, 'Канонічний (головний) запис', 'Canoniek (primair) record')}</span>
                <select
                  value={canoniekId}
                  onChange={(e) => setCanoniekId(e.target.value)}
                  data-hulp='kluis.conflict.canoniek'
                  disabled={bezig}
                >
                  {kluisVarianten.map((v) => (
                    <option key={v.recordId} value={v.recordId}>
                      {v.keyName} ({bronVariantLabel(v.source, lang)} · #{v.fingerprintShort || '—'})
                    </option>
                  ))}
                </select>
              </label>

              <label className='kl-veld'>
                <span>{tr(lang, 'Дія вирішення', 'Oplossingsactie')}</span>
                <select
                  value={actie}
                  onChange={(e) => setActie(e.target.value as ConflictResolutionAction)}
                  data-hulp='kluis.conflict.actie'
                  disabled={bezig}
                >
                  <option value='mark_deprecated'>
                    {tr(
                      lang,
                      'Зробити обраний канонічним і позначити дублікати застарілими',
                      'Gekozen record canoniek maken en duplicaten als verouderd markeren',
                    )}
                  </option>
                  <option value='merge_meta'>
                    {tr(
                      lang,
                      'Об’єднати метадані в канонічний (+ авто-бекап .age)',
                      'Metadata samenvoegen naar canoniek (+ auto .age-reservekopie)',
                    )}
                  </option>
                  <option value='promote_canonical'>
                    {tr(
                      lang,
                      'Підвищити обраний запис до канонічного без приховування інших',
                      'Gekozen record als canoniek vastleggen zonder andere te verbergen',
                    )}
                  </option>
                  <option value='delete_deprecated'>
                    {tr(
                      lang,
                      'Видалити вже застарілі дублікати (+ авто-бекап .age)',
                      'Reeds verouderde duplicaten verwijderen (+ auto .age-reservekopie)',
                    )}
                  </option>
                </select>
              </label>
            </div>

            <div>
              <strong style={{ fontSize: '0.84rem' }}>
                {tr(lang, 'Інші варіанти у кластері:', 'Overige varianten in dit cluster:')}
              </strong>
              <ul className='kl-varianten-lijst' style={{ marginTop: 6 }}>
                {kluisVarianten
                  .filter((v) => v.recordId !== canoniekId)
                  .map((v) => (
                    <li key={v.recordId} className='kl-variant-rij'>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type='checkbox'
                          checked={doelIds.includes(v.recordId)}
                          onChange={() => wisselDoelId(v.recordId)}
                          data-hulp-vrij='keuze'
                          disabled={bezig || (actie === 'delete_deprecated' && !v.deprecated)}
                        />
                        <span>
                          <code>{v.keyName}</code> · #{v.fingerprintShort || '—'}
                          {v.deprecated ? ` · ${tr(lang, 'уже застарілий', 'reeds verouderd')}` : ''}
                        </span>
                      </label>
                    </li>
                  ))}
              </ul>
            </div>

            <label className='kl-veld'>
              <span>{tr(lang, 'Причина / примітка для журналу аудиту (необов’язково)', 'Reden / toelichting voor auditlog (optioneel)')}</span>
              <input
                type='text'
                value={reden}
                maxLength={240}
                onChange={(e) => setReden(e.target.value)}
                disabled={bezig}
              />
            </label>

            {actie === 'merge_meta' || actie === 'delete_deprecated' ? (
              <p className='kl-melding is-ok' style={{ margin: 0 }}>
                <ShieldCheck aria-hidden='true' size={15} />{' '}
                {tr(
                  lang,
                  'Перед цією дією сервер автоматично створить зашифровану .age-резервну копію. Якщо копіювання не вдасться, дані не зміняться.',
                  'Vóór deze actie maakt de server automatisch een versleutelde .age-reservekopie. Als de back-up mislukt, wordt niets gewijzigd.',
                )}
              </p>
            ) : null}

            {actie === 'delete_deprecated' ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type='checkbox'
                  checked={bevestigVerwijderen}
                  onChange={(e) => setBevestigVerwijderen(e.target.checked)}
                  data-hulp='kluis.conflict.actie'
                  disabled={bezig}
                />
                <span>
                  {tr(
                    lang,
                    'Підтверджую остаточне видалення вибраних застарілих дублікатів після створення .age-копії',
                    'Ik bevestig het definitief verwijderen van de geselecteerde verouderde duplicaten na de .age-reservekopie',
                  )}
                </span>
              </label>
            ) : null}

            <div className='kl-vorm-acties'>
              <button type='button' className='kl-knop' onClick={onSluit} disabled={bezig}>
                {tr(lang, 'Скасувати', 'Annuleren')}
              </button>
              <button
                type='submit'
                className={`kl-knop ${actie === 'delete_deprecated' ? 'is-gevaar' : 'is-primair'}`}
                disabled={bezig || (actie === 'delete_deprecated' && (!bevestigVerwijderen || doelIds.length === 0))}
                data-kluis-conflict-bevestig='true'
              >
                <CheckCircle2 aria-hidden='true' size={16} />
                {tr(lang, 'Застосувати рішення', 'Oplossing toepassen')}
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </Venster>
  );
}
