import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './platform/client';
import { ecosystemTabContext } from './tab-context';
import { serviceFromLocation, sessieDienst } from './canoniek-navigatie';
import type { CanonicalNoticeInput, CanonicalNoticeKind } from './canoniek-meldingen';
import { canonicalServiceUrl } from './canoniek-dienst';
import { SECTIE_DIENST, meldingUitleg, siteActieTekst, sectionLabel, soortVanStatus, styleOf, type Section, type StatusGroep } from './melding-stijl';
import { COMMAND_LABELS } from './agenten-gegevens';
import { textOf } from './mcp-teksten';
import { siteToolOorzaak, siteToolStatus, siteToolTitel } from '../shared/mcp-acties';
import { activiteitNaamUitJournaal } from '../shared/meldingen-soorten';
import { vertaalAanmeldMethode } from '../shared/meldingen-ecosysteem/tolk';
import { abonneerGelezen, stuurGelezen } from './meldingen/gelezen-sync';
import { isAnonMeldingScope } from '../shared/meldingen-ruimte';
import { cacheAccountKey } from './account-sleutel';
export { vertaalAanmeldMethode };

export type ActivityEvent = {
  id: string; source: string; kind: 'command' | 'tool' | 'grant' | 'site'; type: string; subject: string;
  status: string; createdAt: number; finishedAt: number | null; platform?: string;
  /** AI-actie op de site (owner.mcp.tool): hulpmiddel, doel, client en bij mislukking de foutcode/reden. */
  tool?: string; doel?: string; client?: string; geweigerd?: boolean; code?: string; reden?: string; eind?: string;
  /** HERSTEL-001 (MELD-6): безпечний ідентифікатор запису пристрою (UUID) та код способу входу для перекладу на клієнті. */
  apparaatId?: string;
  methode?: string;
  /** 22.10.2026: sfeer van de regel (shared/meldingen-soorten.ts) — de server zet hem en levert alleen de sfeer van dit tabblad. */
  sfeer?: 'prive' | 'technisch';
};
type Lang = 'uk' | 'nl';

const STATUS: Record<string, { uk: string; nl: string; group: 'waiting' | 'active' | 'done' | 'failed' | 'rejected' | 'expired' }> = {
  pending_approval: { uk: 'чекає вашого рішення', nl: 'wacht op uw beslissing', group: 'waiting' },
  approved: { uk: 'виконується', nl: 'wordt uitgevoerd', group: 'active' },
  sent: { uk: 'виконується', nl: 'wordt uitgevoerd', group: 'active' },
  active: { uk: 'активний', nl: 'actief', group: 'active' },
  succeeded: { uk: 'виконано', nl: 'uitgevoerd', group: 'done' },
  failed: { uk: 'не вдалося', nl: 'mislukt', group: 'failed' },
  rejected: { uk: 'відхилено', nl: 'geweigerd', group: 'rejected' },
  timeout: { uk: 'час вийшов', nl: 'verlopen', group: 'expired' },
};
export const statusInfo = (status: string, lang: Lang) => {
  const s = STATUS[status] ?? { uk: status, nl: status, group: 'active' as const };
  return { text: lang === 'uk' ? s.uk : s.nl, group: s.group };
};


/** Namen van sitegebeurtenissen (auditacties) in de taal van de site. Onbekende acties krijgen een nette algemene naam. */
const SITE_LABELS: Record<string, [string, string]> = {
  'owner.mail.send.committed': ['Лист надіслано', 'Bericht verzonden'], 'owner.mail.account.disconnected': ['Поштовий обліковий запис відключено', 'Mailaccount ontkoppeld'], 'owner.mail.labels.modified': ['Мітки листа змінено', 'Labels van bericht gewijzigd'],
  'owner.github.issue_create': ['Створено issue на GitHub', 'Issue aangemaakt op GitHub'], 'owner.github.issue_comment': ['Коментар додано на GitHub', 'Reactie geplaatst op GitHub'],
  // SEC-002 interface-02: geen vaste «Claude» — WELKE klant staat in de context van de regel (e.client, zie activiteitContext).
  'owner.mcp.grant.approved': ['ШІ-клієнт отримав доступ', 'AI-klant kreeg toegang'], 'owner.mcp.grant.denied': ['Доступ для ШІ-клієнта відхилено', 'Toegang voor AI-klant geweigerd'], 'owner.mcp.grant.revoked': ['Доступ ШІ-клієнта відкликано', 'Toegang van AI-klant ingetrokken'],
  'owner.browser.grant.created': ['Браузер підключено', 'Browser gekoppeld'], 'owner.browser.grant.revoked': ['Доступ браузера відкликано', 'Browsertoegang ingetrokken'], 'owner.browser.account.logout': ['Вихід у браузері', 'Afgemeld in de browser'],
  'owner.agent.paired': ['Пристрій або браузер підключено', 'Apparaat of browser gekoppeld'], 'owner.agent.revoked': ['Пристрій або браузер відключено', 'Apparaat of browser losgekoppeld'],
  'owner.browser.enabled': ['ШІ отримав доступ до браузера', 'AI kreeg toegang tot de browser'], 'owner.browser.disabled': ['Доступ ШІ до браузера вимкнено', 'Toegang van de AI tot de browser uitgeschakeld'],
  'owner.agent.policy': ['Змінено автоматичні дозволи пристрою', 'Automatische rechten van apparaat gewijzigd'],
  'owner.identity.account.delete': ['Обліковий запис позначено на видалення', 'Account gemarkeerd voor verwijdering'], 'owner.identity.workspace.restored': ['Робочий простір відновлено', 'Werkruimte hersteld'],
  'owner.privacy.export': ['Експорт даних створено', 'Gegevensexport gemaakt'], 'owner.privacy.analytics_consent': ['Змінено згоду на аналітику', 'Toestemming voor analyse gewijzigd'], 'owner.profile.photo.updated': ['Фото профілю оновлено', 'Profielfoto bijgewerkt'],
  'owner.session.revoked.one': ['Сеанс завершено', 'Sessie beëindigd'], 'owner.auth.transaction.completed': ['Вхід виконано', 'Aanmelding voltooid'], 'owner.step_up.google': ['Додаткове підтвердження через Google', 'Extra bevestiging via Google'],
  'owner.admin.role.updated': ['Змінено роль користувача', 'Rol van gebruiker gewijzigd'], 'owner.admin.user.updated': ['Користувача змінено', 'Gebruiker gewijzigd'], 'owner.admin.user.deleted': ['Користувача видалено', 'Gebruiker verwijderd'], 'owner.admin.user.recovered': ['Користувача відновлено', 'Gebruiker hersteld'], 'owner.admin.bootstrap': ['Початкове налаштування адміністратора', 'Eerste beheerinstelling'],
  'owner.access.requested': ['Запит на доступ', 'Toegangsverzoek'],
  // 21.10 рецензія UX: події пошти показувалися в панелі сповіщень як «Дія на сайті: mail contacten scan gestart» —
  // внутрішній нідерландський ідентифікатор в українському інтерфейсі.
  'owner.mail.contacten.scan.gestart': ['Почалася перевірка адрес у пошті', 'Controle van de adressen in de mail gestart'], 'owner.mail.contacten.scan.klaar': ['Перевірку адрес у пошті завершено', 'Controle van de adressen in de mail voltooid'],
  'owner.mail.contacten.scan.beleid': ['Змінено, що робити при помилках перевірки адрес', 'Gedrag bij fouten van de adrescontrole gewijzigd'],
  'owner.mail.contacten.scan.voorkeur': ['Змінено дозвіл на перевірку адрес окремої скриньки', 'Toestemming voor adrescontrole per mailbox gewijzigd'],
  'owner.mail.afzender.audit.gestart': ['Почалася перевірка відправників', 'Controle van de afzenders gestart'], 'owner.mail.afzender.audit.klaar': ['Перевірку відправників завершено', 'Controle van de afzenders voltooid'],
  'owner.mail.afzender.geverifieerd': ['Відправника позначено перевіреним', 'Afzender als geverifieerd gemarkeerd'], 'owner.mail.afzender.verdacht': ['Відправника позначено підозрілим', 'Afzender als verdacht gemarkeerd'],
  'owner.mail.afzender.ingetrokken': ['Перевірку відправника відкликано', 'Verificatie van afzender ingetrokken'], 'owner.mail.afzender.markering-opgeheven': ['Позначку відправника знято', 'Markering van afzender opgeheven'], 'owner.mail.afzender.bijgewerkt': ['Дані відправника оновлено', 'Gegevens van afzender bijgewerkt'],
  'owner.mail.afzender.vervangen': ['Адресу відправника замінено', 'Adres van afzender vervangen'], 'owner.mail.afzender.verwijderd': ['Відправника видалено зі списку', 'Afzender uit de lijst verwijderd'],
  'owner.mail.afzender.contact': ['Відправника додано до контактів', 'Afzender aan de contacten toegevoegd'], 'owner.mail.afzender.geen-contact': ['Відправника прибрано з контактів', 'Afzender uit de contacten gehaald'],
  'owner.mail.compose.send': ['Лист надіслано', 'Bericht verzonden'], 'owner.mail.compose.scheduled': ['Лист заплановано', 'Bericht ingepland'], 'owner.mail.compose.cancelled': ['Заплановане надсилання скасовано', 'Geplande verzending geannuleerd'],
  'owner.mail.send.prepared': ['Лист підготовлено до надсилання', 'Bericht klaargezet voor verzending'], 'owner.mail.item.updated': ['Лист змінено', 'Bericht gewijzigd'], 'owner.mail.item.imported': ['Листи імпортовано', 'Berichten geïmporteerd'],
  'owner.mail.ai_vertaling.settings': ['Змінено налаштування панелі ШІ в пошті', 'Instellingen van het AI-paneel in de mail gewijzigd'],
  'owner.mail.ai_verwerking.geregistreerd': ['Зафіксовано обробку листа ШІ', 'AI-verwerking op bericht geregistreerd'],
  'owner.mail.ai_verwerking.gecorrigeerd': ['Виправлено результат ШІ для листа', 'AI-resultaat van bericht gecorrigeerd'],
  'owner.mail.ai_verwerking.teruggedraaid': ['Скасовано обробку листа ШІ', 'AI-verwerking van bericht teruggedraaid'],
  'owner.factuur.aangemaakt': ['Створено простий рахунок у CRM', 'Eenvoudige factuur aangemaakt in CRM'],
  'owner.factuur.verzonden': ['Рахунок надіслано Поштою', 'Factuur verzonden via Post'],
  'owner.factuur.betaald': ['Рахунок позначено оплаченим', 'Factuur gemarkeerd als betaald'],
  // MAILAI-005: подія згоди на спільний рушій (MAILAI-003) не мала назви й показувалася як «Дія на сайті: …».
  'owner.mail.ai_vertaling.dienst_akkoord': ['Змінено згоду на спільний рушій ШІ в пошті', 'Akkoord voor een gedeelde AI-motor in de mail gewijzigd'],
  'owner.mail.google-oauth.completed': ['Gmail підключено', 'Gmail gekoppeld'], 'owner.mail.google-account.disconnected': ['Gmail відключено', 'Gmail ontkoppeld'],
  'owner.mail.microsoft-oauth.started': ['Почато підключення Outlook', 'Koppelen van Outlook gestart'], 'owner.mail.microsoft-oauth.completed': ['Outlook підключено', 'Outlook gekoppeld'],
  'owner.mail.primary-identity-linked': ['Основну пошту пов’язано з обліковим записом', 'Hoofdmailbox aan het account gekoppeld'], 'owner.mail.additional-account-recorded': ['Додано ще одну поштову скриньку', 'Extra mailbox toegevoegd'],
  'owner.mail.provider-connect.requested': ['Запит на підключення пошти', 'Verzoek om een mailbox te koppelen'], 'owner.mail.notification-threshold.updated': ['Змінено поріг сповіщень пошти', 'Drempel voor mailmeldingen gewijzigd'],
  'owner.mail.groep.opgeslagen': ['Збережено групу листів у пошті', 'E-mailgroep opgeslagen'],
  'owner.mail.groep.verwijderd': ['Видалено групу листів у пошті', 'E-mailgroep verwijderd'],
  'owner.mail.groep.uitgesloten': ['Лист виключено з групи пошти', 'Bericht uitgesloten van e-mailgroep'],
  'owner.mail.groepsverzending.gestart': ['Почато групове надсилання листів', 'Groepsverzending van e-mail gestart'],
  'owner.mail.groepsverzending.geannuleerd': ['Скасовано групове надсилання листів', 'Groepsverzending van e-mail geannuleerd'],
  // UI-014: extensie-gebeurtenissen kwamen als «Дія на сайті: extensie vernieuwing-geblokkeerd» (Nederlandse code in het Oekraïense paneel).
  'owner.extensie.ontgrendeld': ['Розширення браузера розблоковано', 'Browserextensie ontgrendeld'], 'owner.extensie.vernieuwd': ['Доступ розширення браузера поновлено', 'Toegang van de browserextensie vernieuwd'],
  'owner.extensie.vernieuwing-geblokkeerd': ['Доступ розширення браузера не вдалося поновити', 'Toegang van de browserextensie kon niet vernieuwd worden'],
  'owner.extensie.ingetrokken': ['Доступ розширення браузера закрито', 'Toegang van de browserextensie gesloten'], 'owner.extensie.geweigerd': ['Розширенню браузера відмовлено в доступі', 'Browserextensie geweigerd'],
  'owner.extensie.caps-herzien': ['Дозволи розширення браузера звужено', 'Rechten van de browserextensie beperkt'], 'owner.extensie.beleid': ['Змінено правила розширення браузера', 'Regels van de browserextensie gewijzigd'],
  'owner.extensie.verlengd': ['Доступ розширення браузера продовжено', 'Toegang van de browserextensie verlengd'], 'owner.extensie.beheer.ingetrokken': ['Адміністратор закрив доступ розширення', 'Beheerder sloot de toegang van de extensie'],
  'owner.klantrelatie.klant': ['Створено досьє клієнта', 'Klantdossier aangemaakt'],
  'owner.klantrelatie.aanvraag': ['Зафіксовано нове звернення клієнта', 'Nieuwe klantaanvraag vastgelegd'],
  'owner.klantrelatie.wijzig': ['Оновлено досьє клієнта', 'Klantdossier bijgewerkt'],
  'owner.klantrelatie.wissen': ['Видалено досьє клієнта', 'Klantdossier verwijderd'],
  'owner.klantrelatie.kans': ['Створено угоду в клієнтських взаєминах', 'Verkoopkans aangemaakt'],
  'owner.klantrelatie.fase': ['Змінено етап угоди з клієнтом', 'Fase van verkoopkans gewijzigd'],
  'owner.klantrelatie.contact': ['Записано взаємодію з клієнтом', 'Contactmoment vastgelegd'],
  'owner.klantrelatie.taak': ['Додано завдання щодо клієнта', 'Vervolgtaak voor klant toegevoegd'],
  'owner.klantrelatie.afronden': ['Завершено завдання щодо клієнта', 'Vervolgtaak voor klant afgerond'],
  'owner.klantrelatie.afspraak': ['Заплановано зустріч із клієнтом у календарі', 'Afspraak met klant ingepland in agenda'],
  'owner.klantrelatie.hulp': ['Підготовлено чернетку за досьє клієнта', 'Tekstvoorstel voor klantdossier voorbereid'],
  'owner.ecosysteem.koppeling.aangemaakt': ['Створено міжслужбовий зв’язок ресурсів', 'Ecosysteemkoppeling aangemaakt'],
  'owner.ecosysteem.koppeling.verwijderd': ['Видалено міжслужбовий зв’язок ресурсів', 'Ecosysteemkoppeling verwijderd'],
  'owner.taken.federatie.mutatie': ['Оновлено завдання у федерації завдань', 'Taak bijgewerkt in takenfederatie'],
  'owner.taken.nahaduvannya.sync': ['Синхронізовано нагадування у NAHADUVANNYA.md', 'Herinneringen gesynchroniseerd met NAHADUVANNYA.md'],
  'owner.mail.pijplijn.uitgevoerd': ['Виконано автоматичний конвеєр правил пошти', 'Automatische e-mailpijplijn uitgevoerd'],
  'owner.crm.dossier.bekeken': ['Переглянуто 360°-досьє клієнта CRM', '360°-klantdossier in CRM bekeken'],
  'owner.cloud.adapter.overdracht': ['Виконано перенесення файла між адаптерами хмари', 'Bestandsoverdracht tussen cloudadapters uitgevoerd'],
  'owner.huis.automatisering.uitgevoerd': ['Виконано некритичне правило розумного дому', 'Niet-kritieke regel van slim huis uitgevoerd'],
  'owner.huis.automatisering.geweigerd_kritiek': ['Відхилено критичну команду у правилі розумного дому', 'Kritieke opdracht in huisregel geblokkeerd'],
  'owner.github.afstemming.gesynchroniseerd': ['Синхронізовано потік GitHub ↔ Звірка ↔ Стрім пам’яті', 'Stroom GitHub ↔ Afstemming ↔ Geheugen gesynchroniseerd'],
  'owner.zoek.sessie.geindexeerd': ['Побудовано оперативний індекс пошуку сесії (DEK)', 'Sessie-zoekindex opgebouwd (DEK)'],
  'owner.zoek.semantisch.opgebouwd': ['Побудовано векторний індекс пошуку простору', 'Semantische zoekvectoren opgebouwd'],
  'owner.mcp.klant.oauth.gestart': ['Розпочато авторизацію OAuth 2.1 (PKCE) зовнішнього MCP', 'OAuth 2.1 (PKCE) voor externe MCP-server gestart'],
  'owner.mcp.klant.oauth.verbonden': ['Підключено зовнішній сервер MCP через OAuth 2.1', 'Externe MCP-server verbonden via OAuth 2.1'],
  'owner.api.v1.schrijf': ['Виконано ідемпотентний запис через /api/v1', 'Idempotente schrijfactie via /api/v1 uitgevoerd'],
  'owner.ecosysteem.webhook.aangemaakt': ['Зареєстровано HMAC-вебвиклик екосистеми', 'HMAC-webhook van ecosysteem geregistreerd'],
  'owner.ecosysteem.webhook.ontvangen': ['Отримано й перевірено вхідний HMAC-вебвиклик', 'Inkomende HMAC-webhook ontvangen en geverifieerd'],
  'owner.ecosysteem.webhook.afgeleverd': ['Доставлено вихідний HMAC-вебвиклик події екосистеми', 'Uitgaande HMAC-webhook van ecosysteem afgeleverd'],
  'owner.ai.werkstroom.opgeslagen': ['Збережено міжслужбовий робочий потік ШІ', 'Ecosysteem-werkstroom opgeslagen'],
  'owner.ai.werkstroom.uitgevoerd': ['Виконано міжслужбовий робочий потік ШІ', 'Ecosysteem-werkstroom uitgevoerd'],
  'owner.ai.werkstroom.noodstop': ['Активовано аварійний вимикач робочих потоків', 'Noodstop voor ecosysteem-werkstromen geactiveerd'],
  'owner.ai.werkstroom.geweigerd': ['Відхилено запуск робочого потоку за правилами безпеки', 'Uitvoering van ecosysteem-werkstroom geweigerd door beveiligingsregels'],
  'owner.afspraak.nieuw': ['Створено нове бронювання зустрічі', 'Nieuwe afspraakboeking aangemaakt'],
  'owner.afspraak.geannuleerd': ['Скасовано бронювання зустрічі', 'Afspraakboeking geannuleerd'],
  'owner.sitebouwer.publicatie.fout': ['Помилка публікації сайту SiteBouwer', 'Fout bij publiceren van SiteBouwer-site'],
  'vitrine.hulp.ingezonden': ['Надіслано звернення через міні-довідку SiteBouwer', 'Hulpvraag via SiteBouwer-minihulp ingezonden'],
};
const siteTitle = (e: ActivityEvent, lang: Lang): string => {
  // Een AI-actie noemt wat ze deed en waarop («Прочитав файл …»), niet het algemene «mcp tool».
  if (e.type === 'owner.mcp.tool' && e.tool) return siteToolTitel(e, lang);
  const hit = SITE_LABELS[e.type];
  if (hit) return lang === 'uk' ? hit[0] : hit[1];
  // 22.10.2026: technische acties (tech, siem, diagnose, uitrol, …) hebben hun naam al in het beheerlogboek (shared/beheer-journaal.ts):
  // nooit «Дія на сайті: tech geactiveerd» in het paneel «Технічні сповіщення».
  // Technische actie zonder eigen label: de rubriek van het beheerlogboek («Діагностика», «Оновлення сайту», …), nooit de interne code.
  const uitJournaal = activiteitNaamUitJournaal(e.type, lang, e.sfeer === 'technisch');
  if (uitJournaal) return uitJournaal;
  // UI-014: nooit de interne code als titel (die staat onder «Технічні подробиці»); wel de rubriek als die bekend is.
  // Geen naam in het journaal: het gebied van de actie voorop (nooit de kale «Інша дія на сайті»).
  return siteActieTekst(e.type, lang);
};

/** Naam van de actie in de taal van de site (nooit de Engelse beschrijving). */
export function activityTitle(e: ActivityEvent, lang: Lang): string {
  if (e.kind === 'site') return siteTitle(e, lang);
  if (e.kind === 'grant') return lang === 'uk' ? `ШІ підключено: ${e.subject || 'невідомий клієнт'}` : `AI verbonden: ${e.subject || 'onbekende klant'}`;
  // INTEG-001: zonder eigen naam zeggen WAT het is (een hulpmiddel, een commando op welk apparaat) — niet alleen de kale code.
  if (e.kind === 'tool') return textOf(e.type, lang)?.title || (lang === 'uk' ? `Інструмент «${e.type}»` : `Hulpmiddel «${e.type}»`);
  const label = COMMAND_LABELS[e.type];
  if (label) return lang === 'uk' ? label[0] : label[1];
  return lang === 'uk' ? `Команда «${e.type}» на пристрої${e.subject ? ` «${e.subject}»` : ''}` : `Commando «${e.type}» op apparaat${e.subject ? ` «${e.subject}»` : ''}`;
}
/** Waar de gebruiker heen moet om te handelen: een wachtende vraag leidt naar het beslisvenster, de rest naar het overzicht. */
export function activityLink(e: ActivityEvent, lang: Lang): { href: string; label: string } {
  const pending = e.status === 'pending_approval';
  if (e.kind === 'site') return { href: '', label: '' };
  return { href: `https://mcp.tarasevych.com/agents#${pending ? 'pending' : 'overview'}`, label: pending ? (lang === 'uk' ? 'Прийняти рішення' : 'Beslissen') : (lang === 'uk' ? 'Відкрити' : 'Openen') };
}
export const sourceLabel = (source: string, lang: Lang): string => ({
  claude: lang === 'uk' ? 'ШІ-підключення' : 'AI-verbinding', agent: lang === 'uk' ? 'Пристрій' : 'Apparaat', browser: lang === 'uk' ? 'Браузер' : 'Browser',
} as Record<string, string>)[source] || source;

/** Besturingssysteem van een apparaat in gewone woorden (alleen wat de agent zelf opgeeft). */
export const platformNaam = (p?: string): string => {
  const s = String(p || '').toLowerCase();
  if (!s) return '';
  return /win/.test(s) ? 'Windows' : /darwin|mac/.test(s) ? 'macOS' : /android/.test(s) ? 'Android' : /linux/.test(s) ? 'Linux' : /ios|iphone|ipad/.test(s) ? 'iOS' : p!.slice(0, 30);
};

/**
 * INTEG-001: over WIE of WAT een activiteit gaat — het apparaat («Пристрій «PC-kantoor» · Windows»), de AI-verbinding («Claude»), de
 * browser, en waarop (bestand, map, repo). Alleen wat de server echt meegeeft; nooit een gok.
 */
export function activiteitContext(e: ActivityEvent, lang: Lang): string | undefined {
  const delen: string[] = [];
  if (e.kind === 'command') delen.push(`${sourceLabel(e.source, lang)} «${e.subject}»`);
  else if (e.kind === 'grant') delen.push(`${lang === 'uk' ? 'ШІ' : 'AI'} · ${e.subject}`);
  // SEC-002 interface-02: de server geeft bij een aanroep de naam van de klant die hem vroeg (subject); anders de algemene bron.
  else if (e.kind === 'tool') delen.push(e.subject || sourceLabel(e.source, lang));
  else if (e.client) delen.push(e.client);
  const methodeLabel = vertaalAanmeldMethode(e.methode, lang);
  if (methodeLabel) delen.push(methodeLabel);
  const os = platformNaam(e.platform);
  if (os) delen.push(os);
  if (e.doel) {
    const ruwDoel = e.doel
      .split(/\s*·\s*/)
      .map((stuk) => vertaalAanmeldMethode(stuk, lang) || stuk.trim())
      .filter(Boolean)
      .join(' · ');
    if (ruwDoel && (!methodeLabel || ruwDoel.toLowerCase() !== methodeLabel.toLowerCase())) {
      const zonderDubbel = methodeLabel && ruwDoel.startsWith(`${methodeLabel} · `) ? ruwDoel.slice(methodeLabel.length + 3) : ruwDoel;
      if (zonderDubbel) delen.push(zonderDubbel.length > 80 ? `${zonderDubbel.slice(0, 79)}…` : zonderDubbel);
    }
  }
  const uit = delen.map((d) => d.trim()).filter(Boolean).join(' · ');
  return uit || undefined;
}

/** Hoe lang het duurde of al duurt, in mensentaal ("3 с", "2 хв"). */
export function durationText(e: ActivityEvent, lang: Lang, now = Date.now()): string {
  const end = e.finishedAt ?? now;
  const s = Math.max(0, Math.round((end - e.createdAt) / 1000));
  if (s < 60) return lang === 'uk' ? `${s} с` : `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return lang === 'uk' ? `${m} хв` : `${m} min`;
  const h = Math.round(m / 60);
  return lang === 'uk' ? `${h} год` : `${h} uur`;
}

const normaleActiviteitScope = (scope: string): string => {
  const schoon = String(scope || '').trim();
  if (isAnonMeldingScope(schoon)) return schoon || 'anon';
  const [basis, ...rest] = schoon.split(':');
  const kort = cacheAccountKey(basis);
  return rest.length > 0 ? `${kort}:${rest.join(':')}` : kort;
};

const READ_KEY = (scope: string) => `tsv:activity-read-v1:${normaleActiviteitScope(scope)}`;
const loadRead = (scope: string): Set<string> => {
  try {
    const norm = JSON.parse(localStorage.getItem(READ_KEY(scope)) || '[]') as string[];
    const ruwSleutel = `tsv:activity-read-v1:${scope || 'anon'}`;
    const ruw = ruwSleutel !== READ_KEY(scope) ? (JSON.parse(localStorage.getItem(ruwSleutel) || '[]') as string[]) : [];
    return new Set([...ruw, ...norm]);
  } catch {
    return new Set();
  }
};
/**
 * UI-014 (bug «позначене прочитаним лишається непрочитаним»): vroeger schreef elk tabblad zijn EIGEN set weg (laatste wint), zodat wat
 * een ander tabblad intussen gelezen had weer «ongelezen» werd; en `slice(-300)` gooide willekeurig ids weg. Nu: altijd samenvoegen met
 * wat er al staat, de nieuwste (laatst toegevoegde) 600 bewaren, en andere tabbladen volgen via het `storage`-event.
 */
export const READ_MAX = 600;
export const mergeRead = (a: Iterable<string>, b: Iterable<string>, max = READ_MAX): Set<string> => { const all = [...new Set([...a, ...b])]; return new Set(all.slice(Math.max(0, all.length - max))); };
const saveRead = (scope: string, ids: Set<string>): Set<string> => { const merged = mergeRead(loadRead(scope), ids); try { localStorage.setItem(READ_KEY(scope), JSON.stringify([...merged])); } catch { /* geen opslag */ } return merged; };

const ACTIVITEIT_SWR_MS = 12_000;
let activiteitCache: { sleutel: string; op: number; lijst: ActivityEvent[] } | null = null;
let activiteitLopend: { sleutel: string; taak: Promise<ActivityEvent[]> } | null = null;

/** Eén gedeelde ophaalfunctie voor `/api/owner/agents/activity` zodat CanoniekMeldingencentrum, HubRecent en snelle scope-overgangen geen 4× startstorm veroorzaken. */
export async function haalConnectorActiviteit(force = false): Promise<ActivityEvent[]> {
  const dienst = sessieDienst();
  const sleutel = `${dienst}|${typeof location !== 'undefined' ? location.origin : ''}`;
  if (!force && activiteitCache && activiteitCache.sleutel === sleutel && Date.now() - activiteitCache.op < ACTIVITEIT_SWR_MS) {
    return activiteitCache.lijst;
  }
  if (activiteitLopend && activiteitLopend.sleutel === sleutel) {
    return activiteitLopend.taak;
  }
  const taak = api
    .post('/api/owner/agents/activity', { service: dienst, tabContext: ecosystemTabContext(), sourceOrigin: location.origin }, { achtergrond: true })
    .then((res) => {
      const lijst: ActivityEvent[] = Array.isArray(res.data?.events) ? (res.data.events as ActivityEvent[]) : [];
      activiteitCache = { sleutel, op: Date.now(), lijst };
      return lijst;
    })
    .finally(() => {
      if (activiteitLopend?.taak === taak) activiteitLopend = null;
    });
  activiteitLopend = { sleutel, taak };
  return taak;
}

/**
 * Pollt het overzicht van wat Claude en uw apparaten of browsers doen, op elke pagina van de site (ook als u op een andere dienst zit),
 * en geeft een pop-up bij elk nieuw verzoek of elke nieuwe uitkomst. Stopt na een 401/403 (geen recht of geen sessie) tot de gebruiker wisselt.
 */
export function useConnectorActivity(scope: string, lang: Lang, toast: (notice: CanonicalNoticeInput) => void) {
  const normScope = normaleActiviteitScope(scope);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [read, setRead] = useState<Set<string>>(() => loadRead(scope));
  const [available, setAvailable] = useState(false);
  const known = useRef<Map<string, string> | null>(null);
  const stopped = useRef(false);
  const baselined = useRef(false);
  const scopeRef = useRef(normScope);
  scopeRef.current = normScope;
  const ref = useRef({ lang, toast });
  ref.current = { lang, toast };

  useEffect(() => { activiteitCache = null; setRead(loadRead(normScope)); known.current = null; baselined.current = false; stopped.current = isAnonMeldingScope(normScope); setEvents([]); setAvailable(false); }, [normScope]);

  const poll = useCallback(async () => {
    if (stopped.current || isAnonMeldingScope(scopeRef.current)) return;
    try {
      const list = await haalConnectorActiviteit();
      setEvents(list); setAvailable(true);
      // De allereerste keer op dit apparaat geldt alles wat er al was als gelezen: alleen wat daarna gebeurt telt als nieuw.
      if (!baselined.current) { baselined.current = true; try { if (localStorage.getItem(READ_KEY(scopeRef.current)) === null) { const all = new Set(list.map((e) => e.id)); saveRead(scopeRef.current, all); setRead(all); } } catch { /* geen opslag */ } }
      const { lang: l, toast: say } = ref.current;
      if (known.current) {
        const nuAct = Date.now();
        for (const e of list) {
          const before = known.current.get(e.id);
          if (before === e.status) continue;
          if (e.kind === 'site' && e.status !== 'failed') continue;
          const gebeurtenisTijd = e.finishedAt ?? e.createdAt;
          if (!before && gebeurtenisTijd > 0 && nuAct - gebeurtenisTijd > 120_000) continue;
          const title = activityTitle(e, l);
          const st = statusInfo(e.status, l);
          const onderwerp = `${e.source}|${e.kind}|${e.type}|${e.subject || ''}`;
          // INTEG-001: de pop-up weet welke regel in het paneel bij haar hoort (meldingId) en over wie/wat het gaat (context).
          const meldingId = `a:${e.id}`, context = activiteitContext(e, l);
          if (e.status === 'pending_approval') {
            // SEC-002 interface-02: bij een aanroep WIE vraagt (naam van de klant van de server), niet de algemene bron.
            const who = e.kind === 'tool' && e.subject ? e.subject : `${sourceLabel(e.source, l)}${e.kind === 'command' ? `, ${e.subject}` : ''}`;
            say({
              text: l === 'uk' ? `Очікує вашого рішення: ${title} (${who})` : `Wacht op uw beslissing: ${title} (${who})`,
              explain: meldingUitleg({ groep: 'waiting', sectie: 'mcp', lang: l }), kind: 'warning', source: 'mcp', transient: true, link: activityLink(e, l), topic: onderwerp, meldingId, context, createdAt: gebeurtenisTijd,
            });
          } else if (e.kind === 'grant') {
            say({
              text: title, kind: 'success', source: 'mcp', transient: true, meldingId, context, link: activityLink(e, l), createdAt: gebeurtenisTijd,
              explain: l === 'uk' ? `«${e.subject || 'невідомий клієнт'}» має доступ. Якщо це підключали не ви — відкличте його в розділі «Агенти».` : `«${e.subject || 'onbekende klant'}» heeft toegang. Koppelde u dit niet zelf, trek het dan in onder Agenten.`,
            });
          } else if (st.group !== 'active' && st.group !== 'waiting') {
            const m = activiteitMeldingTekst(e, l);
            say({ text: m.titel, explain: m.uitleg, kind: m.kind, source: m.bron, transient: true, link: m.link, topic: onderwerp, meldingId, context, createdAt: gebeurtenisTijd });
          }
        }
      }
      known.current = new Map(list.map((e) => [e.id, e.status]));
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (status === 401 || status === 403) { stopped.current = true; setAvailable(false); }
    }
  }, []);

  useEffect(() => {
    if (isAnonMeldingScope(normScope)) return undefined;
    let alive = true;
    const tick = () => { if (alive && !stopped.current && !document.hidden) void poll(); };
    tick();
    // Op de MCP-pagina (waar de gebruiker op beslissingen wacht) elke 10 s (HUB-04: nooit sneller); elders (bijv. de mail op een telefoon) zeldzamer: minder netwerk, batterij en CPU.
    const timer = window.setInterval(tick, serviceFromLocation() === 'mcp' ? 10000 : 60000);
    const visible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', visible);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [poll, normScope]);

  // Andere tabbladen (zelfde subdomein) en de server (alle subdomeinen/apparaten, src/meldingen/gelezen-sync.ts) houden dit gelijk.
  useEffect(() => {
    const opOpslag = (ev: StorageEvent) => { if (ev.key === READ_KEY(normScope)) setRead((current) => mergeRead(current, loadRead(normScope))); };
    window.addEventListener('storage', opOpslag);
    if (isAnonMeldingScope(normScope)) return () => { window.removeEventListener('storage', opOpslag); };
    const stop = abonneerGelezen((ids) => setRead((current) => { const next = mergeRead(current, ids); if (next.size === current.size) return current; saveRead(normScope, next); return next; }));
    return () => { window.removeEventListener('storage', opOpslag); stop(); };
  }, [normScope]);
  const markRead = (id: string) => { if (!isAnonMeldingScope(normScope)) stuurGelezen([id]); setRead((current) => { if (current.has(id)) return current; const next = new Set(current); next.add(id); return saveRead(normScope, next); }); };
  const markAllRead = () => { if (!isAnonMeldingScope(normScope)) stuurGelezen(events.map((e) => e.id)); setRead((current) => { const next = new Set(current); for (const e of events) next.add(e.id); return saveRead(normScope, next); }); };
  return { events, read, available, markRead, markAllRead, refresh: poll };
}

/** De sectie (dienst) van een activiteit: een site-actie heeft die in zijn bron; een agentopdracht hoort bij Agenten. */
const sectieVan = (e: ActivityEvent, lang: Lang): Section => styleOf(e.kind === 'site' ? e.source : 'mcp', lang).section;

/** Directe knop naar het onderdeel waar de melding te repareren of op te ruimen is. */
export function sectieLink(sectie: Section, lang: Lang): { href: string; label: string } | undefined {
  const dienst = SECTIE_DIENST[sectie];
  if (!dienst) return undefined;
  try {
    return { href: canonicalServiceUrl(dienst, '', lang), label: lang === 'uk' ? `Відкрити: ${sectionLabel(sectie, lang)}` : `Openen: ${sectionLabel(sectie, lang)}` };
  } catch {
    return undefined;
  }
}

/**
 * Tekst van een pop-up of regel over een activiteit: wat er gebeurde (titel + stand), de oorzaak en wat u nu kunt doen (uitleg),
 * de sectie, en de knop naar het onderdeel. Het onderwerp koppelt een latere gelukte stap aan deze mislukte stap.
 */
export function activiteitMeldingTekst(e: ActivityEvent, lang: Lang): { titel: string; uitleg: string; link?: { href: string; label: string }; kind: CanonicalNoticeKind; bron: string; onderwerp: string } {
  const st = statusInfo(e.status, lang);
  const groep = st.group as StatusGroep;
  const stand = activityStatusText(e, lang);
  const wat = e.kind === 'site' ? siteTitle(e, lang) : activityTitle(e, lang);
  // Staat de stand al in de titel (bv. «… відхилено»), dan niet nog eens erachter.
  const titel = wat.toLowerCase().includes(stand.toLowerCase()) ? wat : `${wat} — ${stand}`;
  const sectie = sectieVan(e, lang);
  const reden = activityCause(e, lang) || e.code || e.reden || '';
  const link = e.kind === 'site' ? sectieLink(sectie, lang) : activityLink(e, lang);
  return {
    titel,
    uitleg: meldingUitleg({ groep, sectie, lang, reden }),
    link: link?.href ? link : undefined,
    kind: soortVanStatus(groep),
    bron: e.kind === 'site' ? e.source : 'mcp',
    onderwerp: `${e.source}|${e.kind}|${e.type}|${e.subject || ''}`,
  };
}

/** Waarom een AI-actie op de site mislukte of geweigerd werd, in gewone woorden (leeg bij andere meldingen). */
export const activityCause = (e: ActivityEvent, lang: Lang): string => (e.kind === 'site' && e.type === 'owner.mcp.tool' ? siteToolOorzaak(e, lang) : '');
/** Status zoals de gebruiker hem moet lezen: geweigerd ≠ mislukt. */
export const activityStatusText = (e: ActivityEvent, lang: Lang): string =>
  (e.kind === 'site' && e.type === 'owner.mcp.tool' ? siteToolStatus(e, lang) : undefined) ?? statusInfo(e.status, lang).text;
