import type { Scene } from './WorkbenchModel';

type Sky = Exclude<Scene, 'plain'>;
type Context = CanvasRenderingContext2D;
type Ink = (name: string) => string;
const tau = 2 * Math.PI;

// Keep the backing store bounded even when a Retina window spans a large display.
export function sceneSize(width: number, height: number, dpr: number) {
  const scale = Math.min(dpr, 1.5, Math.sqrt(2_400_000 / (width * height)));
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))] as const;
}

function randomSource(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function buffer(w: number, h: number, scale: number) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = sceneSize(w, h, scale);
  const ctx = canvas.getContext('2d');
  ctx?.scale(canvas.width / w, canvas.height / h);
  return ctx;
}

// Shared soft sprite for out-of-focus foreground snow.
function halo(color: string) {
  const ctx = buffer(48, 48, 1);
  if (!ctx) return;
  const gradient = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.24, color + '9a');
  gradient.addColorStop(1, color + '00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 48, 48);
  return ctx.canvas;
}

// Seconds of visible animation, independent of particle speed. Single soft pulse
// with a longer decay, never a sequence of rapid flashes.
export function stormPulse(seconds: number) {
  const cycle = Math.floor(seconds / 29);
  const age = seconds - cycle * 29 - (cycle === 0 ? 1.5 : 1.5 + 7 * Math.sin(cycle * 4.2) ** 2);
  const strength =
    age < 0 || age >= 1.35
      ? 0
      : age < 0.25
        ? Math.sin(age * Math.PI * 2) ** 2
        : Math.cos(((age - 0.25) * Math.PI) / 2.2) ** 2;
  return { cycle, strength };
}

function lightning(
  ctx: Context,
  w: number,
  h: number,
  light: string,
  seconds: number,
  amount: number,
) {
  const { cycle, strength } = stormPulse(seconds);
  if (!strength) return;
  const x = w * (0.7 + 0.085 * Math.sin(cycle * 4.87));
  const glow = ctx.createRadialGradient(x, h * 0.12, 0, x, h * 0.12, h * 0.49);
  glow.addColorStop(0, light);
  glow.addColorStop(1, light + '00');
  ctx.fillStyle = glow;
  ctx.globalAlpha = strength * 0.13 * amount;
  ctx.fillRect(0, 0, w, h * 0.62);
}

export function createScene(ctx: Context, scene: Sky, w: number, h: number, ink: Ink) {
  const still = buffer(w, h, Math.min(1, ctx.canvas.width / w));
  if (!still) return;
  const sky = still.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, ink('top'));
  sky.addColorStop(1, ink('bottom'));
  still.fillStyle = sky;
  still.fillRect(0, 0, w, h);
  const random = randomSource(435);
  const points = Array.from({ length: Math.min(620, Math.ceil((w * h) / 1700)) }, () => ({
    x: random(),
    y: random(),
    z: random(),
  }));
  const light = ink('light');
  const glow = scene === 'snow' ? halo(light) : undefined;
  return (time: number, amount: number, limited: boolean, stormSeconds: number | null) => {
    ctx.globalAlpha = 1;
    ctx.drawImage(still.canvas, 0, 0, w, h);
    if (scene === 'rain' && stormSeconds !== null)
      lightning(ctx, w, h, light, stormSeconds, Math.sqrt(amount));
    ctx.fillStyle = ctx.strokeStyle = light;
    const count = Math.ceil(points.length * amount * (limited ? 0.6 : 1));
    const wind = Math.sin(time * 0.31);
    for (let i = 0; i < count; i++) {
      const { x, y, z } = points[i];
      const depth = z * z;
      if (scene === 'rain') {
        const drop = (y * h + time * (152 + depth * 385)) % (h + 44);
        const left = ((x * (w + 16) - drop * 0.13 + w + 16) % (w + 16)) - 8 + 5 * wind;
        const length = 7 + depth * 20;
        ctx.globalAlpha = 0.045 + depth * 0.14;
        ctx.lineWidth = 0.55 + depth * 0.68;
        ctx.beginPath();
        ctx.moveTo(left, drop);
        ctx.lineTo(left + length * 0.13, drop - length);
        ctx.stroke();
      } else {
        const top = ((y * (h + 24) + time * (11 + depth * 51)) % (h + 24)) - 12;
        const drift =
          wind * (9 + depth * 26) + Math.sin(time * (0.4 + z * 0.38) + y * 30) * (5 + z * 14);
        const left = ((x * (w + 24) + drift + w + 24) % (w + 24)) - 12;
        const alpha = 0.38 + z * 0.57;
        if (glow && z > 0.86 && !limited) {
          const r = 5 + depth * 6;
          ctx.globalAlpha = alpha * 0.6;
          ctx.drawImage(glow, left - r, top - r, r * 2, r * 2);
          if (z > 0.95) continue;
        }
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(left, top, 0.6 + depth * 2.25, 0, tau);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };
}

// Observe the WebView's delivery cadence, not the intentionally capped paints.
// Require sustained pressure and a longer recovery to avoid oscillating quality.
export function framePressure() {
  let evidence = 0;
  let limited = false;
  return (delta: number) => {
    const ms = Math.min(100, delta);
    const slow = delta > 32;
    // Slow callbacks accumulate pressure. While limited, count healthy time instead.
    evidence = Math.max(0, evidence + (slow !== limited ? ms : -ms));
    if (evidence >= (limited ? 6000 : 1500)) {
      limited = !limited;
      evidence = 0;
    }
    return limited;
  };
}
