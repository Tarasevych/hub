// Macket van GET /api/owner/proactief/samenhang (alleen ontwikkeling en tests; valt weg uit de productiebouw). Exact de vorm uit
// shared/samenhang.ts en docs/proactieve-assistent/СУМІСНІСТЬ.uk.md. Verzonnen testgegevens, geen echte sleutels of adressen.
// Voorbeeld uit de opdracht (t529u): toestemming «Завжди» terwijl de sleutel op een vaste datum verloopt → melding; «Змінити тут»
// geeft de sleutel opnieuw uit zonder einde via de route van de sleutelpagina; daarna is het conflict weg.
import type { SamenhangItem, SamenhangPlek, SamenhangUit, Tweetalig } from '../../shared/samenhang';

export class SamenhangMacketFout extends Error { constructor(public code: string) { super(code); } }

const DAG = 86_400_000;

export function maakSamenhangMacket(start = Date.UTC(2026, 11, 10, 9, 0)) {
  const toestand = { sleutelTot: (start + 30 * DAG) as number | null, stapOpGedaan: false, aanroepen: [] as Array<{ route: string; lichaam: Record<string, unknown> }>, briefingInStilleUren: true, telegramGekoppeld: false };
  const datum = (ms: number) => { const d = new Date(ms); return String(d.getUTCDate()).padStart(2, '0') + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.' + d.getUTCFullYear(); };

  const items = (): SamenhangItem[] => {
    const sleutelConflict = toestand.sleutelTot !== null ? [{
      met: 'sleutel:voorbeeld-claude',
      beperkend: ['Ключ «Claude · ноутбук» діє до ' + datum(toestand.sleutelTot), 'Sleutel «Claude · laptop» geldig tot ' + datum(toestand.sleutelTot)] as Tweetalig,
      reden: ['Дозвіл «Завжди» не діятиме довше за ключ, яким ШІ входить: ' + datum(toestand.sleutelTot) + ' ключ закінчиться, і ШІ не зможе підключитися.',
        'Toestemming «Altijd» werkt niet langer dan de sleutel waarmee de AI inlogt: op ' + datum(toestand.sleutelTot) + ' verloopt de sleutel en kan de AI niet meer verbinden.'] as Tweetalig,
      deepLink: '/agents#tokens',
      terugPad: null,
      oplossingActie: {
        tekst: ['Перевипустити ключ безстроково', 'Sleutel opnieuw uitgeven zonder einde'] as Tweetalig,
        route: '/api/mcp/tokens/vernieuwen', lichaam: { id: 'voorbeeld-claude', minuten: null }, stapOp: true,
        gevolgen: {
          aan: [['Новий ключ «Claude · ноутбук» — безстроково', 'Nieuwe sleutel «Claude · laptop» — zonder einde'] as Tweetalig],
          uit: [['Старий ключ перестане діяти одразу: у ШІ треба вставити новий (його покажуть один раз)', 'De oude sleutel werkt meteen niet meer: zet de nieuwe in de AI (hij wordt één keer getoond)'] as Tweetalig],
        },
      },
    }] : [];
    return [
      { id: 'pai', naam: ['AI-асистент', 'AI-assistent'], plekken: ['proactief'], staat: 'aan', vereist: ['stop.ai'], conflicten: [], reden: null, instellenPad: null,
        voordelen: [['Сам помічає ціни, накладки й оголошення', 'Ziet zelf prijzen, overlappingen en advertenties']], nadelen: [['Читає дозволені скриньки й календарі', 'Leest de toegestane postbussen en agenda’s']], wieKan: 'gebruiker' },
      { id: 'stop.ai', naam: ['Доступ ШІ не зупинено («Стоп»)', 'AI-toegang niet gestopt («Stop»)'], plekken: ['proactief', 'toegang'], staat: 'aan', vereist: [], conflicten: [], reden: null, instellenPad: '/agents#toegang',
        voordelen: [], nadelen: [], wieKan: 'gebruiker' },
      { id: 'motor.regels', naam: ['Рушій «Правила»', 'Motor «Regels»'], plekken: ['proactief'], staat: 'aan', vereist: ['pai'], conflicten: [], reden: null, instellenPad: null,
        voordelen: [['Нічого не виходить за межі сервера', 'Niets verlaat de server']], nadelen: [['Розуміє лише прості шаблони', 'Begrijpt alleen eenvoudige patronen']], wieKan: 'gebruiker' },
      { id: 'motor.ollama', naam: ['Рушій «Ollama»', 'Motor «Ollama»'], plekken: ['proactief'], staat: 'onbeschikbaar', vereist: ['pai'], conflicten: [],
        reden: ['Власник сайту ще не дозволив спільному рушію Ollama працювати для асистента (функція «proactief» вимкнена).', 'De eigenaar van de site liet de gedeelde Ollama-motor nog niet voor de assistent werken (functie «proactief» uit).'],
        instellenPad: '/agents#technisch', voordelen: [['Розумніший аналіз, дані лишаються на вашому сервері', 'Slimmere analyse, gegevens blijven op uw server']], nadelen: [['Навантажує сервер; спільний денний ліміт з поштою', 'Belast de server; gedeelde daglimiet met mail']], wieKan: 'eigenaar' },
      { id: 'motor.extern', naam: ['Рушій «Зовнішній ШІ»', 'Motor «Externe AI»'], plekken: ['proactief'], staat: 'onbeschikbaar', vereist: ['pai'], conflicten: [],
        reden: ['У сейфі немає вашого ключа постачальника ШІ.', 'Er staat geen eigen sleutel van een AI-aanbieder in de kluis.'], instellenPad: '/vault?doel=openai',
        voordelen: [['Найточніший аналіз', 'De nauwkeurigste analyse']], nadelen: [['Текст листів іде до постачальника', 'Tekst van mails gaat naar de aanbieder'], ['Платите постачальнику за використання', 'U betaalt de aanbieder per gebruik']], wieKan: 'gebruiker' },
      { id: 'motor.chrome', naam: ['Локальний ШІ Chrome', 'Lokale AI van Chrome'], plekken: ['proactief'], staat: 'onbeschikbaar', vereist: [], conflicten: [],
        reden: ['Працює лише у відкритій вкладці на вашому ПК, а асистент перевіряє пошту у фоні на сервері кожні 15 хвилин.', 'Werkt alleen in een open tabblad op uw pc, terwijl de assistent op de server elke 15 minuten op de achtergrond kijkt.'],
        instellenPad: '/agents#extensie', voordelen: [['Нічого не виходить з ПК', 'Niets verlaat de pc']], nadelen: [['Для фонової перевірки не підходить', 'Niet bruikbaar voor controle op de achtergrond']], wieKan: 'gebruiker' },
      { id: 'bron.mail', naam: ['Пошта: Gmail · voorbeeld', 'Mail: Gmail · voorbeeld'], plekken: ['proactief'], staat: 'aan', vereist: ['pai'], conflicten: [], reden: null, instellenPad: '/mail?koppel=1',
        voordelen: [], nadelen: [], wieKan: 'gebruiker' },
      { id: 'regel.prijs-mail', naam: ['Ціни з листів', 'Prijzen uit mails'], plekken: ['proactief'], staat: 'aan', vereist: ['bron.mail', 'motor.regels'], conflicten: [], reden: null, instellenPad: null,
        voordelen: [], nadelen: [], wieKan: 'gebruiker' },
      { id: 'regel.advertenties', naam: ['Оголошення', 'Advertenties'], plekken: ['proactief'], staat: 'aan', vereist: ['bron.mail'], conflicten: [], reden: null, instellenPad: null,
        voordelen: [], nadelen: [], wieKan: 'gebruiker' },
      { id: 'recht.mail.verzenden', naam: ['Надсилати листи (через підтвердження)', 'Mails verzenden (via bevestiging)'], plekken: ['proactief', 'toegang'], staat: 'uit', vereist: ['bron.mail'], conflicten: [], reden: null, instellenPad: '/agents#toegang',
        voordelen: [['Відповіді й нагадування йдуть самі', 'Antwoorden en herinneringen gaan vanzelf']], nadelen: [['Лист від вашого імені; кожен проходить через «Підтвердження на сайті»', 'Mail op uw naam; elke mail gaat langs «Bevestigen op de site»']], wieKan: 'gebruiker' },
      { id: 'briefing', naam: ['Ранковий брифінг', 'Ochtendbriefing'], plekken: ['proactief', 'meldingen'], staat: 'aan', vereist: ['pai'],
        conflicten: toestand.briefingInStilleUren ? [{ met: 'meldingen.stille-uren', beperkend: ['Тихі години 22:00–08:00', 'Stille uren 22:00–08:00'], reden: ['Брифінг о 07:30 потрапляє в тихі години: сповіщення прийде лише о 08:00.', 'De briefing om 07:30 valt in de stille uren: de melding komt pas om 08:00.'], deepLink: '/instellingen#melding', terugPad: null, oplossingActie: null }] : [],
        reden: null, instellenPad: null, voordelen: [], nadelen: [], wieKan: 'gebruiker' },
      { id: 'kanaal.telegram', naam: ['Брифінг у Telegram', 'Briefing in Telegram'], plekken: ['proactief', 'meldingen'], staat: toestand.telegramGekoppeld ? 'aan' : 'onbeschikbaar', vereist: ['briefing'], conflicten: [],
        reden: toestand.telegramGekoppeld ? null : ['Немає прив’язаного Telegram із правом «Сповіщення».', 'Geen gekoppelde Telegram met het recht «Meldingen».'], instellenPad: '/instellingen#aanmeldmethoden-telegram',
        voordelen: [['Брифінг приходить у телефон навіть без сайту', 'De briefing komt op de telefoon, ook zonder de site']], nadelen: [['Telegram бачить текст брифінгу', 'Telegram ziet de tekst van de briefing']], wieKan: 'gebruiker' },
      { id: 'toegang.altijd', naam: ['Дозвіл «Завжди» для Claude', 'Toestemming «Altijd» voor Claude'], plekken: ['toegang', 'sleutels', 'mcp'], staat: toestand.sleutelTot === null ? 'aan' : 'deels', vereist: [], conflicten: sleutelConflict,
        reden: toestand.sleutelTot === null ? null : ['Обмежено строком ключа', 'Begrensd door de looptijd van de sleutel'], instellenPad: '/agents#toegang', voordelen: [], nadelen: [], wieKan: 'gebruiker' },
    ];
  };

  const haal = async (plek: SamenhangPlek): Promise<SamenhangUit> => ({ items: items().filter((i) => i.plekken.includes(plek)), gemetenOp: start });
  const actie = async (route: string, lichaam: Record<string, unknown>): Promise<unknown> => {
    if (route !== '/api/mcp/tokens/vernieuwen') throw new SamenhangMacketFout('GEEN_ROUTE');
    if (!toestand.stapOpGedaan) throw new SamenhangMacketFout('STEP_UP_STRONG_REQUIRED');
    toestand.aanroepen.push({ route, lichaam });
    toestand.sleutelTot = lichaam.minuten === null ? null : start + Number(lichaam.minuten) * 60_000;
    return { ok: true, token: { id: 'voorbeeld-claude-2', expiresAt: toestand.sleutelTot } };
  };
  return { haal, actie, toestand, bevestigStapOp: () => { toestand.stapOpGedaan = true; } };
}
