// DOMEIN-001, Віха 3, частини 3.5 і 3.3 (клієнт) — вхід на власному домені в оглядачі: кнопка «Увійти» (GET …/aanmelden/start),
// вхід прямим ключем доступу цього домену (rp.id = основа домену) з відкриттям сховища та додавання такого ключа.
// DOMEIN-001, mijlpaal 3, delen 3.5 en 3.3 (client) — aanmelden op een eigen domein in de browser: de knop «Aanmelden»,
// aanmelden met een directe passkey van dit domein (met openen van de kluis) en zo'n passkey toevoegen.
import { api } from '../platform/client';
import { kekUitPrf, omslagOpenen, passkeyAanmeldenMetPrf, type PrfAssertieOpties } from '../platform/sleutelkluis-client';
import { naarB64u, naarBuf, type RegistratieOpties } from '../platform/webauthn';

export const EIGEN_START_PAD = '/api/owner/domeinen/aanmelden/start';
export const EIGEN_STATUS_PAD = '/api/owner/domeinen/aanmelden/status';
export const EIGEN_UIT_PAD = '/api/owner/domeinen/aanmelden/uit';
export const EIGEN_SLEUTEL = {
  opties: '/api/owner/domeinen/sleutel/opties',
  registreren: '/api/owner/domeinen/sleutel/registreren',
  aanmeldOpties: '/api/owner/domeinen/sleutel/aanmelden/opties',
  aanmelden: '/api/owner/domeinen/sleutel/aanmelden',
  ontgrendelen: '/api/owner/domeinen/sleutel/ontgrendelen',
} as const;

export type EigenKaartKort = { modus: 'A' | 'B' | 'C'; basisAscii: string; basisUnicode: string };
export type EigenStatus = { aangemeld: boolean; gebruiker?: { id: string }; directeSleutels?: number };

/** Карта власного домену з /__domein-kaart.js; на *.tarasevych.com — null. · Kaart van het eigen domein; op het systeemdomein null. */
export function eigenDomeinKaart(w: unknown = typeof window !== 'undefined' ? window : undefined): EigenKaartKort | null {
  try {
    const k = (w as { __TSV_DOMEIN_KAART__?: Partial<EigenKaartKort> & { versie?: number } } | undefined)?.__TSV_DOMEIN_KAART__;
    return k && k.versie === 1 && typeof k.basisAscii === 'string' && typeof k.basisUnicode === 'string' && (k.modus === 'A' || k.modus === 'B' || k.modus === 'C')
      ? { modus: k.modus, basisAscii: k.basisAscii, basisUnicode: k.basisUnicode } : null;
  } catch { return null; }
}

/** Адреса кнопки «Увійти»: повернення лише на відносний шлях цього хоста. · Alleen een relatief pad op deze host als terugkeer. */
export function eigenStartUrl(pad: string, zoek = ''): string {
  const terug = `${pad || '/'}${zoek || ''}`;
  const veilig = /^\/(?![/\\])/.test(terug) && !/^\/api\//i.test(terug) && terug.length <= 512 ? terug : '/';
  return `${EIGEN_START_PAD}?terug=${encodeURIComponent(veilig)}`;
}

type Post = (url: string, data?: unknown) => Promise<{ data: unknown }>;
const standaardPost: Post = (url, data) => api.post(url, data);

/** PRF-розширення при створенні: сіль із сервера (base64url) → ArrayBuffer. · PRF bij aanmaken: zout naar ArrayBuffer. */
export function registratieOpties(pk: RegistratieOpties & { extensions?: { prf?: { eval?: { first?: string } } } }): PublicKeyCredentialCreationOptions {
  const zout = pk.extensions?.prf?.eval?.first;
  return {
    ...pk, challenge: naarBuf(pk.challenge), user: { ...pk.user, id: naarBuf(pk.user.id) },
    pubKeyCredParams: pk.pubKeyCredParams.map((p) => ({ type: 'public-key' as const, alg: p.alg })),
    excludeCredentials: (pk.excludeCredentials || []).map((c) => ({ type: 'public-key' as const, id: naarBuf(c.id) })),
    extensions: zout ? ({ prf: { eval: { first: naarBuf(zout) } } } as AuthenticationExtensionsClientInputs) : {},
  } as PublicKeyCredentialCreationOptions;
}

/** Додати прямий ключ доступу для цього домену (потрібен сеанс власного домену). · Directe passkey toevoegen. */
export async function domeinSleutelToevoegen(naam: string, post: Post = standaardPost): Promise<{ passkeyId: string }> {
  const opt = (await post(EIGEN_SLEUTEL.opties, {})).data as { uitdagingId: string; publicKey: RegistratieOpties };
  const cred = await navigator.credentials.create({ publicKey: registratieOpties(opt.publicKey) }) as PublicKeyCredential | null;
  if (!cred) throw Object.assign(new Error('NotAllowedError'), { name: 'NotAllowedError' });
  const r = cred.response as AuthenticatorAttestationResponse;
  const transports = typeof r.getTransports === 'function' ? r.getTransports() : [];
  const uit = (await post(EIGEN_SLEUTEL.registreren, { uitdagingId: opt.uitdagingId, credentialId: naarB64u(cred.rawId), clientDataJSON: naarB64u(r.clientDataJSON), attestationObject: naarB64u(r.attestationObject), transports, naam })).data as { passkeyId?: string };
  return { passkeyId: String(uit.passkeyId || '') };
}

export type KluisNaAanmelden = { token: string; omslagen: Array<{ ruimte: string; envelop: string; aad: string }> };

/** Відкрити сховище після входу: DEK лише з конверта під PRF цього ключа. · Kluis openen na aanmelden. */
export async function kluisOpenen(prf: ArrayBuffer | null, kluis: KluisNaAanmelden | undefined, post: Post = standaardPost): Promise<number> {
  if (!prf || !kluis?.token || !Array.isArray(kluis.omslagen)) return 0;
  const kek = await kekUitPrf(prf);
  let open = 0;
  for (const o of kluis.omslagen) {
    try { const dek = await omslagOpenen(kek, o.envelop, o.aad); await post(EIGEN_SLEUTEL.ontgrendelen, { token: kluis.token, ruimte: o.ruimte, dek }); open++; }
    catch { /* інший конверт або без PRF — сховище відкриють пізніше · later openen */ }
  }
  return open;
}

/** Вхід прямим ключем доступу цього домену, без звернення до id.tarasevych.com. · Aanmelden met een directe passkey. */
export async function aanmeldenMetDomeinSleutel(post: Post = standaardPost): Promise<{ kluisOpen: number }> {
  const opt = (await post(EIGEN_SLEUTEL.aanmeldOpties, {})).data as { uitdagingId: string; publicKey: PrfAssertieOpties };
  const { prf, prf2: _prf2, ...assertie } = await passkeyAanmeldenMetPrf(opt.publicKey);
  const uit = (await post(EIGEN_SLEUTEL.aanmelden, { uitdagingId: opt.uitdagingId, assertie })).data as { kluis?: KluisNaAanmelden };
  return { kluisOpen: await kluisOpenen(prf, uit.kluis, post) };
}
