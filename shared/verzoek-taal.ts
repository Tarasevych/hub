// Двомовний вибір мови HTTP-запиту (uk / nl) без англійської прози (movnyi-zakon).
// Bepaalt de gewenste verzoektaal (uk / nl) uit X-Taal, cookie of Accept-Language.

export type VerzoekTaal = 'uk' | 'nl';

function leesHeaderWaarde(
  headers: Readonly<Record<string, string | string[] | undefined>> | null | undefined,
  naam: string,
): string {
  if (!headers) return '';
  const direct = headers[naam] ?? headers[naam.toLowerCase()];
  if (Array.isArray(direct)) return String(direct[0] || '');
  if (typeof direct === 'string') return direct;
  const doel = naam.toLowerCase();
  for (const [sleutel, waarde] of Object.entries(headers)) {
    if (sleutel.toLowerCase() === doel) {
      return Array.isArray(waarde) ? String(waarde[0] || '') : String(waarde || '');
    }
  }
  return '';
}

export function leesVerzoekTaal(
  headers: Readonly<Record<string, string | string[] | undefined>> | null | undefined,
  terugval: VerzoekTaal = 'uk',
): VerzoekTaal {
  const xTaal = leesHeaderWaarde(headers, 'x-taal').trim().toLowerCase();
  if (xTaal === 'nl' || xTaal.startsWith('nl-')) return 'nl';
  if (xTaal === 'uk' || xTaal.startsWith('uk-')) return 'uk';

  const cookie = leesHeaderWaarde(headers, 'cookie');
  const cookieMatch = /(?:^|;\s*)(?:mijnruimte_taal|mr_taal|mr_lang|taal)=(nl|uk)\b/i.exec(cookie);
  if (cookieMatch) return cookieMatch[1]!.toLowerCase() === 'nl' ? 'nl' : 'uk';

  const accept = leesHeaderWaarde(headers, 'accept-language').toLowerCase();
  if (accept) {
    const idxNl = accept.search(/\bnl\b/);
    const idxUk = accept.search(/\buk\b/);
    if (idxNl >= 0 && (idxUk < 0 || idxNl < idxUk)) return 'nl';
    if (idxUk >= 0) return 'uk';
  }
  return terugval;
}

export function kiesTaalTekst(taal: VerzoekTaal, uk: string, nl: string): string {
  return taal === 'nl' ? nl : uk;
}
