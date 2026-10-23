# dsh-favorites-digest

[English](https://github.com/kittimzhe/dsh-favorites-digest/blob/main/README.md) | 中文

[![CI](https://github.com/kittimzhe/dsh-favorites-digest/actions/workflows/test.yml/badge.svg)](https://github.com/kittimzhe/dsh-favorites-digest/actions/workflows/test.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/kittimzhe/dsh-favorites-digest/blob/main/LICENSE)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件：用**你自己的**抖音 / 小红书 web 登录态读取收藏，写成带主题分组（和可选 AI 综述）的 Markdown。请只导出自己的收藏。

## 合规声明——先读这段

本插件是**个人备份工具**，不是爬虫服务。请让它保持这个性质：

- **本人账号、本人数据。** 只导出你自己扫码登录的账号收藏；不要指向任何他人账号或他人数据。
- **尊重平台。** 自动化访问可能违反抖音 / 小红书用户协议——即使导的是自己的数据；风控可能限流或封号，这个风险由使用者自担（插件只复用你自己的登录态，不替你破解任何验证码）。
- **禁止商用与转卖。** 导出内容的版权归原作者；产物仅供个人查阅，不得转售、再发布或批量分发。
- **数据不出本机。** 采集、产物、综述全程本地运行、本地留存。

## 安装

需要 Node.js 20 或 22，以及挂载了 `commands` 与 `sessionQuery` 服务的 Harness profile（官方 `web` / `agent` 均可）。

```sh
dsh plugin --profile web add dsh-favorites-digest
npx playwright install chromium
```

本地开发目录：

```sh
dsh plugin --profile web add link:/绝对路径/dsh-favorites-digest
```

任意会话里：

```text
/favorites login
/favorites
```

产物在 `<会话 cwd>/dsh-favorites/favorites-<时间戳>.md`（另有 `.json`）。浏览器登录态保存在 `~/.dsh/favorites-digest/profile`。

## 命令

| 输入 | 结果 |
| --- | --- |
| `/favorites login` | 打开抖音和小红书，等到 web 端登录完成 |
| `/favorites` / `/favorites run` | 抓取并写出 Markdown/JSON（配置了 API key 时带综述） |
| `/favorites collect` | 只抓取（仍写目录 Markdown，不调大模型） |
| `/favorites digest` | 用输出目录里最近一份 JSON 重写 Markdown |
| `/favorites --platform xiaohongshu` | 只跑一个平台 |
| `/favorites --limit 50` | 每平台上限（调试） |
| `/favorites --likes` | 抖音同时导出「喜欢」 |
| `/favorites --cdp-url http://127.0.0.1:9222` | 挂到已经登录的 Chrome |
| `/favorites --no-llm` | 不要综述 |
| `/favorites --out /path` | 输出目录 |

与其他 `ctx.commands` 一样，结果不进模型历史，零 token。

## 可选 model tool

默认关闭。在插件行设置 `exposeTool: true` 后，会注册给模型用的 `favorites_digest`。

```yaml
- insert:
    - id: favorites-digest
      name: dsh-favorites-digest
      config:
        exposeTool: true
```

## 可选 AI 综述

设置 `OPENAI_API_KEY` 或 `DEEPSEEK_API_KEY` 后，`/favorites run` 会追加「AI 综述」。也可用 `OPENAI_BASE_URL` / `OPENAI_MODEL` 指向兼容接口。没有 key 时仍有关键词主题分组。

## 开源项目识别

`run`/`digest` 还会扫描标题与简介里的开源项目——显式 `github.com/<owner>/<repo>` 链接，以及 `open-code-review`、`Windows-MCP` 这类连字符/驼峰命名——并到 GitHub 搜索 API 核实，在 Markdown 里生成「开源项目」段：仓库名、Star 数、出自哪条收藏。匿名搜索有限流（10 次/分钟），因此最多核实 8 个候选、带间隔请求，403 时静默降级。配置 `identifyProjects: false` 可关闭；`digest` 重建时直接复用已存列表，不重复请求。

## 抓取方式

1. 打开已登录的收藏页（小红书：我 → 收藏 → 笔记；抖音：`/user/self?showTab=favorite_collection`）。
2. 监听页面自己发出的列表 JSON，并用可见卡片补齐。
3. 滚动直到数量不再增加。

站点改版可能导致选择器失效。验证码请在弹出窗口里手动过。

## 排障

- **`collect` 报「未登录」并中止** —— 登录检测用的是硬信号（抖音认 `sessionid` cookie；小红书看头像/「登录」按钮的 UI 状态）。报未登录就是真没登录：重跑 `/favorites login` 扫两个码，双平台确认后才算成功。
- **小红书登录时报「IP 存在风险」（错误码 300012）** —— 小红书风控会拦截部分网络下自动化浏览器的扫码登录。改用自己启动的 Chrome 登录，再让插件挂载：
  ```sh
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    --user-data-dir="$HOME/.dsh/favorites-digest/cdp" --remote-debugging-port=9222
  # 然后：/favorites --cdp-url http://127.0.0.1:9222
  ```
  Chrome ≥136 拒绝在默认用户目录开调试端口，所以必须给独立的 `--user-data-dir`。
- **CDP 挂载报 “Browser context management is not supported”** —— Chrome 154 移除了旧版 Playwright 挂载时调用的 browser 级 CDP 方法；需要 `playwright` ≥ 1.64。
- **为什么未登录直接失败？** 旧版在未登录时会静默把首页推荐流当成「你的收藏」导出。现在宁可中止，不造假数据。
- **直接用 Node 类型剥离跑 TS 源码会失败**（`parameter property is not supported in strip-only mode`）—— 预期行为，源码面向打包器；请用 `npm run bundle` 的产物（`lib/`），发布插件跑的就是它。

## 开发

```sh
npm ci
npx playwright install chromium
npm run typecheck
npm test
npm run bundle
```
