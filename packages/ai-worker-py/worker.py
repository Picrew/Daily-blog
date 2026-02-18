from __future__ import annotations

import asyncio
import json
import sys
import traceback
from typing import Any, Dict, Optional

from prompts_loader import load_prompt_template
from protocol import encode_line, error_response, ok_response
from providers import ProviderPool
from schemas import parse_messages, parse_request

WRAPPED_METHODS = {"score_batch", "synthesize_batch", "generate_highlights", "rewrite_style", "complete_text"}


class WorkerState:
    def __init__(self) -> None:
        self.provider_limits_key = ""
        self.pool = ProviderPool()
        self.write_lock = asyncio.Lock()

    def configure_pool(self, provider_limits: Optional[Dict[str, int]]) -> None:
        normalized = provider_limits or {}
        key = json.dumps(normalized, sort_keys=True, ensure_ascii=False)
        if key == self.provider_limits_key:
            return
        self.provider_limits_key = key
        self.pool = ProviderPool(provider_limits=normalized)


async def _run_completion(state: WorkerState, params: Dict[str, Any]) -> Dict[str, Any]:
    model = params.get("model")
    fallback_models = params.get("fallbackModels", [])
    messages = parse_messages(params)
    temperature = params.get("temperature")
    max_tokens = params.get("maxTokens")
    request_timeout_ms = params.get("requestTimeoutMs", 90000)
    provider_limits = params.get("providerLimits")

    if not isinstance(model, str) or not model:
        raise ValueError("model is required")
    if not isinstance(fallback_models, list):
        raise ValueError("fallbackModels must be a list")
    if not isinstance(max_tokens, int) or max_tokens <= 0:
        raise ValueError("maxTokens must be a positive integer")
    if temperature is not None and not isinstance(temperature, (int, float)):
        raise ValueError("temperature must be numeric")
    if not isinstance(request_timeout_ms, int) or request_timeout_ms <= 0:
        raise ValueError("requestTimeoutMs must be a positive integer")
    if provider_limits is not None and not isinstance(provider_limits, dict):
        raise ValueError("providerLimits must be an object")

    state.configure_pool(provider_limits if isinstance(provider_limits, dict) else None)

    text, model_used, provider = await state.pool.complete_with_fallback(
        model=model,
        fallback_models=[str(item) for item in fallback_models],
        messages=messages,
        temperature=float(temperature) if temperature is not None else None,
        max_tokens=max_tokens,
        request_timeout_ms=request_timeout_ms,
    )

    return {
        "text": text,
        "modelUsed": model_used,
        "provider": provider,
        "configuredProviders": state.pool.configured_providers(),
    }


async def handle_request(state: WorkerState, payload: Dict[str, Any]) -> Dict[str, Any]:
    req = parse_request(payload)

    if req.method == "ping":
        return ok_response(req.id, {"status": "ok"})

    if req.method == "configure":
        provider_limits = req.params.get("providerLimits")
        if provider_limits is not None and not isinstance(provider_limits, dict):
            return error_response(req.id, "invalid_params", "providerLimits must be an object")
        state.configure_pool(provider_limits if isinstance(provider_limits, dict) else None)
        return ok_response(req.id, {"configuredProviders": state.pool.configured_providers()})

    if req.method == "load_prompt_template":
        key = req.params.get("key")
        language = req.params.get("language")
        if not isinstance(key, str) or not key:
            return error_response(req.id, "invalid_params", "key is required")
        if language is not None and not isinstance(language, str):
            return error_response(req.id, "invalid_params", "language must be a string")
        template = load_prompt_template(key, language if isinstance(language, str) else None)
        return ok_response(req.id, {"template": template})

    if req.method in WRAPPED_METHODS:
        result = await _run_completion(state, req.params)
        return ok_response(req.id, result)

    return error_response(req.id, "unknown_method", f"unsupported method: {req.method}")


async def _emit(state: WorkerState, response: Dict[str, Any]) -> None:
    line = encode_line(response)
    async with state.write_lock:
        sys.stdout.write(line)
        sys.stdout.flush()


async def _process_line(state: WorkerState, line: str) -> None:
    line = line.strip()
    if not line:
        return

    req_id = "unknown"
    try:
        payload = json.loads(line)
        if isinstance(payload, dict) and isinstance(payload.get("id"), str):
            req_id = payload["id"]
        response = await handle_request(state, payload)
    except Exception as exc:
        message = str(exc)
        if not message:
            message = "internal error"
        response = error_response(req_id, "internal_error", message)
        if req_id == "unknown":
            sys.stderr.write(traceback.format_exc() + "\n")
            sys.stderr.flush()

    await _emit(state, response)


async def main() -> None:
    state = WorkerState()
    tasks: set[asyncio.Task[None]] = set()

    loop = asyncio.get_running_loop()
    reader = asyncio.StreamReader()
    protocol = asyncio.StreamReaderProtocol(reader)
    await loop.connect_read_pipe(lambda: protocol, sys.stdin)

    while True:
        chunk = await reader.readline()
        if not chunk:
            break
        line = chunk.decode("utf-8", errors="ignore")
        task = asyncio.create_task(_process_line(state, line))
        tasks.add(task)
        task.add_done_callback(lambda done: tasks.discard(done))

    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)


if __name__ == "__main__":
    asyncio.run(main())
