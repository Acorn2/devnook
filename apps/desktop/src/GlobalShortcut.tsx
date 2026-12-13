import { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Keyboard } from 'lucide-react';
import { call, native } from './api';
import { t } from './i18n';
import Select from './Select';
import { bindings, savedBinding, launchDisposition, type Binding } from './GlobalShortcutModel';

const storageKey = 'devnook.quickLaunchShortcut';
type Origin = 'visible' | 'hidden' | 'minimized';
type Failure = { binding: Binding; reason: string; initial: boolean };

function readBinding(): Binding {
  try {
    return savedBinding(localStorage.getItem(storageKey));
  } catch {
    return savedBinding(null);
  }
}

function label(binding: Binding) {
  return {
    control_command_k: '⌃ ⌘ K',
    option_shift_space: '⌥ ⇧ ' + t('空格'),
    control_shift_d: '⌃ ⇧ D',
    off: t('停用'),
  }[binding];
}

// Lives in the main WebView for the entire GUI session, even when Settings is closed.
export function useGlobalShortcut({
  visible,
  blocked,
  launcherOpen,
  setTool,
  report,
}: {
  visible: boolean;
  blocked: boolean;
  launcherOpen: boolean;
  setTool: (tool: 'launcher' | null) => void;
  report: (error: unknown) => void;
}) {
  const [binding, setBinding] = useState(readBinding);
  const [active, setActive] = useState<Binding>('off');
  const [busy, setBusy] = useState(native);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [request, setRequest] = useState<{ origin: Origin } | null>(null);
  const initial = useRef(binding);
  const origin = useRef<Origin>('visible');

  async function configure(next: Binding, save = true) {
    setBusy(true);
    try {
      await call('set_quick_launch_shortcut', { binding: next });
      setActive(next);
      setBinding(next);
      setFailure(null);
      if (save) {
        try {
          localStorage.setItem(storageKey, next);
          setStorageError(false);
        } catch {
          setStorageError(true);
        }
      }
    } catch (error) {
      setFailure({ binding: next, reason: String(error), initial: !save });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    // Bind only after the targeted listener is ready. Strict Mode can dispose
    // the first subscription while the native listen request is still pending.
    void getCurrentWindow()
      .listen<Origin>('devnook:quick-launch', ({ payload }) => {
        if (!cancelled) setRequest({ origin: payload });
      })
      .then((stop) => {
        if (cancelled) return stop();
        unsubscribe = stop;
        void configure(initial.current, false);
      })
      .catch(() => {
        if (!cancelled) {
          setFailure({ binding: initial.current, reason: 'listener', initial: true });
          setBusy(false);
        }
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!launcherOpen) origin.current = 'visible';
    if (!request) return;
    const action = launchDisposition({
      visible,
      blocked,
      launcherOpen,
      dialogOpen: !!document.querySelector('dialog[open]'),
    });
    if (action === 'wait') {
      const timeout = window.setTimeout(() => setRequest(null), 1500);
      return () => window.clearTimeout(timeout);
    }
    setRequest(null);
    if (action === 'refocus') {
      document.querySelector<HTMLInputElement>('dialog.launcher[open] input')?.focus();
    } else if (action === 'open') {
      origin.current = request.origin;
      setTool('launcher');
    }
  }, [request, visible, blocked, launcherOpen, setTool]);

  function dismiss() {
    const previous = origin.current;
    origin.current = 'visible';
    setTool(null);
    if (previous !== 'visible') {
      void call('restore_quick_launch_window', { origin: previous }).catch(report);
    }
  }
  return {
    binding,
    busy,
    failure,
    storageError,
    dismiss,
    shortcut: active === 'off' ? '' : label(active),
    change: (next: string) => {
      const key = bindings.find((key) => key === next);
      if (key && !busy && native && failure?.reason !== 'listener') void configure(key);
    },
  };
}

export function ShortcutSettings({ settings }: { settings: ReturnType<typeof useGlobalShortcut> }) {
  const { binding, busy, failure, storageError, change, shortcut } = settings;
  const unavailable = failure?.reason === 'listener';
  return (
    <section className="settings-section shortcut-settings" aria-labelledby="shortcut-title">
      <div className="settings-section-title">
        <Keyboard size={20} />
        <div>
          <h2 id="shortcut-title">{t('全局快速启动')}</h2>
          <p id="shortcut-hint">
            {!native
              ? t('仅在 macOS 桌面应用中可用。')
              : shortcut
                ? t('在其他应用中按 {{0}} 搜索服务。关闭主窗口后仍可使用。', [shortcut])
                : t('在 DevNook 主窗口内仍可按 ⌘K 快速启动。')}
          </p>
        </div>
      </div>
      <Select
        aria-label={t('全局快捷键')}
        aria-describedby="shortcut-hint"
        value={binding}
        options={bindings.map((value) => ({ value, label: label(value) }))}
        disabled={!native || busy || unavailable}
        onValueChange={change}
      />
      {failure && (
        <div role="alert">
          {unavailable
            ? t('快捷键监听不可用，请重新打开 DevNook。')
            : failure.reason === 'release_failed'
              ? t('无法释放原快捷键，请重试。')
              : failure.reason === 'registration_failed'
                ? t('无法注册 {{0}}，可能已被其他应用占用。请更换组合或重试。', [
                    label(failure.binding),
                  ])
                : t('全局快捷键暂不可用。')}
          {!unavailable && (
            <button
              type="button"
              className="button small secondary"
              disabled={busy}
              onClick={() => change(failure.binding)}
            >
              {t('重试')}
            </button>
          )}
        </div>
      )}
      {storageError && (
        <p role="alert">{t('快捷键已生效，但无法保存，下次启动可能恢复原设置。')}</p>
      )}
    </section>
  );
}
