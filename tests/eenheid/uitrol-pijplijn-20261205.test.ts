// Випробування єдиного конвеєра завантаження → схвалення → встановлення. Nederlands: pure pijplijnlogica.
import { volgendeActie, beoordeelConflict, keuzeGeldig } from '../../shared/uitrol-pijplijn';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-pijplijn-20261205');
  const alle = { uploaden: true, goedkeuren: true, installeren: true };
  check('geen voorstel + alle rechten: hoofdactie uploaden', volgendeActie(null, alle).stap === 'uploaden' && volgendeActie(null, alle).hoofd);
  check('zonder uploadrecht: geblokkeerd met reden', volgendeActie(null, { ...alle, uploaden: false }).stap === 'geblokkeerd');
  check('wacht op goedkeuring + recht: goedkeuren', volgendeActie({ id: 'a', versie: 'v', status: 'wacht-op-goedkeuring' }, alle).stap === 'goedkeuren');
  check('wacht op goedkeuring zonder recht: geblokkeerd', volgendeActie({ id: 'a', versie: 'v', status: 'wacht-op-goedkeuring' }, { ...alle, goedkeuren: false }).stap === 'geblokkeerd');
  check('goedgekeurd: installeren', volgendeActie({ id: 'a', versie: 'v', status: 'goedgekeurd' }, alle).stap === 'installeren');
  check('geïnstalleerd: klaar', volgendeActie({ id: 'a', versie: 'v', status: 'geinstalleerd' }, alle).stap === 'klaar');
  check('conflict: afwijkende basis', beoordeelConflict({ basis: 'b' }, 'a', []).soort === 'verouderd');
  check('conflict: upload bezig', beoordeelConflict({ basis: 'a' }, 'a', [{ id: 'x', versie: 'v1', status: 'uploaden' }]).soort === 'bezig');
  check('conflict: geen', beoordeelConflict({ basis: 'a' }, 'a', []).soort === 'geen');
  const c = beoordeelConflict({ basis: 'b' }, 'a', []);
  check('parallel vraagt toelichting', !keuzeGeldig(c, 'parallel', '') && keuzeGeldig(c, 'parallel', 'reden genoeg') && keuzeGeldig(c, 'herbouwen', ''));
  return einde();
}
