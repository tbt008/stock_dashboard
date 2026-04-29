# -*- coding: utf-8 -*-
"""Command dispatcher for bot messages."""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from collections import defaultdict
from typing import Callable, Dict, List, Optional, Type

from bot.agent_chat import execute_agent_text, execute_agent_text_async
from bot.commands.base import BotCommand
from bot.models import BotMessage, BotResponse

logger = logging.getLogger(__name__)


class RateLimiter:
    """Simple sliding-window rate limiter."""

    def __init__(self, max_requests: int = 10, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._requests: Dict[str, List[float]] = defaultdict(list)

    def is_allowed(self, user_id: str) -> bool:
        now = time.time()
        window_start = now - self.window_seconds
        self._requests[user_id] = [ts for ts in self._requests[user_id] if ts > window_start]
        if len(self._requests[user_id]) >= self.max_requests:
            return False
        self._requests[user_id].append(now)
        return True


class CommandDispatcher:
    """Dispatch supported slash commands or forward raw text to the agent."""

    def __init__(
        self,
        command_prefix: str = "/",
        rate_limit_requests: int = 10,
        rate_limit_window: int = 60,
        admin_users: Optional[List[str]] = None,
    ):
        self.command_prefix = command_prefix
        self.admin_users = set(admin_users or [])
        self._commands: Dict[str, BotCommand] = {}
        self._aliases: Dict[str, str] = {}
        self._rate_limiter = RateLimiter(rate_limit_requests, rate_limit_window)
        self._help_command_getter: Optional[Callable] = None

    def register(self, command: BotCommand) -> None:
        name = command.name.lower()
        if name in self._commands:
            logger.warning("[Dispatcher] Command '%s' already exists and will be overwritten", name)
        self._commands[name] = command

        for alias in command.aliases:
            alias_name = alias.lower()
            if alias_name in self._aliases:
                logger.warning("[Dispatcher] Alias '%s' already exists and will be overwritten", alias_name)
            self._aliases[alias_name] = name

    def register_class(self, command_class: Type[BotCommand]) -> None:
        self.register(command_class())

    def unregister(self, name: str) -> bool:
        normalized = name.lower()
        if normalized not in self._commands:
            return False

        command = self._commands.pop(normalized)
        for alias in command.aliases:
            self._aliases.pop(alias.lower(), None)
        return True

    def get_command(self, name: str) -> Optional[BotCommand]:
        normalized = name.lower()
        if normalized in self._commands:
            return self._commands[normalized]
        if normalized in self._aliases:
            return self._commands.get(self._aliases[normalized])
        return None

    def list_commands(self, include_hidden: bool = False) -> List[BotCommand]:
        commands = list(self._commands.values())
        if not include_hidden:
            commands = [command for command in commands if not command.hidden]
        return sorted(commands, key=lambda command: command.name)

    def is_admin(self, user_id: str) -> bool:
        return user_id in self.admin_users

    def add_admin(self, user_id: str) -> None:
        self.admin_users.add(user_id)

    def remove_admin(self, user_id: str) -> None:
        self.admin_users.discard(user_id)

    def dispatch(self, message: BotMessage) -> BotResponse:
        """Keep the synchronous dispatch interface for legacy call sites."""
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return self._dispatch_sync(message)

        result_holder: Dict[str, BotResponse] = {}
        error_holder: Dict[str, BaseException] = {}

        def _runner() -> None:
            try:
                result_holder["response"] = self._dispatch_sync(message)
            except BaseException as exc:  # pragma: no cover
                error_holder["error"] = exc

        worker = threading.Thread(target=_runner, daemon=True)
        worker.start()
        worker.join()

        if "error" in error_holder:
            raise error_holder["error"]

        return result_holder.get("response", BotResponse.error_response("命令执行失败"))

    def _prepare_dispatch(
        self,
        message: BotMessage,
    ) -> tuple[Optional[str], List[str], Optional[BotCommand], Optional[BotResponse]]:
        if not self._rate_limiter.is_allowed(message.user_id):
            return None, [], None, BotResponse.error_response(
                f"请求过于频繁，请 {self._rate_limiter.window_seconds} 秒后再试"
            )

        cmd_name, args = message.get_command_and_args(self.command_prefix)
        if cmd_name is None:
            return None, [], None, None

        logger.info(
            "[Dispatcher] Received slash command: %s args=%s user=%s",
            cmd_name,
            args,
            message.user_name,
        )

        command = self.get_command(cmd_name)
        if command is None:
            logger.info("[Dispatcher] Unsupported slash command treated as natural language: %s", cmd_name)
            return None, [], None, None

        if command.admin_only and not self.is_admin(message.user_id):
            return cmd_name, args, None, BotResponse.error_response("此命令需要管理员权限")

        error_msg = command.validate_args(args)
        if error_msg:
            return cmd_name, args, None, BotResponse.error_response(f"{error_msg}\n用法: `{command.usage}`")

        return cmd_name, args, command, None

    def _dispatch_sync(self, message: BotMessage) -> BotResponse:
        cmd_name, args, command, early_response = self._prepare_dispatch(message)
        if early_response is not None:
            return early_response

        if command is None:
            return self._execute_natural_language_sync(message)

        try:
            response = command.execute(message, args)
            logger.info("[Dispatcher] Command %s executed successfully", cmd_name)
            return response
        except Exception as exc:
            logger.error("[Dispatcher] Command %s failed: %s", cmd_name, exc)
            logger.exception(exc)
            return BotResponse.error_response(f"命令执行失败: {str(exc)[:100]}")

    async def dispatch_async(self, message: BotMessage) -> BotResponse:
        cmd_name, args, command, early_response = self._prepare_dispatch(message)
        if early_response is not None:
            return early_response

        if command is None:
            return await self._execute_natural_language_async(message)

        try:
            response = await command.execute_async(message, args)
            logger.info("[Dispatcher] Command %s executed successfully", cmd_name)
            return response
        except Exception as exc:
            logger.error("[Dispatcher] Command %s failed: %s", cmd_name, exc)
            logger.exception(exc)
            return BotResponse.error_response(f"命令执行失败: {str(exc)[:100]}")

    def _execute_natural_language_sync(self, message: BotMessage) -> BotResponse:
        text = (message.content or "").strip()
        if not text:
            return BotResponse.text_response("")
        logger.info("[Dispatcher] Forwarding raw text to agent: %s", text[:120])
        return execute_agent_text(message, text)

    async def _execute_natural_language_async(self, message: BotMessage) -> BotResponse:
        text = (message.content or "").strip()
        if not text:
            return BotResponse.text_response("")
        logger.info("[Dispatcher] Forwarding raw text to agent: %s", text[:120])
        return await execute_agent_text_async(message, text)

    def set_help_command_getter(self, getter: Callable) -> None:
        self._help_command_getter = getter


_dispatcher: Optional[CommandDispatcher] = None


def get_dispatcher() -> CommandDispatcher:
    """Return the global dispatcher instance."""
    global _dispatcher

    if _dispatcher is None:
        from src.config import get_config

        config = get_config()
        _dispatcher = CommandDispatcher(
            command_prefix=getattr(config, "bot_command_prefix", "/"),
            rate_limit_requests=getattr(config, "bot_rate_limit_requests", 10),
            rate_limit_window=getattr(config, "bot_rate_limit_window", 60),
            admin_users=getattr(config, "bot_admin_users", []),
        )

        from bot.commands import ALL_COMMANDS

        for command_class in ALL_COMMANDS:
            _dispatcher.register_class(command_class)

        logger.info("[Dispatcher] Initialized with %s registered commands", len(_dispatcher._commands))

    return _dispatcher


def reset_dispatcher() -> None:
    """Reset the global dispatcher instance. Intended for tests."""
    global _dispatcher
    _dispatcher = None
