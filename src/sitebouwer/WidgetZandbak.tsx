// SITEBOUWER-001 + SITEBOUWER-009 — безпечна ізольована пісочниця віджетів у <iframe sandbox="allow-scripts"> через Blob URL.
// БЕЗ allow-same-origin і БЕЗ доступу до DOM, localStorage чи сесійних cookie порталу Mijn Ruimte.
import { useEffect, useMemo, useRef, useState } from 'react';
import { bouwZandbakHtml } from '../../shared/sitebouwer-compiler';

export interface WidgetZandbakProps {
  id: string;
  titel: string;
  html: string;
  css: string;
  js: string;
  startHoogte?: number;
}

export default function WidgetZandbak({ id, titel, html, css, js, startHoogte = 180 }: WidgetZandbakProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [hoogte, setHoogte] = useState<number>(Math.min(1200, Math.max(80, startHoogte)));

  useEffect(() => {
    setHoogte(Math.min(1200, Math.max(80, startHoogte)));
  }, [startHoogte]);

  const bronHtml = useMemo(() => bouwZandbakHtml({ id, html, css, js }), [id, html, css, js]);

  const blobUrl = useMemo(() => {
    const blob = new Blob([bronHtml], { type: 'text/html;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [bronHtml]);

  useEffect(() => () => URL.revokeObjectURL(blobUrl), [blobUrl]);

  useEffect(() => {
    const onBericht = (ev: MessageEvent) => {
      if (ev.source !== frameRef.current?.contentWindow) return;
      const d = ev.data as { type?: unknown; id?: unknown; hoogte?: unknown } | null;
      if (d?.type === 'sb-zandbak-hoogte' && d.id === id && typeof d.hoogte === 'number' && Number.isFinite(d.hoogte)) {
        setHoogte(Math.min(1600, Math.max(64, Math.ceil(d.hoogte))));
      }
    };
    window.addEventListener('message', onBericht);
    return () => window.removeEventListener('message', onBericht);
  }, [id]);

  return (
    <iframe
      ref={frameRef}
      className='sb-zandbak-frame'
      sandbox='allow-scripts'
      referrerPolicy='no-referrer'
      src={blobUrl}
      title={titel}
      style={{ height: `${hoogte}px` }}
    />
  );
}
