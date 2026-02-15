import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FeedSource } from '@daily-blog/core';
import { fetchAllFeeds } from '@daily-blog/feeds';

const source: FeedSource = {
  id: 's1',
  name: 'Source 1',
  xmlUrl: 'https://example.com/feed.xml',
  htmlUrl: 'https://example.com',
  enabled: true,
  tags: []
};

const validRss = `<?xml version="1.0"?><rss><channel><item><title>A</title><link>https://example.com/a</link><pubDate>Sat, 15 Feb 2026 10:00:00 GMT</pubDate><description>hello</description></item></channel></rss>`;

describe('feed fetcher resiliency', () => {
  it('retries network failures and then succeeds', async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error('network fail');
      }
      return new Response(validRss, { status: 200 });
    };

    const result = await fetchAllFeeds(
      [source],
      {
        concurrency: 1,
        timeoutMs: 5000,
        fetchRetries: 1
      },
      fetchImpl
    );

    expect(result.summary.successSources).toBe(1);
    expect(result.summary.failedSources).toBe(0);
    expect(result.outcomes[0]?.attempts).toBe(2);
    expect(result.outcomes[0]?.ok).toBe(true);
  });

  it('does not retry parsed-zero failures', async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response('<rss><channel></channel></rss>', { status: 200 });
    };

    const result = await fetchAllFeeds(
      [source],
      {
        concurrency: 1,
        timeoutMs: 5000,
        fetchRetries: 3
      },
      fetchImpl
    );

    expect(calls).toBe(1);
    expect(result.summary.failedSources).toBe(1);
    expect(result.outcomes[0]?.failureKind).toBe('parsed-zero');
    expect(result.outcomes[0]?.attempts).toBe(1);
  });

  it('falls back to source cache when fetch fails', async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), 'daily-blog-feed-cache-'));

    const warmFetch: typeof fetch = async () => new Response(validRss, { status: 200 });
    const warm = await fetchAllFeeds(
      [source],
      {
        concurrency: 1,
        timeoutMs: 5000,
        fetchRetries: 0,
        cacheDir,
        cacheTtlHours: 72
      },
      warmFetch
    );

    expect(warm.summary.successSources).toBe(1);
    expect(warm.cacheHits).toBe(0);

    const failFetch: typeof fetch = async () => {
      throw new Error('network fail');
    };

    const result = await fetchAllFeeds(
      [source],
      {
        concurrency: 1,
        timeoutMs: 5000,
        fetchRetries: 0,
        cacheDir,
        cacheTtlHours: 72
      },
      failFetch
    );

    expect(result.summary.successSources).toBe(1);
    expect(result.cacheHits).toBe(1);
    expect(result.outcomes[0]?.fromCache).toBe(true);
  });
});
