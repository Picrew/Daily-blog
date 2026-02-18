import { parseArgs } from '../../apps/runner/src/cli';
import { applyModelOverride, assertModelProviderConfigured, toDateRange } from '../../apps/runner/src/run';

describe('runner model override', () => {
  it('parses language shortcuts and explicit tag', () => {
    const zh = parseArgs(['digest', '--date', 'today', '-zh']);
    const en = parseArgs(['digest', '--date', 'today', '-en']);
    const ja = parseArgs(['digest', '--date', 'today', '--lang', 'ja']);

    expect(zh.language).toBe('zh-CN');
    expect(en.language).toBe('en');
    expect(ja.language).toBe('ja');
  });

  it('parses --model from cli args', () => {
    const args = parseArgs(['digest', '--date', 'today', '--model', 'deepseek-reasoner']);
    expect(args.model).toBe('deepseek-reasoner');
    expect(args.date).toBe('today');
  });

  it('parses --ai-backend from cli args', () => {
    const args = parseArgs(['digest', '--date', 'today', '--ai-backend', 'python']);
    expect(args.aiBackend).toBe('python');
  });

  it('overrides all three pipeline models when --model is provided', () => {
    const merged = applyModelOverride(
      {
        scoringModel: 'deepseek-chat',
        summaryModel: 'kimi-k2.5',
        insightModel: 'kimi-k2.5',
        fallbackModels: ['Qwen/Qwen3-30B-A3B-Instruct-2507']
      },
      'deepseek-reasoner'
    );

    expect(merged.scoringModel).toBe('deepseek-reasoner');
    expect(merged.summaryModel).toBe('deepseek-reasoner');
    expect(merged.insightModel).toBe('deepseek-reasoner');
    expect(merged.fallbackModels).toEqual(['Qwen/Qwen3-30B-A3B-Instruct-2507']);
  });

  it('throws clear error when provider key is missing for selected model', () => {
    expect(() =>
      assertModelProviderConfigured('deepseek-reasoner', {
        DEEPSEEK_API_KEY: '',
        OPENROUTER_API_KEY: 'ok'
      })
    ).toThrow(/DEEPSEEK_API_KEY/);
  });

  it('passes preflight when required provider key exists', () => {
    const result = assertModelProviderConfigured('deepseek-reasoner', {
      DEEPSEEK_API_KEY: 'present'
    });
    expect(result.provider).toBe('deepseek');
  });

  it('builds stable UTC date range', () => {
    expect(toDateRange('2026-02-09', '2026-02-11')).toEqual([
      '2026-02-09',
      '2026-02-10',
      '2026-02-11'
    ]);
  });
});
