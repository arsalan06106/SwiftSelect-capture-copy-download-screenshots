// One long way down: from the stars to the floor of the sea, in ten sheets.
// P.x runs 0…1.25 across the page, P.y 0…10 down it.
float gl(float d,float r){return exp(-d*d/(r*r));}
vec3 stars(vec2 p,float am){vec3 c=vec3(0);for(int k=0;k<3;k++){float s=k==0?46.:k==1?90.:170.;vec2 q=p*s+float(k)*31.;vec2 i=floor(q),f=fract(q)-.5;float r=h1(i);if(r>.86){vec2 o=(h2(i+9.)-.5)*.6;float d=length(f-o),m=pow((r-.86)/.14,5.);float sz=(k==0?.055:.09)*(0.6+m);c+=am*(gl(d,sz)*(.25+1.6*m)+(k==0?.05*m*gl(d,.34):0.))*mix(vec3(1.,.82,.66),vec3(.7,.84,1.),h1(i+3.));}}return c;}
vec4 cloud(vec2 p,float cover,float sc){ // light comes from above on the left
  vec2 q=p*sc;q.x*=.62;float w=fbm(q*.9+3.,4);float d=fbm(q+w*.9,8)-cover;if(d<=0.)return vec4(0);
  float e=fbm(q+w*.9+vec2(-.07,-.13),6)-cover,e2=fbm(q+w*.9+vec2(-.16,-.36),4)-cover;
  float lit=sat(.62+(d-e)*3.2-max(e2,0.)*1.5);float a=smoothstep(0.,.085,d);
  return vec4(mix(hex(0x7b8fc4),mix(hex(0xffc9a8),hex(0xffffff),smoothstep(.35,.9,lit)),lit),a);
}
// a range of hills: colour, and how much of the pixel is theirs
float crest(float x,float seed,float rough){float a=0.,b=.5;vec2 p=vec2(x*rough+seed*17.3,seed*3.1);for(int i=0;i<9;i++){float v=1.-abs(2.*vn(p)-1.);a+=b*v*v;b*=.5;p=p*2.07+vec2(5.3,.0);}return a;}
vec3 range(vec3 c,vec2 p,float base,float amp,float seed,float rough,vec3 dark,vec3 lit,vec3 haze,float hz,float snow){
  float h=base-amp*crest(p.x,seed,rough);if(p.y<h-.001)return c;float a=smoothstep(h-.0008,h+.0008,p.y);
  float dep=(p.y-h);vec2 q=vec2(p.x*rough*7.+seed*9.,p.y*rough*4.);float e=.02;
  float n=fbm(q+vec2(dep*8.,0.),7),nx=fbm(q+vec2(dep*8.+e,-e),7);float l=sat(.5+(n-nx)*13.);
  vec3 r=mix(dark,lit,l*l);float sn=smoothstep(.0,.05,snow-dep+(n-.5)*.24)*smoothstep(.25,.6,l+.25);r=mix(r,mix(hex(0x8fa6d8),hex(0xfff4ea),l),sn);
  r=mix(r,haze,sat(hz+smoothstep(.0,.55,dep)*.5));return mix(c,r,a);
}
vec3 jelly(vec3 c,vec2 p,vec2 at,float s,vec3 tone,float seed){
  vec2 q=(p-at)/s;if(abs(q.x)>4.||q.y<-4.||q.y>4.6)return c;
  c+=tone*.15*gl(length(q-vec2(0,-.1)),1.35);if(abs(q.x)>2.4)return c;
  float rim=length(q*vec2(1.,1.25)-vec2(0,.12));float skirt=.12+.035*sin(q.x*17.+seed);float in_=smoothstep(.84,.80,rim)*smoothstep(skirt+.03,skirt-.03,q.y);
  float edge=smoothstep(.16,.0,abs(rim-.79))*smoothstep(skirt+.03,skirt-.05,q.y);float ribs=.5+.5*cos(atan(q.x,-(q.y-.55))*26.);
  c=mix(c,c*.6+tone*.32,in_*.7);c+=tone*edge*.75+tone*in_*ribs*.16*smoothstep(.1,.8,rim)+vec3(1.)*in_*.22*gl(length(q-vec2(-.26,-.4)),.2);
  c+=mix(tone.zxy,tone,.4)*in_*.6*(gl(length(q-vec2(-.16,-.12)),.12)+gl(length(q-vec2(.16,-.12)),.12)+gl(length(q-vec2(0,-.2)),.12));
  c+=tone*.9*smoothstep(.03,.0,abs(q.y-skirt))*smoothstep(.72,.62,abs(q.x));
  for(int i=0;i<13;i++){float k=float(i)/12.*2.-1.;float len=2.1+1.9*h1(vec2(float(i),seed));float y=(q.y-.1)/len;if(y<0.||y>1.)continue;float x=k*.62*(1.-.25*y)+.10*sin(q.y*2.6+k*4.+seed)*(.2+y)+.03*sin(q.y*9.+float(i));float wd=i%4==0?.05:.012;float d=abs(q.x-x);c+=tone*(1.-y)*(smoothstep(wd,0.,d)*.42+.05*smoothstep(.09,.0,d));}
  return c;
}
void main(){
  sow();vec2 px=gl_FragCoord.xy+vec2(rnd(),rnd())-.5;vec2 P=vec2(px.x/R.x*1.25,float(variant)+1.-px.y/R.y);float y=P.y,x=P.x;vec3 c;
  // the ground colour of every height
  const int N=15;float at[N]=float[N](0.,.9,1.7,2.5,3.1,3.7,4.3,4.9,5.02,5.35,5.9,6.7,7.6,8.8,10.);
  int co[N]=int[N](0x02030a,0x060720,0x101040,0x1c2f86,0x3c78d8,0x7cb8f2,0xffc7a0,0xffb08a,0x3fd0d6,0x149fc4,0x0a5fa8,0x072f6e,0x040f36,0x020516,0x03050e);
  c=hex(co[N-1]);for(int i=0;i<N-1;i++)if(y>=at[i]&&y<at[i+1]){float f=(y-at[i])/(at[i+1]-at[i]);c=mix(hex(co[i]),hex(co[i+1]),f*f*(3.-2.*f));}
  if(y<3.1){
    float g=fbm(vec2(x*1.4+y*.9,y*1.5-x*.4),8),g2=fbm(vec2(x*2.2-3.,y*2.+5.),7);float band=gl(y-.62-.42*(x-.62),.34);
    c+=band*(smoothstep(.36,.8,g)*mix(hex(0x5a3cff),hex(0xff5f8a),g2)*.62+smoothstep(.5,.85,g2)*hex(0x2f7fe0)*.12)*(1.-.75*smoothstep(.45,.62,fbm(vec2(x*5.,y*5.+x*3.),7)));
    c+=stars(vec2(x,y),smoothstep(2.6,.9,y)*(1.+band));
    // the moon, lit from the left
    vec2 m=vec2(.985,.60);float r=.115,d=length(P-m);if(d<r*1.02){vec3 n=vec3((P-m)/r,0.);n.z=sqrt(max(0.,1.-dot(n.xy,n.xy)));float cr=fbm(n.xy*3.+n.z*2.+4.,8);float e=fbm(n.xy*3.+n.z*2.+4.+.03,8);float l=sat(dot(n,normalize(vec3(-.72,-.35,.5)))*1.25-.04+(cr-e)*2.0*step(.02,dot(n,normalize(vec3(-.72,-.35,.5)))));vec3 s=mix(hex(0x8f8a96),hex(0xf4e9dc),smoothstep(.3,.7,cr))*l*1.25+hex(0x1b2c6a)*.08;c=mix(c,s,smoothstep(r*1.004,r*.996,d));}
    c+=hex(0xffe6cf)*.10*exp(-max(d-r,0.)*9.)*smoothstep(r*.995,r*1.01,d);
    // curtains of northern light
    for(int i=0;i<3;i++){float k=float(i);float w=fbm(vec2(x*1.5+k*3.1,k*7.),4);float yb=2.18+.17*k-.36*w+.1*sin(x*5.+k*2.);float ray=.35+.85*pow(vn(vec2(x*30.+w*26.,k*3.)),1.3);float up=yb-y;float b=smoothstep(-.02,.03,up)*exp(-max(up,0.)*(3.2+k));c+=b*ray*mix(hex(0x1dffa0),hex(0x9a3cff),sat(up*1.7))*(.62-.12*k);}
  }
  if(y>2.6&&y<5.1){
    vec2 q=vec2(x*2.6,y*9.);float ci=smoothstep(.5,.85,fbm(q+fbm(q*.5,4)*2.,7))*smoothstep(2.7,3.2,y)*smoothstep(3.9,3.4,y);c=mix(c,vec3(.93,.96,1.),ci*.5);
    vec4 k=cloud(vec2(x+2.,y),mix(.72,.40,smoothstep(3.3,3.85,y))+.34*smoothstep(3.95,4.5,y),2.3);c=mix(c,k.rgb,k.a*.96);
    vec3 hz=mix(hex(0xffcfae),hex(0xf7a68c),smoothstep(4.2,4.9,y));
    c=range(c,P,4.72,.78,1.,1.5,hex(0x4c5f9c),hex(0xe9b9a8),hz,.42,.42);
    c=range(c,P,4.86,.62,2.,2.0,hex(0x2f4076),hex(0xd99a86),hz,.22,.26);
    vec4 k2=cloud(vec2(x*1.1+7.,y*1.8),.50,2.6);c=mix(c,k2.rgb*vec3(1.,.93,.9),k2.a*.8*smoothstep(4.36,4.5,y)*smoothstep(4.82,4.62,y));
    c=range(c,P,4.93,.40,3.,2.6,hex(0x1c2c50),hex(0x7f6f72),hz,.08,.0);
    c=range(c,P,4.985,.21,4.,3.6,hex(0x10263a),hex(0x2f5a52),hz,.0,.0);
    // firs along the shore
    for(int l=0;l<2;l++){float s=l==0?72.:46.;float i=floor(x*s),f=fract(x*s)-.5;for(int o=-1;o<=1;o++){float id=i+float(o);float r=h1(vec2(id,float(l)+3.));float th=(l==0?.055:.085)*(.45+.8*r),b=4.995-.02*h1(vec2(floor(id/7.),4.));float u=(b-y)/th;float fx=f-float(o)-.4*(r-.5);float wd=.42*(1.-u)*(.62+.38*fract(-u*7.));if(u>0.&&u<1.&&abs(fx)<wd)c=l==0?hex(0x17383f):hex(0x0b2028)*(1.+.8*sat(-fx*3.));}}
  }
  float sf=5.+.0065*sin(x*31.)+.004*sin(x*73.+2.)+.010*sin(x*11.+1.);
  if(y>sf){
    float dp=y-5.;vec3 w=c;if(y<5.4){w=mix(hex(0x5fe6dc),hex(0x149fc4),smoothstep(0.,.36,dp));}
    // light coming down in shafts, and its net on the water
    vec2 o=P-vec2(.42,3.9);float an=o.x/o.y;float sh=fbm(vec2(an*16.+1.5*sin(y*1.1),1.),4)*fbm(vec2(an*37.,4.),3);w+=hex(0xbafcff)*pow(sat(sh*2.6),2.)*.85*exp(-dp*1.05)*smoothstep(0.,.12,dp);
    vec2 cq=vec2(x*15.,dp*34./(1.+dp*7.));float ca=1.-abs(2.*vn(cq+1.6*vec2(vn(cq*.7),vn(cq*.7+7.)))-1.);w+=vec3(.7,1.,.95)*pow(ca,5.)*.20*exp(-dp*9.);
    w+=hex(0xffffff)*.95*smoothstep(.010,.0,abs(y-sf-.001))*(.55+.45*vn(vec2(x*40.,1.)));c=w;
    // a school of fish
    for(int s=0;s<2;s++){vec2 cc=s==0?vec2(.93,5.62):vec2(.22,5.98);float sz=s==0?.022:.014;vec2 g=(P-cc)/sz/2.6;for(int oy=-1;oy<=1;oy++)for(int ox=-1;ox<=1;ox++){vec2 i=floor(g)+vec2(ox,oy);if(length(i*vec2(.62,1.35)-.4*vec2(sin(i.y),0.))>4.6+1.6*h1(i))continue;vec2 f=(g-i-.5-.5*(h2(i)-.5))*2.6;f=mat2(.97,.24,-.24,.97)*f;if(s==1)f.x=-f.x;float b=length(f*vec2(.6,2.5+.7*f.x))-.55;float tl=max(abs(f.y)-(f.x-.72)*.7-.02,abs(f.x-.93)-.2);float m=smoothstep(.1,-.02,min(b,tl));c=mix(c,mix(hex(0x0c4a7c),hex(0xa9f4ff),smoothstep(.1,-.5,f.y)*.8),m*.9);}}
    // a whale, slow and very large
    {vec2 q=(P-vec2(.80,6.62))/.30;q=mat2(.985,-.17,.17,.985)*q;float bend=.10*q.x*q.x;q.y-=bend-.05;float th=.235*pow(sat(1.-pow(abs((q.x+.18)/1.02),2.3)),.75);th=mix(th,.03+.05*sat(1.-q.x),smoothstep(.35,.95,q.x)*.75);float b=smoothstep(.012,-.012,abs(q.y+.03*q.x)-th)*step(-1.2,q.x)*step(q.x,1.02);
      vec2 t=q-vec2(1.03,-.02);float fl=smoothstep(.012,-.012,length((t-vec2(.10,-.13))*mat2(.74,-.67,.67,.74)*vec2(1.,3.6))-.24)+smoothstep(.012,-.012,length((t-vec2(.12,.10))*mat2(.74,.67,-.67,.74)*vec2(1.,3.8))-.22);float fin=smoothstep(.012,-.012,length((q-vec2(-.30,.27))*mat2(.62,-.78,.78,.62)*vec2(1.1,4.2))-.25);
      float m=sat(b+fl+fin);float up=smoothstep(.16,-.2,q.y);vec3 wc=mix(hex(0x04204c),hex(0x3f8fc8),up*(.45+.55*fbm(q*vec2(3.,9.),5)));float belly=smoothstep(.05,.2,q.y)*b;wc=mix(wc,hex(0x2f7ab0)*(.6+.4*smoothstep(.4,.6,sin(q.y*90.)*.5+.5)),belly*.6);c=mix(c,wc,m*.88);}
    // drifting specks
    for(int k=0;k<3;k++){float s=k==0?26.:k==1?52.:16.;vec2 q=P*s+float(k)*7.;vec2 i=floor(q),f=fract(q)-.5-.45*(h2(i+4.)-.5);float r=h1(i+20.);float z=k==2?.11:.07;c+=step(.7+.17*smoothstep(6.,7.5,y),r)*mix(hex(0x9fe8ff),r>.965?hex(0x44ffd0):hex(0x7fb8ff),smoothstep(6.,7.6,y))*(gl(length(f),z*(.5+r))*.5+.05*gl(length(f),.2))*smoothstep(.5,.3,max(abs(fract(q.x)-.5),abs(fract(q.y)-.5)))*smoothstep(5.1,6.4,y)*(k==2?.35:.7);}
    c=jelly(c,P,vec2(.30,7.10),.125,hex(0xff6fd0),1.);c=jelly(c,P,vec2(.93,7.52),.085,hex(0x54e8ff),2.);c=jelly(c,P,vec2(.60,7.86),.060,hex(0xff9a5a),3.);c=jelly(c,P,vec2(1.10,8.02),.045,hex(0xb07cff),4.);c=jelly(c,P,vec2(.16,8.12),.05,hex(0x5affc0),5.);
    // the long lure of an anglerfish
    {vec2 q=(P-vec2(.80,8.62))/1.9;c+=hex(0x7dffe0)*(1.4*gl(length(q),.006)+.30*gl(length(q),.03)+.07*gl(length(q),.12));vec2 e=(q-vec2(.092,.052));float bd=length(e*vec2(1.,1.35)+vec2(0,.01*sin(e.x*60.)))-.062;float tail=max(abs(e.y-.004)-(e.x-.03)*.5,abs(e.x-.09)-.032);float d=min(bd,tail);float lit=gl(length(q),.13);float mouth=smoothstep(.007,.0,abs(e.y-.012-1.6*(e.x+.055)*(e.x+.055))) *step(e.x,-.012);vec3 fc=hex(0x050d1a)+hex(0x3fae9e)*(gl(length(q),.055)*1.5+lit*.16)*(.35+.65*fbm(e*90.,5));fc=mix(fc,hex(0x010208),mouth);fc+=hex(0xeafff8)*.8*mouth*step(.55,fract(e.x*210.))*lit;fc+=hex(0xd8fff0)*smoothstep(.0085,.006,length(e-vec2(-.026,-.018)));fc*=1.-.97*smoothstep(.0045,.003,length(e-vec2(-.0275,-.018)));c=mix(c,fc,smoothstep(.0015,-.0015,d));float ln=abs(q.y+.030*sin(sat(q.x/.055)*3.14)-q.x*.25);c+=hex(0x4fcdb6)*.5*smoothstep(.0016,.0,ln)*step(0.,q.x)*step(q.x,.055);}
    // the floor, its chimneys and their fire
    if(y>8.7){
      for(int l=0;l<3;l++){float k=float(l);float b=9.42+.17*k;float h=b-.18*crest(x,11.+k,1.6+k*.5);float chim=0.;
        for(int j=0;j<3;j++){vec2 a=vec2(.22+.38*float(j)+.17*k+.05*sin(k*9.+float(j)*4.),0.);float w=.018+.014*h1(vec2(float(j),k));float H=.10+.16*h1(vec2(float(j)+4.,k+2.));float dx=abs(x-a.x-.006*sin(y*70.+k));float prof=H*smoothstep(w*2.6,w*.6,dx+.006*vn(vec2(y*60.,k+float(j))));chim=max(chim,prof);
          float top=h-H;float up=top+.02-y;if(up>-.02){float sw=.02+.10*up;float cx=a.x+.05*up*sin(up*6.+k)+.04*(fbm(vec2(up*7.,k+float(j)*3.),4)-.5)*up*8.;float pl=gl(x-cx,sw)*smoothstep(-.02,.02,up)*exp(-up*2.6);float tx=fbm(vec2((x-cx)*26.,up*13.+k*3.),6);c=mix(c,mix(hex(0xff7a2a),hex(0x2a1a34),smoothstep(0.,.18,up))*(.35+tx),sat(pl*tx*1.5)*.85);c+=hex(0xff6a1e)*.55*gl(length(P-vec2(a.x,top)),.05+.02*k);}}
        h-=chim;if(y>h){float n=fbm(vec2(x*13.,y*17.)+k*9.,9),n2=fbm(vec2(x*13.+.12,y*17.-.16)+k*9.,9);vec3 r=mix(hex(0x070e24),hex(0x3c4a72),sat(.42+(n-n2)*6.))*(1.-.24*k);float glow=0.;for(int j=0;j<3;j++){vec2 a=vec2(.22+.38*float(j)+.17*k+.05*sin(k*9.+float(j)*4.),b-.26);glow+=gl(length((P-a)*vec2(1.,.8)),.15);}r+=hex(0xff7a30)*glow*.22*sat(.35+(n-n2)*8.);c=mix(r,c,.25*(1.-k*.4)*step(k,1.));}}
      // red tube worms
      for(int i=0;i<26;i++){float r=h1(vec2(float(i),71.));float bx=.12+.17*floor(r*6.4)+.045*(h1(vec2(float(i),5.))-.5)*2.;float by=9.80+.05*h1(vec2(float(i),8.)),ht=.05+.06*h1(vec2(float(i),2.));float u=(by-y)/ht;float cx=bx+.012*sin(u*3.+float(i));float d=abs(x-cx);if(u>0.&&u<1.05){c=mix(c,mix(hex(0x8f98a8),hex(0xd8dce4),sat(.5-(x-cx)*160.)),smoothstep(.0042,.003,d)*step(u,.72));c=mix(c,hex(0xff3040),smoothstep(.0068,.004,length(vec2(x-cx,(u-.86)*ht*.42))));}}
    }
  }
  c*=1.;o=vec4(max(c,0.),1);
}
