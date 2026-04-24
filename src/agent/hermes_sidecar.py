# -*- coding: utf-8 -*-
"""
Hermes sidecar bootstrap and bridge helpers for Agent chat.

This module keeps the integration deliberately narrow:
- Hermes owns the model/tool-calling loop
- daily_stock_analysis keeps the stock-analysis prompt and tool handlers
- Hermes tools call back into a local DSA internal API endpoint over HTTP
"""

from __future__ import annotations

import codecs
import json
import logging
import os
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger(__name__)

_LOCK = threading.Lock()
_BOOTSTRAPPED = False
_TOOL_TOKEN = os.getenv("DSA_HERMES_TOOL_TOKEN", "dsa-hermes-tool-local")

REPO_ROOT = Path(__file__).resolve().parents[2]
HERMES_REPO = REPO_ROOT / "hermes-agent-main"
RUNTIME_ROOT = REPO_ROOT / "local" / "hermes-stock-agent"
HERMES_HOME = RUNTIME_ROOT / "home"
PLUGIN_DIR = HERMES_HOME / "plugins" / "dsa_stock_tools"
PLUGIN_DEFS_PATH = PLUGIN_DIR / "tool_definitions.json"
PLUGIN_INIT_PATH = PLUGIN_DIR / "__init__.py"
PLUGIN_MANIFEST_PATH = PLUGIN_DIR / "plugin.yaml"
LOG_DIR = RUNTIME_ROOT / "logs"
LOG_PATH = LOG_DIR / "hermes-gateway.log"
HERMES_VENV = RUNTIME_ROOT / ".venv"
DEFAULT_HERMES_PORT = 8644
DEFAULT_HERMES_HOST = "127.0.0.1"
HERMES_MODEL_NAME = "hermes-agent"
API_KEY = "dsa-hermes-local"
PLUGIN_NAME = "dsa_stock_tools"
PLUGIN_TOOLSET = "plugin_dsa_stock_tools"
UPSTREAM_PROVIDER_KEY = "my_codex"
UPSTREAM_MODEL = "gpt-5.4"
UPSTREAM_BASE_URL = "http://120.53.242.115:8099/v1"
UPSTREAM_API_MODE = "codex_responses"
UPSTREAM_REASONING_EFFORT = "medium"


def get_tool_token() -> str:
    return _TOOL_TOKEN


def hermes_base_url() -> str:
    port = int(os.getenv("DSA_HERMES_PORT", str(DEFAULT_HERMES_PORT)))
    host = os.getenv("DSA_HERMES_HOST", DEFAULT_HERMES_HOST).strip() or DEFAULT_HERMES_HOST
    return f"http://{host}:{port}"


def _discover_python311() -> str:
    candidates = [
        os.getenv("HERMES_PYTHON_BIN", "").strip(),
        "/Users/admin/.local/bin/python3.11",
        "python3.11",
    ]
    for candidate in candidates:
        if not candidate:
            continue
        try:
            proc = subprocess.run(
                [candidate, "--version"],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                check=False,
            )
        except Exception:
            continue
        if proc.returncode == 0 and "Python 3.11" in (proc.stdout or ""):
            return candidate
    raise RuntimeError(
        "Hermes integration requires Python 3.11. "
        "Set HERMES_PYTHON_BIN to a working python3.11 interpreter."
    )


def _normalize_local_base_url(base_url: str) -> str:
    text = (base_url or "").strip().rstrip("/")
    if not text:
        return f"http://127.0.0.1:8050"
    return (
        text.replace("://0.0.0.0", "://127.0.0.1")
        .replace("://localhost", "://127.0.0.1")
    )


def _healthcheck(base_url: str, timeout: float = 1.5) -> bool:
    try:
        with urllib.request.urlopen(f"{base_url}/health", timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        return payload.get("status") == "ok"
    except Exception:
        return False


def _run_command(args: list[str], *, cwd: Path) -> None:
    logger.info("[HermesSidecar] Running command: %s", " ".join(args))
    proc = subprocess.run(
        args,
        cwd=str(cwd),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        output = (proc.stdout or "").strip()
        raise RuntimeError(output or f"Command failed with exit code {proc.returncode}: {' '.join(args)}")


def _venv_python() -> str:
    return str(HERMES_VENV / "bin" / "python")


def _write_plugin_files(dsa_api_base_url: str) -> None:
    from src.agent.factory import get_tool_registry

    registry = get_tool_registry()
    tool_defs = []
    for tool in registry.list_tools():
        tool_defs.append(
            {
                "name": tool.name,
                "description": tool.description,
                "parameters": tool._params_json_schema(),
            }
        )

    PLUGIN_DIR.mkdir(parents=True, exist_ok=True)
    PLUGIN_DEFS_PATH.write_text(
        json.dumps(tool_defs, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    PLUGIN_MANIFEST_PATH.write_text(
        "name: dsa_stock_tools\nversion: 0.1.0\ndescription: DSA stock tools bridge\n",
        encoding="utf-8",
    )
    plugin_code = f"""# -*- coding: utf-8 -*-
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

TOOL_DEFS = json.loads((Path(__file__).with_name("tool_definitions.json")).read_text(encoding="utf-8"))
API_BASE = os.getenv("DSA_HERMES_TOOL_BASE_URL", "{dsa_api_base_url}")
TOOL_TOKEN = os.getenv("DSA_HERMES_TOOL_TOKEN", "")
EXECUTE_URL = API_BASE.rstrip("/") + "/api/v1/agent/internal/tools/execute"


def _make_handler(tool_name: str):
    def _handler(args, **_kwargs):
        payload = json.dumps({{"tool": tool_name, "arguments": args or {{}}}}, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(
            EXECUTE_URL,
            data=payload,
            headers={{
                "Content-Type": "application/json",
                "X-DSA-Hermes-Token": TOOL_TOKEN,
            }},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                body = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            try:
                detail = exc.read().decode("utf-8", errors="replace")
            except Exception:
                detail = str(exc)
            return {{"error": f"DSA tool bridge HTTP {{exc.code}}: {{detail}}"}}
        except Exception as exc:
            return {{"error": f"DSA tool bridge failed: {{exc}}"}} 
        if not body.get("success"):
            return {{"error": body.get("error") or f"Tool {{tool_name}} failed"}}
        result = body.get("result")
        if isinstance(result, str):
            return result
        try:
            return json.dumps(result, ensure_ascii=False)
        except Exception:
            return str(result)
    return _handler


def register(ctx):
    for tool_def in TOOL_DEFS:
        ctx.register_tool(
            name=tool_def["name"],
            toolset="{PLUGIN_TOOLSET}",
            schema={{
                "name": tool_def["name"],
                "description": tool_def.get("description", ""),
                "parameters": tool_def.get("parameters", {{"type": "object", "properties": {{}}}}),
            }},
            handler=_make_handler(tool_def["name"]),
            description=tool_def.get("description", ""),
        )
"""
    PLUGIN_INIT_PATH.write_text(plugin_code, encoding="utf-8")


def _write_config(_config, dsa_api_base_url: str) -> None:
    HERMES_HOME.mkdir(parents=True, exist_ok=True)
    _write_plugin_files(dsa_api_base_url)

    config_yaml = f"""model:
  provider: {UPSTREAM_PROVIDER_KEY}
  default: {UPSTREAM_MODEL}
agent:
  reasoning_effort: {UPSTREAM_REASONING_EFFORT}
providers:
  {UPSTREAM_PROVIDER_KEY}:
    name: {UPSTREAM_PROVIDER_KEY}
    base_url: {UPSTREAM_BASE_URL}
    key_env: OPENAI_API_KEY
    api_mode: {UPSTREAM_API_MODE}
    default_model: {UPSTREAM_MODEL}
custom_providers:
  - name: {UPSTREAM_PROVIDER_KEY}
    provider_key: {UPSTREAM_PROVIDER_KEY}
    base_url: {UPSTREAM_BASE_URL}
    key_env: OPENAI_API_KEY
    api_mode: {UPSTREAM_API_MODE}
    model: {UPSTREAM_MODEL}
platforms:
  api_server:
    enabled: true
    host: {os.getenv("DSA_HERMES_HOST", DEFAULT_HERMES_HOST)}
    port: {int(os.getenv("DSA_HERMES_PORT", str(DEFAULT_HERMES_PORT)))}
    key: {API_KEY}
plugins:
  enabled:
    - {PLUGIN_NAME}
platform_toolsets:
  api_server:
    - {PLUGIN_TOOLSET}
"""
    (HERMES_HOME / "config.yaml").write_text(config_yaml, encoding="utf-8")


def _bootstrap_if_needed() -> None:
    global _BOOTSTRAPPED
    if _BOOTSTRAPPED and Path(_venv_python()).exists():
        return

    python311 = _discover_python311()
    RUNTIME_ROOT.mkdir(parents=True, exist_ok=True)
    LOG_DIR.mkdir(parents=True, exist_ok=True)

    if not Path(_venv_python()).exists():
        _run_command([python311, "-m", "venv", str(HERMES_VENV)], cwd=REPO_ROOT)
        _run_command([_venv_python(), "-m", "pip", "install", "--upgrade", "pip"], cwd=REPO_ROOT)
        _run_command(
            [_venv_python(), "-m", "pip", "install", "-e", str(HERMES_REPO), "aiohttp", "openai"],
            cwd=REPO_ROOT,
        )

    _BOOTSTRAPPED = True


def ensure_sidecar_running(config, *, dsa_api_base_url: str) -> str:
    base_url = hermes_base_url()
    if _healthcheck(base_url):
        return base_url

    with _LOCK:
        if _healthcheck(base_url):
            return base_url

        _bootstrap_if_needed()
        _write_config(config, _normalize_local_base_url(dsa_api_base_url))

        env = os.environ.copy()
        env["HERMES_HOME"] = str(HERMES_HOME)
        env["API_SERVER_HOST"] = os.getenv("DSA_HERMES_HOST", DEFAULT_HERMES_HOST)
        env["API_SERVER_PORT"] = str(int(os.getenv("DSA_HERMES_PORT", str(DEFAULT_HERMES_PORT))))
        env["API_SERVER_KEY"] = API_KEY
        env["DSA_HERMES_TOOL_BASE_URL"] = _normalize_local_base_url(dsa_api_base_url)
        env["DSA_HERMES_TOOL_TOKEN"] = _TOOL_TOKEN
        hermes_openai_api_key = (
            os.getenv("DSA_HERMES_OPENAI_API_KEY", "").strip()
            or os.getenv("OPENAI_API_KEY", "").strip()
        )
        if not hermes_openai_api_key:
            raise RuntimeError(
                "Hermes Codex upstream requires OPENAI_API_KEY. "
                "Set DSA_HERMES_OPENAI_API_KEY or OPENAI_API_KEY before starting ask-stock chat."
            )
        env["OPENAI_API_KEY"] = hermes_openai_api_key

        with LOG_PATH.open("ab") as log_file:
            subprocess.Popen(
                [_venv_python(), "-m", "hermes_cli.main", "gateway", "run", "--replace"],
                cwd=str(HERMES_REPO),
                env=env,
                stdout=log_file,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )

        deadline = time.time() + 60.0
        while time.time() < deadline:
            if _healthcheck(base_url):
                logger.info("[HermesSidecar] Hermes API server is ready at %s", base_url)
                return base_url
            time.sleep(1.0)

        log_tail = ""
        if LOG_PATH.exists():
            try:
                log_tail = LOG_PATH.read_text(encoding="utf-8", errors="replace")[-2000:]
            except Exception:
                log_tail = ""
        raise RuntimeError(
            "Hermes sidecar did not become healthy within 60s."
            + (f" Recent logs:\n{log_tail}" if log_tail else "")
        )


def build_chat_completion_payload(
    messages: list[dict[str, Any]],
    *,
    stream: bool = False,
) -> Dict[str, Any]:
    return {
        "model": HERMES_MODEL_NAME,
        "stream": stream,
        "messages": messages,
    }


def call_chat_completion(base_url: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    request = urllib.request.Request(
        f"{base_url}/v1/chat/completions",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {API_KEY}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=300) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Hermes chat completion failed ({exc.code}): {detail}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Hermes chat completion connection failed: {exc}") from exc


def _extract_sse_data_events(buffer: str) -> tuple[List[str], str]:
    buffer = buffer.replace("\r\n", "\n")
    events: List[str] = []

    while "\n\n" in buffer:
        raw_event, buffer = buffer.split("\n\n", 1)
        data_lines = []
        for line in raw_event.splitlines():
            if not line.startswith("data:"):
                continue
            data_lines.append(line[5:].lstrip())
        if data_lines:
            events.append("\n".join(data_lines))

    return events, buffer


def call_chat_completion_stream(
    base_url: str,
    payload: Dict[str, Any],
    on_delta: Optional[Callable[[str], None]] = None,
) -> Dict[str, Any]:
    request = urllib.request.Request(
        f"{base_url}/v1/chat/completions",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {API_KEY}",
        },
        method="POST",
    )

    streamed_chunks: List[str] = []
    usage: Dict[str, Any] = {}
    model = HERMES_MODEL_NAME
    decoder = codecs.getincrementaldecoder("utf-8")()
    buffer = ""

    def _handle_event(data: str) -> bool:
        nonlocal usage, model
        if data == "[DONE]":
            return True

        payload_obj = json.loads(data)
        if isinstance(payload_obj, dict):
            maybe_model = payload_obj.get("model")
            if isinstance(maybe_model, str) and maybe_model.strip():
                model = maybe_model
            maybe_usage = payload_obj.get("usage")
            if isinstance(maybe_usage, dict):
                usage = maybe_usage

            for choice in payload_obj.get("choices") or []:
                if not isinstance(choice, dict):
                    continue
                delta = choice.get("delta") or {}
                delta_text = delta.get("content")
                if isinstance(delta_text, str) and delta_text:
                    streamed_chunks.append(delta_text)
                    if on_delta is not None:
                        on_delta(delta_text)

        return False

    try:
        with urllib.request.urlopen(request, timeout=300) as response:
            while True:
                chunk = response.read(8192)
                if not chunk:
                    break
                buffer += decoder.decode(chunk)
                events, buffer = _extract_sse_data_events(buffer)
                for event in events:
                    if _handle_event(event):
                        return {
                            "content": "".join(streamed_chunks),
                            "usage": usage,
                            "model": model,
                        }

            buffer += decoder.decode(b"", final=True)
            events, buffer = _extract_sse_data_events(buffer)
            for event in events:
                if _handle_event(event):
                    break

            if buffer.strip():
                _handle_event(buffer.strip())

            return {
                "content": "".join(streamed_chunks),
                "usage": usage,
                "model": model,
            }
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Hermes chat completion failed ({exc.code}): {detail}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Hermes chat completion connection failed: {exc}") from exc
