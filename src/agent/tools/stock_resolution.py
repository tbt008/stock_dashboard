# -*- coding: utf-8 -*-
"""
Helpers for normalizing Hermes tool stock arguments.
"""

from __future__ import annotations

from typing import Optional, Tuple

from data_provider.base import canonical_stock_code, normalize_stock_code
from src.data.stock_mapping import STOCK_NAME_MAP
from src.services.name_to_code_resolver import resolve_name_to_code
from src.services.stock_code_utils import is_code_like


def resolve_stock_identity(
    *,
    stock_code: Optional[str] = None,
    stock_name: Optional[str] = None,
    query: Optional[str] = None,
    manager=None,
) -> Tuple[Optional[str], Optional[str]]:
    """Resolve mixed stock inputs into a canonical code/name pair."""
    code_candidate = (stock_code or "").strip()
    name_candidate = (stock_name or "").strip()
    query_candidate = (query or "").strip()

    resolved_code: Optional[str] = None
    for candidate in (code_candidate, name_candidate, query_candidate):
        if not candidate:
            continue
        resolved = resolve_name_to_code(candidate)
        if resolved:
            resolved_code = canonical_stock_code(normalize_stock_code(resolved))
            break
        if is_code_like(candidate):
            resolved_code = canonical_stock_code(normalize_stock_code(candidate))
            break

    resolved_name: Optional[str] = None
    for candidate in (name_candidate, query_candidate):
        if candidate and not is_code_like(candidate):
            resolved_name = candidate
            break

    if resolved_code and not resolved_name:
        resolved_name = STOCK_NAME_MAP.get(resolved_code)
        if not resolved_name and manager is not None:
            try:
                resolved_name = manager.get_stock_name(resolved_code, allow_realtime=False) or None
            except TypeError:
                try:
                    resolved_name = manager.get_stock_name(resolved_code) or None
                except Exception:
                    resolved_name = None
            except Exception:
                resolved_name = None

    if not resolved_name and code_candidate and not is_code_like(code_candidate):
        resolved_name = code_candidate

    return resolved_code, resolved_name
