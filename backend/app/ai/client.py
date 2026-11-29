"""A tiny client for OpenAI-compatible chat completion APIs.

Gemini, Groq, OpenRouter, Mistral, Ollama and others all accept the same
``POST {base_url}/chat/completions`` request, so one client covers every free
option; switching provider is configuration, not code.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.config import Settings
from app.parse import as_list, dig, to_str

log = logging.getLogger(__name__)


class AIUnavailable(Exception):
    """AI is not configured on this server."""


class AIError(Exception):
    """The AI provider failed or refused the request."""


class RateLimited(Exception):
    def __init__(self, retry_after: int) -> None:
        super().__init__(f"Too many questions; try again in {retry_after}s")
        self.retry_after = retry_after


@dataclass(frozen=True, slots=True)
class Preset:
    base_url: str | None
    model: str | None
    needs_key: bool = True


# Defaults checked against each provider's docs; override with COURTSIDE_AI_MODEL any time.
PRESETS: dict[str, Preset] = {
    "gemini": Preset("https://generativelanguage.googleapis.com/v1beta/openai", "gemini-3.5-flash-lite"),
    "groq": Preset("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"),
    "openrouter": Preset("https://openrouter.ai/api/v1", None),
    "ollama": Preset("http://localhost:11434/v1", None, needs_key=False),
    "custom": Preset(None, None, needs_key=False),
}


class Chat(Protocol):
    provider: str
    model: str

    async def complete(
        self, system: str, user: str, *, max_tokens: int = 450, temperature: float = 0.6
    ) -> str: ...


class OpenAICompatibleChat:
    def __init__(
        self,
        http: httpx.AsyncClient,
        provider: str,
        base_url: str,
        model: str,
        api_key: str | None,
        timeout: float,
    ) -> None:
        self._http = http
        self.provider = provider
        self.model = model
        self._url = f"{base_url.rstrip('/')}/chat/completions"
        self._key = api_key
        self._timeout = timeout

    async def complete(
        self, system: str, user: str, *, max_tokens: int = 450, temperature: float = 0.6
    ) -> str:
        payload = {
            "model": self.model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        headers = {"Authorization": f"Bearer {self._key}"} if self._key else {}
        try:
            response = await self._http.post(self._url, json=payload, headers=headers, timeout=self._timeout)
        except httpx.HTTPError as exc:
            raise AIError(f"AI request failed: {exc.__class__.__name__}") from exc

        if response.status_code == 429:
            raise AIError("The AI provider's free quota is used up for now")
        if response.status_code in (401, 403):
            raise AIError("The AI provider rejected the API key")
        if response.status_code >= 400:
            log.warning("AI provider returned %s: %s", response.status_code, response.text[:300])
            raise AIError(f"The AI provider returned {response.status_code}")
        try:
            data = response.json()
        except ValueError as exc:
            raise AIError("The AI provider sent an unreadable response") from exc
        text = _message_text(data)
        if not text:
            raise AIError("The AI provider sent an empty answer")
        return text


def _message_text(data: Any) -> str:
    content = dig(data, "choices", 0, "message", "content")
    if isinstance(content, list):  # some providers return content parts
        # Join parts as-is: trimming each one would glue words together.
        content = "".join(text for part in as_list(content) if isinstance(text := dig(part, "text"), str))
    return (to_str(content) or "").strip()


class FakeChat:
    """Deterministic stand-in (COURTSIDE_AI_PROVIDER=fake) for tests, screenshots and demos."""

    provider = "fake"
    model = "courtside-demo"

    async def complete(
        self, system: str, user: str, *, max_tokens: int = 450, temperature: float = 0.6
    ) -> str:
        first_fact = next((line for line in user.splitlines() if line.strip()), "")
        if "Question:" in user:
            question = user.rsplit("Question:", 1)[1].strip()
            return f"Demo answer to “{question}”. A real model would answer from: {first_fact}"
        return f"Demo story. A real model would write this from the data: {first_fact}"


def build_chat(settings: Settings, http: httpx.AsyncClient) -> Chat | None:
    """The configured chat client, or None when AI is off or misconfigured."""
    provider = (settings.ai_provider or "").strip().lower()
    if not provider:
        return None
    if provider == "fake":
        return FakeChat()
    preset = PRESETS.get(provider, PRESETS["custom"])
    base_url = settings.ai_base_url or preset.base_url
    model = settings.ai_model or preset.model
    if not base_url or not model:
        log.warning(
            "AI provider %r needs COURTSIDE_AI_BASE_URL and COURTSIDE_AI_MODEL; AI disabled", provider
        )
        return None
    if preset.needs_key and not settings.ai_api_key:
        log.warning("AI provider %r needs COURTSIDE_AI_API_KEY; AI disabled", provider)
        return None
    return OpenAICompatibleChat(http, provider, base_url, model, settings.ai_api_key, settings.ai_timeout)
