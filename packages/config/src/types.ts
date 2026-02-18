export interface ModelPipelineConfig {
  scoringModel: string;
  summaryModel: string;
  insightModel: string;
  fallbackModels: string[];
}

export interface RunConfig {
  hours: number;
  topN: number;
  concurrency: number;
  timeoutMs: number;
  outputDir: string;
  language: string;
}

export interface RunPolicyConfig {
  targetTopN: number;
  minCandidates: number;
  windowHoursSequence: number[];
  minSuccessRatio: number;
  lowCoverageMode: 'warn' | 'error';
  fetchRetries: number;
  cacheTtlHours: number;
  maxPerSource: number;
  eligibility: {
    relevanceMin: number;
    depthMin: number;
    timelinessMin: number;
  };
  categoryMix: {
    techMinRatio: number;
    broadMaxRatio: number;
    techCategories: Array<'ai-ml' | 'security' | 'engineering' | 'tools'>;
    broadCategories: Array<'opinion' | 'other'>;
  };
  ai: {
    scoringBatchSize: number;
    scoringConcurrency: number;
    synthesisBatchSize: number;
    synthesisConcurrency: number;
    styleGuardConcurrency: number;
    requestTimeoutMs: number;
    providerLimits: Partial<Record<'openrouter' | 'siliconflow' | 'deepseek' | 'moonshot' | 'minimax', number>>;
  };
}

export interface ProviderConfig {
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  OPENROUTER_REFERER?: string;
  OPENROUTER_APP_NAME?: string;
  OPENROUTER_PROXY_ENABLED?: string;
  OPENROUTER_PROXY_URL?: string;
  SILICONFLOW_API_KEY?: string;
  SILICONFLOW_MODEL?: string;
  MOONSHOT_API_KEY?: string;
  MOONSHOT_MODEL?: string;
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_MODEL?: string;
  MINIMAX_API_KEY?: string;
  MINIMAX_MODEL?: string;
}
