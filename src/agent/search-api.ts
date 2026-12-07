// Optional search API for `web_search`: Tavily or Brave with the user's free key. More reliable and faster
// than scraping results pages; with no key configured, the tool scrapes instead. Results are untrusted text
// like any page content and go back inside the boundary.
import type { SearchHit } from './research-tools';

export type SearchApiProvider = 'tavily' | 'brave';

export interface SearchApiConfig {
  provider: SearchApiProvider;
  apiKey: string;
}

const TIMEOUT_MS = 20_000;

/** One API search. Throws on a network or HTTP failure so the caller can fall back to scraping. */
export async function searchViaApi(
  config: SearchApiConfig,
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<SearchHit[]> {
  const key = config.apiKey.trim();
  if (!key) throw new Error('no search API key');
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  if (config.provider === 'tavily') {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, max_results: Math.min(10, Math.max(1, limit)), include_answer: false }),
      signal: combined,
    });
    if (!response.ok) throw new Error(`Tavily answered ${response.status}`);
    const body = (await response.json()) as { results?: Array<{ title?: string; url?: string; content?: string }> };
    return (body.results ?? [])
      .filter(r => r.title && r.url)
      .map(r => ({ title: r.title!, url: r.url!, snippet: (r.content ?? '').replace(/\s+/g, ' ').slice(0, 300) }));
  }
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.min(10, Math.max(1, limit))}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': key },
    signal: combined,
  });
  if (!response.ok) throw new Error(`Brave answered ${response.status}`);
  const body = (await response.json()) as {
    web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
  };
  return (body.web?.results ?? [])
    .filter(r => r.title && r.url)
    .map(r => ({ title: r.title!, url: r.url!, snippet: (r.description ?? '').replace(/\s+/g, ' ').slice(0, 300) }));
}
