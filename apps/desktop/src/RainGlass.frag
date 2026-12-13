uniform sampler2D water;
uniform vec2 logicalSize;
uniform float time;
uniform float rain;
uniform float flash;
uniform float stormX;
uniform bool limited;

// A moving grid in CSS pixels. A drop stays inside its cell and has a
// different offset and length in every row, avoiding repeating dashed lines.
float streaks(vec2 position, vec2 cell, float speed, float slant) {
  vec2 p = vec2(position.x + slant * position.y, position.y) / cell;
  float lane = floor(p.x);
  float drift = fract(lane * 0.61803);
  p.y -= (time * speed * (0.78 + 0.44 * drift) / cell.y + drift);
  vec3 seed = fract(floor(p).xyx * vec3(0.1031, 0.11369, 0.13787));
  seed += dot(seed, seed.yzx + 19.19);
  vec3 r = fract((seed.xxy + seed.yzz) * seed.zyx);
  vec2 d = fract(p) - (0.16 + 0.68 * r.xy);
  float width = 1. - smoothstep(0., 1.15, abs(d.x) * cell.x);
  float tail = smoothstep(-0.06 - 0.09 * r.z, 0., d.y) * (1. - smoothstep(0., 0.026, d.y));
  return width * tail * (0.48 + 0.52 * r.z) * smoothstep(r.z - 0.18, r.z, rain);
}

void main() {
  vec2 coord = gl_FragCoord.xy / viewport;
  vec2 uv = vec2(coord.x, 1. - coord.y);
  vec2 pixel = 1. / viewport;
  vec2 wet = texture(water, coord).rg;
  vec2 slope = vec2(texture(water, coord - vec2(pixel.x, 0.)).r - texture(water, coord + vec2(pixel.x, 0.)).r,
                    texture(water, coord + vec2(0., pixel.y)).r - texture(water, coord - vec2(0., pixel.y)).r);
  float edge = smoothstep(0.02, 0.2, length(slope));
  float glass = max(edge * 0.76, smoothstep(0.003, 0.065, wet.r));
  vec3 normal = normalize(vec3(slope * 3.4, 1.));
  vec2 lens = uv - normal.xy * vec2(0.07, 0.18) * glass;
  vec3 base = sky(lens);
  vec2 cloud = (lens - vec2(stormX, 0.12)) * vec2(1.6, 1.);
  float pulse = flash * exp(-8. * dot(cloud, cloud));
  float wind = 0.14 + 0.017 * sin(time * 0.42);
  vec2 p = lens * logicalSize;
  float rainLight = 0.22 * streaks(p, vec2(13., 156.), 414., wind);
  if (!limited) rainLight += 0.105 * streaks(p + 47., vec2(9., 108.), 238., wind * 0.82);
  base += daylight * (0.13 * pulse + rainLight * (1. + pulse));
  if (glass > 0.) {
    float glint = pow(max(dot(normal, normalize(vec3(-0.43, -0.58, 0.72))), 0.), 20.);
    float foot = smoothstep(0.14, 0.9, normal.y);
    base *= 1. - 0.18 * edge * glass;
    base += daylight * glass * (0.22 * glint + 0.11 * foot + 0.025 * edge) * (1. + pulse);
  }
  color = vec4(base + daylight * wet.g * 0.03, 1.);
}
