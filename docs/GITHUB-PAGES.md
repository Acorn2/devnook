# DevNook GitHub Pages

官网源码位于 `site/`，生成结果位于 `dist/site/`。采用纯静态 HTML、CSS 与 JavaScript，不需要服务端、数据库或新增 npm 依赖。

- 中文默认路径：`/devnook/`
- 英文路径：`/devnook/en/`
- 官网地址：`https://acorn2.github.io/devnook/`

此地址只有在仓库内容推送、Pages 设置和部署完成后才可用。本地构建不会自动发布。

当前官网已完成首次部署：[中文](https://acorn2.github.io/devnook/) / [English](https://acorn2.github.io/devnook/en/)。两条路径与全部站点静态资源均已通过公开 HTTP 检查；About 的 Website 指向中文首页。后续内容更新仍需手动运行发布工作流。

## 本地构建与检查

```sh
pnpm site:build
pnpm site:check
pnpm site:preview
```

预览入口为 `http://127.0.0.1:4310/devnook/`，`PORT` 可更改监听端口。预览服务器只监听 loopback，并限制在站点目录下；本地开发服务由 localhost MCP 管理时，启动项目中的 `site-preview` 服务即可。

## 文件入口

| 文件                             | 用途                                         |
| -------------------------------- | -------------------------------------------- |
| `site/content.mjs`               | 中英文文案、仓库地址和 Pages 路径            |
| `site/template.mjs`              | 静态 HTML 生成与架构下载入口                 |
| `site/release.mjs`               | 双架构发布清单校验、候选合并与校验文件名     |
| `site/style.css`                 | 响应式布局与浅暗主题                         |
| `site/main.js` / `site/theme.js` | 导航、主题、截图与复制交互                   |
| `site/scenarios.mjs` / `site/scenarios.js` / `site/scenarios.css` | 三段模拟体验的双语模板、交互和样式 |
| `site/launchpad.js` / `site/launchpad.css` | 首屏示例状态、键盘操作、响应式布局与雨雪效果 |
| `site/assets/`                   | 本项目 Logo、演示截图和 `demos/` 短片            |
| `site/release.json`              | 实际版本、架构、体积、校验和、签名和公开状态 |
| `scripts/build-site.mjs`         | 生成两种语言的 HTML、静态资源与 sitemap      |
| `.github/workflows/pages.yml`    | 静态构建、检查及 GitHub Pages 部署           |

## 官网功能清单与版本核对

官网、中文 README 和英文 README 都把 DevNook 定义为 macOS 上的开源本地开发工作台。`site/capabilities.mjs` 集中维护 `#capabilities` 的九个能力模块、语言文案、新增标识和演示入口。核对范围时，用上一版本标签和当前源码逐项比较。下载以 `site/release.json` 记录的已发布资产为准。

下表的前端文件位于 `apps/desktop/src/`，Rust 文件位于 `crates/devnook-core/src/`，除非另有目录说明。

| 模块 | v0.1.12 | v0.1.13 新增 | 核对入口 |
| --- | --- | --- | --- |
| 项目 | 扫描、导入、收藏分类、开发应用与页面 | 服务计数、悬停和键盘预览 | `scanner.rs`、`ProjectServices.tsx`、`ProjectPages.tsx` |
| AI 接入 | Skill 1.0.3 单项目预览和登记 | Skill 2.4.0 桌面审阅、目录批量与选定项目同步 | `AgentsPage.tsx`、`skills/devnook-register/SKILL.md` |
| 快捷启动 | 通过服务或方案入口操作 | 主窗口搜索、全局快捷键 | `QuickLaunch.tsx`、`GlobalShortcutModel.ts`、`apps/desktop/src-tauri/src/quick_launch.rs` |
| 服务与日志 | 服务启停、运行日志、外部监听 | 服务总览和按项目查看 | `ServicesPage.tsx`、`RunLogPanel.tsx`、`supervisor.rs` |
| 启动方案 | 依赖就绪、实例复用、失败回滚 | 依赖图、恢复开发现场 | `workspace.rs`、`DependencyGraph.tsx`、`SessionRestore.tsx` |
| 菜单栏 | 搜索、查看服务和端口、托管正常停止 | 状态筛选、复制监听地址等 | `TrayPanel.tsx`、`TrayPresentation.ts` |
| 端口 | 进程与目录、关联项目、跳转日志、身份核验 | 快速启动也能搜索 PID 和实际端口 | `process.rs`、`PortPresentation.ts`、`QuickLaunch.tsx` |
| 后台任务 | 无独立检查页 | 只读检查用户和第三方 launchd 配置、当前用户 Cron | `background_tasks.rs`、`BackgroundTasks.tsx` |
| Mac 体验 | 双架构、中英文、浅暗主题、本机存储与钥匙串 | 初雪和雨夜 | `Appearance.tsx`、`Atmosphere.tsx`、`secrets.rs` |

发布新版时同时复核卡片、首屏说明、下载提示和 README 的版本说明。整项新增时使用 `isNew`，已有功能中的增量写在 `extra`。`pnpm site:check` 会检查模块、演示入口、内部链接和 README 引用的动图及截图。

## 首屏与演示验收

首屏 `#try` 使用虚构的项目和固定命令文本。在浏览器里模拟 ⌃⌘K 快速启动、搜索已保存的方案、核对命令和按依赖顺序就绪，不连接 Core、不访问本机项目或执行命令。页面模拟与桌面录屏分别标注。两个 README 的 `site/assets/launchpad-{zh,en}.gif` 截自对应语言的交互演示。调整流程或布局后应同步检查动图。

- 首次进入可见区域自动播放一次。点击键帽或「试试快捷启动」打开搜索，演示区获得焦点时也可按 ⌃⌘K。网页不注册系统快捷键。检查暂停、重播、手动搜索、空结果、方向键选择、回车预览、取消、确认和重置。核对服务就绪前不显示监听端口。切换标签页或滚离演示后暂停计时。
- 检查中英文、浅色初雪、深色雨夜和窄屏布局。系统开启「减少动态效果」时默认静止，仍可手动操作。禁用 JavaScript 时显示总览图并可直接打开 MP4。
- `#workflow` 使用同一组数据库、API 和前端服务对比手动输入命令与复用已保存方案。检查滚动进入时依次出现的终端窗口、就绪结果及重播，减少动态效果时直接显示完整对比。
- `#scenarios` 提供网页模拟，三段体验使用独立的示例状态。直接进入 `#sync-preview` 检查单选、多选、空选禁用和模拟保存，进入 `#restore-preview` 对比选择 API 与前端时的复用和补启，进入 `#tasks-preview` 搜索 report、展开配置和测试空结果。重置只影响当前场景。AI 示例指令由访客主动复制，失败时保留可选中的原文。
- `site/assets/demos/06-return-to-project-{zh,en}.mp4` 为网页交互的 21 秒模拟短片，每个场景 7 秒，配套 `06-return-to-project.{zh,en}.vtt`。修改场景时同步核对画面和字幕。视频按需加载，禁用脚本后仍可打开 MP4。验收字幕使用本地 HTTP 预览。
- `#features` 使用一组导航切换五个实操场景，保留四段 v0.1.12 录屏。检查直接进入 `#demo-projects`、`#demo-services`、`#demo-ports`、`#demo-plans` 和 `#tray` 时能显示相应内容。切换场景时暂停隐藏的视频，禁用脚本后顺序显示全部场景。端口场景内的 15 秒演示由 `#port-story` 对话框播放，不支持对话框时直达 MP4。检查视频关闭、重播、`#demos` 锚点和跟随页面语言的 WebVTT 字幕。全部截图与视频使用隔离演示数据。
- 主题保存在 `devnook.site.appearance`，不加载第三方字体或统计脚本。

## GitHub Pages 设置

1. 将审阅后的项目源码提交并推送至 `Acorn2/devnook` 的 `main` 分支。
2. 在仓库 **Settings → Pages → Build and deployment** 中，将 **Source** 设为 **GitHub Actions**。
3. 确认需要公开官网后，在 Actions 中手动运行 **GitHub Pages** workflow；推送源码不会触发部署。
4. 确认 build 与 deploy 均成功，再访问公开地址，并检查英文路径、图片、主题和下载入口。

工作流仅向 Pages 上传 `dist/site/`，不上传整个仓库、真实应用数据或 DMG。build job 只读仓库与 Pages 配置；deploy job 使用 `pages: write` 和 `id-token: write`，部署环境为 `github-pages`。Action 引用固定为从官方仓库核对的 commit。

常规 CI 会在源码推送或 Pull Request 时构建并检查官网，不调用 Pages 部署。发布工作流仅保留 `workflow_dispatch`，避免源码更新隐式公开官网。

如果 fork 到其他仓库，请修改 `site/content.mjs` 的 `repo`、`origin` 和 `basePath`，同时同步发布资产 URL 的校验规则。保持官网路径与预览服务器一致。

配置依据：[GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。

## 分享与首次使用

- 首页快捷启动、三段互动体验和五个桌面实操场景均可复制官网链接。分享地址使用当前语言的 canonical 地址与场景锚点，不包含搜索词、勾选状态或查询参数。切换语言保留当前锚点。剪贴板不可用时展示可手动复制的地址。本地预览也会生成官网地址，新锚点需在部署后才能对外使用。
- 中英文页面分别使用 `site/assets/share-zh.png` 和 `site/assets/share-en.png`。两张 1200 × 630 封面使用首屏模拟项目的就绪画面。修改首屏时核对项目、端口、模拟标记和宣传语。所有锚点共享各自语言的 Open Graph 和 Twitter Card 封面。
- 下载入口 `#download` 展示版本与升级提示，`#installers` 按芯片列出发布清单里的安装包，未发布的架构不提供 DMG 和校验文件下载。仅在有公开安装包时显示 `#first-run` 指引。复测两个架构的校验文件名、签名与公证说明，并从首次使用指引跳到导入和启动演示。

## 下载状态

本地 DMG 的存在不代表已公开发布。`record-release.mjs` 登记本地候选时使用 `published: false`，展示测得的体积与签名状态，并提供源码构建入口。

当前 v0.1.12 的 Apple Silicon 与 Intel 包已在 GitHub Releases 公开。每个 DMG 与对应校验文件经过公开下载验证后，`site/release.json` 中相应 build 才设为 `published: true` 并填写准确 URL；官网逐架构展示入口、体积、SHA-256 和签名状态。Intel 文件名为 `_x64.dmg`，其清单架构为 `x86_64`。

DMG 应存放在 GitHub Releases。完成上传并核对公开文件后，按 [Release 分发说明](RELEASING.md)填写准确 URL，将 `published` 改为 `true`，再部署官网。不要仅为显示下载按钮而更改状态，也不要把 ad-hoc 签名写成已通过 Apple 公证。

## 仓库 About 信息

网站部署完成后，可将 GitHub 仓库侧栏的 Website 设置为已验证可访问的 Pages 地址。Description 建议：

> Local project and dev service manager for macOS. Discover projects, open editors, run services, and inspect ports and logs. Built with Tauri and Rust, with a local CLI and an Agent Skill.

Topics 可按实际能力填写：

```text
desktop-app developer-tools local-development macos dev-server
process-manager mcp mcp-server model-context-protocol rust tauri react typescript
```

这些字段需要在仓库设置中单独保存；本地文件不会自动修改远端 About、Topics 或 Pages 设置。
