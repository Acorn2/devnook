import { useEffect, useState } from 'react';
import { call } from './api';
import { t } from './i18n';
import { runFeedback, workspaceProgress, type RunNotice } from './ServicePresentation';
import type { QuickTarget } from './QuickLaunch';
import type { ServiceView, WorkspaceRun, ServiceState } from './types';
import RunActivity from './RunActivity';

type Plan = { run: WorkspaceRun; name: string };
const inProgress = (run: WorkspaceRun) =>
  ['STARTING', 'STOPPING', 'ROLLING_BACK'].includes(run.state);

// Track only the submitted run. Changing pages must not switch to another launch.
export function usePlanActivity(visible: boolean, refresh: () => Promise<void>) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const run = plan?.run;
  const pending = !!run && inProgress(run);
  useEffect(() => {
    if (!visible || !pending || !run) return;
    let cancelled = false;
    let timer: number;
    const load = async () => {
      try {
        const history = await call<WorkspaceRun[]>('workspace_history', { id: run.workspace_id });
        if (cancelled) return;
        const next = history.find(
          (item) => item.id === run.id && item.workspace_id === run.workspace_id,
        );
        if (!next) {
          setUnavailable(true);
          return;
        }
        setUnavailable(false);
        setPlan((previous) =>
          previous?.run.id === run.id ? { ...previous, run: next } : previous,
        );
        if (!inProgress(next)) {
          void refresh();
          return;
        }
      } catch {
        if (!cancelled) setUnavailable(true);
      }
      if (!cancelled) timer = window.setTimeout(load, 2000);
    };
    timer = window.setTimeout(load, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [visible, pending, run?.id, run?.workspace_id, refresh]);
  return {
    plan,
    unavailable,
    dismiss: () => setPlan(null),
    track: (run: WorkspaceRun, name: string) => {
      setUnavailable(false);
      setPlan({ run, name });
      void refresh();
    },
  };
}

type Activity = {
  key: string;
  name: string;
  state: ServiceState | null;
  label?: string;
  hint?: string;
  inspect: () => void;
  dismiss: () => void;
};

export default function Activities({
  notices,
  services,
  plan,
  restore,
  inspect,
  openRestore,
  dismiss,
  disabled,
  visible,
}: {
  notices: RunNotice[];
  services: ServiceView[] | null;
  plan: ReturnType<typeof usePlanActivity>;
  restore: { run: WorkspaceRun | null; error: string };
  inspect: (target: QuickTarget) => void;
  openRestore: () => void;
  dismiss: (id: string) => void;
  disabled: boolean;
  visible: boolean;
}) {
  const [selected, select] = useState('');
  const [hiddenRestore, hideRestore] = useState('');
  const items: Activity[] = notices.map((notice) => {
    const view = services?.find(
      (s) =>
        s.definition.id === notice.serviceId &&
        s.definition.project_id === notice.projectId &&
        s.current_run?.id === notice.runId,
    );
    const hint =
      view && (view.current_run?.error ? t(view.current_run.error) : runFeedback(view)?.label);
    return {
      ...notice,
      key: notice.runId,
      hint: hint ?? undefined,
      dismiss: () => dismiss(notice.runId),
      inspect: () =>
        inspect({
          kind: 'service',
          id: notice.serviceId,
          projectId: notice.projectId,
          start: false,
        }),
    };
  });
  function addPlan({ run, name }: Plan, unavailable: boolean, session: boolean) {
    const starting = run.state === 'STARTING' && !run.cancel_requested;
    const progress = starting && services && !unavailable ? workspaceProgress(run, services) : null;
    const state: ServiceState | null = unavailable
      ? null
      : starting
        ? 'STARTING'
        : inProgress(run)
          ? 'STOPPING'
          : run.state === 'READY'
            ? 'READY'
            : run.state === 'STOPPED'
              ? 'STOPPED'
              : 'CRASHED';
    const label = unavailable
      ? t('状态不可用')
      : progress
        ? t('已就绪 {{0}} / {{1}}', [progress.ready, progress.total])
        : run.state === 'ROLLING_BACK'
          ? t('失败回滚中')
          : run.state === 'ROLLBACK_FAILED'
            ? t('停止未完成 · 需检查')
            : run.state === 'FAILED'
              ? t('启动失败 · 已回滚')
              : state === 'READY'
                ? t(session ? '恢复完成' : '编排已完成')
                : undefined;
    items.unshift({
      key: run.id,
      name,
      state,
      label,
      hint: unavailable
        ? undefined
        : progress?.waiting
          ? t('等待 {{0}}', [progress.waiting])
          : run.error
            ? t(run.error)
            : undefined,
      inspect: session
        ? openRestore
        : () => inspect({ kind: 'plan', id: run.workspace_id, start: false }),
      dismiss: session ? () => hideRestore(run.id) : plan.dismiss,
    });
  }
  if (plan.plan) addPlan(plan.plan, plan.unavailable, false);
  if (restore.run && hiddenRestore !== restore.run.id)
    addPlan({ run: restore.run, name: t('恢复现场') }, !!restore.error, true);
  const index = Math.max(
    0,
    items.findIndex((item) => item.key === selected),
  );
  const item = items[index];
  if (!item) return null;
  return (
    <RunActivity
      key={item.key}
      notice={item}
      disabled={disabled}
      visible={visible}
      dismiss={item.dismiss}
      inspect={item.inspect}
      next={items.length > 1 ? () => select(items[(index + 1) % items.length].key) : undefined}
      position={`${index + 1}/${items.length}`}
    />
  );
}
