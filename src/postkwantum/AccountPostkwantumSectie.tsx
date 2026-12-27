// PQC-001: розділ облікового запису «Безпека → Постквантовий захист даних» (публічний клієнтський бандл, без tech-імпортів).
// Accountbeveiliging → Postkwantumgegevensbescherming: eigen hybride sleutel (X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65) en pqc1-capsules.
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, ClipboardCopy, KeyRound, Lock, RefreshCw, ShieldCheck, Unlock } from 'lucide-react';
import { api } from '../platform/client';
import {
  STANDAARD_POSTKWANTUM_BELEID,
  type KnooppuntControlePunt,
  type PostkwantumBeleid,
  type PostkwantumCapsule,
  type PostkwantumProfiel,
  type PostkwantumSleutelPubliek,
} from '../../shared/postkwantum-beveiliging-model';
import { usePostkwantumVlag } from './vlag';
import '../identiteit/identiteit-account.css';

type Lang = 'uk' | 'nl';
const tr = (lang: Lang, uk: string, nl: string) => (lang === 'uk' ? uk : nl);

interface AccountStatusAntwoord {
  ok?: boolean;
  beleid?: PostkwantumBeleid | null;
  sleutels?: PostkwantumSleutelPubliek[];
  gereedheid?: {
    passkeyAantal: number;
    pqPasskeyAantal: number;
    sleutelActief: boolean;
    vaultSleutelBeschikbaar: boolean;
    items: KnooppuntControlePunt[];
  };
}

export default function AccountPostkwantumSectie({ lang, context }: { lang: Lang; context?: Record<string, unknown> }) {
  const vlagAan = usePostkwantumVlag();
  const [laden, setLaden] = useState(false);
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  const [beleid, setBeleid] = useState<PostkwantumBeleid>({ ...STANDAARD_POSTKWANTUM_BELEID });
  const [sleutels, setSleutels] = useState<PostkwantumSleutelPubliek[]>([]);
  const [items, setItems] = useState<KnooppuntControlePunt[]>([]);

  const [sealTekst, setSealTekst] = useState('');
  const [capsuleJson, setCapsuleJson] = useState('');
  const [openInput, setOpenInput] = useState('');
  const [geopendTekst, setGeopendTekst] = useState('');

  const laad = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const r = await api.post('/api/owner/identity/postkwantum/status', context ? { ...context } : {});
      const data = r.data as AccountStatusAntwoord;
      if (data?.beleid) setBeleid(data.beleid);
      setSleutels(Array.isArray(data?.sleutels) ? data.sleutels : []);
      setItems(Array.isArray(data?.gereedheid?.items) ? data.gereedheid!.items : []);
    } catch (e) {
      setFout(String((e as Error)?.message || 'POSTKWANTUM_FOUT'));
    } finally {
      setLaden(false);
    }
  }, [context]);

  useEffect(() => {
    if (vlagAan) void laad();
  }, [vlagAan, laad]);

  if (!vlagAan) return null;

  const actief = sleutels[0] ?? null;

  const slaBeleidOp = async () => {
    setBezig('beleid');
    setFout('');
    setMelding('');
    try {
      const r = await api.post('/api/owner/identity/postkwantum/beleid', { ...(context || {}), beleid });
      const data = r.data as { beleid?: PostkwantumBeleid };
      if (data?.beleid) setBeleid(data.beleid);
      setMelding(tr(lang, 'Особисті налаштування постквантового захисту збережено.', 'Persoonlijke postkwantuminstellingen opgeslagen.'));
    } catch (e) {
      setFout(String((e as Error)?.message || 'POSTKWANTUM_BELEID_FOUT'));
    } finally {
      setBezig('');
    }
  };

  const maakSleutel = async () => {
    setBezig('sleutel');
    setFout('');
    setMelding('');
    try {
      await api.post('/api/owner/identity/postkwantum/sleutel-maken', {
        ...(context || {}),
        label: tr(lang, 'Особистий гібридний ключ ML-KEM-768', 'Persoonlijke hybride sleutel ML-KEM-768'),
      });
      await laad();
      setMelding(tr(lang, 'Особистий гібридний ключ X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65 активовано.', 'Persoonlijke hybride sleutel X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65 geactiveerd.'));
    } catch (e) {
      setFout(String((e as Error)?.message || 'POSTKWANTUM_SLEUTEL_FOUT'));
    } finally {
      setBezig('');
    }
  };

  const verzegel = async () => {
    if (!sealTekst.trim()) return;
    setBezig('verzegel');
    setFout('');
    setMelding('');
    try {
      const r = await api.post('/api/owner/identity/postkwantum/capsule-verzegelen', { ...(context || {}), tekst: sealTekst });
      const data = r.data as { capsule?: PostkwantumCapsule };
      if (data?.capsule) {
        const tekst = JSON.stringify(data.capsule, null, 2);
        setCapsuleJson(tekst);
        setOpenInput(tekst);
        setGeopendTekst('');
        setMelding(tr(lang, 'Текст запечатано у постквантову капсулу pqc1 (X25519 + ML-KEM-768 + AES-256-GCM).', 'Tekst verzegeld in postkwantumcapsule pqc1 (X25519 + ML-KEM-768 + AES-256-GCM).'));
      }
    } catch (e) {
      setFout(String((e as Error)?.message || 'POSTKWANTUM_CAPSULE_FOUT'));
    } finally {
      setBezig('');
    }
  };

  const openCapsule = async () => {
    if (!openInput.trim()) return;
    setBezig('open');
    setFout('');
    setMelding('');
    setGeopendTekst('');
    try {
      const capsule = JSON.parse(openInput) as PostkwantumCapsule;
      const r = await api.post('/api/owner/identity/postkwantum/capsule-openen', { ...(context || {}), capsule });
      const data = r.data as { tekst?: string };
      setGeopendTekst(String(data?.tekst ?? ''));
      setMelding(tr(lang, 'Капсулу успішно розшифровано та перевірено (GCM authTag 16 Б + AAD).', 'Capsule succesvol ontsleuteld en geverifieerd (GCM authTag 16 B + AAD).'));
    } catch (e) {
      setFout(String((e as Error)?.message || 'POSTKWANTUM_CAPSULE_ONGELDIG'));
    } finally {
      setBezig('');
    }
  };

  const kopieerCapsule = async () => {
    if (!capsuleJson) return;
    try {
      await navigator.clipboard.writeText(capsuleJson);
      setMelding(tr(lang, 'Капсулу pqc1 скопійовано в буфер обміну.', 'pqc1-capsule gekopieerd naar klembord.'));
    } catch {
      setFout(tr(lang, 'Не вдалося скопіювати в буфер обміну.', 'Kopiëren naar klembord mislukt.'));
    }
  };

  return (
    <section className='access-plane-section' id='aanmeldmethoden-postkwantum' data-access-section='postkwantum' tabIndex={-1}>
      <header className='access-plane-section-head'>
        <h2>{tr(lang, 'Постквантовий захист даних', 'Postkwantumgegevensbescherming')}</h2>
        <button type='button' className='secondary' disabled={laden || Boolean(bezig)} onClick={() => void laad()}>
          <RefreshCw />{tr(lang, 'Оновити', 'Vernieuwen')}
        </button>
      </header>

      <div className='access-plane-box apq-box'>
        {fout && <p className='access-plane-warn' role='alert'>{fout}</p>}
        {melding && <p className='access-plane-notice' role='status'>{melding}</p>}

        <ul className='apq-checklist' aria-label={tr(lang, 'Квантова готовність облікового запису', 'Kwantumgereedheid van het account')}>
          {items.map((item) => (
            <li key={item.id} data-ok={item.ok ? '1' : '0'}>
              {item.ok ? <CheckCircle2 size={16} aria-hidden='true' /> : <AlertTriangle size={16} aria-hidden='true' />}
              <span>{lang === 'uk' ? item.uk : item.nl}</span>
            </li>
          ))}
        </ul>

        <div className='apq-card'>
          <h3><KeyRound size={16} aria-hidden='true' />{tr(lang, 'Особистий гібридний ключ (X25519 + ML-KEM-768)', 'Persoonlijke hybride sleutel (X25519 + ML-KEM-768)')}</h3>
          {actief ? (
            <p className='apq-meta'>
              {tr(lang, 'Активний ключ', 'Actieve sleutel')}: <code>{actief.algoritmeKem}</code> · <code>{actief.algoritmeDsa}</code> · {tr(lang, 'відбиток', 'vingerafdruk')}{' '}
              <code>{actief.vingerafdrukSha256.slice(0, 18)}…</code>
            </p>
          ) : (
            <p className='apq-meta'>{tr(lang, 'Особистий ключ ще не створено. Натисніть кнопку нижче (попросить passkey).', 'Nog geen persoonlijke sleutel. Klik hieronder om er een aan te maken (vraagt passkey).')}</p>
          )}
          <div className='apq-actions'>
            <button type='button' data-pqc-account-key-btn disabled={Boolean(bezig)} onClick={() => void maakSleutel()}>
              <ShieldCheck size={16} />{actief ? tr(lang, 'Ротувати гібридний ключ', 'Hybride sleutel roteren') : tr(lang, 'Створити гібридний ключ', 'Hybride sleutel maken')}
            </button>
            <select
              aria-label={tr(lang, 'Особистий профіль захисту', 'Persoonlijk beveiligingsprofiel')}
              data-hulp-vrij='keuze'
              value={beleid.profiel}
              onChange={(e) => setBeleid((b) => ({ ...b, profiel: e.target.value as PostkwantumProfiel }))}
            >
              <option value='waarneming'>{tr(lang, 'Спостереження', 'Waarneming')}</option>
              <option value='hybride_aanbevolen'>{tr(lang, 'Гібридний (рекомендовано)', 'Hybride (aanbevolen)')}</option>
              <option value='streng_postkwantum'>{tr(lang, 'Суворий постквантовий', 'Strikt postkwantum')}</option>
            </select>
            <button type='button' className='secondary' disabled={Boolean(bezig)} onClick={() => void slaBeleidOp()}>
              <Check size={16} />{tr(lang, 'Зберегти профіль', 'Profiel opslaan')}
            </button>
          </div>
        </div>

        <div className='apq-grid-two'>
          <div className='apq-card'>
            <h3><Lock size={16} aria-hidden='true' />{tr(lang, 'Запечатати в капсулу pqc1', 'Verzegelen in capsule pqc1')}</h3>
            <textarea
              className='apq-textarea'
              data-pqc-seal-input
              value={sealTekst}
              onChange={(e) => setSealTekst(e.target.value)}
              placeholder={tr(lang, 'Чутлива нотатка, резервний токен або секрет…', 'Gevoelige notitie, hersteltoken of geheim…')}
            />
            <div className='apq-actions'>
              <button type='button' data-pqc-seal-btn disabled={Boolean(bezig) || !actief || !sealTekst.trim()} onClick={() => void verzegel()}>
                <Lock size={16} />{tr(lang, 'Запечатати (ML-KEM-768)', 'Verzegelen (ML-KEM-768)')}
              </button>
              {capsuleJson && (
                <button type='button' className='secondary' onClick={() => void kopieerCapsule()}>
                  <ClipboardCopy size={16} />{tr(lang, 'Копіювати JSON', 'JSON kopiëren')}
                </button>
              )}
            </div>
            {capsuleJson && <textarea className='apq-textarea' readOnly value={capsuleJson} aria-label='pqc1 capsule JSON' />}
          </div>

          <div className='apq-card'>
            <h3><Unlock size={16} aria-hidden='true' />{tr(lang, 'Розшифрувати капсулу pqc1', 'Capsule pqc1 openen')}</h3>
            <textarea
              className='apq-textarea'
              data-pqc-unseal-input
              value={openInput}
              onChange={(e) => setOpenInput(e.target.value)}
              placeholder={tr(lang, 'Вставте JSON капсули pqc1…', 'Plak pqc1-capsule-JSON…')}
            />
            <div className='apq-actions'>
              <button type='button' data-pqc-unseal-btn disabled={Boolean(bezig) || !openInput.trim()} onClick={() => void openCapsule()}>
                <Unlock size={16} />{tr(lang, 'Розшифрувати (passkey)', 'Ontsleutelen (passkey)')}
              </button>
            </div>
            {geopendTekst && (
              <div className='apq-plain-out' data-pqc-unseal-output>{geopendTekst}</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
