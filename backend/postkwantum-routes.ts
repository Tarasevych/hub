// PQC-001 (10.12.2026): HTTP-routes voor het Postkwantumschild (Beheer + Accountbeveiliging).
// Alle 10 routes weigeren met 404 FEATURE_DISABLED zolang de functievlag `postkwantum-schild-v1` uit staat.
// Gevoelige acties (sleutelrotatie/aanmaken en ontzegelen van capsules) eisen éénmalige passkey-step-up.
import { error, json } from '../server/platform';
import { rateLimit } from '../server/platform/beveiliging';
import type { RouterMiddleware } from '../server/platform/router';
import {
  POSTKWANTUM_KNOOPPUNTEN,
  POSTKWANTUM_SUBDOMEINEN,
  berekenPostkwantumScore,
  genereerVerhardingsProfielen,
  type PostkwantumAttest,
  type PostkwantumAuditBereik,
  type PostkwantumCapsule,
  type PostkwantumKnooppuntDef,
} from '../shared/postkwantum-beveiliging-model';
import { schrijfBeheerAudit } from './audit-gebeurtenis';
import {
  auditAccountPostkwantum,
  auditAlleKnooppuntenParallel,
  auditAlleSubdomeinenParallel,
  auditKnooppuntLive,
  auditSubdomeinLive,
  bewaarPostkwantumAudit,
  haalGeheimeSleutel,
  leesPostkwantumBeleid,
  lijstPostkwantumAudits,
  lijstPostkwantumSleutels,
  ondertekenPostkwantumAttest,
  openPostkwantumCapsule,
  pqcOmgevingSleutelNaam,
  roteerPostkwantumSleutel,
  slaPostkwantumBeleidOp,
  verifieerPostkwantumAttest,
  verzegelPostkwantumCapsule,
  voerPostkwantumZelftestUit,
  zorgActieveSleutel,
} from './postkwantum-beveiliging';
import { metStapOpEenmalig, passkeyStapOpGeldig, type StapOpAuth } from './stap-op';
import { actieveActivatie, heeftTechMogelijkheid, isEigenaar, TAB_RE } from './tech-profiel';

type SessionOk = {
  user: { id: string; email?: string; role?: string; status?: string };
  service: string;
  session?: { id: string; createdAt: number } | null;
  tabSession?: { id: string; createdAt: number } | null;
};

type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

const lijf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? b as Record<string, unknown> : {});

const geldigKnooppuntId = (v: unknown): v is PostkwantumKnooppuntDef['id'] =>
  typeof v === 'string' && POSTKWANTUM_KNOOPPUNTEN.some((k) => k.id === v);

const geldigSubdomeinId = (v: unknown): v is string =>
  typeof v === 'string' && POSTKWANTUM_SUBDOMEINEN.some((s) => s.id === v);

export function postkwantumRoutes(deps: {
  requireSession: RequireSession;
  vlagAan: (user: SessionOk['user']) => Promise<boolean>;
}): Record<string, RouterMiddleware[]> {
  const adminPoort = (
    opties: { lezen?: boolean; passkey?: boolean },
    run: (auth: SessionOk, b: Record<string, unknown>) => Promise<unknown>,
  ): RouterMiddleware => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (!(await deps.vlagAan(auth.user))) return error('FEATURE_DISABLED', 404);
    if (auth.service !== 'admin') return error('ADMIN_SERVICE_REQUIRED', 403);
    if (auth.user.status !== 'approved' && !isEigenaar(auth.user)) return error('ACCOUNT_NOT_APPROVED', 403);

    const b = lijf(ctx.body);
    const tab = typeof b.tabContext === 'string' && TAB_RE.test(b.tabContext) ? b.tabContext : '';
    const eigenaar = isEigenaar(auth.user);
    const actor = { id: auth.user.id, email: auth.user.email };

    if (!eigenaar) {
      if (opties.lezen && tab && (await heeftTechMogelijkheid(auth.user.id, tab, 'diagnose.lezen'))) {
        return json(await run(auth, b));
      }
      await schrijfBeheerAudit({
        actor,
        doel: { soort: 'postkwantum', naam: 'admin' },
        actie: 'owner.postkwantum.geweigerd',
        categorie: 'geheimen',
        resultaat: 'denied',
        reden: 'OWNER_REQUIRED',
      }).catch(() => null);
      return error('OWNER_REQUIRED', 403);
    }

    if (!opties.lezen) {
      const act = tab ? await actieveActivatie(auth.user.id, tab).catch(() => null) : null;
      if (!act) {
        await schrijfBeheerAudit({
          actor,
          doel: { soort: 'postkwantum', naam: 'admin' },
          actie: 'owner.postkwantum.geweigerd',
          categorie: 'geheimen',
          resultaat: 'denied',
          reden: 'TECH_PROFIEL_VEREIST',
        }).catch(() => null);
        return error('TECH_PROFIEL_VEREIST', 403);
      }
    }

    try {
      if (!opties.passkey) {
        return json(await run(auth, b));
      }
      const stap = await metStapOpEenmalig(auth as StapOpAuth, passkeyStapOpGeldig, () => run(auth, b));
      if (!stap.ok) {
        await schrijfBeheerAudit({
          actor,
          doel: { soort: 'postkwantum', naam: 'admin' },
          actie: 'owner.postkwantum.geweigerd',
          categorie: 'geheimen',
          resultaat: 'denied',
          reden: 'STEP_UP_REQUIRED',
        }).catch(() => null);
        return json({ error: 'STEP_UP_REQUIRED', reasonCode: 'STEP_UP_REQUIRED', methods: ['passkey'], maxAgeSeconds: 300 }, 403);
      }
      return json(stap.uit);
    } catch (e) {
      const code = String((e as Error).message || 'POSTKWANTUM_FOUT');
      if (/^POSTKWANTUM_[A-Z0-9_]{2,60}$/.test(code)) return error(code, 400);
      console.error('[postkwantum-admin]', code);
      return error('POSTKWANTUM_FOUT', 500);
    }
  }) as RouterMiddleware;

  const accountPoort = (
    opties: { passkey?: boolean },
    run: (auth: SessionOk, b: Record<string, unknown>) => Promise<unknown>,
  ): RouterMiddleware => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (!(await deps.vlagAan(auth.user))) return error('FEATURE_DISABLED', 404);
    if (auth.user.status !== 'approved' && !isEigenaar(auth.user)) return error('ACCOUNT_NOT_APPROVED', 403);

    const b = lijf(ctx.body);
    const actor = { id: auth.user.id, email: auth.user.email };
    try {
      if (!opties.passkey) {
        return json(await run(auth, b));
      }
      const stap = await metStapOpEenmalig(auth as StapOpAuth, passkeyStapOpGeldig, () => run(auth, b));
      if (!stap.ok) {
        await schrijfBeheerAudit({
          actor,
          doel: { soort: 'postkwantum', naam: 'account' },
          actie: 'owner.postkwantum.geweigerd',
          categorie: 'geheimen',
          resultaat: 'denied',
          reden: 'STEP_UP_REQUIRED',
        }).catch(() => null);
        return json({ error: 'STEP_UP_REQUIRED', reasonCode: 'STEP_UP_REQUIRED', methods: ['passkey'], maxAgeSeconds: 300 }, 403);
      }
      return json(stap.uit);
    } catch (e) {
      const code = String((e as Error).message || 'POSTKWANTUM_FOUT');
      if (/^POSTKWANTUM_[A-Z0-9_]{2,60}$/.test(code)) return error(code, 400);
      console.error('[postkwantum-account]', code);
      return error('POSTKWANTUM_FOUT', 500);
    }
  }) as RouterMiddleware;

  return {
    // ---------------------------------------------------------------------------------------------
    // 5 Beheer-routes (technisch contour, parallelle audits van 13 subdomeinen + 6 knooppunten)
    // ---------------------------------------------------------------------------------------------
    'POST /api/owner/postkwantum/overzicht': [adminPoort({ lezen: true }, async (auth) => {
      const [beleid, sleutels, audits] = await Promise.all([
        leesPostkwantumBeleid(auth.user.id, 'technisch').catch(() => leesPostkwantumBeleid('fallback', 'technisch').catch(() => undefined)),
        lijstPostkwantumSleutels(auth.user.id, 'technisch').catch(() => []),
        lijstPostkwantumAudits(auth.user.id, 'technisch', 8).catch(() => []),
      ]);
      const zelftest = voerPostkwantumZelftestUit();
      return {
        ok: true,
        beleid: beleid ?? null,
        sleutels,
        audits,
        zelftest,
        profielen: genereerVerhardingsProfielen(),
        envSleutel: pqcOmgevingSleutelNaam(),
        subdomeinenDef: POSTKWANTUM_SUBDOMEINEN,
        knooppuntenDef: POSTKWANTUM_KNOOPPUNTEN,
      };
    })],

    'POST /api/owner/postkwantum/audit': [adminPoort({ lezen: true }, async (auth, b) => {
      const limiet = await rateLimit(`pqc-audit:${auth.user.id}`, 20, 600);
      if (!limiet.ok) return { ok: false, error: 'RATE_LIMITED', retryAfter: limiet.retryAfter };

      const bereik: PostkwantumAuditBereik =
        b.bereik === 'subdomeinen' || b.bereik === 'knooppunten' || b.bereik === 'subdomein' || b.bereik === 'knooppunt'
          ? b.bereik
          : 'volledig';

      let subdomeinen = [] as Awaited<ReturnType<typeof auditAlleSubdomeinenParallel>>;
      let knooppunten = [] as Awaited<ReturnType<typeof auditAlleKnooppuntenParallel>>;
      let doelId = 'alle';

      if (bereik === 'subdomein') {
        if (!geldigSubdomeinId(b.doelId)) throw new Error('POSTKWANTUM_DOEL_ONGELDIG');
        doelId = b.doelId;
        subdomeinen = [await auditSubdomeinLive(b.doelId)];
      } else if (bereik === 'knooppunt') {
        if (!geldigKnooppuntId(b.doelId)) throw new Error('POSTKWANTUM_DOEL_ONGELDIG');
        doelId = b.doelId;
        knooppunten = [await auditKnooppuntLive(b.doelId, auth.user.id)];
      } else if (bereik === 'subdomeinen') {
        const ids = Array.isArray(b.ids) ? b.ids.filter(geldigSubdomeinId) : undefined;
        subdomeinen = await auditAlleSubdomeinenParallel(ids);
      } else if (bereik === 'knooppunten') {
        const ids = Array.isArray(b.ids) ? b.ids.filter(geldigKnooppuntId) : undefined;
        knooppunten = await auditAlleKnooppuntenParallel(ids, auth.user.id);
      } else {
        subdomeinen = await auditAlleSubdomeinenParallel();
        knooppunten = await auditAlleKnooppuntenParallel(undefined, auth.user.id, subdomeinen);
      }

      const samenvatting = berekenPostkwantumScore(subdomeinen, knooppunten);
      const actieveBundel = await zorgActieveSleutel(auth.user.id, 'technisch', 'knooppunt_attest', 'Атестаційний ключ щита').catch(() => null);
      const attest = actieveBundel
        ? ondertekenPostkwantumAttest({
            bereik,
            doelId,
            score: samenvatting.score,
            subdomeinen: subdomeinen.map((s) => ({ id: s.id, host: s.host, stand: s.stand, kem: s.kemGroep, tls12Geweigerd: s.tls12Geweigerd })),
            knooppunten: knooppunten.map((k) => ({ id: k.id, stand: k.stand, kwantumVeilig: k.kwantumVeilig })),
            op: new Date().toISOString(),
          }, actieveBundel.bundel)
        : null;

      const opgeslagen = await bewaarPostkwantumAudit(auth.user.id, 'technisch', {
        bereik,
        doelId,
        score: samenvatting.score,
        kwantumGereed: samenvatting.subdomeinenPqTls + samenvatting.knooppuntenOk,
        totaalDoelen: samenvatting.subdomeinenTotaal + samenvatting.knooppuntenTotaal,
        samenvatting: samenvatting as unknown as Record<string, unknown>,
        handtekening: attest,
      }).catch(() => null);

      await schrijfBeheerAudit({
        actor: { id: auth.user.id, email: auth.user.email },
        doel: { soort: 'postkwantum', id: doelId, naam: bereik },
        actie: 'owner.postkwantum.audit.uitgevoerd',
        categorie: 'geheimen',
        resultaat: 'success',
        details: { bereik, doelId, score: samenvatting.score, subPq: samenvatting.subdomeinenPqTls, knpOk: samenvatting.knooppuntenOk },
      }).catch(() => null);

      return { ok: true, bereik, doelId, samenvatting, subdomeinen, knooppunten, attest, opgeslagenId: opgeslagen?.id ?? null };
    })],

    'POST /api/owner/postkwantum/beleid-opslaan': [adminPoort({}, async (auth, b) => {
      const beleid = await slaPostkwantumBeleidOp(auth.user.id, 'technisch', b.beleid ?? b);
      await schrijfBeheerAudit({
        actor: { id: auth.user.id, email: auth.user.email },
        doel: { soort: 'postkwantum', naam: 'technisch' },
        actie: 'owner.postkwantum.beleid.opgeslagen',
        categorie: 'geheimen',
        resultaat: 'success',
        reden: beleid.reden,
        details: { profiel: beleid.profiel, vereisPqBackups: beleid.vereisPqBackups, interval: beleid.auditIntervalUren },
      }).catch(() => null);
      return { ok: true, beleid };
    })],

    'POST /api/owner/postkwantum/sleutel-roteren': [adminPoort({ passkey: true }, async (auth, b) => {
      const label = typeof b.label === 'string' ? b.label.trim().slice(0, 80) : 'Ключ атестації постквантового щита';
      const sleutel = await roteerPostkwantumSleutel(auth.user.id, 'technisch', 'knooppunt_attest', label);
      await schrijfBeheerAudit({
        actor: { id: auth.user.id, email: auth.user.email },
        doel: { soort: 'postkwantum', id: sleutel.id, naam: sleutel.vingerafdrukSha256.slice(0, 16) },
        actie: 'owner.postkwantum.sleutel.geroteerd',
        categorie: 'geheimen',
        resultaat: 'success',
        details: { algoritmeKem: sleutel.algoritmeKem, algoritmeDsa: sleutel.algoritmeDsa },
      }).catch(() => null);
      return { ok: true, sleutel };
    })],

    'POST /api/owner/postkwantum/attest-verifieren': [adminPoort({ lezen: true }, async (_auth, b) => {
      const zelftest = b.zelftest === true ? voerPostkwantumZelftestUit() : undefined;
      if (!b.attest && zelftest) return { ok: true, zelftest };
      const verificatie = verifieerPostkwantumAttest(b.attest as PostkwantumAttest);
      return { ok: verificatie.ok, verificatie, zelftest };
    })],

    // ---------------------------------------------------------------------------------------------
    // 5 Account-routes (persoonlijke ruimte 'prive', X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65)
    // ---------------------------------------------------------------------------------------------
    'POST /api/owner/identity/postkwantum/status': [accountPoort({}, async (auth) => {
      const [beleid, sleutels, gereedheid] = await Promise.all([
        leesPostkwantumBeleid(auth.user.id, 'prive').catch(() => leesPostkwantumBeleid('fallback', 'prive').catch(() => undefined)),
        lijstPostkwantumSleutels(auth.user.id, 'prive').catch(() => []),
        auditAccountPostkwantum(auth.user.id),
      ]);
      return { ok: true, beleid: beleid ?? null, sleutels, gereedheid };
    })],

    'POST /api/owner/identity/postkwantum/beleid': [accountPoort({}, async (auth, b) => {
      const beleid = await slaPostkwantumBeleidOp(auth.user.id, 'prive', b.beleid ?? b);
      await schrijfBeheerAudit({
        actor: { id: auth.user.id, email: auth.user.email },
        doel: { soort: 'postkwantum', naam: 'prive' },
        actie: 'owner.postkwantum.account_beleid.opgeslagen',
        categorie: 'geheimen',
        resultaat: 'success',
        details: { profiel: beleid.profiel, hybride: beleid.hybrideHandtekeningVerplicht },
      }).catch(() => null);
      return { ok: true, beleid };
    })],

    'POST /api/owner/identity/postkwantum/sleutel-maken': [accountPoort({ passkey: true }, async (auth, b) => {
      const label = typeof b.label === 'string' ? b.label.trim().slice(0, 80) : 'Особистий гібридний ключ ML-KEM-768';
      const sleutel = await roteerPostkwantumSleutel(auth.user.id, 'prive', 'account_capsule', label);
      await schrijfBeheerAudit({
        actor: { id: auth.user.id, email: auth.user.email },
        doel: { soort: 'postkwantum', id: sleutel.id, naam: sleutel.vingerafdrukSha256.slice(0, 16) },
        actie: 'owner.postkwantum.account_sleutel.aangemaakt',
        categorie: 'geheimen',
        resultaat: 'success',
        details: { algoritmeKem: sleutel.algoritmeKem, algoritmeDsa: sleutel.algoritmeDsa },
      }).catch(() => null);
      return { ok: true, sleutel };
    })],

    'POST /api/owner/identity/postkwantum/capsule-verzegelen': [accountPoort({}, async (auth, b) => {
      const limiet = await rateLimit(`pqc-capsule-seal:${auth.user.id}`, 30, 600);
      if (!limiet.ok) return { ok: false, error: 'RATE_LIMITED', retryAfter: limiet.retryAfter };
      const tekst = typeof b.tekst === 'string' ? b.tekst : '';
      const sleutels = await lijstPostkwantumSleutels(auth.user.id, 'prive');
      const actief = sleutels.find((s) => s.doel === 'account_capsule' && s.actief);
      if (!actief) throw new Error('POSTKWANTUM_SLEUTEL_VEREIST');
      const capsule = verzegelPostkwantumCapsule(tekst, actief);
      await schrijfBeheerAudit({
        actor: { id: auth.user.id, email: auth.user.email },
        doel: { soort: 'postkwantum', id: actief.id, naam: 'capsule' },
        actie: 'owner.postkwantum.capsule.verzegeld',
        categorie: 'geheimen',
        resultaat: 'success',
      }).catch(() => null);
      return { ok: true, capsule };
    })],

    'POST /api/owner/identity/postkwantum/capsule-openen': [accountPoort({ passkey: true }, async (auth, b) => {
      const capsule = b.capsule as PostkwantumCapsule;
      if (!capsule || typeof capsule !== 'object' || typeof capsule.sleutelId !== 'string') {
        throw new Error('POSTKWANTUM_CAPSULE_ONGELDIG');
      }
      const { geheim } = await haalGeheimeSleutel(auth.user.id, 'prive', capsule.sleutelId);
      const tekst = openPostkwantumCapsule(capsule, geheim);
      await schrijfBeheerAudit({
        actor: { id: auth.user.id, email: auth.user.email },
        doel: { soort: 'postkwantum', id: capsule.sleutelId, naam: 'capsule' },
        actie: 'owner.postkwantum.capsule.geopend',
        categorie: 'geheimen',
        resultaat: 'success',
      }).catch(() => null);
      return { ok: true, tekst };
    })],
  };
}
