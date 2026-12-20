import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { ArrowUpRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { canonicalNavigationUrl, type TargetService } from '../canoniek-navigatie';
import MerkLogo from '../merk/MerkLogo';
import { api } from '../platform/client';
import { useVlag } from '../functievlag-lezen';
import { TELEGRAM_CENTRUM_VLAG } from '../../shared/telegram-centrum-model';
import { ecosystemTabContext } from '../tab-context';
import './integraties.css';

type Lang = 'uk' | 'nl';
type KlantStatus = 'verbonden' | 'klaar' | 'niet-ingesteld' | 'uitgeschakeld';

type KlantItem = {
  id: string;
  naam: { uk: string; nl: string };
  merk: string;
  status: KlantStatus;
  samenvatting: { uk: string; nl: string };
  aantal?: number;
  doel: { dienst: string; tab: string; anker?: string };
};

type KlantCategorie = {
  id: 'identiteit' | 'ai' | 'diensten' | 'api-kluis';
  titel: { uk: string; nl: string };
  omschrijving: { uk: string; nl: string };
  items: KlantItem[];
};

type KlantOverzichtAntwoord = {
  ok: true;
  heeftApiRecht: boolean;
  kanBeheer: boolean;
  beleidIds: string[];
  categorieen: KlantCategorie[];
};

const tr = (lang: Lang, uk: string, nl: string) => (lang === 'uk' ? uk : nl);

const STATUS_TEKST: Record<KlantStatus, { uk: string; nl: string }> = {
  verbonden: { uk: 'Підключено', nl: 'Verbonden' },
  klaar: { uk: 'Можна підключити', nl: 'Klaar om te koppelen' },
  uitgeschakeld: { uk: 'Вимкнено адміністратором', nl: 'Uitgeschakeld door beheerder' },
  'niet-ingesteld': { uk: 'Не налаштовано адміністратором', nl: 'Nog niet ingesteld door de beheerder' },
};

const STATUS_STIJL: Record<KlantStatus, CSSProperties> = {
  verbonden: {
    background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
    color: 'var(--text)',
    borderColor: 'color-mix(in srgb, var(--accent) 42%, var(--border))',
  },
  klaar: {
    background: 'var(--surface)',
    color: 'var(--text)',
    borderColor: 'var(--border)',
  },
  uitgeschakeld: {
    background: 'var(--surface)',
    color: 'var(--muted)',
    borderColor: 'var(--border)',
  },
  'niet-ingesteld': {
    background: 'var(--surface)',
    color: 'var(--muted)',
    borderColor: 'var(--border)',
  },
};

function doelAdres(doel: KlantItem['doel'], lang: Lang): string {
  try {
    const base = canonicalNavigationUrl(doel.dienst as TargetService, doel.tab, lang);
    return doel.anker ? `${base}#${doel.anker}` : base;
  } catch {
    return '#';
  }
}

export default function KlantIntegratieOverzicht({ lang }: { lang: Lang }) {
  const telegramCentrumAan = useVlag(TELEGRAM_CENTRUM_VLAG, false);
  const [data, setData] = useState<KlantOverzichtAntwoord | null>(null);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState<string | null>(null);

  const laad = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const antwoord = await api.post('/api/owner/integraties/klant-overzicht', {
        service: 'hub',
        tabContext: ecosystemTabContext(),
        sourceOrigin: location.origin,
      });
      setData(antwoord.data as KlantOverzichtAntwoord);
    } catch {
      setFout(
        tr(
          lang,
          'Не вдалося завантажити ваші підключення. Спробуйте оновити сторінку.',
          'De koppelingen konden niet worden geladen. Vernieuw de pagina en probeer het opnieuw.',
        ),
      );
    } finally {
      setLaden(false);
    }
  }, [lang]);

  useEffect(() => {
    void laad();
  }, [laad]);

  return (
    <section
      aria-label={tr(lang, 'Інтеграції та підключення', 'Integraties en koppelingen')}
      style={{ display: 'grid', gap: '20px', color: 'var(--text)' }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '16px 20px',
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: '14px',
        }}
      >
        <div style={{ display: 'grid', gap: '4px' }}>
          <h2 style={{ margin: 0, fontSize: '1.12rem', color: 'var(--text)' }}>
            {tr(lang, 'Усі ваші підключення в одному місці', 'Al uw koppelingen op één plek')}
          </h2>
          <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--muted)' }}>
            {tr(
              lang,
              'Обирайте та керуйте підключеними способами входу, ШІ-помічниками, хмарними сервісами та ключами.',
              'Beheer hier uw aanmeldmethoden, AI-assistenten, clouddiensten en sleutels zonder technische omwegen.',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void laad()}
          disabled={laden}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 14px',
            borderRadius: '10px',
            border: '1px solid var(--border)',
            background: 'var(--bg)',
            color: 'var(--text)',
            cursor: laden ? 'wait' : 'pointer',
            fontWeight: 500,
          }}
        >
          <RefreshCw size={15} />
          <span>{tr(lang, 'Оновити стан', 'Status vernieuwen')}</span>
        </button>
      </header>

      {fout && (
        <div
          role="alert"
          style={{
            padding: '14px 16px',
            borderRadius: '12px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text)',
          }}
        >
          {fout}
        </div>
      )}

      {laden && !data ? (
        <div
          style={{
            padding: '24px',
            borderRadius: '14px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--muted)',
          }}
        >
          {tr(lang, 'Перевіряємо ваші підключення…', 'Uw koppelingen worden gecontroleerd…')}
        </div>
      ) : null}

      {data?.categorieen.map((cat) => {
        if (cat.id === 'api-kluis' && !data.heeftApiRecht && cat.items.length === 0) {
          return null;
        }
        return (
          <section
            key={cat.id}
            style={{
              display: 'grid',
              gap: '12px',
              padding: '18px 20px',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
            }}
          >
            <div style={{ display: 'grid', gap: '4px' }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', color: 'var(--text)' }}>{cat.titel[lang]}</h3>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--muted)' }}>{cat.omschrijving[lang]}</p>
            </div>

            {cat.id === 'api-kluis' && !data.heeftApiRecht ? (
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--muted)' }}>
                {tr(
                  lang,
                  'Сховище ключів та API-підключення доступні після надання API-доступу.',
                  'De sleutelkluis en API-koppelingen worden zichtbaar zodra API-toegang is toegekend.',
                )}
              </p>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: '12px',
                }}
              >
                {cat.items.map((item) => {
                  const href = doelAdres(item.doel, lang);
                  const kanOpenen = item.status === 'verbonden' || item.status === 'klaar';
                  return (
                    <article
                      key={item.id}
                      style={{
                        display: 'grid',
                        gap: '10px',
                        padding: '14px',
                        borderRadius: '12px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <MerkLogo id={item.id} naam={item.naam[lang]} logo={item.merk} maat={34} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.96rem', color: 'var(--text)' }}>
                            {item.naam[lang]}
                          </div>
                          {typeof item.aantal === 'number' && item.aantal > 0 ? (
                            <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                              {tr(lang, `Підключено: ${item.aantal}`, `Gekoppeld: ${item.aantal}`)}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--muted)', lineHeight: 1.4 }}>
                        {item.samenvatting[lang]}
                      </p>

                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          marginTop: 'auto',
                        }}
                      >
                        <span
                          style={{
                            ...STATUS_STIJL[item.status],
                            display: 'inline-block',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            border: '1px solid var(--border)',
                            fontSize: '0.78rem',
                            fontWeight: 500,
                          }}
                        >
                          {STATUS_TEKST[item.status][lang]}
                        </span>

                        {kanOpenen ? (
                          <a
                            href={href}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '0.84rem',
                              fontWeight: 600,
                              color: 'var(--text)',
                              textDecoration: 'underline',
                              textUnderlineOffset: '3px',
                            }}
                          >
                            <span>
                              {item.status === 'verbonden'
                                ? tr(lang, 'Відкрити', 'Openen')
                                : tr(lang, 'Підключити', 'Koppelen')}
                            </span>
                            <ArrowUpRight size={14} />
                          </a>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {telegramCentrumAan ? (
        <section
          aria-label={tr(lang, 'Телеграм-центр', 'Telegram-centrum')}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '16px 20px',
            borderRadius: '14px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
          }}
        >
          <div style={{ display: 'grid', gap: '4px' }}>
            <strong style={{ fontSize: '0.98rem', color: 'var(--text)' }}>
              {tr(lang, 'Телеграм-центр, канали та автономний ШІ-бот', 'Telegram-centrum, kanalen & autonome AI-bot')}
            </strong>
            <span style={{ fontSize: '0.86rem', color: 'var(--muted)' }}>
              {tr(
                lang,
                '24/7 вебхуки ботів, канали й гілки, двосторонні ідеї та чеклисти, радар новин і зв’язок із ШІ-агентами.',
                '24/7 botwebhooks, kanalen en topics, tweerichtings-ideeën & checklists, nieuwsradar en AI-agenten.',
              )}
            </span>
          </div>
          <a
            href={canonicalNavigationUrl('ai', 'telegram', lang)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.88rem',
              fontWeight: 600,
              color: 'var(--text)',
              textDecoration: 'underline',
              textUnderlineOffset: '3px',
            }}
          >
            <span>{tr(lang, 'Відкрити Телеграм-центр', 'Telegram-centrum openen')}</span>
            <ArrowUpRight size={15} />
          </a>
        </section>
      ) : null}

      {data?.kanBeheer ? (
        <aside
          aria-label={tr(lang, 'Налаштування адміністратора', 'Beheerinstellingen')}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 18px',
            borderRadius: '12px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--muted)', fontSize: '0.88rem' }}>
            <ShieldCheck size={16} />
            <span>
              {tr(
                lang,
                'Політика платформи, клієнтські секрети провайдерів та допуски налаштовуються в адмін-консолі.',
                'Platformbeleid, providergeheimen en toegangsregels stelt u in via de beheerconsole.',
              )}
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            <a
              href={canonicalNavigationUrl('admin', 'sso', lang)}
              style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text)' }}
            >
              {tr(lang, 'SSO та вхід', 'SSO en aanmelden')}
            </a>
            <a
              href={canonicalNavigationUrl('admin', 'directories', lang)}
              style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text)' }}
            >
              {tr(lang, 'Каталог провайдерів', 'Providercatalogus')}
            </a>
          </div>
        </aside>
      ) : null}
    </section>
  );
}
