// ADR-001 (Етап 3, §3.3, §4.2–4.3): рядок 9-го способу входу (email_code) у наявних налаштуваннях,
// розгортане попередження про конфлікти/готовність та компактний вибір каналів дублювання коду.
import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { api } from '../platform/client';
import type { EmailBevestigingStatus } from './EmailCodeInvoer';
import './email-code-invoer.css';

type Lang = 'uk' | 'nl';
const tr = (lang: Lang, uk: string, nl: string) => (lang === 'nl' ? nl : uk);

type Voorkeuren = {
  siteMeldingen: true;
  telegram: boolean;
  toonCodeInOnderwerp: boolean;
};

type Props = {
  lang: Lang;
  kanaalStatus?: EmailBevestigingStatus | null;
  isLaatsteMethode?: boolean;
  admin?: boolean;
};

export default function EmailCodeKanalenPaneel({ lang, kanaalStatus, isLaatsteMethode = false, admin = false }: Props) {
  const [voork, setVoork] = useState<Voorkeuren>({ siteMeldingen: true, telegram: false, toonCodeInOnderwerp: false });
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');

  useEffect(() => {
    let actief = true;
    void api
      .get('/api/owner/email-bevestiging/voorkeuren')
      .then((r) => {
        const v = (r.data as { voorkeuren?: Voorkeuren })?.voorkeuren;
        if (actief && v) setVoork({ siteMeldingen: true, telegram: v.telegram === true, toonCodeInOnderwerp: v.toonCodeInOnderwerp === true });
      })
      .catch(() => undefined);
    return () => { actief = false; };
  }, []);

  async function wijzig(patch: Partial<Pick<Voorkeuren, 'telegram' | 'toonCodeInOnderwerp'>>) {
    if (bezig) return;
    setBezig(true);
    setMelding('');
    try {
      const r = (await api.post('/api/owner/email-bevestiging/voorkeuren', patch)).data as { voorkeuren?: Voorkeuren };
      if (r.voorkeuren) setVoork({ siteMeldingen: true, telegram: r.voorkeuren.telegram === true, toonCodeInOnderwerp: r.voorkeuren.toonCodeInOnderwerp === true });
      setMelding(tr(lang, 'Збережено на сервері.', 'Op de server opgeslagen.'));
    } catch {
      setMelding(tr(lang, 'Не вдалося зберегти налаштування.', 'Opslaan mislukt.'));
    } finally {
      setBezig(false);
    }
  }

  const klaar = kanaalStatus?.klaar === true;

  return (
    <div className="access-plane-row" id="aanmeldmethoden-email-code" data-email-code-paneel="1" lang={lang}>
      <div className="access-plane-row-ico"><Mail /></div>
      <div className="access-plane-row-body">
        <span className="access-plane-row-title">
          <strong>{tr(lang, 'Одноразовий код на електронну пошту', 'Eenmalige e-mailcode')}</strong>
          <span className={`access-plane-badge tone-${klaar ? 'ok' : 'warn'}`}>
            {klaar ? tr(lang, 'Готовий', 'Gereed') : tr(lang, 'Потребує налаштування', 'Instelling vereist')}
          </span>
        </span>
        <small>
          {klaar
            ? tr(lang, `Активний профіль доставки: ${kanaalStatus?.actiefProfiel || 'netcup_smtp_relay'}`, `Actief bezorgingsprofiel: ${kanaalStatus?.actiefProfiel || 'netcup_smtp_relay'}`)
            : tr(lang, '9-й спосіб входу: працює лише для підтвердженої електронної адреси та перевіреного SMTP-профілю.', '9e aanmeldmethode: werkt alleen voor een bevestigd e-mailadres en een gecontroleerd SMTP-profiel.')}
        </small>

        {!klaar && (
          <details className="mr-email-code-details" data-email-code-conflict="1">
            <summary>{tr(lang, 'Чому вхід за поштовим кодом зараз неактивний?', 'Waarom is aanmelden met e-mailcode nu niet actief?')}</summary>
            <small>
              {kanaalStatus?.voorwaarde
                ? kanaalStatus.voorwaarde[lang === 'nl' ? 1 : 0]
                : tr(lang, 'Потрібно задати серверні ключі EMAIL_CODE_HMAC_PEPPER_V1 / EMAIL_CODE_ENC_KEY_V1, перевірити SMTP-профіль і підтвердити адресу.', 'Stel EMAIL_CODE_HMAC_PEPPER_V1 / EMAIL_CODE_ENC_KEY_V1 in, voltooi een SMTP-proefverzending en bevestig uw adres.')}
            </small>
            {admin && (
              <a className="mr-email-code-link" href="https://admin.tarasevych.com/updates?terug=/aanmeldmethoden#aanmeldmethoden-email-code">
                {tr(lang, 'Відкрити налаштування сервера в адмін-панелі', 'Serverinstellingen openen in het beheerpaneel')}
              </a>
            )}
          </details>
        )}

        {isLaatsteMethode && (
          <details className="access-plane-lockout-uitleg" data-laatste-aanmeld-methode="1">
            <summary>{tr(lang, 'Чому поштовий вхід зараз не можна вимкнути?', 'Waarom kan aanmelden per e-mail nu niet worden uitgeschakeld?')}</summary>
            <small>{tr(lang, 'Це ваш єдиний активний спосіб входу. Спершу додайте ключ доступу або пароль.', 'Dit is uw enige actieve aanmeldmethode. Voeg eerst een toegangssleutel of wachtwoord toe.')}</small>
            <a className="access-plane-button secondary" href="#aanmeldmethoden-sleutels">{tr(lang, 'Додати інший спосіб входу', 'Andere aanmeldmethode toevoegen')}</a>
          </details>
        )}

        <div className="mr-email-kanalen-rij" role="group" aria-label={tr(lang, 'Канали дублювання коду підтвердження', 'Kanalen voor duplicatie van bevestigingscode')}>
          <div className="mr-email-kanaal-optie">
            <div>
              <strong>{tr(lang, 'Панель сповіщень сайту (обов’язково)', 'Meldingencentrum van de site (verplicht)')}</strong>
              <small>{tr(lang, 'Код дублюється в маскованому вигляді (12**89) з тимчасовим показом на 10 с на довіреному пристрої.', 'De code wordt gemaskeerd (12**89) gedupliceerd met 10 s weergave op een vertrouwd apparaat.')}</small>
            </div>
            <span className="access-plane-badge tone-ok">{tr(lang, 'Завжди увімк.', 'Altijd aan')}</span>
          </div>

          <div className="mr-email-kanaal-optie">
            <div>
              <strong>{tr(lang, 'Дублювати код у Telegram', 'Code dupliceren naar Telegram')}</strong>
              <small>{tr(lang, 'Тихе сповіщення (без звуку) у прив’язаний Telegram. Типово вимкнено.', 'Stille melding (zonder geluid) naar gekoppelde Telegram. Standaard uit.')}</small>
            </div>
            <button
              type="button"
              className="mr-email-schakelaar"
              aria-pressed={voork.telegram}
              disabled={bezig}
              onClick={() => void wijzig({ telegram: !voork.telegram })}
            >
              {voork.telegram ? tr(lang, 'Увімк.', 'Aan') : tr(lang, 'Вимк.', 'Uit')}
            </button>
          </div>

          <div className="mr-email-kanaal-optie">
            <div>
              <strong>{tr(lang, 'Показувати код у темі листа', 'Code tonen in het e-mailonderwerp')}</strong>
              <small>{tr(lang, 'Зручніше копіювати зі сповіщення, але код видно на заблокованому екрані та в заголовку Subject. Типово вимкнено.', 'Handiger om te kopiëren, maar zichtbaar op het vergrendelscherm en in de Subject-kop. Standaard uit.')}</small>
            </div>
            <button
              type="button"
              className="mr-email-schakelaar"
              aria-pressed={voork.toonCodeInOnderwerp}
              disabled={bezig}
              onClick={() => void wijzig({ toonCodeInOnderwerp: !voork.toonCodeInOnderwerp })}
            >
              {voork.toonCodeInOnderwerp ? tr(lang, 'Увімк.', 'Aan') : tr(lang, 'Вимк.', 'Uit')}
            </button>
          </div>
        </div>

        {melding && <p className="mr-email-code-status" aria-live="polite">{melding}</p>}
      </div>
    </div>
  );
}
