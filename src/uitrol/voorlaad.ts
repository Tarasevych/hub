// UITROL-004: ранній одноразовий префетч даних /updates паралельно із завантаженням чанка BeheerUitrolWeergave.
// Коли BeheerConsoleWeergave відкривається на маршруті /updates, запити /overzicht, /runs і /pogingen стартують негайно,
// не чекаючи вкладеного завантаження й монтування BeheerUitrolWeergave (~500–800 мс виграшу). Кожен слот одноразовий
// і живе щонайбільше 4 с, щоб ніколи не віддати застарілі дані на наступних опитуваннях чи після дій користувача.
import { api, type ApiResponse } from '../platform/client';
import { gebruiktRecentV3Pool } from './uitrol-vlag';

export type UitrolContext = { service: string; tabContext: string; sourceOrigin: string };

type VoorlaadSlot = {
  sleutel: string;
  aantal?: number;
  gestartOp: number;
  belofte: Promise<ApiResponse>;
};

const MAX_VOORLAAD_MS = 4_000;

let overzichtSlot: VoorlaadSlot | null = null;
let runsSlot: VoorlaadSlot | null = null;
let pogingenSlot: VoorlaadSlot | null = null;

const ctxSleutel = (c: UitrolContext) => `${c.service}|${c.tabContext}|${c.sourceOrigin}`;

function isVers(slot: VoorlaadSlot | null, sleutel: string): slot is VoorlaadSlot {
  return Boolean(slot && slot.sleutel === sleutel && Date.now() - slot.gestartOp < MAX_VOORLAAD_MS);
}

/** Запускає паралельний префетч /overzicht, /runs (5 або 50 для v3) та /pogingen (5 або 50 для v3), якщо слот ще порожній або прострочений. */
export function voorlaadUitrolGegevens(context: UitrolContext): void {
  const sleutel = ctxSleutel(context);
  const nu = Date.now();
  const standaardAantal = gebruiktRecentV3Pool() ? 50 : 5;
  if (!isVers(overzichtSlot, sleutel)) {
    const belofte = api.post('/api/owner/uitrol/overzicht', context);
    belofte.catch(() => {
      if (overzichtSlot?.belofte === belofte) overzichtSlot = null;
    });
    overzichtSlot = { sleutel, gestartOp: nu, belofte };
  }
  if (!isVers(runsSlot, sleutel) || runsSlot.aantal !== standaardAantal) {
    const belofte = api.post('/api/owner/uitrol/runs', { ...context, perPagina: standaardAantal });
    belofte.catch(() => {
      if (runsSlot?.belofte === belofte) runsSlot = null;
    });
    runsSlot = { sleutel, aantal: standaardAantal, gestartOp: nu, belofte };
  }
  if (!isVers(pogingenSlot, sleutel) || pogingenSlot.aantal !== standaardAantal) {
    const belofte = api.post('/api/owner/uitrol/pogingen', { ...context, limiet: standaardAantal });
    belofte.catch(() => {
      if (pogingenSlot?.belofte === belofte) pogingenSlot = null;
    });
    pogingenSlot = { sleutel, aantal: standaardAantal, gestartOp: nu, belofte };
  }
}

/** Одноразово споживає передзавантажений /overzicht (якщо свіжий), інакше виконує звичайний api.post. */
export function neemVoorgeladenOverzicht(context: UitrolContext, forceer = false): Promise<ApiResponse> {
  if (forceer) {
    overzichtSlot = null;
    return api.post('/api/owner/uitrol/overzicht', { ...context, forceer: true });
  }
  const sleutel = ctxSleutel(context);
  if (isVers(overzichtSlot, sleutel)) {
    const p = overzichtSlot.belofte;
    overzichtSlot = null;
    return p;
  }
  overzichtSlot = null;
  return api.post('/api/owner/uitrol/overzicht', context);
}

/** Одноразово споживає передзавантажений /runs з відповідним лімітом (5 або 50), інакше виконує звичайний api.post. */
export function neemVoorgeladenRuns(context: UitrolContext, perPagina: number): Promise<ApiResponse> {
  const sleutel = ctxSleutel(context);
  if (isVers(runsSlot, sleutel) && (runsSlot.aantal ?? 5) === perPagina) {
    const p = runsSlot.belofte;
    runsSlot = null;
    return p;
  }
  runsSlot = null;
  return api.post('/api/owner/uitrol/runs', { ...context, perPagina });
}

/** Одноразово споживає передзавантажений /pogingen з відповідним лімітом (5 або 50), інакше виконує звичайний api.post. */
export function neemVoorgeladenPogingen(context: UitrolContext, limiet: number): Promise<ApiResponse> {
  const sleutel = ctxSleutel(context);
  if (isVers(pogingenSlot, sleutel) && (pogingenSlot.aantal ?? 5) === limiet) {
    const p = pogingenSlot.belofte;
    pogingenSlot = null;
    return p;
  }
  pogingenSlot = null;
  return api.post('/api/owner/uitrol/pogingen', { ...context, limiet });
}

export function wisUitrolVoorlaad(): void {
  overzichtSlot = null;
  runsSlot = null;
  pogingenSlot = null;
}
