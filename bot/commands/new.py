# -*- coding: utf-8 -*-
"""Start a fresh bot conversation session."""

from typing import List

from bot.commands.base import BotCommand
from bot.models import BotMessage, BotResponse
from bot.session_state import start_new_session


class NewCommand(BotCommand):
    @property
    def name(self) -> str:
        return "new"

    @property
    def aliases(self) -> List[str]:
        return []

    @property
    def description(self) -> str:
        return "开启新的会话"

    @property
    def usage(self) -> str:
        return "/new"

    def execute(self, message: BotMessage, args: List[str]) -> BotResponse:
        start_new_session(message)
        return BotResponse.text_response("已开启新会话，后续消息将使用新的上下文。")
