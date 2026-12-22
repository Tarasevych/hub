// Hub → tabblad «Нотатки».
// OPRUIM-001: зафіксовано єдину сучасну сторінку NotitiesPagina без застарілої гілки HubNotesOud і hub-notities.css;
// чисті утиліти HubNotitie та hubNotities збережено для сумісності.
import { Suspense, lazy } from 'react';
import { HUB_ETIKET } from '../shared/notities-model';
import { SkeletBlok } from './platform/SkeletBlok';
import './notities/notities-maquette.css';

const NotitiesPagina = lazy(() => import('./notities/NotitiesPagina'));

export type HubNotitie = { id: string; title: string; body: string; tags: string[]; author: string; createdAt: string; updatedAt: string };

/** Zuiver: alleen hub-notities (etiket 'hub'), nieuwste eerst. */
export const hubNotities = (notes: readonly HubNotitie[] | null | undefined): HubNotitie[] =>
  (notes ?? []).filter((n) => (n.tags ?? []).includes(HUB_ETIKET)).sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));

export default function HubNotes({ lang }: { lang: 'uk' | 'nl' }) {
  const skelet = (
    <section className='vn' data-vn-pagina='laden' aria-busy='true' aria-label={lang === 'uk' ? 'Завантаження...' : 'Laden...'}>
      <p className='sr-only' role='status'>{lang === 'uk' ? 'Завантаження...' : 'Laden...'}</p>
      <SkeletBlok lang={lang} variant='kaarten' aantal={3} hoogte={104} />
    </section>
  );
  return <Suspense fallback={skelet}><NotitiesPagina lang={lang} /></Suspense>;
}
