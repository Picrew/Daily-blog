#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { runDigest, runDigestRange, type RunDigestOptions } from './run.js';

interface CliArgs {
  command: 'digest';
  date?: string;
  from?: string;
  to?: string;
  hours?: number;
  topN?: number;
  concurrency?: number;
  timeoutMs?: number;
  outputDir?: string;
  language?: string;
  model?: string;
  aiBackend?: 'ts' | 'python';
  policyPath?: string;
  coverageMode?: 'warn' | 'error';
  maxWindowHours?: number;
  fetchRetries?: number;
  dryRun: boolean;
}

function printHelp(): void {
  console.log(`Daily Blog Runner

Usage:
  pnpm --filter @daily-blog/runner digest --date today
  pnpm --filter @daily-blog/runner digest --date today --model deepseek-reasoner
  pnpm --filter @daily-blog/runner digest --date 2026-02-16 -en
  pnpm --filter @daily-blog/runner digest --date 2026-02-16 -zh
  pnpm --filter @daily-blog/runner digest --date 2026-02-16 --lang ja
  pnpm --filter @daily-blog/runner digest --date today --ai-backend python --model deepseek-reasoner
  pnpm --filter @daily-blog/runner digest --date 2026-02-14
  pnpm --filter @daily-blog/runner digest --date 2026-02-14 --model deepseek-chat
  pnpm --filter @daily-blog/runner digest --from 2026-02-10 --to 2026-02-14
  pnpm --filter @daily-blog/runner digest --from 2026-02-10 --to 2026-02-14 --model kimi-k2.5
  pnpm --filter @daily-blog/runner digest --date today --policy config/run-policy.json --coverage-mode warn
  pnpm --filter @daily-blog/runner digest --date today --fetch-retries 2 --max-window-hours 96

Options:
  --date <today|YYYY-MM-DD>
  --from <YYYY-MM-DD>
  --to <YYYY-MM-DD>
  --lang <code>    output language tag (e.g. zh-CN, en, ja)
  -zh              shortcut for --lang zh-CN
  -en              shortcut for --lang en
  --model <id>      override scoring/summary/insight models for this run
  --ai-backend <ts|python> select AI backend implementation (default ts)
  --policy <path>   run policy config path (default config/run-policy.json)
  --coverage-mode <warn|error> override low coverage mode for this run
  --max-window-hours <n> upper bound for auto window expansion
  --fetch-retries <n> fetch retry count for network/timeout failures
  --hours <n>       default 48
  --topN <n>        default 12
  --concurrency <n> default 10
  --timeoutMs <n>   default 15000
  --outputDir <path> default content/digests
  --dry-run
  --help
`);
}

export function parseArgs(argv: string[]): CliArgs {
  if (argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const out: CliArgs = {
    command: 'digest',
    dryRun: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === 'digest') continue;
    if (arg === '--dry-run') {
      out.dryRun = true;
      continue;
    }
    if (arg === '-zh') {
      out.language = 'zh-CN';
      continue;
    }
    if (arg === '-en') {
      out.language = 'en';
      continue;
    }

    if (!next) continue;
    if (arg === '--date') out.date = next;
    if (arg === '--from') out.from = next;
    if (arg === '--to') out.to = next;
    if (arg === '--lang') out.language = next;
    if (arg === '--hours') out.hours = Number.parseInt(next, 10);
    if (arg === '--topN') out.topN = Number.parseInt(next, 10);
    if (arg === '--concurrency') out.concurrency = Number.parseInt(next, 10);
    if (arg === '--timeoutMs') out.timeoutMs = Number.parseInt(next, 10);
    if (arg === '--outputDir') out.outputDir = next;
    if (arg === '--model') out.model = next;
    if (arg === '--ai-backend' && (next === 'ts' || next === 'python')) out.aiBackend = next;
    if (arg === '--policy') out.policyPath = next;
    if (arg === '--coverage-mode' && (next === 'warn' || next === 'error')) out.coverageMode = next;
    if (arg === '--max-window-hours') out.maxWindowHours = Number.parseInt(next, 10);
    if (arg === '--fetch-retries') out.fetchRetries = Number.parseInt(next, 10);
  }

  return out;
}

function toRunOptions(args: CliArgs): RunDigestOptions {
  return {
    date: args.date,
    hours: args.hours,
    topN: args.topN,
    concurrency: args.concurrency,
    timeoutMs: args.timeoutMs,
    outputDir: args.outputDir,
    language: args.language,
    model: args.model,
    aiBackend: args.aiBackend,
    policyPath: args.policyPath,
    coverageMode: args.coverageMode,
    maxWindowHours: args.maxWindowHours,
    fetchRetries: args.fetchRetries,
    dryRun: args.dryRun
  };
}

export async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);

  if (args.from && args.to) {
    const results = await runDigestRange({
      from: args.from,
      to: args.to,
      ...toRunOptions(args)
    });

    for (const result of results) {
      console.log(`[digest] ${result.digest.date} -> ${result.files.jsonPath}`);
    }
    return;
  }

  const result = await runDigest(toRunOptions(args));
  console.log(`[digest] date: ${result.digest.date}`);
  console.log(`[digest] selected: ${result.digest.items.length}`);
  console.log(`[digest] JSON: ${result.files.jsonPath}`);
  console.log(`[digest] MD:   ${result.files.markdownPath}`);
  console.log(`[digest] REPORT: ${result.files.reportPath}`);
}

const isMain = process.argv[1]
  ? pathToFileURL(process.argv[1]).href === import.meta.url
  : false;

if (isMain) {
  main().catch((error) => {
    console.error(`[digest] failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
