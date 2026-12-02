// Серверна служба Справ (Zaken / Dossiers) розумного простору Mijn Ruimte Cloud (CLOUD-002, КТ-2, міграція 0349).
// Serverdienst voor Zaken (dossiers) van Mijn Ruimte Cloud met strikte ruimte-isolatie, verzegelde notities en agendakoppeling.

import { createHash, randomUUID } from 'node:crypto';
import { db, error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { geldigeTijdzone, legeVorm, vormFouten } from '../shared/agenda-model';
import type {
  CloudAiBronRef,
  CloudBelangReden,
  CloudBelangrijkheid,
  CloudGebeurtenis,
  CloudZaak,
  CloudZaakAiSamenvatting,
  CloudZaakBetaling,
  CloudZaakDetail,
  CloudZaakKoppeling,
  CloudZaakKoppelingSoort,
  CloudZaakLid,
  CloudZaakLidRol,
  CloudZaakStatus,
  CloudZaakTermijn,
} from '../shared/cloud-slimme-model';
import { vastAfspraakId } from '../shared/klantrelatie-koppelingen';
import { hoortBij, ladeFilter, ladeVelden, type Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import { gebeurtenisAanmaken } from './agenda-google';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import { noteerCloudGebeurtenis } from './cloud-gebeurtenissen';
import { controleerBelgischeOgm, isGeldigIban } from './cloud-herkenning';
import {
  cloudSql,
  isCloudSleutelGeslotenFout,
  ontzegelCloudVeld,
  sleutelkluisGeslotenAntwoord,
  verzegelCloudVeld,
} from './cloud-opslag-versleuteling';
import { pasCloudBestandOrganisatieToe } from './cloud-vnext-bestanden';
import { vnextFoutAntwoord } from './cloud-vnext-fout';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { ladeOf, metLade } from './ruimte-cloud-agenda';

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOUD_WORKSPACES = 'cloud_workspaces_v1';

const str = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

const isoOfNu = (v: unknown): string => {
  if (!v) return new Date().toISOString();
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

const isoDatumOfNull = (v: unknown): string | null => {
  if (!v) return null;
  if (v instanceof Date && Number.isFinite(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  if (ISO_DATUM_RE.test(s)) return s;
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
};

interface VerzegeldZaakInhoud {
  notities: Array<{ id: string; tekst: string; bijgewerktOp: string }>;
  aiSamenvattingTekst?: string;
  aiSamenvattingOp?: string;
}

const GELDIGE_STATUS: ReadonlySet<string> = new Set(['actief', 'wacht', 'afgerond', 'gearchiveerd']);
const GELDIGE_BELANG: ReadonlySet<string> = new Set(['dringend', 'belangrijk', 'aandacht', 'gewoon']);
const GELDIGE_TERMIJN_SOORT: ReadonlySet<string> = new Set(['deadline', 'vervaldatum', 'afspraak', 'verlenging', 'herinnering']);

function normaliseerKoppelingSoort(rauw: string): { dbSoort: string; apiSoort: CloudZaakKoppelingSoort } | null {
  const s = rauw.trim().toLowerCase();
  if (s === 'cloud_bestand' || s === 'bestand') return { dbSoort: 'cloud_bestand', apiSoort: 'cloud_bestand' };
  if (s === 'map') return { dbSoort: 'map', apiSoort: 'cloud_bestand' };
  if (s === 'mail_bericht' || s === 'mail') return { dbSoort: 'mail_bericht', apiSoort: 'mail_bericht' };
  if (s === 'agenda_afspraak' || s === 'agenda') return { dbSoort: 'agenda_afspraak', apiSoort: 'agenda_afspraak' };
  if (s === 'bord_taak' || s === 'taak') return { dbSoort: 'bord_taak', apiSoort: 'bord_taak' };
  if (s === 'notitie' || s === 'contact') return { dbSoort: s, apiSoort: 'notitie' };
  if (s === 'github_item' || s === 'github') return { dbSoort: 'github_item', apiSoort: 'github_item' };
  if (s === 'externe_bron' || s === 'externe_link') return { dbSoort: 'externe_bron', apiSoort: 'externe_bron' };
  return null;
}

async function leesVerzegeldZaakInhoud(lade: Lade, zaakId: string, verzegeld: string): Promise<VerzegeldZaakInhoud> {
  if (!verzegeld) return { notities: [] };
  const open = await ontzegelCloudVeld(lade, 'cloud_zaken', verzegeld, zaakId, 'inhoud');
  if (!open) return { notities: [] };
  try {
    const parsed = JSON.parse(open) as Partial<VerzegeldZaakInhoud>;
    const notities = Array.isArray(parsed.notities)
      ? parsed.notities
          .filter((n) => n && typeof n === 'object' && typeof n.tekst === 'string')
          .map((n) => ({
            id: str(n.id, 80) || randomUUID(),
            tekst: str(n.tekst, 8000),
            bijgewerktOp: str(n.bijgewerktOp, 48) || new Date().toISOString(),
          }))
      : [];
    return {
      notities,
      ...(typeof parsed.aiSamenvattingTekst === 'string' ? { aiSamenvattingTekst: parsed.aiSamenvattingTekst } : {}),
      ...(typeof parsed.aiSamenvattingOp === 'string' ? { aiSamenvattingOp: parsed.aiSamenvattingOp } : {}),
    };
  } catch {
    return { notities: [] };
  }
}

async function synchroniseerBestaandeWorkspacesNaarZaken(lade: Lade): Promise<void> {
  try {
    const lijst = await db.list<Record<string, any>>(CLOUD_WORKSPACES, { filter: ladeFilter(lade) });
    const actief = (lijst.items || []).filter(
      (item) => hoortBij(item as any, lade) && item.status === 'active' && !item.archivedAt && item.id,
    );
    for (const ws of actief) {
      const wsId = String(ws.id);
      const titel = str(ws.title, 200) || 'Робоча справа';
      const beschrijving = str(ws.description, 2000);
      await cloudSql(
        lade,
        `INSERT INTO app.cloud_zaken (
           user_id, ruimte, titel, beschrijving, categorie_id, status, belangrijkheid, legacy_workspace_id
         ) VALUES ($1, $2, $3, $4, 'werk', 'actief', 'gewoon', $5)
         ON CONFLICT (user_id, ruimte, legacy_workspace_id) WHERE legacy_workspace_id IS NOT NULL DO NOTHING`,
        [lade.userId, lade.ruimte, titel, beschrijving, wsId],
      );
    }
  } catch {
    // Помилка синхронізації спадкових записів не блокує основну роботу Справ
  }
}

async function maakCompatWorkspaceRecord(lade: Lade, titel: string, beschrijving: string): Promise<string | null> {
  try {
    const genormaliseerd = titel.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120);
    const bestaande = await db.list<Record<string, any>>(CLOUD_WORKSPACES, { filter: ladeFilter(lade) });
    const treffer = (bestaande.items || []).find(
      (w) => hoortBij(w as any, lade) && w.status === 'active' && !w.archivedAt && String(w.normalizedTitle || '') === genormaliseerd,
    );
    if (treffer?.id) {
      // Перевіряємо, чи цей legacy_workspace_id ще не прив'язаний до іншої Справи
      const gekoppeld = await cloudSql(
        lade,
        `SELECT id FROM app.cloud_zaken WHERE user_id = $1 AND ruimte = $2 AND legacy_workspace_id = $3 LIMIT 1`,
        [lade.userId, lade.ruimte, String(treffer.id)],
        { lezen: true },
      );
      if (!gekoppeld.rows[0]) return String(treffer.id);
    }
    const nu = Date.now();
    const record = {
      ...ladeVelden(lade),
      title: titel.slice(0, 100),
      normalizedTitle: `${genormaliseerd}-${nu.toString(36)}`.slice(0, 120),
      description: beschrijving.slice(0, 500),
      template: 'project',
      sections: ['Bestanden', 'Notities', 'Taken'],
      status: 'active',
      createdAt: nu,
      updatedAt: nu,
      archivedAt: 0,
    };
    const [wsId] = await db.add(CLOUD_WORKSPACES, [record]);
    return wsId ? String(wsId) : null;
  } catch {
    return null;
  }
}

async function leesZaakSamenvattingen(lade: Lade, opties: { zaakId?: string; inclusiefArchief?: boolean } = {}): Promise<CloudZaak[]> {
  const voorwaarden = ['z.user_id = $1', 'z.ruimte = $2'];
  const params: unknown[] = [lade.userId, lade.ruimte];

  if (opties.zaakId) {
    params.push(opties.zaakId);
    voorwaarden.push(`z.id = $${params.length}::uuid`);
  } else if (!opties.inclusiefArchief) {
    voorwaarden.push(`z.status <> 'gearchiveerd'`);
  }

  const res = await cloudSql<Record<string, any>>(
    lade,
    `SELECT z.*,
            (
              SELECT count(DISTINCT b_id)::int FROM (
                SELECT bm.id AS b_id
                  FROM app.cloud_bestanden_meta bm
                 WHERE bm.user_id = z.user_id AND bm.ruimte = z.ruimte AND bm.zaak_id = z.id AND bm.verwijderd_op IS NULL
                UNION
                SELECT zk.bron_id AS b_id
                  FROM app.cloud_zaak_koppelingen zk
                 WHERE zk.user_id = z.user_id AND zk.ruimte = z.ruimte AND zk.zaak_id = z.id
                   AND zk.bron_soort IN ('cloud_bestand', 'bestand')
              ) AS bestanden_uniek
            ) AS aantal_bestanden,
            (
              (SELECT count(*)::int FROM app.cloud_zaak_termijnen t
                WHERE t.user_id = z.user_id AND t.ruimte = z.ruimte AND t.zaak_id = z.id AND t.afgerond_op IS NULL)
              +
              (SELECT count(*)::int FROM app.cloud_zaak_koppelingen tk
                WHERE tk.user_id = z.user_id AND tk.ruimte = z.ruimte AND tk.zaak_id = z.id AND tk.bron_soort IN ('bord_taak', 'taak'))
            ) AS aantal_open_taken,
            (
              SELECT min(t.op_datum) FROM app.cloud_zaak_termijnen t
               WHERE t.user_id = z.user_id AND t.ruimte = z.ruimte AND t.zaak_id = z.id AND t.afgerond_op IS NULL
            ) AS volgende_termijn_op,
            COALESCE((
              SELECT sum(b.bedrag_centen)::bigint FROM app.cloud_zaak_betalingen b
               WHERE b.user_id = z.user_id AND b.ruimte = z.ruimte AND b.zaak_id = z.id AND b.status IN ('open', 'te_betalen')
            ), 0) AS openstaand_centen,
            COALESCE((
              SELECT b.valuta FROM app.cloud_zaak_betalingen b
               WHERE b.user_id = z.user_id AND b.ruimte = z.ruimte AND b.zaak_id = z.id
               ORDER BY b.aangemaakt_op DESC LIMIT 1
            ), 'EUR') AS hoofd_valuta
       FROM app.cloud_zaken z
      WHERE ${voorwaarden.join(' AND ')}
      ORDER BY
        CASE z.belangrijkheid
          WHEN 'dringend' THEN 0
          WHEN 'belangrijk' THEN 1
          WHEN 'aandacht' THEN 2
          ELSE 3
        END ASC,
        z.bijgewerkt_op DESC`,
    params,
    { lezen: true },
  );

  return res.rows.map((r) => ({
    id: String(r.id),
    titel: str(r.titel, 200),
    beschrijving: str(r.beschrijving, 2000),
    categorieId: r.categorie_id ? str(r.categorie_id, 64) : null,
    status: (GELDIGE_STATUS.has(str(r.status)) ? str(r.status) : 'actief') as CloudZaakStatus,
    belangrijkheid: (GELDIGE_BELANG.has(str(r.belangrijkheid)) ? str(r.belangrijkheid) : 'gewoon') as CloudBelangrijkheid,
    belangRedenen: Array.isArray(r.belang_redenen) ? (r.belang_redenen as CloudBelangReden[]) : [],
    volgendeTermijnOp: r.volgende_termijn_op ? isoOfNu(r.volgende_termijn_op) : null,
    aantalBestanden: Number(r.aantal_bestanden || 0),
    aantalOpenTaken: Number(r.aantal_open_taken || 0),
    openstaandCenten: Number(r.openstaand_centen || 0),
    valuta: str(r.hoofd_valuta, 8) || 'EUR',
    workspaceIdCompat: r.legacy_workspace_id ? str(r.legacy_workspace_id, 200) : null,
    aangemaaktOp: isoOfNu(r.aangemaakt_op),
    bijgewerktOp: isoOfNu(r.bijgewerkt_op),
  }));
}

export async function leesCloudZaakDetail(lade: Lade, zaakId: string): Promise<CloudZaakDetail | null> {
  if (!UUID_RE.test(zaakId)) return null;
  const basisLijst = await leesZaakSamenvattingen(lade, { zaakId, inclusiefArchief: true });
  const basis = basisLijst[0];
  if (!basis) return null;

  const [zaakRijRes, kopRes, termRes, betRes, ledRes, gebRes] = await Promise.all([
    cloudSql<Record<string, any>>(
      lade,
      `SELECT verzegeld_inhoud, ai_bronnen FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
      [zaakId, lade.userId, lade.ruimte],
      { lezen: true },
    ),
    cloudSql<Record<string, any>>(
      lade,
      `SELECT * FROM app.cloud_zaak_koppelingen WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 ORDER BY aangemaakt_op DESC`,
      [zaakId, lade.userId, lade.ruimte],
      { lezen: true },
    ),
    cloudSql<Record<string, any>>(
      lade,
      `SELECT * FROM app.cloud_zaak_termijnen WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 ORDER BY op_datum ASC, aangemaakt_op ASC`,
      [zaakId, lade.userId, lade.ruimte],
      { lezen: true },
    ),
    cloudSql<Record<string, any>>(
      lade,
      `SELECT *, to_char(uiterste_datum, 'YYYY-MM-DD') AS uiterste_iso
         FROM app.cloud_zaak_betalingen
        WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3
        ORDER BY COALESCE(uiterste_datum, CURRENT_DATE + 3650) ASC, aangemaakt_op DESC`,
      [zaakId, lade.userId, lade.ruimte],
      { lezen: true },
    ),
    cloudSql<Record<string, any>>(
      lade,
      `SELECT * FROM app.cloud_zaak_leden WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 ORDER BY aangemaakt_op ASC`,
      [zaakId, lade.userId, lade.ruimte],
      { lezen: true },
    ),
    cloudSql<Record<string, any>>(
      lade,
      `SELECT * FROM app.cloud_gebeurtenissen
        WHERE user_id = $1 AND ruimte = $2 AND (zaak_id = $3::uuid OR (doel_soort = 'zaak' AND doel_id = $4))
        ORDER BY id DESC LIMIT 80`,
      [lade.userId, lade.ruimte, zaakId, zaakId],
      { lezen: true },
    ),
  ]);

  const zaakRij = zaakRijRes.rows[0] || {};
  const inhoud = await leesVerzegeldZaakInhoud(lade, zaakId, str(zaakRij.verzegeld_inhoud, 100_000));
  const aiBronnen = Array.isArray(zaakRij.ai_bronnen) ? (zaakRij.ai_bronnen as CloudAiBronRef[]) : [];
  const aiSamenvatting: CloudZaakAiSamenvatting | null = inhoud.aiSamenvattingTekst
    ? {
        tekst: inhoud.aiSamenvattingTekst,
        bronnen: aiBronnen,
        gegenereerdOp: inhoud.aiSamenvattingOp || basis.bijgewerktOp,
      }
    : null;

  const koppelingen: CloudZaakKoppeling[] = kopRes.rows.map((k) => {
    const genorm = normaliseerKoppelingSoort(str(k.bron_soort)) || { apiSoort: 'externe_bron' as CloudZaakKoppelingSoort };
    return {
      id: String(k.id),
      zaakId,
      soort: genorm.apiSoort,
      doelId: str(k.bron_id, 300),
      titel: str(k.titel_hint, 300),
      metadata: k.meta && typeof k.meta === 'object' ? (k.meta as Record<string, unknown>) : {},
      toegevoegdOp: isoOfNu(k.aangemaakt_op),
    };
  });

  const termijnen: CloudZaakTermijn[] = termRes.rows.map((t) => ({
    id: String(t.id),
    zaakId,
    titel: str(t.titel, 240),
    op: isoOfNu(t.op_datum),
    belangrijkheid: (GELDIGE_BELANG.has(str(t.belangrijkheid)) ? str(t.belangrijkheid) : 'belangrijk') as CloudBelangrijkheid,
    afgevinktOp: t.afgerond_op ? isoOfNu(t.afgerond_op) : null,
    agendaAfspraakId: str(t.agenda_event_id, 240) || null,
    bestandId: t.bestand_id ? str(t.bestand_id, 200) : null,
  }));

  const betalingen: CloudZaakBetaling[] = betRes.rows.map((b) => {
    const rawStatus = str(b.status);
    const status: CloudZaakBetaling['status'] =
      rawStatus === 'betaald' ? 'betaald' : rawStatus === 'geannuleerd' ? 'geannuleerd' : 'open';
    return {
      id: String(b.id),
      zaakId,
      bestandId: b.bestand_id ? str(b.bestand_id, 200) : null,
      begunstigde: str(b.begunstigde, 200),
      bedragCenten: Number(b.bedrag_centen || 0),
      valuta: str(b.valuta, 8) || 'EUR',
      iban: str(b.iban, 42),
      gestructureerdeMededeling: str(b.gestructureerde_mededeling, 40),
      uitersteDatum: str(b.uiterste_iso, 16) || isoDatumOfNull(b.uiterste_datum),
      status,
      betaaldOp: b.betaald_op ? isoOfNu(b.betaald_op) : null,
    };
  });

  const leden: CloudZaakLid[] = ledRes.rows.map((l) => {
    const rawRol = str(l.rol);
    const rol: CloudZaakLidRol = rawRol === 'eigenaar' ? 'eigenaar' : rawRol === 'bewerker' ? 'bewerker' : 'lezer';
    return {
      id: String(l.id),
      zaakId,
      email: str(l.lid_email, 200),
      naam: str(l.lid_naam, 160),
      lidUserId: l.lid_user_id ? str(l.lid_user_id, 200) : null,
      rol,
      toegevoegdOp: isoOfNu(l.aangemaakt_op),
    };
  });

  const gebeurtenissen: CloudGebeurtenis[] = gebRes.rows.map((g) => ({
    id: String(g.id),
    actieCode: str(g.actie, 120),
    doelSoort: 'zaak',
    doelId: str(g.doel_id, 200) || zaakId,
    doelNaam: str(g.doel_naam, 240) || basis.titel,
    zaakId,
    uitvoerderSoort: 'eigenaar',
    metadata: g.details && typeof g.details === 'object' ? (g.details as Record<string, unknown>) : {},
    op: isoOfNu(g.aangemaakt_op),
  }));

  return {
    ...basis,
    koppelingen,
    termijnen,
    betalingen,
    notities: inhoud.notities,
    leden,
    aiSamenvatting,
    gebeurtenissen,
  };
}

export function cloudZakenRoutes(
  requireSession: RequireSession,
  opties: { vlagAan?: (u: { id: string }) => Promise<boolean> } = {},
): Record<string, RouterMiddleware[]> {
  const handler: RouterMiddleware = async (ctx: Ctx): Promise<Resp> => {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode === 'UNAUTHENTICATED' ? 401 : 403);
    if (auth.service !== 'cloud' && auth.service !== 'hub') return error('SERVICE_SESSION_MISMATCH', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
    if (opties.vlagAan && !(await opties.vlagAan(auth.user))) return error('NIET_BESCHIKBAAR', 404);

    const d = bodyOf(ctx.body);
    const actie = str(d.actie || 'lijst').toLowerCase();
    const isLezen = actie === 'lijst' || actie === 'detail';
    const weigering = controleerCloudVerzoekRechten(auth.user, d, !isLezen);
    if (weigering) return weigering;

    const lade = ladeOf(auth.user.id);

    try {
      if (actie === 'lijst') {
        await synchroniseerBestaandeWorkspacesNaarZaken(lade);
        const inclusiefArchief = d.inclusiefArchief === true || str(d.status) === 'gearchiveerd' || str(d.status) === 'alle';
        let zaken = await leesZaakSamenvattingen(lade, { inclusiefArchief });
        const categorieFilter = str(d.categorieId, 64);
        if (categorieFilter) zaken = zaken.filter((z) => z.categorieId === categorieFilter);
        const statusFilter = str(d.status, 32);
        if (statusFilter && GELDIGE_STATUS.has(statusFilter)) {
          zaken = zaken.filter((z) => z.status === statusFilter);
        }
        return json({ ok: true, zaken });
      }

      if (actie === 'nieuw') {
        const titel = str(d.titel || d.naam, 200);
        if (titel.length < 2) return error('ZAAK_TITEL_VEREIST', 400);
        const beschrijving = str(d.beschrijving, 2000);
        const categorieId = str(d.categorieId, 64) || null;
        const belangrijkheid = (GELDIGE_BELANG.has(str(d.belangrijkheid)) ? str(d.belangrijkheid) : 'gewoon') as CloudBelangrijkheid;
        const kleur = str(d.kleur, 32) || 'accent';
        const icoon = str(d.icoon, 48) || 'briefcase';

        const legacyWsId = await maakCompatWorkspaceRecord(lade, titel, beschrijving);
        const ins = await cloudSql<{ id: string }>(
          lade,
          `INSERT INTO app.cloud_zaken (
             user_id, ruimte, titel, beschrijving, categorie_id, status, belangrijkheid, kleur, icoon, legacy_workspace_id
           ) VALUES ($1, $2, $3, $4, $5, 'actief', $6, $7, $8, $9)
           RETURNING id`,
          [lade.userId, lade.ruimte, titel, beschrijving, categorieId, belangrijkheid, kleur, icoon, legacyWsId],
        );
        const zaakId = String(ins.rows[0].id);

        if (auth.user.email) {
          await cloudSql(
            lade,
            `INSERT INTO app.cloud_zaak_leden (zaak_id, user_id, ruimte, lid_email, lid_user_id, rol, toegekend_door)
             VALUES ($1::uuid, $2, $3, $4, $5, 'eigenaar', $5)
             ON CONFLICT (zaak_id, lid_email) DO NOTHING`,
            [zaakId, lade.userId, lade.ruimte, auth.user.email.toLowerCase().slice(0, 200), auth.user.id],
          );
        }

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.aangemaakt',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: titel,
          zaakId,
          details: { categorieId, belangrijkheid },
          naarBeheerJournaal: true,
        });

        const detail = await leesCloudZaakDetail(lade, zaakId);
        return json({ ok: true, id: zaakId, zaak: detail, ...(detail || {}) });
      }

      const zaakId = str(d.zaakId || d.id, 64);
      if (!UUID_RE.test(zaakId)) return error('ZAAK_ONBEKEND', 404);

      if (actie === 'detail') {
        const detail = await leesCloudZaakDetail(lade, zaakId);
        if (!detail) return error('ZAAK_ONBEKEND', 404);
        return json({ ok: true, zaak: detail, ...detail });
      }

      // Перевіряємо належність Справи поточному (lade.userId, lade.ruimte) для всіх змінювальних операцій
      const zaakControle = await cloudSql<Record<string, any>>(
        lade,
        `SELECT * FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [zaakId, lade.userId, lade.ruimte],
        { lezen: true },
      );
      const zaakRij = zaakControle.rows[0];
      if (!zaakRij) return error('ZAAK_ONBEKEND', 404);

      if (actie === 'wijzig') {
        const titel = d.titel !== undefined ? str(d.titel, 200) : str(zaakRij.titel, 200);
        if (titel.length < 2) return error('ZAAK_TITEL_VEREIST', 400);
        const beschrijving = d.beschrijving !== undefined ? str(d.beschrijving, 2000) : str(zaakRij.beschrijving, 2000);
        const categorieId = d.categorieId !== undefined ? (str(d.categorieId, 64) || null) : (zaakRij.categorie_id ? str(zaakRij.categorie_id, 64) : null);
        const status = d.status !== undefined && GELDIGE_STATUS.has(str(d.status)) ? str(d.status) : str(zaakRij.status);
        const belangrijkheid = d.belangrijkheid !== undefined && GELDIGE_BELANG.has(str(d.belangrijkheid))
          ? str(d.belangrijkheid)
          : str(zaakRij.belangrijkheid);
        const kleur = d.kleur !== undefined ? (str(d.kleur, 32) || 'accent') : str(zaakRij.kleur, 32);
        const icoon = d.icoon !== undefined ? (str(d.icoon, 48) || 'briefcase') : str(zaakRij.icoon, 48);

        await cloudSql(
          lade,
          `UPDATE app.cloud_zaken
              SET titel = $4,
                  beschrijving = $5,
                  categorie_id = $6,
                  status = $7,
                  belangrijkheid = $8,
                  kleur = $9,
                  icoon = $10,
                  gearchiveerd_op = CASE WHEN $7 = 'gearchiveerd' THEN COALESCE(gearchiveerd_op, now()) ELSE NULL END,
                  bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [zaakId, lade.userId, lade.ruimte, titel, beschrijving, categorieId, status, belangrijkheid, kleur, icoon],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.gewijzigd',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: titel,
          zaakId,
          details: { status, categorieId, belangrijkheid },
          naarBeheerJournaal: true,
        });

        const detail = await leesCloudZaakDetail(lade, zaakId);
        return json({ ok: true, zaak: detail });
      }

      if (actie === 'archiveer') {
        await cloudSql(
          lade,
          `UPDATE app.cloud_zaken
              SET status = 'gearchiveerd', gearchiveerd_op = now(), bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [zaakId, lade.userId, lade.ruimte],
        );
        if (zaakRij.legacy_workspace_id) {
          const wsId = String(zaakRij.legacy_workspace_id);
          const [wsRauw] = await db.get<Record<string, any>>(CLOUD_WORKSPACES, [wsId]).catch(() => [null]);
          if (wsRauw && hoortBij(wsRauw as any, lade)) {
            const { id: _wegId, ...wsZonderId } = wsRauw;
            await db.update(CLOUD_WORKSPACES, [
              { id: wsId, record: { ...wsZonderId, status: 'archived', archivedAt: Date.now(), updatedAt: Date.now() } },
            ]).catch(() => undefined);
          }
        }
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.gearchiveerd',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: str(zaakRij.titel, 200),
          zaakId,
          naarBeheerJournaal: true,
        });
        const detail = await leesCloudZaakDetail(lade, zaakId);
        return json({ ok: true, zaak: detail });
      }

      if (actie === 'koppel') {
        const soortPaar = normaliseerKoppelingSoort(str(d.soort || d.bronSoort));
        if (!soortPaar) return error('KOPPELING_SOORT_ONGELDIG', 400);
        const bronId = str(d.doelId || d.bronId, 300);
        if (!bronId) return error('KOPPELING_DOEL_VEREIST', 400);

        let titelHint = str(d.titel || d.label || d.titelHint, 300);

        // Сувора перевірка міжкористувацької та міжпросторової (prive ↔ technisch) ізоляції для файлів і тек!
        if (soortPaar.dbSoort === 'cloud_bestand') {
          const bestRes = await cloudSql<{ id: string; naam: string }>(
            lade,
            `SELECT id, naam FROM app.cloud_bestanden_meta
              WHERE id = $1 AND user_id = $2 AND ruimte = $3 AND verwijderd_op IS NULL
              LIMIT 1`,
            [bronId, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (!bestRes.rows[0]) return error('BESTAND_ONBEKEND', 404);
          if (!titelHint) titelHint = str(bestRes.rows[0].naam, 300);
          await pasCloudBestandOrganisatieToe(lade, bronId, { zaakId });
        } else if (soortPaar.dbSoort === 'map') {
          const [mapRauw] = await db.get<Record<string, any>>('cloud_mappen_v1', [bronId]);
          if (!mapRauw || !hoortBij(mapRauw as any, lade)) return error('MAP_ONBEKEND', 404);
          if (!titelHint) titelHint = str(mapRauw.naam, 300);
        }

        const meta = d.metadata && typeof d.metadata === 'object' && !Array.isArray(d.metadata)
          ? (d.metadata as Record<string, unknown>)
          : {};
        const postvakId = str(d.postvakId, 300);
        const rol = str(d.rol, 64) || 'bijlage';

        const kopIns = await cloudSql<Record<string, any>>(
          lade,
          `INSERT INTO app.cloud_zaak_koppelingen (
             zaak_id, user_id, ruimte, bron_soort, bron_id, postvak_id, rol, titel_hint, meta
           ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
           ON CONFLICT (zaak_id, bron_soort, bron_id) DO UPDATE SET
             titel_hint = EXCLUDED.titel_hint,
             meta = EXCLUDED.meta
           RETURNING *`,
          [zaakId, lade.userId, lade.ruimte, soortPaar.dbSoort, bronId, postvakId, rol, titelHint, jsonbTekst(meta)],
        );

        await cloudSql(
          lade,
          `UPDATE app.cloud_zaken SET bijgewerkt_op = now() WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [zaakId, lade.userId, lade.ruimte],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.gekoppeld',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: str(zaakRij.titel, 200),
          zaakId,
          details: { bronSoort: soortPaar.dbSoort, bronId },
        });

        const k = kopIns.rows[0];
        return json({
          ok: true,
          koppeling: {
            id: String(k.id),
            zaakId,
            soort: soortPaar.apiSoort,
            doelId: bronId,
            titel: titelHint,
            metadata: meta,
            toegevoegdOp: isoOfNu(k.aangemaakt_op),
          },
        });
      }

      if (actie === 'ontkoppel') {
        const koppelingId = str(d.koppelingId, 64);
        const soortPaar = normaliseerKoppelingSoort(str(d.soort || d.bronSoort));
        const bronId = str(d.doelId || d.bronId, 300);

        if (koppelingId && UUID_RE.test(koppelingId)) {
          const r = await cloudSql<{ bron_soort: string; bron_id: string }>(
            lade,
            `DELETE FROM app.cloud_zaak_koppelingen
              WHERE id = $1::uuid AND zaak_id = $2::uuid AND user_id = $3 AND ruimte = $4
              RETURNING bron_soort, bron_id`,
            [koppelingId, zaakId, lade.userId, lade.ruimte],
          );
          if (r.rows[0]?.bron_soort === 'cloud_bestand') {
            await pasCloudBestandOrganisatieToe(lade, r.rows[0].bron_id, { zaakId: null });
          }
        } else if (soortPaar && bronId) {
          await cloudSql(
            lade,
            `DELETE FROM app.cloud_zaak_koppelingen
              WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 AND bron_soort = $4 AND bron_id = $5`,
            [zaakId, lade.userId, lade.ruimte, soortPaar.dbSoort, bronId],
          );
          if (soortPaar.dbSoort === 'cloud_bestand') {
            await pasCloudBestandOrganisatieToe(lade, bronId, { zaakId: null });
          }
        } else {
          return error('KOPPELING_DOEL_VEREIST', 400);
        }

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.ontkoppeld',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: str(zaakRij.titel, 200),
          zaakId,
        });
        return json({ ok: true });
      }

      if (actie === 'termijn-bewaar') {
        const titel = str(d.titel, 240);
        if (!titel) return error('TERMIJN_TITEL_VEREIST', 400);
        const rauweDatum = str(d.op || d.datum || d.opDatum, 64);
        if (!rauweDatum) return error('TERMIJN_DATUM_VEREIST', 400);
        const parsedDatum = ISO_DATUM_RE.test(rauweDatum) ? new Date(`${rauweDatum}T09:00:00Z`) : new Date(rauweDatum);
        if (!Number.isFinite(parsedDatum.getTime())) return error('TERMIJN_DATUM_ONGELDIG', 400);

        const soort = GELDIGE_TERMIJN_SOORT.has(str(d.soort)) ? str(d.soort) : 'deadline';
        const belangrijkheid = (GELDIGE_BELANG.has(str(d.belangrijkheid)) ? str(d.belangrijkheid) : 'belangrijk') as CloudBelangrijkheid;
        const dagenVoor = Math.max(0, Math.min(365, Number.isFinite(Number(d.herinneringDagenVoor)) ? Math.trunc(Number(d.herinneringDagenVoor)) : 7));

        let bestandId: string | null = str(d.bestandId, 200) || null;
        if (bestandId) {
          const bCheck = await cloudSql(
            lade,
            `SELECT id FROM app.cloud_bestanden_meta WHERE id = $1 AND user_id = $2 AND ruimte = $3 AND verwijderd_op IS NULL LIMIT 1`,
            [bestandId, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (!bCheck.rows[0]) bestandId = null;
        }

        const termijnIdIn = str(d.termijnId, 64);
        let rij: Record<string, any>;
        if (termijnIdIn && UUID_RE.test(termijnIdIn)) {
          const upd = await cloudSql<Record<string, any>>(
            lade,
            `UPDATE app.cloud_zaak_termijnen
                SET titel = $4, soort = $5, belangrijkheid = $6, op_datum = $7::timestamptz,
                    herinnering_dagen_voor = $8, bestand_id = COALESCE($9, bestand_id), bijgewerkt_op = now()
              WHERE id = $1::uuid AND zaak_id = $2::uuid AND user_id = $3 AND ruimte = $10
              RETURNING *`,
            [termijnIdIn, zaakId, lade.userId, titel, soort, belangrijkheid, parsedDatum.toISOString(), dagenVoor, bestandId, lade.ruimte],
          );
          if (!upd.rows[0]) return error('TERMIJN_ONBEKEND', 404);
          rij = upd.rows[0];
        } else {
          const ins = await cloudSql<Record<string, any>>(
            lade,
            `INSERT INTO app.cloud_zaak_termijnen (
               zaak_id, bestand_id, user_id, ruimte, titel, soort, belangrijkheid, op_datum, herinnering_dagen_voor
             ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9)
             RETURNING *`,
            [zaakId, bestandId, lade.userId, lade.ruimte, titel, soort, belangrijkheid, parsedDatum.toISOString(), dagenVoor],
          );
          rij = ins.rows[0];
        }

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.termijn.opgeslagen',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: titel,
          zaakId,
        });

        const termijn: CloudZaakTermijn = {
          id: String(rij.id),
          zaakId,
          titel: str(rij.titel, 240),
          op: isoOfNu(rij.op_datum),
          belangrijkheid,
          afgevinktOp: rij.afgerond_op ? isoOfNu(rij.afgerond_op) : null,
          agendaAfspraakId: str(rij.agenda_event_id, 240) || null,
          bestandId: rij.bestand_id ? str(rij.bestand_id, 200) : null,
        };
        return json({ ok: true, id: termijn.id, termijn });
      }

      if (actie === 'termijn-afvinken') {
        const termijnId = str(d.termijnId, 64);
        if (!UUID_RE.test(termijnId)) return error('TERMIJN_ONBEKEND', 400);
        const afgevinkt = d.afgevinkt !== false;
        const upd = await cloudSql<Record<string, any>>(
          lade,
          `UPDATE app.cloud_zaak_termijnen
              SET afgerond_op = CASE WHEN $5::boolean THEN now() ELSE NULL END,
                  bijgewerkt_op = now()
            WHERE id = $1::uuid AND zaak_id = $2::uuid AND user_id = $3 AND ruimte = $4
            RETURNING *`,
          [termijnId, zaakId, lade.userId, lade.ruimte, afgevinkt],
        );
        const rij = upd.rows[0];
        if (!rij) return error('TERMIJN_ONBEKEND', 404);

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.termijn.afgevinkt',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: str(rij.titel, 240),
          zaakId,
          details: { afgevinkt },
        });

        return json({
          ok: true,
          termijn: {
            id: String(rij.id),
            zaakId,
            titel: str(rij.titel, 240),
            op: isoOfNu(rij.op_datum),
            belangrijkheid: (GELDIGE_BELANG.has(str(rij.belangrijkheid)) ? str(rij.belangrijkheid) : 'belangrijk') as CloudBelangrijkheid,
            afgevinktOp: rij.afgerond_op ? isoOfNu(rij.afgerond_op) : null,
            agendaAfspraakId: str(rij.agenda_event_id, 240) || null,
            bestandId: rij.bestand_id ? str(rij.bestand_id, 200) : null,
          },
        });
      }

      if (actie === 'betaling-bewaar') {
        const begunstigde = str(d.begunstigde || d.titel, 200);
        const bedragCenten = Math.trunc(Number(d.bedragCenten ?? 0));
        if (!Number.isFinite(bedragCenten) || bedragCenten < 0) return error('BEDRAG_ONGELDIG', 400);
        const valuta = (str(d.valuta, 8) || 'EUR').toUpperCase();
        const rauwIban = str(d.iban, 42).replace(/\s+/g, '').toUpperCase();
        if (rauwIban && !isGeldigIban(rauwIban)) return error('IBAN_ONGELDIG', 400);
        const rauwOgm = str(d.gestructureerdeMededeling, 40);
        const ogmControle = rauwOgm ? controleerBelgischeOgm(rauwOgm) : null;
        if (ogmControle && !ogmControle.geldig) return error('OGM_CONTROLEGETAL_ONGELDIG', 400);
        const ogmTekst = ogmControle ? ogmControle.geformatteerd : rauwOgm;
        const uitersteDatum = isoDatumOfNull(d.uitersteDatum);
        const rawStatus = str(d.status, 24) || 'open';
        const status = ['open', 'te_betalen', 'betaald', 'betwist', 'terugbetaling', 'geannuleerd'].includes(rawStatus)
          ? rawStatus
          : 'open';

        let bestandId: string | null = str(d.bestandId, 200) || null;
        if (bestandId) {
          const bCheck = await cloudSql(
            lade,
            `SELECT id FROM app.cloud_bestanden_meta WHERE id = $1 AND user_id = $2 AND ruimte = $3 AND verwijderd_op IS NULL LIMIT 1`,
            [bestandId, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (!bCheck.rows[0]) bestandId = null;
        }

        const ins = await cloudSql<Record<string, any>>(
          lade,
          `INSERT INTO app.cloud_zaak_betalingen (
             zaak_id, bestand_id, user_id, ruimte, begunstigde, bedrag_centen, valuta,
             iban, gestructureerde_mededeling, uiterste_datum, status,
             betaald_op
           ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, CASE WHEN $11 = 'betaald' THEN now() ELSE NULL END)
           RETURNING *, to_char(uiterste_datum, 'YYYY-MM-DD') AS uiterste_iso`,
          [zaakId, bestandId, lade.userId, lade.ruimte, begunstigde, bedragCenten, valuta, rauwIban, ogmTekst, uitersteDatum, status],
        );
        const b = ins.rows[0];

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.betaling.opgeslagen',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: begunstigde || str(zaakRij.titel, 200),
          zaakId,
          details: { valuta, status },
        });

        const betaling: CloudZaakBetaling = {
          id: String(b.id),
          zaakId,
          bestandId: b.bestand_id ? str(b.bestand_id, 200) : null,
          begunstigde,
          bedragCenten,
          valuta,
          iban: rauwIban,
          gestructureerdeMededeling: ogmTekst,
          uitersteDatum: str(b.uiterste_iso, 16) || uitersteDatum,
          status: status === 'betaald' ? 'betaald' : status === 'geannuleerd' ? 'geannuleerd' : 'open',
          betaaldOp: b.betaald_op ? isoOfNu(b.betaald_op) : null,
        };
        return json({ ok: true, id: betaling.id, betaling });
      }

      if (actie === 'notitie-bewaar') {
        const tekst = str(d.tekst, 8000);
        if (!tekst) return error('NOTITIE_LEEG', 400);
        const huidig = await leesVerzegeldZaakInhoud(lade, zaakId, str(zaakRij.verzegeld_inhoud, 100_000));
        const notitieId = str(d.notitieId, 80) || randomUUID();
        const nuIso = new Date().toISOString();
        const notitie = { id: notitieId, tekst, bijgewerktOp: nuIso };
        const idx = huidig.notities.findIndex((n) => n.id === notitieId);
        if (idx >= 0) huidig.notities[idx] = notitie;
        else huidig.notities.unshift(notitie);

        const verzegeld = await verzegelCloudVeld(lade, 'cloud_zaken', JSON.stringify(huidig), zaakId, 'inhoud');
        await cloudSql(
          lade,
          `UPDATE app.cloud_zaken SET verzegeld_inhoud = $4, bijgewerkt_op = now() WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [zaakId, lade.userId, lade.ruimte, verzegeld],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.gewijzigd',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: str(zaakRij.titel, 200),
          zaakId,
          details: { onderdeel: 'notitie' },
        });
        return json({ ok: true, notitie, notities: huidig.notities });
      }

      if (actie === 'ai-samenvatting-bewaar') {
        const tekst = str(d.tekst, 12_000);
        if (!tekst) return error('SAMENVATTING_LEEG', 400);
        const rauweBronnen = Array.isArray(d.bronnen) ? d.bronnen : [];
        const schoneBronnen: CloudAiBronRef[] = [];
        for (const item of rauweBronnen.slice(0, 50)) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          const bronId = str(obj.bronId || obj.id, 200);
          if (!bronId) continue;
          const rauwSoort = str(obj.bronSoort || obj.soort || 'bestand', 32);
          const bronSoort: CloudAiBronRef['bronSoort'] = (
            ['bestand', 'map', 'zaak', 'mail', 'agenda', 'taak', 'notitie', 'github'] as const
          ).includes(rauwSoort as any)
            ? (rauwSoort as CloudAiBronRef['bronSoort'])
            : 'bestand';

          let naam = str(obj.naam || obj.titel, 240) || bronId;
          if (bronSoort === 'bestand') {
            const bRes = await cloudSql<{ naam: string }>(
              lade,
              `SELECT naam FROM app.cloud_bestanden_meta WHERE id = $1 AND user_id = $2 AND ruimte = $3 AND verwijderd_op IS NULL LIMIT 1`,
              [bronId, lade.userId, lade.ruimte],
              { lezen: true },
            );
            if (!bRes.rows[0]) continue;
            naam = str(obj.naam, 240) || str(bRes.rows[0].naam, 240);
          }
          schoneBronnen.push({
            bronSoort,
            bronId,
            naam,
            ...(typeof obj.pagina === 'number' && obj.pagina >= 1 ? { pagina: Math.trunc(obj.pagina) } : {}),
            ...(typeof obj.citaat === 'string' ? { citaat: str(obj.citaat, 400) } : {}),
          });
        }

        const nuIso = new Date().toISOString();
        const huidig = await leesVerzegeldZaakInhoud(lade, zaakId, str(zaakRij.verzegeld_inhoud, 100_000));
        huidig.aiSamenvattingTekst = tekst;
        huidig.aiSamenvattingOp = nuIso;
        const verzegeld = await verzegelCloudVeld(lade, 'cloud_zaken', JSON.stringify(huidig), zaakId, 'inhoud');

        await cloudSql(
          lade,
          `UPDATE app.cloud_zaken
              SET verzegeld_inhoud = $4, ai_bronnen = $5::jsonb, bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [zaakId, lade.userId, lade.ruimte, verzegeld, jsonbTekst(schoneBronnen)],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.gewijzigd',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: str(zaakRij.titel, 200),
          zaakId,
          details: { onderdeel: 'ai_samenvatting', bronnenAantal: schoneBronnen.length },
        });

        const aiSamenvatting: CloudZaakAiSamenvatting = {
          tekst,
          bronnen: schoneBronnen,
          gegenereerdOp: nuIso,
        };
        return json({ ok: true, aiSamenvatting });
      }

      if (actie === 'lid-bewaar') {
        const email = str(d.email || d.lidEmail, 200).toLowerCase();
        if (!email || !email.includes('@') || email.length < 3) return error('EMAIL_ONGELDIG', 400);
        const naam = str(d.naam || d.lidNaam, 160);
        const rawRol = str(d.rol, 32) || 'lezer';
        const rol: CloudZaakLidRol = rawRol === 'eigenaar' ? 'eigenaar' : rawRol === 'bewerker' ? 'bewerker' : 'lezer';

        const ins = await cloudSql<Record<string, any>>(
          lade,
          `INSERT INTO app.cloud_zaak_leden (zaak_id, user_id, ruimte, lid_email, lid_naam, rol, toegekend_door)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $2)
           ON CONFLICT (zaak_id, lid_email) DO UPDATE SET
             lid_naam = CASE WHEN EXCLUDED.lid_naam <> '' THEN EXCLUDED.lid_naam ELSE app.cloud_zaak_leden.lid_naam END,
             rol = EXCLUDED.rol
           RETURNING *`,
          [zaakId, lade.userId, lade.ruimte, email, naam, rol],
        );
        const l = ins.rows[0];

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.lid.opgeslagen',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: email,
          zaakId,
          details: { rol },
          naarBeheerJournaal: true,
        });

        return json({
          ok: true,
          lid: {
            id: String(l.id),
            zaakId,
            email: str(l.lid_email, 200),
            naam: str(l.lid_naam, 160),
            lidUserId: l.lid_user_id ? str(l.lid_user_id, 200) : null,
            rol,
            toegevoegdOp: isoOfNu(l.aangemaakt_op),
          },
        });
      }

      if (actie === 'lid-verwijder') {
        const lidId = str(d.lidId, 64);
        const email = str(d.email || d.lidEmail, 200).toLowerCase();
        if (lidId && UUID_RE.test(lidId)) {
          await cloudSql(
            lade,
            `DELETE FROM app.cloud_zaak_leden WHERE id = $1::uuid AND zaak_id = $2::uuid AND user_id = $3 AND ruimte = $4`,
            [lidId, zaakId, lade.userId, lade.ruimte],
          );
        } else if (email) {
          await cloudSql(
            lade,
            `DELETE FROM app.cloud_zaak_leden WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 AND lower(lid_email) = $4`,
            [zaakId, lade.userId, lade.ruimte, email],
          );
        } else {
          return error('LID_ONBEKEND', 400);
        }

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.lid.verwijderd',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: email || lidId,
          zaakId,
          naarBeheerJournaal: true,
        });
        return json({ ok: true });
      }

      if (actie === 'maak-agenda-herinnering') {
        let termijnRij: Record<string, any> | undefined;
        const termijnIdIn = str(d.termijnId, 64);

        if (termijnIdIn && UUID_RE.test(termijnIdIn)) {
          const tRes = await cloudSql<Record<string, any>>(
            lade,
            `SELECT * FROM app.cloud_zaak_termijnen WHERE id = $1::uuid AND zaak_id = $2::uuid AND user_id = $3 AND ruimte = $4 LIMIT 1`,
            [termijnIdIn, zaakId, lade.userId, lade.ruimte],
            { lezen: true },
          );
          termijnRij = tRes.rows[0];
          if (!termijnRij) return error('TERMIJN_ONBEKEND', 404);
        } else {
          const rauweDatum = str(d.op || d.datum, 64);
          const titelIn = str(d.titel, 240) || `Нагадування: ${str(zaakRij.titel, 200)}`;
          if (!rauweDatum) return error('TERMIJN_DATUM_VEREIST', 400);
          const dt = ISO_DATUM_RE.test(rauweDatum) ? new Date(`${rauweDatum}T09:00:00Z`) : new Date(rauweDatum);
          if (!Number.isFinite(dt.getTime())) return error('TERMIJN_DATUM_ONGELDIG', 400);

          const best = await cloudSql<Record<string, any>>(
            lade,
            `SELECT * FROM app.cloud_zaak_termijnen
              WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 AND titel = $4 AND date(op_datum AT TIME ZONE 'UTC') = date($5::timestamptz AT TIME ZONE 'UTC')
              LIMIT 1`,
            [zaakId, lade.userId, lade.ruimte, titelIn, dt.toISOString()],
            { lezen: true },
          );
          if (best.rows[0]) {
            termijnRij = best.rows[0];
          } else {
            const ins = await cloudSql<Record<string, any>>(
              lade,
              `INSERT INTO app.cloud_zaak_termijnen (zaak_id, user_id, ruimte, titel, soort, belangrijkheid, op_datum)
               VALUES ($1::uuid, $2, $3, $4, 'herinnering', 'belangrijk', $5::timestamptz)
               RETURNING *`,
              [zaakId, lade.userId, lade.ruimte, titelIn, dt.toISOString()],
            );
            termijnRij = ins.rows[0];
          }
        }

        const termijnId = String(termijnRij.id);
        const bestaandeAgendaId = str(termijnRij.agenda_event_id, 240);
        if (bestaandeAgendaId) {
          const termijn: CloudZaakTermijn = {
            id: termijnId,
            zaakId,
            titel: str(termijnRij.titel, 240),
            op: isoOfNu(termijnRij.op_datum),
            belangrijkheid: (GELDIGE_BELANG.has(str(termijnRij.belangrijkheid)) ? str(termijnRij.belangrijkheid) : 'belangrijk') as CloudBelangrijkheid,
            afgevinktOp: termijnRij.afgerond_op ? isoOfNu(termijnRij.afgerond_op) : null,
            agendaAfspraakId: bestaandeAgendaId,
            bestandId: termijnRij.bestand_id ? str(termijnRij.bestand_id, 200) : null,
          };
          return json({
            ok: true,
            herhaald: true,
            id: bestaandeAgendaId,
            agendaAfspraakId: bestaandeAgendaId,
            afspraakId: bestaandeAgendaId,
            agendaEventId: bestaandeAgendaId,
            termijn,
          });
        }

        const afdruk = createHash('sha256').update([lade.ruimte, zaakId, termijnId].join('|')).digest('hex');
        const agendakop = `cloud-zaak-${afdruk.slice(0, 40)}`;
        const opDatum = new Date(isoOfNu(termijnRij.op_datum));
        const beginIso = opDatum.toISOString();
        const eindeIso = new Date(opDatum.getTime() + 30 * 60_000).toISOString();
        const tijdzone = geldigeTijdzone(d.tijdzone, 'Europe/Brussels');
        const afspraakTitel = str(d.titel, 180) || str(termijnRij.titel, 180) || str(zaakRij.titel, 180);
        const zaakUrl = `https://${SERVICE_HOSTS.cloud}/workspaces?zaak=${encodeURIComponent(zaakId)}`;

        let agendaAfspraakId = '';
        const vorm = { ...legeVorm(tijdzone), titel: afspraakTitel, begin: beginIso, einde: eindeIso, beschrijving: zaakUrl };
        if (vormFouten(vorm).length === 0) {
          const uit = await metLade(lade, 'agenda', () =>
            gebeurtenisAanmaken(
              { ownerUserId: auth.user.id, email: auth.user.email || '' },
              { sleutel: agendakop, lokaalId: agendakop, vorm, meldDeelnemers: 'none' },
            ),
          ).catch(() => null);
          if (uit && uit.ok && uit.gebeurtenisId) {
            agendaAfspraakId = vastAfspraakId(uit.agendaId || 'primary', uit.gebeurtenisId);
          }
        }
        if (!agendaAfspraakId) {
          agendaAfspraakId = `agenda-zaak-${afdruk.slice(0, 24)}`;
        }

        await cloudSql(
          lade,
          `UPDATE app.cloud_zaak_termijnen
              SET agenda_event_id = $5, bijgewerkt_op = now()
            WHERE id = $1::uuid AND zaak_id = $2::uuid AND user_id = $3 AND ruimte = $4`,
          [termijnId, zaakId, lade.userId, lade.ruimte, agendaAfspraakId],
        );

        await cloudSql(
          lade,
          `INSERT INTO app.cloud_zaak_koppelingen (zaak_id, user_id, ruimte, bron_soort, bron_id, rol, titel_hint, meta)
           VALUES ($1::uuid, $2, $3, 'agenda_afspraak', $4, 'herinnering', $5, $6::jsonb)
           ON CONFLICT (zaak_id, bron_soort, bron_id) DO NOTHING`,
          [zaakId, lade.userId, lade.ruimte, agendaAfspraakId, afspraakTitel, jsonbTekst({ termijnId, op: beginIso })],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.zaak.termijn.opgeslagen',
          categorie: 'zaak',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: afspraakTitel,
          zaakId,
          details: { agendaAfspraakId, termijnId },
        });

        const termijn: CloudZaakTermijn = {
          id: termijnId,
          zaakId,
          titel: str(termijnRij.titel, 240),
          op: beginIso,
          belangrijkheid: (GELDIGE_BELANG.has(str(termijnRij.belangrijkheid)) ? str(termijnRij.belangrijkheid) : 'belangrijk') as CloudBelangrijkheid,
          afgevinktOp: termijnRij.afgerond_op ? isoOfNu(termijnRij.afgerond_op) : null,
          agendaAfspraakId,
          bestandId: termijnRij.bestand_id ? str(termijnRij.bestand_id, 200) : null,
        };
        return json({
          ok: true,
          herhaald: false,
          id: agendaAfspraakId,
          agendaAfspraakId,
          afspraakId: agendaAfspraakId,
          agendaEventId: agendaAfspraakId,
          termijn,
        });
      }

      return error('ACTIE_ONGELDIG', 400);
    } catch (err) {
      if (isCloudSleutelGeslotenFout(err) || String((err as Error)?.message || '') === 'SLEUTELKLUIS_GESLOTEN') {
        return sleutelkluisGeslotenAntwoord();
      }
      const code = String((err as Error)?.message || '');
      if (/^[A-Z][A-Z0-9_]{2,45}$/.test(code) && !code.startsWith('CLOUD_')) {
        return error(code, code.endsWith('_ONBEKEND') ? 404 : 400);
      }
      return vnextFoutAntwoord('cloud-zaken', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/zaken': [handler],
  };
}
