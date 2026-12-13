import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CloudRain, Moon, SlidersHorizontal, Snowflake, Sun } from 'lucide-react';
import { call, native } from './api';
import { t } from './i18n';
import { weatherWindow } from './WeatherWindow';
import { createScene, framePressure, sceneSize } from './Scenery';
import type { Atmosphere } from './WorkbenchModel';
import type { useAtmosphere } from './WorkbenchPreferences';
import type { Appearance } from './Appearance';

export type AtmospherePreference = ReturnType<typeof useAtmosphere>;

export function AtmosphereSettings({
  preference,
  appearance,
  changeAppearance,
}: {
  preference: AtmospherePreference;
  appearance: Appearance;
  changeAppearance?: (appearance: Appearance) => void;
}) {
  const { value, change, toggle, failed } = preference;
  const enabled = value.scene !== 'plain';
  const light = appearance === 'light';
  const reduced = useReducedMotion();
  const WeatherIcon = light ? Snowflake : CloudRain;
  const labels = { intensity: t('强度'), speed: t('速度'), opacity: t('不透明度') };
  return (
    <section className="settings-section atmosphere-settings">
      {changeAppearance && (
        <div className="scene-theme" role="group" aria-label={t('配色模式')}>
          {(['light', 'dark'] as const).map((mode) => {
            const Icon = mode === 'light' ? Sun : Moon;
            return (
              <button
                type="button"
                key={mode}
                aria-pressed={mode === appearance}
                onClick={() => changeAppearance(mode)}
              >
                <Icon size={15} />
                {mode === 'light' ? t('浅色') : t('暗色')}
              </button>
            );
          })}
        </div>
      )}
      <div className="settings-section-title">
        <SlidersHorizontal size={18} />
        <div>
          <h2>{t('动态背景')}</h2>
          <p>
            {enabled && reduced
              ? t('已开启减少动态效果，背景保持静止。')
              : t('浅色显示初雪，暗色显示雨夜。')}
          </p>
        </div>
      </div>
      <div className="scene-current">
        <WeatherIcon size={19} aria-hidden="true" />
        <span>{light ? t('初雪') : t('雨夜')}</span>
        <button
          type="button"
          className="scene-toggle"
          role="switch"
          aria-checked={enabled}
          aria-label={t('动态背景')}
          onClick={toggle}
        />
      </div>
      {enabled && (
        <div className="scene-levels">
          {(['intensity', 'speed', 'opacity'] as const).map((key) => (
            <label key={key}>
              {labels[key]} <output>{value[key]}%</output>
              <input
                type="range"
                aria-label={labels[key]}
                aria-valuetext={value[key] + '%'}
                disabled={reduced && key === 'speed'}
                style={{ backgroundSize: ((value[key] - 10) / 90) * 100 + '% 4px, 100% 4px' }}
                min={10}
                max={100}
                step={5}
                value={value[key]}
                onChange={(e) => change({ ...value, [key]: e.target.valueAsNumber })}
              />
            </label>
          ))}
          {value.scene === 'rain' && (
            <label className="scene-lightning">
              <input
                type="checkbox"
                disabled={reduced}
                checked={value.lightning}
                onChange={(e) => change({ ...value, lightning: e.target.checked })}
              />
              <span>
                {t('远处闪电')}
                <small>{t('偶尔轻微亮起，开启减少动态效果时停用。')}</small>
              </span>
            </label>
          )}
        </div>
      )}
      {failed && <p role="alert">{t('本机偏好无法保存，重新打开后可能恢复默认。')}</p>}
    </section>
  );
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return reduced;
}

// All distances are CSS pixels. Keep the scene deterministic across theme or slider changes.
export function Scenery({
  value,
  visible,
  reduced,
}: {
  value: Atmosphere;
  visible: boolean;
  reduced: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { scene, speed, intensity, opacity, lightning } = value;
  const elapsed = useRef(0);
  const storm = useRef(0);
  const controls = useRef({ speed, intensity, lightning });
  const repaint = useRef<() => void>(undefined);
  const previous = useRef(scene);
  const [retainFrame, setRetainFrame] = useState(scene !== 'plain');
  useLayoutEffect(() => {
    if (lightning !== controls.current.lightning) storm.current = 0;
    controls.current = { speed, intensity, lightning };
    repaint.current?.();
  }, [speed, intensity, lightning]);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const from = previous.current;
    previous.current = scene;
    if (from !== scene || reduced) storm.current = 0;
    const animate = visible && !reduced && !document.hidden;
    if (scene === 'plain') {
      if (!canvas || !animate || from === 'plain') {
        setRetainFrame(false);
        return;
      }
      // Fade the last frame without keeping the renderer or polling alive.
      const fade = canvas.animate([{ opacity: opacity / 100 }, { opacity: 0 }], {
        duration: 440,
        fill: 'forwards',
      });
      fade.onfinish = () => setRetainFrame(false);
      return () => {
        fade.onfinish = null;
        fade.cancel();
      };
    }
    setRetainFrame(true);
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !visible) return;
    let snapshot: HTMLCanvasElement | undefined;
    if (animate && from !== scene && from !== 'plain') {
      snapshot = document.createElement('canvas');
      snapshot.width = canvas.width;
      snapshot.height = canvas.height;
      snapshot.getContext('2d')?.drawImage(canvas, 0, 0);
    }
    const started = performance.now();
    const css = getComputedStyle(canvas);
    const color = (name: string) => css.getPropertyValue('--sky-' + name).trim();
    let render: ReturnType<typeof createScene>;
    const weather = weatherWindow(ctx, scene, color, () => {
      render = undefined;
      if (width && height) paint();
    });
    let frame = 0,
      last = 0,
      sampled = 0,
      width = 0,
      height = 0;
    let powerLimit = false,
      busy = false,
      disposed = false,
      nextCheck = 0;
    const pressure = framePressure();
    const paint = () => {
      const amount = controls.current.intensity / 100;
      const limited = powerLimit || busy;
      const pulse =
        scene === 'rain' && controls.current.lightning && !reduced ? storm.current : null;
      if (!weather.paint(width, height, elapsed.current, amount, limited, pulse)) {
        render ??= createScene(ctx, scene, width, height, color);
        render?.(elapsed.current, amount, limited, pulse);
      }
      if (snapshot) {
        const progress = Math.min(1, (performance.now() - started) / 520);
        ctx.globalAlpha = 1 - progress * progress * (3 - 2 * progress);
        ctx.drawImage(snapshot, 0, 0, width, height);
        ctx.globalAlpha = 1;
        if (progress >= 1) snapshot = undefined;
      }
    };
    const resize = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const [pixelsX, pixelsY] = sceneSize(w, h, window.devicePixelRatio);
      if (width === w && height === h && canvas.width === pixelsX && canvas.height === pixelsY)
        return;
      width = w;
      height = h;
      canvas.width = pixelsX;
      canvas.height = pixelsY;
      ctx.setTransform(pixelsX / w, 0, 0, pixelsY / h, 0, 0);
      render = undefined;
      paint();
    };
    resize();
    repaint.current = paint;
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const tick = (now: number) => {
      if (native && now >= nextCheck) {
        nextCheck = now + 30000;
        void call<boolean>('limit_background_animation')
          .then((limit) => {
            if (!disposed) powerLimit = limit === true;
          })
          .catch(() => {
            powerLimit = false;
          });
      }
      if (sampled) busy = pressure(now - sampled);
      sampled = now;
      if (!last) last = now;
      if (now - last >= 1000 / (powerLimit || busy ? 12 : 24)) {
        const seconds = Math.min(150, now - last) / 1000;
        elapsed.current += (seconds * controls.current.speed) / 50;
        if (scene === 'rain' && controls.current.lightning) storm.current += seconds;
        last = now;
        paint();
      }
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      last = sampled = nextCheck = 0;
      if (!reduced && !document.hidden) frame = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      disposed = true;
      weather.dispose();
      repaint.current = undefined;
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [scene, visible, reduced]);
  return scene === 'plain' && !retainFrame ? null : (
    <canvas
      ref={ref}
      className="workspace-sky"
      data-scene={scene}
      style={{ opacity: opacity / 100 }}
      aria-hidden="true"
    />
  );
}
