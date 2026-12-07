import { describe, expect, it } from 'vitest';
import { decodeHtml, evaluateSite, parseSearchResults } from '../research-tools';
import { economyContextThreshold } from '../elision';
import { economyPreset, economyTurnCap, ECONOMY_LEVELS } from '@src/store/economy';

describe('search result parsing (markdown, as read returns it)', () => {
  it('extracts title, url and the following snippet line', () => {
    const md = [
      '# Results',
      '',
      '[TypeScript 6.0 release notes](https://example.com/ts6)',
      'TypeScript 6.0 ships faster builds and new checks.',
      '',
      '[MDN: DOM](https://developer.mozilla.org/en-US/docs/Web/API/Document)',
      'The Document interface represents any web page.',
    ].join('\n');
    const hits = parseSearchResults(md);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toEqual({
      title: 'TypeScript 6.0 release notes',
      url: 'https://example.com/ts6',
      snippet: 'TypeScript 6.0 ships faster builds and new checks.',
    });
    expect(hits[1].title).toBe('MDN: DOM');
  });

  it('unwraps DuckDuckGo uddg redirect parameters', () => {
    const md =
      '[Example](https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Freal&rut=abc)\nA real result.';
    const hits = parseSearchResults(md);
    expect(hits).toHaveLength(1);
    expect(hits[0].url).toBe('https://example.com/real');
  });

  it('deduplicates urls and skips the engines own pages', () => {
    const md = [
      '[Home](https://www.bing.com/)',
      '[Guide](https://example.com/guide)',
      '[Guide again](https://example.com/guide)',
      '[About](https://html.duckduckgo.com/)',
    ].join('\n');
    const hits = parseSearchResults(md);
    expect(hits).toHaveLength(1);
    expect(hits[0].url).toBe('https://example.com/guide');
  });

  it('returns nothing for empty or linkless text', () => {
    expect(parseSearchResults('just some text\nno links here')).toEqual([]);
    expect(parseSearchResults('')).toEqual([]);
  });
});

describe('site credibility heuristics', () => {
  it('scores a known authority over https as trusted', () => {
    const v = evaluateSite('https://www.nature.com/articles/s41586-020-0001');
    expect(v.authority).toBe(true);
    expect(v.https).toBe(true);
    expect(v.verdict).toBe('trusted');
    expect(v.score).toBeGreaterThanOrEqual(70);
  });

  it('penalizes plain http and bait-looking domains', () => {
    const v = evaluateSite('http://free-prize-winner123.example.com/claim');
    expect(v.https).toBe(false);
    expect(v.suspicious.length).toBeGreaterThan(0);
    expect(v.verdict === 'risky' || v.verdict === 'unknown').toBe(true);
  });

  it('recognizes academic and government domains', () => {
    expect(evaluateSite('https://ocw.mit.edu/courses/6-006').academicOrGov).toBe(true);
    expect(evaluateSite('https://www.cdc.gov/flu').academicOrGov).toBe(true);
  });

  it('reports an unparseable address as unknown, never trusted', () => {
    const v = evaluateSite('ht!tp://[bad');
    expect(v.verdict).toBe('unknown');
    expect(v.score).toBe(0);
  });
});

describe('html entity decoding', () => {
  it('decodes named and numeric entities', () => {
    expect(decodeHtml('Fish &amp; Chips &gt; Salad &#8212; ok')).toBe('Fish & Chips > Salad — ok');
    expect(decodeHtml('&#x48;&#x69;')).toBe('Hi');
  });
});

describe('token economy presets', () => {
  it('gives every level a preset and defaults unknown levels to balanced', () => {
    for (const level of ECONOMY_LEVELS) expect(economyPreset(level).id).toBe(level);
    expect(economyPreset('bogus').id).toBe('balanced');
    expect(economyPreset(undefined).id).toBe('balanced');
  });

  it('economy trims earlier than maximum', () => {
    const profile = { contextWindow: 200_000, maxOutput: 8_000 } as never;
    const eco = economyContextThreshold(profile, 200_000, economyPreset('economy').ratioBonus);
    const max = economyContextThreshold(profile, 200_000, economyPreset('maximum').ratioBonus);
    expect(eco).toBeLessThan(max);
  });

  it('scales the turn cap with the preset, never below 10', () => {
    expect(economyTurnCap(100, economyPreset('maximum'))).toBe(250);
    expect(economyTurnCap(10, economyPreset('economy'))).toBe(10);
  });
});
