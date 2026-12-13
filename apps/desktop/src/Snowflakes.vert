#version 300 es
precision highp float;

uniform vec2 size;
uniform float scale;
uniform float time;
out vec4 flake;

float hash(float x) {
  x=fract(x*0.1031);
  x*=x+33.33;
  return fract(x*(x+x));
}

void main() {
  float id=float(gl_VertexID)+1.;
  vec2 seed=vec2(hash(id),hash(id+1381.5));
  float depth=pow(hash(id+73.7),2.4);
  float phase=hash(id+54.2)*6.283;
  float speed=(13.+69.*depth)*(0.75+0.5*hash(id+40.2));
  // Different regions share a gust. Smaller eddies and tumbling are independent.
  float breeze=sin(0.33*time+seed.x*3.)*0.65+sin(0.16*time+seed.y*4.)*0.35;
  float flutter=time*(0.62+depth*0.68)+phase;
  float spin=phase+time*(0.55+hash(id+31.9));
  vec2 travel=vec2(time*(3.+9.*depth)+(16.+52.*depth)*breeze
                    +sin(flutter)*(4.+10.*depth),speed*time+2.*cos(flutter));
  vec2 span=size+40.;
  vec2 xy=mod(seed*span+travel,span)-20.;
  gl_Position=vec4((xy/size-0.5)*vec2(2.,-2.),0.,1.);
  float blur=smoothstep(0.72,1.,depth);
  float diameter=(2.3+depth*5.7+blur*13.)*(0.67+0.52*hash(id+500.1));
  gl_PointSize=max(1.5,diameter*scale);
  flake=vec4(cos(spin),sin(spin),blur,(0.55+0.42*sin(1.9*spin)*sin(1.9*spin))*(0.72+0.28*depth));
}
