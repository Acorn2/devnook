import type { PortBinding, Project, ServiceView, WorkspaceGroup } from './types';

export type Shortcut =
  | { kind: 'project'; project: Project; key: string; name: string }
  | { kind: 'service'; view: ServiceView; project: Project; key: string; name: string }
  | { kind: 'plan'; plan: WorkspaceGroup; key: string; name: string };

export function shortcuts(projects: Project[], services: ServiceView[], plans: WorkspaceGroup[]) {
  const index = new Map(projects.map((p) => [p.id, p]));
  const entries: Shortcut[] = [];
  for (const project of projects)
    entries.push({ kind: 'project', key: 'project:' + project.id, name: project.name, project });
  for (const view of services) {
    const project = index.get(view.definition.project_id);
    if (project)
      entries.push({
        kind: 'service',
        key: 'service:' + view.definition.id,
        name: view.definition.name,
        project,
        view,
      });
  }
  for (const plan of plans)
    entries.push({ kind: 'plan', key: 'plan:' + plan.id, name: plan.name, plan });
  return entries;
}

export function recentServices(entries: Shortcut[]) {
  return entries
    .filter(
      (s): s is Extract<Shortcut, { kind: 'service' }> =>
        s.kind === 'service' && !!s.view.current_run?.started_at,
    )
    .sort((a, b) => (b.view.current_run?.started_at ?? 0) - (a.view.current_run?.started_at ?? 0));
}

export type Scene = 'plain' | 'snow' | 'rain';
type Levels = { intensity: number; speed: number; opacity: number };
export type Atmosphere = Levels & { scene: Scene; lightning: boolean };
type Backgrounds = {
  enabled: boolean;
  snow: Levels;
  rain: Levels & { lightning: boolean };
};
const defaults: Levels = { intensity: 60, speed: 50, opacity: 80 };
export const defaultAtmosphere: Backgrounds = {
  enabled: false,
  snow: { ...defaults },
  rain: { ...defaults, lightning: false },
};

function levels(raw: unknown): Levels {
  const level = (key: keyof Levels) => {
    const n = (raw as Partial<Levels> | null)?.[key];
    return typeof n === 'number' && Number.isFinite(n) && n >= 10 && n <= 100 ? n : defaults[key];
  };
  return { intensity: level('intensity'), speed: level('speed'), opacity: level('opacity') };
}
export function readAtmosphere(raw: unknown): Backgrounds {
  if (!raw || typeof raw !== 'object') return defaultAtmosphere;
  if ('enabled' in raw) {
    const value = raw as Partial<Backgrounds>;
    return {
      enabled: value.enabled === true,
      snow: levels(value.snow),
      rain: { ...levels(value.rain), lightning: value.rain?.lightning === true },
    };
  }
  // Previous versions shared a single set of controls across every scene.
  const old = raw as Partial<Levels> & { scene?: string; lightning?: boolean };
  if (!['plain', 'snow', 'rain', 'aurora'].includes(old.scene ?? '')) return defaultAtmosphere;
  return {
    enabled: old.scene !== 'plain',
    snow: levels(old),
    rain: { ...levels(old), lightning: old.lightning === true },
  };
}
export function activeAtmosphere(settings: Backgrounds, appearance: 'light' | 'dark'): Atmosphere {
  const scene = appearance === 'light' ? 'snow' : 'rain';
  return {
    ...settings[scene],
    scene: settings.enabled ? scene : 'plain',
    lightning: settings.enabled && scene === 'rain' && settings.rain.lightning,
  };
}

export const covers = ['auto', 'blue', 'violet', 'teal', 'amber', 'rose', 'orange'] as const;
export const symbols = ['auto', 'code', 'globe', 'database', 'terminal', 'layers'] as const;
export type Pin = {
  key: string;
  cover?: (typeof covers)[number];
  symbol?: (typeof symbols)[number];
};
export function readPins(raw: unknown): Pin[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const pins: Pin[] = [];
  for (const p of raw) {
    if (typeof p?.key !== 'string' || !/^(project|service|plan):.+$/.test(p.key) || seen.has(p.key))
      continue;
    seen.add(p.key);
    pins.push({
      key: p.key,
      cover: covers.includes(p.cover) ? p.cover : 'auto',
      symbol: symbols.includes(p.symbol) ? p.symbol : 'auto',
    });
  }
  return pins;
}

export function movePin(pins: Pin[], from: number, to: number) {
  if (from < 0 || to < 0 || to >= pins.length || from >= pins.length || from === to) return pins;
  const next = pins.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

// The unnamed group uses a localized title. Only that group can show automatic suggestions.
export type PinGroup = { name: string; pins: Pin[] | null };
export type PinGroups = { active: string; groups: PinGroup[] };

// A missing snapshot must never replace the listener view with a first-run screen.
export function overviewMode(state: {
  projects: Project[];
  services: ServiceView[] | null;
  shortcuts: PinGroups;
  hasSession: boolean;
  listeners: number | null;
  filtered: boolean;
}) {
  const { groups } = state.shortcuts;
  if (
    state.projects.length ||
    state.services?.length !== 0 ||
    groups.length > 1 ||
    groups[0]?.pins?.length ||
    state.hasSession
  )
    return 'shortcuts';
  return state.listeners === 0 && !state.filtered ? 'welcome' : 'scan';
}

export function readPinGroups(raw: unknown): PinGroups {
  const value = raw as Partial<PinGroups> | null;
  const home: PinGroup = { name: '', pins: readPins(raw) };
  const groups = [home];
  const names = new Set<string>();
  if (Array.isArray(value?.groups)) {
    for (const group of value.groups) {
      if (typeof group?.name !== 'string') continue;
      const name = group.name.trim();
      const key = name.toLowerCase();
      if (names.has(key)) continue;
      if (group.name === '') home.pins = readPins(group.pins);
      else if (name && Array.isArray(group.pins)) groups.push({ name, pins: readPins(group.pins) });
      else continue;
      names.add(key);
    }
  }
  const active = groups.find((group) => group.name === value?.active)?.name ?? '';
  return { active, groups };
}

export function currentGroup({ groups, active }: PinGroups) {
  return groups.find((group) => group.name === active) ?? groups[0];
}

export function updateGroupPins(value: PinGroups, pins: Pin[]): PinGroups {
  return {
    ...value,
    groups: value.groups.map((group) => (group.name === value.active ? { ...group, pins } : group)),
  };
}

export function activePid(run: ServiceView['current_run']) {
  return run && ['STARTING', 'RUNNING', 'READY', 'STOPPING'].includes(run.state) ? run.pid : null;
}

export function serviceBindings(ports: PortBinding[], serviceId: string) {
  return ports.filter(
    (p) => p.process_kind === 'SERVICE' && p.source === 'DEVNOOK' && p.service_id === serviceId,
  );
}

// Compile once per query, never match an expected port, launch command or environment.
export function serviceSearch(query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  // Pasted local URLs are search text only. Never open them or infer a web shortcut.
  const terms = words.map((word) => {
    const local = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\]):(\d{1,5})(?:[/?#].*)?$/.exec(
      word,
    );
    return local ? { port: ':' + Number(local[1]) } : { word };
  });

  return (fields: (string | number | null | undefined)[], bindings: PortBinding[] = []) => {
    if (!terms.length) return {};
    const text = [...fields, ...bindings.flatMap((b) => [b.name, b.pid, b.cwd])]
      .join(' ')
      .toLocaleLowerCase();
    const ports = bindings
      .map((b) => b.port)
      .sort((a, b) => a - b)
      .map((port) => ':' + port);
    let matchedPort: string | undefined;
    for (const term of terms) {
      if (term.port !== undefined) {
        if (!ports.includes(term.port)) return null;
        matchedPort = term.port;
      } else {
        const match = ports.find((port) => port.includes(term.word));
        if (!match && !text.includes(term.word)) return null;
        matchedPort ??= match;
      }
    }
    return { matchedPort };
  };
}

// Keep the saved order for ties. Search only display metadata, never launch arguments.
export function launcherMatches(
  entries: Shortcut[],
  pins: Pin[] | null,
  query: string,
  ports: PortBinding[] = [],
) {
  const term = query.trim().toLowerCase();
  const search = serviceSearch(query);
  const order = new Map(pins?.map(({ key }, i) => [key, i]));
  const recent = new Map(recentServices(entries).map((s, i) => [s.key, i]));
  return entries
    .flatMap((item) => {
      const name = item.name.toLowerCase();
      const context =
        item.kind === 'service'
          ? [
              item.project.name,
              item.view.definition.working_directory,
              activePid(item.view.current_run),
            ]
          : item.kind === 'project'
            ? [item.project.canonical_path]
            : [item.plan.description];
      const bindings =
        term && item.kind === 'service' ? serviceBindings(ports, item.view.definition.id) : [];
      if (!search([name, ...context], bindings)) return [];
      const match =
        !term || name === term ? 0 : name.startsWith(term) ? 1 : name.includes(term) ? 2 : 3;
      const group = order.has(item.key)
        ? 0
        : recent.has(item.key)
          ? 1
          : item.kind === 'project' && item.project.is_favorite
            ? 2
            : item.kind === 'service'
              ? 3
              : item.kind === 'plan'
                ? 4
                : 5;
      return [{ item, match, group, rank: order.get(item.key) ?? recent.get(item.key) ?? 0 }];
    })
    .sort((a, b) => a.match - b.match || a.group - b.group || a.rank - b.rank)
    .map((r) => r.item);
}
