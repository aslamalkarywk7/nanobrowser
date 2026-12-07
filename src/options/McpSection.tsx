// Settings → MCP servers: connect external programs (files, GitHub, databases, local tools) over streamable
// HTTP, and their tools become agent tools. Each server is added with a name and an endpoint, tested with a real
// tools/list call here, and its token (if any) never leaves this browser except to that server.
import { useState } from 'react';
import { mcpServersStorage } from '@src/store/settings';
import type { McpServerEntry } from '@src/store/settings';
import { McpClient } from '@src/store/mcp';
import { newId } from '@src/store/conversations';
import { Button, Input, Notice } from '@src/ui/components';
import { useStorage } from '@src/ui/hooks';
import { t } from '@src/ui/i18n';
import { TrashIcon } from '@src/ui/icons';
import { SettingsCard, SettingsRow } from './SettingsCard';

const EMPTY: McpServerEntry[] = [];

export function McpSection() {
  const servers = useStorage(mcpServersStorage, EMPTY);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [testing, setTesting] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, string>>({});

  const add = async () => {
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (!trimmedName || !trimmedUrl) return;
    const entry: McpServerEntry = {
      id: newId(),
      name: trimmedName,
      url: trimmedUrl,
      ...(token.trim() ? { token: token.trim() } : {}),
    };
    await mcpServersStorage.set(list => [...list, entry]);
    setName('');
    setUrl('');
    setToken('');
    void test(entry);
  };

  const test = async (server: McpServerEntry) => {
    setTesting(server.id);
    try {
      const tools = await new McpClient(server).listTools();
      setResults(prev => ({
        ...prev,
        [server.id]: t('mcp.testOk', { count: tools.length }),
      }));
    } catch (error) {
      setResults(prev => ({
        ...prev,
        [server.id]: t('mcp.testFailed', { error: (error as Error).message || String(error) }),
      }));
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <h2 className="sr-only">{t('settings.nav.mcp')}</h2>
      <SettingsCard title={t('mcp.title')} description={t('mcp.hint')} className="flex flex-col gap-4">
        <Notice tone="ok">{t('mcp.note')}</Notice>
        {servers.length ? (
          <ul className="flex flex-col gap-3">
            {servers.map(s => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-nb-border px-3 py-2">
                <span className="font-medium">{s.name}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-nb-muted">{s.url}</span>
                <Button onClick={() => void test(s)} disabled={testing === s.id}>
                  {testing === s.id ? t('mcp.testing') : t('mcp.test')}
                </Button>
                <button
                  type="button"
                  aria-label={t('mcp.remove', { name: s.name })}
                  title={t('mcp.remove', { name: s.name })}
                  className="rounded-md p-1.5 text-nb-muted hover:bg-nb-surface hover:text-nb-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent"
                  onClick={() => void mcpServersStorage.set(list => list.filter(x => x.id !== s.id))}>
                  <TrashIcon size={16} />
                </button>
                {results[s.id] ? (
                  <span className="w-full text-sm text-nb-muted" role="status">
                    {results[s.id]}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <SettingsRow label={t('mcp.name')}>
          <Input
            aria-label={t('mcp.name')}
            className="w-full sm:max-w-sm"
            value={name}
            placeholder="My computer files"
            onChange={e => setName(e.target.value)}
          />
        </SettingsRow>
        <SettingsRow label={t('mcp.url')} description={t('mcp.urlHint')}>
          <Input
            aria-label={t('mcp.url')}
            className="w-full sm:max-w-sm"
            value={url}
            placeholder="http://localhost:3000/mcp"
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') void add();
            }}
          />
        </SettingsRow>
        <SettingsRow label={t('mcp.token')} description={t('mcp.tokenHint')}>
          <Input
            aria-label={t('mcp.token')}
            type="password"
            autoComplete="off"
            className="w-full sm:max-w-sm"
            value={token}
            onChange={e => setToken(e.target.value)}
          />
        </SettingsRow>
        <div>
          <Button variant="primary" disabled={!name.trim() || !url.trim()} onClick={() => void add()}>
            {t('mcp.add')}
          </Button>
        </div>
      </SettingsCard>
    </div>
  );
}
