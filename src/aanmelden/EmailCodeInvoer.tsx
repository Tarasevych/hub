// ADR-001 (Етап 3, §3.1, §3.3): адаптивний екран введення 6-значного email-коду (WCAG 2.2 AA).
//   • inputMode="numeric", autoComplete="one-time-code", aria-live="polite", aria-label, :focus-visible, lang="uk"|"nl".
//   • Ідемпотентний запит коду (Idempotency-Key), показ залишку спроб (pogingNummer / maxPogingen), таймер 60 с.
//   • Розгортане вбудоване попередження <details>, якщо поштовий канал ще не готовий (без заглушок і псевдокнопок).
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Mail, LogIn, RefreshCw } from 'lucide-react';
import { cleanRedirectReturnTo } from '../aanmeld-omleiding';
import { sessieDienst } from '../canoniek-navigatie';
import { api } from '../platform/client';
import { ecosystemTabContext } from '../tab-context';
import './email-code-invoer.css';

type Lang = 'uk' | 'nl';
const tr = (lang: Lang, uk: string, nl: string) => (lang === 'nl' ? nl : uk);

export type EmailBevestigingStatus = {
  vlag: boolean;
  klaar: boolean;
  actiefProfiel: string | null;
  voorwaarde: readonly [string, string] | null;
  waarschuwing: string;
};

type Props = {
  lang: Lang;
  remember?: boolean;
  intent?: 'login' | 'replace-tab';
  kanaalStatus?: EmailBevestigingStatus | null;
  onVoltooid?: (data: { returnTo?: string; user?: { id?: string; picture?: string | null } | null }) => void;
};

export default function EmailCodeInvoer({ lang, remember = false, intent = 'login', kanaalStatus, onVoltooid }: Props) {
  const emailId = useId();
  const codeId = useId();
  const statusId = useId();

  const [stap, setStap] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [transactieId, setTransactieId] = useState('');
  const [actieveCodeId, setActieveCodeId] = useState('');
  const [code, setCode] = useState('');
  const [bezig, setBezig] = useState(false);
  const [statusMelding, setStatusMelding] = useState('');
  const [fout, setFout] = useState('');
  const [pogingInfo, setPogingInfo] = useState<{ nr: number; max: number } | null>(null);
  const [wachtSec, setWachtSec] = useState(0);

  useEffect(() => {
    if (wachtSec <= 0) return;
    const t = window.setInterval(() => setWachtSec((s) => (s > 1 ? s - 1 : 0)), 1000);
    return () => window.clearInterval(t);
  }, [wachtSec]);

  const nietKlaar = Boolean(kanaalStatus && !kanaalStatus.klaar);

  async function verstuurCode(e: FormEvent) {
    e.preventDefault();
    if (bezig || !email.trim()) return;
    setBezig(true);
    setFout('');
    setStatusMelding('');
    try {
      let tid = transactieId;
      if (!tid) {
        const tab = ecosystemTabContext();
        const s = (
          await api.post('/api/aanmelden/email-code/start', {
            service: sessieDienst(),
            tab,
            tabContext: tab,
            sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
            returnTo: cleanRedirectReturnTo(),
            locale: lang,
            remember,
            intent,
          })
        ).data as {
          ok?: boolean;
          transactieId?: string;
        };
        tid = String(s.transactieId || '');
        if (!tid) throw new Error('EMAIL_CODE_START_MISLUKT');
        setTransactieId(tid);
      }
      const idemKey = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `idem-${Date.now()}`;
      const r = (
        await api.post(
          '/api/aanmelden/email-code/versturen',
          { email: email.trim(), transactieId: tid, locale: lang, context: 'nieuw_apparaat', idempotencyKey: idemKey },
          { headers: { 'Idempotency-Key': idemKey } },
        )
      ).data as { ok?: boolean; codeId?: string; error?: string; retryAfter?: number };

      if (r.codeId) setActieveCodeId(r.codeId);
      setStap('code');
      setWachtSec(60);
      setStatusMelding(
        tr(
          lang,
          'Якщо ця адреса підтверджена, 6-значний код уже надіслано на пошту та в центр сповіщень (дійсний 10 хвилин).',
          'Als dit adres is bevestigd, is de 6-cijferige code verzonden naar uw e-mail en meldingencentrum (10 minuten geldig).',
        ),
      );
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { error?: string; retryAfter?: number } } })?.response?.data;
      if (data?.retryAfter) setWachtSec(Number(data.retryAfter));
      setFout(
        data?.error === 'EMAIL_CODE_GEBLOKKEERD'
          ? tr(lang, 'Вхід за кодом тимчасово заблоковано через забагато спроб. Спробуйте пізніше або скористайтеся ключем доступу.', 'Aanmelden met e-mailcode is tijdelijk geblokkeerd na te veel pogingen. Probeer later opnieuw of gebruik een toegangssleutel.')
          : tr(lang, 'Не вдалося надіслати код. Перевірте з’єднання й спробуйте ще раз.', 'De code kon niet worden verzonden. Controleer de verbinding en probeer opnieuw.'),
      );
    } finally {
      setBezig(false);
    }
  }

  async function bevestigCode(e: FormEvent) {
    e.preventDefault();
    const schoon = code.replace(/\D/g, '').slice(0, 6);
    if (bezig || schoon.length !== 6) return;
    setBezig(true);
    setFout('');
    try {
      const r = (
        await api.post('/api/aanmelden/email-code/bevestigen', {
          codeId: actieveCodeId,
          code: schoon,
          transactieId,
        })
      ).data as { ok?: boolean; returnTo?: string; user?: { id?: string; picture?: string | null } | null };
      if (r.ok) {
        setStatusMelding(tr(lang, 'Код підтверджено, виконуємо вхід…', 'Code bevestigd, aanmelden…'));
        onVoltooid?.(r);
      }
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { error?: string; pogingNummer?: number; maxPogingen?: number } } })?.response?.data;
      if (typeof data?.pogingNummer === 'number' && typeof data?.maxPogingen === 'number') {
        setPogingInfo({ nr: data.pogingNummer, max: data.maxPogingen });
      }
      setFout(
        data?.error === 'ANDERE_BROWSER'
          ? tr(lang, 'Код потрібно вводити в тому самому браузері, з якого його запросили.', 'Voer de code in dezelfde browser in als waarmee u de code aanvroeg.')
          : data?.error === 'EMAIL_CODE_TE_VEEL_POGINGEN' || data?.error === 'EMAIL_CODE_GEBLOKKEERD'
            ? tr(lang, 'Перевищено кількість спроб (4 з 4). Код відкликано й увімкнено тимчасове блокування.', 'Maximum aantal pogingen bereikt (4 van 4). De code is ingetrokken en tijdelijk geblokkeerd.')
            : tr(lang, 'Хибний або прострочений код. Перевірте 6 цифр і спробуйте ще раз.', 'Ongeldige of verlopen code. Controleer de 6 cijfers en probeer opnieuw.'),
      );
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="mr-email-code-form" lang={lang} role="region" aria-label={tr(lang, 'Вхід за 6-значним кодом електронної пошти', 'Aanmelden met 6-cijferige e-mailcode')}>
      {nietKlaar && (
        <details className="mr-email-code-details" open>
          <summary>{tr(lang, 'Чому вхід за кодом пошти зараз недоступний?', 'Waarom is aanmelden met e-mailcode nu niet beschikbaar?')}</summary>
          <p className="mr-email-code-status">
            {kanaalStatus?.voorwaarde
              ? kanaalStatus.voorwaarde[lang === 'nl' ? 1 : 0]
              : tr(lang, 'Поштовий канал доставки ще не налаштовано або не пройшов пробне надсилання.', 'Het e-mailbezorgingskanaal is nog niet ingesteld of niet getest.')}
          </p>
          <a className="mr-email-code-link" href="/aanmeldmethoden#aanmeldmethoden-email-code">
            {tr(lang, 'Перейти до налаштувань поштового входу', 'Naar instellingen voor aanmelden per e-mail')}
          </a>
        </details>
      )}

      {stap === 'email' ? (
        <form onSubmit={verstuurCode} aria-busy={bezig}>
          <label className="mr-email-code-veld" htmlFor={emailId}>
            <span>{tr(lang, 'Підтверджена електронна пошта', 'Bevestigd e-mailadres')}</span>
            <input
              id={emailId}
              className="mr-email-code-invoer"
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={bezig || nietKlaar}
            />
          </label>
          <button type="submit" className="mr-email-code-knop" disabled={bezig || nietKlaar || !email.trim()}>
            <Mail size={16} aria-hidden="true" />
            {bezig ? tr(lang, 'Надсилаємо код…', 'Code verzenden…') : tr(lang, 'Надіслати 6-значний код', '6-cijferige code verzenden')}
          </button>
        </form>
      ) : (
        <form onSubmit={bevestigCode} aria-busy={bezig}>
          <label className="mr-email-code-veld" htmlFor={codeId}>
            <span>{tr(lang, 'Введіть 6-значний код із листа або центру сповіщень', 'Voer de 6-cijferige code uit de e-mail of het meldingencentrum in')}</span>
            <input
              id={codeId}
              className="mr-email-code-invoer mr-email-code-cijfers"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              aria-label={tr(lang, '6-значний код підтвердження', '6-cijferige bevestigingscode')}
              aria-describedby={statusId}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              disabled={bezig}
              autoFocus
            />
          </label>
          {pogingInfo && (
            <p className="mr-email-code-status">
              {tr(lang, `Спроба ${pogingInfo.nr} з ${pogingInfo.max}`, `Poging ${pogingInfo.nr} van ${pogingInfo.max}`)}
            </p>
          )}
          <button type="submit" className="mr-email-code-knop" disabled={bezig || code.length !== 6}>
            <LogIn size={16} aria-hidden="true" />
            {bezig ? tr(lang, 'Перевіряємо…', 'Controleren…') : tr(lang, 'Підтвердити код і увійти', 'Code bevestigen en aanmelden')}
          </button>
          <button
            type="button"
            className="mr-email-code-knop mr-email-code-knop-sec"
            disabled={bezig || wachtSec > 0}
            onClick={(ev) => void verstuurCode(ev)}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {wachtSec > 0
              ? tr(lang, `Повторити через ${wachtSec} с`, `Opnieuw verzenden over ${wachtSec} s`)
              : tr(lang, 'Надіслати новий код', 'Nieuwe code verzenden')}
          </button>
        </form>
      )}

      <p id={statusId} className="mr-email-code-status" aria-live="polite">
        {statusMelding}
      </p>
      {fout && (
        <p className="mr-email-code-fout" role="alert" aria-live="assertive">
          {fout}
        </p>
      )}
    </div>
  );
}
