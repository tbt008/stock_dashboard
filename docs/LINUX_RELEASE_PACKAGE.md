# Linux 发布包使用说明

本文说明如何在本地打出一个可上传到 Linux 服务器的发布包，然后在服务器上直接解压、配置并运行。

这套方式的目标是尽量接近“发一个 jar 包到服务器再启动”，避免服务器端先 `git clone`。

## 本地打包

在仓库根目录执行：

```powershell
pwsh -File .\scripts\build-linux-release.ps1
```

如果你在 Windows PowerShell 里，也可以直接运行：

```powershell
.\scripts\build-linux-release.ps1
```

脚本会做这些事：

1. 构建前端静态资源
2. 排除本地运行态和敏感文件
3. 生成发布包到 `dist/releases/`
4. 同时生成对应的 `sha256` 文件

输出示例：

- `dist/releases/daily-stock-analysis-linux-20260421-010000.tar.gz`
- `dist/releases/daily-stock-analysis-linux-20260421-010000.sha256`

## 发布包内容

发布包默认包含：

- `daily_stock_analysis-main` 主项目代码
- `hermes-agent-main` 源码
- 已构建好的 `static/` 前端资源
- Linux 安装/启动辅助脚本

发布包默认不包含：

- `.env`
- `data/`
- `logs/`
- `reports/`
- `local/`
- 任意本地虚拟环境
- 任意 `node_modules`

## 上传到服务器

示例：

```bash
scp dist/releases/daily-stock-analysis-linux-*.tar.gz root@your-server:/opt/
scp dist/releases/daily-stock-analysis-linux-*.sha256 root@your-server:/opt/
```

## 服务器上解压

```bash
mkdir -p /opt/daily-stock-analysis-main
tar -xzf /opt/daily-stock-analysis-linux-*.tar.gz -C /opt/daily-stock-analysis-main
cd /opt/daily-stock-analysis-main
```

## 服务器初始化

确保服务器至少有：

- `python3`
- `python3-venv`
- `curl`
- `nginx`

如果还没有：

```bash
apt update
apt install -y python3 python3-venv curl nginx build-essential
```

然后执行安装脚本：

```bash
bash scripts/install_linux_release.sh
```

这个脚本会：

1. 创建 `venv`
2. 安装 `requirements.txt`
3. 若 `.env` 不存在，则从 `.env.example` 复制一份

## 配置 `.env`

至少需要配置：

```env
OPENAI_API_KEY=你的上游Key
OPENAI_BASE_URL=你的上游OpenAI兼容地址
OPENAI_MODEL=gpt-5.4

STOCK_LIST=000001,600519,AAPL
REPORT_LANGUAGE=zh
ADMIN_AUTH_ENABLED=true
```

说明：

- `OPENAI_*` 是上游模型配置，不是本地 Hermes 地址
- 运行时会自动拉起仓库内的 `hermes-agent-main` 作为 sidecar
- sidecar 默认只接管主分析链路，不接管项目内置 Agent 对话链路

## 启动

先手工启动验证：

```bash
bash scripts/start_linux_release.sh
```

默认监听：

- Web: `127.0.0.1:8001`
- Hermes sidecar: `127.0.0.1:8642`

如果要改端口：

```bash
HOST=127.0.0.1 PORT=9001 bash scripts/start_linux_release.sh
```

## systemd 常驻

示例服务文件：

```ini
[Unit]
Description=Daily Stock Analysis with Hermes Sidecar
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/daily-stock-analysis-main
Environment=PYTHONUNBUFFERED=1
ExecStart=/opt/daily-stock-analysis-main/venv/bin/python /opt/daily-stock-analysis-main/scripts/run_with_hermes_codex.py --skip-bootstrap -- --serve-only --host 127.0.0.1 --port 8001
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

## Nginx 反代

示例：

```nginx
server {
    listen 80;
    server_name your-domain-or-ip;

    client_max_body_size 20m;

    location / {
        proxy_pass http://127.0.0.1:8001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

## 查看日志

项目日志：

```bash
tail -f logs/stock_analysis_*.log
```

Hermes sidecar 日志：

```bash
tail -f local/hermes-sidecar/logs/hermes-gateway.log
```
