import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import type { ProviderConfig } from './types.js';

export function loadEnv(rootDir = process.cwd()): ProviderConfig {
  const envPath = resolve(rootDir, '.env');
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath, override: true });
  }

  return {
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
    OPENROUTER_REFERER: process.env.OPENROUTER_REFERER,
    OPENROUTER_APP_NAME: process.env.OPENROUTER_APP_NAME,
    OPENROUTER_PROXY_ENABLED: process.env.OPENROUTER_PROXY_ENABLED,
    OPENROUTER_PROXY_URL: process.env.OPENROUTER_PROXY_URL,
    SILICONFLOW_API_KEY: process.env.SILICONFLOW_API_KEY,
    SILICONFLOW_MODEL: process.env.SILICONFLOW_MODEL,
    MOONSHOT_API_KEY: process.env.MOONSHOT_API_KEY,
    MOONSHOT_MODEL: process.env.MOONSHOT_MODEL,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
    DEEPSEEK_MODEL: process.env.DEEPSEEK_MODEL,
    MINIMAX_API_KEY: process.env.MINIMAX_API_KEY,
    MINIMAX_MODEL: process.env.MINIMAX_MODEL
  };
}

export function hasAnyProvider(env: ProviderConfig): boolean {
  return Boolean(
    env.OPENROUTER_API_KEY ||
      env.SILICONFLOW_API_KEY ||
      env.MOONSHOT_API_KEY ||
      env.DEEPSEEK_API_KEY ||
      env.MINIMAX_API_KEY
  );
}
