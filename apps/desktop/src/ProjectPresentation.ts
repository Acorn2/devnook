import { useEffect, useState } from 'react';
import type { Project } from './types';

export type ProjectSort = 'name' | 'recent' | 'used';

export function projectOrder(
  sort: ProjectSort,
  usage: ReadonlyMap<string, number>,
  locale: string,
) {
  return (a: Project, b: Project) => {
    if (sort === 'used') {
      const delta = (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0);
      if (delta) return delta;
    }
    return (
      (sort === 'name' ? 0 : b.created_at - a.created_at) ||
      a.name.localeCompare(b.name, locale) ||
      a.id.localeCompare(b.id)
    );
  };
}

export function usageSnapshot(items: Project[]) {
  return new Map(items.map((p) => [p.id, p.last_used_ms ?? 0]));
}

type ProjectPresentation = {
  version: 1;
  view: 'grid' | 'compact' | 'table';
  groupBy: 'none' | 'category';
  sort: ProjectSort;
  collapsedCategories: string[];
};

const storageKey = 'devnook.projects.presentation';
const defaults: ProjectPresentation = {
  version: 1,
  view: 'compact',
  groupBy: 'none',
  sort: 'used',
  collapsedCategories: [],
};

export function readPresentation(): ProjectPresentation {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!saved || typeof saved !== 'object' || !('version' in saved) || saved.version !== 1)
      return defaults;
    const value = saved as Partial<ProjectPresentation>;
    return {
      ...defaults,
      view: value.view === 'grid' || value.view === 'table' ? value.view : 'compact',
      groupBy: value.groupBy === 'category' ? 'category' : 'none',
      sort: value.sort === 'name' || value.sort === 'recent' ? value.sort : defaults.sort,
      collapsedCategories: Array.isArray(value.collapsedCategories)
        ? [
            ...new Set(
              value.collapsedCategories.filter((item): item is string => typeof item === 'string'),
            ),
          ]
        : [],
    };
  } catch {
    return defaults;
  }
}

export function useProjectPresentation() {
  const [presentation, setPresentation] = useState(readPresentation);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(presentation));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [presentation]);
  return { presentation, setPresentation, storageError };
}
