// Серверна служба розумного розпізнавання документів України та Бельгії, життєвих категорій і 4 рівнів важливості (CLOUD-002, КТ-2).
// Serverdienst voor slimme documentherkenning (Oekraïne en België), levenscategorieën en 4 urgentieniveaus zonder verzonnen termijnen.

import { randomBytes } from 'node:crypto';
import { error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  STANDAARD_CLOUD_CATEGORIEEN,
  type CloudBelangReden,
  type CloudBelangrijkheid,
  type CloudCategorie,
  type CloudDocumentSoort,
  type CloudHerkenningContact,
  type CloudHerkenningDatums,
  type CloudHerkenningResultaat,
  type CloudHerkenningStand,
} from '../shared/cloud-slimme-model';
import { evalueerActieveAutomatiseringenVoorBestand } from './cloud-automatiseringen';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import { noteerCloudGebeurtenis } from './cloud-gebeurtenissen';
import {
  cloudSql,
  isCloudSleutelGeslotenFout,
  kluisStand,
  maakBlindeZoekTokens,
  ontzegelCloudVeld,
  sleutelkluisGeslotenAntwoord,
  verzegelCloudVeld,
} from './cloud-opslag-versleuteling';
import { leesLadeBestandVoorDelen, pasCloudBestandOrganisatieToe } from './cloud-vnext-bestanden';
import { vnextFoutAntwoord } from './cloud-vnext-fout';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { meld } from './melder';
import { ladeOf, metLade } from './ruimte-cloud-agenda';
import { tekstUit } from './zoek/tekst-extractie';

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;
const PKCS7_SIGNED_DATA_OID = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02]);

const str = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

/** Перевірка контрольного розряду рахунку IBAN за стандартом ISO 13616 (залишок від ділення на 97 дорівнює 1). */
export function isGeldigIban(rauw: string): boolean {
  const schoon = String(rauw || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(schoon)) return false;
  const land = schoon.slice(0, 2);
  if (land === 'BE' && schoon.length !== 16) return false;
  if (land === 'UA' && schoon.length !== 29) return false;
  if (land === 'NL' && schoon.length !== 18) return false;
  const controle = Number(schoon.slice(2, 4));
  if (!Number.isInteger(controle) || controle < 2 || controle > 98) return false;

  const herordend = schoon.slice(4) + schoon.slice(0, 4);
  let cijfers = '';
  for (let i = 0; i < herordend.length; i += 1) {
    const code = herordend.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      cijfers += herordend[i];
    } else if (code >= 65 && code <= 90) {
      cijfers += String(code - 55);
    } else {
      return false;
    }
  }
  try {
    return BigInt(cijfers) % 97n === 1n;
  } catch {
    return false;
  }
}

/** Перевірка бельгійського структурованого призначення платежу OGM / VCS (modulo 97, при залишку 0 контрольні цифри — 97). */
export function controleerBelgischeOgm(rauw: string): { geformatteerd: string; geldig: boolean } | null {
  const cijfers = String(rauw || '').replace(/[^0-9]/g, '');
  if (cijfers.length !== 12) return null;
  const geformatteerd = `+++${cijfers.slice(0, 3)}/${cijfers.slice(3, 7)}/${cijfers.slice(7, 12)}+++`;
  const controle = Number(cijfers.slice(10, 12));
  if (!Number.isInteger(controle) || controle < 1 || controle > 97) {
    return { geformatteerd, geldig: false };
  }
  try {
    const basis = BigInt(cijfers.slice(0, 10));
    const rest = Number(basis % 97n);
    const verwacht = rest === 0 ? 97 : rest;
    return { geformatteerd, geldig: controle === verwacht };
  } catch {
    return { geformatteerd, geldig: false };
  }
}

function normaliseerIsoDatum(rauw: string): string | undefined {
  const t = rauw.trim();
  let j = 0;
  let m = 0;
  let d = 0;
  const mIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (mIso) {
    j = Number(mIso[1]);
    m = Number(mIso[2]);
    d = Number(mIso[3]);
  } else {
    const mEur = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(t);
    if (!mEur) return undefined;
    d = Number(mEur[1]);
    m = Number(mEur[2]);
    j = Number(mEur[3]);
  }
  if (j < 1990 || j > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const dt = new Date(Date.UTC(j, m - 1, d));
  if (dt.getUTCFullYear() !== j || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
  return `${String(j).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

type CamtUitslag = {
  iban: string;
  valuta: string;
  bedragCenten: number | null;
  richting: 'CRDT' | 'DBIT' | '';
  datum?: string;
  documentNummer: string;
};

/** Безпечний розбір банківської виписки ISO 20022 CAMT.053 XML з відсіканням обірваних файлів. */
export function ontleedCamt053(tekst: string): CamtUitslag | null {
  if (!/camt\.053|BkToCstmrStmt/i.test(tekst)) return null;
  if (!/<\/BkToCstmrStmt>/i.test(tekst) || !/<\/Document>/i.test(tekst)) {
    return { iban: '', valuta: '', bedragCenten: null, richting: '', documentNummer: '' };
  }
  const ibanMatch = /<IBAN>\s*([A-Z0-9\s]{12,36})\s*<\/IBAN>/i.exec(tekst);
  const ruweIban = ibanMatch ? ibanMatch[1].replace(/\s+/g, '').toUpperCase() : '';
  const iban = ruweIban && isGeldigIban(ruweIban) ? ruweIban : '';
  const stmtId = /<Stmt>[\s\S]*?<Id>\s*([^<\s]{1,80})\s*<\/Id>/i.exec(tekst)?.[1] || '';

  const ntryBlok = /<Ntry>([\s\S]*?)<\/Ntry>/i.exec(tekst)?.[1] || '';
  const balBlok = /<Bal>([\s\S]*?)<\/Bal>/i.exec(tekst)?.[1] || '';
  const bronBlok = ntryBlok || balBlok;

  let valuta = /<Ccy>\s*([A-Z]{3})\s*<\/Ccy>/i.exec(tekst)?.[1]?.toUpperCase() || '';
  let bedragCenten: number | null = null;
  let richting: 'CRDT' | 'DBIT' | '' = '';

  if (bronBlok) {
    const amtMatch = /<Amt(?:\s+Ccy=["']([A-Z]{3})["'])?\s*>\s*([0-9]+(?:[.,][0-9]{1,2})?)\s*<\/Amt>/i.exec(bronBlok);
    if (amtMatch) {
      if (amtMatch[1]) valuta = amtMatch[1].toUpperCase();
      const getal = Number(amtMatch[2].replace(',', '.'));
      if (Number.isFinite(getal)) {
        const ind = /<CdtDbtInd>\s*(CRDT|DBIT)\s*<\/CdtDbtInd>/i.exec(bronBlok)?.[1]?.toUpperCase() as 'CRDT' | 'DBIT' | undefined;
        richting = ind || 'CRDT';
        const centen = Math.round(getal * 100);
        bedragCenten = richting === 'DBIT' ? -centen : centen;
      }
    }
  }
  const dtMatch = /<(?:BookgDt|ValDt|Dt)>\s*(?:<Dt>\s*)?(\d{4}-\d{2}-\d{2})/i.exec(tekst);
  return {
    iban,
    valuta: valuta || 'EUR',
    bedragCenten,
    richting,
    datum: dtMatch ? normaliseerIsoDatum(dtMatch[1]) : undefined,
    documentNummer: stmtId,
  };
}

/** Розбір бельгійської банківської виписки стандарту Febelfin CODA 2.x (рядки по 128 символів). */
export function ontleedCoda(tekst: string): {
  iban: string;
  valuta: string;
  bedragCenten: number | null;
  richting: 'CRDT' | 'DBIT' | '';
  ogm: { geformatteerd: string; geldig: boolean } | null;
  datum?: string;
} | null {
  const regels = tekst
    .split(/\r?\n/)
    .map((r) => r.replace(/\r$/, ''))
    .filter((r) => r.length > 0);
  if (regels.length < 2) return null;
  if (!regels.every((r) => r.length === 128) || regels[0][0] !== '0' || regels[0][127] !== '2') return null;

  let iban = '';
  let valuta = 'EUR';
  let bedragCenten: number | null = null;
  let richting: 'CRDT' | 'DBIT' | '' = '';
  let ogm: { geformatteerd: string; geldig: boolean } | null = null;
  let datum: string | undefined;

  const kopDatum = regels[0].slice(5, 11);
  if (/^\d{6}$/.test(kopDatum)) {
    const dd = kopDatum.slice(0, 2);
    const mm = kopDatum.slice(2, 4);
    const jj = `20${kopDatum.slice(4, 6)}`;
    datum = normaliseerIsoDatum(`${jj}-${mm}-${dd}`);
  }

  for (const r of regels) {
    if (r[0] === '1' || r[0] === '8') {
      const ibVeld = r[0] === '1' ? r.slice(5, 39).trim() : r.slice(4, 38).trim();
      const kandidaatIban = ibVeld.replace(/\s+/g, '').toUpperCase();
      if (isGeldigIban(kandidaatIban)) iban = kandidaatIban;
      const valVeld = r[0] === '1' ? r.slice(39, 42).trim() : r.slice(38, 41).trim();
      if (/^[A-Z]{3}$/.test(valVeld)) valuta = valVeld;
    } else if (r.startsWith('21')) {
      const teken = r[31] === '1' ? -1 : 1;
      const duizendsten = r.slice(32, 47);
      if (/^\d{15}$/.test(duizendsten)) {
        const centen = Math.round(Number(duizendsten) / 10) * teken;
        bedragCenten = centen;
        richting = teken < 0 ? 'DBIT' : 'CRDT';
      }
      if (r[61] === '1' && r.slice(62, 65) === '101') {
        const ogmCijfers = r.slice(65, 77);
        ogm = controleerBelgischeOgm(ogmCijfers);
      }
    }
  }

  return { iban, valuta, bedragCenten, richting, ogm, datum };
}

function herkenDigitaalOndertekend(naam: string, mime: string, bytes: Buffer): boolean {
  const n = naam.toLowerCase();
  const m = mime.toLowerCase();
  if (n.endsWith('.p7s') || n.endsWith('.p7m') || n.endsWith('.asice') || n.endsWith('.sce') || m.includes('pkcs7') || m.includes('asic-e')) {
    return true;
  }
  if (bytes.length >= 16 && bytes[0] === 0x30 && bytes.indexOf(PKCS7_SIGNED_DATA_OID) >= 0) {
    return true;
  }
  return false;
}

function bepaalTaal(tekst: string): 'uk' | 'nl' | 'en' | 'gemengd' | 'onbekend' {
  const cyril = (tekst.match(/[А-ЩЬЮЯҐЄІЇа-щьюяґєії]/g) || []).length;
  const latijn = (tekst.match(/[A-Za-z]/g) || []).length;
  if (cyril === 0 && latijn === 0) return 'onbekend';
  const nlWoorden = /\b(gelieve|betalen|uiterlijk|rekeningnummer|mutualiteit|mededeling|bedrag|factuur|afrekening|vervaldatum|belasting|overeenkomst|geachte)\b/i.test(tekst);
  const enWoorden = /\b(invoice|payment|amount|agreement|please|sincerely|statement)\b/i.test(tekst);
  if (cyril > 10 && latijn > 25 && (nlWoorden || enWoorden)) return 'gemengd';
  if (cyril >= 4) return 'uk';
  if (nlWoorden) return 'nl';
  if (enWoorden) return 'en';
  return latijn > 0 ? 'nl' : 'onbekend';
}

function zoekEersteGeldigeIban(tekst: string): string {
  const re = /\b([A-Z]{2}[0-9]{2}(?:[ -]?[A-Z0-9]{1,4}){2,9})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tekst)) !== null) {
    const kandidaat = m[1].replace(/[ -]+/g, '').toUpperCase();
    if (isGeldigIban(kandidaat)) return kandidaat;
  }
  return '';
}

function zoekBelgischeOgmInTekst(tekst: string): { geformatteerd: string; geldig: boolean } | null {
  const m = /(?:\+{3}|\*{3})\s*(\d{3})\s*\/\s*(\d{4})\s*\/\s*(\d{5})\s*(?:\+{3}|\*{3})/.exec(tekst);
  if (!m) return null;
  return controleerBelgischeOgm(`${m[1]}${m[2]}${m[3]}`);
}

function zoekBedragEnValuta(tekst: string): { bedragCenten: number | null; valuta: string } {
  const patronen: Array<{ re: RegExp; valutaGroep: number; getalGroep: number; vasteValuta?: string }> = [
    { re: /\b(EUR|UAH|USD|PLN|GBP|CHF)\s*([0-9]{1,3}(?:[\s.'][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+(?:[.,][0-9]{2})?)\b/i, valutaGroep: 1, getalGroep: 2 },
    { re: /([0-9]{1,3}(?:[\s.'][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+(?:[.,][0-9]{2}))\s*(грн\.?|гривень|гривні|UAH|EUR|€|USD|\$)/i, valutaGroep: 2, getalGroep: 1 },
    { re: /€\s*([0-9]{1,3}(?:[\s.'][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+(?:[.,][0-9]{2})?)/i, valutaGroep: 0, getalGroep: 1, vasteValuta: 'EUR' },
  ];

  for (const p of patronen) {
    const m = p.re.exec(tekst);
    if (!m) continue;
    let ruwGetal = m[p.getalGroep].replace(/[\s']/g, '');
    if (ruwGetal.includes(',') && ruwGetal.includes('.')) {
      if (ruwGetal.lastIndexOf(',') > ruwGetal.lastIndexOf('.')) {
        ruwGetal = ruwGetal.replace(/\./g, '').replace(',', '.');
      } else {
        ruwGetal = ruwGetal.replace(/,/g, '');
      }
    } else if (ruwGetal.includes(',')) {
      ruwGetal = ruwGetal.replace(',', '.');
    }
    const waarde = Number(ruwGetal);
    if (!Number.isFinite(waarde) || waarde <= 0) continue;
    let val = p.vasteValuta || m[p.valutaGroep].toUpperCase();
    if (val === '€') val = 'EUR';
    if (val === '$') val = 'USD';
    if (val.startsWith('ГР')) val = 'UAH';
    return { bedragCenten: Math.round(waarde * 100), valuta: val.slice(0, 8) };
  }
  return { bedragCenten: null, valuta: '' };
}

function zoekDatumsInTekst(tekst: string): { datums: CloudHerkenningDatums; reedsBetaald: boolean } {
  const reedsBetaald = /(?:оплачено|сплачено\s+повністю|касовий\s+чек|дякуємо\s+за\s+покупку|reeds\s+betaald|kasticket|voldaan\s+op)/i.test(tekst);
  const uitersteRe = /(?:uiterlijk(?:\s+op)?|te\s+betalen\s+(?:uiterlijk\s+op|voor|tegen)|vervaldatum|uiterste\s+(?:datum|betaaldatum)|кінцевий\s+строк(?:\s+оплати|\s+подання)?|строк\s+оплати|сплатити\s+до|подати\s+до|до\s+сплати\s+до)[:\s]*(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})/i;
  const geldigRe = /(?:geldig\s+tot|строк\s+дії(?:\s+до)?|дійсний\s+до)[:\s]*(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})/i;
  const aangemaaktRe = /(?:від|datum|dd\.|opgemaakt\s+op)[:\s]*(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})/i;

  const datums: CloudHerkenningDatums = {};
  const mUit = uitersteRe.exec(tekst);
  if (mUit && !reedsBetaald) {
    const iso = normaliseerIsoDatum(mUit[1]);
    if (iso) datums.uitersteDatum = iso;
  } else if (!reedsBetaald) {
    const mKortDo = /(?:виплата|betaling|оплата)[^\n]{0,40}\bдо\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})/i.exec(tekst);
    if (mKortDo) {
      const iso = normaliseerIsoDatum(mKortDo[1]);
      if (iso) datums.uitersteDatum = iso;
    }
  }
  const mGeldig = geldigRe.exec(tekst);
  if (mGeldig) {
    const iso = normaliseerIsoDatum(mGeldig[1]);
    if (iso) datums.geldigTot = iso;
  }
  const mAan = aangemaaktRe.exec(tekst);
  if (mAan) {
    const iso = normaliseerIsoDatum(mAan[1]);
    if (iso) datums.aangemaakt = iso;
  }
  return { datums, reedsBetaald };
}

function herkenInstellingEnCategorie(
  naam: string,
  tekst: string,
  ondertekend: boolean,
  codaOfCamt: 'coda' | 'camt053' | '',
  iban: string,
  bedragCenten: number | null,
): {
  instelling: string;
  landCode: 'UA' | 'BE' | 'EU' | '';
  categorieId: string | null;
  documentSoort: CloudDocumentSoort;
  documentNummer: string;
} {
  const samen = `${naam}\n${tekst}`;
  const docNrMatch = /(?:Documentnummer|Factuurnummer|Referentie|РАХУНОК(?:-ФАКТУРА)?\s*№|Квитанція[^\n№]*№|чек\s*№|Договір\s*№)[:\s]*([A-Za-zА-Яа-яІіЇїЄєҐґ0-9/_-]{2,48})/i.exec(tekst);
  const edrpouMatch = /ЄДРПОУ\s*([0-9]{8,10})/i.exec(tekst);
  const documentNummer = docNrMatch?.[1] || (edrpouMatch ? `ЄДРПОУ ${edrpouMatch[1]}` : '');

  if (codaOfCamt) {
    return {
      instelling: codaOfCamt === 'coda' ? 'Febelfin CODA' : 'ISO 20022 CAMT.053',
      landCode: iban.startsWith('UA') ? 'UA' : 'BE',
      categorieId: 'financien',
      documentSoort: 'bankafschrift',
      documentNummer,
    };
  }
  if (/Christelijke\s+Mutualiteit|\bCM\b|MyCM|ziekenfonds|лікарн|медичн|рецепт|обстежен/i.test(samen)) {
    return {
      instelling: /Christelijke\s+Mutualiteit|\bCM\b|MyCM/i.test(samen) ? 'Christelijke Mutualiteit (CM)' : 'Медична установа',
      landCode: /Christelijke\s+Mutualiteit|\bCM\b|MyCM/i.test(samen) ? 'BE' : (/[іїєґ]/i.test(samen) ? 'UA' : ''),
      categorieId: 'gezondheid',
      documentSoort: bedragCenten !== null ? 'rekening' : 'medisch',
      documentNummer,
    };
  }
  if (/FOD\s+Financi[eë]n|MyMinfin|My\s*eBox|OCMW|CPAS|Дія|ПФУ|ДПС|податков|декларац/i.test(samen) || ondertekend) {
    const isBelastingMetBedrag = /FOD\s+Financi[eë]n|MyMinfin|податков/i.test(samen) && bedragCenten !== null;
    let inst = '';
    if (/FOD\s+Financi[eë]n|MyMinfin/i.test(samen)) inst = 'FOD Financiën / MyMinfin';
    else if (/My\s*eBox/i.test(samen)) inst = 'My eBox';
    else if (/OCMW|CPAS/i.test(samen)) inst = 'OCMW / CPAS';
    else if (/Дія|дія/i.test(samen)) inst = 'Дія';
    else inst = ondertekend ? 'Кваліфікований електронний підпис' : 'Державна установа';
    return {
      instelling: inst,
      landCode: /FOD|MyMinfin|eBox|OCMW|CPAS/i.test(samen) ? 'BE' : 'UA',
      categorieId: isBelastingMetBedrag ? 'financien' : 'overheid',
      documentSoort: isBelastingMetBedrag ? 'belasting' : (ondertekend ? 'identiteitsbewijs' : 'brief'),
      documentNummer,
    };
  }
  if (/Укрпошта|Нова\s+пошта|bpost/i.test(samen)) {
    const isUa = /Укрпошта|Нова\s+пошта/i.test(samen);
    const inst = /Укрпошта/i.test(samen) ? 'АТ «Укрпошта»' : (/Нова\s+пошта/i.test(samen) ? 'Нова пошта' : 'bpost');
    return {
      instelling: inst,
      landCode: isUa ? 'UA' : 'BE',
      categorieId: bedragCenten !== null ? 'financien' : 'overheid',
      documentSoort: bedragCenten !== null ? 'factuur' : 'pakketbon',
      documentNummer,
    };
  }
  if (/Luminus|Engie|оренд|комунальн|електроенерг|житл/i.test(samen)) {
    return {
      instelling: /Luminus/i.test(samen) ? 'Luminus' : (/Engie/i.test(samen) ? 'Engie' : ''),
      landCode: iban.startsWith('BE') || /Luminus|Engie/i.test(samen) ? 'BE' : (iban.startsWith('UA') ? 'UA' : ''),
      categorieId: 'wonen',
      documentSoort: bedragCenten !== null ? 'rekening' : 'overeenkomst',
      documentNummer,
    };
  }
  if (/автомобіл|Peugeot|технічний\s+огляд|autokeuring|\bDIV\b/i.test(samen)) {
    return {
      instelling: /\bDIV\b/i.test(samen) ? 'DIV' : '',
      landCode: /\bDIV\b|autokeuring/i.test(samen) ? 'BE' : '',
      categorieId: 'auto',
      documentSoort: 'verzekering',
      documentNummer,
    };
  }
  if (/договір|договор|контракт|угода|угод|overeenkomst|contract/i.test(samen)) {
    return {
      instelling: '',
      landCode: iban.startsWith('BE') ? 'BE' : (iban.startsWith('UA') ? 'UA' : ''),
      categorieId: 'werk',
      documentSoort: 'overeenkomst',
      documentNummer,
    };
  }
  if (bedragCenten !== null || iban) {
    return {
      instelling: '',
      landCode: iban.startsWith('BE') ? 'BE' : (iban.startsWith('UA') ? 'UA' : ''),
      categorieId: 'financien',
      documentSoort: 'factuur',
      documentNummer,
    };
  }
  return {
    instelling: '',
    landCode: '',
    categorieId: 'persoonlijk',
    documentSoort: 'algemeen',
    documentNummer,
  };
}

function berekenBelangrijkheidEnRedenen(invoer: {
  datums: CloudHerkenningDatums;
  reedsBetaald: boolean;
  bedragCenten: number | null;
  documentSoort: CloudDocumentSoort;
  ogm: { geformatteerd: string; geldig: boolean } | null;
  ondertekend: boolean;
  duplicaatVanId: string | null;
}): { belangrijkheid: CloudBelangrijkheid; belangRedenen: CloudBelangReden[]; actieNodig: boolean } {
  const redenen: CloudBelangReden[] = [];
  let niveau: CloudBelangrijkheid = 'gewoon';
  let actieNodig = false;

  if (invoer.ogm && !invoer.ogm.geldig) {
    redenen.push({
      code: 'OGM_CONTROLEGETAL_ONGELDIG',
      bronVeld: 'gestructureerdeMededeling',
      uitleg: {
        uk: `Структуроване призначення платежу ${invoer.ogm.geformatteerd} має недійсне контрольне число (залишок за модулем 97 не збігається). Перевірте реквізити перед оплатою.`,
        nl: `De gestructureerde mededeling ${invoer.ogm.geformatteerd} heeft een ongeldig controlegetal (modulo 97 klopt niet). Controleer dit vóór betaling.`,
      },
    });
    niveau = 'belangrijk';
    actieNodig = true;
  }

  if (invoer.reedsBetaald) {
    redenen.push({
      code: 'REEDS_BETAALD_ARCHIEF',
      uitleg: {
        uk: 'Документ містить підтвердження вже здійсненої оплати й не потребує термінової дії.',
        nl: 'Dit document bevestigt een reeds uitgevoerde betaling en vraagt geen dringende actie.',
      },
    });
    return { belangrijkheid: niveau === 'belangrijk' ? 'belangrijk' : 'gewoon', belangRedenen: redenen, actieNodig };
  }

  if (invoer.datums.uitersteDatum && ISO_DATUM_RE.test(invoer.datums.uitersteDatum)) {
    const nuMiddernacht = new Date();
    nuMiddernacht.setUTCHours(0, 0, 0, 0);
    const doelMs = Date.parse(`${invoer.datums.uitersteDatum}T00:00:00Z`);
    const verschilDagen = Math.round((doelMs - nuMiddernacht.getTime()) / 86_400_000);

    if (verschilDagen <= 2) {
      niveau = 'dringend';
      actieNodig = true;
      redenen.push({
        code: 'TERMIJN_KRITIEK',
        bronVeld: 'uitersteDatum',
        datum: invoer.datums.uitersteDatum,
        uitleg: {
          uk: `Кінцевий строк виконання або оплати настає ${invoer.datums.uitersteDatum} (залишилося не більше двох діб).`,
          nl: `De uiterste datum voor actie of betaling is ${invoer.datums.uitersteDatum} (binnen twee dagen).`,
        },
      });
    } else if (verschilDagen <= 30) {
      niveau = 'belangrijk';
      actieNodig = true;
      redenen.push({
        code: 'TERMIJN_BINNENKORT',
        bronVeld: 'uitersteDatum',
        datum: invoer.datums.uitersteDatum,
        uitleg: {
          uk: `У документі визначено кінцевий строк ${invoer.datums.uitersteDatum}, що потребує своєчасної дії.`,
          nl: `Het document vermeldt een uiterste datum op ${invoer.datums.uitersteDatum} die tijdige opvolging vraagt.`,
        },
      });
    } else {
      if (niveau === 'gewoon') niveau = 'aandacht';
      actieNodig = true;
      redenen.push({
        code: 'TERMIJN_GEPLAND',
        bronVeld: 'uitersteDatum',
        datum: invoer.datums.uitersteDatum,
        uitleg: {
          uk: `У документі зафіксовано майбутній строк ${invoer.datums.uitersteDatum}.`,
          nl: `Het document bevat een geplande datum op ${invoer.datums.uitersteDatum}.`,
        },
      });
    }
  } else if (invoer.bedragCenten !== null && invoer.bedragCenten > 0 && (invoer.documentSoort === 'factuur' || invoer.documentSoort === 'rekening' || invoer.documentSoort === 'belasting')) {
    if (niveau === 'gewoon') niveau = 'belangrijk';
    actieNodig = true;
    redenen.push({
      code: 'BETALING_ZONDER_VASTE_DATUM',
      bronVeld: 'bedragCenten',
      uitleg: {
        uk: 'Виявлено рахунок або фінансове нарахування без явної кінцевої дати у тексті.',
        nl: 'Er is een rekening of betalingsverzoek herkend zonder uitdrukkelijke vervaldatum in de tekst.',
      },
    });
  } else if (invoer.documentSoort === 'overeenkomst' || invoer.documentSoort === 'identiteitsbewijs' || invoer.documentSoort === 'medisch' || invoer.ondertekend) {
    if (niveau === 'gewoon') niveau = 'aandacht';
    redenen.push({
      code: 'OFFICIEEL_OF_OVEREENKOMST',
      bronVeld: 'documentSoort',
      uitleg: {
        uk: 'Офіційний документ або договір варто переглянути й прив’язати до відповідної справи.',
        nl: 'Officieel document of overeenkomst om door te nemen en aan een passende zaak te koppelen.',
      },
    });
  }

  if (invoer.duplicaatVanId) {
    redenen.push({
      code: 'EXACT_DUPLICAAT',
      bronVeld: 'duplicaatVanId',
      uitleg: {
        uk: 'У сховищі вже є файл з ідентичним вмістом (збіг контрольної суми SHA-256).',
        nl: 'Er staat al een bestand met exact dezelfde inhoud in de opslag (gelijke SHA-256).',
      },
    });
  }

  if (redenen.length === 0) {
    redenen.push({
      code: 'GEWOON_BEWAARMATERIAAL',
      uitleg: {
        uk: 'Звичайний матеріал для зберігання без ознак термінового строку чи обов’язкової оплати.',
        nl: 'Gewoon bewaarmateriaal zonder tekenen van een vervaldatum of betalingsplicht.',
      },
    });
  }

  return { belangrijkheid: niveau, belangRedenen: redenen, actieNodig };
}

function zoekContacten(tekst: string): CloudHerkenningContact[] {
  const uit: CloudHerkenningContact[] = [];
  const emails = [...new Set(tekst.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,12}/g) || [])].slice(0, 5);
  for (const em of emails) {
    uit.push({ naam: em.split('@')[0], email: em });
  }
  return uit;
}

/** Читає повний перелік категорій (8 системних + власні категорії користувача у цьому просторі). */
export async function leesCloudCategorieen(lade: Lade): Promise<CloudCategorie[]> {
  const res = await cloudSql(
    lade,
    `SELECT * FROM app.cloud_categorieen WHERE user_id = $1 AND ruimte = $2 AND actief = true ORDER BY volgorde ASC, aangemaakt_op ASC`,
    [lade.userId, lade.ruimte],
    { lezen: true },
  );
  const eigenMap = new Map<string, CloudCategorie>();
  for (const r of res.rows) {
    const id = str(r.id, 64);
    eigenMap.set(id, {
      id,
      slug: id,
      naam: { uk: str(r.naam_uk, 120) || id, nl: str(r.naam_nl, 120) || id },
      icoon: str(r.icoon, 48) || 'folder',
      kleurToken: str(r.kleur, 64) || 'var(--accent)',
      gevoelig: Boolean(r.gevoelig),
      systeem: Boolean(r.is_systeem),
      volgorde: Number(r.volgorde) || 100,
      actief: Boolean(r.actief),
    });
  }

  const lijst: CloudCategorie[] = [];
  for (const std of STANDAARD_CLOUD_CATEGORIEEN) {
    lijst.push(eigenMap.get(std.id) ?? std);
    eigenMap.delete(std.id);
  }
  for (const extra of eigenMap.values()) {
    lijst.push(extra);
  }
  return lijst;
}

type VerzegeldHerkenningPakket = {
  titelVoorstel: string;
  samenvatting: string;
  instelling: string;
  landCode: 'UA' | 'BE' | 'EU' | '';
  afzender: string;
  documentNummer: string;
  iban: string;
  gestructureerdeMededeling: string;
  codaOfCamt: 'coda' | 'camt053' | '';
  digitaalOndertekend: boolean;
  richting?: 'CRDT' | 'DBIT' | '';
  datums: CloudHerkenningDatums;
  contacten: CloudHerkenningContact[];
  vereisten: string[];
};

async function rijNaarHerkenningResultaat(lade: Lade, r: Record<string, unknown>): Promise<CloudHerkenningResultaat & { richting?: string }> {
  const bestandId = str(r.bestand_id, 200);
  let pakket: Partial<VerzegeldHerkenningPakket> = {};
  const verzegeld = str(r.verzegeld_velden, 65536);
  if (verzegeld) {
    const klareJson = await ontzegelCloudVeld(lade, 'cloud_herkenning', verzegeld, bestandId, 'velden');
    try {
      pakket = JSON.parse(klareJson) as Partial<VerzegeldHerkenningPakket>;
    } catch {
      pakket = {};
    }
  } else if (r.open_samenvatting && typeof r.open_samenvatting === 'object') {
    pakket = r.open_samenvatting as Partial<VerzegeldHerkenningPakket>;
  }

  const datumUitKolom = (v: unknown): string | undefined => {
    if (!v) return undefined;
    if (typeof v === 'string' && ISO_DATUM_RE.test(v.trim())) return v.trim();
    if (v instanceof Date && Number.isFinite(v.getTime())) {
      const j = v.getFullYear();
      const m = String(v.getMonth() + 1).padStart(2, '0');
      const d = String(v.getDate()).padStart(2, '0');
      return `${j}-${m}-${d}`;
    }
    return undefined;
  };
  const uitersteUitDb = pakket.datums?.uitersteDatum || datumUitKolom(r.uiterste_datum);
  const geldigUitDb = pakket.datums?.geldigTot || datumUitKolom(r.geldig_tot);
  const docDatumUitDb = pakket.datums?.aangemaakt || datumUitKolom(r.document_datum);
  const datums: CloudHerkenningDatums = {
    ...(pakket.datums || {}),
    ...(docDatumUitDb ? { aangemaakt: docDatumUitDb } : {}),
    ...(geldigUitDb ? { geldigTot: geldigUitDb } : {}),
    ...(uitersteUitDb ? { uitersteDatum: uitersteUitDb } : {}),
  };
  if (!datums.uitersteDatum) delete datums.uitersteDatum;
  if (!datums.geldigTot) delete datums.geldigTot;
  if (!datums.aangemaakt) delete datums.aangemaakt;
  if (!datums.ontvangen) delete datums.ontvangen;

  return {
    bestandId,
    stand: (['wacht', 'voorstel', 'bevestigd', 'afgewezen'].includes(str(r.stand)) ? str(r.stand) : 'voorstel') as CloudHerkenningStand,
    documentSoort: (str(r.document_soort, 80) || 'algemeen') as CloudDocumentSoort,
    taal: (['uk', 'nl', 'en', 'gemengd', 'onbekend'].includes(str(r.taal)) ? str(r.taal) : 'onbekend') as CloudHerkenningResultaat['taal'],
    titelVoorstel: str(pakket.titelVoorstel, 240),
    samenvatting: str(pakket.samenvatting, 2000),
    instelling: str(pakket.instelling, 200),
    landCode: (['UA', 'BE', 'EU', ''].includes(str(pakket.landCode)) ? str(pakket.landCode) : '') as 'UA' | 'BE' | 'EU' | '',
    afzender: str(pakket.afzender, 200),
    documentNummer: str(pakket.documentNummer, 80),
    bedragCenten: r.bedrag_centen !== null && r.bedrag_centen !== undefined ? Number(r.bedrag_centen) : null,
    valuta: str(r.valuta, 8),
    iban: str(pakket.iban, 42),
    gestructureerdeMededeling: str(pakket.gestructureerdeMededeling, 40),
    ogmGeldig: Boolean(r.ogm_geldig),
    codaOfCamt: (pakket.codaOfCamt === 'coda' || pakket.codaOfCamt === 'camt053' ? pakket.codaOfCamt : ''),
    digitaalOndertekend: Boolean(pakket.digitaalOndertekend),
    ...(pakket.richting ? { richting: pakket.richting } : {}),
    datums,
    contacten: Array.isArray(pakket.contacten) ? pakket.contacten : [],
    vereisten: Array.isArray(pakket.vereisten) ? pakket.vereisten : [],
    categorieId: r.categorie_id ? str(r.categorie_id, 64) : null,
    voorgesteldeZaakId: r.voorgestelde_zaak_id ? str(r.voorgestelde_zaak_id, 64) : null,
    voorgesteldeMapId: r.voorgestelde_map_id ? str(r.voorgestelde_map_id, 200) : null,
    belangrijkheid: (['dringend', 'belangrijk', 'aandacht', 'gewoon'].includes(str(r.belangrijkheid)) ? str(r.belangrijkheid) : 'gewoon') as CloudBelangrijkheid,
    belangRedenen: Array.isArray(r.belang_redenen) ? (r.belang_redenen as CloudBelangReden[]) : [],
    duplicaatVanId: r.duplicaat_van_id ? str(r.duplicaat_van_id, 200) : null,
    actieNodig: Boolean(r.actie_nodig),
    vertrouwen: Number(r.zekerheid) || 0.8,
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : new Date().toISOString(),
  };
}

/** Виконує повне розпізнавання файла в межах простору користувача та записує пропозицію до app.cloud_herkenning. */
export async function analyseerCloudBestand(
  lade: Lade,
  bestandId: string,
  aiVoorstelRauw?: unknown,
): Promise<(CloudHerkenningResultaat & { richting?: string }) | null> {
  const standKluis = await kluisStand(lade);
  if (standKluis === 'gesloten') {
    throw new Error('SLEUTELKLUIS_GESLOTEN');
  }

  const gelezen = await leesLadeBestandVoorDelen(lade, bestandId);
  if (!gelezen) return null;
  const { bestand, data: bytes } = gelezen;

  const ondertekend = herkenDigitaalOndertekend(bestand.naam, bestand.mime, bytes);
  const nLager = bestand.naam.toLowerCase();
  const isRechtstreeksTekst =
    bestand.mime.startsWith('text/') ||
    bestand.mime.includes('xml') ||
    bestand.mime.includes('json') ||
    /\.(txt|md|xml|json|csv|tsv|yaml|yml|cod|coda|html|htm|svg)$/i.test(nLager);

  let ruweTekst = '';
  if (isRechtstreeksTekst) {
    ruweTekst = bytes.toString('utf8');
  } else if (bytes.length > 0 && !ondertekend) {
    try {
      const uit = await tekstUit({ bytes, mime: bestand.mime, naam: bestand.naam, ocr: 'nooit' });
      if (uit.status === 'ok' && typeof uit.tekst === 'string') {
        ruweTekst = uit.tekst;
      }
    } catch {
      ruweTekst = '';
    }
  }

  const camt = ontleedCamt053(ruweTekst);
  if (camt && camt.bedragCenten === null && !camt.iban && /camt\.053/i.test(ruweTekst)) {
    // Обірваний XML виписки: не записуємо жодних часткових сум.
    ruweTekst = '';
  }
  const coda = !camt ? ontleedCoda(ruweTekst) : null;
  const codaOfCamt: 'coda' | 'camt053' | '' = camt ? 'camt053' : (coda ? 'coda' : '');

  const taal = bepaalTaal(ruweTekst || bestand.naam);
  const iban = camt?.iban || coda?.iban || zoekEersteGeldigeIban(ruweTekst);
  const ogm = coda?.ogm || zoekBelgischeOgmInTekst(ruweTekst);
  const bedragEnVal = camt && camt.bedragCenten !== null
    ? { bedragCenten: camt.bedragCenten, valuta: camt.valuta }
    : (coda && coda.bedragCenten !== null
      ? { bedragCenten: coda.bedragCenten, valuta: coda.valuta }
      : zoekBedragEnValuta(ruweTekst));
  const richting: 'CRDT' | 'DBIT' | '' = camt?.richting || coda?.richting || '';

  const { datums, reedsBetaald } = zoekDatumsInTekst(ruweTekst);
  if (camt?.datum && !datums.aangemaakt) datums.aangemaakt = camt.datum;
  if (coda?.datum && !datums.aangemaakt) datums.aangemaakt = coda.datum;

  // Суворий захист від вигаданих дат ШІ (L2-050): дата з aiVoorstel приймається ЛИШЕ якщо вона буквально присутня в тексті документа!
  if (aiVoorstelRauw && typeof aiVoorstelRauw === 'object') {
    const aiD = (aiVoorstelRauw as Record<string, any>).datums;
    if (aiD && typeof aiD === 'object' && typeof aiD.uitersteDatum === 'string') {
      const kandidaat = normaliseerIsoDatum(aiD.uitersteDatum);
      if (kandidaat && ruweTekst.includes(kandidaat) && !reedsBetaald) {
        datums.uitersteDatum = kandidaat;
      }
    }
  }

  const instInfo = herkenInstellingEnCategorie(
    bestand.naam,
    ruweTekst,
    ondertekend,
    codaOfCamt,
    iban,
    bedragEnVal.bedragCenten,
  );
  const documentNummer = camt?.documentNummer || instInfo.documentNummer;

  // Перевірка точного дубліката за SHA-256 серед активних файлів цього простору.
  let duplicaatVanId: string | null = null;
  if (bestand.sha256 && bestand.sha256.length === 64) {
    const dupRes = await cloudSql(
      lade,
      `SELECT id FROM app.cloud_bestanden_meta
        WHERE user_id = $1 AND ruimte = $2 AND sha256 = $3 AND id <> $4 AND verwijderd_op IS NULL
        ORDER BY aangemaakt_op ASC
        LIMIT 1`,
      [lade.userId, lade.ruimte, bestand.sha256, bestandId],
      { lezen: true },
    );
    if (dupRes.rows[0]?.id) {
      duplicaatVanId = str(dupRes.rows[0].id, 200);
    }
  }

  // Підбір відповідної активної Справи за категорією (якщо у користувача вже є така Справа).
  let voorgesteldeZaakId: string | null = null;
  if (instInfo.categorieId) {
    const zRes = await cloudSql(
      lade,
      `SELECT id FROM app.cloud_zaken
        WHERE user_id = $1 AND ruimte = $2 AND categorie_id = $3 AND status IN ('actief', 'wacht')
        ORDER BY bijgewerkt_op DESC
        LIMIT 1`,
      [lade.userId, lade.ruimte, instInfo.categorieId],
      { lezen: true },
    );
    if (zRes.rows[0]?.id) voorgesteldeZaakId = str(zRes.rows[0].id, 64);
  }

  const { belangrijkheid, belangRedenen, actieNodig } = berekenBelangrijkheidEnRedenen({
    datums,
    reedsBetaald,
    bedragCenten: bedragEnVal.bedragCenten,
    documentSoort: instInfo.documentSoort,
    ogm,
    ondertekend,
    duplicaatVanId,
  });

  const extMatch = /(\.[a-z0-9]{1,10}(?:\.p7s)?)$/i.exec(bestand.naam);
  const ext = extMatch ? extMatch[1] : '';
  const titelBasis = [instInfo.instelling, documentNummer, datums.uitersteDatum || datums.aangemaakt]
    .filter(Boolean)
    .join(' · ')
    .replace(/[/\\:*?"<>|]/g, '-');
  const titelVoorstel = /^scan[_-]|^img[_-]|^doc[_-]/i.test(bestand.naam) && titelBasis
    ? `${titelBasis.slice(0, 120)}${ext}`
    : bestand.naam;

  const eersteZin = ruweTekst
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find((s) => s.length >= 6) || bestand.naam;
  const samenvatting = eersteZin.slice(0, 400);
  const contacten = zoekContacten(ruweTekst);
  const vereisten: string[] = [];
  if (datums.uitersteDatum) vereisten.push(`Дотриматися строку ${datums.uitersteDatum}`);
  if (ogm?.geldig) vereisten.push(`Вказати призначення ${ogm.geformatteerd}`);

  const pakket: VerzegeldHerkenningPakket = {
    titelVoorstel,
    samenvatting,
    instelling: instInfo.instelling,
    landCode: instInfo.landCode,
    afzender: contacten[0]?.email || instInfo.instelling,
    documentNummer,
    iban,
    gestructureerdeMededeling: ogm?.geformatteerd || '',
    codaOfCamt,
    digitaalOndertekend: ondertekend,
    richting,
    datums,
    contacten,
    vereisten,
  };

  const verzegeldVelden = await verzegelCloudVeld(lade, 'cloud_herkenning', JSON.stringify(pakket), bestandId, 'velden');
  const blindTokens = await maakBlindeZoekTokens(
    lade,
    [instInfo.instelling, documentNummer, iban, ogm?.geformatteerd || '', bedragEnVal.valuta].filter(Boolean),
  );

  const opgeslagen = await cloudSql(
    lade,
    `INSERT INTO app.cloud_herkenning (
       bestand_id, user_id, ruimte, stand, document_soort, taal, categorie_id,
       voorgestelde_zaak_id, voorgestelde_map_id, belangrijkheid, belang_redenen,
       actie_nodig, duplicaat_van_id, duplicaat_soort, bedrag_centen, valuta,
       ogm_geldig, document_datum, geldig_tot, uiterste_datum, zekerheid,
       herkomst, blind_tokens, open_samenvatting, verzegeld_velden, bijgewerkt_op
     ) VALUES (
       $1, $2, $3, 'voorstel', $4, $5, $6,
       $7, NULL, $8, $9::jsonb,
       $10, $11, $12, $13, $14,
       $15, $16::date, $17::date, $18::date, 0.900,
       'deterministisch', $19::text[], '{}'::jsonb, $20, now()
     )
     ON CONFLICT (bestand_id) DO UPDATE SET
       stand = 'voorstel',
       document_soort = EXCLUDED.document_soort,
       taal = EXCLUDED.taal,
       categorie_id = EXCLUDED.categorie_id,
       voorgestelde_zaak_id = EXCLUDED.voorgestelde_zaak_id,
       belangrijkheid = EXCLUDED.belangrijkheid,
       belang_redenen = EXCLUDED.belang_redenen,
       actie_nodig = EXCLUDED.actie_nodig,
       duplicaat_van_id = EXCLUDED.duplicaat_van_id,
       duplicaat_soort = EXCLUDED.duplicaat_soort,
       bedrag_centen = EXCLUDED.bedrag_centen,
       valuta = EXCLUDED.valuta,
       ogm_geldig = EXCLUDED.ogm_geldig,
       document_datum = EXCLUDED.document_datum,
       geldig_tot = EXCLUDED.geldig_tot,
       uiterste_datum = EXCLUDED.uiterste_datum,
       blind_tokens = EXCLUDED.blind_tokens,
       verzegeld_velden = EXCLUDED.verzegeld_velden,
       bijgewerkt_op = now()
     RETURNING *`,
    [
      bestandId,
      lade.userId,
      lade.ruimte,
      instInfo.documentSoort,
      taal,
      instInfo.categorieId,
      voorgesteldeZaakId,
      belangrijkheid,
      JSON.stringify(belangRedenen),
      actieNodig,
      duplicaatVanId,
      duplicaatVanId ? 'exact_sha256' : '',
      bedragEnVal.bedragCenten,
      bedragEnVal.valuta,
      ogm ? ogm.geldig : null,
      datums.aangemaakt || null,
      datums.geldigTot || null,
      datums.uitersteDatum || null,
      blindTokens,
      verzegeldVelden,
    ],
  );

  // Оновлюємо індексовані поля категорії й важливості у cloud_bestanden_meta без самовільного переміщення чи перейменування файла!
  await cloudSql(
    lade,
    `UPDATE app.cloud_bestanden_meta
        SET categorie_id = COALESCE(categorie_id, $4),
            belangrijkheid = $5,
            belang_redenen = $6::jsonb,
            actie_nodig = $7,
            document_datum = COALESCE($8::date, document_datum),
            vervaldatum = COALESCE($9::date, vervaldatum),
            bedrag_centen = COALESCE($10, bedrag_centen),
            valuta = CASE WHEN valuta = '' THEN $11 ELSE valuta END,
            blind_tokens = $12::text[],
            bijgewerkt_op = now()
      WHERE user_id = $1 AND ruimte = $2 AND id = $3`,
    [
      lade.userId,
      lade.ruimte,
      bestandId,
      instInfo.categorieId,
      belangrijkheid,
      JSON.stringify(belangRedenen),
      actieNodig,
      datums.aangemaakt || null,
      datums.uitersteDatum || null,
      bedragEnVal.bedragCenten,
      bedragEnVal.valuta,
      blindTokens,
    ],
  );

  await noteerCloudGebeurtenis(lade, {
    actie: 'owner.cloud.herkenning.geanalyseerd',
    categorie: 'herkenning',
    doelSoort: 'bestand',
    doelId: bestandId,
    doelNaam: bestand.naam,
    details: {
      documentSoort: instInfo.documentSoort,
      categorieId: instInfo.categorieId,
      belangrijkheid,
      duplicaat: Boolean(duplicaatVanId),
    },
  });

  // Предметне сповіщення без шуму (L3-016, L4-008): рівно одне сповіщення для кінцевого строку в межах 48 годин
  if (datums.uitersteDatum && !duplicaatVanId) {
    const uitTijd = Date.parse(`${datums.uitersteDatum}T23:59:59Z`);
    const msTot = uitTijd - Date.now();
    if (Number.isFinite(msTot) && msTot >= -24 * 3_600_000 && msTot <= 72 * 3_600_000) {
      const alGemeld = await cloudSql<{ id: number }>(
        lade,
        `SELECT id FROM app.cloud_gebeurtenissen
          WHERE user_id = $1 AND ruimte = $2 AND doel_id = $3
            AND actie = 'owner.cloud.herkenning.termijn_dringend'
          LIMIT 1`,
        [lade.userId, lade.ruimte, bestandId],
        { lezen: true },
      );
      if (!alGemeld.rows[0]) {
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.herkenning.termijn_dringend',
          categorie: 'herkenning',
          ernst: 'kritiek',
          doelSoort: 'bestand',
          doelId: bestandId,
          doelNaam: bestand.naam,
          details: { uitersteDatum: datums.uitersteDatum },
        });
        await metLade(lade, 'cloud', () =>
          meld(
            lade.userId,
            'cloud_termijn_dringend',
            'Наближається кінцевий строк документа у Хмарі',
            `Документ «${bestand.naam}» потребує дії до ${datums.uitersteDatum}.`,
            `https://${SERVICE_HOSTS.cloud}/overzicht`,
          ),
        ).catch(() => undefined);
      }
    }
  }

  await evalueerActieveAutomatiseringenVoorBestand(lade, bestandId).catch(() => undefined);

  return rijNaarHerkenningResultaat(lade, opgeslagen.rows[0]);
}

export function cloudHerkenningRoutes(
  requireSession: RequireSession,
  opties: { vlagAan?: (u: SessionOk['user']) => Promise<boolean> } = {},
): Record<string, RouterMiddleware[]> {
  const DIENSTEN = ['cloud', 'hub'] as const;

  const handler = async (ctx: Ctx): Promise<Resp> => {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode === 'UNAUTHENTICATED' ? 401 : 403);
    if (!(DIENSTEN as readonly string[]).includes(auth.service)) return error('SERVICE_SESSION_MISMATCH', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);

    const d = bodyOf(ctx.body);
    const actie = str(d.actie || 'lees', 40);
    const isSchrijf = actie !== 'lees' && actie !== 'categorieen-lijst';

    const rechtenFout = controleerCloudVerzoekRechten(auth.user, d, isSchrijf);
    if (rechtenFout) return rechtenFout;

    if (opties.vlagAan && !(await opties.vlagAan(auth.user))) return error('NOT_FOUND', 404);

    const lade = ladeOf(auth.user.id);

    try {
      if (actie === 'categorieen-lijst') {
        const categorieen = await leesCloudCategorieen(lade);
        return json({ ok: true, categorieen });
      }

      if (actie === 'categorie-bewaar') {
        const naamObj = bodyOf(d.naam);
        const naamUk = str(d.naamUk || naamObj.uk, 120);
        const naamNl = str(d.naamNl || naamObj.nl || naamUk, 120);
        if (!naamUk || !naamNl) return error('NAAM_ONGELDIG', 400);

        const ruwId = str(d.id || d.slug, 64).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
        const id = ruwId && /^[a-z0-9][a-z0-9_-]*$/.test(ruwId)
          ? ruwId.slice(0, 64)
          : `eigen-${randomBytes(5).toString('hex')}`;
        const kleur = str(d.kleur || d.kleurToken, 64) || 'var(--accent)';
        const icoon = str(d.icoon, 48) || 'folder';
        const gevoelig = Boolean(d.gevoelig);
        const volgorde = Math.max(0, Math.min(10000, Number(d.volgorde) || 120));

        await cloudSql(
          lade,
          `INSERT INTO app.cloud_categorieen (user_id, ruimte, id, naam_uk, naam_nl, kleur, icoon, gevoelig, is_systeem, actief, volgorde, bijgewerkt_op)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, true, $9, now())
           ON CONFLICT (user_id, ruimte, id) DO UPDATE SET
             naam_uk = EXCLUDED.naam_uk,
             naam_nl = EXCLUDED.naam_nl,
             kleur = EXCLUDED.kleur,
             icoon = EXCLUDED.icoon,
             gevoelig = EXCLUDED.gevoelig,
             actief = true,
             volgorde = EXCLUDED.volgorde,
             bijgewerkt_op = now()`,
          [lade.userId, lade.ruimte, id, naamUk, naamNl, kleur, icoon, gevoelig, volgorde],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.categorie.opgeslagen',
          categorie: 'herkenning',
          doelSoort: 'instelling',
          doelId: id,
          doelNaam: naamUk,
          naarBeheerJournaal: true,
        });

        const categorie: CloudCategorie = {
          id,
          slug: id,
          naam: { uk: naamUk, nl: naamNl },
          icoon,
          kleurToken: kleur,
          gevoelig,
          systeem: false,
          volgorde,
          actief: true,
        };
        return json({ ok: true, id, categorie });
      }

      if (actie === 'categorie-verwijder') {
        const id = str(d.id, 64);
        if (!id) return error('CATEGORIE_ONBEKEND', 400);
        if (STANDAARD_CLOUD_CATEGORIEEN.some((c) => c.id === id)) {
          return error('SYSTEEM_CATEGORIE_NIET_VERWIJDERBAAR', 400);
        }
        await cloudSql(
          lade,
          `UPDATE app.cloud_bestanden_meta SET categorie_id = NULL, bijgewerkt_op = now() WHERE user_id = $1 AND ruimte = $2 AND categorie_id = $3`,
          [lade.userId, lade.ruimte, id],
        );
        await cloudSql(
          lade,
          `UPDATE app.cloud_herkenning SET categorie_id = NULL, bijgewerkt_op = now() WHERE user_id = $1 AND ruimte = $2 AND categorie_id = $3`,
          [lade.userId, lade.ruimte, id],
        );
        await cloudSql(
          lade,
          `DELETE FROM app.cloud_categorieen WHERE user_id = $1 AND ruimte = $2 AND id = $3 AND is_systeem = false`,
          [lade.userId, lade.ruimte, id],
        );
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.categorie.verwijderd',
          categorie: 'herkenning',
          doelSoort: 'instelling',
          doelId: id,
          doelNaam: id,
          naarBeheerJournaal: true,
        });
        return json({ ok: true, verwijderd: id });
      }

      const bestandId = str(d.bestandId || d.id, 200);
      if (!bestandId) return error('BESTAND_ONBEKEND', 400);

      if (actie === 'lees') {
        const res = await cloudSql(
          lade,
          `SELECT * FROM app.cloud_herkenning WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 LIMIT 1`,
          [lade.userId, lade.ruimte, bestandId],
          { lezen: true },
        );
        if (!res.rows[0]) return json({ ok: true, herkenning: null });
        const herkenning = await rijNaarHerkenningResultaat(lade, res.rows[0]);
        return json({ ok: true, herkenning, resultaat: herkenning });
      }

      if (actie === 'analyseer') {
        const herkenning = await analyseerCloudBestand(lade, bestandId, d.aiVoorstel);
        if (!herkenning) return error('BESTAND_ONBEKEND', 404);
        return json({ ok: true, herkenning, resultaat: herkenning, ...herkenning });
      }

      if (actie === 'wijzig' || actie === 'bevestig' || actie === 'wijs-af') {
        let bestaandeRes = await cloudSql(
          lade,
          `SELECT * FROM app.cloud_herkenning WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 LIMIT 1`,
          [lade.userId, lade.ruimte, bestandId],
          { lezen: true },
        );
        if (!bestaandeRes.rows[0]) {
          const nieuw = await analyseerCloudBestand(lade, bestandId);
          if (!nieuw) return error('BESTAND_ONBEKEND', 404);
          bestaandeRes = await cloudSql(
            lade,
            `SELECT * FROM app.cloud_herkenning WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3 LIMIT 1`,
            [lade.userId, lade.ruimte, bestandId],
            { lezen: true },
          );
        }
        const rij = bestaandeRes.rows[0];
        if (!rij) return error('BESTAND_ONBEKEND', 404);

        const huidig = await rijNaarHerkenningResultaat(lade, rij);
        const nieuweStand: CloudHerkenningStand = actie === 'bevestig' ? 'bevestigd' : (actie === 'wijs-af' ? 'afgewezen' : huidig.stand);
        const categorieId = d.categorieId !== undefined ? (str(d.categorieId, 64) || null) : huidig.categorieId;
        const voorgesteldeMapId = d.voorgesteldeMapId !== undefined
          ? (str(d.voorgesteldeMapId, 200) || null)
          : (d.mapId !== undefined ? (str(d.mapId, 200) || null) : huidig.voorgesteldeMapId);
        const voorgesteldeZaakId = d.voorgesteldeZaakId !== undefined && UUID_RE.test(str(d.voorgesteldeZaakId, 64))
          ? str(d.voorgesteldeZaakId, 64)
          : (d.zaakId !== undefined && UUID_RE.test(str(d.zaakId, 64)) ? str(d.zaakId, 64) : huidig.voorgesteldeZaakId);
        const belangrijkheid = (['dringend', 'belangrijk', 'aandacht', 'gewoon'].includes(str(d.belangrijkheid))
          ? str(d.belangrijkheid)
          : huidig.belangrijkheid) as CloudBelangrijkheid;
        const titelVoorstel = d.titelVoorstel !== undefined ? str(d.titelVoorstel, 240) : huidig.titelVoorstel;

        const pakket: VerzegeldHerkenningPakket = {
          titelVoorstel,
          samenvatting: d.samenvatting !== undefined ? str(d.samenvatting, 2000) : huidig.samenvatting,
          instelling: d.instelling !== undefined ? str(d.instelling, 200) : huidig.instelling,
          landCode: huidig.landCode,
          afzender: huidig.afzender,
          documentNummer: d.documentNummer !== undefined ? str(d.documentNummer, 80) : huidig.documentNummer,
          iban: huidig.iban,
          gestructureerdeMededeling: huidig.gestructureerdeMededeling,
          codaOfCamt: huidig.codaOfCamt,
          digitaalOndertekend: huidig.digitaalOndertekend,
          datums: huidig.datums,
          contacten: huidig.contacten,
          vereisten: huidig.vereisten,
        };
        const verzegeldVelden = await verzegelCloudVeld(lade, 'cloud_herkenning', JSON.stringify(pakket), bestandId, 'velden');

        const bijgewerktRes = await cloudSql(
          lade,
          `UPDATE app.cloud_herkenning
              SET stand = $4,
                  categorie_id = $5,
                  voorgestelde_map_id = $6,
                  voorgestelde_zaak_id = $7,
                  belangrijkheid = $8,
                  herkomst = 'gebruiker',
                  verzegeld_velden = $9,
                  bijgewerkt_op = now()
            WHERE user_id = $1 AND ruimte = $2 AND bestand_id = $3
            RETURNING *`,
          [lade.userId, lade.ruimte, bestandId, nieuweStand, categorieId, voorgesteldeMapId, voorgesteldeZaakId, belangrijkheid, verzegeldVelden],
        );

        if (actie === 'bevestig') {
          await pasCloudBestandOrganisatieToe(lade, bestandId, {
            ...(d.pasNaamToe === true && titelVoorstel ? { naam: titelVoorstel } : {}),
            ...(voorgesteldeMapId !== null ? { mapId: voorgesteldeMapId } : {}),
            categorieId,
            ...(voorgesteldeZaakId ? { zaakId: voorgesteldeZaakId } : {}),
            belangrijkheid,
          });

          if (voorgesteldeZaakId && UUID_RE.test(voorgesteldeZaakId)) {
            const zCheck = await cloudSql<{ id: string; belangrijkheid: string }>(
              lade,
              `SELECT id::text AS id, belangrijkheid FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
              [voorgesteldeZaakId, lade.userId, lade.ruimte],
              { lezen: true },
            );
            if (zCheck.rows[0]) {
              await cloudSql(
                lade,
                `INSERT INTO app.cloud_zaak_koppelingen (
                   zaak_id, user_id, ruimte, bron_soort, bron_id, postvak_id, rol, titel_hint, meta
                 ) VALUES ($1::uuid, $2, $3, 'cloud_bestand', $4, '', 'bijlage', $5, '{}'::jsonb)
                 ON CONFLICT (zaak_id, bron_soort, bron_id) DO UPDATE SET titel_hint = EXCLUDED.titel_hint`,
                [voorgesteldeZaakId, lade.userId, lade.ruimte, bestandId, titelVoorstel || bestandId],
              );

              if (huidig.datums?.uitersteDatum && ISO_DATUM_RE.test(huidig.datums.uitersteDatum)) {
                const bestTerm = await cloudSql<{ id: string }>(
                  lade,
                  `SELECT id::text AS id FROM app.cloud_zaak_termijnen
                    WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 AND bestand_id = $4 LIMIT 1`,
                  [voorgesteldeZaakId, lade.userId, lade.ruimte, bestandId],
                  { lezen: true },
                );
                if (!bestTerm.rows[0]) {
                  await cloudSql(
                    lade,
                    `INSERT INTO app.cloud_zaak_termijnen (
                       zaak_id, bestand_id, user_id, ruimte, titel, soort, belangrijkheid, op_datum, herinnering_dagen_voor
                     ) VALUES ($1::uuid, $2, $3, $4, $5, 'deadline', $6, $7::timestamptz, 7)`,
                    [
                      voorgesteldeZaakId,
                      bestandId,
                      lade.userId,
                      lade.ruimte,
                      titelVoorstel || huidig.instelling || 'Кінцевий строк документа',
                      belangrijkheid,
                      `${huidig.datums.uitersteDatum}T09:00:00Z`,
                    ],
                  );
                }
              }

              if (typeof huidig.bedragCenten === 'number' && huidig.bedragCenten > 0) {
                const bestBet = await cloudSql<{ id: string }>(
                  lade,
                  `SELECT id::text AS id FROM app.cloud_zaak_betalingen
                    WHERE zaak_id = $1::uuid AND user_id = $2 AND ruimte = $3 AND bestand_id = $4 LIMIT 1`,
                  [voorgesteldeZaakId, lade.userId, lade.ruimte, bestandId],
                  { lezen: true },
                );
                if (!bestBet.rows[0]) {
                  const geldigeIban = huidig.iban && isGeldigIban(huidig.iban) ? huidig.iban : '';
                  const geldigeOgm = huidig.ogmGeldig === true
                    ? str(huidig.gestructureerdeMededeling, 40)
                    : '';
                  await cloudSql(
                    lade,
                    `INSERT INTO app.cloud_zaak_betalingen (
                       zaak_id, bestand_id, user_id, ruimte, begunstigde, bedrag_centen, valuta,
                       iban, gestructureerde_mededeling, uiterste_datum, status
                     ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, 'open')`,
                    [
                      voorgesteldeZaakId,
                      bestandId,
                      lade.userId,
                      lade.ruimte,
                      huidig.instelling || titelVoorstel || 'Одержувач за документом',
                      Math.trunc(huidig.bedragCenten),
                      (huidig.valuta || 'EUR').toUpperCase(),
                      geldigeIban,
                      geldigeOgm,
                      huidig.datums?.uitersteDatum && ISO_DATUM_RE.test(huidig.datums.uitersteDatum) ? huidig.datums.uitersteDatum : null,
                    ],
                  );
                }
              }

              const rang: Record<string, number> = { dringend: 4, belangrijk: 3, aandacht: 2, gewoon: 1 };
              const zaakBelang = str(zCheck.rows[0].belangrijkheid) || 'gewoon';
              const nieuweZaakBelang = (rang[belangrijkheid] || 1) > (rang[zaakBelang] || 1) ? belangrijkheid : zaakBelang;
              await cloudSql(
                lade,
                `UPDATE app.cloud_zaken SET belangrijkheid = $4, bijgewerkt_op = now() WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
                [voorgesteldeZaakId, lade.userId, lade.ruimte, nieuweZaakBelang],
              );
            }
          }
        } else if (actie === 'wijzig' && d.categorieId !== undefined) {
          await pasCloudBestandOrganisatieToe(lade, bestandId, { categorieId });
        }

        await noteerCloudGebeurtenis(lade, {
          actie: actie === 'bevestig' ? 'owner.cloud.herkenning.bevestigd' : 'owner.cloud.herkenning.gewijzigd',
          categorie: 'herkenning',
          doelSoort: 'bestand',
          doelId: bestandId,
          doelNaam: titelVoorstel || bestandId,
          zaakId: voorgesteldeZaakId,
          details: { stand: nieuweStand, categorieId },
          naarBeheerJournaal: actie === 'bevestig',
        });

        const uit = await rijNaarHerkenningResultaat(lade, bijgewerktRes.rows[0]);
        return json({ ok: true, herkenning: uit, resultaat: uit, ...uit });
      }

      return error('ACTIE_ONGELDIG', 400);
    } catch (err) {
      if (isCloudSleutelGeslotenFout(err) || String((err as Error)?.message || '') === 'SLEUTELKLUIS_GESLOTEN') {
        return sleutelkluisGeslotenAntwoord();
      }
      const code = String((err as Error)?.message || '');
      if (/^[A-Z][A-Z0-9_]{2,45}$/.test(code) && !code.startsWith('CLOUD_')) {
        return error(code, code === 'BESTAND_ONBEKEND' || code === 'MAP_ONBEKEND' ? 404 : 400);
      }
      return vnextFoutAntwoord('cloud-herkenning', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/herkenning': [handler],
  };
}
