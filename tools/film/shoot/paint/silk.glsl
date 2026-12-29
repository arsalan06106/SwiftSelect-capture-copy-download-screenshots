// Folded light: covers for the made-up record label.
void main(){
  sow();vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd())-.5*R)/R.y;float k=float(variant);
  vec2 p=uv*(variant==2?1.1:.85)+vec2(k*7.3,k*3.1);mat2 m=mat2(cos(k),sin(k),-sin(k),cos(k));p=m*p;
  vec2 q=vec2(fbm(p,4),fbm(p+5.2,4)),w=vec2(fbm(p+2.4*q+1.7,4),fbm(p+2.4*q+9.2,4));
  #define F(v) sin(8.*fbm(p+(v)+2.1*w,3)+9.*q.x)
  float e=.004,h=F(vec2(0)),hx=F(vec2(e,0)),hy=F(vec2(0,e));vec3 n=normalize(vec3(-(hx-h)/e*.16,-(hy-h)/e*.16,1.));
  vec3 A=variant==0?hex(0xff4a5a):variant==1?hex(0x14c8b0):variant==2?hex(0x6a3cff):hex(0xffa82a),B=variant==0?hex(0x5a1470):variant==1?hex(0x0a3a8c):variant==2?hex(0xff4fb0):hex(0xd8324e),C=variant==0?hex(0xffc08a):variant==1?hex(0xc8ffe8):variant==2?hex(0x5ad8ff):hex(0xffe9b0);
  vec3 c=mix(B,A,smoothstep(-.9,.9,h+w.x-.5));c=mix(c,C,smoothstep(.55,1.,n.y*.5+.5)*.7);
  vec3 L=normalize(vec3(-.5,.7,.6));float s=pow(sat(dot(reflect(-L,n),vec3(0,0,1))),26.);c=c*(.35+.9*sat(dot(n,L)))+s*mix(vec3(1),C,.4)*.9;
  c*=1.-.35*dot(uv,uv);o=vec4(sat(c),1);
}
