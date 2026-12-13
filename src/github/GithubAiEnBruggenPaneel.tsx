// Інтегрований центр взаємодії робочого простору GitHub зі штучним інтелектом, Поштою, Календарем,
// Єдиним центром сповіщень, підключеними робочими пристроями та з'єднувачами протоколу контексту моделей (GITHUB-001).
// Geïntegreerd hulppaneel voor contextbewuste AI, E-mail, Agenda, Meldingen, Apparaten en MCP binnen GitHub.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell, Bot, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronUp, ExternalLink,
  KeyRound, Laptop, Loader2, Mail, MessageSquarePlus, Plug, Plus, RefreshCw, Send,
  ShieldCheck, Sparkles, Square, Trash2, Wrench,
} from 'lucide-react';
import { api, isAfgebroken } from '../platform/client';
import { canonicalNavigationUrl } from '../canoniek-navigatie';
import { useVlag } from '../functievlag-lezen';
import { ecosystemTabContext } from '../tab-context';
import { werkruimteFout } from '../AiWerkruimteChat';
import { LEGE_FEITEN, startStaat, type Feiten, type Startstaat } from '../../shared/ai-werkruimte';
import {
  GITHUB_VOLLEDIG_VLAG,
  type GithubAgendaKoppelingRij,
  type GithubConnectorKetenStaat,
  type GithubMailVerwijzing,
} from '../../shared/github-werkruimte';
import { GhBezig, GhMelding, ghFoutTekst, ghGeleden, ghPost, useGhVraag, type Tr } from './github-client';

type BrugTab = 'ai' | 'post' | 'agenda' | 'meldingen' | 'keten';
type ChatBericht = { rol: 'user' | 'assistant'; tekst: string; onvolledig?: boolean };
type ChatStap = { tool: string; isError: boolean };

export interface GithubAiEnBruggenProps {
  repo: string;
  afdeling: string;
  tak?: string;
  pad?: string;
  zaakNummer?: number | null;
  zaakTitel?: string;
  samenvoegingNummer?: number | null;
  samenvoegingTitel?: string;
  mislukteControles?: string[];
  vooringevuldeVraag?: string;
  onVraagVerbruikt?: () => void;
  onNavigeer?: (doelTab: string, opties?: { repo?: string; nr?: number }) => void;
  tr: Tr;
}

const aiBasisLichaam = () => ({
  service: 'github',
  tabContext: ecosystemTabContext(),
  sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
});

export default function GithubAiEnBruggenPaneel({
  repo,
  afdeling,
  tak = '',
  pad = '',
  zaakNummer = null,
  zaakTitel = '',
  samenvoegingNummer = null,
  samenvoegingTitel = '',
  mislukteControles = [],
  vooringevuldeVraag = '',
  onVraagVerbruikt,
  onNavigeer,
  tr,
}: GithubAiEnBruggenProps) {
  const taal: 'uk' | 'nl' = tr('uk', 'nl') === 'uk' ? 'uk' : 'nl';
  const volledigAan = useVlag(GITHUB_VOLLEDIG_VLAG, false);
  const [uitgevouwen, setUitgevouwen] = useState(false);
  const [brugTab, setBrugTab] = useState<BrugTab>('ai');
  const [contextGesynchroniseerdOp, setContextGesynchroniseerdOp] = useState<number>(0);
  const [syncBezig, setSyncBezig] = useState(false);

  // Стан контекстного помічника ШІ
  const [aiFeiten, setAiFeiten] = useState<Feiten>(LEGE_FEITEN);
  const [aiStand, setAiStand] = useState<Startstaat>(() => startStaat(LEGE_FEITEN));
  const [aiGeladen, setAiGeladen] = useState(false);
  const [model, setModel] = useState('');
  const [vraag, setVraag] = useState('');
  const [berichten, setBerichten] = useState<ChatBericht[]>([]);
  const [stappen, setStappen] = useState<ChatStap[]>([]);
  const [chatBezig, setChatBezig] = useState(false);
  const [chatFout, setChatFout] = useState('');
  const [chatOk, setChatOk] = useState('');
  const afbreker = useRef<AbortController | null>(null);

  // Стан чернетки листа (Пошта)
  const [mailAan, setMailAan] = useState('');
  const [mailOnderwerp, setMailOnderwerp] = useState('');
  const [mailInhoud, setMailInhoud] = useState('');
  const [mailBezig, setMailBezig] = useState(false);
  const [mailMelding, setMailMelding] = useState<{ soort: 'ok' | 'error'; tekst: string; href?: string } | null>(null);

  // Стан планування події (Календар)
  const [agSoort, setAgSoort] = useState<'issue' | 'pull' | 'milestone' | 'release'>('pull');
  const [agTitel, setAgTitel] = useState('');
  const [agDatum, setAgDatum] = useState(() => {
    const morgen = new Date(Date.now() + 86_400_000);
    return morgen.toISOString().slice(0, 16);
  });
  const [agBezig, setAgBezig] = useState(false);
  const [agMelding, setAgMelding] = useState<{ soort: 'ok' | 'error'; tekst: string } | null>(null);

  // Стан сповіщень GitHub
  const [meldItems, setMeldItems] = useState<Array<{
    threadId: string;
    repo: string;
    soort: string;
    reden: string;
    titel: string;
    nummer: number | null;
    unread: boolean;
    updatedAt: string;
    href: string;
  }>>([]);
  const [meldBezig, setMeldBezig] = useState(false);
  const [meldStatus, setMeldStatus] = useState<{ soort: 'ok' | 'error'; tekst: string } | null>(null);

  // Стан реєстрації зовнішнього сервера MCP
  const [mcpNaam, setMcpNaam] = useState('GitHub MCP');
  const [mcpAdres, setMcpAdres] = useState('');
  const [mcpBezig, setMcpBezig] = useState(false);
  const [mcpMelding, setMcpMelding] = useState<{ soort: 'ok' | 'error'; tekst: string } | null>(null);

  const synchroniseerContext = useCallback(async () => {
    setSyncBezig(true);
    try {
      await ghPost('ai/sync-context', {
        repo,
        afdeling,
        tak,
        pad,
        zaakNummer,
        zaakTitel,
        samenvoegingNummer,
        samenvoegingTitel,
        mislukteControles,
      });
      setContextGesynchroniseerdOp(Date.now());
    } catch {
      // Фонова синхронізація контексту не блокує основну роботу користувача
    } finally {
      setSyncBezig(false);
    }
  }, [repo, afdeling, tak, pad, zaakNummer, zaakTitel, samenvoegingNummer, samenvoegingTitel, mislukteControles]);

  // Жива синхронізація робочого контексту при зміні відкритого сховища, гілки, файла, задачі або запиту на злиття
  useEffect(() => {
    if (!volledigAan && !uitgevouwen) return;
    const t = window.setTimeout(() => {
      void synchroniseerContext();
    }, 400);
    return () => window.clearTimeout(t);
  }, [volledigAan, uitgevouwen, synchroniseerContext]);

  // Автоматичне відкриття помічника ШІ, коли користувач натискає контекстну кнопку «Пояснити з ШІ» у вкладці PR або задач
  useEffect(() => {
    if (!vooringevuldeVraag) return;
    setUitgevouwen(true);
    setBrugTab('ai');
    setVraag(vooringevuldeVraag);
    onVraagVerbruikt?.();
  }, [vooringevuldeVraag, onVraagVerbruikt]);

  // Завантаження стану моделей ШІ на сервері при відкритті вкладки ШІ
  const laadAiOverzicht = useCallback(async () => {
    try {
      const res = await api.post('/api/owner/ai/werkruimte/overzicht', aiBasisLichaam());
      const f = (res.data?.feiten ?? LEGE_FEITEN) as Feiten;
      const st = (res.data?.stand ?? startStaat(f)) as Startstaat;
      setAiFeiten(f);
      setAiStand(st);
      setModel((huidig) => (f.modellen.some((m) => m.id === huidig) ? huidig : st.model));
    } catch {
      setAiFeiten(LEGE_FEITEN);
      setAiStand(startStaat(LEGE_FEITEN));
    } finally {
      setAiGeladen(true);
    }
  }, []);

  useEffect(() => {
    if (uitgevouwen && brugTab === 'ai' && !aiGeladen) {
      void laadAiOverzicht();
    }
  }, [uitgevouwen, brugTab, aiGeladen, laadAiOverzicht]);

  useEffect(() => () => afbreker.current?.abort(), []);

  // Дані міжслужбових вкладок завантажуються лише тоді, коли відповідна вкладка відкрита
  const actieveNummer = samenvoegingNummer ?? zaakNummer ?? undefined;
  const mailVraag = useGhVraag<{ beschikbaar: boolean; reden?: string; berichten: GithubMailVerwijzing[] }>(
    'mail/related',
    uitgevouwen && brugTab === 'post' && repo ? { repo, ...(actieveNummer ? { number: actieveNummer } : {}) } : null,
    tr,
    [uitgevouwen, brugTab, repo, actieveNummer],
  );

  const agendaVraag = useGhVraag<{ items: GithubAgendaKoppelingRij[] }>(
    'agenda/list',
    uitgevouwen && brugTab === 'agenda' ? { ...(repo ? { repo } : {}) } : null,
    tr,
    [uitgevouwen, brugTab, repo],
  );

  const apparatenVraag = useGhVraag<{
    apparaten: Array<{ id: string; naam: string; platform: string; status: string; toegestaneMappen: string[] }>;
    gekoppeldeWerkmappen: Array<{ repo: string; standaardTak: string; apparaatId: string; lokaalPad: string }>;
    recenteOpdrachten: Array<{ id: string; deviceId: string; status: string; workdir: string }>;
  }>('devices/overview', uitgevouwen && brugTab === 'keten' ? {} : null, tr, [uitgevouwen, brugTab]);

  const ketenVraag = useGhVraag<GithubConnectorKetenStaat>(
    'connectors/status',
    uitgevouwen && brugTab === 'keten' ? {} : null,
    tr,
    [uitgevouwen, brugTab],
  );

  useEffect(() => {
    if (ketenVraag.data?.standaardMcpUrl && !mcpAdres) {
      setMcpAdres(ketenVraag.data.standaardMcpUrl);
    }
  }, [ketenVraag.data?.standaardMcpUrl, mcpAdres]);

  // Автоматичне підставлення заголовка для форми чернетки листа та події календаря з активного контексту
  useEffect(() => {
    if (samenvoegingNummer && samenvoegingTitel) {
      setAgSoort('pull');
      setAgTitel(`Перегляд запиту на злиття #${samenvoegingNummer}: ${samenvoegingTitel}`);
      setMailOnderwerp(`[${repo}] Запит на злиття #${samenvoegingNummer}: ${samenvoegingTitel}`);
    } else if (zaakNummer && zaakTitel) {
      setAgSoort('issue');
      setAgTitel(`Строк задачі #${zaakNummer}: ${zaakTitel}`);
      setMailOnderwerp(`[${repo}] Задача #${zaakNummer}: ${zaakTitel}`);
    } else if (repo) {
      setAgTitel(`Планова робота у сховищі ${repo}`);
      setMailOnderwerp(`[${repo}] Оновлення щодо розробки`);
    }
  }, [repo, samenvoegingNummer, samenvoegingTitel, zaakNummer, zaakTitel]);

  const contextSamenvatting = useMemo(() => {
    const delen: string[] = [];
    if (repo) delen.push(repo);
    if (tak) delen.push(`${tr('гілка', 'tak')}: ${tak}`);
    if (pad) delen.push(pad);
    if (samenvoegingNummer) delen.push(`#${samenvoegingNummer}`);
    else if (zaakNummer) delen.push(`#${zaakNummer}`);
    if (mislukteControles.length > 0) {
      delen.push(tr(`збоїв перевірок: ${mislukteControles.length}`, `mislukte controles: ${mislukteControles.length}`));
    }
    return delen.join(' · ') || tr('Загальний огляд простору GitHub', 'Algemeen overzicht van de GitHub-werkruimte');
  }, [repo, tak, pad, samenvoegingNummer, zaakNummer, mislukteControles.length, tr]);

  const snelleOpdrachten = useMemo(() => {
    const lijst: Array<{ label: string; tekst: string }> = [];
    if (samenvoegingNummer && repo) {
      lijst.push({
        label: tr('Проаналізувати зміни та ризики запиту', 'Wijzigingen en risico’s analyseren'),
        tekst: tr(
          `Проаналізуй запит на злиття #${samenvoegingNummer} у сховищі ${repo}: підсумуй ключові зміни за файлами, потенційні ризики сумісності чи безпеки та що варто перевірити перед злиттям.`,
          `Analyseer samenvoegingsverzoek #${samenvoegingNummer} in ${repo}: vat de wijzigingen per bestand samen, benoem mogelijke risico’s en geef aan wat vóór samenvoegen gecontroleerd moet worden.`,
        ),
      });
      lijst.push({
        label: tr('Скласти текст огляду та опис змін', 'Beoordeling en samenvatting opstellen'),
        tekst: tr(
          `Підготуй стислий структурований відгук рецензента та опис змін для запиту на злиття #${samenvoegingNummer} у сховищі ${repo} без виконання запису без мого підтвердження.`,
          `Stel een gestructureerde beoordeling en wijzigingsbeschrijving op voor samenvoegingsverzoek #${samenvoegingNummer} in ${repo}.`,
        ),
      });
    }
    if (mislukteControles.length > 0 && repo) {
      lijst.push({
        label: tr('Пояснити причину збою перевірок', 'Oorzaak van mislukte controles verklaren'),
        tekst: tr(
          `Перевір журнали збійних перевірок (${mislukteControles.join(', ')}) у сховищі ${repo}, поясни точну причину помилки та запропонуй мінімальне безпечне виправлення у робочій гілці.`,
          `Onderzoek de logboeken van de mislukte controles (${mislukteControles.join(', ')}) in ${repo}, verklaar de oorzaak en stel een gerichte oplossing in een werktak voor.`,
        ),
      });
    }
    if (zaakNummer && repo) {
      lijst.push({
        label: tr('Розбити задачу на кроки виконання', 'Vraagstuk opdelen in stappen'),
        tekst: tr(
          `Прочитай задачу #${zaakNummer} у сховищі ${repo}, визнач зачеплені модулі й розбий реалізацію на чіткі послідовні інженерні кроки з перевірками.`,
          `Lees vraagstuk #${zaakNummer} in ${repo}, bepaal de betrokken onderdelen en deel de uitvoering op in heldere technische stappen met controles.`,
        ),
      });
    }
    if (repo) {
      lijst.push({
        label: tr('Підготувати примітки до випуску', 'Uitgavenotities voorbereiden'),
        tekst: tr(
          `Збери останні фіксації змін та випуски сховища ${repo} і підготуй чисту двомовну чернетку приміток до наступного випуску.`,
          `Verzamel de recente vastleggingen en uitgaven van ${repo} en stel een tweetalig concept van de uitgavenotities op.`,
        ),
      });
    }
    return lijst;
  }, [repo, samenvoegingNummer, zaakNummer, mislukteControles, tr]);

  const verstuurChat = async (invoerTekst?: string) => {
    const tekst = (invoerTekst ?? vraag).trim();
    if (!tekst || chatBezig || !aiStand.kanChatten) return;
    await synchroniseerContext();
    const volgende: ChatBericht[] = [...berichten, { rol: 'user', tekst }];
    setBerichten(volgende);
    if (!invoerTekst) setVraag('');
    setChatBezig(true);
    setChatFout('');
    setChatOk('');
    setStappen([]);
    const ctrl = new AbortController();
    afbreker.current = ctrl;
    try {
      const res = await api.post(
        '/api/owner/ai/werkruimte/chat',
        {
          ...aiBasisLichaam(),
          model: model || aiStand.model,
          contextSleutels: ['github-actieve-werkruimte'],
          metGeheugen: true,
          messages: volgende.map((b) => ({ role: b.rol, content: b.tekst })),
        },
        { signal: ctrl.signal },
      );
      setBerichten([
        ...volgende,
        { rol: 'assistant', tekst: String(res.data?.reply ?? ''), onvolledig: res.data?.truncated === true },
      ]);
      setStappen((res.data?.steps ?? []) as ChatStap[]);
    } catch (e) {
      if (isAfgebroken(e)) {
        setChatOk(tr('Запит зупинено користувачем.', 'Verzoek afgebroken door de gebruiker.'));
      } else {
        setChatFout(werkruimteFout(e, tr, model || aiStand.model));
      }
    } finally {
      setChatBezig(false);
    }
  };

  const maakMailConcept = async () => {
    if (!repo) return;
    setMailBezig(true);
    setMailMelding(null);
    try {
      const uit = await ghPost<{ draftId: string; mailHref: string }>('mail/draft', {
        repo,
        to: mailAan.trim(),
        subject: mailOnderwerp.trim(),
        body: mailInhoud.trim(),
        number: actieveNummer ?? 0,
        doelSoort: samenvoegingNummer ? 'pull' : zaakNummer ? 'issue' : 'release',
      });
      setMailInhoud('');
      setMailMelding({
        soort: 'ok',
        tekst: tr(
          'Чернетку листа збережено у Пошті (без автоматичного надсилання). Перевірте її перед відправленням.',
          'Conceptbrief opgeslagen in E-mail (zonder automatische verzending). Controleer het concept vóór verzenden.',
        ),
        href: uit.mailHref,
      });
    } catch (e) {
      setMailMelding({ soort: 'error', tekst: ghFoutTekst(e, tr) });
    } finally {
      setMailBezig(false);
    }
  };

  const planInAgenda = async () => {
    if (!repo || !agTitel.trim() || !agDatum) return;
    setAgBezig(true);
    setAgMelding(null);
    try {
      const tijdzone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Brussels';
      const iso = new Date(agDatum).toISOString();
      const uit = await ghPost<{ hergebruikt: boolean }>('agenda/plan', {
        repo,
        bronSoort: agSoort,
        number: actieveNummer ?? 0,
        titel: agTitel.trim(),
        vervaldatum: iso,
        tijdzone,
      });
      setAgMelding({
        soort: 'ok',
        tekst: uit.hergebruikt
          ? tr('Наявну подію в Календарі оновлено без створення дубліката.', 'Bestaande agendagebeurtenis bijgewerkt zonder duplicaat.')
          : tr('Подію додано до Календаря простору з посиланням на об’єкт GitHub.', 'Gebeurtenis toegevoegd aan de Agenda met verwijzing naar GitHub.'),
      });
      agendaVraag.herlaad();
    } catch (e) {
      setAgMelding({ soort: 'error', tekst: ghFoutTekst(e, tr) });
    } finally {
      setAgBezig(false);
    }
  };

  const verwijderAgendaItem = async (id: string) => {
    setAgBezig(true);
    setAgMelding(null);
    try {
      await ghPost('agenda/remove', { id });
      agendaVraag.herlaad();
    } catch (e) {
      setAgMelding({ soort: 'error', tekst: ghFoutTekst(e, tr) });
    } finally {
      setAgBezig(false);
    }
  };

  const synchroniseerMeldingen = async () => {
    setMeldBezig(true);
    setMeldStatus(null);
    try {
      const uit = await ghPost<{ ontvangen: number; opgeslagen: number; items: typeof meldItems }>('notifications/sync');
      setMeldItems(uit.items ?? []);
      setMeldStatus({
        soort: 'ok',
        tekst: tr(
          `Отримано сповіщень з GitHub: ${uit.ontvangen}; передано в Єдиний центр сповіщень: ${uit.opgeslagen}.`,
          `Meldingen van GitHub opgehaald: ${uit.ontvangen}; opgeslagen in het Meldingencentrum: ${uit.opgeslagen}.`,
        ),
      });
    } catch (e) {
      setMeldStatus({ soort: 'error', tekst: ghFoutTekst(e, tr) });
    } finally {
      setMeldBezig(false);
    }
  };

  const markeerMeldingGelezen = async (threadId: string) => {
    try {
      await ghPost('notifications/read', { threadId });
      setMeldItems((vorige) => vorige.map((m) => (m.threadId === threadId ? { ...m, unread: false } : m)));
    } catch (e) {
      setMeldStatus({ soort: 'error', tekst: ghFoutTekst(e, tr) });
    }
  };

  const registreerExterneMcp = async () => {
    if (!mcpAdres.trim()) return;
    setMcpBezig(true);
    setMcpMelding(null);
    try {
      const uit = await ghPost<{ verbindingId: string; getest: boolean; fout: string }>('connectors/mcp-register', {
        naam: mcpNaam.trim() || 'GitHub MCP',
        adres: mcpAdres.trim(),
      });
      setMcpMelding({
        soort: 'ok',
        tekst: uit.getest
          ? tr('Зовнішній сервер MCP зареєстровано й успішно перевірено в цьому просторі.', 'Externe MCP-server geregistreerd en succesvol getest in deze ruimte.')
          : tr(`Зовнішній сервер MCP додано (перевірка зв’язку потребує входу клієнта: ${uit.fout || 'очікує авторизації'}).`, `Externe MCP-server geregistreerd (verbindingstest wacht op aanmelding: ${uit.fout || 'wacht'}).`),
      });
      ketenVraag.herlaad();
    } catch (e) {
      setMcpMelding({ soort: 'error', tekst: ghFoutTekst(e, tr) });
    } finally {
      setMcpBezig(false);
    }
  };

  return (
    <section
      className="gh-card gh-ai-bruggen-balk"
      aria-label={tr('Штучний інтелект та інтегровані служби простору', 'AI-assistent en gekoppelde diensten van de ruimte')}
      data-gh-bruggen-open={uitgevouwen ? '1' : '0'}
    >
      <div className="gh-werkbalk">
        <div className="gh-werkbalk-groep">
          <Sparkles size={16} className="gh-ok" />
          <strong>{tr('Живий контекст ШІ та мости служб', 'Levende AI-context en dienstbruggen')}</strong>
          <span className="gh-chip">{contextSamenvatting}</span>
          {contextGesynchroniseerdOp > 0 ? (
            <span className="gh-sub">
              {syncBezig
                ? tr('синхронізація…', 'synchroniseren…')
                : tr('контекст оновлено', 'context bijgewerkt')}
            </span>
          ) : null}
        </div>

        <div className="gh-werkbalk-groep">
          {([
            ['ai', tr('Помічник ШІ', 'AI-assistent'), Bot],
            ['post', tr('Пошта', 'E-mail'), Mail],
            ['agenda', tr('Календар', 'Agenda'), CalendarDays],
            ['meldingen', tr('Сповіщення', 'Meldingen'), Bell],
            ['keten', tr('Пристрої й MCP', 'Apparaten & MCP'), Plug],
          ] as const).map(([id, naam, Icoon]) => (
            <button
              key={id}
              type="button"
              className={`gh-btn${uitgevouwen && brugTab === id ? ' gh-primary' : ''}`}
              onClick={() => {
                if (uitgevouwen && brugTab === id) {
                  setUitgevouwen(false);
                } else {
                  setBrugTab(id);
                  setUitgevouwen(true);
                }
              }}
            >
              <Icoon size={14} />
              <span>{naam}</span>
            </button>
          ))}
          <button
            type="button"
            className="gh-icon"
            onClick={() => setUitgevouwen((v) => !v)}
            aria-expanded={uitgevouwen}
            aria-label={uitgevouwen ? tr('Згорнути панель інтеграцій', 'Integratiepaneel inklappen') : tr('Розгорнути панель інтеграцій', 'Integratiepaneel uitklappen')}
          >
            {uitgevouwen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      {uitgevouwen ? (
        <div className="gh-bruggen-inhoud">
          {/* ==================== ВКЛАДКА 1: КОНТЕКСТНИЙ ПОМІЧНИК ШІ ==================== */}
          {brugTab === 'ai' ? (
            <div className="gh-form">
              <div className="gh-subkaart">
                <div className="gh-detail-head">
                  <div>
                    <strong><ShieldCheck size={14} className="gh-ok" /> {tr('Активний об’єкт у пам’яті ШІ простору', 'Actief object in het AI-geheugen van deze ruimte')}</strong>
                    <p className="gh-sub">
                      {tr(
                        'Помічник бачить поточне сховище, гілку, відкритий файл, задачу чи запит на злиття в межах дозволів цього простору. Захищені гілки ніколи не змінюються напряму, а будь-яке створення чи злиття потребує вашого явного підтвердження.',
                        'De assistent ziet de actieve opslagplaats, tak, het bestand, vraagstuk of samenvoegingsverzoek binnen de rechten van deze ruimte. Beschermde takken worden nooit rechtstreeks gewijzigd.',
                      )}
                    </p>
                  </div>
                  <button type="button" className="gh-btn" disabled={syncBezig} onClick={() => void synchroniseerContext()}>
                    {syncBezig ? <Loader2 size={14} className="gh-spin" /> : <RefreshCw size={14} />}
                    {tr('Оновити контекст', 'Context verversen')}
                  </button>
                </div>

                {snelleOpdrachten.length > 0 ? (
                  <div className="gh-actions">
                    {snelleOpdrachten.map((op) => (
                      <button
                        key={op.label}
                        type="button"
                        className="gh-btn"
                        disabled={chatBezig}
                        onClick={() => {
                          if (aiStand.kanChatten) void verstuurChat(op.tekst);
                          else setVraag(op.tekst);
                        }}
                      >
                        <Sparkles size={13} />
                        {op.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {!aiGeladen ? (
                <GhBezig tr={tr} tekst={tr('Перевірка доступних моделей ШІ на сервері…', 'Beschikbare AI-modellen controleren…')} />
              ) : !aiStand.kanChatten ? (
                <div className="gh-subkaart">
                  <p className="gh-sub">
                    {!aiFeiten.recht
                      ? tr('Для вбудованої розмови з моделлю потрібне повноваження «API-платформа», яке надається адміністратором.', 'Voor de ingebouwde chat is het recht «API-platform» vereist.')
                      : !aiFeiten.sleutel
                        ? tr('Додайте власний ключ постачальника моделі у Сховище ключів, щоб вести діалог просто тут, або скористайтеся підключеним зовнішнім клієнтом ШІ через шлюз з’єднувачів (контекст уже синхронізовано).', 'Voeg uw eigen modelsleutel toe in de Sleutelkluis om hier te chatten, of gebruik een gekoppelde AI-client via de connector-gateway (de context staat al klaar).')
                        : tr('На сервері ще не налаштовано модель для бесіди.', 'Er is nog geen gespreksmodel ingesteld op de server.')}
                  </p>
                  <div className="gh-actions">
                    <a className="gh-btn gh-primary" href={canonicalNavigationUrl('api', 'vault', taal)}>
                      <KeyRound size={14} /> {tr('Відкрити Сховище ключів', 'Sleutelkluis openen')}
                    </a>
                    <a className="gh-btn" href={canonicalNavigationUrl('ai', 'workspace', taal)}>
                      <Bot size={14} /> {tr('Відкрити повний простір ШІ', 'Volledige AI-werkruimte')}
                    </a>
                  </div>
                </div>
              ) : (
                <>
                  {aiFeiten.modellen.length > 1 ? (
                    <label className="gh-veld-inline">
                      <span>{tr('Модель ШІ:', 'AI-model:')}</span>
                      <select name="gh_githubai_model_1" value={model} onChange={(e) => setModel(e.target.value)}>
                        {aiFeiten.modellen.map((m) => (
                          <option key={m.id} value={m.id}>{m.id}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}

                  {berichten.length > 0 ? (
                    <ul className="gh-reactie-lijst">
                      {berichten.map((b, i) => (
                        <li key={i} className="gh-reactie">
                          <header>
                            <strong>{b.rol === 'user' ? tr('Ви', 'U') : tr('Помічник ШІ', 'AI-assistent')}</strong>
                            {b.onvolledig ? <span className="gh-chip gh-chip-warn">{tr('скорочено', 'ingekort')}</span> : null}
                          </header>
                          <pre className="gh-readme">{b.tekst}</pre>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {stappen.length > 0 ? (
                    <div className="gh-facts">
                      <Wrench size={13} />
                      <span>{tr('Виконані інструменти:', 'Gebruikte hulpmiddelen:')}</span>
                      {stappen.map((st, idx) => (
                        <code key={`${st.tool}-${idx}`} className={`gh-chip${st.isError ? ' gh-chip-warn' : ''}`}>
                          {st.tool}
                        </code>
                      ))}
                    </div>
                  ) : null}

                  {chatFout ? <GhMelding soort="error">{chatFout}</GhMelding> : null}
                  {chatOk ? <GhMelding soort="ok">{chatOk}</GhMelding> : null}

                  <div className="gh-veld-rij">
                    <textarea name='gh_githubai_vraag_2'
                      rows={2}
                      value={vraag}
                      onChange={(e) => setVraag(e.target.value)}
                      placeholder={tr('Поставте запитання щодо відкритого сховища, запиту на злиття, задачі чи журналу перевірок…', 'Stel een vraag over de geopende opslagplaats, samenvoeging, het vraagstuk of de controles…')}
                      aria-label={tr('Запит до помічника ШІ', 'Vraag aan AI-assistent')}
                    />
                  </div>
                  <div className="gh-actions">
                    <button
                      type="button"
                      className="gh-btn gh-primary"
                      disabled={chatBezig || !vraag.trim()}
                      onClick={() => void verstuurChat()}
                    >
                      {chatBezig ? <Loader2 size={14} className="gh-spin" /> : <Send size={14} />}
                      {tr('Надіслати помічнику ШІ', 'Verzenden naar AI-assistent')}
                    </button>
                    {chatBezig ? (
                      <button type="button" className="gh-btn" onClick={() => afbreker.current?.abort()}>
                        <Square size={13} /> {tr('Зупинити', 'Stoppen')}
                      </button>
                    ) : null}
                    <a className="gh-btn" href={canonicalNavigationUrl('ai', 'workspace', taal)}>
                      <ExternalLink size={13} /> {tr('Розгорнути у просторі ШІ', 'Openen in AI-werkruimte')}
                    </a>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {/* ==================== ВКЛАДКА 2: МІСТ ІЗ ПОШТОЮ ==================== */}
          {brugTab === 'post' ? (
            <div className="gh-grid">
              <div className="gh-subkaart">
                <header className="gh-detail-head">
                  <h4><Mail size={15} /> {tr('Пов’язані листи та сповіщення у Пошті', 'Gerelateerde e-mailberichten')}</h4>
                  <button type="button" className="gh-btn" onClick={mailVraag.herlaad}>
                    <RefreshCw size={13} /> {tr('Оновити', 'Vernieuwen')}
                  </button>
                </header>
                {!repo ? (
                  <p className="gh-sub">{tr('Оберіть сховище, щоб знайти пов’язані поштові сповіщення.', 'Kies een opslagplaats om gerelateerde berichten te zoeken.')}</p>
                ) : mailVraag.laden ? (
                  <GhBezig tr={tr} />
                ) : mailVraag.fout ? (
                  <GhMelding soort="error">{mailVraag.fout}</GhMelding>
                ) : mailVraag.data && !mailVraag.data.beschikbaar ? (
                  <p className="gh-sub">
                    {tr('Пошта у поточному просторі вимкнена або не підключена — особисті листи залишаються повністю ізольованими.', 'E-mail staat uit of is niet gekoppeld in deze ruimte — persoonlijke post blijft afgeschermd.')}
                  </p>
                ) : (mailVraag.data?.berichten ?? []).length === 0 ? (
                  <p className="gh-sub">{tr(`Поштових сповіщень для ${repo} у цьому просторі не знайдено.`, `Geen e-mailmeldingen voor ${repo} gevonden in deze ruimte.`)}</p>
                ) : (
                  <ul className="gh-list">
                    {(mailVraag.data?.berichten ?? []).map((b) => (
                      <li key={`${b.accountId}-${b.messageId}`} className="gh-item">
                        <span className="gh-item-main">
                          <strong>{b.onderwerp}</strong>
                          <span className="gh-sub">
                            {b.van} · <span className="gh-chip">{b.soort}</span> · {ghGeleden(b.datum, tr)}
                          </span>
                        </span>
                        <a className="gh-btn" href={b.mailHref}>
                          <ExternalLink size={13} /> {tr('У Пошту', 'Naar E-mail')}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="gh-subkaart gh-form">
                <h4><MessageSquarePlus size={15} /> {tr('Підготувати чернетку листа щодо розробки', 'Conceptbrief opstellen over ontwikkeling')}</h4>
                <p className="gh-sub">
                  {tr('Лист ніколи не надсилається автоматично — створюється лише чернетка у вашій Пошті для особистої перевірки.', 'Er wordt nooit automatisch gemaild — uitsluitend een concept in uw E-mail aangemaakt ter controle.')}
                </p>
                {mailMelding ? (
                  <GhMelding soort={mailMelding.soort}>
                    {mailMelding.tekst}{' '}
                    {mailMelding.href ? (
                      <a href={mailMelding.href}><strong>{tr('Відкрити чернетки →', 'Concepten openen →')}</strong></a>
                    ) : null}
                  </GhMelding>
                ) : null}
                <input name='gh_githubai_mailAan_3'
                  value={mailAan}
                  onChange={(e) => setMailAan(e.target.value)}
                  placeholder={tr('Отримувач (електронна адреса, необов’язково для чернетки)', 'Ontvanger (e-mailadres, optioneel voor concept)')}
                  aria-label={tr('Отримувач листа', 'Ontvanger')}
                />
                <input name='gh_githubai_mailOnderwerp_4'
                  value={mailOnderwerp}
                  onChange={(e) => setMailOnderwerp(e.target.value)}
                  placeholder={tr('Тема листа', 'Onderwerp')}
                  aria-label={tr('Тема листа', 'Onderwerp')}
                />
                <textarea name='gh_githubai_mailInhoud_5'
                  rows={3}
                  value={mailInhoud}
                  onChange={(e) => setMailInhoud(e.target.value)}
                  placeholder={tr('Підсумок змін, випуску або питання для узгодження…', 'Samenvatting van de wijzigingen, uitgave of afstemming…')}
                  aria-label={tr('Текст чернетки листа', 'Inhoud van conceptbrief')}
                />
                <div className="gh-actions">
                  <button
                    type="button"
                    className="gh-btn gh-primary"
                    disabled={mailBezig || !repo || !mailOnderwerp.trim()}
                    onClick={() => void maakMailConcept()}
                  >
                    {mailBezig ? <Loader2 size={14} className="gh-spin" /> : <Mail size={14} />}
                    {tr('Зберегти як чернетку в Пошті', 'Opslaan als concept in E-mail')}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* ==================== ВКЛАДКА 3: МІСТ ІЗ КАЛЕНДАРЕМ ==================== */}
          {brugTab === 'agenda' ? (
            <div className="gh-grid">
              <div className="gh-subkaart gh-form">
                <h4><CalendarDays size={15} /> {tr('Запланувати строк або нагадування у Календар', 'Vervaldatum of herinnering plannen in Agenda')}</h4>
                {agMelding ? <GhMelding soort={agMelding.soort}>{agMelding.tekst}</GhMelding> : null}
                <div className="gh-vergelijk-kop">
                  <label className="gh-veld-inline">
                    <span>{tr('Вид події:', 'Soort:')}</span>
                    <select name="gh_githubai_agSoort_6" value={agSoort} onChange={(e) => setAgSoort(e.target.value as typeof agSoort)}>
                      <option value="pull">{tr('Перегляд запиту на злиття', 'Beoordeling van samenvoeging')}</option>
                      <option value="issue">{tr('Строк виконання задачі', 'Vervaldatum van vraagstuk')}</option>
                      <option value="milestone">{tr('Контрольний етап проєкту', 'Projectmijlpaal')}</option>
                      <option value="release">{tr('Запланований випуск версії', 'Geplande versie-uitgave')}</option>
                    </select>
                  </label>
                  <label className="gh-veld-inline">
                    <span>{tr('Дата і час:', 'Datum en tijd:')}</span>
                    <input name="gh_githubai_agDatum_7" type="datetime-local" value={agDatum} onChange={(e) => setAgDatum(e.target.value)} />
                  </label>
                </div>
                <input name='gh_githubai_agTitel_8'
                  value={agTitel}
                  onChange={(e) => setAgTitel(e.target.value)}
                  placeholder={tr('Назва події в Календарі', 'Titel van de agendagebeurtenis')}
                  aria-label={tr('Назва події в Календарі', 'Titel van de agendagebeurtenis')}
                />
                <div className="gh-actions">
                  <button
                    type="button"
                    className="gh-btn gh-primary"
                    disabled={agBezig || !repo || !agTitel.trim() || !agDatum}
                    onClick={() => void planInAgenda()}
                  >
                    {agBezig ? <Loader2 size={14} className="gh-spin" /> : <Plus size={14} />}
                    {tr('Додати або оновити в Календарі', 'Toevoegen of bijwerken in Agenda')}
                  </button>
                  <a className="gh-btn" href={canonicalNavigationUrl('hub', 'agenda', taal)}>
                    <ExternalLink size={13} /> {tr('Відкрити Календар', 'Agenda openen')}
                  </a>
                </div>
              </div>

              <div className="gh-subkaart">
                <header className="gh-detail-head">
                  <h4>{tr('Заплановані події розробки', 'Geplande ontwikkelgebeurtenissen')}</h4>
                  <button type="button" className="gh-btn" onClick={agendaVraag.herlaad}>
                    <RefreshCw size={13} /> {tr('Оновити', 'Vernieuwen')}
                  </button>
                </header>
                {agendaVraag.laden ? (
                  <GhBezig tr={tr} />
                ) : (agendaVraag.data?.items ?? []).length === 0 ? (
                  <p className="gh-sub">{tr('Пов’язаних календарних подій ще немає.', 'Nog geen gekoppelde agendagebeurtenissen.')}</p>
                ) : (
                  <ul className="gh-list">
                    {(agendaVraag.data?.items ?? []).map((it) => (
                      <li key={it.id} className="gh-item">
                        <span className="gh-item-main">
                          <strong>{it.titel}</strong>
                          <span className="gh-sub">
                            {it.fullName}{it.nummer ? ` #${it.nummer}` : ''} · {new Date(it.vervaldatum).toLocaleString()} ({it.tijdzone}) · <span className="gh-chip">{it.eventBron}</span>
                          </span>
                        </span>
                        <div className="gh-actions">
                          {it.doelUrl ? (
                            <a className="gh-btn" href={it.doelUrl}>
                              {tr('Відкрити', 'Openen')}
                            </a>
                          ) : null}
                          <button
                            type="button"
                            className="gh-icon"
                            disabled={agBezig}
                            onClick={() => void verwijderAgendaItem(it.id)}
                            aria-label={tr('Вилучити подію', 'Gebeurtenis verwijderen')}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}

          {/* ==================== ВКЛАДКА 4: ЄДИНИЙ ЦЕНТР СПОВІЩЕНЬ ==================== */}
          {brugTab === 'meldingen' ? (
            <div className="gh-subkaart">
              <header className="gh-detail-head">
                <div>
                  <h4><Bell size={15} /> {tr('Синхронізація сповіщень GitHub із Єдиним центром сповіщень', 'Synchronisatie van GitHub-meldingen met het Meldingencentrum')}</h4>
                  <p className="gh-sub">
                    {tr(
                      'Запити на перегляд коду, згадки, збої перевірок та нові випуски передаються до центрального сповіщувача простору без дублікатів із прямими переходами на потрібний об’єкт.',
                      'Beoordelingsverzoeken, vermeldingen, mislukte controles en uitgaven worden zonder duplicaten doorgezet naar het centrale Meldingencentrum.',
                    )}
                  </p>
                </div>
                <button type="button" className="gh-btn gh-primary" disabled={meldBezig} onClick={() => void synchroniseerMeldingen()}>
                  {meldBezig ? <Loader2 size={14} className="gh-spin" /> : <RefreshCw size={14} />}
                  {tr('Синхронізувати сповіщення зараз', 'Meldingen nu synchroniseren')}
                </button>
              </header>

              {meldStatus ? <GhMelding soort={meldStatus.soort}>{meldStatus.tekst}</GhMelding> : null}

              {meldItems.length > 0 ? (
                <ul className="gh-list">
                  {meldItems.map((m) => (
                    <li key={m.threadId} className="gh-item">
                      <span className="gh-item-main">
                        <strong>
                          {m.unread ? '● ' : ''}[{m.repo}] {m.titel}
                        </strong>
                        <span className="gh-sub">
                          {m.soort} · {m.reden} · {ghGeleden(m.updatedAt, tr)}
                        </span>
                      </span>
                      <div className="gh-actions">
                        {m.repo && onNavigeer ? (
                          <button
                            type="button"
                            className="gh-btn"
                            onClick={() =>
                              onNavigeer(
                                m.soort === 'PullRequest' ? 'pulls' : m.soort === 'Release' ? 'releases' : m.soort === 'CheckSuite' ? 'actions' : 'issues',
                                { repo: m.repo, nr: m.nummer ?? undefined },
                              )
                            }
                          >
                            {tr('Перейти в просторі', 'Openen in werkruimte')}
                          </button>
                        ) : null}
                        {m.unread ? (
                          <button type="button" className="gh-btn" onClick={() => void markeerMeldingGelezen(m.threadId)}>
                            <Check size={13} /> {tr('Прочитано', 'Gelezen')}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gh-sub">
                  {tr('Натисніть «Синхронізувати сповіщення зараз», щоб завантажити свіжі події з офіційної черги GitHub.', 'Klik op «Meldingen nu synchroniseren» om actuele meldingen van GitHub op te halen.')}
                </p>
              )}
            </div>
          ) : null}

          {/* ==================== ВКЛАДКА 5: ЛАНЦЮЖОК З'ЄДНУВАЧІВ, ПРИСТРОЇ ТА MCP ==================== */}
          {brugTab === 'keten' ? (
            <div className="gh-grid">
              <div className="gh-subkaart">
                <h4><Plug size={15} /> {tr('Узгоджений порядок каналів взаємодії з GitHub', 'Afgestemde volgorde van GitHub-verbindingskanalen')}</h4>
                {ketenVraag.laden ? (
                  <GhBezig tr={tr} />
                ) : (
                  <ol className="gh-list">
                    {(ketenVraag.data?.volgorde ?? []).map((st) => (
                      <li key={st.id} className="gh-item">
                        {st.actief ? <CheckCircle2 size={15} className="gh-ok" /> : <Plug size={15} className="gh-muted" />}
                        <span className="gh-item-main">
                          <strong>{st.stap}. {taal === 'uk' ? st.naamUk : st.naamNl}</strong>
                          <span className="gh-sub">{taal === 'uk' ? st.detailUk : st.detailNl}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                )}

                <div className="gh-koppel-blok gh-form">
                  <h4>{tr('Реєстрація зовнішнього сервера MCP GitHub', 'Externe GitHub-MCP-server registreren')}</h4>
                  {mcpMelding ? <GhMelding soort={mcpMelding.soort}>{mcpMelding.tekst}</GhMelding> : null}
                  <div className="gh-veld-rij">
                    <input name="gh_githubai_mcpNaam_9"
                      value={mcpNaam}
                      onChange={(e) => setMcpNaam(e.target.value)}
                      placeholder="GitHub MCP"
                      aria-label={tr('Назва з’єднання MCP', 'Naam van MCP-verbinding')}
                    />
                    <input name="gh_githubai_mcpAdres_10"
                      value={mcpAdres}
                      onChange={(e) => setMcpAdres(e.target.value)}
                      placeholder="https://api.githubcopilot.com/mcp/x/all"
                      spellCheck={false}
                      aria-label={tr('Адреса сервера MCP', 'MCP-serveradres')}
                    />
                  </div>
                  <div className="gh-actions">
                    <button type="button" className="gh-btn gh-primary" disabled={mcpBezig || !mcpAdres.trim()} onClick={() => void registreerExterneMcp()}>
                      {mcpBezig ? <Loader2 size={14} className="gh-spin" /> : <Plus size={14} />}
                      {tr('Додати й перевірити сервер MCP', 'MCP-server toevoegen en testen')}
                    </button>
                  </div>
                </div>
              </div>

              <div className="gh-subkaart">
                <h4><Laptop size={15} /> {tr('Підключені робочі пристрої простору', 'Verbonden werkapparaten in deze ruimte')}</h4>
                {apparatenVraag.laden ? (
                  <GhBezig tr={tr} />
                ) : (apparatenVraag.data?.apparaten ?? []).length === 0 ? (
                  <p className="gh-sub">
                    {tr('У цьому просторі ще немає підключених локальних комп’ютерів або серверів (agent.mjs). Кожна локальна дія вимагає дозволу на теку та підтвердження.', 'Nog geen lokale computers of servers (agent.mjs) gekoppeld in deze ruimte.')}
                  </p>
                ) : (
                  <ul className="gh-list">
                    {(apparatenVraag.data?.apparaten ?? []).map((ap) => (
                      <li key={ap.id} className="gh-item">
                        <Laptop size={15} className={ap.status === 'connected' ? 'gh-ok' : 'gh-muted'} />
                        <span className="gh-item-main">
                          <strong>{ap.naam} ({ap.platform || 'linux'})</strong>
                          <span className="gh-sub">
                            {ap.status === 'connected' ? tr('у мережі', 'verbonden') : tr('поза мережею', 'niet verbonden')}
                            {ap.toegestaneMappen.length > 0 ? ` · ${ap.toegestaneMappen.join(', ')}` : ''}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="gh-actions">
                  <a className="gh-btn" href={canonicalNavigationUrl('mcp', 'agents', taal)}>
                    <ExternalLink size={13} /> {tr('Керувати пристроями та з’єднувачами', 'Apparaten en verbindingen beheren')}
                  </a>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
