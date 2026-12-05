// Випробування єдиного конвеєра завантаження → схвалення → встановлення. Nederlands: pure pijplijnlogica.
import { volgendeActie, beoordeelConflict, keuzeGeldig, versieStatussen, downloadLabel, githubFoutUitleg } from '../../shared/uitrol-pijplijn';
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
  const ids = (v: string, g: Array<{ versie: string; status: string }>, extra = {}) => versieStatussen(v, { geinstalleerdVersie: 'B', geschiedenis: g, opServer: false, isNieuwste: false, ...extra }).map((x) => x.id);
  check('statussen: huidig', ids('B', [{ versie: 'B', status: 'geinstalleerd' }]).includes('huidig'));
  check('statussen: eerder geïnstalleerd', ids('A', [{ versie: 'A', status: 'geinstalleerd' }]).includes('eerder'));
  check('statussen: tussenliggend nooit geïnstalleerd', ids('A', []).join() === 'overgeslagen');
  check('statussen: nieuwer zonder poging', ids('C', []).join() === 'nieuwer');
  check('statussen: afgewezen + mislukt + geannuleerd', ids('A', [{ versie: 'A', status: 'geweigerd' }, { versie: 'A', status: 'mislukt' }, { versie: 'A', status: 'afgebroken' }]).join() === 'afgewezen,mislukt,afgebroken');
  check('statussen: op server en nieuwste', ids('C', [], { opServer: true, isNieuwste: true }).join() === 'opserver,nieuwer,nieuwste');
  check('downloadlabel: nieuwste', downloadLabel('C', { geinstalleerdVersie: 'B', nieuwste: 'C', nieuwerAantal: 0 })[0].includes('найновішу'));
  check('downloadlabel: niet de nieuwste', !downloadLabel('B2', { geinstalleerdVersie: 'B', nieuwste: 'C', nieuwerAantal: 1 })[0].includes('найновішу') && downloadLabel('A', { geinstalleerdVersie: 'B', nieuwste: 'C', nieuwerAantal: 2 })[0].includes('повернення'));
  const f = githubFoutUitleg('GITHUB_HTTP_403');
  check('403: uitleg met stap en tijdelijk', f.tijdelijk && f.wat[0].includes('403') && f.stap[0].length > 30 && f.stap[1].length > 30 && !/[ЁёЪъЫыЭэ]/.test(f.wat[0] + f.stap[0]));
  return einde();
}
