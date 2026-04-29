# -*- coding: utf-8 -*-
"""Tests for the embedded Hermes runner bridge."""

import json
import types
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from src.agent.hermes_runner import (
    _HermesToolBridge,
    _activate_bridge,
    _bridge_handle_function_call,
    _get_hermes_agent_class,
    run_hermes_loop,
)
from src.agent.tools.registry import ToolDefinition, ToolParameter, ToolRegistry


def _make_config(**overrides):
    defaults = {
        "agent_litellm_model": "",
        "litellm_model": "openai/gpt-5.4",
        "litellm_fallback_models": [],
        "llm_model_list": [],
        "openai_api_keys": ["sk-test-12345678"],
        "gemini_api_keys": [],
        "anthropic_api_keys": [],
        "deepseek_api_keys": [],
        "openai_base_url": "https://api.openai.com/v1",
        "openai_reasoning_effort": None,
        "openai_disable_response_storage": False,
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


class HermesRunnerTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.registry = ToolRegistry()
        self.registry.register(
            ToolDefinition(
                name="echo_tool",
                description="Echo tool",
                category="test",
                parameters=[ToolParameter(name="text", type="string", description="text")],
                handler=lambda text: {"echo": text},
            )
        )

    def test_get_hermes_agent_class_overrides_prompt_builder(self) -> None:
        class FakeBaseAgent:
            def __init__(self, *args, **kwargs):
                pass

            def _build_system_prompt(self, system_message=None):
                return f"base::{system_message}"

        fake_module = types.SimpleNamespace(AIAgent=FakeBaseAgent)

        with patch("src.agent.hermes_runner._load_hermes_module", return_value=fake_module), \
             patch("src.agent.hermes_runner._HERMES_AGENT_CLASS", None):
            agent_cls = _get_hermes_agent_class()

        agent = agent_cls()
        self.assertEqual(agent._build_system_prompt("SYSTEM"), "SYSTEM")

    def test_bridge_handle_function_call_uses_project_tool_registry(self) -> None:
        bridge = _HermesToolBridge(session_id="sess-1", tool_registry=self.registry)

        with _activate_bridge(bridge):
            payload = _bridge_handle_function_call(
                "echo_tool",
                {"text": "hello"},
                session_id="sess-1",
            )

        self.assertEqual(json.loads(payload), {"echo": "hello"})

    def test_run_hermes_loop_preserves_current_prompt_and_history(self) -> None:
        calls = []

        class FakeHermesAgent:
            def __init__(self, **kwargs):
                self.kwargs = kwargs
                self._client_kwargs = {}
                self.client = None
                self.tool_start_callback = kwargs.get("tool_start_callback")
                self.tool_complete_callback = kwargs.get("tool_complete_callback")
                calls.append({"init": kwargs})

            def run_conversation(self, user_message, system_message=None, conversation_history=None, task_id=None, stream_callback=None, persist_user_message=None):
                calls.append(
                    {
                        "user_message": user_message,
                        "system_message": system_message,
                        "conversation_history": conversation_history,
                        "persist_user_message": persist_user_message,
                    }
                )
                return {
                    "final_response": "final answer",
                    "completed": True,
                    "api_calls": 2,
                    "messages": [{"role": "assistant", "content": "final answer"}],
                    "total_tokens": 12,
                    "provider": "openai",
                }

            def close(self):
                return None

        messages = [
            {"role": "system", "content": "KEEP THIS PROMPT"},
            {"role": "user", "content": "history user"},
            {"role": "assistant", "content": "history assistant"},
            {"role": "user", "content": "latest question"},
        ]

        with patch("src.agent.hermes_runner._get_hermes_agent_class", return_value=FakeHermesAgent):
            result = run_hermes_loop(
                messages=messages,
                tool_registry=self.registry,
                config=_make_config(),
                max_steps=6,
            )

        self.assertTrue(result.success)
        self.assertEqual(result.content, "final answer")
        self.assertEqual(calls[1]["system_message"], "KEEP THIS PROMPT")
        self.assertEqual(calls[1]["user_message"], "latest question")
        self.assertEqual(
            calls[1]["conversation_history"],
            [
                {"role": "user", "content": "history user"},
                {"role": "assistant", "content": "history assistant"},
            ],
        )

    def test_run_hermes_loop_falls_back_to_second_model(self) -> None:
        models_seen = []

        class FakeHermesAgent:
            def __init__(self, **kwargs):
                self.kwargs = kwargs
                self.model = kwargs["model"]
                self._client_kwargs = {}
                self.client = None
                models_seen.append(self.model)

            def run_conversation(self, user_message, system_message=None, conversation_history=None, task_id=None, stream_callback=None, persist_user_message=None):
                if self.model == "openai/gpt-5.4":
                    return {
                        "final_response": "",
                        "completed": False,
                        "error": "primary failed",
                        "messages": [],
                    }
                return {
                    "final_response": "fallback ok",
                    "completed": True,
                    "api_calls": 1,
                    "messages": [{"role": "assistant", "content": "fallback ok"}],
                    "total_tokens": 5,
                    "provider": "openai",
                }

            def close(self):
                return None

        config = _make_config(litellm_fallback_models=["openai/gpt-4o"])

        with patch("src.agent.hermes_runner._get_hermes_agent_class", return_value=FakeHermesAgent):
            result = run_hermes_loop(
                messages=[
                    {"role": "system", "content": "prompt"},
                    {"role": "user", "content": "question"},
                ],
                tool_registry=self.registry,
                config=config,
                max_steps=4,
            )

        self.assertTrue(result.success)
        self.assertEqual(result.content, "fallback ok")
        self.assertEqual(models_seen, ["openai/gpt-5.4", "openai/gpt-4o"])

    def test_run_hermes_loop_collects_tool_progress_log(self) -> None:
        class FakeHermesAgent:
            def __init__(self, **kwargs):
                self._client_kwargs = {}
                self.client = None
                self.tool_start_callback = kwargs.get("tool_start_callback")
                self.tool_complete_callback = kwargs.get("tool_complete_callback")

            def run_conversation(self, user_message, system_message=None, conversation_history=None, task_id=None, stream_callback=None, persist_user_message=None):
                self.tool_start_callback("call-1", "echo_tool", {"text": "hi"})
                self.tool_complete_callback("call-1", "echo_tool", {"text": "hi"}, json.dumps({"echo": "hi"}))
                return {
                    "final_response": "done",
                    "completed": True,
                    "api_calls": 1,
                    "messages": [{"role": "assistant", "content": "done"}],
                    "total_tokens": 3,
                    "provider": "openai",
                }

            def close(self):
                return None

        events = []

        with patch("src.agent.hermes_runner._get_hermes_agent_class", return_value=FakeHermesAgent):
            result = run_hermes_loop(
                messages=[
                    {"role": "system", "content": "prompt"},
                    {"role": "user", "content": "question"},
                ],
                tool_registry=self.registry,
                config=_make_config(),
                progress_callback=events.append,
            )

        self.assertTrue(result.success)
        self.assertEqual(len(result.tool_calls_log), 1)
        self.assertEqual(result.tool_calls_log[0]["tool"], "echo_tool")
        self.assertEqual([event["type"] for event in events if "type" in event][-2:], ["tool_start", "tool_done"])
