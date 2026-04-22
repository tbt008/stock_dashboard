"""Configuration file manager with atomic read/write behavior."""

from __future__ import annotations

import errno
import hashlib
import logging
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Set, Tuple

from src.core.config_storage import (
    read_persisted_config_map,
    resolve_config_path,
    serialize_config_map,
)

_FALLBACK_REWRITE_ERRNOS = {errno.EBUSY, errno.EXDEV}

logger = logging.getLogger(__name__)


class ConfigManager:
    """Manage persisted config read/write operations with optimistic versioning."""

    def __init__(self, env_path: Optional[Path] = None):
        self._config_path = (env_path or self._resolve_env_path()).resolve()
        self._lock = threading.RLock()

    @property
    def env_path(self) -> Path:
        """Backward-compatible alias for the active config path."""
        return self._config_path

    @property
    def config_path(self) -> Path:
        """Return the active persisted config path."""
        return self._config_path

    def read_config_map(self) -> Dict[str, str]:
        """Read key-value mapping from the persisted config file."""
        return read_persisted_config_map(self._config_path)

    def get_config_version(self) -> str:
        """Return deterministic version string based on file state."""
        if not self._config_path.exists():
            return "missing:0"

        content = self._config_path.read_bytes()
        file_stat = self._config_path.stat()
        content_hash = hashlib.sha256(content).hexdigest()
        return f"{file_stat.st_mtime_ns}:{content_hash}"

    def get_updated_at(self) -> Optional[str]:
        """Return config file last update time in ISO8601 format."""
        if not self._config_path.exists():
            return None

        file_stat = self._config_path.stat()
        updated_at = datetime.fromtimestamp(file_stat.st_mtime, tz=timezone.utc)
        return updated_at.isoformat()

    def apply_updates(
        self,
        updates: Iterable[Tuple[str, str]],
        sensitive_keys: Set[str],
        mask_token: str,
    ) -> Tuple[List[str], List[str], str]:
        """Apply updates into the persisted config file using atomic replace when possible."""
        with self._lock:
            current_values = self.read_config_map()
            mutable_updates: Dict[str, str] = {}
            skipped_masked: List[str] = []

            for key, value in updates:
                key_upper = key.upper()
                current_value = current_values.get(key_upper)

                if key_upper in sensitive_keys and value == mask_token:
                    if current_value not in (None, ""):
                        skipped_masked.append(key_upper)
                    continue

                if current_value == value:
                    continue

                mutable_updates[key_upper] = value

            if mutable_updates:
                merged_values = dict(current_values)
                merged_values.update(mutable_updates)
                self._atomic_write(merged_values)

            return list(mutable_updates.keys()), skipped_masked, self.get_config_version()

    def _atomic_write(self, config_map: Dict[str, str]) -> None:
        """Write updates with atomic rename and in-place fallback for mounted files."""
        if not self._config_path.parent.exists():
            self._config_path.parent.mkdir(parents=True, exist_ok=True)

        temp_path = self._config_path.with_suffix(self._config_path.suffix + ".tmp")
        content = serialize_config_map(config_map, config_path=self._config_path)

        with temp_path.open("w", encoding="utf-8", newline="\n") as file_obj:
            file_obj.write(content)
            file_obj.flush()
            os.fsync(file_obj.fileno())

        try:
            os.replace(temp_path, self._config_path)
        except OSError as exc:
            if exc.errno not in _FALLBACK_REWRITE_ERRNOS:
                raise

            logger.warning(
                "Atomic replace for config file failed with errno=%s, falling back to in-place rewrite",
                exc.errno,
            )
            self._rewrite_in_place(content)
        finally:
            if temp_path.exists():
                temp_path.unlink()

    def _rewrite_in_place(self, content: str) -> None:
        """Rewrite the config file in place when rename is unsupported by mount type."""
        with self._config_path.open("w", encoding="utf-8", newline="\n") as file_obj:
            file_obj.write(content)
            file_obj.flush()
            os.fsync(file_obj.fileno())

    @staticmethod
    def _resolve_env_path() -> Path:
        return resolve_config_path()
