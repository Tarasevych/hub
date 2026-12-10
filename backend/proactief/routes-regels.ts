// PROACTIEF-002 (10.12.2026) — routes «regel/opslaan», «regel/stoppen» en «regel/nu» (stap 4). Poorten: routes.ts.
import { registreerHandlers, type Handler } from './routes';
import { fout, metGebruiker, nu } from './poort';
import { alleBronnen } from './bronnen';
import { leesInstelling } from './instellen';
import { regelNaarBuiten, regelVanId } from './opslag';
import { controleerRegel, controleerLeesrecht, slaRegelOp, stopRegel, vlagVanRegel } from './regels';
import { voerRegelUit } from './ronde';
import { rateLimit } from '../../server/platform/beveiliging';

const handlers: Record<string, Handler> = {
  'regel/opslaan': async (v) => {
    const inv = controleerRegel(v.b, await alleBronnen(v.userId), v.vlaggen);
    return metGebruiker(v.userId, async (q) => ({ regel: regelNaarBuiten(await slaRegelOp(q, v.userId, inv, nu())) }));
  },
  'regel/stoppen': async (v) => {
    if (typeof v.b.id !== 'string') fout('PROACTIEF_INVOER_ONGELDIG');
    return metGebruiker(v.userId, async (q) => ({ regel: regelNaarBuiten(await stopRegel(q, v.userId, String(v.b.id))) }));
  },
  'regel/nu': async (v) => {
    if (typeof v.b.id !== 'string') fout('PROACTIEF_INVOER_ONGELDIG');
    // Een controle leest post: hoogstens 6 keer per 10 minuten per mens.
    if (!(await rateLimit('proactief-nu:' + v.userId, 6, 600)).ok) fout('PROACTIEF_TE_VEEL_VERZOEKEN');
    const { regel, i } = await metGebruiker(v.userId, async (q) => {
      const r = await regelVanId(q, v.userId, String(v.b.id));
      if (!r) fout('PROACTIEF_REGEL_ONBEKEND');
      await controleerLeesrecht(q, v.userId, r!.bronnen, nu());
      return { regel: r!, i: await leesInstelling(q, v.userId) };
    });
    if (!v.vlaggen[vlagVanRegel(regel.soort)]) fout('PROACTIEF_VLAG_UIT');
    if (!i.motor) fout('PROACTIEF_MOTOR_NIET_GEKOZEN');
    return { uitslag: await voerRegelUit(v.userId, regel, i, nu()) };
  },
};
registreerHandlers(handlers);
export const REGEL_HANDLERS = handlers;
