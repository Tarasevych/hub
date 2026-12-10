// PROACTIEF-002 (10.12.2026) — ingang van de Proactieve AI-assistent voor backend/index.ts: routes en de cron-ronde.
// Modules van latere stappen registreren hun handlers via registreerHandlers en worden hier geïmporteerd (volgorde telt niet:
// proactiefRoutes zoekt de handler pas bij elk verzoek op).
import './routes-regels';
import './voorstellen';
import './briefing';
export { proactiefRoutes } from './routes';
export { proactiefCron } from './ronde';
