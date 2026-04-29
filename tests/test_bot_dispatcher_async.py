# -*- coding: utf-8 -*-
"""Tests for the simplified bot dispatcher behavior."""

import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

try:
    import litellm  # noqa: F401
except ModuleNotFoundError:
    from tests.litellm_stub import ensure_litellm_stub

    ensure_litellm_stub()

from bot.commands.base import BotCommand
from bot.commands.clear import ClearCommand
from bot.commands.new import NewCommand
from bot.dispatcher import CommandDispatcher, get_dispatcher, reset_dispatcher
from bot.models import BotMessage, BotResponse, ChatType
from bot.session_state import (
    clear_current_session,
    get_active_session_id,
    reset_session_state,
    start_new_session,
)
from src.agent.llm_adapter import LLMResponse
from src.agent.runner import run_agent_loop


class DummyCommand(BotCommand):
    @property
    def name(self) -> str:
        return "dummy"

    @property
    def aliases(self):
        return []

    @property
    def description(self) -> str:
        return "dummy command"

    @property
    def usage(self) -> str:
        return "/dummy"

    def execute(self, message: BotMessage, args: list[str]) -> BotResponse:
        return BotResponse.text_response("dummy-ok")


def _make_message(
    content: str,
    *,
    mentioned: bool = False,
    chat_type: ChatType = ChatType.PRIVATE,
    chat_id: str = "c1",
) -> BotMessage:
    return BotMessage(
        platform="feishu",
        message_id="m1",
        user_id="u1",
        user_name="tester",
        chat_id=chat_id,
        chat_type=chat_type,
        content=content,
        raw_content=content,
        mentioned=mentioned,
        timestamp=datetime.now(),
    )


class TestBotCommandAsync(unittest.IsolatedAsyncioTestCase):
    async def test_execute_async_uses_to_thread(self):
        cmd = DummyCommand()
        message = _make_message("/dummy")

        with patch(
            "bot.commands.base.asyncio.to_thread",
            new=AsyncMock(return_value=BotResponse.text_response("ok")),
        ) as to_thread:
            result = await cmd.execute_async(message, [])

        self.assertEqual(result.text, "ok")
        to_thread.assert_awaited_once()


class TestCommandDispatcherAsync(unittest.IsolatedAsyncioTestCase):
    def tearDown(self):
        reset_session_state()
        reset_dispatcher()

    async def test_dispatch_async_awaits_command_execute_async(self):
        dispatcher = CommandDispatcher()
        command = DummyCommand()
        command.execute_async = AsyncMock(return_value=BotResponse.text_response("async-ok"))
        dispatcher.register(command)

        result = await dispatcher.dispatch_async(_make_message("/dummy"))

        self.assertEqual(result.text, "async-ok")
        command.execute_async.assert_awaited_once()

    async def test_plain_text_is_forwarded_to_agent_unchanged(self):
        dispatcher = CommandDispatcher()
        text = "下周一最值得盯的 3 个 A 股方向 + 买点条件"

        with patch(
            "bot.dispatcher.execute_agent_text_async",
            new=AsyncMock(return_value=BotResponse.text_response("agent-ok")),
        ) as execute_agent:
            result = await dispatcher.dispatch_async(_make_message(text))

        self.assertEqual(result.text, "agent-ok")
        execute_agent.assert_awaited_once()
        forwarded_message, forwarded_text = execute_agent.await_args.args
        self.assertEqual(forwarded_message.content, text)
        self.assertEqual(forwarded_text, text)

    async def test_unknown_slash_command_is_forwarded_to_agent_unchanged(self):
        dispatcher = CommandDispatcher()
        text = "/ask 600519 缠论"

        with patch(
            "bot.dispatcher.execute_agent_text_async",
            new=AsyncMock(return_value=BotResponse.text_response("agent-ok")),
        ) as execute_agent:
            result = await dispatcher.dispatch_async(_make_message(text))

        self.assertEqual(result.text, "agent-ok")
        execute_agent.assert_awaited_once()
        _, forwarded_text = execute_agent.await_args.args
        self.assertEqual(forwarded_text, text)

    async def test_new_command_starts_fresh_session(self):
        dispatcher = CommandDispatcher()
        dispatcher.register(NewCommand())
        message = _make_message("/new")

        original_session_id = get_active_session_id(message)

        with patch(
            "bot.dispatcher.execute_agent_text_async",
            new=AsyncMock(return_value=BotResponse.text_response("agent-ok")),
        ) as execute_agent:
            response = await dispatcher.dispatch_async(message)

        self.assertIn("新会话", response.text)
        self.assertNotEqual(get_active_session_id(message), original_session_id)
        execute_agent.assert_not_awaited()

    async def test_clear_command_does_not_forward_to_agent(self):
        dispatcher = CommandDispatcher()
        dispatcher.register(ClearCommand())

        with patch(
            "bot.commands.clear.clear_current_session",
            return_value=("feishu_u1:chat", 2),
        ) as clear_session:
            with patch(
                "bot.dispatcher.execute_agent_text_async",
                new=AsyncMock(return_value=BotResponse.text_response("agent-ok")),
            ) as execute_agent:
                response = await dispatcher.dispatch_async(_make_message("/clear"))

        self.assertIn("清空当前上下文", response.text)
        clear_session.assert_called_once()
        execute_agent.assert_not_awaited()

    def test_get_dispatcher_registers_only_new_and_clear(self):
        dispatcher = get_dispatcher()

        self.assertEqual(sorted(dispatcher._commands.keys()), ["clear", "new"])


class TestCommandDispatcherSyncCompatibility(unittest.TestCase):
    def tearDown(self):
        reset_session_state()
        reset_dispatcher()

    def test_bot_message_plain_chinese_text_is_not_command(self):
        cmd, args = _make_message("问股 600519 缠论").get_command_and_args("/")

        self.assertIsNone(cmd)
        self.assertEqual(args, [])

    def test_dispatch_sync_wrapper_still_works(self):
        dispatcher = CommandDispatcher()
        dispatcher.register(DummyCommand())

        result = dispatcher.dispatch(_make_message("/dummy"))

        self.assertEqual(result.text, "dummy-ok")

    def test_dispatch_sync_path_does_not_require_execute_async(self):
        dispatcher = CommandDispatcher()

        class SyncOnlyCommand(DummyCommand):
            async def execute_async(self, message, args):  # pragma: no cover
                raise AssertionError("sync dispatch should call execute() directly")

        dispatcher.register(SyncOnlyCommand())

        result = dispatcher.dispatch(_make_message("/dummy"))

        self.assertEqual(result.text, "dummy-ok")

    def test_plain_text_is_forwarded_to_agent_unchanged(self):
        dispatcher = CommandDispatcher()
        text = "下周一最值得盯的 3 个 A 股方向 + 买点条件"

        with patch(
            "bot.dispatcher.execute_agent_text",
            return_value=BotResponse.text_response("agent-ok"),
        ) as execute_agent:
            result = dispatcher.dispatch(_make_message(text))

        self.assertEqual(result.text, "agent-ok")
        execute_agent.assert_called_once()
        _, forwarded_text = execute_agent.call_args.args
        self.assertEqual(forwarded_text, text)

    def test_unknown_slash_command_is_forwarded_to_agent_unchanged(self):
        dispatcher = CommandDispatcher()
        text = "/chat 你好"

        with patch(
            "bot.dispatcher.execute_agent_text",
            return_value=BotResponse.text_response("agent-ok"),
        ) as execute_agent:
            result = dispatcher.dispatch(_make_message(text))

        self.assertEqual(result.text, "agent-ok")
        execute_agent.assert_called_once()
        _, forwarded_text = execute_agent.call_args.args
        self.assertEqual(forwarded_text, text)


class TestSessionState(unittest.TestCase):
    def tearDown(self):
        reset_session_state()

    def test_new_session_rotates_active_session_id(self):
        message = _make_message("你好")
        default_session_id = get_active_session_id(message)

        new_session_id = start_new_session(message)

        self.assertNotEqual(new_session_id, default_session_id)
        self.assertEqual(get_active_session_id(message), new_session_id)

    def test_clear_current_session_deletes_active_session(self):
        message = _make_message("你好")
        new_session_id = start_new_session(message)
        db = MagicMock()
        db.delete_conversation_session.return_value = 3

        with patch("src.storage.get_db", return_value=db):
            with patch("src.agent.conversation.conversation_manager.clear") as clear_memory:
                cleared_session_id, deleted = clear_current_session(message)

        self.assertEqual(cleared_session_id, new_session_id)
        self.assertEqual(deleted, 3)
        clear_memory.assert_called_once_with(new_session_id)
        db.delete_conversation_session.assert_called_once_with(new_session_id)


class TestHandleWebhookAsync(unittest.IsolatedAsyncioTestCase):
    async def test_handle_webhook_async_dispatches_via_async(self):
        from bot.handler import handle_webhook_async

        fake_platform = MagicMock()
        fake_message = _make_message("/dummy")
        fake_platform.handle_webhook.return_value = (fake_message, None)
        fake_platform.format_response.return_value = MagicMock(text="ok-response")

        fake_config = MagicMock()
        fake_config.bot_enabled = True

        with patch("src.config.get_config", return_value=fake_config), \
             patch("bot.handler.get_platform", return_value=fake_platform), \
             patch("bot.handler.get_dispatcher") as mock_get_disp:
            mock_dispatcher = MagicMock()
            mock_dispatcher.dispatch_async = AsyncMock(return_value=BotResponse.text_response("async-resp"))
            mock_get_disp.return_value = mock_dispatcher

            await handle_webhook_async("feishu", {}, b"{}")

        mock_dispatcher.dispatch_async.assert_awaited_once()

    async def test_handle_webhook_async_returns_success_when_bot_disabled(self):
        from bot.handler import handle_webhook_async

        fake_config = MagicMock()
        fake_config.bot_enabled = False

        with patch("src.config.get_config", return_value=fake_config):
            result = await handle_webhook_async("feishu", {}, b"{}")

        self.assertEqual(result.status_code, 200)


class TestChatCommandCompatibility(unittest.TestCase):
    def tearDown(self):
        reset_session_state()

    def test_chat_command_reuses_legacy_session_id_when_history_exists(self):
        from bot.commands.chat import ChatCommand

        command = ChatCommand()
        executor = MagicMock()
        executor.chat.return_value = SimpleNamespace(success=True, content="ok", error=None)
        db = MagicMock()
        db.conversation_session_exists.side_effect = lambda session_id: session_id == "feishu_u1"
        config = SimpleNamespace(is_agent_available=lambda: True)

        with patch("bot.agent_chat.get_config", return_value=config), \
             patch("src.storage.get_db", return_value=db), \
             patch("src.agent.factory.build_agent_executor", return_value=executor):
            response = command.execute(_make_message("/chat hello"), ["hello"])

        self.assertEqual(response.text, "ok")
        self.assertEqual(executor.chat.call_args.kwargs["session_id"], "feishu_u1")

    def test_chat_command_scopes_group_session_by_chat_id(self):
        from bot.commands.chat import ChatCommand

        command = ChatCommand()
        executor = MagicMock()
        executor.chat.return_value = SimpleNamespace(success=True, content="ok", error=None)
        db = MagicMock()
        db.conversation_session_exists.side_effect = lambda session_id: session_id == "feishu_u1"
        config = SimpleNamespace(is_agent_available=lambda: True)
        message = _make_message("/chat hello", chat_type=ChatType.GROUP, chat_id="group-1")

        with patch("bot.agent_chat.get_config", return_value=config), \
             patch("src.storage.get_db", return_value=db), \
             patch("src.agent.factory.build_agent_executor", return_value=executor):
            response = command.execute(message, ["hello"])

        self.assertEqual(response.text, "ok")
        self.assertEqual(executor.chat.call_args.kwargs["session_id"], "feishu_u1:group-1:chat")

    def test_chat_command_uses_fallback_error_when_executor_error_is_none(self):
        from bot.commands.chat import ChatCommand

        command = ChatCommand()
        executor = MagicMock()
        executor.chat.return_value = SimpleNamespace(success=False, content="", error=None)
        config = SimpleNamespace(is_agent_available=lambda: True)

        with patch("bot.agent_chat.get_config", return_value=config), \
             patch("src.agent.factory.build_agent_executor", return_value=executor):
            response = command.execute(_make_message("/chat hello"), ["hello"])

        self.assertEqual(response.text, "⚠️ 对话失败: 模型返回空响应，请稍后重试。")


class TestAgentRunnerEmptyFinalResponse(unittest.TestCase):
    def test_run_agent_loop_sets_readable_error_on_empty_final_response(self):
        llm_adapter = MagicMock()
        llm_adapter.call_with_tools.return_value = LLMResponse(
            content=None,
            tool_calls=[],
            provider="openai",
            usage={"total_tokens": 1},
            model="openai/gpt-5.4",
        )

        result = run_agent_loop(
            llm_adapter=llm_adapter,
            tool_registry=MagicMock(),
            messages=[{"role": "user", "content": "你好"}],
            max_steps=1,
        )

        self.assertFalse(result.success)
        self.assertEqual(result.error, "模型返回了空响应，请稍后重试。")


class TestDispatcherBaseException(unittest.TestCase):
    def test_error_holder_accepts_base_exception(self):
        import inspect
        from bot.dispatcher import CommandDispatcher

        source = inspect.getsource(CommandDispatcher.dispatch)
        self.assertIn("BaseException", source)
        self.assertNotIn("except Exception", source)


if __name__ == "__main__":
    unittest.main()
