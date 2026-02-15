# Operations

## Manual Run (TS Backend)

```bash
pnpm install
cp .env.example .env
# fill provider keys in .env
pnpm --filter @daily-blog/runner digest --date today --policy config/run-policy.json --coverage-mode warn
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
pnpm --filter @daily-blog/runner digest --date today --ai-backend python --model deepseek-reasoner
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

## Outputs

- `content/digests/YYYY-MM-DD.md`
- `content/digests/YYYY-MM-DD.json`
- `content/digests/YYYY-MM-DD.report.json`
- `content/digests/index.json`

## Git Notes

- `content/digests/*` and `content/cache/*` are runtime outputs and should stay out of commits.
- Keep reusable samples in `tests/fixtures/` if needed for CI or docs.

## Common Issues

- `python-worker-timeout`: increase `ai.requestTimeoutMs` and reduce synthesis concurrency.
- provider key missing: check `.env` and model-provider mapping.
- high fallback count: inspect `runtimeMetrics.aiCalls.synthesisFallbackCount` in report.

## Future Cron Example

```bash
0 9 * * * cd /path/to/daily-blog && pnpm --filter @daily-blog/runner digest --date today
```
