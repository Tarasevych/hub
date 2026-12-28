// Чисті допоміжні функції розбору, форматування та дедуплікації рядків отримувачів пошти (MAILGROEP-002).
import { adressenGeldig } from '../mail-adressen';
export { adressenGeldig };

export type OntvangerRol = 'to' | 'cc' | 'bcc';

export type OntvangerChipItem = {
  id: string;
  naam: string;
  email: string;
  ruw: string;
  geldig: boolean;
};

export function splitsOntvangerTokens(waarde: string): string[] {
  const out: string[] = [];
  let buf = '';
  let inQuotes = false;
  let depth = 0;
  for (let i = 0; i < waarde.length; i += 1) {
    const ch = waarde[i];
    if (ch === '"' && waarde[i - 1] !== '\\') {
      inQuotes = !inQuotes;
      buf += ch;
      continue;
    }
    if (!inQuotes) {
      if (ch === '<') depth += 1;
      else if (ch === '>' && depth > 0) depth -= 1;
      else if ((ch === ',' || ch === ';') && depth === 0) {
        const clean = buf.trim();
        if (clean) out.push(clean);
        buf = '';
        continue;
      }
    }
    buf += ch;
  }
  const rest = buf.trim();
  if (rest) out.push(rest);
  return out;
}

export function ontleedEenOntvanger(rawToken: string, idx = 0): OntvangerChipItem | null {
  const clean = String(rawToken || '').trim();
  if (!clean) return null;
  const hoek = /^(.*)<\s*([^<>\s]+@[^<>\s]+\.[^<>\s]{2,})\s*>$/.exec(clean);
  if (hoek) {
    const naam = hoek[1].trim().replace(/^["']|["']$/g, '').trim();
    const email = hoek[2].trim().toLowerCase();
    return {
      id: `${email}:${idx}`,
      naam,
      email,
      ruw: clean,
      geldig: adressenGeldig(email),
    };
  }
  const geldig = adressenGeldig(clean);
  const email = geldig ? clean.toLowerCase() : clean;
  return {
    id: `${email}:${idx}`,
    naam: '',
    email,
    ruw: clean,
    geldig,
  };
}

export function ontleedOntvangerTekst(waarde: string): OntvangerChipItem[] {
  return splitsOntvangerTokens(String(waarde || ''))
    .map((tok, i) => ontleedEenOntvanger(tok, i))
    .filter((item): item is OntvangerChipItem => Boolean(item));
}

export function formatteerOntvangerItem(item: {
  naam?: string;
  email: string;
  geldig?: boolean;
  ruw?: string;
}): string {
  if (item.geldig === false && item.ruw) return item.ruw.trim();
  const mail = String(item.email || '').trim();
  if (!mail) return '';
  const naam = String(item.naam || '').trim();
  if (naam && naam.toLowerCase() !== mail.toLowerCase()) {
    return `${naam} <${mail}>`;
  }
  return mail;
}

export function combineerOntvangerTekst(
  items: readonly OntvangerChipItem[],
  invoerTekst = '',
): string {
  const delen = items.map((x) => formatteerOntvangerItem(x)).filter(Boolean);
  const extra = String(invoerTekst || '').trim();
  if (extra) delen.push(extra);
  return delen.join(', ');
}

export function verrijkOntvangerMetNaam(email: string, naam: string): string {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanNaam = String(naam || '').trim();
  return cleanNaam && cleanNaam.toLowerCase() !== cleanEmail ? `${cleanNaam} <${cleanEmail}>` : cleanEmail;
}

export function voegOntvangerToeAanTekst(
  waarde: string,
  nieuw: { naam?: string; email: string },
): string {
  const targetEmail = String(nieuw.email || '').trim().toLowerCase();
  if (!targetEmail) return waarde;
  const items = ontleedOntvangerTekst(waarde);
  if (items.some((x) => x.email.toLowerCase() === targetEmail)) {
    const cleanNaam = String(nieuw.naam || '').trim();
    if (!cleanNaam) return combineerOntvangerTekst(items);
    const updated = items.map((x) =>
      x.email.toLowerCase() === targetEmail && !x.naam ? { ...x, naam: cleanNaam } : x,
    );
    return combineerOntvangerTekst(updated);
  }
  return combineerOntvangerTekst([
    ...items,
    {
      id: `${targetEmail}:${items.length}`,
      naam: String(nieuw.naam || '').trim(),
      email: targetEmail,
      ruw: formatteerOntvangerItem({ naam: nieuw.naam, email: targetEmail }),
      geldig: adressenGeldig(targetEmail),
    },
  ]);
}

export function verwijderOntvangerUitTekst(waarde: string, email: string): string {
  const target = String(email || '').trim().toLowerCase();
  const rest = ontleedOntvangerTekst(waarde).filter((x) => x.email.toLowerCase() !== target);
  return combineerOntvangerTekst(rest);
}

export function voegOntvangerTekstenSamen(basis: string, extra: string, alBekend?: ReadonlySet<string>): string {
  let out = String(basis || '');
  for (const item of ontleedOntvangerTekst(extra)) {
    if (!item.email) continue;
    const norm = item.email.toLowerCase();
    if (alBekend?.has(norm)) continue;
    out = voegOntvangerToeAanTekst(out, { naam: item.naam, email: norm });
  }
  return out;
}
