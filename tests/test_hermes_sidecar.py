# -*- coding: utf-8 -*-
"""Tests for Hermes sidecar streaming helpers."""

import unittest
from unittest.mock import patch

from src.agent.hermes_sidecar import call_chat_completion_stream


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


class TestHermesSidecarStream(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
