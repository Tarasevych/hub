// Допоміжне чисте зчитування коду спільного посилання хмари без підтягування всього довідника cloud-vnext-model.ts у холодний старт.
// Zuivere hulpfunctie voor gedeelde cloud-koppelingscodes zonder de volledige cloud-vnext-model.ts in de koude start te trekken.

const KOPPELING_CODE_PATROON = /^[A-Za-z0-9_-]{16,96}$/;

/** Haalt de gedeelde koppelingscode uit `/gedeeld/<code>` of `?koppeling=<code>`. Puur, geen DOM. */
export function leesGedeeldKoppelingUitPadOfZoek(pathname: string, search: string): string {
  const delen = String(pathname || '/')
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
  if ((delen[0] === 'gedeeld' || delen[0] === 'shared') && delen[1] && KOPPELING_CODE_PATROON.test(delen[1])) {
    return delen[1];
  }
  const q = new URLSearchParams(String(search || ''));
  const k = String(q.get('koppeling') || '').trim();
  return KOPPELING_CODE_PATROON.test(k) ? k : '';
}
