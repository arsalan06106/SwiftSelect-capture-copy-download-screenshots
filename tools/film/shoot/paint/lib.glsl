#version 300 es
precision highp float; precision highp int;
uniform vec2 R; uniform int S, variant; out vec4 o;
#define PI 3.14159265
uint seed;
uint pcg(uint v){uint s=v*747796405u+2891336453u;uint w=((s>>((s>>28u)+4u))^s)*277803737u;return (w>>22u)^w;}
float rnd(){seed=pcg(seed);return float(seed)/4294967296.;}
void sow(){seed=pcg(uint(gl_FragCoord.x)+pcg(uint(gl_FragCoord.y)+pcg(uint(S)*7919u+3u)));}
float h1(vec2 p){uvec2 q=uvec2(ivec2(floor(p)));return float(pcg(q.x+pcg(q.y+77u)))/4294967296.;}
float h3(vec3 p){uvec3 q=uvec3(ivec3(floor(p)));return float(pcg(q.x+pcg(q.y+pcg(q.z+5u))))/4294967296.;}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+vec2(371,-913)));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
// value and slope
vec3 vnd(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.),d=30.*f*f*(f*(f-2.)+1.);float a=h1(i),b=h1(i+vec2(1,0)),c=h1(i+vec2(0,1)),e=h1(i+vec2(1,1));return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+e)*u.x*u.y,d*(vec2(b-a,c-a)+(a-b-c+e)*u.yx));}
const mat2 M2=mat2(.8,-.6,.6,.8);
float fbm(vec2 p,int n){float a=0.,b=.5;for(int i=0;i<n;i++){a+=b*vn(p);b*=.5;p=M2*p*2.03+13.7;}return a;}
float fbm3(vec3 p,int n){float a=0.,b=.5;for(int i=0;i<n;i++){a+=b*vn3(p);b*=.5;p=p*2.02+vec3(11.3,7.1,3.7);p.xy*=M2;}return a;}
float sat(float x){return clamp(x,0.,1.);} vec3 sat(vec3 x){return clamp(x,0.,1.);}
vec3 hex(int c){vec3 v=vec3((c>>16)&255,(c>>8)&255,c&255)/255.;return pow(v,vec3(2.2));}
vec3 aces(vec3 x){return sat((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14));}
