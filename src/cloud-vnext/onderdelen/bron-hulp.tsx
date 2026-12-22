// Спільні допоміжні компоненти для сторінки підключень Cloud vNext (винесені з Integraties.tsx у межах OPRUIM-001).
// Gedeelde hulponderdelen voor de bronpagina van Cloud vNext (uit Integraties.tsx gehaald in OPRUIM-001).
import { Check, Minus, X } from 'lucide-react';
import type { CloudVnextAanbieder } from '../../../shared/cloud-vnext-model';
import type { IntegratiesUit } from '../cloud-client';
import { tr, type Lang } from '../tekst';
import MerkLogo from '../../merk/MerkLogo';

/** Statuswoord van een account, vertaald waar bekend; onbekende codes blijven zichtbaar (eerlijk, niets verzonnen). */
export const accountStatusTekst = (lang: Lang, status: string): string => {
  const map: Record<string, [string, string]> = {
    connected: ['підключено', 'gekoppeld'], reauth_required: ['потрібен повторний вхід', 'opnieuw aanmelden nodig'],
    disconnected: ['відключено', 'losgekoppeld'], disconnect_pending: ['відключення триває', 'loskoppelen bezig'],
    pending: ['очікує', 'wacht'], revoked: ['відкликано', 'ingetrokken'], not_connected: ['не підключено', 'niet gekoppeld'],
  };
  const p = map[status]; return p ? tr(lang, p[0], p[1]) : status;
};

/**
 * Checklist van de omgevingsvariabelen uit `vereist` (alleen 'sleutels-nodig'), met de LEVENDE m4-stand van de server.
 */
export function SleutelsChecklist({ lang, aanbieder, m4, beheer = false }: { lang: Lang; aanbieder: CloudVnextAanbieder; m4: IntegratiesUit['m4'] | null; beheer?: boolean }) {
  const rij = m4?.aanbieders.find((x) => x.id === aanbieder.id) || null;
  const standVan = (naam: string): 'ja' | 'nee' | 'onbekend' => {
    if (!m4) return 'onbekend';
    if (naam.endsWith('_CLIENT_ID') || naam.endsWith('_CLIENT_SECRET')) return rij ? (rij.sleutelsAanwezig ? 'ja' : 'nee') : 'onbekend';
    if (naam === 'CLOUD_M4_CONNECTIONS_STAGING') return m4.stagingAan ? 'ja' : 'nee';
    return 'onbekend';
  };
  if (!aanbieder.vereist?.length) return null;
  if (!beheer) {
    if (rij?.sleutelsAanwezig && m4?.stagingAan) return null;
    return (
      <div className='cvi-checklist' data-cvi-checklist={aanbieder.id}>
        <strong>{tr(lang, 'Потрібне налаштування адміністратором', 'Instelling door de beheerder vereist')}</strong>
        <p className='cvn-hint'>
          {tr(
            lang,
            'Цей сервіс ще не налаштовано адміністратором на сервері. Щойно адміністратор увімкне підключення, тут з’явиться кнопка входу.',
            'Deze dienst is nog niet ingesteld door de beheerder op de server. Zodra de beheerder de koppeling activeert, verschijnt hier de aanmeldknop.',
          )}
        </p>
      </div>
    );
  }
  return (
    <div className='cvi-checklist' data-cvi-checklist={aanbieder.id}>
      <strong>{tr(lang, 'Що потрібно від власника сервера', 'Wat de servereigenaar moet zetten')}</strong>
      <ul>
        {aanbieder.vereist.map((naam) => {
          const stand = standVan(naam);
          return (
            <li key={naam} className={`cvi-check is-${stand}`} data-cvi-env={naam} data-cvi-stand={stand}>
              {stand === 'ja' ? <Check aria-hidden='true' /> : stand === 'nee' ? <X aria-hidden='true' /> : <Minus aria-hidden='true' />}
              <code>{naam}</code>
              <span>{stand === 'ja' ? tr(lang, 'на сервері є', 'staat op de server') : stand === 'nee' ? tr(lang, 'на сервері немає', 'ontbreekt op de server') : tr(lang, 'цей маршрут не звітує', 'wordt hier niet gerapporteerd')}</span>
            </li>
          );
        })}
      </ul>
      <p className='cvn-hint'>{tr(lang, 'ID і SECRET сервер перевіряє як пару: ✗ означає, що принаймні один із двох порожній.', 'ID en SECRET controleert de server als paar: ✗ betekent dat minstens één van beide leeg is.')}</p>
    </div>
  );
}

/** REESTR-LOGO-001: het merk uit het ENE merkregister (src/merk); monogram alleen zonder merk met herkomst. */
export const Monogram = ({ tekst, merk, naam }: { tekst: string; merk?: string; naam?: string }) => merk
  ? <span className='cvi-monogram is-merk' aria-hidden='true'><MerkLogo id={merk} naam={naam || tekst} logo={merk} maat={28} /></span>
  : <span className='cvi-monogram' aria-hidden='true'>{tekst}</span>;
