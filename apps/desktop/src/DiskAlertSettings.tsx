import { useEffect, useState } from 'react';
import { HardDrive, RotateCcw } from 'lucide-react';
import { t } from './i18n';
import type { DiskPreferencesController } from './DiskPreferences';

function NumberSetting({
  id,
  label,
  hint,
  unit,
  value,
  min,
  max,
  step = 1,
  onCommit,
}: {
  id: string;
  label: string;
  hint: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(() => String(value));
  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  function commit() {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(parsed)));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  }

  return (
    <div className="setting-row">
      <label htmlFor={id}>
        {label}
        <span>{hint}</span>
      </label>
      <div className="setting-number">
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          step={step}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
        />
        <span>{unit}</span>
      </div>
    </div>
  );
}

export function DiskAlertSettings({ prefs }: { prefs: DiskPreferencesController }) {
  const { value, failed, update, reset } = prefs;
  return (
    <section className="settings-section disk-alert-settings" aria-label={t('存储空间提醒')}>
      <div className="settings-section-title">
        <HardDrive size={20} />
        <div>
          <h2>{t('存储空间提醒')}</h2>
          <p className="field-hint">
            {t(
              '仅影响提醒与筛选阈值；磁盘余量检查几乎无 IO，闲置提醒在至少扫描一次存储空间后生效。',
            )}
          </p>
        </div>
        <button type="button" className="button secondary small" onClick={reset}>
          <RotateCcw size={13} />
          {t('恢复默认')}
        </button>
      </div>
      <div className="disk-pref-grid">
        <NumberSetting
          id="disk-stale-days"
          label={t('闲置提醒天数')}
          hint={t('目录超过该天数未修改时归为闲置（1–90 天）。')}
          unit={t('天')}
          value={value.staleDays}
          min={1}
          max={90}
          onCommit={(staleDays) => update({ staleDays })}
        />
        <NumberSetting
          id="disk-min-mb"
          label={t('常规最小提醒体积')}
          hint={t('闲置可清理项合计达到该值时在侧栏提示（100–20480 MB）。')}
          unit="MB"
          value={value.minCleanableMb}
          min={100}
          max={20480}
          step={100}
          onCommit={(minCleanableMb) => update({ minCleanableMb })}
        />
        <NumberSetting
          id="disk-low-gb"
          label={t('低空间提示阈值')}
          hint={t('可用空间低于此值时在侧栏与菜单栏提示（10–300 GB）。')}
          unit="GB"
          value={value.lowSpaceGb}
          min={10}
          max={300}
          onCommit={(lowSpaceGb) => update({ lowSpaceGb })}
        />
        <NumberSetting
          id="disk-critical-gb"
          label={t('严重告急阈值')}
          hint={t('低于此值视为急症（5–100 GB，不超过低空间阈值）。')}
          unit="GB"
          value={value.criticalSpaceGb}
          min={5}
          max={value.lowSpaceGb}
          onCommit={(criticalSpaceGb) => update({ criticalSpaceGb })}
        />
        <div className="setting-row">
          <label htmlFor="disk-dock-badge">
            {t('Dock 图标角标')}
            <span>{t('仅在跌破严重告急阈值时显示「!」，避免日常打扰。')}</span>
          </label>
          <label className="disk-switch">
            <input
              id="disk-dock-badge"
              type="checkbox"
              checked={value.dockBadge}
              onChange={(e) => update({ dockBadge: e.target.checked })}
            />
            <span>{value.dockBadge ? t('已开启') : t('已关闭')}</span>
          </label>
        </div>
      </div>
      {failed && (
        <p className="field-hint" role="alert">
          {t('本机偏好存储不可用，当前设置仅在本次运行期间有效。')}
        </p>
      )}
    </section>
  );
}
