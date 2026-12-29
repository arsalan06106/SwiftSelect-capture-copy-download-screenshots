// Mountains over still water: 0 first light, 1 northern lights, 2 dusk.
const float SC=.0032;
float terr(vec2 p,int n){
  p*=SC;p+=variant==1?vec2(31.3,-8.2):variant==2?vec2(-9.4,11.3):vec2(8.37,4.21);
  float a=0.,b=1.;vec2 d=vec2(0);
  for(int i=0;i<n;i++){vec3 v=vnd(p);d+=v.yz;a+=b*v.x/(1.+dot(d,d));b*=.5;p=M2*p*2.;}
  return a;
}
float hgt(vec2 p,int n){
  float shore=smoothstep(40.,520.,abs(p.x+30.*sin(p.y*.004))+max(0.,p.y-1150.)*.9-90.);
  float near=smoothstep(260.,0.,p.y)*smoothstep(20.,150.,p.x);// a spit of rock in front
  float e=terr(p,n);
  return -26.+e*(330.*shore+0.)*(.45+.75*smoothstep(100.,1500.,p.y))+shore*8.+near*(30.*terr(p*5.,n)-2.);
}
vec3 nrm(vec2 p,float e,int n){return normalize(vec3(hgt(p-vec2(e,0),n)-hgt(p+vec2(e,0),n),2.*e,hgt(p-vec2(0,e),n)-hgt(p+vec2(0,e),n)));}
vec3 sunD(){return normalize(variant==0?vec3(-.66,.2,-.42):variant==1?vec3(.3,.8,-.3):vec3(.3,.075,.9));}
vec3 sky2(vec3 d,float disc){
  float y=max(d.y,0.);vec3 L=sunD();float s=max(dot(d,L),0.);
  if(variant==1){
    vec3 c=mix(hex(0x0c2238),hex(0x030818),smoothstep(0.,.55,y));
    for(int i=0;i<2;i++){float k=float(i);vec2 q=vec2(d.x/(d.y+.12)*1.1+k*2.1,k*4.);float w=fbm(q*vec2(1.1,1.)+vec2(0,2.),4);float at=.16+.2*w+.1*k+.05*sin(q.x*2.);float ray=.55+.45*vn(vec2(q.x*26.+w*20.,k));
      float band=exp(-max(y-at,0.)*7.5)*smoothstep(at-.045,at+.02,y);c+=band*ray*mix(hex(0x20f0a0),hex(0x8a3cff),sat((y-at)*4.2))*.42*smoothstep(.25,.7,w+.08);}
    vec2 st=d.xy/(abs(d.z)+.2)*420.;float r=h1(st);vec2 f=fract(st)-.5;c+=step(.985,r)*exp(-dot(f,f)*34.)*vec3(.9,.95,1.)*(r-.98)*45.*smoothstep(.05,.3,y);
    return c;
  }
  vec3 c=variant==0?mix(hex(0xffae94),hex(0x4f86cc),pow(smoothstep(0.,.36,y),.75)):mix(hex(0xf08a5c),hex(0x3b3f7c),pow(smoothstep(0.,.45,y),.6));
  if(variant==0)c=mix(c,hex(0xf9dfcb),exp(-y*7.)*.7);else c=mix(c,hex(0xffc27a),exp(-y*9.)*.8*(.4+.6*pow(s,3.)));
  c+=pow(s,8.)*hex(0xffb070)*(variant==2?.3:.4)+disc*pow(s,2200.)*(variant==2?6.:8.)*hex(0xffe0b0);
  vec2 q=d.xz/(d.y+.09)*.55;float cl=smoothstep(.47,.85,fbm(q*vec2(.8,1.5)+3.,7));
  c=mix(c,variant==0?mix(hex(0xffe6d2),hex(0xf59f86),cl):mix(hex(0xffa27c),hex(0x7a4a7e),cl),cl*.75*smoothstep(.02,.16,y));
  return c;
}
vec3 sky(vec3 d){return sky2(d,1.);}
float march(vec3 ro,vec3 rd,float far,int n){float t=4.;for(int i=0;i<420;i++){vec3 p=ro+rd*t;float h=p.y-hgt(p.xz,n);if(h<.0012*t||t>far)break;if(p.y>420.&&rd.y>0.)return far+1.;t+=max(.32*h,.02);}return t;}
float shade(vec3 p,vec3 L){float r=1.,t=3.;for(int i=0;i<56;i++){vec3 q=p+L*t;float h=q.y-hgt(q.xz,7);r=min(r,14.*h/t);if(r<.001||q.y>420.)break;t+=clamp(h*.6,2.,40.);}return sat(r);}
vec3 land(vec3 ro,vec3 rd,float t){
  vec3 p=ro+rd*t,L=sunD();vec3 n=nrm(p.xz,max(.05,t*.0009),12),n2=nrm(p.xz,3.,8);
  vec3 rock=mix(hex(0x4a4642),hex(0x2a2827),fbm(p.xz*.08,5));rock=mix(rock,hex(0x6d6258),.4*fbm(vec2(p.y*.12,p.x*.01),4));
  float grass=smoothstep(.62,.85,n.y)*smoothstep(120.,20.,p.y+30.*fbm(p.xz*.02,4));
  rock=mix(rock,mix(hex(0x55542f),hex(0x7a6433),fbm(p.xz*.05,4)),grass*.85);
  float snow=smoothstep(95.,190.,p.y+70.*(fbm(p.xz*.016,5)-.5))*smoothstep(.45,.72,n.y+.25*(n2.y-.6));
  rock=mix(rock,vec3(.82,.87,.95),snow);
  float dif=sat(dot(n,L)),sh=dif>.001?shade(p+n*.5,L):0.,amb=.5+.5*n.y;
  vec3 sun=variant==0?vec3(5.4,2.35,1.25):variant==1?vec3(.05,.07,.1):vec3(3.2,1.35,.7);
  vec3 am=variant==0?hex(0x6f9ae0)*.62:variant==1?hex(0x2f8f7a)*.5+hex(0x1c3258)*.6:hex(0x6a6aa8)*.6;
  vec3 c=rock*(sun*dif*sh+am*amb+.18*sun*sat(dot(n,normalize(vec3(-L.x,.1,-L.z))))*vec3(.4,.3,.3));
  float wet=smoothstep(2.5,.2,p.y);c*=1.-.55*wet;
  // a little house with its lamp on
  return c;
}
vec3 air(vec3 c,vec3 ro,vec3 rd,float t){
  vec3 L=sunD();float s=max(dot(rd,L),0.);
  float f=1.-exp(-pow(t*(variant==1?.0002:variant==2?.00034:.0003),1.5));vec3 fc=sky2(normalize(vec3(rd.x,.05,rd.z)),0.);if(variant==0)fc=mix(fc,hex(0x7f9fd6),.5);if(variant==2)fc=mix(fc,hex(0x7a5a96),.5);
  // low mist lying on the water
  float y0=ro.y,yd=rd.y;float b=variant==1?.03:.05;float mist=.0021*exp(-y0*b)*(1.-exp(-t*yd*b))/(yd*b+1e-5*sign(yd));vec3 m=ro+rd*min(t,900.);
  mist*=2.6*smoothstep(.36,.78,fbm(m.xz*vec2(.0035,.007)+vec2(2.,m.y*.02),5));if(variant==1)mist*=.3;if(variant==2)mist*=.7;
  c=mix(c,fc,f);return mix(c,fc*1.03,sat(1.-exp(-max(mist,0.))));
}
vec3 view(vec3 ro,vec3 rd){
  float far=3600.,t=march(ro,rd,far,9),tw=rd.y<0.?-ro.y/rd.y:1e9;
  if(t>far&&tw>far)return sky(rd);
  if(tw<t){
    vec3 p=ro+rd*tw;float k=.012+.00002*tw;vec2 w=vec2(vn(p.xz*vec2(.25,.9))+.5*vn(p.xz*vec2(.8,2.7)+4.),vn(p.xz*vec2(.3,1.1)+9.)+.5*vn(p.xz*vec2(.7,3.1)))-.75;
    float calm=smoothstep(.35,.65,fbm(p.xz*vec2(.006,.02),4));vec3 n=normalize(vec3(w.x*k*(1.+3.*calm),1.,w.y*k*(1.+4.*calm)));
    vec3 r=reflect(rd,n);r.y=abs(r.y);float t2=march(p,r,far,8);vec3 c=t2>far?sky(r):air(land(p,r,t2),p,r,t2);
    float fr=.04+.96*pow(1.-sat(dot(-rd,n)),4.);vec3 deep=variant==0?hex(0x1f3a44):variant==1?hex(0x041c2a):hex(0x2a2348);
    return air(mix(deep*.7,c*.96,sat(fr*1.05+.12)),ro,rd,tw);
  }
  return air(land(ro,rd,t),ro,rd,t);
}
void main(){
  sow();vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd())-.5*R)/R.y;
  vec3 ro=vec3(-20.,15.,-60.),ta=vec3(10.,64.,500.);if(variant==1){ro=vec3(0.,14.,-30.);ta=vec3(-10.,95.,500.);}if(variant==2){ro=vec3(10.,20.,-120.);ta=vec3(40.,70.,500.);}
  vec3 f=normalize(ta-ro),r=normalize(cross(vec3(0,1,0),f)),u=cross(f,r);vec3 rd=normalize(uv.x*r+uv.y*u+1.55*f);
  vec3 c=view(ro,rd);c=aces(c*(variant==1?1.5:variant==0?.82:.78));c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,variant==0?1.28:1.14);
  o=vec4(max(c,0.),1);
}
