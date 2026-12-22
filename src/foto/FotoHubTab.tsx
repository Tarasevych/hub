// UI-002: «Мій простір» → «Фото». OPRUIM-001: зафіксовано єдину сторінку FotoPagina без OudeFotos.
import { Suspense, lazy } from 'react';
import type { Lang } from '../cloud-vnext/tekst';
import './foto.css';
import './foto-maquette.css';

const FotoPagina = lazy(() => import('./FotoPagina'));

export default function FotoHubTab({ lang }: { lang: Lang; vlaggen?: { foto: boolean; menu: boolean } }) {
  const laden = <p className='foto-hint' role='status' aria-busy='true'>{lang === 'uk' ? 'Завантаження…' : 'Laden…'}</p>;
  return <Suspense fallback={laden}><FotoPagina lang={lang} /></Suspense>;
}
