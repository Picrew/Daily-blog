import { selectWithQualityPolicy, type ScoredArticle } from '@daily-blog/core';

const base: ScoredArticle = {
  id: 'x',
  sourceId: 's',
  sourceName: 'S',
  sourceUrl: 'https://example.com',
  title: 'Title',
  link: 'https://example.com/x',
  publishedAt: '2026-02-15T00:00:00.000Z',
  excerpt: 'Excerpt',
  contentHash: 'hash',
  scoreBreakdown: { relevance: 8, depth: 8, timeliness: 8, originality: 8 },
  totalScore: 8,
  category: 'engineering',
  keywords: ['llm']
};

describe('quality selection policy', () => {
  it('filters by eligibility thresholds', () => {
    const input: ScoredArticle[] = [
      base,
      {
        ...base,
        id: 'low-depth',
        scoreBreakdown: { relevance: 8, depth: 4, timeliness: 8, originality: 8 },
        totalScore: 7.1,
        link: 'https://example.com/low'
      }
    ];

    const result = selectWithQualityPolicy(input, {
      topN: 12,
      maxPerSource: 2,
      eligibility: { relevanceMin: 6, depthMin: 5, timelinessMin: 5 },
      categoryMix: {
        techCategories: ['ai-ml', 'security', 'engineering', 'tools'],
        broadCategories: ['opinion', 'other'],
        techMinRatio: 0.6,
        broadMaxRatio: 0.4
      }
    });

    expect(result.eligible).toHaveLength(1);
  });

  it('enforces broad category cap', () => {
    const broad = Array.from({ length: 6 }).map((_, idx) => ({
      ...base,
      id: `b-${idx}`,
      sourceId: `b-s-${idx}`,
      sourceName: `BS${idx}`,
      link: `https://example.com/b/${idx}`,
      category: 'opinion' as const,
      totalScore: 9 - idx
    }));

    const tech = Array.from({ length: 6 }).map((_, idx) => ({
      ...base,
      id: `t-${idx}`,
      sourceId: `t-s-${idx}`,
      sourceName: `TS${idx}`,
      link: `https://example.com/t/${idx}`,
      category: 'engineering' as const,
      totalScore: 8.5 - idx * 0.1
    }));

    const result = selectWithQualityPolicy([...broad, ...tech], {
      topN: 10,
      maxPerSource: 2,
      eligibility: { relevanceMin: 6, depthMin: 5, timelinessMin: 5 },
      categoryMix: {
        techCategories: ['ai-ml', 'security', 'engineering', 'tools'],
        broadCategories: ['opinion', 'other'],
        techMinRatio: 0.6,
        broadMaxRatio: 0.4
      }
    });

    const broadCount = result.selected.filter((item) => item.category === 'opinion' || item.category === 'other').length;
    expect(broadCount).toBeLessThanOrEqual(4);
    expect(result.selected).toHaveLength(10);
  });
});
