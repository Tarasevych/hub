// Випробування єдиного конвеєра завантаження → схвалення → встановлення. Nederlands: pure pijplijnlogica.
import { volgendeActie, beoordeelConflict, bepaalVoorstelBasisCommit, keuzeGeldig, versieStatussen, downloadLabel, githubFoutUitleg } from '../../shared/uitrol-pijplijn';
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
  check('403: uitleg met stap en tijdelijk', f.tijdelijk && f.wat[0].includes('403') && f.stap[0].length > 30 && f.stap[1].length > 30 && !/[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/.test(f.wat[0] + f.stap[0]));
  const cBasis = '6'.repeat(40);
  const cOud = '4'.repeat(40);
  const basisDirect = bepaalVoorstelBasisCommit({ pakketMeta: { basisCommit: cBasis.toUpperCase() } }, cOud);
  check('voorstelbasis: pakketMeta.basisCommit gaat vóór BRON-COMMIT en geeft geen vals conflict', basisDirect === cBasis && beoordeelConflict({ basis: basisDirect }, cBasis, []).soort === 'geen');
  const basisHerkomst = bepaalVoorstelBasisCommit({ pakketMeta: { manifest: { herkomst: `git: Tarasevych/hub@feature/x (basis 20261224-150705 @ ${cBasis})` } } }, cOud);
  check('voorstelbasis: herkomst in manifest geeft exacte basis voor match én verouderd', basisHerkomst === cBasis && beoordeelConflict({ basis: basisHerkomst }, cBasis, []).soort === 'geen' && beoordeelConflict({ basis: basisHerkomst }, cOud, []).soort === 'verouderd');
  const basisVoorcontrole = bepaalVoorstelBasisCommit({ voorcontrole: { controles: [{ id: 'basis', niveau: 'ok' }] } }, cBasis);
  check('voorstelbasis: groene basis-voorcontrole voorkomt vals verouderd', basisVoorcontrole === cBasis && beoordeelConflict({ basis: basisVoorcontrole }, cBasis, []).soort === 'geen');
  const basisLeeg = bepaalVoorstelBasisCommit({ voorcontrole: { controles: [{ id: 'basis', niveau: 'fout' }] } }, cBasis);
  check('voorstelbasis: zonder basisCommit, herkomst of groene controle leeg (nooit BRON-COMMIT)', basisLeeg === '');
  return einde();
}
