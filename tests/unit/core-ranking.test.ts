import { dedupeArticles, filterByWindow, selectTopArticles, type RawArticle, type ScoredArticle } from '@daily-blog/core';

const baseArticle: RawArticle = {
  id: '1',
  sourceId: 'source-a',
  sourceName: 'Source A',
  sourceUrl: 'https://a.example.com',
  title: 'Test Title',
  link: 'https://a.example.com/post',
  publishedAt: '2026-02-14T06:00:00.000Z',
  excerpt: 'Test excerpt',
  contentHash: 'hash-1'
};

describe('core ranking', () => {
  it('dedupes by normalized url and title', () => {
    const deduped = dedupeArticles([
      baseArticle,
      {
        ...baseArticle,
        id: '2',
        link: 'https://a.example.com/post?utm_source=newsletter'
      }
    ]);

    expect(deduped).toHaveLength(1);
  });

  it('filters by hour window', () => {
    const articles = [
      baseArticle,
      {
        ...baseArticle,
        id: '3',
        publishedAt: '2026-02-10T06:00:00.000Z'
      }
    ];

    const filtered = filterByWindow(articles, 48, new Date('2026-02-14T08:00:00.000Z'));
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.id).toBe('1');
  });

  it('enforces source diversity limit', () => {
    const scored: ScoredArticle[] = Array.from({ length: 5 }).map((_, idx) => ({
      ...baseArticle,
      id: `s-${idx}`,
      sourceId: idx < 4 ? 'source-a' : 'source-b',
      sourceName: idx < 4 ? 'Source A' : 'Source B',
      totalScore: 9 - idx,
      category: 'engineering',
      keywords: ['x'],
      scoreBreakdown: {
        relevance: 8,
        depth: 8,
        timeliness: 8,
        originality: 8
      }
    }));

    const top = selectTopArticles(scored, 3, 2);
    const fromA = top.filter((item) => item.sourceId === 'source-a');

    expect(top).toHaveLength(3);
    expect(fromA).toHaveLength(2);
  });
});
