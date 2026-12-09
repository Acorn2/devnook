---
name: devnook-register
description: >-
  每次盘点一个本地代码项目内的后端服务、前端开发服务、启动方案与 HTML 页面，预览确认后通过 DevNook CLI 幂等登记到 DevNook 桌面工作台。适用于“把项目登记到 DevNook”“把服务和 HTML 写入 DevNook”“更新 DevNook 快捷页面/服务配置”等场景；只写配置与入口，不执行项目代码、不读取 .env、不自动启停服务。
  Also use for “register this project with DevNook” or “save services and HTML pages to DevNook”.
metadata:
  version: '1.0.3'
---

# 登记项目到 DevNook

## 1. 只读盘点

- 每次只处理一个项目。以用户指定的项目绝对目录为根，默认当前项目根目录。项目内的 monorepo 子包属于本次范围。跳过符号链接与独立嵌套仓库，扫描完本项目后再组织登记清单。
- 只读检查 `README.md`、`package.json`、`pyproject.toml`、依赖清单、`Makefile`、应用入口和前端配置。按已确认的入口与端口整理本项目的前端服务、后端服务和 HTML 页面。跳过 `.env`、`.env.*`、私钥及其他凭据文件，禁止执行项目脚本和安装依赖。
- 跨项目服务各自独立：如果项目 B 的前端调用独立项目 A 的后端 API，在项目 B 中操作时只登记 B 自己的前端服务和页面，不触碰项目 A，也不把项目 A 的服务写入 `dependencies` 或启动方案；项目 A 在其自身目录下单独登记。
- 登记结果用于后续手动启动，不管外部正在运行的服务：不检查外部端口监听、不提示切换为托管、不干预外部进程。`dependencies` 默认留空 `[]`，仅在本项目内确实需要 DevNook 按先后顺序编排启动时才填写，且只能引用本项目内的服务。
- 找出有独立访问价值的 `.html` / `.htm` 页面。排除 `node_modules/`、`dist/`、`build/`、`.venv/`、`venv/`、`__pycache__/`、`target/`、`.git/`、`.tmp/`、测试夹具和打包产物中的 HTML。
- 双击即可使用、无需同源接口或本地 `fetch()` 的报告用 `LOCAL_HTML`。依赖服务的页面用 `SERVICE_PATH`，根据已确认的路由绑定本项目服务和相对路径，例如 FastAPI 的 `/docs`。确认文件能独立打开后再选 HTML 入口。

## 2. 预览登记清单

按 [CLI 与清单字段](references/cli-and-schema.md) 组装 `project`、`services`、`workspaces` 和 `pages`。凭据只记录变量名到 `secret_keys`。将清单通过 stdin 传入，或把 JSON 暂存在项目外的私有临时目录。

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --plan <plan.json> --dry-run
```

用返回的 `actions` 向用户列出新增和更新。预览包含项目名、目录、分类、类型和框架，服务运行类型、命令、工作目录、端口、依赖和就绪方式，以及本项目启动方案的入口服务与各快捷页面的目标。列出需要在 Keychain 填入的键名。需要指定 CLI 或隔离数据目录时，在预览和写入使用同一组 `--cli` / `--data-dir` 参数。

用户已明确授权登记且清单无关键歧义时可继续写入。用户只要求盘点或预览时在此结束。其余情况等用户确认预览。

## 3. 写入并核验

```sh
node "<skill-dir>/scripts/apply-registration.mjs" --plan <plan.json> --apply
```

- 汇报回读得到的项目 ID、服务及其 ID、启动方案和快捷页面。保存后仍需独立确认才能启动服务。
- 如有 Keychain 待配项，请用户在 DevNook GUI 编辑对应服务并填值。Core 只能复制已保存的敏感值，脚本会把尚无值的新键留在待办提示里。
- 失败时先核对已保存的对象，再重新预览。若旧 v10 Core 缺少项目登记或快捷页面写入能力，由用户安排正常停止托管服务并退出旧版 DevNook，更新后再重试。登记流程不控制运行中的服务或 Core。
- 若创建了临时清单，用完后清理该文件。

查询或移除指定页面时，按需查阅参考中的列表和删除命令。删除需要用户对具体页面的明确授权。
