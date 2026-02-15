import OpenAI from 'openai';
import type { ProviderConfig } from '@daily-blog/config';
import { providerForModel, type ProviderId } from './modelRouter.js';
import type { ChatMessage } from './clientTypes.js';

interface ProviderRuntime {
  provider: ProviderId;
  client: OpenAI;
  configured: boolean;
}

function extractText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      if (!part || typeof part !== 'object') return '';
      const t = (part as { text?: string }).text;
      return typeof t === 'string' ? t : '';
    })
    .join('');
}

function extractJsonPayload(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

export class MultiProviderClient {
  private runtimes: Map<ProviderId, ProviderRuntime>;

  constructor(private readonly env: ProviderConfig) {
    this.runtimes = new Map();
    this.init();
  }

  private init(): void {
    this.runtimes.set('openrouter', {
      provider: 'openrouter',
      configured: Boolean(this.env.OPENROUTER_API_KEY),
      client: new OpenAI({
        apiKey: this.env.OPENROUTER_API_KEY,
        baseURL: 'https://openrouter.ai/api/v1',
        defaultHeaders: {
          'HTTP-Referer': this.env.OPENROUTER_REFERER || 'http://localhost',
          'X-Title': this.env.OPENROUTER_APP_NAME || 'daily-blog'
        }
      })
    });

    this.runtimes.set('siliconflow', {
      provider: 'siliconflow',
      configured: Boolean(this.env.SILICONFLOW_API_KEY),
      client: new OpenAI({
        apiKey: this.env.SILICONFLOW_API_KEY,
        baseURL: 'https://api.siliconflow.cn/v1'
      })
    });

    this.runtimes.set('deepseek', {
      provider: 'deepseek',
      configured: Boolean(this.env.DEEPSEEK_API_KEY),
      client: new OpenAI({ apiKey: this.env.DEEPSEEK_API_KEY, baseURL: 'https://api.deepseek.com' })
    });

    this.runtimes.set('moonshot', {
      provider: 'moonshot',
      configured: Boolean(this.env.MOONSHOT_API_KEY),
      client: new OpenAI({ apiKey: this.env.MOONSHOT_API_KEY, baseURL: 'https://api.moonshot.cn/v1' })
    });

    this.runtimes.set('minimax', {
      provider: 'minimax',
      configured: Boolean(this.env.MINIMAX_API_KEY),
      client: new OpenAI({ apiKey: this.env.MINIMAX_API_KEY, baseURL: 'https://api.minimaxi.com/v1' })
    });
  }

  listConfiguredProviders(): ProviderId[] {
    const providers: ProviderId[] = [];
    for (const [provider, runtime] of this.runtimes.entries()) {
      if (runtime.configured) providers.push(provider);
    }
    return providers;
  }

  private runtimeForModel(model: string): ProviderRuntime {
    const provider = providerForModel(model);
    const runtime = this.runtimes.get(provider);
    if (!runtime || !runtime.configured) {
      throw new Error(`Provider ${provider} is not configured for model ${model}.`);
    }
    return runtime;
  }

  async completeText(
    model: string,
    messages: ChatMessage[],
    options: { temperature?: number; maxTokens?: number; purpose?: string } = {}
  ): Promise<string> {
    const runtime = this.runtimeForModel(model);
    const isReasonerModel = model.includes('reasoner') || model.toLowerCase().includes('r1');
    const temperature = model === 'kimi-k2.5' ? 1 : options.temperature ?? 0.3;

    const response = await runtime.client.chat.completions.create({
      model,
      messages,
      temperature: isReasonerModel ? undefined : temperature,
      max_tokens: options.maxTokens ?? 4096,
      stream: false
    });

    const message = response.choices[0]?.message;
    if (!message) return '';
    return extractText(message.content);
  }

  async completeJson<T>(
    model: string,
    messages: ChatMessage[],
    parser: (jsonText: string) => T,
    options: { temperature?: number; maxTokens?: number } = {}
  ): Promise<T> {
    const text = await this.completeText(model, messages, options);
    const payload = extractJsonPayload(text);
    return parser(payload);
  }

  async completeWithFallback(
    model: string,
    fallbackModels: string[],
    task: (modelName: string) => Promise<string>
  ): Promise<string> {
    const candidates = [model, ...fallbackModels.filter((item) => item !== model)];
    let lastError: unknown;

    for (const candidate of candidates) {
      try {
        return await task(candidate);
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('All fallback models failed.');
  }

  async close(): Promise<void> {
    // no-op for HTTP clients
  }
}
