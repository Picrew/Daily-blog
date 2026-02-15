import type { FeedSource, RawArticle } from '@daily-blog/core';
import { runDigestWithDeps } from '../../apps/runner/src/run';

describe('runner integration', () => {
  it('runs end-to-end in dry-run with mocked dependencies', async () => {
    const sources: FeedSource[] = [
      {
        id: 'source-a',
        name: 'Source A',
        xmlUrl: 'https://example.com/feed.xml',
        htmlUrl: 'https://example.com',
        enabled: true,
        tags: []
      }
    ];

    const articles: RawArticle[] = [
      {
        id: 'a1',
        sourceId: 'source-a',
        sourceName: 'Source A',
        sourceUrl: 'https://example.com',
        title: 'LLM release update',
        link: 'https://example.com/a1',
        publishedAt: '2026-02-14T08:00:00.000Z',
        excerpt: 'New release with benchmark details',
        contentHash: 'h1'
      }
    ];

    const result = await runDigestWithDeps(
      {
        date: '2026-02-14',
        dryRun: true,
        hours: 48,
        topN: 12
      },
      {
        now: () => new Date('2026-02-14T09:00:00.000Z'),
        loadSources: async () => sources,
        fetchAllFeeds: async () => ({
          articles,
          summary: {
            totalSources: 1,
            successSources: 1,
            failedSources: 0,
            articleCount: 1
          },
          failedSourceIds: [],
          outcomes: [],
          failureBuckets: {
            network: 0,
            timeout: 0,
            http: 0,
            parsedZero: 0,
            unknown: 0
          },
          cacheHits: 0
        }),
        persistDigest: async () => ({
          markdownPath: '/tmp/x.md',
          jsonPath: '/tmp/x.json',
          indexPath: '/tmp/index.json',
          reportPath: '/tmp/x.report.json'
        })
      }
    );

    expect(result.digest.date).toBe('2026-02-14');
    expect(result.digest.items.length).toBe(1);
    expect(result.files.jsonPath).toBe('/tmp/x.json');
  });
});
