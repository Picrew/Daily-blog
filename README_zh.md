<p align="center"><b>Daily Blog（Karpathy 90）</b></p>
<p align="center">从 90 个精选技术博客生成每日高信号摘要，支持多语言输出。</p>
<p align="center">
  <a href="README.md">English</a> |
  <a href="README_zh.md">简体中文</a>
</p>

---

## 项目功能

Daily Blog 会从 Karpathy 90 源抓取文章，通过两阶段 AI 流水线筛选并生成：

- `content/digests/YYYY-MM-DD.md`
- `content/digests/YYYY-MM-DD.json`
- `content/digests/YYYY-MM-DD.report.json`
- `content/digests/index.json`

前端直接读取 JSON 产物展示日报、归档、来源和标签页面。

## 快速开始（TypeScript 后端）

```bash
pnpm install
cp .env.example .env
# 在 .env 中填入真实 provider API Key
pnpm --filter @daily-blog/runner digest --date today -zh
```

## Python AI 后端启动（pip + venv）

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r packages/ai-worker-py/requirements.txt
```

使用 Python 后端运行：

```bash
DAILY_BLOG_PYTHON_BIN=$(pwd)/.venv/bin/python \
pnpm --filter @daily-blog/runner digest --date today --ai-backend python
```

## CLI 用法

### 基础用法

```bash
pnpm --filter @daily-blog/runner digest --date today -zh
pnpm --filter @daily-blog/runner digest --date 2026-02-14
pnpm --filter @daily-blog/runner digest --from 2026-02-10 --to 2026-02-14
```

### 语言输出

```bash
pnpm --filter @daily-blog/runner digest --date 2026-02-16 -zh
pnpm --filter @daily-blog/runner digest --date 2026-02-16 -en
pnpm --filter @daily-blog/runner digest --date 2026-02-16 --lang ja
```

语言优先级：

1. `-zh` 等价于 `--lang zh-CN`
2. `-en` 等价于 `--lang en`
3. `--lang <tag>` 可传任意语言标记（如 `ja`、`fr`、`de`）

### 模型覆盖（`--model`）

```bash
pnpm --filter @daily-blog/runner digest --date today --model deepseek-reasoner
pnpm --filter @daily-blog/runner digest --date 2026-02-14 --model deepseek-chat
pnpm --filter @daily-blog/runner digest --from 2026-02-10 --to 2026-02-14 --model kimi-k2.5
```

### 后端覆盖（`--ai-backend`）

```bash
pnpm --filter @daily-blog/runner digest --date today --ai-backend ts
DAILY_BLOG_PYTHON_BIN=$(pwd)/.venv/bin/python \
pnpm --filter @daily-blog/runner digest --date today --ai-backend python --model deepseek-reasoner
```

### 运行策略参数

```bash
pnpm --filter @daily-blog/runner digest --date today --policy config/run-policy.json --coverage-mode warn
pnpm --filter @daily-blog/runner digest --date today --fetch-retries 2 --max-window-hours 96
pnpm --filter @daily-blog/runner digest --date today --hours 48 --topN 12
pnpm --filter @daily-blog/runner digest --date today --dry-run
```

`--dry-run` 只做全链路校验，不会写入 `md/json/report/index` 文件。

## 运行策略（Run Policy）

`config/run-policy.json` 用于控制质量与吞吐：

- 候选阈值与自动扩窗（`48 -> 72 -> 96`）
- 低覆盖行为（`warn` / `error`）
- 抓取重试与缓存 TTL
- 选题 eligibility 与类别配比约束
- AI 执行参数（batch、并发、provider 限流）

## Prompt Skill（文件优先）

Prompt 文件位置：

- `skills/prompt-editorial/references/scoring.zh.md`
- `skills/prompt-editorial/references/scoring.en.md`
- `skills/prompt-editorial/references/synthesis.zh.md`
- `skills/prompt-editorial/references/synthesis.en.md`
- `skills/prompt-editorial/references/highlights.zh.md`
- `skills/prompt-editorial/references/highlights.en.md`
- `skills/prompt-editorial/references/style-guard.zh.md`
- `skills/prompt-editorial/references/style-guard.en.md`
- `skills/prompt-editorial/references/banned-lexicon.zh.txt`
- `skills/prompt-editorial/references/banned-lexicon.en.txt`

运行时策略是“文件优先 + 内置回退”。要扩展新语言，只需按同样命名新增文件（例如 `synthesis.ja.md`）。如果文件缺失，`report.json` 会写入 warning。

## 模型与环境变量

支持以下 provider 变量前缀：

- `OPENROUTER_*`
- `SILICONFLOW_*`
- `MOONSHOT_*`
- `DEEPSEEK_*`
- `MINIMAX_*`

默认模型流水线在 `config/model-pipeline.json`。

优先级：

1. 传 `--model` 时覆盖当次运行的 `scoringModel` / `summaryModel` / `insightModel`。
2. 未传 `--model` 时使用 `config/model-pipeline.json`。
3. `fallbackModels` 仍然生效。

## 测试与验证

```bash
pnpm test
pnpm --filter @daily-blog/web build
DAILY_BLOG_PYTHON_BIN=$(pwd)/.venv/bin/python \
pnpm --filter @daily-blog/runner digest --date today --ai-backend python --model deepseek-reasoner
```

## 排障

- Python worker 启动失败：
  - 确认已创建 `.venv` 并安装 `packages/ai-worker-py/requirements.txt`
  - 设置 `DAILY_BLOG_PYTHON_BIN` 指向 venv 的 python
- 协议超时（`python-worker-timeout`）：
  - 提高 `config/run-policy.json` 的 `ai.requestTimeoutMs`
  - 降低 `ai.synthesisConcurrency`
- 模型与 provider 不匹配：
  - 检查 `.env` 对应 key（例如 `DEEPSEEK_API_KEY`）
- 报告里 fallback 率偏高：
  - 关注 `runtimeMetrics.aiCalls.synthesisFallbackCount`
  - 下调 synthesis batch 或更换更稳定的 summary 模型

## License

MIT
