<p align="center">
  <img src="apps/desktop/public/devnook.svg" width="80" height="80" alt="DevNook" />
</p>

<h1 align="center">DevNook</h1>

<p align="center"><strong>An open-source local development workspace for macOS</strong></p>
<p align="center"><a href="README.md">简体中文</a> · English · <a href="https://acorn2.github.io/devnook/en/#try">Try the demo</a> · <a href="#features">All features</a> · <a href="#cli-and-ai-assistants">AI setup</a> · <a href="#quick-start">Build from source</a> · <a href="LICENSE">MIT</a></p>

**DevNook keeps your projects, startup commands, logs and listening ports together on your Mac.** Scan a code directory or ask your AI assistant to check how a project runs. Review a saved plan and confirm once to start your database, API and frontend in order, without opening an IDE.

When you return to a project, open its repository, live site or deployment dashboard from the project library. Check the menu bar for running services, or use Quick Launch from any app to find a project by name or port.

**Download v0.1.15 for macOS 12+** · [Apple Silicon](https://github.com/Acorn2/devnook/releases/download/v0.1.15/DevNook_0.1.15_aarch64.dmg) · [Intel Mac](https://github.com/Acorn2/devnook/releases/download/v0.1.15/DevNook_0.1.15_x64.dmg) · [Release notes and checksums](https://github.com/Acorn2/devnook/releases/tag/v0.1.15)

[![Simulated startup of PostgreSQL, Meridian API and Storefront, with ports and logs appearing as each becomes ready](site/assets/launchpad-en.gif)](https://acorn2.github.io/devnook/en/#try)

*The animation shows a simulated launch with fictional projects. Click it to try the workflow. The website runs no commands.*

## Why DevNook?

Return to a project after two weeks and you may need to find the folder, look up the backend command and figure out who’s using port 3001. DevNook keeps those answers with the project. Write code in your preferred editor and use one place to start services, inspect logs and stop a run.

**New in v0.1.15** · Added the **Storage** page and read-only `devnook disk scan` CLI to inspect `.tmp`, `.deriveddata`, and `.next/cache` across registered projects, grouped by project with Trash-only cleanup, automatic protection for handoffs/goals/toolchain, git-tracked files and running projects, plus configurable sidebar, menu-bar, and critical Dock badge alerts. Simplified AI registration prompts to three core tabs and concise natural-language instructions. [v0.1.15 release notes](docs/releases/v0.1.15.md)

### Your first session

1. Verify the DMG against `SHA256SUMS` for Apple Silicon or `SHA256SUMS-x86_64` for Intel. Drag DevNook into Applications. Both downloads use ad-hoc signing and lack Developer ID signing and Apple notarization. macOS may block the first launch. [Verification guide](docs/releases/v0.1.15.md)
2. Scan a code directory and review the candidates. Import one project you already work on. Open its services, check the suggested command, working directory and expected port, then save.
3. Confirm startup and check the actual listener and logs. For a multi-service project, set dependencies and readiness checks, then save a plan under **Services**. Next time, review the plan and confirm once.

## Features

### Project library

Scan a directory and review the projects and modules it contains. Import only the ones you need. Filter by name, path, technology, category or listening status. Star frequent projects and organize categories in bulk.

- Switch between cards, a compact list and a table. Choose an installed app such as VS Code, Cursor or a JetBrains IDE per project. Open a terminal, Finder or a saved HTML page.
- Choose **Recently used** in **All projects** or **Favorites**. Opening an editor, terminal, project page or link through DevNook records local activity. A managed service also records activity when it first becomes ready after startup. [Sorting behavior](docs/USAGE.md#最近使用排序)
- Add a repository, product homepage and custom links for deployment, design or store dashboards in **Edit project**. Open them from the project card or press **⌘K** and search for terms such as `shop deployment`. [Project links](docs/USAGE.md#代码仓库与产品主页)
- The service count combines saved configurations and distinct suggestions, independently of active ports. Hover or focus to preview them. External listeners and unsaved AI proposals do not count.

<details>
<summary>See the library, scan preview and suggested commands</summary>

![Projects with technology and port information](site/assets/projects-dark-en.png)
![Review project boundaries and components before import](site/assets/scan-dark-en.png)
![Check the suggested command and working directory](site/assets/launch-suggestions-dark-en.png)

</details>

### AI-assisted setup

Ask a Skill-compatible assistant such as Codex or Claude Code to verify commands, working directories and ports. With your authorization, the assistant can save verified service settings and fill missing repository and product homepage URLs. Saving needs no extra desktop confirmation. Starting a service still requires separate confirmation.

Register one project, import a folder or sync selected projects. Ask for desktop review when you want to select changes yourself. [Installation and sample requests](#cli-and-ai-assistants)

### Global Quick Launch

Press **⌘K** in the main window, or **⌃⌘K** from another app while DevNook is in the menu bar. Search projects, services, plans, pages, external links, paths, PIDs or actual ports. Combine terms such as `shop 3001`. Press Return on a plan to preview it, then confirm to start.

### Services and logs

Save a command, working directory, expected port and readiness check per service. Inspect status, actual listeners, resident memory and CPU time where available. Port conflicts block startup. Open verified web pages directly.

Search standard output and errors by run. Listeners started in a terminal or IDE appear separately. Linking a process to a project does not take ownership or import its past logs.

<details>
<summary>See service details, logs and port ownership</summary>

![Managed service details and actual addresses](site/assets/service-api-dark-en.png)
![Logs for an individual run](site/assets/service-logs-dark-en.png)
![Find the project and process behind a port](site/assets/ports-dark-en.png)

</details>

### Startup plans and session restore

Combine services across projects in **Services**. DevNook expands dependencies, waits for upstream readiness and reuses ready instances. If startup fails, rollback targets only instances created by that run.

Trace upstream dependencies on a graph. While the main window is visible, DevNook remembers the last three groups of ready managed services. Select the ones you need, review which instances will be reused and which dependencies must start, then confirm. [Restore rules in Chinese](docs/USAGE.md#恢复开发现场)

### Menu bar panel

Click **N** in the Mac menu bar to check active services, failures and favorites. Search names and ports, open a verified web page or stop a managed service. Starts and restarts open the main window for confirmation.

Filter by status and copy listener addresses. The panel stays available after closing the main window. Quitting the desktop interface removes the panel and global shortcut while existing services continue to run.

<details>
<summary>See a startup plan and the menu bar panel</summary>

![Service order and readiness in a startup plan](site/assets/plans-dark-en.png)
<img src="site/assets/tray-dark-en.png" width="396" alt="Menu bar panel" />

</details>

### Ports and processes

Hit `EADDRINUSE`? Search for `3001` in Ports. Check the process, working directory and linked project. For a managed service, jump to that run’s logs and return with the same search and selection.

Stopping an eligible external process requires identity checks and PID confirmation. Unknown ownership stays read-only. [Watch the port investigation](https://acorn2.github.io/devnook/en/#demo-ports)

### Storage and temporary folder cleanup

Open **Storage** or press **⌘K** and search for `storage` or `disk` to inspect `.tmp`, `.deriveddata`, and `.next/cache` across registered projects. Results are grouped by project with items under 1 MB hidden by default, automatically protecting `.tmp/handoffs`, `.tmp/goals`, `.tmp/toolchain`, git-tracked files, symlinks, and running projects.

- Cleanup moves items to macOS Trash only, rechecking paths, modification times, file counts, sizes, git status, and active services before moving, with quick **Open Trash** access and skipped/failed details.
- Lightweight `statvfs` checks alert in the sidebar and menu bar on low space and optionally display a `!` Dock badge below the critical threshold. Thresholds live under **Settings → Storage alerts**.
- The CLI provides read-only `devnook disk scan --json`.

### Background tasks

Wonder what happened to a daily report script? Search by project, script or schedule. Review triggers, command summaries, configuration paths, missing files, parsing issues and available exit information.

Read-only inspection covers user and third-party launchd configurations and the current user’s cron jobs. It skips Apple’s system directories, other users’ crontabs and automations kept entirely inside AI tools. It never runs the scripts or edits the schedule. [Inspected locations in Chinese](docs/USAGE.md#后台任务)

### Mac and local storage

Use English or Simplified Chinese, light or dark mode, on Apple Silicon or Intel. Projects and settings stay on your Mac. Sensitive environment values go into macOS Keychain. [Data and process control](#data-and-process-control)

Optional snow in light mode and rain in dark mode are off by default. Adjust speed, intensity and opacity independently.

## Quick demos

[Import a project](https://acorn2.github.io/devnook/en/#demo-projects) · [Start and read logs](https://acorn2.github.io/devnook/en/#demo-services) · [Investigate port 3001](https://acorn2.github.io/devnook/en/#demo-ports) · [Run a plan](https://acorn2.github.io/devnook/en/#demo-plans)

The desktop videos use sample data and include English captions. [Explore all capabilities](https://acorn2.github.io/devnook/en/#capabilities)

## Project discovery

DevNook recognizes project metadata for JavaScript / TypeScript, Java / Kotlin, Python, Rust, Go, .NET, PHP, Ruby, Dart / Flutter, Swift and C / C++. It understands workspace and module declarations including pnpm, Maven, Gradle, Cargo, uv and Go.

Detection does not guarantee a startup command. Discovery focuses on local services and development servers. Standalone mobile, desktop GUI and game clients are filtered out when clearly identified. For unusual layouts, select the specific folder or increase scan depth. Review dynamic entry points manually. [Scanner coverage](docs/scanner-features-plan.md) · [Service eligibility](docs/service-eligibility-plan.md)

## Keyboard shortcuts

| Where | Keys | Action |
| --- | --- | --- |
| Menu bar | ⌘F / ↑ ↓ / Return | Search, choose a service and open details |
| Any app | ⌃⌘K | Open Quick Launch while DevNook is running. Change or disable it in Settings. |
| Main window | ⌘K / ⌘F / ⌘, | Quick Launch, page search, settings |
| Menu bar | ⌘↵ / ⌘C | Review a start or restart, copy the selected listener address |
| Quick Launch | Esc | Close search |

## Quick start

Build from source to try the latest changes. The Intel package has been tested under Rosetta on Apple Silicon. Physical Intel and macOS 12 machines still need verification.

### 1. Prerequisites

| Dependency               | Requirement                               |
| ------------------------ | ----------------------------------------- |
| macOS                    | 12 or later                               |
| Xcode Command Line Tools | macOS SDK and native build tools          |
| Node.js                  | 20.x (20.19+) or 22.12+                   |
| pnpm                     | 10; `package.json` pins the exact version |
| Rust                     | Stable toolchain, including Cargo         |

### 2. Run from source

```sh
git clone https://github.com/Acorn2/devnook.git
cd devnook
pnpm install --frozen-lockfile
pnpm tauri dev
```

`pnpm tauri dev` starts the frontend and native desktop app. Running `pnpm dev` alone provides a browser UI preview, with no access to local project scanning, service management, or system processes.

After launching the app, follow [Your first session](#your-first-session). Importing multiple projects shows the projects from that batch in the library. See the [detailed user guide (Chinese)](docs/USAGE.md) for more workflows.

## CLI and AI assistants

### Register projects with an AI assistant

- Install [devnook-register 2.5.1](skills/devnook-register/SKILL.md) from **AI integrations** in the updated DevNook app for Codex, Claude Code or a shared skills directory. Reload the Skill after an upgrade and connect the desktop and CLI to the same Core with link support. The script requires Node.js 20+. [Installation and CLI discovery](skills/devnook-register/references/cli-and-schema.md)

**Register a project** from its AI chat.

> Use devnook-register to inspect this project’s frontend, API and HTML pages. Verify commands, working directories, ports and project links. Save verified settings and report skipped items. Do not run project commands or start or stop services.

<details>
<summary>Examples for links, repairs, folder imports and selective sync</summary>

**Fill project links only** when services are already configured.

> Use devnook-register to fill in this project’s missing repository and product homepage URLs. Check Git remotes, project manifests and the README. Save verified URLs and preserve existing links and service settings.

Fields stay blank when there is no reliable source or when you previously cleared them yourself. Local development addresses are skipped for product homepages.

**Repair a command** after changing a package manager.

> Use devnook-register to inspect existing services. Correct only fields with clear evidence. Preserve IDs, preferences and secret references. Check the diff, save, and verify the result. Do not run project commands or start or stop services.

**[Import a directory](docs/PHASE-3.md#目录批量接入)**. Select **AI integrations → Add folder** and use the generated prompt with the chosen directory.

> Use devnook-register to inventory projects under the selected folder. Check local services, save verified missing entries and verify the result. Do not run project commands or start or stop services.

**[Sync selected projects](docs/PHASE-3.md#指定多项目同步)**. In **Sync projects**, choose existing projects and copy the prompt with their exact paths.

> Sync only the selected projects. Skip their parent directories. Add missing services and correct inaccurate fields by ID and revision. Preserve my preferences, save verified changes and report skipped items. Do not run project commands or start or stop services.

The assistant reports saved and skipped items. Starting a service requires separate confirmation. Use a folder import for missing items and selective sync for corrections.

</details>

The Skill skips `.env` and credential files. Check your AI client’s access and data settings before using it with private code.

### CLI

Use the CLI for terminal queries and scripts. It shares the local engine, configuration, and run history with the desktop app.

On macOS builds with the embedded CLI, run `/Applications/DevNook.app/Contents/MacOS/devnook-desktop --help` or use the executable’s absolute path if the app is installed elsewhere. You can also build the standalone `devnook` executable from source.

```sh
pnpm build:cli
./target/debug/devnook --help
./target/debug/devnook project list
./target/debug/devnook service list
./target/debug/devnook ports
./target/debug/devnook disk scan
./target/debug/devnook workspace list
```

The CLI also supports service logs, starts, stops, restarts, and startup plans, with a global `--json` output option. Operations that change runtime state follow the relevant preview and confirmation flow. See the [CLI reference](docs/PHASE-3.md#cli) in Chinese for commands.

## Data and process control

- **Read-only scanning.** Scans do not execute project scripts, install project dependencies, read `.env`, or follow symbolic links. Review candidates before importing.
- **Local data.** SQLite stores projects and ordinary configuration. macOS Keychain stores sensitive environment values; the database keeps references. Run logs redact registered secret values and use bounded storage.
- **Confirmed execution.** Saving configuration does not launch a command. Starts and restarts require short-lived confirmation tied to the configuration revision. Port conflicts block startup.
- **Independent external processes.** Associating a process with a project does not transfer ownership. Stopping an external service requires identity checks and PID confirmation, and sends SIGTERM only. Force-stop applies only to managed instances with separate confirmation.
- **Services outlive the window.** A separate Core and runner keep confirmed services and logs running after the GUI closes. DevNook installs no LaunchAgent. The backend can exit once no services are active and clients remain idle.

The default data directory is `~/Library/Application Support/com.devnook.desktop/`. Listening status comes from actual TCP snapshots: no detected listener does not establish that a project has stopped, and a failed read appears as unavailable. Local IPC trusts the current macOS user; it does not provide multi-user isolation or remote administration. See [data and runtime boundaries](docs/USAGE.md#数据与边界) in Chinese for details.

## Frequently asked questions

**Does an empty port list mean the service stopped?** A worker may never open a TCP port. Check its status and logs. Snapshot failures appear separately.

**What if the scanner misses my project?** Choose a more specific folder, scan deeper, register the directory manually or ask an AI assistant for a preview.

**Why is the API listed when I selected the frontend?** The plan includes dependencies and their readiness checks. Review which services need to start and which can be reused before confirming.

## Development and validation

```sh
pnpm check
pnpm format:check
pnpm test:ui
pnpm build
pnpm check:rust
pnpm test
```

The full Rust integration suite also requires **Python 3 and a JDK** and uses isolated data directories and test processes. The repository includes a macOS GitHub Actions workflow for type checks, formatting, UI data tests, Rust tests, CLI builds, and native desktop builds.

<details>
<summary>Build a Release DMG (Apple Silicon)</summary>

```sh
pnpm tauri build --no-bundle
APPLE_SIGNING_IDENTITY=- CI=true pnpm tauri bundle --bundles app,dmg
node scripts/record-release.mjs
```

The app is written to `target/release/bundle/macos/DevNook.app`; the DMG and checksum are under `target/release/bundle/dmg/`. The Release profile enables link-time optimization and symbol stripping. These commands use a local ad-hoc signature and do not establish Developer ID signing or Apple notarization. See the [Release guide](docs/RELEASING.md) for validation and distribution steps.

</details>

<details>
<summary>Build a local Debug app</summary>

```sh
pnpm tauri build --debug --bundles app
codesign --force --deep --sign - target/debug/bundle/macos/DevNook.app
codesign --verify --strict --deep target/debug/bundle/macos/DevNook.app
```

The output is `target/debug/bundle/macos/DevNook.app`. These commands apply a local ad-hoc signature for development validation; they do not provide Developer ID signing or Apple notarization. Debug bundle size does not represent the final Release installer size.

</details>

### Repository structure

```text
apps/
  desktop/
    src/              React + TypeScript interface
    src-tauri/        Tauri native adapter
  cli/                Standalone and embedded CLI
crates/
  devnook-core/       Scanning, storage, processes, services, and orchestration
site/                 Static Chinese and English product website
scripts/              Local builds, website generation, and checks
docs/                 Usage guides, design notes, and development records
```

DevNook uses **Tauri 2, React 19, TypeScript, Rust, and SQLite**. Business logic lives in Core; the desktop and CLI provide presentation and adapters. See [ARCHITECTURE.md](ARCHITECTURE.md) for implementation details.

## Documentation

Build the website with `pnpm site:build`, validate it with `pnpm site:check`, and preview it locally with `pnpm site:preview`. See [GitHub Pages](docs/GITHUB-PAGES.md) for deployment steps.

The following detailed guides are currently in Chinese. Both README versions cover the same setup, features, and operating boundaries.

| Document                                                                                      | Contents                                                                          |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [User guide](docs/USAGE.md)                                                                   | Project discovery, editor selection, services, appearance, language, and upgrades |
| [Service supervision](docs/PHASE-2.md)                                                        | Lifecycle, readiness checks, logs, and process identity                           |
| [Startup plans, CLI, and Agent Skill](docs/PHASE-3.md)                                                | Dependency orchestration, terminal commands, and project registration           |
| [Scanner design](docs/scanner-features-plan.md)                                               | Project manifests, module declarations, and scan limits                           |
| [Service eligibility](docs/service-eligibility-plan.md)                                       | Distinguishing services, development servers, and clients                         |
| [Architecture](ARCHITECTURE.md) · [Tech stack](TECH-STACK.md) · [Interface design](DESIGN.md) | Engineering structure and design conventions                                      |
| [Development record](docs/DEVELOPMENT-PLAN.md)                                                | Implemented features, recorded validation, and known limitations                  |

## Contributing

Contributions can include reproducible bugs, project recognition examples, translation fixes, and feature proposals.

- **Report a bug:** Include your macOS version, chip architecture, DevNook version, reproduction steps, and expected behavior. Remove sensitive information from logs and screenshots.
- **Improve recognition:** Provide a minimal manifest, directory layout, and expected result. Omit real credentials, `.env` files, and private source code.
- **Submit code:** Keep changes focused on one issue, include relevant validation, and discuss new behavior in an [issue](https://github.com/Acorn2/devnook/issues) first. Keep both README versions in sync.

Process control and scanning rules define key project boundaries. Preserve read-only scanning, explicit execution confirmation, process identity verification, and isolated tests. Fix problems without adding automatic force-kills or broadening permissions.

## License and acknowledgments

DevNook uses the [MIT License](LICENSE). Third-party dependencies retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Product research included CodeDeck, Runbox, and localhost. See the [reference research](docs/REFERENCE-RESEARCH.md) for recorded sources and reuse boundaries. The current implementation incorporates none of their source code or visual assets.
