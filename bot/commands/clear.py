# -*- coding: utf-8 -*-
"""Clear the current bot conversation context."""

from typing import List

from bot.commands.base import BotCommand
from bot.models import BotMessage, BotResponse
from bot.session_state import clear_current_session


class ClearCommand(BotCommand):
    @property
    def name(self) -> str:
        return "clear"

    @property
    def aliases(self) -> List[str]:
        return []

    @property
    def description(self) -> str:
        return "清空当前上下文"

    @property
    def usage(self) -> str:
        return "/clear"

    def execute(self, message: BotMessage, args: List[str]) -> BotResponse:
        clear_current_session(message)
        return BotResponse.text_response("已清空当前上下文。")
