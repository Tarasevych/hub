// Спільна чиста модель Телеграм-центру, каналів, ідей, чеклистів, радару новин та виявлення прогалин (TELEGRAM-010).
// Gedeeld zuiver model van Telegram-centrum, kanalen, ideeën, checklists, nieuwsradar en hiatendetectie (TELEGRAM-010).
// Puur: geen Node, geen DOM, geen backend-afhankelijkheden.

export const TELEGRAM_CENTRUM_VLAG = 'telegram-centrum-v1' as const;

export type TgAutonoomModus = 'alleen_lezen' | 'assistent' | 'autonoom_bevestigd';
export type TgKanaalSoort = 'kanaal' | 'supergroep' | 'onderwerp' | 'prive';
export type TgKanaalRol = 'ideeen' | 'nieuws' | 'publicaties' | 'taken' | 'gemengd';
export type TgItemSoort = 'idee' | 'taak' | 'publicatie' | 'nieuws' | 'checklist' | 'ai_actie';
export type TgItemStatus = 'open' | 'in_uitvoering' | 'gepland' | 'gepubliceerd' | 'afgerond' | 'gearchiveerd' | 'genegeerd';
export type TgItemPrioriteit = 'laag' | 'normaal' | 'hoog' | 'kritiek';

export interface TgCentrumChecklistPunt {
  id: string;
  tekst: string;
  klaar: boolean;
  bijgewerktOp?: string;
}

export interface TgCentrumBot {
  id: string;
  ruimte: 'prive' | 'technisch';
  botSleutel: string;
  naam: string;
  botUsername: string;
  botTgId: string;
  tokenMasker: string;
  webhookGeheimMasker: string;
  aiAgentSlug: string;
  autonoomModus: TgAutonoomModus;
  toegestaneTgUserIds: string[];
  toegestaneConnectors: string[];
  systeemPrompt: string;
  actief: boolean;
  webhookActief: boolean;
  laatsteWebhookOp: string;
  laatsteFout: string;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface TgCentrumKanaal {
  id: string;
  ruimte: 'prive' | 'technisch';
  botId: string | null;
  titel: string;
  chatId: string;
  threadId: number | null;
  chatUsername: string;
  uitnodigLink: string;
  soort: TgKanaalSoort;
  rol: TgKanaalRol;
  autoSyncTaken: boolean;
  autoAiAntwoord: boolean;
  autoNieuwsRadar: boolean;
  digestCron: string;
  rssBronnen: string[];
  laatstGesynchroniseerdOp: string;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface TgCentrumItem {
  id: string;
  ruimte: 'prive' | 'technisch';
  kanaalId: string | null;
  soort: TgItemSoort;
  status: TgItemStatus;
  prioriteit: TgItemPrioriteit;
  titel: string;
  inhoud: string;
  checklist: TgCentrumChecklistPunt[];
  tags: string[];
  bronUrl: string;
  tgChatId: string;
  tgThreadId: number | null;
  tgMessageId: number | null;
  gekoppeldeTaakUri: string;
  auditItemNr: number | null;
  relevantieScore: number;
  aiSamenvatting: string;
  geplandOp: string;
  gepubliceerdOp: string;
  metadata: Record<string, unknown>;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface TgCentrumUpdate {
  id: number;
  botId: string;
  updateId: number;
  chatId: string;
  threadId: number | null;
  messageId: number | null;
  afzenderTgId: string;
  soort: string;
  samenvatting: string;
  aiAntwoord: string;
  ontvangenOp: string;
}

export interface TgCentrumHiaat {
  code: string;
  ernst: 'info' | 'aandacht' | 'kritiek';
  titelUk: string;
  titelNl: string;
  beschrijvingUk: string;
  beschrijvingNl: string;
  aanbevolenActieUk: string;
  aanbevolenActieNl: string;
  bronId?: string;
}

export interface TgCentrumOverzicht {
  ruimte: 'prive' | 'technisch';
  bots: TgCentrumBot[];
  kanalen: TgCentrumKanaal[];
  items: TgCentrumItem[];
  updates: TgCentrumUpdate[];
  hiaten: TgCentrumHiaat[];
  auditAantal: { totaal: number; afgerond: number; deels: number; open: number };
  nieuwsBronnen: readonly TgNieuwsBronPreset[];
}

export interface TgNieuwsBronPreset {
  id: string;
  naam: string;
  url: string;
  categorie: string;
  soort: 'rss' | 'telegram';
}

export const STANDAARD_NIEUWS_BRONNEN: readonly TgNieuwsBronPreset[] = Object.freeze([
  { id: 'tg-bot-news', naam: 'Telegram Bot API News', url: 'https://t.me/s/BotNews', categorie: 'telegram', soort: 'telegram' },
  { id: 'github-changelog', naam: 'GitHub Changelog', url: 'https://github.blog/changelog/feed/', categorie: 'github', soort: 'rss' },
  { id: 'cloudflare-blog', naam: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/', categorie: 'infra', soort: 'rss' },
  { id: 'postgresql-news', naam: 'PostgreSQL News', url: 'https://www.postgresql.org/about/newsarchive.rss', categorie: 'database', soort: 'rss' },
  { id: 'typescript-blog', naam: 'TypeScript Blog', url: 'https://devblogs.microsoft.com/typescript/feed/', categorie: 'frontend', soort: 'rss' },
  { id: 'react-blog', naam: 'React Blog', url: 'https://react.dev/rss.xml', categorie: 'frontend', soort: 'rss' },
]);

export interface TgKanaalLinkOntleding {
  geldig: boolean;
  chatId: string;
  threadId: number | null;
  chatUsername: string;
  soort: TgKanaalSoort;
  publiekeUrl: string;
}

const POS_INT = /^\d{1,12}$/;
const CHAT_NUM = /^-?\d{4,20}$/;
const USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{3,60}$/;

/** Розбирає @username, числовий chat_id (-100…/topic) або URL https://t.me/... в канонічні поля. */
export function ontleedTelegramKanaalLink(ruw: unknown): TgKanaalLinkOntleding {
  const s = String(ruw ?? '').trim();
  if (!s) {
    return { geldig: false, chatId: '', threadId: null, chatUsername: '', soort: 'kanaal', publiekeUrl: '' };
  }

  // Прямий числовий chat_id або chat_id/thread_id
  const numDeel = s.split('/');
  if (CHAT_NUM.test(numDeel[0])) {
    const chatId = numDeel[0];
    const threadId = numDeel[1] && POS_INT.test(numDeel[1]) ? Number(numDeel[1]) : null;
    const soort: TgKanaalSoort = threadId
      ? 'onderwerp'
      : chatId.startsWith('-100')
        ? 'supergroep'
        : chatId.startsWith('-')
          ? 'supergroep'
          : 'prive';
    return { geldig: true, chatId, threadId, chatUsername: '', soort, publiekeUrl: '' };
  }

  // @username або @username/123
  if (s.startsWith('@')) {
    const [uRaw, tRaw] = s.slice(1).split('/');
    if (USERNAME_RE.test(uRaw)) {
      const threadId = tRaw && POS_INT.test(tRaw) ? Number(tRaw) : null;
      return {
        geldig: true,
        chatId: `@${uRaw}`,
        threadId,
        chatUsername: uRaw,
        soort: threadId ? 'onderwerp' : 'kanaal',
        publiekeUrl: threadId ? `https://t.me/${uRaw}/${threadId}` : `https://t.me/${uRaw}`,
      };
    }
  }

  // URL https://t.me/... або https://telegram.me/...
  if (/^https?:\/\/(?:t\.me|telegram\.me)\//i.test(s)) {
    try {
      const u = new URL(s);
      const delen = u.pathname.split('/').filter(Boolean);
      const queryThread = u.searchParams.get('thread');
      // Формат t.me/c/<internalId>/<threadOrMsg>/<msg>
      if (delen[0] === 'c' && delen[1] && /^\d{4,20}$/.test(delen[1])) {
        const chatId = `-100${delen[1]}`;
        let threadId: number | null = null;
        if (queryThread && POS_INT.test(queryThread)) threadId = Number(queryThread);
        else if (delen.length >= 4 && POS_INT.test(delen[2])) threadId = Number(delen[2]);
        else if (delen.length === 3 && POS_INT.test(delen[2])) threadId = Number(delen[2]);
        return {
          geldig: true,
          chatId,
          threadId,
          chatUsername: '',
          soort: threadId ? 'onderwerp' : 'supergroep',
          publiekeUrl: s,
        };
      }
      // Публічний перегляд t.me/s/<username>
      const offset = delen[0] === 's' ? 1 : 0;
      const userDeel = delen[offset] || '';
      if (USERNAME_RE.test(userDeel) && userDeel !== 'joinchat') {
        const candThread = queryThread && POS_INT.test(queryThread)
          ? Number(queryThread)
          : (delen[offset + 1] && POS_INT.test(delen[offset + 1]) ? Number(delen[offset + 1]) : null);
        return {
          geldig: true,
          chatId: `@${userDeel}`,
          threadId: candThread,
          chatUsername: userDeel,
          soort: candThread ? 'onderwerp' : 'kanaal',
          publiekeUrl: `https://t.me/${userDeel}${candThread ? `/${candThread}` : ''}`,
        };
      }
    } catch {
      return { geldig: false, chatId: '', threadId: null, chatUsername: '', soort: 'kanaal', publiekeUrl: '' };
    }
  }

  return { geldig: false, chatId: '', threadId: null, chatUsername: '', soort: 'kanaal', publiekeUrl: '' };
}

export interface TgGeparseerdItem {
  soort: TgItemSoort;
  titel: string;
  inhoud: string;
  prioriteit: TgItemPrioriteit;
  checklist: TgCentrumChecklistPunt[];
  tags: string[];
}

export interface TgBerichtOntleding {
  opdracht: string;
  argument: string;
  isAiVraag: boolean;
  toggleKlaar: boolean;
  toggleNummers: number[];
  items: TgGeparseerdItem[];
}

const CHECK_LINE = /^\s*(?:[-*]\s*)?(?:\[( |x|X)\]|([☐☑✅✓✕⬜]))\s+(.+)$/;
const TAG_RE = /#([A-Za-zА-Яа-яІіЇїЄєҐґ0-9_-]{2,40})/g;

/** Розбирає повідомлення з Telegram (команди, ідеї 💭, чеклисти ✅/☐, задачі, AI-запити). */
export function ontleedTelegramBerichtNaarItems(ruwTekst: unknown): TgBerichtOntleding {
  const tekst = String(ruwTekst ?? '').replace(/\r\n/g, '\n').trim();
  const lege: TgBerichtOntleding = {
    opdracht: '',
    argument: tekst,
    isAiVraag: false,
    toggleKlaar: false,
    toggleNummers: [],
    items: [],
  };
  if (!tekst) return lege;

  const regels = tekst.split('\n');
  const eerste = regels[0].trim();
  const cmdMatch = /^\/([a-zA-Z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/.exec(eerste);
  const opdracht = cmdMatch ? cmdMatch[1].toLowerCase() : '';
  const eersteRest = cmdMatch ? (cmdMatch[2] || '').trim() : eerste;

  const tags = [...new Set([...tekst.matchAll(TAG_RE)].map((m) => m[1].toLowerCase()))].slice(0, 12);

  // /klaar 1,2 або /done 1
  if (opdracht === 'klaar' || opdracht === 'done' || opdracht === 'готово') {
    const nums = tekst.match(/\d+/g)?.map((n) => Number(n)).filter((n) => n > 0 && n <= 100) ?? [];
    return {
      opdracht,
      argument: eersteRest,
      isAiVraag: false,
      toggleKlaar: true,
      toggleNummers: nums,
      items: [],
    };
  }

  // Чеклисти в рядках повідомлення
  const checklist: TgCentrumChecklistPunt[] = [];
  const overigeRegels: string[] = [];
  for (let i = 0; i < regels.length; i++) {
    const r = i === 0 && cmdMatch ? eersteRest : regels[i];
    if (!r.trim()) continue;
    const cm = CHECK_LINE.exec(r);
    if (cm) {
      const done = cm[1]?.toLowerCase() === 'x' || cm[2] === '☑' || cm[2] === '✅' || cm[2] === '✓';
      checklist.push({ id: `chk-${checklist.length + 1}`, tekst: cm[3].trim().slice(0, 280), klaar: done });
    } else {
      overigeRegels.push(r.trim());
    }
  }

  const heeftIdeeMarker = tekst.includes('💭') || tags.includes('ідея') || tags.includes('idee') || tags.includes('idea');
  const heeftTaakMarker = tags.includes('задача') || tags.includes('завдання') || tags.includes('taak') || tags.includes('task');
  const isAiVraag = opdracht === 'ai' || opdracht === 'ask' || opdracht === 'bot' || /^@(?:ai|bot|agent)\b/i.test(tekst);
  const prioriteit: TgItemPrioriteit = /(?:терміново|критично|kritiek|urgent|!крит)/i.test(tekst)
    ? 'kritiek'
    : /(?:важливо|високий|hoog|high)/i.test(tekst)
      ? 'hoog'
      : 'normaal';

  let soort: TgItemSoort | null = null;
  if (opdracht === 'idee' || opdracht === 'idea' || (heeftIdeeMarker && !opdracht)) soort = 'idee';
  else if (opdracht === 'taak' || opdracht === 'task' || opdracht === 'todo' || (heeftTaakMarker && !opdracht)) soort = 'taak';
  else if (opdracht === 'post' || opdracht === 'publiceer' || opdracht === 'публікація') soort = 'publicatie';
  else if (opdracht === 'nieuws' || opdracht === 'news' || opdracht === 'новина') soort = 'nieuws';
  else if (checklist.length > 0) soort = 'checklist';

  const items: TgGeparseerdItem[] = [];
  if (soort) {
    const titelBron = (overigeRegels[0] || eersteRest || (checklist[0]?.tekst ?? '')).replace(/^💭\s*/, '').trim();
    items.push({
      soort,
      titel: (titelBron || 'Запис із Телеграм').slice(0, 220),
      inhoud: tekst.slice(0, 12_000),
      prioriteit,
      checklist,
      tags,
    });
  }

  return {
    opdracht,
    argument: cmdMatch ? [eersteRest, ...regels.slice(1)].filter(Boolean).join('\n').trim() : tekst,
    isAiVraag,
    toggleKlaar: false,
    toggleNummers: [],
    items,
  };
}

/** Форматує елемент (ідею, задачу, чеклист або публікацію) у чисте повідомлення для Telegram (HTML). */
export function formatteerTelegramChecklistBericht(item: {
  titel: string;
  status: TgItemStatus;
  prioriteit?: TgItemPrioriteit;
  inhoud?: string;
  checklist?: readonly TgCentrumChecklistPunt[];
  tags?: readonly string[];
  auditItemNr?: number | null;
}): string {
  const esc = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const statusIcon: Record<TgItemStatus, string> = {
    open: '🟡 Відкрито',
    in_uitvoering: '🔵 У роботі',
    gepland: '🕒 Заплановано',
    gepubliceerd: '📣 Опубліковано',
    afgerond: '✅ Виконано',
    gearchiveerd: '📦 Архів',
    genegeerd: '➖ Пропущено',
  };
  const lijnen: string[] = [];
  const auditTag = item.auditItemNr ? `[Пункт #${item.auditItemNr}] ` : '';
  lijnen.push(`<b>${esc(auditTag + item.titel)}</b>`);
  lijnen.push(`<i>${statusIcon[item.status] ?? item.status}${item.prioriteit && item.prioriteit !== 'normaal' ? ` · ${esc(item.prioriteit)}` : ''}</i>`);
  const list = item.checklist ?? [];
  if (list.length) {
    lijnen.push('');
    list.forEach((p, idx) => {
      lijnen.push(`${p.klaar ? '✅' : '⬜'} ${idx + 1}. ${esc(p.tekst)}`);
    });
  } else if (item.inhoud && item.inhoud.trim()) {
    lijnen.push('');
    lijnen.push(esc(item.inhoud.trim().slice(0, 1600)));
  }
  if (item.tags?.length) {
    lijnen.push('');
    lijnen.push(item.tags.slice(0, 8).map((t) => `#${esc(t.replace(/^#/, ''))}`).join(' '));
  }
  return lijnen.join('\n').slice(0, 4000);
}

const RELEVANTIE_TREFWOORDEN: ReadonlyArray<[RegExp, number, string]> = [
  [/\b(?:mcp|model context protocol|agent|agentic|ai sdk|llm|claude|gemini|openai|grok)\b/i, 18, 'ai-agenten'],
  [/\b(?:telegram|bot api|mini app|mtproto|webhook)\b/i, 16, 'telegram'],
  [/\b(?:passkey|webauthn|fido2|oauth|oidc|security|zero trust|post-quantum|ml-kem|x25519)\b/i, 16, 'beveiliging'],
  [/\b(?:postgres|postgresql|pgvector|rls|row level security|sql)\b/i, 15, 'postgres'],
  [/\b(?:typescript|react|vite|node\.js|cloudflare|workers|tunnel)\b/i, 12, 'stack'],
  [/\b(?:wix|builder|drag|grid|cms|workflow|automation)\b/i, 12, 'sitebouwer'],
  [/\b(?:self-hosted|docker|linux|ubuntu|systemd|backup|nvme|pcie)\b/i, 12, 'infra'],
  [/\b(?:github|actions|ci\/cd|release|open source|license)\b/i, 10, 'github'],
  [/\b(?:imap|smtp|caldav|webdav|carddav|email|jmap)\b/i, 10, 'mail-agenda'],
];

/** Оцінює релевантність новини для екосистеми Mijn Ruimte (0..100) та повертає теги. */
export function berekenNieuwsRelevantie(
  titel: string,
  samenvatting: string,
  extraTrefwoorden: readonly string[] = [],
): { score: number; tags: string[] } {
  const bron = `${titel}\n${samenvatting}`.toLowerCase();
  let score = 12;
  const tags = new Set<string>();
  for (const [re, gewicht, tag] of RELEVANTIE_TREFWOORDEN) {
    if (re.test(bron)) {
      score += gewicht;
      tags.add(tag);
    }
  }
  for (const tw of extraTrefwoorden) {
    const schoon = String(tw || '').trim().toLowerCase();
    if (schoon.length >= 2 && bron.includes(schoon)) {
      score += 14;
      tags.add(schoon.replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'custom');
    }
  }
  return { score: Math.min(100, Math.max(0, score)), tags: [...tags].slice(0, 10) };
}

/** Виявляє прогалини, «забуті» ідеї/задачі та незакінчені автоматизації для вкладки прогалин. */
export function analyseerHiatenUitData(invoer: {
  bots: readonly TgCentrumBot[];
  kanalen: readonly TgCentrumKanaal[];
  items: readonly TgCentrumItem[];
  auditOpenAantal: number;
  auditDeelsAantal: number;
  nuMs?: number;
}): TgCentrumHiaat[] {
  const nu = invoer.nuMs ?? Date.now();
  const hiaten: TgCentrumHiaat[] = [];

  const actieveBotMetWebhook = invoer.bots.some((b) => b.actief && b.webhookActief);
  if (invoer.bots.length === 0) {
    hiaten.push({
      code: 'GEEN_BOT',
      ernst: 'kritiek',
      titelUk: 'Не підключено жодного бота Телеграм-центру',
      titelNl: 'Geen bot gekoppeld aan het Telegram-centrum',
      beschrijvingUk: 'Додайте бота через токен із @BotFather — тоді вебхуки, синхронізація ідей, чеклистів і ШІ-помічник запрацюють 24/7.',
      beschrijvingNl: 'Voeg een bot met @BotFather-token toe zodat webhooks, synchronisatie en de AI-assistent 24/7 draaien.',
      aanbevolenActieUk: 'Відкрийте вкладку «Огляд і боти» та збережіть токен бота.',
      aanbevolenActieNl: 'Open het tabblad «Overzicht en bots» en sla een bottoken op.',
    });
  } else if (!actieveBotMetWebhook) {
    hiaten.push({
      code: 'WEBHOOK_UIT',
      ernst: 'aandacht',
      titelUk: 'Є бот, але вебхук не активовано',
      titelNl: 'Bot aanwezig, maar webhook staat uit',
      beschrijvingUk: 'Бот не отримуватиме команди /idee, /taak, /klaar та запити до ШІ миттєво з Telegram.',
      beschrijvingNl: 'De bot ontvangt geen directe opdrachten (/idee, /taak, /klaar, /ai) vanuit Telegram.',
      aanbevolenActieUk: 'Натисніть «Увімкнути webhook» на картці активного бота.',
      aanbevolenActieNl: 'Klik op «Webhook activeren» op de actieve botkaart.',
    });
  }

  for (const k of invoer.kanalen) {
    if (!k.botId) {
      hiaten.push({
        code: 'KANAAL_ZONDER_BOT',
        ernst: 'aandacht',
        titelUk: `Канал «${k.titel}» без призначеного бота`,
        titelNl: `Kanaal «${k.titel}» zonder toegewezen bot`,
        beschrijvingUk: 'Призначте активного бота, щоб публікації, звіти й чеклисти потрапляли в цей канал або гілку.',
        beschrijvingNl: 'Wijs een actieve bot toe zodat berichten, checklists en rapporten in dit kanaal komen.',
        aanbevolenActieUk: 'Оберіть бота у налаштуваннях каналу.',
        aanbevolenActieNl: 'Selecteer een bot in de kanaalinstellingen.',
        bronId: k.id,
      });
    }
    if (k.autoSyncTaken && !k.digestCron) {
      hiaten.push({
        code: 'KANAAL_ZONDER_ROOSTER',
        ernst: 'info',
        titelUk: `Канал «${k.titel}» без розкладу автоматичного звіту`,
        titelNl: `Kanaal «${k.titel}» zonder automatisch rapportrooster`,
        beschrijvingUk: 'Увімкніть щоденний або щотижневий дайджест, щоб бот підсумовував прогрес і невиконані пункти.',
        beschrijvingNl: 'Schakel een dagelijks of wekelijks overzicht in zodat de bot voortgang en openstaande punten meldt.',
        aanbevolenActieUk: 'Виберіть розклад «Щодня о 09:00» у параметрах каналу.',
        aanbevolenActieNl: 'Kies «Dagelijks 09:00» bij het kanaal.',
        bronId: k.id,
      });
    }
  }

  const oudOpen = invoer.items.filter((it) => {
    if (it.status !== 'open' && it.status !== 'in_uitvoering') return false;
    const t = new Date(it.bijgewerktOp).getTime();
    return Number.isFinite(t) && nu - t > 7 * 86_400_000;
  });
  if (oudOpen.length > 0) {
    hiaten.push({
      code: 'STAGNERENDE_ITEMS',
      ernst: 'aandacht',
      titelUk: `Забуті або завислі ідеї та задачі (${oudOpen.length})`,
      titelNl: `Vergeten of stilgevallen ideeën en taken (${oudOpen.length})`,
      beschrijvingUk: 'Ці записи не оновлювалися понад 7 днів і потребують рішення або передачі агенту.',
      beschrijvingNl: 'Deze items zijn langer dan 7 dagen niet bijgewerkt en wachten op besluit of overdracht.',
      aanbevolenActieUk: 'Перегляньте список на вкладці «Ідеї, чеклисти та задачі» або передайте в ШІ.',
      aanbevolenActieNl: 'Bekijk de lijst op «Ideeën, checklists en taken» of geef ze door aan AI.',
    });
  }

  const verlopenGepland = invoer.items.filter((it) => {
    if (it.status !== 'gepland' || !it.geplandOp) return false;
    const t = new Date(it.geplandOp).getTime();
    return Number.isFinite(t) && t < nu - 5 * 60_000;
  });
  if (verlopenGepland.length > 0) {
    hiaten.push({
      code: 'VERLOPEN_GEPLAND',
      ernst: 'aandacht',
      titelUk: `Прострочені заплановані публікації (${verlopenGepland.length})`,
      titelNl: `Achterstallige geplande berichten (${verlopenGepland.length})`,
      beschrijvingUk: 'Записи чекають публікації в каналі, бо на момент розкладу бракувало активного бота або каналу.',
      beschrijvingNl: 'Berichten wachten op publicatie omdat er geen actieve bot of kanaal gekoppeld was.',
      aanbevolenActieUk: 'Натисніть «Опублікувати зараз» або призначте канал і бота.',
      aanbevolenActieNl: 'Klik op «Nu publiceren» of koppel kanaal en bot.',
    });
  }

  const relevantNieuws = invoer.items.filter((it) => it.soort === 'nieuws' && it.status === 'open' && it.relevantieScore >= 55);
  if (relevantNieuws.length > 0) {
    hiaten.push({
      code: 'RELEVANT_NIEUWS_WACHT',
      ernst: 'info',
      titelUk: `Релевантні новини без рішення (${relevantNieuws.length})`,
      titelNl: `Relevante nieuwsitems zonder actie (${relevantNieuws.length})`,
      beschrijvingUk: 'Радар новин знайшов матеріали з високою релевантністю для проєкту Mijn Ruimte.',
      beschrijvingNl: 'De nieuwsradar vond berichten met hoge relevantie voor het project Mijn Ruimte.',
      aanbevolenActieUk: 'Перетворіть корисні знахідки на ідею, задачу або чернетку поста в канал.',
      aanbevolenActieNl: 'Zet nuttige vondsten met één klik om in een idee, taak of kanaalbericht.',
    });
  }

  if (invoer.auditOpenAantal + invoer.auditDeelsAantal > 0) {
    hiaten.push({
      code: 'AUDIT_OPEN_PUNTEN',
      ernst: 'info',
      titelUk: `Ідеї з Telegram-аудиту в роботі (${invoer.auditDeelsAantal} частково, ${invoer.auditOpenAantal} відкрито)`,
      titelNl: `Ideeën uit Telegram-audit open (${invoer.auditDeelsAantal} deels, ${invoer.auditOpenAantal} open)`,
      beschrijvingUk: 'Імпортуйте невиконані пункти з 20-пунктного аудиту як відстежувані чеклисти й задачі.',
      beschrijvingNl: 'Importeer openstaande punten uit de 20-puntsaudit als traceerbare checklists en taken.',
      aanbevolenActieUk: 'Натисніть «Імпортувати 20 пунктів аудиту» на вкладці «Ідеї, чеклисти та задачі».',
      aanbevolenActieNl: 'Klik op «20 auditpunten importeren» in het tabblad «Ideeën en checklists».',
    });
  }

  return hiaten;
}
