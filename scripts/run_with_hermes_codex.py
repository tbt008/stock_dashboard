#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Run daily_stock_analysis-main through a repo-local Hermes sidecar.

The script bootstraps `hermes-agent-main` into its own virtual environment,
starts the Hermes OpenAI-compatible API server with a Codex/Responses-style
upstream model, then launches `daily_stock_analysis-main` against that local
sidecar without mutating the repository `.env`.
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
import signal
import subprocess
import sys
import textwrap
import time
import urllib.error
import urllib.request
import venv
from pathlib import Path
from typing import Dict, Iterable, Optional


REPO_ROOT = Path(__file__).resolve().parent.parent
HERMES_REPO = REPO_ROOT / "hermes-agent-main"
HERMES_VENV = HERMES_REPO / ".venv"
LOCAL_RUNTIME_ROOT = REPO_ROOT / "local" / "hermes-sidecar"
DEFAULT_HERMES_MODEL = "gpt-5.3-codex"
DEFAULT_UPSTREAM_BASE_URL = "https://api.openai.com/v1"
DEFAULT_LOCAL_MODEL_NAME = "hermes-agent"
DEFAULT_HERMES_PORT = 8642
BOOTSTRAP_SENTINEL = HERMES_VENV / ".codex_bootstrap_ok"


class RunnerError(RuntimeError):
    """Raised when the Hermes sidecar runner cannot proceed."""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Start Hermes sidecar and run daily_stock_analysis-main through it.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=textwrap.dedent(
            """\
            Examples:
              python scripts/run_with_hermes_codex.py
              python scripts/run_with_hermes_codex.py -- --dry-run
              python scripts/run_with_hermes_codex.py --skip-daily --smoke-test
            """
        ),
    )
    parser.add_argument(
        "--hermes-host",
        default="127.0.0.1",
        help="Hermes API server bind host (default: 127.0.0.1).",
    )
    parser.add_argument(
        "--hermes-port",
        type=int,
        default=DEFAULT_HERMES_PORT,
        help=f"Hermes API server port (default: {DEFAULT_HERMES_PORT}).",
    )
    parser.add_argument(
        "--hermes-model",
        default="",
        help=(
            "Upstream model for Hermes. Defaults to OPENAI_MODEL from the project env "
            f"or {DEFAULT_HERMES_MODEL}."
        ),
    )
    parser.add_argument(
        "--upstream-base-url",
        default="",
        help=(
            "Upstream OpenAI-compatible base URL for Hermes. Defaults to the project's "
            "OPENAI_BASE_URL (normalized) or https://api.openai.com/v1."
        ),
    )
    parser.add_argument(
        "--upstream-api-key",
        default="",
        help=(
            "Upstream API key for Hermes. Defaults to OPENAI_API_KEY from environment/.env "
            "or ~/.codex/auth.json."
        ),
    )
    parser.add_argument(
        "--api-server-key",
        default="",
        help="Bearer token exposed by the local Hermes API server. Random when omitted.",
    )
    parser.add_argument(
        "--api-server-model-name",
        default=DEFAULT_LOCAL_MODEL_NAME,
        help=f"Model name advertised by the local Hermes API server (default: {DEFAULT_LOCAL_MODEL_NAME}).",
    )
    parser.add_argument(
        "--startup-timeout",
        type=float,
        default=120.0,
        help="Seconds to wait for Hermes API server health checks (default: 120).",
    )
    parser.add_argument(
        "--smoke-test",
        action="store_true",
        help="After the API server is healthy, send a tiny chat request through Hermes.",
    )
    parser.add_argument(
        "--skip-bootstrap",
        action="store_true",
        help="Skip creating/updating the Hermes virtual environment.",
    )
    parser.add_argument(
        "--skip-daily",
        action="store_true",
        help="Start Hermes only; do not launch daily_stock_analysis-main.",
    )
    parser.add_argument(
        "daily_args",
        nargs=argparse.REMAINDER,
        help="Arguments passed to `python main.py`. Prefix with `--` to separate them.",
    )
    return parser.parse_args()


def normalize_passthrough_args(args: Iterable[str]) -> list[str]:
    args = list(args)
    if args and args[0] == "--":
        return args[1:]
    return args


def read_simple_env_file(path: Path) -> Dict[str, str]:
    result: Dict[str, str] = {}
    if not path.exists():
        return result

    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if not key:
            continue
        if value and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        result[key] = value
    return result


def load_codex_auth_api_key() -> str:
    auth_path = Path.home() / ".codex" / "auth.json"
    if not auth_path.exists():
        return ""
    try:
        payload = json.loads(auth_path.read_text(encoding="utf-8"))
    except Exception:
        return ""
    return str(payload.get("OPENAI_API_KEY", "") or "").strip()


def normalize_openai_base_url(base_url: str) -> str:
    normalized = (base_url or "").strip().rstrip("/")
    if not normalized:
        return ""
    suffixes = (
        "/chat/completions",
        "/responses",
        "/v1/chat/completions",
        "/v1/responses",
    )
    lowered = normalized.lower()
    for suffix in suffixes:
        if lowered.endswith(suffix):
            normalized = normalized[: -len(suffix)]
            lowered = normalized.lower()
    return normalized.rstrip("/")


def choose_upstream_base_url(args: argparse.Namespace, project_env: Dict[str, str]) -> str:
    candidates = [
        args.upstream_base_url,
        os.getenv("OPENAI_BASE_URL", ""),
        project_env.get("OPENAI_BASE_URL", ""),
        DEFAULT_UPSTREAM_BASE_URL,
    ]
    for candidate in candidates:
        normalized = normalize_openai_base_url(candidate)
        if normalized:
            return normalized
    return DEFAULT_UPSTREAM_BASE_URL


def choose_upstream_api_key(args: argparse.Namespace, project_env: Dict[str, str]) -> str:
    candidates = [
        args.upstream_api_key,
        os.getenv("OPENAI_API_KEY", ""),
        project_env.get("OPENAI_API_KEY", ""),
        load_codex_auth_api_key(),
    ]
    for candidate in candidates:
        value = str(candidate or "").strip()
        if value:
            return value
    raise RunnerError(
        "No upstream OPENAI_API_KEY found. Set it in the current shell, the project .env, "
        "or ~/.codex/auth.json before using Hermes sidecar mode."
    )


def choose_hermes_model(args: argparse.Namespace, project_env: Dict[str, str]) -> str:
    candidates = [
        args.hermes_model,
        os.getenv("OPENAI_MODEL", ""),
        project_env.get("OPENAI_MODEL", ""),
        DEFAULT_HERMES_MODEL,
    ]
    for candidate in candidates:
        value = str(candidate or "").strip()
        if value:
            return value
    return DEFAULT_HERMES_MODEL


def ensure_dirs() -> Dict[str, Path]:
    runtime_home = LOCAL_RUNTIME_ROOT / "home"
    log_dir = LOCAL_RUNTIME_ROOT / "logs"
    runtime_home.mkdir(parents=True, exist_ok=True)
    log_dir.mkdir(parents=True, exist_ok=True)
    return {
        "runtime_root": LOCAL_RUNTIME_ROOT,
        "runtime_home": runtime_home,
        "log_dir": log_dir,
        "gateway_log": log_dir / "hermes-gateway.log",
    }


def cleanup_hermes_runtime(runtime_home: Path) -> None:
    for filename in ("gateway.pid",):
        target = runtime_home / filename
        if target.exists():
            target.unlink()


def write_hermes_config(runtime_home: Path, model: str, base_url: str) -> Path:
    config_path = runtime_home / "config.yaml"
    repo_cwd = REPO_ROOT.as_posix()
    config_text = textwrap.dedent(
        f"""\
        model:
          provider: 'custom'
          default: '{model}'
          base_url: '{base_url}'
          api_mode: codex_responses

        terminal:
          backend: 'local'
          cwd: '{repo_cwd}'
          timeout: 180
          lifetime_seconds: 300
          docker_mount_cwd_to_workspace: false
        """
    )
    config_path.write_text(config_text, encoding="utf-8")
    return config_path


def get_venv_python(venv_dir: Path) -> Path:
    if os.name == "nt":
        return venv_dir / "Scripts" / "python.exe"
    return venv_dir / "bin" / "python"


def run_command(command: list[str], *, cwd: Path, env: Optional[Dict[str, str]] = None) -> None:
    subprocess.run(command, cwd=str(cwd), env=env, check=True)


def should_bootstrap() -> bool:
    python_path = get_venv_python(HERMES_VENV)
    return not python_path.exists() or not BOOTSTRAP_SENTINEL.exists()


def bootstrap_hermes(skip_bootstrap: bool) -> Path:
    python_path = get_venv_python(HERMES_VENV)
    if skip_bootstrap and not python_path.exists():
        raise RunnerError("Hermes virtualenv is missing but --skip-bootstrap was set.")

    if skip_bootstrap:
        return python_path

    if should_bootstrap():
        print("[Hermes] Bootstrapping virtual environment...", flush=True)
        venv.EnvBuilder(with_pip=True).create(HERMES_VENV)
        python_path = get_venv_python(HERMES_VENV)
        run_command([str(python_path), "-m", "pip", "install", "--upgrade", "pip"], cwd=HERMES_REPO)
        install_cmd = [str(python_path), "-m", "pip", "install", "-e", ".", "aiohttp"]
        if os.name == "nt":
            install_cmd.append("pywinpty")
        run_command(install_cmd, cwd=HERMES_REPO)
        BOOTSTRAP_SENTINEL.write_text("ok\n", encoding="utf-8")
    return python_path


def build_hermes_env(
    *,
    runtime_home: Path,
    upstream_base_url: str,
    upstream_api_key: str,
    hermes_host: str,
    hermes_port: int,
    api_server_key: str,
    api_server_model_name: str,
) -> Dict[str, str]:
    env = os.environ.copy()
    env["HERMES_HOME"] = str(runtime_home)
    env["HERMES_INFERENCE_PROVIDER"] = "custom"
    env["OPENAI_BASE_URL"] = upstream_base_url
    env["OPENAI_API_KEY"] = upstream_api_key
    env["API_SERVER_ENABLED"] = "true"
    env["API_SERVER_HOST"] = hermes_host
    env["API_SERVER_PORT"] = str(hermes_port)
    env["API_SERVER_KEY"] = api_server_key
    env["API_SERVER_MODEL_NAME"] = api_server_model_name
    env.setdefault("PYTHONUTF8", "1")
    return env


def tail_log(log_path: Path, line_count: int = 60) -> str:
    if not log_path.exists():
        return ""
    lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
    return "\n".join(lines[-line_count:])


def start_hermes_gateway(
    *,
    python_path: Path,
    runtime_home: Path,
    upstream_base_url: str,
    upstream_api_key: str,
    hermes_host: str,
    hermes_port: int,
    api_server_key: str,
    api_server_model_name: str,
    gateway_log: Path,
) -> subprocess.Popen[str]:
    env = build_hermes_env(
        runtime_home=runtime_home,
        upstream_base_url=upstream_base_url,
        upstream_api_key=upstream_api_key,
        hermes_host=hermes_host,
        hermes_port=hermes_port,
        api_server_key=api_server_key,
        api_server_model_name=api_server_model_name,
    )
    gateway_log.parent.mkdir(parents=True, exist_ok=True)
    log_handle = gateway_log.open("w", encoding="utf-8")
    command = [str(python_path), "-m", "hermes_cli.main", "gateway"]
    return subprocess.Popen(
        command,
        cwd=str(HERMES_REPO),
        env=env,
        stdout=log_handle,
        stderr=subprocess.STDOUT,
        text=True,
    )


def wait_for_hermes_health(
    process: subprocess.Popen[str],
    *,
    host: str,
    port: int,
    timeout_seconds: float,
    gateway_log: Path,
) -> None:
    health_url = f"http://{host}:{port}/health"
    deadline = time.time() + timeout_seconds
    while time.time() < deadline:
        if process.poll() is not None:
            raise RunnerError(
                "Hermes gateway exited before health check passed.\n"
                + tail_log(gateway_log)
            )
        try:
            with urllib.request.urlopen(health_url, timeout=3) as response:
                payload = json.loads(response.read().decode("utf-8"))
            if payload.get("status") == "ok":
                return
        except Exception:
            time.sleep(1.0)
    raise RunnerError(
        f"Hermes API server did not become healthy within {timeout_seconds:.0f}s.\n"
        + tail_log(gateway_log)
    )


def hermes_chat_smoke_test(
    *,
    host: str,
    port: int,
    api_server_key: str,
    model_name: str,
) -> None:
    url = f"http://{host}:{port}/v1/chat/completions"
    body = {
        "model": model_name,
        "stream": False,
        "messages": [
            {"role": "user", "content": "Reply with exactly OK."},
        ],
    }
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {api_server_key}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RunnerError(f"Hermes smoke test failed with HTTP {exc.code}: {detail}") from exc
    except Exception as exc:
        raise RunnerError(f"Hermes smoke test failed: {exc}") from exc

    choices = payload.get("choices") or []
    if not choices:
        raise RunnerError(f"Hermes smoke test returned no choices: {payload}")
    message = choices[0].get("message") or {}
    content = str(message.get("content", "") or "").strip()
    if not content:
        raise RunnerError(f"Hermes smoke test returned empty content: {payload}")
    print(f"[Hermes] Smoke test response: {content}", flush=True)


def build_daily_env(
    *,
    host: str,
    port: int,
    api_server_key: str,
    api_server_model_name: str,
) -> Dict[str, str]:
    env = os.environ.copy()
    local_base_url = f"http://{host}:{port}/v1"
    local_model = f"openai/{api_server_model_name}"
    env["OPENAI_API_KEY"] = api_server_key
    env["OPENAI_BASE_URL"] = local_base_url
    env["OPENAI_MODEL"] = api_server_model_name
    env["LITELLM_MODEL"] = local_model
    env["VISION_MODEL"] = local_model
    env["LITELLM_CONFIG"] = ""
    env["LLM_CHANNELS"] = ""
    env["LITELLM_FALLBACK_MODELS"] = ""
    env["OPENAI_REASONING_EFFORT"] = ""
    env["OPENAI_DISABLE_RESPONSE_STORAGE"] = "false"
    # Hermes API server is a full agent, not a raw tool-calling LLM backend.
    # Disable the in-project Agent path to avoid incompatible client-provided tools.
    env["AGENT_MODE"] = "false"
    return env


def terminate_process(process: subprocess.Popen[str]) -> None:
    if process.poll() is not None:
        return
    try:
        process.terminate()
        process.wait(timeout=15)
    except Exception:
        try:
            process.kill()
        except Exception:
            return


def run_daily_project(process_env: Dict[str, str], daily_args: list[str]) -> int:
    command = [sys.executable, "main.py"]
    if daily_args:
        command.extend(daily_args)
    else:
        command.append("--serve")
    print(f"[Daily] Launching: {' '.join(command)}", flush=True)
    completed = subprocess.run(command, cwd=str(REPO_ROOT), env=process_env)
    return completed.returncode


def main() -> int:
    args = parse_args()
    if not HERMES_REPO.exists():
        raise RunnerError(f"Missing Hermes repository: {HERMES_REPO}")

    project_env = read_simple_env_file(REPO_ROOT / ".env")
    upstream_base_url = choose_upstream_base_url(args, project_env)
    upstream_api_key = choose_upstream_api_key(args, project_env)
    hermes_model = choose_hermes_model(args, project_env)
    api_server_key = args.api_server_key or secrets.token_urlsafe(24)
    daily_args = normalize_passthrough_args(args.daily_args)

    paths = ensure_dirs()
    config_path = write_hermes_config(
        runtime_home=paths["runtime_home"],
        model=hermes_model,
        base_url=upstream_base_url,
    )
    cleanup_hermes_runtime(paths["runtime_home"])
    python_path = bootstrap_hermes(args.skip_bootstrap)

    print(f"[Hermes] Config: {config_path}", flush=True)
    print(f"[Hermes] Upstream base URL: {upstream_base_url}", flush=True)
    print(f"[Hermes] Upstream model: {hermes_model}", flush=True)
    print(
        f"[Hermes] Local API: http://{args.hermes_host}:{args.hermes_port}/v1 "
        f"(model={args.api_server_model_name})",
        flush=True,
    )

    process = start_hermes_gateway(
        python_path=python_path,
        runtime_home=paths["runtime_home"],
        upstream_base_url=upstream_base_url,
        upstream_api_key=upstream_api_key,
        hermes_host=args.hermes_host,
        hermes_port=args.hermes_port,
        api_server_key=api_server_key,
        api_server_model_name=args.api_server_model_name,
        gateway_log=paths["gateway_log"],
    )

    def _handle_signal(signum, _frame):
        print(f"\n[Runner] Received signal {signum}, shutting down Hermes...", flush=True)
        terminate_process(process)
        raise SystemExit(130)

    previous_sigint = signal.signal(signal.SIGINT, _handle_signal)
    previous_sigterm = signal.signal(signal.SIGTERM, _handle_signal)

    try:
        wait_for_hermes_health(
            process,
            host=args.hermes_host,
            port=args.hermes_port,
            timeout_seconds=args.startup_timeout,
            gateway_log=paths["gateway_log"],
        )
        print("[Hermes] API server is healthy.", flush=True)

        if args.smoke_test:
            hermes_chat_smoke_test(
                host=args.hermes_host,
                port=args.hermes_port,
                api_server_key=api_server_key,
                model_name=args.api_server_model_name,
            )

        if args.skip_daily:
            if args.smoke_test:
                print("[Runner] Smoke test completed; stopping Hermes sidecar.", flush=True)
                return 0
            print("[Runner] Hermes sidecar is up. Press Ctrl+C to stop it.", flush=True)
            process.wait()
            return process.returncode or 0

        daily_env = build_daily_env(
            host=args.hermes_host,
            port=args.hermes_port,
            api_server_key=api_server_key,
            api_server_model_name=args.api_server_model_name,
        )
        return run_daily_project(daily_env, daily_args)
    finally:
        signal.signal(signal.SIGINT, previous_sigint)
        signal.signal(signal.SIGTERM, previous_sigterm)
        terminate_process(process)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except RunnerError as exc:
        print(f"[Runner] {exc}", file=sys.stderr)
        raise SystemExit(1)
