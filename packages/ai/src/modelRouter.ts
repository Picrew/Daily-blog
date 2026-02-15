import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type ProviderId = 'openrouter' | 'siliconflow' | 'deepseek' | 'moonshot' | 'minimax';

interface RouterRule {
  value: string;
  provider: ProviderId;
}

interface ModelRouterConfig {
  exact: Record<string, ProviderId>;
  prefix: RouterRule[];
  contains: RouterRule[];
  default: ProviderId;
}

const FALLBACK_CONFIG: ModelRouterConfig = {
  exact: {
    'deepseek-chat': 'deepseek',
    'deepseek-reasoner': 'deepseek',
    'MiniMax-M2.1': 'minimax',
    'MiniMax-M2.5': 'minimax',
    'MiniMax-Text-01': 'minimax',
    'kimi-k2': 'moonshot',
    'kimi-k2.5': 'moonshot'
  },
  prefix: [
    { value: 'kimi-', provider: 'moonshot' },
    { value: 'Qwen/', provider: 'siliconflow' },
    { value: 'THUDM/', provider: 'siliconflow' },
    { value: 'moonshotai/', provider: 'siliconflow' },
    { value: 'deepseek-ai/', provider: 'siliconflow' },
    { value: 'zai-org/', provider: 'siliconflow' },
    { value: 'Pro/', provider: 'siliconflow' }
  ],
  contains: [{ value: '/', provider: 'openrouter' }],
  default: 'openrouter'
};

let cachedConfig: ModelRouterConfig | null = null;

function isProviderId(input: unknown): input is ProviderId {
  return input === 'openrouter' || input === 'siliconflow' || input === 'deepseek' || input === 'moonshot' || input === 'minimax';
}

function parseRules(input: unknown): RouterRule[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((row) => {
      if (!row || typeof row !== 'object') return null;
      const value = (row as { value?: unknown }).value;
      const provider = (row as { provider?: unknown }).provider;
      if (typeof value !== 'string' || !isProviderId(provider)) return null;
      return { value, provider };
    })
    .filter((row): row is RouterRule => row !== null);
}

function parseConfig(raw: unknown): ModelRouterConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const exactRaw = (raw as { exact?: unknown }).exact;
  const prefixRaw = (raw as { prefix?: unknown }).prefix;
  const containsRaw = (raw as { contains?: unknown }).contains;
  const defaultRaw = (raw as { default?: unknown }).default;

  const exact: Record<string, ProviderId> = {};
  if (exactRaw && typeof exactRaw === 'object') {
    for (const [model, provider] of Object.entries(exactRaw as Record<string, unknown>)) {
      if (isProviderId(provider)) exact[model] = provider;
    }
  }

  const parsed = {
    exact,
    prefix: parseRules(prefixRaw),
    contains: parseRules(containsRaw),
    default: isProviderId(defaultRaw) ? defaultRaw : FALLBACK_CONFIG.default
  };

  if (Object.keys(parsed.exact).length === 0 && parsed.prefix.length === 0 && parsed.contains.length === 0) {
    return null;
  }

  return parsed;
}

function loadConfig(): ModelRouterConfig {
  if (cachedConfig) return cachedConfig;

  const workspaceRoot = process.env.INIT_CWD ?? process.cwd();
  const path = resolve(workspaceRoot, 'config/model-router.json');
  if (!existsSync(path)) {
    cachedConfig = FALLBACK_CONFIG;
    return cachedConfig;
  }

  try {
    const parsed = parseConfig(JSON.parse(readFileSync(path, 'utf8')));
    cachedConfig = parsed ?? FALLBACK_CONFIG;
  } catch {
    cachedConfig = FALLBACK_CONFIG;
  }

  return cachedConfig;
}

export function providerForModel(modelId: string): ProviderId {
  const config = loadConfig();

  const exact = config.exact[modelId];
  if (exact) return exact;

  for (const rule of config.prefix) {
    if (modelId.startsWith(rule.value)) return rule.provider;
  }

  for (const rule of config.contains) {
    if (modelId.includes(rule.value)) return rule.provider;
  }

  return config.default;
}
