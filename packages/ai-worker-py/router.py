from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Literal, TypedDict

ProviderId = Literal["openrouter", "siliconflow", "deepseek", "moonshot", "minimax"]


class RouterRule(TypedDict):
    value: str
    provider: ProviderId


class RouterConfig(TypedDict):
    exact: Dict[str, ProviderId]
    prefix: List[RouterRule]
    contains: List[RouterRule]
    default: ProviderId


FALLBACK_CONFIG: RouterConfig = {
    "exact": {
        "deepseek-chat": "deepseek",
        "deepseek-reasoner": "deepseek",
        "MiniMax-M2.1": "minimax",
        "MiniMax-M2.5": "minimax",
        "MiniMax-Text-01": "minimax",
        "kimi-k2": "moonshot",
        "kimi-k2.5": "moonshot",
    },
    "prefix": [
        {"value": "kimi-", "provider": "moonshot"},
        {"value": "Qwen/", "provider": "siliconflow"},
        {"value": "THUDM/", "provider": "siliconflow"},
        {"value": "moonshotai/", "provider": "siliconflow"},
        {"value": "deepseek-ai/", "provider": "siliconflow"},
        {"value": "zai-org/", "provider": "siliconflow"},
        {"value": "Pro/", "provider": "siliconflow"},
    ],
    "contains": [{"value": "/", "provider": "openrouter"}],
    "default": "openrouter",
}


def _is_provider(value: object) -> bool:
    return value in {"openrouter", "siliconflow", "deepseek", "moonshot", "minimax"}


def _workspace_root() -> Path:
    return Path.cwd()


def load_router_config() -> RouterConfig:
    path = _workspace_root() / "config" / "model-router.json"
    if not path.exists():
        return FALLBACK_CONFIG

    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return FALLBACK_CONFIG

    exact_raw = parsed.get("exact", {}) if isinstance(parsed, dict) else {}
    prefix_raw = parsed.get("prefix", []) if isinstance(parsed, dict) else []
    contains_raw = parsed.get("contains", []) if isinstance(parsed, dict) else []
    default_raw = parsed.get("default") if isinstance(parsed, dict) else None

    exact: Dict[str, ProviderId] = {}
    if isinstance(exact_raw, dict):
        for model, provider in exact_raw.items():
            if isinstance(model, str) and _is_provider(provider):
                exact[model] = provider  # type: ignore[assignment]

    def parse_rules(rows: object) -> List[RouterRule]:
        out: List[RouterRule] = []
        if not isinstance(rows, list):
            return out
        for row in rows:
            if not isinstance(row, dict):
                continue
            value = row.get("value")
            provider = row.get("provider")
            if isinstance(value, str) and _is_provider(provider):
                out.append({"value": value, "provider": provider})  # type: ignore[arg-type]
        return out

    config: RouterConfig = {
        "exact": exact,
        "prefix": parse_rules(prefix_raw),
        "contains": parse_rules(contains_raw),
        "default": default_raw if _is_provider(default_raw) else FALLBACK_CONFIG["default"],
    }

    if len(config["exact"]) == 0 and len(config["prefix"]) == 0 and len(config["contains"]) == 0:
        return FALLBACK_CONFIG

    return config


def provider_for_model(model_id: str, config: RouterConfig) -> ProviderId:
    exact = config["exact"].get(model_id)
    if exact:
        return exact

    for rule in config["prefix"]:
        if model_id.startswith(rule["value"]):
            return rule["provider"]

    for rule in config["contains"]:
        if rule["value"] in model_id:
            return rule["provider"]

    return config["default"]
