// Only mutations invalidate an in-flight read. A timer must never starve the UI.
export function snapshotRefresh<T>(
  read: () => Promise<T>,
  publish: (snapshot: T) => void,
  busy: (value: boolean) => void,
) {
  let pending: Promise<void> | null = null;
  let invalidated = false;
  async function drain() {
    busy(true);
    try {
      do {
        invalidated = false;
        const snapshot = await read();
        if (!invalidated) publish(snapshot);
      } while (invalidated);
    } finally {
      pending = null;
      busy(false);
    }
  }
  const poll = () => (pending ??= drain());
  function refresh() {
    if (pending) invalidated = true;
    return poll();
  }
  return { poll, refresh };
}

export function snapshotHealth(ports: string, services: string, probe: string) {
  if ([ports, services, probe].some((error) => error.includes('协议版本不一致')))
    return 'incompatible';
  if (ports && services && probe) return 'offline';
  if (ports || services) return 'partial';
  return 'online';
}
