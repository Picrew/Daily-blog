---
name: prompt-editorial
description: Prompt set for Daily Blog scoring, Chinese synthesis, highlights, and conservative tone guard. Use this when editing digest prompts, tone constraints, or anti-hype wording.
---

# Prompt Editorial Skill

## Scope

This skill defines runtime prompt templates for Daily Blog:

1. Stage-1 scoring (`references/scoring.zh.md`)
2. Stage-2 synthesis (`references/synthesis.zh.md`)
3. Daily highlights (`references/highlights.zh.md`)
4. Style guard rewrite (`references/style-guard.zh.md`)
5. Banned lexicon (`references/banned-lexicon.zh.txt`)

## Runtime behavior

1. Application loads prompt files from `skills/prompt-editorial/references`.
2. Missing or unreadable files fall back to built-in prompts.
3. Fallback events are recorded in digest warnings.

## Editing rules

1. Keep placeholders unchanged:
   - `{{ARTICLES_BLOCK}}`
   - `{{SUMMARY}}`
   - `{{REASON}}`
   - `{{WHY_READ}}`
2. Keep output contract stable:
   - scoring/synthesis/style-guard output strict JSON
   - highlights output plain text
3. Keep language Chinese and evidence-first.
4. Avoid hype claims, generic marketing copy, and unsupported certainty.
