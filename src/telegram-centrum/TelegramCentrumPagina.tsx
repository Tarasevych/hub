// Єдиний 6-вкладковий «Телеграм-центр» (TELEGRAM-010 · ai.tarasevych.com/telegram).
// Об'єднує керування ботами, каналами/гілками, двосторонні ідеї й чеклисти (включно з 20-пунктним аудитом),
// автономного ШІ-бота з конекторами, радар новин (RSS / публічні t.me/s) та виявлення прогалин.

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckSquare,
  Download,
  ExternalLink,
  MessageSquarePlus,
  Newspaper,
  Radio,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { V2_AGENTEN } from '../../shared/connector-v2/agenten';
import {
  TELEGRAM_IDEEEN_AUDIT_2026,
  type TelegramIdeeAuditItem,
} from '../../shared/telegram-ideeen-audit-2026';
import {
  TELEGRAM_CENTRUM_VLAG,
  ontleedTelegramKanaalLink,
  type TgAutonoomModus,
  type TgCentrumBot,
  type TgCentrumItem,
  type TgCentrumKanaal,
  type TgCentrumOverzicht,
  type TgItemPrioriteit,
  type TgItemSoort,
  type TgItemStatus,
  type TgKanaalRol,
} from '../../shared/telegram-centrum-model';
import { routeLang } from '../canoniek-navigatie';
import { useVlag } from '../functievlag-lezen';
import Merk from '../merk/Merk';
import { api } from '../platform/client';
import { ecosystemTabContext } from '../tab-context';
import { huidigeHostDienst } from '../ai-ecosysteem/sessie-context';
import './telegram-centrum.css';

type Tr = (uk: string, nl: string) => string;
type SubTab = 'overzicht' | 'kanalen' | 'ideeen' | 'ai' | 'nieuws' | 'hiaten';

export interface TelegramCentrumPaginaProps {
  tr?: Tr;
  lang?: 'uk' | 'nl';
  scope?: string;
  forceerZichtbaar?: boolean;
  initialOverzicht?: TgCentrumOverzicht;
}

const isAnonScope = (scope?: string) => Boolean(scope && (scope === 'anon' || scope.startsWith('anon:')));
const apiCtx = () => ({ service: huidigeHostDienst('ai'), tabContext: ecosystemTabContext(), sourceOrigin: location.origin });

function statusLabel(status: TgItemStatus, tr: Tr): string {
  switch (status) {
    case 'open': return tr('Відкрито', 'Open');
    case 'in_uitvoering': return tr('У роботі', 'In uitvoering');
    case 'gepland': return tr('Заплановано', 'Gepland');
    case 'gepubliceerd': return tr('Опубліковано', 'Gepubliceerd');
    case 'afgerond': return tr('Виконано', 'Afgerond');
    case 'gearchiveerd': return tr('Архів', 'Gearchiveerd');
    case 'genegeerd': return tr('Пропущено', 'Genegeerd');
  }
}

function soortLabel(soort: TgItemSoort, tr: Tr): string {
  switch (soort) {
    case 'idee': return tr('Ідея', 'Idee');
    case 'taak': return tr('Задача', 'Taak');
    case 'publicatie': return tr('Публікація', 'Bericht');
    case 'nieuws': return tr('Новина', 'Nieuws');
    case 'checklist': return tr('Чеклист', 'Checklist');
    case 'ai_actie': return tr('Дія ШІ', 'AI-actie');
  }
}

export default function TelegramCentrumPagina({
  tr: trProp,
  lang: langProp,
  scope,
  forceerZichtbaar = false,
  initialOverzicht,
}: TelegramCentrumPaginaProps) {
  const lang: 'uk' | 'nl' = langProp ?? (routeLang() === 'nl' ? 'nl' : 'uk');
  const tr: Tr = useCallback(
    (uk: string, nl: string) => (trProp ? trProp(uk, nl) : (lang === 'uk' ? uk : nl)),
    [trProp, lang],
  );
  const vlagAan = useVlag(TELEGRAM_CENTRUM_VLAG, false);
  const anon = isAnonScope(scope);

  const [tab, setTab] = useState<SubTab>('overzicht');
  const [overzicht, setOverzicht] = useState<TgCentrumOverzicht | null>(initialOverzicht ?? null);
  const [laden, setLaden] = useState<boolean>(!initialOverzicht && !anon);
  const [bezig, setBezig] = useState<boolean>(false);
  const [fout, setFout] = useState<string>('');
  const [melding, setMelding] = useState<string>('');

  // Форма бота
  const [botNaam, setBotNaam] = useState('Головний ШІ-бот Mijn Ruimte');
  const [botToken, setBotToken] = useState('');
  const [botAgent, setBotAgent] = useState('antigravity');
  const [botModus, setBotModus] = useState<TgAutonoomModus>('assistent');
  const [botAllowIds, setBotAllowIds] = useState('');
  const [botPrompt, setBotPrompt] = useState('');
  const [botLiveCheck, setBotLiveCheck] = useState(true);

  // Форма каналу/гілки
  const [kanaalTitel, setKanaalTitel] = useState('');
  const [kanaalAdres, setKanaalAdres] = useState('');
  const [kanaalBotId, setKanaalBotId] = useState('');
  const [kanaalRol, setKanaalRol] = useState<TgKanaalRol>('gemengd');
  const [kanaalDigest, setKanaalDigest] = useState('');
  const [kanaalAutoSync, setKanaalAutoSync] = useState(true);
  const [kanaalAutoAi, setKanaalAutoAi] = useState(true);

  // Форма ідеї / задачі / публікації
  const [itemFilter, setItemFilter] = useState<'alle' | TgItemSoort>('alle');
  const [itemSoort, setItemSoort] = useState<TgItemSoort>('idee');
  const [itemPrioriteit, setItemPrioriteit] = useState<TgItemPrioriteit>('normaal');
  const [itemKanaalId, setItemKanaalId] = useState('');
  const [itemTitel, setItemTitel] = useState('');
  const [itemInhoud, setItemInhoud] = useState('');
  const [itemChecklistTekst, setItemChecklistTekst] = useState('');
  const [itemGeplandOp, setItemGeplandOp] = useState('');
  const [itemSyncTaken, setItemSyncTaken] = useState(true);
  const [toonAuditLijst, setToonAuditLijst] = useState(true);
  const [markdownPreview, setMarkdownPreview] = useState('');

  // Консоль ШІ-бота
  const [aiBotId, setAiBotId] = useState('');
  const [aiVraag, setAiVraag] = useState('');
  const [aiAntwoord, setAiAntwoord] = useState('');
  const [aiSteps, setAiSteps] = useState<Array<{ tool: string; isError: boolean }>>([]);

  // Радар новин
  const [nieuwsUrls, setNieuwsUrls] = useState('');
  const [nieuwsTrefwoorden, setNieuwsTrefwoorden] = useState('ai, mcp, telegram, postgres, passkey');

  const kanaalPreview = useMemo(() => ontleedTelegramKanaalLink(kanaalAdres), [kanaalAdres]);

  const laad = useCallback(async () => {
    if (anon) return;
    setLaden(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/telegram-centrum/overzicht', apiCtx());
      const data = res.data as TgCentrumOverzicht;
      setOverzicht(data);
      if (!kanaalBotId && data.bots[0]?.id) setKanaalBotId(data.bots[0].id);
      if (!itemKanaalId && data.kanalen[0]?.id) setItemKanaalId(data.kanalen[0].id);
      if (!aiBotId && data.bots[0]?.id) setAiBotId(data.bots[0].id);
    } catch (err) {
      const msg = String((err as Error)?.message || '');
      if (!msg.includes('TELEGRAM_CENTRUM_UIT')) {
        setFout(msg || tr('Не вдалося завантажити Телеграм-центр.', 'Kan Telegram-centrum niet laden.'));
      }
    } finally {
      setLaden(false);
    }
  }, [anon, kanaalBotId, itemKanaalId, aiBotId, tr]);

  useEffect(() => {
    if (!initialOverzicht && !anon) {
      void laad();
    }
  }, [initialOverzicht, anon, laad]);

  const slaBotOp = async (e: FormEvent) => {
    e.preventDefault();
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      await api.post('/api/owner/telegram-centrum/bots/opslaan', {
        ...apiCtx(),
        naam: botNaam,
        token: botToken,
        aiAgentSlug: botAgent,
        autonoomModus: botModus,
        toegestaneTgUserIds: botAllowIds.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean),
        systeemPrompt: botPrompt,
        controleerLive: botLiveCheck,
      });
      setBotToken('');
      setMelding(tr('Бота збережено під захищеною 24/7 серверною обгорткою.', 'Bot veilig opgeslagen met 24/7 serverversleuteling.'));
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || tr('Не вдалося зберегти бота.', 'Bot opslaan mislukt.')));
    } finally {
      setBezig(false);
    }
  };

  const schakelWebhook = async (bot: TgCentrumBot, actief: boolean) => {
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      await api.post('/api/owner/telegram-centrum/bots/webhook', {
        ...apiCtx(),
        botId: bot.id,
        actief,
      });
      setMelding(actief ? tr('Вебхук активовано в Telegram.', 'Webhook geactiveerd in Telegram.') : tr('Вебхук вимкнено.', 'Webhook uitgeschakeld.'));
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || tr('Помилка керування вебхуком.', 'Webhook-fout.')));
    } finally {
      setBezig(false);
    }
  };

  const verwijderBot = async (id: string) => {
    if (anon) return;
    setBezig(true);
    try {
      await api.post('/api/owner/telegram-centrum/bots/verwijderen', { ...apiCtx(), id });
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || 'TG_BOT_DELETE_ERROR'));
    } finally {
      setBezig(false);
    }
  };

  const slaKanaalOp = async (e: FormEvent) => {
    e.preventDefault();
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      await api.post('/api/owner/telegram-centrum/kanalen/opslaan', {
        ...apiCtx(),
        botId: kanaalBotId || null,
        titel: kanaalTitel || kanaalAdres,
        link: kanaalAdres,
        rol: kanaalRol,
        digestCron: kanaalDigest,
        autoSyncTaken: kanaalAutoSync,
        autoAiAntwoord: kanaalAutoAi,
      });
      setKanaalTitel('');
      setKanaalAdres('');
      setMelding(tr('Канал або гілку успішно підключено.', 'Kanaal of onderwerp succesvol gekoppeld.'));
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || tr('Помилка збереження каналу.', 'Kanaal opslaan mislukt.')));
    } finally {
      setBezig(false);
    }
  };

  const verwijderKanaal = async (id: string) => {
    if (anon) return;
    setBezig(true);
    try {
      await api.post('/api/owner/telegram-centrum/kanalen/verwijderen', { ...apiCtx(), id });
      await laad();
    } finally {
      setBezig(false);
    }
  };

  const slaItemOp = async (e: FormEvent) => {
    e.preventDefault();
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      const checklist = itemChecklistTekst
        .split('\n')
        .map((r) => r.trim().replace(/^[-*]\s*(?:\[( |x|X)\]\s*)?/, ''))
        .filter(Boolean)
        .map((tekst, idx) => ({ id: `ui-${idx + 1}`, tekst, klaar: false }));
      await api.post('/api/owner/telegram-centrum/items/opslaan', {
        ...apiCtx(),
        kanaalId: itemKanaalId || null,
        soort: itemSoort,
        status: itemGeplandOp ? 'gepland' : 'open',
        prioriteit: itemPrioriteit,
        titel: itemTitel,
        inhoud: itemInhoud,
        checklist,
        geplandOp: itemGeplandOp || undefined,
        syncTaken: itemSyncTaken,
      });
      setItemTitel('');
      setItemInhoud('');
      setItemChecklistTekst('');
      setItemGeplandOp('');
      setMelding(tr('Запис збережено і синхронізовано з простором.', 'Item opgeslagen en gesynchroniseerd met uw ruimte.'));
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || tr('Не вдалося зберегти запис.', 'Opslaan mislukt.')));
    } finally {
      setBezig(false);
    }
  };

  const wisselChecklistPunt = async (item: TgCentrumItem, puntId: string) => {
    if (anon) return;
    setBezig(true);
    try {
      await api.post('/api/owner/telegram-centrum/items/status', {
        ...apiCtx(),
        id: item.id,
        togglePuntId: puntId,
      });
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || 'TG_ITEM_STATUS_ERROR'));
    } finally {
      setBezig(false);
    }
  };

  const zetItemStatus = async (item: TgCentrumItem, status: TgItemStatus) => {
    if (anon) return;
    setBezig(true);
    try {
      await api.post('/api/owner/telegram-centrum/items/status', {
        ...apiCtx(),
        id: item.id,
        status,
      });
      await laad();
    } finally {
      setBezig(false);
    }
  };

  const publiceerItem = async (item: TgCentrumItem) => {
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      await api.post('/api/owner/telegram-centrum/items/publiceer', {
        ...apiCtx(),
        itemId: item.id,
        kanaalId: item.kanaalId || itemKanaalId || undefined,
      });
      setMelding(tr('Допис надіслано в підключений канал Telegram.', 'Bericht verzonden naar het gekoppelde Telegram-kanaal.'));
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || tr('Помилка надсилання в канал.', 'Verzenden mislukt.')));
    } finally {
      setBezig(false);
    }
  };

  const verwijderItem = async (id: string) => {
    if (anon) return;
    setBezig(true);
    try {
      await api.post('/api/owner/telegram-centrum/items/verwijderen', { ...apiCtx(), id });
      await laad();
    } finally {
      setBezig(false);
    }
  };

  const importeerAudit = async () => {
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      const res = await api.post('/api/owner/telegram-centrum/ideeen/importeer-audit', apiCtx());
      const u = res.data as { aangemaakt: number; bijgewerkt: number; totaalAudit: number };
      setMelding(tr(
        `Синхронізовано 20 пунктів аудиту: створено ${u.aangemaakt}, оновлено ${u.bijgewerkt}.`,
        `20 auditpunten gesynchroniseerd: ${u.aangemaakt} aangemaakt, ${u.bijgewerkt} bijgewerkt.`,
      ));
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || 'TG_AUDIT_IMPORT_ERROR'));
    } finally {
      setBezig(false);
    }
  };

  const exporteerMarkdown = async () => {
    if (anon) return;
    setBezig(true);
    try {
      const res = await api.post('/api/owner/telegram-centrum/ideeen/export-markdown', apiCtx());
      const d = res.data as { markdown: string };
      setMarkdownPreview(d.markdown);
      setMelding(tr('Markdown-зведення сформовано нижче для публікації в гілку ideeen на GitHub.', 'Markdown-overzicht staat hieronder klaar voor de ideeen-tak op GitHub.'));
    } catch (err) {
      setFout(String((err as Error)?.message || 'TG_EXPORT_ERROR'));
    } finally {
      setBezig(false);
    }
  };

  const voerAiOpdrachtUit = async (e: FormEvent) => {
    e.preventDefault();
    if (anon || !aiVraag.trim()) return;
    setBezig(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/telegram-centrum/ai/opdracht', {
        ...apiCtx(),
        botId: aiBotId || undefined,
        vraag: aiVraag,
      });
      const out = res.data as { reply: string; steps: Array<{ tool: string; isError: boolean }> };
      setAiAntwoord(out.reply);
      setAiSteps(out.steps || []);
    } catch (err) {
      setFout(String((err as Error)?.message || 'TG_AI_OPDRACHT_FOUT'));
    } finally {
      setBezig(false);
    }
  };

  const verversNieuws = async () => {
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      const urls = nieuwsUrls.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const trefwoorden = nieuwsTrefwoorden.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const res = await api.post('/api/owner/telegram-centrum/nieuws/ververs', {
        ...apiCtx(),
        urls,
        trefwoorden,
      });
      const u = res.data as { toegevoegd: number; fouten: string[] };
      setMelding(tr(
        `Радар новин оновлено: знайдено ${u.toegevoegd} нових матеріалів.${u.fouten.length ? ` Помилки джерел: ${u.fouten.length}.` : ''}`,
        `Nieuwsradar ververst: ${u.toegevoegd} nieuwe items.${u.fouten.length ? ` Fouten: ${u.fouten.length}.` : ''}`,
      ));
      await laad();
    } catch (err) {
      setFout(String((err as Error)?.message || 'TG_NIEUWS_ERROR'));
    } finally {
      setBezig(false);
    }
  };

  const zetNieuwsOm = async (itemId: string, doelSoort: 'idee' | 'taak' | 'publicatie') => {
    if (anon) return;
    setBezig(true);
    try {
      await api.post('/api/owner/telegram-centrum/nieuws/omzetten', { ...apiCtx(), itemId, doelSoort });
      setMelding(tr('Новину перетворено та додано до робочого плану.', 'Nieuwsitem omgezet en toegevoegd aan uw werkplan.'));
      await laad();
    } finally {
      setBezig(false);
    }
  };

  const stuurRapportNu = async (kanaalId?: string) => {
    if (anon) return;
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      const res = await api.post('/api/owner/telegram-centrum/rapport/nu', { ...apiCtx(), kanaalId });
      const u = res.data as { verzonden: boolean };
      setMelding(u.verzonden
        ? tr('Звіт сформовано й надіслано в канал Telegram.', 'Rapport opgesteld en verzonden naar Telegram.')
        : tr('Звіт сформовано (підключіть бота й канал для миттєвого надсилання).', 'Rapport opgesteld (koppel bot en kanaal voor directe verzending).'));
    } catch (err) {
      setFout(String((err as Error)?.message || 'TG_RAPPORT_ERROR'));
    } finally {
      setBezig(false);
    }
  };

  const bots = overzicht?.bots ?? [];
  const kanalen = overzicht?.kanalen ?? [];
  const items = overzicht?.items ?? [];
  const nieuwsItems = useMemo(() => items.filter((i) => i.soort === 'nieuws').sort((a, b) => b.relevantieScore - a.relevantieScore), [items]);
  const werkItems = useMemo(() => items.filter((i) => i.soort !== 'nieuws' && (itemFilter === 'alle' || i.soort === itemFilter)), [items, itemFilter]);
  const publicatieItems = useMemo(() => items.filter((i) => i.soort === 'publicatie' || i.status === 'gepland' || i.status === 'gepubliceerd'), [items]);
  const hiaten = overzicht?.hiaten ?? [];

  if (!forceerZichtbaar && !vlagAan && !initialOverzicht) {
    return (
      <section className='tgc-wikkel' data-tgc-vlag='uit'>
        <div className='tgc-kop-kaart'>
          <div className='tgc-kop-merk'>
            <Merk merk='telegram' naam='Telegram' vorm='tegel' maat={36} />
            <div>
              <h1 className='tgc-titel'>{tr('Телеграм-центр очікує активації', 'Telegram-centrum wacht op activatie')}</h1>
              <p className='tgc-ondertitel'>
                {tr(
                  'Увімкніть прапорець можливостей «telegram-centrum-v1» в адмін-консолі, щоб активувати автономного бота, канали, чеклисти та радар новин.',
                  'Schakel de functieschakelaar «telegram-centrum-v1» in de beheerconsole in voor de autonome bot, kanalen, checklists en nieuwsradar.',
                )}
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className='tgc-wikkel' data-tgc-actief='1' aria-label={tr('Телеграм-центр', 'Telegram-centrum')}>
      {/* Шапка Телеграм-центру */}
      <header className='tgc-kop-kaart'>
        <div className='tgc-kop-boven'>
          <div className='tgc-kop-merk'>
            <Merk merk='telegram' naam='Telegram' vorm='tegel' maat={40} />
            <div>
              <h1 className='tgc-titel'>{tr('Телеграм-центр і автономний ШІ-бот', 'Telegram-centrum & autonome AI-bot')}</h1>
              <p className='tgc-ondertitel'>
                {tr(
                  'Єдине керування ботами (24/7 серверне шифрування), каналами й форум-гілками, двосторонніми ідеями та чеклистами, радаром новин та агентом із конекторами Mijn Ruimte.',
                  'Centraal beheer van bots (24/7 serverversleuteling), kanalen en topics, tweerichtings-ideeën & checklists, nieuwsradar en AI-agent met Mijn Ruimte-connectors.',
                )}
              </p>
            </div>
          </div>
          <div className='tgc-acties-rij'>
            <button type='button' className='tgc-knop' onClick={() => void laad()} disabled={laden || bezig || anon}>
              <RefreshCw size={15} />
              <span>{tr('Оновити', 'Vernieuwen')}</span>
            </button>
            <button type='button' className='tgc-knop is-primair' onClick={() => void stuurRapportNu()} disabled={bezig || anon}>
              <Send size={15} />
              <span>{tr('Звіт у Telegram зараз', 'Rapport nu sturen')}</span>
            </button>
          </div>
        </div>

        <div className='tgc-kpi-raster'>
          <div className='tgc-kpi'>
            <strong>{bots.length}</strong>
            <span>{tr('Підключених ботів', 'Gekoppelde bots')}</span>
          </div>
          <div className='tgc-kpi'>
            <strong>{kanalen.length}</strong>
            <span>{tr('Каналів і гілок', 'Kanalen en topics')}</span>
          </div>
          <div className='tgc-kpi'>
            <strong>{items.filter((i) => i.soort !== 'nieuws' && i.status !== 'afgerond').length}</strong>
            <span>{tr('Активних ідей і задач', 'Open ideeën en taken')}</span>
          </div>
          <div className='tgc-kpi'>
            <strong>
              {overzicht?.auditAantal.afgerond ?? 6}/{overzicht?.auditAantal.totaal ?? 20}
            </strong>
            <span>{tr('Ідей аудиту виконано', 'Auditideeën voltooid')}</span>
          </div>
          <div className='tgc-kpi'>
            <strong>{hiaten.length}</strong>
            <span>{tr('Виявлених прогалин', 'Gedetecteerde hiaten')}</span>
          </div>
        </div>
      </header>

      {/* Вкладки 6 модулів */}
      <nav className='tgc-tabs' role='tablist' aria-label={tr('Розділи Телеграм-центру', 'Onderdelen Telegram-centrum')}>
        {([
          { id: 'overzicht', label: tr('Огляд і боти', 'Overzicht & bots'), icoon: Bot, teller: bots.length },
          { id: 'kanalen', label: tr('Канали й публікації', 'Kanalen & berichten'), icoon: Radio, teller: kanalen.length },
          { id: 'ideeen', label: tr('Ідеї та чеклисти', 'Ideeën & checklists'), icoon: CheckSquare, teller: werkItems.length },
          { id: 'ai', label: tr('Автономний ШІ-бот', 'Autonome AI-bot'), icoon: Sparkles, teller: overzicht?.updates.length ?? 0 },
          { id: 'nieuws', label: tr('Радар новин', 'Nieuwsradar'), icoon: Newspaper, teller: nieuwsItems.length },
          { id: 'hiaten', label: tr('Автоматизація й прогалини', 'Automatisering & hiaten'), icoon: AlertTriangle, teller: hiaten.length },
        ] as const).map((t) => {
          const Icoon = t.icoon;
          return (
            <button
              key={t.id}
              type='button'
              role='tab'
              aria-selected={tab === t.id}
              data-tgc-tab={t.id}
              className={`tgc-tab ${tab === t.id ? 'is-actief' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <Icoon size={15} />
              <span>{t.label}</span>
              <span className='tgc-tab-teller'>{t.teller}</span>
            </button>
          );
        })}
      </nav>

      {fout ? <div className='tgc-boodschap is-fout' role='alert'>{fout}</div> : null}
      {melding ? <div className='tgc-boodschap is-ok' role='status'>{melding}</div> : null}

      {/* ВКЛАДКА 1: ОГЛЯД І БОТИ */}
      {tab === 'overzicht' ? (
        <div className='tgc-twee-kolom'>
          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Додати або оновити бота Telegram', 'Telegram-bot toevoegen of bijwerken')}</h2>
              <span className='tgc-badge is-groen'>AES-256-GCM 24/7</span>
            </div>
            <p className='tgc-meta'>
              {tr(
                'Токен шифрується на сервері під окремим ключем середовища, тому вебхуки та заплановані публікації працюють цілодобово без відкритого браузера.',
                'De token wordt met een serversleutel versleuteld zodat webhooks en planning 24/7 blijven draaien zonder actieve browser.',
              )}
            </p>
            <form className='tgc-form' onSubmit={slaBotOp}>
              <label className='tgc-veld'>
                <span>{tr('Назва профілю бота', 'Naam botprofiel')}</span>
                <input value={botNaam} onChange={(e) => setBotNaam(e.target.value)} required maxLength={120} />
              </label>
              <label className='tgc-veld'>
                <span>{tr('Токен від @BotFather', 'Token van @BotFather')}</span>
                <input
                  type='password'
                  autoComplete='new-password'
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder='1234567890:AA...'
                />
              </label>
              <div className='tgc-form-rij'>
                <label className='tgc-veld'>
                  <span>{tr('ШІ-агент для автономних відповідей', 'AI-agent voor autonome antwoorden')}</span>
                  <select value={botAgent} onChange={(e) => setBotAgent(e.target.value)}>
                    {V2_AGENTEN.map((a) => (
                      <option key={a.slug} value={a.slug}>{a.naam}</option>
                    ))}
                  </select>
                </label>
                <label className='tgc-veld'>
                  <span>{tr('Режим автономності', 'Autonomiemodus')}</span>
                  <select value={botModus} onChange={(e) => setBotModus(e.target.value as TgAutonoomModus)}>
                    <option value='alleen_lezen'>{tr('Лише збір і читання', 'Alleen lezen en verzamelen')}</option>
                    <option value='assistent'>{tr('Асистент (питати на сайті дії)', 'Assistent (acties bevestigen op site)')}</option>
                    <option value='autonoom_bevestigd'>{tr('Автономний у межах дозволеного', 'Autonoom binnen beleid')}</option>
                  </select>
                </label>
              </div>
              <label className='tgc-veld'>
                <span>{tr('Дозволені Telegram User ID (через кому)', 'Toegestane Telegram User IDs (komma)')}</span>
                <input value={botAllowIds} onChange={(e) => setBotAllowIds(e.target.value)} placeholder='123456789' />
              </label>
              <label className='tgc-veld'>
                <span>{tr('Системні настанови для бота', 'Systeeminstructies voor de bot')}</span>
                <textarea
                  value={botPrompt}
                  onChange={(e) => setBotPrompt(e.target.value)}
                  placeholder={tr('Коротко підсумовуй ідеї, не вигадуй фактів, додавай чеклисти…', 'Vat ideeën kort samen, verzin geen feiten, voeg checklists toe…')}
                />
              </label>
              <div className='tgc-check-rij'>
                <label className='tgc-check-label'>
                  <input type='checkbox' checked={botLiveCheck} onChange={(e) => setBotLiveCheck(e.target.checked)} />
                  <span>{tr('Перевірити токен через Telegram API (getMe)', 'Token live controleren via getMe')}</span>
                </label>
              </div>
              <button type='submit' className='tgc-knop is-primair' disabled={bezig || anon}>
                <Bot size={15} />
                <span>{tr('Зберегти бота', 'Bot opslaan')}</span>
              </button>
            </form>
          </article>

          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Активні боти простору', 'Actieve bots in deze ruimte')}</h2>
              <span className='tgc-badge'>{bots.length}</span>
            </div>
            {bots.length === 0 ? (
              <div className='tgc-leeg'>
                {tr(
                  'Ще немає підключених ботів. Створіть бота у @BotFather і вставте токен ліворуч.',
                  'Nog geen gekoppelde bots. Maak een bot aan via @BotFather en voeg links het token toe.',
                )}
              </div>
            ) : (
              <div className='tgc-lijst'>
                {bots.map((b) => (
                  <div key={b.id} className='tgc-item-kaart' data-tgc-bot={b.botSleutel}>
                    <div className='tgc-item-kop'>
                      <div>
                        <h3 className='tgc-item-titel'>{b.naam} {b.botUsername ? `(@${b.botUsername})` : ''}</h3>
                        <p className='tgc-meta'>
                          {tr('Агент:', 'Agent:')} {b.aiAgentSlug} · {tr('Режим:', 'Modus:')} {b.autonoomModus} · {tr('Токен:', 'Token:')} {b.tokenMasker}
                        </p>
                      </div>
                      <span className={`tgc-badge ${b.webhookActief ? 'is-groen' : 'is-warm'}`}>
                        {b.webhookActief ? tr('Webhook активний', 'Webhook actief') : tr('Webhook вимкнено', 'Webhook uit')}
                      </span>
                    </div>
                    <div className='tgc-code'>POST /api/telegram-centrum/webhook/{b.botSleutel}</div>
                    {b.laatsteFout ? <p className='tgc-meta' style={{ color: '#b91c1c' }}>{b.laatsteFout}</p> : null}
                    <div className='tgc-acties-rij'>
                      <button
                        type='button'
                        className='tgc-knop'
                        onClick={() => void schakelWebhook(b, !b.webhookActief)}
                        disabled={bezig}
                      >
                        <Settings2 size={14} />
                        <span>{b.webhookActief ? tr('Вимкнути webhook', 'Webhook uitzetten') : tr('Увімкнути webhook', 'Webhook activeren')}</span>
                      </button>
                      <button type='button' className='tgc-knop is-gevaar' onClick={() => void verwijderBot(b.id)} disabled={bezig}>
                        <Trash2 size={14} />
                        <span>{tr('Видалити', 'Verwijderen')}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      ) : null}

      {/* ВКЛАДКА 2: КАНАЛИ, ГІЛКИ Й ПУБЛІКАЦІЇ */}
      {tab === 'kanalen' ? (
        <div className='tgc-twee-kolom'>
          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Підключити канал, групу або гілку (topic)', 'Kanaal, groep of onderwerp (topic) koppelen')}</h2>
            </div>
            <form className='tgc-form' onSubmit={slaKanaalOp}>
              <label className='tgc-veld'>
                <span>{tr('Посилання t.me/..., @канал або chat_id (-100…)', 'Link t.me/..., @kanaal of chat_id (-100…)')}</span>
                <input
                  value={kanaalAdres}
                  onChange={(e) => setKanaalAdres(e.target.value)}
                  placeholder={tr('https://t.me/c/1234567890/42 або @mijn_kanaal', 'https://t.me/c/1234567890/42 of @mijn_kanaal')}
                  required
                />
              </label>
              {kanaalAdres.trim() ? (
                <div className='tgc-boodschap' data-tgc-kanaal-preview='1'>
                  {kanaalPreview.geldig
                    ? tr(
                        `Розпізнано: ${kanaalPreview.chatId}${kanaalPreview.threadId ? ` · гілка #${kanaalPreview.threadId}` : ''} · тип: ${kanaalPreview.soort}`,
                        `Herkend: ${kanaalPreview.chatId}${kanaalPreview.threadId ? ` · topic #${kanaalPreview.threadId}` : ''} · soort: ${kanaalPreview.soort}`,
                      )
                    : tr('Формат ще не розпізнано: введіть @username, -100… або посилання t.me/…', 'Formaat nog niet herkend: vul @username, -100… of t.me/… in')}
                </div>
              ) : null}
              <label className='tgc-veld'>
                <span>{tr('Назва каналу/гілки в центрі', 'Naam van kanaal of topic')}</span>
                <input value={kanaalTitel} onChange={(e) => setKanaalTitel(e.target.value)} placeholder={tr('Наприклад: 💭 Ідеї / побажання', 'Bijv.: 💭 Ideeën / wensen')} />
              </label>
              <div className='tgc-form-rij'>
                <label className='tgc-veld'>
                  <span>{tr('Бот-виконавець', 'Toegewezen bot')}</span>
                  <select value={kanaalBotId} onChange={(e) => setKanaalBotId(e.target.value)}>
                    <option value=''>{tr('— Без бота —', '— Geen bot —')}</option>
                    {bots.map((b) => <option key={b.id} value={b.id}>{b.naam}</option>)}
                  </select>
                </label>
                <label className='tgc-veld'>
                  <span>{tr('Призначення каналу', 'Rol van kanaal')}</span>
                  <select value={kanaalRol} onChange={(e) => setKanaalRol(e.target.value as TgKanaalRol)}>
                    <option value='gemengd'>{tr('Універсальний', 'Algemeen')}</option>
                    <option value='ideeen'>{tr('Ідеї й побажання', 'Ideeën en wensen')}</option>
                    <option value='taken'>{tr('Задачі й чеклисти', 'Taken en checklists')}</option>
                    <option value='publicaties'>{tr('Публікації й релізи', 'Berichten en releases')}</option>
                    <option value='nieuws'>{tr('Радар новин', 'Nieuwsradar')}</option>
                  </select>
                </label>
              </div>
              <label className='tgc-veld'>
                <span>{tr('Автоматичний звіт (розклад)', 'Automatisch overzichtsrooster')}</span>
                <select value={kanaalDigest} onChange={(e) => setKanaalDigest(e.target.value)}>
                  <option value=''>{tr('Вимкнено', 'Uit')}</option>
                  <option value='dagelijks_09'>{tr('Щодня о 09:00', 'Dagelijks om 09:00')}</option>
                  <option value='uurelijks'>{tr('Щогодини (оперативний моніторинг)', 'Elk uur (monitoring)')}</option>
                  <option value='weekelijks_ma'>{tr('Щотижня у понеділок', 'Wekelijks op maandag')}</option>
                </select>
              </label>
              <div className='tgc-check-rij'>
                <label className='tgc-check-label'>
                  <input type='checkbox' checked={kanaalAutoSync} onChange={(e) => setKanaalAutoSync(e.target.checked)} />
                  <span>{tr('Синхронізувати 💭 ідеї та чеклисти у задачі', '💭 Ideeën & checklists auto-synchroniseren')}</span>
                </label>
                <label className='tgc-check-label'>
                  <input type='checkbox' checked={kanaalAutoAi} onChange={(e) => setKanaalAutoAi(e.target.checked)} />
                  <span>{tr('ШІ-бот відповідає на запити у гілці', 'AI-bot beantwoordt vragen in dit onderwerp')}</span>
                </label>
              </div>
              <button type='submit' className='tgc-knop is-primair' disabled={bezig || anon || !kanaalPreview.geldig}>
                <Radio size={15} />
                <span>{tr('Підключити канал', 'Kanaal koppelen')}</span>
              </button>
            </form>
          </article>

          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Підключені канали, гілки та публікації', 'Gekoppelde kanalen, topics en berichten')}</h2>
            </div>
            {kanalen.length === 0 ? (
              <div className='tgc-leeg'>
                {tr(
                  'Підключіть канал або гілку супергрупи (наприклад «💭 Ідеї / побажання»), щоб бот читав і публікував туди матеріали.',
                  'Koppel een kanaal of supergroeponderwerp (zoals «💭 Ideeën / wensen») voor directe tweerichtingswerking.',
                )}
              </div>
            ) : (
              <div className='tgc-lijst'>
                {kanalen.map((k: TgCentrumKanaal) => (
                  <div key={k.id} className='tgc-item-kaart'>
                    <div className='tgc-item-kop'>
                      <div>
                        <h3 className='tgc-item-titel'>{k.titel}</h3>
                        <p className='tgc-meta'>
                          {k.chatId}{k.threadId ? ` · гілка #${k.threadId}` : ''} · {k.rol} · {k.digestCron || tr('ручний звіт', 'handmatig rapport')}
                        </p>
                      </div>
                      <span className={`tgc-badge ${k.botId ? 'is-groen' : 'is-warm'}`}>
                        {k.botId ? tr('Бот призначено', 'Bot gekoppeld') : tr('Без бота', 'Geen bot')}
                      </span>
                    </div>
                    <div className='tgc-acties-rij'>
                      <button type='button' className='tgc-knop' onClick={() => void stuurRapportNu(k.id)} disabled={bezig || !k.botId}>
                        <Send size={14} />
                        <span>{tr('Надіслати звіт у гілку', 'Rapport naar kanaal')}</span>
                      </button>
                      <button type='button' className='tgc-knop is-gevaar' onClick={() => void verwijderKanaal(k.id)} disabled={bezig}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {publicatieItems.length > 0 ? (
              <>
                <div className='tgc-kaart-kop'>
                  <h3>{tr('Черга запланованих і надісланих публікацій', 'Geplande en verzonden berichten')}</h3>
                </div>
                <div className='tgc-lijst'>
                  {publicatieItems.slice(0, 8).map((p) => (
                    <div key={p.id} className='tgc-item-kaart'>
                      <div className='tgc-item-kop'>
                        <strong>{p.titel}</strong>
                        <span className='tgc-badge'>{statusLabel(p.status, tr)}</span>
                      </div>
                      <p className='tgc-meta'>{p.geplandOp ? `🕒 ${new Date(p.geplandOp).toLocaleString()}` : p.gepubliceerdOp ? `📣 ${new Date(p.gepubliceerdOp).toLocaleString()}` : ''}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </article>
        </div>
      ) : null}

      {/* ВКЛАДКА 3: ІДЕЇ, ЧЕКЛИСТИ ТА 20-ПУНКТНИЙ АУДИТ */}
      {tab === 'ideeen' ? (
        <div className='tgc-lijst'>
          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Аудит 20 ідей із гілки «💭 Ідеї / побажання» та двостороння синхронізація', 'Audit van 20 ideeën & tweerichtingssync')}</h2>
              <div className='tgc-acties-rij'>
                <button type='button' className='tgc-knop is-primair' onClick={() => void importeerAudit()} disabled={bezig || anon}>
                  <CheckSquare size={15} />
                  <span>{tr('Імпортувати 20 пунктів аудиту', '20 auditpunten importeren')}</span>
                </button>
                <button type='button' className='tgc-knop' onClick={() => void exporteerMarkdown()} disabled={bezig || anon}>
                  <Download size={15} />
                  <span>{tr('Експорт Markdown (гілка ideeen)', 'Exporteer Markdown (ideeen)')}</span>
                </button>
                <button type='button' className='tgc-knop' onClick={() => setToonAuditLijst((v) => !v)}>
                  <span>{toonAuditLijst ? tr('Згорнути картку аудиту', 'Audit verbergen') : tr('Показати 20 пунктів аудиту', '20 auditpunten tonen')}</span>
                </button>
              </div>
            </div>
            {markdownPreview ? (
              <label className='tgc-veld'>
                <span>{tr('Готовий Markdown для гілки ideeen / документації GitHub', 'Markdown voor GitHub-tak ideeen')}</span>
                <textarea value={markdownPreview} readOnly rows={8} />
              </label>
            ) : null}
          </article>

          <div className='tgc-twee-kolom'>
            <article className='tgc-kaart'>
              <div className='tgc-kaart-kop'>
                <h3>{tr('Створити ідею, чеклист або публікацію', 'Nieuw idee, checklist of bericht')}</h3>
              </div>
              <form className='tgc-form' onSubmit={slaItemOp}>
                <div className='tgc-form-rij'>
                  <label className='tgc-veld'>
                    <span>{tr('Тип запису', 'Soort')}</span>
                    <select value={itemSoort} onChange={(e) => setItemSoort(e.target.value as TgItemSoort)}>
                      <option value='idee'>{tr('Ідея (💭)', 'Idee (💭)')}</option>
                      <option value='checklist'>{tr('Чеклист (✅/⬜)', 'Checklist (✅/⬜)')}</option>
                      <option value='taak'>{tr('Задача', 'Taak')}</option>
                      <option value='publicatie'>{tr('Пост / публікація', 'Kanaalbericht')}</option>
                    </select>
                  </label>
                  <label className='tgc-veld'>
                    <span>{tr('Пріоритет', 'Prioriteit')}</span>
                    <select value={itemPrioriteit} onChange={(e) => setItemPrioriteit(e.target.value as TgItemPrioriteit)}>
                      <option value='laag'>{tr('Низький', 'Laag')}</option>
                      <option value='normaal'>{tr('Звичайний', 'Normaal')}</option>
                      <option value='hoog'>{tr('Високий', 'Hoog')}</option>
                      <option value='kritiek'>{tr('Критичний', 'Kritiek')}</option>
                    </select>
                  </label>
                </div>
                <label className='tgc-veld'>
                  <span>{tr('Заголовок', 'Titel')}</span>
                  <input value={itemTitel} onChange={(e) => setItemTitel(e.target.value)} required placeholder={tr('Швидке додавання ідей з Telegram', 'Snelle idee-invoer vanuit Telegram')} />
                </label>
                <label className='tgc-veld'>
                  <span>{tr('Опис або текст поста', 'Inhoud of berichttekst')}</span>
                  <textarea value={itemInhoud} onChange={(e) => setItemInhoud(e.target.value)} />
                </label>
                <label className='tgc-veld'>
                  <span>{tr('Пункти чеклиста (по одному в рядку)', 'Checklistpunten (één per regel)')}</span>
                  <textarea value={itemChecklistTekst} onChange={(e) => setItemChecklistTekst(e.target.value)} placeholder={'Перевірити мобільну верстку\nОновити реліз на GitHub'} />
                </label>
                <div className='tgc-form-rij'>
                  <label className='tgc-veld'>
                    <span>{tr('Цільовий канал / гілка', 'Doelkanaal / topic')}</span>
                    <select value={itemKanaalId} onChange={(e) => setItemKanaalId(e.target.value)}>
                      <option value=''>{tr('— Локально в просторі —', '— Alleen in ruimte —')}</option>
                      {kanalen.map((k) => <option key={k.id} value={k.id}>{k.titel}</option>)}
                    </select>
                  </label>
                  <label className='tgc-veld'>
                    <span>{tr('Запланувати публікацію (необов’язково)', 'Inplannen (optioneel)')}</span>
                    <input type='datetime-local' value={itemGeplandOp} onChange={(e) => setItemGeplandOp(e.target.value)} />
                  </label>
                </div>
                <label className='tgc-check-label'>
                  <input type='checkbox' checked={itemSyncTaken} onChange={(e) => setItemSyncTaken(e.target.checked)} />
                  <span>{tr('Одразу синхронізувати у федерацію задач проєкту', 'Direct synchroniseren met projecttaken')}</span>
                </label>
                <button type='submit' className='tgc-knop is-primair' disabled={bezig || anon}>
                  <MessageSquarePlus size={15} />
                  <span>{tr('Зберегти в центрі', 'Opslaan in centrum')}</span>
                </button>
              </form>
            </article>

            <article className='tgc-kaart'>
              <div className='tgc-kaart-kop'>
                <h3>{tr('Активні ідеї, чеклисти та задачі', 'Actieve ideeën, checklists en taken')}</h3>
                <div className='tgc-acties-rij'>
                  {(['alle', 'idee', 'checklist', 'taak', 'publicatie'] as const).map((f) => (
                    <button
                      key={f}
                      type='button'
                      className={`tgc-knop ${itemFilter === f ? 'is-primair' : ''}`}
                      onClick={() => setItemFilter(f)}
                    >
                      {f === 'alle' ? tr('Усі', 'Alle') : soortLabel(f, tr)}
                    </button>
                  ))}
                </div>
              </div>
              {werkItems.length === 0 ? (
                <div className='tgc-leeg'>
                  {tr(
                    'Список порожній. Додайте запис ліворуч, надішліть /idee або 💭 у бот Telegram чи натисніть «Імпортувати 20 пунктів аудиту».',
                    'Geen items. Voeg links iets toe, stuur /idee of 💭 naar de Telegram-bot, of importeer de 20 auditpunten.',
                  )}
                </div>
              ) : (
                <div className='tgc-lijst'>
                  {werkItems.map((it) => (
                    <div key={it.id} className='tgc-item-kaart'>
                      <div className='tgc-item-kop'>
                        <div>
                          <h4 className='tgc-item-titel'>{it.titel}</h4>
                          <p className='tgc-meta'>
                            {soortLabel(it.soort, tr)} · {it.prioriteit}{it.gekoppeldeTaakUri ? ` · ${it.gekoppeldeTaakUri}` : ''}
                          </p>
                        </div>
                        <span className={`tgc-badge ${it.status === 'afgerond' || it.status === 'gepubliceerd' ? 'is-groen' : 'is-warm'}`}>
                          {statusLabel(it.status, tr)}
                        </span>
                      </div>
                      {it.inhoud ? <p className='tgc-meta'>{it.inhoud.slice(0, 260)}</p> : null}
                      {it.checklist.length > 0 ? (
                        <div className='tgc-checklist'>
                          {it.checklist.map((pt) => (
                            <button
                              key={pt.id}
                              type='button'
                              className={`tgc-checklist-punt ${pt.klaar ? 'is-klaar' : ''}`}
                              onClick={() => void wisselChecklistPunt(it, pt.id)}
                              disabled={bezig || anon}
                            >
                              <span>{pt.klaar ? '✅' : '⬜'}</span>
                              <span>{pt.tekst}</span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <div className='tgc-acties-rij'>
                        <button type='button' className='tgc-knop' onClick={() => void zetItemStatus(it, it.status === 'afgerond' ? 'open' : 'afgerond')} disabled={bezig || anon}>
                          <span>{it.status === 'afgerond' ? tr('Повернути в роботу', 'Heropenen') : tr('Позначити виконаним', 'Afronden')}</span>
                        </button>
                        <button type='button' className='tgc-knop' onClick={() => void publiceerItem(it)} disabled={bezig || anon}>
                          <Send size={14} />
                          <span>{tr('У Telegram-канал', 'Naar Telegram')}</span>
                        </button>
                        <button type='button' className='tgc-knop is-gevaar' onClick={() => void verwijderItem(it.id)} disabled={bezig || anon}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>

          {toonAuditLijst ? (
            <article className='tgc-kaart' data-tgc-audit-lijst='20'>
              <div className='tgc-kaart-kop'>
                <h3>{tr('Зведення всіх 20 пунктів із Telegram-гілки «💭 Ідеї / побажання»', 'Overzicht van alle 20 punten uit «💭 Ideeën / wensen»')}</h3>
                <span className='tgc-badge'>
                  ✅ {TELEGRAM_IDEEEN_AUDIT_2026.filter((x) => x.auditStatus === 'voltooid').length} · 🟡{' '}
                  {TELEGRAM_IDEEEN_AUDIT_2026.filter((x) => x.auditStatus === 'gedeeltelijk').length} · ⬜{' '}
                  {TELEGRAM_IDEEEN_AUDIT_2026.filter((x) => x.auditStatus === 'ontbreekt').length}
                </span>
              </div>
              <div className='tgc-lijst'>
                {TELEGRAM_IDEEEN_AUDIT_2026.map((a: TelegramIdeeAuditItem) => (
                  <div key={a.sleutel} className='tgc-item-kaart'>
                    <div className='tgc-item-kop'>
                      <h4 className='tgc-item-titel'>#{a.nummer}. {lang === 'uk' ? a.titelUk : a.titelNl}</h4>
                      <span className={`tgc-badge ${a.auditStatus === 'voltooid' ? 'is-groen' : a.auditStatus === 'gedeeltelijk' ? 'is-warm' : ''}`}>
                        {lang === 'uk' ? a.statusBadgeUk : a.statusBadgeNl}
                      </span>
                    </div>
                    <p className='tgc-meta'>{lang === 'uk' ? a.samenvattingUk : a.samenvattingNl}</p>
                    <p className='tgc-meta'><strong>{tr('Рекомендація:', 'Aanbeveling:')}</strong> {lang === 'uk' ? a.aanbevelingUk : a.aanbevelingNl}</p>
                    <p className='tgc-meta'>{tr('Файли:', 'Bestanden:')} {a.bewijsBestanden.join(', ')}</p>
                  </div>
                ))}
              </div>
            </article>
          ) : null}
        </div>
      ) : null}

      {/* ВКЛАДКА 4: АВТОНОМНИЙ ШІ-БОТ І КОНЕКТОРИ */}
      {tab === 'ai' ? (
        <div className='tgc-twee-kolom'>
          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Автономна консоль ШІ-бота з конекторами', 'Autonome AI-botconsole met connectors')}</h2>
            </div>
            <p className='tgc-meta'>
              {tr(
                'ШІ-бот використовує ваші збережені API-ключі моделі, базу навичок проєкту та конектори (Пошта, Календар, Задачі, Нотатки, CRM, Хмара, GitHub). Записуючі дії проходять чергу підтвердження на сайті.',
                'De AI-bot gebruikt uw opgeslagen modelsleutel, vaardigheden en connectors (Mail, Agenda, Taken, Notities, CRM, Cloud, GitHub). Schrijfacties lopen via sitebevestiging.',
              )}
            </p>
            <form className='tgc-form' onSubmit={voerAiOpdrachtUit}>
              <label className='tgc-veld'>
                <span>{tr('Профіль бота-виконавця', 'Botprofiel')}</span>
                <select value={aiBotId} onChange={(e) => setAiBotId(e.target.value)}>
                  <option value=''>{tr('Стандартний агент (Antigravity)', 'Standaardagent (Antigravity)')}</option>
                  {bots.map((b) => <option key={b.id} value={b.id}>{b.naam} ({b.aiAgentSlug})</option>)}
                </select>
              </label>
              <div className='tgc-acties-rij'>
                {[
                  tr('Перевір непрочитані завдання й виявлені прогалини проєкту', 'Controleer open taken en hiaten in het project'),
                  tr('Підготуй короткий пост-звіт про стан ідей та чеклистів', 'Maak een kort overzicht van de status van ideeën en checklists'),
                ].map((preset) => (
                  <button key={preset} type='button' className='tgc-knop' onClick={() => setAiVraag(preset)}>
                    {preset}
                  </button>
                ))}
              </div>
              <label className='tgc-veld'>
                <span>{tr('Команда або запитання до ШІ-бота', 'Opdracht of vraag aan AI-bot')}</span>
                <textarea value={aiVraag} onChange={(e) => setAiVraag(e.target.value)} required placeholder='/ai …' />
              </label>
              <button type='submit' className='tgc-knop is-primair' disabled={bezig || anon}>
                <Sparkles size={15} />
                <span>{tr('Виконати автономну дію', 'Autonome actie uitvoeren')}</span>
              </button>
            </form>
            {aiAntwoord ? (
              <div className='tgc-item-kaart'>
                <strong>{tr('Відповідь ШІ-бота:', 'Antwoord van AI-bot:')}</strong>
                <p className='tgc-meta' style={{ color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{aiAntwoord}</p>
                {aiSteps.length > 0 ? (
                  <p className='tgc-meta'>
                    {tr('Викликані конектори:', 'Aangeroepen tools:')} {aiSteps.map((s) => `${s.tool}${s.isError ? ' (err)' : ''}`).join(', ')}
                  </p>
                ) : null}
              </div>
            ) : null}
          </article>

          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h3>{tr('Журнал вхідних команд із Telegram (webhook)', 'Logboek van inkomende Telegram-opdrachten')}</h3>
            </div>
            {(overzicht?.updates ?? []).length === 0 ? (
              <div className='tgc-leeg'>
                {tr(
                  'Поки що жодне оновлення webhook не надходило. Увімкніть webhook бота та надішліть /status або 💭 повідомлення.',
                  'Nog geen webhooks ontvangen. Activeer de bot-webhook en stuur /status of een 💭-bericht.',
                )}
              </div>
            ) : (
              <div className='tgc-lijst'>
                {(overzicht?.updates ?? []).slice(0, 15).map((u) => (
                  <div key={u.id} className='tgc-item-kaart'>
                    <div className='tgc-item-kop'>
                      <strong>#{u.updateId} · {u.soort}</strong>
                      <span className='tgc-badge'>{u.chatId}</span>
                    </div>
                    <p className='tgc-meta'>{u.samenvatting}</p>
                    {u.aiAntwoord ? <p className='tgc-meta'>↳ {u.aiAntwoord.slice(0, 220)}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      ) : null}

      {/* ВКЛАДКА 5: РАДАР НОВИН ДЛЯ ПРОЄКТУ */}
      {tab === 'nieuws' ? (
        <div className='tgc-twee-kolom'>
          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Радар новин для проєкту Mijn Ruimte', 'Nieuwsradar voor project Mijn Ruimte')}</h2>
            </div>
            <p className='tgc-meta'>
              {tr(
                'Читає відкриті RSS-стрічки та публічні канали (t.me/s/…) через захищений DNS-закріплений шлюз, оцінює релевантність до вашого стеку та пропонує ідеї для впровадження.',
                'Leest openbare RSS-feeds en t.me/s/-kanalen via de SSRF-veilige gateway, scoort relevantie en helpt vondsten omzetten in ideeën.',
              )}
            </p>
            <label className='tgc-veld'>
              <span>{tr('Додаткові публічні HTTPS RSS або https://t.me/s/… адреси (по одній у рядку)', 'Extra openbare HTTPS RSS- of https://t.me/s/… adressen (één per regel)')}</span>
              <textarea value={nieuwsUrls} onChange={(e) => setNieuwsUrls(e.target.value)} placeholder={'https://t.me/s/BotNews\nhttps://github.blog/changelog/feed/'} />
            </label>
            <label className='tgc-veld'>
              <span>{tr('Ключові слова релевантності', 'Relevantie-trefwoorden')}</span>
              <input value={nieuwsTrefwoorden} onChange={(e) => setNieuwsTrefwoorden(e.target.value)} />
            </label>
            <button type='button' className='tgc-knop is-primair' onClick={() => void verversNieuws()} disabled={bezig || anon}>
              <Newspaper size={15} />
              <span>{tr('Перевірити новини зараз', 'Nieuws nu ophalen')}</span>
            </button>
          </article>

          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h3>{tr('Знайдені релевантні матеріали', 'Gevonden relevante items')}</h3>
              <span className='tgc-badge'>{nieuwsItems.length}</span>
            </div>
            {nieuwsItems.length === 0 ? (
              <div className='tgc-leeg'>
                {tr(
                  'Натисніть «Перевірити новини зараз», щоб зібрати свіжі оновлення Telegram Bot API, GitHub, Cloudflare та PostgreSQL.',
                  'Klik op «Nieuws nu ophalen» om recente updates op te halen.',
                )}
              </div>
            ) : (
              <div className='tgc-lijst'>
                {nieuwsItems.slice(0, 20).map((n) => (
                  <div key={n.id} className='tgc-item-kaart'>
                    <div className='tgc-item-kop'>
                      <h4 className='tgc-item-titel'>{n.titel}</h4>
                      <span className={`tgc-badge ${n.relevantieScore >= 60 ? 'is-groen' : ''}`}>
                        {n.relevantieScore}%
                      </span>
                    </div>
                    <div className='tgc-score-balk'>
                      <div className='tgc-score-vulling' style={{ width: `${Math.min(100, Math.max(8, n.relevantieScore))}%` }} />
                    </div>
                    <p className='tgc-meta'>{n.inhoud.slice(0, 260)}</p>
                    <div className='tgc-acties-rij'>
                      {n.bronUrl ? (
                        <a className='tgc-knop' href={n.bronUrl} target='_blank' rel='noreferrer'>
                          <ExternalLink size={14} />
                          <span>{tr('Джерело', 'Bron')}</span>
                        </a>
                      ) : null}
                      <button type='button' className='tgc-knop' onClick={() => void zetNieuwsOm(n.id, 'idee')} disabled={bezig}>
                        {tr('У ідею', 'Naar idee')}
                      </button>
                      <button type='button' className='tgc-knop' onClick={() => void zetNieuwsOm(n.id, 'taak')} disabled={bezig}>
                        {tr('У задачу', 'Naar taak')}
                      </button>
                      <button type='button' className='tgc-knop' onClick={() => void zetNieuwsOm(n.id, 'publicatie')} disabled={bezig}>
                        {tr('У пост', 'Naar bericht')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      ) : null}

      {/* ВКЛАДКА 6: АВТОМАТИЗАЦІЯ РУТИНИ Й ПРОГАЛИНИ */}
      {tab === 'hiaten' ? (
        <div className='tgc-twee-kolom'>
          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Доступні команди бота у Telegram', 'Beschikbare botopdrachten in Telegram')}</h2>
            </div>
            <div className='tgc-lijst'>
              {[
                ['💭 <текст> або /idee <текст>', tr('Миттєво фіксує ідею у вкладці та синхронізує з робочим простором.', 'Legt een idee vast en synchroniseert met uw werkruimte.')],
                ['/taak <назва> + рядки - [ ] …', tr('Створює задачу/чеклист із живими прапорцями.', 'Maakt een taak of interactieve checklist aan.')],
                ['/klaar 1,2', tr('Позначає пункти #1 та #2 виконаними і редагує повідомлення прямо в каналі.', 'Vinkt punt #1 en #2 af en werkt het Telegram-bericht bij.')],
                ['/status або /rapport', tr('Повертає живе зведення проєктних задач, 20 ідей аудиту й прогалин.', 'Geeft direct een live overzicht van taken, audit en hiaten.')],
                ['/ai <запитання>', tr('Виконує автономний запит через підключеного ШІ-агента та конектори.', 'Voert een AI-opdracht uit met opgeslagen vaardigheden en connectors.')],
              ].map(([cmd, uitleg]) => (
                <div key={cmd} className='tgc-item-kaart'>
                  <code className='tgc-code'>{cmd}</code>
                  <p className='tgc-meta'>{uitleg}</p>
                </div>
              ))}
            </div>
          </article>

          <article className='tgc-kaart'>
            <div className='tgc-kaart-kop'>
              <h2>{tr('Виявлені прогалини й автоматизація рутини', 'Gedetecteerde hiaten en automatisering')}</h2>
              <button type='button' className='tgc-knop' onClick={() => void stuurRapportNu()} disabled={bezig || anon}>
                <CalendarClock size={14} />
                <span>{tr('Надіслати дайджест у канал', 'Overzicht naar kanaal')}</span>
              </button>
            </div>
            {hiaten.length === 0 ? (
              <div className='tgc-leeg'>
                {tr('Усі боти, канали, розклади та задачі працюють злагоджено — критичних прогалин не знайдено.', 'Alle bots, kanalen, roosters en taken zijn bijgewerkt — geen hiaten gevonden.')}
              </div>
            ) : (
              <div className='tgc-lijst'>
                {hiaten.map((h) => (
                  <div key={h.code} className='tgc-item-kaart'>
                    <div className='tgc-item-kop'>
                      <h3 className='tgc-item-titel'>{lang === 'uk' ? h.titelUk : h.titelNl}</h3>
                      <span className={`tgc-badge ${h.ernst === 'kritiek' ? 'is-kritiek' : h.ernst === 'aandacht' ? 'is-warm' : ''}`}>
                        {h.ernst}
                      </span>
                    </div>
                    <p className='tgc-meta'>{lang === 'uk' ? h.beschrijvingUk : h.beschrijvingNl}</p>
                    <p className='tgc-meta'><strong>{tr('Дія:', 'Actie:')}</strong> {lang === 'uk' ? h.aanbevolenActieUk : h.aanbevolenActieNl}</p>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      ) : null}
    </section>
  );
}
