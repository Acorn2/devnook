import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Activity,
  Ban,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleStop,
  LoaderCircle,
  X,
} from 'lucide-react';
import { t } from './i18n';
import { serviceStateLabel, type RunNotice } from './ServicePresentation';
import type { ServiceState } from './types';

const stateIcons = {
  STARTING: LoaderCircle,
  RUNNING: Activity,
  READY: CircleCheck,
  STOPPING: LoaderCircle,
  STOPPED: CircleStop,
  BLOCKED: Ban,
  CRASHED: CircleAlert,
  UNKNOWN: CircleHelp,
} satisfies Record<ServiceState, typeof Circle>;

export function RunStateIcon({ state }: { state?: ServiceState }) {
  const Icon = state ? stateIcons[state] : Circle;
  return <Icon size={13} strokeWidth={2.2} aria-hidden="true" className="run-state-icon" />;
}

export default function RunActivity({
  notice,
  next,
  position,
  dismiss,
  inspect,
  disabled,
  visible,
}: {
  notice: Pick<RunNotice, 'state' | 'name'> & { hint?: string; label?: string };
  next?: () => void;
  position: string;
  dismiss: () => void;
  inspect: () => void;
  disabled: boolean;
  visible: boolean;
}) {
  const { state, name } = notice;
  const pending = state === 'STARTING' || state === 'RUNNING' || state === 'STOPPING';
  const failed = state === 'CRASHED' || state === 'BLOCKED';
  const uncertain = state === 'UNKNOWN' || state === null;
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const dismissRef = useRef(dismiss);
  useEffect(() => {
    dismissRef.current = dismiss;
  }, [dismiss]);
  useEffect(() => {
    if (!visible || pending || hover || focused) return;
    const timer = setTimeout(() => dismissRef.current(), failed || uncertain ? 10000 : 5000);
    return () => clearTimeout(timer);
  }, [visible, pending, hover, focused, failed, uncertain, state]);
  const label = state ? serviceStateLabel(state) : t('服务状态暂不可用。');
  return (
    <div
      className="run-activity"
      role="status"
      aria-atomic="true"
      data-state={state ?? 'UNKNOWN'}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <button
        className="run-activity-open"
        disabled={disabled}
        title={[name, notice.hint].filter(Boolean).join(' · ')}
        onClick={inspect}
      >
        <strong>
          {name}
          <ArrowUpRight size={12} aria-hidden="true" />
        </strong>
        <span key={state}>
          <RunStateIcon state={state ?? 'UNKNOWN'} />
          {notice.label ?? label}
        </span>
        {notice.hint && <small>{notice.hint}</small>}
      </button>
      <div className="activity-controls">
        <button
          className="icon-button"
          aria-label={t('关闭提示')}
          title={t('关闭提示')}
          onClick={dismiss}
        >
          <X size={13} />
        </button>
        {next && (
          <button
            className="activity-next"
            onClick={next}
            title={t('下一条运行动态')}
            aria-label={t('下一条运行动态')}
          >
            {position}
          </button>
        )}
      </div>
    </div>
  );
}
