import { t } from './i18n';
import { workspaceProgress } from './ServicePresentation';
import type { ServiceView, WorkspaceRun } from './types';

export default function WorkspaceProgress({
  run,
  services,
}: {
  run: WorkspaceRun;
  services: ServiceView[] | null;
}) {
  if (run.state !== 'STARTING' || !run.plan.length || run.cancel_requested) return null;
  if (!services) return <span role="status">{t('状态不可用')}</span>;
  const { ready, total, waiting } = workspaceProgress(run, services);
  const label = t('已就绪 {{0}} / {{1}}', [ready, total]);
  return (
    <div className="restore-progress" role="status">
      <progress value={ready} max={total} aria-label={label} />
      <span>{label}</span>
      {waiting && (
        <span className="workspace-waiting" title={waiting}>
          {t('等待 {{0}}', [waiting])}
        </span>
      )}
    </div>
  );
}
