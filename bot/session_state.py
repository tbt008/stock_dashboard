# -*- coding: utf-8 -*-
"""Conversation session helpers for bot-driven agent chats."""

from __future__ import annotations

import logging
import threading
import uuid
from typing import Dict, Tuple

from bot.models import BotMessage, ChatType

logger = logging.getLogger(__name__)

_lock = threading.RLock()
_active_sessions: Dict[str, str] = {}


def conversation_scope_id(message: BotMessage) -> str:
    """Return the stable conversation scope for the current bot message."""
    base_session_id = f"{message.platform}_{message.user_id}"
    if message.chat_type == ChatType.GROUP and message.chat_id:
        return f"{base_session_id}:{message.chat_id}:chat"
    return f"{base_session_id}:chat"


def resolve_default_session_id(message: BotMessage) -> str:
    """Prefer legacy private-chat session ids when old history already exists."""
    session_id = conversation_scope_id(message)
    if message.chat_type == ChatType.GROUP and message.chat_id:
        return session_id

    legacy_session_id = f"{message.platform}_{message.user_id}"

    try:
        from src.storage import get_db

        db = get_db()
        legacy_exists = db.conversation_session_exists(legacy_session_id)
        current_exists = db.conversation_session_exists(session_id)
        if legacy_exists and not current_exists:
            return legacy_session_id
    except Exception as exc:
        logger.debug("Failed to check legacy conversation compatibility: %s", exc)

    return session_id


def get_active_session_id(message: BotMessage) -> str:
    """Return the active session id for the current conversation."""
    scope_id = conversation_scope_id(message)
    with _lock:
        return _active_sessions.get(scope_id, resolve_default_session_id(message))


def start_new_session(message: BotMessage) -> str:
    """Rotate to a fresh session id for the current conversation."""
    scope_id = conversation_scope_id(message)
    session_id = f"{scope_id}:session:{uuid.uuid4().hex}"
    with _lock:
        _active_sessions[scope_id] = session_id
    return session_id


def clear_current_session(message: BotMessage) -> Tuple[str, int]:
    """Delete the current active session history and keep the session active."""
    session_id = get_active_session_id(message)

    try:
        from src.agent.conversation import conversation_manager

        conversation_manager.clear(session_id)
    except Exception as exc:
        logger.debug("Failed to clear in-memory conversation session %s: %s", session_id, exc)

    deleted = 0
    try:
        from src.storage import get_db

        deleted = int(get_db().delete_conversation_session(session_id) or 0)
    except Exception as exc:
        logger.warning("Failed to delete persisted conversation session %s: %s", session_id, exc)

    return session_id, deleted


def reset_session_state() -> None:
    """Reset in-memory session overrides. Intended for tests."""
    with _lock:
        _active_sessions.clear()
