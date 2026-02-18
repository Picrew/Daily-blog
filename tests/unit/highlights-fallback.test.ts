import { generateHighlightsDetailed, type TextCompletionClient } from '@daily-blog/ai';
import type { RawArticle, ScoredArticle } from '@daily-blog/core';

class EmptyHighlightsClient implements TextCompletionClient {
  async completeText(): Promise<string> {
    return '   ';
  }

  async completeWithFallback(_model: string, _fallbackModels: string[], task: (modelName: string) => Promise<string>): Promise<string> {
    return task('fake-model');
  }
}

describe('highlights fallback', () => {
  it('uses local fallback when model output is empty text', async () => {
    const item: ScoredArticle = {
      id: '1',
      sourceId: 'source',
      sourceName: 'source',
      sourceUrl: 'https://example.com',
      title: 'LLM inference benchmark update',
      link: 'https://example.com/a',
      publishedAt: '2026-02-15T00:00:00.000Z',
      excerpt: 'Detailed benchmark results and deployment notes.',
      contentHash: 'h',
      scoreBreakdown: { relevance: 8, depth: 8, timeliness: 8, originality: 8 },
      totalScore: 8,
      category: 'ai-ml',
      keywords: ['llm', 'inference']
    };

    const raw: RawArticle = {
      id: 'raw',
      sourceId: 'source',
      sourceName: 'source',
      sourceUrl: 'https://example.com',
      title: 'LLM inference benchmark update',
      link: 'https://example.com/a',
      publishedAt: '2026-02-15T00:00:00.000Z',
      excerpt: 'Detailed benchmark results and deployment notes.',
      contentHash: 'h2'
    };

    const result = await generateHighlightsDetailed(
      [item],
      [raw],
      new EmptyHighlightsClient(),
      {
        scoringModel: 'deepseek-chat',
        summaryModel: 'kimi-k2.5',
        insightModel: 'kimi-k2.5',
        fallbackModels: []
      },
      'en'
    );

    expect(result.fallbackUsed).toBe(true);
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.text.toLowerCase()).toContain('today');
  });
});
