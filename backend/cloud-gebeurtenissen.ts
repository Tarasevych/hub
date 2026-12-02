// Єдиний журнал подій та налаштування розумного простору Mijn Ruimte Cloud (CLOUD-002, міграція 0349).
// Gezamenlijk gebeurtenissenlogboek en ruimte-instellingen van Mijn Ruimte Cloud (CLOUD-002, migratie 0349).

import { error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { jsonbTekst } from '../shared/tekst-veilig';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  CLOUD_SNELFILTERS,
  CLOUD_WEERGAVE_MODI,
  type CloudGebeurtenis,
  type CloudInstellingen,
  type CloudSlimmeDeelRechten,
  type CloudSnelfilter,
  type CloudWeergaveModus,
} from '../shared/cloud-slimme-model';
import { eenKeerPer, journaalSchrijf, schoonDetails } from './beheer-journaal';
import { ladeOf } from './ruimte-cloud-agenda';
import { cloudSql, isCloudSleutelGeslotenFout, sleutelkluisGeslotenAntwoord } from './cloud-opslag-versleuteling';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import { vnextFoutAntwoord } from './cloud-vnext-fout';

export type CloudGebeurtenisCategorie =
  | 'bestand'
  | 'map'
  | 'zaak'
  | 'delen'
  | 'inkomend'
  | 'herkenning'
  | 'automatisering'
  | 'ai'
  | 'externe_dienst'
  | 'beveiliging';

export type CloudUitvoerderSoort =
  | 'gebruiker'
  | 'eigenaar'
  | 'lid'
  | 'gast'
  | 'ai'
  | 'agent'
  | 'automatisering'
  | 'publiek'
  | 'systeem';

export type CloudGebeurtenisInvoer = {
  actie: string;
  categorie: CloudGebeurtenisCategorie;
  ernst?: 'gewoon' | 'aandacht' | 'kritiek';
  uitvoerderSoort?: CloudUitvoerderSoort;
  uitvoerderLabel?: string;
  doelSoort?: string;
  doelId?: string;
  doelNaam?: string;
  zaakId?: string | null;
  resultaat?: 'ok' | 'geweigerd' | 'fout' | 'waarschuwing';
  details?: Record<string, unknown>;
  /** Якщо true, паралельно додає запис у криптографічний ланцюг аудиту app.audit через journaalSchrijf. */
  naarBeheerJournaal?: boolean;
  actorId?: string | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const isoOfNu = (v: unknown): string => {
  if (!v) return new Date().toISOString();
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

export const STANDAARD_CLOUD_INSTELLINGEN: Readonly<CloudInstellingen & {
  meldPubliekBekeken: boolean;
  meldPubliekGedownload: boolean;
  meldAiActie: boolean;
  meldAutomatisering: boolean;
  meldTermijnNadert: boolean;
  telegramDoorsturen: boolean;
}> = Object.freeze({
  standaardWeergave: 'lijst',
  standaardSnelfilter: 'alle',
  zijbalkIngeklapt: false,
  autoHerkenningAan: true,
  autoCategoriestellingAan: true,
  aiContextToegestaan: true,
  aiStandaardModel: '',
  duplicaatWaarschuwingAan: true,
  gevoeligDelenWaarschuwingAan: true,
  delenStandaardDagen: 30,
  delenStandaardRechten: 'bekijken',
  herinneringDagenVoor: 14,
  prullenbakBewaarDagen: 30,
  meldPubliekBekeken: true,
  meldPubliekGedownload: true,
  meldAiActie: true,
  meldAutomatisering: false,
  meldTermijnNadert: true,
  telegramDoorsturen: false,
});

/**
 * Безвідмовно записує подію в app.cloud_gebeurtenissen у межах (lade.userId, lade.ruimte) та за потреби в app.audit.
 * Жодні секрети чи приватні тексти ніколи не потрапляють до журналу (проходять через schoonDetails).
 */
export async function noteerCloudGebeurtenis(
  lade: Lade,
  invoer: CloudGebeurtenisInvoer,
  opties: { alsSysteem?: boolean } = {},
): Promise<number | null> {
  if (!lade?.userId) return null;
  const geschoondeDetails = (schoonDetails(invoer.details || {}) || {}) as Record<string, unknown>;
  let auditSeq: number | null = null;

  if (invoer.naarBeheerJournaal) {
    const auditRes = await journaalSchrijf({
      actie: invoer.actie,
      actor: invoer.actorId === undefined ? lade.userId : invoer.actorId,
      eigenaar: lade.userId,
      resultaat:
        invoer.resultaat === 'geweigerd'
          ? 'denied'
          : invoer.resultaat === 'fout'
            ? 'failure'
            : 'success',
      doel: invoer.doelSoort || invoer.doelId || invoer.doelNaam
        ? {
            soort: str(invoer.doelSoort || 'bestand').slice(0, 40),
            ...(invoer.doelId ? { id: str(invoer.doelId).slice(0, 160) } : {}),
            ...(invoer.doelNaam ? { naam: str(invoer.doelNaam).slice(0, 160) } : {}),
          }
        : undefined,
      details: { ...geschoondeDetails, ruimte: lade.ruimte },
      service: 'cloud',
    }).catch(() => null);
    if (auditRes?.seq !== undefined) auditSeq = auditRes.seq;
  }

  try {
    const zaakId = invoer.zaakId && UUID_RE.test(invoer.zaakId) ? invoer.zaakId : null;
    const ins = await cloudSql<{ id: string | number }>(
      lade,
      `INSERT INTO app.cloud_gebeurtenissen (
         user_id, ruimte, actie, categorie, ernst, uitvoerder_soort, uitvoerder_label,
         doel_soort, doel_id, doel_naam, zaak_id, resultaat, audit_seq, details
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
       RETURNING id`,
      [
        lade.userId,
        lade.ruimte,
        str(invoer.actie).slice(0, 120),
        invoer.categorie,
        invoer.ernst ?? 'gewoon',
        invoer.uitvoerderSoort ?? 'gebruiker',
        str(invoer.uitvoerderLabel).slice(0, 160),
        str(invoer.doelSoort || 'bestand').slice(0, 48),
        str(invoer.doelId).slice(0, 200),
        str(invoer.doelNaam).slice(0, 240),
        zaakId,
        invoer.resultaat ?? 'ok',
        auditSeq,
        jsonbTekst(geschoondeDetails),
      ],
      { alsSysteem: opties.alsSysteem },
    );
    return ins.rows[0] ? Number(ins.rows[0].id) : null;
  } catch {
    // Якщо в окремому вузькому тесті таблиця міграції 0349 ще не створена, робота маршруту не переривається
    return null;
  }
}

function rijNaarGebeurtenis(r: Record<string, any>): CloudGebeurtenis & {
  categorie: string;
  ernst: string;
  resultaat: string;
  uitvoerderLabel: string;
  auditSeq: number | null;
} {
  const rawUitv = str(r.uitvoerder_soort);
  const uitvoerderSoort: CloudGebeurtenis['uitvoerderSoort'] =
    rawUitv === 'lid'
      ? 'lid'
      : rawUitv === 'gast' || rawUitv === 'publiek'
        ? 'gast'
        : rawUitv === 'automatisering'
          ? 'automatisering'
          : rawUitv === 'ai' || rawUitv === 'agent'
            ? 'ai'
            : 'eigenaar';

  const rawDoel = str(r.doel_soort);
  const doelSoort: CloudGebeurtenis['doelSoort'] = (
    ['bestand', 'map', 'zaak', 'deel_koppeling', 'automatisering', 'dienst', 'instelling'] as const
  ).includes(rawDoel as any)
    ? (rawDoel as CloudGebeurtenis['doelSoort'])
    : 'bestand';

  return {
    id: String(r.id),
    actieCode: str(r.actie),
    categorie: str(r.categorie),
    ernst: str(r.ernst || 'gewoon'),
    resultaat: str(r.resultaat || 'ok'),
    doelSoort,
    doelId: str(r.doel_id),
    doelNaam: str(r.doel_naam),
    zaakId: r.zaak_id ? String(r.zaak_id) : null,
    uitvoerderSoort,
    uitvoerderLabel: str(r.uitvoerder_label),
    auditSeq: r.audit_seq !== null && r.audit_seq !== undefined ? Number(r.audit_seq) : null,
    metadata: r.details && typeof r.details === 'object' ? (r.details as Record<string, unknown>) : {},
    op: isoOfNu(r.aangemaakt_op),
  };
}

export async function leesCloudRuimteInstellingen(lade: Lade) {
  try {
    const res = await cloudSql(
      lade,
      `SELECT * FROM app.cloud_ruimte_instellingen WHERE user_id = $1 AND ruimte = $2 LIMIT 1`,
      [lade.userId, lade.ruimte],
      { lezen: true },
    );
    const r = res.rows[0];
    if (!r) return { ...STANDAARD_CLOUD_INSTELLINGEN };
    return {
      standaardWeergave: (CLOUD_WEERGAVE_MODI as readonly string[]).includes(str(r.standaard_weergave))
        ? (str(r.standaard_weergave) as CloudWeergaveModus)
        : STANDAARD_CLOUD_INSTELLINGEN.standaardWeergave,
      standaardSnelfilter: (CLOUD_SNELFILTERS as readonly string[]).includes(str(r.standaard_snelfilter))
        ? (str(r.standaard_snelfilter) as CloudSnelfilter)
        : STANDAARD_CLOUD_INSTELLINGEN.standaardSnelfilter,
      zijbalkIngeklapt: r.zijbalk_ingeklapt === true,
      autoHerkenningAan: r.auto_herkenning_aan !== false,
      autoCategoriestellingAan: r.auto_categoriestelling_aan !== false,
      aiContextToegestaan: r.ai_context_toegestaan !== false,
      aiStandaardModel: str(r.ai_standaard_model),
      duplicaatWaarschuwingAan: r.duplicaat_waarschuwing_aan !== false,
      gevoeligDelenWaarschuwingAan: r.gevoelig_delen_waarschuwing_aan !== false,
      delenStandaardDagen: Number(r.delen_standaard_dagen) || 30,
      delenStandaardRechten: (['bekijken', 'downloaden', 'bewerken'] as const).includes(str(r.delen_standaard_rechten) as any)
        ? (str(r.delen_standaard_rechten) as CloudSlimmeDeelRechten)
        : 'bekijken',
      herinneringDagenVoor: Number(r.herinnering_dagen_voor) || 14,
      prullenbakBewaarDagen: Number(r.prullenbak_bewaar_dagen) || 30,
      meldPubliekBekeken: r.meld_publiek_bekeken !== false,
      meldPubliekGedownload: r.meld_publiek_gedownload !== false,
      meldAiActie: r.meld_ai_actie !== false,
      meldAutomatisering: r.meld_automatisering === true,
      meldTermijnNadert: r.meld_termijn_nadert !== false,
      telegramDoorsturen: r.telegram_doorsturen === true,
    };
  } catch {
    return { ...STANDAARD_CLOUD_INSTELLINGEN };
  }
}

export async function bewaarCloudRuimteInstellingen(
  lade: Lade,
  patch: Record<string, unknown>,
) {
  const huidig = await leesCloudRuimteInstellingen(lade);
  const weergave = patch.standaardWeergave !== undefined
    ? ((CLOUD_WEERGAVE_MODI as readonly string[]).includes(str(patch.standaardWeergave))
        ? (str(patch.standaardWeergave) as CloudWeergaveModus)
        : (() => { throw new Error('WEERGAVE_ONGELDIG'); })())
    : huidig.standaardWeergave;

  const snelfilter = patch.standaardSnelfilter !== undefined
    ? ((CLOUD_SNELFILTERS as readonly string[]).includes(str(patch.standaardSnelfilter))
        ? (str(patch.standaardSnelfilter) as CloudSnelfilter)
        : (() => { throw new Error('SNELFILTER_ONGELDIG'); })())
    : huidig.standaardSnelfilter;

  const rechten = patch.delenStandaardRechten !== undefined
    ? ((['bekijken', 'downloaden', 'bewerken'] as const).includes(str(patch.delenStandaardRechten) as any)
        ? (str(patch.delenStandaardRechten) as CloudSlimmeDeelRechten)
        : (() => { throw new Error('RECHTEN_ONGELDIG'); })())
    : huidig.delenStandaardRechten;

  const klem = (v: unknown, fallback: number, min: number, max: number): number => {
    if (v === undefined) return fallback;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error('WAARDE_BUITEN_BEREIK');
    return n;
  };

  const nieuw = {
    standaardWeergave: weergave,
    standaardSnelfilter: snelfilter,
    zijbalkIngeklapt: patch.zijbalkIngeklapt !== undefined ? Boolean(patch.zijbalkIngeklapt) : huidig.zijbalkIngeklapt,
    autoHerkenningAan: patch.autoHerkenningAan !== undefined ? Boolean(patch.autoHerkenningAan) : huidig.autoHerkenningAan,
    autoCategoriestellingAan: patch.autoCategoriestellingAan !== undefined ? Boolean(patch.autoCategoriestellingAan) : huidig.autoCategoriestellingAan,
    aiContextToegestaan: patch.aiContextToegestaan !== undefined ? Boolean(patch.aiContextToegestaan) : huidig.aiContextToegestaan,
    aiStandaardModel: patch.aiStandaardModel !== undefined ? str(patch.aiStandaardModel).trim().slice(0, 120) : huidig.aiStandaardModel,
    duplicaatWaarschuwingAan: patch.duplicaatWaarschuwingAan !== undefined ? Boolean(patch.duplicaatWaarschuwingAan) : huidig.duplicaatWaarschuwingAan,
    gevoeligDelenWaarschuwingAan: patch.gevoeligDelenWaarschuwingAan !== undefined ? Boolean(patch.gevoeligDelenWaarschuwingAan) : huidig.gevoeligDelenWaarschuwingAan,
    delenStandaardDagen: klem(patch.delenStandaardDagen, huidig.delenStandaardDagen, 1, 3650),
    delenStandaardRechten: rechten,
    herinneringDagenVoor: klem(patch.herinneringDagenVoor, huidig.herinneringDagenVoor, 1, 180),
    prullenbakBewaarDagen: klem(patch.prullenbakBewaarDagen, huidig.prullenbakBewaarDagen, 1, 365),
    meldPubliekBekeken: patch.meldPubliekBekeken !== undefined ? Boolean(patch.meldPubliekBekeken) : huidig.meldPubliekBekeken,
    meldPubliekGedownload: patch.meldPubliekGedownload !== undefined ? Boolean(patch.meldPubliekGedownload) : huidig.meldPubliekGedownload,
    meldAiActie: patch.meldAiActie !== undefined ? Boolean(patch.meldAiActie) : huidig.meldAiActie,
    meldAutomatisering: patch.meldAutomatisering !== undefined ? Boolean(patch.meldAutomatisering) : huidig.meldAutomatisering,
    meldTermijnNadert: patch.meldTermijnNadert !== undefined ? Boolean(patch.meldTermijnNadert) : huidig.meldTermijnNadert,
    telegramDoorsturen: patch.telegramDoorsturen !== undefined ? Boolean(patch.telegramDoorsturen) : huidig.telegramDoorsturen,
  };

  await cloudSql(
    lade,
    `INSERT INTO app.cloud_ruimte_instellingen (
       user_id, ruimte, standaard_weergave, standaard_snelfilter, zijbalk_ingeklapt,
       auto_herkenning_aan, auto_categoriestelling_aan, ai_context_toegestaan, ai_standaard_model,
       duplicaat_waarschuwing_aan, gevoelig_delen_waarschuwing_aan, delen_standaard_dagen,
       delen_standaard_rechten, herinnering_dagen_voor, prullenbak_bewaar_dagen,
       meld_publiek_bekeken, meld_publiek_gedownload, meld_ai_actie, meld_automatisering,
       meld_termijn_nadert, telegram_doorsturen, bijgewerkt_op
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21, now())
     ON CONFLICT (user_id, ruimte) DO UPDATE SET
       standaard_weergave = EXCLUDED.standaard_weergave,
       standaard_snelfilter = EXCLUDED.standaard_snelfilter,
       zijbalk_ingeklapt = EXCLUDED.zijbalk_ingeklapt,
       auto_herkenning_aan = EXCLUDED.auto_herkenning_aan,
       auto_categoriestelling_aan = EXCLUDED.auto_categoriestelling_aan,
       ai_context_toegestaan = EXCLUDED.ai_context_toegestaan,
       ai_standaard_model = EXCLUDED.ai_standaard_model,
       duplicaat_waarschuwing_aan = EXCLUDED.duplicaat_waarschuwing_aan,
       gevoelig_delen_waarschuwing_aan = EXCLUDED.gevoelig_delen_waarschuwing_aan,
       delen_standaard_dagen = EXCLUDED.delen_standaard_dagen,
       delen_standaard_rechten = EXCLUDED.delen_standaard_rechten,
       herinnering_dagen_voor = EXCLUDED.herinnering_dagen_voor,
       prullenbak_bewaar_dagen = EXCLUDED.prullenbak_bewaar_dagen,
       meld_publiek_bekeken = EXCLUDED.meld_publiek_bekeken,
       meld_publiek_gedownload = EXCLUDED.meld_publiek_gedownload,
       meld_ai_actie = EXCLUDED.meld_ai_actie,
       meld_automatisering = EXCLUDED.meld_automatisering,
       meld_termijn_nadert = EXCLUDED.meld_termijn_nadert,
       telegram_doorsturen = EXCLUDED.telegram_doorsturen,
       bijgewerkt_op = now()`,
    [
      lade.userId,
      lade.ruimte,
      nieuw.standaardWeergave,
      nieuw.standaardSnelfilter,
      nieuw.zijbalkIngeklapt,
      nieuw.autoHerkenningAan,
      nieuw.autoCategoriestellingAan,
      nieuw.aiContextToegestaan,
      nieuw.aiStandaardModel,
      nieuw.duplicaatWaarschuwingAan,
      nieuw.gevoeligDelenWaarschuwingAan,
      nieuw.delenStandaardDagen,
      nieuw.delenStandaardRechten,
      nieuw.herinneringDagenVoor,
      nieuw.prullenbakBewaarDagen,
      nieuw.meldPubliekBekeken,
      nieuw.meldPubliekGedownload,
      nieuw.meldAiActie,
      nieuw.meldAutomatisering,
      nieuw.meldTermijnNadert,
      nieuw.telegramDoorsturen,
    ],
  );

  await noteerCloudGebeurtenis(lade, {
    actie: 'owner.cloud.instellingen.gewijzigd',
    categorie: 'beveiliging',
    doelSoort: 'instelling',
    doelId: lade.ruimte,
    doelNaam: lade.ruimte === 'technisch' ? 'Технічний простір' : 'Особистий простір',
    naarBeheerJournaal: true,
  });

  return nieuw;
}

// ------------------------------------------------------------------------------------------------ Маршрут /api/owner/cloud/vnext/gebeurtenissen
type SessionOk = { user: { id: string; email?: string; role?: string; status?: string; accessLevel?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
const DIENSTEN = ['cloud', 'hub'] as const;
const CODE_PATROON = /^[A-Z][A-Z0-9_]{2,45}$/;
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

export function cloudGebeurtenissenRoutes(
  requireSession: RequireSession,
  opties: { vlagAan?: (u: SessionOk['user']) => Promise<boolean> } = {},
): Record<string, RouterMiddleware[]> {
  const handler: RouterMiddleware = async (raw) => {
    const ctx = raw as unknown as Ctx;
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (!(DIENSTEN as readonly string[]).includes(auth.service)) return error('OWNER_CLOUD_SESSION_REQUIRED', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);

    const d = bodyOf(ctx.body);
    const actie = str(d.actie) || 'lijst';
    const isSchrijfActie = actie === 'instellingen-bewaar' || actie === 'voorkeuren-bewaar';
    const geweigerd = controleerCloudVerzoekRechten(auth.user, d, isSchrijfActie);
    if (geweigerd) return geweigerd;

    if (opties.vlagAan && !(await opties.vlagAan(auth.user).catch(() => false))) return error('CLOUD_VNEXT_UIT', 404);

    const lade = ladeOf(auth.user.id);
    try {
      if (actie === 'instellingen-lees' || actie === 'voorkeuren-lees') {
        const instellingen = await leesCloudRuimteInstellingen(lade);
        return json({ instellingen });
      }

      if (actie === 'instellingen-bewaar' || actie === 'voorkeuren-bewaar') {
        const patch = d.instellingen && typeof d.instellingen === 'object' ? (d.instellingen as Record<string, unknown>) : d;
        const instellingen = await bewaarCloudRuimteInstellingen(lade, patch);
        return json({ ok: true, instellingen });
      }

      if (actie === 'bestand-historie') {
        const bestandId = str(d.bestandId || d.id).trim();
        if (!bestandId || bestandId.length > 200) return error('BESTAND_ONBEKEND', 404);
        const [gebRes, verRes, deelRes] = await Promise.all([
          cloudSql(
            lade,
            `SELECT * FROM app.cloud_gebeurtenissen
              WHERE user_id = $1 AND ruimte = $2 AND doel_id = $3
              ORDER BY aangemaakt_op DESC, id DESC
              LIMIT 100`,
            [lade.userId, lade.ruimte, bestandId],
            { lezen: true },
          ),
          cloudSql(
            lade,
            `SELECT id, bestand_id, volgnr, is_concept, bytes, sha256, auteur_naam, reden, notitie, aangemaakt_op
               FROM app.cloud_versies
              WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 AND is_concept = false
              ORDER BY volgnr DESC, aangemaakt_op DESC
              LIMIT 50`,
            [lade.userId, lade.ruimte, bestandId],
            { lezen: true },
          ),
          cloudSql(
            lade,
            `SELECT g.id, g.soort, g.doel_pad, g.ontvanger_email, g.apparaat, g.aangemaakt_op, k.naam AS koppeling_naam
               FROM app.cloud_deel_gebeurtenissen g
               JOIN app.cloud_deel_koppelingen k ON k.id = g.koppeling_id
              WHERE g.user_id = $1 AND g.ruimte = $2 AND k.doel_id = $3
              ORDER BY g.aangemaakt_op DESC
              LIMIT 50`,
            [lade.userId, lade.ruimte, bestandId],
            { lezen: true },
          ),
        ]);
        return json({
          bestandId,
          gebeurtenissen: gebRes.rows.map(rijNaarGebeurtenis),
          versies: verRes.rows.map((v) => ({
            id: String(v.id),
            bestandId: str(v.bestand_id),
            versieNummer: Number(v.volgnr || 0),
            bytes: Number(v.bytes || 0),
            sha256: str(v.sha256),
            auteurNaam: str(v.auteur_naam),
            reden: str(v.reden),
            opmerking: str(v.notitie),
            aangemaaktOp: isoOfNu(v.aangemaakt_op),
          })),
          deelGebeurtenissen: deelRes.rows.map((g) => ({
            id: Number(g.id),
            soort: str(g.soort),
            koppelingNaam: str(g.koppeling_naam),
            doelPad: str(g.doel_pad),
            ontvangerEmail: str(g.ontvanger_email),
            apparaat: str(g.apparaat),
            op: isoOfNu(g.aangemaakt_op),
          })),
        });
      }

      if (actie === 'lijst') {
        const voorwaarden: string[] = ['user_id = $1', 'ruimte = $2'];
        const params: unknown[] = [lade.userId, lade.ruimte];

        const categorie = str(d.categorie).trim();
        if (categorie) {
          params.push(categorie);
          voorwaarden.push(`categorie = $${params.length}`);
        }
        const doelSoort = str(d.doelSoort).trim();
        if (doelSoort) {
          params.push(doelSoort);
          voorwaarden.push(`doel_soort = $${params.length}`);
        }
        const doelId = str(d.doelId).trim();
        if (doelId) {
          params.push(doelId);
          voorwaarden.push(`doel_id = $${params.length}`);
        }
        const zaakId = str(d.zaakId).trim();
        if (zaakId && UUID_RE.test(zaakId)) {
          params.push(zaakId);
          voorwaarden.push(`zaak_id = $${params.length}::uuid`);
        }
        const ernst = str(d.ernst).trim();
        if (ernst) {
          params.push(ernst);
          voorwaarden.push(`ernst = $${params.length}`);
        }
        const uitvoerderSoort = str(d.uitvoerderSoort).trim();
        if (uitvoerderSoort) {
          params.push(uitvoerderSoort);
          voorwaarden.push(`uitvoerder_soort = $${params.length}`);
        }
        const zoek = str(d.zoek).trim().slice(0, 120);
        if (zoek) {
          params.push(`%${zoek.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
          voorwaarden.push(`(doel_naam ILIKE $${params.length} OR actie ILIKE $${params.length})`);
        }
        const voorId = Number(d.voorId);
        if (Number.isInteger(voorId) && voorId > 0) {
          params.push(voorId);
          voorwaarden.push(`id < $${params.length}`);
        }
        const limiet = Math.max(1, Math.min(200, Number(d.limiet) || 100));
        params.push(limiet + 1);

        const res = await cloudSql(
          lade,
          `SELECT * FROM app.cloud_gebeurtenissen
            WHERE ${voorwaarden.join(' AND ')}
            ORDER BY id DESC
            LIMIT $${params.length}`,
          params,
          { lezen: true },
        );
        const heeftMeer = res.rows.length > limiet;
        const rijen = res.rows.slice(0, limiet).map(rijNaarGebeurtenis);
        const volgendeVoorId = heeftMeer && rijen.length ? Number(rijen[rijen.length - 1].id) : null;

        if (eenKeerPer(`owner.cloud.gebeurtenissen.bekeken:${lade.userId}:${lade.ruimte}`)) {
          void journaalSchrijf({
            actie: 'owner.cloud.gebeurtenissen.bekeken',
            actor: lade.userId,
            eigenaar: lade.userId,
            details: { ruimte: lade.ruimte },
            service: 'cloud',
          });
        }

        return json({ gebeurtenissen: rijen, volgendeVoorId });
      }

      return error('ACTIE_ONGELDIG', 400);
    } catch (err) {
      if (isCloudSleutelGeslotenFout(err)) return sleutelkluisGeslotenAntwoord();
      const code = String((err as Error)?.message || '');
      if (CODE_PATROON.test(code) && !code.startsWith('CLOUD_') && !code.startsWith('DB_')) {
        return error(code, code === 'BESTAND_ONBEKEND' ? 404 : 400);
      }
      return vnextFoutAntwoord('cloud-gebeurtenissen', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/gebeurtenissen': [handler],
  };
}
