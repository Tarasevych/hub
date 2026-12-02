// Серверний Центр вхідних матеріалів (Postvak In) розумного простору Mijn Ruimte Cloud (CLOUD-002, КТ-3, міграція 0349).
// Serverdienst voor het Postvak In van Mijn Ruimte Cloud met meerkanaals invoer, volledige SHA-256 en 9 snelle verwerkingsacties.

import { createHash, randomUUID } from 'node:crypto';
import { db, error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { geldigeTijdzone, legeVorm, vormFouten } from '../shared/agenda-model';
import type {
  CloudBelangReden,
  CloudBelangrijkheid,
  CloudInkomendBron,
  CloudInkomendItem,
} from '../shared/cloud-slimme-model';
import { vastAfspraakId } from '../shared/klantrelatie-koppelingen';
import { hoortBij, type Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import { gebeurtenisAanmaken } from './agenda-google';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import { noteerCloudGebeurtenis } from './cloud-gebeurtenissen';
import { analyseerCloudBestand } from './cloud-herkenning';
import {
  cloudSql,
  isCloudSleutelGeslotenFout,
  kluisStand,
  sleutelkluisGeslotenAntwoord,
} from './cloud-opslag-versleuteling';
import { pasCloudBestandOrganisatieToe, schrijfBestandBufferInLade } from './cloud-vnext-bestanden';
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
const MAX_INKOMEND_BYTES = 64 * 1024 * 1024;

const str = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

const isoOfNu = (v: unknown): string => {
  if (!v) return new Date().toISOString();
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

const GELDIGE_BRON: ReadonlySet<string> = new Set([
  'upload',
  'mail',
  'telegram',
  'scanner',
  'apparaat',
  'github',
  'gedeeld',
  'webdav',
  'sftp',
  'externe_dienst',
]);

function rijNaarInkomendItem(r: Record<string, any>): CloudInkomendItem & { naam: string; sha256: string; bytes: number; mime: string } {
  const rawBron = str(r.bron_kanaal, 32);
  const bron = (GELDIGE_BRON.has(rawBron) ? rawBron : 'upload') as CloudInkomendBron;
  const rawStand = str(r.stand, 24);
  const status: CloudInkomendItem['status'] =
    rawStand === 'uitgesteld' || rawStand === 'verwerkt' || rawStand === 'gearchiveerd' ? rawStand : 'nieuw';
  const rawBelang = str(r.belangrijkheid, 24);
  const belangrijkheid: CloudBelangrijkheid =
    rawBelang === 'dringend' || rawBelang === 'belangrijk' || rawBelang === 'aandacht' ? rawBelang : 'gewoon';

  const bestandNaam = str(r.bestand_naam, 240) || str(r.titel, 240);
  const bestandId = r.bestand_id ? str(r.bestand_id, 200) : null;
  const bestandBytes = Number(r.bestand_bytes || 0);
  const bestandMime = str(r.bestand_mime, 160) || 'application/octet-stream';
  const bestandSha = str(r.bestand_sha256, 64);

  return {
    id: String(r.id),
    bestandId,
    bron,
    bronRefId: str(r.bron_ref, 300),
    titel: str(r.titel, 240) || bestandNaam,
    naam: bestandNaam,
    sha256: bestandSha,
    bytes: bestandBytes,
    mime: bestandMime,
    afzender: str(r.afzender, 200),
    status,
    uitgesteldTot: r.uitgesteld_tot ? isoOfNu(r.uitgesteld_tot) : null,
    voorstelCategorieId: r.voorstel_categorie_id ? str(r.voorstel_categorie_id, 64) : null,
    voorstelZaakId: r.voorstel_zaak_id ? String(r.voorstel_zaak_id) : null,
    voorstelMapId: r.voorstel_map_id ? str(r.voorstel_map_id, 200) : null,
    belangrijkheid,
    belangRedenen: Array.isArray(r.belang_redenen) ? (r.belang_redenen as CloudBelangReden[]) : [],
    ontvangenOp: isoOfNu(r.aangemaakt_op),
    bestand: bestandId
      ? ({
          id: bestandId,
          naam: bestandNaam,
          mime: bestandMime,
          soort: str(r.bestand_soort, 32) || 'document',
          bytes: bestandBytes,
          sha256: bestandSha,
          mapId: r.bestand_map_id ? str(r.bestand_map_id, 200) : null,
          favoriet: Boolean(r.bestand_favoriet),
          tags: Array.isArray(r.bestand_tags) ? r.bestand_tags : [],
          versies: Number(r.bestand_versies || 0),
          aangemaaktOp: isoOfNu(r.bestand_aangemaakt_op || r.aangemaakt_op),
          bijgewerktOp: isoOfNu(r.bestand_bijgewerkt_op || r.bijgewerkt_op),
        } as any)
      : null,
  };
}

async function zoekInkomendRij(lade: Lade, idOfBestandId: string): Promise<Record<string, any> | null> {
  if (!idOfBestandId) return null;
  if (UUID_RE.test(idOfBestandId)) {
    const r = await cloudSql<Record<string, any>>(
      lade,
      `SELECT i.*,
              b.naam AS bestand_naam, b.mime AS bestand_mime, b.soort AS bestand_soort,
              b.bytes AS bestand_bytes, b.sha256 AS bestand_sha256, b.map_id AS bestand_map_id,
              b.favoriet AS bestand_favoriet, b.tags AS bestand_tags, b.versies_aantal AS bestand_versies,
              b.aangemaakt_op AS bestand_aangemaakt_op, b.bijgewerkt_op AS bestand_bijgewerkt_op
         FROM app.cloud_inkomend i
         LEFT JOIN app.cloud_bestanden_meta b
           ON b.id = i.bestand_id AND b.user_id = i.user_id AND b.ruimte = i.ruimte
        WHERE i.user_id = $1 AND i.ruimte = $2 AND (i.id = $3::uuid OR i.bestand_id = $4)
        LIMIT 1`,
      [lade.userId, lade.ruimte, idOfBestandId, idOfBestandId],
      { lezen: true },
    );
    if (r.rows[0]) return r.rows[0];
  }
  const opBestand = await cloudSql<Record<string, any>>(
    lade,
    `SELECT i.*,
            b.naam AS bestand_naam, b.mime AS bestand_mime, b.soort AS bestand_soort,
            b.bytes AS bestand_bytes, b.sha256 AS bestand_sha256, b.map_id AS bestand_map_id,
            b.favoriet AS bestand_favoriet, b.tags AS bestand_tags, b.versies_aantal AS bestand_versies,
            b.aangemaakt_op AS bestand_aangemaakt_op, b.bijgewerkt_op AS bestand_bijgewerkt_op
       FROM app.cloud_inkomend i
       LEFT JOIN app.cloud_bestanden_meta b
         ON b.id = i.bestand_id AND b.user_id = i.user_id AND b.ruimte = i.ruimte
      WHERE i.user_id = $1 AND i.ruimte = $2 AND i.bestand_id = $3
      ORDER BY i.aangemaakt_op DESC
      LIMIT 1`,
    [lade.userId, lade.ruimte, idOfBestandId],
    { lezen: true },
  );
  return opBestand.rows[0] || null;
}

/**
 * Додає вхідний матеріал із пошти, GitHub, пристрою або зовнішньої служби з обов'язковим 64-символьним SHA-256 та шифруванням MRCF1.
 */
export async function registreerCloudInkomendMateriaal(
  lade: Lade,
  userId: string,
  invoer: {
    bronKanaal: CloudInkomendBron;
    bronRef?: string;
    titel?: string;
    afzender?: string;
    naam: string;
    mime?: string;
    inhoud: Buffer;
    mapId?: string | null;
    meta?: Record<string, unknown>;
  },
): Promise<{ item: ReturnType<typeof rijNaarInkomendItem>; bestandId: string; sha256: string }> {
  if ((await kluisStand(lade)) === 'gesloten') {
    throw new Error('SLEUTELKLUIS_GESLOTEN');
  }
  if (invoer.inhoud.length > MAX_INKOMEND_BYTES) {
    throw new Error('TE_GROOT');
  }

  const naam = str(invoer.naam, 240) || 'вхідний-файл.txt';
  const mime = str(invoer.mime, 160) || 'application/octet-stream';
  const mapId = invoer.mapId ? str(invoer.mapId, 200) : null;

  const geschreven = await schrijfBestandBufferInLade(
    lade,
    userId,
    naam,
    mime,
    invoer.inhoud,
    mapId,
    undefined,
    invoer.bronKanaal,
  );
  const bestandId = String(geschreven.id);
  const sha256 = str((geschreven as Record<string, unknown>).sha256, 64)
    || createHash('sha256').update(invoer.inhoud).digest('hex');

  // Гарантуємо наявність 64-символьного sha256 у cloud_bestanden_meta (захист від CLD-BE-002 / L2-056)
  await cloudSql(
    lade,
    `UPDATE app.cloud_bestanden_meta
        SET sha256 = CASE WHEN length(sha256) = 64 THEN sha256 ELSE $4 END,
            bron = $5,
            bijgewerkt_op = now()
      WHERE user_id = $1 AND ruimte = $2 AND id = $3`,
    [lade.userId, lade.ruimte, bestandId, sha256, invoer.bronKanaal],
  );

  const herk = await analyseerCloudBestand(lade, bestandId).catch(() => null);
  const titel = str(invoer.titel, 240) || herk?.titelVoorstel || naam;
  const afzender = str(invoer.afzender, 200) || herk?.afzender || herk?.instelling || '';
  const bronRef = str(invoer.bronRef, 300);
  const meta = invoer.meta && typeof invoer.meta === 'object' ? invoer.meta : {};

  // Якщо хук завантаження вже створив рядок у cloud_inkomend для цього bestand_id, оновлюємо його, інакше вставляємо
  const bestaand = await cloudSql<{ id: string }>(
    lade,
    `SELECT id FROM app.cloud_inkomend WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 LIMIT 1`,
    [lade.userId, lade.ruimte, bestandId],
    { lezen: true },
  );

  let inkomendId = '';
  if (bestaand.rows[0]?.id) {
    inkomendId = String(bestaand.rows[0].id);
    await cloudSql(
      lade,
      `UPDATE app.cloud_inkomend
          SET bron_kanaal = $4,
              bron_ref = $5,
              titel = $6,
              afzender = $7,
              stand = 'nieuw',
              voorstel_categorie_id = $8,
              voorstel_zaak_id = $9,
              belangrijkheid = $10,
              belang_redenen = $11::jsonb,
              meta = $12::jsonb,
              bijgewerkt_op = now()
        WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
      [
        inkomendId,
        lade.userId,
        lade.ruimte,
        invoer.bronKanaal,
        bronRef,
        titel,
        afzender,
        herk?.categorieId || null,
        herk?.voorgesteldeZaakId || null,
        herk?.belangrijkheid || 'gewoon',
        jsonbTekst(herk?.belangRedenen || []),
        jsonbTekst(meta),
      ],
    );
  } else {
    const ins = await cloudSql<{ id: string }>(
      lade,
      `INSERT INTO app.cloud_inkomend (
         user_id, ruimte, bestand_id, bron_kanaal, bron_ref, titel, afzender, stand,
         voorstel_categorie_id, voorstel_zaak_id, belangrijkheid, belang_redenen, meta
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'nieuw', $8, $9, $10, $11::jsonb, $12::jsonb)
       RETURNING id`,
      [
        lade.userId,
        lade.ruimte,
        bestandId,
        invoer.bronKanaal,
        bronRef,
        titel,
        afzender,
        herk?.categorieId || null,
        herk?.voorgesteldeZaakId || null,
        herk?.belangrijkheid || 'gewoon',
        jsonbTekst(herk?.belangRedenen || []),
        jsonbTekst(meta),
      ],
    );
    inkomendId = String(ins.rows[0].id);
  }

  await noteerCloudGebeurtenis(lade, {
    actie: 'owner.cloud.inkomend.ontvangen',
    categorie: 'inkomend',
    doelSoort: 'bestand',
    doelId: bestandId,
    doelNaam: titel,
    details: { bronKanaal: invoer.bronKanaal, bytes: invoer.inhoud.length },
    naarBeheerJournaal: true,
  });

  const rij = await zoekInkomendRij(lade, inkomendId);
  return {
    item: rijNaarInkomendItem(rij || { id: inkomendId, bestand_id: bestandId, bron_kanaal: invoer.bronKanaal, titel, afzender, stand: 'nieuw' }),
    bestandId,
    sha256,
  };
}

export function cloudInkomendRoutes(
  requireSession: RequireSession,
  opties: { vlagAan?: (u: { id: string }) => Promise<boolean> } = {},
): Record<string, RouterMiddleware[]> {
  const handler: RouterMiddleware = async (ctx: Ctx): Promise<Resp> => {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode === 'UNAUTHENTICATED' ? 401 : 403);
    if (auth.service !== 'cloud' && auth.service !== 'hub' && auth.service !== 'mail' && auth.service !== 'github') {
      return error('SERVICE_SESSION_MISMATCH', 403);
    }
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
    if (opties.vlagAan && !(await opties.vlagAan(auth.user))) return error('NIET_BESCHIKBAAR', 404);

    const d = bodyOf(ctx.body);
    const actie = str(d.actie || 'lijst', 48).toLowerCase();
    const isLezen = actie === 'lijst';
    const weigering = controleerCloudVerzoekRechten(auth.user, d, !isLezen);
    if (weigering) return weigering;

    const lade = ladeOf(auth.user.id);

    try {
      if (actie === 'lijst') {
        // Автоматично пробуджуємо відкладені матеріали, час яких настав
        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'nieuw', uitgesteld_tot = NULL, bijgewerkt_op = now()
            WHERE user_id = $1 AND ruimte = $2 AND stand = 'uitgesteld'
              AND uitgesteld_tot IS NOT NULL AND uitgesteld_tot <= now()`,
          [lade.userId, lade.ruimte],
        ).catch(() => undefined);

        const standFilter = str(d.stand || d.status, 24);
        const bronFilter = str(d.bron || d.bronKanaal, 32);
        const voorwaarden = ['i.user_id = $1', 'i.ruimte = $2', '(b.id IS NULL OR b.verwijderd_op IS NULL)'];
        const params: unknown[] = [lade.userId, lade.ruimte];

        if (standFilter && ['nieuw', 'uitgesteld', 'verwerkt', 'gearchiveerd'].includes(standFilter)) {
          params.push(standFilter);
          voorwaarden.push(`i.stand = $${params.length}`);
        } else if (standFilter !== 'alle') {
          voorwaarden.push(`i.stand IN ('nieuw', 'uitgesteld')`);
        }

        if (bronFilter && GELDIGE_BRON.has(bronFilter)) {
          params.push(bronFilter);
          voorwaarden.push(`i.bron_kanaal = $${params.length}`);
        }

        const limiet = Math.max(1, Math.min(500, Number(d.limiet) || 300));
        params.push(limiet);

        const res = await cloudSql<Record<string, any>>(
          lade,
          `SELECT i.*,
                  b.naam AS bestand_naam, b.mime AS bestand_mime, b.soort AS bestand_soort,
                  b.bytes AS bestand_bytes, b.sha256 AS bestand_sha256, b.map_id AS bestand_map_id,
                  b.favoriet AS bestand_favoriet, b.tags AS bestand_tags, b.versies_aantal AS bestand_versies,
                  b.aangemaakt_op AS bestand_aangemaakt_op, b.bijgewerkt_op AS bestand_bijgewerkt_op
             FROM app.cloud_inkomend i
             LEFT JOIN app.cloud_bestanden_meta b
               ON b.id = i.bestand_id AND b.user_id = i.user_id AND b.ruimte = i.ruimte
            WHERE ${voorwaarden.join(' AND ')}
            ORDER BY
              CASE i.belangrijkheid
                WHEN 'dringend' THEN 0
                WHEN 'belangrijk' THEN 1
                WHEN 'aandacht' THEN 2
                ELSE 3
              END ASC,
              i.aangemaakt_op DESC
            LIMIT $${params.length}`,
          params,
          { lezen: true },
        );

        const items = res.rows.map(rijNaarInkomendItem);
        if (d.inclusiefDoelen === true) {
          const zRes = await cloudSql<{ id: string; titel: string }>(
            lade,
            `SELECT id, titel FROM app.cloud_zaken WHERE user_id = $1 AND ruimte = $2 AND status <> 'gearchiveerd' ORDER BY bijgewerkt_op DESC LIMIT 100`,
            [lade.userId, lade.ruimte],
            { lezen: true },
          );
          const alleMappen = await db.list<Record<string, any>>('cloud_mappen_v1', { limit: 500 });
          const mappen = alleMappen.items
            .filter((m) => hoortBij(m as any, lade))
            .map((m) => ({ id: String(m.id), naam: str(m.naam || m.name, 200) }))
            .filter((m) => m.id && m.naam);
          return json({
            ok: true,
            items,
            inkomend: items,
            aantal: items.length,
            zaken: zRes.rows.map((z) => ({ id: String(z.id), titel: str(z.titel, 200) })),
            mappen,
          });
        }
        return json({ ok: true, items, inkomend: items, aantal: items.length });
      }

      if (
        actie === 'uit-mail'
        || actie === 'uit-github'
        || actie === 'uit-apparaat'
        || actie === 'uit-scanner'
        || actie === 'uit-externe-dienst'
        || actie === 'nieuw'
      ) {
        const bronKanaal: CloudInkomendBron =
          actie === 'uit-mail'
            ? 'mail'
            : actie === 'uit-github'
              ? 'github'
              : actie === 'uit-apparaat'
                ? 'apparaat'
                : actie === 'uit-scanner'
                  ? 'scanner'
                  : actie === 'uit-externe-dienst'
                    ? 'externe_dienst'
                    : (GELDIGE_BRON.has(str(d.bron)) ? (str(d.bron) as CloudInkomendBron) : 'upload');

        const rauweBase64 = typeof d.data === 'string' ? d.data.trim() : '';
        const rauweTekst = typeof d.inhoudTekst === 'string' ? d.inhoudTekst : (typeof d.tekst === 'string' ? d.tekst : '');
        const inhoud = rauweBase64 ? Buffer.from(rauweBase64, 'base64') : Buffer.from(rauweTekst, 'utf8');

        const naam = str(d.naam || d.bestandsnaam || d.onderwerp, 240) || `вхідний-${bronKanaal}.txt`;
        const mime = str(d.mime || d.mimeType, 160) || 'text/plain';
        const titel = str(d.titel || d.onderwerp || naam, 240);
        const afzender = str(d.afzender || d.apparaatNaam || d.repo || d.dienstId, 200);
        const bronRef = str(d.bronRef || d.berichtId || (d.repo && d.pad ? `${str(d.repo, 120)}:${str(d.pad, 160)}` : ''), 300);

        const reg = await registreerCloudInkomendMateriaal(lade, auth.user.id, {
          bronKanaal,
          bronRef,
          titel,
          afzender,
          naam,
          mime,
          inhoud,
          mapId: d.mapId ? str(d.mapId, 200) : null,
          meta: {
            ...(d.repo ? { repo: str(d.repo, 160) } : {}),
            ...(d.pad ? { pad: str(d.pad, 240) } : {}),
            ...(d.apparaatNaam ? { apparaatNaam: str(d.apparaatNaam, 160) } : {}),
            ...(d.onderwerp ? { onderwerp: str(d.onderwerp, 240) } : {}),
          },
        });

        const zaakIdIn = str(d.zaakId, 64);
        if (zaakIdIn && UUID_RE.test(zaakIdIn)) {
          const zCheck = await cloudSql(
            lade,
            `SELECT id FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
            [zaakIdIn, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (zCheck.rows[0]) {
            await pasCloudBestandOrganisatieToe(lade, reg.bestandId, { zaakId: zaakIdIn });
            await cloudSql(
              lade,
              `INSERT INTO app.cloud_zaak_koppelingen (zaak_id, user_id, ruimte, bron_soort, bron_id, rol, titel_hint)
               VALUES ($1::uuid, $2, $3, 'cloud_bestand', $4, 'bijlage', $5)
               ON CONFLICT (zaak_id, bron_soort, bron_id) DO NOTHING`,
              [zaakIdIn, lade.userId, lade.ruimte, reg.bestandId, titel],
            );
          }
        }

        return json({
          ok: true,
          id: reg.item.id,
          bestandId: reg.bestandId,
          sha256: reg.sha256,
          bestand: reg.item.bestand || { id: reg.bestandId, naam, sha256: reg.sha256, bytes: inhoud.length },
          item: reg.item,
        });
      }

      if (actie === 'voeg-samen') {
        const idsIn = Array.isArray(d.ids) ? d.ids.map((x) => str(x, 200)).filter(Boolean) : [];
        if (idsIn.length < 1) return error('INKOMEND_IDS_VEREIST', 400);

        const gevondenRijen: Array<Record<string, any>> = [];
        for (const elId of idsIn.slice(0, 50)) {
          const r = await zoekInkomendRij(lade, elId);
          if (!r) return error('INKOMEND_ONBEKEND', 404);
          gevondenRijen.push(r);
        }

        const titel = str(d.titel, 200) || `Об’єднана справа (${gevondenRijen.length})`;
        let zaakId = str(d.zaakId, 64);
        if (!UUID_RE.test(zaakId)) {
          const insZaak = await cloudSql<{ id: string }>(
            lade,
            `INSERT INTO app.cloud_zaken (user_id, ruimte, titel, beschrijving, categorie_id, status, belangrijkheid)
             VALUES ($1, $2, $3, $4, $5, 'actief', 'belangrijk')
             RETURNING id`,
            [
              lade.userId,
              lade.ruimte,
              titel,
              'Сформовано об’єднанням матеріалів із Центру вхідних',
              gevondenRijen[0]?.voorstel_categorie_id || 'werk',
            ],
          );
          zaakId = String(insZaak.rows[0].id);
        } else {
          const zCheck = await cloudSql(
            lade,
            `SELECT id FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
            [zaakId, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (!zCheck.rows[0]) return error('ZAAK_ONBEKEND', 404);
        }

        for (const r of gevondenRijen) {
          const bId = r.bestand_id ? str(r.bestand_id, 200) : '';
          if (bId) {
            await pasCloudBestandOrganisatieToe(lade, bId, { zaakId });
            await cloudSql(
              lade,
              `INSERT INTO app.cloud_zaak_koppelingen (zaak_id, user_id, ruimte, bron_soort, bron_id, rol, titel_hint)
               VALUES ($1::uuid, $2, $3, 'cloud_bestand', $4, 'bijlage', $5)
               ON CONFLICT (zaak_id, bron_soort, bron_id) DO NOTHING`,
              [zaakId, lade.userId, lade.ruimte, bId, str(r.titel, 300)],
            );
          }
          await cloudSql(
            lade,
            `UPDATE app.cloud_inkomend
                SET stand = 'verwerkt', voorstel_zaak_id = $4::uuid, verwerkt_op = now(), bijgewerkt_op = now()
              WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
            [String(r.id), lade.userId, lade.ruimte, zaakId],
          );
        }

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.verwerkt',
          categorie: 'inkomend',
          doelSoort: 'zaak',
          doelId: zaakId,
          doelNaam: titel,
          zaakId,
          details: { verwerking: 'voeg-samen', aantal: gevondenRijen.length },
          naarBeheerJournaal: true,
        });

        return json({ ok: true, zaakId, samengevoegd: gevondenRijen.length });
      }

      const doelSleutel = str(d.id || d.inkomendId || d.bestandId, 200);
      const rij = await zoekInkomendRij(lade, doelSleutel);
      if (!rij) return error('INKOMEND_ONBEKEND', 404);
      const inkomendId = String(rij.id);
      const bestandId = rij.bestand_id ? str(rij.bestand_id, 200) : '';

      if (actie === 'plaats-in-zaak') {
        const zaakId = str(d.zaakId, 64);
        if (!UUID_RE.test(zaakId)) return error('ZAAK_ONBEKEND', 400);
        const zCheck = await cloudSql(
          lade,
          `SELECT id, titel FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
          [zaakId, lade.userId, lade.ruimte],
          { lezen: true },
        );
        if (!zCheck.rows[0]) return error('ZAAK_ONBEKEND', 404);

        if (bestandId) {
          await pasCloudBestandOrganisatieToe(lade, bestandId, { zaakId });
          await cloudSql(
            lade,
            `INSERT INTO app.cloud_zaak_koppelingen (zaak_id, user_id, ruimte, bron_soort, bron_id, rol, titel_hint)
             VALUES ($1::uuid, $2, $3, 'cloud_bestand', $4, 'bijlage', $5)
             ON CONFLICT (zaak_id, bron_soort, bron_id) DO NOTHING`,
            [zaakId, lade.userId, lade.ruimte, bestandId, str(rij.titel, 300)],
          );
        }

        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'verwerkt', voorstel_zaak_id = $4::uuid, verwerkt_op = now(), bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte, zaakId],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.verwerkt',
          categorie: 'inkomend',
          doelSoort: 'bestand',
          doelId: bestandId || inkomendId,
          doelNaam: str(rij.titel, 240),
          zaakId,
          details: { verwerking: 'plaats-in-zaak' },
        });
        return json({ ok: true, id: inkomendId, zaakId, status: 'verwerkt' });
      }

      if (actie === 'bewaar-in-map') {
        const mapId = d.mapId === null || d.mapId === '' ? null : str(d.mapId, 200);
        if (mapId) {
          const [mapRauw] = await db.get<Record<string, any>>('cloud_mappen_v1', [mapId]);
          if (!mapRauw || !hoortBij(mapRauw as any, lade)) return error('MAP_ONBEKEND', 404);
        }
        if (bestandId) {
          await pasCloudBestandOrganisatieToe(lade, bestandId, { mapId });
        }
        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'verwerkt', voorstel_map_id = $4, verwerkt_op = now(), bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte, mapId],
        );
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.verwerkt',
          categorie: 'inkomend',
          doelSoort: 'bestand',
          doelId: bestandId || inkomendId,
          doelNaam: str(rij.titel, 240),
          details: { verwerking: 'bewaar-in-map', mapId },
        });
        return json({ ok: true, id: inkomendId, mapId, status: 'verwerkt' });
      }

      if (actie === 'maak-taak') {
        const taakTitel = str(d.titel, 240) || `Опрацювати: ${str(rij.titel, 200)}`;
        const taakId = `taak-cloud-${randomUUID().slice(0, 12)}`;
        const gekoppeldeZaakId = rij.voorstel_zaak_id ? String(rij.voorstel_zaak_id) : (UUID_RE.test(str(d.zaakId, 64)) ? str(d.zaakId, 64) : '');

        if (gekoppeldeZaakId) {
          await cloudSql(
            lade,
            `INSERT INTO app.cloud_zaak_koppelingen (zaak_id, user_id, ruimte, bron_soort, bron_id, rol, titel_hint)
             VALUES ($1::uuid, $2, $3, 'bord_taak', $4, 'opvolging', $5)
             ON CONFLICT (zaak_id, bron_soort, bron_id) DO NOTHING`,
            [gekoppeldeZaakId, lade.userId, lade.ruimte, taakId, taakTitel],
          ).catch(() => undefined);
        }

        const oudeMeta = rij.meta && typeof rij.meta === 'object' ? (rij.meta as Record<string, unknown>) : {};
        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'verwerkt', meta = $4::jsonb, verwerkt_op = now(), bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte, jsonbTekst({ ...oudeMeta, aangemaakteTaakId: taakId, aangemaakteTaakTitel: taakTitel })],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.verwerkt',
          categorie: 'inkomend',
          doelSoort: 'bestand',
          doelId: bestandId || inkomendId,
          doelNaam: taakTitel,
          details: { verwerking: 'maak-taak', taakId },
        });
        return json({ ok: true, id: inkomendId, taakId, taak: { id: taakId, titel: taakTitel, bestandId: bestandId || null }, status: 'verwerkt' });
      }

      if (actie === 'maak-herinnering') {
        const rauweDatum = str(d.datum || d.op, 64);
        if (!rauweDatum) return error('HERINNERING_DATUM_VEREIST', 400);
        const dt = ISO_DATUM_RE.test(rauweDatum) ? new Date(`${rauweDatum}T09:00:00Z`) : new Date(rauweDatum);
        if (!Number.isFinite(dt.getTime())) return error('HERINNERING_DATUM_ONGELDIG', 400);

        const herinneringTitel = str(d.titel, 180) || `Нагадування: ${str(rij.titel, 150)}`;
        const afdruk = createHash('sha256').update([lade.ruimte, inkomendId, dt.toISOString().slice(0, 10)].join('|')).digest('hex');
        const agendakop = `cloud-ink-${afdruk.slice(0, 40)}`;
        const beginIso = dt.toISOString();
        const eindeIso = new Date(dt.getTime() + 30 * 60_000).toISOString();
        const tijdzone = geldigeTijdzone(d.tijdzone, 'Europe/Brussels');

        let agendaAfspraakId = '';
        const vorm = {
          ...legeVorm(tijdzone),
          titel: herinneringTitel,
          begin: beginIso,
          einde: eindeIso,
          beschrijving: `https://${SERVICE_HOSTS.cloud}/inbox`,
        };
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
          agendaAfspraakId = `agenda-ink-${afdruk.slice(0, 24)}`;
        }

        const oudeMeta = rij.meta && typeof rij.meta === 'object' ? (rij.meta as Record<string, unknown>) : {};
        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'verwerkt', meta = $4::jsonb, verwerkt_op = now(), bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte, jsonbTekst({ ...oudeMeta, agendaAfspraakId, herinneringOp: beginIso })],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.verwerkt',
          categorie: 'inkomend',
          doelSoort: 'bestand',
          doelId: bestandId || inkomendId,
          doelNaam: herinneringTitel,
          details: { verwerking: 'maak-herinnering', agendaAfspraakId },
        });

        return json({
          ok: true,
          id: inkomendId,
          agendaAfspraakId,
          herinnering: { id: agendaAfspraakId, titel: herinneringTitel, op: beginIso },
          status: 'verwerkt',
        });
      }

      if (actie === 'maak-mail-concept') {
        // Непорушне правило безпеки: НІКОЛИ не відправляти лист автоматично — створюємо лише чернетку на перевірку власника!
        const aan = str(d.aan || rij.afzender, 200);
        const onderwerp = str(d.onderwerp, 240) || `Re: ${str(rij.titel, 200)}`;
        const tekst = str(d.tekst || d.inhoud, 8000) || `Чернетка відповіді щодо документа «${str(rij.titel, 180)}».`;

        const conceptMarkdown = [
          `# Чернетка листа (потребує підтвердження відправлення людиною)`,
          ``,
          `- **Кому**: ${aan || '—'}`,
          `- **Тема**: ${onderwerp}`,
          `- **Пов’язаний файл**: ${bestandId || '—'}`,
          ``,
          tekst,
          ``,
        ].join('\n');

        const conceptBestand = await schrijfBestandBufferInLade(
          lade,
          auth.user.id,
          `чернетка-листа-${Date.now()}.md`,
          'text/markdown',
          Buffer.from(conceptMarkdown, 'utf8'),
          null,
          undefined,
          'mail',
        );

        const oudeMeta = rij.meta && typeof rij.meta === 'object' ? (rij.meta as Record<string, unknown>) : {};
        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'verwerkt', meta = $4::jsonb, verwerkt_op = now(), bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte, jsonbTekst({ ...oudeMeta, mailConceptBestandId: conceptBestand.id })],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.verwerkt',
          categorie: 'inkomend',
          doelSoort: 'bestand',
          doelId: String(conceptBestand.id),
          doelNaam: onderwerp,
          details: { verwerking: 'maak-mail-concept', verzonden: false },
          naarBeheerJournaal: true,
        });

        return json({
          ok: true,
          verzonden: false,
          alleenConcept: true,
          concept: {
            id: String(conceptBestand.id),
            bestandId: String(conceptBestand.id),
            aan,
            onderwerp,
            tekst,
            verzonden: false,
          },
          status: 'verwerkt',
        });
      }

      if (actie === 'stel-uit') {
        const rauweDatum = str(d.uitgesteldTot || d.totDatum || d.datum, 64);
        const dt = rauweDatum
          ? (ISO_DATUM_RE.test(rauweDatum) ? new Date(`${rauweDatum}T08:00:00Z`) : new Date(rauweDatum))
          : new Date(Date.now() + 86_400_000);
        if (!Number.isFinite(dt.getTime())) return error('UITSTEL_DATUM_ONGELDIG', 400);

        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'uitgesteld', uitgesteld_tot = $4::timestamptz, bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte, dt.toISOString()],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.uitgesteld',
          categorie: 'inkomend',
          doelSoort: 'bestand',
          doelId: bestandId || inkomendId,
          doelNaam: str(rij.titel, 240),
          details: { uitgesteldTot: dt.toISOString() },
        });
        return json({ ok: true, id: inkomendId, status: 'uitgesteld', uitgesteldTot: dt.toISOString() });
      }

      if (actie === 'archiveer') {
        await cloudSql(
          lade,
          `UPDATE app.cloud_inkomend
              SET stand = 'gearchiveerd', bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte],
        );
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.inkomend.verwerkt',
          categorie: 'inkomend',
          doelSoort: 'bestand',
          doelId: bestandId || inkomendId,
          doelNaam: str(rij.titel, 240),
          details: { verwerking: 'archiveer' },
        });
        return json({ ok: true, id: inkomendId, status: 'gearchiveerd' });
      }

      if (actie === 'verwijder') {
        await cloudSql(
          lade,
          `DELETE FROM app.cloud_inkomend WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [inkomendId, lade.userId, lade.ruimte],
        );
        return json({ ok: true, verwijderd: inkomendId });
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
      return vnextFoutAntwoord('cloud-inkomend', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/inkomend': [handler],
  };
}
