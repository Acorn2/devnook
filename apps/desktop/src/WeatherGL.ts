export type Ink = (key: string) => string;
export type WeatherFrame = {
  w: number;
  h: number;
  x: number;
  y: number;
  time: number;
  intensity: number;
  limited: boolean;
  storm: number | null;
};
export function rgb(hex: string) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
}
const quad = `#version 300 es
void main(){
  vec2 corner=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(corner*2.-1.,0.,1.);
}`;

export type GL = WebGL2RenderingContext;

export function program(gl: GL, vertex: string, pixel: string) {
  const pipeline = gl.createProgram();
  if (!pipeline) throw Error('Weather program unavailable');
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, pixel],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) throw Error('Weather shader unavailable');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(pipeline, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(pipeline);
  if (!gl.getProgramParameter(pipeline, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(pipeline) ?? 'Weather shader failed');
  return pipeline;
}

// Both effects use the same horizon-free gradient in screen coordinates.
export function skyProgram(gl: GL, ink: Ink, fragment: string) {
  const source = `#version 300 es
precision highp float;
uniform vec2 viewport;
uniform vec3 topColor;
uniform vec3 bottomColor;
uniform vec3 daylight;
out vec4 color;
vec3 sky(vec2 uv) {
  float t = clamp(uv.y + 0.16 * (0.5 - uv.x), 0., 1.);
  return mix(topColor, bottomColor, t);
}
`;
  const sky = program(gl, quad, source + fragment);
  gl.useProgram(sky);
  gl.uniform3fv(gl.getUniformLocation(sky, 'topColor'), rgb(ink('top')));
  gl.uniform3fv(gl.getUniformLocation(sky, 'bottomColor'), rgb(ink('bottom')));
  gl.uniform3fv(gl.getUniformLocation(sky, 'daylight'), rgb(ink('light')));
  return sky;
}

export function texture(gl: GL) {
  const tex = gl.createTexture();
  if (!tex) throw Error('Weather texture unavailable');
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return tex;
}
