import sys
import time
from unittest.mock import MagicMock, patch

import pandas as pd

from data_provider.akshare_fetcher import (
    AkshareFetcher,
    _market_stats_cache,
    _realtime_cache,
)


def _reset_market_stat_caches():
    _market_stats_cache["data"] = None
    _market_stats_cache["timestamp"] = 0
    _realtime_cache["data"] = None
    _realtime_cache["timestamp"] = 0


def test_get_market_stats_prefers_legu_activity_for_fast_counts():
    _reset_market_stat_caches()
    fetcher = AkshareFetcher()
    fetcher._enforce_rate_limit = lambda: None
    fetcher._set_random_user_agent = lambda: None

    ak_mock = MagicMock()
    ak_mock.stock_market_activity_legu.return_value = pd.DataFrame(
        [
            {"item": "上涨", "value": 1994},
            {"item": "涨停", "value": 68},
            {"item": "下跌", "value": 3085},
            {"item": "跌停", "value": 40},
            {"item": "平盘", "value": 108},
        ]
    )

    with patch.dict(sys.modules, {"akshare": ak_mock}):
        stats = fetcher.get_market_stats()

    assert stats == {
        "up_count": 1994,
        "down_count": 3085,
        "flat_count": 108,
        "limit_up_count": 68,
        "limit_down_count": 40,
        "total_amount": 0.0,
    }
    ak_mock.stock_zh_a_spot_em.assert_not_called()
    ak_mock.stock_zh_a_spot.assert_not_called()


def test_get_market_stats_reuses_fresh_realtime_cache_before_calling_legu():
    _reset_market_stat_caches()
    fetcher = AkshareFetcher()
    fetcher._enforce_rate_limit = lambda: None
    fetcher._set_random_user_agent = lambda: None

    _realtime_cache["data"] = pd.DataFrame(
        [
            {"代码": "600000", "名称": "浦发银行", "最新价": 11.0, "昨收": 10.0, "成交额": 100000000},
            {"代码": "600001", "名称": "示例股份", "最新价": 9.0, "昨收": 10.0, "成交额": 200000000},
            {"代码": "600002", "名称": "平盘样本", "最新价": 10.0, "昨收": 10.0, "成交额": 300000000},
        ]
    )
    _realtime_cache["timestamp"] = time.time()

    ak_mock = MagicMock()

    with patch.dict(sys.modules, {"akshare": ak_mock}):
        stats = fetcher.get_market_stats()

    assert stats == {
        "up_count": 1,
        "down_count": 1,
        "flat_count": 1,
        "limit_up_count": 1,
        "limit_down_count": 1,
        "total_amount": 6.0,
    }
    ak_mock.stock_market_activity_legu.assert_not_called()
