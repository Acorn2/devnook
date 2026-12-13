import type { ServiceView } from './types';

// Columns express prerequisite depth only. The Core owns the execution plan.
export function dependencyLayout(services: ServiceView[], roots?: string[]) {
  const index = new Map(services.map((v) => [v.definition.id, v]));
  const ids = new Set(roots ?? index.keys());
  const children = new Map<string, string[]>();
  const degree = new Map<string, number>();
  const missing: string[] = [];
  for (const id of ids) {
    const view = index.get(id);
    if (!view) missing.push(id);
    const deps = new Set(view?.definition.dependencies);
    degree.set(id, deps.size);
    for (const parent of deps) {
      ids.add(parent);
      const list = children.get(parent) ?? [];
      list.push(id);
      children.set(parent, list);
    }
  }
  const isolated: string[] = [];
  let level: string[] = [];
  for (const [id, count] of degree) {
    if (count === 0) (children.has(id) ? level : isolated).push(id);
  }
  const layers: string[][] = [];
  while (level.length) {
    layers.push(level);
    const next: string[] = [];
    for (const id of level) {
      for (const child of children.get(id) ?? []) {
        const left = degree.get(child)! - 1;
        degree.set(child, left);
        if (!left) next.push(child);
      }
    }
    level = next;
  }
  const unresolved = Array.from(degree)
    .filter(([, count]) => count > 0)
    .map(([id]) => id);
  return { index, layers, children, missing, isolated, unresolved, ids };
}
