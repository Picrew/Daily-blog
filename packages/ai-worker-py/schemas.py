from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List


@dataclass
class WorkerRequest:
    id: str
    method: str
    params: Dict[str, Any]


def parse_request(payload: Dict[str, Any]) -> WorkerRequest:
    req_id = payload.get("id")
    method = payload.get("method")
    params = payload.get("params", {})

    if not isinstance(req_id, str) or not req_id:
        raise ValueError("invalid id")
    if not isinstance(method, str) or not method:
        raise ValueError("invalid method")
    if not isinstance(params, dict):
        raise ValueError("invalid params")

    return WorkerRequest(id=req_id, method=method, params=params)


def parse_messages(params: Dict[str, Any]) -> List[Dict[str, str]]:
    messages = params.get("messages")
    if not isinstance(messages, list) or len(messages) == 0:
        raise ValueError("messages is required")

    out: List[Dict[str, str]] = []
    for row in messages:
        if not isinstance(row, dict):
            raise ValueError("invalid message item")
        role = row.get("role")
        content = row.get("content")
        if role not in {"system", "user", "assistant"}:
            raise ValueError("invalid message role")
        if not isinstance(content, str):
            raise ValueError("invalid message content")
        out.append({"role": role, "content": content})

    return out
