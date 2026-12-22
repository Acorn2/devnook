# DevNook CLI 与登记清单

## 安装与更新

在支持桌面审阅的 DevNook 中打开「AI 集成」，按客户端选择安装。应用使用内置文件，更新会把旧目录保存在对应客户端根目录的 devnook-backups 下。链接安装由源目录管理。若旧版应用没有这个入口，可手动复制下述目录。

## 从 GitHub 安装 Skill

从 [DevNook 开源仓库](https://github.com/Acorn2/devnook) 克隆或下载源码，将整个 [`skills/devnook-register`](https://github.com/Acorn2/devnook/tree/main/skills/devnook-register) 目录复制到客户端的用户 Skill 目录。Codex 可使用 `~/.agents/skills/devnook-register`。如果客户端已配置扫描 `~/.codex/skills/`，也可使用 `~/.codex/skills/devnook-register`。其他支持 Agent Skills 的客户端请选择其配置的 Skill 目录。

## CLI 定位和操作

脚本使用 Node.js 20+，按以下顺序定位 CLI。

1. `--cli <path>`
2. `DEVNOOK_CLI`
3. `PATH` 中的 `devnook`
4. 当前 Skill 所属仓库的 `target/release/devnook`、`target/debug/devnook`
5. macOS 的 `/Applications/DevNook.app/Contents/MacOS/devnook-desktop`、`~/Applications/DevNook.app/Contents/MacOS/devnook-desktop`

应用包内的候选只有在同包 `Contents/Info.plist` 声明 `DevNookEmbeddedCLI` 为布尔 `true` 时才会执行。缺少标记的应用会跳过。显式指定的路径不可执行或缺少包内标记时直接报错。Skill 2.0 需要同时支持 `project inspect` 和 `registration` 的 CLI 及 Core。包内标记只表示包含 CLI，不能证明版本兼容。源码可通过 `pnpm build:cli` 构建独立二进制 `target/debug/devnook`。

### 指定项目同步

Skill 2.5.1 及配套的 CLI 和 Core 支持核实后直接保存指定项目的配置。路径与标识来自当前任务。按独立参数传递路径。

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --inspect-projects -
```

stdin 传入绝对路径数组，例如 `["/Projects/alpha","/Clients/beta"]`。脚本只按项目库中匹配的路径逐项调用 inspect。结果中的 `services` 包含已登记服务和版本，`drafts` 是启动建议。检查 `incomplete`、`warnings` 和每个项目的 `error`。错误或范围不完整时不要认定现有配置失效。

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --sync - --dry-run
```

示例 stdin。将示例标识替换为同一项目刚盘点到的值。

```json
{
  "paths": ["/Projects/alpha", "/Clients/beta"],
  "plans": [
    {
      "project": {"path": "/Projects/alpha"},
      "links": {},
      "services": [
        {"id":"<Web ID>", "revision":"<Web revision>", "args":["run","dev:local"], "working_directory":"web"},
        {"id":"<API ID>", "revision":"<API revision>"}
      ],
      "review": ["Admin"]
    },
    {
      "project": {"path": "/Clients/beta"},
      "services": [
        {"name":"Worker", "runtime_type":"NODE", "executable":"node", "args":["worker.js"]}
      ]
    }
  ]
}
```

- 单批最多 512 个路径、合计 512 个服务、链接和待核实条目、240 KiB。路径不能重复。一个项目只提交一份，未提交的路径在 `excluded` 中列出。未经核实的服务不要标为保留。未提供的服务保持原样，不计入已核实的数量。
- 更新必须带 `id` 和 `revision`，仅允许 `executable`、`args`、`working_directory`、`expected_ports`、`readiness`。省略的启动字段保留，数组字段传完整新值。没有可靠证据时请保留已有设置，特别注意 PORT 就绪条件是否还指向旧端口。新增服务使用 `name`、`runtime_type`、`executable` 和必要的启动字段。需要变更名称、环境、依赖或方案时单独说明。
- `--sync - --dry-run` 返回 `mode: sync` 与 `desktop: false`。有可保存项时返回一次性 `batch_id`。授权范围与差异一致后执行 `--apply --batch-id "<batch_id>"`。保存结果的 `index` 对应预检中的序号。按服务核对回读，`keep`、`review` 和 `blocked` 没有写入项。
- 用户主动选择桌面审阅时使用 `--sync -`。`desktop: true` 表示已核实的差异可以在桌面选择。此模式没有 CLI 写入编号。

### 补齐代码仓库与成品主页

Skill 2.5.1 通过 `inspect` 返回的 `link_suggestions` 识别支持链接补齐的 Core。支持时，在单项目或批量中的项目清单添加可选字段 `links`。

```json
{
  "project": {"path": "/Projects/alpha"},
  "links": {"homepage_url": "https://product.example.org"},
  "services": []
}
```

- `links: {}` 使用本地 Git 远端与清单识别地址。可选 `repo_url`、`homepage_url` 提供本项目有证据的 HTTP(S) 地址。省略 `links` 时不补齐既有档案。
- Core 只填空白且未被手动清空的字段。主页不能使用环回地址，也不会和代码仓库重复。URL 不接受用户名、密码或常见凭据参数。
- 未绑定任何服务的链接清单也能保存。多项目同步每个项目的链接为独立条目，排在同项目服务之后。`preview.actions.project.changes` 展示变化，保存报告的 `project` 回读最终地址。
- 旧 Core 没有此字段时，省略 `links` 并说明链接能力尚不可用。无效地址或配置变化时核对证据后再生成预览。

### 目录批量登记

适用于 Skill 2.3.0 及支持批量操作的 CLI 和 Core。示例中的路径是占位符。始终按独立参数传递路径，禁止把目录名或项目内容拼进可执行的 Shell 文本。

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --scan "/Projects"
node "<skill-dir>/scripts/apply-registration.mjs" --scan "/Projects" --offset 0 --limit 5
```

第一条返回 `root`、`candidates`、`total`、`incomplete` 和 `warnings`。使用规范绝对路径，不能跨符号链接。第二条重新扫描，对这一组候选补充单项目 `inspect` 结果或 `error`。按 `next_offset` 继续直到 null，组大小为 1–20。检查总数和路径是否变化，不能依赖位置匹配。扫描遵循 DevNook 的项目识别规则，不保证覆盖所有子目录。

每个项目使用下方的单项目结构，一条路径只提交一次。新项目默认采用扫描得到的类型、框架和组件。已登记的项目可省略已有服务，提交 `project.path` 和新增服务。工作目录相对于所属项目。只有得到明确授权才纳入页面和启动方案。预览清单示例需用实际扫描结果和已核实的命令替换。

```json
{
  "root": "/Projects",
  "plans": [
    {"project": {"path": "/Projects/site"}, "services": [
      {"name": "Web", "runtime_type": "NODE", "executable": "npm", "args": ["run", "dev"]}
    ]},
    {"project": {"path": "/Projects/api"}, "services": [
      {"name": "API", "runtime_type": "PYTHON", "executable": "python3", "args": ["app.py"]}
    ]}
  ]
}
```

#### 桌面勾选与续接

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --batch - --desktop
```

同一份清单只投递一次。每批 1–512 项，JSON 最多 240 KiB。按下方字段解释 `summary` 和 `results`。桌面模式没有 CLI 写入编号。仅在 `summary.ready > 0` 时有桌面批次。若旧版本不支持该操作，说明尚未保存，不能自动改成对话内写入。

在同一数据目录的 DevNook 主窗口查看批次。用户可以筛选、展开差异和勾选项目。确认时锁定选择，已处理项目保留回执。暂停会等待当前项目完成。中断时回到「批量登记 → 查看进度」，核实已保存项，再继续处理原选择中尚未尝试的部分。初次预览及每项处理后有效期 300 秒。退出本地引擎或过期后，预览失效。丢弃不会撤销已保存项。失败和部分保存需单独重新盘点。

#### 助手保存

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --batch - --dry-run
```

- 单批 1–512 份清单，JSON 最多 240 KiB。超限先报告并协商缩小范围。没有可提交项时直接汇报。
- 用 `results[].index` 对应从 0 开始的清单序号。`ready` 表示预览有新增，展示 `preview.actions`、`plan_summary` 和 `warnings`。`keep` 无需写入。`blocked` 表示这份清单有冲突、需要更新或校验失败。`excluded` 列出未进入 Core 清单的候选，重复和范围外的清单也会标为 blocked，按路径核对，不能简单相加。
- 有新增项时会签发一次性 `batch_id`，初始有效期 300 秒。核对预检差异与本次写入授权后执行下一条。该编号仅用于本次会话。

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --apply --batch-id "<batch_id>"
```

批次按项目依次保存，单项失败会继续其他项目。即使退出码非零也读取 stdout JSON。按路径核对 `results` 的 `complete`、`partial` 和 `failed` 以及各项 `completed`、`failed_step`、`remaining`。若 `interrupted` 非空，未返回结果的项目状态未知，重新盘点再预览剩余项。不得自动回滚、重试写入或改用单项目命令。

### 单项目登记的三个步骤

脚本通过参数数组调用 CLI。所有步骤应使用同一台机器、同一 CLI 和同一数据目录。脚本可传 `--data-dir <绝对路径>`，省略时使用 CLI 的 `DEVNOOK_DATA_DIR` 或桌面默认目录。测试必须显式指定隔离目录。握手可能唤起 Core，不能用终止旧 Core 或停服务的方式切换版本。

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --inspect .
node "<skill-dir>/scripts/apply-registration.mjs" --plan plan.json --dry-run
# 对已授权的差异执行保存
node "<skill-dir>/scripts/apply-registration.mjs" --apply --plan-id "<plan_id>"
```

用户选择在桌面确认时，只运行前两条命令。打开同一后台的「AI 集成」或扫描弹窗中的 AI 页，在登记预览列表选择项目。桌面确认和 CLI 写入共用同一预览，任何一端完成保存或用户丢弃后都不能再次使用。不要把预览编号或内部确认凭据粘贴给用户。

对应的原生 CLI 命令如下。任选一种入口完成流程。

```sh
devnook --json project inspect --path .
devnook --json registration preview --file plan.json
devnook --json --yes registration apply --plan-id "<plan_id>"
```

- `--inspect` 不导入项目。返回规范路径、已有配置和版本、扫描证据及启动草稿。只检查本项目，混合方案标记 `mixed`，只列当前项目入口。若 `incomplete` 为真，需核对遗漏目录。
- `--plan -` 或 `--file -` 从 stdin 读取。单次清单上限 240 KiB，合并后的单个服务保存请求最多 128 KiB。预览返回 `plan_summary`、`actions`、`warnings`、`plan_id` 和 `expires_in_seconds`。操作分为 `create`、`update` 和 `keep`。`changes` 展示改动前后，环境变量只显示键名。`new:0` 等仅供这次预览关联，不能用作后续 ID。
- 2.0 不支持旧的 `--plan … --apply`。写入只接受当前 Core 签发的一次性编号，180 秒内有效。后台重启、预览被挤出缓存或已使用都会失效。重新预览后须核对变化。同一项目元数据、页面、服务版本或目标方案发生变化可能阻止写入。
- Core 依次保存项目、依赖优先的服务、启动方案、页面并回读。跳过 keep，既有服务与方案版本保持不变。正在运行的服务不允许改写。
- `status` 为 `complete`、`partial` 或 `failed`。后两者退出码非零，stdout 仍有 JSON 报告，含 `completed`、`failed_step`、`remaining` 和 `error`。已完成部分不会自动回滚。预检拒绝时没有开始写入，错误在 stderr。通信异常或回读失败时重新 inspect 确认实际状态。

### 只修正已有命令

```json
{
  "project": { "path": "/abs/path/to/project" },
  "services": [
    { "id": "<inspect 返回的服务 ID>", "args": ["-m", "uvicorn", "src.main:app"] }
  ]
}
```

此例只替换 Python 服务的参数。省略的可执行文件、目录、端口、依赖、环境变量和就绪策略保持原值。合并后仍需符合 Core 校验。移除页面属于独立操作，必须由用户明确指定目标并授权。

## 清单对象及字段

下面是脚本的输入 JSON。仅 `project` 必填，省略的集合视为空数组。脚本仅处理清单中列出的对象。值和路径以 UTF-8 表示，字段上限中的“字符”按 Unicode 码点计数。

```json
{
  "project": {
    "path": "/abs/path/to/project",
    "name": "my-project",
    "category": "AI 工具",
    "project_type": "PYTHON",
    "frameworks": ["FastAPI", "Vue"]
  },
  "services": [
    {
      "name": "API 后端",
      "runtime_type": "PYTHON",
      "executable": "/abs/path/to/project/.venv/bin/uvicorn",
      "args": ["app.main:app", "--host", "127.0.0.1", "--port", "8000"],
      "shell_mode": false,
      "working_directory": "backend",
      "environment": { "PYTHONUNBUFFERED": "1" },
      "secret_keys": ["OPENAI_API_KEY"],
      "expected_ports": [8000],
      "dependencies": [],
      "readiness": {
        "kind": "PORT",
        "port": 8000,
        "timeout_seconds": 30,
        "interval_ms": 500,
        "grace_ms": 500
      },
      "stop_grace_seconds": 5,
      "log_limit_kb": 1024
    },
    {
      "name": "Vue 前端",
      "runtime_type": "NODE",
      "executable": "pnpm",
      "args": ["dev", "--port", "5173"],
      "working_directory": "frontend",
      "expected_ports": [5173],
      "dependencies": ["API 后端"],
      "readiness": { "kind": "PORT", "port": 5173 }
    }
  ],
  "workspaces": [
    {
      "name": "my-project 全栈联调",
      "description": "先启动后端 API，就绪后启动 Vue 前端",
      "services": ["Vue 前端"]
    }
  ],
  "pages": [
    {
      "name": "离线数据报告",
      "kind": "LOCAL_HTML",
      "relative_path": "reports/summary.html",
      "description": "双击可看的离线汇总图表"
    },
    {
      "name": "API 文档",
      "kind": "SERVICE_PATH",
      "service": "API 后端",
      "relative_path": "/docs",
      "description": "Swagger 接口文档"
    }
  ]
}
```

### 项目

- `path` 为真实存在的绝对目录，目录本身不能是符号链接。脚本使用规范化的 `canonical_path` 匹配项目。Core 保留已有项目 ID、收藏、默认应用、组件和未修改的页面。
- 可选的 `name`、`category` 分别最多 160、80 UTF-8 字节。`frameworks` 为字符串数组，最多 16 项，每项最多 40 字符。Core 仅更新明确提供的非空元数据。
- `project_type` 可选 `NODE`、`JAVA`、`PYTHON`、`RUST`、`GO`、`DOTNET`、`PHP`、`RUBY`、`DART`、`SWIFT`、`CPP`、`STATIC`、`MIXED`、`UNKNOWN`。省略时新项目为 `UNKNOWN`。

### 服务

- 新建或不带 ID 匹配时，`name`、`runtime_type`、`executable` 为必填字符串。服务名去除首尾空白后须非空，原值最多 160 UTF-8 字节。运行类型为 `NODE`、`PYTHON`、`JAVA` 或 `OTHER`。命令非空，最多 8192 UTF-8 字节。`args` 为字符串数组，最多 256 项，合计最多 65536 UTF-8 字节。命令和参数禁止 NUL 与疑似明文凭据。只有显式 `shell_mode: true` 才把 `executable` 视为完整 Shell 命令，此时 `args` 必须为空。
- `working_directory` 默认 `.`，可传相对项目根目录的路径或绝对路径。目录须在当前项目内，不得含上级路径、符号链接、独立子仓库或环境文件目录。登记不运行命令，也不检查应用运行时的依赖是否已安装。
- `environment` 为普通变量名到字符串值的对象。`secret_keys` 为敏感变量名数组，和普通变量合计最多 100 项。名称符合 `[A-Za-z_][A-Za-z_0-9]{0,99}`，两处不能重名。普通值最多 4096 UTF-8 字节，禁止 NUL 和疑似明文凭据。变量名不分大小写包含 `TOKEN`、`PASSWORD`、`PASSWD`、`SECRET`、`API_KEY`、`PRIVATE_KEY`、`AUTHORIZATION`、`AUTH`、`COOKIE`、`ACCESS_KEY`、`CREDENTIAL`，或以 `_KEY` 结尾时，只能放入 `secret_keys`。清单禁止 `secret_values`。
- 更新时始终保留已有密钥引用。尚无已保存值的新键输出到 `warnings`，待用户通过 GUI 添加键名并将真实值填入 Keychain。Core 保存时会从上一个配置版本读取每个未附新值的键，无法先保存一个没有值的 Keychain 项。
- `expected_ports` 为 1–65535 的整数数组。最多 32 项，`PORT` / `HTTP` 就绪检查时 若列表缺少就绪端口，Core 会自动追加，此时清单最多传 31 项。`dependencies` 为托管启动依赖，默认空。填写的服务必须由 DevNook 启动并达到 `READY`，适用于需要 DevNook 编排的启动顺序。
- `readiness.kind` 可为 `PROCESS`（默认）、`PORT`、`HTTP`、`LOG_PHRASE`。端口检查需要有效 `port`。HTTP 检查用 `url`，只接受无凭据、无片段的 loopback HTTP 地址，例如 `http://127.0.0.1:8000/health`。日志检查用非空 `phrase`，最多 4096 UTF-8 字节且不能带换行。超时 `timeout_seconds` 为 1–300 秒（默认 30），间隔 `interval_ms` 为 100–5000 毫秒（默认 500），宽限期 `grace_ms` 为 100–10000 毫秒（默认 500）且不能长于超时。停止宽限 `stop_grace_seconds` 为 1–30 秒（默认 5），`log_limit_kb` 为 64–10240 KiB（默认 1024）。
- 优先按本项目 `id` 匹配，否则核对规范工作目录、可执行文件、参数数组和 Shell 模式。唯一同入口保留原命名，重命名或修正命令请提供 ID。同名异入口、多重匹配、重复目标会阻断。端口不参与身份识别。
- 默认值仅用于新建。更新只提交需要更改的字段。`environment` 按键合并，数组如 `dependencies`、`args`、`expected_ports` 提供时整项替换，清空需显式传空数组。切换就绪类型会清除旧端口、URL 和日志关键字，保留时间参数。修改端口时同步核对命令、预期端口和实际就绪条件。
- 每份清单最多 128 个服务，依赖图也受 128 项展开限制。启动方案和页面省略说明会保留原值，显式空字符串可以清空说明。

### 启动方案和服务引用

- `workspaces[].name` 必填，最多 160 UTF-8 字节。`description` 可省略，最多 2048 UTF-8 字节。`services` 为 1–64 个不重复的入口服务，依赖自动展开为最多 128 个服务。工作区名称在当前 DevNook 数据目录内全局匹配，或用可选 `id` 指向既有工作区。更新只允许匹配入口全部属于本项目的工作区。同名工作区包含其他项目时，使用本项目独有的名称。
- `services[].dependencies`、`workspaces[].services` 及 `pages[].service` 支持清单内的服务名或本项目已存在的 `service_id`。既有服务 ID 来自 inspect 的 `services[].id`。依赖展开逐层核对项目归属，发现跨项目引用时在写入前报错。脚本也校验重复、缺失和循环。

### 快捷页面

- 每个项目最多 32 条。`name` 必填且去除首尾空白后最多 80 字符，`description` 可省略，最多 160 字符。`relative_path` 最多 512 UTF-8 字节，禁止反斜杠和控制字符。
- `LOCAL_HTML` 用于能直接打开的独立 HTML 报告或可视化页面。其 `relative_path` 必须是项目内的 `.html` / `.htm` 普通文件，扩展名大小写不限。路径段禁止为空、`.`、`..` 或符号链接。此类页面没有 `service`。
- `SERVICE_PATH` 用于需要前端或后端提供 HTTP 的页面，例如 `/docs`、依赖同源 API 的 `/dashboard.html`，或在 `file://` 下受 CORS 限制的入口。提供 `service`，路径从单个 `/` 开始，可含 query 或 fragment。路径中禁止出现 `://`、空白和凭据参数。
- 不带 `id` 时按 `(kind, relative_path, service_id)` 匹配已有页面。需要改变已有页面的目标时，明确给出 `id`。
