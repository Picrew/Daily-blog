import { scoreArticles, type MultiProviderClient } from '@daily-blog/ai';
import type { RawArticle } from '@daily-blog/core';

class FakeClient {
  async completeWithFallback(_model: string, _fallback: string[], task: (modelName: string) => Promise<string>) {
    try {
      await task('fake-model');
    } catch {
      // ignore
    }
    return 'not-json';
  }

  async completeText(): Promise<string> {
    return 'not-json';
  }
}

describe('ai fallback', () => {
  it('falls back to neutral score on invalid JSON', async () => {
    const articles: RawArticle[] = [
      {
        id: '1',
        sourceId: 'source',
        sourceName: 'source',
        sourceUrl: 'https://example.com',
        title: 'Article',
        link: 'https://example.com/a',
        publishedAt: '2026-02-14T06:00:00.000Z',
        excerpt: 'Text',
        contentHash: 'hash'
      }
    ];

    const scored = await scoreArticles(articles, new FakeClient() as unknown as MultiProviderClient, {
      scoringModel: 'deepseek-chat',
      summaryModel: 'kimi-k2.5',
      insightModel: 'kimi-k2.5',
      fallbackModels: []
    });

    expect(scored).toHaveLength(1);
    expect(scored[0]?.scoreBreakdown.relevance).toBe(5);
  });
});
