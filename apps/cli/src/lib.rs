use clap::{Args, Parser, Subcommand};
use devnook_core::{
    access::{GrantInput, RequestContext},
    ipc::{self, CoreClient},
    model::{ProjectPageInput, ProjectPageKind, ProjectRegisterInput},
    service_model::*,
    supervisor::RunnerLauncher,
    workspace::*,
};
use serde::{de::DeserializeOwned, Serialize};
use serde_json::{json, Value};
use std::{
    ffi::OsString,
    io::{self, IsTerminal, Read, Write},
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Parser)]
#[command(
    name = "devnook",
    version,
    about = "DevNook 本地开发工作台 · 与桌面共享 Core"
)]
struct Cli {
    #[arg(long, global = true, env = "DEVNOOK_DATA_DIR")]
    data_dir: Option<PathBuf>,
    #[arg(long, global = true, help = "输出单行 JSON，预览与错误写入 stderr")]
    json: bool,
    #[arg(long, global = true, help = "确认本次操作；非交互环境的写操作必须提供")]
    yes: bool,
    #[command(subcommand)]
    command: Commands,
}
#[derive(Subcommand)]
enum Commands {
    Registration {
        #[command(subcommand)]
        command: RegistrationCommand,
    },
    Project {
        #[command(subcommand)]
        command: ProjectCommand,
    },
    Service {
        #[command(subcommand)]
        command: ServiceCommand,
    },
    Workspace {
        #[command(subcommand)]
        command: WorkspaceCommand,
    },
    Ports {
        #[command(subcommand)]
        command: Option<PortsCommand>,
    },
    Agent {
        #[command(subcommand)]
        command: AgentCommand,
    },
    Disk {
        #[command(subcommand)]
        command: DiskCommand,
    },
    Status,
}
#[derive(Subcommand)]
enum DiskCommand {
    /// 只读盘点本机磁盘余量与已登记项目的可清理临时目录。
    Scan,
}
#[derive(Subcommand)]
enum RegistrationCommand {
    /// Read-only project discovery without replacing the desktop scan.
    Scan {
        #[arg(long)]
        root: String,
    },
    Preview {
        #[arg(long)]
        batch: bool,
        /// Preview service changes in explicitly listed projects.
        #[arg(long, conflicts_with_all=["batch","desktop"])]
        sync: bool,
        /// Return a one-time batch ID for CLI apply instead of sending sync to the desktop.
        #[arg(long, requires = "sync")]
        cli_apply: bool,
        /// Send the preview to DevNook for interactive selection. No CLI write handle.
        #[arg(long, requires = "batch")]
        desktop: bool,
        #[arg(long)]
        file: PathBuf,
    },
    BatchApply {
        #[arg(long)]
        batch_id: String,
    },
    Apply {
        #[arg(long)]
        plan_id: String,
    },
}
#[derive(Subcommand)]
enum ProjectCommand {
    Inspect {
        #[arg(long, default_value = ".")]
        path: PathBuf,
    },
    List,
    Register {
        path: String,
        #[arg(long)]
        name: Option<String>,
        #[arg(long)]
        category: Option<String>,
        #[arg(long = "type")]
        project_type: Option<String>,
        #[arg(long = "framework")]
        frameworks: Vec<String>,
    },
    Page {
        #[command(subcommand)]
        command: ProjectPageCommand,
    },
    Scan {
        root: String,
        #[arg(
            long,
            default_value_t = 0,
            help = "0 按项目特征 / 模块声明发现；1–12 深度补扫非标准目录"
        )]
        depth: usize,
    },
    Import {
        scan_id: String,
        #[arg(required = true)]
        ids: Vec<String>,
    },
    Open {
        id: String,
        #[arg(long, default_value = "DEFAULT")]
        target: String,
    },
}
#[derive(Subcommand)]
enum ProjectPageCommand {
    List {
        project_id: String,
    },
    Save {
        project_id: String,
        #[arg(long)]
        name: String,
        #[arg(long, required_unless_present = "service", conflicts_with_all = ["service", "path"])]
        file: Option<String>,
        #[arg(long, requires = "path")]
        service: Option<String>,
        #[arg(long, requires = "service")]
        path: Option<String>,
        #[arg(long, default_value = "")]
        id: String,
        #[arg(long, default_value = "")]
        description: String,
    },
    Remove {
        project_id: String,
        page_id: String,
    },
    Open {
        project_id: String,
        page_id: String,
    },
}
#[derive(Subcommand)]
enum ServiceCommand {
    List,
    Status {
        id: String,
    },
    Save {
        file: PathBuf,
    },
    Start {
        id: String,
    },
    Stop {
        id: String,
    },
    Restart {
        id: String,
    },
    Logs {
        id: String,
        #[arg(long, default_value_t = 100)]
        limit: usize,
        #[arg(long, default_value = "")]
        query: String,
        #[arg(long)]
        run: Option<String>,
    },
    History {
        id: String,
    },
}
#[derive(Args)]
struct WorkspaceAction {
    id: String,
    #[arg(long, help = "返回运行 ID；后台继续编排")]
    no_wait: bool,
}
#[derive(Subcommand)]
enum WorkspaceCommand {
    List,
    Save { file: PathBuf },
    Status { id: String },
    History { id: String },
    Start(WorkspaceAction),
    Stop(WorkspaceAction),
}
#[derive(Subcommand)]
enum PortsCommand {
    Inspect { port: u16 },
}
#[derive(Subcommand)]
enum AgentCommand {
    List,
    Grant {
        name: String,
        #[arg(long)]
        service: Vec<String>,
        #[arg(long)]
        workspace: Vec<String>,
        #[arg(long)]
        project: Vec<String>,
        #[arg(long)]
        scan_root: Vec<String>,
    },
    Revoke {
        id: String,
    },
    Audit,
}
fn read_json<T: DeserializeOwned>(file: &PathBuf) -> Result<T, String> {
    let metadata = std::fs::metadata(file).map_err(|e| e.to_string())?;
    if metadata.len() > 131_072 {
        return Err("配置文件超过 128 KiB".into());
    }
    serde_json::from_slice(&std::fs::read(file).map_err(|e| e.to_string())?)
        .map_err(|_| "配置 JSON 格式无效".into())
}
fn output<T: Serialize>(value: &T, compact: bool) -> Result<(), String> {
    println!(
        "{}",
        if compact {
            serde_json::to_string(value)
        } else {
            serde_json::to_string_pretty(value)
        }
        .map_err(|e| e.to_string())?
    );
    Ok(())
}
fn confirm(yes: bool, preview: &impl Serialize) -> Result<(), String> {
    eprintln!(
        "{}",
        serde_json::to_string_pretty(preview).map_err(|e| e.to_string())?
    );
    if yes {
        return Ok(());
    }
    if !io::stdin().is_terminal() {
        return Err("写操作需要 --yes；上方预览尚未执行".into());
    }
    eprint!("确认执行？输入 yes：");
    io::stderr().flush().map_err(|e| e.to_string())?;
    let mut answer = String::new();
    io::stdin()
        .read_line(&mut answer)
        .map_err(|e| e.to_string())?;
    if answer.trim() == "yes" {
        Ok(())
    } else {
        Err("已取消".into())
    }
}
fn directory(value: Option<PathBuf>) -> Result<PathBuf, String> {
    value
        .or_else(|| {
            std::env::var_os("HOME")
                .map(|h| PathBuf::from(h).join("Library/Application Support/com.devnook.desktop"))
        })
        .ok_or("无法确定数据目录，请使用 --data-dir".into())
}
fn apply_batch(client: &CoreClient, mut id: String) -> Value {
    let mut results = Vec::new();
    let mut complete = 0;
    let mut interrupted = None;
    loop {
        let mut step: Value =
            match client.invoke_supported("registration_batch_next", json!({"batch_id":id})) {
                Ok(result) => result,
                Err(error) => {
                    // The last request may have reached Core. Do not retry or infer its outcome.
                    interrupted = Some(error);
                    break;
                }
            };
        if step["status"] == "complete" {
            complete += 1;
        }
        let next = step.as_object_mut().and_then(|obj| obj.remove("next_id"));
        results.push(step);
        let Some(Value::String(next)) = next else {
            break;
        };
        id = next;
    }
    let failed = results.len() - complete;
    let status = if interrupted.is_none() && failed == 0 {
        "complete"
    } else if complete > 0 || results.iter().any(|r| r["status"] == "partial") {
        "partial"
    } else {
        "failed"
    };
    json!({"mode":"batch-apply","status":status,"complete":complete,"not_complete":failed,
      "results":results,"interrupted":interrupted})
}

fn run(cli: Cli) -> Result<(), String> {
    let client = CoreClient::new(
        &directory(cli.data_dir)?,
        std::env::current_exe().map_err(|e| e.to_string())?,
    )?
    .with_context(RequestContext {
        origin: "CLI".into(),
        credential: String::new(),
        read_only: false,
    });
    let result: Value = match cli.command {
        Commands::Registration { command } => match command {
            RegistrationCommand::Scan { root } => {
                client.invoke_supported("registration_scan", json!({"root":root}))?
            }
            RegistrationCommand::BatchApply { batch_id } => {
                confirm(cli.yes, &json!({"action":"registration_batch_apply"}))?;
                apply_batch(&client, batch_id)
            }
            RegistrationCommand::Preview {
                file,
                batch,
                sync,
                desktop,
                cli_apply,
            } => {
                let reader: Box<dyn Read> = if file == Path::new("-") {
                    Box::new(io::stdin())
                } else {
                    Box::new(std::fs::File::open(file).map_err(|_| "无法打开登记清单")?)
                };
                let mut bytes = Vec::new();
                reader
                    .take(245761)
                    .read_to_end(&mut bytes)
                    .map_err(|_| "无法读取登记清单")?;
                if bytes.len() > 245760 {
                    return Err("登记清单超过 240 KiB".into());
                }
                let plan: Value =
                    serde_json::from_slice(&bytes).map_err(|_| "登记清单 JSON 格式无效")?;
                let method = if cli_apply {
                    "registration_sync_preview"
                } else if sync {
                    "registration_sync_submit"
                } else if desktop {
                    "registration_batch_submit"
                } else if batch {
                    "registration_batch_preview"
                } else {
                    "registration_preview"
                };
                client.invoke_supported(method, json!({"plan":plan}))?
            }
            RegistrationCommand::Apply { plan_id } => {
                confirm(cli.yes, &json!({"action":"registration_apply"}))?;
                client.invoke_supported("registration_apply", json!({"plan_id":plan_id}))?
            }
        },
        Commands::Status => client.invoke("ping", json!({}))?,
        Commands::Disk { command } => match command {
            DiskCommand::Scan => {
                serde_json::to_value(client.disk_usage_scan()?).map_err(|e| e.to_string())?
            }
        },
        Commands::Project { command } => match command {
            ProjectCommand::Inspect { path } => {
                let path = std::env::current_dir()
                    .map_err(|_| "当前目录不可访问")?
                    .join(path);
                client.invoke_supported("project_inspect", json!({"path":path}))?
            }
            ProjectCommand::List => serde_json::to_value(client.projects()?).unwrap(),
            ProjectCommand::Register {
                path,
                name,
                category,
                project_type,
                frameworks,
            } => {
                let input = ProjectRegisterInput {
                    path,
                    name,
                    category,
                    project_type,
                    frameworks: (!frameworks.is_empty()).then_some(frameworks),
                };
                confirm(cli.yes, &json!({"action":"register_project","input":input}))?;
                json!(client.register_project(input)?)
            }
            ProjectCommand::Page { command } => match command {
                ProjectPageCommand::List { project_id } => {
                    let project = client
                        .projects()?
                        .into_iter()
                        .find(|project| project.candidate.id == project_id)
                        .ok_or("项目记录不存在")?;
                    json!(project.pages)
                }
                ProjectPageCommand::Save {
                    project_id,
                    name,
                    file,
                    service,
                    path,
                    id,
                    description,
                } => {
                    let (kind, relative_path) = match file {
                        Some(file) => (ProjectPageKind::LocalHtml, file),
                        None => (
                            ProjectPageKind::ServicePath,
                            path.ok_or("服务页面需要 --path")?,
                        ),
                    };
                    let input = ProjectPageInput {
                        id,
                        project_id,
                        name,
                        kind,
                        relative_path,
                        service_id: service,
                        description,
                    };
                    confirm(
                        cli.yes,
                        &json!({"action":"save_project_page","input":input}),
                    )?;
                    json!(client.save_project_page(input)?)
                }
                ProjectPageCommand::Remove {
                    project_id,
                    page_id,
                } => {
                    confirm(
                        cli.yes,
                        &json!({"action":"remove_project_page","project_id":project_id,"page_id":page_id}),
                    )?;
                    json!(client.remove_project_page(&project_id, &page_id)?)
                }
                ProjectPageCommand::Open {
                    project_id,
                    page_id,
                } => {
                    confirm(
                        cli.yes,
                        &json!({"action":"open_project_page","project_id":project_id,"page_id":page_id}),
                    )?;
                    json!({"opened":client.open_project_page(&project_id, &page_id)?})
                }
            },
            ProjectCommand::Scan { root, depth } => {
                let id = client.scan_start(root, depth)?;
                loop {
                    let status = client.scan_status(&id)?;
                    if status.status != "scanning" {
                        break serde_json::to_value(status).unwrap();
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }
            }
            ProjectCommand::Import { scan_id, ids } => {
                confirm(
                    cli.yes,
                    &json!({"action":"import_projects","scan_id":scan_id,"ids":ids,"preview":client.scan_status(&scan_id)?}),
                )?;
                serde_json::to_value(client.import_projects(&scan_id, ids)?).unwrap()
            }
            ProjectCommand::Open { id, target } => {
                confirm(
                    cli.yes,
                    &json!({"action":"open_project","id":id,"target":target}),
                )?;
                client.open_project(&id, &target)?;
                Value::Null
            }
        },
        Commands::Service { command } => {
            let restarting = matches!(&command, ServiceCommand::Restart { .. });
            match command {
                ServiceCommand::List => serde_json::to_value(client.services()?).unwrap(),
                ServiceCommand::Status { id } => serde_json::to_value(
                    client
                        .services()?
                        .into_iter()
                        .find(|s| s.definition.id == id)
                        .ok_or("服务不存在")?,
                )
                .unwrap(),
                ServiceCommand::Save { file } => {
                    let input: ServiceSave = read_json(&file)?;
                    confirm(
                        cli.yes,
                        &json!({"action":"save_service","definition":input.definition,"secret_keys":input.secret_values.keys().collect::<Vec<_>>()}),
                    )?;
                    serde_json::to_value(client.save_service(input)?).unwrap()
                }
                ServiceCommand::Start { id } | ServiceCommand::Restart { id } => {
                    let action = if restarting { "restart" } else { "start" };
                    let preview = client.prepare_service_action(&id, action)?;
                    confirm(cli.yes, &preview)?;
                    let run = client.confirm_service_action(&preview.token)?;
                    if !run.state.active() {
                        return Err(run.error.unwrap_or("服务启动失败".into()));
                    }
                    serde_json::to_value(run).unwrap()
                }
                ServiceCommand::Stop { id } => {
                    let run = client
                        .service_history(&id)?
                        .into_iter()
                        .next()
                        .ok_or("没有运行实例")?;
                    confirm(cli.yes, &json!({"action":"stop_service","service":run}))?;
                    serde_json::to_value(client.stop_service_run(&id, &run.id)?).unwrap()
                }
                ServiceCommand::History { id } => {
                    serde_json::to_value(client.service_history(&id)?).unwrap()
                }
                ServiceCommand::Logs {
                    id,
                    limit,
                    query,
                    run,
                } => {
                    let run = run
                        .or_else(|| {
                            client
                                .service_history(&id)
                                .ok()?
                                .first()
                                .map(|r| r.id.clone())
                        })
                        .ok_or("没有运行日志")?;
                    serde_json::to_value(client.service_logs(&run, limit, &query)?).unwrap()
                }
            }
        }
        Commands::Workspace { command } => {
            let stopping = matches!(&command, WorkspaceCommand::Stop(_));
            match command {
                WorkspaceCommand::List => serde_json::to_value(client.workspaces()?).unwrap(),
                WorkspaceCommand::Save { file } => {
                    let group: WorkspaceGroup = read_json(&file)?;
                    confirm(cli.yes, &group)?;
                    serde_json::to_value(client.save_workspace(group)?).unwrap()
                }
                WorkspaceCommand::Status { id } => {
                    serde_json::to_value(client.workspace_history(&id)?.first()).unwrap()
                }
                WorkspaceCommand::History { id } => {
                    serde_json::to_value(client.workspace_history(&id)?).unwrap()
                }
                WorkspaceCommand::Start(args) | WorkspaceCommand::Stop(args) => {
                    let action = if stopping { "stop" } else { "start" };
                    let preview = client.prepare_workspace_action(&args.id, action)?;
                    confirm(cli.yes, &preview)?;
                    let mut run = client.confirm_workspace_action(&preview.token)?;
                    eprintln!("workspace run: {}", run.id);
                    while !args.no_wait && run.busy() {
                        std::thread::sleep(Duration::from_millis(150));
                        run = client
                            .workspace_history(&args.id)?
                            .into_iter()
                            .find(|r| r.id == run.id)
                            .ok_or("工作区记录不存在")?;
                    }
                    output(&run, cli.json)?;
                    if ["FAILED", "ROLLBACK_FAILED"].contains(&run.state.as_str()) {
                        return Err(run.error.unwrap_or("工作区执行失败".into()));
                    }
                    return Ok(());
                }
            }
        }
        Commands::Ports { command } => {
            let ports = client.ports()?;
            match command {
                None => serde_json::to_value(ports).unwrap(),
                Some(PortsCommand::Inspect { port }) => {
                    let mut details = Vec::new();
                    for pid in ports
                        .iter()
                        .filter(|p| p.port == port)
                        .map(|p| p.pid)
                        .collect::<std::collections::BTreeSet<_>>()
                    {
                        details.push(client.inspect(pid)?);
                    }
                    serde_json::to_value(details).unwrap()
                }
            }
        }
        Commands::Agent { command } => match command {
            AgentCommand::List => client.invoke("agent_grants", json!({}))?,
            AgentCommand::Audit => client.invoke("access_audits", json!({}))?,
            AgentCommand::Grant {
                name,
                service,
                workspace,
                project,
                scan_root,
            } => {
                let input = GrantInput {
                    name,
                    service_ids: service,
                    workspace_ids: workspace,
                    project_ids: project,
                    scan_roots: scan_root,
                };
                confirm(
                    cli.yes,
                    &json!({"action":"create_agent_grant","scope":input,"note":"包含工作区和服务的所有依赖；配置变化后需重新授权"}),
                )?;
                client.invoke("create_agent_grant", json!({"input":input}))?
            }
            AgentCommand::Revoke { id } => {
                confirm(cli.yes, &json!({"action":"revoke_agent_grant","id":id}))?;
                client.invoke("revoke_agent_grant", json!({"id":id}))?
            }
        },
    };
    output(&result, cli.json)?;
    if result["mode"] == "batch-apply" && result["status"] != "complete" {
        return Err("批量登记未全部完成，请核对 results 和 interrupted，重新盘点后再预览".into());
    }
    if result["mode"] == "apply" && result["status"] != "complete" {
        return Err("登记未完成，请检查 completed 和 remaining 并重新预览".into());
    }
    Ok(())
}
/// The desktop executable only enters the CLI for known first arguments.
pub fn is_cli_invocation(args: &[OsString]) -> bool {
    let Some(arg) = args.get(1).and_then(|arg| arg.to_str()) else {
        return false;
    };
    if arg.starts_with("-psn_") {
        return false;
    }
    matches!(
        arg,
        "project"
            | "registration"
            | "service"
            | "workspace"
            | "ports"
            | "agent"
            | "disk"
            | "status"
            | "--data-dir"
            | "--json"
            | "--yes"
            | "-h"
            | "--help"
            | "help"
            | "-V"
            | "--version"
    ) || arg.starts_with("--data-dir=")
}

pub fn run_from_args<I, T>(args: I) -> i32
where
    I: IntoIterator<Item = T>,
    T: Into<OsString> + Clone,
{
    match Cli::try_parse_from(args) {
        Ok(cli) => exit_code(run(cli)),
        Err(error) => {
            let code = error.exit_code();
            let _ = error.print();
            code
        }
    }
}

pub fn run_standalone() -> ! {
    let args: Vec<_> = std::env::args_os().collect();
    let internal = match args.get(1).and_then(|arg| arg.to_str()) {
        Some("--devnook-worker") => Some(devnook_core::service_worker::from_stdin()),
        Some("--devnook-core") => Some(
            args.get(2)
                .ok_or("缺少 Core 数据目录".into())
                .and_then(|path| ipc::serve(Path::new(path), RunnerLauncher::current()?)),
        ),
        _ => None,
    };
    std::process::exit(match internal {
        Some(result) => exit_code(result),
        None => run_from_args(args),
    })
}

fn exit_code(result: Result<(), String>) -> i32 {
    if let Err(error) = result {
        eprintln!("DevNook: {error}");
        1
    } else {
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_dispatch_recognizes_only_explicit_cli_entries() {
        assert!(!is_cli_invocation(&[]));
        assert!(!is_cli_invocation(&["devnook-desktop".into()]));
        for arg in [
            "project",
            "registration",
            "service",
            "workspace",
            "ports",
            "agent",
            "disk",
            "status",
            "--data-dir",
            "--data-dir=/tmp/x",
            "--json",
            "--yes",
            "-h",
            "--help",
            "help",
            "-V",
            "--version",
        ] {
            assert!(
                is_cli_invocation(&["devnook-desktop".into(), arg.into()]),
                "{arg}"
            );
        }
        for arg in [
            "-psn_0_12345",
            "-AppleLanguages",
            "-NSDocumentRevisionsDebugMode",
            "--devnook-worker",
            "--devnook-core",
            "--data-directory",
            "mcp",
            "unknown",
        ] {
            assert!(
                !is_cli_invocation(&["devnook-desktop".into(), arg.into(), "--help".into()]),
                "{arg}"
            );
        }
    }

    #[test]
    fn project_page_save_requires_exactly_one_kind_of_target() {
        let prefix = [
            "devnook", "project", "page", "save", "project", "--name", "Docs",
        ];
        for suffix in [
            vec![],
            vec!["--path", "/docs"],
            vec!["--service", "api"],
            vec!["--file", "test.html", "--service", "api", "--path", "/docs"],
            vec!["--file", "test.html", "--path", "/docs"],
        ] {
            assert!(Cli::try_parse_from([prefix.as_slice(), suffix.as_slice()].concat()).is_err());
        }
        for suffix in [
            vec!["--file", "test.htm"],
            vec!["--service", "api", "--path", "/docs?q=one#anchor"],
        ] {
            let cli = Cli::try_parse_from(
                [prefix.as_slice(), suffix.as_slice(), &["--yes", "--json"]].concat(),
            )
            .unwrap();
            assert!(cli.yes && cli.json);
            assert!(matches!(
                cli.command,
                Commands::Project {
                    command: ProjectCommand::Page {
                        command: ProjectPageCommand::Save { .. }
                    }
                }
            ));
        }
    }
}
