// THINQ-001. Чисті перевірки адаптера й профілю. Мережі LG немає: fetch і DNS підмінено.
// Живий PAT тут не використовується.
import { thinqBasis, thinqPayload, thinqRegio, thinqUitProfiel, widgetVan } from '../../shared/thinq-model';
import { thinqBedienen, thinqBusiness, thinqInvoerGeldig, thinqOntdekken, thinqProef, thinqUrl } from '../../backend/huis-adapter-thinq';
import { INTEGRATIE_CATALOGUS } from '../../shared/huis-model';
import { INTEGRATIES } from '../../shared/integraties-catalogus';
import { REGISTER, registerVan } from '../../shared/integraties-register';

function checker(groep: string) {
  const resultaten: { naam: string; ok: boolean }[] = [];
  const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
  const einde = () => { const mis = resultaten.filter((r) => !r.ok).length; console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (${groep})`); return mis ? 1 : 0; };
  return { check, einde };
}

const PAT = 'pat-test-waarde-die-niet-echt-is-0123456789';
const CLIENT = '11111111-1111-4111-8111-111111111111';
const publiek = async () => [{ address: '1.1.1.1' }];

function antwoord(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export async function main(): Promise<number> {
  const { check, einde } = checker('thinq-001');
  check('BE, NL, UA → eic', thinqRegio('BE') === 'eic' && thinqRegio('nl') === 'eic' && thinqRegio('UA') === 'eic');
  check('US → aic, KR → kic', thinqRegio('US') === 'aic' && thinqRegio('KR') === 'kic');
  check('невідома країна не стає eic', thinqRegio('ZZ') === null && thinqBasis('ZZ') === null);
  check('порожній PAT не викликає мережу', thinqInvoerGeldig({ pat: '   ', land: 'BE', clientId: CLIENT }) === 'PAT_ONGELDIG');
  check('PAT із пробілом відхилено', thinqInvoerGeldig({ pat: `${PAT} x`, land: 'BE', clientId: CLIENT }) === 'PAT_ONGELDIG');
  check('Business не має шлюзу', thinqBusiness().fout === 'PARTNER_VEREIST');

  let викликів = 0;
  const fetchImpl: typeof fetch = async (input) => {
    викликів++;
    const url = String(input);
    if (url.endsWith('/devices')) return antwoord(200, { response: [{ deviceId: 'd1', online: true, deviceInfo: { alias: 'Холодильник', deviceType: 'DEVICE_REFRIGERATOR', modelName: 'X' } }] });
    if (url.endsWith('/profile')) return antwoord(200, { response: { property: {
      operation: { power: { mode: ['r', 'w'], type: 'enum', value: { r: ['POWER_ON', 'POWER_OFF'], w: ['POWER_ON', 'POWER_OFF'] } } },
      temperature: { target: { mode: ['r', 'w'], type: 'range', unit: '°C', value: { r: { min: 1, max: 7 }, w: { min: 1, max: 7 } } } },
      door: { lock: { mode: ['r', 'w'], type: 'enum', value: { r: ['LOCK', 'UNLOCK'], w: ['LOCK', 'UNLOCK'] } } },
      air: { smoke: { mode: ['r'], type: 'enum', value: { r: ['SMOKE', 'CLEAR'] } } },
      other: { note: { type: 'string', value: 'не профіль' } },
    } } });
    if (url.endsWith('/state')) return antwoord(200, { response: { operation: { power: 'POWER_OFF' }, temperature: { target: 3 }, door: { lock: 'LOCK' } } });
    return antwoord(404, {});
  };
  const net = { fetchImpl, lookup: publiek };
  const proef = await thinqProef({ pat: PAT, land: 'BE', clientId: CLIENT }, net);
  check('проба розгортає response і не пише PAT у результат', proef.ok === true && proef.ok && proef.regio === 'eic' && proef.aantal === 1 && !JSON.stringify(proef).includes(PAT));

  const ontdekt = await thinqOntdekken({ pat: PAT, land: 'BE', clientId: CLIENT }, net);
  const app = ontdekt.ok ? ontdekt.apparaten[0] : undefined;
  const schakelaar = app?.mogelijkheden.find((m) => m.soort === 'aan_uit');
  const temp = app?.mogelijkheden.find((m) => m.soort === 'doeltemperatuur');
  const slot = app?.mogelijkheden.find((m) => m.soort === 'vergrendeld');
  const rook = app?.mogelijkheden.find((m) => m.soort === 'rook');
  check('профіль дає вимикач і ціль, не з назви холодильника', Boolean(schakelaar?.schrijven) && temp?.schrijven === true && temp?.bereik?.[0] === 1);
  check('замок лише читання і критичний навіть якщо mode має w', slot?.schrijven === false && slot?.kritiek === true && slot?.lezen === true);
  check('дим без запису', rook?.schrijven === false && rook?.kritiek === true);
  check('поле без mode не стає можливістю', !app?.mogelijkheden.some((m) => m.klasse?.includes('note')));
  check('online true лише бо джерело сказало true', app?.online === true);
  check('вимкнено лише бо стан POWER_OFF', app?.toestanden.find((t) => t.kenmerk === 'aan')?.waarde === false);
  check('час виміру пристрою не вигадано', app?.toestanden.every((t) => t.waargenomenOp === null) === true);
  check('віджет вимикача — не бренд', widgetVan('aan_uit') === 'schakelaar' && widgetVan('temperatuur') === 'meting');
  const payload = thinqPayload(schakelaar?.klasse, 'aan_uit', { aan: true });
  check('команда лише з профілю', JSON.stringify(payload) === JSON.stringify({ operation: { power: 'POWER_ON' } }));
  check('без класу команди немає', thinqPayload(undefined, 'aan_uit', { aan: true }) === null);
  check('замок не має payload', thinqPayload(slot?.klasse, 'vergrendeld', { aan: true }) === null);

  const безПрофілю = thinqUitProfiel({ property: {} }, { operation: { power: 'POWER_ON' } });
  check('без профілю немає кнопки навіть якщо в стані POWER_ON', безПрофілю.mogelijkheden.length === 0 && безПрофілю.toestanden.length === 0);

  const gelezen = thinqUitProfiel({ property: { operation: { power: { mode: ['r'], type: 'enum', value: { r: ['POWER_ON', 'POWER_OFF'] } } } } }, { operation: { power: 'POWER_ON' } });
  const knop = gelezen.mogelijkheden.find((m) => m.soort === 'aan_uit');
  check('читання POWER_ON без кнопки', knop?.schrijven === false && knop?.lezen === true && gelezen.toestanden.find((t) => t.kenmerk === 'aan')?.waarde === true);

  const geweigerd = await thinqProef({ pat: PAT, land: 'BE', clientId: CLIENT }, { fetchImpl: async () => antwoord(401, { error: { message: PAT } }), lookup: publiek });
  check('відхилений PAT не повертає тіло', geweigerd.ok === false && !JSON.stringify(geweigerd).includes(PAT) && !geweigerd.ok && geweigerd.fout === 'PAT_GEWEIGERD');

  const limiet = await thinqProef({ pat: PAT, land: 'BE', clientId: CLIENT }, { fetchImpl: async () => antwoord(429, { error: 'EXCEEDED_API_CALLS' }), lookup: publiek });
  check('ліміт не розкриває тіло', limiet.ok === false && !limiet.ok && limiet.fout === 'LIMIET');

  const kapot = await thinqProef({ pat: PAT, land: 'BE', clientId: CLIENT }, { fetchImpl: async () => antwoord(200, '{'), lookup: publiek });
  check('битий JSON — не успіх', kapot.ok === false && !kapot.ok && kapot.fout === 'ANTWOORD_ONGELDIG');

  let stuur = '';
  const bedien = await thinqBedienen({ pat: PAT, land: 'BE', clientId: CLIENT, deviceId: 'd1', klasse: schakelaar?.klasse, soort: 'aan_uit', waarde: { aan: false } }, { fetchImpl: async (_u, init) => { stuur = String(init?.body || ''); return antwoord(200, {}); }, lookup: publiek });
  check('запис іде як POWER_OFF і PAT не в тілі', bedien.ok === true && stuur.includes('POWER_OFF') && !stuur.includes(PAT));

  const slotBedien = await thinqBedienen({ pat: PAT, land: 'BE', clientId: CLIENT, deviceId: 'd1', klasse: slot?.klasse, soort: 'vergrendeld', waarde: { aan: false } }, { fetchImpl: async () => { throw new Error('не має викликати'); }, lookup: publiek });
  check('замок не вирушає в мережу', slotBedien.ok === false && slotBedien.fout === 'NIET_SCHRIJFBAAR');

  const privé = await thinqUrl('https://127.0.0.1/devices', publiek);
  const чужий = await thinqUrl('https://evil.example/devices', publiek);
  const http = await thinqUrl('http://api-eic.lgthinq.com/devices', publiek);
  const dnsPrivé = await thinqUrl('https://api-eic.lgthinq.com/devices', async () => [{ address: '10.1.2.3' }]);
  check('приватна й чужа адреса відхилені', privé.ok === false && чужий.ok === false && http.ok === false && dnsPrivé.ok === false);
  check('fetch для відхиленого PAT не обов’язковий для порожнього', викликів > 0);
  check('дім: лише Home Assistant «beschikbaar»', INTEGRATIE_CATALOGUS.filter((k) => k.stand === 'beschikbaar').map((k) => k.id).join() === 'home-assistant');
  check('ThinQ Personal у домі — beperkt, Business — niet_ondersteund', INTEGRATIE_CATALOGUS.find((k) => k.id === 'lg-thinq')?.stand === 'beperkt' && INTEGRATIE_CATALOGUS.find((k) => k.id === 'lg-thinq-business')?.stand === 'niet_ondersteund');
  check('каталог сайту: klaar лише якщо реєстр werkend', INTEGRATIES.filter((i) => i.status === 'klaar').every((i) => registerVan(i.id)?.uitvoering === 'werkend'));
  check('binnenkort без кнопки з’єднання', INTEGRATIES.filter((i) => i.status === 'binnenkort').every((i) => !i.doel && !i.levend));
  check('реєстр має рядок на кожну картку', REGISTER.length === INTEGRATIES.length && registerVan('lg-thinq')?.uitvoering === 'werkend' && registerVan('lg-thinq-business')?.uitvoering === 'basis');
  return einde();
}
