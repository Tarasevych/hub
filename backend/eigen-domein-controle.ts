// DOMEIN-001, Віха 2, частина 2.6 — фонова перевірка DNS TXT власних доменів (cron.json «eigen-domein-controle»).
// DOMEIN-001, mijlpaal 2, deel 2.6 — achtergrondcontrole van DNS-TXT voor eigen domeinen.
//
// Що робить · Wat het doet:
//   • прапорець eigen-domeinen-v1 вимкнено = нічого не робить; vlag uit = niets;
//   • домен у стані 'wacht_op_txt', для якого запис _mijnruimte-bevestiging.<домен> містить його одноразовий маркер,
//     переходить у 'actief' з позначкою txt_bevestigd_op = now(); спускові обробники 0344 надсилають NOTIFY, і поріг
//     (server/platform/eigen-domein-lader.ts) одразу бачить новий домен;
//     een domein in 'wacht_op_txt' met het eigen token in TXT wordt 'actief' met txt_bevestigd_op = now();
//   • якщо в активного домену маркер зник, домен НЕ вимикається одразу (DNS іноді коливається): записується лише
//     tls_laatste_fout = 'TXT_ONTBREEKT'. Правило призупинення ухвалить власник пізніше.
//     verdwijnt het token bij een actief domein, dan wordt het NIET meteen uitgeschakeld; alleen tls_laatste_fout wordt gezet.
// Маркери не потрапляють у журнали й відповіді. · Tokens komen niet in logboeken of antwoorden.
import { Resolver } from 'node:dns/promises';
import { getPool } from '../server/platform/pg';

export const EIGEN_DOMEIN_CONTROLE_LIMIET = 200;
export const TXT_ONTBREEKT = 'TXT_ONTBREEKT';
export const bevestigingsNaam = (domeinAscii: string): string => `_mijnruimte-bevestiging.${domeinAscii}`;

/** Чи містить відповідь TXT точний маркер. Частини одного запису склеюються (RFC 7208, розділ 3.3). · Bevat TXT precies het token. */
export function txtBevatToken(records: readonly (readonly string[])[], token: string): boolean {
  if (!/^mr-domein-v1=[A-Za-z0-9_-]{43}$/.test(token)) return false;
  return records.some((delen) => delen.join('').trim() === token);
}

export type ControleRij = { id: string; domein_ascii: string; status: string; verificatie_token: string; tls_laatste_fout: string };
export type ControleBesluit = { id: string; actie: 'activeren' | 'fout_zetten' | 'fout_wissen' | 'niets' };

/** Чисте рішення для одного домену. · Zuivere beslissing voor één domein. */
export function besluitVoor(rij: ControleRij, gevonden: boolean | null): ControleBesluit {
  if (gevonden === null) return { id: rij.id, actie: 'niets' }; // DNS-fout: niets veranderen
  if (rij.status === 'wacht_op_txt') return { id: rij.id, actie: gevonden ? 'activeren' : 'niets' };
  if (rij.status === 'actief') {
    if (!gevonden && rij.tls_laatste_fout !== TXT_ONTBREEKT) return { id: rij.id, actie: 'fout_zetten' };
    if (gevonden && rij.tls_laatste_fout === TXT_ONTBREEKT) return { id: rij.id, actie: 'fout_wissen' };
  }
  return { id: rij.id, actie: 'niets' };
}

export type ControleBronnen = {
  vlagAan: () => Promise<boolean>;
  leesDomeinen: () => Promise<ControleRij[]>;
  zoekTxt: (naam: string) => Promise<string[][]>;
  pasToe: (besluit: ControleBesluit) => Promise<void>;
};

/** Один прохід. Повертає лише лічильники (без доменів і маркерів). · Eén ronde; alleen tellers. */
export async function eigenDomeinControleRonde(b: ControleBronnen): Promise<{ ok: boolean; overgeslagen?: string; gecontroleerd: number; geactiveerd: number; fouten: number; dnsFouten: number }> {
  const uit = { ok: true, gecontroleerd: 0, geactiveerd: 0, fouten: 0, dnsFouten: 0 };
  if (!(await b.vlagAan().catch(() => false))) return { ...uit, overgeslagen: 'VLAG_UIT' };
  for (const rij of await b.leesDomeinen()) {
    let gevonden: boolean | null;
    try {
      gevonden = txtBevatToken(await b.zoekTxt(bevestigingsNaam(rij.domein_ascii)), rij.verificatie_token);
    } catch (e) {
      const code = (e as { code?: string }).code;
      // Немає запису — це «не знайдено», а не збій DNS. · Geen record = niet gevonden, geen DNS-storing.
      gevonden = code === 'ENOTFOUND' || code === 'ENODATA' ? false : null;
      if (gevonden === null) uit.dnsFouten++;
    }
    uit.gecontroleerd++;
    const besluit = besluitVoor(rij, gevonden);
    if (besluit.actie === 'niets') continue;
    await b.pasToe(besluit);
    if (besluit.actie === 'activeren') uit.geactiveerd++;
    if (besluit.actie === 'fout_zetten') uit.fouten++;
  }
  return uit;
}

/** Справжні джерела: системна роль бази та системний розв'язувач DNS з тайм-аутом. · Echte bronnen. */
export function databaseControleBronnen(): ControleBronnen {
  const resolver = new Resolver({ timeout: 4000, tries: 2 });
  return {
    vlagAan: async () => {
      const { rows } = await getPool('systeem').query("SELECT aan FROM app.feature_flags WHERE sleutel = 'eigen-domeinen-v1'");
      return (rows[0] as { aan?: boolean } | undefined)?.aan === true;
    },
    leesDomeinen: async () => {
      const { rows } = await getPool('systeem').query(
        `SELECT id::text AS id, domein_ascii, status, verificatie_token, tls_laatste_fout FROM app.eigen_domeinen
          WHERE status IN ('wacht_op_txt', 'actief') ORDER BY bijgewerkt_op LIMIT ${EIGEN_DOMEIN_CONTROLE_LIMIET}`);
      return rows as ControleRij[];
    },
    zoekTxt: (naam) => resolver.resolveTxt(naam),
    pasToe: async (besluit) => {
      const pool = getPool('systeem');
      if (besluit.actie === 'activeren') await pool.query("UPDATE app.eigen_domeinen SET status = 'actief', txt_bevestigd_op = now(), tls_status = 'gereed_voor_uitgifte' WHERE id = $1 AND status = 'wacht_op_txt'", [besluit.id]);
      if (besluit.actie === 'fout_zetten') await pool.query("UPDATE app.eigen_domeinen SET tls_laatste_fout = $2 WHERE id = $1 AND status = 'actief'", [besluit.id, TXT_ONTBREEKT]);
      if (besluit.actie === 'fout_wissen') await pool.query("UPDATE app.eigen_domeinen SET tls_laatste_fout = '' WHERE id = $1 AND tls_laatste_fout = $2", [besluit.id, TXT_ONTBREEKT]);
    },
  };
}

/** Обробник cron.json «eigen-domein-controle». Ніколи не кидає виняток. · Cron-handler; gooit nooit. */
export const eigenDomeinControleCron = async (): Promise<{ statusCode: number; body: string }> => {
  try { return { statusCode: 200, body: JSON.stringify(await eigenDomeinControleRonde(databaseControleBronnen())) }; }
  catch (e) { return { statusCode: 200, body: JSON.stringify({ ok: false, reden: (e as Error).message.slice(0, 120) }) }; }
};
