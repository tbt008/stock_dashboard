# -*- coding: utf-8 -*-
"""Bot command registry."""

from bot.commands.base import BotCommand
from bot.commands.clear import ClearCommand
from bot.commands.new import NewCommand

ALL_COMMANDS = [
    NewCommand,
    ClearCommand,
]

__all__ = [
    "BotCommand",
    "NewCommand",
    "ClearCommand",
    "ALL_COMMANDS",
]
