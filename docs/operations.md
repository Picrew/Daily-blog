# Operations

## Manual Run (TS Backend)

```bash
pnpm install
cp .env.example .env
# fill provider keys in .env
pnpm --filter @daily-blog/runner digest --date today -zh --policy config/run-policy.json --coverage-mode warn
```

## Python Backend Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r packages/ai-worker-py/requirements.txt
```

## Manual Run (Python Backend)

```bash
DAILY_BLOG_PYTHON_BIN=$(pwd)/.venv/bin/python \
pnpm --filter @daily-blog/runner digest --date today -en --ai-backend python --model deepseek-reasoner
```

## Language Flags

```bash
pnpm --filter @daily-blog/runner digest --date 2026-02-16 -zh
pnpm --filter @daily-blog/runner digest --date 2026-02-16 -en
pnpm --filter @daily-blog/runner digest --date 2026-02-16 --lang ja
```

## Backfill

```bash
pnpm --filter @daily-blog/runner digest --from 2026-02-10 --to 2026-02-14
```

## Coverage and Retry

```bash
pnpm --filter @daily-blog/runner digest --date today --fetch-retries 2 --max-window-hours 96
```

## Dry Run

```bash
pnpm --filter @daily-blog/runner digest --date today --dry-run
```

`--dry-run` checks full workflow without writing digest artifacts.

## Outputs

- `content/digests/YYYY-MM-DD.md`
- `content/digests/YYYY-MM-DD.json`
- `content/digests/YYYY-MM-DD.report.json`
- `content/digests/index.json`

## Common Issues

- `python-worker-timeout`: increase `ai.requestTimeoutMs` and reduce synthesis concurrency.
- provider key missing: check `.env` and model-provider mapping.
- high fallback count: inspect `runtimeMetrics.aiCalls.synthesisFallbackCount` in report.

## Future Cron Example

```bash
0 9 * * * cd /path/to/daily-blog && pnpm --filter @daily-blog/runner digest --date today
```
