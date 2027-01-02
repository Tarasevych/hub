// «Нове оновлення» — покроковий майстер завантаження пакета (замінює колишній «крок 5»):
//   1 Файл → 2 Перевірка (вміст пакета, опис змін з архіву) → 3 Завантаження → 4 Схвалення passkey → 5 Встановлення.
// Кожен крок має стан (чекає / зараз / готово). Коли крок завершено, сторінка сама прокручується до наступного й підсвічує його головну кнопку.
// Стан майстра передається вгору (onFlow), щоб чотири етапи «Підготовка / Схвалення / Перевірки / Розгортання» починалися заново для нового файлу.
import UitgaveBeschrijving, { Deelnemers, mensFoto, mensWeergaveNaam } from './UitgaveBeschrijving';
import AgentLogo from '../agenten/AgentLogo';
import Persoon from './Persoon';
import KopieerBlokKnop from './KopieerBlokKnop';
import { nietNieuwerUitleg } from './versie-uitleg';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, Bot, CalendarClock, CheckCircle2, ChevronDown, Clock, CloudDownload, Copy, File as FileIcoon, FileArchive, FileCode, FileImage, FileText, Files, Fingerprint, FolderArchive, GitCommitHorizontal, HardDrive, Info, Loader2, Music, Package, PackageCheck, RefreshCw, Rocket, RotateCcw, ShieldCheck, Tag, UploadCloud, UserRound, Video, X, XCircle, FileSpreadsheet, Cpu, DatabaseBackup, Activity, Undo2, LifeBuoy, PlayCircle, Ban, History, PenLine, Server, SkipForward, Sparkles, type LucideIcon } from 'lucide-react';
import Merk from '../merk/Merk';
import { api } from '../platform/client';
import { foutCode } from '../platform/webauthn';
import { foutTekst } from './fouten';
import { leesPakket, naarBase64, type PakketInfo } from '../platform/tar-lezen';
import { isLeesfout, leesDeel, leesKop } from '../../shared/bestand-lezen';
import { bestandLeesUitleg, bestandLeesfoutCode } from '../../shared/foutuitleg';
import { meldAfbreking } from './poging-melden';
import { vereistenControleren } from './vereisten-client';
import { STOP_GRENS_PCT, WIZARD_KETEN_ORDE, type KetenWizardStapId } from '../../shared/uitrol-keten';
import { beoordeelConflict, bepaalVoorstelBasisCommit, downloadLabel, githubFoutUitleg, keuzeGeldig, versieStatussen, volgendeActie, type VersieStatus } from '../../shared/uitrol-pijplijn';
import type { VereistenAntwoord } from '../../shared/uitrol-vereisten';
import Voorcontrole from './Voorcontrole';
import RodeVlaggen, { rodeVlaggen } from './RodeVlaggen';
import Vereisten from './Vereisten';
import { commitWeergave } from '../../shared/bron-commit';
import { herkenBestand, type Pictogram, type Soort } from './bestandssoort';
import { hervatKandidaat, hervatUitleg, hervatbareVoorstellen, laatstGeladenHervatbaarVoorstel, stapUitUitkomst } from '../../shared/uitrol-hervatten';
import { annuleerGithubAchtergrondUpload, bepaalGithubOvergangStaat, bepaalGithubVersieActieStaat, haalLaatsteGithubReleaseClient, isUploadAfgebroken, kiesActieveUitrolVersie, meldLokaleUploadVoortgang, registreerLokaleUploadAfbreker, startGithubAchtergrondUpload, useUitrolAchtergrond, verversServerAchtergrondStand, wisLokaleUpload, zetLokaalDeel, type GithubReleaseOverzichtItem, type LaatsteGithubReleaseInfo } from '../platform/uitrol-achtergrond-beheer';
import { bewaarUploadConcept, leesUploadConcept, wisUploadConcept } from './oplaad-herstel-db';
import { datum, duur, lopendTekst, mb, tr, VOORSTEL_STATUS, type Flow, type Lang, type LopendeInstallatie, type Overzicht, type Voorstel, type VoorcontroleUit } from './typen';
import './oplaad.css';

type StapId = KetenWizardStapId;
// kort: label op smalle schermen (≤ 640 px), zodat vijf stappen naast elkaar passen zonder aan elkaar te plakken (audit 18.10.2026, 8c).
// Канонічний порядок із WIZARD_KETEN_ORDE: 1 Файл → 2 Завантаження → 3 Перевірка → 4 Схвалення → 5 Встановлення.
const STAPPEN_DEF: Record<StapId, { id: StapId; Icoon: LucideIcon; uk: string; nl: string; kortUk: string; kortNl: string }> = {
  bestand: { id: 'bestand', Icoon: FolderArchive, uk: 'Файл', nl: 'Bestand', kortUk: 'Файл', kortNl: 'Bestand' },
  upload: { id: 'upload', Icoon: UploadCloud, uk: 'Завантаження', nl: 'Uploaden', kortUk: 'Завант.', kortNl: 'Upload' },
  controle: { id: 'controle', Icoon: PackageCheck, uk: 'Перевірка', nl: 'Controle', kortUk: 'Перев.', kortNl: 'Contr.' },
  goedkeuren: { id: 'goedkeuren', Icoon: Fingerprint, uk: 'Схвалення', nl: 'Goedkeuren', kortUk: 'Схвал.', kortNl: 'Akkoord' },
  installeren: { id: 'installeren', Icoon: Rocket, uk: 'Встановлення', nl: 'Installeren', kortUk: 'Встан.', kortNl: 'Install.' },
};
const STAPPEN = WIZARD_KETEN_ORDE.map((id) => STAPPEN_DEF[id]);
const PICT: Record<Pictogram, LucideIcon> = { archief: FileArchive, tekst: FileText, afbeelding: FileImage, code: FileCode, tabel: FileSpreadsheet, programma: Cpu, video: Video, audio: Music, onbekend: FileIcoon };

const PROBLEEM: Record<string, [string, string, string, string]> = {
  GEEN_GZIP: ['Це не архів .tar.gz.', 'Dit is geen .tar.gz-archief.', 'Оберіть файл mijn-ruimte-….tar.gz.', 'Kies het bestand mijn-ruimte-….tar.gz.'],
  TAR_ONGELDIG: ['Архів пошкоджений або це не tar.', 'Het archief is beschadigd of geen tar.', 'Завантажте файл ще раз або попросіть зібрати пакет заново.', 'Download het bestand opnieuw of laat het pakket opnieuw bouwen.'],
  GEEN_VERSIE: ['В архіві немає файлу UITROL-VERSIE.', 'Het archief bevat geen UITROL-VERSIE.', 'Такий архів можна встановити лише через SSH. Попросіть пакет «для схвалення з телефона».', 'Zo’n archief kan alleen via SSH. Vraag een pakket «voor goedkeuring via de telefoon».'],
  VERSIE_ONGELDIG: ['UITROL-VERSIE має вигляд РРРРММДД-ГГХХСС.', 'UITROL-VERSIE moet de vorm JJJJMMDD-UUMMSS hebben.', 'Виправте файл UITROL-VERSIE у пакеті.', 'Corrigeer het bestand UITROL-VERSIE in het pakket.'],
  MEER_MAPPEN: ['В архіві має бути рівно одна верхня тека.', 'Het archief moet precies één bovenmap hebben.', 'Зберіть пакет командою git archive --prefix=mijn-ruimte-ВЕРСІЯ/.', 'Bouw het pakket met git archive --prefix=mijn-ruimte-VERSIE/.'],
  ONVEILIG_PAD: ['Архів містить шляхи поза текою.', 'Het archief bevat paden buiten de map.', 'Такий пакет небезпечний — його не можна встановити.', 'Zo’n pakket is onveilig — het kan niet worden geïnstalleerd.'],
  GEEN_GEWOON_BESTAND: ['Архів містить посилання чи інші недозволені елементи.', 'Het archief bevat links of andere niet-toegestane onderdelen.', 'Дозволені лише звичайні файли та теки.', 'Alleen gewone bestanden en mappen zijn toegestaan.'],
  GEEN_INSTALLER: ['В архіві немає deploy/installeer-app.sh.', 'deploy/installeer-app.sh ontbreekt in het archief.', 'Це не пакет Mijn Ruimte.', 'Dit is geen Mijn Ruimte-pakket.'],
  TE_GROOT: ['Файл завеликий для завантаження з пристрою.', 'Het bestand is te groot om vanaf het apparaat te uploaden.', 'Максимум 300 МБ.', 'Maximaal 300 MB.'],
  GEEN_BRON_COMMIT: ['У пакеті немає дійсного BRON-COMMIT — встановлення неможливе.', 'Het pakket heeft geen geldige BRON-COMMIT — installeren is niet mogelijk.', 'Зберіть пакет із git (deploy/uitrol/maak-voorstelpakket.sh пише коміт сам) або вкажіть явно --zonder-git "причина". Без коміту неможливо сказати, який код працює (deploy/REGELS-UITROLPAKKET.md).', 'Bouw het pakket vanuit git (deploy/uitrol/maak-voorstelpakket.sh schrijft de commit zelf) of geef uitdrukkelijk --zonder-git "reden". Zonder commit is niet te zeggen welke code draait (deploy/REGELS-UITROLPAKKET.md).'],
  GEEN_SAMENVATTING: ['Опису змін немає — встановлення неможливе.', 'Er is geen beschrijving van de wijzigingen — installeren is niet mogelijk.', 'Додайте до архіву текстовий файл SAMENVATTING (що змінено і для чого, щонайменше 20 символів). Його заповнює той, хто збирає пакет.', 'Voeg een tekstbestand SAMENVATTING aan het archief toe (wat er verandert en waarom, minstens 20 tekens). Degene die het pakket bouwt vult het in.'],
  SAMENVATTING_KORT: ['Опис змін закороткий (мінімум 20 символів).', 'De beschrijving is te kort (minstens 20 tekens).', 'Доповніть файл SAMENVATTING в архіві.', 'Vul het bestand SAMENVATTING in het archief aan.'],
  GEEN_AUTEUR: ['В архіві немає файлу AUTEUR (хто автор випуску).', 'Het archief bevat geen AUTEUR (wie de auteur is).', 'Додайте файл AUTEUR.', 'Voeg het bestand AUTEUR toe.'],
  AUTEUR_KORT: ['AUTEUR закороткий (мінімум 3 символи).', 'AUTEUR is te kort (minstens 3 tekens).', '', ''],
  GEEN_AGENT: ['В архіві немає файлу AGENT (через якого агента зроблено).', 'Het archief bevat geen AGENT (via welke agent gemaakt).', 'Додайте файл AGENT, наприклад claude.', 'Voeg het bestand AGENT toe, bijv. claude.'],
  AGENT_ONGELDIG: ['AGENT має бути як-от claude / cursor / gpt (малі літери, цифри, дефіс).', 'AGENT moet bv. claude / cursor / gpt zijn (kleine letters, cijfers, streepje).', '', ''],
  GEEN_MANIFEST: ['У пакеті немає UITROL-MANIFEST.json (опис українською й нідерландською та учасники) — для нових випусків він обов’язковий.', 'Het pakket heeft geen UITROL-MANIFEST.json (beschrijving in het Oekraïens en Nederlands en deelnemers) — verplicht voor nieuwe releases.', 'Зберіть пакет скриптом deploy/uitrol/maak-voorstelpakket.sh з MANIFEST=шлях-до-файлу (див. deploy/REGELS-UITROLPAKKET.md §5).', 'Bouw het pakket met deploy/uitrol/maak-voorstelpakket.sh en MANIFEST=pad (zie deploy/REGELS-UITROLPAKKET.md §5).'],
  MANIFEST_ONGELDIG: ['UITROL-MANIFEST.json заповнено неповно або неправильно — поля нижче.', 'UITROL-MANIFEST.json is onvolledig of onjuist — zie de velden hieronder.', 'Виправте названі поля й зберіть пакет ще раз.', 'Herstel de genoemde velden en bouw het pakket opnieuw.'],
  VEREISTEN_NIET_VOLDAAN: ['Архів не відповідає вимогам сервера — завантаження не почалося, трафік не витрачено.', 'Het archief voldoet niet aan de vereisten van de server — het uploaden is niet begonnen, er is geen verkeer verbruikt.', 'Причину й місце в коді показано в «Перевірка вимог» нижче. Виправте пакет і оберіть його ще раз.', 'De oorzaak en de plek in de code staan hieronder bij «Controle van de vereisten». Herstel het pakket en kies het opnieuw.'],
  NIET_NIEUWER: ['Версія не новіша за встановлену.', 'De versie is niet nieuwer dan de geïnstalleerde.', 'Сервер відхилить такий пакет. Потрібна новіша UITROL-VERSIE.', 'De server weigert zo’n pakket. Een nieuwere UITROL-VERSIE is nodig.'],
};
// Elk lezen van de schijf gaat via shared/bestand-lezen.ts (BestandLeesfout), nooit rauw: eigenaar 20.10.2026.
const bestandKop = (f: File) => leesKop(f, 512);
const versieDatum = (v: string, lang: Lang) => { const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(v); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])).toLocaleString(lang === 'uk' ? 'uk-UA' : 'nl-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC' : ''; };
const WACHT = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const GEEN_HERHALING = ['STATUS_ONGELDIG', 'NIET_GEVONDEN', 'DATA_ONGELDIG', 'TE_VEEL_DATA', 'GEEN_VOORBEREIDER_GRANT', 'STUK_TE_GROOT'];
const EINDE = ['geinstalleerd', 'mislukt', 'geweigerd', 'afgewezen', 'verlopen', 'afgebroken'];

function Tegel({ Icoon, pict, label, waarde, mono = false, kopieer }: { Icoon: LucideIcon; pict?: ReactNode; label: string; waarde: string; mono?: boolean; kopieer?: boolean }) {
  const [ok, setOk] = useState(false);
  return <div className='ut-tegel'><span className='ut-tegel-pict'>{pict || <Icoon aria-hidden='true' />}</span>
    <span className='ut-tegel-tekst'><small>{label}</small><b className={mono ? 'ut-mono' : undefined} title={waarde}>{waarde || '—'}</b></span>
    {kopieer && waarde ? <button type='button' className='ut-tegel-kopie' aria-label={label} onClick={() => { void navigator.clipboard?.writeText(waarde).then(() => { setOk(true); window.setTimeout(() => setOk(false), 1500); }).catch(() => undefined); }}>{ok ? <CheckCircle2 aria-hidden='true' /> : <Copy aria-hidden='true' />}</button> : null}
  </div>;
}

type BronTab = 'github' | 'telegram' | 'lokaal' | 'server';

type TelegramArchiefItem = {
  id: string;
  versie: string;
  runId: string;
  origineelSha256: string;
  origineelBytes: number;
  aantalDelen: number;
  status: string;
  foutCode?: string;
  aangemaaktOp: string;
  voltooidOp?: string;
};

type TelegramStandOverzicht = {
  chatId: string;
  actief: boolean;
  botAanwezig: boolean;
  sleutelAanwezig: boolean;
  klaar: boolean;
  archieven: TelegramArchiefItem[];
};

type TelegramNaarVoorstelAntwoord = {
  ok: boolean;
  voorstelSleutel?: string;
  voorstelId?: string;
  versie?: string;
  bestandsnaam?: string;
  grootteBytes?: number;
  sha256?: string;
  voorcontrole?: VoorcontroleUit;
  bericht?: string | { uk?: string; nl?: string };
};

type Props = {
  lang: Lang; context: Record<string, unknown>; data: Overzicht; busy: string; klaar: boolean; kanPasskey: boolean;
  doe: (sleutel: string, run: () => Promise<string | void>) => Promise<void>; laden: () => Promise<void>; goedkeurenId: (id: string, risicoBevestigd?: boolean) => void;
  onFlow: (f: Flow) => void; onNieuwId: (id: string) => void; naarLive: () => void;
  /** Синхронний такт координованого опитування сторінки (BeheerUitrolWeergave). */
  syncTick?: number;
  /** UITROL-002: «Продовжити з місця зупинки» uit de geschiedenis — het voorstel waarvan het archief nog op de server ligt. */
  hervatVerzoek?: { id: string; n: number } | null;
  /** UITROL-002: er loopt al een installatie (ander apparaat/beheerder): goedkeuren staat uit, de wizard zegt wie/wat/sinds wanneer. */
  andereInstallatie?: LopendeInstallatie | null;
  /** UITROL-005 (Б4): поточний % активного розгортання для блокування зупинки після STOP_GRENS_PCT (90%). */
  actieveRunPct?: number;
  /** UITROL-005 (В2): Telegram-архів блокує схвалення до архівації поточного випуску. */
  tgGeblokkeerd?: boolean;
};

export default function Upload({ lang, context, data, busy, klaar, kanPasskey, doe, laden, goedkeurenId, onFlow, onNieuwId, naarLive, syncTick, hervatVerzoek, andereInstallatie, actieveRunPct, tgGeblokkeerd = false }: Props) {
  // UPD-010: стан завантаження живе поза деревом React (achtergrond-beheer.ts), щоб зміна вкладок не обривала процес.
  const achtergrond = useUitrolAchtergrond();
  const { bestand, analyse, bezigLezen, voortgang, verzonden, nieuwId, leesfout, hervatMeta } = achtergrond.lokaal;
  const soort = achtergrond.lokaal.soort as Soort | null;
  const serverCheck = achtergrond.lokaal.serverCheck as VoorcontroleUit | null;
  const setBestand = useCallback((v: File | null) => zetLokaalDeel({ bestand: v, bestandNaam: v?.name || '', grootte: v?.size || 0 }), []);
  const setSoort = useCallback((v: Soort | null) => zetLokaalDeel({ soort: v }), []);
  const setAnalyse = useCallback((v: { info: PakketInfo; sha256: string } | null) => zetLokaalDeel({ analyse: v, versie: v?.info.versie || '' }), []);
  const setBezigLezen = useCallback((v: boolean) => zetLokaalDeel({ bezigLezen: v }), []);
  const setVoortgang = useCallback((v: number | null) => zetLokaalDeel({ voortgang: v }), []);
  const setVerzonden = useCallback((v: number) => zetLokaalDeel({ verzonden: v }), []);
  const setNieuwId = useCallback((v: string) => zetLokaalDeel({ nieuwId: v }), []);
  const setServerCheck = useCallback((v: VoorcontroleUit | null) => zetLokaalDeel({ serverCheck: v }), []);
  const setLeesfout = useCallback((v: { code: string; procent: number | null; verstuurd: number } | null) => zetLokaalDeel({ leesfout: v }), []);
  const setHervatMeta = useCallback((v: { bytes: number; naam: string } | null) => zetLokaalDeel({ hervatMeta: v }), []);
  const [sleep, setSleep] = useState(false);
  const [bronTab, setBronTab] = useState<BronTab>('github');
  const [tgStand, setTgStand] = useState<TelegramStandOverzicht | null>(null);
  const [tgLaadt, setTgLaadt] = useState(false);
  const [tgFout, setTgFout] = useState('');
  const [tgKlaarFlits, setTgKlaarFlits] = useState(false);
  const [tgVoorbereidId, setTgVoorbereidId] = useState('');
  const [tgOvergangVersie, setTgOvergangVersie] = useState('');
  const tgOvergangShaRef = useRef('');
  const tgControleTijdRef = useRef(0);
  const tgInFlightRef = useRef(false);
  const ghInFlightRef = useRef<{ token: object; belofte: Promise<boolean> } | null>(null);
  const [ghTag, setGhTag] = useState('');
  const [ghLaatste, setGhLaatste] = useState<LaatsteGithubReleaseInfo | null>(null);
  const [ghLaatsteLaadt, setGhLaatsteLaadt] = useState(false);
  const [ghLaatsteFout, setGhLaatsteFout] = useState('');
  const [ghAchtergrondFout, setGhAchtergrondFout] = useState('');
  const [ghAfgebrokenDeel, setGhAfgebrokenDeel] = useState<{ ontvangstId: string; tag: string; versie: string; pct: number; ontvangenBytes: number; totaalBytes: number } | null>(null);
  const [ghInfoOpen, setGhInfoOpen] = useState(false);
  const [ghLijstOpen, setGhLijstOpen] = useState(false);
  const [ghHandmatigOpen, setGhHandmatigOpen] = useState(false);
  const [ghBlokkadeUitleg, setGhBlokkadeUitleg] = useState(false);
  const [ghBevestigAnnuleer, setGhBevestigAnnuleer] = useState(false);
  const [ghAnnuleerSec, setGhAnnuleerSec] = useState(5);
  // Крок P46: живий перехідний стан між стартом/завершенням завантаження з GitHub та появою картки схвалення (щоб екран ніколи не завмирав у сірому стані).
  const [ghOvergangVersie, setGhOvergangVersie] = useState('');
  const [klokNu, setKlokNu] = useState(() => Date.now());
  const [uploadStartMs, setUploadStartMs] = useState<number | null>(null);
  // UPD-012: плашка про відновлення обраного архіву з IndexedDB після вивантаження вкладки оглядачем.
  const [hersteldBanner, setHersteldBanner] = useState<{ naam: string; heeftBestand: boolean; versie: string; voortgang: number } | null>(null);
  const herstelPoging = useRef(false);
  // Leesfout van de schijf (File API): code `BESTAND_LEZEN|<naam>`, hoeveel procent er al verstuurd was, en of de gebruiker
  // «Обрати файл ще раз» koos (dan gaat de upload na de nieuwe keuze zelf verder waar hij stopte).
  const [hervatWens, setHervatWens] = useState(false);
  const [puls, setPuls] = useState<StapId | ''>('');
  // UITROL-001: vereisten vóór de upload. `vereistenRun` telt op bij elke nieuwe keuze, zodat een oud antwoord nooit een nieuw bestand overschrijft.
  const [vereisten, setVereisten] = useState<VereistenAntwoord | null>(null);
  const [vereistenFout, setVereistenFout] = useState('');
  const [vereistenBezig, setVereistenBezig] = useState(false);
  const vereistenRun = useRef(0);
  // UITROL-001 + UITROL-005 (Б6): «Скасувати завантаження» — з кнопки майстра або фонової капсули (vraagUploadAfbreken).
  const uploadAfbreken = useRef(false);
  useEffect(() => {
    registreerLokaleUploadAfbreker(() => { uploadAfbreken.current = true; });
    return () => registreerLokaleUploadAfbreker(null);
  }, []);
  const invoer = useRef<HTMLInputElement>(null);
  // Wat er NU loopt, voor het geval het tabblad sluit of de pagina wordt verlaten: dan meldt de pagina de afbreking nog eerlijk
  // als «обірвано без причини» (de browser weet op dat moment echt niets meer). Zonder dit verdween zo'n poging uit de geschiedenis.
  const lopend = useRef<{ voorstelId: string; versie: string; sha256: string; bytes: number; verstuurd: number; bestand: string } | null>(null);
  const refs = useRef<Partial<Record<StapId, HTMLElement | null>>>({});
  const vorigeStap = useRef<StapId | null>(null);
  const maxBytes = data.limieten.maxBytes || 300 * 1024 * 1024;
  const actieveVersie = data.actieveVersie || '';
  const beschrijvingRef = useRef<HTMLDivElement | null>(null);

  const nieuw = useMemo(() => data.voorstellen.find((v) => v.id === nieuwId), [data.voorstellen, nieuwId]);
  const ghBezig = achtergrond.server?.githubBezig?.[0] || null;
  const ghOvergang = useMemo(() => bepaalGithubOvergangStaat({
    busyGhStart: busy === 'gh-achtergrond',
    ghBezig,
    overgangVersie: ghOvergangVersie,
    doelVersie: ghTag.trim() || ghLaatste?.versie || '',
    ghFout: ghAchtergrondFout || ghLaatsteFout,
  }), [busy, ghBezig, ghOvergangVersie, ghTag, ghLaatste?.versie, ghAchtergrondFout, ghLaatsteFout]);
  // SEC-PAKKET-001: rode vlaggen vragen een eigen bevestiging vóór de passkey (червоні прапорці — окреме підтвердження).
  const vlaggenNieuw = rodeVlaggen(nieuw?.voorcontrole);
  const [rvBevestigd, setRvBevestigd] = useState('');
  const hervatbaar = useMemo(() => (analyse && bestand && !analyse.info.problemen.length
    ? data.voorstellen.find((v) => v.status === 'uploaden' && v.versie === analyse.info.versie && v.sha256 === analyse.sha256 && v.bytes === bestand.size) : undefined), [data.voorstellen, analyse, bestand]);
  const onvoltooid = data.voorstellen.filter((v) => v.status === 'uploaden' && v.id !== hervatbaar?.id);
  // UITROL-002: hetzelfde archief (sha256 + grootte + versie) ligt nog op de server na een mislukte/verlopen/afgebroken poging → geen upload nodig.
  const hervatArchief = useMemo(() => (analyse && bestand && !analyse.info.problemen.length && !hervatMeta
    ? hervatKandidaat(data.voorstellen, { sha256: analyse.sha256, bytes: bestand.size, versie: analyse.info.versie }) : undefined), [data.voorstellen, analyse, bestand, hervatMeta]);
  const hervatLijst = useMemo(() => hervatbareVoorstellen(data.voorstellen, actieveVersie), [data.voorstellen, actieveVersie]);
  // Компактність: свіжі зверху, не більше трьох, застарілі (понад 14 діб) не показуємо — їх можна прибрати вручну або вони зникнуть із сервера.
  const hervatZichtbaar = useMemo(() => {
    const t = (v: Voorstel) => Date.parse(v.bijgewerktOp || v.beslistOp || v.aangemaaktOp || '') || 0;
    const grens = Date.now() - 14 * 86_400_000;
    return [...hervatLijst].filter((v) => t(v) >= grens).sort((a, b) => t(b) - t(a)).slice(0, 3);
  }, [hervatLijst]);
  const laatsteGeladenArchief = useMemo(() => laatstGeladenHervatbaarVoorstel(data.voorstellen, actieveVersie), [data.voorstellen, actieveVersie]);
  const [serverArchievenOpen, setServerArchievenOpen] = useState(() => hervatZichtbaar.length === 1);
  const vorigHervatAantalRef = useRef(hervatZichtbaar.length);
  useEffect(() => {
    if (vorigHervatAantalRef.current === 0 && hervatZichtbaar.length === 1) {
      setServerArchievenOpen(true);
    } else if (hervatZichtbaar.length === 0) {
      setServerArchievenOpen(false);
    }
    vorigHervatAantalRef.current = hervatZichtbaar.length;
  }, [hervatZichtbaar.length]);
  const grootte = hervatMeta?.bytes ?? bestand?.size ?? 0;

  // Живий секундний таймер під час завантаження з пристрою або з GitHub
  const heeftActieveOverdracht = Boolean(voortgang !== null || ghBezig || ghOvergang.actief || busy === 'pakket' || busy === 'gh-achtergrond');
  useEffect(() => {
    if (!heeftActieveOverdracht) return undefined;
    setKlokNu(Date.now());
    const t = window.setInterval(() => setKlokNu(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [heeftActieveOverdracht]);

  // 5-секундний таймер автоскидання двокрокового підтвердження скасування завантаження з GitHub (Крок P45)
  useEffect(() => {
    if (!ghBevestigAnnuleer) {
      setGhAnnuleerSec(5);
      return undefined;
    }
    setGhAnnuleerSec(5);
    const t = window.setInterval(() => {
      setGhAnnuleerSec((s) => {
        if (s <= 1) {
          setGhBevestigAnnuleer(false);
          return 5;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [ghBevestigAnnuleer]);

  // Автоматичне визначення останнього випуску з GitHub ДО натискання кнопки «Завантажити»
  const [ghControleTijd, setGhControleTijd] = useState<number | null>(null);
  const [ghKlaarFlits, setGhKlaarFlits] = useState(false);
  const ghLaatsteRef = useRef<LaatsteGithubReleaseInfo | null>(null);
  ghLaatsteRef.current = ghLaatste;
  const verversGhLaatste = useCallback((tagOverride?: string, forceer = false): Promise<boolean> => {
    if (ghInFlightRef.current && !tagOverride && !forceer) return ghInFlightRef.current.belofte;
    const token = {};
    const belofte = (async () => {
      setGhLaatsteLaadt(true);
      setGhLaatsteFout('');
      try {
        const info = await haalLaatsteGithubReleaseClient(context, { tag: (tagOverride ?? ghTag).trim() || undefined, forceer });
        setGhLaatste(info);
        if (info.hervatOntvangst && info.hervatOntvangst.ontvangenBytes > 0 && (!info.versie || !actieveVersie || info.versie > actieveVersie)) {
          const tot = info.hervatOntvangst.totaalBytes || info.assetBytes || info.hervatOntvangst.ontvangenBytes;
          setGhAfgebrokenDeel({
            ontvangstId: info.hervatOntvangst.id,
            tag: info.tag,
            versie: info.versie,
            pct: tot > 0 ? Math.min(99, Math.round((info.hervatOntvangst.ontvangenBytes / tot) * 100)) : 0,
            ontvangenBytes: info.hervatOntvangst.ontvangenBytes,
            totaalBytes: tot,
          });
        } else {
          setGhAfgebrokenDeel(null);
        }
        return true;
      } catch (e) {
        setGhLaatsteFout(foutCode(e) || 'GITHUB_ONBEREIKBAAR');
        return false;
      } finally {
        if (ghInFlightRef.current?.token === token) ghInFlightRef.current = null;
        setGhLaatsteLaadt(false);
        setGhControleTijd(Date.now());
      }
    })();
    if (!tagOverride && !forceer) ghInFlightRef.current = { token, belofte };
    return belofte;
  }, [context, ghTag, actieveVersie]);

  // Прибираємо застарілий .deel стан, якщо поточна версія сервера вже наздогнала або перегнала його.
  useEffect(() => {
    if (actieveVersie && ghAfgebrokenDeel?.versie && ghAfgebrokenDeel.versie <= actieveVersie) {
      setGhAfgebrokenDeel(null);
    }
  }, [actieveVersie, ghAfgebrokenDeel?.versie]);

  // Початкове визначення доступних випусків на GitHub виконуємо лише коли активна вкладка GitHub.
  const ghInitGedaan = useRef(false);
  useEffect(() => {
    if (bronTab !== 'github' || ghInitGedaan.current) return;
    ghInitGedaan.current = true;
    void verversGhLaatste('', false);
  }, [bronTab, verversGhLaatste]);

  // UITROL-005 (Б1): після встановлення нової версії оновити ghLaatste (лише на вкладці GitHub), щоб не лишався попередній стан ✓ Встановлено.
  const vorigeActieveVersie = useRef(actieveVersie);
  useEffect(() => {
    if (actieveVersie && vorigeActieveVersie.current && actieveVersie !== vorigeActieveVersie.current) {
      vorigeActieveVersie.current = actieveVersie;
      if (bronTab === 'github') void verversGhLaatste('', true);
      else ghInitGedaan.current = false;
      return;
    }
    if (actieveVersie) vorigeActieveVersie.current = actieveVersie;
  }, [actieveVersie, bronTab, verversGhLaatste]);

  // Без фонового 5-хв таймера на вкладках без потреби: оновлюємо лише на вкладці GitHub за координатором або при поверненні у видиму вкладку.
  const ghControleRef = useRef<number | null>(null);
  ghControleRef.current = ghControleTijd;
  const gecoordineerd = typeof syncTick === 'number';
  useEffect(() => {
    if (gecoordineerd || bronTab !== 'github') return undefined;
    const bijTerugkeer = () => {
      if (document.visibilityState === 'visible' && (!ghControleRef.current || Date.now() - ghControleRef.current > 300_000)) {
        void verversGhLaatste();
      }
    };
    document.addEventListener('visibilitychange', bijTerugkeer);
    return () => {
      document.removeEventListener('visibilitychange', bijTerugkeer);
    };
  }, [verversGhLaatste, gecoordineerd, bronTab]);

  const vorigGhSyncTick = useRef(syncTick);
  useEffect(() => {
    if (!gecoordineerd || vorigGhSyncTick.current === syncTick) return;
    vorigGhSyncTick.current = syncTick;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (bronTab === 'github' && (!ghControleRef.current || Date.now() - ghControleRef.current > 180_000)) {
      void verversGhLaatste();
    }
  }, [gecoordineerd, syncTick, bronTab, verversGhLaatste]);

  const verversTgStand = useCallback(async (flits = false): Promise<void> => {
    if (tgInFlightRef.current) return;
    tgInFlightRef.current = true;
    setTgLaadt(true);
    setTgFout('');
    try {
      const r = (await api.post('/api/owner/uitrol/telegram/stand', context)).data as TelegramStandOverzicht;
      setTgStand(r);
      tgControleTijdRef.current = Date.now();
      if (flits) {
        setTgKlaarFlits(true);
        window.setTimeout(() => setTgKlaarFlits(false), 3000);
      }
    } catch (e) {
      setTgFout(foutCode(e) || 'TELEGRAM_NIET_BEREIKBAAR');
    } finally {
      tgInFlightRef.current = false;
      setTgLaadt(false);
    }
  }, [context]);

  useEffect(() => {
    if (bronTab !== 'telegram') return;
    if (!tgStand && !tgLaadt) {
      void verversTgStand();
    }
  }, [bronTab, tgStand, tgLaadt, verversTgStand]);

  const vorigTgSyncTick = useRef(syncTick);
  useEffect(() => {
    if (!gecoordineerd || vorigTgSyncTick.current === syncTick) return;
    vorigTgSyncTick.current = syncTick;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (bronTab === 'telegram' && Date.now() - tgControleTijdRef.current > 45_000) {
      void verversTgStand();
    }
  }, [gecoordineerd, syncTick, bronTab, verversTgStand]);

  // UITROL-003: вибір версії зі списку uitgavenLijst працює миттєво локально (0 запитів у GitHub).
  // Запит на сервер іде лише при ручному вводі невідомої мітки, якої немає в уже завантаженому списку.
  useEffect(() => {
    const tag = ghTag.trim();
    if (!tag) return undefined;
    const bekend = ghLaatsteRef.current?.uitgaven?.some((u) => u.versie === tag || u.tag === tag);
    if (bekend) return undefined;
    const t = window.setTimeout(() => { void verversGhLaatste(tag, false); }, 450);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghTag]);

  // Швидке опитування (кожні 700 мс) під час активного завантаження/перевірки з GitHub та безперервний перехід до кроку 4 (Схвалення) без паузи
  const vorigGhBezigVersie = useRef<string>('');
  useEffect(() => {
    if (ghBezig) {
      setGhAchtergrondFout('');
      const actV = ghBezig.versie || ghBezig.tag || '';
      vorigGhBezigVersie.current = actV;
      if (actV && ghOvergangVersie !== actV) {
        setGhOvergangVersie(actV);
      }
      const t = window.setInterval(() => {
        if (!document.hidden) void verversServerAchtergrondStand(true);
      }, 700);
      return () => window.clearInterval(t);
    }
    if (vorigGhBezigVersie.current) {
      const doelVersie = vorigGhBezigVersie.current;
      vorigGhBezigVersie.current = '';
      setGhOvergangVersie(doelVersie);
      void Promise.all([
        laden(),
        api.post('/api/owner/uitrol/github/ontvangst/stand', context).catch(() => null),
      ])
        .then(([, ontR]) => {
          const lijst = Array.isArray((ontR as { data?: { ontvangen?: Array<Record<string, unknown>> } } | null)?.data?.ontvangen)
            ? ((ontR as { data: { ontvangen: Array<Record<string, unknown>> } }).data.ontvangen)
            : [];
          const rec = lijst.find((x) => String(x.versie || '') === doelVersie || String(x.tag || '') === doelVersie);
          const st = rec ? String(rec.status || '') : '';
          if (rec && (st === 'fout' || st === 'voorcontrole_mislukt' || st === 'geweigerd')) {
            setGhOvergangVersie('');
            const code = String(rec.foutCode || st || 'GITHUB_FOUT');
            const detail = lang === 'uk' ? String(rec.samenvattingUk || '') : String(rec.samenvattingNl || '');
            setGhAchtergrondFout(detail ? `${code}: ${detail}` : code);
          }
          return verversGhLaatste('', true);
        })
        .finally(() => {
          window.setTimeout(() => setGhOvergangVersie(''), 600);
        });
    }
    return undefined;
  }, [context, ghBezig, ghOvergangVersie, laden, lang, verversGhLaatste]);

  // Коли під час або одразу після ghOvergangVersie у списку пропозицій з'являється нова пропозиція 'wacht-op-goedkeuring' — миттєво відкриваємо її для схвалення
  useEffect(() => {
    if (!ghOvergangVersie && !vorigGhBezigVersie.current) return;
    const doelV = ghOvergangVersie || vorigGhBezigVersie.current;
    const wachtVoorstel = data.voorstellen.find(
      (v) => v.status === 'wacht-op-goedkeuring' && (!doelV || v.versie === doelV || doelV.includes(v.versie)),
    );
    if (wachtVoorstel) {
      if (nieuwId !== wachtVoorstel.id) {
        setNieuwId(wachtVoorstel.id);
        onNieuwId(wachtVoorstel.id);
      }
      setGhOvergangVersie('');
    }
  }, [data.voorstellen, ghOvergangVersie, nieuwId, onNieuwId, setNieuwId]);

  // Problemen: wat tar-lezen vond + «niet nieuwer dan de actieve versie» vóórdat het pakket als voorstel op de server staat.
  // Zodra dit pakket zelf al als voorstel op de server staat (`nieuw`, of een zojuist geïnstalleerd voorstel met dezelfde sha256),
  // mag stap 2 na de installatie niet achteraf op rood springen met «Цей самий пакет уже встановлено».
  const alDitPakketOpServer = useMemo(
    () => !!nieuw || !!(analyse?.sha256 && data.voorstellen.some((v) => v.sha256 === analyse.sha256 && (v.status === 'goedgekeurd' || v.status === 'geinstalleerd'))),
    [nieuw, analyse?.sha256, data.voorstellen],
  );
  // Vereisten die blokkeren (niveau «fout») gelden als probleem: dan geen upload en geen verkeer.
  const vereistenBlokkeren = !alDitPakketOpServer && !!vereisten && vereisten.klaar && !vereisten.ok;
  const vereistenWachten = !alDitPakketOpServer && (vereistenBezig || (!!vereisten && !vereisten.klaar));
  const problemen = useMemo(() => {
    const p = [...(analyse?.info.problemen || [])];
    if (vereistenBlokkeren) p.push('VEREISTEN_NIET_VOLDAAN');
    if (!alDitPakketOpServer && analyse && analyse.info.versie && /^\d{8}-\d{6}$/.test(analyse.info.versie) && actieveVersie && !(analyse.info.versie > actieveVersie) && !p.includes('NIET_NIEUWER')) p.push('NIET_NIEUWER');
    return p;
  }, [alDitPakketOpServer, analyse, actieveVersie, vereistenBlokkeren]);
  // De kaart «Перевірка вимог» toont de reden zelf (met banner); in de gewone probleemlijst zou ze dubbel staan.
  const zichtbareProblemen = problemen.filter((p) => p !== 'VEREISTEN_NIET_VOLDAAN');

  const inServerVoorcontrole = Boolean((ghOvergang.actief && ghOvergang.knoop === 'controle') || (voortgang === 100 && busy === 'pakket') || Boolean(tgOvergangVersie && !nieuw) || (serverCheck && !serverCheck.ok));
  const actief: StapId = nieuw ? (nieuw.status === 'wacht-op-goedkeuring' ? 'goedkeuren' : 'installeren')
    : inServerVoorcontrole ? 'controle'
    : ghBezig || ghOvergang.actief || ghAfgebrokenDeel ? 'upload'
    : !bestand || !soort || !soort.ok || bezigLezen || !analyse || problemen.length || vereistenWachten ? 'bestand'
    : 'upload';
  const idx = STAPPEN.findIndex((s) => s.id === actief);
  const eindStand = !!nieuw && EINDE.includes(nieuw.status);

  useEffect(() => {
    if (!tgOvergangVersie) return;
    const match = data.voorstellen.find(
      (v) =>
        (v.status === 'wacht-op-goedkeuring' || v.status === 'goedgekeurd') &&
        (v.id === nieuwId || (tgOvergangShaRef.current && v.sha256 === tgOvergangShaRef.current) || v.versie === tgOvergangVersie),
    );
    if (match) {
      if (nieuwId !== match.id) {
        setNieuwId(match.id);
        onNieuwId(match.id);
      }
      tgOvergangShaRef.current = '';
      setTgOvergangVersie('');
    }
  }, [data.voorstellen, nieuwId, onNieuwId, setNieuwId, tgOvergangVersie]);

  useEffect(() => {
    if (!nieuw || !hervatMeta) return;
    const nieuwSamenvatting = nieuw.wijzigingen || nieuw.pakketMeta?.samenvatting || '';
    const nieuwManifest = nieuw.pakketMeta?.manifest || null;
    const mistCommit = Boolean(nieuw.commit && !analyse?.info.commit);
    const mistAuteur = Boolean(nieuw.pakketMeta?.auteur && !analyse?.info.auteur);
    const mistAgent = Boolean(nieuw.pakketMeta?.agent && !analyse?.info.agent);
    const mistBestanden = Boolean(nieuw.pakketMeta?.bestanden && !analyse?.info.bestanden);
    const mistTekst = Boolean(nieuwSamenvatting && !analyse?.info.samenvatting);
    const mistManifest = Boolean(nieuwManifest && !analyse?.info.manifest);
    if (
      !analyse ||
      (analyse.sha256 === nieuw.sha256 && (mistCommit || mistAuteur || mistAgent || mistBestanden || mistTekst || mistManifest))
    ) {
      setAnalyse({
        info: {
          versie: nieuw.versie,
          commit: nieuw.commit || analyse?.info.commit || '',
          bovenmap: '',
          bestanden: nieuw.pakketMeta?.bestanden || analyse?.info.bestanden || 0,
          installer: true,
          auteur: nieuw.pakketMeta?.auteur || analyse?.info.auteur || '',
          agent: nieuw.pakketMeta?.agent || analyse?.info.agent || '',
          samenvatting: nieuwSamenvatting || analyse?.info.samenvatting || '',
          tests: null,
          manifest: nieuwManifest || analyse?.info.manifest || null,
          manifestFouten: [],
          basis: null,
          ontwikkelArchief: null,
          migraties: [],
          migratieSql: new Map(),
          problemen: [],
        },
        sha256: nieuw.sha256 || analyse?.sha256 || '',
      });
    }
  }, [nieuw, hervatMeta, analyse, setAnalyse]);

  const wis = useCallback(() => {
    wisLokaleUpload(); onNieuwId('');
    setHersteldBanner(null);
    setTgOvergangVersie('');
    void wisUploadConcept();
    vereistenRun.current++; setVereisten(null); setVereistenFout(''); setVereistenBezig(false);
    if (invoer.current) invoer.current.value = '';
  }, [onNieuwId]);

  const startVereisten = useCallback((f: File, a: { info: PakketInfo; sha256: string }, leesMs: number) => {
    const run = ++vereistenRun.current;
    setVereisten(null); setVereistenFout(''); setVereistenBezig(true);
    void vereistenControleren(context, { info: a.info, sha256: a.sha256, bestand: f, leesMs }, (ant) => { if (vereistenRun.current === run) setVereisten(ant); }, () => vereistenRun.current !== run)
      // Kan de site de vereisten niet controleren (oude server, netwerk), dan blokkeert dat NIET: root controleert alles bij de
      // installatie opnieuw en probeert de migraties als eerste stap. De gebruiker ziet wel eerlijk dat de controle niet liep.
      .catch((e) => { if (vereistenRun.current === run) setVereistenFout(foutCode(e) || 'VEREISTEN_NIET_BEREIKBAAR'); })
      .finally(() => { if (vereistenRun.current === run) setVereistenBezig(false); });
  }, [context]);

  // UPD-012: при монтуванні відновлюємо обраний архів із IndexedDB, якщо смартфон вивантажив вкладку під час переходу в Telegram.
  useEffect(() => {
    if (herstelPoging.current || bestand) return;
    herstelPoging.current = true;
    let actiefEffect = true;
    void (async () => {
      const concept = await leesUploadConcept(data.ik?.id || undefined);
      if (!actiefEffect || !concept) return;
      const bestaand = concept.voorstelId ? data.voorstellen.find((v) => v.id === concept.voorstelId) : undefined;
      if (bestaand && (bestaand.status === 'wacht-op-goedkeuring' || bestaand.status === 'goedgekeurd' || bestaand.status === 'geinstalleerd')) {
        void wisUploadConcept();
        if (bestaand.status === 'wacht-op-goedkeuring') {
          setNieuwId(bestaand.id);
          onNieuwId(bestaand.id);
        }
        return;
      }
      if (!concept.bestand) {
        setBronTab('lokaal');
        setHersteldBanner({ naam: concept.bestandNaam, heeftBestand: false, versie: concept.versie, voortgang: concept.voortgang });
        return;
      }
      setBronTab('lokaal');
      const f = concept.bestand;
      setBestand(f);
      zetLokaalDeel({
        versie: concept.versie,
        voorstelId: concept.voorstelId,
        verzonden: concept.verzonden,
        voortgang: concept.voortgang > 0 && concept.voortgang < 100 ? concept.voortgang : null,
      });
      setHersteldBanner({ naam: concept.bestandNaam, heeftBestand: true, versie: concept.versie, voortgang: concept.voortgang });
      try {
        const s = herkenBestand(f.name, await bestandKop(f));
        if (!actiefEffect) return;
        setSoort(s);
        if (!s.ok || f.size > maxBytes) return;
        setBezigLezen(true);
        const t0 = performance.now();
        let a: { info: PakketInfo; sha256: string };
        try {
          a = await leesPakket(f);
          if (actiefEffect) setAnalyse(a);
        } finally {
          if (actiefEffect) setBezigLezen(false);
        }
        if (actiefEffect && !a.info.problemen.length) startVereisten(f, a, performance.now() - t0);
      } catch {
        if (actiefEffect) {
          setBezigLezen(false);
          void wisUploadConcept();
        }
      }
    })();
    return () => { actiefEffect = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.ik?.id, bestand]);

  // UPD-012: коли пакет перейшов на етап схвалення, чернетка в IndexedDB більше не потрібна.
  useEffect(() => {
    if (nieuw?.status === 'wacht-op-goedkeuring') {
      void wisUploadConcept();
    }
  }, [nieuw?.status]);

  // Tabblad gesloten of pagina verlaten tijdens het uploaden: de poging wordt nog gemeld, maar EERLIJK — zonder reden. De browser
  // weet op dat moment niets meer dan dat er is afgebroken; de geschiedenis mag daar geen oorzaak bij verzinnen (punt 6, eigenaar).
  useEffect(() => {
    const weg = () => { const l = lopend.current; if (!l) return; lopend.current = null; meldAfbreking(context, { etappe: 'uploaden', code: '', ...l }); };
    window.addEventListener('pagehide', weg);
    return () => { window.removeEventListener('pagehide', weg); };
  }, [context]);

  // Na afloop (geïnstalleerd, mislukt, afgewezen…) maakt de wizard zich na 30 s zelf leeg en wacht op het volgende bestand.
  useEffect(() => { if (!eindStand) return undefined; const t = window.setTimeout(wis, 30_000); return () => window.clearTimeout(t); }, [eindStand, nieuw?.id, wis]);

  const kies = useCallback(async (f: File | null) => {
    if (!f) { wis(); return; }
    setHersteldBanner(null);
    setBestand(f); setSoort(null); setAnalyse(null); setNieuwId(''); onNieuwId(''); setVoortgang(null); setServerCheck(null); setLeesfout(null);
    vereistenRun.current++; setVereisten(null); setVereistenFout(''); setVereistenBezig(false);
    try {
      const s = herkenBestand(f.name, await bestandKop(f));
      setSoort(s);
      if (!s.ok) return;
      if (f.size > maxBytes) { setAnalyse({ info: { versie: '', commit: '', bovenmap: '', bestanden: 0, installer: false, auteur: '', agent: '', samenvatting: '', tests: null, manifest: null, manifestFouten: [], basis: null, ontwikkelArchief: null, migraties: [], migratieSql: new Map(), problemen: ['TE_GROOT'] }, sha256: '' }); return; }
      void bewaarUploadConcept({ accountId: data.ik?.id || '', bestand: f, bestandNaam: f.name, grootte: f.size, lastModified: f.lastModified || 0, versie: '', sha256: '', soort: s.label || 'tar.gz', voorstelId: '', verzonden: 0, voortgang: 0, opgeslagenOp: Date.now() });
      setBezigLezen(true);
      const t0 = performance.now();
      let a: { info: PakketInfo; sha256: string };
      try { a = await leesPakket(f); setAnalyse(a); } finally { setBezigLezen(false); }
      void bewaarUploadConcept({ accountId: data.ik?.id || '', bestand: f, bestandNaam: f.name, grootte: f.size, lastModified: f.lastModified || 0, versie: a.info.versie, sha256: a.sha256, soort: s.label || 'tar.gz', voorstelId: '', verzonden: 0, voortgang: 0, opgeslagenOp: Date.now() });
      // UITROL-001: de vereisten (incl. de proef van nieuwe migraties op een wegwerpkopie) lopen METEEN na het lokale lezen,
      // vóór er één byte van het archief over het netwerk gaat. Alleen als het pakket lokaal al in orde is.
      if (!a.info.problemen.length) startVereisten(f, a, performance.now() - t0);
    } catch (e) {
      if (!isLeesfout(e)) throw e;
      // De browser kon het gekozen bestand niet (meer) lezen. Zonder dit bleef de stap «Перевірка» hangen en kwam de
      // DOMException als onbekende code bij de gebruiker terecht.
      setBezigLezen(false); setSoort(null); setAnalyse(null);
      setBronTab('lokaal');
      setLeesfout({ code: bestandLeesfoutCode(e), procent: null, verstuurd: 0 });
      // Er is nog geen voorstel op de server (het lezen brak af vóór «voorstel/begin»), dus zonder deze melding bleef er NIETS
      // in de geschiedenis staan. Versie en sha256 zijn hier meestal nog onbekend; de etappe en de reden zijn dat niet.
      meldAfbreking(context, { etappe: 'lezen', code: bestandLeesfoutCode(e), bestand: f.name, bytes: f.size });
    }
  }, [maxBytes, onNieuwId, wis, context, startVereisten, data.ik?.id]);

  // ---- upload (stukken met herhaling; hervatten waar de server bleef)
  const stuurStuk = async (id: string, offset: number, deel: Uint8Array): Promise<number> => {
    for (let poging = 1; ; poging++) {
      try { return Number(((await api.post('/api/uitrol/voorstel/stuk', { ...context, id, offset, data: naarBase64(deel) })).data as { ontvangen: number }).ontvangen); }
      catch (e) {
        const code = foutCode(e);
        if (code === 'OFFSET_ONJUIST') {
          const st = (await api.post('/api/uitrol/voorstel/status', { ...context, id })).data as { voorstellen: Array<{ id: string; ontvangen: number }> };
          const n = st.voorstellen.find((v) => v.id === id)?.ontvangen;
          if (typeof n === 'number') return n;
        }
        if (poging >= 5 || GEEN_HERHALING.includes(code)) throw e;
        await WACHT(1000 * 2 ** (poging - 1));
      }
    }
  };
  const uploaden = () => { if (!bestand || !analyse || problemen.length || vereistenWachten || !data.ik) return; setHervatWens(false); uploadAfbreken.current = false; void doe('pakket', async () => {
    const f = bestand, a = analyse; setServerCheck(null); setLeesfout(null);
    // Goedkope controle (512 bytes van de schijf, geen netwerk) vóór «voorstel/begin»: is het bestand NU nog leesbaar? Zonder
    // deze controle maakt de server eerst een voorstel aan (dat dan als «uploaden» blijft hangen, max. 3 open voorstellen) en
    // breekt het lezen pas daarna af. Hiermee hoort de eigenaar het vóór de eerste byte netwerkverkeer.
    try { await leesKop(f, 512); }
    catch (e) {
      if (!isLeesfout(e)) throw e;
      setLeesfout({ code: bestandLeesfoutCode(e), procent: hervatbaar && f.size ? Math.round(((hervatbaar.ontvangen || 0) / f.size) * 100) : null, verstuurd: hervatbaar?.ontvangen || 0 });
      // Versie en sha256 zijn hier WEL bekend (de browser las ze uit het archief), ook als er nog geen voorstel op de server is.
      meldAfbreking(context, { etappe: 'lezen', code: bestandLeesfoutCode(e), voorstelId: hervatbaar?.id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: hervatbaar?.ontvangen || 0, bestand: f.name });
      throw e;
    }
    // UITROL-003: для власника сервер сам визначає право завантаження в /api/uitrol/voorstel/begin без додаткового step-up #1.
    let id: string; let offset: number; let maxStuk: number;
    if (hervatbaar) { id = hervatbaar.id; offset = hervatbaar.ontvangen || 0; maxStuk = data.limieten.maxStuk || 512 * 1024; }
    else {
      let begin: { id: string; maxStuk: number };
      // tests komen uit TESTRESULTATEN in het pakket (src/platform/tar-lezen.ts); tot 29.10.2026 stond hier altijd «{}» en
      // waarschuwde de voorcontrole bij elke upload «de voorbereider meldde geen testresultaten».
      try { begin = (await api.post('/api/uitrol/voorstel/begin', { ...context, version: a.info.versie, bytes: f.size, sha256: a.sha256, commit: a.info.commit || undefined, changelog: a.info.samenvatting.slice(0, 8000), tests: a.info.tests ? { geslaagd: a.info.tests.geslaagd, mislukt: a.info.tests.mislukt, samenvatting: a.info.tests.samenvatting } : {} })).data as { id: string; maxStuk: number }; }
      // Ook een weigering vóór de eerste byte (TE_VEEL_OPEN, VERSIE_BESTAAT_AL, netwerk) is een poging: etappe «begin».
      catch (e) { meldAfbreking(context, { etappe: 'begin', code: foutCode(e) || '', versie: a.info.versie, sha256: a.sha256, bytes: f.size, bestand: f.name }); throw e; }
      id = begin.id; offset = 0; maxStuk = begin.maxStuk || 512 * 1024;
    }
    const stuk = Math.min(maxStuk, data.limieten.maxStuk || 512 * 1024);
    const startPct = Math.round((offset / f.size) * 100);
    const accountId = data.ik?.id || '';
    const soortLabel = soort?.label || 'tar.gz';
    setUploadStartMs(Date.now());
    zetLokaalDeel({ bezigUpload: true, voorstelId: id, versie: a.info.versie, bestandNaam: f.name, grootte: f.size });
    setVoortgang(startPct); setVerzonden(offset);
    void bewaarUploadConcept({ accountId, bestand: f, bestandNaam: f.name, grootte: f.size, lastModified: f.lastModified || 0, versie: a.info.versie, sha256: a.sha256, soort: soortLabel, voorstelId: id, verzonden: offset, voortgang: startPct, opgeslagenOp: Date.now() });
    let laatstBewaardPct = startPct;
    let laatstBewaardOp = Date.now();
    meldLokaleUploadVoortgang({ versie: a.info.versie, bestandNaam: f.name, pct: startPct, verzonden: offset, bytes: f.size });
    lopend.current = { voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name };
    try {
    while (offset < f.size) {
      // Lezen van de schijf staat BINNEN de bescherming: hier vloog de DOMException (NotReadableError) er vroeger rauw uit.
      // De voortgang blijft bewaard: de server houdt `ontvangen` vast, dus dezelfde keuze gaat verder bij dezelfde offset.
      let deel: Uint8Array;
      try { deel = await leesDeel(f, offset, Math.min(f.size, offset + stuk)); }
      catch (e) {
        if (!isLeesfout(e)) throw e;
        setLeesfout({ code: bestandLeesfoutCode(e), procent: Math.round((offset / f.size) * 100), verstuurd: offset });
        await laden();
        // Dit is precies het geval van 20.10.2026: de server heeft al een deel, maar zag de afbreking zelf NIET. Melden, met
        // het voorstel, de etappe en de bereikte offset — dan staat de poging in de geschiedenis en is «Продовжити» mogelijk.
        meldAfbreking(context, { etappe: 'uploaden', code: bestandLeesfoutCode(e), voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name });
        lopend.current = null;
        throw e;
      }
      if (uploadAfbreken.current || isUploadAfgebroken()) {
        uploadAfbreken.current = false;
        meldAfbreking(context, { etappe: 'uploaden', code: 'GEANNULEERD', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name });
        try { await api.post('/api/uitrol/voorstel/annuleren', { ...context, id }); } catch { /* al weg of al afgesloten: dan ruimt de server het zelf op */ }
        lopend.current = null; wis(); await laden();
        return tr(lang, `Завантаження ${a.info.versie} скасовано на ${Math.round((offset / f.size) * 100)} %. На сервері нічого не лишилося.`, `Upload van ${a.info.versie} geannuleerd bij ${Math.round((offset / f.size) * 100)} %. Er bleef niets op de server achter.`);
      }
      try { offset = await stuurStuk(id, offset, deel); }
      catch (e) {
        meldAfbreking(context, { etappe: 'uploaden', code: foutCode(e) || '', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name });
        lopend.current = null;
        await laden(); throw new Error(`UPLOAD_ONDERBROKEN|${foutCode(e) || 'ONBEKEND'}|${Math.round((offset / f.size) * 100)}`);
      }
      const pct = Math.round((offset / f.size) * 100);
      setVoortgang(pct); setVerzonden(offset);
      const nu = Date.now();
      if (pct >= 100 || pct - laatstBewaardPct >= 5 || nu - laatstBewaardOp >= 2000) {
        laatstBewaardPct = pct;
        laatstBewaardOp = nu;
        void bewaarUploadConcept({ accountId, bestand: f, bestandNaam: f.name, grootte: f.size, lastModified: f.lastModified || 0, versie: a.info.versie, sha256: a.sha256, soort: soortLabel, voorstelId: id, verzonden: offset, voortgang: pct, opgeslagenOp: nu });
      }
      meldLokaleUploadVoortgang({ versie: a.info.versie, bestandNaam: f.name, pct, verzonden: offset, bytes: f.size });
      lopend.current = { voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: offset, bestand: f.name };
    }
    let kl: { status: string; voorcontrole?: VoorcontroleUit };
    try { kl = (await api.post('/api/uitrol/voorstel/klaar', { ...context, id })).data as { status: string; voorcontrole?: VoorcontroleUit }; }
    catch (e) { meldAfbreking(context, { etappe: 'klaar', code: foutCode(e) || '', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: f.size, bestand: f.name }); throw e; }
    if (kl.status === 'afgebroken') {
      setServerCheck(kl.voorcontrole || null);
      // De site wees het pakket na het uploaden zelf af: ook dat is een poging die niet tot installatie kwam.
      meldAfbreking(context, { etappe: 'voorcontrole', code: 'VOORCONTROLE_MISLUKT', voorstelId: id, versie: a.info.versie, sha256: a.sha256, bytes: f.size, verstuurd: f.size, bestand: f.name });
      await laden(); throw new Error('VOORCONTROLE_MISLUKT');
    }
    void wisUploadConcept();
    setHersteldBanner(null);
    setNieuwId(id); onNieuwId(id);
    await laden();
    void verversServerAchtergrondStand();
    return tr(lang, `Пакет ${a.info.versie} завантажено й перевірено сайтом. Він нічого не встановлює, доки ви не схвалите його ключ доступу.`, `Pakket ${a.info.versie} geüpload en door de site gecontroleerd. Het installeert niets tot u het met uw passkey goedkeurt.`);
    } finally { lopend.current = null; setUploadStartMs(null); zetLokaalDeel({ bezigUpload: false }); meldLokaleUploadVoortgang(null); }
  }).finally(() => setVoortgang(null)); };

  const githubAchtergrondOphalen = (hervatOntvangstId?: string, explicieteTag?: string) => {
    const gekozenTag = (explicieteTag ?? ghTag).trim() || (ghLaatste?.tag || undefined);
    const doelV = gekozenTag || ghLaatste?.versie || '';
    if (doelV) setGhOvergangVersie(doelV);
    setUploadStartMs(Date.now());
    setGhAfgebrokenDeel(null);
    void doe('gh-achtergrond', async () => {
      try {
        const r = await startGithubAchtergrondUpload(context, { tag: gekozenTag, hervatOntvangstId });
        if (r.tag && r.tag !== 'latest') setGhOvergangVersie(r.tag);
        setGhTag('');
        return tr(lang, `Завантаження випуску ${r.tag || ghLaatste?.versie || 'останнього'} із GitHub запущено. Поступ, таймер і кнопка скасування відображаються нижче на спільній шкалі.`, `Ophalen van release ${r.tag || ghLaatste?.versie || 'nieuwste'} uit GitHub is gestart. Voortgang, timer en annuleerknop staan hieronder op de gedeelde balk.`);
      } catch (e) {
        setGhOvergangVersie('');
        throw e;
      }
    });
  };

  const githubAnnuleren = (ontvangstId?: string, wisDeel = false) => { void doe('gh-annuleer', async () => {
    setGhOvergangVersie('');
    const r = await annuleerGithubAchtergrondUpload(context, { ontvangstId, wisDeel });
    const item = r.geannuleerd?.[0];
    if (!wisDeel && item && item.ontvangenBytes > 0) {
      setGhAfgebrokenDeel(item);
      return tr(lang, `Завантаження ${item.versie || item.tag} із GitHub зупинено на ${item.pct} % (${mb(item.ontvangenBytes)}). Ви можете продовжити з місця зупинки або скасувати повністю.`, `Ophalen van ${item.versie || item.tag} uit GitHub gestopt op ${item.pct} % (${mb(item.ontvangenBytes)}). U kunt verdergaan vanaf het stoppunt of volledig wissen.`);
    }
    setGhAfgebrokenDeel(null);
    void verversGhLaatste();
    return tr(lang, 'Завантаження з GitHub скасовано.', 'Ophalen uit GitHub geannuleerd.');
  }); };

  const annuleren = (id: string) => void doe(`annuleer-${id}`, async () => { await api.post('/api/uitrol/voorstel/annuleren', { ...context, id }); if (id === nieuwId) wis(); return tr(lang, 'Пакет скасовано.', 'Pakket geannuleerd.'); });

  // ---- UITROL-002: hervatten zonder upload. De server rekent de sha256 van het bewaarde archief opnieuw uit, herhaalt de voorcontrole
  // en maakt een NIEUW voorstel (wacht-op-goedkeuring): de passkey is dus weer nodig — elke installatie wordt apart goedgekeurd.
  // EXT095-001: pijplijn-stand van de server (geïnstalleerd, actief, afgewezen met reden) — zichtbaar, niets stil verloren.
  type PijplijnItem = { id: string; versie: string; status: string; commit: string; code: string; tijd: string };
  type PijplijnAlle = { versie: string; status: string; code?: string };
  const [ghLijstH, setGhLijstH] = useState(190);
  const lijstSleep = useRef<{ y: number; h: number } | null>(null);
  const statusIcoon = (i: VersieStatus['icoon']) => (i === 'check' ? <CheckCircle2 aria-hidden='true' /> : i === 'history' ? <History aria-hidden='true' /> : i === 'x' ? <XCircle aria-hidden='true' /> : i === 'ban' ? <Ban aria-hidden='true' /> : i === 'clock' ? <Clock aria-hidden='true' /> : i === 'server' ? <Server aria-hidden='true' /> : i === 'skip' ? <SkipForward aria-hidden='true' /> : i === 'new' ? <Sparkles aria-hidden='true' /> : <Merk merk='github' maat={15} vorm='gliefje' />);
  const [conflictKeuze, setConflictKeuze] = useState<'herbouwen' | 'parallel' | null>(null);
  const [conflictOpmerking, setConflictOpmerking] = useState('');
  // UITROL-003: формуємо pijplijn безпосередньо з data.voorstellen (який вже повернув overzicht), без зайвого POST /api/owner/uitrol/pijplijn на кожному опитуванні.
  const pijplijn = useMemo(() => {
    const lijst: PijplijnItem[] = data.voorstellen.map((v) => ({
      id: v.id,
      versie: v.versie,
      status: v.status,
      commit: v.commit || '',
      code: String(v.uitkomstCode || ''),
      tijd: v.bijgewerktOp || v.aangemaaktOp || '',
    }));
    const geinstalleerd = lijst.find((v) => v.status === 'geinstalleerd') || null;
    return {
      alle: lijst.map((v): PijplijnAlle => ({ versie: v.versie, status: v.status, code: v.code })),
      geinstalleerd,
      actief: lijst.filter((v) => ['uploaden', 'wacht-op-goedkeuring', 'goedgekeurd'].includes(v.status)),
      afgewezen: lijst.filter((v) => ['afgewezen', 'geweigerd', 'mislukt', 'afgebroken', 'verlopen'].includes(v.status)).slice(0, 20),
    };
  }, [data.voorstellen]);
  const hervatten = (v: Voorstel) => { if (!data.ik) return; uploadAfbreken.current = false; void doe('pakket', async () => {
    setServerCheck(null); setLeesfout(null);
    // UITROL-003: сервер сам перевіряє права власника без повторного step-up #1 на /voorbereiders/toevoegen.
    let kl: { id: string; status: string; voorcontrole?: VoorcontroleUit };
    try { kl = (await api.post('/api/uitrol/voorstel/hervat', { ...context, id: v.id, sha256: v.sha256, ...(conflictKeuze === 'parallel' ? { parallelOpmerking: conflictOpmerking.trim() } : {}) })).data as { id: string; status: string; voorcontrole?: VoorcontroleUit }; }
    catch (e) {
      // Archief weg of veranderd: de lijst wordt ververst (pakketAanwezig valt weg) en de gewone upload blijft over.
      meldAfbreking(context, { etappe: 'begin', code: foutCode(e) || '', voorstelId: v.id, versie: v.versie, sha256: v.sha256, bytes: v.bytes, bestand: bestand?.name || `mijn-ruimte-${v.versie}.tar.gz` });
      await laden(); throw e;
    }
    if (!bestand) {
      // Zonder gekozen bestand toont de wizard de gegevens van het bewaarde archief (naam, grootte, versie, commit, beschrijving).
      const naam = `mijn-ruimte-${v.versie}.tar.gz`;
      setBestand(new File([], naam)); setSoort(herkenBestand(naam, new Uint8Array([0x1f, 0x8b]))); setHervatMeta({ bytes: v.bytes, naam });
      setAnalyse({ info: { versie: v.versie, commit: v.commit || '', bovenmap: '', bestanden: v.pakketMeta?.bestanden || 0, installer: true, auteur: v.pakketMeta?.auteur || '', agent: v.pakketMeta?.agent || '', samenvatting: v.wijzigingen || v.pakketMeta?.samenvatting || '', tests: null, manifest: v.pakketMeta?.manifest || null, manifestFouten: [], basis: null, ontwikkelArchief: null, migraties: [], migratieSql: new Map(), problemen: [] }, sha256: v.sha256 });
    }
    if (kl.status === 'afgebroken') {
      setServerCheck(kl.voorcontrole || null);
      meldAfbreking(context, { etappe: 'voorcontrole', code: 'VOORCONTROLE_MISLUKT', voorstelId: kl.id, versie: v.versie, sha256: v.sha256, bytes: v.bytes, verstuurd: v.bytes, bestand: bestand?.name || `mijn-ruimte-${v.versie}.tar.gz` });
      await laden(); throw new Error('VOORCONTROLE_MISLUKT');
    }
    void wisUploadConcept();
    setHersteldBanner(null);
    setNieuwId(kl.id); onNieuwId(kl.id);
    await laden();
    return tr(lang, `Архів ${v.versie} узято з сервера без повторного завантаження і перевірено. Схваліть його ключ доступу — і встановлення продовжиться.`, `Archief ${v.versie} is van de server genomen zonder nieuwe upload en gecontroleerd. Keur het goed met uw passkey — dan gaat de installatie verder.`);
  }); };
  const tgNaarVoorstel = (item: TelegramArchiefItem) => {
    if (!data.ik || tgVoorbereidId) return;
    setTgVoorbereidId(item.id);
    void doe(`tg-voorstel-${item.id}`, async () => {
      setServerCheck(null);
      setLeesfout(null);
      tgOvergangShaRef.current = item.origineelSha256 || '';
      setTgOvergangVersie(item.versie);
      try {
        const r = (
          await api.post(`/api/owner/uitrol/telegram/archief/${encodeURIComponent(item.id)}/naar-voorstel`, context)
        ).data as TelegramNaarVoorstelAntwoord;
        const naam = r.bestandsnaam || `mijn-ruimte-${item.versie}.tar.gz`;
        const grootteBytes = Number(r.grootteBytes || item.origineelBytes || 0);
        const sha = r.sha256 || item.origineelSha256 || '';
        tgOvergangShaRef.current = sha;
        if (r.voorcontrole && !r.voorcontrole.ok) {
          setServerCheck(r.voorcontrole);
          tgOvergangShaRef.current = '';
          setTgOvergangVersie('');
          await laden();
          throw new Error('VOORCONTROLE_MISLUKT');
        }
        const targetId = r.voorstelId || r.voorstelSleutel || '';
        const bestaand = data.voorstellen.find((v) => (targetId && v.id === targetId) || (sha && v.sha256 === sha));
        setBestand(new File([], naam));
        setSoort(herkenBestand(naam, new Uint8Array([0x1f, 0x8b])));
        setHervatMeta({ bytes: grootteBytes, naam });
        setAnalyse({
          info: {
            versie: item.versie,
            commit: bestaand?.commit || '',
            bovenmap: '',
            bestanden: bestaand?.pakketMeta?.bestanden || 0,
            installer: true,
            auteur: bestaand?.pakketMeta?.auteur || '',
            agent: bestaand?.pakketMeta?.agent || '',
            samenvatting: bestaand?.wijzigingen || bestaand?.pakketMeta?.samenvatting || '',
            tests: null,
            manifest: bestaand?.pakketMeta?.manifest || null,
            manifestFouten: [],
            basis: null,
            ontwikkelArchief: null,
            migraties: [],
            migratieSql: new Map(),
            problemen: [],
          },
          sha256: sha,
        });
        void wisUploadConcept();
        setHersteldBanner(null);
        if (targetId) {
          setNieuwId(targetId);
          onNieuwId(targetId);
        }
        await laden();
        if (r.voorstelId) {
          tgOvergangShaRef.current = '';
          setTgOvergangVersie('');
        }
        const berichtTekst =
          typeof r.bericht === 'string'
            ? r.bericht
            : r.bericht
              ? (lang === 'uk' ? r.bericht.uk : r.bericht.nl) || r.bericht.uk || r.bericht.nl || ''
              : '';
        return (
          berichtTekst ||
          tr(
            lang,
            `Архів ${item.versie} з Telegram підготовлено до встановлення та перевірено. Схваліть його ключем доступу.`,
            `Telegram-archief ${item.versie} is voorbereid en gecontroleerd. Keur goed met uw passkey.`,
          )
        );
      } catch (e) {
        tgOvergangShaRef.current = '';
        setTgOvergangVersie('');
        throw e;
      } finally {
        setTgVoorbereidId('');
      }
    });
  };
  // Opruimen met zichtbare voortgang: één voor één (parallelle aanroepen werden stil genegeerd), met teller, resultaat en verversing.
  const [opruimStand, setOpruimStand] = useState<{ fase: 'bezig' | 'klaar' | 'fout'; klaar: number; totaal: number; mislukt: number } | null>(null);
  const pakkettenVerwijderen = (ids: string[]) => { if (!ids.length || opruimStand?.fase === 'bezig') return; void doe('pakket-weg-alle', async () => {
    let klaar = 0; let mislukt = 0;
    setOpruimStand({ fase: 'bezig', klaar: 0, totaal: ids.length, mislukt: 0 });
    for (const id of ids) {
      try { await api.post('/api/uitrol/voorstel/pakket-verwijderen', { ...context, id }); klaar += 1; } catch { mislukt += 1; }
      setOpruimStand({ fase: 'bezig', klaar, totaal: ids.length, mislukt });
    }
    await laden();
    void verversGhLaatste();
    setOpruimStand({ fase: mislukt ? 'fout' : 'klaar', klaar, totaal: ids.length, mislukt });
    window.setTimeout(() => setOpruimStand((x) => (x && x.fase !== 'bezig' ? null : x)), 6000);
    if (mislukt) throw new Error('ARCHIEF_VERWIJDEREN_MISLUKT');
    return tr(lang, `Прибрано архівів: ${klaar} з ${ids.length}.`, `Archieven verwijderd: ${klaar} van ${ids.length}.`);
  }); };
  const pakketVerwijderen = (id: string) => pakkettenVerwijderen([id]);
  // «Продовжити з місця зупинки» uit de geschiedenis/lijst: meteen hervatten als het archief er nog ligt.
  const hervatGedaan = useRef(0);
  useEffect(() => {
    if (!hervatVerzoek || hervatVerzoek.n === hervatGedaan.current || busy) return;
    hervatGedaan.current = hervatVerzoek.n;
    const v = data.voorstellen.find((x) => x.id === hervatVerzoek.id && x.pakketAanwezig === true);
    if (v) { if (bestand) wis(); hervatten(v); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hervatVerzoek?.n, busy, data.voorstellen]);
  const hervatTekst = (v: Voorstel) => { const stap = stapUitUitkomst(v.uitkomst, lang); const st = VOORSTEL_STATUS[v.status]; return `${v.versie} · ${st ? tr(lang, st[0], st[1]) : v.status} · ${datum(lang, v.bijgewerktOp || v.beslistOp || v.aangemaaktOp)}${stap ? tr(lang, ` · обірвалося на кроці «${stap}»`, ` · stokte in stap «${stap}»`) : ''}`; };

  // ---- stand naar boven (de vier fasen bovenaan beginnen opnieuw voor dit bestand of GitHub-ontvangst)
  useEffect(() => {
    const versie = ghOvergang.versie || ghBezig?.versie || ghBezig?.tag || tgOvergangVersie || analyse?.info.versie || '';
    if (actief === 'goedkeuren') {
      onFlow({ fase: 'goedkeuring', versie: nieuw?.versie || versie, detail: '', stap: 'goedkeuring', stand: 'bezig' });
    } else if (actief === 'installeren') {
      onFlow({ fase: 'leeg', versie: nieuw?.versie || versie, detail: '' });
    } else if (ghOvergang.actief) {
      onFlow({
        fase: 'voorbereiding',
        versie,
        stap: ghOvergang.knoop,
        stand: 'bezig',
        detail: lang === 'uk' ? ghOvergang.detailUk : ghOvergang.detailNl,
      });
    } else if (tgOvergangVersie && !nieuw) {
      onFlow({
        fase: 'voorbereiding',
        versie: tgOvergangVersie,
        stap: 'controle',
        stand: 'bezig',
        detail: tr(lang, 'Сервер готує та перевіряє архів з Telegram…', 'Server bereidt Telegram-archief voor en controleert…'),
      });
    } else if (serverCheck && !serverCheck.ok) {
      onFlow({ fase: 'voorbereiding', versie, stap: 'controle', stand: 'fout', detail: lang === 'uk' ? 'Сервер відхилив пакет' : 'Server keurde het pakket af' });
    } else if (!bestand || !soort?.ok) {
      onFlow({ fase: 'leeg', versie: '', detail: '' });
    } else {
      onFlow({ fase: 'voorbereiding', versie, stap: actief === 'bestand' ? 'vereisten' : actief === 'controle' ? 'controle' : 'upload', stand: problemen.length ? 'fout' : bezigLezen || vereistenBezig || voortgang !== null ? 'bezig' : 'wacht', detail: voortgang !== null ? `${tr(lang, 'завантаження', 'upload')} ${voortgang}%` : actief === 'bestand' ? tr(lang, 'перевіряю вміст пакета', 'inhoud van het pakket controleren') : actief === 'controle' ? tr(lang, 'сервер перевіряє пакет…', 'server controleert het pakket…') : actief === 'upload' ? (hervatArchief ? tr(lang, 'архів уже на сервері — завантажувати не треба', 'archief al op de server — geen upload nodig') : tr(lang, 'готово до завантаження', 'klaar om te uploaden')) : '' });
    }
  }, [ghOvergang, ghBezig, tgOvergangVersie, bestand, soort, analyse, actief, nieuw, voortgang, lang, onFlow, problemen.length, serverCheck, bezigLezen, vereistenBezig, hervatArchief]);

  // ---- naar de volgende stap scrollen, de hoofdknop markeren en focus geven
  useEffect(() => {
    // Alleen VOORUIT scrollen (de gebruiker ging een stap verder). Het automatisch leegmaken na afloop (terug naar «Файл») mag de
    // pagina niet wegtrekken van wat de gebruiker leest (bv. de geschiedenis eronder) — 18.10.2026.
    const vooruit = (a: StapId, b: StapId) => STAPPEN.findIndex((s) => s.id === b) > STAPPEN.findIndex((s) => s.id === a);
    if (vorigeStap.current !== null && vorigeStap.current !== actief && vooruit(vorigeStap.current, actief)) {
      const el = refs.current[actief];
      const rust = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ behavior: rust ? 'auto' : 'smooth', block: 'center' });
      setPuls(actief);
      const t1 = window.setTimeout(() => (el?.querySelector('[data-ut-hoofdactie]') as HTMLElement | null)?.focus({ preventScroll: true }), 500);
      const t2 = window.setTimeout(() => setPuls(''), 2400);
      vorigeStap.current = actief;
      return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
    }
    vorigeStap.current = actief;
    return undefined;
  }, [actief]);

  // «Обрати файл ще раз»: het bestandsvenster opnieuw openen ZONDER de melding weg te gooien (de gebruiker kan het venster ook
  // sluiten). De melding verdwijnt pas als er echt een bestand gekozen is (kies()).
  const opnieuwKiezen = useCallback(() => {
    setBronTab('lokaal');
    setHervatWens(!!leesfout && leesfout.procent !== null);
    setBestand(null); setSoort(null); setAnalyse(null); setBezigLezen(false); setVoortgang(null);
    if (invoer.current) invoer.current.value = '';
    window.setTimeout(() => invoer.current?.click(), 0);
  }, [leesfout]);
  // Dezelfde keuze na een leesfout: de upload gaat zelf verder bij de offset die de server bewaarde (`hervatbaar.ontvangen`).
  useEffect(() => {
    if (!hervatWens || !hervatbaar || !bestand || !analyse || problemen.length || vereistenWachten || busy || bezigLezen) return;
    setHervatWens(false);
    uploaden();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hervatWens, hervatbaar?.id, bestand, analyse, problemen.length, busy, bezigLezen]);

  const drop = (e: DragEvent) => { e.preventDefault(); setSleep(false); if (!busy) void kies(e.dataTransfer.files?.[0] || null); };
  const info = analyse?.info;
  const samenvatting = info?.samenvatting || '';
  const stapStand = (i: number): 'klaar' | 'actief' | 'wacht' => (eindStand ? 'klaar' : i < idx ? 'klaar' : i === idx ? 'actief' : 'wacht');
  const Pict = soort ? PICT[soort.pictogram] : FileIcoon;
  const stapKop = (i: number) => { const s = STAPPEN[i]; const st = stapStand(i); const S = s.Icoon;
    const draaiUpload = s.id === 'upload' && (busy === 'gh-achtergrond' || (busy === 'pakket' && voortgang !== 100) || (Boolean(ghBezig) && ghOvergang.knoop !== 'controle'));
    const draaiControle = s.id === 'controle' && ((ghOvergang.actief && ghOvergang.knoop === 'controle') || (busy === 'pakket' && voortgang === 100));
    return <header className='ut-wiz-kop'><span className='ut-wiz-nr' aria-hidden='true'>{st === 'klaar' ? <CheckCircle2 /> : st === 'actief' && (draaiUpload || draaiControle) ? <Loader2 className='ut-draai' /> : i + 1}</span>
      <S aria-hidden='true' className='ut-wiz-pict' /><h3>{tr(lang, s.uk, s.nl)}</h3></header>; };

  const ghStartMs = ghBezig?.gestartOp ? Date.parse(ghBezig.gestartOp) : uploadStartMs;
  const actiefVerstrekenMs = ghStartMs && Number.isFinite(ghStartMs) ? Math.max(0, klokNu - ghStartMs) : 0;

  return <section className='ut-kaart ut-wiz' id='uitrol-upload-anchor' data-ut-wizard data-actief={actief} aria-labelledby='ut-wiz-titel'>
    <header className='ut-kaart-kop'><div><h2 id='ut-wiz-titel'><Package aria-hidden='true' /> {tr(lang, 'Нове оновлення', 'Nieuwe update')}</h2>
      <p className='ut-sub'>{tr(lang, 'Оберіть пакет .tar.gz — сайт сам проведе вас крок за кроком: перевірить вміст, прочитає опис змін з архіву, завантажить і попросить схвалення ключ доступу.', 'Kies een .tar.gz-pakket — de site leidt u stap voor stap: inhoud controleren, de beschrijving uit het archief lezen, uploaden en om uw passkey vragen.')}</p></div>
      {(bestand || ghAfgebrokenDeel) && <button type='button' className='ut-knop' disabled={busy === 'pakket'} onClick={() => { setGhAfgebrokenDeel(null); wis(); }}><RotateCcw aria-hidden='true' />{tr(lang, 'Почати спочатку', 'Opnieuw beginnen')}</button>}
    </header>

    {/* UITROL-002: een andere installatie loopt (ander apparaat of andere beheerder): zichtbaar, en goedkeuren staat uit tot ze klaar is. */}
    {andereInstallatie && andereInstallatie.id !== nieuw?.id && andereInstallatie.id !== nieuwId && <div className='ut-samenloop' role='status' data-ut-samenloop={andereInstallatie.soort}><Activity aria-hidden='true' /><div>
      <b>{lopendTekst(lang, andereInstallatie)}</b>
      <p>{tr(lang, 'Сервер виконує лише одне розгортання за раз. Ви можете обрати, перевірити й завантажити новий пакет, але схвалити його вдасться лише після завершення поточного — так два адміністратори з різних пристроїв не заважатимуть одне одному. Хід поточного встановлення — у блоці «Поточне розгортання» нижче.', 'De server voert één uitrol tegelijk uit. U kunt een nieuw pakket kiezen, controleren en uploaden, maar goedkeuren kan pas als de lopende klaar is — zo zitten twee beheerders op verschillende apparaten elkaar niet in de weg. De voortgang staat in het blok «Lopende uitrol» hieronder.')}</p>
      <button type='button' className='ut-knop' onClick={naarLive}><ArrowRight aria-hidden='true' />{tr(lang, 'До поточного розгортання', 'Naar de lopende uitrol')}</button>
    </div></div>}
    <ol className='ut-wiz-balk' aria-label={tr(lang, 'Кроки', 'Stappen')}>
      {STAPPEN.map((s, i) => <li key={s.id} data-stand={stapStand(i)} aria-current={stapStand(i) === 'actief' ? 'step' : undefined}><span>{stapStand(i) === 'klaar' ? <CheckCircle2 aria-hidden='true' /> : i + 1}</span><em className='ut-wiz-lang'>{tr(lang, s.uk, s.nl)}</em><em className='ut-wiz-kort' aria-hidden='true' title={tr(lang, s.uk, s.nl)}>{tr(lang, s.kortUk, s.kortNl)}</em></li>)}
    </ol>

    {/* UPD-012: плашка відновлення обраного архіву з IndexedDB після вивантаження вкладки оглядачем */}
    {hersteldBanner && <div className='ut-hervat' role='status' data-ut-hersteld-archief={hersteldBanner.heeftBestand ? 'bestand' : 'meta'}><PackageCheck aria-hidden='true' /><div>
      <b>{hersteldBanner.heeftBestand
        ? tr(lang, `Відновлено раніше обраний архів «${hersteldBanner.naam}» — можна продовжити без повторного вибору файла.`, `Eerder gekozen archief «${hersteldBanner.naam}» is hersteld — u kunt verdergaan zonder het bestand opnieuw te kiezen.`)
        : tr(lang, `Збережено дані раніше обраного архіву «${hersteldBanner.naam}» — оберіть цей самий файл ще раз, щоб продовжити з місця зупинки.`, `Gegevens van het eerder gekozen archief «${hersteldBanner.naam}» zijn bewaard — kies hetzelfde bestand opnieuw om verder te gaan waar u stopte.`)}</b>
      {(hersteldBanner.versie || hersteldBanner.voortgang > 0) && <p>{tr(lang,
        `${hersteldBanner.versie ? `Версія ${hersteldBanner.versie}` : ''}${hersteldBanner.versie && hersteldBanner.voortgang > 0 ? ' · ' : ''}${hersteldBanner.voortgang > 0 ? `попередній поступ: ${hersteldBanner.voortgang}%` : ''}.`,
        `${hersteldBanner.versie ? `Versie ${hersteldBanner.versie}` : ''}${hersteldBanner.versie && hersteldBanner.voortgang > 0 ? ' · ' : ''}${hersteldBanner.voortgang > 0 ? `eerdere voortgang: ${hersteldBanner.voortgang}%` : ''}.`)}</p>}
      <div className='ut-acties'>
        {!hersteldBanner.heeftBestand && <button type='button' className='ut-knop ut-knop-primair' disabled={!!busy} onClick={() => invoer.current?.click()}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати цей файл', 'Dit bestand kiezen')}</button>}
        <button type='button' className='ut-knop' onClick={() => setHersteldBanner(null)}><X aria-hidden='true' />{tr(lang, 'Сховати повідомлення', 'Melding verbergen')}</button>
      </div>
    </div></div>}

    {/* Leesfout van de schijf (File API van de browser). Geen servercode: oorzaak + handeling komen uit shared/foutuitleg.ts. */}
    {leesfout && <div className='ut-probleem' role='alert' data-ut-leesfout={bestandLeesUitleg(lang, leesfout.code).naam || 'DOMException'}><AlertTriangle aria-hidden='true' /><div>
      <b>{tr(lang, 'Файл не прочитався з диска — на сервер нічого не пішло.', 'Het bestand kon niet van de schijf worden gelezen — er ging niets naar de server.')}</b>
      <p>{bestandLeesUitleg(lang, leesfout.code).waarom}</p>
      <p>{bestandLeesUitleg(lang, leesfout.code).doen}</p>
      {leesfout.procent !== null && <p className='ut-hint' data-ut-hervat={leesfout.procent}>{tr(lang,
        `Прогрес не втрачено: сервер уже має ${leesfout.procent}% (${mb(leesfout.verstuurd)}). Оберіть той самий файл — завантаження продовжиться з місця зупинки.`,
        `De voortgang is niet verloren: de server heeft al ${leesfout.procent}% (${mb(leesfout.verstuurd)}). Kies hetzelfde bestand — de upload gaat verder waar hij stopte.`)}</p>}
      <button type='button' className='ut-knop ut-knop-primair' data-ut-hoofdactie data-ut-opnieuw-kiezen disabled={busy === 'pakket'} onClick={opnieuwKiezen}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати файл ще раз', 'Bestand opnieuw kiezen')}</button>
    </div></div>}

    {/* 1. Файл / Джерело пакета */}
    <section className='ut-wiz-stap' ref={(el) => { refs.current.bestand = el; }} data-stap='bestand' data-stand={stapStand(0)} data-puls={puls === 'bestand' || undefined}>
      {stapKop(0)}
      {/* Geen accept-filter: Android-bestandskiezers grijzen «.tar.gz» vaak uit; het type wordt hieronder op de inhoud gecontroleerd. */}
      <input ref={invoer} type='file' hidden data-meester-bestand onChange={(e) => void kies(e.target.files?.[0] || null)} disabled={!!busy} />
      {!bestand && (
        <div className='ut-bronnen-tabs' role='tablist' aria-label={tr(lang, 'Джерело пакета', 'Pakketbron')} data-ut-bronnen-tabs>
          <button
            type='button'
            role='tab'
            aria-selected={bronTab === 'github'}
            data-ut-bron-tab='github'
            className={`ut-bron-tab${bronTab === 'github' ? ' is-actief' : ''}`}
            onClick={() => setBronTab('github')}
          >
            <Merk merk='github' maat={14} vorm='gliefje' />
            <span>{tr(lang, 'GitHub Releases', 'GitHub Releases')}</span>
          </button>
          <button
            type='button'
            role='tab'
            aria-selected={bronTab === 'telegram'}
            data-ut-bron-tab='telegram'
            className={`ut-bron-tab${bronTab === 'telegram' ? ' is-actief' : ''}`}
            onClick={() => setBronTab('telegram')}
          >
            <Merk merk='telegram' maat={14} vorm='gliefje' />
            <span>{tr(lang, 'Канал Telegram', 'Telegram-kanaal')}</span>
          </button>
          <button
            type='button'
            role='tab'
            aria-selected={bronTab === 'lokaal'}
            data-ut-bron-tab='lokaal'
            className={`ut-bron-tab${bronTab === 'lokaal' ? ' is-actief' : ''}`}
            onClick={() => setBronTab('lokaal')}
          >
            <UploadCloud aria-hidden='true' />
            <span>{tr(lang, 'З пристрою', 'Van apparaat')}</span>
          </button>
          <button
            type='button'
            role='tab'
            aria-selected={bronTab === 'server'}
            data-ut-bron-tab='server'
            className={`ut-bron-tab${bronTab === 'server' ? ' is-actief' : ''}`}
            onClick={() => setBronTab('server')}
          >
            <HardDrive aria-hidden='true' />
            <span>
              {tr(lang, 'На сервері', 'Op server')}
              {hervatZichtbaar.length + onvoltooid.length > 0 ? ` (${hervatZichtbaar.length + onvoltooid.length})` : ''}
            </span>
          </button>
        </div>
      )}
      {!bestand && bronTab === 'lokaal' && <div className='ut-drop' data-sleep={sleep || undefined} onDragOver={(e) => { e.preventDefault(); setSleep(true); }} onDragLeave={() => setSleep(false)} onDrop={drop}>
        <UploadCloud aria-hidden='true' />
        <p><b>{tr(lang, 'Перетягніть пакет сюди', 'Sleep het pakket hierheen')}</b><span>{tr(lang, 'або натисніть кнопку (працює і з телефона)', 'of druk op de knop (werkt ook vanaf de telefoon)')}</span></p>
        <button type='button' className='ut-knop ut-knop-primair' data-ut-hoofdactie disabled={!!busy} onClick={() => invoer.current?.click()}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати файл', 'Bestand kiezen')}</button>
        <ul className='ut-chips' aria-label={tr(lang, 'Підтримується', 'Ondersteund')}><li><FileArchive aria-hidden='true' />.tar.gz / .tgz</li><li><HardDrive aria-hidden='true' />{tr(lang, 'до', 'tot')} {mb(maxBytes)}</li><li><ShieldCheck aria-hidden='true' />{tr(lang, 'нічого не запускається без вашого ключа доступу', 'niets draait zonder uw passkey')}</li></ul>
      </div>}
      {!bestand && bronTab === 'telegram' && (
        <div className='ut-tg-bron' data-ut-tg-bron>
          <div className='ut-tg-bron-kop'>
            <Merk merk='telegram' maat={16} vorm='gliefje' />
            <div className='ut-gh-kop-titel-rij' data-slim-rij>
              <b>{tr(lang, 'Архіви з каналу Telegram', 'Archieven uit Telegram-kanaal')}</b>
              <button
                type='button'
                className={`ut-gh-ververs-pil ut-tg-ververs-pil${tgKlaarFlits ? ' is-klaar' : ''}`}
                disabled={tgLaadt}
                data-ut-tg-ververs
                onClick={() => void verversTgStand(true)}
                title={tr(lang, 'Перевірити нові архіви в каналі Telegram', 'Controleren op nieuwe archieven in Telegram-kanaal')}
                aria-label={tr(lang, 'Перевірити нові архіви в каналі Telegram', 'Controleren op nieuwe archieven in Telegram-kanaal')}
              >
                <RefreshCw aria-hidden='true' className={tgLaadt ? 'ut-draai' : undefined} />
              </button>
            </div>
          </div>
          {tgLaadt && !tgStand ? (
            <span className='ut-gh-laatste-status' role='status'>
              <Loader2 aria-hidden='true' className='ut-draai' />
              {tr(lang, 'Завантажуємо архіви з каналу Telegram…', 'Archieven uit Telegram-kanaal laden…')}
            </span>
          ) : tgFout && !tgStand ? (
            <span className='ut-gh-laatste-status ut-sub' role='alert'>
              <span>{tr(lang, 'Не вдалося отримати архіви Telegram.', 'Kon Telegram-archieven niet ophalen.')}</span>
              <button type='button' className='ut-knop ut-knop-klein' onClick={() => void verversTgStand()}>
                <RefreshCw aria-hidden='true' />{tr(lang, 'Повторити', 'Opnieuw')}
              </button>
            </span>
          ) : !tgStand?.botAanwezig || !tgStand?.chatId || !tgStand?.sleutelAanwezig ? (
            <p className='ut-sub' data-ut-tg-onvolledig>
              {tr(
                lang,
                'Резервний канал Telegram ще не налаштований повністю (токен бота, ключ шифрування або chat_id). Перевірте розділ «Налаштування → Архів у Telegram».',
                'Het Telegram-archiefkanaal is nog niet volledig ingesteld (bottoken, sleutel of chat_id). Controleer «Instellingen → Telegram-archief».',
              )}
            </p>
          ) : tgStand.archieven.length === 0 ? (
            <p className='ut-sub' data-ut-tg-leeg>
              {tr(lang, 'У каналі Telegram ще немає зашифрованих архівів випусків.', 'Er staan nog geen versleutelde release-archieven in het Telegram-kanaal.')}
            </p>
          ) : (
            <ul className='ut-tg-archieven-lijst' data-ut-tg-lijst>
              {tgStand.archieven.slice(0, 8).map((item) => {
                const gereed = item.status === 'voltooid';
                const bezigItem = tgVoorbereidId === item.id;
                const tijdTekst = datum(lang, item.voltooidOp || item.aangemaaktOp);
                return (
                  <li key={item.id} className='ut-tg-archief-rij' data-ut-tg-archief={item.id} data-status={item.status}>
                    <div className='ut-tg-archief-info'>
                      <span className='ut-tg-archief-hoofd'>
                        <b className='ut-mono'>{item.versie}</b>
                        <span className={`ut-tg-staat${gereed ? ' is-ok' : item.status === 'fout' ? ' is-fout' : ''}`}>
                          {gereed
                            ? tr(lang, 'Зашифровано · готово', 'Versleuteld · gereed')
                            : item.status === 'bezig'
                              ? tr(lang, 'Архівується…', 'Bezig…')
                              : item.status === 'fout'
                                ? (item.foutCode ? foutTekst(lang, item.foutCode) : tr(lang, 'Помилка архівації', 'Fout bij archiveren'))
                                : item.status}
                        </span>
                      </span>
                      <span className='ut-tg-meta-rij'>
                        {item.origineelBytes > 0 ? mb(item.origineelBytes) : '—'}
                        {' · '}
                        {tr(lang, `${item.aantalDelen} част.`, `${item.aantalDelen} dln`)}
                        {item.origineelSha256 ? ` · ${item.origineelSha256.slice(0, 10)}` : ''}
                        {tijdTekst ? ` · ${tijdTekst}` : ''}
                      </span>
                    </div>
                    {gereed && (
                      <button
                        type='button'
                        className='ut-knop ut-knop-primair ut-knop-klein'
                        disabled={!!busy || !data.ik || Boolean(tgVoorbereidId)}
                        data-ut-tg-naar-voorstel={item.id}
                        onClick={() => tgNaarVoorstel(item)}
                      >
                        {bezigItem ? <Loader2 aria-hidden='true' className='ut-draai' /> : <PlayCircle aria-hidden='true' />}
                        <span>{bezigItem ? tr(lang, 'Підготовка…', 'Voorbereiden…') : tr(lang, 'Підготувати до встановлення', 'Voorbereiden voor installatie')}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {!bestand && bronTab === 'github' && (() => {
        const uitgavenLijst: GithubReleaseOverzichtItem[] = ghLaatste?.uitgaven || [];
        const hoogsteVersie = [...uitgavenLijst.map((u) => u.versie)].sort().pop() || '';
        const doelVersie = ghTag.trim() || ghLaatste?.versie || '';
        const gekozenUitgave = uitgavenLijst.find((u) => u.versie === doelVersie || u.tag === doelVersie) || null;
        const voorstelOpServer = data.voorstellen.find(
          (v) => v.versie === doelVersie && (v.pakketAanwezig === true || v.id === ghLaatste?.bestaandVoorstel?.id),
        );
        const pakketOpServer = Boolean(
          gekozenUitgave?.pakketAanwezig ||
          (ghLaatste && ghLaatste.versie === doelVersie && ghLaatste.bestaandVoorstel?.pakketAanwezig) ||
          voorstelOpServer?.pakketAanwezig,
        );
        const zelfdeLaatsteVoorstel = ghLaatste && ghLaatste.versie === doelVersie ? ghLaatste.bestaandVoorstel : null;
        const actieStaat = bepaalGithubVersieActieStaat({
          doelVersie,
          actieveVersie: kiesActieveUitrolVersie(actieveVersie, ghLaatste?.actieveVersie),
          hoogsteVersie,
          pakketAanwezigOpServer: pakketOpServer,
          voorstelStatus: voorstelOpServer?.status ?? gekozenUitgave?.voorstelStatus ?? zelfdeLaatsteVoorstel?.status ?? null,
          voorcontroleOk: voorstelOpServer?.voorcontrole?.ok ?? gekozenUitgave?.voorcontroleOk ?? zelfdeLaatsteVoorstel?.voorcontroleOk ?? null,
          uitkomstCode: voorstelOpServer?.uitkomstCode ?? gekozenUitgave?.uitkomstCode ?? zelfdeLaatsteVoorstel?.uitkomstCode ?? null,
        });
        const isLopendGh = Boolean(busy === 'gh-achtergrond' || ghBezig || ghOvergang.actief);

        const rolLabel = (rol: GithubReleaseOverzichtItem['rol']) =>
          rol === 'laatste'
            ? tr(lang, 'Останній', 'Nieuwste')
            : rol === 'tussen'
              ? tr(lang, 'Проміжний', 'Tussentijds')
              : rol === 'geinstalleerd'
                ? tr(lang, 'Встановлено', 'Geïnstalleerd')
                : tr(lang, 'Старіший', 'Ouder');

        // Підпис за справжнім місцем обраного випуску: «Останній» лише якщо новіших немає; інакше — скільки новіших ще є.
        const doelNum = doelVersie || ghLaatste?.versie || '';
        const nieuwerAantal = uitgavenLijst.filter((u) => u.versie > doelNum).length;
        const doelChipLabel = actieStaat.rol === 'geinstalleerd'
          ? tr(lang, 'На GitHub', 'Op GitHub')
          : nieuwerAantal > 0 && actieStaat.rol === 'laatste'
            ? tr(lang, `Обраний · новіших: ${nieuwerAantal}`, `Gekozen · nieuwer: ${nieuwerAantal}`)
            : nieuwerAantal > 0 && actieStaat.rol === 'tussen'
              ? tr(lang, `Проміжний · новіших: ${nieuwerAantal}`, `Tussentijds · nieuwer: ${nieuwerAantal}`)
              : rolLabel(actieStaat.rol);

        return <div className='ut-gh-achtergrond' data-ut-gh-achtergrond>
          <div className='ut-gh-achtergrond-kop'>
            <CloudDownload aria-hidden='true' />
            <div className='ut-gh-kop-titel-rij' data-slim-rij>
              <b>{tr(lang, 'Завантаження з GitHub Releases', 'Ophalen uit GitHub Releases')}</b>
              <button
                type='button'
                className={`ut-gh-info-pil${ghInfoOpen ? ' is-open' : ''}`}
                data-ut-gh-info-knop='1'
                aria-expanded={ghInfoOpen}
                aria-label={tr(lang, 'Показати або сховати пояснення про GitHub Releases', 'Uitleg over ophalen uit GitHub tonen of verbergen')}
                title={tr(lang, 'Показати або сховати пояснення як працює завантаження з GitHub', 'Uitleg over ophalen uit GitHub tonen of verbergen')}
                onClick={() => setGhInfoOpen((v) => !v)}
              >
                <Info size={13} aria-hidden='true' />
              </button>
              <button
                type='button'
                className={`ut-gh-ververs-pil${ghKlaarFlits ? ' is-klaar' : ''}`}
                disabled={ghLaatsteLaadt}
                data-ut-gh-laatste-ververs
                onClick={() => {
                  void Promise.resolve(verversGhLaatste(undefined, true)).then((ok) => {
                    if (ok) {
                      setGhKlaarFlits(true);
                      window.setTimeout(() => setGhKlaarFlits(false), 3000);
                    }
                  });
                }}
                aria-label={tr(lang, 'Оновити список релізів з GitHub', 'Release-lijst op GitHub vernieuwen')}
                title={tr(lang, 'Оновити список релізів з GitHub', 'Release-lijst op GitHub vernieuwen')}
              >
                <RefreshCw aria-hidden='true' className={ghLaatsteLaadt ? 'ut-draai' : undefined} />
              </button>
            </div>
          </div>

          {ghInfoOpen && (
            <div className='ut-gh-info-uitklap' data-ut-gh-info-paneel='1' role='note'>
              {tr(
                lang,
                'Система автоматично визначає найновіший випуск за номером версії РРРРММДД-ГГХХСС серед усіх оприлюднених випусків (незалежно від мітки Latest), виділяє проміжні й встановлену версії та захищає від повторного завантаження вже наявного пакета.',
                'Het systeem bepaalt automatisch de nieuwste release op versienummer JJJJMMDD-UUMMSS uit alle gepubliceerde releases, markeert tussentijdse en geïnstalleerde versies en voorkomt dubbel ophalen van een al aanwezig pakket.',
              )}
            </div>
          )}

          {/* Типографічне зведення обраного випуску на GitHub (без зайвих псевдо-кнопок і повторів версії сервера) */}
          <div className='ut-gh-laatste-preview' data-ut-gh-laatste-preview={ghLaatste?.versie || (ghLaatsteLaadt ? 'laden' : 'leeg')}>
            {ghLaatsteLaadt && !ghLaatste ? (
              <span className='ut-gh-laatste-status'>
                <Loader2 aria-hidden='true' className='ut-draai' />
                {tr(lang, 'Визначаємо доступні версії на GitHub…', 'Beschikbare versies op GitHub bepalen…')}
              </span>
            ) : ghLaatste ? (
              <div className='ut-gh-laatste-info'>
                <div className='ut-gh-status-overzicht ut-gh-meta-rij'>
                  <span className={`ut-gh-meta-label is-${actieStaat.rol}`} data-ut-gh-rol-chip={actieStaat.rol}>
                    <Tag aria-hidden='true' />
                    <span>{doelChipLabel}:</span>{' '}
                    <b className='ut-mono' data-ut-gh-laatste-versie>{doelVersie || ghLaatste.versie}</b>
                    {pakketOpServer && <em> · {tr(lang, 'вже на сервері', 'al op server')}</em>}
                  </span>
                  {(gekozenUitgave?.assetBytes || ghLaatste.assetBytes) > 0 && (
                    <small className='ut-gh-meta-pil'>
                      {mb(gekozenUitgave?.assetBytes || ghLaatste.assetBytes)}
                      {(gekozenUitgave?.gepubliceerdOp || ghLaatste.gepubliceerdOp) ? ` · ${datum(lang, gekozenUitgave?.gepubliceerdOp || ghLaatste.gepubliceerdOp)}` : ''}
                    </small>
                  )}
                </div>

                <div className='ut-gh-keuze-balk' data-slim-rij>
                <div className={`ut-gh-handmatig-rij${ghHandmatigOpen ? ' is-open' : ''}`}>
                  <button type='button' className={`ut-gh-handmatig-ikoon${ghHandmatigOpen ? ' is-open' : ''}`} data-ut-gh-handmatig-knop='1' aria-pressed={ghHandmatigOpen} onClick={() => setGhHandmatigOpen((v) => !v)} title={ghHandmatigOpen ? tr(lang, 'Сховати поле мітки', 'Tagveld verbergen') : tr(lang, 'Ввести мітку випуску вручну', 'Releasetag handmatig invoeren')} aria-label={ghHandmatigOpen ? tr(lang, 'Сховати поле мітки', 'Tagveld verbergen') : tr(lang, 'Ввести мітку вручну', 'Tag handmatig invoeren')}><PenLine aria-hidden='true' /></button>
                {ghHandmatigOpen && (
                  <div className='ut-gh-handmatig-veld'>
                    <input
                      type='text'
                      value={ghTag}
                      onChange={(e) => { setGhTag(e.target.value); setGhBlokkadeUitleg(false); }}
                      placeholder={ghLaatste?.versie ? tr(lang, `Мітка випуску (порожньо = останній: ${ghLaatste.versie})`, `Releasetag (leeg = nieuwste: ${ghLaatste.versie})`) : tr(lang, 'Мітка випуску (порожньо = останній)', 'Releasetag (leeg = nieuwste)')}
                      aria-label={tr(lang, 'Мітка випуску GitHub', 'GitHub-releasetag')}
                      maxLength={120}
                      disabled={!!busy || Boolean(ghBezig)}
                    />
                  </div>
                )}
                </div>

                  {uitgavenLijst.length > 0 && !ghHandmatigOpen && (
                    <button
                      type='button'
                      className={`ut-gh-lijst-schakelaar${ghLijstOpen ? ' is-open' : ''}`}
                      data-ut-gh-lijst-knop='1'
                      title={ghLijstOpen ? tr(lang, 'Сховати список версій GitHub', 'GitHub-versielijst verbergen') : tr(lang, `Обрати випуск зі списку GitHub (${uitgavenLijst.length})`, `Release uit GitHub-lijst kiezen (${uitgavenLijst.length})`)}
                      aria-label={ghLijstOpen ? tr(lang, 'Сховати список версій', 'Versielijst verbergen') : tr(lang, `Обрати версію зі списку (${uitgavenLijst.length})`, `Versie uit lijst kiezen (${uitgavenLijst.length})`)}
                      aria-expanded={ghLijstOpen}
                      onClick={() => setGhLijstOpen((v) => !v)}
                    >
                      <Tag aria-hidden='true' />
                    </button>
                  )}
                </div>

                {ghLijstOpen && uitgavenLijst.length > 0 && (
                  <div className='ut-gh-lijst-wrap' data-ut-gh-lijst-wrap>
                  <ul className='ut-gh-versie-lijst' data-ut-gh-versie-lijst='1' role='listbox' style={{ maxHeight: ghLijstH }} aria-label={tr(lang, 'Доступні випуски на GitHub', 'Beschikbare releases op GitHub')}>
                    {uitgavenLijst.map((u) => {
                      const isGekozen = u.versie === doelVersie || u.tag === doelVersie;
                      const isOpSrv = !!(u.pakketAanwezig || data.voorstellen.some((v) => v.versie === u.versie && v.pakketAanwezig));
                      const sts = versieStatussen(u.versie, { geinstalleerdVersie: kiesActieveUitrolVersie(actieveVersie, ghLaatste?.actieveVersie), geschiedenis: pijplijn?.alle || [], opServer: isOpSrv, isNieuwste: u.versie === hoogsteVersie });
                      return (
                        <li key={u.tag || u.versie}>
                          <button
                            type='button'
                            className={`ut-gh-versie-rij${isGekozen ? ' is-gekozen' : ''}`}
                            data-ut-gh-versie-optie={u.versie}
                            data-ut-gh-versie-rol={u.rol}
                            onClick={() => { setGhTag(u.versie === hoogsteVersie ? '' : u.versie); setGhBlokkadeUitleg(false); setGhLijstOpen(false); }}
                          >
                            <b className='ut-mono'>{u.versie}</b>
                            <small>{u.assetBytes > 0 ? mb(u.assetBytes) : ''}{u.gepubliceerdOp ? ` · ${datum(lang, u.gepubliceerdOp)}` : ''}</small>
                            <span className='ut-gh-chips'>
                              <span className='ut-gh-st is-neutraal' title={tr(lang, 'Джерело: GitHub Releases', 'Bron: GitHub Releases')}><Merk merk='github' maat={12} vorm='gliefje' />GitHub</span>
                              {sts.map((x: VersieStatus) => <span key={x.id} className={`ut-gh-st is-${x.kleur}`} data-ut-gh-status={x.id}>{statusIcoon(x.icoon)}{tr(lang, x.tekst[0], x.tekst[1])}</span>)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className='ut-gh-lijst-greep' role='separator' aria-orientation='horizontal' tabIndex={0} title={tr(lang, 'Потягніть, щоб побачити більше версій', 'Sleep om meer versies te zien')} aria-label={tr(lang, 'Змінити висоту списку', 'Hoogte van de lijst wijzigen')}
                    onPointerDown={(e) => { lijstSleep.current = { y: e.clientY, h: ghLijstH }; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); }}
                    onPointerMove={(e) => { const sl = lijstSleep.current; if (sl) setGhLijstH(Math.max(120, Math.min(Math.round(window.innerHeight * 0.8), sl.h + e.clientY - sl.y))); }}
                    onPointerUp={() => { lijstSleep.current = null; }}
                    onKeyDown={(e) => { if (e.key === 'ArrowDown') { setGhLijstH((h) => Math.min(Math.round(window.innerHeight * 0.8), h + 40)); e.preventDefault(); } else if (e.key === 'ArrowUp') { setGhLijstH((h) => Math.max(120, h - 40)); e.preventDefault(); } }}><i /></div>
                  </div>
                )}

                <div className='ut-gh-actie-balk'>
                  {isLopendGh ? (
                    <div className='ut-gh-lopend-rij'>
                      <button
                        type='button'
                        className='ut-gh-hoofdknop is-bezig-rand'
                        disabled
                        data-ut-gh-achtergrond-knop
                        data-ut-gh-bezig-rand='1'
                      >
                        <Loader2 aria-hidden='true' className='ut-draai' />
                        <span>
                          {ghOvergang.knoop === 'controle'
                            ? tr(lang, `Перевірка сайту ${ghOvergang.versie || doelVersie} (100%)…`, `Voorcontrole ${ghOvergang.versie || doelVersie} (100%)…`)
                            : tr(lang, `Завантажується ${ghBezig?.versie || ghOvergang.versie || doelVersie}…`, `Bezig met ophalen van ${ghBezig?.versie || ghOvergang.versie || doelVersie}…`)}
                        </span>
                      </button>

                      {!ghBevestigAnnuleer ? (
                        <button
                          type='button'
                          className='ut-gh-x-knop'
                          data-ut-gh-annuleer-knop
                          data-ut-gh-x-sluit='1'
                          disabled={busy === 'gh-annuleer'}
                          title={tr(lang, 'Скасувати завантаження (з підтвердженням)', 'Ophalen annuleren (met bevestiging)')}
                          aria-label={tr(lang, 'Скасувати завантаження', 'Ophalen annuleren')}
                          onClick={() => setGhBevestigAnnuleer(true)}
                        >
                          <X aria-hidden='true' />
                        </button>
                      ) : (
                        <div className='ut-gh-bevestig-pil' data-ut-gh-bevestig-pil='1' role='group' aria-label={tr(lang, 'Підтвердження скасування завантаження', 'Bevestiging van annuleren')}>
                          <span>{tr(lang, 'Натисніть повторно, щоб скасувати:', 'Klik nogmaals om te annuleren:')}</span>
                          <button
                            type='button'
                            className='ut-gh-bevestig-ja'
                            data-ut-gh-bevestig-ja='1'
                            disabled={busy === 'gh-annuleer'}
                            onClick={() => {
                              setGhBevestigAnnuleer(false);
                              githubAnnuleren(ghBezig?.id, false);
                            }}
                          >
                            {tr(lang, `Скасувати (${ghAnnuleerSec}с)`, `Annuleren (${ghAnnuleerSec}s)`)}
                          </button>
                          <button
                            type='button'
                            className='ut-gh-bevestig-nee'
                            data-ut-gh-bevestig-nee='1'
                            onClick={() => setGhBevestigAnnuleer(false)}
                          >
                            {tr(lang, 'Ні', 'Nee')}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : actieStaat.kanOphalen ? (
                    <div className='ut-gh-start-rij'>
                      {ghLaatste.hervatOntvangst && ghLaatste.hervatOntvangst.ontvangenBytes > 0 && ghLaatste.versie === doelVersie ? (
                        <button
                          type='button'
                          className='ut-gh-hoofdknop'
                          disabled={!!busy}
                          data-ut-gh-laatste-verder
                          onClick={() => githubAchtergrondOphalen(ghLaatste.hervatOntvangst!.id, ghLaatste.tag)}
                        >
                          <PlayCircle aria-hidden='true' />
                          <span>{tr(lang, `Продовжити ${doelVersie} (${mb(ghLaatste.hervatOntvangst.ontvangenBytes)})`, `Hervatten ${doelVersie} (${mb(ghLaatste.hervatOntvangst.ontvangenBytes)})`)}</span>
                        </button>
                      ) : (
                        <button
                          type='button'
                          className='ut-gh-hoofdknop'
                          disabled={!!busy}
                          data-ut-gh-achtergrond-knop
                          onClick={() => githubAchtergrondOphalen(undefined, doelVersie)}
                        >
                          <CloudDownload aria-hidden='true' />
                          <span>
                            {(() => { const l = downloadLabel(doelVersie || ghLaatste?.versie || '', { geinstalleerdVersie: kiesActieveUitrolVersie(actieveVersie, ghLaatste?.actieveVersie), nieuwste: hoogsteVersie, nieuwerAantal }); return tr(lang, l[0], l[1]); })()}
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    /* Типографічний статус без зайвої кнопки-пігулки — для оновлення списку слугує єдина компактна іконка ↻ у шапці картки */
                    <div className='ut-gh-geblokkeerd-blok' data-ut-gh-blokkade={actieStaat.blokkadeReden}>
                      <div className='ut-gh-geblokkeerd-rij'>
                        <span
                          className={`ut-gh-status-meta${ghKlaarFlits ? ' is-klaar' : ''}`}
                          data-ut-gh-statuschip={actieStaat.blokkadeReden}
                          role='status'
                        >
                          {ghLaatsteLaadt ? <Loader2 aria-hidden='true' className='ut-draai' /> : actieStaat.blokkadeReden === 'voorcontrole-mislukt' ? <AlertTriangle aria-hidden='true' /> : <CheckCircle2 aria-hidden='true' />}
                          <span className='ut-gh-controle-tijd'>
                            {ghLaatsteLaadt
                              ? tr(lang, 'Перевіряю GitHub…', 'GitHub wordt gecontroleerd…')
                              : ghLaatsteFout
                                ? tr(lang, 'Перевірка не вдалася — спробуйте ще раз', 'Controle mislukt — probeer opnieuw')
                                : ghKlaarFlits
                                  ? tr(lang, 'Список релізів актуальний', 'Release-lijst is actueel')
                                  : (() => {
                                      const t = ghControleTijd ? new Date(ghControleTijd).toLocaleTimeString(lang === 'uk' ? 'uk-UA' : 'nl-NL', { hour: '2-digit', minute: '2-digit' }) : '';
                                      const inst = kiesActieveUitrolVersie(actieveVersie, ghLaatste?.actieveVersie);
                                      const isHoogste = !hoogsteVersie || !(hoogsteVersie > (doelVersie || inst));
                                      const basis = actieStaat.blokkadeReden === 'al-geinstalleerd'
                                        ? (isHoogste
                                          ? tr(lang, 'На GitHub немає новішого випуску', 'Geen nieuwere release op GitHub')
                                          : tr(lang, `Обрано вже встановлений випуск (є новіший ${hoogsteVersie})`, `Al geïnstalleerde release gekozen (${hoogsteVersie} is nieuwer)`))
                                        : actieStaat.blokkadeReden === 'voorcontrole-mislukt'
                                          ? tr(lang, 'Збережений пакет відхилено передперевіркою — встановлювати не можна', 'Bewaard pakket afgekeurd door voorcontrole — installeren geblokkeerd')
                                          : actieStaat.blokkadeReden === 'al-op-server'
                                            ? tr(lang, 'Цей випуск уже на сервері — можна встановлювати', 'Deze release staat al op de server — klaar om te installeren')
                                            : tr(lang, 'На GitHub лише старіша версія', 'Op GitHub alleen een oudere versie');
                                      return t ? `${basis} · ${tr(lang, `перевірено ${t}`, `gecontroleerd ${t}`)}` : basis;
                                    })()}
                          </span>
                        </span>

                        {actieStaat.kanHervattenZonderDownload && voorstelOpServer && (() => {
                          const vs = voorstelOpServer;
                          const a = volgendeActie({ id: vs.id, versie: vs.versie, status: vs.status as never }, { uploaden: !!data.ik, goedkeuren: !!data.ik, installeren: !!data.ik });
                          const instCommit = (data.stand?.commit || pijplijn?.geinstalleerd?.commit || '').trim().toLowerCase();
                          const c = beoordeelConflict({ basis: bepaalVoorstelBasisCommit(vs, instCommit) }, instCommit, (pijplijn?.actief || []).filter((x) => x.id !== vs.id).map((x) => ({ id: x.id, versie: x.versie, status: x.status as never })));
                          const keuzeOk = keuzeGeldig(c, conflictKeuze, conflictOpmerking);
                          const wachtOpMij = vs.status === 'wacht-op-goedkeuring';
                          const label = wachtOpMij ? tr(lang, `Схвалити встановлення ${doelVersie}`, `Installatie van ${doelVersie} goedkeuren`) : tr(lang, `${a.label[0]} ${doelVersie}`, `${a.label[1]} ${doelVersie}`);
                          return (
                            <>
                              {c.soort !== 'geen' && !wachtOpMij && (
                                <div className='ut-hint' data-ut-conflict-keuze>
                                  <label><input type='radio' data-hulp-vrij='keuze' name='ut-conflict' checked={conflictKeuze === 'herbouwen'} onChange={() => setConflictKeuze('herbouwen')} /> {tr(lang, 'Перезібрати на новішій основі (рекомендовано)', 'Opnieuw bouwen op nieuwere basis (aanbevolen)')}</label>
                                  <label><input type='radio' data-hulp-vrij='keuze' name='ut-conflict' checked={conflictKeuze === 'parallel'} onChange={() => setConflictKeuze('parallel')} /> {tr(lang, 'Залишити паралельно (потрібен коментар)', 'Parallel laten staan (toelichting verplicht)')}</label>
                                  {conflictKeuze === 'parallel' && <input type='text' data-hulp-vrij='tekstveld' value={conflictOpmerking} onChange={(e) => setConflictOpmerking(e.target.value)} placeholder={tr(lang, 'Чому паралельно (мін. 5 символів)', 'Waarom parallel (min. 5 tekens)')} />}
                                  {conflictKeuze === 'herbouwen' && <span>{tr(lang, 'Складіть пакет заново на актуальній основі; цей лишається в історії.', 'Bouw het pakket opnieuw op de actuele basis; dit blijft in de geschiedenis.')}</span>}
                                </div>
                              )}
                              <button
                                type='button'
                                className='ut-knop ut-knop-primair ut-knop-klein'
                                disabled={!!busy || a.stap === 'geblokkeerd' || a.stap === 'klaar' || (!wachtOpMij && (!keuzeOk || conflictKeuze === 'herbouwen'))}
                                data-ut-gh-laatste-hervat
                                data-ut-volgende-stap={a.stap}
                                onClick={() => {
                                  if (wachtOpMij) {
                                    setNieuwId(vs.id);
                                    onNieuwId(vs.id);
                                    if (klaar && !andereInstallatie && !tgGeblokkeerd && !(vs.voorcontrole ? !vs.voorcontrole.ok : false) && !(rodeVlaggen(vs.voorcontrole)?.length)) {
                                      goedkeurenId(vs.id);
                                    }
                                  } else {
                                    hervatten(vs);
                                  }
                                }}
                              >
                                <PlayCircle aria-hidden='true' />
                                {label}
                              </button>
                            </>
                          );
                        })()}

                        {voorstelOpServer && (() => {
                          const a = volgendeActie({ id: voorstelOpServer.id, versie: voorstelOpServer.versie, status: voorstelOpServer.status as never }, { uploaden: !!data.ik, goedkeuren: !!data.ik, installeren: !!data.ik });
                          if (a.stap === 'klaar') return null;
                          return (
                            <span className='ut-hint' data-ut-volgende-stap={a.stap} role='status'>
                              {tr(lang, 'Наступний крок: ', 'Volgende stap: ')}{tr(lang, a.label[0], a.label[1])}{a.reden ? ` — ${tr(lang, a.reden[0], a.reden[1])}` : ''}
                            </span>
                          );
                        })()}

                        {pijplijn && voorstelOpServer && (() => {
                          const instCommit = (data.stand?.commit || pijplijn.geinstalleerd?.commit || '').trim().toLowerCase();
                          const c = beoordeelConflict({ basis: bepaalVoorstelBasisCommit(voorstelOpServer, instCommit) }, instCommit, pijplijn.actief.filter((x) => x.id !== voorstelOpServer.id).map((x) => ({ id: x.id, versie: x.versie, status: x.status as never })));
                          if (c.soort === 'geen') return null;
                          return <span className='ut-hint' data-ut-conflict={c.soort} role='alert'>{tr(lang, c.uitleg[0], c.uitleg[1])}</span>;
                        })()}
                        {pijplijn && pijplijn.afgewezen.length > 0 && (
                          <details className='ut-hint' data-ut-afgewezen>
                            <summary data-slim-doel='gh-afgewezen'>{tr(lang, `Відхилені або перервані версії (${pijplijn.afgewezen.length}) — не будуйте на них`, `Afgewezen of afgebroken versies (${pijplijn.afgewezen.length}) — bouw er niet op voort`)}</summary>
                            <ul>{pijplijn.afgewezen.slice(0, 8).map((x) => <li key={x.id}>{x.versie} · {x.status}{x.code ? ` · ${x.code}` : ''}</li>)}</ul>
                          </details>
                        )}

                        {actieStaat.kanVerwijderenVanServer && voorstelOpServer && (
                          <button
                            type='button'
                            className='ut-knop ut-knop-klein ut-gh-verwijder-archief'
                            disabled={!!busy}
                            data-ut-gh-verwijder-eerst='1'
                            title={tr(lang, 'Видалити збережений архів із сервера, щоб дозволити повторне завантаження з GitHub', 'Bewaard archief van de server verwijderen om opnieuw ophalen uit GitHub toe te staan')}
                            onClick={() => {
                              pakketVerwijderen(voorstelOpServer.id);
                              window.setTimeout(() => void verversGhLaatste(), 400);
                            }}
                          >
                            <X aria-hidden='true' />
                            {tr(lang, 'Видалити з сервера для перезавантаження', 'Verwijderen om opnieuw op te halen')}
                          </button>
                        )}
                      </div>

                      {(ghBlokkadeUitleg || actieStaat.blokkadeReden === 'al-geinstalleerd' || actieStaat.blokkadeReden === 'al-op-server' || actieStaat.blokkadeReden === 'voorcontrole-mislukt') && (
                        <p className='ut-gh-blokkade-uitleg' data-ut-gh-blokkade-uitleg='1' role={actieStaat.blokkadeReden === 'voorcontrole-mislukt' ? 'alert' : 'status'}>
                          {lang === 'uk' ? actieStaat.uitlegUk : actieStaat.uitlegNl}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : ghLaatsteFout ? (
              <span className='ut-gh-laatste-status ut-sub'>
                {(() => { const f = githubFoutUitleg(ghLaatsteFout); return <span data-ut-gh-fout-uitleg data-tijdelijk={f.tijdelijk || undefined}><b>{tr(lang, f.wat[0], f.wat[1])}</b> {tr(lang, f.stap[0], f.stap[1])}</span>; })()}{' '}
                <button type='button' className='ut-knop ut-knop-klein' onClick={() => void verversGhLaatste()}>
                  <RefreshCw aria-hidden='true' />{tr(lang, 'Повторити', 'Opnieuw')}
                </button>
              </span>
            ) : null}
            {ghAchtergrondFout && (
              <div className='ut-probleem' role='alert' data-ut-gh-achtergrond-fout='1'>
                <AlertTriangle aria-hidden='true' />
                <div>
                  <b>{tr(lang, 'Завантаження або передперевірка з GitHub завершилися з помилкою', 'Ophalen of voorcontrole uit GitHub is mislukt')}</b>
                  <p>{ghAchtergrondFout}</p>
                  <button type='button' className='ut-knop ut-knop-klein' onClick={() => setGhAchtergrondFout('')}>
                    <X aria-hidden='true' />{tr(lang, 'Зрозуміло', 'Begrepen')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>;
      })()}
      {bestand && <div className='ut-bestand' data-ok={soort ? (soort.ok ? 'ja' : 'nee') : 'wacht'}>
        <span className='ut-bestand-pict'><Pict aria-hidden='true' /></span>
        <span className='ut-bestand-tekst'><b title={bestand.name}>{bestand.name}</b><small>{mb(grootte)}{hervatMeta ? tr(lang, ' · архів із сервера (без повторного завантаження)', ' · archief van de server (zonder nieuwe upload)') : bestand.lastModified ? ` · ${datum(lang, new Date(bestand.lastModified).toISOString())}` : ''}</small></span>
        {soort && <span className='ut-bestand-soort' data-ok={soort.ok}>{soort.ok ? <CheckCircle2 aria-hidden='true' /> : <XCircle aria-hidden='true' />}{soort.ok ? 'tar.gz' : soort.label}</span>}
        <button type='button' className='ut-bestand-x' aria-label={tr(lang, 'Скасувати вибір файлу', 'Keuze van het bestand wissen')} title={tr(lang, 'Скасувати вибір', 'Keuze wissen')} disabled={busy === 'pakket'} onClick={wis}><X aria-hidden='true' /></button>
      </div>}
      {soort && !soort.ok && <div className='ut-probleem' role='alert'><AlertTriangle aria-hidden='true' /><div><b>{tr(lang, `Цей файл — не пакет оновлення (${soort.label}).`, `Dit bestand is geen updatepakket (${soort.label}).`)}</b><p>{lang === 'uk' ? soort.tip.uk : soort.tip.nl}</p>
        <button type='button' className='ut-knop' data-ut-hoofdactie onClick={() => { wis(); window.setTimeout(() => invoer.current?.click(), 0); }}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати інший файл', 'Ander bestand kiezen')}</button></div></div>}
      {!bestand && bronTab === 'server' && (
        <div className='ut-server-bron' data-ut-server-bron>
          {!ghBezig && laatsteGeladenArchief && <div className='ut-hervat ut-laatste-archief-kaart' role='status' data-ut-laatste-geladen-archief={laatsteGeladenArchief.versie}><PackageCheck aria-hidden='true' /><div>
            <b>{tr(lang, `Останній завантажений на сервер архів: ${laatsteGeladenArchief.versie} (${mb(laatsteGeladenArchief.bytes)})`, `Laatst op de server geladen archief: ${laatsteGeladenArchief.versie} (${mb(laatsteGeladenArchief.bytes)})`)}</b>
            <p>{tr(lang,
              `Цей архів уже збережений на сервері (${hervatTekst(laatsteGeladenArchief)}). Ви можете одразу повторити спробу з цією ж завантаженою версією без повторного завантаження або обрати новий пакет.`,
              `Dit archief staat al op de server (${hervatTekst(laatsteGeladenArchief)}). U kunt direct opnieuw proberen met deze geladen versie zonder nieuwe upload, of een nieuw pakket kiezen.`)}</p>
            <div className='ut-acties ut-hervat-keuze-rij'>
              <button type='button' className='ut-knop ut-knop-primair' data-ut-hoofdactie data-ut-hervat-laatste-knop disabled={!!busy || !data.ik} onClick={() => hervatten(laatsteGeladenArchief)} title={tr(lang, 'Використати вже завантажений на сервер архів без повторного завантаження', 'Het al op de server geladen archief gebruiken zonder opnieuw te uploaden')}><PlayCircle aria-hidden='true' />{tr(lang, `Спробувати знову з завантаженим архівом ${laatsteGeladenArchief.versie} (без завантаження)`, `Opnieuw proberen met geladen archief ${laatsteGeladenArchief.versie} (zonder upload)`)}</button>
              <button type='button' className='ut-knop' data-ut-kies-nieuw-pakket-knop disabled={!!busy} onClick={() => invoer.current?.click()} title={tr(lang, 'Не брати збережений архів, а обрати інший новий пакет із пристрою', 'Het bewaarde archief niet gebruiken, maar een nieuw pakket vanaf het apparaat kiezen')}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати новий пакет з пристрою', 'Nieuw pakket vanaf apparaat kiezen')}</button>
            </div>
          </div></div>}
          {onvoltooid.length > 0 && <ul className='ut-lijst' data-meester-onvoltooid>{onvoltooid.map((v) => <li key={v.id}><span>{tr(lang, `Незавершене завантаження ${v.versie}: ${v.bytes ? Math.round(((v.ontvangen || 0) / v.bytes) * 100) : 0}%. Оберіть той самий файл — завантаження продовжиться з місця зупинки.`, `Onvoltooide upload ${v.versie}: ${v.bytes ? Math.round(((v.ontvangen || 0) / v.bytes) * 100) : 0}%. Kies hetzelfde bestand — de upload gaat verder waar hij stopte.`)}</span>
            <button type='button' className='ut-knop' disabled={!!busy} onClick={() => annuleren(v.id)}>{tr(lang, 'Скасувати', 'Annuleren')}</button></li>)}</ul>}
          {/* UITROL-002: archieven van mislukte/verlopen/afgebroken pogingen die nog op de server liggen — акордеон зі стрілкою без зайвої рамки. */}
          {hervatZichtbaar.length > 0 ? <details className='ut-hervat-lijst ut-hervat-compact' data-meester-hervatbaar={hervatZichtbaar.length} open={serverArchievenOpen} onToggle={(e) => setServerArchievenOpen(e.currentTarget.open)}>
            <summary data-slim-doel='server-archieven' title={tr(lang, 'Повторно завантажувати не треба: сервер ще раз звірить контрольну суму збереженого файлу, повторить перевірку й попросить ваш ключ доступу.', 'Opnieuw uploaden is niet nodig: de server vergelijkt de controlesom opnieuw, herhaalt de controle en vraagt uw passkey.')}><PackageCheck aria-hidden='true' /><span>{tr(lang, `Збережені архіви · ${hervatZichtbaar.length}`, `Bewaarde archieven · ${hervatZichtbaar.length}`)}</span><span className='ut-sub'>{tr(lang, 'повтор без завантаження', 'opnieuw zonder upload')}</span><ChevronDown aria-hidden='true' className='ut-accordeon-pijl' /></summary>
            <ul className='ut-lijst'>{hervatZichtbaar.map((v) => <li key={v.id} data-ut-hervatbaar={v.id}><span><b className='ut-mono'>{hervatTekst(v)}</b><small className='ut-sub'> · {mb(v.bytes)}</small></span>
              <span className='ut-acties ut-hervat-keuze-rij' data-slim-rij>
                <button type='button' className='ut-knop ut-knop-primair' data-ut-hervat-knop disabled={!!busy || !data.ik} onClick={() => hervatten(v)} title={tr(lang, `Спробувати знову з архівом ${v.versie} без повторного завантаження`, `Opnieuw met archief ${v.versie} zonder upload`)}><PlayCircle aria-hidden='true' />{tr(lang, 'Повторити', 'Opnieuw')}</button>
                <button type='button' className='ut-icoon-knop' disabled={!!busy} aria-label={tr(lang, 'Прибрати архів із сервера', 'Archief van de server verwijderen')} onClick={() => pakketVerwijderen(v.id)} title={tr(lang, 'Прибрати збережений архів із сервера', 'Bewaard archief van de server verwijderen')}><X aria-hidden='true' /></button>
              </span></li>)}</ul>
            {hervatZichtbaar.length > 1 && <div className='ut-acties'><button type='button' className='ut-knop' disabled={!!busy} onClick={() => pakkettenVerwijderen(hervatZichtbaar.map((v) => v.id))}><X aria-hidden='true' />{tr(lang, 'Прибрати всі', 'Alles verwijderen')}</button>{opruimStand && <span className='ut-opruim-stand' data-fase={opruimStand.fase} role='status'>{opruimStand.fase === 'bezig' ? tr(lang, `Видалення… ${opruimStand.klaar}/${opruimStand.totaal}`, `Verwijderen… ${opruimStand.klaar}/${opruimStand.totaal}`) : opruimStand.fase === 'klaar' ? <><CheckCircle2 size={13} aria-hidden='true' className='ut-inline-icoon' /> {tr(lang, `Видалено: ${opruimStand.klaar}`, `Verwijderd: ${opruimStand.klaar}`)}</> : tr(lang, `Видалено ${opruimStand.klaar}, не вдалося ${opruimStand.mislukt}`, `Verwijderd ${opruimStand.klaar}, mislukt ${opruimStand.mislukt}`)}</span>}</div>}
          </details> : onvoltooid.length === 0 && !laatsteGeladenArchief ? (
            <p className='ut-sub' data-ut-server-leeg>{tr(lang, 'На сервері зараз немає збережених чи незавершених архівів. Завантажте випуск із GitHub, Telegram або з пристрою.', 'Er staan nu geen bewaarde of onvoltooide archieven op de server. Haal een release uit GitHub, Telegram of vanaf uw apparaat.')}</p>
          ) : null}
        </div>
      )}
      {bestand && soort?.ok && <>
        {bezigLezen && <p role='status' className='ut-wacht'><Loader2 aria-hidden='true' className='ut-draai' />{tr(lang, 'Читаю архів і рахую sha256…', 'Archief lezen en sha256 berekenen…')}</p>}
        {(bezigLezen || vereistenBezig) && <div className='ut-acties'><button type='button' className='ut-knop' data-ut-annuleer-controle onClick={wis} title={tr(lang, 'Припинити читання й перевірку; на сервер нічого не пішло, файл можна обрати знову', 'Lezen en controle afbreken; er ging niets naar de server, u kunt opnieuw een bestand kiezen')}><X aria-hidden='true' />{tr(lang, 'Скасувати перевірку', 'Controle annuleren')}</button></div>}
        {analyse && info && <div data-meester-analyse>
          <div className='ut-tegels'>
            <Tegel Icoon={FileArchive} label={tr(lang, 'Файл і розмір', 'Bestand en grootte')} waarde={`${bestand.name} · ${mb(grootte)}`} />
            <Tegel Icoon={Tag} label={tr(lang, 'Версія', 'Versie')} waarde={info.versie} mono />
            <Tegel Icoon={CalendarClock} label={tr(lang, 'Зібрано', 'Samengesteld')} waarde={versieDatum(info.versie, lang)} />
            <Tegel Icoon={UserRound} pict={<Persoon naam={mensWeergaveNaam(info.auteur, data.ik)} id={data.ik?.id || data.ik?.email} foto={mensFoto(info.auteur, data.ik, data.kandidaten.accounts)} klein />} label={tr(lang, 'Автор', 'Auteur')} waarde={mensWeergaveNaam(info.auteur, data.ik)} />
            <Tegel Icoon={Bot} pict={info.agent ? <AgentLogo agent={info.agent} naam={info.agent} size={32} /> : undefined} label={tr(lang, 'Агент', 'Agent')} waarde={info.agent} />
            <Tegel Icoon={GitCommitHorizontal} label={tr(lang, 'Коміт', 'Commit')} waarde={info.commit ? commitWeergave(lang, info.commit).kort : ''} mono={!commitWeergave(lang, info.commit).waarschuwing} kopieer={!commitWeergave(lang, info.commit).waarschuwing} />
            <Tegel Icoon={Files} label={tr(lang, 'Файлів у пакеті', 'Bestanden in pakket')} waarde={info.bestanden ? String(info.bestanden) : ''} />
            <Tegel Icoon={Fingerprint} label='sha256' waarde={analyse.sha256} mono kopieer />
          </div>
          {info.commit && commitWeergave(lang, info.commit).waarschuwing && <p className='ut-commit-let-op ut-commit-blok' role='note'><AlertTriangle aria-hidden='true' />{commitWeergave(lang, info.commit).lang}. {tr(lang, 'Встановлення дозволене, але відтворити збірку з git не вийде.', 'Installeren mag, maar de build is niet uit git te herhalen.')}</p>}
          <div className='ut-beschrijving' ref={beschrijvingRef} data-aanwezig={samenvatting.length >= 20 || undefined}>
            {(info.manifest || samenvatting) ? <KopieerBlokKnop lang={lang} blok={beschrijvingRef} /> : null}
            <h4><FileText aria-hidden='true' />{tr(lang, 'Що змінено', 'Wat er verandert')} <span className='ut-badge ut-badge-verplicht' data-kopieer-negeer>{tr(lang, 'обов’язково · з файлу SAMENVATTING в архіві', 'verplicht · uit het bestand SAMENVATTING in het archief')}</span></h4>
            {info.manifest ? <><UitgaveBeschrijving lang={lang} manifest={info.manifest} samenvatting={samenvatting} /><Deelnemers lang={lang} m={info.manifest} account={data.ik} accounts={data.kandidaten.accounts} /></> : samenvatting ? <><UitgaveBeschrijving lang={lang} manifest={null} samenvatting={samenvatting} kort={false} /></> : hervatMeta ? <p className='ut-hint' data-ut-server-beschrijving-wacht>{tr(lang, 'Опис змін цього серверного архіву не передано локально (передперевірку пройдено на сервері).', 'De wijzigingsbeschrijving van dit serverarchief is niet lokaal geladen (voorcontrole geslaagd op de server).')}</p> : <p className='ut-fout'>{tr(lang, 'Опису в архіві немає. Без опису змін встановлення неможливе.', 'Het archief bevat geen beschrijving. Zonder beschrijving van de wijzigingen kan niet worden geïnstalleerd.')}</p>}
          </div>
          {zichtbareProblemen.length > 0 ? <div className='ut-probleem' role='alert'><XCircle aria-hidden='true' /><div><b>{tr(lang, 'Встановлення неможливе — виправте пакет:', 'Installeren is niet mogelijk — herstel het pakket:')}</b>
            <ul>{zichtbareProblemen.map((p) => <li key={p}>{PROBLEEM[p] ? <><b>{tr(lang, PROBLEEM[p][0], PROBLEEM[p][1])}</b>{tr(lang, PROBLEEM[p][2], PROBLEEM[p][3]) ? <> {tr(lang, PROBLEEM[p][2], PROBLEEM[p][3])}</> : null}{p === 'NIET_NIEUWER' ? <span className='ut-hint' data-ut-niet-nieuwer> {nietNieuwerUitleg(lang, info.versie, actieveVersie, data.stand)}</span> : null}</> : p}</li>)}</ul>
            {info.manifestFouten.length > 0 && <ul className='ut-manifest-fouten' data-ut-manifest-fouten>{info.manifestFouten.map((f, i) => <li key={i}><code>{f.veld}</code>: {lang === 'uk' ? f.uk : f.nl}</li>)}</ul>}
            <button type='button' className='ut-knop' data-ut-hoofdactie onClick={() => { wis(); window.setTimeout(() => invoer.current?.click(), 0); }}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати інший файл', 'Ander bestand kiezen')}</button></div></div>
            : !problemen.length && !vereistenWachten ? <p className='ut-goed'><CheckCircle2 aria-hidden='true' />{tr(lang, 'Пакет відповідає вимогам. Сайт ще раз перевірить його після завантаження, а root — під час установлення.', 'Het pakket voldoet aan de vereisten. De site controleert het na het uploaden nog eens, en root bij de installatie.')}</p> : null}
          {!analyse.info.problemen.length && (vereisten || vereistenBezig || vereistenFout) && !alDitPakketOpServer && <Vereisten lang={lang} antwoord={vereisten} bezig={vereistenBezig} fout={vereistenFout} bytes={grootte}
            rapport={{ archief: { bestand: bestand.name, bytes: grootte, versie: info.versie, commit: info.commit, sha256: analyse.sha256, agent: info.agent, auteur: info.auteur },
              omgeving: { actieveVersie, site: typeof location !== 'undefined' ? location.host : '', browser: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 160) : '', tijdzone: Intl.DateTimeFormat().resolvedOptions().timeZone || '' } }}
            onAnderArchief={() => { wis(); window.setTimeout(() => invoer.current?.click(), 0); }} />}
        </div>}
      </>}
    </section>

    {/* 2. Завантаження (спільний етап для пакета з пристрою та випуску з GitHub) */}
    {((bestand && soort?.ok && analyse && !problemen.length && !vereistenWachten) || ghBezig || ghOvergang.actief || ghAfgebrokenDeel || inServerVoorcontrole || nieuw) && <section className='ut-wiz-stap' ref={(el) => { refs.current.upload = el; }} data-stap='upload' data-stand={stapStand(1)} data-puls={puls === 'upload' || undefined}>
      {stapKop(1)}
      {/* Охайна картка поступу завантаження з GitHub: переливна шкала, відсотки, МБ завантажено / всього, швидкість, залишок часу, живий підетап перевірки сайту та компактний червоний хрестик із двокроковим підтвердженням */}
      {((ghBezig && ghOvergang.knoop !== 'controle') || (ghOvergang.actief && ghOvergang.knoop !== 'controle') || ghAfgebrokenDeel) && (() => {
        const isActief = Boolean(ghBezig || ghOvergang.actief);
        const pct = isActief
          ? (typeof ghOvergang.pct === 'number' ? ghOvergang.pct : (typeof ghBezig?.pct === 'number' ? ghBezig.pct : (ghBezig?.totaalBytes ? Math.min(100, Math.round(((ghBezig.ontvangenBytes || 0) / ghBezig.totaalBytes) * 100)) : 0)))
          : (ghAfgebrokenDeel?.pct ?? 0);
        const ontv = isActief ? (ghBezig?.ontvangenBytes || (pct === 100 ? (ghLaatste?.assetBytes || 0) : 0)) : (ghAfgebrokenDeel?.ontvangenBytes || 0);
        const tot = isActief ? (ghBezig?.totaalBytes || ghLaatste?.assetBytes || 0) : (ghAfgebrokenDeel?.totaalBytes || ghLaatste?.assetBytes || 0);
        const ver = isActief ? (ghOvergang.versie || ghBezig?.versie || ghBezig?.tag || '') : (ghAfgebrokenDeel?.versie || ghAfgebrokenDeel?.tag || '');
        const fase = isActief ? (ghOvergang.knoop === 'controle' ? 'voorcontrole' : (ghBezig?.fase || 'ophalen')) : 'geannuleerd';
        const snelheidBps = isActief && fase !== 'voorcontrole' && actiefVerstrekenMs > 800 && ontv > 0 ? Math.round((ontv * 1000) / actiefVerstrekenMs) : 0;
        const resterendMs = snelheidBps > 0 && tot > ontv ? Math.round(((tot - ontv) / snelheidBps) * 1000) : 0;
        const substapTekst = isActief ? (lang === 'uk' ? ghOvergang.detailUk : ghOvergang.detailNl) : '';
        return <div className='ut-gh-voortgang-blok' data-ut-gh-voortgang={fase}>
          <div className='ut-gh-voortgang-kop'>
            {fase === 'voorcontrole' ? <PackageCheck aria-hidden='true' /> : <CloudDownload aria-hidden='true' />}
            <div>
              <b>{isActief
                ? (lang === 'uk' ? ghOvergang.titelUk : ghOvergang.titelNl)
                : tr(lang, `Завантаження випуску ${ver} призупинено на ${pct}%`, `Ophalen van release ${ver} gepauzeerd op ${pct}%`)}</b>
              {substapTekst && (
                <p className='ut-gh-substap-regel' data-ut-gh-substap='1' role='status'>
                  <Loader2 aria-hidden='true' className='ut-draai' />
                  <span>{substapTekst}</span>
                </p>
              )}
              <div className='ut-gh-telemetrie-rij'>
                <span className='ut-gh-tele-item'>
                  <b>{pct}%</b>
                </span>
                <span className='ut-gh-tele-item' data-ut-gh-mb-teller>
                  {tot > 0 ? `${mb(ontv)} / ${mb(tot)}` : (ontv > 0 ? mb(ontv) : tr(lang, 'з’єднання…', 'verbinden…'))}
                </span>
                {snelheidBps > 0 && (
                  <span className='ut-gh-tele-item' data-ut-gh-snelheid>
                    {mb(snelheidBps)}/{tr(lang, 'с', 's')}
                  </span>
                )}
                {fase === 'voorcontrole' && (
                  <span className='ut-gh-tele-item is-voorcontrole-item' data-ut-gh-voorcontrole-chip='1'>
                    <ShieldCheck aria-hidden='true' className='ut-inline-icoon' /> {tr(lang, 'Перевірка сайту активна', 'Voorcontrole actief')}
                  </span>
                )}
                <span className='ut-gh-tele-item'>
                  <Clock aria-hidden='true' className='ut-inline-icoon' /> <span data-ut-upload-timer>{duur(actiefVerstrekenMs, lang)}</span>
                  {resterendMs > 0 ? ` (${tr(lang, 'ще ~', 'nog ~')}${duur(resterendMs, lang)})` : ''}
                </span>
              </div>
            </div>
            {isActief && ghBezig && !ghBevestigAnnuleer && (
              <button
                type='button'
                className='ut-gh-x-knop'
                data-ut-annuleer-upload
                disabled={busy === 'gh-annuleer'}
                onClick={() => setGhBevestigAnnuleer(true)}
                title={tr(lang, 'Скасувати завантаження (натисніть для підтвердження)', 'Ophalen annuleren (klik om te bevestigen)')}
                aria-label={tr(lang, 'Скасувати завантаження', 'Ophalen annuleren')}
              >
                <X aria-hidden='true' />
              </button>
            )}
          </div>
          <div className='ut-voortgang ut-gh-shimmer-voortgang' role='progressbar' aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={tr(lang, 'Завантаження архіву з GitHub', 'Archief uit GitHub ophalen')}>
            <div className='ut-voortgang-balk'><i style={{ width: `${pct}%` }} /></div>
          </div>
          {isActief && ghBevestigAnnuleer && (
            <div className='ut-gh-bevestig-pil' data-ut-gh-bevestig-pil='1' role='group'>
              <span>{tr(lang, 'Натисніть повторно, щоб скасувати завантаження:', 'Klik nogmaals om het ophalen te annuleren:')}</span>
              <button
                type='button'
                className='ut-gh-bevestig-ja'
                data-ut-gh-bevestig-ja='1'
                disabled={busy === 'gh-annuleer'}
                onClick={() => {
                  setGhBevestigAnnuleer(false);
                  githubAnnuleren(ghBezig?.id, false);
                }}
              >
                {tr(lang, `Скасувати (${ghAnnuleerSec}с)`, `Annuleren (${ghAnnuleerSec}s)`)}
              </button>
              <button
                type='button'
                className='ut-gh-bevestig-nee'
                data-ut-gh-bevestig-nee='1'
                onClick={() => setGhBevestigAnnuleer(false)}
              >
                {tr(lang, 'Ні', 'Nee')}
              </button>
            </div>
          )}
          {!isActief && ghAfgebrokenDeel && (
            <div className='ut-acties ut-hervat-keuze-rij'>
              <button type='button' className='ut-gh-hoofdknop' data-ut-hoofdactie data-ut-gh-hervat-knop disabled={!!busy} onClick={() => githubAchtergrondOphalen(ghAfgebrokenDeel.ontvangstId, ghAfgebrokenDeel.tag)}>
                <PlayCircle aria-hidden='true' />
                <span>{tr(lang, `Продовжити з місця зупинки (${pct}% · ${mb(ontv)})`, `Hervatten vanaf het stoppunt (${pct}% · ${mb(ontv)})`)}</span>
              </button>
              <button type='button' className='ut-gh-x-knop' disabled={!!busy} title={tr(lang, 'Скасувати й прибрати завантажену частину', 'Annuleren en ontvangen deel verwijderen')} onClick={() => githubAnnuleren(ghAfgebrokenDeel.ontvangstId, true)}>
                <X aria-hidden='true' />
              </button>
            </div>
          )}
        </div>;
      })()}
      {bestand && hervatArchief && !nieuw && !(serverCheck && !serverCheck.ok) && (() => { const u = hervatUitleg(lang, hervatArchief, datum(lang, hervatArchief.bijgewerktOp || hervatArchief.beslistOp || hervatArchief.aangemaaktOp)); return <div className='ut-hervat' role='status' data-ut-hervat-archief={hervatArchief.id}><PackageCheck aria-hidden='true' /><div>
        <b>{u.kop}</b><p>{u.uitleg}</p>
        <div className='ut-acties ut-hervat-keuze-rij'>
          <button type='button' className='ut-knop ut-knop-primair' data-ut-hoofdactie data-ut-hervat-knop disabled={!!busy || !data.ik} onClick={() => hervatten(hervatArchief)}><PlayCircle aria-hidden='true' />{busy === 'pakket' ? tr(lang, 'Перевіряю збережений архів…', 'Bewaard archief controleren…') : tr(lang, `Спробувати знову з завантаженим архівом ${hervatArchief.versie} (без завантаження)`, `Opnieuw met geladen archief ${hervatArchief.versie} (zonder upload)`)}</button>
          <button type='button' className='ut-knop' data-meester-uploaden disabled={!!busy || !data.ik} onClick={uploaden} title={tr(lang, 'Не використовувати збережений архів, а передати файл ще раз', 'Het bewaarde archief niet gebruiken en het bestand opnieuw uploaden')}><UploadCloud aria-hidden='true' />{tr(lang, 'Завантажити цей файл заново', 'Dit bestand opnieuw uploaden')}</button>
          <button type='button' className='ut-knop' disabled={!!busy} onClick={() => { wis(); window.setTimeout(() => invoer.current?.click(), 0); }}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати інший новий пакет', 'Ander nieuw pakket kiezen')}</button>
        </div>
        {voortgang !== null && <div className='ut-voortgang' role='progressbar' aria-valuemin={0} aria-valuemax={100} aria-valuenow={voortgang} aria-label={tr(lang, 'Завантаження архіву', 'Archief uploaden')}><div className='ut-voortgang-balk'><i style={{ width: `${voortgang}%` }} /></div><b>{voortgang}%</b><small>{mb(verzonden)} / {mb(grootte)} · <span data-ut-upload-timer>{duur(actiefVerstrekenMs, lang)}</span></small></div>}
      </div></div>; })()}
      {bestand && !hervatArchief && !nieuw && !(serverCheck && !serverCheck.ok) && <>
        <p className='ut-sub'>{tr(lang, 'Файл передається на сервер частинами; обрив мережі не страшний — завантаження продовжиться. Після цього сайт розпакує пакет у тимчасову теку й перевірить його (нічого не запускаючи).', 'Het bestand gaat in stukken naar de server; een netwerkonderbreking is niet erg — de upload gaat verder. Daarna pakt de site het pakket tijdelijk uit en controleert het (zonder iets uit te voeren).')}</p>
        <div className='ut-acties'>
          <button type='button' className='ut-knop ut-knop-primair' data-ut-hoofdactie data-meester-uploaden disabled={!!busy || !data.ik} onClick={uploaden}><UploadCloud aria-hidden='true' />{busy === 'pakket' ? tr(lang, 'Завантажую…', 'Bezig met uploaden…') : hervatbaar ? tr(lang, 'Продовжити завантаження з місця зупинки', 'Upload hervatten vanaf stoppunt') : tr(lang, 'Завантажити на сервер', 'Uploaden naar de server')}</button>
        </div>
        {voortgang !== null && voortgang < 100 && busy === 'pakket' && <div className='ut-acties'><button type='button' className='ut-knop ut-knop-gevaar' data-ut-annuleer-upload disabled={uploadAfbreken.current} onClick={() => { uploadAfbreken.current = true; }} title={tr(lang, 'Зупинити передачу після поточного шматка; пропозицію на сервері буде скасовано, обсяг передавання далі не витрачається', 'De overdracht na het huidige stuk stoppen; het voorstel op de server wordt geannuleerd, er gaat geen verkeer meer')}><X aria-hidden='true' />{tr(lang, 'Скасувати завантаження', 'Upload annuleren')}</button></div>}
        {voortgang !== null && <div className='ut-voortgang' role='progressbar' aria-valuemin={0} aria-valuemax={100} aria-valuenow={voortgang} aria-label={tr(lang, 'Завантаження архіву', 'Archief uploaden')}><div className='ut-voortgang-balk'><i style={{ width: `${voortgang}%` }} /></div><b>{voortgang}%</b><small>{mb(verzonden)} / {mb(grootte)} · <Clock aria-hidden='true' className='ut-inline-icoon' /> <span data-ut-upload-timer>{duur(actiefVerstrekenMs, lang)}</span></small></div>}
      </>}
    </section>}

    {/* 3. Перевірка сервером (перед схваленням) */}
    {(inServerVoorcontrole || nieuw) && <section className='ut-wiz-stap' ref={(el) => { refs.current.controle = el; }} data-stap='controle' data-stand={stapStand(2)} data-puls={puls === 'controle' || undefined}>
      {stapKop(2)}
      {ghOvergang.actief && ghOvergang.knoop === 'controle' && (
        <div className='ut-gh-voortgang-blok' data-ut-gh-voortgang='voorcontrole'>
          <div className='ut-gh-voortgang-kop'>
            <PackageCheck aria-hidden='true' />
            <div>
              <b>{lang === 'uk' ? ghOvergang.titelUk : ghOvergang.titelNl}</b>
              <p className='ut-gh-substap-regel' data-ut-gh-substap='1' role='status'>
                <Loader2 aria-hidden='true' className='ut-draai' />
                <span>{lang === 'uk' ? ghOvergang.detailUk : ghOvergang.detailNl}</span>
              </p>
            </div>
          </div>
        </div>
      )}
      {tgOvergangVersie && !nieuw && !(serverCheck && !serverCheck.ok) && (
        <p className='ut-wacht' role='status' data-ut-tg-voorcontrole='1'>
          <Loader2 aria-hidden='true' className='ut-draai' />
          {tr(lang, `Сервер розпаковує та перевіряє архів ${tgOvergangVersie} з Telegram…`, `De server pakt Telegram-archief ${tgOvergangVersie} uit en controleert het…`)}
        </p>
      )}
      {voortgang === 100 && busy === 'pakket' && <p className='ut-wacht' role='status'><Loader2 aria-hidden='true' className='ut-draai' />{tr(lang, 'Сайт перевіряє пакет…', 'De site controleert het pakket…')}</p>}
      {serverCheck && !serverCheck.ok && <div className='ut-probleem' role='alert'><XCircle aria-hidden='true' /><div><b>{tr(lang, 'Сайт відхилив пакет після завантаження:', 'De site heeft het pakket na het uploaden afgekeurd:')}</b>
        <Voorcontrole lang={lang} v={serverCheck} />
        <div className='ut-acties ut-hervat-keuze-rij'>
          {laatsteGeladenArchief && <button type='button' className='ut-knop ut-knop-primair' data-ut-hervat-knop disabled={!!busy || !data.ik} onClick={() => hervatten(laatsteGeladenArchief)}><PlayCircle aria-hidden='true' />{tr(lang, `Спробувати знову з цим завантаженим архівом (${laatsteGeladenArchief.versie})`, `Opnieuw proberen met dit geladen archief (${laatsteGeladenArchief.versie})`)}</button>}
          <button type='button' className='ut-knop' data-ut-hoofdactie onClick={() => { wis(); window.setTimeout(() => invoer.current?.click(), 0); }}><FolderArchive aria-hidden='true' />{tr(lang, 'Обрати новий пакет', 'Nieuw pakket kiezen')}</button>
        </div></div></div>}
      {nieuw && <p className='ut-goed'><CheckCircle2 aria-hidden='true' />{hervatMeta || (hervatArchief && nieuw.sha256 === hervatArchief.sha256) ? tr(lang, `Пакет ${nieuw.versie} узято зі збереженого архіву на сервері (без повторного завантаження) і перевірено.`, `Pakket ${nieuw.versie} is uit het bewaarde archief op de server genomen (zonder nieuwe upload) en gecontroleerd.`) : tr(lang, `Пакет ${nieuw.versie} на сервері й перевірений.`, `Pakket ${nieuw.versie} staat op de server en is gecontroleerd.`)}</p>}
    </section>}

    {/* 4. Схвалення */}
    {nieuw && <section className='ut-wiz-stap' ref={(el) => { refs.current.goedkeuren = el; }} data-stap='goedkeuren' data-stand={stapStand(3)} data-puls={puls === 'goedkeuren' || undefined}>
      {stapKop(3)}
      <h4 className='ut-wiz-onderkop'><ShieldCheck aria-hidden='true' />{tr(lang, 'Перевірка сайту перед схваленням', 'Voorcontrole van de site vóór de goedkeuring')}</h4>
      <Voorcontrole lang={lang} v={nieuw.voorcontrole} />
      <details className='ut-veilig'><summary data-slim-doel='veilig-info'><LifeBuoy aria-hidden='true' />{tr(lang, 'Що захищає сайт після схвалення', 'Wat de site na de goedkeuring beschermt')}</summary>
        <ul>
          <li><DatabaseBackup aria-hidden='true' />{tr(lang, 'Резервна копія бази перед міграціями; збірка ізольована — якщо вона падає, нічого не змінюється.', 'Back-up van de database vóór de migraties; de build is geïsoleerd — faalt hij, dan verandert er niets.')}</li>
          <li><Activity aria-hidden='true' />{tr(lang, 'Після активації 40 с перевіряється стан сайту; за збою — автоматичний відкат на попередню версію.', 'Na activering wordt de site 40 s bewaakt; bij een storing volgt automatisch terugdraaien naar de vorige versie.')}</li>
          <li><Undo2 aria-hidden='true' />{tr(lang, 'Ще 30 хвилин працює окрема сторожова служба root: якщо сайт «ляже» пізніше — вона сама відкотить версію, навіть коли вас немає поруч.', 'Nog 30 minuten bewaakt een aparte root-dienst de site: valt hij later alsnog om, dan draait ze zelf terug — ook als u er niet bent.')}</li>
          <li><AlertTriangle aria-hidden='true' />{tr(lang, 'Міграції бази при відкаті не відкочуються — тому сайт показує попередження про руйнівні міграції.', 'Databasemigraties worden bij terugdraaien niet teruggedraaid — daarom waarschuwt de site voor ingrijpende migraties.')}</li>
        </ul></details>
      {nieuw.status === 'wacht-op-goedkeuring' && vlaggenNieuw && <RodeVlaggen lang={lang} id={nieuw.id} vlaggen={vlaggenNieuw} bevestigd={rvBevestigd === nieuw.id} onBevestig={(b) => setRvBevestigd(b ? nieuw.id : '')} disabled={!!busy} />}
      {nieuw.status === 'wacht-op-goedkeuring' && <div className='ut-acties'>
        <button type='button' className='ut-knop ut-knop-primair' data-ut-hoofdactie disabled={!klaar || !kanPasskey || !!busy || !!andereInstallatie || !!tgGeblokkeerd || (nieuw.voorcontrole ? !nieuw.voorcontrole.ok : false) || (!!vlaggenNieuw && rvBevestigd !== nieuw.id)} title={andereInstallatie ? lopendTekst(lang, andereInstallatie) : tgGeblokkeerd ? tr(lang, 'Спочатку заархівуйте поточний випуск у Telegram.', 'Archiveer eerst de huidige release in Telegram.') : undefined} onClick={() => goedkeurenId(nieuw.id, vlaggenNieuw ? true : undefined)}><Fingerprint aria-hidden='true' />{busy === `ok-${nieuw.id}` ? tr(lang, 'Підтвердіть на телефоні…', 'Bevestig op uw telefoon…') : tr(lang, 'Схвалити й встановити (passkey)', 'Goedkeuren en installeren (passkey)')}</button>
        <button type='button' className='ut-knop ut-knop-gevaar' disabled={!!busy} onClick={() => annuleren(nieuw.id)}><X aria-hidden='true' />{tr(lang, 'Скасувати пакет', 'Pakket annuleren')}</button>
      </div>}
      {nieuw.status === 'wacht-op-goedkeuring' && andereInstallatie && <p className='ut-hint' data-ut-samenloop-hint><Activity aria-hidden='true' /> {lopendTekst(lang, andereInstallatie)} {tr(lang, 'Схвалення стане доступним, щойно воно завершиться.', 'Goedkeuren kan zodra die klaar is.')}</p>}
      {nieuw.status === 'wacht-op-goedkeuring' && !klaar && <p className='ut-hint'>{tr(lang, 'Щоб схвалити, налаштуйте ключ доступу у вкладці «Налаштування». Пакет чекатиме до 7 днів.', 'Stel een passkey in via het tabblad «Instellingen» om goed te keuren. Het pakket wacht tot 7 dagen.')}</p>}
    </section>}

    {/* 5. Встановлення */}
    {nieuw && nieuw.status !== 'wacht-op-goedkeuring' && <section className='ut-wiz-stap' ref={(el) => { refs.current.installeren = el; }} data-stap='installeren' data-stand={stapStand(4)} data-puls={puls === 'installeren' || undefined} data-meester-nieuw={nieuw.status}>
      {stapKop(4)}
      {!eindStand ? <>
        <p className='ut-wacht' role='status'><Loader2 aria-hidden='true' className='ut-draai' />{nieuw.status === 'goedgekeurd' ? tr(lang, 'Схвалено. Сервер встановлює пакет — хід і термінал у реальному часі нижче.', 'Goedgekeurd. De server installeert het pakket — voortgang en terminal live hieronder.') : tr(lang, 'Стан: ', 'Status: ') + nieuw.status}</p>
        <div className='ut-acties'><button type='button' className='ut-knop' data-ut-hoofdactie onClick={naarLive}><ArrowRight aria-hidden='true' />{tr(lang, 'До ходу встановлення', 'Naar de voortgang')}</button>
          {(actieveRunPct ?? 0) >= STOP_GRENS_PCT ? (
            <span className='ut-hint' data-ut-stop-grens='1'><ShieldCheck aria-hidden='true' />{tr(lang, 'Зупинити вже не можна: триває перемикання випуску.', 'Stoppen kan niet meer: het overschakelen van de release loopt.')}</span>
          ) : (
            <button type='button' className='ut-knop ut-knop-gevaar' data-ut-stop-wizard onClick={() => { naarLive(); window.setTimeout(() => window.dispatchEvent(new Event('ut-stop-open')), 250); }} title={tr(lang, 'Перервати встановлення (до перемикання). Потрібні підтвердження ключем доступу/step-up і причина.', 'De installatie afbreken (vóór het overschakelen). Vraagt passkey/step-up en een reden.')}><X aria-hidden='true' />{tr(lang, 'Зупинити встановлення', 'Installatie stoppen')}</button>
          )}
        </div></>
        : <div className='ut-uitkomst' data-staat={nieuw.status === 'geinstalleerd' ? 'klaar' : 'mislukt'}>
          {nieuw.status === 'geinstalleerd' ? <CheckCircle2 aria-hidden='true' /> : <XCircle aria-hidden='true' />}
          <div><b>{nieuw.status === 'geinstalleerd' ? tr(lang, `Версію ${nieuw.versie} встановлено`, `Versie ${nieuw.versie} is geïnstalleerd`) : tr(lang, `Версію ${nieuw.versie} не встановлено`, `Versie ${nieuw.versie} is niet geïnstalleerd`)}</b>
            {nieuw.uitkomst && (nieuw.uitkomst.uk || nieuw.uitkomst.nl) ? <p>{lang === 'uk' ? nieuw.uitkomst.uk : nieuw.uitkomst.nl}</p> : null}
            <button type='button' className='ut-knop ut-knop-primair' data-ut-hoofdactie onClick={wis}><RotateCcw aria-hidden='true' />{tr(lang, 'Нове оновлення', 'Nieuwe update')}</button>
            <small className='ut-sub' data-ut-wiz-opschonen>{tr(lang, 'Майстер сам очиститься через 30 с і чекатиме на наступний файл.', 'De wizard maakt zichzelf over 30 s leeg en wacht op het volgende bestand.')}</small></div>
        </div>}
    </section>}
  </section>;
}
