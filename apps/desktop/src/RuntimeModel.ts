import { serviceIsActive, needsAttention } from './ServicePresentation';
import { overviewProcesses } from './PortPresentation';
import { activePid, serviceBindings, serviceSearch } from './WorkbenchModel';
import type { PortBinding, Project, ServiceView } from './types';

export type RuntimeScope = 'all' | 'running' | 'starting' | 'attention' | 'external';
export interface RuntimeRow {
  key: string;
  project?: Project;
  name: string;
  path?: string | null;
  pid?: number | null;
  view?: ServiceView;
  kind: Exclude<RuntimeScope, 'all'> | 'idle' | 'unavailable';
  bindings: PortBinding[];
}

// One row per managed definition, including workers with no listener. Only
// independent listeners use PID identity. Never infer ownership from cwd/port.
export function runtimeRows(
  projects: Project[],
  views: ServiceView[] | null,
  ports: PortBinding[],
  query: string,
) {
  const search = serviceSearch(query);
  const byProject = new Map(projects.map((p) => [p.id, p]));
  const managed = new Set<string>();
  const rows: RuntimeRow[] = [];
  for (const view of views ?? []) {
    const { definition: d, current_run: run } = view;
    const state = run?.state;
    const project = byProject.get(d.project_id);
    const bindings = serviceBindings(ports, d.id);
    managed.add(d.id);
    const kind = needsAttention(state)
      ? 'attention'
      : state === 'STARTING'
        ? 'starting'
        : serviceIsActive(state)
          ? 'running'
          : 'idle';
    if (kind === 'idle' && !bindings.length && (!query.trim() || !project)) continue;
    if (!search([project?.name, d.name, d.working_directory, activePid(run)], bindings)) continue;
    rows.push({
      key: 'service:' + d.id,
      project,
      name: d.name,
      path: d.working_directory,
      pid: activePid(run),
      view,
      kind,
      bindings,
    });
  }
  const remaining = ports.filter(
    (p) =>
      p.process_kind === 'SERVICE' &&
      !(p.source === 'DEVNOOK' && p.service_id && managed.has(p.service_id)),
  );
  for (const { binding, project, name } of overviewProcesses(remaining, projects, [])) {
    const bindings = remaining.filter((p) => p.pid === binding.pid);
    if (!search([project?.name, name], bindings)) continue;
    rows.push({
      key: 'pid:' + binding.pid,
      project,
      name,
      path: binding.cwd,
      pid: binding.pid,
      kind: binding.source === 'OBSERVED' ? 'external' : 'unavailable',
      bindings,
    });
  }
  return rows;
}
