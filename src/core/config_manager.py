"""Database-backed configuration manager with optimistic versioning."""

from __future__ import annotations

import logging
import threading
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Set, Tuple

from src.core.config_storage import (
    get_active_persisted_config_path,
    get_persisted_config_updated_at,
    get_persisted_config_version,
    read_persisted_config_map,
    write_persisted_config_map,
)

logger = logging.getLogger(__name__)


class ConfigManager:
    """Manage persisted config read/write operations against the DB config center."""

    def __init__(self, env_path: Optional[Path] = None):
        self._config_path = (env_path or self._resolve_env_path()).resolve()
        self._lock = threading.RLock()

    @property
    def env_path(self) -> Path:
        """Backward-compatible alias retained for API callers."""
        return self._config_path

    @property
    def config_path(self) -> Path:
        """Return the compatibility path used for import/export labeling."""
        return self._config_path

    def read_config_map(self) -> Dict[str, str]:
        """Read key-value mapping from the database config store."""
        return read_persisted_config_map()

    def get_config_version(self) -> str:
        """Return deterministic version string based on DB-backed config state."""
        return get_persisted_config_version()

    def get_updated_at(self) -> Optional[str]:
        """Return DB-backed config last update time in ISO8601 format."""
        return get_persisted_config_updated_at()

    def apply_updates(
        self,
        updates: Iterable[Tuple[str, str]],
        sensitive_keys: Set[str],
        mask_token: str,
    ) -> Tuple[List[str], List[str], str]:
        """Apply updates into the DB config store."""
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
                write_persisted_config_map(merged_values)

            return list(mutable_updates.keys()), skipped_masked, self.get_config_version()

    @staticmethod
    def _resolve_env_path() -> Path:
        return get_active_persisted_config_path()

