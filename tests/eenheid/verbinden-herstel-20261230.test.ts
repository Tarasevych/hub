// Модульне випробування усунення вад №1, №2, №3, №4, №5, №6, №8, №9, №10 та №11а служби «Connect для родини» (CONNECT-001, 30.12.2026):
//   - Вади №1, №2, №3: суворі політики RLS у migrations/0394_connect_familie_v1.sql без обходу current_user, роздільні SELECT/INSERT/UPDATE/DELETE,
//     тригери захисту ролей і стелі пулу та спільна видимість оренд connect_knooppunt_leases для чинного operator і gastheer родини.
//   - Вада №4: безумовна дія стоп-воріт (RECOVERY_GATE_OPEN, RISK_OWNER_REQUIRED) і вимкнених шаблонів (SJABLOON_UITGESCHAKELD) для всіх ролей.
//   - Вада №5: відсутність подвійного списання між орендами (lease / afstemmen) та інтервалами (/gebruik/interval) у будь-якому порядку, плюс 409 QUOTA_OVERSCHREDEN.
//   - Вада №6: глобальна ізоляція slot_poort між родинами, прив’язка слота mtg до toegangId через локальний TCP-сокет Node.js (без mtg.exe) і 503 MTG_NIET_BESCHIKBAAR з очищенням рядка в БД.
//   - Вада №8: обов’язковий 64-символьний шістнадцятковий verwachteBalansSha256 у /operator/overdracht (400 / 409 / 200).
//   - Вада №9: безпечний шлях запрошеного учасника зі станом pending через /api/verbinden/familie/aanvaarden (схвалення лише з роллю member) та вікно прийняття в оглядачі.
//   - Вада №10: блокування нових доступів і оренд під час активної паузи (409 KNOOPPUNT_GEPAUZEERD), зупинка слотів, відновлення (hervat: true) та жива синхронізація стану.
//   - Вада №11а: роздільні ролі mijnruimte_migrator, mijnruimte_system і mijnruimte_app (FORCE ROW LEVEL SECURITY) у zelf-hosten/docker-compose.zelf-hosten.yml.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { resolve } from 'node:path';
import vm from 'node:vm';
import pg from 'pg';
import {
  createVerbindenFamilieRoutes,
  type VerbindenGebruiker,
} from '../../backend/verbinden-familie';
import {
  MTG_SLOT_POORT_MAX,
  MTG_SLOT_POORT_MIN,
  leesMtgSlotStatus,
  startMtgSlot,
  stopAlleMtgSloten,
  stopMtgSlot,
  zetMtgTestRunner,
  type MtgTestSlotProces,
} from '../../backend/verbinden-mtg-koppelaar';
import { closePool } from '../../server/platform/pg';
import type { RouterContext, RouterHandler, RouterResponse } from '../../server/platform/router';
import { checker } from './hulp/nep-google';

const RU_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function zonderSqlCommentaar(sql: string): string {
  let uit = '';
  let i = 0;
  let q: string | null = null;
  while (i < sql.length) {
    const c = sql[i];
    if (q) {
      uit += c;
      if (c === q) q = null;
      i += 1;
      continue;
    }
    if (c === "'" || c === '"') {
      q = c;
      uit += c;
      i += 1;
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') {
      const nl = sql.indexOf('\n', i);
      i = nl < 0 ? sql.length : nl;
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      const einde = sql.indexOf('*/', i + 2);
      i = einde < 0 ? sql.length : einde + 2;
      continue;
    }
    uit += c;
    i += 1;
  }
  return uit;
}

type NepRij = Record<string, any>;

function maakNepConnectOpslag() {
  const users = new Map<string, { id: string; seq: number; data: Record<string, any> }>();
  let seqTeller = 1;
  const connectFamilieLeden: NepRij[] = [];
  const connectRisicosEnPoorten: NepRij[] = [];
  const connectKnooppuntPauzes: NepRij[] = [];
  const connectToegangen: NepRij[] = [];
  const connectQuotaPools: NepRij[] = [];
  const connectKnooppuntLeases: NepRij[] = [];
  const connectGebruikIntervallen: NepRij[] = [];
  const connectActieven: NepRij[] = [];
  const connectAllocaties: NepRij[] = [];

  const zetGebruiker = (u: { id: string; email: string; role: string; status: string; name?: string }) => {
    const bestaand = users.get(u.id);
    users.set(u.id, {
      id: u.id,
      seq: bestaand?.seq ?? seqTeller++,
      data: {
        ...(bestaand?.data || {}),
        email: u.email,
        role: u.role,
        status: u.status,
        name: u.name || u.email,
      },
    });
  };

  const voerSqlUit = async (rawSql: string, params: unknown[] = []): Promise<{ rows: any[]; rowCount: number }> => {
    const sql = rawSql.replace(/\s+/g, ' ').trim();
    const nuIso = new Date().toISOString();

    if (/^(BEGIN|COMMIT|ROLLBACK)\b/i.test(sql) || sql.includes('set_config(')) {
      return { rows: [], rowCount: 0 };
    }

    // --- app.records (users) ---
    if (sql.includes("SELECT data FROM app.records WHERE tbl = 'users' AND id = $1")) {
      const rec = users.get(String(params[0] || ''));
      return rec ? { rows: [{ data: { ...rec.data } }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (sql.includes("FROM app.records WHERE tbl = 'users' AND lower(COALESCE(data->>'email'")) {
      const doelEmail = String(params[0] || '').toLowerCase();
      const gevonden = [...users.values()]
        .filter((u) => String(u.data.email || '').toLowerCase() === doelEmail)
        .sort((a, b) => a.seq - b.seq);
      return { rows: gevonden.slice(0, 1).map((u) => ({ id: u.id })), rowCount: gevonden.length ? 1 : 0 };
    }
    if (sql.startsWith('UPDATE app.records SET data = data || $3::jsonb') && sql.includes("COALESCE(data->>'status', 'new') = $2")) {
      const id = String(params[0] || '');
      const verwachtStatus = String(params[1] || '');
      const patch = JSON.parse(String(params[2] || '{}'));
      const rec = users.get(id);
      if (!rec || String(rec.data.status || 'new') !== verwachtStatus) {
        return { rows: [], rowCount: 0 };
      }
      rec.data = { ...rec.data, ...patch };
      return { rows: [{ id, owner_id: id, ws: null, oud_owner: id, oud_ws: null }], rowCount: 1 };
    }
    if (sql.includes('UPDATE app.records r SET data = r.data || $3::jsonb') || sql.includes('UPDATE app.records SET data = data || $3::jsonb')) {
      const tbl = String(params[0] || '');
      const id = String(params[1] || '');
      const patch = JSON.parse(String(params[2] || '{}'));
      if (tbl === 'users') {
        const rec = users.get(id);
        if (!rec) return { rows: [], rowCount: 0 };
        rec.data = { ...rec.data, ...patch };
        return { rows: [{ id, owner_id: id, ws: null, oud_owner: id, oud_ws: null }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }

    // --- app.connect_familie_leden ---
    if (sql.startsWith('SELECT * FROM app.connect_familie_leden WHERE uitnodiging_code_hash = $1')) {
      const [codeHash, ruimte] = [String(params[0]), String(params[1])];
      const nu = Date.now();
      const rows = connectFamilieLeden.filter(
        (r) =>
          r.uitnodiging_code_hash === codeHash &&
          r.ruimte === ruimte &&
          r.status === 'uitgenodigd' &&
          (!r.uitnodiging_verloopt_op || Date.parse(r.uitnodiging_verloopt_op) > nu),
      );
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('DELETE FROM app.connect_familie_leden WHERE ruimte = $1 AND familie_eigenaar_id = $2 AND user_id = $3 AND rol = $4 AND id <> $5')) {
      const [ruimte, eigId, uid, rol, behoudId] = [
        String(params[0]),
        String(params[1]),
        String(params[2]),
        String(params[3]),
        String(params[4]),
      ];
      let verwijderd = 0;
      for (let i = connectFamilieLeden.length - 1; i >= 0; i -= 1) {
        const r = connectFamilieLeden[i];
        if (r.ruimte === ruimte && r.familie_eigenaar_id === eigId && r.user_id === uid && r.rol === rol && r.id !== behoudId) {
          connectFamilieLeden.splice(i, 1);
          verwijderd += 1;
        }
      }
      return { rows: [], rowCount: verwijderd };
    }
    if (sql.startsWith('UPDATE app.connect_familie_leden SET user_id = $1, status = \'actief\'')) {
      const [uid, lidId] = [String(params[0]), String(params[1])];
      const rij = connectFamilieLeden.find((r) => r.id === lidId);
      if (!rij) return { rows: [], rowCount: 0 };
      rij.user_id = uid;
      rij.status = 'actief';
      rij.uitnodiging_code_hash = null;
      rij.platform_vergoeding_bps = 0;
      if (Array.isArray(params[2])) {
        rij.toegestane_diensten = [...(params[2] as string[])];
      }
      rij.bijgewerkt_op = nuIso;
      return { rows: [{ ...rij }], rowCount: 1 };
    }
    if (sql.startsWith('SELECT rol, toegestane_diensten FROM app.connect_familie_leden WHERE user_id = $1 AND status = \'actief\'')) {
      const uid = String(params[0]);
      const rows = connectFamilieLeden.filter((r) => r.user_id === uid && r.status === 'actief');
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('SELECT * FROM app.connect_familie_leden WHERE ruimte = $1 AND user_id = $2 AND rol = \'operator\'')) {
      const [ruimte, uid] = [String(params[0]), String(params[1])];
      const rows = connectFamilieLeden.filter((r) => r.ruimte === ruimte && r.user_id === uid && r.rol === 'operator');
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('SELECT * FROM app.connect_familie_leden WHERE ruimte = $1 AND user_id = $2')) {
      const [ruimte, uid] = [String(params[0]), String(params[1])];
      const rows = connectFamilieLeden.filter((r) => r.ruimte === ruimte && r.user_id === uid);
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('SELECT * FROM app.connect_familie_leden WHERE ruimte = $1 AND familie_eigenaar_id = $2')) {
      const [ruimte, eigId] = [String(params[0]), String(params[1])];
      const rows = connectFamilieLeden.filter((r) => r.ruimte === ruimte && r.familie_eigenaar_id === eigId);
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('INSERT INTO app.connect_familie_leden (user_id, familie_eigenaar_id, ruimte, rol, status, platform_vergoeding_bps)')) {
      const isEigenaarZelf = sql.includes("VALUES ($1, $1, $2, 'eigenaar'");
      const uid = String(params[0]);
      const eigId = isEigenaarZelf ? uid : String(params[1]);
      const ruimte = String(isEigenaarZelf ? params[1] : params[2]);
      const rol = isEigenaarZelf ? 'eigenaar' : 'operator';
      let bestaand = connectFamilieLeden.find(
        (r) => r.ruimte === ruimte && r.familie_eigenaar_id === eigId && r.user_id === uid && r.rol === rol,
      );
      if (bestaand) {
        if (!sql.includes('DO NOTHING')) {
          bestaand.status = 'actief';
          bestaand.platform_vergoeding_bps = 0;
          bestaand.bijgewerkt_op = nuIso;
        }
        return { rows: [{ ...bestaand }], rowCount: 1 };
      }
      bestaand = {
        id: randomUUID(),
        user_id: uid,
        familie_eigenaar_id: eigId,
        ruimte,
        rol,
        status: 'actief',
        uitnodiging_email: '',
        uitnodiging_code_hash: null,
        uitnodiging_verloopt_op: null,
        toestemming_spiegel: false,
        toestemming_relais: false,
        toestemming_betaald: false,
        toegestane_diensten: ['connect', 'identity', 'hub'],
        platform_vergoeding_bps: 0,
        lijn_limiet_bytes: 0,
        aangemaakt_op: nuIso,
        bijgewerkt_op: nuIso,
      };
      connectFamilieLeden.push(bestaand);
      return { rows: [{ ...bestaand }], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO app.connect_familie_leden (user_id, familie_eigenaar_id, ruimte, rol, status, uitnodiging_email')) {
      const [uid, eigId, ruimte, rol, email, codeHash, verlooptOp, lijnLimiet, diensten] = [
        String(params[0]),
        String(params[1]),
        String(params[2]),
        String(params[3]),
        String(params[4] || ''),
        String(params[5]),
        String(params[6]),
        Number(params[7] ?? 0),
        Array.isArray(params[8]) ? [...(params[8] as string[])] : ['connect', 'identity', 'hub'],
      ];
      let rij = connectFamilieLeden.find(
        (r) => r.ruimte === ruimte && r.familie_eigenaar_id === eigId && r.user_id === uid && r.rol === rol,
      );
      if (rij) {
        rij.status = 'uitgenodigd';
        rij.uitnodiging_email = email;
        rij.uitnodiging_code_hash = codeHash;
        rij.uitnodiging_verloopt_op = verlooptOp;
        rij.platform_vergoeding_bps = 0;
        rij.lijn_limiet_bytes = lijnLimiet;
        rij.toegestane_diensten = diensten;
        rij.bijgewerkt_op = nuIso;
      } else {
        rij = {
          id: randomUUID(),
          user_id: uid,
          familie_eigenaar_id: eigId,
          ruimte,
          rol,
          status: 'uitgenodigd',
          uitnodiging_email: email,
          uitnodiging_code_hash: codeHash,
          uitnodiging_verloopt_op: verlooptOp,
          toestemming_spiegel: false,
          toestemming_relais: false,
          toestemming_betaald: false,
          toegestane_diensten: diensten,
          platform_vergoeding_bps: 0,
          lijn_limiet_bytes: lijnLimiet,
          aangemaakt_op: nuIso,
          bijgewerkt_op: nuIso,
        };
        connectFamilieLeden.push(rij);
      }
      return { rows: [{ ...rij }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE app.connect_familie_leden SET status = \'ingetrokken\'')) {
      const [eigId, ruimte, nieuwOpId] = [String(params[0]), String(params[1]), String(params[2])];
      const geraakt: NepRij[] = [];
      for (const r of connectFamilieLeden) {
        if (
          r.familie_eigenaar_id === eigId &&
          r.ruimte === ruimte &&
          r.rol === 'operator' &&
          r.user_id !== nieuwOpId &&
          r.status !== 'ingetrokken'
        ) {
          r.status = 'ingetrokken';
          r.bijgewerkt_op = nuIso;
          geraakt.push({ user_id: r.user_id });
        }
      }
      return { rows: geraakt, rowCount: geraakt.length };
    }

    // --- app.connect_risicos_en_poorten ---
    if (sql.includes('FROM app.connect_risicos_en_poorten') && sql.startsWith('SELECT')) {
      if (sql.includes("soort = 'sjabloon' AND code = $3")) {
        const [uid, ruimte, code] = [String(params[0]), String(params[1]), String(params[2])];
        const rows = connectRisicosEnPoorten.filter(
          (r) => r.user_id === uid && r.ruimte === ruimte && r.soort === 'sjabloon' && r.code === code,
        );
        return { rows, rowCount: rows.length };
      }
      const p0 = String(params[0]);
      const p1 = String(params[1]);
      const rows = sql.includes('WHERE ruimte = $1 AND user_id = $2')
        ? connectRisicosEnPoorten.filter((r) => r.ruimte === p0 && r.user_id === p1)
        : connectRisicosEnPoorten.filter((r) => r.user_id === p0 && r.ruimte === p1);
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('INSERT INTO app.connect_risicos_en_poorten')) {
      const isSjabloon = sql.includes("'sjabloon'");
      const uid = String(params[0]);
      const ruimte = String(params[1]);
      const soort = isSjabloon ? 'sjabloon' : String(params[2]);
      const code = String(isSjabloon ? params[2] : params[3]);
      const titel = String(isSjabloon ? params[3] : params[4]);
      const verantw = String(isSjabloon ? params[4] : params[5] || '');
      const status = isSjabloon ? 'actief' : String(params[6]);
      const limietTekst = isSjabloon ? '' : String(params[7] || '');
      const bewijsPad = isSjabloon ? '' : String(params[8] || '');
      const gegevens = JSON.parse(String(isSjabloon ? params[5] : params[9] || '{}'));
      let rij = connectRisicosEnPoorten.find(
        (r) => r.user_id === uid && r.ruimte === ruimte && r.soort === soort && r.code === code,
      );
      if (rij) {
        rij.titel = titel;
        rij.verantwoordelijke = verantw;
        rij.status = status;
        rij.limiet_tekst = limietTekst;
        rij.bewijs_pad = bewijsPad;
        rij.gegevens = gegevens;
        rij.bijgewerkt_op = nuIso;
      } else {
        rij = {
          id: randomUUID(),
          user_id: uid,
          ruimte,
          soort,
          code,
          titel,
          verantwoordelijke: verantw,
          status,
          limiet_tekst: limietTekst,
          bewijs_pad: bewijsPad,
          gegevens,
          aangemaakt_op: nuIso,
          bijgewerkt_op: nuIso,
        };
        connectRisicosEnPoorten.push(rij);
      }
      return { rows: [{ ...rij }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE app.connect_risicos_en_poorten SET status = \'uitgeschakeld\'')) {
      const [uid, ruimte, code] = [String(params[0]), String(params[1]), String(params[2])];
      const rij = connectRisicosEnPoorten.find(
        (r) => r.user_id === uid && r.ruimte === ruimte && r.soort === 'sjabloon' && r.code === code,
      );
      if (!rij) return { rows: [], rowCount: 0 };
      rij.status = 'uitgeschakeld';
      rij.bijgewerkt_op = nuIso;
      return { rows: [{ ...rij }], rowCount: 1 };
    }

    // --- app.connect_knooppunt_pauzes ---
    if (sql.includes('FROM app.connect_knooppunt_pauzes') && sql.startsWith('SELECT')) {
      if (sql.includes('WHERE knooppunt_id = $1 AND bron_gebeurtenis_id = $2')) {
        const [kp, bron] = [String(params[0]), String(params[1])];
        const rows = connectKnooppuntPauzes.filter((r) => r.knooppunt_id === kp && r.bron_gebeurtenis_id === bron);
        return { rows, rowCount: rows.length };
      }
      const p0 = String(params[0]);
      const p1 = String(params[1]);
      const isEigenaarEerst = sql.includes('WHERE familie_eigenaar_id = $1 AND ruimte = $2');
      const ruimte = isEigenaarEerst ? p1 : p0;
      const eigId = isEigenaarEerst ? p0 : p1;
      let rows = connectKnooppuntPauzes.filter((r) => r.ruimte === ruimte && r.familie_eigenaar_id === eigId);
      if (sql.includes('COALESCE(actief, true) = true')) {
        const nu = Date.now();
        rows = rows.filter(
          (r) =>
            (r.actief === undefined || r.actief === true) &&
            (!r.hervat_op_utc || Date.parse(r.hervat_op_utc) > nu) &&
            (!r.verloopt_op_utc || Date.parse(r.verloopt_op_utc) > nu),
        );
      }
      rows.sort((a, b) => Date.parse(b.gepauzeerd_op_utc) - Date.parse(a.gepauzeerd_op_utc));
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('INSERT INTO app.connect_knooppunt_pauzes')) {
      const [uid, eigId, ruimte, kpId, actief, gepOp, hervatOp, reden, voorrang, verlooptOp, bronId] = [
        String(params[0]),
        String(params[1]),
        String(params[2]),
        String(params[3]),
        Boolean(params[4]),
        String(params[5]),
        params[6] ? String(params[6]) : null,
        String(params[7]),
        Boolean(params[8]),
        params[9] ? String(params[9]) : null,
        String(params[10]),
      ];
      if (connectKnooppuntPauzes.some((r) => r.knooppunt_id === kpId && r.bron_gebeurtenis_id === bronId)) {
        return { rows: [], rowCount: 0 };
      }
      const rij = {
        id: randomUUID(),
        user_id: uid,
        familie_eigenaar_id: eigId,
        ruimte,
        knooppunt_id: kpId,
        actief,
        gepauzeerd_op_utc: gepOp,
        hervat_op_utc: hervatOp,
        reden,
        thuis_voorrang_actief: voorrang,
        verloopt_op_utc: verlooptOp,
        bron_gebeurtenis_id: bronId,
        aangemaakt_op: nuIso,
      };
      connectKnooppuntPauzes.push(rij);
      return { rows: [{ ...rij }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE app.connect_knooppunt_pauzes SET actief = false')) {
      const nu = Date.now();
      if (sql.includes('WHERE ruimte = $1 AND familie_eigenaar_id = $2')) {
        const [ruimte, eigId, hervatIso, kpFilter] = [
          String(params[0]),
          String(params[1]),
          String(params[2]),
          params[3] !== undefined ? String(params[3]) : '',
        ];
        const geraakt: NepRij[] = [];
        for (const r of connectKnooppuntPauzes) {
          if (
            r.ruimte === ruimte &&
            r.familie_eigenaar_id === eigId &&
            r.actief !== false &&
            (!r.hervat_op_utc || Date.parse(r.hervat_op_utc) > nu) &&
            (!kpFilter || r.knooppunt_id === kpFilter)
          ) {
            r.actief = false;
            r.hervat_op_utc = r.hervat_op_utc || hervatIso;
            geraakt.push({ ...r });
          }
        }
        return { rows: geraakt, rowCount: geraakt.length };
      }
      if (sql.includes('WHERE knooppunt_id = $1 AND bron_gebeurtenis_id = $2')) {
        const [kp, bron, hervatIso] = [String(params[0]), String(params[1]), String(params[2])];
        const r = connectKnooppuntPauzes.find((x) => x.knooppunt_id === kp && x.bron_gebeurtenis_id === bron);
        if (!r) return { rows: [], rowCount: 0 };
        r.actief = false;
        r.hervat_op_utc = r.hervat_op_utc || hervatIso;
        return { rows: [{ ...r }], rowCount: 1 };
      }
    }

    // --- app.connect_toegangen ---
    if (sql.startsWith('SELECT id FROM app.connect_toegangen WHERE status <> \'ingetrokken\' AND slot_poort = $1')) {
      const poort = Number(params[0]);
      const rows = connectToegangen.filter((r) => r.status !== 'ingetrokken' && r.slot_poort === poort);
      return { rows: rows.slice(0, 1).map((r) => ({ id: r.id })), rowCount: rows.length ? 1 : 0 };
    }
    if (sql.startsWith('SELECT slot_poort FROM app.connect_toegangen WHERE status <> \'ingetrokken\' AND slot_poort IS NOT NULL')) {
      const rows = connectToegangen
        .filter((r) => r.status !== 'ingetrokken' && r.slot_poort !== null)
        .map((r) => ({ slot_poort: r.slot_poort }));
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('SELECT id, slot_poort FROM app.connect_toegangen WHERE ruimte = $1 AND familie_eigenaar_id = $2 AND status <> \'ingetrokken\'')) {
      const [ruimte, eigId] = [String(params[0]), String(params[1])];
      const rows = connectToegangen.filter(
        (r) => r.ruimte === ruimte && r.familie_eigenaar_id === eigId && r.status !== 'ingetrokken' && r.slot_poort !== null,
      );
      return { rows, rowCount: rows.length };
    }
    if (sql.includes('FROM app.connect_toegangen') && sql.startsWith('SELECT')) {
      if (sql.includes('WHERE id = $1 AND ruimte = $2')) {
        const [id, ruimte] = [String(params[0]), String(params[1])];
        const rows = connectToegangen.filter((r) => r.id === id && r.ruimte === ruimte);
        return { rows, rowCount: rows.length };
      }
      const [ruimte, eigId, uid] = [String(params[0]), String(params[1]), params[2] ? String(params[2]) : ''];
      const rows = connectToegangen.filter(
        (r) => r.ruimte === ruimte && r.familie_eigenaar_id === eigId && (!uid || r.user_id === uid),
      );
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('INSERT INTO app.connect_toegangen')) {
      const [uid, eigId, ruimte, naam, geheimHash, slotPoort, metriekPoort, status, sjabloonCode] = [
        String(params[0]),
        String(params[1]),
        String(params[2]),
        String(params[3]),
        String(params[4]),
        params[5] !== null && params[5] !== undefined ? Number(params[5]) : null,
        params[6] !== null && params[6] !== undefined ? Number(params[6]) : null,
        String(params[7]),
        String(params[8] || ''),
      ];
      if (
        slotPoort !== null &&
        connectToegangen.some((r) => r.status !== 'ingetrokken' && r.slot_poort === slotPoort)
      ) {
        const err = new Error('connect_toegangen_actieve_slot_poort_uniek') as Error & { code: string };
        err.code = '23505';
        throw err;
      }
      const rij = {
        id: randomUUID(),
        user_id: uid,
        familie_eigenaar_id: eigId,
        ruimte,
        apparaat_naam: naam,
        motor_soort: 'mtg-2.3.0',
        geheim_hash: geheimHash,
        geheim_envelop: '',
        slot_poort: slotPoort,
        metriek_poort: metriekPoort,
        status,
        verloopt_op: null,
        ingetrokken_op: null,
        ingetrokken_reden: '',
        rotatie_volgnummer: 1,
        sjabloon_code: sjabloonCode,
        aangemaakt_op: nuIso,
        bijgewerkt_op: nuIso,
      };
      connectToegangen.push(rij);
      return { rows: [{ ...rij }], rowCount: 1 };
    }
    if (sql.startsWith('DELETE FROM app.connect_toegangen WHERE id = $1')) {
      const id = String(params[0]);
      const idx = connectToegangen.findIndex((r) => r.id === id);
      if (idx < 0) return { rows: [], rowCount: 0 };
      connectToegangen.splice(idx, 1);
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE app.connect_toegangen SET status = \'ingetrokken\'')) {
      if (sql.includes("ingetrokken_reden = 'sjabloon_verwijderd'")) {
        const [eigId, ruimte, sjabCode] = [String(params[0]), String(params[1]), String(params[2])];
        const geraakt: NepRij[] = [];
        for (const r of connectToegangen) {
          if (r.familie_eigenaar_id === eigId && r.ruimte === ruimte && r.sjabloon_code === sjabCode && r.status !== 'ingetrokken') {
            r.status = 'ingetrokken';
            r.ingetrokken_op = nuIso;
            r.ingetrokken_reden = 'sjabloon_verwijderd';
            r.bijgewerkt_op = nuIso;
            geraakt.push({ id: r.id, slot_poort: r.slot_poort });
          }
        }
        return { rows: geraakt, rowCount: geraakt.length };
      }
      if (sql.includes("ingetrokken_reden = 'operator_overdracht'")) {
        const [eigId, ruimte] = [String(params[0]), String(params[1])];
        const lijst = Array.isArray(params[2]) ? (params[2] as string[]) : [];
        const geraakt: NepRij[] = [];
        for (const r of connectToegangen) {
          if (r.familie_eigenaar_id === eigId && r.ruimte === ruimte && lijst.includes(r.user_id) && r.status !== 'ingetrokken') {
            r.status = 'ingetrokken';
            r.ingetrokken_op = nuIso;
            r.ingetrokken_reden = 'operator_overdracht';
            r.bijgewerkt_op = nuIso;
            geraakt.push({ id: r.id, slot_poort: r.slot_poort });
          }
        }
        return { rows: geraakt, rowCount: geraakt.length };
      }
      const [id, reden] = [String(params[0]), String(params[1] || 'ingetrokken')];
      const rij = connectToegangen.find((r) => r.id === id);
      if (!rij) return { rows: [], rowCount: 0 };
      rij.status = 'ingetrokken';
      rij.ingetrokken_op = rij.ingetrokken_op || nuIso;
      rij.ingetrokken_reden = rij.ingetrokken_reden || reden;
      rij.bijgewerkt_op = nuIso;
      return { rows: [{ ...rij }], rowCount: 1 };
    }

    // --- app.connect_quota_pools ---
    if (sql.includes('FROM app.connect_quota_pools') && sql.startsWith('SELECT')) {
      const [uid, ruimte, periode] = [String(params[0]), String(params[1]), params[2] ? String(params[2]) : ''];
      const rows = connectQuotaPools.filter(
        (r) => r.user_id === uid && r.ruimte === ruimte && (!periode || r.periode_sleutel === periode),
      );
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('INSERT INTO app.connect_quota_pools')) {
      const [uid, ruimte, periode, pStart, pEind, limiet] = [
        String(params[0]),
        String(params[1]),
        String(params[2]),
        String(params[3]),
        String(params[4]),
        Number(params[5]),
      ];
      let rij = connectQuotaPools.find(
        (r) => r.user_id === uid && r.ruimte === ruimte && r.periode_sleutel === periode,
      );
      if (rij) {
        if (rij.verbruikt_bytes + rij.gereserveerd_bytes > limiet) {
          throw new Error('connect_quota_pools_plafond_check');
        }
        rij.limiet_bytes = limiet;
        rij.bijgewerkt_op = nuIso;
      } else {
        rij = {
          id: randomUUID(),
          user_id: uid,
          ruimte,
          periode_sleutel: periode,
          periode_start: pStart,
          periode_eind: pEind,
          limiet_bytes: limiet,
          gereserveerd_bytes: 0,
          verbruikt_bytes: 0,
          aangemaakt_op: nuIso,
          bijgewerkt_op: nuIso,
        };
        connectQuotaPools.push(rij);
      }
      return { rows: [{ ...rij }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE app.connect_quota_pools')) {
      const poolId = String(params[0]);
      const rij = connectQuotaPools.find((r) => r.id === poolId);
      if (!rij) return { rows: [], rowCount: 0 };
      let nieuwGer = Number(rij.gereserveerd_bytes);
      let nieuwVerb = Number(rij.verbruikt_bytes);
      if (sql.includes('gereserveerd_bytes = gereserveerd_bytes + $2')) {
        nieuwGer += Number(params[1]);
      } else if (sql.includes('GREATEST(0, gereserveerd_bytes - $2::bigint)')) {
        nieuwGer = Math.max(0, nieuwGer - Number(params[1]));
        nieuwVerb += Number(params[2]);
      } else if (sql.includes('SET gereserveerd_bytes = $2::bigint, verbruikt_bytes = $3::bigint')) {
        nieuwGer = Number(params[1]);
        nieuwVerb = Number(params[2]);
      }
      // Наслідування обмеження connect_quota_pools_plafond_check у PostgreSQL:
      if (nieuwGer < 0 || nieuwVerb < 0 || nieuwGer + nieuwVerb > Number(rij.limiet_bytes)) {
        throw new Error('connect_quota_pools_plafond_check');
      }
      rij.gereserveerd_bytes = nieuwGer;
      rij.verbruikt_bytes = nieuwVerb;
      rij.bijgewerkt_op = nuIso;
      return { rows: [{ ...rij }], rowCount: 1 };
    }

    // --- app.connect_knooppunt_leases ---
    if (sql.includes('FROM app.connect_knooppunt_leases') && sql.startsWith('SELECT')) {
      const poolId = String(params[0]);
      let rows = connectKnooppuntLeases.filter((r) => r.pool_id === poolId);
      if (sql.includes('AND lease_sleutel = $2')) {
        rows = rows.filter((r) => r.lease_sleutel === String(params[1]));
      } else if (sql.includes('AND id = $2')) {
        rows = rows.filter((r) => r.id === String(params[1]));
      } else if (sql.includes('AND knooppunt_id = $2')) {
        rows = rows.filter((r) => r.knooppunt_id === String(params[1]));
      }
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('INSERT INTO app.connect_knooppunt_leases')) {
      const [poolId, uid, ruimte, kpId, sleutel, leaseBytes, verlooptOp] = [
        String(params[0]),
        String(params[1]),
        String(params[2]),
        String(params[3]),
        String(params[4]),
        Number(params[5]),
        String(params[6]),
      ];
      if (connectKnooppuntLeases.some((r) => r.pool_id === poolId && r.lease_sleutel === sleutel)) {
        return { rows: [], rowCount: 0 };
      }
      const rij = {
        id: randomUUID(),
        pool_id: poolId,
        user_id: uid,
        ruimte,
        knooppunt_id: kpId,
        lease_sleutel: sleutel,
        lease_bytes: leaseBytes,
        verbruikt_bytes: 0,
        interval_gedekt_bytes: 0,
        status: 'actief',
        verloopt_op: verlooptOp,
        afgestemd_op: null,
        aangemaakt_op: nuIso,
      };
      connectKnooppuntLeases.push(rij);
      return { rows: [{ ...rij }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE app.connect_knooppunt_leases')) {
      if (sql.includes('SET verbruikt_bytes = $2::bigint, interval_gedekt_bytes = $3::bigint')) {
        const [id, verb, gedekt] = [String(params[0]), Number(params[1]), Number(params[2])];
        const rij = connectKnooppuntLeases.find((r) => r.id === id);
        if (!rij) return { rows: [], rowCount: 0 };
        rij.verbruikt_bytes = verb;
        rij.interval_gedekt_bytes = gedekt;
        return { rows: [{ ...rij }], rowCount: 1 };
      }
      if (sql.includes("status = 'afgestemd'")) {
        const [id, verb, uid] = [String(params[0]), Number(params[1]), String(params[2])];
        const rij = connectKnooppuntLeases.find((r) => r.id === id);
        if (!rij) return { rows: [], rowCount: 0 };
        rij.verbruikt_bytes = verb;
        rij.status = 'afgestemd';
        rij.afgestemd_op = nuIso;
        rij.user_id = uid;
        return { rows: [{ ...rij }], rowCount: 1 };
      }
    }

    // --- app.connect_gebruik_intervallen ---
    if (sql.includes('FROM app.connect_gebruik_intervallen') && sql.startsWith('SELECT')) {
      if (sql.includes('WHERE knooppunt_id = $1 AND boot_id = $2 AND volgnummer = $3')) {
        const [kp, boot, volg] = [String(params[0]), String(params[1]), Number(params[2])];
        const rows = connectGebruikIntervallen.filter(
          (r) => r.knooppunt_id === kp && r.boot_id === boot && r.volgnummer === volg,
        );
        return { rows, rowCount: rows.length };
      }
      const poolId = String(params[0]);
      const rows = connectGebruikIntervallen.filter((r) => r.pool_id === poolId);
      return { rows, rowCount: rows.length };
    }
    if (sql.startsWith('INSERT INTO app.connect_gebruik_intervallen')) {
      const [poolId, uid, ruimte, kpId, bootId, volg, rx, tx, klant, regio, pStart, pEind] = [
        String(params[0]),
        String(params[1]),
        String(params[2]),
        String(params[3]),
        String(params[4]),
        Number(params[5]),
        Number(params[6]),
        Number(params[7]),
        Number(params[8]),
        String(params[9]),
        String(params[10]),
        String(params[11]),
      ];
      if (
        connectGebruikIntervallen.some(
          (r) => r.knooppunt_id === kpId && r.boot_id === bootId && r.volgnummer === volg,
        )
      ) {
        return { rows: [], rowCount: 0 };
      }
      const rij = {
        id: randomUUID(),
        pool_id: poolId,
        user_id: uid,
        ruimte,
        knooppunt_id: kpId,
        boot_id: bootId,
        volgnummer: volg,
        rx_bytes: rx,
        tx_bytes: tx,
        klant_bytes: klant,
        regio_code: regio,
        periode_start: pStart,
        periode_eind: pEind,
        aangemaakt_op: nuIso,
      };
      connectGebruikIntervallen.push(rij);
      return { rows: [{ ...rij }], rowCount: 1 };
    }

    // --- app.connect_actieven & app.connect_incidenten & app.connect_allocaties ---
    if (sql.includes('FROM app.connect_actieven')) {
      return { rows: connectActieven, rowCount: connectActieven.length };
    }
    if (sql.startsWith('UPDATE app.connect_actieven')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('FROM app.connect_incidenten')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('FROM app.connect_allocaties')) {
      return { rows: connectAllocaties, rowCount: connectAllocaties.length };
    }

    return { rows: [], rowCount: 0 };
  };

  return {
    users,
    connectFamilieLeden,
    connectRisicosEnPoorten,
    connectKnooppuntPauzes,
    connectToegangen,
    connectQuotaPools,
    connectKnooppuntLeases,
    connectGebruikIntervallen,
    zetGebruiker,
    voerSqlUit,
  };
}

function maakLoopbackTcpRunner() {
  const servers = new Map<number, net.Server>();
  let moetFalen = false;
  let pidTeller = 41000;

  const runner = (opties: {
    toegangId: string;
    slotPoort: number;
    metriekPoort: number;
    tomlPad: string;
    geheim: string;
  }): MtgTestSlotProces => {
    if (moetFalen) {
      throw new Error('nep-mtg-start-storing');
    }
    const luisteraars: Array<() => void> = [];
    let exitCode: number | null = null;
    let killed = false;
    const pid = ++pidTeller;
    const srv = net.createServer((socket) => {
      socket.end();
    });
    srv.on('error', () => {
      exitCode = 1;
      servers.delete(opties.slotPoort);
      while (luisteraars.length) luisteraars.shift()?.();
    });
    srv.listen(opties.slotPoort, '127.0.0.1');
    servers.set(opties.slotPoort, srv);

    return {
      pid,
      get exitCode() {
        return exitCode;
      },
      get killed() {
        return killed;
      },
      kill: () => {
        if (killed) return;
        killed = true;
        exitCode = 0;
        servers.delete(opties.slotPoort);
        srv.close(() => {
          while (luisteraars.length) luisteraars.shift()?.();
        });
      },
      once: (_gebeurtenis: 'exit', fn: () => void) => {
        if (exitCode !== null) fn();
        else luisteraars.push(fn);
      },
    };
  };

  const sluitAlles = async () => {
    for (const [, s] of servers) {
      await new Promise<void>((ok) => s.close(() => ok()));
    }
    servers.clear();
  };

  return {
    runner,
    zetFalen: (waarde: boolean) => {
      moetFalen = waarde;
    },
    sluitAlles,
  };
}

function zoekVrijePoortInBereik(start: number = MTG_SLOT_POORT_MIN): Promise<number> {
  return new Promise((ok, fout) => {
    let kandidaat = Math.max(MTG_SLOT_POORT_MIN, start);
    const probeer = () => {
      if (kandidaat > MTG_SLOT_POORT_MAX) {
        fout(new Error('geen-vrije-loopback-poort-in-mtg-bereik'));
        return;
      }
      const srv = net.createServer();
      srv.once('error', () => {
        kandidaat += 1;
        probeer();
      });
      srv.listen(kandidaat, '127.0.0.1', () => {
        const gekozen = kandidaat;
        srv.close(() => ok(gekozen));
      });
    };
    probeer();
  });
}

export async function main(): Promise<number> {
  const { check, einde } = checker('verbinden-herstel-20261230');

  // =========================================================================
  // 1. Вади №1, №2, №3 та №11а: SQL-міграція 0394, rechten.sql та Self-Hosted RLS
  // =========================================================================
  const mig0394Ruw = readFileSync(resolve('migrations/0394_connect_familie_v1.sql'), 'utf8');
  const mig0394 = zonderSqlCommentaar(mig0394Ruw);
  const rechtenSql = readFileSync(resolve('migrations/rechten.sql'), 'utf8');
  const composeYml = readFileSync(resolve('zelf-hosten/docker-compose.zelf-hosten.yml'), 'utf8');

  const tienTabellen = [
    'connect_risicos_en_poorten',
    'connect_actieven',
    'connect_incidenten',
    'connect_familie_leden',
    'connect_toegangen',
    'connect_knooppunt_pauzes',
    'connect_quota_pools',
    'connect_allocaties',
    'connect_knooppunt_leases',
    'connect_gebruik_intervallen',
  ];
  const mutabeleTabellen = [
    'connect_risicos_en_poorten',
    'connect_actieven',
    'connect_familie_leden',
    'connect_toegangen',
    'connect_knooppunt_pauzes',
    'connect_quota_pools',
    'connect_allocaties',
    'connect_knooppunt_leases',
  ];

  check(
    'Вада №1: 0394_connect_familie_v1.sql має 0 обходів current_user <> mijnruimte_app, REVOKE ALL FROM PUBLIC та FORCE RLS на всіх 10 таблицях',
    !mig0394.includes("current_user::text <> 'mijnruimte_app'")
      && !/current_user\s*<>\s*'mijnruimte_app'/.test(mig0394)
      && !/\bFOR\s+ALL\b/i.test(mig0394)
      && tienTabellen.every(
        (t) =>
          mig0394.includes(`REVOKE ALL ON TABLE app.${t} FROM PUBLIC;`) &&
          mig0394.includes(`ALTER TABLE app.${t} ENABLE ROW LEVEL SECURITY;`) &&
          mig0394.includes(`ALTER TABLE app.${t} FORCE ROW LEVEL SECURITY;`),
      ),
  );

  check(
    'Вада №2 і №3: роздільні політики SELECT/INSERT/UPDATE/DELETE, тригери захисту ролей і стелі пулу та видимість оренд для operator/gastheer',
    tienTabellen.every(
      (t) =>
        mig0394.includes(`ON app.${t}\n  FOR SELECT`) &&
        mig0394.includes(`ON app.${t}\n  FOR INSERT`) &&
        mig0394.includes(`ON app.${t}\n  FOR DELETE`),
    )
      && mutabeleTabellen.every((t) => mig0394.includes(`ON app.${t}\n  FOR UPDATE`))
      && mig0394.includes('CREATE OR REPLACE FUNCTION app.connect_familie_leden_bewaak_update()')
      && mig0394.includes('CREATE OR REPLACE FUNCTION app.connect_quota_pools_bewaak_update()')
      && mig0394.includes(
        'CHECK (verbruikt_bytes >= 0 AND gereserveerd_bytes >= 0 AND verbruikt_bytes + gereserveerd_bytes <= limiet_bytes)',
      )
      && mig0394.includes(
        "CREATE UNIQUE INDEX IF NOT EXISTS connect_toegangen_actieve_slot_poort_uniek\n  ON app.connect_toegangen (slot_poort)\n  WHERE status <> 'ingetrokken' AND slot_poort IS NOT NULL;",
      )
      && mig0394.includes('CREATE POLICY connect_knooppunt_leases_lezen ON app.connect_knooppunt_leases')
      && mig0394.includes("l.rol IN ('operator', 'gastheer')")
      && rechtenSql.includes('app.connect_familie_leden_bewaak_update()')
      && rechtenSql.includes('app.connect_quota_pools_bewaak_update()'),
  );

  check(
    'Вада №11а: zelf-hosten/docker-compose.zelf-hosten.yml та migrations/rechten.sql безпечні на порожній БД до запуску міграцій і вмикають FORCE ROW LEVEL SECURITY',
    composeYml.includes('/docker-entrypoint-initdb.d/10-db-rollen.sh')
      && composeYml.includes('../deploy/db-rollen.sql:/opt/mijn-ruimte/deploy/db-rollen.sql:ro')
      && composeYml.includes('../migrations/rechten.sql:/opt/mijn-ruimte/migrations/rechten.sql:ro')
      && composeYml.includes('mijnruimte_migrator')
      && composeYml.includes('mijnruimte_system')
      && composeYml.includes('mijnruimte_app')
      && composeYml.includes('DATABASE_URL_MIGRATIE:')
      && composeYml.includes('DATABASE_URL_SYSTEM:')
      && composeYml.includes('DATABASE_URL_APP:')
      && composeYml.includes('env -u DATABASE_URL -u DATABASE_URL_MIGRATIE node dist-server/start.mjs')
      && rechtenSql.includes("IF to_regclass('app.records') IS NOT NULL THEN")
      && rechtenSql.includes("IF to_regclass('app.schema_migrations') IS NOT NULL THEN"),
  );

  // =========================================================================
  // 2. Вада №6 (модуль koppelaar): реальний локальний TCP-сокет 127.0.0.1 без mtg.exe
  // =========================================================================
  const tcpHulp = maakLoopbackTcpRunner();
  zetMtgTestRunner(tcpHulp.runner);
  try {
    const testPoort = await zoekVrijePoortInBereik(MTG_SLOT_POORT_MIN);
    const geldigGeheim = `ee${'ab'.repeat(16)}${Buffer.from('localhost', 'utf8').toString('hex')}`;
    const gestart = await startMtgSlot({
      toegangId: 'toegang-eigen-1',
      geheim: geldigGeheim,
      slotPoort: testPoort,
    });
    const weigeringVreemde = await stopMtgSlot(testPoort, 'toegang-vreemde-2');
    const nogOpen = await leesMtgSlotStatus('toegang-eigen-1');
    const eigenStop = await stopMtgSlot(testPoort, 'toegang-eigen-1');
    const naStop = await leesMtgSlotStatus(testPoort);

    tcpHulp.zetFalen(true);
    let foutCodeBijStart = '';
    let foutStatusBijStart = 0;
    try {
      await startMtgSlot({
        toegangId: 'toegang-storing',
        geheim: geldigGeheim,
        slotPoort: testPoort,
      });
    } catch (err) {
      foutCodeBijStart = String((err as { code?: string }).code || '');
      foutStatusBijStart = Number((err as { status?: number }).status || 0);
    }
    tcpHulp.zetFalen(false);

    check(
      'Вада №6 (koppelaar): stopMtgSlot(poort, verwachtToegangId) захищає чужий слот на живому TCP-сокеті 127.0.0.1, а збій запуску дає 503 MTG_NIET_BESCHIKBAAR',
      gestart.actief === true
        && gestart.tcpOpen === true
        && weigeringVreemde.gestopt === false
        && weigeringVreemde.geweigerdVreemdeToegang === true
        && nogOpen.tcpOpen === true
        && eigenStop.gestopt === true
        && eigenStop.geweigerdVreemdeToegang !== true
        && naStop.tcpOpen === false
        && foutCodeBijStart === 'MTG_NIET_BESCHIKBAAR'
        && foutStatusBijStart === 503,
    );
  } finally {
    await stopAlleMtgSloten();
    await tcpHulp.sluitAlles();
  }

  // =========================================================================
  // 3. Повне виконання маршрутів createVerbindenFamilieRoutes (Вади №3, №4, №5, №6, №8, №9, №10)
  // =========================================================================
  const opslag = maakNepConnectOpslag();
  const origDbSys = process.env.DATABASE_URL_SYSTEM;
  const origDbApp = process.env.DATABASE_URL_APP;
  const origDb = process.env.DATABASE_URL;
  const origConnect = pg.Pool.prototype.connect;
  const origQuery = pg.Pool.prototype.query;

  await closePool();
  process.env.DATABASE_URL_SYSTEM = 'postgresql://nep_sys:test@127.0.0.1:59999/nep_connect';
  process.env.DATABASE_URL_APP = 'postgresql://nep_app:test@127.0.0.1:59999/nep_connect';
  delete process.env.DATABASE_URL;

  (pg.Pool.prototype as unknown as { query: (sql: string, params?: unknown[]) => Promise<any> }).query =
    async function nepPoolQuery(sql: string, params?: unknown[]) {
      return opslag.voerSqlUit(String(sql), Array.isArray(params) ? params : []);
    };
  (pg.Pool.prototype as unknown as { connect: () => Promise<any> }).connect = async function nepPoolConnect() {
    return {
      query: (sql: string, params?: unknown[]) =>
        opslag.voerSqlUit(String(sql), Array.isArray(params) ? params : []),
      release: () => undefined,
    };
  };

  const tcpRouteHulp = maakLoopbackTcpRunner();
  zetMtgTestRunner(tcpRouteHulp.runner);

  try {
    const eigenaarA: VerbindenGebruiker = {
      id: 'eigenaar-a',
      email: 'eigenaar-a@voorbeeld.org',
      role: 'owner',
      status: 'approved',
    };
    const eigenaarB: VerbindenGebruiker = {
      id: 'eigenaar-b',
      email: 'eigenaar-b@voorbeeld.org',
      role: 'admin',
      status: 'approved',
    };
    const gastheerA: VerbindenGebruiker = {
      id: 'gastheer-a',
      email: 'gastheer-a@voorbeeld.org',
      role: 'member',
      status: 'approved',
    };
    const operatorA: VerbindenGebruiker = {
      id: 'operator-a',
      email: 'operator-a@voorbeeld.org',
      role: 'member',
      status: 'approved',
    };
    const operatorB: VerbindenGebruiker = {
      id: 'operator-b',
      email: 'operator-b@voorbeeld.org',
      role: 'member',
      status: 'approved',
    };
    const uitgenodigdPending: VerbindenGebruiker = {
      id: 'lid-pending-1',
      email: 'lid-nieuw@voorbeeld.org',
      role: 'member',
      status: 'pending',
    };
    const vreemdePending: VerbindenGebruiker = {
      id: 'vreemde-pending-2',
      email: 'vreemde@voorbeeld.org',
      role: 'member',
      status: 'pending',
    };

    for (const u of [eigenaarA, eigenaarB, gastheerA, operatorA, operatorB, uitgenodigdPending, vreemdePending]) {
      opslag.zetGebruiker({
        id: u.id,
        email: u.email || `${u.id}@voorbeeld.org`,
        role: u.role || 'member',
        status: u.status || 'approved',
      });
    }

    let actieveGebruiker: VerbindenGebruiker = eigenaarA;
    const vlagIngeschakeldVoor = new Set<string>(['eigenaar-a', 'eigenaar-b', 'gastheer-a', 'operator-a', 'operator-b']);

    const routes = createVerbindenFamilieRoutes({
      requireSession: async () => {
        const opgeslagen = opslag.users.get(actieveGebruiker.id);
        const vers: VerbindenGebruiker = opgeslagen
          ? {
              id: opgeslagen.id,
              email: String(opgeslagen.data.email || ''),
              role: String(opgeslagen.data.role || 'member'),
              status: String(opgeslagen.data.status || 'pending'),
              toegestaneDiensten: Array.isArray(opgeslagen.data.toegestaneDiensten)
                ? (opgeslagen.data.toegestaneDiensten as string[])
                : null,
              connectUitnodigingGoedgekeurd: Boolean(opgeslagen.data.connectUitnodigingGoedgekeurd),
            }
          : actieveGebruiker;
        return { service: 'connect', user: vers };
      },
      vlagAan: async (u) => vlagIngeschakeldVoor.has(u.id),
      audit: async () => undefined,
    });

    const roepAan = async (
      sleutel: string,
      alsWie: VerbindenGebruiker,
      body: Record<string, unknown> = {},
    ): Promise<{ status: number; data: Record<string, any> }> => {
      actieveGebruiker = alsWie;
      const keten = routes[sleutel] as RouterHandler[];
      const antwoord: RouterResponse = await keten[0]({
        event: { headers: { host: 'connect.localhost' }, requestContext: { http: { sourceIp: '127.0.0.1' } } },
        body,
        params: {},
        query: {},
      } as unknown as RouterContext);
      return {
        status: antwoord.statusCode,
        data: JSON.parse(antwoord.body || '{}') as Record<string, any>,
      };
    };

    // --- Вада №9: запрошений учасник зі станом pending приймає код запрошення без лазівки для сторонніх ---
    const uitnodigingRes = await roepAan('POST /api/owner/verbinden/familie/uitnodigen', eigenaarA, {
      email: 'lid-nieuw@voorbeeld.org',
      rol: 'familie',
    });
    const uitnodigingCode = String(uitnodigingRes.data.uitnodigingCode || '');

    // Також додаємо активних gastheer-a та operator-a до родини eigenaar-a
    const uitGastheer = await roepAan('POST /api/owner/verbinden/familie/uitnodigen', eigenaarA, {
      email: 'gastheer-a@voorbeeld.org',
      rol: 'gastheer',
    });
    await roepAan('POST /api/verbinden/familie/aanvaarden', gastheerA, {
      uitnodigingCode: uitGastheer.data.uitnodigingCode,
    });

    const uitOperatorA = await roepAan('POST /api/owner/verbinden/familie/uitnodigen', eigenaarA, {
      email: 'operator-a@voorbeeld.org',
      rol: 'operator',
    });
    await roepAan('POST /api/verbinden/familie/aanvaarden', operatorA, {
      uitnodigingCode: uitOperatorA.data.uitnodigingCode,
    });

    const voorAanvaardenOverzicht = await roepAan('POST /api/owner/verbinden/overzicht', uitgenodigdPending, {});
    const vreemdePoging = await roepAan('POST /api/verbinden/familie/aanvaarden', vreemdePending, {
      uitnodigingCode,
    });
    const aanvaardRes = await roepAan('POST /api/verbinden/familie/aanvaarden', uitgenodigdPending, {
      uitnodigingCode,
    });
    vlagIngeschakeldVoor.add(uitgenodigdPending.id);
    const naAanvaardenOverzicht = await roepAan('POST /api/owner/verbinden/overzicht', uitgenodigdPending, {});
    const lidRecordNaAanvaarden = opslag.users.get(uitgenodigdPending.id);
    const vreemdeRecord = opslag.users.get(vreemdePending.id);

    check(
      'Вада №9: pending-учасник блокується на /api/owner/* до прийняття коду, сторонній отримує 403, а запрошений після /api/verbinden/familie/aanvaarden отримує approved і суворо роль member',
      uitnodigingRes.status === 200
        && uitnodigingCode.startsWith('mr-conn-')
        && voorAanvaardenOverzicht.status === 403
        && voorAanvaardenOverzicht.data.error === 'OWNER_APPROVED_SESSION_REQUIRED'
        && vreemdePoging.status === 403
        && vreemdePoging.data.error === 'UITNODIGING_EMAIL_KOMT_NIET_OVEREEN'
        && vreemdeRecord?.data.status === 'pending'
        && aanvaardRes.status === 200
        && aanvaardRes.data.goedgekeurd === true
        && lidRecordNaAanvaarden?.data.status === 'approved'
        && lidRecordNaAanvaarden?.data.role === 'member'
        && naAanvaardenOverzicht.status === 200
        && naAanvaardenOverzicht.data.rol === 'familie',
    );

    // --- Вада №4: стоп-ворота (RECOVERY_GATE_OPEN) і вимкнені шаблони (SJABLOON_UITGESCHAKELD) діють для ВСІХ ролей ---
    await roepAan('POST /api/owner/verbinden/poort/bewaren', eigenaarA, {
      soort: 'herstel_poort',
      code: 'herstel-q4-proef',
      titel: 'Квартальна перевірка відновлення',
      verantwoordelijke: 'operator-a',
      status: 'open',
    });
    const familieBijOpenPoort = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', uitgenodigdPending, {
      apparaatNaam: 'Телефон родини',
      startSlot: false,
    });
    const gastheerBijOpenPoort = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', gastheerA, {
      apparaatNaam: 'Телефон господаря',
      startSlot: false,
    });

    // Закриваємо стоп-ворота та створюємо й вимикаємо шаблон
    await roepAan('POST /api/owner/verbinden/poort/bewaren', eigenaarA, {
      soort: 'herstel_poort',
      code: 'herstel-q4-proef',
      titel: 'Квартальна перевірка відновлення',
      verantwoordelijke: 'operator-a',
      status: 'gesloten',
    });
    await roepAan('POST /api/owner/verbinden/sjabloon/levenscyclus', eigenaarA, {
      actie: 'installeer',
      sjabloonCode: 'gezins-sjabloon-v1',
      titel: 'Родинний шаблон',
    });
    await roepAan('POST /api/owner/verbinden/sjabloon/levenscyclus', eigenaarA, {
      actie: 'verwijder',
      sjabloonCode: 'gezins-sjabloon-v1',
    });
    const familieBijUitSjabloon = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', uitgenodigdPending, {
      apparaatNaam: 'Телефон за вимкненим шаблоном',
      sjabloonCode: 'gezins-sjabloon-v1',
      startSlot: false,
    });
    const gastheerBijUitSjabloon = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', gastheerA, {
      apparaatNaam: 'Пристрій господаря за вимкненим шаблоном',
      sjabloonCode: 'gezins-sjabloon-v1',
      startSlot: false,
    });

    check(
      'Вада №4: відкриті стоп-ворота дають 409 RECOVERY_GATE_OPEN, а вимкнений шаблон дає 404 SJABLOON_UITGESCHAKELD для ролей familie і gastheer',
      familieBijOpenPoort.status === 409
        && familieBijOpenPoort.data.error === 'RECOVERY_GATE_OPEN'
        && gastheerBijOpenPoort.status === 409
        && gastheerBijOpenPoort.data.error === 'RECOVERY_GATE_OPEN'
        && familieBijUitSjabloon.status === 404
        && familieBijUitSjabloon.data.error === 'SJABLOON_UITGESCHAKELD'
        && gastheerBijUitSjabloon.status === 404
        && gastheerBijUitSjabloon.data.error === 'SJABLOON_UITGESCHAKELD',
    );

    // --- Вада №5: узгодження /quota/lease, /gebruik/interval та /quota/afstemmen без подвійного списання + 409 QUOTA_OVERSCHREDEN ---
    const periode = '2026-12';
    await roepAan('POST /api/owner/verbinden/quota/instellen', eigenaarA, {
      periodeSleutel: periode,
      limietBytes: 1000,
    });

    // Порядок А: lease (400) -> interval (150) -> afstemmen (250) => підсумкове verbruikt === 250, gereserveerd === 0
    const lease1 = await roepAan('POST /api/owner/verbinden/quota/lease', operatorA, {
      periodeSleutel: periode,
      knooppuntId: 'edge-box-01',
      leaseSleutel: 'lease-volgorde-a',
      leaseBytes: 400,
    });
    const intervalTijdensLease = await roepAan('POST /api/owner/verbinden/gebruik/interval', operatorA, {
      periodeSleutel: periode,
      knooppuntId: 'edge-box-01',
      bootId: 'boot-01',
      volgnummer: 1,
      klantBytes: 150,
    });
    const afstem1 = await roepAan('POST /api/owner/verbinden/quota/afstemmen', operatorA, {
      periodeSleutel: periode,
      leaseSleutel: 'lease-volgorde-a',
      verbruiktBytes: 250,
    });

    // Порядок Б: lease (300) -> afstemmen (200) -> запізнілий interval з leaseId (180) => verbruikt лишається 250 + 200 = 450!
    const lease2 = await roepAan('POST /api/owner/verbinden/quota/lease', operatorA, {
      periodeSleutel: periode,
      knooppuntId: 'edge-box-01',
      leaseSleutel: 'lease-volgorde-b',
      leaseBytes: 300,
    });
    const afstem2 = await roepAan('POST /api/owner/verbinden/quota/afstemmen', operatorA, {
      periodeSleutel: periode,
      leaseSleutel: 'lease-volgorde-b',
      verbruiktBytes: 200,
    });
    const laatInterval = await roepAan('POST /api/owner/verbinden/gebruik/interval', operatorA, {
      periodeSleutel: periode,
      knooppuntId: 'edge-box-01',
      bootId: 'boot-01',
      volgnummer: 2,
      leaseId: lease2.data.lease.id,
      klantBytes: 180,
    });

    // Перевищення стелі пулу: verbruikt = 450, запит ще на 600 (> 1000) -> 409 QUOTA_OVERSCHREDEN
    const overschrijding = await roepAan('POST /api/owner/verbinden/gebruik/interval', operatorA, {
      periodeSleutel: periode,
      knooppuntId: 'edge-box-01',
      bootId: 'boot-01',
      volgnummer: 3,
      klantBytes: 600,
    });

    check(
      'Вада №5: оренди та інтервали не списують байти двічі в жодному порядку (verbruikt = 450, gereserveerd = 0), а перевищення стелі пулу дає 409 QUOTA_OVERSCHREDEN',
      lease1.status === 200
        && intervalTijdensLease.status === 200
        && intervalTijdensLease.data.quota.gereserveerdBytes === 250
        && intervalTijdensLease.data.quota.verbruiktBytes === 150
        && afstem1.status === 200
        && afstem1.data.quota.gereserveerdBytes === 0
        && afstem1.data.quota.verbruiktBytes === 250
        && afstem2.status === 200
        && afstem2.data.quota.verbruiktBytes === 450
        && laatInterval.status === 200
        && laatInterval.data.aangerekendBytes === 0
        && laatInterval.data.quota.verbruiktBytes === 450
        && overschrijding.status === 409
        && overschrijding.data.error === 'QUOTA_OVERSCHREDEN',
    );

    // --- Вади №3 та №8: передача зміни від Оператора А до Оператора Б з обов’язковим SHA-256 та звірка оренди Оператором Б ---
    const leaseVoorOverdracht = await roepAan('POST /api/owner/verbinden/quota/lease', operatorA, {
      periodeSleutel: periode,
      knooppuntId: 'edge-box-01',
      leaseSleutel: 'lease-van-op-a',
      leaseBytes: 200,
    });
    const zichtOpA = await roepAan('POST /api/owner/verbinden/operator/zicht', operatorA, {});
    const echteBalansSha = String(zichtOpA.data.balansSha256 || '');

    const zonderSha = await roepAan('POST /api/owner/verbinden/operator/overdracht', eigenaarA, {
      nieuweOperatorUserId: operatorB.id,
    });
    const fouteSha = await roepAan('POST /api/owner/verbinden/operator/overdracht', eigenaarA, {
      nieuweOperatorUserId: operatorB.id,
      verwachteBalansSha256: '0'.repeat(64),
    });
    const juisteOverdracht = await roepAan('POST /api/owner/verbinden/operator/overdracht', eigenaarA, {
      nieuweOperatorUserId: operatorB.id,
      verwachteBalansSha256: echteBalansSha,
    });
    const afstemDoorOpB = await roepAan('POST /api/owner/verbinden/quota/afstemmen', operatorB, {
      periodeSleutel: periode,
      leaseSleutel: 'lease-van-op-a',
      verbruiktBytes: 100,
    });

    check(
      'Вади №8 та №3: /operator/overdracht вимагає 64-hex verwachteBalansSha256 (400 без нього, 409 при розбіжності, 200 при збігу), а новий Оператор Б звіряє оренду попереднього Оператора А',
      leaseVoorOverdracht.status === 200
        && /^[0-9a-f]{64}$/.test(echteBalansSha)
        && zonderSha.status === 400
        && zonderSha.data.error === 'VERWACHTE_BALANS_SHA256_VEREIST'
        && fouteSha.status === 409
        && fouteSha.data.error === 'BALANS_CHECKSUM_AFWIJKING'
        && fouteSha.data.checksumGeverifieerd === false
        && juisteOverdracht.status === 200
        && juisteOverdracht.data.checksumGeverifieerd === true
        && afstemDoorOpB.status === 200
        && afstemDoorOpB.data.quota.verbruiktBytes === 550
        && afstemDoorOpB.data.quota.gereserveerdBytes === 0,
    );

    // --- Вада №6 (маршрути): глобальна колізія slot_poort між різними родинами та очищення рядка при збої startMtgSlot ---
    const gedeeldeTestPoort = await zoekVrijePoortInBereik(MTG_SLOT_POORT_MIN + 1);
    const toegangFamA = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', eigenaarA, {
      apparaatNaam: 'Ноутбук родини А',
      slotPoort: gedeeldeTestPoort,
      startSlot: true,
    });
    const botsingFamB = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', eigenaarB, {
      apparaatNaam: 'Ноутбук родини Б',
      slotPoort: gedeeldeTestPoort,
      startSlot: true,
    });

    const aantalVoorStoring = opslag.connectToegangen.length;
    tcpRouteHulp.zetFalen(true);
    const vrijePoort2 = await zoekVrijePoortInBereik(gedeeldeTestPoort + 1);
    const storingUitgifte = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', eigenaarA, {
      apparaatNaam: 'Пристрій під час збою слота',
      slotPoort: vrijePoort2,
      startSlot: true,
    });
    tcpRouteHulp.zetFalen(false);
    const aantalNaStoring = opslag.connectToegangen.length;

    check(
      'Вада №6 (маршрути): родина Б не може зайняти активний slot_poort родини А (409 MTG_SLOT_POORT_BEZET), а збій startMtgSlot повертає 503 MTG_NIET_BESCHIKBAAR без сирітського запису в БД',
      toegangFamA.status === 200
        && botsingFamB.status === 409
        && botsingFamB.data.error === 'MTG_SLOT_POORT_BEZET'
        && storingUitgifte.status === 503
        && storingUitgifte.data.error === 'MTG_NIET_BESCHIKBAAR'
        && aantalNaStoring === aantalVoorStoring,
    );

    // --- Вада №10: локальна пауза вузла зупиняє активні слоти, блокує нові доступи й оренди (409 KNOOPPUNT_GEPAUZEERD) і знімається через hervat: true ---
    const slotVoorPauze = await leesMtgSlotStatus(String(toegangFamA.data.toegang.id));
    const pauzeAan = await roepAan('POST /api/owner/verbinden/knooppunt/pauze', gastheerA, {
      knooppuntId: 'edge-box-01',
      reden: 'Пріоритет домашньої мережі',
      thuisVoorrangActief: true,
    });
    const slotNaPauze = await leesMtgSlotStatus(String(toegangFamA.data.toegang.id));
    const liveStandGepauzeerd = await roepAan('POST /api/owner/verbinden/knooppunt/status', eigenaarA, {});
    const toegangTijdensPauze = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', uitgenodigdPending, {
      apparaatNaam: 'Телефон під час паузи',
      startSlot: false,
    });
    const leaseTijdensPauze = await roepAan('POST /api/owner/verbinden/quota/lease', operatorB, {
      periodeSleutel: periode,
      knooppuntId: 'edge-box-01',
      leaseSleutel: 'lease-tijdens-pauze',
      leaseBytes: 100,
    });
    const pauzeUit = await roepAan('POST /api/owner/verbinden/knooppunt/pauze', gastheerA, {
      knooppuntId: 'edge-box-01',
      hervat: true,
    });
    const liveStandHervat = await roepAan('POST /api/owner/verbinden/knooppunt/status', eigenaarA, {});
    const toegangNaHervat = await roepAan('POST /api/owner/verbinden/toegang/uitgeven', uitgenodigdPending, {
      apparaatNaam: 'Телефон після відновлення',
      startSlot: false,
    });

    check(
      'Вада №10: /knooppunt/pauze зупиняє живі слоти родини, блокує /toegang/uitgeven і /quota/lease кодом 409 KNOOPPUNT_GEPAUZEERD, віддає живий стан через /knooppunt/status і відновлюється за hervat: true',
      slotVoorPauze.tcpOpen === true
        && pauzeAan.status === 200
        && pauzeAan.data.gestopteSlotenAantal === 1
        && slotNaPauze.tcpOpen === false
        && liveStandGepauzeerd.status === 200
        && liveStandGepauzeerd.data.gepauzeerd === true
        && liveStandGepauzeerd.data.knooppuntGepauzeerd === true
        && toegangTijdensPauze.status === 409
        && toegangTijdensPauze.data.error === 'KNOOPPUNT_GEPAUZEERD'
        && leaseTijdensPauze.status === 409
        && leaseTijdensPauze.data.error === 'KNOOPPUNT_GEPAUZEERD'
        && pauzeUit.status === 200
        && pauzeUit.data.pauze.actief === false
        && liveStandHervat.status === 200
        && liveStandHervat.data.gepauzeerd === false
        && toegangNaHervat.status === 200,
    );
  } finally {
    zetMtgTestRunner(null);
    await stopAlleMtgSloten();
    await tcpRouteHulp.sluitAlles();
    pg.Pool.prototype.connect = origConnect;
    pg.Pool.prototype.query = origQuery;
    await closePool();
    if (origDbSys === undefined) delete process.env.DATABASE_URL_SYSTEM;
    else process.env.DATABASE_URL_SYSTEM = origDbSys;
    if (origDbApp === undefined) delete process.env.DATABASE_URL_APP;
    else process.env.DATABASE_URL_APP = origDbApp;
    if (origDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = origDb;
  }

  // =========================================================================
  // 4. Узгодженість клієнтських і вхідних контрактів (Вади №9, №10, LF та мовний закон)
  // =========================================================================
  const overdrachtSrc = readFileSync(resolve('backend/eigenaar-sessie-overdracht.ts'), 'utf8');
  const emailRoutesSrc = readFileSync(resolve('backend/email-bevestiging-routes.ts'), 'utf8');
  const startSrc = readFileSync(resolve('server/start.ts'), 'utf8');
  const appSrc = readFileSync(resolve('src/VerenigdDienstApp.tsx'), 'utf8');
  const connectPaginaSrc = readFileSync(resolve('src/verbinden/VerbindenFamiliePagina.tsx'), 'utf8');
  const huisPaginaSrc = readFileSync(resolve('src/huis/HuisPagina.tsx'), 'utf8');
  const canoniekBron = readFileSync(resolve('public/canonical-service.js'), 'utf8');

  const draaiCanoniekMetMeta = (metaDomein: string, loc: Record<string, string>) => {
    const leeg: unknown = new Proxy(function leegFn() { /* заглушка */ }, {
      get: (_d, k) =>
        k === Symbol.iterator
          ? function* () { /* порожній ітератор */ }
          : k === Symbol.toPrimitive
            ? () => ''
            : k === 'then'
              ? undefined
              : leeg,
      apply: () => leeg,
      construct: () => leeg as object,
      set: () => true,
    });
    const doc = new Proxy(
      {
        querySelector: (sel: string) =>
          sel === 'meta[name="mr-public-domain"]' && metaDomein
            ? { getAttribute: (attr: string) => (attr === 'content' ? metaDomein : '') }
            : null,
        querySelectorAll: () => [],
      },
      { get: (o, k) => (k in o ? (o as Record<string | symbol, unknown>)[k] : leeg) },
    );
    const opgeslagen: Record<string | symbol, unknown> = {};
    const venster = new Proxy(opgeslagen, {
      get: (o, k) => (k in o ? o[k] : leeg),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
    vm.runInContext(
      canoniekBron,
      vm.createContext({
        window: venster,
        URL,
        URLSearchParams,
        document: doc,
        navigator: leeg,
        sessionStorage: leeg,
        localStorage: leeg,
        matchMedia: leeg,
        location: loc,
      }),
      { timeout: 1000 },
    );
    return opgeslagen.__TSV_CANONICAL_SERVICE__ as {
      domains: Record<string, string>;
      resolve: (l?: Record<string, string>) => { service: string; tab: string; production: boolean; onbekend: boolean };
      canonicalUrl: (t: string, tab?: string, lang?: string, o?: { explicitTab?: boolean }) => string;
    };
  };

  const standHttpsCs = draaiCanoniekMetMeta('stand.example', {
    protocol: 'https:',
    hostname: 'connect.stand.example',
    port: '',
    pathname: '/apparaten',
    search: '',
    hash: '',
    origin: 'https://connect.stand.example',
  });
  const standHttpCs = draaiCanoniekMetMeta('stand.example', {
    protocol: 'http:',
    hostname: 'connect.stand.example',
    port: '18196',
    pathname: '/apparaten',
    search: '',
    hash: '',
    origin: 'http://connect.stand.example:18196',
  });
  const standHttpIdRoute = standHttpCs.resolve({
    hostname: 'id.stand.example',
    port: '18196',
    pathname: '/',
    search: '',
  });
  const standHttpsRoute = standHttpsCs.resolve();
  const standHttpRoute = standHttpCs.resolve();

  check(
    'Вади №9 та №10 (вхід, PUBLIC_DOMAIN=stand.example і клієнтський інтерфейс): connect.stand.example та id.stand.example розпізнаються в HTTP і HTTPS режимах, вікно коду присутнє у VerenigdDienstApp, а жива пауза читає /knooppunt/status під захистом префікса anon:',
    /target\s*===\s*'connect'/.test(overdrachtSrc)
      && emailRoutesSrc.includes('FROM app.connect_familie_leden')
      && startSrc.includes('isEigenPubliekDomeinHost')
      && startSrc.includes('isHttpsVerzoekOpEigenDomein')
      && standHttpsCs.domains.connect === 'connect.stand.example'
      && standHttpsCs.domains.identity === 'id.stand.example'
      && standHttpsRoute.service === 'connect'
      && standHttpsRoute.tab === 'devices'
      && standHttpsRoute.production === true
      && standHttpsCs.canonicalUrl('connect', 'devices', 'uk', { explicitTab: true }) === 'https://connect.stand.example/apparaten'
      && standHttpRoute.service === 'connect'
      && standHttpRoute.tab === 'devices'
      && standHttpRoute.production === false
      && standHttpIdRoute.service === 'identity'
      && standHttpCs.canonicalUrl('connect', 'devices', 'uk', { explicitTab: true }) === 'http://connect.stand.example:18196/apparaten'
      && appSrc.includes('/api/verbinden/familie/aanvaarden')
      && appSrc.includes("data-connect-poort-aanvaarden='1'")
      && connectPaginaSrc.includes('/api/owner/verbinden/knooppunt/status')
      && connectPaginaSrc.includes("scope === 'anon' || scope.startsWith('anon:')")
      && connectPaginaSrc.includes("data-connect-knooppunt-hervat='1'")
      && huisPaginaSrc.includes('/api/owner/verbinden/knooppunt/status')
      && huisPaginaSrc.includes("scope === 'anon' || scope.startsWith('anon:')")
      && huisPaginaSrc.includes("data-huis-connect-hervat-knop='1'"),
  );

  const gecontroleerdeBestanden = [
    'migrations/0394_connect_familie_v1.sql',
    'migrations/rechten.sql',
    'zelf-hosten/docker-compose.zelf-hosten.yml',
    'server/start.ts',
    'server/platform/onbekend-pad.ts',
    'public/canonical-security.js',
    'public/canonical-service.js',
    'backend/verbinden-mtg-koppelaar.ts',
    'backend/verbinden-familie.ts',
    'backend/eigenaar-sessie-overdracht.ts',
    'backend/email-bevestiging-routes.ts',
    'backend/index.ts',
    'src/canoniek-dienst.ts',
    'src/canoniek-navigatie.ts',
    'src/aanmeld-omleiding.ts',
    'src/sessie-overdracht.ts',
    'src/aanmelden/EmailCodeInvoer.tsx',
    'src/aanmelden/AanmeldZonderGoogle.tsx',
    'src/VerenigdDienstApp.tsx',
    'src/verbinden/VerbindenFamiliePagina.tsx',
    'src/huis/HuisPagina.tsx',
    'tests/eenheid/verbinden-familie-20261230.test.ts',
    'tests/eenheid/verbinden-herstel-20261230.test.ts',
  ];
  const metCrlf = gecontroleerdeBestanden.filter((p) => readFileSync(resolve(p), 'utf8').includes('\r\n'));
  const metBom = gecontroleerdeBestanden.filter((p) => readFileSync(resolve(p), 'utf8').charCodeAt(0) === 0xfeff);
  const metVerbodenLetters = gecontroleerdeBestanden.filter((p) => RU_RE.test(readFileSync(resolve(p), 'utf8')));

  check(
    'Інженерні інваріанти та мовний закон: усі змінені файли використовують лише LF (\\n), не містять BOM і мають 0 заборонених літер поза українською абеткою',
    metCrlf.length === 0 && metBom.length === 0 && metVerbodenLetters.length === 0,
    `crlf=${metCrlf.join(',')}; bom=${metBom.join(',')}; letters=${metVerbodenLetters.join(',')}`,
  );

  return einde();
}
