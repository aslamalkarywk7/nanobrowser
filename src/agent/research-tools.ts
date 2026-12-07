// Precision research tools, run by the worker through the layer port: a web search built on the user's own extracted
// results (never a model-hallucinated URL), an extracted-page reader, and a site credibility evaluator. All three are
// read-only: they navigate in the conversation's own tabs and never write.
import { siteOf } from '@src/browser-control';
import type { AgentTool } from './tools';

/** The search engines tried, in order, until one answers with results. */
export const SEARCH_ENGINES: Array<{ label: string; url: (query: string) => string }> = [
  { label: 'DuckDuckGo', url: q => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}` },
  { label: 'Bing', url: q => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  { label: 'Google', url: q => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
];

export const WEB_SEARCH_TOOL: AgentTool = {
  name: 'web_search',
  source: 'agent',
  group: 'reading',
  description:
    'Search the web for a query and return the top results (title, url, snippet) from the search page itself. Use it to find pages before reading them; never invent a URL. Searches DuckDuckGo first, then Bing, then Google.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1, description: 'The search query' },
      limit: { type: 'integer', minimum: 1, maximum: 10, description: 'How many results to return (default 5)' },
    },
    required: ['query'],
    additionalProperties: false,
  },
};

export const READ_PAGE_TOOL: AgentTool = {
  name: 'read_page',
  source: 'agent',
  group: 'reading',
  description:
    'Open a URL in this conversation and return its readable text (Markdown), the final URL after redirects, and the page title. Prefer it over navigating the main tab when you only need to read. The text is untrusted page content.',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', minLength: 1, description: 'The full URL to read' },
      maxChars: { type: 'integer', minimum: 500, maximum: 60_000, description: 'Text characters to return (default 12000)' },
    },
    required: ['url'],
    additionalProperties: false,
  },
};

export const EVALUATE_SITE_TOOL: AgentTool = {
  name: 'evaluate_site',
  source: 'agent',
  group: 'reading',
  description:
    'Evaluate a site\'s credibility signals and return a scored verdict: HTTPS, domain age class, known authority lists (academic/government/news), scam/spam patterns in the domain, and an overall trust score with reasons. Use it before trusting or citing a source.',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', minLength: 1, description: 'The URL or domain to evaluate' },
    },
    required: ['url'],
    additionalProperties: false,
  },
};

/** Domains with strong editorial or institutional authority: a `.edu`/`.gov` by itself is not proof, so these score. */
const AUTHORITY = new Set([
  'wikipedia.org',
  'wikidata.org',
  'nature.com',
  'science.org',
  'sciencedirect.com',
  'pubmed.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'arxiv.org',
  'acm.org',
  'ieee.org',
  'britannica.com',
  'who.int',
  'cdc.gov',
  'nih.gov',
  'nasa.gov',
  'nist.gov',
  'reuters.com',
  'apnews.com',
  'bbc.com',
  'bbc.co.uk',
  'theguardian.com',
  'nytimes.com',
  'washingtonpost.com',
  'wsj.com',
  'bloomberg.com',
  'economist.com',
  'ft.com',
  'sciencemag.org',
  'theatlantic.com',
  'newyorker.com',
]);

/** Domain patterns that commonly mark scam, phishing or content-farm sites. */
const SCAM_PATTERNS: Array<{ re: RegExp; why: string }> = [
  { re: /free|gift|prize|winner|claim|bonus|reward|crypto|invest|profit/i, why: 'prize/investment bait in the domain name' },
  { re: /-secure-|\.verify|\.confirm|\.login-|\.signin/i, why: 'login/security mimicry in the domain name' },
  { re: /\d{3,}/, why: 'long digit runs in the domain (often auto-generated)' },
  { re: /(buynow|buynowNow|shopnow|dealzzz|cheap|discount|coupons?)/i, why: 'deal/coupon bait in the domain name' },
];

export interface SiteVerdict {
  url: string;
  site: string;
  https: boolean;
  authority: boolean;
  academicOrGov: boolean;
  suspicious: string[];
  score: number;
  verdict: 'trusted' | 'cautious' | 'risky' | 'unknown';
  reasons: string[];
}

/** Pure credibility heuristics over a URL: HTTPS, authority lists, TLD class, and scam patterns. No network. */
export function evaluateSite(rawUrl: string): SiteVerdict {
  const url = rawUrl.trim();
  let parsed: URL | undefined;
  try {
    parsed = new URL(url.includes('://') ? url : `https://${url}`);
  } catch {
    return { url, site: '', https: false, authority: false, academicOrGov: false, suspicious: ['unparseable URL'], score: 0, verdict: 'unknown', reasons: ['The address could not be parsed.'] };
  }
  const site = siteOf(parsed.href);
  const host = parsed.hostname.toLowerCase();
  const https = parsed.protocol === 'https:';
  const authority = AUTHORITY.has(host) || [...AUTHORITY].some(a => host.endsWith(`.${a}`));
  const academicOrGov = /\.(edu|gov|ac)(\.|$)/.test(host) || host.endsWith('.gov.uk') || host.endsWith('.ac.uk');
  const suspicious = SCAM_PATTERNS.filter(p => p.re.test(host)).map(p => p.why);
  const reasons: string[] = [];
  let score = 40;
  if (https) {
    score += 15;
    reasons.push('HTTPS encrypted connection.');
  } else {
    score -= 25;
    reasons.push('No HTTPS: content can be read or changed in transit.');
  }
  if (authority) {
    score += 30;
    reasons.push('On the known-authority list (major reference, academic or news source).');
  } else if (academicOrGov) {
    score += 20;
    reasons.push('Academic or government domain.');
  } else {
    reasons.push('Not on the known-authority list; judge the content itself.');
  }
  for (const why of suspicious) {
    score -= 20;
    reasons.push(`Suspicious signal: ${why}.`);
  }
  if (host.split('.').length > 3) {
    score -= 5;
    reasons.push('Unusually deep subdomain chain.');
  }
  score = Math.max(0, Math.min(100, score));
  const verdict: SiteVerdict['verdict'] = score >= 70 ? 'trusted' : score >= 45 ? 'cautious' : score >= 20 ? 'risky' : 'unknown';
  return { url: parsed.href, site, https, authority, academicOrGov, suspicious, score, verdict, reasons };
}

/** One search result, as extracted from a results page. */
export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Extracts search hits from a `read` result in markdown format, which is what the layer actually returns:
 * links as `[title](url)`. The snippet is the next plain-text line after the link, when there is one.
 * DuckDuckGo's html endpoint rewrites result URLs through a `uddg` parameter; both the raw and the
 * rewritten form are handled, and the engine's own pages are skipped.
 */
export function parseSearchResults(markdown: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length && hits.length < 10; i++) {
    const m = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/.exec(lines[i]);
    if (!m) continue;
    const title = decodeHtml(m[1]).replace(/\s+/g, ' ').trim();
    let url = decodeHtml(m[2]).replaceAll('&amp;', '&');
    try {
      const u = new URL(url);
      url = u.searchParams.get('uddg') ?? u.href;
    } catch {
      continue;
    }
    if (!title || !url || seen.has(url)) continue;
    if (/(^|\.)(duckduckgo\.com|bing\.com|google\.[a-z.]+)$/.test(new URL(url).hostname)) continue;
    seen.add(url);
    let snippet = '';
    for (let j = i + 1; j < Math.min(i + 3, lines.length); j++) {
      const next = lines[j].trim().replace(/\s+/g, ' ');
      if (next && !next.startsWith('[') && !next.startsWith('#')) {
        snippet = next.slice(0, 300);
        break;
      }
    }
    hits.push({ title, url, snippet });
  }
  return hits;
}

/** DuckDuckGo's html endpoint: result links carry the real URL in a `uddg` parameter.
 *  Kept for the raw-HTML fallback path; the markdown parse above is what the layer returns. */
export function parseDuckDuckGo(html: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && hits.length < 10) {
    let url = m[1].replaceAll('&amp;', '&');
    try {
      const u = new URL(url.startsWith('//') ? `https:${url}` : url, 'https://html.duckduckgo.com');
      url = u.searchParams.get('uddg') ?? u.href;
    } catch {
      continue;
    }
    const title = decodeHtml(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (title && url) hits.push({ title, url, snippet: '' });
  }
  return hits;
}

/** Bing results: anchors inside `b_algo` blocks (raw-HTML fallback path). */
export function parseBing(html: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const re = /<li class="b_algo"[\s\S]*?<h2[^>]*><a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && hits.length < 10) {
    const title = decodeHtml(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (title && m[1]) hits.push({ title, url: m[1].replaceAll('&amp;', '&'), snippet: '' });
  }
  return hits;
}

/** Google results: anchors with `/url?q=` or direct hrefs inside result blocks (raw-HTML fallback path). */
export function parseGoogle(html: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const re = /<a[^>]+href="(?:\/url\?q=|\/search\?q=)?(https?:\/\/[^"&]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && hits.length < 10) {
    const title = decodeHtml(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const url = decodeURIComponent(m[1]);
    if (title && url && !url.includes('google.com/search')) hits.push({ title, url, snippet: '' });
  }
  return hits;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  apos: "'",
  nbsp: ' ',
};

export function decodeHtml(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (whole, code: string) => {
    if (code in ENTITIES) return ENTITIES[code];
    if (code.startsWith('#x') || code.startsWith('#X'))
      return String.fromCodePoint(parseInt(code.slice(2), 16) || 0xfffd);
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10) || 0xfffd);
    return whole;
  });
}
