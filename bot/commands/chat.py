# -*- coding: utf-8 -*-
"""Chat command for direct conversation with the agent."""

from typing import List, Optional

from bot.agent_chat import execute_agent_text
from bot.commands.base import BotCommand
from bot.models import BotMessage, BotResponse
from bot.session_state import conversation_scope_id, resolve_default_session_id


def _scoped_chat_session_id(message: BotMessage) -> str:
    """Return the stable session scope for the current conversation."""
    return conversation_scope_id(message)


def _resolve_chat_session_id(message: BotMessage) -> str:
    """Prefer legacy private-chat history when it already exists."""
    return resolve_default_session_id(message)


class ChatCommand(BotCommand):
    """Compatibility command for explicit ``/chat`` invocations."""

    @property
    def name(self) -> str:
        return "chat"

    @property
    def description(self) -> str:
        return "与 AI 助手进行自由对话"

    @property
    def usage(self) -> str:
        return "/chat <问题>"

    @property
    def aliases(self) -> list[str]:
        return ["c", "问"]

    def validate_args(self, args: List[str]) -> Optional[str]:
        if not args:
            return "请提供要询问的问题。"
        return None

    def execute(self, message: BotMessage, args: list[str]) -> BotResponse:
        if not args:
            return BotResponse.text_response(
                "⚠️ 请提供要询问的问题。\n用法: `/chat <问题>`\n示例: `/chat 帮我分析一下茅台最近的走势`"
            )

        return execute_agent_text(
            message,
            " ".join(args),
            session_id=_resolve_chat_session_id(message),
        )
