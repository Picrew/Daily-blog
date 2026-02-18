import type { ModelPipelineConfig, ProviderConfig } from '@daily-blog/config';
import type { DigestItem, RawArticle, ScoredArticle } from '@daily-blog/core';
import { MultiProviderClient } from './client.js';
import type { TextCompletionClient } from './clientTypes.js';
import {
  generateHighlightsDetailed,
  scoreArticlesDetailed,
  synthesizeItemsDetailed,
  type AiExecutionPolicy,
  type HighlightsResult,
  type ScoreMetrics,
  type SynthesisResult
} from './pipeline.js';
import { PythonBridgeClient } from './pythonBridge.js';
import { applyConservativeStyleGuard, type GuardResult } from './styleGuard.js';

export type AiBackendId = 'ts' | 'python';

export interface AiBackend {
  id: AiBackendId;
  score(
    articles: RawArticle[],
    modelConfig: ModelPipelineConfig,
    executionPolicy?: Partial<AiExecutionPolicy>,
    language?: string
  ): Promise<{ items: ScoredArticle[]; metrics: ScoreMetrics }>;
  synthesize(
    articles: ScoredArticle[],
    modelConfig: ModelPipelineConfig,
    executionPolicy?: Partial<AiExecutionPolicy>,
    language?: string
  ): Promise<SynthesisResult>;
  highlights(
    items: ScoredArticle[],
    rawItems: RawArticle[],
    modelConfig: ModelPipelineConfig,
    language?: string
  ): Promise<HighlightsResult>;
  styleGuard(
    items: DigestItem[],
    highlights: string,
    modelConfig: ModelPipelineConfig,
    options?: { concurrency?: number },
    language?: string
  ): Promise<GuardResult>;
  close(): Promise<void>;
}

interface BackendOptions {
  workspaceRoot: string;
  providerConfig: ProviderConfig;
  requestTimeoutMs: number;
  providerLimits?: Partial<Record<'openrouter' | 'siliconflow' | 'deepseek' | 'moonshot' | 'minimax', number>>;
}

class RuntimeAiBackend implements AiBackend {
  constructor(
    public readonly id: AiBackendId,
    private readonly client: TextCompletionClient
  ) {}

  async score(
    articles: RawArticle[],
    modelConfig: ModelPipelineConfig,
    executionPolicy?: Partial<AiExecutionPolicy>,
    language = 'zh-CN'
  ): Promise<{ items: ScoredArticle[]; metrics: ScoreMetrics }> {
    return scoreArticlesDetailed(articles, this.client, modelConfig, executionPolicy, language);
  }

  async synthesize(
    articles: ScoredArticle[],
    modelConfig: ModelPipelineConfig,
    executionPolicy?: Partial<AiExecutionPolicy>,
    language = 'zh-CN'
  ): Promise<SynthesisResult> {
    return synthesizeItemsDetailed(articles, this.client, modelConfig, executionPolicy, language);
  }

  async highlights(
    items: ScoredArticle[],
    rawItems: RawArticle[],
    modelConfig: ModelPipelineConfig,
    language = 'zh-CN'
  ): Promise<HighlightsResult> {
    return generateHighlightsDetailed(items, rawItems, this.client, modelConfig, language);
  }

  async styleGuard(
    items: DigestItem[],
    highlights: string,
    modelConfig: ModelPipelineConfig,
    options: { concurrency?: number } = {},
    language = 'zh-CN'
  ): Promise<GuardResult> {
    return applyConservativeStyleGuard(items, highlights, this.client, modelConfig, options, language);
  }

  async close(): Promise<void> {
    if (typeof this.client.close === 'function') {
      await this.client.close();
    }
  }
}

export function createAiBackend(backend: AiBackendId, options: BackendOptions): AiBackend {
  if (backend === 'python') {
    return new RuntimeAiBackend(
      'python',
      new PythonBridgeClient({
        workspaceRoot: options.workspaceRoot,
        requestTimeoutMs: options.requestTimeoutMs,
        providerLimits: options.providerLimits
      })
    );
  }

  return new RuntimeAiBackend('ts', new MultiProviderClient(options.providerConfig));
}
