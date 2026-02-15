# Architecture

## Monorepo Layout

- `apps/runner`: CLI orchestrator (`digest --date`, `--from/--to`, `--dry-run`)
- `apps/web`: Next.js reader site
- `packages/feeds`: source list, RSS/Atom parsing, fetch + override
- `packages/core`: domain types, ranking, dedupe, markdown generation
- `packages/ai`: model routing, prompt loading, schema validation, TS/Python dual AI backend
- `packages/ai-worker-py`: Python async worker for model API calls (stdin/stdout NDJSON protocol)
- `packages/storage`: digest persistence (md/json/index)
- `packages/config`: env + runtime/model config loading

## Pipeline

1. Load source list (`karpathy90 + optional override`)
2. Fetch + parse RSS/Atom concurrently
3. Normalize + dedupe + time-window filter
4. Stage-1 scoring
5. Rank + per-source cap
6. Stage-2 synthesis and link analysis
7. Daily highlights generation
8. Conservative style guard rewrite
9. Persist to `content/digests`
10. Frontend reads json files statically

## Reliability

- Batch concurrency for feeds and model calls
- Invalid model JSON auto-fallback to safe defaults
- Dry-run mode for local smoke tests without API keys
- Index regeneration on each digest write
