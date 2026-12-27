import { overviewProcesses } from './PortPresentation';
import { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  GitBranch,
  Globe,
  HardDrive,
  Radio,
  ArrowLeft,
  CornerDownLeft,
  FolderSearch,
  Pin,
  Search,
} from 'lucide-react';
import { t } from './i18n';
import { Modal } from './components';
import { ServiceBadge } from './ServicesPage';
import { serviceChoiceLabels, serviceIsActive } from './ServicePresentation';
import { useLaunchPlans, type QuickTarget } from './QuickLaunch';
import { shortcutArt } from './ShortcutArt';
import {
  serviceSearch,
  serviceBindings,
  launcherMatches,
  shortcuts,
  type Shortcut,
  type Pin as PinItem,
} from './WorkbenchModel';
import type { ProjectLinkKind, ProjectPage, PortBinding, Project, ServiceView } from './types';

type Extra = { key: string; name: string; context: string } & (
  | { kind: 'page'; project: Project; page: ProjectPage }
  | { kind: 'link'; project: Project; linkKind: ProjectLinkKind }
  | { kind: 'listener'; pid: number }
  | { kind: 'disk' }
);

export default function Launcher({
  shortcut,
  pins,
  projects,
  services,
  ports,
  inspect,
  openPage,
  openLink,
  openDisk,
  scan,
  close,
  openProject,
  openTarget,
}: {
  shortcut: string;
  pins: PinItem[] | null;
  projects: Project[];
  services: ServiceView[] | null;
  ports: PortBinding[] | null;
  inspect: (pid: number) => void;
  openPage: (project: Project, page: ProjectPage) => void;
  openLink: (project: Project, kind: ProjectLinkKind) => void;
  openDisk: () => void;
  scan: () => void;
  close: () => void;
  openProject: (id: string) => void;
  openTarget: (target: QuickTarget) => void;
}) {
  const { plans, planLoading, planError, retry } = useLaunchPlans(true);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Project | null>(null);
  const [cursor, setCursor] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const entries = shortcuts(projects, services ?? [], plans);
  const emptyLibrary = !projects.length && services?.length === 0 && !plans.length && !scope;
  const offerScan = emptyLibrary && !planLoading && !planError && !query.trim();
  const pinned = new Map(pins?.map((pin) => [pin.key, pin]));
  const labels = serviceChoiceLabels(services ?? [], projects);
  const matches: (Shortcut | Extra)[] = launcherMatches(
    scope ? entries.filter((s) => s.kind === 'service' && s.project.id === scope.id) : entries,
    pins,
    query,
    ports ?? [],
  );
  if (query.trim() && !scope) {
    const search = serviceSearch(query);
    for (const project of projects) {
      for (const page of project.pages ?? []) {
        if (search([project.name, page.name, page.relative_path, page.description])) {
          matches.push({
            kind: 'page',
            key: 'page:' + project.id + ':' + page.id,
            name: page.name,
            context: project.name + ' · ' + page.relative_path,
            project,
            page,
          });
        }
      }
      if (project.repo_url && search([project.name, project.repo_url, 'repo', 'git', '仓库'])) {
        matches.push({
          kind: 'link',
          linkKind: 'REPO',
          key: 'link:' + project.id + ':REPO',
          name: project.name + ' · ' + t('仓库'),
          context: project.repo_url,
          project,
        });
      }
      if (
        project.homepage_url &&
        search([project.name, project.homepage_url, 'homepage', 'site', 'product', '主页', '成品'])
      ) {
        matches.push({
          kind: 'link',
          linkKind: 'HOMEPAGE',
          key: 'link:' + project.id + ':HOMEPAGE',
          name: project.name + ' · ' + t('主页'),
          context: project.homepage_url,
          project,
        });
      }
      for (const link of project.custom_links ?? []) {
        if (search([project.name, link.name, link.url, '链接', 'link'])) {
          matches.push({
            kind: 'link',
            linkKind: { CUSTOM: link.id },
            key: 'link:' + project.id + ':' + link.id,
            name: project.name + ' · ' + link.name,
            context: link.url,
            project,
          });
        }
      }
    }
    const external = (ports ?? []).filter(
      (b) => b.source === 'OBSERVED' && b.process_kind === 'SERVICE',
    );
    for (const row of overviewProcesses(external, projects, [])) {
      const bindings = external.filter((b) => b.pid === row.binding.pid);
      if (bindings.length && search([row.project?.name], bindings)) {
        matches.push({
          kind: 'listener',
          key: 'pid:' + row.binding.pid,
          pid: row.binding.pid,
          name: row.project?.name ?? row.name,
          context: [
            row.name,
            'PID ' + row.binding.pid,
            ...row.ports.map((port) => ':' + port),
          ].join(' · '),
        });
      }
    }
    if (
      search(['存储空间', '磁盘', '清理', '废纸篓', 'storage', 'disk', 'trash', 'cleanup', 'tmp'])
    ) {
      matches.push({
        kind: 'disk',
        key: 'page:disk',
        name: t('存储空间'),
        context: t('检查磁盘余量并清理项目临时目录'),
      });
    }
  }
  const index = cursor ? matches.findIndex((s) => s.key === cursor) : 0;
  const selected = matches[index];
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    document.getElementById('launch-option-' + index)?.scrollIntoView({ block: 'nearest' });
  }, [index, query, scope]);
  function filter(project: Project | null) {
    setScope(project);
    setQuery('');
    setCursor('');
    input.current?.focus();
  }
  const related = (project: Project) =>
    entries.filter(
      (s): s is Extract<Shortcut, { kind: 'service' }> =>
        s.kind === 'service' && s.project.id === project.id,
    );
  function choose(item: Shortcut | Extra) {
    if (item.kind === 'disk') return openDisk();
    if (item.kind === 'page') return openPage(item.project, item.page);
    if (item.kind === 'link') return openLink(item.project, item.linkKind);
    if (item.kind === 'listener') return inspect(item.pid);
    if (item.kind === 'project') {
      const items = related(item.project);
      if (items.length > 1) return filter(item.project);
      if (items.length === 1) return launch(items[0]);
      openProject(item.project.id);
    } else launch(item);
  }
  function launch(item: Exclude<Shortcut, { kind: 'project' }>) {
    if (item.kind === 'plan') openTarget({ kind: 'plan', id: item.plan.id, start: true });
    else
      openTarget({
        kind: 'service',
        id: item.view.definition.id,
        projectId: item.project.id,
        start: !serviceIsActive(item.view.current_run?.state),
      });
  }
  function action(item: Shortcut | Extra) {
    if (item.kind === 'page') return t('打开页面');
    if (item.kind === 'link')
      return item.linkKind === 'REPO'
        ? t('打开仓库')
        : item.linkKind === 'HOMEPAGE'
          ? t('打开主页')
          : t('打开链接');
    if (item.kind === 'listener') return t('进程详情');
    if (item.kind === 'disk') return t('打开');
    if (item.kind === 'plan') return t('打开方案');
    if (item.kind === 'project') {
      const items = related(item.project);
      if (items.length !== 1) return items.length ? t('选择服务') : t('打开项目服务');
      item = items[0];
    }
    return serviceIsActive(item.view.current_run?.state) ? t('查看服务') : t('预览启动');
  }
  const placeholder = scope ? t('选择服务') : t('搜索项目、服务、端口、方案、页面或链接');
  return (
    <Modal
      title={t('快速启动')}
      close={close}
      className="launcher"
      headerActions={
        shortcut && (
          <span className="launcher-hotkey">
            {t('全局快捷键')} <kbd>{shortcut}</kbd>
          </span>
        )
      }
    >
      <div className="launch-search">
        {scope ? (
          <button className="icon-button" aria-label={t('返回搜索')} onClick={() => filter(null)}>
            <ArrowLeft size={18} />
          </button>
        ) : (
          <Search size={19} />
        )}
        {scope && <strong title={scope.name}>{scope.name}</strong>}
        <input
          ref={input}
          role="combobox"
          aria-label={placeholder}
          aria-expanded="true"
          aria-controls="launch-results"
          aria-activedescendant={
            offerScan ? 'launch-scan' : selected ? 'launch-option-' + index : undefined
          }
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor('');
          }}
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              e.keyCode === 229 ||
              e.metaKey ||
              e.ctrlKey ||
              e.altKey
            )
              return;
            if (e.key === 'Backspace' && !query && scope) {
              e.preventDefault();
              filter(null);
              return;
            }
            if (offerScan && e.key === 'Enter') {
              e.preventDefault();
              if (!e.repeat) scan();
              return;
            }
            if (!matches.length) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              if (selected && !e.repeat) choose(selected);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setCursor(
                matches[
                  index < 0
                    ? e.key === 'ArrowDown'
                      ? 0
                      : matches.length - 1
                    : (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length
                ].key,
              );
            }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      {(!services || !ports || planError) && (
        <div className="launch-warning" role="status">
          {!services && t('服务状态暂不可用。')} {!ports && t('端口状态未知')}
          {planError && (
            <>
              {t('启动方案暂不可用。')}{' '}
              <button className="button small" onClick={retry}>
                {t('重试')}
              </button>
            </>
          )}
        </div>
      )}
      {matches.length > 0 && !selected && (
        <div className="launch-warning" role="status">
          {t('入口暂不可用')}
        </div>
      )}
      <div
        className="launch-results"
        id="launch-results"
        role="listbox"
        aria-label={placeholder}
        data-empty-library={emptyLibrary}
      >
        {matches.map((item, i) => {
          const pin = pinned.get(item.key);
          const { Icon, color } =
            item.kind === 'page'
              ? { Icon: Globe, color: undefined }
              : item.kind === 'link'
                ? { Icon: item.linkKind === 'REPO' ? GitBranch : ExternalLink, color: undefined }
                : item.kind === 'listener'
                  ? { Icon: Radio, color: undefined }
                  : item.kind === 'disk'
                    ? { Icon: HardDrive, color: undefined }
                    : shortcutArt(item, pin);
          const context =
            item.kind === 'project'
              ? item.project.canonical_path
              : item.kind === 'plan'
                ? t('{{0}} 个入口服务', [item.plan.service_ids.length])
                : item.kind === 'service'
                  ? [
                      labels.get(item.view.definition.id)?.replace(' / ' + item.name, ''),
                      ...new Set(
                        serviceBindings(ports ?? [], item.view.definition.id).map(
                          (b) => ':' + b.port,
                        ),
                      ),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : item.context;
          return (
            <div
              key={item.key}
              id={'launch-option-' + i}
              role="option"
              aria-selected={i === index}
              data-kind={item.kind}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(item)}
            >
              <span className={pin ? 'quick-icon' : 'launch-icon'} data-color={pin && color}>
                <Icon size={18} />
              </span>
              <div title={item.name + ' · ' + context}>
                <strong>{item.name}</strong>
                <small>{context}</small>
              </div>
              {pin && <Pin size={13} aria-label={t('已固定')} />}
              {item.kind === 'service' ? (
                <ServiceBadge state={item.view.current_run?.state} />
              ) : (
                <span>
                  {item.kind === 'project'
                    ? t('项目')
                    : item.kind === 'page'
                      ? t('快捷页面')
                      : item.kind === 'link'
                        ? item.linkKind === 'REPO'
                          ? t('仓库')
                          : item.linkKind === 'HOMEPAGE'
                            ? t('主页')
                            : t('自定义链接')
                        : item.kind === 'listener'
                          ? t('外部')
                          : item.kind === 'disk'
                            ? t('本机')
                            : t('启动方案')}
                </span>
              )}
              {i === index && <CornerDownLeft size={15} />}
            </div>
          );
        })}
        {offerScan && (
          <div
            id="launch-scan"
            role="option"
            aria-selected="true"
            onMouseDown={(e) => e.preventDefault()}
            onClick={scan}
          >
            <span className="launch-icon">
              <FolderSearch size={18} />
            </span>
            <div>
              <strong>{t('扫描项目')}</strong>
              <small>{t('导入本地项目，查看启动建议。')}</small>
            </div>
            <CornerDownLeft size={15} />
          </div>
        )}
        {!matches.length && !offerScan && (
          <p role="status">
            {planLoading && !scope ? t('正在读取启动方案…') : t('未找到匹配的入口')}
          </p>
        )}
      </div>
      <footer>
        {offerScan ? (
          <>
            <kbd>↵</kbd>
            {t('扫描项目')}
          </>
        ) : (
          <>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            {t('选择')}
          </>
        )}
        {selected && (
          <span>
            <kbd>↵</kbd>
            {action(selected)}
          </span>
        )}
      </footer>
    </Modal>
  );
}
