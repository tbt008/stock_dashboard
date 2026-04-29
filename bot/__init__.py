# -*- coding: utf-8 -*-
"""Bot integration package.

Only two slash commands are reserved:
- `/new`: start a new conversation
- `/clear`: clear the current conversation context

All other incoming text is treated as natural language and forwarded to the
agent unchanged.
"""

from bot.dispatcher import CommandDispatcher, get_dispatcher
from bot.models import BotMessage, BotResponse, ChatType, WebhookResponse

__all__ = [
    "BotMessage",
    "BotResponse",
    "ChatType",
    "WebhookResponse",
    "CommandDispatcher",
    "get_dispatcher",
]
