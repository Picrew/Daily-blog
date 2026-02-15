from __future__ import annotations

import asyncio
import os
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from openai import AsyncOpenAI

from router import ProviderId, RouterConfig, load_router_config, provider_for_model


@dataclass
class ProviderRuntime:
    provider: ProviderId
    configured: bool
    client: AsyncOpenAI


class ProviderPool:
    def __init__(self, provider_limits: Optional[Dict[str, int]] = None):
        self.router: RouterConfig = load_router_config()
        self.runtimes: Dict[ProviderId, ProviderRuntime] = self._init_runtimes()
        self.semaphores: Dict[ProviderId, asyncio.Semaphore] = {}
        self._init_semaphores(provider_limits or {})

    def _init_runtimes(self) -> Dict[ProviderId, ProviderRuntime]:
        openrouter_key = os.getenv("OPENROUTER_API_KEY")
        siliconflow_key = os.getenv("SILICONFLOW_API_KEY")
        deepseek_key = os.getenv("DEEPSEEK_API_KEY")
        moonshot_key = os.getenv("MOONSHOT_API_KEY")
        minimax_key = os.getenv("MINIMAX_API_KEY")

        return {
            "openrouter": ProviderRuntime(
                provider="openrouter",
                configured=bool(openrouter_key),
                client=AsyncOpenAI(
                    api_key=openrouter_key or "not-configured",
                    base_url="https://openrouter.ai/api/v1",
                    default_headers={
                        "HTTP-Referer": os.getenv("OPENROUTER_REFERER", "http://localhost"),
                        "X-Title": os.getenv("OPENROUTER_APP_NAME", "daily-blog"),
                    },
                ),
            ),
            "siliconflow": ProviderRuntime(
                provider="siliconflow",
                configured=bool(siliconflow_key),
                client=AsyncOpenAI(
                    api_key=siliconflow_key or "not-configured",
                    base_url="https://api.siliconflow.cn/v1",
                ),
            ),
            "deepseek": ProviderRuntime(
                provider="deepseek",
                configured=bool(deepseek_key),
                client=AsyncOpenAI(
                    api_key=deepseek_key or "not-configured",
                    base_url="https://api.deepseek.com",
                ),
            ),
            "moonshot": ProviderRuntime(
                provider="moonshot",
                configured=bool(moonshot_key),
                client=AsyncOpenAI(
                    api_key=moonshot_key or "not-configured",
                    base_url="https://api.moonshot.cn/v1",
                ),
            ),
            "minimax": ProviderRuntime(
                provider="minimax",
                configured=bool(minimax_key),
                client=AsyncOpenAI(
                    api_key=minimax_key or "not-configured",
                    base_url="https://api.minimaxi.com/v1",
                ),
            ),
        }

    def _init_semaphores(self, provider_limits: Dict[str, int]) -> None:
        defaults: Dict[ProviderId, int] = {
            "openrouter": 4,
            "siliconflow": 4,
            "deepseek": 4,
            "moonshot": 3,
            "minimax": 2,
        }

        for provider, default_limit in defaults.items():
            raw = provider_limits.get(provider)
            limit = raw if isinstance(raw, int) and raw > 0 else default_limit
            self.semaphores[provider] = asyncio.Semaphore(limit)

    def configured_providers(self) -> List[ProviderId]:
        return [provider for provider, runtime in self.runtimes.items() if runtime.configured]

    def provider_for_model(self, model: str) -> ProviderId:
        return provider_for_model(model, self.router)

    async def complete_with_fallback(
        self,
        model: str,
        fallback_models: List[str],
        messages: List[Dict[str, str]],
        temperature: Optional[float],
        max_tokens: int,
        request_timeout_ms: int,
    ) -> Tuple[str, str, ProviderId]:
        candidates = [model] + [item for item in fallback_models if item != model]
        last_error: Optional[Exception] = None

        for candidate in candidates:
            provider = self.provider_for_model(candidate)
            runtime = self.runtimes.get(provider)
            if not runtime or not runtime.configured:
                last_error = RuntimeError(f"Provider {provider} is not configured for model {candidate}")
                continue

            try:
                text = await self._complete_once(
                    runtime=runtime,
                    model=candidate,
                    messages=messages,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    request_timeout_ms=request_timeout_ms,
                )
                return text, candidate, provider
            except Exception as exc:
                last_error = exc

        if last_error:
            raise last_error
        raise RuntimeError("all models failed")

    async def _complete_once(
        self,
        runtime: ProviderRuntime,
        model: str,
        messages: List[Dict[str, str]],
        temperature: Optional[float],
        max_tokens: int,
        request_timeout_ms: int,
    ) -> str:
        semaphore = self.semaphores[runtime.provider]

        async with semaphore:
            is_reasoner = ("reasoner" in model.lower()) or ("r1" in model.lower())
            final_temperature: Optional[float]
            if model == "kimi-k2.5":
                final_temperature = 1.0
            elif is_reasoner:
                final_temperature = None
            else:
                final_temperature = 0.3 if temperature is None else temperature

            payload: Dict[str, Any] = {
                "model": model,
                "messages": messages,
                "max_tokens": max_tokens,
                "stream": False,
            }
            if final_temperature is not None:
                payload["temperature"] = final_temperature

            timeout_s = max(3.0, request_timeout_ms / 1000.0)
            response = await asyncio.wait_for(
                runtime.client.chat.completions.create(**payload),
                timeout=timeout_s,
            )

            choice = response.choices[0] if response.choices else None
            message = choice.message if choice else None
            if not message:
                return ""

            content = message.content
            if isinstance(content, str):
                return content
            if not isinstance(content, list):
                return ""

            chunks: List[str] = []
            for part in content:
                text = getattr(part, "text", None)
                if isinstance(text, str):
                    chunks.append(text)
            return "".join(chunks)
