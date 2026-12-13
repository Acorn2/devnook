import { t } from './i18n';
import type {
  PortBinding,
  Project,
  ServiceActionPreview,
  ServiceDefinition,
  ServiceDraft,
  ServiceState,
  ServiceView,
  WorkspaceRun,
} from './types';

type ProjectIdentity = Pick<Project, 'name' | 'canonical_path'>;
export interface ServiceIdentity {
  title: string;
  qualifier: string;
}

export const needsAttention = (state?: ServiceState) =>
  !!state && ['BLOCKED', 'CRASHED', 'UNKNOWN'].includes(state);

export const serviceIsActive = (state?: ServiceState) =>
  !!state && ['STARTING', 'RUNNING', 'READY', 'STOPPING', 'UNKNOWN'].includes(state);

export function workspaceStopLabel(run?: Pick<WorkspaceRun, 'state' | 'cancel_requested'>) {
  if (run?.state === 'ROLLBACK_FAILED') return t('重新核对并重试停止…');
  if (run?.state === 'READY') return t('停止本次运行');
  if (run?.state === 'STARTING' && !run.cancel_requested) return t('取消并回滚');
  return null;
}

const serviceLabels: Record<ServiceState, string> = {
  STOPPED: '已停止',
  STARTING: '正在启动',
  RUNNING: '运行中 · 未就绪',
  READY: '已就绪',
  STOPPING: '正在停止',
  BLOCKED: '启动被阻断',
  CRASHED: '运行失败',
  UNKNOWN: '身份待核验',
};
const compactLabels: Partial<Record<ServiceState, string>> = {
  STARTING: '启动中',
  STOPPING: '停止中',
  RUNNING: '未就绪',
  UNKNOWN: '待核验',
  BLOCKED: '已阻断',
  CRASHED: '失败',
};
export function serviceStateLabel(state?: ServiceState, compact = false) {
  if (!state) return t('未启动');
  return t((compact && compactLabels[state]) || serviceLabels[state]);
}

const checkLabels = {
  PROCESS: '进程检查',
  PORT: '端口检查',
  HTTP: 'HTTP 检查',
  LOG_PHRASE: '日志检查',
};

export function runFeedback({ definition, current_run: run }: ServiceView) {
  if (!run || run.project_id !== definition.project_id || run.service_id !== definition.id)
    return null;
  // The current configuration may have been edited since this run started.
  const check =
    run.revision && run.revision === definition.revision
      ? t(checkLabels[definition.readiness.kind])
      : t('就绪检查');
  const started = run.started_at;
  const ended = run.stopped_at;
  const exit = run.exit_code != null ? t('退出码 {{0}}', [run.exit_code]) : '';
  switch (run.state) {
    case 'STARTING':
      return { label: t('已提交启动'), at: started, event: t('启动时间') };
    case 'RUNNING':
      return run.ready_at
        ? { label: t('此前已就绪，当前未通过检查'), at: run.ready_at, event: t('首次就绪') }
        : { label: t('等待{{0}}通过', [check]), at: started, event: t('启动时间') };
    case 'READY':
      return { label: t('{{0}}通过', [check]), at: run.ready_at, event: t('首次就绪') };
    case 'STOPPING':
      return {
        label: t('等待进程退出'),
        at: run.stop_requested_at_ms ? Math.floor(run.stop_requested_at_ms / 1000) : null,
        event: t('请求停止'),
      };
    case 'STOPPED':
    case 'CRASHED':
      return { label: exit || t('运行结束'), at: ended, event: t('结束时间') };
    case 'BLOCKED':
      return { label: t('启动请求被阻断'), at: ended, event: t('阻断时间') };
    case 'UNKNOWN':
      return { label: t('身份未确认，暂不可启停'), at: null, event: '' };
  }
}

export type RunNotice = {
  runId: string;
  serviceId: string;
  projectId: string;
  name: string;
  state: ServiceState | null;
};

// A later instance of this service cannot complete an earlier action.
export function reconcileRunNotice(
  notice: RunNotice | null,
  services: ServiceView[] | null,
): RunNotice | null {
  if (!notice) return null;
  if (!services) return notice.state === null ? notice : { ...notice, state: null };
  const view = services.find(
    ({ definition }) =>
      definition.id === notice.serviceId && definition.project_id === notice.projectId,
  );
  const run = view?.current_run;
  if (
    !view ||
    !run ||
    run.id !== notice.runId ||
    run.service_id !== notice.serviceId ||
    run.project_id !== notice.projectId
  )
    return null;
  if (notice.state === run.state && notice.name === view.definition.name) return notice;
  return { ...notice, name: view.definition.name, state: run.state };
}

function pnpmFilteredLaunch(definition: ServiceDefinition) {
  if (definition.shell_mode || definition.executable?.split('/').pop() !== 'pnpm') return;
  const [option, ...args] = definition.args;
  let packageName;
  if (option === '--filter' || option === '-F') packageName = args.shift();
  else if (option?.startsWith('--filter=')) packageName = option.slice('--filter='.length);
  if (!packageName) return;
  if (args[0] === 'run') args.shift();
  return { packageName, script: args.length === 1 ? args[0] : undefined };
}

export function pendingServiceDrafts(
  drafts: ServiceDraft[],
  services: ServiceView[],
  query: string,
) {
  const search = query.toLowerCase();
  return drafts.filter(
    ({ definition, command, workspace_launch }) =>
      !services.some(({ definition: saved }) => {
        if (saved.project_id !== definition.project_id) return false;
        const target = pnpmFilteredLaunch(saved);
        if (!target) return saved.working_directory === definition.working_directory;
        return (
          workspace_launch?.working_directory === saved.working_directory &&
          target.packageName === workspace_launch.package_name &&
          target.script === workspace_launch.script
        );
      }) &&
      [definition.name, command, definition.working_directory]
        .join(' ')
        .toLowerCase()
        .includes(search),
  );
}

export function groupServiceDrafts(pending: ServiceDraft[], drafts: ServiceDraft[], root?: string) {
  const hasChildDraft =
    !!root && drafts.some((draft) => draft.definition.working_directory !== root);
  const primaryDrafts: ServiceDraft[] = [];
  const otherDrafts: ServiceDraft[] = [];
  for (const draft of pending) {
    const isOther =
      hasChildDraft && draft.definition.working_directory === root && !draft.independent_entrypoint;
    (isOther ? otherDrafts : primaryDrafts).push(draft);
  }
  return { primaryDrafts, otherDrafts };
}

// These are display choices, never process ownership or permission to stop one.
// A user selects an instance; Core independently validates and binds the preview.
export function externalServiceChoices(
  ports: PortBinding[],
  projectId: string,
  available: boolean,
) {
  if (!available) return [];
  const groups = new Map<number, PortBinding[]>();
  for (const binding of ports) {
    if (
      binding.source !== 'OBSERVED' ||
      binding.process_kind !== 'SERVICE' ||
      binding.project_id !== projectId
    )
      continue;
    const group = groups.get(binding.pid) || [];
    group.push(binding);
    groups.set(binding.pid, group);
  }
  return [...groups.values()].sort((a, b) => a[0].pid - b[0].pid);
}

export function externalPortConflict(service: ServiceDefinition, choices: PortBinding[][]) {
  return choices.some((bindings) => bindings.some((b) => service.expected_ports.includes(b.port)));
}

export function serviceCommandSummary(
  definition: Pick<ServiceDefinition, 'executable' | 'args' | 'shell_mode'>,
) {
  const prefix = definition.shell_mode ? '/bin/zsh -lc ' : '';
  const args = definition.args.length
    ? ' ' + definition.args.map((arg) => JSON.stringify(arg)).join(' ')
    : '';
  return `${prefix}${definition.executable}${args}`.trim();
}

export function redactDiagnosticLogLine(line: string): string {
  return line
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    .replace(/([a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:)([^@\s/]+)(@)/gi, '$1[REDACTED]$3')
    .replace(/\b([A-Za-z_][A-Za-z0-9_]*)=([^\s"'`]+)/g, (full, key: string) =>
      isSensitiveEnvKey(key) ? `${key}=[REDACTED]` : full,
    );
}

export function selectDiagnosticLogLines(
  lines: string[],
  maxLines = 25,
): { lines: string[]; prioritizedStderr: boolean } {
  if (!lines.length || maxLines <= 0) return { lines: [], prioritizedStderr: false };
  const stderrLines = filterLogLines(lines, 'STDERR');
  const prioritizedStderr = stderrLines.length > 0;
  const source = prioritizedStderr ? stderrLines : lines;
  return {
    lines: source.slice(-maxLines).map((line) => redactDiagnosticLogLine(formatLogTimestamp(line))),
    prioritizedStderr,
  };
}

export interface ServiceFailurePromptInput {
  definition: Pick<
    ServiceDefinition,
    'id' | 'name' | 'working_directory' | 'executable' | 'args' | 'shell_mode' | 'expected_ports'
  >;
  project?: ProjectIdentity;
  run?: { error?: string | null; exit_code?: number | null } | null;
  logLines?: string[];
  maxLogLines?: number;
}

export function serviceFailureRepairPrompt({
  definition,
  project,
  run,
  logLines = [],
  maxLogLines = 25,
}: ServiceFailurePromptInput) {
  const contextLines = [
    project ? `project: ${project.name} (${project.canonical_path})` : '',
    `service_name: ${definition.name}`,
    `service_id: ${JSON.stringify(definition.id)}`,
    `working_directory: ${definition.working_directory}`,
    `command: ${serviceCommandSummary(definition)}`,
    definition.expected_ports.length
      ? `expected_ports: ${definition.expected_ports.join(', ')}`
      : '',
    run?.exit_code !== null && run?.exit_code !== undefined ? `exit_code: ${run.exit_code}` : '',
    run?.error ? `error: ${t(run.error)}` : '',
  ].filter(Boolean);

  const selectedLogs = selectDiagnosticLogLines(logLines, maxLogLines);
  const sections = [
    t(
      '用 devnook-register 排查并修复这个 DevNook 服务的启动配置（只更新已有服务，不要新建重复配置）：',
    ),
    contextLines.join('\n'),
  ];

  if (selectedLogs.lines.length) {
    sections.push(
      [
        selectedLogs.prioritizedStderr
          ? t('最近错误日志片段（已优先提取 stderr）：')
          : t('最近运行日志片段：'),
        '```text',
        ...selectedLogs.lines,
        '```',
      ].join('\n'),
    );
  }

  sections.push(
    [
      t(
        '请先只读检查项目文件（如 package.json、pyproject.toml、Makefile、README 等）和上述日志，判断启动命令或工作目录问题；不要读取 .env，不要直接执行项目脚本或自动启动服务。',
      ),
      t(
        '确认正确配置后，请复用上面的 service_id（{{0}}）通过 devnook-register（先 --inspect 核对，再 --dry-run 预览，由我在 DevNook 桌面确认保存，不要执行 --apply --plan-id）更新该已有服务配置，不要重复创建新服务。',
        [definition.id],
      ),
      t(
        '若尚未安装 devnook-register，可直接给出修改后的启动命令与工作目录建议，方便我在 DevNook 中手动修改。',
      ),
    ].join('\n'),
  );

  return sections.join('\n\n');
}

export interface ProjectServiceDiscoveryPromptInput {
  project: Pick<Project, 'id' | 'name' | 'canonical_path'>;
  services: Pick<
    ServiceDefinition,
    'id' | 'name' | 'working_directory' | 'executable' | 'args' | 'shell_mode' | 'expected_ports'
  >[];
}

export function projectServiceDiscoveryPrompt({
  project,
  services,
}: ProjectServiceDiscoveryPromptInput) {
  const headerLines = [
    `project: ${project.name} (${project.canonical_path})`,
    `project_id: ${JSON.stringify(project.id)}`,
  ];

  const existingSection = services.length
    ? [
        t('DevNook 中已登记的服务（请保留，不要重复创建）：'),
        ...services.map((svc) => {
          const relDir = relativeServiceDirectory(svc.working_directory, project);
          const ports = svc.expected_ports.length
            ? `, ports: ${svc.expected_ports.join(', ')}`
            : '';
          return `- ${svc.name} (service_id: ${JSON.stringify(svc.id)}, cwd: ${relDir}, command: ${serviceCommandSummary(svc)}${ports})`;
        }),
      ].join('\n')
    : t('DevNook 中当前尚未登记任何服务。');

  const instructions = [
    t(
      '请先只读盘点当前项目的所有本地前后端服务与独立 HTML 页面（可检查 package.json、pyproject.toml、.venv、Makefile、README、AGENTS.md、前端代理配置等）；不要读取 .env，不要执行项目代码或自动启动服务。',
    ),
    t(
      '重点补全自动扫描遗漏的服务（例如子目录中的 Python/Go/Java 后端模块或自定义启动脚本），已有服务若配置正确请保持不变，避免创建重复条目；如果前后端需要联动启动，也可顺带建议一个启动方案。',
    ),
    t(
      '请用 devnook-register 的 --inspect 核对现有配置和启动建议，用 --dry-run 展示差异与依据，由我在 DevNook 桌面确认保存，不要执行 --apply --plan-id。',
    ),
    t(
      '若尚未安装 devnook-register，可直接列出每个遗漏服务的名称、工作目录、启动命令和预期端口，方便我在 DevNook 中手动添加。',
    ),
  ].join('\n');

  return [
    t('用 devnook-register 补全这个 DevNook 项目的本地服务配置：'),
    headerLines.join('\n'),
    existingSection,
    instructions,
  ].join('\n\n');
}

export function relativeServiceDirectory(directory: string, project?: ProjectIdentity) {
  const root = project?.canonical_path;
  if (directory === root) return '.';
  return root && directory.startsWith(root + '/') ? '.' + directory.slice(root.length) : directory;
}

export function serviceChoiceLabels(services: ServiceView[], projects: Project[]) {
  const labels = new Map<string, string>();
  const groups = new Map<string, ServiceDefinition[]>();
  const byProject = new Map(projects.map((project) => [project.id, project]));
  for (const { definition } of services) {
    const name = byProject.get(definition.project_id)?.name || definition.project_id;
    const label = [name, definition.name].join(' / ');
    const group = groups.get(label) || [];
    group.push(definition);
    groups.set(label, group);
  }
  for (const [label, group] of groups) {
    for (const service of group) {
      let text = label;
      if (group.length > 1) {
        const sameProject = group.every((other) => other.project_id === service.project_id);
        const directory = relativeServiceDirectory(
          service.working_directory,
          sameProject ? byProject.get(service.project_id) : undefined,
        );
        text += ' · ' + directory;
        if (
          group.some(
            (other) =>
              other.id !== service.id && other.working_directory === service.working_directory,
          )
        )
          text += ' · ' + service.id;
      }
      labels.set(service.id, text);
    }
  }
  return labels;
}

export function managedServiceIdentity(
  definition: Pick<ServiceDefinition, 'name' | 'working_directory'>,
  project: ProjectIdentity | undefined,
  projectScoped: boolean,
): ServiceIdentity {
  const directory = relativeServiceDirectory(definition.working_directory, project);
  return {
    title: projectScoped ? definition.name : project?.name || t('已移除的项目'),
    qualifier: [definition.name, directory !== '.' && directory].filter(Boolean).join(' · '),
  };
}

export function externalServiceIdentity(
  bindings: PortBinding[],
  project: ProjectIdentity | undefined,
  projectScoped: boolean,
  portsAvailable: boolean,
): ServiceIdentity {
  const process = bindings[0];
  const directory = relativeServiceDirectory(process.cwd || '', project);
  // Only a path inside the associated project can name a component. Runtime
  // names and ports do not provide evidence of a frontend/backend role.
  const ports = [...new Set(bindings.map((binding) => binding.port))]
    .sort((a, b) => a - b)
    .map((port) => `:${port}`)
    .join(' · ');
  const portLabel = portsAvailable ? ports : t('端口状态未知');
  const qualifier = directory.startsWith('./')
    ? `${directory} · ${portLabel}`
    : t('外部服务 · {{0}}', [portLabel]);
  return {
    title: projectScoped ? qualifier : project?.name || t('未关联项目'),
    qualifier,
  };
}

export function formatMemoryBytes(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatCpuTime(ms?: number | null): string {
  if (ms === undefined || ms === null || ms <= 0) return '';
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSecs = Math.floor(seconds % 60);
  return `${minutes}m ${remainingSecs}s`;
}

export function formatLogTimestamp(line: string): string {
  const match = line.match(/^\[(\d{10}|\d{13})\](.*)$/);
  if (!match) return line;
  const num = parseInt(match[1], 10);
  const ms = match[1].length === 10 ? num * 1000 : num;
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `[${hh}:${mm}:${ss}]${match[2]}`;
}

export type LogStream = 'stdout' | 'stderr' | 'system' | 'unmarked';
export type LogStreamFilter = 'ALL' | 'STDOUT' | 'STDERR' | 'SYSTEM';

// Only split a recognized runner prefix. Keep every character of the formatted line.
export function logColumns(formatted: string) {
  const prefix = formatted.match(/^(\[\d{2}:\d{2}:\d{2}\] )(\[(?:stdout|stderr|system)\] ?)/);
  if (!prefix) return null;
  return { time: prefix[1], source: prefix[2], message: formatted.slice(prefix[0].length) };
}

export function classifyLogStream(line: string): LogStream {
  const tagged = line.match(/^\[[^\]]+\]\s+\[(stdout|stderr|system)\]/);
  if (tagged) return tagged[1] as LogStream;
  if (line.includes('[stderr]')) return 'stderr';
  if (line.includes('[system]')) return 'system';
  return line.startsWith('[stdout]') ? 'stdout' : 'unmarked';
}

export function filterLogLines(lines: string[], stream: LogStreamFilter): string[] {
  if (stream === 'ALL') return lines;
  const wanted = stream.toLowerCase();
  return lines.filter((line) => classifyLogStream(line) === wanted);
}

export function highlightTextParts(
  text: string,
  query: string,
): { text: string; match: boolean }[] {
  const needle = query.trim();
  if (!needle) return [{ text, match: false }];
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const parts: { text: string; match: boolean }[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const found = lowerText.indexOf(lowerNeedle, cursor);
    if (found < 0) {
      parts.push({ text: text.slice(cursor), match: false });
      break;
    }
    if (found > cursor) {
      parts.push({ text: text.slice(cursor, found), match: false });
    }
    parts.push({ text: text.slice(found, found + needle.length), match: true });
    cursor = found + needle.length;
  }
  return parts.length ? parts : [{ text, match: false }];
}

const SENSITIVE_KEY_PARTS = [
  'TOKEN',
  'PASSWORD',
  'PASSWD',
  'SECRET',
  'API_KEY',
  'PRIVATE_KEY',
  'AUTHORIZATION',
  'AUTH',
  'COOKIE',
  'ACCESS_KEY',
  'CREDENTIAL',
];

export function isSensitiveEnvKey(key: string): boolean {
  const upper = key.trim().toUpperCase();
  if (!upper) return false;
  return SENSITIVE_KEY_PARTS.some((part) => upper.includes(part)) || upper.endsWith('_KEY');
}

export function splitSensitiveEnvLines(envText: string): {
  plainLines: string[];
  sensitiveEntries: { key: string; value: string }[];
} {
  const plainLines: string[] = [];
  const sensitiveEntries: { key: string; value: string }[] = [];
  for (const rawLine of envText.split('\n')) {
    if (!rawLine.trim()) continue;
    const split = rawLine.indexOf('=');
    if (split < 1) {
      plainLines.push(rawLine);
      continue;
    }
    const key = rawLine.slice(0, split).trim();
    const value = rawLine.slice(split + 1);
    const hasCredentialUrl = value.includes('://') && value.includes('@');
    if (isSensitiveEnvKey(key) || hasCredentialUrl) {
      sensitiveEntries.push({ key, value });
    } else {
      plainLines.push(rawLine);
    }
  }
  return { plainLines, sensitiveEntries };
}

export interface ServiceProjectGroup {
  projectId: string;
  projectName: string;
  favorite: boolean;
  services: ServiceView[];
}

export function groupServicesByProject(
  items: ServiceView[],
  projects: Pick<Project, 'id' | 'name' | 'is_favorite'>[],
): ServiceProjectGroup[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const groups = new Map<string, ServiceProjectGroup>();
  for (const item of items) {
    const id = item.definition.project_id;
    let group = groups.get(id);
    if (!group) {
      const project = byId.get(id);
      group = {
        projectId: id,
        projectName: project?.name || t('已移除的项目'),
        favorite: !!project?.is_favorite,
        services: [],
      };
      groups.set(id, group);
    }
    group.services.push(item);
  }
  return [...groups.values()];
}

export function duplicateServiceDefinition(
  definition: ServiceDefinition,
  suffix: string,
): ServiceDefinition {
  const utf8 = new TextEncoder();
  let remaining = 160 - utf8.encode(suffix).length;
  let baseName = '';
  for (const character of definition.name.trim()) {
    const length = utf8.encode(character).length;
    if (length > remaining) break;
    baseName += character;
    remaining -= length;
  }
  return {
    ...definition,
    id: '',
    revision: '',
    name: baseName.trimEnd() + suffix,
    args: [...definition.args],
    environment: { ...definition.environment },
    secret_keys: [...definition.secret_keys],
    expected_ports: [...definition.expected_ports],
    dependencies: [...definition.dependencies],
    readiness: { ...definition.readiness },
    created_at: 0,
    updated_at: 0,
  };
}

// The Core binds a token to the instance it sees during preparation. That
// instance may already differ from the one the user selected in the UI.
export function matchesRestartTarget(target: ServiceView, preview: ServiceActionPreview) {
  const { definition, current_run } = target;
  const { service, run } = preview;
  return (
    !!run &&
    preview.action === 'restart' &&
    service.id === definition.id &&
    service.project_id === definition.project_id &&
    run.service_id === service.id &&
    run.project_id === service.project_id &&
    run.id === current_run?.id &&
    serviceIsActive(run.state) &&
    run.state !== 'UNKNOWN'
  );
}

// A later launch of the same definition must not complete an older plan.
export function workspaceProgress(run: WorkspaceRun, services: ServiceView[]) {
  const live = new Map(services.map((s) => [s.definition.id, s.current_run]));
  const states = run.plan.map((saved) => {
    const d = saved.definition;
    const instance = live.get(d.id);
    if (!instance || instance.service_id !== d.id || instance.project_id !== d.project_id)
      return null;
    const owned = instance.workspace_run_id === run.id;
    const reused = run.reused_service_ids.includes(d.id) && saved.current_run?.id === instance.id;
    return owned || reused ? instance.state : null;
  });
  const ready = states.filter((state) => state === 'READY').length;
  const waiting = states.findIndex((state) => state !== 'READY');
  return { ready, total: states.length, states, waiting: run.plan[waiting]?.definition.name };
}

export function serviceDraftKey(draft: ServiceDraft) {
  return 'draft:' + draft.definition.working_directory;
}

// Share the detail view's workspace alias matching and alternative-launch grouping.
// A blank command is an invitation to configure a service, not a launchable entry.
export function projectServiceItems(root: string, saved: ServiceView[], drafts: ServiceDraft[]) {
  const pending = pendingServiceDrafts(drafts, saved, '');
  const { primaryDrafts } = groupServiceDrafts(pending, drafts, root);
  const rows = saved.map(({ definition, current_run }) => ({
    id: definition.id,
    name: definition.name,
    draft: false,
    state: current_run?.state,
  }));
  for (const draft of primaryDrafts) {
    if (!draft.command.trim() || !draft.definition.executable.trim()) continue;
    rows.push({
      id: serviceDraftKey(draft),
      name: draft.definition.name,
      draft: true,
      state: undefined,
    });
  }
  return rows;
}

export function projectServicePorts(ports: PortBinding[]) {
  const byService = new Map<string, Set<number>>();
  for (const binding of ports) {
    if (binding.source !== 'DEVNOOK' || !binding.service_id || binding.process_kind !== 'SERVICE')
      continue;
    const values = byService.get(binding.service_id) ?? new Set<number>();
    values.add(binding.port);
    byService.set(binding.service_id, values);
  }
  return byService;
}
