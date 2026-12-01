// Адміністративна панель нагляду за інтеграцією GitHub у консолі адміністратора (GITHUB-001, Розділ 15):
//  • стан доступних способів автентифікації (OAuth платформи, власний OAuth, застосунок GitHub App, сховище ключів, однокліковий опис, код пристрою);
//  • зведення активних підключень особистого й технічного просторів, профілів та двосторонніх дзеркал;
//  • стан приймача випусків із GitHub;
//  • аварійне відкликання підключення з підтвердженням та перегляд останніх записів журналу аудиту без розкриття ключів.
// Beheerpaneel voor GitHub-integratietoezicht zonder blootstelling van geheimen of toegangssleutels.
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, ShieldAlert, ShieldCheck, Unplug } from 'lucide-react';
import { api } from '../platform/client';
import Merk from '../merk/Merk';

type Lang = 'uk' | 'nl';

type AdminKoppelingRij = {
  id: string;
  userId: string;
  ruimte: string;
  pad: string;
  login: string;
  scopes: string[];
  verlooptOp: number;
  bijgewerktOp: number;
};

type AdminGithubOverzicht = {
  observedAt: number;
  beschikbaarheid: {
    apiHost: string;
    githubDienstHost: string;
    authMethoden: {
      platformOauth: boolean;
      eigenOauthInKluis: boolean;
      githubAppInKluis: boolean;
      persoonlijkeSleutelInKluis: boolean;
      eenklikManifest: boolean;
      apparaatCode: boolean;
    };
  };
  statistiek: {
    totaalKoppelingen: number;
    priveKoppelingen: number;
    technischeKoppelingen: number;
    profielenPerRuimte: Array<{ ruimte: string; via: string; n: number }>;
    spiegelPerRuimte: Array<{ ruimte: string; repos: number; webhooks: number }>;
  };
  koppelingen: AdminKoppelingRij[];
  uitrolOntvangst: {
    repo: string;
    webhookAan: boolean;
    webhookAutoOphalen: boolean;
    ontvangenAantal: number;
  } | null;
  recenteAudit: Array<{
    id: string;
    userId: string;
    action: string;
    outcome: string;
    createdAt: number;
  }>;
};

export default function GithubBeheerPaneel({
  lang,
  context,
}: {
  lang: Lang;
  context: Record<string, unknown>;
}) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const [overzicht, setOverzicht] = useState<AdminGithubOverzicht | null>(null);
  const [laden, setLaden] = useState(false);
  const [bezigSleutel, setBezigSleutel] = useState('');
  const [melding, setMelding] = useState<{ fout: boolean; tekst: string } | null>(null);

  const laadOverzicht = useCallback(async () => {
    setLaden(true);
    try {
      const r = await api.post('/api/owner/admin/github/overzicht', context);
      setOverzicht(r.data as AdminGithubOverzicht);
    } catch {
      setMelding({
        fout: true,
        tekst: t(
          'Не вдалося завантажити адміністративний зріз GitHub. Перевірте сеанс адміністратора.',
          'Het beheeroverzicht van GitHub kon niet worden geladen. Controleer uw beheerderssessie.',
        ),
      });
    } finally {
      setLaden(false);
    }
  }, [context, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void laadOverzicht();
  }, [laadOverzicht]);

  const trekKoppelingIn = async (rij: AdminKoppelingRij) => {
    const ruimte: 'prive' | 'technisch' = rij.ruimte === 'technisch' ? 'technisch' : 'prive';
    const pad: 'oauth' | 'app' | 'alle' = rij.pad === 'oauth' ? 'oauth' : rij.pad === 'app' ? 'app' : 'alle';
    const vraag = t(
      `Аварійно відкликати підключення GitHub (@${rij.login || rij.userId}, простір: ${ruimte}) та деактивувати маркер на GitHub?`,
      `GitHub-koppeling (@${rij.login || rij.userId}, ruimte: ${ruimte}) intrekken en de sleutel bij GitHub ongeldig maken?`,
    );
    if (!window.confirm(vraag)) return;

    setBezigSleutel(rij.id);
    setMelding(null);
    try {
      const r = await api.post('/api/owner/admin/github/revoke', {
        ...context,
        targetUserId: rij.userId,
        ruimte,
        pad,
      });
      const n = Number((r.data as { ingetrokken?: number })?.ingetrokken ?? 0);
      setMelding({
        fout: false,
        tekst: t(
          `Підключення відкликано (очищено записів: ${n}). Подію зафіксовано в журналі аудиту.`,
          `Koppeling ingetrokken (opgeschoonde registraties: ${n}). De handeling staat in het auditlogboek.`,
        ),
      });
      await laadOverzicht();
    } catch {
      setMelding({
        fout: true,
        tekst: t(
          'Не вдалося виконати відкликання підключення. Підтвердьте дію ключем доступу та повторіть спробу.',
          'Intrekken is niet gelukt. Bevestig de handeling met uw toegangssleutel en probeer opnieuw.',
        ),
      });
    } finally {
      setBezigSleutel('');
    }
  };

  const auth = overzicht?.beschikbaarheid.authMethoden;

  return (
    <section
      className="il-sectie il-d-sectie"
      data-github-beheer="v1"
      style={{ marginTop: 24, display: 'grid', gap: 14 }}
      aria-label={t('Адміністративний нагляд за інтеграцією GitHub', 'Beheerderstoezicht op de GitHub-integratie')}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h3 className="il-sectiekop" style={{ margin: 0 }}>
          <Merk merk="github" naam="GitHub" maat={20} titel="GitHub" />
          <span>{t('Центр керування та нагляду GitHub', 'GitHub-beheer en platformtoezicht')}</span>
        </h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {overzicht?.beschikbaarheid.githubDienstHost ? (
            <a
              className="il-knop"
              href={`https://${overzicht.beschikbaarheid.githubDienstHost}/samenvoegingen`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} aria-hidden /> {t('Робочий простір злиттів', 'Werkruimte samenvoegingen')}
            </a>
          ) : null}
          <button type="button" className="il-knop" disabled={laden} onClick={() => void laadOverzicht()}>
            {laden ? <Loader2 size={14} className="gh-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />}
            {t('Оновити стан', 'Status vernieuwen')}
          </button>
        </div>
      </div>

      <p className="il-d-noot">
        {t(
          'Адміністративний огляд інтеграції GitHub на рівні платформи: способи авторизації, розподіл між особистими й технічними просторами, приймач пакетів випуску, журнал аудиту та аварійне відкликання доступу без жодного виведення зашифрованих ключів.',
          'Platformoverzicht van de GitHub-integratie: aanmeldroutes, scheiding tussen persoonlijke en technische ruimten, release-ontvanger, auditlogboek en noodintrekking zonder enige blootstelling van versleutelde sleutels.',
        )}
      </p>

      {melding ? (
        <div
          role={melding.fout ? 'alert' : 'status'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid var(--line, rgba(148,163,184,0.35))',
          }}
        >
          {melding.fout ? <ShieldAlert size={16} aria-hidden /> : <CheckCircle2 size={16} aria-hidden />}
          <span>{melding.tekst}</span>
        </div>
      ) : null}

      {overzicht ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 10 }}>
            <div style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--line, rgba(148,163,184,0.3))' }}>
              <small>{t('Активні підключення (усього)', 'Actieve koppelingen (totaal)')}</small>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {overzicht.statistiek.totaalKoppelingen}
              </div>
              <small>
                {t(
                  `Особисті: ${overzicht.statistiek.priveKoppelingen} · Технічні: ${overzicht.statistiek.technischeKoppelingen}`,
                  `Persoonlijk: ${overzicht.statistiek.priveKoppelingen} · Technisch: ${overzicht.statistiek.technischeKoppelingen}`,
                )}
              </small>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--line, rgba(148,163,184,0.3))' }}>
              <small>{t('Способи входу та сховище ключів', 'Aanmeldroutes en sleutelkluis')}</small>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <span className="gh-chip">{auth?.eenklikManifest ? '✓ Manifest' : '— Manifest'}</span>
                <span className="gh-chip">{auth?.eigenOauthInKluis || auth?.platformOauth ? '✓ OAuth' : '○ OAuth'}</span>
                <span className="gh-chip">{auth?.githubAppInKluis ? '✓ GitHub App' : '○ GitHub App'}</span>
                <span className="gh-chip">{auth?.persoonlijkeSleutelInKluis ? '✓ PAT' : '○ PAT'}</span>
              </div>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--line, rgba(148,163,184,0.3))' }}>
              <small>{t('Приймач випусків із GitHub', 'Release-ontvanger van GitHub')}</small>
              <div style={{ fontWeight: 600, marginTop: 2 }}>
                {overzicht.uitrolOntvangst?.repo || t('Не призначено', 'Niet ingesteld')}
              </div>
              <small>
                {overzicht.uitrolOntvangst
                  ? t(
                      `Вебгачок: ${overzicht.uitrolOntvangst.webhookAan ? 'увімкнено' : 'вимкнено'} · Отримано: ${overzicht.uitrolOntvangst.ontvangenAantal}`,
                      `Webhook: ${overzicht.uitrolOntvangst.webhookAan ? 'aan' : 'uit'} · Ontvangen: ${overzicht.uitrolOntvangst.ontvangenAantal}`,
                    )
                  : t('Керується у розділі Розгортання', 'Wordt beheerd onder Uitrol')}
              </small>
            </div>
          </div>

          {overzicht.koppelingen.length > 0 ? (
            <div style={{ display: 'grid', gap: 8 }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={15} aria-hidden />
                {t('Зареєстровані підключення просторів (аварійне відкликання)', 'Geregistreerde ruimtekoppelingen (noodintrekking)')}
              </strong>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                {overzicht.koppelingen.map((k) => (
                  <li
                    key={k.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid var(--line, rgba(148,163,184,0.3))',
                    }}
                  >
                    <div>
                      <strong>@{k.login || '—'}</strong>{' '}
                      <small>
                        ({k.pad.toUpperCase()} · {k.ruimte === 'technisch' ? t('технічний простір', 'technische ruimte') : t('особистий простір', 'persoonlijke ruimte')})
                      </small>
                      {k.scopes.length > 0 ? (
                        <div style={{ fontSize: '.78rem', opacity: 0.8 }}>{k.scopes.join(', ')}</div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="il-knop"
                      disabled={bezigSleutel === k.id}
                      onClick={() => void trekKoppelingIn(k)}
                    >
                      {bezigSleutel === k.id ? <Loader2 size={13} className="gh-spin" aria-hidden /> : <Unplug size={13} aria-hidden />}
                      {t('Відкликати доступ', 'Toegang intrekken')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {overzicht.recenteAudit.length > 0 ? (
            <details>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                {t(`Останні події аудиту GitHub (${overzicht.recenteAudit.length})`, `Recente GitHub-auditgebeurtenissen (${overzicht.recenteAudit.length})`)}
              </summary>
              <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4, fontSize: '.82rem' }}>
                {overzicht.recenteAudit.slice(0, 12).map((a) => (
                  <li
                    key={a.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '5px 8px',
                      borderRadius: 8,
                      border: '1px solid var(--line, rgba(148,163,184,0.2))',
                    }}
                  >
                    <code>{a.action}</code>
                    <span>{a.outcome}</span>
                    <span style={{ opacity: 0.75 }}>{a.createdAt ? new Date(a.createdAt).toLocaleString() : ''}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
