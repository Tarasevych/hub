// AANMELD-001 · Окремий компонент для налаштування ключів OAuth у веб-сховищі та керування мультиобліковими записами
// (винесено окремо від AanbiederCatalogus.tsx, щоб суворі статичні правила каталогу без секретів не порушувалися).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { api } from '../../platform/client';
import { abonneerWeergave, weergaveScopeNu } from '../../gedeelde-voorkeuren';
import { GITHUB_AANMELD_BEREIKEN, type GithubAanmeldBereik } from '../../../shared/profiel-slim-model';
import type { AanbiederKoppelingRij } from '../../../shared/aanmeld-vnext-model';
import type { Lang } from '../../toegangslaag-teksten';

const tr = (lang: Lang, uk: string, nl: string) => (lang === 'nl' ? nl : uk);

type Props = {
  id: string;
  lang: Lang;
  context: Record<string, unknown>;
  beheer: boolean;
  klaar: boolean;
  bron?: string | null;
  clientId?: string;
  tenant?: string;
  heeftSecret?: boolean;
  voorGebruikers?: boolean;
  uitgeschakeldDoorBeheer?: boolean;
  zelftestCode?: string;
  kanBeheer?: boolean;
  koppelingen?: readonly AanbiederKoppelingRij[];
  pauzeActief?: boolean;
  onHerladen: () => Promise<void>;
  onStartUrl: (url: string) => void;
};

type SleutelOntwerp = {
  open: true;
  clientId: string;
  tenant: string;
};

const ontwerpSleutel = (id: string, userScope: string) => `amv-sleutel-ontwerp:${id}:${userScope}`;

const leesOntwerp = (sleutel: string): SleutelOntwerp | null => {
  try {
    if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(sleutel);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { open?: unknown; clientId?: unknown; tenant?: unknown };
    if (!parsed || parsed.open !== true) return null;
    return {
      open: true,
      clientId: typeof parsed.clientId === 'string' ? parsed.clientId : '',
      tenant: typeof parsed.tenant === 'string' ? parsed.tenant : 'common',
    };
  } catch {
    return null;
  }
};

const schrijfOntwerp = (sleutel: string, ontwerp: SleutelOntwerp | null) => {
  try {
    if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return;
    if (!ontwerp) {
      sessionStorage.removeItem(sleutel);
      return;
    }
    // Ніколи не зберігаємо clientSecret чи privateKey — лише несекретні clientId та tenant.
    sessionStorage.setItem(sleutel, JSON.stringify({
      open: true,
      clientId: ontwerp.clientId,
      tenant: ontwerp.tenant,
    }));
  } catch { /* сховище сеансу недоступне */ }
};

const zelftestHintTekst = (lang: Lang, code?: string): string => {
  if (!code) return '';
  switch (code) {
    case 'MS_CLIENT_ONGELDIG':
      return tr(
        lang,
        'Entra відхилив Application (client) ID (AADSTS700016 / unauthorized_client). Перевірте, що вставлено саме Application (client) ID (UUID) з розділу Overview, а не Secret ID чи значення секрету.',
        'Entra heeft de Application (client) ID geweigerd (AADSTS700016 / unauthorized_client). Controleer of u de Application (client) ID (UUID) uit Overview hebt ingevuld en niet het Secret ID of de geheime waarde.',
      );
    case 'MS_SECRET_ONGELDIG':
      return tr(
        lang,
        'Entra відхилив секрет (AADSTS7000215 / AADSTS7000222). Вставте Client Secret Value (значення з символом ~), а не Secret ID, або створіть новий секрет, якщо старий прострочений.',
        'Entra heeft het geheim geweigerd (AADSTS7000215 / AADSTS7000222). Vul de Client Secret Value (de waarde met ~) in, niet het Secret ID, of maak een nieuw geheim aan als het oude verlopen is.',
      );
    case 'MS_REDIRECT_MISMATCH':
      return tr(
        lang,
        'Entra не знайшов адресу повернення (AADSTS50011). Додайте точний Callback URL вище у Authentication → Web → Redirect URIs.',
        'Entra herkende het terugkeeradres niet (AADSTS50011). Voeg de exacte Redirect URI hierboven toe bij Authentication → Web → Redirect URIs.',
      );
    case 'ONBEREIKBAAR':
      return tr(
        lang,
        'login.microsoftonline.com тимчасово не відповів на перевірку токена.',
        'login.microsoftonline.com reageerde tijdelijk niet op de tokencontrole.',
      );
    default:
      return '';
  }
};

export default function AanbiederSleutelFormulier({
  id,
  lang,
  context,
  beheer,
  klaar,
  bron,
  clientId: serverClientId = '',
  tenant: serverTenant = 'common',
  heeftSecret = false,
  voorGebruikers = true,
  uitgeschakeldDoorBeheer = false,
  zelftestCode,
  koppelingen = [],
  pauzeActief = false,
  onHerladen,
  onStartUrl,
}: Props) {
  const [userScope, setUserScope] = useState<string>(() => {
    try { return weergaveScopeNu(); } catch { return 'anon|gebruiker'; }
  });
  const sleutelNaam = ontwerpSleutel(id, userScope);
  const initOntwerp = beheer ? leesOntwerp(sleutelNaam) : null;

  const [open, setOpen] = useState(() => Boolean(initOntwerp?.open));
  const [bezig, setBezig] = useState(false);
  const [bericht, setBericht] = useState('');
  const [gekopieerd, setGekopieerd] = useState(false);
  const [wisBevestig, setWisBevestig] = useState(false);
  const [clientId, setClientId] = useState(() => (initOntwerp ? initOntwerp.clientId : serverClientId));
  const [clientIdVuil, setClientIdVuil] = useState(() => Boolean(initOntwerp));
  const [clientSecret, setClientSecret] = useState('');
  const [tenant, setTenant] = useState(() => (initOntwerp ? initOntwerp.tenant : (serverTenant || 'common')));
  const [tenantVuil, setTenantVuil] = useState(() => Boolean(initOntwerp && id === 'microsoft'));
  const hersteldSleutelRef = useRef('');
  const [teamId, setTeamId] = useState('');
  const [keyId, setKeyId] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [plaatsOpHoofd, setPlaatsOpHoofd] = useState(id === 'github' || id === 'microsoft');
  const [githubBereik, setGithubBereik] = useState<GithubAanmeldBereik>('alleen-aanmelden');

  const isOAuth = id === 'github' || id === 'microsoft' || id === 'apple' || id === 'discord';
  const isAanbiederMetBeleid = isOAuth || id === 'telegram';

  useEffect(() => {
    try {
      return abonneerWeergave(() => {
        const volgende = weergaveScopeNu();
        setUserScope((vorige) => {
          if (vorige !== volgende) {
            schrijfOntwerp(ontwerpSleutel(id, vorige), null);
            setOpen(false);
            setClientSecret('');
            setPrivateKey('');
            setClientIdVuil(false);
            setTenantVuil(false);
          }
          return volgende;
        });
      });
    } catch {
      return undefined;
    }
  }, [id]);

  useEffect(() => {
    if (!beheer) {
      hersteldSleutelRef.current = '';
      setOpen(false);
      setClientSecret('');
      setPrivateKey('');
      setClientId('');
      setTenant('common');
      setClientIdVuil(false);
      setTenantVuil(false);
      return;
    }
    if (hersteldSleutelRef.current !== sleutelNaam) {
      hersteldSleutelRef.current = sleutelNaam;
      const ontwerp = leesOntwerp(sleutelNaam);
      if (ontwerp) {
        setOpen(true);
        setClientId(ontwerp.clientId);
        setClientIdVuil(true);
        if (id === 'microsoft') {
          setTenant(ontwerp.tenant || 'common');
          setTenantVuil(true);
        }
        return;
      }
    }
    if (leesOntwerp(sleutelNaam)) return;
    if (!clientIdVuil) setClientId(serverClientId);
    if (id === 'microsoft' && !tenantVuil) setTenant(serverTenant || 'common');
  }, [beheer, id, sleutelNaam, serverClientId, serverTenant, clientIdVuil, tenantVuil]);

  useEffect(() => {
    if (!beheer || !isOAuth) return;
    if (open) {
      schrijfOntwerp(sleutelNaam, { open: true, clientId, tenant });
    }
  }, [beheer, isOAuth, open, clientId, tenant, sleutelNaam]);

  if (!beheer && !isOAuth && koppelingen.length === 0) return null;

  const callbackAdres = `https://id.tarasevych.com/api/aanmeld/koppel/${id}/terug`;

  const kopieerCallback = async () => {
    try {
      await navigator.clipboard.writeText(callbackAdres);
      setGekopieerd(true);
      window.setTimeout(() => setGekopieerd(false), 2000);
    } catch { /* без буфера */ }
  };

  const wisselOpen = () => {
    setOpen((v) => {
      const volgende = !v;
      if (!volgende) {
        schrijfOntwerp(sleutelNaam, null);
        setClientIdVuil(false);
        setTenantVuil(false);
        setClientId(serverClientId);
        setTenant(serverTenant || 'common');
      } else {
        hersteldSleutelRef.current = sleutelNaam;
        schrijfOntwerp(sleutelNaam, { open: true, clientId, tenant });
      }
      return volgende;
    });
  };

  const sleutelsOpslaan = async (ev: FormEvent) => {
    ev.preventDefault();
    if (bezig || !beheer) return;
    setBezig(true);
    setBericht('');
    schrijfOntwerp(sleutelNaam, { open: true, clientId: clientId.trim(), tenant: tenant.trim() || 'common' });
    try {
      const r = await api.post('/api/owner/aanmeld/vnext/sleutels', {
        ...context,
        id,
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
        ...(id === 'microsoft' ? { tenant: tenant.trim() || 'common' } : {}),
        ...(id === 'apple' ? { teamId: teamId.trim(), keyId: keyId.trim(), privateKey: privateKey.trim() } : {}),
        plaatsOpHoofd,
      });
      const res = r.data as { zelftest?: string; details?: string[] };
      schrijfOntwerp(sleutelNaam, null);
      setClientSecret('');
      setPrivateKey('');
      setClientIdVuil(false);
      setTenantVuil(false);
      setBericht(
        res?.zelftest === 'ok'
          ? tr(lang, 'Ключі збережено в зашифрованому сховищі й самоперевірку пройдено.', 'Sleutels versleuteld opgeslagen en zelftest geslaagd.')
          : tr(lang, `Ключі збережено, але самоперевірка зауважила: ${(res?.details || []).join('; ')}`, `Sleutels opgeslagen, zelftest meldde: ${(res?.details || []).join('; ')}`),
      );
      if (res?.zelftest === 'ok') setOpen(false);
      await onHerladen();
    } catch {
      setBericht(tr(lang, 'Не вдалося зберегти ключі (перевірте підтвердження доступу або формат).', 'Kon sleutels niet opslaan (controleer bevestiging of formaat).'));
    } finally {
      setBezig(false);
    }
  };

  const sleutelsWissen = async () => {
    if (bezig || !beheer) return;
    if (!wisBevestig) {
      setWisBevestig(true);
      return;
    }
    setBezig(true);
    setBericht('');
    try {
      await api.post('/api/owner/aanmeld/vnext/sleutels', {
        ...context,
        id,
        wis: true,
      });
      schrijfOntwerp(sleutelNaam, null);
      setWisBevestig(false);
      setOpen(false);
      setClientId('');
      setClientSecret('');
      setTenant('common');
      setTeamId('');
      setKeyId('');
      setPrivateKey('');
      setClientIdVuil(false);
      setTenantVuil(false);
      setBericht(tr(lang, 'Ключі зі сховища очищено.', 'Sleutels uit de kluis gewist.'));
      await onHerladen();
    } catch {
      setBericht(tr(lang, 'Не вдалося очистити ключі сховища.', 'Kon sleutels uit de kluis niet wissen.'));
    } finally {
      setBezig(false);
    }
  };

  const wisselVoorGebruikers = async (volgende: boolean) => {
    if (bezig || !beheer) return;
    setBezig(true);
    setBericht('');
    try {
      await api.post(`/api/owner/aanmeld/vnext/aanbieders/${encodeURIComponent(id)}/beleid`, {
        ...context,
        voorGebruikers: volgende,
      });
      setBericht(
        volgende
          ? tr(lang, 'Увімкнено для користувачів.', 'Ingeschakeld voor gebruikers.')
          : tr(lang, 'Вимкнено для користувачів (власник усе одно може тестувати вхід і прив’язку).', 'Uitgeschakeld voor gebruikers (eigenaar kan wel blijven testen).'),
      );
      await onHerladen();
    } catch {
      setBericht(tr(lang, 'Не вдалося змінити доступність для користувачів.', 'Kon beschikbaarheid voor gebruikers niet wijzigen.'));
    } finally {
      setBezig(false);
    }
  };

  const nogEenToevoegen = async (bereik?: GithubAanmeldBereik) => {
    if (bezig || pauzeActief) return;
    setBezig(true);
    setBericht('');
    try {
      const r = await api.post('/api/owner/aanmeld/vnext/start', {
        ...context,
        id,
        meervoudig: true,
        ...(bereik ? { bereik } : {}),
      });
      const url = (r.data as { url?: string })?.url;
      if (url) onStartUrl(url);
    } catch {
      setBericht(tr(lang, 'Не вдалося розпочати прив’язку ще одного облікового запису.', 'Kon extra accountkoppeling niet starten.'));
    } finally {
      setBezig(false);
    }
  };

  const ontkoppelEen = async (subject: string) => {
    if (bezig) return;
    setBezig(true);
    setBericht('');
    try {
      await api.post('/api/owner/aanmeld/vnext/ontkoppel', { ...context, id, subject });
      setBericht(tr(lang, 'Прив’язку від’єднано.', 'Koppeling losgemaakt.'));
      await onHerladen();
    } catch {
      setBericht(tr(lang, 'Не можна від’єднати останній спосіб входу.', 'De laatste aanmeldmethode kan niet worden losgemaakt.'));
    } finally {
      setBezig(false);
    }
  };

  const msHint = beheer && id === 'microsoft' ? zelftestHintTekst(lang, zelftestCode) : '';

  return (
    <div className='amv-sleutel-blok' data-amv-sleutelblok={id}>
      {id === 'github' && klaar ? (
        <div className='amv-bereik-keuze' data-amv-github-bereik=''>
          <strong>{tr(lang, 'Обсяг прав при прив’язці GitHub', 'Rechtenkeuze bij GitHub-koppeling')}</strong>
          {(['alleen-aanmelden', 'aanmelden-en-code'] as const).map((optId) => {
            const opt = GITHUB_AANMELD_BEREIKEN[optId];
            return (
              <label key={optId} className='amv-bereik-optie' htmlFor={`amv-gh-bereik-${id}-${optId}`}>
                <input
                  id={`amv-gh-bereik-${id}-${optId}`}
                  type='radio'
                  name={`gh-bereik-${id}`}
                  checked={githubBereik === optId}
                  onChange={() => setGithubBereik(optId)}
                />
                <span>
                  <strong>{lang === 'nl' ? opt.titelNl : opt.titelUk}</strong>
                  <br />
                  <small>{lang === 'nl' ? opt.uitlegNl : opt.uitlegUk}</small>
                </span>
              </label>
            );
          })}
          <button
            type='button'
            className='amv-knop is-klein'
            disabled={bezig || pauzeActief}
            data-amv-nog-een-knop={id}
            onClick={() => void nogEenToevoegen(githubBereik)}
          >
            <Plus aria-hidden='true' />
            {koppelingen.length > 0
              ? tr(lang, 'Додати ще один обліковий запис GitHub', 'Nog een GitHub-account toevoegen')
              : tr(lang, 'Прив’язати GitHub з вибраним обсягом', 'GitHub koppelen met gekozen rechten')}
          </button>
        </div>
      ) : null}

      {koppelingen.length > 0 ? (
        <ul className='amv-koppelingen-lijst' aria-label={tr(lang, 'Прив’язані облікові записи', 'Gekoppelde accounts')}>
          {koppelingen.map((k) => (
            <li key={k.subject} className='amv-koppeling-item' data-amv-koppeling-rij={k.subject}>
              <span>
                <code>{k.label}</code>
                {k.bereik ? (
                  <small className='amv-hint'>
                    {' · '}
                    {k.bereik === 'aanmelden-en-code'
                      ? tr(lang, 'Вхід + код', 'Aanmelden + code')
                      : tr(lang, 'Лише вхід', 'Alleen aanmelden')}
                  </small>
                ) : null}
              </span>
              <button
                type='button'
                className='amv-knop is-klein'
                disabled={bezig}
                aria-label={tr(lang, `Від’єднати ${k.label}`, `${k.label} loskoppelen`)}
                onClick={() => void ontkoppelEen(k.subject)}
              >
                <Trash2 aria-hidden='true' />
                {tr(lang, 'Від’єднати', 'Losmaken')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {klaar && id !== 'github' && isOAuth && koppelingen.length > 0 ? (
        <button
          type='button'
          className='amv-knop is-klein'
          disabled={bezig || pauzeActief}
          data-amv-nog-een-knop={id}
          onClick={() => void nogEenToevoegen()}
        >
          <Plus aria-hidden='true' />
          {tr(lang, `Додати ще один обліковий запис ${id}`, `Nog een ${id}-account toevoegen`)}
        </button>
      ) : null}

      {beheer && isAanbiederMetBeleid ? (
        <label className='amv-bereik-optie' htmlFor={`amv-voor-gebruikers-${id}`} data-amv-voor-gebruikers={id}>
          <input
            id={`amv-voor-gebruikers-${id}`}
            name={`amvVoorGebruikers_${id}`}
            type='checkbox'
            checked={voorGebruikers !== false && !uitgeschakeldDoorBeheer}
            disabled={bezig}
            onChange={(e) => void wisselVoorGebruikers(e.target.checked)}
          />
          <span>
            {tr(
              lang,
              'Дозволити користувачам (вхід і 1-клік прив’язка на id.tarasevych.com)',
              'Inschakelen voor gebruikers (aanmelden en 1-klik koppelen op id.tarasevych.com)',
            )}
          </span>
        </label>
      ) : null}

      {beheer && isOAuth ? (
        <>
          {bron ? (
            <small className='amv-sleutel-bron'>
              {tr(lang, 'Джерело ключів:', 'Sleutelbron:')}{' '}
              {bron === 'kluis'
                ? tr(lang, 'зашифроване веб-сховище', 'versleutelde webkluis')
                : bron === 'gedeeld-github'
                  ? tr(lang, 'спільний OAuth GitHub простору', 'gedeelde GitHub-OAuth van de ruimte')
                  : tr(lang, 'змінні середовища сервера', 'omgevingsvariabelen op de server')}
            </small>
          ) : null}
          {serverClientId ? (
            <small className='amv-sleutel-bron' data-amv-huidig-clientid={id}>
              {id === 'microsoft' ? 'Application (client) ID:' : 'Client ID:'} <code>{serverClientId}</code>
              {id === 'microsoft' && serverTenant ? (
                <>
                  {' · '}
                  {tr(lang, 'Орендар:', 'Tenant:')} <code>{serverTenant}</code>
                </>
              ) : null}
            </small>
          ) : null}
          {msHint ? (
            <small className='amv-hint' role='status' data-amv-ms-hint={zelftestCode}>
              {msHint}
            </small>
          ) : null}
          <button
            type='button'
            className='amv-knop is-klein'
            aria-expanded={open}
            data-amv-sleutel-bewerk={id}
            onClick={wisselOpen}
          >
            <KeyRound aria-hidden='true' />
            {open
              ? tr(lang, 'Згорнути форму ключів', 'Sleutelformulier sluiten')
              : tr(lang, 'Налаштувати ключі OAuth у сховищі', 'OAuth-sleutels in kluis instellen')}
          </button>
          {open ? (
            <form className='amv-sleutel-form' onSubmit={(e) => void sleutelsOpslaan(e)}>
              <div className='amv-sleutel-callback'>
                <span>{tr(lang, 'Callback URL:', 'Terugkeeradres (Redirect URI):')}</span>
                <code>{callbackAdres}</code>
                <button type='button' className='amv-knop is-klein' onClick={() => void kopieerCallback()}>
                  <Copy aria-hidden='true' />
                  {gekopieerd ? tr(lang, 'Скопійовано', 'Gekopieerd') : tr(lang, 'Копіювати', 'Kopiëren')}
                </button>
              </div>
              <label className='amv-sleutel-veld' htmlFor={`amv-client-id-${id}`}>
                <span>
                  {id === 'microsoft'
                    ? tr(lang, 'Application (client) ID (UUID з Microsoft Entra)', 'Application (client) ID (UUID uit Microsoft Entra)')
                    : id === 'apple'
                      ? tr(lang, 'Services ID (Client ID)', 'Services ID (Client ID)')
                      : 'Client ID'}
                </span>
                <input
                  id={`amv-client-id-${id}`}
                  name={`amvClientId_${id}`}
                  type='text'
                  required
                  value={clientId}
                  placeholder={id === 'microsoft' ? '00000000-0000-0000-0000-000000000000' : undefined}
                  onChange={(e) => { setClientIdVuil(true); setClientId(e.target.value); }}
                  autoComplete='off'
                />
                {id === 'microsoft' ? (
                  <small className='amv-hint'>
                    {tr(
                      lang,
                      'Увага: скопіюйте Application (client) ID із розділу Overview у Microsoft Entra — НЕ вставляйте Client Secret або Secret ID.',
                      'Let op: kopieer de Application (client) ID uit Overview in Microsoft Entra — plak GEEN Client Secret of Secret ID.',
                    )}
                  </small>
                ) : null}
              </label>
              {id === 'apple' ? (
                <>
                  <label className='amv-sleutel-veld' htmlFor={`amv-team-id-${id}`}>
                    <span>Team ID</span>
                    <input id={`amv-team-id-${id}`} name={`amvTeamId_${id}`} type='text' required={!heeftSecret} value={teamId} onChange={(e) => setTeamId(e.target.value)} autoComplete='off' />
                  </label>
                  <label className='amv-sleutel-veld' htmlFor={`amv-key-id-${id}`}>
                    <span>Key ID</span>
                    <input id={`amv-key-id-${id}`} name={`amvKeyId_${id}`} type='text' required={!heeftSecret} value={keyId} onChange={(e) => setKeyId(e.target.value)} autoComplete='off' />
                  </label>
                  <label className='amv-sleutel-veld' htmlFor={`amv-private-key-${id}`}>
                    <span>{tr(lang, 'Приватний ключ (.p8 PEM)', 'Privésleutel (.p8 PEM)')}</span>
                    <textarea
                      id={`amv-private-key-${id}`}
                      name={`amvPrivateKey_${id}`}
                      required={!heeftSecret}
                      value={privateKey}
                      onChange={(e) => setPrivateKey(e.target.value)}
                      placeholder={heeftSecret ? tr(lang, 'Збережено — залиште порожнім, щоб зберегти поточний ключ', 'Opgeslagen — laat leeg om de huidige sleutel te behouden') : '-----BEGIN ... KEY-----'}
                    />
                  </label>
                </>
              ) : (
                <label className='amv-sleutel-veld' htmlFor={`amv-client-secret-${id}`}>
                  <span>
                    {id === 'microsoft'
                      ? tr(lang, 'Client Secret Value (значення секрету, НЕ Secret ID)', 'Client Secret Value (geheime waarde, NIET Secret ID)')
                      : 'Client Secret'}
                  </span>
                  <input
                    id={`amv-client-secret-${id}`}
                    name={`amvClientSecret_${id}`}
                    type='password'
                    required={!heeftSecret}
                    value={clientSecret}
                    placeholder={
                      heeftSecret
                        ? tr(lang, 'Збережено — залиште порожнім, щоб не змінювати', 'Opgeslagen — laat leeg om te behouden')
                        : id === 'microsoft'
                          ? tr(lang, 'Вставте Value (містить ~), НЕ Secret ID (UUID)', 'Plak Value (bevat ~), NIET Secret ID (UUID)')
                          : undefined
                    }
                    onChange={(e) => setClientSecret(e.target.value)}
                    autoComplete='new-password'
                  />
                </label>
              )}
              {id === 'microsoft' ? (
                <label className='amv-sleutel-veld' htmlFor={`amv-tenant-${id}`}>
                  <span>{tr(lang, 'Орендар Microsoft (common = особисті + робочі)', 'Microsoft-tenant (common = persoonlijk + werk)')}</span>
                  <input
                    id={`amv-tenant-${id}`}
                    name={`amvTenant_${id}`}
                    type='text'
                    value={tenant}
                    onChange={(e) => { setTenantVuil(true); setTenant(e.target.value); }}
                  />
                </label>
              ) : null}
              <label className='amv-bereik-optie' htmlFor={`amv-plaats-hoofd-${id}`}>
                <input id={`amv-plaats-hoofd-${id}`} name={`amvPlaatsOpHoofd_${id}`} type='checkbox' checked={plaatsOpHoofd} onChange={(e) => setPlaatsOpHoofd(e.target.checked)} />
                <span>{tr(lang, 'Показувати на головному екрані входу поруч із Google і Telegram', 'Tonen op het hoofdaanmeldscherm naast Google en Telegram')}</span>
              </label>
              <div className='amv-slim-acties'>
                <button type='submit' className='amv-knop is-hoofd is-klein' disabled={bezig}>
                  {bezig ? tr(lang, 'Перевіряємо…', 'Controleren…') : tr(lang, 'Зберегти та перевірити контур', 'Opslaan en contour testen')}
                </button>
                {bron === 'kluis' ? (
                  <button
                    type='button'
                    className='amv-knop is-gevaar is-klein'
                    disabled={bezig}
                    data-amv-sleutel-wis={id}
                    onClick={() => void sleutelsWissen()}
                  >
                    <Trash2 aria-hidden='true' />
                    {wisBevestig
                      ? tr(lang, 'Підтвердити очищення ключів', 'Wissen van sleutels bevestigen')
                      : tr(lang, 'Очистити ключі зі сховища', 'Sleutels uit kluis wissen')}
                  </button>
                ) : null}
              </div>
            </form>
          ) : null}
        </>
      ) : null}

      {bericht ? <small className='amv-hint' role='status'>{bericht}</small> : null}
    </div>
  );
}
