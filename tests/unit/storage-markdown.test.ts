import { generateDigestMarkdown, type DailyDigest } from '@daily-blog/core';

describe('markdown generator', () => {
  it('renders key sections', () => {
    const digest: DailyDigest = {
      date: '2026-02-14',
      rangeHours: 48,
      topN: 12,
      language: 'zh-CN',
      generatedAt: '2026-02-14T09:00:00.000Z',
      highlights: '今日看点测试',
      stats: {
        sourceCount: 90,
        successSourceCount: 80,
        fetchedCount: 100,
        filteredCount: 20,
        selectedCount: 1
      },
      items: [
        {
          id: '1',
          sourceId: 'a',
          sourceName: 'Source',
          sourceUrl: 'https://example.com',
          title: 'Title',
          link: 'https://example.com/post',
          publishedAt: '2026-02-14T08:00:00.000Z',
          excerpt: 'Excerpt',
          contentHash: 'x',
          scoreBreakdown: { relevance: 8, depth: 8, timeliness: 8, originality: 8 },
          totalScore: 8,
          category: 'engineering',
          keywords: ['rust'],
          titleZh: '中文标题',
          summary: '摘要',
          reason: '理由',
          reasonEvidence: ['证据'],
          linkAnalysis: {
            whyRead: 'why',
            keyEvidence: ['e1'],
            credibilitySignals: ['c1'],
            targetReaders: ['r1'],
            caveats: ['v1']
          },
          readingTimeMinutes: 3
        }
      ]
    };

    const markdown = generateDigestMarkdown(digest);
    expect(markdown).toContain('# Daily Blog 精选 - 2026-02-14');
    expect(markdown).toContain('## 今日看点');
    expect(markdown).toContain('## 工 工程 / 架构');
  });

  it('renders english markdown sections when language is en', () => {
    const digest: DailyDigest = {
      date: '2026-02-14',
      rangeHours: 48,
      topN: 12,
      language: 'en',
      generatedAt: '2026-02-14T09:00:00.000Z',
      highlights: 'Highlights test',
      stats: {
        sourceCount: 90,
        successSourceCount: 80,
        fetchedCount: 100,
        filteredCount: 20,
        selectedCount: 1
      },
      items: [
        {
          id: '1',
          sourceId: 'a',
          sourceName: 'Source',
          sourceUrl: 'https://example.com',
          title: 'Title',
          link: 'https://example.com/post',
          publishedAt: '2026-02-14T08:00:00.000Z',
          excerpt: 'Excerpt',
          contentHash: 'x',
          scoreBreakdown: { relevance: 8, depth: 8, timeliness: 8, originality: 8 },
          totalScore: 8,
          category: 'engineering',
          keywords: ['rust'],
          titleZh: 'Localized title',
          summary: 'Summary',
          reason: 'Reason',
          reasonEvidence: ['Evidence'],
          linkAnalysis: {
            whyRead: 'why',
            keyEvidence: ['e1'],
            credibilitySignals: ['c1'],
            targetReaders: ['r1'],
            caveats: ['v1']
          },
          readingTimeMinutes: 3
        }
      ]
    };

    const markdown = generateDigestMarkdown(digest);
    expect(markdown).toContain('# Daily Blog Digest - 2026-02-14');
    expect(markdown).toContain('## Highlights');
    expect(markdown).toContain('## 工 Engineering / Architecture');
  });
});
