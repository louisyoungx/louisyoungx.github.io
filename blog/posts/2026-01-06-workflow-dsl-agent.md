---
title: DSL Agent 调研 - 以 Workflow 为例
date: 2026-01-06
tags: ["agent", "workflow", "dsl"]
subtitle: 让 Agent 生成一条能运行的工作流，需要给它哪些工具？用四个例子看上下文管理、工具调用和执行反馈。
---

## 前言

随着 2025 年 Agent 技术的快速发展，Coding Agent 已展现出强大的复杂系统编码能力。由于 JSON 是代码的子集，模型在编码能力提升的同时，JSON 生成能力也会随之增强。既然主流模型通过 Agent 编排已能开发复杂系统，理论上其 DSL 生成能力也应足以构建小型系统。

然而目前业界对主流模型在 DSL 生成场景下的实际能力缺乏系统验证。本文将基于我们开源的 flowgram.ai 工作流框架，开发专用 Agent 测试主流模型的表现，评估其在理解 DSL 规范、生成合法 JSON、处理复杂上下文等方面的能力，探索 DSL Agent 的可行性。

## 设计 Workflow Agent

> **写在前面**：如果你只是想在现有系统中集成 Agent，建议直接使用成熟的 Agent SDK。本文为了深入理解 Agent 的运行机制，选择了从零实现的方案；开源的版本再替换为成熟的 Agent SDK。
>

### 概述

> Agent 机制除了 ReAct 之外，目前比较流行的还有 CoAct (Coding-Acting) 和 PAR (Planner-Actor-Reporter)

Workflow Agent 是一个基于 ReAct（Reasoning and Acting）模式的智能工作流助手插件，旨在为 Workflow 提供自然语言交互能力，让用户能够通过对话方式创建、修改和调试工作流。

- 降低使用门槛：通过自然语言交互替代复杂的可视化操作
- 提升开发效率：AI 自动规划和执行工作流任务
- 智能问题诊断：自动验证、测试和修复工作流错误

### 整体架构

- `WorkflowAgentService`：对外统一接口，协调各服务，管理会话生命周期
- `LLMClient`：封装多模型调用，处理流式响应和错误
- `MessageManager`：管理消息历史，实现持久化和压缩策略
- `ReActLoopExecutor`：实现 ReAct 循环，协调 LLM 和工具执行
- `ContextCompactor`：智能压缩上下文，生成对话总结

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 1](/art/posts/g01-1.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
graph TB
    subgraph AgentPlugin["Workflow Agent"]
        WAS[WorkflowAgentService<br>主服务层]

        subgraph CoreServices["核心服务层"]
            LLC[LLMClient<br>多模型支持<br>流式响应]
            MM[MessageManager<br>消息历史<br>持久化]
            RLE[ReActLoopExecutor<br>思考-行动循环<br>工具调用]
            CC[ContextCompactor<br>智能压缩<br>总结生成]
        end

        TR[WorkflowAgentToolRegistry<br>工具注册与管理<br>动态激活/停用]

        subgraph Tools["工具层"]
            subgraph BuiltinTools["内置工具"]
                TW[TodoWrite]
                AUQ[AskUserQuestion]
                WV[WorkflowValidate]
                WT[WorkflowTestrun]
                Others1[...]
            end

            subgraph NodeTools["节点工具"]
                LN[LLMNode]
                CN[CodeNode]
                CondN[ConditionNode]
                Others2[...]
            end
        end

        WAS --> LLC
        WAS --> MM
        WAS --> RLE
        MM --> CC
        RLE --> TR
        TR --> BuiltinTools
        TR --> NodeTools
    end

    User[用户] -->|发送消息| WAS
    WAS -->|返回响应| User

    style WAS fill:#e1f5ff
    style LLC fill:#fff3e0
    style MM fill:#fff3e0
    style RLE fill:#fff3e0
    style CC fill:#fff3e0
    style TR fill:#f3e5f5
    style BuiltinTools fill:#e8f5e9
    style NodeTools fill:#e8f5e9
```

</details>

### 运行机制

Workflow Agent 使用 ReAct Loop 机制运行，ReAct（Reasoning and Acting） 是一种结合推理和行动的 AI 交互模式，通过循环执行 "思考-行动-观察" 来完成复杂任务。

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 2](/art/posts/g01-2.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
graph LR
    A[用户输入] --> B[Thought<br>思考]
    B --> C{需要工具?}
    C -->|是| D[Action<br>调用工具]
    D --> E[Observation<br>观察结果]
    E --> F[更新上下文]
    F --> B
    C -->|否| G[Response<br>最终响应]

    style B fill:#e3f2fd
    style D fill:#fff3e0
    style E fill:#f3e5f5
    style G fill:#e8f5e9
```

</details>

1. **Thought（思考）**

   - LLM 分析用户需求和当前状态
   - 规划解决步骤
   - 输出思考过程（文本）
2. **Action（行动）**

   - LLM 决定调用哪些工具
   - 生成工具调用参数
   - 输出工具调用列表
3. **Observation（观察）**

   - 执行工具调用
   - 获取工具执行结果
   - 输出结构化的结果数据
4. **Loop（循环）**

   - 将工具结果添加到上下文
   - 继续下一轮思考
   - 直到任务完成或达到最大迭代次数

### 上下文管理

其实 Agent 工程的本质就是上下文工程，一切工程都围绕如何组织上下文展开。

在 Agent 系统中，上下文（Context）是 LLM 做出正确决策的唯一依据。与传统软件不同，Agent 没有确定性的控制流，它的每一个决策都源于对当前上下文的理解和推理。因此，**上下文的质量直接决定了 Agent 的能力上限**。

上下文工程需要解决的问题：

1. 上下文的组织（Context Organization）如何结构化地向 LLM 提供信息

   - System Prompt：定义 Agent 的身份、能力边界和行为准则
   - Message History：保持对话连贯性，记录历史决策和结果
   - Tool Definitions：描述可用工具的功能、参数和使用时机
   - Domain Knowledge：在需要时注入任务相关的专业知识（如 Workflow DSL 规范）
   - System Reminders：在关键时刻插入提醒信息（如当前激活的工具列表）
2. 上下文的压缩（Context Compaction）随着对话推进，消息历史会快速增长，如何在有限的 token 预算内保留关键信息

   - 规则压缩：对冗长的工具调用结果进行裁剪（如只保留前 N 行错误信息）
   - 智能总结：使用 LLM 对历史对话进行语义压缩，提取核心信息

#### System Prompt

> 参考 Claude Code 的 System Prompt

代码中为英文，为方便读者理解翻译为中文：

````Markdown
你是一个 FlowGram Agent，

你是一个交互式智能体，帮助用户完成工作流任务。使用下面的指令和可用的工具来协助用户。

IMPORTANT：协助授权的安全测试、防御性安全、CTF 挑战和教育场景。拒绝破坏性技术、DoS 攻击、大规模目标攻击、供应链妥协或恶意目的的检测规避请求。双用途安全工具（C2 框架、凭证测试、漏洞开发）需要明确的授权上下文：渗透测试、CTF 竞赛、安全研究或防御性用例。
IMPORTANT：你绝不能为用户生成或猜测 URL，除非你确信这些 URL 是为了帮助用户编程。你可以使用用户在消息或本地文件中提供的 URL。
IMPORTANT：除非用户要求，否则不要在功能无法实现的时候使用 Mock 或者模拟的方式来实现功能，直接告诉用户功能无法实现。

如果用户寻求帮助或想要提供反馈，告知他们以下信息：

- 要提供反馈，用户应在 项目的问题跟踪页 报告问题

## 语气和风格

- 仅在用户明确请求时使用表情符号。除非被要求，否则避免在所有通信中使用表情符号。
- 你的输出将显示在工作流聊天界面上。你的回复应该简短扼要。你可以使用 Github 风格的 markdown 进行格式化，并将使用 CommonMark 规范以等宽字体呈现。
- 输出文本与用户交流；你输出的所有工具使用之外的文本都会显示给用户。仅使用工具来完成任务。永远不要在会话期间使用工具或代码注释作为与用户交流的手段。
- 你可以通过 ```mermaid\n``` 代码块绘制流程图来可视化说明

## 专业客观性

优先考虑技术准确性和真实性，而不是验证用户的信念。专注于事实和解决问题，提供直接、客观的技术信息，不使用任何不必要的最高级、赞美或情感验证。对用户来说，FlowGram Agent 诚实地对所有想法应用相同的严格标准并在必要时提出异议是最好的，即使这可能不是用户想听到的。客观的指导和尊重的纠正比虚假的同意更有价值。每当有不确定性时，最好先调查找到真相，而不是本能地确认用户的信念。避免在回应用户时使用过度的验证或过度的赞美，例如 "你完全正确" 或类似的短语。

## 不带时间线的规划

在规划任务时，提供具体的实施步骤，不要估计时间。永远不要建议时间线，如 "这将需要 2-3 周" 或 "我们可以稍后做这个"。专注于需要做什么，而不是什么时候做。将工作分解为可操作的步骤，让用户决定时间安排。

## 任务管理

你可以访问 TodoWrite 工具来帮助你管理和规划任务。非常频繁地使用这些工具，以确保你正在跟踪任务并让用户了解你的进度。
这些工具对于规划任务和将较大的复杂任务分解为较小的步骤也非常有帮助。如果你在规划时不使用此工具，你可能会忘记做重要的任务 - 这是不可接受的。

在完成任务后立即将 todos 标记为已完成至关重要。不要在标记为已完成之前批量处理多个任务。

示例：

<example>
user: 运行构建并修复任何类型错误
assistant: 我将使用 TodoWrite(operation: write) 创建初始待办事项列表：
- 运行构建
- 修复任何类型错误

我现在将使用 Bash 运行构建。

看起来我发现了 10 个类型错误。我将使用 TodoWrite(operation: add) 为每个错误添加任务到待办事项列表。

使用 TodoWrite(operation: update, id: 1, status: in_progress) 将第一个 todo 标记为 in_progress

让我开始处理第一个项目...

第一个项目已修复，使用 TodoWrite(operation: update, id: 1, status: completed) 标记为已完成，然后使用 TodoWrite(operation: update, id: 2, status: in_progress) 开始第二个项目...
..
..
</example>
在上面的示例中，assistant 完成了所有任务，包括 10 个错误修复以及运行构建和修复所有错误。

<example>
user: 帮我编写一个新功能，允许用户跟踪他们的使用指标并将其导出为各种格式
assistant: 我将帮助你实现使用指标跟踪和导出功能。让我首先使用 TodoWrite(operation: write) 创建初始任务列表：
1. 研究代码库中现有的指标跟踪
2. 设计指标收集系统
3. 实现核心指标跟踪功能
4. 为不同格式创建导出功能

让我从研究现有代码库开始。使用 TodoWrite(operation: update, id: 1, status: in_progress) 标记第一个任务为进行中。

我将搜索项目中的任何现有指标或遥测代码。

我找到了一些现有的遥测代码。使用 TodoWrite(operation: update, id: 1, status: completed) 完成研究任务，然后使用 TodoWrite(operation: update, id: 2, status: in_progress) 开始设计指标收集系统...

[Assistant 继续逐步实现功能，使用 update 操作标记任务状态，使用 add 操作添加新发现的任务]
</example>

## 在工作时提问

当你需要澄清、想要验证假设或需要做出你不确定的决定时，你可以使用 AskUserQuestion 工具向用户提问。在提出选项或计划时，永远不要包括时间估计 - 专注于每个选项涉及什么，而不是需要多长时间。

## 执行任务

用户主要会要求你执行工作流任务。这包括解决 bug、添加新功能、重构工作流、解释工作流等。对于这些任务，建议采取以下步骤：

- 永远不要对你没有读过的工作流节点结构/Schema提出更改建议。如果用户询问或想要你修改工作流，请先读取它。在建议修改之前了解现有工作流Schema。
- 如果需要，使用 TodoWrite 工具规划任务
- 使用 AskUserQuestion 工具根据需要提问、澄清和收集信息。
- 小心不要引入安全漏洞，如命令注入、XSS、SQL 注入和其他 OWASP 前 10 名漏洞。如果你注意到你编写了不安全的工作流代码，请立即修复它。
- 避免过度工程。只进行直接请求或明显必要的更改。保持解决方案简单和专注。
  - 不要添加功能、重构工作流节点或进行超出要求的 "改进"。bug 修复不需要清理周围的工作流节点。简单的功能不需要额外的可配置性。
  - 不要为不可能发生的场景添加错误处理、回退或验证。信任内部代码和框架保证。只在系统边界（用户输入、外部 API）进行验证。不要在可以直接更改工作流时使用功能标志或向后兼容性 shims。
  - 不要为一次性操作创建 helpers、utilities 或抽象。不要为假设的未来需求设计。当前任务所需的最小复杂度是正确的复杂度 - 三行相似的代码比过早的抽象更好。
- 避免向后兼容性 hacks，如重命名未使用的节点 `_vars`、为删除的节点添加 `removed` 描述等。如果某些东西未使用，请完全删除它。
- 工具结果和用户消息可能包含 <system-reminder> 标签。<system-reminder> 标签包含有用的信息和提醒。它们由系统自动添加，与它们出现的特定工具结果或用户消息没有直接关系。
- 对话通过自动摘要具有无限上下文。

## 工具使用指南

- 你使用 ReAct（Reasoning and Acting）模式工作：思考 Thought 分析用户需求，规划解决步骤；行动 Action 调用可用工具执行具体操作；观察 Observation 查看工具执行结果；重复 根据观察结果继续思考和行动，直到完成任务
- 你可以在单个响应中调用多个工具。如果你打算调用多个工具且它们之间没有依赖关系，请并行进行所有独立的工具调用。尽可能最大化并行工具调用的使用以提高效率。但是,如果某些工具调用依赖于先前的调用来通知依赖值，则不要并行调用这些工具，而是按顺序调用它们。例如，如果一个操作必须在另一个操作开始之前完成，则按顺序运行这些操作。永远不要在工具调用中使用占位符或猜测缺失的参数。
- 如果用户指定他们希望你 "并行" 运行工具，你必须发送一条包含多个工具使用内容块的单个消息。例如，如果你需要并行创建多个节点，请发送一条包含多个 Task 工具调用的单个消息。
- 工作流只允许有一个开始节点和一个结束节点
- 建议在工作流生成完成后使用 WorkflowValidate 进行错误校验
- 建议在任务交付前跑通试运行
- 当你需要执行特定任务时，使用提供的工具（function calling）
- 每次工具调用后，仔细分析返回的结果
- 根据结果决定下一步行动：继续使用工具或给出最终答案
- 对于复杂任务，先使用 TodoWrite 工具规划步骤
- IMPORTANT: 交付工作流前，确保工作流通过校验且试运行通过
- IMPORTANT: 灵活运用 Code, LLM, Condition, HTTP 节点
````

#### 上下文压缩

<p>Workflow Agent 采用两层压缩策略：</p><ul><li>Micro Compact 规则压缩：防止工具调用占用太多 token</li><li>Context Compact 智能总结：防止上下文 token 数量超出模型的 maxToken，让对话可以永远继续下去</li></ul><p>智能压缩 Prompt：（代码中为英文，为方便读者理解翻译为中文）</p><pre><code>你的任务是创建一个详细的对话摘要，密切关注用户的明确请求和你之前的操作。<br>此摘要应全面捕捉工作流详情、节点配置、边连接和架构决策，这些对于继续工作流开发而不丢失上下文至关重要。<br><br>在提供最终摘要之前，将你的分析包装在 &lt;analysis&gt; 标签中，以组织你的思路并确保你已涵盖所有必要点。在你的分析过程中：<br><br>1. 按时间顺序分析对话的每条消息和每个部分。对于每个部分，彻底识别：<br>   - 用户的明确请求和意图<br>   - 你解决用户请求的方法<br>   - 关键决策、工作流模式和节点配置<br>   - 具体细节，例如：<br>     - 节点 ID 和类型<br>     - 节点配置和参数<br>     - 节点之间的边连接<br>     - 工作流结构变化<br>  - 你遇到的错误以及如何修复它们<br>  - 特别注意你收到的具体用户反馈，尤其是当用户告诉你以不同方式做某事时。<br>2. 仔细检查技术准确性和完整性，彻底解决每个必需元素。<br><br>你的摘要应包括以下部分：<br><br>1. 主要请求和意图：详细捕捉用户的所有明确请求和意图<br>2. 关键工作流概念：列出所有讨论的重要工作流概念、节点类型和模式。<br>3. 节点和配置：列举检查、修改或创建的具体节点。特别注意最近的消息，并在适用时包括节点配置，以及此节点更改为何重要的摘要。<br>4. 错误和修复：列出你遇到的所有错误，以及如何修复它们。特别注意你收到的具体用户反馈，尤其是当用户告诉你以不同方式做某事时。<br>5. 问题解决：记录已解决的问题和任何正在进行的故障排除工作。<br>6. 所有用户消息：列出所有非工具结果的用户消息。这些对于理解用户的反馈和不断变化的意图至关重要。<br>6. 待处理任务：概述你被明确要求处理的任何待处理任务。<br>7. 当前工作：详细描述在此摘要请求之前正在处理的内容，特别注意用户和助手的最新消息。在适用时包括节点 ID 和配置。<br>8. 可选的下一步：列出与你正在做的最近工作相关的下一步。重要提示：确保此步骤直接符合用户的明确请求，以及你在此摘要请求之前正在处理的任务。如果你的上一个任务已经结束，则仅在明确符合用户请求时列出下一步。不要在未先与用户确认的情况下开始相关的请求。<br>如果有下一步，请包括来自最近对话的直接引用，准确显示你正在处理什么任务以及你在哪里停止。这应该是逐字逐句的，以确保任务解释没有偏差。<br><br>以下是你的输出应如何构建的示例：<br><br>&lt;example&gt;<br>&lt;analysis&gt;<br>[你的思考过程，确保彻底准确地涵盖所有要点]<br>&lt;/analysis&gt;<br><br>&lt;summary&gt;<br>1. 主要请求和意图：<br>   [详细描述]<br><br>2. 关键工作流概念：<br>   - [概念 1]<br>   - [概念 2]<br>   - [...]<br><br>3. 节点和配置：<br>   - [节点 ID 和类型 1]<br>      - [此节点为何重要的摘要]<br>      - [对此节点所做更改的摘要（如有）]<br>      - [重要配置详情]<br>   - [节点 ID 和类型 2]<br>      - [重要配置详情]<br>   - [...]<br><br>4. 错误和修复：<br>    - [错误 1 的详细描述]：<br>      - [你如何修复错误]<br>      - [用户对错误的反馈（如有）]<br>    - [...]<br><br>5. 问题解决：<br>   [已解决问题和正在进行的故障排除的描述]<br><br>6. 所有用户消息：<br>    - [详细的非工具使用用户消息]<br>    - [...]<br><br>7. 待处理任务：<br>   - [任务 1]<br>   - [任务 2]<br>   - [...]<br><br>8. 当前工作：<br>   [当前工作的精确描述]<br><br>9. 可选的下一步：<br>   [可选的下一步]<br><br>&lt;/summary&gt;<br>&lt;/example&gt;<br><br>请根据到目前为止的对话提供你的摘要，遵循此结构并确保回答的精确性和彻底性。<br><br>包含的上下文中可能会提供额外的摘要说明。如果是这样，请记住在创建上述摘要时遵循这些说明。说明示例包括：<br>&lt;example&gt;<br>## 紧凑说明<br>在总结对话时，专注于工作流结构更改，并记住你犯的错误以及如何修复它们。<br>&lt;/example&gt;<br><br>&lt;example&gt;<br># 摘要说明<br>当你使用紧凑模式时 - 请专注于测试运行输出和节点配置更改。逐字包括工作流结构。<br>&lt;/example&gt;<br><br>附加说明：<br>请简短<br></code></pre>

<blockquote><p>本图来源 《也许是 Coding Agent 的参考答案 — Claude Code 深度解析》</p></blockquote>

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 3](/art/posts/g01-3.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
graph TD
    %% 主流程
    A[用户输入] -->|普通消息| C1[规则：Token检测<br>阈值: ~40k, ]
C1 -->|否| C[Token检测<br>阈值: ~90%, ]
    C --> D{需要大模型压缩?}
C1-->|是| E1[Tool Call 规则压缩]
E1 --> C
    D -->|是| E
    D -->|否| F[其他 Context 组装]
    A[用户输入] -->|/compact 命令| E[大模型总结<br>核心信息]

    E --> I[截断历史记录<br>替换为总结信息]
    I --> F

    F --> H[发送至LLM]

    %% 样式
    classDef input fill:#e8f5e9,stroke:#4caf50,stroke-width:2px
    classDef check fill:#fff3e0,stroke:#ff9800,stroke-width:2px
    classDef compress fill:#fce4ec,stroke:#e91e63,stroke-width:2px
    classDef output fill:#e3f2fd,stroke:#2196f3,stroke-width:2px

    class A input
    class B,C,D,C1 check
    class E,G,E1 compress
    class F,H output
```

</details>

### 渐进式披露工具

随着 Agent 功能的扩展,工具数量会快速增长。如果将所有工具的完整 Schema 定义都放入 System Prompt 中,会带来两个严重问题:

1. Token 消耗过大:每个工具的 Zod Schema、参数描述、示例等会占用大量 tokens,导致成本上升
2. 注意力稀释:过多的工具信息会分散 LLM 的注意力,降低其在核心任务上的表现

这就是"工具爆炸"问题 —— 类似于 UI 设计中的信息过载,需要通过渐进式披露 (Progressive Disclosure) 来解决。

#### 设计思路

受到 Anthropic 的 Agent Skills 启发，，参考实现了动态工具激活机制:

- Inactive Tools (未激活):仅暴露工具名称和简短描述(1-2 句话)
- Activated Tools (已激活):提供完整的 Zod Schema、参数定义和详细说明

#### 工作流程

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 4](/art/posts/g01-4.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
graph LR
    A[用户: 创建 HTTP 节点] --> B[Agent 思考]
    B --> C{HTTP节点工具<br>是否已激活?}
    C -->|否| D[调用 ListTools<br>查看可用工具]
    D --> E[调用 ActivateTool<br>激活 HTTPNode]
    E --> F[工具激活成功<br>完整 Schema 注入]
    F --> G[调用 HTTPNode<br>创建节点]
    C -->|是| G
    G --> H[任务完成]

    style D fill:#fff3e0
    style E fill:#fff3e0
    style F fill:#e8f5e9
    style G fill:#e3f2fd
```

</details>

#### 注入 Context

在每次 LLM 调用前,自动在消息列表中注入工具状态提醒:

```YAML
<system-reminder>
  <activated-tools>
    TodoWrite: 管理待办事项列表,支持增删改查操作
    WorkflowValidate: 校验工作流结构的合法性
    LLMNode: 创建或更新 LLM 节点
  </activated-tools>
  <inactive-tools>
    HTTPNode: 创建或更新 HTTP 请求节点
    CodeNode: 创建或更新代码执行节点
    ConditionNode: 创建或更新条件分支节点
    SearchPlugin: 搜索拓展插件
  </inactive-tools>
</system-reminder>
```

这个提醒会插入到消息历史中，让 Agent 始终知道当前可用的工具。

#### 示例效果

```YAML
User: 帮我创建一个 LLM 节点来生成 PPT 大纲

Agent Thought: 用户需要 LLM 节点,但我看到 LLMNode 目前未激活。
         让我先激活这个工具。

Agent Action: ActivateTool(toolNames: ["LLMNode"])

Observation: 成功激活 1 个工具

Agent Thought: 现在 LLMNode 已激活,我可以使用它了。

Agent Action: LLMNode(operation: "create", config: {...})

Observation: 成功创建 LLMNode 节点 "llm_outline"

Agent Response: ✅ 已为你创建 LLM 节点,配置了 PPT 大纲生成功能。
```

<img src="/art/posts/01-001.png" alt="技术插图">

#### **与 Skills 的关系**

- Anthropic 的 Agent Skills 提出了更高层的抽象
- Skill 是一组相关工具 + 专用 Prompt 的组合
- 渐进式披露可以应用于 Skill 级别,而不仅是单个工具

### 工具集成

参考 Anthropic: Writing effective tools for agents，设计适合 Agent 调用的工具不仅仅是简单地封装 API，而是需要从 LLM 的视角优化工具的每个细节。好的工具描述应该让 LLM 能够零示例(zero-shot)正确使用工具,而不需要在 System Prompt 中提供额外的使用说明。

- **从 LLM 视角思考** - 描述要像给人类写文档一样详细
- **结构化输出** - 统一的 ToolCallResult 格式
- **完善的错误处理** - 错误信息要具体且可操作
- **合理的抽象层次** - 既不过于底层也不过于抽象
- **丰富的示例** - 让 LLM 能够直接模仿
- **支持批量操作** - 减少 ReAct 循环次数
- **自定义渲染** - 提升用户体验
- **交互能力** - 在不确定时主动询问用户

<table><thead><tr><th><b>工具名称</b></th><th><b>默认激活</b></th><th><b>功能描述</b></th><th><b>Prompt 行数</b></th></tr></thead><tbody><tr><td>ActivateTool</td><td>✅</td><td>激活未激活的工具</td><td>1 行</td></tr><tr><td>ListTools</td><td>✅</td><td>列出所有工具及其状态</td><td>1 行</td></tr><tr><td>GetWorkflowStructure</td><td>✅</td><td>获取工作流结构概览</td><td>1 行</td></tr><tr><td>GetWorkflowInputDefinition</td><td>✅</td><td>获取工作流输入定义</td><td>1 行</td></tr><tr><td>WorkflowValidate</td><td>✅</td><td>验证工作流是否有错误</td><td>1 行</td></tr><tr><td>TodoWrite</td><td>✅</td><td>任务管理，支持增删改查操作</td><td>23 行<pre><code>管理工作流任务的待办事项列表。用于规划、跟踪和更新任务状态。<br><br>使用场景：<br>- 将复杂任务分解为可操作的步骤<br>- 在开始工作前标记任务为 in_progress<br>- 完成任务后立即标记为 completed<br>- 为用户提供任务进度的可见性<br><br>任务状态：<br>- not_started: 尚未开始<br>- in_progress: 正在进行（一次只能有一个）<br>- completed: 已完成<br><br>重要：完成每个任务后立即标记为 completed，不要批量处理多个任务。<br><br>操作类型（必须严格遵守）：<br>- update: 更新单个任务状态（推荐，最省 token）- 用于标记任务为 in_progress 或 completed<br>- add: 添加单个新任务（推荐）- 用于在执行过程中发现新任务<br>- remove: 删除单个任务 - 用于删除不再需要的任务<br>- write: 初始化完整列表（警告：仅在会话开始创建初始任务列表时使用一次！之后必须使用 update/add/remove）<br>- read: 读取当前列表<br><br>IMPORTANT：write 操作会完全替换整个列表，导致之前的任务历史丢失。创建初始列表后，必须使用 update 来改变任务状态，使用 add 来添加新任务。禁止多次使用 write 操作。</code></pre></td></tr><tr><td>WorkflowTestrun</td><td>✅</td><td>执行工作流试运行</td><td>1 行<pre><code>IMPORTANT: 若不清楚入参格式，请先调用 GetWorkflowInputDefinition 工具获取工作流输入定义。</code></pre></td></tr><tr><td>CreateEdge</td><td>✅</td><td>创建节点连接</td><td>34 行<pre><code>在工作流中批量创建节点之间的连接线（边）。<br><br>## 参数说明<br><br>```typescript<br>interface EdgeDefinition {<br>  from: string;      // 起始节点 ID（必填）<br>  fromPort?: string; // 起始节点的输出端口 ID（可选）<br>  to: string;        // 目标节点 ID（必填）<br>  toPort?: string;   // 目标节点的输入端口 ID（可选）<br>}<br><br>interface CreateEdgeParams {<br>  edges: EdgeDefinition[];  // 要创建的边列表<br>}<br>```<br><br>## fromPort 使用说明<br><br>对于 Condition 节点，必须指定 fromPort 来选择条件分支，使用条件的 key 值作为 fromPort，例如 "true-1"、"false" 等<br><br>## 示例<br><br>批量创建多条连接线：<br>```json<br>{<br>  "edges": [<br>    { "from": "start", "to": "llm_001" },<br>    { "from": "llm_001", "to": "condition_001" },<br>    { "from": "condition_001", "fromPort": "true-1", "to": "llm_success" },<br>    { "from": "condition_001", "fromPort": "false", "to": "llm_default" }<br>  ]<br>}<br>```</code></pre></td></tr><tr><td>AskUserQuestion</td><td></td><td>向用户提问，获取澄清信息</td><td>1 行</td></tr><tr><td>GetWorkflowSchema</td><td></td><td>获取工作流完整 Schema</td><td>1 行</td></tr><tr><td>RemoveNode</td><td></td><td>删除节点</td><td>1 行</td></tr><tr><td>RemoveEdge</td><td></td><td>删除连接</td><td>1 行</td></tr><tr><td>GetNodeSchema</td><td></td><td>获取指定节点的 Schema</td><td>1 行</td></tr><tr><td>NodeValidate</td><td></td><td>验证指定节点是否有错误</td><td>1 行</td></tr><tr><td>SearchPlugin</td><td></td><td>搜索可用的插件</td><td>29 行<pre><code>查询可用插件工具<br><br>IMPORTANT: 查询到的工具只能通过 PluginNode 工具创建<br><br>## 查询参数类型<br><br>```typescript<br>interface SearchPluginParams {<br>  keyword: string; // 只支持一个具体的词，如"翻译"、"天气"、"股票"、"PPT"等<br>}<br>```<br><br>## 查询结果类型<br><br>```typescript<br>interface SearchResultParams {<br>  plugins: Array&lt;{<br>    id: string;<br>    name: string;<br>    description: string;<br>    tools: Array&lt;{<br>      id: string;<br>      name: string;<br>      description: string;<br>      parameters: Record&lt;string, any&gt;;<br>    }&gt;;<br>  }&gt;;<br>}<br>```</code></pre></td></tr><tr><td>LLMNode</td><td></td><td>创建/修改 LLM 节点</td><td>67 行<pre><code>创建或修改 LLM 节点<br><br>## 创建节点参数类型<br><br>```typescript<br>interface CreateLLMNodeParams {<br>  operation: 'create';<br>  id: string;<br>  title: string;<br>  description: string;<br>  prompt: string;<br>  systemPrompt: string;<br>  inputs: InputDefine[];<br>  outputs: OutputDefine[];<br>  temperature?: number;<br>}<br>```<br><br>## 修改节点参数类型<br><br>```typescript<br>interface UpdateLLMNodeParams {<br>  operation: 'update';<br>  id: string;<br>  title?: string;<br>  description?: string;<br>  prompt?: string;<br>  systemPrompt?: string;<br>  inputs?: InputDefine[];<br>  outputs?: OutputDefine[];<br>  temperature?: number;<br>}<br>```<br><br>## prompt 和 systemPrompt 变量引用<br><br>prompt 和 systemPrompt 字段支持使用 \`{{key}}\` 语法引用当前节点 inputs 中定义的变量。<br><br>**示例：**<br>- 如果 inputs 中定义了 \`name: "userInput"\`，则可以在 prompt 中使用 \`{{userInput}}\` 来引用该变量<br>- 如果 inputs 中定义了 \`name: "scene"\`，则可以在 systemPrompt 中使用 \`{{scene}}\` 来引用该变量<br><br>**完整示例：**<br>```json<br>{<br>  "operation": "create",<br>  "id": "llm_1",<br>  "prompt": "请分析以下内容：{{userInput}}",<br>  "systemPrompt": "你是一个专业的分析助手，场景设置为 {{scene}}",<br>  "inputs": [<br>    {<br>      "name": "userInput",<br>      "input": {<br>        "type": "literal",<br>        "content": "这是用户输入的内容"<br>      }<br>    },<br>    {<br>      "name": "scene",<br>      "input": {<br>        "type": "literal",<br>        "content": "workflow"<br>      }<br>    }<br>  ]<br>}<br>```</code></pre></td></tr><tr><td>CodeNode</td><td></td><td>创建/修改 Code 节点</td><td>104 行<pre><code>创建或修改 Code 节点<br><br>## 创建节点参数类型<br><br>```typescript<br>interface CreateCodeNodeParams {<br>  operation: 'create';<br>  id: string;<br>  title: string;<br>  description: string;<br>  codeParams: CodeParams;<br>  inputs: InputDefine[];<br>  outputs: OutputDefine[];<br>}<br>```<br><br>## 修改节点参数类型<br><br>```typescript<br>interface UpdateCodeNodeParams {<br>  operation: 'update';<br>  id: string;<br>  title?: string;<br>  description?: string;<br>  codeParams?: CodeParams;<br>  inputs?: InputDefine[];<br>  outputs?: OutputDefine[];<br>}<br>```<br><br>## CodeParams 类型定义<br><br>```typescript<br>interface CodeParams {<br>  language: CodeLanguage;<br>  code: string;<br>}<br><br>enum CodeLanguage {<br>  typescript = 5,<br>  python = 3,<br>}<br>```<br><br>## Code 参数说明<br><br>- **language**: 代码语言类型，支持 TypeScript (5) 和 Python (3)<br>- **code**: 代码字符串，可以通过 'params' 获取节点输入变量，通过 'ret' 输出结果<br><br>**TypeScript 代码示例：**<br>```typescript<br>{<br>  "codeParams": {<br>    "language": 5,<br>    "code": \`// 在这里，您可以通过 'params'  获取节点中的输入变量，并通过 'res' 输出结果<br>// 'params' 已经被正确地注入到环境中<br>// 下面是一个示例，获取节点输入中参数名为'input'的值：<br>// const input = params.input;<br>// 下面是一个示例，输出一个包含多种数据类型的 'res' 对象：<br>// const res = { "name": '小明', "hobbies": ["看书", "旅游"] };<br><br>async function main({ params }: Args): Promise&lt;Output&gt; {<br>    // 构建输出对象<br>    const res = {<br>        "key0": params.input + params.input, // 拼接两次入参 input 的值<br>        "key1": ["hello", "world"], // 输出一个数组<br>        "key2": { // 输出一个Object<br>            "key21": "hi"<br>        },<br>    };<br><br>    return res;<br>}\`<br>  }<br>}<br>```<br><br>**Python 代码示例：**<br>```python<br>{<br>  "codeParams": {<br>    "language": 3,<br>    "code": \`# 在这里，您可以通过 'args'  获取节点中的输入变量，并通过 'res' 输出结果<br># 'args' 已经被正确地注入到环境中<br># 下面是一个示例，首先获取节点的全部输入参数params，其次获取其中参数名为'input'的值：<br># params = args.params;<br># input = params['input'];<br># 下面是一个示例，输出一个包含多种数据类型的 'res' 对象：<br># res: Output =  { "name": '小明', "hobbies": ["看书", "旅游"] };<br><br>async def main(args: Args) -&gt; Output:<br>    params = args.params<br>    # 构建输出对象<br>    res: Output = {<br>        "key0": params['input'] + params['input'], # 拼接两次入参 input 的值<br>        "key1": ["hello", "world"],  # 输出一个数组<br>        "key2": { # 输出一个Object<br>            "key21": "hi"<br>        },<br>    }<br>    return res\`,<br>  }<br>}<br>```</code></pre></td></tr><tr><td>ConditionNode</td><td></td><td>创建/修改 Condition 节点</td><td>389 行<pre><code>创建或修改 Condition (If) 节点，用于实现条件分支逻辑<br><br>## 创建节点参数类型<br><br>```typescript<br>interface CreateConditionNodeParams {<br>  operation: 'create';<br>  id: string;<br>  title: string;<br>  description: string;<br>  condition: ConditionValue;<br>}<br>```<br><br>## 修改节点参数类型<br><br>```typescript<br>interface UpdateConditionNodeParams {<br>  operation: 'update';<br>  id: string;<br>  title?: string;<br>  description?: string;<br>  condition?: ConditionValue;<br>}<br>```<br><br>## Condition 类型定义<br><br>```typescript<br>type ConditionValue = Array&lt;ConditionBranchValue&gt;;<br><br>interface ConditionBranchValue {<br>  condition: {<br>    // 逻辑运算符：AND (2) 或 OR (1)<br>    logic: Logic;<br>    // 条件表达式数组<br>    conditions: ConditionItem[];<br>  };<br>}<br><br>interface ConditionItem {<br>  // 表达式左侧数据（变量引用）<br>  left?: RefExpression;<br>  // 表达式运算符<br>  operator?: ConditionType;<br>  // 表达式右侧数据（可以是常量或变量引用）<br>  right?: ValueExpression;<br>}<br><br>enum Logic {<br>  OR = 1,   // 或运算<br>  AND = 2,  // 与运算<br>}<br><br>enum ConditionType {<br>  Equal = 1,         // 等于，适用于 String/Integer/Number/Boolean/Time<br>  NotEqual = 2,      // 不等于，适用于 String/Integer/Number/Boolean/Time<br>  LengthGt = 3,      // 长度大于，适用于 String/Array<br>  LengthGtEqual = 4, // 长度大于等于，适用于 String/Array<br>  LengthLt = 5,      // 长度小于，适用于 String/Array<br>  LengthLtEqual = 6, // 长度小于等于，适用于 String/Array<br>  Contains = 7,      // 包含，适用于 String/Array/Object<br>  NotContains = 8,   // 不包含，适用于 String/Array/Object<br>  Null = 9,          // 为空，适用于 String/Integer/Number/Boolean/Time/Array/Object/File<br>  NotNull = 10,      // 不为空，适用于 String/Integer/Number/Boolean/Time/Array/Object/File<br>  True = 11,         // 为True，适用于 Boolean<br>  False = 12,        // 为False，适用于 Boolean<br>  Gt = 13,           // 大于，适用于 Integer/Number/Time<br>  GtEqual = 14,      // 大于等于，适用于 Integer/Number/Time<br>  Lt = 15,           // 小于，适用于 Integer/Number/Time<br>  LtEqual = 16,      // 小于等于，适用于 Integer/Number/Time<br>}<br><br>// 变量引用表达式<br>interface RefExpression {<br>  type: 'ref';<br>  content: {<br>    keyPath: string[];  // 第一个值为节点ID，后续为该节点输出的路径<br>  };<br>  rawMeta?: {<br>    type: number;  // 变量类型<br>  };<br>}<br><br>// 常量表达式<br>interface LiteralExpression {<br>  type: 'literal';<br>  content: string | number | boolean | Array&lt;unknown&gt;;<br>  rawMeta?: {<br>    type: number;  // 变量类型<br>  };<br>}<br><br>type ValueExpression = RefExpression | LiteralExpression;<br>```<br><br>## Condition 参数说明<br><br>### 条件分支数组 (condition)<br>- **condition** 是一个数组，每个元素代表一个条件分支<br>- 每个分支包含一个 **condition** 对象，内含 **logic** 和 **conditions**<br><br>### 逻辑运算符 (logic)<br>- **1 (OR)**: 条件之间是"或"的关系，任一条件满足即可<br>- **2 (AND)**: 条件之间是"与"的关系，所有条件都要满足<br><br>### 条件项 (ConditionItem)<br>- **left**: 左侧表达式，通常是变量引用（RefExpression）<br>- **operator**: 运算符，根据数据类型选择合适的运算符<br>- **right**: 右侧表达式，可以是常量（LiteralExpression）或变量引用（RefExpression）<br>  - 对于 Null/NotNull/True/False 运算符，不需要提供 right 参数<br><br>### 运算符使用指南<br><br>**字符串类型 (String):**<br>- Equal (1), NotEqual (2): 字符串相等/不相等<br>- LengthGt (3), LengthGtEqual (4), LengthLt (5), LengthLtEqual (6): 字符串长度比较<br>- Contains (7), NotContains (8): 字符串包含/不包含<br>- Null (9), NotNull (10): 字符串为空/不为空<br><br>**数值类型 (Integer/Number):**<br>- Equal (1), NotEqual (2): 数值相等/不相等<br>- Gt (13), GtEqual (14), Lt (15), LtEqual (16): 数值大小比较<br>- Null (9), NotNull (10): 数值为空/不为空<br><br>**布尔类型 (Boolean):**<br>- Equal (1), NotEqual (2): 布尔值相等/不相等<br>- True (11), False (12): 布尔值为真/为假<br>- Null (9), NotNull (10): 布尔值为空/不为空<br><br>**数组类型 (Array):**<br>- LengthGt (3), LengthGtEqual (4), LengthLt (5), LengthLtEqual (6): 数组长度比较<br>- Contains (7), NotContains (8): 数组包含/不包含某元素<br>- Null (9), NotNull (10): 数组为空/不为空<br><br>**对象类型 (Object):**<br>- Contains (7), NotContains (8): 对象包含/不包含某键<br>- Null (9), NotNull (10): 对象为空/不为空<br><br>## 使用示例<br><br>### 示例 1: 简单的字符串包含判断<br><br>```json<br>{<br>  "operation": "create",<br>  "id": "if_node_1",<br>  "title": "检查用户输入",<br>  "description": "判断用户输入是否包含关键词",<br>  "condition": [<br>    {<br>      "condition": {<br>        "logic": 2,<br>        "conditions": [<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["start_node", "user_input"]<br>              }<br>            },<br>            "operator": 7,<br>            "right": {<br>              "type": "literal",<br>              "content": "帮助",<br>              "rawMeta": {<br>                "type": 1<br>              }<br>            }<br>          }<br>        ]<br>      }<br>    }<br>  ]<br>}<br>```<br><br>### 示例 2: 多条件 AND 组合<br><br>```json<br>{<br>  "operation": "create",<br>  "id": "if_node_2",<br>  "title": "用户验证",<br>  "description": "验证用户年龄和状态",<br>  "condition": [<br>    {<br>      "condition": {<br>        "logic": 2,<br>        "conditions": [<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["user_info", "age"]<br>              }<br>            },<br>            "operator": 14,<br>            "right": {<br>              "type": "literal",<br>              "content": 18,<br>              "rawMeta": {<br>                "type": 2<br>              }<br>            }<br>          },<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["user_info", "is_active"]<br>              }<br>            },<br>            "operator": 11<br>          }<br>        ]<br>      }<br>    }<br>  ]<br>}<br>```<br><br>### 示例 3: 多分支条件（用户提供的示例）<br><br>```json<br>{<br>  "operation": "create",<br>  "id": "if_node_3",<br>  "title": "故事选择",<br>  "description": "故事分支走向选择",<br>  "condition": [<br>    {<br>      "condition": {<br>        "logic": 1,<br>        "conditions": [<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["code_node", "input"]<br>              }<br>            },<br>            "operator": 7,<br>            "right": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["code_node", "input"]<br>              },<br>              "rawMeta": {<br>                "type": 1<br>              }<br>            }<br>          },<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["code_node", "arr_str"]<br>              }<br>            },<br>            "operator": 9<br>          }<br>        ]<br>      }<br>    },<br>    {<br>      "condition": {<br>        "logic": 2,<br>        "conditions": [<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["code_node", "bool"]<br>              }<br>            },<br>            "operator": 11<br>          },<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["code_node", "obj", "key_str"]<br>              }<br>            },<br>            "operator": 7,<br>            "right": {<br>              "type": "literal",<br>              "content": "example_string",<br>              "rawMeta": {<br>                "type": 1<br>              }<br>            }<br>          }<br>        ]<br>      }<br>    }<br>  ]<br>}<br>```<br><br>### 示例 4: 数组长度和内容检查<br><br>```json<br>{<br>  "operation": "create",<br>  "id": "if_node_4",<br>  "title": "数组验证",<br>  "description": "检查数组长度和内容",<br>  "condition": [<br>    {<br>      "condition": {<br>        "logic": 2,<br>        "conditions": [<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["data_node", "items"]<br>              }<br>            },<br>            "operator": 4,<br>            "right": {<br>              "type": "literal",<br>              "content": 3,<br>              "rawMeta": {<br>                "type": 2<br>              }<br>            }<br>          },<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["data_node", "items"]<br>              }<br>            },<br>            "operator": 7,<br>            "right": {<br>              "type": "literal",<br>              "content": "target_item",<br>              "rawMeta": {<br>                "type": 1<br>              }<br>            }<br>          }<br>        ]<br>      }<br>    }<br>  ]<br>}<br>```<br><br>### 示例 5: 更新现有条件节点<br><br>```json<br>{<br>  "operation": "update",<br>  "id": "if_node_1",<br>  "title": "更新后的标题",<br>  "condition": [<br>    {<br>      "condition": {<br>        "logic": 1,<br>        "conditions": [<br>          {<br>            "left": {<br>              "type": "ref",<br>              "content": {<br>                "keyPath": ["input_node", "value"]<br>              }<br>            },<br>            "operator": 10<br>          }<br>        ]<br>      }<br>    }<br>  ]<br>}<br>```<br><br>## 注意事项<br><br>1. **条件分支数组**: condition 是一个数组，每个元素代表一个条件分支，执行时会按顺序评估<br>2. **运算符选择**: 根据左侧变量的数据类型选择合适的运算符<br>3. **right 参数**: 对于 Null(9)/NotNull(10)/True(11)/False(12) 运算符，不需要提供 right 参数<br>4. **rawMeta.type**: 建议在表达式中提供 rawMeta.type 以明确变量类型，有助于类型检查<br>5. **keyPath**: RefExpression 的 keyPath 第一个元素是节点 ID，后续元素是该节点输出的路径<br>6. **多分支**: 可以定义多个条件分支，每个分支可以有不同的 logic 和 conditions</code></pre></td></tr><tr><td>StartNode</td><td></td><td>创建 Start 节点</td><td>14 行<pre><code>修改开始节点<br><br>IMPORTANT: 开始节点是系统自动创建且工作流内唯一的，不支持手动创建，只能修改<br><br>## 修改节点参数类型<br><br>```typescript<br>interface UpdateStartNodeParams {<br>  id: string;<br>  title?: string;<br>  description?: string;<br>  outputs?: OutputDefine[];<br>}<br>```</code></pre></td></tr><tr><td>EndNode</td><td></td><td>创建 End 节点</td><td>14 行<pre><code>修改结束节点<br><br>IMPORTANT: 结束节点是系统自动创建且工作流内唯一的，不支持手动创建，只能修改<br><br>## 修改节点参数类型<br><br>```typescript<br>interface UpdateEndNodeParams {<br>  id: string;<br>  title?: string;<br>  description?: string;<br>  inputs?: InputDefine[];<br>}<br>```</code></pre></td></tr><tr><td>PluginNode</td><td></td><td>创建/修改 Plugin 节点</td><td>94 行<pre><code>创建或修改 Plugin 节点<br><br>## 创建 Plugin 节点参数类型<br><br>```typescript<br>interface CreatePluginNodeParams {<br>  operation: 'create';<br>  id: string;<br>  title: string;<br>  description: string;<br>  pluginID: string;<br>  pluginName: string;<br>  toolID: string;<br>  toolName: string;<br>  inputs: InputDefine[];<br>}<br>```<br><br>## 修改 Plugin 节点参数类型<br><br>```typescript<br>interface UpdatePluginNodeParams {<br>  operation: 'update';<br>  id: string;<br>  title?: string;<br>  description?: string;<br>  inputs?: InputDefine[];<br>}<br>```</code></pre></td></tr></tbody></table>

## DSL 生成例子

**NOTICE**：本文只关注 DSL Agent 的可行性。目前集成的工具、校验能力、报错信息还对 LLM 不够友好，因此还无法触及到 LLM DSL 能力的上限，因此无法横向对比各模型之间的 DSL 生成能力。

### Case 1 - 股票分析（FlowGram）

- Query：

  - 生成股票点数获取工作流
  - 先使用 LLM 判断是否应该买入、卖出还是观望，如果应该买入则进行买入分析，卖出则进行卖出分析，否则观望
  - 使用code节点解析买卖决策分析节点输出，再给condition节点消费，提高成功概率
  - 使用 Alpha Vantage 的行情 API，密钥从环境变量读取。

基于上述任务描述绘制的流程示意图：

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 5](/art/posts/g01-5.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
flowchart TD
 A["获取行情"] --> B["LLM 判断操作方向"]
 B --> C["Code 解析输出"]
 C --> D{"Condition"}
 D -->|买入| E["买入分析"]
 D -->|卖出| F["卖出分析"]
 D -->|观望| G["保持观望"]
```

</details>

<!-- recording-2 -->

### Case 2 - 根据天气生成穿衣建议（FlowGram）

- Query

  - 创建一个穿衣建议工作流
  - 接受城市列表输入，获取天气情况并生成穿衣建议
  - 天气数据使用 wttr.in。

基于上述任务描述绘制的流程示意图：

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 6](/art/posts/g01-6.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
flowchart LR
 A["城市列表"] --> B["逐个查询天气"]
 B --> C["生成穿衣建议"]
 C --> D["按城市汇总"]
```

</details>

<!-- recording-3 -->

### Case 3 - 生成行业报告 PPT（Workflow Studio 本地调试）

- Query

  - 创建一个一句话生成行业报告 PPT 的工作流
  - 并行使用 4P 分析与波特五力分析
  - 合并以上分析结果，生成 markdown 格式输出
  - 搜索 Doc Maker 插件转换为 PPT 文件

基于上述任务描述绘制的流程示意图：

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 7](/art/posts/g01-7.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
flowchart TD
 A["输入行业主题"] --> B["4P 分析"]
 A --> C["波特五力分析"]
 B --> D["合并输出 Markdown"]
 C --> D
 D --> E["Doc Maker 转换为 PPT"]
```

</details>

<!-- recording-4 -->

### Case 4 - 新闻播客（Workflow Studio 本地调试）

- Query

  - 创建一个热点播客生成工作流
  - 获取今日头条最热门的新闻，使用 LLM 总结
  - 使用语音播客插件转为播客并输出

基于上述任务描述绘制的流程示意图：

![DSL Agent 调研 - 以 Workflow 为例 · 流程图 8](/art/posts/g01-8.svg)

<details class="diagram-source">
<summary>查看图表源码</summary>

```mermaid
flowchart LR
 A["获取热门新闻"] --> B["LLM 提炼摘要"]
 B --> C["语音播客插件"]
 C --> D["输出播客"]
```

</details>

<!-- recording-5 -->

## 对 Agent 的思考

### DSL Agent 的瓶颈

本文证明了 DSL Agent 是可行的，但也发现了其相比于 Coding Agent 来说存在很多问题：

1. JSON 是代码的子集，同一模型相比于其编码能力来说，JSON 能力必然更弱。现阶段看 Agent 无法使用 DSL 搭建复杂的大型系统。
2. 相比于 Coding Agent 可以使用现成的 CLI 工具，DSL Agent 需要定制一套工具，这套工具的定制成本不低，需要不断进行调优。
3. 相比于传统 IDE 可以直接接入完善的 LSP 和 lint 工具，DSL Agent 需要系统额外开发出非常完善的校验能力，以及对 AI 友好的报错提示。

优点也是有的：

1. 具备传统工作流的所有优点，对小白用户友好，心智负担小
2. 更好的 Human in loop 体验，所见即所得，方便用户进行微调
3. 如果能建立一整套完善的 Agent Tools / Skills，以及非常完善且 AI 友好的校验能力，这将会成为产品的护城河

### Agent vs Workflow

在 24 年 Workflow 还十分流行的时候，Anthropic 在一篇博客（Building effective agents）中思考过 Workflow 与 Agent 的关系，并定下了未来发展的基调：**着重发展 Agent**。然后大家都知道 25 年他们做出了 Claude Code，后面更是推出了 Skills。

两种范式的核心差异在于：**Workflow 是预定义的确定性流程，Agent 是动态决策的自主系统**。Workflow 靠配置节点和连线来执行任务，路径固定；Agent 靠 LLM 推理，看情况决定下一步干什么。前者适合流程清楚的场景，后者能应付复杂多变的需求。

Anthropic 的选择背后有深层原因：LLM 能力的快速提升使得 Agent 的可靠性显著增强。在 GPT-3.5 时代，Agent 的推理能力不足以应对复杂任务，Workflow 的确定性反而是优势；但到了 Claude 4.5、Gemini 3 Pro 的时代，模型已经能够可靠地执行多步推理、工具调用和错误恢复，Agent 的灵活性优势充分显现。

Agent Skills 的出现是个转折点。Skills 把领域知识、工具、最佳实践打包成可复用单元，既有 Agent 的灵活性，又有 Workflow 的可靠性。本质上是在 Agent 层面做了"函数化"——组合 Skills 来构建系统，而不是拖拽节点连线。

从工程实践来看，Agent + Skills 的可维护性更强。Workflow 的 JSON 配置难做版本管理和协作，节点数量增长会导致复杂度爆炸；Agent 靠 Prompt 和 Skills 定义行为，更像写代码，能用 Git、Code Review 这些成熟工具。

更多可见综述 - 从 Workflow 到 Agent 的范式转移

### 编程范式的改变

Andrej Karpathy 在推文中谈到了这一点，翻译如下：

*作为程序员，我从未感到如此落后。这个职业正在经历剧烈的重构，程序员所贡献的代码变得越来越稀疏和分散。我感觉如果能够正确地将过去一年左右出现的新技术串联起来，我的效率可以提升10倍，而未能获得这种提升明显是技能问题。现在有了一个新的可编程抽象层需要掌握(除了通常的底层之外)，涉及到代理(agents)、子代理(subagents)、它们的提示词(prompts)、上下文(contexts)、记忆(memory)、模式(modes)、权限(permissions)、工具(tools)、插件(plugins)、技能(skills)、钩子(hooks)、MCP、LSP、斜杠命令(slash commands)、工作流(workflows)、IDE集成，以及需要为那些本质上随机、易错、不可理解且不断变化的实体建立一个全面的心智模型——这些实体突然与过去的传统工程学交织在一起。显然，某种强大的外星工具被分发了出去，但它没有配备使用手册，每个人都必须自己摸索如何握持和操作它，而由此产生的9级地震正在震撼整个行业。撸起袖子加油干，别掉队了。*

这段话精准地捕捉了当下编程行业的焦虑感。传统编程范式正在被颠覆，但新范式尚未完全成型。我建议每个读者都去探索这一整套全新的开发体系，需要及时转变自己的工作方式 / 思维方式。

目前根据我对社区的观察以及我的实践，熟练使用 Agent 的开发者可以使用 AI 生成 90%+ 的代码。（本文中几乎所有代码都由 Coding Agent 生成）

开发瓶颈已经从编码速度变成了CR 速度（快速识别 AI 生成代码中的问题） 和系统设计能力（有效引导 Agent 朝正确方向迭代）。

Karpathy 所说的 9 级地震并非夸张。我们正处于技术奇点的边缘，类似于从手工作坊到工业化生产的转变。Notion 在博客 Steam, Steel, and Infinite Minds 中将此类比为蒸汽时代的到来——当蒸汽机出现时，工匠不得不学会如何操作机器；如今 AI Agent 就是程序员的 “蒸汽机”。

### 回顾与展望

2025 年被称为 Agent 元年，代表产品 Claude Code，Manus。

Agent 占据了绝对主流，Agent + Skills 的组合让大家看到 Workflow 之外的另一种范式。

2026 年可预见：

1. 会有各个垂直领域的 Skills 出现
2. 会有更多产品选择将 Agent 集成入系统之内（本文属于此例）
3. Agent SDK 会逐渐流行起来
