// MELDINGEN-UX-001 (15.11.2026): twee panelen bij de bel — compacte panel en zwevend venster — met één wissel op dezelfde plek
// (vlak voor ✕) in beide richtingen; de keuze in de accountvoorkeuren (alle subdomeinen), niet meer alleen localStorage per
// subdomein; kaarten in het venster krimpen niet meer tot smalle stroken; venster opent onder de bel.
// MELDINGEN-UX-001: дві панелі біля дзвіночка з однаковим перемикачем; вибір вигляду в налаштуваннях облікового запису; картки не стискаються.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import { normaliseerMeldingen } from '../../shared/menu-meldingen-voorkeuren';
import { MELDING_TYPE_IDS, standaardTypeVoorkeur, type MeldingType } from '../../shared/melding-typen';
import { menselijkeTitel, tegelKleur } from '../../src/meldingen/zweefmelding-weergave';

const lees = (rel: string) => readFileSync(resolve(rel), 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('meldingen-ux-001-20261115');

  // 1. Voorkeur «paneel»: geldige waarden blijven, onzin en ontbreken = geen keuze (oude opslag ongewijzigd).
  check('voorkeur: venster blijft venster', normaliseerMeldingen({ paneel: 'venster' }).paneel === 'venster');
  check('voorkeur: compact blijft compact', normaliseerMeldingen({ paneel: 'compact' }).paneel === 'compact');
  check('voorkeur: onbekende waarde valt weg', !('paneel' in normaliseerMeldingen({ paneel: 'zwevend' })));
  check('voorkeur: oude opslag zonder veld krijgt geen standaard (terugval op localStorage)', !('paneel' in normaliseerMeldingen({})));
  const soorten = normaliseerMeldingen({ paneel: 'venster', soorten: { post: { geluid: false } } });
  check('voorkeur: types blijven bewaard naast paneel', soorten.soorten.post.geluid === false);

  // 2. Opslag: de keuze leest eerst de accountvoorkeur en schrijft ze ook weg.
  const opslag = lees('src/meldingen/ecosysteem/ecosysteem-opslag.ts');
  check('opslag: leest zijbalk meldingen.paneel vóór localStorage', /zijbalkVoorkeuren\(\)\.meldingen\.paneel[\s\S]{0,200}localStorage\.getItem\(STAND_SLEUTEL\)/.test(opslag));
  check('opslag: zet de keuze in de accountvoorkeuren', /zetZijbalk\(\(cur\) => \(\{ \.\.\.cur, meldingen: \{ \.\.\.cur\.meldingen, paneel: actief \? 'venster' : 'compact' \}/.test(opslag));
  check('opslag: luistert naar wijzigingen van de voorkeuren', opslag.includes('abonneerZijbalk('));

  // 3. Wissel in beide richtingen op dezelfde plek: vlak voor ✕.
  const v2 = lees('src/meldingen/v2/MeldingenV2.tsx');
  const portaal = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  const centrum = lees('src/CanoniekMeldingencentrum.tsx');
  check('compact: knop «Вікно» vlak voor ✕', /data-qa-id='melding-vorm-venster'[\s\S]{0,700}aria-label=\{t\('Закрити', 'Sluiten'\)\}/.test(v2));
  check('compact: geen «Згорнути»-knop met Minimize2 meer als sluitknop', !/Minimize2/.test(v2));
  check('venster: knop «Компактно» vlak voor ✕', /data-qa-id='melding-vorm-compact'[\s\S]{0,900}aria-label=\{t\('Закрити', 'Sluiten'\)\}/.test(portaal));
  check('venster: oude knop «Компактно біля дзвоника» onderaan weg', !portaal.includes('Компактно біля дзвоника'));
  check('centrum: verenigde MeldingenPortaal krijgt compactBijBel en schaal-callbacks', /compactBijBel=\{weergaveKeuze\.schaal \? weergaveKeuze\.schaal === 'compact' : !vensterModusActief\}/.test(centrum) && centrum.includes('onOpenVensterModus={() => { zetEcosysteemModusActief(true); setPanelOpen(true); }}'));
  check('portaal: «Вікно» en «Компактно» wisselen intern zonder dubbel venster', portaal.includes("data-qa-id='melding-vorm-venster-puls'") && portaal.includes("data-qa-id='melding-vorm-compact'"));
  check('wissel heeft uitleg hoe terug te gaan (uk)', v2.includes('Повернутися — кнопкою «Компактно» у вікні') && portaal.includes('Повернутися до вікна — кнопкою «Вікно»'));

  // 4. Venster: korte titel, twee groottes in plaats van vier, opent onder de bel.
  check('venster: titel «Сповіщення» (geen afgekapte lange titel)', portaal.includes("<strong>{t('Сповіщення', 'Meldingen')}</strong>") && !portaal.includes('Центр подій і сповіщень'));
  check('venster: standaardplek → altijd verankerd aan de zichtbare bel via berekenPaneelPositieBijBel', portaal.includes('berekenPaneelPositieBijBel({') && portaal.includes('vindZichtbareBel()') && !portaal.includes('g.x !== 24 || g.y !== 72'));

  // 5. CSS: kaarten krimpen niet, tabs/chips zonder eigen horizontale schuifbalk.
  const css = lees('src/meldingen/ecosysteem/meldingen-ecosysteem.css');
  const blok = (sel: string) => (css.match(new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`)) || [])[1] || '';
  check('css: stroomkolom is flex-kolom (geen grid dat rijen samendrukt)', /display: flex;/.test(blok('.mel-stroom-kolom')) && /flex-direction: column/.test(blok('.mel-stroom-kolom')));
  check('css: kaarthouder krimpt nooit', /flex: 0 0 auto/.test(blok('.mel-veeg-houder')));
  check('css: tabs lopen door (wrap), geen overflow-x', /flex-wrap: wrap/.test(blok('.mel-tabs')) && !/overflow-x/.test(blok('.mel-tabs')));
  check('css: kanaalchips lopen door (wrap), geen overflow-x', /flex-wrap: wrap/.test(blok('.mel-kanaal-chips')) && !/overflow-x/.test(blok('.mel-kanaal-chips')));
  check('css: «Вікно» ook in het klassieke paneel gestyled (globaal bestand)', lees('src/canoniek-meldingencentrum.css').includes('.canonical-notification-panel .mv2-vorm-schakel'));

  // 6. Regels: «Загальне» = de meest gekozen instelling; een type met een eigen keuze volgt niet meer.
  const { algemeneInstelling, volgtAlgemeen } = await import('../../src/meldingen/voorkeur-algemeen');
  const ids = MELDING_TYPE_IDS.slice(0, 3) as MeldingType[];
  const std = standaardTypeVoorkeur();
  const alg = algemeneInstelling({ [ids[0]]: std, [ids[1]]: std, [ids[2]]: { ...std, geluid: false, seconden: 10 } } as never, ids);
  check('regels: algemeen = meerderheid (спливає і звук, 2 с)', alg.weergave === 'beide' && alg.duur === '0', JSON.stringify(alg));
  check('regels: standaardtype volgt algemeen', volgtAlgemeen(std, alg));
  check('regels: eigen geluid/duur volgt niet', !volgtAlgemeen({ ...std, geluid: false, seconden: 10 }, alg));
  check('regels: verborgen type met dezelfde duur volgt nog wel (geen «Своє»)', volgtAlgemeen({ ...std, tonen: false }, alg));
  check('regels: «Доки не закрию» telt als eigen duur', !volgtAlgemeen({ ...std, vast: true }, alg));
  const leeg = algemeneInstelling({}, ids);
  check('regels: zonder opslag → standaard', leeg.weergave === 'beide' && leeg.duur === '0');

  // 7. Спливне вікно: code uit de titel naar details, agent → logo, hoofdletter.
  const a = menselijkeTitel('Claude: доступ до пошти обмежено (AI_NIET_TOEGESTAAN)');
  check('toast: code gaat uit de titel', a.titel === 'Доступ до пошти обмежено' && a.code === 'AI_NIET_TOEGESTAAN', JSON.stringify(a));
  check('toast: agent herkend met logo', a.agent?.naam === 'Claude' && a.agent.logo === 'claude');
  const b = menselijkeTitel('Новий лист від Марії');
  check('toast: gewone titel blijft, geen gegokt logo', b.titel === 'Новий лист від Марії' && !b.code && !b.agent);
  check('toast: onbekende naam vooraan is geen agent', !menselijkeTitel('Марія: привіт').agent && !menselijkeTitel('Note: test').agent);
  check('toast: code met vierkante haken en cijfers', menselijkeTitel('Збій [HTTP503]').code === 'HTTP503' || menselijkeTitel('Збій [E_TIME_OUT]').code === 'E_TIME_OUT');
  check('toast: lege tekst valt niet om', menselijkeTitel('').titel === '');
  check('toast: tegelkleur per onderdeel, onbekend → blauw', tegelKleur('identity') === 'rood' && tegelKleur('ai') === 'paars' && tegelKleur('iets') === 'blauw');
  const centrum2 = lees('src/CanoniekMeldingencentrum.tsx');
  check('toast: geen vaste «Пауза…»-tekst meer, alleen voor schermlezers tijdens pauze', centrum2.split('\n').filter((r) => r.includes("t('Пауза")).every((r) => r.includes("className='mr-sr'")) && centrum2.includes("className='mr-sr'"));
  const css2 = lees('src/canoniek-meldingencentrum.css');
  check('toast: animatie uit bij prefers-reduced-motion', /prefers-reduced-motion:reduce\)\{[^}]*mr-toast/.test(css2));
  check('toast: eigen raster wint ook met has-action (telefoon)', css2.includes('.canonical-notification-toast.mr-toast.has-action{grid-template-columns:24px'));
  check('regels: kaarten krimpen niet in de compacte panel', /\.mv2-regels\{display:flex;flex-direction:column/.test(lees('src/meldingen/v2/meldingen-v2.css')));

  return einde();
}
