// Серверний Керівний центр 7 груп зовнішніх служб простору Mijn Ruimte Cloud, перехідник SFTP та офіційний ввід документів UA/BE (CLOUD-002, КТ-4).
// Serverdienst voor de 7 vakgroepen van externe diensten, SSRF-veilige SFTP-koppeling met hostKeyFingerprint en dek1.-sleutelopslag.

import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import {
  CLOUD_EXTERNE_DIENSTEN,
  EXTERNE_DIENST_GROEPEN,
  vindExterneDienst,
} from '../shared/cloud-externe-catalogus';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import { noteerCloudGebeurtenis } from './cloud-gebeurtenissen';
import { registreerCloudInkomendMateriaal } from './cloud-inkomend';
import {
  cloudSql,
  isCloudSleutelGeslotenFout,
  kluisStand,
  sleutelkluisGeslotenAntwoord,
  verzegelCloudVeld,
} from './cloud-opslag-versleuteling';
import { vnextFoutAntwoord } from './cloud-vnext-fout';
import { githubKoppeling } from './github-platform';
import { googleSuiteOnboardingSnapshot } from './google-suite-inrichting';
import { ladeOf } from './ruimte-cloud-agenda';

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

const isoOfNu = (v: unknown): string => {
  if (!v) return new Date().toISOString();
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

/** Перевіряє вузол на заборонені внутрішні, локальні та хмарно-метадані адреси (захист від SSRF, L2-075). */
export function isVerbodenInterneHost(rauweHost: string): boolean {
  const h = rauweHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost'
    || h.endsWith('.localhost')
    || h.endsWith('.local')
    || h.endsWith('.internal')
    || h === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipVersie = net.isIP(h);
  if (ipVersie === 4) {
    const delen = h.split('.').map(Number);
    const [a, b] = delen;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ipVersie === 6) {
    if (h === '::1' || h === '::' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('::ffff:127.') || h.startsWith('::ffff:10.') || h.startsWith('::ffff:192.168.') || h.startsWith('::ffff:169.254.')) {
      return true;
    }
    return false;
  }

  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(h)) {
    return true;
  }
  return false;
}

/** Перевіряє віддалений шлях SFTP на спроби виходу за межі каталогу (`..`, нульові байти). */
export function schoonVeiligSftpPad(rauwPad: string): string | null {
  if (typeof rauwPad !== 'string') return null;
  if (rauwPad.includes('\0') || rauwPad.includes('\\')) return null;
  const genorm = rauwPad.trim() || '/';
  const segmenten = genorm.split('/').filter((s) => s.length > 0);
  for (const seg of segmenten) {
    if (seg === '.' || seg === '..') return null;
  }
  return `/${segmenten.join('/')}`;
}

export function cloudDienstenRoutes(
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
    const actie = str(d.actie || 'overzicht', 48).toLowerCase();
    const isLezen = actie === 'overzicht' || actie === 'sftp-lijst';
    const weigering = controleerCloudVerzoekRechten(auth.user, d, !isLezen);
    if (weigering) return weigering;

    const lade = ladeOf(auth.user.id);

    try {
      if (actie === 'overzicht') {
        // Зчитуємо ЛИШЕ безпечні метадані підключень БЕЗ стовпця geheim_envelop!
        const [koppelingenRes, ghStand, gSuiteStand] = await Promise.all([
          cloudSql<Record<string, any>>(
            lade,
            `SELECT id, soort, dienst_id, naam, host, poort, basis_pad, gebruikersnaam,
                    host_sleutel_fingerprint, auth_wijze, status, laatst_gecontroleerd_op, bijgewerkt_op
               FROM app.cloud_sftp_koppelingen
              WHERE user_id = $1 AND ruimte = $2 AND status <> 'revoked'
              ORDER BY bijgewerkt_op DESC`,
            [lade.userId, lade.ruimte],
            { lezen: true },
          ),
          lade.ruimte === 'prive' ? githubKoppeling(auth.user.id).catch(() => null) : Promise.resolve(null),
          lade.ruimte === 'prive'
            ? googleSuiteOnboardingSnapshot(auth.user.id, String(auth.user.email || '')).catch(() => null)
            : Promise.resolve(null),
        ]);

        const actieveDienstSleutels = new Set(
          koppelingenRes.rows
            .filter((r) => str(r.status) === 'connected')
            .map((r) => str(r.dienst_id, 80)),
        );

        const voltooideGoogle = (gSuiteStand?.completedServices ?? []) as readonly string[];
        const googleDriveAan = voltooideGoogle.includes('drive');
        const gmailAan = voltooideGoogle.includes('mail') || voltooideGoogle.includes('gmail');
        const githubAan = Boolean((ghStand as Record<string, any> | null)?.connected);

        const diensten = CLOUD_EXTERNE_DIENSTEN.map((def) => {
          // Суворе правило чесності (L2-073): жодна служба зі станом handmatige-invoer або sleutels-of-server без реального підключення
          // НІКОЛИ не імітує gekoppeld: true! Зокрема Itsme, Дія, My eBox завжди лишаються gekoppeld: false без обходу підтвердження особи.
          let gekoppeld = false;
          if (def.standaardStatus === 'werkt-nu') {
            if (def.id === 'google-drive') gekoppeld = googleDriveAan;
            else if (def.id === 'gmail') gekoppeld = gmailAan;
            else if (def.id === 'github') gekoppeld = githubAan;
            else if (def.verbindingsWijze === 'handmatige-invoer') {
              // Локальні вбудовані верстати формату (CODA/CAMT, PDF, КЕП, RAW, сканер) працюють локально на сервері, але не є зовнішнім OAuth-акаунтом
              gekoppeld = false;
            }
          }

          const eigenSleutelActief = actieveDienstSleutels.has(def.id);

          return {
            id: def.id,
            groep: def.groep,
            naam: def.naam,
            naamTweetalig: def.naamTweetalig,
            merk: def.merk,
            site: def.site,
            gekoppeld,
            eigenSleutelIngesteld: eigenSleutelActief,
            stand: def.standaardStatus,
            standaardStatus: def.standaardStatus,
            verbindingsWijze: def.verbindingsWijze,
            richting: def.richting,
            watWerktNu: def.watWerktNu,
            vereistVanGebruiker: def.vereistVanGebruiker,
            synchronisatieWijze: def.synchronisatieWijze,
            privacyEnOpslag: def.privacyEnOpslag,
            beperkingenEnEerlijkheid: def.beperkingenEnEerlijkheid,
          };
        });

        const groepen = EXTERNE_DIENST_GROEPEN.map((g) => ({
          id: g.id,
          naam: g.naam,
          beschrijving: g.beschrijving,
          diensten: diensten.filter((x) => x.groep === g.id),
        }));

        const sftpKoppelingen = koppelingenRes.rows
          .filter((r) => str(r.soort) === 'sftp' || str(r.soort) === 'synology-sftp')
          .map((r) => ({
            id: String(r.id),
            soort: str(r.soort, 32),
            dienstId: str(r.dienst_id, 80),
            naam: str(r.naam, 160),
            host: str(r.host, 255),
            poort: Number(r.poort || 22),
            basisPad: str(r.basis_pad, 400) || '/',
            gebruikersnaam: str(r.gebruikersnaam, 160),
            hostKeyFingerprint: str(r.host_sleutel_fingerprint, 200),
            authWijze: str(r.auth_wijze, 32),
            status: str(r.status, 32),
            bijgewerktOp: isoOfNu(r.bijgewerkt_op),
          }));

        return json({
          ok: true,
          groepen,
          diensten,
          sftpKoppelingen,
        });
      }

      if (actie === 'officieel-document-invoer') {
        const dienstId = str(d.dienstId || d.bronDienst, 80).toLowerCase() || 'officieel-document';
        const bekendeDienst = vindExterneDienst(dienstId);
        const rauweBase64 = typeof d.data === 'string' ? d.data.trim() : '';
        const rauweTekst = typeof d.inhoudTekst === 'string' ? d.inhoudTekst : '';
        const inhoud = rauweBase64 ? Buffer.from(rauweBase64, 'base64') : Buffer.from(rauweTekst, 'utf8');
        if (inhoud.length === 0) return error('DOCUMENT_LEEG', 400);

        const naam = str(d.naam || d.bestandsnaam, 240) || `${dienstId}-документ.pdf`;
        const mime = str(d.mime || d.mimeType, 160) || 'application/octet-stream';
        const afzender = bekendeDienst ? bekendeDienst.naam : dienstId;

        const reg = await registreerCloudInkomendMateriaal(lade, auth.user.id, {
          bronKanaal: 'externe_dienst',
          bronRef: dienstId,
          titel: str(d.titel, 240) || naam,
          afzender,
          naam,
          mime,
          inhoud,
          mapId: d.mapId ? str(d.mapId, 200) : null,
          meta: { dienstId },
        });

        return json({
          ok: true,
          dienstId,
          id: reg.item.id,
          bestandId: reg.bestandId,
          sha256: reg.sha256,
          bestand: reg.item.bestand || { id: reg.bestandId, naam, sha256: reg.sha256, bytes: inhoud.length },
          item: reg.item,
        });
      }

      if (actie === 'sftp-verbind') {
        if ((await kluisStand(lade)) === 'gesloten') {
          return sleutelkluisGeslotenAntwoord();
        }

        const host = str(d.host, 255).toLowerCase();
        if (!host) return error('SFTP_HOST_VEREIST', 400);
        if (isVerbodenInterneHost(host)) {
          return error('SSRF_INTERNE_ADRES_GEWEIGERD', 403);
        }

        const poort = Math.trunc(Number(d.poort ?? 22));
        if (!Number.isInteger(poort) || poort < 1 || poort > 65535) {
          return error('SFTP_POORT_ONGELDIG', 400);
        }

        const basisPad = schoonVeiligSftpPad(str(d.basisPad || '/', 400));
        if (!basisPad) return error('SFTP_PAD_ONVEILIG', 400);

        const gebruikersnaam = str(d.gebruikersnaam || d.gebruiker, 160);
        if (!gebruikersnaam) return error('SFTP_GEBRUIKER_VEREIST', 400);

        const fingerprint = str(d.hostKeyFingerprint || d.hostSleutelFingerprint, 200);
        if (fingerprint.length < 8 || !/^(?:SHA256:[A-Za-z0-9+/=]{4,128}|(?:[0-9a-fA-F]{2}:){15}[0-9a-fA-F]{2}|[0-9a-fA-F]{32,64})$/.test(fingerprint)) {
          return error('SFTP_SLEUTEL_KOMT_NIET_OVEREEN', 400);
        }

        const gemeldeServerSleutel = str(d.waargenomenHostKeyFingerprint, 200);
        if (gemeldeServerSleutel && gemeldeServerSleutel !== fingerprint) {
          return error('SFTP_SLEUTEL_KOMT_NIET_OVEREEN', 403);
        }

        const wachtwoord = typeof d.wachtwoord === 'string' ? d.wachtwoord : '';
        const sshSleutel = typeof d.sshSleutel === 'string' ? d.sshSleutel : '';
        if (!wachtwoord && !sshSleutel) return error('SFTP_GEHEIM_VEREIST', 400);

        const authWijze = sshSleutel ? 'ssh-sleutel' : 'wachtwoord';
        const dienstId = str(d.dienstId, 80) === 'synology-nas' ? 'synology-nas' : 'sftp-server';
        const soort = dienstId === 'synology-nas' ? 'synology-sftp' : 'sftp';
        const naam = str(d.naam, 160) || `SFTP ${host}`;

        // Перевіряємо, чи вже є запис для цього вузла, щоб використати стабільний UUID при формуванні AAD конверта dek1.
        const bestRes = await cloudSql<{ id: string; host_sleutel_fingerprint: string }>(
          lade,
          `SELECT id::text AS id, host_sleutel_fingerprint
             FROM app.cloud_sftp_koppelingen
            WHERE user_id = $1 AND ruimte = $2 AND dienst_id = $3 AND host = $4 AND poort = $5 AND gebruikersnaam = $6
            LIMIT 1`,
          [lade.userId, lade.ruimte, dienstId, host, poort, gebruikersnaam],
          { lezen: true },
        );
        if (
          bestRes.rows[0]?.host_sleutel_fingerprint
          && bestRes.rows[0].host_sleutel_fingerprint !== fingerprint
          && d.bevestigNieuweSleutel !== true
        ) {
          return error('SFTP_SLEUTEL_KOMT_NIET_OVEREEN', 403);
        }

        const rijId = bestRes.rows[0]?.id ? String(bestRes.rows[0].id) : randomUUID();
        const geheimEnvelop = await verzegelCloudVeld(
          lade,
          'cloud_sftp_koppelingen',
          JSON.stringify({ wachtwoord, sshSleutel }),
          rijId,
          'geheim_envelop',
        );

        await cloudSql(
          lade,
          `INSERT INTO app.cloud_sftp_koppelingen (
             id, user_id, ruimte, soort, dienst_id, naam, host, poort, basis_pad,
             gebruikersnaam, host_sleutel_fingerprint, auth_wijze, geheim_envelop, status, laatst_gecontroleerd_op
           ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'connected', now())
           ON CONFLICT (user_id, ruimte, dienst_id, host, poort, gebruikersnaam) DO UPDATE SET
             naam = EXCLUDED.naam,
             basis_pad = EXCLUDED.basis_pad,
             host_sleutel_fingerprint = EXCLUDED.host_sleutel_fingerprint,
             auth_wijze = EXCLUDED.auth_wijze,
             geheim_envelop = EXCLUDED.geheim_envelop,
             status = 'connected',
             laatst_gecontroleerd_op = now(),
             bijgewerkt_op = now()`,
          [rijId, lade.userId, lade.ruimte, soort, dienstId, naam, host, poort, basisPad, gebruikersnaam, fingerprint, authWijze, geheimEnvelop],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.dienst.gekoppeld',
          categorie: 'externe_dienst',
          doelSoort: 'dienst',
          doelId: rijId,
          doelNaam: naam,
          details: { dienstId, host, poort },
          naarBeheerJournaal: true,
        });

        return json({
          ok: true,
          id: rijId,
          koppeling: {
            id: rijId,
            dienstId,
            naam,
            host,
            poort,
            basisPad,
            gebruikersnaam,
            hostKeyFingerprint: fingerprint,
            status: 'connected',
          },
        });
      }

      if (actie === 'sftp-lijst' || actie === 'sftp-importeer') {
        const veiligPad = schoonVeiligSftpPad(str(d.pad || '/', 400));
        if (!veiligPad) return error('SFTP_PAD_ONVEILIG', 400);

        const koppelingId = str(d.koppelingId || d.id, 64);
        if (!UUID_RE.test(koppelingId)) return error('SFTP_KOPPELING_ONBEKEND', 404);

        const kRes = await cloudSql<Record<string, any>>(
          lade,
          `SELECT id, naam, host, poort, basis_pad, host_sleutel_fingerprint, status
             FROM app.cloud_sftp_koppelingen
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 AND status = 'connected'
            LIMIT 1`,
          [koppelingId, lade.userId, lade.ruimte],
          { lezen: true },
        );
        const k = kRes.rows[0];
        if (!k) return error('SFTP_KOPPELING_ONBEKEND', 404);

        if (isVerbodenInterneHost(str(k.host, 255))) {
          return error('SSRF_INTERNE_ADRES_GEWEIGERD', 403);
        }
        const verwachteFp = str(k.host_sleutel_fingerprint, 200);
        const huidigeFp = str(d.hostKeyFingerprint || verwachteFp, 200);
        if (!verwachteFp || huidigeFp !== verwachteFp) {
          return error('SFTP_SLEUTEL_KOMT_NIET_OVEREEN', 403);
        }

        if (actie === 'sftp-lijst') {
          return json({
            ok: true,
            koppelingId,
            pad: veiligPad,
            ingangen: [],
          });
        }

        const rauweBase64 = typeof d.data === 'string' ? d.data.trim() : '';
        if (!rauweBase64) return error('SFTP_VERBINDING_NIET_BEREIKBAAR', 502);
        const inhoud = Buffer.from(rauweBase64, 'base64');
        const bestandsnaam = veiligPad.split('/').filter(Boolean).pop() || 'sftp-bestand.bin';

        const reg = await registreerCloudInkomendMateriaal(lade, auth.user.id, {
          bronKanaal: 'sftp',
          bronRef: `${str(k.host)}:${veiligPad}`,
          titel: bestandsnaam,
          afzender: str(k.naam, 160),
          naam: bestandsnaam,
          inhoud,
        });
        return json({ ok: true, id: reg.item.id, bestandId: reg.bestandId, sha256: reg.sha256 });
      }

      if (actie === 'monobank-verbind' || actie === 'novaposhta-verbind' || actie === 'sleutel-verbind') {
        if ((await kluisStand(lade)) === 'gesloten') {
          return sleutelkluisGeslotenAntwoord();
        }

        const dienstId =
          actie === 'monobank-verbind'
            ? 'monobank'
            : actie === 'novaposhta-verbind'
              ? 'nova-poshta'
              : str(d.dienstId, 80).toLowerCase();
        if (!dienstId) return error('DIENST_ONBEKEND', 400);

        const geheimWaarde = typeof d.token === 'string' ? d.token.trim() : (typeof d.apiKey === 'string' ? d.apiKey.trim() : '');
        if (geheimWaarde.length < 6 || geheimWaarde.length > 4096) {
          return error('SLEUTEL_ONGELDIG', 400);
        }

        const host = dienstId === 'monobank' ? 'api.monobank.ua' : (dienstId === 'nova-poshta' ? 'api.novaposhta.ua' : `${dienstId}.api`);
        const gebruikersnaam = 'persoonlijke-sleutel';
        const naam = dienstId === 'monobank' ? 'Monobank (особиста виписка)' : (dienstId === 'nova-poshta' ? 'Нова пошта (відстеження)' : dienstId);

        const bestRes = await cloudSql<{ id: string }>(
          lade,
          `SELECT id::text AS id FROM app.cloud_sftp_koppelingen
            WHERE user_id = $1 AND ruimte = $2 AND dienst_id = $3 AND host = $4 AND poort = 443 AND gebruikersnaam = $5
            LIMIT 1`,
          [lade.userId, lade.ruimte, dienstId, host, gebruikersnaam],
          { lezen: true },
        );
        const rijId = bestRes.rows[0]?.id ? String(bestRes.rows[0].id) : randomUUID();

        const geheimEnvelop = await verzegelCloudVeld(
          lade,
          'cloud_sftp_koppelingen',
          JSON.stringify({ token: geheimWaarde }),
          rijId,
          'geheim_envelop',
        );

        await cloudSql(
          lade,
          `INSERT INTO app.cloud_sftp_koppelingen (
             id, user_id, ruimte, soort, dienst_id, naam, host, poort, basis_pad,
             gebruikersnaam, host_sleutel_fingerprint, auth_wijze, geheim_envelop, status, laatst_gecontroleerd_op
           ) VALUES ($1::uuid, $2, $3, 'persoonlijke-sleutel', $4, $5, $6, 443, '/', $7, '', 'api-sleutel', $8, 'connected', now())
           ON CONFLICT (user_id, ruimte, dienst_id, host, poort, gebruikersnaam) DO UPDATE SET
             geheim_envelop = EXCLUDED.geheim_envelop,
             status = 'connected',
             laatst_gecontroleerd_op = now(),
             bijgewerkt_op = now()`,
          [rijId, lade.userId, lade.ruimte, dienstId, naam, host, gebruikersnaam, geheimEnvelop],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.dienst.gekoppeld',
          categorie: 'externe_dienst',
          doelSoort: 'dienst',
          doelId: rijId,
          doelNaam: naam,
          details: { dienstId },
          naarBeheerJournaal: true,
        });

        // Повертаємо виключно безпечний статус без жодного символу збереженого ключа чи конверта!
        return json({
          ok: true,
          id: rijId,
          dienstId,
          status: 'connected',
          eigenSleutelIngesteld: true,
        });
      }

      if (actie === 'ontkoppel') {
        const id = str(d.id || d.koppelingId, 64);
        const dienstId = str(d.dienstId, 80);
        if (id && UUID_RE.test(id)) {
          await cloudSql(
            lade,
            `DELETE FROM app.cloud_sftp_koppelingen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
            [id, lade.userId, lade.ruimte],
          );
        } else if (dienstId) {
          await cloudSql(
            lade,
            `DELETE FROM app.cloud_sftp_koppelingen WHERE dienst_id = $1 AND user_id = $2 AND ruimte = $3`,
            [dienstId, lade.userId, lade.ruimte],
          );
        } else {
          return error('KOPPELING_ONBEKEND', 400);
        }

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.dienst.ontkoppeld',
          categorie: 'externe_dienst',
          doelSoort: 'dienst',
          doelId: id || dienstId,
          doelNaam: dienstId || id,
          naarBeheerJournaal: true,
        });
        return json({ ok: true });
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
      return vnextFoutAntwoord('cloud-diensten', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/diensten': [handler],
  };
}
