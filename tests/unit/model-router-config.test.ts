import { providerForModel } from '@daily-blog/ai';

describe('model router shared config', () => {
  it('resolves exact and prefix routes from config/model-router.json', () => {
    expect(providerForModel('deepseek-reasoner')).toBe('deepseek');
    expect(providerForModel('kimi-k2.5')).toBe('moonshot');
    expect(providerForModel('Qwen/Qwen3-30B-A3B-Instruct-2507')).toBe('siliconflow');
    expect(providerForModel('openai/gpt-4o-2024-11-20')).toBe('openrouter');
  });
});
