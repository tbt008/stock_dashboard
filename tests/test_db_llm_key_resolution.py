# -*- coding: utf-8 -*-
"""Tests for DB-backed LLM key resolution helpers."""

from types import SimpleNamespace
from unittest.mock import patch

from src.config import get_openai_compatible_runtime_keys


def test_openai_runtime_keys_prefer_config_object():
    config = SimpleNamespace(openai_api_keys=["sk-from-config", "sk-second"])
    assert get_openai_compatible_runtime_keys(config=config) == ["sk-from-config", "sk-second"]


def test_openai_runtime_keys_fall_back_to_db_multi_key_value():
    with patch("src.config.Config._resolve_env_value") as resolve_value, patch(
        "src.config.Config._resolve_env_alias_value"
    ) as resolve_alias:
        resolve_value.side_effect = lambda key, default=None, prefer_env_file=False: {
            "OPENAI_API_KEYS": "sk-db-1, sk-db-2",
        }.get(key, default)
        resolve_alias.return_value = ""

        assert get_openai_compatible_runtime_keys() == ["sk-db-1", "sk-db-2"]


def test_openai_runtime_keys_fall_back_to_dedicated_hermes_key():
    with patch("src.config.Config._resolve_env_value", return_value=""), patch(
        "src.config.Config._resolve_env_alias_value",
        return_value="sk-hermes-dedicated",
    ):
        assert get_openai_compatible_runtime_keys() == ["sk-hermes-dedicated"]
