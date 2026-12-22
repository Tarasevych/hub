// Gedeelde hulpfuncties, netwerkaanroepen, foutvertalingen en vensterbouwstenen voor de GitHub-werkruimte.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MessageSquarePlus, X } from 'lucide-react';
import { api, ApiError } from '../platform/client';
import { ecosystemTabContext } from '../tab-context';
import { GITHUB_OAUTH_FOUTEN } from '../../shared/github-koppeling';
import {
  ghWerkstroomEventLabel,
  ghWerkstroomNaam,
  ghWerkstroomStaatLabel,
  ghWerkstroomUitkomstLabel,
  ontleedDiffPatch,
  type DiffRegel,
  type GithubInlineReactie,
} from '../../shared/github-werkruimte';
export { ghWerkstroomEventLabel, ghWerkstroomNaam, ghWerkstroomStaatLabel, ghWerkstroomUitkomstLabel };
import { ruimteFeitenUit, ruimteGeslotenUit, type RuimteFeiten, type RuimteGesloten } from '../../shared/ruimte-weergave';
import { useIsMaquette } from '../thema/gebruikThema';
import './github-brontekst-maquette.css';

export type Tr = (uk: string, nl: string) => string;

export type GhRepoSamenvatting = {
  fullName: string;
  name: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  openIssues: number;
  private: boolean;
  archived: boolean;
  pushedAt: string;
  url: string;
  defaultBranch: string;
  fork: boolean;
  topics?: string[];
  homepage?: string;
  permissions?: Record<string, boolean>;
};

export type GhZaakRij = {
  number: number;
  title: string;
  state: string;
  isPull: boolean;
  draft: boolean;
  author: string;
  comments: number;
  labels: { name: string; color: string }[];
  updatedAt: string;
  url: string;
  body: string;
  assignees?: string[];
  milestone?: { number: number; title: string; dueOn: string } | null;
};

export const ghBasisCtx = () => ({
  service: 'github',
  tabContext: ecosystemTabContext(),
  sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
});

export async function ghPost<T = any>(pad: string, lichaam: Record<string, unknown> = {}): Promise<T> {
  const res = await api.post(`/api/owner/github/${pad}`, { ...ghBasisCtx(), ...lichaam });
  return res.data as T;
}

export const ghFoutCode = (e: unknown): string =>
  e instanceof ApiError ? String(e.response?.data?.error || e.message) : String((e as Error)?.message || '');

const EXTRA_FOUTEN: Record<string, [string, string]> = {
  GITHUB_TOKEN_MISSING: [
    'GitHub ще не підключено. Натисніть «Підключити GitHub в 1 натиск» або відкрийте Сховище ключів.',
    'GitHub is nog niet gekoppeld. Klik op «GitHub in 1 klik koppelen» of open de Sleutelkluis.',
  ],
  GITHUB_TOKEN_INVALID: [
    'GitHub відхилив ключ доступу (недійсний або прострочений). Перепідключіть обліковий запис.',
    'GitHub weigerde de toegangssleutel (ongeldig of verlopen). Koppel het account opnieuw.',
  ],
  GITHUB_FORBIDDEN: [
    'Поточний доступ не має достатніх прав для виконання цієї дії на GitHub.',
    'De huidige koppeling heeft onvoldoende rechten voor deze handeling op GitHub.',
  ],
  GITHUB_RATE_LIMITED: [
    'Тимчасово вичерпано ліміт запитів до GitHub. Спробуйте за кілька хвилин.',
    'De aanvraaglimiet van GitHub is tijdelijk bereikt. Probeer het over enkele minuten opnieuw.',
  ],
  GITHUB_NOT_FOUND: [
    'Сховище, гілку або ресурс не знайдено чи немає доступу.',
    'Opslagplaats, tak of onderdeel niet gevonden of geen toegang.',
  ],
  GITHUB_UNREACHABLE: [
    'Служба GitHub тимчасово недоступна. Спробуйте ще раз.',
    'GitHub is tijdelijk niet bereikbaar. Probeer het opnieuw.',
  ],
  GITHUB_PROJECTS_SCOPE: [
    'Для перегляду проєктів потрібен дозвіл «read:project».',
    'Voor projecten is het recht «read:project» vereist.',
  ],
  GITHUB_TITLE_INVALID: [
    'Заголовок надто короткий (щонайменше 3 символи).',
    'De titel is te kort (minimaal 3 tekens).',
  ],
  GITHUB_BODY_INVALID: [
    'Текст повідомлення або опису не може бути порожнім.',
    'De tekst of beschrijving mag niet leeg zijn.',
  ],
  GITHUB_QUERY_INVALID: [
    'Пошуковий запит занадто короткий.',
    'De zoekopdracht is te kort.',
  ],
  // SEC-002 (integraties-10): een opgegeven maar ongeldige tak valt niet meer stil terug op main.
  GITHUB_TAK_ONGELDIG: [
    'Назва гілки неприпустима (наприклад, починається з «-» або містить пробіли). Нічого не запущено — виправте назву гілки або залиште поле порожнім для main.',
    'De naam van de tak is ongeldig (bijvoorbeeld begint met «-» of bevat spaties). Er is niets gestart — verbeter de naam of laat het veld leeg voor main.',
  ],
  GITHUB_REPO_INVALID: [
    'Неправильний формат назви сховища (очікується власник/назва).',
    'Ongeldige naam van de opslagplaats (verwacht eigenaar/naam).',
  ],
  GITHUB_REPO_NAAM_ONGELDIG: [
    'Вкажіть коректну назву нового сховища (латинські літери, цифри, дефіс або крапка).',
    'Geef een geldige naam voor de nieuwe opslagplaats op (letters, cijfers, koppelteken of punt).',
  ],
  GITHUB_BRANCH_INVALID: [
    'Некоректна назва гілки або обидві гілки однакові.',
    'Ongeldige taknaam of beide takken zijn gelijk.',
  ],
  GITHUB_BRANCH_EXISTS: [
    'Гілка з такою назвою вже існує в цьому сховищі.',
    'Er bestaat al een tak met deze naam in deze opslagplaats.',
  ],
  GITHUB_TAK_BESTAAT_AL: [
    'Гілка з такою назвою вже існує в цьому сховищі.',
    'Er bestaat al een tak met deze naam in deze opslagplaats.',
  ],
  GITHUB_NIEUWE_TAK_ONGELDIG: [
    'Вкажіть коректну назву нової робочої гілки.',
    'Geef een geldige naam voor de nieuwe werktak op.',
  ],
  GITHUB_STANDAARD_TAK_BESCHERMD: [
    'Типову гілку сховища видаляти заборонено.',
    'De standaardtak van de opslagplaats mag niet worden verwijderd.',
  ],
  GITHUB_BESCHERMDE_TAK_VERBODEN: [
    'Прямий запис у захищену гілку заборонено правилами безпеки. Оберіть створення нової робочої гілки та запиту на злиття.',
    'Rechtstreeks schrijven naar een beschermde tak is uitgesloten. Kies een nieuwe werktak met een samenvoegingsverzoek.',
  ],
  GITHUB_WERKSTROOM_PAD_BESCHERMD: [
    'Файли конвеєрів у .github/workflows захищені від автоматичної зміни без окремого дозволу workflows.',
    'Werkstroombestanden onder .github/workflows zijn beschermd tegen automatische wijziging.',
  ],
  GITHUB_DOELPAD_BESTAAT_AL: [
    'Файл за вказаним новим шляхом уже існує у цій гілці.',
    'Er bestaat al een bestand op het gekozen nieuwe pad in deze tak.',
  ],
  GITHUB_REPO_NIET_IN_LIJST: [
    'Це сховище не входить до білого списку дозволених сховищ поточного простору.',
    'Deze opslagplaats staat niet op de lijst van toegestane opslagplaatsen voor deze ruimte.',
  ],
  GITHUB_PAD_ONGELDIG: [
    'Некоректний відносний шлях до файла.',
    'Ongeldig relatief bestandspad.',
  ],
  GITHUB_GEEN_BESTAND: [
    'Вибраний об’єкт є текою, а не текстовим файлом.',
    'Het gekozen pad is een map en geen bestand.',
  ],
  GITHUB_INHOUD_ONGELDIG: [
    'Вміст файла перевищує дозволений обсяг (512 КБ) або пошкоджений.',
    'De bestandsinhoud overschrijdt de limiet (512 KB) of is ongeldig.',
  ],
  GITHUB_COMMIT_BERICHT_ONGELDIG: [
    'Вкажіть змістовне повідомлення фіксації змін (щонайменше 2 символи).',
    'Geef een duidelijke vastleggingsboodschap op (minimaal 2 tekens).',
  ],
  GITHUB_SHA_ONTBREEKT: [
    'Відсутній відбиток версії файла або фіксації змін. Оновіть дані.',
    'De versie-afdruk (SHA) ontbreekt. Vernieuw eerst de weergave.',
  ],
  GITHUB_BESTAND_SHA_ONTBREEKT: [
    'Не вдалося прочитати відбиток поточної версії файла. Оновіть дерево коду.',
    'De afdruk van het huidige bestand ontbreekt. Vernieuw eerst de codeboom.',
  ],
  GITHUB_COMMIT_SHA_ONTBREEKT: [
    'Не вдалося визначити базову фіксацію гілки.',
    'De basisvastlegging van de tak kon niet worden bepaald.',
  ],
  GITHUB_ISSUE_INVALID: [
    'Некоректний номер задачі або запиту на злиття.',
    'Ongeldig nummer van het vraagstuk of samenvoegingsverzoek.',
  ],
  GITHUB_PR_ONGELDIG: [
    'Некоректні параметри запиту на злиття.',
    'Ongeldige gegevens van het samenvoegingsverzoek.',
  ],
  GITHUB_PR_NIET_GEVONDEN: [
    'Запит на злиття не знайдено у цьому сховищі.',
    'Het samenvoegingsverzoek is niet gevonden in deze opslagplaats.',
  ],
  GITHUB_LEGE_WIJZIGING: [
    'Не вказано жодного поля для оновлення.',
    'Er zijn geen wijzigingen opgegeven om op te slaan.',
  ],
  GITHUB_BEOORDELAARS_LEEG: [
    'Вкажіть щонайменше одного рецензента (логін на GitHub).',
    'Kies minimaal één beoordelaar (GitHub-gebruikersnaam).',
  ],
  GITHUB_INLINE_REACTIE_ONGELDIG: [
    'Вкажіть непорожній коментар і коректний рядок файла для рядкового зауваження.',
    'Geef een opmerking en een geldig regelnummer op voor de regelreactie.',
  ],
  GITHUB_AUTOMERGE_NIET_INGESCHAKELD: [
    'У налаштуваннях цього сховища на GitHub вимкнено можливість автоматичного злиття (Allow auto-merge).',
    'Automatisch samenvoegen (Allow auto-merge) staat uit in de instellingen van deze opslagplaats op GitHub.',
  ],
  GITHUB_BEVESTIGING_VEREIST: [
    'Для виконання цієї відповідальної дії потрібне явне підтвердження прапорцем.',
    'Voor deze handeling is een uitdrukkelijke bevestiging vereist.',
  ],
  GITHUB_LABEL_ONGELDIG: [
    'Вкажіть назву мітки та шістнадцятковий колір із 6 символів.',
    'Geef een etiketnaam en een kleur van 6 hex-tekens op.',
  ],
  GITHUB_REVIEW_ONGELDIG: [
    'Оберіть коректний вид рецензії.',
    'Kies een geldige beoordelingsvorm.',
  ],
  GITHUB_SAMENVOEGEN_BEVESTIGING_VEREIST: [
    'Підтвердьте злиття прапорцем перед виконанням дії.',
    'Bevestig het samenvoegen eerst met het selectievakje.',
  ],
  GITHUB_MERGE_METHODE_ONGELDIG: [
    'Невідомий спосіб злиття гілок.',
    'Onbekende samenvoegmethode.',
  ],
  GITHUB_WORKFLOW_ONGELDIG: [
    'Некоректний ідентифікатор конвеєра дій.',
    'Ongeldige aanduiding van de werkstroom.',
  ],
  GITHUB_RUN_INVALID: [
    'Некоректний номер виконання конвеєра.',
    'Ongeldig uitvoeringsnummer.',
  ],
  GITHUB_GEEN_RUNS: [
    'У цьому сховищі ще немає запусків конвеєрів перевірок.',
    'Deze opslagplaats heeft nog geen uitvoeringen van werkstromen.',
  ],
  GITHUB_LOGS_GONE: [
    'Журнал цього виконання на GitHub уже вилучено за строком давності.',
    'Het logboek van deze uitvoering is op GitHub verlopen.',
  ],
  GITHUB_TAG_ONGELDIG: [
    'Вкажіть коректну мітку версії випуску (наприклад, v1.2.0).',
    'Geef een geldige versiemarkering op (bijvoorbeeld v1.2.0).',
  ],
  GITHUB_UITGAVE_ONGELDIG: [
    'Некоректний ідентифікатор випуску.',
    'Ongeldige aanduiding van de uitgave.',
  ],
  GITHUB_PROJECT_ID_ONGELDIG: [
    'Некоректний ідентифікатор проєкту GitHub.',
    'Ongeldige aanduiding van het GitHub-project.',
  ],
  GITHUB_PROJECT_NIET_GEVONDEN: [
    'Проєкт не знайдено або бракує дозволу read:project.',
    'Project niet gevonden of het recht read:project ontbreekt.',
  ],
  GITHUB_PROJECT_VELD_ONGELDIG: [
    'Некоректне поле проєкту для оновлення.',
    'Ongeldig projectveld voor bijwerking.',
  ],
  GITHUB_PROJECT_WAARDE_ONGELDIG: [
    'Некоректне значення поля проєкту.',
    'Ongeldige veldwaarde voor het projectitem.',
  ],
  GITHUB_PROJECT_TOEVOEGEN_ONGELDIG: [
    'Вкажіть коректне сховище та номер задачі чи запиту на злиття.',
    'Geef een geldige opslagplaats en nummer op.',
  ],
  GITHUB_OBJECT_NIET_GEVONDEN: [
    'Задачу або запит на злиття з таким номером не знайдено.',
    'Vraagstuk of samenvoegingsverzoek met dit nummer niet gevonden.',
  ],
  GITHUB_TITEL_VERPLICHT: [
    'Вкажіть назву або заголовок.',
    'Geef een titel op.',
  ],
  GITHUB_VERVALDATUM_ONGELDIG: [
    'Вкажіть коректну дату та час строку.',
    'Geef een geldige datum en tijd op.',
  ],
  GITHUB_AGENDA_ID_ONGELDIG: [
    'Некоректний ідентифікатор календарного запису.',
    'Ongeldige aanduiding van de agendakoppeling.',
  ],
  GITHUB_MELDING_ID_ONGELDIG: [
    'Некоректний ідентифікатор сповіщення GitHub.',
    'Ongeldige aanduiding van de GitHub-melding.',
  ],
  GITHUB_PROFIEL_ONGELDIG: [
    'Некоректний ідентифікатор профілю облікового запису.',
    'Ongeldige profielaanduiding.',
  ],
  GITHUB_PROFIEL_NIET_GEVONDEN: [
    'Збережений профіль облікового запису не знайдено у цьому просторі.',
    'Het opgeslagen accountprofiel is niet gevonden in deze ruimte.',
  ],
  GITHUB_APPARAAT_ONTBREEKT: [
    'Спершу оберіть підключений пристрій зі списку.',
    'Kies eerst een verbonden apparaat uit de lijst.',
  ],
  GITHUB_APPARAAT_NIET_GEVONDEN: [
    'Вибраний пристрій не знайдено в поточному просторі.',
    'Het gekozen apparaat is niet gevonden in deze ruimte.',
  ],
  GITHUB_APPARAAT_GEWEIGERD: [
    'Пристрій відхилив команду або зараз не в мережі.',
    'Het apparaat weigerde de opdracht of is momenteel niet verbonden.',
  ],
  RATE_LIMITED: [
    'Забагато запитів за короткий час. Зачекайте хвилину.',
    'Te veel verzoeken in korte tijd. Wacht een ogenblik.',
  ],
  OWNER_GITHUB_SESSION_REQUIRED: [
    'Сеанс завершився. Увійдіть повторно й спробуйте ще раз.',
    'De sessie is verlopen. Meld u opnieuw aan en probeer het nogmaals.',
  ],
};

export function ghCodeTekst(code: string, tr: Tr): string {
  const oauth = GITHUB_OAUTH_FOUTEN[code];
  if (oauth) return tr(oauth[0], oauth[1]);
  const hit = EXTRA_FOUTEN[code];
  return hit
    ? tr(hit[0], hit[1])
    : tr('Не вдалося виконати дію з GitHub. Спробуйте ще раз.', 'De GitHub-handeling is niet gelukt. Probeer het opnieuw.');
}

export const ghFoutTekst = (e: unknown, tr: Tr): string => ghCodeTekst(ghFoutCode(e), tr);

export function ghGeleden(iso: string | null | undefined, tr: Tr): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!t) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (m < 1) return tr('щойно', 'zojuist');
  if (m < 60) return tr(`${m} хв тому`, `${m} min geleden`);
  const h = Math.round(m / 60);
  if (h < 48) return tr(`${h} год тому`, `${h} uur geleden`);
  return tr(`${Math.round(h / 24)} дн. тому`, `${Math.round(h / 24)} d geleden`);
}

export function ghGrootte(bytes: number, tr: Tr): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return `0 ${tr('Б', 'B')}`;
  if (bytes < 1024) return `${bytes} ${tr('Б', 'B')}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${tr('КБ', 'KB')}`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} ${tr('МБ', 'MB')}`;
}

const SLEUTELWOORDEN_RE =
  /\b(import|export|from|const|let|var|function|async|await|return|if|else|for|while|switch|case|break|continue|try|catch|finally|throw|new|class|extends|implements|interface|type|enum|readonly|public|private|protected|default|true|false|null|undefined|def|elif|pass|yield|lambda|SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|ALTER|TABLE|INDEX|JOIN|LEFT|ON|AND|OR|NOT|AS|ORDER|BY|LIMIT|GROUP|fn|pub|struct|impl|use|mod|match|package|func|defer|go)\b/g;

const TOKEN_PATROON =
  /(\/\/.*$|#.*$|--.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b/gm;

/** Безпечне клієнтське підсвічування синтаксису рядка коду (без вставки сирого HTML). */
export function ontleedCodeRegel(regel: string, pad = ''): ReactNode {
  if (!regel) return ' ';
  if (regel.length > 600) return regel;
  const ext = pad.includes('.') ? pad.split('.').pop()?.toLowerCase() || '' : '';
  if (ext === 'md' || ext === 'txt') {
    if (/^#{1,6}\s/.test(regel)) return <strong className="gh-tok-sleutel">{regel}</strong>;
    return regel;
  }

  const stukken: ReactNode[] = [];
  let laatste = 0;
  let k = 0;

  const voegGewoneTekstToe = (tekstStuk: string) => {
    if (!tekstStuk) return;
    let idx = 0;
    SLEUTELWOORDEN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = SLEUTELWOORDEN_RE.exec(tekstStuk)) !== null) {
      if (m.index > idx) stukken.push(tekstStuk.slice(idx, m.index));
      stukken.push(<span key={`kw-${k++}`} className="gh-tok-sleutel">{m[0]}</span>);
      idx = m.index + m[0].length;
    }
    if (idx < tekstStuk.length) stukken.push(tekstStuk.slice(idx));
  };

  TOKEN_PATROON.lastIndex = 0;
  let tm: RegExpExecArray | null;
  while ((tm = TOKEN_PATROON.exec(regel)) !== null) {
    if (tm.index > laatste) voegGewoneTekstToe(regel.slice(laatste, tm.index));
    if (tm[1]) {
      stukken.push(<span key={`cm-${k++}`} className="gh-tok-opmerking">{tm[1]}</span>);
    } else if (tm[2]) {
      stukken.push(<span key={`st-${k++}`} className="gh-tok-reeks">{tm[2]}</span>);
    } else if (tm[3]) {
      stukken.push(<span key={`nm-${k++}`} className="gh-tok-getal">{tm[3]}</span>);
    }
    laatste = tm.index + tm[0].length;
  }
  if (laatste < regel.length) voegGewoneTekstToe(regel.slice(laatste));
  return stukken.length > 0 ? stukken : regel;
}

export function useGhVraag<T>(pad: string, lichaam: Record<string, unknown> | null, tr: Tr, deps: unknown[]) {
  const [staat, setStaat] = useState<{
    laden: boolean;
    fout: string;
    code: string;
    data: T | null;
    rate?: { remaining: number; reset: number };
    ruimte?: RuimteFeiten | null;
    gesloten?: RuimteGesloten | null;
  }>({ laden: Boolean(lichaam), fout: '', code: '', data: null });
  const [rev, setRev] = useState(0);

  useEffect(() => {
    if (!lichaam) {
      setStaat({ laden: false, fout: '', code: '', data: null });
      return;
    }
    let actief = true;
    setStaat((s) => ({ ...s, laden: true, fout: '', code: '' }));
    ghPost<any>(pad, lichaam)
      .then((d) => {
        if (!actief) return;
        setStaat({
          laden: false,
          fout: '',
          code: '',
          data: d as T,
          rate: d?.rate,
          ruimte: ruimteFeitenUit(d),
          gesloten: null,
        });
      })
      .catch((e) => {
        if (!actief) return;
        const dicht = ruimteGeslotenUit(e instanceof ApiError ? e.response?.data : null);
        if (dicht) {
          setStaat({ laden: false, fout: '', code: dicht.code, data: null, ruimte: null, gesloten: dicht });
          return;
        }
        setStaat({ laden: false, fout: ghFoutTekst(e, tr), code: ghFoutCode(e), data: null, ruimte: null, gesloten: null });
      });
    return () => {
      actief = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pad, rev, ...deps]);

  return { ...staat, herlaad: () => setRev((v) => v + 1) };
}

export function GhMelding({ soort, children }: { soort: 'error' | 'info' | 'ok'; children: ReactNode }) {
  const isMaquette = useIsMaquette();
  return (
    <div
      className={`gh-notice gh-${soort}`}
      role={soort === 'error' ? 'alert' : 'status'}
      data-mq-dienst={isMaquette ? 'github' : undefined}
    >
      {soort === 'error' ? <AlertTriangle size={16} /> : soort === 'ok' ? <CheckCircle2 size={16} /> : <Loader2 size={16} />}
      <span>{children}</span>
    </div>
  );
}

export function GhBezig({ tr, tekst }: { tr: Tr; tekst?: string }) {
  return (
    <div className="gh-busy">
      <Loader2 size={16} className="gh-spin" />
      <span>{tekst || tr('Завантаження…', 'Laden…')}</span>
    </div>
  );
}

/**
 * Toegankelijk bovenlaagvenster via het native <dialog>-element van de browser.
 * Opent in de top-layer zonder `position: fixed`, ondersteunt Esc en tikken naast het venster,
 * en past zich op smartphones automatisch aan de volledige schermbreedte aan.
 */
export function GhDialoog({
  open,
  titel,
  breed = false,
  onSluit,
  tr,
  children,
}: {
  open: boolean;
  titel: string;
  breed?: boolean;
  onSluit: () => void;
  tr: Tr;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const isMaquette = useIsMaquette();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      try {
        el.showModal();
      } catch {
        el.setAttribute('open', '');
      }
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const wortel = document.documentElement;
    if (open && isMaquette) {
      wortel.setAttribute('data-gh-dialoog-open', '1');
    } else if (!document.querySelector('dialog[data-gh-dialoog-open="1"]')) {
      wortel.removeAttribute('data-gh-dialoog-open');
    }
    return () => {
      if (typeof document !== 'undefined' && !document.querySelector('dialog[data-gh-dialoog-open="1"]')) {
        document.documentElement.removeAttribute('data-gh-dialoog-open');
      }
    };
  }, [open, isMaquette]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      className={`gh-dialoog${breed ? ' gh-dialoog-breed' : ''}${isMaquette ? ' gh-mq-dialoog' : ''}`}
      data-mq-dienst={isMaquette ? 'github' : undefined}
      data-gh-dialoog-open={isMaquette ? '1' : undefined}
      aria-label={titel}
      onCancel={(e) => {
        e.preventDefault();
        onSluit();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onSluit();
      }}
    >
      <div className="gh-dialoog-binnen">
        <header className="gh-dialoog-kop">
          <h3>{titel}</h3>
          <button type="button" className="gh-icon" onClick={onSluit} aria-label={tr('Закрити вікно', 'Venster sluiten')} title={tr('Закрити вікно', 'Venster sluiten')}>
            <X size={18} />
          </button>
        </header>
        <div className="gh-dialoog-lijf">{children}</div>
      </div>
    </dialog>
  );
}

/** Tweekleurige regel-voor-regel verschilweergave voor patches en voorvertoningen in de webeditor (met optionele regelreacties). */
export function DiffWeergave({
  patch,
  regels,
  tr,
  terugloop = false,
  bestandPad = '',
  inlineReacties,
  onPlaatsInlineReactie,
}: {
  patch?: string;
  regels?: DiffRegel[];
  tr: Tr;
  terugloop?: boolean;
  bestandPad?: string;
  inlineReacties?: GithubInlineReactie[];
  onPlaatsInlineReactie?: (regel: number, kant: 'LEFT' | 'RIGHT', tekst: string) => Promise<void>;
}) {
  const isMaquette = useIsMaquette();
  const [actieveRegel, setActieveRegel] = useState<{ regel: number; kant: 'LEFT' | 'RIGHT' } | null>(null);
  const [conceptTekst, setConceptTekst] = useState('');
  const [bezig, setBezig] = useState(false);

  const lijst = regels ?? ontleedDiffPatch(patch || '');
  if (!lijst.length) {
    return <p className="gh-sub">{tr('Текстова різниця змін відсутня (двійковий файл або без змін).', 'Geen tekstverschil beschikbaar (binair bestand of ongewijzigd).')}</p>;
  }

  const reactiesPerRegel = new Map<number, GithubInlineReactie[]>();
  for (const rc of inlineReacties ?? []) {
    if (rc.line && (!bestandPad || rc.path === bestandPad)) {
      reactiesPerRegel.set(rc.line, [...(reactiesPerRegel.get(rc.line) ?? []), rc]);
    }
  }

  const verstuur = async () => {
    if (!actieveRegel || !onPlaatsInlineReactie || !conceptTekst.trim()) return;
    setBezig(true);
    try {
      await onPlaatsInlineReactie(actieveRegel.regel, actieveRegel.kant, conceptTekst.trim());
      setConceptTekst('');
      setActieveRegel(null);
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className="gh-diff-wikkel" data-no-edge-swipe data-mq-dienst={isMaquette ? 'github' : undefined} role="region" aria-label={tr('Різниця змін за рядками', 'Regel-voor-regel verschil')}>
      <table className={`gh-diff-tabel${terugloop ? ' is-terugloop' : ''}`}>
        <tbody>
          {lijst.map((r, idx) => {
            const doelRegel = r.nieuwRegel ?? r.oudRegel;
            const kant: 'LEFT' | 'RIGHT' = r.nieuwRegel ? 'RIGHT' : 'LEFT';
            const bestaandeReacties = doelRegel ? reactiesPerRegel.get(doelRegel) ?? [] : [];
            const isFormulierOpen = Boolean(actieveRegel && doelRegel && actieveRegel.regel === doelRegel && actieveRegel.kant === kant);

            return (
              <Fragment key={idx}>
                <tr className={`gh-diff-rij is-${r.soort}`}>
                  <td className="gh-diff-nr">{r.oudRegel ?? ''}</td>
                  <td className="gh-diff-nr">{r.nieuwRegel ?? ''}</td>
                  <td className="gh-diff-teken">
                    {onPlaatsInlineReactie && doelRegel && r.soort !== 'kop' ? (
                      <button
                        type="button"
                        className="gh-diff-reageer-knop"
                        title={tr(`Залишити зауваження до рядка ${doelRegel}`, `Opmerking plaatsen bij regel ${doelRegel}`)}
                        aria-label={tr(`Залишити зауваження до рядка ${doelRegel}`, `Opmerking plaatsen bij regel ${doelRegel}`)}
                        onClick={() => {
                          setActieveRegel(isFormulierOpen ? null : { regel: doelRegel, kant });
                          setConceptTekst('');
                        }}
                      >
                        +
                      </button>
                    ) : null}
                    <span>{r.soort === 'erbij' ? '+' : r.soort === 'eraf' ? '−' : r.soort === 'kop' ? '@@' : ' '}</span>
                  </td>
                  <td className="gh-diff-tekst">{r.soort === 'kop' ? r.tekst : ontleedCodeRegel(r.tekst || ' ', bestandPad)}</td>
                </tr>
                {bestaandeReacties.map((rc) => (
                  <tr key={`rc-${rc.id}`} className="gh-diff-inline-rij">
                    <td colSpan={4}>
                      <div className="gh-diff-inline-kaart">
                        <header>
                          <strong>@{rc.author}</strong>
                          <span className="gh-sub">{tr(`рядок ${rc.line ?? doelRegel}`, `regel ${rc.line ?? doelRegel}`)} · {ghGeleden(rc.createdAt, tr)}</span>
                        </header>
                        <pre className="gh-readme">{rc.body}</pre>
                      </div>
                    </td>
                  </tr>
                ))}
                {isFormulierOpen ? (
                  <tr className="gh-diff-inline-rij">
                    <td colSpan={4}>
                      <div className="gh-diff-inline-kaart gh-form">
                        <textarea name="gh_githubcl_conceptTekst_1"
                          rows={2}
                          value={conceptTekst}
                          onChange={(e) => setConceptTekst(e.target.value)}
                          placeholder={tr(`Зауваження до рядка ${doelRegel}…`, `Opmerking bij regel ${doelRegel}…`)}
                          aria-label={tr(`Зауваження до рядка ${doelRegel}`, `Opmerking bij regel ${doelRegel}`)}
                        />
                        <div className="gh-actions">
                          <button type="button" className="gh-btn gh-primary" disabled={bezig || !conceptTekst.trim()} onClick={() => void verstuur()}>
                            {bezig ? <Loader2 size={13} className="gh-spin" /> : <MessageSquarePlus size={13} />}
                            {tr('Додати рядкове зауваження', 'Regelopmerking plaatsen')}
                          </button>
                          <button type="button" className="gh-btn" disabled={bezig} onClick={() => setActieveRegel(null)}>
                            {tr('Скасувати', 'Annuleren')}
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

