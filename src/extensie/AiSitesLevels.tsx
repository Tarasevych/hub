import { useState } from 'react';
import type { Tr } from '../mcp-ui';

const SITES = [
  { id: 'claude', name: 'Claude', host: 'claude.ai' },
  { id: 'chatgpt', name: 'ChatGPT', host: 'chatgpt.com' },
  { id: 'gemini', name: 'Gemini', host: 'gemini.google.com' },
  { id: 'grok', name: 'Grok', host: 'grok.com' },
  { id: 'copilot', name: 'Microsoft Copilot', host: 'copilot.microsoft.com' },
];

const LEVELS = [
  { id: 'read', uk: 'Лише читання', nl: 'Alleen lezen' },
  { id: 'click', uk: 'Читання + кліки', nl: 'Lezen + klikken' },
  { id: 'full', uk: 'Повний доступ', nl: 'Volledige toegang' },
];

export default function AiSitesLevels({ tr }: { tr: Tr }) {
  const [levels, setLevels] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section className='ag-blok' data-ag-blok='ai-sites'>
      <h3>{tr('Сайти ШІ', 'AI-sites')}</h3>
      {SITES.map((s) => {
        const cur = levels[s.id] || 'read';
        const label = LEVELS.find((l) => l.id === cur);
        return (
          <div key={s.id} className='ag-rij'>
            <strong>{s.name}</strong> <small>{s.host}</small>
            <span>{tr(label?.uk ?? '', label?.nl ?? '')}</span>
            <button type='button' onClick={() => setEditing(editing === s.id ? null : s.id)}>
              {tr('Змінити', 'Wijzigen')}
            </button>
            {editing === s.id && (
              <div>
                {LEVELS.map((l) => (
                  <label key={l.id}>
                    <input type='radio' name={s.id} checked={cur === l.id} onChange={() => { setLevels({ ...levels, [s.id]: l.id }); setEditing(null); }} />
                    {tr(l.uk, l.nl)}
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
