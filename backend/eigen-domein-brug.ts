// DOMEIN-001, Віха 3, частина 3.5 — застосунок на власному домені: міст /api/* до наявного маршрутизатора з сеансом власного домену.
// DOMEIN-001, mijlpaal 3, deel 3.5 — de app op een eigen domein: brug van /api/* naar de bestaande router met de eigen-domeinsessie.
//
// Правила · Regels:
//   - кожен запит, що змінює стан, — лише з Origin цього самого хоста (захист від підробки міжсайтових запитів);
//   - без дійсного __Secure-tsv_eigen_sessie — 401 OWNER_SESSION_INVALID, до маршрутизатора запит не доходить;
//   - шляхи входу системного домену, сполучників ШІ, внутрішні й службові — 404 (їх немає на власному домені);
//   - «Вийти» застосунку закриває сеанс власного домену; «Оновити сеанс» лише підтверджує, що він дійсний;
//   - маршрутизатор отримує два внутрішні заголовки (ідентифікатор сеансу й дозволені служби). Сервер стирає їх у КОЖНОМУ
//     вхідному запиті (server/start.ts), тож підробити їх ззовні неможливо; backend/index.ts (ownerRequireAnchor) додатково
//     звіряє ідентифікатор із реп'яшком __Secure-tsv_eigen_sessie та scope 'eigen_domein'.
// Elke staatswijziging alleen met Origin van deze host; zonder geldige eigen-domeinsessie 401; systeem-aanmeldpaden, AI-connectoren,
// interne paden — 404; de router krijgt twee interne koppen die de server bij elk binnenkomend verzoek eerst wist.
import type { DomeinKaart } from '../shared/eigen-domeinen-model';
import { AANMELDEN_PADEN, EIGEN_SESSIE_COOKIE, eigenSessieCookie, eigenSessieGeldig, fout, jsonAntwoord, sessieDomein, type AanmeldBronnen, type EigenAntwoord, type HostContext } from './eigen-domein-aanmelden';

export const EIGEN_KOPPEN = { sessie: 'x-tsv-eigen-sessie', diensten: 'x-tsv-eigen-diensten' } as const;

/**
 * Служби, які можна відкривати на власному домені. Без identity, admin, mcp, api: керування входом, ключами доступу,
 * правами й сполучниками лишається тільки на *.tarasevych.com.
 * Diensten die op een eigen domein mogen; aanmelden, sleutels, rechten en connectoren blijven op het systeemdomein.
 */
export const EIGEN_DIENSTEN = ['hub', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis'] as const;
export type EigenDienst = typeof EIGEN_DIENSTEN[number];
const isEigenDienst = (d: string): d is EigenDienst => (EIGEN_DIENSTEN as readonly string[]).includes(d);

/** Шляхи /api/, яких на власному домені немає. · /api/-paden die op een eigen domein niet bestaan. */
export const EIGEN_API_VERBODEN = new RegExp([
  // вхід, сеанси й передавання сеансу системного домену · aanmelden en sessie-overdracht van het systeemdomein
  '^/api/owner/identity/', '^/api/owner/session/(?:handoff|replace-tab)', '^/api/owner/(?:auth|aanmeld)(?:/|-|$)', '^/api/(?:aanmelden|aanmeld|auth|ecosystem/auth)/',
  '^/api/service-handoff/', '^/api/gast/', '^/api/owner/domeinen/aanmelden/kaartje$',
  // керування DNS і перевірка доменів — лише на системному домені · DNS-beheer en domeincontrole alleen op het systeemdomein
  '^/api/owner/domeinen/(?:dns|beschikbaarheid|lijst|status|favicon|subdomein)(?:/|$)',
  // сполучники ШІ та агенти · AI-connectoren en agenten
  '^/api/mcp', '^/api/connector-v2/', '^/api/mcp-connector/', '^/api/owner/(?:mcp-connector|connector-v2|externe-mcp)/', '^/api/owner/agents/(?:pair|extensie|diagnostics|ontgrendeling)',
  // керування сервером, секрети, термінал, підміна користувача · serverbeheer, geheimen, terminal, impersonatie
  '^/api/(?:admin|beheer|uitrol|ssh-ca|terminal|impersonatie)/', '^/api/(?:identity|service)/admin', '^/api/owner/(?:admin|uitrol|geheimen|access|system)(?:/|$)',
  // внутрішні шляхи й вебхуки · interne paden en webhooks
  '^/api/_', '^/api/storing/', '^/api/(?:telegram|github)/webhook', '^/api/telegram/venster', '^/api/webhooks?/',
].join('|'));

const AFMELDEN = /^\/api\/owner\/session\/logout(?:-[a-z-]+)?$/;
const VERNIEUWEN = '/api/owner/session/refresh';
const VEILIG = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Дозволені служби для хоста за картою (А і В — ціль хоста; Б на основі — hub і всі служби шляхів). · Diensten per host. */
export function toegestaneDiensten(kaart: DomeinKaart | null, host: string): EigenDienst[] {
  const doel = kaart?.hosts[host];
  if (!kaart || !doel) return [];
  const uit = new Set<EigenDienst>();
  if (isEigenDienst(doel.dienst)) uit.add(doel.dienst);
  if (kaart.modus === 'B' && host === kaart.basisAscii && doel.dienst === 'hub') for (const d of Object.values(kaart.padNaarDienst)) if (isEigenDienst(d)) uit.add(d);
  return EIGEN_DIENSTEN.filter((d) => uit.has(d));
}

/** Внутрішні заголовки геть (кожен вхідний запит). · Interne koppen weg (elk binnenkomend verzoek). */
export function eigenKoppenWissen(headers: Record<string, unknown>): void {
  for (const k of Object.values(EIGEN_KOPPEN)) delete headers[k];
}

export type BrugBesluit = { soort: 'antwoord'; antwoord: EigenAntwoord } | { soort: 'door'; koppen: Record<string, string> };

/** Рішення мосту для /api/* власного домену поза шляхами входу. · Besluit van de brug voor /api/* buiten de aanmeldpaden. */
export async function eigenBrugBesluit(
  v: { methode: string; pad: string; headers: Readonly<Record<string, string | string[] | undefined>>; ctx: HostContext; kaart: DomeinKaart | null },
  b: AanmeldBronnen,
): Promise<BrugBesluit> {
  const antwoord = (a: EigenAntwoord): BrugBesluit => ({ soort: 'antwoord', antwoord: a });
  if (v.pad.startsWith('/api/owner/domeinen/aanmelden/') || EIGEN_API_VERBODEN.test(v.pad)) return antwoord(fout(404, 'EIGEN_DOMEIN_PAD_ONBEKEND'));
  if (!VEILIG.has(v.methode)) {
    const origin = String(v.headers.origin || '');
    if (origin !== `https://${v.ctx.host}`) return antwoord(fout(403, origin ? 'CSRF_ORIGIN_DENIED' : 'CSRF_ORIGIN_REQUIRED'));
  }
  const diensten = toegestaneDiensten(v.kaart, v.ctx.host);
  if (!diensten.length) return antwoord(fout(404, 'EIGEN_DOMEIN_GEEN_DIENST'));
  const s = await eigenSessieGeldig(v.headers, v.ctx, b);
  if (!s) return antwoord(fout(401, 'OWNER_SESSION_INVALID'));
  if (AFMELDEN.test(v.pad) && v.methode === 'POST') {
    await b.sessieIntrekken(s.id, s.record);
    await b.audit(s.record.userId, 'owner.domein.aanmelden.afgemeld', 'success', { domein: v.ctx.domeinId.slice(0, 8), sessie: s.id.slice(0, 8) });
    return antwoord(jsonAntwoord(200, { ok: true, accounts: [], otherAccountsPreserved: false, eigenDomein: true },
      { 'Set-Cookie': [eigenSessieCookie('', sessieDomein(v.ctx.modus, v.ctx.basisAscii), 0)] }));
  }
  if (v.pad === VERNIEUWEN && v.methode === 'POST') return antwoord(jsonAntwoord(200, { ok: true, raced: false, eigenDomein: true }));
  return { soort: 'door', koppen: { [EIGEN_KOPPEN.sessie]: s.id, [EIGEN_KOPPEN.diensten]: diensten.join(',') } };
}

export { AANMELDEN_PADEN, EIGEN_SESSIE_COOKIE };
