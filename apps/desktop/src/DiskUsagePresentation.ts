import { t } from './i18n';

export type CleanupCategory = 'tmp_task' | 'derived_data' | 'next_cache' | 'protected_tmp';
export type CleanupSafety = 'safe' | 'running' | 'tracked' | 'protected';

export type VolumeInfo = {
  mount_point: string;
  total_bytes: number;
  used_bytes: number;
  available_bytes: number;
  low_space: boolean;
};

export type DiskItem = {
  id: string;
  project_id: string;
  project_name: string;
  project_path: string;
  relative_path: string;
  full_path: string;
  category: CleanupCategory;
  safety: CleanupSafety;
  logical_bytes: number;
  file_count: number;
  modified_at: number;
  project_last_used_at: number;
  idle_days: number;
  stale_days: number;
  truncated: boolean;
};

export type DiskReport = {
  volume: VolumeInfo | null;
  items: DiskItem[];
  reclaimable_bytes: number;
  protected_bytes: number;
  project_count: number;
  scanned_projects_with_items: number;
  scanned_at: number;
  incomplete: boolean;
  running_status_unavailable: boolean;
};

export type CleanupPreview = {
  token: string;
  expires_at: number;
  items: DiskItem[];
  total_logical_bytes: number;
  available_before_bytes: number | null;
  mode: 'trash';
};

export type CleanupEntryResult = {
  id: string;
  project_name: string;
  relative_path: string;
  status: 'trashed' | 'skipped' | 'failed';
  logical_bytes: number;
  reason: string | null;
};

export type CleanupResult = {
  results: CleanupEntryResult[];
  trashed_count: number;
  skipped_count: number;
  failed_count: number;
  logical_trashed_bytes: number;
  available_before_bytes: number | null;
  available_after_bytes: number | null;
  volume_after: VolumeInfo | null;
};

export const diskFilters = {
  safe: '可清理',
  idle: '闲置',
  all: '全部',
  protected: '已保护',
} as const;
export type DiskFilter = keyof typeof diskFilters;
export type DiskAlertLevel = 'critical' | 'low' | 'stale' | 'ok';

const GIB = 1024 * 1024 * 1024;
const MIB = 1024 * 1024;

export function diskFilterLabel(filter: DiskFilter, staleDays: number): string {
  if (filter === 'idle') return t('闲置 {{0}} 天以上', [staleDays]);
  return t(diskFilters[filter]);
}

export function diskAlertLevel(
  volume: VolumeInfo | null,
  report: DiskReport | null,
  prefs: {
    staleDays: number;
    minCleanableMb: number;
    lowSpaceGb: number;
    criticalSpaceGb: number;
  },
): DiskAlertLevel {
  if (volume) {
    if (volume.available_bytes < prefs.criticalSpaceGb * GIB) return 'critical';
    if (volume.available_bytes < prefs.lowSpaceGb * GIB) return 'low';
  }
  if (report) {
    const staleBytes = report.items
      .filter((i) => i.safety === 'safe' && i.stale_days >= prefs.staleDays)
      .reduce((sum, i) => sum + i.logical_bytes, 0);
    if (staleBytes >= prefs.minCleanableMb * MIB) return 'stale';
  }
  return 'ok';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const decimals = unit === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unit]}`;
}

export function categoryLabel(category: CleanupCategory): string {
  switch (category) {
    case 'tmp_task':
      return t('临时目录');
    case 'derived_data':
      return t('Xcode 缓存');
    case 'next_cache':
      return t('Next.js 缓存');
    case 'protected_tmp':
      return t('交接/清单');
  }
}

export function safetyLabel(safety: CleanupSafety): string {
  switch (safety) {
    case 'safe':
      return t('可移入废纸篓');
    case 'running':
      return t('服务运行中');
    case 'tracked':
      return t('Git 已追踪');
    case 'protected':
      return t('已保护');
  }
}

export function ageLabel(days: number): string {
  if (days <= 0) return t('今天');
  return t('{{0}} 天前', [days]);
}

export function diskItemMatches(
  item: DiskItem,
  filter: DiskFilter,
  query: string,
  staleDays = 7,
): boolean {
  if (filter === 'safe' && item.safety !== 'safe') return false;
  if (filter === 'idle' && (item.safety !== 'safe' || item.stale_days < staleDays)) return false;
  if (filter === 'protected' && item.safety === 'safe') return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = `${item.project_name} ${item.relative_path} ${item.project_path}`.toLowerCase();
  return q.split(/\s+/).every((part) => haystack.includes(part));
}

export function selectableIds(items: DiskItem[], selected: Set<string>): string[] {
  return items.filter((item) => item.safety === 'safe' && selected.has(item.id)).map((i) => i.id);
}

export function volumePercent(volume: VolumeInfo | null): number {
  if (!volume || volume.total_bytes <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((volume.used_bytes / volume.total_bytes) * 100)));
}

export const TINY_ITEM_BYTES = 1024 * 1024; // 1 MiB

export type DiskProjectGroup = {
  project_id: string;
  project_name: string;
  project_path: string;
  idle_days: number;
  items: DiskItem[];
  safe_items: DiskItem[];
  total_bytes: number;
  safe_bytes: number;
  file_count: number;
};

export function groupDiskItemsByProject(items: DiskItem[]): DiskProjectGroup[] {
  const map = new Map<string, DiskProjectGroup>();
  for (const item of items) {
    let group = map.get(item.project_id);
    if (!group) {
      group = {
        project_id: item.project_id,
        project_name: item.project_name,
        project_path: item.project_path,
        idle_days: item.idle_days,
        items: [],
        safe_items: [],
        total_bytes: 0,
        safe_bytes: 0,
        file_count: 0,
      };
      map.set(item.project_id, group);
    }
    group.items.push(item);
    group.total_bytes += item.logical_bytes;
    group.file_count += item.file_count;
    if (item.safety === 'safe') {
      group.safe_items.push(item);
      group.safe_bytes += item.logical_bytes;
    }
  }
  return [...map.values()].sort(
    (a, b) => b.total_bytes - a.total_bytes || a.project_name.localeCompare(b.project_name),
  );
}
