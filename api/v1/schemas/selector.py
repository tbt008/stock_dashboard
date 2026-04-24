# -*- coding: utf-8 -*-
"""
===================================
选股模块相关模型
===================================

职责：
1. 定义选股请求模型
2. 定义选股结果模型
"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class StockSelectionRequest(BaseModel):
    """Stock selector request parameters."""

    stock_codes: Optional[List[str]] = Field(
        None,
        description="待筛选的股票池；为空时可回退到当前 STOCK_LIST",
        example=["600519", "000001", "AAPL"],
    )
    top_n: int = Field(
        10,
        description="返回候选数量上限",
        ge=1,
        le=50,
    )
    min_score: int = Field(
        60,
        description="最小入选分数（0-100）",
        ge=0,
        le=100,
    )
    days: int = Field(
        120,
        description="每只股票拉取的历史日线天数",
        ge=60,
        le=365,
    )
    include_watchlist: bool = Field(
        True,
        description="当 stock_codes 为空时，是否回退到当前自选股列表 STOCK_LIST",
    )
    include_realtime: bool = Field(
        True,
        description="是否补充实时行情字段（当前价、涨跌幅、实时来源）",
    )

    class Config:
        json_schema_extra = {
            "example": {
                "stock_codes": ["600519", "000001", "AAPL"],
                "top_n": 10,
                "min_score": 60,
                "days": 120,
                "include_watchlist": True,
                "include_realtime": True,
            }
        }


class StockSelectionMeta(BaseModel):
    """Selection summary metadata."""

    source: str = Field(..., description="股票池来源：request / watchlist")
    requested_count: int = Field(..., description="请求侧原始股票数量")
    resolved_count: int = Field(..., description="解析去重后的股票数量")
    evaluated_count: int = Field(..., description="完成技术分析的股票数量")
    candidate_count: int = Field(..., description="最终入选数量")
    excluded_count: int = Field(..., description="被排除数量")
    top_n: int = Field(..., description="候选数量上限")
    min_score: int = Field(..., description="最小入选分数")


class StockSelectionItem(BaseModel):
    """Single selector candidate item."""

    stock_code: str = Field(..., description="股票代码")
    stock_name: Optional[str] = Field(None, description="股票名称")
    score: int = Field(..., description="综合评分（0-100）")
    recommendation: str = Field(..., description="候选分组标签")
    buy_signal: str = Field(..., description="买入信号")
    trend_status: str = Field(..., description="趋势状态")
    trend_strength: float = Field(..., description="趋势强度")
    ma_alignment: str = Field(..., description="均线排列说明")
    current_price: Optional[float] = Field(None, description="当前价")
    change_pct: Optional[float] = Field(None, description="涨跌幅（%）")
    bias_ma5: Optional[float] = Field(None, description="相对 MA5 的乖离率（%）")
    volume_ratio_5d: Optional[float] = Field(None, description="相对 5 日均量的量比")
    buy_zone_low: Optional[float] = Field(None, description="建议买点区间下沿")
    buy_zone_high: Optional[float] = Field(None, description="建议买点区间上沿")
    stop_loss: Optional[float] = Field(None, description="建议止损位")
    take_profit: Optional[float] = Field(None, description="建议止盈位")
    support_levels: List[float] = Field(default_factory=list, description="支撑位列表")
    resistance_levels: List[float] = Field(default_factory=list, description="压力位列表")
    reasons: List[str] = Field(default_factory=list, description="入选理由")
    risks: List[str] = Field(default_factory=list, description="主要风险")
    daily_source: Optional[str] = Field(None, description="日线数据来源")
    realtime_source: Optional[str] = Field(None, description="实时行情来源")


class StockSelectionExcludedItem(BaseModel):
    """Excluded stock item with reason."""

    input_value: Optional[str] = Field(None, description="原始输入值")
    stock_code: Optional[str] = Field(None, description="解析出的股票代码")
    reason: str = Field(..., description="排除原因")


class StockSelectionResponse(BaseModel):
    """Stock selector response."""

    meta: StockSelectionMeta = Field(..., description="选股摘要")
    items: List[StockSelectionItem] = Field(default_factory=list, description="最终候选清单")
    excluded: List[StockSelectionExcludedItem] = Field(default_factory=list, description="排除项")
