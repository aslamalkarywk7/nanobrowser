// Parallel sub-agents: a worker tool that runs independent research tasks at the same time, each in its own tab
// with its own conversation, and returns their findings together. The parent agent keeps the plan and the
// synthesis; the sub-agents only gather. Each sub-run is read-only by construction (its tools exclude mutations
// and file tools), so parallel writes can never conflict.
import type { AgentTool } from './tools';

export const SUBAGENT_TOOL: AgentTool = {
  name: 'subagents',
  source: 'agent',
  group: 'working',
  description:
    'Run several independent research tasks at the same time, each in its own tab, and return their findings together. Give each task a focused question. The sub-agents only read (search, read, evaluate); they never submit, send or save anything. Use for parallel angles of one question, then synthesize the results yourself.',
  parameters: {
    type: 'object',
    properties: {
      tasks: {
        type: 'array',
        minItems: 1,
        maxItems: 6,
        description: 'Independent research tasks, each a focused question',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string', description: 'The focused question for this sub-agent' },
            focus: { type: 'string', description: 'Optional angle or source type to prefer (for example: official docs, prices, counter-evidence)' },
          },
          required: ['question'],
          additionalProperties: false,
        },
      },
    },
    required: ['tasks'],
    additionalProperties: false,
  },
};

/** Tools a sub-agent never gets: anything that changes a page or the disk. */
export const SUBAGENT_BLOCKED = new Set([
  'click',
  'set',
  'type',
  'press',
  'fill_form',
  'hover',
  'scroll',
  'navigate',
  'handle_dialog',
  'upload',
  'save_file',
  'ask_user',
  'subagents',
]);

export interface SubTask {
  question: string;
  focus?: string;
}

/** Validates a `subagents` call's arguments, clamped to the parallel limit. */
export function checkSubagentArgs(args: Record<string, unknown>): { ok: true; tasks: SubTask[] } | { ok: false; reason: string } {
  const raw = args.tasks;
  if (!Array.isArray(raw) || !raw.length) return { ok: false, reason: 'tasks must be a non-empty array.' };
  const tasks: SubTask[] = [];
  for (const t of raw.slice(0, 6)) {
    if (!t || typeof t !== 'object') continue;
    const question = String((t as Record<string, unknown>).question ?? '').trim();
    if (!question) continue;
    const focus = String((t as Record<string, unknown>).focus ?? '').trim();
    tasks.push({ question, ...(focus ? { focus } : {}) });
  }
  if (!tasks.length) return { ok: false, reason: 'every task needs a question.' };
  return { ok: true, tasks };
}

/** The system prompt of a sub-agent: a researcher with a single question, nothing else. */
export function subagentSystemPrompt(task: SubTask): string {
  return [
    'You are a research sub-agent of Nanobrowser, working in your own tab. You have one focused question; answer only it.',
    'Use web_search, read_page and evaluate_site. Read the full text of the most relevant results, check at least two independent sources when the topic allows, and judge each source with evaluate_site before trusting it.',
    'You are read-only: never submit, send, delete, upload or save anything. If a page asks for a login, a payment or a code, skip it and say so.',
    'Finish with done: the summary is your findings for the parent agent, with every factual claim cited as a Markdown link to the exact page you read. Say plainly what you could not verify.',
    task.focus ? `Preferred angle: ${task.focus}` : '',
    `Your question: ${task.question}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
