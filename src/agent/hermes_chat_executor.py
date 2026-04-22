# -*- coding: utf-8 -*-
"""
Hermes-backed Agent executor for ask-stock chat/API flows.
"""

from __future__ import annotations

import logging
from typing import Any, Callable, Dict, List, Optional

from src.agent.executor import AgentExecutor, AgentResult
from src.agent.runner import parse_dashboard_json
from src.agent.hermes_sidecar import (
    build_chat_completion_payload,
    call_chat_completion,
    ensure_sidecar_running,
)

logger = logging.getLogger(__name__)


class HermesAgentExecutor(AgentExecutor):
    """Reuse the existing prompt/history builder, but delegate the loop to Hermes."""

    def __init__(self, *args, config=None, dsa_api_base_url: Optional[str] = None, **kwargs):
        super().__init__(*args, **kwargs)
        self._config = config
        self._dsa_api_base_url = dsa_api_base_url

    def _run_loop(
        self,
        messages: List[Dict[str, Any]],
        tool_decls: List[Dict[str, Any]],
        parse_dashboard: bool,
        progress_callback: Optional[Callable] = None,
    ) -> AgentResult:
        del tool_decls

        if progress_callback:
            progress_callback({"type": "thinking", "step": 1, "message": "正在连接 Hermes Agent..."})

        base_url = ensure_sidecar_running(
            self._config,
            dsa_api_base_url=self._dsa_api_base_url or "http://127.0.0.1:8050",
        )

        if progress_callback:
            progress_callback({"type": "generating", "step": 1, "message": "Hermes 正在执行问股分析..."})

        response = call_chat_completion(base_url, build_chat_completion_payload(messages))
        choices = response.get("choices") or []
        message = choices[0].get("message", {}) if choices else {}
        content = (message.get("content") or "").strip()
        usage = response.get("usage") or {}

        if parse_dashboard and content:
            dashboard = parse_dashboard_json(content)
            return AgentResult(
                success=dashboard is not None,
                content=content,
                dashboard=dashboard,
                tool_calls_log=[],
                total_steps=0,
                total_tokens=int(usage.get("total_tokens") or 0),
                provider="hermes-agent-main",
                model=str(response.get("model") or "hermes-agent"),
                error=None if dashboard else "Failed to parse dashboard JSON from Hermes response",
            )

        success = bool(content)
        return AgentResult(
            success=success,
            content=content,
            dashboard=None,
            tool_calls_log=[],
            total_steps=0,
            total_tokens=int(usage.get("total_tokens") or 0),
            provider="hermes-agent-main",
            model=str(response.get("model") or "hermes-agent"),
            error=None if success else "Hermes returned empty content",
        )
