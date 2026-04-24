# -*- coding: utf-8 -*-

import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.agent.tools.analysis_tools import _handle_analyze_trend
from src.agent.tools.data_tools import _handle_get_daily_history
from src.agent.tools.search_tools import _handle_search_stock_news


class _DummyManager:
    def get_daily_data(self, stock_code: str, days: int = 60):
        self.last_stock_code = stock_code
        self.last_days = days
        return None, "dummy"


class _DummySearchService:
    is_available = True

    def search_stock_news(self, stock_code: str, stock_name: str, max_results: int = 5):
        self.last_call = (stock_code, stock_name, max_results)

        class _Response:
            success = True
            query = f"{stock_name} {stock_code}"
            provider = "dummy"
            results = []

        return _Response()


class TestAgentToolStockResolution(unittest.TestCase):
    def test_daily_history_resolves_chinese_name_before_fetching(self):
        manager = _DummyManager()
        with patch("src.agent.tools.data_tools._get_fetcher_manager", return_value=manager):
            result = _handle_get_daily_history("通达股份", days=30)

        self.assertEqual(manager.last_stock_code, "002560")
        self.assertEqual(result["error"], "No historical data available for 通达股份")

    def test_analyze_trend_rejects_unresolvable_name_early(self):
        with patch("src.agent.tools.analysis_tools.resolve_stock_identity", return_value=(None, None)):
            result = _handle_analyze_trend("不存在的股票")

        self.assertEqual(result["error"], "Unable to resolve stock input: 不存在的股票")

    def test_search_stock_news_accepts_query_only_from_hermes(self):
        service = _DummySearchService()
        with patch("src.agent.tools.search_tools._get_search_service", return_value=service):
            result = _handle_search_stock_news(query="通达股份")

        self.assertTrue(result["success"])
        self.assertEqual(service.last_call, ("002560", "通达股份", 5))


if __name__ == "__main__":
    unittest.main()
