import { api } from './platform/client';
import {
  Check,
  ChevronLeft,
  Cloud,
  Download,
  Folder,
  FolderPlus,
  HardDrive,
  Laptop,
  LoaderCircle,
  Save,
  Server,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { MailAttachment } from './MailBijlageVoorbeeld';
import KeuzeMenu from './ontwerp/KeuzeMenu';
import {
  bewaarBijlageInServerOpslag,
  downloadBlobLokaal,
  laadBijlageBlobVeilig,
  laadRawMailEmlBlob,
  normaliseerBijlageAccountId,
} from './mail/mail-bijlage-acties';
import './mail/mail-lezer-opstel.css';

export type MailSaveItem = {
  kind: 'attachment' | 'message';
  messageId:string;
  attachmentId?: string;
  filename: string;
  contentType: string;
  sizeBytes?: number;
  accountId?: string;
  cacheAccountId?: string;
};

type Account = {
  id: string;
  email: string;
  displayName: string;
  accountRole: string;
  status: string;
};

type Provider = {
  id: string;
  name: string;
  connectEnabled: boolean;
  status: string;
  activeAccountId: string;
  accounts: Account[];
  reasonCode: string;
};

type IntegratiesInfo = {
  google?: { gekoppeld?: boolean; accounts?: Array<{ id: string; email: string; actief?: boolean; status?: string }> };
  m4?: {
    stagingAan?: boolean;
    aanbieders?: Array<{
      id: string;
      sleutelsAanwezig?: boolean;
      accounts?: Array<{ id: string; label?: string; status?: string }>;
    }>;
  };
  webdav?: {
    koppelingen?: Array<{ id: string; naam?: string; aanbieder?: string; adres?: string }>;
  };
};

type ExternDoelOptie = {
  sleutel: string;
  aanbiederId: string;
  aanbiederNaam: string;
  accountId: string;
  label: string;
  email: string;
  ondersteuntDirectOpslaan: boolean;
  bronSoort: 'google-drive' | 'm4' | 'webdav';
};

type Crumb = { id: string; name: string };
type ServerMap = { id: string; naam: string; ouderId: string | null };

export type MailBijlageOpslaanKiezerProps = {
  lang: 'uk' | 'nl';
  context: Record<string, string>;
  mailAccountId: string;
  items: MailSaveItem[];
  compact?: boolean;
  onDownloadLocal?: () => Promise<void> | void;
  onClose: () => void;
  onSaved: (message: string) => void;
};

type OpslaanDoelTab = 'apparaat' | 'server' | 'extern';

const M4_NAMEN: Record<string, string> = {
  onedrive: 'OneDrive',
  dropbox: 'Dropbox',
  pcloud: 'pCloud',
};

export function MailBijlageOpslaanKiezer({
  lang,
  context,
  mailAccountId,
  items,
  compact = false,
  onDownloadLocal,
  onClose,
  onSaved,
}: MailBijlageOpslaanKiezerProps) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const [actiefTab, setActiefTab] = useState<OpslaanDoelTab>('apparaat');

  // Локальне сховище сервера (Mijn Ruimte)
  const [serverCrumbs, setServerCrumbs] = useState<Crumb[]>([{ id: '', name: t('Корінь сховища', 'Hoofdmap') }]);
  const [serverMappen, setServerMappen] = useState<ServerMap[]>([]);
  const [serverLaden, setServerLaden] = useState(false);
  const [serverGeladen, setServerGeladen] = useState(false);
  const [nieuweMapOpen, setNieuweMapOpen] = useState(false);
  const [nieuweMapNaam, setNieuweMapNaam] = useState('');
  const [nieuweMapBezig, setNieuweMapBezig] = useState(false);

  // Підключені зовнішні диски за акаунтами
  const [providers, setProviders] = useState<Provider[]>([]);
  const [integraties, setIntegraties] = useState<IntegratiesInfo | null>(null);
  const [gekozenExternSleutel, setGekozenExternSleutel] = useState('');
  const [driveCrumbs, setDriveCrumbs] = useState<Crumb[]>([{ id: 'root', name: t('Мій диск', 'Mijn Drive') }]);
  const [driveFolders, setDriveFolders] = useState<Crumb[]>([]);
  const [externLaden, setExternLaden] = useState(false);
  const [externGeladen, setExternGeladen] = useState(false);

  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const huidigeServerMap = serverCrumbs[serverCrumbs.length - 1];
  const huidigeDriveMap = driveCrumbs[driveCrumbs.length - 1];

  const externOpties = useMemo<ExternDoelOptie[]>(() => {
    const out: ExternDoelOptie[] = [];
    const google = providers.find((p) => p.id === 'google');
    for (const acc of google?.accounts || []) {
      out.push({
        sleutel: `google-drive:${acc.id}`,
        aanbiederId: 'google-drive',
        aanbiederNaam: 'Google Drive',
        accountId: acc.id,
        label: acc.displayName || acc.email,
        email: acc.email,
        ondersteuntDirectOpslaan: true,
        bronSoort: 'google-drive',
      });
    }
    if (!out.length && integraties?.google?.accounts?.length) {
      for (const acc of integraties.google.accounts) {
        if (acc.status !== 'connected') continue;
        out.push({
          sleutel: `google-drive:${acc.id}`,
          aanbiederId: 'google-drive',
          aanbiederNaam: 'Google Drive',
          accountId: acc.id,
          label: acc.email,
          email: acc.email,
          ondersteuntDirectOpslaan: true,
          bronSoort: 'google-drive',
        });
      }
    }
    for (const aanb of integraties?.m4?.aanbieders || []) {
      const titel = M4_NAMEN[aanb.id] || aanb.id;
      for (const acc of aanb.accounts || []) {
        if (acc.status && acc.status !== 'connected' && acc.status !== 'actief') continue;
        out.push({
          sleutel: `${aanb.id}:${acc.id}`,
          aanbiederId: aanb.id,
          aanbiederNaam: titel,
          accountId: acc.id,
          label: acc.label || acc.id,
          email: acc.label || acc.id,
          ondersteuntDirectOpslaan: false,
          bronSoort: 'm4',
        });
      }
    }
    for (const w of integraties?.webdav?.koppelingen || []) {
      out.push({
        sleutel: `webdav:${w.id}`,
        aanbiederId: 'webdav',
        aanbiederNaam: w.aanbieder || 'WebDAV',
        accountId: w.id,
        label: w.naam || w.adres || 'WebDAV',
        email: w.adres || '',
        ondersteuntDirectOpslaan: false,
        bronSoort: 'webdav',
      });
    }
    return out;
  }, [providers, integraties]);

  const actieveExtern = useMemo(
    () => externOpties.find((o) => o.sleutel === gekozenExternSleutel) || externOpties[0] || null,
    [externOpties, gekozenExternSleutel],
  );

  const laadServerMappen = async (mapId: string) => {
    setServerLaden(true);
    setFout('');
    try {
      const r = await api.post('/api/owner/cloud/vnext/bestanden', {
        ...context,
        ...(mapId ? { mapId } : {}),
      });
      const d = (r.data || {}) as { mappen?: ServerMap[] };
      const ruwe = Array.isArray(d.mappen) ? d.mappen : [];
      const gefilterd = mapId
        ? ruwe.filter((m) => String(m.ouderId || '') === mapId || ruwe.every((x) => !x.ouderId))
        : ruwe.filter((m) => !m.ouderId);
      setServerMappen(gefilterd);
      setServerGeladen(true);
    } catch {
      setServerMappen([]);
      setFout(t('Не вдалося завантажити перелік тек сховища сервера.', 'Kon de mappen op de serveropslag niet laden.'));
    } finally {
      setServerLaden(false);
    }
  };

  const laadDriveMappen = async (driveAccountId: string, parentId: string) => {
    if (!driveAccountId) return;
    setExternLaden(true);
    setFout('');
    try {
      const r = await api.post('/api/owner/mail/google-suite/save-folders', {
        ...context,
        driveAccountId,
        parentId: parentId || 'root',
      });
      setDriveFolders(((r.data || {}) as { folders?: Crumb[] }).folders || []);
    } catch {
      setDriveFolders([]);
      setFout(t('Не вдалося відкрити теки підключеного диска.', 'De mappen van de gekoppelde schijf konden niet worden geopend.'));
    } finally {
      setExternLaden(false);
    }
  };

  const laadExternDoelen = async () => {
    setExternLaden(true);
    setFout('');
    try {
      const [targetsRes, integRes] = await Promise.allSettled([
        api.post('/api/owner/mail/google-suite/save-targets', context),
        api.post('/api/owner/cloud/vnext/integraties', context),
      ]);
      const nextProviders =
        targetsRes.status === 'fulfilled'
          ? (((targetsRes.value.data || {}) as { providers?: Provider[] }).providers || [])
          : [];
      const nextInteg =
        integRes.status === 'fulfilled'
          ? ((integRes.value.data || null) as IntegratiesInfo | null)
          : null;
      setProviders(nextProviders);
      setIntegraties(nextInteg);
      const google = nextProviders.find((p) => p.id === 'google');
      const eersteGoogleId = google?.activeAccountId || google?.accounts?.[0]?.id || nextInteg?.google?.accounts?.[0]?.id || '';
      if (eersteGoogleId) {
        setGekozenExternSleutel(`google-drive:${eersteGoogleId}`);
        const fr = await api.post('/api/owner/mail/google-suite/save-folders', {
          ...context,
          driveAccountId: eersteGoogleId,
          parentId: 'root',
        });
        setDriveFolders(((fr.data || {}) as { folders?: Crumb[] }).folders || []);
      }
      setExternGeladen(true);
    } catch {
      setFout(t('Підключені диски зараз не вдалося завантажити.', 'Gekoppelde schijven konden niet worden geladen.'));
    } finally {
      setExternLaden(false);
    }
  };

  useEffect(() => {
    if (actiefTab === 'server' && !serverGeladen && !serverLaden) {
      void laadServerMappen('');
    }
    if (actiefTab === 'extern' && !externGeladen && !externLaden) {
      void laadExternDoelen();
    }
  }, [actiefTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const voerLokaalDownloadUit = async () => {
    if (bezig) return;
    setBezig(true);
    setFout('');
    try {
      if (onDownloadLocal && items.length === 1) {
        await onDownloadLocal();
      } else {
        for (const it of items) {
          const aid = normaliseerBijlageAccountId(it.accountId || mailAccountId) || it.accountId || mailAccountId;
          if (it.kind === 'message') {
            const rawBron = await laadRawMailEmlBlob({
              context,
              accountId: aid,
              messageId: it.messageId,
              filename: it.filename,
            });
            downloadBlobLokaal(rawBron.blob, rawBron.filename);
            continue;
          }
          if (!it.attachmentId) continue;
          const att: MailAttachment = {
            providerAttachmentId: it.attachmentId,
            filename: it.filename,
            contentType: it.contentType,
            sizeBytes: it.sizeBytes || 0,
          };
          const bron = await laadBijlageBlobVeilig({
            context,
            accountId: aid,
            cacheAccountId: it.cacheAccountId || aid,
            messageId: it.messageId,
            item: att,
          });
          downloadBlobLokaal(bron.blob, bron.filename);
        }
      }
      onSaved(
        t(
          items.length === 1 ? `Завантажено на пристрій: «${items[0].filename}»` : `Завантажено на пристрій файлів: ${items.length}`,
          items.length === 1 ? `Gedownload naar apparaat: ‘${items[0].filename}’` : `${items.length} bestanden gedownload`,
        ),
      );
      onClose();
    } catch {
      setFout(t('Не вдалося завантажити файл на цей пристрій.', 'Bestand kon niet op dit apparaat worden gedownload.'));
    } finally {
      setBezig(false);
    }
  };

  const maakServerMap = async () => {
    const naam = nieuweMapNaam.trim();
    if (!naam || nieuweMapBezig) return;
    setNieuweMapBezig(true);
    setFout('');
    try {
      const ouderId = huidigeServerMap?.id || null;
      const r = await api.post('/api/owner/cloud/vnext/map', {
        ...context,
        actie: 'nieuw',
        naam,
        ouderId,
      });
      const map = ((r.data || {}) as { map?: ServerMap }).map;
      setNieuweMapNaam('');
      setNieuweMapOpen(false);
      if (map?.id) {
        setServerCrumbs((prev) => [...prev, { id: map.id, name: map.naam }]);
        await laadServerMappen(map.id);
      } else {
        await laadServerMappen(ouderId || '');
      }
    } catch {
      setFout(t('Не вдалося створити нову теку на сервері.', 'Kon geen nieuwe map op de server aanmaken.'));
    } finally {
      setNieuweMapBezig(false);
    }
  };

  const bewaarOpServer = async () => {
    if (bezig || !items.length) return;
    setBezig(true);
    setFout('');
    const doelMapId = huidigeServerMap?.id || null;
    const doelMapNaam = huidigeServerMap?.name || t('Корінь сховища', 'Hoofdmap');
    try {
      let count = 0;
      for (const it of items) {
        const aid = normaliseerBijlageAccountId(it.accountId || mailAccountId) || it.accountId || mailAccountId;
        if (it.kind === 'message') {
          const rawBron = await laadRawMailEmlBlob({
            context,
            accountId: aid,
            messageId: it.messageId,
            filename: it.filename,
          });
          await bewaarBijlageInServerOpslag({
            context,
            accountId: aid,
            cacheAccountId: it.cacheAccountId || aid,
            messageId: it.messageId,
            item: {
              providerAttachmentId: `eml-${it.messageId}`,
              filename: it.filename,
              contentType: 'message/rfc822',
              sizeBytes: rawBron.sizeBytes,
            },
            mapId: doelMapId,
            overrideSource: {
              blob: rawBron.blob,
              contentType: 'message/rfc822',
              filename: it.filename,
            },
          });
          count += 1;
          continue;
        }
        if (!it.attachmentId) continue;
        await bewaarBijlageInServerOpslag({
          context,
          accountId: aid,
          cacheAccountId: it.cacheAccountId || aid,
          messageId: it.messageId,
          item: {
            providerAttachmentId: it.attachmentId,
            filename: it.filename,
            contentType: it.contentType,
            sizeBytes: it.sizeBytes || 0,
          },
          mapId: doelMapId,
        });
        count += 1;
      }
      if (!count) {
        throw new Error('NO_ATTACHMENTS');
      }
      onSaved(
        t(
          count === 1
            ? `Збережено на сервер у теку «${doelMapNaam}»: ${items[0].filename}`
            : `Збережено на сервер (${count} файлів) у теку «${doelMapNaam}».`,
          count === 1
            ? `Opgeslagen op de server in ‘${doelMapNaam}’: ${items[0].filename}`
            : `${count} bestanden opgeslagen op de server in ‘${doelMapNaam}’.`,
        ),
      );
      onClose();
    } catch {
      setFout(t('Не вдалося зберегти файл у сховище сервера.', 'Kon het bestand niet opslaan in de serveropslag.'));
    } finally {
      setBezig(false);
    }
  };

  const bewaarOpExtern = async () => {
    if (bezig || !items.length || !actieveExtern) return;
    if (!actieveExtern.ondersteuntDirectOpslaan) {
      setFout(
        t(
          `Для акаунта ${actieveExtern.aanbiederNaam} (${actieveExtern.label}) прямий запис із пошти ще готується — збережіть у сховище сервера або Google Drive.`,
          `Direct opslaan vanuit mail naar ${actieveExtern.aanbiederNaam} (${actieveExtern.label}) wordt nog voorbereid — gebruik de serveropslag of Google Drive.`,
        ),
      );
      return;
    }
    setBezig(true);
    setFout('');
    const mapNaam = huidigeDriveMap?.name || t('Мій диск', 'Mijn Drive');
    try {
      for (const item of items) {
        const aid = normaliseerBijlageAccountId(item.accountId || mailAccountId) || item.accountId || mailAccountId;
        await api.post('/api/owner/mail/google-suite/save-drive', {
          ...context,
          accountId: aid,
          driveAccountId: actieveExtern.accountId,
          folderId: huidigeDriveMap?.id || 'root',
          kind: item.kind,
          messageId: item.messageId,
          attachmentId: item.attachmentId || '',
          filename: item.filename,
          contentType: item.contentType,
        });
      }
      onSaved(
        t(
          items.length === 1
            ? `Збережено у ${actieveExtern.aanbiederNaam} (${actieveExtern.email}) → «${mapNaam}»`
            : `Збережено у ${actieveExtern.aanbiederNaam} (${items.length} файлів) → «${mapNaam}»`,
          items.length === 1
            ? `Opgeslagen in ${actieveExtern.aanbiederNaam} (${actieveExtern.email}) → ‘${mapNaam}’`
            : `${items.length} bestanden opgeslagen in ${actieveExtern.aanbiederNaam} → ‘${mapNaam}’`,
        ),
      );
      onClose();
    } catch {
      setFout(t('Не вдалося зберегти на вибраний диск.', 'Opslaan op de gekozen schijf is mislukt.'));
    } finally {
      setBezig(false);
    }
  };

  return (
    <div
      className={compact ? 'mail-opslaan-kiezer is-compact' : 'mail-opslaan-kiezer'}
      data-mail-opslaan-kiezer="1"
    >
      <div className="mail-opslaan-tabs" role="tablist" aria-label={t('Куди зберегти', 'Waar opslaan')}>
        <button
          type="button"
          role="tab"
          aria-selected={actiefTab === 'apparaat'}
          data-opslaan-tab="apparaat"
          className={actiefTab === 'apparaat' ? 'mail-opslaan-tab is-actief' : 'mail-opslaan-tab'}
          onClick={() => setActiefTab('apparaat')}
        >
          <Laptop size={13} aria-hidden="true" />
          <span>{t('Цей пристрій', 'Dit apparaat')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={actiefTab === 'server'}
          data-opslaan-tab="server"
          className={actiefTab === 'server' ? 'mail-opslaan-tab is-actief' : 'mail-opslaan-tab'}
          onClick={() => setActiefTab('server')}
        >
          <Server size={13} aria-hidden="true" />
          <span>{t('Сховище сервера', 'Serveropslag')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={actiefTab === 'extern'}
          data-opslaan-tab="extern"
          className={actiefTab === 'extern' ? 'mail-opslaan-tab is-actief' : 'mail-opslaan-tab'}
          onClick={() => setActiefTab('extern')}
        >
          <HardDrive size={13} aria-hidden="true" />
          <span>{t('Підключені диски', 'Schijven')}</span>
        </button>
      </div>

      {actiefTab === 'apparaat' && (
        <div className="mail-opslaan-paneel" data-opslaan-paneel="apparaat">
          <button
            type="button"
            className="mail-opslaan-doel-kaart"
            data-opslaan-doel="apparaat"
            disabled={bezig}
            onClick={() => void voerLokaalDownloadUit()}
          >
            <span className="mail-opslaan-doel-icoon">
              {bezig ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
            </span>
            <span className="mail-opslaan-doel-tekst">
              <strong>{t('Завантажити на цей пристрій', 'Downloaden naar dit apparaat')}</strong>
              <small>
                {items.length === 1
                  ? t(`Зберегти «${items[0].filename}» у локальну теку завантажень`, `‘${items[0].filename}’ lokaal opslaan`)
                  : t(`Завантажити всі ${items.length} вкладення на ПК чи смартфон`, `${items.length} bijlagen lokaal opslaan`)}
              </small>
            </span>
          </button>

          <div className="mail-opslaan-snelkeuze">
            <button
              type="button"
              className="mail-opslaan-secundair-actie"
              onClick={() => setActiefTab('server')}
            >
              <Server size={13} aria-hidden="true" />
              <span>{t('Обрати теку на сервері…', 'Servermap kiezen…')}</span>
            </button>
            <button
              type="button"
              className="mail-opslaan-secundair-actie"
              onClick={() => setActiefTab('extern')}
            >
              <Cloud size={13} aria-hidden="true" />
              <span>{t('На підключений диск (Drive / акаунти)…', 'Naar gekoppelde schijf…')}</span>
            </button>
          </div>
        </div>
      )}

      {actiefTab === 'server' && (
        <div className="mail-opslaan-paneel" data-opslaan-paneel="server">
          <div className="mail-opslaan-subkop">
            <nav className="mail-opslaan-crumbs" aria-label={t('Шлях на сервері', 'Serverpad')}>
              <button
                type="button"
                className="mail-opslaan-terug"
                disabled={serverCrumbs.length <= 1 || serverLaden}
                title={t('На рівень вище', 'Niveau omhoog')}
                onClick={() => {
                  if (serverCrumbs.length <= 1) return;
                  const next = serverCrumbs.slice(0, -1);
                  setServerCrumbs(next);
                  void laadServerMappen(next[next.length - 1]?.id || '');
                }}
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
              {serverCrumbs.map((c, idx) => (
                <button
                  key={`${c.id || 'root'}:${idx}`}
                  type="button"
                  className={idx === serverCrumbs.length - 1 ? 'mail-opslaan-crumb is-actief' : 'mail-opslaan-crumb'}
                  onClick={() => {
                    const next = serverCrumbs.slice(0, idx + 1);
                    setServerCrumbs(next);
                    void laadServerMappen(c.id);
                  }}
                >
                  {c.name}
                </button>
              ))}
            </nav>
            <button
              type="button"
              className="mail-opslaan-nieuw-map-actie"
              data-opslaan-nieuwe-map="server"
              title={t('Створити нову теку тут', 'Nieuwe map aanmaken')}
              onClick={() => setNieuweMapOpen((v) => !v)}
            >
              <FolderPlus size={13} aria-hidden="true" />
              <span>{t('Нова тека', 'Nieuwe map')}</span>
            </button>
          </div>

          {nieuweMapOpen && (
            <div className="mail-opslaan-nieuwe-map-rij">
              <input
                type="text"
                value={nieuweMapNaam}
                placeholder={t('Назва нової теки…', 'Naam van nieuwe map…')}
                onChange={(e) => setNieuweMapNaam(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void maakServerMap();
                  }
                }}
              />
              <button
                type="button"
                className="mail-opslaan-bevestig-klein"
                disabled={!nieuweMapNaam.trim() || nieuweMapBezig}
                onClick={() => void maakServerMap()}
              >
                {nieuweMapBezig ? <LoaderCircle size={12} className="spin" /> : <Check size={12} />}
              </button>
            </div>
          )}

          <div className="mail-opslaan-map-lijst" data-opslaan-mappen="server">
            {serverLaden ? (
              <div className="mail-opslaan-leeg">
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
                <span>{t('Завантажуємо теки сервера…', 'Servermappen laden…')}</span>
              </div>
            ) : serverMappen.length > 0 ? (
              serverMappen.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="mail-opslaan-map-rij"
                  data-server-map-id={m.id}
                  onClick={() => {
                    setServerCrumbs((prev) => [...prev, { id: m.id, name: m.naam }]);
                    void laadServerMappen(m.id);
                  }}
                >
                  <Folder size={14} aria-hidden="true" />
                  <span>{m.naam}</span>
                </button>
              ))
            ) : (
              <p className="mail-opslaan-leeg-hint">
                {t('Підтек у цій теці немає — можна зберегти прямо сюди або створити нову.', 'Geen submappen hier — sla op of maak een map aan.')}
              </p>
            )}
          </div>

          <button
            type="button"
            className="mail-save-confirm"
            data-opslaan-bevestig="server"
            disabled={bezig || serverLaden}
            onClick={() => void bewaarOpServer()}
          >
            {bezig ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
            <span>
              {t(`Зберегти на сервер у «${huidigeServerMap?.name || 'Корінь'}»`, `Opslaan op server in ‘${huidigeServerMap?.name || 'Hoofdmap'}’`)}
            </span>
          </button>
        </div>
      )}

      {actiefTab === 'extern' && (
        <div className="mail-opslaan-paneel" data-opslaan-paneel="extern">
          {externOpties.length > 0 ? (
            <>
              <div className="mail-opslaan-account-kiezer">
                <span>{t('Підключений диск і акаунт', 'Gekoppelde schijf en account')}</span>
                <KeuzeMenu
                  breed
                  compact
                  ariaLabel={t('Підключений диск і акаунт', 'Gekoppelde schijf en account')}
                  selectProps={{ 'data-opslaan-extern-account': '1' }}
                  value={actieveExtern?.sleutel || ''}
                  options={externOpties.map((opt) => ({
                    value: opt.sleutel,
                    label: `${opt.aanbiederNaam} · ${opt.label}${opt.email && opt.email !== opt.label ? ` (${opt.email})` : ''}`,
                  }))}
                  onChange={(nextKey) => {
                    setGekozenExternSleutel(nextKey);
                    const opt = externOpties.find((o) => o.sleutel === nextKey);
                    if (opt?.bronSoort === 'google-drive') {
                      setDriveCrumbs([{ id: 'root', name: t('Мій диск', 'Mijn Drive') }]);
                      void laadDriveMappen(opt.accountId, 'root');
                    }
                  }}
                />
              </div>

              {actieveExtern?.bronSoort === 'google-drive' ? (
                <>
                  <nav className="mail-opslaan-crumbs" aria-label={t('Шлях на диску', 'Schijfpad')}>
                    <button
                      type="button"
                      className="mail-opslaan-terug"
                      disabled={driveCrumbs.length <= 1 || externLaden}
                      onClick={() => {
                        if (driveCrumbs.length <= 1) return;
                        const next = driveCrumbs.slice(0, -1);
                        setDriveCrumbs(next);
                        void laadDriveMappen(actieveExtern.accountId, next[next.length - 1]?.id || 'root');
                      }}
                    >
                      <ChevronLeft size={14} aria-hidden="true" />
                    </button>
                    {driveCrumbs.map((c, idx) => (
                      <button
                        key={`${c.id}:${idx}`}
                        type="button"
                        className={idx === driveCrumbs.length - 1 ? 'mail-opslaan-crumb is-actief' : 'mail-opslaan-crumb'}
                        onClick={() => {
                          const next = driveCrumbs.slice(0, idx + 1);
                          setDriveCrumbs(next);
                          void laadDriveMappen(actieveExtern.accountId, c.id);
                        }}
                      >
                        {c.name}
                      </button>
                    ))}
                  </nav>

                  <div className="mail-opslaan-map-lijst" data-opslaan-mappen="extern">
                    {externLaden ? (
                      <div className="mail-opslaan-leeg">
                        <LoaderCircle size={15} className="spin" aria-hidden="true" />
                        <span>{t('Завантажуємо теки диска…', 'Schijfmappen laden…')}</span>
                      </div>
                    ) : driveFolders.length > 0 ? (
                      driveFolders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          className="mail-opslaan-map-rij"
                          data-extern-map-id={folder.id}
                          onClick={() => {
                            setDriveCrumbs((prev) => [...prev, folder]);
                            void laadDriveMappen(actieveExtern.accountId, folder.id);
                          }}
                        >
                          <Folder size={14} aria-hidden="true" />
                          <span>{folder.name}</span>
                        </button>
                      ))
                    ) : (
                      <p className="mail-opslaan-leeg-hint">
                        {t('У цій теці немає підтек.', 'Deze map heeft geen submappen.')}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p className="mail-opslaan-leeg-hint">
                  {t(
                    `${actieveExtern?.aanbiederNaam} (${actieveExtern?.label}): для прямого запису з пошти поки використовуйте Google Drive або власне сховище сервера.`,
                    `${actieveExtern?.aanbiederNaam} (${actieveExtern?.label}): gebruik voorlopig Google Drive of uw serveropslag.`,
                  )}
                </p>
              )}

              <button
                type="button"
                className="mail-save-confirm"
                data-opslaan-bevestig="extern"
                disabled={bezig || externLaden || !actieveExtern?.ondersteuntDirectOpslaan}
                onClick={() => void bewaarOpExtern()}
              >
                {bezig ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
                <span>
                  {t(`Зберегти у «${huidigeDriveMap?.name || 'Мій диск'}»`, `Opslaan in ‘${huidigeDriveMap?.name || 'Mijn Drive'}’`)}
                </span>
              </button>
            </>
          ) : externLaden ? (
            <div className="mail-opslaan-leeg">
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
              <span>{t('Шукаємо підключені диски…', 'Gekoppelde schijven zoeken…')}</span>
            </div>
          ) : (
            <div className="mail-save-empty">
              <Cloud size={18} aria-hidden="true" />
              <strong>{t('Підключених зовнішніх дисків поки не знайдено.', 'Geen gekoppelde externe schijven gevonden.')}</strong>
            </div>
          )}
        </div>
      )}

      {fout && <div className="mail-save-error" role="alert">{fout}</div>}
    </div>
  );
}

type ModalProps = {
  lang: 'uk' | 'nl';
  context: Record<string, string>;
  mailAccountId: string;
  items: MailSaveItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
};

export default function MailExternalSaveDialog({
  lang,
  context,
  mailAccountId,
  items,
  onClose,
  onSaved,
}: ModalProps) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  return (
    <div
      className="mail-save-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="mail-save-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('Зберегти або завантажити вкладення', 'Bijlagen opslaan of downloaden')}
      >
        <header>
          <div>
            <Cloud aria-hidden="true" />
            <span>
              <small>{t('Оберіть місце збереження без виходу з Пошти', 'Kies een opslaglocatie binnen Post')}</small>
              <strong>{items.length === 1 ? items[0].filename : t(`Вкладень: ${items.length}`, `${items.length} bijlagen`)}</strong>
            </span>
          </div>
          <button type="button" onClick={onClose} aria-label={t('Закрити', 'Sluiten')}>
            <X />
          </button>
        </header>
        <div className="mail-save-dialog-inhoud">
          <MailBijlageOpslaanKiezer
            lang={lang}
            context={context}
            mailAccountId={mailAccountId}
            items={items}
            onClose={onClose}
            onSaved={onSaved}
          />
        </div>
      </section>
    </div>
  );
}
