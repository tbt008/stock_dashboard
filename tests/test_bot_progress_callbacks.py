# -*- coding: utf-8 -*-
"""Tests for bot command progress callback wiring."""

from types import SimpleNamespace
from unittest.mock import patch

from bot.commands.ask import AskCommand
from bot.commands.chat import ChatCommand
from bot.progress import attach_progress_callback
from bot.models import BotMessage, ChatType


def _message(content: str) -> BotMessage:
    return BotMessage(
        platform="feishu",
        message_id="msg-1",
        user_id="user-1",
        user_name="tester",
        chat_id="chat-1",
        chat_type=ChatType.PRIVATE,
        content=content,
        raw_content=content,
    )


def test_chat_command_passes_progress_callback():
    progress_events = []
    message = _message("/chat 你好")
    def progress_callback(event):
        progress_events.append(event)

    attach_progress_callback(message, progress_callback)

    captured = {}

    class FakeExecutor:
        def chat(self, *, message, session_id, progress_callback=None, context=None):
            captured["message"] = message
            captured["session_id"] = session_id
            captured["progress_callback"] = progress_callback
            return SimpleNamespace(success=True, content="ok")

    config = SimpleNamespace(agent_mode=True)
    with patch("bot.agent_chat.get_config", return_value=config):
        with patch("src.agent.factory.build_agent_executor", return_value=FakeExecutor()):
            response = ChatCommand().execute(message, ["你好"])

    assert response.text == "ok"
    assert captured["progress_callback"] is progress_callback


def test_ask_single_passes_progress_callback():
    progress_events = []
    message = _message("/ask 600519")
    def progress_callback(event):
        progress_events.append(event)

    attach_progress_callback(message, progress_callback)

    captured = {}

    class FakeExecutor:
        def chat(self, *, message, session_id, progress_callback=None, context=None):
            captured["message"] = message
            captured["session_id"] = session_id
            captured["progress_callback"] = progress_callback
            captured["context"] = context
            return SimpleNamespace(success=True, content="分析完成")

    config = SimpleNamespace(agent_mode=True)
    with patch("bot.commands.ask.get_config", return_value=config):
        with patch("src.agent.factory.build_agent_executor", return_value=FakeExecutor()):
            response = AskCommand().execute(message, ["600519"])

    assert "分析完成" in response.text
    assert captured["progress_callback"] is progress_callback
    assert captured["context"]["stock_code"] == "600519"
