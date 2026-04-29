#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Export DB-backed config-center SQL from the current local system config.

This script generates two SQL files:
1. Schema SQL for the proposed config-center tables
2. Seed SQL populated from the current local config, strategies, and prompts

The generated seed file may contain plaintext secrets from the local machine.
For that reason it is written under `local/generated/`, which is gitignored.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import yaml
from dotenv import dotenv_values

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.agent.executor import (
    AGENT_SYSTEM_PROMPT,
    CHAT_SYSTEM_PROMPT,
    LEGACY_DEFAULT_AGENT_SYSTEM_PROMPT,
    LEGACY_DEFAULT_CHAT_SYSTEM_PROMPT,
)
from src.analyzer import GeminiAnalyzer
from src.config import canonicalize_llm_channel_protocol, resolve_llm_channel_protocol
from src.core.config_registry import get_field_definition
from src.core.config_storage import get_active_persisted_config_path, read_persisted_config_map
from src.services.image_stock_extractor import EXTRACT_PROMPT


DEFAULT_OUTPUT_DIR = REPO_ROOT / "local" / "generated"

SCHEMA_SQL = """-- Auto-generated config-center schema for MySQL 8.x.

CREATE TABLE IF NOT EXISTS config_profiles (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    scope VARCHAR(50) NOT NULL DEFAULT 'global',
    description TEXT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_config_profiles_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS config_revisions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    version VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'draft',
    checksum CHAR(64) NOT NULL,
    source_format VARCHAR(32) NULL,
    source_path VARCHAR(512) NULL,
    change_summary TEXT NULL,
    created_at DATETIME NOT NULL,
    published_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_config_revisions_profile_version (profile_id, version),
    KEY idx_config_revisions_profile (profile_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_settings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    revision_id BIGINT UNSIGNED NULL,
    category VARCHAR(100) NOT NULL,
    config_key VARCHAR(191) NOT NULL,
    value_type VARCHAR(32) NOT NULL,
    value_json LONGTEXT NOT NULL,
    description TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_system_settings_profile_key (profile_id, config_key),
    KEY idx_system_settings_profile_category (profile_id, category),
    KEY idx_system_settings_revision (revision_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS secret_store (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    secret_key VARCHAR(191) NOT NULL,
    secret_group VARCHAR(64) NOT NULL,
    secret_value LONGTEXT NOT NULL,
    is_encrypted TINYINT(1) NOT NULL DEFAULT 0,
    encryption_scheme VARCHAR(64) NULL,
    mask_hint VARCHAR(64) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_secret_store_profile_key (profile_id, secret_key),
    KEY idx_secret_store_profile_group (profile_id, secret_group)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS secret_bindings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    secret_id BIGINT UNSIGNED NOT NULL,
    target_type VARCHAR(64) NOT NULL,
    target_id BIGINT UNSIGNED NOT NULL,
    secret_name VARCHAR(191) NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_secret_bindings_target_secret (target_type, target_id, secret_name),
    KEY idx_secret_bindings_secret (secret_id),
    KEY idx_secret_bindings_target (target_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS prompt_templates (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    prompt_type VARCHAR(64) NOT NULL,
    content LONGTEXT NOT NULL,
    source_path VARCHAR(512) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_prompt_templates_profile_code (profile_id, code),
    KEY idx_prompt_templates_profile_type (profile_id, prompt_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS strategy_profiles (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) NULL,
    description TEXT NULL,
    instructions LONGTEXT NOT NULL,
    source_path VARCHAR(512) NULL,
    source_yaml LONGTEXT NULL,
    is_default TINYINT(1) NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_strategy_profiles_profile_code (profile_id, code),
    KEY idx_strategy_profiles_profile_active (profile_id, is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS data_source_instances (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    provider_code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    market_scope VARCHAR(32) NOT NULL DEFAULT 'cn',
    source_type VARCHAR(64) NOT NULL DEFAULT 'market_data',
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    priority INT NOT NULL DEFAULT 100,
    base_url VARCHAR(512) NULL,
    config_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_data_source_instances_identity (profile_id, provider_code, name),
    KEY idx_data_source_instances_profile_type (profile_id, source_type, priority)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS search_provider_instances (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    provider_code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    priority INT NOT NULL DEFAULT 100,
    base_url VARCHAR(512) NULL,
    config_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_search_provider_instances_identity (profile_id, provider_code, name),
    KEY idx_search_provider_instances_profile_priority (profile_id, priority)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS llm_channels (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    channel_code VARCHAR(100) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    protocol VARCHAR(64) NOT NULL,
    base_url VARCHAR(512) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    priority INT NOT NULL DEFAULT 100,
    timeout_seconds DOUBLE NULL,
    max_retries INT NULL,
    config_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_llm_channels_profile_code (profile_id, channel_code),
    KEY idx_llm_channels_profile_priority (profile_id, priority)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS llm_channel_models (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    channel_id BIGINT UNSIGNED NOT NULL,
    model_alias VARCHAR(191) NOT NULL,
    provider_model VARCHAR(191) NOT NULL,
    is_primary TINYINT(1) NOT NULL DEFAULT 0,
    is_enabled TINYINT(1) NOT NULL DEFAULT 1,
    capabilities_json LONGTEXT NOT NULL,
    extra_params_json LONGTEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_llm_channel_models_alias (channel_id, model_alias),
    UNIQUE KEY uk_llm_channel_models_provider_model (channel_id, provider_model),
    KEY idx_llm_channel_models_channel_primary (channel_id, is_primary, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agent_profiles (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    agent_mode VARCHAR(64) NOT NULL DEFAULT 'analysis',
    system_prompt_id BIGINT UNSIGNED NULL,
    chat_prompt_id BIGINT UNSIGNED NULL,
    strategy_profile_id BIGINT UNSIGNED NULL,
    llm_channel_id BIGINT UNSIGNED NULL,
    default_model_alias VARCHAR(191) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    config_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_agent_profiles_profile_code (profile_id, code),
    KEY idx_agent_profiles_profile_enabled (profile_id, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_channels (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    channel_code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    channel_type VARCHAR(64) NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    target_config_json LONGTEXT NOT NULL,
    send_policy_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_notification_channels_profile_code (profile_id, channel_code),
    KEY idx_notification_channels_profile_enabled (profile_id, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS watchlists (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    owner_type VARCHAR(64) NOT NULL DEFAULT 'system',
    owner_id VARCHAR(191) NULL,
    source VARCHAR(64) NOT NULL DEFAULT 'import',
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    description TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_watchlists_profile_code (profile_id, code),
    KEY idx_watchlists_profile_enabled (profile_id, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS watchlist_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    watchlist_id BIGINT UNSIGNED NOT NULL,
    symbol VARCHAR(64) NOT NULL,
    market VARCHAR(32) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    note TEXT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_watchlist_items_symbol (watchlist_id, symbol),
    KEY idx_watchlist_items_watchlist_sort (watchlist_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analysis_lists (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    code VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    owner_type VARCHAR(64) NOT NULL DEFAULT 'system',
    owner_id VARCHAR(191) NULL,
    analysis_mode VARCHAR(64) NOT NULL DEFAULT 'default',
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    description TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_analysis_lists_profile_code (profile_id, code),
    KEY idx_analysis_lists_profile_enabled (profile_id, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analysis_list_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    analysis_list_id BIGINT UNSIGNED NOT NULL,
    symbol VARCHAR(64) NOT NULL,
    market VARCHAR(32) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    note TEXT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_analysis_list_items_symbol (analysis_list_id, symbol),
    KEY idx_analysis_list_items_list_sort (analysis_list_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS effective_config_snapshots (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    revision_id BIGINT UNSIGNED NOT NULL,
    checksum CHAR(64) NOT NULL,
    payload_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_effective_config_snapshots_revision (revision_id),
    KEY idx_effective_config_snapshots_profile (profile_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS config_audit_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    profile_id BIGINT UNSIGNED NOT NULL,
    revision_id BIGINT UNSIGNED NULL,
    action VARCHAR(64) NOT NULL,
    domain VARCHAR(64) NOT NULL,
    object_type VARCHAR(64) NOT NULL,
    object_key VARCHAR(191) NOT NULL,
    before_json LONGTEXT NULL,
    after_json LONGTEXT NULL,
    actor VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_config_audit_logs_profile_created (profile_id, created_at),
    KEY idx_config_audit_logs_revision (revision_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
"""

SECRET_MARKERS = ("KEY", "TOKEN", "SECRET", "PASSWORD", "WEBHOOK_URL", "SENDKEY")


def sql_literal(value: Any) -> str:
    """Return a MySQL-safe SQL literal."""
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return str(value)
    text = (
        str(value)
        .replace("\\", "\\\\")
        .replace("\0", "\\0")
        .replace("\b", "\\b")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
        .replace("\t", "\\t")
        .replace("\x1a", "\\Z")
        .replace("'", "''")
    )
    return f"'{text}'"


def json_literal(value: Any) -> str:
    """Serialize JSON payload for SQL insertion."""
    return sql_literal(json.dumps(value, ensure_ascii=False, sort_keys=True))


def mask_hint(secret_value: str) -> str:
    """Build a short masked display hint."""
    stripped = (secret_value or "").strip()
    if not stripped:
        return ""
    if len(stripped) <= 6:
        return "*" * len(stripped)
    return f"{stripped[:3]}***{stripped[-2:]}"


def infer_market(symbol: str) -> str:
    """Infer market code from the stock symbol string."""
    candidate = (symbol or "").strip().upper()
    if candidate.endswith((".SZ", ".SH", ".BJ", ".SS")):
        return "cn"
    if candidate.endswith(".HK") or (candidate.isdigit() and len(candidate) == 5):
        return "hk"
    if candidate.isalpha():
        return "us"
    return "cn"


def parse_bool(value: Optional[str], default: bool = False) -> bool:
    """Parse common env-style boolean values."""
    if value is None:
        return default
    lowered = str(value).strip().lower()
    if lowered == "":
        return default
    return lowered not in {"0", "false", "no", "off"}


def parse_list(value: Optional[str]) -> List[str]:
    """Parse comma-separated env-style values."""
    if not value:
        return []
    return [part.strip() for part in str(value).split(",") if part.strip()]


def normalize_value(field_type: str, raw_value: str) -> Any:
    """Convert raw string values to JSON-friendly typed values."""
    value = (raw_value or "").strip()
    if field_type == "boolean":
        return parse_bool(value, default=False)
    if field_type == "integer":
        try:
            return int(value)
        except ValueError:
            return value
    if field_type == "number":
        try:
            return float(value)
        except ValueError:
            return value
    if field_type in {"array", "json"}:
        if field_type == "array":
            return parse_list(value)
        try:
            return json.loads(value)
        except Exception:
            return value
    return value


def load_current_config_map(overrides: Optional[Dict[str, str]] = None) -> Tuple[Dict[str, str], str]:
    """Merge root .env and persisted config into one upper-cased map."""
    merged: Dict[str, str] = {}
    env_path = REPO_ROOT / ".env"
    if env_path.exists():
        for key, value in dotenv_values(env_path).items():
            if key is None:
                continue
            merged[str(key).upper()] = "" if value is None else str(value)

    persisted_map = read_persisted_config_map()
    merged.update({str(k).upper(): str(v) for k, v in persisted_map.items()})
    for key, value in (overrides or {}).items():
        merged[str(key).upper()] = str(value)
    return merged, str(get_active_persisted_config_path())


def is_sensitive_key(key: str, value: str) -> bool:
    """Decide whether a config key should be stored in secret_store."""
    schema = get_field_definition(key, value)
    if bool(schema.get("is_sensitive")):
        return True
    return any(marker in key.upper() for marker in SECRET_MARKERS)


@dataclass
class RowBuilder:
    """Monotonic id allocator plus INSERT collector."""

    table: str
    next_id: int
    statements: List[str]

    def insert(self, **kwargs: Any) -> int:
        """Append one MySQL upsert statement and return the row id."""
        row_id = self.next_id
        self.next_id += 1
        ordered = {"id": row_id, **kwargs}
        columns = ", ".join(f"`{column}`" for column in ordered.keys())
        values = ", ".join(
            json_literal(v) if isinstance(v, (dict, list)) else sql_literal(v)
            for v in ordered.values()
        )
        update_columns = [column for column in ordered.keys() if column != "id"]
        update_clause = ", ".join(
            f"`{column}` = VALUES(`{column}`)"
            for column in update_columns
        )
        self.statements.append(
            f"INSERT INTO `{self.table}` ({columns}) VALUES ({values}) "
            f"ON DUPLICATE KEY UPDATE {update_clause};"
        )
        return row_id


def collect_strategy_rows(profile_id: int, now: str, builder: RowBuilder) -> Dict[str, int]:
    """Load strategy YAML files into strategy_profiles rows."""
    strategy_ids: Dict[str, int] = {}
    for index, path in enumerate(sorted((REPO_ROOT / "strategies").glob("*.yaml")), start=1):
        source_text = path.read_text(encoding="utf-8")
        payload = yaml.safe_load(source_text) or {}
        code = str(payload.get("name") or path.stem).strip() or path.stem
        strategy_ids[code] = builder.insert(
            profile_id=profile_id,
            code=code,
            name=str(payload.get("display_name") or code),
            category=str(payload.get("category") or ""),
            description=str(payload.get("description") or ""),
            instructions=str(payload.get("instructions") or ""),
            source_path=str(path.relative_to(REPO_ROOT)).replace("\\", "/"),
            source_yaml=source_text,
            is_default=1 if bool(payload.get("default_active")) else 0,
            is_active=1,
            sort_order=int(payload.get("default_priority") or index * 10),
            created_at=now,
            updated_at=now,
        )
    return strategy_ids


def collect_prompt_rows(profile_id: int, now: str, builder: RowBuilder) -> Dict[str, int]:
    """Load built-in prompts into prompt_templates rows."""
    prompt_map = {
        "analyzer_default_system": (
            "Analyzer Default System Prompt",
            "analysis",
            GeminiAnalyzer.SYSTEM_PROMPT,
            "src/analyzer.py",
        ),
        "analyzer_legacy_system": (
            "Analyzer Legacy System Prompt",
            "analysis",
            GeminiAnalyzer.LEGACY_DEFAULT_SYSTEM_PROMPT,
            "src/analyzer.py",
        ),
        "analyzer_text_system": (
            "Analyzer Text Prompt",
            "analysis",
            GeminiAnalyzer.TEXT_SYSTEM_PROMPT,
            "src/analyzer.py",
        ),
        "agent_default_system": (
            "Agent Default System Prompt",
            "agent",
            AGENT_SYSTEM_PROMPT,
            "src/agent/executor.py",
        ),
        "agent_legacy_system": (
            "Agent Legacy System Prompt",
            "agent",
            LEGACY_DEFAULT_AGENT_SYSTEM_PROMPT,
            "src/agent/executor.py",
        ),
        "agent_chat_system": (
            "Agent Chat System Prompt",
            "agent_chat",
            CHAT_SYSTEM_PROMPT,
            "src/agent/executor.py",
        ),
        "agent_chat_legacy_system": (
            "Agent Chat Legacy System Prompt",
            "agent_chat",
            LEGACY_DEFAULT_CHAT_SYSTEM_PROMPT,
            "src/agent/executor.py",
        ),
        "vision_extract_prompt": (
            "Vision Extract Prompt",
            "vision",
            EXTRACT_PROMPT,
            "src/services/image_stock_extractor.py",
        ),
    }
    ids: Dict[str, int] = {}
    for code, (name, prompt_type, content, source_path) in prompt_map.items():
        ids[code] = builder.insert(
            profile_id=profile_id,
            code=code,
            name=name,
            prompt_type=prompt_type,
            content=content,
            source_path=source_path,
            is_active=1,
            created_at=now,
            updated_at=now,
        )
    return ids


def collect_system_setting_rows(
    config_map: Dict[str, str],
    profile_id: int,
    revision_id: int,
    now: str,
    builder: RowBuilder,
) -> None:
    """Store every non-secret current config key as a typed system setting."""
    for key in sorted(config_map.keys()):
        value = config_map[key]
        if is_sensitive_key(key, value):
            continue
        schema = get_field_definition(key, value)
        value_type = str(schema.get("data_type") or "string")
        builder.insert(
            profile_id=profile_id,
            revision_id=revision_id,
            category=str(schema.get("category") or "uncategorized"),
            config_key=key,
            value_type=value_type,
            value_json=normalize_value(value_type, value),
            description=str(schema.get("description") or ""),
            created_at=now,
            updated_at=now,
        )


def add_secret_rows(
    config_map: Dict[str, str],
    profile_id: int,
    now: str,
    secret_builder: RowBuilder,
) -> Dict[str, int]:
    """Store every sensitive current config key in secret_store."""
    secret_ids: Dict[str, int] = {}
    for key in sorted(config_map.keys()):
        value = config_map[key]
        if not value or not is_sensitive_key(key, value):
            continue
        key_upper = key.upper()
        secret_group = "llm"
        if key_upper.startswith(("BOCHA", "TAVILY", "BRAVE", "SERPAPI", "MINIMAX", "SEARXNG", "ANSPIRE")):
            secret_group = "search_provider"
        if key_upper.startswith(("TUSHARE", "TICKFLOW", "INFOWAY", "LONGBRIDGE")):
            secret_group = "data_source"
        elif key_upper.startswith(("FEISHU", "WECHAT", "WECOM", "TELEGRAM", "DISCORD", "SLACK", "PUSH", "SERVERCHAN", "EMAIL")):
            secret_group = "notification"
        secret_ids[key_upper] = secret_builder.insert(
            profile_id=profile_id,
            secret_key=key_upper,
            secret_group=secret_group,
            secret_value=value,
            is_encrypted=0,
            encryption_scheme="PLAINTEXT_IMPORT",
            mask_hint=mask_hint(value),
            status="active",
            created_at=now,
            updated_at=now,
        )
    return secret_ids


def bind_secret(
    binding_builder: RowBuilder,
    secret_id: Optional[int],
    target_type: str,
    target_id: int,
    secret_name: str,
    now: str,
) -> None:
    """Bind one secret row to a structured entity when available."""
    if secret_id is None or target_id <= 0:
        return
    binding_builder.insert(
        secret_id=secret_id,
        target_type=target_type,
        target_id=target_id,
        secret_name=secret_name,
        created_at=now,
    )


def collect_watchlists(
    config_map: Dict[str, str],
    profile_id: int,
    now: str,
    watchlist_builder: RowBuilder,
    watchlist_item_builder: RowBuilder,
    analysis_list_builder: RowBuilder,
    analysis_list_item_builder: RowBuilder,
) -> Tuple[Optional[int], Optional[int], List[str]]:
    """Create the default watchlist and analysis list from STOCK_LIST."""
    symbols = parse_list(config_map.get("STOCK_LIST", ""))
    if not symbols:
        return None, None, []

    watchlist_id = watchlist_builder.insert(
        profile_id=profile_id,
        code="default_watchlist",
        name="Default Watchlist",
        owner_type="system",
        owner_id=None,
        source="config.STOCK_LIST",
        enabled=1,
        description="Imported from the current STOCK_LIST setting.",
        created_at=now,
        updated_at=now,
    )
    analysis_list_id = analysis_list_builder.insert(
        profile_id=profile_id,
        code="default_analysis_list",
        name="Default Analysis List",
        owner_type="system",
        owner_id=None,
        analysis_mode="daily_analysis",
        enabled=1,
        description="Imported from the current STOCK_LIST setting.",
        created_at=now,
        updated_at=now,
    )

    for index, symbol in enumerate(symbols, start=1):
        market = infer_market(symbol)
        watchlist_item_builder.insert(
            watchlist_id=watchlist_id,
            symbol=symbol,
            market=market,
            sort_order=index,
            note="Imported from STOCK_LIST",
            enabled=1,
            created_at=now,
            updated_at=now,
        )
        analysis_list_item_builder.insert(
            analysis_list_id=analysis_list_id,
            symbol=symbol,
            market=market,
            sort_order=index,
            note="Imported from STOCK_LIST",
            enabled=1,
            created_at=now,
            updated_at=now,
        )
    return watchlist_id, analysis_list_id, symbols


def collect_data_sources(
    config_map: Dict[str, str],
    profile_id: int,
    now: str,
    builder: RowBuilder,
    secret_ids: Dict[str, int],
    binding_builder: RowBuilder,
) -> Dict[str, int]:
    """Create structured market data source rows from current config and defaults."""
    ids: Dict[str, int] = {}
    priorities = parse_list(config_map.get("REALTIME_SOURCE_PRIORITY", "tencent,akshare_sina,tushare"))
    priority_map = {name: index for index, name in enumerate(priorities, start=1)}
    providers = [
        ("tencent", "Tencent Realtime"),
        ("akshare_sina", "Akshare Sina Realtime"),
        ("tushare", "Tushare Pro"),
        ("tickflow", "TickFlow"),
        ("infoway", "Infoway"),
        ("longbridge", "Longbridge"),
    ]
    for provider_code, display_name in providers:
        enabled = provider_code in {"tencent", "akshare_sina"}
        base_url = None
        if provider_code == "tushare":
            enabled = bool(config_map.get("TUSHARE_TOKEN"))
        elif provider_code == "tickflow":
            enabled = bool(config_map.get("TICKFLOW_API_KEY"))
        elif provider_code == "infoway":
            enabled = bool(config_map.get("INFOWAY_API_KEY"))
            base_url = config_map.get("INFOWAY_BASE_URL") or "https://data.infoway.io"
        elif provider_code == "longbridge":
            enabled = bool(config_map.get("LONGBRIDGE_APP_KEY") and config_map.get("LONGBRIDGE_APP_SECRET"))
        ids[provider_code] = builder.insert(
            profile_id=profile_id,
            provider_code=provider_code,
            name=display_name,
            market_scope="cn" if provider_code != "longbridge" else "hk,us",
            source_type="market_data",
            enabled=1 if enabled else 0,
            priority=priority_map.get(provider_code, 100),
            base_url=base_url,
            config_json={
                "enable_realtime_quote": parse_bool(config_map.get("ENABLE_REALTIME_QUOTE"), default=True),
                "enable_realtime_technical_indicators": parse_bool(
                    config_map.get("ENABLE_REALTIME_TECHNICAL_INDICATORS"),
                    default=True,
                ),
                "enable_chip_distribution": parse_bool(
                    config_map.get("ENABLE_CHIP_DISTRIBUTION"),
                    default=True,
                ),
                "news_max_age_days": normalize_value("integer", config_map.get("NEWS_MAX_AGE_DAYS", "3")),
                "news_strategy_profile": config_map.get("NEWS_STRATEGY_PROFILE", "short"),
                "bias_threshold": normalize_value("number", config_map.get("BIAS_THRESHOLD", "5.0")),
            },
            created_at=now,
            updated_at=now,
        )

    bind_secret(binding_builder, secret_ids.get("TUSHARE_TOKEN"), "data_source", ids.get("tushare", 0), "token", now)
    bind_secret(binding_builder, secret_ids.get("TICKFLOW_API_KEY"), "data_source", ids.get("tickflow", 0), "api_key", now)
    bind_secret(binding_builder, secret_ids.get("INFOWAY_API_KEY"), "data_source", ids.get("infoway", 0), "api_key", now)
    bind_secret(binding_builder, secret_ids.get("LONGBRIDGE_APP_KEY"), "data_source", ids.get("longbridge", 0), "app_key", now)
    bind_secret(binding_builder, secret_ids.get("LONGBRIDGE_APP_SECRET"), "data_source", ids.get("longbridge", 0), "app_secret", now)
    bind_secret(binding_builder, secret_ids.get("LONGBRIDGE_ACCESS_TOKEN"), "data_source", ids.get("longbridge", 0), "access_token", now)
    return ids


def collect_search_sources(
    config_map: Dict[str, str],
    profile_id: int,
    now: str,
    builder: RowBuilder,
    secret_ids: Dict[str, int],
    binding_builder: RowBuilder,
) -> Dict[str, int]:
    """Create structured search provider rows."""
    ids: Dict[str, int] = {}
    providers = [
        ("bocha", "Bocha Search", "BOCHA_API_KEYS", None),
        ("tavily", "Tavily Search", "TAVILY_API_KEYS", None),
        ("brave", "Brave Search", "BRAVE_API_KEYS", None),
        ("serpapi", "SerpAPI", "SERPAPI_API_KEYS", None),
        ("minimax", "MiniMax Search", "MINIMAX_API_KEYS", None),
        ("searxng", "SearXNG", None, "SEARXNG_BASE_URLS"),
        ("anspire", "Anspire Search", "ANSPIRE_API_KEYS", None),
    ]
    for index, (provider_code, name, key_name, url_name) in enumerate(providers, start=1):
        enabled = False
        base_url = None
        if key_name:
            enabled = bool(config_map.get(key_name))
        if url_name:
            urls = parse_list(config_map.get(url_name, ""))
            enabled = bool(urls) or parse_bool(config_map.get("SEARXNG_PUBLIC_INSTANCES_ENABLED"), default=True)
            base_url = urls[0] if urls else None
        ids[provider_code] = builder.insert(
            profile_id=profile_id,
            provider_code=provider_code,
            name=name,
            enabled=1 if enabled else 0,
            priority=index,
            base_url=base_url,
            config_json={
                "urls": parse_list(config_map.get(url_name, "")) if url_name else [],
                "public_instances_enabled": parse_bool(
                    config_map.get("SEARXNG_PUBLIC_INSTANCES_ENABLED"),
                    default=True,
                ) if provider_code == "searxng" else None,
            },
            created_at=now,
            updated_at=now,
        )

    for key_name, provider_code in [
        ("BOCHA_API_KEYS", "bocha"),
        ("TAVILY_API_KEYS", "tavily"),
        ("BRAVE_API_KEYS", "brave"),
        ("SERPAPI_API_KEYS", "serpapi"),
        ("MINIMAX_API_KEYS", "minimax"),
        ("ANSPIRE_API_KEYS", "anspire"),
    ]:
        bind_secret(binding_builder, secret_ids.get(key_name), "search_provider", ids.get(provider_code, 0), "api_keys", now)
    return ids


def model_alias(model_name: str) -> str:
    """Derive a readable alias from a provider/model name."""
    value = (model_name or "").strip()
    if not value:
        return "default"
    return value.split("/", 1)[1] if "/" in value else value


def collect_llm_channels(
    config_map: Dict[str, str],
    profile_id: int,
    now: str,
    channel_builder: RowBuilder,
    model_builder: RowBuilder,
    secret_ids: Dict[str, int],
    binding_builder: RowBuilder,
) -> Tuple[Dict[str, int], Dict[str, str]]:
    """Create LLM channels and models from current config."""
    channel_ids: Dict[str, int] = {}
    primary_model_alias = ""
    primary_channel_code = ""
    raw_channels = parse_list(config_map.get("LLM_CHANNELS", ""))

    if raw_channels:
        for index, name in enumerate(raw_channels, start=1):
            prefix = f"LLM_{name.upper()}"
            models = parse_list(config_map.get(f"{prefix}_MODELS", ""))
            base_url = config_map.get(f"{prefix}_BASE_URL") or None
            protocol = resolve_llm_channel_protocol(
                config_map.get(f"{prefix}_PROTOCOL"),
                base_url=base_url,
                models=models,
                channel_name=name,
            ) or canonicalize_llm_channel_protocol(config_map.get(f"{prefix}_PROTOCOL"))
            channel_ids[name] = channel_builder.insert(
                profile_id=profile_id,
                channel_code=name,
                display_name=name,
                protocol=protocol or "openai",
                base_url=base_url,
                enabled=1 if parse_bool(config_map.get(f"{prefix}_ENABLED"), default=True) else 0,
                priority=index,
                timeout_seconds=20,
                max_retries=2,
                config_json={"source": "LLM_CHANNELS"},
                created_at=now,
                updated_at=now,
            )
            api_secret_key = f"{prefix}_API_KEYS" if config_map.get(f"{prefix}_API_KEYS") else f"{prefix}_API_KEY"
            bind_secret(binding_builder, secret_ids.get(api_secret_key), "llm_channel", channel_ids[name], "api_keys", now)
            for model_index, provider_model in enumerate(models, start=1):
                alias = model_alias(provider_model)
                model_builder.insert(
                    channel_id=channel_ids[name],
                    model_alias=alias,
                    provider_model=provider_model,
                    is_primary=1 if model_index == 1 else 0,
                    is_enabled=1,
                    capabilities_json={
                        "chat": True,
                        "vision": "vision" in alias.lower() or "gpt-4o" in provider_model.lower(),
                    },
                    extra_params_json={},
                    sort_order=model_index,
                    created_at=now,
                    updated_at=now,
                )
            if index == 1 and models:
                primary_model_alias = model_alias(models[0])
                primary_channel_code = name
    else:
        litellm_model = config_map.get("LITELLM_MODEL", "").strip()
        openai_model = config_map.get("OPENAI_MODEL", "").strip()
        openai_base_url = config_map.get("OPENAI_BASE_URL", "").strip() or None
        models: List[str] = []
        if litellm_model and (litellm_model.startswith("openai/") or "/" not in litellm_model):
            models.append(litellm_model if "/" in litellm_model else f"openai/{litellm_model}")
        if openai_model:
            candidate = f"openai/{openai_model}"
            if candidate not in models:
                models.append(candidate)
        for fallback_model in parse_list(config_map.get("LITELLM_FALLBACK_MODELS", "")):
            if fallback_model.startswith("openai/") and fallback_model not in models:
                models.append(fallback_model)
        agent_model = config_map.get("AGENT_LITELLM_MODEL", "").strip()
        if agent_model.startswith("openai/") and agent_model not in models:
            models.append(agent_model)
        if models or openai_base_url or config_map.get("OPENAI_API_KEY"):
            channel_code = "openai_primary"
            channel_ids[channel_code] = channel_builder.insert(
                profile_id=profile_id,
                channel_code=channel_code,
                display_name="Legacy OpenAI Primary",
                protocol="openai",
                base_url=openai_base_url,
                enabled=1,
                priority=1,
                timeout_seconds=20,
                max_retries=2,
                config_json={
                    "source": "legacy_env",
                    "disable_response_storage": parse_bool(
                        config_map.get("OPENAI_DISABLE_RESPONSE_STORAGE"),
                        default=False,
                    ),
                    "reasoning_effort": config_map.get("OPENAI_REASONING_EFFORT") or None,
                },
                created_at=now,
                updated_at=now,
            )
            bind_secret(binding_builder, secret_ids.get("OPENAI_API_KEY") or secret_ids.get("OPENAI_API_KEYS"), "llm_channel", channel_ids[channel_code], "api_keys", now)
            effective_models = models or ["openai/gpt-4o-mini"]
            for model_index, provider_model in enumerate(effective_models, start=1):
                alias = model_alias(provider_model)
                model_builder.insert(
                    channel_id=channel_ids[channel_code],
                    model_alias=alias,
                    provider_model=provider_model,
                    is_primary=1 if model_index == 1 else 0,
                    is_enabled=1,
                    capabilities_json={
                        "chat": True,
                        "vision": "vision" in alias.lower() or "gpt-4o" in provider_model.lower(),
                        "reasoning": provider_model.lower().startswith("openai/gpt-5"),
                    },
                    extra_params_json={},
                    sort_order=model_index,
                    created_at=now,
                    updated_at=now,
                )
            primary_channel_code = channel_code
            primary_model_alias = model_alias(effective_models[0])

    return channel_ids, {
        "primary_channel_code": primary_channel_code,
        "primary_model_alias": primary_model_alias,
    }


def collect_agents(
    config_map: Dict[str, str],
    profile_id: int,
    now: str,
    prompt_ids: Dict[str, int],
    strategy_ids: Dict[str, int],
    llm_channel_ids: Dict[str, int],
    llm_defaults: Dict[str, str],
    builder: RowBuilder,
) -> Optional[int]:
    """Create the default stock-analysis agent profile."""
    default_strategy = "bull_trend" if "bull_trend" in strategy_ids else next(iter(strategy_ids.keys()), None)
    default_channel_code = llm_defaults.get("primary_channel_code") or next(iter(llm_channel_ids.keys()), "")
    default_model_alias = llm_defaults.get("primary_model_alias", "")
    agent_primary_model = config_map.get("AGENT_LITELLM_MODEL", "").strip()
    if agent_primary_model:
        default_model_alias = model_alias(agent_primary_model)
    return builder.insert(
        profile_id=profile_id,
        code="default_stock_agent",
        name="Default Stock Agent",
        agent_mode="analysis",
        system_prompt_id=prompt_ids.get("agent_default_system"),
        chat_prompt_id=prompt_ids.get("agent_chat_system"),
        strategy_profile_id=strategy_ids.get(default_strategy) if default_strategy else None,
        llm_channel_id=llm_channel_ids.get(default_channel_code) if default_channel_code else None,
        default_model_alias=default_model_alias or None,
        enabled=1 if parse_bool(config_map.get("AGENT_MODE"), default=False) else 0,
        config_json={
            "agent_mode_enabled": parse_bool(config_map.get("AGENT_MODE"), default=False),
            "nl_routing_enabled": parse_bool(config_map.get("AGENT_NL_ROUTING"), default=False),
            "skills": parse_list(config_map.get("AGENT_SKILLS", "")),
            "skill_dir": config_map.get("AGENT_SKILL_DIR") or "strategies",
            "architecture": config_map.get("AGENT_ARCH") or "single",
            "orchestrator_mode": config_map.get("AGENT_ORCHESTRATOR_MODE") or "standard",
            "risk_override": parse_bool(config_map.get("AGENT_RISK_OVERRIDE"), default=True),
            "memory_enabled": parse_bool(config_map.get("AGENT_MEMORY_ENABLED"), default=False),
            "max_steps": normalize_value("integer", config_map.get("AGENT_MAX_STEPS", "10")),
        },
        created_at=now,
        updated_at=now,
    )


def collect_notifications(
    config_map: Dict[str, str],
    profile_id: int,
    now: str,
    builder: RowBuilder,
    secret_ids: Dict[str, int],
    binding_builder: RowBuilder,
) -> List[int]:
    """Create notification channel rows for currently configured bots/webhooks."""
    ids: List[int] = []
    if config_map.get("FEISHU_APP_ID") or config_map.get("FEISHU_APP_SECRET"):
        channel_id = builder.insert(
            profile_id=profile_id,
            channel_code="feishu_stream_primary",
            name="Feishu Stream Primary",
            channel_type="feishu_stream",
            enabled=1 if parse_bool(config_map.get("FEISHU_STREAM_ENABLED"), default=False) else 0,
            target_config_json={
                "app_id": config_map.get("FEISHU_APP_ID") or None,
                "stream_enabled": parse_bool(config_map.get("FEISHU_STREAM_ENABLED"), default=False),
            },
            send_policy_json={"bot_enabled": parse_bool(config_map.get("BOT_ENABLED"), default=False)},
            created_at=now,
            updated_at=now,
        )
        ids.append(channel_id)
        bind_secret(binding_builder, secret_ids.get("FEISHU_APP_SECRET"), "notification_channel", channel_id, "app_secret", now)
    return ids


def build_snapshot_payload(
    config_map: Dict[str, str],
    source_path: str,
    symbols: Sequence[str],
    revision_version: str,
) -> Dict[str, Any]:
    """Build an effective snapshot payload for auditing and rollback."""
    masked_config: Dict[str, Any] = {}
    secret_keys: List[str] = []
    for key, value in sorted(config_map.items()):
        if is_sensitive_key(key, value):
            masked_config[key] = {"stored_in": "secret_store", "mask_hint": mask_hint(value)}
            secret_keys.append(key)
        else:
            masked_config[key] = value
    return {
        "revision_version": revision_version,
        "source_path": source_path,
        "imported_config_keys": sorted(config_map.keys()),
        "secret_keys": secret_keys,
        "watchlist_symbols": list(symbols),
        "llm_primary_model": config_map.get("AGENT_LITELLM_MODEL") or config_map.get("LITELLM_MODEL") or None,
        "notification_flags": {
            "bot_enabled": parse_bool(config_map.get("BOT_ENABLED"), default=False),
            "feishu_stream_enabled": parse_bool(config_map.get("FEISHU_STREAM_ENABLED"), default=False),
        },
        "raw_config": masked_config,
    }


def write_seed_sql(output_path: Path, overrides: Optional[Dict[str, str]] = None) -> None:
    """Generate the seed SQL file populated from the current local system."""
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    config_map, source_path = load_current_config_map(overrides=overrides)
    checksum = hashlib.sha256(
        json.dumps(config_map, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()
    revision_version = f"import-{checksum[:12]}"

    statements: List[str] = [
        "-- Auto-generated current-system seed for the MySQL config-center schema.",
        "-- WARNING: this file may contain plaintext secrets from the local machine.",
        f"-- Source config path: {source_path}",
        f"-- Generated at: {now}",
        "START TRANSACTION;",
    ]

    profile_builder = RowBuilder("config_profiles", 1, statements)
    revision_builder = RowBuilder("config_revisions", 1, statements)
    setting_builder = RowBuilder("system_settings", 1, statements)
    secret_builder = RowBuilder("secret_store", 1, statements)
    secret_binding_builder = RowBuilder("secret_bindings", 1, statements)
    prompt_builder = RowBuilder("prompt_templates", 1, statements)
    strategy_builder = RowBuilder("strategy_profiles", 1, statements)
    data_source_builder = RowBuilder("data_source_instances", 1, statements)
    search_source_builder = RowBuilder("search_provider_instances", 1, statements)
    llm_channel_builder = RowBuilder("llm_channels", 1, statements)
    llm_model_builder = RowBuilder("llm_channel_models", 1, statements)
    agent_builder = RowBuilder("agent_profiles", 1, statements)
    notification_builder = RowBuilder("notification_channels", 1, statements)
    watchlist_builder = RowBuilder("watchlists", 1, statements)
    watchlist_item_builder = RowBuilder("watchlist_items", 1, statements)
    analysis_list_builder = RowBuilder("analysis_lists", 1, statements)
    analysis_list_item_builder = RowBuilder("analysis_list_items", 1, statements)
    snapshot_builder = RowBuilder("effective_config_snapshots", 1, statements)
    audit_builder = RowBuilder("config_audit_logs", 1, statements)

    profile_id = profile_builder.insert(
        code="default",
        name="Default Global Profile",
        scope="global",
        description="Imported from the current local daily_stock_analysis system configuration.",
        is_active=1,
        created_at=now,
        updated_at=now,
    )
    revision_id = revision_builder.insert(
        profile_id=profile_id,
        version=revision_version,
        status="published",
        checksum=checksum,
        source_format="env+json",
        source_path=source_path,
        change_summary="Imported from current .env and persisted local config for DB migration bootstrap.",
        created_at=now,
        published_at=now,
    )

    secret_ids = add_secret_rows(config_map, profile_id, now, secret_builder)
    collect_system_setting_rows(config_map, profile_id, revision_id, now, setting_builder)
    prompt_ids = collect_prompt_rows(profile_id, now, prompt_builder)
    strategy_ids = collect_strategy_rows(profile_id, now, strategy_builder)
    collect_data_sources(config_map, profile_id, now, data_source_builder, secret_ids, secret_binding_builder)
    collect_search_sources(config_map, profile_id, now, search_source_builder, secret_ids, secret_binding_builder)
    llm_channel_ids, llm_defaults = collect_llm_channels(
        config_map,
        profile_id,
        now,
        llm_channel_builder,
        llm_model_builder,
        secret_ids,
        secret_binding_builder,
    )
    agent_id = collect_agents(
        config_map,
        profile_id,
        now,
        prompt_ids,
        strategy_ids,
        llm_channel_ids,
        llm_defaults,
        agent_builder,
    )
    collect_notifications(config_map, profile_id, now, notification_builder, secret_ids, secret_binding_builder)
    _watchlist_id, _analysis_list_id, symbols = collect_watchlists(
        config_map,
        profile_id,
        now,
        watchlist_builder,
        watchlist_item_builder,
        analysis_list_builder,
        analysis_list_item_builder,
    )
    snapshot_payload = build_snapshot_payload(config_map, source_path, symbols, revision_version)
    snapshot_checksum = hashlib.sha256(
        json.dumps(snapshot_payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()
    snapshot_builder.insert(
        profile_id=profile_id,
        revision_id=revision_id,
        checksum=snapshot_checksum,
        payload_json=snapshot_payload,
        created_at=now,
    )
    audit_builder.insert(
        profile_id=profile_id,
        revision_id=revision_id,
        action="import",
        domain="config_center",
        object_type="revision",
        object_key=revision_version,
        before_json=None,
        after_json={
            "revision_version": revision_version,
            "imported_key_count": len(config_map),
            "strategy_count": len(strategy_ids),
            "prompt_count": len(prompt_ids),
            "agent_id": agent_id,
        },
        actor="scripts/export_db_config_sql.py",
        created_at=now,
    )
    statements.append("COMMIT;")
    output_path.write_text("\n".join(statements) + "\n", encoding="utf-8")


def main() -> int:
    """CLI entrypoint."""
    parser = argparse.ArgumentParser(description="Export DB config-center SQL from current local config.")
    parser.add_argument(
        "--output-dir",
        default=str(DEFAULT_OUTPUT_DIR),
        help="Directory for generated SQL files. Default: local/generated",
    )
    parser.add_argument(
        "--set",
        action="append",
        default=[],
        metavar="KEY=VALUE",
        help="Override one config value for SQL generation. Can be repeated.",
    )
    args = parser.parse_args()

    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    schema_path = output_dir / "config_center_schema.sql"
    seed_path = output_dir / "config_center_seed_current.sql"
    overrides: Dict[str, str] = {}
    for item in args.set:
        if "=" not in item:
            raise SystemExit(f"Invalid --set value: {item!r}. Expected KEY=VALUE.")
        key, value = item.split("=", 1)
        overrides[key.strip().upper()] = value

    schema_path.write_text(SCHEMA_SQL.rstrip() + "\n", encoding="utf-8")
    write_seed_sql(seed_path, overrides=overrides)

    print(f"Schema SQL written to: {schema_path}")
    print(f"Seed SQL written to: {seed_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
