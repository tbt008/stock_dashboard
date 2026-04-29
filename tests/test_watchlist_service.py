# -*- coding: utf-8 -*-
"""Tests for the unified database-backed watchlist service."""

from __future__ import annotations

import unittest
from unittest.mock import patch

from src.services.watchlist_service import WatchlistService
from src.storage import DatabaseManager


class WatchlistServiceTestCase(unittest.TestCase):
    def setUp(self) -> None:
        DatabaseManager.reset_instance()
        self.db = DatabaseManager(db_url="sqlite:///:memory:")

    def tearDown(self) -> None:
        DatabaseManager.reset_instance()

    def test_list_items_bootstraps_from_legacy_stock_list(self) -> None:
        writes = []
        with patch(
            "src.services.watchlist_service.read_persisted_config_map",
            return_value={"STOCK_LIST": "600519,00700.HK,AAPL"},
        ), patch(
            "src.services.watchlist_service.write_persisted_config_map",
            side_effect=lambda config_map: writes.append(dict(config_map)),
        ):
            service = WatchlistService(self.db)
            items = service.list_items()

        self.assertEqual([item["stock_code"] for item in items], ["600519", "HK00700", "AAPL"])
        self.assertTrue(writes)
        self.assertEqual(writes[-1]["STOCK_LIST"], "600519,HK00700,AAPL")

    def test_add_and_remove_stock_sync_legacy_mirror(self) -> None:
        writes = []
        with patch(
            "src.services.watchlist_service.read_persisted_config_map",
            return_value={"STOCK_LIST": ""},
        ), patch(
            "src.services.watchlist_service.write_persisted_config_map",
            side_effect=lambda config_map: writes.append(dict(config_map)),
        ):
            service = WatchlistService(self.db)
            added = service.add_stock("00700.HK")
            deleted = service.remove_stock("00700.HK")

        self.assertEqual(added["stock_code"], "HK00700")
        self.assertEqual(deleted, 1)
        self.assertEqual(writes[0]["STOCK_LIST"], "HK00700")
        self.assertEqual(writes[-1]["STOCK_LIST"], "")


if __name__ == "__main__":
    unittest.main()
