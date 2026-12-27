import { ProjectServices, useProjectDrafts } from './ProjectServices';
import { BackgroundTasks } from './BackgroundTasks';
import { DiskUsage } from './DiskUsage';
import { DiskAlertSettings } from './DiskAlertSettings';
import { useDiskPreferences, type DiskPreferencesController } from './DiskPreferences';
import {
  diskAlertLevel,
  formatBytes,
  type DiskReport,
  type VolumeInfo,
} from './DiskUsagePresentation';
import { snapshotHealth, snapshotRefresh } from './SnapshotRefresh';
import { t, dateLocale } from './i18n';
import {
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type SetStateAction,
} from 'react';
import {
  Activity,
  CalendarClock,
  HardDrive,
  ArrowLeft,
  ChevronRight,
  CircleHelp,
  Code2,
  Copy,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderSearch,
  GitBranch,
  Grid2X2,
  Workflow,
  Info,
  LayoutDashboard,
  LayoutList,
  Palette,
  LoaderCircle,
  Monitor,
  MoreHorizontal,
  Network,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  SquareTerminal,
  Star,
  Table2,
  Trash2,
  Unplug,
  Layers3,
  X,
} from 'lucide-react';
import { call, native } from './api';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useWindowVisible } from './WindowVisibility';
import type { MainNavigation } from './TrayPresentation';
import { LanguageSettings, useLanguage } from './Language';
import { AppearanceSettings, AppearanceToggle, useAppearance, type Appearance } from './Appearance';
import Overview from './Overview';
import Launcher from './Launcher';
import { ShortcutSettings, useGlobalShortcut } from './GlobalShortcut';
import SessionRestore, { useSessions, SessionButton } from './SessionRestore';
import DependencyGraph from './DependencyGraph';
import './launch-tools.css';
import type { QuickTarget } from './QuickLaunch';
import {
  AtmosphereSettings,
  Scenery,
  useReducedMotion,
  type AtmospherePreference,
} from './Atmosphere';
import { useAtmosphere, useShortcutGroups } from './WorkbenchPreferences';
import { currentGroup } from './WorkbenchModel';
import './workbench.css';
import ServicesPage from './ServicesPage';
import Activities, { usePlanActivity } from './Activities';
import './interaction.css';
import { openPage as openShortcutPage, ProjectPagesEditor, ProjectPagesMenu } from './ProjectPages';
import WorkspacesPage from './WorkspacesPage';
import AdvancedIntegrations from './AgentsPage';
import Select from './Select';
import {
  filterPortBindings,
  listenerAddress,
  portRows,
  projectPortPid,
  runtimeOptions,
  type PortFilters,
} from './PortPresentation';
import {
  formatCpuTime,
  formatMemoryBytes,
  serviceIsActive,
  projectServicePorts,
  reconcileRunNotice,
  type RunNotice,
} from './ServicePresentation';
import { observeExternalStop } from './ServicePorts';
import ProcessCommand from './ProcessCommand';
import CategoryPicker from './CategoryPicker';
import { ProjectBatchBar, ProjectCheckbox } from './ProjectSelection';
import {
  projectOrder,
  usageSnapshot,
  useProjectPresentation,
  type ProjectSort,
} from './ProjectPresentation';
import ScanModal from './ScanModal';
import OpenWith, { AppSelect, TerminalSelect, appName } from './OpenWith';
import { open as chooseApplication } from '@tauri-apps/plugin-dialog';
import { CopyButton, EmptyState, Modal, ProjectGlyph, ProjectWelcome, Tags } from './components';
import { changedLinks, linkFields, linkSuggestions } from './ProjectLinks';
import { projectColor } from './ColorLabels';
import {
  defaults,
  typeNames,
  type DetectedProjectLinks,
  type DevelopmentApp,
  type DevelopmentApps,
  type PortBinding,
  type ProcessDetail,
  type Project,
  type ProjectLinkKind,
  type ServiceDefinition,
  type ServiceRun,
  type ServiceView,
  type Settings,
  type StopPreview,
} from './types';

type Page =
  | 'overview'
  | 'all'
  | 'favorites'
  | 'ports'
  | 'tasks'
  | 'disk'
  | 'services'
  | 'integrations'
  | 'settings';
type PortStatus = 'ALL' | 'LISTENING' | 'NO_LISTENER';
type PortSearchOptions = PortFilters & {
  scope: 'ALL' | 'MANAGED' | 'PROJECT' | 'SYSTEM';
  more: boolean;
};
const pageNames: Record<Page, string> = {
  overview: '工作台',
  all: '全部项目',
  favorites: '已收藏',
  ports: '端口管理',
  tasks: '后台任务',
  disk: '存储空间',
  services: '服务管理',
  integrations: 'AI 集成',
  settings: '设置',
};
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const pathShort = (path: string) => path.replace(/^\/Users\/[^/]+/, '~');
const time = (value: number) =>
  new Date(value * 1000).toLocaleString(dateLocale(), { hour12: false });

export default function App() {
  const { language } = useLanguage();
  const windowVisible = useWindowVisible();
  const [mainNavigation, setMainNavigation] = useState<MainNavigation | null>(null);
  const [page, setPage] = useState<Page>('overview');
  const [projects, replaceProjects] = useState<Project[]>([]);
  const [usage, setUsage] = useState(() => usageSnapshot([]));
  const projectRead = useRef(0);
  const orderPending = useRef(false);
  const setProjects = useCallback((update: SetStateAction<Project[]>) => {
    projectRead.current++;
    replaceProjects(update);
  }, []);
  const [importedIds, setImportedIds] = useState<string[] | null>(null);
  const projectResults = useRef<HTMLDivElement>(null);
  const [projectPort, setProjectPort] = useState<{
    page: 'all' | 'favorites';
    scrollTop: number;
    filters: PortSearchOptions;
  } | null>(null);
  useLayoutEffect(() => {
    if (projectPort && page === projectPort.page && projectResults.current) {
      projectResults.current.scrollTop = projectPort.scrollTop;
      projectResults.current.focus({ preventScroll: true });
      setProjectPort(null);
    }
  }, [page, projectPort]);
  const [portReturn, setPortReturn] = useState<{
    serviceId: string;
    filters: PortSearchOptions;
  } | null>(null);
  const [currentServices, setCurrentServices] = useState<ServiceView[] | null>(null);
  const pageServices = useMemo(
    () => currentServices?.map((s) => s.definition) ?? [],
    [currentServices],
  );
  const savedByProject = useMemo(() => {
    const grouped = new Map<string, ServiceView[]>();
    for (const item of currentServices ?? []) {
      const id = item.definition.project_id;
      const group = grouped.get(id) ?? [];
      group.push(item);
      grouped.set(id, group);
    }
    return grouped;
  }, [currentServices]);
  const [quickTarget, setQuickTarget] = useState<QuickTarget | null>(null);
  const [tool, setTool] = useState<'launcher' | 'graph' | 'restore' | { planId: string } | null>(
    null,
  );
  const [quickSequence, setQuickSequence] = useState(0);
  const shortcutGroups = useShortcutGroups();
  const [sceneOpen, setSceneOpen] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (quickTarget) setQuickTarget(null);
  }, [quickTarget]);
  function storeProject(project: Project) {
    setProjects((current) =>
      current.some((item) => item.id === project.id)
        ? current.map((item) => (item.id === project.id ? project : item))
        : [...current, project],
    );
  }
  const [ports, setPorts] = useState<PortBinding[]>([]);
  const [serviceSummary, setServiceSummary] = useState<{
    running: number;
    attention: number;
  } | null>(null);
  const [settings, setSettings] = useState<Settings>(defaults);
  const [appCatalog, setAppCatalog] = useState<DevelopmentApps | null>(null);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState('');
  const appRequest = useRef(0);
  const [coreReady, setCoreReady] = useState(false);
  const [connectingCore, setConnectingCore] = useState(native);
  const [connectionError, setConnectionError] = useState('');
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [error, setError] = useState('');
  const [portError, setPortError] = useState('');
  const [notices, setNotices] = useState<RunNotice[]>([]);
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);
  const [toast, setToast] = useState('');
  const [query, setQuery] = useState('');
  const [searchCollapsedCategories, setSearchCollapsedCategories] = useState<string[]>([]);
  const [filter, setFilter] = useState('ALL');
  const [category, setCategory] = useState<string | null>(null);
  const [portStatus, setPortStatus] = useState<PortStatus>('ALL');
  const [servicesView, setServicesView] = useState<'services' | 'plans'>('services');
  const [serviceProjectId, setServiceProjectId] = useState('');
  const pageRef = useRef<HTMLElement>(null);
  const route =
    page === 'services' ? [page, servicesView, serviceProjectId, quickSequence].join('/') : page;
  const previousRoute = useRef(route);
  useLayoutEffect(() => {
    const changed = previousRoute.current !== route;
    previousRoute.current = route;
    if (!changed) return;
    if (pageRef.current) pageRef.current.scrollTop = 0;
    if (reduced || !windowVisible) return;
    // Fade only on navigation, without remounting forms or restarting snapshot reads.
    const animation = pageRef.current?.animate([{ opacity: 0.62 }, { opacity: 1 }], {
      duration: 150,
      easing: 'ease-out',
    });
    return () => animation?.cancel();
  }, [route, reduced, windowVisible]);
  const {
    presentation,
    setPresentation,
    storageError: presentationStorageError,
  } = useProjectPresentation();
  const { view, groupBy, sort, collapsedCategories } = presentation;
  const [scanOpen, setScanOpen] = useState(false);
  const [editor, setEditor] = useState<{ project: Project; focusLinks?: boolean } | null>(null);
  const editing = editor?.project;
  const [batchMode, setBatchMode] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [portFocus, setPortFocus] = useState<number | null>(null);
  const [removing, setRemoving] = useState<Project | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [serviceError, setServiceError] = useState('');
  const [probeError, setProbeError] = useState('');
  const [lastHealthy, setLastHealthy] = useState<Date | null>(null);
  const health = snapshotHealth(portError, serviceError, probeError || connectionError);
  const offline = health === 'offline' || health === 'incompatible';
  const { drafts: projectDrafts, invalidate: refreshDrafts } = useProjectDrafts(
    projects,
    (page === 'all' || page === 'favorites') && coreReady && !offline && windowVisible,
  );
  const servicePortIndex = useMemo(
    () => (lastRefresh ? projectServicePorts(ports) : null),
    [ports, lastRefresh],
  );
  const connectionLabel = !native
    ? t('浏览器界面预览')
    : connectingCore || (coreReady && !snapshotLoaded)
      ? t('正在初始化…')
      : health === 'incompatible'
        ? t('本地引擎版本不兼容')
        : !coreReady || offline
          ? t('本地引擎不可用')
          : health === 'partial'
            ? t('部分数据不可用')
            : t('本地引擎运行正常');

  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    let lastSequence = 0;
    const take = async () => {
      try {
        const request = await call<MainNavigation | null>('take_main_navigation');
        if (!cancelled && request && request.sequence > lastSequence) {
          lastSequence = request.sequence;
          setMainNavigation((previous) =>
            !previous || request.sequence > previous.sequence ? request : previous,
          );
        }
      } catch (error) {
        if (!cancelled) setError(errorText(error));
      }
    };
    const subscription = getCurrentWindow().listen('devnook:navigate', () => void take());
    void subscription.then(() => {
      if (!cancelled) void take();
    });
    return () => {
      cancelled = true;
      void subscription.then((unlisten) => unlisten());
    };
  }, []);
  const toolsReady = coreReady && !offline && !batchBusy && !actionBusy;
  const toolsEnabled = toolsReady && windowVisible;
  useEffect(() => {
    if (!toolsEnabled) setTool(null);
  }, [toolsEnabled]);
  const navigationHandled = useCallback((sequence: number) => {
    setMainNavigation((request) => (request?.sequence === sequence ? null : request));
  }, []);
  useEffect(() => {
    if (
      !mainNavigation ||
      tool ||
      sceneOpen ||
      batchBusy ||
      actionBusy ||
      scanOpen ||
      editing ||
      removing
    )
      return;
    endBatch();
    setPortReturn(null);
    setProjectPort(null);
    if (mainNavigation.destination.kind === 'ports') {
      setPage('ports');
      setPortFocus(null);
      navigationHandled(mainNavigation.sequence);
      return;
    }
    if (mainNavigation.destination.kind === 'disk') {
      setPage('disk');
      navigationHandled(mainNavigation.sequence);
      return;
    }
    setPage('services');
    setServicesView('services');
    setServiceProjectId('');
  }, [
    mainNavigation,
    navigationHandled,
    tool,
    sceneOpen,
    batchBusy,
    actionBusy,
    scanOpen,
    editing,
    removing,
  ]);

  useEffect(() => setSearchCollapsedCategories([]), [query]);

  const notify = useCallback((message: string) => setToast(message), []);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(''), 3500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const report = useCallback((e: unknown) => setError(errorText(e)), []);
  const globalShortcut = useGlobalShortcut({
    visible: windowVisible,
    blocked: !toolsReady || !!mainNavigation || (!!tool && tool !== 'launcher'),
    launcherOpen: tool === 'launcher',
    setTool,
    report,
  });
  useEffect(() => {
    if (globalShortcut.failure && !globalShortcut.shortcut && globalShortcut.failure.initial) {
      notify(t('全局快捷键不可用，请在设置中更换或重试。'));
    }
  }, [globalShortcut.failure, globalShortcut.shortcut, notify]);
  const { appearance, changeAppearance, storageError } = useAppearance(report);
  const atmosphere = useAtmosphere(appearance);
  const diskPrefs = useDiskPreferences();
  const [diskVolume, setDiskVolume] = useState<VolumeInfo | null>(null);
  const [diskReport, setDiskReport] = useState<DiskReport | null>(null);
  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    const check = () => {
      void call<VolumeInfo | null>('check_disk_volume', {})
        .then((info) => {
          if (!cancelled && info) setDiskVolume(info);
        })
        .catch(() => {});
    };
    check();
    // Keep low-frequency statvfs polling active while hidden so the Dock badge stays fresh.
    const intervalMs = windowVisible ? 5 * 60 * 1000 : 10 * 60 * 1000;
    const timer = window.setInterval(check, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [windowVisible]);
  const diskAlert = diskAlertLevel(
    diskVolume ?? diskReport?.volume ?? null,
    diskReport,
    diskPrefs.value,
  );
  useEffect(() => {
    if (!native) return;
    const badge = diskPrefs.value.dockBadge && diskAlert === 'critical' ? '!' : null;
    void call('set_dock_badge', { label: badge }).catch(() => {});
  }, [diskAlert, diskPrefs.value.dockBadge]);
  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    setConnectingCore(true);
    setConnectionError('');
    Promise.all([call<Project[]>('list_projects'), call<Settings>('get_settings')])
      .then(([p, s]) => {
        if (!cancelled) {
          setProjects(p);
          setUsage(usageSnapshot(p));
          setSettings(s);
          setCoreReady(true);
        }
      })
      .catch((e) => {
        if (!cancelled) setConnectionError(errorText(e));
      })
      .finally(() => {
        if (!cancelled) setConnectingCore(false);
      });
    return () => {
      cancelled = true;
    };
  }, [connectionAttempt]);
  const refreshProjects = useCallback(async () => {
    const version = ++projectRead.current;
    try {
      const values = await call<Project[]>('list_projects');
      if (projectRead.current === version) {
        replaceProjects(values);
        if (orderPending.current) {
          orderPending.current = false;
          setUsage(usageSnapshot(values));
        }
      }
    } catch (error) {
      if (projectRead.current === version) report(error);
    }
  }, [report]);
  useEffect(() => {
    if (!coreReady || !windowVisible) return;
    void refreshProjects();
    const focused = getCurrentWindow().listen('tauri://focus', refreshProjects);
    return () => {
      void focused.then((unlisten) => unlisten());
    };
  }, [coreReady, windowVisible, refreshProjects]);
  // Freeze the order while browsing. Focus, polling and opening links may
  // update project data but must not move rows beneath the pointer.
  const refreshProjectOrder = useCallback(async () => {
    orderPending.current = true;
    await refreshProjects();
  }, [refreshProjects]);
  useEffect(() => {
    if (coreReady && sort === 'used' && (page === 'all' || page === 'favorites')) {
      void refreshProjectOrder();
    }
  }, [page, coreReady, sort, refreshProjectOrder]);
  const refreshApps = useCallback(async () => {
    if (!native) return;
    const request = ++appRequest.current;
    setAppsLoading(true);
    try {
      const catalog = await call<DevelopmentApps>('list_development_apps');
      if (request === appRequest.current) {
        setAppCatalog(catalog);
        setAppsError('');
      }
    } catch (e) {
      if (request === appRequest.current) {
        setAppsError(errorText(e));
        setAppCatalog(null);
      }
    } finally {
      if (request === appRequest.current) setAppsLoading(false);
    }
  }, []);
  const appDiscoveryKey = useMemo(
    () =>
      JSON.stringify({
        projects: projects.map((p) => [p.id, p.canonical_path, p.project_type, p.default_ide]),
        settings: [
          settings.default_ide,
          settings.default_terminal,
          settings.idea_path,
          settings.vscode_path,
          settings.cursor_path,
        ],
      }),
    [projects, settings],
  );
  useEffect(() => {
    if (coreReady) void refreshApps();
  }, [coreReady, appDiscoveryKey, refreshApps]);
  async function chooseApp(): Promise<DevelopmentApp | null> {
    try {
      const path = await chooseApplication({
        multiple: false,
        directory: false,
        defaultPath: '/Applications',
        filters: [{ name: t('macOS 应用'), extensions: ['app'] }],
      });
      if (!path || Array.isArray(path)) return null;
      const app = await call<DevelopmentApp>('remember_development_app', { path });
      await refreshApps();
      return app;
    } catch (e) {
      report(e);
      return null;
    }
  }
  async function setProjectApp(project: Project, app: DevelopmentApp) {
    setActionBusy(true);
    try {
      setProjects(await call<Project[]>('set_project_app', { id: project.id, target: app.id }));
      notify(t('已将 {{0}} 设为此项目默认应用', [app.name]));
    } catch (e) {
      report(e);
    } finally {
      setActionBusy(false);
    }
  }
  const { poll, refresh } = useMemo(
    () =>
      snapshotRefresh(
        async () => {
          const [listeners, services] = await Promise.allSettled([
            call<PortBinding[]>('list_ports'),
            call<ServiceView[]>('list_services'),
          ]);
          const portFailure =
            listeners.status === 'rejected' ? errorText(listeners.reason) || '监听状态不可用' : '';
          const serviceFailure =
            services.status === 'rejected'
              ? errorText(services.reason) || '服务状态暂不可用。'
              : '';
          // Both reads may fail even if Core is reachable. Check a third, read-only operation.
          let probe = '';
          if (
            portFailure &&
            serviceFailure &&
            snapshotHealth(portFailure, serviceFailure, '') !== 'incompatible'
          ) {
            try {
              await call('get_settings');
            } catch (error) {
              probe = errorText(error) || '本地引擎不可用';
            }
          }
          return { listeners, services, portFailure, serviceFailure, probe };
        },
        ({ listeners, services, portFailure, serviceFailure, probe }) => {
          const now = new Date();
          setPorts(listeners.status === 'fulfilled' ? listeners.value : []);
          setLastRefresh(listeners.status === 'fulfilled' ? now : null);
          setPortError(portFailure);
          setServiceError(serviceFailure);
          setProbeError(probe);
          if (!portFailure && !serviceFailure) setLastHealthy(now);
          const serviceViews = services.status === 'fulfilled' ? services.value : null;
          setSnapshotLoaded(true);
          setCurrentServices(serviceViews);
          setNotices((previous) =>
            previous.flatMap((notice) => {
              const current = reconcileRunNotice(notice, serviceViews);
              return current ? [current] : [];
            }),
          );
          if (!serviceViews) setServiceSummary(null);
          else {
            let running = 0;
            let attention = 0;
            for (const item of serviceViews) {
              const state = item.current_run?.state;
              if (state && ['BLOCKED', 'CRASHED', 'UNKNOWN'].includes(state)) attention++;
              else if (serviceIsActive(state)) running++;
            }
            setServiceSummary({ running, attention });
          }
        },
        setRefreshing,
      ),
    [],
  );
  useEffect(() => {
    if (!coreReady || !windowVisible) return;
    void poll();
    const timer = setInterval(() => void poll(), settings.refresh_seconds * 1000);
    return () => clearInterval(timer);
  }, [coreReady, windowVisible, poll, settings.refresh_seconds]);
  useEffect(() => {
    if (toolsEnabled && typeof tool === 'string') void poll();
  }, [tool, toolsEnabled, poll]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        !(e.metaKey || e.ctrlKey) ||
        e.altKey ||
        e.shiftKey ||
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('dialog[open]')
      )
        return;
      if (e.key.toLowerCase() === 'k' && toolsEnabled) {
        e.preventDefault();
        if (!e.repeat) setTool('launcher');
      }
      if (e.key.toLowerCase() === 'f' && searchRef.current) {
        e.preventDefault();
        searchRef.current.focus();
        searchRef.current.select();
      }
      if (e.key === ',' && !batchBusy) {
        e.preventDefault();
        setPage('settings');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [batchBusy, toolsEnabled]);

  function registrationSaved() {
    refreshDrafts();
    setPorts([]);
    setLastRefresh(null);
    void refreshProjects();
    void refresh();
  }
  const planActivity = usePlanActivity(windowVisible && coreReady, refresh);
  const sessions = useSessions(currentServices, windowVisible && coreReady, refresh);
  const servicePorts = useMemo(() => ports.filter((p) => p.process_kind === 'SERVICE'), [ports]);
  const listenerCount = useMemo(() => portRows(ports).length, [ports]);
  const projectServicePortCount = useMemo(
    () => new Set(servicePorts.filter((p) => p.project_id).map((p) => `${p.pid}:${p.port}`)).size,
    [servicePorts],
  );
  const projectListeners = useMemo(() => {
    const listeners = new Map<string, { pids: Set<number>; ports: Set<number> }>();
    for (const { project_id, pid, port } of servicePorts) {
      if (!project_id) continue;
      const project = listeners.get(project_id) ?? { pids: new Set(), ports: new Set() };
      project.pids.add(pid);
      project.ports.add(port);
      listeners.set(project_id, project);
    }
    return listeners;
  }, [servicePorts]);
  const favorites = projects.filter((p) => p.is_favorite).length;
  const categories = useMemo(
    () =>
      [...new Set(projects.map((p) => p.category).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, dateLocale()),
      ),
    [projects, language],
  );
  const filtered = projects
    .filter((p) => {
      if (page === 'all' && importedIds && !importedIds.includes(p.id)) return false;
      if (page === 'favorites' && !p.is_favorite) return false;
      if (
        portStatus !== 'ALL' &&
        (!lastRefresh || projectListeners.has(p.id) !== (portStatus === 'LISTENING'))
      )
        return false;
      if (filter !== 'ALL' && p.project_type !== filter) return false;
      if (category !== null && p.category !== category) return false;
      return [
        p.name,
        p.canonical_path,
        p.category,
        p.repo_url || '',
        p.homepage_url || '',
        ...(p.custom_links ?? []).flatMap((link) => [link.name, link.url]),
        ...p.frameworks,
        ...p.build_tools,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase());
    })
    .sort(projectOrder(sort, usage, dateLocale()));
  const groupedProjects = new Map<string, Project[]>();
  for (const project of filtered) {
    const items = groupedProjects.get(project.category) || [];
    items.push(project);
    groupedProjects.set(project.category, items);
  }
  const projectGroups = [...groupedProjects.entries()].sort(([a], [b]) =>
    a === b ? 0 : !a ? 1 : !b ? -1 : a.localeCompare(b, dateLocale()),
  );
  const isGrouped = groupBy === 'category' && categories.length > 0;
  useEffect(() => {
    if (coreReady && category !== null && !categories.includes(category)) setCategory(null);
  }, [coreReady, category, categories]);
  const hasProjectFilters =
    !!query || filter !== 'ALL' || category !== null || portStatus !== 'ALL';
  function clearProjectFilters() {
    setSelectedProjectIds([]);
    setQuery('');
    setFilter('ALL');
    setCategory(null);
    setPortStatus('ALL');
  }
  function openScan() {
    setTool(null);
    setScanOpen(true);
  }
  useEffect(() => {
    if (batchBusy) return;
    const visible = new Set(filtered.map((project) => project.id));
    setSelectedProjectIds((current) => {
      const next = current.filter((id) => visible.has(id));
      return next.length === current.length ? current : next;
    });
  }, [
    projects,
    importedIds,
    query,
    filter,
    category,
    portStatus,
    page,
    projectListeners,
    lastRefresh,
    batchBusy,
  ]);

  function toggleProjects(items: Project[]) {
    const ids = items.map((item) => item.id);
    setSelectedProjectIds((current) =>
      ids.every((id) => current.includes(id))
        ? current.filter((id) => !ids.includes(id))
        : [...new Set([...current, ...ids])],
    );
  }
  function endBatch() {
    setBatchMode(false);
    setSelectedProjectIds([]);
  }

  async function saveProject(project: Project, before?: Project) {
    setProjects(
      await call<Project[]>('edit_project', {
        edit: {
          id: project.id,
          name: project.name,
          default_ide: project.default_ide,
          category: project.category,
          is_favorite: project.is_favorite,
          ...(before ? changedLinks(before, project) : {}),
        },
      }),
    );
  }
  async function openProjectLink(project: Project, kind: ProjectLinkKind) {
    setActionBusy(true);
    try {
      await call<string>('open_project_link', { projectId: project.id, kind });
      notify(
        kind === 'REPO'
          ? t('已打开仓库地址')
          : kind === 'HOMEPAGE'
            ? t('已打开成品主页')
            : t('已打开自定义链接'),
      );
    } catch (e) {
      report(e);
    } finally {
      setActionBusy(false);
    }
  }

  async function update(project: Project) {
    try {
      await saveProject(project);
    } catch (e) {
      report(e);
      throw e;
    }
  }
  async function launch(project: Project, target = project.default_ide) {
    setActionBusy(true);
    try {
      await call('open_project', { id: project.id, target });
      notify(
        t('已请求打开 {{0}}', [
          target === 'FINDER'
            ? 'Finder'
            : target === 'TERMINAL'
              ? appCatalog?.terminal_default?.name || 'Terminal'
              : appName(target, appCatalog?.apps || []),
        ]),
      );
    } catch (e) {
      report(e);
    } finally {
      setActionBusy(false);
    }
  }
  function navigate(next: Page) {
    if (batchBusy) return;
    endBatch();
    setImportedIds(null);
    setPortReturn(null);
    setProjectPort(null);
    setPage(next);
    setServiceProjectId('');
    setPortFocus(null);
    setServicesView('services');
    setPortStatus('ALL');
    setQuery('');
    setFilter('ALL');
    setCategory(null);
  }

  function openProjectServices(id: string) {
    setTool(null);
    navigate('services');
    setServiceProjectId(id);
    // Quick targets are consumed once on mount, including repeated visits on the same page.
    setQuickSequence((n) => n + 1);
  }
  function openQuickTarget(target: QuickTarget) {
    openProjectServices(target.projectId ?? '');
    setServicesView(target.kind === 'plan' ? 'plans' : 'services');
    setQuickTarget(target);
  }
  function trackRun(run: ServiceRun, name: string) {
    const notice = {
      runId: run.id,
      serviceId: run.service_id,
      projectId: run.project_id,
      state: run.state,
      name,
    };
    setNotices((previous) =>
      [notice, ...previous.filter((n) => n.serviceId !== run.service_id)].slice(0, 6),
    );
    void refresh();
  }
  async function stopFromOverview(view: ServiceView) {
    const run = view.current_run;
    if (
      !toolsEnabled ||
      !run ||
      !['STARTING', 'RUNNING', 'READY'].includes(run.state) ||
      run.service_id !== view.definition.id ||
      run.project_id !== view.definition.project_id
    )
      return;
    setActionBusy(true);
    try {
      const stopped = await call<ServiceRun>('stop_service', {
        id: view.definition.id,
        runId: run.id,
      });
      trackRun(stopped, view.definition.name);
    } catch (error) {
      report(error);
      void refresh();
    } finally {
      setActionBusy(false);
    }
  }
  function inspectService({ definition }: ServiceView) {
    openQuickTarget({
      kind: 'service',
      id: definition.id,
      projectId: definition.project_id,
      start: false,
    });
  }
  function serviceNavigation() {
    return (
      <nav className="service-section-switch" aria-label={t('服务管理视图')}>
        <button
          type="button"
          aria-pressed={servicesView === 'services'}
          onClick={() => setServicesView('services')}
        >
          <SquareTerminal size={16} />
          {t('服务列表')}
        </button>
        <button
          type="button"
          aria-pressed={servicesView === 'plans'}
          onClick={() => {
            setServiceProjectId('');
            setServicesView('plans');
          }}
        >
          <Layers3 size={16} />
          {t('启动方案')}
        </button>
      </nav>
    );
  }

  const nav = [
    { id: 'all' as const, icon: Folder, count: projects.length },
    { id: 'favorites' as const, icon: Star, count: favorites },
  ];
  const isWorkbenchPage = [
    'overview',
    'all',
    'favorites',
    'ports',
    'tasks',
    'disk',
    'services',
  ].includes(page);
  const projectTotal = page === 'favorites' ? favorites : projects.length;
  const emptyLibrary = coreReady && !projectTotal && !batchMode;
  const listeningTotal = projects.filter(
    (p) => (page !== 'favorites' || p.is_favorite) && projectListeners.has(p.id),
  ).length;
  const portFilterHint = lastRefresh
    ? t('仅统计已识别的服务监听，未检测到不代表项目已停止；全部监听见端口管理。')
    : t('端口状态尚未获取，获取成功后可按监听状态筛选。');

  function inspectProjectPort(projectId: string, port: number | null) {
    if (batchMode || !coreReady || !lastRefresh) return;
    setPortReturn(null);
    setProjectPort({
      page: page === 'favorites' ? 'favorites' : 'all',
      scrollTop: projectResults.current?.scrollTop ?? 0,
      filters: {
        scope: 'ALL',
        project: projectId,
        family: 'ALL',
        runtime: 'ALL',
        kind: 'SERVICE',
        source: 'ALL',
        query: port === null ? '' : `:${port}`,
        more: false,
      },
    });
    setPortFocus(port === null ? null : projectPortPid(servicePorts, projectId, port));
    setPage('ports');
  }

  const relative = useMemo(
    () => new Intl.RelativeTimeFormat(dateLocale(), { numeric: 'auto', style: 'short' }),
    [language],
  );
  function renderProjects(items: Project[]) {
    const hasLinks = items.some((p) => p.repo_url || p.homepage_url || p.custom_links?.length);
    const hasCustom = items.some((p) => p.custom_links?.length);
    const now = Date.now();
    return (
      <div
        className={`projects projects-${view} ${hasCustom ? 'has-custom' : ''} ${hasLinks ? 'has-links' : ''} ${batchMode ? 'projects-selection' : ''}`}
      >
        {view === 'table' && (
          <div className="table-head">
            <span>{t('项目')}</span>
            <span>{t('技术栈')}</span>
            <span>{t('监听状态')}</span>
            <span>{t('快捷操作')}</span>
          </div>
        )}
        {items.map((project) => {
          const used = sort === 'used' && usage.get(project.id);
          const minutes = used ? Math.max(0, Math.floor((now - used) / 60000)) : 0;
          const when = !used
            ? ''
            : minutes < 1
              ? t('刚刚')
              : minutes < 60
                ? relative.format(-minutes, 'minute')
                : minutes < 1440
                  ? relative.format(-Math.floor(minutes / 60), 'hour')
                  : relative.format(-Math.floor(minutes / 1440), 'day');
          const subtitle = [!isGrouped && project.category, when].filter(Boolean).join(' · ');
          const listening = lastRefresh ? projectListeners.get(project.id) : undefined;
          const portNumbers = listening ? [...listening.ports].sort((a, b) => a - b) : [];
          const status = listening
            ? t('发现 {{0}} 个服务监听进程，实际端口 {{1}}', [
                listening.pids.size,
                portNumbers.map((port) => `:${port}`).join(', '),
              ])
            : lastRefresh
              ? t('未检测到服务监听')
              : t('监听状态未获取');
          return (
            <article
              className={`project-card ${batchMode && selectedProjectIds.includes(project.id) ? 'project-selected' : ''}`}
              key={project.id}
              data-color={projectColor(project.id)}
              data-active={listening ? 'true' : undefined}
            >
              <div className="project-card-top">
                {batchMode && (
                  <ProjectCheckbox
                    label={t('选择 {{0}}', [project.name])}
                    checked={selectedProjectIds.includes(project.id)}
                    disabled={batchBusy}
                    change={() => toggleProjects([project])}
                  />
                )}
                <button
                  className="project-title-button"
                  title={
                    used
                      ? project.name + ' · ' + t('最近使用') + ' ' + time(used / 1000)
                      : project.name
                  }
                  disabled={batchBusy}
                  onClick={() => {
                    endBatch();
                    setServiceProjectId(project.id);
                    setServicesView('services');
                    setPage('services');
                  }}
                >
                  <ProjectGlyph type={project.project_type} />
                  <span>
                    <strong>{project.name}</strong>
                    {subtitle && <span className="project-subtitle">{subtitle}</span>}
                  </span>
                </button>
                <button
                  className={`icon-button favorite ${project.is_favorite ? 'is-favorite' : ''}`}
                  aria-label={`${project.is_favorite ? t('取消收藏') : t('收藏')} ${project.name}`}
                  disabled={batchBusy}
                  onClick={() =>
                    void update({
                      ...project,
                      is_favorite: !project.is_favorite,
                    }).catch(() => {})
                  }
                >
                  <Star size={17} fill={project.is_favorite ? 'currentColor' : 'none'} />
                </button>
              </div>
              <button
                className="project-path"
                title={project.canonical_path}
                disabled={batchBusy}
                onClick={() => void launch(project, 'FINDER')}
              >
                <Folder size={13} />
                <span>{pathShort(project.canonical_path)}</span>
              </button>
              <Tags project={project} />
              <div className="project-status" title={status}>
                {listening ? (
                  <>
                    <span className="project-status-description">{status}</span>
                    <span className="status-dot" aria-hidden="true" />
                    <span className="project-port-chips">
                      {portNumbers.slice(0, 3).map((port) => {
                        const label = t('查看 {{0}} 的监听端口 {{1}}', [project.name, port]);
                        return (
                          <button
                            type="button"
                            key={port}
                            title={label}
                            aria-label={label}
                            disabled={batchMode || !coreReady}
                            onClick={() => inspectProjectPort(project.id, port)}
                          >
                            :{port}
                          </button>
                        );
                      })}
                      {portNumbers.length > 3 && (
                        <button
                          type="button"
                          disabled={batchMode || !coreReady}
                          title={t('查看 {{0}} 的全部服务监听', [project.name])}
                          aria-label={t('查看 {{0}} 的全部服务监听', [project.name])}
                          onClick={() => inspectProjectPort(project.id, null)}
                        >
                          +{portNumbers.length - 3}
                        </button>
                      )}
                    </span>
                  </>
                ) : lastRefresh ? (
                  <span className="project-status-text">{status}</span>
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="project-status-description">{status}</span>
                  </>
                )}
              </div>
              <div
                className={`project-card-bottom ${project.repo_url || project.homepage_url || project.custom_links?.length ? 'with-links' : ''} ${project.pages?.length ? 'with-project-pages' : ''}`}
              >
                <ProjectServices
                  project={project}
                  saved={currentServices ? (savedByProject.get(project.id) ?? []) : null}
                  drafts={projectDrafts ? (projectDrafts[project.id] ?? null) : undefined}
                  ports={servicePortIndex}
                  disabled={batchBusy}
                  open={(id) => {
                    endBatch();
                    setServiceProjectId(project.id);
                    setServicesView('services');
                    if (id)
                      setQuickTarget({ kind: 'service', projectId: project.id, id, start: false });
                    setPage('services');
                  }}
                />
                <ProjectPagesMenu
                  project={project}
                  services={pageServices}
                  disabled={!coreReady || actionBusy || batchBusy}
                  manage={() => setEditor({ project })}
                  report={report}
                  notify={notify}
                />
                {(project.repo_url || project.homepage_url) && (
                  <div className="project-external-links">
                    {project.repo_url && (
                      <button
                        type="button"
                        className="icon-button project-link-button"
                        title={t('打开代码仓库：{{0}}', [project.repo_url])}
                        aria-label={t('打开 {{0}} 的代码仓库', [project.name])}
                        disabled={!coreReady || actionBusy || batchBusy}
                        onClick={() => void openProjectLink(project, 'REPO')}
                      >
                        <GitBranch size={16} />
                      </button>
                    )}
                    {project.homepage_url && (
                      <button
                        type="button"
                        className="icon-button project-link-button"
                        title={t('打开成品主页：{{0}}', [project.homepage_url])}
                        aria-label={t('打开 {{0}} 的成品主页', [project.name])}
                        disabled={!coreReady || actionBusy || batchBusy}
                        onClick={() => void openProjectLink(project, 'HOMEPAGE')}
                      >
                        <ExternalLink size={16} />
                      </button>
                    )}
                  </div>
                )}
                {!!project.custom_links?.length && (
                  <ProjectPagesMenu
                    project={project}
                    services={pageServices}
                    disabled={!coreReady || actionBusy || batchBusy}
                    manage={() => setEditor({ project, focusLinks: true })}
                    report={report}
                    notify={notify}
                    customLink={(id) => void openProjectLink(project, { CUSTOM: id })}
                  />
                )}
                <OpenWith
                  project={project}
                  catalog={appCatalog}
                  loading={appsLoading}
                  error={t(appsError)}
                  disabled={!coreReady || actionBusy || batchBusy}
                  launch={launch}
                  setDefault={setProjectApp}
                  choose={chooseApp}
                  refresh={refreshApps}
                />
                <button
                  className="icon-button"
                  aria-label={t('管理 {{0}}', [project.name])}
                  disabled={batchBusy}
                  onClick={() => setEditor({ project })}
                >
                  <MoreHorizontal size={18} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="app-shell"
      data-motion={windowVisible && !reduced ? 'on' : 'off'}
      data-atmosphere={atmosphere.value.scene}
    >
      <Scenery value={atmosphere.value} visible={windowVisible} reduced={reduced} />
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate('overview');
          }}
          aria-label={t('DevNook 首页')}
        >
          <img
            className="brand-mark"
            src="/devnook.svg"
            width={32}
            height={32}
            alt=""
            draggable={false}
          />
          <span>DevNook</span>
        </a>
        <nav aria-label={t('主导航')}>
          <button
            aria-current={page === 'overview' ? 'page' : undefined}
            className={`nav-item ${page === 'overview' ? 'selected' : ''}`}
            disabled={batchBusy}
            onClick={() => navigate('overview')}
          >
            <LayoutDashboard size={18} />
            <span>{t(pageNames.overview)}</span>
          </button>
          {nav.map(({ id, icon: Icon, count }) => (
            <button
              key={id}
              disabled={batchBusy}
              onClick={() => navigate(id)}
              aria-current={page === id ? 'page' : undefined}
              className={`nav-item ${page === id ? 'selected' : ''}`}
            >
              <Icon size={18} />
              <span>{t(pageNames[id])}</span>
              <span className="nav-count">{coreReady ? count : '—'}</span>
            </button>
          ))}
          <button
            aria-current={page === 'services' ? 'page' : undefined}
            className={'nav-item ' + (page === 'services' ? 'selected' : '')}
            disabled={batchBusy}
            onClick={() => navigate('services')}
          >
            <SquareTerminal size={18} />
            <span>{t('服务管理')}</span>
            {coreReady && serviceSummary && serviceSummary.attention > 0 ? (
              <span
                className="nav-badge nav-badge-danger"
                title={t('{{0}} 个服务需要关注', [serviceSummary.attention])}
              >
                {serviceSummary.attention}
              </span>
            ) : coreReady && serviceSummary && serviceSummary.running > 0 ? (
              <span
                className="nav-badge nav-badge-success"
                title={t('{{0}} 个托管服务运行中', [serviceSummary.running])}
              >
                <span className="nav-badge-dot" aria-hidden="true" />
                {serviceSummary.running}
              </span>
            ) : null}
          </button>
          <button
            aria-current={page === 'ports' ? 'page' : undefined}
            className={`nav-item ${page === 'ports' ? 'selected' : ''}`}
            disabled={batchBusy}
            onClick={() => navigate('ports')}
          >
            <Network size={18} />
            <span>{t('端口管理')}</span>
            {lastRefresh && projectServicePortCount > 0 && (
              <span className="nav-count">{projectServicePortCount}</span>
            )}
          </button>
          <button
            aria-current={page === 'tasks' ? 'page' : undefined}
            className={`nav-item tasks-nav ${page === 'tasks' ? 'selected' : ''}`}
            disabled={batchBusy}
            onClick={() => navigate('tasks')}
          >
            <CalendarClock size={18} />
            <span>{t('后台任务')}</span>
          </button>
          <button
            aria-current={page === 'disk' ? 'page' : undefined}
            className={`nav-item disk-nav ${page === 'disk' ? 'selected' : ''}`}
            disabled={batchBusy}
            onClick={() => navigate('disk')}
          >
            <HardDrive size={18} />
            <span>{t('存储空间')}</span>
            {diskAlert === 'critical' ? (
              <span
                className="nav-alert-badge"
                title={
                  diskVolume
                    ? t('空间告急 · 可用 {{0}}', [formatBytes(diskVolume.available_bytes)])
                    : t('空间告急')
                }
              >
                !
              </span>
            ) : diskAlert === 'low' ? (
              <span
                className="nav-alert-dot is-warning"
                title={
                  diskVolume
                    ? t('空间偏紧 · 可用 {{0}}', [formatBytes(diskVolume.available_bytes)])
                    : t('空间偏紧')
                }
              />
            ) : diskAlert === 'stale' ? (
              <span className="nav-alert-dot" title={t('存在闲置可清理目录')} />
            ) : null}
          </button>
          <div className="sidebar-divider" aria-hidden="true" />
          <button
            aria-current={page === 'integrations' ? 'page' : undefined}
            className={`nav-item ${page === 'integrations' ? 'selected' : ''}`}
            disabled={batchBusy}
            onClick={() => navigate('integrations')}
          >
            <Sparkles size={18} />
            <span>{t('AI 集成')}</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <Activities
            notices={notices}
            plan={planActivity}
            restore={sessions}
            services={currentServices}
            visible={windowVisible}
            disabled={!toolsEnabled}
            inspect={openQuickTarget}
            openRestore={() => setTool('restore')}
            dismiss={(id) =>
              setNotices((previous) => previous.filter((notice) => notice.runId !== id))
            }
          />
          <nav aria-label={t('工具与设置')}>
            <button
              aria-current={page === 'settings' ? 'page' : undefined}
              className={`nav-item ${page === 'settings' ? 'selected' : ''}`}
              onClick={() => navigate('settings')}
            >
              <Settings2 size={18} />
              <span>{t('设置')}</span>
              <span className="key-hint">⌘ ,</span>
            </button>
          </nav>
          {native && coreReady && health !== 'online' && (
            <div
              className="local-status"
              role="status"
              aria-label={t('本地引擎状态')}
              data-health={health}
            >
              <span className="status-dot" />
              <span>{connectionLabel}</span>
              <button
                className="icon-button"
                disabled={refreshing}
                title={t(offline ? '重新连接' : '重试')}
                aria-label={t(offline ? '重新连接' : '重试')}
                onClick={() => void poll()}
              >
                <RefreshCw size={13} />
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="main-shell">
        {toolsEnabled &&
          typeof tool === 'string' &&
          (tool === 'restore' ? (
            <SessionRestore
              sessions={sessions}
              projects={projects}
              services={currentServices}
              close={() => setTool(null)}
              inspect={inspectService}
            />
          ) : tool === 'launcher' ? (
            <Launcher
              shortcut={globalShortcut.shortcut}
              ports={lastRefresh ? servicePorts : null}
              inspect={(pid) => {
                setTool(null);
                navigate('ports');
                setPortFocus(pid);
              }}
              openPage={(project, page) => {
                setTool(null);
                void openShortcutPage(project, page, notify).catch(report);
              }}
              openLink={(project, kind) => {
                setTool(null);
                void openProjectLink(project, kind);
              }}
              openDisk={() => {
                setTool(null);
                navigate('disk');
              }}
              scan={openScan}
              pins={currentGroup(shortcutGroups.value).pins}
              projects={projects}
              services={currentServices}
              close={globalShortcut.dismiss}
              openProject={openProjectServices}
              openTarget={openQuickTarget}
            />
          ) : (
            <DependencyGraph
              projects={projects}
              services={currentServices}
              close={() => setTool(null)}
              inspect={inspectService}
            />
          ))}
        {sceneOpen && (
          <Modal
            title={t('工作台外观')}
            close={() => setSceneOpen(false)}
            className="atmosphere-dialog"
          >
            <div className="modal-body">
              <AtmosphereSettings
                preference={atmosphere}
                appearance={appearance}
                changeAppearance={changeAppearance}
              />
              {storageError && (
                <p role="alert">{t('已切换外观，但当前无法保存选择；重新打开后可能恢复默认。')}</p>
              )}
            </div>
          </Modal>
        )}
        <header className="topbar">
          <h1>{t(pageNames[page])}</h1>
          {page === 'services' && serviceNavigation()}
          <div className="topbar-right">
            <button
              className="launch-trigger"
              aria-label={t('快速启动')}
              title={
                globalShortcut.shortcut
                  ? t('全局快速启动') + ' · ' + globalShortcut.shortcut
                  : t('快速启动')
              }
              disabled={!toolsEnabled}
              aria-keyshortcuts="Meta+K Control+K"
              onClick={() => setTool('launcher')}
            >
              <Search size={16} />
              <span>{t('快速启动')}</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              className="icon-button"
              disabled={!toolsEnabled}
              onClick={() => setTool('graph')}
              title={t('服务依赖图')}
              aria-label={t('服务依赖图')}
            >
              <Workflow size={17} />
            </button>
            <button
              className="icon-button"
              aria-label={t('动态背景')}
              title={t('动态背景')}
              onClick={() => setSceneOpen(true)}
            >
              <Palette size={17} />
            </button>
            <AppearanceToggle appearance={appearance} change={changeAppearance} />
            <button
              className="icon-button"
              aria-label={t('关于 DevNook')}
              title={t('关于 DevNook')}
              onClick={() => {
                if (batchBusy) return;
                setToast('');
                navigate('settings');
                requestAnimationFrame(() => {
                  const about = pageRef.current?.querySelector<HTMLElement>('.about-block');
                  about?.focus({ preventScroll: true });
                  about?.scrollIntoView({ block: 'end' });
                });
              }}
            >
              <CircleHelp size={18} />
            </button>
          </div>
        </header>
        <main
          ref={pageRef}
          className={
            isWorkbenchPage
              ? `workbench-page ${page === 'overview' ? 'overview-page' : page === 'ports' ? 'ports-page' : page === 'tasks' ? 'tasks-page' : page === 'disk' ? 'disk-page' : page === 'services' ? (servicesView === 'plans' ? 'plans-workbench' : 'services-workbench') : 'projects-page'}`
              : 'preferences-page'
          }
        >
          {!native && (
            <div className="preview-banner">
              <Monitor size={15} />
              <span>{t('浏览器预览 · 请启动桌面应用以扫描项目和读取本机进程。')}</span>
              <code>pnpm tauri dev</code>
            </div>
          )}
          {coreReady && (offline || serviceError) && (
            <div className="error-banner" role="alert">
              <span>
                {connectionLabel} · {t(probeError || serviceError || portError)}
                {lastHealthy &&
                  ' · ' +
                    t('上次完整更新 {{0}}', [
                      lastHealthy.toLocaleTimeString(dateLocale(), { hour12: false }),
                    ])}
              </span>
              <button className="button small" disabled={refreshing} onClick={() => void poll()}>
                {t(offline ? '重新连接' : '重试')}
              </button>
            </div>
          )}
          {native && !coreReady && (page !== 'overview' || !connectingCore) && (
            <section
              className="connection-banner"
              role={connectionError ? 'alert' : 'status'}
              aria-label={t('本地引擎状态')}
            >
              <div>
                <strong>{connectionLabel}</strong>
                {connectionError && health !== 'incompatible' && <p>{t(connectionError)}</p>}
                {health === 'incompatible' && (
                  <p>
                    {t(
                      '请在旧版中正常停止托管服务并退出旧应用。等本地引擎正常退出后，点击“重新连接”。项目和服务配置会保留。',
                    )}
                  </p>
                )}
              </div>
              <button
                className="button secondary small"
                type="button"
                disabled={connectingCore}
                onClick={() => setConnectionAttempt((attempt) => attempt + 1)}
              >
                <RefreshCw size={14} className={connectingCore ? 'spin' : ''} />
                {connectingCore ? t('正在连接…') : t('重新连接')}
              </button>
            </section>
          )}
          {error && (
            <div className="error-banner" role="alert">
              <span>{t(error)}</span>
              <button
                className="icon-button"
                aria-label={t('关闭错误提示')}
                onClick={() => setError('')}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {(((page === 'all' || page === 'favorites') && !emptyLibrary) ||
            page === 'integrations') && (
            <div
              className={`page-heading ${page !== 'integrations' ? 'page-heading-compact' : ''}`}
            >
              <div className="page-heading-main">
                {page === 'integrations' ? (
                  <p>{t('把指令发给 AI 助手，它会核实并保存配置。')}</p>
                ) : (
                  !batchMode && (
                    <div className="heading-stats">
                      <div className="segmented-control" role="group" aria-label={t('端口状态')}>
                        <button
                          type="button"
                          className="heading-stat-pill"
                          aria-pressed={portStatus === 'ALL'}
                          title={t('显示全部项目')}
                          onClick={() => setPortStatus('ALL')}
                        >
                          <Folder size={13} aria-hidden="true" />
                          <span>{page === 'favorites' ? t('已收藏') : t('本地项目')}</span>
                          <strong>{coreReady ? projectTotal : '—'}</strong>
                        </button>
                        <button
                          type="button"
                          className="heading-stat-pill listening-stat"
                          disabled={!lastRefresh}
                          aria-pressed={portStatus === 'LISTENING'}
                          data-listening={!!lastRefresh && listeningTotal > 0}
                          title={t('筛选正在监听的项目')}
                          onClick={() =>
                            setPortStatus((current) =>
                              current === 'LISTENING' ? 'ALL' : 'LISTENING',
                            )
                          }
                        >
                          <Activity size={13} aria-hidden="true" />
                          <span>{t('监听中')}</span>
                          <strong>{lastRefresh ? listeningTotal : '—'}</strong>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="heading-stat-pill text-button all-listeners"
                        disabled={!coreReady}
                        title={t('查看全部监听端口')}
                        onClick={() => navigate('ports')}
                      >
                        <Network size={13} aria-hidden="true" />
                        <span>{t('TCP 监听项')}</span>
                        <strong>{lastRefresh ? listenerCount : '—'}</strong>
                        <ChevronRight size={13} aria-hidden="true" />
                      </button>
                    </div>
                  )
                )}
              </div>
              {page !== 'integrations' && (
                <div className="heading-actions">
                  <button
                    className={`button secondary small ${refreshing ? 'loading' : ''}`}
                    aria-label={t('刷新')}
                    title={t('刷新')}
                    onClick={() => {
                      void refresh();
                      void refreshProjectOrder().then(refreshDrafts);
                    }}
                    disabled={!coreReady || refreshing}
                  >
                    <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
                    <span>{t('刷新')}</span>
                  </button>
                  <button
                    className="button primary small"
                    onClick={openScan}
                    disabled={!coreReady || batchBusy}
                  >
                    <Plus size={15} />
                    {t('扫描项目')}
                  </button>
                </div>
              )}
            </div>
          )}

          {page === 'settings' ? (
            <SettingsPage
              engineStatus={connectionLabel}
              globalShortcut={globalShortcut}
              atmosphere={atmosphere}
              diskPrefs={diskPrefs}
              appearance={appearance}
              changeAppearance={changeAppearance}
              appearanceStorageError={storageError}
              settings={settings}
              catalog={appCatalog}
              appsLoading={appsLoading}
              appsError={t(appsError)}
              chooseApp={chooseApp}
              refreshApps={refreshApps}
              disabled={!coreReady}
              onSave={async (s) => {
                await call('save_settings', { settings: s });
                setSettings(s);
                notify(t('设置已保存'));
              }}
            />
          ) : page === 'tasks' ? (
            <BackgroundTasks
              visible={coreReady && windowVisible && !offline}
              searchRef={searchRef}
              openProject={openProjectServices}
              notify={notify}
              report={report}
            />
          ) : page === 'disk' ? (
            <DiskUsage
              visible={coreReady && windowVisible && !offline}
              searchRef={searchRef}
              openProject={openProjectServices}
              notify={notify}
              report={report}
              prefs={diskPrefs.value}
              cachedReport={diskReport}
              volumeHint={diskVolume}
              onReport={(next) => {
                setDiskReport(next);
                if (next.volume) setDiskVolume(next.volume);
              }}
            />
          ) : page === 'integrations' ? (
            <AdvancedIntegrations
              report={report}
              notify={notify}
              visible={windowVisible && !scanOpen}
              saved={registrationSaved}
            />
          ) : page === 'services' ? (
            <section className="service-management">
              {servicesView === 'plans' ? (
                <WorkspacesPage
                  onRun={planActivity.track}
                  key={quickSequence}
                  graphId={tool && typeof tool === 'object' ? tool.planId : null}
                  showGraph={(id) => setTool(id ? { planId: id } : null)}
                  inspectService={inspectService}
                  quickTarget={quickTarget}
                  projects={projects}
                  disabled={!coreReady || offline || !windowVisible}
                  report={report}
                  notify={notify}
                />
              ) : (
                <ServicesPage
                  scan={openScan}
                  searchRef={searchRef}
                  key={quickSequence}
                  quickTarget={quickTarget}
                  navigationRequest={mainNavigation}
                  navigationHandled={navigationHandled}
                  projects={projects}
                  ports={ports}
                  portError={t(portError)}
                  lastRefresh={lastRefresh}
                  refreshingPorts={refreshing}
                  refreshPorts={refresh}
                  disabled={!coreReady || offline || !windowVisible}
                  projectId={serviceProjectId}
                  portServiceId={portReturn?.serviceId}
                  returnToPorts={portReturn ? () => setPage('ports') : undefined}
                  back={() => navigate('all')}
                  editProject={(project) => setEditor({ project })}
                  updateProject={update}
                  launchProject={launch}
                  inspectPort={(pid) => {
                    navigate('ports');
                    setPortFocus(pid);
                  }}
                  showAllServices={() => setServiceProjectId('')}
                  openIntegrations={() => navigate('integrations')}
                  onRun={trackRun}
                  report={report}
                  notify={notify}
                />
              )}
            </section>
          ) : (
            <>
              {portError && !offline && (
                <div className="error-banner" role="alert">
                  <span>
                    {t('监听状态不可用：')}
                    {t(portError)}
                  </span>
                  <button className="button small" onClick={() => void refresh()}>
                    {t('重试')}
                  </button>
                </div>
              )}
              {page === 'overview' ? (
                <Overview
                  shortcutGroups={shortcutGroups}
                  hasSession={sessions.tracking || sessions.history.length > 0}
                  restore={
                    <SessionButton
                      sessions={sessions}
                      open={() => setTool('restore')}
                      disabled={!toolsEnabled}
                    />
                  }
                  loading={native && (coreReady ? !snapshotLoaded : connectingCore)}
                  serviceViews={currentServices}
                  visible={windowVisible}
                  openTarget={openQuickTarget}
                  ports={servicePorts}
                  offline={offline}
                  stop={stopFromOverview}
                  busy={!toolsEnabled}
                  projects={projects}
                  lastRefresh={lastRefresh}
                  refreshing={refreshing}
                  ready={coreReady}
                  refresh={refresh}
                  searchRef={searchRef}
                  scan={openScan}
                  browseProjects={() => navigate('all')}
                  quickLaunch={() => setTool('launcher')}
                  inspect={(pid) => {
                    navigate('ports');
                    setPortFocus(pid);
                  }}
                  openProject={openProjectServices}
                />
              ) : page === 'ports' ? (
                <PortsPage
                  key={projectPort ? 'project' : 'all'}
                  initialPid={portFocus}
                  initialFilters={portReturn?.filters ?? projectPort?.filters}
                  backToProjects={
                    projectPort
                      ? () => {
                          setPortReturn(null);
                          setPortFocus(null);
                          setServiceProjectId('');
                          setPage(projectPort.page);
                        }
                      : undefined
                  }
                  openService={(detail, filters) => {
                    if (!detail.service_id || !detail.project_id) return;
                    setPortReturn({ serviceId: detail.service_id, filters });
                    setPortFocus(detail.pid);
                    setServiceProjectId(detail.project_id);
                    setServicesView('services');
                    setPage('services');
                  }}
                  openProject={launch}
                  ports={ports}
                  projects={projects}
                  searchRef={searchRef}
                  refresh={refresh}
                  lastRefresh={lastRefresh}
                  refreshing={refreshing}
                  snapshotError={t(portError)}
                  report={report}
                  notify={notify}
                  disabled={!coreReady}
                />
              ) : emptyLibrary ? (
                projects.length ? (
                  <EmptyState
                    icon={<Star size={32} />}
                    title={t('还没有收藏项目')}
                    description={t('在项目旁点星标，把常用项目放在这里。')}
                  >
                    <button className="button secondary" onClick={() => navigate('all')}>
                      {t('查看全部项目')}
                    </button>
                  </EmptyState>
                ) : (
                  <ProjectWelcome scan={openScan} />
                )
              ) : (
                <section className="projects-section">
                  <div className="project-toolbar">
                    <div className="search-field">
                      <Search size={17} />
                      <input
                        ref={searchRef}
                        aria-label={t('搜索项目')}
                        placeholder={t('搜索项目名称、路径或技术栈…')}
                        value={query}
                        disabled={batchBusy}
                        onChange={(e) => {
                          setSelectedProjectIds([]);
                          setQuery(e.target.value);
                        }}
                      />
                      {query ? (
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={t('清除搜索')}
                          disabled={batchBusy}
                          onClick={() => {
                            setSelectedProjectIds([]);
                            setQuery('');
                            searchRef.current?.focus();
                          }}
                        >
                          <X size={14} />
                        </button>
                      ) : (
                        <kbd>⌘ F</kbd>
                      )}
                    </div>
                    <div className="toolbar-controls">
                      <Select
                        aria-label={t('按技术栈筛选')}
                        value={filter}
                        disabled={batchBusy}
                        onValueChange={(value) => {
                          setSelectedProjectIds([]);
                          setFilter(value);
                        }}
                        options={[
                          { value: 'ALL', label: t('所有技术栈') },
                          ...Object.entries(typeNames).map(([value, label]) => ({ value, label })),
                        ]}
                      />
                      <div className="project-port-filter">
                        <label htmlFor="project-port-status">{t('端口状态')}</label>
                        <Select
                          id="project-port-status"
                          aria-label={t('按端口状态筛选')}
                          aria-describedby="project-port-hint"
                          value={portStatus}
                          disabled={batchBusy}
                          onValueChange={(value) => {
                            setSelectedProjectIds([]);
                            setPortStatus(value as PortStatus);
                          }}
                          options={[
                            { value: 'ALL', label: t('全部') },
                            {
                              value: 'LISTENING',
                              label: t('检测到服务监听'),
                              disabled: !lastRefresh,
                            },
                            {
                              value: 'NO_LISTENER',
                              label: t('未检测到服务监听'),
                              disabled: !lastRefresh,
                            },
                          ]}
                        />
                        <details className="project-filter-info">
                          <summary title={portFilterHint} aria-label={t('端口状态说明')}>
                            <Info size={14} aria-hidden="true" />
                          </summary>
                          <p id="project-port-hint" className="project-filter-hint">
                            {portFilterHint}
                          </p>
                        </details>
                      </div>
                      {categories.length > 0 && (
                        <Select
                          aria-label={t('按分类筛选')}
                          value={category === null ? 'all' : `category:${category}`}
                          disabled={batchBusy}
                          onValueChange={(value) => {
                            setSelectedProjectIds([]);
                            setCategory(value === 'all' ? null : value.slice('category:'.length));
                          }}
                          options={[
                            { value: 'all', label: t('全部分类') },
                            ...categories.map((value) => ({
                              value: `category:${value}`,
                              label: value,
                            })),
                          ]}
                        />
                      )}
                      <div className="view-toggle" aria-label={t('项目视图')}>
                        {(
                          [
                            { id: 'grid', icon: Grid2X2, label: t('卡片视图') },
                            { id: 'compact', icon: LayoutList, label: t('紧凑视图') },
                            { id: 'table', icon: Table2, label: t('表格视图') },
                          ] as const
                        ).map(({ id, icon: Icon, label }) => (
                          <button
                            key={id}
                            className={view === id ? 'active' : ''}
                            aria-label={label}
                            aria-pressed={view === id}
                            onClick={() => setPresentation((current) => ({ ...current, view: id }))}
                          >
                            <Icon size={17} />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {importedIds && (
                    <div className="section-line">
                      <span>{t('本次导入或更新的项目（{{0}}）', [importedIds.length])}</span>
                      <button className="text-button" onClick={() => setImportedIds(null)}>
                        {t('查看全部项目')}
                      </button>
                    </div>
                  )}
                  <div className="section-line">
                    {batchMode ? (
                      <div className="project-select-all">
                        <ProjectCheckbox
                          label={t('全选当前结果')}
                          checked={
                            filtered.length > 0 &&
                            filtered.every((item) => selectedProjectIds.includes(item.id))
                          }
                          mixed={
                            filtered.some((item) => selectedProjectIds.includes(item.id)) &&
                            !filtered.every((item) => selectedProjectIds.includes(item.id))
                          }
                          disabled={batchBusy || !filtered.length}
                          change={() => toggleProjects(filtered)}
                        />
                        <span>
                          {t('全选当前结果（')}
                          {filtered.length}）
                        </span>
                      </div>
                    ) : (
                      <div className="project-result-count">
                        {!coreReady
                          ? '—'
                          : filtered.length === projectTotal
                            ? projectTotal === 1
                              ? t('1 个项目')
                              : t('{{0}} 个项目', [projectTotal])
                            : `${filtered.length} / ${projectTotal}`}
                        {hasProjectFilters && filtered.length > 0 && (
                          <button
                            type="button"
                            className="text-button clear-filters"
                            onClick={clearProjectFilters}
                          >
                            {t('清除筛选')}
                          </button>
                        )}
                      </div>
                    )}
                    <div className="project-presentation-controls">
                      <button
                        type="button"
                        className="button secondary small"
                        disabled={!coreReady || batchBusy || (!batchMode && !filtered.length)}
                        aria-pressed={batchMode}
                        onClick={() => (batchMode ? endBatch() : setBatchMode(true))}
                      >
                        {batchMode ? t('退出多选') : t('批量分类')}
                      </button>
                      <Select
                        aria-label={t('项目分组方式')}
                        value={groupBy}
                        onValueChange={(value) =>
                          setPresentation((current) => ({
                            ...current,
                            groupBy: value as 'none' | 'category',
                          }))
                        }
                        options={[
                          { value: 'none', label: t('不分组') },
                          { value: 'category', label: t('按分类分组') },
                        ]}
                      />
                      <Select
                        aria-label={t('项目排序')}
                        value={sort}
                        onValueChange={(value) =>
                          setPresentation((current) => ({ ...current, sort: value as ProjectSort }))
                        }
                        options={[
                          { value: 'used', label: t('最近使用') },
                          { value: 'recent', label: t('最近添加') },
                          { value: 'name', label: t('名称排序') },
                        ]}
                      />
                    </div>
                  </div>
                  {batchMode && (
                    <>
                      <ProjectBatchBar
                        ids={selectedProjectIds}
                        categories={categories}
                        busy={batchBusy}
                        setBusy={setBatchBusy}
                        clear={() => setSelectedProjectIds([])}
                        notify={notify}
                        updated={(values, completed) => {
                          if (values) setProjects(values);
                          setSelectedProjectIds((current) =>
                            current.filter(
                              (id) =>
                                !completed.has(id) &&
                                (!values || values.some((item) => item.id === id)),
                            ),
                          );
                        }}
                      />
                    </>
                  )}
                  <div
                    className="project-results"
                    ref={projectResults}
                    role="region"
                    aria-label={t('项目列表')}
                    tabIndex={0}
                    data-empty={filtered.length === 0}
                  >
                    {filtered.length === 0 ? (
                      <EmptyState
                        icon={<Search size={28} />}
                        title={
                          !coreReady
                            ? connectingCore
                              ? t('正在读取项目库')
                              : t('项目库暂不可用')
                            : portStatus !== 'ALL' && !lastRefresh
                              ? t('端口状态暂不可用')
                              : t('没有找到匹配的项目')
                        }
                        description={
                          !coreReady
                            ? t('连接成功后会显示已保存的项目；已有档案不会被清空。')
                            : portStatus !== 'ALL' && !lastRefresh
                              ? t(
                                  '无法判断项目是否存在监听端口，请重试读取，或将端口状态切回“全部”。',
                                )
                              : t('试试其他关键词，或调整项目筛选条件。')
                        }
                      >
                        {coreReady && hasProjectFilters && (
                          <button
                            className="button secondary small"
                            disabled={batchBusy}
                            onClick={clearProjectFilters}
                          >
                            {t('清除筛选')}
                          </button>
                        )}
                      </EmptyState>
                    ) : isGrouped ? (
                      <div className="project-groups">
                        {projectGroups.map(([name, items]) => {
                          const collapsed = (
                            query ? searchCollapsedCategories : collapsedCategories
                          ).includes(name);
                          const id = `project-group-${encodeURIComponent(name)}`;
                          return (
                            <section className="project-group" key={name}>
                              <h2 className="project-group-heading">
                                {batchMode && (
                                  <ProjectCheckbox
                                    label={t('选择{{0}}组', [name || t('未分类')])}
                                    checked={items.every((item) =>
                                      selectedProjectIds.includes(item.id),
                                    )}
                                    mixed={
                                      items.some((item) => selectedProjectIds.includes(item.id)) &&
                                      !items.every((item) => selectedProjectIds.includes(item.id))
                                    }
                                    disabled={batchBusy}
                                    change={() => toggleProjects(items)}
                                  />
                                )}
                                <button
                                  type="button"
                                  aria-expanded={!collapsed}
                                  aria-controls={id}
                                  onClick={() => {
                                    const toggle = (items: string[]) =>
                                      items.includes(name)
                                        ? items.filter((item) => item !== name)
                                        : [...items, name];
                                    if (query) setSearchCollapsedCategories(toggle);
                                    else
                                      setPresentation((current) => ({
                                        ...current,
                                        collapsedCategories: toggle(current.collapsedCategories),
                                      }));
                                  }}
                                >
                                  <ChevronRight
                                    size={15}
                                    className={collapsed ? '' : 'group-expanded'}
                                  />
                                  <span>{name || t('未分类')}</span>
                                  <span className="subtle-count">{items.length}</span>
                                </button>
                              </h2>
                              <div id={id} hidden={collapsed}>
                                {renderProjects(items)}
                              </div>
                            </section>
                          );
                        })}
                      </div>
                    ) : (
                      renderProjects(filtered)
                    )}
                  </div>
                  {presentationStorageError && (
                    <footer className="workspace-footer">
                      <span role="status">
                        <span className="status-dot inactive" />
                        {t('展示选择已生效，但无法记住；重开后可能恢复默认。')}
                      </span>
                    </footer>
                  )}
                </section>
              )}
            </>
          )}
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Info size={17} />
          {t(toast)}
        </div>
      )}
      {scanOpen && (
        <ScanModal
          visible={windowVisible}
          saved={registrationSaved}
          settings={settings}
          close={() => setScanOpen(false)}
          notify={notify}
          report={report}
          registered={(project) => {
            storeProject(project);
            navigate('services');
            setServiceProjectId(project.id);
            setScanOpen(false);
            setPorts([]);
            setLastRefresh(null);
            void refresh();
            notify(t('项目目录已登记'));
          }}
          imported={(p, paths) => {
            refreshDrafts();
            setProjects(p);
            const selectedPaths = new Set(paths);
            const imported = p.filter((item) => selectedPaths.has(item.canonical_path));
            if (imported.length === 1) {
              navigate('services');
              setServiceProjectId(imported[0].id);
            } else {
              navigate('all');
              setImportedIds(imported.map((item) => item.id));
            }
            setScanOpen(false);
            setPorts([]);
            setLastRefresh(null);
            void refresh();
            notify(t('项目已导入本地工作台'));
          }}
        />
      )}
      {editing && (
        <ProjectModal
          key={editing.id}
          focusLinks={editor?.focusLinks}
          project={projects.find((project) => project.id === editing.id) ?? editing}
          pageChanged={(updated) =>
            setProjects((current) =>
              current.map((project) =>
                project.id === updated.id
                  ? { ...project, pages: updated.pages, updated_at: updated.updated_at }
                  : project,
              ),
            )
          }
          categories={categories}
          catalog={appCatalog}
          appsLoading={appsLoading}
          appsError={t(appsError)}
          chooseApp={chooseApp}
          refreshApps={refreshApps}
          close={() => setEditor(null)}
          launch={launch}
          openLink={openProjectLink}
          save={async (p) => {
            await saveProject(p, editing);
            setEditor(null);
            notify(t('项目档案已保存'));
          }}
          remove={() => {
            setRemoving(editing);
            setEditor(null);
          }}
          notify={notify}
        />
      )}
      {removing && (
        <RemoveProjectDialog
          project={removing}
          close={() => setRemoving(null)}
          removed={() => {
            setProjects((values) => values.filter((item) => item.id !== removing.id));
            setRemoving(null);
            if (serviceProjectId === removing.id) navigate('all');
            notify(t('项目档案已移除'));
          }}
        />
      )}
    </div>
  );
}

function RemoveProjectDialog({
  project,
  close,
  removed,
}: {
  project: Project;
  close: () => void;
  removed: () => void;
}) {
  const [affected, setAffected] = useState<ServiceDefinition[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const read = useCallback(
    async () =>
      (await call<ServiceView[]>('list_services'))
        .map((view) => view.definition)
        .filter((d) => d.project_id === project.id),
    [project.id],
  );
  const load = useCallback(async () => {
    setError('');
    try {
      setAffected(await read());
    } catch (e) {
      setError(errorText(e));
    }
  }, [read]);
  useEffect(() => {
    void load();
  }, [load]);
  async function confirm() {
    if (!affected || busy) return;
    setBusy(true);
    setError('');
    try {
      const latest = await read();
      if (
        latest.length !== affected.length ||
        latest.some((d) => !affected.some((old) => old.id === d.id && old.revision === d.revision))
      ) {
        setAffected(latest);
        setError(t('服务配置已变化，请重新核对。'));
        return;
      }
      await call('remove_project', {
        id: project.id,
        expectedServiceRevisions: Object.fromEntries(affected.map((d) => [d.id, d.revision])),
      });
      removed();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={t('移除项目档案？')}
      subtitle={t('仅移除 DevNook 中的记录，项目目录和源码会保留。')}
      className="project-removal"
      busy={busy}
      close={close}
    >
      <div className="modal-body form-stack">
        <div className="removal-identity">
          <ProjectGlyph type={project.project_type} />
          <div>
            <strong>{project.name}</strong>
            <code>{project.canonical_path}</code>
          </div>
        </div>
        {affected ? (
          <>
            <strong>{t('将归档 {{0}} 个服务配置', [affected.length])}</strong>
            {affected.length > 0 && (
              <>
                <ul>
                  {affected.map((service) => (
                    <li key={service.id}>
                      {service.name} · <code>{service.working_directory}</code>
                    </li>
                  ))}
                </ul>
                <p>{t('重新导入同一目录会创建新档案，已归档的服务配置需要重新登记。')}</p>
              </>
            )}
          </>
        ) : (
          !error && <p>{t('正在读取关联服务…')}</p>
        )}
        {error && (
          <p role="alert" className="error-text">
            {t(error)}
          </p>
        )}
      </div>
      <div className="modal-actions">
        <button className="button secondary" disabled={busy} onClick={close}>
          {t('取消')}
        </button>
        {!affected && error && (
          <button className="button secondary" onClick={() => void load()}>
            {t('重试')}
          </button>
        )}
        <button
          className="button danger"
          disabled={!affected || busy}
          onClick={() => void confirm()}
        >
          {t('移除档案')}
        </button>
      </div>
    </Modal>
  );
}

function ProjectModal({
  project,
  focusLinks,
  pageChanged,
  categories,
  catalog,
  appsLoading,
  appsError,
  chooseApp,
  refreshApps,
  close,
  save,
  launch,
  openLink,
  remove,
  notify,
}: {
  project: Project;
  focusLinks?: boolean;
  pageChanged: (project: Project) => void;
  categories: string[];
  catalog: DevelopmentApps | null;
  appsLoading: boolean;
  appsError: string;
  chooseApp: () => Promise<DevelopmentApp | null>;
  refreshApps: () => Promise<void>;
  close: () => void;
  save: (p: Project) => Promise<void>;
  launch: (p: Project, target?: string) => Promise<void>;
  openLink: (p: Project, kind: ProjectLinkKind) => Promise<void>;
  remove: () => void;
  notify: (s: string) => void;
}) {
  const [edit, setEdit] = useState(project);
  const customSection = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusLinks) return;
    const section = customSection.current;
    section?.scrollIntoView({ block: 'center' });
    section?.querySelector('input')?.focus({ preventScroll: true });
  }, [focusLinks]);
  const [busy, setBusy] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [failure, setFailure] = useState('');
  const [alternatives, setAlternatives] = useState<DetectedProjectLinks>({});
  const [linkNote, setLinkNote] = useState('');
  async function detectLinks() {
    if (busy || detecting) return;
    setFailure('');
    setLinkNote('');
    setAlternatives({});
    setDetecting(true);
    try {
      const detected = await call<DetectedProjectLinks>('detect_project_links', {
        projectId: project.id,
      });
      const { fill, alternatives } = linkSuggestions(edit, detected);
      setEdit((current) => ({ ...current, ...fill }));
      setAlternatives(alternatives);
      setLinkNote(
        !detected.repo_url && !detected.homepage_url
          ? t('未在本地配置中检测到仓库或主页地址')
          : Object.keys(fill).length
            ? t('已填入空白项，保存后生效')
            : Object.keys(alternatives).length
              ? t('检测到其他地址，可选择替换')
              : t('当前地址与检测结果一致'),
      );
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setDetecting(false);
    }
  }
  return (
    <Modal
      className="project-editor"
      busy={busy}
      title={t('编辑项目')}
      subtitle={t('整理项目偏好，源目录保持原样。')}
      close={close}
    >
      <div className="project-editor-content">
        <form
          id="project-preferences"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || detecting) return;
            setFailure('');
            setBusy(true);
            try {
              await save({ ...edit, category: edit.category.trim() });
            } catch (e) {
              setFailure(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="modal-body form-stack">
            <label>
              {t('项目名称')}
              <input
                required
                maxLength={160}
                disabled={busy}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </label>
            <div className="project-location">
              <span>{t('项目路径')}</span>
              <div className="path-with-copy">
                <code>{project.canonical_path}</code>
                <CopyButton
                  text={project.canonical_path}
                  done={() => {
                    setFailure('');
                    notify(t('路径已复制'));
                  }}
                  failed={(e) => setFailure(errorText(e))}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="form-field">
                <label htmlFor="project-ide">{t('默认开发应用')}</label>
                <AppSelect
                  id="project-ide"
                  value={edit.default_ide}
                  preference={catalog?.project_defaults[project.id]}
                  apps={catalog?.apps || []}
                  onChange={(default_ide) => setEdit({ ...edit, default_ide })}
                  choose={chooseApp}
                  refresh={refreshApps}
                  busy={appsLoading}
                  disabled={busy}
                />
                {appsError && (
                  <span className="field-hint" role="alert">
                    {t(appsError)}
                  </span>
                )}
              </div>
              <div className="form-field">
                <label htmlFor="project-category">{t('分类')}</label>
                <CategoryPicker
                  id="project-category"
                  value={edit.category}
                  categories={categories}
                  change={(category) => setEdit({ ...edit, category })}
                  disabled={busy}
                />
              </div>
            </div>
            <div className="project-links-section">
              <div className="project-links-header">
                <span>{t('外部链接')}</span>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || detecting}
                  onClick={() => void detectLinks()}
                >
                  <RefreshCw size={13} className={detecting ? 'spin' : ''} />
                  {detecting ? t('正在检测…') : t('从本地检测')}
                </button>
              </div>
              {linkNote && <small role="status">{linkNote}</small>}
              {linkFields.map((field) => {
                const repo = field === 'repo_url';
                const id = repo ? 'project-repo-url' : 'project-homepage-url';
                const value = edit[field]?.trim() ?? '';
                const changed = value !== (project[field] ?? '');
                const openLabel = repo ? t('打开代码仓库') : t('打开成品主页');
                const suggestion = alternatives[field];
                return (
                  <div className="project-link-field" key={field}>
                    <label htmlFor={id}>{repo ? t('代码仓库地址') : t('成品 / 主页地址')}</label>
                    <div className="project-link-input-row">
                      <input
                        id={id}
                        type="url"
                        maxLength={2048}
                        placeholder="https://..."
                        disabled={busy || detecting}
                        value={edit[field] ?? ''}
                        onChange={(e) => {
                          setEdit({ ...edit, [field]: e.target.value });
                          setLinkNote('');
                        }}
                      />
                      {value && (
                        <CopyButton
                          text={value}
                          label={repo ? t('复制仓库地址') : t('复制主页地址')}
                          done={() => {
                            setFailure('');
                            notify(t('链接已复制'));
                          }}
                          failed={(e) => setFailure(errorText(e))}
                        />
                      )}
                      <button
                        type="button"
                        className="icon-button"
                        title={changed ? t('请先保存更改后再打开') : openLabel}
                        aria-label={openLabel}
                        disabled={busy || detecting || !value || changed}
                        onClick={() => void openLink(project, repo ? 'REPO' : 'HOMEPAGE')}
                      >
                        {repo ? <GitBranch size={16} /> : <ExternalLink size={16} />}
                      </button>
                    </div>
                    {suggestion && suggestion !== value && (
                      <div className="project-link-suggestion">
                        <span>{suggestion}</span>
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy || detecting}
                          onClick={() => {
                            setEdit({ ...edit, [field]: suggestion });
                            setLinkNote('');
                          }}
                        >
                          {repo ? t('替换仓库地址') : t('替换主页地址')}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div ref={customSection} className="project-links-section custom-links">
              <div className="project-links-header">
                <span>{t('自定义链接')}</span>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    setEdit({
                      ...edit,
                      custom_links: [...(edit.custom_links ?? []), { id: '', name: '', url: '' }],
                    });
                  }}
                >
                  <Plus size={14} />
                  {t('添加链接')}
                </button>
              </div>
              {!edit.custom_links?.length && (
                <small>{t('添加部署、设计稿或商店后台，可用 ⌘K 搜索。')}</small>
              )}
              {edit.custom_links?.map((link, index) => {
                const updateField = (field: 'name' | 'url', value: string) =>
                  setEdit({
                    ...edit,
                    custom_links: edit.custom_links?.map((item, i) =>
                      i === index ? { ...item, [field]: value } : item,
                    ),
                  });
                const saved = project.custom_links?.find((item) => item.id === link.id);
                const unchanged = saved && saved.url === link.url.trim();
                return (
                  <div key={link.id || 'new-' + index} className="custom-link-row">
                    <input
                      required
                      autoFocus={!link.id}
                      maxLength={60}
                      disabled={busy}
                      aria-label={t('链接名称 {{0}}', [index + 1])}
                      placeholder={t('名称，如部署')}
                      value={link.name}
                      onChange={(e) => updateField('name', e.target.value)}
                    />
                    <input
                      type="url"
                      required
                      maxLength={2048}
                      disabled={busy}
                      aria-label={t('链接地址 {{0}}', [index + 1])}
                      placeholder="https://..."
                      value={link.url}
                      onChange={(e) => updateField('url', e.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-button"
                      disabled={busy || !unchanged}
                      title={unchanged ? t('打开链接') : t('请先保存更改后再打开')}
                      aria-label={t('打开链接 {{0}}', [link.name || index + 1])}
                      onClick={() => void openLink(project, { CUSTOM: link.id })}
                    >
                      <ExternalLink size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={busy}
                      title={t('移除链接')}
                      aria-label={t('移除链接 {{0}}', [link.name || index + 1])}
                      onClick={() =>
                        setEdit({
                          ...edit,
                          custom_links: edit.custom_links?.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                disabled={busy}
                checked={edit.is_favorite}
                onChange={(e) => setEdit({ ...edit, is_favorite: e.target.checked })}
              />
              {t('收藏这个项目')}
            </label>
            <div className="project-shortcuts">
              <button type="button" className="button secondary" onClick={() => void launch(edit)}>
                <Code2 size={16} />
                {t('打开开发应用')}
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => void launch(project, 'FINDER')}
              >
                <FolderOpen size={16} />
                Finder
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => void launch(project, 'TERMINAL')}
              >
                <SquareTerminal size={16} />
                {t('终端')}
              </button>
            </div>
          </div>
        </form>
        <ProjectPagesEditor project={project} changed={pageChanged} notify={notify} />
      </div>
      {failure && (
        <div className="project-edit-error" role="alert">
          {t(failure)}
        </div>
      )}
      <div className="modal-actions">
        <button type="button" className="text-button danger-text" disabled={busy} onClick={remove}>
          <Trash2 size={14} />
          {t('移除档案')}
        </button>
        <span className="flex-spacer" />
        <button type="button" className="button secondary" disabled={busy} onClick={close}>
          {t('取消')}
        </button>
        <button
          type="submit"
          form="project-preferences"
          className="button primary"
          disabled={busy || detecting}
        >
          {busy ? t('正在保存…') : t('保存更改')}
        </button>
      </div>
    </Modal>
  );
}

function PortsPage({
  initialPid,
  initialFilters,
  backToProjects,
  openService,
  openProject,
  ports,
  projects,
  searchRef,
  refresh,
  lastRefresh,
  refreshing,
  snapshotError,
  report,
  notify,
  disabled,
}: {
  initialPid: number | null;
  initialFilters?: PortSearchOptions;
  backToProjects?: () => void;
  openService: (detail: ProcessDetail, filters: PortSearchOptions) => void;
  openProject: (project: Project) => Promise<void>;
  ports: PortBinding[];
  projects: Project[];
  searchRef: React.RefObject<HTMLInputElement | null>;
  refresh: () => Promise<void>;
  lastRefresh: Date | null;
  refreshing: boolean;
  snapshotError: string;
  report: (e: unknown) => void;
  notify: (s: string) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState(initialFilters?.query ?? '');
  const [selected, setSelected] = useState<number | null>(initialPid);
  const [inspected, setDetail] = useState<ProcessDetail | null>(null);

  const [loading, setLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [stop, setStop] = useState<StopPreview | null>(null);
  const [pidInput, setPidInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<PortSearchOptions['scope']>(
    initialFilters?.scope || 'ALL',
  );
  const [projectFilter, setProjectFilter] = useState(initialFilters?.project || 'ALL');
  const [family, setFamily] = useState(initialFilters?.family || 'ALL');
  const [runtime, setRuntime] = useState(initialFilters?.runtime || 'ALL');
  const [kind, setKind] = useState(initialFilters?.kind || 'ALL');
  const [source, setSource] = useState(initialFilters?.source || 'ALL');
  const [moreFilters, setMoreFilters] = useState(initialFilters?.more || false);
  const requestRef = useRef(0);
  const choose = useCallback(async (pid: number) => {
    const request = ++requestRef.current;
    setDetail(null);
    setLoading(true);
    setDetailError('');
    try {
      const value = await call<ProcessDetail>('inspect_process', { pid });
      if (request === requestRef.current) setDetail(value);
    } catch (e) {
      if (request === requestRef.current) setDetailError(errorText(e));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    setSelected(initialPid);
  }, [initialPid]);
  const hasSnapshot = !disabled && !snapshotError && lastRefresh !== null;
  const allRows = portRows(ports);
  const managedCount = allRows.filter((p) => p.source === 'DEVNOOK').length;
  const projectCount = allRows.filter(
    (p) => p.source !== 'DEVNOOK' && p.project_id !== null,
  ).length;
  const systemCount = allRows.filter((p) => p.source !== 'DEVNOOK' && p.project_id === null).length;

  const scopedPorts = ports.filter((p) => {
    if (scopeFilter === 'MANAGED') return p.source === 'DEVNOOK';
    if (scopeFilter === 'PROJECT') return p.source !== 'DEVNOOK' && p.project_id !== null;
    if (scopeFilter === 'SYSTEM') return p.source !== 'DEVNOOK' && p.project_id === null;
    return true;
  });

  const visible = filterPortBindings(scopedPorts, projects, {
    query,
    project: projectFilter,
    family,
    runtime,
    kind,
    source,
  });
  const rows = portRows(visible);
  const total = allRows.length;
  const advancedCount = [runtime, kind, source].filter((v) => v !== 'ALL').length;

  const hasFilters =
    !!query ||
    scopeFilter !== 'ALL' ||
    projectFilter !== 'ALL' ||
    family !== 'ALL' ||
    advancedCount > 0;
  const selectedBindings = ports.filter((p) => p.pid === selected);
  const bindingKey = JSON.stringify(
    selectedBindings
      .map((p) => [p.port, p.address, p.family, p.source, p.service_id, p.project_id])
      .sort(),
  );
  const listening = selectedBindings.length > 0;
  const filteredOut = listening && !rows.some((row) => row.pid === selected);
  const detail = !filteredOut && inspected?.pid === selected ? inspected : null;
  const inspector = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (inspector.current) inspector.current.scrollTop = 0;
  }, [selected]);
  useEffect(() => {
    if (filteredOut) {
      setSelected(null);
      setDetailError('');
      setLoading(false);
    } else if (selected !== null && hasSnapshot && listening) void choose(selected);
    else setDetail(null);
    return () => {
      requestRef.current++;
    };
  }, [selected, hasSnapshot, listening, filteredOut, bindingKey, choose]);
  const selectionStatus =
    selected === null
      ? ''
      : !hasSnapshot
        ? snapshotError
          ? t('监听快照读取失败，暂时无法核对所选进程。')
          : t('等待监听快照')
        : !listening
          ? t('最新快照未发现此 PID 的 TCP 监听。')
          : '';
  const linkedProject = projects.find(
    (p) => p.id === detail?.project_id && selectedBindings.some((b) => b.project_id === p.id),
  );
  const linkedService =
    detail?.source === 'DEVNOOK' &&
    detail.service_id &&
    selectedBindings.some((b) => b.source === 'DEVNOOK' && b.service_id === detail.service_id);
  const nameOf = (id: string | null) => projects.find((p) => p.id === id)?.name || t('未关联项目');
  function selectScope(next: 'ALL' | 'MANAGED' | 'PROJECT' | 'SYSTEM') {
    setScopeFilter(next);
    if (next === 'MANAGED') {
      if (source === 'OBSERVED') setSource('ALL');
      if (projectFilter === 'EXTERNAL') setProjectFilter('ALL');
    } else if (next === 'PROJECT') {
      if (source === 'DEVNOOK') setSource('ALL');
      if (projectFilter === 'EXTERNAL') setProjectFilter('ALL');
    } else if (next === 'SYSTEM') {
      if (source === 'DEVNOOK') setSource('ALL');
      if (projectFilter !== 'ALL' && projectFilter !== 'EXTERNAL') setProjectFilter('ALL');
    }
  }
  return (
    <section className="ports-section">
      <header className="ports-header">
        <div className="ports-heading">
          {backToProjects && (
            <button
              type="button"
              className="button secondary small ports-back"
              aria-label={t('返回项目列表')}
              title={t('返回项目列表')}
              onClick={backToProjects}
            >
              <ArrowLeft size={14} />
              <span>{t('返回项目列表')}</span>
            </button>
          )}
          <p className="ports-result-count" role="status">
            {t('当前结果')} <strong>{hasSnapshot ? rows.length : '—'}</strong> {t('/ 总数')}{' '}
            <strong>{hasSnapshot ? total : '—'}</strong>
          </p>
          {hasFilters && (
            <button
              className="text-button clear-filters"
              onClick={() => {
                setQuery('');
                setScopeFilter('ALL');
                setProjectFilter('ALL');
                setFamily('ALL');
                setRuntime('ALL');
                setKind('ALL');
                setSource('ALL');
              }}
            >
              {t('清除筛选')}
            </button>
          )}
        </div>
        <div className="ports-header-actions">
          <span className="ports-updated">
            {disabled
              ? t('等待本地引擎就绪')
              : refreshing
                ? hasSnapshot
                  ? t('正在刷新 · 上次更新于 ')
                  : t('正在读取快照…')
                : hasSnapshot
                  ? t('更新于 ')
                  : snapshotError
                    ? t('读取失败，更新时间不可用')
                    : t('尚未读取系统快照')}
            {hasSnapshot && (
              <time dateTime={lastRefresh.toISOString()}>
                {lastRefresh.toLocaleTimeString(dateLocale(), { hour12: false })}
              </time>
            )}
          </span>
          <button
            type="button"
            className={`button secondary small ${refreshing ? 'loading' : ''}`}
            onClick={() => void refresh()}
            disabled={disabled || refreshing}
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            {t('刷新')}
          </button>
        </div>
      </header>
      <div
        className="port-scope-tabs segmented-control"
        role="group"
        aria-label={t('快捷分类筛选')}
      >
        <button
          type="button"
          aria-pressed={scopeFilter === 'ALL'}
          className="port-scope-tab"
          onClick={() => selectScope('ALL')}
        >
          {t('全部')} <span className="tab-count">{hasSnapshot ? total : '—'}</span>
        </button>
        <button
          type="button"
          aria-pressed={scopeFilter === 'MANAGED'}
          className="port-scope-tab"
          onClick={() => selectScope('MANAGED')}
        >
          {t('DevNook 托管')} <span className="tab-count">{hasSnapshot ? managedCount : '—'}</span>
        </button>
        <button
          type="button"
          aria-pressed={scopeFilter === 'PROJECT'}
          className="port-scope-tab"
          onClick={() => selectScope('PROJECT')}
        >
          {t('项目关联')} <span className="tab-count">{hasSnapshot ? projectCount : '—'}</span>
        </button>
        <button
          type="button"
          aria-pressed={scopeFilter === 'SYSTEM'}
          className="port-scope-tab"
          onClick={() => selectScope('SYSTEM')}
        >
          {t('系统与未关联')} <span className="tab-count">{hasSnapshot ? systemCount : '—'}</span>
        </button>
      </div>
      <div className="ports-toolbar">
        <div className="search-field">
          <Search size={16} />
          <input
            ref={searchRef}
            placeholder={t('搜索端口、PID、命令或项目路径…')}
            aria-label={t('搜索端口')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query ? (
            <button
              type="button"
              className="icon-button"
              aria-label={t('清除搜索')}
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          ) : (
            <kbd>⌘ F</kbd>
          )}
        </div>
        <Select
          aria-label={t('按项目筛选端口')}
          value={projectFilter}
          onValueChange={setProjectFilter}
          options={[
            { value: 'ALL', label: t('所有项目') },
            { value: 'EXTERNAL', label: t('未关联项目') },
            ...projects.map((project) => ({ value: project.id, label: project.name })),
          ]}
        />
        <Select
          aria-label={t('按地址族筛选')}
          value={family}
          onValueChange={setFamily}
          options={[
            { value: 'ALL', label: 'IPv4 / IPv6' },
            { value: 'IPv4', label: 'IPv4' },
            { value: 'IPv6', label: 'IPv6' },
          ]}
        />
        <button
          className="button secondary small ports-filter-toggle"
          aria-expanded={moreFilters}
          aria-controls="ports-advanced-filters"
          onClick={() => setMoreFilters((value) => !value)}
        >
          <Settings2 size={14} />
          {t('更多筛选')}
          {advancedCount ? ` · ${advancedCount}` : ''}
        </button>
      </div>
      {moreFilters && (
        <div className="ports-advanced-filters" id="ports-advanced-filters">
          <Select
            aria-label={t('按运行时筛选')}
            value={runtime}
            onValueChange={setRuntime}
            options={runtimeOptions.map((option) => ({ ...option, label: t(option.label) }))}
          />
          <Select
            aria-label={t('按进程类型筛选')}
            value={kind}
            onValueChange={setKind}
            options={[
              { value: 'ALL', label: t('全部进程类型') },
              { value: 'SERVICE', label: t('服务') },
              { value: 'DEVELOPMENT_TOOL', label: t('开发工具') },
              { value: 'UNKNOWN', label: t('用途未知') },
            ]}
          />
          <Select
            aria-label={t('按启动来源筛选')}
            value={source}
            onValueChange={setSource}
            options={[
              { value: 'ALL', label: t('全部启动来源') },
              { value: 'DEVNOOK', label: t('DevNook 托管') },
              { value: 'OBSERVED', label: t('外部发现') },
            ]}
          />
          <span className="field-hint">
            {t('运行时按进程名分组；未核验的启动工具统一归为外部。')}
          </span>
        </div>
      )}
      <p className="ports-count-hint">
        {t('按 PID + 端口计数，IPv4 / IPv6 与多地址合并；含系统和开发工具。')}
      </p>
      <div className="ports-workspace">
        {rows.length > 0 && (
          <div className="port-list" role="region" aria-label={t('TCP 监听端口列表')} tabIndex={0}>
            <div className="port-list-header">
              <span>{t('TCP 监听项')}</span>
            </div>
            {rows.map((p) => (
              <button
                key={`${p.pid}:${p.port}`}
                className={`port-row ${selected === p.pid ? 'selected' : ''}`}
                aria-pressed={selected === p.pid}
                data-color={projectColor(p.project_id)}
                onClick={() => (selected === p.pid ? void choose(p.pid) : setSelected(p.pid))}
              >
                <div className="port-number">
                  <span className="status-dot" aria-hidden="true" />
                  <strong className="port-chip">:{p.port}</strong>
                  <span className="port-process">{p.name}</span>
                  <span
                    className={`source-label ${p.source === 'DEVNOOK' ? 'managed' : 'external'}`}
                  >
                    {p.source === 'DEVNOOK' ? t('托管') : t('外部')}
                  </span>
                </div>
                <div className="port-meta">
                  <span>{nameOf(p.project_id)}</span>
                  <span>{p.dualStack ? 'IPv4 / IPv6' : p.family}</span>
                  <span>PID {p.pid}</span>
                </div>
              </button>
            ))}
          </div>
        )}
        <div
          className="process-panel"
          ref={inspector}
          role="region"
          aria-label={t('进程详情')}
          tabIndex={0}
        >
          {selectionStatus ? (
            <div className="process-placeholder" role="status">
              <Unplug size={29} />
              <p>{selectionStatus}</p>
              <button
                className="button secondary"
                disabled={disabled || refreshing}
                onClick={() => void refresh()}
              >
                {t('刷新')}
              </button>
            </div>
          ) : loading ? (
            <div className="process-placeholder">
              <LoaderCircle className="spin" size={26} />
              <p>{t('正在读取进程详情…')}</p>
            </div>
          ) : detailError ? (
            <div className="process-placeholder">
              <Unplug size={29} />
              <p>{t(detailError)}</p>
              {selected && (
                <button className="button secondary" onClick={() => void choose(selected)}>
                  {t('重新读取')}
                </button>
              )}
            </div>
          ) : !detail && !rows.length ? (
            <div className="process-placeholder" role="status">
              {hasFilters && hasSnapshot ? (
                <Search size={28} />
              ) : (
                <Network size={30} strokeWidth={1.4} />
              )}
              <h3>
                {disabled
                  ? t('等待本地引擎就绪')
                  : snapshotError
                    ? t('监听快照读取失败，请重试')
                    : !hasSnapshot
                      ? t('等待监听快照')
                      : hasFilters
                        ? t('没有匹配的监听端口')
                        : t('未检测到 TCP 监听')}
              </h3>
              {hasSnapshot && (
                <p>
                  {hasFilters
                    ? t('试试其他关键词，或清除端口筛选。')
                    : t('服务开始监听后，端口和进程会自动出现在这里。')}
                </p>
              )}
            </div>
          ) : !detail ? (
            <div className="process-placeholder">
              <div className="process-placeholder-icon">
                <SquareTerminal size={32} strokeWidth={1.2} />
              </div>
              <h3>{t('选择监听端口')}</h3>
              <p>{t('查看进程、工作目录与项目归属。')}</p>
              <span className="read-only-note">
                <ShieldCheck size={13} />
                {t('未知进程默认只读')}
              </span>
            </div>
          ) : (
            <>
              <div className="process-panel-heading">
                <span className="process-avatar">
                  <SquareTerminal size={21} />
                </span>
                <div className="process-identity">
                  <h2>
                    <span className="process-name" title={detail.name}>
                      {detail.name}
                    </span>
                    <span>PID {detail.pid}</span>
                  </h2>
                  <div>
                    <Folder size={13} />
                    <span className="process-project" title={nameOf(detail.project_id)}>
                      {nameOf(detail.project_id)}
                    </span>
                    <span>· {detail.source === 'DEVNOOK' ? t('DevNook 托管') : t('外部发现')}</span>
                  </div>
                </div>
                <button
                  className="icon-button"
                  aria-label={t('刷新进程详情')}
                  onClick={() => void choose(detail.pid)}
                >
                  <RefreshCw size={16} />
                </button>
              </div>
              {(linkedService || linkedProject) && (
                <div className="service-actions">
                  {linkedService && (
                    <button
                      className="button primary small"
                      onClick={() =>
                        openService(detail, {
                          query,
                          scope: scopeFilter,
                          project: projectFilter,
                          family,
                          runtime,
                          kind,
                          source,
                          more: moreFilters,
                        })
                      }
                    >
                      <SquareTerminal size={14} />
                      {t('查看服务与日志')}
                    </button>
                  )}
                  {linkedProject && (
                    <button
                      className="button secondary small"
                      onClick={() => void openProject(linkedProject)}
                    >
                      <FolderOpen size={14} />
                      {t('用默认应用打开项目')}
                    </button>
                  )}
                </div>
              )}
              <div className="process-binding-tags" data-color={projectColor(detail.project_id)}>
                {detail.bindings.map((b, i) => {
                  const address = listenerAddress(b);
                  const label = t('复制监听地址 {{0}}', [address]);
                  return (
                    <button
                      type="button"
                      key={`${b.family}:${address}:${i}`}
                      aria-label={label}
                      title={label}
                      onClick={async () => {
                        try {
                          if (!navigator.clipboard)
                            throw new Error(t('无法访问剪贴板，请手动选择文字复制。'));
                          await navigator.clipboard.writeText(address);
                          notify(t('监听地址已复制'));
                        } catch (error) {
                          report(error);
                        }
                      }}
                    >
                      <span className="status-dot" />
                      <code>{address}</code>
                      <small>{b.family}</small>
                      <Copy size={12} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
              <dl className="process-fields">
                <div>
                  <dt>{t('启动命令')}</dt>
                  <dd>
                    <ProcessCommand
                      key={detail.fingerprint}
                      command={detail.command}
                      notify={notify}
                      report={report}
                    />
                  </dd>
                </div>
                <div>
                  <dt>{t('工作目录')}</dt>
                  <dd>
                    <code>{detail.cwd || t('不可访问或权限不足')}</code>
                  </dd>
                </div>
                <div>
                  <dt>{t('可执行文件')}</dt>
                  <dd>
                    <code>{detail.executable || t('不可访问')}</code>
                  </dd>
                </div>
                <div className="process-numbers">
                  <div>
                    <dt>PID</dt>
                    <dd>{detail.pid}</dd>
                  </div>
                  <div>
                    <dt>PPID</dt>
                    <dd>{detail.ppid}</dd>
                  </div>
                  <div>
                    <dt>PGID</dt>
                    <dd>{detail.pgid}</dd>
                  </div>
                  <div>
                    <dt>{t('运行时长')}</dt>
                    <dd>{detail.elapsed}</dd>
                  </div>
                  {detail.memory_rss_bytes ? (
                    <div>
                      <dt>{t('物理内存')}</dt>
                      <dd>{formatMemoryBytes(detail.memory_rss_bytes)}</dd>
                    </div>
                  ) : null}
                  {detail.cpu_time_ms ? (
                    <div>
                      <dt>{t('CPU 耗时')}</dt>
                      <dd>{formatCpuTime(detail.cpu_time_ms)}</dd>
                    </div>
                  ) : null}
                </div>
                <div>
                  <dt>{t('启动时间')}</dt>
                  <dd>{detail.start_time}</dd>
                </div>
                <div>
                  <dt>
                    {t('首次发现监听')}
                    <span className="field-hint">{t('本次 Core 会话')}</span>
                  </dt>
                  <dd>
                    {detail.bindings.length
                      ? time(Math.min(...detail.bindings.map((b) => b.first_seen)))
                      : t('当前无监听绑定')}
                  </dd>
                </div>
                <div className="process-ownership">
                  <dt>
                    {t('项目归属')}
                    <span
                      className={`confidence ${detail.confidence === 'HIGH' || detail.confidence === 'MANUAL' ? 'high' : ''}`}
                    >
                      {
                        (
                          {
                            HIGH: t('高置信度 · 工作目录'),
                            MEDIUM: t('待确认 · 命令匹配'),
                            NONE: t('未确认'),
                            MANUAL: t('人工确认'),
                          } as Record<string, string>
                        )[detail.confidence]
                      }
                    </span>
                  </dt>
                  <dd>
                    <Select
                      aria-label={t('确认进程所属项目')}
                      disabled={busy || detail.source === 'DEVNOOK'}
                      value={detail.project_id || ''}
                      placeholder={
                        projects.length ? t('选择项目以确认归属') : t('暂无项目，请先导入项目')
                      }
                      options={projects.map((project) => ({
                        value: project.id,
                        label: project.name,
                      }))}
                      onValueChange={async (projectId) => {
                        if (!projectId) return;
                        setBusy(true);
                        try {
                          setDetail(
                            await call<ProcessDetail>('assign_process', {
                              pid: detail.pid,
                              fingerprint: detail.fingerprint,
                              projectId,
                            }),
                          );
                          notify(t('已按本次进程身份确认项目归属'));
                          await refresh();
                        } catch (e) {
                          report(e);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                    {detail.suggested_project_id && (
                      <p className="field-hint">
                        {t('建议：')}
                        {nameOf(detail.suggested_project_id)}
                        {t('，需要人工确认。')}
                      </p>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>
                    {t('父进程链')}
                    <span className="field-hint">{t('仅作来源线索')}</span>
                  </dt>
                  <dd className="parent-chain">
                    {detail.parents.length
                      ? detail.parents.map((p) => (
                          <span key={p.pid}>
                            <code>{p.pid}</code> {p.name}
                          </span>
                        ))
                      : t('无可访问的父链')}
                  </dd>
                </div>
              </dl>
              <div className="process-safety">
                <ShieldCheck size={17} />
                <span>{t(detail.stop_reason)}</span>
              </div>
              <div className="process-actions">
                <button
                  className="button danger"
                  disabled={!detail.can_stop || busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      setStop(await call<StopPreview>('prepare_stop', { pid: detail.pid }));
                      setPidInput('');
                    } catch (e) {
                      report(e);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {t('停止进程…')}
                </button>
                <span>{t('SIGTERM · 保留确认步骤')}</span>
              </div>
            </>
          )}
        </div>
      </div>
      {stop && (
        <Modal
          title={t('确认停止外部进程')}
          subtitle={t('DevNook 会再次核验身份，然后向此 PID 发送 SIGTERM。')}
          close={() => setStop(null)}
        >
          <div className="modal-body form-stack">
            <div className="stop-summary">
              <strong>
                {stop.process.name} · PID {stop.process.pid}
              </strong>
              <code>{stop.process.command}</code>
              <span>
                {t('项目：')}
                {nameOf(stop.process.project_id)}
              </span>
              <code>{stop.process.cwd}</code>
            </div>
            <p className="field-hint">
              {t('可能中断该进程正在处理的任务。确认在')}
              {stop.expires_in_seconds}{' '}
              {t('秒后过期；若进程不退出，可刷新查看，DevNook 不会自动强杀。')}
            </p>
            <label>
              {t('输入 PID')}
              {stop.process.pid} {t('确认')}
              <input
                inputMode="numeric"
                autoComplete="off"
                value={pidInput}
                onChange={(e) => setPidInput(e.target.value)}
                placeholder={String(stop.process.pid)}
              />
            </label>
          </div>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setStop(null)}>
              {t('取消')}
            </button>
            <button
              className="button danger"
              disabled={pidInput !== String(stop.process.pid) || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const requestedAtMs = Date.now();
                  await call('confirm_stop', { token: stop.token, confirmedPid: stop.process.pid });
                  setStop(null);
                  notify(
                    t('已发送停止信号，正在核对进程（PID {{0}}）的退出情况。', [stop.process.pid]),
                  );
                  void observeExternalStop(stop.process, requestedAtMs).then(notify).then(refresh);
                  await refresh();
                } catch (e) {
                  report(e);
                  setStop(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('确认发送 SIGTERM')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function SettingsPage({
  engineStatus,
  globalShortcut,
  atmosphere,
  diskPrefs,
  appearance,
  changeAppearance,
  appearanceStorageError,
  settings,
  catalog,
  appsLoading,
  appsError,
  chooseApp,
  refreshApps,
  disabled,
  onSave,
}: {
  engineStatus: string;
  globalShortcut: ReturnType<typeof useGlobalShortcut>;
  atmosphere: AtmospherePreference;
  diskPrefs: DiskPreferencesController;
  appearance: Appearance;
  changeAppearance: (appearance: Appearance) => void;
  appearanceStorageError: boolean;
  settings: Settings;
  catalog: DevelopmentApps | null;
  appsLoading: boolean;
  appsError: string;
  chooseApp: () => Promise<DevelopmentApp | null>;
  refreshApps: () => Promise<void>;
  disabled: boolean;
  onSave: (s: Settings) => Promise<void>;
}) {
  const [edit, setEdit] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [appVersion, setAppVersion] = useState('');
  useEffect(() => {
    if (!native) return;
    void getVersion().then(setAppVersion, () => {
      // The version is optional when application metadata is unavailable.
    });
  }, []);
  useEffect(() => setEdit(settings), [settings]);
  const dirty = (Object.keys(edit) as (keyof Settings)[]).some(
    (key) => settings[key] !== edit[key],
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (disabled || busy || !dirty) return;
    setSaveError('');
    setBusy(true);
    try {
      await onSave(edit);
    } catch (e) {
      setSaveError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="settings-page preferences">
      <div className="preference-heading">
        <h2>{t('界面偏好')}</h2>
        <span>{t('立即生效，自动保存在本机')}</span>
      </div>
      <div className="local-preferences">
        <LanguageSettings />
        <ShortcutSettings settings={globalShortcut} />
        <AppearanceSettings
          appearance={appearance}
          change={changeAppearance}
          storageError={appearanceStorageError}
        />
        <AtmosphereSettings preference={atmosphere} appearance={appearance} />
        <DiskAlertSettings prefs={diskPrefs} />
      </div>
      <form
        id="development-settings"
        onSubmit={(e) => void submit(e)}
        onChange={() => setSaveError('')}
        onInvalid={(e) => {
          const details = (e.target as HTMLElement).closest('details');
          if (details) details.open = true;
        }}
      >
        <div className="preference-heading">
          <h2>{t('开发设置')}</h2>
          <span>{t('保存后生效')}</span>
        </div>
        <section className="settings-section">
          <div className="settings-section-title">
            <FolderSearch size={20} />
            <div>
              <h2>{t('发现与刷新')}</h2>
            </div>
          </div>
          <div className="setting-row">
            <label htmlFor="refresh-setting">
              {t('自动刷新间隔')}
              <span>{t('每隔 2–60 秒刷新一次服务与端口状态。')}</span>
            </label>
            <div className="setting-number">
              <input
                id="refresh-setting"
                type="number"
                min={2}
                max={60}
                required
                disabled={disabled || busy}
                value={edit.refresh_seconds || ''}
                onChange={(e) => setEdit({ ...edit, refresh_seconds: Number(e.target.value) })}
              />
              <span>{t('秒')}</span>
            </div>
          </div>
          <details className="settings-advanced">
            <summary>{t('扫描高级设置')}</summary>
            <div className="setting-row">
              <label htmlFor="depth-setting">
                {t('深度补扫的默认层数')}
                <span>{t('仅在扫描时开启深度补扫后使用，可选 1–12 层。')}</span>
              </label>
              <div className="setting-number">
                <input
                  id="depth-setting"
                  type="number"
                  min={1}
                  max={12}
                  required
                  disabled={disabled || busy}
                  value={edit.scan_depth || ''}
                  onChange={(e) => setEdit({ ...edit, scan_depth: Number(e.target.value) })}
                />
                <span>{t('层')}</span>
              </div>
            </div>
          </details>
        </section>
        <section className="settings-section">
          <div className="settings-section-title">
            <Code2 size={20} />
            <div>
              <h2>{t('开发应用偏好')}</h2>
            </div>
          </div>
          <div className="setting-row">
            <label htmlFor="default-ide">
              {t('默认开发应用')}
              <span>{t('新项目使用此应用，已单独设置的项目保持原选择。')}</span>
            </label>
            <AppSelect
              id="default-ide"
              value={edit.default_ide}
              preference={catalog?.global_default}
              apps={catalog?.apps || []}
              onChange={(default_ide) => setEdit({ ...edit, default_ide })}
              choose={chooseApp}
              refresh={refreshApps}
              busy={appsLoading}
              disabled={disabled || busy}
            />
          </div>
          <div className="setting-row">
            <label htmlFor="default-terminal">
              {t('默认终端应用')}
              <span>{t('从项目打开终端时使用。')}</span>
            </label>
            <TerminalSelect
              id="default-terminal"
              value={edit.default_terminal || 'TERMINAL'}
              preference={catalog?.terminal_default}
              apps={catalog?.apps || []}
              onChange={(default_terminal) => setEdit({ ...edit, default_terminal })}
              choose={chooseApp}
              refresh={refreshApps}
              busy={appsLoading}
              disabled={disabled || busy}
            />
          </div>
          {appsError && (
            <p className="field-hint" role="alert">
              {t(appsError)}
            </p>
          )}
          {catalog?.warnings.map((warning) => (
            <p className="field-hint" key={t(warning)}>
              {t(warning)}
            </p>
          ))}
          <details className="settings-advanced">
            <summary>{t('兼容已有应用路径设置')}</summary>
            {(
              [
                { key: 'idea_path', name: 'IntelliJ IDEA' },
                { key: 'vscode_path', name: 'VS Code' },
                { key: 'cursor_path', name: 'Cursor' },
              ] as const
            ).map(({ key, name }) => (
              <div className="setting-row path-setting" key={key}>
                <label htmlFor={key}>
                  {name} {t('应用路径')}
                  <span>{t('留空使用系统已注册的应用。')}</span>
                </label>
                <input
                  id={key}
                  disabled={disabled || busy}
                  placeholder={`/Applications/${name === 'VS Code' ? 'Visual Studio Code' : name}.app`}
                  value={edit[key]}
                  onChange={(e) => setEdit({ ...edit, [key]: e.target.value })}
                />
              </div>
            ))}
          </details>
        </section>
      </form>
      <div className="settings-save" data-dirty={dirty}>
        {saveError && dirty ? (
          <span role="alert">{t(saveError)}</span>
        ) : (
          <span role="status">
            <ShieldCheck size={14} />
            {dirty ? t('开发设置有未保存的更改') : t('设置仅保存在当前设备')}
          </span>
        )}
        {dirty && (
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => {
              setSaveError('');
              setEdit(settings);
            }}
          >
            {t('撤销更改')}
          </button>
        )}
        <button
          className="button primary"
          disabled={disabled || busy || !dirty}
          type="submit"
          form="development-settings"
        >
          {busy ? t('正在保存…') : t('保存设置')}
        </button>
      </div>

      <section className="about-block" tabIndex={-1} aria-label={t('关于 DevNook')}>
        <img
          className="brand-mark"
          src="/devnook.svg"
          width={32}
          height={32}
          alt=""
          draggable={false}
        />
        <div>
          <strong>DevNook {appVersion && <span>v{appVersion}</span>}</strong>
          <p>
            {t(
              'DevNook 在本机管理项目、服务和端口。项目记录和设置保存在这台 Mac 上，无需注册账号。',
            )}
          </p>
          <details
            onToggle={(e) => {
              if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' });
            }}
          >
            <summary>{t('诊断信息')}</summary>
            <p role="status">{engineStatus}</p>
            <p>{t('本地引擎负责读取端口和管理服务。关闭窗口后，已启动的服务仍可继续运行。')}</p>
          </details>
        </div>
      </section>
    </div>
  );
}
