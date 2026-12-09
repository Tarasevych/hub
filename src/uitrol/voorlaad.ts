// UITROL-004: ранній одноразовий префетч даних /updates паралельно із завантаженням чанка BeheerUitrolWeergave.
// Коли BeheerConsoleWeergave відкривається на маршруті /updates, запити /overzicht, /runs і /pogingen стартують негайно,
// не чекаючи вкладеного завантаження й монтування BeheerUitrolWeergave (~500–800 мс виграшу). Кожен слот одноразовий
// і живе щонайбільше 4 с, щоб ніколи не віддати застарілі дані на наступних опитуваннях чи після дій користувача.
import { api, type ApiResponse } from '../platform/client';

export type UitrolContext = { service: string; tabContext: string; sourceOrigin: string };

type VoorlaadSlot = {
  sleutel: string;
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

/** Запускає паралельний префетч /overzicht, /runs (5) та /pogingen (5), якщо слот ще порожній або прострочений. */
export function voorlaadUitrolGegevens(context: UitrolContext): void {
  const sleutel = ctxSleutel(context);
  const nu = Date.now();
  if (!isVers(overzichtSlot, sleutel)) {
    const belofte = api.post('/api/owner/uitrol/overzicht', context);
    belofte.catch(() => {
      if (overzichtSlot?.belofte === belofte) overzichtSlot = null;
    });
    overzichtSlot = { sleutel, gestartOp: nu, belofte };
  }
  if (!isVers(runsSlot, sleutel)) {
    const belofte = api.post('/api/owner/uitrol/runs', { ...context, perPagina: 5 });
    belofte.catch(() => {
      if (runsSlot?.belofte === belofte) runsSlot = null;
    });
    runsSlot = { sleutel, gestartOp: nu, belofte };
  }
  if (!isVers(pogingenSlot, sleutel)) {
    const belofte = api.post('/api/owner/uitrol/pogingen', { ...context, limiet: 5 });
    belofte.catch(() => {
      if (pogingenSlot?.belofte === belofte) pogingenSlot = null;
    });
    pogingenSlot = { sleutel, gestartOp: nu, belofte };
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

/** Одноразово споживає передзавантажений /runs (для perPagina === 5), інакше виконує звичайний api.post. */
export function neemVoorgeladenRuns(context: UitrolContext, perPagina: number): Promise<ApiResponse> {
  const sleutel = ctxSleutel(context);
  if (perPagina === 5 && isVers(runsSlot, sleutel)) {
    const p = runsSlot.belofte;
    runsSlot = null;
    return p;
  }
  if (perPagina === 5) runsSlot = null;
  return api.post('/api/owner/uitrol/runs', { ...context, perPagina });
}

/** Одноразово споживає передзавантажений /pogingen (для limiet === 5), інакше виконує звичайний api.post. */
export function neemVoorgeladenPogingen(context: UitrolContext, limiet: number): Promise<ApiResponse> {
  const sleutel = ctxSleutel(context);
  if (limiet === 5 && isVers(pogingenSlot, sleutel)) {
    const p = pogingenSlot.belofte;
    pogingenSlot = null;
    return p;
  }
  if (limiet === 5) pogingenSlot = null;
  return api.post('/api/owner/uitrol/pogingen', { ...context, limiet });
}

export function wisUitrolVoorlaad(): void {
  overzichtSlot = null;
  runsSlot = null;
  pogingenSlot = null;
}
