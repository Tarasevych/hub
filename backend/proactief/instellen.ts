// PROACTIEF-002 (10.12.2026) — instelling en wizard van de Proactieve AI-assistent.
// Besluit van de eigenaar (t525u): er is GEEN standaardkeuze. Motor, aanbieder en tijd van de briefing staan op null tot de mens
// kiest; ingesteld_op blijft null tot «Afronden» — zolang doet de assistent niets. Later altijd te wijzigen.
import type { Q } from './poort';
import { fout } from './poort';
import { schrijfJournaal } from './journaal';
import { instellingVan, leesInstellingRij } from './opslag';
import { toestemmingenVan } from './toestemming';
import { AI_AANBIEDER_BIJ_ID } from '../../shared/ai-aanbieders';
import {
  BRIEFING_TIJD_RE, afrondenBlokkade, isMotorId, toestemmingActief,
  type Instelling, type MotorBeschikbaarheid, type MotorId, type WizardStap,
} from '../../shared/proactief/model';
import { MOTOR_TEKST } from '../../shared/proactief/teksten';

export async function leesInstelling(q: Q, userId: string): Promise<Instelling> {
  return instellingVan(await leesInstellingRij(q, userId));
}

/** Gedeeltelijk opslaan (wizard en instellingen). Alleen velden die er zijn; ongeldige waarden → fout, nooit een stille vervanging. */
export async function slaInstellingOp(q: Q, userId: string, b: Record<string, unknown>, beschikbaarheid: Readonly<Record<MotorId, MotorBeschikbaarheid>>): Promise<Instelling> {
  const zet: string[] = [];
  const params: unknown[] = [userId];
  const veld = (kolom: string, waarde: unknown) => { params.push(waarde); zet.push(kolom + ' = $' + params.length); };
  if ('motor' in b) {
    if (!isMotorId(b.motor)) fout('PROACTIEF_INVOER_ONGELDIG');
    if (beschikbaarheid[b.motor as MotorId] !== 'beschikbaar') fout('PROACTIEF_MOTOR_NIET_BESCHIKBAAR');
    veld('analyse_motor', b.motor);
  }
  if ('externAanbieder' in b) {
    if (b.externAanbieder !== null && !(typeof b.externAanbieder === 'string' && b.externAanbieder in AI_AANBIEDER_BIJ_ID)) fout('PROACTIEF_AANBIEDER_NODIG');
    veld('extern_aanbieder', b.externAanbieder);
  }
  if ('briefingTijd' in b) {
    if (b.briefingTijd !== null && !(typeof b.briefingTijd === 'string' && BRIEFING_TIJD_RE.test(b.briefingTijd))) fout('PROACTIEF_INVOER_ONGELDIG');
    veld('briefing_tijd', b.briefingTijd);
  }
  if ('telegramTitels' in b) {
    if (typeof b.telegramTitels !== 'boolean') fout('PROACTIEF_INVOER_ONGELDIG');
    veld('telegram_titels', b.telegramTitels);
  }
  await q('INSERT INTO app.proactief_instelling (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  if (zet.length) {
    await q('UPDATE app.proactief_instelling SET ' + zet.join(', ') + ', bijgewerkt_op = now() WHERE user_id = $1', params);
    const i = await leesInstelling(q, userId);
    const motor = i.motor ? MOTOR_TEKST[i.motor].naam : (['не вибрано', 'niet gekozen'] as const);
    await schrijfJournaal(q, userId, { soort: 'instelling', samenvatting: ['Налаштування змінено. Рушій: ' + motor[0] + '; брифінг: ' + (i.briefingTijd ?? 'не вибрано') + '.', 'Instellingen gewijzigd. Motor: ' + motor[1] + '; briefing: ' + (i.briefingTijd ?? 'niet gekozen') + '.'] });
    return i;
  }
  return leesInstelling(q, userId);
}

export async function rondAf(q: Q, userId: string, beschikbaarheid: Readonly<Record<MotorId, MotorBeschikbaarheid>>, nu: number): Promise<Instelling> {
  await q('INSERT INTO app.proactief_instelling (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  const i = await leesInstelling(q, userId);
  const blok = afrondenBlokkade(i, await toestemmingenVan(q, userId), beschikbaarheid, nu);
  if (blok) fout(blok);
  await q('UPDATE app.proactief_instelling SET ingesteld_op = COALESCE(ingesteld_op, now()), bijgewerkt_op = now() WHERE user_id = $1', [userId]);
  await schrijfJournaal(q, userId, { soort: 'instelling', samenvatting: ['Перше налаштування завершено: асистент увімкнений у межах ваших дозволів.', 'Eerste inrichting afgerond: de assistent werkt binnen uw toestemmingen.'] });
  return leesInstelling(q, userId);
}

/** Eerstvolgende stap voor de wizard; null als de wizard klaar is. Alleen een hulp voor de interface, de server dwingt niets af. */
export async function wizardStap(q: Q, userId: string, i: Instelling, nu: number): Promise<WizardStap | null> {
  if (i.ingesteldOp != null) return null;
  if (i.bijgewerkt === 0) return 'welkom';
  if (!i.motor) return 'motor';
  const t = await toestemmingenVan(q, userId);
  if (!t.some((x) => x.recht === 'lezen.koppen' && toestemmingActief(x, nu))) return 'bronnen';
  return 'samenvatting';
}
