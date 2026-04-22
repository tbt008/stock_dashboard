# -*- coding: utf-8 -*-
"""Unit tests for persisted config file read/write behavior."""

import errno
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from src.core.config_manager import ConfigManager


class ConfigManagerTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.config_path = Path(self.temp_dir.name) / "config.json"
        os.environ["CONFIG_FILE"] = str(self.config_path)
        self.manager = ConfigManager(env_path=self.config_path)

    def tearDown(self) -> None:
        os.environ.pop("CONFIG_FILE", None)
        self.temp_dir.cleanup()

    def test_apply_updates_writes_sorted_json_content(self) -> None:
        self.config_path.write_text(
            json.dumps(
                {
                    "STOCK_LIST": "600519,000001",
                    "GEMINI_API_KEY": "secret-key",
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

        self.manager.apply_updates(
            updates=[("STOCK_LIST", "600519,300750")],
            sensitive_keys=set(),
            mask_token="******",
        )

        payload = json.loads(self.config_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["STOCK_LIST"], "600519,300750")
        self.assertEqual(payload["GEMINI_API_KEY"], "secret-key")
        self.assertEqual(list(payload.keys()), sorted(payload.keys()))

    def test_apply_updates_only_changes_requested_keys(self) -> None:
        self.config_path.write_text(
            json.dumps(
                {
                    "STOCK_LIST": "600519",
                    "LOG_LEVEL": "INFO",
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

        self.manager.apply_updates(
            updates=[("STOCK_LIST", "300750")],
            sensitive_keys=set(),
            mask_token="******",
        )

        payload = json.loads(self.config_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["STOCK_LIST"], "300750")
        self.assertEqual(payload["LOG_LEVEL"], "INFO")

    def test_apply_updates_falls_back_to_in_place_rewrite(self) -> None:
        self.config_path.write_text('{\n  "STOCK_LIST": "600519"\n}\n', encoding="utf-8")

        with patch("src.core.config_manager.os.replace", side_effect=OSError(errno.EXDEV, "cross-device")):
            self.manager.apply_updates(
                updates=[("STOCK_LIST", "000001")],
                sensitive_keys=set(),
                mask_token="******",
            )

        payload = json.loads(self.config_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["STOCK_LIST"], "000001")

    def test_explicit_legacy_env_path_keeps_env_style_format(self) -> None:
        legacy_env_path = Path(self.temp_dir.name) / ".env"
        manager = ConfigManager(env_path=legacy_env_path)
        legacy_env_path.write_text("STOCK_LIST=600519\n", encoding="utf-8")

        manager.apply_updates(
            updates=[("STOCK_LIST", "000001"), ("LOG_LEVEL", "INFO")],
            sensitive_keys=set(),
            mask_token="******",
        )

        content = legacy_env_path.read_text(encoding="utf-8")
        self.assertIn("LOG_LEVEL=INFO\n", content)
        self.assertIn("STOCK_LIST=000001\n", content)


if __name__ == "__main__":
    unittest.main()
