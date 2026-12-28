// IDENTITEIT-015: легкий довідник способів входу без Google та зчитування коду повернення (?aanmeld_fout= / ?extern_keuze=) без важких криптографічних залежностей на холодному старті.
// Lichtgewicht hulpfuncties voor aanmelden zonder Google bij koude start.
import { useEffect, useState } from 'react';

type Lang = 'uk' | 'nl';
const tr = (lang: Lang, uk: string, nl: string) => (lang === 'nl' ? nl : uk);

export type ZonderGoogleId = 'passkey' | 'wachtwoord' | 'email_code' | 'github' | 'microsoft' | 'discord' | 'apple';
export const ZONDER_GOOGLE: readonly ZonderGoogleId[] = ['passkey', 'wachtwoord', 'email_code', 'github', 'microsoft', 'discord', 'apple'];

let laatsteTerugCode = '';
export const leesLaatsteTerugCode = (): string => laatsteTerugCode;

export const heeftExternKeuze = (): boolean => {
  try {
    return typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('extern_keuze'));
  } catch {
    return false;
  }
};

const alsFout = (code: string) => ({ message: code, response: { data: { error: code } } });
const standaardTekst = (lang: Lang): string =>
  tr(lang, 'Вхід не вдався. Спробуйте ще раз або іншим способом.', 'Aanmelden is niet gelukt. Probeer opnieuw of op een andere manier.');

/** Помилка, з якою провайдер повернув людину на сторінку входу (?aanmeld_fout=…); параметр одразу прибирається з адреси. */
export function useTerugFout(lang: Lang): string {
  const [fout, setFout] = useState('');
  useEffect(() => {
    let actief = true;
    try {
      const u = new URL(location.href);
      const code = u.searchParams.get('aanmeld_fout');
      if (!code) return;
      u.searchParams.delete('aanmeld_fout');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      const schoon = code.replace(/[^A-Za-z_]/g, '').slice(0, 40);
      laatsteTerugCode = schoon;
      setFout(standaardTekst(lang));
      void import('../weigeringen')
        .then(({ aanmeldWeigering }) => {
          if (!actief) return;
          const p = aanmeldWeigering(alsFout(schoon));
          if (p) setFout(lang === 'nl' ? p[1] : p[0]);
        })
        .catch(() => undefined);
    } catch { /* zonder adresbalk */ }
    return () => {
      actief = false;
    };
  }, [lang]);
  return fout;
}
