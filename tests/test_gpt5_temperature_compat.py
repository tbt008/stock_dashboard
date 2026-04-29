# -*- coding: utf-8 -*-
"""Regression tests for GPT-5 temperature compatibility in LiteLLM calls."""

import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from tests.litellm_stub import ensure_litellm_stub

ensure_litellm_stub()

from src.config import (  # noqa: E402
    is_openai_gpt5_family_model,
    sanitize_litellm_temperature,
)


class GPT5TemperatureCompatTestCase(unittest.TestCase):
    def test_sanitize_temperature_omits_gpt5_family_model(self) -> None:
        config = SimpleNamespace(llm_model_list=[])

        self.assertIsNone(
            sanitize_litellm_temperature("openai/gpt-5-codex", 0.7, config=config)
        )
        self.assertIsNone(
            sanitize_litellm_temperature("gpt-5.1", 0.3, config=config)
        )

    def test_sanitize_temperature_resolves_router_alias(self) -> None:
        config = SimpleNamespace(
            llm_model_list=[
                {
                    "model_name": "agent-primary",
                    "litellm_params": {"model": "openai/gpt-5"},
                }
            ]
        )

        self.assertTrue(is_openai_gpt5_family_model("agent-primary", config=config))
        self.assertIsNone(
            sanitize_litellm_temperature("agent-primary", 0.7, config=config)
        )

    def test_sanitize_temperature_preserves_non_gpt5_models(self) -> None:
        config = SimpleNamespace(llm_model_list=[])
        self.assertEqual(
            sanitize_litellm_temperature("openai/gpt-4o-mini", 0.7, config=config),
            0.7,
        )

    @patch("src.agent.llm_adapter.litellm.completion")
    def test_agent_llm_adapter_omits_temperature_for_gpt5_models(self, mock_completion) -> None:
        response = SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(
                        content="ok",
                        tool_calls=[],
                        reasoning_content=None,
                    )
                )
            ],
            usage=SimpleNamespace(prompt_tokens=1, completion_tokens=2, total_tokens=3),
        )
        mock_completion.return_value = response

        config = SimpleNamespace(
            agent_litellm_model="openai/gpt-5-codex",
            litellm_model="openai/gpt-5-codex",
            litellm_fallback_models=[],
            llm_model_list=[],
            llm_temperature=0.7,
            gemini_api_keys=[],
            anthropic_api_keys=[],
            openai_api_keys=[],
            deepseek_api_keys=[],
            openai_base_url=None,
            openai_reasoning_effort=None,
            openai_disable_response_storage=False,
        )

        from src.agent.llm_adapter import LLMToolAdapter

        adapter = LLMToolAdapter(config=config)
        adapter._call_litellm_model(
            messages=[{"role": "user", "content": "hi"}],
            tools=[],
            model="openai/gpt-5-codex",
        )

        _, kwargs = mock_completion.call_args
        self.assertNotIn("temperature", kwargs)

    def test_analyzer_omits_temperature_for_gpt5_models(self) -> None:
        config = SimpleNamespace(
            litellm_model="openai/gpt-5-codex",
            litellm_fallback_models=[],
            llm_model_list=[],
            llm_temperature=0.7,
            openai_base_url=None,
            openai_reasoning_effort=None,
            openai_disable_response_storage=False,
        )

        from src.analyzer import GeminiAnalyzer

        analyzer = GeminiAnalyzer.__new__(GeminiAnalyzer)
        analyzer._router = None
        analyzer._config_override = config

        response = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="ok"))],
            usage=SimpleNamespace(prompt_tokens=1, completion_tokens=2, total_tokens=3),
        )

        captured_kwargs = {}

        def fake_dispatch(_model, call_kwargs, **_kwargs):
            captured_kwargs.update(call_kwargs)
            return response

        with patch.object(analyzer, "_dispatch_litellm_completion", side_effect=fake_dispatch):
            analyzer._call_litellm(
                "prompt",
                {"max_tokens": 128, "temperature": 0.7},
            )

        self.assertNotIn("temperature", captured_kwargs)
