import type { ModelPipelineConfig, RunConfig, RunPolicyConfig } from './types.js';

export const DEFAULT_MODEL_PIPELINE: ModelPipelineConfig = {
  scoringModel: 'deepseek-chat',
  summaryModel: 'kimi-k2.5',
  insightModel: 'kimi-k2.5',
  fallbackModels: ['Qwen/Qwen3-30B-A3B-Instruct-2507', 'openai/gpt-4o-2024-11-20']
};

export const DEFAULT_RUN_CONFIG: RunConfig = {
  hours: 48,
  topN: 12,
  concurrency: 10,
  timeoutMs: 15000,
  outputDir: 'content/digests',
  language: 'zh-CN'
};

export const DEFAULT_RUN_POLICY: RunPolicyConfig = {
  targetTopN: 12,
  minCandidates: 18,
  windowHoursSequence: [48, 72, 96],
  minSuccessRatio: 0.65,
  lowCoverageMode: 'warn',
  fetchRetries: 2,
  cacheTtlHours: 72,
  maxPerSource: 2,
  eligibility: {
    relevanceMin: 6,
    depthMin: 5,
    timelinessMin: 5
  },
  categoryMix: {
    techMinRatio: 0.6,
    broadMaxRatio: 0.4,
    techCategories: ['ai-ml', 'security', 'engineering', 'tools'],
    broadCategories: ['opinion', 'other']
  },
  ai: {
    scoringBatchSize: 10,
    scoringConcurrency: 4,
    synthesisBatchSize: 6,
    synthesisConcurrency: 3,
    styleGuardConcurrency: 2,
    requestTimeoutMs: 90000,
    providerLimits: {
      openrouter: 4,
      siliconflow: 4,
      deepseek: 4,
      moonshot: 3,
      minimax: 2
    }
  }
};
