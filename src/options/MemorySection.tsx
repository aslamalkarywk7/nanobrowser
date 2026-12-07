// Settings → Memory: what the agent keeps across conversations — the custom instructions the user writes, and the
// long-term memory it extracted from earlier conversations, which the user can review, edit or clear here.
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, settingsStorage } from '@src/store/settings';
import { CUSTOM_INSTRUCTIONS_MAX, MEMORY_MAX_SENT } from '@src/store/types';
import { useStorage } from '@src/ui/hooks';
import { t } from '@src/ui/i18n';
import { Select } from '@src/ui/components';
import { KeyInput } from './ProvidersSection';
import { SettingsCard, SettingsRow } from './SettingsCard';

/**
 * Custom instructions: edited here only, kept as typed and saved after a pause or on leaving the field, so the stored
 * value never moves the caret.
 */
function CustomInstructions() {
  const settings = useStorage(settingsStorage, DEFAULT_SETTINGS);
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const value = draft ?? settings.customInstructions;
  const save = (text: string) => {
    clearTimeout(timer.current);
    void settingsStorage.set(s => ({ ...s, customInstructions: text })).then(() => setSaved(true));
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <SettingsCard
      title={t('agent.instructions')}
      description={t('agent.instructionsHint')}
      className="flex flex-col gap-2">
      <textarea
        aria-label={t('agent.instructions')}
        value={value}
        rows={6}
        maxLength={CUSTOM_INSTRUCTIONS_MAX}
        className="rounded-lg border border-nb-border bg-nb-bg px-3 py-2 text-[15px] leading-relaxed focus:border-nb-accent focus:outline-none focus:ring-2 focus:ring-nb-accent/25"
        onChange={e => {
          const text = e.target.value;
          setDraft(text);
          setSaved(false);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => save(text), 600);
        }}
        onBlur={() => draft !== null && draft !== settings.customInstructions && save(draft)}
      />
      <p className="text-sm text-nb-muted">
        {t('agent.instructionsCount', {
          count: value.length.toLocaleString(),
          max: CUSTOM_INSTRUCTIONS_MAX.toLocaleString(),
        })}
        {saved && draft !== null && draft === settings.customInstructions ? ` · ${t('agent.instructionsSaved')}` : ''}
      </p>
    </SettingsCard>
  );
}

/**
 * Long-term memory: facts the agent extracted from finished conversations. Read here, editable and clearable; the
 * agent merges new facts in after each successful run and never overwrites an edit made since.
 */
function LongTermMemory() {
  const settings = useStorage(settingsStorage, DEFAULT_SETTINGS);
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const value = draft ?? settings.longTermMemory;
  const save = (text: string) => {
    clearTimeout(timer.current);
    void settingsStorage.set(s => ({ ...s, longTermMemory: text })).then(() => setSaved(true));
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const clear = () => {
    setDraft('');
    save('');
  };
  return (
    <SettingsCard
      title={t('agent.memory')}
      description={t('agent.memoryHint')}
      className="flex flex-col gap-2">
      <textarea
        aria-label={t('agent.memory')}
        value={value}
        rows={6}
        maxLength={MEMORY_MAX_SENT}
        placeholder={t('agent.memoryEmpty')}
        className="rounded-lg border border-nb-border bg-nb-bg px-3 py-2 text-[15px] leading-relaxed focus:border-nb-accent focus:outline-none focus:ring-2 focus:ring-nb-accent/25"
        onChange={e => {
          const text = e.target.value;
          setDraft(text);
          setSaved(false);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => save(text), 600);
        }}
        onBlur={() => draft !== null && draft !== settings.longTermMemory && save(draft)}
      />
      <p className="text-sm text-nb-muted">
        {t('agent.instructionsCount', {
          count: value.length.toLocaleString(),
          max: MEMORY_MAX_SENT.toLocaleString(),
        })}
        {saved && draft !== null && draft === settings.longTermMemory ? ` · ${t('agent.instructionsSaved')}` : ''}
      </p>
      <div className="flex">
        <button
          type="button"
          disabled={!value.trim()}
          onClick={clear}
          className="rounded-lg border border-nb-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-nb-surface disabled:opacity-40 disabled:hover:bg-transparent">
          {t('agent.memoryClear')}
        </button>
      </div>
    </SettingsCard>
  );
}

/** Optional search API for `web_search`: a free Tavily or Brave key. With no key, results pages are scraped. */
function SearchApi() {
  const settings = useStorage(settingsStorage, DEFAULT_SETTINGS);
  const [draft, setDraft] = useState<string | null>(null);
  const [provider, setProvider] = useState<'tavily' | 'brave'>(settings.searchApi?.provider ?? 'tavily');
  const saved = settings.searchApi;
  const value = draft ?? saved?.apiKey ?? '';
  const save = (text: string, p: 'tavily' | 'brave') =>
    void settingsStorage.set(s => ({
      ...s,
      searchApi: text.trim() ? { provider: p, apiKey: text.trim() } : null,
    }));
  return (
    <SettingsCard title={t('searchapi.title')} description={t('searchapi.hint')} className="flex flex-col gap-2">
      <SettingsRow label={t('searchapi.provider')}>
        <Select
          aria-label={t('searchapi.provider')}
          value={provider}
          onChange={e => {
            const next = e.target.value as 'tavily' | 'brave';
            setProvider(next);
            if (saved) save(saved.apiKey, next);
          }}>
          <option value="tavily">Tavily</option>
          <option value="brave">Brave Search</option>
        </Select>
      </SettingsRow>
      <SettingsRow label={t('searchapi.key')}>
        <KeyInput
          label={t('searchapi.key')}
          className="w-full sm:max-w-sm"
          value={value}
          onChange={setDraft}
          onKeyDown={e => {
            if (e.key === 'Enter') save(value, provider);
          }}
        />
      </SettingsRow>
      {saved ? (
        <p className="text-sm text-nb-muted">{t('searchapi.saved', { provider: saved.provider })}</p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!value.trim()}
          onClick={() => save(value, provider)}
          className="rounded-lg bg-nb-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-nb-accent-strong disabled:opacity-40">
          {t('common.save')}
        </button>
        {saved ? (
          <button
            type="button"
            onClick={() => {
              setDraft('');
              void settingsStorage.set(s => ({ ...s, searchApi: null }));
            }}
            className="rounded-lg border border-nb-border px-3 py-1.5 text-sm font-medium hover:bg-nb-surface">
            {t('models.clearKey')}
          </button>
        ) : null}
      </div>
    </SettingsCard>
  );
}

export function MemorySection() {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="sr-only">{t('settings.nav.memory')}</h2>
      <CustomInstructions />
      <LongTermMemory />
      <SearchApi />
    </div>
  );
}
