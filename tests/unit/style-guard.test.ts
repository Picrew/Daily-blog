import { applyConservativeStyleGuard } from '@daily-blog/ai';
import type { DigestItem } from '@daily-blog/core';

const item: DigestItem = {
  id: '1',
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
  keywords: ['llm'],
  titleZh: '中文标题',
  summary: '这是一篇颠覆性文章。',
  reason: '这是必看的最强分析。',
  reasonEvidence: ['证据1'],
  linkAnalysis: {
    whyRead: '致命问题在于...',
    keyEvidence: ['e1'],
    credibilitySignals: ['c1'],
    targetReaders: ['r1'],
    caveats: ['v1']
  },
  readingTimeMinutes: 3
};

describe('style guard', () => {
  it('sanitizes hype words without model client', async () => {
    const result = await applyConservativeStyleGuard(
      [item],
      '史诗级趋势正在出现',
      null,
      {
        scoringModel: 'deepseek-chat',
        summaryModel: 'kimi-k2.5',
        insightModel: 'kimi-k2.5',
        fallbackModels: []
      }
    );

    expect(result.items[0]?.summary).not.toContain('颠覆性');
    expect(result.items[0]?.reason).not.toContain('最强');
    expect(result.highlights).not.toContain('史诗级');
    expect(result.stats.flaggedItems).toBe(1);
  });

  it('sanitizes english hype words with english lexicon', async () => {
    const enItem: DigestItem = {
      ...item,
      summary: 'This is a game-changing architecture update.',
      reason: 'A must-read and ultimate guide.',
      linkAnalysis: {
        ...item.linkAnalysis,
        whyRead: 'Without a doubt, this is world-class.'
      }
    };

    const result = await applyConservativeStyleGuard(
      [enItem],
      'A revolutionary trend is emerging.',
      null,
      {
        scoringModel: 'deepseek-chat',
        summaryModel: 'kimi-k2.5',
        insightModel: 'kimi-k2.5',
        fallbackModels: []
      },
      {},
      'en'
    );

    expect(result.items[0]?.summary.toLowerCase()).not.toContain('game-changing');
    expect(result.items[0]?.reason.toLowerCase()).not.toContain('must-read');
    expect(result.highlights.toLowerCase()).not.toContain('revolutionary');
  });
});
