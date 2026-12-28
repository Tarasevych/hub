// Ядро класифікації сфери сповіщень (`prive` | `technisch`) без важкого довідника `shared/beheer-journaal.ts` (285 КБ).
// Zuivere sfeerkern voor koude start; volledige her-export vanuit shared/meldingen-soorten.ts.
import { MELDING_SOORTEN } from './melding-soorten';

export type MeldingSfeer = 'prive' | 'technisch';
export const SFEER_VELD = 'sfeer' as const;
export const SFEREN: readonly MeldingSfeer[] = ['prive', 'technisch'];
export const isSfeer = (v: unknown): v is MeldingSfeer => v === 'prive' || v === 'technisch';

export const SFEER_PER_SOORT: Readonly<Record<string, MeldingSfeer>> = Object.freeze({
  security: 'prive', security_warning: 'prive',
  access_method_unlinked: 'prive', access_method_restored: 'prive', access_recovery_code_used: 'prive', access_recovery_rotated: 'prive',
  access_recovery_revoked: 'prive', access_recovery_low: 'prive', access_totp_enrolled: 'prive', access_totp_replaced: 'prive',
  account_email_conflict: 'prive', owner_identity_mismatch: 'prive',
  access_decision: 'prive', workspace_share: 'prive', impersonatie: 'prive', ondersteuning: 'prive', ai_bevestiging: 'prive',
  mail_queue_refused: 'prive', mail_queue_cancelled: 'prive',
  mail_ai_balk: 'prive', mail_ai_motor: 'prive',
  cloud_alleen_lezen: 'prive',
  toegang_alleen_lezen: 'prive', agenda: 'prive',
  workspace_ownership_transferred: 'prive',
  workspace_role_changed: 'prive', workspace_access_revoked: 'prive', workspace_invite_accepted: 'prive', workspace_share_link_created: 'prive',
  workspace_share_link_revoked: 'prive', workspace_member_left: 'prive',
  access_method_login: 'prive', access_method_telefoon: 'prive',
  passkey_vertrouwd: 'prive', passkey_vertrouwen_ingetrokken: 'prive',
  'beheer.ai_motor': 'technisch', access_request: 'technisch', google_login_config: 'technisch', mcp_app_secret: 'technisch', vault_key_expiring: 'technisch',
  vault_key_expired: 'technisch', 'beveiliging.zekering': 'technisch', 'impersonatie.beheerder': 'technisch',
  'uitrol.mislukt': 'technisch', uitrol: 'technisch', uitrol_voorstel: 'technisch', release: 'technisch', server: 'technisch',
  deur: 'technisch', siem: 'technisch',
});

export const TECHNISCH_VOORVOEGSEL_BRON = '^(uitrol[._]|(server|deur)[._]|diag(nose)?[._]|(siem|audit)[._]|vault_|secret[._]|geheim|(integration|integratie)[._]|(beveiliging|bescherming)[._]|ssh[._-]|remote[._]|(agent[.]grant|grant)[._]|(tech|beheer|release)[._]|rook[._]|besluit[._])';
export const PRIVE_VOORVOEGSEL_BRON = '^(security|beveiliging_|passkey|login|session|sessie|herstel|recovery|access_(method|recovery|totp|decision)|toegang_|invite|uitnodig|mail|post|calendar|agenda|drive|cloud|photos|bestand|share|deel|workspace|ai_bevestiging|device|apparaat)';
const TECHNISCH_VOORVOEGSEL = new RegExp(TECHNISCH_VOORVOEGSEL_BRON);
const PRIVE_VOORVOEGSEL = new RegExp(PRIVE_VOORVOEGSEL_BRON);

export function sfeerVanSoort(kind: unknown): MeldingSfeer {
  const k = String(kind || '').toLowerCase().slice(0, 80);
  if (Object.prototype.hasOwnProperty.call(SFEER_PER_SOORT, k)) return SFEER_PER_SOORT[k];
  if (TECHNISCH_VOORVOEGSEL.test(k)) return 'technisch';
  return PRIVE_VOORVOEGSEL.test(k) ? 'prive' : 'technisch';
}
export const isGeregistreerdeSoort = (kind: unknown) => Object.prototype.hasOwnProperty.call(SFEER_PER_SOORT, String(kind || '').toLowerCase());
export const ontbrekendeSoorten = (): string[] => Object.keys(MELDING_SOORTEN).filter((k) => !isGeregistreerdeSoort(k));

export const sfeerBijAanmaak = (kind: unknown, ladeRuimte?: unknown): MeldingSfeer =>
  sfeerVanSoort(kind) === 'technisch' || String(ladeRuimte ?? '') === 'technisch' ? 'technisch' : 'prive';

export function sfeerVanRij(rij: object | null | undefined): MeldingSfeer {
  const r = (rij || {}) as { sfeer?: unknown; ruimte?: unknown; kind?: unknown };
  if (isSfeer(r.sfeer)) return r.sfeer;
  if (String(r.ruimte ?? '') === 'technisch') return 'technisch';
  return sfeerVanSoort(r.kind);
}
export function meldingenVanSfeer<T extends object>(items: readonly T[] | null | undefined, sfeer: MeldingSfeer): T[] {
  return (Array.isArray(items) ? items : []).filter((m) => sfeerVanRij(m) === sfeer);
}

export const TECHNISCHE_ACTIE = /^(uitrol[._]|owner\.uitrol\.|goedkeur_|owner\.admin\.|admin[._]|owner\.tech\.|owner\.ruimte\.|owner\.flags\.|owner\.ondersteuning\.|owner\.impersonatie\.|impersonatie\.|secret\.|vault|google-contour|owner\.app\.|owner\.api\.|api-platform|mcp_(console_(?!token_)|backup|archive)|owner\.mcp\.(server|deur|duur)|owner\.terminal\.|owner\.ssh-ca\.|owner\.remote\.|diag[._]|owner\.diagnose|owner\.siem|siem[._]|owner\.system\.|owner\.server\.|rook[._]|besluit[._]|owner\.besluit|beheer\.|owner\.rls|owner\.audit|owner\.role\.|owner\.rol\.|owner_role|integration\.|tech[._]|owner\.extensie\.(beheer|matrix)|owner\.security\.emergency)/;
export type ActiviteitVoorSfeer = {
  kind?: unknown; type?: unknown; source?: unknown; ruimte?: unknown; sfeer?: unknown;
  context?: { profiel?: unknown; activatie?: unknown } | null;
  tool?: unknown;
};
export function sfeerVanAuditActie(action: unknown, context?: { profiel?: unknown; activatie?: unknown } | null): MeldingSfeer {
  if (context && (typeof context.profiel === 'string' && context.profiel || typeof context.activatie === 'string' && context.activatie)) return 'technisch';
  return TECHNISCHE_ACTIE.test(String(action || '')) ? 'technisch' : 'prive';
}
export function sfeerVanActiviteit(e: ActiviteitVoorSfeer | null | undefined): MeldingSfeer {
  if (!e) return 'technisch';
  if (isSfeer(e.sfeer)) return e.sfeer;
  if (String(e.ruimte ?? '') === 'technisch') return 'technisch';
  const kind = String(e.kind || ''), type = String(e.type || '');
  if (kind === 'site') return sfeerVanAuditActie(type, e.context);
  if (kind === 'tool') return /(_beheer$|^(beheer|server|uitrol|admin|siem|diag|tech)[._])/.test(type) || /(_beheer$)/.test(String(e.tool || '')) ? 'technisch' : 'prive';
  if (kind === 'command' || kind === 'grant') return 'prive';
  return 'technisch';
}
export function activiteitenVanSfeer<T extends ActiviteitVoorSfeer>(items: readonly T[] | null | undefined, sfeer: MeldingSfeer): T[] {
  return (Array.isArray(items) ? items : []).filter((e) => sfeerVanActiviteit(e) === sfeer);
}

export const NA_0107_VIA_VOORVOEGSEL: ReadonlySet<string> = new Set(['mail_queue_refused', 'mail_queue_cancelled', 'mail_ai_balk', 'mail_ai_motor', 'beheer.ai_motor', 'cloud_alleen_lezen', 'toegang_alleen_lezen', 'agenda', 'workspace_role_changed', 'workspace_ownership_transferred', 'workspace_access_revoked', 'workspace_invite_accepted', 'access_recovery_low', 'workspace_share_link_created', 'workspace_share_link_revoked', 'workspace_member_left', 'access_method_login', 'access_method_telefoon', 'passkey_vertrouwd', 'passkey_vertrouwen_ingetrokken']);
export const sfeerVolgensVoorvoegsel = (kind: unknown): MeldingSfeer => {
  const k = String(kind || '').toLowerCase().slice(0, 80);
  if (TECHNISCH_VOORVOEGSEL.test(k)) return 'technisch';
  return PRIVE_VOORVOEGSEL.test(k) ? 'prive' : 'technisch';
};
export const TECHNISCHE_SOORTEN = Object.freeze(Object.keys(SFEER_PER_SOORT).filter((k) => SFEER_PER_SOORT[k] === 'technisch' && !NA_0107_VIA_VOORVOEGSEL.has(k)).sort());
export const PRIVE_SOORTEN = Object.freeze(Object.keys(SFEER_PER_SOORT).filter((k) => SFEER_PER_SOORT[k] === 'prive' && !NA_0107_VIA_VOORVOEGSEL.has(k)).sort());
export const sqlLijst = (soorten: readonly string[]) => soorten.map((k) => `'${k.replace(/'/g, "''")}'`).join(', ');
