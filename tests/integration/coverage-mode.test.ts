import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FeedSource, RawArticle } from '@daily-blog/core';
import { runDigestWithDeps } from '../../apps/runner/src/run';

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
    title: 'Small candidate set',
    link: 'https://example.com/a1',
    publishedAt: '2026-02-14T08:00:00.000Z',
    excerpt: 'Small excerpt',
    contentHash: 'h1'
  }
];

async function writePolicy(lowCoverageMode: 'warn' | 'error'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'daily-blog-policy-'));
  const path = join(dir, 'run-policy.json');
  await writeFile(
    path,
    JSON.stringify(
      {
        targetTopN: 12,
        minCandidates: 18,
        windowHoursSequence: [48, 72, 96],
        minSuccessRatio: 0.65,
        lowCoverageMode,
        fetchRetries: 0,
        cacheTtlHours: 72,
        maxPerSource: 2,
        eligibility: {
          relevanceMin: 6,
          depthMin: 5,
          timelinessMin: 5
        },
        categoryMix: {
          techMinRatio: 0.6,
          broadMaxRatio: 0.4,
          techCategories: ['ai-ml', 'security', 'engineering', 'tools'],
          broadCategories: ['opinion', 'other']
        }
      },
      null,
      2
    ),
    'utf8'
  );
  return path;
}

describe('coverage modes', () => {
  it('warn mode continues and records warning', async () => {
    const policyPath = await writePolicy('warn');

    const result = await runDigestWithDeps(
      {
        date: '2026-02-14',
        dryRun: true,
        policyPath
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

    expect(result.report.warnings.some((warning) => warning.includes('low coverage'))).toBe(true);
  });

  it('error mode throws when coverage is too low', async () => {
    const policyPath = await writePolicy('error');

    await expect(
      runDigestWithDeps(
        {
          date: '2026-02-14',
          dryRun: true,
          policyPath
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
      )
    ).rejects.toThrow(/low coverage/);
  });
});
