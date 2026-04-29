"""Helpers for reading and writing persisted runtime config from the database."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    and_,
    create_engine,
    delete,
    func,
    select,
    text,
    update,
)
from sqlalchemy.engine import URL, Engine
logger = logging.getLogger(__name__)

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_PROFILE_CODE = "default"
DEFAULT_PROFILE_NAME = "Default Profile"

_ENGINE_LOCK = threading.RLock()
_ENGINE_CACHE: Dict[str, Engine] = {}
_LOADED_ENV_KEYS: set[str] = set()

_BOOTSTRAP_DB_ENV_KEYS = (
    "DATABASE_URL",
    "MYSQL_HOST",
    "MYSQL_PORT",
    "MYSQL_DATABASE",
    "MYSQL_DB",
    "MYSQL_USER",
    "MYSQL_USERNAME",
    "MYSQL_PASSWORD",
    "MYSQL_CHARSET",
    "MYSQL_CONNECT_TIMEOUT",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_USER",
    "DB_USERNAME",
    "DB_PASSWORD",
    "DB_CHARSET",
    "DB_CONNECT_TIMEOUT",
    "POJ_MYSQL_URL",
    "POJ_MYSQL_IP",
    "POJ_MYSQL_PORT",
    "POJ_MYSQL_DB",
    "POJ_MYSQL_USERNAME",
    "POJ_MYSQL_PASSWORD",
    "poj.mysql.url",
    "poj.mysql.ip",
    "poj.mysql.port",
    "poj.mysql.db",
    "poj.mysql.username",
    "poj.mysql.password",
)

_metadata = MetaData()

config_profiles = Table(
    "config_profiles",
    _metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("code", String(100), nullable=False, unique=True),
    Column("name", String(255), nullable=False),
    Column("scope", String(50), nullable=False, default="global"),
    Column("description", Text, nullable=True),
    Column("is_active", Boolean, nullable=False, default=True),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

system_settings = Table(
    "system_settings",
    _metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("profile_id", Integer, nullable=False),
    Column("revision_id", Integer, nullable=True),
    Column("category", String(100), nullable=False, default="uncategorized"),
    Column("config_key", String(191), nullable=False),
    Column("value_type", String(32), nullable=False, default="string"),
    Column("value_json", Text, nullable=False),
    Column("description", Text, nullable=True),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

secret_store = Table(
    "secret_store",
    _metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("profile_id", Integer, nullable=False),
    Column("secret_key", String(191), nullable=False),
    Column("secret_value", Text, nullable=True),
    Column("status", String(32), nullable=False, default="active"),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

llm_channels = Table(
    "llm_channels",
    _metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("profile_id", Integer, nullable=False),
    Column("channel_code", String(100), nullable=False),
    Column("protocol", String(50), nullable=True),
    Column("base_url", Text, nullable=True),
    Column("enabled", Boolean, nullable=False, default=True),
    Column("priority", Integer, nullable=False, default=0),
    Column("config_json", Text, nullable=True),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

llm_channel_models = Table(
    "llm_channel_models",
    _metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("channel_id", Integer, nullable=False),
    Column("model_alias", String(191), nullable=True),
    Column("provider_model", String(255), nullable=True),
    Column("is_primary", Boolean, nullable=False, default=False),
    Column("is_enabled", Boolean, nullable=False, default=True),
    Column("extra_params_json", Text, nullable=True),
    Column("sort_order", Integer, nullable=False, default=0),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

secret_bindings = Table(
    "secret_bindings",
    _metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("secret_id", Integer, nullable=False),
    Column("target_type", String(100), nullable=False),
    Column("target_id", Integer, nullable=False),
    Column("secret_name", String(191), nullable=False),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)


def get_legacy_env_path() -> Path:
    """Backward-compatible legacy path accessor."""
    return (REPO_ROOT / ".env").resolve()


def resolve_config_path() -> Path:
    """Return a virtual compatibility path for old file-based callers."""
    return (REPO_ROOT / "local" / "config.json").resolve()


def get_active_persisted_config_path() -> Path:
    """Return a virtual compatibility path for read-only callers."""
    return resolve_config_path()


def _normalize_persisted_value(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def _read_bootstrap_config_file_map() -> Dict[str, str]:
    """Read local bootstrap config used only for database connectivity."""
    config_path = resolve_config_path()
    if not config_path.exists():
        return {}

    try:
        if config_path.suffix.lower() == ".json":
            payload = json.loads(config_path.read_text(encoding="utf-8")) or {}
            if not isinstance(payload, dict):
                return {}
            return {
                str(key).upper(): _normalize_persisted_value(value)
                for key, value in payload.items()
                if key is not None
            }
    except Exception as exc:
        logger.warning("Failed to read bootstrap config file %s: %s", config_path, exc)
    return {}


def _resolve_bootstrap_env_alias(*keys: str) -> Optional[str]:
    file_map = _read_bootstrap_config_file_map()
    for key in keys:
        value = file_map.get(str(key).upper())
        if value is None:
            continue
        text = str(value).strip()
        if text:
            return text
    for key in keys:
        value = os.environ.get(key)
        if value is None:
            continue
        text = str(value).strip()
        if text:
            return text
    return None


def resolve_bootstrap_config_value(*keys: str) -> Optional[str]:
    """Public wrapper for DB bootstrap config lookup."""
    return _resolve_bootstrap_env_alias(*keys)


def _resolve_bootstrap_database_url() -> str:
    explicit_url = _resolve_bootstrap_env_alias(
        "DATABASE_URL",
        "POJ_MYSQL_URL",
        "poj.mysql.url",
    )
    if explicit_url:
        return explicit_url

    mysql_host = _resolve_bootstrap_env_alias(
        "MYSQL_HOST",
        "DB_HOST",
        "POJ_MYSQL_IP",
        "poj.mysql.ip",
    )
    mysql_database = _resolve_bootstrap_env_alias(
        "MYSQL_DATABASE",
        "MYSQL_DB",
        "DB_NAME",
        "POJ_MYSQL_DB",
        "poj.mysql.db",
    )
    mysql_user = _resolve_bootstrap_env_alias(
        "MYSQL_USER",
        "MYSQL_USERNAME",
        "DB_USER",
        "DB_USERNAME",
        "POJ_MYSQL_USERNAME",
        "poj.mysql.username",
    )
    if mysql_host and mysql_database and mysql_user:
        mysql_password = _resolve_bootstrap_env_alias(
            "MYSQL_PASSWORD",
            "DB_PASSWORD",
            "POJ_MYSQL_PASSWORD",
            "poj.mysql.password",
        ) or ""
        mysql_port_raw = _resolve_bootstrap_env_alias(
            "MYSQL_PORT",
            "DB_PORT",
            "POJ_MYSQL_PORT",
            "poj.mysql.port",
        ) or "3306"
        mysql_charset = _resolve_bootstrap_env_alias(
            "MYSQL_CHARSET",
            "DB_CHARSET",
        ) or "utf8mb4"
        mysql_connect_timeout = _resolve_bootstrap_env_alias(
            "MYSQL_CONNECT_TIMEOUT",
            "DB_CONNECT_TIMEOUT",
        ) or "5"
        try:
            mysql_port = int(mysql_port_raw)
        except (TypeError, ValueError):
            mysql_port = 3306

        return URL.create(
            drivername="mysql+pymysql",
            username=mysql_user,
            password=mysql_password,
            host=mysql_host,
            port=mysql_port,
            database=mysql_database,
            query={
                "charset": mysql_charset,
                "connect_timeout": mysql_connect_timeout,
            },
        ).render_as_string(hide_password=False)

    raise RuntimeError(
        "MySQL bootstrap configuration is incomplete. Set DATABASE_URL or MYSQL_HOST/MYSQL_DATABASE/MYSQL_USER."
    )


def _get_engine() -> Engine:
    db_url = _resolve_bootstrap_database_url()
    with _ENGINE_LOCK:
        engine = _ENGINE_CACHE.get(db_url)
        if engine is None:
            engine = create_engine(
                db_url,
                echo=False,
                pool_pre_ping=True,
                pool_recycle=1800,
            )
            _metadata.create_all(engine)
            _ENGINE_CACHE[db_url] = engine
        return engine


def _ensure_default_profile(connection) -> int:
    existing_id = connection.execute(
        select(config_profiles.c.id).where(config_profiles.c.code == DEFAULT_PROFILE_CODE)
    ).scalar_one_or_none()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if existing_id is not None:
        connection.execute(
            update(config_profiles)
            .where(config_profiles.c.id == existing_id)
            .values(
                name=DEFAULT_PROFILE_NAME,
                is_active=True,
                updated_at=now,
            )
        )
        return int(existing_id)

    result = connection.execute(
        config_profiles.insert().values(
            code=DEFAULT_PROFILE_CODE,
            name=DEFAULT_PROFILE_NAME,
            scope="global",
            description="Runtime default config profile",
            is_active=True,
            created_at=now,
            updated_at=now,
        )
    )
    inserted_id = result.inserted_primary_key[0] if result.inserted_primary_key else None
    if inserted_id is None:
        inserted_id = connection.execute(
            select(config_profiles.c.id).where(config_profiles.c.code == DEFAULT_PROFILE_CODE)
        ).scalar_one()
    return int(inserted_id)


def _deserialize_setting_value(raw_value_json: str) -> str:
    try:
        parsed = json.loads(raw_value_json)
    except Exception:
        return str(raw_value_json or "")
    return _normalize_persisted_value(parsed)


def _secret_rows_to_map(connection, profile_id: int) -> Dict[str, str]:
    secret_rows = connection.execute(
        text(
            """
            SELECT secret_key, secret_value
            FROM secret_store
            WHERE profile_id = :profile_id AND status = 'active'
            """
        ),
        {"profile_id": profile_id},
    ).all()
    return {
        str(row[0]).upper(): _normalize_persisted_value(row[1])
        for row in secret_rows
        if row[0]
    }


def _load_llm_channel_rows(connection, profile_id: int) -> List[Tuple]:
    return list(
        connection.execute(
            text(
                """
                SELECT id, channel_code, protocol, base_url, enabled, priority, config_json
                FROM llm_channels
                WHERE profile_id = :profile_id
                ORDER BY priority ASC, id ASC
                """
            ),
            {"profile_id": profile_id},
        ).all()
    )


def _load_llm_channel_model_rows(connection, channel_id: int) -> List[Tuple]:
    return list(
        connection.execute(
            text(
                """
                SELECT model_alias, provider_model, is_primary, is_enabled, extra_params_json, sort_order
                FROM llm_channel_models
                WHERE channel_id = :channel_id
                ORDER BY is_primary DESC, sort_order ASC, id ASC
                """
            ),
            {"channel_id": channel_id},
        ).all()
    )


def _load_secret_binding_value(
    connection,
    *,
    target_type: str,
    target_id: int,
    secret_name: str,
) -> str:
    row = connection.execute(
        text(
            """
            SELECT s.secret_value
            FROM secret_bindings b
            JOIN secret_store s ON s.id = b.secret_id
            WHERE b.target_type = :target_type
              AND b.target_id = :target_id
              AND b.secret_name = :secret_name
              AND s.status = 'active'
            LIMIT 1
            """
        ),
        {
            "target_type": target_type,
            "target_id": target_id,
            "secret_name": secret_name,
        },
    ).first()
    return _normalize_persisted_value(row[0]) if row and row[0] is not None else ""


def _llm_channels_to_config_map(connection, profile_id: int) -> Dict[str, str]:
    channels = _load_llm_channel_rows(connection, profile_id)
    if not channels:
        return {}

    config_map: Dict[str, str] = {}
    enabled_channel_codes: List[str] = []

    for channel_id, channel_code, protocol, base_url, enabled, _priority, config_json in channels:
        normalized_code = str(channel_code or "").strip()
        if not normalized_code:
            continue

        prefix = f"LLM_{normalized_code.upper()}"
        enabled_flag = bool(enabled)
        if enabled_flag:
            enabled_channel_codes.append(normalized_code)

        config_map[f"{prefix}_PROTOCOL"] = _normalize_persisted_value(protocol or "")
        config_map[f"{prefix}_BASE_URL"] = _normalize_persisted_value(base_url or "")
        config_map[f"{prefix}_ENABLED"] = "true" if enabled_flag else "false"

        api_keys = _load_secret_binding_value(
            connection,
            target_type="llm_channel",
            target_id=int(channel_id),
            secret_name="api_keys",
        )
        if api_keys:
            config_map[f"{prefix}_API_KEYS"] = api_keys

        models: List[str] = []
        merged_extra_params: Dict[str, object] = {}
        for model_alias, provider_model, _is_primary, is_enabled, extra_params_json, _sort_order in _load_llm_channel_model_rows(connection, int(channel_id)):
            if not bool(is_enabled):
                continue
            provider_model_text = _normalize_persisted_value(provider_model or "")
            if provider_model_text:
                models.append(provider_model_text)
            try:
                extra_params = json.loads(extra_params_json or "{}") if extra_params_json else {}
            except Exception:
                extra_params = {}
            if isinstance(extra_params, dict):
                merged_extra_params.update(extra_params)

        if models:
            config_map[f"{prefix}_MODELS"] = ",".join(models)
        if merged_extra_params:
            config_map[f"{prefix}_EXTRA_HEADERS"] = json.dumps(merged_extra_params, ensure_ascii=False, sort_keys=True)

        try:
            parsed_channel_config = json.loads(config_json or "{}") if config_json else {}
        except Exception:
            parsed_channel_config = {}
        if isinstance(parsed_channel_config, dict):
            if parsed_channel_config.get("reasoning_effort") and "OPENAI_REASONING_EFFORT" not in config_map:
                config_map["OPENAI_REASONING_EFFORT"] = _normalize_persisted_value(parsed_channel_config.get("reasoning_effort"))
            if parsed_channel_config.get("disable_response_storage") is True and "OPENAI_DISABLE_RESPONSE_STORAGE" not in config_map:
                config_map["OPENAI_DISABLE_RESPONSE_STORAGE"] = "true"

    if enabled_channel_codes:
        config_map["LLM_CHANNELS"] = ",".join(enabled_channel_codes)

    return config_map


def _normalize_runtime_config_map_types(config_map: Dict[str, str]) -> Dict[str, str]:
    """Normalize DB-loaded config values to the env-style strings expected by runtime code."""
    try:
        from src.core.config_registry import get_field_definition
    except Exception:
        return config_map

    normalized: Dict[str, str] = {}
    for key, value in config_map.items():
        text_value = _normalize_persisted_value(value)
        schema = get_field_definition(key, text_value)
        if str(schema.get("data_type") or "").lower() == "boolean":
            lowered = text_value.strip().lower()
            normalized[key] = "true" if lowered in {"1", "true", "yes", "on"} else "false"
            continue
        normalized[key] = text_value
    return normalized


def read_persisted_config_map(config_path: Optional[Path] = None) -> Dict[str, str]:
    """Read the persisted config map from the database."""
    del config_path
    engine = _get_engine()
    with engine.begin() as connection:
        profile_id = _ensure_default_profile(connection)
        rows = connection.execute(
            select(system_settings.c.config_key, system_settings.c.value_json).where(
                system_settings.c.profile_id == profile_id
            )
        ).all()
        config_map = {
        str(row.config_key).upper(): _deserialize_setting_value(str(row.value_json or ""))
        for row in rows
        }
        config_map.update(_secret_rows_to_map(connection, profile_id))
        config_map.update(_llm_channels_to_config_map(connection, profile_id))

    return _normalize_runtime_config_map_types(config_map)


def serialize_config_map(config_map: Dict[str, str], *, config_path: Optional[Path] = None) -> str:
    """Serialize a flat key/value map for API export / backups."""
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
    """Write the full persisted config map into the database."""
    del config_path
    engine = _get_engine()
    normalized_map = {
        str(key).upper(): "" if value is None else str(value)
        for key, value in config_map.items()
    }
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    with engine.begin() as connection:
        profile_id = _ensure_default_profile(connection)
        existing_rows = connection.execute(
            select(system_settings.c.id, system_settings.c.config_key).where(
                system_settings.c.profile_id == profile_id
            )
        ).all()
        existing_by_key = {
            str(row.config_key).upper(): int(row.id)
            for row in existing_rows
        }

        incoming_keys = set(normalized_map.keys())
        stale_row_ids = [
            row_id
            for key, row_id in existing_by_key.items()
            if key not in incoming_keys
        ]
        if stale_row_ids:
            connection.execute(
                delete(system_settings).where(system_settings.c.id.in_(stale_row_ids))
            )

        for key, value in normalized_map.items():
            payload = json.dumps(value, ensure_ascii=False)
            existing_id = existing_by_key.get(key)
            if existing_id is None:
                connection.execute(
                    system_settings.insert().values(
                        profile_id=profile_id,
                        revision_id=None,
                        category="uncategorized",
                        config_key=key,
                        value_type="string",
                        value_json=payload,
                        description=None,
                        created_at=now,
                        updated_at=now,
                    )
                )
            else:
                connection.execute(
                    update(system_settings)
                    .where(system_settings.c.id == existing_id)
                    .values(
                        value_type="string",
                        value_json=payload,
                        updated_at=now,
                    )
                )


def get_persisted_config_updated_at() -> Optional[str]:
    """Return the latest config update timestamp from the database."""
    engine = _get_engine()
    with engine.begin() as connection:
        profile_id = _ensure_default_profile(connection)
        updated_at = connection.execute(
            select(func.max(system_settings.c.updated_at)).where(
                system_settings.c.profile_id == profile_id
            )
        ).scalar_one_or_none()
    if updated_at is None:
        return None
    if getattr(updated_at, "tzinfo", None) is None:
        updated_at = updated_at.replace(tzinfo=timezone.utc)
    return updated_at.isoformat()


def get_persisted_config_version() -> str:
    """Return a deterministic version string based on DB-backed config content."""
    config_map = read_persisted_config_map()
    serialized = serialize_config_map(config_map).encode("utf-8")
    checksum = hashlib.sha256(serialized).hexdigest()
    updated_at = get_persisted_config_updated_at() or "missing"
    return f"{updated_at}:{checksum}"


def load_persisted_config_into_environment(*, override: bool = False) -> Dict[str, str]:
    """Load the DB-backed config map into `os.environ`."""
    del override
    global _LOADED_ENV_KEYS

    config_map = read_persisted_config_map()
    for key in _LOADED_ENV_KEYS - set(config_map.keys()):
        os.environ.pop(key, None)
    for key, value in config_map.items():
        os.environ[key] = value
    _LOADED_ENV_KEYS = set(config_map.keys())
    return config_map
