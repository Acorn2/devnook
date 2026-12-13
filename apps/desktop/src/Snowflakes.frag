#version 300 es
precision highp float;
in vec4 flake;
uniform vec3 snowLight;
out vec4 color;
void main() {
  vec2 p=gl_PointCoord*2.-1.;
  p=mat2(flake.x,-flake.y,flake.y,flake.x)*p;
  p.y*=1.+(1.-flake.z)*(0.22+0.58*abs(flake.x));
  float radius=length(p);
  float crystal=1.-smoothstep(0.32,1.,radius);
  float nearFlake=exp(-3.1*radius*radius)*(1.-smoothstep(0.8,1.,radius));
  color=vec4(snowLight,flake.w*mix(crystal,nearFlake*0.5,flake.z));
}
