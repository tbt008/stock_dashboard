# Hermes Codex Sidecar 集成

本文说明如何把仓库内的 [`hermes-agent-main`](../hermes-agent-main) 当作本地 sidecar 启动，并让 `daily_stock_analysis-main` 通过 Hermes 的 Codex / Responses 适配链路运行主分析流程。

## 适用场景

- 你已经把 `hermes-agent-main` 放进当前仓库。
- 你希望复用 Hermes 对 GPT-5 / Codex / Responses API 的适配逻辑。
- 你希望不改现有 `.env` 文件，只在当前运行进程里把主分析模型切到 Hermes。

## 一键启动

在仓库根目录执行：

```bash
python scripts/run_with_hermes_codex.py -- --serve
```

常见变体：

```bash
# 只做 Hermes sidecar 冒烟测试，不启动 daily_stock_analysis-main
python scripts/run_with_hermes_codex.py --skip-daily --smoke-test

# 通过 Hermes 跑一次 dry-run
python scripts/run_with_hermes_codex.py -- --dry-run

# 手动指定上游模型 / 端口
python scripts/run_with_hermes_codex.py --hermes-model gpt-5.4 --hermes-port 8643 -- --serve
```

## 脚本会做什么

`scripts/run_with_hermes_codex.py` 会按下面的顺序执行：

1. 在 `hermes-agent-main/.venv` 创建或复用独立虚拟环境。
2. 安装 Hermes sidecar 所需的最小依赖：
   - 可编辑安装 `hermes-agent-main`
   - `aiohttp`
   - Windows 下额外安装 `pywinpty`
3. 在 `local/hermes-sidecar/home/config.yaml` 写入最小 Hermes 配置：
   - `model.provider=custom`
   - `model.default=<你的 GPT-5 / Codex 模型>`
   - `model.api_mode=codex_responses`
   - `terminal.backend=local`
4. 启动 Hermes OpenAI 兼容 API server，默认地址：
   - `http://127.0.0.1:8642/v1`
5. 仅在子进程环境里把 `daily_stock_analysis-main` 的主 LLM 改成指向本地 Hermes：
   - `OPENAI_BASE_URL=http://127.0.0.1:8642/v1`
   - `OPENAI_MODEL=hermes-agent`
   - `LITELLM_MODEL=openai/hermes-agent`
   - `VISION_MODEL=openai/hermes-agent`
6. 启动 `python main.py --serve`，或者你在 `--` 后面传入的其它参数。

## 上游模型与 Key 的取值顺序

## 问股对话启动前提

内嵌 Hermes 的问股对话链路在启动前，额外要求存在一个上游 OpenAI 兼容 Key。
运行时会优先从数据库配置中心读取这些 Key，而不是依赖单独维护的本地进程环境变量。

取值顺序如下：

1. 数据库配置中心中的 `DSA_HERMES_OPENAI_API_KEY`
2. 数据库配置中心中的 `OPENAI_API_KEYS`
3. 数据库配置中心中的 `AIHUBMIX_KEY`
4. 数据库配置中心中的 `OPENAI_API_KEY`

如果两者都为空，问股链路会在启动前直接报错：

`Hermes Codex upstream requires OpenAI-compatible credentials. Configure DSA_HERMES_OPENAI_API_KEY, OPENAI_API_KEYS, AIHUBMIX_KEY, or OPENAI_API_KEY before starting ask-stock chat.`

脚本默认按下面的顺序解析上游配置。

### 上游 `OPENAI_API_KEY`

1. `--upstream-api-key`
2. 当前 shell 的 `OPENAI_API_KEY`
3. 仓库根目录 `.env` 里的 `OPENAI_API_KEY`
4. `~/.codex/auth.json` 里的 `OPENAI_API_KEY`

### 上游 `OPENAI_BASE_URL`

1. `--upstream-base-url`
2. 当前 shell 的 `OPENAI_BASE_URL`
3. 仓库根目录 `.env` 里的 `OPENAI_BASE_URL`
4. 默认 `https://api.openai.com/v1`

脚本会自动把尾部的 `/responses`、`/chat/completions` 一类路径裁掉，再交给 Hermes 作为 base URL。

### 上游模型名

1. `--hermes-model`
2. 当前 shell 的 `OPENAI_MODEL`
3. 仓库根目录 `.env` 里的 `OPENAI_MODEL`
4. 默认 `gpt-5.3-codex`

## 为什么默认关闭项目内置 Agent

脚本会显式注入：

```bash
AGENT_MODE=false
```

原因不是功能缺失，而是协议边界不同：

- `daily_stock_analysis-main` 内置 Agent 会向模型下发本项目自己的 tool schema
- Hermes API server 会忽略客户端传入的 `tools`，只运行 Hermes 自己的 agent / toolset

如果继续强行打开项目内置 Agent，会出现“服务看起来启动了，但对话工具调用不兼容”的假正常状态。为了避免这个坑，sidecar 模式默认只接管：

- 主分析 LLM
- Vision / 图片理解链路

不接管：

- `daily_stock_analysis-main` 自身的 Agent 对话接口

## 运行产物位置

- Hermes 虚拟环境：`hermes-agent-main/.venv`
- Hermes 运行目录：`local/hermes-sidecar/home/`
- Hermes 日志：`local/hermes-sidecar/logs/hermes-gateway.log`

这些目录默认不会修改仓库根目录 `.env`。

## 已知限制

- Hermes sidecar 模式默认服务的是主分析流程，不是本项目内置 Agent。
- 内嵌 Hermes 的问股对话链路仍要求先提供 `DSA_HERMES_OPENAI_API_KEY` 或 `OPENAI_API_KEY`，否则不会启动 Hermes 上游会话。
- 若你的上游代理并不支持 `codex_responses` 风格请求，需要手动换成兼容模型或兼容网关。
- Hermes 官方 README 更推荐在 Linux / WSL2 运行；本仓库脚本已尽量把 Windows 本地启动路径收敛到最小依赖集合，但仍建议优先在稳定的 Python 3.11 环境下运行。

## 回滚

停止脚本即可回滚当前运行态。

如果你不再需要这套 sidecar 运行方式，可以删除本地运行产物：

```bash
rm -rf local/hermes-sidecar
rm -rf hermes-agent-main/.venv
```

Windows PowerShell：

```powershell
Remove-Item -Recurse -Force .\local\hermes-sidecar
Remove-Item -Recurse -Force .\hermes-agent-main\.venv
```
