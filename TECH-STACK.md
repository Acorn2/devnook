# DevNook 技术栈

初雪和雨夜共用 WebGL 2 离屏渲染，Vite 将 GLSL ES 3.00 顶点与片元着色器作为文本打包。Canvas 2D 负责合成和兼容回退，无新增运行依赖。主画布限制像素预算，列表与面板通过底色调整透光度。macOS 通过已有的 objc2-foundation 读取 NSProcessInfo 的低电量模式和热状态。

后台任务在 Core 直接复用锁文件中的 plist 1.10.3 解析 XML 和二进制属性列表。事件读取 API 限制在 1.10.x，升级次版本前复测嵌套深度与解码大小限制。chrono 0.4.45 估算本地日历时间。使用 macOS 自带的 launchctl 和 crontab 读取快照，不安装调度器。

现场恢复沿用 WebView 本机偏好、Tauri、Core v10 和现有 SQLite 运行记录，不增加依赖、数据库表或常驻进程。

键盘启动器使用 React、原生 dialog 和组合框键盘交互。macOS 桌面端增加 Rust 依赖 tauri-plugin-global-shortcut 2.4.1，通过原生预设注册全局快捷键。前端沿用 Tauri IPC 与 WebView 本机存储，不向 WebView 开放通用快捷键插件权限。依赖图使用 HTML 按钮与 SVG 连线。

工作台使用已有 React、Canvas 2D 和 CSS。背景仅在启用时渲染，依据窗口可见性及系统减少动态效果偏好控制帧循环。无新增依赖。

服务总览使用 React 和语义主题。TypeScript 负责合并主窗口刷新、匹配可搜索字段以及校验所展示的运行实例。服务状态、监听与编排记录复用 Core v10 接口，无新增依赖。官网使用静态演示截图、MP4 和双语 WebVTT 字幕，无新增运行依赖。

- 菜单栏使用现有 Tauri 2 的 `tray-icon` feature 与平台传递依赖，原生壳负责图标、窗口可见性和内存导航；React 独立快捷面板复用既有 API、lucide 图标、语言及语义 CSS 变量；CoreClient 仅以 GUI 内存短期缓存显式选择服务得到的网页证据，面板读取时经既有 v10 接口复核身份，无批量 HTTP 探测；ResizeObserver 读取内容自然高度，同次展开锁定尺寸，Tauri 以 GUI 内存尺寸和限于 tray 窗口的命令适配 204–600 逻辑高度，无新增 npm 包、业务依赖或数据库迁移。单色 N 模板图标源为 `src-tauri/icons/tray.svg`，使用既有 Tauri icon CLI 导出 36px Retina PNG。

Intel Mac 使用项目隔离 Rust 工具链的 `x86_64-apple-darwin` 标准库、现有 Apple Clang / macOS SDK 与 Tauri 跨架构打包；目标目录与 arm64 分离。x86_64 程序在当前 Apple Silicon 主机上借助已存在的 Rosetta 验证，平台适配仍由原有 macOS API 承担，无新增业务依赖、协议或数据库迁移。

官网采用原生 HTML / CSS / JavaScript 与 Node 标准库静态生成，不新增 npm 包、前端框架或运行时 API。`site/` 同源提供中英文 HTML、语义主题和自有图片；支持 GitHub Pages 项目子路径、移动导航、减少动态效果和存储 / 剪贴板失败降级。发布清单由本地 Release 元数据生成，并在部署前校验；GitHub Actions 的 Pages 官方 Action 固定 commit。Release 使用 thin LTO、`codegen-units = 1` 与 `strip = "symbols"`，沿用默认速度优化和 panic unwind。

- 中英界面采用集中 TypeScript 词典、React 语言订阅及 localStorage，无新增 npm 依赖。macOS 首选语言使用已有锁定版本 `objc2-foundation` 0.3.2 的 `NSLocale.preferredLanguages`，只在桌面适配层读取，不调用 Shell 或改动 Core。

- Tauri 2：macOS WebView 桌面壳与类型化命令入口。
- React 19 + TypeScript + Vite：前端交互与构建。
- 项目展示偏好使用 React hook 与版本化 localStorage；分类编辑复用共享 Select 和现有 Core 项目字段，无新增依赖、数据库表或协议。
- 原生 CSS 变量：中英双语工作台、响应式布局，避免为第一阶段增加组件框架。
- 浅色 / 暗色共用语义 CSS 变量；OKLCH 配色带旧 WebView 十六进制兼容值。localStorage 保存独立外观偏好，原生 Tauri setTheme 同步应用标题栏，无新增依赖。
- Rust 2021 workspace：独立 Core crate 与薄 Tauri 适配层。
- rusqlite（bundled SQLite）：本地项目、设置和审计持久化，不依赖外部数据库。
- serde / serde_json：IPC 与项目清单；uuid：档案与短期确认凭证；libc：本机 UID、信号。
- tempfile：测试隔离目录和数据库。
- Prettier / rustfmt：统一新工程的格式，格式检查不跳过类型或构建验证。
- 外部服务切换复用 Core 的服务操作锁、内存确认、单 PID 身份检查和 runner；使用既有 libproc / 固定 ps stat 核验退出，标准库有界等待端口释放。前端复用服务编辑器，切换确认只读展示 PID 并通过明确按钮提交绑定身份；单独停止外部服务仍需输入 PID，无新增依赖、数据表或网络接口；SQLite v3 / UDS v10 保持。
- Phase 2 以标准库 UnixStream / UnixListener、文件锁实现私有 IPC，Core 与 runner 使用同一可执行文件内部模式，不增加系统安装。
- security-framework 3：macOS Keychain，敏感值不进入 SQLite，配置版本隔离引用；测试使用内存 SecretStore。
- url 2：校验 loopback HTTP 目标；健康检查使用标准库限时 TCP，不增加 HTTP 客户端或 TLS 栈。
- macOS libproc：微秒启动身份与进程组成员；通过 SDK 的 PROC_PGRP_ONLY 查询，避免在被终止组内启动 ps。

开发依赖安装在本项目，不安装全局包。Rust 缺失时可在 `.tmp/toolchain` 安装隔离工具链验证；开发者已有稳定 Rust 时直接使用全局工具链。

扫描发现使用 Rust 标准库有界遍历、单次目录枚举缓存与现有 serde 项目 payload。Core 直接复用锁定的 toml 1.2 / quick-xml 0.42 / glob 0.3 解析 TOML、XML 和路径模式，不执行工程配置，不增加后台服务或数据库 schema。YAML、Gradle、Go、CMake、Meson 仅处理静态字面量子集。ScanProgress 增加默认兼容的 entries 计数；Core UDS 当前为 v9，保证新版不会默默连接旧扫描策略，旧 Core 不自动退出。SQLite 仍为 v3。

- Phase 3：clap 4 derive 负责 CLI 参数与帮助；sha2 0.10 负责高熵 MCP 凭证摘要，不使用摘要存储用户密码。
- MCP 使用标准库 stdio + serde_json 实现有界 JSON-RPC 适配，遵循官方 transports/lifecycle/tools 规范；只声明 tools 能力，无网络监听、资源订阅或后台通知协议。具体版本固定在 Cargo.lock。

项目服务简化继续使用现有依赖与数据表；Core 新增只读 service_drafts 和 parse_service_command，前端不实现命令识别或 Shell 求值。高级配置使用原生 details/summary 渐进展开。

本机服务资格复用上述 JSON / TOML / XML 解析器与静态字面量 tokenizer；扫描、分组和启动建议共用 Core purpose 判定，不安装项目工具、不读取普通源文件内容、不运行原生构建器。没有新增依赖或 schema；UDS v9 阻止旧扫描规则被新版客户端静默使用。

开发应用识别通过 macOS LaunchServices 与 CoreFoundation C 接口读取系统登记及 XML / binary plist，FFI 函数签名与对象所有权规则对照本机 SDK；不加载应用代码，无新增依赖。沿用 JSON 偏好存储和固定 open 参数数组，SQLite 仍为 v3；应用接口和路径目标仍由当前 UDS v9 门禁保护。

手动应用记录复用 app_settings JSON，无 SQLite schema 迁移；Core 合并保留私有缓存字段，客户端 Settings 无需携带此字段。remember_development_app 自 UDS v7 引入、在当前 v9 中仍仅本地可用，inspect_development_app 仍为只读。

已有配置切换继续使用 React 状态、既有 Select / Modal、Core 原生 external_service_configuration / prepare_external_service_handoff / confirm_external_service_handoff 与现有 CLI/MCP。列表分组与提示只表达既有事实，不新增后台接口、依赖、数据库迁移或本机客户端配置；AI 指引通过 navigator.clipboard 复制，失败保留可手选的 CLI 文本。

## AI 项目接入 2.0

AI 接入沿用 Node.js 20+ 内置模块、clap、serde_json、uuid 和 sha2。Skill 经 stdin 交付清单，Core 使用单调时间和内存预览记录，无新依赖或后台服务。独立 CLI 构建后用 `node --test skills/devnook-register/scripts/apply-registration.test.mjs` 验证隔离 UDS 流程。

### 桌面 AI 接入

安装包使用 Rust include_str! 嵌入运行必需的 Skill 文件，macOS 目录更新使用已有 libc 的原子交换接口。桌面通过 Tauri 命令和既有 UDS 访问预览，不安装后台服务或新增依赖。

目录接入沿用 Node.js 20+、本机 CLI、v10 UDS 和 Core 的扫描器。批次按项目复用登记校验与回读，仅使用进程内队列和一次性 UUID，不引入数据库表、外部 AI API 或新依赖。

批量桌面审阅复用主窗口 Tauri 命令、Core v10 本地接口和 React 视图。Core 只在内存中保留审阅清单、稳定序号、剩余队列与逐项结果，不新增数据库字段或前端持久化。

多项目同步沿用 Node.js Skill、本机 CLI、v10 UDS 与现有项目存储。registration_sync_preview 生成 CLI 批次，registration_batch_next 逐服务复核并保存。

项目服务预览使用本机 Tauri 批量读取命令与 React 内存缓存，浮层通过 React Portal 避开列表裁剪。沿用 UDS v10 的项目读取接口，无数据库变更。

## 项目外部链接

沿用 url、serde_json、toml 和 SQLite 项目 JSON。macOS 使用 O_NOFOLLOW_ANY 限制链接识别时的文件打开，单文件最多 1 MiB。复用 v10 UDS，链接变更走 edit_project_links，其他项目偏好沿用 edit_project。未增加表或依赖。AI Skill 的可选 links 字段复用一次性登记预览和现有项目 JSON。

最近使用沿用 SQLite 项目 payload，通过 json_set 原子更新 last_used_ms。自定义链接沿用 UUID、HTTP(S) 校验和 v10 的独立操作 edit_project_custom_links。桌面复用项目页面弹层、Select 及本地展示偏好，使用 Intl.RelativeTimeFormat 显示相对时间。无新增表或依赖。
