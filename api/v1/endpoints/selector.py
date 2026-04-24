# -*- coding: utf-8 -*-
"""
===================================
选股接口
===================================

职责：
1. 提供 POST /api/v1/selector/run 选股接口
2. 基于现有趋势分析器输出候选股票列表
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException

from api.v1.schemas.common import ErrorResponse
from api.v1.schemas.selector import StockSelectionRequest, StockSelectionResponse
from src.services.stock_selector_service import StockSelectorService

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post(
    "/run",
    response_model=StockSelectionResponse,
    responses={
        200: {"description": "选股结果"},
        400: {"description": "请求参数错误", "model": ErrorResponse},
        500: {"description": "服务器错误", "model": ErrorResponse},
    },
    summary="执行选股筛选",
    description="对请求股票池或当前自选股列表执行批量技术筛选，返回适合买入的候选股票。",
)
def run_selector(request: StockSelectionRequest) -> StockSelectionResponse:
    """Run the stock selector on a requested universe or current watchlist."""

    if not request.stock_codes and not request.include_watchlist:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": "未提供 stock_codes，且 include_watchlist=false，无法确定股票池",
            },
        )

    service = StockSelectorService()
    try:
        payload = service.select_stocks(
            stock_codes=request.stock_codes,
            top_n=request.top_n,
            min_score=request.min_score,
            days=request.days,
            include_watchlist=request.include_watchlist,
            include_realtime=request.include_realtime,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": str(exc),
            },
        ) from exc
    except Exception as exc:
        logger.error("选股失败: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "selector_failed",
                "message": "选股执行失败",
            },
        ) from exc

    return StockSelectionResponse(**payload)
