import { useEffect, useMemo, useState, type RefObject } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderSearch,
  HardDrive,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { call } from './api';
import { EmptyState, Modal } from './components';
import { dateLocale, t } from './i18n';
import {
  TINY_ITEM_BYTES,
  ageLabel,
  categoryLabel,
  diskAlertLevel,
  diskFilterLabel,
  diskFilters,
  diskItemMatches,
  formatBytes,
  groupDiskItemsByProject,
  safetyLabel,
  selectableIds,
  volumePercent,
  type CleanupPreview,
  type CleanupResult,
  type DiskFilter,
  type DiskItem,
  type DiskProjectGroup,
  type DiskReport,
  type VolumeInfo,
} from './DiskUsagePresentation';
import type { DiskPreferences } from './DiskPreferences';
import './disk-usage.css';

type Props = {
  visible: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  openProject: (id: string) => void;
  notify: (message: string) => void;
  report: (error: unknown) => void;
  prefs: DiskPreferences;
  cachedReport: DiskReport | null;
  volumeHint: VolumeInfo | null;
  onReport: (report: DiskReport) => void;
};

export function DiskUsage({
  visible,
  searchRef,
  openProject,
  notify,
  report,
  prefs,
  cachedReport,
  volumeHint,
  onReport,
}: Props) {
  const [data, setData] = useState<DiskReport | null>(cachedReport);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<DiskFilter>('safe');
  const [query, setQuery] = useState('');
  const [hideTiny, setHideTiny] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [preview, setPreview] = useState<CleanupPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [lastResult, setLastResult] = useState<CleanupResult | null>(null);
  const [revealingId, setRevealingId] = useState<string | null>(null);

  async function scan() {
    setLoading(true);
    setError('');
    try {
      const result = await call<DiskReport>('scan_disk_usage', {});
      setData(result);
      onReport(result);
      setSelected((prev) => {
        const valid = new Set(result.items.filter((i) => i.safety === 'safe').map((i) => i.id));
        const next = new Set<string>();
        for (const id of prev) {
          if (valid.has(id)) next.add(id);
        }
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (visible && !data && !loading && !error) {
      void scan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const counts = useMemo(() => {
    const items = data?.items ?? [];
    return {
      safe: items.filter((i) => i.safety === 'safe').length,
      idle: items.filter((i) => i.safety === 'safe' && i.stale_days >= prefs.staleDays).length,
      all: items.length,
      protected: items.filter((i) => i.safety !== 'safe').length,
    };
  }, [data, prefs.staleDays]);

  const matchedFilter = useMemo(() => {
    return (data?.items ?? []).filter((item) =>
      diskItemMatches(item, filter, query, prefs.staleDays),
    );
  }, [data, filter, query, prefs.staleDays]);

  const tinyHiddenCount = useMemo(() => {
    if (!hideTiny) return 0;
    return matchedFilter.filter((i) => i.logical_bytes < TINY_ITEM_BYTES).length;
  }, [matchedFilter, hideTiny]);

  const filtered = useMemo(() => {
    if (!hideTiny) return matchedFilter;
    return matchedFilter.filter((i) => i.logical_bytes >= TINY_ITEM_BYTES);
  }, [matchedFilter, hideTiny]);

  const groups = useMemo(() => groupDiskItemsByProject(filtered), [filtered]);
  const visibleSafe = useMemo(() => filtered.filter((i) => i.safety === 'safe'), [filtered]);
  const selectedList = useMemo(() => selectableIds(data?.items ?? [], selected), [data, selected]);
  const selectedBytes = useMemo(() => {
    const idSet = new Set(selectedList);
    return (data?.items ?? [])
      .filter((i) => idSet.has(i.id))
      .reduce((sum, i) => sum + i.logical_bytes, 0);
  }, [data, selectedList]);

  const allVisibleSelected = visibleSafe.length > 0 && visibleSafe.every((i) => selected.has(i.id));

  function toggleExpand(projectId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  }

  function toggleOne(item: DiskItem) {
    if (item.safety !== 'safe') return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  }

  function toggleGroup(group: DiskProjectGroup) {
    if (!group.safe_items.length) return;
    const allChecked = group.safe_items.every((i) => selected.has(i.id));
    setSelected((prev) => {
      const next = new Set(prev);
      if (allChecked) {
        for (const item of group.safe_items) next.delete(item.id);
      } else {
        for (const item of group.safe_items) next.add(item.id);
      }
      return next;
    });
  }

  function toggleAllVisible() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of visibleSafe) next.delete(item.id);
      } else {
        for (const item of visibleSafe) next.add(item.id);
      }
      return next;
    });
  }

  function selectStale() {
    const next = new Set<string>();
    for (const item of data?.items ?? []) {
      if (
        item.safety === 'safe' &&
        item.stale_days >= prefs.staleDays &&
        (!hideTiny || item.logical_bytes >= TINY_ITEM_BYTES)
      ) {
        next.add(item.id);
      }
    }
    setSelected(next);
    setFilter('idle');
  }

  async function openPreview() {
    if (!selectedList.length || previewing) return;
    setPreviewing(true);
    try {
      const res = await call<CleanupPreview>('prepare_disk_cleanup', { ids: selectedList });
      setPreview(res);
    } catch (e) {
      report(e);
    } finally {
      setPreviewing(false);
    }
  }

  async function confirmTrash() {
    if (!preview) return;
    setExecuting(true);
    try {
      const res = await call<CleanupResult>('confirm_disk_cleanup', { token: preview.token });
      setPreview(null);
      setLastResult(res);
      setSelected(new Set());
      notify(t('已将 {{0}} 项移入废纸篓', [res.trashed_count]));
      setData((prev) => {
        if (!prev) return prev;
        const trashedIds = new Set(
          res.results.filter((r) => r.status === 'trashed').map((r) => r.id),
        );
        const items = prev.items.filter((item) => !trashedIds.has(item.id));
        const reclaimable_bytes = items
          .filter((item) => item.safety === 'safe')
          .reduce((sum, item) => sum + item.logical_bytes, 0);
        const protected_bytes = items
          .filter((item) => item.safety !== 'safe')
          .reduce((sum, item) => sum + item.logical_bytes, 0);
        const scanned_projects_with_items = new Set(items.map((item) => item.project_id)).size;
        const next: DiskReport = {
          ...prev,
          volume: res.volume_after ?? prev.volume,
          items,
          reclaimable_bytes,
          protected_bytes,
          scanned_projects_with_items,
        };
        onReport(next);
        return next;
      });
    } catch (e) {
      report(e);
    } finally {
      setExecuting(false);
    }
  }

  async function reveal(item: DiskItem) {
    setRevealingId(item.id);
    try {
      await call('reveal_disk_item', {
        projectPath: item.project_path,
        relativePath: item.relative_path,
      });
    } catch (e) {
      report(e);
    } finally {
      setRevealingId(null);
    }
  }

  const volume = data?.volume ?? volumeHint ?? null;
  const pct = volumePercent(volume);
  const alertLevel = diskAlertLevel(volume, data, prefs);
  const isLow = alertLevel === 'low' || alertLevel === 'critical';
  const deltaBytes =
    lastResult &&
    lastResult.available_before_bytes !== null &&
    lastResult.available_after_bytes !== null
      ? lastResult.available_after_bytes - lastResult.available_before_bytes
      : null;

  return (
    <section className="disk-browser" aria-label={t('存储空间')}>
      <div className="disk-summary">
        <div className="disk-volume-card">
          <div className="disk-volume-head">
            <HardDrive size={18} />
            <strong>{t('本机磁盘空间')}</strong>
            {isLow && (
              <span className="disk-badge warning">
                <TriangleAlert size={13} />
                {alertLevel === 'critical' ? t('空间告急') : t('空间偏紧')}
              </span>
            )}
            <small>
              {volume ? volume.mount_point : loading ? t('正在读取…') : t('读取不可用')}
            </small>
          </div>
          {volume ? (
            <>
              <div
                className="disk-meter"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span className={isLow ? 'is-low' : ''} style={{ width: `${pct}%` }} />
              </div>
              <div className="disk-volume-meta">
                <span>{t('可用 {{0}}', [formatBytes(volume.available_bytes)])}</span>
                <span>
                  {t('已用 {{0}} / {{1}}', [
                    formatBytes(volume.used_bytes),
                    formatBytes(volume.total_bytes),
                  ])}
                </span>
              </div>
            </>
          ) : (
            <p className="disk-muted">
              {loading ? t('正在读取系统磁盘余量…') : t('无法读取系统磁盘余量。')}
            </p>
          )}
        </div>

        <div className="disk-stat-card">
          <small>{t('预计可清理（逻辑体积）')}</small>
          <strong>{data ? formatBytes(data.reclaimable_bytes) : '—'}</strong>
          <span>
            {data
              ? t('{{0}} 个项目 · {{1}} 项保护中', [
                  data.scanned_projects_with_items,
                  counts.protected,
                ])
              : t('仅扫描已登记项目')}
          </span>
        </div>
      </div>

      {data && (data.incomplete || data.running_status_unavailable) && (
        <div className="disk-banner warning" role="status">
          <TriangleAlert size={15} />
          <span>
            {data.incomplete ? t('部分超大目录达到统计上限，显示为估算值。') : ''}
            {data.running_status_unavailable ? t('无法核验运行中服务状态，清理前会重新校验。') : ''}
          </span>
        </div>
      )}

      {lastResult && (
        <div className="disk-banner success disk-result-banner" role="status">
          <div className="disk-result-summary">
            <CheckCircle2 size={15} />
            <span>
              {t('已移入废纸篓 {{0}} 项（跳过 {{1}}，失败 {{2}}），逻辑体积 {{3}}。', [
                lastResult.trashed_count,
                lastResult.skipped_count,
                lastResult.failed_count,
                formatBytes(lastResult.logical_trashed_bytes),
              ])}
              {deltaBytes !== null && deltaBytes > 0
                ? ` ${t('实际可用变化 +{{0}}（清空废纸篓后释放）。', [formatBytes(deltaBytes)])}`
                : ` ${t('清空废纸篓后释放物理空间。')}`}
            </span>
            {lastResult.trashed_count > 0 && (
              <button
                className="button secondary small"
                onClick={() => void call('open_trash', {}).catch(report)}
              >
                <FolderSearch size={13} />
                {t('打开废纸篓')}
              </button>
            )}
            <button
              className="icon-button"
              aria-label={t('关闭提示')}
              onClick={() => setLastResult(null)}
            >
              <X size={14} />
            </button>
          </div>
          {lastResult.results.some((r) => r.status !== 'trashed') && (
            <details className="disk-result-details">
              <summary>
                {t('查看跳过或失败明细（{{0}}）', [
                  lastResult.results.filter((r) => r.status !== 'trashed').length,
                ])}
              </summary>
              <ul>
                {lastResult.results
                  .filter((r) => r.status !== 'trashed')
                  .map((entry) => (
                    <li key={entry.id}>
                      <strong>
                        {entry.project_name} / <code>{entry.relative_path}</code>
                      </strong>
                      <span>
                        {entry.status === 'skipped' ? t('已跳过') : t('失败')}
                        {entry.reason ? ` · ${entry.reason}` : ''}
                      </span>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <div className="disk-toolbar">
        <div className="search-field">
          <Search size={15} />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('搜索项目或临时目录')}
          />
          {query && (
            <button className="icon-button" aria-label={t('清空搜索')} onClick={() => setQuery('')}>
              <X size={14} />
            </button>
          )}
        </div>
        <label className="disk-tiny-toggle">
          <input
            type="checkbox"
            checked={hideTiny}
            onChange={(e) => setHideTiny(e.target.checked)}
          />
          <span>
            {tinyHiddenCount > 0
              ? t('隐藏小于 1 MB 项（{{0}}）', [tinyHiddenCount])
              : t('隐藏小于 1 MB 项')}
          </span>
        </label>
        {data && (
          <small>
            {t('上次扫描 {{0}}', [
              new Date(data.scanned_at * 1000).toLocaleTimeString(dateLocale(), {
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23',
              }),
            ])}
          </small>
        )}
        <button className="button secondary small" disabled={loading} onClick={() => void scan()}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          {loading ? t('扫描中…') : t('重新扫描')}
        </button>
      </div>

      <div className="disk-action-bar">
        <div className="task-filters" role="group" aria-label={t('筛选可清理项')}>
          {(Object.keys(diskFilters) as DiskFilter[]).map((key) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {diskFilterLabel(key, prefs.staleDays)}
              <span>{counts[key]}</span>
            </button>
          ))}
        </div>
        <div className="disk-bulk-actions">
          {counts.idle > 0 && (
            <button className="button secondary small" onClick={selectStale}>
              {t('勾选 {{0}} 天以上闲置', [prefs.staleDays])}
            </button>
          )}
          <button
            className="button primary small"
            disabled={!selectedList.length || previewing || loading}
            onClick={() => void openPreview()}
          >
            {previewing ? <LoaderCircle size={14} className="spin" /> : <Trash2 size={14} />}
            {previewing
              ? t('准备预览…')
              : selectedList.length
                ? t('移入废纸篓 ({{0}} · {{1}})', [selectedList.length, formatBytes(selectedBytes)])
                : t('移入废纸篓')}
          </button>
        </div>
      </div>

      <p className="disk-note">
        <ShieldCheck size={14} />
        {t(
          '默认只移入废纸篓，不会永久删除；自动跳过 .tmp/handoffs、.tmp/goals、.tmp/toolchain、Git 已追踪文件及运行中项目。实际释放以系统可用空间变化为准。',
        )}
      </p>

      <div className="disk-list">
        <div className="disk-head">
          <label className="disk-check">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={!visibleSafe.length}
              onChange={toggleAllVisible}
              aria-label={t('全选当前可清理项')}
            />
          </label>
          <span>{t('项目与目录（{{0}} 个项目）', [groups.length])}</span>
          <span>{t('分类 / 状态')}</span>
          <span>{t('最后修改')}</span>
          <span className="disk-align-right">{t('逻辑体积')}</span>
          <span />
        </div>
        <div className="disk-scroll">
          {error ? (
            <EmptyState
              icon={<TriangleAlert size={22} />}
              title={t('无法扫描磁盘空间')}
              description={error}
            >
              <button className="button secondary" onClick={() => void scan()}>
                {t('重试')}
              </button>
            </EmptyState>
          ) : loading && !data ? (
            <EmptyState
              icon={<HardDrive size={22} />}
              title={t('正在扫描已登记项目…')}
              description={t('只读检查 .tmp、.deriveddata 与 .next/cache，不跟随符号链接。')}
            />
          ) : !groups.length ? (
            <EmptyState
              icon={<HardDrive size={22} />}
              title={data?.items.length ? t('没有匹配的目录') : t('未发现可清理的临时目录')}
              description={
                data?.items.length
                  ? hideTiny && tinyHiddenCount > 0
                    ? t('当前仅隐藏了小于 1 MB 的零碎项，可取消勾选查看。')
                    : t('试试其他关键词或切换筛选标签。')
                  : t('已登记项目内暂未发现 .tmp、.deriveddata 或 .next/cache。')
              }
            />
          ) : (
            groups.map((group) => {
              const isOpen = expanded.has(group.project_id) || query.trim().length > 0;
              const safeCount = group.safe_items.length;
              const selectedInGroup = group.safe_items.filter((i) => selected.has(i.id)).length;
              const groupChecked = safeCount > 0 && selectedInGroup === safeCount;
              const groupSome = selectedInGroup > 0 && !groupChecked;
              return (
                <div key={group.project_id} className="disk-group">
                  <div className={`disk-row disk-group-row ${groupChecked ? 'is-selected' : ''}`}>
                    <label className="disk-check">
                      <input
                        type="checkbox"
                        checked={groupChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = groupSome;
                        }}
                        disabled={!safeCount}
                        onChange={() => toggleGroup(group)}
                        aria-label={t('选择项目 {{0}}', [group.project_name])}
                      />
                    </label>
                    <button
                      type="button"
                      className="disk-group-toggle"
                      onClick={() => toggleExpand(group.project_id)}
                      aria-expanded={isOpen}
                    >
                      {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      <span className="disk-group-name">{group.project_name}</span>
                      <span className="disk-group-count">
                        {t('{{0}} 项', [group.items.length])}
                      </span>
                      {selectedInGroup > 0 && (
                        <span className="disk-badge safe">
                          {t('已选 {{0}}', [selectedInGroup])}
                        </span>
                      )}
                    </button>
                    <div className="disk-item-meta">
                      <span>{safeCount ? t('可展开勾选') : t('全部受保护')}</span>
                    </div>
                    <div className="disk-item-age">
                      <span>{t('项目 {{0}}', [ageLabel(group.idle_days)])}</span>
                    </div>
                    <div className="disk-item-size">
                      <strong>{formatBytes(group.total_bytes)}</strong>
                      <small>{t('{{0}} 个文件', [group.file_count])}</small>
                    </div>
                    <div className="disk-item-actions">
                      <button
                        className="icon-button"
                        title={t('打开项目服务')}
                        aria-label={t('打开项目服务')}
                        onClick={() => openProject(group.project_id)}
                      >
                        <FolderSearch size={15} />
                      </button>
                    </div>
                  </div>
                  {isOpen &&
                    group.items.map((item) => {
                      const checked = selected.has(item.id);
                      const safe = item.safety === 'safe';
                      return (
                        <div
                          key={item.id}
                          className={`disk-row disk-child-row ${checked ? 'is-selected' : ''} ${safe ? '' : 'is-protected'}`}
                        >
                          <label className="disk-check">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!safe}
                              onChange={() => toggleOne(item)}
                              aria-label={t('选择 {{0}}', [
                                `${item.project_name}/${item.relative_path}`,
                              ])}
                            />
                          </label>
                          <div className="disk-item-main disk-child-main">
                            <code title={item.full_path}>
                              {item.relative_path}
                              {item.truncated ? ' +' : ''}
                            </code>
                          </div>
                          <div className="disk-item-meta">
                            <span>{categoryLabel(item.category)}</span>
                            <span className={`disk-badge ${safe ? 'safe' : 'protected'}`}>
                              {safetyLabel(item.safety)}
                            </span>
                          </div>
                          <div className="disk-item-age">
                            <span>{ageLabel(item.stale_days)}</span>
                          </div>
                          <div className="disk-item-size">
                            <strong>{formatBytes(item.logical_bytes)}</strong>
                            <small>{t('{{0}} 个文件', [item.file_count])}</small>
                          </div>
                          <div className="disk-item-actions">
                            <button
                              className="icon-button"
                              title={t('在 Finder 中显示')}
                              aria-label={t('在 Finder 中显示')}
                              disabled={revealingId === item.id}
                              onClick={() => void reveal(item)}
                            >
                              <FolderSearch size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              );
            })
          )}
        </div>
      </div>

      {preview && (
        <Modal
          title={t('确认移入废纸篓')}
          subtitle={t('不会永久删除，可在废纸篓中恢复')}
          className="disk-preview-modal"
          busy={executing}
          close={() => {
            if (!executing) setPreview(null);
          }}
        >
          <div className="modal-body disk-preview-body">
            <div className="disk-preview-summary">
              <span>{t('共 {{0}} 个目录', [preview.items.length])}</span>
              <strong>{formatBytes(preview.total_logical_bytes)}</strong>
            </div>
            <ul className="disk-preview-list">
              {preview.items.map((item) => (
                <li key={item.id}>
                  <span className="disk-preview-path">
                    <strong>{item.project_name}</strong>
                    <code title={item.full_path}>{item.relative_path}</code>
                  </span>
                  <span className="disk-preview-size">
                    <strong>{formatBytes(item.logical_bytes)}</strong>
                    <small>{t('{{0}} 个文件', [item.file_count])}</small>
                  </span>
                </li>
              ))}
            </ul>
            <p className="disk-preview-note">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>
                {t('执行时会再次校验路径、修改时间、Git 状态与运行中服务；变动项会自动跳过。')}
              </span>
            </p>
          </div>
          <div className="modal-actions">
            <button
              className="button secondary"
              disabled={executing}
              onClick={() => setPreview(null)}
            >
              {t('取消')}
            </button>
            <button
              className="button primary"
              disabled={executing}
              onClick={() => void confirmTrash()}
            >
              {executing ? <LoaderCircle size={14} className="spin" /> : <Trash2 size={14} />}
              {executing ? t('正在移入废纸篓…') : t('确认移入废纸篓')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
