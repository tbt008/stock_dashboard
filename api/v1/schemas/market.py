# -*- coding: utf-8 -*-
"""Market overview response schemas."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class MarketIndexItem(BaseModel):
    code: str = Field(..., description="指数代码")
    name: str = Field(..., description="指数名称")
    current: float = Field(0.0, description="最新点位")
    change: float = Field(0.0, description="涨跌点数")
    change_pct: float = Field(0.0, description="涨跌幅")
    open: float = Field(0.0, description="开盘点位")
    high: float = Field(0.0, description="最高点位")
    low: float = Field(0.0, description="最低点位")
    volume: float = Field(0.0, description="成交量")
    amount: float = Field(0.0, description="成交额")
    amplitude: float = Field(0.0, description="振幅")


class MarketSectorItem(BaseModel):
    name: str = Field(..., description="板块名称")
    change_pct: float = Field(0.0, description="涨跌幅")


class MarketInsight(BaseModel):
    sentiment_score: int = Field(..., description="市场情绪分")
    sentiment_label: str = Field(..., description="市场情绪标签")
    stance: str = Field(..., description="offensive/balanced/defensive")
    entry_advice: str = Field(..., description="是否适合入手的建议")
    position_hint: str = Field(..., description="仓位建议")
    dominant_sector: Optional[str] = Field(None, description="主力聚焦板块")
    summary: str = Field(..., description="首页摘要")
    signals: List[str] = Field(default_factory=list, description="关键市场信号")


class MarketOverviewResponse(BaseModel):
    date: str = Field(..., description="市场日期")
    region: str = Field(..., description="市场区域")
    update_time: str = Field(..., description="接口更新时间")
    indices: List[MarketIndexItem] = Field(default_factory=list, description="主要指数")
    up_count: int = Field(0, description="上涨家数")
    down_count: int = Field(0, description="下跌家数")
    flat_count: int = Field(0, description="平盘家数")
    limit_up_count: int = Field(0, description="涨停家数")
    broken_board_count: Optional[int] = Field(None, description="炸板家数")
    limit_down_count: int = Field(0, description="跌停家数")
    total_amount: float = Field(0.0, description="两市成交额，单位亿元")
    top_sectors: List[MarketSectorItem] = Field(default_factory=list, description="领涨板块")
    bottom_sectors: List[MarketSectorItem] = Field(default_factory=list, description="领跌板块")
    insight: MarketInsight = Field(..., description="首页洞察")
