# Changelog

## 0.2.0

- **Open-source project identification.** `run`/`digest` now scan titles and descriptions for open-source projects (explicit `github.com/<owner>/<repo>` links plus dashed/camelCase names such as `open-code-review` / `Windows-MCP`), verify them against the GitHub search API, and render an 开源项目 section with repo, star count and provenance. Anonymous search is rate-limited, so at most 8 candidates are queried with spacing and the step degrades silently on 403; `identifyProjects: false` disables it and `digest` re-renders the stored list without re-querying.
- **Xiaohongshu login probe render-race guard.** On slow hydration the header 登录 button may not exist while feed avatars already do, so a single probe read as logged in. A positive probe is now re-confirmed after a settle delay.
- **Compliance section in both READMEs.** The plugin is positioned explicitly as a personal backup tool: own account/own data only, respect platform ToS (risk-control risk is the user's), no commercial use or redistribution, everything stays local.
- Includes all 0.1.1 fixes below.

## 0.1.1

- **Fix false-positive login detection.** `/favorites login` used to report success within seconds because the Douyin probe trusted homepage strings (我/消息) and the Xiaohongshu probe trusted cookie names (`a1`/`webId`/`web_session`) that anonymous visitors also receive. Login state is now confirmed via hard signals: Douyin `sessionid`/`sessionid_ss` cookies, Xiaohongshu avatar-vs-`登录`-button UI probe.
- **Fail loudly when not logged in.** `collect`/`run` used to return success and export the logged-out homepage recommendation feed as "favorites" (empty titles, bare IDs). They now abort with a clear error instead.
- **Containment guard in the Xiaohongshu collector.** If the 收藏 tab cannot be opened and the page is not on the profile view, collection aborts rather than scrolling the recommendation feed.
- **`playwright` ≥ 1.64** — Chrome 154 removed the browser-level CDP calls that older Playwright issued when attaching via `--cdp-url` ("Browser context management is not supported").
- Docs: troubleshooting section (XHS risk-control error 300012 and the manual-Chrome + `--cdp-url` workaround, Chrome ≥136 default-profile CDP restriction, Node strip-mode note).

## 0.1.0

- First Harness bundle: `/favorites` exports the operator's own Douyin / Xiaohongshu web collections to Markdown + JSON.
- Optional `favorites_digest` tool when `exposeTool: true`.
- Ports the Playwright network+DOM collectors from the earlier Python CLI.
