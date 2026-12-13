import fragment from './RainGlass.frag?raw';
import { vertexLimit, rainDrops } from './RainDrops';
import { GL, Ink, WeatherFrame, program, texture, skyProgram } from './WeatherGL';
import { stormPulse } from './Scenery';

const dropsVertex = `#version 300 es
layout(location=0) in vec4 bead;
uniform vec2 size;
uniform float scale;
out vec3 shape;
void main(){
  float stretch = max(bead.w,0.)*1.25;
  float radius = bead.z;
  vec2 center = bead.xy-vec2(0.,radius*stretch*0.72);
  gl_Position=vec4((center/size-0.5)*vec2(2.,-2.),0.,1.);
  gl_PointSize=max(1.,2.*radius*scale*(1.+stretch));
  shape=vec3(radius,stretch,bead.w);
}`;
const dropsFragment = `#version 300 es
precision highp float;
in vec3 shape;
out vec4 color;
void main(){
  vec2 p=(gl_PointCoord*2.-1.)*(1.+shape.y);
  p.y-=shape.y*0.72;
  p.y/=1.+max(0.,-p.y)*0.49*max(shape.z,0.);
  p.x*=1.-clamp(p.y,-1.,1.)*0.14;
  float cap=max(0.,1.-dot(p,p));
  float height=pow(cap,0.72)*shape.x;
  color=shape.z<0. ? vec4(height*0.009,cap*0.38,0.,1.) : vec4(height*0.11,0.,0.,1.);
}`;
export function rainRenderer(gl: GL, ink: Ink) {
  const beads = program(gl, dropsVertex, dropsFragment);
  const glass = skyProgram(gl, ink, fragment);
  const buffer = gl.createBuffer();
  const framebuffer = gl.createFramebuffer();
  if (!buffer || !framebuffer) throw Error('Rain buffer unavailable');
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertexLimit * 16, gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  const water = texture(gl);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, water, 0);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(glass);
  const loc = (name: string) => gl.getUniformLocation(glass, name);
  const size = gl.getUniformLocation(beads, 'size');
  const scale = gl.getUniformLocation(beads, 'scale');
  const viewport = loc('viewport'),
    clock = loc('time'),
    rain = loc('rain'),
    flash = loc('flash'),
    stormX = loc('stormX'),
    low = loc('limited');
  gl.uniform1i(loc('water'), 0);
  const logicalSize = loc('logicalSize');
  let width = 0,
    height = 0,
    pixelsX = 0,
    pixelsY = 0;
  let drops: ReturnType<typeof rainDrops>;
  return ({ w, h, x, y, time, intensity: amount, limited, storm }: WeatherFrame) => {
    if (width !== w || height !== h) {
      width = w;
      height = h;
      drops = rainDrops(w, h);
    }
    if (pixelsX !== x || pixelsY !== y) {
      pixelsX = x;
      pixelsY = y;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, x, y, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Rain framebuffer unavailable');
      gl.useProgram(glass);
      gl.uniform2f(viewport, x, y);
    }
    const vertices = drops(time, amount, limited);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.useProgram(beads);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.uniform2f(size, w, h);
    gl.uniform1f(scale, x / w);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
    gl.drawArrays(gl.POINTS, 0, vertices.length / 4);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(glass);
    const pulse = storm === null ? null : stormPulse(storm);
    gl.uniform1f(flash, (pulse?.strength ?? 0) * Math.sqrt(amount));
    gl.uniform1f(stormX, 0.7 + 0.085 * Math.sin((pulse?.cycle ?? 0) * 4.87));
    gl.uniform2f(logicalSize, w, h);
    gl.uniform1f(clock, time);
    gl.uniform1f(rain, amount);
    gl.uniform1i(low, limited ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
