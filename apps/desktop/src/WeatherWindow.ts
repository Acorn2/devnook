import type { Scene } from './WorkbenchModel';
import { sceneSize } from './Scenery';
import { rainRenderer } from './RainWindow';
import { GL, Ink, program, rgb, skyProgram, WeatherFrame } from './WeatherGL';
import flakeVertex from './Snowflakes.vert?raw';
import flakeFragment from './Snowflakes.frag?raw';

type Weather = Exclude<Scene, 'plain'>;

function renderer(gl: GL, scene: Weather, ink: Ink) {
  const draw = scene === 'rain' ? rainRenderer(gl, ink) : snowRenderer(gl, ink);
  if (gl.getError() !== gl.NO_ERROR) throw Error('Weather setup failed');
  return (
    w: number,
    h: number,
    time: number,
    intensity: number,
    limited: boolean,
    storm: number | null,
  ) => {
    const [x, y] = sceneSize(
      w,
      h,
      Math.min(
        window.devicePixelRatio,
        limited ? 0.75 : 1.35,
        Math.sqrt((limited ? 800000 : 1800000) / (w * h)),
      ),
    );
    if (gl.canvas.width !== x || gl.canvas.height !== y) {
      gl.canvas.width = x;
      gl.canvas.height = y;
      gl.viewport(0, 0, x, y);
    }
    draw({
      w,
      h,
      x,
      y,
      time,
      intensity,
      limited,
      storm,
    });
  };
}

function snowRenderer(gl: GL, ink: Ink) {
  const sky = skyProgram(
    gl,
    ink,
    `
    void main() {
      vec2 uv = gl_FragCoord.xy / viewport;
      color = vec4(sky(vec2(uv.x, 1. - uv.y)), 1.);
    }`,
  );
  const viewport = gl.getUniformLocation(sky, 'viewport');
  const snow = program(gl, flakeVertex, flakeFragment);
  gl.useProgram(snow);
  gl.uniform3fv(gl.getUniformLocation(snow, 'snowLight'), rgb(ink('light')));
  const size = gl.getUniformLocation(snow, 'size');
  const scale = gl.getUniformLocation(snow, 'scale');
  const falling = gl.getUniformLocation(snow, 'time');
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  return ({ w, h, x, y, time, intensity, limited }: WeatherFrame) => {
    gl.useProgram(sky);
    gl.uniform2f(viewport, x, y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(snow);
    gl.uniform2f(size, w, h);
    gl.uniform1f(scale, x / w);
    gl.uniform1f(falling, time);
    gl.enable(gl.BLEND);
    const density = Math.min(2400, (w * h) / 670);
    gl.drawArrays(gl.POINTS, 0, Math.ceil(density * intensity * (limited ? 0.55 : 1)));
    gl.disable(gl.BLEND);
  };
}

// Keep WebGL off the shared display canvas. The other scenes, snapshots and
// context-loss path can all keep using their existing 2D context.
export function weatherWindow(
  ctx: CanvasRenderingContext2D,
  scene: Weather,
  ink: (key: string) => string,
  repaint: () => void,
) {
  const surface = document.createElement('canvas');
  let gl: GL | null = null;
  let draw: ReturnType<typeof renderer> | undefined;
  const release = () => {
    draw = undefined;
    surface.removeEventListener('webglcontextlost', lost);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
  };
  function lost() {
    release();
    repaint();
  }
  try {
    gl = surface.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (gl) {
      surface.addEventListener('webglcontextlost', lost);
      draw = renderer(gl, scene, ink);
    }
  } catch {
    release();
  }
  return {
    paint(
      w: number,
      h: number,
      time: number,
      amount: number,
      limited: boolean,
      storm: number | null,
    ) {
      if (!draw || !gl || gl.isContextLost()) return false;
      try {
        draw(w, h, time, amount, limited, storm);
        ctx.drawImage(surface, 0, 0, w, h);
        return true;
      } catch {
        release();
        return false;
      }
    },
    dispose: release,
  };
}
