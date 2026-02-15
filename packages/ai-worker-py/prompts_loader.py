from __future__ import annotations

from pathlib import Path
from typing import Dict

PROMPT_FILES: Dict[str, str] = {
    "scoring": "scoring.zh.md",
    "synthesis": "synthesis.zh.md",
    "highlights": "highlights.zh.md",
    "style_guard": "style-guard.zh.md",
}


def load_prompt_template(name: str) -> str | None:
    filename = PROMPT_FILES.get(name)
    if not filename:
        return None

    path = Path.cwd() / "skills" / "prompt-editorial" / "references" / filename
    if not path.exists():
        return None

    try:
        return path.read_text(encoding="utf-8")
    except Exception:
        return None
