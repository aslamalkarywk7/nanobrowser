// Audit log: one line per worker-run tool call (research, critique, sub-agents, MCP, save), kept in the
// conversation's own entries as a notice-free `ui` record the user can export. It records what ran, where and
// when — never the tool's full output, so secrets in a result never enter the log.
import { appendEntry } from '@src/store/conversations';

export interface AuditLine {
  at: string;
  tool: string;
  where: string;
  ok: boolean;
}

/** Renders one audit line for the export and the activity view. */
export function renderAudit(line: AuditLine): string {
  return `${line.at} · ${line.tool} · ${line.where} · ${line.ok ? 'ok' : 'failed'}`;
}

/** Appends one audit record to a conversation. Best-effort: a failed write never fails the tool call. */
export async function auditTool(
  conversationId: string,
  tool: string,
  where: string,
  ok: boolean,
): Promise<void> {
  const line: AuditLine = { at: new Date().toISOString(), tool, where: where.slice(0, 200), ok };
  await appendEntry(conversationId, { type: 'ui', kind: 'notice', data: { audit: line } }).catch(() => undefined);
}
