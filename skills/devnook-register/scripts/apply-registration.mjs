import { execFileSync } from 'node:child_process';
import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = realpathSync(fileURLToPath(import.meta.url));
const ROOT = path.resolve(path.dirname(SCRIPT_PATH), '../../..');
const PROJECT_TYPES =
  'NODE JAVA PYTHON RUST GO DOTNET PHP RUBY DART SWIFT CPP STATIC UNKNOWN'.split(' ');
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
const NEW_ID = '00000000-0000-4000-8000-000000000000';
const HELP = `用法：node apply-registration.mjs --plan <file|-> [--dry-run | --apply]
                                [--cli <path>] [--data-dir <absolute-path>]
默认 --dry-run。--plan - 从 stdin 读取 JSON。保存配置不会执行项目命令。`;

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
  array(expected_ports, `${label}.expected_ports`, check.detectedPort === null ? 32 : 31).forEach(
    (port) => integer(port, `${label}.expected_ports`, 1, 65_535),
  );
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
    services = [],
    workspaces = [],
    pages = [],
  } = fields(input, '登记清单', ['project', 'services', 'workspaces', 'pages']);
  const root = projectInput(project);
  const definitions = array(services, 'services').map((value, index) =>
    serviceInput(value, index, root.path),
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

function matchExisting(input, records, label, sameTarget = (record) => record.name === input.name) {
  const matches = records.filter(
    input.id === undefined ? sameTarget : (record) => record.id === input.id,
  );
  requireValue(matches.length <= 1, `${label} 匹配多条现有记录，请指定 ID`);
  requireValue(
    input.id === undefined || matches.length === 1,
    `${label} 指定的 ID 不存在或不属于当前项目`,
  );
  return matches[0];
}

function identity(existing) {
  return {
    id: existing?.id ?? '',
    revision: existing?.revision ?? '',
    created_at: existing?.created_at ?? 0,
    updated_at: existing?.updated_at ?? 0,
  };
}

function samePage(left, right) {
  return (
    left.kind === right.kind &&
    left.relative_path === right.relative_path &&
    (left.service_id ?? null) === (right.service_id ?? null)
  );
}

export function buildActions(plan, { project, definitions, workspaces, pages }) {
  const definitionsById = new Map(definitions.map((definition) => [definition.id, definition]));
  const local = definitions.filter((definition) => definition.project_id === project?.id);
  const services = plan.services.map(({ definition, requestedSecrets, detectedPort }) => {
    const existing = matchExisting(definition, local, `服务「${definition.name}」`);
    const previousKeys = existing?.secret_keys ?? [];
    const keys = requestedSecrets ?? previousKeys;
    const secretKeys = keys.filter((key) => previousKeys.includes(key));
    const pending = keys.filter((key) => !previousKeys.includes(key));
    requireValue(
      secretKeys.length + Object.keys(definition.environment).length <= 100,
      `服务「${definition.name}」的环境变量超过 100 项`,
    );
    requireValue(
      secretKeys.every((key) => !Object.hasOwn(definition.environment, key)),
      `服务「${definition.name}」的普通变量与已有 Keychain 键重名`,
    );
    return {
      key: existing?.id ?? Symbol(definition.name),
      existing,
      pending,
      detectedPort,
      definition: { ...definition, secret_keys: secretKeys },
    };
  });
  const byName = new Map(services.map((entry) => [entry.definition.name, entry.key]));
  const byKey = new Map(services.map((entry) => [entry.key, entry]));
  requireValue(byKey.size === services.length, '多个服务条目指向同一个现有 ID');

  function requireLocalService(key, label) {
    if (byKey.has(key)) return;
    const definition = definitionsById.get(key);
    requireValue(definition, `${label}：服务不存在或已归档`);
    requireValue(definition.project_id === project?.id, `${label}必须关联本项目服务`);
  }

  function resolveReference(ref, label) {
    const named = byName.get(ref);
    const identified = definitionsById.has(ref) ? ref : undefined;
    requireValue(
      !named || !identified || named === identified,
      `服务引用「${ref}」同时指向不同的名称和 ID`,
    );
    requireValue(named || identified, `服务引用不存在或已归档：${ref}`);
    const key = named ?? identified;
    requireLocalService(key, label);
    return key;
  }
  for (const entry of services) {
    const label = `服务「${entry.definition.name}」的依赖`;
    entry.dependencies = unique(
      entry.definition.dependencies.map((ref) => resolveReference(ref, label)),
      label,
    );
  }
  function dependenciesOf(key) {
    requireLocalService(key, '展开启动依赖时');
    const dependencies = byKey.get(key)?.dependencies ?? definitionsById.get(key)?.dependencies;
    requireValue(dependencies, '依赖服务不存在或已归档');
    return dependencies;
  }
  for (const entry of services) ordered([entry.key], dependenciesOf, 128);
  const serviceActions = ordered(
    services.map((entry) => entry.key),
    dependenciesOf,
  ).flatMap((key) => byKey.get(key) ?? []);

  const groups = plan.workspaces.map((input) => {
    const label = `启动方案「${input.name}」`;
    const existing = matchExisting(input, workspaces, label);
    if (existing) {
      requireValue(
        project &&
          existing.service_ids.length > 0 &&
          existing.service_ids.every((id) => definitionsById.get(id)?.project_id === project.id),
        `${label}包含其他项目或不可核验的服务，请使用本项目独有的启动方案名称`,
      );
    }
    const keys = unique(
      input.services.map((ref) => resolveReference(ref, label)),
      `${label}的入口服务`,
    );
    ordered(keys, dependenciesOf, 128);
    return { input, existing, keys };
  });
  unique(
    groups.flatMap(({ existing }) => existing?.id ?? []),
    '实际匹配的启动方案 ID',
  );

  const links = plan.pages.map((input) => {
    const key =
      input.service === undefined ? null : resolveReference(input.service, `页面「${input.name}」`);
    const target = { ...input, service_id: key };
    const existing = matchExisting(input, pages, `页面「${input.name}」`, (page) =>
      samePage(page, target),
    );
    return { target, existing };
  });
  unique(
    links.flatMap(({ existing }) => existing?.id ?? []),
    '实际匹配的页面 ID',
  );
  requireValue(
    pages.length + links.filter(({ existing }) => !existing).length <= 32,
    '登记后每个项目最多保存 32 个快捷页面',
  );
  links.forEach(({ target }, index) => {
    requireValue(
      !links.slice(0, index).some((link) => samePage(link.target, target)),
      '登记清单存在重复页面目标',
    );
  });
  // Check payload size before any save. New Core IDs are UUIDs of this length.
  const previewId = (key) => (typeof key === 'symbol' ? NEW_ID : key);
  serviceActions.forEach((entry) =>
    configJSON(servicePayload(entry, project?.id ?? NEW_ID, previewId)),
  );
  groups.forEach((entry) => configJSON(workspacePayload(entry, previewId)));
  return { project, services: serviceActions, workspaces: groups, pages: links };
}

function servicePayload(entry, projectId, idFor) {
  return {
    definition: {
      ...entry.definition,
      ...identity(entry.existing),
      project_id: projectId,
      dependencies: entry.dependencies.map(idFor),
    },
  };
}

function workspacePayload({ input, existing, keys }, idFor) {
  return {
    ...identity(existing),
    name: input.name,
    description: input.description,
    service_ids: keys.map(idFor),
  };
}

function configJSON(payload) {
  const json = JSON.stringify(payload);
  requireValue(Buffer.byteLength(json) <= MAX_CONFIG_BYTES, '服务或启动方案配置超过 128 KiB');
  return json;
}

function parseOptions(args) {
  const options = { mode: 'dry-run' };
  const seen = new Set();
  const valueOptions = new Map([
    ['--plan', 'plan'],
    ['--cli', 'cli'],
    ['--data-dir', 'dataDir'],
  ]);
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    requireValue(!seen.has(flag), '选项不能重复，请查看 --help');
    seen.add(flag);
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
  requireValue(options.plan, '请用 --plan 指定文件或 -');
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
  return (args, { write = false } = {}) => {
    const flags = dataDir ? ['--data-dir', dataDir, '--json'] : ['--json'];
    if (write) flags.push('--yes');
    const command = args.slice(0, args[1] === 'page' ? 3 : 2).join(' ');
    let stdout;
    try {
      stdout = execFileSync(cli, [...flags, ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch (error) {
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

function readPlan(file) {
  const source = readFileSync(file === '-' ? 0 : file, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error('登记清单不是有效 JSON');
  }
  return validatePlan(parsed);
}

function readState(call, projectPath) {
  const project = call(['project', 'list']).find((record) => record.canonical_path === projectPath);
  const services = call(['service', 'list']);
  return {
    project,
    definitions: services.map(({ definition }) => definition),
    workspaces: call(['workspace', 'list']),
    pages: project ? call(['project', 'page', 'list', project.id]) : [],
  };
}

function warningsFor(actions) {
  return actions.services
    .filter(({ pending }) => pending.length)
    .map(({ definition, pending }) => ({
      service: definition.name,
      secret_keys: pending,
      message: '这些键尚无可复用的 Keychain 值，请在 DevNook GUI 编辑服务并填写后再启动。',
    }));
}

function expectedPorts(definition, detectedPort = null) {
  return [
    ...new Set([...definition.expected_ports, ...(detectedPort === null ? [] : [detectedPort])]),
  ].sort((a, b) => a - b);
}

function action(existing, target) {
  return {
    action: existing ? 'update' : 'create',
    id: existing?.id ?? null,
    ...(existing?.revision === undefined ? {} : { revision: existing.revision }),
    ...(existing ? { created_at: existing.created_at } : {}),
    ...target,
  };
}

function dryRun(cli, plan, actions, warnings) {
  const { project } = plan;
  const existing = actions.project;
  return {
    mode: 'dry-run',
    cli,
    plan_summary: {
      project: {
        path: project.path,
        name: project.name ?? existing?.name ?? (path.basename(project.path) || project.path),
        category: project.category ?? existing?.category ?? '',
        project_type: project.project_type ?? existing?.project_type ?? 'UNKNOWN',
        frameworks: project.frameworks?.length ? project.frameworks : (existing?.frameworks ?? []),
      },
      services: actions.services.map(({ definition, detectedPort, pending }) => {
        const { id, environment, ...service } = definition;
        return {
          ...service,
          expected_ports: expectedPorts(service, detectedPort),
          environment_keys: Object.keys(environment).sort(),
          secret_keys: [...service.secret_keys, ...pending].sort(),
        };
      }),
      workspaces: plan.workspaces.map(({ id, ...workspace }) => workspace),
      pages: plan.pages.map(({ id, ...page }) => page),
    },
    actions: {
      project: action(actions.project, { path: plan.project.path }),
      services: actions.services.map(({ definition, existing }) =>
        action(existing, { name: definition.name }),
      ),
      workspaces: actions.workspaces.map(({ input, existing }) =>
        action(existing, { name: input.name }),
      ),
      pages: actions.pages.map(({ target, existing }) =>
        action(existing, {
          name: target.name,
          kind: target.kind,
          relative_path: target.relative_path,
          ...(target.service === undefined ? {} : { service: target.service }),
        }),
      ),
    },
    warnings,
  };
}

function registerProject(call, project) {
  const args = ['project', 'register', project.path];
  for (const [key, flag] of [
    ['name', 'name'],
    ['category', 'category'],
    ['project_type', 'type'],
  ]) {
    if (project[key]) args.push(`--${flag}=${project[key]}`);
  }
  for (const framework of project.frameworks ?? []) args.push(`--framework=${framework}`);
  return call(args, { write: true });
}

function saveConfig(call, temp, kind, payload) {
  const file = path.join(temp, `${kind}.json`);
  try {
    writeFileSync(file, configJSON(payload), { mode: 0o600, flag: 'wx' });
    return call([kind, 'save', file], { write: true });
  } finally {
    rmSync(file, { force: true });
  }
}

function savePage(call, projectId, { target, existing }, idFor) {
  const args = [
    'project',
    'page',
    'save',
    projectId,
    `--name=${target.name}`,
    `--description=${target.description}`,
  ];
  if (existing) args.push(`--id=${existing.id}`);
  if (target.kind === 'LOCAL_HTML') {
    args.push(`--file=${target.relative_path}`);
  } else {
    args.push(`--service=${idFor(target.service_id)}`, `--path=${target.relative_path}`);
  }
  const project = call(args, { write: true });
  const page = existing
    ? project.pages.find(({ id }) => id === existing.id)
    : project.pages.find((page) =>
        samePage(page, {
          ...target,
          service_id: target.service_id === null ? null : idFor(target.service_id),
        }),
      );
  requireValue(page, 'Core 保存后未返回对应的快捷页面');
  return page;
}

function readBack(saved, records, label, matches) {
  return saved.map((item) => {
    const record = records.find(({ id }) => id === item.id);
    requireValue(
      record && matches(record, item),
      `${label}回读不一致，可能有其他操作同时修改，请刷新核对`,
    );
    return record;
  });
}

function applyPlan(call, plan, actions, warnings) {
  let temp;
  if (actions.services.length || actions.workspaces.length) {
    const base = realpathSync(tmpdir());
    requireValue(
      !inside(plan.project.path, base),
      '系统临时目录位于目标项目内，请把 TMPDIR 指到项目外',
    );
    temp = mkdtempSync(path.join(base, 'devnook-register-'));
  }
  try {
    const project = registerProject(call, plan.project);
    const assigned = new Map();
    const idFor = (key) => {
      const id = typeof key === 'symbol' ? assigned.get(key) : key;
      requireValue(id, '依赖服务尚未保存');
      return id;
    };
    const services = actions.services.map((entry) => {
      const saved = saveConfig(call, temp, 'service', servicePayload(entry, project.id, idFor));
      assigned.set(entry.key, saved.id);
      return saved;
    });
    const workspaces = actions.workspaces.map((entry) =>
      saveConfig(call, temp, 'workspace', workspacePayload(entry, idFor)),
    );
    const pages = actions.pages.map((entry) => savePage(call, project.id, entry, idFor));
    const state = readState(call, plan.project.path);
    const current = state.project;
    requireValue(
      current?.id === project.id &&
        ['name', 'category', 'project_type'].every((key) => current[key] === project[key]) &&
        JSON.stringify(current.frameworks) === JSON.stringify(project.frameworks),
      '项目档案回读不一致，请刷新核对',
    );
    const sameRevision = (record, saved) => record.revision === saved.revision;
    return {
      mode: 'apply',
      project: {
        id: current.id,
        name: current.name,
        path: current.canonical_path,
        category: current.category,
        project_type: current.project_type,
        frameworks: current.frameworks,
      },
      services: readBack(services, state.definitions, '服务', sameRevision).map((service) => ({
        ...identity(service),
        name: service.name,
        dependencies: service.dependencies,
        expected_ports: service.expected_ports,
      })),
      workspaces: readBack(workspaces, state.workspaces, '启动方案', sameRevision),
      pages: readBack(
        pages,
        state.pages,
        '快捷页面',
        (record, saved) =>
          samePage(record, saved) &&
          record.name === saved.name &&
          record.description === saved.description,
      ),
      warnings,
    };
  } catch (error) {
    throw new Error(`${error.message}。已成功的登记可能已保存，请先重新预览当前状态再重试。`);
  } finally {
    if (temp) rmdirSync(temp);
  }
}

function main(args) {
  if (args.includes('--help')) {
    console.log(HELP);
    return;
  }
  const options = parseOptions(args);
  const plan = readPlan(options.plan);
  const cli = locateCLI(options.cli);
  const call = caller(cli, options.dataDir);
  call(['status']);
  const state = readState(call, plan.project.path);
  const actions = buildActions(plan, state);
  const warnings = warningsFor(actions);
  const result =
    options.mode === 'apply'
      ? applyPlan(call, plan, actions, warnings)
      : dryRun(cli, plan, actions, warnings);
  console.log(JSON.stringify(result, null, 2));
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
