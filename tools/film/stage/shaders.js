// What light does. Everything is drawn in linear light, in a room with three
// lamps: a warm softbox upper left, a magenta one right, a cyan rim behind.
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
#define PI 3.14159265
float sat(float x){return clamp(x,0.,1.);} vec3 sat(vec3 x){return clamp(x,0.,1.);}
uniform vec2 Res; uniform vec3 Eye; uniform vec3 Fwd; uniform vec4 Lens; // focus distance, aperture, size of a pixel at distance 1, time in beats
uniform vec3 LampA, LampB, LampC, Floor; uniform vec3 Right, Up;
vec3 ray(){vec2 f=(gl_FragCoord.xy-.5*Res)*Lens.z;return normalize(Fwd+Right*f.x+Up*f.y);}
float h1(vec2 p){uvec2 q=uvec2(ivec2(floor(p)));uint v=q.x*747796405u+q.y*2891336453u;v=((v>>((v>>28u)+4u))^v)*277803737u;return float((v>>22u)^v)/4294967296.;}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
// the room, as a mirror sees it
vec3 env(vec3 d){
  float a=smoothstep(.72,.98,dot(d,normalize(vec3(-.55,.62,.56)))),b=smoothstep(.7,.99,dot(d,normalize(vec3(.86,.12,.5)))),c=smoothstep(.62,.97,dot(d,normalize(vec3(-.8,-.1,-.6))));
  float strip=smoothstep(.22,.0,abs(d.y-.42+.12*d.x))*smoothstep(.2,.9,d.z)*.4;
  return LampA*(a*2.6+strip*.9)+LampB*b*1.7+LampC*c*1.5+Floor*(.25+.55*smoothstep(.4,-1.,d.y));
}
float coc(float z){return Lens.y*abs(1.-Lens.x/max(z,.05))*Res.y/2160.*100.;} // blur radius in pixels
`;
const QUAD = `#version 300 es
in vec2 P; out vec2 uv; void main(){uv=P*.5+.5;gl_Position=vec4(P,0,1);}`;

export const SHADERS = {
  // — the room: folded light, slow —
  room: [QUAD, HEAD + `in vec2 uv; out vec4 o; uniform vec3 C0,C1,C2,C3; uniform vec4 Flow; // time, fold, scale, level
  uniform vec4 Shift; // x, y, turn, stars
  float fold(vec2 p,out float w){vec2 q=vec2(vn(p*.9+vec2(0.,Flow.x*.11)),vn(p*.9+vec2(5.2,-Flow.x*.09)));vec2 r=vec2(vn(p*.75+2.2*q+vec2(1.7,Flow.x*.07)),vn(p*.75+2.2*q+vec2(9.2,2.8-Flow.x*.05)));w=r.y;return .5+.5*sin(5.2*(p.x*.42+p.y*.28)+Flow.y*(4.6*r.x+2.2*q.y)+Flow.x*.13);}
  void main(){vec2 p=(uv-.5)*vec2(Res.x/Res.y,1.);float cs=cos(Shift.z),sn=sin(Shift.z);p=mat2(cs,sn,-sn,cs)*p*Flow.z+Shift.xy;
    float w,w2;float e=.012,h=fold(p,w),hx=fold(p+vec2(e,0),w2),hy=fold(p+vec2(0,e),w2);vec3 n=normalize(vec3(-(hx-h)/e*.34,-(hy-h)/e*.34,1.));
    vec3 c=mix(C0,C1,smoothstep(.1,.75,h));c=mix(c,C2,smoothstep(.35,.95,w)*smoothstep(.2,1.,h)*.85);
    vec3 L=normalize(vec3(-.55,.62,.5));float d=sat(dot(n,L)),s=pow(sat(dot(reflect(-L,n),vec3(0,0,1))),7.),rim=pow(sat(dot(n,normalize(vec3(.8,-.3,.35)))),3.);
    c=c*(.40+.95*d*d)+C3*(s*.40*smoothstep(.25,.9,h)+pow(s,4.)*.35)+C2*rim*.20;
    vec2 v=(uv-.5)*vec2(1.15,1.);c*=Flow.w*(1.-.8*dot(v,v));
    if(Shift.w>0.){vec2 g=(uv-.5)*vec2(Res.x/Res.y,1.)*46.+Shift.xy*9.;vec2 i=floor(g),f=fract(g)-.5;float r=h1(i);if(r>.82){vec2 q=f-vec2(h1(i+7.)-.5,h1(i+13.)-.5)*.7;c+=Shift.w*mix(vec3(.7,.8,1.),vec3(1.,.8,.7),h1(i+3.))*exp(-dot(q,q)*(500.+2500.*h1(i+5.)))*(.4+.6*sin(Lens.w*.8+r*90.)*.5+.5)*1.2;}}
    o=vec4(max(c,0.),1);}`],
  copy: [QUAD, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D T; uniform vec4 K; void main(){o=texture(T,uv*K.xy+K.zw);}`],

  // — a pane: a thick sheet of glass with something printed in it —
  slab: [`#version 300 es
  in vec3 B; uniform mat4 VP; uniform mat3 Rot; uniform vec3 Pos; uniform vec3 Half; uniform float Pad; out vec3 W;
  void main(){W=Pos+Rot*(B*(Half+Pad));gl_Position=VP*vec4(W,1);}`, HEAD + `
  in vec3 W; out vec4 o; uniform mat3 Rot; uniform vec3 Pos, Half; uniform float Rad;
  #ifdef ARRAY
  uniform sampler2DArray T; uniform float Layer;
  vec2 gx,gy; vec4 tx(vec2 u,float l){return l<-8.?textureGrad(T,vec3(u,Layer),gx,gy):textureLod(T,vec3(u,Layer),l);}
  #else
  uniform sampler2D T; vec2 gx,gy; vec4 tx(vec2 u,float l){return l<-8.?textureGrad(T,u,gx,gy):textureLod(T,u,l);}
  #endif
  uniform sampler2D Behind; uniform vec4 UV; uniform vec2 TSize; uniform vec4 Tint; uniform vec4 Look; // gain, gloss, bevel, alpha
  uniform vec4 Mat; // clear glass 0..1, frost, dark, mirror of the page on the back
  uniform vec4 Wipe; // unveil: direction x,y, amount, soft
  uniform vec4 Hole; uniform vec4 HoleK; // a part marked out: l,t,r,b in uv; dim outside, radius, desaturate, 0
  float sdR(vec2 p){vec2 q=abs(p)-Half.xy+Rad;return length(max(q,0.))+min(max(q.x,q.y),0.)-Rad;}
  vec2 gr(vec2 p){float e=.002*Half.x+.0005;return normalize(vec2(sdR(p+vec2(e,0))-sdR(p-vec2(e,0)),sdR(p+vec2(0,e))-sdR(p-vec2(0,e)))+1e-6);}
  vec3 page(vec2 p,float blurW,float aa){
    vec2 u=vec2(p.x/(2.*Half.x)+.5,.5-p.y/(2.*Half.y));vec2 t=mix(UV.xy,UV.zw,u);vec2 per=(UV.zw-UV.xy)/(2.*Half.xy);
    float tex=blurW*abs(per.x)*TSize.x; vec3 c;
    if(tex<.8){vec2 px=1./TSize;c=tx(t,-9.).rgb;vec3 a=(tx(t+vec2(px.x,0),-9.)+tx(t-vec2(px.x,0),-9.)+tx(t+vec2(0,px.y),-9.)+tx(t-vec2(0,px.y),-9.)).rgb*.25;c=max(c+(c-a)*.35,0.);} // a touch of sharpness, as print has
    else{float l=max(0.,log2(tex)-1.3);vec3 s=vec3(0);float g=h1(gl_FragCoord.xy)*6.283;for(int i=0;i<13;i++){float f=(float(i)+.5)/13.,a=float(i)*2.39996+g;vec2 q=vec2(cos(a),sin(a))*sqrt(f)*blurW;s+=tx(clamp(t+q*vec2(per.x,-per.y),min(UV.xy,UV.zw),max(UV.xy,UV.zw)),l).rgb;}c=s/13.;}
    if(HoleK.x>0.){vec2 h=u,a=(h-(Hole.xy+Hole.zw)*.5)*2.*Half.xy,b=(Hole.zw-Hole.xy)*Half.xy;vec2 q=abs(a)-b+HoleK.y;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-HoleK.y;float m=smoothstep(-aa,aa,d);vec3 dm=mix(c,vec3(dot(c,vec3(.25,.6,.15))),HoleK.z)*(1.-HoleK.x);c=mix(c,dm,m);}
    return c;}
  void main(){
    vec3 rd=ray(),ro=transpose(Rot)*(Eye-Pos),r=transpose(Rot)*rd;float s=ro.z<0.?-1.:1.;
    if(abs(r.z)<1e-4)discard;float tf=(s*Half.z-ro.z)/r.z,tb=(-s*Half.z-ro.z)/r.z;if(tf<0.&&tb<0.)discard;
    vec3 p=ro+r*tf;{vec2 g=vec2(UV.z-UV.x,UV.y-UV.w)/(2.*Half.xy);gx=dFdx(p.xy)*g;gy=dFdy(p.xy)*g;} /* taken here, where every point goes the same way: inside a branch they are not to be trusted */ float z=max(tf,.05)*dot(rd,Fwd),px=Lens.z*z,cz=coc(z),cosn=abs(r.z);float aa=max(px*.75,px*cz)/max(cosn,.2);
    float d=sdR(p.xy),cov=1.-smoothstep(-aa,aa,d);vec3 n=vec3(0,0,s);vec3 col=vec3(0);float al=0.;
    if(cov>.001){
      float e=max(-d,0.),bw=max(Look.z,1e-4),k=1.-sat(e/bw);k*=k;vec2 g=k>0.?gr(p.xy):vec2(0);n=normalize(vec3(g*k*1.25,s));
      vec2 q=p.xy-g*k*k*bw*.9;vec3 c=page(q,px*cz,aa)*Look.x;if(s<0.)c=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*Tint.rgb*1.4,.75)*Mat.w;
      if(Mat.x>0.){vec2 sc=gl_FragCoord.xy/Res;vec3 nw=Rot*n;vec2 off=-nw.xy*vec2(Res.y/Res.x,1.)*(.012+.05*k);float l=Mat.y*6.+log2(max(cz,1.))*.6;vec3 b=vec3(textureLod(Behind,sc+off*1.08,l).r,textureLod(Behind,sc+off,l).g,textureLod(Behind,sc+off*.92,l).b);if(l>1.){vec3 S=vec3(0);float g0=h1(gl_FragCoord.xy)*6.28;for(int i=0;i<12;i++){float f=(float(i)+.5)/12.,a=float(i)*2.4+g0;S+=textureLod(Behind,sc+off+vec2(cos(a),sin(a)*Res.x/Res.y)*sqrt(f)*exp2(l)*2.2/Res.x,max(0.,l-1.2)).rgb;}b=S/12.;}vec3 body=mix(b,b*Tint.rgb*1.15+Tint.rgb*.03,.35+.4*k)*(1.-Mat.z);if(HoleK.w>0.){float sh=.5+.5*p.y/Half.y;body=mix(body,vec3(.93,.92,.97)*(.86+.12*sh),HoleK.w);}c=mix(c,body,Mat.x);}
      vec3 nw=Rot*n;float nv=sat(-dot(rd,nw)),F=.035+.965*pow(1.-nv,5.);vec3 rf=env(reflect(rd,nw));
      vec3 tn=Tint.rgb;if(HoleK.w>0.||Mat.z>.2)tn=mix(vec3(1.,.42,.46),vec3(.30,.95,.90),smoothstep(-.8,.8,p.x/Half.x+.25*p.y/Half.y))*1.05;c=mix(c,c*.35+tn*(.55+.6*sat(dot(nw,vec3(-.5,.6,.5)))),k*Tint.a);c+=rf*F*Look.y;c+=rf*k*.22*Look.y;
      if(Wipe.z<1.){float m=dot(p.xy/Half.xy,Wipe.xy)*.5+.5;cov*=1.-smoothstep(Wipe.z*(1.+Wipe.w)-Wipe.w,Wipe.z*(1.+Wipe.w)+1e-4,m);}
      col=c;al=cov;
    }
    if(cov<.999&&Half.z>.001){ // the side of the sheet
      float len=length(r.xy),t=0.,T1=(tb-tf),m=1e3;vec2 q=p.xy;bool hit=false;for(int i=0;i<14;i++){float dd=sdR(q);m=min(m,dd);if(dd<aa*.35){hit=true;break;}t+=max(dd,.0008)/max(len,1e-4);if(t>T1){t=T1;q=p.xy+r.xy*t;m=min(m,sdR(q));break;}q=p.xy+r.xy*t;}
      float sc=1.-smoothstep(0.,aa*1.4,m);if(sc>.001){vec2 g=gr(q);vec3 nw=Rot*vec3(g,0.);float nv=sat(-dot(rd,nw)),F=.06+.94*pow(1.-nv,4.);float dep=sat(t/max(T1,1e-4));vec2 qi=q-g*Half.z*1.2;vec3 pg=tx(clamp(mix(UV.xy,UV.zw,vec2(qi.x/(2.*Half.x)+.5,.5-qi.y/(2.*Half.y))),min(UV.xy,UV.zw),max(UV.xy,UV.zw)),4.).rgb*Look.x;
        vec3 c=Tint.rgb*(.32+.75*sat(dot(nw,normalize(vec3(-.5,.7,.5))))+.35*sat(dot(nw,vec3(.8,-.4,.3))))*(1.15-.5*dep)+pg*.22+env(reflect(rd,nw))*F*Look.y*1.1;if(Mat.x>0.)c=mix(c,textureLod(Behind,gl_FragCoord.xy/Res+nw.xy*.03,1.).rgb*Tint.rgb+c*.5,.5*Mat.x);
        sc*=1.-al;if(Wipe.z<1.)sc*=al>0.||Wipe.z>.99?1.:step(dot(q/Half.xy,Wipe.xy)*.5+.5,Wipe.z);col=col*al+c*sc;al=al+sc;col/=max(al,1e-4);}
    }
    al*=Look.w;if(al<.002)discard;o=vec4(col*al,al);}`],

  // — soft things lying behind a pane: its shadow, and the light it throws —
  soft: [`#version 300 es
  in vec3 B; uniform mat4 VP; uniform mat3 Rot; uniform vec3 Pos; uniform vec3 Half; uniform float Pad; out vec3 W; out vec2 q;
  void main(){vec3 l=vec3(B.xy*(Half.xy+Pad),0.);q=l.xy;W=Pos+Rot*l;gl_Position=VP*vec4(W,1);}`, HEAD + `
  in vec3 W; in vec2 q; out vec4 o; uniform vec3 Half; uniform float Rad, Pad; uniform vec4 Col; uniform float Glow; uniform vec4 UV;
  #ifdef ARRAY
  uniform sampler2DArray T; uniform float Layer; vec3 tx(vec2 u,float l){return textureLod(T,vec3(u,Layer),l).rgb;}
  #else
  uniform sampler2D T; vec3 tx(vec2 u,float l){return textureLod(T,u,l).rgb;}
  #endif
  void main(){vec2 a=abs(q)-Half.xy+Rad;float d=length(max(a,0.))+min(max(a.x,a.y),0.)-Rad;float s=Pad*.52;float k=.5-.5*tanh(d/s*1.7);k*=smoothstep(Pad,Pad*.55,d);
    if(Glow>0.){vec2 u=clamp(vec2(q.x/(2.*Half.x)+.5,.5-q.y/(2.*Half.y)),.06,.94);vec3 c=tx(mix(UV.xy,UV.zw,u),7.);float kk=pow(k*1.02,1.6);o=vec4(c*Col.rgb*kk*Glow,0.);}else o=vec4(Col.rgb*k*Col.a,k*Col.a);}`],

  // — letters: a distance to their edge, so they can swell, melt and bend light —
  text: [`#version 300 es
  in vec2 P; uniform mat4 VP; uniform mat3 Rot; uniform vec3 Pos; uniform vec4 Box; uniform vec2 Skew; out vec3 W; out vec2 e;
  void main(){vec2 k=P*.5+.5;e=k;vec3 l=vec3(mix(Box.xy,Box.zw,k),0.);l.x+=l.y*Skew.x;W=Pos+Rot*l;gl_Position=VP*vec4(W,1);}`, HEAD + `
  in vec3 W; in vec2 e; out vec4 o; uniform sampler2D T, Behind; uniform vec4 Cell; uniform vec4 Ink, Ink2; uniform vec4 Mode; // glass, melt, softness, em in world units
  uniform vec4 Extra; // bevel, weight, alpha, sheen position
  uniform mat3 Rot; uniform vec2 CSize, TSize;
  float sd(vec2 k){float d=texture(T,mix(Cell.xy,Cell.zw,vec2(k.x,1.-k.y))).r;return d;} // in ems, below 0 inside
  void main(){vec2 em=(e-.5)*CSize;float g=sd(e);float m=Mode.y;if(m>0.){float c=length(em-vec2(0.,-.02))-mix(.34,.12,m);g=mix(g,c,smoothstep(0.,1.,m));}g-=Extra.y;
    float z=dot(W-Eye,Fwd),px=Lens.z*z/Mode.w,cz=Mode.z*Res.y/2160.*22.;float aa=max(px*.62,px*cz);float a=1.-smoothstep(-aa,aa,g);if(a<.003)discard;
    float x=e.x;vec3 ink=mix(Ink.rgb,Ink2.rgb,sat(e.y));
    if(Mode.x>0.||Extra.x>0.){float b=max(Extra.x,.02);vec2 n2=vec2(0);for(int i=0;i<12;i++){float a=float(i)*.5236;vec2 v=vec2(cos(a),sin(a));n2+=v*(sd(e+v*.017/CSize)+.6*sd(e+v*.009/CSize));}n2/=6.*(.017+.6*.009);n2/=max(1.,length(n2));if(m>0.)n2=mix(n2,normalize(em+1e-4),smoothstep(0.,1.,m));
      float k=1.-sat(-g/b);float s=k*k*(3.-2.*k)*.0+k*k;vec3 n=normalize(vec3(n2*s*1.7,1.)),nw=Rot*n,rd=normalize(W-Eye);float F=.04+.96*pow(1.-sat(-dot(rd,nw)),5.);vec3 rf=env(reflect(rd,nw));
      vec2 sc=gl_FragCoord.xy/Res,off=-nw.xy*vec2(Res.y/Res.x,1.)*(.05+.1*k)*min(1.,Mode.w*.5);vec3 bh=vec3(textureLod(Behind,sc+off*1.12,2.6).r,textureLod(Behind,sc+off,2.6).g,textureLod(Behind,sc+off*.88,2.6).b);
      vec3 gl=bh*(1.0-.25*k)*mix(vec3(1),Ink.rgb,.34)+Ink.rgb*(.10+.14*k)+Ink2.rgb*.10*pow(sat(dot(nw,normalize(vec3(.7,-.5,.3)))),2.);gl+=rf*(F*1.4+k*.34);
      vec3 so=ink*(1.-.12*k)+rf*(F*.5+k*.06);ink=mix(so,gl,Mode.x);}
    a*=Extra.z*mix(Ink.a,Ink2.a,sat(e.y));o=vec4(ink*a,a);}`],

  // — the frame: the one thing the hand draws —
  frame: [`#version 300 es
  in vec3 B; uniform mat4 VP; uniform mat3 Rot; uniform vec3 Pos; uniform vec3 Half; uniform float Pad; out vec3 W; out vec2 q;
  void main(){vec3 l=vec3(B.xy*(Half.xy+Pad),0.);q=l.xy;W=Pos+Rot*l;gl_Position=VP*vec4(W,1);}`, HEAD + `
  in vec3 W; in vec2 q; out vec4 o; uniform vec3 Half; uniform float Rad, Pad; uniform vec4 Col, Col2; uniform vec4 K; // line, glow, inside light, pulse
  void main(){float z=dot(W-Eye,Fwd),px=Lens.z*z,cz=coc(z);vec2 a=abs(q)-Half.xy+Rad;float d=length(max(a,0.))+min(max(a.x,a.y),0.)-Rad;float aa=max(px*.8,px*cz);
    float w=K.x,l=1.-smoothstep(w-aa,w+aa,abs(d));l*=w/(w+aa*.5);vec3 c=mix(Col.rgb,Col2.rgb,sat((q.x/Half.x-q.y/Half.y)*.25+.5));float g=exp(-abs(d)/(Pad*.16))*.5+exp(-abs(d)/(Pad*.045))*.6;g*=smoothstep(Pad,Pad*.3,d);
    float in_=d<0.?K.z*(.35+.65*exp(d/(min(Half.x,Half.y)*.5+.01))):0.;o=vec4((c*g*K.y+mix(c,vec3(1.),.55)*l*1.9+c*in_)*Col.a,l*Col.a*.85);}`],

  // — small lights in the air —
  dust: [`#version 300 es
  in vec2 P; in vec4 I0; in vec4 I1; uniform mat4 VP; uniform vec4 Lens; uniform vec3 Eye, Fwd, Right, Up; uniform vec2 Res; out vec2 q; out vec4 c;
  void main(){float z=dot(I0.xyz-Eye,Fwd);float k=Lens.y*abs(1.-Lens.x/max(z,.05))*Res.y/2160.*100.;float r=I0.w+Lens.z*z*k;float dim=I0.w*I0.w/(r*r);q=P;c=I1*vec4(dim,dim,dim,1.);if(z<.3)c*=0.;gl_Position=VP*vec4(I0.xyz+(Right*P.x+Up*P.y)*r*1.15,1);}`,
    HEAD + `in vec2 q; in vec4 c; out vec4 o; void main(){float d=length(q)*1.15;float a=smoothstep(1.,.86,d)*(.75+.35*smoothstep(.5,.95,d));o=vec4(c.rgb*a*c.a,0.);}`],

  // — the hand —
  hand: [`#version 300 es
  in vec2 P; uniform mat4 VP; uniform vec3 Pos, Right, Up; uniform vec4 Box; uniform float Turn; out vec2 uv; out vec3 W;
  void main(){vec2 k=P*.5+.5;uv=vec2(k.x,1.-k.y);vec2 l=mix(Box.xy,Box.zw,k);float c=cos(Turn),s=sin(Turn);l=mat2(c,s,-s,c)*l;W=Pos+Right*l.x+Up*l.y;gl_Position=VP*vec4(W,1);}`,
    HEAD + `in vec2 uv; in vec3 W; out vec4 o; uniform sampler2D T; uniform vec4 Col; void main(){float z=dot(W-Eye,Fwd);vec4 c=textureLod(T,uv,Col.a>1.5?3.5:max(0.,log2(max(coc(z),1.))));if(Col.a>1.5){float a=c.a*(Col.a-2.);o=vec4(Col.rgb*a,a);}else{c.rgb=c.rgb*c.rgb;o=vec4(c.rgb*Col.rgb,c.a)*Col.a;}}`],

  // — a picture with a clear ground, already multiplied with it: the real mark, the icons —
  mark: [`#version 300 es
  in vec2 P; uniform mat4 VP; uniform vec3 Pos, Right, Up; uniform vec4 Box; out vec2 uv;
  void main(){vec2 k=P*.5+.5;uv=vec2(k.x,1.-k.y);vec2 l=mix(Box.xy,Box.zw,k);gl_Position=VP*vec4(Pos+Right*l.x+Up*l.y,1);}`,
    HEAD + `in vec2 uv; out vec4 o; uniform sampler2D T; uniform float Alpha; void main(){o=texture(T,uv)*Alpha;}`],

  // — drops: a few round bodies that flow together; the picture floats inside —
  drop: [QUAD, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D Behind, T; uniform vec4 Ball[8]; uniform int Count; uniform float Melt; uniform vec4 Tint; uniform vec4 Look; uniform vec4 UV; uniform vec4 Lid; // picture inside, wobble, alpha, squash
  float map(vec3 p){float d=1e3;for(int i=0;i<8;i++){if(i>=Count)break;vec3 q=p-Ball[i].xyz;q.y*=Look.w;float w=Look.y*Ball[i].w*.06;q+=w*vec3(sin(q.y*3.1/Ball[i].w+Lens.w*3.1),sin(q.x*2.7/Ball[i].w+Lens.w*2.3+1.),0.);float s=length(q)-Ball[i].w;float h=sat(.5+.5*(d-s)/Melt);d=mix(d,s,h)-Melt*h*(1.-h);}return d;}
  vec3 nrm(vec3 p){vec2 e=vec2(.004,-.004);return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
  void main(){vec2 f=(uv*2.-1.)*vec2(Res.x/Res.y,1.)*Lens.z*Res.y*.5;vec3 rd=normalize(Fwd+Right*f.x+Up*f.y);float t=Lid.x,m=1e3,tm=t;bool hit=false;
    for(int i=0;i<56;i++){float d=map(Eye+rd*t);if(d<m){m=d;tm=t;}if(d<.0012*t*.1+.0004){hit=true;break;}t+=d*.92;if(t>Lid.y)break;}
    float px=Lens.z*tm;float a=hit?1.:1.-smoothstep(0.,px*1.6,m);if(a<.004)discard;if(!hit)t=tm;
    vec3 p=Eye+rd*t,n=nrm(p);float nv=sat(-dot(rd,n)),F=.03+.97*pow(1.-nv,5.);vec3 rf=env(reflect(rd,n));
    vec3 rx=normalize(cross(rd,Up));vec2 sn=vec2(dot(n,rx),dot(n,cross(rx,rd)));float rim=1.-nv;vec2 off=-sn*vec2(Res.y/Res.x,1.)*(.05+.17*rim*rim);
    vec3 b=vec3(textureLod(Behind,uv+off*1.1,1.).r,textureLod(Behind,uv+off,1.).g,textureLod(Behind,uv+off*.9,1.).b);
    vec3 c=b*mix(vec3(1),Tint.rgb*1.5,Tint.a*(.35+.65*rim))+Tint.rgb*.05;
    if(Look.x>0.){vec2 q=sn*(1.-.28*sqrt(max(0.,1.-dot(sn,sn))))*.52+.5;q.y=1.-q.y;q=clamp(q,.004,.996);vec3 pic=vec3(textureLod(T,mix(UV.xy,UV.zw,q+sn*rim*.02*vec2(1,-1)),.5).r,textureLod(T,mix(UV.xy,UV.zw,q),.5).g,textureLod(T,mix(UV.xy,UV.zw,q-sn*rim*.02*vec2(1,-1)),.5).b);c=mix(c,pic*mix(vec3(1),Tint.rgb,.22)*(.5+.44*nv)+b*.06,Look.x*smoothstep(1.,.62,rim));}
    float caust=pow(sat(dot(n,normalize(vec3(.45,-.75,.35)))),3.);c+=Tint.rgb*caust*.5*(1.-Look.x*.6);c+=rf*(F*1.25+.035);
    c+=LampA*pow(sat(dot(reflect(rd,n),normalize(vec3(-.5,.66,.56)))),90.)*1.3;
    a*=Look.z;o=vec4(c*a,a);}`],

  // — the mark: two panes of glass, the page and the piece that is lifted off —
  logo: [QUAD, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D Behind, T; uniform vec3 Pos; uniform mat3 Rot; uniform float Size; uniform vec4 K; // how far apart, alpha, picture in the upper pane, thickness
  uniform vec4 Lid, Turn; // near, far, -, - ; turn of the upper pane, slide
  float box(vec3 p,vec3 h,float r,float e){vec2 q=abs(p.xy)-h.xy+r;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r;vec2 w=vec2(d,abs(p.z)-h.z)+e;return min(max(w.x,w.y),0.)+length(max(w,0.))-e;}
  vec3 up(vec3 p){p.z-=K.x*.5;p.xy-=Turn.yz;float c=cos(Turn.x),s=sin(Turn.x);p.xz=mat2(c,s,-s,c)*p.xz;return p;}
  vec3 lo(vec3 p){p.z+=K.x*.5;p.xy+=Turn.yz;return p;}
  float A(vec3 p){return box(up(p),vec3(1.,1.,K.w),.34,.05);} float B_(vec3 p){return box(lo(p),vec3(1.,1.,K.w),.34,.05);}
  vec2 map(vec3 p){float a=A(p),b=B_(p);return a<b?vec2(a,1.):vec2(b,2.);}
  vec3 nA(vec3 p,float w){vec2 e=vec2(.003,-.003);
    if(w<1.5)return normalize(e.xyy*A(p+e.xyy)+e.yyx*A(p+e.yyx)+e.yxy*A(p+e.yxy)+e.xxx*A(p+e.xxx));return normalize(e.xyy*B_(p+e.xyy)+e.yyx*B_(p+e.yyx)+e.yxy*B_(p+e.yxy)+e.xxx*B_(p+e.xxx));}
  vec3 body(vec3 l,float w){float v=l.y*.5+.5,h=l.x*.5+.5;return w<1.5?mix(mix(vec3(.86,.012,.03),vec3(.80,.10,.20),v),vec3(.72,.22,.72),smoothstep(.55,1.05,h)*(1.-v)*.8):mix(mix(vec3(.02,.80,.42),vec3(.03,.74,.80),smoothstep(0.,.75,h*.6+v*.5)),vec3(.03,.36,.86),smoothstep(.75,1.25,h*.45+v*.85));}
  void main(){vec2 f=(uv*2.-1.)*vec2(Res.x/Res.y,1.)*Lens.z*Res.y*.5;vec3 rd=normalize(Fwd+Right*f.x+Up*f.y);vec3 ro=transpose(Rot)*(Eye-Pos)/Size,r=transpose(Rot)*rd;float t=Lid.x/Size,far=Lid.y/Size;
    float px=Lens.z;vec3 acc=vec3(0);float T_=1.;float last=0.;float m=1e3,tm=t;
    for(int pass=0;pass<2;pass++){bool hit=false;float id=0.;for(int i=0;i<44;i++){vec3 p=ro+r*t;float a=last==1.?1e3:A(p),b=last==2.?1e3:B_(p);float d=min(a,b);if(pass==0&&d<m){m=d;tm=t;}if(d<.0007){hit=true;id=a<b?1.:2.;break;}t+=d;if(t>far)break;}
      if(!hit)break;vec3 p=ro+r*t,n=nA(p,id);vec3 nw=Rot*n;float nv=sat(-dot(rd,nw)),F=.04+.34*pow(1.-nv,4.);vec3 l=id<1.5?up(p):lo(p);float side=smoothstep(.55,.2,abs(n.z));vec3 c=body(l.xyz,id);
      vec3 rf=env(reflect(rd,nw));float lit=.62+.55*sat(dot(nw,normalize(vec3(-.45,.7,.5))));vec3 s=c*lit*mix(1.05,1.5,side)+rf*(F*1.1+.02+side*.05);
      if(id<1.5&&K.z>0.&&side<.9){vec2 q=l.xy*.5+.5;q.y=1.-q.y;vec3 pc=textureLod(T,q,.5).rgb;s=mix(s,pc*1.05+rf*F,K.z*(1.-side));}
      float op=mix(id<1.5?.74:.86,.97,side);op=mix(op,1.,K.z*step(id,1.5));acc+=T_*s*op;T_*=1.-op;last=id;t+=.002;
      if(pass==0&&id<1.5){T_*=1.;}
    }
    float cov=last>0.?1.:1.-smoothstep(0.,px*tm*1.5,m);if(cov<.004)discard;if(last==0.){vec3 p=ro+r*tm;float w=map(p).y;acc=body(w<1.5?up(p):lo(p),w);T_=0.;}
    vec2 off=vec2(0.,.006);vec3 bh=textureLod(Behind,uv+off,3.).rgb;acc+=T_*bh;float a=cov*K.y;o=vec4(acc*a,a);}`],

  // — a long page, bent through the air —
  ribbon: [`#version 300 es
  in vec2 P; uniform mat4 VP; uniform vec4 Span; uniform vec4 Path; uniform vec3 Pos; uniform float Wid; out vec2 uv; out vec3 W; out vec3 N;
  // s runs along the page. It lies in the plane until it meets the roll.
  void main(){float k=P.y*.5+.5;float s=mix(Span.x-.004,Span.y+.004,k);k=(s-Span.x)/(Span.y-Span.x);float x=P.x*Wid*.5; // the pieces lie over each other by a hair, or the room shines through
    vec3 q;vec3 n;float over=s-Path.x;
    if(over<=0.){q=vec3(x,-s,0.);n=vec3(0,0,1);}else{float R=Path.y+over*Path.z;float a=min(over/R,Path.w);float R0=R;q=vec3(x,-Path.x-sin(a)*R0,-(1.-cos(a))*R0*sign(1.));n=vec3(0.,-sin(a),cos(a));}
    uv=vec2(P.x*.5+.5,k);W=Pos+q;N=n;gl_Position=VP*vec4(W,1);}`, HEAD + `
  in vec2 uv; in vec3 W; in vec3 N; out vec4 o; uniform sampler2D T; uniform vec4 Span; uniform vec4 K; uniform vec2 TSize; uniform float Wid; // gain, gloss, alpha, fog
  uniform vec3 Fog;
  void main(){float z=dot(W-Eye,Fwd),px=Lens.z*z,cz=coc(z);float tex=cz*px/Wid*TSize.x;vec2 gx=dFdx(uv),gy=dFdy(uv);vec3 c;if(tex<.9)c=textureGrad(T,uv,gx,gy).rgb;else{float l=max(0.,log2(tex)-1.3);c=vec3(0);float g=h1(gl_FragCoord.xy)*6.283;for(int i=0;i<9;i++){float f=(float(i)+.5)/9.,a=float(i)*2.39996+g;c+=textureLod(T,clamp(uv+vec2(cos(a),sin(a)*TSize.x/TSize.y)*sqrt(f)*tex/TSize.x,0.,1.),l).rgb;}c/=9.;}
    vec3 rd=normalize(W-Eye),n=normalize(N);if(dot(n,rd)>0.){n=-n;c*=.35;}float F=.03+.97*pow(1.-sat(-dot(rd,n)),5.);c=c*K.x+env(reflect(rd,n))*F*K.y;c=mix(c,Fog,1.-exp(-z*z*K.w));
    float e=min(uv.x,1.-uv.x)*Wid;float a=smoothstep(0.,px*1.6*max(1.,cz),e);vec3 edge=mix(vec3(.1,.9,.8),vec3(1.,.35,.4),0.);c+=edge*.5*smoothstep(.09,.0,e)*(1.-K.w*20.);a*=K.z;o=vec4(c*a,a);}`],

  // — the darkroom —
  down: [QUAD, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D T; uniform vec4 K; void main(){vec2 h=K.xy;vec3 c=(texture(T,uv+h*vec2(-1,-1)).rgb+texture(T,uv+h*vec2(1,-1)).rgb+texture(T,uv+h*vec2(-1,1)).rgb+texture(T,uv+h).rgb)*.125+texture(T,uv).rgb*.5;if(K.z>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(K.z,K.z*2.4,l);c=min(c,vec3(6.));}o=vec4(c,1);}`],
  up: [QUAD, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D T; uniform vec4 K; void main(){vec2 h=K.xy;vec3 c=texture(T,uv).rgb*4.;c+=(texture(T,uv+vec2(h.x,0)).rgb+texture(T,uv-vec2(h.x,0)).rgb+texture(T,uv+vec2(0,h.y)).rgb+texture(T,uv-vec2(0,h.y)).rgb)*2.;c+=texture(T,uv+h).rgb+texture(T,uv-h).rgb+texture(T,uv+vec2(h.x,-h.y)).rgb+texture(T,uv+vec2(-h.x,h.y)).rgb;o=vec4(c/16.*K.z,1);}`],
  finish: [QUAD, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D T, Bloom; uniform vec4 Post; // bloom, grain, fade, tint
  uniform float Seed;
  vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));}
  float r2(vec2 p,float s){return h1(p+vec2(s*17.,s*31.));}
  void main(){vec2 v=uv-.5;vec2 ca=v*dot(v,v)*.0016;vec3 c=vec3(texture(T,uv+ca).r,texture(T,uv).g,texture(T,uv-ca).b);c+=texture(Bloom,uv).rgb*Post.x;
    c*=1.-.18*smoothstep(.25,1.1,length(v*vec2(1.1,1.)*1.5));c*=Post.z; // colours of a page stay what they are up to 80%, then a soft shoulder
    float k=.80;vec3 h=max(c-k,0.);c=min(c,k)+(1.-k)*(1.-exp(-h/(1.-k)));vec3 s=enc(sat(c));
    vec2 q=floor(gl_FragCoord.xy);float g=(r2(q,Seed)+r2(q+91.,Seed)+r2(q+53.,Seed)-1.5)*.667;s+=g*Post.y*(.35+.65*(1.-dot(s,vec3(.33))));o=vec4(sat(s),1);}`],
  // four bytes of the video at a time: Y, then U, then V
  yuv: [QUAD, HEAD + `out vec4 o; in vec2 uv; uniform sampler2D T;
  float Y(vec3 c){return (16.+219.*dot(c,vec3(.2126,.7152,.0722)))/255.;}
  void main(){ivec2 p=ivec2(gl_FragCoord.xy);int W=int(Res.x),H=int(Res.y);
    if(p.y<H){vec4 k;for(int i=0;i<4;i++)k[i]=Y(texelFetch(T,ivec2(p.x*4+i,H-1-p.y),0).rgb);o=k;}
    else{int r=p.y-H,q=H/4;bool v=r>=q;if(v)r-=q;vec4 k;for(int i=0;i<4;i++){int idx=r*W+p.x*4+i,cx=idx%(W/2),cy=idx/(W/2);ivec2 a=ivec2(cx*2,H-1-cy*2);vec3 c=(texelFetch(T,a,0).rgb+texelFetch(T,a+ivec2(1,0),0).rgb+texelFetch(T,a-ivec2(0,1),0).rgb+texelFetch(T,a+ivec2(1,-1),0).rgb)*.25;float y=dot(c,vec3(.2126,.7152,.0722));k[i]=(128.+224.*(v?(c.r-y)/1.5748:(c.b-y)/1.8556))/255.;}o=k;}}`],
};
