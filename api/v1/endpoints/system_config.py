# -*- coding: utf-8 -*-
"""System configuration endpoints."""

from __future__ import annotations

import logging
import os

from fastapi import APIRouter, Depends, HTTPException, Query

from api.deps import get_system_config_service
from api.v1.schemas.common import ErrorResponse
from api.v1.schemas.system_config import (
    SystemConfigInsightsResponse,
    DiscoverLLMChannelModelsRequest,
    DiscoverLLMChannelModelsResponse,
    ExportSystemConfigResponse,
    ImportSystemConfigRequest,
    SystemConfigConflictResponse,
    SystemConfigResponse,
    SystemConfigSchemaResponse,
    SystemConfigValidationErrorResponse,
    TestLLMChannelRequest,
    TestLLMChannelResponse,
    UpdateSystemConfigRequest,
    UpdateSystemConfigResponse,
    ValidateSystemConfigRequest,
    ValidateSystemConfigResponse,
)
from src.agent.executor import (
    AGENT_SYSTEM_PROMPT,
    CHAT_SYSTEM_PROMPT,
    LEGACY_DEFAULT_AGENT_SYSTEM_PROMPT,
    LEGACY_DEFAULT_CHAT_SYSTEM_PROMPT,
    _build_language_section,
)
from src.agent.factory import resolve_skill_prompt_state
from src.agent.skills.defaults import get_primary_default_skill_id
from src.config import (
    get_config as get_runtime_config,
    get_effective_agent_models_to_try,
    get_effective_agent_primary_model,
)
from src.core.market_strategy import get_market_strategy_blueprint
from src.market_context import get_market_guidelines, get_market_role
from src.services.system_config_service import (
    ConfigConflictError,
    ConfigImportError,
    ConfigValidationError,
    SystemConfigService,
)

logger = logging.getLogger(__name__)

router = APIRouter()


def _ensure_desktop_mode() -> None:
    """Restrict desktop backup/restore endpoints to desktop runtime only."""
    if os.getenv("DSA_DESKTOP_MODE", "").strip().lower() != "true":
        raise HTTPException(
            status_code=403,
            detail={
                "error": "desktop_only_feature",
                "message": "This endpoint is only available in desktop mode",
            },
        )


def _sort_skills(skills: list[object]) -> list[object]:
    """Sort skills the same way as selector / API views."""
    return sorted(
        skills,
        key=lambda skill: (
            int(getattr(skill, "default_priority", 100)),
            str(getattr(skill, "display_name", "") or getattr(skill, "name", "")),
            str(getattr(skill, "name", "")),
        ),
    )


def _serialize_skill(skill: object, *, active_skill_ids: set[str], default_skill_id: str) -> dict:
    """Convert a skill object into overview payload shape."""
    skill_id = str(getattr(skill, "name", "")).strip()
    default_priority = getattr(skill, "default_priority", None)
    try:
        normalized_priority = int(default_priority) if default_priority is not None else None
    except (TypeError, ValueError):
        normalized_priority = None

    return {
        "id": skill_id,
        "name": str(getattr(skill, "display_name", "") or skill_id),
        "description": str(getattr(skill, "description", "") or ""),
        "source": str(getattr(skill, "source", "") or "") or None,
        "category": str(getattr(skill, "category", "") or "") or None,
        "market_regimes": [
            str(item).strip()
            for item in (getattr(skill, "market_regimes", None) or [])
            if str(item).strip()
        ],
        "default_priority": normalized_priority,
        "is_active": bool(getattr(skill, "enabled", False)) or skill_id in active_skill_ids,
        "is_default": skill_id == default_skill_id,
        "is_default_router": bool(getattr(skill, "default_router", False)),
        "user_invocable": bool(getattr(skill, "user_invocable", True)),
    }


def _build_prompt_preview(
    *,
    preview_id: str,
    title: str,
    mode: str,
    market: str,
    stock_code: str,
    prompt_state,
    report_language: str,
) -> dict:
    """Render one resolved system prompt preview."""
    skills_section = ""
    if prompt_state.skill_instructions:
        skills_section = f"## 激活的交易技能\n\n{prompt_state.skill_instructions}"

    default_skill_policy_section = ""
    if prompt_state.default_skill_policy:
        default_skill_policy_section = f"\n{prompt_state.default_skill_policy}\n"

    if mode == "chat":
        prompt_template = (
            LEGACY_DEFAULT_CHAT_SYSTEM_PROMPT
            if prompt_state.use_legacy_default_prompt
            else CHAT_SYSTEM_PROMPT
        )
    else:
        prompt_template = (
            LEGACY_DEFAULT_AGENT_SYSTEM_PROMPT
            if prompt_state.use_legacy_default_prompt
            else AGENT_SYSTEM_PROMPT
        )

    return {
        "id": preview_id,
        "title": title,
        "mode": mode,
        "market": market,
        "report_language": report_language,
        "template_mode": "legacy" if prompt_state.use_legacy_default_prompt else "skill_aware",
        "content": prompt_template.format(
            market_role=get_market_role(stock_code, report_language),
            market_guidelines=get_market_guidelines(stock_code, report_language),
            default_skill_policy_section=default_skill_policy_section,
            skills_section=skills_section,
            language_section=_build_language_section(
                report_language,
                chat_mode=(mode == "chat"),
            ),
        ),
    }


def _build_market_blueprint_payload(region: str) -> dict:
    """Serialize one market strategy blueprint."""
    blueprint = get_market_strategy_blueprint(region)
    return {
        "region": blueprint.region,
        "title": blueprint.title,
        "positioning": blueprint.positioning,
        "principles": list(blueprint.principles),
        "dimensions": [
            {
                "name": dimension.name,
                "objective": dimension.objective,
                "checkpoints": list(dimension.checkpoints),
            }
            for dimension in blueprint.dimensions
        ],
        "action_framework": list(blueprint.action_framework),
    }


def _build_runtime_highlights(config, prompt_state) -> list[dict]:
    """Build human-readable runtime highlight cards."""
    agent_availability = config.get_agent_availability()
    active_skill_ids = [
        str(skill_id).strip()
        for skill_id in (prompt_state.skills_to_activate or [])
        if str(skill_id).strip()
    ]
    effective_agent_models = get_effective_agent_models_to_try(config)

    return [
        {
            "key": "agent_availability",
            "label": "Agent 可用性",
            "value": "enabled" if agent_availability.get("enabled") else "disabled",
            "description": str(agent_availability.get("reason", "enabled")),
        },
        {
            "key": "agent_arch",
            "label": "Agent 架构",
            "value": str(getattr(config, "agent_arch", "single") or "single"),
            "description": "single / multi",
        },
        {
            "key": "agent_orchestrator_mode",
            "label": "编排模式",
            "value": str(getattr(config, "agent_orchestrator_mode", "standard") or "standard"),
            "description": "quick / standard / full / specialist",
        },
        {
            "key": "agent_skill_routing",
            "label": "技能路由",
            "value": str(getattr(config, "agent_skill_routing", "auto") or "auto"),
            "description": "auto / manual",
        },
        {
            "key": "agent_max_steps",
            "label": "最大步数",
            "value": str(getattr(config, "agent_max_steps", "")),
            "description": "单次 Agent 推理步数上限",
        },
        {
            "key": "report_language",
            "label": "报告语言",
            "value": str(getattr(config, "report_language", "zh") or "zh"),
            "description": "zh / en",
        },
        {
            "key": "news_strategy_profile",
            "label": "新闻策略档位",
            "value": str(getattr(config, "news_strategy_profile", "short") or "short"),
            "description": f"effective window: {config.get_effective_news_window_days()} day(s)",
        },
        {
            "key": "llm_models_source",
            "label": "模型来源",
            "value": str(getattr(config, "llm_models_source", "legacy_env") or "legacy_env"),
            "description": "legacy_env / channels / litellm_config",
        },
        {
            "key": "primary_model",
            "label": "主模型",
            "value": str(getattr(config, "litellm_model", "") or "未配置"),
            "description": "全局 primary model",
        },
        {
            "key": "agent_primary_model",
            "label": "Agent 主模型",
            "value": get_effective_agent_primary_model(config) or "未配置",
            "description": "Agent 运行时实际主模型",
        },
        {
            "key": "agent_model_try_order",
            "label": "Agent 尝试顺序",
            "value": ", ".join(effective_agent_models) if effective_agent_models else "未配置",
            "description": "primary + fallback models",
        },
        {
            "key": "active_skills",
            "label": "激活技能",
            "value": ", ".join(active_skill_ids) if active_skill_ids else "无",
            "description": "当前默认注入到 Agent prompt 的技能",
        },
    ]


def _build_config_snapshot(config_payload: dict, schema_payload: dict) -> list[dict]:
    """Mask sensitive values and group config into read-only categories."""
    category_meta = {
        item["category"]: {
            "title": item["title"],
            "description": item.get("description"),
            "display_order": item.get("display_order", 999),
        }
        for item in schema_payload.get("categories", [])
    }
    grouped_items: dict[str, list[dict]] = {}

    for item in config_payload.get("items", []):
        schema = item.get("schema") or {}
        category = str(schema.get("category", "uncategorized") or "uncategorized")
        is_sensitive = bool(schema.get("is_sensitive", False))
        is_configured = bool(item.get("raw_value_exists", False))
        raw_value = str(item.get("value", "") or "")
        display_value = raw_value
        if is_sensitive:
            display_value = "已配置" if is_configured else "未配置"

        grouped_items.setdefault(category, []).append(
            {
                "key": item["key"],
                "title": schema.get("title"),
                "description": schema.get("description"),
                "category": category,
                "value": display_value,
                "is_sensitive": is_sensitive,
                "is_configured": is_configured,
                "data_type": schema.get("data_type"),
                "ui_control": schema.get("ui_control"),
                "_display_order": schema.get("display_order", 9999),
            }
        )

    snapshot_categories: list[dict] = []
    for category, items in grouped_items.items():
        sorted_items = sorted(
            items,
            key=lambda item: (item.get("_display_order", 9999), item["key"]),
        )
        for item in sorted_items:
            item.pop("_display_order", None)

        meta = category_meta.get(
            category,
            {
                "title": category.replace("_", " ").title(),
                "description": None,
                "display_order": 999,
            },
        )
        snapshot_categories.append(
            {
                "category": category,
                "title": meta["title"],
                "description": meta.get("description"),
                "items": sorted_items,
                "_display_order": meta.get("display_order", 999),
            }
        )

    snapshot_categories.sort(
        key=lambda item: (item.get("_display_order", 999), item["title"]),
    )
    for item in snapshot_categories:
        item.pop("_display_order", None)
    return snapshot_categories


@router.get(
    "/config",
    response_model=SystemConfigResponse,
    responses={
        200: {"description": "Configuration loaded"},
        401: {"description": "Unauthorized", "model": ErrorResponse},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Get system configuration",
    description="Read current configuration from .env and return raw values.",
)
def get_system_config(
    include_schema: bool = Query(True, description="Whether to include schema metadata"),
    service: SystemConfigService = Depends(get_system_config_service),
) -> SystemConfigResponse:
    """Load and return current system configuration."""
    try:
        payload = service.get_config(include_schema=include_schema)
        return SystemConfigResponse.model_validate(payload)
    except Exception as exc:
        logger.error("Failed to load system configuration: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to load system configuration",
            },
        )


@router.get(
    "/config/insights",
    response_model=SystemConfigInsightsResponse,
    responses={
        200: {"description": "Config insights loaded"},
        401: {"description": "Unauthorized", "model": ErrorResponse},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Get system configuration insights",
    description=(
        "Return a read-only overview of effective runtime config, including "
        "prompt previews, active skills, strategy blueprints, and masked config snapshots."
    ),
)
def get_system_config_insights(
    service: SystemConfigService = Depends(get_system_config_service),
) -> SystemConfigInsightsResponse:
    """Return aggregated config overview data for the frontend config overview page."""
    try:
        config_payload = service.get_config(include_schema=True)
        schema_payload = service.get_schema()
        runtime_config = get_runtime_config()
        prompt_state = resolve_skill_prompt_state(runtime_config)

        skill_catalog = _sort_skills(list(prompt_state.skill_manager.list_skills()))
        default_skill_id = get_primary_default_skill_id(skill_catalog)
        active_skill_ids = {
            str(getattr(skill, "name", "")).strip()
            for skill in prompt_state.skill_manager.list_active_skills()
            if str(getattr(skill, "name", "")).strip()
        }
        available_skills = [
            _serialize_skill(
                skill,
                active_skill_ids=active_skill_ids,
                default_skill_id=default_skill_id,
            )
            for skill in skill_catalog
            if bool(getattr(skill, "user_invocable", True))
        ]
        active_skills = [
            _serialize_skill(
                skill,
                active_skill_ids=active_skill_ids,
                default_skill_id=default_skill_id,
            )
            for skill in _sort_skills(list(prompt_state.skill_manager.list_active_skills()))
        ]
        policy_blocks = [
            {
                "id": "default_trading_policy",
                "title": "默认交易基线",
                "description": "仅在未显式指定技能时参与默认风险与节奏约束",
                "content": prompt_state.default_skill_policy,
            },
            {
                "id": "technical_skill_policy",
                "title": "技术分析基线",
                "description": "多 Agent 技术分析路径共享的默认约束",
                "content": prompt_state.technical_skill_policy,
            },
            {
                "id": "active_skill_instructions",
                "title": "激活技能说明",
                "description": "当前实际注入 Agent system prompt 的技能说明",
                "content": prompt_state.skill_instructions,
            },
        ]
        policy_blocks = [item for item in policy_blocks if item["content"]]
        report_language = str(getattr(runtime_config, "report_language", "zh") or "zh")

        payload = {
            "config_version": config_payload["config_version"],
            "updated_at": config_payload.get("updated_at"),
            "runtime_highlights": _build_runtime_highlights(runtime_config, prompt_state),
            "policy_blocks": policy_blocks,
            "prompt_previews": [
                _build_prompt_preview(
                    preview_id="analysis_cn",
                    title="A 股分析 Prompt",
                    mode="analysis",
                    market="cn",
                    stock_code="600519",
                    prompt_state=prompt_state,
                    report_language=report_language,
                ),
                _build_prompt_preview(
                    preview_id="chat_cn",
                    title="A 股对话 Prompt",
                    mode="chat",
                    market="cn",
                    stock_code="600519",
                    prompt_state=prompt_state,
                    report_language=report_language,
                ),
                _build_prompt_preview(
                    preview_id="analysis_us",
                    title="美股分析 Prompt",
                    mode="analysis",
                    market="us",
                    stock_code="AAPL",
                    prompt_state=prompt_state,
                    report_language=report_language,
                ),
                _build_prompt_preview(
                    preview_id="chat_us",
                    title="美股对话 Prompt",
                    mode="chat",
                    market="us",
                    stock_code="AAPL",
                    prompt_state=prompt_state,
                    report_language=report_language,
                ),
            ],
            "active_skills": active_skills,
            "available_skills": available_skills,
            "market_blueprints": [
                _build_market_blueprint_payload("cn"),
                _build_market_blueprint_payload("us"),
            ],
            "config_snapshot": _build_config_snapshot(config_payload, schema_payload),
        }
        return SystemConfigInsightsResponse.model_validate(payload)
    except Exception as exc:
        logger.error("Failed to load system configuration insights: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to load system configuration insights",
            },
        )


@router.put(
    "/config",
    response_model=UpdateSystemConfigResponse,
    responses={
        200: {"description": "Configuration updated"},
        400: {"description": "Validation failed", "model": SystemConfigValidationErrorResponse},
        409: {"description": "Version conflict", "model": SystemConfigConflictResponse},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Update system configuration",
    description="Update key-value pairs in .env. Mask token preserves existing secret values.",
)
def update_system_config(
    request: UpdateSystemConfigRequest,
    service: SystemConfigService = Depends(get_system_config_service),
) -> UpdateSystemConfigResponse:
    """Validate and persist system configuration updates."""
    try:
        payload = service.update(
            config_version=request.config_version,
            items=[item.model_dump() for item in request.items],
            mask_token=request.mask_token,
            reload_now=request.reload_now,
        )
        return UpdateSystemConfigResponse.model_validate(payload)
    except ConfigValidationError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_failed",
                "message": "System configuration validation failed",
                "issues": exc.issues,
            },
        )
    except ConfigConflictError as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "config_version_conflict",
                "message": "Configuration has changed, please reload and retry",
                "current_config_version": exc.current_version,
            },
        )
    except Exception as exc:
        logger.error("Failed to update system configuration: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to update system configuration",
            },
        )


@router.get(
    "/config/export",
    response_model=ExportSystemConfigResponse,
    responses={
        200: {"description": "Desktop env exported"},
        401: {"description": "Unauthorized", "model": ErrorResponse},
        403: {"description": "Desktop mode only", "model": ErrorResponse},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Export desktop env backup",
    description="Desktop-only endpoint that returns the raw saved .env content.",
)
def export_desktop_system_config(
    service: SystemConfigService = Depends(get_system_config_service),
) -> ExportSystemConfigResponse:
    """Export the active `.env` file for desktop backup."""
    _ensure_desktop_mode()
    try:
        payload = service.export_desktop_env()
        return ExportSystemConfigResponse.model_validate(payload)
    except Exception as exc:
        logger.error("Failed to export desktop system configuration: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to export desktop system configuration",
            },
        )


@router.post(
    "/config/import",
    response_model=UpdateSystemConfigResponse,
    responses={
        200: {"description": "Desktop env imported"},
        400: {
            "description": "Import failed",
            "content": {
                "application/json": {
                    "schema": {
                        "anyOf": [
                            {"$ref": "#/components/schemas/ErrorResponse"},
                            {"$ref": "#/components/schemas/SystemConfigValidationErrorResponse"},
                        ]
                    }
                }
            },
        },
        401: {"description": "Unauthorized", "model": ErrorResponse},
        403: {"description": "Desktop mode only", "model": ErrorResponse},
        409: {"description": "Version conflict", "model": SystemConfigConflictResponse},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Import desktop env backup",
    description="Desktop-only endpoint that merges raw .env text into the saved configuration.",
)
def import_desktop_system_config(
    request: ImportSystemConfigRequest,
    service: SystemConfigService = Depends(get_system_config_service),
) -> UpdateSystemConfigResponse:
    """Import a desktop `.env` backup into the active config."""
    _ensure_desktop_mode()
    try:
        payload = service.import_desktop_env(
            config_version=request.config_version,
            content=request.content,
            reload_now=request.reload_now,
        )
        return UpdateSystemConfigResponse.model_validate(payload)
    except ConfigImportError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "invalid_import_file",
                "message": exc.message,
            },
        )
    except ConfigValidationError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_failed",
                "message": "System configuration validation failed",
                "issues": exc.issues,
            },
        )
    except ConfigConflictError as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "config_version_conflict",
                "message": "Configuration has changed, please reload and retry",
                "current_config_version": exc.current_version,
            },
        )
    except Exception as exc:
        logger.error("Failed to import desktop system configuration: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to import desktop system configuration",
            },
        )


@router.post(
    "/config/validate",
    response_model=ValidateSystemConfigResponse,
    responses={
        200: {"description": "Validation completed"},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Validate system configuration",
    description="Validate submitted configuration values without writing to .env.",
)
def validate_system_config(
    request: ValidateSystemConfigRequest,
    service: SystemConfigService = Depends(get_system_config_service),
) -> ValidateSystemConfigResponse:
    """Run pre-save validation only."""
    try:
        payload = service.validate(items=[item.model_dump() for item in request.items])
        return ValidateSystemConfigResponse.model_validate(payload)
    except Exception as exc:
        logger.error("Failed to validate system configuration: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to validate system configuration",
            },
        )


@router.post(
    "/config/llm/test-channel",
    response_model=TestLLMChannelResponse,
    responses={
        200: {"description": "Channel test completed"},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Test one LLM channel",
    description="Run a minimal LLM request against one unsaved or saved channel definition.",
)
def test_llm_channel(
    request: TestLLMChannelRequest,
    service: SystemConfigService = Depends(get_system_config_service),
) -> TestLLMChannelResponse:
    """Validate and test one channel definition without writing `.env`."""
    try:
        payload = service.test_llm_channel(
            name=request.name,
            protocol=request.protocol,
            base_url=request.base_url,
            api_key=request.api_key,
            models=request.models,
            enabled=request.enabled,
            timeout_seconds=request.timeout_seconds,
        )
        return TestLLMChannelResponse.model_validate(payload)
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "validation_error",
                "message": str(exc),
            },
        )
    except Exception as exc:
        logger.error("Failed to test LLM channel: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to test LLM channel",
            },
        )


@router.post(
    "/config/llm/discover-models",
    response_model=DiscoverLLMChannelModelsResponse,
    responses={
        200: {"description": "Model discovery completed"},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Discover models for one LLM channel",
    description="Call one unsaved or saved channel's `/models` endpoint and return discovered model IDs.",
)
def discover_llm_channel_models(
    request: DiscoverLLMChannelModelsRequest,
    service: SystemConfigService = Depends(get_system_config_service),
) -> DiscoverLLMChannelModelsResponse:
    """Discover models for one channel definition without writing `.env`."""
    try:
        payload = service.discover_llm_channel_models(
            name=request.name,
            protocol=request.protocol,
            base_url=request.base_url,
            api_key=request.api_key,
            models=request.models,
            timeout_seconds=request.timeout_seconds,
        )
        return DiscoverLLMChannelModelsResponse.model_validate(payload)
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "validation_error",
                "message": str(exc),
            },
        )
    except Exception as exc:
        logger.error("Failed to discover LLM channel models: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to discover LLM channel models",
            },
        )


@router.get(
    "/config/schema",
    response_model=SystemConfigSchemaResponse,
    responses={
        200: {"description": "Schema loaded"},
        500: {"description": "Internal server error", "model": ErrorResponse},
    },
    summary="Get system configuration schema",
    description="Return categorized field metadata used for dynamic settings form rendering.",
)
def get_system_config_schema(
    service: SystemConfigService = Depends(get_system_config_service),
) -> SystemConfigSchemaResponse:
    """Return schema metadata for system configuration fields."""
    try:
        payload = service.get_schema()
        return SystemConfigSchemaResponse.model_validate(payload)
    except Exception as exc:
        logger.error("Failed to load system configuration schema: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "internal_error",
                "message": "Failed to load system configuration schema",
            },
        )
