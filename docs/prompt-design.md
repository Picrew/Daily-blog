# Prompt Design

Prompt templates are file-first and stored under `skills/prompt-editorial/references`.
Missing files fall back to built-in templates, and fallback events are recorded in `report.json`.

## Stage-1 Scoring

- Goal: decide whether content is worth reading today for technical audience.
- Dimensions: relevance, depth, timeliness, originality.
- Output: strict JSON schema + bounded categories + short English keywords.

## Stage-2 Synthesis

- Goal: editorial-quality summary and structured link analysis in the selected output language.
- Output fields: `titleZh`, `summary`, `reason`, `linkAnalysis.*`.
- Style guard:
  - no empty praise
  - no generic AI slogans
  - no unsupported factual claims
  - no non-JSON wrappers

## Language Strategy

- CLI accepts `-zh`, `-en`, and `--lang <tag>`.
- Runtime tries prompt files in this order: exact tag -> short tag -> `en` -> `zh`.
- If no file exists, built-in templates are used and a warning is recorded in `report.json`.

## Highlights

- 3-5 sentence macro trend note.
- Must aggregate themes, not article-by-article list.
