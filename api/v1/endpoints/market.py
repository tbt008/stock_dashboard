# -*- coding: utf-8 -*-
"""Market overview endpoints."""

from fastapi import APIRouter, Query

from api.v1.schemas.market import MarketOverviewResponse
from src.services.market_overview_service import MarketOverviewService


router = APIRouter()


@router.get(
    "/overview",
    response_model=MarketOverviewResponse,
    summary="获取首页市场总览",
    description="为 Web 首页返回大盘总览、板块热度和入场建议。",
)
def get_market_overview(
    region: str = Query("cn", pattern="^(cn|us)$", description="市场区域"),
) -> MarketOverviewResponse:
    service = MarketOverviewService()
    payload = service.get_overview(region=region)
    return MarketOverviewResponse(**payload)
