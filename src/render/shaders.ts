const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;

/** Distance to the nearest wall in cells: positive on the floor, negative inside walls and outside the hall. */
const SDF = `
uniform sampler2D uSdf;
uniform vec4 uSdfMap;
float wallAt(vec2 p){return texture(uSdf,p*uSdfMap.xy+uSdfMap.zw).r;}
`;

export const FULLSCREEN = `${HEAD}
out vec2 vUv;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vUv=p;gl_Position=vec4(p*2.-1.,0,1);}`;

/** The hall itself: polished dark marble, hairlines of champagne gold. Only drawn when the chamber or the window size changes. uPart 0: albedo + gold, 1: normal. */
export const STONE = `${HEAD}${NOISE}${SDF}
in vec2 vUv; out vec4 o;
uniform vec4 uInv; uniform vec2 uBoard; uniform float uSeed; uniform int uPart; uniform float uPx;
float box(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
/* A line that never gets thinner than a pixel, only fainter. */
float line(float d,float w){float e=max(w,uPx*.6);return (1.-smoothstep(e-uPx*.5,e+uPx*.7,abs(d)))*min(1.,w/e+.25);}
const float RIM=.5;
float frame(vec2 p){return box(p-(uBoard-1.)*.5,uBoard*.5+RIM,.42);}
float hall(vec2 p){return box(p-(uBoard-1.)*.5,uBoard*.5,.02);}
/* A clean sun dial: circles, a twelve pointed star of straight lines. */
float dial(vec2 p,float R){float r=length(p);float a=atan(p.y,p.x);
 float g=line(r-R,.011)+.6*line(r-R*.94,.006)+.8*line(r-R*.42,.009);
 float k=6.28318/12.;float t=mod(a+k*.5,k)-k*.5;vec2 q=vec2(cos(t),abs(sin(t)))*r;
 vec2 A=vec2(R*.94,0.),B=vec2(cos(k*.5),sin(k*.5))*R*.42;vec2 d=normalize(B-A);
 if(r>R*.42&&r<R*.94)g+=.8*line((q.x-A.x)*d.y-(q.y-A.y)*d.x,.008);
 float tick=mod(a+k*.125,k*.25)-k*.125;if(r>R*.94&&r<R)g+=.7*line(tick*r,.008);
 return clamp(g,0.,1.);}
float gold(vec2 p){
 vec2 c=(uBoard-1.)*.5;float h=hall(p),f=frame(p);
 if(h<0.){float w=wallAt(p);return w>.0?dial(p-c,min(uBoard.x,uBoard.y)*.41)*.75:line(w+.205,.010)*.8;}
 if(f<0.)return line(f+.17,.016)+.55*line(f+.235,.007);
 float r=length(p-c),R=length(uBoard*.5)+1.1;float g=0.;
 for(int i=0;i<5;i++){float ri=R+float(i)*float(i)*.34+float(i)*1.05;g+=line(r-ri,.008)*(.75-.11*float(i));
  float n=60.;float a=atan(p.y-c.y,p.x-c.x)/6.28318*n;if(i==1&&abs(r-ri-.07)<.07)g+=.6*line((fract(a+.5)-.5)/n*6.28318*r,.007);}
 return clamp(g,0.,1.)*.6;}
float height(vec2 p){
 float h=hall(p),f=frame(p);float y=fbm(p*1.3+uSeed)*.012;
 if(h<0.){
  vec2 q=p-floor(p+.5);float e=.5-max(abs(q.x),abs(q.y));
  y+=smoothstep(0.,.022,e)*.012;
  float w=wallAt(p);y+=.30*smoothstep(0.,-.16,w);
 }else if(f<0.)y+=.26*smoothstep(0.,.10,h)*smoothstep(0.,-.12,f);
 return y;}
float vein(vec2 p,float s){vec2 w=vec2(fbm(p*s*.8+uSeed),fbm(p*s*.8+uSeed+9.))*2.2;return pow(1.-abs(2.*noise(p*s+w)-1.),22.);}
void main(){
 vec2 p=vUv*uInv.xy+uInv.zw;
 if(uPart==1){float e=.012;float a=height(p-vec2(e,0)),b=height(p+vec2(e,0)),c=height(p-vec2(0,e)),d=height(p+vec2(0,e));
  vec3 n=normalize(vec3((a-b)/(2.*e)*.62,(c-d)/(2.*e)*.62,1.));o=vec4(n*.5+.5,1.);return;}
 float h=hall(p),f=frame(p);vec2 id=floor(p+.5);
 float cloud=fbm(p*.75+uSeed);
 vec3 a=mix(vec3(.17,.19,.24),vec3(.315,.335,.39),cloud);
 float v=vein(p+uSeed,.42)*.6+vein(p*1.3-uSeed,.7)*.35;
 a+=v*vec3(.20,.20,.21)*smoothstep(.3,.65,fbm(p*.5+4.));
 if(h<0.){
  float w=wallAt(p);
  a*=.94+.1*hash(id+uSeed)+.05*mod(id.x+id.y,2.);
  vec2 q=p-id;float e=.5-max(abs(q.x),abs(q.y));a*=mix(.55,1.,smoothstep(0.,.016+uPx*.5,e));
  if(w<0.)a=mix(vec3(.08,.09,.12),vec3(.40,.42,.47)*(.85+.3*cloud),smoothstep(0.,-.15,w));
  else a*=mix(.45,1.,smoothstep(-.02,.30,w));
 }else if(f<0.){a=vec3(.33,.36,.43)*(.8+.4*cloud);a*=mix(.35,1.,smoothstep(0.,.07,h))*mix(.4,1.,smoothstep(0.,-.06,f));}
 else a*=.55*mix(.25,1.,smoothstep(0.,1.5,f));
 float g=gold(p);
 a=mix(a,vec3(.92,.74,.48),g*.75);
 o=vec4(a,g);
}`;

/** One instance is a line light (or a point, when both ends coincide) with soft wall shadows. */
export const LIGHT_VS = `${HEAD}
layout(location=0) in vec4 aEnds; layout(location=1) in vec4 aColor; layout(location=2) in vec2 aShape;
uniform vec4 uView;
out vec2 vP; flat out vec4 vEnds; flat out vec3 vColor; flat out vec2 vShape;
void main(){
 vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
 vec2 d=aEnds.zw-aEnds.xy;float l=length(d);vec2 u=l>1e-4?d/l:vec2(1,0);vec2 n=vec2(-u.y,u.x);
 vP=(c.x<0.?aEnds.xy:aEnds.zw)+u*c.x*aShape.x+n*c.y*aShape.x;
 vEnds=aEnds;vColor=aColor.rgb*aColor.a;vShape=aShape;
 gl_Position=vec4(vP*uView.xy+uView.zw,0,1);
}`;
export const LIGHT_FS = `${HEAD}${SDF}
in vec2 vP; flat in vec4 vEnds; flat in vec3 vColor; flat in vec2 vShape; out vec4 o;
uniform sampler2D uNormal; uniform vec2 uTexel; uniform int uSteps;
void main(){
 vec2 ab=vEnds.zw-vEnds.xy;float t=clamp(dot(vP-vEnds.xy,ab)/max(dot(ab,ab),1e-5),0.,1.);
 vec2 d=vEnds.xy+ab*t-vP;float len=length(d);float win=1.-len*len/(vShape.x*vShape.x);
 if(win<=0.)discard;
 vec3 n=texture(uNormal,gl_FragCoord.xy*uTexel).xyz*2.-1.;
 float own=wallAt(vP);float s=1.;
 if(own<0.)s=mix(.1,1.,smoothstep(-.13,0.,own));
 else{
  vec2 u=d/max(len,1e-4);float k=.03;
  for(int i=0;i<uSteps;i++){if(k>=len)break;float w=wallAt(vP+u*k);s=min(s,.5+.5*w/(.02+.16*k));if(s<=0.)break;k+=clamp(w,.05,.6);}
  s=clamp(s,0.,1.);s=s*s*(3.-2.*s);
 }
 vec3 L=normalize(vec3(d,vShape.y));
 float diff=max(dot(n,L),0.);
 vec3 H=normalize(L+vec3(0,0,1));float spec=pow(max(dot(n,H),0.),40.)*.55;
 o=vec4(vColor*(diff+spec)*s*win*win/(1.+2.6*len*len),1.);
}`;

/** Floor and walls with the light of this frame. */
export const HALL = `${HEAD}${NOISE}
in vec2 vUv; out vec4 o;
uniform sampler2D uAlbedo,uNormal,uLight; uniform vec4 uInv; uniform vec2 uBoard; uniform float uTime,uOpen; uniform vec4 uDawn;
void main(){
 vec2 p=vUv*uInv.xy+uInv.zw;
 vec4 a=texture(uAlbedo,vUv);vec3 n=texture(uNormal,vUv).xyz*2.-1.;vec3 l=texture(uLight,vUv).rgb;
 float moon=max(dot(n,normalize(vec3(-.55,-.7,.62))),0.);
 float shaft=noise(vec2(p.x*.55+p.y*.32+uTime*.012,uTime*.02+4.));shaft=smoothstep(.42,.85,shaft);
 vec3 amb=vec3(.110,.118,.150)*(.2+1.3*moon)+vec3(.075,.095,.15)*shaft*moon;
 vec2 c=(uBoard-1.)*.5;vec2 e=abs(p-c)-uBoard*.5;float out_=max(max(e.x,e.y),0.);
 amb*=mix(1.,.42,smoothstep(.3,6.5,out_));
 /* Dawn: a warm wave that starts at the crystal woken last. */
 float r=length(p-uDawn.xy);float front=smoothstep(uDawn.z,uDawn.z-2.2,r);
 float rim=front*smoothstep(uDawn.z-1.4,uDawn.z,r);
 l+=(vec3(1.,.70,.40)*(.34+.5*max(dot(n,normalize(vec3(.45,-.6,.66))),0.))*front*.42+vec3(1.,.74,.42)*rim*.8)*uDawn.w;
 vec3 col=a.rgb*(amb+l*1.15);
 float lum=dot(l,vec3(.35,.5,.15));
 col+=a.a*vec3(1.,.70,.28)*(lum*.55+.030+front*uDawn.w*.30+rim*uDawn.w*.9)*(.75+.25*sin(p.x*3.+p.y*2.+uTime*.6));
 o=vec4(col*uOpen,1.);
}`;

export const BEAM_VS = `${HEAD}
layout(location=0) in vec4 aEnds; layout(location=1) in vec4 aColor; layout(location=2) in vec2 aShape;
uniform vec4 uView;
out vec2 vL; flat out float vLen; flat out vec4 vColor; out vec2 vP; flat out vec2 vShape;
void main(){
 vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
 vec2 d=aEnds.zw-aEnds.xy;float l=length(d);vec2 u=l>1e-4?d/l:vec2(1,0);vec2 n=vec2(-u.y,u.x);float r=.42;
 vP=(c.x<0.?aEnds.xy:aEnds.zw)+u*c.x*r+n*c.y*r;
 vL=vec2(c.x<0.?-r:l+r,c.y*r);vLen=l;vColor=aColor;vShape=aShape;
 gl_Position=vec4(vP*uView.xy+uView.zw,0,1);
}`;
export const BEAM_FS = `${HEAD}${NOISE}
in vec2 vL; flat in float vLen; flat in vec4 vColor; in vec2 vP; flat in vec2 vShape; out vec4 o;
uniform float uTime;
void main(){
 float x=vL.x-clamp(vL.x,0.,vLen);float d=length(vec2(x,vL.y));
 float core=exp(-d*d*1500.),body=exp(-d*d*260.),halo=exp(-d*9.);
 float smoke=fbm(vP*2.6+vec2(uTime*.07,-uTime*.05));smoke=.45+1.1*smoke;
 float run=.92+.08*sin(vL.x*5.-uTime*6.+vShape.y*5.);
 vec3 c=vColor.rgb;float hot=max(c.r,max(c.g,c.b));
 vec3 col=mix(c,vec3(hot),.36)*core*1.6+c*body*.85*run+c*halo*.17*smoke;
 o=vec4(col*vColor.a*(1.-smoothstep(.3,.42,d)),0.);
}`;

/** Dust in the air: only visible where there is light. */
export const DUST_VS = `${HEAD}
layout(location=0) in vec4 aSeed;
uniform vec4 uView; uniform vec2 uBoard; uniform float uTime,uPx; uniform sampler2D uLight;
out vec3 vC;
void main(){
 vec2 p=fract(aSeed.xy+vec2(sin(uTime*.05+aSeed.z*40.)*.05+uTime*.004*(aSeed.z-.5),cos(uTime*.043+aSeed.w*50.)*.05-uTime*.006*aSeed.w))*uBoard-.5;
 vec4 c=vec4(p*uView.xy+uView.zw,0,1);
 vec3 l=textureLod(uLight,c.xy*.5+.5,0.).rgb;
 float tw=.55+.45*sin(uTime*(.6+aSeed.z)+aSeed.w*30.);
 vC=l*tw*.85;gl_Position=c;gl_PointSize=max(1.5,uPx*(.018+.03*aSeed.w*aSeed.w));
}`;
export const DUST_FS = `${HEAD}
in vec3 vC; out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(vC*smoothstep(1.,0.,d),0.);}`;

export const PIECE_VS = `${HEAD}
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC;
uniform vec4 uView;
out vec2 vQ; out vec2 vP; flat out vec4 vA,vB,vC; flat out vec2 vUv0;
void main(){
 vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float r=aA.w==0.?.8:.66;
 vQ=c*r;vP=aA.xy+vQ;vA=aA;vB=aB;vC=aC;
 vec4 m=vec4(aA.xy*uView.xy+uView.zw,0,1);vUv0=m.xy*.5+.5;
 gl_Position=vec4(vP*uView.xy+uView.zw,0,1);
}`;
/**
 * kinds: 0 contact shadow, 1 lamp, 2 mirror, 3 splitter, 4 filter, 5 prism, 6 crystal, 7 sleeper, 8 focus ring, 9 hint, 10 link line dot.
 * aA: x, y, angle, kind. aB: colour, level. aC: needed mask, received mask, link hue index + 1 (0 none), turnable.
 */
export const PIECE_FS = `${HEAD}${NOISE}
in vec2 vQ; in vec2 vP; flat in vec4 vA,vB,vC; flat in vec2 vUv0; out vec4 o;
uniform sampler2D uLight; uniform vec4 uView; uniform float uTime,uAa,uLamp,uDawnW; uniform vec3 uLink[3];
/* 0: what lies on the floor, below the light. 1: what stands in it. */
uniform int uLayer;
vec4 acc=vec4(0);
void over(vec3 c,float a){acc=acc*(1.-a)+vec4(c*a,a);}
void glow(vec3 c){acc.rgb+=c;}
float cov(float d){return clamp(.5-d/uAa,0.,1.);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float box(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float hex(vec2 p,float r){p=abs(p);return max(p.x*.866+p.y*.5,p.y)-r;}
float tri(vec2 p,float r){const float k=1.7320508;p.x=abs(p.x)-r;p.y=p.y+r/k;if(p.x+k*p.y>0.)p=vec2(p.x-k*p.y,-k*p.x-p.y)/2.;p.x-=clamp(p.x,-2.*r,0.);return -length(p)*sign(p.y);}
vec3 lightAt(vec2 q){return texture(uLight,vUv0+q*uView.xy*.5).rgb;}
vec3 L0;vec2 G;
/* n points out of the surface in the floor plane, z is up. */
vec3 lit(vec3 a,vec3 n,float metal){
 float moon=max(dot(n,normalize(vec3(-.55,-.7,.62))),0.);
 float side=.55+.75*dot(n.xy,G)+.25*n.z;
 float hi=pow(max(dot(n,normalize(vec3(-.4,-.55,1.05))),0.),mix(12.,40.,metal));
 return a*(vec3(.155,.17,.215)*(.4+moon)+L0*max(side,.05)*.85+vec3(1.,.72,.4)*uDawnW*.25)+(vec3(.25,.33,.5)*.5+L0*.8)*hi*metal;}
vec3 dome(vec2 q,float d,float w){float k=clamp(-d/w,0.,1.);vec2 u=q/max(length(q),1e-4);return normalize(vec3(u*(1.-k)*1.1,.25+k));}
const vec3 BRASS=vec3(.93,.76,.52);
const vec3 INK=vec3(.022,.027,.042);
/* Smoked glass disc with one thin metal rim. */
void disc(vec2 q,float R){
 float r=length(q);float d=r-R;
 float sheen=smoothstep(.9,-.2,dot(q,vec2(.6,.8))/R+.55);
 over(INK*(1.+1.3*sheen)+L0*(.05+.07*sheen),cov(d)*.95);
 float ring=abs(d+.016)-.013;over(lit(BRASS,normalize(vec3(q/max(r,1e-4)*.8,.6)),1.),cov(ring));
}
void turntable(vec2 q,float R){
 disc(q,R);
 float r=length(q);float a=atan(q.y,q.x);
 float seg=(fract(a/6.28318*16.+.5)-.5)/16.*6.28318*r;
 over(BRASS*.55+L0*.25,cov(max(abs(seg)-.006,abs(r-(R-.062))-.014))*.75);
 if(vC.z>.5){vec3 lk=uLink[int(vC.z)-1];
  float ring=abs(r-(R+.034))-.012;float gap=.10-abs(abs(fract(a/6.28318*4.)-.5)-.5);ring=max(ring,-(abs(fract(a/6.28318*4.+.5)-.5)-.06)*r*1.5);
  over(lk,cov(ring));glow(lk*exp(-abs(r-(R+.034))*30.)*.22);}
}
/* Three arcs around a crystal say which light it wants (outline) and which it gets (solid): top red, right green, left blue. */
void petals(vec2 q){
 vec3 cs[3]=vec3[3](vec3(1.,.24,.16),vec3(.2,.95,.42),vec3(.27,.5,1.));
 for(int i=0;i<3;i++){
  float need=mod(floor(vC.x/exp2(float(i))),2.),got=mod(floor(vC.y/exp2(float(i))),2.);
  if(need<.5&&got<.5)continue;
  vec2 l=q*rot(-(-1.570796+float(i)*2.094395));
  float a=clamp(atan(l.y,l.x),-.62,.62);float d=length(l-vec2(cos(a),sin(a))*.355)-.042;
  over(INK*.5,cov(d-.014));
  if(got>.5){over(mix(cs[i],vec3(1.),.25)*(need>.5?1.25:.85),cov(d));glow(cs[i]*exp(-max(d,0.)*24.)*.4);
   if(need<.5){vec2 x=(l-vec2(.355,0.))*rot(.785398);over(vec3(.03,.0,.0),cov(min(box(x,vec2(.05,.010),.004),box(x,vec2(.010,.05),.004))));}
  }else over(cs[i]*.85,cov(abs(d+.011)-.011));
 }
}
void main(){
 vec2 q=vQ;int kind=int(vA.w+.5);float lvl=vB.w;
 L0=lightAt(vec2(0));
 vec3 gx=lightAt(vec2(.34,0))-lightAt(vec2(-.34,0)),gy=lightAt(vec2(0,.34))-lightAt(vec2(0,-.34));
 G=vec2(dot(gx,vec3(.4)),dot(gy,vec3(.4)));G/=max(length(G),.25);
 L0=min((L0+lightAt(vec2(.3,.3))+lightAt(vec2(-.3,-.3))+lightAt(vec2(.3,-.3))+lightAt(vec2(-.3,.3)))*.2,vec3(1.6));
 bool low=uLayer==0;
 if(low!=(kind==0||kind==10)&&(kind==0||kind>=8))discard;
 if(kind==0){float d=length(q-vec2(.05,.08));o=vec4(0,0,0,.62*smoothstep(.62,.22,d));return;}
 if(kind==1){
  if(low){if(vC.w>.5)turntable(q,.46);else disc(q,.40);o=acc;return;}
  vec2 u=q*rot(-vA.z);
  /* A chevron shows where the light leaves. */
  vec2 k=vec2(u.x-.30,abs(u.y));float ch=max(abs(k.x+k.y*.9)-.016,k.y-.075);over(vec3(1.,.9,.72)*(.75+uLamp*.7),cov(ch));
  float rr=abs(length(q)-.205)-.012;over(lit(BRASS,vec3(0,0,1),1.)*1.2,cov(rr));
  over(vec3(.35,.24,.12),cov(length(q)-.15));
  float fl=.95+.05*sin(uTime*11.);float r=length(q);
  glow(uLamp*fl*(vec3(1.,.90,.72)*smoothstep(.16,.10,r)*1.5+vec3(1.,.66,.32)*exp(-r*8.)*.55));
 }else if(kind==2||kind==3){
  if(low){turntable(q,.44);o=acc;return;}
  vec2 u=q*rot(-vA.z);float len=.375;
  over(vec3(0),smoothstep(.09,-.03,box(u+rot(vA.z)*vec2(-.02,-.05),vec2(len,.05),.05))*.5);
  if(kind==2){
   float b=box(u,vec2(len,.052),.052);
   float y=u.y/.052;float s=smoothstep(-.9,-.1,y)*smoothstep(.75,.0,y);
   float run=.5+.5*sin(u.x*5.+vA.z*2.);
   vec3 chrome=mix(vec3(.30,.34,.42),vec3(.86,.91,1.),s*(.65+.35*run))+L0*(.35+.8*s);
   over(vec3(.05,.06,.09),cov(b-.014));over(chrome,cov(b));
   over(vec3(1.)*(.55+.45*run)+L0*.6,cov(box(u-vec2(0.,-.016),vec2(len-.06,.0045),.004))*.85);
  }else{
   float b=box(u,vec2(len,.052),.052);
   over(vec3(.05,.06,.09),cov(b-.014)*.8);
   over(vec3(.10,.30,.36)+L0*.4,cov(b)*.75);
   over(vec3(.55,.98,1.)*.85+L0*.4,cov(abs(b+.007)-.007));
   for(int i=-1;i<=1;i++)over(vec3(.8,1.,1.)*.8+L0*.4,cov(box(u-vec2(float(i)*.2,0.),vec2(.05,.008),.008)));
  }
 }else if(kind==4){
  if(low)discard;
  float r=length(q);vec3 c=vB.rgb;float g=r-.31;
  float sheen=smoothstep(.35,-.35,q.x*.6+q.y*.8);
  over(vec3(.04,.05,.07),cov(g-.03)*.8);
  over(c*(.30+.42*sheen)+c*min(dot(L0,vec3(.33)),.8)*.45,cov(g));
  over(c*.5+.35,cov(max(abs(r-.265)-.007,q.x*.6+q.y*.8+.12))*.6);
  over(lit(BRASS,normalize(vec3(q,.3)),1.),cov(abs(g-.014)-.014));
  glow(c*exp(-max(g,0.)*14.)*lvl*.22);
 }else if(kind==5){
  if(low){disc(q,.42);o=acc;return;}
  vec2 u=q*vec2(1.,-1.)+vec2(0,-.03);float d=tri(u,.285)-.03;
  vec3 rain=.5+.5*cos(6.28318*(q.y*1.3+q.x*.9+vec3(.0,.33,.67))+uTime*.35);
  float edge=smoothstep(-.09,0.,d);
  over(vec3(.12,.15,.22)+rain*(.08+.42*edge)+L0*(.25+.5*rain*edge),cov(d)*.9);
  over(vec3(.85,.93,1.)*.55+L0*.6,cov(abs(d+.008)-.009));
  vec3 cs[3]=vec3[3](vec3(1.,.2,.1),vec3(.2,.95,.3),vec3(.2,.45,1.));
  for(int i=0;i<3;i++){float a=-1.570796+float(i)*2.094395;vec2 c=vec2(cos(a),sin(a))*.1;float k=length(q-c)-.032;over(cs[i]*(.55+lvl*.6),cov(k));}
  glow(rain*exp(-max(d,0.)*16.)*lvl*.35);
 }else if(kind==6){
  vec3 c=vB.rgb;
  if(low){disc(q,.455);o=acc;return;}
  petals(q);
  float tw=.9+.1*sin(uTime*2.2+vA.x*3.+vA.y*5.);
  float d=hex(q,.205);float a=atan(q.y,q.x);float f=floor(a/1.047198+.5)*1.047198;
  float top=hex(q,.105);vec3 n=top<0.?vec3(0,0,1):normalize(vec3(cos(f),sin(f),.9));
  float facet=.5+.5*dot(n,normalize(vec3(-.5,-.7,.7)));
  vec3 gem=c*(.13+.24*facet)+vec3(.12)*pow(facet,6.)+L0*c*.25;
  vec3 on=mix(c,vec3(1.),.16+.3*(1.-smoothstep(0.,.2,length(q))))*(.55+.55*facet)*tw;
  over(vec3(.03,.02,.03),cov(d-.02));over(mix(gem,on,lvl),cov(d));
  float ed=min(abs(top),abs(abs(fract(a/1.047198)-.5)-.5)*length(q)*1.047+step(top,0.)*9.);
  over(mix(c*.6+.12,vec3(1.),lvl*.7),cov(ed-.004)*cov(d)*.55);
  glow(lvl*tw*(c*exp(-max(d,0.)*8.)*.42));
  float ray=pow(abs(cos(a*3.+uTime*.12)),40.)*exp(-length(q)*4.);glow(lvl*c*ray*.55);
 }else if(kind==7){
  float base=length(q)-.40;
  if(low){disc(q,.40);o=acc;return;}
  /* An eye: a closed lid in the dark, wide open when light disturbs it. */
  float open=lvl;float h=mix(.008,.15,open);float x=q.x/.25;float lid=abs(q.y+(1.-open)*(-.05)*(1.-x*x)*1.)-h*(1.-x*x);
  float eye=max(lid,abs(q.x)-.25);
  over(vec3(.72,.76,.90)*(.8+.4*L0),cov(max(abs(q.y-.06+q.x*q.x*1.6)-.013,abs(q.x)-.21))*(1.-open));over(vec3(.05,.03,.05),cov(eye-.02)*smoothstep(0.,.1,open));
  if(open>.03){over(vec3(1.,.82,.6)*.9,cov(eye));float ir=max(length(q)-.10,eye);over(vec3(.95,.12,.05)*1.3,cov(ir));over(vec3(.02),cov(max(box(q,vec2(.022,.08),.02),eye)));glow(vec3(1.,.12,.04)*open*exp(-max(base+.2,0.)*8.)*.55);}
  for(int i=-1;i<=1;i++){float x0=float(i)*.12;vec2 s=vec2(x0*1.12,.125-x0*x0*2.2);float k=box((q-s)*rot(float(i)*.4),vec2(.009,.030),.008);over(vec3(.72,.76,.90)*(.8+.4*L0),cov(k)*(1.-open));}
 }else if(kind==8){
  float r=length(q);float d=abs(r-.555)-.016;float a=atan(q.y,q.x)+uTime*.5;float gap=step(.18,abs(fract(a/6.28318*4.)-.5));
  glow(vec3(1.,.82,.5)*(cov(d)*gap*.95+exp(-abs(r-.555)*26.)*.16)*lvl);
 }else if(kind==9){
  vec2 u=q*rot(-vA.z);float b=box(u,vec2(.47,.05),.03);float pu=.6+.4*sin(uTime*4.);
  glow(vec3(.55,1.,.75)*(cov(abs(b)-.012)*1.2+exp(-max(b,0.)*18.)*.3)*pu);
 }else{
  float d=length(q)-.035;vec3 lk=uLink[int(vC.z)-1];glow(lk*(cov(d)*.55+exp(-max(d,0.)*24.)*.12));
 }
 o=acc;
}`;

export const BLUR = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uDir; uniform float uKnee;
void main(){
 vec3 s=texture(uTex,vUv).rgb*.227027;
 s+=(texture(uTex,vUv+uDir*1.3846).rgb+texture(uTex,vUv-uDir*1.3846).rgb)*.316216;
 s+=(texture(uTex,vUv+uDir*3.2308).rgb+texture(uTex,vUv-uDir*3.2308).rgb)*.070270;
 if(uKnee>0.){float m=max(s.r,max(s.g,s.b));s*=smoothstep(uKnee*.5,uKnee*1.6,m);}
 o=vec4(min(s,vec3(8.)),1.);
}`;

export const POST = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uScene,uB0,uB1,uB2; uniform float uTime,uDim,uBloom; uniform vec2 uRes;
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
 vec3 b=texture(uB0,vUv).rgb*.55+texture(uB1,vUv).rgb*.5+texture(uB2,vUv).rgb*.55;
 vec3 c=mix(texture(uScene,vUv).rgb,texture(uB1,vUv).rgb*1.1+texture(uB0,vUv).rgb*.5,uDim*.0);
 c+=b*uBloom;
 vec2 q=vUv-.5;c*=1.-dot(q,q)*.75;
 c*=mix(1.,.85,uDim);
 c=aces(c*1.12);c=pow(c,vec3(1./2.2));
 float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))+uTime*.37));
 o=vec4(c+(n-.5)/160.,1.);
}`;
