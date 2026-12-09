# DevNook CLI 与登记清单

## 从 GitHub 安装 Skill

从 [DevNook 开源仓库](https://github.com/Acorn2/devnook) 克隆或下载源码，将整个 [`skills/devnook-register`](https://github.com/Acorn2/devnook/tree/main/skills/devnook-register) 目录复制到客户端的用户 Skill 目录。Codex 可使用 `~/.agents/skills/devnook-register`。如果客户端已配置扫描 `~/.codex/skills/`，也可使用 `~/.codex/skills/devnook-register`。其他支持 Agent Skills 的客户端请选择其配置的 Skill 目录。

## CLI 定位和操作

脚本使用 Node.js 20+，按以下顺序定位 CLI。

1. `--cli <path>`
2. `DEVNOOK_CLI`
3. `PATH` 中的 `devnook`
4. 当前 Skill 所属仓库的 `target/release/devnook`、`target/debug/devnook`
5. macOS 的 `/Applications/DevNook.app/Contents/MacOS/devnook-desktop`、`~/Applications/DevNook.app/Contents/MacOS/devnook-desktop`

应用包内的候选只有在同包 `Contents/Info.plist` 声明 `DevNookEmbeddedCLI` 为布尔 `true` 时才会执行。缺少标记的应用会跳过。显式指定的路径不可执行或缺少包内标记时直接报错。请使用包含 `project register` 和 `project page` 的 CLI。源码可通过 `pnpm build:cli` 构建独立二进制 `target/debug/devnook`。

`--plan <file|->` 必填，每份清单只对应 `project.path` 指向的一个项目。`-` 从 stdin 读取 JSON。`--dry-run` 为默认选项，`--apply` 执行登记。可用 `--data-dir <absolute-path>` 指定数据目录，省略时使用 CLI 自身的 `DEVNOOK_DATA_DIR` 或桌面默认目录。开发与测试必须显式指定隔离目录。

脚本通过 `execFileSync` 参数数组调用这些 CLI 入口：

```sh
devnook status --json
devnook project list --json
devnook service list --json
devnook workspace list --json
devnook project page list <project-id> --json
devnook project register <abs-path> --name <name> --category <category> --type <type> --framework <framework> --yes --json
devnook service save <file> --yes --json
devnook workspace save <file> --yes --json
devnook project page save <project-id> --name <name> --file <relative-html> --description <text> --yes --json
devnook project page save <project-id> --name <name> --service <service-id> --path <relative-url> --description <text> --yes --json
```

`project register` 的元数据参数按需提供，`--framework` 可重复。`project page save` 更新既有页面时可传 `--id <page-id>`。登记及页面保存返回项目对象，项目 ID 和 `canonical_path` 在顶层，页面在 `pages`。`service list` 每条记录的配置位于 `definition`。`service save` 读取 `{ "definition": { … } }` 并返回服务定义，`workspace save` 读取并返回含 `service_ids` 的工作区对象。CLI 要求配置文件不超过 128 KiB。

预览先验证清单，再检查 Core 连通性并读取现有记录。CLI 握手可能初始化或唤起目标数据目录的 Core，预览本身只调用查询命令，不检查外部端口监听或干预外部进程。连通的旧 v10 Core 仍可能缺少登记写入操作。有多个同名匹配时，预览会要求提供明确 ID。

写入顺序为项目、依赖优先的服务、启动方案和页面。成功后再次读取列表核对结果。各条保存由 Core 分别提交，失败会立即停止，先回读和预览再重试。复跑复用身份，服务和启动方案每次保存会更新 `revision`，Core 仍会拒绝更新正在运行的配置或过期版本。

仅在用户明确要求删除指定页面时调用：

```sh
devnook project page remove <project-id> <page-id> --yes --json
```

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
- `project_type` 可选 `NODE`、`JAVA`、`PYTHON`、`RUST`、`GO`、`DOTNET`、`PHP`、`RUBY`、`DART`、`SWIFT`、`CPP`、`STATIC`、`UNKNOWN`。省略时新项目为 `UNKNOWN`。

### 服务

- `name`、`runtime_type`、`executable` 为必填字符串。服务名去除首尾空白后须非空，原值最多 160 UTF-8 字节。运行类型为 `NODE`、`PYTHON`、`JAVA` 或 `OTHER`。命令非空，最多 8192 UTF-8 字节。`args` 为字符串数组，最多 256 项，合计最多 65536 UTF-8 字节。命令和参数禁止 NUL 与疑似明文凭据。只有显式 `shell_mode: true` 才把 `executable` 视为完整 Shell 命令，此时 `args` 必须为空。
- `working_directory` 默认 `.`，可传相对项目根目录的路径或绝对路径。解析后的真实目录必须在项目内。登记不运行命令，也不检查应用运行时的依赖是否已安装。
- `environment` 为普通变量名到字符串值的对象。`secret_keys` 为敏感变量名数组，和普通变量合计最多 100 项。名称符合 `[A-Za-z_][A-Za-z_0-9]{0,99}`，两处不能重名。普通值最多 4096 UTF-8 字节，禁止 NUL 和疑似明文凭据。变量名不分大小写包含 `TOKEN`、`PASSWORD`、`PASSWD`、`SECRET`、`API_KEY`、`PRIVATE_KEY`、`AUTHORIZATION`、`AUTH`、`COOKIE`、`ACCESS_KEY`、`CREDENTIAL`，或以 `_KEY` 结尾时，只能放入 `secret_keys`。清单禁止 `secret_values`。
- 更新时省略 `secret_keys` 会保留已有键。显式列表中已有的键由 Core 复用，尚无已保存值的新键输出到 `warnings`，待用户通过 GUI 添加键名并将真实值填入 Keychain。Core 保存时会从上一个配置版本读取每个未附新值的键，无法先保存一个没有值的 Keychain 项。
- `expected_ports` 为 1–65535 的整数数组。最多 32 项，`PORT` / `HTTP` 就绪检查时 Core 会在去重前追加一个端口，因此清单最多传 31 项。`dependencies` 为托管启动依赖，默认空。填写的服务必须由 DevNook 启动并达到 `READY`，适用于需要 DevNook 编排的启动顺序。
- `readiness.kind` 可为 `PROCESS`（默认）、`PORT`、`HTTP`、`LOG_PHRASE`。端口检查需要有效 `port`。HTTP 检查用 `url`，只接受无凭据、无片段的 loopback HTTP 地址，例如 `http://127.0.0.1:8000/health`。日志检查用非空 `phrase`，最多 4096 UTF-8 字节且不能带换行。超时 `timeout_seconds` 为 1–300 秒（默认 30），间隔 `interval_ms` 为 100–5000 毫秒（默认 500），宽限期 `grace_ms` 为 100–10000 毫秒（默认 500）且不能长于超时。停止宽限 `stop_grace_seconds` 为 1–30 秒（默认 5），`log_limit_kb` 为 64–10240 KiB（默认 1024）。
- 同项目服务按精确名称匹配，或用可选 `id` 指向本项目的既有服务。配置中未提供的普通字段使用本节默认值，环境变量、预期端口和依赖默认空。更新需明确列出要保留的普通配置。

### 启动方案和服务引用

- `workspaces[].name` 必填，最多 160 UTF-8 字节。`description` 可省略，最多 2048 UTF-8 字节。`services` 为 1–64 个不重复的入口服务，依赖自动展开为最多 128 个服务。工作区名称在当前 DevNook 数据目录内全局匹配，或用可选 `id` 指向既有工作区。更新只允许匹配入口全部属于本项目的工作区。同名工作区包含其他项目时，使用本项目独有的名称。
- `services[].dependencies`、`workspaces[].services` 及 `pages[].service` 支持清单内的服务名或本项目已存在的 `service_id`。既有服务 ID 来自 `devnook service list --json` 的 `definition.id`。依赖展开逐层核对项目归属，发现跨项目引用时在写入前报错。脚本也校验重复、缺失和循环。

### 快捷页面

- 每个项目最多 32 条。`name` 必填且去除首尾空白后最多 80 字符，`description` 可省略，最多 160 字符。`relative_path` 最多 512 UTF-8 字节，禁止反斜杠和控制字符。
- `LOCAL_HTML` 用于能直接打开的独立 HTML 报告或可视化页面。其 `relative_path` 必须是项目内的 `.html` / `.htm` 普通文件，扩展名大小写不限。路径段禁止为空、`.`、`..` 或符号链接。此类页面没有 `service`。
- `SERVICE_PATH` 用于需要前端或后端提供 HTTP 的页面，例如 `/docs`、依赖同源 API 的 `/dashboard.html`，或在 `file://` 下受 CORS 限制的入口。提供 `service`，路径从单个 `/` 开始，可含 query 或 fragment。路径中禁止出现 `://`、空白和凭据参数。
- 不带 `id` 时按 `(kind, relative_path, service_id)` 匹配已有页面。需要改变已有页面的目标时，明确给出 `id`。
