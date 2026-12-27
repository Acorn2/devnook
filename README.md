<p align="center">
  <img src="apps/desktop/public/devnook.svg" width="80" height="80" alt="DevNook" />
</p>

<h1 align="center">DevNook</h1>

<p align="center"><strong>给 Mac 开发者的开源本地开发工作台</strong></p>
<p align="center">简体中文 · <a href="README.en.md">English</a> · <a href="https://acorn2.github.io/devnook/#try">在线体验</a> · <a href="#核心功能">全部功能</a> · <a href="#cli-与-ai-助手">AI 接入</a> · <a href="#快速开始">从源码运行</a> · <a href="LICENSE">MIT</a></p>

**DevNook 把代码项目、启动命令、运行日志和监听端口放在一个 Mac 应用里。** 扫描已有项目，或让 AI 助手整理服务配置。以后想跑某个项目，选中保存的启动方案，核对后确认，就能按依赖顺序启动数据库、API 和前端，无需先打开 IDE。

切回项目时，可以直接打开仓库、产品主页和常用后台。用菜单栏查看运行中的服务，或从任意应用唤起快速启动，按项目名或端口找到入口。

**下载 v0.1.15 · macOS 12+**　[Apple Silicon](https://github.com/Acorn2/devnook/releases/download/v0.1.15/DevNook_0.1.15_aarch64.dmg) · [Intel Mac](https://github.com/Acorn2/devnook/releases/download/v0.1.15/DevNook_0.1.15_x64.dmg) · [发布说明与校验文件](https://github.com/Acorn2/devnook/releases/tag/v0.1.15)

[![模拟启动 PostgreSQL、Meridian API 和前端，逐个显示就绪状态、监听端口和日志](site/assets/launchpad-zh.gif)](https://acorn2.github.io/devnook/#try)

*上图是官网模拟的启动流程，使用虚构项目。点击动图可以自己操作，网页不会执行命令。*

## 为什么做 DevNook

隔了两周再打开一个项目，可能得先找目录，翻 README，确认后端用哪个环境，再弄清是谁占了 3001。DevNook 把这些信息留在项目旁边。平时照常用喜欢的编辑器写代码，需要启动、查日志或停服务时，回到同一个入口。

**v0.1.15 新增**　新增「存储空间」页面与只读 CLI `devnook disk scan`，按项目分组排查已登记项目内的 `.tmp`、`.deriveddata` 和 `.next/cache`，默认仅移入废纸篓并自动保护交接文档、工具链、Git 已追踪文件与运行中项目；支持侧栏、菜单栏与严重低空间 Dock `!` 三层提醒及可配置阈值。同时精简「AI 集成」与项目服务中的 AI 指令文案。[查看 v0.1.15 发布说明](docs/releases/v0.1.15.md)

### 第一次用 DevNook

1. 根据芯片核对 DMG 校验值，Apple Silicon 对照 `SHA256SUMS`，Intel 对照 `SHA256SUMS-x86_64`。将 DevNook 拖入「应用程序」。两个安装包均采用 ad-hoc 签名，尚未完成 Developer ID 签名和 Apple 公证，首次打开可能被系统阻止。[查看校验说明](docs/releases/v0.1.15.md)
2. 点击「扫描项目」，选择代码目录，在候选列表中导入一个熟悉的项目。进入「服务」，核对建议的启动命令、工作目录和预期端口，保存配置。
3. 确认启动，查看实际监听端口和日志。如果要一起启动多个服务，设置好依赖和就绪检查，在「服务管理 → 启动方案」保存组合。下次直接预览并确认。

## 核心功能

### 项目管理

选择一个代码目录，预览扫描结果和子模块，只导入需要的项目。按名称、路径、技术栈、分类或监听状态筛选，给常用项目加星，也可以一次整理整个分类。

- 在卡片、紧凑列表和表格之间切换。为不同项目指定 VS Code、Cursor、JetBrains 等已安装应用，或直接打开终端、Finder 和 HTML 快捷页面。
- 在「全部项目」或「已收藏」选择「最近使用」。通过 DevNook 打开开发应用、终端、项目页面或链接，以及托管服务启动后首次就绪，都会更新本机使用时间。[查看排序规则](docs/USAGE.md#最近使用排序)
- 在编辑项目时添加代码仓库、成品主页，以及部署控制台、设计稿或商店后台等自定义链接。保存后可从项目卡片打开，也可按 **⌘K** 搜「项目名 部署」。[查看项目链接用法](docs/USAGE.md#代码仓库与产品主页)
- 「服务」入口统计已配置服务和去重后的待配置建议。悬停或用键盘聚焦就能预览。服务数与当前监听端口分开显示，未保存的 AI 预览和外部监听不计入服务数。

<details>
<summary>查看项目库、扫描预览与服务建议</summary>

![项目库中的技术栈、分类与监听端口](site/assets/projects-dark-zh.png)
![导入之前预览项目与组件](site/assets/scan-dark-zh.png)
![核对启动建议中的命令与工作目录](site/assets/launch-suggestions-dark-zh.png)

</details>

### AI 项目接入

让 Codex、Claude Code 等支持 Skill 的助手核实命令、目录和端口。授权后，助手可以直接保存核实过的服务配置，补齐空白的代码仓库和成品主页。保存配置无需在桌面再次确认，启动服务仍需单独确认。

可登记单个项目、接入整个目录，或只同步选定的已登记项目。如需自己逐项选择，可以明确要求桌面审阅。[查看安装步骤和示例指令](#cli-与-ai-助手)

### 全局快捷启动

在主窗口按 **⌘K** 快速启动。DevNook 在菜单栏运行时，可从任意应用按 **⌃⌘K** 唤起同一搜索。搜项目、服务、方案、页面、外部链接、路径、PID 或实际端口，可用空格组合关键词，例如 `shop 3001`。选中启动方案并回车打开预览，确认后才会执行。

### 服务与日志

为每个服务保存命令、工作目录、预期端口和就绪条件。查看当前运行状态、实际监听端口、可用的常驻内存和累计 CPU 时间。启动或重启前检查端口冲突。已核验的网页入口可以直接打开。

从运行记录搜索标准输出与错误日志。外部终端或 IDE 启动的监听独立显示，关联项目不会接管进程或导入旧日志。

<details>
<summary>查看运行详情、服务日志和端口归属</summary>

![托管服务详情与实际监听地址](site/assets/service-api-dark-zh.png)
![查看指定运行的日志](site/assets/service-logs-dark-zh.png)
![从端口反查项目和进程](site/assets/ports-dark-zh.png)

</details>

### 启动方案与现场恢复

在「服务管理」里把同一项目或跨项目的服务组成一份启动方案。DevNook 自动展开依赖，等上游就绪再启动下游。已经就绪的实例可以复用，失败回滚仅针对本次新建的实例。

可在依赖图中追溯上游。工作台会在主窗口可见时记住最近三组已就绪的托管服务。点击「恢复现场」，勾选要继续开发的部分，预览哪些服务会复用、哪些依赖需要补启，再确认恢复。[恢复条件与限制](docs/USAGE.md#恢复开发现场)

### 菜单栏快捷面板

点击菜单栏的 **N**，查看运行中、异常和收藏项目的服务。搜索名称或端口，进入详情，打开已核验的网页，或正常停止托管服务。启动和重启会回到主窗口确认。

支持状态筛选和复制监听地址。关闭主窗口后面板仍可用。退出桌面应用会关闭面板和全局快捷键，已启动的服务继续运行。

<details>
<summary>查看启动方案与菜单栏面板</summary>

![依赖顺序与服务运行状态](site/assets/plans-dark-zh.png)
<img src="site/assets/tray-dark-zh.png" width="396" alt="DevNook 菜单栏面板" />

</details>

### 端口与进程

遇到 `EADDRINUSE`，到「端口管理」搜索 `3001`，找到进程、工作目录和关联项目。若归属托管服务，直接查看这次运行的日志。返回时保留搜索和选中项。

外部进程只有在身份和归属可核验且满足停止条件时才能请求停止，操作前还要输入 PID。未知归属只读。[观看端口排查](https://acorn2.github.io/devnook/#demo-ports)

### 存储空间与临时目录清理

打开「存储空间」或按 **⌘K** 搜索「存储 / 磁盘 / 清理」，盘点已登记项目内的 `.tmp`、`.deriveddata` 与 `.next/cache`。按项目分组折叠，默认隐藏小于 1 MB 的零碎项，并自动保护 `.tmp/handoffs`、`.tmp/goals`、`.tmp/toolchain`、Git 已追踪文件、符号链接及有运行中托管服务的项目。

- 清理默认且仅支持「移入废纸篓」，执行前预览并复核路径、修改时间、文件数、体积、Git 与运行状态；完成后可直接打开废纸篓或查看跳过/失败明细。
- 磁盘余量检查使用轻量 `statvfs`：低空间时在侧栏与菜单栏提示，严重告急时可选在 Dock 图标显示 `!`。全部阈值可在「设置 → 界面偏好 → 存储空间提醒」自行调整。
- CLI 可用 `devnook disk scan --json` 只读检查当前余量与待清理项。

### 后台任务发现

以前让助手设置过每日生成报表的脚本？在「后台任务」里搜项目名、脚本或执行周期，核对触发规则、命令摘要和配置文件位置。可查看路径缺失、解析错误和可用的上次退出状态。

只读检查用户及第三方 launchd 配置和当前用户的 Cron。不扫描系统自带任务目录或其他用户的 Cron，不运行脚本，不改写调度。仅保存在某个 AI 工具内部的自动化不在此范围。[查看具体目录](docs/USAGE.md#后台任务)

### Mac 体验与本地存储

支持 Apple Silicon 和 Intel Mac、简体中文与英文、浅色与深色主题。项目与配置存放在本机，敏感环境变量交给 macOS 钥匙串。[数据与进程控制](#数据与进程控制)

可选浅色「初雪」或深色「雨夜」，默认关闭，支持单独调节速度、强度和不透明度。

## 实操演示

[扫描并导入项目](https://acorn2.github.io/devnook/#demo-projects) · [启动服务并查看日志](https://acorn2.github.io/devnook/#demo-services) · [排查端口 3001](https://acorn2.github.io/devnook/#demo-ports) · [按依赖启动多个服务](https://acorn2.github.io/devnook/#demo-plans)

以上桌面短片均使用示例数据，提供中英文字幕。[浏览官网全部功能](https://acorn2.github.io/devnook/#capabilities)

## 项目识别范围

可识别 JavaScript / TypeScript、Java / Kotlin、Python、Rust、Go、.NET、PHP、Ruby、Dart / Flutter、Swift 和 C / C++ 等工程线索。支持读取 pnpm、Maven、Gradle、Cargo、uv 和 Go 等工作区或模块声明。

发现工程不保证能推断启动命令。扫描聚焦本机服务和开发服务器，明确的纯移动端、桌面 GUI 或游戏客户端会被过滤。自定义目录可定点扫描或深度补扫，动态入口需手动核对。[扫描规则](docs/scanner-features-plan.md) · [服务识别边界](docs/service-eligibility-plan.md)

## 常用快捷键

| 位置 | 快捷键 | 操作 |
| --- | --- | --- |
| 菜单栏 | ⌘F / ↑ ↓ / 回车 | 搜索、选择服务、查看详情 |
| 任意应用 | ⌃⌘K | DevNook 运行时唤起快速启动，可更换或停用 |
| 主窗口 | ⌘K / ⌘F / ⌘, | 快速启动、当前页面搜索、设置 |
| 菜单栏 | ⌘↵ / ⌘C | 进入启动或重启确认、复制所选监听地址 |
| 快速启动 | Esc | 退出搜索 |

## 快速开始

体验最新改动可从源码运行。Intel 包已在 Apple Silicon 上通过 Rosetta 测试，Intel 和 macOS 12 真机仍待验证。

### 1. 准备开发环境

| 依赖                     | 要求                               |
| ------------------------ | ---------------------------------- |
| macOS                    | 12 或更高版本                      |
| Xcode Command Line Tools | 提供 macOS SDK 与本机构建工具      |
| Node.js                  | 20.19+（20.x）或 22.12+            |
| pnpm                     | 10，具体版本由 `package.json` 固定 |
| Rust                     | stable 工具链，包含 Cargo          |

### 2. 从源码运行

```sh
git clone https://github.com/Acorn2/devnook.git
cd devnook
pnpm install --frozen-lockfile
pnpm tauri dev
```

`pnpm tauri dev` 会同时启动前端与原生桌面应用。单独运行 `pnpm dev` 仅用于浏览器界面预览，无法扫描本机项目、管理服务或读取系统进程。

从源码打开应用后，按上面的[首次使用步骤](#第一次用-devnook)导入自己的工程。批量导入会先显示本次导入的项目。更多操作见[使用指南](docs/USAGE.md)。

## CLI 与 AI 助手

### 用 AI 登记项目

- 在新版 DevNook 的「AI 集成」为 Codex、Claude Code 或通用 Skill 目录安装 [devnook-register 2.5.1](skills/devnook-register/SKILL.md)。升级后重新加载 Skill，确认桌面和 CLI 连接同一个支持补齐链接的 Core。脚本需要 Node.js 20+。[安装与 CLI 探测](skills/devnook-register/references/cli-and-schema.md)

**首次登记一个项目**，在目标项目的 AI 会话里发送下面的请求。

> 用 devnook-register 检查当前项目的前端、API 和 HTML 页面。核实命令、工作目录、端口和项目外部链接，直接保存有依据的配置并报告跳过项，不执行项目命令，不启停服务。

<details>
<summary>展开补齐链接、修复配置、批量接入和指定项目同步示例</summary>

**只补齐项目链接**，适合服务已经配置好的项目。

> 用 devnook-register 补齐当前项目空白的代码仓库和成品主页。核对 Git 远端、项目清单和 README，直接保存有明确依据的地址，保留已有地址和服务配置。

找不到明确来源时，字段保留为空。手动清空并保存的字段也会保留。本地开发地址不会作为成品主页填入。

**修复启动配置**，例如项目已经换了包管理器。

> 用 devnook-register 核对当前项目的已有服务。只修正有依据的错误字段，保留服务 ID、个人偏好和敏感变量引用。核对差异后直接保存并回读，不执行项目命令或启停服务。

**[接入整个目录](docs/PHASE-3.md#目录批量接入)**。在「AI 集成 → 批量接入」选择目录，使用生成的指令，明确范围。

> 用 devnook-register 盘点所选目录下的项目，核实各自的本地服务，只补缺失项。核实后直接登记并回读，不执行项目命令或启停服务。

**[只同步指定项目](docs/PHASE-3.md#指定多项目同步)**。在「多项目同步」勾选已有项目，复制含确切路径的指令给助手。

> 仅同步已勾选的项目，不扫描父目录。补充遗漏服务，按 ID 和版本修正错误字段。保留个人偏好，直接保存核实的变更并报告跳过项，不执行项目命令或启停服务。

助手会回报保存和跳过结果。启动服务需要独立确认。目录批量接入用于补缺，修改已有服务时使用指定项目同步。

</details>

Skill 跳过 `.env` 和凭据文件。使用私有代码前请检查 AI 客户端的数据设置和项目访问范围。

### CLI

CLI 与桌面共享本机引擎、配置和运行记录，适合终端查询与脚本集成。

支持内置 CLI 的新版 macOS 应用可直接运行 `/Applications/DevNook.app/Contents/MacOS/devnook-desktop --help`。如果安装在其他位置，请替换为应用包内可执行文件的绝对路径。也可从源码构建独立的 `devnook`：

```sh
pnpm build:cli
./target/debug/devnook --help
./target/debug/devnook project list
./target/debug/devnook service list
./target/debug/devnook ports
./target/debug/devnook disk scan
./target/debug/devnook workspace list
```

CLI 还提供服务日志、启停、重启和启动方案管理，支持全局 `--json` 输出。会改变运行状态的操作遵循预览和确认流程；具体命令见 [CLI 使用说明](docs/PHASE-3.md#cli)。

## 数据与进程控制

- **扫描只读。** 不执行项目脚本、不安装项目依赖、不读取 `.env`，也不跟随符号链接；导入前先预览候选。
- **数据留在本机。** SQLite 保存项目与普通配置；敏感环境变量存入 macOS Keychain，数据库仅保存引用。运行日志按已登记的敏感值脱敏并限量保存。
- **执行需要确认。** 保存配置不会启动命令。启动与重启使用绑定配置版本的短期确认；端口冲突会阻止启动。
- **外部进程保持独立。** 关联项目不代表接管进程。停止外部服务需要核验身份并输入 PID 确认，仅发送 SIGTERM；强制停止仅用于另行确认的托管实例。
- **关闭窗口后继续运行。** 独立 Core 与 runner 维持已启动的服务和日志；DevNook 不安装 LaunchAgent。没有活动服务且客户端闲置后，本机引擎可自行退出。

默认数据目录为 `~/Library/Application Support/com.devnook.desktop/`。端口状态来自实际 TCP 快照，“未检测到监听”不代表项目已停止，读取失败会显示状态不可用。本机 IPC 以当前 macOS 用户为信任边界，不提供多用户隔离或远程管理。更多说明见[使用指南](docs/USAGE.md#数据与边界)。

## 常见问题

**没有监听端口，服务一定停了吗？** 后台 Worker 可能从不打开 TCP 端口。请结合运行状态和日志判断。读取失败会单独提示。

**扫描漏掉项目怎么办？** 选择更具体的目录，开启深度补扫，或直接登记目录并添加启动命令。也可以让 AI 助手整理一份预览。

**只想启动前端，为什么还出现 API？** 启动方案会列出依赖及其就绪条件。确认前可以核对哪些服务要启动、哪些会复用。

## 开发与验证

```sh
pnpm check
pnpm format:check
pnpm test:ui
pnpm build
pnpm check:rust
pnpm test
```

完整 Rust 集成测试还需要 **Python 3 和 JDK**，并使用隔离数据目录与测试进程。仓库包含 macOS GitHub Actions 工作流，覆盖类型、格式、界面数据测试、Rust 测试、CLI 与原生桌面构建。

<details>
<summary>构建 Release DMG（Apple Silicon）</summary>

```sh
pnpm tauri build --no-bundle
APPLE_SIGNING_IDENTITY=- CI=true pnpm tauri bundle --bundles app,dmg
node scripts/record-release.mjs
```

应用输出至 `target/release/bundle/macos/DevNook.app`，DMG 与校验和位于 `target/release/bundle/dmg/`。Release profile 已启用链接优化与符号裁剪；上述命令使用本机 ad-hoc 签名，不代表已完成 Developer ID 签名或 Apple 公证。完整验证与分发步骤见 [Release 说明](docs/RELEASING.md)。

</details>

<details>
<summary>构建本地 Debug 应用</summary>

```sh
pnpm tauri build --debug --bundles app
codesign --force --deep --sign - target/debug/bundle/macos/DevNook.app
codesign --verify --strict --deep target/debug/bundle/macos/DevNook.app
```

输出位于 `target/debug/bundle/macos/DevNook.app`。这里使用本机 ad-hoc 签名，用于开发验证；它不等同于 Developer ID 签名或 Apple 公证。Debug 包体积也不代表最终 Release 安装包体积。

</details>

### 代码结构

```text
apps/
  desktop/
    src/              React + TypeScript 界面
    src-tauri/        Tauri 原生适配层
  cli/                独立 CLI 与桌面内置 CLI
crates/
  devnook-core/       扫描、存储、进程、服务与依赖编排
site/                 中英文静态官网
scripts/              本机构建、官网生成与检查
docs/                 使用说明、设计与开发记录
```

技术栈为 **Tauri 2、React 19、TypeScript、Rust 和 SQLite**。业务逻辑集中在 Core，桌面与 CLI 负责展示和调用；架构细节见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 文档

官网可通过 `pnpm site:build` 构建、`pnpm site:check` 检查，并以 `pnpm site:preview` 在本机预览；部署流程见 [GitHub Pages](docs/GITHUB-PAGES.md)。

| 文档                                                                      | 内容                                           |
| ------------------------------------------------------------------------- | ---------------------------------------------- |
| [使用指南](docs/USAGE.md)                                                 | 项目扫描、应用选择、服务操作、外观、语言与升级 |
| [服务托管](docs/PHASE-2.md)                                               | 生命周期、就绪检查、日志与进程身份             |
| [启动方案、CLI 与 Agent Skill](docs/PHASE-3.md)                                   | 依赖编排、命令行与项目登记                |
| [扫描设计](docs/scanner-features-plan.md)                                 | 工程清单、模块声明与扫描限制                   |
| [服务识别边界](docs/service-eligibility-plan.md)                          | 服务、开发服务器与客户端的区分                 |
| [架构](ARCHITECTURE.md) · [技术栈](TECH-STACK.md) · [界面设计](DESIGN.md) | 工程结构与设计约定                             |
| [开发记录](docs/DEVELOPMENT-PLAN.md)                                      | 已实现功能、实际验证和已知限制                 |

## 参与贡献

欢迎提交可复现的 Bug、项目识别样例、翻译修正和功能建议。

- **报告问题：** 提供 macOS 版本、芯片架构、DevNook 版本、复现步骤和预期行为；日志与截图请先移除敏感信息。
- **改进识别规则：** 提供最小工程清单、目录结构及预期结果；不要附带真实密钥、`.env` 或私有源码。
- **提交代码：** 围绕单个问题修改，补充相关验证；新增行为先通过 [Issue](https://github.com/Acorn2/devnook/issues) 讨论，并同步维护中英文 README。

进程控制与扫描规则是项目的重要边界。请保留只读扫描、显式执行确认、进程身份核验和隔离测试，不以自动强杀或放宽权限替代问题修复。

## 许可证与致谢

DevNook 采用 [MIT License](LICENSE)。第三方依赖保留各自许可证，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

项目在产品研究中参考了 CodeDeck、Runbox 和 localhost，研究记录与复用边界见[参考研究](docs/REFERENCE-RESEARCH.md)。当前实现未引入这些项目的源码或视觉资产。
