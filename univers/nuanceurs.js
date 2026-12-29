// Ce que l'œil verrait : la matière est parcourue rayon par rayon, puis l'image passe dans une optique de cinéma
const T3 = `precision highp float;precision highp sampler3D;`;
export const QUAD = `#version 300 es
out vec2 v;void main(){v=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(v*2.-1.,0.,1.);}`;
export const VOLUME = `#version 300 es
${T3}in vec2 v;layout(location=0) out vec4 oC;layout(location=1) out vec4 oP;
uniform sampler3D tN,tA,tB;uniform mat3 uM;uniform vec2 uF,uJ;uniform vec3 uCam;uniform float uK,uT,uIm;
uniform float uFeu,uEch,uCon,uTv;uniform vec3 uCol,uFond;uniform float uToile,uNear;
uniform vec4 uL[8];uniform vec4 uLc[8];uniform int uNL,uPas;
uniform vec4 uN;uniform vec4 uP,uQ;uniform vec3 uG,uEt;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec2 B(vec3 p){return textureLod(tN,p,0.).rg;}
float toile(vec3 p){return mix(textureLod(tA,p,0.).r,textureLod(tB,p,0.).r,uK);}
// ---- la fournaise : on est dedans, et tout s'étire sans fin
vec3 corps(float T){vec3 l=vec3(.625,.540,.450);vec3 e=1./(exp(min(vec3(60.),14388./(l*T)))-1.)/(l*l*l*l*l)*vec3(1.02,.98,.90);return pow(e/max(e.r,max(e.g,e.b)),vec3(mix(1.75,1.15,smoothstep(3500.,8000.,T))));}
vec3 brule(float c){float k=smoothstep(7600.,2600.,uTv);vec3 a=mix(vec3(.10,.035,.62),mix(vec3(.55,.03,.20),vec3(.62,.035,.012),smoothstep(.5,1.,k)),smoothstep(.0,.65,k)),b=mix(vec3(.30,.36,1.35),mix(vec3(1.30,.20,.40),vec3(1.32,.25,.035),smoothstep(.45,.95,k)),smoothstep(.0,.6,k)),h=mix(vec3(.52,.62,1.30),mix(vec3(1.32,.42,.50),vec3(1.32,.50,.10),smoothstep(.45,.95,k)),smoothstep(.0,.6,k));return mix(mix(a,b,smoothstep(-1.1,.25,c)),h,smoothstep(.3,1.5,c));}
float braise(vec3 p){float s=0.,w=0.,f=fract(uEch),i0=floor(uEch);for(int j=0;j<5;j++){float x=float(j)-f;float a=smoothstep(-1.,.6,x)*smoothstep(4.,1.2,x)*exp2(-x*.42);float k=exp2(x);float id=mod(i0+float(j),64.);vec3 q=p*.19*k+fract(id*vec3(.3137,.1711,.4371))+vec3(0.,uT*.0016*k,uT*.0011*k);vec2 n=B(q+(B(q*.53+.2).rg-.5).rgr*.20);float fi=pow(clamp(n.g*1.12,0.,1.),5.);s+=a*((n.r-.52)*1.5+(fi-.20)*1.35);w+=a;}return s/w*3.6;}
// ---- le nuage d'où sort une étoile
float etoffe(vec3 q,out float cr){float r=length(q);cr=0.;if(r>1.)return 0.;float c=uP.x;q.y*=1.+c*.9;float w=uP.y/(r*r+.10);float a=w*.10,co=cos(a),si=sin(a);q.xz=mat2(co,si,-si,co)*q.xz;
 vec3 g=uG;vec2 a0=B(q*.21+g),a1=B(q*.21+g+.37);vec3 p=q+(vec3(a0.r,a0.g,a1.r)-.55)*.62;vec2 b=B(p*.47+g.zxy),e=B(p*1.21+g+(b.r-.5)*.12),h=B(p*3.1+g.yzx+(e.r-.5)*.08);float f=b.r*.5+e.r*.31+h.r*.19,ri=b.g*.42+e.g*.34+h.g*.24;cr=ri;
 float env=exp(-r*r*2.3)*smoothstep(1.,.62,r);float d=max(0.,(f-.5)*2.7+(ri-.58)*2.4+.20+c*.34*exp(-r*r*9.)-r*.30)*env;d=d*d*3.4+d*.5;
 d+=c*c*.055/(r*r+.006)*env*(.35+.9*ri);
 vec3 dr=q/max(r,.001);vec2 pi1=B(dr*.33+g),pi2=B(dr*.9+g.yzx);float cv=uP.z*max(.15,1.+(pi1.r-.5)*3.4+(pi2.g-.6)*1.5+(b.r-.5)*.8);d*=mix(1.,smoothstep(cv*.45,cv*1.12,r),step(.001,uP.z));
 if(uQ.y>0.){float R=uQ.x*(1.+(b.r-.5)*.5+(e.g-.6)*.2);float s=(r-R)/(.035+R*.10);d=d*mix(1.,.22,smoothstep(R*1.05,R*.8,r)*uQ.y)+uQ.y*exp(-s*s)*pow(ri,3.)*9.*smoothstep(1.,.8,r);}
 return d;}
float ombre(vec3 q){float r=length(q);if(r>1.)return 0.;float c=uP.x;q.y*=1.+c*.9;float w=uP.y/(r*r+.10),co=cos(w*.10),si=sin(w*.10);q.xz=mat2(co,si,-si,co)*q.xz;vec2 a0=B(q*.21+uG),b=B((q+(vec3(a0.r,a0.g,a0.r)-.55)*.62)*.62+uG.zxy);float env=exp(-r*r*2.3)*smoothstep(1.,.62,r);float d=max(0.,(b.r-.5)*3.1+(b.g-.58)*2.4+.20+c*.34*exp(-r*r*9.)-r*.30)*env;d=d*d*3.4+d*.5;float cv=uP.z*max(.15,1.+(a0.r-.5)*2.);return d*mix(1.,smoothstep(cv*.45,cv*1.12,r),step(.001,uP.z));}
void nuage(vec3 ro,vec3 rd,float ji,out vec4 res,out float tm){res=vec4(0.,0.,0.,1.);tm=0.;float b=dot(ro,rd),c=dot(ro,ro)-1.,h=b*b-c;if(h<=0.)return;h=sqrt(h);float t0=max(0.,-b-h),t1=-b+h;if(t1<=t0)return;const int N=52;float dt=(t1-t0)/float(N);vec3 L=vec3(0.),T=vec3(1.);float wm=0.,sm=0.;float me=uQ.z;
 vec3 ab=mix(vec3(1.,1.02,1.05),vec3(.72,1.02,1.42),me)*mix(4.2,6.2,me);
 for(int i=0;i<N;i++){float t=t0+(float(i)+ji)*dt;vec3 q=ro+rd*t;float cr;float d=etoffe(q,cr);if(d>.002){float r2=dot(q,q),r=sqrt(r2);vec3 e=vec3(0.);
   float ta=0.;if(uQ.w>0.||uP.w>0.){for(int j=0;j<4;j++){float s=(float(j)+fract(ji*7.31+float(i)*.618))/4.;ta+=ombre(q*(1.-s))*r*.25;}ta*=mix(3.6,5.2,me);}
   if(uQ.w>0.){float li=uQ.w/(r2*1.6+.05);float io=exp(-ta*1.05);vec3 rose=vec3(1.,.13,.20),bl=vec3(.05,.40,.62);float bord=exp(-pow((ta-.9)*1.1,2.));
     e+=rose*d*io*li*.017*(1.+2.2*bord)*(1.+d*.5);e+=bl*d*io*li*.034*exp(-r*3.4);
     e+=me*vec3(.10,.78,.70)*d*io*li*.050*exp(-r*2.6)*(1.-.4*bord);
     float mu=dot(rd,-q/max(r,.001));float ph=.30+.9*pow(max(0.,-mu*-1.)*.5+.5,6.);e+=uEt*mix(vec3(1.),vec3(1.05,.80,.58),me)*d*exp(-ta*vec3(.85,1.1,1.45))*li*.022*ph;}
   if(uQ.y>0.){float z=smoothstep(uQ.x*.55,uQ.x,r);vec3 k=mix(vec3(.05,.62,.72),mix(vec3(1.,.16,.10),vec3(1.,.55,.14),smoothstep(.64,.78,cr)),smoothstep(.52,.68,cr+z*.08));e+=k*d*uQ.y*pow(cr,2.)*.16/(1.+uQ.x*2.);}
   if(uP.w>0.){float li=uP.w/(r2+.004);e+=vec3(1.,.34,.09)*d*exp(-ta*vec3(.8,1.5,2.6))*li*.0045;}
   e+=mix(vec3(.10,.13,.34),vec3(.34,.13,.20),smoothstep(.45,.75,cr))*d*.030*(.25+cr*cr*1.6)*exp(-r*1.2);
   vec3 st=exp(-ab*d*dt);L+=T*e*(1.-st)/max(ab*d,vec3(1e-4))*d*4.;T*=st;float w=dot(T,vec3(.33));wm+=t*(1.-st.g)*w;sm+=(1.-st.g)*w;if(w<.012)break;}}
 res=vec4(L,dot(T,vec3(.3,.5,.2)));tm=sm>.001?wm/sm:(t0+t1)*.5;}
void main(){vec2 u=(v*2.-1.+uJ)*uF;vec3 rd=normalize(uM*vec3(u,-1.));float ji=fract(ign(gl_FragCoord.xy)+uIm*.61803);vec3 C=vec3(0.);float T=1.,D=1.,sd=0.,sw=0.;
 vec4 nb=vec4(0.,0.,0.,1.);float tn=-1.,tm=0.;if(uN.w>0.){nuage(-uN.xyz/uN.w,rd,ji,nb,tm);tn=length(uN.xyz);tm*=uN.w;}bool fait=false;
 if(uToile>0.){const int N=46;float a=uNear,z=.95;float t=a;float k=pow(z/a,1./float(uPas));t*=pow(k,ji);
  for(int i=0;i<uPas;i++){float dt=t*(k-1.);vec3 p=uCam+rd*t;if(!fait&&tn>0.&&t>tn){C+=T*nb.rgb;T*=nb.a;fait=true;}
   float l=toile(p);if(l>.35){vec2 n=B(p*5.3+uG*.0),m=B(p*17.);l+=((n.r-.5)*1.5+(n.g-.6)*1.1+(m.g-.6)*.7)*smoothstep(.5,2.2,l);}float rh=max(0.,exp2(l)-1.);float fd=exp(-t*2.6);
   float x=min(rh,220.);x*=smoothstep(.9,4.5,rh);vec3 e=(vec3(.022,.045,.115)*pow(x,.75)*.16+vec3(.46,.17,.05)*pow(x*.045,1.25))*uToile;
   for(int j=0;j<uNL;j++){vec3 q=p-uL[j].xyz;float r2=dot(q,q),R=uL[j].w;if(R>0.){float r=sqrt(r2);float bu=smoothstep(R*1.05,R*.82,r+(textureLod(tN,p*9.,0.).r-.5)*R*.7);e+=vec3(1.,.27,.36)*bu*pow(x,.85)*uLc[j].w*.020+vec3(1.,.40,.40)*exp(-pow((r-R*.93)/(R*.07),2.))*uLc[j].w*pow(x,.6)*.03;}e+=uLc[j].rgb*x/(r2*4200.+.22)*.0045;}
   float op=1.-exp(-x*dt*.55);C+=T*e*dt*fd*14.;sd+=t*op*T;sw+=op*T;T*=1.-op*.55;t*=k;if(T<.02)break;}}
 if(!fait&&tn>0.){C+=T*nb.rgb;T*=nb.a;}
 float hz=0.;if(max(uFond.r,uFond.b)>0.||uFeu>0.){vec3 q=uCam*3.+rd*1.7;hz=braise(q);}
 C+=T*uFond*max(0.,1.+hz*1.1);
 if(uFeu>0.){vec3 L=vec3(0.);float Tr=1.;const int N=34;float t=.04,k=pow(3.4/.04,1./float(N));t*=pow(k,ji);for(int i=0;i<N;i++){float dt=t*(k-1.);float b=braise(uCam*3.+rd*t);float ch=clamp(b*uCon,-1.9,2.6);float d=1.+3.2*smoothstep(.2,-1.1,ch);vec3 e=brule(ch)*exp(ch*2.9)*uCol;float st=exp(-d*dt);L+=Tr*e*(1.-st);Tr*=st;t*=k;}L+=Tr*uCol*brule(0.)*.35;C=mix(C,L,uFeu);sd=mix(sd,.8,uFeu);sw=mix(sw,1.,uFeu);T*=1.-uFeu;}
 D=nb.a<.75&&tn>0.?tm:(sw>.002?sd/sw:.6);oC=vec4(min(C,vec3(4e3)),T);oP=vec4(D,0.,0.,1.);}`;
// l'image d'avant est replacée au bon endroit et mélangée : le grain disparaît, le détail reste
export const TEMPS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D tC,tP,tH;uniform mat3 uM,uM0;uniform vec2 uF,px;uniform vec3 uDep;uniform float uMel;
bool fou(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}vec3 sain(vec3 c){return vec3(fou(c.r)?0.:clamp(c.r,0.,6e3),fou(c.g)?0.:clamp(c.g,0.,6e3),fou(c.b)?0.:clamp(c.b,0.,6e3));}vec4 net(vec4 c){return vec4(sain(c.rgb),fou(c.a)?1.:clamp(c.a,0.,1.));}void main(){float d=texture(tP,v).r;if(fou(d))d=1.;d=clamp(d,0.,1e6);vec3 rd=normalize(uM*vec3((v*2.-1.)*uF,-1.));vec3 p=rd*d+uDep;vec3 q=transpose(uM0)*p;vec2 u=q.xy/-q.z/uF*.5+.5;vec4 c=net(texture(tC,v)),m=c,s=c*c;vec4 a=c,b=c;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){if(i==0&&j==0)continue;vec4 k=net(texture(tC,v+vec2(i,j)*px));m+=k;s+=k*k;a=min(a,k);b=max(b,k);}m/=9.;s=sqrt(max(vec4(0.),s/9.-m*m));if(fou(u.x)||fou(u.y))u=v;vec4 h=net(texture(tH,u));h=clamp(h,m-s*1.6,m+s*1.6);float w=(u.x<0.||u.x>1.||u.y<0.||u.y>1.||q.z>0.)?1.:uMel;o=net(mix(h,c,w));}`;
export const GRAINS_V = `#version 300 es
precision highp float;precision highp sampler3D;layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform float uK,uPx;uniform vec3 uCam;uniform mat3 uM;uniform vec2 uF;uniform sampler3D tA,tB;out float i;
void main(){vec3 d=fract(b.xyz-a.xyz+.5)-.5;vec3 r=fract(a.xyz+d*uK-uCam+.5)-.5;vec3 q=transpose(uM)*r;float l=length(r);float z=-q.z;gl_Position=vec4(q.xy/uF,0.,z);if(z<.0015){gl_Position=vec4(9.,9.,0.,1.);}float s=uPx*.0007/max(z,.01);gl_PointSize=clamp(s,1.,5.);i=min(1.,s*s)*exp(-l*4.2)*smoothstep(.0,.02,l);{vec3 w=a.xyz+d*uK;float h=exp2(mix(textureLod(tA,w,0.).r,textureLod(tB,w,0.).r,uK))-1.;i*=smoothstep(1.5,14.,h);}gl_Position.z=0.;}`;
export const GRAINS_F = `#version 300 es
precision highp float;in float i;uniform vec3 uCol;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;o=vec4(uCol*i*exp(-dot(p,p)*2.),0.);}`;
export const ASTRES_V = `#version 300 es
precision highp float;uniform vec4 uA[24];uniform vec4 uAc[24];uniform mat3 uM;uniform vec2 uF;uniform float uPx;out vec3 c;out float s;
void main(){vec4 a=uA[gl_VertexID];vec3 q=transpose(uM)*a.xyz;float z=-q.z,d=length(a.xyz);gl_Position=vec4(q.xy/uF,0.,z);if(z<=0.||a.w<=0.)gl_Position=vec4(9.,9.,0.,1.);float f=a.w/(d*d);s=clamp(sqrt(f)*26.,5.,190.)*uPx/900.;gl_PointSize=s*2.;c=uAc[gl_VertexID].rgb*min(f*.55,900.)*uAc[gl_VertexID].w;}`;
export const ASTRES_F = `#version 300 es
precision highp float;in vec3 c;in float s;out vec4 o;void main(){vec2 p=(gl_PointCoord*2.-1.);float r=length(p)*s;float e=exp(-r*r*.55)+.055/(1.+r*r*.10)*smoothstep(1.,.3,length(p));float a=0.;for(int i=0;i<3;i++){float t=float(i)*1.0472+.5236;vec2 d=vec2(cos(t),sin(t));float w=abs(dot(p,vec2(-d.y,d.x)))*s,l=abs(dot(p,d));a+=exp(-w*w*1.6)*exp(-l*5.5)*(1.-l);}o=vec4(c*(e+a*.055),0.);}`;
export const LUEUR = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D tC;uniform vec2 px;bool fou(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}vec3 sain(vec3 c){return vec3(fou(c.r)?0.:clamp(c.r,0.,6e3),fou(c.g)?0.:clamp(c.g,0.,6e3),fou(c.b)?0.:clamp(c.b,0.,6e3));}void main(){vec3 s=vec3(0.);for(int i=0;i<4;i++)s+=min(sain(texture(tC,v+vec2(i%2==0?-1.:1.,i<2?-1.:1.)*px).rgb),vec3(3e3));o=vec4(s*.25,1.);}`;
export const MONTE = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D tC,tB;uniform vec2 px;void main(){vec3 s=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(tC,v+vec2(i,j)*px).rgb*float((2-abs(i))*(2-abs(j)));o=vec4(s/16.*.9+texture(tB,v).rgb,1.);}`;
export const OEIL = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D tC,tE;uniform float uV,uCle,uMin,uMax;bool fou(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}vec3 sain(vec3 c){return vec3(fou(c.r)?0.:clamp(c.r,0.,6e3),fou(c.g)?0.:clamp(c.g,0.,6e3),fou(c.b)?0.:clamp(c.b,0.,6e3));}void main(){float s=0.,w=0.;for(int i=0;i<8;i++)for(int j=0;j<6;j++){vec2 u=(vec2(i,j)+.5)/vec2(8.,6.);float k=1.-.6*length(u-.5);vec3 c=sain(texture(tC,u).rgb);s+=log(dot(c,vec3(.25,.6,.15))+1e-6)*k;w+=k;}float e=clamp(uCle/exp(s/w),uMin,uMax),a=texelFetch(tE,ivec2(0),0).r;if(fou(a)||a<1e-7||a>1e6)a=e;o=vec4(exp(mix(log(a),log(e),uV)),0.,0.,1.);}`;
export const FINAL = `#version 300 es
precision highp float;precision highp sampler3D;in vec2 v;out vec4 o;uniform sampler2D tV,tG,tB,tE;uniform float uT,uBlanc,uLu,uNoir,uMasq;uniform vec2 R;
uniform vec4 uE;uniform vec3 uEt;uniform mat3 uM;uniform vec2 uF;uniform sampler3D tN;uniform float uH;
bool fou(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}vec3 sain(vec3 c){return vec3(fou(c.r)?0.:clamp(c.r,0.,6e3),fou(c.g)?0.:clamp(c.g,0.,6e3),fou(c.b)?0.:clamp(c.b,0.,6e3));}float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 aces(vec3 x){x*=mat3(.59719,.35458,.04823,.07600,.90834,.01566,.02840,.13383,.83777);x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(x*mat3(1.60475,-.53108,-.07367,-.10208,1.10813,-.00605,-.00327,-.07276,1.07602),0.,1.);}
void main(){vec4 k=texture(tV,v);vec3 c=sain(k.rgb)+sain(texture(tG,v).rgb)*mix(.25*(1.-uMasq),1.,k.a);
 if(uE.w>0.){vec3 rd=normalize(uM*vec3((v*2.-1.)*uF,-1.));float b=dot(uE.xyz,rd),q=b*b-dot(uE.xyz,uE.xyz)+uE.w*uE.w;float im=sqrt(max(0.,dot(uE.xyz,uE.xyz)-b*b))/uE.w;if(b>0.){if(q>0.){vec3 n=normalize(rd*(b-sqrt(q))-uE.xyz);float mu=dot(n,-rd);float a=uH*.02;vec3 m=vec3(n.x*cos(a)+n.z*sin(a),n.y,n.z*cos(a)-n.x*sin(a));float g=textureLod(tN,m*1.3+uH*.004,0.).g*.45+textureLod(tN,m*3.7-uH*.006,0.).g*.35+textureLod(tN,m*9.+uH*.01,0.).r*.2;c=uEt*(.35+.65*pow(mu,.55))*(.45+1.1*pow(g,1.6))*42.;}else{float t=atan(dot(rd,uM[1]),dot(rd,uM[0]));float f=textureLod(tN,vec3(cos(t),sin(t),uH*.012+im*.07)*.9,0.).g;c+=uEt*(exp(-(im-1.)*7.)*(.5+1.6*f*f)*9.+.8/(im*im*im));}}}
 c=mix(sain(c),sain(texture(tB,v).rgb),uLu);float e=texelFetch(tE,ivec2(0),0).r;if(fou(e)||e<=0.)e=1.;c*=e;vec2 q=v-.5;c*=1.-dot(q,q)*.55;{float g=dot(c,vec3(.3,.6,.1));c=max(vec3(0.),mix(vec3(g),c,1.14));}c=aces(c*1.15);c=pow(c,vec3(1./2.2));c=mix(c,vec3(1.),uBlanc*uBlanc*(3.-2.*uBlanc));float l=dot(c,vec3(.3,.6,.1));c+=(h(gl_FragCoord.xy+fract(uT*7.3)*311.)-.5)*(.012+.022*(1.-l)*smoothstep(.0,.08,l));o=vec4(c*(1.-uNoir),1.);}`;

// le ciel vu d'un monde : des milliers d'étoiles fixes, serrées le long du disque de la galaxie
export const VOUTE_V = `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform mat3 uM;uniform vec2 uF;uniform float uPx,uE;out vec3 c;out float s;void main(){vec3 q=transpose(uM)*a.xyz;float z=-q.z;gl_Position=vec4(q.xy/uF,0.,z);if(z<=0.)gl_Position=vec4(9.,9.,0.,1.);s=a.w>20.?1.:clamp(a.w*uPx/900.,.8,3.2);gl_PointSize=a.w>20.?min(a.w*uPx/900.,500.):s*2.4;c=b.rgb*b.a*uE;}`;
export const VOUTE_F = `#version 300 es
precision highp float;in vec3 c;in float s;out vec4 o;void main(){vec2 p=(gl_PointCoord*2.-1.)*s*1.2;o=vec4(c*exp(-dot(p,p)*1.5)*smoothstep(1.44*s*s,.5*s*s,dot(p,p)),0.);}`;

export const FOND2 = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D tC,tB;uniform float uW,uE;void main(){vec4 a=texture(tC,v);vec3 b=texture(tB,v).rgb*uE;o=vec4(mix(a.rgb,b,uW),a.a*(1.-uW));}`;
