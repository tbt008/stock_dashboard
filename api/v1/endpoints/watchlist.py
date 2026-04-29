# -*- coding: utf-8 -*-
"""Database-backed watchlist endpoints."""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException

from api.v1.schemas.common import ErrorResponse
from api.v1.schemas.watchlist import (
    WatchlistItemResponse,
    WatchlistListResponse,
    WatchlistUpsertRequest,
)
from src.services.watchlist_service import WatchlistService

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get(
    "",
    response_model=WatchlistListResponse,
    responses={
        200: {"description": "数据库自选股列表"},
        500: {"description": "服务端错误", "model": ErrorResponse},
    },
    summary="获取自选股列表",
)
def list_watchlist() -> WatchlistListResponse:
    try:
        items = WatchlistService().list_items()
        return WatchlistListResponse(
            items=[WatchlistItemResponse(**item) for item in items],
            total=len(items),
        )
    except Exception as exc:
        logger.error("获取自选股列表失败: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "watchlist_list_failed",
                "message": "获取自选股列表失败",
            },
        ) from exc


@router.post(
    "",
    response_model=WatchlistItemResponse,
    responses={
        200: {"description": "自选股已写入数据库"},
        400: {"description": "请求参数错误", "model": ErrorResponse},
        500: {"description": "服务端错误", "model": ErrorResponse},
    },
    summary="新增或更新自选股",
)
def upsert_watchlist_item(request: WatchlistUpsertRequest) -> WatchlistItemResponse:
    try:
        item = WatchlistService().add_stock(request.stock_code, request.stock_name)
        return WatchlistItemResponse(**item)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": str(exc),
            },
        ) from exc
    except Exception as exc:
        logger.error("写入自选股失败: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "watchlist_upsert_failed",
                "message": "写入自选股失败",
            },
        ) from exc


@router.delete(
    "/{stock_code}",
    responses={
        200: {"description": "自选股已删除"},
        400: {"description": "请求参数错误", "model": ErrorResponse},
        500: {"description": "服务端错误", "model": ErrorResponse},
    },
    summary="删除自选股",
)
def delete_watchlist_item(stock_code: str) -> dict:
    try:
        deleted = WatchlistService().remove_stock(stock_code)
        return {"deleted": deleted}
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": str(exc),
            },
        ) from exc
    except Exception as exc:
        logger.error("删除自选股失败: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "watchlist_delete_failed",
                "message": "删除自选股失败",
            },
        ) from exc
