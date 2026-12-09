// MCP client (streamable HTTP): connects an MCP server running on the user's computer or network, lists its
// tools, and proxies calls — so external programs (files, GitHub, databases, local tools) become agent tools
// named mcp_<server>_<tool>. A remote server's output is untrusted page-like content: it goes back to the model
// inside the boundary, and every call follows the run's mode like any other write. Pure protocol code; the
// worker owns the connections, the settings page owns the server list. Lives in the store so the options page
// may test a server without crossing the folder rules; the conversion to agent tools stays in src/agent.

export interface McpServerConfig {
  id: string;
  name: string;
  /** The server's endpoint, for example http://localhost:3000/mcp. */
  url: string;
  /** Optional bearer token, shown nowhere and sent only to this server. */
  token?: string;
}

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export interface McpCallResult {
  text: string;
  isError: boolean;
}

const MCP_PROTOCOL = '2025-03-26';
const MAX_RESULT_CHARS = 20_000;

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string;
  result?: unknown;
  error?: { code?: number; message?: string };
}

/** One streamable-HTTP MCP session: initialize, list, call. The transport offers no SSE on our side, and the
 *  server's JSON answers are read as plain JSON (an SSE stream, when sent, is read line by line for `data:`). */
export class McpClient {
  #endpoint: string;
  #token?: string;
  #sessionId: string | undefined;
  #nextId = 1;

  constructor(server: McpServerConfig) {
    this.#endpoint = server.url;
    this.#token = server.token?.trim() || undefined;
  }

  get connected(): boolean {
    return !!this.#sessionId;
  }

  async #headers(extra?: Record<string, string>): Promise<Record<string, string>> {
    return {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      ...(this.#sessionId ? { 'Mcp-Session-Id': this.#sessionId } : {}),
      ...(this.#token ? { Authorization: `Bearer ${this.#token}` } : {}),
      ...extra,
    };
  }

  async #post(body: unknown, signal?: AbortSignal): Promise<JsonRpcResponse> {
    const response = await fetch(this.#endpoint, {
      method: 'POST',
      headers: await this.#headers(),
      body: JSON.stringify(body),
      // A hung server must not hang the run: 30s per request, still cancellable by the run's signal.
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
    });
    const sid = response.headers.get('mcp-session-id');
    if (sid) this.#sessionId = sid;
    const text = await response.text();
    if (!response.ok) throw new Error(`MCP server answered ${response.status}: ${text.slice(0, 200) || response.statusText}`);
    return parseRpc(text);
  }

  async #notify(body: unknown, signal?: AbortSignal): Promise<void> {
    await fetch(this.#endpoint, {
      method: 'POST',
      headers: await this.#headers(),
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
    }).catch(() => undefined);
  }

  /** The handshake: initialize, then the initialized notification. Stores the session id for every later call. */
  async connect(signal?: AbortSignal): Promise<void> {
    if (this.#sessionId) return;
    const reply = await this.#post(
      {
        jsonrpc: '2.0',
        id: this.#nextId++,
        method: 'initialize',
        params: {
          protocolVersion: MCP_PROTOCOL,
          capabilities: {},
          clientInfo: { name: 'nanobrowser', version: '1.0.5' },
        },
      },
      signal,
    );
    if (reply.error) throw new Error(reply.error.message ?? 'MCP initialize failed');
    await this.#notify({ jsonrpc: '2.0', method: 'notifications/initialized' }, signal);
  }

  async listTools(signal?: AbortSignal): Promise<McpToolInfo[]> {
    await this.connect(signal);
    const reply = await this.#post({ jsonrpc: '2.0', id: this.#nextId++, method: 'tools/list', params: {} }, signal);
    if (reply.error) throw new Error(reply.error.message ?? 'MCP tools/list failed');
    const tools = (reply.result as { tools?: unknown } | undefined)?.tools;
    if (!Array.isArray(tools)) return [];
    return tools
      .filter((t): t is McpToolInfo => !!t && typeof t === 'object' && typeof (t as McpToolInfo).name === 'string')
      .map(t => ({
        name: t.name,
        description: typeof t.description === 'string' ? t.description : undefined,
        inputSchema: t.inputSchema,
      }));
  }

  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<McpCallResult> {
    await this.connect(signal);
    const reply = await this.#post(
      { jsonrpc: '2.0', id: this.#nextId++, method: 'tools/call', params: { name, arguments: args } },
      signal,
    );
    if (reply.error) return { text: `error MCP (${name}): ${reply.error.message ?? 'call failed'}`, isError: true };
    const result = reply.result as { content?: unknown; isError?: boolean } | undefined;
    const text = renderContent(result?.content);
    return { text: text.slice(0, MAX_RESULT_CHARS), isError: result?.isError === true };
  }
}

function parseRpc(text: string): JsonRpcResponse {
  const trimmed = text.trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed) as JsonRpcResponse;
  } catch {
    // An SSE stream: take the last complete `data:` frame as the JSON-RPC response.
    const frames = trimmed
      .split('\n')
      .filter(l => l.startsWith('data:'))
      .map(l => l.slice(5).trim())
      .filter(Boolean);
    for (let i = frames.length - 1; i >= 0; i--) {
      try {
        return JSON.parse(frames[i]) as JsonRpcResponse;
      } catch {
        /* keep looking */
      }
    }
    return {};
  }
}

/** MCP content blocks to plain text: text blocks verbatim, images noted, everything else JSON. */
export function renderContent(content: unknown): string {
  if (!Array.isArray(content)) return content === undefined ? '' : JSON.stringify(content);
  return content
    .map(block => {
      if (!block || typeof block !== 'object') return String(block ?? '');
      const b = block as { type?: string; text?: string; data?: string; mimeType?: string };
      if (b.type === 'text' && typeof b.text === 'string') return b.text;
      if (b.type === 'image') return `[image${b.mimeType ? ` ${b.mimeType}` : ''} from the MCP server]`;
      return JSON.stringify(block);
    })
    .join('\n');
}

/** The agent tool name for an MCP tool: mcp_<server>_<tool>, sanitized to a valid tool name. */
export function mcpToolName(serverName: string, toolName: string): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 40);
  return `mcp_${clean(serverName)}_${clean(toolName)}`.slice(0, 64);
}

/** An MCP input schema made safe to advertise: an object schema, or an empty one. */
export function saneSchema(schema: unknown): Record<string, unknown> {
  if (schema && typeof schema === 'object' && (schema as { type?: unknown }).type === 'object') {
    return schema as Record<string, unknown>;
  }
  return { type: 'object', properties: {}, additionalProperties: true };
}
