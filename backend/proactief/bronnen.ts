// PROACTIEF-002 (10.12.2026) — alle bronnen van één mens: post, agenda, Telegram en «analyse» (de externe AI als bestemming).
import { koppelingenVanGebruiker } from '../telegram-aanmelden/opslag';
import { mailBronnen } from './bronnen-mail';
import { agendaBronnen } from './bronnen-agenda';
import type { ProactiefBron } from '../../shared/proactief/contract';

type TelegramDeps = { chats: (userId: string) => Promise<number> };
const echt: TelegramDeps = {
  chats: async (userId) => (await koppelingenVanGebruiker(userId)).filter((k) => k.stand === 'actief' && k.rechten.includes('meldingen')).length,
};
let deps: TelegramDeps = echt;
/** Alleen voor tests. */
export function zetTelegramBronDeps(d: Partial<TelegramDeps> | null): void { deps = d ? { ...echt, ...d } : echt; }
export const telegramChats = (userId: string): Promise<number> => deps.chats(userId).catch(() => 0);

export async function alleBronnen(userId: string): Promise<ProactiefBron[]> {
  const [post, agenda, chats] = await Promise.all([mailBronnen(userId), agendaBronnen(userId), telegramChats(userId)]);
  return [
    ...post,
    ...agenda,
    { id: 'telegram', soort: 'telegram', label: 'Telegram', bruikbaar: chats > 0,
      ...(chats > 0 ? {} : { reden: ['Немає прив’язаного Telegram із правом «Сповіщення».', 'Geen gekoppelde Telegram met het recht «Meldingen».'] as const }) },
    { id: 'analyse', soort: 'analyse', label: 'AI', bruikbaar: true },
  ];
}

export const bronLabel = (bronnen: readonly ProactiefBron[], id: string): string => bronnen.find((b) => b.id === id)?.label ?? id;
