import { z } from 'zod';

export const scoreSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      relevance: z.number(),
      depth: z.number(),
      timeliness: z.number(),
      originality: z.number(),
      category: z.enum(['ai-ml', 'security', 'engineering', 'tools', 'opinion', 'other']),
      keywords: z.array(z.string()).min(0)
    })
  )
});

export const synthesisSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      titleZh: z.string().min(1),
      summary: z.string().min(1),
      reason: z.string().min(1),
      reasonEvidence: z.array(z.string()).min(1),
      linkAnalysis: z.object({
        whyRead: z.string().min(1),
        keyEvidence: z.array(z.string()).min(1),
        credibilitySignals: z.array(z.string()).min(1),
        targetReaders: z.array(z.string()).min(1),
        caveats: z.array(z.string()).min(1)
      })
    })
  )
});
