# 选股模块技术方案

## 目标

在现有“单股分析”能力前增加一层“股票池筛选”，先从一批股票中挑出更适合买入的候选，再决定是否进入完整 AI 分析链路。

第一版目标是：

- 不新增环境变量
- 不新增数据库表
- 不改现有调度主流程
- 先提供后端服务与 API，便于 Web、Desktop、Bot 后续接入

## 范围

### 已实现

- 新增服务层：`src/services/stock_selector_service.py`
- 新增接口：`POST /api/v1/selector/run`
- Web 新增独立“选股”页面入口，可直接执行筛选并查看候选/排除结果
- 支持两种股票池来源：
  - 请求体里的 `stock_codes`
  - 当前 `STOCK_LIST`
- 返回：
  - 候选股票列表
  - 买点区间 / 止损 / 止盈
  - 排除原因
  - 评估摘要

### 暂未纳入

- 全市场扫描
- 定时选股任务
- 落库保存选股快照
- 基本面、新闻、回测结果参与综合打分

## 设计思路

采用“两阶段架构”：

1. 选股层
   复用 `src/stock_analyzer.py` 的技术评分，对股票池批量打分、排序、筛选
2. 深度分析层
   对 Top N 候选再调用现有 `src/core/pipeline.py` / `DecisionAgent` 进行完整 AI 分析

第一版只实现第 1 层，让模块先能稳定跑起来。

## 核心复用点

- `DataFetcherManager`
  复用现有多数据源日线 / 实时行情获取能力
- `StockTrendAnalyzer`
  复用趋势、乖离率、量能、支撑、MACD、RSI 综合评分
- `STOCK_LIST`
  复用现有自选股配置，不引入新配置项

## 接口契约

### 请求

```json
{
  "stock_codes": ["600519", "000001", "AAPL"],
  "top_n": 10,
  "min_score": 60,
  "days": 120,
  "include_watchlist": true,
  "include_realtime": true
}
```

### 响应

```json
{
  "meta": {
    "source": "request",
    "requested_count": 3,
    "resolved_count": 3,
    "evaluated_count": 3,
    "candidate_count": 2,
    "excluded_count": 1,
    "top_n": 10,
    "min_score": 60
  },
  "items": [
    {
      "stock_code": "600519",
      "score": 82,
      "buy_signal": "强烈买入",
      "buy_zone_low": 99.0,
      "buy_zone_high": 100.0
    }
  ],
  "excluded": [
    {
      "stock_code": "300750",
      "reason": "综合评分 58 低于阈值 60"
    }
  ]
}
```

## 当前筛选规则

入选条件：

- `signal_score >= min_score`
- `buy_signal` 属于“买入 / 强烈买入”

排序规则：

1. 综合评分高优先
2. 趋势强度高优先
3. 更贴近 MA5 的标的优先

买点区间规则：

- 优先使用 MA5 / MA10 / MA20 等已有支撑位
- 止损位默认取买点下沿的 97%
- 止盈位优先取最近 20 日压力位

## 后续扩展建议

第二阶段可继续补：

- 基本面与新闻信号纳入权重
- 回测命中率参与策略评分
- 选股快照落库与历史对比
- `/monitor` 或首页接入候选榜单
- 定时“每日选股”推送
