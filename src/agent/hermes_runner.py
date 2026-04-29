# -*- coding: utf-8 -*-
"""Bridge the project's agent interface onto Hermes' core loop/runtime."""

from __future__ import annotations

import importlib.util
import json
import logging
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from src.agent.runner import RunLoopResult, serialize_tool_result
from src.agent.tools.registry import ToolRegistry
from src.config import (
    extra_litellm_params,
    get_api_keys_for_model,
    get_config,
    get_effective_agent_models_to_try,
    resolve_litellm_wire_model,
)

logger = logging.getLogger(__name__)

_HERMES_MODULE_NAME = "dsa_embedded_hermes_run_agent"
_HERMES_MODULE = None
_HERMES_AGENT_CLASS = None
_HERMES_IMPORT_LOCK = threading.Lock()
_BRIDGE_LOCAL = threading.local()
_ACTIVE_SESSION_BRIDGES: Dict[str, "_HermesToolBridge"] = {}
_ACTIVE_SESSION_BRIDGES_LOCK = threading.Lock()


@dataclass
class _HermesModelRuntime:
    requested_model: str
    wire_model: str
    runtime_model: str
    provider: str
    api_key: Optional[str]
    base_url: Optional[str]
    default_headers: Dict[str, str]
    reasoning_config: Optional[Dict[str, Any]]


@dataclass
class _HermesToolBridge:
    session_id: str
    tool_registry: ToolRegistry


def _hermes_root() -> Path:
    return Path(__file__).resolve().parents[2] / "hermes-agent-main"


def _ensure_hermes_import_paths() -> None:
    hermes_root = _hermes_root()
    if not hermes_root.exists():
        raise RuntimeError(f"Hermes source tree not found: {hermes_root}")

    hermes_root_str = str(hermes_root)
    if hermes_root_str not in sys.path:
        sys.path.insert(0, hermes_root_str)

    venv_site = hermes_root / ".venv" / "Lib" / "site-packages"
    if venv_site.exists():
        venv_site_str = str(venv_site)
        if venv_site_str not in sys.path:
            sys.path.insert(0, venv_site_str)


def _current_bridge(session_id: Optional[str] = None) -> Optional[_HermesToolBridge]:
    if session_id:
        with _ACTIVE_SESSION_BRIDGES_LOCK:
            bridge = _ACTIVE_SESSION_BRIDGES.get(session_id)
            if bridge is not None:
                return bridge
    return getattr(_BRIDGE_LOCAL, "bridge", None)


@contextmanager
def _activate_bridge(bridge: _HermesToolBridge):
    previous_bridge = getattr(_BRIDGE_LOCAL, "bridge", None)
    _BRIDGE_LOCAL.bridge = bridge
    with _ACTIVE_SESSION_BRIDGES_LOCK:
        _ACTIVE_SESSION_BRIDGES[bridge.session_id] = bridge
    try:
        yield
    finally:
        with _ACTIVE_SESSION_BRIDGES_LOCK:
            current = _ACTIVE_SESSION_BRIDGES.get(bridge.session_id)
            if current is bridge:
                _ACTIVE_SESSION_BRIDGES.pop(bridge.session_id, None)
        if previous_bridge is None:
            try:
                delattr(_BRIDGE_LOCAL, "bridge")
            except AttributeError:
                pass
        else:
            _BRIDGE_LOCAL.bridge = previous_bridge


def _bridge_get_tool_definitions(
    enabled_toolsets: Optional[List[str]] = None,
    disabled_toolsets: Optional[List[str]] = None,
    quiet_mode: bool = False,
) -> List[Dict[str, Any]]:
    del enabled_toolsets, disabled_toolsets, quiet_mode
    bridge = _current_bridge()
    if bridge is None:
        raise RuntimeError("Hermes tool bridge is not active")
    return bridge.tool_registry.to_openai_tools()


def _bridge_get_toolset_for_tool(tool_name: str) -> str:
    bridge = _current_bridge()
    if bridge is None:
        return "dsa"
    tool_def = bridge.tool_registry.get(tool_name)
    category = getattr(tool_def, "category", None) if tool_def else None
    return str(category or "dsa")


def _bridge_check_toolset_requirements() -> Dict[str, bool]:
    bridge = _current_bridge()
    if bridge is None:
        return {}
    categories = set()
    for tool_name in bridge.tool_registry.list_names():
        tool_def = bridge.tool_registry.get(tool_name)
        category = getattr(tool_def, "category", None)
        if category:
            categories.add(str(category))
    return {category: True for category in categories}


def _bridge_handle_function_call(
    function_name: str,
    function_args: Dict[str, Any],
    task_id: Optional[str] = None,
    tool_call_id: Optional[str] = None,
    session_id: Optional[str] = None,
    user_task: Optional[str] = None,
    enabled_tools: Optional[List[str]] = None,
    skip_pre_tool_call_hook: bool = False,
) -> str:
    del task_id, tool_call_id, user_task, enabled_tools, skip_pre_tool_call_hook
    bridge = _current_bridge(session_id=session_id)
    if bridge is None:
        return json.dumps({"error": "Hermes tool bridge is not active"}, ensure_ascii=False)

    try:
        result = bridge.tool_registry.execute(function_name, **(function_args or {}))
    except Exception as exc:
        logger.warning("Hermes-bridged tool %s failed: %s", function_name, exc, exc_info=True)
        return json.dumps({"error": str(exc)}, ensure_ascii=False)

    return serialize_tool_result(result)


def _load_hermes_module():
    global _HERMES_MODULE
    if _HERMES_MODULE is not None:
        return _HERMES_MODULE

    with _HERMES_IMPORT_LOCK:
        if _HERMES_MODULE is not None:
            return _HERMES_MODULE

        _ensure_hermes_import_paths()
        module_path = _hermes_root() / "run_agent.py"
        spec = importlib.util.spec_from_file_location(_HERMES_MODULE_NAME, module_path)
        if spec is None or spec.loader is None:
            raise RuntimeError(f"Failed to load Hermes module spec from {module_path}")

        module = importlib.util.module_from_spec(spec)
        sys.modules[_HERMES_MODULE_NAME] = module
        spec.loader.exec_module(module)

        module.get_tool_definitions = _bridge_get_tool_definitions
        module.handle_function_call = _bridge_handle_function_call
        module.get_toolset_for_tool = _bridge_get_toolset_for_tool
        module.check_toolset_requirements = _bridge_check_toolset_requirements

        _HERMES_MODULE = module
        return module


def _get_hermes_agent_class():
    global _HERMES_AGENT_CLASS
    if _HERMES_AGENT_CLASS is not None:
        return _HERMES_AGENT_CLASS

    module = _load_hermes_module()
    base_cls = module.AIAgent

    class DSAHermesAIAgent(base_cls):
        """Hermes agent with prompt assembly disabled in favor of project prompts."""

        def _build_system_prompt(self, system_message: str = None) -> str:  # type: ignore[override]
            return (system_message or "").strip()

    _HERMES_AGENT_CLASS = DSAHermesAIAgent
    return _HERMES_AGENT_CLASS


def _normalize_provider(model: str) -> str:
    normalized = (model or "").strip()
    if "/" in normalized:
        return normalized.split("/", 1)[0].lower()
    return "openai"


def _find_runtime_entry(model: str, config) -> Optional[Dict[str, Any]]:
    resolved_wire_model = resolve_litellm_wire_model(model, config)
    for entry in getattr(config, "llm_model_list", []) or []:
        params = entry.get("litellm_params", {}) or {}
        deployment_name = str(entry.get("model_name") or "").strip()
        wire_model = str(params.get("model") or "").strip()
        if model in {deployment_name, wire_model}:
            return entry
        if resolved_wire_model and resolved_wire_model == wire_model:
            return entry
    return None


def _resolve_base_url(provider: str, config, explicit_base_url: Optional[str]) -> Optional[str]:
    def _normalize(base_url: str) -> str:
        cleaned = (base_url or "").strip().rstrip("/")
        if cleaned.endswith("/responses"):
            return cleaned[: -len("/responses")]
        if cleaned.endswith("/chat/completions"):
            return cleaned[: -len("/chat/completions")]
        return cleaned

    if explicit_base_url:
        return _normalize(explicit_base_url)
    if provider == "openai":
        configured = (getattr(config, "openai_base_url", "") or "").strip()
        return _normalize(configured) or "https://api.openai.com/v1"
    if provider == "deepseek":
        return "https://api.deepseek.com/v1"
    return None


def _resolve_reasoning_config(model: str, config) -> Optional[Dict[str, Any]]:
    provider = _normalize_provider(model)
    if provider != "openai":
        return None

    effort = (getattr(config, "openai_reasoning_effort", None) or "").strip().lower()
    if not effort:
        return None
    return {"effort": effort}


def _resolve_runtime_model_name(wire_model: str, provider: str, base_url: Optional[str]) -> str:
    normalized_wire_model = (wire_model or "").strip()
    if not normalized_wire_model:
        return normalized_wire_model

    normalized_provider = (provider or "").strip().lower()
    if normalized_provider == "openai" and base_url and "/" in normalized_wire_model:
        _, model_name = normalized_wire_model.split("/", 1)
        return model_name.strip()

    return normalized_wire_model


def _resolve_hermes_model_runtime(model: str, config) -> _HermesModelRuntime:
    wire_model = resolve_litellm_wire_model(model, config)
    provider = _normalize_provider(wire_model)
    entry = _find_runtime_entry(model, config)

    api_key: Optional[str] = None
    base_url: Optional[str] = None
    default_headers: Dict[str, str] = {}

    if entry:
        params = entry.get("litellm_params", {}) or {}
        raw_key = params.get("api_key")
        if isinstance(raw_key, str) and raw_key.strip():
            api_key = raw_key.strip()
        raw_base = params.get("api_base")
        if isinstance(raw_base, str) and raw_base.strip():
            base_url = raw_base.strip()
        raw_headers = params.get("extra_headers")
        if isinstance(raw_headers, dict):
            default_headers = {
                str(key): str(value)
                for key, value in raw_headers.items()
                if key is not None and value is not None
            }

    if not api_key:
        keys = get_api_keys_for_model(wire_model, config)
        if keys:
            api_key = keys[0]

    extra_params = extra_litellm_params(wire_model, config)
    if not base_url:
        raw_api_base = extra_params.get("api_base")
        if isinstance(raw_api_base, str) and raw_api_base.strip():
            base_url = raw_api_base.strip()

    if not default_headers:
        raw_headers = extra_params.get("extra_headers")
        if isinstance(raw_headers, dict):
            default_headers = {
                str(key): str(value)
                for key, value in raw_headers.items()
                if key is not None and value is not None
            }

    base_url = _resolve_base_url(provider, config, base_url)
    runtime_model = _resolve_runtime_model_name(wire_model, provider, base_url)

    # Local OpenAI-compatible servers often omit API keys. Hermes explicit
    # runtime path still needs a non-empty string to force the custom base URL.
    if base_url and not api_key:
        api_key = "sk-dsa-hermes-local"

    return _HermesModelRuntime(
        requested_model=model,
        wire_model=wire_model,
        runtime_model=runtime_model,
        provider=provider,
        api_key=api_key,
        base_url=base_url,
        default_headers=default_headers,
        reasoning_config=_resolve_reasoning_config(wire_model, config),
    )


def _messages_to_hermes_inputs(messages: List[Dict[str, Any]]) -> tuple[str, List[Dict[str, Any]], str]:
    if not messages:
        raise ValueError("Hermes loop requires at least one message")

    system_prompt = ""
    filtered_messages: List[Dict[str, Any]] = []
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        role = msg.get("role")
        content = msg.get("content")
        if role == "system" and not system_prompt and isinstance(content, str):
            system_prompt = content
            continue
        if role in {"user", "assistant"} and isinstance(content, str):
            filtered_messages.append({"role": role, "content": content})

    if not filtered_messages or filtered_messages[-1].get("role") != "user":
        raise ValueError("Hermes loop expects the last message to be a user turn")

    user_message = filtered_messages[-1]["content"]
    conversation_history = filtered_messages[:-1]
    return system_prompt, conversation_history, user_message


def _build_progress_bridge(progress_callback: Optional[Callable[[Dict[str, Any]], None]]):
    if progress_callback is None:
        return None, None, None, None

    lock = threading.Lock()
    state = {
        "step": 0,
        "current_step": 0,
        "tool_events": {},
        "tool_log": [],
    }

    def thinking_callback(message: str) -> None:
        if not message:
            return
        with lock:
            state["step"] += 1
            state["current_step"] = state["step"]
            step = state["current_step"]
        progress_callback({"type": "thinking", "step": step, "message": message})

    def tool_start_callback(tool_call_id: str, tool_name: str, args: Dict[str, Any]) -> None:
        with lock:
            step = state["current_step"] or 1
            state["tool_events"][tool_call_id] = {
                "step": step,
                "tool": tool_name,
                "arguments": args,
                "started_at": time.time(),
            }
        progress_callback({"type": "tool_start", "step": step, "tool": tool_name})

    def tool_complete_callback(tool_call_id: str, tool_name: str, args: Dict[str, Any], result: str) -> None:
        with lock:
            event = state["tool_events"].pop(tool_call_id, None) or {
                "step": state["current_step"] or 1,
                "arguments": args,
                "started_at": time.time(),
            }
            duration = max(0.0, time.time() - float(event.get("started_at", time.time())))
            success = True
            try:
                payload = json.loads(result)
                success = not (isinstance(payload, dict) and payload.get("error"))
            except Exception:
                success = not (isinstance(result, str) and "error" in result.lower())
            state["tool_log"].append(
                {
                    "step": event["step"],
                    "tool": tool_name,
                    "arguments": event.get("arguments") or args,
                    "success": success,
                    "duration": round(duration, 2),
                    "result_length": len(result or ""),
                }
            )
        progress_callback(
            {
                "type": "tool_done",
                "step": event["step"],
                "tool": tool_name,
                "success": success,
                "duration": round(duration, 2),
            }
        )

    def finalize() -> List[Dict[str, Any]]:
        with lock:
            return list(state["tool_log"])

    return thinking_callback, tool_start_callback, tool_complete_callback, finalize


def _apply_runtime_headers(agent: Any, runtime: _HermesModelRuntime) -> None:
    if not runtime.default_headers:
        return

    client_kwargs = dict(getattr(agent, "_client_kwargs", {}) or {})
    headers = dict(client_kwargs.get("default_headers") or {})
    headers.update(runtime.default_headers)
    client_kwargs["default_headers"] = headers
    agent._client_kwargs = client_kwargs
    try:
        if getattr(agent, "client", None) is not None:
            agent._close_openai_client(agent.client, reason="dsa_header_override", shared=True)
        agent.client = agent._create_openai_client(dict(client_kwargs), reason="dsa_header_override", shared=True)
    except Exception:
        logger.warning("Failed to apply Hermes runtime headers override", exc_info=True)


def run_hermes_loop(
    *,
    messages: List[Dict[str, Any]],
    tool_registry: ToolRegistry,
    config,
    max_steps: int = 10,
    progress_callback: Optional[Callable[[Dict[str, Any]], None]] = None,
    max_wall_clock_seconds: Optional[float] = None,
) -> RunLoopResult:
    """Run the current agent conversation through Hermes' core loop."""
    config = config or get_config()
    system_prompt, conversation_history, user_message = _messages_to_hermes_inputs(messages)
    agent_cls = _get_hermes_agent_class()
    models_to_try = get_effective_agent_models_to_try(config)
    if not models_to_try:
        return RunLoopResult(
            success=False,
            content="",
            error="No Agent model configured",
            messages=messages,
        )

    session_id = f"dsa-hermes-{uuid.uuid4().hex}"
    bridge = _HermesToolBridge(session_id=session_id, tool_registry=tool_registry)
    tool_log: List[Dict[str, Any]] = []
    last_error: Optional[str] = None

    for model in models_to_try:
        runtime = _resolve_hermes_model_runtime(model, config)
        thinking_cb, tool_start_cb, tool_complete_cb, finalize_tool_log = _build_progress_bridge(progress_callback)

        agent = None
        try:
            with _activate_bridge(bridge):
                agent = agent_cls(
                    model=runtime.runtime_model,
                    provider=runtime.provider,
                    api_key=runtime.api_key,
                    base_url=runtime.base_url,
                    max_iterations=max_steps,
                    quiet_mode=True,
                    verbose_logging=False,
                    save_trajectories=False,
                    skip_context_files=True,
                    skip_memory=True,
                    persist_session=False,
                    session_id=session_id,
                    tool_start_callback=tool_start_cb,
                    tool_complete_callback=tool_complete_cb,
                    thinking_callback=thinking_cb,
                    reasoning_config=runtime.reasoning_config,
                    platform="dsa",
                )
                _apply_runtime_headers(agent, runtime)

                if progress_callback is not None:
                    progress_callback({"type": "thinking", "step": 1, "message": f"Using Hermes runtime for {runtime.runtime_model}"})

                if max_wall_clock_seconds and max_wall_clock_seconds > 0:
                    with ThreadPoolExecutor(max_workers=1) as pool:
                        future = pool.submit(
                            agent.run_conversation,
                            user_message,
                            system_prompt,
                            conversation_history,
                            None,
                            None,
                            user_message,
                        )
                        try:
                            result = future.result(timeout=max_wall_clock_seconds)
                        except FuturesTimeoutError:
                            agent.interrupt("timeout")
                            last_error = f"Agent timed out after {max_wall_clock_seconds:.2f}s"
                            tool_log = finalize_tool_log()
                            return RunLoopResult(
                                success=False,
                                content="",
                                tool_calls_log=tool_log,
                                total_steps=max_steps,
                                total_tokens=0,
                                provider=runtime.provider,
                                models_used=[runtime.runtime_model],
                                error=last_error,
                                messages=messages,
                            )
                else:
                    result = agent.run_conversation(
                        user_message,
                        system_message=system_prompt,
                        conversation_history=conversation_history,
                        persist_user_message=user_message,
                    )
        except Exception as exc:
            last_error = str(exc)
            logger.warning("Hermes model attempt failed with %s: %s", model, exc, exc_info=True)
            if finalize_tool_log is not None:
                tool_log = finalize_tool_log()
            continue
        finally:
            if agent is not None:
                try:
                    agent.close()
                except Exception:
                    logger.debug("Hermes agent close failed", exc_info=True)

        tool_log = finalize_tool_log() if finalize_tool_log is not None else []
        final_response = (result.get("final_response") or "").strip() if isinstance(result, dict) else ""
        completed = bool(result.get("completed")) if isinstance(result, dict) else False
        if completed and final_response:
            total_tokens = int(result.get("total_tokens") or 0) if isinstance(result, dict) else 0
            provider_name = str(result.get("provider") or runtime.provider) if isinstance(result, dict) else runtime.provider
            messages_out = result.get("messages") if isinstance(result, dict) and isinstance(result.get("messages"), list) else messages
            return RunLoopResult(
                success=True,
                content=final_response,
                tool_calls_log=tool_log,
                total_steps=int(result.get("api_calls") or 0) if isinstance(result, dict) else 0,
                total_tokens=total_tokens,
                provider=provider_name,
                models_used=[runtime.runtime_model],
                error=None,
                messages=messages_out,
            )

        error_text = ""
        if isinstance(result, dict):
            error_text = str(result.get("error") or result.get("final_response") or "").strip()
        last_error = error_text or f"Hermes model {runtime.runtime_model} did not produce a final answer"
        logger.warning("Hermes model attempt failed with %s: %s", model, last_error)

    return RunLoopResult(
        success=False,
        content="",
        tool_calls_log=tool_log,
        total_steps=0,
        total_tokens=0,
        provider="error",
        models_used=[],
        error=f"All Hermes-backed Agent models failed. Last error: {last_error}",
        messages=messages,
    )
