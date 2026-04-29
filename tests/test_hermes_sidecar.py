# -*- coding: utf-8 -*-
"""Tests for Hermes sidecar streaming helpers."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from src.agent.hermes_sidecar import (
    _cleanup_windows_stale_gateway_pid,
    call_chat_completion_stream,
    get_ask_stock_availability,
)


class _FakeStreamingResponse:
    def __init__(self, payload_chunks):
        self._chunks = list(payload_chunks)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def read(self, _size=-1):
        if not self._chunks:
            return b""
        return self._chunks.pop(0)

    def readline(self):
        if not self._chunks:
            return b""
        return self._chunks.pop(0)


class TestHermesSidecarStream(unittest.TestCase):
    def test_ask_stock_availability_requires_upstream_openai_key(self):
        config = SimpleNamespace(
            get_agent_availability=lambda: {"enabled": True, "reason": "enabled"},
        )

        with patch.dict("os.environ", {}, clear=True), patch(
            "src.config.get_db_config_value",
            return_value="",
        ), patch(
            "src.agent.hermes_sidecar.get_openai_compatible_runtime_keys",
            return_value=[],
        ):
            availability = get_ask_stock_availability(config)

        self.assertEqual(
            availability,
            {"enabled": False, "reason": "missing_openai_api_key"},
        )

    def test_ask_stock_availability_accepts_dedicated_hermes_key(self):
        config = SimpleNamespace(
            get_agent_availability=lambda: {"enabled": True, "reason": "enabled"},
        )

        with patch.dict("os.environ", {"DSA_HERMES_OPENAI_API_KEY": "sk-hermes"}, clear=True):
            availability = get_ask_stock_availability(config)

        self.assertEqual(
            availability,
            {"enabled": True, "reason": "enabled"},
        )

    def test_ask_stock_availability_accepts_db_backed_openai_keys(self):
        config = SimpleNamespace(
            get_agent_availability=lambda: {"enabled": True, "reason": "enabled"},
            openai_api_keys=["sk-db-backed-key"],
        )

        with patch.dict("os.environ", {}, clear=True):
            availability = get_ask_stock_availability(config)

        self.assertEqual(
            availability,
            {"enabled": True, "reason": "enabled"},
        )

    def test_call_chat_completion_stream_collects_deltas_and_usage(self):
        raw_stream = (
            'data: {"id":"chatcmpl-1","choices":[{"delta":{"role":"assistant"},"finish_reason":null}]}\n\n'
            'data: {"id":"chatcmpl-1","choices":[{"delta":{"content":"最终"},"finish_reason":null}]}\n\n'
            'data: {"id":"chatcmpl-1","choices":[{"delta":{"content":"分析结果"},"finish_reason":null}],"model":"hermes-agent"}\n\n'
            'data: {"id":"chatcmpl-1","choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3}}\n\n'
            'data: [DONE]\n\n'
        ).encode("utf-8")
        chunks = [raw_stream[:57], raw_stream[57:131], raw_stream[131:]]
        streamed = []

        with patch(
            "src.agent.hermes_sidecar.urllib.request.urlopen",
            return_value=_FakeStreamingResponse(chunks),
        ):
            result = call_chat_completion_stream(
                "http://127.0.0.1:8644",
                {"model": "hermes-agent", "stream": True, "messages": []},
                on_delta=streamed.append,
            )

        self.assertEqual(streamed, ["最终", "分析结果"])
        self.assertEqual(result["content"], "最终分析结果")
        self.assertEqual(result["usage"], {"prompt_tokens": 1, "completion_tokens": 2, "total_tokens": 3})
        self.assertEqual(result["model"], "hermes-agent")

    def test_cleanup_windows_stale_gateway_pid_removes_winerror_87_pid_file(self):
        hermes_home = Path(tempfile.mkdtemp())
        pid_path = hermes_home / "gateway.pid"
        pid_path.write_text(json.dumps({"pid": 25156, "kind": "hermes-gateway"}), encoding="utf-8")

        with patch("src.agent.hermes_sidecar.os.name", "nt"), patch(
            "src.agent.hermes_sidecar.HERMES_HOME",
            hermes_home,
        ):
            stale_error = OSError("invalid parameter")
            stale_error.winerror = 87
            with patch("src.agent.hermes_sidecar.os.kill", side_effect=stale_error):
                _cleanup_windows_stale_gateway_pid()

        self.assertFalse(pid_path.exists())

    def test_cleanup_windows_stale_gateway_pid_keeps_pid_file_when_process_check_succeeds(self):
        hermes_home = Path(tempfile.mkdtemp())
        pid_path = hermes_home / "gateway.pid"
        pid_path.write_text(json.dumps({"pid": 25156, "kind": "hermes-gateway"}), encoding="utf-8")

        with patch("src.agent.hermes_sidecar.os.name", "nt"), patch(
            "src.agent.hermes_sidecar.HERMES_HOME",
            hermes_home,
        ):
            with patch("src.agent.hermes_sidecar.os.kill", return_value=None):
                _cleanup_windows_stale_gateway_pid()

        self.assertTrue(pid_path.exists())


if __name__ == "__main__":
    unittest.main()
