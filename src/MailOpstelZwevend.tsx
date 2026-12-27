import { MailPlus } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { registerZone, queueRecompute, bindAvoidanceListeners } from './zwevend-ontwijking';
// PERF-001 / ONTWERP-001: het opstelvenster (ProseMirror, ~600 KB + mail-lezer-opstel.css) wordt pas geladen zodra de gebruiker op
// «Написати лист» klikt of een eerder geopend lokaal concept (leesConcept) wordt hersteld.
const MailNewMessageDialog = lazy(() => import('./MailNieuwBerichtDialoog'));
import { Plek } from './plaatsing/Plek';
import './mail/mail-kern.css';
import './toegankelijk.css';

import { useIsMaquette } from './thema/gebruikThema';
import { loadMailGoogleAccountsCached } from './mail-aanbieder-toestand';
import { conceptScope, leesConcept } from './mail-concept-lokaal';
import { huidigeRuimte } from './tech/ruimtes/ruimte-signaal';

type Props = {
  lang: 'uk' | 'nl';
  sourceOrigin: string;
  tabContext: string;
  ownerUserId: string;
  sessionReady: boolean;
};

function isZijbalkOpstelKnopZichtbaar(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.innerWidth <= 640) return false;
  const chrome = document.querySelector('.canonical-chrome');
  if (!chrome) return false;
  if (chrome.classList.contains('sidebar-drawer-mode')) return false;
  if (chrome.getAttribute('data-focus-mode') === 'mail') return false;
  const dock = chrome.getAttribute('data-dock');
  if (dock === 'boven' || dock === 'onder') return false;
  const pil = chrome.querySelector<HTMLElement>('.canonical-sidebar .mail-compose-pill');
  if (!pil) return false;
  const rect = pil.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0;
}

export default function MailComposeFloat(p: Props) {
  const isMaquette = useIsMaquette();
  const t = (uk: string, nl: string) => (p.lang === 'uk' ? uk : nl);
  const [accountId, setAccountId] = useState('');
  const [actieveEmail, setActieveEmail] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeGeladen, setComposeGeladen] = useState(false);
  const [zijbalkKnopZichtbaar, setZijbalkKnopZichtbaar] = useState(() => isZijbalkOpstelKnopZichtbaar());
  const composeRef = useRef<HTMLButtonElement | null>(null);
  const composeRectGetter = useCallback(() => composeRef.current?.getBoundingClientRect() || null, []);

  const context = { service: 'mail', sourceOrigin: p.sourceOrigin, tabContext: p.tabContext };

  useEffect(() => {
    try {
      localStorage.removeItem('tsv:mail-compose-float-pos-v2');
    } catch {
      /* geen opslag */
    }
  }, []);

  // Load active account
  useEffect(() => {
    if (!p.sessionReady) return;
    let cancelled = false;
    type GoogleAccountsResp = {
      activeAccountId?: string;
      account?: { id?: string; email?: string };
      accounts?: Array<{ id?: string; email?: string }>;
    };
    const haalAccount = async () => {
      try {
        const data = await loadMailGoogleAccountsCached<GoogleAccountsResp>(
          context,
          async () => {
            const { api } = await import('./platform/client');
            const response = await api.post('/api/owner/mail/google-suite/accounts', context);
            return response.data as GoogleAccountsResp;
          },
          false,
          p.ownerUserId,
        );
        if (!cancelled) {
          const id = String(data?.activeAccountId || data?.account?.id || data?.accounts?.[0]?.id || '');
          const gevonden = data?.accounts?.find((a) => a.id === id) || data?.account || data?.accounts?.[0];
          setAccountId(id);
          setActieveEmail(String(gevonden?.email || ''));
        }
      } catch {}
    };
    void haalAccount();
    const onAccount = () => {
      void haalAccount();
    };
    window.addEventListener('tsv:mail-account-changed', onAccount);
    return () => {
      cancelled = true;
      window.removeEventListener('tsv:mail-account-changed', onAccount);
    };
  }, [p.sessionReady, p.ownerUserId, p.sourceOrigin, p.tabContext]);

  // Controleer of er een open lokaal concept klaarstaat om direct te herstellen
  useEffect(() => {
    if (!accountId || composeGeladen) return;
    const ruimte = huidigeRuimte();
    const hersteld =
      (actieveEmail && leesConcept(conceptScope(actieveEmail, ruimte))?.open) ||
      leesConcept(conceptScope(accountId, ruimte))?.open;
    if (hersteld) {
      setComposeGeladen(true);
      setComposeOpen(true);
    }
  }, [accountId, actieveEmail, composeGeladen]);

  // Listen for open-compose from sidebar pill
  useEffect(() => {
    const open = () => {
      setComposeGeladen(true);
      setComposeOpen(true);
    };
    window.addEventListener('mail:open-compose', open);
    return () => window.removeEventListener('mail:open-compose', open);
  }, []);

  // Houd bij of de primaire knop «Написати лист» al zichtbaar is in de linker zijbalk (ONTWERP-001 4.5: geen twee blauwe CTA's tegelijk)
  useEffect(() => {
    const controleer = () => setZijbalkKnopZichtbaar(isZijbalkOpstelKnopZichtbaar());
    controleer();
    const t1 = window.setTimeout(controleer, 120);
    window.addEventListener('resize', controleer, { passive: true });
    const chrome = document.querySelector('.canonical-chrome');
    const obs = chrome
      ? new MutationObserver(() => controleer())
      : null;
    obs?.observe(chrome!, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ['class', 'data-focus-mode', 'data-dock'],
    });
    return () => {
      window.clearTimeout(t1);
      window.removeEventListener('resize', controleer);
      obs?.disconnect();
    };
  }, [accountId]);

  useEffect(() => {
    if (!accountId || zijbalkKnopZichtbaar) return;
    const unbindListeners = bindAvoidanceListeners();
    const unregisterButton = registerZone({ id: 'mail-compose-float', priority: 100, kind: 'float', getRect: composeRectGetter, fallbacks: [] });
    queueRecompute();
    return () => {
      unbindListeners();
      unregisterButton();
    };
  }, [accountId, composeRectGetter, zijbalkKnopZichtbaar]);

  if (!p.sessionReady || !accountId) return null;

  return (
    <>
      {!zijbalkKnopZichtbaar && (
        <Plek knop='opstellen'>
          {(vorm) => (
            <button
              type='button'
              ref={composeRef}
              className='mail-compose-float'
              data-maquette={isMaquette ? 'ja' : undefined}
              data-mail-compose-float='1'
              data-vorm={vorm}
              disabled={!accountId}
              aria-label={t('Написати новий лист', 'Nieuw bericht schrijven')}
              title={t('Написати новий лист', 'Nieuw bericht schrijven')}
              onClick={() => {
                setComposeGeladen(true);
                setComposeOpen(true);
              }}
            >
              <MailPlus aria-hidden='true' />
              {vorm === 'rij' && <span className='plaats-rij-label'>{t('Написати', 'Nieuw bericht')}</span>}
            </button>
          )}
        </Plek>
      )}
      {(composeOpen || composeGeladen) &&
        createPortal(
          <Suspense fallback={null}><MailNewMessageDialog
            lang={p.lang}
            open={composeOpen}
            accountId={accountId}
            context={context}
            onClose={() => setComposeOpen(false)}
            onOpen={() => {
              setComposeGeladen(true);
              setComposeOpen(true);
            }}
            onSent={() => {}}
          /></Suspense>,
          document.body,
        )}
    </>
  );
}
