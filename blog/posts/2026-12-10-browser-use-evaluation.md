---
title: 基于真实系统的 Browser Use 评测实践
date: 2026-12-10
tags: ["agent", "evaluation", "browser"]
subtitle: 怎样把真实业务系统变成可以重复运行的浏览器评测环境？从场景选择、数据构造到独立验收。
---

## 为什么重新做一套 Browser Use 评测？

业务现有在用的 Browser Use 评测集（早期题集、旧题集）已逐渐饱和，前沿模型与主流 Agent Harness 的得分集中在高分段，难以继续有效区分模型代际差距与工程优化收益。在立项初期，我系统调研了业界常见的三类评测构建路径，发现它们均存在结构性短板：

| 构建路径 | 核心缺陷 | 对评测信号的影响 |
|-|-|-|
| **直接测线上真实环境** | 页面版本与数据实时漂移；并发写操作互相污染；账号权限与数据安全风险不可控。 | 实验不可复现，无法横向对比不同模型与不同时期的迭代版本。 |
| **基于 GitHub 开源项目复刻** | 知名开源仓库的前端代码、路由和交互路径多已进入前沿模型预训练语料；且业务逻辑复杂度远低于真实企业内部系统。 | 存在明显的**数据污染（Data Contamination）**，模型可凭借记忆猜中路径，高估真实泛化能力。 |
| **从零手工 Mock 站点** | 字段密度低、数据过于工整、缺少真实业务的长尾空态与异常边界。 | 极易触发前沿推理模型的**评测感知（Evaluation Awareness）**，模型察觉处于测试沙箱后会改变探索策略。 |

> **我的核心选择**：直接拉取公司内部真实业务系统的前后端仓库，裁剪线上强依赖并打包为**零外部依赖的单机离线容器**。这样既保证每次评测完全隔离、秒级可复现，又能完整保留真实企业系统的交互复杂度与边界噪音，从源头上同时规避数据污染与评测感知。

## 从真实操作记录中选择评测场景

我并没有按单个网址在线上的绝对点击占比硬挑系统（公开网页检索与通用文档会天然稀释垂直业务后台的占比），而是先对某应用线上真实 BU 会话 Trace 做**业务场景归类**——提炼出企业日常办公中最高频、链路最长的六类典型工作流场景，再为每一类场景筛选一套代码可拉取、前端交互足够复杂的内部真实系统作为评测载体：

<section class="scenario-grid" aria-label="六类业务场景示意图"><figure><img src="/art/posts/scene-0.svg" alt="数据分析界面示意图"><figcaption><strong>数据分析</strong>从看板追溯到数据集与计算字段。</figcaption></figure><figure><img src="/art/posts/scene-1.svg" alt="项目管理界面示意图"><figcaption><strong>项目管理</strong>核对迭代排期和跨任务依赖。</figcaption></figure><figure><img src="/art/posts/scene-2.svg" alt="广告投放界面示意图"><figcaption><strong>广告投放</strong>对比投放计划、预算和消耗明细。</figcaption></figure><figure><img src="/art/posts/scene-3.svg" alt="订单履约界面示意图"><figcaption><strong>订单履约</strong>沿订单追踪库存变动和售后状态。</figcaption></figure><figure><img src="/art/posts/scene-4.svg" alt="内容运营界面示意图"><figcaption><strong>内容运营</strong>筛选低互动作品，再核对评论。</figcaption></figure><figure><img src="/art/posts/scene-5.svg" alt="协同办公界面示意图"><figcaption><strong>协同办公</strong>把跨系统结果汇入表格与周报。</figcaption></figure></section>

<details class="scenario-table">
<summary>展开对照表，查看六类场景的具体操作</summary>

| 核心业务场景 | 选定的内部系统 | 典型业务形态与前端复杂度 |
|-|-|-|
| **协同办公与文档表格** | **办公系统（协作平台）** | 云文档、多维表格（Base）、甘特图排期、评论 @ 通知、知识库与视图分组，承担跨系统信息汇集中心。 |
| **广告投放与消耗复盘** | **广告平台** | 计划/创意管理、素材审核、ROI 统计、排期投放、钱包明细与操作日志。 |
| **电商经营与订单履约** | **电商平台商家后台** | 商品/SKU 上下架、库存核对、订单筛选、售后退款流转、批量备注与物流管理。 |
| **企业级 BI 数据分析** | **BI** | 数据集建模、计算字段与口径血缘、SQL 查询历史、看板图表与同环比分析。 |
| **产研项目管理与排期** | **项目管理系统** | 需求/缺陷生命周期、版本范围冻结、迭代结转、跨工作项关联与节点流转。 |
| **内容运营与互动管理** | **短视频平台创作者中心** | 作品发布状态、互动数据复盘、达人内容核验与官方号评论/结算管理。 |

</details>

### 把业务系统搬进离线容器

把复杂内部系统搬进离线容器，最容易出现的问题是“为了省事，在前端自己写假列表、假表单”或者“拿几年前的老旧私有化镜像凑数”。为此我制定了严格的环境搭建规范（`docs/env_sop.md`）：

1. **前端零重写 + 线上版本指纹对齐**：所有页面和控件必须由线上当前版本的真实前端构建产物渲染。侦察阶段先抓取线上 HTML、入口 JS/CSS 哈希与前端版本号作为基准指纹，离线交付时由独立核查 Agent 逐页比对，禁止自写业务页面。
2. **在后端边界做最小替换，状态全落 SQLite**：后端能跑真实代码就跑，重依赖的微服务在网关/BFF 层严格按 BAM/IDL 真实接口结构做最小 Mock；所有业务状态统一落本地 SQLite，实现秒级快照初始化、零串扰隔离以及事后确定性读库判分。
3. **彻底断网 + 共享域名精确分流**：内部多个系统共用同一批 CDN 与业务域名（甚至同前缀下存在不同版本的 SDK 与微前端子应用）。统一入口网关在启动时自动读取各站资产清单，按完整宿主+路径与请求来源（`Origin` / `Referer`）精确分流到本地静态镜像，并拦截所有外网请求；浏览器通过 `--host-resolver-rules` 将线上真实域名透明映射至本机，URL 与线上完全一致。

## 怎样构造接近真实分布的数据？

### 当每一条作品都有评论

空壳环境跑通后，我很快遇到数据真实度问题。早期脚本生成的业务数据过于“完美”，反而暴露了测试痕迹。以短视频平台创作者中心线上校准（`docs/realism_gap.md`）为例：

| 对比维度 | 线上真实样本 | 早期本地种子 |
|-|-|-|
| 评论与播放分布 | 有大量零评论和部分零播放的作品 | 模拟作品都有评论和播放 |
| 播放量中位数 | 大量长尾普通作品 | 首屏全为爆款 |
| **对评测任务的影响** | 真实运营需先过滤零评论/低效作品，再对重点作品回复与复盘。 | 每条作品都有多条评论，导致“跳过零评论作品”的真实分拣策略根本无法检验。 |

此外，我最初尝试用一份统一的虚构大公司设定（`world_bible.md`）套用所有系统，但实践一段时间后即发现硬将电商、BI 与研发项目塞进同一家公司反而显得生硬失真，随即废弃单一模板，转为**双轨造数 + 按业务线独立构建世界观**。

### 两种数据来源

| 造数轨道 | 适用系统 | 工程做法与质检标准 |
|-|-|-|
| **轨道一：真实数据脱敏沉淀** | 飞书文档/多维表格、看板、项目管理系统 工作项 | 直接采集线上真实结构样本，保留原表字段密度、长尾空值、嵌套格式与业务噪音；做合规脱敏（替换真实人名、项目名与敏感数值）后入库，验收结构保真度与零真实信息泄露。 |
| **轨道二：世界观驱动的跨站合成** | 电商平台 + 广告平台 + 短视频平台创作者中心 + 办公系统 等跨站场景 | 先定义独立虚拟世界（公司背景、组织架构、固定种子人员名册、商品/预算/工单账本），按**基础实体 → 业务流水 → 聚合报表 → 协作文档**四层模型批量生成，并强制执行**跨站自动对账**。 |

以跨四站的电商经营世界<strong>「黔山好物」</strong>为例，生成器通过统一世界种子构建多站数据并运行对账脚本，确保模型在四个系统间来回切换核对时，商品 SKU、视频素材、投放消耗、订单售后与运营周报的数值完全严丝合缝：

![基于真实系统的 Browser Use 评测实践 · 流程图 1](/art/posts/g12-1.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
flowchart TD
    W["统一世界种子：黔山好物旗舰店
固定组织名册 / SKU 目录 / 业务时间线"] --> DD["电商平台商家后台
商品 SKU / 库存预警 / 订单与售后单"]
    W --> QC["广告平台
推广计划 / 预算消耗 / 关联视频素材"]
    W --> DY["短视频平台创作者中心
短视频作品 / 播放与评论 / 达人合作"]
    W --> LO["办公系统
经营周报文档 / 达人结算与对账多维表"]
    DD <-->|"商品 ID / 成交 GMV / 退款率对账"| QC
    QC <-->|"素材 ID / 授权到期时间对账"| DY
    DD <-->|"售后与库存异常汇总"| LO
    QC <-->|"分日消耗与预算审批回填"| LO
```

</details>

除「黔山好物」外，Browser Use 还构建了面向内容日常的<strong>「小满烘焙」</strong>，以及面向产研协作与 BI 分析的<strong>「临海软件」「澄川科技」「澜舟科技」</strong>等企业仿真世界。

## 如何验证一道题能区分模型能力？

产题的核心目标不是堆砌全员零分的偏题怪题，而是实现**双向区分度**：既把头部前沿模型压在有效观测区间，又通过多档难度梯度与五维度题型约束，让中弱模型之间也能拉开清晰层次。

### 先用标准参考解和空跑检查题目

<strong>标准参考解（Golden Solution / Reference Solution / Oracle）</strong>是业界评测集工程中的通用概念（如 SWE-bench 中的 Gold Patch、OSWorld / Terminal-Bench 中的 Oracle Solution），指由出题方预先编写的确定性标准通关脚本（浏览器题为纯 UI 自动化操作脚本，编程题为标准修复补丁），用于在题目入库前反向验证评测集本身的质量：

<div class="acceptance"><div><b>标准参考解</b><strong>满分</strong>确认任务可完成，正确操作没有被误判。</div><div><b>不做任何操作</b><strong>零分</strong>确认初始数据不会直接满足验收条件。</div></div>

每道题入库前必须通过严格的准出闭环（`docs/task_sop.md`）：

- **纯 UI 标准参考解（Golden Solution）验真**：浏览器题配备纯 UI 确定性标准参考解，强制满足**标准参考解满分、空跑零分**；编程题配备 **C1 新种子隐藏流程 + C2 参考解与独立回归**双项校验。
- **假阴性与假阳性双过滤**：通过多模型试跑与逐题复核，持续排查环境抖动、判分过严导致的假阴性，并封堵未完成核心业务动作却碰巧过检的假阳性（Reward Hacking）漏洞。

### 从单站操作到跨系统协作

早期校准中，我发现**单一网站的操作空间对前沿模型已经偏简单**，仅靠单站题很难把顶尖模型的通过率压进目标区间。贴近真实企业工作流（极少局限在单个页面，而是在多个系统间切换上下文、核对口径、闭环交付，同时结合业务系统代码仓定位并修复线上风格缺陷），Browser Use 将三类核心工作流融为一体，共计 **128 道题、691 条自动检查点**：

- **单系统浏览器操作**：覆盖多类仿真业务系统的深度页面操作与状态流转；
- **跨系统浏览器协作**：包含**两站联动、三站联动和四站全链路联动**；
- **本地业务编程**：智能体在 Windows 沙箱内面对电商平台、广告平台的完整前后端业务代码仓，定位并修复真实线上风格的业务缺陷，自行启停服务并在页面/接口核验效果。

这轮评测使用 Codex 和另一套运行框架（下文以「框架 B」代称）。在 47 道跨系统题中，成绩最好的两组也只完成了 11 道。

![题集结构与实测区分度，54 道单系统题、47 道跨系统题和 27 道编程题](/art/posts/bu-structure.png)

题型与验收方式可以按下面的关系理解。

![基于真实系统的 Browser Use 评测实践 · 流程图 2](/art/posts/g12-2.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
flowchart TD
 A["同一套任务配置"] --> B["单站交互"]
 A --> C["跨站协作"]
 A --> D["业务编程"]
 B --> E["数据库终态检查"]
 C --> E
 D --> F["独立环境回放与回归"]
 E --> G["汇总程序化判分"]
 F --> G
```

</details>


## 从任务配置到独立判分

为了让同一套 题目能无缝对接不同 Harness（Codex Desktop、桌面应用等）并在云端规模化并发运行，我将每道题抽象为纯声明式配置（题面 + 环境镜像/世界种子 + 隐藏判分器 + Harness 配方），与底层集群调度彻底解耦：

![基于真实系统的 Browser Use 评测实践 · 流程图 3](/art/posts/g12-3.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
sequenceDiagram
    participant F as 评测平台 评测平台
    participant B as Broker / 调度器
    participant S as TCE / Windows 独立沙箱
    participant R as 只读取证中继 / TOS
    participant G as 离线程序化判分服务

    F->>B: 发起评测试次（声明式任务配置，零分钟上限）
    B->>S: 签发短期受限凭证，拉起隔离沙箱与站点容器/本地代码仓
    F->>S: 被测 Agent 执行任务（无判分代码 / 无主密钥）
    S->>R: 任务结束或超时：回收环境，上传终态 DB 快照 / 代码补丁与轨迹
    R->>G: 按标准输入契约移交只读取证包
    G->>G: 浏览题终态 DB 断言 / 编程题无网 amd64 回放
    G->>F: 回写完成率、检查点得分率、Trace 与归因元数据
```

</details>

### 隔离答题环境和判分服务

前沿长程 Agent 已经具备较强的自主环境探索与越权尝试能力，因此评测基建必须按<strong>“不信任被测模型”</strong>的原则构建隔离：

- **隐藏校验器（Hidden Verifiers）**：浏览器题终态判分脚本与编程题隐藏回放校验（C1 新种子隐藏流程 + C2 独立回归）全部部署在独立离线判分服务中，答题期间对运行沙箱完全不可见。
- **无主密钥判分与 凭据服务 托管**：所有密钥与凭证统一收口至 凭据服务，运行沙箱与判分容器不持有高权限主密钥，按最小权限签发短期会话票据。
- **全程零 LLM 主观判分**：浏览器题基于终态数据库程序断言，编程题采用无网 amd64 容器离线回放，保证结果完全确定、可复现。

从执行记录里可以看到，部分试次中，Agent 在业务操作之外还做了至少 10 次环境探查。右图统计的是达到这个阈值的试次数，每次试验只计一次。左图则记录单次工具调用的耗时中位数。

![工具调用耗时与非业务环境探查频次，按六个模型分别统计](/art/posts/bu-tools.png)

## 多 Agent 协作方式

需要提前说明的是：**这套多 Agent 协作分工并非固定教条，而是针对当前阶段各前沿模型能力非对称性的务实工程权衡**。随着模型能力持续演进，不仅模型与岗位的映射会变化，协作形态本身（如单 Agent、同构多 Agent 并发或其他拓扑）也会动态调整。

<table><thead><tr><th>模型</th><th>核心优势</th><th>规避边界</th><th>当前阶段岗位</th></tr></thead><tbody><tr><td><b>Gemini 4 Neon</b><blockquote><p>协调者</p></blockquote></td><td>发散思考与全局规划能力强；自然语言表达流畅，人机沟通体验好。</td><td>细节把控相对粗放；偏迎合用户，不适合承担严谨底层方案评审与细粒度执行。</td><td>主：<b>协调者</b><br>辅：文档编写者</td></tr><tr><td><b>Claude Opus 5.5</b><blockquote><p>设计者</p></blockquote></td><td>关键技术方案设计严谨；前端视觉与交互审美优势明显。</td><td>涉及模型相关工作会故意消极怠工，且经常被切断会话(<code>error_code:frontier_llm</code>)，评测场景极不稳定。<br>响应较慢、成本较高、难以 7×24 长周期常驻；文字输出容易过度展开细节。</td><td>主：<b>设计者</b><br>辅：前端开发者</td></tr><tr><td><b>GPT 6.2 Astra / Sol</b><blockquote><p>执行者</p></blockquote></td><td>执行力极强、严格遵循规范、推理快、性价比高、冗余 ToolCall 极少。</td><td>直接面向人类的自然语言对话与意图对齐摩擦成本高。<br>沟通成本太高，我听不懂他，他听不懂我。</td><td>主：<b>执行者</b><br>辅：校验者</td></tr></tbody></table>

![多 Agent 分工与任务流转：Gemini 4 Neon、Claude Opus 5.5 与 GPT 6.2 Worker](/art/posts/g12-4.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
flowchart LR
    H["项目负责人
目标定调 / 关键裁决"] <--> O["Gemini 4 Neon
总协调者 & 文档编写"]
    O <--> A["Claude Opus 5.5
关键架构设计 & 前端开发"]
    O -->|"A2A 下行转换
00_common + 任务 Brief 契约"| W1["GPT 6.2 Worker · Recon
只读侦察与指纹采集"]
    W1 -->|"结构化侦察报告"| W2["GPT 6.2 Worker · Builder
路径/端口/Worktree 隔离开发"]
    W2 -->|"代码与构建产物"| W3["GPT 6.2 Worker · Verifier
独立只读验收与客观证据"]
    W3 -->|"A2A 上行汇总
progress 回执与测试报告"| O
```

</details>

## 评测结果

并列第一的两个组合都完成了 **61 道题（47.7%）**。拆开看，Codex + GPT-6 Astra 多完成了两道浏览器任务，框架 B + GPT-6.2 Astra 则多完成了两道编程任务。

### 综合完成率

BU v1.1 共 128 道题，其中 54 道是单系统浏览器操作，47 道需要跨系统协作，另外 27 道是本地编程。每道题的业务检查点全部通过才算完成。综合完成率按已确认通过的题数除以 128 计算。

<div id="results"><a class="zoom" href="/art/posts/bu-ranking.png"><img src="/art/posts/bu-ranking.png" alt="12 组综合完成率，按浏览器与编程完成题数分段"></a></div>

<div class="bench"><div class="bench-key"><span>浏览器 · 101 题</span><span>编程 · 27 题</span></div>
<div class="bench-item"><span class="bench-rank">1</span><span>Codex + GPT-6 Astra</span><strong>47.7%</strong><div class="bench-track" role="img" aria-label="浏览器完成 44 题，编程完成 17 题"><i style="width:34.3750%"></i><i style="width:13.2812%"></i></div></div>
<div class="bench-item"><span class="bench-rank">1</span><span>框架 B + GPT-6.2 Astra</span><strong>47.7%</strong><div class="bench-track" role="img" aria-label="浏览器完成 42 题，编程完成 19 题"><i style="width:32.8125%"></i><i style="width:14.8438%"></i></div></div>
<div class="bench-item"><span class="bench-rank">3</span><span>Codex + Qwen 4 Max</span><strong>41.4%</strong><div class="bench-track" role="img" aria-label="浏览器完成 42 题，编程完成 11 题"><i style="width:32.8125%"></i><i style="width:8.5938%"></i></div></div>
<div class="bench-item"><span class="bench-rank">4</span><span>框架 B + GPT-6 Astra</span><strong>37.5%</strong><div class="bench-track" role="img" aria-label="浏览器完成 27 题，编程完成 21 题"><i style="width:21.0938%"></i><i style="width:16.4062%"></i></div></div>
<div class="bench-item"><span class="bench-rank">5</span><span>Codex + Kimi K3.1 Pro</span><strong>34.4%</strong><div class="bench-track" role="img" aria-label="浏览器完成 33 题，编程完成 11 题"><i style="width:25.7812%"></i><i style="width:8.5938%"></i></div></div>
<div class="bench-item"><span class="bench-rank">5</span><span>Codex + DeepSeek V4.1 Flash</span><strong>34.4%</strong><div class="bench-track" role="img" aria-label="浏览器完成 30 题，编程完成 14 题"><i style="width:23.4375%"></i><i style="width:10.9375%"></i></div></div>
<div class="bench-item"><span class="bench-rank">7</span><span>框架 B + Qwen 4 Max</span><strong>33.6%</strong><div class="bench-track" role="img" aria-label="浏览器完成 27 题，编程完成 16 题"><i style="width:21.0938%"></i><i style="width:12.5000%"></i></div></div>
<div class="bench-item"><span class="bench-rank">8</span><span>Codex + GPT-6.2 Astra</span><strong>32.0%</strong><div class="bench-track" role="img" aria-label="浏览器完成 26 题，编程完成 15 题"><i style="width:20.3125%"></i><i style="width:11.7188%"></i></div></div>
<div class="bench-item"><span class="bench-rank">9</span><span>Codex + 豆包 2.1 Lite</span><strong>29.7%</strong><div class="bench-track" role="img" aria-label="浏览器完成 21 题，编程完成 17 题"><i style="width:16.4062%"></i><i style="width:13.2812%"></i></div></div>
<div class="bench-item"><span class="bench-rank">10</span><span>框架 B + DeepSeek V4.1</span><strong>27.3%</strong><div class="bench-track" role="img" aria-label="浏览器完成 15 题，编程完成 20 题"><i style="width:11.7188%"></i><i style="width:15.6250%"></i></div></div>
<div class="bench-item"><span class="bench-rank">10</span><span>框架 B + 豆包 2.1 Lite</span><strong>27.3%</strong><div class="bench-track" role="img" aria-label="浏览器完成 19 题，编程完成 16 题"><i style="width:14.8438%"></i><i style="width:12.5000%"></i></div></div>
<div class="bench-item"><span class="bench-rank">12</span><span>框架 B + Kimi K3.1 Pro</span><strong>20.3%</strong><div class="bench-track" role="img" aria-label="浏览器完成 14 题，编程完成 12 题"><i style="width:10.9375%"></i><i style="width:9.3750%"></i></div></div>
</div>

### 分项成绩

| 排名 | 运行框架 + 底座模型 | 完成题数 | 浏览器 | 编程 | 浏览器超时率 |
|---:|---|---:|---:|---:|---:|
| 1 | Codex + GPT-6 Astra | 61/128 | 44 | 17 | 0.0% |
| 1 | 框架 B + GPT-6.2 Astra | 61/128 | 42 | 19 | 1.0% |
| 3 | Codex + Qwen 4 Max | 53/128 | 42 | 11 | 13.9% |
| 4 | 框架 B + GPT-6 Astra | 48/128 | 27 | 21 | 3.0% |
| 5 | Codex + Kimi K3.1 Pro | 44/128 | 33 | 11 | 5.0% |
| 5 | Codex + DeepSeek V4.1 Flash | 44/128 | 30 | 14 | 14.9% |
| 7 | 框架 B + Qwen 4 Max | 43/128 | 27 | 16 | 20.8% |
| 8 | Codex + GPT-6.2 Astra | 41/128 | 26 | 15 | 0.0% |
| 9 | Codex + 豆包 2.1 Lite | 38/128 | 21 | 17 | 46.5% |
| 10 | 框架 B + DeepSeek V4.1 | 35/128 | 15 | 20 | 33.7% |
| 10 | 框架 B + 豆包 2.1 Lite | 35/128 | 19 | 16 | 32.7% |
| 12 | 框架 B + Kimi K3.1 Pro | 26/128 | 14 | 12 | 35.6% |
