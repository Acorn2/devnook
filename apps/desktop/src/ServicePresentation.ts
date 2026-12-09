import { t } from './i18n';
import type {
  PortBinding,
  Project,
  ServiceDefinition,
  ServiceDraft,
  ServiceState,
  ServiceView,
} from './types';

type ProjectIdentity = Pick<Project, 'name' | 'canonical_path'>;
export interface ServiceIdentity {
  title: string;
  qualifier: string;
}

export const serviceIsActive = (state?: ServiceState) =>
  !!state && ['STARTING', 'RUNNING', 'READY', 'STOPPING', 'UNKNOWN'].includes(state);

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
export const serviceStateLabel = (state?: ServiceState) =>
  t(state ? serviceLabels[state] : '未启动');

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
        '确认正确配置后，请复用上面的 service_id（{{0}}）通过 devnook-register（先 --dry-run 预览，经我确认后再 --apply）更新该已有服务配置，不要重复创建新服务。',
        [definition.id],
      ),
      t(
        '若尚未安装 devnook-register，可直接给出修改后的启动命令与工作目录建议，方便我在 DevNook 中手动修改。',
      ),
    ].join('\n'),
  );

  return sections.join('\n\n');
}

export function relativeServiceDirectory(directory: string, project?: ProjectIdentity) {
  const root = project?.canonical_path;
  if (directory === root) return '.';
  return root && directory.startsWith(root + '/') ? '.' + directory.slice(root.length) : directory;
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

export type LogStream = 'stdout' | 'stderr' | 'system';
export type LogStreamFilter = 'ALL' | 'STDERR' | 'SYSTEM';

export function classifyLogStream(line: string): LogStream {
  const tagged = line.match(/^\[[^\]]+\]\s+\[(stdout|stderr|system)\]/);
  if (tagged) return tagged[1] as LogStream;
  if (line.includes('[stderr]')) return 'stderr';
  if (line.includes('[system]')) return 'system';
  return 'stdout';
}

export function filterLogLines(lines: string[], stream: LogStreamFilter): string[] {
  if (stream === 'ALL') return lines;
  const wanted = stream === 'STDERR' ? 'stderr' : 'system';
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
