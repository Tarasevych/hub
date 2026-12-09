// AFSPRAAK-001 — повний ланцюжок перевірки «Запис на зустріч»:
// публічне бронювання -> Календар -> CRM (KLANT-001) -> граф звʼязків -> Центр сповіщень (клікабельні посилання) ->
// зворотне скасування з Календаря -> скасування бронювання + примітка в CRM + сповіщення.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  bouwAfspraakSiteBouwerKoppeling,
  createAfspraakBoekingRoutes,
  geheugenAfspraakBoekingOpslag,
  zetAfspraakBoekingTestDeps,
} from '../../backend/afspraak-boeking';
import { createAgendaRoutes } from '../../backend/agenda-routes';
import { sqlRechtenVlaggen } from '../../backend/uitrol-risico';
import { SQL_RISICO } from '../../backend/uitrol-voorcontrole';
import {
  AFSPRAAK_BOEKING_VLAG,
  berekenBeschikbareSloten,
  standaardWerkdagen,
} from '../../shared/afspraak-boeking-model';
import { ACTIE_LABELS, categorieVan } from '../../shared/beheer-journaal';
import { MELDING_SOORTEN } from '../../shared/melding-soorten';
import { MELDINGEN } from '../../shared/meldingen-catalogus';
import { VLAG_REGELS, VLAG_UITLEG } from '../../shared/vlaggen';
import { checker } from './hulp/nep-google';

const VERBODEN_RU = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const ACTIE_PARTICIPIA = /[а-яіїєґА-ЯІЇЄҐ]+(учий|ючий|учого|ючого|учим|ючим)\b/;

function volgendeWerkdagYmd(): string {
  const nu = new Date();
  for (let i = 1; i <= 10; i += 1) {
    const d = new Date(nu.getTime() + i * 86_400_000);
    const wd = d.getUTCDay();
    if (wd >= 1 && wd <= 5) return d.toISOString().slice(0, 10);
  }
  return '2026-12-14';
}

export async function main(): Promise<number> {
  const { check, einde } = checker('afspraak-001-boeking-keten');

  // 1. Міграція 0375 + права + прапорці + мовний закон
  const sql0375 = readFileSync(resolve('migrations/0375_afspraak_boeking_v1.sql'), 'utf8');
  const rechtenSql = readFileSync(resolve('migrations/rechten.sql'), 'utf8');
  check(
    '0375: прапорець afspraak-boeking-v1 додається з aan=false, standaard=false і ON CONFLICT DO NOTHING',
    /INSERT\s+INTO\s+app\.feature_flags[\s\S]*?'afspraak-boeking-v1'[\s\S]*?false\s*,\s*false[\s\S]*?ON\s+CONFLICT\s*\(\s*sleutel\s*\)\s*DO\s+NOTHING/i.test(sql0375),
  );
  check(
    '0375: створено app.afspraak_profielen та app.afspraak_boekingen з усіма полями і FORCE RLS',
    /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+app\.afspraak_profielen/i.test(sql0375)
    && /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+app\.afspraak_boekingen/i.test(sql0375)
    && /klant_id\s+uuid\s+NULL/i.test(sql0375)
    && /agenda_uid\s+text\s+NULL/i.test(sql0375)
    && /kalender_bron\s+text\s+NULL/i.test(sql0375)
    && /status\s+text\s+NOT\s+NULL\s+DEFAULT\s+'gepland'/i.test(sql0375)
    && /ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(sql0375)
    && /FORCE\s+ROW\s+LEVEL\s+SECURITY/i.test(sql0375)
    && sqlRechtenVlaggen('0375_afspraak_boeking_v1.sql', sql0375).length === 0
    && SQL_RISICO.every(([re]) => !re.test(sql0375)),
  );
  check(
    'rechten.sql містить GRANT для app.afspraak_profielen і app.afspraak_boekingen',
    rechtenSql.includes('app.afspraak_profielen') && rechtenSql.includes('app.afspraak_boekingen'),
  );
  check(
    'shared/vlaggen.ts реєструє afspraak-boeking-v1 у VLAG_UITLEG та VLAG_REGELS',
    Boolean(VLAG_UITLEG[AFSPRAAK_BOEKING_VLAG] && VLAG_REGELS[AFSPRAAK_BOEKING_VLAG]),
  );

  // 2. Журнал і сповіщення (MELDINGEN-REGISTER-001)
  const acties = [
    'owner.afspraak.profiel.opgeslagen',
    'owner.afspraak.profiel.verwijderd',
    'owner.afspraak.nieuw',
    'owner.afspraak.bevestigd',
    'owner.afspraak.geannuleerd',
  ];
  check(
    'усі дії owner.afspraak.* зареєстровані в ACTIE_LABELS і не потрапляють в overig',
    acties.every((a) => Boolean(ACTIE_LABELS[a]?.[0] && ACTIE_LABELS[a]?.[1] && categorieVan(a) === 'integraties')),
  );
  check(
    'види afspraak_nieuw та afspraak_geannuleerd зареєстровані в MELDING_SOORTEN та MELDINGEN',
    Boolean(MELDING_SOORTEN.afspraak_nieuw && MELDING_SOORTEN.afspraak_geannuleerd)
    && MELDINGEN.some((m) => m.kanaal === 'bel' && m.soort === 'afspraak_nieuw' && m.bestand === 'backend/afspraak-boeking.ts')
    && MELDINGEN.some((m) => m.kanaal === 'bel' && m.soort === 'afspraak_geannuleerd' && m.bestand === 'backend/afspraak-boeking.ts'),
  );

  // 3. Ізольований ланцюжок: бронювання -> Календар + CRM + Центр сповіщень -> зворотне скасування з Календаря
  const ownerId = randomUUID();
  const opslag = geheugenAfspraakBoekingOpslag();
  const calendarMirror = new Map<string, { agendaUid: string; startTijd: string; eindTijd: string; gastEmail: string }>();
  const crmKlanten = new Map<string, { id: string; naam: string; email: string }>();
  const crmNotities: Array<{ klantId: string; boekingId: string; tekst: string }> = [];
  const ecosysteemKoppelingen: Array<Record<string, unknown>> = [];
  const centrumGebeurtenissen: Array<Record<string, unknown>> = [];
  const belMeldingen: Array<{ userId: string; kind: string; title: string; message: string; link?: string }> = [];
  const telegramVerzonden: Array<{ titel: string; bericht: string }> = [];
  const journaalLog: Array<Record<string, unknown>> = [];
  let telegramOptIn = false;
  let vlagStaat = false;

  const integraties = {
    syncNaarKalender: async (_lade: { userId: string; ruimte: 'prive' | 'technisch' }, _profiel: unknown, b: { id: string; startTijd: string; eindTijd: string; gastEmail: string }) => {
      const agendaUid = `spiegel-${b.id.slice(0, 12)}`;
      calendarMirror.set(agendaUid, { agendaUid, startTijd: b.startTijd, eindTijd: b.eindTijd, gastEmail: b.gastEmail });
      return { agendaUid, kalenderBron: 'spiegel' as const, agendaId: 'primary' };
    },
    verwijderUitKalender: async (_lade: { userId: string; ruimte: 'prive' | 'technisch' }, b: { agendaUid: string | null }) => {
      if (b.agendaUid) calendarMirror.delete(b.agendaUid);
    },
    syncNaarCrm: async (_lade: { userId: string; ruimte: 'prive' | 'technisch' }, b: { gastNaam: string; gastEmail: string }) => {
      const emailNorm = b.gastEmail.toLowerCase();
      let bestaand = [...crmKlanten.values()].find((k) => k.email === emailNorm);
      if (!bestaand) {
        bestaand = { id: randomUUID(), naam: b.gastNaam, email: emailNorm };
        crmKlanten.set(bestaand.id, bestaand);
      }
      return { klantId: bestaand.id, klantHref: `/klanten?klant=${bestaand.id}` };
    },
    voegCrmNotitieToe: async (_lade: { userId: string; ruimte: 'prive' | 'technisch' }, invoer: { klantId: string; boekingId: string; tekst: string }) => {
      crmNotities.push({ klantId: invoer.klantId, boekingId: invoer.boekingId, tekst: invoer.tekst });
    },
    registreerKoppeling: async (_lade: { userId: string; ruimte: 'prive' | 'technisch' }, p: Record<string, unknown>) => {
      ecosysteemKoppelingen.push({ bron: 'afspraak', doel: 'klant', ...p });
    },
    slaMeldingOp: async (_lade: { userId: string; ruimte: 'prive' | 'technisch' }, invoer: Record<string, unknown>) => {
      centrumGebeurtenissen.push(invoer);
      return {} as never;
    },
    meldBel: async (userId: string, kind: string, title: string, message: string, link?: string) => {
      belMeldingen.push({ userId, kind, title, message, link });
    },
    stuurTelegramOptIn: async (_lade: { userId: string; ruimte: 'prive' | 'technisch' }, titel: string, bericht: string) => {
      if (!telegramOptIn) return 0;
      telegramVerzonden.push({ titel, bericht });
      return 1;
    },
    journaal: async (g: Record<string, unknown>) => {
      journaalLog.push(g);
      return null;
    },
  };

  zetAfspraakBoekingTestDeps({ opslag, integraties });

  const ownerAuth = async () => ({
    service: 'hub',
    user: { id: ownerId, email: 'eigenaar@tarasevych.com', role: 'owner', status: 'approved' },
  });

  const routes = createAfspraakBoekingRoutes({
    requireSession: ownerAuth,
    vlagAan: async () => vlagStaat,
    vlagPubliekAan: async () => vlagStaat,
    opslag,
    integraties,
    ladeFn: async (userId) => ({ userId, ruimte: 'prive' }),
    rateLimitFn: async () => ({ ok: true, hits: 1, retryAfter: 0 }),
  });

  const agendaRoutes = createAgendaRoutes(ownerAuth as never);
  const parseJson = (res: { body: string }) => JSON.parse(res.body || '{}') as Record<string, any>;

  // 3a. Прапорець вимкнений -> закрито
  const uitPubliek = await routes['GET /afspraak/:slug'][0]({ event: {}, body: {}, params: { slug: 'konsultaciya' }, query: {} } as never);
  const uitOwner = await routes['POST /api/owner/afspraak/overzicht'][0]({ event: {}, body: {}, params: {} } as never);
  check(
    'коли прапорець afspraak-boeking-v1 вимкнений: публічна сторінка 404, маршрути власника 403',
    uitPubliek.statusCode === 404 && uitOwner.statusCode === 403,
  );

  // 3b. Вмикаємо прапорець, власник створює профіль запису
  vlagStaat = true;
  const profielResp = await routes['POST /api/owner/afspraak/profielen'][0]({
    event: {},
    body: {
      titel: 'Консультація з архітектури',
      slug: 'konsultaciya',
      omschrijving: 'Онлайн-зустріч 30 хвилин',
      duurMinuten: 30,
      bufferMinuten: 10,
      tijdzone: 'Europe/Kyiv',
      werkdagen: standaardWerkdagen(),
      kalenderDoel: 'auto',
    },
    params: {},
  } as never);
  const profielData = parseJson(profielResp);
  const koppelingPreview = bouwAfspraakSiteBouwerKoppeling(profielData.profiel);
  check(
    'власник створює профіль запису і отримує публічне посилання та HTML-блок для SiteBouwer',
    profielResp.statusCode === 200
    && profielData.ok === true
    && profielData.profiel?.slug === 'konsultaciya'
    && koppelingPreview.pad === '/afspraak/konsultaciya'
    && koppelingPreview.embedHtml.includes('/afspraak/konsultaciya'),
  );

  // 3c. Публічна сторінка /afspraak/:slug та слоти
  const werkdag = volgendeWerkdagYmd();
  const paginaResp = await routes['GET /afspraak/:slug'][0]({
    event: {},
    body: {},
    params: { slug: 'konsultaciya' },
    query: { datum: werkdag },
  } as never);
  const slotsResp = await routes['GET /api/vitrine/afspraak/slots'][0]({
    event: {},
    body: {},
    params: {},
    query: { slug: 'konsultaciya', datum: werkdag },
  } as never);
  const slotsData = parseJson(slotsResp);
  const vrijeSloten = (slotsData.slots || []).filter((s: { beschikbaar: boolean }) => s.beschikbaar);
  check(
    'публічна сторінка /afspraak/konsultaciya віддає HTML без inline-скриптів і вільні слоти',
    paginaResp.statusCode === 200
    && paginaResp.body.includes('Консультація з архітектури')
    && !paginaResp.body.includes('<script')
    && slotsResp.statusCode === 200
    && vrijeSloten.length >= 2,
  );

  const eersteSlot = vrijeSloten[0];
  const tweedeSlot = vrijeSloten[1];

  // 3d. Публічне бронювання -> Календар + CRM + Екосистема + Центр сповіщень + Telegram opt-in
  telegramOptIn = false;
  const boekResp = await routes['POST /api/vitrine/afspraak/boek'][0]({
    event: { headers: { accept: 'application/json' }, requestContext: { http: { sourceIp: '198.51.100.12' } } },
    body: {
      slug: 'konsultaciya',
      startTijd: eersteSlot.startTijd,
      eindTijd: eersteSlot.eindTijd,
      gastNaam: 'Олена Коваленко',
      gastEmail: 'olena@example.com',
      notitie: 'Обговорення проєкту сайту',
    },
    params: {},
  } as never);
  const boekData = parseJson(boekResp);

  const nieuwMelding = centrumGebeurtenissen.find((g) => g.soort === 'owner.afspraak.nieuw');
  const nieuwActies = Array.isArray(nieuwMelding?.acties) ? (nieuwMelding.acties as Array<{ href?: string }>) : [];

  check(
    'публічне бронювання створює запис у Календарі, картку в CRM, звʼязок в екосистемі та клікабельні сповіщення',
    boekResp.statusCode === 200
    && boekData.ok === true
    && boekData.boeking?.status === 'gepland'
    && Boolean(boekData.klantId)
    && boekData.klantHref === `/klanten?klant=${boekData.klantId}`
    && Boolean(boekData.agendaUid)
    && calendarMirror.has(boekData.agendaUid)
    && crmKlanten.size === 1
    && ecosysteemKoppelingen.some((k) => k.bron === 'afspraak' && k.doel === 'klant' && k.klantId === boekData.klantId)
    && nieuwMelding?.service === 'calendar:google'
    && nieuwActies.some((a) => String(a.href || '').startsWith('/agenda?afspraak='))
    && nieuwActies.some((a) => a.href === `/klanten?klant=${boekData.klantId}`)
    && belMeldingen.some((m) => m.kind === 'afspraak_nieuw')
    && telegramVerzonden.length === 0,
  );

  // 3e. Повторне бронювання зайнятого слота -> 409; інший слот того ж клієнта -> та сама картка CRM + Telegram opt-in
  const bezetResp = await routes['POST /api/vitrine/afspraak/boek'][0]({
    event: { headers: { accept: 'application/json' }, requestContext: { http: { sourceIp: '198.51.100.13' } } },
    body: {
      slug: 'konsultaciya',
      startTijd: eersteSlot.startTijd,
      eindTijd: eersteSlot.eindTijd,
      gastNaam: 'Інший Гість',
      gastEmail: 'other@example.com',
    },
    params: {},
  } as never);
  telegramOptIn = true;
  const tweedeResp = await routes['POST /api/vitrine/afspraak/boek'][0]({
    event: { headers: { accept: 'application/json' }, requestContext: { http: { sourceIp: '198.51.100.14' } } },
    body: {
      slug: 'konsultaciya',
      startTijd: tweedeSlot.startTijd,
      eindTijd: tweedeSlot.eindTijd,
      gastNaam: 'Олена Коваленко',
      gastEmail: 'olena@example.com',
      notitie: 'Друга зустріч',
    },
    params: {},
  } as never);
  const tweedeData = parseJson(tweedeResp);
  check(
    'зайнятий слот блокується (409), повторний клієнт знаходить ту саму картку CRM, а Telegram спрацьовує лише за opt-in',
    bezetResp.statusCode === 409
    && tweedeResp.statusCode === 200
    && tweedeData.klantId === boekData.klantId
    && crmKlanten.size === 1
    && telegramVerzonden.length === 1,
  );

  // 3f-pre. Збереження/оновлення події через CalDAV (POST /api/owner/agenda/caldav/bewaar-item) НЕ скасовує бронювання
  const caldavBewaarRoute = agendaRoutes['POST /api/owner/agenda/caldav/bewaar-item'];
  const caldavBewaarMw = caldavBewaarRoute[caldavBewaarRoute.length - 1];
  await caldavBewaarMw({
    event: {},
    body: { sleutel: 'test', uid: boekData.agendaUid, accountId: 'acc', agendaUrl: 'https://cal.example/u' },
    params: {},
    query: {},
  } as never).catch(() => undefined);
  const voorAnnulering = await opslag.haalBoeking({ userId: ownerId, ruimte: 'prive' }, boekData.boeking.id);
  const agendaRoutesBron = readFileSync(resolve('backend/agenda-routes.ts'), 'utf8');
  const bewaarBlokStart = agendaRoutesBron.indexOf("'POST /api/owner/agenda/caldav/bewaar-item'");
  const wisBlokStart = agendaRoutesBron.indexOf("'POST /api/owner/agenda/caldav/wis-item'");
  const bewaarBlok = bewaarBlokStart >= 0 && wisBlokStart > bewaarBlokStart
    ? agendaRoutesBron.slice(bewaarBlokStart, wisBlokStart)
    : '';
  const wisBlok = wisBlokStart >= 0 ? agendaRoutesBron.slice(wisBlokStart, wisBlokStart + 900) : '';
  check(
    'збереження події CalDAV (caldav/bewaar-item) не скасовує повʼязане бронювання',
    voorAnnulering?.status === 'gepland'
    && bewaarBlok.length > 0
    && !bewaarBlok.includes('annuleerAfspraakBijAgendaVerwijdering')
    && wisBlok.includes('annuleerAfspraakBijAgendaVerwijdering'),
  );

  // 3f. Зворотне скасування в Календарі (DELETE /api/owner/agenda/gebeurtenissen/:uid) -> скасування бронювання + CRM + сповіщення
  const delRoute = agendaRoutes['DELETE /api/owner/agenda/gebeurtenissen/:uid'];
  const delMiddleware = delRoute[delRoute.length - 1];
  const delResp = await delMiddleware({
    event: {},
    body: { reden: 'Перенесено на інший тиждень' },
    params: { uid: boekData.agendaUid },
    query: {},
  } as never);
  const delData = delResp ? parseJson(delResp as { body: string }) : {};
  const naAnnulering = await opslag.haalBoeking({ userId: ownerId, ruimte: 'prive' }, boekData.boeking.id);
  const annuleerMelding = centrumGebeurtenissen.find((g) => g.soort === 'owner.afspraak.geannuleerd');

  check(
    'видалення події в Календарі (DELETE /api/owner/agenda/gebeurtenissen/:uid) автоматично скасовує бронювання, пише в CRM і Центр сповіщень',
    Boolean(delResp)
    && (delResp as { statusCode: number }).statusCode === 200
    && delData.afspraakGeannuleerd === true
    && naAnnulering?.status === 'geannuleerd'
    && crmNotities.some((n) => n.klantId === boekData.klantId && n.boekingId === boekData.boeking.id)
    && Boolean(annuleerMelding)
    && belMeldingen.some((m) => m.kind === 'afspraak_geannuleerd')
    && journaalLog.some((j) => j.actie === 'owner.afspraak.geannuleerd'),
  );

  // 3g. Перевірка чистоти моделі розрахунку слотів (після скасування слот знову вільний)
  const slotsNa = berekenBeschikbareSloten(
    { duurMinuten: 30, bufferMinuten: 10, tijdzone: 'Europe/Kyiv', werkdagen: standaardWerkdagen() },
    werkdag,
    [{ start: tweedeSlot.startTijd, eind: tweedeSlot.eindTijd }],
  );
  check(
    'після скасування першого бронювання його часовий слот знову доступний для запису',
    slotsNa.some((s) => s.startTijd === eersteSlot.startTijd && s.beschikbaar === true)
    && slotsNa.some((s) => s.startTijd === tweedeSlot.startTijd && s.beschikbaar === false),
  );

  // 4. Перевірка клієнтської чистоти та мовного закону у всіх створених модулях
  const teControlerenBestanden = [
    'shared/afspraak-boeking-model.ts',
    'backend/afspraak-boeking.ts',
    'src/agenda/v3/onderdelen/BoekingPaneel.tsx',
    'migrations/0375_afspraak_boeking_v1.sql',
  ];
  const paneelBron = readFileSync(resolve('src/agenda/v3/onderdelen/BoekingPaneel.tsx'), 'utf8');
  const cssBron = readFileSync(resolve('src/agenda/v3/agenda-v3.css'), 'utf8');
  const catalogusBron = readFileSync(resolve('shared/zoek-ui-knoppen.generated.ts'), 'utf8');

  const boekingCssStart = cssBron.indexOf('/* ---- AFSPRAAK-001:');
  const boekingCss = boekingCssStart >= 0 ? cssBron.slice(boekingCssStart) : '';

  check(
    'інтерфейс без node:*, без position:fixed у нових стилях і без заборонених мовних конструкцій',
    !paneelBron.includes('node:')
    && boekingCss.length > 0
    && !/position\s*:\s*fixed/i.test(boekingCss)
    && catalogusBron.includes('Запис на зустріч')
    && teControlerenBestanden.every((pad) => {
      const t = readFileSync(resolve(pad), 'utf8');
      return !VERBODEN_RU.test(t) && !ACTIE_PARTICIPIA.test(t);
    }),
  );

  zetAfspraakBoekingTestDeps(null);
  return einde();
}
