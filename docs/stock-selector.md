# 选股模块说明

## 当前能力

- 后端服务：`src/services/stock_selector_service.py`
- 选股接口：`POST /api/v1/selector/run`
- 自选股接口：
  - `GET /api/v1/watchlist`
  - `POST /api/v1/watchlist`
  - `DELETE /api/v1/watchlist/{stock_code}`

## 选股输入来源

选股服务会从以下来源解析股票池：

- 显式传入的 `stock_codes`
- 数据库自选股表 `watchlists` / `watchlist_items`

当 `include_watchlist=true` 且请求未传 `stock_codes` 时，选股服务会优先使用数据库中的当前自选股列表。

## 自选股存储

自 2026-04 起，Web 自选股运行时统一使用：

- 主表：`watchlists`
- 明细表：`watchlist_items`

兼容性说明：

- `STOCK_LIST` 仅保留为数据库配置镜像，用于兼容旧逻辑
- 旧表 `stock_watchlist_items` 不再作为运行时读取来源
- 如需处理历史旧表，请执行一次性迁移脚本：`python scripts/migrate_watchlist_tables.py`

## 返回结果

`/api/v1/selector/run` 会返回：

- 候选股票列表
- 买点区间 / 止损 / 止盈
- 排除原因
- 评估摘要

## Web 端本地持久化

Web 选股页现会把当前股票池输入和筛选参数保存到浏览器 `localStorage`：

- 刷新页面后，当前草稿会自动恢复
- 每次成功执行选股后，会写入一条最近记录
- 最近记录可在页面内直接恢复或删除

该能力仅在当前浏览器本地生效，不会新增后端数据库记录，也不改变 `/api/v1/selector/run` 的接口契约。

## 后续可扩展方向

- 把基本面、新闻、回测结果纳入打分
- 增加选股快照落库和对比
- 支持定时选股任务
