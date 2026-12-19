// SITEBOUWER-006 — сховище живого візуального редагування нашого існуючого сайту Mijn Ruimte (PostgreSQL + пам’ять для тестів).
import { randomUUID } from 'node:crypto';
import { getPool } from '../server/platform/pg';
import { jsonbTekst } from '../shared/tekst-veilig';
import { SiteBouwerFout } from './sitebouwer-opslag';
import {
  HOST_OMGEVING_HOOFD,
  HOST_SITE_SCHEMA,
  maakLeegHostOntwerp,
  valideerHostOntwerp,
  type HostRevisieInfo,
  type HostSiteOntwerp,
} from '../shared/sitebouwer-host-model';

const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const parseJsonb = <T>(waarde: unknown, fallback: T): T => {
  if (waarde === null || waarde === undefined) return fallback;
  if (typeof waarde === 'string') {
    try {
      const parsed = JSON.parse(waarde);
      return (typeof parsed === 'string' ? JSON.parse(parsed) : parsed) as T;
    } catch {
      return fallback;
    }
  }
  return waarde as T;
};

export interface HostOntwerpStaat {
  ontwerpId: string;
  concept: HostSiteOntwerp;
  gepubliceerd: HostSiteOntwerp | null;
  revisies: HostRevisieInfo[];
  status: 'concept' | 'gepubliceerd';
}

export interface HostOntwerpOpslag {
  laadActief(omgevingSleutel?: string): Promise<HostOntwerpStaat>;
  haalGepubliceerd(omgevingSleutel?: string): Promise<HostSiteOntwerp | null>;
  lijstRevisies?(omgevingSleutel?: string): Promise<HostRevisieInfo[]>;
  bewaarConcept(invoer: {
    omgevingSleutel?: string;
    doc: HostSiteOntwerp;
    verwachteVersie: number;
    auteurId: string;
    bron?: 'handmatig' | 'ai';
    omschrijving?: string;
  }): Promise<{ concept: HostSiteOntwerp; revisie?: HostRevisieInfo }>;
  publiceer(invoer: {
    omgevingSleutel?: string;
    auteurId: string;
    omschrijving?: string;
  }): Promise<{ concept: HostSiteOntwerp; gepubliceerd: HostSiteOntwerp; revisie: HostRevisieInfo }>;
  herstelRevisie(invoer: {
    omgevingSleutel?: string;
    revisieId: string;
    auteurId: string;
  }): Promise<{ concept: HostSiteOntwerp; revisie: HostRevisieInfo }>;
  resetNaarStandaard(invoer: {
    omgevingSleutel?: string;
    auteurId: string;
    ookPublicatie?: boolean;
  }): Promise<{ concept: HostSiteOntwerp; gepubliceerd: HostSiteOntwerp | null; revisie: HostRevisieInfo }>;
}

const normaliseerDoc = (raw: unknown, omgevingSleutel: string, fallbackVersie: number, fallbackStatus: 'concept' | 'gepubliceerd'): HostSiteOntwerp => {
  const leeg = maakLeegHostOntwerp(omgevingSleutel);
  const p = parseJsonb<Partial<HostSiteOntwerp> | null>(raw, null);
  if (!p || typeof p !== 'object') return { ...leeg, versie: fallbackVersie, status: fallbackStatus };
  return {
    schema: HOST_SITE_SCHEMA,
    omgevingSleutel: typeof p.omgevingSleutel === 'string' && p.omgevingSleutel ? p.omgevingSleutel : omgevingSleutel,
    versie: Number.isFinite(Number(p.versie)) ? Number(p.versie) : fallbackVersie,
    status: p.status === 'gepubliceerd' ? 'gepubliceerd' : fallbackStatus,
    thema: p.thema && typeof p.thema === 'object' ? p.thema : {},
    ...(p.merkSysteem && typeof p.merkSysteem === 'object' ? { merkSysteem: p.merkSysteem } : {}),
    paginas: p.paginas && typeof p.paginas === 'object' ? p.paginas : {},
    aangepastePaginas: Array.isArray(p.aangepastePaginas) ? p.aangepastePaginas : [],
  };
};

/** Сховище в пам’яті для модульних тестів живого редагування сайту. */
export function geheugenHostOntwerpOpslag(): HostOntwerpOpslag {
  const perOmgeving = new Map<string, {
    ontwerpId: string;
    concept: HostSiteOntwerp;
    gepubliceerd: HostSiteOntwerp | null;
    revisies: Array<HostRevisieInfo & { doc: HostSiteOntwerp }>;
    status: 'concept' | 'gepubliceerd';
  }>();

  const zorgVoorRij = (omgevingSleutel: string = HOST_OMGEVING_HOOFD) => {
    const k = omgevingSleutel || HOST_OMGEVING_HOOFD;
    let r = perOmgeving.get(k);
    if (!r) {
      r = {
        ontwerpId: randomUUID(),
        concept: maakLeegHostOntwerp(k),
        gepubliceerd: null,
        revisies: [],
        status: 'concept',
      };
      perOmgeving.set(k, r);
    }
    return r;
  };

  return {
    async laadActief(omgevingSleutel = HOST_OMGEVING_HOOFD) {
      const r = zorgVoorRij(omgevingSleutel);
      return {
        ontwerpId: r.ontwerpId,
        concept: kloon(r.concept),
        gepubliceerd: r.gepubliceerd ? kloon(r.gepubliceerd) : null,
        revisies: r.revisies.slice().reverse().map(({ doc: _d, ...info }) => kloon(info)),
        status: r.status,
      };
    },
    async haalGepubliceerd(omgevingSleutel = HOST_OMGEVING_HOOFD) {
      const r = perOmgeving.get(omgevingSleutel || HOST_OMGEVING_HOOFD);
      return r?.gepubliceerd ? kloon(r.gepubliceerd) : null;
    },
    async lijstRevisies(omgevingSleutel = HOST_OMGEVING_HOOFD) {
      const r = zorgVoorRij(omgevingSleutel);
      return r.revisies.slice().reverse().map(({ doc: _d, ...info }) => kloon(info));
    },
    async bewaarConcept({ omgevingSleutel = HOST_OMGEVING_HOOFD, doc, verwachteVersie, auteurId, bron = 'handmatig', omschrijving }) {
      const r = zorgVoorRij(omgevingSleutel);
      if (r.concept.versie !== verwachteVersie) {
        throw new SiteBouwerFout('HOST_ONTWERP_VEROUDERD', 409, kloon(r.concept));
      }
      const kandidaat: HostSiteOntwerp = {
        ...kloon(doc),
        schema: HOST_SITE_SCHEMA,
        omgevingSleutel,
        versie: r.concept.versie + 1,
        status: r.status,
      };
      const chk = valideerHostOntwerp(kandidaat);
      if (!chk.ok) throw new SiteBouwerFout('HOST_ONTWERP_ONGELDIG', 400, chk.fouten);
      r.concept = kandidaat;
      const rev = {
        id: randomUUID(),
        ontwerpId: r.ontwerpId,
        bron,
        omschrijving: (omschrijving || (bron === 'ai' ? 'Зміна сайту через ШІ' : `Збереження версії #${kandidaat.versie}`)).slice(0, 200),
        auteurId,
        aangemaaktOp: new Date().toISOString(),
        doc: kloon(kandidaat),
      };
      r.revisies.push(rev);
      if (r.revisies.length > 80) {
        r.revisies.splice(0, r.revisies.length - 80);
      }
      const { doc: _d, ...revisie } = rev;
      return { concept: kloon(r.concept), revisie };
    },
    async publiceer({ omgevingSleutel = HOST_OMGEVING_HOOFD, auteurId, omschrijving = 'Публікація оформлення сайту' }) {
      const r = zorgVoorRij(omgevingSleutel);
      const chk = valideerHostOntwerp(r.concept);
      if (!chk.ok) throw new SiteBouwerFout('HOST_ONTWERP_ONGELDIG', 400, chk.fouten);
      r.status = 'gepubliceerd';
      r.concept = { ...kloon(r.concept), status: 'gepubliceerd', versie: r.concept.versie + 1 };
      r.gepubliceerd = kloon(r.concept);
      const rev = {
        id: randomUUID(),
        ontwerpId: r.ontwerpId,
        bron: 'publicatie' as const,
        omschrijving: omschrijving.slice(0, 200),
        auteurId,
        aangemaaktOp: new Date().toISOString(),
        doc: kloon(r.gepubliceerd),
      };
      r.revisies.push(rev);
      const { doc: _d, ...info } = rev;
      return { concept: kloon(r.concept), gepubliceerd: kloon(r.gepubliceerd), revisie: info };
    },
    async herstelRevisie({ omgevingSleutel = HOST_OMGEVING_HOOFD, revisieId, auteurId }) {
      const r = zorgVoorRij(omgevingSleutel);
      const rev = r.revisies.find((x) => x.id === revisieId);
      if (!rev) throw new SiteBouwerFout('REVISIE_NIET_GEVONDEN', 404);
      const volgendeVersie = r.concept.versie + 1;
      r.concept = { ...kloon(rev.doc), versie: volgendeVersie, status: r.status };
      const nieuwRev = {
        id: randomUUID(),
        ontwerpId: r.ontwerpId,
        bron: 'handmatig' as const,
        omschrijving: `Відновлено ревізію: ${rev.omschrijving}`.slice(0, 200),
        auteurId,
        aangemaaktOp: new Date().toISOString(),
        doc: kloon(r.concept),
      };
      r.revisies.push(nieuwRev);
      const { doc: _d, ...info } = nieuwRev;
      return { concept: kloon(r.concept), revisie: info };
    },
    async resetNaarStandaard({ omgevingSleutel = HOST_OMGEVING_HOOFD, auteurId, ookPublicatie = false }) {
      const r = zorgVoorRij(omgevingSleutel);
      const basis = { ...maakLeegHostOntwerp(omgevingSleutel), versie: r.concept.versie + 1, status: ookPublicatie ? 'concept' as const : r.status };
      r.concept = basis;
      if (ookPublicatie) {
        r.gepubliceerd = null;
        r.status = 'concept';
      }
      const rev = {
        id: randomUUID(),
        ontwerpId: r.ontwerpId,
        bron: 'reset' as const,
        omschrijving: ookPublicatie ? 'Повний скид оформлення сайту до початкового вигляду' : 'Скид чернетки до стандартного вигляду',
        auteurId,
        aangemaaktOp: new Date().toISOString(),
        doc: kloon(basis),
      };
      r.revisies.push(rev);
      const { doc: _d, ...info } = rev;
      return { concept: kloon(r.concept), gepubliceerd: r.gepubliceerd ? kloon(r.gepubliceerd) : null, revisie: info };
    },
  };
}

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any
type SysPoolLike = { query: Q; connect?: () => Promise<{ query: Q; release: () => void }> };

export function maakPgHostOntwerpOpslag(
  getSysPool: () => SysPoolLike = () => getPool('systeem') as unknown as SysPoolLike,
): HostOntwerpOpslag {
  async function metTx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
    const pool = getSysPool();
    if (typeof pool.connect === 'function') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(client.query.bind(client));
        await client.query('COMMIT');
        return out;
      } catch (e) {
        try { await client.query('ROLLBACK'); } catch { /* rollback */ }
        throw e;
      } finally {
        client.release();
      }
    }
    return fn(pool.query.bind(pool));
  }

  async function zorgVoorRijInTx(q: Q, omgevingSleutel: string) {
    const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
    let r = (await q(
      `SELECT id, omgeving_sleutel, concept_json, gepubliceerd_json, status, versie
       FROM app.sitebouwer_host_ontwerpen WHERE omgeving_sleutel = $1`,
      [sl],
    )).rows[0];
    if (!r) {
      const leeg = maakLeegHostOntwerp(sl);
      r = (await q(
        `INSERT INTO app.sitebouwer_host_ontwerpen (omgeving_sleutel, concept_json, status, versie)
         VALUES ($1, $2::jsonb, 'concept', 1)
         ON CONFLICT (omgeving_sleutel) DO UPDATE SET bijgewerkt_op = app.sitebouwer_host_ontwerpen.bijgewerkt_op
         RETURNING id, omgeving_sleutel, concept_json, gepubliceerd_json, status, versie`,
        [sl, jsonbTekst(leeg)],
      )).rows[0];
    }
    return r;
  }

  return {
    async laadActief(omgevingSleutel = HOST_OMGEVING_HOOFD) {
      return metTx(async (q) => {
        const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
        const r = await zorgVoorRijInTx(q, sl);
        const status = r.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept';
        const concept = normaliseerDoc(r.concept_json, sl, Number(r.versie || 1), status);
        const gepubliceerd = r.gepubliceerd_json ? normaliseerDoc(r.gepubliceerd_json, sl, Number(r.versie || 1), 'gepubliceerd') : null;
        const revs = (await q(
          `SELECT id, ontwerp_id, bron, omschrijving, auteur_id, aangemaakt_op
           FROM app.sitebouwer_host_revisies WHERE ontwerp_id = $1 ORDER BY aangemaakt_op DESC LIMIT 40`,
          [r.id],
        )).rows.map((x): HostRevisieInfo => ({
          id: String(x.id),
          ontwerpId: String(x.ontwerp_id),
          bron: String(x.bron) as HostRevisieInfo['bron'],
          omschrijving: String(x.omschrijving || ''),
          auteurId: String(x.auteur_id || ''),
          aangemaaktOp: new Date(String(x.aangemaakt_op)).toISOString(),
        }));
        return { ontwerpId: String(r.id), concept, gepubliceerd, revisies: revs, status };
      });
    },

    async haalGepubliceerd(omgevingSleutel = HOST_OMGEVING_HOOFD) {
      const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
      const sys = getSysPool();
      const r = (await sys.query(
        `SELECT gepubliceerd_json, versie FROM app.sitebouwer_host_ontwerpen WHERE omgeving_sleutel = $1 LIMIT 1`,
        [sl],
      )).rows[0];
      if (!r?.gepubliceerd_json) return null;
      return normaliseerDoc(r.gepubliceerd_json, sl, Number(r.versie || 1), 'gepubliceerd');
    },

    async lijstRevisies(omgevingSleutel = HOST_OMGEVING_HOOFD) {
      return metTx(async (q) => {
        const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
        const r = await zorgVoorRijInTx(q, sl);
        return (await q(
          `SELECT id, ontwerp_id, bron, omschrijving, auteur_id, aangemaakt_op
           FROM app.sitebouwer_host_revisies WHERE ontwerp_id = $1 ORDER BY aangemaakt_op DESC LIMIT 40`,
          [r.id],
        )).rows.map((x): HostRevisieInfo => ({
          id: String(x.id),
          ontwerpId: String(x.ontwerp_id),
          bron: String(x.bron) as HostRevisieInfo['bron'],
          omschrijving: String(x.omschrijving || ''),
          auteurId: String(x.auteur_id || ''),
          aangemaaktOp: new Date(String(x.aangemaakt_op)).toISOString(),
        }));
      });
    },

    async bewaarConcept({ omgevingSleutel = HOST_OMGEVING_HOOFD, doc, verwachteVersie, auteurId, bron = 'handmatig', omschrijving }) {
      const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
      return metTx(async (q) => {
        await zorgVoorRijInTx(q, sl);
        const cur = (await q(
          `SELECT id, concept_json, status, versie
           FROM app.sitebouwer_host_ontwerpen WHERE omgeving_sleutel = $1 FOR UPDATE`,
          [sl],
        )).rows[0];
        const status = cur.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept';
        const curVersie = Number(cur.versie || 1);
        if (curVersie !== verwachteVersie) {
          throw new SiteBouwerFout('HOST_ONTWERP_VEROUDERD', 409, normaliseerDoc(cur.concept_json, sl, curVersie, status));
        }
        const kandidaat: HostSiteOntwerp = {
          ...doc,
          schema: HOST_SITE_SCHEMA,
          omgevingSleutel: sl,
          versie: curVersie + 1,
          status,
        };
        const chk = valideerHostOntwerp(kandidaat);
        if (!chk.ok) throw new SiteBouwerFout('HOST_ONTWERP_ONGELDIG', 400, chk.fouten);

        const upd = (await q(
          `UPDATE app.sitebouwer_host_ontwerpen
           SET concept_json = $2::jsonb, versie = versie + 1, bijgewerkt_door = $3, bijgewerkt_op = now()
           WHERE id = $1
           RETURNING id, concept_json, status, versie`,
          [cur.id, jsonbTekst(kandidaat), auteurId],
        )).rows[0];

        const opgeslagen = normaliseerDoc(upd.concept_json, sl, Number(upd.versie), status);
        let revisie: HostRevisieInfo | undefined;
        await q(`SELECT COUNT(*)::int AS c FROM app.sitebouwer_host_revisies WHERE ontwerp_id = $1`, [cur.id]);
        const omschr = (omschrijving || (bron === 'ai' ? 'Зміна сайту через ШІ' : `Збереження версії #${opgeslagen.versie}`)).slice(0, 200);
        const revR = (await q(
          `INSERT INTO app.sitebouwer_host_revisies (ontwerp_id, bron, omschrijving, document_json, auteur_id)
           VALUES ($1, $2, $3, $4::jsonb, $5)
           RETURNING id, ontwerp_id, bron, omschrijving, auteur_id, aangemaakt_op`,
          [cur.id, bron, omschr, jsonbTekst(opgeslagen), auteurId],
        )).rows[0];
        if (revR) {
          revisie = {
            id: String(revR.id),
            ontwerpId: String(revR.ontwerp_id),
            bron: String(revR.bron) as HostRevisieInfo['bron'],
            omschrijving: String(revR.omschrijving || omschr),
            auteurId: String(revR.auteur_id || auteurId),
            aangemaaktOp: new Date(String(revR.aangemaakt_op)).toISOString(),
          };
        }
        return { concept: opgeslagen, ...(revisie ? { revisie } : {}) };
      });
    },

    async publiceer({ omgevingSleutel = HOST_OMGEVING_HOOFD, auteurId, omschrijving = 'Публікація оформлення сайту' }) {
      const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
      return metTx(async (q) => {
        await zorgVoorRijInTx(q, sl);
        const cur = (await q(
          `SELECT id, concept_json, versie
           FROM app.sitebouwer_host_ontwerpen WHERE omgeving_sleutel = $1 FOR UPDATE`,
          [sl],
        )).rows[0];
        const concept = normaliseerDoc(cur.concept_json, sl, Number(cur.versie || 1), 'gepubliceerd');
        const chk = valideerHostOntwerp(concept);
        if (!chk.ok) throw new SiteBouwerFout('HOST_ONTWERP_ONGELDIG', 400, chk.fouten);
        const volgende: HostSiteOntwerp = { ...concept, status: 'gepubliceerd', versie: Number(cur.versie || 1) + 1 };

        const upd = (await q(
          `UPDATE app.sitebouwer_host_ontwerpen
           SET concept_json = $2::jsonb, gepubliceerd_json = $2::jsonb, status = 'gepubliceerd',
               versie = versie + 1, bijgewerkt_door = $3, gepubliceerd_op = now(), bijgewerkt_op = now()
           WHERE id = $1
           RETURNING id, concept_json, gepubliceerd_json, versie`,
          [cur.id, jsonbTekst(volgende), auteurId],
        )).rows[0];

        const revR = (await q(
          `INSERT INTO app.sitebouwer_host_revisies (ontwerp_id, bron, omschrijving, document_json, auteur_id)
           VALUES ($1, 'publicatie', $2, $3::jsonb, $4)
           RETURNING id, ontwerp_id, bron, omschrijving, auteur_id, aangemaakt_op`,
          [cur.id, omschrijving.slice(0, 200), jsonbTekst(volgende), auteurId],
        )).rows[0];
        const gepub = normaliseerDoc(upd.gepubliceerd_json, sl, Number(upd.versie), 'gepubliceerd');
        return {
          concept: gepub,
          gepubliceerd: gepub,
          revisie: {
            id: String(revR.id),
            ontwerpId: String(revR.ontwerp_id),
            bron: 'publicatie',
            omschrijving: String(revR.omschrijving || omschrijving),
            auteurId: String(revR.auteur_id || auteurId),
            aangemaaktOp: new Date(String(revR.aangemaakt_op)).toISOString(),
          },
        };
      });
    },

    async herstelRevisie({ omgevingSleutel = HOST_OMGEVING_HOOFD, revisieId, auteurId }) {
      if (!isUuid(revisieId)) throw new SiteBouwerFout('REVISIE_NIET_GEVONDEN', 404);
      const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
      return metTx(async (q) => {
        await zorgVoorRijInTx(q, sl);
        const cur = (await q(
          `SELECT id, status, versie FROM app.sitebouwer_host_ontwerpen WHERE omgeving_sleutel = $1 FOR UPDATE`,
          [sl],
        )).rows[0];
        const rev = (await q(
          `SELECT id, omschrijving, document_json FROM app.sitebouwer_host_revisies WHERE id = $1 AND ontwerp_id = $2`,
          [revisieId, cur.id],
        )).rows[0];
        if (!rev) throw new SiteBouwerFout('REVISIE_NIET_GEVONDEN', 404);
        const status = cur.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept';
        const hersteld = normaliseerDoc(rev.document_json, sl, Number(cur.versie || 1) + 1, status);
        const upd = (await q(
          `UPDATE app.sitebouwer_host_ontwerpen
           SET concept_json = $2::jsonb, versie = versie + 1, bijgewerkt_door = $3, bijgewerkt_op = now()
           WHERE id = $1
           RETURNING concept_json, versie`,
          [cur.id, jsonbTekst(hersteld), auteurId],
        )).rows[0];
        const nieuwRevR = (await q(
          `INSERT INTO app.sitebouwer_host_revisies (ontwerp_id, bron, omschrijving, document_json, auteur_id)
           VALUES ($1, 'handmatig', $2, $3::jsonb, $4)
           RETURNING id, ontwerp_id, bron, omschrijving, auteur_id, aangemaakt_op`,
          [cur.id, `Відновлено ревізію: ${String(rev.omschrijving || '')}`.slice(0, 200), jsonbTekst(hersteld), auteurId],
        )).rows[0];
        return {
          concept: normaliseerDoc(upd.concept_json, sl, Number(upd.versie), status),
          revisie: {
            id: String(nieuwRevR.id),
            ontwerpId: String(nieuwRevR.ontwerp_id),
            bron: 'handmatig',
            omschrijving: String(nieuwRevR.omschrijving || ''),
            auteurId: String(nieuwRevR.auteur_id || auteurId),
            aangemaaktOp: new Date(String(nieuwRevR.aangemaakt_op)).toISOString(),
          },
        };
      });
    },

    async resetNaarStandaard({ omgevingSleutel = HOST_OMGEVING_HOOFD, auteurId, ookPublicatie = false }) {
      const sl = omgevingSleutel || HOST_OMGEVING_HOOFD;
      return metTx(async (q) => {
        await zorgVoorRijInTx(q, sl);
        const cur = (await q(
          `SELECT id, status, versie FROM app.sitebouwer_host_ontwerpen WHERE omgeving_sleutel = $1 FOR UPDATE`,
          [sl],
        )).rows[0];
        const nextStatus = ookPublicatie ? 'concept' : (cur.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept');
        const basis: HostSiteOntwerp = {
          ...maakLeegHostOntwerp(sl),
          versie: Number(cur.versie || 1) + 1,
          status: nextStatus,
        };
        const upd = (await q(
          `UPDATE app.sitebouwer_host_ontwerpen
           SET concept_json = $2::jsonb,
               gepubliceerd_json = CASE WHEN $3 THEN NULL ELSE gepubliceerd_json END,
               status = $4,
               versie = versie + 1,
               bijgewerkt_door = $5,
               bijgewerkt_op = now()
           WHERE id = $1
           RETURNING concept_json, gepubliceerd_json, status, versie`,
          [cur.id, jsonbTekst(basis), ookPublicatie, nextStatus, auteurId],
        )).rows[0];
        const omschr = ookPublicatie ? 'Повне скидання оформлення сайту до початкового вигляду' : 'Скидання чернетки до стандартного вигляду';
        const revR = (await q(
          `INSERT INTO app.sitebouwer_host_revisies (ontwerp_id, bron, omschrijving, document_json, auteur_id)
           VALUES ($1, 'reset', $2, $3::jsonb, $4)
           RETURNING id, ontwerp_id, bron, omschrijving, auteur_id, aangemaakt_op`,
          [cur.id, omschr, jsonbTekst(basis), auteurId],
        )).rows[0];
        const concept = normaliseerDoc(upd.concept_json, sl, Number(upd.versie), nextStatus);
        const gepubliceerd = upd.gepubliceerd_json ? normaliseerDoc(upd.gepubliceerd_json, sl, Number(upd.versie), 'gepubliceerd') : null;
        return {
          concept,
          gepubliceerd,
          revisie: {
            id: String(revR.id),
            ontwerpId: String(revR.ontwerp_id),
            bron: 'reset',
            omschrijving: omschr,
            auteurId: String(revR.auteur_id || auteurId),
            aangemaaktOp: new Date(String(revR.aangemaakt_op)).toISOString(),
          },
        };
      });
    },
  };
}

export const pgHostOntwerpOpslag: HostOntwerpOpslag = maakPgHostOntwerpOpslag();
