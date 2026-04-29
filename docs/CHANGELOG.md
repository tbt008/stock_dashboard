# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

> For user-friendly release highlights, see the [GitHub Releases](https://github.com/ZhuLinsen/daily_stock_analysis/releases) page.

## [Unreleased]
- [改进] Web 选股页新增本地草稿持久化与最近记录，刷新页面后保留股票池输入，并可一键恢复最近几次选股条件
- [修复] Web 问股对话改为真正按 SSE 增量渲染 Hermes 输出，分析页在任务完成后会自动切换到最新报告并减少“必须手动刷新才更新”的情况
- [改进] 默认分析并发提升到 6，并为市场总览/盯盘接口复用线程池以减少高频请求的线程创建开销
- [改进] Web 市场总览页重做为深色移动交易看板风格，按情绪、仓位、操作和板块分区重排首页信息层级
- [改进] 运行时数据库链路移除 SQLite fallback 与 SQLite 专用配置，统一要求使用 MySQL（DATABASE_URL 或 MYSQL_*）
- [改进] 自选股迁移脚本现会对统一表 `watchlist_items` 做股票代码规范化与等价去重，清理 `002309.SZ` / `002309` 这类混用格式
- [改进] Web 配置总览与系统设置页改为可切换工作区视图，减少长页面滚动并补充分类/工作区导航与下拉切换
- [改进] 新增一次性脚本 `scripts/migrate_watchlist_tables.py`，用于归档旧表 `stock_watchlist_items`、迁移历史数据到 `watchlists` / `watchlist_items` 并删除旧表；运行时代码已移除对旧表的直接依赖
- [修复] Windows 下 Hermes ask-stock sidecar 启动前会清理触发 `WinError 87` 的陈旧 `gateway.pid`，避免健康检查卡死在旧 PID 检测
- [修复] Web 分析页区分本地请求超时与上游服务超时，隐藏通用 axios 超时细节，并将分析请求超时预算提升到 120 秒
- [改进] 自选股运行时读写现统一切换到 `watchlists` / `watchlist_items`，旧表 `stock_watchlist_items` 不再作为运行时来源，避免同一项目同时维护两套自选表
- [改进] Web 市场总览页改为更克制的中文工作台风格，收紧卡片圆角与层级，并在分区缺数时统一使用骨架占位而不是整页等待
- [改进] Hermes 问股 sidecar、本地 Hermes 启动脚本与仓库内 AI review 脚本现统一优先从数据库配置中心读取 LLM 相关密钥，不再各自依赖独立的进程环境变量来源
- [修复] 问股页现在会在启动 Hermes ask-stock 对话前预检 `DSA_HERMES_OPENAI_API_KEY` / `OPENAI_API_KEY`，缺失时直接给出配置指引而不是等首次发送后再报运行时错误
- [改进] Web 选股页完成全中文化，统一输入区、统计卡片、候选结果与排除说明文案
- [改进] Web 聊天页、监控页与持仓页完成一轮逐页文案中文收口与紧凑简约化调整，统一清理剩余乱码标签、说明文案与过度卡片化的信息区块。
- [改进] Web 前端工作台与设置页更新为更克制的深色简约风格，统一侧边栏、卡片、按钮和输入框视觉。
- [改进] 自选股列表改为独立数据库表存储并新增 `/api/v1/watchlist` 接口，Web 端问股会话选择移除本地 `localStorage` 依赖，聊天记录与分析记录继续统一保存在数据库中
- [改进] 运行时配置改为只从数据库配置中心加载；`main.py` 的定时重载、Web 配置导出与 `Config` 热更新链路不再依赖本地 `.env` / `config.json` 兜底。
- [修复] Web 首页市场总览接口改为限时聚合后端真实数据，超时字段直接按部分结果返回并在前端提示“先显示已返回部分”，同时优化 `/monitor` 分时图坐标范围与折线样式，避免早盘数据挤在左侧和价格轴留白过大
- [修复] Web 首页 A 股市场统计优先使用 akshare `stock_market_activity_legu()` 快速获取上涨/下跌/涨停/跌停真实家数，避免全市场行情慢查导致首页长期显示 0
- [改进] 后端存储现支持 MySQL 作为主数据库连接，运行时会在主库不可用时自动回退到本地 SQLite；同时补充 `MYSQL_*` / `DATABASE_FALLBACK_TO_SQLITE` 配置项与驱动依赖
- [改进] Web 首页改为大盘驾驶舱，新增市场总览、涨停/炸板/跌停统计、主线板块与入场建议，并将原首页分析工作台迁移到“分析”标签
- [新功能] Web 新增只读“配置总览”页面，可集中查看当前生效的系统提示词、交易技能/策略蓝图、运行摘要与已脱敏的配置快照
- [修复] Bot dispatcher 现在只保留 `/new` 和 `/clear` 两个显式命令；其他消息包括未注册的斜杠输入都会按自然语言原样交给 Agent，不再自动改写成 `/ask`、`/chat` 或 `/help`
- [修复] Feishu / Stream Bot 的自然语言问股路由不再把 `A股`、`B股` 等市场标签里的单字母误识别成美股代码，避免把纯市场方向问题错误改写成 `/ask A ...`
- [修复] Hermes Agent 内嵌运行时与问股 sidecar 现统一继承项目当前 OpenAI 兼容模型、base URL 与 reasoning 配置，避免 Bot 或问股链路继续回落到旧的硬编码上游导致 503
- [改进] 飞书 Stream Bot 现会先回复带表情的“已收到/处理中”卡片，并在 Agent 执行阶段持续刷新状态；若底层执行器提供增量文本，还会同步预览部分正文
- [改进] 飞书应用机器人现在默认把非 `/` 开头的私聊消息视为聊天内容；常见问候会直接回复，能识别出股票代码或名称的消息会优先直达问股链路，并过滤失败占位消息避免污染后续会话上下文
- [新功能] Web 侧边栏新增“选股”页面入口，支持直接调用 `/api/v1/selector/run` 输入股票池或回退自选股执行批量技术筛选并查看候选与排除原因
- [改进] Web 首页历史分析列表支持直接把历史股票加入自选，市场情绪卡片与侧边导航布局同步优化了视觉对齐与观感
- [改进] Web 工作台重构为统一的管理台视觉骨架，收敛导航、页头、卡片与登录页样式到同一套青绿色控制台设计语言
- [新功能] 新增 `/api/v1/selector/run` 选股接口，可对请求股票池或当前 `STOCK_LIST` 执行批量技术筛选，返回候选股票、买点区间与排除原因
- [改进] 问股页 `/api/v1/agent/chat/stream` 现会把 Hermes 增量文本以 `text_delta` SSE 事件实时推送到前端，网页可边生成边显示回复正文
- [改进] `/monitor` 盯盘页顶部快捷切换现优先复用首页 `STOCK_LIST` 自选列表；当首页暂无自选时再回退到内置示例股票
- [新功能] 新增 Infoway 中国 A 股实时行情数据源；配置 `INFOWAY_API_KEY` 后，可为 A 股实时行情、日线/周线与 `/monitor` 分钟线提供额外数据来源
- [改进] `/monitor` 聚合接口不再等待慢速 quote 才返回，页面现按 quote / 图表分块加载，先到的数据先显示
- [修复] `/monitor` 分时主图改为围绕昨收做对称价格缩放，并修正 A 股午休前后共用同一横坐标导致的线条高度与位置失真
- [新功能] Web 首页新增自选股面板，支持把搜索结果加入 `STOCK_LIST`、从自选股直接发起分析，以及在首页删除自选项
- [修复] Hermes 问股工具现会先把股票名称、代码和 `query` 统一解析为标准证券标识，避免中文名称直接传入数据源或搜索工具导致整链路失败
- [改进] 问股页不再依赖 AGENT_MODE 开关预检，现会直接尝试通过 Hermes Agent 执行并返回真实运行错误
- [修复] 问股页会根据 Agent 不可用的具体原因展示准确引导，并识别缺少模型运行时来源的不可用状态
- [改进] 本地持久化配置默认从根目录 `.env` 切换为 `local/config.json`，桌面端示例与配置导入导出同步适配 JSON，同时保留旧 `.env` 路径兼容兜底。
- [改进] `/monitor` 盯盘页分时主图扩展到接近半屏的盯盘布局，补充成交额、均价偏离、接口耗时等盘中信息，并修正自动补全代码走错市场导致的慢加载问题。
- [修复] 问股页现在会先探测 Agent 能力状态；当 Agent 模式未开启时，页面直接展示设置引导并禁用发送，避免进入功能后才弹出错误告警。
- [新功能] WebUI 新增 `/monitor` 动态盯盘页，支持分时、1 分、5 分、日线、周线切换，并展示实时走势解读、量能观察与支撑压力位。
- [改进] `/monitor` 盯盘页现接入真实行情 API，后端新增 `GET /api/v1/stocks/{code}/monitor` 聚合实时行情、分钟级图表与日/周线数据。
- [改进] `/monitor` 的 A 股盯盘数据源现优先切换为东方财富系免费接口，分钟线优先 `efinance`，失败后回退 `akshare`。
- [修复] `/monitor` 的 A 股分钟线在东方财富链路连续失败时，现会自动回退到 YFinance 分钟数据，避免接口直接返回 500。
- [改进] `/monitor` 盯盘页现会并发请求 `/quote` 与 `/monitor`，优先显示先返回的实时行情；A 股东财 quote 源也改为并发抢首个可用结果。
- [改进] 默认实时行情与 `/monitor` A 股分时链路已停用东方财富相关接口；运行时会跳过 `efinance` / `akshare_em`，默认改走 `tencent,akshare_sina,tushare` 与通用分钟线源。

- [???] Web ?????????????????????????????????

- [鏀硅繘] 灏?WebUI / FastAPI 榛樿鏈嶅姟绔彛缁熶竴浠?`8000` 璋冩暣涓?`8050`锛屽苟鍚屾妗岄潰绔€丏ocker銆佹祴璇曚笌鏂囨。銆?
- [鏂板姛鑳絔 鏂板 `scripts/build-linux-release.ps1`銆乣scripts/install_linux_release.sh`銆乣scripts/start_linux_release.sh`锛屾敮鎸佷粠鏈湴宸ヤ綔鍖烘墦鍑?Linux 鍙戝竷鍖呭苟鍦ㄦ湇鍔″櫒瑙ｅ帇鍚庣洿鎺ュ畨瑁呰繍琛?
- [鏂板姛鑳絔 鏂板 `scripts/run_with_hermes_codex.py`锛屽彲灏嗕粨搴撳唴 `hermes-agent-main` 浣滀负鏈湴 Hermes OpenAI 鍏煎 sidecar 鍚姩锛屽苟閫氳繃 Codex / Responses 閫傞厤閾捐矾椹卞姩 `daily_stock_analysis-main` 涓诲垎鏋愭祦绋?
- [改进] Agent 问股 API 现改为通过 `hermes-agent-main` 执行底层 loop，保留现有系统提示词，并通过本地内部工具桥接复用 DSA 的行情、K 线、技术分析与新闻搜索工具
<!-- 鏂版潯鐩牸寮忥細- [绫诲瀷] 鎻忚堪锛堢被鍨嬪彇鍊硷細鏂板姛鑳?鏀硅繘/淇/鏂囨。/娴嬭瘯/chore锛?->
<!-- 姣忔潯鐙珛涓€琛岃拷鍔犲埌鏈鏈熬锛屾棤闇€鍒嗙被鏍囬锛屽悎骞舵椂鍐茬獊鏈€灏?-->

- [淇] 澶х洏澶嶇洏閾捐矾鎺ュ叆 `REPORT_LANGUAGE`锛歚REPORT_LANGUAGE=en` 鏃讹紝A 鑲?鍚堝苟澶嶇洏鐨?Prompt銆佺珷鑺傛爣棰樸€佹ā鏉垮厹搴曟枃妗堜笌閫氱煡鍖呰鏍囬缁熶竴鏀逛负鑻辨枃锛岄伩鍏嶅嚭鐜拌嫳鏂囨鏂囧鍖呬腑鏂囨爣棰樼殑闂銆?- [淇] `AGENT_MAX_STEPS` 鍦?orchestrator 澶?Agent 妯″紡涓嬬粺涓€鏄庣‘涓衡€滈粯璁や綔涓哄悇瀛?Agent 鐨勬鏁颁笂闄愯€岄潪纭鐩栵紱TechnicalAgent 绛夐珮榛樿鍊?Agent 浼氳灏侀《銆佷綆榛樿鍊?Agent 淇濇寔鍘熷€硷紱褰撶敤鎴蜂富鍔ㄨ皟楂橈紙>10锛夋椂锛屽啀缁熶竴瑕嗙洊鎵€鏈夊瓙 Agent 閲囩敤鍏ㄥ眬鍊尖€濓紝鍚屾椂淇鐢ㄦ埛璁剧疆 12 浣?TechnicalAgent 浠嶄互榛樿 6 姝ヨ繍琛屽苟鎶?"Agent exceeded max steps" 鐨勯棶棰橈紙fixes #1026锛?- [淇] Specialist锛圫kill锛堿gent 澶辫触涓嶅啀涓柇鏁翠釜鍒嗘瀽绠＄嚎锛屾敼涓轰笌 intel/risk 鐩稿悓鐨勪紭闆呴檷绾х瓥鐣?- [鏀硅繘] Agent 瓒呮鏁伴敊璇俊鎭鍔?AGENT_MAX_STEPS 璋冩暣鎻愮ず锛屽府鍔╃敤鎴疯嚜鍔╂帓鏌?- [淇] **MiniMax-M2.7 妯″瀷杩炴帴娴嬭瘯鏀寔** 鈥?淇 LLM 閫氶亾杩炴帴娴嬭瘯鍦?MiniMax-M2.7 妯″瀷涓嬭繑鍥?"Empty response" 鐨勯棶棰橈紱澧炲姞浜?`max_tokens` 涓婇檺锛?鈫?56锛変互瀹圭撼 MiniMax 鎬濊€冭繃绋嬶紝骞舵坊鍔?`content_blocks` 鏍煎紡瑙ｆ瀽閫昏緫缁熶竴澶勭悊 MiniMax 鍝嶅簲鏍煎紡宸紓銆?- [淇] 绉婚櫎 `HistoryItem` 涓?`ReportSummary` 鍝嶅簲 Schema 涓?`sentiment_score` 鐨?`ge=0/le=100` 绾︽潫锛坒ixes #942锛夆€斺€斿巻鍙插簱涓瓨鍌ㄧ殑瓒呰寖鍥磋礋鍊兼垨澶т簬 100 鐨勬儏缁瘎鍒嗕笉鍐嶈Е鍙?Pydantic ValidationError锛屽巻鍙插垪琛ㄤ笌璇︽儏鎺ュ彛鎭㈠姝ｅ父杩斿洖銆?- [鏀硅繘] 鍚庣鑲＄エ鍚嶇О瑙ｆ瀽鏀逛负浼樺厛澶嶇敤鍓嶇 `stocks.index.json` 鍏ㄩ噺绱㈠紩骞舵噿鍔犺浇缂撳瓨锛涚函鍚庣/缂哄け闈欐€佽祫婧愬満鏅潤榛橀檷绾у洖 `STOCK_NAME_MAP` 涓庡師鏈夋暟鎹簮鍥為€€閾捐矾銆?- [鏀硅繘] Agent IntelAgent 鏂板鍏徃鍏憡鎼滅储缁村害锛堜笂浜ゆ墍/娣变氦鎵€/cninfo锛変笌涓诲姏璧勯噾娴佸伐鍏凤紙get_capital_flow锛夛紝淇 Agent 妯″紡涓嬪叕鍛婂拰璧勯噾娴佹暟鎹粡甯哥己澶辩殑闂
- [淇] webui_frontend.py 鍦?static/index.html 瀛樺湪浣?static/assets/ 缂哄け鏃跺彂鍑烘槑纭鍛婏紝閬垮厤鐢ㄦ埛鍥?CSS/JS 璧勬簮缂哄け瀵艰嚧椤甸潰鍏冪礌寮傚父鍙樺ぇ鍗存棤浠庢帓鏌?- [淇] `StockAnalysisPipeline` 鎼滅储鏈嶅姟涓庣ぞ浜よ垎鎯呮湇鍔℃敼涓哄彲閫夐檷绾у垵濮嬪寲锛氫换涓€鏈嶅姟鍒濆鍖栧紓甯告椂璁板綍 warning 骞朵互绂佺敤鐘舵€佺户缁繍琛岋紝閬垮厤澶栭儴渚濊禆鎶栧姩闃诲涓诲垎鏋愰摼璺笌 SSE 杩涘害鍥炶皟銆?- [鏂囨。] DEPLOY.md 鍜?deploy-webui-cloud.md 鏂板"UI 鍏冪礌寮傚父鍙樺ぇ/甯冨眬閿欎贡"鎺掓煡姝ラ锛堥噸寤?Docker 闀滃儚鎴栨墜鍔ㄦ墽琛?npm run build锛?- [鏂囨。] 琛ュ厖椋炰功 Webhook 閰嶇疆璇存槑锛氬己璋?`FEISHU_WEBHOOK_URL` 鏄兢閫氱煡蹇呭～椤广€乣FEISHU_WEBHOOK_SECRET` 涓庨涔︽満鍣ㄤ汉銆岀鍚嶆牎楠屻€嶅繀椤讳袱绔悓鏃跺惎鐢ㄦ垨鍚屾椂鍏抽棴銆乣FEISHU_APP_SECRET` 浠呯敤浜庡簲鐢?Stream Bot 妯″紡涓嶅彲鏇夸唬 Webhook锛涘悓姝ュ畬鍠勮嫳鏂囨寚鍗楀苟鍦?`.env.example` 涓虹浉鍏抽厤缃」琛ュ厖鍐呰仈璇存槑娉ㄩ噴
- [鏀硅繘] OpenAI 鍏煎妯″瀷閰嶇疆鏂板 `OPENAI_REASONING_EFFORT` 涓?`OPENAI_DISABLE_RESPONSE_STORAGE`锛屽彲涓?GPT-5 绫绘ā鍨嬮€忎紶鎺ㄧ悊寮哄害涓?`store=false` 鎺у埗锛涘悓姝ヨˉ鍏?`.env.example` 涓?LLM 閰嶇疆鎸囧崡绀轰緥銆?
- [鏂板姛鑳絔 闆嗘垚 Longbridge OpenAPI 浣滀负缇庤偂/娓偂鍙€夋暟鎹簮锛涢厤缃?`LONGBRIDGE_*` 鍚庝紭鍏堜娇鐢ㄩ暱妗ヨ幏鍙栨棩绾夸笌瀹炴椂琛屾儏锛孻Finance / AkShare 鍏滃簳锛涙湭閰嶇疆鏃惰涓轰笌姝ゅ墠涓€鑷淬€傞暱妗ヨ仈璋冭浣跨敤 `tests/longbridge_live_smoke.py`锛堟墜鍔ㄨ剼鏈紝涓嶅弬涓?pytest 鏀堕泦锛夈€?- [鏂囨。] 婢勬竻 README锛堜腑/鑻?绻侊級涓暱妗ャ€岄閫?/ 鍏滃簳 / 鏈厤缃笉璋冪敤銆嶇殑杈圭晫锛沗docs/README_EN.md` / `docs/README_CHT.md` 椤堕儴瀵艰埅涓庡畬鏁存寚鍗楅摼鎺ユ敼涓?`./` 鐩稿璺緞锛岄伩鍏嶅湪鏂囨。瀛愮洰褰曚笅瑙ｆ瀽閿欒锛沗LONGBRIDGE_PRINT_QUOTE_PACKAGES` 涓庝唬鐮佸強 `.env.example` 瀵归綈涓烘湭璁剧疆鏃堕粯璁ゅ叧闂€?- [淇] 娓偂鍚嶇О鑾峰彇澶辫触闂 鈥?淇褰撲富鏁版嵁婧愬瓧娈电己澶辨椂鏃犳硶姝ｇ‘鍥為€€鍒板鐢ㄥ瓧娈佃幏鍙栨腐鑲″悕绉扮殑闂锛坒ixes #940锛?- [淇] SSE 浠诲姟娴佹柇寮€鏃?CancelledError 琚潤榛樺悶鎺夐棶棰?鈥?淇 SSE 娴佷腑鏂椂寮傚父鏈悜涓婃姏鍑哄鑷存晠闅滄棤鏃ュ織鍙煡鐨勯棶棰橈紝鐜板湪姝ｇ‘ re-raise CancelledError锛坒ixes #967锛?- [淇] Agent SSE 娴佹竻鐞嗛樁娈甸潤榛樺悶鎺夊悗鍙版墽琛屽櫒寮傚父 鈥?娴佺粨鏉熸椂鍚庡彴浠诲姟寮傚父鐜板湪姝ｇ‘璁板綍骞朵笂鎶ワ紝閬垮厤閿欒鏃犳硶鎰熺煡锛坒ixes #969锛?- [鏂囨。] FAQ 琛ュ厖 Ollama `OllamaException / APIConnectionError` 杩炴帴澶辫触鎺掗殰鏉＄洰锛圦12c锛夛紝瑕嗙洊鏈嶅姟鏈惎鍔ㄣ€乁RL 閰嶇疆閿欒銆佹ā鍨嬪墠缂€缂哄け銆佹ā鍨嬫湭涓嬭浇銆佽繙绋嬮槻鐏绛?5 涓鏌ョ偣
- [淇] 鎶€鑳藉姞杞藉紓甯歌闈欓粯鍚炴病闂 鈥?鍦?ask.py銆乻kills/aggregator.py銆乻kills/router.py 鐨勯潤榛?except 鍧楄ˉ鍏?logger.warning 鏃ュ織锛岀‘淇濇妧鑳藉垪琛ㄤ负绌烘椂鏈夋棩蹇楀彲鏌ワ紙fixes #970锛?- [淇] SQLite 涓诲啓鍏ラ摼璺幇鍦ㄥ `stock_daily(code,date)` 浣跨敤鎵归噺鍘熷瓙 upsert锛屽苟鍦ㄦ枃浠跺瀷 SQLite 杩炴帴涓婇粯璁ゅ惎鐢?`WAL`銆乣busy_timeout` 涓庢湁闄愬啓鍏ラ噸璇曪紝闄嶄綆鎵归噺鍒嗘瀽鍜屽苟鍙戝洖鍐欏満鏅笅鐨勯攣绔炰簤涓庡悶鍚愭姈鍔紝杩斿洖鍊间腑鐨勨€滄柊澧炴暟鈥濇敼涓烘寜鏈鐪熸鎻掑叆绐楀彛璁＄畻锛堝苟鍙戝満鏅笉鍐嶆妸骞惰鍐欏叆琛岃绠楀叆褰撳墠璋冪敤锛夈€?- [淇] 浼樺寲澶?Agent 涓庡崟 Agent 鐨勯绠楁姢鏍忚涔夛細褰撳悗缁樁娈?姝ラ鍓╀綑棰勭畻浣庝簬鏈€灏忛槇鍊硷紙棣栭樁娈甸櫎澶栵級鏃朵細涓诲姩璺宠繃骞惰繘琛岄檷绾у鐞嗭紱鑻ュ綋鍓嶅凡瀹屾垚闃舵鍙敮鎸佹瀯寤洪檷绾ф姤鍛婏紝鍒欒繑鍥?`success=True` 骞舵惡甯﹂潪绌哄唴瀹癸紱鍚﹀垯杩斿洖 `success=False`銆乣content=""`锛沗run_agent_loop` 棰勭畻杩囦綆鏃跺綋鍓嶄粛杩斿洖澶辫触闄嶇骇璇箟锛坄success=False`銆乣content=""`锛夛紝`AgentExecutor` 淇濇寔缁熶竴涓嬫父濂戠害銆?

- [鏂板姛鑳絔 tushare鏀寔娓偂鏌ヨ 鈥?閰嶇疆浜唗ushare鍑瘉鐨勭敤鎴蜂細璋冪敤hk_daily鎺ュ彛鑾峰彇鏁版嵁锛屽鏋滅敤鎴穞ushare鏉冮檺涓嶅渚濈劧浼氬嚭鐜版暟鎹煡璇㈠紓甯哥殑鎯呭喌锛屽拰鏀归€犲墠鐩存帴鎶涘嚭涓嶆敮鎸佺殑寮傚父娴佺▼鐩稿悓銆?- [鏀硅繘] TushareFetcher `get_chip_distribution` 瀵规腐鑲＄洿鎺ヨ繑鍥?`None`锛屼笉璋冪敤 `cyq_chips`锛堟腐鑲℃殏涓嶆敮鎸佺鐮佸垎甯冿級銆?- [娴嬭瘯] 琛ュ厖 `get_chip_distribution` 鑾峰彇绛圭爜鍒嗗竷鐨勫崟鍏冩祴璇曘€?- [鏀硅繘] TushareFetcher `_normalize_data` 瀵规腐鑲★紙`hk_daily`锛変笉鍐嶅 `vol`/`amount` 鍋?A 鑲℃墜鈫掕偂銆佸崈鍏冣啋鍏?鐨勭缉鏀撅紝涓?Tushare 娓偂瀛楁璇箟涓€鑷淬€?- [娴嬭瘯] 琛ュ厖 `TushareFetcher._normalize_data` 娓偂涓?A 鑲?ETF 鍗曚綅澶勭悊鐨勫崟鍏冩祴璇曘€?- [鏂板姛鑳絔 闆嗘垚 Anspire Search 浣滀负鍙€夎涔夋悳绱㈠悗绔? 閰嶇疆 `ANSPIRE_*` 鍙娇鐢ˋnspire Search鑾峰彇瀹炴椂琛屾儏鍙婃柊闂昏祫璁紝鏈厤缃椂琛屼负涓庢鍓嶄竴鑷淬€侫nspire Search璇蜂娇鐢?`tests/test_anspire_search.py`锛堟墜鍔ㄨ剼鏈級銆?- [淇] GitHub Actions `daily_analysis.yml` 鏈敞鍏?`REPORT_LANGUAGE` 鐜鍙橀噺锛屽鑷寸敤鎴峰湪 Secrets/Variables 涓厤缃悗涓嶇敓鏁堬紙fixes #1013锛?- [淇] `GET /api/v1/analysis/status/{task_id}` 浠庢暟鎹簱鍥炲～宸插畬鎴愪换鍔℃椂缂哄皯 `current_price` / `change_pct`锛屽鑷撮椤垫姤鍛婅偂绁ㄥ悕鏃佷笉鏄剧ず瀹炴椂浠锋牸锛坒ixes #983锛?
## [3.12.0] - 2026-04-01

### 鍙戝竷浜偣

- 馃搳 **鍥炴祴椤垫柊澧?娆℃棩楠岃瘉"瑙嗗浘** 鈥?鍙寜鑲＄エ涓庢棩鏈熻寖鍥存煡鐪?AI 棰勬祴 vs 娆℃棩瀹為檯娑ㄨ穼锛屽鐢ㄥ巻鍙插垎鏋愪笌 1 鏃ュ洖娴嬬粨鏋滐紝蹇€熼獙璇佸垎鏋愬噯纭巼銆?- 馃敡 **LLM 鎺ュ叆浣撻獙绠€鍖?* 鈥?鐢ㄦ埛渚ф枃妗堢粺涓€鏀跺彛涓?涓绘ā鍨?/ 澶囬€夋ā鍨?/ 妯″瀷娓犻亾"锛屼笉鍐嶆妸 LiteLLM 褰撲綔鏅€氱敤鎴峰繀瀛︽蹇碉紝鐜版湁閰嶇疆閿繚鎸佸吋瀹广€?- 馃惓 **Docker / WebUI 杩愯鏃剁ǔ鎬佽ˉ寮?* 鈥?淇绯荤粺璁剧疆淇濆瓨鍚庨厤缃笉鐢熸晥銆佸惎鍔ㄦ棭鏈熸棩蹇楃己澶便€侀鏋勫缓闈欐€佽祫婧愬鐢ㄧ瓑闂锛岄檷浣庡鍣ㄥ寲閮ㄧ讲鐨勮繍缁存懇鎿︺€?- 馃敀 **瀹夊叏涓庡苟鍙戠ǔ瀹氭€у悓姝ュ寮?* 鈥?Discord 鍏ョ珯 Webhook 琛ラ綈 Ed25519 楠岀锛屼慨澶嶅苟鍙戞墽琛屾椂鍏变韩鐘舵€佹湭鍔犻攣銆佸崟鑲℃帹閫佹ā寮忛€氱煡骞跺彂澶嶇敤绛夐棶棰樸€?- 馃枼锔?**妗岄潰绔笌瀹氭椂浠诲姟缁嗚妭鎵撶（** 鈥?Windows 瀹夎鍣ㄦ敮鎸佽嚜閫夊畨瑁呯洰褰曪紝鍐呯疆瀹氭椂璋冨害鍣ㄦ劅鐭ヨ繍琛屼腑 SCHEDULE_TIME 鍙樻洿锛屾柇鐐圭画浼犳敼鎸夊競鍦烘椂鍖哄垽鏂€?
### 鏂板姛鑳?
- 馃搳 **鍥炴祴椤垫柊澧?娆℃棩楠岃瘉 / 1 鏃ョ獥鍙?瑙嗗浘** 鈥?鍙寜鑲＄エ浠ｇ爜涓庡垎鏋愭棩鏈熻寖鍥存煡鐪?AI 棰勬祴銆佹鏃ュ疄闄呮定璺屽強绛涢€夊尯闂村噯纭巼锛屽鐢ㄥ巻鍙插垎鏋愪笌 1 鏃ュ洖娴嬬粨鏋滃疄鐜般€?- 馃彿锔?**Web 璁剧疆椤垫柊澧炵増鏈俊鎭崱鐗?* 鈥?`apps/dsa-web` 鐜板湪浼氬湪鏋勫缓鏃舵敞鍏ュ墠绔寘鐗堟湰涓庢瀯寤烘椂闂达紝绯荤粺璁剧疆椤垫柊澧炲彧璇?鐗堟湰淇℃伅"鍖哄潡锛屽睍绀?`WebUI 鐗堟湰 / 鏋勫缓鏍囪瘑 / 鏋勫缓鏃堕棿`锛涘綋 `package.json` 浠嶄负鍗犱綅鐗堟湰 `0.0.0` 鏃讹紝浼氳嚜鍔ㄥ洖閫€涓烘瀯寤烘爣璇嗭紝鏂逛究 Docker 閲嶅缓鍚庡揩閫熺‘璁ゅ綋鍓嶉潤鎬佽祫婧愭槸鍚﹀凡缁忕敓鏁堛€?- 馃獰 **Windows 妗岄潰瀹夎鍣ㄦ敮鎸佽嚜閫夊畨瑁呯洰褰?* 鈥?瀹夎鍣ㄦ敼涓烘敮鎸佸湪瀹夎鍚戝涓嚜瀹氫箟瀹夎鐩綍锛屽畨瑁呭埌闈為粯璁ょ洏绗﹀悗浠嶆部鐢ㄧ幇鏈夋墦鍖呮€佺洰褰曢€昏緫鍦ㄥ畨瑁呯洰褰曟梺璇诲啓 `.env`銆乣data/stock_analysis.db` 鍜?`logs/desktop.log`锛屽悓鏃朵繚鐣?`win-unpacked` 鍏嶅畨瑁呭垎鍙戞柟寮忋€傚畨瑁呭櫒浠呮敮鎸佸綋鍓嶇敤鎴峰畨瑁呫€佸凡绂佺敤绠＄悊鍛樻彁鏉冿紙`allowElevation: false`锛夛紝骞堕€氳繃 NSIS `.onVerifyInstDir` 闃绘閫夋嫨绯荤粺淇濇姢鐩綍銆?
### 鏀硅繘

- 馃攷 **SerpAPI 姝ｆ枃琛ユ姄鑼冨洿鏀舵暃** 鈥?鑷劧鎼滅储缁撴灉涓嶅啀閫愭潯鍚屾鎶撳彇缃戦〉姝ｆ枃锛涚幇鍦ㄤ粎瀵规瀬灏戞暟楂樹綅涓旀憳瑕佹槑鏄句笉瓒崇殑缁撴灉锛屽湪鏇寸煭瓒呮椂棰勭畻鍐呭仛寤惰繜琛ユ姄锛屽苟浼樺厛澶嶇敤 SerpAPI 宸茶繑鍥炵殑缁撴瀯鍖栨憳瑕侊紝闄嶄綆鎼滅储閾捐矾灏惧欢杩熶笌鎱㈢珯鐐规斁澶ч闄┿€?- 馃 **LLM 鎺ュ叆浣撻獙绠€鍖?* 鈥?闈㈠悜鐢ㄦ埛鐨?AI 妯″瀷鎺ュ叆鏂囨宸茬粺涓€鏀跺彛涓?涓绘ā鍨?/ Agent 涓绘ā鍨?/ 澶囬€夋ā鍨?/ 妯″瀷娓犻亾 / 楂樼骇妯″瀷璺敱閰嶇疆"锛沇eb 璁剧疆椤点€侀厤缃厓鏁版嵁銆佹牎楠屾彁绀轰笌涓嫳鏂囨枃妗ｄ笉鍐嶆妸 LiteLLM 褰撲綔鏅€氱敤鎴烽粯璁ゅ繀瀛︽蹇碉紝鐜版湁 `LITELLM_*` / `LLM_CHANNELS` 閰嶇疆閿粛淇濇寔鍏煎銆?
### 淇

- 馃殌 **鍚姩鏃╂湡澶辫触鏃舵毚闇茬湡瀹炴牴鍥?* 鈥?`python main.py` 鐜板湪閫氳繃 stderr 鏆撮湶鐪熷疄鏍瑰洜锛宐ootstrap 闃舵涓嶅啀鍚戠‖缂栫爜 `logs/` 鐩綍鍐欏叆鏂囦欢鏃ュ織锛屾枃浠舵棩蹇楁帹杩熷埌 `config.log_dir` 鍙敤鍚庡垱寤猴紝閬垮厤鍋ュ悍鍚姩鍦ㄩ潪棰勬湡璺緞娈嬬暀鏃ュ織鏂囦欢銆?- 馃惓 **Docker WebUI 杩愯鏃朵紭鍏堝鐢ㄩ鏋勫缓闈欐€佽祫婧?* 鈥?`prepare_webui_frontend_assets()` 鐜板湪浼氬厛妫€鏌ラ暅鍍忓唴宸叉湁鐨?`static/index.html` 鏄惁鍙洿鎺ュ鐢紱褰撳鍣ㄨ繍琛屾椂涓嶅寘鍚?`apps/dsa-web` 婧愮爜鐩綍涓旀湭瀹夎 `npm` 鏃讹紝涔熶笉浼氳鎶?鏈壘鍒板墠绔」鐩紝鏃犳硶鑷姩鏋勫缓"锛屼粠鑰屾仮澶?Docker 閮ㄧ讲鍚庣殑 WebUI 鎵撳紑鑳藉姏銆?- 馃惓 **Docker WebUI 绯荤粺璁剧疆淇濆瓨鍚庨厤缃敓鏁?* 鈥?Docker 鍦烘櫙涓?WebUI 淇濆瓨 `STOCK_LIST`銆乣SCHEDULE_ENABLED`銆乣SCHEDULE_TIME`銆乣SCHEDULE_RUN_IMMEDIATELY`銆乣RUN_IMMEDIATELY` 鍚庯紝`Config` 浼氫紭鍏堣鍙栨寔涔呭寲 `.env` 涓殑鏂板€硷紝閬垮厤琚鍣ㄥ垱寤烘椂娉ㄥ叆鐨勬棫鐜鍙橀噺瑕嗙洊銆?- 馃搱 **甯傚満澶嶇洏 LLM max_tokens 鎻愬崌** 鈥?甯傚満澶嶇洏鐢熸垚閾捐矾灏?LLM `max_tokens` 浠?`2048` 鎻愬崌鍒?`8192`锛岄檷浣庨暱澶嶇洏杈撳嚭鍥?`MAX_TOKENS` 鎻愬墠鎴柇瀵艰嚧鍐呭鏈畬鎴愮殑姒傜巼銆?- 鈴?**鍐呯疆瀹氭椂璋冨害鍣ㄦ劅鐭?SCHEDULE_TIME 杩愯鏃跺彉鏇?* 鈥?璋冨害鍣ㄧ幇鍦ㄤ細鍦ㄨ繍琛屼腑鎰熺煡 WebUI 淇濆瓨鍚庣殑 `SCHEDULE_TIME` 鍙樺寲锛屽苟鍦ㄤ笅涓€杞鏌ユ椂閲嶇粦 daily job銆?- 馃獰 **Windows Release 娓犻亾缂栬緫鍣ㄤ繚鐣?MiniMax 妯″瀷鍓嶇紑** 鈥?娓犻亾妯″紡涓嬪～鍐?`minimax/<妯″瀷鍚?` 鏃讹紝鍚庣褰掍竴鍖栦笌 Web 璁剧疆椤佃繍琛屾椂妯″瀷鍒楄〃閮戒細淇濈暀璇ュ€煎師鏍凤紝涓嶅啀璇敼鍐欐垚 `openai/minimax/<妯″瀷鍚?`銆?- 馃 **Discord 鍏ョ珯 Webhook 琛ラ綈 Ed25519 楠岀** 鈥?`DiscordPlatform` 鐜板湪浼氬熀浜?`X-Signature-Ed25519`銆乣X-Signature-Timestamp` 鍜屽師濮嬭姹備綋鏍￠獙 Discord Interaction 绛惧悕锛涚己澶辩鍚嶅ご銆佸叕閽ユ牸寮忛潪娉曟垨绛惧悕涓嶅尮閰嶆椂鐩存帴鎷掔粷璇锋眰锛屽悓鏃跺 timestamp 鍋?卤5 鍒嗛挓鏃舵晥绐楀彛鏍￠獙浠ラ槻寰￠噸鏀炬敾鍑汇€?- 鈿欙笍 **STOCK_GROUP_N / EMAIL_GROUP_N 閰嶇疆鍏崇郴鏄庣‘鍖?* 鈥?鏄庣‘涓?`STOCK_LIST` 鐨勫叧绯伙紝骞跺湪閰嶇疆鏍￠獙涓瓒呭嚭 `STOCK_LIST` 鐨勯偖浠跺垎缁勭粰鍑?warning銆?- 馃棑锔?**鏂偣缁紶鏀规寜甯傚満鏃跺尯鍜屼氦鏄撴棩鍘嗗垽鏂?*锛坒ixes #880锛夆€?鑲＄エ鏁版嵁瀛樺湪鎬ф鏌ヤ笉鍐嶇洿鎺ヤ娇鐢ㄦ湇鍔″櫒鑷劧鏃ワ紝鑰屾槸鎸?A 鑲?/ 娓偂 / 缇庤偂鍚勮嚜甯傚満鏃跺尯瑙ｆ瀽"鏈€鏂板彲澶嶇敤浜ゆ槗鏃?銆?- 馃摠 **鍗曡偂鎺ㄩ€佹ā寮忎笉鍐嶅苟鍙戝鐢ㄥ叡浜€氱煡瀹炰緥** 鈥?`StockAnalysisPipeline.run()` 鐜板湪浼氫繚鐣欎釜鑲″垎鏋愬苟鍙戯紝浣嗘妸 `SINGLE_STOCK_NOTIFY=true` 涓嬬殑鍗虫椂閫氱煡鎸埌缁撴灉鏀堕泦渚т覆琛屽彂閫併€?- 馃攪 **瀹炴椂琛屾儏闄嶇骇鎻愮ず鏀跺彛涓哄崟娆″憡璀?* 鈥?鍒嗘瀽涓绘祦绋嬭幏鍙栬偂绁ㄥ悕绉版椂涓嶅啀鎻愬墠瑙﹀彂涓€娆″疄鏃惰鎯呮煡璇紝鍙湁鍦ㄥ叏閮ㄦ暟鎹簮閮戒笉鍙敤鏃舵墠鎻愮ず宸查檷绾т负鍘嗗彶鏀剁洏浠风户缁垎鏋愩€?- 馃攳 **A 鑲′腑鏂囪祫璁悳绱㈡仮澶嶄腑鏂囦紭鍏?* 鈥?`search_stock_news()` 鐜板湪浼氬湪棣栦釜 provider 涓昏杩斿洖鑻辨枃璧勮鏃剁户缁皾璇曞悗缁紩鎿庯紝骞跺皢鍚屾壒缁撴灉涓殑涓枃璧勮鎺掑埌鍓嶉潰銆?- 馃敀 **骞跺彂鎵ц鏃跺叡浜姸鎬佽ˉ榻愮粺涓€鍔犻攣** 鈥?淇骞跺彂鎵ц鏃跺叡浜姸鎬佺己灏戠粺涓€鍔犻攣鐨勯棶棰橈紝閬垮厤澶氱嚎绋嬪満鏅笅鐨勬暟鎹珵浜夈€?
### 娴嬭瘯

- 馃И **琛ュ厖璁剧疆椤电増鏈俊鎭洖褰掓祴璇?* 鈥?鏂板 Web 璁剧疆椤电増鏈俊鎭覆鏌撴柇瑷€锛屽苟瑕嗙洊鍗犱綅鐗堟湰 `0.0.0` 鑷姩鍥為€€涓烘瀯寤烘爣璇嗙殑閫昏緫銆?- 馃И **UI 娌荤悊涓庡叧閿矾寰勫洖褰掕ˉ寮?* 鈥?琛ュ厖 `SidebarNav`銆乣ChatPage`銆乣BacktestPage` 绛夌粍浠舵祴璇曪紝骞舵柊澧?UI governance 瀹堝崼锛屾寔缁槻姝氦浜掑厓绱犻噸鏂板紩鍏ュ師鐢?`title` 灞炴€ф垨鏃?`input-terminal` 鏍峰紡鍥炴祦銆傚悓姝ユ洿鏂?smoke / markdown drawer 鐩稿叧楠岃瘉锛岃鐩栦富棰樺崌绾у悗鐨勫叧閿富閾捐矾銆?
- [淇] 馃惓 **Docker WebUI 杩愯鏃朵紭鍏堝鐢ㄩ鏋勫缓闈欐€佽祫婧?* 鈥?`prepare_webui_frontend_assets()` 鐜板湪浼氬厛妫€鏌ラ暅鍍忓唴宸叉湁鐨?`static/index.html` 鏄惁鍙洿鎺ュ鐢紱褰撳鍣ㄨ繍琛屾椂涓嶅寘鍚?`apps/dsa-web` 婧愮爜鐩綍涓旀湭瀹夎 `npm` 鏃讹紝涔熶笉浼氳鎶モ€滄湭鎵惧埌鍓嶇椤圭洰锛屾棤娉曡嚜鍔ㄦ瀯寤衡€濓紝浠庤€屾仮澶?Docker 閮ㄧ讲鍚庣殑 WebUI 鎵撳紑鑳藉姏銆?- [鏀硅繘] 馃攷 **SerpAPI 姝ｆ枃琛ユ姄鑼冨洿鏀舵暃** 鈥?鑷劧鎼滅储缁撴灉涓嶅啀閫愭潯鍚屾鎶撳彇缃戦〉姝ｆ枃锛涚幇鍦ㄤ粎瀵规瀬灏戞暟楂樹綅涓旀憳瑕佹槑鏄句笉瓒崇殑缁撴灉锛屽湪鏇寸煭瓒呮椂棰勭畻鍐呭仛寤惰繜琛ユ姄锛屽苟浼樺厛澶嶇敤 SerpAPI 宸茶繑鍥炵殑缁撴瀯鍖栨憳瑕侊紝闄嶄綆鎼滅储閾捐矾灏惧欢杩熶笌鎱㈢珯鐐规斁澶ч闄┿€?- [淇] A 鑲″拰涓枃鑲＄エ鍚嶇О鍦烘櫙涓嬬殑鐩稿叧璧勮鎼滅储鎭㈠涓枃浼樺厛绛栫暐锛歚search_stock_news()` 鐜板湪浼氬湪棣栦釜 provider 涓昏杩斿洖鑻辨枃璧勮鏃剁户缁皾璇曞悗缁紩鎿庯紝骞跺皢鍚屾壒缁撴灉涓殑涓枃璧勮鎺掑埌鍓嶉潰锛涘悓鏃堕潪缇庤偂鏌ヨ涓嶅啀榛樿娌跨敤 Brave 鐨?`en/US` 鍖哄煙璇█鍋忓ソ锛岄伩鍏嶆洿鏂板悗琚嫳鏂囨柊闂荤粨鏋滃崰婊°€?- [淇] 椋炰功缇ゆ満鍣ㄤ汉閫氱煡鐜板湪鏀寔 `FEISHU_WEBHOOK_SECRET` / `FEISHU_WEBHOOK_KEYWORD`锛屽苟鍦?Web 璁剧疆涓庢枃妗ｄ腑鏄庣‘鍖哄垎 Webhook 鎺ㄩ€佸拰 `FEISHU_APP_ID` / `FEISHU_APP_SECRET` 搴旂敤妯″紡锛岄檷浣庤閰嶅鑷寸殑鎺ㄩ€佸け璐ャ€?- [鏀硅繘] 馃 **鏅€氬垎鏋愰摼璺敮鎸?LiteLLM 娴佸紡鐢熸垚涓庢洿缁嗕换鍔¤繘搴?* 鈥?甯歌鑲＄エ鍒嗘瀽鍦?LLM 闃舵浼氫紭鍏堝皾璇?`stream=True` 骞跺湪鏈嶅姟绔疮绉?chunk锛岄椤典换鍔?SSE 鏂板 `task_progress` 浜嬩欢涓庢洿缁嗙殑 `message/progress` 鏇存柊锛涗粎鍦ㄦ渶缁?JSON 瑙ｆ瀽鎴愬姛鍚庢墠鎸佷箙鍖栧巻鍙叉姤鍛婏紝涓嶆敮鎸佹祦寮忕殑 provider 浼氬湪棣栦釜 chunk 鍓嶈嚜鍔ㄥ洖閫€鍒板師闈炴祦寮忚皟鐢ㄣ€?- [鏂板姛鑳絔 Web AI 妯″瀷閰嶇疆鏀寔鎸夋笭閬撹皟鐢?`/models` 鑾峰彇鍙敤妯″瀷锛屽苟鍦ㄦ笭閬撶紪杈戝櫒涓互澶氶€夋柟寮忓啓鍥?`LLM_{CHANNEL}_MODELS`锛岃幏鍙栧け璐ユ椂浠嶄繚鐣欐墜鍔ㄨ緭鍏ヤ綔涓洪檷绾ц矾寰勩€?
## [3.11.0] - 2026-03-27

### 鍙戝竷浜偣

- 馃帹 **Web 宸ヤ綔鍙板畬鎴愪竴杞?UI 缁熶竴涓庡弻涓婚鍗囩骇** 鈥?棣栭〉銆侀棶鑲°€佸洖娴嬨€佹寔浠撳拰璁剧疆椤佃繘涓€姝ユ敹鍙ｅ埌缁熶竴璁捐 token銆佽緭鍏ヨ〃闈㈠拰鐘舵€佽〃杈撅紱鏂板瀹屾暣娴呰壊涓婚锛屽苟鏀寔娴呰壊 / 娣辫壊涓€閿垏鎹笌鎸佷箙鍖栦繚瀛樸€?- 馃 **Bot / Agent 鑳藉姏閲嶆柊琛ュ洖涓诲垎鏀?* 鈥?鎭㈠ `/history`銆乣/strategies`銆乣/research` 绛夊懡浠わ紝`/ask` 缁х画鏀寔澶氳偂瀵规瘮涓庣粍鍚堣瑙掞紱Deep Research銆佷簨浠剁洃鎺т笌 schedule 杞閾捐矾閲嶆柊鎺ュ洖涓荤嚎鑳藉姏銆?- 馃敀 **瀹夊叏鎬т笌杩愯绋虫€佸悓姝ヨˉ寮?* 鈥?淇 `X-Forwarded-For` 闄愭祦缁曡繃椋庨櫓锛屾仮澶?LiteLLM 瀹樻柟 PyPI 瀹夎璺緞锛孴ushare 鍒濆鍖栦笉鍐嶄緷璧栨湰鍦?SDK锛岄檷浣?Docker銆佹闈㈡墦鍖呭拰鐜閲嶅缓鏃剁殑鑴嗗急鐐广€?- 馃枼锔?**鏃ュ父浣跨敤缁嗚妭缁х画鎵撶（** 鈥?淇棣栭〉娓偂鑷姩琛ュ叏鎻愪氦銆佺櫥褰曢〉棣栧睆涓婚闂儊銆佸巻鍙查暱鑲＄エ鍚嶉噸鍙狅紝浠ュ強 Telegram Markdown 瑙ｆ瀽澶辫触鏃舵暣鏉￠€氱煡鍙戦€佷腑鏂瓑闂銆?
### 鏂板姛鑳?
- 馃帹 **鍏ㄦ柊娴呰壊涓婚涓庡弻涓婚鍒囨崲涓婄嚎** 鈥?Web 宸ヤ綔鍙版柊澧炲畬鏁存祬鑹蹭富棰橈紝骞舵敮鎸佸湪渚ц竟鏍忎腑涓€閿垏鎹㈡祬鑹?/ 娣辫壊妯″紡锛涗富棰橀€夋嫨浼氭寔涔呭寲淇濆瓨锛屽埛鏂伴〉闈㈠悗浠嶄繚鎸佸綋鍓嶅亸濂姐€傛娆″崌绾т笉鏄眬閮ㄩ厤鑹插井璋冿紝鑰屾槸瀵瑰崱鐗囧眰绾с€佽竟鐣屽姣斻€佽緭鍏ヨ〃闈€佺姸鎬佹彁绀哄拰椤甸潰鑳屾櫙鍋氫簡涓€鏁村 light theme 閲嶇粯銆?- 馃 **琛ュ洖涓诲垎鏀己澶辩殑 Agent / Bot 鑳藉姏** 鈥?`#648` / `#649` 宸查噸鏂拌ˉ鍥?`main`锛欱ot 鎭㈠ `/history`銆乣/strategies`銆乣/research`锛宍/ask` 淇濈暀澶氳偂瀵规瘮涓庣粍鍚堣瑙掞紱Deep Research 涓?Event Monitor 鐨勯厤缃噸鏂板湪 Web 璁剧疆椤靛彲瑙佸苟鍙紪杈戯紝schedule 妯″紡涔熼噸鏂版帴鍏ヤ簨浠跺憡璀﹁疆璇€?
### 鏀硅繘

- 馃枼锔?**鏍稿績椤甸潰缁熶竴鍒板悓涓€濂楀伐浣滃彴瑙嗚璇█** 鈥?`Home / Chat / Backtest / Portfolio / Settings` 杩涗竴姝ユ敹鍙ｅ埌鍏变韩璁捐 token銆乣input-surface` 杈撳叆浣撶郴銆佺┖鎬?閿欒鎬佽〃杈惧拰鎶藉眽閬僵璇箟锛屽噺灏戦〉闈箣闂寸殑瑙嗚鍓茶涓庡眬閮ㄧ鏈夋牱寮忔紓绉汇€?- 馃挰 **闂偂浜や簰鍙揪鎬т笌鍙嶉澧炲己** 鈥?闂偂椤佃ˉ寮轰簡浼氳瘽瀵煎嚭銆侀€氱煡鍙戦€併€佹秷鎭鍒躲€佸巻鍙插垹闄や笌杩介棶涓婁笅鏂囨彁绀猴紱AI 鍥炲鎿嶄綔涓嶅啀杩囧害渚濊禆 hover锛岃Е灞忚澶囧拰灏忓睆鍦烘櫙涓嬩篃鑳界洿鎺ヨЕ杈惧叧閿寜閽€?- 馃搳 **鍥炴祴涓庢寔浠撻〉琛ㄩ潰鍜岀姸鎬佽〃杈剧户缁爣鍑嗗寲** 鈥?鍥炴祴椤电瓫閫夋帶浠躲€佸竷灏旂姸鎬併€佺粨鏋滆〃鏍间笌姹囨€诲崱鐗囩粺涓€鍒板叡浜緭鍏?鐘舵€佸師璇紱鎸佷粨椤电殑瀵煎叆鍙嶉銆佹眹鐜囧埛鏂版彁绀恒€佺┖鎬佷笌璀︾ず淇℃伅杩涗竴姝ュ綊鍙ｅ埌鍏变韩缁勪欢锛屽噺灏戦〉闈㈢骇閲嶅瀹炵幇銆?- 馃Л **瀵艰埅涓庨〉闈㈠３灞傚崗鍚屼紭鍖?* 鈥?渚ц竟鏍忎富棰樺垏鎹€侀棶鑲″畬鎴愯鏍囥€佺Щ鍔ㄧ鎶藉眽閬僵鍜屼富鍐呭婊氬姩濂戠害杩涗竴姝ョ粺涓€锛岄椤点€侀棶鑲″拰鍥炴祴鍦ㄦ闈㈢涓庣Щ鍔ㄧ鐨勫垏椤典綋楠屾洿绋冲畾銆?
### 娴嬭瘯

- 馃И **UI 娌荤悊涓庡叧閿矾寰勫洖褰掕ˉ寮?* 鈥?琛ュ厖 `SidebarNav`銆乣ChatPage`銆乣BacktestPage` 绛夌粍浠舵祴璇曪紝骞舵柊澧?UI governance 瀹堝崼锛屾寔缁槻姝氦浜掑厓绱犻噸鏂板紩鍏ュ師鐢?`title` 灞炴€ф垨鏃?`input-terminal` 鏍峰紡鍥炴祦銆傚悓姝ユ洿鏂?smoke / markdown drawer 鐩稿叧楠岃瘉锛岃鐩栦富棰樺崌绾у悗鐨勫叧閿富閾捐矾銆?
### 淇

- 馃寳 **Web 棣栧睆榛樿涓婚棰勮涓烘繁鑹?* 鈥?`apps/dsa-web/index.html` 鐜板湪浼氬湪 React 鎸傝浇鍓嶈鍙栨湰鍦颁繚瀛樼殑涓婚鍋忓ソ锛涜嫢娌℃湁宸蹭繚瀛樺€硷紝鍒欑珛鍗崇粰 `<html>` 棰勮 `dark` 骞跺悓姝?`color-scheme`锛岄伩鍏嶉椤靛拰鐧诲綍椤甸灞忓厛闂嚭娴呰壊涓婚銆?- 馃攼 **鐧诲綍椤电嫭绔嬩富棰樺眰鏀跺彛** 鈥?鐧诲綍椤佃緭鍏ユ銆佹爣绛俱€佸垏鎹㈡寜閽拰鎸夐挳鏂囨鐜板湪浣跨敤鐙珛鐨?`--login-*` 瑙嗚 token锛屼笉鍐嶇户鎵垮叏灞€娴?娣变富棰樻枃瀛楄壊锛涘嵆浣挎祻瑙堝櫒缂撳瓨浜嗘祬鑹蹭富棰橈紝鐧诲綍椤典粛淇濇寔绋冲畾鐨勬繁鑹茶瑙変笌闈掕壊瀵嗙爜杈撳叆琛ㄧ幇锛岄伩鍏嶅瘑鐮佸渾鐐瑰拰鏂囨钀芥垚榛戣壊銆?- 馃枼锔?**棣栭〉娓偂浠ｇ爜杈撳叆淇** 鈥?Web 棣栭〉鍒嗘瀽杈撳叆妗嗙幇鍦ㄥ彲姝ｇ‘鎺ュ彈娓偂浠ｇ爜涓庤嚜鍔ㄥ畬鎴愰€変腑鐨勬腐鑲￠」锛岃ˉ榻?`00700.HK` / `HK00700` 绛夋牸寮忚瘑鍒紝閬垮厤鎻愪氦鏃惰鎶モ€滆杈撳叆鏈夋晥鐨勮偂绁ㄤ唬鐮佹垨鑲＄エ鍚嶇О鈥濄€?
- 馃敀 **璁よ瘉闄愭祦 X-Forwarded-For 鍙栧€间慨澶嶏紙CWE-345锛?*锛?841 / #842锛夆€?`get_client_ip()` 浠庡彇 `X-Forwarded-For` 鏈€宸﹀€兼敼涓烘渶鍙冲€硷紝闃叉鏀诲嚮鑰呴€氳繃浼€犻閮ㄦ棆杞檺娴佹《缁曡繃鏆村姏鐮磋В淇濇姢锛涗粎褰卞搷 `TRUST_X_FORWARDED_FOR=true` 涓斿崟灞傚彲淇″弽鍚戜唬鐞嗙殑閮ㄧ讲鍦烘櫙锛屽绾т唬鐞嗙幆澧冮渶鎸夐儴缃叉枃妗ｈ瘎浼伴厤缃€?- 馃摝 **鎭㈠ LiteLLM 瀹樻柟 PyPI 瀹夎骞堕攣瀹氬畨鍏ㄤ笂闄?* 鈥?`requirements.txt` 閲嶆柊浣跨敤 `pip install litellm` 鐨勫畼鏂?PyPI 瀹夎璺緞锛屽苟鍦ㄤ繚鐣欏巻鍙叉渶浣庤姹?`>=1.80.10` 鐨勫悓鏃跺鍔?`<1.82.7` 鐨勫畨鍏ㄤ笂闄愶紝閬垮厤璇宸茶绉婚櫎鐨?`1.82.7` / `1.82.8` 椋庨櫓鐗堟湰锛沇indows 妗岄潰鎵撳寘鑴氭湰涔熷悓姝ュ洖閫€鍒版爣鍑?`pip install -r requirements.txt` 閾捐矾锛屽噺灏戠壒娈婁笅杞藉垎鏀甫鏉ョ殑缁存姢鎴愭湰銆?- 馃摠 **Telegram Markdown 瑙ｆ瀽澶辫触鍥為€€绾枃鏈?*锛坒ixes #850锛夆€?`src/notification_sender/telegram_sender.py` 鐜板湪浼氬湪 Telegram 杩斿洖 `HTTP 400` 涓斿寘鍚?`can't parse entities` / Markdown 瑙ｆ瀽閿欒鏃讹紝鑷姩鍘绘帀 `parse_mode` 鍚庨噸璇曠函鏂囨湰鍙戦€侊紝閬垮厤 `*ST` 绛夋鏂囧唴瀹圭洿鎺ュ鑷存暣鏉￠€氱煡澶辫触銆?- 馃敘 **A 鑲″悓鐮佸疄鏃惰鎯呬繚鐣欎氦鏄撴墍鎻愮ず**锛坒ixes #852锛夆€?`DataFetcherManager` 涓?`TushareFetcher` 鐜板湪浼氫繚鐣?`SZ000001` / `000001.SZ` 杩欑被鏄惧紡娌繁鎻愮ず锛屾棫鐗?Tushare 瀹炴椂琛屾儏闄嶇骇鍒嗘敮涓嶅啀鎶婃繁甯?`000001` 璇垽鎴?`sh000001` 涓婅瘉鎸囨暟銆?- 馃幆 **澶?Agent 娆′紭涔扮偣涓嶅啀鐩茬洰澶嶅埗鐞嗘兂涔扮偣**锛坒ixes #851锛夆€?褰撳鏅鸿兘浣撶粨鏋滅己灏戠嫭绔?`secondary_buy` 鏃讹紝浠〃鐩樼幇鍦ㄤ紭鍏堝睍绀?`N/A` 鑰屼笉鏄妸 fallback 鍊肩‖鎷疯礉鎴愪笌 `ideal_buy` 瀹屽叏鐩稿悓锛屽噺灏戣瀵兼€х殑鍙屼拱鐐瑰睍绀恒€?- 馃З **Tushare 鍒濆鍖栦笉鍐嶅己渚濊禆鏈湴 SDK 鍖?* 鈥?`TushareFetcher` 鐜板湪鐩存帴浣跨敤鍐呯疆 HTTP client 璁块棶 Tushare Pro锛屼笉鍐嶅湪鍚姩闃舵鍏?`import tushare` 鎵嶈兘鍒濆鍖栵紱淇浜?Docker銆佹闈㈡墦鍖呮垨鐜閲嶅缓鍚庡洜缂哄皯 `tushare` 鍖呰€屾彁鍓嶆姤 `No module named 'tushare'` 鐨勯棶棰橈紝骞惰ˉ鍏呭搴斿洖褰掓祴璇曘€?- 鈿欙笍 **`daily_analysis` 宸ヤ綔娴佽ˉ榻?`DEEPSEEK_API_KEY` 鏄犲皠** 鈥?GitHub Actions 姣忔棩鍒嗘瀽宸ヤ綔娴佺幇鍦ㄤ細姝ｇ‘閫忎紶 `DEEPSEEK_API_KEY`锛岄伩鍏嶄簯绔换鍔￠厤缃簡瀵嗛挜鍗村湪杩愯鏃舵嬁涓嶅埌瀵瑰簲鐜鍙橀噺銆?- 馃枼锔?**鍘嗗彶鍒楄〃杩囬暱鑲＄エ鍚嶇О鎴柇涓庢偓鍋滃睍绀?*锛坒ixes #815锛夆€?鍘嗗彶鍒楄〃涓繃闀跨殑鑲＄エ鍚嶇О, 鐜板湪浼氭寜瀛楃绫诲瀷鑷姩鎴柇锛堣嫳鏂?5/涓枃8/娣峰悎10瀛楃锛夛紝榛樿鏄剧ず鎴柇缁撴灉锛屾偓鍋滄椂灞曠ず瀹屾暣鍚嶇О锛涜В鍐?1920x1080 鍒嗚鲸鐜囦笅鑲＄エ鍚嶇О涓庡彸渚х姸鎬佹爣绛炬枃瀛楅噸鍙犵殑闂銆傛柊澧?`stockName.ts` 宸ュ叿鍑芥暟骞惰ˉ鍏呭搴旀祴璇曘€?
### 鏂囨。

- 馃Ь **README 鎹愯禒鍏ュ彛鏇存柊涓哄皬绾功浜岀淮鐮?* 鈥?README 鍙婁腑鑻辨枃璇存槑涓殑璧炲姪鍏ュ彛鏇存柊涓哄皬绾功浜岀淮鐮佺礌鏉愶紝淇濇寔灞曠ず鍙ｅ緞涓€鑷淬€?
## [3.10.1] - 2026-03-24

### 鏂板姛鑳?
- 馃敂 **Web 绔垎鏋愭帹閫侀€氱煡寮€鍏?*锛?808锛夆€?棣栭〉鍒嗘瀽鎸夐挳鏃佹柊澧炪€屾帹閫侀€氱煡銆嶅閫夋锛岄粯璁ゅ嬀閫夛紱鍙栨秷鍕鹃€夋椂鏈鍒嗘瀽涓嶅彂閫?Telegram/浼佷笟寰俊绛夋帹閫併€侫PI `POST /api/v1/analysis/analyze` 鏂板 `notify` 瀛楁锛坄bool`锛岄粯璁?`true`锛夛紝涓嶄紶鏃惰涓轰笌淇敼鍓嶄竴鑷达紝Bot 鍜屽畾鏃朵换鍔′笉鍙楀奖鍝嶃€?
### 鏀硅繘

- 馃枼锔?**闂偂 / 鍥炴祴椤甸潰甯冨眬涓庡３灞傚崗鍚屼紭鍖?* 鈥?缁熶竴 Chat / Backtest 椤甸潰瀹瑰櫒銆佸叡浜?UI 鐘舵€佸拰璺熼殢闂瓟浜や簰璺緞锛岀Щ闄ら儴鍒嗙‖缂栫爜楂樺害闄愬埗锛岃瀵艰埅妗嗘灦鍐呯殑濉厖涓庢粴鍔ㄨ涓烘洿杩炶疮銆?- 馃帹 **鍏ㄥ眬瑙嗚涓庡叡浜粍浠剁户缁敹鏁?* 鈥?Light theme 寮曞叆鍔ㄦ€?HSL 闃村奖浣撶郴锛岀粺涓€渚ц竟鏍忔縺娲绘€併€佸憡璀︾粍浠跺姣斿害鍜岃亰澶╂皵娉℃牱寮忥紝骞舵妸閮ㄥ垎闆舵暎鍐呰仈鏍峰紡鏀跺彛涓鸿涔夊寲 CSS 鍙橀噺锛屾彁鍗囦竴鑷存€т笌鍙淮鎶ゆ€с€?
### 淇

- 馃柤锔?**绯荤粺璁剧疆鏅鸿兘瀵煎叆鏂囦欢閫夋嫨鎭㈠** 鈥?淇浜嗏€滅郴缁熻缃?> 鍩虹璁剧疆 > 鏅鸿兘瀵煎叆鈥濇ā鍧椾腑 鈥滈€夋嫨鍥剧墖 / 閫夋嫨鏂囦欢鈥?涓や釜鎸夐挳鐐瑰嚮鏃犲搷搴旂殑闂銆?- 馃枼锔?**绉诲姩绔粴鍔ㄤ笌浜や簰灞傜骇淇** 鈥?瑙ｅ喅涓婚鍒囨崲鑿滃崟鍦ㄧЩ鍔ㄧ琚富鍐呭閬尅鐨?z-index 鍐茬獊锛屽苟鎭㈠棣栭〉闀挎姤鍛婂満鏅笅鐨勬甯哥旱鍚戞粴鍔紝涓嶅奖鍝嶅叾浠栭〉闈㈢幇鏈夋粴鍔ㄨ涓恒€?- 馃Ь **Markdown 绾枃鏈鍒舵竻娲楀寮?* 鈥?鏀硅繘绾枃鏈鍑虹畻娉曪紝澶嶅埗鍒嗘瀽鎶ュ憡鏃朵細鏇寸ǔ瀹氬湴娓呴櫎琛ㄦ牸鍒嗛殧绗︾瓑 Markdown 鐥曡抗锛屾彁鍗囧垎浜拰褰掓。鍐呭鐨勭函鍑€搴︺€?- 馃 **Trading philosophy injection 瑕嗙洊 legacy + Agent 鍏ㄩ摼璺?*锛?810锛夆€?`GeminiAnalyzer`銆佸崟 Agent 妯″紡鍜?skill-aware Prompt 鐜板湪鍏变韩鍚屼竴濂楃瓥鐣ユ敞鍏ョ姸鎬侊紱鍙湁闅愬紡鍥炶惤鍒板唴缃粯璁?`bull_trend` 鏃舵墠淇濈暀鏃х殑瓒嬪娍鍨嬫彁绀猴紝鏄惧紡绛栫暐閫夋嫨鎴栬嚜瀹氫箟榛樿 skill 涓嶅啀琚伔鍋峰彔鍔?`MA5>MA10>MA20` 澶氬ご鍩虹嚎銆?- 馃洜锔?**鍚庣 CI 渚濊禆瀹夎閾捐矾绋虫€佸寲**锛?835锛夆€?鎷嗗垎 backend gate 闃舵銆佷负渚濊禆瀹夎澧炲姞閲嶈瘯锛屽苟鎶?CI 鐢ㄧ殑 `litellm` 瀹夎鏉ユ簮璋冩暣涓烘洿绋冲畾鐨?GitHub 婧愶紝闄嶄綆渚濊禆瑙ｆ瀽鎶栧姩瀵艰嚧鐨?backend gate 鍋跺彂澶辫触銆?- 馃獰 **Windows 妗岄潰鍙戠増鏋勫缓鎭㈠ LiteLLM 瀹夎鍏煎鎬?* 鈥?`scripts/build-backend.ps1` 鐜板湪浼氬厛杩囨护 `requirements.txt` 涓殑 LiteLLM GitHub 婧愬寘锛屽啀涓嬭浇瀵瑰簲 tag 鐨?zipball 鍒版湰鍦扮Щ闄や笂娓稿彲閫?`enterprise/` 鐩綍鍚庡畨瑁咃紝缁曡繃 Windows runner 涓?Poetry 鏋勫缓 wheel 鏃舵妸鐩綍璇綋鏂囦欢鎵撳寘瀵艰嚧鐨勫け璐ワ紱鍚屾椂琛ヤ笂 `pip install` 閫€鍑虹爜妫€鏌ワ紝閬垮厤渚濊禆瀹夎澶辫触鍚庡彧鍦ㄥ悗缁?`python-multipart` 鏍￠獙闃舵鎵嶆毚闇叉垚娆＄敓鎶ラ敊銆?
### 娴嬭瘯

- 馃И **闂偂 / 鍥炴祴 / 鏅鸿兘瀵煎叆鍥炲綊瑕嗙洊琛ラ綈** 鈥?鍚屾鏇存柊 E2E 鍐掔儫鏈熸湜锛岃ˉ鍏?`DashboardStateBlock`銆丆hat 椤点€佹櫤鑳藉鍏ユ枃浠堕€夋嫨涓庣浉鍏充氦浜掑洖褰掓柇瑷€锛岀‘淇濊繎鏈?UI 璋冩暣鍚庣殑鍏抽敭璺緞浠嶅彲绋冲畾閫氳繃銆?
## [3.10.0] - 2026-03-24

### 鍙戝竷浜偣

- 馃攷 **鑷姩琛ュ叏涓庣储寮曞伐鍏锋墿灞曞埌涓夊競鍦?* 鈥?琛ュ叏绱㈠紩鐢熸垚閾捐矾鐜板湪鍚屾椂瑕嗙洊 A 鑲°€佹腐鑲°€佺編鑲★紝閰嶅鏂板 Tushare 鑲＄エ鍒楄〃鎶撳彇宸ュ叿涓庢洿瀹屾暣鐨勯潤鎬佺储寮曟暟鎹紝璁╅椤垫悳绱㈠叆鍙ｄ粠鈥滆兘鐢ㄢ€濊蛋鍚戔€滄洿鍏ㄣ€佹洿绋斥€濄€?- 馃枼锔?**Dashboard 涓庢姤鍛婃煡鐪嬩綋楠岀户缁敹鍙?* 鈥?棣栭〉 Dashboard 闈㈡澘銆佺姸鎬佽竟鐣屻€佸瓧浣撳眰绾у拰瀹屾暣鎶ュ憡琛ㄦ牸瀵嗗害瀹屾垚涓€杞粺涓€锛涙姤鍛婅鎯呬篃琛ラ綈浜?Markdown/绾枃鏈鍒朵笌鏇村彲闈犵殑鎸夐挳浜や簰锛屽噺灏戝巻鍙叉姤鍛婃煡鐪嬩笌鍒嗕韩鏃剁殑鎽╂摝銆?- 馃 **Agent skill 涓庡競鍦鸿涔夎竟鐣屾洿娓呮櫚** 鈥?skill bundle銆侀粯璁ょ瓥鐣ャ€佸洖娴嬫眹鎬昏涔夊拰鍏煎鎺ュ彛杩涗竴姝ユ敹鏁涳紱鍚屾椂鍒嗘瀽 Prompt 涓嶅啀榛樿鍐欐 A 鑲′笂涓嬫枃锛岀編鑲″拰娓偂鍒嗘瀽涔熻兘鎸夊悇鑷競鍦鸿鍒欑敓鎴愭洿璐村垏鐨勫唴瀹广€?- 鈴?**瀹氭椂涓庢闈㈤厤缃兘鍔涙洿璐磋繎鐪熷疄浣跨敤鍦烘櫙** 鈥?妗岄潰绔敮鎸?`.env` 瀵煎叆瀵煎嚭锛沗python main.py --schedule --stocks ...` 涔熶笉鍐嶆妸鍚姩鏃惰偂绁ㄥ揩鐓ч敊璇甫鍏ュ悗缁鍒掓墽琛岋紝瀹氭椂浠诲姟浼氳窡闅忔渶鏂颁繚瀛樼殑 `STOCK_LIST`銆?### 鏂板姛鑳?
- 馃捑 **妗岄潰绔?`.env` 澶囦唤/鎭㈠鍏ュ彛**锛?754锛夆€?妗岄潰妯″紡涓嬬殑绯荤粺璁剧疆椤垫柊澧?`瀵煎嚭 .env` / `瀵煎叆 .env` 鎸夐挳锛屽彲鐩存帴澶囦唤褰撳墠宸蹭繚瀛橀厤缃紝鎴栨妸澶囦唤鏂囦欢涓殑閿€煎悎骞舵仮澶嶅埌褰撳墠妗岄潰绔?`.env`锛涘鍏ユ部鐢ㄧ幇鏈?`config_version` 鍐茬獊淇濇姢涓庤繍琛屾椂閲嶈浇閾捐矾锛屼笉鏀瑰彉鐜版湁妗岄潰绔究鎼烘ā寮忚矾寰勩€?- 馃搳 **Tushare 鑲＄エ鍒楄〃鑾峰彇宸ュ叿** 鈥?鏂板 `scripts/fetch_tushare_stock_list.py`锛屾敮鎸佷粠 Tushare Pro 鑾峰彇 A鑲°€佹腐鑲°€佺編鑲″垪琛ㄤ俊鎭苟淇濆瓨涓?CSV锛岄厤鏈夊垎椤佃鍙栥€佹櫤鑳介檺娴併€侀敊璇鐞嗗拰杩涘害鎻愮ず锛涙柊澧炲搴斾娇鐢ㄦ枃妗?`docs/TUSHARE_STOCK_LIST_GUIDE.md`銆?- 馃攷 **绱㈠紩鐢熸垚鑴氭湰澶氬競鍦烘敮鎸?* 鈥?`generate_index_from_csv.py` 閲嶆瀯涓烘敮鎸?Tushare 鍜?AkShare 鍙屾暟鎹簮锛屽悓鏃惰鐩?A鑲°€佹腐鑲°€佺編鑲′笁涓競鍦猴紱鏂板鎸夊競鍦哄垎绫荤殑鍒悕鏄犲皠锛圓鑲°€佹腐鑲″父瑙佸埆鍚嶏紝缇庤偂甯哥敤鑲＄エ鑻辨枃缂╁啓锛夛紱娣诲姞 `--source` 鍙傛暟鍒囨崲鏁版嵁婧愩€乣--test` 鍙傛暟楠岃瘉妯″紡锛涗弗鏍艰繃婊ょ編鑲?DUMMY 璁板綍銆?- 馃攷 **绱㈠紩鐢熸垚鑴氭湰澧炲己** 鈥?`generate_stock_index.py` 鏂板 `--test`/`-t` 娴嬭瘯妯″紡鍜?`--verbose`/`-v` 璇︾粏杈撳嚭妯″紡锛屾坊鍔犲競鍦哄垎甯冪粺璁★紝浼樺寲 JSON 杈撳嚭鏍煎紡銆?- 馃搵 **棣栭〉瀹屾暣鎶ュ憡鏀寔鍙屾ā寮忓鍒?* 鈥?鍘嗗彶鎶ュ憡璇︽儏澶撮儴鏂板鈥滃鍒?Markdown 婧愮爜鈥濆拰鈥滃鍒剁函鏂囨湰鈥濆伐鍏锋寜閽紱鍓嶈€呬繚鐣欏師濮?Markdown 缁撴瀯锛屽悗鑰呭幓闄ゅ父瑙?Markdown 鏍煎紡绗﹀彿锛屾柟渚垮垎浜€佸綊妗ｅ拰璺ㄦ姤鍛婃瘮瀵广€傚鍒舵寜閽枃妗堜細璺熼殢 `REPORT_LANGUAGE` 淇濇寔涓嫳鏂囦竴鑷达紝閬垮厤鑻辨枃鎶ュ憡椤靛嚭鐜颁腑鏂囧浐瀹氭枃妗堛€?- 馃З **涓偂鍒嗘瀽椤佃ˉ榻愬叧鑱旀澘鍧楀睍绀?*锛?669锛夆€?A 鑲″垎鏋愬啓璺緞鐜板湪浼氭妸 `belong_boards` 涓€娆℃€у啓鍏?`fundamental_context` / `fundamental_snapshot`锛岀粨鏋勫寲鎶ュ憡璇︽儏鍚屾鏂板 `belong_boards` 涓?`sector_rankings` 瀛楁锛學eb 涓偂鍒嗘瀽椤甸灞忓彲鐩存帴灞曠ず鎵€灞炴澘鍧楀強鍏舵槸鍚﹀懡涓綋鏃ユ澘鍧楁定璺屾锛涙棤鏁版嵁鏃朵繚鎸?fail-open 闅愯棌锛屼笉褰卞搷鐜版湁鍒嗘瀽涓绘祦绋嬨€?
### 鏀硅繘

- 馃枼锔?**Dashboard 闈㈡澘缁熶竴鍖栵紙PR7-2锛?* 鈥?鏂板 `DashboardPanelHeader` 鍜?`DashboardStateBlock` 浣滀负鍘嗗彶銆佹姤鍛娿€佽祫璁€佷换鍔″拰閫忔槑搴︾瓑闈㈡澘鐨勯€氱敤缁勪欢锛涚粺涓€浜嗗悇闈㈡澘鏍囬灞傜骇銆佸姞杞?绌烘€?閿欒鎬佸拰 CSS 鍙橀噺 token銆?- 馃枼锔?**HomePage 鐘舵€佽竟鐣屾敹鍙ｏ紙PR7-2锛?* 鈥?寮曞叆 `useHomeDashboardState` hook锛岄泦涓?`stockPoolStore` 鐘舵€侀€夊彇閫昏緫锛岀Щ闄?`HomePage` 涓噸澶嶇殑鏈湴鐘舵€佹淳鐢熷拰鍥炶皟瀹氫箟銆?- 馃Л **Agent skill 缁熶竴鍒板崟涓€閰嶇疆璇箟** 鈥?Multi-Agent runtime銆丄PI銆乄eb chat 鍜岄厤缃厓鏁版嵁缁熶竴鍥寸粫 `skill` 姒傚康鏀舵暃锛沗/api/v1/agent/skills` 鎴愪负涓诲彂鐜板叆鍙ｏ紝`AGENT_SKILL_*` 鎴愪负涓婚厤缃潰锛屽唴缃?skill 鍏冩暟鎹篃寮€濮嬪０鏄庨粯璁ゅ惎鐢ㄣ€佹帓搴忎紭鍏堢骇銆乵arket regime tag 绛変俊鎭紝鍑忓皯榛樿绛栫暐鏁ｈ惤鍦ㄤ唬鐮侀噷鐨勯殣寮忚€﹀悎銆?- 馃攷 **鑷姩琛ュ叏绱㈠紩鏁版嵁鏇存柊** 鈥?閲嶆柊鐢熸垚 `stocks.index.json`锛屾兜鐩?A鑲°€佹腐鑲°€佺編鑲′笁涓競鍦猴紝鎻愬崌鑷姩琛ュ叏瑕嗙洊鐜囥€?- 馃Ь **Dashboard 瀛椾綋涓庡畬鏁存姤鍛婅〃鏍煎瘑搴﹀井璋?* 鈥?鏀舵暃棣栭〉渚ф爮銆佺┖鐘舵€併€佸巻鍙叉搷浣滃尯鐨勫瓧浣撳眰绾э紝骞跺皢瀹屾暣 Markdown 鎶ュ憡琛ㄦ牸 `th/td` 鐨勫唴杈硅窛璋冩暣鍒版洿绱у噾鐨?4-6px 鍖洪棿锛岃淇℃伅瀵嗗害涓庣幇鏈?Dashboard 瑙嗚鑺傚鏇翠竴鑷淬€?
### 淇

- 鈴?**瀹氭椂妯″紡涓嶅啀閿佸畾鍚姩鏃?CLI 鑲＄エ蹇収** 鈥?`python main.py --schedule --stocks ...` 鐜板湪涓嶄細璁╁悗缁鍒掓墽琛屾部鐢ㄥ惎鍔ㄦ椂鐨勬棫鑲＄エ鍒楄〃锛涘畾鏃朵换鍔℃瘡娆¤Е鍙戝墠閮戒細閲嶆柊璇诲彇鏈€鏂颁繚瀛樼殑 `STOCK_LIST`锛岀‘淇?WebUI 鎴?`.env` 鏇存柊鍚庣殑鑷€夎偂閰嶇疆鑳藉弬涓庡悗缁帹閫併€?- 馃實 **LLM Prompt 鎸夎偂绁ㄥ競鍦哄姩鎬佹敞鍏ヤ笂涓嬫枃** 鈥?鍒嗘瀽閾捐矾涓嶅啀鎶婂競鍦鸿鍒欏啓姝绘垚 A 鑲★紱绯荤粺 Prompt 浼氭牴鎹偂绁ㄤ唬鐮佽瘑鍒?A 鑲°€佹腐鑲℃垨缇庤偂锛屽苟娉ㄥ叆瀵瑰簲鐨勮鑹叉弿杩颁笌浜ゆ槗瑙勫垯鎻愮ず锛屽噺灏戣法甯傚満鍒嗘瀽鍑虹幇鍙ｅ緞閿欎綅鎴栫粨璁哄け鐪熺殑闂銆?- 馃攷 **缇庤偂鑷姩琛ュ叏澶嶇敤 ticker 鍘婚噸** 鈥?`generate_index_from_csv.py` 鍦ㄥ鍏?Tushare `us_basic` CSV 鏃朵細鍏堟寜 `ts_code` 鎶樺彔澶嶇敤鐨勭編鑲?ticker锛屼紭鍏堜繚鐣欐洿鍙兘浠嶅湪浣跨敤鐨勮褰曪紝閬垮厤 `stocks.index.json` 鍑虹幇閲嶅 `canonicalCode` 鍚庤 Web 鑷姩琛ュ叏灞曠ず鍘嗗彶鍚嶇О鎴栨彁浜ゆ涔変唬鐮併€?- 馃Ь **Web 鎶ュ憡璇︽儏澶嶅埗浜や簰绋冲畾鎬т慨澶?*锛?749锛夆€?`ReportDetails` 涓€滃師濮嬪垎鏋愮粨鏋?/ 鍒嗘瀽蹇収鈥濈殑澶嶅埗鎸夐挳琛ラ綈鍙偣鍑诲眰绾э紝閬垮厤琚笅鏂?JSON 鍐呭瑕嗙洊锛涗袱涓潰鏉跨殑澶嶅埗鎻愮ず涔熸敼涓哄悇鑷嫭绔嬶紝涓嶅啀鍑虹幇澶嶅埗涓€涓悗涓や釜鎸夐挳鍚屾椂鏄剧ず鈥滃凡澶嶅埗鈥濈殑璇鍙嶉銆?- 馃搳 **Agent skill 鍥炴祴涓庡吋瀹规帴鍙ｈ涔夋敹鏁?* 鈥?`get_skill_backtest_summary` 鐜板湪瑕佹眰鏄惧紡浼犲叆 `skill_id`锛岀己澶辨椂杩斿洖鏄庣‘鏍￠獙鎻愮ず锛涗粨搴撳皻鏈寔涔呭寲鐪熷疄 skill 绾ф眹鎬绘椂浼氳繑鍥炴槑纭殑 unsupported/info 鍝嶅簲锛屽苟淇濈暀 `normalized` 涓?`*_pct` 鍏煎瀛楁锛岄伩鍏嶆部鐢?overall 鎸囨爣璇 Agent 鎴栫敤鎴枫€?- 馃敡 **Skill 榛樿閫夋嫨涓庡吋瀹瑰眰琛屼负鍔犲浐** 鈥?`allowed-tools` 浼氱户缁粎浣滀负 `SKILL.md` bundle 鍏冩暟鎹繚鐣欙紝涓嶅啀娉勯湶鍒拌繍琛屾椂宸ュ叿閫夋嫨锛沗/api/v1/agent/strategies` 鎭㈠鏃?payload 褰㈢姸锛涙樉寮忎紶鍏?`skills: []` 鏃朵細娓呯┖闄堟棫涓婁笅鏂囷紱褰撶敤鎴锋槑纭€夋嫨绛栫暐 skill 鏃朵笉鍐嶅伔鍋峰彔鍔犻粯璁?bull-trend锛岃€屽湪 `AGENT_SKILLS` 涓虹┖鏃跺垯缁熶竴鍙洖钀藉埌鍗曚竴涓婚粯璁?skill銆?
### 娴嬭瘯

- 馃И **Dashboard 缁勪欢娴嬭瘯瑕嗙洊鐜囨墿灞曪紙PR7-2锛?* 鈥?鏂板 `ReportNews` 鍜?`TaskPanel` 娴嬭瘯锛涘 `HistoryList`銆乣ReportDetails`銆乣HomePage`銆乣useDashboardLifecycle` 鍜?`stockPoolStore` 澧炲己浜嗘柇瑷€瑕嗙洊锛屽寘鎷垹闄ゅ洖閫€銆佺Щ鍔ㄧ鎶藉眽鍜屼换鍔＄敓鍛藉懆鏈熺瓑鍦烘櫙銆?- 馃И **澶氬競鍦虹储寮曠敓鎴愭祴璇曡ˉ榻?* 鈥?鏂板 `tests/test_generate_index_from_csv.py`锛岃鐩?Tushare/AkShare 鍙屾暟鎹簮瑙ｆ瀽銆佸甯傚満鍒ゆ柇銆佺編鑲?DUMMY 杩囨护涓庨噸澶?ticker 鍘婚噸绛夋牳蹇冭矾寰勩€?- 馃И **鍏宠仈鏉垮潡鍐欏叆涓?API 濂戠害鍥炲綊** 鈥?鏂板 `tests/test_pipeline_related_boards.py`锛屽苟琛ュ厖鍒嗘瀽鍘嗗彶涓庡垎鏋愭帴鍙ｅ绾︽祴璇曪紝纭繚 `belong_boards` / `sector_rankings` 鍙仛澧為噺鎵╁睍涓斾繚鎸?fail-open銆?- 馃И **瀹氭椂妯″紡鑲＄エ鍒楄〃璇箟鍥炲綊娴嬭瘯** 鈥?鏂板 `tests/test_main_schedule_mode.py`锛岃鐩栧畾鏃舵ā寮忓拷鐣ュ惎鍔ㄦ椂 `--stocks` 蹇収銆佸崟娆¤繍琛屼粛淇濈暀 CLI 鑲＄エ瑕嗙洊鐨勮竟鐣屽満鏅€?
### 鏂囨。

- 馃摌 **鏂板 Tushare 鑲＄エ鍒楄〃宸ュ叿鏂囨。** 鈥?鏂板 `docs/TUSHARE_STOCK_LIST_GUIDE.md`锛岃鏄庤偂绁ㄥ垪琛ㄦ姄鍙栧伐鍏风殑浣跨敤鏂规硶銆佹暟鎹牸寮忓拰甯歌闂銆?- 馃實 **琛ラ綈瀹氭椂妯″紡涓庡叧鑱旀澘鍧楃殑鍙岃璇存槑** 鈥?`docs/full-guide.md` / `docs/full-guide_EN.md` 鐜板湪鏄庣‘璇存槑 scheduled mode 浼氬湪姣忔鎵ц鍓嶉噸鏂拌鍙?`STOCK_LIST`锛屽苟鍚屾琛ュ厖涓偂鍏宠仈鏉垮潡灞曠ず鑳藉姏璇存槑锛屽噺灏戦厤缃鏈熷亸宸€?- 馃Л **璋冩暣 Agent 鏈鍏煎鏂囨** 鈥?README銆佸弻璇枃妗ｃ€佽缃〉涓庨棶鑲＄晫闈㈢户缁互鈥滅瓥鐣モ€濅綔涓虹敤鎴峰叆鍙ｄ富绉板懠锛屽悓鏃惰ˉ鍏?`skill` 浣滀负鍐呴儴缁熶竴鍛藉悕锛岄檷浣庤縼绉绘湡鐞嗚В鎴愭湰銆?
## [3.9.0] - 2026-03-20

### 鍙戝竷浜偣

- 馃 **妯″瀷閾捐矾涓庢姤鍛婅瑷€鏇寸伒娲?* 鈥?Agent 鐜板湪鍙互閫氳繃 `AGENT_LITELLM_MODEL` 鐙珛閫夋嫨妯″瀷閾捐矾锛屾櫘閫氬垎鏋愪笌 Agent 鎶ュ憡涔熷彲閫氳繃 `REPORT_LANGUAGE=zh|en` 杈撳嚭缁熶竴璇█锛屽噺灏戔€滆嫳鏂囧唴瀹?+ 涓枃澹冲瓙鈥濊繖绫绘贩鎺掗棶棰橈紝骞跺厑璁稿洟闃熷垎鍒潈琛′富鍒嗘瀽涓?Agent 鐨勬垚鏈€侀€熷害鍜岃兘鍔涖€?- 馃攷 **棣栭〉鍒嗘瀽浣撻獙瀹屾垚涓€杞棴鐜紭鍖?* 鈥?棣栭〉鏂板 A 鑲¤嚜鍔ㄨˉ鍏紝鏀寔浠ｇ爜銆佷腑鏂囧悕銆佹嫾闊冲拰鍒悕妫€绱紱鍚屾椂 Dashboard 鐘舵€佹敹鍙ｅ埌缁熶竴 store锛屽巻鍙层€佹姤鍛娿€佹柊闂讳笌 Markdown 鎶藉眽鐨勪氦浜掓洿绋冲畾锛屸€淎sk AI鈥?杩介棶涔熶細浼樺厛鎼哄甫褰撳墠鎶ュ憡涓婁笅鏂囥€?- 馃挰 **閫氱煡涓庢绱㈣兘鍔涚户缁鎵?* 鈥?鏂板 Slack 涓€绛夐€氱煡娓犻亾锛汼earXNG 鍦ㄦ湭閰嶇疆鑷缓瀹炰緥鏃跺彲浠ヨ嚜鍔ㄥ彂鐜板叕鍏卞疄渚嬪苟鎸夊彈鎺ц疆璇㈤檷绾э紱Tavily 鏃舵晥鏂伴椈閾捐矾淇鍚庯紝涓ユ牸鏃舵晥杩囨护涓嶅啀閿欒涓㈠厜鏈夋晥缁撴灉銆?- 馃捈 **鎸佷粨涓庡競鍦哄鐩橀摼璺洿绋?* 鈥?A 鑲?market review 鍙€夋帴鍏?TickFlow 寮哄寲鎸囨暟涓庢定璺岀粺璁★紱鎸佷粨璐︽湰鍐欏叆鏀逛负涓茶鍖栦互缂╁皬骞跺彂瓒呭崠绐楀彛锛涙眹鐜囧埛鏂板叆鍙ｅ拰绂佺敤鎬佹彁绀轰篃鏇村姞娓呮櫚锛屽噺灏戠敤鎴疯鍒ゃ€?
### 鏂板姛鑳?
- 馃攷 **Web 鑲＄エ鑷姩琛ュ叏 MVP** 鈥?棣栭〉鍒嗘瀽杈撳叆妗嗘柊澧炴湰鍦扮储寮曢┍鍔ㄧ殑鑷姩琛ュ叏锛屾敮鎸佽偂绁ㄤ唬鐮併€佷腑鏂囧悕銆佹嫾闊冲拰鍒悕鍖归厤锛涢€変腑鍊欓€夊悗浼氭彁浜?canonical code锛屽苟閫忎紶 `stock_name`銆乣original_query`銆乣selection_source` 鍒板垎鏋愯姹傘€佷换鍔＄姸鎬佸拰 SSE 浜嬩欢锛涚储寮曞姞杞藉け璐ユ椂鑷姩閫€鍥炴棫杈撳叆妯″紡锛屼笉闃绘柇鍘熸湁鎻愪氦娴佺▼銆傚悓姝ヨˉ鍏呬簡闈欐€佺储寮曞姞杞藉櫒銆佺储寮曠敓鎴愯剼鏈拰鍓嶅悗绔绾︽祴璇曘€傚垎闃舵杩涜寮€鍙戯紝绗竴闃舵浠呮敮鎸?A 鑲°€?- 馃挰 **Slack 涓€绛夐€氱煡娓犻亾** 鈥?鏂板 Slack 鍘熺敓閫氱煡鏀寔锛屽悓鏃舵敮鎸?Bot Token 鍜?Incoming Webhook 涓ょ鎺ュ叆鏂瑰紡锛涘悓鏃堕厤缃椂浼樺厛浣跨敤 Bot API锛岀‘淇濇枃鏈笌鍥剧墖鍙戦€佸埌鍚屼竴棰戦亾锛汢ot Token 妯″紡鏀寔鍥剧墖涓婁紶锛坮aw body POST锛屼笉浣跨敤 multipart锛夛紱鏂板 `SLACK_BOT_TOKEN`銆乣SLACK_CHANNEL_ID`銆乣SLACK_WEBHOOK_URL` 閰嶇疆椤癸紝GitHub Actions 宸ヤ綔娴佸悓姝ヨˉ榻愬搴?Secrets 浼犻€掋€?- 馃實 **鎶ュ憡杈撳嚭璇█鍙厤缃?*锛圛ssue #758锛夆€?鏂板 `REPORT_LANGUAGE=zh|en`锛岄粯璁?`zh`锛涜瑷€璁剧疆浼氬悓姝ユ敞鍏ユ櫘閫氬垎鏋愪笌 Agent Prompt锛屽苟瑕嗙洊 Markdown/Jinja 妯℃澘銆侀€氱煡 fallback銆佸巻鍙?API `report_language` 鍏冩暟鎹強 Web 鎶ュ憡椤靛浐瀹氭枃妗堬紝閬垮厤鈥滆嫳鏂囧唴瀹?+ 涓枃澹冲瓙鈥濈殑娣峰悎杈撳嚭銆?- 馃殌 **Agent 涓庢櫘閫氬垎鏋愭ā鍨嬭В鑰?*锛圛ssue #692锛夆€?鏂板 `AGENT_LITELLM_MODEL`锛堢暀绌虹户鎵?`LITELLM_MODEL`锛屾棤鍓嶇紑鎸?`openai/<model>` 褰掍竴锛夛紱Agent 鎵ц閾捐矾涓?`/api/v1/agent/models` 鐨?`is_primary/is_fallback` 鏍囪鏀逛负鍩轰簬 Agent 瀹為檯妯″瀷閾捐矾锛涚郴缁熼厤缃笌鍚姩鏈熸牎楠岃ˉ榻?`AGENT_LITELLM_MODEL` 鐨?`unknown_model/missing_runtime_source` 妫€鏌ワ紱Web 璁剧疆椤垫柊澧?Agent 涓绘ā鍨嬮€夋嫨骞朵笌娓犻亾妯″紡杩愯鏃堕厤缃悓姝ャ€?- 馃攷 **SearXNG 鍏叡瀹炰緥鑷姩鍙戠幇涓庡彈鎺ц疆璇?*锛?752锛夆€?鏂板 `SEARXNG_PUBLIC_INSTANCES_ENABLED`锛屽湪鏈厤缃?`SEARXNG_BASE_URLS` 鏃堕粯璁や粠 `searx.space` 鎷夊彇鍏叡瀹炰緥鍒楄〃锛屽苟鎸夊彈鎺ц疆璇㈤『搴忛€夋嫨瀹炰緥锛涘悓娆¤姹傚唴閬囧埌瓒呮椂銆佽繛鎺ラ敊璇€丠TTP 闈?200 鎴栨棤鏁?JSON 浼氳嚜鍔ㄥ垏鎹㈠埌涓嬩竴涓疄渚嬨€傚凡閰嶇疆鑷缓瀹炰緥鐨勭敤鎴蜂繚鎸佸師鏈変紭鍏堢骇涓庤涔変笉鍙橈紱`daily_analysis` GitHub Actions 宸ヤ綔娴佷篃宸叉敮鎸佹樉寮忛€忎紶璇ュ紑鍏冲苟鍦ㄥ惎鍔ㄦ棩蹇椾腑灞曠ず褰撳墠鐘舵€併€?- 馃搱 **TickFlow market review enhancement** (#632) 鈥?鏂板鍙€?`TICKFLOW_API_KEY`锛涢厤缃悗锛孉 鑲″ぇ鐩樺鐩樼殑涓昏鎸囨暟琛屾儏浼樺厛灏濊瘯 TickFlow锛涜嫢褰撳墠 TickFlow 濂楅鏀寔鏍囩殑姹犳煡璇紝甯傚満娑ㄨ穼缁熻涔熶細浼樺厛灏濊瘯 TickFlow銆傚け璐ユ垨鏉冮檺涓嶈冻鏃剁珛鍗冲洖閫€鍒扮幇鏈?`AkShare / Tushare / efinance` 閾捐矾锛涙澘鍧楁定璺屾鍥為€€椤哄簭淇濇寔涓嶅彉銆傛帴鍏ュ眰鍚屾椂閫傞厤浜嗙湡瀹?SDK 濂戠害锛氫富鎸囨暟鏌ヨ鎸夊崟娆¤姹備笂闄愬垎鎵规媺鍙栵紝骞跺皢 TickFlow 杩斿洖鐨勬瘮渚嬪瀷 `change_pct` / `amplitude` 缁熶竴杞崲涓洪」鐩唴閮ㄧ殑鐧惧垎姣斿彛寰勩€?
### 鏀硅繘

- **Dashboard state slice and workspace closure** 鈥?moved Home / Dashboard state into `stockPoolStore`, consolidated history selection, report loading, task syncing, polling refresh, and markdown drawer handling under a single state slice.
- **Dashboard panel standardization** 鈥?kept the current dashboard layout contract stable while unifying history, report, news, and markdown presentation with shared tokens, standardized states, and bounded in-panel scrolling for the history list.
- **Dashboard-to-chat follow-up bridge** 鈥?routed 鈥淎sk AI鈥?follow-ups through report-context hydration instead of direct cross-page state coupling, while keeping chat sends usable when enriched history context is still loading.
- 馃捈 **鎸佷粨璐︽湰骞跺彂鍐欏叆涓茶鍖?*锛?742锛夆€?鎸佷粨婧愪簨浠跺啓鍏?鍒犻櫎鐜板湪浼氬湪 SQLite 涓嬪厛鑾峰彇涓茶鍖栧啓閿侊紝鍑忓皯骞跺彂鍗栧嚭鎶婅秴鍞祦姘村啓鍏ヨ处鏈殑绐楀彛锛涚洿鎺ユ寔浠撳啓鎺ュ彛鍦ㄩ攣绔炰簤鏃惰繑鍥?`409 portfolio_busy`锛孋SV 瀵煎叆淇濇寔閫愭潯鎻愪氦骞舵妸 busy 璁″叆 `failed_count`銆?- 馃挶 **鎸佷粨椤垫眹鐜囨墜鍔ㄥ埛鏂板叆鍙ｈˉ榻?*锛?748锛夆€?Web `/portfolio` 椤甸潰鐜板湪浼氬湪鈥滄眹鐜囩姸鎬佲€濆崱鐗囦腑灞曠ず鈥滃埛鏂版眹鐜団€濇寜閽紝鐩存帴璋冪敤鐜版湁 `POST /api/v1/portfolio/fx/refresh` 鎺ュ彛锛涘埛鏂板悗浼氫粎閲嶈浇蹇収涓庨闄╂暟鎹紝骞朵互鍐呰仈鎽樿鍙嶉鈥滃凡鏇存柊 / 浠?stale / 鍒锋柊澶辫触鈥濈殑缁撴灉锛屽噺灏戠敤鎴峰 `fxStale` 闀挎椂闂村仠鐣欑殑璇В銆?
### 淇

- 馃攷 **Web 鑷姩琛ュ叏 Enter 鎻愪氦璇箟淇** 鈥?鑲＄エ鑷姩琛ュ叏鍦ㄦ悳绱㈠懡涓€欓€夋椂涓嶅啀榛樿楂樹寒绗竴椤癸紱鍊欓€夊垪琛ㄥ睍寮€浣嗙敤鎴峰皻鏈敤鏂瑰悜閿垨榧犳爣鏄庣‘閫変腑鏃讹紝鎸?Enter 浼氱户缁彁浜ゅ師濮嬭緭鍏ワ紝閬垮厤鎵嬪姩杈撳叆琚涓€鏉″€欓€夐潤榛樿鐩栥€?- 馃實 **琛ラ綈 `REPORT_LANGUAGE` 鍚姩瑙ｆ瀽涓庡巻鍙插睍绀烘湰鍦板寲杈圭晫** 鈥?`Config` 鍦ㄥ惎鍔ㄦ椂缁х画閬靛惊鈥滅湡瀹炵幆澧冨彉閲忎紭鍏堛€乣.env` 鍏滃簳鈥濈殑鏃㈡湁璇箟锛屽苟鍦ㄤ袱鑰呭啿绐佹椂杈撳嚭鏄惧紡鍛婅锛屽噺灏?`REPORT_LANGUAGE` 鏉ユ簮涓嶆竻甯︽潵鐨勮鍒わ紱鍚屾椂 `/api/v1/history/{id}` 鑻辨枃璇︽儏鍝嶅簲浼氬悓姝ユ湰鍦板寲 `sentiment_label`锛屽巻鍙?Markdown 涔熶細姝ｇ‘璇嗗埆鑻辨枃 `bias_status` 鐨勯闄╃瓑绾?emoji锛岄伩鍏嶅嚭鐜?`涔愯` 鎴?`馃毃Safe` 杩欑被涓嫳娣锋帓/璇姤灞曠ず銆?- 馃摪 **Tavily 鏃舵晥鏂伴椈妫€绱㈠彂甯冩椂闂存槧灏勪慨澶?*锛?782锛夆€?Tavily 鍦ㄨ偂绁ㄦ柊闂诲拰涓ユ牸鏃舵晥鐨勬儏鎶ョ淮搴︿腑鐜板湪浼氭樉寮忎娇鐢?`topic="news"`锛屽苟鍏煎 `published_date` / `publishedDate` 涓ょ鍙戝竷鏃堕棿瀛楁锛涗慨澶嶄簡 Tavily 鏄庢槑杩斿洖缁撴灉鍗村湪鍚庣画纭繃婊ら樁娈佃鍏ㄩ儴璁颁负 `drop_unknown` 涓㈠純鐨勯棶棰橈紝鍚屾椂灏嗘満鏋勫垎鏋愩€佷笟缁╅鏈熴€佽涓氬垎鏋愮瓑鍒嗘瀽鍨嬬淮搴︽仮澶嶄负瀹芥簮鎼滅储锛屼笉鍐嶈缁熶竴鍘嬬缉鎴愭柊闂绘ā寮忋€?- 馃挶 **鎸佷粨椤垫眹鐜囧埛鏂扮鐢ㄨ涔変慨姝?*锛?772锛夆€?褰?`PORTFOLIO_FX_UPDATE_ENABLED=false` 鏃讹紝`POST /api/v1/portfolio/fx/refresh` 鐜板湪浼氳繑鍥炴樉寮?`refresh_enabled=false` 涓?`disabled_reason`锛學eb `/portfolio` 椤甸潰浼氭槑纭彁绀衡€滄眹鐜囧湪绾垮埛鏂板凡琚鐢ㄢ€濓紝涓嶅啀璇姤鈥滃綋鍓嶈寖鍥存棤鍙埛鏂扮殑姹囩巼瀵光€濄€?- 馃 **Agent timeout and config hardening** 鈥?`AGENT_ORCHESTRATOR_TIMEOUT_S` now also protects the legacy single-agent ReAct loop, parallel tool batches stop waiting once the remaining budget is exhausted, and invalid numeric `.env` values fall back to safe defaults with warnings instead of crashing startup.
- 馃寪 **CORS wildcard + credentials compatibility** 鈥?`CORS_ALLOW_ALL=true` no longer combines `allow_origins=["*"]` with credentialed requests, avoiding browser-side cross-origin failures in demo/development setups.
- 馃Л **Unavailable Agent settings hidden from Web UI** 鈥?Deep Research / Event Monitor controls are now treated as compatibility-only metadata in the current branch and are removed from the Settings page to avoid exposing non-functional toggles.

### 鏂囨。

- 鏂板 Ollama 鏈湴妯″瀷閰嶇疆璇存槑锛屽悓姝ユ洿鏂?`README.md` 涓?`docs/README_EN.md`锛團ixes #690锛?- 瀹屽杽 Ollama 閰嶇疆璇存槑锛歚docs/full-guide.md` / `docs/full-guide_EN.md` 鐜鍙橀噺琛ㄤ笌 Note 琛ュ厖 `OLLAMA_API_BASE`锛岄伩鍏嶈嫳鏂囩敤鎴疯浠ヤ负 Ollama 涓嶈兘浣滀负鐙珛閰嶇疆鍏ュ彛锛涘悎骞堕噸澶嶇殑 `OLLAMA_API_BASE` 鏉＄洰涓哄崟涓€鏉＄洰
- 鏄庣‘鏂囨。鍚屾娌荤悊杈圭晫锛氳ˉ鍏?`README.md`銆佷笓棰樻枃妗ｃ€佸弻璇枃妗ｄ笌浜や粯璇存槑涔嬮棿鐨勯粯璁ゅ悓姝ヨ鍒欙紝鍑忓皯鍚庣画鏂囨。婕傜Щ

## [3.8.0] - 2026-03-17

### 鍙戝竷浜偣

- 馃帹 **Web 鐣岄潰瀹屾垚涓€杞鏋跺崌绾?* 鈥?鏂扮殑 App Shell銆佷晶杈瑰鑸€佷富棰樿兘鍔涖€佺櫥褰曚笌绯荤粺璁剧疆娴佺▼宸茬粡涓叉垚缁熶竴浣撻獙锛屾闈㈢鍔犺浇鑳屾櫙涔熷畬鎴愬榻愩€?- 馃搱 **鍒嗘瀽涓婁笅鏂囩户缁ˉ寮?* 鈥?缇庤偂鏂板绀句氦鑸嗘儏鎯呮姤锛孉 鑲¤ˉ榻愯储鎶ヤ笌鍒嗙孩缁撴瀯鍖栦笂涓嬫枃锛孴ushare 鏂版帴鍏ョ鐮佸垎甯冨拰琛屼笟鏉垮潡娑ㄨ穼鏁版嵁銆?- 馃敀 **杩愯绋冲畾鎬т笌閰嶇疆鍏煎鎬ф彁鍗?* 鈥?閫€鍑虹櫥褰曚細绔嬪嵆璁╂棫浼氳瘽澶辨晥锛屽畾鏃跺惎鍔ㄥ吋瀹规棫閰嶇疆锛岃繍琛屼腑鐨?`MAX_WORKERS` 璋冩暣鍜屾柊闂绘椂鏁堢獥鍙ｅ弽棣堟洿娓呮櫚銆?- 馃捈 **鎸佷粨绾犻敊閾捐矾鏇村畬鏁?* 鈥?瓒呭敭浼氳鍓嶇疆鎷︽埅锛岄敊璇氦鏄?璧勯噾娴佹按/鍏徃琛屼负鍙互鐩存帴鍒犻櫎鍥炴粴锛屼究浜庝慨澶嶈剰鏁版嵁銆?
### 鏂板姛鑳?
- 馃摫 **缇庤偂绀句氦鑸嗘儏鎯呮姤** 鈥?鏂板 Reddit / X / Polymarket 绀句氦濯掍綋鎯呯华鏁版嵁婧愶紝涓虹編鑲″垎鏋愭彁渚涘疄鏃剁ぞ浜ょ儹搴︺€佹儏缁瘎鍒嗗拰鎻愬強閲忕瓑琛ュ厖鎸囨爣锛涘畬鍏ㄥ彲閫夛紝浠呭湪閰嶇疆 `SOCIAL_SENTIMENT_API_KEY` 鍚庡缇庤偂鐢熸晥銆?- 馃搳 **A 鑲¤储鎶ヤ笌鍒嗙孩缁撴瀯鍖栧寮?*锛圛ssue #710锛夆€?`fundamental_context.earnings.data` 鏂板 `financial_report` 涓?`dividend` 瀛楁锛涘垎绾㈢粺涓€鎸夆€滀粎鐜伴噾鍒嗙孩銆佺◣鍓嶅彛寰勨€濊绠楋紝骞惰ˉ鍏?`ttm_cash_dividend_per_share` 涓?`ttm_dividend_yield_pct`锛涘垎鏋?鍘嗗彶 API 鐨?`details` 杩藉姞 `financial_report`銆乣dividend_metrics` 鍙€夊瓧娈碉紝淇濇寔 fail-open 涓庡悜鍚庡吋瀹广€?- 馃攳 **鎺ュ叆 Tushare 绛圭爜涓庤涓氭澘鍧楁帴鍙?* 鈥?鏂板绛圭爜鍒嗗竷銆佽涓氭澘鍧楁定璺屾暟鎹幏鍙栬兘鍔涳紝骞剁粺涓€绾冲叆閰嶇疆鍖栨暟鎹簮浼樺厛绾э紱榛樿鎸変笂娴锋椂闂村尯鍒嗙洏涓?鐩樺悗浜ゆ槗鏃ュ彇鏁帮紝浼樺厛浣跨敤 Tushare 鍚岃姳椤烘帴鍙ｏ紝蹇呰鏃堕檷绾у埌涓滆储銆?- 馃П **Web UI 鍩虹楠ㄦ灦鍗囩骇** 鈥?閲嶅缓鍏变韩璁捐浠ょ墝涓庨€氱敤缁勪欢锛屾柊澧?App Shell銆乀heme Provider銆佷晶杈瑰鑸紝骞跺悓姝ヨ皟鏁?Electron 鍔犺浇鑳屾櫙锛屼负 Web / Desktop 鐨勭粺涓€浣撻獙鎵撳簳銆?- 馃攼 **鐧诲綍涓庣郴缁熻缃祦绋嬮噸鍋?* 鈥?閲嶆瀯 Login銆丼ettings 涓?Auth 绠＄悊娴佺▼锛岃ˉ涓婃樉寮忕殑璁よ瘉 setup-state 澶勭悊锛屽苟璁?Web 绔笌杩愯鏃惰璇侀厤缃?API 琛屼负瀵归綈銆?- 馃И **鍓嶇鍥炲綊涓庡啋鐑熻鐩栬ˉ寮?* 鈥?鏂板骞舵墿灞曠櫥褰曘€侀椤点€佽亰澶┿€佺Щ鍔ㄧ Shell銆佽缃〉銆佸洖娴嬪叆鍙ｇ瓑鍏抽敭璺緞鐨勭粍浠舵祴璇曚笌 Playwright smoke coverage銆?
### 鍙樻洿

- 馃Л **椤甸潰鎺ュ叆鏂?Shell 甯冨眬濂戠害** 鈥?Home銆丆hat銆丼ettings銆丅acktest 宸茬粺涓€鎺ュ叆鏂扮殑椤甸潰瀹瑰櫒銆佹娊灞夊拰婊氬姩绾﹀畾锛岄檷浣?UI 杩佺Щ鏈熼棿鐨勯〉闈㈣涓轰笉涓€鑷淬€?- 馃捑 **璁剧疆椤电姸鎬佸悓姝ユ洿绋?* 鈥?浼樺寲鑽夌淇濈暀銆佺洿鎺ヤ繚瀛樺悓姝ヤ笌鍐茬獊澶勭悊锛屽噺灏戞ā鍧楃骇淇濆瓨鍚庡墠鍚庣閰嶇疆鐘舵€佷笉涓€鑷寸殑闂銆?- 馃幁 **鐧诲綍椤佃瑙夊熀绾垮洖褰?* 鈥?鐧诲綍椤垫仮澶嶅埌鏃㈡湁 `006` 鍒嗘敮鐨勮瑙夊熀绾匡紝鍚屾椂淇濈暀鏂扮殑璁よ瘉鐘舵€侀€昏緫鍜岀粺涓€琛ㄥ崟浜や簰妯″瀷銆?- 馃彌锔?**AI 鍗忎綔娌荤悊璧勪骇鍔犲浐** 鈥?鏀舵暃骞跺姞寮?`AGENTS.md`銆乣CLAUDE.md`銆丆opilot 鎸囦护鍜屾牎楠岃剼鏈殑涓€鑷存€х害鏉燂紝闄嶄綆娌荤悊璧勪骇闀挎湡婕傜Щ椋庨櫓銆?
### Added

- **Web UI foundation refresh** 鈥?rebuilt shared design tokens and common primitives, introduced the app shell, theme provider, sidebar navigation, and Electron loading background alignment for the upgraded desktop/web experience
- **Settings and auth workflow overhaul** 鈥?rebuilt the Login, Settings, and Auth management flows, added explicit auth setup-state handling, and aligned the Web UI with the runtime auth configuration APIs
- **UI regression coverage and smoke checks** 鈥?expanded targeted frontend tests and added Playwright smoke coverage for login, home, chat, mobile shell, settings, and backtest entry flows

### Changed

- **Shell-driven page integration** 鈥?aligned Home, Chat, Settings, and Backtest with the new shell layout contract so routing, drawer behavior, and page-level scrolling are consistent during the UI migration
- **Settings state consistency** 鈥?refined draft preservation, direct-save synchronization, and conflict handling so module-level saves no longer leave the page out of sync with backend config state
- **Login visual baseline** 鈥?restored the login page visual treatment to the established `006` branch baseline while keeping the newer auth-state logic and unified form interaction model

### 淇

- 鈴?**瀹氭椂鍚姩绔嬪嵆鎵ц鍏煎鏃ч厤缃?*锛圛ssue #726锛夆€?`SCHEDULE_RUN_IMMEDIATELY` 鏈缃椂浼氬洖閫€璇诲彇 `RUN_IMMEDIATELY`锛屼慨澶嶅崌绾у悗鏃?`.env` 鍦ㄥ畾鏃舵ā寮忎笅鐨勫吋瀹规€ч棶棰橈紱鍚屾椂婢勬竻 `.env.example` / README 涓袱涓厤缃」鐨勯€傜敤鑼冨洿锛屽苟娉ㄦ槑 Outlook / Exchange 寮哄埗 OAuth2 鏆備笉鏀寔銆?- 馃У **杩愯鏈?`MAX_WORKERS` 閰嶇疆鐢熸晥涓庡彲瑙ｉ噴鎬у寮?*锛?633锛夆€?淇寮傛鍒嗘瀽闃熷垪鏈寜 `MAX_WORKERS` 鍚屾鐨勯棶棰橈紱鏂板浠诲姟闃熷垪骞跺彂 in-place 鍚屾鏈哄埗锛堢┖闂插嵆鏃剁敓鏁堛€佺箒蹇欏欢鍚庯級锛屽苟鍦ㄨ缃繚瀛樺弽棣堜笌杩愯鏃ュ織涓槑纭緭鍑?`profile/max/effective`锛屽噺灏戔€滃弬鏁版湭鐢熸晥鈥濊瑙ｃ€?- 馃攼 **閫€鍑虹櫥褰曠珛鍗冲け鏁堢幇鏈変細璇?* 鈥?`POST /api/v1/auth/logout` 鐜板湪浼氳疆鎹?session secret锛岄伩鍏嶆棫 cookie 鍦ㄩ€€鍑哄悗浠嶅彲缁х画璁块棶鍙椾繚鎶ゆ帴鍙ｏ紱鍚屾祻瑙堝櫒鏍囩椤靛拰骞跺彂椤甸潰浼氳鍚屾鐧诲嚭銆傝璇佸紑鍚椂锛岃鎺ュ彛涔熶笉鍐嶅睘浜庡尶鍚嶇櫧鍚嶅崟锛屾湭鐧诲綍璇锋眰浼氳繑鍥?`401`锛岄伩鍏嶅尶鍚嶈姹傝Е鍙戝叏灞€ session 澶辨晥銆?- 馃М **Tushare 鏉垮潡/绛圭爜璋冪敤闄愭祦涓庤法鏃ョ紦瀛樹慨澶?* 鈥?鏂板鐨?`trade_cal`銆佽涓氭澘鍧楁帓琛屻€佺鐮佸垎甯冮摼璺粺涓€鎺ュ叆 `_check_rate_limit()`锛涗氦鏄撴棩鍘嗙紦瀛樻敼涓烘寜鑷劧鏃ュ埛鏂帮紝閬垮厤鏈嶅姟璺ㄥぉ杩愯鍚庣户缁部鐢ㄦ棫浜ゆ槗鏃ュ垽鏂彇鏁版棩鏈熴€?- 馃捈 **鎸佷粨瓒呭敭鎷︽埅涓庨敊璇祦姘存仮澶?*锛?718锛夆€?`POST /api/v1/portfolio/trades` 鐜板湪浼氬湪鍐欏叆鍓嶆牎楠屽彲鍗栨暟閲忥紝瓒呭敭杩斿洖 `409 portfolio_oversell`锛涙寔浠撻〉鏂板浜ゆ槗 / 璧勯噾娴佹按 / 鍏徃琛屼负鍒犻櫎鑳藉姏锛屽垹闄ゅ悗浼氬悓姝ュけ鏁堜粨浣嶇紦瀛樹笌鏈潵蹇収锛屼究浜庝粠閿欒娴佹按涓洿鎺ユ仮澶嶃€?- 馃摟 **閭欢涓枃鍙戜欢浜哄悕缂栫爜**锛?708锛夆€?閭欢閫氱煡鐜板湪浼氬鍖呭惈涓枃鐨?`EMAIL_SENDER_NAME` 鑷姩鍋?RFC 2047 缂栫爜锛屽苟鍦ㄥ紓甯歌矾寰勮ˉ鍏?SMTP 杩炴帴娓呯悊锛屼慨澶?GitHub Actions / QQ SMTP 涓?`'ascii' codec can't encode characters` 瀵艰嚧鐨勫彂閫佸け璐ャ€?- 馃悰 **娓偂 Agent 瀹炴椂琛屾儏鍘婚噸涓庡揩閫熻矾鐢?* 鈥?缁熶竴 `HK01810` / `1810.HK` / `01810` 绛夋腐鑲′唬鐮佸綊涓€瑙勫垯锛涙腐鑲″疄鏃惰鎯呮敼涓虹洿鎺ヨ蛋鍗曟 `akshare_hk` 璺緞锛岄伩鍏嶆寜 A 鑲?source priority 閲嶅瑙﹀彂鍚屼竴澶辫触鎺ュ彛锛汚gent 杩愯鏈熷鏄惧紡 `retriable=false` 鐨勫伐鍏峰け璐ュ鍔犵煭璺紦瀛橈紝鍑忓皯鍚岃疆鍒嗘瀽涓殑閲嶅澶辫触璋冪敤銆?- 馃摪 **鏂伴椈鏃舵晥纭繃婊や笌绛栫暐鍒嗙獥**锛?697锛夆€?鏂板 `NEWS_STRATEGY_PROFILE`锛坄ultra_short/short/medium/long`锛夊苟涓?`NEWS_MAX_AGE_DAYS` 缁熶竴璁＄畻鏈夋晥绐楀彛锛涙悳绱㈢粨鏋滃湪杩斿洖鍚庢墽琛屽彂甯冩椂闂寸‖杩囨护锛堟椂闂存湭鐭ュ墧闄ゃ€佽秴绐楀墧闄ゃ€佹湭鏉ヤ粎瀹瑰繊 1 澶╋級锛屽苟鍦ㄥ巻鍙?fallback 閾捐矾杩藉姞鐩稿悓绾︽潫锛岄伩鍏嶆棫闂诲啀娆¤繘鍏モ€滄渶鏂板姩鎬?椋庨櫓璀︽姤鈥濄€?
### 鏂囨。

- 鈽侊笍 **鏂板浜戞湇鍔″櫒 Web 鐣岄潰閮ㄧ讲涓庤闂暀绋?*锛團ixes #686锛夆€?琛ュ厖浠庝簯绔儴缃插埌澶栭儴璁块棶鐨勮惤鍦拌鏄庯紝闄嶄綆杩滅▼鑷墭绠￠棬妲涖€?- 馃實 **琛ラ綈鑻辨枃鏂囨。绱㈠紩涓庡崗浣滄枃妗?* 鈥?鏂板鑻辨枃鏂囨。绱㈠紩銆佽础鐚寚鍗椼€丅ot 鍛戒护鏂囨。锛屽苟琛ュ厖涓嫳鍙岃 issue / PR 妯℃澘锛屾柟渚夸腑鑻辨枃鍗忎綔涓庡閮ㄨ础鐚€呯悊瑙ｉ」鐩叆鍙ｃ€?- 馃彿锔?**鏈湴鍖?README 琛ュ厖 Trendshift badge** 鈥?鍦ㄥ璇█ README 涓悓姝ヨˉ涓婃柊鐗堣兘鍔涘叆鍙ｆ爣璇嗭紝鍑忓皯涓嫳鏂囪鏄庨潰涓嶄竴鑷淬€?
## [3.7.0] - 2026-03-15

### 鏂板姛鑳?
- 馃捈 **鎸佷粨绠＄悊 P0 鍏ㄥ姛鑳戒笂绾?*锛?677锛屽搴?Issue #627锛?  - **鏍稿績璐︽湰涓庡揩鐓ч棴鐜?*锛氭柊澧炶处鎴枫€佷氦鏄撱€佺幇閲戞祦姘淬€佷紒涓氳涓恒€佹寔浠撶紦瀛樸€佹瘡鏃ュ揩鐓х瓑鏍稿績鏁版嵁妯″瀷涓?API 绔偣锛涙敮鎸?FIFO / AVG 鍙屾垚鏈硶鍥炴斁锛涘悓鏃ヤ簨浠堕『搴忓浐瀹氫负 `鐜伴噾 鈫?浼佷笟琛屼负 鈫?浜ゆ槗`锛涙寔浠撳揩鐓у啓鍏ラ噰鐢ㄥ師瀛愪簨鍔°€?  - **鍒稿晢 CSV 瀵煎叆**锛氭敮鎸佸崕娉?/ 涓俊 / 鎷涘晢棣栨壒閫傞厤锛屽惈鍒楀悕鍒悕鍏煎锛涗袱闃舵鎺ュ彛锛堣В鏋愰瑙?+ 纭鎻愪氦锛夛紱`trade_uid` 浼樺厛銆乲ey-field hash 鍏滃簳鐨勫箓绛夊幓閲嶏紱鍓嶅闆惰偂绁ㄤ唬鐮佸畬鏁翠繚鐣欍€?  - **缁勫悎椋庨櫓鎶ュ憡**锛氶泦涓害椋庨櫓锛圱op Positions + A 鑲℃澘鍧楀彛寰勶級銆佸巻鍙插洖鎾ょ洃鎺э紙鏀寔鍥炲～缂哄け蹇収锛夈€佹鎹熸帴杩戦璀︼紱澶氬竵绉嶇粺涓€鎹㈢畻 CNY 鍙ｅ緞锛涙辈鍙栧け璐ユ椂鍥為€€鏈€杩戞垚鍔熸眹鐜囧苟鏍囪 stale銆?  - **Web 鎸佷粨椤?*锛坄/portfolio`锛夛細缁勫悎鎬昏銆佹寔浠撴槑缁嗐€侀泦涓害楗煎浘銆侀闄╂憳瑕併€佸叏缁勫悎 / 鍗曡处鎴峰垏鎹紱鎵嬪伐褰曞叆浜ゆ槗 / 璧勯噾娴佹按 / 浼佷笟琛屼负锛涘唴宓岃处鎴峰垱寤哄叆鍙ｏ紱CSV 瑙ｆ瀽 + 鎻愪氦闂幆涓庡埜鍟嗛€夋嫨鍣ㄣ€?  - **Agent 鎸佷粨宸ュ叿**锛氭柊澧?`get_portfolio_snapshot` 鏁版嵁宸ュ叿锛岄粯璁ょ揣鍑戞憳瑕侊紝鍙€夋寔浠撴槑缁嗕笌椋庨櫓鏁版嵁銆?  - **浜嬩欢鏌ヨ API**锛氭柊澧?`GET /portfolio/trades`銆乣GET /portfolio/cash-ledger`銆乣GET /portfolio/corporate-actions`锛屾敮鎸佹棩鏈熻繃婊や笌鍒嗛〉銆?  - **鍙墿灞?Parser Registry**锛氬簲鐢ㄧ骇鍏变韩娉ㄥ唽锛屾敮鎸佽繍琛屾椂娉ㄥ唽鏂板埜鍟嗭紱鏂板 `GET /portfolio/imports/csv/brokers` 鍙戠幇鎺ュ彛銆?
- 馃帹 **鍓嶇璁捐绯荤粺涓庡師瀛愮粍浠跺簱**锛?662锛?  - 寮曞叆娓愯繘寮忓弻涓婚鏋舵瀯锛圚SL 鍙橀噺鍖栬璁′护鐗岋級锛屾竻鐞嗗巻鍙?Legacy CSS锛涢噸鏋?Button / Card / Badge / Collapsible / Input / Select 绛?20+ 鏍稿績缁勪欢锛涙柊澧?`clsx` + `tailwind-merge` 绫诲悕鍚堝苟宸ュ叿锛涙彁鍗囧巻鍙茶褰曘€丩LM 閰嶇疆绛夐〉闈㈠彲璇绘€с€?
- 鈿?**鍒嗘瀽 API 寮傛濂戠害涓庡惎鍔ㄤ紭鍖?*锛?656锛?  - 瑙勮寖 `POST /api/v1/analysis/analyze` 寮傛璇锋眰鐨勮繑鍥炲绾︼紱浼樺寲鏈嶅姟鍚姩杈呭姪閫昏緫锛涗慨澶嶅墠绔姤鍛婄被鍨嬭仈鍚堝畾涔変笌鍚庣鍝嶅簲瀵归綈闂銆?
### 淇

- 馃敂 **Discord 鐜鍙橀噺鍚戝悗鍏煎**锛?659锛夛細杩愯鏃舵柊澧?`DISCORD_CHANNEL_ID` 鈫?`DISCORD_MAIN_CHANNEL_ID` 鐨?fallback 璇诲彇锛涘巻鍙查厤缃敤鎴锋棤闇€淇敼鍗冲彲鎭㈠ Discord Bot 閫氱煡锛涘叏閮ㄧ浉鍏虫枃妗ｄ笌 `.env.example` 瀵归綈銆?- 馃敡 **GitHub Actions Node 24 鍗囩骇**锛?665锛夛細灏嗘墍鏈?GitHub 瀹樻柟 actions 鍗囩骇鑷?Node 24 鍏煎鐗堟湰锛屾秷闄?CI 鏃ュ織涓殑 Node.js 20 deprecation warning锛堝奖鍝?2026-06-02 寮哄埗鍗囩骇绐楀彛锛夈€?- 馃搮 **鎸佷粨椤甸粯璁ゆ棩鏈熸湰鍦板寲**锛氭墜宸ュ綍鍏ヨ〃鍗曢粯璁ゆ棩鏈熸敼鐢ㄦ湰鍦版椂闂达紙`getFullYear/Month/Date`锛夛紝淇 UTC-N 鏃跺尯鐢ㄦ埛鍦ㄥ綋澶╂櫄闂村嚭鐜版棩鏈熷亸绉荤殑闂銆?- 馃攣 **CSV 瀵煎叆鍘婚噸閫昏緫鍔犲浐**锛歞edup hash 绾冲叆琛屽簭鍙蜂綔涓哄尯鍒嗗洜瀛愶紝纭繚鍚屽瓧娈靛悎娉曞垎绗旀垚浜や笉琚鎶樺彔锛涘悓鏃跺湪 `trade_uid` 瀛樺湪鏃朵篃鎸佷箙鍖?hash锛岄槻姝㈡贩鍚堟潵婧愰噸澶嶅啓鍏ャ€?
### 鍙樻洿

- `POST /api/v1/portfolio/trades` 鍦ㄥ悓璐︽埛鍐?`trade_uid` 鍐茬獊鏃惰繑鍥?`409`銆?- 鎸佷粨椋庨櫓鍝嶅簲鏂板 `sector_concentration` 瀛楁锛堝閲忔墿灞曪級锛屽師鏈?`concentration` 瀛楁淇濇寔涓嶅彉銆?- 鍒嗘瀽 API `analyze` 鎺ュ彛寮傛琛屼负濂戠害鏂囨。鍖栵紱鍓嶇鎶ュ憡绫诲瀷鑱斿悎鏇存柊銆?
### 娴嬭瘯

- 鏂板鎸佷粨鏍稿績鏈嶅姟娴嬭瘯锛團IFO / AVG 閮ㄥ垎鍗栧嚭銆佸悓鏃ヤ簨浠堕『搴忋€侀噸澶?`trade_uid` 杩斿洖 409銆佸揩鐓?API 濂戠害锛夈€?- 鏂板 CSV 瀵煎叆骞傜瓑鎬с€佸悎娉曞垎绗旀垚浜や笉璇幓閲嶃€佸幓閲嶈竟鐣屻€侀闄╅槇鍊艰竟鐣屻€佹眹鐜囬檷绾ц涓烘祴璇曘€?- 鏂板 Agent `get_portfolio_snapshot` 宸ュ叿璋冪敤娴嬭瘯銆?- 鏂板鍒嗘瀽 API 寮傛濂戠害鍥炲綊娴嬭瘯銆?
## [3.6.0] - 2026-03-14

### Added
- 馃搳 **Web UI Design System** 鈥?implemented dual-theme architecture and terminal-inspired atomic UI components
- 馃搳 **UI Components Refactoring** 鈥?integrated `clsx` and `tailwind-merge` for robust class composition across Web UI

- 馃棏锔?**History batch deletion** 鈥?Web UI now supports multi-selection and batch deletion of analysis history; added `POST /api/v1/history/batch-delete` endpoint and `ConfirmDialog` component.
- 馃攼 **Auth settings API** 鈥?new `POST /api/v1/auth/settings` endpoint to enable or disable Web authentication at runtime and set the initial admin password when needed
- openclaw Skill 闆嗘垚鎸囧崡 鈥?鏂板 [docs/openclaw-skill-integration.md](openclaw-skill-integration.md)锛岃鏄庡浣曢€氳繃 openclaw Skill 璋冪敤 DSA API
- 鈿欙笍 **LLM channel protocol/test UX** 鈥?`.env` and Web settings now share the same channel shape (`LLM_CHANNELS` + `LLM_<NAME>_PROTOCOL/BASE_URL/API_KEY/MODELS/ENABLED`); settings page adds per-channel connection testing, primary/fallback/vision model selection, and protocol-aware model prefixing
- 馃 **Agent architecture Phase 0+1** 鈥?shared protocols (`AgentContext`, `AgentOpinion`, `StageResult`), extracted `run_agent_loop()` runner, `AGENT_ARCH` switch (`single`/`multi`), config registry entries
- 馃攳 **Bot NL routing** 鈥?two-layer natural-language routing: cheap regex pre-filter (stock codes + finance keywords) 鈫?lightweight LLM intent parsing; controlled by `AGENT_NL_ROUTING=true`; supports multi-stock and strategy extraction
- 馃挰 **`/ask` multi-stock analysis** 鈥?comma or `vs` separated codes (max 5), parallel thread execution with 150s timeout (preserves partial results), Markdown comparison summary table at top
- 馃搵 **`/history` command** 鈥?per-user session isolation via `{platform}_{user_id}:{scope}` format (colon delimiter prevents prefix collision); lists both `/chat` and `/ask` sessions; view detail or clear
- 馃搳 **`/strategies` command** 鈥?lists available strategy YAML files grouped by category (瓒嬪娍/褰㈡€?鍙嶈浆/妗嗘灦) with 鉁?猬?activation status
- 馃敡 **Backtest summary tools** 鈥?`get_strategy_backtest_summary` and `get_stock_backtest_summary` registered as read-only Agent tools
- 鈿欙笍 **Agent auto-detection** 鈥?`is_agent_available()` auto-detects from `LITELLM_MODEL`; explicit `AGENT_MODE=true/false` takes full precedence
- 馃彈锔?**Multi-Agent orchestrator (Phase 2)** 鈥?`AgentOrchestrator` with 4 modes (`quick`/`standard`/`full`/`strategy`); drop-in replacement for `AgentExecutor` via `AGENT_ARCH=multi`; `BaseAgent` ABC with tool subset filtering, cached data injection, and structured `AgentOpinion` output
- 馃З **Specialised agents (Phase 2-4)** 鈥?`TechnicalAgent` (8 tools, trend/MA/MACD/volume/pattern analysis), `IntelAgent` (news & sentiment, risk flag propagation), `DecisionAgent` (synthesis into Decision Dashboard JSON), `RiskAgent` (7 risk categories, two-level severity with soft/hard override)
- 馃搱 **Strategy system (Phase 3)** 鈥?`StrategyAgent` (per-strategy evaluation from YAML skills), `StrategyRouter` (rule-based regime detection 鈫?strategy selection), `StrategyAggregator` (weighted consensus with backtest performance factor)
- 馃敩 **Deep Research agent (Phase 5)** 鈥?`ResearchAgent` with 3-phase approach (decompose 鈫?research sub-questions 鈫?synthesise report); token budget tracking; new `/research` bot command with aliases (`/娣辩爺`, `/deepsearch`)
- 馃 **Memory & calibration (Phase 6)** 鈥?`AgentMemory` with prediction accuracy tracking, confidence calibration (activates after minimum sample threshold), strategy auto-weighting based on historical win rate
- 馃搳 **Portfolio Agent (Phase 7)** 鈥?`PortfolioAgent` for multi-stock portfolio analysis (position sizing, sector concentration, correlation risk, cross-market linkage, rebalance suggestions)
- 馃敂 **Event-driven alerts (Phase 7)** 鈥?`EventMonitor` with `PriceAlert`, `VolumeAlert`, `SentimentAlert` rules; async checking, callback notifications, serializable persistence
- 鈿欙笍 **New config entries** 鈥?`AGENT_ORCHESTRATOR_MODE`, `AGENT_RISK_OVERRIDE`, `AGENT_DEEP_RESEARCH_BUDGET`, `AGENT_MEMORY_ENABLED`, `AGENT_STRATEGY_AUTOWEIGHT`, `AGENT_STRATEGY_ROUTING` 鈥?all registered in `config.py` + `config_registry.py` (WebUI-configurable)

### Changed
- 馃攼 **Auth password state semantics** 鈥?stored password existence is now tracked independently from auth enablement; when auth is disabled, `/api/v1/auth/status` returns `passwordSet=false` while preserving the saved password for future re-enable
- 馃攼 **Auth settings re-enable hardening** 鈥?re-enabling auth with a stored password now requires `currentPassword`, and failed session creation rolls back the auth toggle to avoid lockout
- 鈾伙笍 **AgentExecutor refactored** 鈥?`_run_loop` delegates to shared `runner.run_agent_loop()`; removed duplicated serialization/parsing/thinking-label code
- 鈾伙笍 **Unified agent switch** 鈥?Bot, API, and Pipeline all use `config.is_agent_available()` instead of divergent `config.agent_mode` checks
- 馃摉 **README.md** 鈥?expanded Bot commands section (ask/chat/strategies/history), added NL routing note, updated agent mode description
- 馃摉 **.env.example** 鈥?added `AGENT_ARCH` and `AGENT_NL_ROUTING` configuration documentation
- 馃攲 **Analysis API async contract** 鈥?`POST /api/v1/analysis/analyze` now documents distinct async `202` payloads for single-stock vs batch requests, and `report_type=full` is treated consistently with the existing full-report behavior

### Fixed
- 馃悰 **Analysis API blank-code guardrails** 鈥?`POST /api/v1/analysis/analyze` now drops whitespace-only entries before batch enqueue and returns `400` when no valid stock code remains
- 馃悰 **Bare `/api` SPA fallback** 鈥?unknown API paths now return JSON `404` consistently for both `/api/...` and the exact `/api` path
- 馃幃 **Discord channel env compatibility** 鈥?runtime now accepts legacy `DISCORD_CHANNEL_ID` as a fallback for `DISCORD_MAIN_CHANNEL_ID`, and the docs/examples now use the same variable name as the actual workflow/config implementation
- 馃悰 **Session secret rotation on Windows** 鈥?use atomic replace so auth toggles invalidate existing sessions even when `.session_secret` already exists
- 馃悰 **Auth toggle atomicity** 鈥?persist `ADMIN_AUTH_ENABLED` before rotating session secret; on rotation failure, roll back to the previous auth state
- 馃敡 **LLM runtime selection guardrails** 鈥?YAML 妯″紡涓嬫笭閬撶紪杈戝櫒涓嶅啀瑕嗙洊 `LITELLM_MODEL` / fallback / Vision锛涚郴缁熼厤缃牎楠岃ˉ涓婂叏閮ㄦ笭閬撶鐢ㄥ悗鐨勮繍琛屾椂鏉ユ簮妫€鏌ワ紝骞朵慨澶?`vertexai/...` 杩欑被鍗忚鍒悕妯″瀷琚噸澶嶅姞鍓嶇紑鐨勯棶棰?- 馃悰 **Multi-stock `/ask` follow-up regressions** 鈥?portfolio overlay now shares the same timeout budget as the per-stock phase and is skipped on timeout instead of blocking the bot reply; `/history` now stores the readable per-stock summary instead of raw dashboard JSON; condensed multi-stock output now renders numeric `sniper_points` values
- 馃悰 **Decision dashboard enum compatibility** 鈥?multi-agent `DecisionAgent` now keeps `decision_type` within the legacy `buy|hold|sell` contract and normalizes stray `strong_*` outputs before risk override, pipeline conversion, and downstream缁熻/閫氱煡姹囨€?- 馃洘 **Multi-Agent partial-result fallback** 鈥?`IntelAgent` now caches parsed intel for downstream reuse, shared JSON parsing tolerates lightly malformed model output, and the orchestrator preserves/synthesizes a minimal dashboard on timeout or mid-pipeline parse failure instead of always collapsing to `50/瑙傛湜/鏈煡`
- 馃悰 **Shared LiteLLM routing restored** 鈥?bot NL intent parsing and `ResearchAgent` planning/synthesis now reuse the same LiteLLM adapter / Router / fallback / `api_base` injection path as the main Agent flow, so `LLM_CHANNELS` / `LITELLM_CONFIG` / OpenAI-compatible deployments behave consistently
- 馃悰 **Bot chat session backward compatibility** 鈥?`/chat` now keeps using the legacy `{platform}_{user_id}` session id when old history already exists, and `/history` can still list / view / clear those pre-migration sessions alongside the new `{platform}_{user_id}:chat` format
- 馃悰 **EventMonitor unsupported rule rejection** 鈥?config validation/runtime loading now reject or skip alert types the monitor cannot actually evaluate yet, so schedule mode no longer silently accepts permanent no-op rules
- 馃悰 **P0 鍩烘湰闈㈣仛鍚堢ǔ瀹氭€т慨澶?* (#614) 鈥?淇 `get_stock_info` 鏉垮潡璇箟鍥炲綊锛堟柊澧?`belong_boards` 骞朵繚鐣?`boards` 鍏煎鍒悕锛夈€佸紩鍏ュ熀鏈潰涓婁笅鏂囩簿绠€杩斿洖浠ユ帶鍒?token銆佷负鍩烘湰闈㈢紦瀛樺鍔犳渶澶ф潯鐩窐姹帮紝骞惰ˉ榻?ETF 鎬讳綋鐘舵€佽仛鍚堜笌 NaN 鏉垮潡瀛楁杩囨护锛屼繚璇?fail-open 涓庢渶灏忓叆渚点€?- 馃敡 **GitHub Actions 鎼滅储寮曟搸鐜鍙橀噺琛ュ厖** 鈥?宸ヤ綔娴佹柊澧?`MINIMAX_API_KEYS`銆乣BRAVE_API_KEYS`銆乣SEARXNG_BASE_URLS` 鐜鍙橀噺鏄犲皠锛屼娇 GitHub Actions 鐢ㄦ埛鍙厤缃?MiniMax銆丅rave銆丼earXNG 鎼滅储鏈嶅姟锛堟鍓?v3.5.0 宸叉坊鍔?provider 瀹炵幇浣嗙己灏戝伐浣滄祦閰嶇疆锛?- 馃 **Multi-Agent runtime consistency** 鈥?`AGENT_MAX_STEPS` now propagates to each orchestrated sub-agent; added cooperative `AGENT_ORCHESTRATOR_TIMEOUT_S` budget to stop overlong pipelines before they cascade further
- 馃攲 **Multi-Agent feature wiring** 鈥?`AGENT_RISK_OVERRIDE` now actively downgrades final dashboards on hard risk findings; `AGENT_MEMORY_ENABLED` now injects recent analysis memory + confidence calibration into specialised agents; multi-stock `/ask` now runs `PortfolioAgent` to add portfolio-level allocation and concentration guidance
- 馃敂 **EventMonitor runtime wiring** 鈥?schedule mode can now load alert rules from `AGENT_EVENT_ALERT_RULES_JSON`, poll them at `AGENT_EVENT_MONITOR_INTERVAL_MINUTES`, and send triggered alerts through the existing notification service
- 馃洜锔?**Follow-up stability fixes** 鈥?multi-stock `/ask` now falls back to usable text output when dashboard JSON parsing fails; EventMonitor skips semantically invalid rules instead of aborting schedule startup; background alert polling now runs independently of the main scheduled analysis loop
- 馃И **Multi-Agent regression coverage** 鈥?added orchestrator execution tests for `run()`, `chat()`, critical-stage failure, graceful degradation, and timeout handling
- 馃Ч **PortfolioAgent cleanup** 鈥?`post_process()` now reuses shared JSON parsing and removed stale unused imports
- 馃殾 **Bot async dispatch** 鈥?`CommandDispatcher` now exposes `dispatch_async()`; NL intent parsing and default command execution are offloaded from the event loop, DingTalk stream awaits async handlers directly, and Feishu stream processing is moved off the SDK callback thread
- 馃寪 **Async webhook handler** 鈥?new `handle_webhook_async()` function in `bot/handler.py` for use from async contexts (e.g. FastAPI); calls `dispatch_async()` directly without thread bridging
- 馃У **Feishu stream ThreadPoolExecutor** 鈥?replaced unbounded per-message `Thread` spawning with a capped `ThreadPoolExecutor(max_workers=8)` to prevent thread explosion under message bursts
- 馃敀 **EventMonitor safety** 鈥?`_check_volume()` now safely handles `get_daily_data` returning `None` (no tuple-unpacking crash); `on_trigger` callbacks support both sync and async callables via `asyncio.to_thread`/`await`
- 馃Ч **ResearchAgent dedup** 鈥?`_filtered_registry()` now delegates to `BaseAgent._filtered_registry()` instead of duplicating the filtering logic
- 馃Ч **Bot trailing whitespace cleanup** 鈥?removed W291/W293 whitespace issues across `bot/handler.py`, `bot/dispatcher.py`, `bot/commands/base.py`, `bot/platforms/feishu_stream.py`, `bot/platforms/dingtalk_stream.py`
- 馃悰 **Dispatcher `_parse_intent_via_llm` safety** 鈥?replaced fragile `'raw' in dir()` with `'raw' in locals()` for undefined-variable guard in `JSONDecodeError` handler
- 馃悰 **绛圭爜缁撴瀯 LLM 鏈～鍐欐椂鍏滃簳琛ュ叏** (#589) 鈥?DeepSeek 绛夋ā鍨嬫湭姝ｇ‘濉啓 `chip_structure` 鏃讹紝鑷姩鐢ㄦ暟鎹簮宸茶幏鍙栫殑绛圭爜鏁版嵁琛ュ叏锛屼繚璇佸悇妯″瀷灞曠ず涓€鑷达紱鏅€氬垎鏋愪笌 Agent 妯″紡鍧囩敓鏁?- 馃悰 **鍘嗗彶鎶ュ憡鐙欏嚮鐐逛綅鏄剧ず鍘熷鏂囨湰** (#452) 鈥?鍘嗗彶璇︽儏椤电幇浼樺厛灞曠ず `raw_result.dashboard.battle_plan.sniper_points` 涓殑鍘熷瀛楃涓诧紝閬垮厤 `analysis_history` 鏁板€煎垪鎶婂尯闂淬€佽鏄庢枃瀛楁垨澶嶆潅鐐逛綅鍘嬬缉鎴愬崟涓暟瀛楋紱淇濈暀鍘熸湁鏁板€煎垪浣滀负鍥為€€
- 馃悰 **Session prefix collision** 鈥?user ID `123` could see sessions of user `1234` via `startswith`; fixed with colon delimiter in session_id format
- 馃悰 **NL pre-filter false positives** 鈥?`re.IGNORECASE` caused `[A-Z]{2,5}` to match common English words like "hello"; removed global flag, use inline `(?i:...)` only for English finance keywords
- 馃悰 **Dotted ticker in strategy args** 鈥?`_get_strategy_args()` didn't recognize `BRK.B` as a stock code, leaving it in strategy text; now accepts `TICKER.CLASS` format
- 鈴憋笍 **efinance 闀胯皟鐢ㄦ寕璧蜂慨澶?* (#660) 鈥?涓烘墍鏈?efinance API 璋冪敤寮曞叆 `_ef_call_with_timeout()` 鍖呰锛堥粯璁?30 绉掞紝鍙€氳繃 `EFINANCE_CALL_TIMEOUT` 閰嶇疆锛夛紱浣跨敤 `executor.shutdown(wait=False)` 纭繚瓒呮椂鍚庝笉鍐嶉樆濉炰富绾跨▼锛屽交搴曟秷闄?81 鍒嗛挓鎸傝捣闂
- 馃洝锔?**绫诲瀷瀹夊叏鍐呭瀹屾暣鎬ф鏌?* (#660) 鈥?`check_content_integrity()` 鐜板湪灏嗛潪瀛楃涓茬被鍨嬬殑 `operation_advice` / `analysis_summary` 瑙嗕负缂哄け瀛楁锛岄伩鍏嶄笅娓?`get_emoji()` 鍥?`dict.strip()` 宕╂簝
- 馃搫 **鎶ュ憡淇濆瓨涓庨€氱煡瑙ｈ€?* (#660) 鈥?`_save_local_report()` 涓嶅啀渚濊禆 `send_notification` 鏍囧織瑙﹀彂锛宍--no-notify` 妯″紡涓嬫湰鍦版姤鍛婄収甯镐繚瀛?- 馃攧 **operation_advice 瀛楀吀褰掍竴鍖?* (#660) 鈥?Pipeline 鍜?BacktestEngine 鐜板湪灏?LLM 杩斿洖鐨?`dict` 鏍煎紡 `operation_advice` 閫氳繃 `decision_type`锛堜笉鍖哄垎澶у皬鍐欙級鏄犲皠涓烘爣鍑嗗瓧绗︿覆锛岄槻姝㈠洜妯″瀷杈撳嚭鏍煎紡鍙樺寲瀵艰嚧宕╂簝
- 馃洝锔?**runner.py usage None 闃叉姢** (#660) 鈥?`response.usage` 涓?`None` 鏃朵笉鍐嶆姏鍑?`AttributeError`锛屽洖閫€涓?0 token 璁℃暟
- 馃搵 **orchestrator 闈欓粯澶辫触鏀逛负鏃ュ織璀﹀憡** (#660) 鈥?`IntelAgent` / `RiskAgent` 闃舵澶辫触鐜板湪璁板綍 `WARNING` 鑰岄潪闈欓粯璺宠繃锛屼究浜庤瘖鏂?
### Notes
- 鈿狅笍 **Multi-worker auth toggles** 鈥?runtime auth updates are process-local; multi-worker deployments must restart/roll workers to keep auth state consistent

## [3.5.0] - 2026-03-12

### Added
- 馃搳 **Web UI full report drawer** (Fixes #214) 鈥?history page adds "Full Report" button to display the complete Markdown analysis report in a side drawer; new `GET /api/v1/history/{record_id}/markdown` endpoint
- 馃搳 **LLM cost tracking** 鈥?all LLM calls (analysis, agent, market review) recorded in `llm_usage` table; new `GET /api/v1/usage/summary?period=today|month|all` endpoint returns aggregated token usage by call type and model
- 馃攳 **SearXNG search provider** (Fixes #550) 鈥?quota-free self-hosted search fallback; priority: Bocha > Tavily > Brave > SerpAPI > MiniMax > SearXNG
- 馃攳 **MiniMax web search provider** 鈥?`MiniMaxSearchProvider` with circuit breaker (3 failures 鈫?300s cooldown) and dual time-filtering; configured via `MINIMAX_API_KEYS`
- 馃 **Agent models discovery API** 鈥?`GET /api/v1/agent/models` returns available model deployments (primary/fallback/source/api_base) for Web UI model selector
- 馃 **Agent chat export & send** (#495) 鈥?export conversation to .md file; send to configured notification channels; new `POST /api/v1/agent/chat/send`
- 馃 **Agent background execution** (#495) 鈥?analysis continues when switching pages; badge notification on completion; auto-cancel in-progress stream on session switch
- 馃摑 **Report Engine P0** 鈥?Pydantic schema validation for LLM JSON; Jinja2 templates (markdown/wechat/brief) with legacy fallback; content integrity checks with retry; brief mode (`REPORT_TYPE=brief`); history signal comparison
- 馃摝 **Smart import** 鈥?multi-source import from image/CSV/Excel/clipboard; Vision LLM extracts code+name+confidence; name鈫抍ode resolver (local map + pinyin + AkShare); confidence-tiered confirmation
- 鈿欙笍 **GitHub Actions LiteLLM config** 鈥?workflow supports `LITELLM_CONFIG`/`LITELLM_CONFIG_YAML` for flexible AI provider configuration
- 鈿欙笍 **Config engine refactor & system API** (#602) 鈥?unified config registry, validation and API exposure
- 馃摉 **LLM configuration guide** 鈥?new `docs/LLM_CONFIG_GUIDE.md` covering 3-tier config, quick start, Vision/Agent/troubleshooting

### Fixed
- 馃悰 **analyze_trend always reports No historical data** (#600) 鈥?now fetches from DB/DataFetcher instead of broken `get_analysis_context`
- 馃悰 **Chip structure fallback when LLM omits it** (#589) 鈥?auto-fills from data source chip data for consistent display across models
- 馃悰 **History sniper points show raw text** (#452) 鈥?prioritizes original strings over compressed numeric values
- 馃悰 **GitHub Actions ENABLE_CHIP_DISTRIBUTION configurable** (#617) 鈥?no longer hardcoded, supports vars/secrets override
- 馃悰 **`.env` save preserves comments and blank lines** 鈥?Web settings no longer destroys `.env` formatting
- 馃悰 **Agent model discovery fixes** 鈥?legacy mode includes LiteLLM-native providers; source detection aligned with runtime; fallback deployments no longer expanded per-key
- 馃悰 **Stooq US stock previous close semantics** 鈥?no longer misuses open price as previous close
- 馃悰 **Stock name prefetch regression** 鈥?prioritizes local `STOCK_NAME_MAP` before remote queries
- 馃悰 **AkShare limit-up/down calculation** (#555) 鈥?fixed market analysis statistics
- 馃悰 **AkShare Tencent source field index & ETF quote mapping** (#579)
- 馃悰 **Pytdx stock name cache pagination** (#573) 鈥?prevents cache overflow
- 馃悰 **PushPlus oversized report chunking** (#489) 鈥?auto-segments long content
- 馃悰 **Agent chat cancel & switch** (#495) 鈥?cancel no longer misreports as failure; fast switch no longer overwrites stream state
- 馃悰 **MiniMax search status in `/status` command** (#587)
- 馃悰 **config_registry duplicate BOCHA_API_KEYS** 鈥?removed duplicate dict entry that silently overwrote config

### Changed
- 馃攷 **Fetcher failure observability** 鈥?logs record start/success/failure with elapsed time, failover transitions; Efinance/Akshare include upstream endpoint and classified failure categories
- 鈾伙笍 **Data source resilience & cleanup** (#602) 鈥?fallback chain optimization
- 鈾伙笍 **Image extract API response extension** 鈥?new `items` field (code/name/confidence); `codes` preserved for backward compatibility
- 鈾伙笍 **Import parse error messages** 鈥?specific failure reasons for Excel/CSV; improved logging with file type and size

### Docs
- 馃摉 LLM config guide refactored for clarity (#583)
- 馃摉 `image-extract-prompt.md` with full prompt documentation
- 馃摉 AkShare fallback cache TTL documentation
## [3.4.10] - 2026-03-07

### Fixed
- 馃悰 **EfinanceFetcher ETF OHLCV data** (#541, #527) 鈥?switch `_fetch_etf_data` from `ef.fund.get_quote_history` (NAV-only, no OHLCV, no `beg`/`end` params) to `ef.stock.get_quote_history`; ETFs now return proper open/high/low/close/volume/amount instead of zeros; remove obsolete NAV column mappings from `_normalize_data`
- 馃悰 **tiktoken 0.12.0 `Unknown encoding cl100k_base`** (#537) 鈥?pin `tiktoken>=0.8.0,<0.12.0` in requirements.txt to avoid plugin-registration regression introduced in 0.12.0
- 馃悰 **Web UI API error classification** (#540) 鈥?frontend no longer treats every HTTP 400 as the same "server/network" failure; now distinguishes Agent disabled / missing params / model-tool incompatibility / upstream LLM errors / local connection failures
- 馃悰 **鍖椾氦鎵€浠ｇ爜璇嗗埆澶辫触** (#491, #533) 鈥?8/4/92 寮€澶寸殑 6 浣嶄唬鐮佺幇姝ｇ‘璇嗗埆涓哄寳浜ゆ墍锛汿ushare/Akshare/Yfinance 绛夋暟鎹簮鏀寔 .BJ 鎴?bj 鍓嶇紑锛汢aostock/Pytdx 瀵瑰寳浜ゆ墍浠ｇ爜鏄惧紡鍒囨崲鏁版嵁婧愶紱閬垮厤璇垽涓婃捣 B 鑲?900xxx
- 馃悰 **鐙欏嚮鐐逛綅瑙ｆ瀽閿欒** (#488, #532) 鈥?鐞嗘兂涔板叆/浜屾涔板叆绛夊瓧娈靛湪鏃犮€屽厓銆嶅瓧鏃惰鎻愬彇鎷彿鍐呮妧鏈寚鏍囨暟瀛楋紱鐜板厛鎴幓绗竴涓嫭鍙峰悗鍐呭鍐嶆彁鍙?
### Added
- **Markdown-to-image for dashboard report** (#455, #535) 鈥?涓偂鏃ユ姤姹囨€绘敮鎸?markdown 杞浘鐗囨帹閫侊紙Telegram銆乄eChat銆丆ustom銆丒mail锛夛紝涓庡ぇ鐩樺鐩樿涓轰竴鑷?- **markdown-to-file engine** (#455) 鈥?`MD2IMG_ENGINE=markdown-to-file` 鍙€夛紝瀵?emoji 鏀寔鏇村ソ锛岄渶 `npm i -g markdown-to-file`
- **PREFETCH_REALTIME_QUOTES** (#455) 鈥?璁句负 `false` 鍙鐢ㄥ疄鏃惰鎯呴鍙栵紝閬垮厤 efinance/akshare_em 鍏ㄥ競鍦烘媺鍙?- **Stock name prefetch** (#455) 鈥?鍒嗘瀽鍓嶉鍙栬偂绁ㄥ悕绉帮紝鍑忓皯鎶ュ憡涓€岃偂绁▁xxxx銆嶅崰浣嶇
- 馃搳 **鍒嗘瀽鎶ュ憡妯″瀷鏍囪** (#528, #534) 鈥?鍦ㄥ垎鏋愭姤鍛?meta銆佹姤鍛婃湯灏俱€佹帹閫佸唴瀹逛腑灞曠ず `model_used`锛堝畬鏁?LLM 妯″瀷鍚嶏級锛汚gent 澶氳疆璋冪敤鏃惰褰曞苟灞曠ず姣忚疆瀹為檯浣跨敤鐨勬ā鍨嬶紙鏀寔 fallback 鍒囨崲锛?
### Changed
- **Enhanced markdown-to-image failure warning** (#455) 鈥?杞浘澶辫触鏃舵彁绀哄叿浣撲緷璧栵紙wkhtmltopdf 鎴?m2f锛?- **WeChat-only image routing optimization** (#455) 鈥?浠呴厤缃紒涓氬井淇″浘鐗囨椂锛屼笉鍐嶅瀹屾暣鎶ュ憡鍋氬啑浣欒浆鍥撅紝閬垮厤璇鎬уけ璐ユ棩蹇?- **Stock name prefetch lightweight mode** (#455) 鈥?鍚嶇О棰勫彇闃舵璺宠繃 realtime quote 鏌ヨ锛屽噺灏戦澶栫綉缁滃紑閿€

## [3.4.9] - 2026-03-06

### Added
- 馃 **Structured config validation** 鈥?`ConfigIssue` dataclass and `validate_structured()` with severity-aware logging; `CONFIG_VALIDATE_MODE=strict` aborts startup on errors
- 馃柤锔?**Vision model config** 鈥?`VISION_MODEL` and `VISION_PROVIDER_PRIORITY` for image stock extraction; provider fallback (Gemini 鈫?Anthropic 鈫?OpenAI 鈫?DeepSeek) when primary fails
- 馃殌 **CLI init wizard** 鈥?`python -m dsa init` 3-step interactive bootstrap (model 鈫?data source 鈫?notification), 9 provider presets, incremental merge by default
- 馃敡 **Multi-channel LLM support** with visual channel editor (#494)

### Changed
- 鈾伙笍 **Vision extraction** 鈥?migrated from gemini-3 hardcode to `litellm.completion()` with configurable model and provider fallback; `OPENAI_VISION_MODEL` deprecated in favor of `VISION_MODEL`
- 鈾伙笍 **Market analyzer** 鈥?uses `Analyzer.generate_text()` for LLM calls; fixes bypass and Anthropic `AttributeError` when using non-Router path
- 鈾伙笍 **Config validation refinements** 鈥?test_env output format syncs with `validate_structured` (severity-aware 鉁?鉁?鈿?路); Vision key warning when `VISION_MODEL` set but no provider API key; market_analyzer test covers `generate_market_review` fallback when `generate_text` returns None
- 鈿欙笍 **Auto-tag workflow defaults to NO tag** 鈥?only tags when commit message explicitly contains `#patch`, `#minor`, or `#major`
- 鈾伙笍 **Formatter and notification refactor** (#516)

### Fixed
- 馃悰 **STOCK_LIST not refreshed on scheduled runs** 鈥?`.env` or WebUI changes to `STOCK_LIST` now hot-reload before each scheduled analysis (#529)
- 馃悰 **WebUI fails to load with MIME type error** 鈥?SPA fallback route now resolves correct `Content-Type` for JS/CSS files (#520)
- 馃悰 **AstrBot sender docstring misplaced** 鈥?`import time` placed before docstring in `_send_astrbot`, causing it to become dead code
- 馃悰 **Telegram Markdown link escaping** 鈥?`_convert_to_telegram_markdown` escaped `[]()` characters, breaking all Markdown links in reports
- 馃悰 **Duplicate `discord_bot_status` field** in Config dataclass 鈥?second declaration silently shadowed the first
- 馃Ч **Unused imports** 鈥?removed `shutil`/`subprocess` from `main.py`
- 馃敡 **Config validation and Vision key check** (#525)

### Docs
- 馃摑 Clarified GitHub Actions non-trading-day manual run controls (`TRADING_DAY_CHECK_ENABLED` + `force_run`) for Issue #461 / PR #466

## [3.4.8] - 2026-03-02

### Fixed
- 馃悰 **Desktop exe crashes on startup with `FileNotFoundError`** 鈥?PyInstaller build was missing litellm's JSON data files (e.g. `model_prices_and_context_window_backup.json`). Added `--collect-data litellm` to both Windows and macOS build scripts so the files are correctly bundled in the executable.

### CI
- 馃敡 Cache Electron binaries on macOS CI runners to prevent intermittent EOF download failures when fetching `electron-vX.Y.Z-darwin-*.zip` from GitHub CDN
- 馃敡 Fix macOS DMG `hdiutil Resource busy` error during desktop packaging

### Docs
- 馃摑 Clarify non-trading-day manual run controls for GitHub Actions (`TRADING_DAY_CHECK_ENABLED` + `force_run`) (#474)

## [3.4.7] - 2026-02-28

### Added
- 馃 **CN/US Market Strategy Blueprint System** (#395) 鈥?market review prompt injects region-specific strategy blueprints with position sizing and risk trigger recommendations

### Fixed
- 馃悰 **`TRADING_DAY_CHECK_ENABLED` env var and `--force-run` for GitHub Actions** (#466)
- 馃悰 **Agent pipeline preserved resolved stock names** (#464) 鈥?placeholder names no longer leak into reports
- 馃悰 **Code cleanup** (#462, Fixes #422)
- 馃悰 **WebUI auto-build on startup** (#460)
- 馃悰 **ARCH_ARGS unbound variable** (#458)
- 馃悰 **Time zone inconsistency & right panel flash** (#439)

### Docs
- 馃摑 Clarify potential ambiguities in code (#343)
- 馃摑 ENABLE_EASTMONEY_PATCH guidance for Issue #453 (#456)

## [3.4.0] - 2026-02-27

### Added
- 馃摗 **LiteLLM Direct Integration + Multi API Key Support** (#454, Fixes #421 #428)
  - Removed native SDKs (google-generativeai, google-genai, anthropic); unified through `litellm>=1.80.10`
  - New config: `LITELLM_MODEL`, `LITELLM_FALLBACK_MODELS`, `GEMINI_API_KEYS`, `ANTHROPIC_API_KEYS`, `OPENAI_API_KEYS`
  - Multi-key auto-builds LiteLLM Router (simple-shuffle) with 429 cooldown
  - **Breaking**: `.env` `GEMINI_MODEL` (no prefix) only for fallback; explicit config must include provider prefix

### Changed
- 鈾伙笍 **Notification Refactoring** (#435) 鈥?extracted 10 sender classes into `src/notification_sender/`

### Fixed
- 馃悰 LLM NoneType crash, history API 422, sniper points extraction
- 馃悰 Auto-build frontend on WebUI startup 鈥?`WEBUI_AUTO_BUILD` env var (default `true`)
- 馃悰 Docker explicit project name (#448)
- 馃悰 Bocha search SSL retry (#445, #446) 鈥?transient errors retry up to 3 times
- 馃悰 Gemini google-genai SDK migration (Fixes #440, #444)
- 馃悰 Mobile home page scrolling (Fixes #419, #433)
- 馃悰 History list scroll reset (#431)
- 馃悰 Settings save button false positive (fixes #417, #430)

## [3.3.22] - 2026-02-26

### Added
- 馃挰 **Chat History Persistence** (Fixes #400, #414) 鈥?`/chat` page survives refresh, sidebar session list
- 馃帹 Project VI Assets 鈥?logo icon set, PSD, vector, banner (#425)
- 馃殌 Desktop CI Auto-Release (#426) 鈥?Windows + macOS parallel builds

### Fixed
- 馃悰 Agent Reasoning 400 & LiteLLM Proxy (fixes #409, #427)
- 馃悰 Discord chunked sending (#413) 鈥?`DISCORD_MAX_WORDS` config
- 馃悰 yfinance shared DataFrame (#412)
- 馃悰 sniper_points parsing (#408)
- 馃悰 Agent framework category missing (#406)
- 馃悰 Date inconsistency & query id (fixes #322, #363)

## [3.3.12] - 2026-02-24

### Added
- 馃搱 **Intraday Realtime Technical Indicators** (Issue #234, #397) 鈥?MA calculated from realtime price, config: `ENABLE_REALTIME_TECHNICAL_INDICATORS`
- 馃 **Agent Strategy Chat** (#367) 鈥?full ReAct pipeline, 11 YAML strategies, SSE streaming, multi-turn chat
- 馃摙 PushPlus Group Push 鈥?`PUSHPLUS_TOPIC` (#402)
- 馃搮 Trading Day Check (Issue #373, #375) 鈥?`TRADING_DAY_CHECK_ENABLED`, `--force-run`

### Fixed
- 馃悰 DeepSeek reasoning mode (Issue #379, #386)
- 馃悰 Agent news intel persistence (Fixes #396, #405)
- 馃悰 Bare except clauses replaced with `except Exception` (#398)
- 馃悰 UUID fallback for HTTP non-secure context (fixes #377, #381)
- 馃悰 Docker DNS resolution (Fixes #372, #374)
- 馃悰 Agent session/strategy bugs 鈥?multiple follow-up fixes for #367
- 馃悰 yfinance parallel download data filtering

### Changed
- Market review strategy consistency 鈥?unified cn/us template
- Agent test assertions updated (`6 -> 11`)


## [3.2.11] - 2026-02-23

### 淇锛?patch锛?- 馃悰 **StockTrendAnalyzer 浠庢湭鎵ц** (Issue #357)
  - 鏍瑰洜锛歚get_analysis_context` 浠呰繑鍥?2 澶╂暟鎹笖鏃?`raw_data`锛宲ipeline 涓?`raw_data in context` 濮嬬粓涓?False
  - 淇锛歋tep 3 鐩存帴璋冪敤 `get_data_range` 鑾峰彇 90 鏃ュ巻澶╋紙绾?60 浜ゆ槗鏃ワ級鍘嗗彶鏁版嵁鐢ㄤ簬瓒嬪娍鍒嗘瀽
  - 鏀瑰杽锛氳秼鍔垮垎鏋愬け璐ユ椂鐢?`logger.warning(..., exc_info=True)` 璁板綍瀹屾暣 traceback

## [3.2.10] - 2026-02-22

### 鏂板
- 鈿欙笍 鏀寔 `RUN_IMMEDIATELY` 閰嶇疆椤癸紝璁句负 `true` 鏃跺畾鏃朵换鍔¤Е鍙戝悗绔嬪嵆鎵ц涓€娆″垎鏋愶紝鏃犻渶绛夊緟棣栦釜瀹氭椂鐐?
### 淇
- 馃悰 淇 Web UI 椤甸潰灞呬腑闂
- 馃悰 淇 Settings 杩斿洖 500 閿欒

## [3.2.9] - 2026-02-22

### 淇
- 馃悰 **ETF 鍒嗘瀽浠呭叧娉ㄦ寚鏁拌蛋鍔?*锛圛ssue #274锛?  - 缇庤偂/娓偂 ETF锛堝 VOO銆丵QQ锛変笌 A 鑲?ETF 涓嶅啀绾冲叆鍩洪噾鍏徃灞傞潰椋庨櫓锛堣瘔璁笺€佸０瑾夌瓑锛?  - 鎼滅储缁村害锛欵TF/鎸囨暟涓撶敤 risk_check銆乪arnings銆乮ndustry 鏌ヨ锛岄伩鍏嶅懡涓熀閲戠鐞嗕汉鏂伴椈
  - AI 鎻愮ず锛氭寚鏁板瀷鏍囩殑鍒嗘瀽绾︽潫锛宍risk_alerts` 涓嶅緱鍑虹幇鍩洪噾绠＄悊浜哄叕鍙哥粡钀ラ闄?
## [3.2.8] - 2026-02-21

### 淇
- 馃悰 **BOT 涓?WEB UI 鑲＄エ浠ｇ爜澶у皬鍐欑粺涓€**锛圛ssue #355锛?  - BOT `/analyze` 涓?WEB UI 瑙﹀彂鍒嗘瀽鐨勮偂绁ㄤ唬鐮佺粺涓€涓哄ぇ鍐欙紙濡?`aapl` 鈫?`AAPL`锛?  - 鏂板 `canonical_stock_code()`锛屽湪 BOT銆丄PI銆丆onfig銆丆LI銆乼ask_queue 鍏ュ彛澶勮鑼冨寲
  - 鍘嗗彶璁板綍涓庝换鍔″幓閲嶉€昏緫鍙纭瘑鍒悓涓€鑲＄エ锛堝ぇ灏忓啓涓嶅啀褰卞搷锛?
## [3.2.7] - 2026-02-20

### 鏂板
- 馃攼 **Web 椤甸潰瀵嗙爜楠岃瘉**锛圛ssue #320, #349锛?  - 鏀寔 `ADMIN_AUTH_ENABLED=true` 鍚敤 Web 鐧诲綍淇濇姢
  - 棣栨璁块棶鍦ㄧ綉椤佃缃垵濮嬪瘑鐮侊紱鏀寔銆岀郴缁熻缃?> 淇敼瀵嗙爜銆嶅拰 CLI `python -m src.auth reset_password` 閲嶇疆

## [3.2.6] - 2026-02-20
### 鈿狅笍 鐮村潖鎬у彉鏇达紙Breaking Changes锛?
- **鍘嗗彶璁板綍 API 鍙樻洿 (Issue #322)**
  - 璺敱鍙樻洿锛歚GET /api/v1/history/{query_id}` 鈫?`GET /api/v1/history/{record_id}`
  - 鍙傛暟鍙樻洿锛歚query_id` (瀛楃涓? 鈫?`record_id` (鏁存暟)
  - 鏂伴椈鎺ュ彛鍙樻洿锛歚GET /api/v1/history/{query_id}/news` 鈫?`GET /api/v1/history/{record_id}/news`
  - 鍘熷洜锛歚query_id` 鍦ㄦ壒閲忓垎鏋愭椂鍙兘閲嶅锛屾棤娉曞敮涓€鏍囪瘑鍗曟潯鍘嗗彶璁板綍銆傛敼鐢ㄦ暟鎹簱涓婚敭 `id` 纭繚鍞竴鎬?  - 褰卞搷鑼冨洿锛氫娇鐢ㄦ棫鐗堝巻鍙茶鎯?API 鐨勬墍鏈夊鎴风闇€鍚屾鏇存柊

### 淇
- 淇缇庤偂锛堝 ADBE锛夋妧鏈寚鏍囩煕鐩撅細akshare 缇庤偂澶嶆潈鏁版嵁寮傚父锛岀粺涓€缇庤偂鍘嗗彶鏁版嵁婧愪负 YFinance锛圛ssue #311锛?- 馃悰 **鍘嗗彶璁板綍鏌ヨ鍜屾樉绀洪棶棰?(Issue #322)**
  - 淇鍘嗗彶璁板綍鍒楄〃鏌ヨ涓棩鏈熶笉涓€鑷撮棶棰橈細浣跨敤鏄庡ぉ浣滀负 endDate锛岀‘淇濆寘鍚粖澶╁叏澶╃殑鏁版嵁
  - 淇鏈嶅姟鍣?UI 鎶ュ憡閫夋嫨闂锛氬師鍥犳槸澶氭潯璁板綍鍏变韩鍚屼竴 `query_id`锛屽鑷存€绘槸鏄剧ず绗竴鏉°€傜幇鏀圭敤 `analysis_history.id` 浣滀负鍞竴鏍囪瘑
  - 鍘嗗彶璇︽儏銆佹柊闂绘帴鍙ｅ強鍓嶇缁勪欢宸插叏闈㈤€傞厤 `record_id`
  - 鏂板鍚庡彴杞锛堟瘡 30s锛変笌椤甸潰鍙鎬у彉鏇存椂闈欓粯鍒锋柊鍘嗗彶鍒楄〃锛岀‘淇?CLI 鍙戣捣鐨勫垎鏋愬畬鎴愬悗鍓嶇鑳藉強鏃跺悓姝ワ紝浣跨敤 `silent` 妯″紡閬垮厤瑙﹀彂 loading 鐘舵€?- 馃悰 **缇庤偂鎸囨暟瀹炴椂琛屾儏涓庢棩绾挎暟鎹?* (Issue #273)
  - 淇 SPX銆丏JI銆両XIC銆丯DX銆乂IX銆丷UT 绛夌編鑲℃寚鏁版棤娉曡幏鍙栧疄鏃惰鎯呯殑闂
  - 鏂板 `us_index_mapping` 妯″潡锛屽皢鐢ㄦ埛杈撳叆锛堝 SPX锛夋槧灏勪负 Yahoo Finance 绗﹀彿锛堝 ^GSPC锛?  - 缇庤偂鎸囨暟涓庣編鑲¤偂绁ㄦ棩绾挎暟鎹洿鎺ヨ矾鐢辫嚦 YfinanceFetcher锛岄伩鍏嶉亶鍘嗕笉鏀寔鐨勬暟鎹簮
  - 娑堥櫎閲嶅鐨勭編鑲¤瘑鍒€昏緫锛岀粺涓€浣跨敤 `is_us_stock_code()` 鍑芥暟

### 浼樺寲
- 馃帹 **棣栭〉杈撳叆鏍忎笌 Market Sentiment 甯冨眬瀵归綈浼樺寲**
  - 鑲＄エ浠ｇ爜杈撳叆妗嗗乏缂樹笌鍘嗗彶璁板綍 glass-card 妗嗗乏瀵归綈
  - 鍒嗘瀽鎸夐挳鍙崇紭涓?Market Sentiment 澶栨鍙冲榻?  - Market Sentiment 鍗＄墖鍚戜笅鎷変几濉弧鏍煎瓙锛屾秷闄や笌 STRATEGY POINTS 涔嬮棿鐨勭┖闅?  - 绐勫睆鏃惰緭鍏ユ爮濉弧瀹藉害锛屽搷搴斿紡瀵归綈淇濇寔涓€鑷?
## [3.2.5] - 2026-02-19

### 鏂板
- 馃實 **澶х洏澶嶇洏鍙€夊尯鍩?*锛圛ssue #299锛?  - 鏀寔 `MARKET_REVIEW_REGION` 鐜鍙橀噺锛歚cn`锛圓鑲★級銆乣us`锛堢編鑲★級銆乣both`锛堜袱鑰咃級
  - us 妯″紡浣跨敤 SPX/绾虫柉杈惧厠/閬撴寚/VIX 绛夋寚鏁帮紱both 妯″紡鍙悓鏃跺鐩?A 鑲′笌缇庤偂
  - 榛樿 `cn`锛屼繚鎸佸悜鍚庡吋瀹?
## [3.2.4] - 2026-02-18

### 淇
- 馃悰 **缁熶竴缇庤偂鏁版嵁婧愪负 YFinance**锛圛ssue #311锛?  - akshare 缇庤偂澶嶆潈鏁版嵁寮傚父锛岀粺涓€缇庤偂鍘嗗彶鏁版嵁婧愪负 YFinance
  - 淇 ADBE 绛夌編鑲¤偂绁ㄦ妧鏈寚鏍囩煕鐩鹃棶棰?
## [3.2.3] - 2026-02-18

### 淇
- 馃悰 **鏍囨櫘500瀹炴椂鏁版嵁缂哄け**锛圛ssue #273锛?  - 淇 SPX銆丏JI銆両XIC銆丯DX銆乂IX銆丷UT 绛夌編鑲℃寚鏁版棤娉曡幏鍙栧疄鏃惰鎯呯殑闂
  - 鏂板 `us_index_mapping` 妯″潡锛屽皢鐢ㄦ埛杈撳叆锛堝 SPX锛夋槧灏勪负 Yahoo Finance 绗﹀彿锛堝 `^GSPC`锛?  - 缇庤偂鎸囨暟涓庣編鑲¤偂绁ㄦ棩绾挎暟鎹洿鎺ヨ矾鐢辫嚦 YfinanceFetcher锛岄伩鍏嶉亶鍘嗕笉鏀寔鐨勬暟鎹簮

## [3.2.2] - 2026-02-16

### 鏂板
- 馃搳 **PE 鎸囨爣鏀寔**锛圛ssue #296锛?  - AI System Prompt 澧炲姞 PE 浼板€煎叧娉?- 馃摪 **鏂伴椈鏃舵晥鎬х瓫鏌?*锛圛ssue #296锛?  - `NEWS_MAX_AGE_DAYS`锛氭柊闂绘渶澶ф椂鏁堬紙澶╋級锛岄粯璁?3锛岄伩鍏嶄娇鐢ㄨ繃鏃朵俊鎭?- 馃搱 **寮哄娍瓒嬪娍鑲′箹绂荤巼鏀惧**锛圛ssue #296锛?  - `BIAS_THRESHOLD`锛氫箹绂荤巼闃堝€硷紙%锛夛紝榛樿 5.0锛屽彲閰嶇疆
  - 寮哄娍瓒嬪娍鑲★紙澶氬ご鎺掑垪涓旇秼鍔垮己搴?鈮?0锛夎嚜鍔ㄦ斁瀹戒箹绂荤巼鍒?1.5 鍊?
## [3.2.1] - 2026-02-16

### 鏂板
- 馃敡 **涓滆储鎺ュ彛琛ヤ竵鍙厤缃紑鍏?*
  - 鏀寔 `EFINANCE_PATCH_ENABLED` 鐜鍙橀噺寮€鍏充笢璐㈡帴鍙ｈˉ涓侊紙榛樿 `true`锛?  - 琛ヤ竵涓嶅彲鐢ㄦ椂鍙檷绾у叧闂紝閬垮厤褰卞搷涓绘祦绋?
## [3.2.0] - 2026-02-15

### 鏂板
- 馃敀 **CI 闂ㄧ缁熶竴锛圥0锛?*
  - 鏂板 `scripts/ci_gate.sh` 浣滀负鍚庣闂ㄧ鍗曚竴鍏ュ彛
  - 涓?CI 鏀逛负 `backend-gate`銆乣docker-build`銆乣web-gate` 涓夋寮?  - CI 瑙﹀彂鏀逛负鎵€鏈?PR锛岄伩鍏?Required Checks 鍥犺矾寰勮繃婊ょ己澶辫€屽崱浣忓悎骞?  - `web-gate` 鏀寔鍓嶇璺緞鍙樻洿鎸夐渶瑙﹀彂
  - 鏂板 `network-smoke` 宸ヤ綔娴佹壙杞介潪闃绘柇缃戠粶鍦烘櫙鍥炲綊
- 馃摝 **鍙戝竷閾捐矾鏀舵暃锛圥0锛?*
  - `docker-publish` 璋冩暣涓?tag 涓昏Е鍙戯紝骞跺鍔犲彂甯冨墠闂ㄧ鏍￠獙
  - 鎵嬪姩鍙戝竷澧炲姞 `release_tag` 杈撳叆涓?semver/changelog 寮烘牎楠?  - 鍙戝竷鍓嶆柊澧?Docker smoke锛堝叧閿ā鍧楀鍏ワ級
- 馃摑 **PR 妯℃澘鍗囩骇锛圥0锛?*
  - 澧炲姞鑳屾櫙銆佽寖鍥淬€侀獙璇佸懡浠や笌缁撴灉銆佸洖婊氭柟妗堛€両ssue 鍏宠仈绛夊繀濉」
- 馃 **AI 瀹℃煡瑕嗙洊澧炲己锛圥0锛?*
  - `pr-review` 绾冲叆 `.github/workflows/**` 鑼冨洿
  - 鏂板 `AI_REVIEW_STRICT` 寮€鍏筹紝鍙€夊皢 AI 瀹℃煡澶辫触鍗囩骇涓洪樆鏂?
## [3.1.13] - 2026-02-15

### 鏂板
- 馃搳 **浠呭垎鏋愮粨鏋滄憳瑕?*锛圛ssue #262锛?  - 鏀寔 `REPORT_SUMMARY_ONLY` 鐜鍙橀噺锛岃涓?`true` 鏃跺彧鎺ㄩ€佹眹鎬伙紝涓嶅惈涓偂璇︽儏
  - 榛樿 `false`锛屽鑲℃椂閫傚悎蹇€熸祻瑙?
## [3.1.12] - 2026-02-15

### 鏂板
- 馃摟 **涓偂涓庡ぇ鐩樺鐩樺悎骞舵帹閫?*锛圛ssue #190锛?  - 鏀寔 `MERGE_EMAIL_NOTIFICATION` 鐜鍙橀噺锛岃涓?`true` 鏃跺皢涓偂鍒嗘瀽涓庡ぇ鐩樺鐩樺悎骞朵负涓€娆℃帹閫?  - 榛樿 `false`锛屽噺灏戦偖浠舵暟閲忋€侀檷浣庤璇嗗埆涓哄瀮鍦鹃偖浠剁殑椋庨櫓

## [3.1.11] - 2026-02-15

### 鏂板
- 馃 **Anthropic Claude API 鏀寔**锛圛ssue #257锛?  - 鏀寔 `ANTHROPIC_API_KEY`銆乣ANTHROPIC_MODEL`銆乣ANTHROPIC_TEMPERATURE`銆乣ANTHROPIC_MAX_TOKENS`
  - AI 鍒嗘瀽浼樺厛绾э細Gemini > Anthropic > OpenAI
- 馃摲 **浠庡浘鐗囪瘑鍒偂绁ㄤ唬鐮?*锛圛ssue #257锛?  - 涓婁紶鑷€夎偂鎴浘锛岄€氳繃 Vision LLM 鑷姩鎻愬彇鑲＄エ浠ｇ爜
  - API: `POST /api/v1/stocks/extract-from-image`锛涙敮鎸?JPEG/PNG/WebP/GIF锛屾渶澶?5MB
  - 鏀寔 `OPENAI_VISION_MODEL` 鍗曠嫭閰嶇疆鍥剧墖璇嗗埆妯″瀷
- 鈿欙笍 **閫氳揪淇℃暟鎹簮鎵嬪姩閰嶇疆**锛圛ssue #257锛?  - 鏀寔 `PYTDX_HOST`銆乣PYTDX_PORT` 鎴?`PYTDX_SERVERS` 閰嶇疆鑷缓閫氳揪淇℃湇鍔″櫒

## [3.1.10] - 2026-02-15

### 鏂板
- 鈿欙笍 **绔嬪嵆杩愯閰嶇疆**锛圛ssue #332锛?  - 鏀寔 `RUN_IMMEDIATELY` 鐜鍙橀噺锛宍true` 鏃跺畾鏃朵换鍔″惎鍔ㄥ悗绔嬪嵆鎵ц涓€娆?- 馃悰 淇 Docker 鏋勫缓闂

## [3.1.9] - 2026-02-14

### 鏂板
- 馃攲 **涓滆储鎺ュ彛琛ヤ竵鏈哄埗**
  - 鏂板 `patch/eastmoney_patch.py` 淇 efinance 涓婃父鎺ュ彛鍙樻洿
  - 涓嶅奖鍝嶅叾浠栨暟鎹簮鐨勬甯歌繍琛?
## [3.1.8] - 2026-02-14

### 鏂板
- 馃攼 **Webhook 璇佷功鏍￠獙寮€鍏?*锛圛ssue #265锛?  - 鏀寔 `WEBHOOK_VERIFY_SSL` 鐜鍙橀噺锛屽彲鍏抽棴 HTTPS 璇佷功鏍￠獙浠ユ敮鎸佽嚜绛惧悕璇佷功
  - 榛樿淇濇寔鏍￠獙锛屽叧闂瓨鍦?MITM 椋庨櫓锛屼粎寤鸿鍦ㄥ彲淇″唴缃戜娇鐢?
## [3.1.7] - 2026-02-14

### 淇
- 馃悰 淇鍖呭鍏ラ敊璇紙package import error锛?
## [3.1.6] - 2026-02-13

### 淇
- 馃悰 淇 `news_intel` 涓?`query_id` 涓嶄竴鑷撮棶棰?
## [3.1.5] - 2026-02-13

### 鏂板
- 馃摲 **Markdown 杞浘鐗囬€氱煡**锛圛ssue #289锛?  - 鏀寔 `MARKDOWN_TO_IMAGE_CHANNELS` 閰嶇疆锛屽 Telegram銆佷紒涓氬井淇°€佽嚜瀹氫箟 Webhook锛圖iscord锛夈€侀偖浠跺彂閫佸浘鐗囨牸寮忔姤鍛?  - 閭欢涓哄唴鑱旈檮浠讹紝澧炲己瀵逛笉鏀寔 HTML 瀹㈡埛绔殑鍏煎鎬?  - 闇€瀹夎 `wkhtmltopdf` 鍜?`imgkit`

## [3.1.4] - 2026-02-12

### 鏂板
- 馃摟 **鑲＄エ鍒嗙粍鍙戝線涓嶅悓閭**锛圛ssue #268锛?  - 鏀寔 `STOCK_GROUP_N` + `EMAIL_GROUP_N` 閰嶇疆锛屼笉鍚岃偂绁ㄧ粍鎶ュ憡鍙戦€佸埌瀵瑰簲閭
  - 澶х洏澶嶇洏鍙戝線鎵€鏈夐厤缃殑閭

## [3.1.3] - 2026-02-12

### 淇
- 馃悰 淇 Docker 鍐呰繍琛屾椂閫氳繃椤甸潰淇敼閰嶇疆鎶ラ敊 `[Errno 16] Device or resource busy` 鐨勯棶棰?
## [3.1.2] - 2026-02-11

### 淇
- 馃悰 淇 Docker 涓€鑷存€ч棶棰橈紝瑙ｅ喅鍏抽敭鎵规澶勭悊涓庨€氱煡 Bug

## [3.1.1] - 2026-02-11

### 鍙樻洿
- 鈾伙笍 `API_HOST` 鈫?`WEBUI_HOST`锛欴ocker Compose 閰嶇疆椤圭粺涓€

## [3.1.0] - 2026-02-11

### 鏂板
- 馃搳 **ETF 鏀寔澧炲己涓庝唬鐮佽鑼冨寲**
  - 缁熶竴鍚勬暟鎹簮 ETF 浠ｇ爜澶勭悊閫昏緫
  - 鏂板 `canonical_stock_code()` 缁熶竴浠ｇ爜鏍煎紡锛岀‘淇濇暟鎹簮璺敱姝ｇ‘

## [3.0.5] - 2026-02-08

### 淇
- 馃悰 淇淇″彿 emoji 涓庡缓璁笉涓€鑷寸殑闂锛堝鍚堝缓璁"鍗栧嚭/瑙傛湜"鏈纭槧灏勶級
- 馃悰 淇 `*ST` 鑲＄エ鍚嶅湪寰俊/Dashboard 涓?markdown 杞箟闂
- 馃悰 淇 `idx.amount` 涓?None 鏃跺ぇ鐩樺鐩?TypeError
- 馃悰 淇鍒嗘瀽 API 杩斿洖 `report=None` 鍙?ReportStrategy 绫诲瀷涓嶄竴鑷撮棶棰?- 馃悰 淇 Tushare 杩斿洖绫诲瀷閿欒锛坉ict 鈫?UnifiedRealtimeQuote锛夊強 API 绔偣鎸囧悜

### 鏂板
- 馃搳 澶х洏澶嶇洏鎶ュ憡娉ㄥ叆缁撴瀯鍖栨暟鎹紙娑ㄨ穼缁熻銆佹寚鏁拌〃鏍笺€佹澘鍧楁帓鍚嶏級
- 馃攳 鎼滅储缁撴灉 TTL 缂撳瓨锛?00 鏉′笂闄愶紝FIFO 娣樻卑锛?- 馃敡 Tushare Token 瀛樺湪鏃惰嚜鍔ㄦ敞鍏ュ疄鏃惰鎯呬紭鍏堢骇
- 馃摪 鏂伴椈鎽樿鎴柇闀垮害 50鈫?00 瀛?
### 浼樺寲
- 鈿?琛ュ厖琛屾儏瀛楁璇锋眰闄愬埗涓烘渶澶?1 娆★紝鍑忓皯鏃犳晥璇锋眰

## [3.0.4] - 2026-02-07

### 鏂板
- 馃搱 **鍥炴祴寮曟搸** (PR #269)
  - 鏂板鍩轰簬鍘嗗彶鍒嗘瀽璁板綍鐨勫洖娴嬬郴缁燂紝鏀寔鏀剁泭鐜囥€佽儨鐜囥€佹渶澶у洖鎾ょ瓑鎸囨爣璇勪及
  - WebUI 闆嗘垚鍥炴祴缁撴灉灞曠ず

## [3.0.3] - 2026-02-07

### 淇
- 馃悰 淇鐙欏嚮鐐逛綅鏁版嵁瑙ｆ瀽閿欒闂 (PR #271)

## [3.0.2] - 2026-02-06

### 鏂板
- 鉁夛笍 鍙厤缃偖浠跺彂閫佽€呭悕绉?(PR #272)
- 馃寪 澶栧浗鑲＄エ鏀寔鑻辨枃鍏抽敭璇嶆悳绱?
## [3.0.1] - 2026-02-06

### 淇
- 馃悰 淇 ETF 瀹炴椂琛屾儏鑾峰彇銆佸競鍦烘暟鎹洖閫€銆佷紒涓氬井淇℃秷鎭垎鍧楅棶棰?- 馃敡 CI 娴佺▼绠€鍖?
## [3.0.0] - 2026-02-06

### 绉婚櫎
- 馃棏锔?**绉婚櫎鏃х増 WebUI**
  - 鍒犻櫎鍩轰簬 `http.server.ThreadingHTTPServer` 鐨勬棫鐗?WebUI锛坄web/` 鍖咃級
  - 鏃х増 WebUI 鐨勫姛鑳藉凡瀹屽叏琚?FastAPI锛坄api/`锛? React 鍓嶇鏇夸唬
  - `--webui` / `--webui-only` 鍛戒护琛屽弬鏁版爣璁颁负寮冪敤锛岃嚜鍔ㄩ噸瀹氬悜鍒?`--serve` / `--serve-only`
  - `WEBUI_ENABLED` / `WEBUI_HOST` / `WEBUI_PORT` 鐜鍙橀噺淇濇寔鍏煎锛岃嚜鍔ㄨ浆鍙戝埌 FastAPI 鏈嶅姟
  - `webui.py` 淇濈暀涓哄吋瀹瑰叆鍙ｏ紝鍚姩鏃剁洿鎺ヨ皟鐢?FastAPI 鍚庣
  - Docker Compose 涓Щ闄?`webui` 鏈嶅姟瀹氫箟锛岀粺涓€浣跨敤 `server` 鏈嶅姟

### 鍙樻洿
- 鈾伙笍 **鏈嶅姟灞傞噸鏋?*
  - 灏?`web/services.py` 涓殑寮傛浠诲姟鏈嶅姟杩佺Щ鑷?`src/services/task_service.py`
  - Bot 鍒嗘瀽鍛戒护锛坄bot/commands/analyze.py`锛夋敼涓轰娇鐢?`src.services.task_service`
  - Docker 鐜鍙橀噺 `WEBUI_HOST`/`WEBUI_PORT` 鏇村悕涓?`API_HOST`/`API_PORT`锛堟棫鍚嶄粛鍏煎锛?
## [2.3.0] - 2026-02-01

### 鏂板
- 馃嚭馃嚫 **澧炲己缇庤偂鏀寔** (Issue #153)
  - 瀹炵幇鍩轰簬 Akshare 鐨勭編鑲″巻鍙叉暟鎹幏鍙?(`ak.stock_us_daily()`)
  - 瀹炵幇鍩轰簬 Yfinance 鐨勭編鑲″疄鏃惰鎯呰幏鍙栵紙浼樺厛绛栫暐锛?  - 澧炲姞瀵逛笉鏀寔鏁版嵁婧愶紙Tushare/Baostock/Pytdx/Efinance锛夌殑缇庤偂浠ｇ爜杩囨护鍜屽揩閫熼檷绾?
### 淇
- 馃悰 淇 AMD 绛夌編鑲′唬鐮佽璇瘑鍒负 A 鑲＄殑闂 (Issue #153)

## [2.2.5] - 2026-02-01

### 鏂板
- 馃 **AstrBot 娑堟伅鎺ㄩ€?* (PR #217)
  - 鏂板 AstrBot 閫氱煡娓犻亾锛屾敮鎸佹帹閫佸埌 QQ 鍜屽井淇?  - 鏀寔 HMAC SHA256 绛惧悕楠岃瘉锛岀‘淇濋€氫俊瀹夊叏
  - 閫氳繃 `ASTRBOT_URL` 鍜?`ASTRBOT_TOKEN` 閰嶇疆

## [2.2.4] - 2026-02-01

### 鏂板
- 鈿欙笍 **鍙厤缃暟鎹簮浼樺厛绾?* (PR #215)
  - 鏀寔閫氳繃鐜鍙橀噺锛堝 `YFINANCE_PRIORITY=0`锛夊姩鎬佽皟鏁存暟鎹簮浼樺厛绾?  - 鏃犻渶淇敼浠ｇ爜鍗冲彲浼樺厛浣跨敤鐗瑰畾鏁版嵁婧愶紙濡?Yahoo Finance锛?
## [2.2.3] - 2026-01-31

### 淇
- 馃摝 鏇存柊 requirements.txt锛屽鍔?`lxml_html_clean` 渚濊禆浠ヨВ鍐冲吋瀹规€ч棶棰?
## [2.2.2] - 2026-01-31

### 淇
- 馃悰 淇浠ｇ悊閰嶇疆鍖哄垎澶у皬鍐欓棶棰?(fixes #211)

## [2.2.1] - 2026-01-31

### 淇
- 馃悰 **YFinance 鍏煎鎬т慨澶?* (PR #210, fixes #209)
  - 淇鏂扮増 yfinance 杩斿洖 MultiIndex 鍒楀悕瀵艰嚧鐨勬暟鎹В鏋愰敊璇?
## [2.2.0] - 2026-01-31

### 鏂板
- 馃攧 **澶氭簮鍥為€€绛栫暐澧炲己**
  - 瀹炵幇浜嗘洿鍋ュ．鐨勬暟鎹幏鍙栧洖閫€鏈哄埗 (feat: multi-source fallback strategy)
  - 浼樺寲浜嗘暟鎹簮鏁呴殰鏃剁殑鑷姩鍒囨崲閫昏緫

### 淇
- 馃悰 淇 analyzer 杩愯鍚庢棤娉曢€氳繃鏀?.env 鏂囦欢鐨?stock_list 鍐呭璋冩暣璺熻釜鐨勮偂绁?
## [2.1.14] - 2026-01-31

### 鏂囨。
- 馃摑 鏇存柊 README 鍜屼紭鍖?auto-tag 瑙勫垯

## [2.1.13] - 2026-01-31

### 淇
- 馃悰 **Tushare 浼樺厛绾т笌瀹炴椂琛屾儏** (Fixed #185)
  - 淇 Tushare 鏁版嵁婧愪紭鍏堢骇璁剧疆闂
  - 淇 Tushare 瀹炴椂琛屾儏鑾峰彇鍔熻兘

## [2.1.12] - 2026-01-30

### 淇
- 馃寪 淇浠ｇ悊閰嶇疆鍦ㄦ煇浜涙儏鍐典笅鐨勫尯鍒嗗ぇ灏忓啓闂
- 馃寪 淇鏈湴鐜绂佺敤浠ｇ悊鐨勯€昏緫

## [2.1.11] - 2026-01-30

### 浼樺寲
- 馃殌 **椋炰功娑堟伅娴佷紭鍖?* (PR #192)
  - 浼樺寲椋炰功 Stream 妯″紡鐨勬秷鎭被鍨嬪鐞?  - 淇敼 Stream 娑堟伅妯″紡榛樿涓哄叧闂紝闃叉閰嶇疆閿欒杩愯鏃舵姤閿?
## [2.1.10] - 2026-01-30

### 鍚堝苟
- 馃摝 鍚堝苟 PR #154 璐＄尞

## [2.1.9] - 2026-01-30

### 鏂板
- 馃挰 **寰俊鏂囨湰娑堟伅鏀寔** (PR #137)
  - 鏂板寰俊鎺ㄩ€佺殑绾枃鏈秷鎭被鍨嬫敮鎸?  - 娣诲姞 `WECHAT_MSG_TYPE` 閰嶇疆椤?
## [2.1.8] - 2026-01-30

### 淇
- 馃悰 淇鏃ュ織涓?API 鎻愪緵鍟嗘樉绀洪敊璇?(PR #197)

## [2.1.7] - 2026-01-30

### 淇
- 馃寪 绂佺敤鏈湴鐜鐨勪唬鐞嗚缃紝閬垮厤缃戠粶杩炴帴闂

## [2.1.6] - 2026-01-29

### 鏂板
- 馃摗 **Pytdx 鏁版嵁婧?(Priority 2)**
  - 鏂板閫氳揪淇℃暟鎹簮锛屽厤璐规棤闇€娉ㄥ唽
  - 澶氭湇鍔″櫒鑷姩鍒囨崲
  - 鏀寔瀹炴椂琛屾儏鍜屽巻鍙叉暟鎹?- 馃彿锔?**澶氭簮鑲＄エ鍚嶇О瑙ｆ瀽**
  - DataFetcherManager 鏂板 `get_stock_name()` 鏂规硶
  - 鏂板 `batch_get_stock_names()` 鎵归噺鏌ヨ
  - 鑷姩鍦ㄥ鏁版嵁婧愰棿鍥為€€
  - Tushare 鍜?Baostock 鏂板鑲＄エ鍚嶇О/鍒楄〃鏂规硶
- 馃攳 **澧炲己鎼滅储鍥為€€**
  - 鏂板 `search_stock_price_fallback()` 鐢ㄤ簬鏁版嵁婧愬叏閮ㄥけ璐ユ椂
  - 鏂板鎼滅储缁村害锛氬競鍦哄垎鏋愩€佽涓氬垎鏋?  - 鏈€澶ф悳绱㈡鏁颁粠 3 澧炲姞鍒?5
  - 鏀硅繘鎼滅储缁撴灉鏍煎紡锛堟瘡缁村害 4 鏉＄粨鏋滐級

### 鏀硅繘
- 鏇存柊鎼滅储鏌ヨ妯℃澘浠ユ彁楂樼浉鍏虫€?- 澧炲己 `format_intel_report()` 杈撳嚭缁撴瀯

## [2.1.5] - 2026-01-29

### 鏂板
- 馃摗 鏂板 Pytdx 鏁版嵁婧愬拰澶氭簮鑲＄エ鍚嶇О瑙ｆ瀽鍔熻兘

## [2.1.4] - 2026-01-29

### 鏂囨。
- 馃摑 鏇存柊璧炲姪鍟嗕俊鎭?
## [2.1.3] - 2026-01-28

### 鏂囨。
- 馃摑 閲嶆瀯 README 甯冨眬
- 馃寪 鏂板绻佷綋涓枃缈昏瘧 (README_CHT.md)

### 淇
- 馃悰 淇 WebUI 鏃犳硶杈撳叆缇庤偂浠ｇ爜闂
  - 杈撳叆妗嗛€昏緫鏀规垚鎵€鏈夊瓧姣嶉兘杞崲鎴愬ぇ鍐?  - 鏀寔 `.` 鐨勮緭鍏ワ紙濡?`BRK.B`锛?
## [2.1.2] - 2026-01-27

### 淇
- 馃悰 淇涓偂鍒嗘瀽鎺ㄩ€佸け璐ュ拰鎶ュ憡璺緞闂 (fixes #166)
- 馃悰 淇敼 CR 閿欒锛岀‘淇濆井淇℃秷鎭渶澶у瓧鑺傞厤缃敓鏁?
## [2.1.1] - 2026-01-26

### 鏂板
- 馃敡 娣诲姞 GitHub Actions auto-tag 宸ヤ綔娴?- 馃摗 娣诲姞 yfinance 鍏滃簳鏁版嵁婧愬強鏁版嵁缂哄け璀﹀憡

### 淇
- 馃惓 淇 docker-compose 璺緞鍜屾枃妗ｅ懡浠?- 馃惓 Dockerfile 琛ュ厖 copy src 鏂囦欢澶?(fixes #145)

## [2.1.0] - 2026-01-25

### 鏂板
- 馃嚭馃嚫 **缇庤偂鍒嗘瀽鏀寔**
  - 鏀寔缇庤偂浠ｇ爜鐩存帴杈撳叆锛堝 `AAPL`, `TSLA`锛?  - 浣跨敤 YFinance 浣滀负缇庤偂鏁版嵁婧?- 馃搱 **MACD 鍜?RSI 鎶€鏈寚鏍?*
  - MACD锛氳秼鍔跨‘璁ゃ€侀噾鍙夋鍙変俊鍙凤紙闆惰酱涓婇噾鍙夆瓙銆侀噾鍙夆渽銆佹鍙夆潓锛?  - RSI锛氳秴涔拌秴鍗栧垽鏂紙瓒呭崠猸愩€佸己鍔库渽銆佽秴涔扳殸锔忥級
  - 鎸囨爣淇″彿绾冲叆缁煎悎璇勫垎绯荤粺
- 馃幃 **Discord 鎺ㄩ€佹敮鎸?* (PR #124, #125, #144)
  - 鏀寔 Discord Webhook 鍜?Bot API 涓ょ鏂瑰紡
  - 閫氳繃 `DISCORD_WEBHOOK_URL` 鎴?`DISCORD_BOT_TOKEN` + `DISCORD_MAIN_CHANNEL_ID` 閰嶇疆
- 馃 **鏈哄櫒浜哄懡浠や氦浜?*
  - 閽夐拤鏈哄櫒浜烘敮鎸?`/鍒嗘瀽 鑲＄エ浠ｇ爜` 鍛戒护瑙﹀彂鍒嗘瀽
  - 鏀寔 Stream 闀胯繛鎺ユā寮?- 馃尅锔?**AI 娓╁害鍙傛暟鍙厤缃?* (PR #142)
  - 鏀寔鑷畾涔?AI 妯″瀷娓╁害鍙傛暟
- 馃惓 **Zeabur 閮ㄧ讲鏀寔**
  - 娣诲姞 Zeabur 闀滃儚閮ㄧ讲宸ヤ綔娴?  - 鏀寔 commit hash 鍜?latest 鍙屾爣绛?
### 閲嶆瀯
- 馃彈锔?**椤圭洰缁撴瀯浼樺寲**
  - 鏍稿績浠ｇ爜绉昏嚦 `src/` 鐩綍锛屾牴鐩綍鏇存竻鐖?  - 鏂囨。绉昏嚦 `docs/` 鐩綍
  - Docker 閰嶇疆绉昏嚦 `docker/` 鐩綍
  - 淇鎵€鏈?import 璺緞锛屼繚鎸佸悜鍚庡吋瀹?- 馃攧 **鏁版嵁婧愭灦鏋勫崌绾?*
  - 鏂板鏁版嵁婧愮啍鏂満鍒讹紝鍗曟暟鎹簮杩炵画澶辫触鑷姩鍒囨崲
  - 瀹炴椂琛屾儏缂撳瓨浼樺寲锛屾壒閲忛鍙栧噺灏?API 璋冪敤
  - 缃戠粶浠ｇ悊鏅鸿兘鍒嗘祦锛屽浗鍐呮帴鍙ｈ嚜鍔ㄧ洿杩?- 馃 Discord 鏈哄櫒浜洪噸鏋勪负骞冲彴閫傞厤鍣ㄦ灦鏋?
### 淇
- 馃寪 **缃戠粶绋冲畾鎬у寮?*
  - 鑷姩妫€娴嬩唬鐞嗛厤缃紝瀵瑰浗鍐呰鎯呮帴鍙ｅ己鍒剁洿杩?  - 淇 EfinanceFetcher 鍋跺彂鐨?`ProtocolError`
  - 澧炲姞瀵瑰簳灞傜綉缁滈敊璇殑鎹曡幏鍜岄噸璇曟満鍒?- 馃摟 **閭欢娓叉煋浼樺寲**
  - 淇閭欢涓〃鏍间笉娓叉煋闂 (#134)
  - 浼樺寲閭欢鎺掔増锛屾洿绱у噾缇庤
- 馃摙 **浼佷笟寰俊鎺ㄩ€佷慨澶?*
  - 淇澶х洏澶嶇洏鎺ㄩ€佷笉瀹屾暣闂
  - 澧炲己娑堟伅鍒嗗壊閫昏緫锛屾敮鎸佹洿澶氭爣棰樻牸寮?  - 澧炲姞鍒嗘壒鍙戦€侀棿闅旓紝閬垮厤闄愭祦涓㈠け
- 馃懛 **CI/CD 淇**
  - 淇 GitHub Actions 涓矾寰勫紩鐢ㄧ殑閿欒

## [2.0.0] - 2026-01-24

### 鏂板
- 馃嚭馃嚫 **缇庤偂鍒嗘瀽鏀寔**
  - 鏀寔缇庤偂浠ｇ爜鐩存帴杈撳叆锛堝 `AAPL`, `TSLA`锛?  - 浣跨敤 YFinance 浣滀负缇庤偂鏁版嵁婧?- 馃 **鏈哄櫒浜哄懡浠や氦浜?* (PR #113)
  - 閽夐拤鏈哄櫒浜烘敮鎸?`/鍒嗘瀽 鑲＄エ浠ｇ爜` 鍛戒护瑙﹀彂鍒嗘瀽
  - 鏀寔 Stream 闀胯繛鎺ユā寮?  - 鏀寔閫夋嫨绮剧畝鎶ュ憡鎴栧畬鏁存姤鍛?- 馃幃 **Discord 鎺ㄩ€佹敮鎸?* (PR #124)
  - 鏀寔 Discord Webhook 鎺ㄩ€?  - 娣诲姞 Discord 鐜鍙橀噺鍒板伐浣滄祦

### 淇
- 馃惓 淇 WebUI 鍦?Docker 涓粦瀹?0.0.0.0 (fixed #118)
- 馃敂 淇椋炰功闀胯繛鎺ラ€氱煡闂
- 馃悰 淇 `analysis_delay` 鏈畾涔夐敊璇?- 馃敡 鍚姩鏃?config.py 妫€娴嬮€氱煡娓犻亾锛屼慨澶嶅凡閰嶇疆鑷畾涔夋笭閬撴儏鍐典笅浠嶇劧鎻愮ず鏈厤缃棶棰?
### 鏀硅繘
- 馃敡 浼樺寲 Tushare 浼樺厛绾у垽鏂€昏緫锛屾彁鍗囧皝瑁呮€?- 馃敡 淇 Tushare 浼樺厛绾ф彁鍗囧悗浠嶆帓鍦?Efinance 涔嬪悗鐨勯棶棰?- 鈿欙笍 閰嶇疆 TUSHARE_TOKEN 鏃惰嚜鍔ㄦ彁鍗?Tushare 鏁版嵁婧愪紭鍏堢骇
- 鈿欙笍 瀹炵幇 4 涓敤鎴峰弽棣?issue (#112, #128, #38, #119)

## [1.6.0] - 2026-01-19

### 鏂板
- 馃枼锔?WebUI 绠＄悊鐣岄潰鍙?API 鏀寔锛圥R #72锛?  - 鍏ㄦ柊 Web 鏋舵瀯锛氬垎灞傝璁★紙Server/Router/Handler/Service锛?  - 鏍稿績 API锛氭敮鎸?`/analysis` (瑙﹀彂鍒嗘瀽), `/tasks` (鏌ヨ杩涘害), `/health` (鍋ュ悍妫€鏌?
  - 浜や簰鐣岄潰锛氭敮鎸侀〉闈㈢洿鎺ヨ緭鍏ヤ唬鐮佸苟瑙﹀彂鍒嗘瀽锛屽疄鏃跺睍绀鸿繘搴?  - 杩愯妯″紡锛氭柊澧?`--webui-only` 妯″紡锛屼粎鍚姩 Web 鏈嶅姟
  - 瑙ｅ喅浜?[#70](https://github.com/ZhuLinsen/daily_stock_analysis/issues/70) 鐨勬牳蹇冮渶姹傦紙鎻愪緵瑙﹀彂鍒嗘瀽鐨勬帴鍙ｏ級
- 鈿欙笍 GitHub Actions 閰嶇疆鐏垫椿鎬у寮猴紙[#79](https://github.com/ZhuLinsen/daily_stock_analysis/issues/79)锛?  - 鏀寔浠?Repository Variables 璇诲彇闈炴晱鎰熼厤缃紙濡?STOCK_LIST, GEMINI_MODEL锛?  - 淇濇寔瀵?Secrets 鐨勫悜涓嬪吋瀹?
### 淇
- 馃悰 淇浼佷笟寰俊/椋炰功鎶ュ憡鎴柇闂锛圼#73](https://github.com/ZhuLinsen/daily_stock_analysis/issues/73)锛?  - 绉婚櫎 notification.py 涓笉蹇呰鐨勯暱搴︾‖鎴柇閫昏緫
  - 渚濊禆搴曞眰鑷姩鍒嗙墖鏈哄埗澶勭悊闀挎秷鎭?- 馃悰 淇 GitHub Workflow 鐜鍙橀噺缂哄け锛圼#80](https://github.com/ZhuLinsen/daily_stock_analysis/issues/80)锛?  - 淇 `CUSTOM_WEBHOOK_BEARER_TOKEN` 鏈纭紶閫掑埌 Runner 鐨勯棶棰?
## [1.5.0] - 2026-01-17

### 鏂板
- 馃摬 鍗曡偂鎺ㄩ€佹ā寮忥紙[#55](https://github.com/ZhuLinsen/daily_stock_analysis/issues/55)锛?  - 姣忓垎鏋愬畬涓€鍙偂绁ㄧ珛鍗虫帹閫侊紝涓嶇敤绛夊叏閮ㄥ垎鏋愬畬
  - 鍛戒护琛屽弬鏁帮細`--single-notify`
  - 鐜鍙橀噺锛歚SINGLE_STOCK_NOTIFY=true`
- 馃攼 鑷畾涔?Webhook Bearer Token 璁よ瘉锛圼#51](https://github.com/ZhuLinsen/daily_stock_analysis/issues/51)锛?  - 鏀寔闇€瑕?Token 璁よ瘉鐨?Webhook 绔偣
  - 鐜鍙橀噺锛歚CUSTOM_WEBHOOK_BEARER_TOKEN`

## [1.4.0] - 2026-01-17

### 鏂板
- 馃摫 Pushover 鎺ㄩ€佹敮鎸侊紙PR #26锛?  - 鏀寔 iOS/Android 璺ㄥ钩鍙版帹閫?  - 閫氳繃 `PUSHOVER_USER_KEY` 鍜?`PUSHOVER_API_TOKEN` 閰嶇疆
- 馃攳 鍗氭煡鎼滅储 API 闆嗘垚锛圥R #27锛?  - 涓枃鎼滅储浼樺寲锛屾敮鎸?AI 鎽樿
  - 閫氳繃 `BOCHA_API_KEYS` 閰嶇疆
- 馃搳 Efinance 鏁版嵁婧愭敮鎸侊紙PR #59锛?  - 鏂板 efinance 浣滀负鏁版嵁婧愰€夐」
- 馃嚟馃嚢 娓偂鏀寔锛圥R #17锛?  - 鏀寔 5 浣嶄唬鐮佹垨 HK 鍓嶇紑锛堝 `hk00700`銆乣hk1810`锛?
### 淇
- 馃敡 椋炰功 Markdown 娓叉煋浼樺寲锛圥R #34锛?  - 浣跨敤浜や簰鍗＄墖鍜屾牸寮忓寲鍣ㄤ慨澶嶆覆鏌撻棶棰?- 鈾伙笍 鑲＄エ鍒楄〃鐑噸杞斤紙PR #42 淇锛?  - 鍒嗘瀽鍓嶈嚜鍔ㄩ噸杞?`STOCK_LIST` 閰嶇疆
- 馃悰 閽夐拤 Webhook 20KB 闄愬埗澶勭悊
  - 闀挎秷鎭嚜鍔ㄥ垎鍧楀彂閫侊紝閬垮厤琚埅鏂?- 馃攧 AkShare API 閲嶈瘯鏈哄埗澧炲己
  - 娣诲姞澶辫触缂撳瓨锛岄伩鍏嶉噸澶嶈姹傚け璐ユ帴鍙?
### 鏀硅繘
- 馃摑 README 绮剧畝浼樺寲
  - 楂樼骇閰嶇疆绉昏嚦 `docs/full-guide.md`


## [1.3.0] - 2026-01-12

### 鏂板
- 馃敆 鑷畾涔?Webhook 鏀寔
  - 鏀寔浠绘剰 POST JSON 鐨?Webhook 绔偣
  - 鑷姩璇嗗埆閽夐拤銆丏iscord銆丼lack銆丅ark 绛夊父瑙佹湇鍔℃牸寮?  - 鏀寔閰嶇疆澶氫釜 Webhook锛堥€楀彿鍒嗛殧锛?  - 閫氳繃 `CUSTOM_WEBHOOK_URLS` 鐜鍙橀噺閰嶇疆

### 淇
- 馃摑 浼佷笟寰俊闀挎秷鎭垎鎵瑰彂閫?  - 瑙ｅ喅鑷€夎偂杩囧鏃跺唴瀹硅秴杩?4096 瀛楃闄愬埗瀵艰嚧鎺ㄩ€佸け璐ョ殑闂
  - 鏅鸿兘鎸夎偂绁ㄥ垎鏋愬潡鍒嗗壊锛屾瘡鎵规坊鍔犲垎椤垫爣璁帮紙濡?1/3, 2/3锛?  - 鎵规闂撮殧 1 绉掞紝閬垮厤瑙﹀彂棰戠巼闄愬埗

## [1.2.0] - 2026-01-11

### 鏂板
- 馃摙 澶氭笭閬撴帹閫佹敮鎸?  - 浼佷笟寰俊 Webhook
  - 椋炰功 Webhook锛堟柊澧烇級
  - 閭欢 SMTP锛堟柊澧烇級
  - 鑷姩璇嗗埆娓犻亾绫诲瀷锛岄厤缃洿绠€鍗?
### 鏀硅繘
- 缁熶竴浣跨敤 `NOTIFICATION_URL` 閰嶇疆锛屽吋瀹规棫鐨?`WECHAT_WEBHOOK_URL`
- 閭欢鏀寔 Markdown 杞?HTML 娓叉煋

## [1.1.0] - 2026-01-11

### 鏂板
- 馃 OpenAI 鍏煎 API 鏀寔
  - 鏀寔 DeepSeek銆侀€氫箟鍗冮棶銆丮oonshot銆佹櫤璋?GLM 绛?  - Gemini 鍜?OpenAI 鏍煎紡浜岄€変竴
  - 鑷姩闄嶇骇閲嶈瘯鏈哄埗

## [1.0.0] - 2026-01-10

### 鏂板
- 馃幆 AI 鍐崇瓥浠〃鐩樺垎鏋?  - 涓€鍙ヨ瘽鏍稿績缁撹
  - 绮剧‘涔板叆/姝㈡崯/鐩爣鐐逛綅
  - 妫€鏌ユ竻鍗曪紙鉁呪殸锔忊潓锛?  - 鍒嗘寔浠撳缓璁紙绌轰粨鑰?vs 鎸佷粨鑰咃級
- 馃搳 澶х洏澶嶇洏鍔熻兘
  - 涓昏鎸囨暟琛屾儏
  - 娑ㄨ穼缁熻
  - 鏉垮潡娑ㄨ穼姒?  - AI 鐢熸垚澶嶇洏鎶ュ憡
- 馃攳 澶氭暟鎹簮鏀寔
  - AkShare锛堜富鏁版嵁婧愶紝鍏嶈垂锛?  - Tushare Pro
  - Baostock
  - YFinance
- 馃摪 鏂伴椈鎼滅储鏈嶅姟
  - Tavily API
  - SerpAPI
- 馃挰 浼佷笟寰俊鏈哄櫒浜烘帹閫?- 鈴?瀹氭椂浠诲姟璋冨害
- 馃惓 Docker 閮ㄧ讲鏀寔
- 馃殌 GitHub Actions 闆舵垚鏈儴缃?
### 鎶€鏈壒鎬?- Gemini AI 妯″瀷锛坓emini-3-flash-preview锛?- 429 闄愭祦鑷姩閲嶈瘯 + 妯″瀷鍒囨崲
- 璇锋眰闂村欢鏃堕槻灏佺
- 澶?API Key 璐熻浇鍧囪　
- SQLite 鏈湴鏁版嵁瀛樺偍

---

[Unreleased]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.11.0...HEAD
[3.11.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.10.1...v3.11.0
[3.10.1]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.10.0...v3.10.1
[3.10.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.9.0...v3.10.0
[3.9.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.8.0...v3.9.0
[3.8.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.7.0...v3.8.0
[3.7.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.6.0...v3.7.0
[3.6.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.5.0...v3.6.0
[3.5.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.4.10...v3.5.0
[3.4.10]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.4.9...v3.4.10
[3.4.9]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.4.8...v3.4.9
[3.4.8]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.4.7...v3.4.8
[3.4.7]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.4.0...v3.4.7
[3.4.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.3.22...v3.4.0
[3.3.22]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.3.12...v3.3.22
[3.3.12]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.2.11...v3.3.12
[3.2.11]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v3.2.10...v3.2.11
[2.3.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.2.5...v2.3.0
[2.2.5]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.2.4...v2.2.5
[2.2.4]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.2.3...v2.2.4
[2.2.3]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.2.2...v2.2.3
[2.2.2]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.2.1...v2.2.2
[2.2.1]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.14...v2.2.0
[2.1.14]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.13...v2.1.14
[2.1.13]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.12...v2.1.13
[2.1.12]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.11...v2.1.12
[2.1.11]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.10...v2.1.11
[2.1.10]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.9...v2.1.10
[2.1.9]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.8...v2.1.9
[2.1.8]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.7...v2.1.8
[2.1.7]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.6...v2.1.7
[2.1.6]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.5...v2.1.6
[2.1.5]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.4...v2.1.5
[2.1.4]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.3...v2.1.4
[2.1.3]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.2...v2.1.3
[2.1.2]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.1...v2.1.2
[2.1.1]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v1.6.0...v2.0.0
[1.6.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/ZhuLinsen/daily_stock_analysis/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/ZhuLinsen/daily_stock_analysis/releases/tag/v1.0.0


