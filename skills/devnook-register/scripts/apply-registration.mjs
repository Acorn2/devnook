import { execFileSync } from 'node:child_process';
import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = realpathSync(fileURLToPath(import.meta.url));
const ROOT = path.resolve(path.dirname(SCRIPT_PATH), '../../..');
const PROJECT_TYPES =
  'NODE JAVA PYTHON RUST GO DOTNET PHP RUBY DART SWIFT CPP STATIC MIXED UNKNOWN'.split(' ');
const RUNTIMES = ['NODE', 'PYTHON', 'JAVA', 'OTHER'];
const PAGE_KINDS = ['LOCAL_HTML', 'SERVICE_PATH'];
const SERVICE_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ENV_KEY = /^[a-z_][a-z_0-9]{0,99}$/i;
const SENSITIVE_KEY =
  /TOKEN|PASSWORD|PASSWD|SECRET|API_KEY|PRIVATE_KEY|AUTHORIZATION|AUTH|COOKIE|ACCESS_KEY|CREDENTIAL|_KEY$/i;
const SECRET_TEXT =
  /\b(?:sk-[\w-]+|gh[pousr]_\w+|github_pat_\w+|AKIA[A-Z0-9]{16})\b|-----BEGIN [^\n]*PRIVATE KEY-----|\bBearer\s+\S|\b(?:Authorization|Cookie):\s*\S/i;
const CREDENTIAL_NAME =
  /^(?:.*_)?(?:token|password|passwd|secret|api_?key|authorization|auth|cookie|credentials?)$|_key$/i;
const CONTROL = /\p{Cc}/u;
const MAX_CONFIG_BYTES = 131_072;
const HELP = `用法：node apply-registration.mjs <操作> [--cli <路径>] [--data-dir <隔离目录>]
  --inspect-projects <file|->    只读检查指定的已登记项目，输入绝对路径数组
  --sync <file|-> --dry-run      校验 {paths,plans}，返回一次性批次编号
  --sync <file|->                提交 {paths,plans} 到桌面审阅
  --scan <根目录> [--offset N --limit N]  只读列出候选，指定 limit 时分组盘点
  --batch <file|-> [--dry-run] [--desktop]    统一预览 {root,plans}，只允许新增
  --apply --batch-id <batch_id>   逐项保存经用户授权的批次
  --inspect <项目目录>             只读查看项目与候选入口
  --plan <file|-> [--dry-run]     预览清单，返回一次性 plan_id
  --apply --plan-id <plan_id>     保存经用户授权的预览配置`;

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function fields(value, label, keys) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), `${label} 必须是对象`);
  requireValue(
    !Object.hasOwn(value, 'secret_values'),
    `${label} 禁止提供 secret_values，请仅提供 secret_keys`,
  );
  requireValue(
    Object.keys(value).every((key) => keys.includes(key)),
    `${label} 含有未支持的字段`,
  );
  return value;
}

function trim(value) {
  return value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
}

function isCredentialArgument(key) {
  const name = key.replace(/^[-'"\x60]+/, '').replaceAll('-', '_');
  return ENV_KEY.test(name) && CREDENTIAL_NAME.test(name);
}

function hasCredential(value, command = false) {
  if (SECRET_TEXT.test(value) || value.includes('[REDACTED')) return true;
  const parts = value.split(/[\p{White_Space};|&]+/u);
  return parts.some((part, index) => {
    if (part.includes('://') && part.includes('@')) return true;
    const segments = part.split('=');
    if (
      segments
        .slice(0, -1)
        .flatMap((key) => key.split('?'))
        .some(isCredentialArgument)
    ) {
      return true;
    }
    const key = segments[0];
    return (
      index < parts.length - 1 && (command || key.startsWith('-')) && isCredentialArgument(key)
    );
  });
}

function string(value, label, { max = Infinity, chars = false, required = false } = {}) {
  requireValue(
    typeof value === 'string' && !/[\0\p{Surrogate}]/u.test(value),
    `${label} 必须是有效字符串`,
  );
  requireValue(!required || trim(value), `${label} 不能为空`);
  const length = chars ? [...value].length : Buffer.byteLength(value);
  requireValue(length <= max, `${label} 最多 ${max} ${chars ? '字符' : 'UTF-8 字节'}`);
  requireValue(!hasCredential(value), `${label} 疑似含有明文凭据，请通过 GUI Keychain 配置`);
  return value;
}

function array(value, label, max = Infinity) {
  requireValue(
    Array.isArray(value) && value.length <= max,
    `${label} 必须是数组${Number.isFinite(max) ? `，最多 ${max} 项` : ''}`,
  );
  return value;
}

function integer(value, label, min, max) {
  requireValue(
    Number.isInteger(value) && value >= min && value <= max,
    `${label} 必须是 ${min}–${max} 的整数`,
  );
  return value;
}

function enumValue(value, allowed, label) {
  requireValue(allowed.includes(value), `${label} 必须是 ${allowed.join(' / ')}`);
  return value;
}

function unique(values, label) {
  requireValue(new Set(values).size === values.length, `${label} 不能重复`);
  return values;
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function directory(value, label, rejectLink = false) {
  try {
    if ((!rejectLink || !lstatSync(value).isSymbolicLink()) && statSync(value).isDirectory()) {
      return realpathSync(value);
    }
  } catch {
    // Keep file-system errors independent of the raw input.
  }
  throw new Error(`${label} 必须是存在且可访问的目录${rejectLink ? '，不能是符号链接' : ''}`);
}

function projectLinks(input) {
  const links = fields(input, 'links', ['repo_url', 'homepage_url']);
  for (const [key, raw] of Object.entries(links)) {
    const label = `links.${key}`;
    requireValue(
      typeof raw === 'string' && Buffer.byteLength(trim(raw)) <= 2048,
      `${label} 必须是有效链接`,
    );
    const value = trim(raw);
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      throw new Error(`${label} 必须是有效的 HTTP(S) 链接`);
    }
    requireValue(
      /^https?:\/\/[^/]/i.test(value) &&
        !/[\\\p{White_Space}\p{Cc}]/u.test(value) &&
        !parsed.username &&
        !parsed.password &&
        !SECRET_TEXT.test(value),
      `${label} 必须是有效的 HTTP(S) 链接且不含凭据`,
    );
  }
  return links;
}

function projectInput(input) {
  const project = fields(input, 'project', [
    'path',
    'name',
    'category',
    'project_type',
    'frameworks',
  ]);
  string(project.path, 'project.path', { required: true });
  requireValue(path.isAbsolute(project.path), 'project.path 必须是绝对路径');
  // Match Core's handling of trailing separators and "." without hiding a final symlink.
  const root =
    '/' +
    project.path
      .split('/')
      .filter((part) => part && part !== '.')
      .join('/');
  const result = { path: directory(root, 'project.path', true) };
  for (const [key, max] of [
    ['name', 160],
    ['category', 80],
    ['project_type', 16],
  ]) {
    if (!Object.hasOwn(project, key)) continue;
    const label = `project.${key}`;
    const value = string(trim(string(project[key], label)), label, { max });
    if (value) result[key] = value;
  }
  if (result.project_type) enumValue(result.project_type, PROJECT_TYPES, 'project.project_type');
  if (Object.hasOwn(project, 'frameworks')) {
    result.frameworks = array(project.frameworks, 'project.frameworks', 16)
      .map((value) =>
        string(trim(string(value, 'project.frameworks')), 'project.frameworks', {
          max: 40,
          chars: true,
        }),
      )
      .filter(Boolean);
  }
  return result;
}

function readinessInput(input, label) {
  const {
    kind = 'PROCESS',
    port = null,
    url = '',
    phrase = '',
    timeout_seconds = 30,
    interval_ms = 500,
    grace_ms = 500,
  } = fields(input, label, [
    'kind',
    'port',
    'url',
    'phrase',
    'timeout_seconds',
    'interval_ms',
    'grace_ms',
  ]);
  enumValue(kind, ['PROCESS', 'PORT', 'HTTP', 'LOG_PHRASE'], `${label}.kind`);
  integer(timeout_seconds, `${label}.timeout_seconds`, 1, 300);
  integer(interval_ms, `${label}.interval_ms`, 100, 5000);
  integer(grace_ms, `${label}.grace_ms`, 100, Math.min(10_000, timeout_seconds * 1000));
  if (port !== null || kind === 'PORT')
    integer(port, `${label}.port`, kind === 'PORT' ? 1 : 0, 65_535);
  string(url, `${label}.url`);
  string(phrase, `${label}.phrase`);
  let detectedPort = kind === 'PORT' ? port : null;
  if (kind === 'HTTP') {
    let target;
    try {
      target = new URL(url);
    } catch {
      throw new Error(`${label}.url 无效`);
    }
    requireValue(
      target?.protocol === 'http:' &&
        !target.username &&
        !target.password &&
        !target.href.includes('#') &&
        (target.hostname === 'localhost' ||
          target.hostname.startsWith('127.') ||
          target.hostname === '[::1]'),
      `${label}.url 必须是本机 loopback HTTP 地址，且不含凭据或片段`,
    );
    requireValue(
      !Array.from(target.searchParams.keys()).some((key) => SENSITIVE_KEY.test(key)),
      `${label}.url 禁止凭据参数`,
    );
    detectedPort = integer(Number(target.port || 80), `${label}.url 的端口`, 1, 65_535);
  }
  if (kind === 'LOG_PHRASE') {
    requireValue(
      phrase.length > 0 && Buffer.byteLength(phrase) <= 4096 && !phrase.includes('\n'),
      `${label}.phrase 必须非空、最多 4096 字节且不含换行`,
    );
  }
  return {
    readiness: { kind, port, url, phrase, timeout_seconds, interval_ms, grace_ms },
    detectedPort,
  };
}

function referenceList(values, label, max) {
  return unique(
    array(values, label, max).map((value) => string(value, label, { required: true })),
    label,
  );
}

function serviceInput(input, index, root) {
  const label = `services[${index}]`;
  const value = fields(input, label, [
    'id',
    'name',
    'runtime_type',
    'executable',
    'args',
    'shell_mode',
    'working_directory',
    'environment',
    'secret_keys',
    'expected_ports',
    'dependencies',
    'readiness',
    'stop_grace_seconds',
    'log_limit_kb',
  ]);
  const {
    id,
    runtime_type,
    executable,
    args = [],
    shell_mode = false,
    working_directory = '.',
    environment = {},
    secret_keys = [],
    expected_ports = [],
    dependencies = [],
    readiness = {},
    stop_grace_seconds = 5,
    log_limit_kb = 1024,
  } = value;
  if (id !== undefined) string(id, `${label}.id`, { required: true });
  const name = trim(string(value.name, `${label}.name`, { required: true, max: 160 }));
  enumValue(runtime_type, RUNTIMES, `${label}.runtime_type`);
  string(executable, `${label}.executable`, { required: true, max: 8192 });
  array(args, `${label}.args`, 256).forEach((arg) => string(arg, `${label}.args`));
  requireValue(
    args.reduce((total, arg) => total + Buffer.byteLength(arg), 0) <= 65_536,
    `${label}.args 合计最多 65536 字节`,
  );
  requireValue(
    !hasCredential([executable, ...args].join(' '), true),
    `${label} 命令疑似含有明文凭据`,
  );
  requireValue(typeof shell_mode === 'boolean', `${label}.shell_mode 必须是布尔值`);
  requireValue(!shell_mode || !args.length, `${label} 使用 shell_mode 时 args 必须为空`);
  string(working_directory, `${label}.working_directory`, { required: true });
  const requestedCwd = path.isAbsolute(working_directory)
    ? working_directory
    : `${root}/${working_directory}`;
  const cwd = directory(requestedCwd, `${label}.working_directory`);
  requireValue(inside(root, cwd), `${label}.working_directory 必须位于项目内`);
  requireValue(
    environment && typeof environment === 'object' && !Array.isArray(environment),
    `${label}.environment 必须是对象`,
  );
  requireValue(!Object.hasOwn(environment, 'secret_values'), `${label} 禁止提供 secret_values`);
  array(secret_keys, `${label}.secret_keys`, 100);
  requireValue(
    Object.keys(environment).length + secret_keys.length <= 100,
    `${label} 的环境变量最多 100 项`,
  );
  for (const [key, content] of Object.entries(environment)) {
    requireValue(ENV_KEY.test(key), `${label}.environment 变量名无效`);
    requireValue(!SENSITIVE_KEY.test(key), `${label}.environment 含敏感变量名，请改用 secret_keys`);
    string(content, `${label}.environment 的值`, { max: 4096 });
    requireValue(!hasCredential(content, true), `${label}.environment 的值疑似含有明文凭据`);
  }
  for (const key of secret_keys) {
    requireValue(
      typeof key === 'string' && ENV_KEY.test(key) && !Object.hasOwn(environment, key),
      `${label}.secret_keys 变量名无效或与 environment 重复`,
    );
  }
  const check = readinessInput(readiness, `${label}.readiness`);
  array(
    expected_ports,
    `${label}.expected_ports`,
    check.detectedPort === null ||
      (Array.isArray(expected_ports) && expected_ports.includes(check.detectedPort))
      ? 32
      : 31,
  ).forEach((port) => integer(port, `${label}.expected_ports`, 1, 65_535));
  integer(stop_grace_seconds, `${label}.stop_grace_seconds`, 1, 30);
  integer(log_limit_kb, `${label}.log_limit_kb`, 64, 10_240);
  return {
    requestedSecrets: Object.hasOwn(value, 'secret_keys')
      ? [...new Set(secret_keys)].sort()
      : undefined,
    detectedPort: check.detectedPort,
    definition: {
      id,
      name,
      runtime_type,
      executable,
      args,
      shell_mode,
      working_directory: cwd,
      environment,
      expected_ports,
      dependencies: referenceList(dependencies, `${label}.dependencies`, 127),
      readiness: check.readiness,
      stop_grace_seconds,
      log_limit_kb,
    },
  };
}

function workspaceInput(input, index) {
  const label = `workspaces[${index}]`;
  const {
    id,
    name,
    description = '',
    services,
  } = fields(input, label, ['id', 'name', 'description', 'services']);
  if (id !== undefined) string(id, `${label}.id`, { required: true });
  const refs = referenceList(services, `${label}.services`, 64);
  requireValue(refs.length > 0, `${label}.services 至少需要一个服务`);
  return {
    id,
    name: trim(string(name, `${label}.name`, { required: true, max: 160 })),
    description: string(description, `${label}.description`, { max: 2048 }),
    services: refs,
  };
}

function pageInput(input, index, root) {
  const label = `pages[${index}]`;
  const {
    id,
    name,
    kind,
    relative_path,
    service,
    description = '',
  } = fields(input, label, ['id', 'name', 'kind', 'relative_path', 'service', 'description']);
  if (id !== undefined) string(id, `${label}.id`, { required: true });
  enumValue(kind, PAGE_KINDS, `${label}.kind`);
  string(relative_path, `${label}.relative_path`, { required: true, max: 512 });
  requireValue(
    !relative_path.includes('\\') && !CONTROL.test(relative_path),
    `${label}.relative_path 含有反斜杠或控制字符`,
  );
  if (kind === 'LOCAL_HTML') {
    requireValue(service === undefined, `${label} 的 LOCAL_HTML 不能关联服务`);
    const parts = relative_path.split('/');
    requireValue(
      parts.every((part) => part && part !== '.' && part !== '..'),
      `${label} 的 LOCAL_HTML 必须是项目内相对路径，且各段不能为 . 或 ..`,
    );
    requireValue(
      ['.htm', '.html'].includes(path.extname(relative_path).toLowerCase()),
      `${label} 必须指向 .html 或 .htm 文件`,
    );
    let file = root;
    for (const part of parts) {
      file = path.join(file, part);
      const metadata = lstatSync(file, { throwIfNoEntry: false });
      requireValue(
        metadata && !metadata.isSymbolicLink(),
        `${label} 的 HTML 路径不存在或包含符号链接`,
      );
    }
    requireValue(
      statSync(file).isFile() && realpathSync(file) === file,
      `${label} 的 HTML 必须是项目内真实文件`,
    );
  } else {
    string(service, `${label}.service`, { required: true });
    requireValue(
      relative_path.startsWith('/') &&
        !relative_path.startsWith('//') &&
        !relative_path.includes('://') &&
        !/\p{White_Space}/u.test(relative_path),
      `${label} 的 SERVICE_PATH 必须以单个 / 开头，且不含主机、空白或控制字符`,
    );
    const { searchParams } = new URL(relative_path, 'http://127.0.0.1');
    requireValue(
      !Array.from(searchParams.keys()).some((key) => SENSITIVE_KEY.test(key)),
      `${label} 的 SERVICE_PATH 禁止凭据参数`,
    );
  }
  return {
    id,
    name: string(trim(string(name, `${label}.name`, { required: true })), `${label}.name`, {
      max: 80,
      chars: true,
    }),
    kind,
    relative_path,
    service,
    description: trim(string(description, `${label}.description`, { max: 160, chars: true })),
  };
}

function ordered(roots, dependenciesOf, limit = Infinity) {
  const visiting = new Set();
  const done = new Set();
  function visit(key) {
    if (done.has(key)) return;
    requireValue(!visiting.has(key), '服务依赖形成循环');
    requireValue(
      visiting.size < 128 && done.size + visiting.size < limit,
      '最多展开 128 个依赖服务',
    );
    visiting.add(key);
    dependenciesOf(key).forEach(visit);
    visiting.delete(key);
    done.add(key);
  }
  roots.forEach(visit);
  return [...done];
}

export function validatePlan(input) {
  const {
    project,
    links: suppliedLinks,
    services = [],
    workspaces = [],
    pages = [],
  } = fields(input, '登记清单', ['project', 'links', 'services', 'workspaces', 'pages']);
  const root = projectInput(project);
  if (Object.hasOwn(input, 'links')) projectLinks(suppliedLinks);
  const definitions = array(services, 'services').map((value, index) =>
    // These placeholders are for static validation only. Only Core can merge an ID patch.
    serviceInput(
      value?.id
        ? { name: value.id, runtime_type: 'OTHER', executable: 'existing', ...value }
        : value,
      index,
      root.path,
    ),
  );
  requireValue(
    services.every((s) => Buffer.byteLength(JSON.stringify(s)) <= MAX_CONFIG_BYTES),
    '服务配置超过 128 KiB',
  );
  const groups = array(workspaces, 'workspaces').map(workspaceInput);
  const links = array(pages, 'pages', 32).map((value, index) => pageInput(value, index, root.path));
  const byName = new Map(definitions.map((entry) => [entry.definition.name, entry]));
  requireValue(byName.size === definitions.length, '清单内服务名称不能重复');
  unique(
    groups.map((value) => value.name),
    '清单内工作区名称',
  );
  const byId = new Map();
  for (const entry of definitions) {
    if (entry.definition.id === undefined) continue;
    requireValue(!byId.has(entry.definition.id), '清单内服务 ID 不能重复');
    byId.set(entry.definition.id, entry);
  }
  unique(
    groups.flatMap((value) => value.id ?? []),
    '清单内工作区 ID',
  );
  unique(
    links.flatMap((value) => value.id ?? []),
    '清单内页面 ID',
  );

  function localReference(ref) {
    const named = byName.get(ref);
    const identified = byId.get(ref);
    requireValue(!named || !identified || named === identified, '服务引用同时指向不同的名称和 ID');
    const entry = named ?? identified;
    requireValue(entry || SERVICE_ID.test(ref), `服务引用不存在：${ref}`);
    return entry;
  }
  const dependenciesOf = (entry) =>
    entry.definition.dependencies.map(localReference).filter(Boolean);
  for (const entry of definitions) ordered([entry], dependenciesOf, 128);
  for (const group of groups)
    ordered(group.services.map(localReference).filter(Boolean), dependenciesOf, 128);
  for (const page of links) if (page.service !== undefined) localReference(page.service);
  unique(
    links.map((page) => {
      const service =
        page.service === undefined
          ? null
          : (localReference(page.service)?.definition.name ?? page.service);
      return JSON.stringify([page.kind, page.relative_path, service]);
    }),
    '清单内页面目标',
  );
  return {
    project: root,
    services: ordered(definitions, dependenciesOf),
    workspaces: groups,
    pages: links,
  };
}

function parseOptions(args) {
  const options = { mode: 'dry-run' };
  const seen = new Set();
  const valueOptions = new Map([
    ['--sync', 'sync'],
    ['--inspect-projects', 'inspectProjects'],
    ['--scan', 'scan'],
    ['--offset', 'offset'],
    ['--limit', 'limit'],
    ['--batch', 'batch'],
    ['--batch-id', 'batchId'],
    ['--plan', 'plan'],
    ['--plan-id', 'planId'],
    ['--inspect', 'inspect'],
    ['--cli', 'cli'],
    ['--data-dir', 'dataDir'],
  ]);
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    requireValue(!seen.has(flag), '选项不能重复，请查看 --help');
    seen.add(flag);
    if (flag === '--desktop') {
      options.desktop = true;
      continue;
    }
    if (flag === '--apply' || flag === '--dry-run') {
      options.mode = flag.slice(2);
      continue;
    }
    const name = valueOptions.get(flag);
    requireValue(name, '未知选项，请查看 --help');
    const value = args[++i];
    requireValue(value && !value.startsWith('--'), `${flag} 缺少参数`);
    options[name] = value;
  }
  requireValue(
    !(seen.has('--apply') && seen.has('--dry-run')),
    '--apply 和 --dry-run 只能指定一个',
  );
  requireValue(
    options.scan || (!options.offset && !options.limit),
    '--offset 和 --limit 仅用于 --scan',
  );
  requireValue(!options.desktop || options.batch, '--desktop 仅用于批量预览');
  if (options.sync || options.inspectProjects) {
    const mode = options.sync ? 'sync' : 'inspect-projects';
    const allowed = ['--' + mode, '--cli', '--data-dir'];
    if (options.sync) allowed.push('--dry-run');
    requireValue(
      [...seen].every((k) => allowed.includes(k)),
      '同步操作不能与其他选项混用',
    );
    options.syncCliPreview = mode === 'sync' && seen.has('--dry-run');
    options.mode = mode;
  } else if (options.scan) {
    requireValue(
      !options.plan &&
        !options.batch &&
        !options.inspect &&
        !options.planId &&
        !options.batchId &&
        !seen.has('--dry-run') &&
        !seen.has('--apply'),
      '--scan 必须单独使用',
    );
    requireValue(!options.offset || options.limit, '--offset 需要同时指定 --limit');
    if (options.limit) {
      options.limit = integer(Number(options.limit), '--limit', 1, 20);
      options.offset = integer(Number(options.offset ?? 0), '--offset', 0, Number.MAX_SAFE_INTEGER);
    }
    options.mode = 'scan';
  } else if (options.batchId) {
    requireValue(
      options.mode === 'apply' &&
        !options.inspect &&
        !options.plan &&
        !options.batch &&
        !options.planId,
      '批量保存只接受 --apply --batch-id <batch_id>',
    );
    options.mode = 'batch-apply';
  } else if (options.batch) {
    requireValue(
      options.mode === 'dry-run' && !options.inspect && !options.plan && !options.planId,
      '--batch 仅用于批量预览，不能与写入或单项目选项混用',
    );
    options.mode = 'batch-preview';
  } else if (options.inspect) {
    requireValue(
      !options.plan && !options.planId && !seen.has('--dry-run') && !seen.has('--apply'),
      '--inspect 必须单独使用',
    );
    options.mode = 'inspect';
  } else if (options.mode === 'apply') {
    requireValue(
      options.planId && !options.plan,
      '请先预览，确认后仅传 --apply --plan-id <plan_id>',
    );
  } else {
    requireValue(options.plan && !options.planId, '请用 --plan 指定文件或 -');
  }
  requireValue(!options.dataDir || path.isAbsolute(options.dataDir), '--data-dir 必须是绝对路径');
  return options;
}

function embeddedCliPlist(file) {
  const macos = path.dirname(file);
  const contents = path.dirname(macos);
  if (
    path.basename(file).toLowerCase() === 'devnook-desktop' &&
    path.basename(macos).toLowerCase() === 'macos' &&
    path.basename(contents).toLowerCase() === 'contents' &&
    path.extname(path.dirname(contents)).toLowerCase() === '.app'
  ) {
    return path.join(contents, 'Info.plist');
  }
}

function hasEmbeddedCliMarker(file) {
  try {
    const plist = readFileSync(file, 'utf8').replace(
      /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g,
      '',
    );
    return /<key>DevNookEmbeddedCLI<\/key>\s*<true\s*\/>/.test(plist);
  } catch {
    return false;
  }
}

export function findCli(
  candidates,
  missing = '找不到 devnook CLI，请安装新版 DevNook.app、执行 pnpm build:cli，或指定 --cli / DEVNOOK_CLI',
) {
  let unmarkedBundle = false;
  for (const candidate of candidates) {
    let resolved;
    try {
      resolved = realpathSync(candidate);
      accessSync(resolved, constants.X_OK);
      if (!statSync(resolved).isFile()) continue;
    } catch {
      continue;
    }
    const bundlePlist = embeddedCliPlist(resolved);
    if (bundlePlist || embeddedCliPlist(candidate)) {
      if (!bundlePlist || !hasEmbeddedCliMarker(bundlePlist)) {
        unmarkedBundle = true;
        continue;
      }
      return resolved;
    }
    return candidate;
  }
  throw new Error(
    unmarkedBundle
      ? '检测到旧版 DevNook.app（未确认内置 CLI），请升级应用、执行 pnpm build:cli，或通过 --cli / DEVNOOK_CLI 指定 devnook 可执行文件'
      : missing,
  );
}

function locateCLI(explicit) {
  const configured = explicit ?? process.env.DEVNOOK_CLI;
  if (configured) {
    return findCli(
      [path.resolve(configured)],
      '指定的 devnook 路径不是可执行文件，请检查 --cli 或 DEVNOOK_CLI',
    );
  }
  const search = (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(path.isAbsolute)
    .map((directory) => path.join(directory, 'devnook'));
  const embedded = 'DevNook.app/Contents/MacOS/devnook-desktop';
  const applications =
    process.platform === 'darwin'
      ? [path.join('/Applications', embedded), path.join(homedir(), 'Applications', embedded)]
      : [];
  return findCli([
    ...search,
    path.join(ROOT, 'target/release/devnook'),
    path.join(ROOT, 'target/debug/devnook'),
    ...applications,
  ]);
}

function caller(cli, dataDir) {
  return (args, { write = false, input } = {}) => {
    const flags = dataDir ? ['--data-dir', dataDir, '--json'] : ['--json'];
    if (write) flags.push('--yes');
    const command = args.slice(0, args[1] === 'page' ? 3 : 2).join(' ');
    let stdout;
    try {
      stdout = execFileSync(cli, [...flags, ...args], {
        encoding: 'utf8',
        input,
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch (error) {
      if (write && error.stdout) {
        let report;
        try {
          report = JSON.parse(error.stdout);
        } catch {}
        if (
          ['apply', 'batch-apply'].includes(report?.mode) &&
          ['partial', 'failed'].includes(report.status)
        ) {
          process.exitCode = 1;
          return report;
        }
      }
      // The CLI may print the full input preview to stderr before failing.
      const diagnostic = error.stderr
        ?.trim()
        .split('\n')
        .findLast((line) => line.startsWith('DevNook: ') || line.startsWith('error: '));
      const detail =
        diagnostic && !hasCredential(diagnostic)
          ? diagnostic
          : (error.code ?? `退出码 ${error.status ?? '未知'}`);
      throw new Error(`devnook ${command} 失败：${detail}`);
    }
    try {
      return JSON.parse(stdout);
    } catch {
      throw new Error(`devnook ${command} 未返回有效 JSON`);
    }
  };
}

function readJson(file) {
  const source = readFileSync(file === '-' ? 0 : file, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error('登记清单不是有效 JSON');
  }
  return parsed;
}

function scan(call, options) {
  const root = directory(options.scan, '扫描根目录', true);
  requireValue(path.resolve(options.scan) === root, '扫描根目录不能包含符号链接');
  const result = call(['registration', 'scan', '--root', root]);
  requireValue(
    result?.mode === 'scan' && result.root === root && Array.isArray(result.candidates),
    '目录扫描结果无效',
  );
  if (!options.limit) return result;
  const from = options.offset;
  const page = result.candidates.slice(from, from + options.limit);
  const candidates = page.map((candidate) => {
    try {
      requireValue(
        inside(root, candidate.path) &&
          directory(candidate.path, '项目路径', true) === candidate.path,
        '项目目录已改变',
      );
      const inspect = call(['project', 'inspect', '--path', candidate.path]);
      requireValue(
        inspect?.mode === 'inspect' && inspect.path === candidate.path,
        '项目盘点结果不匹配',
      );
      return { ...candidate, inspect };
    } catch (error) {
      return { ...candidate, error: error.message };
    }
  });
  const next = from + candidates.length;
  return {
    ...result,
    candidates,
    offset: from,
    next_offset: next < result.candidates.length ? next : null,
  };
}

function previewBatch(call, file, desktop) {
  const batch = fields(readJson(file), '批量清单', ['root', 'plans']);
  const root = string(batch.root, 'root', { required: true });
  requireValue(
    path.isAbsolute(root) && directory(root, 'root', true) === root,
    'root 必须使用扫描返回的绝对路径',
  );
  const errors = new Map();
  const plans = array(batch.plans, 'plans', 512).map((plan, i) => {
    let verifiedPath;
    try {
      const project = string(plan?.project?.path, 'project.path', { required: true });
      requireValue(
        path.isAbsolute(project) && inside(root, project) && path.resolve(project) === project,
        '项目路径必须位于指定目录内',
      );
      requireValue(
        directory(project, 'project.path', true) === project,
        '项目目录不能包含符号链接',
      );
      verifiedPath = project;
      validatePlan(plan);
      return plan;
    } catch (error) {
      // Do not forward invalid manifests or secrets. Keep the original index for the report.
      errors.set(i, error.message);
      // Give the desktop only a checked path and an explicit non-writable marker.
      return desktop && verifiedPath ? { project: { path: verifiedPath }, rejected: true } : null;
    }
  });
  const result = call(
    ['registration', 'preview', '--batch', ...(desktop ? ['--desktop'] : []), '--file', '-'],
    {
      input: JSON.stringify({ root, plans }),
    },
  );
  requireValue(
    result?.mode === 'batch-preview' &&
      result.root === root &&
      result.results?.length === plans.length &&
      (desktop
        ? result.desktop === true && !result.batch_id
        : Boolean(result.summary?.ready) === Boolean(result.batch_id)),
    '批量预览响应不完整，请重新盘点',
  );
  // A locally rejected candidate is blocked, not an additional omission.
  const excluded = new Set(result.excluded);
  for (const [i, message] of errors) {
    requireValue(result.results[i]?.status === 'blocked', '无效项目未被排除，请勿保存');
    result.results[i].error = message;
    const path = batch.plans[i]?.project?.path;
    if (excluded.delete(path)) result.results[i].path = path;
  }
  result.excluded = [...excluded];
  result.summary.excluded = excluded.size;
  return result;
}

function syncPaths(value) {
  const paths = array(value, 'paths', 512);
  requireValue(paths.length > 0, '请指定项目目录');
  for (const item of paths) {
    const dir = string(item, '项目路径', { required: true });
    requireValue(
      path.isAbsolute(dir) &&
        path.resolve(dir) === dir &&
        !dir
          .split(path.sep)
          .some(
            (part) => part.startsWith('.env') || ['.git', 'node_modules', '.venv'].includes(part),
          ),
      '请提供项目的真实绝对路径',
    );
  }
  return unique(paths, '项目路径');
}

function inspectProjects(call, file) {
  const paths = syncPaths(readJson(file));
  const known = new Set(call(['project', 'list']).map((p) => p.canonical_path));
  const results = paths.map((dir) => {
    try {
      requireValue(known.has(dir), '此目录未登记，请单独接入');
      requireValue(directory(dir, '项目路径', true) === dir, '目录已变更或包含符号链接');
      const result = call(['project', 'inspect', '--path', dir]);
      requireValue(
        result?.mode === 'inspect' && result.path === dir && result.project,
        '项目盘点结果不匹配',
      );
      return result;
    } catch (error) {
      return { path: dir, error: error.message };
    }
  });
  return { mode: 'inspect-projects', paths, results };
}

function syncProjects(call, file, cliPreview) {
  const input = fields(readJson(file), '同步清单', ['paths', 'plans']);
  const paths = syncPaths(input.paths);
  const scope = new Set(paths);
  const plans = array(input.plans, 'plans', 512).map((item) => {
    const {
      project,
      services,
      review = [],
    } = fields(item, '项目清单', ['project', 'services', 'links', 'review']);
    const { path: dir } = fields(project, '同步项目', ['path']);
    requireValue(scope.delete(dir), '项目未选中或重复提交');
    for (const label of array(review, 'review', 512))
      string(label, '待确认服务名', { required: true, max: 160 });
    const checked = array(services, 'services', 512).map((raw) => {
      try {
        const allowed = ['executable', 'args', 'working_directory', 'expected_ports', 'readiness'];
        const update = raw?.id != null;
        const { revision, ...service } = fields(raw, '同步服务', [
          ...allowed,
          ...(update ? ['id', 'revision'] : ['name', 'runtime_type']),
        ]);
        if (update) string(revision, '服务版本', { required: true });
        requireValue(directory(dir, '项目路径', true) === dir, '目录已变更');
        validatePlan({ project, services: [service] });
        return raw;
      } catch {
        // A rejected row stays visible but never forwards credentials or a writable patch.
        return null;
      }
    });
    const links = Object.hasOwn(item, 'links') ? projectLinks(item.links) : undefined;
    return { project, services: checked, review, links };
  });
  const result = call(
    ['registration', 'preview', '--sync', ...(cliPreview ? ['--cli-apply'] : []), '--file', '-'],
    { input: JSON.stringify({ paths, plans }) },
  );
  requireValue(
    result?.mode === 'sync' &&
      (cliPreview
        ? result.desktop === false && Boolean(result.summary?.ready) === Boolean(result.batch_id)
        : result.desktop === true && !result.batch_id) &&
      Array.isArray(result.results) &&
      JSON.stringify(result.paths) === JSON.stringify(paths),
    '同步预览不匹配，请重新盘点',
  );
  return result;
}

function main(args) {
  if (args.includes('--help')) {
    console.log(HELP);
    return;
  }
  const options = parseOptions(args);
  let input;
  if (options.plan) {
    const plan = readJson(options.plan);
    validatePlan(plan);
    input = JSON.stringify(plan);
  }
  const cli = locateCLI(options.cli);
  const call = caller(cli, options.dataDir);
  let result;
  switch (options.mode) {
    case 'inspect-projects':
      result = inspectProjects(call, options.inspectProjects);
      break;
    case 'sync':
      result = syncProjects(call, options.sync, options.syncCliPreview);
      break;
    case 'scan':
      result = scan(call, options);
      break;
    case 'batch-preview':
      result = previewBatch(call, options.batch, options.desktop);
      break;
    case 'batch-apply':
      result = call(['registration', 'batch-apply', '--batch-id', options.batchId], {
        write: true,
      });
      break;
    case 'inspect':
      result = call(['project', 'inspect', '--path', options.inspect]);
      break;
    case 'apply':
      result = call(['registration', 'apply', '--plan-id', options.planId], { write: true });
      break;
    default:
      result = call(['registration', 'preview', '--file', '-'], { input });
  }
  requireValue(
    result?.mode === options.mode && (options.mode !== 'dry-run' || result.plan_id),
    '请更新 DevNook CLI 与后台 Core 后重新预览',
  );
  console.log(JSON.stringify({ ...result, cli }, null, 2));
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === SCRIPT_PATH
) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`DevNook 登记失败：${error.message}`);
    process.exitCode = 1;
  }
}
