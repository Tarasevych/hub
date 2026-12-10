// SAMENHANG-002 (10.12.2026, besluit van de eigenaar t527u / t529u) — de afhankelijkheden van instellingen over de HELE site, puur
// (zonder database of netwerk; feiten.ts verzamelt de echte toestand, routes.ts geeft ze door). Eén bron van waarheid voor:
// sleutels (tvh_-agentsleutels, apparaatsleutels, MCP-verbindingen), AI-toestemmingen (app.ai_grants), «Стоп» van de eigenaar,
// Telegram met het recht «Сповіщення», stille uren, motoren en vlaggen van ПАІ.
// Залежності налаштувань по всьому сайту. Для кожного конфлікту: що саме обмежує, чому, точне місце (deepLink + terugPad) і, де це
// безпечно, НАЯВНИЙ маршрут сервера (oplossingActie) з переліком наслідків. Нічого не дублює рідні сторінки.
import type { SamenhangActie, SamenhangConflict, SamenhangItem, Tweetalig } from '../../shared/samenhang';
import type { SiteTermijn } from '../../shared/termijnen';
import type { MotorId, MotorStatus } from '../../shared/proactief/model';

export type GrantFeit = { id: string; capability: string; tot: number | null; termijn: SiteTermijn | null; always: boolean; domains: string[] };
export type AgentFeit = { id: string; naam: string; platform: string; tokenTot: number | null; grants: GrantFeit[] };
export type SleutelFeit = { id: string; naam: string; ruimte: 'prive' | 'technisch'; tot: number | null; rechten: number };
export type VerbindingFeit = { id: string; naam: string; tot: number | null; duur: string | null };
export type VlagFeit = { sleutel: string; aan: boolean; vereist: string[]; functie: Tweetalig };
export type Feiten = {
  nu: number;
  isEigenaar: boolean;
  /** «Стоп» van de eigenaar van de site (app.user_ai_settings.blocked_at). */
  geblokkeerd: { op: number; reden: string } | null;
  agenten: AgentFeit[];
  sleutels: SleutelFeit[];
  verbindingen: VerbindingFeit[];
  telegram: { koppelingen: number; metMeldingen: number };
  stil: { aan: boolean; van: string; tot: string } | null;
  vlaggen: VlagFeit[];
  /** null = ПАІ niet zichtbaar voor deze mens (hoofdvlag uit). */
  pai: { ingesteld: boolean; motor: MotorId | null; briefingTijd: string | null; motoren: MotorStatus[] } | null;
};
export type Hosts = { hub: string; mcp: string; admin: string };

export const datumNl = (ms: number): string => new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(ms)).replace(/\//g, '.');
const tw = (uk: string, nl: string): Tweetalig => [uk, nl];

/** Laatste einde van een rij toestemmingen: null zodra één ervan geen einde heeft. */
export function eindeVan(grants: readonly GrantFeit[]): number | null {
  let max = 0;
  for (const g of grants) { if (g.tot === null) return null; max = Math.max(max, g.tot); }
  return max;
}
const minuut = (t: string | null): number | null => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** Valt een tijdstip «HH:MM» in het venster van de stille uren (ook over middernacht)? */
export function inStilleUren(tijd: string | null, stil: Feiten['stil']): boolean {
  const t = minuut(tijd), van = minuut(stil?.van ?? null), tot = minuut(stil?.tot ?? null);
  if (!stil?.aan || t === null || van === null || tot === null || van === tot) return false;
  return van < tot ? t >= van && t < tot : t >= van || t < tot;
}

export function bouwSamenhang(f: Feiten, h: Hosts): SamenhangItem[] {
  const items: SamenhangItem[] = [];
  const agents = 'https://' + h.mcp + '/agents';
  const hub = 'https://' + h.hub;
  const gestopt = f.geblokkeerd !== null;
  const stopReden: Tweetalig | null = gestopt ? tw(
    'Власник сайту зупинив доступ ШІ для вашого облікового запису (' + datumNl(f.geblokkeerd!.op) + '). Поки зупинку не знято, жоден ключ і жоден дозвіл не діють.',
    'De eigenaar van de site heeft de AI-toegang van uw account gestopt (' + datumNl(f.geblokkeerd!.op) + '). Zolang dat zo is, werkt geen enkele sleutel of toestemming.') : null;
  const stopConflict: SamenhangConflict[] = gestopt ? [{
    met: 'stop.ai', beperkend: tw('«Стоп» власника сайту', '«Stop» van de eigenaar van de site'), reden: stopReden!,
    deepLink: agents + '#toegang', terugPad: null, oplossingActie: null,
  }] : [];

  // ------------------------------------------------------------------ «Стоп»
  items.push({
    id: 'stop.ai', naam: tw('Доступ ШІ не зупинено («Стоп»)', 'AI-toegang niet gestopt («Stop»)'), plekken: ['proactief', 'toegang', 'sleutels', 'mcp'],
    staat: gestopt ? 'onbeschikbaar' : 'aan', vereist: [], conflicten: [], reden: stopReden, instellenPad: agents + '#toegang',
    voordelen: [], nadelen: [], wieKan: gestopt ? 'eigenaar' : 'gebruiker',
  });

  // ------------------------------------------------------------------ AI-toestemmingen per apparaat/browser tegen de apparaatsleutel
  for (const a of f.agenten) {
    const actief = a.grants.filter((g) => g.tot === null || g.tot > f.nu);
    if (!actief.length) continue;
    const einde = eindeVan(actief);
    const conflicten: SamenhangConflict[] = [...stopConflict];
    if (a.tokenTot !== null && (einde === null || a.tokenTot < einde - 60_000)) {
      // De langste toestemmingen opnieuw bevestigen via de route van de toestemmingenpagina: addGrants laat de apparaatsleutel
      // dan precies meegroeien (NULL bij «Завжди»). Alleen met een bekende termijn; oude rijen zonder termijn → alleen de plek.
      const langste = actief.filter((g) => g.tot === einde && g.termijn !== null);
      const termijn = langste[0]?.termijn ?? null;
      const actie: SamenhangActie | null = langste.length ? {
        tekst: termijn === 'altijd' ? tw('Подовжити ключ пристрою: без кінця', 'Apparaatsleutel verlengen: zonder einde') : tw('Подовжити ключ пристрою до кінця дозволу', 'Apparaatsleutel verlengen tot het einde van de toestemming'),
        route: '/api/owner/ai/grants/add',
        lichaam: { grants: langste.map((g) => ({ agentId: a.id, capability: g.capability, domains: g.domains, always: g.always, termijn: g.termijn })) },
        stapOp: true,
        gevolgen: {
          aan: [termijn === 'altijd' ? tw('Ключ пристрою «' + a.naam + '» діятиме без кінця — до відкликання або «Стоп»', 'Apparaatsleutel «' + a.naam + '» geldt zonder einde — tot intrekken of «Stop»')
            : tw('Ключ пристрою «' + a.naam + '» діятиме до ' + datumNl(einde!), 'Apparaatsleutel «' + a.naam + '» geldt tot ' + datumNl(einde!))],
          uit: [],
        },
      } : null;
      conflicten.push({
        met: 'apparaatsleutel:' + a.id,
        beperkend: tw('Ключ пристрою «' + a.naam + '» діє до ' + datumNl(a.tokenTot), 'Apparaatsleutel «' + a.naam + '» geldig tot ' + datumNl(a.tokenTot)),
        reden: einde === null
          ? tw('Дозвіл «Завжди» не діятиме довше за ключ, яким пристрій входить: ' + datumNl(a.tokenTot) + ' ключ закінчиться, і пристрій не зможе підключитися.',
            'Toestemming «Altijd» werkt niet langer dan de sleutel waarmee het apparaat inlogt: op ' + datumNl(a.tokenTot) + ' verloopt de sleutel en kan het apparaat niet meer verbinden.')
          : tw('Дозвіл діє до ' + datumNl(einde) + ', а ключ пристрою — лише до ' + datumNl(a.tokenTot) + '.', 'De toestemming geldt tot ' + datumNl(einde) + ', de apparaatsleutel maar tot ' + datumNl(a.tokenTot) + '.'),
        deepLink: agents + '#toegang', terugPad: null, oplossingActie: actie,
      });
    }
    items.push({
      id: 'toegang:' + a.id, naam: einde === null ? tw('Дозвіл «Завжди» для «' + a.naam + '»', 'Toestemming «Altijd» voor «' + a.naam + '»') : tw('Дозволи для «' + a.naam + '» до ' + datumNl(einde), 'Toestemmingen voor «' + a.naam + '» tot ' + datumNl(einde)),
      plekken: ['toegang', 'sleutels'], staat: gestopt ? 'onbeschikbaar' : conflicten.length ? 'deels' : 'aan', vereist: ['stop.ai'], conflicten,
      reden: gestopt ? stopReden : conflicten.length ? tw('Обмежено строком ключа пристрою', 'Begrensd door de looptijd van de apparaatsleutel') : null,
      instellenPad: agents + '#toegang', voordelen: [], nadelen: [], wieKan: 'gebruiker',
    });
  }

  // ------------------------------------------------------------------ agentsleutels tvh_ («Підключити вручну»)
  for (const s of f.sleutels) {
    const conflicten: SamenhangConflict[] = [...stopConflict];
    if (s.tot !== null && s.rechten > 0) {
      conflicten.push({
        met: 'sleutel:' + s.id,
        beperkend: tw('Ключ «' + s.naam + '» діє до ' + datumNl(s.tot), 'Sleutel «' + s.naam + '» geldig tot ' + datumNl(s.tot)),
        reden: tw('Права цього ключа («Доступи») не мають строку, але сам ключ закінчиться ' + datumNl(s.tot) + ' — після цього ШІ не підключиться.',
          'De rechten van deze sleutel («Toegang») hebben geen einde, maar de sleutel zelf verloopt op ' + datumNl(s.tot) + ' — daarna kan de AI niet meer verbinden.'),
        deepLink: agents + '#tokens', terugPad: null,
        oplossingActie: {
          tekst: tw('Перевипустити ключ безстроково', 'Sleutel opnieuw uitgeven zonder einde'),
          route: '/api/mcp/tokens/vernieuwen', lichaam: { id: s.id, termijn: 'altijd' }, stapOp: true,
          gevolgen: {
            aan: [tw('Новий ключ «' + s.naam + '» — без кінця, з тими самими правами (його покажуть один раз)', 'Nieuwe sleutel «' + s.naam + '» — zonder einde, met dezelfde rechten (één keer getoond)')],
            uit: [tw('Старий ключ перестане діяти одразу: у ШІ треба вставити новий', 'De oude sleutel werkt meteen niet meer: zet de nieuwe in de AI')],
          },
        },
      });
    }
    items.push({
      id: 'sleutel:' + s.id, naam: tw('Ключ «' + s.naam + '»', 'Sleutel «' + s.naam + '»'), plekken: s.ruimte === 'technisch' ? ['mcp'] : ['sleutels', 'mcp', 'toegang'],
      staat: gestopt ? 'onbeschikbaar' : conflicten.length ? 'deels' : 'aan', vereist: ['stop.ai'], conflicten,
      reden: gestopt ? stopReden : s.tot !== null ? tw('Діє до ' + datumNl(s.tot), 'Geldig tot ' + datumNl(s.tot)) : null,
      instellenPad: agents + '#tokens',
      voordelen: s.tot === null ? [tw('Не треба поновлювати', 'Hoeft niet vernieuwd te worden')] : [tw('Сам перестане діяти після строку', 'Stopt vanzelf na de termijn')],
      nadelen: s.tot === null ? [tw('Якщо ключ витече, він працюватиме, доки ви його не відкличете', 'Lekt de sleutel, dan werkt hij tot u hem intrekt')] : [tw('Після строку ШІ треба підключити знову', 'Na de termijn moet de AI opnieuw verbinden')],
      wieKan: 'gebruiker',
    });
  }

  // ------------------------------------------------------------------ MCP-verbindingen (OAuth): vernieuwen kan alleen de AI-klant zelf
  for (const v of f.verbindingen) {
    const conflicten: SamenhangConflict[] = [...stopConflict];
    if (v.tot !== null) conflicten.push({
      met: 'verbinding:' + v.id,
      beperkend: tw('Підключення «' + v.naam + '» діє до ' + datumNl(v.tot), 'Verbinding «' + v.naam + '» geldig tot ' + datumNl(v.tot)),
      reden: tw('Права підключення не мають строку, але саме підключення закінчиться ' + datumNl(v.tot) + '. Новий строк (зокрема «Безстроково») обирають, коли ШІ підключається знову — це робить сам ШІ-клієнт, тому кнопки тут немає.',
        'De rechten van de verbinding hebben geen einde, maar de verbinding zelf verloopt op ' + datumNl(v.tot) + '. Een nieuwe termijn (ook «Zonder einde») kiest u wanneer de AI opnieuw verbindt — dat doet de AI-client zelf, daarom staat hier geen knop.'),
      deepLink: agents + '#ai', terugPad: null, oplossingActie: null,
    });
    items.push({
      id: 'verbinding:' + v.id, naam: tw('Підключення «' + v.naam + '»', 'Verbinding «' + v.naam + '»'), plekken: ['mcp', 'toegang'],
      staat: gestopt ? 'onbeschikbaar' : conflicten.length ? 'deels' : 'aan', vereist: ['stop.ai'], conflicten,
      reden: gestopt ? stopReden : v.tot !== null ? tw('Діє до ' + datumNl(v.tot), 'Geldig tot ' + datumNl(v.tot)) : null,
      instellenPad: agents + '#ai', voordelen: [], nadelen: [], wieKan: 'gebruiker',
    });
  }

  // ------------------------------------------------------------------ vlaggen (alleen de eigenaar zet ze)
  const vlag = new Map(f.vlaggen.map((v) => [v.sleutel, v]));
  for (const v of f.vlaggen) {
    const conflicten: SamenhangConflict[] = [];
    for (const r of v.vereist) {
      const andere = vlag.get(r);
      if (v.aan && andere && !andere.aan) conflicten.push({
        met: 'vlag:' + r, beperkend: tw('Функція «' + andere.functie[0] + '» вимкнена', 'Functie «' + andere.functie[1] + '» staat uit'),
        reden: tw('«' + v.functie[0] + '» працює лише разом із «' + andere.functie[0] + '».', '«' + v.functie[1] + '» werkt alleen samen met «' + andere.functie[1] + '».'),
        deepLink: f.isEigenaar ? 'https://' + h.admin + '/flags' : null, terugPad: null, oplossingActie: null,
      });
    }
    items.push({
      id: 'vlag:' + v.sleutel, naam: v.functie, plekken: v.sleutel.startsWith('telegram') ? ['meldingen', 'proactief'] : ['proactief'],
      staat: !v.aan ? 'uit' : conflicten.length ? 'onbeschikbaar' : 'aan', vereist: v.vereist.map((x) => 'vlag:' + x), conflicten,
      reden: conflicten.length ? conflicten[0].reden : v.aan ? null : tw('Власник сайту ще не ввімкнув цю функцію для вас.', 'De eigenaar van de site heeft deze functie nog niet voor u aangezet.'),
      instellenPad: f.isEigenaar ? 'https://' + h.admin + '/flags' : null, voordelen: [], nadelen: [], wieKan: 'eigenaar',
    });
  }
  const vlagAan = (k: string) => vlag.get(k)?.aan === true;

  // ------------------------------------------------------------------ Telegram en stille uren
  const tg = f.telegram;
  items.push({
    id: 'telegram.meldingen', naam: tw('Telegram із правом «Сповіщення»', 'Telegram met het recht «Meldingen»'), plekken: ['meldingen', 'proactief'],
    staat: tg.metMeldingen > 0 ? 'aan' : tg.koppelingen > 0 ? 'uit' : 'onbeschikbaar', vereist: vlag.has('telegram-v2') ? ['vlag:telegram-v2'] : [], conflicten: [],
    reden: tg.metMeldingen > 0 ? null : tg.koppelingen > 0
      ? tw('Telegram прив’язано, але без права «Сповіщення».', 'Telegram is gekoppeld, maar zonder het recht «Meldingen».')
      : tw('Немає прив’язаного Telegram.', 'Er is geen Telegram gekoppeld.'),
    instellenPad: hub + '/instellingen#aanmeldmethoden-telegram',
    voordelen: [tw('Сповіщення приходять у телефон навіть без сайту', 'Meldingen komen op de telefoon, ook zonder de site')],
    nadelen: [tw('Telegram бачить текст сповіщення', 'Telegram ziet de tekst van de melding')], wieKan: 'gebruiker',
  });
  items.push({
    id: 'meldingen.stille-uren', naam: f.stil?.aan ? tw('Тихі години ' + f.stil.van + '–' + f.stil.tot, 'Stille uren ' + f.stil.van + '–' + f.stil.tot) : tw('Тихі години', 'Stille uren'),
    plekken: ['meldingen', 'proactief'], staat: f.stil?.aan ? 'aan' : 'uit', vereist: [], conflicten: [], reden: null, instellenPad: hub + '/instellingen#melding',
    voordelen: [tw('Уночі нічого не спливає й не звучить', '’s nachts springt en klinkt er niets')], nadelen: [tw('Сповіщення в цей час приходять пізніше', 'Meldingen in die tijd komen later')], wieKan: 'gebruiker',
  });

  // ------------------------------------------------------------------ ПАІ
  if (f.pai) {
    const p = f.pai;
    items.push({
      id: 'pai', naam: tw('AI-асистент', 'AI-assistent'), plekken: ['proactief'], staat: gestopt ? 'onbeschikbaar' : p.ingesteld ? 'aan' : 'uit', vereist: ['stop.ai', 'vlag:proactief-v1'],
      conflicten: [...stopConflict], reden: gestopt ? stopReden : p.ingesteld ? null : tw('Асистента ще не налаштовано: оберіть рушій і час брифінгу.', 'De assistent is nog niet ingesteld: kies een motor en de tijd van de briefing.'),
      instellenPad: agents + '#asistent', voordelen: [tw('Сам помічає ціни, накладки й оголошення', 'Ziet zelf prijzen, overlappingen en advertenties')],
      nadelen: [tw('Читає дозволені скриньки й календарі', 'Leest de toegestane postbussen en agenda’s')], wieKan: 'gebruiker',
    });
    for (const m of p.motoren) {
      const werkt = m.code === 'werkt';
      items.push({
        id: 'motor.' + m.motor, naam: tw('Рушій «' + m.motor + '»', 'Motor «' + m.motor + '»'), plekken: ['proactief'],
        staat: !werkt ? 'onbeschikbaar' : p.motor === m.motor ? 'aan' : 'uit', vereist: ['pai'], conflicten: [],
        reden: werkt ? null : m.detail ?? tw('Рушій зараз недоступний.', 'De motor is nu niet beschikbaar.'),
        instellenPad: m.instellenPad, voordelen: [], nadelen: [], wieKan: m.motor === 'ollama' ? 'eigenaar' : 'gebruiker',
      });
    }
    const conflicten: SamenhangConflict[] = [];
    if (p.briefingTijd && inStilleUren(p.briefingTijd, f.stil)) conflicten.push({
      met: 'meldingen.stille-uren', beperkend: tw('Тихі години ' + f.stil!.van + '–' + f.stil!.tot, 'Stille uren ' + f.stil!.van + '–' + f.stil!.tot),
      reden: tw('Брифінг о ' + p.briefingTijd + ' потрапляє в тихі години: сповіщення прийде лише о ' + f.stil!.tot + '.', 'De briefing om ' + p.briefingTijd + ' valt in de stille uren: de melding komt pas om ' + f.stil!.tot + '.'),
      deepLink: hub + '/instellingen#melding', terugPad: null, oplossingActie: null,
    });
    const briefingAan = vlagAan('proactief-briefing-v1') && !!p.briefingTijd && p.ingesteld;
    items.push({
      id: 'briefing', naam: tw('Ранковий брифінг', 'Ochtendbriefing'), plekken: ['proactief', 'meldingen'],
      staat: !vlagAan('proactief-briefing-v1') ? 'onbeschikbaar' : !briefingAan ? 'uit' : conflicten.length ? 'deels' : 'aan',
      vereist: ['pai', 'vlag:proactief-briefing-v1'], conflicten,
      reden: !vlagAan('proactief-briefing-v1') ? tw('Власник сайту ще не ввімкнув брифінг.', 'De eigenaar van de site heeft de briefing nog niet aangezet.') : conflicten[0]?.reden ?? null,
      instellenPad: agents + '#asistent', voordelen: [], nadelen: [], wieKan: 'gebruiker',
    });
    const tgVlag = vlagAan('proactief-briefing-telegram-v1') && (vlag.has('telegram-v2') ? vlagAan('telegram-v2') : true);
    items.push({
      id: 'briefing.telegram', naam: tw('Брифінг у Telegram', 'Briefing in Telegram'), plekken: ['proactief', 'meldingen'],
      staat: !tgVlag || tg.metMeldingen === 0 ? 'onbeschikbaar' : briefingAan ? 'aan' : 'uit',
      vereist: ['briefing', 'telegram.meldingen', 'vlag:proactief-briefing-telegram-v1', ...(vlag.has('telegram-v2') ? ['vlag:telegram-v2'] : [])], conflicten: [],
      reden: !tgVlag ? tw('Власник сайту ще не ввімкнув брифінг у Telegram.', 'De eigenaar van de site heeft de briefing in Telegram nog niet aangezet.')
        : tg.metMeldingen === 0 ? tw('Немає прив’язаного Telegram із правом «Сповіщення».', 'Geen gekoppelde Telegram met het recht «Meldingen».') : null,
      instellenPad: hub + '/instellingen#aanmeldmethoden-telegram',
      voordelen: [tw('Брифінг приходить у телефон навіть без сайту', 'De briefing komt op de telefoon, ook zonder de site')],
      nadelen: [tw('Telegram бачить текст брифінгу', 'Telegram ziet de tekst van de briefing')], wieKan: 'gebruiker',
    });
  }
  return items;
}
