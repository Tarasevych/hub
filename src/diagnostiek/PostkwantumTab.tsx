// PQC-001 (10.12.2026): Адмін-консоль «Діагностика → Постквантовий щит».
// Окремі паралельні перевірки всіх 13 піддоменів (X25519MLKEM768, TLS 1.3, заборона TLS 1.2, HTTP-заголовки) та 6 інфраструктурних вузлів,
// налаштування політики, ротація гібридного ключа (ML-KEM-768 + ML-DSA-65), перевірка атестата та профілі загартування (SSH/Tunnel/Caddy/VPN/age-pq).
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, Check, CheckCircle2, ClipboardCopy, Download, FileCheck2, Globe, KeyRound, Loader2, Play, RefreshCw, Server, ShieldCheck, Wrench, XCircle,
} from 'lucide-react';
import HulpVraag from '../hulp/HulpVraag';
import { api } from '../platform/client';
import {
  POSTKWANTUM_KNOOPPUNTEN,
  POSTKWANTUM_SUBDOMEINEN,
  STANDAARD_POSTKWANTUM_BELEID,
  berekenPostkwantumScore,
  type KnooppuntAuditUitslag,
  type PostkwantumAttest,
  type PostkwantumBeleid,
  type PostkwantumProfiel,
  type PostkwantumSleutelPubliek,
  type SubdomeinAuditUitslag,
  type VerhardingsProfiel,
} from '../../shared/postkwantum-beveiliging-model';
import { foutTekst, type Lang } from './hulp';
import './diagnostiek.css';

const tr = (lang: Lang, uk: string, nl: string) => (lang === 'uk' ? uk : nl);

interface OverzichtAntwoord {
  beleid?: PostkwantumBeleid | null;
  sleutels?: PostkwantumSleutelPubliek[];
  audits?: Array<{
    id: string;
    bereik: string;
    doelId: string;
    score: number;
    kwantumGereed: number;
    totaalDoelen: number;
    handtekening: PostkwantumAttest | null;
    uitgevoerdOp: string;
  }>;
  zelftest?: {
    ok: boolean;
    ms: number;
    kemAlgoritme: string;
    dsaAlgoritme: string;
    opensslVersie: string;
    manipulatieAfgewezen: boolean;
  };
  profielen?: VerhardingsProfiel[];
  envSleutel?: string | null;
}

export default function PostkwantumTab({ lang, ctx }: { lang: Lang; ctx: { sourceOrigin: string; tabContext: string } }) {
  const [laden, setLaden] = useState(false);
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');

  const [beleid, setBeleid] = useState<PostkwantumBeleid>({ ...STANDAARD_POSTKWANTUM_BELEID });
  const [sleutels, setSleutels] = useState<PostkwantumSleutelPubliek[]>([]);
  const [zelftest, setZelftest] = useState<OverzichtAntwoord['zelftest'] | null>(null);
  const [profielen, setProfielen] = useState<VerhardingsProfiel[]>([]);
  const [envSleutel, setEnvSleutel] = useState<string | null>(null);

  const [subdomeinen, setSubdomeinen] = useState<Record<string, SubdomeinAuditUitslag>>({});
  const [knooppunten, setKnooppunten] = useState<Record<string, KnooppuntAuditUitslag>>({});
  const [subFilter, setSubFilter] = useState<'alle' | 'pqc' | 'aandacht'>('alle');

  const [laatsteAttest, setLaatsteAttest] = useState<PostkwantumAttest | null>(null);
  const [attestInput, setAttestInput] = useState('');
  const [attestUit, setAttestUit] = useState<{ ok: boolean; ed25519Ok: boolean; mldsa65Ok: boolean; fout?: string } | null>(null);

  const laad = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const r = await api.post('/api/owner/postkwantum/overzicht', ctx);
      const data = r.data as OverzichtAntwoord;
      if (data?.beleid) setBeleid(data.beleid);
      setSleutels(Array.isArray(data?.sleutels) ? data.sleutels : []);
      if (data?.zelftest) setZelftest(data.zelftest);
      if (Array.isArray(data?.profielen)) setProfielen(data.profielen);
      setEnvSleutel(data?.envSleutel ?? null);
      const eersteAttest = data?.audits?.find((a) => a.handtekening)?.handtekening ?? null;
      if (eersteAttest) {
        setLaatsteAttest(eersteAttest);
        setAttestInput(JSON.stringify(eersteAttest, null, 2));
      }
    } catch (e) {
      setFout(foutTekst(lang, e));
    } finally {
      setLaden(false);
    }
  }, [ctx, lang]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const runAudit = async (bereik: 'volledig' | 'subdomeinen' | 'knooppunten' | 'subdomein' | 'knooppunt', doelId?: string) => {
    setBezig(doelId ? `${bereik}:${doelId}` : bereik);
    setFout('');
    setMelding('');
    try {
      const r = await api.post('/api/owner/postkwantum/audit', { ...ctx, bereik, doelId });
      const data = r.data as {
        subdomeinen?: SubdomeinAuditUitslag[];
        knooppunten?: KnooppuntAuditUitslag[];
        attest?: PostkwantumAttest | null;
      };
      if (Array.isArray(data?.subdomeinen) && data.subdomeinen.length) {
        setSubdomeinen((oud) => {
          const nieuw = { ...oud };
          for (const s of data.subdomeinen!) nieuw[s.id] = s;
          return nieuw;
        });
      }
      if (Array.isArray(data?.knooppunten) && data.knooppunten.length) {
        setKnooppunten((oud) => {
          const nieuw = { ...oud };
          for (const k of data.knooppunten!) nieuw[k.id] = k;
          return nieuw;
        });
      }
      if (data?.attest) {
        setLaatsteAttest(data.attest);
        setAttestInput(JSON.stringify(data.attest, null, 2));
      }
      setMelding(tr(lang, 'Паралельну постквантову перевірку завершено й підписано Ed25519 + ML-DSA-65.', 'Parallelle postkwantumcontrole voltooid en ondertekend met Ed25519 + ML-DSA-65.'));
    } catch (e) {
      setFout(foutTekst(lang, e));
    } finally {
      setBezig('');
    }
  };

  const runZelftest = async () => {
    setBezig('zelftest');
    setFout('');
    try {
      const r = await api.post('/api/owner/postkwantum/attest-verifieren', { ...ctx, zelftest: true });
      const data = r.data as { zelftest?: OverzichtAntwoord['zelftest'] };
      if (data?.zelftest) setZelftest(data.zelftest);
      setMelding(tr(lang, 'Живий криптографічний самотест X25519 + ML-KEM-768 та Ed25519 + ML-DSA-65 пройдено.', 'Live cryptografische zelftest X25519 + ML-KEM-768 en Ed25519 + ML-DSA-65 geslaagd.'));
    } catch (e) {
      setFout(foutTekst(lang, e));
    } finally {
      setBezig('');
    }
  };

  const slaBeleidOp = async () => {
    setBezig('beleid');
    setFout('');
    setMelding('');
    try {
      const r = await api.post('/api/owner/postkwantum/beleid-opslaan', { ...ctx, beleid });
      const data = r.data as { beleid?: PostkwantumBeleid };
      if (data?.beleid) setBeleid(data.beleid);
      setMelding(tr(lang, 'Політику постквантового захисту збережено.', 'Postkwantum-beveiligingsbeleid opgeslagen.'));
    } catch (e) {
      setFout(foutTekst(lang, e));
    } finally {
      setBezig('');
    }
  };

  const roteerSleutel = async () => {
    setBezig('roteren');
    setFout('');
    setMelding('');
    try {
      await api.post('/api/owner/postkwantum/sleutel-roteren', {
        ...ctx,
        label: tr(lang, 'Атестаційний ключ постквантового щита', 'Attestatiesleutel van het postkwantumschild'),
      });
      await laad();
      setMelding(tr(lang, 'Створено новий гібридний ключ X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65.', 'Nieuwe hybride sleutel X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65 aangemaakt.'));
    } catch (e) {
      setFout(foutTekst(lang, e));
    } finally {
      setBezig('');
    }
  };

  const verifieerAttest = async () => {
    if (!attestInput.trim()) return;
    setBezig('attest');
    setFout('');
    setAttestUit(null);
    try {
      const attest = JSON.parse(attestInput) as PostkwantumAttest;
      const r = await api.post('/api/owner/postkwantum/attest-verifieren', { ...ctx, attest });
      const data = r.data as { verificatie?: { ok: boolean; ed25519Ok: boolean; mldsa65Ok: boolean; fout?: string } };
      if (data?.verificatie) setAttestUit(data.verificatie);
    } catch (e) {
      setFout(foutTekst(lang, e));
    } finally {
      setBezig('');
    }
  };

  const kopieerTekst = async (tekst: string, label: string) => {
    try {
      await navigator.clipboard.writeText(tekst);
      setMelding(tr(lang, `Скопійовано профіль: ${label}`, `Profiel gekopieerd: ${label}`));
    } catch {
      setFout(tr(lang, 'Не вдалося скопіювати у буфер.', 'Kopiëren naar klembord mislukt.'));
    }
  };

  const downloadBestand = (naam: string, inhoud: string) => {
    const blob = new Blob([inhoud], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = naam;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const subLijst = Object.values(subdomeinen);
  const knpLijst = Object.values(knooppunten);
  const scoreOverzicht = berekenPostkwantumScore(subLijst, knpLijst);
  const actiefSleutel = sleutels.find((s) => s.doel === 'knooppunt_attest') ?? sleutels[0] ?? null;

  const gefilterdeSubdomeinen = POSTKWANTUM_SUBDOMEINEN.filter((def) => {
    const s = subdomeinen[def.id];
    if (subFilter === 'pqc') return Boolean(s?.isPostkwantumKem && s?.tls12Geweigerd);
    if (subFilter === 'aandacht') return Boolean(s && s.stand !== 'ok');
    return true;
  });

  return (
    <div className='pqc-root' data-pqc-root>
      {fout && <p className='adg-melding' data-soort='fout' role='alert'>{fout}</p>}
      {melding && <p className='adg-melding' data-soort='ok' role='status'>{melding}</p>}

      {/* 1. Герой готовності + паралельні кнопки аудиту */}
      <section className='pqc-hero' aria-label={tr(lang, 'Постквантовий щит', 'Postkwantumschild')}>
        <div className='pqc-hero-top'>
          <div>
            <h3><ShieldCheck size={18} aria-hidden='true' /> {tr(lang, 'Постквантовий криптографічний щит (ML-KEM-768 + ML-DSA-65)', 'Postkwantumschild (ML-KEM-768 + ML-DSA-65)')}</h3>
            <p className='pqc-note'>
              {subLijst.length || knpLijst.length
                ? (lang === 'uk' ? scoreOverzicht.samenvattingUk : scoreOverzicht.samenvattingNl)
                : tr(lang, 'Запустіть паралельну перевірку, щоб перевірити кожен із 13 піддоменів і 6 вузлів окремо.', 'Start een parallelle audit om alle 13 subdomeinen en 6 knooppunten afzonderlijk te controleren.')}
            </p>
          </div>
          <span className='pqc-score-badge' data-pqc-score>
            {subLijst.length || knpLijst.length ? `${scoreOverzicht.score}/100` : '—/100'}
          </span>
        </div>

        <div className='pqc-actions'>
          <button type='button' className='adg-knop adg-knop-hoofd' data-pqc-run-all disabled={Boolean(bezig) || laden} onClick={() => void runAudit('volledig')}>
            {bezig === 'volledig' ? <Loader2 className='adg-spin' /> : <Play />}
            {tr(lang, 'Паралельна перевірка всього (13 + 6)', 'Alles parallel controleren (13 + 6)')}
          </button>
          <button type='button' className='adg-knop' data-pqc-run-subs disabled={Boolean(bezig) || laden} onClick={() => void runAudit('subdomeinen')}>
            {bezig === 'subdomeinen' ? <Loader2 className='adg-spin' /> : <Globe />}
            {tr(lang, 'Усі 13 піддоменів паралельно', 'Alle 13 subdomeinen parallel')}
          </button>
          <button type='button' className='adg-knop' data-pqc-run-nodes disabled={Boolean(bezig) || laden} onClick={() => void runAudit('knooppunten')}>
            {bezig === 'knooppunten' ? <Loader2 className='adg-spin' /> : <Server />}
            {tr(lang, 'Усі 6 вузлів паралельно', 'Alle 6 knooppunten parallel')}
          </button>
          <button type='button' className='adg-knop' data-pqc-zelftest disabled={Boolean(bezig) || laden} onClick={() => void runZelftest()}>
            {bezig === 'zelftest' ? <Loader2 className='adg-spin' /> : <FileCheck2 />}
            {tr(lang, 'Самотест ML-KEM-768 + ML-DSA-65', 'Zelftest ML-KEM-768 + ML-DSA-65')}
          </button>
        </div>

        {zelftest && (
          <p className='pqc-note' data-pqc-zelftest-info>
            OpenSSL <code>{zelftest.opensslVersie}</code> · KEM: <code>{zelftest.kemAlgoritme}</code> · DSA: <code>{zelftest.dsaAlgoritme}</code> ·{' '}
            {zelftest.ok && zelftest.manipulatieAfgewezen
              ? tr(lang, `самотест і відхилення підміни пройдено за ${zelftest.ms} мс`, `zelftest en manipulatieweigering geslaagd in ${zelftest.ms} ms`)
              : tr(lang, 'помилка самотесту', 'zelftest mislukt')}
            {envSleutel ? ` · Env: ${envSleutel}` : ''}
          </p>
        )}
      </section>

      {/* 2. Картки 13 піддоменів (кожен із власною кнопкою паралельної/окремої перевірки) */}
      <section className='pqc-section' data-pqc-subdomeinen>
        <div className='pqc-section-head'>
          <h3><Globe size={18} aria-hidden='true' /> {tr(lang, 'Паралельна перевірка піддоменів (13 цілей)', 'Parallelle controle per subdomein (13 doelen)')}</h3>
          <div className='adg-chips' role='group' aria-label={tr(lang, 'Фільтр піддоменів', 'Subdomeinfilter')}>
            <button type='button' className={subFilter === 'alle' ? 'actief' : ''} onClick={() => setSubFilter('alle')}>{tr(lang, 'Усі (13)', 'Alle (13)')}</button>
            <button type='button' className={subFilter === 'pqc' ? 'actief' : ''} onClick={() => setSubFilter('pqc')}>PQ-TLS (ML-KEM)</button>
            <button type='button' className={subFilter === 'aandacht' ? 'actief' : ''} onClick={() => setSubFilter('aandacht')}>{tr(lang, 'Потребують уваги', 'Aandacht nodig')}</button>
          </div>
        </div>

        <div className='pqc-grid'>
          {gefilterdeSubdomeinen.map((def) => {
            const s = subdomeinen[def.id];
            const bezigDit = bezig === `subdomein:${def.id}`;
            return (
              <article key={def.id} className='pqc-card' data-stand={s?.stand || 'nooit'} data-pqc-sub={def.id}>
                <div className='pqc-card-top'>
                  <div>
                    <strong>{def.host}</strong>
                    <div className='pqc-note'>{lang === 'uk' ? def.rol[0] : def.rol[1]}</div>
                  </div>
                  <button type='button' className='adg-knop' data-pqc-sub-check={def.id} disabled={Boolean(bezig)} onClick={() => void runAudit('subdomein', def.id)}>
                    {bezigDit ? <Loader2 className='adg-spin' /> : <RefreshCw />}
                    {tr(lang, 'Перевірити', 'Controleren')}
                  </button>
                </div>

                {s ? (
                  <>
                    <div className='pqc-kv'>
                      <span className={`pqc-tag ${s.isPostkwantumKem ? 'ok' : 'warn'}`}>{s.kemGroep || 'none'}</span>
                      <span className={`pqc-tag ${s.tlsVersie === 'TLSv1.3' ? 'ok' : 'bad'}`}>{s.tlsVersie}</span>
                      <span className={`pqc-tag ${s.tls12Geweigerd ? 'ok' : 'warn'}`}>{s.tls12Geweigerd ? 'TLS1.2 blocked' : 'TLS1.2 open'}</span>
                      <span className={`pqc-tag ${s.httpStatus > 0 && s.httpStatus < 500 ? 'ok' : 'bad'}`}>HTTP {s.httpStatus || 'err'}</span>
                      <span className='pqc-tag'>{s.koppenScore}/{s.koppenTotaal} headers</span>
                      <span className='pqc-tag'>{s.certAlgoritme} ({s.certDagen}d)</span>
                    </div>
                    <p className='pqc-note'>{lang === 'uk' ? s.opmerkingenUk.join(' ') : s.opmerkingenNl.join(' ')} ({s.ms} ms)</p>
                  </>
                ) : (
                  <p className='pqc-note'>{tr(lang, 'Ще не перевірено — натисніть кнопку вище або запустіть паралельну перевірку.', 'Nog niet gecontroleerd — druk hierboven of start de parallelle audit.')}</p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. Картки 6 інфраструктурних вузлів */}
      <section className='pqc-section' data-pqc-knooppunten>
        <div className='pqc-section-head'>
          <h3><Server size={18} aria-hidden='true' /> {tr(lang, 'Контури та вузли системи (6 вузлів)', 'Infrastructuurknooppunten (6 lagen)')}</h3>
        </div>
        <div className='pqc-grid'>
          {POSTKWANTUM_KNOOPPUNTEN.map((def) => {
            const k = knooppunten[def.id];
            const bezigDit = bezig === `knooppunt:${def.id}`;
            return (
              <article key={def.id} className='pqc-card' data-stand={k?.stand || 'nooit'} data-pqc-node={def.id}>
                <div className='pqc-card-top'>
                  <div>
                    <strong>{lang === 'uk' ? def.naam[0] : def.naam[1]}</strong>
                    <div className='pqc-note'>{lang === 'uk' ? def.beschrijving[0] : def.beschrijving[1]}</div>
                  </div>
                  <button type='button' className='adg-knop' data-pqc-node-check={def.id} disabled={Boolean(bezig)} onClick={() => void runAudit('knooppunt', def.id)}>
                    {bezigDit ? <Loader2 className='adg-spin' /> : <RefreshCw />}
                    {tr(lang, 'Перевірити вузол', 'Knooppunt')}
                  </button>
                </div>

                {k && (
                  <>
                    <div className='pqc-kv'>
                      <span className={`pqc-tag ${k.kwantumVeilig ? 'ok' : k.stand === 'let-op' ? 'warn' : 'bad'}`}>{k.algoritmeHuidig}</span>
                      <span className='pqc-tag'>{tr(lang, 'Ціль', 'Doel')}: {k.algoritmeDoel}</span>
                    </div>
                    <ul className='pqc-checks'>
                      {k.controles.map((c) => (
                        <li key={c.id}>
                          {c.ok ? <CheckCircle2 size={14} color='#34d399' aria-hidden='true' /> : <AlertTriangle size={14} color='#f59e0b' aria-hidden='true' />}
                          <span>{lang === 'uk' ? c.uk : c.nl}</span>
                        </li>
                      ))}
                    </ul>
                    <p className='pqc-note'>{lang === 'uk' ? k.aanbevelingUk : k.aanbevelingNl}</p>
                  </>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* 4. Політика постквантового захисту + гібридні ключі + верифікатор атестата */}
      <section className='pqc-section' data-pqc-beleid>
        <div className='pqc-section-head'>
          <h3>
            <KeyRound size={18} aria-hidden='true' />
            {tr(lang, 'Політика постквантового захисту та атестація', 'Postkwantumbeleid en attestatie')}
            <HulpVraag k='pqc-beleid-profiel'
              lang={lang}
              naam={['Профіль захисту', 'Beschermingsprofiel']}
              meer={[
                ['pqc-beleid-interval', 'Інтервал автоперевірок', 'Auditinterval'],
                ['pqc-beleid-handtekening', 'Гібридні підписи Ed25519 + ML-DSA-65', 'Hybride handtekeningen'],
                ['pqc-beleid-backups', 'Вимога бекапів age1pq1', 'Eis voor age1pq1-back-ups'],
                ['pqc-beleid-klassiek', 'Попередження про класичні ключі', 'Waarschuwing klassieke sleutels'],
                ['pqc-beleid-auto-audit', 'Автоматичний паралельний аудит', 'Automatische parallelle audit'],
                ['pqc-beleid-export', 'Підпис експортних звітів', 'Ondertekening van exportrapporten'],
              ]}
            />
          </h3>
          <button type='button' className='adg-knop adg-knop-hoofd' data-pqc-save-policy disabled={Boolean(bezig)} onClick={() => void slaBeleidOp()}>
            {bezig === 'beleid' ? <Loader2 className='adg-spin' /> : <Check />}
            {tr(lang, 'Зберегти політику', 'Beleid opslaan')}
          </button>
        </div>

        <div className='pqc-form-grid'>
          <label className='pqc-field'>
            <span>{tr(lang, 'Профіль суворості', 'Strengheidsprofiel')}</span>
            <select
              data-hulp='pqc-beleid-profiel'
              value={beleid.profiel}
              onChange={(e) => setBeleid((b) => ({ ...b, profiel: e.target.value as PostkwantumProfiel }))}
            >
              <option value='waarneming'>{tr(lang, 'Спостереження (лише аудит)', 'Waarneming (alleen audit)')}</option>
              <option value='hybride_aanbevolen'>{tr(lang, 'Гібридний (рекомендовано)', 'Hybride (aanbevolen)')}</option>
              <option value='streng_postkwantum'>{tr(lang, 'Суворий постквантовий', 'Strikt postkwantum')}</option>
            </select>
          </label>

          <label className='pqc-field'>
            <span>{tr(lang, 'Інтервал автоматичного аудиту', 'Automatisch auditinterval')}</span>
            <select
              data-hulp='pqc-beleid-interval'
              value={beleid.auditIntervalUren}
              onChange={(e) => setBeleid((b) => ({ ...b, auditIntervalUren: Number(e.target.value) as 6 | 12 | 24 }))}
            >
              <option value={6}>6 {tr(lang, 'годин', 'uur')}</option>
              <option value={12}>12 {tr(lang, 'годин', 'uur')}</option>
              <option value={24}>24 {tr(lang, 'години', 'uur')}</option>
            </select>
          </label>

          <label className='pqc-toggle'>
            <input type='checkbox' role='switch' data-hulp='pqc-beleid-handtekening' checked={beleid.hybrideHandtekeningVerplicht} onChange={(e) => setBeleid((b) => ({ ...b, hybrideHandtekeningVerplicht: e.target.checked }))} />
            <span>{tr(lang, 'Вимагати гібридний підпис Ed25519 + ML-DSA-65', 'Hybride handtekening Ed25519 + ML-DSA-65 verplichten')}</span>
          </label>

          <label className='pqc-toggle'>
            <input type='checkbox' role='switch' data-hulp='pqc-beleid-backups' checked={beleid.vereisPqBackups} onChange={(e) => setBeleid((b) => ({ ...b, vereisPqBackups: e.target.checked }))} />
            <span>{tr(lang, 'Вимагати age1pq1… для бекапів', 'age1pq1… voor back-ups verplichten')}</span>
          </label>

          <label className='pqc-toggle'>
            <input type='checkbox' role='switch' data-hulp='pqc-beleid-klassiek' checked={beleid.waarschuwKlassiekeSleutels} onChange={(e) => setBeleid((b) => ({ ...b, waarschuwKlassiekeSleutels: e.target.checked }))} />
            <span>{tr(lang, 'Попереджати про класичні ключі (RSA/ECDSA)', 'Waarschuwen voor klassieke sleutels (RSA/ECDSA)')}</span>
          </label>

          <label className='pqc-toggle'>
            <input type='checkbox' role='switch' data-hulp='pqc-beleid-auto-audit' checked={beleid.automatischeAudit} onChange={(e) => setBeleid((b) => ({ ...b, automatischeAudit: e.target.checked }))} />
            <span>{tr(lang, 'Автоматичний паралельний аудит', 'Automatische parallelle audit')}</span>
          </label>

          <label className='pqc-toggle'>
            <input type='checkbox' role='switch' data-hulp='pqc-beleid-export' checked={beleid.exportHybrideOndertekenen} onChange={(e) => setBeleid((b) => ({ ...b, exportHybrideOndertekenen: e.target.checked }))} />
            <span>{tr(lang, 'Гібридно підписувати експорти й звіти', 'Exports en rapporten hybride ondertekenen')}</span>
          </label>
        </div>

        <div className='pqc-card'>
          <div className='pqc-card-top'>
            <div>
              <strong>{tr(lang, 'Активний ключ атестації вузла', 'Actieve attestatiesleutel')}</strong>
              <p className='pqc-note'>
                {actiefSleutel
                  ? `${actiefSleutel.algoritmeKem} · ${actiefSleutel.algoritmeDsa} · SHA-256: ${actiefSleutel.vingerafdrukSha256.slice(0, 24)}…`
                  : tr(lang, 'Ключ буде створено автоматично при першому аудиті або ротації.', 'Sleutel wordt aangemaakt bij de eerste audit of rotatie.')}
              </p>
            </div>
            <button type='button' className='adg-knop' data-pqc-rotate-key disabled={Boolean(bezig)} onClick={() => void roteerSleutel()}>
              {bezig === 'roteren' ? <Loader2 className='adg-spin' /> : <KeyRound />}
              {tr(lang, 'Ротувати гібридний ключ (passkey)', 'Hybride sleutel roteren (passkey)')}
            </button>
          </div>
          {laatsteAttest && (
            <>
              <textarea className='pqc-textarea' data-pqc-attest-input value={attestInput} onChange={(e) => setAttestInput(e.target.value)} aria-label='Attest JSON' />
              <div className='pqc-actions'>
                <button type='button' className='adg-knop' data-pqc-verify-attest disabled={Boolean(bezig)} onClick={() => void verifieerAttest()}>
                  <FileCheck2 />{tr(lang, 'Перевірити підпис Ed25519 + ML-DSA-65', 'Handtekening Ed25519 + ML-DSA-65 controleren')}
                </button>
                {attestUit && (
                  <span className={`pqc-tag ${attestUit.ok ? 'ok' : 'bad'}`} data-pqc-attest-result>
                    {attestUit.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    Ed25519: {attestUit.ed25519Ok ? 'OK' : 'FAIL'} · ML-DSA-65: {attestUit.mldsa65Ok ? 'OK' : 'FAIL'}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 5. Профілі загартування серверних вузлів */}
      <section className='pqc-section' data-pqc-profielen>
        <div className='pqc-section-head'>
          <h3><Wrench size={18} aria-hidden='true' /> {tr(lang, 'Готові профілі загартування вузлів (SSH / Tunnel / Caddy / VPN / age-pq)', 'Hardeningprofielen voor infrastructuurlagen (SSH / Tunnel / Caddy / VPN / age-pq)')}</h3>
        </div>
        <div className='pqc-grid'>
          {profielen.map((p) => (
            <article key={p.id} className='pqc-card' data-pqc-profiel={p.id}>
              <strong>{lang === 'uk' ? p.titel[0] : p.titel[1]}</strong>
              <span className='pqc-note'><code>{p.doelPad}</code></span>
              <p className='pqc-note'>{lang === 'uk' ? p.uitleg[0] : p.uitleg[1]}</p>
              <pre className='pqc-pre'>{p.inhoud}</pre>
              <div className='pqc-actions'>
                <button type='button' className='adg-knop' onClick={() => void kopieerTekst(p.inhoud, p.bestandsnaam)}>
                  <ClipboardCopy />{tr(lang, 'Копіювати', 'Kopiëren')}
                </button>
                <button type='button' className='adg-knop' onClick={() => downloadBestand(p.bestandsnaam, p.inhoud)}>
                  <Download />{tr(lang, 'Завантажити', 'Downloaden')}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
