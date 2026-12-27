# DevNook 实施记录

## 轻量目录登记与项目快捷页面（2026-12-08）

- 本地 CLI 与桌面扫描入口可显式登记无清单的目录。Core 核验绝对目录后按规范路径复用档案，保留已有偏好、组件、识别证据和快捷页面。登记只处理目录元数据。
- 页面保存在现有项目 JSON 中。旧档案缺少 `pages` 时读取为空。项目资料编辑、重扫导入和重复登记均保留页面。SQLite `user_version` 仍为 3，Core UDS 仍为 v10。三个本地写 RPC 走原有串行授权与审计。MCP 项目查询可读取页面，登记、写入和打开保持本地权限。
- `LOCAL_HTML` 在保存和打开时核验项目内相对路径、常规 HTML 文件和逐段符号链接。打开优先使用 macOS 默认 HTTP 浏览器的 Bundle ID。`SERVICE_PATH` 核验同项目未归档服务与路径，打开时重新比对实际监听地址、PID 和指纹，再拼接同源子路径。关联服务未监听时直接报错。两类打开操作均使用固定的系统命令参数。
- 桌面三种项目视图和单项目服务页提供快捷入口，项目编辑弹窗可新增、编辑、打开与删除页面，支持在项目目录内选取 HTML 文件。新增控件使用现有主题变量和双语词典。`docs/PHASE-3.md` 记录 CLI 入口与返回格式。

### 实际验证

- 前端与格式化：`pnpm check`、`pnpm format:check`、`pnpm test:ui`（50 项全通过）、`pnpm build` 通过（Vite 提示主 JS chunk 超过 500 kB）。
- Rust 检查与全量测试：`sh scripts/rust-local.sh cargo fmt --all -- --check`、`pnpm check:rust`、`pnpm build:cli`、`pnpm test` 全部通过（全工作区 127 passed、0 failed、5 个内部 fixture ignored）。
- 覆盖范围：含 `devnook-core` 轻量目录登记、旧 v3 数据兼容、重扫/编辑/重复登记保留 `pages`、路径穿越与逐段符号链接拒绝、同项目未归档服务约束、旧 v10 Core 兼容回退提示、以及 `devnook-cli` CLI 端到端与 MCP 权限边界（修正了集成测试中 `list_projects` 的 `structuredContent.projects` 字段断言后通过）。
- 未覆盖项：未重新打包或重启当前运行中的旧版 `.app`；桌面真机视觉布局、原生文件选择器交互和 macOS 默认浏览器实际拉起尚未手工验收。全部测试均使用隔离临时目录，宿主机旧 DevNook 进程、真实用户数据目录及 `target/latest/` 均未触碰。

### 本机重新打包与安装（2026-12-08）

- 以当前工作区构建 DevNook 0.1.10 Apple Silicon Release。DMG 输出至 `target/local-install/release/bundle/dmg/DevNook_0.1.10_aarch64.dmg`，共 5,028,209 字节。SHA-256 为 `a4afbb74cd6c714816bd8a260e62196be7b6855db6ca549e6b116dd7f837f579`。签名为本机 ad-hoc。已公开的双架构资产和站点发布清单保留原值。
- `pnpm check`、前端与 Rust 格式检查、`pnpm test:ui`（50 项）、登记脚本测试（8 项）及 `cargo test --release --workspace --locked`（127 项通过、5 个内部 fixture 忽略）通过。DMG 镜像、SHA-256、只读挂载、Applications 链接及包内应用签名通过验证。包内 Core 在隔离目录完成 v10 握手、轻量目录登记、HTML 快捷页面保存与回读。
- `/Applications/DevNook.app` 从 0.1.9 更新至本地构建。原生窗口显示后台已连接，实际打开扫描弹窗并核对「登记当前目录」按钮。原 GUI 正常退出，旧安装副本移入废纸篓。安装时先保留原 Core 和两个 `READY` 的托管实例。
- 用户授权短暂停机后，经 Core 正常停止 `library` 和 `cli`，核对旧进程组退出后正常关闭旧 Core。重开 `/Applications/DevNook.app`，确认私有 UDS 由安装包内的新 Core 持有。两项服务按原配置版本重新取得启动确认，并由包内 runner 恢复为 `READY`。`library` 实际监听 `127.0.0.1:4318`。以只读方式确认新版 Core 从真实项目库返回 `pages` 字段。旧调试包经进程引用检查后移入废纸篓。

## Intel Mac 发行与有条件的后续计划（2026-11-14）

用户确认本次补齐 Intel DMG 并验证；未来 Windows 等较大投入根据开源项目的实际采用、反馈和维护资源评估。

- 在项目隔离 Rust 工具链中安装 x86_64 标准库，使用已有 Clang / SDK 和 Tauri 构建独立 Intel Release。固定路径为 `target/x86_64-apple-darwin/release/bundle/`，DMG 沿用 Tauri 的 `_x64.dmg` 名称，不覆盖现有 arm64 包。
- Intel `.app` 为 15,962,779 字节，DMG 为 5,182,582 字节（5.18 MB），SHA-256 为 `f1a31777918ed089878d95c13909e05bbe3f08e6e10389ca797ff2fb60c136ad`；macOS 12.0 / x86_64 / ad-hoc / 未公证。
- 发布清单改为同版本的逐架构 builds；独立纯函数校验版本、架构、唯一性、签名与下载文件名，登记候选保留另一架构的公开事实。官网复用原下载区样式，分别展示 Apple Silicon / Intel Mac 的体积、下载和 SHA-256；未公开构建保持源码入口。
- 向既有 v0.1.0 追加 Intel DMG 和 `SHA256SUMS-x86_64`，公开下载逐字节摘要与本地及 GitHub digest 一致。原 ARM 资产的 ID / 大小 / 摘要完全不变，标签不改写；构建时 apps / Core / CLI 业务源码与既有 v0.1.0 一致，前端构建记录仍为 `index-CmHPNo5Y.js`。
- 更新中英文 README 的双架构入口与候选计划：Windows、Linux、更深 IDE 集成和 macOS 发行兼容性。计划无固定排期，不设置 Star 阈值，依据实际采用、可复现反馈、社区贡献和维护资源决定。两版原有 7 个命令代码块保持，链接和锚点检查通过。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| Intel 构建 | `MACOSX_DEPLOYMENT_TARGET=12.0 pnpm tauri build --target x86_64-apple-darwin --no-bundle` 及独立 app / DMG bundle 成功，无新增业务依赖或协议 / 数据库变更 |
| 包完整性 | `lipo` / `file` 确认为 x86_64，`vtool` 最低系统 12.0；codesign strict / deep 和 hdiutil verify 通过。只读挂载后主程序、Info.plist、ICNS 与固定输出完全一致，Applications 链接存在，镜像正常卸载 |
| x86_64 全量测试 | Rosetta 下 `cargo test --release --workspace --target x86_64-apple-darwin --locked`：79 passed、0 failed、5 ignored（内部 fixture） |
| 首次失败与复核 | 首次与打包并行时，子进程 PID 文件读取存在启动竞态，改为等待实际标记并保留身份 / 停止断言，未修改业务就绪定义。Python 项首次在测试配置的 4 秒内未就绪；独立复核和完整回归通过，未调整生产或测试超时。ARM 上对应子进程测试也通过 |
| 原生窗口 | localhost 新增不参与 Start All 的 `intel-desktop-qa`。确认 Intel GUI PID 13588、窗口 131677 为 1280×800；screenshot 回读已有项目和后台已连接，仅作只读检查，随后只停止本轮 GUI |
| 数据目录修正 | Release GUI 不采用 DEVNOOK_DATA_DIR，该变量仅 Debug GUI 生效。原先“GUI 已隔离”的假设已纠正，正式窗口只读连接原 Core；未导入、保存配置或操作用户服务。业务回归全部使用临时 Core / CLI 数据 |
| 站点与记录 | `pnpm site:build` / `pnpm site:check` 通过，8 项发布测试和 66 个站点引用有效；覆盖双架构、混合公开状态、错误链接、重复架构和候选合并。Rust 格式、修改文档及站点的 Prettier、git diff 空白检查通过 |
| 响应式与主题 | 中英 × 浅暗 × 320 / 375 / 414 / 768 / 1024 / 1280 / 1440px 共 28 项通过。展开两个 SHA-256 后仍无横向溢出，两条下载链接准确、按钮高度至少 44px、截图解码正常；桌面和手机的四张代表性渲染已回读。首次脚本等待未进入视口的懒加载图导致超时，改为仅在验收页面触发 eager 后通过，不修改产品懒加载策略 |
| 线上发布 | 发行与 README 改动提交为 `dc0695db49576757614a2cb986af426524e0f42c`；[Pages 43592077541](https://github.com/Acorn2/devnook/actions/runs/43592077541) 构建 / 部署成功。中英 HTML 返回 200 且与本地构建逐字节相同，均含两架构下载和准确校验值，24 项静态资源返回 200；线上浏览器验证双架构入口、语言跳转和主题重开记忆通过 |
| 远端文档与资产 | GitHub API 读回两版 README，与本地一致，包含候选计划及 Intel 入口；latest Release 保持 v0.1.0，四项资产和双语发布说明准确。并行服务页的七个源文件指纹保持，相关开发记录附录未进入本轮提交 |

Core 65870、runner 95832、服务 95836 / 95880 的 PID / PGID / 启动时间和路径在本轮原生检查后不变，既有 site-preview 保持。Intel 硬件、旧 macOS 真机与 Apple 公证仍未验收，不用 Rosetta 结果替代。原生截图仅保留在本机临时目录，不进入公开截图资源。

工作区出现另一路服务页界面改动，本轮不覆盖或提交这些内容；Intel 包在其出现前已构建。检查日志、公开资产副本和网页验收记录位于 `.tmp/intel-macos-20261114/`。本轮原生 QA 服务保持停止，不参与 Start All，并移除无效的 Release 数据目录环境变量。浏览器验收会话已结束；Ego Lite 提示可更新，本轮未升级。

## v0.1.0 Release 与官网公开发布（2026-11-14）

用户明确授权通过 GitHub CLI / API 部署官网、配置 About / Topics，并发布 v0.1.0、上传最新 DMG 与校验文件；保留现有后台和服务。

- 从 GitHub 官方 Release 下载 arm64 CLI 2.104.0 至忽略目录，校验官方 SHA-256 后使用。设备登录由用户在 Chrome 完成，确认账号为 Acorn2；认证由系统凭据存储维护，未将 Token 写入项目或 hosts 配置。
- 保存英文仓库介绍和 13 个符合已实现能力的标签，不标注尚未支持的 Windows / Linux。官网链接在部署并确认可访问后再写入 About。
- 创建 annotated tag `v0.1.0`，指向通过远端 CI 的源码 `4225ba51f0f91274f9a62e863c0aac40a74e5bb0`。发布 `DevNook v0.1.0` 并标为 Latest，附中英文说明；上传固定输出 DMG 与 SHA256SUMS，未重打包或覆盖正在使用的应用。
- `.app` 14,911,803 字节，DMG 4,695,106 字节（4.70 MB），Apple Silicon / macOS 12+，ad-hoc 签名、未 Developer ID 签名或 Apple 公证。发布说明如实记录平台、签名、校验与使用入口，不将编译模式等同于公证。
- 公开资产重新下载后确认大小、字节摘要与本地文件一致，GitHub 资产摘要也一致；SHA-256 为 `307618b4cdc418ab43d8dd818eb1205c8d69d25d6cce397e430f0e15ed9a2cc7`。随后更新 `site/release.json` 的公开状态、两版 README 下载入口与分发说明。
- GitHub Pages 已通过 API 启用 `workflow` 构建，HTTPS 强制开启。发布配置进入 main 后手动运行工作流，保留后续仅手动发布的规则。

### 实际验证

- 既有源码的 GitHub CI `43587477959` 已成功，包含 macOS 检查、测试、CLI 与原生构建。
- 最新本地 `.app` 的 `codesign --verify --strict --deep`、DMG 的 `hdiutil verify` 通过，Info.plist 为版本 0.1.0 / 最低系统 12.0；DMG 与 SHA256SUMS 的公开下载及 GitHub digest 全部核对一致。
- 公开状态更新后 `pnpm site:build`、`pnpm site:check`（3 项发布状态测试、66 个站点引用）和修改文档 / 清单的 Prettier 检查通过；两语言页面均包含准确 DMG 地址与 SHA-256，无未发布提示。README 原有命令代码块逐字保持，60 处本地文件引用有效，`git diff --check` 通过。
- 官网部署工作流 [43589081590](https://github.com/Acorn2/devnook/actions/runs/43589081590) 的 build / deploy 均成功，部署源码为 `ec5ba5293b4c694c2d6a899aab51f7453559f5cc`。中文首页与 `/en/` 均返回 HTTP 200，HTML 与本地生成结果逐字节一致；20 张功能截图、Logo、CSS 和两个 JS 共 24 项静态资源全部返回 HTTP 200。
- 官网可访问后，保存并读回 About Website `https://acorn2.github.io/devnook/`、实际介绍和 13 个 Topics。Release latest 接口返回 v0.1.0、非草稿 / 非预发布及两个资产；双语 README 增加已上线官网入口。
- 比较任务前后只读进程信息：Core 65870、runner 95832、服务 95836 / 95880 的 PID / PGID / 启动时间与可执行路径一致。本轮不修改业务实现、CI/CD 文件或本机服务配置，不停止、重启现有后台或服务。
- 检查记录和临时 CLI 位于 `.tmp/github-release-20261114/`，不进入提交。线上采用 CLI / API / HTTP 验证，未再调用已停止的电脑操作会话；没有重复浏览器布局验收，旧 macOS / Intel 与公证状态仍遵循发布说明的限制。

## GitHub 首次提交前核查（2026-11-14）

用户授权：核查当前项目，通过后提交并推送至 `Acorn2/devnook`。本轮没有发布 Release 或安装包。

用户进一步确认只推源码：Pages 取消 `push` 触发，仅保留手动发布；常规 CI 增加官网构建和检查。部署说明同步更新，不启用 Pages、不触发发布工作流，也不修改仓库设置。

- 核对当前分支 `main`、远端地址及首次提交状态；尊重现有应用、图标、官网与文档的本地成果，不改业务实现。
- 匿名化开发记录中一处个人目录，第三方说明中的旧括号图标描述同步为当前 N 标志。发布候选不含依赖目录、构建产物、安装包、临时文件、真实环境配置或数据库。
- 对候选文件进行密钥、私钥、凭证 URL 与个人路径的静态模式扫描。命中项逐一核对为隔离测试用合成凭证或原始需求文档的 `/Users/user` 占位路径，未发现真实密钥；此检查不构成完整安全审计。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 前端 | `pnpm check`、`pnpm format:check`、`pnpm test:ui`（11 项）、`pnpm build` 通过 |
| Rust / 原生 | `cargo fmt --all -- --check`、`pnpm check:rust`、隔离数据目录下的 `pnpm test` 全工作区测试、`pnpm build:cli`、`pnpm tauri build --debug --no-bundle` 全部通过。ignored 项为既有内部子进程 fixture，没有失败 |
| 官网 / README | `pnpm site:build`、`pnpm site:check` 通过，包含 3 项发布状态测试与 66 个本地站点引用；两版 README 的 70 处本地链接 / 图片 / 锚点通过，README 与站点源码 Prettier 检查通过 |
| 依赖审计 | `pnpm audit --prod --json` 返回 0 项已知漏洞。仅覆盖该次注册表查询支持的生产 JavaScript 依赖，不等同于 Rust 依赖或完整供应链审计 |
| 工作流 / 排除项 | 两份 GitHub Actions 工作流通过 `actionlint`；`git check-ignore` 确认 `.tmp/`、`target/`、`node_modules/`、`.env` / `.env.local` 与数据库不进入首次提交 |
| 服务保全 | 只读 `ps` 确认原 Core 65870、runner 95832、服务进程 95836 / 95880 仍在运行。测试只操作临时数据和测试进程，未重打包覆盖正在使用的 `.app`，未停止现有后台或服务 |

暂存内容的空白检查通过，唯独保留原始需求资料中既有的 5 处文本图表行尾空格，遵循不改原始需求文档的项目约束。

本地浏览器布局与交互沿用上一节实际验收记录，本轮没有重新操作界面；Safari / Firefox、Intel / 旧 macOS、线上 GitHub 渲染与远端 CI 尚未在本轮验证。检查记录位于忽略目录 `.tmp/github-preflight-20261114/`。

## 内折角 N 图标原生打包与 Dock 验收（2026-11-14）

用户确认使用本版图标，要求重新打包并打开应用查看真实 Dock 效果。

- 核对运行路径：旧 GUI 使用 `target/latest/debug/bundle/macos/DevNook.app`，Core / runner 使用 `target/debug/bundle/macos/DevNook.app`。Release 路径无进程 / lsof 引用，旧 DMG 未挂载；将旧 Release 产物暂存以供回退，再复用固定 Release 输出重新生成 `.app` / DMG。
- 初次 bundle 在仅配置 1024px 普通 PNG 时复现 `No matching IconType`。按 Tauri 打包器实现补齐由同一 SVG 生成的原生 `icons/icon.icns`，`tauri.conf.json` 同时配置 ICNS / PNG；原生尺寸族覆盖 16–1024px，ICNS 的 1024px RGBA 像素与已确认 PNG 完全一致。DESIGN 补充实际导出与打包约束。
- 完成最终 Release 构建与本机 ad-hoc 签名，生成固定的 `target/release/bundle/macos/DevNook.app` 和 `target/release/bundle/dmg/DevNook_0.1.0_aarch64.dmg`。`record-release.mjs` 更新 SHA256SUMS、实际体积和官网本地候选元数据，仍为 `published: false` / `url: null`；RELEASING 区分初始历史基线和当前产物。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 构建与打包 | 最终 `pnpm tauri build --no-bundle` 通过，包含 TypeScript / Vite production build；`APPLE_SIGNING_IDENTITY=- CI=true pnpm tauri bundle --bundles app,dmg` 通过。最终 `.app` 14,911,803 字节（14.91 MB），DMG 4,695,106 字节（4.70 MB） |
| 包签名与图标 | `codesign --verify --strict --deep`、`plutil -lint` 通过；包中 CFBundleIconFile 指向 `icon.icns`，与源 ICNS 字节一致，读取的 1024px 图像与选定 PNG 像素一致 |
| DMG 与元数据 | `hdiutil verify` 通过；只读挂载后 Info.plist、主程序、ICNS 与固定输出 `.app` 逐字节一致，Applications 链接存在，挂载包签名复验通过，随后正常卸载。DMG SHA-256 与 `site/release.json` / SHA256SUMS 一致 |
| 原生与 Dock | `/usr/bin/open -n` 从完整 Release 路径打开；确认新 GUI PID 58455。只读截图回读：真实窗口侧栏使用新 N、后台已连接，Dock 显示蓝青内折角 N；绿色大括号属于仍在运行的旧 GUI，没有清除缓存或重启 Dock |
| 服务保全 | 开工 / 打开后只读 v10 Core 快照完全一致：原服务配置版本、运行 / 历史、PID / PGID、runner 启动身份、停止标记、DEVNOOK TCP 监听均保持。原 Core 65870、runner 95832、服务进程 95836 / 95880 的启动身份未变，没有服务启停或配置写入 |
| 官网 | 更新发布元数据后 `pnpm site:build`、`pnpm site:check` 通过：3 项发布状态测试、两个语言路由及 36 个本地链接 / 资产通过 |
| 清理 | 新包 / DMG / Dock 通过后，核对字面量路径、包身份与运行引用，清理本轮旧 Release 回退 `.app`、旧 DMG 和旧校验文件；仍被旧 GUI / Core / runner 使用的 debug / latest 包保留至正常退出 |

CUA Dock 接口超时后停止该界面操作，改用 screenshot 技能的只读原生截图完成验收；没有使用 AppleScript / 私有 UI 自动化或更改系统设置。新版窗口保持打开供用户查看，未退出旧 GUI / Core / runner，没有提交、推送或公开发布。证据与只读快照位于忽略目录 `.tmp/icon-dock-20261114/`；原始截图保存在系统临时目录，仅将 Dock 局部用于交付。Intel / 旧 macOS 与 Apple 公证未在本轮验收。

## N 图标内折空间与小尺寸优化（2026-11-14）

用户确认：保留现有蓝青配色，强化 N 的独特性、空间收拢感与小尺寸辨识度。

- 比较曲线内折、额外围合与内折角三个矢量方向，并检查曲线端头缩短后的轮廓。本版采用连续的内折角 N：右上与左下端部向内折回，保留两个开放容纳空间，避免增加细小节点、功能图案或额外装饰。
- 将三段分离笔画合成一条填充路径，沿用主题 `#91baff` → `#80d9ed` 蓝青色，移除单独的浅色斜带及暗色末端；主图形边界从 132×124 增至 152×144（256 单位画布），宽高分别增加约 15% / 16%。底板、透明外边距和消费入口保持。
- 更新桌面 / 官网的同内容 SVG 与 1024px PNG，现有侧栏、关于区、README 与 favicon 引用同步获得新图形。DESIGN 更新实际造型与取舍，`docs/images/devnook-icon-preview.png` 更新为前后对照及浅暗 / 单色尺寸预览。本轮未修改 TS / CSS、依赖或业务代码。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 构建 | `pnpm build` 通过，包含 `tsc --noEmit` 和 Vite production build；`pnpm site:build`、`pnpm site:check` 通过，3 项发布状态测试及两个语言路由 / 36 个本地链接和资产通过 |
| 资产一致性 | SVG XML 解析成功，主图形为单条填充路径，不含 script / style / filter；桌面与官网 SVG 字节一致，两处 production build 资产与源图一致；桌面 PNG 与 Tauri 从该源图生成的 1024px 文件一致 |
| PNG 导出 | Tauri CLI 导出 16 / 24 / 32 / 48 / 64 / 128 / 1024 px，检查各 PNG 头的实际宽高一致；`sips` 确认桌面图标为 1024×1024 且带 Alpha |
| 视觉 | ego-browser 隔离文件页的 15 张图片全部解码成功，1200×860 对照页无横向 / 纵向溢出；回读浅色 SVG、暗色原生尺寸 PNG 与单色 16 / 24 / 32 / 64 px 截图，N 轮廓保留，单色下仍有内折特征；正式对照图已保存 |

未重打包或替换 `.app` / DMG，未复测真实 Dock / WebView；历史安装包图标与 `site/release.json` 保持实际原状。未修改 Core、服务、数据库、协议或用户设置；没有提交、推送或发布。浏览器任务已结束，Ego Lite 提示可更新，本轮未升级。修改前六个文件已备份至忽略目录 `.tmp/icon-refine-20261114/originals/`，探索稿与尺寸导出也位于本任务临时目录。

## 蓝青 N 形应用图标（2026-11-14）

用户要求结合产品 UI 配色与已实现功能重新设计应用图标。

- 使用两个圆角模块与连接带组成 N，表达项目归集、开发服务及项目关联 / 服务依赖编排。底板沿用深石墨界面颜色，模块使用主题已有的蓝色与青色，替换旧绿色大括号图案。
- `apps/desktop/public/devnook.svg` 为矢量源，`site/assets/devnook.svg` 保持字节一致；通过项目已有 Tauri CLI 导出 1024×1024 透明 PNG，更新 `apps/desktop/src-tauri/icons/icon.png`。不增加依赖。
- 侧栏与关于区使用同一 SVG，移除仅服务于旧大括号的旋转、染色、底板与阴影；README / favicon / 官网沿用现有引用获得新图形。设计依据、导出方法写入 DESIGN，预览交付为 `docs/images/devnook-icon-preview.png`。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 桌面前端 | `pnpm build` 通过，包含 `tsc --noEmit` 与 Vite production build；`pnpm format:check` 通过 |
| 官网 | `pnpm site:build`、`pnpm site:check` 通过；3 项发布状态测试通过，两个语言路由及 36 个本地链接 / 资产通过 |
| 资产 | SVG XML 解析成功，桌面 / 官网 SVG 字节一致；PNG 与 Tauri 导出文件字节一致，`sips` 确认为 1024×1024 且有 Alpha；生产构建中的桌面 / 官网 SVG 均与源文件一致 |
| 视觉 | ego-browser 隔离文件预览的 11 张图片均成功解码，无水平溢出；回读浅暗背景与 16 / 32 / 48 / 64 px 的 SVG / PNG 对照截图，N 形可辨认，截图保存为正式预览交付物 |

未重打包或替换现有 `.app` / DMG，未变更 `site/release.json`，已生成的历史安装包仍保留原有图标。未复测原生 Dock / WebView；未修改 Core、服务配置、协议、数据库、发布元数据或用户服务，没有提交、推送或发布。浏览器任务已结束；Ego Lite 提示有更新，本轮未升级。改动前原文件备份位于忽略目录 `.tmp/app-icon-20261114/originals/`。

## 端口冲突交互、端口筛选与 CI（2026-11-14）

用户确认先补齐这三项，IDEA 插件暂缓；保留浅暗主题、安全确认及正在运行的服务。

- 未活动服务详情根据完整 TCP 快照列出相同预期端口的占用者，展示端口 / PID / 命令 / 目录 / 项目 / 已核验来源；合并同一 PID + 端口的地址绑定。查看进程跳转端口页并定位 PID，查看托管服务退出原项目上下文、清除服务页筛选并定位配置，均不执行控制请求。
- 端口已释放、仅有其他活动配置的预期端口、快照读取失败分别说明，不把历史阻断或预期端口当作当前监听。停止继续走既有服务 / 进程详情入口，不增加自动停止、自动重试或接管。
- 端口页“更多筛选”增加运行时、进程类型、启动来源，可与搜索 / 项目 / 地址族组合，支持清除全部筛选和收起后保留条件。运行时只是进程名的展示分组；未知原生程序不按项目技术栈猜测语言，类型 / 来源沿用 Core 事实，不影响归属或控制权限。数量分母保持完整成功快照；失败显示“—”，成功空快照显示 0。
- 新增 GitHub Actions：main 推送 / PR / 手动触发，macOS 15 上执行锁文件安装、TS / 格式 / 界面数据单测、Rust 检查 / 集成测试、CLI / 原生构建。Action 固定提交，令牌只读，不持久化 checkout 凭证，使用隔离应用目录，无发布或部署步骤。
- 新增 4 项界面数据单测，更新 README / DESIGN；Core / IPC / SQLite / 服务控制逻辑、依赖版本及原始需求文档未修改。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 自动回归 | `pnpm test`：73 passed、0 failed、5 ignored（测试内部调用的子进程 fixture）；`pnpm test:ui`：4 passed，覆盖筛选叠加、分母与双栈去重、未知 / 外部与托管区分、冲突展示不改变原数据 |
| 静态与构建 | `pnpm check`、`pnpm format:check`、`pnpm build`、`pnpm check:rust`、Rust 格式、`pnpm build:cli`、`pnpm tauri build --debug --no-bundle` 通过；最后 CSS 间距调整后再次原生构建并重打包 |
| CI | 从官方 release 校验 SHA256 后运行 actionlint 1.7.12，最终工作流检查通过。修正了 job env 不能使用 runner context 的问题，改为通过 GITHUB_ENV 写入隔离目录；未提交 / 推送，因此尚无 GitHub 远端运行结果 |
| 隔离界面 | ego-browser + 实际 React + 内存适配器：多维组合、1 / 4、0 / 4、清除后 4 / 4、快照失败“—”、成功空快照 0 / 0、未知归属只读、停止确认空 PID 禁用 / 取消通过。两种冲突跳转无启停 / 保存 / 归属修改请求；占用消失、配置预留与快照失败文案通过；无捕获的页面错误 |
| 外观与窗口 | 回读浅色与暗色截图；1380×900 冲突详情保留日志主体，两主题 760×560 的高级筛选无横向溢出、端口工作区高度约 254px；长冲突内容及右侧详情独立滚动 |
| 打包与原生 | 首次在空闲 latest 输出打包并打开；最终补齐“未关联项目”检索兼容和跨项目上下文后，用空闲固定 `target/current` 重打包，约 44.77 MiB，未覆盖已打开的 latest。最终 ad-hoc 签名、codesign strict/deep、plutil 校验通过并由 open -n 打开；原生 AX / 截图确认真实端口 56 / 56、更新时间、三个新增筛选和后台已连接；搜索“未关联项目”为 41 / 56，清空恢复 56 / 56，窗口留在端口页 |
| 服务保全与清理 | 比较任务前后只读快照，原 GUI / Core / runner PID 和启动身份保持，原 backend 的 run ID / PID / PGID / READY 状态未变。只关闭本轮启动的 Web UI，浏览器任务已结束；清理无运行引用的旧 current / pending-external-handoff .app 与两轮打包输入副本。原 standard / preview 和中间 latest GUI 仍运行，按规则保留；闲置 localhost 验收 Core 入口仅更新到 current 包路径，未启动 |

验收数据和日志位于 `.tmp/ports-ci-20261114/`，内存适配器不作为本机业务事实；未向正式库写入测试项目 / 配置、确认归属或向用户服务发送信号。GitHub 远端 CI、Intel / 旧 macOS、本轮原生界面中的冲突控制流程未实测；安全控制已有 Rust 回归覆盖。Ego Lite 提示可更新，未升级。未提交、推送或发布。

## 外部服务正常停止与显式切换为托管（2026-11-13）

用户确认：外部服务详情提供“停止外部服务”和“配置为 DevNook 服务”；保存后单独确认是否停止旧实例并由 DevNook 启动，保留身份与 PID 确认，不自动强杀。

- [x] `external_service.rs` 在 Core 重新核验外部服务入口、已确认项目与目录，提供当前目录的清单建议；无法唯一识别时留空。新建配置与既有配置独立，不复放观察命令、不读取旧环境或迁移 IDE 调试会话。
- [x] 详情正常停止复用 30 秒单 PID 确认与 `confirm_stop`，仅 SIGTERM；配置先通过既有编辑器保存，再呈现“仅保存配置 / 输入旧 PID 确认切换”。关闭或取消不发控制请求，执行期间禁止重复确认与关闭。
- [x] 60 秒一次性切换绑定原指纹 / 归属 / 监听，新配置版本 / 最近运行及完整依赖版本 / 运行实例。确认使用现有服务操作锁，先预检可执行文件、Keychain 引用、依赖 READY 和其他端口占用，再正常停止旧 PID，在配置宽限内等待退出和原 / 新预期端口释放，复用 start_run / runner。
- [x] 旧身份变化、配置或实例变化、占用、忽略 SIGTERM、仅关闭端口但进程继续运行均阻断；原启动器另起的监听保留，不停止外部进程组、不自动强杀或恢复旧实例。macOS 僵尸进程的正向 ps Z 状态可确认为执行结束，身份暂不可读且 PID 仍存在时继续等待。
- [x] IPC / Tauri 保持薄适配；新增本地接口，MCP 即使持有效范围授权也不能调用。确认只存内存、Core 重启失效，不恢复外部切换；SQLite v3 / UDS v10 不变，无新依赖或迁移。保留工作区已有的高级接入及端口页布局改动。
- [x] 更新 AGENTS / MVP / ARCHITECTURE / TECH-STACK / DESIGN / README 和专项清单；没有修改原始需求文档。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 完整自动回归 | 最终 `pnpm test`：73 passed、0 failed、5 ignored（仍为测试内部调用的 fixture）。新增 6 项真实 macOS 进程 / 端口切换集成测试、1 项过期令牌单测、1 项 MCP 权限集成测试 |
| 安全与失败路径 | 验证保存 / 预览不执行、不覆盖旧配置；PID 错误与重复确认、过期、旧指纹、新配置 / 依赖 / 运行实例变化、其他端口占用、可执行文件不存在、依赖未就绪均阻断。真实旧进程忽略 TERM 或仅关闭监听仍不启动新实例；被父启动器重建的监听继续存活，未整组停止 |
| 静态与构建 | `pnpm check`、`pnpm format:check`、`cargo check --workspace`（经 rust-local）、`cargo fmt --all -- --check`、`pnpm build:cli` 通过；`pnpm tauri build --debug --no-bundle` 包含 TypeScript / Vite production build 与原生编译，通过 |
| 隔离界面闭环 | ego-browser + 实际 React + 隔离 v10 Core：取消停止不发送信号；正确 PID 停止后外部条目消失；“仅保存配置”后旧 PID / OBSERVED 监听仍在、配置无运行记录；确认切换后旧 PID 退出、新监听具有 DEVNOOK + service_id、READY 且日志出现新输出。错误 PID 时按钮禁用，页面无捕获错误 |
| 外观与窗口 | 浅色完整切换预览、暗色外部详情与停止确认截图已回读；760×560 下页面 / 外部详情 / 停止弹窗无横向溢出，确认与取消按钮在视口中可见 |
| 新包与包内复测 | 固定 `target/pending-external-handoff/debug/bundle/macos/DevNook.app`，约 44.77 MiB。重建 ad-hoc 资源签名后 `codesign --verify --strict --deep` 通过。包内 Core 读回“仅保存”配置及已停止运行，再用额外隔离 fixture 完成建议 → 保存 → PID 切换 → 新 runner READY → DEVNOOK 端口 → 新日志 → 正常停止，全部通过 |
| 收尾与保全 | 证据及隔离数据位于 `.tmp/external-handoff-20261113/`。测试托管服务正常停止，三个外部 fixture 正常退出，浏览器任务已结束；Web UI / HTTP 适配器 stopped，独立与包内 Core 均经 shutdown 退出码 0。仅清理本轮已核验的打包输入硬链接，保留新待切换包；既有 standard / current / latest / preview 包仍有运行引用，未替换、停止或删除 |

未人工复测原生 WebView 的点击流程、Intel / 旧 macOS、真实 Keychain 交互、IDEA Debug 或用户真实服务；没有写入正式数据库 / MCP 客户端配置或创建真实授权，没有提交、推送或发布。新包需在用户按正常流程停止旧版托管服务并退出旧应用 / 客户端、等待旧 Core 退出后使用。Ego Lite 提示可更新，本轮未升级。

## CLI / MCP 收入设置高级选项（2026-11-13）

用户批准：保留 CLI，将 MCP 接入与授权管理移到设置的高级选项，移除单独侧栏入口，并改写用途说明。

- [x] 移除 `agents` 顶级页面和侧栏“CLI 与 MCP”。“设置 → 高级选项”默认收起，先呈现 CLI 用途、路径提示和服务 / 日志 / 启动方案命令示例。
- [x] “AI 助手接入（MCP，可选）”单独折叠，按复用配置与桌面管理的具体用途、手动连接客户端、按需创建控制授权的顺序说明。空状态只说明尚未创建授权，不再声称已处于只读连接；数量仅统计未撤销记录，不推断配置仍有效。
- [x] MCP 展开后才挂载授权与审计组件，收起时停止轮询。读取中、后台未连接和读取失败分别展示，首次读取失败不显示空授权状态。授权组件位于普通设置表单之外，保留既有创建、令牌展示与撤销流程，未修改 Core 权限边界。
- [x] 更新 README / DESIGN / Phase 3 的当前入口和说明，修正设置“关于”中 CLI / MCP 尚未实现及旧 Phase 标签。未修改原始需求、CLI / MCP 协议、Rust 业务代码、数据库或依赖。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 静态与构建 | `pnpm check`、`pnpm format:check` 通过；`pnpm tauri build --debug --no-bundle` 内含 TypeScript / Vite production build，编译通过，输出 `target/debug/devnook-desktop` |
| CLI 保留 | `./target/debug/devnook --help` 正常退出，project / service / workspace / ports / agent / mcp / status 命令均保留；未调用真实库的控制命令 |
| 导航与折叠 | ego-browser 检查侧栏只剩项目、收藏、服务、端口与设置；高级默认关闭，打开后 CLI 可见、MCP 仍关闭。两者尚未展开时 agent_grants / access_audits 请求数为 0；展开 MCP 后读取真实隔离 Core，收起后跨过 2.5 秒周期没有新增授权查询 |
| 表单与键盘 | 从高级选项打开既有授权编辑器并取消，DOM 无嵌套 form，授权区域不属于设置 form，未发出 save_settings / create_agent_grant / revoke_agent_grant。MCP 与高级选项可用 Enter 展开 / 收起 |
| 外观与错误 | 回读暗色 1380×900 和浅色 1024×768 截图；760×560 最小窗口文档及接入区域无横向溢出。模拟链路中断采用停止本轮 HTTP 适配器，实际显示读取失败、禁用创建且不展示空授权结果；正常路径无捕获的页面错误 |
| 隔离与收尾 | 测试数据位于 `.tmp/advanced-integrations-20261113/`，浏览器通过只读 HTTP / UDS 适配器读取真实 v10 Core，无样例业务数据。浏览器任务已结束，Core 经 shutdown 退出码 0，Web UI / HTTP 适配器已停止；复用已停止的 localhost QA 定义，未停止用户运行 |

未复测原生 WebView 交互、真实客户端连接、令牌生成和撤销。没有创建真实授权、修改用户 MCP 配置或写入正式数据库；没有提交、推送或发布。本轮仅编译未生成 / 替换 `.app`，现有运行中的应用、Core 与 runner 保持。Ego Lite 提示可更新，本轮未升级。

## 项目服务与开发工具自身监听分离（2026-11-13）

用户批准：项目服务页保留真正的外部项目服务，Codex / WorkBuddy / IDE 自身的端口及用途不明的监听仅在端口管理中显示，不新增工具分组，不自动接管。

- [x] Core 按每个监听 PID 的内核可执行路径、脱敏命令实际入口及已导入项目路径识别 SERVICE / DEVELOPMENT_TOOL / UNKNOWN；不遍历工程文件、不执行项目命令。仅 cwd 匹配或人工项目确认不构成服务证据。
- [x] 保留 Node / Bun / Deno 项目入口、常见 Web / Expo 开发服务器、Python 服务入口、Java JAR / 项目 classpath、.NET DLL、PHP / Ruby 服务及本地编译产物等静态线索。开发工具的子进程独立识别；IDE 内置 JVM / Node 启动真实项目入口时仍显示。无法解析的自定义入口保守留在端口管理。
- [x] 服务页改为“外部启动的服务”与“关联服务…”，关联列表仅展示服务入口；项目卡片、统计和端口状态筛选使用同一服务分类。完整 TCP 快照与端口管理不删减；手动确认不改变分类，source / service_id / can_stop 及控制安全逻辑不变。
- [x] UDS v10 拒绝缺少入口分类的旧 Core；SQLite 保持 v3，无迁移或新依赖。README / ARCHITECTURE / AGENTS / Phase 3 当前协议说明已同步。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 自动化回归 | 最终 `pnpm test`：65 passed、0 failed；5 ignored 仍仅为业务测试启动的 fixture。新增 3 项分类单测和 1 项真实 macOS 集成测试；既有人工归属与托管端口测试补充分类断言 |
| 分类反例 | 工具提示词中的 server.js、后续参数中的项目路径、Node eval / Python -c、路径越界、Java 属性中的 Spring 字样、缺少可执行路径及旧 JSON 保持未知；工具入口、语言服务与 Gradle / IDE JVM 不成为项目服务。覆盖 JBR 路径含空格、Java 独立参数、Next / Gunicorn 进程标题、Phoenix、其他运行时服务入口 |
| 真实 TCP / 导入 | 一次性 Node 工具 fixture 自己监听，并启动真正的 server.js 子进程；导入前子进程 UNKNOWN，导入后立即 SERVICE，工具一直 DEVELOPMENT_TOOL；全部绑定仍存在且为 OBSERVED，无 service_id、未创建服务。手动确认工具项目归属不会改变工具分类，也不停止或接管任一进程 |
| 静态与构建 | `pnpm check`、`pnpm format:check`、`pnpm check:rust`、`cargo fmt --all -- --check`、`pnpm build:cli` 通过；`pnpm tauri build --debug --no-bundle` 包含 TypeScript / Vite production build，通过 |
| 隔离界面 | ego-browser 通过只读 IPC 适配器连接真实 v10 Core；真实工具 / 子服务 / Node eval 三个监听均关联同一测试项目，卡片只统计 1 个服务，服务页只列子服务并显示实际端口，关联弹窗排除工具与未知用途。端口管理实测三类 PID 均可搜索，工具详情可读取；浅 / 暗服务页截图均已回读。状态筛选下拉新文案可见，最终切换断言未完成，不将其记为已通过的人工交互 |
| 协议 | 隔离 v10 Core 拒绝 v9 请求后仍正常响应 v10；既有 deferred GUI / CLI 握手回归通过 |
| 包与原生 | 新包约 44.07 MiB，ad-hoc 签名与 `codesign --verify --strict --deep` 通过。沿用用户此前正常切换新版的明确授权，确认真实 backend 为 STOPPED 后正常退出旧 GUI / 空闲 Core；未再停止任何用户服务、未强杀。核对无进程使用旧包后替换标准输出，删除旧包、打包输入硬链接及空 staging 目录 |
| 正式库核对 | 新包原生窗口与实际 Core v10 已打开；读回对比 2 项目完整档案、设置、默认应用 / 收藏和服务配置均保持，backend 仍 STOPPED。实际项目下的 Codex 监听仍返回 DEVELOPMENT_TOOL / OBSERVED；原生项目卡片显示未检测到服务监听，项目服务页“外部启动的服务”为 0，无 Codex 或额外工具分组 |
| 收尾 | 只保留 `target/debug/bundle/macos/DevNook.app`，无其他 DevNook 打包副本。QA 浏览器任务关闭，隔离 Core 正常 shutdown，Web UI / HTTP 适配器 stopped，3 个临时 TCP 进程均已退出；正式新版窗口 / Core 保留给用户 |

验收材料位于忽略目录 `.tmp/external-services-20261113/`；只有 fixture 导入隔离库，没有写入正式测试项目、授权或 MCP 客户端配置。入口分类为静态展示规则，自定义启动器和无法读取 / 解析的命令可能只在端口管理显示；未做旧版 macOS / Intel / VoiceOver 验收。Ego Lite 提示有更新，本轮未升级。未提交、推送或发布。

## 旧 Core 不兼容导致原生窗口启动崩溃（2026-11-13）

用户反馈新版 `.app` 打开失败。只读请求实际旧 Core 的 v9 ping 返回协议不一致；随后用私有目录的同响应 UDS fixture 启动原始新包，真实桌面进程以 SIGABRT 退出，日志明确为 `Failed to setup app ... Core 协议版本不一致`。根因是 Tauri setup 调用 eager CoreClient::new，在创建窗口前将正常的连接错误变为 setup failure；前轮浏览器 / 包内 Core 验收漏掉了该原生失败路径。

- [x] Core 新增目录校验仍严格的 new_deferred，GUI setup 使用该入口；CLI / with_launcher 保持 eager 握手。每次请求的身份、权限、协议校验及写入不重试保持原逻辑。
- [x] 前端单独展示连接状态、实际错误与“重新连接”，重连期间禁用重复点击；不兼容时说明正常退出旧服务 / 客户端的方法。不可用项目数显示 `—`，空态明确为项目库暂不可用，不误导为空库。主题仍可独立切换。
- [x] 新增 2 项传输回归：无后台时构造不连接 / 不 spawn；旧 Core 拒绝后同一 GUI 客户端可重试恢复，CLI 仍拒绝旧协议；危险目录 / socket 不被访问。专项通过；`pnpm test` 全量 61 passed、0 failed，5 ignored 仍为被业务测试调用的 fixture。
- [x] `pnpm check`、`pnpm format:check`、`cargo fmt --all -- --check` 通过。
- [x] 新包构建 / 签名；同一不兼容 fixture 下真实 macOS 原生窗口正常打开，显示协议错误、升级说明与重新连接，依赖 Core 的操作禁用，主题与原生标题栏切换仍生效，没有 setup panic。
- [x] 保持同一原生窗口存活，停止隔离旧协议 fixture，再启动同目录真实 v9 Core。实际点击“重新连接”后提示消失、显示 Core 已连接，扫描入口恢复，读取真实 TCP 快照；没有重启 GUI。原生验收窗口经 Cmd+Q 正常退出，私有 Core 经 shutdown 退出。
- [x] 用户明确授权“正常停止 backend 并切换新版”后，核对旧 Core v7 / PID 与指定服务 ID，调用其正常 stop_service；轮询确认 backend 为 STOPPED、配置 revision 不变，再通过 shutdown 正常退出旧 Core。没有强杀、没有控制其他服务。
- [x] 新版窗口正常退出后，核对两个包的 Bundle ID / 签名与使用状态，删除标准路径旧包，将修复包移动到 `target/debug/bundle/macos/DevNook.app`，清理仅含本轮打包元数据的空 staging 目录。新包约 43.95 MiB，签名复验通过。
- [x] 从标准路径重新打开真实原生应用，窗口显示 Core 已连接、原有 2 项目 / 1 收藏，使用真实用户数据目录的 v9 Core。只读逐项对比项目 ID / 名称 / 默认应用 / 分类，以及 backend ID / 名称 / 配置 revision 均保留；收藏项目与用户此前截图一致。backend 保持 STOPPED，未自动启动。

验收位于 `.tmp/startup-recovery-20261113/`。授权前，真实旧 Core 仅查询只读 ping / list_services；授权后，仅正常停止指定 backend 并 shutdown 旧后台，保留项目与服务配置。UDS 继续 v9、SQLite 继续 v3，无 schema 迁移、无依赖变更、未提交或推送。原生失败复现与修复日志由 localhost 保留；只有标准路径最新 `.app`，没有旧包或额外验收副本。隔离验收服务均已退出，真实新版窗口与 Core 留给用户使用。

## 浅色 / 暗色与分层配色（2026-11-13）

用户要求改善当前整体灰绿色配色，支持浅色 / 暗色，具有科技感、分层和渐变。本轮以冷灰浅色、深石墨暗色、蓝青操作渐变实现，共用语义颜色；保留现有信息架构和服务安全流程。

- [x] `Appearance.tsx` 提供顶栏快捷切换和设置双主题预览，立即生效并本机记住；不依赖 Core、设置保存或业务配置。
- [x] 首屏同步 `public/appearance.js` 在绘制前读取显式 light / dark，缺失 / 非法值使用系统初始配色；切换时避免新旧颜色交叉过渡，存储写入失败仍生效并提示未保存。
- [x] 原有 CSS 颜色迁为语义变量，`theme.css` 覆盖背景 / 侧栏 / 卡片 / 输入 / 浮层 / 日志及成功、警告、危险、信息色，OKLCH 配色保留旧 WebView 的十六进制兼容值。无新增依赖。
- [x] 主窗口仅新增 `core:window:allow-set-theme`，通过现有 Tauri API 同步应用标题栏；不改变系统主题、Core 权限、SQLite 或 UDS v9。原生标题栏实际交互未人工验证。
- [x] 根据 README / MVP / 现有组件和用户方向补充 `PRODUCT.md` / `DESIGN.md`，同步长期规则及使用说明。
- [x] 更新同一个待替换 `.app`、签名、包内 Core 与验收进程收尾；上一轮待替换包已被本轮覆盖，没有新增 `.app` 副本。
- [x] 标准路径替换与旧包清理：后续原生启动修复中，经用户明确授权正常停止 backend / 退出旧 Core 后完成，详见本文件首节。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 检查与构建 | `pnpm check`、`pnpm format:check`、`pnpm build`、`pnpm tauri build --debug --no-bundle` 通过。同步启动脚本实际复制到 production dist，源码无旧颜色字面量；主题与组件配色位于统一变量体系 |
| Rust 回归 | `pnpm test` 全量 59 passed、0 failed；5 个 ignored 仍仅为业务测试调用的 fixture。Tauri 能力文件和桌面构建通过，未扩大进程 / 服务权限 |
| 主题行为 | 真实 React + 隔离 Core v9：顶栏切换、设置选择、Space 键操作、重载保留、DOM 首次就绪时已应用主题、非法偏好按浅 / 暗系统配色回退、显式暗色优先于系统浅色通过。浏览器预览无 Core 时仍可切换，业务保存保持禁用 |
| 错误路径 | 仅在测试页面注入当前主题键的 Storage 写入拒绝：本次主题仍改变、设置显示无法保存；恢复存储后再次选择即保存并清除提示。没有清空其他站点 / origin 数据；收尾仅移除本轮主题测试键，恢复原先无偏好的状态 |
| 颜色 / 层次 | 已回读两主题项目列表、设置、应用菜单、筛选下拉、服务建议、真实端口列表和浅色空扫描弹窗截图。日志与四类状态以明确标注的临时样式探针检查，未制造真实运行状态；探针已移除 |
| 对比度 | 浏览器 canvas 按实际 computed color 转为 sRGB，抽查项目标题 / 路径 / 标签 / 导航 / 表单等及状态、主按钮端点，最低浅色 4.79:1、暗色 4.52:1，无低于 4.5:1 的抽查项；不是全界面无障碍认证 |
| 窗口尺寸 | 760×560、1024×768、1380×900 项目页无横向溢出，顶栏切换入口在视口内；760×560 设置选项可正常滚动到视口并切换，两个选项完整显示。保留原有响应式断点和 reduced-motion 行为 |
| 业务隔离 | 测试库始终为前轮 9 个 fixture 项目、0 服务；本轮未导入、保存服务、启动工程命令或创建授权。仅从 macOS 读取真实 TCP 快照；生产库、Keychain、MCP 客户端配置与用户运行未操作 |
| 打包 / 签名 | 复用已构建桌面二进制，在同一 `target/pending-service-eligibility` 输出执行 `pnpm tauri bundle --debug --bundles app`，成功生成约 43.99 MiB 新包；SHA-256 与旧待替换包不同。ad-hoc 签名及 `codesign --verify --strict --deep` 通过；临时 bundle 输入硬链接已删除 |
| 包内 Core | 新包内 Core 启动同一隔离库，9 项目 / 0 服务、默认扫描 9 候选 / 26 目录 / 51 条目及 Electron 的 `npm run web` 建议保持；v8 拒绝后 v9 继续正常响应。随后 shutdown 正常退出并再次验证签名 |
| 产物收尾 | 盘点 target / .tmp，仅本轮最新待替换包及标准路径仍运行的旧包，无其他旧 dmg / pkg / app.zip / 验收副本。用户 PID 45262（Core）、45630（runner）、83564（桌面）仍引用标准包，未终止；所有本轮 localhost 验收服务均 stopped / exited |

预览图： [浅色](images/appearance-light.png)、[暗色](images/appearance-dark.png)，均为隔离测试项目。详细验收材料在 `.tmp/appearance-20261113/`。浏览器任务已结束，HTTP 适配器与 Web UI 已停止，隔离 Core 已正常 shutdown。Ego Lite 提示更新，未升级；未提交、推送或发布。剩余未测：原生 macOS 标题栏人工交互、旧 macOS WebView / Intel 真机、VoiceOver。

## 本机服务资格与原生客户端过滤（2026-11-13）

用户授权：默认排除纯 iOS / Xcode 客户端，补齐同类移动、桌面 GUI 和游戏工程；保留 Swift 服务端、混合仓库后端及 Expo / React Native 开发服务器，补测试、验证、打包并清理旧包。范围先记录在 [service-eligibility-plan.md](service-eligibility-plan.md)。

- [x] Core 统一扫描和启动建议资格，覆盖 Xcode / Swift 移动平台、Android、Flutter、JavaFX / Compose、.NET WPF / WinForms / MAUI / WinUI、Electron / Tauri、Rust GUI、Go Fyne / Gio / Ebiten、Qt / SDL、Python GUI、Unity / Unreal / Godot 的高置信度静态线索。
- [x] 过滤客户端组件及无服务成员的聚合根；保留服务、相关库和独立嵌套 Git 仓库，真实 Git / workspace 边界优先。默认与深度补扫共用资格；不按目录名猜后端，不要求端口，不运行工程命令。
- [x] Node 启动建议保留 Expo / React Native start、独立 Web 服务脚本，跳过原生启动 / 模拟器命令；与扫描使用相同脚本选择。既有档案、偏好、服务配置和运行不做迁移、删除、覆盖或停止。
- [x] 扫描 UI 说明同步；UDS v9 门禁拒绝旧规则，SQLite 保持 v3，无新增依赖。
- [x] 新 `.app` 已打包、签名并验证包内 Core；当前标准输出仍被用户旧桌面 / Core / runner 使用，因此新版暂存固定待替换目录，尚未覆盖运行包。
- [x] 后续原生启动修复中，用户明确授权正常停止 backend 并切换新版；待旧进程正常退出后将最新修复包移到标准输出并清理旧包，详见本文件首节。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 全量 59 passed、0 failed；5 个 ignored 仍为业务测试调用的 fixture。新增 8 项资格测试覆盖纯客户端矩阵、两种模式、同目录 / 同语言多模块后端、Swift 服务端、Expo / RN / Flutter web-server、脚本别名与原生命令过滤、普通 CLI / worker / Qt Network、可选 GUI 依赖、独立嵌套仓库、旧配置与偏好保留、symlink / 注释反例 |
| 静态检查 | `pnpm check`、`pnpm format:check`、`pnpm check:rust`、`cargo fmt --all -- --check` 通过 |
| 应用与 CLI 构建 | `pnpm build:cli`、`pnpm tauri build --debug --no-bundle` 通过；后者实际执行 TypeScript / Vite production build，生成新版桌面可执行文件 |
| 隔离 Core / GUI | 6 类纯客户端根 + 9 个应保留服务项目，默认与 8 层补扫都只返回 9 项目 / 9 服务候选，无 incomplete。默认 26 目录 / 51 条目；补扫 28 目录 / 53 条目。React 通过临时适配器连接真实 Core v9，预览、搜索混合仓库、开启补扫、选择 8 层、重扫、显式导入 9 项目通过 |
| 启动建议 / 无执行 | UI 展示 Electron 工程独立 `npm run web`，没有建议 electron；Core 读取 Expo / RN 均为 `npm run start`。测试库为 9 项目、0 服务；未保存或启动工程命令 |
| 布局 | 已回读 1380×900 混合仓库预览、760×560 补扫和项目服务建议截图；操作栏在视口内、结果独立滚动，无横向溢出 |
| 桌面可执行文件 | 用新构建桌面二进制的内部 Core 模式重启同一隔离库，持久化 9 项目 / 0 服务、默认 / 补扫结果、三个 Node 启动建议再次通过。v8 请求明确拒绝后 v9 仍正常响应，随后 shutdown 正常退出 |
| 打包 / 签名 / 包内 Core | `CARGO_TARGET_DIR=target/pending-service-eligibility pnpm tauri bundle --debug --bundles app` 成功，复用已构建桌面二进制，不复制构建缓存；新包约 43.97 MiB。ad-hoc 签名及 `codesign --verify --strict --deep` 通过。包内 Core 再次确认 9 项目 / 0 服务、两种扫描模式、Node 建议和 v8 拒绝，正常 shutdown 后签名复验通过 |
| 旧包清理状态 | 盘点仅标准旧包及本轮待替换新包，无其他旧 dmg / pkg / app.zip 或验收 .app 副本。标准包仍被 PID 45262（真实 Core）、45630（runner）、83564（桌面）使用；遵守 AGENTS.md，未覆盖 / 删除运行包，等待用户正常退出。新包位于 `target/pending-service-eligibility/debug/bundle/macos/DevNook.app`，替换完成前不能将标准路径称为新版 |

验收位于 `.tmp/service-purpose-20261113/`；仅使用测试清单和私有数据库，不写真实项目库、Keychain、MCP 客户端或系统配置。浏览器任务结束，HTTP 适配器 / Web UI 已停止，隔离 Core 已 shutdown。用户既有旧桌面 / Core / runner 未操作。原生 WebView、Intel / macOS 12、VoiceOver 与自定义 headless / 动态启动器未人工运行验证；静态识别局限已说明。Ego Lite 提示更新，未升级。未提交、推送或发布。

## 项目特征扫描与深度补扫（2026-11-13）

用户要求先规划本轮项目种类，再实现按特征 / 模块声明扫描、前后端与独立嵌套识别，保留补扫和安全上限，验证、打包并清理旧包。设计先记录在 [scanner-features-plan.md](scanner-features-plan.md)，随后实施。

- [x] 规划并实现 11 类工程发现：JS/TS、Java/Kotlin、Python、Rust、Go、.NET、PHP、Ruby、Dart/Flutter、Swift/Xcode、C/C++。沿用现有服务执行机制，不承诺所有框架均能生成启动命令；库与服务候选继续区分。
- [x] Core 增加静态清单解析与共享预算 walker。默认 depth=0 在识别项目后只继续声明模块、常见组件容器和两层浅探，普通源码 / 文档 / 素材 / 隐藏目录剪枝；明确声明及已导入组件定点复查。depth=1–12 保留原递归补扫。
- [x] 声明覆盖 npm / Yarn workspaces、pnpm packages / 排除、Cargo members / exclude / path 依赖、uv workspace、Maven modules、Gradle 字面量 include / includeBuild / file 字面量 projectDir 映射、go.work use、.NET solution / ProjectReference、Dart workspace、CMake / Meson 字面量子目录、.gitmodules path。动态配置不执行，提示补扫。
- [x] 模块展开与普通遍历共用目录枚举缓存、100000 条目、120 秒、取消和深度预算，另有 100000 展开状态、单目录 4096 模块 / 排除声明保护；逐段验证路径、拒绝 symlink / .env / 依赖缓存和所选根外路径。原有 5000 原始候选上限不变。
- [x] GUI 展示默认 / 补扫模式、11 类类型标签、目录及枚举条目两个计数；CLI / MCP / 设置文案同步。Core UDS 升到 v8，避免新版静默使用旧扫描器；SQLite 保持 v3，不自动终止旧 Core。
- [x] 文档、测试、真实目录只读比较、隔离 GUI 验收、应用 / CLI 构建、签名、旧产物核对与验收服务收尾。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 最终全量 51 passed、0 failed；5 个 ignored 仍仅为业务测试调用的 fixture。扫描专项 13 项，新增 6 项覆盖 11 类、声明矩阵、源码剪枝 / 深度补扫、跨生态多模块、独立嵌套与既有组件保留、越界 / symlink / 动态配置；原有进程 / 服务 / 编排 / CLI / MCP 回归通过 |
| 静态检查 | `pnpm check`、`pnpm format:check`、`pnpm check:rust`、本地工具链 `cargo fmt --all -- --check` 通过；最终打包还执行 TypeScript / Vite production build。Core 直接复用锁文件已有 toml 1.2 / quick-xml 0.42 / glob 0.3，无全局依赖或数据库迁移 |
| 剪枝样例 | 临时根内 src / assets / docs 共 300 个子目录、1200 个普通文件及一个非标准服务；默认检查不超过 3 个目录、枚举少于 20 条，未进入这些子树；8 层补扫检查超过 300 个目录、枚举超过 1500 条并找回服务，无命令执行 |
| 真实目录对比 | 新旧 Core 均使用独立空库，对 本机多项目代码目录 只读扫描、未导入真实项目。旧版 12366 目录、命中 100000 条目、154 候选，约 1.387 秒；新版 3178 目录、26230 条目、109 候选，约 0.792 秒。枚举减少 73.77%，目录减少 74.30%；耗时仅为本机单次观察，不作为固定性能承诺 |
| 覆盖差异与限制 | 新版相对旧版少 47 个候选，核对全部位于隐藏插件 / 生成 / 运行目录，符合默认隐藏目录剪枝策略；这些仍可选择具体目录或补扫发现。非隐藏的旧候选均保留，并新增识别两个工程。3 处动态 CMake 子模块仍提示无法静态展开，标记结果可能不完整；未再触发条目上限，不将其写成“保证无遗漏” |
| GUI 默认与补扫 | 真实 React 通过临时适配器连接隔离 Core v8。11 类 + 前后端 / 独立嵌套样例，默认 13 项目 / 7 服务候选，21 目录 / 42 条目；6 层补扫同为 13 项目但 8 服务候选，178 目录 / 348 条目，新增 src/custom/deep。独立嵌套仓库单列且默认不随父项目全选 |
| 导入与持久化 | UI 显式仅选择测试 fullstack 与 independent 两项目导入，库中服务数始终为 0，未生成执行标记。重新打开扫描弹窗使用默认模式，旧的 src/custom/deep 仍定点查到，22 目录 / 43 条目，项目显示已导入可更新；原有偏好保留由回归覆盖 |
| 布局 / 交互 | 实测默认、开启补扫、层数下拉、重新扫描、关键词自动展开、清空 / 勾选 / 预览导入及取消。760×560 / 1380×900 对话框无横向溢出，操作栏在视口内，结果区独立滚动；默认与展开高级设置截图已回读检查 |
| 协议 / 包内 Core | v8 Core 明确拒绝 v7 请求，拒绝后仍正常响应 v8；未自动关闭旧 Core。新包内可执行文件重启隔离 Core，读出 2 个测试项目、0 服务，扫描仍为 13 候选 / 22 目录 / 43 条目，既有非标准组件与独立 Git 边界保留，随后正常 shutdown |
| 打包 / 签名 / 清理 | `pnpm tauri build --debug --bundles app`、`pnpm build:cli` 成功；固定输出 `target/debug/bundle/macos/DevNook.app`，约 43.63 MiB。ad-hoc 签名及 `codesign --verify --strict --deep` 通过。固定路径替换旧包，未创建验收 .app 副本；盘点 target / .tmp 后仅最新 DevNook.app，无旧 dmg / pkg / app.zip，无需额外删除运行包 |

范围内业务主要在 Core scanner / manifests / walk，前端只展示和调用。验收资料在 `.tmp/scanner-features-20261113/`；用户真实项目仅只读扫描，未写真实项目库、Keychain、MCP 配置或系统设置。浏览器任务结束，临时 HTTP 适配器与 Web UI 已停止，隔离 Core 均经 shutdown 正常退出；用户既有桌面 / Core / 服务未被终止。Ego Lite 提示可更新，未升级。原生 WebView、Intel / macOS 12 与 VoiceOver 未人工交互复测。未提交、推送或发布。

## 服务实际端口与外部进程归属（2026-11-13）

用户确认：服务列表 / 详情显示实际端口；项目服务页汇总外部启动的监听进程，导入立即刷新，无法确定时手动确认，不自动接管；验证、打包并清理旧包。

- [x] 服务列表直接显示实际 TCP 端口，详情将地址 / 地址族 / PID 前置，预期端口仍保留在折叠运行详情中。仅使用 Core 已核验的 DEVNOOK + service_id；PROCESS 就绪和预期端口不参与监听推断。搜索包含实际端口与 PID。
- [x] 项目服务页新增独立的外部进程区域，按 Core 归属过滤、按 PID 合并多端口。详情只读展示命令、工作目录和监听地址，不猜测具体由 Codex / WorkBuddy / 终端中的哪个工具启动，不提供服务启停按钮。
- [x] “关联其他进程…”支持按端口 / PID / 命令 / cwd 检索，inspect 核验后显式确认项目。沿用 Core 指纹关联与身份复核；托管进程不能被手动重分配，确认不创建服务、不接管外部进程。
- [x] 导入使旧快照失效并立即补刷；已有查询时排队再取，丢弃过时成功结果。服务运行 ID / 状态变化触发端口补刷。读取失败显示未知并移除实际端口卡片，不影响独立的服务状态。
- [x] 760px 桌面最小宽度改用左右独立滚动区域，列表端口前置；较窄浏览器宽度使用面板内滚动。无新依赖、Core 业务改动、协议或数据库迁移；UDS v7 / SQLite v3 保持不变。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 45 passed、0 failed；5 个 ignored 仍为被测试调用的隔离 fixture。新增 PROCESS + 无预期端口的真实监听回归；同项目的外部监听仍为 OBSERVED、无 service_id，手动确认不接管，停止托管服务不影响外部进程。增强导入前已监听、导入后自动归属、托管进程拒绝重分配断言 |
| 检查 / 构建 | `pnpm check`、`pnpm build`、`pnpm format:check`、`pnpm check:rust`、`cargo fmt --all -- --check`（经本地工具链脚本）通过 |
| 导入与刷新竞争 | React 通过临时 HTTP 适配器连接全新隔离真实 Core。实际 TCP 1421 进程在导入前启动、初始无归属；UI 扫描并确认导入 alpha / beta。特意挂起导入前快照响应，导入后释放：过时查询后立即补取，补取约在导入完成 0.554 秒返回，项目显示既有进程，无需重启进程 |
| 手动关联 | UI 搜索真实测试 Vite 的 1420 端口，显示未关联目录与 PID；显式选择 beta 并确认后立即进入 beta 的外部列表。Core 返回 MANUAL / OBSERVED / service_id=null；新 .app 内 Core 重启后仍保留同一进程关联 |
| 托管实际端口 | UI 确认启动隔离 Python 服务（expected_ports=[]），从真实 OS 快照显示两个 IPv4 端口和一个 IPv6 端口，列表 / 详情 / 端口搜索一致，IPv6 为单层方括号。UI 正常停止后端口移除，外部 1421 仍监听。另一个 PROCESS 就绪、无 TCP 监听的真实服务显示“已就绪”与“未检测到 TCP 监听”及说明，随后正常停止 |
| 错误与只读 | 仅在适配器注入端口读取错误，UI 显示“端口状态未知”，清除监听卡片、禁用关联入口，托管服务仍显示实际服务状态；手动刷新恢复。外部详情仅有归属确认按钮，无启动 / 停止 / 重启 |
| 布局 | 375×640、760×560、1024×768、1380×900 无 document 溢出；760px 服务列表端口可直接看到，详情在自身边界内滚动。375 / 760 / 1380 的归属弹窗在窗口内、确认 / 取消按钮可见。实际回读桌面、多端口、760px 与弹窗截图；375px 仅为额外浏览器边界检查，原生最小窗口仍为 760×560 |
| 打包与签名 | `pnpm tauri build --debug --bundles app` 成功，固定输出 `target/debug/bundle/macos/DevNook.app`（约 42 MiB）；本机 ad-hoc 签名、`codesign --verify --strict --deep` 通过。新包启动隔离 Core，读出 2 项目 / 2 个已正常停止的服务，手动归属持久化、外部来源与监听均正确，随后正常 shutdown |
| 旧包与收尾 | 固定路径由新包替换，未创建验收 .app 副本；扫描项目 target / .tmp 确认仅剩最新 DevNook.app，无旧 dmg / pkg / app.zip。用户原有桌面 / Core 进程未终止。本轮浏览器任务结束、测试服务均正常停止、隔离 Core 经 shutdown 退出，临时 HTTP 适配器与 Web UI 已停止 |

本轮使用 localhost-mcp / ego-browser，在 `.tmp/service-ports-20261113/` 保存隔离数据与验收记录，未写正式数据库、Keychain 或真实 MCP 配置。临时适配器不是产品接口；原生 WebView、Intel / macOS 12 与 VoiceOver 未人工交互复测。Ego Lite 提示可更新，未升级。未提交、推送或发布。

## 服务导航与端口状态筛选（2026-11-13）

用户确认：将“工作区组”改名“启动方案”放入服务管理；“发现监听 / 未发现监听”移至项目列表端口状态筛选；验证、重新打包并清理旧包。

- [x] 侧栏移除三个旧入口；服务管理增加“服务列表 / 启动方案”页内导航和面包屑。项目卡片仍进入对应项目的服务列表，切换到启动方案后使用全局服务范围。
- [x] 启动方案页面、表单、保存反馈、启动 / 停止确认及 Agent 授权文案统一；保留 workspace 数据、接口、确认、依赖展开与运行归属规则。
- [x] 项目列表新增“端口状态：全部 / 检测到监听 / 未检测到监听”，与搜索、技术栈、分类及收藏组合。成功 TCP 快照才可筛选；读取失败显示不可用，未知不归为无监听；说明无监听不等于已停止。
- [x] 交互与响应式检查、全量回归、前端检查 / 构建、Debug app 打包、签名及旧产物清理。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 44 passed，0 failed；5 个 ignored 仍仅为被业务测试调用的 fixture。原 Core / 扫描 / 服务 / 工作区 / CLI / MCP 回归通过 |
| 前端检查 | `pnpm check`、`pnpm build`、`pnpm format:check` 通过；本轮没有 Rust 行为变更、依赖或数据库迁移，UDS v7 / SQLite v3 不变 |
| 项目筛选 | 浏览器 React 通过临时适配器连接隔离真实 Core；3 个项目中一个测试 HTTP 进程实际监听 TCP 1421，另外两个无监听。监听 / 无监听、关键词、Node / Java、分类和收藏的交集与空结果逐项通过；侧栏只保留服务管理、CLI 与 MCP、全部项目、已收藏、端口管理 |
| 错误路径 | 仅在测试适配器模拟端口快照读取失败；保留当前筛选并显示“端口状态暂不可用”，两个监听选项禁用，切回“全部”仍显示项目且标为状态未获取。恢复读取后状态自动恢复 |
| 启动方案 | 从服务管理的新入口新建 / 保存“日常开发”，选择前端入口，启动确认实际展开为后端 → 前端；取消确认后无任何运行。服务列表 / 启动方案往返、项目卡片进入服务、切换方案清除项目上下文均通过 |
| 窗口 / 滚动 | 375×720、760×560、1024×768、1380×900 无 document 横向溢出，端口筛选弹层在视口内，启动方案页内滚动、服务列表尺寸正常；实际检查桌面和 760px 截图 |
| 新包 | `pnpm tauri build --debug --bundles app` 成功，固定输出 `target/debug/bundle/macos/DevNook.app`，约 42.15 MiB；本机 ad-hoc 签名与 `codesign --verify --strict --deep` 通过 |
| 包内 Core | 使用新 .app 可执行文件重启隔离 Core，仍能读出已保存方案、3 项目、2 个未启动的服务，方案历史为空；SQLite v3 / UDS v7 未改变，随后经 shutdown 正常退出 |
| 旧包清理 | 标准输出位置由新包覆盖，没有新增验收副本；核对路径 / Bundle ID / 进程后删除前两轮的 Probe.app 和 Remembered Editor.app 共 64 KiB。重新扫描只剩最新 DevNook.app；没有终止用户正在运行的桌面 / Core |

验收数据仅在 `.tmp/navigation-20261113/`；临时 HTTP 适配器不是产品接口。启动方案的 UI 确认流程止于预览取消，真实启停由全量回归覆盖；未在原生 WebView、Intel / macOS 12 或 VoiceOver 上人工复测。浏览器任务已结束，验收服务关闭结果见本段末尾。未操作正式项目库、Keychain、真实 MCP 配置或系统设置，未提交或推送。Ego Lite 提示可更新，本轮未升级。

收尾复核：浏览器已结束，隔离 CLI / 包内 Core 均经 shutdown 退出，测试 HTTP 适配器和 Web UI 已停止；复用的 localhost 验收定义保留供复测。最终签名校验通过；产物扫描确认只保留标准路径的最新 DevNook.app。

## 旧打包产物清理（2026-11-13）

用户要求每次新包验证通过后清理旧包，只保留最新可用包，已写入项目 AGENTS.md。

已核对 Bundle ID、实际路径与进程列表，删除未运行的 `.tmp/simple-services/DevNook-QA.app` 和 `DevNook-QA-Final.app`，清理前 `du -sk` 合计 84,232 KiB（约 82.3 MiB）。保留当前运行的 `target/debug/bundle/macos/DevNook.app`，严格签名检查通过；删除后复核两个旧路径均不存在。未操作运行中的应用、测试数据库、工具链或构建缓存，无代码改动，无需重跑业务测试。

## 打开菜单收紧与手动应用记忆（2026-11-13）

用户确认采用紧凑菜单 + 自适应展开方向；手动选择应用后必须持久加入列表。

- [x] 菜单：默认应用优先；单实例隐藏常驻版本号、重复代码图标与图钉说明，图钉在悬停 / 聚焦时显示；底部选择与刷新合为一行，选项区独立滚动。
- [x] 定位：宽 18rem、最大高 22rem，贴按钮 6px；下方可容纳短列表时优先向下，不够再上翻，箭头同步提示方向。1380×900 的四应用菜单实测从原 360×480 收紧到 252×303，并向下展开。
- [x] 缓存：新增仅本地 remember_development_app，先校验再保存规范路径 / Bundle ID；inspect 保持只读。独立 app_settings JSON 字段不依赖默认偏好，重复选择去重；普通设置保存合并保留缓存，暂不可用不清记录，原路径恢复后重新出现。
- [x] 兼容：无新依赖、无 SQLite schema 迁移（仍 v3）；UDS v7 阻断旧 Core，MCP 不开放记忆接口。文档已同步。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 44 passed，0 failed；5 个 ignored 仍仅为被业务测试调用的 fixture。新增独立记忆回归覆盖不设默认的未知应用、只读 inspect、重复选择、刷新 / 重启、旧设置表单、非法选择、临时不可用 / 恢复、SQLite v3；既有 MCP 隔离测试扩展到新接口 |
| 静态 / 构建 | `pnpm check`、`pnpm check:rust`、`pnpm build:cli`、Prettier / rustfmt 检查通过；Tauri Debug app 构建含 TypeScript + Vite build 通过，约 42.15 MiB，本机 ad-hoc 签名严格校验通过 |
| 前端与真实 Core | 浏览器 React 通过临时测试适配器连隔离 Core；手动选择未知应用后立即入库，刷新可见，项目 / 全局默认均未改变；刷新后键盘导航和 Escape 返回按钮通过 |
| 包内 Core 重启 | 从新 .app 启动 Core 读取同一隔离数据库，手动记录仍只有一条、实际列表再次包含该应用；保存选择之前的旧设置 payload 不清缓存，SQLite user_version=3。v6 被拒绝且 v7 继续运行 |
| 响应式 / 方向 | 375×720、760×560、1024×768、1380×900 均无 document 横向溢出，菜单与固定底栏在视口内，距按钮恒为 6px；前两种向上、后两种向下。实际检查桌面与 760px 截图，1024px 下选项内部滚动 |

临时目录 `.tmp/open-with-compact-20261113/`；未使用正式项目库、Keychain、用户 MCP 配置或系统配置。文件选择器由测试适配器提供已知测试 .app 路径，原生选择器未人工复测；为避免干扰用户编辑器，本轮测试适配器显式拦截真实 IDE 打开，并验证即使打开失败，已经选择的应用仍被记住。未覆盖 Intel / macOS 12 / VoiceOver。Ego Lite 提示可更新，本轮未升级；未提交、推送或公开发布。

验收结束：隔离 Core 经 shutdown 正常退出，Web UI 与临时适配器均已停止，浏览器任务已结束；复用的 localhost 验收定义保留，指向本轮独立目录。用户旧桌面 / Core 未被操作。

## 开发应用发现与打开（2026-11-13）

用户已确认：自动识别本机开发工具，卡片一键打开 / 下拉临时选择 / 独立设置项目默认；Java 新项目优先尊重用户的全局默认设置。

- [x] Core：系统应用登记 + 有限应用目录只读发现、Bundle ID 识别、XML / binary plist 与可执行文件校验、去重、多版本路径和项目推荐。
- [x] 桌面：卡片分体按钮、推荐与目录/终端分组、项目图钉默认、应用刷新、手动 .app 选择、项目 / 设置表单共用检测结果。
- [x] 兼容：保留旧 IDEA / VSCODE / CURSOR、自定义路径和既有档案；新导入 Java 与其他项目都继承全局默认，重复导入不覆盖。
- [x] 安全：发现 / 选择 / 设置不启动应用；打开前重新检查，使用固定 open 参数数组。应用卸载保留偏好并提示；新增本地接口不向 MCP 开放，Core 拒绝 MCP 任意应用路径。

### 实际验证

| 检查 | 实际结果 |
| --- | --- |
| `pnpm test` | 43 passed，0 failed；5 个 ignored 仅为被业务测试单独调用的 fixture。新增 4 个应用 / 默认偏好测试及 1 个 CLI / MCP 边界测试 |
| 新增回归 | Java 继承全局 / 重复导入保留项目偏好；手动应用与带空格路径、重启持久化、卸载保留偏好且打开失败；XML / binary plist、无效清单、缺失 executable、符号链接、非法 target、MCP 本地接口和路径拒绝均通过 |
| 静态检查与构建 | `pnpm check`、`pnpm check:rust`、`pnpm build`、`pnpm build:cli`、Prettier 与 rustfmt 检查通过；无新增依赖、SQLite schema 仍为 v3 |
| 系统真实识别 | 隔离 Core 返回本机 IntelliJ IDEA、Qoder、VS Code、Xcode、Terminal 及实际版本 / 路径；新导入 Java 与 Node 均继承已设置的 Qoder |
| 前端与 Core 联动 | 实际 React 通过仅在 .tmp 内的临时测试适配器调用隔离 UDS Core，完成临时打开不改偏好、图钉默认、项目表单选择保存、全局保存不改已有项目、刷新、缺失应用提示和手动应用回读 |
| 实际打开链路 | 编译无界面的临时 macOS Probe.app，菜单临时选择与默认一键打开均经真实 Core / open 启动，应用收到正确项目目录；没有启动用户真实 IDE 或项目命令 |
| 键盘与窗口 | 刷新后焦点、方向键与 Escape 返回按钮通过；375×720、760×560、768×768、1024×768、1440×900 无 document 横向溢出，菜单在视口内。实际检查 760 / 1440 截图，修正服务文字换行并保持菜单底部操作可见 |
| 最终 Debug 应用 | `pnpm tauri build --debug --bundles app` 构建成功，约 41.98 MiB；本机 ad-hoc 签名与严格校验通过。包内 Core 的复测结果记录在本段末尾 |
| 协议门禁 | UDS 升级 v6；v5 请求明确拒绝，同一 Core 仍能接受 v6。没有自动退出不兼容旧 Core |

验收目录：`.tmp/development-apps-20261113/`，仅使用其中数据库、项目、临时应用和适配器；临时 HTTP 适配器不属于产品，没有增加产品网络接口。原生文件选择器交互由测试适配器替代，仅验证选定路径的 Core 校验和后续动作；未逐一启动所有真实第三方 IDE，未覆盖 Intel / macOS 12 / VoiceOver。Ego Lite 提示可更新，本轮未升级。没有修改正式项目库、Keychain、真实 MCP 配置或系统设置，没有提交、推送或公开发布。

最终包内 Core 复测通过：从新 .app 的可执行文件启动隔离 Core，重读两个项目与全局默认，实际应用发现正常；v5 被拒绝且 v6 PID 不变，SQLite user_version=3。验收 Core 经 shutdown 正常退出；Web UI 与临时适配器已停止，localhost 验收服务定义保留方便复测，用户旧桌面 / Core 未被操作。

## 项目服务交互简化施工清单

用户已确认：项目内直接展示前后端、明确启动命令自动填入、高级设置默认收起；验证导入、启停与日志，并重新打包桌面应用。

- [x] 复用现有服务页面作为项目详情，移出项目编辑表单中的服务候选。
- [x] Core 只读生成启动建议；单行命令解析保持 executable + args，Shell 必须显式开启。
- [x] 默认只显示名称、启动命令和目录提示，高级配置按需展开。
- [x] 隔离环境完成真实导入、启动确认、日志、重启、停止与持久化验收。
- [x] 全量回归、布局检查、文档同步与 macOS .app 重新打包。

范围：不增加依赖或数据库迁移，不自动注册/执行扫描结果，不修改用户项目，不自动合并旧档案，不终止旧 Core，不提交或推送。复用已有配置、版本确认、端口冲突、日志和进程身份核验。

### 本轮实际验收（2026-11-12，macOS arm64）

| 检查 | 实际结果 |
| --- | --- |
| `pnpm test` | 38 passed，0 failed；5 个 ignored 为实际被业务测试调用的隔离子进程 fixture。包含 6 CLI/MCP、8 项目/进程、7 扫描/启动建议、1 JVM、16 服务/工作区测试 |
| 新增回归 | 包管理器继承、脚本变化后重新识别、无运行入口不建议服务、不明确命令留空、符号链接替换不读取；一行命令保留空参数/空格/引号/反斜杠并拒绝隐式 Shell；真实 npm 前后端从导入、保存不执行到确认启动、就绪、日志、重启、停止全流程通过 |
| 前端 / Rust / CLI | `pnpm check`、`pnpm check:rust`、`pnpm build:cli`、`pnpm format:check`、`cargo fmt --all -- --check` 通过；最终 Tauri 打包包含 TypeScript + Vite production build |
| 原生 GUI 导入 | 从独立签名与标识的验收副本打开隔离数据库，真实扫描并只导入 demo-fullstack；扫描和导入后均为 0 个服务配置、0 次运行 |
| 原生 GUI 首次启动 | 点击项目直接看到 frontend/backend/worker；Node 命令自动填入 npm run dev。点击服务行启动，先保存配置，再出现一次简短执行确认。取消 backend 确认后，配置存在但运行历史为空 |
| 原生 GUI 启停 / 日志 | 前后端经 UI 确认启动，均 READY；实际 loopback HTTP 返回 frontend ok / backend ok。UI 显示真实 stdout、心跳及端口日志；backend 经 UI 重启产生第二次运行及新端口；随后经 UI 正常停止 |
| 手动命令与持久化 | 关闭 GUI 后重新打开，项目、配置和日志保留；未识别的 worker 仅补充一行 Python 命令，正常启动并显示 WORKER_READY。首次保存后保持选中 worker；最终经 UI 停止。保留 1 个项目、3 个配置、4 次历史，全部 STOPPED，3 个曾监听端口均已关闭 |
| 安全交互 | 原生表单填写组合命令时明确拒绝，未保存或执行；Shell 未隐式开启。根目录聚合命令位于关闭的“其他启动方式”，测试中未执行；现存服务配置不被启动建议覆盖 |
| 响应式 / 滚动 | 浏览器使用同一原生隔离 Core 的真实快照回放，760×560 / 1024×768 / 1380×900 均无 document 整体溢出；实际滚轮滚动详情时列表及顶部坐标不变，截图已检查 |
| 渐进展开与错误 | 默认可见名称/启动命令两个输入框，高级 details 关闭；项目内所属项目锁定。高级字段无效时，提交自动展开错误字段，最小窗口弹窗自身无额外溢出；无匹配搜索空态正常。项目编辑表单不再显示服务与识别证据 |
| 最终 `.app` | `pnpm tauri build --debug --bundles app` 成功，arm64 Debug `.app` 约 41.23 MiB。初始资源签名检查失败后补齐本机 ad-hoc 签名，`codesign --verify --strict --deep` 通过；重新启动包内 Core 并读取隔离数据、解析单行命令成功 |
| 协议 | UDS 升级 v5，SQLite 保持 v3；v4 请求被拒绝，同一测试 Core 继续运行。未自动终止不兼容旧 Core；原有 MCP 工具与授权回归通过，新内部接口未暴露成 MCP 控制工具 |

原生验收发现并修复首次保存后选中项被旧列表刷新覆盖的问题：保存返回真实配置后同步更新列表，旧读取响应不能覆盖新配置。另锁定项目内新增配置的所属项目，避免标题项目与配置归属不一致。最终包复测首次 Python 服务的选中项、命令参数、日志与停止成功。

验收数据及测试副本仅位于 `.tmp/simple-services/`；原生副本通过 localhost MCP 管理，与用户旧应用使用不同 bundle ID 和数据目录。全部测试服务正常停止，测试 GUI/Core 正常退出，Web UI 已停止，临时改动的 desktop-qa 命令已恢复。没有修改真实项目库、Keychain、用户 MCP 配置、系统设置或用户正在使用的旧应用。Ego Lite 提示可更新，本轮未升级。

剩余边界：未在 Intel/macOS 12、VoiceOver、真实 Keychain 上验收；Maven/Gradle/Rust 建议的识别有清单依据，本轮未启动具体此类工程。建议不保证运行环境或项目依赖已安装，启动失败仍显示实际错误。没有开发者证书签名、Apple 公证或公开发布。

## 扫描发现改进施工清单

用户已确认：扫描结果搜索、默认自动发现、高级深度设置、项目/组件分组、独立嵌套项目导入及桌面重新打包。

- [x] Core：边界识别、分组、服务/共享组件证据、不完整结果提示及只读安全回归。
- [x] 导入：组件线索持久化、去重和已有偏好保留，不自动创建或运行服务。
- [x] 桌面：搜索、分组展开、可见结果全选、选择保留、高级设置和服务候选配置入口。
- [x] 验证：隔离 Core/CLI/MCP 回归、前端类型/格式/构建、浏览器流程及 debug .app 打包。

范围：扫描不读取 .env、不执行项目命令；不迁移数据库、不自动合并或删除已导入档案、不自动关闭旧 Core、不提交或推送。

### 本轮实际验收（2026-11-12，macOS arm64）

| 检查 | 实际结果 |
| --- | --- |
| `pnpm test` | 35 passed，0 failed；5 个 ignored 为业务测试调用的隔离子进程 fixture。覆盖 Core、CLI/MCP、真实服务和工作区回归 |
| 新增扫描回归 | 5 项通过：无根清单 Git 仓库分组、独立嵌套仓库、深层自动发现与不完整提示、workspace/前后端组合、无关目录不误合并、组件持久化、完整刷新/部分合并、旧 JSON/偏好保留、符号链接替换拒绝；旧独立档案保留，未自动配置服务 |
| `pnpm check` / `pnpm check:rust` | TypeScript 和 Rust workspace 通过 |
| `pnpm format:check` / `cargo fmt --all -- --check` | 通过 |
| `pnpm build` / `pnpm build:cli` | 前端 production build 与 CLI 构建通过；无新增依赖 |
| 浏览器交互 | 实际 React 界面使用隔离 Core 扫描/导入结果回放：默认 depth=0；高级 depth=1 显示部分结果；名称/路径/技术栈/组件搜索、清空、无匹配、隐藏选择保留、可见未导入全选/半选、嵌套单选、分组展开、仅导入选定根项目均通过 |
| 浏览器布局 | 760×560 / 1024×768 / 1380×900 无 document/dialog 整体溢出；结果区独立滚动，搜索与底部操作保持固定；实际检查截图 |
| 服务候选交接 | 持久化项目显示 2 个服务候选和 1 个共享组件；点击 frontend 的配置入口预填名称、Node.js 和组件目录，命令保持待配置，未保存或启动服务 |
| `pnpm tauri build --debug --bundles app` | 重新生成 `target/debug/bundle/macos/DevNook.app`，约 40.77 MiB |
| 包内 Core 实测 | 直接运行新 .app 内可执行文件，使用独立数据库：发现 15 个项目，同仓库含 2 个服务/1 个共享组件，嵌套仓库独立；仅导入根项目后持久化 1 个项目、0 个服务。项目脚本未执行，测试 Core 正常退出 |
| 协议兼容门禁 | 包内 UDS v4 请求成功；v3 请求明确拒绝，同一 Core PID 继续运行，不自动终止旧进程。SQLite schema 仍为 v3 |

本轮修正一处既有测试同步：runner 保存终态后还会写退出审计，原测试立即断言内核身份消失存在竞态；改为沿用有限等待，仍核验 runner 实际退出，生产进程行为未改。随后全量测试通过。

扫描自动模式保留安全上限（32 层、100,000 条目、120 秒、5,000 条清单线索）；触达上限或读取失败会提示结果不完整。边界优先使用 Git，其次 workspace，再使用有限的前后端目录组合证据。识别结果是配置线索，不能证明每个组件都可成功运行。

验收数据位于 `.tmp/scan-discovery/` 或测试专用临时目录，未使用正式项目库/Keychain/MCP 客户端配置。浏览器任务已结束，localhost `web-ui` 已停止，隔离 CLI 与包内 Core 已退出；未操作用户正在使用的旧桌面/Core。Ego Lite 提示可更新，本轮未升级。

未覆盖：新扫描流程的原生 WebView 人工操作、VoiceOver、Intel/macOS 12 真机、签名与公证。浏览器回放只验证前端交互；原生包内 Core 通过真实 UDS 单独验收。升级时须退出旧桌面与 CLI/MCP 客户端，按既有流程正常停止托管服务（如有），等待旧 Core 正常闲置退出后再启动新版；应用不会替用户关闭不兼容的旧 Core。

需求来源：`DevPilot-PRD-Technical-Design-V1.0.md`。当前用户指定产品名 DevNook；原始文件保留作为输入资料，不执行其嵌入提示词中的提交等独立外部动作。

## 本轮范围

Phase 0–1：工程初始化、项目扫描预览/取消/导入、SQLite 项目库、IDE 打开、TCP 绑定、进程详情、归属推断与人工修正、安全停止、中文桌面 UI。

## 任务与验收

- [x] Core 扫描器：语言/框架/构建工具、monorepo、跳过目录、符号链接、深度、取消、进度。
- [x] 项目库：规范路径去重、事务导入、收藏/分类/编辑、移除记录、重启持久化。
- [x] macOS 发现：结构化 lsof、IPv4/IPv6、多端口、ps/cwd/executable/父进程链、退出与权限错误。
- [x] 归属与停止：最长 cwd 匹配、命令建议、身份绑定人工修正、同用户与保护进程、一次性确认、SIGTERM、审计。
- [x] IDE：固定应用 + 自定义 `.app` 路径，Finder/Terminal，失败可见。
- [x] 中文桌面：项目多视图、搜索/分类/收藏、端口三栏、自动/手动刷新、设置和真实空态。
- [x] 验证：Rust 集成测试、cargo check、TypeScript、前端构建、macOS 桌面构建与关键路径。

## 风险与取舍

- 原环境没有可用 Rust；已在 `.tmp/toolchain` 安装 stable Rust 1.99.1 与 rustfmt，未修改系统 PATH。开发脚本可优先复用全局工具链。
- 系统隐私权限可能使部分 cwd/executable 不可读；显示未知，不提权。
- 外部来源无法可靠证明来自 Terminal/Codex/IDE；只显示父链线索，统一标记外部发现。
- 首轮 Core 随 GUI；没有托管服务，因此关闭 GUI 不会影响外部进程。后台 daemon 延后至服务阶段。
- 不安装 CI、不发布、不提交，不读取被扫描项目的秘密配置。

## 验证结果

日期：2026-11-12；实际机器：macOS Apple Silicon（arm64）。

| 检查 | 实际结果 |
| --- | --- |
| `pnpm test:core` | 8 passed，0 failed；1 个 fixture 标记为 ignored，由真实进程集成测试作为子进程单独启动，不是未执行的业务测试 |
| `pnpm check:rust` | workspace 通过 |
| `pnpm build` | TypeScript 严格检查与 Vite production build 通过 |
| `pnpm format:check` / `cargo fmt --all -- --check` | 通过 |
| `pnpm tauri build --debug --no-bundle` | 生成本机可执行文件 |
| `pnpm tauri build --debug --bundles app` | 生成 `target/debug/bundle/macos/DevNook.app`，约 34 MiB |
| 原生 GUI 扫描 | 只读扫描本仓库，识别根项目、desktop、src-tauri、devnook-core 共 4 个候选，默认只选根项目，勾选后导入成功 |
| 原生 GUI 项目库 | 收藏、分类编辑、表格视图、重启后恢复项目/收藏/分类已实测；测试数据位于 `.tmp/native-qa`，未污染正式应用数据库 |
| 原生 GUI 端口 | 显示真实 TCP 绑定、PID/PPID/PGID、命令、executable、cwd、父链；本仓库 Vite 进程高置信度关联成功 |
| 原生 GUI 安全边界 | 停止弹窗要求输入 PID，空输入时禁用确认；取消后进程保留；ControlCenter 等保护进程禁止停止 |
| 真实停止测试 | 在隔离目录启动监听 TCP 的测试子进程：未知归属拒绝、cwd 自动关联、人工修正、身份不符拒绝、错误 PID 拒绝、本人保护、正确确认发送 SIGTERM、令牌重复使用拒绝、退出后端口消失 |
| IDE 与错误路径 | 原生 GUI 的 VS Code 打开请求返回成功；不存在的自定义 IDE、非法 target、无效设置和缺失项目路径有测试或显式错误处理 |
| 浏览器布局 | 375 / 768 / 1024 / 1440 宽度无横向溢出；搜索空态、设置页与端口页切换实测。浏览器明确标记预览，禁用原生写入 |

修复的验收问题：扫描刚完成时的取消仍能导入；已改为串行化取消与导入提交，并加入回归测试。PID 身份从秒级 `ps` 时间加强为 libproc 微秒级启动时间，并在发信号前最后复核。项目清单使用 `O_NOFOLLOW` 打开，避免读取指向其他文件的符号链接。

## 明确未覆盖 / 后续

- 尚未在 Intel Mac 或 macOS 12 真机上验收；没有签名、公证或发布。
- IntelliJ IDEA / Cursor 的真实启动，以及不同 IDE 安装布局尚未逐一人工验证；支持设置应用路径。
- 不要求 root，不会绕过系统隐私限制；无法读取精确身份或 executable 的进程禁止停止。
- 首次发现时间仅描述当前 Core 会话；历史监听快照不入库，不作为持久运行事实。
- 没有生产 CI、服务托管、后台 daemon、CLI、MCP、IDEA 插件和工作区编排；按需求阶段推进。
- 本轮无 Git add、commit、push、PR 或部署。原始需求文档及用户 `.idea` 内容保留。
- 通过 localhost MCP 创建了 DevNook 的 Web UI 与 Desktop QA 开发服务，验收结束后均停止；项目/服务定义保留，未删除。
- Ego Lite 提示可更新，本轮未升级浏览器。

## Phase 2：服务托管（2026-11-12）

原 Phase 1 记录保留。当前已实现 Phase 2，详细设计、验收和限制见 [PHASE-2.md](PHASE-2.md)。

- [x] 服务配置与 SQLite v2 增量迁移、v1 备份；每次运行独立历史，归档保留日志。
- [x] executable + args / 显式 Shell Mode、项目内 cwd、普通环境变量与版本化 Keychain 引用。
- [x] 启动/重启前预览、60 秒配置版本确认、重复执行和旧令牌阻断、审计。
- [x] Core 独立后台进程、私有 UDS、同用户权限/单实例锁；runner 脱离窗口生命周期，Core 重启后核验恢复。
- [x] 独立进程组、stdout/stderr 时间戳、脱敏、大小限制、超长行保护、尾部/搜索/历史/单次日志清理。
- [x] 端口冲突阻断与活动运行预留；托管进程按稳定 runner 身份/PGID 识别，外部进程不接管。
- [x] PROCESS / PORT / HTTP / LOG_PHRASE；真实就绪、超时、持续探测与健康失效降级。
- [x] SIGTERM 宽限、进程组后代清理、独立强制确认；不退出则阻止重启，身份不符则 UNKNOWN。
- [x] 中文服务页面、项目入口、配置编辑、确认、状态、运行详情与历史日志。
- [x] 19 项业务测试通过（8 回归 + 10 Supervisor/IPC + 1 JVM）；5 个 ignored 仅为被测试调用的子进程 fixture。
- [x] pnpm check:rust、pnpm build、pnpm format:check、cargo fmt 检查及 macOS debug .app 打包通过。
- [x] 原生 GUI 真实配置/启动/重启/日志；GUI exit code 0 后 HTTP 200 与日志继续；最终测试服务 STOPPED，测试 Core 退出。

所有测试配置和运行数据位于隔离目录；未向正式项目库导入测试服务，未读写用户 Keychain。未提交、推送、发布或安装系统自启动配置。浏览器服务未启动，Desktop QA 已退出；localhost 的服务定义保留。

本阶段原生验收发现并修复 UDS 大响应截断，回归使用超过 8 KiB 的配置验证。另修复 TERM 正常停止收尾时序与探测间隔长于超时的边界。当前未覆盖范围：Intel/macOS 12、真实 Keychain 交互、具体 Maven/Gradle 应用；仅提供 loopback HTTP 健康检查。

## Phase 3：工作区、CLI 与 MCP（2026-11-12）

Phase 0–2 历史记录保留。当前范围与使用方法见 [PHASE-3.md](PHASE-3.md)。

- [x] 跨项目工作区组新建/编辑/入口顺序/移除、启动记录与实时服务状态。
- [x] 服务依赖持久化、确定性拓扑展开、自依赖/重复/缺失/循环检查、单独启动依赖门禁。
- [x] 60 秒计划确认，绑定工作区/服务版本和运行实例；逐个等待 READY，编排过程预留服务，阻止重叠操作。
- [x] 失败/取消逆序回滚，仅停止本次创建的实例，保留既有与后来重启的运行；不自动强杀，失败可见。
- [x] Core 中断恢复：启动前捕获旧任务，按 service_runs.workspace_run_id 找回归属并回滚，不继续未完成启动链。
- [x] clap CLI 项目扫描/明确候选导入/打开、服务控制/日志/历史、端口查询、工作区控制/历史、授权管理；JSON 输出、非交互确认与错误码。
- [x] 标准 stdio MCP 初始化/通知/查询/控制工具，兼容协议版本协商、参数 schema、协议错误与 isError；stdout 不混入诊断。
- [x] 默认只读；Core 端校验范围授权、全部依赖配置版本、令牌归属/动作/对象、撤销状态；限制扫描根目录和扫描会话，导入明确候选须再次确认。
- [x] GUI 授权范围审阅、一次性显示令牌、撤销、最近操作；凭证仅存摘要，审计不存原始请求/环境值/凭证，非 UUID 对象不写审计 subject。
- [x] SQLite v3 事务迁移、v2 备份、旧服务 JSON 默认字段兼容；MVP/架构/技术栈/项目规则/README 同步。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm test` | 30 passed，0 failed：8 项目/进程 + 1 JVM + 15 Supervisor/工作区/迁移 + 6 CLI/MCP；5 个 ignored 仅是被测试单独启动的 fixture |
| 工作区真实进程 | Node 延迟日志就绪后下游才启动；复用既有服务、失败回滚、取消、预留、旧确认失效、循环、后来重启保留、正常停止超时可见均通过 |
| Core 中断 | 实际 SIGKILL 隔离测试 Core；清空工作区 owned_run_ids 模拟写记录间隙，重启后仍根据服务归属回滚新增运行，原先运行保留 |
| CLI/MCP | 真实 CLI 子进程与 stdio 客户端；非交互 --yes、共享状态、日志、退出码、只读、越权、撤销、错客户端/错对象确认、配置变化、受限扫描导入与凭证不落库/审计通过 |
| MCP 协议 | malformed JSON、null id、缺失初始化参数、初始化前调用、参数 schema、通知无响应、ping、旧版本输出与未知版本协商通过 |
| `pnpm check:rust` | workspace 通过 |
| `pnpm build` | TypeScript strict + Vite production build 通过 |
| `pnpm build:cli` | 生成 target/debug/devnook；未安装全局命令 |
| Prettier / rustfmt | 格式检查通过，无忽略类型或关闭检查 |
| macOS `.app` | debug 打包通过，约 40.20 MiB；后续 Rust 修改另运行 no-bundle 构建 |
| 浏览器预览 | 独立 Ego task space，工作区/Agent 页面在 375 / 768 / 1024 / 1440 宽度无横向溢出，写操作禁用；桌面/移动截图已检查，未注入样例运行数据 |
| 原生应用 | localhost MCP 启动隔离目录 `.tmp/phase3-native-qa`，确认新导航与 Core 连接；工具随后报告用户正在操作窗口，按规则停止原生自动化，未修改用户当前界面 |

原生工作区表单、启动确认、授权表单的人工交互尚未完成；后端行为已有自动化集成测试覆盖，不将其冒充原生验收。没有向正式数据库导入测试项目/服务，没有创建真实 Agent 授权或修改任何实际 MCP 客户端配置。真实 Keychain、Intel/macOS 12 和外部 MCP 客户端配置 UI 仍未验收。

验收修复：原有后代清理测试在 runner 写 STOPPED 与内核观察最终退出之间直接断言，改成有界等待真实退出；Core 故障测试明确等待 SIGKILL 生效后再启动下一客户端，避免把信号发送当作退出完成。没有对已发送写操作增加自动重试。

浏览器任务已结束，Web UI 开发服务已停止。原生 Desktop QA 因用户接管保留打开，其 localhost 定义使用 Phase 3 隔离数据目录；没有停止用户接管的窗口。Ego Lite 提示有更新，本轮未升级。未提交、推送、发布、安装 LaunchAgent 或修改系统配置。

## 端口页布局调整（2026-11-12）

- 端口页外壳限制在窗口高度内，压缩标题、统计栏和顶部间距；搜索筛选与底部状态固定，列表和进程详情各自按需滚动。
- 移除端口面板、列表和空态原有的固定高度限制，剩余高度交由布局分配；列表行更紧凑，保留置顶列表表头，并支持键盘聚焦、独立滚动与可见焦点。
- 复用 640px 断点覆盖桌面应用的 760px 最小窗口宽度；窄窗口中的侧栏可独立滚动。改动只在端口页启用，项目等其他页面保留原有整页滚动。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 问题复现 | 修改前 1380×900 浏览器预览的文档高度为 1081，端口面板底部超出窗口 |
| `pnpm check` / `pnpm build` | TypeScript 严格检查与 Vite production build 通过 |
| `pnpm format:check` | 全部前端源码通过 Prettier 检查 |
| `pnpm tauri build --debug --bundles app` | 本机 debug 可执行文件及 `target/debug/bundle/macos/DevNook.app` 构建成功，约 40.22 MiB |
| 布局与独立滚动 | 从既有 Phase 3 隔离 Core 只读捕获 68 条真实 TCP 绑定及 Vite 进程详情，在独立浏览器任务中通过临时只读 IPC 适配器回放；760×560、768×700、1024×768、1380×900、1440×900 均无整页横向或纵向溢出，列表和详情分别在自身边界内滚动 |
| 交互与空态 | 实测列表滚轮滚动、详情键盘滚动互不影响，搜索筛选坐标与文档滚动位置保持不变；单端口列表没有多余滚动，搜索无匹配空态和 IPv6 筛选正常；浏览器真实空态截图与真实快照回放截图均已检查 |
| 其他页面 | 切换至全部项目后端口页专用布局类移除，主内容恢复原有 `overflow: visible` 整页滚动 |

本轮只改前端布局与本记录，未修改 Core 或进程控制逻辑，未对用户进程发送控制信号、写入正式数据库或创建 Agent 授权。浏览器回放验证不等于原生 WebView 交互验收；本轮未操作此前由用户接管的原生窗口。验收浏览器任务已结束，本轮启动的 Web UI 服务已停止；原生 Desktop QA 保持运行。Ego Lite 提示有更新，未升级。未提交或推送。

## 项目页布局补齐（2026-11-12）

用户后续截图指出“全部项目”页仍出现整页滚动条。上一轮只覆盖端口页，项目空态仍使用 30–38rem 的最小高度，标题和统计区域也保留原有大间距；1380×900 浏览器预览在项目数为 0 时文档高度仍达 1057。

- 将端口页固定外壳和紧凑顶部扩展为项目与端口共享工作台布局，覆盖全部项目、收藏、发现监听、未发现监听及端口页。
- 项目页搜索、筛选、视图切换、排序和底部状态固定；新增独立项目内容滚动区域，卡片、紧凑和表格视图共用，表格表头在内容区内置顶。
- 空态按剩余空间展开，覆盖原有固定最小高度；缩小插画与文案间距，低窗口高度下收起装饰内容，保留说明和扫描操作。没有通过隐藏滚动条遮盖超出的内容。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 严格检查及全部前端 Prettier 检查通过 |
| `pnpm tauri build --debug --bundles app` | 包含 TypeScript / Vite 前端构建及本机 debug 应用打包，成功生成 `target/debug/bundle/macos/DevNook.app`，约 40.22 MiB |
| 项目空态 | 760×560、768×700、1024×768、1380×900、1440×900、1920×1080 六种窗口，四类项目页共 24 项检查通过；文档宽高等于窗口宽高，空态内容区无多余滚动，底部状态可见；桌面与最小窗口截图已检查 |
| 有数据的三种视图 | 独立浏览器页使用 72 条明确标识为 Layout QA 的临时项目 fixture；六种尺寸 × 卡片/紧凑/表格共 18 项检查通过，内容滚动范围受限于项目区，工具栏和底部状态留在窗口内 |
| 交互与错误状态 | 项目区真实滚轮滚动 500px 后文档滚动为 0，搜索工具栏坐标不变，表格表头保持在项目区顶部；无匹配搜索、技术栈筛选、收藏和监听不可用时的空态检查通过；Core 不可用错误提示保持可见 |
| 端口页回归 | 六种尺寸均无整页溢出，端口面板可用高度均超过 100px；沿用原有列表与详情独立滚动结构 |

本轮只修改 `App.tsx`、`styles.css` 与本记录。项目 fixture 仅存在于独立浏览器页的只读测试适配器中，未写入任何数据库；所有真实本机 Core 调用均被该适配器拒绝，监听数据未使用样例替代。未执行项目打开、编辑、导入、停止进程或授权动作。原生 WebView 本轮未进行交互验收，未提交、推送或发布。

## 桌面下拉框统一（2026-11-12）

将项目技术栈/分类、扫描深度、项目与设置页的默认 IDE、端口项目/地址族/进程归属、服务项目筛选/运行记录、服务编辑器所属项目/运行类型/就绪检测共 13 处下拉框接入共享 `Select.tsx`。展开菜单由应用渲染，沿用现有深色与绿色选中样式，避免 macOS 系统浅色弹出菜单覆盖深色界面。没有新增依赖。

- 统一按钮高度、圆角、边框、箭头与选中勾选标记；长触发文案省略，菜单内完整换行；无可选项目时禁用触发按钮并提供提示。
- 菜单位于页面或最近的原生 `dialog` 内，以固定定位避开内容区裁剪；根据窗口边界向上展开或横向避让，长列表只在菜单内滚动，短列表按内容展开。
- 保留受控选项值和业务回调；方向键跳过禁用项，支持 Home/End、PageUp/PageDown、字符定位及 Enter/Space 确认。Esc、Tab、失焦或外部点击取消未提交的高亮选择；菜单内 Esc 不关闭所在弹窗。键盘语义设计参考 [WAI-ARIA Select-Only Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/)，没有将示例当作完整的辅助技术验收。
- 必填字段保留隐藏的原生 select 执行浏览器表单约束校验，错误聚焦到可见按钮；所有用户可见下拉框均使用共享组件。所属项目表单标签与触发按钮显式关联。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` | TypeScript 严格检查通过 |
| `pnpm format:check` | 全部前端源码通过 Prettier 检查 |
| `pnpm tauri build --debug --bundles app` | 包含 TypeScript / Vite 构建和本机 debug 打包，生成 `target/debug/bundle/macos/DevNook.app`，约 40.22 MiB |
| 共享组件交互 | 独立临时 React 验收页实测方向键跳过禁用项、移动高亮不提交、Esc 取消、Home/End/字符定位与确认、鼠标选择、Tab 取消、空选项/只读禁用、必填阻止提交与选择后提交、外部点击关闭 |
| 弹窗层级 | 使用现有原生 HTML dialog 的 Modal，在裁剪容器内打开菜单；确认菜单仍可见并接收指针、Esc 只关闭菜单、再次选择更新表单值 |
| 长列表与边界 | 60 条长中文选项，375×640、760×560、1024×768、1380×900 四种窗口均保持菜单在窗口内；End 定位最后一项并仅滚动菜单，文档滚动位置保持为 0 |
| 紧凑筛选菜单 | 项目技术栈 7 个选项，在 760×560、1024×768、1380×900 均无菜单内部多余滚动条，页面宽高仍等于窗口宽高 |
| 应用页面 | 实测项目技术栈/分类、端口地址族、设置 IDE 未保存选择及服务项目筛选；使用隔离项目 UI fixture 打开实际服务表单，实测所属项目标签、隐藏必填校验、Python 运行类型及 HTTP 就绪方式选择，关闭表单未保存 |
| 视觉检查 | 项目筛选、弹窗菜单、长列表边缘和实际服务编辑器截图已检查；源码扫描只在共享组件必填校验分支保留隐藏原生 select |

本轮修改 `Select.tsx`、`App.tsx`、`ServicesPage.tsx`、`components.tsx`、`styles.css` 与本记录。测试页与 UI fixture 位于忽略目录和独立浏览器任务，不写真实数据库；所有配置保存、扫描、启动/停止、进程归属写入和授权调用均未执行，Core 和权限策略未改动。只读盘点确认已有 DevNook 原生应用仍在运行，本轮未重启或操作其窗口；原生 WebView 与 VoiceOver 尚未实测。验收浏览器任务与本轮启动的 Web UI 服务均已关闭，Ego Lite 提示有更新但未升级。未提交、推送或发布。

## 服务页高度与信息精简（2026-11-13）

- 服务页移除宣传眉题、大标题说明与重复来源标签；项目上下文、视图页签和项目操作合并为紧凑页头，TCP 时间与刷新合并到搜索工具栏。其他页面保留既有页头。
- 列表压成名称 / 状态、端口 / 项目或相对目录两行，保留一个快捷启停入口，移除与行选择行为相同的日志按钮；外部服务零项不再展示大块说明，未知 / 读取失败继续明确展示。
- 托管详情合并标题、状态与操作；只展示一处实际端口摘要，完整绑定移入运行详情；编辑 / 移除与日志清理分别通过可用键盘操作的更多入口访问。日志使用剩余高度，记录选择、搜索共用一行工具栏，输出区域可聚焦并独立滚动。
- 草稿改用“配置启动方式”标题，减少服务名重复，压缩表单及底部留白；沿用现有主题语义变量。未变更 Core、配置模型、协议、命令解析、版本确认、控制调用或权限边界。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm build` / `pnpm format:check` | TypeScript、Vite production build 与全部前端 Prettier 检查通过 |
| `pnpm tauri build --debug --no-bundle` | 成功生成 `target/debug/devnook-desktop`，包含最新前端资源；未替换运行中的 `.app` |
| 浅色 / 暗色布局 | 复用此前真实隔离数据库快照，浏览器注入只读回放适配器；全局服务页覆盖 760×560、1024×768、1380×900、1920×1080，项目服务页再覆盖两主题 × 四尺寸，均无整页横向 / 纵向溢出。主题切换和浅暗截图已检查 |
| 内容高度 | 760×560 工作区起点约 154px，1380×900 约 157px；1380×900 日志约 517px 高，占右侧约 71%，日志内部 PageDown 后 scrollTop 为 558、详情与文档滚动均为 0；项目服务列表行约 65px |
| 日志与更多入口 | 搜索 / 清空、历史记录选择、日志更多入口可见与外部点击关闭、服务更多入口 Tab 聚焦 / Escape 关闭并回到触发项、编辑入口打开原表单均通过；草稿页在 760×560 可见提交按钮 |
| 状态与确认 | 仅在隔离浏览器内模拟 READY / UNKNOWN / STOPPING / CRASHED，检查对应操作可见性 / 禁用、错误信息及端口无监听的独立语义；启动 / 重启预览、强停需输入进程组 ID 且确认按钮初始禁用、端口读取失败显示未知均通过；所有确认均取消，未发起实际执行 / 停止 / 保存 / 清理请求 |
| 调用一致性与回归 | TypeScript AST 对比确认服务页 12 处 Core 调用及参数表达式保持一致；启动方案空态、搜索无匹配、展开运行详情和小窗口内部滚动均已检查 |

历史快照及 UI 状态模拟仅用于布局和入口验收，不作为当前本机进程事实；没有接入真实 Core 或写入正式数据库，没有对任何真实服务发送控制信号。原生构建通过不等于原生 WebView 交互验收，本轮未操作用户现有窗口。盘点确认固定路径旧 `.app` 的 GUI、Core、worker 仍在运行，按项目规则保留，待用户正常退出后再更新应用包及清理旧副本；没有生成额外 `.app` 或停止旧进程。浏览器任务和本轮 Web UI 服务在验收后关闭。Ego Lite 提示可更新，未升级。未提交、推送或发布。

## 服务布局原生预览包（2026-11-13）

- 按用户要求重新执行 `pnpm tauri build --debug --no-bundle`，再将最新可执行文件交给 Tauri bundler，使用固定的 `target/preview/debug/bundle/macos/DevNook.app` 输出独立预览包（约 44.07 MiB）；原 `target/debug/bundle/macos/DevNook.app` 未覆盖。
- 预览包补齐本机 ad-hoc 资源签名后，`plutil -lint` 与 `codesign --verify --deep --strict` 均通过。通过系统 `open -n` 打开，确认新 GUI 进程来自预览路径，并在原生 WebView 看到紧凑服务页与真实服务列表。用户操作窗口后停止界面控制。
- 打开前后只读比较现有 Core 返回的服务运行记录、状态、PID / PGID、runner 微秒启动身份、配置版本与 workspace_run_id，均保持一致；Core PID 65870、runner PID 95832 和服务 PID 95836 的启动时间及命令也一致。`backend` 继续 READY，Core 核验的实际 TCP 监听仍为 `:5001`。
- 未发送任何服务控制信号或调用配置写入；未退出、重启或替换 Core / runner。核对时旧 GUI 已退出，但旧包仍被后台 Core / runner 使用，因此按规则保留；新版窗口保持打开供用户查看。打包中间的未运行可执行副本已核对并清理，没有累积额外验收包。

## 外部服务详情精简（2026-11-13）

- 仅调整 `ServicePorts.tsx` 与相关样式：标题旁集中监听状态和项目归属按钮，只读标识、项目、PID 合并一行；监听地址 / 协议族、命令、目录改为紧凑标签和值，移除两层卡片、重复 PID 和解释段落。
- `ListeningPorts` 增加仅供外部详情使用的紧凑展示，原默认模式继续用于托管运行详情和项目归属弹窗；清理由本次移除卡片产生的无引用样式。沿用语义主题变量，不修改 Core 或服务操作。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 严格检查、全部前端 Prettier 检查通过 |
| `pnpm tauri build --debug --no-bundle` | TypeScript / Vite production build 和原生可执行文件编译通过，未覆盖或重启正在运行的应用包 |
| 浅暗布局 | 从现有 Core 只读捕获真实外部服务 `node server.mjs` 的监听与归属数据，在隔离浏览器回放；两主题 × 760×560 / 1024×768 / 1380×900 共 6 项检查无整页或详情横向溢出，详情内容高约 145–163px；桌面和最小窗口截图已检查 |
| 信息与归属入口 | 详情 PID 仅出现一次，完整地址、协议族、命令与目录保留；唯一操作为项目归属。实测打开原归属弹窗、显示原指纹 / 只读说明与非紧凑监听信息、Escape 关闭；未提交关联，适配器未收到任何写入或进程控制调用 |
| 逻辑与服务保全 | TypeScript AST 确认 `ProcessAssignment` 完整逻辑保持一致；修改前后只读比较 Core 的服务运行记录、状态、PID / PGID、runner 微秒启动身份、配置版本及 workspace_run_id 均一致；Core、runner、托管服务与观察的外部服务进程 PID / 启动时间 / 命令均未变化，`backend` 仍 READY |

验收数据与只读适配器仅在忽略的临时目录及独立浏览器任务中使用；未写入真实项目归属、配置或数据库，未操作现有原生窗口，未向服务发送信号。本轮只编译新可执行文件，正在运行的 `.app` 保持原样，尚未包含本次外部详情调整。验收浏览器和本轮启动的 Web UI 服务已关闭。未提交、推送或发布。

## 侧栏精简与新版打开（2026-11-13）

- 移除“我的工作台 / Personal workspace”、工作空间分组标题、Logo 英文副标题和底部宣传卡片；同步清理由本次删除产生的无引用样式。
- 主导航改为全部项目、已收藏、服务管理、端口管理，保留项目 / 收藏数量，取消侧栏端口计数；CLI 与 MCP 移至底部设置旁。底部状态简化为后台连接文案，保留原连接判断、快捷键、选中态和浅暗主题；版本信息继续在设置关于区域显示。
- 修改范围为 `App.tsx`、`styles.css`、`theme.css` 及设计 / 验证记录，未改 Core、服务管理或端口归属逻辑。新版也包含上一轮已完成的外部服务详情精简。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 严格检查、全部前端 Prettier 检查通过 |
| `pnpm tauri build --debug --no-bundle` | TypeScript / Vite production build 与原生可执行文件编译通过 |
| 浅暗主题与尺寸 | 隔离浏览器回放真实项目 / 监听快照，两主题 × 760×560 / 1024×768 / 1380×900 共 6 项检查通过；文档无整页溢出，侧栏无多余滚动，底部连接状态始终在窗口内，主导航与工具导航顺序正确；浅暗桌面及最小窗口截图已检查 |
| 导航与连接 | 实测四个主导航选中态 / 页面切换、Tab + Enter 导航、设置选中与关于版本可见；模拟连接失败时显示“后台未连接”、灰色状态点及数量 `—`，手动重连恢复“后台已连接”；无真实配置写入或服务控制请求 |
| API 一致性 | TypeScript AST 比较确认 `App.tsx` 的 14 处 Core 调用及参数表达式保持一致 |
| 打包与原生窗口 | 使用固定 `target/latest/debug/bundle/macos/DevNook.app` 输出约 44.07 MiB 的新包，补齐本机 ad-hoc 资源签名，`plutil -lint` 与 `codesign --verify --deep --strict` 通过；系统 `open -n` 打开后，确认新 GUI 来自最新包路径，原生窗口真实项目列表、简化侧栏、导航顺序与后台连接状态均已观察，保留窗口供用户查看 |
| 服务保全 | 打开前后服务运行记录、状态、PID / PGID、runner 微秒启动身份、配置版本、workspace_run_id 完全一致；Core、runner、服务及实际监听子进程的 PID / 启动时间 / 可执行文件均未变化，`backend` 仍 READY，Core 核验监听仍为 `:5001` |

本轮未退出、重启或覆盖现有 Core / runner 或应用包，未对用户服务发送信号。原 `target/debug/bundle/macos/DevNook.app` 仍供后台使用，旧 `target/preview/debug/bundle/macos/DevNook.app` GUI 仍在运行，按规则保留至正常退出后清理；新包的未运行打包中间副本已核对并清理。隔离浏览器与本轮启动的 Web UI 服务已关闭，最新原生窗口保持打开。未提交、推送或发布。

## 紧凑项目列表与分类分组（2026-11-13）

- 项目默认紧凑列表，压缩行内留白并保留项目、路径、技术栈、监听状态及原操作；卡片和表格共用原项目渲染与控制入口。
- 增加“不分组 / 按分类分组”，对筛选后的结果分组并显示数量；组可通过按钮或键盘折叠，未分类置底、不出现空组或重复项目，分组行不重复分类名。无任何分类时保持平铺。搜索自动展开匹配组，清除后恢复平时的折叠选择。
- 项目编辑使用已有分类下拉，可新建分类或设为未分类；名称去除首尾空白，并按现有 Core 的 80 UTF-8 字节限制校验。分类仍保存在原 category 字段，不新建分类表、不增加侧栏树。分类过滤使用独立内部值，避免名称 ALL 等与筛选哨兵冲突；最后一个成员移出当前分类后恢复全部分类。
- 新增 `ProjectPresentation.ts` 与 `CategoryPicker.tsx`；展示偏好以版本化 localStorage 保存视图、分组、排序和折叠状态，搜索和筛选不持久化。损坏数据恢复默认；存储失败保留本次交互并提示。更新 README、MVP、架构、技术栈与设计说明；无依赖、Core、协议、数据库 schema 或服务配置变更。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 严格检查、前端 Prettier 检查通过 |
| `pnpm tauri build --debug --no-bundle` | TypeScript / Vite production build 与原生编译通过 |
| Core 隔离持久化 | `cargo test -p devnook-core --test core persistence_dedup_edit_and_remove_preserve_source -- --exact` 通过（1 passed）；测试使用 TempDir，分类在数据库重开后保留，移除档案不删除源目录 |
| 分组与筛选 | 96 条明确标识为 Layout QA 的项目元数据 fixture 分为 6 组，每组 16、总数及唯一 ID 均为 96；收藏 24、技术栈 / 分类组合空态、字面分类 ALL 筛选 16、基于真实捕获监听的端口筛选 1 均通过；无分类时显示 96 条平铺项目 |
| 分类编辑 | 隔离浏览器内存适配器通过实际表单验证已有分类、新建、首尾空白清理、必填阻断、中文超 80 字节阻断、设为未分类，以及分类消失后的筛选恢复；没有向正式数据库提交编辑 |
| 展示偏好与键盘 | 默认紧凑、不分组、最近添加；切换到表格 / 分类分组 / 名称排序并折叠后重载全部保留；搜索暂时展开、清空恢复原折叠；Space / Enter 可切换组；损坏 JSON 降级、存储读写失败提示且仍可切换布局通过 |
| 浅暗主题与尺寸 | 两主题 × 760×560 / 1024×768 / 1380×900 × 紧凑 / 卡片 / 表格共 18 项检查通过；文档无多余溢出，底部状态可见，项目内部滚动。浅暗桌面 / 最小窗口与窄窗口新分类编辑截图已检查 |
| Core 调用一致性 | TypeScript AST 对比确认 `App.tsx` 原 14 处 Core 调用与参数表达式保持一致；未改变服务启停、监听或项目归属逻辑 |
| 打包与原生观察 | 上轮 preview GUI 已正常退出，核对路径及无运行引用后清理旧 preview 包；固定 `target/preview/debug/bundle/macos/DevNook.app` 生成约 43.83 MiB 新包，ad-hoc 签名、`plutil -lint`、`codesign --verify --deep --strict` 通过。系统 `open -n` 打开，新 GUI 来自 preview 路径；原生截图和辅助功能树确认 102 个真实项目、默认紧凑、分组入口、浅色主题与后台已连接 |
| 服务保全 | 打开前后服务运行 ID、READY、PID / PGID、runner 微秒身份、配置版本及 workspace_run_id 完全一致；Core、runner、npm 服务与监听子进程 PID / 启动时间 / 可执行文件不变，Core 核验的 DEVNOOK 监听仍为 `:5001` |

验收浏览器任务及本轮启动的 Web UI 已关闭；最新原生窗口保留供用户查看。真实项目的分类没有被自动分配或修改；分类写入交互为内存隔离验收，持久化由 Core 的临时数据库测试验证。原 `target/debug/bundle/macos/DevNook.app` 仍供 Core / runner 使用，`target/latest/debug/bundle/macos/DevNook.app` 旧 GUI 仍在运行，因此保留这两份包，待正常退出后再清理；新包未运行的打包中间副本已核对并移除。未停止、重启或覆盖现有 GUI / Core / runner，未向用户服务发送信号。Ego Lite 提示可更新，未升级。未提交、推送或发布。

## 多选项目批量分类（2026-11-13）

- 结果栏增加“批量分类 / 退出多选”，紧凑、卡片与表格共用项目复选框；可全选当前筛选结果、选择整个分类组，部分选择显示半选状态，折叠不丢失选择。新建分类、已有分类及设为未分类复用原 CategoryPicker；未选择目标时不允许保存。
- 勾选与批量目标仅保存在当前界面。搜索 / 筛选切换清空勾选，实时快照或项目编辑导致项目退出当前结果时取消其勾选；导航离开项目页退出多选。多选时收起统计条、全选合并到结果栏，批量栏有高度上限，错误或新分类输入保留项目滚动空间；退出恢复原浏览布局。浅暗主题沿用语义变量。
- `ProjectBatch.ts` 仅串行调用已有 list_projects / edit_project：每项保存前重新读取项目，保留当时的名称、默认应用与收藏，仅替换分类；ID 去重，同分类跳过写入，首个错误停止且不自动重试。UI 显示进度、锁定重复提交和项目编辑 / 导航，成功项取消勾选，未完成项保留并提示核对后重试。逐项目持久化，未引入跨项目事务或并发隔离保证。
- 修改 `App.tsx`、`CategoryPicker.tsx`、`styles.css`，新增 `ProjectBatch.ts` / `ProjectSelection.tsx`，同步 README、设计与架构说明。Core、UDS v10、数据库、依赖、服务控制及主题偏好实现保持不变。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 与前端 Prettier 检查通过 |
| 原生构建 | `pnpm tauri build --debug --no-bundle` 通过，包含最终 TypeScript / Vite production build 与原生编译 |
| 保存逻辑定向检查 | 用 TypeScript 编译后的实际 `ProjectBatch.ts` 配合内存调用适配器，验证 ID 去重、保存前重读并保留当前其他偏好、串行写入、同分类不写入、首错停止、不存在项目阻断、UTF-8 80 字节上限及清空分类，均通过 |
| Core 隔离持久化 | `cargo test -p devnook-core --test core persistence_dedup_edit_and_remove_preserve_source -- --exact` 通过（1 passed，8 filtered）；使用临时数据库验证项目编辑、分类持久化与源码保全 |
| 浏览器实际交互 | 96 条 Layout QA 项目 fixture，批量分类 / 全量清空分类通过；逐项勾选、全选、整组选择、半选、折叠保留、Space 清空全选及筛选清空勾选通过。未选目标禁用、空新分类必填、中文超限阻断均通过；六项保存第二项模拟失败后已完成 1、其余 5 保留选择，显式重试成功。保存中搜索及退出多选禁用，退出后统计条恢复 |
| 浅暗主题与尺寸 | 两主题 × 760×560 / 1024×768 / 1380×900 × 三种视图共 18 项通过，文档无多余溢出、批量栏无横向溢出、底部状态可见，列表最小高约 165.6px；760×560 下新分类和失败提示时列表仍约 128.4px。浅暗与窄窗口截图已检查 |
| 原有调用一致性 | TypeScript AST 比较确认 `App.tsx` 原 14 处 Core 调用及参数表达式保持一致；新增保存逻辑只使用原项目读写接口，没有服务控制调用 |
| 打包与原生窗口 | 两份旧 GUI 和原后台包仍运行，未覆盖；新包使用固定 `target/current/debug/bundle/macos/DevNook.app`，约 43.83 MiB。ad-hoc 签名、`plutil -lint`、`codesign --verify --deep --strict` 通过。系统 `open -n` 打开，GUI 进程来自 current 路径；原生截图与辅助功能树确认真实 102 个项目、后台已连接、多选栏、项目复选框和未选择时禁用保存，界面留在多选供用户查看 |
| 服务保全 | 修改前后只读比较运行 ID、READY、PID / PGID、runner 微秒身份、配置版本与 workspace_run_id 全部一致；Core、runner、npm 服务及监听子进程 PID / 启动时间 / 可执行文件未变，Core 核验的 DEVNOOK 监听仍为 `:5001` |

批量写入验收仅使用浏览器内存数据，原生窗口只进入多选、没有保存真实分类或操作用户项目 / 服务。浏览器任务与本轮 Web UI 已关闭，未运行的打包中间副本已核对并移除；原 `target/debug` 后台包、`target/latest` 和 `target/preview` 旧 GUI 包仍有运行引用，因此保留，待正常退出后清理。没有退出、重启或覆盖这些进程和应用包，没有向用户服务发送信号。Ego Lite 提示更新，未升级。未提交、推送或发布。

## 端口页统计口径与筛选数量（2026-11-13）

- 侧栏端口管理继续不显示数量。端口页隐藏原项目库统计条，把当前结果 / 完整快照总数、最近成功读取时间和统计口径集中到筛选下方；列表标题与底部不再重复计数和时间。返回项目页恢复原统计条。
- 数量沿用原列表 PID + 端口合并规则，IPv4 / IPv6 和多个地址计为同一监听项，包含系统与开发工具。搜索、项目及地址族筛选只改变分子；总数从完整成功快照计算。刷新中保留上次有效快照并注明状态；未连接、未读取或读取失败为“—”，成功空快照为 0。
- 仅修改 `App.tsx`、`styles.css`、README、设计与本记录；未改变列表筛选 / 去重、进程详情、归属确认、停止确认、Core 或服务控制逻辑，无依赖 / 协议 / 数据库变更。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 与前端 Prettier 检查通过 |
| `pnpm tauri build --debug --no-bundle` | 最终 TypeScript / Vite production build 与原生编译通过 |
| 真实快照回放 | 通过只读 Core 调用捕获 67 条绑定，在隔离浏览器回放为 61 个 PID + 端口项；初始 61 / 61，端口搜索 1 / 61，无匹配 0 / 61，IPv6 18 / 61，叠加未关联项目 15 / 61，分母与列表行数一致 |
| 状态与更新时间 | 模拟刷新延迟时保留 61 / 61 和上次成功时间，并显示正在刷新；模拟读取失败为“— / —”且无成功时间；成功空快照为 0 / 0 并具有有效时间，恢复后为 61 / 61。适配器只接收主题与项目 / 设置 / 应用 / 监听读取，没有写入或进程控制调用 |
| 浅暗主题与尺寸 | 两主题 × 760×560 / 1024×768 / 1380×900 共 6 项通过：文档无多余溢出，摘要可见、列表无横向溢出，工作区最小高约 277.7px；浅色桌面与暗色最小窗口截图已检查。侧栏无端口数字，返回项目页统计条恢复 |
| 原有调用一致性 | TypeScript AST 对比确认 `App.tsx` 原 14 处 Core 调用及参数表达式一致 |
| 打包与原生观察 | 原 latest GUI 已正常退出，核对无运行引用后更新固定 `target/latest/debug/bundle/macos/DevNook.app`；ad-hoc 签名、`plutil -lint` 与 `codesign --verify --deep --strict` 通过。系统 `open -n` 打开，新 GUI 确认来自 latest 包；原生辅助功能树及截图确认端口页真实 61 / 61、更新时间、统计口径与侧栏无数量，窗口留在端口页供用户查看 |
| 服务保全 | 修改前后只读核对服务运行 ID、READY、PID / PGID、runner 微秒启动身份、配置版本和 workspace_run_id 完全一致；Core、runner、npm 服务与监听子进程 PID / 启动时间 / 可执行文件不变，DEVNOOK 核验监听仍为 `:5001` |

浏览器错误 / 空态仅为隔离验收，不作为本机运行事实；没有写入真实项目库、确认归属或向用户服务发送信号。浏览器任务及本轮 Web UI 已关闭；新包未运行的中间二进制与已退出的旧 preview 包在核对字面量路径和进程引用后清理。原 `target/debug` Core / runner 包及 `target/current` 旧 GUI 仍运行，保留至正常退出后清理，未覆盖或终止。Ego Lite 提示可更新，未升级。未提交、推送或发布。

## 端口页顶部压缩（2026-11-13）

- 端口页移除英文眉题、LOCAL FIRST 标记、装饰圆点与重复简介；其他页面的标题与宣传标记保持原样。紧凑标题、结果数量、更新时间和刷新共用页头，搜索与两个筛选共用下一行，保留一行 PID + 端口统计口径。
- 搜索与下拉控件统一为 2.4rem 高；端口工具栏使用三列网格，清理由原布局产生的无效 flex 断点规则与摘要容器样式。保留语义主题变量、可见焦点、响应式换行及列表 / 详情内部滚动。
- 本轮仅修改 `App.tsx`、`styles.css`、DESIGN 与本记录，未改动 Core、统计 / 筛选规则、刷新回调、详情与归属 / 停止确认流程；保留工作区中已有的高级接入调整，无新增依赖或业务设置。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| TypeScript / 格式 / 构建 | `pnpm check`、`pnpm format:check`、最终 `pnpm tauri build --debug --no-bundle` 均通过，包含 Vite production build 和原生编译 |
| 调用与表达式一致性 | TypeScript AST 对比确认原 14 处 Core 调用、参数表达式，以及 visible / rows / total / hasSnapshot 表达式与修改前一致 |
| 浅暗主题与尺寸 | 两主题 × 760×560 / 1024×768 / 1380×900 共 6 项通过：文档无整页溢出，搜索与两个筛选同一行对齐，页头无横向溢出，英文眉题和宣传标记不再出现；浅色最小窗口与暗色桌面截图已检查 |
| 高度比较 | 对照上一轮端口页布局记录，760×560 工作区起点从约 268.3px 提前到 166.3px，节省约 102px；1024×768 / 1380×900 从约 245.1px 提前到 169.8px，节省约 75.3px |
| 操作与状态 | 使用新捕获的真实监听 / 项目 / 进程详情只读回放，验证 Cmd/Ctrl + k 聚焦搜索、端口搜索 1 / 61、IPv6 18 / 61、叠加未关联项目 15 / 61、原进程详情与停止入口仍存在；刷新中保留原时间并禁用刷新，读取失败显示“— / —”，760×560 下无溢出，恢复后为 61 / 61。适配器只接收读取与主题调用，没有服务控制 / 归属写入 |
| 打包与原生观察 | 固定 `target/preview/debug/bundle/macos/DevNook.app` 重新打包，ad-hoc 签名、`plutil -lint`、`codesign --verify --deep --strict` 通过；系统 `open -n` 打开，进程来自 preview 路径，原生辅助功能树及截图确认紧凑标题、61 / 61、更新时间、搜索 / 筛选与统计口径，窗口留在端口页 |
| 服务保全 | 修改前后只读核对运行 ID、READY、PID / PGID、runner 微秒启动身份、配置版本及 workspace_run_id 完全一致；Core、runner、服务和真实监听子进程的 PID / 启动时间 / 可执行文件未变，Core 核验 DEVNOOK 监听仍为 `:5001` |

浏览器与本轮启动的 Web UI 已关闭，未运行的打包中间副本已核对并清理。原 `target/debug` 后台包、`target/current` 与 `target/latest` 旧 GUI 仍有运行引用，按规则保留，未退出、重启或覆盖。未写入真实项目 / 服务配置，未确认归属或发送进程控制信号。Ego Lite 提示可更新，未升级。未提交、推送或发布。

## 通用桌面尺寸与控件密度（2026-11-14）

- 默认窗口从 1380×900 调整为 1280×800，最小窗口保持 760×560。只调整 Tauri 窗口尺寸，不增加窗口持久化、Core 设置或其他启动行为。
- 共享样式定义侧栏 216px、导航行高 36px、常规控件 32px、紧凑按钮 28px；顶栏统一为 48px。页面上下留白 16px，水平留白在 768px 以下为 16px，其他支持尺寸为 24px；移除随大屏继续放大的侧栏和外边距覆盖。
- 项目、端口、服务、启动方案、设置及弹窗复用尺寸变量；对齐搜索、下拉、表单、视图切换、主题入口和服务工具栏。设置在最小窗口保留左侧导航与底部连接状态，不再切换成顶部导航。各组件字号、字体、语义颜色和服务控制逻辑保持不变。
- 本轮修改 `tauri.conf.json`、`styles.css`、`theme.css`、DESIGN 与本记录。沿用工作区中并行发生的服务浏览器入口调整，不覆盖其他工作。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 与全部前端 Prettier 检查通过 |
| `pnpm tauri build --debug --no-bundle` | 最终 TypeScript / Vite production build 和原生可执行文件构建通过；输出为 `target/debug/devnook-desktop` |
| 字体保全 | 与本轮修改前副本逐项比较，`styles.css` 的 282 条及 `theme.css` 的 4 条字体声明完全一致；根字号实测保持 14px |
| 浅暗主题与窗口尺寸 | 独立 Ego 浏览器任务使用内存隔离的 UI fixture，浅色 / 暗色 × 760×560 / 1024×768 / 1280×800 / 1920×1080 × 项目三种视图 / 端口高级筛选与进程详情 / 服务详情及长日志 / 设置，共 48 项通过。工作台无整页横向或纵向溢出，设置允许正常页面滚动；列表、详情和日志无横向溢出 |
| 统一尺寸 | 各尺寸实测侧栏 216px、导航 36px、顶栏 48px，水平留白分别为 16px / 24px，按钮和输入 / 下拉控件为 28px 或 32px。侧栏无内部溢出，底部连接状态在窗口内 |
| 截图检查 | 已检查浅色默认窗口项目列表、暗色最小窗口端口高级筛选和详情、浅色最小窗口服务详情及暗色最小窗口设置的真实 React 渲染截图 |
| 弹窗、菜单与滚动 | 两主题 × 760×560 / 1280×800，项目编辑 / 添加服务弹窗、长日志滚动、启动方案共 16 项补充检查通过。弹窗与菜单在窗口内，控件为 32px；项目分类支持键盘打开和 Escape 先关闭菜单、再关闭弹窗。日志滚轮后 scrollTop 为 253px，详情与文档均为 0；未保存表单。浅暗小窗口弹窗截图已检查 |

验收 fixture 与展示偏好只存在独立页面内存，未接入真实 Core 或数据库，没有保存项目 / 服务配置或调用进程控制，页面无运行时错误，独立浏览器任务已关闭。本轮复用已有 Web UI 服务，未启动、停止或重配该服务；仅构建原生可执行文件，未替换现有 `.app`、操作用户窗口或新建打包副本。原生 WebView 的布局与新默认窗口开启效果尚未实测。浏览器临时资料位于忽略目录 `.tmp/window-sizing-20261114/`，Ego Lite 提示更新但未升级。未提交、推送或发布。

## 中英界面与系统语言默认值（2026-11-14）

- 首次启动由独立只读 Tauri 命令 `system_language` 读取 macOS 首选语言；只检查第一项，`zh` 及其地区 / 脚本变体选择中文，其余选择英文。浏览器预览使用 `navigator.language`，读取失败默认英文。本机显式 `devnook.language` 优先；自动识别不写成手动偏好，非法存储值按系统默认降级。
- 设置首项增加“界面语言 / Language”，提供简体中文与 English，立即生效并保存到本机，无需提交设置表单。存储失败时仍切换本次语言并显示提示，Core 断连时仍可使用。
- 集中词典当前包含 818 条界面及已知诊断文案，覆盖导航、项目、扫描、端口、服务、启动方案、CLI / MCP 接入说明、选择菜单、确认、校验和辅助标签。日期、时间及显示排序随语言更新；文档 lang 和标题在首屏渲染前设置。
- React 语言订阅只触发重绘，不重新挂载页面或表单。项目名、分类值、路径、命令、用户输入及原始日志保持原文；已知 Core 诊断仅在展示时翻译，未知底层诊断保留内容。原有业务请求及参数表达式保持一致，不改变 Core、UDS v10、SQLite、权限或服务生命周期。
- 原生读取直接复用已锁定的 `objc2-foundation` 0.3.2；Cargo.lock 仅增加桌面包的依赖关联，无新增锁定包或 npm 依赖。更新 README、MVP、架构、技术栈、设计、第三方许可及项目规则。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm check` / `pnpm format:check` | TypeScript 与全部前端 Prettier 检查通过 |
| `pnpm test:ui` | 11 项通过，包含中文语言变体、非中文默认英文、手动覆盖、重开持久化、存储失败、翻译插值与参数保全、词典完整性、旧 WebView 缺少 Object.hasOwn 时的启动翻译，以及中英文未关联项目搜索 |
| `pnpm test` | Rust 工作区全量测试通过；5 个隔离 fixture 入口按既有规则忽略，CLI/MCP、进程身份、端口冲突、服务和工作区回滚等测试保持通过 |
| `pnpm check:rust` / `cargo fmt --all --check` | 工作区 Rust 检查和格式检查通过 |
| `pnpm tauri build --debug --no-bundle` | 最终 Vite production build 与原生构建通过，输出 `target/debug/devnook-desktop`；前端 JS 451.49 kB / gzip 141.23 kB，无新增前端依赖 |
| 系统默认与重开 | 在独立域名的真实 React 页面中模拟原生首选语言，6 个系统语言场景及 2 个手动覆盖重开场景通过：zh-CN / zh-Hant-TW / zh_HK 为中文，en-US / ja-JP / fr-FR 为英文；日语首选、中文次选仍为英文。实际 localStorage 保留手动选择并覆盖相反系统语言 |
| 双语 / 主题 / 尺寸 | 中英 × 浅暗 × 760×560 / 1024×768 / 1280×800 × 项目三视图 / 端口高级筛选与详情 / 服务详情及长日志 / 设置，共 72 项通过。工作台无整页溢出，设置可正常纵向滚动；侧栏 216px、根字号 14px，底部连接状态可见；英文页面排除用户内容与原始日志后无遗留中文界面文案 |
| 表单与降级 | 7 项补充交互通过：双向切换后未保存的刷新间隔仍为 7；存储写入失败时界面转为英文、原手动选择保留并显示失败提示；服务编辑器切换后名称与启动命令保持；CLI / MCP 展开、小窗口空扫描、启动方案与后台断连时语言切换均通过。未提交设置或服务表单 |
| 最终文案及弹窗 | 英文最小窗口复查计数为 Results 4 / total 4，外部服务标题 48px 高且无横向溢出；端口冲突诊断正确显示英文。项目编辑、添加服务、扫描、设置及浅暗主要页面截图已检查；中文目录与分类、原始中文日志仍保留原文 |
| 调用与样式保全 | TypeScript AST 比较确认原有 Core 调用及参数表达式无变化；新命令仅供 GUI 读取语言。共享 styles.css / theme.css 与本轮修改前一致，延续 1280×800 默认窗口、既有字号和主题语义 |

界面验收的 Core / 原生语言响应使用隔离适配器，展示偏好使用专门的 localhost 子域名与真实 localStorage，不接入正式数据库，不修改系统语言、真实 MCP 客户端配置或创建真实范围授权。现有 Rust 测试仅使用其隔离 fixture；未对用户服务发送启停请求。浏览器任务和本轮通过 localhost 启动的 Web UI 已关闭，未替换现有 `.app`、重启用户 Core / runner 或生成额外打包副本。原生 WebView 手动交互、真实系统语言切换及旧 macOS / Intel 实机尚未实测；原生 API 绑定与完整应用构建已通过。实验脚本和截图位于忽略目录 `.tmp/i18n-20261114/`。Ego Lite 提示可更新，未升级。未提交、推送或发布。

## 最新原生包与语言验收（2026-11-14）

- 按用户要求重新构建并打开固定路径 `target/latest/debug/bundle/macos/DevNook.app`。开工先记录实际 Core、runner、托管服务和监听身份，确认 latest 路径无运行引用后才替换包；不覆盖正在被 Core / runner 使用的 `target/debug/bundle/macos/DevNook.app`。
- 本轮不修改功能代码。通过原生辅助功能树、截图和本机 Web Inspector 检查真实打包 WebView；没有使用浏览器 fixture 替代原生验收。语言切换只操作界面偏好，未保存业务设置、项目或服务配置，未发送服务启停请求。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 构建与打包 | `pnpm tauri build --debug --no-bundle` 通过，随后以固定 `CARGO_TARGET_DIR=target/latest` 执行 `pnpm tauri bundle --debug --bundles app` 成功。新包约 45.20 MiB，包含最新中英界面和窗口尺寸 |
| 原生包完整性 | ad-hoc 签名、`codesign --verify --strict --deep`、`plutil -lint` 通过；包内二进制 SHA-256 为 `d286dd7961c6e70901da19600eba61908f5a946a10782557550ce57c6d20843f` |
| 原生窗口尺寸 | 从新包首次打开，未调整窗口。分离 Web Inspector 后，Tauri `inner_size` / `outer_size` 均为 2560×1600，`scale_factor=2`，实际逻辑尺寸为 1280×800；排除了面板停靠挤占 WebView 高度的影响 |
| 实际系统语言识别 | 系统 `AppleLanguages` 首项与新包 `system_language` 均为 `zh-Hans-CN`，首次检查 `devnook.language=null`、文档 lang 为 `zh-CN`。原生项目页、导航和语言设置均正确显示中文 |
| 双向切换与持久化 | 在设置语言菜单选择 English，导航、标题、说明、辅助标签即时更新；原生英文设置页截图检查通过。仅退出本轮启动的新版 GUI，再从同一 latest 包重新打开，项目页和设置仍为英文；随后通过设置切回简体中文，文案即时恢复。最终新版窗口保持打开，停留中文设置页 |
| 现有后台与服务 | 关闭新版 GUI 后及重新打开后，只读 Core 快照的服务运行 ID、READY 状态、配置版本、PID / PGID、runner 微秒启动身份、workspace_run_id、停止标记和历史记录保持一致。Core PID 65870、runner PID 95832、服务 PID 95836、实际监听子进程 PID 95880 及其启动时间 / 可执行路径未变；Core 核验的 DEVNOOK 监听仍为 `:5001` |
| 产物清理 | 新包验收后再次核对字面量路径、进程引用与 `lsof`，清理已无运行引用的 current / preview / browser 旧包、本轮旧 latest 回退副本与 latest 中间二进制，共约 223.70 MiB。保留最新 GUI 包及仍被 Core / runner 使用的 debug 包；未主动退出旧 Core、runner 或用户服务 |

原生 GUI 退出 / 重开不影响后台。本机系统语言没有修改；其他系统语言的默认选择沿用上一节单测与隔离页面验收结果，本轮未在非中文系统或旧 macOS / Intel 真机重测。原生面板已关闭，没有改动真实 MCP 配置或授权。只读前后快照与清理记录位于忽略目录 `.tmp/native-i18n-20261114/`。未提交、推送或发布。

## 中英文开源首页与 MIT 许可（2026-11-14）

- 默认 `README.md` 改为中文开源首页，新增信息对应的 `README.en.md`，页首提供双向语言切换。首页按产品用途、界面预览、功能、源码上手、CLI / MCP、数据边界、开发与贡献组织；不添加未发布的下载入口、远端 CI 成功徽章、用户指标或未实测的发布包体积。
- 原有详细操作、扫描限制、数据与升级说明迁至 `docs/USAGE.md`，更新相对链接，首页保留摘要与文档入口。清除首页中只适用于当前机器的临时工具链说明及重复的实现 / 验收叙述。
- 两版首页分别引用已检查的中文 / 英文 1280×800 端口界面预览，明确标注演示数据；图片从已有隔离验收产物复制到 `docs/images/readme-ports-zh.png` / `readme-ports-en.png`，不依赖临时目录，不包含用户真实项目和进程数据。
- 用户明确选择 MIT 后新增标准 `LICENSE`，版权署名为 `2026 Hresh`；保留第三方许可说明并在两版首页链接。没有修改业务代码、构建配置、依赖、权限或数据模型。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| Markdown 格式 | `pnpm exec prettier --check README.md README.en.md docs/USAGE.md` 通过 |
| 链接与结构 | 62 个本地链接 / 图片引用 / 页内锚点检查通过，代码围栏、段落与 details 标签配对；两张 PNG 均为 1280×800 |
| 中英一致性 | 5 组 Shell / JSON 代码块逐字一致；MCP JSON 可解析，默认仅含 `mcp serve`，没有控制参数或凭证。人工逐节核对功能、平台要求、语言默认规则、进程控制与已知限制，无能力差异 |
| 命令与版本依据 | `pnpm` 别名对照 `package.json`；Node.js 要求对照安装版 Vite 的 `^20.19.0 |  | >=22.12.0`；实际执行 CLI `--help`、`service --help`、`mcp serve --help`，确认命令入口与参数。未执行安装、服务查询 / 写入、启停或重新打包 |
| 使用指南迁移 | 去除旧首页的代码入口段落并修正链接后，迁移正文与原稿逐段相同；保护脚本的数字、代码、术语检查通过，人工复核扫描 / 执行 / 停止 / 升级条件保持 |
| MIT 正文 | 对照 Open Source Initiative 的 MIT 文本，并与本地依赖的标准 MIT 授权正文做空白归一化比较，正文一致；版权归属单独填写，不改第三方版权 |

仅修改文档、许可及首页图片。未重跑无关业务测试，未操作用户 GUI、Core、runner、数据库或正在运行的服务。GitHub 线上渲染、远端克隆和公开发布不在本次操作范围；文档内容依据本地源码、清单与已存在的验收记录核对。原稿与检查记录位于忽略目录 `.tmp/readme-20261114/`。未提交、推送或发布。

## Release DMG、体积优化与 GitHub Pages 官网（2026-11-14）

- 先以默认 Release profile 构建基线，再启用根 workspace 的 thin LTO、单 codegen unit 与符号裁剪；保留 Rust 默认速度优化和 panic unwind。业务源码、权限、UDS v10 与 SQLite v3 不变。
- 固定输出 `target/release/bundle/macos/DevNook.app`、`target/release/bundle/dmg/DevNook_0.1.0_aarch64.dmg` 与 `SHA256SUMS`。目标为 Apple Silicon / macOS 12+，本机使用 ad-hoc 签名；没有 Developer ID 签名或 Apple 公证，不将完整性校验等同于公证。
- 新增 `site/` 中文默认 / 英文独立路径官网：米白与深蓝视觉、产品截图、项目 / 服务 / 端口工作流、可选 MCP、FAQ 与获取入口。参考指定 localhost 仓库和网站的信息结构，文案、代码和自有演示图独立维护，无第三方字体、统计服务或新增 npm 依赖；官网不连接 Core 或执行命令。
- `pnpm site:build` 生成 `dist/site/`，`pnpm site:check` 校验静态链接与发布状态，`pnpm site:preview` 支持 `/devnook/` 项目路径。新增固定 commit 的 GitHub Pages workflow；DMG 通过 Releases 分发，站点清单仍为 `published: false`，未上传资产只显示源码构建入口。
- 同步中英文 README、MVP、架构、技术栈、项目边界、第三方说明和参考记录，新增 `docs/RELEASING.md` / `docs/GITHUB-PAGES.md`，记录构建、签名状态、部署与仓库 About / Topics 信息。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| Release 基线 / 优化构建 | 两次 `pnpm tauri build --no-bundle` 成功。默认主程序 17,892,208 字节，优化后打包前为 10,871,264 字节，减少约 39.2%；前端 TypeScript / Vite production build 同步通过 |
| 打包与实际体积 | `APPLE_SIGNING_IDENTITY=- CI=true pnpm tauri bundle --bundles app,dmg` 成功。最终 `.app` 为 10,841,548 字节（10.84 MB），DMG 为 4,432,224 字节（4.43 MB）；应用比原 47,137,596 字节 Debug 包减少约 77%。MB 使用十进制，Tauri 的 10.34 / 4.23 MiB 为同一产物 |
| 签名与 DMG | `codesign --verify --strict --deep`、`hdiutil verify` 通过；只读挂载后，包内主程序与 Info.plist 和构建产物逐字节一致，架构为 arm64，版本 0.1.0，最低系统 12.0。DMG 包含应用及 Applications 入口 |
| DMG 校验和 | SHA-256：`9b246e40a26fd8ee973f42caf31b10a8b112cd3fb44098499e923748e077b79a`；`scripts/record-release.mjs` 复算并登记体积与校验和，只记录未发布的 ad-hoc 候选 |
| Release 模式测试 | `cargo test --release --workspace --locked` 全量通过，包含进程身份、端口冲突、就绪、正常停止、依赖与回滚、CLI / MCP 授权等既有隔离测试。测试仅操作其临时数据与测试进程 |
| 原生包内启动 | 从只读 DMG 的应用实际打开，确认读取真实项目库、后台已连接及中文语言设置；截图观察通过。仅退出本轮测试 GUI 后卸载镜像，原 GUI、Core、runner 与服务保留 |
| 站点构建 / 发布状态 | `pnpm site:build` 和 `pnpm site:check` 通过；3 项发布逻辑测试覆盖未公开入口、正确资产链接、跨仓库 / 不完整 / 签名状态矛盾的清单拒绝。两种语言各有一份静态 HTML，34 个本地资源与锚点有效，输出 JS 语法通过 |
| 页面布局 | 中英 × 浅暗 × 320 / 375 / 414 / 768 / 1024 / 1440px 共 24 项通过，无页面横向溢出、导航越界或图片丢失。已修正英文 768px 顶栏按钮挤压；正文 16px、辅助文字 14px |
| 页面交互与截图 | 手机菜单 / Escape 焦点、锚点关闭菜单、双向语言路径、主题切换与重开记忆、浅暗应用图和大图链接、MCP JSON 复制 / 剪贴板失败降级、展开 FAQ、获取页体积 / 未发布状态、偏好存储失败降级及 reduced-motion 通过。桌面、375px 中英文、接入区与获取区截图已检查；HTTP 未知路径与越界路径为 404 |
| 对比度 / 运行错误 | 浏览器实际取样正文、次要文字、主按钮和深色接入区，浅暗最小值为 5.70:1；这是取样检查。最终页面未捕获运行错误或未处理 Promise。全局 Storage 失败替身曾干扰浏览器桥接，改为同步恢复 descriptor 的局部替身后通过，不修改浏览器全局配置 |
| 工作流与其他检查 | GitHub Pages Action 从官方仓库核对 commit，`actionlint` 通过；`pnpm check`、`pnpm test:ui`（11 项）与 `cargo fmt --all --check` 通过。新增源码和文档单独执行 Prettier 检查 |
| 既有服务保全 | 前后只读快照的配置版本、运行 ID / 历史、READY、PID / PGID、runner 微秒身份及停止标记一致；Core 65870、runner 95832、服务 95836 与实际监听子进程 95880 的身份未变，DEVNOOK 核验监听仍为 `:5001` |

官网预览通过 localhost MCP 新增独立 `site-preview` 服务（不参与 Start All），未修改或停止现有服务。该预览用于成品审阅。GitHub 远端目前为空仓库，尚未首次提交、推送、上传 Release、启用 Pages 或修改 About。公开发布需要独立授权；没有可用 Developer ID / 公证凭据，Intel、旧 macOS 实机、浏览器下载后的 Gatekeeper 行为及线上 Pages 尚未验收。Ego Lite 提示可更新，本轮未升级。临时验证记录位于 `.tmp/release-pages-20261114/`，官网资源与分发文档不依赖临时目录。

## 官网视觉升级（2026-11-14）

- 按用户要求调整本地官网：石墨 / 冷蓝 / 钴蓝 / 青色分层，重排首屏介绍与操作，加入静态本机架构示意，强化产品截图、工作流、MCP 与获取区域的视觉层次。默认暗色，已保存的浅暗选择仍优先；太阳 / 月亮图标与下一步切换动作对应。
- 修改限定在 `site/style.css`、`site/template.mjs`、`site/content.mjs`、`site/theme.js` 及设计记录。沿用自有产品截图与本机字体，无新增依赖、外部字体或图片请求；示意图仅用 HTML / CSS，不连接 Core、不伪造实时运行指标。
- 保留中文默认 / 英文独立路径、菜单、主题记忆、浅暗产品截图、原尺寸入口、MCP 复制、FAQ 和发布状态逻辑。`site/release.json` 及 DMG 未变，未发布的安装包继续显示源码构建入口。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 静态构建与检查 | `pnpm site:build`、`pnpm site:check` 通过；3 项发布元数据测试通过，双语言页面及 36 个本地资源 / 锚点有效，输出 JS 语法通过 |
| 响应式布局 | 中英 × 浅暗 × 320 / 375 / 414 / 768 / 1024 / 1280 / 1440px，共 28 项通过；无整页横向溢出、越界导航或图片缺失。桌面与手机截图已实际查看 |
| 交互 | 两种语言的手机菜单展开、Escape 关闭并回焦点、锚点导航关闭菜单、主题切换后重开记忆、产品截图切换和大图链接同步、MCP JSON 复制、FAQ 展开、未公开源码入口与体积信息均通过 |
| 主题启动 | 单独执行真实 `theme.js`，验证无手动偏好默认暗色、已存浅色 / 暗色优先、非法值与存储读取失败降级暗色，共 5 项通过 |
| 对比度及运行错误 | 两语言两主题分别取样正文、说明、主按钮、架构图、代码及获取面板，包含渐变背景的保守取样，最低 5.08:1；仅为取样检查。布局和交互路径未捕获 JS、未处理 Promise 或 CSP 错误 |
| 减少动态效果 | 实际模拟 reduced-motion，媒体查询命中、平滑滚动为 auto、按钮过渡为 0s |

复用现有 localhost `site-preview`（4310）供本地审阅，未启动或停止其他服务，未重打包或操作原生应用 / Core / runner。未修改 CI/CD、远端仓库或发布状态，未提交、推送或部署。浏览器截图与检查记录在忽略目录 `.tmp/site-premium-20261114/`；Safari / Firefox 和线上 Pages 未在本轮验收。Ego Lite 提示可更新，未升级。

## 官网石墨配色与产品主视觉（2026-11-14）

- 按用户明确确认的方向调整官网：石墨黑与白灰为主体，取消蓝色标题、背景光晕、网格和大面积蓝色区域；蓝色只保留在主操作、品牌细节和焦点。浅色版同步改为近白与灰色表面，工作流与 MCP 使用中性色。
- 真实应用截图进入首屏右侧并占更大宽度；原架构蓝图收成下方灰色关系说明带。手机先介绍后截图，平板采用双列文案加大图，桌面采用左右布局；保留双语路径、主题记忆、菜单、FAQ 和现有获取逻辑。
- 为统一当前 N 图标，使用现有 React 组件与隔离 fixture 重新采集中英 × 浅暗四张 1280×800 截图，替换 `site/assets/ports-*.png`。截图明确标注演示数据，不调用真实 Core、不展示个人项目；原图链接提供可见入口，与图片链接随主题预览同步。
- 修改范围为 `site/style.css`、`site/template.mjs`、`site/content.mjs`、`site/main.js`、四张站点截图及设计 / 开发记录。无新增依赖、外部字体或图像请求，不修改应用业务源码、发布清单或分发包。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 构建与静态检查 | `pnpm site:build`、`pnpm site:check` 通过；3 项发布状态测试通过，双语页面及 36 个本地链接 / 资源有效；站点修改源码的 Prettier 检查通过 |
| 布局与控件 | 中英 × 浅暗 × 320 / 375 / 414 / 768 / 1024 / 1280 / 1440px，共 28 项通过；1280px 使用 800px 高窗口。无页面横向溢出、图片缺失、可见导航越界或小于 44px 的被测按钮 / 语言 / 原图控件。桌面、手机及中英截图已实际查看 |
| 交互回归 | 中英文的菜单展开、Escape 回焦点、锚点关闭菜单、主题切换后重开记忆、浅暗预览与两个原图链接同步、MCP JSON 复制及失败选中降级、FAQ 展开、未发布源码入口、安装包体积展示均通过 |
| 图标与截图 | 真实 React 页面中采集四张 1280×800 PNG 并逐张查看，语言与浅暗正确、使用当前 N 图标、无运行错误；捕获的 invoke 仅限系统语言 / 主题及项目、设置、开发应用、端口和进程详情的只读 fixture 响应 |
| 可读性与动态偏好 | 两语言两主题取样正文、说明、主按钮正常 / hover、预览、关系说明、代码及发布面板，最低对比度 4.89:1；仅为取样检查。reduced-motion 模拟命中，平滑滚动为 auto、按钮过渡为 0s |
| 运行错误与状态保全 | 浏览器测试未捕获 JS、未处理 Promise 或 CSP 错误；CSS 变量引用均有定义。`site/release.json` 与本轮前逐字一致，仍为未公开的 ad-hoc Release，不出现虚假 DMG 下载入口 |

复用既有 `site-preview`（4310）供本地审阅。只为截图临时启动原本停止的 `web-ui`（1420），采集完成后核对本轮 PID 49146 并停止；现有官网预览及其他用户后台 / 服务未停止，未操作原生 GUI、Core、runner 或真实数据库。截图在独立 origin 和内存 invoke 替身中生成，无真实服务启停调用。未提交、推送、部署或公开发布，未修改 CI/CD、系统语言或真实 MCP 配置。Safari / Firefox 和线上 Pages 尚未实测。记录及回退副本位于 `.tmp/site-graphite-20261114/`。Ego Lite 提示可更新，未升级。

## 面向使用者的 README 与功能展示（2026-11-14）

- 根据当前使用说明和项目、扫描、开发应用、服务、端口、启动方案及高级接入的实际实现，建立 12 项功能覆盖清单；区分已有能力、必要条件、使用入口与截图证据，不把规划中的 IDEA 插件、远程管理或未发布下载写成现有功能。
- 更新中文默认 README 和英文 README：先交代 macOS 桌面产品形态，用找项目、开服务、查端口与组合环境四种任务说明用途，再按项目整理、服务日志、端口排查、依赖编排展开。补充外部服务正常停止 / 独立配置切换、日志历史 / 搜索、实际监听浏览器入口和 GUI 关闭后的后台行为；保留平台与扫描限制、确认与身份核验等边界。
- 官网沿用石墨黑 / 白灰和少量蓝色操作，首屏使用项目库实图及三项明确任务。移除 Core 架构说明带，增加导入预览、服务日志、端口详情、启动方案四段图文；桌面交错排列，手机先说明后图片。首次操作单独归纳，CLI / MCP 位于桌面用法之后，MCP 配置默认折叠。
- 自行采集五组真实 React 界面 × 中英 × 浅暗，共 20 张 1280×800 PNG。截图使用同一组隔离的演示工程、服务与日志，明确标注演示数据，不包含用户真实目录或进程。图片保存在 `site/assets/`，README 复用同一资源；全页图片与原图链接跟随主题，也可单独切换对比截图。
- 本轮修改仅涉及 README 两版、站点内容 / 模板 / 样式 / 前端交互 / 站点截图，以及设计与开发记录。未修改 Core 或应用业务逻辑、系统设置、真实数据库或 MCP 客户端配置；无新增依赖或外部媒体请求。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 构建与格式 | `pnpm site:build`、`pnpm site:check`、两版 README 与站点修改源码的 Prettier 检查通过；3 项发布状态测试通过，双语页面与 66 个本地资源 / 锚点有效，输出 JS 语法通过 |
| README 技术保全 | 两版各 7 个围栏代码块与原稿逐字相同，从“快速开始”起的技术正文经空白规范化后相同。中文技术部分保护脚本通过，并按原文核对平台、命令、权限、数据与进程边界。新增功能表述依据源码 / 说明逐项复核，不将截图模拟状态当作本轮真实服务执行证据 |
| README 链接与截图 | 本地链接、图片和页内锚点检查通过。20 张站点图片均为 1280×800；中文与英文代表性项目库、导入预览、服务日志、端口和启动方案图片已实际查看，图标与当前源文件一致 |
| 页面布局 | 中英 × 浅暗 × 320 / 375 / 414 / 768 / 1024 / 1280 / 1440px，共 28 项通过；图片加载完整，无整页横向溢出、越界导航或过小的被测交互控件。已查看桌面、手机和功能区的实际渲染 |
| 页面交互 | 菜单展开 / Escape 回焦点 / 锚点关闭、主题重开记忆、全部五组截图和各自原图链接同步、MCP 默认折叠 / 展开 / JSON 复制 / 剪贴板失败降级、FAQ、未发布源码入口通过。CLI 示例使用源码构建后的实际相对路径，不假定已安装到 PATH |
| 可读性与运行状态 | 取样正文、辅助文字、主按钮正常 / hover、功能说明、图注和终端示例，最低对比度 4.89:1，仅为取样检查。未捕获 JS、未处理 Promise 或 CSP 错误；所有 CSS 变量引用均有定义。reduced-motion 下平滑滚动为 auto，按钮过渡为 0s |

截图采集通过独立 origin 的内存 invoke 替身展示已有界面：查询返回演示数据，模拟扫描只返回预设候选，不执行真实扫描 / 导入 / 服务启停 / 应用打开。采集期间临时启动原本停止的 `web-ui`（1420，PID 57179），结束后核对身份并停止；既有 `site-preview`（4310）继续供本地审阅，原有运行后台和服务未停止。本轮没有执行打包、提交、推送、部署或公开发布；站点沿用当前未发布的 Release 清单。没有新增业务行为，因此未重跑无关 Rust 测试。Safari / Firefox、GitHub 线上渲染与 Pages 部署尚未实测。

功能覆盖、原稿副本、命令保护、链接检查与界面记录位于 `.tmp/product-story-20261114/`。已有应用图标 / 原生打包文档的独立更新予以保留，仅改官网设计段落。Ego Lite 提示可更新，未升级。

## 服务记录按项目与服务上下文展示（2026-11-14）

- 全局服务列表（包括项目下拉筛选）以项目名称为主标题，下一行保留已保存的服务名、项目相对目录和实际端口；进入单项目页后，以服务名称为主标题。相同服务名可通过不同相对目录区分，项目名加入托管与外部服务搜索。
- 外部记录不再以 node / java 等进程名作为主标题。项目内使用可核实的相对目录与实际监听端口，缺少组件目录时使用“外部服务 + 实际端口”，不猜测前后端用途；运行时退至辅助行，PID 留在详情。IPv4 / IPv6 重复端口不重复命名，快照不可用时不将旧端口作为当前名称。
- 新增前端纯展示模块 `ServicePresentation.ts`，托管 / 外部列表、右侧详情和待配置记录共用上下文命名规则。桌面列表调整为 20rem，窄窗口的状态与区分信息允许换行；项目长名称保留完整提示，项目内外部组件标题可换行保留端口。使用既有主题变量与集中词典，语言即时切换保持选择。
- 更新 `DESIGN.md`，新增 6 项命名与回退测试。改动限于桌面展示、词典、样式与设计 / 开发记录，没有修改 Core、业务配置、协议或持久化格式；保留开工时已有的其他未提交改动。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 类型与构建 | `pnpm check`、最终 `pnpm build` 通过，TypeScript 与 Vite production build 成功 |
| 界面单测 | `pnpm test:ui` 全部 17 项通过；新增覆盖全局 / 项目上下文、同名不同目录、外部目录与实际端口、双栈去重、快照失效、项目缺失 / 根外目录和中英回退 |
| 格式与差异 | 本轮修改的 TypeScript / TSX / CSS / 测试文件 Prettier 检查及 `git diff --check` 通过 |
| 浏览器布局 | 中英 × 浅暗 × 760×560 / 1024×768 / 1280×800 的全局 / 项目列表与托管详情共 24 个场景，以及两种上下文的外部详情共 8 个场景通过；另检查 4 个长项目名 / 长组件路径场景，无整页或服务行横向溢出。已实际查看代表性截图 |
| 行为与错误路径 | 项目名搜索覆盖托管与外部记录；同名 backend 的 api / jobs 目录、同目录不同端口外部实例、待配置标题与右侧详情一致。实时中英切换保留当前选择；端口读取失败沿用既有行为移除过期外部行、数量显示未知，托管实际监听显示未知；重新读取成功后恢复正确名称与端口 |
| 隔离与运行错误 | 独立浏览器 origin 中使用内存 invoke 替身，调用白名单只包含系统语言 / 主题及已有只读查询，无真实服务启停 / 配置保存调用；被测场景未捕获 JS 错误或未处理 Promise |

浏览器验收文件位于忽略目录 `.tmp/service-names-20261114/`，不作为产品运行依赖。通过 localhost 临时启动原本停止的 `web-ui` 供隔离页面验收，结束后核对本轮进程身份并停止；其他预览与原生应用继续保留。未重新打包原生应用，未运行无关 Rust 测试，未提交、推送或发布。原生 WebView / Intel / 旧 macOS 未在本轮重测。Ego Lite 提示可更新，本轮未升级。

### 本轮界面的原生重新打包与打开（2026-11-14）

- 用户要求重新打包并打开最新版后，执行 `pnpm tauri build --debug --no-bundle`，TypeScript / Vite 与 Rust 原生构建通过；使用固定 `CARGO_TARGET_DIR=target/latest` 和本机 ad-hoc 签名执行 `pnpm tauri bundle --debug --bundles app`，输出 `target/latest/debug/bundle/macos/DevNook.app`（arm64，约 48.84 MiB）。运行中的 Release GUI 与 debug Core / runner 包未被覆盖。
- `codesign --verify --strict --deep`、`plutil -lint` 通过。新包主程序 SHA-256 为 `f841b8bd6ca4c27f67aa65e05a2d69e4eb9fd18692d9455e4d8152311ea80ac2`。通过系统 `/usr/bin/open -n` 打开，核对 GUI PID 30883 来自上述 latest 包。
- 原生辅助功能树确认后台已连接；已进入服务管理，全局托管记录以 `tongliao-universe-ui` 为标题，下一行保留 `backend · ./backend` 与实际 `:5001`；外部记录以 `text-lift`、`devnook` 等项目名为标题，运行时处于辅助行。当前选中 `text-lift`，右侧标题同为 `text-lift`，显示实际 `127.0.0.1:3847`、原命令和工作目录。窗口保持打开供用户查看。
- 前后只读快照完全一致：原 Core / runner 的 PID、启动时间和路径、托管服务配置版本、运行 ID、READY、PID / PGID、runner 微秒身份、历史和 DEVNOOK 监听 `:5001` 均保持。仅导航到服务列表，没有保存业务配置或发送服务启停请求。
- 新包启动验证后，再次核对字面量路径与 `lsof` / 进程引用，清理本轮旧 latest 回退包及未运行的打包中间可执行文件。仍在运行的旧 Release GUI / Core 包和双架构公开发行产物保留；未修改发行清单、上传、发布、提交或推送。

构建与身份记录位于忽略目录 `.tmp/service-names-native-20261114/`。本次为本机 Apple Silicon Debug 应用验收，没有执行 Intel 重打包或旧 macOS 真机验收。

## 服务详情操作与 HTTP 默认入口（2026-11-14）

- 按确认方案整理托管与外部详情：顶部集中名称 / 状态与“打开浏览器 + 更多”，非活动托管服务仍以启动为主操作；访问地址、启动命令、工作目录使用统一标签布局。外部副行不重复端口 / PID，运行时、PID、原始监听与地址族进入可展开的进程详情。外部停止、配置和项目归属移入更多菜单，停止单独分隔；沿用原有预览、确认与 Core 资格校验。
- 重整 `ServiceBrowser.tsx`，一次读取候选供主按钮、地址字段、复制和更多菜单共用。默认只展示 / 打开 Core 返回的 HTTP 候选，每个端口优先 IPv4，单端口不展示常驻下拉，多端口选择不会自动打开。“使用 HTTPS 打开”仅在更多菜单中，匹配当前 HTTP 选择的主机、实际 TCP 端口、PID 与指纹，并提示需要服务已有 TLS。
- `BrowserPresentation.ts` 仅选择现有候选，不合成新的可打开 URL；HTTP 80 / HTTPS 443 的 URL 标准端口序列化也保持原 TCP 端口。Core 的打开前身份 / 监听复核保持，拒绝过期地址后刷新但不重放请求；打开中阻止重复提交与修改地址。地址读取失败可从更多菜单重试，原诊断保留在提示中；复制失败使用既有错误反馈。
- 将原有服务 / 日志菜单抽出为共享 `ServiceOptions.tsx`，供外部详情复用；支持点击外部关闭、Escape 回焦点、危险操作分隔与小窗口内部滚动。样式使用现有语义变量，两种语言与主题保持一致；清除本次结构替换后不再使用的旧服务摘要样式。更新 `DESIGN.md`，没有修改 Core、UDS 协议、SQLite、真实服务配置或发布清单。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 类型、构建与格式 | `pnpm check`、`pnpm build`、最终 `pnpm tauri build --debug --no-bundle` 通过；本轮前端文件 Prettier 与 `git diff --check` 通过 |
| 界面单测 | `pnpm test:ui` 全部 21 项通过；新增 4 项覆盖 HTTP 候选去重 / IPv4 优先、IPv6-only、HTTPS 的主机 / 端口 / PID / 指纹匹配、标准端口序列化 |
| 布局与菜单 | 中英 × 浅暗 × 760×560 / 1024×768 / 1280×800 的托管 / 外部详情 24 项，以及菜单 / 进程展开 16 项，共 40 项通过，无整页 / 详情横向溢出或菜单越界。代表性桌面、小窗口、菜单和日志截图已回读；最终复制按钮垂直对齐在真实原生窗口检查 |
| 隔离交互 | 9 组通过：多端口仅列 HTTP / 选择不自动打开；所选 HTTP、HTTPS 和复制端口一致；查询失败 / 重试；重复提交防护；过期身份拒绝后刷新且不重放；TCP 快照失效 / 恢复；剪贴板失败；迁移后的外部配置 / 停止预览请求仍绑定所选 PID；托管打开绑定服务 ID / 已停止服务不采用预期或外部占用端口。均使用内存 invoke / 剪贴板替身，无真实服务启停 / 配置写入，无未处理运行错误 |
| 打包与包完整性 | 固定 `CARGO_TARGET_DIR=target/current` 执行 `APPLE_SIGNING_IDENTITY=- pnpm tauri bundle --debug --bundles app` 成功；arm64 `.app` 为 51,207,851 字节，ad-hoc 签名 strict / deep 与 Info.plist 校验通过。主程序 SHA-256 为 `2a3957d1c94703f3e018712420be9629d6354197ca556c10bbe64c0ef3ea9b51` |
| 原生窗口 | 系统 `open -n` 打开 `target/current/debug/bundle/macos/DevNook.app`，PID 54482 路径核对一致。实际原生 AX / 截图确认后台已连接，已选择 `product-video-batch`；右侧只显示 `http://127.0.0.1:4318/` 与复制，顶部为浏览器主按钮和更多，进程详情默认收起。窗口保持打开供用户查看 |
| 后台与清理 | 前后只读快照完全一致：Core 65870、runner 95832、服务运行 / 配置版本 / PID / PGID / READY / 历史与 DEVNOOK `:5001` 保持。验收临时 `web-ui`（本轮 PID 46331）已核对并停止，浏览器任务结束；current 未运行打包中间二进制已核对并清理，仍运行的旧 latest GUI（30883）及后台包保留，未自动终止 |

本轮记录位于忽略目录 `.tmp/service-details-20261114/`，产品代码和应用包不依赖此目录。正式 Core 与服务只做读取，浏览器打开 / 故障与控制入口的交互测试使用隔离替身；未提交、推送或公开发布。没有重跑无关 Rust 业务测试或重打包 Intel / DMG，Intel 与旧 macOS 真机尚未验收。Ego Lite 提示可更新，本次未升级。

## 后端监听不再突出浏览器入口（2026-11-14）

- 修正将 TCP 监听当作可浏览页面的展示问题：通用 Node / Java / Python 后端或入口不明的服务，详情主区只显示真实监听地址，不出现顶部浏览器按钮，也不生成常驻“访问地址”。更多菜单保留明确标注的“尝试用 HTTP 打开”和需已有 TLS 的 HTTPS 操作；没有自动请求根路径、检测响应或打开浏览器。
- Core 客户端根据当前进程的实际可执行文件与入口，给已知 Vite / Next / Astro / Nuxt / webpack-dev-server 页面工具增加 `web_ui` 展示提示；不按 Node 运行时、项目依赖、目录名或端口推断页面。自定义网页服务器和缺少元数据的旧响应保守回退为监听信息。提示仅用于 GUI 展示，不代表已验证根路径返回 HTML，不影响服务用途分类或控制权限。
- 新字段在 GUI 本地组合现有只读接口时产生，没有升级 UDS v10、数据库或 MCP。打开前仍只按 URL / PID / 指纹及当前监听复核；提示变化不会改变控制资格。托管与外部详情共用规则，已确认页面入口优先选择对应候选，避免同端口的未知 IPv4 进程遮盖已知页面的 IPv6 候选。更新架构、设计与项目规则。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 类型、构建与格式 | `pnpm check`、`pnpm build`、`pnpm tauri build --debug --no-bundle`、`cargo check --workspace` 通过；相关前端文件 Prettier、`cargo fmt --all --check` 与 `git diff --check` 通过 |
| 相关单测 | `pnpm test:ui` 全部 23 项通过；`cargo test -p devnook-core browser` 的 8 项相关测试通过。覆盖真实页面工具入口、通用 Node API、参数伪证、移动打包工具排除、缺失提示降级、已知页面候选优先及身份校验。没有宣称运行完整 Core 测试套件 |
| 隔离界面 | 中英 × 浅暗 × 760×560 / 1280×800 × 托管 API / 托管网页 / 外部 API / 外部网页，共 32 个场景通过，无整页 / 详情横向溢出或运行错误；已查看代表性截图。同一含 Vite 的演示项目中，后端没有主浏览器入口，网页保留入口；旧提示缺失、刷新恢复、手动 HTTP 操作通过，无自动打开。仅使用内存 invoke 替身 |
| 打包 | 固定 `CARGO_TARGET_DIR=target/latest`、`APPLE_SIGNING_IDENTITY=-` 执行 `pnpm tauri bundle --debug --bundles app` 成功。arm64 Debug 包 `target/latest/debug/bundle/macos/DevNook.app` 为 51,228,923 字节；strict / deep 签名与 Info.plist 校验通过。主程序 SHA-256 为 `7ef3850ecbdfd9c714836d998a105b24e4f54b6d0733cc085d7669b95188d527` |
| 原生窗口 | `open -n` 后核对最新 GUI PID 72363 来自 latest 包，后台连接正常。实际 AX / 截图确认 `text-lift` 的主区为 `监听地址 127.0.0.1:3847 IPv4`，没有浏览器主按钮；更多菜单显示“尝试用 HTTP 打开”及提示，未点击打开或服务控制。菜单已收起，窗口留在 `text-lift` 供查看 |
| 后台与清理 | 前后只读快照完全一致，Core 65870、runner 95832、服务配置版本 / 运行 ID / PID / PGID / READY / 历史及 DEVNOOK `:5001` 不变。临时 `web-ui` PID 69398 核对后停止，浏览器任务结束；旧 latest GUI 已自行退出，核对字面量路径、进程与 lsof 后清理其回退包和打包中间程序。仍运行的 current GUI 54482、Core / runner 所在包及双架构发行产物保留 |

记录位于忽略目录 `.tmp/browser-entry-20261114/`。本轮没有请求真实服务的 HTTP 根路径、修改真实服务配置、停止既有服务、重启 Core、提交、推送或发布。尚未重打包 Intel / DMG 或验收旧 macOS；自定义服务器可能需要从更多菜单手动尝试。Ego Lite 提示可更新，本次未升级。

## 最新服务展示同步到 README 与官网（2026-11-14）

- 依据后续修正后的实际源码，同步中英文 README 和官网：全局按项目名、项目内按服务名展示，同项目服务通过名称 / 相对目录 / 实际端口区分，右侧保持一致；网页入口默认 HTTP，HTTPS 位于更多菜单，命令与目录集中展示，进程详情可展开。明确 API 的非页面根响应与未知入口不同，后者仍可尝试打开，自定义 Node 网页服务器也支持浏览器入口，没有沿用上一轮工具白名单排除自定义页面的表述。
- 重新采集项目库、导入预览、全局网页服务、API 详情、项目内服务日志、端口详情和启动方案七组界面，中英 × 浅暗共 28 张 1280×800 PNG，替换原 20 张并新增 8 张 API / 日志图。截图直接来自当前 React 页面，使用同一组隔离演示数据；两个同样以 `node server.mjs` 启动的演示服务分别呈现网页与 API 详情，项目内截图以服务名展示。README 与官网复用 `site/assets/` 文件。
- 官网服务区增加网页入口 / API 详情 / 运行日志的截图切换，保留现有石墨配色与布局；图片、图注、替代文字和两个原图链接同步，主题与预览外观切换保留已选场景。无 JavaScript 时隐藏切换控件，保留默认网页图和原图入口。文案注明截图来自当前源码界面，安装包功能以对应版本的发布说明为准，发行清单与下载信息未改动。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 构建、静态与格式 | `pnpm site:build`、`pnpm site:check` 通过；8 项发布状态测试、双语路由与 66 个本地资源 / 锚点有效。两版 README、站点修改源码的 Prettier 及 `git diff --check` 通过 |
| README 保全 | 两版各 7 个围栏代码块逐字一致，从“快速开始”起的正文逐字一致，外部链接及顺序一致；两版各 32 个本地文件 / 图片链接有效。中文保护脚本只报本次授权新增的功能术语、图片与折叠结构，以及“同一项目”被分词为“一项”；原始报告保留，逐项对照当前源码核对新增主张，不将功能改写宣称为纯润色保真通过 |
| 截图 | 28 张文件尺寸均为 1280×800，采集时断言无整页横向溢出或运行错误；已查看中文浅暗网页 / API、英文项目内日志及官网桌面、手机代表性实图。网页示例显示 HTTP / 主按钮，API 示例不显示主浏览器按钮，项目内标题为服务名 |
| 布局 | 中英 × 浅暗 × 320 / 375 / 414 / 768 / 1024 / 1280 / 1440px，共 28 个场景通过，无整页横向溢出、缺图或小于 44px 的被测按钮 / 语言 / 原图控件 |
| 图库与交互 | 中英 × 浅暗 × 3 场景，共 12 种图库状态通过；图片、图注、alt、双原图链接及唯一选中状态一致。单独预览主题、网站主题切换保留场景，手机菜单 / Escape 回焦点 / 锚点关闭、MCP 复制和 FAQ 通过，两个架构下载入口仍匹配原发行清单 |
| 可读性与回退 | 本轮新增区域正文、说明、图注及图库按钮取样最低对比度 6.26:1，仅为取样检查；被测页面无 JS / Promise / CSP 错误。reduced-motion 下平滑滚动为 auto、按钮过渡为 0s；禁用 JavaScript 后默认图片与原图链接有效，图库选择器隐藏 |

本轮只修改两版 README、站点内容 / 模板 / 交互 / 少量图库样式、28 张站点截图及设计 / 开发记录；保留此前应用 / Core 的未提交改动。复用现有 `site-preview`（4310）供本地审阅；临时启动原本停止的 `web-ui`（1420，PID 93156），截图完成后核对身份并停止，浏览器任务已结束。演示 invoke 只返回内存数据，模拟扫描不执行真实扫描 / 导入，真实浏览器打开和服务控制调用被拒绝；未访问真实 Core、修改真实配置、操作原生应用或重打包。发行清单逐字不变，未提交、推送或部署。记录与原稿副本位于忽略目录 `.tmp/docs-service-showcase-20261114/`；Safari / Firefox 与线上 Pages 本轮未验收。Ego Lite 提示可更新，本次未升级。

## 外部服务配置兼容旧 v10 Core（2026-11-14）

- 真实复现截图中的“未知 Core 操作”：正在运行的 Core PID 65870 返回协议 v10，但未实现 `external_service_configuration`；同一服务的进程详情、项目和清单建议读取正常。新 GUI 不会替换已经运行的旧 Core，因此单纯重新打包无法补上后台接口。
- 在 Core 客户端增加仅供本地 GUI / CLI 的兼容预览：仅在新接口明确返回“未知 Core 操作”时组合 `inspect_process`、`list_projects` 与 `service_drafts`。复用原有外部服务资格校验与草稿构造，读取清单后再次核对 PID / 指纹 / 项目 / 目录 / 监听；其他协议、权限或业务错误不触发回退。清单无法唯一匹配时继续要求用户填写命令，不重放观察命令或复制环境。
- 配置结果增加可兼容旧响应的 `handoff_supported` 提示。旧后台生成的配置预览标记为 false，表单提前说明只支持保存独立配置，保存后不再请求缺失的切换预览；支持原接口的后台保留独立确认切换流程。停止 / 切换仍在 Core 内维护确认与身份校验，不由客户端模拟，不自动停止后台。
- 新增 6 项真实 UDS 客户端回归测试，覆盖旧后台只读调用顺序、清单命令、无 / 多匹配时留空、身份与监听变化、项目资格、新后台旧字段兼容、真实错误传播与 MCP 不得回退。完整测试发现既有 deferred 客户端测试夹具在 macOS 下继承 O_NONBLOCK，按生产服务端已有处理补设阻塞模式，消除响应读取竞态。同步架构说明，保留其他既有工作区变更。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| Rust | `cargo test -p devnook-core` 完整通过：82 项成功、5 个内部夹具按原设计 ignored；`cargo check --workspace`、`cargo fmt --all --check` 通过 |
| 前端 | `pnpm check`、`pnpm test:ui` 的 24 项测试、`pnpm build` 通过；本轮前端文件 Prettier 与 `git diff --check` 通过 |
| 原生构建 | `pnpm tauri build --debug --no-bundle` 通过；固定 `target/latest` 输出、ad-hoc 签名的 `pnpm tauri bundle --debug --bundles app` 成功，strict / deep 签名与 Info.plist 校验通过。主程序 SHA-256：`a8a632598e4307c172706e1e0de3e778c9416e3b3e61fd457cb2ce35d7fa02aa` |
| 真实旧 Core 验收 | 系统 `open -n` 打开 `target/latest/debug/bundle/macos/DevNook.app`，确认 GUI PID 28722 路径一致。原生 AX / 截图实际确认后台已连接，选中 `product-video-batch :4318`，点击更多 → 配置为 DevNook 服务，成功展示表单及旧后台能力提示，没有“未知 Core 操作”。未唯一识别的启动命令保持留空，窗口保留在预览供用户操作 |
| 服务保全与清理 | 前后只读快照中的 Core PID、服务配置版本及完整当前运行记录一致，未保存真实服务配置或发送任何停止 / 启动 / 切换请求。核对字面量路径、进程和 lsof 后，清理旧 latest 回退包、未运行的 current 验收包及 latest 中间程序；运行中的 review GUI、Core / runner 包与公开双架构发行产物保留 |

本轮只交付本机 Apple Silicon Debug 修复版，不更新公开发布清单、不提交或推送。旧 Core 仍不具备一键切换托管能力；本轮未在真实工程保存配置或验收真实切换，相关新后台行为由隔离 Core 集成测试覆盖。Intel / DMG 与旧 macOS 未重测。保全记录位于忽略目录 `.tmp/external-config-20261114/`，不作为产品运行依赖。

## 外部服务自定义启动项自动填充（2026-11-14）

- 修正上一轮仅能打开配置表单、仍要求用户重填已知命令的问题。`product-video-batch` 的 `package.json` 已有 `scripts.library = node video-library/server.mjs`；常规服务建议没有选择这个自定义脚本，按 cwd 唯一匹配后仍得到空命令。
- `service_drafts.rs` 增加外部 Node 服务的清单匹配：在已核验项目内只读检查当前 cwd 的 package.json，将实际运行时 / 完整参数与全部简单脚本匹配，使用清单中的命令生成配置，校验入口文件元数据；不执行命令、不读取入口正文、不复制旧环境。自定义脚本使用脚本名，start / dev / serve 优先使用包名；根目录与组件目录均适用，原有服务建议继续保留。
- 新 Core 配置接口与旧 v10 客户端兼容路径共用自动填充；后者在本机清单读取完成后再复核身份 / 归属 / 目录 / 监听。Shell、运行时调试 / 求值参数、敏感参数、隐藏 / 依赖 / 根外 / 符号链接 / 缺失入口或不匹配的启动项不直接填入。配置保存与独立确认启动 / 切换的边界保持。
- 验证：`cargo test -p devnook-core --test external_configuration_client` 8 项通过（新增根目录 / 组件目录自动填充和不可靠输入拒绝）；`cargo test -p devnook-core --test services external_` 的 8 项相关集成测试通过；`cargo check --workspace`、`cargo fmt --all --check`、`git diff --check`、`pnpm tauri build --debug --no-bundle` 通过。本轮没有修改前端源码，没有重复运行完整前端 / Core 测试套件。
- 固定 `target/current` 输出重新打包本机 arm64 Debug 应用，ad-hoc 签名 strict / deep 与 Info.plist 校验通过。主程序 SHA-256：`085b3dcded3c1f56fb3d711bdb9cae55cc57028c47b47c6631878959ffce7627`。通过系统 `open -n` 打开并核对 GUI PID 49362。
- 原生 AX 与截图实际确认 `product-video-batch :4318` 的配置表单自动填入 `library`、`node video-library/server.mjs`，运行目录为项目根目录；来源标明 `package.json · scripts.library`，不再显示“无法唯一识别启动方式”。预期端口 4318 在客户端自动填充测试中核验，原生高级区域保持折叠。新窗口保留在已填好的表单，未点击保存或切换。
- 前后只读快照中的 Core PID 65870、已有服务配置版本与完整当前运行记录一致。核对进程与 lsof 后，清理未运行的 current 打包中间程序及已退出的旧 review 验收包 / 中间程序；仍运行的旧 latest GUI 和 Core / runner 包保留，不覆盖或退出。保全记录位于忽略目录 `.tmp/external-autofill-20261114/`。

没有修改被识别工程的文件、真实业务配置、数据库 schema、公开发行清单或 MCP 能力，没有提交 / 推送 / 发布。本次补全有清单与入口证据的 Node 自定义脚本，无法可靠匹配的服务仍需补充命令；旧 Core 一键切换能力限制保持。Intel / DMG 与旧 macOS 未重测。

## 显式更新后台 Core 并保留活动服务（2026-11-14）

- 用户明确要求将 Core 更新到最新构建，且不得影响正在运行的服务。复用上一轮已签名校验的 `target/current/debug/bundle/macos/DevNook.app`，主程序 SHA-256 为 `085b3dcded3c1f56fb3d711bdb9cae55cc57028c47b47c6631878959ffce7627`；本轮没有重打包或改动业务源码。
- 更新前检查 SQLite user_version=3，无需迁移；没有 STARTING / ROLLING_BACK / STOPPING 的启动方案，也没有处于启停过渡状态的服务。记录已有两份配置、完整当前运行 / 历史、服务监听与所有相关进程的微秒启动身份；仅一份服务处于 READY，另一份配置尚未启动。重新执行 `cargo test -p devnook-core --test services uds_clients_share_core_and_runner_survives_client_and_core_exit -- --exact` 通过；新包 strict / deep 签名校验通过。
- 只为这次已授权更新短暂挂起两个经过路径与身份核验的 GUI 刷新，避免它们在 socket 切换间隙抢先拉起旧 Core；在 finally 中恢复。重新核对旧 Core 身份后仅向 PID 65870 发送 SIGTERM，再从 current 包以独立会话启动新 Core PID 66122。协议继续为 v10，连接恢复耗时约 0.148 秒；没有向 runner、服务 PID 或任何进程组发送信号，没有请求服务停止 / 启动 / 重启 / 切换。
- 连续 17 次采样未发现相关服务进程身份变化，托管 TCP 连接均成功。前后快照逐项比较通过：配置版本、完整当前运行与历史、全部 SERVICE 监听及服务进程 PID / PGID / 微秒身份 / 可执行路径一致。runner 95832 仍是原实例，现由系统接管父进程；服务主 PID 95836、实际监听 PID 95880 和 READY 保持。旧 debug 包仍被原 runner 使用，予以保留。
- 新 Core 的原生 `external_service_configuration` 请求成功，返回 `handoff_supported=true`，并自动填入 `library` 与 `node video-library/server.mjs`。原生 AX / 截图实际确认桌面已连接，重新读取配置预览后“后台版本不支持一键切换托管”提示消失，改为保存后可单独确认是否切换。只检查表单，没有再次保存配置或执行实际切换；用户已保存的配置保持。

本轮仅替换本机 Core 进程，没有数据库迁移、服务配置写入、系统配置修改、LaunchAgent、提交 / 推送 / 发布。Core 的临时确认状态随重启自然失效，活动服务和原日志由既有 runner 继续维护。操作脚本、前后快照与连续性记录在忽略目录 `.tmp/core-upgrade-20261114/`，不作为产品运行依赖；旧 Core 路径保留了可恢复条件，实际无需回退。

## 已有配置切换入口、准确状态与 AI 交接指引（2026-11-14）

- 按用户已确认方案补齐桌面流程，复用当前 Core 的 external_service_configuration / prepare_external_service_handoff / confirm_external_service_handoff 与既有 CLI/MCP，不修改业务控制逻辑、协议、数据库 schema 或权限。开工已有的未提交改动保留。
- 服务分组改为“服务配置”；没有 current_run 显示“未启动”，实际 STOPPED 保持“已停止”。本项目外部 SERVICE 占用预期端口时，列表和详情提供明确的切换入口与占用说明；普通启动放在独立菜单项，仍受 Core 端口冲突阻断，不自动停止外部实例。
- 已保存配置可随时打开内联外部实例选择器：仅在有效快照中展示同项目 OBSERVED + SERVICE，按 PID 去重，必须明确选择，再由 Core 重新读取当前身份并生成绑定 service_id / revision / PID / 指纹的预览。未选、未知快照和操作中禁止提交；候选展示不代表自动关联、停止权限或进程所有权。
- 外部入口优先选择已有配置，可查看或直接预览切换，不调用 save_service；新建另一份配置须用户显式选择，活动 / UNKNOWN 配置不作为切换目标。预览后聚焦对应保存配置，取消后仍可再次进入。切换确认统一标题和“暂不切换”，保留 PID 确认、短暂中断 / 失败说明，并将 PID 输入固定在小窗口可见确认区；确认过程中仍禁止关闭或重复提交。
- 服务详情默认折叠的 AI 指引可复制带当前服务 ID 的 CLI 命令及交接说明，明确原 Codex / IDE 会话改走已有配置、查询日志 / 状态、按授权确认启停、任务结束不默认停止及不停止仅复用的既有运行。可直接打开并展开设置高级接入，MCP 区仍默认折叠。不执行复制的命令，不创建授权或配置客户端，不推断 AI 是否已连接；CLI 本机权限、PATH / 源码构建前提和非交互 --yes 条件明确展示。
- 新增 ServiceHandoff.tsx / ServiceAiGuide.tsx，扩展 ServicePresentation.ts 的纯展示选择与安全命令生成，沿用现有 Select、Modal、主题变量和集中词典。同步 MVP、架构、技术栈、设计、中英文 README 与 PHASE-3 使用说明，无新增依赖、系统配置或公开发布资产。

### 实际验证

| 检查 | 结果 |
| --- | --- |
| 类型、构建与格式 | `pnpm check`、`pnpm build`、`pnpm tauri build --debug --no-bundle` 通过；本轮前端文件 / 单测 Prettier 与 `git diff --check` 通过 |
| 界面单测 | `pnpm test:ui` 全部 27 项通过；新增 3 项覆盖同项目服务候选 / 失效快照 / 按 PID 双栈去重、活动及 UNKNOWN 不可替换、CLI service_id 引用转义、无隐式 --yes / 杀 PID / 凭证以及中英交接说明 |
| 既有控制边界 | `cargo test -p devnook-cli` 的 8 项集成测试通过；`cargo test -p devnook-core --test services external_` 的 8 项相关测试通过。含 CLI/MCP 共享状态、授权 / 确认 / 撤销 / 审计、MCP 禁止外部控制和外部切换的预检 / 不强杀等路径；均为隔离子进程与临时数据库，没有运行完整 Rust workspace 测试套件 |
| 浏览器布局 | 使用 ego-browser 的同一隔离 TaskSpace，内存 invoke / 剪贴板替身。中英 × 浅暗 × 760×560 / 1024×768 / 1280×800 的配置展示与两种尺寸的内联选择、确认，共 28 个场景通过，无整页 / 被测详情横向溢出、弹窗越界或操作按钮裁切。实际回读桌面、最小窗口确认与 AI 指引截图；根据小窗口检查固定 PID 输入并复查 |
| 浏览器交互 | 8 组主路径与 6 组边界通过：普通启动独立、复用现有配置不保存、新建需显式选择、过期身份拒绝、快照失败禁用、模拟失败保留配置 / 旧实例、模拟成功更新同一配置、复制与接入导航无写入；另含明确选择 PID、多实例 / 双栈、旧 Core 限制、活动目标禁用、剪贴板失败、最小窗口选择配置。未捕获运行错误或未处理 Promise；确认和成功使用内存替身，无真实启停请求 |
| 本机包与原生只读验收 | 固定 `target/review`、ad-hoc 签名构建 `DevNook.app`，strict / deep 签名及 Info.plist 校验通过。主程序 SHA-256 为 `b0bd2ea29a40b2a95b2d3b6f5cf64fea0dc0d45daa432a0a307ed8772486d697`。系统 open -n 打开并核对 GUI PID 90250；原生 AX / 截图确认 library 显示未启动、外部 :4318 独立保留、切换按钮展开选择器且未选时预览禁用。没有选择真实 PID 或请求切换预览 / 确认，窗口保留供用户查看 |
| 真实服务保全 | 前后只读快照完全一致：Core 66122、两份服务配置版本、完整运行 / 历史、服务 PID 95836、runner 95832 的微秒身份及运行状态保持；没有更新 Core、保存真实配置或启停真实服务。仅本轮通过 localhost 启动原本停止的 web-ui 1420（PID 77506）供隔离验收，结束后核对身份并停止；既有 site-preview 与其他服务保留。ego TaskSpace 已结束，清理本轮未运行的 review 打包中间程序，仍运行的旧包及 Core / runner 包保留 |

本轮交付本机 Apple Silicon Debug GUI，不提交、推送或公开发布，也不修改真实 MCP 客户端配置 / 真实范围授权。实际外部切换未在用户工程执行，行为由隔离 UI 与 Core 测试覆盖；Intel / DMG 与旧 macOS 未重测。验证文件与保全快照位于忽略目录 `.tmp/service-handoff-20261114/`，不作为产品运行依赖。Ego Lite 提示可更新，本轮未升级。

## 切换托管改为只读 PID 与明确按钮确认（2026-11-15）

- 按用户要求，仅调整 `ExternalServiceConfirmation.tsx` 的切换确认交互：PID 只读展示，按钮改为“停止旧实例并以托管方式重启”；打开预览或取消均不执行切换。不要求手输 PID，但仍保留独立确认弹窗。单独“停止外部服务”仍须输入匹配的 PID。
- 不改变 Core、请求协议、配置或权限；确认仍提交预览绑定的 token 与 confirmedPid，由既有 Core 核验进程身份、配置 / 依赖版本及监听。令牌过期禁用确认，执行中禁止重复提交和关闭。同步英文词典、MVP、架构、技术栈、设计及 PHASE-3 说明；保留开工前未提交变更。
- 实际验证：`pnpm check`、`pnpm test:ui`（27 项）、`pnpm build`、`pnpm tauri build --debug --no-bundle`、变更前端文件 Prettier 检查与 `git diff --check` 通过。Core 源码未变，本轮未重跑 Rust 完整测试。
- ego-browser 隔离内存替身验证中英 × 浅暗 × 760×560 / 1280×800 共 8 个确认布局，无横向溢出、弹窗越界或按钮裁切；实际回读中文浅色桌面及英文暗色小窗口截图。交互确认无手输框、预览 / 取消无控制请求、过期阻断、独立停止的空 / 错 / 正确 PID 规则保持、忙碌时防重复及 Escape 关闭阻断；明确点击仅提交原 token 与 confirmedPid，无运行错误或未处理 Promise。没有调用真实切换或停止接口。
- 固定 `target/latest` 输出本机 arm64 Debug GUI，ad-hoc 签名 strict / deep 与 Info.plist 校验通过。主程序 SHA-256 为 `42ed342e51bff90734adec44c717a9e73b6af2565a1626e2438d425c24ba937a`；系统 open -n 打开，核对 GUI PID 40444 与包路径。原生真实切换未执行；确认界面的交互由上述隔离页面验证。
- 前后只读快照完全一致：Core 66122、两份配置版本、完整当前运行及历史、服务 95836 / runner 95832 的微秒身份保持。未更新 Core、保存真实配置或启停既有服务；仅本轮通过 localhost 启动原本停止的 web-ui 1420（PID 35751）供隔离测试，结束后核对身份并停止。ego TaskSpace 已结束；核对进程 / lsof 后清理未运行旧 latest 包与打包中间程序，正在使用的 current / review / runner 包保留。

验证文件在忽略目录 `.tmp/handoff-confirm-20261115/`，不作为产品运行依赖。无新增依赖、真实 MCP 配置 / 授权写入、提交 / 推送或公开发布；Intel / DMG 与旧 macOS 未重测。Ego Lite 提示可更新，本轮未升级。

## 本机改动提交与官网内容同步（2026-11-15）

- 用户明确要求将现有本机改动提交并推送 GitHub，同时更新官网。范围包含开工前累积的服务展示、网页入口识别、旧 Core 配置兼容、自定义 Node 清单自动填充、已有配置切换及 AI 交接指引；不修改公开 v0.1.0 双架构安装包、版本清单或校验值。
- 官网中英文补充已有配置复用、配置 / 外部运行状态区别，以及“切换是否停止旧实例”和“AI 是否仍能管理”的 FAQ。明确切换按钮才执行停止旧实例与托管重启、Core 复核身份、短暂中断及失败边界；CLI / MCP 指引不自动配置客户端，聊天结束不默认停止服务。页面注明展示当前源码能力，安装包以对应版本发布说明为准。
- 使用最新版真实 React 界面与只读内存替身重新采集 28 张中英 / 浅暗演示截图，更新项目、服务、端口、扫描与启动方案素材；没有连接真实 Core 或使用用户项目截图。服务截图使用“服务配置”“未启动”及 AI 指引入口，网页 / API / 日志切换保持对应说明与原图链接。
- 实际验证：`pnpm test` 的 Rust workspace 92 项通过、5 项按既有条件忽略；`pnpm check`、`pnpm format:check`、`pnpm test:ui`（27 项）、`cargo fmt --all -- --check`、`pnpm check:rust`、`pnpm build`、官网源码 Prettier 与 `git diff --check` 通过。`pnpm site:build` / `pnpm site:check` 通过，含 8 项发布清单测试及两语言的 66 个本地链接 / 资源。
- ego-browser 检查两语言 × 浅暗 × 320 / 375 / 414 / 768 / 1024 / 1280 / 1440，共 28 个布局，无整页横向溢出、图片缺失或运行 / CSP 错误；12 个服务截图切换状态的 alt、说明、主题、语言与原图链接一致。新增两条 FAQ 在中英文手机宽度可展开，已实际回读中文桌面服务区与英文手机 FAQ 截图。
- 只为演示采集通过 localhost 启动原本停止的 web-ui 1420（PID 53106），完成后核对身份并停止；保留原 site-preview 4310 与所有既有服务。未升级 / 重启真实 Core、修改真实服务配置或执行任何真实服务控制；未修改 MCP 客户端配置或控制授权。公开网站使用现有手动 GitHub Pages 工作流，部署结果需在推送后核验。

验证记录位于忽略目录 `.tmp/github-site-20261115/`，不作为产品依赖。Ego Lite 提示可更新，本轮未升级。现有原生 Debug 包沿用前轮已通过的构建，本轮不重打包 / 发布 DMG，也未补充 Intel 或旧 macOS 真机验收。

## v0.1.1 双架构 Release 候选（2026-11-15）

- 用户明确授权将最新源码打包发布 GitHub Releases，并更新官网 Apple Silicon / Intel 下载入口，不影响正在运行的服务。沿用已推送的 f1234bc 功能，将 npm workspace / desktop、Cargo workspace / lock、Tauri 配置及关于页版本统一为 0.1.1，不覆盖 v0.1.0 远端资产。
- 开工确认工作区干净、当前 main 与 origin 一致。核对进程路径与 lsof 后，将两份未运行的旧 Release bundle 移到本轮忽略目录临时保留；运行中的 latest / current / debug 包没有替换。新输出沿用固定 `target/release/bundle/` 与 `target/x86_64-apple-darwin/release/bundle/`。
- `pnpm tauri build --no-bundle` 与 `MACOSX_DEPLOYMENT_TARGET=12.0 pnpm tauri build --target x86_64-apple-darwin --no-bundle` 通过，分别以 ad-hoc 签名构建 app / DMG。`record-release.mjs` 先登记未公开候选，不生成虚假下载链接；版本、Mach-O 架构及最低 macOS 12.0 检查通过。
- 两份 DMG 的 hdiutil 完整性、应用 strict / deep 签名校验通过；只读挂载后逐文件 SHA-256 与原应用一致，Applications 链接正确，随后卸载。Apple Silicon：DMG 4,730,761 字节 / app 14,978,795 字节 / SHA-256 `7b9ca4b2183571a9841a64cc131129167b251cc814534e394ec6ff8d055b6764`；Intel：DMG 5,221,961 字节 / app 16,034,251 字节 / SHA-256 `76394a2e1d27f361f1c9241f525cc6f01b6a2d4ff6b48d959116e10742a3b07e`。校验文件分别为 SHA256SUMS / SHA256SUMS-x86_64。
- Release workspace ARM 92 项通过、5 个既有内部 fixture 忽略。Intel 在本机 Python 3.14 下，4 秒期限的 python_port_and_rust_log_phrase_are_real_checks 在默认并发及串行整套执行均超时；单项 Core 与同一 workspace 产物的最小复现分别通过（约 2.45 / 2.51 秒）。记录运行时启动进程，未将其无证据归因为并发。仅为测试子进程将 PATH 中的 Apple Python 3.9.6 优先，完整 x86_64 / Rosetta workspace 92 项通过、5 个 fixture 忽略；未改产品 / 测试代码或期限。产品默认就绪期限仍为 30 秒，该环境限制同步发布说明。
- `pnpm check`、`pnpm test:ui`（27 项）、`pnpm format:check`、`cargo fmt --all -- --check` 与 `git diff --check` 通过；未公开候选状态的 `pnpm site:build` / `pnpm site:check` 通过（8 项清单测试、两语言 66 个本地链接 / 资源）。
- 系统 open -n 打开两份新 Release，核对 GUI PID 62631 / 64366 的实际路径；通过原生 AX 只读查看后台已连接及关于页 v0.1.1，未保存设置或操作服务。前后 Core PID 66122、两份配置版本、完整当前运行 / 历史及 runner / 服务微秒身份一致。没有更新 Core、修改真实 MCP 配置 / 授权或启停任何真实服务；不安装 LaunchAgent。

中英文发布说明为 `docs/releases/v0.1.1.md`。本机数据与验证日志保留于忽略目录 `.tmp/release-v0.1.1-20261115/`，不作为产品运行依赖；Apple 公证、Intel 与旧 macOS 真机验收未完成。公开资产与官网下载状态将在上传并实际重新下载核验后再登记。

## v0.1.1 公开资产与下载入口同步（2026-11-15）

- 已将候选源码提交为 `00cea9a58b9eb9bd15bd927c08b932300c210a10` 并推送 `v0.1.1` 标签；在独立 Release 草稿上传 Apple Silicon / Intel DMG 和两份独立校验文件，逐项核对 GitHub 资产状态、大小与 SHA-256 后正式发布为 latest。公开地址为 https://github.com/Acorn2/devnook/releases/tag/v0.1.1 。
- 从公开下载 URL 重新取得全部四个文件，大小 / SHA-256 与本机及 GitHub digest 一致，两份 shasum -c 均通过。核对 v0.1.0 的资产 ID、文件名、大小、digest、URL 及说明完全一致，未覆盖或删除旧版。两份新应用 Mach-O 的 LC_BUILD_VERSION minos 均为 12.0。
- 仅在公开校验通过后将 `site/release.json` 两架构设为 published=true，登记准确 v0.1.1 URL；同步中英 README 当前下载与发布说明链接、官网发布文档及 Release 构建示例。保留历史 v0.1.0 体积基线与发布说明。`pnpm site:build` / `pnpm site:check`（8 项、66 个链接 / 资源）及 `git diff --check` 通过。
- 核对字面量路径、进程与 lsof 后清理本轮临时保留的未运行旧 Release bundle 与新包打包中间程序，保留当前两架构最新 app / DMG / 校验文件及仍被真实 Core / runner 引用的旧 Debug 包。没有退出任何既有 GUI、Core、runner 或服务；从开工基线到公开校验后的配置版本、完整运行 / 历史与内核身份快照一致。

本地下载区通过中英文 × 浅暗 × 375 / 1440 共 8 个布局检查；版本、架构、DMG 体积、SHA-256、签名说明及 URL 与清单一致，无横向溢出，已实际回读桌面 / 手机截图。官网沿用手动 GitHub Pages 发布，部署后需核对公开中英文下载区与两个实际链接。公开下载校验、旧资产保全与服务快照见忽略目录 `.tmp/release-v0.1.1-20261115/`，不作为产品依赖。

## 开发缘起与动机整理（2026-11-15）

- 新增 [PROJECT-ORIGIN.md](PROJECT-ORIGIN.md)，结合用户提供的三张网页版 GPT 对话截图、六段本地 Codex 聊天的相关轮次、原始 PRD、参考研究、实施记录和本地 Git 履历，整理从端口冲突、项目归属与快捷操作，到三款工具试用、共享服务管理与 AI 交接的需求形成过程。附开发节点、当前能力边界、简短介绍和来源索引。
- 事实核对区分用户原话、历史 GPT 判断、文档记录与整理归纳；不推定截图完整日期、改名原因或市场结论，不将 IDEA 插件写成已实现。原始需求文档保持不变，截图摘录不依赖系统临时附件路径。
- 实际验证：`pnpm exec prettier --check docs/PROJECT-ORIGIN.md` 通过；文档脚本检查 17 个来源锚点、44 次来源引用和 8 个仓库文件链接全部有效，无临时路径依赖或行尾空白；人工对照截图、所读用户消息与仓库记录复核关键引语、日期和实现边界。
- 本轮仅新增缘起文档并更新本记录，未修改业务代码、真实数据库、服务配置或 MCP 接入，未运行应用或服务。业务测试与构建未重跑；本轮验证范围为文档内容、格式和链接。未提交、推送或发布。

## 第一人称开发故事（2026-11-15）

- 依据缘起文档另存 [DEVELOPMENT-STORY.md](DEVELOPMENT-STORY.md)，用第一人称串联端口冲突、寻找与试用现有工具、决定开发、实际使用中的偏差，以及人和 AI 继续管理同一服务的关键转折。减少功能、协议和工程细节，不补写未经记录的现场、情绪或成果；原缘起文档保留。
- 实际验证：`write-story-led-content/scripts/audit_draft.py --mode rewrite` 已运行，模板连接词、空转折和空泛拔高均为 0；该脚本仅提供文体诊断，不证明事实或真人写作。人工对照缘起文档复核经历、转述及时间顺序；Markdown 格式与本地来源链接检查通过。
- 本轮仅新增故事文档并更新本记录，未修改业务代码或操作服务，未重跑业务测试与构建，未提交、推送或发布。

## 开发故事公众号文体润色（2026-11-15）

- 按用户指定的 `chinese-native-editor`，使用 `wechat_article`、`full`、`preserve` 配置，另存 [DEVELOPMENT-STORY-WECHAT.md](DEVELOPMENT-STORY-WECHAT.md)。合并重复的需求解释，压缩试用后的复述和开发过程中的空转场，保留第一人称、事件顺序、关键判断和来源说明；原故事与缘起文档保留。
- 实际验证：仅将原稿与候选正文交给 Skill 的 `check-protected-tokens.py`，确定性检查通过；模型独立对照复核 13 项语义锚点，并核查“一个”泛指减少和 DevNook 重复次数减少两类提醒，未发现信息偏移或新增经历、数据。原稿 SHA-256 未变，来源说明逐字一致，本地来源链接有效；Prettier 与 `git diff --check` 通过。此处保真指编辑前后的一致性，不代表新增外部事实核查。
- 检查清单、原始差异报告与最终语义复核记录位于忽略目录 `.tmp/native-editor-wechat-20261115/`，不是交付物依赖。本轮仅修改文档，未运行应用或服务，未重跑业务测试与构建，未提交、推送或发布。

## macOS 菜单栏快捷面板（2026-11-15）

- 用户确认“菜单栏图标 + 自定义快捷面板”方案后实现。面板约 420×560 逻辑单位，按屏幕工作区限位，项目分组展示运行中 / 需关注及收藏项目的服务。支持真实状态、Core 核验实际端口、显式浏览器入口、服务详情、启动 / 重启确认跳转、查看全部与打开 / 退出应用。外部 SERVICE 仅表达监听事实，不提供面板停止或接管入口；没有整项目批量启停。
- Tauri 适配层启用既有 `tray-icon` feature，增加透明单色 N 模板图标与隐藏 WebView。主窗口关闭改为隐藏，Dock 重开恢复；面板失焦 / Escape 收起。导航采用 GUI 内存队列，主窗口加载后读取最新服务再调用原有短期预览；编辑或确认期间暂缓新目标，不自动提交控制。Core / runner、UDS v10、SQLite、MCP 及业务权限保持原机制，无新增 npm 包。
- 面板和主窗口隐藏后暂停列表 / 服务 / 日志 / 历史轮询，重开重新读取。可见性及导航事件限定到各自窗口，防止面板收起误停主窗口刷新。共用中英词典及浅暗语义变量，通过同源展示偏好同步，不重建已打开的确认表单。首轮视觉检查修复了通用状态样式为整行染色的问题；长名称截断并保留完整提示，列表独立滚动，底部操作保持可见。
- 实际验证：`pnpm test:ui` 共 32 项通过，新增 5 项覆盖筛选状态、实际端口与托管身份、外部 PID 去重 / 用途排除、排序 / 数据不变性和本地化。`pnpm test` 共 95 项通过、5 项按既有 fixture 条件忽略，新增 3 项桌面测试覆盖工作区限位 / Retina 与负坐标、窄工作区缩小、导航拒绝 Shell / URL / 停止参数。`pnpm check`、`pnpm check:rust`、`pnpm format:check`、`cargo fmt --all`、`pnpm build` 及 `git diff --check` 通过。
- ego-browser 检查中英 × 浅暗 × 320×400 / 420×560 / 500×680 共 12 个面板布局，含长名称、异常、长列表；无整页溢出，底部按钮可见。验证网页使用准确候选、明确 API 跳转详情、端口失败禁用入口、Core 失败清除可操作旧快照、空态、Escape 后暂停刷新及重开刷新。760×560 主窗口验证启动 / 重启只生成原有预览、不自动确认，已有确认期间的新导航延后，中英 / 主题跨窗口同步且表单保留，主窗口隐藏后四类轮询暂停；无运行错误。浏览器任务已结束，临时 Web UI 已恢复为停止状态。Ego Lite 提示可更新，本轮未升级。
- `pnpm tauri build --debug --no-bundle` 通过，固定 `target/latest/debug/bundle/macos/DevNook.app` 打包成功（arm64 Debug，52,880,171 字节 / 50.43 MiB）；ad-hoc strict / deep 签名及 Info.plist 校验通过。主程序 SHA-256：`4ff051bd15b99da64f37ad5a0e430d2f811754a32a3ffbbebdb7a738a7e9285b`。打包前核对 latest 路径没有运行引用，旧 latest 暂移至本轮忽略目录；验证后再次核对进程及 lsof 无引用，已将该旧副本与 latest 打包中间程序移入系统废纸篓，保留可恢复性。既有 current / debug / Intel 包因有运行引用而保留。
- 原生验收使用独立 `.tmp/tray-20261115/core` 和真实 Node 测试服务，不写入真实应用数据库。GUI PID 89906 读取隔离档案，系统顶部截图确认单色 N 图标；关闭窗口后同一 GUI 继续运行，系统 open 后恢复窗口，正常 Cmd+Q 后 localhost 确认为 exit code 0。退出后复查同一服务 run_id / PID 均未变、仍为 READY，HTTP 返回 200；随后仅正常停止本轮测试服务与隔离 Core。原生工具回读会重新打开应用，因此最新 GUI 随后以正常本机数据只读展示；没有替换真实 Core，既有 GUI / Core PID 保持。
- 原生状态栏点击验证受工具范围限制：Computer Use 将顶部 N 的坐标识别为窗口外，并返回 `windowNotFoundAtPosition`，无法据此声称原生展开 / 点击外部收起已经实测。面板渲染及操作已在隔离界面覆盖，原生菜单栏展开、失焦收起、多显示器 / 全屏 Space、Intel 与旧 macOS 仍需手动或真机复核。

额外的定向文档格式检查中，README 中英、MVP、ARCHITECTURE、TECH-STACK 及新增 capability / 测试文件通过；`DESIGN.md` 仅原有颜色表格的列对齐不符合 Prettier，本轮没有为此格式化无关旧内容。新增 UI 源码格式检查通过。

验证记录位于忽略目录 `.tmp/tray-20261115/`；系统顶部截图为 `/var/folders/ff/_3sy4x0x7bdb21l8rj13nrv40000gp/T/codex-shot-2026-11-15_17-54-58.png`，仅作本机验收证据。临时复用的 localhost QA 命令已恢复原配置；不停止既有服务，不安装 LaunchAgent，不修改真实 MCP 配置 / 授权，不提交、推送、发布 DMG 或官网。

## 菜单栏紧凑布局重做（2026-11-15）

- 用户提供两张对照图，明确要求参照 localhost 提高信息密度。将 420×560 固定面板改为 340 逻辑单位宽、按内容增减高度的紧凑菜单，原生最大高度 520，再按当前屏幕工作区限界。修复 `<main>` 继承工作台 16px padding 的样式串用；分组标题 20px、服务行 22px，名称 / 实际端口 / 简短状态同排。移除大品牌头、正常连接摘要、分组数量 / 星标、重复详情箭头、筛选口径与常驻退出说明，底部仅两行。根目录“外部服务”不再重复“外部”状态，组件路径仍保留外部标记；完整内容保留提示。
- ResizeObserver 测量列表的自然高度和两行底部，通过只允许 tray 窗口调用的 resize_tray 缓存在 GUI 内存。原生拒绝非有限值，限制 80–520 并重新核对当前屏幕工作区；调整尺寸不打开或聚焦窗口。不新增 Core 协议、SQLite 字段、MCP 能力或依赖。重开 / 手动刷新等待新快照期间保留原布局并禁用服务操作，读取失败清除旧快照，隐藏仍暂停轮询。
- 托管行新增显式正常停止入口，直接调用已有 stop_service，由 Core 沿用 runner 身份校验与正常停止；STARTING / RUNNING / READY 才显示，不增加强停、外部停止或整组启停。启动 / 重启仍排入主窗口的原有版本确认，服务名打开详情，网页入口继续只对显式点击目标读取 / 核验地址。外部及 UNKNOWN 不出现快捷停止。更新 DESIGN / MVP / ARCHITECTURE / TECH-STACK、AGENTS 与中英 README 的当前行为说明，原始 PRD 未改。
- 实际验证：`pnpm test:ui` 34 项通过，新增紧凑状态不混淆、外部名称 / 实际端口拆分与重复标签检查；`cargo test -p devnook-desktop` 4 项通过，覆盖自适应高度增减、上下限 / NaN / Infinity、Retina / 负坐标 / 窄工作区，以及导航参数边界。`pnpm check`、`pnpm check:rust`、`pnpm format:check`、`cargo fmt --all -- --check`、定向 Markdown / 新测试格式检查与 `git diff --check` 通过。Core / CLI 业务代码未改，本轮未重跑其完整测试套件。
- ego-browser 采用真实 React 组件与浏览器内存替身，以中英 × 浅暗 × 3 / 5 / 16 条服务检查 12 个布局：宽均为 340，实测高度分别为 202 / 246 / 516，所有服务完整可见、行高均为 22、根节点 padding=0，无整页溢出，底部合计 52px。空态高 116；40 条记录时列表滚动，底部保持可见。额外覆盖长名称 / 多端口 / UNKNOWN 单行、精确浏览器候选且无自动探测、外部只读、正常停止只发一个已保存服务 ID、等待时防重复、身份错误不重试 / 强停、端口失败禁用网页、Core 失败清除旧控制、Escape 后停止轮询、760×560 主窗口确认不自动执行及取消无写操作。没有浏览器运行错误。
- 已回读实际截图，删除短列表中重复的外部标签，并重新检查最终短列表与启动确认。演示图保存于 `docs/images/devnook-tray-compact-short.png`、`devnook-tray-compact-light.png`、`devnook-tray-compact-dark.png`，全部为隔离数据，未使用用户真实项目或进程截图。验证脚本和详细测量保留于忽略目录 `.tmp/tray-compact-20261115/`，产品不依赖该目录。浏览器任务结束，临时 Web UI 已停止；原 site-preview 和所有既有服务保留。Ego Lite 提示可更新，本轮未升级。
- `pnpm tauri build --debug --no-bundle` 与固定 `target/preview` 的 ad-hoc app 打包通过，最终包为 arm64 Debug、52,979,723 字节（50.53 MiB）；strict / deep 签名、Info.plist 校验通过。主程序 SHA-256：`3270e2daf35e6ee00d5cf8c38bfaf9d317edd7caee5159295903b802d0952d90`。由于旧 latest 包仍在运行，未覆盖或自动退出，亦保留 current / debug 的运行引用；仅核对 lsof 无引用后将本轮 preview 中间程序移入系统废纸篓。
- 系统 open -n 打开新 preview 包，GUI PID 40430 的实际路径一致，原生 AX 只读确认“后台已连接”。真实 Core PID 66122 与既有 GUI PID 保持；没有升级 / 重启 Core、导入项目、保存设置或操作真实服务。新正常停止入口只以内存替身验收，身份核验沿用现有 Core；原生面板展开 / 自适应过程仍受窗口外菜单栏自动化限制，未据此声称原生交互已实测。多显示器 / 全屏 Space、Intel 与旧 macOS 未补测。

本轮未提交、推送、发布 DMG / 官网、修改 MCP 客户端或创建控制授权。新包已打开供本机查看，旧包待用户正常退出后再清理。

## 菜单栏单行密度与长列表交互修正（2026-11-15）

- 根据用户确认的方向修正：单服务项目直接一行显示项目名 / 实际端口 / 状态，原服务名与组件路径保留在提示、搜索和详情；多服务项目才显示标题。继续保持 340 宽、22px 服务行、最多 520 高及固定两行底部。停止改用实心小方块，操作列固定位置，无操作的外部条目让出空间给名称。
- 同次展开冻结高度、分组形式与顺序，后台刷新保留焦点和滚动位置。新增条目追加，消失条目立即清空端口、禁用操作并保留原位，下次展开重新计算排序与高度。超过 12 条自动显示搜索，也支持 ⌘F，匹配项目 / 服务 / 实际端口；过滤不改变本次高度或多服务分组形式。方向键逐行选择、Enter 进详情、Escape 收起。列表超高时独立滚动，上下边缘箭头提示剩余内容。首轮截图中箭头遮住末行状态，已移至左侧留白；错误信息移入固定底部，避免推移服务行。
- 移除“有监听即显示地球”的条件。CoreClient 仅将显式选中服务时已有根地址识别结果保存在本 GUI 内存，最多 64 个目标、120 秒，重开 GUI 后不继承。新增 GUI 读取命令 tray_browser_shortcuts 使用既有 v10 只读接口复核目标 / URL / PID / 指纹，无 HTTP 请求，冷缓存不接触 Core；仅确认网页且单一 HTTP 入口才显示图标。API / 未知 / 多入口进入详情处理，面板不再点击后才判断入口类型。点击原有 open_service_browser 仍独立核验当前身份，不重复探测。没有新增 daemon RPC、SQLite 字段、MCP 能力或依赖。
- `pnpm test:ui` 最终 38 项通过：新增稳定排序 / 失效占位 / 重开重算、搜索保留分组与只匹配实际端口、网页三态及目标 / PID / 端口边界、多入口不显示快捷、现存会话即时切换中英且原始名称不翻译。`cargo test -p devnook-core` 85 项通过、5 项既有 fixture 忽略；其中浏览器 11 项覆盖短期证据过期 / 容量 / 覆盖，真实隔离 UDS 证明只发既有 v10 读取、身份改变拒绝旧证据、面板刷新没有 HTTP 连接。`cargo test -p devnook-desktop` 4 项通过。`pnpm check`、`cargo check --workspace`、`pnpm format:check`、`cargo fmt --all -- --check`、定向文档 / 测试格式检查、`pnpm build` 及 `git diff --check` 通过。
- ego-browser 使用真实 React 与纯浏览器内存替身，覆盖 7 个单服务项目、16 条混合分组、40 条服务，以及中英 / 浅暗 / 260 高受限空间。7 条实测 340×214，3 条实测 340×126，行高均为 22；40 条限高 520，较小视口内底部仍固定。过滤项目 + 端口、无结果、上下滚动提示、隐藏 / 重开重算、方向键 / Enter / Escape、刷新后的顺序 / 焦点 / 滚动保留、网页准确打开、身份错误提示、端口失败保持托管 READY 且外部待核验、Core 断连禁用旧控制均通过。全部面板场景 service_browser_addresses 调用数为 0，未执行批量 HTTP 探测。重启只发送导航，正常停止仅在内存替身中执行既有 ID。无浏览器运行错误；切换语言即时生效，不依赖轮询。
- 最终浅暗、短列表、多服务与长列表演示图位于 `docs/images/devnook-tray-compact-*.png`，均为隔离演示数据，并已实际回读截图检查。详细脚本和测量保留于忽略目录 `.tmp/tray-ux-20261115/`，交付不依赖该目录。浏览器任务已结束，本轮启动的 web-ui 已由 localhost 停止；既有服务与 site-preview 保留。Ego Lite 提示有更新，本轮未升级。
- `pnpm tauri build --debug --no-bundle` 与固定 `target/latest/debug/bundle/macos/DevNook.app` 打包通过：arm64 Debug、53,269,083 字节，ad-hoc strict / deep 签名和 Info.plist 校验通过，主程序 SHA-256 `b2351888a8e714341a017890fabb9435b0fe09c26d5e9de6af38744217726f41`。打包前核对旧 latest 无运行进程及 lsof 引用，先暂存备份；新包通过后再次逐个核对字面路径，将旧备份与独立打包中间程序移入系统废纸篓，未永久删除。仍被引用的 preview / current / debug 包保留，没有自动退出旧 GUI / Core / runner。
- 系统 open -n 后新 GUI PID 75628 的可执行路径指向最新包，原 Core PID 66122、旧 GUI PID 40430 和 runner 保持。Computer Use 检查被 macOS 锁屏阻断，未进行界面操作，因此不声称已验证新版原生窗口渲染、菜单栏展开 / 失焦收起。原生菜单交互、多显示器 / 全屏 Space、Intel / 旧 macOS 仍需手动或真机验收。没有操作真实服务、导入项目、保存业务设置、修改 MCP 配置或升级 Core；未提交、推送、发布安装包或官网。

## v0.1.2 菜单栏发行准备（2026-11-15）

- 用户明确授权提交 / 推送代码、更新官网并上传最新安装包。沿用 main，发布新的 v0.1.2，不覆盖 v0.1.0 / v0.1.1 的远端资产；本地三份开发故事草稿及对应记录不纳入本轮发布提交。同步 workspace / Cargo.lock 三个本地包、根与桌面 package.json、Tauri 配置和关于页版本，未升级依赖。
- 保留菜单栏完整实现及前述紧凑交互修正。官网沿用既有布局，新增中英文菜单栏功能区与四张真实 React 演示截图，使用 Meridian Shop 等虚构项目；图片按实际 340×214 比例展示，最大宽度受限，避免放大成大面板。补充 README 与使用指南，发布说明为 `docs/releases/v0.1.2.md`。
- 本轮 `pnpm check`、`pnpm format:check`、`pnpm test:ui`（38 项）、`pnpm build`、`cargo check --workspace --locked`、`cargo fmt --all -- --check` 与 `git diff --check` 通过。Apple Silicon 与 x86_64 / Rosetta 的 Release workspace 各 97 项通过、5 个既有 fixture 忽略；两个矩阵仅为测试子进程优先使用系统 Apple Python 3.9.6，未改产品就绪期限。官网清单 8 项测试与两种语言 72 个本地链接 / 资源检查通过。
- 两架构 `pnpm tauri build --no-bundle` 与 ad-hoc app / DMG 打包成功；镜像完整性、Mach-O 架构 / 最低 macOS 12.0、Info.plist 版本 0.1.2、strict / deep 签名、Applications 链接及只读挂载逐文件 SHA-256 一致性通过。Apple Silicon app 15,327,099 字节、DMG 4,874,171 字节，SHA-256 `f8f51cc8a215a61a9f99697c34b5ffe6d9b769fbec17a4122df5393e05b35e2b`；Intel app / DMG 的实际值登记在本版发布清单与校验文件。采用固定输出路径，旧未运行 bundle 先核对进程 / lsof 后暂存至本轮忽略目录，仍在运行的 Debug 包保留。
- 官网新增区域通过中英 × 浅暗 × 375 / 1440 共 8 个浏览器布局检查：无横向溢出，图片 / 原图链接随语言和主题匹配，图片保持紧凑宽度，发布候选不显示下载链接。已回读桌面、手机及原图；最终公开下载和线上部署检查在发布后另行登记。浏览器验证仍在同一 TaskSpace 中进行。
- 真实 Core 与服务保全使用仅含既有 v10 只读调用的前后快照；本轮不操作真实服务、不退出旧 Core / GUI / runner，不安装 LaunchAgent，不修改 MCP 授权。没有重复尝试上一轮被锁屏阻断的原生 UI 检查；发布说明保留原生菜单 / 多显示器 / 全屏 Space、Intel / 旧 macOS 真机未完成的边界。构建 / 验证日志位于忽略目录 `.tmp/release-v0.1.2-20261115/`，产品不依赖该目录。

## v0.1.2 公开下载与官网清单同步（2026-11-15）

- 源码提交 `1b650f812cf66df8e52603d9d413ab11a789034f` 与注释标签 `v0.1.2` 已推送；对应远端 CI `43721260206` 全部成功。四个文件先在独立 Release 草稿核对大小 / GitHub digest 与本机一致，再发布为 latest：https://github.com/Acorn2/devnook/releases/tag/v0.1.2 。
- 从公开地址重新下载两份 DMG 与两份校验文件，大小 / SHA-256 与本机和 GitHub digest 一致，两份 shasum -c 通过。复核 v0.1.0 / v0.1.1 的 Release 标识、标签、标题、说明、公开状态及全部资产 ID / 文件名 / 大小 / digest / URL 均保持，没有覆盖旧包。两架构 Mach-O 的 LC_BUILD_VERSION minos 均为 12.0；Intel app 16,446,731 字节，DMG 5,386,514 字节，SHA-256 `1442dea91316b1d9d18a6c1572a97311e657c501f6d592408128868645450d38`。
- 仅在公开下载校验后，更新 `site/release.json` 两架构为 published=true，登记准确 URL；同步 README 中英、官网发布文档与 Release 构建示例，保留历史版本记录。`pnpm site:build` / `pnpm site:check` 的 8 项清单测试与 72 个本地链接 / 资源通过，发布下载区中英 × 浅暗 × 375 / 1440 的 8 个布局检查通过：版本、架构、DMG 体积、SHA-256、签名说明及下载 URL 与清单一致，无横向溢出。官网已由 Pages 工作流 `43724116083` 成功部署，线上复核结果见下文。
- 本机 Core PID 66122、两份服务配置版本、完整当前运行 / 历史及 runner / 服务内核身份前后快照一致，没有操作真实服务。用于演示截图的 web-ui 已通过 localhost 正常停止；本轮重新启动的 site-preview 待线上验证结束后停止。浏览器仍复用同一 TaskSpace，Ego Lite 提示更新，本轮未升级。


## v0.1.2 官网部署验收（2026-11-15）

- 发布清单提交 `4a79360b5223c0181508e5ff5a22b3c1032e979d` 的 CI `43723892630` 成功；手动 Pages 工作流 `43724116083` 的 build / deploy 均成功，部署源为同一提交。公开 [中文](https://acorn2.github.io/devnook/) / [English](https://acorn2.github.io/devnook/en/) 已显示菜单栏功能与 v0.1.2 双架构下载。
- 从公开默认 URL 核对两条语言路由的 HTML 与本地 dist 完全一致；20 个唯一静态链接 / 资源（含四张新菜单栏截图）的字节及 SHA-256 与构建产物一致。Python 3.14 的本机 CA 配置未就绪，HTTP 核验改用系统 curl 的正常 TLS 验证，未关闭证书检查或改动系统配置。线上浏览器另检验中英、浅暗、桌面 / 手机共 4 个场景，版本 / 下载 URL / SHA-256 与发布清单一致，无损坏图片或横向溢出；已回读实际截图，浏览器任务已正常结束。
- 本轮启动的 web-ui 与 site-preview 均已由 localhost 正常停止。再次核对 Core PID 66122、两份配置版本、完整运行 / 历史及已记录服务 / runner 身份保持一致。公开验证结束后，逐个核对字面量路径、进程和 lsof，将本轮未运行的旧双架构 bundle 备份、公开校验下载副本和已退出的旧 preview 验收应用移入系统废纸篓；保留最新双架构 app / DMG / 校验文件及仍有运行引用的 Debug 包，未永久删除或退出任何用户进程。
- v0.1.2 为公开 latest，旧 v0.1.0 / v0.1.1 资产保持。安装包仍为 ad-hoc、未公证；原生菜单与 Intel / 旧 macOS 真机未验收边界已写入发布说明。验证 JSON、CI / Pages 日志与截图保留于忽略目录 `.tmp/release-v0.1.2-20261115/`，不作为运行依赖。Ego Lite 提示有更新，未升级。

## 颜色标签与跨视图识别改造（2026-11-16）

- 按用户提供的 localhost 参考图落实小面积彩色标记与浅底标签。新增 `ColorLabels.ts`，以既有项目 ID 稳定映射六色，同一项目的项目图标、服务图标、实际端口与菜单栏端口颜色一致；排序、筛选、中英与视图切换不重新分配。有限色板允许重色，名称 / 路径仍是识别依据，未关联项目使用中性色。技术栈标签采用已知类型 / 框架固定配色，未知框架保持中性。没有新增手工配色设置、依赖、数据库字段或 Core 协议。
- `theme.css` 补齐紫 / 玫瑰的浅暗语义变量、OKLCH 与十六进制回退，集中管理标签的文字、底色与细边框。项目保留原布局；服务图标使用小圆角标记，端口使用浅底标签，来源以托管 / 外部文字标签展示。菜单栏彩色端口保持原 340 宽 / 22px 行高。外部监听独立使用青色，不再与托管 READY 共用绿色；运行未就绪用青色、启动 / 停止过渡和身份未知用琥珀、失败用红色、未启动 / 已停止使用灰色空心点，状态文字全部保留。没有装饰侧边色条，也不将预期端口或快照失败着色为实际监听。
- 实际验证：`pnpm check`、`pnpm test:ui`（现有 38 项）、`pnpm build`、`pnpm format:check` 通过。ego-browser 采用真实 React 与浏览器内存替身，通过中英 × 浅暗 × 1280×800 / 760×560 下的项目三视图 / 服务 / 端口 40 个场景，以及 340 宽菜单栏的中英 × 浅暗 4 个场景，共 44 个；均无整页横向溢出或浏览器运行错误。同项目跨视图颜色一致，未关联监听中性；菜单栏实测 340×480、14 行均为 22px，没有批量地址探测。采样标签文字最低对比度 4.795:1，此值仅覆盖本轮采样标签，不代表完整无障碍认证。
- 额外模拟端口快照失败：实际端口彩色标签清空，显示“端口状态未知”，托管 READY 事实保持；没有发出服务停止 / 启动 / 保存 / 项目关联写请求。补查初次打开时浏览器注入未延续，观察确认仅为无数据预览页后重新注入隔离数据完成验证，非产品失败。测试未连接真实 Core，也未操作用户项目、服务或业务设置。
- 已实际回读项目 / 服务 / 端口 / 菜单栏的浅暗与小窗口截图。8 张演示交付图位于 `docs/images/devnook-color-labels-*.png`，仅含虚构工程。详细脚本与测量在忽略目录 `.tmp/color-labels-20261116/`，产品不依赖该目录。更新 `DESIGN.md` 的颜色约定；没有改动原始 PRD、官网或既有开发故事草稿。
- `pnpm tauri build --debug --no-bundle` 和 `pnpm tauri bundle --debug --bundles app` 完成，固定本地包为 `target/debug/bundle/macos/DevNook.app`（arm64 Debug，53,366,795 字节）。Tauri 产物初次校验仅含 linker 签名，已补完整 ad-hoc 资源签名，最终 `codesign --verify --deep --strict` 与 Info.plist 校验通过；最终主程序 SHA-256 `5d8f4c51adf42b6679cf070e3fae5635cb0a53e78e5e4a850ac3dcb75fe963c4`。核对字面路径与 lsof 无引用后，将替换前的旧 Debug app 移入系统废纸篓，保留仍在运行的 current / latest 包，没有退出 GUI / Core / runner。
- 本轮未启动新原生包，因此不声称已验收 macOS WebView 渲染或原生菜单交互；Intel / 旧 macOS 未补测。Rust 业务代码未改，没有重跑 Core / CLI 完整测试套件。浏览器 TaskSpace 已正常结束，本轮 web-ui 已通过 localhost 停止；Ego Lite 提示可更新，本轮未升级。未提交、推送或发布。


## v0.1.3 颜色标签发行准备（2026-11-16）

- 用户明确授权提交 / 推送代码、更新官网及安装包。沿用 main，新建 v0.1.3，不覆盖旧版远端资产；保留三份既有开发故事 / 缘起草稿及其开发记录，不纳入本轮提交。同步 workspace、Cargo.lock 三个本地包、前端 package.json、Tauri 配置及关于页版本，没有升级依赖或改变 CI / 部署配置。
- 官网沿用既有结构，补充中英项目 / 技术栈颜色说明，更新八类场景 × 中英 × 浅暗共 32 张真实 React 演示截图。菜单栏继续使用 340×214 逻辑单位的紧凑展示，截图全部为虚构工程；补充双语 README 与 `docs/releases/v0.1.3.md`，保持原始 PRD 不变。
- `pnpm check`、`pnpm format:check`、`pnpm test:ui`（38 项）、`pnpm build`、`cargo fmt --all -- --check`、`cargo check --workspace --locked` 与 `git diff --check` 通过。Apple Silicon 和 x86_64 / Rosetta 的 Release workspace 各 97 项通过、5 个既有内部 fixture 忽略；均优先使用 Apple Python 3.9.6，没有改变测试或产品就绪期限。
- 双架构 Release 程序、ad-hoc app 与 DMG 构建成功。镜像完整性、签名完整性、Mach-O 架构 / 最低系统 12.0、Info.plist 版本 0.1.3、Applications 链接及只读挂载逐文件一致性通过。ARM app / DMG 为 15,327,083 / 4,874,808 字节，SHA-256 `04f7bdd07a59524a180dba5c1ad6c270d62f994f765247fddcde14edb04dabff`；Intel app / DMG 为 16,446,763 / 5,387,570 字节，SHA-256 `9a89f057f7ba1c64246993db4078cfd76eef628b600734297369a4a69a982be6`。清单暂登记为本地候选，公开校验后再开放下载。
- `pnpm site:build` / `pnpm site:check` 的 8 项清单测试与 72 个本地链接 / 资源检查通过。最新静态产物通过中英 × 浅暗 × 375 / 768 / 1440 共 12 个布局、12 个服务截图切换与双语 FAQ 检查，无横向溢出、损坏图片或浏览器运行错误；截图 / 原图 / 说明匹配当前语言、主题与所选场景。已回读应用与官网实际截图。
- 真实 Core PID 66122、两份配置版本、当前运行 / 历史及 runner / 服务内核身份前后快照一致；未退出 GUI / Core / runner 或操作真实服务。构建前先核对旧 bundle 无进程 / lsof 引用，再暂存备份。原生窗口 / 菜单交互、Intel 与旧 macOS 真机未补测，发布说明保留此边界。详细产物验证与浏览器记录位于忽略目录 `.tmp/release-v0.1.3-20261116/`，不作为运行依赖。

## v0.1.3 公开下载与官网清单同步（2026-11-16）

- 源码提交 `383acde05b0df1e85458a28f5acc8fcfcb8ee89a` 及注释标签 `v0.1.3` 已推送；远端 CI `43787417911` 全部成功。推送仅在本次命令中复用 GitHub CLI 凭证助手并调整 HTTP 传输参数，没有更改全局 Git 配置。v0.1.3 Release `446514940` 已公开，四个资产上传前后的大小 / GitHub digest 与本机一致。
- 从公开下载 URL 重新取得双架构 DMG 与两个校验文件；体积、SHA-256 与本机 / GitHub digest 一致，两份 shasum -c 均通过。仅在验证后将 `site/release.json` 两架构设为 published=true、填写准确 URL，并更新双语 README、Pages / Release 文档。旧版 Release 及其全部资产保持不变。
- 最新发布清单通过 `pnpm site:build` / `pnpm site:check` 的 8 项测试、72 个本地链接 / 资源检查；公开下载区通过中英 × 浅暗 × 375 / 1440 共 8 个浏览器布局：版本、下载 URL、DMG 体积、SHA-256 和签名说明与真实清单一致，无横向溢出。官网等待本轮手动 Pages 工作流部署后再核对线上内容。
- 已核对旧双架构 bundle 无运行引用后移入系统废纸篓；Debug 验收应用仍有 lsof 引用，连同仍在运行的 current / latest 包继续保留，未自动退出进程。本轮 web-ui 已通过 localhost 停止，site-preview 与同一浏览器 TaskSpace 保留至公开官网验证结束。

## v0.1.3 官网部署验收（2026-11-16）

- Pages 工作流 `43788323177` 的构建与部署均成功，部署源为官网清单提交 `70c161a4fffec0027aeb0a21c5f9c38024017b48`；颜色改造源码标签为 `v0.1.3`，源码 CI `43787417911` 全部成功。公开中文 / English 页面均已显示新版颜色演示与 v0.1.3 双架构下载。
- 默认公开 URL 的两条语言路由 HTML 与本地 `dist/site/` 字节一致；38 个唯一静态资源（含全部 32 张中英 / 浅暗演示图）逐个核对大小与 SHA-256，一致。线上浏览器检查中英、浅暗、手机 / 桌面四个场景：版本 / 下载 URL / SHA-256 与清单一致，无损坏图片或整页横向溢出；已回读实际截图。验收脚本先按本地 PNG 的实际 340×214 尺寸修正预期，再完成全部检查，没有修改产品尺寸或页面实现。
- v0.1.3 为公开 latest，旧 v0.1.0–v0.1.2 的 3 个 Release 和 12 个原始资产保持。公开下载验证副本核对文件集合后移入系统废纸篓，固定输出目录保留最新双架构 app / DMG / 校验文件；有 lsof 引用的 Debug / current / latest 应用保留，没有自动终止进程。
- 本轮 web-ui 与 site-preview 均已通过 localhost 正常停止。发布结束前再次核对 Core PID 66122、两份配置版本、当前运行 / 历史及服务 / runner 指纹与发布前一致；未修改 MCP 配置或创建授权。浏览器 TaskSpace 已正常结束；Ego Lite 提示可更新，本轮未升级。
- 安装包仍为 ad-hoc、未公证；原生窗口 / 菜单交互、Intel / macOS 12 真机未补测。HTTP、浏览器、签名、DMG 与公开资产验证记录保留于 `.tmp/release-v0.1.3-20261116/`，产品不依赖临时目录。三份既有开发故事 / 缘起文档及其记录继续留在本地，本轮未纳入提交。

## 本地构建空间清理（2026-11-16）

- 用户授权清理本项目多余占用。清理前 `du -sk` 实测 18,214,789,120 字节（18.21 GB），与提供截图中的 31.16 GB 不同；未将截图值作为本轮释放量基线。逐个核对绝对路径、符号链接、Git 跟踪状态、构建进程和全局 lsof 引用后，删除 Debug / 双架构 Release 的 incremental、deps、build、fingerprint 和空 examples 缓存，以及未使用的 `target/latest`、`target/review`、`target/browser` 旧验收副本。
- 清理后实测 2,067,144,704 字节（2.07 GB），本轮减少 16,147,644,416 字节（16.15 GB，约 88.7%）。保留最新 v0.1.3 双架构 app / DMG / 校验文件、CLI、正在使用的 Debug / current 应用、项目本地 Rust 工具链、前端依赖与既有 `.tmp` 验收资料；未触及真实业务数据、全局缓存或其他项目，也未终止任何进程。
- 实际验证：清理前后所有 Git 跟踪文件及三份未跟踪开发故事 / 缘起文档的 SHA-256 一致；保留的双架构 bundle 普通文件逐个 SHA-256 一致。两份 DMG 的体积与 SHA-256 匹配 `site/release.json`，`hdiutil verify` 和清理后两份 app 的 `codesign --verify --strict --deep` 通过；原先观测到的 GUI / Core 进程 PID 与可执行路径仍在。随后仅追加本节记录，保留文档原有未提交内容。详细清理白名单与验证结果位于忽略目录 `.tmp/space-cleanup-20261116/verification.json`。
- 本轮没有修改产品实现，没有重新编译或运行 Rust 测试，以免立即重建已清理缓存；下一次 Rust 检查 / 测试 / 构建会重新生成缓存并耗时更长。未提交、推送或发布。

## 端口悬浮提示与长命令阅读修正（2026-11-16）

- 移除端口列表整行绑定完整启动命令的原生 `title`，避免悬停端口号时被 Java classpath 等长内容遮挡。右侧启动命令使用独立 `ProcessCommand` 展示，默认最多四行；仅实际溢出时提供展开 / 收起。展开区最多 24rem 或半个视口高度，内部滚动并支持键盘焦点；收起回到命令开头，切换进程恢复折叠，窗口缩放重新判断是否溢出。
- 复制始终使用完整原始命令，保留换行和字面文本，成功沿用全局提示；剪贴板不可用或写入失败沿用错误反馈。新增中英复制文案，沿用字体、语义主题色和焦点样式，没有依赖、Core、协议、数据库或服务控制改动。
- 实际验证：`pnpm check`、`pnpm test:ui`（38 项）、`pnpm build`、`pnpm format:check`、`git diff --check` 通过。ego-browser 使用真实 React 与隔离内存替身，完成中英 × 浅暗 × 1280×800 / 760×560 共 8 个场景；9,466 字符 Java 命令的默认高度约 72.35px（四行），展开高度分别为 336 / 280px。确认列表无命令 title、复制内容完整、展开 / 收起与键盘操作、收起后滚动归零、短命令无展开入口、切换进程重置，均无整页或命令区域横向溢出及浏览器运行错误；已回读浅暗实际截图。
- 额外验证剪贴板缺失 / 拒绝写入的错误反馈、760 / 1600 宽度间的溢出判断更新、无断点长字符串、多行及含 `<script>` 字面的命令展示与完整复制。浏览器验收过程的 fixture 注入、匹配条件和尺寸测试数据经回读实际状态后修正，最终 8 场景和边界验收均通过；产品未加入演示数据。详细脚本、截图与结果位于忽略目录 `.tmp/port-command-20261116/`，不作为运行依赖。
- 浏览器 TaskSpace 已正常结束，本轮临时 web-ui 已通过 localhost 停止。未连接真实 Core 或操作用户项目 / 服务，保留原有开发记录与未跟踪草稿。未重打包或安装原生应用，macOS WebView 未实测；Rust 代码未改，未重跑 Rust 套件。Ego Lite 提示有可用更新，本轮未升级。未提交、推送或发布。

## 长命令修正的本地桌面包（2026-11-16）

- 按用户要求重新打包并打开。`pnpm tauri build --debug --no-bundle` 成功，包含 TypeScript / Vite 及 Rust 原生重建；因之前清理过缓存，本次重新生成必要的 Rust 编译缓存。现有 `target/debug` GUI 及 `target/current` Core / runner 仍在运行，未覆盖其应用包。新包使用固定 `target/preview/debug/bundle/macos/DevNook.app`，通过 `CARGO_TARGET_DIR=target/preview APPLE_SIGNING_IDENTITY=- pnpm tauri bundle --debug --bundles app` 打包，未改动构建配置或版本号。
- 新包为 arm64 Debug、版本 0.1.3，53,272,587 字节（约 50.81 MiB），采用本机 ad-hoc 签名。`codesign --verify --strict --deep`、`plutil -lint`、Mach-O 架构、Bundle ID / 版本及 ICNS 与源码一致性检查通过；主程序 SHA-256 为 `f5516f597682bcc8d53cad6dacc7d9880224d5182e546c52094c8411980b3c72`。仅在核对字面路径和同 inode 后移除本轮打包输入硬链接，没有创建额外验收 app 副本。
- 系统 `open -n` 已打开新包，确认 GUI PID 59451 来自 preview 路径；原生辅助功能只读确认该进程可见且存在 DevNook 窗口。未自动切换页面或操作真实服务，端口悬停、命令展开 / 收起与复制留给用户实际查看，不据启动结果声称原生交互已经验收。Core PID 66122、runner PID 74688 和原 Debug GUI PID 87083 的启动时间与路径保持；有运行引用的旧包保留，未终止任何进程。
- 详细包信息位于忽略目录 `.tmp/port-command-build-20261116/package.json`。本轮仅本机 Debug 验收包，不生成 DMG、不修改公开发布清单、不提交或推送；原生 WebView 交互、Intel / 旧 macOS 未补测。

## v0.1.4 长命令交互发行准备（2026-11-16）

- 用户授权提交 / 推送代码、更新官网及安装包。沿用 main，新增 v0.1.4，同步 workspace、Cargo.lock 三个本地包、前端 package.json、Tauri 与关于页版本；没有升级依赖或修改 CI / 部署配置。三份既有开发故事 / 缘起草稿及其开发记录、本地空间清理记录保留在工作区，不纳入本轮提交。
- 官网沿用既有布局，增加中英长命令交互说明，更新四张端口页浅暗演示截图及其替代文本；同步中英 README、DESIGN 与双语发布说明。全部新截图来自真实 React 与虚构工程的内存替身，未连接真实 Core。
- `pnpm check`、`pnpm format:check`、`pnpm test:ui`（38 项）、`pnpm build`、`cargo fmt --all -- --check`、`cargo check --workspace --locked` 与 `git diff --check` 通过。Apple Silicon 与 x86_64 / Rosetta 的 Release workspace 各 97 项通过、5 个既有 fixture 忽略，均使用 Apple Python 3.9.6，未改变测试或产品期限。
- 双架构 Release 程序、ad-hoc app / DMG 构建成功；签名、镜像完整性、架构、版本 0.1.4 / 最低系统 12.0、Applications 链接和只读挂载逐文件一致性通过。ARM app / DMG 为 15,327,259 / 4,874,700 字节，DMG SHA-256 `921ffd056ffe46fca1d71c54eb7bba10126f48f7e3167f2a1f2159c5f0907b40`；Intel app / DMG 为 16,446,747 / 5,388,036 字节，DMG SHA-256 `7e8a89b8c61de23458d5581199adf8597b4b9d6ec26d532260fac0013272bf6f`。清单仅登记本地候选，待公开下载验证后才开放链接。
- `pnpm site:build` / `pnpm site:check` 的 8 项发布清单测试及 72 个本地链接 / 资源检查通过。官网中英 × 浅暗 × 375 / 768 / 1440 共 12 个布局无整页横向溢出、损坏图片或浏览器错误；四张新端口图的语言、主题、Java 进程、四行命令与展开 / 复制入口匹配，复制内容完整。已回读应用与官网的实际截图。
- 已记录真实 Core PID 66122、两份服务配置版本、运行 / 历史与 runner / 服务身份；未停止或重启。构建前核对两份旧 Release bundle 无 lsof 引用且 DMG 匹配旧公开清单，再暂存以备回退；正在运行的 Debug / current / preview 包未覆盖。原生 WebView 交互、菜单栏、Intel / macOS 12 真机未重新验收；安装包仍为 ad-hoc、未公证。详细验证位于忽略目录 `.tmp/release-v0.1.4-20261116/`。

## v0.1.4 公开下载与官网清单同步（2026-11-16）

- 源码提交 `ef302f2f898545e0ff91ae1ab0afc0f72d2a18d9` 与注释标签 `v0.1.4` 已推送，GitHub CI `43828947721` 全部成功。推送仅使用本次命令的 GitHub CLI 凭证助手及 HTTP 选项，没有修改全局 Git 配置。Release `446753456` 已公开，四个资产上传前后的体积 / GitHub digest 与本机一致。
- 从公开下载地址重新取得双架构 DMG 与两个校验文件，匿名 curl 使用正常 TLS 验证；体积、SHA-256 与 GitHub digest / 本机清单一致，两份 `shasum -c` 均通过。随后才将 `site/release.json` 两架构设为 published=true，填入准确 URL，并更新中英 README、Pages / Release 文档。旧版 Release 及资产不覆盖。
- 官网清单待本轮手动 Pages 工作流部署，再检查公开中英文页面、静态资源和新版下载区。公开验证结果与源码 CI 记录位于 `.tmp/release-v0.1.4-20261116/`；不作为产品运行依赖。
- 最终公开清单通过 8 项发布测试、72 个本地链接 / 资源检查，以及中英 × 浅暗 × 375 / 768 / 1440 共 12 个下载区布局；版本、两架构 URL、DMG 体积、SHA-256 与签名说明均匹配真实清单，无横向溢出，已回读手机 / 桌面下载截图。同步收窄 README 的 Intel 原生窗口验收表述，避免继承旧版启动验证结论。旧 4 个 Release、16 个资产的 ID、名称、体积、digest 与下载 URL 全部保持。

## v0.1.4 官网部署验收（2026-11-16）

- Pages 工作流 `43830067046` 的构建 / 部署成功，部署源为官网清单提交 `601e7fe176a5d596b176d4c657ff517aadc031e9`；功能源码标签 `v0.1.4` 对应 `ef302f2f898545e0ff91ae1ab0afc0f72d2a18d9`，源码 CI `43828947721` 全部成功。公开中文 / English 页面均已提供 v0.1.4 双架构下载与长命令交互说明。
- 默认公开 URL 的两条语言路由 HTML 与本地 `dist/site/` 字节一致，38 个唯一静态资源逐个核对体积与 SHA-256 一致。线上中英 × 浅暗 × 375 / 1440 共 8 个浏览器下载场景通过：版本、双架构下载 URL、DMG 体积、SHA-256 与签名说明匹配，无横向溢出、损坏图片或浏览器错误；已回读手机 / 桌面实际截图。官网维持既有布局，仅更新四张端口演示图；完整 UI 及其余场景不依赖真实 Core。
- GitHub latest 已核实为 v0.1.4。旧四个 Release 的 16 个资产 ID、名称、体积、digest 和下载 URL 与发布前完全一致。核对字面路径及无 lsof 引用后，将两份旧 Release bundle 备份、已正常退出的旧 Debug app 和本轮公开下载验证副本移入系统废纸篓；保留最新双架构 app / DMG / 校验文件及仍有运行引用的 current / preview 包，未永久删除或退出用户进程。
- 本轮 web-ui、site-preview 均由 localhost 正常停止，浏览器 TaskSpace 正常结束。最终真实 Core PID 66122、两份配置版本、当前运行 / 历史及 runner / 服务内核身份与发布前快照一致，preview GUI PID 59451 仍在；未修改 MCP 客户端或创建授权。三份既有开发故事 / 缘起草稿 SHA-256 未变，其记录及空间清理记录继续仅留本地。
- 发行包仍为 ad-hoc、未公证；原生 WebView 交互、菜单栏、Intel / macOS 12 真机未重新验收。HTTP、线上浏览器、包完整性及旧资产保全记录位于忽略目录 `.tmp/release-v0.1.4-20261116/`，不作为运行依赖。线上浏览器验收复用了本地下载区 JSON 输出名，已另存线上结果并保留本地通过摘要、脚本和 12 张截图。Ego Lite 提示有可用更新，本轮未升级。

## 第二轮本地构建空间清理（2026-11-16）

- 用户再次授权清理本项目多余空间。本轮构建后 `du -sk` 实测 6,062,673,920 字节（6.06 GB）；逐项核对绝对路径、符号链接、Git 跟踪状态、构建进程与全局 lsof 引用后，删除 Debug / 双架构 Release 重新生成的 incremental、deps、build、fingerprint 与空 examples 缓存。清理后 2,074,779,648 字节（2.07 GB），本轮释放 3,987,894,272 字节（3.99 GB）。
- 保留最新 v0.1.4 双架构 app / DMG / 校验文件、CLI、在用 current / preview 应用、本地 Rust 工具链、前端依赖和既有验收资料。未触及业务数据、全局缓存、其他项目或系统废纸篓，未终止任何进程。
- 实际验证：清理前后 Git 跟踪文件及三份未跟踪开发故事 / 缘起文档 SHA-256 一致，保留的双架构 bundle 普通文件逐个 SHA-256 一致；DMG 大小 / SHA-256 匹配 `site/release.json`，两份 `hdiutil verify` 与清理后 app 的 `codesign --verify --strict --deep` 通过，原先观测到的 GUI / Core / runner PID 与可执行路径仍在。随后仅追加本节记录；`git diff --check` 通过。清理白名单与验证结果位于 `.tmp/space-cleanup-20261116-round2/verification.json`。
- 未修改产品实现，未重新编译或运行 Rust 套件，避免立即重建缓存；下次 Rust 构建耗时会增加。保留原有工作区修改，未提交、推送或发布。

## V2EX 宣传稿保存（2026-11-16）

- 按用户要求将上一轮已交付的宣传稿单独保存为 [V2EX-INTRODUCTION.md](V2EX-INTRODUCTION.md)，保留标题、正文、演示图及公开链接，不包含聊天说明与编辑检查备注。
- 文件回读与原稿一致性检查、定向 Prettier 检查和原 Skill 保护脚本检查通过；正文未改写，不新增事实主张。仅新增文档并追加本记录，未运行业务测试、提交、推送或实际发布。

## 服务列表快速收藏项目（2026-11-17）

- 用户确认列表星标方案后实现：服务配置、项目内未保存的启动建议与已关联外部服务均可直接收藏 / 取消收藏所属项目。仅通过已有项目 ID 找到记录后显示入口；同一项目的所有服务行与侧栏“已收藏”同步，不重排列表或切换当前详情，也不触发服务启动、停止、保存或接管。
- 复用 App 的项目更新与 Core `edit_project`，保留项目名称、分类及默认应用；保存期间禁用重复收藏并设置忙碌状态，失败由既有错误提示反馈，收藏保持原值并可重试。星标使用主题收藏色、空心 / 实心、键盘按钮及中英项目名提示，不新增依赖、Core 协议或数据库字段。同步 `DESIGN.md` 的服务行约定。
- 实际验证：`pnpm check`、`pnpm test:ui`（38 项）、`pnpm build`、`pnpm format:check` 与 `git diff --check` 通过。ego-browser 使用真实 React 与隔离内存替身，完成中英 × 浅暗 × 1280×800 / 760×560 共 8 个场景：托管与外部条目共享项目收藏、仅外部服务项目收藏、取消收藏、项目库筛选与数量同步、当前选中项及顺序保持，均无整页 / 服务行横向溢出或浏览器运行错误。已回读浅暗及英文小窗口的实际截图。
- 额外验证保存延迟期间重复点击仅一个请求、保存失败保持状态并显示错误及重试、Space / Enter 键盘操作、即时语言切换不保存业务数据、端口快照失败时项目收藏可用、项目记录缺失时不显示星标，以及项目内启动建议 / 搜索筛选清除后的四行同步。写操作仅为内存替身的 `edit_project`，未连接真实 Core、数据库或操作用户项目 / 服务。早期验收脚本的跨轮初始化、快照调用及语言 / 端口状态断言经实际页面回读校正，随后完成相关验收；详细记录位于忽略目录 `.tmp/service-favorites-20261117/`，产品不依赖该目录。
- 浏览器 TaskSpace 已正常结束，本轮启动的 web-ui 已通过 localhost 停止。未重新打包原生应用或验证 macOS WebView；Rust 实现未改，未重跑 Rust 套件。保留开发计划既有修改和四份未跟踪草稿，未提交、推送或发布。Ego Lite 提示可更新，本轮未升级。

## 快速收藏的本地桌面包（2026-11-17）

- 按用户要求重新打包并打开包含项目收藏星标的应用。`pnpm tauri build --debug --no-bundle` 成功，包含 TypeScript / Vite 与 Rust 原生重建；清理过的 Rust 依赖缓存已重新生成。`APPLE_SIGNING_IDENTITY=- pnpm tauri bundle --debug --bundles app` 成功，固定包为 `target/debug/bundle/macos/DevNook.app`，没有覆盖仍由旧 GUI / Core / runner 使用的 preview 包。
- 新包为 arm64 Debug、版本 0.1.4，53,271,003 字节，采用本机 ad-hoc 签名。`codesign --verify --strict --deep`、`plutil -lint`、Mach-O 架构、Bundle ID / 版本及 ICNS 与源码一致性检查通过；主程序 SHA-256 为 `76dbb9f7f1cae9e6abcb76417efc20cc9546cbe74a074a29be781d357516eb28`。
- 系统 `open -n` 已打开新包，GUI PID 13864 来自固定 Debug app；原生辅助功能只读确认该应用处于前台、未隐藏且存在一个标题为 DevNook 的窗口。收藏交互由用户查看，本轮没有自动修改真实收藏或操作服务，也不据窗口启动结果声称 macOS WebView 的星标交互已验收。
- 核对字面路径、符号链接、进程与 lsof 无引用后，将未使用的旧 `target/current/debug/bundle/macos/DevNook.app` 移入系统废纸篓。保留当前新包、仍有运行引用的 preview 包及最新公开双架构 Release 资产；没有终止进程。旧 GUI PID 59451、Core PID 90306 与 runner PID 90632 的启动时间及可执行路径保持。
- 包信息、窗口检查与清理记录位于忽略目录 `.tmp/service-favorites-build-20261117/`。未生成 DMG、未修改官网发布清单或版本号、未提交或推送；原有草稿与工作区修改保留。`git diff --check` 通过。


## v0.1.5 快速收藏发行准备（2026-11-17）

- 用户授权提交 / 推送与更新安装包。沿用 main，收藏功能发布为 v0.1.5；同步 workspace、Cargo.lock 三个本地包、前端 package.json、Tauri 与关于页版本，更新使用说明与双语发行说明。不升级依赖或修改 CI / 部署配置；四份既有草稿及其记录、空间清理记录留在本地，不纳入提交。
- `pnpm check`、`pnpm format:check`、`pnpm test:ui`（38 项）、`cargo fmt --all -- --check` 与 `git diff --check` 通过；双架构 Tauri Release 构建包含前端构建。Apple Silicon 与 x86_64 / Rosetta 的 Release workspace 各 97 项通过、5 个 fixture 忽略，优先使用 Apple Python 3.9.6，未改变产品 / 测试期限。收藏的 8 个浏览器场景及补充失败路径沿用本日实际验收记录。
- 双架构 ad-hoc app / DMG 的版本、架构、Mach-O / Info.plist 最低系统 12.0、签名、镜像、Applications 链接、只读挂载逐文件一致性及校验和通过。ARM app / DMG 为 15,327,275 / 4,875,085 字节，SHA-256 `2c4d9899bf8bb78ea7465b82914c69d9198e631299cac3f154b7806805f7d659`；Intel 为 16,446,731 / 5,388,256 字节，SHA-256 `0d63f17701b0c8d2a5f583b2ea80ca2a29601ce005bfc3150e552dab78771f20`。未完成 Developer ID 签名或公证。
- 本机两架构窗口启动成功，Intel 使用 Rosetta；新 ARM Release 已打开，Intel 验收 GUI 随后正常退出。真实 Core PID 90306、3 份服务配置、运行 / 历史及 runner / 服务指纹与前快照一致，没有自动重启服务或退出旧 GUI。原生星标 / 菜单交互、Intel / macOS 12 真机未重新验收。
- 构建前核对旧 Release bundle 无运行引用并暂存，保留仍在运行的 Debug / preview 应用。先登记未公开本地候选；GitHub 上传与公开下载校验后才开放新版链接。记录位于忽略目录 `.tmp/release-v0.1.5-20261117/`，不作为产品运行依赖。season-first 的 IPv4 / API 代理修复单独提交并推送为 `bb2021fe03a46d3b15d135dce0bd2456516fc757`；本机忽略的 `.env` 未纳入 Git。


## v0.1.5 公开安装包与下载清单（2026-11-17）

- 源码提交 `37db11c44ea748da5dd43039d59278df4c12b673` 与注释标签 `v0.1.5` 已推送，GitHub CI [44105281045](https://github.com/Acorn2/devnook/actions/runs/44105281045) 全部成功。Release `448758967` 先上传草稿，核验四个资产大小 / GitHub digest 与本机一致，CI 成功后公开；随后从无凭证公开 URL 重新下载两个 DMG 和两个校验文件，体积、SHA-256 与本机构建一致，两份校验文件检查通过。GitHub latest 已核实为 v0.1.5。
- 按实际公开结果同步 `site/release.json`、双语 README 和发行文档；本轮授权为提交代码与更新安装包，未触发独立的手动 Pages 部署。两份安装包仍为 macOS 12+ / ad-hoc / 未公证。
- 旧五个 Release 的 20 个资产 ID、名称、体积、digest 与下载 URL 保持。新包验证通过后，再核对字面路径及 lsof 无引用，将两份旧 Release bundle 备份与已退出的旧 Debug app 移入系统废纸篓；只保留最新双架构固定包与仍供 Core / runner 使用的 preview 包，不清理 Rust 缓存、不终止用户进程。公开下载验证副本也在校验完成且无引用后移入废纸篓，固定输出的最新包保留。
- Intel 首次 AX 读取早于窗口创建，验收脚本增加 15 秒内的只读等待与窗口缺失失败检查，随后窗口复核成功并正常退出该验收 GUI；产品启动逻辑未改。额外 JSON 格式检查在旧版 Tauri 配置同样报告既有紧凑排版，保留原格式，仅调整版本。项目规定的 `pnpm format:check` 通过。
- 四份既有草稿的 SHA-256 保持，其记录及空间清理记录继续留在本地。真实 Core / runner、服务配置版本、运行 / 历史与内核身份保持前快照；未修改 MCP 客户端配置或创建授权。验证记录位于忽略目录 `.tmp/release-v0.1.5-20261117/`，不作为运行依赖。

## 服务日志暂停与复制（2026-11-18）

- 服务详情支持暂停当前日志刷新，恢复时立即读取当前结果。“更多日志操作”可复制当前显示的日志行，保留原始顺序、时间戳和输出流标记。搜索或切换运行记录后自动读取新结果，加载、空结果和读取失败期间禁用复制。
- 复用 Core 的只读 service_logs 与现有 500 行上限。暂停仅影响该视图的日志读取，服务与后台日志写入继续。同步中英文 README 和界面词典。
- 实际通过 pnpm check、pnpm test:ui（38 项）、pnpm format:check、pnpm build 和 git diff --check。真实 React 配合隔离 Core 和剪贴板替身验证了暂停后的迟到响应、停止轮询、恢复后读取新输出、按关键字精确复制两行、空匹配、历史运行切换期间禁用复制、历史记录复制、读取失败与恢复。英文暗色 760×560 验证了暂停状态、剪贴板错误反馈与整页宽度。
- 浏览器测试空间已结束，本轮启动的 web-ui 已停止。真实业务数据与服务未参与验收。本轮只构建前端，未重新打包或测试 macOS 原生剪贴板。

## 启动方案失败定位与对应实例日志（2026-11-18）

- Core 在编排记录的原有 JSON 中保存可选的失败服务、阶段和日志运行 ID。服务启动、等待 READY 和所有服务就绪后的最终复核分别记录，最终复核绑定当时通过检查的实例。回滚与恢复保留启动错误和失败定位；旧记录继续读取原始错误。SQLite schema 和 UDS 版本仍分别为 v3、v10。
- 当前失败提示和历史记录使用当时保存的服务名称与检查配置，显示进程宽限期、TCP 端口、HTTP 健康地址或日志关键字。日志按钮在方案内按精确运行 ID 打开只读弹窗，复用服务页的搜索、暂停与复制。预检阻断没有对应日志时说明原因；旧记录、取消及单独回滚错误不推测失败服务。
- 实际通过前端类型、格式、构建、38 项 UI 测试，Rust workspace 测试（100 项通过、5 个既有 fixture 忽略）、cargo check --workspace --locked、cargo fmt --all -- --check 及 git diff --check。隔离集成测试覆盖修改关键字后重试成功仍能读到原实例超时日志、启动前端口冲突、复用实例在最终复核时失去 HTTP 就绪状态，以及取消与旧 JSON。最终复核用例最初在异步创建服务记录前取值，调整为等待该实例进入运行中后，全套通过。
- 浏览器用真实界面与内存替身，在中文浅色 1280×800 及英文暗色 760×560 实测：当前失败和成功重试后的历史入口均只读取原实例，搜索显示该次报错；无日志和旧记录不出现日志按钮。两种尺寸均无整页横向溢出或浏览器错误。测试空间和 web-ui 已关闭，未连接用户业务数据库，未安装或替换原生应用。

## 启动方案失败日志的本地桌面包（2026-11-18）

- 通过 pnpm tauri build --debug --no-bundle 和 APPLE_SIGNING_IDENTITY=- pnpm tauri bundle --debug --bundles app 重建固定路径 target/debug/bundle/macos/DevNook.app。arm64 本地 Debug 包通过 codesign --verify --strict --deep 与 plutil -lint。
- 使用独立 DEVNOOK_DATA_DIR 打开原生窗口，经 UDS 核实同包启动独立 Core。导入隔离演示工程并通过既有预览、确认流程运行“演示 · 启动失败与日志”。演示 API 等待 DEMO_API_READY 超时，依赖它的演示前端未启动。读取对应实例获得 5 行日志，包含初始化等待和就绪超时。演示脚本首次使用扫描候选 ID 保存服务被拒绝，改用已导入项目 ID 后通过。
- macOS 辅助功能实读新版单窗口并切到启动方案，确认页面显示演示 API、就绪关键字和“查看这次运行的日志”按钮，页面留在失败提示处供用户点击。原有 Core 和 runner 的 PID / 启动时间仍匹配。产物为本机测试包，未重新安装或发布。

## v0.1.6 日志与启动失败定位发行（2026-11-18）

- 按用户授权提交并推送日志暂停、复制与启动失败定位，源码标签为 v0.1.6，提交为 c25937c。版本同步到 Cargo、前端、Tauri 与关于页，更新双语版本说明和使用指南。旧草稿的 SHA-256 核对通过，相关本地记录留在工作区。
- 首轮 CI 检测到官网清单与源码版本不一致。主分支提交 5860f96 将官网清单同步为待发布版本，[CI 44270550292](https://github.com/Acorn2/devnook/actions/runs/44270550292) 随后全部通过。发布资产仍对应原源码标签。
- 本地两架构的 Release workspace 各有 100 项测试通过、5 个既有 fixture 忽略，前端 38 项通过。双架构 DMG 验证签名、版本、架构、macOS 12.0 最低要求、镜像完整性、Applications 入口和只读挂载内容。两套原生窗口在 Apple Silicon 主机上启动通过，Intel 使用 Rosetta。用户确认隔离 Debug 桌面演示的失败提示和日志入口正常。
- GitHub Release 449725703 已公开并设为最新版。重新下载四个公开文件，核对大小、GitHub digest 和两份 SHA-256 校验文件。旧六个 Release 的资产保持。双语 README 和官网源码已同步公开链接，官网构建通过 8 项发布清单测试和 72 个本地资源检查。Pages 部署独立执行。
- 两份已确认无运行引用的旧 Release bundle 和临时公开下载验证副本已移入系统废纸篓。保留新版固定输出和仍被使用的 Debug / preview 包，原 Core 和 runner 对应原来的启动时间。验收记录位于忽略目录 .tmp/release-v0.1.6-20261118。安装包为 ad-hoc 签名，尚未完成公证。

## 扫描结果按导入状态筛选（2026-11-19）

- 每次扫描完成默认显示未导入项目。三个状态页签的数量取本次扫描结果，搜索和批量勾选作用于当前结果。跨页签保留勾选，底部显示待导入、待更新和隐藏项数量。部分结果在标题处提示，诊断明细可按需展开。
- `pnpm check`、`pnpm test:ui`（38 项）、`pnpm format:check`、`pnpm build` 和 `git diff --check` 通过。使用真实 React 界面与内存替身，以 104 个已导入加 3 个未导入项目验证默认页签、项目和组件搜索、键盘切换、批量勾选、混合提交、重新扫描及空态。检查中文浅色 1280×800 和英文暗色 760×560，最小窗口可完整显示首条项目和底部操作，诊断可用键盘展开、收起。
- 测试浏览器和 web-ui 已关闭。验证使用模拟扫描结果，未连接真实 Core；本轮未重新打包原生应用。

## 扫描状态筛选的 macOS 测试包（2026-11-19）

- `pnpm tauri build --debug --no-bundle` 通过。现有 Debug GUI 和 preview Core / runner 仍在运行，使用固定路径 `target/latest/debug/bundle/macos/DevNook.app` 生成新版 arm64 Debug 0.1.6。采用本机 ad-hoc 签名，`codesign --verify --deep --strict` 与 `plutil -lint` 通过。
- 通过系统 `open -n` 打开新版。原生辅助功能确认新版窗口在前台、后台已连接且「扫描项目」可用。原 Debug GUI、Core 和 runner 的启动时间及可执行路径均匹配构建前的观测。旧包仍有运行引用，保留在原路径。未代用户执行扫描或导入。

## 记住上次扫描目录及本地测试包（2026-11-19）

- 桌面在扫描任务完成后记住请求的根目录。重开弹窗预填原路径，显示「上次扫描目录」和「重新扫描」，用户点击后才提交扫描请求。改路径、取消扫描和启动失败均不覆盖上一次已完成的目录。存储失败时保留当次结果并提示。
- `pnpm test:ui`（38 项）、`pnpm format:check`、`pnpm tauri build --debug --no-bundle` 和 `git diff --check` 通过。Vite 提示最小化后的主 JS 分块为 500.43 kB，构建完成。隔离浏览器验证首次扫描、重开弹窗、重载页面、中文和含空格路径、重新扫描、取消、目录不可访问、空结果和存储拒绝。扫描和存储验证使用内存替身与浏览器本机存储。
- arm64 Debug 0.1.6 测试包位于固定路径 `target/current/debug/bundle/macos/DevNook.app`。签名与 Info.plist 校验通过。原生辅助功能确认新版窗口在前台、连接现有 Core 且「扫描项目」可用。旧窗口、Core 和 runner 仍使用原包，保留有引用的旧包。

## 最近扫描目录（2026-11-20）

- 扫描弹窗在「选择目录」旁显示「最近扫描」，记住最近 5 个完成扫描的目录，去重并按最近完成排序。旧版记住的单个目录可直接读取。打开时预填第一项，切换目录只更改当前路径，扫描完成后更新历史。取消、访问失败或仅切换目录均保留原顺序。
- `pnpm test:ui`（38 项）、`pnpm format:check`、`pnpm tauri build --debug --no-bundle` 与 `git diff --check` 通过。隔离浏览器验证旧数据回退、多个目录切换、键盘与鼠标选择、重扫去重和排序、5 项上限、页面重载、取消、路径不可访问及存储失败，并检查英文暗色 760×560 的目录控件宽度。
- arm64 Debug 0.1.6 测试包重建至 `target/latest/debug/bundle/macos/DevNook.app`，签名与 Info.plist 校验通过。原生窗口在前台、连接现有 Core，扫描弹窗实读到「最近扫描」与「重新扫描」。两份无运行引用的旧测试包已移入废纸篓，保留仍供旧窗口、Core 和 runner 使用的包。

## 服务访问地址兼容 IPv6 回环（2026-11-20）

- 测试项目的 `web` 实际只监听 `[::1]:5220`。在本机访问 `localhost:5220` 返回 HTTP 200，访问 `127.0.0.1:5220` 连接失败。原有规则在存在有效 IPv4 候选时优先选用，只有 IPv6 候选时会直接显示地址字面量。
- GUI Core 客户端为无同端口本机回环冲突的 IPv6 回环候选提供 `localhost` 访问地址。托管和外部服务详情共用显示与复制逻辑，原始 TCP 地址用于 HTTP 探测与身份核验；打开前根据当前监听重新计算浏览器地址。同端口有其他进程监听本机回环时使用精确地址。
- `pnpm test:core browser::tests`（12 项）、`pnpm check`、`pnpm test:ui`（38 项）、改动文件 Prettier 检查和 `pnpm tauri build --debug --bundles app` 通过。回归覆盖真实 IPv6 回环 HTTP 响应、不同 PID 的端口冲突、原始地址和进程身份复核。构建完成时 Vite 提示主分块为 500.97 kB。
- 固定路径 `target/debug/bundle/macos/DevNook.app` 的本机 ad-hoc 签名、严格签名校验与 Info.plist 检查通过。已打开新版并通过原生辅助功能确认测试项目的 `web` 显示 `http://localhost:5220/` 和复制控件。浏览器启动与剪贴板写入未在桌面手动触发。

## FastAPI 后端启动建议（2026-11-20）

- Core 只读检查已导入目录的 FastAPI 依赖和约定入口。若能唯一识别明确的 Uvicorn 启动，预填不经 Shell 的 Python 命令；固定端口可确认时同时预填预期端口和 TCP 就绪检查。入口不明确时保留手动配置，不执行项目文件、不跟随符号链接、不猜数据库或服务依赖。
- 使用新 Core 和临时项目库扫描实际的前后端工程：根目录生成 `python3 -m server`、端口 `8052` 的 FastAPI 建议，`web/` 单独生成 `npm run dev`。未启动实际项目服务、未检查数据库登录、未改动现有服务配置或重打包原生应用。
- `pnpm test`（105 项通过，5 个隔离 fixture 忽略）、`pnpm check`、`pnpm test:ui`（39 项）、`pnpm build`、改动文件格式检查和 `git diff --check` 通过。回归覆盖前端保存后后端仍可见，以及动态端口、注释与字符串、非回环地址、歧义与符号链接。前端构建仍有大分块提示。

## FastAPI 启动建议的 macOS 测试包（2026-11-20）

- `pnpm tauri build --debug --bundles app` 通过，固定输出 `target/latest/debug/bundle/macos/DevNook.app`（arm64 Debug 0.1.6，51.02 MiB）。本机 ad-hoc 签名、`codesign --verify --deep --strict` 和 `plutil -lint` 通过；主程序 SHA-256 为 `fd26cc3eb1e93a07048f9b6c0c67afcc02e635a119f2c8261a796bc905e0eb9f`，未公证或发布。
- 通过包内可执行文件在临时数据目录启动隔离 Core，核对 v10 握手及测试工程的 FastAPI（`8052`、TCP 就绪检查）和 Vite 两条启动建议。未打开新 GUI 或连接真实项目库；临时 Core 正常退出，原 GUI、Core、runner 及 `5220` 监听保持不变。
- 签名及功能验证后，核对运行进程和文件引用，将备份的旧 `latest` 和不再使用的 `current` 测试包移入系统废纸篓。保留正在使用的 `debug` / `preview` 及发行包。

## 独立后端启动建议直接显示（2026-11-20）

- Core 为明确识别的 FastAPI 入口标记独立启动。桌面直接在「启动建议」显示，不因位于根目录折叠；子服务存在时，未确认独立的根目录命令仍在「其他启动方式」。旧 Core 缺少标记时保留原分组规则。「服务配置」仅统计已保存配置。
- `pnpm check`、`pnpm test:ui`（40 项）、`pnpm test`（5 个隔离 fixture 忽略）、修改文件的格式检查与 `git diff --check` 通过。标准路径 `target/debug/bundle/macos/DevNook.app` 重新生成 arm64 Debug 0.1.6，ad-hoc 签名、严格签名校验及 Info.plist 检查通过，未公证或发布。
- 通过新包的原生窗口与隔离 Core 导入测试工程，只在临时库保存前端。实际界面显示「服务配置 1」下的 `web` 与「启动建议 1」下的 `FastAPI`（`python3 -m server`），无需展开。通过 IPC 确认后端期望端口 `8052`，未启动实际项目服务或测试数据库登录。隔离窗口和 Core 已退出，未写真实项目库或停止旧 Core／现有服务；当前使用的旧包保留至正常切换。

## 本机 DevNook 后台切换（2026-11-20）

- 重新构建并校验标准 Debug 包。经用户确认，在旧 Core 正常停止两个托管服务后执行 Core 正常退出；新包打开原项目库，确认同一私有 UDS 由新包可执行文件持有。基于原配置版本和现有启动确认恢复两项服务，均达到 `READY`，`http://localhost:5220/` 返回 HTTP 200。
- 在真实原生窗口进入前后端工程，确认「后台已连接」与列表中直接可见的 `FastAPI` 启动建议。未重新导入项目、保存新配置或启动 FastAPI，也未修改服务依赖或公开发布。

## 官网与 README 实操短片（2026-11-20）

- 四段隔离演示项目的原生录屏分别对应扫描导入、服务与日志、端口定位、启动方案。中英文首页从 `#demos` 跳到各功能的可展开播放器，保留原有截图；英文页提供英文字幕。中英文 README 均在「快速开始」前通过封面链接到各自语言的实操索引。
- `pnpm site:build`、`pnpm site:check`（8 项发布清单检查和 122 项站点链接／资源检查）与 `git diff --check` 通过。浏览器实测 1440px 和 375px，四段 MP4 可以播放，进入首页不预取 MP4、关闭播放器暂停，英文深链接打开对应播放器并能显示字幕和定位进度；本地 HTTP 预览返回正确媒体类型及字节范围响应。未推送或部署 GitHub Pages。

## 官网视觉改版（2026-11-20）

- 重做官网首屏与内容节奏：吸顶导航、分行标题与强调句点、预览浮卡与任务入口、带滚动高亮的功能索引、交替功能故事、安全边界、深色 CLI / MCP 区、FAQ 和双架构下载面板。中英路由与浅暗主题共用同一结构，仍只使用演示截图，不连接真实 Core。
- 文案集中在 `site/content.mjs`，`site/release.json` 与下载链接未改。预览图加载前显示渐变骨架，避免首屏整块空白；英文双架构下载按钮等高两行，避免两张卡片错位。
- 实际验证：`pnpm site:build`、`pnpm site:check`（8 项发布测试、84 个本地链接 / 资源）通过。无头 Chrome 捕获中英浅暗首屏、浅色全页和 390px 移动端功能 / 安全 / FAQ / 下载区，无损坏图片。中英路由各 13 项断言通过：主题与截图一致、主题切换及本地保存、预览外观独立切换、服务截图 tabs、FAQ 展开、MCP 复制写入剪贴板并显示「已复制」、主题还原、移动菜单展开与 Escape 关闭，以及 1440 / 1024 / 768 / 390 无整页横向溢出。截图与脚本位于忽略目录 `.tmp/site-redesign/`，不作为发布依赖；未提交、推送或发布。

## 官网功能区优先展示视频（2026-11-21）

- 有短片的四个功能直接用播放器替代独立截图和折叠入口，保留播放器封面与原有视频锚点。首屏预览、暂无视频的菜单栏截图及 README 不变。
- `pnpm site:build`、`pnpm site:check`（8 项发布检查、98 项站点链接／资源检查）和 `git diff --check` 通过。浏览器验证 1440px 桌面与 375px 移动端，播放器可直接播放，初次载入不请求 MP4，英文字幕正常；未发布。

## v0.1.7 双架构发行（2026-11-21）

- 正式构建 Apple Silicon 与 Intel Mac 两个 DMG，并在只读挂载中核对签名、架构、macOS 12.0 最低版本、镜像文件与 Applications 入口。两个包内的隔离 Core 均验证 FastAPI 建议和 Vite 建议互相独立；Intel 在 Apple Silicon 上通过 Rosetta 校验。完成原生窗口只读启动检查，未切换用户的运行实例。
- 两架构的 Release workspace 各 105 项通过、5 个 fixture 忽略；前端 40 项通过，类型、格式、站点校验及 [标签源码 CI](https://github.com/Acorn2/devnook/actions/runs/44845708804) 通过。[v0.1.7](https://github.com/Acorn2/devnook/releases/tag/v0.1.7) 两份 DMG 和两份校验文件均从公开地址重新下载，并核对与本地产物 SHA-256 一致。双架构包均为 ad-hoc 签名、未公证。

## 全局服务列表优先展示运行项（2026-11-22）

- 已停止和未启动的配置进入默认折叠的「可启动」区。失败、阻断与身份待核验的配置继续可见。展开后可以启动或查看历史日志，停止当前选中的服务后仍可在右侧查看日志。搜索命中时自动展开，单项目列表继续显示全部服务配置。
- `pnpm check`、`pnpm test:ui`（40 项）、`pnpm build`、`pnpm format:check` 和 `git diff --check` 通过。用真实 React 界面及隔离的 Core 接口替身验证默认折叠、键盘展开、搜索和项目筛选、历史日志切换、启动确认、启停后的归组、未知身份的操作限制，以及单项目列表。中文浅色 1280×800 与英文暗色 760×560 已回读截图，英文最小窗口的页面与列表均无横向溢出。
- 浏览器验收已结束，临时 Web UI 已停止。未连接真实 Core 或重新打包 macOS 应用。验收截图和脚本位于忽略目录 `.tmp/launchable-services-20261122/`。

## 「可启动」区本机 macOS 试用包（2026-11-22）

- 使用 `CARGO_TARGET_DIR=target/latest APPLE_SIGNING_IDENTITY=- pnpm tauri build --debug --bundles app` 的固定输出目录（执行时传入绝对路径）构建 `target/latest/debug/bundle/macos/DevNook.app`。arm64 Debug 0.1.7，约 51.21 MiB，最低 macOS 12.0。通过严格签名校验、Info.plist 检查和 Mach-O 架构检查，主程序 SHA-256 为 `b6d92f23c3463d48c3697946b3a5bfdc588a9e94169afb6074d240a70fb92854`。
- 通过 `open -n` 启动固定路径的新包。原生前台窗口已连接现有 Core，进入服务管理后实测「可启动 3」默认折叠、可展开并重新折叠，最终停在服务管理页。原 GUI、Core 与构建前观测到的 runner 的 PID、启动时间和可执行路径保持一致。现有 Debug 包仍有运行引用，两个架构的 Release 包对应公开版本，均予保留。

## v0.1.8 全局服务列表发行候选（2026-11-22）

- 软件包版本同步为 0.1.8。Apple Silicon 与 Intel 的 Release 应用及 DMG 通过签名、架构、macOS 12.0 最低版本、镜像完整性、只读挂载逐文件一致性及 Applications 入口检查。两架构的隔离 Core 均完成协议、空库与正常退出检查，原生窗口在 Apple Silicon 上连接现有 Core，Intel 使用 Rosetta。
- `pnpm check`、`pnpm format:check`、`pnpm test:ui`（40 项）、Rust 格式、Apple Silicon Release workspace 和两份候选清单的站点构建 / 校验通过。候选采用 ad-hoc 签名，尚未公证。下载入口在公开资产复核后更新。

## v0.1.8 安装包发布（2026-11-22）

- `v0.1.8` 标签指向已推送的 `ef4ca80c366229e8eddbc78cb375b6616d3a4519`。两架构 Release workspace 各通过 105 项测试，5 个内部 fixture 忽略。Intel 首轮使用 Python 3.14 时有一项就绪检查超时，改用系统 Python 3.9.6 后重跑整组通过，代码和测试期限保持原值。
- GitHub Releases 已将 [v0.1.8](https://github.com/Acorn2/devnook/releases/tag/v0.1.8) 设为最新版。两份 DMG 与对应校验文件均从公开地址重新下载，与本机 SHA-256、体积和 GitHub digest 核对一致。README 与中英文官网清单同步登记公开链接。签名、体积和核验范围见 [发行记录](RELEASING.md)。

## Node CLI 与 Web 工作台启动建议（2026-11-22）

- 扫描和启动建议共用 `package.json` 规则。已声明的 `bin` 入口可通过显式服务子命令生成建议；`workspace` 需要 Web 前端依赖或已有的服务命令证据。回归覆盖裸 CLI、npm 别名、工作区管理和帮助命令、Vite 以及普通 Node 服务。
- 使用独立数据目录和 v10 Core 扫描实际 `toutiao-ops` 仓库。`cli/` 的唯一建议为 `npm run workspace`，依据 `scripts.workspace`，参数为 `run` 和 `workspace`。隔离库服务配置数为 0，Core 正常退出，验证过程未启动项目命令。
- `pnpm test` 通过 106 项，5 个内部 fixture 忽略。`pnpm build:cli`、Rust 格式检查与 `git diff --check` 通过。

## 启动命令核对与失败提示（2026-11-22）

- 启动建议的行操作改为「核对命令」，打开可编辑表单并提示命令来自自动识别。用户可核对运行目录、修改命令，再通过「保存并继续…」进入既有的启动确认。没有建议命令时可手动填写。
- 运行失败时保留错误和日志，在详情直接提供「修改启动命令」。保存已登记服务的编辑后，由用户另行发起启动。
- `pnpm check`、`pnpm test:ui`（40 项）、`pnpm build`、`pnpm format:check`、`git diff --check` 通过。隔离浏览器预览验证中文浅色的手动填写、建议编辑、保存与启动确认，以及英文暗色 760×560 的失败提示、退出码翻译和编辑入口。隔离操作仅触发内存替身中的读取、保存与预览，测试页面已关闭，临时 Web UI 已停止。

## 外部服务停止后识别重新拉起（2026-11-22）

- 桌面发送已确认的 SIGTERM 后，关闭确认框并在后台短时核对原进程身份和监听。新进程须在本次停止请求后启动，并匹配原项目、用户、可执行文件、命令、工作目录和同一 TCP 监听地址。当前用户的 launchd 任务表能核对新 PID 时，提示显示任务名；其余结果分别提示原进程退出、仍运行或无法核实。
- 观察在本机 Core 客户端执行，沿用 v10 的进程查询。停止确认只作用于原 PID，新 PID 仅用于核对和展示。
- `pnpm test` 通过 107 项，5 个内部 fixture 忽略。新增真实进程回归使用隔离的 Node 服务，观察到原 PID 退出和同命令的新监听实例，新实例保持运行。`pnpm check`、`pnpm test:ui`（40 项）、`pnpm build`、Rust / 前端格式检查和 `git diff --check` 通过。隔离浏览器验证中英重启通知及普通退出、仍运行、无法核实。真实 TextLift 的 launchd 任务映射仅读取；测试页面已关闭，临时 Web UI 已停止。

## 阶段一：进程资源采集、前端巨石页面拆分与日志渲染优化（2026-11-23）

- **进程系统资源采集**：在 `devnook-core/src/process.rs` 中通过 macOS 原生 `libc::proc_pidinfo(PROC_PIDTASKINFO)` 安全、只读获取进程的物理内存驻留集（RSS）与 CPU 累计时间，零额外进程开销；在 `ProcessDetail` 与 `ServiceRun` 增加可选指标字段 `memory_rss_bytes` 与 `cpu_time_ms`，兼容既有 UDS 协议与 SQLite 序列化，并新增单元测试 `test_task_metrics_current_process` 覆盖。
- **前端资源指标展示**：在 `ServicePresentation.ts` 中增加 `formatMemoryBytes` 和 `formatCpuTime` 格式化工具及单测；在服务详情页、服务列表与端口管理详情中直观展示物理内存与 CPU 耗时（如 `128.0 MB`、`2m 5s`），中英多语言与浅暗主题对齐。
- **ServicesPage 巨石组件拆解**：将 2,160+ 行的 `ServicesPage.tsx` 解耦，独立抽离出 `ServiceEditor.tsx`（460 行配置表单与依赖选择）与 `ServiceConfirmation.tsx`（110 行启动/重启/强停确认弹窗），页面缩减近 600 行，消除重复与未用导入。
- **日志渲染性能与交互优化**：在 `useRunLog.ts` 中增加基于结构比对的引用缓存（`arePagesEqual`），避免日志无变化时每秒触发无谓的组件重渲染；在 `RunLogPanel.tsx` 中增加滚动到底部吸附状态（`wasAtBottomRef`），新日志到达时智能自动滚底，用户向上回滚阅读时不强行打断。

## P0 & P1 UI 与交互优化：按钮消除歧义、日志时间戳可读化与快捷操作/筛选（2026-11-23）

- **服务卡片消除“复选框”歧义（P0）**：左侧服务列表中的停止操作从形似 Checkbox 的 `[ ] 停止` 改造为独立的微型操作按钮 `.service-card-action-btn.stop`，采用实心停止符号 `■` 与轻量危险警告背景，启动、停止与切换状态语义明确。
- **日志时间戳人类可读化（P0）**：在 `ServicePresentation.ts` 与 `RunLogPanel.tsx` 中实现 `formatLogTimestamp`，将秒级原始时间戳 `[1795187637]` 转换为本地可读的 `[HH:mm:ss]` 格式，支持复制格式化日志，并通过单元测试覆盖。
- **详情头部资源指标直观透出（P0）**：在服务详情页头部（标题与状态 Badge 旁）直接透出物理内存（RSS）与 CPU 耗时药丸标签，不再强依赖用户点开折叠的 `▶ 运行详情`。
- **服务头部高频快捷操作按钮（P1）**：在服务详情头部右侧直接提供「重启」、「停止」、「编辑」等常用操作按钮，无需反复点开下拉菜单；保留「...」用于强停、删除等次频或破坏性动作。
- **端口管理顶部快捷分段过滤器（P1）**：在端口管理页新增胶囊分段标签（`全部` / `DevNook 托管` / `项目关联` / `系统与未关联`），带实时数字计数徽标，一键快速剔除 60+ 系统后台进程干扰；移除端口行冗余的移动端风格右箭头，进程详情大标题优先展示项目归属名称。
- **全量验证与测试包更新**：`pnpm check`、`pnpm build`、`node apps/desktop/tests/service-presentation.test.mjs`（13 项全过）、`pnpm test`（108 项全过）；测试安装包与 CLI 已在 `target/preview/` 完成签名并更新。
- **全量验证**：`pnpm check`、`pnpm test:ui`（41 项，全通过）、`pnpm build`、`pnpm format:check`、`cargo fmt --all -- --check` 全部通过；工作区全量 `cargo test --workspace` 通过（108 项 passed，5 项内部 fixture 忽略）。

## v0.1.9 双架构正式发行（2026-11-23）

- **版本同步与双架构构建**：全局统一升级版本号至 0.1.9。正式构建 Apple Silicon (`aarch64`) 与 Intel Mac (`x86_64`) 的 Release 应用与 DMG 安装包（`DevNook_0.1.9_aarch64.dmg` 与 `DevNook_0.1.9_x64.dmg`）。
- **签名与校验**：两个包均完成 ad-hoc 签名与 `hdiutil verify` 校验，两份校验和文件 `SHA256SUMS` 和 `SHA256SUMS-x86_64` 校验全部通过。
- **全量测试与验证**：`pnpm check`（TypeScript）、`pnpm test:ui`（42 项前端测试全部通过）、`pnpm test`（Rust workspace 108 项测试全部通过）、`pnpm format:check`、`pnpm site:check`（98 项站点链接与清单检查全部通过）。
- **文档与官网**：更新 `README.md`、`README.en.md`、`docs/releases/v0.1.9.md`、`docs/RELEASING.md` 与 `site/release.json`。

## 核心精准度与轻量化优化（2026-11-26）

- **进程组资源聚合**：`process::group_task_metrics` 支持排除 `worker_pid` 并在 `supervisor::reconcile` 中优先按 `pgid` 汇总托管进程组内所有工作进程的物理内存（RSS）与 CPU 累计时间，无组数据时再回退单 PID 查询；避免 `npm` / `pnpm` / `zsh` 壳进程导致子孙服务资源漏算。
- **Runner 降写与稳态探活退避**：`service_worker` 仅在 `ServiceRun` 持久化快照实际变化时写入 SQLite，消除每 100ms 无条件刷盘与 WAL 写锁竞争；服务达到 `READY` 后健康探活间隔退避为 `interval_ms * 4`（上限 2000ms），减少稳态 `lsof` 子进程拉起。
- **纯只读 UDS 请求并发放行**：`ipc::dispatch` 为本地 GUI/CLI 与 MCP 的纯只读方法跳过全局 `access_gate` 互斥锁，所有写操作、确认令牌、撤销与 MCP 范围授权请求仍维持严格串行边界，避免慢重启或外部切换阻塞界面刷新与日志读取。
- **双栈 `localhost` 就绪检查**：`health::http_ready` 对 `localhost` 依次尝试 `127.0.0.1` 与 `[::1]`，解决现代开发服务器默认仅监听 IPv6 loopback 导致 HTTP 就绪超时的问题；显式 IP 字面量保持原行为。
- **滚动保留最新日志与 ANSI 清理**：`LogSink` 达到 `log_limit_kb` 后改为原地压缩保留最新半窗输出与轮转标记（文件严格不超限，继续保持 `0o600`、`O_NOFOLLOW` 和单文件清理）；写入前及 `LOG_PHRASE` 匹配前剥离 ANSI CSI/OSC 转义序列，日志关键字查询扩大读取窗口至 2 MiB 并预计算小写查询词。
- **前端细节与降噪**：端口管理顶部分类胶囊计数在快照未就绪或失败时统一显示 `—` 而非 `0`，切换胶囊时自动清除相互冲突的来源/项目子筛选；`App.tsx` 按项目路径/类型/默认应用和 IDE 设置计算 `appDiscoveryKey`，收藏、改名或改分类不再触发全量 macOS 应用重扫。
- **实际验证**：TypeScript 类型检查（`tsc --noEmit`）、Prettier 格式检查、前端单测（42 passed / 0 failed）、Vite 生产构建、`cargo fmt --all -- --check`、`cargo check --workspace` 与全工作区 `cargo test --workspace`（112 passed / 0 failed / 5 ignored 内部 fixture）全部通过；新增覆盖进程组后代指标、滚动日志与 ANSI 剥离、IPv6 `localhost` HTTP 就绪检查及慢重启并发只读 IPC 响应的回归测试。未重打包 `.app` / DMG，未运行原生窗口人工点击验收，未提交或推送。

## 偏好终端、日志排查与服务配置效率增强（2026-11-26）

- **自定义偏好终端**：`ide.rs` 扩展识别 iTerm2、Warp、Ghostty、WezTerm、Alacritty、Kitty、Hyper、Tabby 与系统 Terminal，并复用 `.app` 元数据与可执行文件只读校验；`Settings` 新增向后兼容的 `default_terminal`（默认 `"TERMINAL"`，不改 SQLite v3 / UDS v10），`DevelopmentApps` 暴露 `terminal_default`。设置页新增「默认终端应用」选择器，支持选择已发现终端或手动 `.app`；项目打开菜单与 `open_project(target="TERMINAL")` 优先使用已配置的偏好终端，MCP 仍保持固定目标枚举不接受任意路径。
- **日志排查增强**：`RunLogPanel` 新增输出流快捷筛选（`全部` / `stderr` 含计数 / `系统` 含计数）、上滑查看历史时右下角浮出「回到底部」按钮、以及关键字搜索行内 `<mark>` 高亮（纯文本切分，无 HTML 注入）；复制当前日志自动遵循激活的输出流与关键字过滤。
- **服务配置复制与敏感环境变量自动分流**：服务详情「更多操作」新增「复制服务配置…」，打开编辑器预填名称（带副本后缀）与普通参数，清空 `id` / `revision` 且仅保留 Keychain 键名不复制旧密钥值；`ServiceEditor` 在普通环境变量区实时识别含敏感键名或凭据 URL 的条目，提供「移至 Keychain」一键迁移并合并到敏感变量列表，同时修正新建/复制服务时的 Keychain 占位提示。
- **实际验证**：`tsc --noEmit`、Prettier 格式检查、前端单测（45 passed / 0 failed，含输出流分类/过滤/高亮、敏感环境变量分流、配置复制和全量中英翻译条目校验）、Vite 生产构建、`cargo fmt --all -- --check`、`cargo check --workspace` 与全工作区 `cargo test --workspace`（113 passed / 0 failed / 5 ignored 内部 fixture，含新增的 `preferred_terminal_setting_discovers_known_terminals_and_preserves_uninstalled_preference` 集成测试）全部通过。未重打包 `.app` / DMG，未人工验收真实原生窗口交互，未提交或推送。

## 快捷栏与主界面 UI 精修（2026-11-26）

- **菜单栏快捷面板精修**：`tray.rs` 新增 `Destination::Ports` 并将面板宽调整为 `356` 逻辑单位（保持 `80–520` 原生限界与同次展开锁高）；`TrayPanel` 新增 34px 摘要顶栏（品牌标记 + 运行中/需关注/外部胶囊 + 搜索开关与刷新按钮），单行抬升至 28px 舒适热区并支持点击端口胶囊复制本机地址，列表滚动边界改用渐隐遮罩，底部精简为「打开 DevNook」「端口管理」「退出 DevNook ⌘Q」。
- **主界面头部瘦身与侧栏态势徽标**：移除顶栏装饰性 `LOCAL FIRST` 徽章、项目页英文副标、大段静态宣言和独立占高的统计横条，合并为紧凑单行标题与可点击统计胶囊（点击「监听中」直接切换端口监听筛选，点击「TCP 绑定」直达端口管理），释放约 120–150px 纵向工作区；侧边栏在「服务管理」旁实时透出运行中绿点计数或需关注红色计数，在「端口管理」旁展示项目服务监听数。
- **服务列表按项目分组**：全局服务视图通过 `groupServicesByProject` 按项目轻量分组（带项目色点、计数与唯一项目收藏按钮），子行主标题直接突出服务名与相对目录，消除多服务项目在全局列表中重复堆叠项目名的问题；保留原有 `managedServiceIdentity` 契约与所有启停确认流程。
- **实际验证**：`tsc --noEmit`、Prettier 格式检查、前端单测（47 passed / 0 failed，新增 `traySummary` / `trayCopyableEndpoint` 与 `groupServicesByProject` 测试，全量中英词典校验通过）、Vite 生产构建、`cargo fmt --all -- --check`、`cargo check --workspace` 与 `cargo test -p devnook-desktop`（4 passed / 0 failed）全部通过；未改动 Core / CLI 业务代码（承接前序 113 项全工作区通过）。未重打包 `.app` / DMG，未在真实原生窗口中人工点验，未提交或推送。

## 提交前审查修复（2026-11-26）

- **HTTP 就绪检查**按候选地址核验监听进程组，再发送请求。覆盖同端口异组的 IPv4 / IPv6 监听，以及通过显式 IPv4 URL 访问双栈通配监听。
- **菜单栏端口复制**使用实际监听地址，通配地址转换为对应地址族的 loopback。同一地址、端口及 PID 有现成网页证据时，复制带协议的 URL。
- **服务配置副本**按 Core 的 160 UTF-8 字节上限预留副本后缀，沿 Unicode 码点截断原名。回归覆盖中文和 emoji。
- **实际验证**通过 `pnpm check`、`pnpm test:ui`（48 项）、`pnpm format:check`、`pnpm build`、`cargo fmt --all -- --check`、`pnpm check:rust`、`pnpm test`（114 项通过，5 项内部 fixture 按配置跳过）与 `pnpm tauri build --debug --no-bundle`。既有外部服务切换测试首轮失败一次，单跑及全量复跑通过。未人工点验原生窗口。

## 项目服务监听漏识别修复（2026-11-26）

- 现场端口快照中，`wechat-mp-kit` 的 8765 以及 `wechat-research-hub` 的 5231、5233 已关联项目，但入口被归为未知。Core 新增对实际入口 `node_modules/.bin/vite` 的识别，并在项目内核验 Python `-m` 命令对应的本地模块文件或包入口。Python 核验只读文件元数据，逐段排除符号链接。
- 在临时项目库使用修复后的 Core 读取 macOS 快照，三个现有端口均归为对应项目的外部服务。新增真实监听回归及开发工具、伪入口、符号链接排除用例。
- 通过 Rust 格式检查、`pnpm check:rust`、`pnpm test`（116 项通过，5 项内部 fixture 按配置跳过）、`pnpm test:ui`（48 项）和 `pnpm tauri build --debug --no-bundle`。
- 本机切换使用固定路径 `target/latest/debug/bundle/macos/DevNook.app`，ad-hoc 签名、Info.plist 检查和隔离目录中的包内 Core 启停均通过。通过旧 Core 正常停止两个托管服务，核对进程组退出与端口释放后正常退出旧 Core，再在新版 Core 按原配置版本恢复，两个服务均为 `READY`，实际监听分别为 4318 和 4371。
- 切换后核对三个原外部监听的 PID 与项目归属。原生「全部项目」中 `wechat-mp-kit` 显示 1 个服务监听进程，`wechat-research-hub` 从 1 个增至 3 个。全局「监听中」项目数从 7 增至 8。

## v0.1.10 双架构发行校验（2026-11-26）

- Apple Silicon 和 Intel 安装包均以 Release 模式构建，采用 ad-hoc 签名，Mach-O 和 Info.plist 最低系统版本均为 macOS 12.0。两份 DMG 通过镜像和 SHA-256 校验。只读挂载后核对包内文件与签名，并在临时目录正常启动和退出包内 Core。Intel 检查在 Apple Silicon 主机上通过 Rosetta 执行。
- 两架构分别通过 116 项 `cargo test --release --workspace --locked` 测试，各有 5 个内部 fixture 按配置跳过。前端 48 项测试、TypeScript、Prettier、Rust 格式检查和中英文站点构建检查通过。
- [GitHub Release v0.1.10](https://github.com/Acorn2/devnook/releases/tag/v0.1.10) 已公开。重新下载两份 DMG 和对应校验文件，核对实际字节数及 SHA-256，并逐项比对之前 10 个 Release 的 40 个资产。中英文 README 及站点发布清单登记了这次验证的下载地址。

## DevNook 批量登记 Skill（2026-12-08）

- 在 `skills/devnook-register/` 添加只读项目盘点工作流、CLI 与清单字段参考、零依赖 Node.js 执行脚本和测试。在 `docs/PHASE-3.md` 的 CLI 章节增加 Skill 入口。
- 明确授权后可按依赖顺序保存项目、服务、启动方案与两类快捷页面。预览按现有对象身份显示新增和更新，应用后重新读取列表核验。尚无可复用 Keychain 值的变量名列入待办，实际值由用户在 GUI 填写。服务和启动方案的临时配置权限为 `0o600`，保存后清理。
- 宿主机实际验证：`node --test skills/devnook-register/scripts/apply-registration.test.mjs` **8 项全通过（0 failed、0 skipped）**，覆盖全部静态安全校验及隔离 `--data-dir` 下连接真实 `./target/debug/devnook` 的预览无写入、依赖拓扑写入、回读核验与复跑幂等复用 ID/偏好。
- Skill frontmatter 校验（`quick_validate.py`）、Prettier 检查、`git diff --check`、`pnpm check`、`pnpm format:check`、`pnpm test:ui`（50 项）、`pnpm build`（Vite 提示主 JS chunk 超过 500 kB）、`pnpm check:rust` 与 `pnpm build:cli` 全部通过；宿主机旧 DevNook 进程、真实用户数据目录及 `target/latest/` 未受影响。

## 开源发现与应用内置 CLI（2026-12-08）

- 独立 `devnook` 和桌面应用复用 `devnook_cli` 的解析与执行。桌面先分派 runner / Core 内部模式，明确的 CLI 调用在初始化 Tauri 前执行。应用包通过 `Info.plist` 声明布尔标记 `DevNookEmbeddedCLI`。
- `devnook-register` 支持探测系统和用户「应用程序」目录。使用应用包候选前只读校验同包标记，显式路径与符号链接也经过校验。设置高级选项可复制 CLI 路径、GitHub 安装命令和当前界面语言的预览话术。中英文 README、官网与 Phase 3 指南同步说明轻量目录登记、快捷页面和 Skill 安装。
- 宿主机全量验证：`pnpm check`、`pnpm format:check`、`pnpm test:ui`（50 项全通过）、`pnpm build`（Vite 提示主 JS chunk 超过 500 kB）、`pnpm site:build`、`pnpm site:check`（8 项发布测试、98 处本地链接与资源）、`node --test skills/devnook-register/scripts/apply-registration.test.mjs`（10 项全通过，含 `.app` 标记守卫与真实 CLI 隔离闭环）、Skill frontmatter 校验（`quick_validate.py`）、`cargo fmt --all -- --check`、`cargo check --workspace --locked`、`pnpm build:cli`、`pnpm test`（全工作区 128 passed、0 failed、5 个内部夹具 ignored）及 `git diff --check` 全部通过。
- 隔离构建目录中完成 `pnpm tauri build --debug --no-bundle` 与 Debug `.app` 打包核验：实际包内 `Info.plist` 保留 Bundle ID、可执行文件、图标与 macOS 12.0 最低版本，且 `DevNookEmbeddedCLI` 为 `true`，包内 CLI 的帮助、版本、子命令与退出码均已与独立 CLI 对照。桌面设置页的原生视觉渲染与真实剪贴板复制交互尚未手工验收。
- 核对发布清单和原始 PRD 无差异。构建和测试使用隔离路径，未操作旧 GUI / Core / runner、真实数据目录或 `target/latest/`。保留现有发布链接，未提交、推送或发布。

### 本机安装与原生验证

- 以当前工作区重新构建 Apple Silicon Release，沿用版本 0.1.10。DMG 写入固定本机目录 `target/local-install/release/bundle/dmg/DevNook_0.1.10_aarch64.dmg`，共 5,360,181 字节。SHA-256 为 `9f36271075e92c819257ac7c2e2cccc35ca8874818a0bfa95bc410b937e649cf`。已公开的两架构资产和发布清单保留原值。
- 前端 50 项、登记脚本 10 项和 Release Rust 128 项通过，5 个内部夹具按配置忽略。DMG 通过只读挂载、签名、应用一致性、`DevNookEmbeddedCLI` 标记及 Applications 链接检查。使用镜像里的可执行文件验证 CLI 帮助与版本、目录登记、HTML 快捷页面保存与回读，以及只读 MCP 读取隔离数据。
- 新包已安装至 `/Applications/DevNook.app`。按已授权范围正常停止并恢复 `library` 和 `cli`，新 Core 接管后两项均按原配置版本恢复 `READY`，`library` 实际监听 `127.0.0.1:4318`。从安装路径直接调用内置 CLI 成功读回两项服务。
- 原生窗口显示后台已连接，已打开「设置 → 高级选项」，核对本机 CLI 路径、复制按钮和「AI 助手一键登记」卡片。剪贴板复制与 GitHub 安装命令由用户验证。设置页底部的静态版本文案仍显示 `v0.1.7`，安装包与内置 CLI 报告 `0.1.10`。

### 设置页应用版本与本机重装（2026-12-08）

- 设置页底部通过 Tauri `getVersion()` 读取应用版本，沿用 `v` 前缀。浏览器预览或版本读取失败时仅显示应用名称。类型检查、Prettier、前端 50 项测试和 Release 构建通过。
- Apple Silicon DMG 仍输出至 `target/local-install/release/bundle/dmg/DevNook_0.1.10_aarch64.dmg`，共 5,360,224 字节，SHA-256 为 `7f6b2594c3504adc06730df950b148e992c254d8fdf373eea8320972c265f750`。签名、镜像完整性、只读挂载、Applications 链接及包内应用一致性校验通过。
- 新包安装到 `/Applications/DevNook.app` 并启动新版 Core。`library` 和 `cli` 按原配置版本恢复 `READY`，复核 `library` 实际监听 `127.0.0.1:4318`。原生窗口打开设置并滚动到页底，核对显示 `v0.1.10`，与 `Info.plist` 和内置 CLI 一致。

## macOS 工程工作台界面改版（2026-12-08）

- 桌面统一为浅色近白与暗色深石墨，沿用主题语义变量、十六进制回退和 OKLCH。侧栏宽 208px，顶栏高 40px。项目区合并标题与统计，监听口径收进筛选旁的说明，三个项目视图共用中性技术标签和实际监听端口。
- 端口仅取成功快照中的项目服务监听，过滤开发工具和用途未知的进程。重复的 IPv4 / IPv6 绑定合并显示，端口按数值排序，超过三个显示 `+N`，提示保留完整端口和独立进程数。成功空快照和读取失败显示各自的状态。
- 实际验证通过 `pnpm format`、`pnpm format:check`、`pnpm check`、`pnpm test:ui`（50 项）和 `pnpm build`。本机使用缓存的 pnpm 10.33.2 和锁定的依赖版本。Vite 仍提示主 JS 分块超过 500 kB。
- 使用隔离演示数据渲染生产构建。项目页在 760×560、1280×800 下覆盖中英、浅暗和三种视图，共 24 种组合，均无横向溢出。紧凑行实测约 52px / 48px，常规窗口完整显示 12 行。验证端口排序、去重、过滤、读取失败与空快照、搜索、批量分类入口、项目页面菜单、键盘焦点、触控及减少动态效果。服务管理、端口管理、启动方案、设置和扫描弹窗完成窄窗浅色与常规窗暗色的截图和交互验证。
- 实测正文与画布对比度浅色 14.36:1、暗色 16.68:1。主按钮常态浅色 5.17:1、暗色 4.71:1，悬停为 6.70:1、5.31:1。菜单栏 WebView 内容在 340px 和 356px 视口下均为 340px，服务行与行内操作高 22px，验证了搜索和无横向溢出。原生外窗宽度参数为 356 逻辑单位，实际原生外窗未做本轮渲染验证。
- 桌面应用图标更新为叠层缎带 N 方案（深石墨底板 + 冷银双立柱 + 悬浮工程蓝斜带），同步更新 `apps/desktop/public/devnook.svg` 与 `site/assets/devnook.svg`，通过 Tauri CLI 同源导出 `icon.icns`（283959 B）、`icon.png`（1024×1024 RGBA）及 `256x256.png`（256×256 RGBA），并人工核查导出图像渲染一致。

## 登记后的启动建议去重（2026-12-08）

- 工作区根目录的单包 pnpm 过滤命令与组件内脚本可识别为同一个启动入口。Core 依据静态 `pnpm-workspace.yaml` 成员声明与组件 `package.json` 提供包名和脚本，桌面在已保存服务出现后隐藏对应的扫描建议。不同包、不同脚本、根目录独立入口及无法静态判定的工作区过滤方式继续展示。
- 已保存配置和外部监听各自使用原有列表行、状态与操作。去重不读取端口或进程归属，也不删除服务配置或执行命令。已有 Core 缺少工作区信息时仍兼容同目录去重。
- `pnpm check`、`pnpm format:check`、`pnpm test:ui`（51 项）和 `pnpm build` 通过。`pnpm test:core` 112 项通过，5 项内部夹具按配置跳过。`pnpm build:cli` 和登记 Skill 的 10 项测试通过，含隔离数据目录的真实 CLI 登记。隔离界面复现配置登记前后，仅扫描建议退出列表，配置保持「未启动」，外部实例保持「正在监听」。外部监听消失后已登记配置仍去重，配置移除后扫描建议恢复。已查看 1280×800 中文浅色截图。
- 本机 Apple Silicon Release 重打包通过。固定产物 `target/local-install/release/bundle/dmg/DevNook_0.1.10_aarch64.dmg` 为 5,782,626 字节，SHA-256 为 `cce323695f5a9c6662156d57a3cfe7688e0e51ce83673a087f38f06ea3450d86`。arm64、最低 macOS 12.0、Info.plist、ad-hoc 严格签名、镜像完整性、只读挂载、Applications 链接以及包内应用一致性均已核验。直接用镜像内可执行文件在隔离目录验证 Core 的工作区元数据和内置 CLI 回读未启动配置。旧本机打包副本核对无引用后移入废纸篓。当前安装版和后台仍在运行，`:8786` 仍由同一外部进程监听。

### 本机 Core 切换与原生验收（2026-12-09）

- 复跑 Core 退出与 runner 持续运行的隔离回归，通过。确认没有编排或服务处于启停过渡后，只向旧 Core 的正 PID 发出 SIGTERM。新版从本机 Release 包启动，约 0.14 秒后响应 v10。切换期间连续采样 15 次，`library`、`cli` 及外部 `:8786` 的进程微秒身份保持一致，三个端口均可连接。托管配置版本和运行 ID 一致，两个服务均为 `READY`。
- 原生 DevNook 窗口连接新版 Core。重新进入 `city-fun-app` 服务页后，辅助功能树确认服务配置 1 条「Web 开发服务 · 未启动」，外部服务 1 条「./apps/web · :8786 · 正在监听」。重复的扫描建议已从列表隐藏。

## 登记 Skill 检查启动依赖与端口（2026-12-09）

- `devnook-register` 1.0.1 默认按独立服务整理清单。应用层 API 地址用于说明联调方式，只有需要 DevNook 编排并等待托管实例就绪时才填写 `dependencies`。更新已有服务时预览依赖变更。
- 预览和保存结果增加 `startup_warnings`，从现有 CLI 读取监听与托管状态，提示端口占用、未就绪的托管依赖或监听读取失败。工作区按依赖展开检查，配置仍按用户确认的清单保存。
- Skill frontmatter 校验、登记脚本 11 项测试及 `git diff --check` 通过。用实际 `city-fun-app` 配置只读预览，确认保留托管依赖时输出 Radar API 未就绪及 8786、8787 占用。预览复用外部 API 后仅保留 8786 端口占用提示。两次预览前后已保存配置的版本和更新时间一致。

## 登记 Skill 限定单项目范围（2026-12-09）

- `devnook-register` 1.0.2 每次盘点一个项目目录及其内部工作区组件。前端调用另一项目的 API 时，只登记当前项目内的服务、启动方案和页面，可在预览说明使用的 API 地址。
- 保存前核对服务引用和依赖归属，拒绝跨项目的依赖、启动方案入口与页面引用。已有工作区只在原入口均属当前项目时更新，同名的其他项目工作区需使用本项目专属名称。
- Skill frontmatter、12 项测试、Prettier 与 `git diff --check` 通过。按新版 Skill 只读预览了 `city-fun-app` 的 Web 服务、启动方案和首页，并核对引用 `city-fun-radar` 的服务 ID 会在写入前被拒绝。真实项目登记版本未变。

## 设置页的登记话术（2026-12-09）

- 更新设置页「可以这样对助手说」的中英文示例，明确只盘点当前项目、其他项目的 API 作为预览说明、确认后保存。展示与复制继续使用同一份翻译。
- `pnpm check`、`pnpm test:ui`（51 项）、`pnpm build`、变更文件 Prettier 校验及 `git diff --check` 通过。生产前端构建在隔离预览中验证 1280×800 中文浅色和 760×560 英文暗色无横向溢出，复制按钮写入模拟剪贴板的文字与页面一致。

### 本机重打包与安装验收（2026-12-09）

- Apple Silicon Release 重新安装至 `/Applications/DevNook.app`，继续使用 0.1.10。固定 DMG 为 5,782,661 字节，SHA-256 为 `e91196272b4bcbacb9da1fd2be0d3bd3e58c5413686ccf915839236fa7cf02e1`。通过 ad-hoc 严格签名、arm64 / macOS 12.0、镜像完整性、只读挂载、Applications 链接和包内 CLI / 隔离 Core 校验。
- 更新前复跑 Core 退出后 runner 持续运行的隔离测试。原安装包完整迁入回退位置，保留仍被 `library` 和 `cli` 的 runner 使用的旧可执行文件。仅切换旧后台 Core，新后台从安装路径启动。切换期间采样 25 次，托管服务保持原运行 ID 与 `READY`，4318、4371、8786、8787 均保持原监听进程。
- 原生安装版已打开「设置 → 高级选项」，后台已连接，登记话术显示单项目范围。重新用本机 Codex 和 Antigravity 的全局 Skill 1.0.3 入口调用安装版 CLI，两边均通过单项目只读预览并拒绝跨项目引用。登记脚本 11 项测试通过。

## 修复项目列表外层滚动（2026-12-09）

- 将读屏器用的端口说明和紧凑视图的隐藏操作标签定位在各自卡片内，避免绝对定位元素越过列表滚动容器撑高整个页面。
- 在隔离的 macOS WKWebView 中用 11 张收藏卡片复现外层多滚动 105 CSS px。修复后，在 1280×768 和 760×560 验证全部项目、收藏的卡片／紧凑／表格视图，以及设置页滚动后返回收藏。侧栏和顶部固定，滚动到底仍能看到最后一张卡片，设置页可正常滚动。
- `pnpm check`、`pnpm test:ui`（51 项）、`pnpm build`、变更样式的 Prettier 校验与 `git diff --check` 通过。
- 本机 Apple Silicon Release 重新打包并安装。应用签名、DMG 完整性和包内应用一致性校验通过。打开新版的原收藏列表并滚动到底，最后一排卡片完整可见，滚动条位于列表内。后台 Core 保持原 PID，`library` 和 `cli` 保持 `READY` 和原运行 ID，4318、4371、8786、8787 的监听进程均未切换。

## 修复 Python.app 命令行服务停止误判（2026-12-09）

- Core 对 python.org 安装在 `/Library/Frameworks` 下的解释器核对内核可执行路径、模块或脚本入口、项目归属和同 PID 的实际 TCP 监听。macOS AppKit 已登记的应用和其他应用包仍受保护。沿用现有的指纹复核、PID 确认和单 PID `SIGTERM` 流程。
- 原规则下，隔离的 Python.app 服务能被发现，但在生成停止确认前收到桌面应用保护错误。修复后通过桌面端使用的 UDS 接口完成确认，实测进程收到 `SIGTERM` 后退出并释放监听。工作区 Rust 测试 131 项通过，5 个内部夹具按配置忽略。Rust 格式检查、`git diff --check` 和 `pnpm tauri build --debug --no-bundle` 通过。
- 安装前用新版隔离 Core 核对实际 `wechat-mp-kit` 的 `127.0.0.1:8765` 可生成停止确认，同时拒绝运行中的 DevNook 桌面进程。预览操作期间监听 PID 保持原值。

### 本机重打包、Core 切换与界面验收

- Apple Silicon Release 安装至 `/Applications/DevNook.app`，沿用版本 0.1.10。固定 DMG 共 5,784,398 字节，SHA-256 为 `035f60bbebaa9a33a3c5aa33a790c4db34f5b71851d432c447683c6b4f6ec3f1`。通过 ad-hoc 严格签名、arm64 / macOS 12.0、DMG 完整性、包内应用一致性、Applications 链接和包内 Release Core 隔离回读检查。
- 仅切换旧 Core，约 1.71 秒后新版 Core 响应 v10。切换期间采样 93 次，原有 3 个托管实例和 16 个服务监听进程身份保持一致。已替换的旧打包产物移入废纸篓，仍有 runner 引用的旧安装包保留。
- 在原生服务页核对 `wechat-mp-kit` 的 PID `89097` 和 `:8765`。Core 审计确认 11:17:49 收到 GUI 停止确认并发送 `SIGTERM`，原进程已退出。11:17:58 界面另行启动已保存的托管配置，PID `27111` 就绪并接回 `:8765`。复核原有 3 个托管运行仍为 `READY` 且运行 ID 未变，其余 15 个服务监听及其进程身份保持一致。

## 当前工作区本机重打包与安装（2026-12-09）

- 将当前工作区的 Apple Silicon Release 安装到 `/Applications/DevNook.app`，版本号为 0.1.10。固定路径的 DMG 为 5,787,187 字节，SHA-256 为 `6fb557f329a6077ab15afbb20d9791fca48c62180390cc4fde2690a50f30c74e`。签名、arm64、最低 macOS 12.0、镜像完整性、包内应用一致性与隔离 Core／CLI 启动检查通过。
- 前端 52 项测试和 Core 退出后 runner 继续运行的隔离回归通过。切换期间采样 139 次，新版 Core 约 3.01 秒后响应。切换前后的 4 个托管实例保持 `READY`，运行 ID 和 11 个服务监听的进程身份一致。原生窗口显示「后台已连接」和「AI 集成」入口。
- 已替换且无引用的旧打包产物移入废纸篓。旧安装包保留在回退目录，供仍在运行的 runner 使用。

### AI 集成更新后的本机安装（2026-12-09）

- 当前工作区的 Apple Silicon Release 已安装到 `/Applications/DevNook.app`，版本为 0.1.10。固定路径的 DMG 为 5,747,714 字节，SHA-256 为 `006926394cdd38e509fbd3552a22e87a44a2216d3b9edee01a708059138bc708`。签名、镜像完整性、只读挂载、包内应用一致性和隔离 Core／CLI 启动检查通过。包内 CLI 帮助已反映 `mcp` 子命令移除。
- 前端 51 项和工作区 Rust 125 项测试通过，5 个内部夹具按配置忽略。切换只重启 Core，63 次进程身份采样通过。安装前后 4 个托管实例保持 `READY`，11 个服务监听的进程身份一致。原生窗口已连接新版 Core，并打开「AI 集成」中的「AI 助手一键登记（Agent Skill）」。
- 本轮替换且无进程引用的旧打包产物和旧安装包移入废纸篓。

## v0.1.11 双架构发行候选

- 汇总桌面工作台更新、项目快捷页面、Agent Skill、内置 CLI 和 Python.app 停止资格修复。同步 README、使用指南和官网的 CLI 与 Agent Skill 流程，并更新版本元数据。
- macOS Apple Silicon 与 Intel 候选通过 Mach-O 与 Info.plist 架构及最低版本检查、ad-hoc 严格签名校验、DMG 校验和只读挂载。两份镜像均启动隔离 Core，通过包内 CLI 登记并读回临时项目。Intel 测试运行在 Apple Silicon 上的 Rosetta 环境。
- 前端 51 项、Debug Rust 125 项、Agent Skill 11 项和站点发行状态测试 8 项通过。站点检查覆盖中英文页面和 98 处本地资源链接。移入废纸篓的缓存包括 15 个 `.DS_Store` 或 Python 字节码文件及约 2.4 GB 的 Rust Debug 增量缓存。
- 两个架构各通过 125 项 Release Rust 测试，5 个内部夹具按配置忽略。`v0.1.11` 标签对应 `aa31f22`。两个 DMG 和各自的校验文件均已公开，重新下载后逐一核对大小与 SHA-256，并登记至中英文 README 和官网清单。无进程引用的旧包和验证下载副本移入废纸篓。 [GitHub Release v0.1.11](https://github.com/Acorn2/devnook/releases/tag/v0.1.11)

## AI 补全服务入口本机验证包（2026-12-10）

- 用当前工作区构建 Apple Silicon Release，安装到 `/Applications/DevNook.app`，版本仍为 0.1.11。本机 DMG 为 5,748,918 字节，SHA-256 为 `ac89acb67afbeff55420a7b9d097f33faddfb6503dc635bfb7b763ed94aabc00`。签名、只读挂载、镜像完整性、包内应用一致性和隔离 Core／CLI 启动检查通过。
- 52 项前端测试通过，含服务补全话术的已有服务、空列表及英文场景。切换期间采样 56 次，5 个托管实例保持 `READY`，12 个服务监听的进程身份一致。旧安装包仍由 `frontend` runner 引用，保留在回退目录。
- 原生窗口已连接新版 Core，并打开 `shiyan-parents-guide` 项目服务页。页面显示「复制给 AI 补全服务」和「未安装 Skill？」入口，复制交互留给本机验收。

## 项目导入、端口排查与重启修复（2026-12-10）

- 托管重启在发送 SIGTERM 前检查依赖、执行文件、Keychain 引用和端口，区分本服务经核验的监听与其他占用。隔离测试先复现依赖退出后旧服务被停止，再验证依赖未就绪和外部占用均保留原运行 ID。正常重启覆盖本实例仍在监听预期端口的情况。
- 主窗口前台和手动刷新会同步项目资料与快捷页面。单项导入进入项目服务页，多项导入按本次选中的规范路径显示结果。全局服务页按项目读取启动建议，全局新建服务须选定项目。依赖和启动方案的选择项显示项目与服务名，重复时补充目录。
- 端口详情区分快照失败、未发现监听和停止后核实的退出结果。已关联项目可直接用默认应用打开，托管监听可进入对应服务与日志，返回保留搜索、筛选和 PID。移除项目时列出归档配置并解释重新导入的结果，新 Core 在操作锁内校验预览版本并将归档与移除一次提交。
- 桌面 53 项测试通过。Rust 工作区 127 项通过、5 个内部夹具按配置忽略。TypeScript 检查、前端构建、Rust 格式与工作区检查、Tauri Debug 构建通过。Vite 仍提示主脚本超过默认 500 kB 阈值。
- 使用隔离数据操作实际构建的前端，覆盖手动刷新、筛选后端口往返、快照失败与恢复、同名服务选取、单项与批量导入，以及归档列表变化后的重新确认。已检查中文浅色和 880 像素宽英文暗色界面，另在 macOS WKWebView 中通过模拟窗口聚焦事件核对项目和快捷页面同步。

## 升级保护、按实例停止与回滚重试（2026-12-10）

- 保持 UDS v10。新版 GUI / CLI 的重启预览、按实例正常停止及 GUI 按服务版本清单移除项目均使用有明确保护的方法。旧 Core 报未知方法时提示升级。新版 Core 拒绝仅带服务 ID 的旧本地停止请求，旧 v10 MCP 的授权范围与校验保持兼容。
- 服务列表、详情、菜单栏和 CLI 传入用户看到的运行 ID。Core 在操作锁内核对最新运行 ID，再走原有 runner 身份验证和 SIGTERM 流程。用隔离目录启动此前的 Release Core，确认新版请求被拒绝后项目可读、原服务保持 READY。另在新版 Core 上让真实 CLI 等待终端确认，第二个客户端完成重启后再输入 yes，旧确认被拒绝，新实例保持 READY。
- 取消启动后回滚失败的方案显示“重新核对并重试停止…”。预览绑定方案运行 ID，列出已停止的实例和应保留的后来运行。历史保留原失败原因。隔离进程测试覆盖取消、回滚失败、人工处理、手动重启、重试停止和最终 STOPPED。已操作实际前端构建，核对服务卡片、详情及菜单栏停止请求的运行 ID，以及重试确认后恢复编辑和启动按钮。
- Rust 工作区 129 项通过、5 个内部夹具按配置忽略，桌面 54 项通过。一次全量测试中的既有 IPv6 浏览器入口识别断言失败，单项和随后整轮重跑均通过。TypeScript 检查、前端构建、Rust 格式及工作区检查、Tauri Debug 构建通过。Vite 仍提示主脚本超过默认 500 kB 阈值。

### 2026-12-10　封版前的 README、官网与实操素材

- 中英文 README 前置下载与首次使用流程。官网首屏展示单项目导入后的启动建议，主要演示从端口 3001 进入 Meridian API 日志，再返回原搜索结果。两个语言版本均说明 v0.1.11 安装包的操作路径。
- 通过当前桌面前端的实际按钮，在隔离的演示数据上重采 9 个场景的中英文浅暗截图。使用指南补充停止未完成时的实例确认预览。四段无声短片覆盖单项目导入、确认启动与日志、托管端口排查、依赖启动，每段有中英文封面与可切换的 WebVTT 字幕。
- 本地运行 `pnpm build`、`pnpm site:build`、`pnpm site:check`。8 项发布清单测试通过，两条语言路由共检查 110 个本地链接和资源。验证了两份 README 和使用指南的本地文件引用，四段 H.264 视频均为 1600 × 1000、24 fps，字幕时间范围与片长一致。
- 在 1440 px 和 390 px 浏览器视口分别验收中英文首页、首屏图片浅暗切换、端口演示入口和播放器。四种组合均以正常速度播放完四段短片，并在端口短片中切换字幕；手机宽度复核了放大的请求行和返回结果画面。公开下载清单沿用 v0.1.11。

## v0.1.12 双架构发行候选（2026-12-10）

- Apple Silicon 和 Intel DMG 均已完成 ad-hoc 签名、镜像校验与只读挂载。镜像中的应用与构建目录一致，包内 CLI 版本为 0.1.12，隔离 Core 完成项目登记与列表回读。两个 Release GUI 均在 Apple Silicon 主机上打开原生窗口并正常退出，已有 Core 的 PID 和协议保持一致。Intel 包使用 Rosetta 验证，最低系统目标为 macOS 12.0。
- ARM Release Rust 工作区 129 项通过、5 个内部夹具按配置忽略。桌面 54 项、登记 Skill 11 项、站点发布清单 8 项测试通过。TypeScript、Rust 工作区检查、源码格式、双语网站构建及 110 个本地链接和资源检查通过。
- 源码标签所用网站清单记录本地候选的真实体积和 SHA-256。公开下载入口在上传并回读后登记。

### GitHub 公开发行核验

- v0.1.12 源码提交 `ef93fcb893736dbe58a4553d5379f063ba470522` 已推送。Intel Release 首轮的 Python.app 服务监听等待超时，同一测试二次单独复跑均通过。完整工作区在 Rosetta 下重跑后 129 项通过，5 个内部夹具按配置忽略。Intel 与 macOS 12 真机未在本轮验证。
- 从 GitHub Release 的公开 URL 下载两个 DMG 和各自的 SHA256SUMS，逐项比对字节数与 SHA-256。v0.1.11 的四个公开资产保持原校验值。中英文 README 和官网清单已切换至核验后的 v0.1.12 下载地址。

### macOS CI 的 Python.app 监听测试（2026-12-10）

- [GitHub Actions 运行 48520518221](https://github.com/Acorn2/devnook/actions/runs/48520518221) 在等待 Python.app 测试进程出现监听时超时。测试服务改用本机 TCP 套接字，省去 HTTPServer 启动时的主机名解析。子进程开始监听后报告系统分配的端口，测试再通过 Core 核对 PID 和端口，执行确认停止，并检查 SIGTERM 退出和监听释放。
- 本机 Rust 工作区运行 `cargo test --workspace --locked`，129 项通过，5 个内部夹具按配置忽略。Apple Silicon 上单独设置 `PYTHONSAFEPATH=1` 运行该用例通过，Intel Release 测试程序在 Rosetta 下运行该用例通过。Rust 格式检查通过。

## 桌面服务总览与官网端口排查演示（2026-12-12，开发版）

- 桌面默认打开服务总览，按项目展示有实际 TCP 监听的服务进程。可按托管、外部筛选，按端口、项目、服务或 PID 搜索，进入项目服务或端口详情。沿用现有 Core 快照、身份核验与操作确认，未增加控制接口。
- 中英文官网首屏使用四张隔离演示截图，新增 15 秒端口占用短片及中英文 WebVTT 字幕。终端报错为情景模拟，后续画面来自开发版前端配合演示数据。保留 v0.1.12 的四段实操短片和下载清单，未发布新版。
- `pnpm check`、`pnpm format:check`、`pnpm build`、`pnpm test:ui`（56 项）、`pnpm tauri build --debug --no-bundle` 通过。Vite 提示主脚本超过 500 kB。前端构建配合隔离 IPC 数据在 Chrome 检查 1280 × 800 与 760 × 560、中英和浅暗，走通未关联、外部筛选、搜索清除、空快照、读取失败、跳转项目服务、搜索 3001 → 进程详情 → 托管服务日志。未启动原生 GUI 连接真实 Core。
- `pnpm site:build`、`pnpm site:check` 通过，8 项发行清单测试与 120 个本地链接及资源检查通过。检查双语页面 320、390、1024、1440 像素宽度，验证主题切换、播放入口、对应字幕、关闭暂停与重新播放。ffprobe 检查 H.264、1440 × 900、15 秒。未做线上部署或用户转化测试。

## P0 工作台、快捷入口与动态背景（2026-12-12，开发版）

- 首页保留服务总览，在上方提供快速启动和最近启动。项目、已登记服务与启动方案按类型和 ID 固定，支持拖动、上下移动、图标及配色。服务和方案沿用原启动页的预览、确认与状态回读。TCP 和服务列表的读取错误分别处理。
- 主窗口右上角与设置共用动态背景偏好，默认纯净，可选初雪、雨夜、极光，支持强度、速度、不透明度。隐藏和最小化暂停，减少动态效果使用静态背景。服务状态和端口出现动效跟随真实回读。未变更 Core、协议、数据表、权限或发布配置。
- 通过 `pnpm check`、`pnpm format:check`、`pnpm test:ui`（59 项）、`pnpm build`、`pnpm tauri build --debug --no-bundle`。Vite 仍提示主脚本大于 500 kB。
- 使用构建后的前端与隔离 IPC 演示数据，在 Chrome 检查中英文、浅暗主题、1280 × 800 及 760 × 560。验证固定与重载、拖动与按钮排序、项目选服务、启动预览取消、单服务与方案确认、归档服务不触发启动、端口到日志、两类读取失败、失效入口、设置切换。模拟隐藏、最小化和恢复事件，检查画面暂停和恢复，并检查减少动态效果静帧。修复浅色渐变终点解析错误和小窗口保存按钮滚出视口后复测通过。
- 原生验证止于 Debug 构建。未连接用户真实 Core、未实际启动或停止服务、未安装或发布。尚未在真实 macOS 窗口测量长时间功耗。

## P1 键盘启动与服务依赖图（2026-12-12，开发版）

- 主窗口 ⌘K 搜索项目、服务及启动方案，现有页内搜索改用 ⌘F。支持固定与最近记录排序、方向键、回车、退格返回和 Esc。启动仍进入原确认流程。输入法组字、已打开的对话框及失效选择不会触发快捷启动。
- 顶部入口按当前服务配置显示依赖图，可选单个服务追溯上游，节点打开详情。方案图从当前入口展开，直接复用方案详情的服务数据，修复分开刷新时短暂显示不同状态的问题。未改动 Core、协议、权限、持久化或发布配置。
- 通过 `pnpm check`、`pnpm format:check`、`pnpm test:ui`（63 项）、`pnpm build`、`pnpm tauri build --debug --no-bundle`。新增搜索排序、共享依赖与范围、缺失和循环、万级链路布局测试。Vite 仍提示主脚本超过 500 kB。
- 构建后的前端在 Chrome 使用隔离 IPC 数据验证中英、浅暗、1280 × 800 与 760 × 560。覆盖组合键、输入法事件、同页重复选择、无匹配、预览取消、单服务和方案确认、活动方案、图中筛选与节点详情、启动到就绪、配置缺失与循环、读取失败与重试。回归首页固定、排序、背景和启动流程。检查了 11.8 秒本地场景录屏关键帧。
- 原生验证止于 Debug 构建，未连接真实 Core，未操作真实项目进程，未安装或发布。macOS WebView 的原生快捷键和输入法仍待真机验证。

## P2 恢复开发现场（2026-12-12，开发版）

- 主窗口可见时从成功读取的服务列表记录最近 3 组就绪托管服务，每组最多 128 个。仅保存时间与 ID、版本引用，逐项停止、空列表和读取失败不覆盖完整现场。工作台可切换现场、选择服务、检查补启依赖与复用项、在 60 秒内确认并查看恢复进度。
- v10 增加 GUI 专用 prepare_session_restore。Core 核对历史就绪记录、服务归属及版本、依赖和端口，确认及执行时防止复用变为未审阅的启动。沿用工作区一次性确认、READY 等待、运行归属和失败回滚。无永久方案、schema 变化、外部进程控制或 MCP 新能力。旧后台不支持时不降级。
- 通过 pnpm check、pnpm format:check、pnpm test:ui（67 项）、pnpm build、pnpm check:rust、pnpm test:cli（7 项）、pnpm tauri build --debug --no-bundle 及改动 Rust 文件的 rustfmt 检查。cargo test -p devnook-core -- --test-threads=2 通过 122 项，5 个内部测试夹具按设计忽略。Vite 提示主脚本超过 500 kB。
- 临时数据库和隔离进程验证了只补启缺失实例、依赖展开、重复确认拒绝、配置变更、端口冲突、复用目标退出和失败回滚。构建后的前端在 Chrome 使用隔离 IPC 数据检查中英文、浅暗主题、1280 × 800 和 760 × 560、现场切换、关闭与重载、过期、离线、归档、读取重试、存储失败和进度。回归 P0 与 P1 主流程，检查本地 11.9 秒演示的关键帧。
- 原生端完成 Debug 构建，未用日常数据库或真实用户服务验收，未实测整机重启，未安装或发布。

## macOS 桌面配色与排版（2026-12-12，开发版）

- 主窗口顶栏统一显示当前页面标题和全局操作，服务列表、启动方案在顶栏切换。工作台分开呈现快捷入口与监听进程，列表按项目分组并对齐实际监听、来源、PID，右下角保留快照时间和刷新。同步调整项目列表、服务详情、日志与设置页，启动、确认、进程归属和持久化规则保持原样。
- 更新浅暗语义色、字号、圆角和间距。WebKit 对每种主题各抽查 14 组前景与底色，最低比值为浅色 4.80∶1、暗色 5.48∶1。覆盖普通文字、导航选中项、主按钮、代码和状态色，未覆盖所有透明背景与动态帧。
- 通过 pnpm check、pnpm format:check、pnpm test:ui（67 项）、pnpm build、pnpm tauri build --debug --no-bundle 和 git diff --check。Vite 提示主脚本压缩后超过 500 kB。
- 使用隔离演示数据在 Chrome 与 WebKit 渲染中英文、浅暗主题、1280 × 800 与 760 × 560。WebKit 检查中文暗色与英文浅色的七个主导航页面，宽度为 760、820、960、1000、1024、1160、1280、1440，复查未发现所测容器横向溢出。菜单栏面板内容宽度 340px、服务行高 22px。
- 实测工作台筛选和清空、⌘F、⌘K、端口详情、项目返回、服务与方案切换、语言与主题即时切换。回归快捷入口、动态背景、减少动态效果、启动确认、依赖图、恢复现场及异常状态。原生端完成 Debug 构建，未用真实项目或运行中的用户服务验收，未安装、打包或发布。

## macOS 桌面交互反馈（2026-12-12，开发版）

- 隔离数据复现了启动阻断时显示成功对勾、首次读取服务时过早显示数量为零。新增左下角单服务状态提示，使用操作返回值和既有服务快照，按项目、服务、运行 ID 核对。替换实例后清除，读取失败时不沿用已有成功态。点击提示仅打开详情。通用消息改用信息图标。
- 主窗口增加页面、弹窗、按压、悬停和读取反馈。区分首次读取、无结果和读取失败，补充预览准备、确认过期、提交中、日志暂停和重试说明。未新增轮询、业务存储或 Core 接口。
- pnpm check、pnpm format:check、pnpm test:ui（69 项，新增两项运行实例与读取失败回归）、pnpm build、pnpm tauri build --debug --no-bundle 及 git diff --check 通过。Vite 仍提示主脚本超过 500 kB。
- Chrome 和 WebKit 采用隔离 IPC 数据，实测启动确认、运行中未就绪、切回工作台、就绪后查看日志、停止、阻断、崩溃、读取失败与恢复、实例替换、悬停及自动收起、英文窄窗和减少动态效果。另验证确认超时、连续回车、日志暂停与恢复、方案读取失败。回归快捷入口、动态背景、启动器、依赖图和现场恢复，复查七个主导航页面的八档宽度和菜单栏行高。
- 核对了 16 秒桌面前端演示的关键帧。原生端完成 Debug 构建，未使用日常数据库与真实服务操作，未安装或发布。

## macOS 工作台快捷入口分组（2026-12-12，开发版）

- 在「管理快捷入口」中按任务新建、重命名和移除分组，左右两栏独立滚动。每组分别保存入口、顺序、配色和图标。工作台与 ⌘K 共享当前分组，最近启动和监听范围保持全局。切组不会触发启停或配置保存。
- 本机偏好 `devnook.shortcutGroups.v1` 首次缺省时读取原 `devnook.shortcuts`，保留旧值。显式清空的入口列表与自动推荐分开处理。写入失败时保留窗口内选择并提示，不改 Core、服务配置或数据库。
- pnpm format:check、pnpm check、pnpm test:ui（72 项）、pnpm build、pnpm tauri build --debug --no-bundle 与 git diff --check 通过。Vite 仍提示主脚本超过 500 kB。
- 在 Chrome 和 WebKit 中使用隔离 IPC 数据验证建组、重命名、空白与重名拦截、取消与确认移除、外观预览、排序、重载、⌘K 跨组搜索和启动预览、存储写入失败。英文浅色工作台检查 760 至 1440px 的 10 档宽度，所测工具栏和页面未出现横向溢出。查看中文浅暗与英文小窗截图，复查 11 个入口时的拖动排序、翻页、末项外观滚动和服务读取失败后恢复。
- 回归既有快捷入口、动态背景、启动器、依赖图与现场恢复，核对 17 秒桌面前端演示的关键帧。原生端完成 Debug 构建，未在已安装应用中验收，未连接日常数据库、启停真实服务或发布。

## macOS 服务详情与运行日志（2026-12-12，开发版）

- 全局托管详情突出服务名与状态，项目名作为归属提示。内存和 CPU 耗时放在「运行详情」旁，实际监听与浏览器入口沿用既有证据。放大日志时隐藏服务列表和启停操作，保留运行记录、筛选和暂停状态，⌘F 搜索日志，Esc 返回。
- 日志按时间、输出流与正文排版，增加 stdout 筛选、流计数及工具栏复制入口。启动方案失败日志共用同一面板。长行换行，无法拆分的行保留原文。没有改变 Core 读取、脱敏、日志上限或启停流程。
- 隔离验证发现并修复 WebKit 点击下拉框后 Esc 误收起日志、窗口缩放引起跟随中断，以及 760px 和 820px 英文窗口日志与底部文字重叠。共享 Select 打开时显式聚焦触发按钮。复测两种浏览器在 560px 高的 8 档宽度下日志与底部文字均有间隔。
- Chrome 和 WebKit 使用模拟 IPC 与剪贴板验证中英文、浅暗主题、760 至 1680px 的 10 档窗口宽度、搜索与四种筛选、复制结果、暂停、历史记录、取消清理确认、读取失败与恢复、500 行滚动、长行、启动方案失败日志及弹窗键盘优先级。回归启停确认、异常状态、启动器和服务依赖图。核对了 21.44 秒本地前端演示关键帧。
- pnpm format:check、pnpm check、pnpm test:ui（74 项）、pnpm build、pnpm tauri build --debug --no-bundle 与 git diff --check 通过。Vite 仍提示主脚本超过 500 kB。原生端只完成 Debug 构建，未替换已安装的应用，未用日常数据库、真实服务或系统剪贴板验收。

## macOS 项目列表与端口排查（2026-12-12，开发版）

- 项目列表保留清晰的服务入口，副标题按需显示分类或实际配置数。项目页 TCP 总数与端口管理统一按 PID 和端口合并，侧栏仍仅统计已关联项目的服务监听。绿色端口可带入项目、服务类型与精确端口，多个匹配进程由用户选择。逐级返回保留筛选和项目滚动位置。
- 端口列表压缩为两行，窄窗允许换行。进程详情优先展示服务与日志入口、实际地址、命令和工作目录。地址可复制，IPv6 主机加方括号。筛选排除所选进程后收起详情。沿用 Core 身份核验与启停确认。
- 在 Chrome 和 WebKit 中以隔离 IPC 和模拟剪贴板验证三种视图、收藏范围、多选禁用、同端口多进程、双栈与多地址、精确搜索、快照失败与恢复、进程消失、长命令展开、复制成功与失败、延迟响应、服务日志往返和取消启动预览。检查中英文、浅暗主题及 760 至 1680px 的 11 档宽度。修复 760px 英文卡片同时有页面入口时默认应用按钮被挤到 7px 的问题，重测未见横向溢出。
- WebKit 回归工作台、侧栏各页、快捷启动和菜单栏布局。核对 25.08 秒本地演示关键帧。pnpm format:check、pnpm check、pnpm test:ui（77 项）、pnpm build、pnpm tauri build --debug --no-bundle 与 git diff --check 通过。Vite 仍提示主脚本超过 500 kB。原生端完成 Debug 构建，未替换已安装应用，未连接日常数据库、操作真实服务或使用系统剪贴板。

## macOS 设置、扫描预览与项目弹窗（2026-12-12，开发版）

- 设置区分即时生效的界面偏好与需保存的开发设置。主题和背景提供静态预览，修改开发设置后显示撤销和保存。修复窄窗缩放后操作栏移出视野、背景滑块溢出及保存提示遮挡「关于」说明的问题。
- 扫描完成后折叠目录选项。⌘F 搜索候选，可展开组件、找回筛选隐藏的勾选项，读取进度失败可重试。提交导入时收起目录设置，失败保留勾选。项目编辑与移除确认固定底部操作，添加页面自动定位输入框。保留原有扫描、导入和服务启动边界。
- Chrome 与 WebKit 使用模拟 IPC 验证中文暗色、英文浅色及切换，检查 760 至 1440px 的 8 档宽度。覆盖设置校验、撤销与保存重试，空目录输入、深度补扫参数、22 项候选、警告、取消、空结果、读取与导入失败重试、手动登记失败、项目编辑重试、移除取消。WebKit 回归侧栏各页、快捷启动和菜单栏布局。核对 16.12 秒前端演示关键帧。
- pnpm format:check、pnpm check、pnpm test:ui（77 项）、pnpm build、pnpm tauri build --debug --no-bundle 和 git diff --check 通过。Vite 仍提示主脚本超过 500 kB。原生端完成 Debug 构建，未替换已安装应用，未连接日常数据库、扫描实际目录或启停真实服务。

## macOS 首次导入、空状态与微交互（2026-12-12，开发版）

- 空库工作台根据当前快照显示首次扫描入口或外部服务列表。保留固定入口、自定义分组和恢复记录，首次连接期间显示加载状态，失败时提供重连。项目库、服务页和 ⌘K 复用同一扫描弹窗，预览导入和启动确认边界不变。
- 收藏、筛选无结果、无监听、没有服务配置和可启动服务折叠时分别给出对应提示或操作。首次导入插图在进入、悬停和键盘聚焦时短暂响应，减少动态效果时静止。
- Chrome 与 WebKit 使用隔离的模拟 IPC 检查中文暗色和英文浅色，在 760 至 1680px 的 9 档宽度检查首屏、快捷面板、端口与服务空状态。验证首次扫描到导入后展示启动建议、⌘K 回车、动态出现的外部监听、延迟连接、断线重连、读取失败重试、历史恢复入口保留、无收藏、搜索清除、展开可启动服务和减少动态效果。回归取消启动预览、慢响应、复制失败和进程消失。核对 17.2 秒前端演示关键帧。
- 新增两项工作台状态测试。pnpm format:check、pnpm check、pnpm test:ui（79 项）、pnpm build、pnpm tauri build --debug --no-bundle、git diff --check 和 git diff --cached --check 通过。Vite 仍提示主脚本超过 500 kB。原生端完成 Debug 构建，未替换已安装应用，未读写真实项目库、扫描真实目录或启停服务。

## macOS 服务运行反馈（2026-12-12，开发版）

- 工作台快捷卡片和服务列表使用短状态，详情与侧栏保留完整文字。启动和停止期间显示旋转图标，就绪后短暂显示勾选动效，减少动态效果时使用静态图标。阻断和失败的提示色与状态一致。
- 服务详情增加「最近运行」，按记录展示检查进度、首次就绪时间、停止请求或退出码。区分首次等待和就绪后再次未通过检查，合并重复提示，保留其他错误。实际监听仍独立读取。高度不超过 680px 时，命令与目录收进「运行详情」。
- Chrome 和 WebKit 使用隔离模拟 IPC，在中文暗色和英文浅色下检查 760 至 1680px 的 9 档宽度。验证启停与确认、已就绪但无监听、就绪后检查失败、其他报错保留、服务列表断线与恢复、退出码 0、矮窗口展开详情和减少动态效果。回归启动被阻断、运行失败、侧栏提示暂停与关闭。检查 15.84 秒操作演示关键帧。
- 新增两项运行状态测试。pnpm format:check、pnpm check、pnpm test:ui（81 项）、pnpm build、pnpm tauri build --debug --no-bundle、git diff --check 和 git diff --cached --check 通过。Vite 仍提示主脚本超过 500 kB。仅构建 Debug 应用，未替换已安装版本，未连接真实 Core、读写真实项目库或启停真实服务。

## macOS 菜单栏快捷面板 P0 / P1（2026-12-12，开发版）

- 面板宽 396，按内容测量并在原生层限高 204–600，同时服从屏幕工作区。服务行高 28px，状态图标与主窗口一致，端口与操作列对齐。底部固定单行，更多菜单提供快捷键说明与退出。
- 覆盖全部已登记项目的服务配置，默认优先展示有异常的项目和活动服务，混合项目的停用配置单列。支持五种筛选、项目折叠、输入搜索、方向键选择、回车查看详情、⌘ Enter 打开原确认和 ⌘C 复制监听地址。搜索自动展开，清空恢复折叠。保留原有身份校验和正常停止边界。
- 先用测试复现未收藏项目的停用配置无法检索、运行项目排在停用收藏之后，再验证筛选与计数一致、混合项目优先级和刷新位置。pnpm format:check、pnpm check、pnpm test:ui（83 项，含 15 项菜单栏测试）、pnpm build、cargo test -p devnook-desktop tray::（4 项）、pnpm check:rust 和 pnpm tauri build --debug --no-bundle 通过。Vite 仍提示主脚本超过 500 kB。
- 隔离模拟 IPC 下，WebKit 和 Chrome 在 396、356、310 三档宽度核对中英文、浅暗主题和五种筛选。396×600 混合样例首屏完整显示 10 行服务。检查折叠与恢复、全量搜索、启停请求参数、端口复制与选中文字优先、缺失监听、失效条目、断线重连、隐藏暂停和减少动态效果。核对 16.76 秒演示关键帧，更新中英文 README 及演示截图。pnpm site:build、pnpm site:check、git diff --check 和 git diff --cached --check 通过。
- 在 macOS Debug 原生窗口中复现中文输入法提交拼音时误进详情，以及搜索后重新打开偶发锁定在 209 / 227 高度。补充 WebKit 输入法末次按键与长按保护，将键盘焦点框扩展至整行。隐藏时清空本次状态，加载期间保留窗口尺寸，等待读取结果再测量。
- 独立应用标识和隔离 Core 下创建 4 个临时项目、8 个服务配置。从真实菜单栏图标打开，核对面板中心与图标中心对齐。连续 5 轮通过「拼音输入 → 回车提交 sand → ↓ 选中未收藏项目的 Sandbox → ⌘ Enter 进入主窗口启动确认 → Esc 取消」，每轮面板均为 396×430，服务运行记录始终为零。另验 ⌘F、Esc 清空与收起。测试 GUI 和 Core 均正常退出，已清理临时验收应用。
- 修复后重跑 pnpm format:check、pnpm check、pnpm test:ui（83 项）、pnpm tauri build --debug --no-bundle（含前端构建）、WebKit 与 Chrome 前述矩阵及延迟读取、组字和长按回归，均通过。原生实测限单屏，未替换已安装应用、读写日常项目库、启停真实服务或覆盖系统剪贴板。

### 2026-12-12 · 快捷面板搜索与列表定位

- 在 WebKit 和 Chrome 复现展开「其他已配置服务」后新行全部在屏外、搜索 3002 显示 :3001 +1，以及清空搜索丢失筛选和滚动位置。修复后，396×600 混合样例默认首屏仍有 10 条完整服务，展开后新增的 4 条全部可见，清空搜索回到之前的 291px 滚动位置。搜索期间主动更换的筛选保留。
- 搜索高亮名称和实际端口，显示可操作结果数，支持带显式端口的 localhost、127.0.0.1 和 [::1] 地址。搜索不会访问地址或赋予网页入口。只需启动的行可用闲置按钮空间显示长名称。退格可从选中行返回编辑，复制反馈不改变端口宽度。
- pnpm format:check、pnpm check、pnpm test:ui（85 项，含 17 项菜单栏测试）、pnpm build、pnpm tauri build --debug --no-bundle 通过。Vite 仍提示主脚本超过 500 kB。WebKit 和 Chrome 模拟 IPC 通过中英、浅暗、396 / 356 / 310 宽度、五种筛选、失效与断线、组字、延迟加载和减少动态效果回归。另各跑 3 轮选中结果、退格、Esc 恢复位置和主窗口启动确认请求。
- 隔离 macOS Debug 窗口实测 396×430，展开其他服务、拼音提交 sand、方向键选中 Sandbox、退格返回搜索框并显示 san。两次组合操作在 Esc 后未找到面板，单独搜索后 Esc 时面板仍在。期间观察到脚本外输入，停止原生交互，未能确认组合操作的原生返回行为，也未复测原生启动确认。测试 GUI 和 Core 已退出，临时验收应用已清理，8 条隔离服务均无运行记录。

### 2026-12-12 · 菜单栏快捷面板宽度

- 将原生窗口默认宽度和前端最大宽度从 396 pt 调整为 360 pt，复用已有紧凑布局。保留 204–600 pt 内容测高、同次展开高度锁定和屏幕工作区限界。
- cargo test -p devnook-desktop tray::（4 项）、pnpm test:ui（85 项）及改动源码的 Prettier、rustfmt 检查通过。原生尺寸测试覆盖 1× 和 2× 显示比例及小工作区。WebKit 模拟 IPC 检查短列表的实测高度、长列表展开、端口搜索与 Esc 清空，确认同次展开没有额外调整高度。
- pnpm tauri build --debug --no-bundle 通过，Vite 仍提示主脚本超过 500 kB。WebKit 和 Chrome 模拟 IPC 在 360 和 310 宽度下核对中英文、浅暗主题和五种筛选。360×600 混合样例首屏可完整显示 10 行，行高 28px，端口对齐，筛选与操作区无横向溢出。未启动或替换已安装应用。

## macOS 工作台可靠性与快捷操作 P0-1 至 P0-5（2026-12-12，开发版）

- 主窗口定时刷新复用正在执行的读取。业务变更会丢弃旧响应并补读。监听与服务列表可独立失败，两者同时失败时补做只读后台检查，区分部分不可用、后台断开与协议不兼容，保留重试入口。
- 工作台按项目展示托管运行、无监听任务、异常和外部监听。服务名进入详情，实际端口进入进程页。支持查看日志、启动或重启预览和按实例正常停止。重启在读取详情及取得 Core 预览时分别核对实例。工作台不提供外部停止和强停。
- 工作台、菜单栏与 ⌘K 共用服务匹配规则，支持搜索工作目录、PID 和实际端口。本地 URL 仅匹配端口。⌘K 可以定位外部监听并打开已登记的项目页面。侧栏可切换运行动态。启动方案、恢复现场按实际实例显示就绪进度与等待项。
- pnpm format:check、pnpm check、pnpm test:ui（92 项）和 pnpm tauri build --debug --no-bundle 通过。Vite 仍提示主脚本超过 500 kB。新增测试覆盖慢读取合并、连续变更失效、连接健康、无端口服务、跨入口检索、方案归属和重启预览。
- 在编译后的桌面前端上使用 WebKit 与 Chrome 隔离模拟 Tauri IPC，验证 3 秒定时刷新下 3.55 秒的首个请求正常显示，单项失败、断线、协议不兼容与恢复，端口与页面搜索、日志展开、正常停止、连续操作切换、重启前两次实例变化拦截及方案跨页进度。检查 1280×800 中文浅色、760×560 英文暗色与 360 pt 菜单栏，短面板实测 262 pt，长列表限高 600 pt。WebKit 复查运行状态切换和减少动态效果，Chrome 复查现场恢复、预览超时、冲突和回滚提示。
- 本轮未修改 Core 协议或存储，未启动真实服务、连接真实数据库或安装发行包。仍需真实 macOS 应用与 Core 联调。系统全局快捷键留在后续阶段。

## macOS 全局快速启动 P0-6（2026-12-12，开发版）

- 默认 ⌃⌘K。设置的界面偏好可切换到 ⌥⇧空格、⌃⇧D 或停用。主窗口内保留 ⌘K。仅桌面 GUI 在运行期间注册。新组合不可用时保留原组合，提供重试。偏好只保存在主 WebView，不触发开发设置保存。
- Rust 桌面层接入 tauri-plugin-global-shortcut 2.4.1，仅接收主窗口的固定枚举。按下时显示主窗口并定向通知，松开不触发。复用现有快速启动，重复唤起不清空搜索，取消时还原隐藏或最小化状态。确认框和不可用状态下不排队。未改动 Core 协议、数据库、服务控制流程或 WebView 插件权限。
- pnpm check、pnpm format:check、pnpm test:ui（95 项）、rustfmt --check、cargo check --workspace --locked、cargo test --locked -p devnook-desktop（8 项）、pnpm tauri build --debug --no-bundle 通过。Vite 保留主脚本体积超过 500 kB 的提示。
- WebKit、Chrome 使用模拟 IPC 验证焦点、重复唤起、Esc、确认框保护、断线、偏好保存与重开、换键冲突、重试、停用和 ⌘K 回退。查看 1280×800 中文浅色、760×560 英文暗色截图。
- 隔离的 macOS Tauri 测试程序使用真实原生快捷键模块、窗口代码与打包前端，业务接口返回隔离数据。实际注册默认组合，向测试程序内部发送 Carbon 松开和按下事件。验证松开无动作，隐藏及最小化均可唤起并聚焦搜索，关闭后恢复原状，两次换键及停用成功。未向其他应用发送按键，未验证实体键盘跨应用及全屏空间切换，未连接真实服务或替换已安装版本。

## AI 项目接入 2.0 P0（2026-12-12，开发版）

- 仓库内 devnook-register 升至 2.0.0。首次接入、补漏和按 ID 修复共用“核对项目 → 预览差异 → 确认保存 → 回读”流程。补充 Node 工作区、Python、Java、Go、Rust、常驻 Worker、外部依赖和页面判断依据。桌面中英文服务补漏与故障提示同步使用新参数。
- 本地 CLI 的 project inspect 可在导入前复用静态扫描与启动建议。registration preview 在 Core 匹配目录、命令和参数，已有 ID 允许局部修改。保留省略项和既有密钥引用，环境差异只列键名。重复入口、跨项目引用、依赖环、运行中改写等在写前检查。
- registration apply 使用 180 秒一次性预览编号，写锁内重新计算差异并核对状态摘要。未变化的配置跳过保存。按依赖顺序逐项提交，失败返回已完成、失败步骤和剩余项。没有新增数据库字段、MCP 权限或启停路径。旧脚本的 --plan 与 --apply 同传方式不再适用。
- pnpm build:cli、pnpm check、pnpm check:rust、pnpm test:ui（95 项）、node --test skills/devnook-register/scripts/apply-registration.test.mjs（10 项，无跳过）、改动文件的 rustfmt 与 Prettier 检查通过。校验 Skill 内部链接及 JSON 示例，并用示例在隔离 Core 登记 2 个服务、1 个启动方案和 2 个页面，再检查 ID 更新差异。
- 权限回归初测发现旧 MCP 只读请求报“需要授权”，已对新增的 CLI 方法显式拒绝并专项复测通过。一次默认并发 pnpm test 中 session_restore_failure_rolls_back_new_runs_only 等待状态超时。该用例单独重跑通过，RUST_TEST_THREADS=4 pnpm test 全量通过（142 项，5 个内部夹具标记为 ignored）。未调整该测试或超时阈值。
- pnpm tauri build --debug --no-bundle 通过，Vite 仍提示主 JS 大于 500 kB。使用桌面二进制启动隔离 Core，实测桌面内置 CLI 预览后由独立 CLI 保存，再反向预览与保存，ID 和版本保持不变，无启动记录。仅使用测试目录和夹具，未安装或发布应用，未改用户已安装的 Skill，未验证真实 AI 客户端的自主判断。

## AI 项目接入 2.0 P1（2026-12-12，开发版）

- 「AI 集成」和扫描弹窗共用本机检查、内置安装、确认更新与四类场景指令。devnook-register 2.1.0 明确区分桌面审阅和终端写入。应用只安装内置的四个运行文件，不下载或执行项目代码。普通更新在客户端目录的 devnook-backups 保留旧目录。链接只检测，更新由源目录管理。
- GUI 专用的 registration_inbox、registration_review、registration_confirm 和 registration_dismiss 复用 v10 的内存登记计划。摘要不含 CLI plan_id，展开后取得独立审阅凭据。CLI 与桌面操作共享 180 秒有效期、写锁、版本核对与单次消费。界面支持字段差异、关联服务名、密钥名提醒、失效阻断、部分成功回执与保存后刷新。未新增数据库字段或 MCP 权限。
- pnpm check、pnpm build、pnpm check:rust、pnpm build:cli、pnpm test:ui（98 项）、RUST_TEST_THREADS=4 pnpm test（146 项通过，5 个内部夹具 ignored）、Skill 的 node --test（10 项）和 pnpm tauri build --debug --no-bundle 通过。Vite 仍提示主脚本超过 500 kB。
- 临时目录测试覆盖三种安装位置、备份、链接、较新版本、未知内容、并发变更，以及预览过期、交叉凭据、丢弃和重复提交。WebKit 和 Chrome 模拟桌面 IPC，检查 1280×800 中文浅色、760×560 英文暗色及窄窗口扫描弹窗的实际画面。操作安装、更新、切换场景、复制、审阅、确认、丢弃，检查过期、旧后台和部分成功状态。
- 另外用调试桌面二进制启动隔离 Core，实际运行 Skill 脚本及内置 CLI，通过测试桥将 WebKit 审阅页接入真实 UDS。验证自动收到预览、只读展开、保存并保留原环境、拒绝重放、无变更不保存、丢弃和另一客户端先修改时阻断。无真实项目写入，未调用用户目录的安装操作。未测试真实助手自动识别或已安装发行包。当前机器的 Codex 和通用 Skill 链接直接指向仓库，源文件更新会通过链接可见。

## 后台任务 P0（2026-12-12，开发版）

- 新增主窗口「后台任务」。进入页面、恢复显示和手动刷新时读取用户与第三方 launchd 配置、当前用户 Cron 和当前会话的 launchctl 列表。按需检查，未增加数据库、UDS 协议、MCP 权限、任务控制或常驻组件。
- Core 解析多种触发条件与常用周期，按本地日历估算时间。以静态路径匹配项目，标出失效路径、配置问题和异常退出。WebView 只接收命令摘要。系统守护任务和 Cron 只展示配置，来源读取失败与没有任务分别显示。Finder 定位仅接受固定目录中的普通 plist 文件。
- pnpm check、pnpm format:check、pnpm build、pnpm check:rust、改动 Rust 文件的 rustfmt --check、pnpm tauri build --debug --no-bundle 通过。Vite 仍提示主 JS 超过 500 kB。pnpm test:ui 通过 101 项，RUST_TEST_THREADS=4 pnpm test 通过 155 项，5 个内部夹具按原设置跳过。
- 9 项新增 Core 测试使用隔离目录及模拟诊断输出，覆盖 XML、二进制、嵌套与大小上限、符号链接、日历与 Cron、静态 Shell 包装、脱敏、项目归属、异常、部分结果和输出结构。新增 3 项前端测试覆盖筛选、搜索、双语周期与状态。
- WebKit 与 Chrome 使用构建后的前端和模拟 IPC 验证按需读取、隐藏与恢复、⌘F、筛选、项目跳转、Cron 指令复制、定位失败、部分读取、失败重试、空态和窄窗详情关闭。查看 1280 × 800 中文浅暗、760 × 560 英文暗色与长路径弹窗。未读取真实任务或实际调用 Finder 定位，未安装、发布或替换用户应用。

### 后台任务本机安装与实测（2026-12-12）

- 用当前工作区执行 `pnpm tauri build --no-bundle`，在 `target/local-install` 单独打包 Apple Silicon Release，版本号沿用 0.1.12。产物 `target/local-install/release/bundle/dmg/DevNook_0.1.12_aarch64.dmg` 为 6,154,881 字节，SHA-256 为 `7d8b3bb1f0bdf2609fce35c68a97541b1c354cd326233fbc054fd786e546276f`。本机 ad-hoc 签名，未公证。公开版同名 DMG 与 SHA256SUMS 独立保留，复核通过。
- 严格签名、arm64、版本、镜像校验、只读挂载内容及隔离 Core v10 握手和内置 CLI 回读通过。镜像首次卸载提示资源忙，核对进程后正常重试成功。旧 GUI 正常退出，将 /Applications/DevNook.app 从 0.1.11 原子替换为本机包并核对内容。旧 Core 和 runner 保持运行，安装前后及实测结束时 9 个 READY 实例的运行身份和监听绑定一致。保留仍被使用的旧安装副本，未使用的上一版本机打包产物已移入废纸篓。
- 实测主窗口连接成功。按固定目录独立只读清点，26 个普通 plist 与界面一致，另有 2 个符号链接被跳过，当前用户无 crontab。定时 5、常驻 10、加载时 15、其他 10，触发类型可重叠。「需关注」包含 4 个空字典和 1 个上次收到信号 15、当前仍在运行的任务。现有提示没有解释跳过符号链接的原因，空字典统一显示为配置格式异常。
- 实测 ⌘F 搜索、刷新保留查询、清空、筛选、查看下一次日历估算、跳转关联项目、返回重读，以及 Finder 选中相应 plist。已查看原生窗口实际渲染。未修改真实任务或启停服务，未对真实 Cron 条目进行验证。

### 动态背景 2.0 P0（2026-12-12）

- 主窗口共享一个固定的 Canvas，初雪、雨夜和极光从侧栏、工具栏延伸至各内容页底部。滚动、切页共用同一画布。主题变量控制前景透光度，设置页底部说明增加衬底。保留纯净默认值、现有本机偏好、独立菜单栏窗口和原生标题栏。
- 静态景物及两层极光光带按需缓存，主画布上限 240 万像素，动画绘制限制在每秒 24 帧以内。缩略图只画静帧。减少动态效果时停止动画，减少透明度或增强对比度时使用不透明面板。
- `pnpm check`、`pnpm test:ui`（103 项）、`pnpm format:check`、`pnpm build` 和 `pnpm tauri build --debug --no-bundle` 通过。Vite 仍提示主 JS 分块超过 500 kB。
- 隔离 IPC 演示数据下用 WebKit 和 Chrome 验证 119 个项目的三种视图、滚动和切页、窄窗、切换主题、调节并保存参数、静态预览、减少动态效果、增强对比度及模拟窗口隐藏和恢复。对比两帧，侧栏、工具栏、卡片和底部都有动态变化。WebKit 复查工作台、服务、端口、后台任务、AI 集成和设置的截图。1280 × 800 下背景由 (208, 54) 起的 1072 × 746 扩至整个视口，三个场景各在 1.5 秒内绘制 30 帧，纯净模式项目页与改动前截图逐字节一致。模拟 2 倍像素密度时，2560 × 1440 视口的主画布为 2065 × 1161 像素。
- 本轮只构建 Debug 可执行文件，未替换本机安装版。未进行 macOS 原生窗口实测、系统减少透明度开关实测或长期功耗测量。

### 动态背景 2.0 P1（2026-12-12）

- 初雪使用分层漂移、近景虚焦和远景细粒，雨丝按距离改变长度与速度。极光在低分辨率缓冲区逐帧绘制两条独立变化的光带。雨夜窗灯分布于整条天际线，远处闪电单独选择，旧偏好默认关闭。动态场景切换时淡出上一帧，保持单一绘制循环。减少动态效果时不播放过渡、闪电或背景动画。
- 复用 objc2-foundation 的 NSProcessInfo。动画可见时从 GUI 读取低电量模式或高热压力提示，运行期间每 30 秒复查。WebView 持续掉帧也可触发降档，恢复平稳后再升档。降档将绘制上限从 24 FPS 调到 12 FPS，保留约 60% 的粒子，省去光晕绘制。偏好保存在本机，未改变 Core 和数据库。
- `pnpm check`、`pnpm test:ui`（105 项）、`pnpm format:check`、`cargo check --workspace`、桌面 Rust 格式检查、`pnpm build`、`pnpm tauri build --debug --no-bundle` 通过。Vite 仍提示主 JS 分块超过 500 kB。
- WebKit 和 Chrome 使用隔离 IPC 数据验证中英文、浅暗色、119 个项目三种视图、连续切换、开关与偏好回读、隐藏恢复、减少动态效果和增强对比度。1280 × 800、雨夜强度 60% 下，2.1 秒内正常绘制均为 42 次，模拟原生节能提示后分别为 23 和 22 次，每帧雨丝从 362 条降为 218 条。模拟原生读取失败时均回到 42 次。检查 WebKit 渲染的 14.4 秒预览过渡和闪电关键帧，300 帧视频解码通过。
- 未替换本机已安装应用，未在实际高温或低电量设备测量功耗。绘制次数仅说明模拟条件下的绘制工作量。

### 动态背景 2.0 本机安装（2026-12-12）

- 当前工作区通过 `pnpm tauri build --no-bundle` 构建 Apple Silicon Release，沿用 0.1.12，在 `target/local-install` 单独打包并使用本机 ad-hoc 签名，未公证、未发布。DMG 为 6,158,748 字节，SHA-256 为 `b381c4581d1d34d79b34547513ea429db54ad97378a712785112b4bb1e79c6f6`。签名、架构、镜像校验、只读挂载内容、隔离 Core v10 握手与内置 CLI 回读通过。原公开包校验通过。
- 正常退出旧 GUI，原子替换 `/Applications/DevNook.app` 并与构建包比对一致。新版主窗口已打开，原生窗口两帧截图可见浅色极光、侧栏和工作台背景连续变化。安装前后 9 个 READY 实例及监听绑定一致，Core 未重启。未更改背景偏好或系统电源设置，未测实际功耗。已将本次替换且确认无占用的本机旧包与旧安装副本移入废纸篓。

### 动态背景 3.0 P0 · 雨夜（2026-12-12）

- 主窗口雨夜采用 WebGL 2 离屏渲染，叠加本地生成的城市底图、水珠滑落与合并、薄水痕、灯光折射、远处车灯及可选云层闪电。默认关闭闪电。缩略图保留静态 2D 预览。极光和初雪沿用原实现。
- `pnpm check`、`pnpm format:check`、`pnpm test:ui`（108 项）、`pnpm build`、`pnpm tauri build --debug --no-bundle` 通过。构建产物包含城市底图。Vite 主 JS 分块仍超过 500 kB。
- 隔离 IPC 下在 WebKit 和 Chrome 核对着色器编译、实际绘制、闪电、切换与隐藏恢复、减少动态效果、浅暗色和 119 个项目的三种视图。1280 × 800 下模拟节能提示后，雨夜离屏缓冲区降至 960 × 600。模拟 WebGL 不可用、运行中丢失上下文以及底图加载失败，分别确认 2D 雨丝、重新选择后恢复 WebGL 和程序化天际线。检查 208 帧 WebKit 演示视频关键帧及完整解码。
- 未替换已安装应用，未测原生 WKWebView 的实际功耗。城市为静态底图，车灯与光影叠加动画，未模拟完整交通。

### 动态背景 3.0 · 浅色初雪与暗色雨夜（2026-12-12）

- 新版只保留动态背景总开关，浅色自动使用初雪，暗色自动使用雨夜。移除极光入口和绘制代码。顶栏日月按钮直接切换主题，调色板与设置页共用背景控件。两套参数独立保存在本机。旧偏好只读兼容，首次修改时写入新键。旧纯净保持关闭，旧极光按当前主题显示。
- 初雪使用本机雪山晨景、山谷薄雾与分层飘雪。初雪、雨夜共用 WebGL 2 初始化、像素预算与画布合成。系统减少动态效果时直接切换静帧并禁用速度和闪电控件。
- `pnpm check`、`pnpm test:ui`（110 项）、`pnpm format:check`、`pnpm build`、`pnpm tauri build --debug --no-bundle` 通过。两张本地底图与前端构建输出逐字节一致，Vite 仍有主 JS 分块超过 500 kB 的提示。
- WebKit 与 Chrome 隔离 IPC 验证旧极光和纯净偏好、三处主题切换、分场景调节和重载回读、关闭后切换主题、减少动态效果、窗口隐藏恢复、节能降档、WebGL 上下文丢失、无 WebGL 和底图加载失败。检查中英文、窄窗口和 119 项目卡片视图。模拟节能后，1280 × 800 窗口的初雪渲染缓冲区为 960 × 600，雪花数由 918 降至 505。复查 276 帧主题切换演示的关键帧与完整解码。未替换本机安装版，未在原生窗口测量功耗。

### 动态背景 3.0 · 简化为雨雪效果（2026-12-12）

- 移除两张风景底图和山林、街道、车灯等绘制逻辑。初雪使用冰蓝渐变和飘雪，雨夜使用深蓝灰渐变、细雨和少量滑落的水珠。远处闪电默认关闭，开启后仅局部柔和增亮。设置和调色板改用天气图标。原有本机偏好与主题联动保持不变。
- `pnpm check`、`pnpm test:ui`（110 项）、`pnpm format:check`、`pnpm build`、`pnpm tauri build --debug --no-bundle` 和 `git diff --check` 通过。检查前端产物，已无两张旧底图及其引用。Vite 仍提示主 JS 分块超过 500 kB。
- WebKit 和 Chrome 使用隔离的演示数据验证中英文、外观切换、参数回读、关闭、减少动态效果、隐藏恢复、节能降档、WebGL 上下文丢失及 Canvas 2D 回退。检查 3 个和 119 个项目的画面、设置页和窄窗口。按默认强度、速度和不透明度录制 276 帧明暗切换演示，检查关键帧并完整解码。
- 本机已安装并打开 0.1.12 arm64 Release。通过本地签名、DMG 校验、隔离 Core 和 CLI 读回检查。核对已安装程序内嵌前端与本次构建一致，原生窗口两帧可见初雪变化。替换前后托管实例和监听绑定一致。原生窗口未切换至雨夜，未测功耗。

### 主窗口滚动边界与本地引擎提示（2026-12-12）

- 主窗口移除固定深色底色，根文档限制在视口内，设置与 AI 集成改为右侧内容独立滚动。正常状态隐藏侧栏连接提示，异常保留重试。关于区域补充本机存储说明和可展开的诊断信息，统一主窗口、快捷面板、日志和登记入口的中英文提示。保留原始 Core 错误供协议与健康检查判断。
- 隔离 macOS WKWebView 载入构建产物和演示数据，向视图发送相同的快速滚动事件。1280 × 800 设置页旧版根文档滚动 324 像素，新版浅暗主题均为 0，右侧分别滚动 347 和 401 像素。原生回弹底色分别为 `#f7f8fb` 和 `#17191e`。检查滚动到底后的画面。未用实体触控板复测，未替换已安装的应用。
- WebKit 与 Chrome 隔离验证设置、AI 集成、项目列表、未保存状态、关于定位与展开、760 × 560 英文界面、部分数据失败、本地引擎不可用、版本不兼容和重新连接。360 宽快捷面板中英文异常重试通过。`pnpm check`、`pnpm format:check`、`pnpm test:ui`（111 项）、`pnpm build`、`pnpm tauri build --debug --no-bundle`、`git diff --check` 通过。Vite 仍提示主 JS 分块超过 500 kB。

## AI 目录批量接入 P0（2026-12-12）

- 桌面「AI 集成 → 批量接入」选择父目录并复制双语指令。目录仅保留在当前组件内，选择时不发起扫描。内置 devnook-register 2.2.0 在 AI 会话内分组核实、统一预览和确认。单项目桌面审阅原样保留。
- Core 使用独立扫描会话，按默认识别规则校验根目录和候选，复用已有配置比对。新项目保留扫描组件与证据。只新增，涉及覆盖的项目会被阻止。批次不占用单项目预览缓存。单批 1–512 项、CLI JSON 最多 240 KiB，初始确认有效期 300 秒。逐项目消费编号、核对目录身份与配置版本、保存并回读。单项失败不撤销已完成项，通信中断时需要重新盘点。没有新增数据库表或启动权限。
- 独立 CLI 构建通过，Skill 的 Node 测试 11 项通过。隔离目录含 36 个候选以及依赖、环境目录、符号链接和仓库内组件。首次统一保存 34 项并回读，服务均未启动，复跑 34 项均保留。范围外、敏感字段、重复提交和覆盖已有服务被拦截。另两项预览后移走一个目录，该项失败，余项成功。用新构建的桌面 Debug 可执行文件作为 CLI 和隔离 Core，复跑同一批量用例通过。
- `pnpm check`、`pnpm format:check`、`pnpm test:ui`（112 项）、`pnpm build`、`pnpm check:rust`、`pnpm test`（156 通过，5 个内部夹具忽略）、`pnpm tauri build --debug --no-bundle` 通过。相关 Rust 和 JS 格式检查、Skill quick_validate、差异空白检查通过。Vite 仍提示主包超过 500 kB。
- Chrome 和 WebKit 使用构建产物与模拟 Tauri 接口，在中文浅色和英文深色下检查截图，验证选目录前禁用复制、选目录后复制带 CLI 的批量指令、切回单项目不带目录。未在真实 AI 客户端调用模型或实测 macOS 原生选目录窗口。未替换已安装应用或用户 Skill，未向真实项目库导入。桌面逐项勾选、进度与续接留待后续。

## AI 目录批量接入 P1（2026-12-12）

- 内置 devnook-register 2.3.0。桌面批量指令用 `--batch - --desktop` 投递预览，不签发 CLI 写入编号。原对话确认仍独立可用。新增 RPC 限定本地 CLI 投递、GUI 审阅与逐项处理，旧 MCP 无权访问。主窗口和扫描弹窗共用批量登记组件，支持中英、浅暗、搜索、按当前结果全选、提示筛选外已选数量、展开差异和确认。
- Core 首项确认锁定范围，每次核验一个项目并轮换凭据。进度来自逐项回读。暂停或隐藏后停止派发下一项。通信中断可重新读取批次，再明确继续尚未尝试的项目。成功、失败、部分保存、未选和阻止分开呈现。批次在原 Core 内存中保留至预览或上次处理后 300 秒，过期或 Core 重启后重新盘点，无跨重启的自动恢复。关闭或丢弃不撤销已保存项。
- `pnpm check`、`pnpm test:ui`（112 通过）、`pnpm format:check`、`pnpm build`、`pnpm build:cli`、`pnpm check:rust`、`pnpm test`（157 通过、5 个内部夹具忽略）、`pnpm tauri build --debug --no-bundle` 通过。相关 Rust、JS 格式与 Skill quick_validate 通过，Vite 仍提示主包超过 500 kB。
- Skill Node 测试 12 项通过，使用桌面 Debug 可执行文件作为 CLI 与隔离 Core 复跑两项批量集成测试通过。覆盖敏感值拦截、无效勾选、未经审阅、投递端越权、重放与并发、丢失回执、目录失效、丢弃、保留已完成项和不启动服务。
- Chrome 英文深色与 WebKit 中文浅色通过测试桥将构建后的页面接到真实隔离 Core 的批量接口。检查预览、详情、暂停、进度和完成截图。选中 7 个，移走其中一个目录，最终 6 个保存、1 个失败，未选项未写入。模拟隐藏窗口、恢复、取消丢弃及确认丢弃通过。第二批等待最初设为 4.2 秒，接近轮询周期，截图确认已出现后将测试等待上限调至 11 秒复测通过。
- 未替换本机应用和用户 Skill，未向真实项目库登记，未用真实 AI 客户端或原生窗口进行端到端验收。

## AI 指定多项目同步（2026-12-12）

- 内置 devnook-register 2.4.0。「AI 集成 → 多项目同步」可搜索并跨目录勾选已登记项目。指令仅包含所选项目路径与本机 CLI 提示。助手用 `--inspect-projects -` 逐项核对，跳过未登记项目，不扫描父目录。`--sync -` 投递合并预览，确认仅在桌面完成。
- Core 逐服务核对项目、目录身份、ID、版本和启动字段。桌面显示新增、更新、保留、待确认与受阻项，默认全不选。可展开差异、选择部分服务、暂停和继续。保留未选项及个人偏好，不删配置，不启停服务。原目录批量接入仍只新增。
- `pnpm check`、`pnpm test:ui`（113 通过）、`pnpm format:check`、`pnpm build`、`pnpm build:cli`、`pnpm check:rust`、`pnpm test`（157 通过、5 忽略）、`pnpm tauri build --debug --no-bundle`、相关 Rust 和 JS 格式检查与 Skill quick_validate 通过。Vite 主包超过 500 kB 的提示仍在。
- Skill 脚本测试 13 项通过。使用桌面 Debug 二进制作为内置 CLI 与隔离 Core 复跑 3 项批量集成测试通过，覆盖不同父目录、越界、无版本、版本过期、跨项目 ID、同名冲突、保留偏好、重复提交与失败隔离。
- WebKit 中文浅色、Chrome 英文深色使用构建后的前端，经测试桥访问真实隔离 Core，另用桌面 Debug 二进制复跑 WebKit。检查了项目选择、差异、进度与结果截图。4 个项目选择 2 个，复制的指令未纳入其他项目。6 个服务条目中勾选 3 项，核对端口从 5100 到 5180 的差异，首项完成后暂停，继续后 3 项均保存，未选服务版本不变。
- 未替换本机应用，未向真实项目库写入，未用真实 AI 客户端和原生窗口完成端到端验收，未实际启动项目服务。链接到仓库的 Skill 会随源码更新，使用时需匹配支持同步的 CLI 与 Core。

### 多项目同步本机安装（2026-12-12）

- 以当前工作区构建 Apple Silicon Release 0.1.12 并安装到 `/Applications/DevNook.app`。本机 ad-hoc 签名、镜像完整性、只读挂载内容、包内 CLI 标记和隔离 Core v10 握手通过。内置 devnook-register 2.4.0 的 4 份文件与仓库一致。安装包仅用于本机测试，未发布。
- 使用 Release 包的内置 CLI 和隔离 Core 执行 3 项批量接入测试通过。安装后用应用程序目录中的可执行文件复跑指定多项目同步通过。Core 退出后 runner 持续运行的隔离回归通过。旧打包产物已移入废纸篓。
- 主窗口正常退出后原子替换，重新打开后窗口可见。安装前后 9 个 READY 实例及其监听绑定一致。真实项目库未执行同步。安装时仍在运行的旧 Core 对批量预览列表返回「未知 Core 操作」，须切换到新版 Core 后方可在本机使用该入口。

## 项目服务数量与快捷预览 P0 / P1（2026-12-13）

- 卡片、紧凑及表格视图将服务数放在「服务」入口，项目副标题仅在未分组时显示分类。复用详情页的建议匹配和分组逻辑，排除占位、重复启动方式、未保存的 AI 预览与外部监听。CoreClient 一次读取项目库，按已登记路径只读识别，单个目录异常单独处理。没有可靠总数时显示横线。
- 悬停或键盘聚焦可查看实际端口、状态及待配置项。点击单项打开对应详情，等待异步建议返回再选中。长列表仅滚动服务行。支持方向键进入和 Esc 收起。读取与导航不启动服务。
- 修复手动刷新替换项目数组时重复获取建议的问题。WebKit 中文浅色模拟 119 个项目，在搜索、切换表格及 3 轮端口读取期间只请求 1 次批量建议。验证 15 行浮层滚动、服务读取失败和恢复、端口快照失效时隐藏端口。WebKit 中文浅色与 Chrome 英文深色覆盖 760、900、1024、1280 宽度的三种视图，操作区均无横向溢出。检查截图、已配置及待配置行跳转、键盘聚焦、Esc、手动刷新和目录不可用。
- pnpm check、pnpm format:check、pnpm build、pnpm check:rust、pnpm test:ui（115 通过）、pnpm test（158 通过、5 忽略）、相关 Rust 与 JS 格式检查、pnpm tauri build --debug --no-bundle 通过。Vite 仍提示主包超过 500 kB。
- 界面使用模拟 Tauri 数据，Rust 测试通过隔离 UDS 夹具验证批量读取和目录失效。未替换本机安装版，未对真实项目库进行原生交互验收。外部修改启动脚本后可手动刷新建议。

### 项目服务预览本机安装（2026-12-13）

- Apple Silicon Release 0.1.12 已在本机重新构建并替换 `/Applications/DevNook.app`。通过本机签名、镜像完整性、只读挂载内容比对、隔离 Core 与 CLI 启动回读，确认安装版内嵌本轮前端资源和批量建议命令。镜像首次卸载时资源忙，核对占用后正常重试成功。未使用的旧包和本轮旧安装副本移入废纸篓。
- 正常退出旧 GUI 后单独重启 Core，约 0.46 秒后新版响应 v10。切换期间 123 次采样未发现 24 个相关进程身份变化。前后均有 9 个 READY 实例，配置版本和 9 条监听绑定一致。新 GUI 与 Core 均来自本机新包，主窗口可见，可读取 119 个项目。未操作真实服务或代用户进行界面交互。

## 官网 2.0 P0 与中英文 README（2026-12-13）

- 官网以 Mac 本地开发启动台为主线。首屏用三个虚构项目模拟搜索、确认启动方案、按依赖就绪及端口和日志更新。支持手动接管、暂停、重播、键盘操作、减少动态效果及无脚本回退。深色雨夜和浅色初雪只在演示可见时绘制。保留四段桌面实操短片和端口排查对话框。
- 两份 README 改为先展示使用场景、双架构下载和对应语言的演示动图，说明首次使用、服务数量、快捷启动、后台任务与 AI 同步。修正官网 Skill 文档锚点。开发版预览与公开安装包分开说明，未改动发布清单。
- 本地执行 pnpm site:build、pnpm site:check 通过，含 8 项发行规则测试、两条语言路径、120 处本地链接和资源，以及 README 动图和体验入口检查。另核对 README 本地文件、标题锚点、官网锚点及两个 DMG 地址与发行清单的一致性。相关 JS、CSS 格式检查与 git diff --check 通过。
- WebKit 与 Chrome 本地验证中英文交互，检查 320–1440 像素间的 13 种视口宽度。覆盖自动播放、滚出暂停、手动接管、空搜索、回车选项目、取消、确认、就绪顺序、重置、重播、主题切换、减少动态效果、无脚本、视频对话框开关和下载区跳转。修复 320 像素下图标与文字重叠，以及 WebKit 搜索回车同时触发下一按钮的问题。检查首屏、窄屏及动图关键帧。
- 本次仅验收本地静态站点。没有连接真实 Core、执行示例命令、下载或重签安装包，也未部署 Pages。README 的 #try 入口需要新版官网上线后才会定位到交互演示。

## 官网营销改造 P0（2026-12-13）

- 中英文首屏聚焦无需先打开 IDE 的快捷启动。浏览器模拟在 ⌃⌘K 搜索已保存方案、方向键选择、回车预览、确认和依赖就绪，支持点击键帽及触屏入口。仅演示区处理按键，不注册系统快捷键。随首屏更新两份 README 引用的演示动图，每份 13 秒、52 帧。
- 第二屏以同一个示例项目对比手动启动三个终端与复用已保存的启动方案，进入视口播放，支持重播和减少动态效果。合并任务、视频和功能导航，按需切换五个实操场景。保留原视频、字幕和 README 锚点，将首次配置说明放入常见问题。
- 本地 pnpm site:build、pnpm site:check（8 项发行测试，106 处链接与资源）、相关 Prettier 与 git diff --check 通过。核对 README 的本地链接、官网锚点和发行清单。未修改公开安装包、发布清单、桌面应用或 Core，未部署。
- WebKit 与 Chrome 检查中英文、320–1440 像素间 14 种视口宽度，验证自动播放、滚出暂停、手动接管、键盘与点击选方案、无结果、确认与取消、按依赖显示端口、对比重播、场景切换、主题切换、禁用脚本和减少动态效果。检查首屏、对比中间帧和完成帧、手机布局与动图关键帧。
- 修正深色菜单栏截图与浅色图片比例不同造成的初次定位偏移。两个浏览器分别在中文桌面与英文窄屏、浅深主题从空白页直接进入菜单栏和四个视频锚点，目标均可见且未被顶栏遮挡。未测量访客行为或实际下载转化。

## 官网与中英文 README 产品功能介绍 P0（2026-12-13）

- 对照公开标签 `v0.1.12`、发行清单与当前源码，在 `docs/GITHUB-PAGES.md` 记录九个模块的公开能力、开发版增量和实现入口。官网和两份 README 统一定位为 macOS 开源本地开发工作台，区分公开安装包与同版本号的开发源码。
- 官网增加中英文全部功能区，按实际使用问题引导至对应演示或文档。两份 README 补充九个模块的使用说明、现有截图和四类 AI 接入示例。扩展静态检查，覆盖模块、版本标记、链接目标及 README 的锚点和图片。
- 本地 `pnpm site:build`、`pnpm site:check`（8 项发行测试、124 处本地链接与资源）、相关 Prettier 检查及 `git diff --check` 通过。另核对两份 README 各 59 个引用的本地目标、官网锚点或发行地址，未做远端可用性测试。
- WebKit 和 Chrome 检查中英文页面，覆盖 320–1440 像素间 12 种视口宽度、功能导航、七个站内入口、键盘搜索与模拟启动、移动菜单、视频弹窗和无脚本展示。查看桌面及窄屏截图，调整了中文标题断行。未连接真实 Core、改动安装包或部署官网。

## 官网互动体验 P1（2026-12-13）

- 中英文官网新增开发版互动体验。访客可勾选 AI 建议、预览恢复托管服务时的依赖和复用、查找定时任务的配置及问题。导航与功能卡片直达相应场景，AI 指令支持主动复制。网页仅使用虚构项目，不调用 AI、Core 或项目命令。
- 新增中英文 21 秒模拟短片，H.264，1440 × 900，各 315 帧。使用 ffprobe 核对编码和时长，查看两种语言的三个场景关键帧。通过本地 HTTP 验证新旧短片播放、各 6 条默认语言字幕和关闭暂停。
- Chrome 与 WebKit 通过中英文交互测试。覆盖 320–1440 像素间 13 种宽度、浅暗主题、键盘勾选、恢复前后状态、任务空结果与展开、重置、移动导航、禁用脚本及新旧演示锚点。检查布局截图。复制成功和拒绝分支使用测试替身，未改写系统剪贴板。
- `pnpm site:build`、`pnpm site:check`（8 项发行测试、150 处本地链接和资源）、相关 Prettier 及 `git diff --check` 通过。未更改发行清单、桌面应用或 Core，未执行部署。

## 官网下载、首次使用与演示分享 P2（2026-12-13）

- 在演示与下载区区分公开安装包和源码开发版。补充 Mac 芯片选择、按架构展示的校验文件与命令、签名和公证状态。首次安装、导入、启动指引连到安装包和实操演示。
- 为首屏、三段互动体验和五个实操场景增加中英文分享入口与手动复制回退。切换语言保留场景锚点。新增中英文 1200 × 630 分享封面及对应元数据。
- 本地执行 `pnpm site:build`、`pnpm site:check`（10 项发行测试，158 处本地链接与资源）、相关 Prettier 检查与 `git diff --check` 通过。Chrome 和 WebKit 在两种语言和 320–1440 像素间 13 种视口宽度下检查布局，修正校验值展开图标溢出。检查桌面与窄屏截图和分享封面，验证按架构显示的链接、键盘展开、无脚本展示、首次使用跳转、语言切换、分享链接和复制回退。回归互动场景、视频和字幕。
- 复制测试使用隔离替身。未重新下载安装包、实测第三方平台抓取、测量转化或部署网站。未修改发行清单、桌面应用和 Core。

## v0.1.13 双架构发行（2026-12-13）

- 将工作台、全局快捷启动、开发现场恢复、AI 项目接入 2.0、后台任务、菜单栏与动态背景一并纳入 v0.1.13。同步双语 README、官网功能标识和使用说明。官网在公开资产校验完成前仅登记本地候选。
- 前端类型与格式检查通过，界面测试 115 项、Skill 脚本测试 13 项通过。Apple Silicon 包已校验 SHA-256、签名、DMG、只读挂载内容与内置 CLI 版本。隔离 CLI 连接协议 v10，项目列表为空，未修改真实项目或服务。
- 修正忽略 SIGTERM 的测试夹具在安装信号处理器前就被停止的时序问题，改为等到夹具输出就绪标记。未改动实际停止与强停确认逻辑。Rust 格式、工作区检查通过，Apple Silicon Release 工作区测试通过 158 项，忽略 5 项。
- Intel DMG 通过 SHA-256、镜像校验、只读挂载比对、架构和签名检查。在 Apple Silicon 上通过 Rosetta 验证内置 CLI 版本及隔离 Core 的状态与空项目列表。两包均为 ad-hoc 签名，未公证。未在 Intel 或 macOS 12 真机验证。
- 候选状态下双语官网构建通过，10 项发布测试及 154 个站内链接和资源检查通过。
- Intel Release 工作区在 Rosetta 下默认并行运行时，外部服务识别和现场恢复失败回滚两项未通过。未修改断言或业务逻辑，改用两个测试线程复跑完整套件，通过 158 项、忽略 5 项。上述两项另以单线程各连续通过 3 次，首次高并发失败的根因尚未确认。
- [发行源码 CI](https://github.com/Acorn2/devnook/actions/runs/49070901741) 通过。正式标签 `v0.1.13` 对应 `8904c24`。两个 DMG 及两份校验文件均经匿名回下载，与本地文件逐字节一致，两份 SHA-256 校验通过。官网与中英文 README 已切换至正式版链接。
- 公开状态下官网构建、10 项发布测试、160 个站内链接及资源检查通过。中英文 README 各检查 58 个链接。Chrome 与 WebKit 各以两种语言、13 个宽度检查本地构建的下载面板布局，验证双架构链接与校验值、无脚本下载、场景切换与跨语言定位。复制测试使用隔离替身。

## 产品缘起与功能总览（2026-12-15）

- 新增[开发缘起与功能](PRODUCT-OVERVIEW.md)，结合早期缘起记录和 v0.1.13 发行资料，记录多项目管理、快速打开、服务启动与端口冲突处理的完整流程，并补充菜单栏、现场恢复、AI 接入和后台任务的实现范围。
- 核对 v0.1.13 与工作区版本及两种架构的公开发行记录一致。通过文件读取和官网模板渲染，检查 10 处本地文档引用、6 个演示锚点及 1 个对应版本的发行链接。文档空白检查通过。
- 润色[知乎介绍稿](ZHIHU-INTRODUCTION.md)。核对 6 处外链目标与原稿一致、4 张本地配图存在。正文保护脚本在提取实际链接后仍标记“一个”次数减少，逐段复核确认项目与端口双向查找、启动方案及操作限制均保留。

## 知乎介绍稿配图更新（2026-12-15）

- 核对公开官网与本地构建首页一致，使用 v0.1.13 前端和隔离演示数据重拍中文版端口管理、项目卡片、启动方案回滚及菜单栏面板。TypeScript 检查与前端构建通过，逐张查看截图并核对文章的 4 个图片引用。

## 项目仓库与成品主页（2026-12-22）

- 新增项目外部链接与按字段保留的手动选择。重复导入更新已识别地址，保护手填和清空。支持扫描根内有反向关联的 Git Worktree。拒绝符号链接、非网页协议、凭据及常见敏感参数。旧 v10 后台不支持链接写入时明确报错，MCP 不返回项目链接。
- Rust 工作区检查和格式检查通过。首次沙箱运行 5 个 CLI 用例在隔离 Core 启动时超时，改在沙箱外使用临时目录复测。修正新增测试夹具的开发应用标识后，最终 cargo test --offline --workspace -- --test-threads=2 通过 168 项、忽略 5 项、失败 0 项。覆盖真实隔离 UDS 读写、模拟旧后台、MCP 隔离、重导入、清空、敏感参数及路径边界。
- TypeScript、Vite 构建和变更文件 Prettier 检查通过，前端测试 117 项通过。Vite 保留主包大于 500 kB 的警告。
- 使用本地构建、隔离演示数据及 Tauri 调用替身，在 WebKit 和 Chromium 检查中文、英文、浅色、暗色、760 / 800 / 1024 / 1280 / 1440 像素及卡片、紧凑、表格三种视图。修正操作列越界后复测 120 种组合，通过按钮边界检查。查看关键截图并测试复制、检测期间禁用保存、逐项替换、旧后台报错保留草稿、搜索仓库与回车打开主页。未启动原生 GUI 或实际访问外部网站。

## 最近使用排序与自定义项目链接（2026-12-22）

- 项目列表增加按最近使用排序，保留旧排序选择。记录开发应用、终端、项目页面、外部链接的成功打开和托管实例首次 READY。列表在进入、切换排序和显式刷新时更新顺序。
- 编辑项目可增删改自定义链接，在项目菜单与 ⌘K 中按名称打开。Core 检查链接归属、重复名称和 URL，MCP 不返回链接或时间。沿用 SQLite 项目 JSON，未改动表结构。
- cargo check --offline --workspace --tests、cargo fmt --all -- --check、变更前端文件 Prettier 检查及 git diff --check 通过。cargo test --offline --workspace -- --test-threads=2 通过 169 项，忽略 5 个夹具，失败 0 项。覆盖临时项目库、真实隔离 UDS、服务启动与重启、资料修改及重导入。TypeScript 和 Vite 构建通过，主包体积警告仍存在。前端 120 项通过。
- WebKit 和 Chromium 使用本地构建、演示项目与 Tauri 替身复测中文和英文、浅色和暗色、760 / 800 / 1024 / 1200 / 1280 / 1440 像素、卡片 / 紧凑 / 表格共 144 种组合。修复窄卡片换行、英文操作行拥挤和新增时延迟聚焦后，按钮同排与横向边界检查通过。核对截图和交互，覆盖排序与偏好重载、浏览中不跳行、重新进入刷新、菜单管理定位、增删改、保存失败保留草稿及 ⌘K 搜索回车。未启动真实桌面 GUI，未实际打开外站。

## AI 接入直接保存配置（2026-12-22）

- devnook-register 2.5.0 与桌面生成的接入、补漏、修复、批量和指定项目同步指令改为由助手核实、预检、保存并回读。证据不足或受阻的条目留下结果说明。明确指定只预览或桌面审阅的任务沿用可选预览路径。配置保存与服务启动仍是独立操作。
- 指定项目同步新增本机 CLI 预检入口，复用逐项写入、目录身份和版本复核及一次性批次编号。隔离真实 CLI 和 Core 的 Skill 测试 13 项通过，核对多个服务复用原 ID、过期差异跳过、剩余有效项继续保存、无可写项不生成编号及保存后没有服务运行。
- Rust 工作区测试 169 项通过，5 项夹具忽略。Rust 工作区检查、TypeScript、Vite 构建、前端 120 项测试和格式检查通过。WebKit 与 Chromium 使用演示数据核对中英文的单项目、目录批量和指定项目同步指令，实际点击复制并检查文本。原生应用和用户已安装的 Skill 不在本次更新范围内。

### AI 接入本机安装与实测（2026-12-22）

- 以当前工作区构建 Apple Silicon Release，沿用应用版本 0.1.13。将本地签名的应用并行安装到 `~/Applications/DevNook Local.app`。旧 GUI、旧 Core 和 7 个 runner 在安装前后的进程标识一致。Codex 和通用 Skill 目录的现有链接均指向仓库中的 devnook-register 2.5.0。
- 本机 DMG 输出至 `target/local-install/release/bundle/dmg/DevNook_0.1.13_aarch64.dmg`。文件为 6,330,838 字节。SHA-256 为 `f416ddf73547dde445c169140c4ab3011f6c886060ebb50a7b87d9cb9bb2dcc5`。镜像校验、只读挂载、Applications 链接、应用严格签名和已安装二进制比对均通过。原发行目录的 ARM 镜像校验仍通过。
- 使用已安装应用内置的 CLI、Codex 所链接的 Skill 和临时项目库做端到端验收。首次登记保存了 `npm run dev` 和端口 43137。修改测试项目声明后，指定项目同步返回 `complete`，同一服务 ID 的命令更新为 `npm run dev:local`，回读仅一条服务。待确认列表和桌面批次均为空，服务运行数为零。验收结束后正常退出隔离 Core。原安装继续连接原 Core。

### AI 接入补齐代码仓库和成品主页（2026-12-22）

- devnook-register 2.5.1 纳入代码仓库与成品主页。单项目、目录批量及指定项目同步走既有预检、保存与回读。Core 可从 Git 远端和本地清单识别，助手可补充有证据的项目地址。保存只填空白字段，保留已设置和主动清空的链接。地址变更也可独立保存。仍只支持 HTTP(S)，并排除环回主页、仓库重复主页和常见凭据。
- 使用隔离 Core 与真实 CLI 验证首次接入、指定同步新增服务与链接、目录批量仅补链接、手动清空保留、预检后远端变化拒绝写入以及服务保持未启动。Skill 测试 14 项通过，Rust 工作区测试 169 项通过、5 项夹具忽略。TypeScript、Vite、前端 120 项测试和格式检查通过。
- WebKit 与 Chromium 分别核对中英文 AI 指令及两个已保存地址的编辑页回显，使用本地前端构建和演示数据。没有改写真实项目库或更换当前应用和 Core。

### 项目链接本机安装与实测（2026-12-22）

- 重新构建 Apple Silicon Release 0.1.13，验证 DMG 校验和、只读挂载和应用签名。经用户授权正常停止 3 个托管实例，退出空闲的旧 Core，替换并启动 `~/Applications/DevNook Local.app`。确认 GUI 与 Core 均从新版安装包运行。旧本机包已移入废纸篓。
- 使用已安装的 devnook-register 2.5.1 和新版 Core 对真实 `hresh-ip-studio` 预检。Git 未配置远端，README 只声明本地工作台，两个链接均无候选并保留空值。重复同步没有可写入项，项目资料、服务、启动方案和页面配置回读一致。
- 使用新版安装包内置 CLI 和隔离 Core 跑通单项目、指定项目同步和目录批量接入。测试项目的 Git 远端和清单主页可自动识别；直接应用后回读两项成功，省去桌面确认。
- 本机 DMG 仍输出至 `target/local-install/release/bundle/dmg/DevNook_0.1.13_aarch64.dmg`，共 6,340,029 字节。SHA-256 为 `cb91a7f2c93d68dfd01f5b53bd19490151d6af9681f93687187bef5b0f0324a2`。本机产物和原发行 ARM 包的校验均通过。

### 发布前 README 与官网介绍（2026-12-22）

- 中英文 README 与官网同步说明最近使用排序、项目外部链接、按授权直接保存 AI 配置及可选的桌面审阅。新版能力标为当前源码，以对应发布说明识别公开安装包的能力。
- 直接运行官网构建和检查脚本。发布清单测试 10 项通过，两种语言的页面标题与 160 个本地链接和资源检查通过。WebKit 与 Chromium 以 320、390、768 和 1280 像素检查两种语言和浅暗主题，核对功能卡与说明截图，走通模拟审阅及示例指令复制。复制接口使用测试替身。

## DevNook v0.1.14 发布验证（2026-12-22）

- 本版加入最近使用排序、项目仓库和成品主页、自定义项目链接，以及 AI 核实后直接保存。更新 devnook-register 至 2.5.1。桌面可按需审阅；启动和重启服务需要独立确认。
- Apple Silicon 和 Intel Release 工作区测试各通过 169 项，忽略 5 个既有夹具。前端类型、格式和构建检查通过，120 项前端测试通过。
- 两份 macOS 12+ DMG 均通过镜像、只读挂载、包内应用签名与 SHA-256 校验。分别使用内置 CLI 和隔离 Core 跑通 14 项 Skill 测试。Intel 在 Apple Silicon 上通过 Rosetta 执行。本次测试未覆盖 Intel 硬件或 macOS 12 真机。

## 存储空间排查与废纸篓清理（2026-12-27）

- `crates/devnook-core/src/disk_usage.rs` 新增只读磁盘空间扫描与安全清理逻辑（零新依赖，复用现有 Core UDS v10 协议，不升级协议版本、不破坏旧 Core）。
- 只检查已登记项目内的 `.tmp/<item>`、`.deriveddata` 与 `.next/cache`，逐段拒绝符号链接与越界路径；自动保护 `.tmp/handoffs`、`.tmp/goals`、`.tmp/toolchain`、Git 已追踪文件及有活跃托管服务的项目。
- 清理默认且仅支持「移入废纸篓」（macOS 14+ 优先使用 `/usr/bin/trash`，macOS 12–13 回退 Finder `osascript` 参数数组），执行前绑定内存预览令牌并二次复核路径、修改时间、文件数、逻辑体积、Git 状态及运行中服务，执行前后回读 `statvfs` 系统可用空间。
- 桌面端新增「存储空间」导航与页面（`apps/desktop/src/DiskUsage.tsx`、`DiskUsagePresentation.ts`、`disk-usage.css`），沿用 `theme.css` 语义变量与中英文 `i18n`；CLI 新增只读入口 `devnook disk scan`。
- 已验证：`devnook-core` `disk_usage` 单元测试 3 项通过、`devnook-cli` 单元测试 2 项通过、`cargo check --workspace` 通过、`pnpm check` / `pnpm format:check` / `pnpm test:ui`（122 项）/ `pnpm build` 通过，并使用隔离数据目录实测 `./target/debug/devnook disk scan --json`。
- 未覆盖：原生桌面 GUI 实窗渲染截图、macOS 12–13 的 `osascript` 回退分支、完整 Rust 集成测试套件（169 项）、Release DMG 打包及覆盖已安装应用。

### 存储空间提醒与可配置阈值（2026-12-27）

- 新增本机提醒偏好 `apps/desktop/src/DiskPreferences.ts`（`devnook.diskAlert.v1`，不改 SQLite schema 与 Core UDS v10 协议），支持在设置页「界面偏好 → 存储空间提醒」（`DiskAlertSettings.tsx`）自行配置：闲置提醒天数（默认 7，1–90）、常规最小提醒体积（默认 500 MB，100–20480）、低空间提示阈值（默认 50 GB，10–300）、严重告急阈值（默认 20 GB，5–100 且 ≤ 低空间阈值）与 Dock 角标开关（默认开）。
- `apps/desktop/src-tauri/src/main.rs` 新增轻量只读命令 `check_disk_volume`（毫秒级 `statvfs`，不扫描项目目录）与 `set_dock_badge`（限定 `main` 窗口）；`tray.rs` 的 `Destination` 增加 `Disk`。
- 提醒分层落地：侧栏「存储空间」显示 `!`（严重）/ 警告圆点（低空间）/ 普通圆点（闲置可清理）；菜单栏面板（`TrayPanel.tsx`）仅在低于低空间阈值时显示一行提示并可跳转清理页；Dock 图标仅在开启开关且跌破严重阈值时显示 `!`。
- 已验证：`pnpm format:check`、`pnpm check`、`pnpm test:ui`（123 项通过，含 `disk-preferences.test.mjs` 与 `disk-usage.test.mjs` 扩展用例）、`pnpm build`、`sh ./scripts/rust-local.sh cargo check --workspace` 均通过。
- 未覆盖：原生桌面 GUI 实窗与 Tray 面板视觉截图验收、macOS Dock 角标实际显示与清空的真机交互核验。

### 存储空间交互收口（2026-12-27）

- 修复设置页数字阈值「打字即钳制」问题（`DiskAlertSettings.tsx` 改用本地草稿，失焦或回车时校验钳制并保存），并补充「闲置提醒在至少扫描一次存储空间后生效」说明。
- 新增 `open_trash` Tauri 命令（限定 `main` 窗口，固定 `/usr/bin/open ~/.Trash`）；`DiskUsage.tsx` 清理结果横幅新增「打开废纸篓」按钮及可展开的跳过/失败逐项原因明细。
- 主窗口隐藏至菜单栏期间保持 10 分钟一次的轻量 `statvfs` 检查（可见时 5 分钟），确保 Dock `!` 角标仍能及时更新。
- ⌘K / ⌃⌘K 快速启动（`Launcher.tsx`）新增「存储空间」直达入口（支持搜索 `存储空间` / `磁盘` / `清理` / `废纸篓` / `storage` / `disk` / `trash` / `cleanup` / `tmp`）。
- 已验证：`pnpm format:check`、`pnpm check`、`pnpm test:ui`（123 项通过）、`pnpm build`、`sh ./scripts/rust-local.sh cargo check --workspace` 均通过。

### 存储空间功能本机打包与安装（2026-12-27）

- 以 `CARGO_TARGET_DIR=$PWD/target/local-install` 构建 Apple Silicon Release 应用 `0.1.14`：`target/local-install/release/bundle/macos/DevNook.app`（`17.30 MiB`）。
- 架构为 `arm64`，已执行本机 ad-hoc 签名并通过 `codesign --verify --deep --strict`（未公证，未覆盖正在运行的 `/Applications/DevNook.app` 及其 12 个进程）。
- 内置 CLI 使用隔离数据目录实测 `disk scan --json` 通过；旧 `~/Applications/DevNook Local.app` 已移入废纸篓，新版安装至 `~/Applications/DevNook Local.app`。
- 安装前后二进制 SHA-256 一致：`954bd52b64a60bf25a36efc0ae854636663cc249f0cf904f3ad2333553ee672f`。

### 存储空间预览性能与项目分组修复（2026-12-27）

- `crates/devnook-core/src/disk_usage.rs` 与 `ipc.rs` 新增 `disk_last_items` 内存缓存；`prepare_disk_cleanup` 改为 `prepare_from_cached` 仅复核用户选中的条目（不再全盘重扫），并新增单项目批量 `git ls-files -z` 检查、单项目预算 `120_000` 与全局预算 `1_500_000`。
- 桌面端 `DiskUsage.tsx` 改为默认按项目分组折叠（支持按项目全选/半选、展开查看子项）、默认隐藏 `< 1 MB` 零碎项，并在准备预览时显示转圈与「准备预览…」。
- 已验证：`devnook-core` `disk_usage` 单元测试 4/4 通过，`pnpm format:check`、`pnpm check`、`pnpm test:ui`（123/123）、`pnpm build` 通过。
- 重打包安装至 `~/Applications/DevNook Local.app`（`17.32 MiB`，SHA-256 `9a6de72d677953a55d01033aa7d79aac3047e921d55c3cee68e8c7bd01b941e2`），已无缝切换重启新 GUI（PID `77318`），11 个运行中的 Core / worker 进程保持不变。

### 废纸篓确认弹窗与 AI 指令精简（2026-12-27）

- 修复「确认移入废纸篓」弹窗样式（`DiskUsage.tsx`、`disk-usage.css`），接入标准 `.modal-body` / `.modal-actions` 布局与汇总条、副标题及文件数右对齐。
- 核实 `skills/devnook-register/SKILL.md` 已涵盖预检/直接保存/回读流程后，精简前端提示词：`AiRegistration.ts` 从 6 个 Tab 收敛为 3 个（`当前项目` / `批量接入` / `多项目同步`），移除外露的 `--apply --plan-id`、`--dry-run`、`--inspect-projects -`、`--batch -`、`--sync -` 等内部参数；`ServicePresentation.ts` 的 `projectServiceDiscoveryPrompt` 精简为 1 句人话（含项目名、路径与现有服务数），`ServicesPage.tsx` 提示与链接文案同步简化。
- 已验证：`pnpm format:check`、`pnpm check`、`pnpm test:ui`（123/123，含更新后的 `ai-registration.test.mjs` 与 `service-presentation.test.mjs`）、`pnpm build` 均通过。
- 重打包安装至 `~/Applications/DevNook Local.app`（`17.32 MiB`，SHA-256 `dd9c9d9486a4e0ead9a8015df8d64754f75f22d1d408ab7088065ae1f5dfce85`），已无缝切换重启新 GUI（PID `15884`），11 个运行中的 Core / worker 进程保持不变。
