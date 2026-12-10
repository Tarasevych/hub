// Покрокова довідка (?) для запису сховища або поля майстра з посиланнями на зовнішні консолі налаштування.
import { useId, useState } from 'react';
import { CircleHelp, ExternalLink } from 'lucide-react';
import { tr, type Lang } from './kluis-taal';

export type KluisHulpLink = {
  labelUk: string;
  labelNl: string;
  href: string;
};

export type KluisHulpGids = {
  titelUk: string;
  titelNl: string;
  samenvattingUk: string;
  samenvattingNl: string;
  stappenUk: readonly string[];
  stappenNl: readonly string[];
  links: readonly KluisHulpLink[];
};

const DOEL_GIDSEN: Record<string, KluisHulpGids> = {
  'github-app': {
    titelUk: 'GitHub App: App ID / Client ID та приватний ключ (.pem)',
    titelNl: 'GitHub App: App ID / Client ID en privésleutel (.pem)',
    samenvattingUk:
      'Для підключення через GitHub App потрібен числовий App ID або Client ID вигляду Iv… (НЕ Ov23… від OAuth App!) і файл приватного ключа RSA/PKCS#8 (.pem).',
    samenvattingNl:
      'Voor een GitHub App-koppeling hebt u het numerieke App ID of Client ID van het type Iv… nodig (GEEN Ov23… van een OAuth-app!) en het RSA/PKCS#8-privésleutelbestand (.pem).',
    stappenUk: [
      'Відкрийте GitHub → Settings → Developer settings → GitHub Apps та оберіть ваш застосунок.',
      'У блоці About скопіюйте App ID (цифри) або Client ID (починається з Iv…).',
      'У розділі Private keys натисніть Generate a private key, завантажте .pem-файл і додайте його сюди.',
    ],
    stappenNl: [
      'Open GitHub → Settings → Developer settings → GitHub Apps en kies uw app.',
      'Kopieer bij About het App ID (cijfers) of het Client ID (begint met Iv…).',
      'Klik bij Private keys op Generate a private key, download het .pem-bestand en upload het hier.',
    ],
    links: [
      { labelUk: 'Відкрити GitHub Apps', labelNl: 'GitHub Apps openen', href: 'https://github.com/settings/apps' },
      {
        labelUk: 'Документація автентифікації GitHub App',
        labelNl: 'Documentatie GitHub App-authenticatie',
        href: 'https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app',
      },
    ],
  },
  'github-oauth': {
    titelUk: 'GitHub OAuth App: Client ID (Ov23…) та Client Secret',
    titelNl: 'GitHub OAuth-app: Client ID (Ov23…) en Client Secret',
    samenvattingUk:
      'Використовується для OAuth-авторизації користувача в GitHub. Ідентифікатор OAuth App зазвичай починається з Ov23….',
    samenvattingNl:
      'Gebruikt voor OAuth-aanmelding bij GitHub. Een OAuth-app-ID begint doorgaans met Ov23….',
    stappenUk: [
      'Перейдіть до GitHub → Settings → Developer settings → OAuth Apps.',
      'Скопіюйте Client ID і згенеруйте новий Client Secret.',
      'Перевірте Authorization callback URL відповідно до підказки у Майстрі підключень.',
    ],
    stappenNl: [
      'Ga naar GitHub → Settings → Developer settings → OAuth Apps.',
      'Kopieer de Client ID en genereer een nieuw Client Secret.',
      'Controleer de Authorization callback URL zoals getoond in de Koppelwizard.',
    ],
    links: [
      { labelUk: 'Відкрити GitHub OAuth Apps', labelNl: 'GitHub OAuth Apps openen', href: 'https://github.com/settings/developers' },
    ],
  },
  github: {
    titelUk: 'GitHub Personal Access Token (PAT)',
    titelNl: 'GitHub Personal Access Token (PAT)',
    samenvattingUk:
      'Особистий токен доступу (ghp_… або github_pat_…) для викликів API та сховища інтеграцій.',
    samenvattingNl:
      'Persoonlijke toegangstoken (ghp_… of github_pat_…) voor API-aanroepen en integraties.',
    stappenUk: [
      'Відкрийте GitHub → Settings → Developer settings → Personal access tokens.',
      'Створіть токен лише з мінімально потрібними правами та терміном дії.',
    ],
    stappenNl: [
      'Open GitHub → Settings → Developer settings → Personal access tokens.',
      'Maak een token aan met zo klein mogelijke rechten en een einddatum.',
    ],
    links: [
      { labelUk: 'Токени GitHub (PAT)', labelNl: 'GitHub-tokens (PAT)', href: 'https://github.com/settings/tokens' },
    ],
  },
  google: {
    titelUk: 'Google Auth Platform: OAuth Client ID і Secret',
    titelNl: 'Google Auth Platform: OAuth Client ID en Secret',
    samenvattingUk:
      'Ключі клієнта OAuth для входу через Google, пошти, диска та календаря. Вимагають точного збігу Authorized redirect URI.',
    samenvattingNl:
      'OAuth-clientgegevens voor Google-aanmelding, e-mail, Drive en agenda. Vereisen een exacte Authorized redirect URI.',
    stappenUk: [
      'Відкрийте Google Cloud Console → Google Auth Platform → Clients.',
      'Додайте точну адресу перенаправлення (Authorized redirect URI) із Майстра підключень.',
      'Скопіюйте Client ID (.apps.googleusercontent.com) і Client Secret.',
    ],
    stappenNl: [
      'Open Google Cloud Console → Google Auth Platform → Clients.',
      'Voeg de exacte Authorized redirect URI uit de Koppelwizard toe.',
      'Kopieer Client ID (.apps.googleusercontent.com) en Client Secret.',
    ],
    links: [
      { labelUk: 'Відкрити Google Cloud Clients', labelNl: 'Google Cloud Clients openen', href: 'https://console.cloud.google.com/auth/clients' },
    ],
  },
  microsoft: {
    titelUk: 'Microsoft Entra ID: Application (client) ID і Value секрету',
    titelNl: 'Microsoft Entra ID: Application (client) ID en geheimwaarde',
    samenvattingUk:
      'Для інтеграції Microsoft використовуйте саме Value секрету (не Secret ID!) разом із Application (client) ID.',
    samenvattingNl:
      'Gebruik bij Microsoft altijd de geheime waarde (Value), niet het Secret ID, samen met het Application (client) ID.',
    stappenUk: [
      'Увійдіть до Microsoft Entra Admin Center → App registrations → ваша програма.',
      'Скопіюйте Application (client) ID з Overview.',
      'У Certificates & secrets створіть Client secret і скопіюйте саме стовпець Value.',
    ],
    stappenNl: [
      'Open Microsoft Entra Admin Center → App registrations → uw applicatie.',
      'Kopieer het Application (client) ID uit Overview.',
      'Maak bij Certificates & secrets een client secret en kopieer de kolom Value.',
    ],
    links: [
      {
        labelUk: 'Відкрити Microsoft Entra Apps',
        labelNl: 'Microsoft Entra Apps openen',
        href: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
      },
    ],
  },
  stripe: {
    titelUk: 'Stripe: обмежений ключ API (rk_live_… / rk_test_…)',
    titelNl: 'Stripe: beperkte API-sleutel (rk_live_… / rk_test_…)',
    samenvattingUk:
      'Задля безпеки приймаються лише Restricted keys (rk_…), а не повний секретний ключ sk_live_….',
    samenvattingNl:
      'Uit veiligheid worden alleen Restricted keys (rk_…) geaccepteerd, geen volledige sk_live_-sleutel.',
    stappenUk: [
      'Відкрийте Stripe Dashboard → Developers → API keys → Create restricted key.',
      'Надайте лише мінімально потрібні права читання та вставте ключ сюди.',
    ],
    stappenNl: [
      'Open Stripe Dashboard → Developers → API keys → Create restricted key.',
      'Geef uitsluitend de minimaal benodigde leesrechten en plak de sleutel hier.',
    ],
    links: [
      { labelUk: 'Відкрити Stripe API keys', labelNl: 'Stripe API keys openen', href: 'https://dashboard.stripe.com/apikeys' },
    ],
  },
  telegram: {
    titelUk: 'Telegram Bot Token',
    titelNl: 'Telegram Bot-token',
    samenvattingUk:
      'Токен бота формату 123456:ABC-… видає офіційний бот @BotFather для сповіщень та карток підтвердження.',
    samenvattingNl:
      'Het bottoken (123456:ABC-…) wordt uitgegeven door de officiële @BotFather voor meldingen en bevestigingskaarten.',
    stappenUk: [
      'Відкрийте @BotFather у Telegram і виконайте /newbot або /token.',
      'Скопіюйте отриманий токен і збережіть його у сховищі.',
    ],
    stappenNl: [
      'Open @BotFather in Telegram en gebruik /newbot of /token.',
      'Kopieer het ontvangen token en sla het op in de kluis.',
    ],
    links: [
      { labelUk: 'Документація Telegram Bots', labelNl: 'Documentatie Telegram Bots', href: 'https://core.telegram.org/bots#how-do-i-create-a-bot' },
    ],
  },
  anthropic: {
    titelUk: 'Anthropic (Claude) API Key',
    titelNl: 'Anthropic (Claude) API-sleutel',
    samenvattingUk: 'Ключ API вигляду sk-ant-… для підключення моделей Claude (BYOK).',
    samenvattingNl: 'API-sleutel (sk-ant-…) voor het koppelen van Claude-modellen (BYOK).',
    stappenUk: [
      'Відкрийте Anthropic Console → API Keys → Create Key.',
      'Збережіть ключ у сховищі та за потреби задайте дату завершення дії.',
    ],
    stappenNl: [
      'Open Anthropic Console → API Keys → Create Key.',
      'Sla de sleutel op in de kluis en stel zo nodig een vervaldatum in.',
    ],
    links: [
      { labelUk: 'Anthropic Console', labelNl: 'Anthropic Console', href: 'https://console.anthropic.com/settings/keys' },
    ],
  },
  openai: {
    titelUk: 'OpenAI API Key',
    titelNl: 'OpenAI API-sleutel',
    samenvattingUk: 'Ключ API (sk-…) для інтеграції моделей OpenAI (BYOK).',
    samenvattingNl: 'API-sleutel (sk-…) voor OpenAI-integraties (BYOK).',
    stappenUk: ['Створіть ключ у OpenAI Platform → API keys і вставте його у сховище.'],
    stappenNl: ['Maak een sleutel aan in OpenAI Platform → API keys en sla hem op in de kluis.'],
    links: [
      { labelUk: 'OpenAI API keys', labelNl: 'OpenAI API keys', href: 'https://platform.openai.com/api-keys' },
    ],
  },
  gemini: {
    titelUk: 'Google Gemini API Key',
    titelNl: 'Google Gemini API-sleutel',
    samenvattingUk: 'Ключ Gemini API з Google AI Studio.',
    samenvattingNl: 'Gemini API-sleutel uit Google AI Studio.',
    stappenUk: ['Згенеруйте ключ у Google AI Studio та збережіть його у сховищі.'],
    stappenNl: ['Genereer een sleutel in Google AI Studio en sla deze op in de kluis.'],
    links: [
      { labelUk: 'Google AI Studio', labelNl: 'Google AI Studio', href: 'https://aistudio.google.com/apikey' },
    ],
  },
  cloudflare: {
    titelUk: 'Cloudflare API Token',
    titelNl: 'Cloudflare API-token',
    samenvattingUk: 'Обмежений токен API Cloudflare для тунелю чи DNS.',
    samenvattingNl: 'Beperkt Cloudflare API-token voor tunnel- of DNS-beheer.',
    stappenUk: ['У Cloudflare Profile → API Tokens створіть токен із потрібними зонами та правами.'],
    stappenNl: ['Maak bij Cloudflare Profile → API Tokens een token aan met de vereiste zones.'],
    links: [
      { labelUk: 'Cloudflare API Tokens', labelNl: 'Cloudflare API Tokens', href: 'https://dash.cloudflare.com/profile/api-tokens' },
    ],
  },
  webhook: {
    titelUk: 'Секрет підпису Webhook',
    titelNl: 'Webhook-ondertekeningsgeheim',
    samenvattingUk: 'Секрет HMAC для перевірки автентичності вхідних чи вихідних webhook-запитів.',
    samenvattingNl: 'HMAC-geheim voor het controleren van inkomende of uitgaande webhookverzoeken.',
    stappenUk: [
      'Згенеруйте випадковий секрет або вставте секрет підпису з панелі зовнішнього сервісу.',
      'Переконайтеся, що однаковий секрет вказано по обидва боки.',
    ],
    stappenNl: [
      'Genereer een willekeurig geheim of plak het ondertekeningsgeheim van de externe dienst.',
      'Zorg dat aan beide zijden precies hetzelfde geheim wordt gebruikt.',
    ],
    links: [
      { labelUk: 'Рекомендації щодо Webhook HMAC', labelNl: 'Richtlijnen voor Webhook HMAC', href: 'https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries' },
    ],
  },
};

export function gidsVoorDoel(doel: string): KluisHulpGids {
  const norm = String(doel || '').toLowerCase();
  if (DOEL_GIDSEN[norm]) return DOEL_GIDSEN[norm];
  if (norm.includes('github-app')) return DOEL_GIDSEN['github-app'];
  if (norm.includes('github-oauth')) return DOEL_GIDSEN['github-oauth'];
  if (norm.includes('github')) return DOEL_GIDSEN.github;
  if (norm.includes('google')) return DOEL_GIDSEN.google;
  if (norm.includes('microsoft') || norm.includes('entra')) return DOEL_GIDSEN.microsoft;
  if (norm.includes('stripe')) return DOEL_GIDSEN.stripe;
  if (norm.includes('telegram')) return DOEL_GIDSEN.telegram;
  if (norm.includes('anthropic') || norm.includes('claude')) return DOEL_GIDSEN.anthropic;
  if (norm.includes('openai') || norm.includes('gpt')) return DOEL_GIDSEN.openai;
  if (norm.includes('gemini')) return DOEL_GIDSEN.gemini;
  if (norm.includes('cloudflare')) return DOEL_GIDSEN.cloudflare;
  if (norm.includes('webhook')) return DOEL_GIDSEN.webhook;
  return {
    titelUk: 'Довідка щодо запису сховища',
    titelNl: 'Hulp bij dit kluisrecord',
    samenvattingUk:
      'Значення шифрується алгоритмом AES-256-GCM на сервері перед записом. Використовуйте олівець для редагування без дублікатів.',
    samenvattingNl:
      'De waarde wordt op de server versleuteld met AES-256-GCM voordat deze wordt opgeslagen. Gebruik het potlood om zonder duplicaten te bewerken.',
    stappenUk: [
      'Перевірте призначення ключа та вкажіть зрозумілу назву і строк дії.',
      'Якщо з’явився конфлікт дублікатів — оберіть один канонічний запис у вікні вирішення.',
    ],
    stappenNl: [
      'Controleer het doel van de sleutel en geef een duidelijke naam en eventuele einddatum op.',
      'Als er een duplicaatconflict is, wijs dan één canoniek record aan in het conflictenvenster.',
    ],
    links: [],
  };
}

export default function KluisHulpPopover({
  lang,
  doel,
  gids: eigenGids,
  knopLabel,
}: {
  lang: Lang;
  doel: string;
  gids?: KluisHulpGids;
  knopLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const paneelId = useId();
  const gids = eigenGids ?? gidsVoorDoel(doel);
  const label = knopLabel || tr(lang, 'Довідка та посилання', 'Hulp en documentatie');

  return (
    <span className='kl-hulp-wrap'>
      <span className='kl-actie-wrap'>
        <button
          type='button'
          className='kl-knop is-icoon'
          aria-expanded={open}
          aria-controls={paneelId}
          aria-label={label}
          onClick={() => setOpen((v) => !v)}
          data-kluis-hulp-knop={doel}
        >
          <CircleHelp aria-hidden='true' size={18} />
        </button>
        <span className='kl-tooltip' role='tooltip'>
          {label}
        </span>
      </span>
      {open ? (
        <div id={paneelId} className='kl-hulp-paneel' role='region' aria-label={tr(lang, gids.titelUk, gids.titelNl)}>
          <strong>{tr(lang, gids.titelUk, gids.titelNl)}</strong>
          <p style={{ margin: 0 }}>{tr(lang, gids.samenvattingUk, gids.samenvattingNl)}</p>
          <ol>
            {(lang === 'uk' ? gids.stappenUk : gids.stappenNl).map((stap, i) => (
              <li key={i}>{stap}</li>
            ))}
          </ol>
          {gids.links.length ? (
            <div className='kl-hulp-links'>
              {gids.links.map((lnk) => (
                <a key={lnk.href} href={lnk.href} target='_blank' rel='noopener noreferrer'>
                  {tr(lang, lnk.labelUk, lnk.labelNl)}
                  <ExternalLink aria-hidden='true' size={14} />
                </a>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </span>
  );
}
