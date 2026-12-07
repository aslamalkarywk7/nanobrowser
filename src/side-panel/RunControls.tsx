// The user during a run: Continue after the turn cap, Resume after a restart, and the queue of messages typed while the
// agent works. There is no Take over: Stop gives the page back to the user, and a message carries the task on.
import type { QueuedMessage, RunStatus } from '@src/store/types';
import { t } from '@src/ui/i18n';

const button =
  'rounded-lg border border-nb-border bg-nb-bg px-2.5 py-1 text-xs font-medium shadow-sm transition-colors hover:border-nb-accent/40 hover:bg-nb-surface';

export function RunBar({
  status,
  onContinue,
  onResume,
}: {
  status: RunStatus;
  onContinue: () => void;
  onResume: () => void;
}) {
  if (status === 'capped') {
    return (
      <Bar text={t('run.capped')}>
        <button type="button" className={button} onClick={onContinue}>
          {t('run.continue')}
        </button>
      </Bar>
    );
  }
  if (status === 'interrupted') {
    return (
      <Bar text={t('run.interrupted')}>
        <button type="button" className={button} onClick={onResume}>
          {t('run.resume')}
        </button>
      </Bar>
    );
  }
  return null;
}

/** Live sub-agent chips: each parallel researcher's question, state and finding, above the composer. */
export function SubagentHud({
  items,
}: {
  items: Array<{ index: number; question: string; state: 'running' | 'done' | 'failed'; finding?: string }>;
}) {
  if (!items.length) return null;
  return (
    <div
      className="mx-2 flex flex-col gap-1 rounded-xl border border-nb-border bg-nb-bg/60 p-2 text-xs"
      aria-label={t('subagent.title')}>
      <span className="text-nb-muted">{t('subagent.title')}</span>
      <ul className="flex flex-col gap-1">
        {items.map(s => (
          <li key={s.index} className="flex items-start gap-1.5">
            <span
              aria-hidden="true"
              className={`mt-0.5 size-2 shrink-0 rounded-full ${s.state === 'running' ? 'animate-pulse bg-nb-accent' : s.state === 'done' ? 'bg-emerald-500' : 'bg-red-500'}`}
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{s.question}</span>
              {s.state === 'running' ? (
                <span className="text-nb-muted"> · {t('subagent.running')}</span>
              ) : s.finding ? (
                <span className="line-clamp-2 text-nb-muted"> — {s.finding}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Bar({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="mx-2 flex items-center gap-2 rounded-xl border border-nb-accent/15 bg-nb-surface px-3 py-1.5 text-xs">
      <span className="flex-1">{text}</span>
      {children}
    </div>
  );
}

export function QueueList({
  items,
  onEdit,
  onDelete,
}: {
  items: QueuedMessage[];
  onEdit: (item: QueuedMessage) => void;
  onDelete: (item: QueuedMessage) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="mx-2 flex flex-col gap-1 rounded-xl border border-dashed border-nb-border bg-nb-bg/60 p-2 text-xs">
      <span className="text-nb-muted">{t('queue.title')}</span>
      {items.map(item => (
        <div key={item.id} className="flex items-start gap-2">
          <span className="flex-1 whitespace-pre-wrap">{item.text}</span>
          <button type="button" className="text-nb-link underline" onClick={() => onEdit(item)}>
            {t('queue.edit')}
          </button>
          <button type="button" className="text-nb-link underline" onClick={() => onDelete(item)}>
            {t('queue.delete')}
          </button>
        </div>
      ))}
    </div>
  );
}
