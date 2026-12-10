// PROACTIEF-002 (10.12.2026) — wat de backend van de Proactieve AI-assistent naast het contract nodig heeft.
// Het contract (shared/proactief, commit b78baf8e op de ouderbranch) kent sinds 10.12.2026 de route «motor/status» en de regel
// «advertenties»; hier staat alleen wat de server intern gebruikt: de fijnere metingen van de motoren en de bekende advertentiesites.
// Zuiver: geen Node, geen DOM.
import {
  ADVERTENTIE_SOORT, REGEL_SOORTEN, type AdvertentieCriteria, type MotorId, type MotorStatusCode, type RegelSoort, type Tweetalig,
} from '../../shared/proactief/model';

export type { AdvertentieCriteria };
export const REGEL_ADVERTENTIE = ADVERTENTIE_SOORT;
/** Vroeger een eigen uitbreiding; nu gewoon de regelsoorten van het contract. */
export type RegelSoortUitgebreid = RegelSoort;
export const isRegelSoortUitgebreid = (v: unknown): v is RegelSoort => typeof v === 'string' && (REGEL_SOORTEN as readonly string[]).includes(v);
export const MAX_ADVERTENTIE_WOORDEN = 20;

/** Bekende sites: naam en andere domeinen van dezelfde site (zo telt «2ememain.be» als «2dehands.be»). */
export const ADVERTENTIE_PLATFORMEN: readonly { id: string; naam: string; domeinen: readonly string[] }[] = [
  { id: 'immoweb', naam: 'Immoweb', domeinen: ['immoweb.be'] },
  { id: 'zimmo', naam: 'Zimmo', domeinen: ['zimmo.be'] },
  { id: 'immovlan', naam: 'Immovlan', domeinen: ['immovlan.be'] },
  { id: 'funda', naam: 'Funda', domeinen: ['funda.nl'] },
  { id: 'pararius', naam: 'Pararius', domeinen: ['pararius.nl', 'pararius.com'] },
  { id: '2dehands', naam: '2dehands', domeinen: ['2dehands.be', '2ememain.be'] },
  { id: 'marktplaats', naam: 'Marktplaats', domeinen: ['marktplaats.nl'] },
  { id: 'olx', naam: 'OLX', domeinen: ['olx.ua', 'olx.pl'] },
  { id: 'autoscout24', naam: 'AutoScout24', domeinen: ['autoscout24.be', 'autoscout24.nl', 'autoscout24.com', 'autoscout24.de'] },
  { id: 'gocar', naam: 'Gocar', domeinen: ['gocar.be'] },
  { id: 'facebook', naam: 'Facebook Marketplace', domeinen: ['facebook.com', 'facebookmail.com'] },
  { id: 'kapaza', naam: 'Kapaza', domeinen: ['kapaza.be'] },
  { id: 'vdab', naam: 'VDAB', domeinen: ['vdab.be'] },
  { id: 'indeed', naam: 'Indeed', domeinen: ['indeed.com', 'indeed.be', 'indeed.nl'] },
  { id: 'stepstone', naam: 'StepStone', domeinen: ['stepstone.be', 'stepstone.nl', 'stepstone.de'] },
  { id: 'jobat', naam: 'Jobat', domeinen: ['jobat.be'] },
  { id: 'linkedin', naam: 'LinkedIn', domeinen: ['linkedin.com'] },
];

// ---------------------------------------------------------------------------------------------- metingen van de motoren
/** Fijnere meting dan het contract: «uitgeschakeld» (beheerder zette de motor uit) en «geen-toestemming» (extern: sleutel er,
 * toestemming «analyse.extern» nog niet). Naar buiten gaat altijd de contractcode (contractCode). */
export const INTERNE_MOTOR_STATUSSEN = ['klaar', 'niet-ingericht', 'onbereikbaar', 'model-ontbreekt', 'geen-toestemming', 'uitgeschakeld', 'geen-sleutel', 'privacy-modus', 'limiet'] as const;
export type InterneMotorStatus = (typeof INTERNE_MOTOR_STATUSSEN)[number];
export function contractCode(s: InterneMotorStatus): MotorStatusCode {
  switch (s) {
    case 'klaar': case 'geen-toestemming': case 'limiet': return 'werkt';
    case 'onbereikbaar': return 'geen-verbinding';
    case 'model-ontbreekt': return 'model-ontbreekt';
    case 'geen-sleutel': return 'geen-sleutel';
    default: return 'niet-ingericht';
  }
}
export const INTERNE_STATUS_TEKST: Record<InterneMotorStatus, Tweetalig> = {
  klaar: ['Працює: перевірено щойно.', 'Werkt: zojuist gecontroleerd.'],
  'niet-ingericht': ['Ще не налаштовано.', 'Nog niet ingesteld.'],
  onbereikbaar: ['Налаштовано, але сервер зараз не відповідає.', 'Ingesteld, maar de server antwoordt nu niet.'],
  'model-ontbreekt': ['Сервер Ollama відповідає, але вибраної моделі на ньому немає.', 'De Ollama-server antwoordt, maar het gekozen model staat er niet op.'],
  'geen-toestemming': ['Ключ є. Перед першим запитом потрібна ваша окрема згода; доти назовні нічого не йде.', 'Er is een sleutel. Voor het eerste verzoek is uw aparte toestemming nodig; tot dan gaat er niets naar buiten.'],
  uitgeschakeld: ['Власник сайту вимкнув цей рушій.', 'De eigenaar van de site heeft deze motor uitgezet.'],
  'geen-sleutel': ['Немає вашого ключа постачальника AI.', 'Er is geen sleutel van u bij een AI-aanbieder.'],
  'privacy-modus': ['Режим приватності цього рушія дозволяє надсилати текст назовні; асистентові потрібен режим «Лише локально» або «Лише власний сервер». Змініть режим у налаштуваннях рушія.', 'De privacymodus van deze motor laat verzending naar buiten toe; de assistent vraagt «Alleen lokaal» of «Alleen eigen server». Wijzig de modus bij de motor.'],
  limiet: ['Денну межу запитів цього спільного рушія для вас на сьогодні вичерпано; наступна спроба завтра. Правило не зупинено.', 'De daglimiet van verzoeken van deze gedeelde motor is voor vandaag bereikt; morgen opnieuw. De regel is niet gestopt.'],
};
export const isMotor = (v: unknown, m: MotorId): boolean => v === m;
