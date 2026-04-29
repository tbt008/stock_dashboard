# -*- coding: utf-8 -*-
"""
Pydantic schemas for stock-related API responses.
"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class StockQuote(BaseModel):
    """Latest quote snapshot."""

    stock_code: str = Field(..., description="Stock code")
    stock_name: Optional[str] = Field(None, description="Stock name")
    current_price: float = Field(..., description="Current price")
    change: Optional[float] = Field(None, description="Absolute price change")
    change_percent: Optional[float] = Field(None, description="Price change percent")
    open: Optional[float] = Field(None, description="Open price")
    high: Optional[float] = Field(None, description="High price")
    low: Optional[float] = Field(None, description="Low price")
    prev_close: Optional[float] = Field(None, description="Previous close")
    volume: Optional[float] = Field(None, description="Volume")
    amount: Optional[float] = Field(None, description="Turnover amount")
    update_time: Optional[str] = Field(None, description="Update timestamp")

    class Config:
        json_schema_extra = {
            "example": {
                "stock_code": "600519",
                "stock_name": "贵州茅台",
                "current_price": 1800.0,
                "change": 15.0,
                "change_percent": 0.84,
                "open": 1785.0,
                "high": 1810.0,
                "low": 1780.0,
                "prev_close": 1785.0,
                "volume": 10000000,
                "amount": 18000000000,
                "update_time": "2024-01-01T15:00:00",
            }
        }


class KLineData(BaseModel):
    """Daily OHLCV point."""

    date: str = Field(..., description="Trading date")
    open: float = Field(..., description="Open price")
    high: float = Field(..., description="High price")
    low: float = Field(..., description="Low price")
    close: float = Field(..., description="Close price")
    volume: Optional[float] = Field(None, description="Volume")
    amount: Optional[float] = Field(None, description="Turnover amount")
    change_percent: Optional[float] = Field(None, description="Price change percent")

    class Config:
        json_schema_extra = {
            "example": {
                "date": "2024-01-01",
                "open": 1785.0,
                "high": 1810.0,
                "low": 1780.0,
                "close": 1800.0,
                "volume": 10000000,
                "amount": 18000000000,
                "change_percent": 0.84,
            }
        }


class StockIntradayPoint(BaseModel):
    """Intraday bar/point."""

    timestamp: str = Field(..., description="Bar timestamp")
    open: Optional[float] = Field(None, description="Open price")
    high: Optional[float] = Field(None, description="High price")
    low: Optional[float] = Field(None, description="Low price")
    close: float = Field(..., description="Close or last price")
    volume: Optional[float] = Field(None, description="Volume")
    amount: Optional[float] = Field(None, description="Turnover amount")
    average_price: Optional[float] = Field(None, description="Average price when available")
    change_percent: Optional[float] = Field(
        None,
        description="Change percent versus baseline price",
    )


class StockIntradayResponse(BaseModel):
    """Latest intraday session response."""

    stock_code: str = Field(..., description="Stock code")
    stock_name: Optional[str] = Field(None, description="Stock name")
    market: str = Field(..., description="Market tag: cn / hk / us")
    period: str = Field(..., description="Intraday period in minutes")
    source: Optional[str] = Field(None, description="Upstream data source label")
    session_date: Optional[str] = Field(None, description="Latest available session date")
    baseline_price: Optional[float] = Field(None, description="Reference price for change calculation")
    update_time: Optional[str] = Field(None, description="Response generation time")
    points: List[StockIntradayPoint] = Field(default_factory=list, description="Intraday points")

    class Config:
        json_schema_extra = {
            "example": {
                "stock_code": "600519",
                "stock_name": "贵州茅台",
                "market": "cn",
                "period": "1",
                "source": "akshare_eastmoney_cn",
                "session_date": "2026-04-22",
                "baseline_price": 1785.0,
                "update_time": "2026-04-22T15:10:00",
                "points": [
                    {
                        "timestamp": "2026-04-22T09:30:00",
                        "open": 1786.0,
                        "high": 1788.0,
                        "low": 1785.5,
                        "close": 1787.8,
                        "volume": 12000,
                        "amount": 21453600,
                        "average_price": 1786.9,
                        "change_percent": 0.16,
                    }
                ],
            }
        }


class StockMonitorPoint(BaseModel):
    """盯盘图表数据点"""

    timestamp: str = Field(..., description="时间戳")
    label: str = Field(..., description="图表显示标签")
    open: float = Field(..., description="开盘价")
    high: float = Field(..., description="最高价")
    low: float = Field(..., description="最低价")
    close: float = Field(..., description="收盘/现价")
    volume: Optional[float] = Field(None, description="成交量")
    amount: Optional[float] = Field(None, description="成交额")
    average: Optional[float] = Field(None, description="均价/均线")


class StockMonitorResponse(BaseModel):
    """盯盘聚合响应"""

    stock_code: str = Field(..., description="股票代码")
    stock_name: Optional[str] = Field(None, description="股票名称")
    market: str = Field(..., description="市场标识")
    granularity: str = Field(..., description="周期粒度")
    source: Optional[str] = Field(None, description="主数据源")
    quote: Optional[StockQuote] = Field(None, description="实时行情")
    data: List[StockMonitorPoint] = Field(default_factory=list, description="图表数据")
    update_time: Optional[str] = Field(None, description="更新时间")


class ExtractItem(BaseModel):
    """Single stock extraction result."""

    code: Optional[str] = Field(None, description="Extracted stock code")
    name: Optional[str] = Field(None, description="Extracted stock name")
    confidence: str = Field("medium", description="Confidence: high / medium / low")


class ExtractFromImageResponse(BaseModel):
    """Image/text stock extraction response."""

    codes: List[str] = Field(..., description="Unique extracted stock codes")
    items: List[ExtractItem] = Field(default_factory=list, description="Detailed extraction items")
    raw_text: Optional[str] = Field(None, description="Raw LLM output for debugging")


class StockHistoryResponse(BaseModel):
    """Daily history response."""

    stock_code: str = Field(..., description="Stock code")
    stock_name: Optional[str] = Field(None, description="Stock name")
    period: str = Field(..., description="History period")
    data: List[KLineData] = Field(default_factory=list, description="Daily K-line data")

    class Config:
        json_schema_extra = {
            "example": {
                "stock_code": "600519",
                "stock_name": "贵州茅台",
                "period": "daily",
                "data": [],
            }
        }
