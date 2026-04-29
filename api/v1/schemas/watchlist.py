# -*- coding: utf-8 -*-
"""Watchlist API schemas."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class WatchlistItemResponse(BaseModel):
    stock_code: str = Field(..., description="股票代码")
    stock_name: Optional[str] = Field(None, description="股票名称")
    created_at: Optional[str] = Field(None, description="创建时间")
    updated_at: Optional[str] = Field(None, description="更新时间")


class WatchlistListResponse(BaseModel):
    items: List[WatchlistItemResponse] = Field(default_factory=list)
    total: int = Field(0, ge=0)


class WatchlistUpsertRequest(BaseModel):
    stock_code: str = Field(..., min_length=1, max_length=32, description="股票代码或名称")
    stock_name: Optional[str] = Field(None, max_length=128, description="股票名称")
