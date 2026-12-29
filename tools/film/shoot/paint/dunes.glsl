// Dunes at the end of the day, with a moon.
float ridge(vec2 p){vec2 i=floor(p.xx);float x=fract(p.x);return x<.72?smoothstep(0.,1.,x/.72):1.-smoothstep(0.,1.,(x-.72)/.28);}
float hgt(vec2 p,int n){
  vec2 w=vec2(fbm(p*.0021,4),fbm(p*.0019+7.,4))-.5;vec2 q=p+w*560.;
  float a=ridge(vec2(q.x*.0021+q.y*.0009,0.))*105.*(.35+.9*fbm(p*.0011+3.,2));
  a+=ridge(vec2(q.x*.0064-q.y*.0021+2.,0.))*20.*fbm(p*.004,2);
  if(n>4){vec2 r=p+w*90.;float rp=sin(r.x*.52+r.y*.13+5.*vn(p*.03))*.5+.5;a+=pow(rp,1.6)*.42*smoothstep(1.,.2,fbm(p*.006,2)+.1);}
  return a;
}
void main(){
  sow();vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd())-.5*R)/R.y;
  vec3 ro=vec3(0.,0.,0.);ro.y=hgt(ro.xz,2)+34.;vec3 f=normalize(vec3(.12,-.045,1.)),r=normalize(cross(vec3(0,1,0),f)),u=cross(f,r),rd=normalize(uv.x*r+uv.y*u+1.7*f);
  vec3 L=normalize(vec3(-.86,.24,.36));float t=2.;bool hit=false;
  for(int i=0;i<460;i++){vec3 p=ro+rd*t;float h=p.y-hgt(p.xz,5);if(h<.0009*t){hit=true;break;}if(t>4200.)break;t+=max(.34*h,.03);}
  float y=max(rd.y,0.);vec3 sk=mix(hex(0xffb48a),hex(0x4a5fae),pow(smoothstep(0.,.5,y),.62));sk=mix(sk,hex(0xff8f74),exp(-y*10.)*.5);
  vec2 q=rd.xz/(rd.y+.1);float cl=smoothstep(.5,.9,fbm(q*vec2(.5,1.6)+8.,6));sk=mix(sk,hex(0xffc4ae),cl*.5*smoothstep(.0,.2,y));
  vec3 md=normalize(vec3(.34,.16,1.));vec3 c=sk;
  float m=length(rd-md);if(!hit){float dsk=smoothstep(.0372,.0366,m);vec3 mn=normalize((rd-md)/.037+vec3(0,0,-1)*sqrt(max(0.,1.-m*m/.037/.037)));float lit=sat(dot(mn,normalize(vec3(-.8,.35,-.35)))*1.6);c=mix(c,c*.86+vec3(1.,.93,.86)*lit*(.72+.35*fbm(rd.xy*160.,5)),dsk);c+=hex(0xffe0c8)*.05*exp(-m*18.);}
  if(hit){
    vec3 p=ro+rd*t;float e=max(.04,t*.0007);vec3 n=normalize(vec3(hgt(p.xz-vec2(e,0),5)-hgt(p.xz+vec2(e,0),5),2.*e,hgt(p.xz-vec2(0,e),5)-hgt(p.xz+vec2(0,e),5)));
    float sh=1.,k=1.;for(int i=0;i<70;i++){vec3 s=p+n*.3+L*k;float h=s.y-hgt(s.xz,3);sh=min(sh,16.*h/k);if(sh<.001||k>900.)break;k+=clamp(h*.7,1.5,30.);}sh=sat(sh);
    vec3 sand=mix(hex(0xe08a52),hex(0xf0a56c),fbm(p.xz*.02,4));sand*=.93+.14*h1(p.xz*18.);
    float d=sat(dot(n,L));c=sand*(vec3(3.4,2.,1.25)*d*sh+hex(0x6f7fd0)*.42*(.5+.5*n.y)+vec3(.5,.22,.16)*sat(dot(n,normalize(vec3(.8,.1,-.4))))*.5);
    vec3 hv=normalize(L-rd);c+=vec3(1.,.7,.5)*pow(sat(dot(n,hv)),24.)*.18*sh*d;
    c=mix(c,mix(hex(0xff9d80),hex(0x8a78c0),.35),1.-exp(-pow(t*.00033,1.4)));
  }
  o=vec4(aces(max(c,0.)*.86),1);
}
