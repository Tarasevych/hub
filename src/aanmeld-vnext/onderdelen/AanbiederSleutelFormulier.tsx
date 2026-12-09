// AANMELD-001 · Окремий компонент для налаштування ключів OAuth у веб-сховищі та керування мультиакаунтами
// (винесено окремо від AanbiederCatalogus.tsx, щоб суворі статичні правила каталогу без секретів не порушувалися).
import { useState, type FormEvent } from 'react';
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { api } from '../../platform/client';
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
  koppelingen?: readonly AanbiederKoppelingRij[];
  pauzeActief?: boolean;
  onHerladen: () => Promise<void>;
  onStartUrl: (url: string) => void;
};

export default function AanbiederSleutelFormulier({
  id,
  lang,
  context,
  beheer,
  klaar,
  bron,
  koppelingen = [],
  pauzeActief = false,
  onHerladen,
  onStartUrl,
}: Props) {
  const [open, setOpen] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [bericht, setBericht] = useState('');
  const [gekopieerd, setGekopieerd] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [tenant, setTenant] = useState('common');
  const [teamId, setTeamId] = useState('');
  const [keyId, setKeyId] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [plaatsOpHoofd, setPlaatsOpHoofd] = useState(id === 'github' || id === 'microsoft');
  const [githubBereik, setGithubBereik] = useState<GithubAanmeldBereik>('alleen-aanmelden');

  const isOAuth = id === 'github' || id === 'microsoft' || id === 'apple' || id === 'discord';
  if (!isOAuth && koppelingen.length === 0) return null;

  const callbackAdres = `https://id.tarasevych.com/api/aanmeld/koppel/${id}/terug`;

  const kopieerCallback = async () => {
    try {
      await navigator.clipboard.writeText(callbackAdres);
      setGekopieerd(true);
      window.setTimeout(() => setGekopieerd(false), 2000);
    } catch { /* без буфера */ }
  };

  const sleutelsOpslaan = async (ev: FormEvent) => {
    ev.preventDefault();
    if (bezig) return;
    setBezig(true);
    setBericht('');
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
      setClientSecret('');
      setPrivateKey('');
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

  return (
    <div className='amv-sleutel-blok' data-amv-sleutelblok={id}>
      {id === 'github' && klaar ? (
        <div className='amv-bereik-keuze' data-amv-github-bereik=''>
          <strong>{tr(lang, 'Обсяг прав при прив’язці GitHub', 'Rechtenkeuze bij GitHub-koppeling')}</strong>
          {(['alleen-aanmelden', 'aanmelden-en-code'] as const).map((optId) => {
            const opt = GITHUB_AANMELD_BEREIKEN[optId];
            return (
              <label key={optId} className='amv-bereik-optie'>
                <input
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
              ? tr(lang, 'Додати ще один акаунт GitHub', 'Nog een GitHub-account toevoegen')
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
          {tr(lang, `Додати ще один акаунт ${id}`, `Nog een ${id}-account toevoegen`)}
        </button>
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
          <button
            type='button'
            className='amv-knop is-klein'
            aria-expanded={open}
            data-amv-sleutel-bewerk={id}
            onClick={() => setOpen((v) => !v)}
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
              <label className='amv-sleutel-veld'>
                <span>{id === 'apple' ? tr(lang, 'Services ID (Client ID)', 'Services ID (Client ID)') : 'Client ID'}</span>
                <input type='text' required value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete='off' />
              </label>
              {id === 'apple' ? (
                <>
                  <label className='amv-sleutel-veld'>
                    <span>Team ID</span>
                    <input type='text' required value={teamId} onChange={(e) => setTeamId(e.target.value)} autoComplete='off' />
                  </label>
                  <label className='amv-sleutel-veld'>
                    <span>Key ID</span>
                    <input type='text' required value={keyId} onChange={(e) => setKeyId(e.target.value)} autoComplete='off' />
                  </label>
                  <label className='amv-sleutel-veld'>
                    <span>{tr(lang, 'Приватний ключ (.p8 PEM)', 'Privésleutel (.p8 PEM)')}</span>
                    <textarea required value={privateKey} onChange={(e) => setPrivateKey(e.target.value)} placeholder='-----BEGIN ... KEY-----' />
                  </label>
                </>
              ) : (
                <label className='amv-sleutel-veld'>
                  <span>Client Secret</span>
                  <input type='password' required value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} autoComplete='new-password' />
                </label>
              )}
              {id === 'microsoft' ? (
                <label className='amv-sleutel-veld'>
                  <span>{tr(lang, 'Орендар Microsoft (common = особисті + робочі)', 'Microsoft-tenant (common = persoonlijk + werk)')}</span>
                  <input type='text' value={tenant} onChange={(e) => setTenant(e.target.value)} />
                </label>
              ) : null}
              <label className='amv-bereik-optie'>
                <input type='checkbox' checked={plaatsOpHoofd} onChange={(e) => setPlaatsOpHoofd(e.target.checked)} />
                <span>{tr(lang, 'Показувати на головному екрані входу поруч із Google і Telegram', 'Tonen op het hoofdaanmeldscherm naast Google en Telegram')}</span>
              </label>
              <button type='submit' className='amv-knop is-hoofd is-klein' disabled={bezig}>
                {bezig ? tr(lang, 'Перевіряємо…', 'Controleren…') : tr(lang, 'Зберегти та перевірити контур', 'Opslaan en contour testen')}
              </button>
            </form>
          ) : null}
        </>
      ) : null}

      {bericht ? <small className='amv-hint' role='status'>{bericht}</small> : null}
    </div>
  );
}
