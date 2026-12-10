// PROACTIEF-002 (10.12.2026) — echte status van de drie analysemotoren (route «motor/status» en overzicht.motoren).
// regels = altijd «werkt»; ollama = GET /api/tags op de eigen Ollama-server (bereikbaar? model aanwezig?); extern = eigen sleutel
// in de kluis (zonder sleutel «geen-sleutel»; met sleutel «werkt», en zolang de toestemming «analyse.extern» ontbreekt zegt
// detail dat er nog niets naar buiten gaat). Geen «binnenkort»: alle drie zijn gebouwd. Nooit stil een andere motor.
import type { Q } from './poort';
import { actieveToestemming } from './toestemming';
import { ollamaGezondheid } from './motor-ollama';
import { heeftEigenSleutel } from './motor-extern';
import { SERVICE_HOSTS } from '../deployment-identiteit';
import { AI_AANBIEDERS, AI_AANBIEDER_BIJ_ID, type AiAanbiederId } from '../../shared/ai-aanbieders';
import { MOTOREN, type Instelling, type MotorBeschikbaarheid, type MotorId, type MotorInfo, type MotorStatus, type Tweetalig } from '../../shared/proactief/model';
import { motorInfoMet } from '../../shared/proactief/teksten';
import { INTERNE_STATUS_TEKST, contractCode, type InterneMotorStatus } from './aanvulling';

/** Bestaande schermen waar de mens het regelt (volledige adressen, want ze staan op andere subdomeinen):
 *  Ollama-motoren: tabblad «Технічне» van «Підключення ШІ» (src/agenten/TechVerbindingen.tsx → DienstMotoren);
 *  eigen sleutel: de kluis van de API-dienst (src/ApiPlatformWeergave.tsx, tab «vault»; ?doel= kiest het doel vooraf). */
export const instellenPadOllama = (): string => 'https://' + SERVICE_HOSTS.mcp + '/agents#technisch';
export const instellenPadSleutel = (aanbieder?: AiAanbiederId | null): string =>
  'https://' + SERVICE_HOSTS.api + '/vault' + (aanbieder && /^[a-z0-9-]+$/.test(aanbieder) ? '?doel=' + aanbieder : '');

/** Interne meting met de toestand die de server nodig heeft (bv. voor afronden). */
export type MotorMeting = MotorStatus & { intern: InterneMotorStatus; aanbieder?: AiAanbiederId };

const metDetail = (basis: Tweetalig, extra?: string): Tweetalig => (extra ? [basis[0] + ' (' + extra + ')', basis[1] + ' (' + extra + ')'] : basis);

export async function motorMetingen(q: Q, userId: string, instelling: Instelling, nu: number, opnieuw = false): Promise<MotorMeting[]> {
  const uit: MotorMeting[] = [];
  for (const motor of MOTOREN) {
    if (motor === 'regels') {
      uit.push({ motor, code: 'werkt', intern: 'klaar', instellenPad: null, gecontroleerdOp: nu, detail: ['Правила виконуються на вашому сервері, назовні нічого не йде.', 'De regels draaien op uw eigen server; er gaat niets naar buiten.'] });
    } else if (motor === 'ollama') {
      const g = await ollamaGezondheid(nu, opnieuw);
      const wat = [g.host, g.model].filter(Boolean).join(', ');
      uit.push({ motor, code: contractCode(g.status), intern: g.status, instellenPad: g.status === 'klaar' ? null : instellenPadOllama(), gecontroleerdOp: nu, detail: metDetail(INTERNE_STATUS_TEKST[g.status], wat) });
    } else {
      // De gekozen aanbieder; anders de eerste waarvoor de mens een eigen sleutel heeft.
      let aanbieder: AiAanbiederId | null = null;
      if (instelling.externAanbieder) { if (await heeftEigenSleutel(userId, instelling.externAanbieder)) aanbieder = instelling.externAanbieder; }
      else for (const a of AI_AANBIEDERS) if (await heeftEigenSleutel(userId, a.id)) { aanbieder = a.id; break; }
      const toestemming = aanbieder ? await actieveToestemming(q, userId, 'analyse', 'analyse.extern', nu) : null;
      const intern: InterneMotorStatus = !aanbieder ? 'geen-sleutel' : toestemming ? 'klaar' : 'geen-toestemming';
      const naam = aanbieder ? AI_AANBIEDER_BIJ_ID[aanbieder]?.naamNl || aanbieder : '';
      uit.push({ motor, code: contractCode(intern), intern, ...(aanbieder ? { aanbieder } : {}), instellenPad: intern === 'geen-sleutel' ? instellenPadSleutel(instelling.externAanbieder) : null, gecontroleerdOp: nu, detail: metDetail(INTERNE_STATUS_TEKST[intern], naam) });
    }
  }
  return uit;
}

/** Naar buiten: precies de vorm van het contract (zonder interne velden). */
export const naarContract = (m: MotorMeting): MotorStatus => ({ motor: m.motor, code: m.code, ...(m.detail ? { detail: m.detail } : {}), instellenPad: m.instellenPad, gecontroleerdOp: m.gecontroleerdOp });

export const beschikbaarheidUit = (s: readonly MotorStatus[]): Record<MotorId, MotorBeschikbaarheid> => {
  const b: Record<MotorId, MotorBeschikbaarheid> = { regels: 'niet-ingericht', ollama: 'niet-ingericht', extern: 'niet-ingericht' };
  for (const m of s) b[m.motor] = m.code === 'werkt' ? 'beschikbaar' : 'niet-ingericht';
  return b;
};
export const motorInfo = (s: readonly MotorStatus[]): MotorInfo[] => motorInfoMet(beschikbaarheidUit(s));
