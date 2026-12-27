/** Private owner administration, not mounted before Cloud release acceptance.
 * CanonicalChrome supplies the server-registered tabContext; never invent a tab id.
 */
import { useEffect, useState } from 'react';
import '../cloud-vnext/cloud-vnext.css';

type Policy = {
  provider: string;
  allowNewConnections: boolean;
  allowExistingOperations: boolean;
  revision: number;
  updatedBy: string;
};
type Props = { tabContext: string };

const labels: Record<string, string> = {
  'google-drive': 'Google Drive',
  'onedrive-personal': 'OneDrive Personal',
  'onedrive-business': 'OneDrive Business',
  sharepoint: 'SharePoint',
  dropbox: 'Dropbox',
  box: 'Box',
  nextcloud: 'Nextcloud',
  s3: 'Amazon S3',
  'backblaze-b2': 'Backblaze B2',
  pcloud: 'pCloud',
  github: 'GitHub',
};

const isNl = () => typeof document !== 'undefined' && /^nl/i.test(document.documentElement.lang || '');

async function action(path: string, body: unknown) {
  const response = await fetch(`/api/owner/admin/cloud/providers/${path}`, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.code || 'CLOUD_M6_ADMIN_UNAVAILABLE');
  return data;
}

export function CloudBeheerM6({ tabContext }: Props) {
  const [items, setItems] = useState<Policy[]>([]);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [ready, setReady] = useState(false);
  const nl = isNl();
  const t = (uk: string, nlTekst: string) => (nl ? nlTekst : uk);

  const refresh = async () => {
    const x = await action('list', { tabContext });
    if (x.schema !== 'cloud-governance-m6' || !Array.isArray(x.providers)) throw Error('CLOUD_M6_INVALID_RESPONSE');
    setItems(x.providers);
    setReady(true);
  };

  useEffect(() => {
    let active = true;
    void refresh().catch((e) => {
      if (active) setMessage(String(e.message || e));
    });
    return () => {
      active = false;
    };
  }, [tabContext]);

  async function toggle(p: Policy, kind: 'allowNewConnections' | 'allowExistingOperations') {
    const value = !p[kind];
    if (reason.trim().length < 8) {
      setMessage(t('Вкажіть причину зміни (не менше 8 символів).', 'Geef een reden op voor de wijziging (minstens 8 tekens).'));
      return;
    }
    const doelNaam = labels[p.provider] || p.provider;
    const bevestigTekst = nl
      ? `${kind === 'allowNewConnections' ? 'Nieuwe koppelingen' : 'Bestandsbewerkingen'} toestaan voor ${doelNaam}? Bewijs van praktijkcontrole is vereist.`
      : `Дозволити ${kind === 'allowNewConnections' ? 'нові підключення' : 'файлові операції'} для ${doelNaam}? Потрібен доказ живої перевірки.`;
    if (value && !window.confirm(bevestigTekst)) return;
    setBusy(p.provider);
    setMessage('');
    try {
      await action('change', {
        tabContext,
        provider: p.provider,
        expectedRevision: p.revision,
        allowNewConnections: kind === 'allowNewConnections' ? value : p.allowNewConnections,
        allowExistingOperations: kind === 'allowExistingOperations' ? value : p.allowExistingOperations,
        reason: reason.trim(),
      });
      await refresh();
      setMessage(t('Збережено та додано до журналу змін.', 'Opgeslagen en vastgelegd in het wijzigingslogboek.'));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t('Не вдалося зберегти.', 'Opslaan mislukt.'));
      await refresh().catch(() => undefined);
    } finally {
      setBusy('');
    }
  }

  return (
    <section className='tsv-cloud-governance' aria-labelledby='tsv-cloud-gov-title'>
      <header>
        <p className='tsv-cloud-governance__eyebrow'>{t('Адміністрування · Технічний простір', 'Beheer · Technische ruimte')}</p>
        <h2 id='tsv-cloud-gov-title'>{t('Політики хмарних постачальників', 'Beleid voor cloudaanbieders')}</h2>
        <p>
          {t(
            'Постачальники заборонені типово. Підключення працюють лише після підписаних перевірок і дозволу власника.',
            'Aanbieders staan standaard uit. Koppelingen werken pas na ondertekende controles en toestemming van de eigenaar.',
          )}
        </p>
      </header>
      <label>
        {t('Причина зміни політики ', 'Reden van beleidswijziging ')}
        <textarea
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value.slice(0, 500))}
          placeholder={t('Наприклад: результати приймальних перевірок випуску…', 'Bijv. resultaten van acceptatiecontroles voor de uitgave…')}
        />
      </label>
      <div className='tsv-cloud-governance__items'>
        {items.map((p) => (
          <article key={p.provider}>
            <div className='tsv-cloud-governance__top'>
              <strong>{labels[p.provider] || p.provider}</strong>
              <small>{t(`ревізія ${p.revision}`, `revisie ${p.revision}`)}</small>
            </div>
            <div className='tsv-cloud-governance__toggles'>
              <label>
                <input
                  type='checkbox'
                  checked={p.allowNewConnections}
                  disabled={Boolean(busy)}
                  onChange={() => toggle(p, 'allowNewConnections')}
                />{' '}
                {t('Нові підключення', 'Nieuwe koppelingen')}
              </label>
              <label>
                <input
                  type='checkbox'
                  checked={p.allowExistingOperations}
                  disabled={Boolean(busy)}
                  onChange={() => toggle(p, 'allowExistingOperations')}
                />{' '}
                {t('Файлові операції', 'Bestandsbewerkingen')}
              </label>
            </div>
          </article>
        ))}
      </div>
      {!ready && <p>{t('Політики ще не отримано із сервера.', 'Het beleid is nog niet van de server opgehaald.')}</p>}
      <p role='status' aria-live='polite'>
        {message}
      </p>
      <p>
        {t(
          'Відключення облікових записів користувачами залишається можливим, навіть коли операції постачальника заблоковано.',
          'Het ontkoppelen van accounts door gebruikers blijft mogelijk, ook wanneer bewerkingen van de aanbieder zijn geblokkeerd.',
        )}
      </p>
    </section>
  );
}
