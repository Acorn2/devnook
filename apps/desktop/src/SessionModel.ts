import type { ServiceView } from './types';

export type SessionEntry = { id: string; runId: string; revision: string };
export type Session = { at: number; entries: SessionEntry[] };
const validRef = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 128;

export function readSessions(raw: unknown): Session[] {
  if (!Array.isArray(raw)) return [];
  const result: Session[] = [];
  for (const item of raw.slice(0, 3)) {
    if (
      !Number.isSafeInteger(item?.at) ||
      item.at <= 0 ||
      item.at > 8640000000000000 ||
      !Array.isArray(item.entries) ||
      !item.entries.length ||
      item.entries.length > 128
    )
      continue;
    const ids = new Set<string>();
    const entries: SessionEntry[] = [];
    for (const e of item.entries) {
      if (!validRef(e?.id) || !validRef(e.runId) || !validRef(e.revision) || ids.has(e.id)) break;
      entries.push({ id: e.id, runId: e.runId, revision: e.revision });
      ids.add(e.id);
    }
    if (entries.length === item.entries.length) result.push({ at: item.at, entries });
  }
  return result;
}

export function captureSession(history: Session[], services: ServiceView[] | null, at: number) {
  if (!services) return history;
  const entries: SessionEntry[] = [];
  for (const { definition: d, current_run: r } of services) {
    if (
      r?.state === 'READY' &&
      r.launch_source === 'DEVNOOK' &&
      r.ready_at != null &&
      !r.stop_requested &&
      r.service_id === d.id &&
      r.project_id === d.project_id &&
      r.revision === d.revision
    ) {
      entries.push({ id: d.id, runId: r.id, revision: r.revision });
    }
  }
  if (!entries.length || entries.length > 128) return history;
  // Closing a stack one process at a time should leave the complete set intact.
  const previous = new Map(history[0]?.entries.map((e) => [e.id, e]));
  if (entries.every((e) => previous.get(e.id)?.runId === e.runId)) return history;
  const ids = new Set(entries.map((e) => e.id));
  return [
    { at, entries },
    ...history.filter(
      (s) => s.entries.length !== entries.length || s.entries.some((e) => !ids.has(e.id)),
    ),
  ].slice(0, 3);
}

export function sessionRows(session: Session | undefined, services: ServiceView[] | null) {
  const index = new Map(services?.map((v) => [v.definition.id, v]));
  return (session?.entries ?? []).map((entry) => {
    const view = index.get(entry.id);
    const state = view?.current_run?.state;
    const status = !services
      ? 'offline'
      : !view
        ? 'missing'
        : view.definition.revision !== entry.revision
          ? 'changed'
          : view.current_run?.stop_requested && state === 'READY'
            ? 'busy'
            : state === 'READY'
              ? 'ready'
              : !state || ['STOPPED', 'CRASHED', 'BLOCKED'].includes(state)
                ? 'available'
                : 'busy';
    return { entry, view, status } as const;
  });
}
