from __future__ import annotations

from typing import Any, Callable, Optional

from bot.models import BotMessage

_PROGRESS_CALLBACK_KEY = "_dsa_progress_callback"


def attach_progress_callback(
    message: BotMessage,
    callback: Optional[Callable[[dict[str, Any]], None]],
) -> None:
    """Attach a best-effort progress callback to one bot message."""
    if callback is None:
        message.raw_data.pop(_PROGRESS_CALLBACK_KEY, None)
        return
    message.raw_data[_PROGRESS_CALLBACK_KEY] = callback


def get_progress_callback(
    message: BotMessage,
) -> Optional[Callable[[dict[str, Any]], None]]:
    """Return the per-message progress callback when available."""
    callback = message.raw_data.get(_PROGRESS_CALLBACK_KEY)
    if callable(callback):
        return callback
    return None
