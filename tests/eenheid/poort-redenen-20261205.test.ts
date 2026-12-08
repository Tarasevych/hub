// Випробування: справжні причини відмови підтвердження (коди + кроки), політика прив’язки Telegram за вибором користувача,
// і ШІ-учасник у bouw/manifest.json (причина відхилення MANIFEST_ONGELDIG/zonderAi).
// Nederlands: echte weigeringsredenen met vervolgstap (uk/nl), Telegram-koppelbeleid naar keuze van de gebruiker, AI-deelnemer in het manifest.
import { readFileSync } from 'node:fs';
import { beoordeel, eisVan, eisZonderTelegram, INGEBOUWDE_ACTIES, werkelijkeEis } from '../../shared/telegram-aanmelden/beleid';
import { REDEN_CODES, REDEN_TEKSTEN, redenenTekst } from '../../shared/telegram-aanmelden/redenen';
import { valideerManifest } from '../../shared/uitrol-manifest';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('poort-redenen-20261205');
  check('elke reden-code heeft tekst uk en nl met vervolgstap', REDEN_CODES.every((c) => REDEN_TEKSTEN[c].wat.every((t) => t.length > 15) && REDEN_TEKSTEN[c].stap.every((t) => t.length > 15)));
  check('tekst bevat de code en geen Russische letters', REDEN_CODES.every((c) => { const t = redenenTekst([{ methode: 'passkey', code: c }], 'uk'); return t.includes(c) && !/[ЁёЪъЫыЭэ]/.test(t); }));
  for (const a of ['koppelen', 'ontkoppelen', 'koppeling-wijzigen']) {
    const s = INGEBOUWDE_ACTIES.find((x) => x.sleutel === a)!;
    const eis = werkelijkeEis(s, null);
    check(`${a}: passkey is niet verplicht, eigen alternatieven mogelijk`, !s.gevoelig && eis.some((alt) => alt.length === 1 && alt[0] === 'apparaat') && eis.some((alt) => alt.length === 1 && alt[0] === 'code'), JSON.stringify(eis));
    const zonderSleutel = beoordeel(eis, new Set(), new Set(['code']));
    check(`${a}: zonder passkey maar met geheime code → niet geblokkeerd`, !zonderSleutel.geblokkeerd && zonderSleutel.ontbreekt.join() === 'code', JSON.stringify(zonderSleutel));
    check(`${a}: niets beschikbaar → geblokkeerd met onbeschikbaar-lijst`, beoordeel(eis, new Set(), new Set()).geblokkeerd);
  }
  const kop = INGEBOUWDE_ACTIES.find((x) => x.sleutel === 'koppelen')!;
  const min = eisVan(kop.minimum);
  const metTg = werkelijkeEis(kop, 'telegram-of-passkey');
  check('koppelen met gekoppeld Telegram: Telegram blijft een optie (opgeslagen keuze blijft gelden)', metTg.some((alt) => alt.includes('telegram')), JSON.stringify(metTg));
  for (const k of ['telegram', 'telegram-en-passkey', 'telegram-of-passkey', 'alles'] as const) {
    const e = eisZonderTelegram(werkelijkeEis(kop, k, { codeVerplicht: true }), min);
    check(`koppelen zonder gekoppeld Telegram, keuze «${k}»: geen Telegram vereist (geen kring)`, e.length > 0 && e.every((alt) => !alt.includes('telegram')), JSON.stringify(e));
  }
  const tekst = redenenTekst([{ methode: 'telegram', code: 'TELEGRAM_STORING', inEis: true }, { methode: 'passkey', code: 'PASSKEY_GEEN_SLEUTEL' }, { methode: 'code', code: 'CODE_NIET_INGESTELD' }], 'uk', { vanGebruiker: true });
  check('tekst toont ALLE methoden met reden en een wijzig-link bij zelf ingestelde eis', tekst.includes('TELEGRAM_STORING') && tekst.includes('PASSKEY_GEEN_SLEUTEL') && tekst.includes('CODE_NIET_INGESTELD') && tekst.includes('aanmeldmethoden') && tekst.includes('(потрібен)'), tekst);
  const m = JSON.parse(readFileSync('bouw/manifest.json', 'utf8'));
  check('bouw/manifest.json bevat een AI-deelnemer en zonderAi is niet waar', m.deelnemers.some((d: { soort: string }) => d.soort === 'ai') && m.zonderAi !== true);
  const zonderAiLijst = valideerManifest(JSON.stringify({ ...m, versie: '20261205-100000', aangemaakt: '2026-12-05T10:00:00+01:00', herkomst: 'test-herkomst', deelnemers: [{ soort: 'mens', naam: 'Tarasevych', rollen: ['auteur'] }], zonderAi: false }), '20261205-100000');
  check('alleen een mens zonder zonderAi=true → fout «zonderAi» (de oude weigering is gedekt)', zonderAiLijst.fouten.some((f) => f.veld === 'zonderAi'));
  return einde();
}
