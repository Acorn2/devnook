# Phase 3：工作区、CLI 与 Agent Skill

日期：2026-11-12。产品名 DevNook；原始 PRD 保留，不执行其嵌入的提交、发布等独立动作。

## 已实现的闭环

1. 在服务管理中登记项目服务、真实就绪条件和服务依赖。
2. 在“服务管理 → 启动方案”中选择跨项目入口服务并调整顺序；依赖自动展开，不需要重复添加。
3. 审阅完整计划：配置版本、运行实例、命令/参数、目录、环境变量名、端口与就绪条件。确认有效期 60 秒，配置或实例改变后重新预览。
4. Core 持久化编排并逐个启动，等待上游 READY 后再启动下游。已活动的服务只复用和等待，不取得所有权；单独启动服务时也会阻断未就绪依赖。
5. 失败、取消或 Core 意外中断后，按相反顺序正常停止本次创建的运行实例。保留原本运行的服务及后来手动重启产生的新实例。停止不完整记录为 ROLLBACK_FAILED，需人工检查或独立强停确认。
6. 启动方案页面展示真实服务状态和编排历史。CLI 通过桌面使用的私有 UDS Core 查询和控制。

桌面将工作区称为“启动方案”；Core 和 CLI 沿用 workspace 标识。

工作区支持 1–64 个入口服务，最多展开 128 个服务；拒绝自依赖、重复依赖、缺失引用和循环。入口顺序用于无依赖项的确定排序。保存不会执行命令；服务就绪和日志仍使用 Phase 2 runner。

## CLI

CLI 是桌面的终端入口，供开发者、脚本或编程助手复用已保存的配置和运行记录。

支持内置 CLI 的新版 macOS 应用可直接执行 `/Applications/DevNook.app/Contents/MacOS/devnook-desktop --help`。应用包用 `Contents/Info.plist` 的布尔标记 `DevNookEmbeddedCLI` 声明这项能力。下列示例用源码构建的独立 CLI，也可将可执行文件替换为支持内置 CLI 的应用路径。

```sh
pnpm build:cli
./target/debug/devnook --help
./target/debug/devnook project list
./target/debug/devnook project scan /absolute/project/root
# 使用扫描结果中的 scan id 和选定的 candidate id，不会自动导入所有项目
./target/debug/devnook project import <scan-id> <candidate-id> --yes
./target/debug/devnook project register /absolute/reports --name Reports --category Data --type STATIC --framework HTML --yes --json
./target/debug/devnook project page list <project-id> --json
./target/debug/devnook project page save <project-id> --name Dashboard --file reports/dashboard.html --yes --json
./target/debug/devnook project page save <project-id> --name Docs --service <service-id> --path '/docs?view=api#reference' --yes --json
./target/debug/devnook project page open <project-id> <page-id> --yes --json
./target/debug/devnook project page remove <project-id> <page-id> --yes --json
./target/debug/devnook service list
./target/debug/devnook service status <service-id>
./target/debug/devnook service start <service-id> --yes
./target/debug/devnook service restart <service-id> --yes
./target/debug/devnook service stop <service-id> --yes
./target/debug/devnook service logs <service-id> --limit 100 --query READY
./target/debug/devnook service history <service-id>
./target/debug/devnook ports
./target/debug/devnook ports inspect 8080
./target/debug/devnook workspace list
./target/debug/devnook workspace start <workspace-id> --yes
./target/debug/devnook workspace stop <workspace-id> --yes
./target/debug/devnook workspace history <workspace-id>
```

服务 start/restart 返回创建的运行实例，不等待最终 READY；后续使用 status 查询。工作区命令默认等待编排完成。

全局 `--json` 输出单行 JSON，预览和诊断写 stderr。写操作在终端交互中输入 `yes`，非交互必须提供 `--yes`。失败以非零状态退出；工作区等待失败仍输出运行记录，再返回失败状态。`workspace start/stop --no-wait` 返回运行 ID 后由 Core 继续执行，后续用 status/history 查询。

### 显式登记与项目快捷页面

- `project register` 接受已存在的绝对目录，也可用于只有脚本或 HTML 的目录。可选 `--name`、`--category`、`--type` 和可重复的 `--framework`。类型可选 `NODE`、`JAVA`、`PYTHON`、`RUST`、`GO`、`DOTNET`、`PHP`、`RUBY`、`DART`、`SWIFT`、`CPP`、`STATIC`、`UNKNOWN`。未指定类型的新档案默认 `UNKNOWN`。重复登记复用项目 ID，仅更新明确提供的非空字段，保留已有偏好、组件与页面。登记只读取目录元数据，不创建或启动服务。桌面也可在“扫描项目”中登记当前目录。
- `project page save` 需在 `--file` 与 `--service … --path …` 中选择一种。HTML 路径必须相对于项目目录，文件后缀支持 `.html` / `.htm`，路径各级禁止符号链接。服务须属于当前项目且未归档，页面路径从单个 `/` 开始，支持 query 和 fragment。可用 `--id <page-id>` 编辑指定页面，`--description <text>` 保存说明。省略 `--id` 时，相同类型、路径和服务的页面会复用现有 ID。每个项目最多 32 条页面。
- `project page list` 返回页面数组。登记、保存与删除返回项目 JSON，打开返回 `{"opened":"…"}`。登记、保存、删除与打开均在 stderr 显示预览，非交互时需要 `--yes`。打开时重新核验 HTML 文件，或重新核对服务当前真实监听及进程身份。服务未运行或未监听会返回错误，需先独立启动服务。
- 登记、保存、删除和打开仅供本机桌面应用与 CLI 使用。连接缺少这些写操作的旧 v10 Core 时，CLI 与桌面会显示兼容性提示。

### 服务与工作区配置

`service save <file>` 读取 `ServiceSave` JSON（definition 与 secret_values）；`workspace save <file>` 读取 WorkspaceGroup JSON。配置文件上限 128 KiB；新增对象 id/revision 为空，时间为 0，更新对象需保留返回的 revision。含真实敏感值的本地输入文件不得提交，推荐通过 GUI 填入 Keychain。工作区 JSON 示例：

```json
{
  "id": "",
  "name": "产品开发环境",
  "description": "数据库就绪后启动 API 和 Web",
  "service_ids": ["registered-web-service-id"],
  "revision": "",
  "created_at": 0,
  "updated_at": 0
}
```

默认数据目录 `~/Library/Application Support/com.devnook.desktop`，与桌面相同。独立 CLI 和应用内置 CLI 均可用 `--data-dir <absolute-path>` 或 `DEVNOOK_DATA_DIR` 连接隔离目录。没有修改全局 PATH、创建 CLI 符号链接或安装 LaunchAgent；可按需使用可执行文件的绝对路径。Debug GUI 支持相同环境变量，Release GUI 固定使用应用私有目录。

### 通过 Skill 登记单个项目

在桌面「AI 集成」或扫描弹窗的 AI 页安装内置 [devnook-register](../skills/devnook-register/SKILL.md)。目标仅限当前用户的 `~/.codex/skills/`、`~/.claude/skills/` 和 `~/.agents/skills/` 下的 devnook-register。安装不访问网络，不修改助手配置。版本与运行文件都匹配才显示已安装。链接、未知目录和较新版本不覆盖。更新前复核文件指纹，原目录通过原子交换保存在对应客户端目录的 devnook-backups 下。助手需要 Node.js 20+。

助手使用 `--inspect` 核对已有配置和候选，再用 `--plan - --dry-run` 创建一次性预览。内置登记指令授权助手自行核实并用 `--apply --plan-id` 保存。用户选择桌面确认时，助手在预览后停下。GUI 在页面可见期间查询摘要，展开具体项目时由 Core 重算差异并核对版本。确认只接受该预览的审阅凭据，不能携带另一份清单。保存和丢弃都会使原编号失效。预览过期、后台重启、清单被淘汰或数据变化时请重新预览。隐藏窗口暂停查询。

终端模式在获得写入授权后用 `--apply --plan-id <plan_id>` 写入。编号 180 秒内一次有效，重复登记跳过不变项，不自动启动。参数与示例见 [CLI 与清单字段](../skills/devnook-register/references/cli-and-schema.md)。

脚本可使用独立 CLI，也可自动发现系统或用户「应用程序」目录中带内置 CLI 标记的 DevNook。安装在其他位置时，可用 `--cli` 或 `DEVNOOK_CLI` 指向本机可执行文件的绝对路径。脚本跳过缺少标记的旧版应用包。

新版 CLI 提供 `project inspect --path .`、`registration preview --file <file|->` 和 `registration apply --plan-id <plan_id> --yes`。CLI 与后台均需支持这三个操作。Skill 2.5.1 可识别 `link_suggestions` 并在清单中传入 `links` 补齐空白外部地址。旧 Core 缺少此字段时仍可单独登记服务。若后台不兼容，保留现有服务，待正常空闲退出后再使用新版。不要回退到逐项写入。部分失败时查看 JSON 中的 `completed`、`failed_step` 和 `remaining`，重新盘点和预览后再继续。

### 指定多项目同步

适用于已登记项目的服务补漏和修正。在「AI 集成 → 多项目同步」跨目录选择项目，把指令交给加载了 devnook-register 2.5.1 的助手。仅处理指令列出的项目。尚未登记的项目请先单独接入。

1. 助手用 `--inspect-projects -` 从标准输入读取绝对路径数组，按已登记路径逐项盘点，跳过不可访问或未登记的路径。只读核对入口，不扫描共同父目录，不执行项目命令。
2. 用 `--sync - --dry-run` 预检[指定项目清单](../skills/devnook-register/references/cli-and-schema.md#指定项目同步)。`paths` 保留原路径，`plans` 按项目列出 `project.path`、`services`、可选的 `links` 和 `review`。每批最多 512 个路径，服务、链接和待核实条目合计最多 512 个，清单上限 240 KiB。CLI 使用 `registration preview --sync --cli-apply --file -`，有可保存项时签发一次性 `batch_id`。
3. 新服务提供名称、运行类型和启动信息。更新服务必须带本项目的 ID 和当前版本，只能修正可执行文件、参数、工作目录、预期端口和就绪条件。仅提交 ID 和版本可标明已核实且保持原样。未提交的服务不计入保留数，也不会被删除。个人命名、环境和依赖保持原样。
4. 助手用 `--apply --batch-id` 保存预检通过的差异。Core 逐服务核验目录和版本，保存后回读。保留、待核实和受阻项不进入写入队列。版本变化时先重新盘点。一次失败不影响其他服务。
5. 如果用户主动要求桌面审阅，使用 `--sync -` 投递到「批量登记」，由用户选择。两条路径的凭据独立，预览或上次处理后 5 分钟内有效。

### 目录批量接入

选择「AI 集成 → 批量接入」并选取父目录。选择目录仅生成指令，发送前可以检查路径和范围。AI 助手需能访问目标目录，项目文件的处理方式取决于所用助手。桌面生成的批量指令使用 `--batch - --dry-run` 预检，随后 `--apply --batch-id` 保存核实的新增项。以下步骤适用于主动指定桌面审阅的任务。

1. Skill 2.5.0 使用 `--scan <root>` 获取候选，使用 `--offset 0 --limit 5` 分组核实已有配置、组件路径、草稿和入口证据。独立扫描沿用 Core 默认识别与剪枝规则，可能漏掉未声明或藏在剪枝子树内的项目。注意核对扫描警告和未纳入列表。
2. 助手用 `--batch - --desktop` 提交 [JSON 批量清单](../skills/devnook-register/references/cli-and-schema.md#目录批量登记)。Core 再扫描并按真实路径核对，仅接受候选中的项目。每批最多 512 个项目、240 KiB。需要改动已有条目时阻止该项目，修正另走单项目流程。没有可新增项时助手只报告结果。
3. 在「批量登记」查看批次，逐项核对差异。可登记项默认全选，搜索支持按名称或路径过滤，全选与取消全选只影响当前结果。确认按钮上的数量包含被过滤的已选项。确认后范围固定，不能追加项目。每项写入前核对目录身份与配置，写入后回读。失败不会阻止其余项目。
4. 暂停、切页或隐藏窗口后，当前项目可完成，后续项目等待继续。返回「查看进度」核对结果。通信中断时刷新预览，以上次回执为准。继续时只处理已勾选且未尝试的项目。失败或部分保存的项目需核对已保存项并另行预览。丢弃后已保存的配置仍保留。
5. 本地引擎在内存中保存最多 8 个桌面批次，预览生成后或每个项目处理后有效期 300 秒。预览过期、本地引擎重启或主动丢弃后需重新盘点。关闭已完成的批次可释放名额。

桌面模式使用 CLI `registration preview --batch --desktop --file -`，只投递预览，助手没有写入编号。常规接入按用户授权使用 CLI 预检与写入。两种模式独立，同一清单只提交一次。旧版本不支持时不要自动降级写入。

## 托管后交给 AI 继续管理

托管后可以用桌面或本机 CLI 管理已保存的服务。先用 `devnook service list` 核对服务 ID，再按 CLI 确认流程执行查询、启停或重启。

外部实例与已保存配置保持独立。可从现有配置的“切换为托管…”选择外部实例，或从外部入口选择已有配置后预览；无需重新保存或新建。预览中只读展示旧 PID，点击“停止旧实例并以托管方式重启”独立确认；Core 仍复核进程身份、短期令牌和配置版本。切换会先正常停止旧实例，再启动新实例，有短暂中断。普通启动不会停止外部实例，端口冲突继续阻断。

把新的维护方式告知原 Codex / IDE 会话，避免它再次执行旧启动命令。CLI 按本机用户权限执行，非交互 `--yes` 仅适用于已明确授权的操作。

## MCP 接入

v0.1.11 移除了桌面 MCP 接入入口和 CLI 的 `mcp serve` 子命令。项目登记入口为「AI 集成」，终端管理通过本机 CLI。旧版适配与授权流程见 [v0.1.10 使用说明](https://github.com/Acorn2/devnook/blob/v0.1.10/docs/PHASE-3.md#mcp-接入)。

## 持久化与升级

- SQLite v3：新增 workspace_groups / workspace_runs、agent_grants / access_audits；服务 JSON 增加有默认值的 dependencies 与 workspace_run_id，旧配置/历史可以读取。
- 升级已有 v2 前使用 VACUUM INTO 创建 `devnook.phase2-backup.db`；原项目、服务和日志保留。迁移在事务内完成，备份失败停止迁移。v1 升级沿用 Phase 1 备份。
- 运行归属在启动 runner 前保存；Core 中断后即使工作区 owned_run_ids 尚未更新，仍按 service_runs.workspace_run_id 找回。只回滚旧的未完成任务，不继续执行未完成启动链。
- 当前 UDS 协议为 v10（运行入口分类与项目服务展示），SQLite 保持 v3；拒绝不兼容旧 Core。升级前正常停止旧服务并关闭旧应用和 CLI 客户端，等待空闲 Core 退出后再启动新版。不会自动终止未知或仍托管服务的旧 Core。不得将旧版本应用连接已迁移数据库；回退需使用备份并先确认所有相关运行已停止，保留当前数据库副本。
- Core 在有编排任务或活动服务时保持运行，空闲 5 分钟可退出。工作区 READY 表示启动编排已完成；后续健康退化由各服务实时状态显示。

## 验证记录

已执行自动验证：`pnpm test`（30 passed；5 个 ignored 仅是被业务测试单独调用的子进程 fixture）、`pnpm check:rust`、`pnpm build`、`pnpm build:cli`、格式检查、macOS debug .app 打包。浏览器工作区/Agent 页面在 375 / 768 / 1024 / 1440 宽度无横向溢出且禁止写入；已打开隔离原生应用确认连接 Core 与新导航。原生自动化检测到用户接管窗口后停止，因此原生新建工作区/启动确认/授权表单未完成手动验收；后端闭环已有真实进程与 stdio 集成测试覆盖。未签名、公证或发布。

新增测试验证：真实延迟日志就绪后才启动下游、拓扑闭包、循环/缺失依赖、复用与回滚归属、取消与并发预留、旧预览失效、后来手动重启保留、回滚失败不强杀、v2 备份与旧 JSON 兼容；CLI 真实子进程与共享状态、错误码、日志；MCP stdio 初始化/通知/错误/schema、旧协议版本输出兼容、只读、授权范围/令牌归属/撤销/配置变化、受限扫描与导入；实际终止测试 Core 后的安全回滚与既有服务保留。

未覆盖：Intel/macOS 12 真机、真实 Keychain 交互、各个外部 MCP 客户端的安装与配置 UI。没有修改用户真实数据库或真实客户端配置。
