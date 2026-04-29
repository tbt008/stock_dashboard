# Hermes Codex Sidecar Integration

This document explains how to run the in-repo [`hermes-agent-main`](../hermes-agent-main) as a local sidecar and route the main `daily_stock_analysis-main` analysis flow through Hermes's Codex / Responses adapter stack.

> Embedded Agent note (2026-04-22): the repository's built-in Agent execution path now also reuses Hermes core loop/runtime while preserving the existing DSA system prompts and tool registry. The remainder of this document focuses on the standalone `scripts/run_with_hermes_codex.py` sidecar mode, which is still a separate operating mode with its own constraints.

## When To Use This

- `hermes-agent-main` already exists inside this repository.
- You want to reuse Hermes's GPT-5 / Codex / Responses API compatibility layer.
- You do not want to mutate the repository `.env`; only the current process should be redirected through Hermes.

## One-Command Startup

From the repository root:

```bash
python scripts/run_with_hermes_codex.py -- --serve
```

Common variants:

```bash
# Start Hermes only and run a tiny smoke test
python scripts/run_with_hermes_codex.py --skip-daily --smoke-test

# Run a dry-run through Hermes
python scripts/run_with_hermes_codex.py -- --dry-run

# Override model / port
python scripts/run_with_hermes_codex.py --hermes-model gpt-5.4 --hermes-port 8643 -- --serve
```

## What The Script Does

`scripts/run_with_hermes_codex.py` performs these steps:

1. Creates or reuses `hermes-agent-main/.venv`.
2. Installs the minimal Hermes sidecar dependencies:
   - editable `hermes-agent-main`
   - `aiohttp`
   - `pywinpty` on Windows
3. Writes a minimal Hermes config into `local/hermes-sidecar/home/config.yaml`:
   - `model.provider=custom`
   - `model.default=<your GPT-5 / Codex model>`
   - `model.api_mode=codex_responses`
   - `terminal.backend=local`
4. Starts the local Hermes OpenAI-compatible API server at:
   - `http://127.0.0.1:8642/v1`
5. Redirects only the child-process LLM settings of `daily_stock_analysis-main` to that local Hermes API:
   - `OPENAI_BASE_URL=http://127.0.0.1:8642/v1`
   - `OPENAI_MODEL=hermes-agent`
   - `LITELLM_MODEL=openai/hermes-agent`
   - `VISION_MODEL=openai/hermes-agent`
6. Launches `python main.py --serve`, or whatever you pass after `--`.

## Upstream Resolution Order

## Ask-Stock Chat Prerequisite

The embedded Hermes ask-stock chat path also requires an upstream OpenAI-compatible key before it starts.
At runtime these keys are now resolved from the DB-backed config center first instead of relying on separately managed local process environment variables.

Resolution order:

1. DB-backed `DSA_HERMES_OPENAI_API_KEY`
2. DB-backed `OPENAI_API_KEYS`
3. DB-backed `AIHUBMIX_KEY`
4. DB-backed `OPENAI_API_KEY`

If both are empty, ask-stock chat will stop early and return:

`Hermes Codex upstream requires OpenAI-compatible credentials. Configure DSA_HERMES_OPENAI_API_KEY, OPENAI_API_KEYS, AIHUBMIX_KEY, or OPENAI_API_KEY before starting ask-stock chat.`

### Upstream `OPENAI_API_KEY`

1. `--upstream-api-key`
2. current-shell `OPENAI_API_KEY`
3. repository `.env` `OPENAI_API_KEY`
4. `~/.codex/auth.json` `OPENAI_API_KEY`

### Upstream `OPENAI_BASE_URL`

1. `--upstream-base-url`
2. current-shell `OPENAI_BASE_URL`
3. repository `.env` `OPENAI_BASE_URL`
4. default `https://api.openai.com/v1`

The script strips trailing `/responses` and `/chat/completions` style suffixes before handing the base URL to Hermes.

### Upstream model

1. `--hermes-model`
2. current-shell `OPENAI_MODEL`
3. repository `.env` `OPENAI_MODEL`
4. default `gpt-5.3-codex`

## Why The In-Project Agent Is Disabled By Default

The script explicitly injects:

```bash
AGENT_MODE=false
```

Reason:

- `daily_stock_analysis-main`'s built-in Agent sends its own tool schema to the model.
- Hermes API server ignores client-provided `tools` and runs Hermes's own agent / toolset.

If both are mixed, the process can appear to start while the built-in Agent path is functionally incompatible. To avoid that false-success state, sidecar mode only takes over:

- the main analysis LLM path
- the vision / image-understanding path

It does not take over:

- `daily_stock_analysis-main`'s built-in Agent chat endpoint

## Runtime Artifacts

- Hermes virtualenv: `hermes-agent-main/.venv`
- Hermes runtime home: `local/hermes-sidecar/home/`
- Hermes logs: `local/hermes-sidecar/logs/hermes-gateway.log`

The repository root `.env` is left untouched.

## Known Limits

- Sidecar mode targets the main analysis flow, not the in-project Agent.
- The embedded ask-stock chat path still needs `DSA_HERMES_OPENAI_API_KEY` or `OPENAI_API_KEY` even when the rest of the project is already configured through other channels.
- If your upstream proxy does not support `codex_responses` style requests, override the upstream model or gateway accordingly.
- Hermes upstream docs still prefer Linux / WSL2. This repository script keeps the Windows path as small as possible, but Python 3.11 in a stable local environment is still recommended.

## Rollback

Stopping the script rolls back the runtime wiring immediately.

If you want to delete the local sidecar artifacts entirely:

```bash
rm -rf local/hermes-sidecar
rm -rf hermes-agent-main/.venv
```

PowerShell:

```powershell
Remove-Item -Recurse -Force .\local\hermes-sidecar
Remove-Item -Recurse -Force .\hermes-agent-main\.venv
```
