import { synthesizeItemsDetailed, type MultiProviderClient } from '@daily-blog/ai';
import type { ScoredArticle } from '@daily-blog/core';

class PartialSynthesisClient {
  async completeWithFallback(_model: string, _fallback: string[], task: (modelName: string) => Promise<string>) {
    return task('fake-model');
  }

  async completeText(): Promise<string> {
    return JSON.stringify({
      results: [
        {
          index: 0,
          titleZh: '标题0',
          summary: '摘要0',
          reason: '理由0',
          reasonEvidence: ['证据0'],
          linkAnalysis: {
            whyRead: 'why0',
            keyEvidence: ['e0'],
            credibilitySignals: ['c0'],
            targetReaders: ['r0'],
            caveats: ['v0']
          }
        }
      ]
    });
  }
}

describe('synthesis completeness', () => {
  it('fills missing model rows with deterministic fallback', async () => {
    const base: ScoredArticle = {
      id: 'a0',
      sourceId: 's',
      sourceName: 'source',
      sourceUrl: 'https://example.com',
      title: 'Title',
      link: 'https://example.com/post',
      publishedAt: '2026-02-15T00:00:00.000Z',
      excerpt: 'Excerpt',
      contentHash: 'hash',
      scoreBreakdown: { relevance: 8, depth: 8, timeliness: 8, originality: 8 },
      totalScore: 8,
      category: 'engineering',
      keywords: ['llm']
    };

    const articles = [
      base,
      {
        ...base,
        id: 'a1',
        link: 'https://example.com/post-1',
        title: 'Title 1'
      }
    ];

    const result = await synthesizeItemsDetailed(
      articles,
      new PartialSynthesisClient() as unknown as MultiProviderClient,
      {
        scoringModel: 'deepseek-chat',
        summaryModel: 'kimi-k2.5',
        insightModel: 'kimi-k2.5',
        fallbackModels: []
      }
    );

    expect(result.items).toHaveLength(2);
    expect(result.warnings.some((warning) => warning.includes('missing-index-from-model'))).toBe(true);
    expect(result.items[1]?.reasonEvidence.length).toBeGreaterThan(0);
    expect(result.items[1]?.reason.includes('这篇文章')).toBe(false);
  });
});
