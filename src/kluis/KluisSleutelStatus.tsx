// Панель прозорості ключів шифрування сервера (R1): активний, резервний (fallback) чи відсутній статус без байтів ключів.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, KeyRound, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../platform/client';
import HulpVraag from '../hulp/HulpVraag';
import type { SleutelStatusAntwoord, SleutelStatusItem } from '../../shared/kluis-sleutel-status';
import { apiFoutCode, kies, kluisFoutTekst, tr, type KluisContext, type Lang } from './kluis-taal';

export default function KluisSleutelStatus({
  lang,
  context,
  standaardOpen = false,
}: {
  lang: Lang;
  context: KluisContext;
  standaardOpen?: boolean;
}) {
  const [data, setData] = useState<SleutelStatusAntwoord | null>(null);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState('');
  const [open, setOpen] = useState(standaardOpen);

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

  const herlaad = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/kluis/sleutel-status', stabieleContext);
      const antwoord = res?.data as SleutelStatusAntwoord | undefined;
      if (!antwoord?.ok || !Array.isArray(antwoord.keys)) {
        throw new Error('SLEUTEL_STATUS_ONGELDIG');
      }
      setData(antwoord);
      if (antwoord.keys.some((k) => k.mode !== 'active')) {
        setOpen(true);
      }
    } catch (e) {
      setFout(kluisFoutTekst(apiFoutCode(e), lang));
    } finally {
      setLaden(false);
    }
  }, [lang, stabieleContext]);

  useEffect(() => {
    void herlaad();
  }, [herlaad]);

  const keys: SleutelStatusItem[] = data?.keys ?? [];
  const actiefAantal = keys.filter((k) => k.mode === 'active').length;
  const fallbackAantal = keys.filter((k) => k.mode === 'fallback').length;
  const ontbreektAantal = keys.filter((k) => k.mode === 'missing').length;

  const kluisStaatLabel = (staat: 'open' | 'dicht' | 'uit' | undefined) => {
    if (staat === 'open') return tr(lang, 'Особистий ключ відкрито', 'Sleutelkluis open');
    if (staat === 'dicht') return tr(lang, 'Особистий ключ заблоковано', 'Sleutelkluis gesloten');
    return tr(lang, 'Особистий ключ не налаштовано', 'Sleutelkluis uit');
  };

  return (
    <section
      className='kl-sleutels-paneel'
      data-kluis-sleutel-status='true'
      aria-label={tr(lang, 'Стан ключів шифрування', 'Status versleutelingssleutels')}
    >
      <div className='kl-kop-balk'>
        <div className='kl-kop-titel'>
          <KeyRound aria-hidden='true' size={18} />
          <h3>{tr(lang, 'Стан ключів шифрування', 'Status versleutelingssleutels')}</h3>
          <HulpVraag k='kluis.sleutel-status' lang={lang} />
        </div>
        <div className='kl-kaart-acties'>
          {!laden && data ? (
            <>
              <span className='kl-badge is-ok'>
                <ShieldCheck aria-hidden='true' size={14} />
                {tr(lang, `Активних: ${actiefAantal}`, `Actief: ${actiefAantal}`)}
              </span>
              {fallbackAantal > 0 ? (
                <span className='kl-badge is-warn'>
                  {tr(lang, `Резерв: ${fallbackAantal}`, `Terugval: ${fallbackAantal}`)}
                </span>
              ) : null}
              {ontbreektAantal > 0 ? (
                <span className='kl-badge is-fout'>
                  <ShieldAlert aria-hidden='true' size={14} />
                  {tr(lang, `Відсутніх: ${ontbreektAantal}`, `Ontbreekt: ${ontbreektAantal}`)}
                </span>
              ) : null}
              <span className='kl-badge is-muted'>{kluisStaatLabel(data.sleutelkluis?.staat)}</span>
            </>
          ) : null}
          <button
            type='button'
            className='kl-knop'
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            data-kluis-sleutels-toggle='true'
          >
            {open ? <ChevronDown aria-hidden='true' size={16} /> : <ChevronRight aria-hidden='true' size={16} />}
            {open ? tr(lang, 'Згорнути', 'Inklappen') : tr(lang, 'Детальніше', 'Details')}
          </button>
          <button
            type='button'
            className='kl-knop is-icoon'
            aria-label={tr(lang, 'Оновити статус ключів', 'Sleutelstatus vernieuwen')}
            onClick={() => void herlaad()}
            disabled={laden}
          >
            <RefreshCw aria-hidden='true' size={16} />
          </button>
        </div>
      </div>

      {fout ? (
        <p className='kl-melding is-fout' role='alert'>
          {fout}
        </p>
      ) : null}

      {laden && !data ? (
        <p style={{ margin: 0, color: 'var(--muted)' }}>
          {tr(lang, 'Перевірка стану серверних ключів…', 'Status van serversleutels controleren…')}
        </p>
      ) : null}

      {open && keys.length > 0 ? (
        <div className='kl-sleutels-raster'>
          {keys.map((item) => {
            const modeClass =
              item.mode === 'active' ? 'is-ok' : item.mode === 'fallback' ? 'is-warn' : 'is-fout';
            const modeLabel =
              item.mode === 'active'
                ? tr(lang, 'Активний', 'Actief')
                : item.mode === 'fallback'
                  ? tr(
                      lang,
                      `Резервний → ${item.fallbackTarget || 'TOTP_ENCRYPTION_KEY_V1'}`,
                      `Terugval → ${item.fallbackTarget || 'TOTP_ENCRYPTION_KEY_V1'}`,
                    )
                  : tr(lang, 'Відсутній', 'Ontbreekt');
            return (
              <article
                key={item.envName}
                className={`kl-sleutel-item is-${item.mode}`}
                data-kluis-sleutel-env={item.envName}
                data-kluis-sleutel-mode={item.mode}
              >
                <div className='kl-kop-balk kl-sleutel-item-kop'>
                  <strong>{kies(lang, item.label)}</strong>
                  <span className={`kl-badge ${modeClass}`}>{modeLabel}</span>
                </div>
                <div className='kl-kaart-meta-rij'>
                  <code>{item.envName}</code>
                  <span>·</span>
                  <span>{item.algorithm}</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--muted)' }}>
                  {kies(lang, item.helpText)}
                </p>
                {item.affectsPurposes.length ? (
                  <small style={{ color: 'var(--muted)' }}>
                    {tr(lang, 'Захищає: ', 'Beschermt: ')}
                    {item.affectsPurposes.join(', ')}
                  </small>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
