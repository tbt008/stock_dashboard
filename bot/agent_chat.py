# -*- coding: utf-8 -*-
"""Shared helpers for sending raw bot text to the agent executor."""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict, Optional

from bot.models import BotMessage, BotResponse
from bot.progress import get_progress_callback
from bot.session_state import get_active_session_id
from src.config import get_config

logger = logging.getLogger(__name__)


def _is_agent_enabled(config: Any) -> bool:
    availability_checker = getattr(config, "is_agent_available", None)
    if callable(availability_checker):
        try:
            return bool(availability_checker())
        except Exception as exc:
            logger.debug("Agent availability check failed: %s", exc)
    return bool(getattr(config, "agent_mode", False))


def execute_agent_text(
    message: BotMessage,
    user_message: str,
    *,
    session_id: Optional[str] = None,
    context: Optional[Dict[str, Any]] = None,
) -> BotResponse:
    """Execute a natural-language bot message against the agent."""
    text = (user_message or "").strip()
    if not text:
        return BotResponse.text_response("")

    config = get_config()
    if not _is_agent_enabled(config):
        return BotResponse.text_response("⚠️ Agent 当前不可用，无法处理这条消息。")

    try:
        from src.agent.factory import build_agent_executor

        executor = build_agent_executor(config)
        result = executor.chat(
            message=text,
            session_id=session_id or get_active_session_id(message),
            progress_callback=get_progress_callback(message),
            context=context,
        )
        if result.success:
            return BotResponse.text_response(result.content)

        error_message = result.error or "模型返回空响应，请稍后重试。"
        return BotResponse.text_response(f"⚠️ 对话失败: {error_message}")
    except Exception as exc:
        logger.error("Agent chat execution failed: %s", exc)
        logger.exception("Agent chat execution details:")
        return BotResponse.text_response(f"⚠️ 对话执行出错: {exc}")


async def execute_agent_text_async(
    message: BotMessage,
    user_message: str,
    *,
    session_id: Optional[str] = None,
    context: Optional[Dict[str, Any]] = None,
) -> BotResponse:
    """Async wrapper around ``execute_agent_text``."""
    return await asyncio.to_thread(
        execute_agent_text,
        message,
        user_message,
        session_id=session_id,
        context=context,
    )
