// Прапорці `telegram-aanmelden-v1` (міграція 0201) та `telegram-aanmeld-maket-v1` (міграція 0321, макет №169).
// Делегує до центрального сховища `functievlag-lezen` та зберігає вибраний стиль вікна входу ('compact' | 'maket').
import { useCallback, useEffect, useState } from 'react';
import { TELEGRAM_VLAG } from '../../shared/telegram-aanmelden/model';
import { laadVlaggen, useVlag, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const TELEGRAM_MAKET_VLAG = 'telegram-aanmeld-maket-v1';
export type TelegramInlogStijl = 'compact' | 'maket';

const SLEUTEL = `mr-vlag:${TELEGRAM_VLAG}`;
const STIJL_SLEUTEL = 'mr-tg-inlog-stijl';
const STIJL_EVENT = 'mr:tg-inlog-stijl';
const MAKET_PUB_SLEUTEL = `mr-vlag-pub:${TELEGRAM_MAKET_VLAG}`;

function leesHint(): boolean {
  try { return sessionStorage.getItem(SLEUTEL) === '1'; } catch { return false; }
}

export async function laadTelegramVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(TELEGRAM_VLAG)?.value === true;
  if (m.has(TELEGRAM_VLAG)) {
    try { sessionStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch { /* без сховища сеансу */ }
  }
  return aan;
}

export function useTelegramVlag(): boolean {
  const { aan, klaar } = useVlagStaat(TELEGRAM_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(TELEGRAM_VLAG, false) : leesHint();
  return aan;
}

export function leesTelegramInlogStijl(): TelegramInlogStijl {
  try {
    return localStorage.getItem(STIJL_SLEUTEL) === 'maket' ? 'maket' : 'compact';
  } catch {
    return 'compact';
  }
}

export function zetTelegramInlogStijl(stijl: TelegramInlogStijl): void {
  const veilig: TelegramInlogStijl = stijl === 'maket' ? 'maket' : 'compact';
  try {
    localStorage.setItem(STIJL_SLEUTEL, veilig);
  } catch {
    /* сховище недоступне */
  }
  try {
    window.dispatchEvent(new CustomEvent(STIJL_EVENT, { detail: veilig }));
  } catch {
    /* поза оглядачем */
  }
}

export function useTelegramMaketVlag(): boolean {
  const aan = useVlag(TELEGRAM_MAKET_VLAG, false);
  useEffect(() => {
    try {
      localStorage.setItem(MAKET_PUB_SLEUTEL, aan ? '1' : '0');
    } catch {
      /* сховище недоступне */
    }
  }, [aan]);
  return aan;
}

export function useTelegramInlogStijl(): [TelegramInlogStijl, (stijl: TelegramInlogStijl) => void] {
  const [stijl, setStijl] = useState<TelegramInlogStijl>(leesTelegramInlogStijl);
  useEffect(() => {
    const bijWijziging = () => setStijl(leesTelegramInlogStijl());
    window.addEventListener(STIJL_EVENT, bijWijziging);
    window.addEventListener('storage', bijWijziging);
    return () => {
      window.removeEventListener(STIJL_EVENT, bijWijziging);
      window.removeEventListener('storage', bijWijziging);
    };
  }, []);
  const kies = useCallback((s: TelegramInlogStijl) => {
    zetTelegramInlogStijl(s);
    setStijl(s === 'maket' ? 'maket' : 'compact');
  }, []);
  return [stijl, kies];
}
