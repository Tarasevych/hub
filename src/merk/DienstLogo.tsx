import { Calendar, Globe, KeyRound, Mail, Monitor, Search, Server, Sparkles } from 'lucide-react';
import Merk from './Merk';

export type LogoKind =
  | 'windows' | 'linux' | 'macos' | 'chrome' | 'edge' | 'firefox' | 'opera' | 'brave' | 'vivaldi' | 'safari'
  | 'node' | 'browser' | 'docker' | 'google' | 'microsoft' | 'internal' | 'claude' | 'github' | 'device'
  | 'server' | 'search' | 'mail' | 'calendar' | 'grok' | 'cursor' | 'gemini' | 'copilot' | 'antigravity'
  | 'autoclaw' | 'zcode' | 'codex' | 'openai' | 'windsurf' | 'cline' | 'devin' | 'opencode' | 'mscopilot'
  | 'aiclient' | 'key';

const MERK_TEGEL = new Set<string>([
  'claude', 'grok', 'cursor', 'gemini', 'copilot', 'antigravity', 'autoclaw', 'codex',
  'openai', 'windsurf', 'cline', 'devin', 'opencode', 'mscopilot', 'zcode', 'internal',
]);
const MERK_GLIEFJE = new Set<string>([
  'windows', 'microsoft', 'google', 'chrome', 'edge', 'firefox', 'opera', 'brave',
  'vivaldi', 'safari', 'node', 'macos', 'linux', 'docker', 'github',
]);

/** Merkteken of pictogram op vaste maat zonder MCP-stijlbladen in de hoofdschil te trekken. */
export function Logo({ kind, size = 28, label }: { kind: LogoKind; size?: number; label?: string }) {
  const tegel = MERK_TEGEL.has(kind);
  if (tegel || MERK_GLIEFJE.has(kind)) {
    return (
      <Merk
        merk={kind}
        naam={label || kind}
        maat={size}
        titel={label || kind}
        vorm={tegel ? 'tegel' : 'gliefje'}
        className={`hub-logo hub-logo-${kind}`}
      />
    );
  }
  const p = { width: size, height: size, 'aria-label': label };
  switch (kind) {
    case 'aiclient': return <Sparkles {...p} className='hub-logo hub-logo-aiclient' />;
    case 'key': return <KeyRound {...p} className='hub-logo hub-logo-key' />;
    case 'server': return <Server {...p} className='hub-logo hub-logo-server' />;
    case 'search': return <Search {...p} className='hub-logo hub-logo-search' />;
    case 'mail': return <Mail {...p} className='hub-logo hub-logo-mail' />;
    case 'calendar': return <Calendar {...p} className='hub-logo hub-logo-calendar' />;
    case 'browser': return <Globe {...p} className='hub-logo hub-logo-browser' />;
    default: return <Monitor {...p} className='hub-logo hub-logo-device' />;
  }
}

export function agentLogo(agent: { platform: string | null; name?: string }): LogoKind {
  const p = (agent.platform || '').toLowerCase();
  const n = (agent.name || '').toLowerCase();
  if (p === 'browser') {
    if (/edge/.test(n)) return 'edge';
    if (/firefox/.test(n)) return 'firefox';
    return 'chrome';
  }
  if (/win/.test(p)) return 'windows';
  if (/darwin|mac/.test(p)) return 'macos';
  if (/linux|ubuntu|debian/.test(p)) return 'linux';
  return 'device';
}
