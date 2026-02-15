import type { CategoryId } from './types.js';

export const CATEGORY_META: Record<CategoryId, { emoji: string; label: string }> = {
  'ai-ml': { emoji: '智', label: 'AI / 机器学习' },
  security: { emoji: '安', label: '安全 / 隐私' },
  engineering: { emoji: '工', label: '工程 / 架构' },
  tools: { emoji: '具', label: '工具 / 开源' },
  opinion: { emoji: '观', label: '观点 / 行业' },
  other: { emoji: '其', label: '其他' }
};

export const SCORE_WEIGHTS = {
  relevance: 0.35,
  depth: 0.3,
  timeliness: 0.2,
  originality: 0.15
} as const;
