// Poort voor de bijlageviewer v2 in MailWerkruimte.tsx: kiest per vlag `bijlage-viewer-v2` en weergavekeuze de oude kop
// of de nieuwe werkbalk, en geeft de actieve v2-stand via context door aan de inhoud (PDF-balk v2).
import { Suspense, lazy, type ReactNode } from 'react';
import { WEERGAVE_VLAG, grootteTekst } from '../bijlage-weergave/soort';
import { useVlag } from '../functievlag-lezen';
import type { WerkbalkProps } from './BijlageWerkbalk';
import { BijlageV2Context, useBijlageV2Vlag } from './vlag';

const BijlageWerkbalk = lazy(() => import('./BijlageWerkbalk'));

export function BijlageV2Kop({ oud, grootteBytes, ...p }: Omit<WerkbalkProps, 'grootte'> & { oud: ReactNode; grootteBytes: number }) {
  const v2Vlag = useBijlageV2Vlag();
  const gedeeldVlag = useVlag(WEERGAVE_VLAG, false);
  const aan = v2Vlag || gedeeldVlag;
  if (!aan) return <>{oud}</>;
  return (
    <Suspense fallback={null}>
      <BijlageWerkbalk {...p} grootteBytes={grootteBytes} grootte={grootteTekst(Number(grootteBytes || 0), p.lang)} />
    </Suspense>
  );
}

export function BijlageV2Omhulsel({ children }: { children: ReactNode }) {
  const v2Vlag = useBijlageV2Vlag();
  const gedeeldVlag = useVlag(WEERGAVE_VLAG, false);
  const aan = v2Vlag || gedeeldVlag;
  return <BijlageV2Context.Provider value={aan}>{children}</BijlageV2Context.Provider>;
}
