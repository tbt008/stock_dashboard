# -*- coding: utf-8 -*-
"""
===================================
飞书 Stream 模式适配器
===================================

使用飞书官方 lark-oapi SDK 的 WebSocket 长连接模式接入机器人，
无需公网 IP 和 Webhook 配置。

优势：
- 不需要公网 IP 或域名
- 不需要配置 Webhook URL
- 通过 WebSocket 长连接接收消息
- 更简单的接入方式
- 内置自动重连和心跳保活

依赖：
pip install lark-oapi

飞书长连接文档：
https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/server-side-sdk/python--sdk/handle-events
"""

import json
import logging
import threading
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Optional, Callable
import time

logger = logging.getLogger(__name__)

# 尝试导入飞书 SDK
try:
    import lark_oapi as lark
    from lark_oapi import ws
    from lark_oapi.api.im.v1 import (
        P2ImMessageReceiveV1,
        ReplyMessageRequest,
        ReplyMessageRequestBody,
        CreateMessageRequest,
        CreateMessageRequestBody,
        UpdateMessageRequest,
        UpdateMessageRequestBody,
        PatchMessageRequest,
        PatchMessageRequestBody,
    )

    FEISHU_SDK_AVAILABLE = True
except ImportError:
    FEISHU_SDK_AVAILABLE = False
    logger.warning("[Feishu Stream] lark-oapi SDK 未安装，Stream 模式不可用")
    logger.warning("[Feishu Stream] 请运行: pip install lark-oapi")

from bot.models import BotMessage, BotResponse, ChatType
from bot.progress import attach_progress_callback
from src.formatters import format_feishu_markdown, chunk_content_by_max_bytes
from src.config import get_config


class FeishuReplyClient:
    """
    飞书消息回复客户端

    使用飞书 API 发送回复消息。
    """

    def __init__(self, app_id: str, app_secret: str):
        """
        Args:
            app_id: 飞书应用 ID
            app_secret: 飞书应用密钥
        """
        if not FEISHU_SDK_AVAILABLE:
            raise ImportError("lark-oapi SDK 未安装")

        self._client = lark.Client.builder() \
            .app_id(app_id) \
            .app_secret(app_secret) \
            .log_level(lark.LogLevel.WARNING) \
            .build()

        # 获取配置的最大字节数
        config = get_config()
        self._max_bytes = getattr(config, 'feishu_max_bytes', 20000)

    def _format_card_markdown(self, text: str) -> str:
        return format_feishu_markdown(text)

    def _truncate_card_markdown(self, formatted_text: str) -> str:
        if len(formatted_text.encode('utf-8')) <= self._max_bytes:
            return formatted_text

        suffix = "\n\n...(实时预览已截断，完整结果会在结束后发送)"
        reserve_bytes = len(suffix.encode('utf-8'))
        max_bytes = max(256, self._max_bytes - reserve_bytes)
        chunks = chunk_content_by_max_bytes(formatted_text, max_bytes, add_page_marker=False)
        if not chunks:
            return suffix.strip()
        return f"{chunks[0]}{suffix}"

    def _build_interactive_card_json(
        self,
        content: str,
        *,
        at_user: bool = False,
        user_id: Optional[str] = None,
    ) -> str:
        final_content = content
        if at_user and user_id:
            final_content = f"<at user_id=\"{user_id}\"></at> {content}"

        card_data = {
            "config": {"wide_screen_mode": True},
            "elements": [
                {
                    "tag": "div",
                    "text": {
                        "tag": "lark_md",
                        "content": final_content,
                    }
                }
            ]
        }
        return json.dumps(card_data, ensure_ascii=False)

    def can_render_interactive(
        self,
        text: str,
        *,
        at_user: bool = False,
        user_id: Optional[str] = None,
    ) -> bool:
        formatted_text = self._format_card_markdown(text)
        content_json = self._build_interactive_card_json(
            formatted_text,
            at_user=at_user,
            user_id=user_id,
        )
        return len(content_json.encode('utf-8')) <= self._max_bytes

    def _send_interactive_card(self, content: str, message_id: Optional[str] = None,
                               chat_id: Optional[str] = None,
                               receive_id_type: str = "chat_id",
                               at_user: bool = False, user_id: Optional[str] = None) -> bool:
        return bool(
            self.reply_interactive(
                text=content,
                message_id=message_id,
                chat_id=chat_id,
                receive_id_type=receive_id_type,
                at_user=at_user,
                user_id=user_id,
                truncate=True,
            )
        )

    def reply_interactive(
        self,
        *,
        text: str,
        message_id: Optional[str] = None,
        chat_id: Optional[str] = None,
        receive_id_type: str = "chat_id",
        at_user: bool = False,
        user_id: Optional[str] = None,
        truncate: bool = False,
    ) -> Optional[str]:
        """Send one interactive reply/chat message and return its message id."""
        try:
            formatted_text = self._format_card_markdown(text)
            if truncate:
                formatted_text = self._truncate_card_markdown(formatted_text)

            content_json = self._build_interactive_card_json(
                formatted_text,
                at_user=at_user,
                user_id=user_id,
            )

            if message_id:
                request = ReplyMessageRequest.builder() \
                    .message_id(message_id) \
                    .request_body(
                    ReplyMessageRequestBody.builder()
                    .content(content_json)
                    .msg_type("interactive")
                    .build()
                ) \
                    .build()
                response = self._client.im.v1.message.reply(request)
            else:
                request = CreateMessageRequest.builder() \
                    .receive_id_type(receive_id_type) \
                    .request_body(
                    CreateMessageRequestBody.builder()
                    .receive_id(chat_id)
                    .content(content_json)
                    .msg_type("interactive")
                    .build()
                ) \
                    .build()
                response = self._client.im.v1.message.create(request)

            if not response.success():
                logger.error(
                    "[Feishu Stream] 发送交互卡片失败: code=%s, msg=%s, log_id=%s",
                    response.code,
                    response.msg,
                    response.get_log_id(),
                )
                return None

            response_data = getattr(response, "data", None)
            reply_message_id = getattr(response_data, "message_id", None)
            logger.debug("[Feishu Stream] 发送交互卡片成功: %s", reply_message_id)
            return reply_message_id

        except Exception as e:
            logger.error(f"[Feishu Stream] 发送交互卡片异常: {e}")
            return None

    def update_interactive(
        self,
        message_id: str,
        text: str,
        *,
        at_user: bool = False,
        user_id: Optional[str] = None,
        truncate: bool = False,
    ) -> bool:
        """Update an existing interactive message in place."""
        try:
            formatted_text = self._format_card_markdown(text)
            if truncate:
                formatted_text = self._truncate_card_markdown(formatted_text)

            content_json = self._build_interactive_card_json(
                formatted_text,
                at_user=at_user,
                user_id=user_id,
            )

            update_request = UpdateMessageRequest.builder() \
                .message_id(message_id) \
                .request_body(
                UpdateMessageRequestBody.builder()
                .msg_type("interactive")
                .content(content_json)
                .build()
            ) \
                .build()
            response = self._client.im.v1.message.update(update_request)
            if response.success():
                return True

            logger.warning(
                "[Feishu Stream] 更新消息失败，尝试 patch: code=%s, msg=%s, log_id=%s",
                response.code,
                response.msg,
                response.get_log_id(),
            )
            patch_request = PatchMessageRequest.builder() \
                .message_id(message_id) \
                .request_body(
                PatchMessageRequestBody.builder()
                .content(content_json)
                .build()
            ) \
                .build()
            patch_response = self._client.im.v1.message.patch(patch_request)
            if not patch_response.success():
                logger.error(
                    "[Feishu Stream] patch 更新消息失败: code=%s, msg=%s, log_id=%s",
                    patch_response.code,
                    patch_response.msg,
                    patch_response.get_log_id(),
                )
                return False
            return True
        except Exception as e:
            logger.error(f"[Feishu Stream] 更新交互卡片异常: {e}")
            return False

    def reply_text(self, message_id: str, text: str, at_user: bool = False,
                   user_id: Optional[str] = None) -> bool:
        """
        回复文本消息（支持交互卡片和分段发送）

        Args:
            message_id: 原消息 ID
            text: 回复文本
            at_user: 是否 @用户
            user_id: 用户 open_id（at_user=True 时需要）

        Returns:
            是否发送成功
        """
        # 将文本转换为飞书 Markdown 格式
        formatted_text = format_feishu_markdown(text)

        # 检查是否需要分段发送
        content_bytes = len(formatted_text.encode('utf-8'))
        if content_bytes > self._max_bytes:
            logger.info(
                f"[Feishu Stream] 回复消息内容超长({content_bytes}字节)，将分批发送"
            )
            return self._send_to_chat_chunked(
                formatted_text,
                lambda chunk: self._send_interactive_card(
                    chunk,
                    message_id=message_id,
                    at_user=at_user,
                    user_id=user_id,
                ),
            )

        # 单条消息，使用交互卡片
        return self._send_interactive_card(
            formatted_text, message_id=message_id, at_user=at_user, user_id=user_id
        )

    def send_to_chat(self, chat_id: str, text: str,
                     receive_id_type: str = "chat_id") -> bool:
        """
        发送消息到指定会话（支持交互卡片和分段发送）

        Args:
            chat_id: 会话 ID
            text: 消息文本
            receive_id_type: 接收者 ID 类型，默认 chat_id

        Returns:
            是否发送成功
        """
        # 将文本转换为飞书 Markdown 格式
        formatted_text = format_feishu_markdown(text)

        # 检查是否需要分段发送
        content_bytes = len(formatted_text.encode('utf-8'))
        if content_bytes > self._max_bytes:
            logger.info(
                f"[Feishu Stream] 发送消息内容超长({content_bytes}字节)，将分批发送"
            )
            return self._send_to_chat_chunked(
                formatted_text,
                lambda chunk: self._send_interactive_card(
                    chunk,
                    chat_id=chat_id,
                    receive_id_type=receive_id_type,
                ),
            )

        # 单条消息，使用交互卡片
        return self._send_interactive_card(formatted_text, chat_id=chat_id, receive_id_type=receive_id_type)

    def _send_to_chat_chunked(self, content: str, send_func: Callable[[str], bool]) -> bool:
        """
        分批发送消息（支持交互卡片和分段发送）

        Args:
            content: 消息文本
            send_func: 发送单个分片的函数，返回是否发送成功

        Returns:
            是否全部发送成功
        """
        chunks = chunk_content_by_max_bytes(content, self._max_bytes, add_page_marker=True)
        success_count = 0
        for i, chunk in enumerate(chunks):
            if send_func(chunk):
                success_count += 1
            else:
                logger.error(f"[Feishu Stream] 发送消息失败: {chunk}")
            if i < len(chunks) - 1:
                time.sleep(1)
        return success_count == len(chunks)


class FeishuProgressSession:
    """Bridge agent progress events into one updatable Feishu reply card."""

    _ACK_DELAY_SECONDS = 0.35
    _MIN_UPDATE_INTERVAL_SECONDS = 0.9
    _MIN_TEXT_DELTA_CHARS = 48

    _TOOL_LABELS = {
        "get_realtime_quote": "实时行情",
        "get_daily_history": "K线数据",
        "analyze_trend": "技术分析",
        "get_chip_distribution": "筹码分布",
        "search_stock_news": "新闻检索",
        "search_comprehensive_intel": "综合情报",
        "get_market_indices": "市场概览",
        "get_sector_rankings": "板块分析",
        "get_analysis_context": "历史上下文",
        "get_stock_info": "基本信息",
        "analyze_pattern": "形态识别",
        "get_volume_analysis": "量能分析",
        "calculate_ma": "均线计算",
        "get_skill_backtest_summary": "技能回测",
        "get_strategy_backtest_summary": "策略回测",
        "get_stock_backtest_summary": "个股回测",
    }

    def __init__(self, reply_client: FeishuReplyClient, message: BotMessage):
        self._reply_client = reply_client
        self._source_message_id = message.message_id
        self._user_id = message.user_id
        self._reply_message_id: Optional[str] = None
        self._preview_text = ""
        self._status_line = "👀 已收到，正在分析..."
        self._last_render_at = 0.0
        self._last_rendered_preview_len = 0
        self._completed = False
        self._lock = threading.RLock()
        self._ack_timer = threading.Timer(self._ACK_DELAY_SECONDS, self._render)
        self._ack_timer.daemon = True
        self._ack_timer.start()

    @classmethod
    def _tool_label(cls, tool_name: str) -> str:
        return cls._TOOL_LABELS.get(tool_name or "", tool_name or "工具")

    def _cancel_ack_timer(self) -> None:
        if self._ack_timer is not None:
            self._ack_timer.cancel()

    def _build_progress_text(self) -> str:
        preview = self._preview_text.strip()
        if preview:
            return f"{self._status_line}\n\n{preview}"
        return f"{self._status_line}\n\n⏳ 处理中，结果会持续刷新在这里。"

    def _render(self, force: bool = False) -> None:
        with self._lock:
            if self._completed:
                return

            now = time.monotonic()
            preview_changed = (
                len(self._preview_text) - self._last_rendered_preview_len
            ) >= self._MIN_TEXT_DELTA_CHARS
            should_render = (
                force
                or self._reply_message_id is None
                or preview_changed
                or (now - self._last_render_at) >= self._MIN_UPDATE_INTERVAL_SECONDS
            )
            if not should_render:
                return

            text = self._build_progress_text()
            if self._reply_message_id is None:
                self._reply_message_id = self._reply_client.reply_interactive(
                    message_id=self._source_message_id,
                    text=text,
                    truncate=True,
                )
            else:
                self._reply_client.update_interactive(
                    self._reply_message_id,
                    text,
                    truncate=True,
                )
            self._last_render_at = now
            self._last_rendered_preview_len = len(self._preview_text)

    def handle_progress(self, event: dict) -> None:
        event_type = str(event.get("type") or "").strip()
        if not event_type:
            return

        with self._lock:
            if self._completed:
                return

            if event_type == "thinking":
                message = str(event.get("message") or "正在分析...").strip()
                self._status_line = f"🧠 {message}"
            elif event_type == "tool_start":
                label = self._tool_label(str(event.get("tool") or ""))
                self._status_line = f"🔧 正在执行：{label}"
            elif event_type == "tool_done":
                label = self._tool_label(str(event.get("tool") or ""))
                if bool(event.get("success")):
                    self._status_line = f"✅ 已完成：{label}"
                else:
                    self._status_line = f"⚠️ {label} 执行失败，正在继续尝试..."
            elif event_type == "generating":
                message = str(event.get("message") or "正在整理最终回答...").strip()
                self._status_line = f"✍️ {message}"
            elif event_type == "text_delta":
                delta = str(event.get("content") or "")
                if delta:
                    self._preview_text += delta
                    self._status_line = "✍️ 正在输出回答..."
            else:
                return

        self._render(force=event_type != "text_delta")

    def complete(self, response: BotResponse) -> bool:
        """Finalize the progress card. Returns True when it handled the reply."""
        self._cancel_ack_timer()
        if not response.text:
            return False

        with self._lock:
            self._completed = True
            reply_message_id = self._reply_message_id

        if not reply_message_id:
            return False

        final_text = response.text
        if self._reply_client.can_render_interactive(final_text):
            return self._reply_client.update_interactive(reply_message_id, final_text)

        summary = "✅ 分析完成，正文较长，下面继续分段发送完整结果。"
        self._reply_client.update_interactive(reply_message_id, summary, truncate=True)
        return self._reply_client.reply_text(
            message_id=self._source_message_id,
            text=final_text,
            at_user=response.at_user,
            user_id=self._user_id if response.at_user else None,
        )

    def complete_without_response(self) -> None:
        """Turn an already-sent placeholder into a lightweight guidance reply."""
        self._cancel_ack_timer()
        with self._lock:
            self._completed = True
            reply_message_id = self._reply_message_id

        if reply_message_id:
            self._reply_client.update_interactive(
                reply_message_id,
                "🤝 已收到。除了 `/new` 和 `/clear`，其他内容都会按自然语言原样交给 agent。",
                truncate=True,
            )

    def fail(self, error_text: str) -> bool:
        """Emit an error reply, reusing the placeholder when present."""
        self._cancel_ack_timer()
        with self._lock:
            self._completed = True
            reply_message_id = self._reply_message_id

        text = f"⚠️ 处理失败：{error_text}"
        if reply_message_id:
            return self._reply_client.update_interactive(reply_message_id, text, truncate=True)
        return self._reply_client.reply_text(
            message_id=self._source_message_id,
            text=text,
            at_user=True,
            user_id=self._user_id,
        )


class FeishuStreamHandler:
    """
    飞书 Stream 模式消息处理器

    将 SDK 的事件转换为统一的 BotMessage 格式，
    并调用命令分发器处理。
    """

    def __init__(
            self,
            on_message: Callable[[BotMessage], BotResponse],
            reply_client: FeishuReplyClient
    ):
        """
        Args:
            on_message: 消息处理回调函数，接收 BotMessage 返回 BotResponse
            reply_client: 飞书回复客户端
        """
        self._on_message = on_message
        self._reply_client = reply_client
        self._logger = logger
        # Different conversations can run in parallel, but one conversation
        # must stay FIFO so multi-turn chat and replies do not get reordered.
        self._executor = ThreadPoolExecutor(max_workers=8, thread_name_prefix="feishu-msg")
        self._pending_messages: dict[str, deque[BotMessage]] = {}
        self._active_conversations: set[str] = set()
        self._queue_lock = threading.Lock()
        self._shutdown = False

    def _conversation_key(self, bot_message: BotMessage) -> str:
        """Return the ordering key used for per-conversation FIFO processing."""
        if bot_message.chat_type == ChatType.PRIVATE:
            return bot_message.chat_id or bot_message.user_id or bot_message.message_id

        chat_id = bot_message.chat_id or "unknown-chat"
        user_id = bot_message.user_id or "unknown-user"
        return f"{chat_id}:{user_id}"

    def _enqueue_message(self, bot_message: BotMessage) -> None:
        """Queue a message and start a worker when its conversation is idle."""
        if self._shutdown:
            self._logger.debug("[Feishu Stream] Handler already stopped, dropping message")
            return

        conversation_key = self._conversation_key(bot_message)
        should_start_worker = False

        with self._queue_lock:
            self._pending_messages.setdefault(conversation_key, deque()).append(bot_message)
            if conversation_key not in self._active_conversations:
                self._active_conversations.add(conversation_key)
                should_start_worker = True

        if should_start_worker:
            try:
                self._executor.submit(self._drain_conversation, conversation_key)
            except RuntimeError as exc:
                with self._queue_lock:
                    self._active_conversations.discard(conversation_key)
                    self._pending_messages.pop(conversation_key, None)
                self._logger.error("[Feishu Stream] 无法启动消息处理线程: %s", exc)

    def _drain_conversation(self, conversation_key: str) -> None:
        """Drain one conversation queue in FIFO order."""
        while True:
            with self._queue_lock:
                queue = self._pending_messages.get(conversation_key)
                if not queue:
                    self._pending_messages.pop(conversation_key, None)
                    self._active_conversations.discard(conversation_key)
                    return
                bot_message = queue.popleft()

            self._process_message(bot_message)

    def _process_message(self, bot_message: BotMessage) -> None:
        """Execute command handling off the SDK callback thread."""
        progress_session: Optional[FeishuProgressSession] = None
        try:
            if (bot_message.content or "").strip():
                progress_session = FeishuProgressSession(self._reply_client, bot_message)
                attach_progress_callback(bot_message, progress_session.handle_progress)

            response = self._on_message(bot_message)

            if response and response.text:
                if progress_session and progress_session.complete(response):
                    return

                self._reply_client.reply_text(
                    message_id=bot_message.message_id,
                    text=response.text,
                    at_user=response.at_user,
                    user_id=bot_message.user_id if response.at_user else None,
                )
            elif progress_session:
                progress_session.complete_without_response()
        except Exception as e:
            if progress_session:
                progress_session.fail(str(e))
            self._logger.error(f"[Feishu Stream] 异步处理消息失败: {e}")
            self._logger.exception(e)
        finally:
            attach_progress_callback(bot_message, None)

    @staticmethod
    def _truncate_log_content(text: str, max_len: int = 200) -> str:
        """截断日志内容"""
        cleaned = text.replace("\n", " ").strip()
        if len(cleaned) > max_len:
            return f"{cleaned[:max_len]}..."
        return cleaned

    def _log_incoming_message(self, message: BotMessage) -> None:
        """记录收到的消息日志"""
        content = message.raw_content or message.content or ""
        summary = self._truncate_log_content(content)
        self._logger.info(
            "[Feishu Stream] Incoming message: msg_id=%s user_id=%s "
            "chat_id=%s chat_type=%s content=%s",
            message.message_id,
            message.user_id,
            message.chat_id,
            getattr(message.chat_type, "value", message.chat_type),
            summary,
        )

    def handle_message(self, event: 'P2ImMessageReceiveV1') -> None:
        """
        处理接收到的消息事件

        Args:
            event: 飞书消息接收事件
        """
        try:
            # 解析消息
            bot_message = self._parse_event_message(event)

            if bot_message is None:
                return

            self._log_incoming_message(bot_message)

            self._enqueue_message(bot_message)

        except Exception as e:
            self._logger.error(f"[Feishu Stream] 处理消息失败: {e}")
            self._logger.exception(e)

    def _parse_event_message(self, event: 'P2ImMessageReceiveV1') -> Optional[BotMessage]:
        """
        解析飞书事件消息为统一格式

        Args:
            event: P2ImMessageReceiveV1 事件对象
        """
        try:
            event_data = event.event
            if event_data is None:
                return None

            message_data = event_data.message
            sender_data = event_data.sender

            if message_data is None:
                return None

            # 只处理文本消息
            message_type = message_data.message_type or ""
            if message_type != "text":
                self._logger.debug(f"[Feishu Stream] 忽略非文本消息: {message_type}")
                return None

            # 解析消息内容
            content_str = message_data.content or "{}"
            try:
                content_json = json.loads(content_str)
                raw_content = content_json.get("text", "")
            except json.JSONDecodeError:
                raw_content = content_str

            # 提取命令（去除 @机器人）
            content = self._extract_command(raw_content, message_data.mentions)
            mentioned = "@" in raw_content or bool(message_data.mentions)

            # 获取发送者信息
            user_id = ""
            if sender_data and sender_data.sender_id:
                user_id = sender_data.sender_id.open_id or sender_data.sender_id.user_id or ""

            # 获取会话类型
            chat_type_str = message_data.chat_type or ""
            if chat_type_str == "group":
                chat_type = ChatType.GROUP
            elif chat_type_str == "p2p":
                chat_type = ChatType.PRIVATE
            else:
                chat_type = ChatType.UNKNOWN

            # 创建时间
            create_time = message_data.create_time
            try:
                if create_time:
                    timestamp = datetime.fromtimestamp(int(create_time) / 1000)
                else:
                    timestamp = datetime.now()
            except (ValueError, TypeError):
                timestamp = datetime.now()

            # 构建原始数据
            raw_data = {
                "header": {
                    "event_id": event.header.event_id if event.header else "",
                    "event_type": event.header.event_type if event.header else "",
                    "create_time": event.header.create_time if event.header else "",
                    "token": event.header.token if event.header else "",
                    "app_id": event.header.app_id if event.header else "",
                },
                "event": {
                    "message_id": message_data.message_id,
                    "chat_id": message_data.chat_id,
                    "chat_type": message_data.chat_type,
                    "content": message_data.content,
                }
            }

            return BotMessage(
                platform="feishu",
                message_id=message_data.message_id or "",
                user_id=user_id,
                user_name=user_id,  # 飞书不直接返回用户名
                chat_id=message_data.chat_id or "",
                chat_type=chat_type,
                content=content,
                raw_content=raw_content,
                mentioned=mentioned,
                mentions=[m.key or "" for m in (message_data.mentions or [])],
                timestamp=timestamp,
                raw_data=raw_data,
            )

        except Exception as e:
            self._logger.error(f"[Feishu Stream] 解析消息失败: {e}")
            return None

    def _extract_command(self, text: str, mentions: list) -> str:
        """
        提取命令内容（去除 @机器人）

        飞书的 @用户 格式是：@_user_1, @_user_2 等

        Args:
            text: 原始消息文本
            mentions: @提及列表
        """
        import re

        # 方式1: 通过 mentions 列表移除（精确匹配）
        for mention in (mentions or []):
            key = getattr(mention, 'key', '') or ''
            if key:
                text = text.replace(key, '')

        # 方式2: 正则兜底，移除飞书 @用户 格式（@_user_N）
        # 当 mentions 为空或未正确传递时生效
        text = re.sub(r'@_user_\d+\s*', '', text)

        # 清理多余空格
        return ' '.join(text.split())

    def shutdown(self, wait: bool = False) -> None:
        """Stop accepting new messages and tear down worker threads."""
        self._shutdown = True
        with self._queue_lock:
            self._pending_messages.clear()
            self._active_conversations.clear()
        self._executor.shutdown(wait=wait)


class FeishuStreamClient:
    """
    飞书 Stream 模式客户端

    封装 lark-oapi SDK 的 WebSocket 客户端，提供简单的启动接口。

    使用方式：
        client = FeishuStreamClient()
        client.start()  # 阻塞运行

        # 或者在后台运行
        client.start_background()
    """

    def __init__(
            self,
            app_id: Optional[str] = None,
            app_secret: Optional[str] = None
    ):
        """
        Args:
            app_id: 应用 ID（不传则从配置读取）
            app_secret: 应用密钥（不传则从配置读取）
        """
        if not FEISHU_SDK_AVAILABLE:
            raise ImportError(
                "lark-oapi SDK 未安装。\n"
                "请运行: pip install lark-oapi"
            )

        from src.config import get_config
        config = get_config()

        self._app_id = app_id or getattr(config, 'feishu_app_id', None)
        self._app_secret = app_secret or getattr(config, 'feishu_app_secret', None)

        if not self._app_id or not self._app_secret:
            raise ValueError(
                "飞书 Stream 模式需要配置 FEISHU_APP_ID 和 FEISHU_APP_SECRET"
            )

        self._ws_client: Optional[ws.Client] = None
        self._reply_client: Optional[FeishuReplyClient] = None
        self._message_handler: Optional[FeishuStreamHandler] = None
        self._background_thread: Optional[threading.Thread] = None
        self._running = False

    def _create_message_handler(self) -> Callable[[BotMessage], BotResponse]:
        """创建消息处理函数"""

        def handle_message(message: BotMessage) -> BotResponse:
            from bot.dispatcher import get_dispatcher
            dispatcher = get_dispatcher()
            return dispatcher.dispatch(message)

        return handle_message

    def _create_event_handler(self) -> 'lark.EventDispatcherHandler':
        """创建事件分发处理器"""
        # 创建回复客户端
        self._reply_client = FeishuReplyClient(self._app_id, self._app_secret)

        # 创建消息处理器
        handler = FeishuStreamHandler(
            self._create_message_handler(),
            self._reply_client
        )
        self._message_handler = handler

        # 创建并注册事件处理器
        # 注意：encrypt_key 和 verification_token 在长连接模式下不是必需的
        # 但 SDK 要求传入（可以为空字符串）
        from src.config import get_config
        config = get_config()

        encrypt_key = getattr(config, 'feishu_encrypt_key', '') or ''
        verification_token = getattr(config, 'feishu_verification_token', '') or ''

        event_handler = lark.EventDispatcherHandler.builder(
            encrypt_key=encrypt_key,
            verification_token=verification_token,
            level=lark.LogLevel.WARNING
        ).register_p2_im_message_receive_v1(
            handler.handle_message
        ).build()

        return event_handler

    def start(self) -> None:
        """
        启动 Stream 客户端（阻塞）

        此方法会阻塞当前线程，直到客户端停止。
        """
        logger.info("[Feishu Stream] 正在启动...")

        # 创建事件处理器
        event_handler = self._create_event_handler()

        # 创建 WebSocket 客户端
        self._ws_client = ws.Client(
            app_id=self._app_id,
            app_secret=self._app_secret,
            event_handler=event_handler,
            log_level=lark.LogLevel.WARNING,
            auto_reconnect=True
        )

        self._running = True
        logger.info("[Feishu Stream] 客户端已启动，等待消息...")

        # 启动（阻塞）
        self._ws_client.start()

    def start_background(self) -> None:
        """
        在后台线程启动 Stream 客户端（非阻塞）

        适用于与其他服务（如 WebUI）同时运行的场景。
        """
        if self._background_thread and self._background_thread.is_alive():
            logger.warning("[Feishu Stream] 客户端已在运行")
            return

        self._running = True
        self._background_thread = threading.Thread(
            target=self._run_in_background,
            daemon=True,
            name="FeishuStreamClient"
        )
        self._background_thread.start()
        logger.info("[Feishu Stream] 后台客户端已启动")

    def _run_in_background(self) -> None:
        """后台运行（处理异常和重连）"""
        import time

        while self._running:
            try:
                self.start()
            except Exception as e:
                logger.error(f"[Feishu Stream] 运行异常: {e}")
                if self._running:
                    logger.info("[Feishu Stream] 5 秒后重连...")
                    time.sleep(5)

    def stop(self) -> None:
        """停止客户端"""
        self._running = False
        if self._message_handler is not None:
            self._message_handler.shutdown(wait=False)
        logger.info("[Feishu Stream] 客户端已停止")

    @property
    def is_running(self) -> bool:
        """是否正在运行"""
        return self._running


# 全局客户端实例
_stream_client: Optional[FeishuStreamClient] = None


def get_feishu_stream_client() -> Optional[FeishuStreamClient]:
    """获取全局 Stream 客户端实例"""
    global _stream_client

    if _stream_client is None and FEISHU_SDK_AVAILABLE:
        try:
            _stream_client = FeishuStreamClient()
        except (ImportError, ValueError) as e:
            logger.warning(f"[Feishu Stream] 无法创建客户端: {e}")
            return None

    return _stream_client


def start_feishu_stream_background() -> bool:
    """
    在后台启动飞书 Stream 客户端

    Returns:
        是否成功启动
    """
    client = get_feishu_stream_client()
    if client:
        client.start_background()
        return True
    return False
