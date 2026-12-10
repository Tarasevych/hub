// PROACTIEF-002 (10.12.2026) — bronnen «пошта» voor de Proactieve AI-assistent: ALLEEN bestaande koppelingen.
//   • Gmail: verbondenAccounts/tokenVoor (backend/mail-afzender-bronnen.ts), format=metadata met From, Subject, Date — nooit de tekst;
//   • IMAP: mailImapLijst/mailImapBerichten (backend/mail-imap*.ts), hoogstens 50 koppen per ronde.
// Bron-id's: «mail:gmail:<accountId>» en «mail:imap:<koppelingId>». Uit elke kop maakt de assistent een klein pakket (onderwerp,
// afzenderdomein, datum, hoogstens 200 tekens begin); het adres van de afzender, de ontvangers en de tekst gaan nergens heen en worden niet bewaard.
import { fetchMetTijd, gmailFoutVan, tokenVoor, verbondenAccounts } from '../mail-afzender-bronnen';
import { mailImapBerichten } from '../mail-imap-lezen';
import { mailImapLijst } from '../mail-imap';
import { domeinVanAfzender } from './prijs-herkenning';
import type { ProactiefBron } from '../../shared/proactief/contract';

/** begin: hoogstens 200 tekens van het begin (Gmail «snippet»), alleen in het geheugen voor bedragen; nooit bewaard of gelogd.
 * Valt onder «lezen.koppen» (zie de uitleg van dat recht in shared/proactief/teksten.ts). */
export type MailKop = { id: string; onderwerp: string; afzenderDomein: string; datum: number; begin?: string };
export const MAIL_KOPPEN_MAX = 50;
const GELDIG = /^[A-Za-z0-9_.:@-]{1,120}$/;

type MailDeps = {
  bronnen: (userId: string) => Promise<ProactiefBron[]>;
  koppen: (userId: string, bron: string, sinds: number, max: number) => Promise<MailKop[]>;
};

async function echteBronnen(userId: string): Promise<ProactiefBron[]> {
  const uit: ProactiefBron[] = [];
  for (const a of await verbondenAccounts(userId).catch(() => [] as Array<{ id: string; email: string }>)) {
    if (GELDIG.test(a.id)) uit.push({ id: 'mail:gmail:' + a.id, soort: 'mail', label: a.email || 'Gmail', bruikbaar: true });
  }
  for (const k of await mailImapLijst(userId, 'prive').catch(() => [] as Array<{ id: string; adres: string; actief: boolean }>)) {
    if (!GELDIG.test(String(k.id))) continue;
    uit.push({ id: 'mail:imap:' + k.id, soort: 'mail', label: k.adres || 'IMAP', bruikbaar: k.actief !== false,
      ...(k.actief === false ? { reden: ['Скриньку IMAP вимкнено в налаштуваннях пошти.', 'De IMAP-postbus staat uit in de e-mailinstellingen.'] as const } : {}) });
  }
  return uit;
}

async function gmailKoppen(userId: string, accountId: string, sinds: number, max: number): Promise<MailKop[]> {
  const token = await tokenVoor(userId, accountId);
  const p = new URLSearchParams({ maxResults: String(max), includeSpamTrash: 'false', fields: 'messages/id', q: 'in:inbox after:' + Math.floor(sinds / 1000) });
  const r = await fetchMetTijd('https://gmail.googleapis.com/gmail/v1/users/me/messages?' + p, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error(await gmailFoutVan(r));
  const ids = (((await r.json()) as { messages?: Array<{ id?: string }> }).messages || []).map((m) => String(m.id || '')).filter((id) => /^[A-Za-z0-9_-]{1,200}$/.test(id)).slice(0, max);
  const uit: MailKop[] = [];
  for (const id of ids) {
    const q = new URLSearchParams({ format: 'metadata', fields: 'id,internalDate,snippet,payload/headers' });
    for (const naam of ['From', 'Subject']) q.append('metadataHeaders', naam);
    const k = await fetchMetTijd('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '?' + q, { headers: { Authorization: 'Bearer ' + token } });
    if (!k.ok) continue;
    const d = (await k.json()) as { internalDate?: string; snippet?: string; payload?: { headers?: Array<{ name?: string; value?: string }> } };
    const h = (n: string) => String((d.payload?.headers || []).find((x) => String(x.name || '').toLowerCase() === n)?.value || '');
    uit.push({ id: 'gmail:' + id, onderwerp: h('subject').slice(0, 300), afzenderDomein: domeinVanAfzender(h('from')), datum: Number(d.internalDate || 0) || Date.now(), begin: String(d.snippet || '').slice(0, 200) });
  }
  return uit;
}

async function imapKoppen(userId: string, id: string, sinds: number, max: number): Promise<MailKop[]> {
  const r = await mailImapBerichten(userId, 'prive', id, 0, Math.min(max, MAIL_KOPPEN_MAX));
  if (!r.ok) throw new Error(r.fout);
  return r.berichten.filter((b) => (b.datum || 0) > sinds).map((b) => ({ id: 'imap:' + id + ':' + b.uid, onderwerp: String(b.onderwerp || '').slice(0, 300), afzenderDomein: domeinVanAfzender(b.vanAdres || b.van), datum: b.datum || Date.now() }));
}

const echt: MailDeps = {
  bronnen: echteBronnen,
  koppen: async (userId, bron, sinds, max) => {
    const [, soort, id] = /^mail:(gmail|imap):(.+)$/.exec(bron) || [];
    if (!soort || !id) return [];
    return soort === 'gmail' ? gmailKoppen(userId, id, sinds, max) : imapKoppen(userId, id, sinds, max);
  },
};
let deps: MailDeps = echt;
/** Alleen voor tests: een nep-postbus (geen netwerk). */
export function zetMailDeps(d: Partial<MailDeps> | null): void { deps = d ? { ...echt, ...d } : echt; }
export const mailBronnen = (userId: string): Promise<ProactiefBron[]> => deps.bronnen(userId).catch(() => []);
export const mailKoppen = (userId: string, bron: string, sinds: number, max = MAIL_KOPPEN_MAX): Promise<MailKop[]> => deps.koppen(userId, bron, sinds, Math.min(max, MAIL_KOPPEN_MAX));
