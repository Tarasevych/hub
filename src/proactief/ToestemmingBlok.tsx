// PROACTIEF-003 — één toestemming (bron × recht): naam, uitleg van de server, strijk met vijf termijnen, «!», «Зупинити», voortgang.
// Een keuze ≠ «Вимкнено» bij een recht met risico vraagt een verse bevestiging van de aanmelding: de server antwoordt
// STEP_UP_STRONG_REQUIRED, client.ts opent het bestaande venster «Підтвердіть доступ» op deze pagina en herhaalt het verzoek.
import type { ProactiefBron } from '../../shared/proactief/contract';
import { RECHT_NAAM, proactiefTekst as pt, rechtToelichting } from '../../shared/proactief/teksten';
import type { Recht, Taal } from '../../shared/proactief/model';
import { huidigeTermijnKeuze, termijnNaarVerzoek, vraagtStapOp } from './proactief-client';
import { TermijnKiezer, VoortgangTekst } from './TermijnKiezer';
import { UI } from '../../shared/proactief/teksten';
import { resterendTekst } from '../../shared/toestemming-termijn';
import type { ProactiefStaat } from './useProactief';

/** voorUit: wie dit blok toont, mag het intrekken eerst laten bevestigen als er iets anders mee uitgaat (UitschakelWaarschuwing). */
export function ToestemmingBlok({ s, taal, bron, recht, voorUit }: { s: ProactiefStaat; taal: Taal; bron: ProactiefBron; recht: Recht; voorUit?: (doe: () => Promise<unknown>) => void }) {
  const t = s.overzicht?.toestemmingen ?? [];
  const nu = Date.now();
  const waarde = huidigeTermijnKeuze(t, bron.id, recht, nu);
  const rij = t.find((x) => x.bron === bron.id && x.recht === recht && x.ingetrokkenOp == null);
  const sleutel = 'recht-' + bron.id + '-' + recht;
  const v = s.voortgang[sleutel];
  const kies = (k: Parameters<typeof termijnNaarVerzoek>[3]) => {
    const vz = termijnNaarVerzoek(t, bron.id, recht, k, nu);
    if (!vz) return;
    if (vz.naam === 'toestemming/verlenen') void s.doe(sleutel, 'toestemming/verlenen', vz.invoer);
    else if (voorUit) voorUit(() => s.doe(sleutel, 'toestemming/intrekken', vz.invoer));
    else void s.doe(sleutel, 'toestemming/intrekken', vz.invoer);
  };
  return <div className='pai-toestemming' data-pai-recht={recht} data-pai-bron={bron.id}>
    <div className='pai-rij'>
      <strong className='pai-groei'>{pt(RECHT_NAAM[recht], taal)}</strong>
      <span className='pai-klein'>{bron.label}</span>
      {!bron.bruikbaar && <span className='pai-badge' data-soort='let'>{pt(UI.bronNietBruikbaar, taal)}</span>}
    </div>
    <p className='pai-klein'>{rij ? pt(rij.uitleg, taal) : pt(rechtToelichting(recht), taal)}</p>
    <TermijnKiezer taal={taal} recht={recht} waarde={waarde} onKies={kies} bezig={v?.stand === 'bezig'} label={pt(RECHT_NAAM[recht], taal) + ' \u00b7 ' + bron.label}
      stand={rij && waarde !== 'uit' ? resterendTekst(rij.verlooptOp, nu, taal) : undefined} />
    {waarde === 'uit' && vraagtStapOp(recht, '7d') && <p className='pai-klein'>{pt(UI.stapOp, taal)}</p>}
    {!bron.bruikbaar && bron.reden && <p className='pai-klein'>{pt(bron.reden, taal)}</p>}
    <VoortgangTekst v={v} />
  </div>;
}
