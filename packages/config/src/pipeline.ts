import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { DEFAULT_MODEL_PIPELINE, DEFAULT_RUN_CONFIG, DEFAULT_RUN_POLICY } from './defaults.js';
import type { ModelPipelineConfig, RunConfig, RunPolicyConfig } from './types.js';

const modelPipelineSchema = z.object({
  scoringModel: z.string().min(1),
  summaryModel: z.string().min(1),
  insightModel: z.string().min(1),
  fallbackModels: z.array(z.string()).default([])
});

const runPolicySchema = z.object({
  targetTopN: z.number().int().min(1).default(DEFAULT_RUN_POLICY.targetTopN),
  minCandidates: z.number().int().min(1).default(DEFAULT_RUN_POLICY.minCandidates),
  windowHoursSequence: z.array(z.number().int().min(1)).min(1).default(DEFAULT_RUN_POLICY.windowHoursSequence),
  minSuccessRatio: z.number().min(0).max(1).default(DEFAULT_RUN_POLICY.minSuccessRatio),
  lowCoverageMode: z.enum(['warn', 'error']).default(DEFAULT_RUN_POLICY.lowCoverageMode),
  fetchRetries: z.number().int().min(0).default(DEFAULT_RUN_POLICY.fetchRetries),
  cacheTtlHours: z.number().int().min(1).default(DEFAULT_RUN_POLICY.cacheTtlHours),
  maxPerSource: z.number().int().min(1).default(DEFAULT_RUN_POLICY.maxPerSource),
  eligibility: z
    .object({
      relevanceMin: z.number().min(1).max(10),
      depthMin: z.number().min(1).max(10),
      timelinessMin: z.number().min(1).max(10)
    })
    .default(DEFAULT_RUN_POLICY.eligibility),
  categoryMix: z
    .object({
      techMinRatio: z.number().min(0).max(1),
      broadMaxRatio: z.number().min(0).max(1),
      techCategories: z.array(z.enum(['ai-ml', 'security', 'engineering', 'tools'])).min(1),
      broadCategories: z.array(z.enum(['opinion', 'other'])).min(1)
    })
    .default(DEFAULT_RUN_POLICY.categoryMix),
  ai: z
    .object({
      scoringBatchSize: z.number().int().min(1),
      scoringConcurrency: z.number().int().min(1),
      synthesisBatchSize: z.number().int().min(1),
      synthesisConcurrency: z.number().int().min(1),
      styleGuardConcurrency: z.number().int().min(1),
      requestTimeoutMs: z.number().int().min(1000),
      providerLimits: z
        .object({
          openrouter: z.number().int().min(1).optional(),
          siliconflow: z.number().int().min(1).optional(),
          deepseek: z.number().int().min(1).optional(),
          moonshot: z.number().int().min(1).optional(),
          minimax: z.number().int().min(1).optional()
        })
        .default(DEFAULT_RUN_POLICY.ai.providerLimits)
    })
    .default(DEFAULT_RUN_POLICY.ai)
});

export async function loadModelPipelineConfig(
  pathFromRoot = resolve(process.cwd(), 'config/model-pipeline.json')
): Promise<ModelPipelineConfig> {
  try {
    const content = await readFile(pathFromRoot, 'utf8');
    const parsed = JSON.parse(content);
    return modelPipelineSchema.parse(parsed);
  } catch {
    return { ...DEFAULT_MODEL_PIPELINE };
  }
}

export function buildRunConfig(input: Partial<RunConfig>): RunConfig {
  return {
    hours: input.hours ?? DEFAULT_RUN_CONFIG.hours,
    topN: input.topN ?? DEFAULT_RUN_CONFIG.topN,
    concurrency: input.concurrency ?? DEFAULT_RUN_CONFIG.concurrency,
    timeoutMs: input.timeoutMs ?? DEFAULT_RUN_CONFIG.timeoutMs,
    outputDir: input.outputDir ?? DEFAULT_RUN_CONFIG.outputDir,
    language: input.language ?? DEFAULT_RUN_CONFIG.language
  };
}

export async function loadRunPolicyConfig(
  pathFromRoot = resolve(process.cwd(), 'config/run-policy.json')
): Promise<RunPolicyConfig> {
  try {
    const content = await readFile(pathFromRoot, 'utf8');
    const parsed = JSON.parse(content);
    return runPolicySchema.parse(parsed);
  } catch {
    return {
      ...DEFAULT_RUN_POLICY,
      windowHoursSequence: [...DEFAULT_RUN_POLICY.windowHoursSequence],
      eligibility: { ...DEFAULT_RUN_POLICY.eligibility },
      categoryMix: {
        ...DEFAULT_RUN_POLICY.categoryMix,
        techCategories: [...DEFAULT_RUN_POLICY.categoryMix.techCategories],
        broadCategories: [...DEFAULT_RUN_POLICY.categoryMix.broadCategories]
      },
      ai: {
        ...DEFAULT_RUN_POLICY.ai,
        providerLimits: {
          ...DEFAULT_RUN_POLICY.ai.providerLimits
        }
      }
    };
  }
}
