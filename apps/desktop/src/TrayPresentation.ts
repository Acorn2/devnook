import { activePid, serviceBindings, serviceSearch } from './WorkbenchModel';
import { dateLocale, t } from './i18n';
import {
  relativeServiceDirectory,
  serviceIsActive,
  needsAttention,
  serviceStateLabel,
} from './ServicePresentation';
import { preferredHttpAddresses } from './BrowserPresentation';
import type {
  BrowserAddress,
  BrowserShortcut,
  BrowserTarget,
  PortBinding,
  Project,
  ServiceState,
  ServiceView,
} from './types';

export type MainDestination =
  | { kind: 'services' }
  | { kind: 'ports' }
  | { kind: 'disk' }
  | { kind: 'managed'; id: string; action: 'start' | 'restart' | null }
  | { kind: 'external'; pid: number };
export interface MainNavigation {
  sequence: number;
  destination: MainDestination;
}
export interface TrayGroup {
  id: string;
  name: string;
  favorite: boolean;
  entries: TrayEntry[];
  compact?: boolean;
  compactSections?: TraySection[];
  nameKey?: '已移除的项目';
}

// Freeze positions and grouping for one opening. Disappearing entries lose all
// actions immediately but keep a slot until the next opening to avoid misclicks.
export function reconcileTrayGroups(
  previous: TrayGroup[] | null,
  current: TrayGroup[],
): TrayGroup[] {
  function initial(group: TrayGroup): TrayGroup {
    const counts = new Map<TraySection, number>();
    for (const { section } of group.entries) counts.set(section, (counts.get(section) ?? 0) + 1);
    return {
      ...group,
      compact: group.entries.length === 1,
      compactSections: [...counts.keys()].filter((section) => counts.get(section) === 1),
    };
  }
  if (!previous) return current.map(initial);
  const remaining = new Map(current.map((g) => [g.id, g]));
  const result = previous.map((group) => {
    const fresh = remaining.get(group.id);
    remaining.delete(group.id);
    const entries = new Map(fresh?.entries.map((e) => [e.key, e]) || []);
    const stable = group.entries.map((entry) => {
      const value = entries.get(entry.key);
      entries.delete(entry.key);
      return value
        ? { ...value, section: entry.section }
        : { ...entry, unavailable: true, bindings: [], state: undefined, pid: undefined };
    });
    return {
      ...group,
      favorite: fresh?.favorite ?? group.favorite,
      name: fresh?.name || group.name,
      nameKey: fresh ? fresh.nameKey : group.nameKey,
      entries: [...stable, ...entries.values()],
    };
  });
  return [...result, ...[...remaining.values()].map(initial)];
}

export type TrayScope = 'all' | 'running' | 'attention' | 'external' | 'favorites';

// Keep mixed projects' idle configurations below every live service. Search
// and explicit filters use the original groups, independent of this layout.
type TraySection = 'primary' | 'favorites' | 'other';
export function traySections(groups: TrayGroup[]) {
  const sections: Record<TraySection, TrayGroup[]> = { primary: [], favorites: [], other: [] };
  for (const group of groups) {
    const parts = new Map<TraySection, TrayEntry[]>();
    for (const entry of group.entries) {
      const entries = parts.get(entry.section) ?? [];
      entries.push(entry);
      parts.set(entry.section, entries);
    }
    for (const [section, entries] of parts) {
      sections[section].push({
        ...group,
        entries,
        compact: group.compactSections?.includes(section) ?? entries.length === 1,
      });
    }
  }
  return sections;
}

function trayKind(entry: TrayEntry) {
  if (entry.unavailable) return 'unavailable';
  if (entry.external) return 'external';
  if (needsAttention(entry.state)) return 'attention';
  return serviceIsActive(entry.state) ? 'running' : 'idle';
}

export function filterTrayGroups(groups: TrayGroup[], query: string): TrayGroup[] {
  groups = groups.map((group) => ({
    ...group,
    name: group.nameKey ? t(group.nameKey) : group.name,
    entries: group.entries.map((entry) => ({
      ...entry,
      name: entry.nameKey ? t(entry.nameKey) : entry.name,
    })),
  }));
  if (!query.trim()) return groups;
  const search = serviceSearch(query);
  return groups
    .map((g) => ({
      ...g,
      entries: g.entries.flatMap((entry) => {
        const match = search([g.name, entry.name, entry.directory, entry.pid], entry.bindings);
        return match ? [{ ...entry, ...match }] : [];
      }),
    }))
    .filter((g) => g.entries.length);
}

export function scopeTrayGroups(groups: TrayGroup[], scope: TrayScope) {
  if (scope === 'all') return groups;
  if (scope === 'favorites') return groups.filter((group) => group.favorite);
  return groups
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => trayKind(entry) === scope),
    }))
    .filter((group) => group.entries.length);
}

export function trayBrowserShortcut(entry: TrayEntry, shortcuts: BrowserShortcut[]) {
  if (
    entry.unavailable ||
    (!entry.external && !['STARTING', 'RUNNING', 'READY'].includes(entry.state || ''))
  )
    return undefined;
  const choices = preferredHttpAddresses(
    shortcuts
      .filter(({ target, address }) => {
        const sameTarget =
          target.kind === entry.target.kind &&
          (target.kind === 'MANAGED'
            ? entry.target.kind === 'MANAGED' && target.service_id === entry.target.service_id
            : entry.target.kind === 'EXTERNAL' && target.pid === entry.target.pid);
        if (!sameTarget || address.web_ui !== true) return false;
        try {
          const port = Number(new URL(address.url).port || '80');
          return entry.bindings.some((b) => b.pid === address.pid && b.port === port);
        } catch {
          return false;
        }
      })
      .map(({ address }) => address),
  );
  return choices.length === 1 ? choices[0] : undefined;
}
export interface TrayEntry {
  key: string;
  section: TraySection;
  name: string;
  state?: ServiceState;
  runId?: string;
  external: boolean;
  bindings: PortBinding[];
  matchedPort?: string;
  directory?: string;
  pid?: number | null;
  target: BrowserTarget;
  destination: MainDestination;
  unavailable?: boolean;
  nameKey?: '外部服务';
}

export function trayPortList(entry: TrayEntry) {
  return [...new Set(entry.bindings.map((binding) => binding.port))]
    .sort((a, b) => a - b)
    .map((port) => `:${port}`);
}

export function trayEntryPorts(entry: TrayEntry) {
  return trayPortList(entry).join(' · ');
}

function bindingEndpoint({ address, family, port }: PortBinding): string | null {
  const host = address.replace(/^\[|\]$/g, '');
  if (!host || port < 1 || port > 65535) return null;
  if (host === '*') {
    if (family === 'IPv4') return `127.0.0.1:${port}`;
    if (family === 'IPv6') return `[::1]:${port}`;
    return null;
  }
  if (host === '0.0.0.0') return `127.0.0.1:${port}`;
  if (host === '::') return `[::1]:${port}`;
  return host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`;
}

export function trayCopyableEndpoint(entry: TrayEntry, browser?: BrowserAddress): string | null {
  if (entry.unavailable) return null;
  let webEndpoint: string | undefined;
  if (browser?.web_ui === true) {
    try {
      const url = new URL(browser.url);
      if (url.protocol === 'http:') webEndpoint = `${url.hostname}:${url.port || '80'}`;
    } catch {
      // A malformed URL provides no HTTP evidence.
    }
  }
  const endpoints = new Map<string, string>();
  for (const binding of [...entry.bindings].sort((a, b) => a.port - b.port)) {
    const endpoint = bindingEndpoint(binding);
    if (!endpoint) continue;
    if (browser && binding.pid === browser.pid && endpoint === webEndpoint) {
      endpoints.set(endpoint, browser.url);
    } else if (!endpoints.has(endpoint)) {
      endpoints.set(endpoint, endpoint);
    }
  }
  return [...endpoints.values()].join(', ') || null;
}

export function traySummary(groups: TrayGroup[]): {
  running: number;
  attention: number;
  external: number;
} {
  const counts = { running: 0, attention: 0, external: 0 };
  for (const group of groups) {
    for (const entry of group.entries) {
      const kind = trayKind(entry);
      if (kind !== 'unavailable' && kind !== 'idle') counts[kind]++;
    }
  }
  return counts;
}

export function trayEntryStatus(entry: TrayEntry) {
  if (entry.unavailable) return t('已不可用');
  // Root listeners already say "External service"; component paths need the label.
  if (entry.external) return entry.name.startsWith('./') ? t('外部') : '';
  return serviceStateLabel(entry.state, true);
}

export function trayGroups(projects: Project[], services: ServiceView[], ports: PortBinding[]) {
  const groups = new Map<string, TrayGroup>();
  const byId = new Map(projects.map((p) => [p.id, p]));
  function group(id: string) {
    const project = byId.get(id);
    if (!groups.has(id))
      groups.set(id, {
        id,
        name: project?.name || t('已移除的项目'),
        nameKey: project ? undefined : '已移除的项目',
        favorite: !!project?.is_favorite,
        entries: [],
      });
    return groups.get(id)!;
  }
  for (const { definition, current_run } of services) {
    const state = current_run?.state;
    const idle = !serviceIsActive(state) && !needsAttention(state);
    const project = byId.get(definition.project_id);
    if (!project && idle) continue;
    group(definition.project_id).entries.push({
      key: definition.id,
      section: !idle ? 'primary' : project?.is_favorite ? 'favorites' : 'other',
      name: definition.name,
      state,
      runId: current_run?.id,
      external: false,
      bindings: serviceBindings(ports, definition.id),
      directory: definition.working_directory,
      pid: activePid(current_run),
      target: { kind: 'MANAGED', service_id: definition.id },
      destination: { kind: 'managed', id: definition.id, action: null },
    });
  }
  const external = new Map<number, PortBinding[]>();
  for (const port of ports) {
    if (port.process_kind !== 'SERVICE' || port.source !== 'OBSERVED' || !port.project_id) continue;
    const bindings = external.get(port.pid) || [];
    bindings.push(port);
    external.set(port.pid, bindings);
  }
  for (const [pid, bindings] of external) {
    const project = byId.get(bindings[0].project_id ?? '');
    if (!project) continue;
    const directory = relativeServiceDirectory(bindings[0].cwd || '', project);
    group(project.id).entries.push({
      key: `external:${pid}`,
      section: 'primary',
      name: directory.startsWith('./') ? directory : t('外部服务'),
      nameKey: directory.startsWith('./') ? undefined : '外部服务',
      external: true,
      bindings,
      target: { kind: 'EXTERNAL', pid },
      destination: { kind: 'external', pid },
    });
  }
  const rank = (entry: TrayEntry) =>
    needsAttention(entry.state) ? 0 : entry.external || serviceIsActive(entry.state) ? 1 : 2;
  for (const group of groups.values())
    group.entries.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, dateLocale()));
  return [...groups.values()].sort(
    (a, b) =>
      rank(a.entries[0]) - rank(b.entries[0]) ||
      Number(b.favorite) - Number(a.favorite) ||
      a.name.localeCompare(b.name, dateLocale()),
  );
}
