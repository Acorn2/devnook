import { useState, useEffect, useRef, type ReactNode } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Pin, Play, Plus } from 'lucide-react';
import { call } from './api';
import { t } from './i18n';
import { Modal, Reading } from './components';
import { ServiceBadge } from './ServicesPage';
import { serviceIsActive, serviceChoiceLabels } from './ServicePresentation';
import {
  movePin,
  currentGroup,
  updateGroupPins,
  shortcuts,
  recentServices,
  type Pin as PinItem,
  type Shortcut,
} from './WorkbenchModel';
import type { ShortcutGroups } from './WorkbenchPreferences';
import Select from './Select';
import ShortcutEditor from './ShortcutEditor';
import { shortcutArt } from './ShortcutArt';
import type { Project, ServiceView, WorkspaceGroup } from './types';

export type QuickTarget = {
  kind: 'plan' | 'service';
  id: string;
  start: boolean;
  projectId?: string;
  restartRunId?: string;
  logs?: boolean;
};
interface Props {
  shortcutGroups: ShortcutGroups;
  loading: boolean;
  actions: ReactNode;
  projects: Project[];
  services: ServiceView[] | null;
  enabled: boolean;
  openProject: (id: string) => void;
  openTarget: (target: QuickTarget) => void;
}
export function useLaunchPlans(enabled: boolean) {
  const [plans, setPlans] = useState<WorkspaceGroup[] | null>(null);
  const [planError, setPlanError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    call<WorkspaceGroup[]>('list_workspaces')
      .then((values) => {
        if (!cancelled) {
          setPlans(values);
          setPlanError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPlans([]);
          setPlanError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);
  return {
    plans: plans ?? [],
    planLoading: plans === null,
    planError,
    retry: () => retry((v) => v + 1),
  };
}

export default function QuickLaunch({
  shortcutGroups,
  loading,
  actions,
  projects,
  services,
  enabled,
  openProject,
  openTarget,
}: Props) {
  const { value, change, failed } = shortcutGroups;
  const group = currentGroup(value);
  const options = value.groups.map(({ name }, i) => ({
    value: String(i),
    label: name || t('快捷入口'),
  }));
  options.push({ value: 'recent', label: t('最近启动') });
  const strip = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ before: false, after: false });
  const { plans, planLoading, planError, retry } = useLaunchPlans(enabled);
  const [recent, setRecent] = useState(false);
  const [editing, setEditing] = useState(false);
  const [projectId, setProjectId] = useState('');
  const dragging = useRef('');
  const entries = shortcuts(projects, services ?? [], plans);
  const index = new Map(entries.map((s) => [s.key, s]));
  const labels = serviceChoiceLabels(services ?? [], projects);
  const latest = recentServices(entries);
  const suggested = [
    ...entries.filter((s) => s.kind === 'project' && s.project.is_favorite),
    ...latest,
    ...entries.filter((s) => s.kind === 'project'),
  ];
  const suggestions = Array.from(new Set(suggested.map((s) => s.key)))
    .slice(0, 4)
    .map((key) => ({ key }));
  const selected = group.pins ?? suggestions;
  const shown: PinItem[] = loading
    ? []
    : recent
      ? latest.slice(0, 10).map(({ key }) => selected.find((pin) => pin.key === key) ?? { key })
      : selected;
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const measure = () =>
      setScroll({
        before: el.scrollLeft > 2,
        after: el.scrollWidth - el.clientWidth - el.scrollLeft > 2,
      });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure);
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, [shown.length, recent, group.name, plans, services, loading]);
  const related = (id: string) =>
    entries.filter(
      (s): s is Extract<Shortcut, { kind: 'service' }> =>
        s.kind === 'service' && s.project.id === id,
    );
  const single = (item: Shortcut) => {
    if (item.kind === 'service') return item;
    if (item.kind === 'project') {
      const matches = related(item.project.id);
      if (matches.length === 1) return matches[0];
    }
  };
  function open(item: Shortcut, start: boolean) {
    setProjectId('');
    if (item.kind === 'plan') return openTarget({ kind: 'plan', id: item.plan.id, start });
    const target = single(item);
    if (target && (start || item.kind === 'service'))
      return openTarget({
        kind: 'service',
        id: target.view.definition.id,
        projectId: target.project.id,
        start: start && !serviceIsActive(target.view.current_run?.state),
      });
    if (start && related(item.project.id).length > 1) return setProjectId(item.project.id);
    openProject(item.project.id);
  }
  function label(item: Shortcut) {
    if (item.kind === 'service') return labels.get(item.view.definition.id) ?? item.name;
    return item.name + ' · ' + (item.kind === 'project' ? t('项目') : t('启动方案'));
  }
  const begin = () => setEditing(true);
  function switchGroup(id: string) {
    setRecent(id === 'recent');
    if (id !== 'recent') {
      const active = value.groups[Number(id)].name;
      if (active !== value.active) change({ ...value, active });
    }
  }
  const tab = recent ? 'recent' : String(value.groups.indexOf(group));
  const selectedProject = projects.find((p) => p.id === projectId);
  return (
    <section className="quick-launch">
      <div className="quick-heading">
        <div className="quick-switch" data-groups={value.groups.length}>
          {value.groups.length <= 3 && (
            <div className="quick-tabs" role="group" aria-label={t('入口分组')}>
              {options.map((option) => (
                <button
                  key={option.value}
                  aria-pressed={tab === option.value}
                  title={option.label}
                  onClick={() => switchGroup(option.value)}
                >
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          )}
          {value.groups.length > 1 && (
            <Select
              aria-label={t('入口分组')}
              value={tab}
              options={options}
              onValueChange={switchGroup}
            />
          )}
        </div>
        <div className="quick-actions">
          {(scroll.before || scroll.after) && (
            <>
              <button
                className="icon-button"
                aria-label={t('上一组入口')}
                disabled={!scroll.before}
                onClick={() => strip.current?.scrollBy(-strip.current.clientWidth, 0)}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                className="icon-button"
                aria-label={t('下一组入口')}
                disabled={!scroll.after}
                onClick={() => strip.current?.scrollBy(strip.current.clientWidth, 0)}
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}
          <button
            className="button secondary small quick-edit"
            title={t('管理快捷入口')}
            aria-label={t('管理快捷入口')}
            disabled={!enabled || loading}
            onClick={begin}
          >
            <Pin size={14} />
            <span>{t('管理快捷入口')}</span>
          </button>
          {actions}
        </div>
      </div>
      {planError && !loading && enabled && (
        <div role="status" className="quick-error">
          {t('启动方案暂不可用。')}{' '}
          <button className="button small" onClick={retry}>
            {t('重试')}
          </button>
        </div>
      )}
      <div className="quick-strip" key={recent ? 'recent' : 'group:' + group.name} ref={strip}>
        {loading && <Reading label={t('正在读取服务…')} />}
        {shown.map((pin) => {
          const item = index.get(pin.key);
          if (!item && pin.key.startsWith('plan:') && planLoading && enabled)
            return (
              <div key={pin.key} className="quick-card">
                <Reading label={t('正在读取启动方案…')} />
              </div>
            );
          if (!item)
            return (
              <button className="quick-missing" disabled={!enabled} key={pin.key} onClick={begin}>
                {t('入口暂不可用')}
              </button>
            );
          const project = item.kind !== 'plan' ? item.project : undefined;
          const target = single(item);
          const active = serviceIsActive(target?.view.current_run?.state);
          const count =
            item.kind === 'plan'
              ? item.plan.service_ids.length
              : project
                ? related(project.id).length
                : 0;
          const { Icon, color } = shortcutArt(item, pin);
          const showsStart = (target && !active) || item.kind === 'plan';
          const action =
            item.kind === 'plan'
              ? t('启动方案…')
              : target
                ? active
                  ? t('查看服务')
                  : t('启动')
                : count
                  ? t('选择服务')
                  : t('打开项目服务');
          return (
            <article
              key={pin.key}
              className="quick-card"
              data-color={color}
              draggable={!recent}
              onDragStart={(e) => {
                dragging.current = pin.key;
                e.dataTransfer.setData('text/plain', pin.key);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => {
                dragging.current = '';
              }}
              onDragOver={(e) => {
                if (dragging.current && !recent) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!dragging.current || recent) return;
                change(
                  updateGroupPins(
                    value,
                    movePin(
                      selected,
                      selected.findIndex((p) => p.key === dragging.current),
                      selected.findIndex((p) => p.key === pin.key),
                    ),
                  ),
                );
                dragging.current = '';
              }}
            >
              <button
                className="quick-info"
                disabled={!enabled}
                onClick={() => open(item, false)}
                title={label(item)}
              >
                <span className="quick-icon">
                  <Icon size={21} />
                </span>
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.kind === 'service'
                      ? item.project.name
                      : item.kind === 'project'
                        ? !services
                          ? t('项目')
                          : (target?.name ?? t('{{0}} 项服务', [count]))
                        : t('{{0}} 个入口服务', [count])}
                  </small>
                </span>
              </button>
              <div className="quick-bottom">
                {target ? (
                  <ServiceBadge state={target.view.current_run?.state} compact />
                ) : (
                  <span>{item.kind === 'plan' ? t('启动方案') : t('项目')}</span>
                )}
                <button
                  className={showsStart ? 'button primary small' : 'button secondary small'}
                  aria-label={target && active ? action : undefined}
                  disabled={!enabled || (!services && item.kind !== 'project')}
                  onClick={() => open(item, true)}
                >
                  {showsStart ? <Play size={12} /> : <ArrowUpRight size={13} />}
                  {target && active ? t('查看') : action}
                </button>
              </div>
            </article>
          );
        })}
        {!loading &&
          !shown.length &&
          (recent ? (
            <p>{t('暂无最近启动的服务')}</p>
          ) : (
            <button className="quick-missing" disabled={!enabled} onClick={begin}>
              <Plus size={15} />
              {t('添加快捷入口')}
            </button>
          ))}
      </div>
      {failed && <p role="alert">{t('本机偏好无法保存，重新打开后可能恢复默认。')}</p>}
      {selectedProject && (
        <Modal
          className="pin-editor"
          title={selectedProject.name}
          subtitle={t('选择一个服务，启动前会再次确认。')}
          close={() => setProjectId('')}
        >
          <div className="modal-body">
            {!services && <p>{t('服务状态暂不可用。')}</p>}
            {related(projectId).map((item) => (
              <div key={item.key} className="pin-row">
                <button className="pin-name" onClick={() => open(item, false)}>
                  {item.name}
                  <small>{item.view.definition.working_directory}</small>
                </button>
                <ServiceBadge state={item.view.current_run?.state} />
                <button
                  className="button secondary small"
                  disabled={!enabled}
                  onClick={() => open(item, true)}
                >
                  {serviceIsActive(item.view.current_run?.state) ? t('查看服务') : t('启动')}
                </button>
              </div>
            ))}
          </div>
          <footer className="modal-actions">
            <button className="button secondary" onClick={() => openProject(projectId)}>
              {t('打开项目服务')}
            </button>
          </footer>
        </Modal>
      )}
      {editing && (
        <ShortcutEditor
          value={value}
          suggestions={suggestions}
          entries={entries}
          label={label}
          close={() => setEditing(false)}
          save={(next) => {
            change(next);
            setEditing(false);
            setRecent(false);
          }}
        />
      )}
    </section>
  );
}
