import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  ChevronRight,
  Ellipsis,
  Globe,
  Radio,
  Power,
  LoaderCircle,
  Network,
  Play,
  Square,
  RefreshCw,
  RotateCw,
  Search,
  SquareTerminal,
  TriangleAlert,
  X,
} from 'lucide-react';
import { call, native } from './api';
import { useAppearance } from './Appearance';
import { useLanguage } from './Language';
import { dateLocale, t } from './i18n';
import {
  filterTrayGroups,
  reconcileTrayGroups,
  scopeTrayGroups,
  trayBrowserShortcut,
  trayCopyableEndpoint,
  trayPortList,
  trayEntryStatus,
  trayGroups,
  traySections,
  traySummary,
  type MainDestination,
  type TrayEntry,
  type TrayGroup,
  type TrayScope,
} from './TrayPresentation';
import { highlightTextParts, serviceStateLabel } from './ServicePresentation';
import { readStoredDiskPreferences } from './DiskPreferences';
import { formatBytes, type VolumeInfo } from './DiskUsagePresentation';
import { RunStateIcon } from './RunActivity';
import { useWindowVisible } from './WindowVisibility';
import type { BrowserAddress, BrowserShortcut, PortBinding, Project, ServiceView } from './types';
import './tray.css';

type Snapshot = { portsAvailable: boolean; shortcuts: BrowserShortcut[]; time: Date };
const scopes: { id: TrayScope; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'running', label: '运行中' },
  { id: 'attention', label: '异常' },
  { id: 'external', label: '外部' },
  { id: 'favorites', label: '已收藏' },
];
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function TrayPanel() {
  useLanguage();
  const visible = useWindowVisible();
  const header = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const more = useRef<HTMLDetailsElement>(null);
  const otherSection = useRef<HTMLElement>(null);
  const beforeSearch = useRef<{ scope: TrayScope; top: number } | null>(null);
  const heightLocked = useRef(false);
  const requestedHeight = useRef(0);
  const [session, setSession] = useState<TrayGroup[] | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [dataReady, setDataReady] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<TrayScope>('all');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showOther, setShowOther] = useState(false);
  const [scrollHints, setScrollHints] = useState({ above: false, below: false });
  const [error, setError] = useState('');
  const [portError, setPortError] = useState('');
  const [actionError, setActionError] = useState('');
  const [diskVolume, setDiskVolume] = useState<VolumeInfo | null>(null);
  const [diskLowGb, setDiskLowGb] = useState(() => readStoredDiskPreferences().lowSpaceGb);
  useEffect(() => {
    if (!native || !visible) return;
    let cancelled = false;
    setDiskLowGb(readStoredDiskPreferences().lowSpaceGb);
    void call<VolumeInfo | null>('check_disk_volume', {})
      .then((info) => {
        if (!cancelled) setDiskVolume(info);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible]);
  const diskLow =
    diskVolume !== null && diskVolume.available_bytes < diskLowGb * 1024 * 1024 * 1024;
  const [copiedKey, setCopiedKey] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState('');
  const actionPending = useRef(false);
  const report = useCallback((error: unknown) => setActionError(message(error)), []);
  useAppearance(report);
  const clearSearch = useCallback(() => {
    setQuery('');
    if (beforeSearch.current) setScope(beforeSearch.current.scope);
    search.current?.focus({ preventScroll: true });
  }, []);
  const changeQuery = (value: string) => {
    if (!value.trim() && query.trim()) {
      clearSearch();
      return;
    }
    if (value.trim() && !query.trim()) {
      beforeSearch.current = { scope, top: scroll.current?.scrollTop ?? 0 };
      setScope('all');
    }
    setQuery(value);
  };
  const changeScope = (id: TrayScope) => {
    if (scope !== id) beforeSearch.current = null;
    setScope(id);
  };

  const updateScrollHints = useCallback(() => {
    const element = scroll.current;
    if (!element) return;
    const above = element.scrollTop > 1;
    const below = element.scrollHeight - element.clientHeight - element.scrollTop > 1;
    setScrollHints((previous) =>
      previous.above === above && previous.below === below ? previous : { above, below },
    );
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('tray-document');
    return () => document.documentElement.classList.remove('tray-document');
  }, []);
  useLayoutEffect(() => {
    if (visible) {
      search.current?.focus({ preventScroll: true });
      return;
    }
    // Clear the previous session before the next visible frame can lock its height.
    heightLocked.current = false;
    requestedHeight.current = 0;
    setDataReady(false);
    setError('');
    setActionError('');
    setSession(null);
    setSnapshot(null);
    beforeSearch.current = null;
    setQuery('');
    setScope('all');
    setCollapsed(new Set());
    setShowOther(false);
    setCopiedKey('');
    setPortError('');
    if (more.current) more.current.open = false;
  }, [visible]);
  useLayoutEffect(() => {
    if (!scroll.current) return;
    scroll.current.scrollTop = query.trim() ? 0 : (beforeSearch.current?.top ?? 0);
    if (!query.trim()) beforeSearch.current = null;
    updateScrollHints();
  }, [visible, query, scope, updateScrollHints]);
  useLayoutEffect(() => {
    // Reveal the newly expanded rows, keeping their disclosure visible for collapse.
    if (showOther) otherSection.current?.scrollIntoView({ block: 'start' });
  }, [showOther]);
  useEffect(() => {
    if (!visible || !native) return;
    const closeMore = (event: Event) => {
      if (more.current && !more.current.contains(event.target as Node)) more.current.open = false;
    };
    const keyboard = (event: KeyboardEvent) => {
      const input = search.current;
      // WebKit can end composition before delivering the IME's final keydown.
      if (!input || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
      const key = event.key;
      if (event.repeat && (key === 'Enter' || key === 'Escape')) {
        event.preventDefault();
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      const typing = document.activeElement === input;
      if (key === 'Escape') {
        event.preventDefault();
        if (more.current?.open) {
          more.current.open = false;
          more.current.querySelector('summary')?.focus();
        } else if (input.value) {
          clearSearch();
        } else void call('hide_tray').catch(report);
        return;
      }
      if (command && key.toLowerCase() === 'f') {
        event.preventDefault();
        input.focus();
        input.select();
        return;
      }
      if (more.current?.open) return;
      if (!typing && !command && !event.altKey && key.length === 1 && key !== ' ') {
        // Redirect native text input, including the first character, to search.
        input.focus();
        return;
      }
      const row = document.activeElement?.closest<HTMLElement>('.tray-service');
      if (row && key === 'Backspace' && !command && !event.altKey && input.value) {
        input.focus({ preventScroll: true });
        return;
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        const rows = [
          ...(content.current?.querySelectorAll<HTMLButtonElement>(
            '.tray-service:not([inert] *) .tray-service-name:not(:disabled)',
          ) || []),
        ];
        if (!rows.length) return;
        event.preventDefault();
        const index = rows.findIndex((button) => row?.contains(button));
        const next =
          key === 'ArrowDown' ? (index + 1) % rows.length : (index < 0 ? rows.length : index) - 1;
        const button = rows[next < 0 ? rows.length - 1 : next];
        button.focus({ preventScroll: true });
        button.scrollIntoView({ block: 'nearest' });
        return;
      }
      const selected =
        row ??
        (typing && input.value.trim()
          ? content.current?.querySelector<HTMLElement>('.tray-match')
          : null);
      if (!selected) return;
      if (key === 'Enter' && (typing || command)) {
        event.preventDefault();
        selected
          .querySelector<HTMLButtonElement>(
            command ? '.tray-start, .tray-restart' : '.tray-service-name',
          )
          ?.click();
      } else if (
        command &&
        key.toLowerCase() === 'c' &&
        !(typing && input.selectionStart !== input.selectionEnd) &&
        !window.getSelection()?.toString()
      ) {
        const port = selected.querySelector<HTMLButtonElement>('.tray-port:not(:disabled)');
        if (port) {
          event.preventDefault();
          port.click();
        }
      }
    };
    document.addEventListener('pointerdown', closeMore);
    document.addEventListener('focusin', closeMore);
    window.addEventListener('keydown', keyboard);
    return () => {
      window.removeEventListener('keydown', keyboard);
      document.removeEventListener('pointerdown', closeMore);
      document.removeEventListener('focusin', closeMore);
    };
  }, [visible, report, clearSearch]);

  useEffect(() => {
    if (!visible || !native) return;
    let cancelled = false;
    let inFlight = false;
    setDataReady(false);
    setError('');
    setActionError('');
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      setRefreshing(true);
      try {
        const [projects, services, ports, shortcuts] = await Promise.all([
          call<Project[]>('list_projects'),
          call<ServiceView[]>('list_services'),
          call<PortBinding[]>('list_ports').then(
            (value) => ({ value, error: '' }),
            (error: unknown) => ({ value: [] as PortBinding[], error: message(error) }),
          ),
          call<BrowserShortcut[]>('tray_browser_shortcuts').catch(() => [] as BrowserShortcut[]),
        ]);
        if (!cancelled) {
          const current = trayGroups(projects, services, ports.value);
          setSession((previous) => reconcileTrayGroups(previous, current));
          setSnapshot({ portsAvailable: !ports.error, shortcuts, time: new Date() });
          setPortError(ports.error);
          setError('');
          setDataReady(true);
        }
      } catch (error) {
        if (!cancelled) {
          setDataReady(false);
          setError(message(error));
        }
      } finally {
        inFlight = false;
        if (!cancelled) setRefreshing(false);
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [visible, reload]);

  // Keep the last native frame while loading. Only measure a result or an error.
  const canMeasure = dataReady || !!error;
  useLayoutEffect(() => {
    if (!visible || !native || !canMeasure || !content.current || !footer.current) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        updateScrollHints();
        if (heightLocked.current) return;
        const height = Math.ceil(
          (header.current?.getBoundingClientRect().height || 0) +
            (content.current?.getBoundingClientRect().height || 0) +
            (footer.current?.getBoundingClientRect().height || 0),
        );
        if (!height) return;
        if (height !== requestedHeight.current) {
          requestedHeight.current = height;
          void call('resize_tray', { height }).catch(report);
        }
        if (dataReady) heightLocked.current = true;
      });
    };
    const observer = new ResizeObserver(measure);
    [header.current, content.current, footer.current, scroll.current].forEach(
      (element) => element && observer.observe(element),
    );
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [visible, dataReady, canMeasure, report, updateScrollHints]);

  async function navigate(destination?: MainDestination) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy('navigate');
    try {
      await call('open_main_window', { destination: destination || null });
    } catch (error) {
      report(error);
    } finally {
      actionPending.current = false;
      setBusy('');
    }
  }
  async function openBrowser(entry: TrayEntry, address: BrowserAddress) {
    if (actionPending.current || !dataReady || !snapshot?.portsAvailable || entry.unavailable)
      return;
    actionPending.current = true;
    setBusy('browser:' + entry.key);
    setActionError('');
    try {
      // No discovery or HTTP probe here. Core independently rechecks this receipt.
      await call('open_service_browser', { target: entry.target, address });
    } catch (error) {
      report(error);
    } finally {
      actionPending.current = false;
      setBusy('');
    }
  }
  async function stop(entry: TrayEntry) {
    if (
      actionPending.current ||
      !dataReady ||
      entry.unavailable ||
      entry.destination.kind !== 'managed' ||
      !entry.runId ||
      !['STARTING', 'RUNNING', 'READY'].includes(entry.state || '')
    )
      return;
    actionPending.current = true;
    setBusy('stop:' + entry.key);
    setActionError('');
    try {
      await call('stop_service', { id: entry.destination.id, runId: entry.runId });
      setReload((value) => value + 1);
    } catch (error) {
      report(error);
    } finally {
      actionPending.current = false;
      setBusy('');
    }
  }
  async function copyPort(entryKey: string, endpoint: string) {
    try {
      if (!navigator.clipboard) throw new Error(t('无法访问剪贴板，请手动选择文字复制。'));
      await navigator.clipboard.writeText(endpoint);
      setCopiedKey(entryKey);
      setTimeout(() => {
        setCopiedKey((current) => (current === entryKey ? '' : current));
      }, 1500);
    } catch (error) {
      report(error);
    }
  }
  const allGroups = session || [];
  const searching = !!query.trim();
  const keywords = searching ? query.trim().split(/\s+/) : [];
  const matches = filterTrayGroups(allGroups, query);
  const summary = traySummary(matches);
  const groups = scopeTrayGroups(matches, scope);
  const results = searching
    ? groups.flatMap((group) => group.entries).filter((entry) => !entry.unavailable)
    : [];
  const firstMatch = results[0]?.key;
  const { primary, favorites, other } =
    !searching && scope === 'all'
      ? traySections(groups)
      : { primary: groups, favorites: [], other: [] };
  const onlyOther = !primary.length && !favorites.length;
  function toggleGroup(id: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const disabled = !!busy || !dataReady || !visible;
  const retry = () => setReload((value) => value + 1);

  return (
    <main className="tray-panel" data-visible={visible} aria-label={t('DevNook 快捷面板')}>
      <header className="tray-header" ref={header}>
        {diskLow && diskVolume && (
          <button
            type="button"
            className="tray-disk-banner"
            onClick={() => void navigate({ kind: 'disk' })}
          >
            <TriangleAlert size={13} aria-hidden="true" />
            <span>{t('磁盘偏紧：可用 {{0}}', [formatBytes(diskVolume.available_bytes)])}</span>
            <strong>{t('前往清理')}</strong>
          </button>
        )}
        <div className="tray-brand">
          <img src="/devnook.svg" width={18} height={18} alt="" draggable={false} />
          <strong>DevNook</strong>
          <span className="tray-time">
            {snapshot &&
              !error &&
              t('更新于 {{0}}', [
                snapshot.time.toLocaleTimeString(dateLocale(), {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                }),
              ])}
          </span>
          <button
            type="button"
            className="tray-icon"
            disabled={!native || refreshing || !!busy}
            onClick={retry}
            aria-label={t('刷新')}
            title={
              snapshot
                ? t('更新于 {{0}}', [
                    snapshot.time.toLocaleTimeString(dateLocale(), {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    }),
                  ])
                : t('刷新')
            }
          >
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
          </button>
        </div>
        <div className="tray-search">
          <Search size={15} aria-hidden="true" />
          <input
            ref={search}
            value={query}
            onChange={(event) => changeQuery(event.target.value)}
            placeholder={t('搜索项目、服务或端口')}
            aria-label={t('搜索项目、服务或端口')}
            spellCheck={false}
          />
          {searching && dataReady && (
            <span className="tray-result-count" role="status">
              {t('匹配 {{0}} 项', [results.length])}
            </span>
          )}
          {query ? (
            <button className="tray-icon" aria-label={t('清除搜索')} onClick={clearSearch}>
              <X size={12} />
            </button>
          ) : (
            <kbd>⌘F</kbd>
          )}
        </div>
        <div className="tray-filters" role="group" aria-label={t('筛选服务')}>
          {scopes.map(({ id, label }) => {
            const count =
              id === 'all' || id === 'favorites' || !dataReady
                ? null
                : id === 'external' && !snapshot?.portsAvailable
                  ? '—'
                  : summary[id];
            return (
              <button
                type="button"
                key={id}
                data-scope={id}
                aria-pressed={scope === id}
                onClick={() => changeScope(id)}
              >
                <span>{t(label)}</span>
                {count != null && (
                  <span className="tray-count" data-positive={Number(count) > 0}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>
      <div
        className="tray-scroll-region"
        data-scroll-top={scrollHints.above || undefined}
        data-scroll-bottom={scrollHints.below || undefined}
      >
        <div className="tray-content" ref={scroll} onScroll={updateScrollHints}>
          <div className="tray-list" ref={content}>
            {!native ? (
              <p className="tray-empty">
                {t('请在 DevNook 桌面应用中使用本地功能；浏览器仅提供界面预览。')}
              </p>
            ) : error ? (
              <div className="tray-empty" role="alert">
                <strong>
                  {t(error.includes('协议版本不一致') ? '本地引擎版本不兼容' : '本地引擎不可用')}
                </strong>
                <span title={t(error)}>{t(error)}</span>
                <button className="tray-inline-button" onClick={retry}>
                  {t('重新连接')}
                </button>
              </div>
            ) : !snapshot ? (
              <div className="tray-loading" role="status">
                <LoaderCircle size={13} className="spin" />
                {t('正在读取服务…')}
              </div>
            ) : (
              <>
                {primary.map((group) => renderGroup(group))}
                {favorites.length > 0 && (
                  <section className="tray-favorite-list">
                    <h2>{t('收藏项目')}</h2>
                    {favorites.map((group) => renderGroup(group, 'favorite:' + group.id))}
                  </section>
                )}
                {onlyOther && other.map((group) => renderGroup(group))}
                {!onlyOther && other.length > 0 && (
                  <section className="tray-other" ref={otherSection}>
                    <button
                      className="tray-disclosure"
                      aria-expanded={showOther}
                      onClick={() => setShowOther(!showOther)}
                    >
                      <ChevronRight size={13} />
                      <span>{t('其他已配置服务')}</span>
                      <small>
                        {other.reduce((total, group) => total + group.entries.length, 0)}
                      </small>
                    </button>
                    {showOther && (
                      <div className="tray-other-list">
                        {other.map((group) => renderGroup(group, 'other:' + group.id))}
                      </div>
                    )}
                  </section>
                )}
                {!groups.length && (
                  <div className="tray-empty" role="status">
                    {scope === 'external' && !snapshot.portsAvailable
                      ? t('端口状态未知，暂无法列出外部服务')
                      : searching || scope !== 'all'
                        ? t('没有匹配的服务')
                        : t('暂无快捷服务')}
                    {searching && !matches.length ? (
                      <button className="tray-inline-button" onClick={clearSearch}>
                        {t('清除搜索')}
                      </button>
                    ) : (
                      scope !== 'all' && (
                        <button
                          className="tray-inline-button"
                          onClick={() => {
                            changeScope('all');
                            search.current?.focus();
                          }}
                        >
                          {searching ? t('在全部服务中搜索') : t('查看全部服务')}
                        </button>
                      )
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <footer className="tray-footer" ref={footer}>
        {(actionError || portError) && (
          <div className="tray-footer-alert" role="alert" title={t(actionError || portError)}>
            <CircleAlert size={12} aria-hidden="true" />
            <span>{actionError ? t(actionError) : t('监听状态不可用')}</span>
          </div>
        )}
        <div className="tray-footer-nav">
          <button
            className="tray-menu-item"
            disabled={!native || !!busy}
            onClick={() => void navigate({ kind: 'services' })}
          >
            <span className="tray-menu-label">
              <SquareTerminal size={13} aria-hidden="true" />
              {t('打开 DevNook')}
            </span>
          </button>
          <button
            className="tray-menu-item"
            disabled={!native || !!busy}
            onClick={() => void navigate({ kind: 'ports' })}
          >
            <span className="tray-menu-label">
              <Network size={13} aria-hidden="true" />
              {t('端口管理')}
            </span>
          </button>
          <details className="tray-more" ref={more}>
            <summary className="tray-icon" aria-label={t('更多操作')} title={t('更多操作')}>
              <Ellipsis size={17} />
            </summary>
            <div className="tray-popover">
              <div>
                {t('查看详情')}
                <kbd>↵</kbd>
              </div>
              <div>
                {t('启动或重启…')}
                <kbd>⌘ ↵</kbd>
              </div>
              <div>
                {t('复制监听地址')}
                <kbd>⌘ C</kbd>
              </div>
              <button
                className="tray-menu-item tray-quit-item"
                disabled={!native || !!busy}
                title={t('退出应用后，已运行的服务将继续运行。')}
                onClick={() => void call('quit_desktop').catch(report)}
              >
                <span className="tray-menu-label">
                  <Power size={13} />
                  {t('退出 DevNook')}
                </span>
                <kbd>⌘Q</kbd>
              </button>
            </div>
          </details>
        </div>
      </footer>
    </main>
  );

  function renderGroup(group: TrayGroup, groupKey = group.id) {
    if (!snapshot) return null;
    const compact = group.compact && (!searching || allGroups.length === 1);
    const folded = !searching && collapsed.has(groupKey);
    const totals = folded ? traySummary([group]) : null;
    return (
      <section
        className={`tray-group ${compact ? 'tray-compact-group' : ''}`}
        key={group.id}
        aria-label={group.name}
      >
        {searching && !compact ? (
          <h2 className="tray-result-project" title={group.name}>
            <TrayName name={group.name} keywords={keywords} />
          </h2>
        ) : (
          !compact && (
            <h2>
              <button
                className="tray-disclosure"
                title={group.name}
                aria-expanded={!folded}
                onClick={() => toggleGroup(groupKey)}
              >
                <ChevronRight size={13} />
                <TrayName name={group.name} />
                {totals && (
                  <small>
                    {totals.attention
                      ? t('{{0}} 需关注', [totals.attention])
                      : totals.running
                        ? t('{{0}} 运行中', [totals.running])
                        : totals.external
                          ? t('{{0}} 外部', [totals.external])
                          : group.entries.length}
                  </small>
                )}
              </button>
            </h2>
          )
        )}
        <div className="tray-rows" inert={folded}>
          <div>
            {group.entries.map((entry, index) => {
              const unavailable = !!entry.unavailable;
              const canRestart =
                !unavailable && !entry.external && ['RUNNING', 'READY'].includes(entry.state || '');
              const canStart =
                !unavailable &&
                !entry.external &&
                (!entry.state || ['STOPPED', 'BLOCKED', 'CRASHED'].includes(entry.state));
              const canStop =
                !unavailable &&
                !entry.external &&
                !!entry.runId &&
                ['STARTING', 'RUNNING', 'READY'].includes(entry.state || '');
              const state =
                !snapshot.portsAvailable && entry.external
                  ? 'unknown'
                  : unavailable
                    ? 'unavailable'
                    : entry.external
                      ? 'external'
                      : (entry.state || 'STOPPED').toLowerCase();
              const portList = trayPortList(entry);
              const ports = portList.join(' · ');
              const copied = copiedKey === entry.key;
              const name = compact && index === 0 ? group.name : entry.name;
              const qualifier = compact && entry.name !== name && !entry.nameKey ? entry.name : '';
              const label = [group.name, entry.name, ports].filter(Boolean).join(' · ');
              const fullStatus =
                !snapshot.portsAvailable && entry.external
                  ? t('端口状态未知')
                  : unavailable
                    ? t('已不可用')
                    : entry.external
                      ? t('外部启动 · 检测到监听')
                      : serviceStateLabel(entry.state);
              const browser = snapshot.portsAvailable
                ? trayBrowserShortcut(entry, snapshot.shortcuts)
                : undefined;
              const copyable = snapshot.portsAvailable
                ? trayCopyableEndpoint(entry, browser)
                : null;
              const status =
                !snapshot.portsAvailable && entry.external
                  ? t('待核验')
                  : entry.external && compact && !unavailable
                    ? t('外部')
                    : trayEntryStatus(entry);
              return (
                <div
                  data-state={state}
                  className={`tray-service ${entry.key === firstMatch ? 'tray-match' : ''}`}
                  key={entry.key}
                  data-entry-key={entry.key}
                >
                  <button
                    className="tray-service-name"
                    disabled={disabled || unavailable}
                    onClick={() => {
                      if (!disabled && !unavailable) void navigate(entry.destination);
                    }}
                    aria-label={t('查看 {{0}} 的详情与启停操作', [label]) + ' · ' + fullStatus}
                    title={[label, fullStatus, !snapshot.portsAvailable && t('端口状态未知')]
                      .filter(Boolean)
                      .join(' · ')}
                  >
                    <span className="tray-indicator" key={state} aria-hidden="true">
                      {state === 'external' ? (
                        <Radio size={13} />
                      ) : (
                        <RunStateIcon
                          state={state === 'unknown' || unavailable ? 'UNKNOWN' : entry.state}
                        />
                      )}
                    </span>
                    <TrayName name={name} keywords={keywords} />
                    {qualifier && (
                      <span className="tray-qualifier">
                        <TrayName name={qualifier} tail={3} keywords={keywords} />
                      </span>
                    )}
                    {status && state !== 'ready' && <span className="tray-state">{status}</span>}
                  </button>
                  {ports && (
                    <button
                      type="button"
                      className={`tray-port ${copied ? 'copied' : ''}`}
                      data-matched={!!entry.matchedPort || undefined}
                      disabled={disabled || !copyable || unavailable}
                      title={
                        copied ? t('地址已复制') : copyable ? t('复制 {{0}}', [copyable]) : ports
                      }
                      aria-label={copyable ? t('复制 {{0}}', [copyable]) : ports}
                      onClick={() => {
                        if (copyable) void copyPort(entry.key, copyable);
                      }}
                    >
                      <span>
                        {entry.matchedPort ?? portList[0]}
                        {portList.length > 1 ? ' +' + (portList.length - 1) : ''}
                      </span>
                      {copied && <Check size={13} aria-label={t('地址已复制')} />}
                    </button>
                  )}
                  <div className="tray-service-actions">
                    {browser && (
                      <button
                        className="tray-icon tray-browser"
                        disabled={disabled}
                        title={t('打开浏览器')}
                        aria-label={t('打开 {{0}} 的浏览器入口', [label])}
                        onClick={() => void openBrowser(entry, browser)}
                      >
                        {busy === 'browser:' + entry.key ? (
                          <LoaderCircle size={13} className="spin" />
                        ) : (
                          <Globe size={13} />
                        )}
                      </button>
                    )}
                    {(canStart || canRestart) && entry.destination.kind === 'managed' && (
                      <button
                        className={`tray-icon ${canRestart ? 'tray-restart' : 'tray-start'}`}
                        disabled={disabled}
                        title={t(canRestart ? '重启…' : '启动…') + '  ⌘↵'}
                        aria-label={t(canRestart ? '确认重启 {{0}}' : '确认启动 {{0}}', [label])}
                        onClick={() =>
                          entry.destination.kind === 'managed' &&
                          void navigate({
                            ...entry.destination,
                            action: canRestart ? 'restart' : 'start',
                          })
                        }
                      >
                        {canRestart ? <RotateCw size={13} /> : <Play size={13} />}
                      </button>
                    )}
                    {canStop && (
                      <button
                        className="tray-icon tray-stop"
                        disabled={disabled}
                        title={t('正常停止')}
                        aria-label={t('正常停止 {{0}}', [label])}
                        onClick={() => void stop(entry)}
                      >
                        {busy === 'stop:' + entry.key ? (
                          <LoaderCircle size={13} className="spin" />
                        ) : (
                          <Square size={10} fill="currentColor" strokeWidth={0} />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  }
}

function TrayName({
  name,
  tail = 6,
  keywords = [],
}: {
  name: string;
  tail?: number;
  keywords?: string[];
}) {
  if (keywords.length) {
    let parts = [{ text: name, match: false }];
    for (const word of keywords) {
      parts = parts.flatMap((part) => (part.match ? [part] : highlightTextParts(part.text, word)));
    }
    if (parts.some((part) => part.match)) {
      return (
        <span className="tray-name-text tray-highlight">
          {parts.map((part, index) =>
            part.match ? (
              <mark key={index}>{part.text}</mark>
            ) : (
              <span key={index}>{part.text}</span>
            ),
          )}
        </span>
      );
    }
  }
  const characters = Array.from(name);
  if (characters.length <= tail * 3) return <span className="tray-name-text">{name}</span>;
  return (
    <span className="tray-name-text tray-long-name">
      <span>{characters.slice(0, -tail).join('')}</span>
      <span>{characters.slice(-tail).join('')}</span>
    </span>
  );
}
