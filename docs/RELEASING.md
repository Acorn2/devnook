# Release 构建与分发

本文介绍 macOS Apple Silicon 与 Intel 的 Release 构建、校验与官网发布信息。公开分发的版本号、架构、资产名和 SHA-256 应与实际产物对应。

## 构建配置

根目录 `Cargo.toml` 的 Release profile 启用 thin LTO、单 codegen unit 和符号裁剪。沿用 Rust 默认的速度优化等级与 panic unwind，不改变 Core、进程控制、权限或数据协议。

首次构建前安装 README 中的开发依赖，并执行：

```sh
pnpm install --frozen-lockfile
pnpm tauri build --no-bundle
APPLE_SIGNING_IDENTITY=- CI=true pnpm tauri bundle --bundles app,dmg
node scripts/record-release.mjs
```

这里的 `APPLE_SIGNING_IDENTITY=-` 生成本机 ad-hoc 签名；`CI=true` 跳过依赖 Finder 交互的 DMG 布局步骤。镜像包含应用与 Applications 入口，支持拖入安装。

Apple Silicon 本机默认构建的固定输出：

```text
target/release/bundle/macos/DevNook.app
target/release/bundle/dmg/DevNook_0.1.14_aarch64.dmg
target/release/bundle/dmg/SHA256SUMS
```

`record-release.mjs` 核对 Mach-O 架构、应用版本、最低系统及包签名，计算实际体积与 SHA-256，并更新 `site/release.json` 中目标架构的 build。该脚本仅登记 ad-hoc 本地候选，设为 `published: false`、`url: null`，不会上传文件或创建 GitHub Release；同版本的另一架构保持原状，新版本不会继承旧版资产。版本号必须与根目录 `package.json`、Cargo workspace 和 Tauri 配置一致。

### Intel Mac 构建

在 macOS 上安装 x86_64 标准库，使用现有 Apple Clang / macOS SDK 交叉编译：

```sh
sh scripts/rust-local.sh rustup target add x86_64-apple-darwin
MACOSX_DEPLOYMENT_TARGET=12.0 pnpm tauri build --target x86_64-apple-darwin --no-bundle
APPLE_SIGNING_IDENTITY=- CI=true pnpm tauri bundle --target x86_64-apple-darwin --bundles app,dmg
node scripts/record-release.mjs --target x86_64-apple-darwin
```

固定输出为 `target/x86_64-apple-darwin/release/bundle/` 下的 `macos/DevNook.app`、`dmg/DevNook_0.1.14_x64.dmg` 与 `dmg/SHA256SUMS-x86_64`。Rust target / 清单架构使用 `x86_64`，DMG 文件名沿用 Tauri 的 `x64`。显式 `--target aarch64-apple-darwin` 同样使用独立 target 目录；不指定 target 则从本机架构和默认 `target/release/` 登记。

## 校验

```sh
sh scripts/rust-local.sh cargo test --release --workspace --locked
codesign --verify --strict --deep target/release/bundle/macos/DevNook.app
hdiutil verify target/release/bundle/dmg/DevNook_0.1.14_aarch64.dmg
cd target/release/bundle/dmg
shasum -a 256 -c SHA256SUMS
```

还应只读挂载 DMG，核对包内应用与构建产物一致，再检查实际启动与后台连接。验证时保留用户既有 Core、runner 与服务，不覆盖仍有进程引用的旧包。

Intel 测试使用 `cargo test --release --workspace --target x86_64-apple-darwin --locked`。Apple Silicon 上可通过已安装的 Rosetta 执行 x86_64 测试与应用，但不能据此声称 Intel 或旧 macOS 真机已验收。Release GUI 固定使用应用标识对应的数据目录，`DEVNOOK_DATA_DIR` 仅对 Debug GUI 生效；正式包的界面启动检查保持只读，隔离业务写入由 Core / CLI 测试承担。

## 签名与公证

**Release 编译模式与 Apple 公证是不同环节。** 当前本地构建使用 ad-hoc 签名，没有完成 Developer ID 签名或 Apple 公证。`codesign --verify` 验证包的签名完整性，不证明公证或 Gatekeeper 分发审核通过。

有 Developer ID Application 证书时，按 [Tauri macOS 签名与公证文档](https://v2.tauri.app/distribute/sign/macos/)配置构建环境并重新生成包；公证完成后再验证最终文件与校验和。不要把 Apple 凭据写入仓库。只有实际完成并验证后，才将官网的 `signing` 改为 `developer-id`、`notarized` 改为 `true`。

## 发布到 GitHub Releases

1. 确定版本号，并为对应源码创建版本标签，例如 `v0.1.6`。
2. 完成该版本的构建、测试和签名状态核对。
3. 上传相应架构的 DMG 与校验文件：Apple Silicon 使用 `DevNook_0.1.6_aarch64.dmg` / `SHA256SUMS`，Intel 使用 `DevNook_0.1.6_x64.dmg` / `SHA256SUMS-x86_64`。发布说明如实写明目标架构、系统要求和公证状态；同源版本追加新架构时保留既有资产，业务代码变化需使用新版本。
4. 从公开资产重新核对文件大小及 SHA-256；确认可下载后，再更新官网发布清单。

`site/release.json` 包含共同 `version` 和逐架构 `builds`。公开下载字段应合并到对应架构的 build，例如 aarch64：

```json
{
  "published": true,
  "url": "https://github.com/Acorn2/devnook/releases/download/v0.1.6/DevNook_0.1.6_aarch64.dmg"
}
```

这是待合并到单个 build 的字段片段，其余架构、体积、校验和与签名状态保留实际值。生成器只接受当前仓库、对应版本和对应架构的准确文件名，拒绝重复架构、链接串架构和矛盾状态。未公开构建只显示源码入口，不能遮蔽同版本另一架构的有效下载。

## 历史体积基线与当前产物

初始 Release 体积基线：2026-11-14，macOS Apple Silicon，版本 0.1.0；单位为十进制 MB：

| 产物                              |     大小 |
| --------------------------------- | -------: |
| 之前的 Debug `.app`               | 47.14 MB |
| 默认 Release 主程序               | 17.89 MB |
| 优化后的 Release 主程序（打包前） | 10.87 MB |
| 初始 Release `.app`               | 10.84 MB |
| 初始 Release DMG                  |  4.43 MB |

该次链接优化与符号裁剪使 Release 主程序比默认 Release 基线减少约 39.2%，初始 Release 应用比原 Debug 包减少约 77%。这些是当时产物的历史比较，不作为后续包的固定体积承诺。

同日确认内折角 N 图标后重新构建的 v0.1.0：`.app` 为 14,911,803 字节（14.91 MB），DMG 为 4,695,106 字节（4.70 MB），目标为 Apple Silicon / macOS 12+，采用 ad-hoc 签名，尚未公证。该产物已通过 [GitHub Release v0.1.0](https://github.com/Acorn2/devnook/releases/tag/v0.1.0) 公开分发，DMG 与 `SHA256SUMS` 均已从公开下载地址重新校验。版本标签对应源码 `4225ba51f0f91274f9a62e863c0aac40a74e5bb0`，中英文发布说明保存在 [v0.1.0.md](releases/v0.1.0.md)。

完整尺寸 ICNS 与 PNG 从同一 SVG 导出，macOS 打包配置优先使用 ICNS。实际体积、校验和与公开状态已更新至 `site/release.json`；DMG 与安装后的应用采用不同体积口径，未来版本以重新构建结果为准。

同源 Intel 构建已追加至 v0.1.0：`.app` 15,962,779 字节（15.96 MB），DMG 5,182,582 字节（5.18 MB），x86_64 / macOS 12+ / ad-hoc / 未公证。其独立校验文件为 `SHA256SUMS-x86_64`，原 Apple Silicon 包与校验文件不变。

官网部署见 [GitHub Pages](GITHUB-PAGES.md)。


## v0.1.1 双架构发行

2026-11-15 发布 [v0.1.1](https://github.com/Acorn2/devnook/releases/tag/v0.1.1)，标签源码为 `00cea9a58b9eb9bd15bd927c08b932300c210a10`。本次包含截至 f1234bc 的服务托管、AI 交接和网页入口改进；发布说明见 [v0.1.1.md](releases/v0.1.1.md)。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 14,978,795 | 4,730,761 | `7b9ca4b2183571a9841a64cc131129167b251cc814534e394ec6ff8d055b6764` |
| Intel Mac | 16,034,251 | 5,221,961 | `76394a2e1d27f361f1c9241f525cc6f01b6a2d4ff6b48d959116e10742a3b07e` |

两个应用的 Mach-O / Info.plist 均以 macOS 12.0 为最低版本，采用 ad-hoc 签名、未公证。两份 DMG 与对应校验文件均从公开地址重新下载核验，v0.1.0 Release 与四个原始资产保持不变。官网按架构登记 v0.1.1 的真实 URL / 体积 / 校验和；不覆盖旧版资产或将 Debug 包作为 Release 分发。

Release workspace 在 ARM 与 x86_64 / Rosetta 上各 92 项通过、5 个既有内部 fixture 忽略。Intel 完整矩阵使用 Apple Python 3.9.6；本机 Python 3.14 的四秒期限测试曾在整套执行中超时、单项通过，未改动测试或产品期限，详情保留在开发记录及发布说明。原生双架构窗口启动与连接检查保持只读，没有更新既有 Core、runner 或重启真实服务。Intel 与 macOS 12 真机仍未验收。

## v0.1.2 菜单栏发行

本版源码标签为 `v0.1.2`，对应提交 `1b650f812cf66df8e52603d9d413ab11a789034f`。菜单栏功能、安装说明与完整校验值见 [v0.1.2.md](releases/v0.1.2.md)。Apple Silicon 与 Intel 均为 macOS 12+、ad-hoc 签名、未公证；公开文件已重新下载核对。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,327,099 | 4,874,171 | `f8f51cc8a215a61a9f99697c34b5ffe6d9b769fbec17a4122df5393e05b35e2b` |
| Intel Mac | 16,446,731 | 5,386,514 | `1442dea91316b1d9d18a6c1572a97311e657c501f6d592408128868645450d38` |

旧版 v0.1.0 / v0.1.1 的资产与校验文件保持原样。两架构各 97 项 Release workspace 测试通过、5 个 fixture 忽略，38 项界面测试通过。原生菜单 / 多屏 / 全屏 Space、Intel 硬件及 macOS 12 真机的未验收范围见发布说明。

## v0.1.3 颜色标签发行

本版源码标签为 `v0.1.3`，对应提交 `383acde05b0df1e85458a28f5acc8fcfcb8ee89a`。项目 / 服务 / 实际端口的稳定配色、技术栈标签与官网更新见 [v0.1.3.md](releases/v0.1.3.md)。两个包均为 macOS 12+、ad-hoc 签名、未公证，公开文件已重新下载核验。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,327,083 | 4,874,808 | `04f7bdd07a59524a180dba5c1ad6c270d62f994f765247fddcde14edb04dabff` |
| Intel Mac | 16,446,763 | 5,387,570 | `9a89f057f7ba1c64246993db4078cfd76eef628b600734297369a4a69a982be6` |

旧版 v0.1.0–v0.1.2 的 Release 与资产保持原样。两架构各 97 项 Release workspace 测试通过，5 个 fixture 忽略，38 项前端测试通过。原生窗口 / 菜单交互、Intel 硬件及 macOS 12 真机本轮未补测。


## v0.1.4 长命令交互发行

本版源码标签为 `v0.1.4`，对应提交 `ef302f2f898545e0ff91ae1ab0afc0f72d2a18d9`。端口悬浮提示修复、四行命令预览、展开 / 收起 / 复制与官网更新见 [v0.1.4.md](releases/v0.1.4.md)。两个包均为 macOS 12+、ad-hoc 签名、未公证，公开文件已重新下载核验。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,327,259 | 4,874,700 | `921ffd056ffe46fca1d71c54eb7bba10126f48f7e3167f2a1f2159c5f0907b40` |
| Intel Mac | 16,446,747 | 5,388,036 | `7e8a89b8c61de23458d5581199adf8597b4b9d6ec26d532260fac0013272bf6f` |

旧版 v0.1.0–v0.1.3 的 Release 与资产保持原样。两架构各 97 项 Release workspace 测试通过，5 个 fixture 忽略，38 项前端测试通过；源码 CI [43828947721](https://github.com/Acorn2/devnook/actions/runs/43828947721) 成功。原生 WebView 交互、菜单栏、Intel 硬件及 macOS 12 真机本轮未重新验收。


## v0.1.5 快速收藏发行

本版源码标签为 `v0.1.5`，对应提交 `37db11c44ea748da5dd43039d59278df4c12b673`。服务列表项目星标、安装说明和验证范围见 [v0.1.5.md](releases/v0.1.5.md)。两个包均为 macOS 12+、ad-hoc 签名、未公证，四个公开资产已重新下载核验。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,327,275 | 4,875,085 | `2c4d9899bf8bb78ea7465b82914c69d9198e631299cac3f154b7806805f7d659` |
| Intel Mac | 16,446,731 | 5,388,256 | `0d63f17701b0c8d2a5f583b2ea80ca2a29601ce005bfc3150e552dab78771f20` |

源码 CI [44105281045](https://github.com/Acorn2/devnook/actions/runs/44105281045) 成功。两架构各 97 项 Release workspace 测试通过、5 个既有 fixture 忽略，38 项前端测试通过；收藏通过 8 个隔离浏览器场景及保存 / 错误补测。双架构窗口启动在 Apple Silicon 主机检查，Intel 使用 Rosetta；原生星标 / 菜单交互、Intel / macOS 12 真机未重新验收。旧版 v0.1.0–v0.1.4 的 20 个资产保持原样。发布清单与 README 已登记实际公开链接；官网仍使用独立的手动 Pages 部署。

## v0.1.6 服务日志与启动失败定位

源码标签 `v0.1.6` 对应提交 `c25937cb5b4ddb4854f7db91a8d74c49bc3344d5`。服务日志支持暂停刷新与复制，启动方案保留失败服务、检查条件和该次实例的日志入口。中英文安装与升级说明见 [v0.1.6.md](releases/v0.1.6.md)。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,360,043 | 4,885,824 | `0cccccf9903228e55071df721bcd50755760157c81cfaacd96cb139978b8accd` |
| Intel Mac | 16,475,739 | 5,400,143 | `db06aa4fe46dabdcd25cafd52b78fbbd2e38bb1ebd5efc9bf428297635c9a11f` |

Apple Silicon 和 Intel 的 DMG 与校验文件均已从 GitHub Releases 重新下载验证。两个安装包支持 macOS 12+，采用 ad-hoc 签名。两架构 Release workspace 各通过 100 项测试，5 个内部 fixture 忽略。原生窗口在 Apple Silicon 上检查，Intel 包经 Rosetta 启动。官网清单已登记公开下载，Pages 仍采用独立的手动部署流程。

## v0.1.7 FastAPI 建议与扫描改进

[v0.1.7](https://github.com/Acorn2/devnook/releases/tag/v0.1.7) 对应源码 `11ffa5a10d1f1273e29596fb739b64c400fbf8b0`。更新和升级说明见 [v0.1.7.md](releases/v0.1.7.md)。两份安装包均为 macOS 12+、ad-hoc 签名、未公证。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,376,571 | 4,895,527 | `8324792fd8bf30a3c0e66fddd578dc3809ea95f786c08427af5d5987375c56c8` |
| Intel Mac | 16,492,411 | 5,411,781 | `b09142c497ae1a4ed04e568acb76aeb3b757037f01eaf554bc453585c9776394` |

公开下载和校验和均已核验。两架构的 Release workspace 各通过 105 项测试，5 个内部 fixture 忽略，另有 40 项前端测试；Intel 启动检查在 Apple Silicon 上经 Rosetta 完成，未在 Intel 或 macOS 12 真机重新验收。

## v0.1.8 全局服务列表

[v0.1.8](https://github.com/Acorn2/devnook/releases/tag/v0.1.8) 对应源码 `ef4ca80c366229e8eddbc78cb375b6616d3a4519`。全局服务管理页优先展示运行项，已停止和未启动的配置收进「可启动」区。中英文说明见 [v0.1.8.md](releases/v0.1.8.md)。两个安装包均为 macOS 12+、ad-hoc 签名、未公证。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,376,571 | 4,895,692 | `d8994f189d7d86f1f213e70c48bfccbd3c619371508db184e9f40257dc9d3535` |
| Intel Mac | 16,492,427 | 5,412,792 | `a717b640a3c1360d59a4b78795d890d56c30294eecb78dc776527ee0e32b38bb` |

两份 DMG 和两份校验文件均从公开地址重新下载并核对。两架构各通过 105 项 Release workspace 测试，5 个内部 fixture 忽略，另有 40 项前端测试。Intel 在 Apple Silicon 上使用 Rosetta 验收，首轮使用 Python 3.14 时就绪测试超时，切换至系统 Python 3.9.6 后全量通过。Intel 硬件及 macOS 12 真机未重新验收。

## v0.1.9 进程资源监视与体验优化

[v0.1.9](https://github.com/Acorn2/devnook/releases/tag/v0.1.9) 包含运行态进程资源实时监视（物理内存 RSS 与 CPU 累计时间）、高频操作交互体验优化（快捷操作胶囊与常驻详情头部控制）、运行日志本地化秒级时间戳与智能吸附滚动、端口管理分段快速降噪筛选，以及服务管理页组件解耦。中英文说明见 [v0.1.9.md](releases/v0.1.9.md)。两个安装包均为 macOS 12+、ad-hoc 签名、未公证。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,442,571 | 4,927,400 | `cc28e4baf94d20d5a81f5972a0a290d227b9143fb24f2def6a0bcf203a56886c` |
| Intel Mac | 16,579,579 | 5,451,133 | `b299412e87fcce3895dcd70194d83d1f76d5c542ee9fd0566d53d215464ad3cd` |

两份 DMG 和两份校验文件均已完成本地 ad-hoc 签名与 `hdiutil verify` 校验。两架构各通过 108 项 Release workspace 测试，另有 42 项前端测试与 98 处静态检查通过。Intel 硬件及 macOS 12 真机未重新验收。

## v0.1.10 项目监听识别修复

[v0.1.10](https://github.com/Acorn2/devnook/releases/tag/v0.1.10) 对应源码 `b80070779d989ceb6c2288cefc50f9df66cfeffa`。本版修复 Vite 和项目内 Python 模块的监听漏报，并改进菜单栏、日志及服务配置操作。中英文说明见 [v0.1.10.md](releases/v0.1.10.md)。两个包均为 macOS 12+、ad-hoc 签名、未公证。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 15,475,869 | 4,941,496 | `9364c6a25100541822accb8c901224c3d7e320bc21f2e387f0680a168a2008ac` |
| Intel Mac | 16,608,797 | 5,466,167 | `a93ba3e9903e6655b70479f9093b50de2200320fd198971e5b42d3d92c1a9fc4` |

两份 DMG 与各自的校验文件已从 GitHub 公开地址重新下载核对。双架构各通过 116 项 Release workspace 测试，5 个内部 fixture 按配置跳过，另有 48 项前端测试通过。包内 Core 在隔离目录验证启停，Intel 包通过 Rosetta 检查。

## v0.1.11 工作台与项目登记

[v0.1.11](https://github.com/Acorn2/devnook/releases/tag/v0.1.11) 对应源码 `aa31f2244642a4f5db12d9a71d700b3d64aacfd5`。本版包括项目快捷页面、Agent Skill、内置 CLI 和 Python.app 外部服务停止修复。中英文更新说明见 [v0.1.11.md](releases/v0.1.11.md)。两个安装包支持 macOS 12+，采用 ad-hoc 签名，尚未公证。

| 架构 | 应用字节 | DMG 字节 | SHA-256 |
| --- | ---: | ---: | --- |
| Apple Silicon | 16,514,782 | 5,747,940 | `46366618cb3d3373863ea8df1177449bdb441788837f10bc5aec5ff8603b3bff` |
| Intel Mac | 17,819,262 | 6,321,015 | `afe785b42196b24466773092e0607dc65075a4ca94b78d1b91b7be5c4e2ac4cc` |

四份公开资产均重新下载并核对。两种架构各通过 125 项 Release Rust 测试，5 个内部夹具按配置忽略。Intel 包在 Apple Silicon 上通过 Rosetta 验证隔离 Core 和内置 CLI。另有 51 项前端测试和 11 项登记 Skill 测试通过。


## v0.1.12 服务控制与端口排查

[GitHub Release v0.1.12](https://github.com/Acorn2/devnook/releases/tag/v0.1.12) 对应源码 `ef93fcb893736dbe58a4553d5379f063ba470522`。[中英文发布说明](releases/v0.1.12.md) 包含项目导入、托管服务预检、按实例停止、方案停止重试及端口到运行日志的操作。两个包均面向 macOS 12.0 及以上，采用 ad-hoc 签名，尚未通过 Apple 公证。

- Apple Silicon 安装包 [`DevNook_0.1.12_aarch64.dmg`](https://github.com/Acorn2/devnook/releases/download/v0.1.12/DevNook_0.1.12_aarch64.dmg)，5,761,775 字节，SHA-256 `c90657bf82eb9f584b31552063b5e66de0514810a1efd9a46ec32931fe06a3f1`。
- Intel 安装包 [`DevNook_0.1.12_x64.dmg`](https://github.com/Acorn2/devnook/releases/download/v0.1.12/DevNook_0.1.12_x64.dmg)，6,337,263 字节，SHA-256 `68ff53795983af8ba9e2a61120d325240d071c5d1f8c2d1e93ccaf741fd4df13`。

## v0.1.13 全局快捷启动、AI 多项目同步与现场恢复

[GitHub Release v0.1.13](https://github.com/Acorn2/devnook/releases/tag/v0.1.13) 对应源码 `8904c241ab84c7889215a5d6c440a867f4708ec0`。详见[中英文发布说明](releases/v0.1.13.md)。两个安装包均要求 macOS 12.0 及以上，采用 ad-hoc 签名，未通过 Apple 公证。Intel 包在 Apple Silicon 上通过 Rosetta 验证，未在 Intel 或 macOS 12 真机上测试。

- Apple Silicon 安装包 [`DevNook_0.1.13_aarch64.dmg`](https://github.com/Acorn2/devnook/releases/download/v0.1.13/DevNook_0.1.13_aarch64.dmg)，6,278,747 字节，SHA-256 `6b0b51e4849e870033066b2c2418b191508a35c62bb0daaabfb57b2706b44022`。校验文件 [`SHA256SUMS`](https://github.com/Acorn2/devnook/releases/download/v0.1.13/SHA256SUMS)。
- Intel 安装包 [`DevNook_0.1.13_x64.dmg`](https://github.com/Acorn2/devnook/releases/download/v0.1.13/DevNook_0.1.13_x64.dmg)，6,917,924 字节，SHA-256 `0ee8f745d80dd518a742bcd6eccb4e3a4347198df593224e08ab72f091fc8758`。校验文件 [`SHA256SUMS-x86_64`](https://github.com/Acorn2/devnook/releases/download/v0.1.13/SHA256SUMS-x86_64)。

以上四个文件均已通过公开链接回下载，与本地发行文件逐一比对，两个架构的 `shasum -a 256 -c` 均通过。

## v0.1.14 项目链接与 AI 直接保存

[GitHub Release v0.1.14](https://github.com/Acorn2/devnook/releases/tag/v0.1.14) 提供 Apple Silicon 与 Intel 安装包。两份包均面向 macOS 12+，采用 ad-hoc 签名，尚未公证。功能与验证范围见[双语发布说明](releases/v0.1.14.md)。

- Apple Silicon 安装包 [DevNook_0.1.14_aarch64.dmg](https://github.com/Acorn2/devnook/releases/download/v0.1.14/DevNook_0.1.14_aarch64.dmg)，6,340,429 字节，SHA-256 `b2ad3fc54330e649e16279b7ab10d99b9aa32edf211ee44dc46044f3d868b88c`。[校验文件](https://github.com/Acorn2/devnook/releases/download/v0.1.14/SHA256SUMS)。
- Intel Mac 安装包 [DevNook_0.1.14_x64.dmg](https://github.com/Acorn2/devnook/releases/download/v0.1.14/DevNook_0.1.14_x64.dmg)，6,989,941 字节，SHA-256 `ff02f412076ab32cb5d2f4ebbaa571f5d3cb42d5f843136f6f532e02d0595e7a`。[校验文件](https://github.com/Acorn2/devnook/releases/download/v0.1.14/SHA256SUMS-x86_64)。

四个公开资产均已重新下载，与本地发行文件逐一比对并通过两个架构的校验。

## v0.1.15 存储空间排查与 AI 指令精简

[GitHub Release v0.1.15](https://github.com/Acorn2/devnook/releases/tag/v0.1.15) 提供 Apple Silicon 与 Intel 安装包。两份包均面向 macOS 12+，采用 ad-hoc 签名，尚未公证。功能与验证范围见[双语发布说明](releases/v0.1.15.md)。

- Apple Silicon 安装包 [DevNook_0.1.15_aarch64.dmg](https://github.com/Acorn2/devnook/releases/download/v0.1.15/DevNook_0.1.15_aarch64.dmg)，6,427,820 字节，SHA-256 `db7926011df623830c5ba0f5bc5bad78b6f4995a487b51a243ee65e668328006`。[校验文件](https://github.com/Acorn2/devnook/releases/download/v0.1.15/SHA256SUMS)。
- Intel Mac 安装包 [DevNook_0.1.15_x64.dmg](https://github.com/Acorn2/devnook/releases/download/v0.1.15/DevNook_0.1.15_x64.dmg)，7,082,314 字节，SHA-256 `f8e31883d56d8d51d7c8a828ee0ed0cd761704ea5e117a21052e521297fa75a1`。[校验文件](https://github.com/Acorn2/devnook/releases/download/v0.1.15/SHA256SUMS-x86_64)。

四个资产的上传状态、文件字节数与 GitHub 报告的 SHA-256 digest 均已与本地发行文件核对一致。
