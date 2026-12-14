// Pure regels voor strikte BCC-vertakking en antwoord-isolatie in e-mailthreads.
// Geen Node-imports: wordt gedeeld tussen server (backend/) en browser (src/).
import { adresVan, adressenVan } from './mail-afzenders';

export type BccIsolatieBericht = {
  id: string;
  threadId: string;
  accountId?: string;
  sourceAccountId?: string;
  sourceAccountEmail?: string;
  internetMessageId?: string;
  inReplyTo?: string;
  references?: string;
  subject?: string;
  from?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  replyTo?: string;
  receivedAt?: number;
  labelIds?: string[];
  bccIsolatedContext?: boolean;
};

export type ThreadBranchItem<T extends BccIsolatieBericht = BccIsolatieBericht> = {
  id: string;
  branchKey: string;
  isBroadcast: boolean;
  externalParticipants: string[];
  message: T;
};

export type ThreadBranchGroup<T extends BccIsolatieBericht = BccIsolatieBericht> = {
  branchKey: string;
  isBroadcast: boolean;
  externalParticipants: string[];
  messages: T[];
};

export type ThreadBranchClassification<T extends BccIsolatieBericht = BccIsolatieBericht> = {
  hasBccBoundary: boolean;
  baseKey: string;
  branchByMessageId: Map<string, string>;
  branchByRowKey: Map<string, string>;
  items: ThreadBranchItem<T>[];
  branches: ThreadBranchGroup<T>[];
};

const normEmail = (value: unknown): string => adresVan(value).adres;

const uniqueEmails = (items: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const email = normEmail(raw);
    if (email && !seen.has(email)) {
      seen.add(email);
      out.push(email);
    }
  }
  return out.sort();
};

const normalizeOwnSet = (ownEmails: readonly string[], messages: readonly BccIsolatieBericht[]): Set<string> => {
  const set = new Set<string>();
  for (const email of ownEmails) {
    const norm = normEmail(email);
    if (norm) set.add(norm);
  }
  for (const msg of messages) {
    const norm = normEmail(msg.sourceAccountEmail);
    if (norm) set.add(norm);
    if ((msg.labelIds || []).includes('SENT')) {
      const fromNorm = normEmail(msg.from);
      if (fromNorm) set.add(fromNorm);
    }
  }
  return set;
};

const accountOfMessage = <T extends BccIsolatieBericht>(
  message: T,
  accountIdOf?: (m: T) => string,
  override?: string,
): string => String(override ?? (accountIdOf ? accountIdOf(message) : undefined) ?? message.sourceAccountId ?? message.accountId ?? '').trim();

const baseThreadKey = (accountId: string, threadId: string, messageId: string): string => {
  const tid = String(threadId || messageId || '').trim();
  return accountId ? `${accountId}:${tid}` : tid;
};

const fnv1aHex = (input: string): string => {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
};

export const canonicalParticipantKey = (emails: readonly string[]): string => {
  const clean = uniqueEmails(emails);
  if (!clean.length) return 'self';
  const joined = clean.join(',');
  if (clean.length <= 2 && joined.length <= 96) return joined;
  return `grp-${fnv1aHex(joined)}`;
};

type MessageSignals = {
  fromAddr: string;
  replyToAddr: string;
  toAddrs: string[];
  ccAddrs: string[];
  bccAddrs: string[];
  extToCc: string[];
  extSender: string;
  extAll: string[];
  isFromOwn: boolean;
  isBroadcast: boolean;
};

const analyzeMessage = (message: BccIsolatieBericht, ownSet: Set<string>): MessageSignals => {
  const fromAddr = normEmail(message.from);
  const replyToAddr = normEmail(message.replyTo);
  const toAddrs = adressenVan(message.to).map((a) => a.adres);
  const ccAddrs = adressenVan(message.cc).map((a) => a.adres);
  const bccAddrs = adressenVan(message.bcc).map((a) => a.adres);
  const labels = message.labelIds || [];
  const isFromOwn = Boolean(
    (fromAddr && ownSet.has(fromAddr)) ||
      labels.includes('SENT'),
  );
  const extToCc = uniqueEmails([...toAddrs, ...ccAddrs].filter((a) => !ownSet.has(a)));
  const primaryExt = replyToAddr && !ownSet.has(replyToAddr) ? replyToAddr : fromAddr && !ownSet.has(fromAddr) ? fromAddr : '';
  const extSender = !isFromOwn ? primaryExt : '';
  const extAll = uniqueEmails([...(extSender ? [extSender] : []), ...extToCc]);
  const isBroadcast = Boolean(
    isFromOwn && bccAddrs.length > 0 && (bccAddrs.length > 1 || extToCc.length > 0),
  );
  return { fromAddr, replyToAddr, toAddrs, ccAddrs, bccAddrs, extToCc, extSender, extAll, isFromOwn, isBroadcast };
};

const setsDisjointNonEmpty = (a: readonly string[], b: readonly string[]): boolean => {
  if (!a.length || !b.length) return false;
  const setB = new Set(b);
  return !a.some((item) => setB.has(item));
};

const setsIntersect = (a: readonly string[], b: readonly string[]): boolean => {
  if (!a.length || !b.length) return false;
  const setB = new Set(b);
  return a.some((item) => setB.has(item));
};

const extractHeaderTokens = (value?: string): string[] =>
  String(value || '')
    .split(/\s+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

const detectSingleThreadBoundary = <T extends BccIsolatieBericht>(
  messages: readonly T[],
  signals: Map<T, MessageSignals>,
): boolean => {
  if (messages.some((m) => (signals.get(m)?.bccAddrs.length || 0) > 0)) return true;
  if (messages.length < 2) return false;

  // Controleer of twee berichten met disjuncte externe deelnemers NIET samen zichtbaar waren
  // in een gemeenschappelijke niet-BCC To/Cc-geschiedenis (zoals geval C2: normale To/Cc zonder BCC).
  const isExplainedBySharedParent = (a: T, b: T): boolean => {
    const sA = signals.get(a)!;
    const sB = signals.get(b)!;
    return messages.some((parent) => {
      const sP = signals.get(parent)!;
      if (sP.isBroadcast) return false;
      return setsIntersect(sP.extAll, sA.extAll) && setsIntersect(sP.extAll, sB.extAll);
    });
  };

  const nonSender = messages.filter((m) => !signals.get(m)?.isFromOwn);
  for (let i = 0; i < nonSender.length; i += 1) {
    const msgA = nonSender[i];
    const sA = signals.get(msgA)!;
    if (!sA.extAll.length) continue;
    for (let j = i + 1; j < nonSender.length; j += 1) {
      const msgB = nonSender[j];
      const sB = signals.get(msgB)!;
      if (!sB.extAll.length) continue;
      if (
        (sA.extToCc.length === 0 || sB.extToCc.length === 0) &&
        setsDisjointNonEmpty(sA.extAll, sB.extAll) &&
        !isExplainedBySharedParent(msgA, msgB)
      ) {
        return true;
      }
    }
    // Een inkomend antwoord dat enkel aan ownEmails gericht is, naast een verzonden/ander bericht aan een andere externe ontvanger.
    if (sA.extToCc.length === 0) {
      for (const other of messages) {
        if (other === msgA) continue;
        const sO = signals.get(other)!;
        if (setsDisjointNonEmpty(sA.extAll, sO.extAll) && !isExplainedBySharedParent(msgA, other)) {
          return true;
        }
      }
    }
  }
  return false;
};

const cloneMessageWithRedactedBcc = <T extends BccIsolatieBericht>(
  message: T,
  allowedBccEmails: Set<string>,
  markContext: boolean,
): T => {
  const keptBcc = adressenVan(message.bcc)
    .filter((entry) => allowedBccEmails.has(entry.adres))
    .map((entry) => (entry.naam ? `${entry.naam} <${entry.adres}>` : entry.adres))
    .join(', ');
  let cloned: T;
  if (typeof structuredClone === 'function') {
    cloned = structuredClone(message);
  } else {
    cloned = JSON.parse(JSON.stringify(message)) as T;
  }
  return {
    ...cloned,
    bcc: keptBcc,
    ...(markContext ? { bccIsolatedContext: true } : {}),
  };
};

/**
 * Berekent een stabiele branchKey voor een afzonderlijk lijstbericht (bijv. Sent met BCC).
 * Voor detectie over meerdere berichten in dezelfde Gmail-thread gebruikt u `classifyThreadBranches`.
 */
export function bccBranchKey<T extends BccIsolatieBericht>(
  message: T,
  ownEmails: readonly string[] = [],
  accountIdOverride?: string,
): string {
  const ownSet = normalizeOwnSet(ownEmails, [message]);
  const acc = accountOfMessage(message, undefined, accountIdOverride);
  const base = baseThreadKey(acc, message.threadId, message.id);
  const sig = analyzeMessage(message, ownSet);
  if (sig.bccAddrs.length > 0) {
    if (sig.bccAddrs.length === 1 && sig.extToCc.length === 0) {
      return `${base}:bcc:${canonicalParticipantKey(sig.bccAddrs)}`;
    }
    return `${base}:bcc:broadcast:${message.id}`;
  }
  return base;
}

/**
 * Classificeert alle berichten (één thread of volledige lijst) en kent bij BCC-grenzen
 * stabiele geïsoleerde `branchKey`-waarden toe per externe gesprekspartner.
 */
export function classifyThreadBranches<T extends BccIsolatieBericht>(
  messages: readonly T[],
  ownEmails: readonly string[] = [],
  accountIdOf?: (m: T) => string,
): ThreadBranchClassification<T> {
  const ownSet = normalizeOwnSet(ownEmails, messages);
  const byBase = new Map<string, T[]>();
  const signals = new Map<T, MessageSignals>();

  for (const msg of messages) {
    signals.set(msg, analyzeMessage(msg, ownSet));
    const acc = accountOfMessage(msg, accountIdOf);
    const base = baseThreadKey(acc, msg.threadId, msg.id);
    const group = byBase.get(base);
    if (group) group.push(msg);
    else byBase.set(base, [msg]);
  }

  const branchByMessageId = new Map<string, string>();
  const branchByRowKey = new Map<string, string>();
  const items: ThreadBranchItem<T>[] = [];
  const groupBuckets = new Map<string, ThreadBranchGroup<T>>();
  let anyBoundary = false;

  for (const [base, group] of byBase) {
    const hasBoundary = detectSingleThreadBoundary(group, signals);
    if (hasBoundary) anyBoundary = true;

    const nonBroadcastByMid = new Map<string, T>();
    if (hasBoundary) {
      for (const m of group) {
        const s = signals.get(m)!;
        const mid = String(m.internetMessageId || '').trim().toLowerCase();
        if (!s.isBroadcast && mid) nonBroadcastByMid.set(mid, m);
      }
    }

    const resolvedBranchKeys = new Map<T, string>();
    const resolving = new Set<T>();
    const resolveGroupBranchKey = (msg: T): { branchKey: string; externalParticipants: string[]; isBroadcast: boolean } => {
      const sig = signals.get(msg)!;
      if (!hasBoundary) {
        return { branchKey: base, externalParticipants: sig.extAll, isBroadcast: false };
      }
      if (sig.isBroadcast) {
        return {
          branchKey: `${base}:bcc:broadcast:${msg.id}`,
          externalParticipants: uniqueEmails([...sig.extToCc, ...sig.bccAddrs]),
          isBroadcast: true,
        };
      }
      const cached = resolvedBranchKeys.get(msg);
      const ownBranchEmails = sig.isFromOwn
        ? (sig.extToCc.length ? sig.extToCc : sig.bccAddrs)
        : sig.extAll;
      if (cached) {
        return { branchKey: cached, externalParticipants: ownBranchEmails, isBroadcast: false };
      }

      if (!resolving.has(msg)) {
        resolving.add(msg);
        const refCandidates = [
          ...extractHeaderTokens(msg.inReplyTo),
          ...extractHeaderTokens(msg.references).reverse(),
        ];
        const comparableOwn = sig.isFromOwn
          ? (sig.extToCc.length ? sig.extToCc : sig.bccAddrs)
          : sig.extAll;
        for (const token of refCandidates) {
          const parent = nonBroadcastByMid.get(token);
          if (!parent || parent === msg || resolving.has(parent)) continue;
          const parentSig = signals.get(parent)!;
          if (comparableOwn.length && setsIntersect(comparableOwn, parentSig.extAll)) {
            const parentResolved = resolveGroupBranchKey(parent);
            resolvedBranchKeys.set(msg, parentResolved.branchKey);
            resolving.delete(msg);
            return {
              branchKey: parentResolved.branchKey,
              externalParticipants: ownBranchEmails,
              isBroadcast: false,
            };
          }
        }
        resolving.delete(msg);
      }

      const fallbackKey = ownBranchEmails.length
        ? `${base}:bcc:${canonicalParticipantKey(ownBranchEmails)}`
        : `${base}:bcc:msg:${msg.id}`;
      resolvedBranchKeys.set(msg, fallbackKey);
      return { branchKey: fallbackKey, externalParticipants: ownBranchEmails, isBroadcast: false };
    };

    for (const msg of group) {
      const acc = accountOfMessage(msg, accountIdOf);
      const rowKey = acc ? `${acc}:${msg.id}` : msg.id;
      const resolved = resolveGroupBranchKey(msg);
      const branchKey = resolved.branchKey;
      const externalParticipants = resolved.externalParticipants;
      const isBroadcast = resolved.isBroadcast;

      branchByMessageId.set(msg.id, branchKey);
      branchByRowKey.set(rowKey, branchKey);
      items.push({ id: msg.id, branchKey, isBroadcast, externalParticipants, message: msg });

      const existing = groupBuckets.get(branchKey);
      if (existing) {
        existing.messages.push(msg);
        existing.externalParticipants = uniqueEmails([...existing.externalParticipants, ...externalParticipants]);
      } else {
        groupBuckets.set(branchKey, {
          branchKey,
          isBroadcast,
          externalParticipants: [...externalParticipants],
          messages: [msg],
        });
      }
    }
  }

  const firstBase = messages[0]
    ? baseThreadKey(accountOfMessage(messages[0], accountIdOf), messages[0].threadId, messages[0].id)
    : '';

  return {
    hasBccBoundary: anyBoundary,
    baseKey: firstBase,
    branchByMessageId,
    branchByRowKey,
    items,
    branches: [...groupBuckets.values()],
  };
}

/**
 * Isoleert een thread voor het geopende bericht (`anchorMessageId`):
 * - Zonder BCC-grens: alle berichten ongewijzigd.
 * - Bij een BCC-tak: enkel berichten uit die tak + eventuele gekloonde Sent-uitzending
 *   met alle andere BCC-ontvangers weggelakt (`bccIsolatedContext: true`).
 * - Bij de Sent-uitzending zelf als anker: enkel die Sent-uitzending zonder antwoorden te mengen.
 */
export function isolateThreadForMessage<T extends BccIsolatieBericht>(
  messages: readonly T[],
  anchorMessageId?: string,
  ownEmails: readonly string[] = [],
  accountIdOf?: (m: T) => string,
): { messages: T[]; bccIsolated: boolean; branchKey: string; bccNotice: string } {
  const ordered = [...messages].sort((a, b) => Number(a.receivedAt || 0) - Number(b.receivedAt || 0));
  const classification = classifyThreadBranches(ordered, ownEmails, accountIdOf);
  if (!classification.hasBccBoundary) {
    return {
      messages: ordered,
      bccIsolated: false,
      branchKey: classification.baseKey,
      bccNotice: '',
    };
  }

  const anchor = (anchorMessageId ? ordered.find((m) => m.id === anchorMessageId) : undefined) || ordered[ordered.length - 1];
  if (!anchor) {
    return { messages: [], bccIsolated: true, branchKey: classification.baseKey, bccNotice: 'bcc_branch_isolated' };
  }

  const anchorItem = classification.items.find((item) => item.id === anchor.id);
  const anchorBranchKey = anchorItem?.branchKey || classification.baseKey;
  if (anchorItem?.isBroadcast) {
    return {
      messages: [cloneMessageWithRedactedBcc(anchor, new Set(adressenVan(anchor.bcc).map((a) => a.adres)), false)],
      bccIsolated: true,
      branchKey: anchorBranchKey,
      bccNotice: 'bcc_broadcast_isolated',
    };
  }

  const branchItems = classification.items.filter((item) => item.branchKey === anchorBranchKey);
  const branchExternal = new Set(branchItems.flatMap((item) => item.externalParticipants));
  const branchIds = new Set(branchItems.map((item) => item.id));
  const firstBranchTime = branchItems.reduce(
    (min, item) => Math.min(min, Number(item.message.receivedAt || 0) || Number.MAX_SAFE_INTEGER),
    Number.MAX_SAFE_INTEGER,
  );
  const branchRefTokens = new Set(
    branchItems
      .flatMap((item) => [item.message.inReplyTo || '', item.message.references || ''])
      .join(' ')
      .split(/\s+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  );

  const result: T[] = [];
  for (const item of classification.items) {
    if (branchIds.has(item.id)) {
      result.push(item.message);
      continue;
    }
    if (item.isBroadcast) {
      const msgTime = Number(item.message.receivedAt || 0);
      const msgIdHeader = String(item.message.internetMessageId || '').trim().toLowerCase();
      const bccAddresses = adressenVan(item.message.bcc).map((a) => a.adres);
      const toCcAddresses = [...adressenVan(item.message.to), ...adressenVan(item.message.cc)].map((a) => a.adres);
      const matchesParticipant = [...bccAddresses, ...toCcAddresses].some((a) => branchExternal.has(a));
      const matchesReference = Boolean(msgIdHeader && branchRefTokens.has(msgIdHeader));
      const precedesBranch = msgTime <= firstBranchTime;
      if ((matchesParticipant || matchesReference) && precedesBranch) {
        result.push(cloneMessageWithRedactedBcc(item.message, branchExternal, true));
      }
    }
  }

  result.sort((a, b) => Number(a.receivedAt || 0) - Number(b.receivedAt || 0));
  return {
    messages: result,
    bccIsolated: true,
    branchKey: anchorBranchKey,
    bccNotice: 'bcc_branch_isolated',
  };
}

/**
 * Bepaalt het veilige antwoorddoel, To/Cc-ontvangers en References-keten uitsluitend
 * binnen de al geïsoleerde `branchMessages` (nooit Bcc en nooit andere BCC-vertakkingen).
 */
export function safeReplyTargetAndRecipients<T extends BccIsolatieBericht>(
  branchMessages: readonly T[],
  targetMessageId: string | undefined,
  mode: 'sender' | 'all',
  ownEmails: readonly string[] = [],
): {
  target: T | null;
  to: string;
  cc: string[];
  inReplyTo: string;
  references: string[];
} {
  const ordered = [...branchMessages].sort((a, b) => Number(a.receivedAt || 0) - Number(b.receivedAt || 0));
  const latest = ordered[ordered.length - 1] || null;
  if (!latest) {
    return { target: null, to: '', cc: [], inReplyTo: '', references: [] };
  }
  const ownSet = normalizeOwnSet(ownEmails, ordered);
  const lastIncoming = [...ordered].reverse().find((m) => {
    if (m.bccIsolatedContext) return false;
    const addr = normEmail(m.replyTo || m.from);
    return Boolean(addr && !ownSet.has(addr) && !(m.labelIds || []).includes('SENT'));
  });
  const target = (targetMessageId ? ordered.find((m) => m.id === targetMessageId) : undefined) || lastIncoming || latest;
  const targetSignals = analyzeMessage(target, ownSet);

  const targetPrimary = target.bccIsolatedContext ? '' : normEmail(target.replyTo || target.from);
  const targetToCc = target.bccIsolatedContext
    ? []
    : [...adressenVan(target.to), ...adressenVan(target.cc)]
        .map((a) => a.adres)
        .filter((a) => !ownSet.has(a));
  const nonContextMessages = ordered.filter((m) => !m.bccIsolatedContext);
  const branchToCc = nonContextMessages
    .flatMap((m) => [
      normEmail(m.replyTo || m.from),
      ...adressenVan(m.from).map((a) => a.adres),
      ...adressenVan(m.to).map((a) => a.adres),
      ...adressenVan(m.cc).map((a) => a.adres),
    ])
    .filter((a) => Boolean(a && !ownSet.has(a)));

  const uniqueTargetParticipants = uniqueEmails(
    [targetPrimary, ...targetToCc].filter((a) => Boolean(a && !ownSet.has(a))),
  );
  const uniqueBranchParticipants = uniqueEmails(branchToCc);

  let to = '';
  let cc: string[] = [];

  if (!target.bccIsolatedContext && targetSignals.isFromOwn && targetSignals.isBroadcast && targetToCc.length === 0) {
    to = '';
    cc = [];
  } else if (mode === 'all') {
    const pool = [...new Set([...uniqueTargetParticipants, ...uniqueBranchParticipants])].slice(0, 50);
    to = (targetPrimary && !ownSet.has(targetPrimary) ? targetPrimary : pool[0]) || '';
    cc = pool.filter((a) => a.toLowerCase() !== to.toLowerCase());
  } else {
    to =
      (targetPrimary && !ownSet.has(targetPrimary) ? targetPrimary : '') ||
      targetToCc[0] ||
      uniqueBranchParticipants[0] ||
      '';
    cc = [];
  }

  // References uitsluitend uit de voorouderketen van `target` binnen `branchMessages`
  const targetIndex = ordered.findIndex((m) => m.id === target.id);
  const prefix = targetIndex >= 0 ? ordered.slice(0, targetIndex + 1) : [target];
  const prefixByMsgId = new Map<string, T>();
  for (const m of prefix) {
    const mid = String(m.internetMessageId || '').trim();
    if (mid) prefixByMsgId.set(mid.toLowerCase(), m);
  }

  const ancestorIds = new Set<string>();
  const refTokens = (m: T): string[] =>
    `${m.references || ''} ${m.inReplyTo || ''}`
      .split(/\s+/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith('<') && s.endsWith('>'));

  const visitedMsgIds = new Set<string>();
  const stack: T[] = [target];
  let walkedChain = false;
  while (stack.length) {
    const cur = stack.pop()!;
    if (visitedMsgIds.has(cur.id)) continue;
    visitedMsgIds.add(cur.id);
    for (const token of refTokens(cur)) {
      const hit = prefixByMsgId.get(token.toLowerCase());
      if (hit && !visitedMsgIds.has(hit.id)) {
        walkedChain = true;
        stack.push(hit);
      }
      // Alleen Message-IDs meenemen die tot de huidige geisoleerde tak behoren
      if (hit || prefix.length === 1) {
        ancestorIds.add(token);
      }
    }
    const mid = String(cur.internetMessageId || '').trim();
    if (mid) ancestorIds.add(mid);
  }

  if (!walkedChain && !target.inReplyTo && !target.references) {
    for (const m of prefix) {
      const mid = String(m.internetMessageId || '').trim();
      if (mid) ancestorIds.add(mid);
    }
  }

  const orderedRefs: string[] = [];
  const seenRefs = new Set<string>();
  for (const m of prefix) {
    const mid = String(m.internetMessageId || '').trim();
    if (mid && ancestorIds.has(mid) && !seenRefs.has(mid.toLowerCase())) {
      seenRefs.add(mid.toLowerCase());
      orderedRefs.push(mid);
    }
  }
  for (const token of ancestorIds) {
    if (!seenRefs.has(token.toLowerCase())) {
      seenRefs.add(token.toLowerCase());
      orderedRefs.push(token);
    }
  }

  return {
    target,
    to,
    cc,
    inReplyTo: String(target.internetMessageId || '').trim(),
    references: orderedRefs,
  };
}

/**
 * Bepaalt zowel de geïsoleerde BCC-tak (met voorkeur voor de expliciete `anchorMessageId` van de geopende
 * tak) als het veilige antwoorddoel en ontvangers binnen die tak. Voorkomt dat een antwoord op de
 * gecensureerde ouderkaart een verkeerde hoofd-To-ontvanger kiest of op zuivere BCC faalt.
 */
export function resolveIsolatedReplyContext<T extends BccIsolatieBericht>(
  messages: readonly T[],
  options: {
    anchorMessageId?: string;
    replyToMessageId?: string;
    replyMode?: 'sender' | 'all';
    ownEmails?: readonly string[];
  },
): {
  isolated: ReturnType<typeof isolateThreadForMessage<T>>;
  replyPlan: ReturnType<typeof safeReplyTargetAndRecipients<T>>;
} {
  const ordered = [...messages].sort((a, b) => Number(a.receivedAt || 0) - Number(b.receivedAt || 0));
  const ownEmails = options.ownEmails || [];
  const ownSet = normalizeOwnSet(ownEmails, ordered);
  const validAnchor = options.anchorMessageId && ordered.some((m) => m.id === options.anchorMessageId)
    ? options.anchorMessageId
    : '';
  const validReply = options.replyToMessageId && ordered.some((m) => m.id === options.replyToMessageId)
    ? options.replyToMessageId
    : '';
  let isolated = isolateThreadForMessage(ordered, validAnchor || validReply || undefined, ownEmails);
  if (validAnchor && validReply && validAnchor !== validReply && isolated.bccNotice === 'bcc_broadcast_isolated') {
    const byReply = isolateThreadForMessage(ordered, validReply, ownEmails);
    if (byReply.bccNotice !== 'bcc_broadcast_isolated') {
      isolated = byReply;
    }
  }
  const branchMessages = isolated.messages;
  const branchLastIncoming = [...branchMessages].reverse().find((m) => {
    if (m.bccIsolatedContext) return false;
    const addr = normEmail(m.replyTo || m.from);
    return Boolean(addr && !ownSet.has(addr));
  });
  const globalLastIncoming = [...ordered].reverse().find((m) => {
    const addr = normEmail(m.replyTo || m.from);
    return Boolean(addr && !ownSet.has(addr));
  });
  const effectiveTargetId =
    (validReply && branchMessages.some((m) => m.id === validReply) ? validReply : '') ||
    (!isolated.bccIsolated && (branchLastIncoming || globalLastIncoming)
      ? (branchLastIncoming || globalLastIncoming)!.id
      : '');
  const replyPlan = safeReplyTargetAndRecipients(
    branchMessages,
    effectiveTargetId || undefined,
    options.replyMode || 'sender',
    ownEmails,
  );
  return { isolated, replyPlan };
}
