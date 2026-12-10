// PROACTIEF-002 (10.12.2026) — status van de drie analysemotoren (route «motor/status» en overzicht.motoren).
// Eerlijk en echt gecontroleerd: regels = altijd klaar; ollama = GET /api/tags op de eigen server; extern = eigen sleutel in de kluis
// + toestemming «analyse.extern». Geen «binnenkort»: alle drie zijn gebouwd. Niets wordt stil vervangen door een andere motor.
import type { Q } from './poort';
import { actieveToestemming } from './toestemming';
import { ollamaGezondheid } from './motor-ollama';
import { heeftEigenSleutel } from './motor-extern';
import { AI_AANBIEDERS, type AiAanbiederId } from '../../shared/ai-aanbieders';
import { MOTOREN, type Instelling, type MotorBeschikbaarheid, type MotorId, type MotorInfo } from '../../shared/proactief/model';
import { motorInfoMet } from '../../shared/proactief/teksten';
import { MOTOR_STATUS_TEKST, beschikbaarheidVan, type MotorStatus } from '../../shared/proactief/aanvulling';

/** Waar de mens de volgende stap zet (paden op de site; de interface maakt er een knop van). */
export const MOTOR_ACTIE_LINK = { ollama: '/agents#technisch', sleutel: '/agents', privacy: '/proactief/privacy' } as const;

export async function motorStatussen(q: Q, userId: string, instelling: Instelling, nu: number, alleen?: MotorId): Promise<MotorStatus[]> {
  const uit: MotorStatus[] = [];
  for (const id of MOTOREN) {
    if (alleen && id !== alleen) continue;
    if (id === 'regels') {
      uit.push({ id, status: 'klaar', beschikbaarheid: 'beschikbaar', uitleg: ['Працює завжди: правила виконуються на вашому сервері.', 'Werkt altijd: de regels draaien op uw eigen server.'], actie: null, details: {}, gecontroleerdOp: nu });
    } else if (id === 'ollama') {
      const g = await ollamaGezondheid(nu);
      const actie = g.status === 'klaar' ? null : {
        tekst: (g.status === 'model-ontbreekt'
          ? ['Завантажте модель на сервер Ollama (команда «ollama pull …») або виберіть іншу модель у налаштуваннях рушіїв.', 'Laad het model op de Ollama-server («ollama pull …») of kies een ander model bij de motorinstellingen.']
          : g.status === 'onbereikbaar'
            ? ['Перевірте, що сервер Ollama запущено і адреса правильна, у налаштуваннях рушіїв сайту.', 'Controleer bij de motorinstellingen van de site of de Ollama-server draait en het adres klopt.']
            : ['Власник сайту додає рушій Ollama в налаштуваннях рушіїв (технічний простір).', 'De eigenaar van de site voegt een Ollama-motor toe bij de motorinstellingen (technische ruimte).']) as readonly [string, string],
        link: MOTOR_ACTIE_LINK.ollama,
      };
      uit.push({ id, status: g.status, beschikbaarheid: beschikbaarheidVan(id, g.status), uitleg: MOTOR_STATUS_TEKST[g.status], actie, details: { ...(g.host ? { host: g.host } : {}), ...(g.model ? { model: g.model } : {}) }, gecontroleerdOp: nu });
    } else {
      // Extern: de gekozen aanbieder, anders de eerste waarvoor de mens een eigen sleutel heeft.
      let aanbieder: AiAanbiederId | null = instelling.externAanbieder;
      if (aanbieder && !(await heeftEigenSleutel(userId, aanbieder))) aanbieder = null;
      if (!aanbieder && !instelling.externAanbieder) {
        for (const a of AI_AANBIEDERS) if (await heeftEigenSleutel(userId, a.id)) { aanbieder = a.id; break; }
      }
      const toestemming = aanbieder ? await actieveToestemming(q, userId, 'analyse', 'analyse.extern', nu) : null;
      const status = !aanbieder ? 'niet-ingericht' : toestemming ? 'klaar' : 'geen-toestemming';
      const actie = status === 'klaar' ? null : status === 'niet-ingericht'
        ? { tekst: ['Додайте свій особистий ключ постачальника AI у сховище ключів, тоді цей рушій стане доступним.', 'Voeg uw persoonlijke sleutel van een AI-aanbieder toe aan de sleutelkluis; dan wordt deze motor beschikbaar.'] as const, link: MOTOR_ACTIE_LINK.sleutel }
        : { tekst: ['Дайте окрему згоду «Передавати дані зовнішньому AI» (зі свіжим підтвердженням входу).', 'Geef de aparte toestemming «Gegevens naar een externe AI sturen» (met een verse login-bevestiging).'] as const, link: MOTOR_ACTIE_LINK.privacy };
      uit.push({ id, status, beschikbaarheid: beschikbaarheidVan(id, status), uitleg: MOTOR_STATUS_TEKST[status], actie, details: aanbieder ? { aanbieder } : {}, gecontroleerdOp: nu });
    }
  }
  return uit;
}

export const beschikbaarheidUit = (s: MotorStatus[]): Record<MotorId, MotorBeschikbaarheid> => {
  const b: Record<MotorId, MotorBeschikbaarheid> = { regels: 'niet-ingericht', ollama: 'niet-ingericht', extern: 'niet-ingericht' };
  for (const m of s) b[m.id] = m.beschikbaarheid;
  return b;
};
export const motorInfo = (s: MotorStatus[]): MotorInfo[] => motorInfoMet(beschikbaarheidUit(s));
