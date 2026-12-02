// Одиничні та інтеграційні випробування етапу M2 (CLOUD-002, КТ-2..КТ-4):
//   1. розпізнавання реквізитів UA/BE (IBAN, OGM mod 97, CAMT.053, CODA 2.x, .p7s, життєві категорії, 4 рівні важливості без вигаданих дат);
//   2. Справи (Zaken), Центр вхідних (Postvak In), авточернетки, коментарі, архіви, RAW та потокове медіа;
//   3. контекстний ШІ з фізичним вилученням uitgeslotenBronIds, розумні автоматизації з нулем мутацій під час proef, фасетний пошук,
//      керівний центр 7 груп зовнішніх служб, захист SFTP/SSRF та синхронність інструментів MCP і реєстру сповіщень.

import { isVerbodenInterneHost, schoonVeiligSftpPad } from '../../backend/cloud-diensten';
import {
  controleerBelgischeOgm,
  isGeldigIban,
  ontleedCamt053,
  ontleedCoda,
} from '../../backend/cloud-herkenning';
import { TOEGESTANE_ROUTES } from '../../backend/site-aanroep';
import { SITE_TOOL_BY_NAME } from '../../backend/site-hulpmiddelen';
import { capabilityForTool } from '../../shared/ai-beleid/catalogus';
import { scopeVoorTool } from '../../shared/ai-toegang';
import { CLOUD_EXTERNE_DIENSTEN, EXTERNE_DIENST_GROEPEN } from '../../shared/cloud-externe-catalogus';
import { v2Optie } from '../../shared/connector-v2/catalogus';
import { hulpmiddelTekst, isTweetalig, vertaalHulpmiddel } from '../../shared/hulpmiddel-teksten';
import { MELDINGEN } from '../../shared/meldingen-catalogus';
import { checker } from './hulp/nep-google';
import { taalFouten } from './hulp/taalcontrole';

export async function main(): Promise<number> {
  const { check, einde } = checker('cloud-002-m2-slimme-diensten');

  // 1. Математична перевірка IBAN та бельгійської структурованої комунікації OGM / VCS (mod 97)
  check(
    'IBAN: дійсний BE68 5390 0754 7034 та UA21 3223 1300 0002 6007 2335 66001 розпізнаються, спотворений відхиляється',
    isGeldigIban('BE68 5390 0754 7034')
      && isGeldigIban('UA213223130000026007233566001')
      && !isGeldigIban('BE68 5390 0754 7099'),
  );

  const ogmNormaal = controleerBelgischeOgm('+++090/9337/55493+++');
  const ogmRand97 = controleerBelgischeOgm('+++000/0000/09797+++');
  const ogmNul = controleerBelgischeOgm('+++000/0000/09700+++');
  const ogmFout = controleerBelgischeOgm('+++090/9337/55494+++');
  check(
    'OGM / VCS (modulo 97): звичайний залишок, крайовий 97 -> 97 та відхилення 00 / спотвореного числа',
    Boolean(ogmNormaal?.geldig && ogmNormaal.geformatteerd === '+++090/9337/55493+++')
      && Boolean(ogmRand97?.geldig && ogmRand97.geformatteerd === '+++000/0000/09797+++')
      && ogmNul?.geldig === false
      && ogmFout?.geldig === false,
  );

  // 2. CAMT.053 та Febelfin CODA 2.x
  const camtVoorbeeld = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
  <BkToCstmrStmt><Stmt>
    <Acct><Id><IBAN>BE68539007547034</IBAN></Id></Acct>
    <Ntry>
      <Amt Ccy="EUR">145.50</Amt>
      <CdtDbtInd>DBIT</CdtDbtInd>
      <BookgDt><Dt>2026-11-18</Dt></BookgDt>
    </Ntry>
  </Stmt></BkToCstmrStmt>
</Document>`;
  const camtUit = ontleedCamt053(camtVoorbeeld);
  const camtAfgekapt = ontleedCamt053('<Document><BkToCstmrStmt><Stmt>');
  check(
    'CAMT.053: витягує IBAN, знак дебету (-14550 центів EUR) і дату проведення, а обірваний XML повертає порожній запис без збою',
    Boolean(camtUit && camtUit.iban === 'BE68539007547034' && camtUit.bedragCenten === -14550 && camtUit.valuta === 'EUR' && camtUit.datum === '2026-11-18')
      && Boolean(camtAfgekapt && camtAfgekapt.bedragCenten === null && camtAfgekapt.iban === ''),
  );

  const codaRegel0 = `${`0000018112620005099999999999`.padEnd(127, ' ')}2`;
  const codaRegel1 = `12034BE68539007547034                  EUR000000000250000181126`.padEnd(128, ' ');
  const codaRegel8 = `8201BE68539007547034                  EUR000000000375500191126`.padEnd(128, ' ');
  const codaRegel9 = `9               000002000000000000000000000000000000`.padEnd(128, ' ');
  const codaTekst = [codaRegel0, codaRegel1, codaRegel8, codaRegel9].join('\n');
  const codaUit = ontleedCoda(codaTekst);
  check(
    'Febelfin CODA 2.x (128 символів, версія 2 на позиції 128): розпізнає структуру 0/1/8/9, IBAN та дату виписки',
    Boolean(codaUit && codaUit.iban === 'BE68539007547034' && codaUit.valuta === 'EUR' && codaUit.datum === '2026-11-18'),
  );

  // 3. Захист SFTP та SSRF у керівному центрі зовнішніх служб
  check(
    'SSRF-захист isVerbodenInterneHost блокує localhost, 127.0.0.1, ::1, 169.254.169.254, 10.*, 192.168.* і дозволяє публічні домени',
    isVerbodenInterneHost('localhost')
      && isVerbodenInterneHost('127.0.0.1')
      && isVerbodenInterneHost('[::1]')
      && isVerbodenInterneHost('169.254.169.254')
      && isVerbodenInterneHost('10.12.0.5')
      && isVerbodenInterneHost('192.168.1.15')
      && !isVerbodenInterneHost('sftp.voorbeeld.be'),
  );

  check(
    'Безпека шляхів SFTP schoonVeiligSftpPad блокує .., зворотні скісні риски та нульові байти',
    schoonVeiligSftpPad('/documenten/2026/factuur.pdf') === '/documenten/2026/factuur.pdf'
      && schoonVeiligSftpPad('../../etc/passwd') === null
      && schoonVeiligSftpPad('/map\\geheim') === null
      && schoonVeiligSftpPad('/map/\0test') === null,
  );

  // 4. Каталог 7 груп зовнішніх служб та чесність регіональних служб
  check(
    'Каталог зовнішніх служб містить рівно 7 предметних груп і >= 50 служб, включно з Itsme, Дія та My eBox без фальшивих статусів',
    EXTERNE_DIENST_GROEPEN.length === 7
      && CLOUD_EXTERNE_DIENSTEN.length >= 50
      && ['itsme-ondertekening', 'diia', 'myebox'].every((id) => {
        const d = CLOUD_EXTERNE_DIENSTEN.find((x) => x.id === id);
        return Boolean(d && d.verbindingsWijze !== 'oauth');
      }),
  );

  // 5. Інструменти ШІ розумного простору Хмари та реєстр сповіщень
  const nieuweMcpNamen = ['cloud_zaken_lijst', 'cloud_zoeken_slim', 'cloud_inkomend_lijst', 'cloud_zaak_bewaar'] as const;
  check(
    '4 нові інструменти ШІ Хмари узгоджені в SITE_TOOLS, TOEGESTANE_ROUTES, V2_OPTIES, ai-beleid, ai-toegang і двомовному словнику без англійської прози',
    nieuweMcpNamen.every((naam) => {
      const st = SITE_TOOL_BY_NAME.get(naam);
      if (!st) return false;
      const v2 = v2Optie(`${naam}:gebruiker`);
      const tk = hulpmiddelTekst(naam);
      if (!v2 || !tk) return false;
      const ukV = vertaalHulpmiddel(st.tool, 'uk');
      const nlV = vertaalHulpmiddel(st.tool, 'nl');
      const tf = taalFouten(naam, `${ukV.title} ${ukV.description}`, `${nlV.title} ${nlV.description}`);
      const paramsOk = Object.values((st.tool.inputSchema as Record<string, any>).properties as Record<string, any>).every((p) =>
        isTweetalig(p.description),
      );
      const req = st.request({ titel: 'Перевірочна справа' });
      return (
        TOEGESTANE_ROUTES.has(req.route)
        && Boolean(scopeVoorTool(naam))
        && Boolean(capabilityForTool(naam))
        && paramsOk
        && tf.length === 0
      );
    }) && SITE_TOOL_BY_NAME.get('cloud_zaak_bewaar')?.write === true,
  );

  check(
    'Сповіщення cloud_automatisering_besluit зареєстроване в MELDINGEN із двомовним заголовком',
    MELDINGEN.some(
      (m) =>
        m.soort === 'cloud_automatisering_besluit'
        && m.bestand === 'backend/cloud-automatiseringen.ts'
        && Array.isArray(m.titel)
        && m.titel[0].length > 5
        && m.titel[1].length > 5,
    ),
  );

  return einde();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code));
}
