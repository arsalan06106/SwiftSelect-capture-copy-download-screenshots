// Stoneware and small furniture under two soft boxes, traced.
struct H{float d;int m;};
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cyl(vec3 p,float h,float r,float k){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h)+k;return min(max(d.x,d.y),0.)+length(max(d,0.))-k;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float torus(vec3 p,float a,float b){return length(vec2(length(p.xy)-a,p.z))-b;}
float cr(float a,float b,float c,float d,float t){return b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(3.*(b-c)+d-a)));}
// a pot from eight radii between its foot and its rim, hollow
float pot(vec3 p,float H,float s[8],float wall){
  float y=clamp(p.y/H,0.,1.)*7.;int i=int(min(y,6.));float f=y-float(i);
  float r=cr(s[max(i-1,0)],s[i],s[i+1],s[min(i+2,7)],f),l=length(p.xz);
  float sl=(s[min(i+1,7)]-s[i])*7./H;float k=1./sqrt(1.+sl*sl);
  float outer=(l-r)*k;float d=max(outer,max(-p.y,p.y-H));
  float shell=abs((l-r+wall)*k)-wall*k;float open=max(shell,max(-p.y+wall*1.4,p.y-H));
  float solid=max(outer,max(-p.y,p.y-wall*2.));
  return min(open-.012,solid);
}
float speck(vec3 p){return vn3(p*58.);}
H U(H a,H b){if(a.d<b.d)return a;return b;}
H map(vec3 p){
  H h=H(p.y,0);h.d=min(h.d,smin(p.y,4.2-p.z,2.6)); // the paper sweep behind
  if(variant==0){
    h=U(h,H(rbox(p-vec3(-.15,.36,.25),vec3(2.5,.36,1.05),.06),5));
    vec3 q=p-vec3(-1.45,.72,.25);h=U(h,H(pot(q,1.95,float[8](.34,.52,.7,.74,.6,.32,.2,.27),.035),1));
    q=p-vec3(-.1,.72,-.05);h=U(h,H(pot(q,1.02,float[8](.3,.55,.72,.78,.76,.66,.52,.5),.04),2));
    q=p-vec3(1.08,.72,.35);h=U(h,H(pot(q,1.5,float[8](.26,.3,.33,.34,.33,.28,.15,.17),.03),3));
    q=p-vec3(1.72,.72,-.35);h=U(h,H(pot(q,.52,float[8](.2,.26,.29,.3,.3,.3,.3,.3),.03),4));
    q=p-vec3(-.72,.86,-.62);h=U(h,H(length(q)-.14,6));
  }else if(variant==1){h=U(h,H(pot(p,2.5,float[8](.42,.68,.92,.98,.82,.46,.27,.38),.04),1));}
  else if(variant==2){h=U(h,H(pot(p-vec3(0,.02,0),1.25,float[8](.36,.72,1.0,1.14,1.2,1.23,1.24,1.25),.045),2));}
  else if(variant==3){h=U(h,H(pot(p,2.75,float[8](.5,.56,.58,.58,.55,.36,.17,.2),.035),3));vec3 q=p-vec3(1.02,0.,-.5);h=U(h,H(pot(q,.8,float[8](.28,.34,.36,.36,.36,.36,.36,.36),.03),4));}
  else if(variant==4){h=U(h,H(pot(p-vec3(-.1,0,0),1.3,float[8](.52,.62,.66,.67,.67,.67,.67,.67),.04),4));vec3 q=p-vec3(.63,.68,0.);h=U(h,H(max(torus(q,.36,.075),-(q.x+.02)),4));h=U(h,H(cyl(p-vec3(-.1,1.1,0),.02,.62,.01),7));}
  else if(variant==5){h=U(h,H(cyl(p-vec3(0,.12,0),.12,.62,.05),2));h=U(h,H(cyl(p-vec3(0,1.1,0),.95,.045,.02),8));vec3 q=p-vec3(0,2.05,0);float y=clamp(q.y/.85,0.,1.);float l=length(q.xz);float r=mix(1.05,.12,pow(y,1.7));float d=max(abs(l-r)-.02,max(-q.y,q.y-.85))*.62;h=U(h,H(d,1));h=U(h,H(length(q-vec3(0,.12,0))-.2,9));}
  else{h=U(h,H(cyl(p-vec3(0,1.62,0),.11,.86,.07),5));for(int i=0;i<3;i++){float a=float(i)*2.0944+.5;vec2 k=vec2(cos(a),sin(a));vec3 q=p;q.xz-=k*mix(.86,.5,clamp(p.y/1.6,0.,1.));h=U(h,H(max(length(q.xz)-.075,p.y-1.6)*.9,5));}}
  return h;
}
vec3 back(){return variant==0?vec3(.80,.55,.42):variant==1?vec3(.62,.70,.62):variant==2?vec3(.86,.66,.50):variant==3?vec3(.60,.66,.80):variant==4?vec3(.88,.62,.60):variant==5?vec3(.90,.78,.55):vec3(.58,.72,.74);}
vec3 albedo(int m,vec3 p){
  if(m==0)return back();float s=speck(p);float dk=mix(1.,.45,smoothstep(.77,.83,s));
  if(m==1)return vec3(.84,.80,.72)*dk;
  if(m==2)return mix(vec3(.62,.24,.13),vec3(.70,.31,.18),fbm3(p*vec3(3,14,3),4))*mix(1.,.7,smoothstep(.78,.84,s));
  if(m==3)return mix(vec3(.10,.24,.27),vec3(.20,.42,.42),smoothstep(.2,1.6,p.y+.5*fbm3(p*3.,4)))*mix(1.,1.5,smoothstep(.76,.8,s));
  if(m==4)return mix(vec3(.88,.60,.56),vec3(.93,.72,.66),fbm3(p*4.,3))*dk;
  if(m==5){float g=fbm3(p*vec3(1.4,16.,16.)+3.,5);return mix(vec3(.50,.30,.16),vec3(.70,.47,.28),g);}
  if(m==6)return vec3(.85,.46,.08);if(m==7)return vec3(.10,.045,.02);if(m==8)return vec3(.75,.55,.28);
  return vec3(1);
}
vec3 env(vec3 d){vec3 c=mix(vec3(.62,.60,.60),vec3(.9,.92,1.),smoothstep(-.2,.9,d.y))*.42;
  vec2 a=d.xz/max(abs(d.x),1e-3);if(d.x<0.){vec2 q=vec2(d.z,d.y)/-d.x;float b=smoothstep(.06,.0,max(abs(q.x+.25)-.62,abs(q.y-.75)-.55));c+=b*vec3(9.5,8.6,7.6);}
  else{vec2 q=vec2(d.z,d.y)/max(d.x,1e-3);float b=smoothstep(.06,.0,max(abs(q.x+.2)-.35,abs(q.y-.6)-.8));c+=b*vec3(1.5,1.8,2.4);}
  return c;}
vec3 nor(vec3 p){vec2 e=vec2(.0008,0);return normalize(vec3(map(p+e.xyy).d-map(p-e.xyy).d,map(p+e.yxy).d-map(p-e.yxy).d,map(p+e.yyx).d-map(p-e.yyx).d));}
vec3 cosd(vec3 n){float a=2.*PI*rnd(),z=2.*rnd()-1.;float r=sqrt(max(0.,1.-z*z));return normalize(n+vec3(r*cos(a),r*sin(a),z)*.999);}
void main(){
  sow();vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd())-.5*R)/R.y;
  vec3 ro=variant==0?vec3(.35,2.1,-6.6):vec3(.3,2.35,-6.4),ta=variant==0?vec3(.0,1.12,.1):variant==2?vec3(0,.62,0):variant==4?vec3(.1,.66,0):variant==6?vec3(0,.85,0):variant==5?vec3(0,1.42,0):vec3(variant==3?.25:0.,1.18,0);
  float zoom=variant==0?1.82:variant==2?1.85:variant==4?2.45:variant==6?2.0:variant==5?1.8:1.72;
  vec3 f=normalize(ta-ro),r=normalize(cross(vec3(0,1,0),f)),u=cross(f,r),rd=normalize(uv.x*r+uv.y*u+zoom*f);
  float fd=length(ta-ro);vec2 le=vec2(sqrt(rnd()),2.*PI*rnd());vec3 fp=ro+rd*fd/dot(rd,f);ro+=(r*cos(le.y)+u*sin(le.y))*le.x*.035;rd=normalize(fp-ro);
  vec3 c=vec3(0),T=vec3(1);
  for(int b=0;b<5;b++){
    float t=.01;H h;bool hit=false;for(int i=0;i<150;i++){h=map(ro+rd*t);if(h.d<.0006){hit=true;break;}t+=h.d*.85;if(t>24.)break;}
    if(!hit){c+=T*env(rd);break;}
    vec3 p=ro+rd*t,n=nor(p);if(dot(n,rd)>0.)n=-n;if(h.m==9){c+=T*vec3(9.,6.2,3.4);break;}
    vec3 al=albedo(h.m,p);float gl=h.m==0?0.:h.m==5?.35:h.m==2?.25:h.m==8?1.:.9,rough=h.m==8?.18:h.m==5?.3:h.m==2?.38:.07+.05*vn3(p*9.);
    float fr=.04+.96*pow(1.-sat(dot(n,-rd)),5.);if(h.m==8)fr=.85;
    if(rnd()<fr*gl){rd=normalize(reflect(rd,n)+cosd(n)*rough*rough*2.);if(h.m==8)T*=al;if(dot(rd,n)<0.)rd=reflect(rd,n);}
    else{T*=al;rd=cosd(n);}
    ro=p+n*.002;if(b>2){float q=max(T.x,max(T.y,T.z));if(rnd()>q)break;T/=q;}
  }
  c=min(c,vec3(12));vec2 v=gl_FragCoord.xy/R-.5;o=vec4(c,1);
  // developed at the end: the sum is linear light, so tone each sample softly
  o.rgb=o.rgb*.78;
}
