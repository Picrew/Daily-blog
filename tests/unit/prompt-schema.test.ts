import { buildScoringPrompt, buildSynthesisPrompt, scoreSchema, synthesisSchema } from '@daily-blog/ai';

describe('prompt and schema', () => {
  it('contains scoring constraints in prompt', () => {
    const prompt = buildScoringPrompt([
      {
        index: 0,
        title: 'A',
        excerpt: 'B',
        sourceName: 'C',
        publishedAt: '2026-02-14T00:00:00.000Z'
      }
    ]);

    expect(prompt).toContain('评分规则');
    expect(prompt).toContain('输出 JSON');
  });

  it('renders english synthesis prompt with output language constraint', () => {
    const prompt = buildSynthesisPrompt(
      [
        {
          index: 0,
          title: 'A',
          link: 'https://example.com',
          excerpt: 'B',
          sourceName: 'C'
        }
      ],
      'en'
    );

    expect(prompt).toContain('Output Language Constraint');
    expect(prompt).toContain('language tag: en');
  });

  it('validates scoring payload', () => {
    const parsed = scoreSchema.parse({
      results: [
        {
          index: 0,
          relevance: 8,
          depth: 7,
          timeliness: 9,
          originality: 7,
          category: 'engineering',
          keywords: ['rust']
        }
      ]
    });

    expect(parsed.results[0]?.category).toBe('engineering');
  });

  it('validates synthesis payload', () => {
    const prompt = buildSynthesisPrompt([
      {
        index: 0,
        title: 'A',
        link: 'https://example.com',
        excerpt: 'B',
        sourceName: 'C'
      }
    ]);

    expect(prompt.includes('风格守卫') || prompt.includes('风格约束')).toBe(true);

    const parsed = synthesisSchema.parse({
      results: [
        {
          index: 0,
          titleZh: '中文标题',
          summary: '摘要',
          reason: '理由',
          reasonEvidence: ['证据'],
          linkAnalysis: {
            whyRead: 'why',
            keyEvidence: ['a'],
            credibilitySignals: ['b'],
            targetReaders: ['c'],
            caveats: ['d']
          }
        }
      ]
    });

    expect(parsed.results[0]?.linkAnalysis.targetReaders[0]).toBe('c');
  });
});
