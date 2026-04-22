"""Helpers for reading and writing the persisted local config file."""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Dict, Optional

from dotenv import dotenv_values

logger = logging.getLogger(__name__)


def get_legacy_env_path() -> Path:
    """Return the legacy root-level `.env` path."""
    return (Path(__file__).resolve().parent.parent.parent / ".env").resolve()


def resolve_config_path() -> Path:
    """Return the active persisted config path.

    Priority:
    1. `CONFIG_FILE`
    2. legacy `ENV_FILE`
    3. default local JSON config
    """
    configured_path = os.getenv("CONFIG_FILE") or os.getenv("ENV_FILE")
    if configured_path:
        return Path(configured_path).resolve()

    return (Path(__file__).resolve().parent.parent.parent / "local" / "config.json").resolve()


def get_active_persisted_config_path() -> Path:
    """Resolve the actual on-disk config path used for reads."""
    config_path = resolve_config_path()
    if config_path.exists():
        return config_path

    legacy_env_path = get_legacy_env_path()
    if config_path == legacy_env_path:
        return config_path

    if legacy_env_path.exists():
        return legacy_env_path

    return config_path


def _normalize_persisted_value(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def _read_json_config(config_path: Path) -> Dict[str, str]:
    data = json.loads(config_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"{config_path} must contain a top-level JSON object")

    return {
        str(key).upper(): _normalize_persisted_value(value)
        for key, value in data.items()
    }


def _read_env_style_config(config_path: Path) -> Dict[str, str]:
    values = dotenv_values(config_path)
    return {
        str(key).upper(): "" if value is None else str(value)
        for key, value in values.items()
        if key is not None
    }


def read_persisted_config_map(config_path: Optional[Path] = None) -> Dict[str, str]:
    """Read the persisted config file as a flat key/value map."""
    target_path = (config_path or get_active_persisted_config_path()).resolve()
    if not target_path.exists():
        return {}

    try:
        if target_path.suffix.lower() == ".json":
            return _read_json_config(target_path)
        return _read_env_style_config(target_path)
    except Exception as exc:  # pragma: no cover - defensive branch
        logger.warning("Failed to read persisted config %s: %s", target_path, exc)
        return {}


def serialize_config_map(config_map: Dict[str, str], *, config_path: Optional[Path] = None) -> str:
    """Serialize a flat key/value map using the path's native storage format."""
    if config_path is not None and config_path.suffix.lower() != ".json":
        lines = [
            f"{key}={config_map[key]}"
            for key in sorted(config_map.keys())
        ]
        return ("\n".join(lines) + "\n") if lines else ""

    ordered = {
        key: config_map[key]
        for key in sorted(config_map.keys())
    }
    return json.dumps(ordered, ensure_ascii=False, indent=2) + "\n"


def write_persisted_config_map(
    config_map: Dict[str, str],
    *,
    config_path: Optional[Path] = None,
) -> None:
    """Write the persisted config file as JSON."""
    target_path = (config_path or resolve_config_path()).resolve()
    if not target_path.parent.exists():
        target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_text(
        serialize_config_map(config_map, config_path=target_path),
        encoding="utf-8",
    )


def load_persisted_config_into_environment(*, override: bool = False) -> Dict[str, str]:
    """Load the persisted config map into `os.environ`."""
    config_map = read_persisted_config_map()
    for key, value in config_map.items():
        if override or key not in os.environ:
            os.environ[key] = value
    return config_map
