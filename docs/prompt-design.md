# Prompt Design

Prompt templates are file-first and stored under `skills/prompt-editorial/references`.
Missing files fall back to built-in templates, and fallback events are recorded in `report.json`.

## Stage-1 Scoring

- Goal: decide whether content is worth reading today for technical audience.
- Dimensions: relevance, depth, timeliness, originality.
- Output: strict JSON schema + bounded categories + short English keywords.

## Stage-2 Synthesis

- Goal: Chinese editorial-quality summary and structured link analysis.
- Output fields: `titleZh`, `summary`, `reason`, `linkAnalysis.*`.
- Style guard:
  - no empty praise
  - no generic AI slogans
  - no unsupported factual claims
  - no non-JSON wrappers

## Highlights

- 3-5 sentence macro trend note.
- Must aggregate themes, not article-by-article list.
