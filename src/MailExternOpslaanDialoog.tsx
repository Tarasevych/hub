import { api } from './platform/client';
import { Briefcase, ChevronLeft, Cloud, Folder, HardDrive, LoaderCircle, Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import './mail-lezer-verbeteringen.css';

export type MailSaveItem = {
  kind: 'attachment' | 'message';
  messageId: string;
  attachmentId?: string;
  filename: string;
  contentType: string;
};

type Account = { id: string; email: string; displayName: string; accountRole: string; status: string };
type Provider = { id: string; name: string; connectEnabled: boolean; status: string; activeAccountId: string; accounts: Account[]; reasonCode: string };
type Crumb = { id: string; name: string };
type CloudZaakOptie = { id: string; titel: string };
type CloudMapOptie = { id: string; naam: string };
type Props = {
  lang: 'uk' | 'nl';
  context: Record<string, string>;
  mailAccountId: string;
  items: MailSaveItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
};

function b64UrlNaarBytes(b64u: string): Uint8Array {
  const std = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = std.length % 4 === 0 ? '' : '='.repeat(4 - (std.length % 4));
  const bin = atob(std + pad);
  const uit = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) uit[i] = bin.charCodeAt(i);
  return uit;
}

function bytesNaarB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export default function MailExternalSaveDialog({ lang, context, mailAccountId, items, onClose, onSaved }: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const [doelDienst, setDoelDienst] = useState<'eigen' | 'google'>('eigen');
  const [providers, setProviders] = useState<Provider[]>([]);
  const [accountId, setAccountId] = useState('');
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: 'root', name: t('Мій диск', 'Mijn Drive') }]);
  const [folders, setFolders] = useState<Crumb[]>([]);
  const [cloudZaken, setCloudZaken] = useState<CloudZaakOptie[]>([]);
  const [cloudMappen, setCloudMappen] = useState<CloudMapOptie[]>([]);
  const [zaakId, setZaakId] = useState('');
  const [cloudMapId, setCloudMapId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');

  const google = providers.find((item) => item.id === 'google');
  const current = crumbs[crumbs.length - 1];

  const loadFolders = async (id = accountId, parent = current?.id || 'root') => {
    if (!id) return;
    setLoading(true);
    setFailure('');
    try {
      const response = await api.post('/api/owner/mail/google-suite/save-folders', { ...context, driveAccountId: id, parentId: parent });
      setFolders((response.data.folders || []) as Crumb[]);
    } catch {
      setFolders([]);
      setFailure(t('Не вдалося відкрити теки Google Drive.', 'Google Drive-mappen konden niet worden geopend.'));
    }
    setLoading(false);
  };

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [targetsRes, cloudDoelenRes] = await Promise.all([
          api.post('/api/owner/mail/google-suite/save-targets', context).catch(() => ({ data: { providers: [] } })),
          api.post('/api/owner/cloud/vnext/inkomend', { ...context, actie: 'lijst', inclusiefDoelen: true, limiet: 1 }).catch(() => ({ data: {} })),
        ]);
        const next = (targetsRes.data.providers || []) as Provider[];
        const drive = next.find((item) => item.id === 'google');
        const id = drive?.activeAccountId || drive?.accounts[0]?.id || '';
        setProviders(next);
        setAccountId(id);
        const zakenLijst = Array.isArray(cloudDoelenRes.data?.zaken) ? (cloudDoelenRes.data.zaken as CloudZaakOptie[]) : [];
        const mappenLijst = Array.isArray(cloudDoelenRes.data?.mappen) ? (cloudDoelenRes.data.mappen as CloudMapOptie[]) : [];
        setCloudZaken(zakenLijst);
        setCloudMappen(mappenLijst);
        if (id) {
          const foldersResponse = await api.post('/api/owner/mail/google-suite/save-folders', { ...context, driveAccountId: id, parentId: 'root' }).catch(() => ({ data: { folders: [] } }));
          setFolders((foldersResponse.data.folders || []) as Crumb[]);
        }
      } catch {
        setFailure(t('Підключені сховища зараз не вдалося прочитати.', 'Gekoppelde opslag kon nu niet worden gelezen.'));
      }
      setLoading(false);
    })();
  }, []);

  const chooseAccount = async (id: string) => {
    setAccountId(id);
    setCrumbs([{ id: 'root', name: t('Мій диск', 'Mijn Drive') }]);
    await loadFolders(id, 'root');
  };

  const enter = async (folder: Crumb) => {
    const next = [...crumbs, folder];
    setCrumbs(next);
    await loadFolders(accountId, folder.id);
  };

  const back = async () => {
    if (crumbs.length <= 1) return;
    const next = crumbs.slice(0, -1);
    setCrumbs(next);
    await loadFolders(accountId, next[next.length - 1].id);
  };

  const leesMailItemBytes = async (item: MailSaveItem): Promise<{ b64: string; mime: string }> => {
    const delen: Uint8Array[] = [];
    let offset = 0;
    let totaal = 0;
    let gemeldMime = item.kind === 'message' ? 'message/rfc822' : (item.contentType || 'application/octet-stream');
    for (let stap = 0; stap < 128; stap += 1) {
      const res = item.kind === 'message'
        ? await api.post('/api/owner/mail/google-suite/message/raw', { ...context, accountId: mailAccountId, messageId: item.messageId, offset })
        : await api.post('/api/owner/mail/google-suite/attachment', {
            ...context,
            accountId: mailAccountId,
            messageId: item.messageId,
            attachmentId: item.attachmentId || '',
            filename: item.filename,
            contentType: item.contentType,
            offset,
          });
      const d = (res.data || {}) as { data?: string; done?: boolean; nextOffset?: number; contentType?: string };
      if (d.contentType) gemeldMime = d.contentType;
      const stuk = d.data ? b64UrlNaarBytes(d.data) : new Uint8Array(0);
      delen.push(stuk);
      totaal += stuk.length;
      if (d.done || !stuk.length || typeof d.nextOffset !== 'number' || d.nextOffset <= offset) break;
      offset = d.nextOffset;
    }
    const alles = new Uint8Array(totaal);
    let pos = 0;
    for (const deel of delen) {
      alles.set(deel, pos);
      pos += deel.length;
    }
    return { b64: bytesNaarB64(alles), mime: gemeldMime };
  };

  const saveEigenCloud = async () => {
    if (!items.length) return;
    setSaving(true);
    setFailure('');
    try {
      for (const item of items) {
        const { b64, mime } = await leesMailItemBytes(item);
        const bestandsnaam = item.filename || (item.kind === 'message' ? `лист-${item.messageId}.eml` : 'вкладення');
        await api.post('/api/owner/cloud/vnext/inkomend', {
          ...context,
          actie: 'uit-mail',
          naam: bestandsnaam,
          titel: bestandsnaam,
          mime,
          berichtId: item.messageId,
          ...(cloudMapId ? { mapId: cloudMapId } : {}),
          ...(zaakId ? { zaakId } : {}),
          data: b64,
        });
      }
      onSaved(
        t(
          items.length === 1 ? 'Збережено у Mijn Ruimte Cloud (розпізнавання та Вхідні оновлено).' : `Збережено матеріалів у Mijn Ruimte Cloud: ${items.length}.`,
          items.length === 1 ? 'Opgeslagen in Mijn Ruimte Cloud (herkenning en Postvak in bijgewerkt).' : `${items.length} items opgeslagen in Mijn Ruimte Cloud.`,
        ),
      );
      onClose();
    } catch {
      setFailure(t('Не вдалося зберегти у Mijn Ruimte Cloud.', 'Opslaan in Mijn Ruimte Cloud is niet gelukt.'));
    }
    setSaving(false);
  };

  const saveGoogleDrive = async () => {
    if (!accountId || !items.length) return;
    setSaving(true);
    setFailure('');
    try {
      for (const item of items) {
        await api.post('/api/owner/mail/google-suite/save-drive', {
          ...context,
          accountId: mailAccountId,
          driveAccountId: accountId,
          folderId: current?.id || 'root',
          kind: item.kind,
          messageId: item.messageId,
          attachmentId: item.attachmentId || '',
          filename: item.filename,
          contentType: item.contentType,
        });
      }
      onSaved(
        t(
          items.length === 1 ? 'Файл збережено в Google Drive.' : `Збережено файлів: ${items.length}.`,
          items.length === 1 ? 'Bestand opgeslagen in Google Drive.' : `${items.length} bestanden opgeslagen.`,
        ),
      );
      onClose();
    } catch {
      setFailure(t('Не вдалося завершити збереження в Google Drive.', 'Opslaan in Google Drive kon niet worden voltooid.'));
    }
    setSaving(false);
  };

  return (
    <div
      className='mail-save-backdrop'
      role='presentation'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section className='mail-save-dialog' role='dialog' aria-modal='true'>
        <header>
          <div>
            <Cloud />
            <span>
              <small>{t('Зберегти у Хмару або зовнішнє сховище', 'Opslaan in Cloud of externe opslag')}</small>
              <strong>{items.length === 1 ? items[0].filename : t(`${items.length} вкладень`, `${items.length} bijlagen`)}</strong>
            </span>
          </div>
          <button type='button' disabled={saving} onClick={onClose} aria-label={t('Закрити', 'Sluiten')}>
            <X />
          </button>
        </header>

        <div className='mail-save-provider-list' role='tablist' aria-label={t('Ціль збереження', 'Opslagdoel')}>
          <button
            type='button'
            role='tab'
            aria-selected={doelDienst === 'eigen'}
            className={doelDienst === 'eigen' ? 'available' : 'unavailable'}
            onClick={() => { setDoelDienst('eigen'); setFailure(''); }}
          >
            <HardDrive />
            <div>
              <b>Mijn Ruimte Cloud</b>
              <small>{t('Власний простір · авторозпізнавання та Справи', 'Eigen ruimte · herkenning en Zaken')}</small>
            </div>
          </button>
          {providers.map((provider) => (
            <button
              key={provider.id}
              type='button'
              role='tab'
              aria-selected={doelDienst === 'google' && provider.id === 'google'}
              disabled={provider.id !== 'google' || !provider.accounts.length}
              className={provider.id === 'google' && provider.accounts.length ? 'available' : 'unavailable'}
              onClick={() => {
                if (provider.id === 'google' && provider.accounts.length) {
                  setDoelDienst('google');
                  setFailure('');
                }
              }}
            >
              <div>
                <b>{provider.name}</b>
                <small>{provider.accounts.length ? t('Доступно', 'Beschikbaar') : t('Ще не підключено у середовищі', 'Nog niet gekoppeld in de omgeving')}</small>
              </div>
            </button>
          ))}
        </div>

        {doelDienst === 'eigen' ? (
          <>
            <label className='mail-save-account'>
              <span><Briefcase size={15} /> {t('Прив’язати до Справи (не обов’язково)', 'Koppelen aan Zaak (optioneel)')}</span>
              <select value={zaakId} onChange={(e) => setZaakId(e.target.value)}>
                <option value=''>{t('— Лише до Центру вхідних (ШІ запропонує Справу) —', '— Alleen naar Postvak in (AI stelt Zaak voor) —')}</option>
                {cloudZaken.map((z) => (
                  <option key={z.id} value={z.id}>{z.titel}</option>
                ))}
              </select>
            </label>
            <label className='mail-save-account'>
              <span><Folder size={15} /> {t('Папка у Хмарі (не обов’язково)', 'Map in Cloud (optioneel)')}</span>
              <select value={cloudMapId} onChange={(e) => setCloudMapId(e.target.value)}>
                <option value=''>{t('— Корінь простору —', '— Hoofdmap van de ruimte —')}</option>
                {cloudMappen.map((m) => (
                  <option key={m.id} value={m.id}>{m.naam}</option>
                ))}
              </select>
            </label>
            <button type='button' className='mail-save-confirm' disabled={saving || loading} onClick={() => void saveEigenCloud()}>
              {saving ? <LoaderCircle className='spin' /> : <Save />}
              {t('Зберегти у Mijn Ruimte Cloud', 'Opslaan in Mijn Ruimte Cloud')}
            </button>
          </>
        ) : google?.accounts.length ? (
          <>
            <label className='mail-save-account'>
              {t('Обліковий запис Google Drive', 'Google Drive-account')}
              <select value={accountId} onChange={(event) => void chooseAccount(event.target.value)}>
                {google.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.displayName || account.email} · {account.email}
                  </option>
                ))}
              </select>
            </label>
            <nav className='mail-save-crumbs'>
              <button type='button' disabled={crumbs.length <= 1 || loading} onClick={() => void back()}>
                <ChevronLeft />
              </button>
              {crumbs.map((crumb, index) => (
                <span key={`${crumb.id}:${index}`}>{crumb.name}</span>
              ))}
            </nav>
            <div className='mail-save-folders'>
              {loading ? (
                <LoaderCircle className='spin' />
              ) : folders.length ? (
                folders.map((folder) => (
                  <button type='button' key={folder.id} onClick={() => void enter(folder)}>
                    <Folder />
                    <span>{folder.name}</span>
                  </button>
                ))
              ) : (
                <p>{t('У цій теці немає підтек.', 'Deze map heeft geen submappen.')}</p>
              )}
            </div>
            <button type='button' className='mail-save-confirm' disabled={saving || loading} onClick={() => void saveGoogleDrive()}>
              {saving ? <LoaderCircle className='spin' /> : <Save />}
              {t('Зберегти сюди', 'Hier opslaan')}
            </button>
          </>
        ) : (
          <div className='mail-save-empty'>
            <Cloud />
            <strong>{t('Підключеного Google Drive не знайдено.', 'Geen gekoppelde Google Drive gevonden.')}</strong>
          </div>
        )}
        {failure && <div className='mail-save-error'>{failure}</div>}
      </section>
    </div>
  );
}