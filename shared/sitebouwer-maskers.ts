// SITEBOUWER-009 — бібліотека з 48 SVG/CSS масок зображень та 24 анімацій появи/прокрутки.
// Чистий модуль (без Node-модулів, без DOM).

export interface AfbeeldingMaskerDef {
  id: string;
  naam: { uk: string; nl: string };
  categorie: 'geometrisch' | 'organisch' | 'badge' | 'kader';
  clipPathCss: string;
  svgPad: string;
}

export interface RevealAnimatieV2Def {
  id: string;
  naam: { uk: string; nl: string };
  cssClass: string;
  categorie: 'fade' | 'slide' | 'zoom' | 'speciaal';
  standaardDuurMs: number;
}

export const AFBEELDING_MASKERS: readonly AfbeeldingMaskerDef[] = [
  // ---- Geometrisch (14) ----
  {
    id: 'geen',
    naam: { uk: 'Без маски', nl: 'Geen masker' },
    categorie: 'geometrisch',
    clipPathCss: 'none',
    svgPad: 'M0,0 H100 V100 H0 Z',
  },
  {
    id: 'cirkel',
    naam: { uk: 'Коло', nl: 'Cirkel' },
    categorie: 'geometrisch',
    clipPathCss: 'circle(48% at 50% 50%)',
    svgPad: 'M50,2 A48,48 0 1,1 49.9,2 Z',
  },
  {
    id: 'ovaal-verticaal',
    naam: { uk: 'Вертикальний овал', nl: 'Verticale ovaal' },
    categorie: 'geometrisch',
    clipPathCss: 'ellipse(38% 48% at 50% 50%)',
    svgPad: 'M50,2 A38,48 0 1,1 49.9,2 Z',
  },
  {
    id: 'ovaal-horizontaal',
    naam: { uk: 'Горизонтальний овал', nl: 'Horizontale ovaal' },
    categorie: 'geometrisch',
    clipPathCss: 'ellipse(48% 36% at 50% 50%)',
    svgPad: 'M50,14 A48,36 0 1,1 49.9,14 Z',
  },
  {
    id: 'driehoek',
    naam: { uk: 'Трикутник', nl: 'Driehoek' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(50% 4%, 96% 94%, 4% 94%)',
    svgPad: 'M50,4 L96,94 L4,94 Z',
  },
  {
    id: 'driehoek-omlaag',
    naam: { uk: 'Трикутник донизу', nl: 'Driehoek omlaag' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(4% 6%, 96% 6%, 50% 96%)',
    svgPad: 'M4,6 L96,6 L50,96 Z',
  },
  {
    id: 'ruit',
    naam: { uk: 'Ромб', nl: 'Ruit' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(50% 2%, 98% 50%, 50% 98%, 2% 50%)',
    svgPad: 'M50,2 L98,50 L50,98 L2,50 Z',
  },
  {
    id: 'vijfhoek',
    naam: { uk: 'П’ятикутник', nl: 'Vijfhoek' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(50% 3%, 97% 37%, 79% 95%, 21% 95%, 3% 37%)',
    svgPad: 'M50,3 L97,37 L79,95 L21,95 L3,37 Z',
  },
  {
    id: 'zeshoek',
    naam: { uk: 'Шестикутник', nl: 'Zeshoek' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(25% 5%, 75% 5%, 98% 50%, 75% 95%, 25% 95%, 2% 50%)',
    svgPad: 'M25,5 L75,5 L98,50 L75,95 L25,95 L2,50 Z',
  },
  {
    id: 'zeshoek-punt',
    naam: { uk: 'Вертикальний шестикутник', nl: 'Staande zeshoek' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(50% 2%, 94% 26%, 94% 74%, 50% 98%, 6% 74%, 6% 26%)',
    svgPad: 'M50,2 L94,26 L94,74 L50,98 L6,74 L6,26 Z',
  },
  {
    id: 'achthoek',
    naam: { uk: 'Восьмикутник', nl: 'Achthoek' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(30% 3%, 70% 3%, 97% 30%, 97% 70%, 70% 97%, 30% 97%, 3% 70%, 3% 30%)',
    svgPad: 'M30,3 L70,3 L97,30 L97,70 L70,97 L30,97 L3,70 L3,30 Z',
  },
  {
    id: 'parallellogram',
    naam: { uk: 'Паралелограм', nl: 'Parallellogram' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(18% 4%, 98% 4%, 82% 96%, 2% 96%)',
    svgPad: 'M18,4 L98,4 L82,96 L2,96 Z',
  },
  {
    id: 'trapezium',
    naam: { uk: 'Трапеція', nl: 'Trapezium' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(16% 6%, 84% 6%, 98% 94%, 2% 94%)',
    svgPad: 'M16,6 L84,6 L98,94 L2,94 Z',
  },
  {
    id: 'kruis',
    naam: { uk: 'Хрест', nl: 'Kruis' },
    categorie: 'geometrisch',
    clipPathCss: 'polygon(34% 4%, 66% 4%, 66% 34%, 96% 34%, 96% 66%, 66% 66%, 66% 96%, 34% 96%, 34% 66%, 4% 66%, 4% 34%, 34% 34%)',
    svgPad: 'M34,4 H66 V34 H96 V66 H66 V96 H34 V66 H4 V34 H34 Z',
  },

  // ---- Organisch (12) ----
  {
    id: 'kiezel-1',
    naam: { uk: 'Галька плавна', nl: 'Kiezel zacht' },
    categorie: 'organisch',
    clipPathCss: 'polygon(22% 8%, 74% 4%, 94% 32%, 88% 82%, 52% 96%, 12% 84%, 4% 42%)',
    svgPad: 'M22,8 Q50,0 74,4 Q98,14 94,32 Q96,65 88,82 Q72,98 52,96 Q24,96 12,84 Q0,64 4,42 Q8,18 22,8 Z',
  },
  {
    id: 'kiezel-2',
    naam: { uk: 'Крапля вправо', nl: 'Druppel rechts' },
    categorie: 'organisch',
    clipPathCss: 'polygon(50% 4%, 84% 24%, 94% 62%, 72% 92%, 28% 92%, 6% 62%, 16% 24%)',
    svgPad: 'M50,4 C78,12 96,40 94,64 C92,88 70,96 50,96 C30,96 8,88 6,64 C4,40 22,12 50,4 Z',
  },
  {
    id: 'wolk',
    naam: { uk: 'Хмаринка', nl: 'Wolk' },
    categorie: 'organisch',
    clipPathCss: 'polygon(18% 36%, 32% 14%, 58% 12%, 78% 28%, 94% 44%, 90% 78%, 68% 92%, 26% 92%, 6% 74%)',
    svgPad: 'M24,84 C8,84 4,66 14,56 C10,36 28,20 46,24 C58,10 82,16 84,38 C98,46 96,78 78,84 Z',
  },
  {
    id: 'golf-boven',
    naam: { uk: 'Хвиля зверху', nl: 'Golf boven' },
    categorie: 'organisch',
    clipPathCss: 'polygon(0% 18%, 25% 6%, 50% 16%, 75% 6%, 100% 16%, 100% 100%, 0% 100%)',
    svgPad: 'M0,18 Q25,2 50,16 T100,14 L100,100 L0,100 Z',
  },
  {
    id: 'golf-onder',
    naam: { uk: 'Хвиля знизу', nl: 'Golf onder' },
    categorie: 'organisch',
    clipPathCss: 'polygon(0% 0%, 100% 0%, 100% 82%, 75% 94%, 50% 84%, 25% 94%, 0% 84%)',
    svgPad: 'M0,0 L100,0 L100,82 Q75,98 50,84 T0,84 Z',
  },
  {
    id: 'blad',
    naam: { uk: 'Листок', nl: 'Blad' },
    categorie: 'organisch',
    clipPathCss: 'polygon(88% 6%, 94% 52%, 64% 88%, 12% 94%, 6% 48%, 36% 12%)',
    svgPad: 'M90,8 C96,52 72,90 12,92 C6,48 30,10 90,8 Z',
  },
  {
    id: 'hart',
    naam: { uk: 'Серце', nl: 'Hart' },
    categorie: 'organisch',
    clipPathCss: 'polygon(50% 24%, 72% 6%, 96% 24%, 92% 54%, 50% 94%, 8% 54%, 4% 24%, 28% 6%)',
    svgPad: 'M50,90 C18,68 4,48 4,28 C4,14 16,6 28,6 C38,6 46,12 50,20 C54,12 62,6 72,6 C84,6 96,14 96,28 C96,48 82,68 50,90 Z',
  },
  {
    id: 'boon',
    naam: { uk: 'Квасолина', nl: 'Boonvorm' },
    categorie: 'organisch',
    clipPathCss: 'polygon(24% 8%, 78% 12%, 94% 48%, 74% 92%, 22% 86%, 8% 44%)',
    svgPad: 'M24,10 C54,2 92,18 92,48 C92,82 64,96 34,90 C8,84 4,56 12,34 C16,20 18,12 24,10 Z',
  },
  {
    id: 'vlinder-boog',
    naam: { uk: 'Подвійна дуга', nl: 'Dubbele boog' },
    categorie: 'organisch',
    clipPathCss: 'polygon(8% 14%, 50% 2%, 92% 14%, 92% 86%, 50% 98%, 8% 86%)',
    svgPad: 'M8,16 Q50,0 92,16 L92,84 Q50,100 8,84 Z',
  },
  {
    id: 'maan',
    naam: { uk: 'Півмісяць', nl: 'Halve maan' },
    categorie: 'organisch',
    clipPathCss: 'polygon(64% 4%, 36% 24%, 28% 50%, 36% 76%, 64% 96%, 24% 88%, 8% 50%, 24% 12%)',
    svgPad: 'M68,6 A44,44 0 1,0 68,94 A34,38 0 1,1 68,6 Z',
  },
  {
    id: 'spiraal-bloem',
    naam: { uk: 'Квітка 4 пелюстки', nl: 'Bloem 4-blad' },
    categorie: 'organisch',
    clipPathCss: 'polygon(50% 4%, 72% 28%, 96% 50%, 72% 72%, 50% 96%, 28% 72%, 4% 50%, 28% 28%)',
    svgPad: 'M50,4 C68,4 72,24 72,28 C76,28 96,32 96,50 C96,68 76,72 72,72 C72,76 68,96 50,96 C32,96 28,76 28,72 C24,72 4,68 4,50 C4,32 24,28 28,28 C28,24 32,4 50,4 Z',
  },
  {
    id: 'golf-diagonale',
    naam: { uk: 'Діагональна хвиля', nl: 'Diagonale golf' },
    categorie: 'organisch',
    clipPathCss: 'polygon(0% 10%, 60% 2%, 100% 18%, 100% 90%, 40% 98%, 0% 82%)',
    svgPad: 'M0,12 Q55,0 100,18 L100,88 Q45,100 0,82 Z',
  },

  // ---- Badge (11) ----
  {
    id: 'ster-4',
    naam: { uk: 'Зірка 4 промені', nl: 'Ster 4-punt' },
    categorie: 'badge',
    clipPathCss: 'polygon(50% 2%, 64% 36%, 98% 50%, 64% 64%, 50% 98%, 36% 64%, 2% 50%, 36% 36%)',
    svgPad: 'M50,2 L64,36 L98,50 L64,64 L50,98 L36,64 L2,50 L36,36 Z',
  },
  {
    id: 'ster-5',
    naam: { uk: 'Зірка 5 променів', nl: 'Ster 5-punt' },
    categorie: 'badge',
    clipPathCss: 'polygon(50% 2%, 62% 36%, 98% 36%, 69% 58%, 80% 94%, 50% 72%, 20% 94%, 31% 58%, 2% 36%, 38% 36%)',
    svgPad: 'M50,2 L62,36 L98,36 L69,58 L80,94 L50,72 L20,94 L31,58 L2,36 L38,36 Z',
  },
  {
    id: 'ster-6',
    naam: { uk: 'Зірка 6 променів', nl: 'Ster 6-punt' },
    categorie: 'badge',
    clipPathCss: 'polygon(50% 2%, 63% 26%, 90% 24%, 76% 50%, 90% 76%, 63% 74%, 50% 98%, 37% 74%, 10% 76%, 24% 50%, 10% 24%, 37% 26%)',
    svgPad: 'M50,2 L63,26 L90,24 L76,50 L90,76 L63,74 L50,98 L37,74 L10,76 L24,50 L10,24 L37,26 Z',
  },
  {
    id: 'ster-8',
    naam: { uk: 'Зірка 8 променів', nl: 'Ster 8-punt' },
    categorie: 'badge',
    clipPathCss: 'polygon(50% 2%, 61% 24%, 84% 16%, 76% 39%, 98% 50%, 76% 61%, 84% 84%, 61% 76%, 50% 98%, 39% 76%, 16% 84%, 24% 61%, 2% 50%, 24% 39%, 16% 16%, 39% 24%)',
    svgPad: 'M50,2 L61,24 L84,16 L76,39 L98,50 L76,61 L84,84 L61,76 L50,98 L39,76 L16,84 L24,61 L2,50 L24,39 L16,16 L39,24 Z',
  },
  {
    id: 'zegel-12',
    naam: { uk: 'Печатка 12 зубців', nl: 'Zegel 12-tand' },
    categorie: 'badge',
    clipPathCss: 'polygon(50% 2%, 60% 14%, 74% 8%, 78% 22%, 92% 24%, 86% 38%, 98% 50%, 86% 62%, 92% 76%, 78% 78%, 74% 92%, 60% 86%, 50% 98%, 40% 86%, 26% 92%, 22% 78%, 8% 76%, 14% 62%, 2% 50%, 14% 38%, 8% 24%, 22% 22%, 26% 8%, 40% 14%)',
    svgPad: 'M50,2 L60,14 L74,8 L78,22 L92,24 L86,38 L98,50 L86,62 L92,76 L78,78 L74,92 L60,86 L50,98 L40,86 L26,92 L22,78 L8,76 L14,62 L2,50 L14,38 L8,24 L22,22 L26,8 L40,14 Z',
  },
  {
    id: 'schild',
    naam: { uk: 'Щит', nl: 'Schild' },
    categorie: 'badge',
    clipPathCss: 'polygon(12% 6%, 88% 6%, 88% 56%, 50% 96%, 12% 56%)',
    svgPad: 'M12,6 L88,6 L88,56 L50,96 L12,56 Z',
  },
  {
    id: 'lint',
    naam: { uk: 'Стрічка-прапор', nl: 'Vaandel' },
    categorie: 'badge',
    clipPathCss: 'polygon(12% 4%, 88% 4%, 88% 96%, 50% 76%, 12% 96%)',
    svgPad: 'M12,4 L88,4 L88,96 L50,76 L12,96 Z',
  },
  {
    id: 'pijl-rechts',
    naam: { uk: 'Стрілка вправо', nl: 'Pijl rechts' },
    categorie: 'badge',
    clipPathCss: 'polygon(4% 24%, 64% 24%, 64% 6%, 98% 50%, 64% 94%, 64% 76%, 4% 76%)',
    svgPad: 'M4,24 H64 V6 L98,50 L64,94 V76 H4 Z',
  },
  {
    id: 'chevron-rechts',
    naam: { uk: 'Шеврон вправо', nl: 'Chevron rechts' },
    categorie: 'badge',
    clipPathCss: 'polygon(6% 6%, 68% 6%, 96% 50%, 68% 94%, 6% 94%, 34% 50%)',
    svgPad: 'M6,6 H68 L96,50 L68,94 H6 L34,50 Z',
  },
  {
    id: 'tag-label',
    naam: { uk: 'Етикетка', nl: 'Label' },
    categorie: 'badge',
    clipPathCss: 'polygon(4% 18%, 74% 18%, 96% 50%, 74% 82%, 4% 82%)',
    svgPad: 'M4,18 H74 L96,50 L74,82 H4 Z',
  },
  {
    id: 'spraakwolk',
    naam: { uk: 'Хмарка діалогу', nl: 'Spraakwolk' },
    categorie: 'badge',
    clipPathCss: 'polygon(6% 10%, 94% 10%, 94% 74%, 44% 74%, 22% 94%, 26% 74%, 6% 74%)',
    svgPad: 'M6,10 H94 V74 H44 L22,94 L26,74 H6 Z',
  },

  // ---- Kader (11) ----
  {
    id: 'boog-kader',
    naam: { uk: 'Арка (Вікно)', nl: 'Boograam' },
    categorie: 'kader',
    clipPathCss: 'inset(0 round 50% 50% 8px 8px)',
    svgPad: 'M6,50 A44,44 0 0,1 94,50 L94,96 L6,96 Z',
  },
  {
    id: 'boog-omgekeerd',
    naam: { uk: 'Перевернута арка', nl: 'Omgekeerde boog' },
    categorie: 'kader',
    clipPathCss: 'inset(0 round 8px 8px 50% 50%)',
    svgPad: 'M6,4 L94,4 L94,50 A44,44 0 0,1 6,50 Z',
  },
  {
    id: 'pil-kader',
    naam: { uk: 'Капсула (Пілюля)', nl: 'Pil' },
    categorie: 'kader',
    clipPathCss: 'inset(4% 8% round 999px)',
    svgPad: 'M28,4 H72 A24,46 0 0,1 72,96 H28 A24,46 0 0,1 28,4 Z',
  },
  {
    id: 'afgeschuind-4',
    naam: { uk: 'Зрізані кути', nl: 'Afgeschuind 4' },
    categorie: 'kader',
    clipPathCss: 'polygon(14% 2%, 86% 2%, 98% 14%, 98% 86%, 86% 98%, 14% 98%, 2% 86%, 2% 14%)',
    svgPad: 'M14,2 H86 L98,14 V86 L86,98 H14 L2,86 V14 Z',
  },
  {
    id: 'afgeschuind-diagonaal',
    naam: { uk: 'Два зрізані кути', nl: 'Diagonaal afgeschuind' },
    categorie: 'kader',
    clipPathCss: 'polygon(20% 2%, 98% 2%, 98% 80%, 80% 98%, 2% 98%, 2% 20%)',
    svgPad: 'M20,2 H98 V80 L80,98 H2 V20 Z',
  },
  {
    id: 'scheef-boven',
    naam: { uk: 'Скошений верх', nl: 'Schuine bovenkant' },
    categorie: 'kader',
    clipPathCss: 'polygon(0% 18%, 100% 2%, 100% 100%, 0% 100%)',
    svgPad: 'M0,18 L100,2 L100,100 L0,100 Z',
  },
  {
    id: 'scheef-onder',
    naam: { uk: 'Скошений низ', nl: 'Schuine onderkant' },
    categorie: 'kader',
    clipPathCss: 'polygon(0% 0%, 100% 0%, 100% 82%, 0% 98%)',
    svgPad: 'M0,0 L100,0 L100,82 L0,98 Z',
  },
  {
    id: 'ticket',
    naam: { uk: 'Квиток', nl: 'Ticket' },
    categorie: 'kader',
    clipPathCss: 'polygon(4% 12%, 96% 12%, 96% 38%, 88% 50%, 96% 62%, 96% 88%, 4% 88%, 4% 62%, 12% 50%, 4% 38%)',
    svgPad: 'M4,12 H96 V38 A12,12 0 0,0 96,62 V88 H4 V62 A12,12 0 0,0 4,38 Z',
  },
  {
    id: 'superellips',
    naam: { uk: 'Супереліпс (Squircle)', nl: 'Squircle' },
    categorie: 'kader',
    clipPathCss: 'inset(2% round 28%)',
    svgPad: 'M28,2 H72 C92,2 98,8 98,28 V72 C98,92 92,98 72,98 H28 C8,98 2,92 2,72 V28 C2,8 8,2 28,2 Z',
  },
  {
    id: 'blad-kader',
    naam: { uk: 'М’яка діагональ', nl: 'Zacht diagonaal' },
    categorie: 'kader',
    clipPathCss: 'inset(2% round 38% 6% 38% 6%)',
    svgPad: 'M38,2 H92 C96,2 98,4 98,8 V62 C98,88 86,98 62,98 H8 C4,98 2,96 2,92 V38 C2,14 14,2 38,2 Z',
  },
  {
    id: 'venster-drieluik',
    naam: { uk: 'Триптих (3 смуги)', nl: 'Drieluik' },
    categorie: 'kader',
    clipPathCss: 'polygon(2% 8%, 30% 8%, 30% 92%, 2% 92%, 2% 8%, 36% 2%, 64% 2%, 64% 98%, 36% 98%, 36% 2%, 70% 8%, 98% 8%, 98% 92%, 70% 92%)',
    svgPad: 'M2,8 H30 V92 H2 Z M36,2 H64 V98 H36 Z M70,8 H98 V92 H70 Z',
  },
];

export function zoekAfbeeldingMasker(maskerId?: string | null): AfbeeldingMaskerDef | undefined {
  if (!maskerId) return undefined;
  return AFBEELDING_MASKERS.find((m) => m.id === maskerId);
}

export const REVEAL_ANIMATIES_V2: readonly RevealAnimatieV2Def[] = [
  { id: 'geen', naam: { uk: 'Без анімації', nl: 'Geen animatie' }, cssClass: 'sb-anim-geen', categorie: 'fade', standaardDuurMs: 0 },
  { id: 'fade-in', naam: { uk: 'Плавна поява', nl: 'Fade in' }, cssClass: 'sb-anim-fade-in', categorie: 'fade', standaardDuurMs: 450 },
  { id: 'fade-up', naam: { uk: 'Поява знизу', nl: 'Fade omhoog' }, cssClass: 'sb-anim-fade-up', categorie: 'fade', standaardDuurMs: 520 },
  { id: 'fade-down', naam: { uk: 'Поява зверху', nl: 'Fade omlaag' }, cssClass: 'sb-anim-fade-down', categorie: 'fade', standaardDuurMs: 520 },
  { id: 'fade-left', naam: { uk: 'Поява зліва', nl: 'Fade links' }, cssClass: 'sb-anim-fade-left', categorie: 'fade', standaardDuurMs: 520 },
  { id: 'fade-right', naam: { uk: 'Поява справа', nl: 'Fade rechts' }, cssClass: 'sb-anim-fade-right', categorie: 'fade', standaardDuurMs: 520 },
  { id: 'slide-links', naam: { uk: 'Зсув ліворуч', nl: 'Slide links' }, cssClass: 'sb-anim-slide-links', categorie: 'slide', standaardDuurMs: 480 },
  { id: 'slide-rechts', naam: { uk: 'Зсув праворуч', nl: 'Slide rechts' }, cssClass: 'sb-anim-slide-rechts', categorie: 'slide', standaardDuurMs: 480 },
  { id: 'slide-up', naam: { uk: 'Виїзд знизу', nl: 'Slide omhoog' }, cssClass: 'sb-anim-slide-up', categorie: 'slide', standaardDuurMs: 500 },
  { id: 'slide-down', naam: { uk: 'Виїзд зверху', nl: 'Slide omlaag' }, cssClass: 'sb-anim-slide-down', categorie: 'slide', standaardDuurMs: 500 },
  { id: 'zoom-in', naam: { uk: 'Наближення', nl: 'Zoom in' }, cssClass: 'sb-anim-zoom-in', categorie: 'zoom', standaardDuurMs: 460 },
  { id: 'zoom-out', naam: { uk: 'Віддалення', nl: 'Zoom uit' }, cssClass: 'sb-anim-zoom-out', categorie: 'zoom', standaardDuurMs: 480 },
  { id: 'zoom-bounce', naam: { uk: 'Пружне наближення', nl: 'Zoom veer' }, cssClass: 'sb-anim-zoom-bounce', categorie: 'zoom', standaardDuurMs: 620 },
  { id: 'flip-x', naam: { uk: 'Поворот по X', nl: 'Kantel X' }, cssClass: 'sb-anim-flip-x', categorie: 'speciaal', standaardDuurMs: 580 },
  { id: 'flip-y', naam: { uk: 'Поворот по Y', nl: 'Kantel Y' }, cssClass: 'sb-anim-flip-y', categorie: 'speciaal', standaardDuurMs: 580 },
  { id: 'rotate-in', naam: { uk: 'Обертання з появою', nl: 'Draai in' }, cssClass: 'sb-anim-rotate-in', categorie: 'speciaal', standaardDuurMs: 540 },
  { id: 'blur-in', naam: { uk: 'Із розмиття у фокус', nl: 'Vervaging naar scherp' }, cssClass: 'sb-anim-blur-in', categorie: 'speciaal', standaardDuurMs: 560 },
  { id: 'clip-curtain-up', naam: { uk: 'Шторка знизу', nl: 'Gordijn omhoog' }, cssClass: 'sb-anim-clip-curtain-up', categorie: 'speciaal', standaardDuurMs: 600 },
  { id: 'clip-curtain-left', naam: { uk: 'Шторка зліва', nl: 'Gordijn links' }, cssClass: 'sb-anim-clip-curtain-left', categorie: 'speciaal', standaardDuurMs: 600 },
  { id: 'clip-circle', naam: { uk: 'Розкриття колом', nl: 'Cirkel onthulling' }, cssClass: 'sb-anim-clip-circle', categorie: 'speciaal', standaardDuurMs: 650 },
  { id: 'float-soft', naam: { uk: 'М’яке левітування', nl: 'Zacht zweven' }, cssClass: 'sb-anim-float-soft', categorie: 'speciaal', standaardDuurMs: 1400 },
  { id: 'parallax-scroll', naam: { uk: 'Паралакс при прокрутці', nl: 'Scroll-parallax' }, cssClass: 'sb-anim-parallax-scroll', categorie: 'speciaal', standaardDuurMs: 500 },
  { id: 'stagger-children', naam: { uk: 'Каскад дочірніх блоків', nl: 'Trapgewijze items' }, cssClass: 'sb-anim-stagger-children', categorie: 'speciaal', standaardDuurMs: 550 },
  { id: 'skew-reveal', naam: { uk: 'Діагональна поява', nl: 'Schuine onthulling' }, cssClass: 'sb-anim-skew-reveal', categorie: 'speciaal', standaardDuurMs: 520 },
];
