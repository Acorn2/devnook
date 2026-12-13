import type { PortBinding, Project, ServiceDefinition } from './types';

// Presentation groups describe the reported process name, not a project's stack
// or its ownership. They must never be used to decide whether a PID can stop.
export const runtimeOptions = [
  { value: 'ALL', label: '全部运行时' },
  { value: 'NODE', label: 'Node.js / JavaScript' },
  { value: 'PYTHON', label: 'Python' },
  { value: 'JAVA', label: 'Java / JVM' },
  { value: 'BUN', label: 'Bun' },
  { value: 'DENO', label: 'Deno' },
  { value: 'DOTNET', label: '.NET' },
  { value: 'PHP', label: 'PHP' },
  { value: 'RUBY', label: 'Ruby' },
  { value: 'OTHER', label: '其他 / 无法识别' },
];

export function portRuntime(name: string): string {
  const process = name.split('/').pop()?.toLowerCase() || '';
  if (/^(node|nodejs)(\d+(\.\d+)*)?$/.test(process)) return 'NODE';
  if (/^python(w)?(\d+(\.\d+)*)?$/.test(process)) return 'PYTHON';
  if (process === 'java') return 'JAVA';
  if (process === 'bun') return 'BUN';
  if (process === 'deno') return 'DENO';
  if (process === 'dotnet') return 'DOTNET';
  if (/^php(-fpm)?(\d+(\.\d+)*)?$/.test(process)) return 'PHP';
  if (/^ruby(\d+(\.\d+)*)?$/.test(process)) return 'RUBY';
  return 'OTHER';
}

export interface PortFilters {
  query: string;
  project: string;
  family: string;
  runtime: string;
  kind: string;
  source: string;
}

export function filterPortBindings(
  ports: PortBinding[],
  projects: Project[],
  filters: PortFilters,
) {
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const query = filters.query.trim().toLowerCase();
  const exactPort = /^:(\d+)$/.exec(query);
  return ports.filter((p) => {
    if (
      filters.project === 'EXTERNAL'
        ? p.project_id !== null
        : filters.project !== 'ALL' && p.project_id !== filters.project
    )
      return false;
    if (filters.family !== 'ALL' && p.family !== filters.family) return false;
    if (filters.runtime !== 'ALL' && portRuntime(p.name) !== filters.runtime) return false;
    if (filters.kind !== 'ALL' && (p.process_kind || 'UNKNOWN') !== filters.kind) return false;
    const source = p.source === 'DEVNOOK' ? 'DEVNOOK' : 'OBSERVED';
    if (filters.source !== 'ALL' && source !== filters.source) return false;
    if (exactPort) return p.port === Number(exactPort[1]);
    return [
      p.port,
      p.pid,
      p.name,
      p.address,
      p.command,
      p.cwd,
      names.get(p.project_id || '') || '未关联项目 Unassigned project',
    ]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
}

export function portRows(bindings: PortBinding[]) {
  const rows = new Map<string, PortBinding & { dualStack: boolean }>();
  for (const binding of bindings) {
    const key = `${binding.pid}:${binding.port}`;
    const row = rows.get(key);
    if (!row) rows.set(key, { ...binding, dualStack: false });
    else if (row.family !== binding.family) row.dualStack = true;
  }
  return [...rows.values()];
}

export function projectPortPid(bindings: PortBinding[], projectId: string, port: number) {
  let pid: number | null = null;
  for (const binding of bindings) {
    if (
      binding.project_id !== projectId ||
      binding.process_kind !== 'SERVICE' ||
      binding.port !== port
    )
      continue;
    if (pid !== null && pid !== binding.pid) return null;
    pid = binding.pid;
  }
  return pid;
}

export function listenerAddress({
  address,
  port,
  family,
}: Pick<PortBinding, 'address' | 'port' | 'family'>) {
  return family === 'IPv6' ? `[${address.replace(/^\[|\]$/g, '')}]:${port}` : `${address}:${port}`;
}

export function conflictingBindings(ports: PortBinding[], expected: number[], serviceId: string) {
  return ports.filter(
    (p) => expected.includes(p.port) && !(p.source === 'DEVNOOK' && p.service_id === serviceId),
  );
}

// One listener process can bind multiple ports, addresses and IP families.
export function overviewProcesses(
  bindings: PortBinding[],
  projects: Project[],
  services: ServiceDefinition[],
) {
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const processes = new Map<number, { binding: PortBinding; ports: Set<number> }>();
  for (const binding of bindings) {
    if (binding.process_kind !== 'SERVICE') continue;
    let process = processes.get(binding.pid);
    if (!process) {
      process = { binding, ports: new Set() };
      processes.set(binding.pid, process);
    }
    process.ports.add(binding.port);
  }
  return Array.from(processes.values(), ({ binding, ports }) => {
    const project = projectById.get(binding.project_id ?? '');
    const managed = binding.source === 'DEVNOOK' && !!binding.service_id;
    const service = managed && binding.service_id ? serviceById.get(binding.service_id) : undefined;
    const name = service && service.project_id === binding.project_id ? service.name : binding.name;
    return { project, managed, name, binding, ports: [...ports].sort((a, b) => a - b) };
  }).sort(
    (a, b) =>
      Number(!a.project) - Number(!b.project) ||
      (a.project?.name ?? '').localeCompare(b.project?.name ?? '') ||
      a.ports[0] - b.ports[0] ||
      a.binding.pid - b.binding.pid,
  );
}
