---
name: prompt-editorial
description: Prompt set for Daily Blog scoring, synthesis, highlights, and conservative tone guard. Supports multilingual templates via language-suffixed files.
---

# Prompt Editorial Skill

## Scope

This skill defines runtime prompt templates for Daily Blog:

1. Stage-1 scoring (`references/scoring.<lang>.md`)
2. Stage-2 synthesis (`references/synthesis.<lang>.md`)
3. Daily highlights (`references/highlights.<lang>.md`)
4. Style guard rewrite (`references/style-guard.<lang>.md`)
5. Banned lexicon (`references/banned-lexicon.<lang>.txt`)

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
3. Keep language-specific template content evidence-first and conservative.
4. Avoid hype claims, generic marketing copy, and unsupported certainty.
5. Recommended language tags:
   - `zh` / `zh-CN`
   - `en`
   - add more by creating matching `<name>.<lang>.md` files.
