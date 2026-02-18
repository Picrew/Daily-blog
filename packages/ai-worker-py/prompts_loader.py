from __future__ import annotations

from pathlib import Path
from typing import Dict, List

PROMPT_BASE: Dict[str, str] = {
    "scoring": "scoring",
    "synthesis": "synthesis",
    "highlights": "highlights",
    "style_guard": "style-guard",
}


def _lang_candidates(language: str | None) -> List[str]:
    raw = (language or "").strip().lower()
    if not raw:
        return ["zh", "en"]
    short = raw.split("-")[0]
    if short == "zh":
        return ["zh", "en"]
    if short == "en":
        return ["en", "zh"]
    return [short, "en", "zh"]


def load_prompt_template(name: str, language: str | None = None) -> str | None:
    base = PROMPT_BASE.get(name)
    if not base:
        return None

    ref_dir = Path.cwd() / "skills" / "prompt-editorial" / "references"
    for lang in _lang_candidates(language):
        path = ref_dir / f"{base}.{lang}.md"
        if not path.exists():
            continue
        try:
            content = path.read_text(encoding="utf-8")
            if content.strip():
                return content
        except Exception:
            continue

    return None
