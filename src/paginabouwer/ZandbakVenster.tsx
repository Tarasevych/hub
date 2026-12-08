// Paginabouwer — geïsoleerd venster voor interactieve HTML/CSS/JS-modules via Blob-URL.
// Gebruikt STRIKT <iframe sandbox="allow-scripts"> met enkelvoudige script-isolatie zonder oorsprongsdeling.
import { useEffect, useMemo, useState } from 'react';

export interface ZandbakVensterProps {
  html: string;
  css: string;
  js: string;
  titel?: string;
  hoogte?: number;
  className?: string;
}

function bouwZandbakDocument(html: string, css: string, js: string): string {
  const veiligeCss = String(css || '').replace(/<\/style/gi, '<\\/style');
  const veiligeHtml = String(html || '');
  const veiligeJs = String(js || '').replace(/<\/script/gi, '<\\/script');
  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data: https:; font-src data: https:;">',
    `<style>${veiligeCss}</style>`,
    '</head><body>',
    veiligeHtml,
    veiligeJs ? `<script>${veiligeJs}<\/script>` : '',
    '</body></html>',
  ].join('');
}

export default function ZandbakVenster({
  html,
  css,
  js,
  titel = 'Interactieve module',
  hoogte = 280,
  className = '',
}: ZandbakVensterProps) {
  const doc = useMemo(() => bouwZandbakDocument(html, css, js), [html, css, js]);
  const [blobUrl, setBlobUrl] = useState<string>('');

  useEffect(() => {
    if (typeof URL === 'undefined' || typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setBlobUrl('');
      return;
    }
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    };
  }, [doc]);

  const veiligeHoogte = Math.max(120, Math.min(1600, Math.round(Number(hoogte) || 280)));

  return (
    <iframe
      className={className ? `pb-zandbak-iframe ${className}` : 'pb-zandbak-iframe'}
      sandbox="allow-scripts"
      src={blobUrl || undefined}
      title={titel}
      style={{ height: `${veiligeHoogte}px` }}
    />
  );
}
