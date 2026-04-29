import pytest

from bot.models import BotMessage, BotResponse, ChatType
from bot.platforms.feishu_stream import FeishuProgressSession, FeishuReplyClient


class DummyFeishuReplyClient(FeishuReplyClient):
    def __init__(self, max_bytes: int = 1000):
        # Bypass parent init to avoid SDK dependency
        self._max_bytes = max_bytes
        self.calls = []

    def _send_interactive_card(
        self,
        content: str,
        message_id: str | None = None,
        chat_id: str | None = None,
        receive_id_type: str = "chat_id",
        at_user: bool = False,
        user_id: str | None = None,
    ) -> bool:
        self.calls.append(
            {
                "content": content,
                "message_id": message_id,
                "chat_id": chat_id,
                "receive_id_type": receive_id_type,
                "at_user": at_user,
                "user_id": user_id,
            }
        )
        return True


@pytest.fixture(autouse=True)
def patch_format_feishu_markdown(monkeypatch):
    # Keep formatting simple so byte length is predictable
    import bot.platforms.feishu_stream as feishu_stream

    monkeypatch.setattr(
        feishu_stream,
        "format_feishu_markdown",
        lambda text: text,
    )
    yield


def test_reply_text_chunked_keeps_reply_and_at_user(monkeypatch):
    client = DummyFeishuReplyClient(max_bytes=1000)

    message_id = "msg_123"
    user_id = "user_456"
    text = "A" * 3000  # longer than max_bytes so it will be chunked

    result = client.reply_text(message_id=message_id, text=text, at_user=True, user_id=user_id)

    assert result is True
    # Should produce multiple chunks
    assert len(client.calls) >= 2

    for call in client.calls:
        assert call["message_id"] == message_id
        assert call["chat_id"] is None
        assert call["at_user"] is True
        assert call["user_id"] == user_id


def test_send_to_chat_chunked_uses_chat_id(monkeypatch):
    client = DummyFeishuReplyClient(max_bytes=1000)

    chat_id = "chat_123"
    text = "B" * 3000  # longer than max_bytes so it will be chunked

    result = client.send_to_chat(chat_id=chat_id, text=text, receive_id_type="chat_id")

    assert result is True
    assert len(client.calls) >= 2

    for call in client.calls:
        assert call["message_id"] is None
        assert call["chat_id"] == chat_id
        assert call["receive_id_type"] == "chat_id"
        assert call["at_user"] is False
        assert call["user_id"] is None


class DummyProgressReplyClient:
    def __init__(self):
        self.reply_calls = []
        self.update_calls = []
        self.final_reply_calls = []

    def reply_interactive(self, **kwargs):
        self.reply_calls.append(kwargs)
        return "reply_msg_1"

    def update_interactive(self, message_id, text, **kwargs):
        self.update_calls.append(
            {
                "message_id": message_id,
                "text": text,
                **kwargs,
            }
        )
        return True

    def can_render_interactive(self, text, **kwargs):
        return len(text.encode("utf-8")) < 200

    def reply_text(self, message_id, text, at_user=False, user_id=None):
        self.final_reply_calls.append(
            {
                "message_id": message_id,
                "text": text,
                "at_user": at_user,
                "user_id": user_id,
            }
        )
        return True


def _make_progress_message() -> BotMessage:
    return BotMessage(
        platform="feishu",
        message_id="source_msg_1",
        user_id="user_1",
        user_name="tester",
        chat_id="chat_1",
        chat_type=ChatType.PRIVATE,
        content="hello",
        raw_content="hello",
    )


def test_progress_session_replies_then_updates(monkeypatch):
    monkeypatch.setattr(FeishuProgressSession, "_ACK_DELAY_SECONDS", 60.0)
    monkeypatch.setattr(FeishuProgressSession, "_MIN_UPDATE_INTERVAL_SECONDS", 0.0)

    client = DummyProgressReplyClient()
    session = FeishuProgressSession(client, _make_progress_message())
    try:
        session.handle_progress({"type": "thinking", "message": "正在制定分析路径..."})
        session.handle_progress({"type": "tool_start", "tool": "search_stock_news"})
        session.handle_progress({"type": "text_delta", "content": "第一段增量输出"})
        session.complete(BotResponse.text_response("最终结果"))

        assert client.reply_calls
        assert client.reply_calls[0]["text"].startswith("🧠")
        assert client.update_calls
        assert any("新闻检索" in call["text"] for call in client.update_calls)
        assert client.update_calls[-1]["text"] == "最终结果"
    finally:
        session._cancel_ack_timer()


def test_progress_session_falls_back_to_followup_for_long_final_text(monkeypatch):
    monkeypatch.setattr(FeishuProgressSession, "_ACK_DELAY_SECONDS", 60.0)
    monkeypatch.setattr(FeishuProgressSession, "_MIN_UPDATE_INTERVAL_SECONDS", 0.0)

    client = DummyProgressReplyClient()
    session = FeishuProgressSession(client, _make_progress_message())
    try:
        session.handle_progress({"type": "thinking", "message": "正在分析..."})
        session.complete(BotResponse.text_response("A" * 500))

        assert client.update_calls[-1]["text"].startswith("✅ 分析完成")
        assert client.final_reply_calls
        assert client.final_reply_calls[-1]["message_id"] == "source_msg_1"
    finally:
        session._cancel_ack_timer()


def test_progress_session_guidance_only_mentions_new_and_clear(monkeypatch):
    monkeypatch.setattr(FeishuProgressSession, "_ACK_DELAY_SECONDS", 60.0)
    monkeypatch.setattr(FeishuProgressSession, "_MIN_UPDATE_INTERVAL_SECONDS", 0.0)

    client = DummyProgressReplyClient()
    session = FeishuProgressSession(client, _make_progress_message())
    try:
        session.handle_progress({"type": "thinking", "message": "正在分析..."})
        session.complete_without_response()

        assert client.update_calls
        guidance_text = client.update_calls[-1]["text"]
        assert "/new" in guidance_text
        assert "/clear" in guidance_text
        assert "/ask" not in guidance_text
        assert "/chat" not in guidance_text
    finally:
        session._cancel_ack_timer()
