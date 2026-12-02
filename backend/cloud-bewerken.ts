// Серверна оболонка редагування, авточернеток, конфліктів версій, коментарів, пакування архівів, RAW і потокового медіа (CLOUD-002, КТ-3).
// Serverwerkbank voor bewerken, automatische concepten, 409-versieconflicten, opmerkingen, ZIP-inpakken, RAW-metadata en mediastromen.

import { createHash, randomUUID } from 'node:crypto';
import { zipSync } from 'fflate';
import { db, error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import {
  CLOUD_WERKBANK_FAMILIE_LABEL,
  cloudWerkbankFamilie,
  type CloudBewerkenConcept,
  type CloudOpmerking,
  type CloudOpmerkingAnker,
} from '../shared/cloud-slimme-model';
import { hoortBij, type Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import { noteerCloudGebeurtenis } from './cloud-gebeurtenissen';
import { analyseerCloudBestand } from './cloud-herkenning';
import {
  cloudSql,
  isCloudSleutelGeslotenFout,
  kluisStand,
  ontzegelCloudVeld,
  sleutelkluisGeslotenAntwoord,
  verzegelCloudVeld,
} from './cloud-opslag-versleuteling';
import { leesLadeBestandVoorDelen, schrijfBestandBufferInLade } from './cloud-vnext-bestanden';
import { vnextFoutAntwoord } from './cloud-vnext-fout';
import { ladeOf } from './ruimte-cloud-agenda';

type SessionOk = { user: { id: string; email?: string; displayName?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZEVENZIP_MAGIE = Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]);
const MAX_DIRECT_LEES_BYTES = 8 * 1024 * 1024;
const MAX_MEDIA_DEEL_BYTES = 8 * 1024 * 1024;
const MAX_INPAK_TOTAAL_BYTES = 128 * 1024 * 1024;
const MAX_RAW_KOP_BYTES = 4 * 1024 * 1024;
const MAX_OPMERKING_TEKENS = 4000;

const str = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

const isoOfNu = (v: unknown): string => {
  if (!v) return new Date().toISOString();
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

/** Знешкоджує будь-які HTML-теги та скрипти у користувацькому тексті коментаря. */
function ontsmetOpmerkingTekst(rauw: string): string {
  return rauw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/?[a-zA-Z!][^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function valideerEnNormaliseerAnker(d: Record<string, unknown>): { ok: true; anker: CloudOpmerkingAnker } | { ok: false; code: string } {
  const rauwAnker = bodyOf(d.anker);
  const heeftPagina = d.pagina !== undefined || rauwAnker.pagina !== undefined;
  const heeftRegel = d.regel !== undefined || rauwAnker.vanRegel !== undefined || rauwAnker.totRegel !== undefined;
  const heeftSeconde = d.seconde !== undefined || rauwAnker.seconde !== undefined;

  if (heeftPagina) {
    const p = Number(rauwAnker.pagina ?? d.pagina);
    if (!Number.isInteger(p) || p < 1 || p > 50_000) {
      return { ok: false, code: 'ANKER_PAGINA_ONGELDIG' };
    }
    return { ok: true, anker: { soort: 'pagina', pagina: p } };
  }

  if (heeftRegel) {
    const vanR = Number(rauwAnker.vanRegel ?? d.regel);
    const totR = Number(rauwAnker.totRegel ?? rauwAnker.vanRegel ?? d.regel);
    if (!Number.isInteger(vanR) || vanR < 1 || vanR > 1_000_000 || !Number.isInteger(totR) || totR < vanR || totR > 1_000_000) {
      return { ok: false, code: 'ANKER_REGEL_ONGELDIG' };
    }
    return { ok: true, anker: { soort: 'regels', vanRegel: vanR, totRegel: totR } };
  }

  if (heeftSeconde) {
    const sec = Number(rauwAnker.seconde ?? d.seconde);
    if (!Number.isFinite(sec) || sec < 0 || sec > 864_000) {
      return { ok: false, code: 'ANKER_TIJDSTIP_ONGELDIG' };
    }
    return { ok: true, anker: { soort: 'tijdstip', seconde: Math.round(sec * 100) / 100 } };
  }

  if (rauwAnker.soort === 'cel' || d.cel !== undefined) {
    const cel = str(rauwAnker.cel ?? d.cel, 24).toUpperCase();
    if (!/^[A-Z]{1,4}[1-9][0-9]{0,6}$/.test(cel)) {
      return { ok: false, code: 'ANKER_CEL_ONGELDIG' };
    }
    return {
      ok: true,
      anker: {
        soort: 'cel',
        cel,
        ...(rauwAnker.werkblad ? { werkblad: str(rauwAnker.werkblad, 80) } : {}),
      },
    };
  }

  return { ok: true, anker: { soort: 'algemeen' } };
}

type RawExifUitslag = {
  ok: true;
  make: string;
  model: string;
  camera: string;
  breedte: number;
  hoogte: number;
  width: number;
  height: number;
  iso: number | null;
  orientatie: number | null;
  voorbeeldJpeg: string;
} | {
  ok: false;
  foutCode: string;
};

/**
 * Гранично безпечний розбір фотографічного негатива RAW (.dng / .nef / .cr2 / .arw на базі TIFF/EXIF) без ризику виходу за межі буфера.
 */
function ontleedVeiligRawTiff(buf: Buffer): RawExifUitslag {
  if (buf.length < 16) return { ok: false, foutCode: 'RAW_TE_KORT' };
  const orde = buf.subarray(0, 2).toString('ascii');
  if (orde !== 'II' && orde !== 'MM') {
    return { ok: false, foutCode: 'RAW_GEEN_TIFF_KOP' };
  }
  const le = orde === 'II';
  const leesU16 = (off: number): number | null => {
    if (off < 0 || off + 2 > buf.length) return null;
    return le ? buf.readUInt16LE(off) : buf.readUInt16BE(off);
  };
  const leesU32 = (off: number): number | null => {
    if (off < 0 || off + 4 > buf.length) return null;
    return le ? buf.readUInt32LE(off) : buf.readUInt32BE(off);
  };

  const magie = leesU16(2);
  if (magie !== 42 && magie !== 0x4f52 && magie !== 0x55) {
    return { ok: false, foutCode: 'RAW_MAGIE_ONGELDIG' };
  }
  const eersteIfdOffset = leesU32(4);
  if (eersteIfdOffset === null || eersteIfdOffset < 8 || eersteIfdOffset + 2 > buf.length) {
    return { ok: false, foutCode: 'RAW_IFD_BUITEN_BEREIK' };
  }

  let make = '';
  let model = '';
  let breedte = 0;
  let hoogte = 0;
  let iso: number | null = null;
  let orientatie: number | null = null;

  const leesAscii = (waardeOffset: number, aantal: number): string => {
    if (aantal <= 0 || aantal > 256) return '';
    let bronBuf: Buffer;
    if (aantal <= 4) {
      if (waardeOffset < 0 || waardeOffset + aantal > buf.length) return '';
      bronBuf = buf.subarray(waardeOffset, waardeOffset + aantal);
    } else {
      const ptr = leesU32(waardeOffset);
      if (ptr === null || ptr < 8 || ptr + aantal > buf.length) return '';
      bronBuf = buf.subarray(ptr, ptr + aantal);
    }
    return bronBuf.toString('utf8').replace(/\0+$/g, '').trim();
  };

  const leesGetalWaarde = (type: number, aantal: number, veldOffset: number): number | null => {
    if (aantal < 1) return null;
    if (type === 3) {
      // SHORT (uint16)
      return leesU16(veldOffset);
    }
    if (type === 4) {
      // LONG (uint32)
      return leesU32(veldOffset);
    }
    return null;
  };

  const bezochteIfds = new Set<number>();
  const wachtrij: number[] = [eersteIfdOffset];

  while (wachtrij.length > 0 && bezochteIfds.size < 8) {
    const ifdOff = wachtrij.shift()!;
    if (bezochteIfds.has(ifdOff) || ifdOff < 8 || ifdOff + 2 > buf.length) continue;
    bezochteIfds.add(ifdOff);

    const aantalEntries = leesU16(ifdOff);
    if (aantalEntries === null || aantalEntries > 512) {
      return { ok: false, foutCode: 'RAW_IFD_AANTAL_ONGELDIG' };
    }
    const tabelEinde = ifdOff + 2 + aantalEntries * 12;
    if (tabelEinde > buf.length) {
      return { ok: false, foutCode: 'RAW_IFD_AFGEKAPT' };
    }

    for (let i = 0; i < aantalEntries; i += 1) {
      const pos = ifdOff + 2 + i * 12;
      const tag = leesU16(pos);
      const type = leesU16(pos + 2);
      const aantal = leesU32(pos + 4);
      if (tag === null || type === null || aantal === null) continue;

      if (tag === 0x0100) {
        const w = leesGetalWaarde(type, aantal, pos + 8);
        if (w && w > breedte) breedte = w;
      } else if (tag === 0x0101) {
        const h = leesGetalWaarde(type, aantal, pos + 8);
        if (h && h > hoogte) hoogte = h;
      } else if (tag === 0x010f && type === 2) {
        make = leesAscii(pos + 8, aantal) || make;
      } else if (tag === 0x0110 && type === 2) {
        model = leesAscii(pos + 8, aantal) || model;
      } else if (tag === 0x0112) {
        const o = leesGetalWaarde(type, aantal, pos + 8);
        if (o !== null) orientatie = o;
      } else if (tag === 0x8827) {
        const isoW = leesGetalWaarde(type, aantal, pos + 8);
        if (isoW !== null) iso = isoW;
      } else if (tag === 0x8769 || tag === 0x014a) {
        // ExifIFD або SubIFDs
        const subPtr = leesU32(pos + 8);
        if (subPtr && subPtr >= 8 && subPtr + 2 <= buf.length) {
          wachtrij.push(subPtr);
        }
      }
    }

    const volgendeIfd = leesU32(tabelEinde);
    if (volgendeIfd && volgendeIfd >= 8 && volgendeIfd + 2 <= buf.length) {
      wachtrij.push(volgendeIfd);
    }
  }

  // Пошук вбудованого JPEG-ескізу (SOI FF D8 FF ... EOI FF D9) після заголовка TIFF
  let voorbeeldJpeg = '';
  const soiMarker = Buffer.from([0xff, 0xd8, 0xff]);
  const eoiMarker = Buffer.from([0xff, 0xd9]);
  const soiIdx = buf.indexOf(soiMarker, 8);
  if (soiIdx >= 8) {
    const eoiIdx = buf.indexOf(eoiMarker, soiIdx + 3);
    if (eoiIdx > soiIdx && eoiIdx - soiIdx <= 2 * 1024 * 1024) {
      voorbeeldJpeg = buf.subarray(soiIdx, eoiIdx + 2).toString('base64');
    }
  }

  const camera = [make, model].filter(Boolean).join(' ').trim() || model || make;
  return {
    ok: true,
    make,
    model: model || camera,
    camera,
    breedte,
    hoogte,
    width: breedte,
    height: hoogte,
    iso,
    orientatie,
    voorbeeldJpeg,
  };
}

interface VerzegeldConceptPakket {
  basisSha256: string;
  inhoudTekst: string;
  dataBase64: string;
  metadata: Record<string, unknown>;
  bijgewerktOp: string;
}

async function leesConceptVoorBestand(lade: Lade, bestandId: string): Promise<(CloudBewerkenConcept & { data?: string }) | null> {
  const res = await cloudSql<Record<string, any>>(
    lade,
    `SELECT * FROM app.cloud_versies WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 AND is_concept = true LIMIT 1`,
    [lade.userId, lade.ruimte, bestandId],
    { lezen: true },
  );
  const rij = res.rows[0];
  if (!rij || !rij.verzegeld_concept) return null;
  const open = await ontzegelCloudVeld(lade, 'cloud_versies', str(rij.verzegeld_concept, 20 * 1024 * 1024), bestandId, 'concept');
  if (!open) return null;
  try {
    const p = JSON.parse(open) as Partial<VerzegeldConceptPakket>;
    return {
      bestandId,
      basisSha256: str(p.basisSha256, 64),
      inhoudTekst: typeof p.inhoudTekst === 'string' ? p.inhoudTekst : '',
      ...(typeof p.dataBase64 === 'string' && p.dataBase64 ? { data: p.dataBase64 } : {}),
      metadata: p.metadata && typeof p.metadata === 'object' ? p.metadata : {},
      bijgewerktOp: str(p.bijgewerktOp, 64) || isoOfNu(rij.bijgewerkt_op),
    };
  } catch {
    return null;
  }
}

export function cloudBewerkenRoutes(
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
    const actie = str(d.actie || 'lees', 48).toLowerCase();
    const isLezen =
      actie === 'lees'
      || actie === 'editor-config'
      || actie === 'opmerkingen-lijst'
      || actie === 'zevenzip-info'
      || actie === 'raw-info'
      || actie === 'media-deel';

    const weigering = controleerCloudVerzoekRechten(auth.user, d, !isLezen);
    if (weigering) return weigering;

    const lade = ladeOf(auth.user.id);

    try {
      if (actie === 'editor-config') {
        return json({
          ok: true,
          ingebouwd: true,
          externeCdn: false,
          families: CLOUD_WERKBANK_FAMILIE_LABEL,
          limieten: {
            directLeesMaxBytes: MAX_DIRECT_LEES_BYTES,
            mediaDeelMaxBytes: MAX_MEDIA_DEEL_BYTES,
            inpakMaxBytes: MAX_INPAK_TOTAAL_BYTES,
            opmerkingMaxTekens: MAX_OPMERKING_TEKENS,
          },
        });
      }

      if ((await kluisStand(lade)) === 'gesloten') {
        return sleutelkluisGeslotenAntwoord();
      }

      if (actie === 'inpakken') {
        const idsIn = Array.isArray(d.bestandIds) ? d.bestandIds.map((x) => str(x, 200)).filter(Boolean) : [];
        if (idsIn.length < 1 || idsIn.length > 200) return error('INPAK_SELECTIE_ONGELDIG', 400);

        const doelMapId = d.doelMapId === null || d.doelMapId === '' || d.doelMapId === undefined ? null : str(d.doelMapId, 200);
        if (doelMapId) {
          const [mapRauw] = await db.get<Record<string, any>>('cloud_mappen_v1', [doelMapId]);
          if (!mapRauw || !hoortBij(mapRauw as any, lade)) return error('MAP_ONBEKEND', 404);
        }

        // Перевіряємо кожен вибраний файл: жодних чужих файлів і жодних видалених у кошик файлів (L2-036)!
        const gebruikteNamen = new Set<string>();
        const zipInhoud: Record<string, Uint8Array> = {};
        let somBytes = 0;

        for (const bId of idsIn) {
          const metaCheck = await cloudSql<{ id: string; verwijderd_op: unknown }>(
            lade,
            `SELECT id, verwijderd_op FROM app.cloud_bestanden_meta WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
            [bId, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (!metaCheck.rows[0]) {
            return error('BESTAND_ONBEKEND', 404);
          }
          if (metaCheck.rows[0].verwijderd_op !== null && metaCheck.rows[0].verwijderd_op !== undefined) {
            return error('BESTAND_IN_PRULLENBAK', 409);
          }

          const gelezen = await leesLadeBestandVoorDelen(lade, bId);
          if (!gelezen) return error('BESTAND_ONBEKEND', 404);
          somBytes += gelezen.data.length;
          if (somBytes > MAX_INPAK_TOTAAL_BYTES) return error('TE_GROOT', 413);

          const basisNaam = gelezen.bestand.naam.replace(/[/\\]+/g, '_').trim() || `bestand-${bId}`;
          let naamInZip = basisNaam;
          let volgnr = 2;
          while (gebruikteNamen.has(naamInZip.toLowerCase())) {
            const punt = basisNaam.lastIndexOf('.');
            naamInZip = punt > 0 ? `${basisNaam.slice(0, punt)} (${volgnr})${basisNaam.slice(punt)}` : `${basisNaam} (${volgnr})`;
            volgnr += 1;
          }
          gebruikteNamen.add(naamInZip.toLowerCase());
          zipInhoud[naamInZip] = new Uint8Array(gelezen.data);
        }

        let archiefNaam = str(d.naam, 200) || `пакет-${new Date().toISOString().slice(0, 10)}.zip`;
        if (!archiefNaam.toLowerCase().endsWith('.zip')) archiefNaam = `${archiefNaam}.zip`;

        const zipBytes = Buffer.from(zipSync(zipInhoud, { level: 6 }));
        const nieuwRecord = await schrijfBestandBufferInLade(
          lade,
          auth.user.id,
          archiefNaam,
          'application/zip',
          zipBytes,
          doelMapId,
          undefined,
          'archief',
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.archief.ingepakt',
          categorie: 'bestand',
          doelSoort: 'bestand',
          doelId: String(nieuwRecord.id),
          doelNaam: archiefNaam,
          details: { aantalBestanden: idsIn.length, bytes: zipBytes.length },
          naarBeheerJournaal: true,
        });

        const metaUit = await leesLadeBestandVoorDelen(lade, String(nieuwRecord.id), { enkelMeta: true });
        return json({
          ok: true,
          id: String(nieuwRecord.id),
          bestand: metaUit?.bestand || { id: String(nieuwRecord.id), naam: archiefNaam, bytes: zipBytes.length },
        });
      }

      const doelSoort = str(d.doelSoort, 24) === 'zaak' ? 'zaak' : 'bestand';
      const bestandId = str(d.bestandId || d.id || d.doelId, 200);
      if (!bestandId) return error('BESTAND_ONBEKEND', 400);

      if (actie === 'opmerkingen-lijst' || actie === 'opmerking-bewaar' || actie === 'opmerking-oplossen' || actie === 'opmerking-verwijder') {
        if (doelSoort === 'bestand') {
          const bCheck = await leesLadeBestandVoorDelen(lade, bestandId, { enkelMeta: true });
          if (!bCheck) return error('BESTAND_ONBEKEND', 404);
        } else {
          if (!UUID_RE.test(bestandId)) return error('ZAAK_ONBEKEND', 404);
          const zCheck = await cloudSql(
            lade,
            `SELECT id FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
            [bestandId, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (!zCheck.rows[0]) return error('ZAAK_ONBEKEND', 404);
        }

        if (actie === 'opmerkingen-lijst') {
          const res = await cloudSql<Record<string, any>>(
            lade,
            `SELECT * FROM app.cloud_opmerkingen
              WHERE user_id = $1 AND ruimte = $2 AND doel_soort = $3 AND doel_id = $4
              ORDER BY aangemaakt_op ASC`,
            [lade.userId, lade.ruimte, doelSoort, bestandId],
            { lezen: true },
          );
          const opmerkingen: CloudOpmerking[] = [];
          for (const r of res.rows) {
            const opmId = String(r.id);
            const tekst = await ontzegelCloudVeld(lade, 'cloud_opmerkingen', str(r.verzegeld_tekst, 32_768), opmId, 'tekst');
            opmerkingen.push({
              id: opmId,
              bestandId,
              auteurNaam: str(r.auteur_naam, 160) || 'Власник',
              tekst,
              anker: (r.anker && typeof r.anker === 'object' ? r.anker : { soort: 'algemeen' }) as CloudOpmerkingAnker,
              opgelostOp: r.opgelost_op ? isoOfNu(r.opgelost_op) : null,
              aangemaaktOp: isoOfNu(r.aangemaakt_op),
              bijgewerktOp: isoOfNu(r.bijgewerkt_op),
            });
          }
          return json({ ok: true, opmerkingen });
        }

        if (actie === 'opmerking-bewaar') {
          const ankerVal = valideerEnNormaliseerAnker(d);
          if (!ankerVal.ok) return error(ankerVal.code, 400);

          const rauweTekst = typeof d.tekst === 'string' ? d.tekst : '';
          if (rauweTekst.trim().length === 0) return error('OPMERKING_LEEG', 400);
          if (rauweTekst.length > MAX_OPMERKING_TEKENS) return error('OPMERKING_TE_LANG', 422);

          const schoneTekst = ontsmetOpmerkingTekst(rauweTekst);
          if (schoneTekst.length === 0) return error('OPMERKING_LEEG', 400);

          const opmerkingId = UUID_RE.test(str(d.opmerkingId, 64)) ? str(d.opmerkingId, 64) : randomUUID();
          const verzegeld = await verzegelCloudVeld(lade, 'cloud_opmerkingen', schoneTekst, opmerkingId, 'tekst');
          const auteurNaam = str(auth.user.displayName || auth.user.email, 160) || 'Власник';

          const ins = await cloudSql<Record<string, any>>(
            lade,
            `INSERT INTO app.cloud_opmerkingen (
               id, user_id, ruimte, doel_soort, doel_id, anker, auteur_user_id, auteur_naam, verzegeld_tekst
             ) VALUES ($1::uuid, $2, $3, $4, $5, $6::jsonb, $2, $7, $8)
             ON CONFLICT (id) DO UPDATE SET
               anker = EXCLUDED.anker,
               verzegeld_tekst = EXCLUDED.verzegeld_tekst,
               bijgewerkt_op = now()
             RETURNING *`,
            [opmerkingId, lade.userId, lade.ruimte, doelSoort, bestandId, jsonbTekst(ankerVal.anker), auteurNaam, verzegeld],
          );
          const r = ins.rows[0];

          await noteerCloudGebeurtenis(lade, {
            actie: 'owner.cloud.opmerking.opgeslagen',
            categorie: 'bestand',
            doelSoort,
            doelId: bestandId,
            doelNaam: bestandId,
            details: { ankerSoort: ankerVal.anker.soort },
          });

          const opmerking: CloudOpmerking = {
            id: opmerkingId,
            bestandId,
            auteurNaam,
            tekst: schoneTekst,
            anker: ankerVal.anker,
            opgelostOp: r.opgelost_op ? isoOfNu(r.opgelost_op) : null,
            aangemaaktOp: isoOfNu(r.aangemaakt_op),
            bijgewerktOp: isoOfNu(r.bijgewerkt_op),
          };
          return json({ ok: true, id: opmerkingId, opmerking });
        }

        if (actie === 'opmerking-oplossen') {
          const opmId = str(d.opmerkingId || d.id, 64);
          if (!UUID_RE.test(opmId)) return error('OPMERKING_ONBEKEND', 400);
          const opgelost = d.opgelost !== false;
          const upd = await cloudSql<Record<string, any>>(
            lade,
            `UPDATE app.cloud_opmerkingen
                SET opgelost = $5,
                    opgelost_op = CASE WHEN $5::boolean THEN now() ELSE NULL END,
                    bijgewerkt_op = now()
              WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 AND doel_id = $4
              RETURNING *`,
            [opmId, lade.userId, lade.ruimte, bestandId, opgelost],
          );
          if (!upd.rows[0]) return error('OPMERKING_ONBEKEND', 404);
          await noteerCloudGebeurtenis(lade, {
            actie: 'owner.cloud.opmerking.opgelost',
            categorie: 'bestand',
            doelSoort,
            doelId: bestandId,
            details: { opgelost },
          });
          return json({ ok: true, id: opmId, opgelost });
        }

        if (actie === 'opmerking-verwijder') {
          const opmId = str(d.opmerkingId || d.id, 64);
          if (!UUID_RE.test(opmId)) return error('OPMERKING_ONBEKEND', 400);
          await cloudSql(
            lade,
            `DELETE FROM app.cloud_opmerkingen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 AND doel_id = $4`,
            [opmId, lade.userId, lade.ruimte, bestandId],
          );
          await noteerCloudGebeurtenis(lade, {
            actie: 'owner.cloud.opmerking.verwijderd',
            categorie: 'bestand',
            doelSoort,
            doelId: bestandId,
          });
          return json({ ok: true, verwijderd: opmId });
        }
      }

      const metaInfo = await leesLadeBestandVoorDelen(lade, bestandId, { enkelMeta: true });
      if (!metaInfo) return error('BESTAND_ONBEKEND', 404);
      const { bestand, totaalBytes } = metaInfo;

      if (actie === 'lees') {
        const familie = cloudWerkbankFamilie(bestand.naam, bestand.mime);
        const concept = await leesConceptVoorBestand(lade, bestandId);
        if (totaalBytes > MAX_DIRECT_LEES_BYTES) {
          return json({
            ok: true,
            bestand,
            sha256: bestand.sha256,
            familie,
            alleenStroom: true,
            concept,
          });
        }
        const gelezen = await leesLadeBestandVoorDelen(lade, bestandId);
        if (!gelezen) return error('BESTAND_ONBEKEND', 404);
        const isTekst =
          familie === 'tekst'
          || familie === 'code'
          || bestand.mime.startsWith('text/')
          || bestand.mime === 'application/json'
          || bestand.mime === 'application/xml';
        return json({
          ok: true,
          bestand: gelezen.bestand,
          sha256: gelezen.bestand.sha256,
          familie,
          alleenStroom: false,
          data: gelezen.data.toString('base64'),
          ...(isTekst ? { tekst: gelezen.data.toString('utf8') } : {}),
          concept,
        });
      }

      if (actie === 'concept-bewaar') {
        const basisSha256 = str(d.basisSha256, 64) || bestand.sha256;
        const inhoudTekst = typeof d.inhoudTekst === 'string' ? d.inhoudTekst.slice(0, 4 * 1024 * 1024) : '';
        const dataBase64 = typeof d.data === 'string' ? d.data.slice(0, 12 * 1024 * 1024) : '';
        const conceptBytes = dataBase64 ? Buffer.byteLength(dataBase64, 'base64') : Buffer.byteLength(inhoudTekst, 'utf8');
        const conceptSha = createHash('sha256')
          .update(dataBase64 ? Buffer.from(dataBase64, 'base64') : Buffer.from(inhoudTekst, 'utf8'))
          .digest('hex');

        const nuIso = new Date().toISOString();
        const pakket: VerzegeldConceptPakket = {
          basisSha256,
          inhoudTekst,
          dataBase64,
          metadata: d.metadata && typeof d.metadata === 'object' && !Array.isArray(d.metadata) ? (d.metadata as Record<string, unknown>) : {},
          bijgewerktOp: nuIso,
        };
        const verzegeldConcept = await verzegelCloudVeld(lade, 'cloud_versies', JSON.stringify(pakket), bestandId, 'concept');

        await cloudSql(
          lade,
          `INSERT INTO app.cloud_versies (
             bestand_id, user_id, ruimte, volgnr, is_concept, bytes, sha256, mime, reden, verzegeld_concept
           ) VALUES ($1, $2, $3, 0, true, $4, $5, $6, 'concept', $7)
           ON CONFLICT (bestand_id) WHERE is_concept = true DO UPDATE SET
             bytes = EXCLUDED.bytes,
             sha256 = EXCLUDED.sha256,
             mime = EXCLUDED.mime,
             verzegeld_concept = EXCLUDED.verzegeld_concept,
             bijgewerkt_op = now()`,
          [bestandId, lade.userId, lade.ruimte, conceptBytes, conceptSha, bestand.mime, verzegeldConcept],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.bestand.concept.opgeslagen',
          categorie: 'bestand',
          doelSoort: 'bestand',
          doelId: bestandId,
          doelNaam: bestand.naam,
          details: { bytes: conceptBytes },
        });

        return json({
          ok: true,
          concept: {
            bestandId,
            basisSha256,
            inhoudTekst,
            metadata: pakket.metadata,
            bijgewerktOp: nuIso,
          },
        });
      }

      if (actie === 'concept-verwerp') {
        await cloudSql(
          lade,
          `DELETE FROM app.cloud_versies WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 AND is_concept = true`,
          [lade.userId, lade.ruimte, bestandId],
        );
        return json({ ok: true, bestandId });
      }

      if (actie === 'opslaan') {
        const verwachteSha = str(d.verwachteSha256, 64).toLowerCase();
        const huidigeSha = str(bestand.sha256, 64).toLowerCase();
        if (verwachteSha && huidigeSha && verwachteSha !== huidigeSha) {
          return error('VERSIE_CONFLICT', 409);
        }

        let nieuwBuf: Buffer;
        if (typeof d.data === 'string' && d.data.length > 0) {
          nieuwBuf = Buffer.from(d.data, 'base64');
        } else if (typeof d.inhoudTekst === 'string') {
          nieuwBuf = Buffer.from(d.inhoudTekst, 'utf8');
        } else {
          return error('INHOUD_VEREIST', 400);
        }

        const nieuweNaam = str(d.naam, 240) || bestand.naam;
        const geschreven = await schrijfBestandBufferInLade(
          lade,
          auth.user.id,
          nieuweNaam,
          str(d.mime, 160) || bestand.mime,
          nieuwBuf,
          bestand.mapId ?? null,
          undefined,
          'bewerkt',
          bestandId,
        );

        // Очищаємо чернетку автозбереження та оновлюємо розпізнані реквізити для фасетного пошуку
        await cloudSql(
          lade,
          `DELETE FROM app.cloud_versies WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 AND is_concept = true`,
          [lade.userId, lade.ruimte, bestandId],
        );
        await analyseerCloudBestand(lade, bestandId).catch(() => null);

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.bestand.bewerkt',
          categorie: 'bestand',
          doelSoort: 'bestand',
          doelId: bestandId,
          doelNaam: nieuweNaam,
          details: { bytes: nieuwBuf.length },
          naarBeheerJournaal: true,
        });

        const naOpslaan = await leesLadeBestandVoorDelen(lade, bestandId, { enkelMeta: true });
        const nieuweSha = str((geschreven as Record<string, unknown>).sha256, 64) || naOpslaan?.bestand.sha256 || '';
        return json({
          ok: true,
          id: bestandId,
          sha256: nieuweSha,
          bestand: naOpslaan?.bestand || { ...bestand, naam: nieuweNaam, bytes: nieuwBuf.length, sha256: nieuweSha },
        });
      }

      if (actie === 'zevenzip-info') {
        let kopBuf: Buffer = Buffer.alloc(0);
        if (totaalBytes > 0) {
          const deel = await leesLadeBestandVoorDelen(lade, bestandId, { offset: 0, lengte: Math.min(64, totaalBytes) });
          if (deel) kopBuf = deel.data;
        }
        const geldigeSignatuur =
          kopBuf.length >= 8
          && kopBuf.subarray(0, 6).equals(ZEVENZIP_MAGIE)
          && kopBuf[6] === 0x00
          && kopBuf[7] <= 0x0a;
        const versie = geldigeSignatuur ? `${kopBuf[6]}.${kopBuf[7]}` : '';

        return json({
          ok: true,
          bestandId,
          naam: bestand.naam,
          bytes: totaalBytes,
          geldigeSignatuur,
          herkend: geldigeSignatuur,
          versie,
          uitleg: {
            uk: geldigeSignatuur
              ? `Підтверджено справжній архів формату 7z (версія заголовка ${versie}). Ви можете безпечно завантажити його або переглянути картку походження.`
              : 'Файл не містить дійсної сигнатури заголовка архіву 7z.',
            nl: geldigeSignatuur
              ? `Geldig 7z-archief bevestigd (kopversie ${versie}). U kunt het bestand veilig downloaden of de herkomstkaart bekijken.`
              : 'Het bestand bevat geen geldige 7z-archiefsignatuur.',
          },
        });
      }

      if (actie === 'raw-info') {
        if (totaalBytes < 16) return error('RAW_TE_KORT', 422);
        const deel = await leesLadeBestandVoorDelen(lade, bestandId, {
          offset: 0,
          lengte: Math.min(totaalBytes, MAX_RAW_KOP_BYTES),
        });
        if (!deel) return error('BESTAND_ONBEKEND', 404);

        const raw = ontleedVeiligRawTiff(deel.data);
        if (!raw.ok) {
          return error(raw.foutCode, 422);
        }

        return json({
          ok: true,
          bestandId,
          naam: bestand.naam,
          bytes: totaalBytes,
          exif: {
            make: raw.make,
            model: raw.model,
            camera: raw.camera,
            breedte: raw.breedte,
            hoogte: raw.hoogte,
            width: raw.width,
            height: raw.height,
            iso: raw.iso,
            orientatie: raw.orientatie,
          },
          voorbeeldJpeg: raw.voorbeeldJpeg,
          heeftVoorbeeld: raw.voorbeeldJpeg.length > 0,
        });
      }

      if (actie === 'media-deel') {
        const offset = Number(d.offset);
        const lengte = Number(d.lengte);

        if (!Number.isInteger(offset) || offset < 0 || (totaalBytes === 0 ? offset > 0 : offset >= totaalBytes)) {
          return error('OFFSET_BUITEN_BEREIK', 416);
        }
        if (!Number.isInteger(lengte) || lengte < 1 || lengte > MAX_MEDIA_DEEL_BYTES) {
          return error('LENGTE_BUITEN_BEREIK', 416);
        }

        if (totaalBytes === 0) {
          return json({
            ok: true,
            id: bestandId,
            bestandId,
            offset: 0,
            lengte: 0,
            totaalBytes: 0,
            mime: bestand.mime,
            data: '',
          });
        }

        const werkelijkeLengte = Math.min(lengte, totaalBytes - offset);
        const deel = await leesLadeBestandVoorDelen(lade, bestandId, { offset, lengte: werkelijkeLengte });
        if (!deel) return error('OFFSET_BUITEN_BEREIK', 416);

        return json({
          ok: true,
          id: bestandId,
          bestandId,
          offset,
          lengte: deel.data.length,
          totaalBytes: deel.totaalBytes,
          mime: deel.bestand.mime,
          data: deel.data.toString('base64'),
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
      return vnextFoutAntwoord('cloud-bewerken', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/bewerken': [handler],
  };
}
