// Єдиний фасетний пошук розумного простору Mijn Ruimte Cloud за змістом, реквізитами, категоріями, сумами й Справами (CLOUD-002, КТ-4).
// Gecombineerd voltekst- en relationeel facetzoeken in Mijn Ruimte Cloud zonder bestanden uit de prullenbak.

import { error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import {
  cloudSql,
  isCloudSleutelGeslotenFout,
  maakBlindeZoekTokens,
  sleutelkluisGeslotenAntwoord,
} from './cloud-opslag-versleuteling';
import { vnextFoutAntwoord } from './cloud-vnext-fout';
import { ladeOf } from './ruimte-cloud-agenda';
import { zoekInLaden } from './zoek-index';

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;

const str = (v: unknown, max = 300): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

const isoOfNu = (v: unknown): string => {
  if (!v) return new Date().toISOString();
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

export function cloudZoekenRoutes(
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
    const weigering = controleerCloudVerzoekRechten(auth.user, d, false);
    if (weigering) return weigering;

    const lade = ladeOf(auth.user.id);

    try {
      const q = str(d.q ?? d.zoek ?? d.query, 300);
      const fragmentKaart = new Map<string, string>();
      const indexTrefferIds: string[] = [];

      if (q.length >= 2) {
        const idxAntw = await zoekInLaden(
          [{ lade, bronnen: ['cloud', 'drive'] }],
          { q, perPagina: 100, pagina: 1 },
        ).catch(() => null);
        if (idxAntw && Array.isArray(idxAntw.items)) {
          for (const it of idxAntw.items) {
            const rauweBronId = str((it as Record<string, any>).bronId || (it as Record<string, any>).id, 240);
            const schoonId = rauweBronId.replace(/^cloud:/, '');
            if (schoonId) {
              indexTrefferIds.push(schoonId);
              const frag = str((it as Record<string, any>).fragment || (it as Record<string, any>).samenvatting, 400);
              if (frag) fragmentKaart.set(schoonId, frag);
            }
          }
        }
      }

      const blindTokens = q.length >= 2 ? await maakBlindeZoekTokens(lade, [q]) : [];

      // Суворе правило L1-022 / L2-037: файли в кошику (b.verwijderd_op IS NOT NULL) НІКОЛИ не потрапляють у видачу!
      const voorwaarden: string[] = ['b.user_id = $1', 'b.ruimte = $2', 'b.verwijderd_op IS NULL'];
      const params: unknown[] = [lade.userId, lade.ruimte];

      if (q.length >= 1) {
        params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
        const pPatroon = `$${params.length}`;

        params.push(indexTrefferIds);
        const pIds = `$${params.length}::text[]`;

        params.push(blindTokens);
        const pBlind = `$${params.length}::text[]`;

        voorwaarden.push(
          `(b.naam ILIKE ${pPatroon} OR b.beschrijving ILIKE ${pPatroon} OR b.id = ANY(${pIds}) OR (cardinality(${pBlind}) > 0 AND (b.blind_tokens && ${pBlind} OR COALESCE(h.blind_tokens, '{}'::text[]) && ${pBlind})) OR EXISTS (SELECT 1 FROM unnest(b.tags) AS tg WHERE tg ILIKE ${pPatroon}))`,
        );
      }

      const categorieId = str(d.categorieId, 64);
      if (categorieId) {
        params.push(categorieId);
        voorwaarden.push(`COALESCE(h.categorie_id, b.categorie_id) = $${params.length}`);
      }

      const zaakId = str(d.zaakId, 64);
      if (zaakId && UUID_RE.test(zaakId)) {
        params.push(zaakId);
        const pz = `$${params.length}::uuid`;
        voorwaarden.push(
          `(b.zaak_id = ${pz} OR EXISTS (SELECT 1 FROM app.cloud_zaak_koppelingen zk WHERE zk.user_id = b.user_id AND zk.ruimte = b.ruimte AND zk.zaak_id = ${pz} AND zk.bron_soort IN ('cloud_bestand', 'bestand') AND zk.bron_id = b.id))`,
        );
      }

      const mapId = str(d.mapId, 200);
      if (mapId) {
        params.push(mapId);
        voorwaarden.push(`b.map_id = $${params.length}`);
      }

      const soort = str(d.soort, 32);
      if (soort && soort !== 'alle') {
        params.push(soort);
        voorwaarden.push(`b.soort = $${params.length}`);
      }

      const bron = str(d.bron, 64);
      if (bron && bron !== 'alle') {
        params.push(bron);
        voorwaarden.push(`b.bron = $${params.length}`);
      }

      const belangrijkheid = str(d.belangrijkheid, 24);
      if (belangrijkheid && ['dringend', 'belangrijk', 'aandacht', 'gewoon'].includes(belangrijkheid)) {
        params.push(belangrijkheid);
        voorwaarden.push(`COALESCE(h.belangrijkheid, b.belangrijkheid) = $${params.length}`);
      }

      const valuta = str(d.valuta, 8).toUpperCase();
      if (valuta) {
        params.push(valuta);
        voorwaarden.push(`UPPER(COALESCE(NULLIF(h.valuta, ''), b.valuta)) = $${params.length}`);
      }

      if (d.bedragMinCenten !== undefined && d.bedragMinCenten !== null && d.bedragMinCenten !== '') {
        const minC = Number(d.bedragMinCenten);
        if (Number.isFinite(minC)) {
          params.push(Math.trunc(minC));
          voorwaarden.push(`ABS(COALESCE(h.bedrag_centen, b.bedrag_centen)) >= $${params.length}`);
        }
      }

      if (d.bedragMaxCenten !== undefined && d.bedragMaxCenten !== null && d.bedragMaxCenten !== '') {
        const maxC = Number(d.bedragMaxCenten);
        if (Number.isFinite(maxC)) {
          params.push(Math.trunc(maxC));
          voorwaarden.push(`ABS(COALESCE(h.bedrag_centen, b.bedrag_centen)) <= $${params.length}`);
        }
      }

      const instellingZoek = str(d.instelling, 120);
      if (instellingZoek) {
        const instTokens = await maakBlindeZoekTokens(lade, [instellingZoek]);
        if (instTokens.length > 0) {
          params.push(instTokens);
          voorwaarden.push(`(COALESCE(h.blind_tokens, '{}'::text[]) && $${params.length}::text[] OR b.naam ILIKE $${params.push(`%${instellingZoek}%`)})`);
        }
      }

      const datumVan = str(d.datumVan, 16);
      if (datumVan && ISO_DATUM_RE.test(datumVan)) {
        params.push(datumVan);
        voorwaarden.push(`COALESCE(h.document_datum, b.document_datum, date(b.aangemaakt_op AT TIME ZONE 'UTC')) >= $${params.length}::date`);
      }

      const datumTot = str(d.datumTot, 16);
      if (datumTot && ISO_DATUM_RE.test(datumTot)) {
        params.push(datumTot);
        voorwaarden.push(`COALESCE(h.document_datum, b.document_datum, date(b.aangemaakt_op AT TIME ZONE 'UTC')) <= $${params.length}::date`);
      }

      if (d.heeftTermijn === true) {
        voorwaarden.push(`(h.uiterste_datum IS NOT NULL OR b.vervaldatum IS NOT NULL)`);
      }

      if (d.alleenFavorieten === true) {
        voorwaarden.push(`b.favoriet = true`);
      }

      const limiet = Math.max(1, Math.min(200, Math.trunc(Number(d.limiet || d.perPagina) || 60)));
      params.push(limiet);

      const res = await cloudSql<Record<string, any>>(
        lade,
        `SELECT b.*,
                COALESCE(h.categorie_id, b.categorie_id) AS eff_categorie_id,
                COALESCE(h.belangrijkheid, b.belangrijkheid) AS eff_belangrijkheid,
                COALESCE(h.bedrag_centen, b.bedrag_centen) AS eff_bedrag_centen,
                COALESCE(NULLIF(h.valuta, ''), b.valuta) AS eff_valuta,
                to_char(COALESCE(h.uiterste_datum, b.vervaldatum), 'YYYY-MM-DD') AS eff_vervaldatum,
                h.document_soort AS herk_document_soort
           FROM app.cloud_bestanden_meta b
           LEFT JOIN app.cloud_herkenning h
             ON h.bestand_id = b.id AND h.user_id = b.user_id AND h.ruimte = b.ruimte
          WHERE ${voorwaarden.join(' AND ')}
          ORDER BY
            CASE COALESCE(h.belangrijkheid, b.belangrijkheid)
              WHEN 'dringend' THEN 0
              WHEN 'belangrijk' THEN 1
              WHEN 'aandacht' THEN 2
              ELSE 3
            END ASC,
            b.bijgewerkt_op DESC
          LIMIT $${params.length}`,
        params,
        { lezen: true },
      );

      const facets = {
        soort: {} as Record<string, number>,
        categorie: {} as Record<string, number>,
        belangrijkheid: {} as Record<string, number>,
        bron: {} as Record<string, number>,
        valuta: {} as Record<string, number>,
      };

      const resultaten = res.rows.map((r) => {
        const bId = String(r.id);
        const s = str(r.soort, 32) || 'overig';
        const cat = r.eff_categorie_id ? str(r.eff_categorie_id, 64) : '';
        const bel = str(r.eff_belangrijkheid, 24) || 'gewoon';
        const br = str(r.bron, 64) || 'eigen';
        const val = str(r.eff_valuta, 8);

        facets.soort[s] = (facets.soort[s] || 0) + 1;
        if (cat) facets.categorie[cat] = (facets.categorie[cat] || 0) + 1;
        facets.belangrijkheid[bel] = (facets.belangrijkheid[bel] || 0) + 1;
        facets.bron[br] = (facets.bron[br] || 0) + 1;
        if (val) facets.valuta[val] = (facets.valuta[val] || 0) + 1;

        return {
          id: bId,
          bestandId: bId,
          naam: str(r.naam, 240),
          mime: str(r.mime, 160),
          soort: s,
          bytes: Number(r.bytes || 0),
          sha256: str(r.sha256, 64),
          mapId: r.map_id ? str(r.map_id, 200) : null,
          zaakId: r.zaak_id ? String(r.zaak_id) : null,
          categorieId: cat || null,
          belangrijkheid: bel,
          bedragCenten: r.eff_bedrag_centen !== null && r.eff_bedrag_centen !== undefined ? Number(r.eff_bedrag_centen) : null,
          valuta: val,
          uitersteDatum: str(r.eff_vervaldatum, 16) || null,
          documentSoort: str(r.herk_document_soort, 64) || null,
          favoriet: Boolean(r.favoriet),
          bron: br,
          tags: Array.isArray(r.tags) ? r.tags : [],
          fragment: fragmentKaart.get(bId) || str(r.beschrijving, 280),
          aangemaaktOp: isoOfNu(r.aangemaakt_op),
          bijgewerktOp: isoOfNu(r.bijgewerkt_op),
        };
      });

      return json({
        ok: true,
        q,
        totaal: resultaten.length,
        resultaten,
        items: resultaten,
        bestanden: resultaten,
        facets,
        facetten: facets,
      });
    } catch (err) {
      if (isCloudSleutelGeslotenFout(err)) return sleutelkluisGeslotenAntwoord();
      return vnextFoutAntwoord('cloud-zoeken', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/zoeken': [handler],
  };
}
