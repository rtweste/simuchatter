// Nuanceurs des mondes. Longueurs en km, repère lié à la planète. Bruit : texture 3D 64^3 (16 mailles), valeur + pente.
export const QUAD = `#version 300 es
out vec2 v;void main(){v=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(v*2.-1.,0.,1.);}`;
const T = `#version 300 es
precision highp float;precision highp sampler3D;precision highp samplerCube;in vec2 v;
#define PI 3.14159265
float ma(float a,float b,float x){return smoothstep(a,b,x);}
uniform sampler3D tN;vec4 N(vec3 p){return textureLod(tN,p*.0625,0.);}
float hs(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
`;
const FACE = `uniform int uFace;vec3 dirF(vec2 q){vec2 a=q*2.-1.;vec3 d=uFace==0?vec3(1.,-a.y,-a.x):uFace==1?vec3(-1.,-a.y,a.x):uFace==2?vec3(a.x,1.,a.y):uFace==3?vec3(a.x,-1.,-a.y):uFace==4?vec3(a.x,-a.y,1.):vec3(-a.x,-a.y,-1.);return normalize(d);}
`;
// ---- le relief : le monde calculé (mailles de 150 km) prolongé par des lois de forme, jusqu'aux petites échelles
const RELIEF = `
uniform samplerCube tA0,tA1,tB0,tB1;uniform float uMel,uR,uG,uGraine,uCrat,uMer,uFluide,uVolc,uEau;
vec4 chA(vec3 d){return mix(textureLod(tA0,d,0.),textureLod(tA1,d,0.),uMel);}
float chB(vec3 d){return mix(textureLod(tB0,d,0.).r,textureLod(tB1,d,0.).r,uMel);}
// lecture adoucie (les mailles ne se voient plus), bords brisés par le bruit
vec4 champ(vec3 d,out float lave){vec3 w=vec3(0.);float a=.020;vec3 p=d*3.3+uGraine;for(int i=0;i<4;i++){vec4 n=N(p);w+=n.yzw*a*.35+a*n.zwy*.35;a*=.55;p=p*2.03+7.7;}d=normalize(d+w);
 vec3 u=normalize(abs(d.y)<.9?cross(d,vec3(0.,1.,0.)):cross(d,vec3(1.,0.,0.))),t=cross(d,u);const float e=.0125;vec4 s=chA(d)*.28;lave=chB(d);for(int i=0;i<6;i++){float g=float(i)*1.0472;s+=chA(d+(u*cos(g)+t*sin(g))*e*1.5)*.12;}return s;}
// un cratère : fond plat, bord relevé, éjectas
float bol(float r){float b=r<1.?-1.+r*r*.75+.25*smoothstep(.0,.25,.22-r):0.;return max(b,-.72)*step(r,1.)+.34*exp(-pow((r-1.02)/.16,2.))+.10*exp(-max(0.,r-1.)*2.4)*step(1.,r);}
float crateres(vec3 p,float l,float dens,float k){vec3 q=p/l+k*17.31,i=floor(q-.5);float h=0.;for(int j=0;j<8;j++){vec3 c=i+vec3(j&1,j>>1&1,j>>2);float a=hs(c+k);if(a>dens)continue;vec3 o=c+.5+(vec3(hs(c+3.1),hs(c+7.7),hs(c+11.3))-.5)*.5;float r=.13+.34*pow(hs(c+19.),2.);h+=bol(length(q-o)/r)*r;}return h*l;}
// d : direction ; lmin : plus petite longueur d'onde utile (km)
vec4 relief(vec3 d,float lmin,out vec4 A,out float lave){A=champ(d,lave);vec3 P=d*uR;float h=A.x;float hz=abs(h);
 float sec=1.-uMer,mont=ma(.9,3.6,h)*(1.-.5*sec)+sec*ma(1.5,5.,hz)*.5;float n0=N(P/2600.+uGraine*1.7).x;float rug=clamp(.085+.95*mont+.22*ma(-.1,.4,n0)+.10*sec,0.,1.2)*mix(1.,.55,step(h,-.6)*uMer);
 float fl=1.-max(uFluide,ma(.3,.8,lave)*.85);float s=0.,l=1900.;vec3 g=vec3(0.);float am=.30;
 for(int i=0;i<19;i++){if(l<lmin)break;vec4 n=N(P/l+float(i)*3.17+uGraine);float amp=i<4?.42*(.55+.5*rug)*exp2(-float(i)*.35):min(1.9,.155*pow(l,.82))*rug;amp*=mix(1.,smoothstep(lmin,lmin*2.2,l),step(l,lmin*2.2));vec3 gn=n.yzw/l;g+=gn*amp*.9;float er=1./(1.+dot(g,g)*22.);float ri=(1.-abs(n.x)*2.6);float m=clamp(mont*1.3,0.,1.)*step(3.5,float(i));s+=amp*mix(n.x*1.5,ri*1.45-.42,m*.85)*mix(1.,er,.85);l*=.5;am*=1.02;}
 h+=s*fl*pow(uG,-.5);
 if(uCrat>.01&&lmin<900.){float c=0.,L=2100.;for(int i=0;i<7;i++){if(L*.3<lmin)break;c+=crateres(P,L,uCrat*(i<2?.40:.62),float(i)+uGraine)*(i<2?.012:.030)*pow(L/300.,-.32);L*=.47;}h+=c*fl*2.2*clamp(uCrat*1.6,0.,1.)*mix(1.,.15,uMer*step(h,0.));}
 // plages et plateaux : la mer rabote ce qu'elle touche
 if(uMer>.5){float z=h;h=z>0.?z*mix(.35,1.,ma(0.,.35,z)):z*mix(.5,1.,ma(0.,-.6,z));}
 return vec4(h,rug*fl,s,n0);}
`;
export const CUIT = T + FACE + RELIEF + `
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;
uniform float uPas,uRouille,uSoufre,uFer,uGivre,uTm;uniform vec4 uVie;
void main(){vec3 d=dirF(v);vec4 A,B;float lave,l2;float lm=uR*1.5708*uPas*2.2;vec4 r=relief(d,lm,A,lave);
 vec3 u=normalize(abs(d.y)<.9?cross(vec3(0.,1.,0.),d):cross(vec3(1.,0.,0.),d)),t=cross(d,u);float e=1.5708*uPas;float hu=relief(normalize(d+u*e),lm,B,l2).x,ht=relief(normalize(d+t*e),lm,B,l2).x;float a=r.x,b=hu,c=ht;if(uMer>.5&&a<0.){}vec3 g=(u*(b-a)+t*(c-a))/(e*uR);
 float h=r.x,T=A.y*100.-max(0.,h-max(A.x,0.))*6.,pl=A.z,gl=A.w;float pe=length(g);vec3 P=d*uR;
 float n1=N(P/430.+uGraine).x+.5*N(P/170.+3.).x,n2=N(P/900.+9.+uGraine).x+.5*N(P/260.+4.).x+.35*N(P/90.).x,n3=N(P/60.+1.).x+.6*N(P/28.+2.).x;
 // la roche : basalte sombre, croûte claire, oxydes de fer, sable, argiles
 float haut=ma(-1.,2.5,h);vec3 bas=vec3(.085,.080,.078)*(1.+.45*n1),cla=vec3(.33,.275,.215)*(1.+.35*n1);vec3 ro=mix(bas,cla,clamp(haut*.55+n2*.95,0.,1.));
 float sec=1.-ma(.05,.38,pl);vec3 sab=mix(vec3(.56,.41,.255),vec3(.46,.285,.165),clamp(.5+n2,0.,1.))*(.9+.25*n3);float air=ma(.004,.3,uTm);ro=mix(ro,sab,sec*air*ma(.55,.05,r.y)*ma(.9,.1,pe*9.)*clamp(.75+n1,0.,1.)*uMer);
 ro=mix(ro,mix(vec3(.17,.145,.115),vec3(.27,.20,.14),clamp(.5+n1,0.,1.)),(1.-sec)*.65*uMer);
 vec3 rou=mix(vec3(.60,.275,.120),vec3(.24,.115,.070),clamp(.5+n2*1.3,0.,1.))*(1.+.2*n3);ro=mix(ro,rou,uRouille*mix(.92,.26,uMer)*clamp(.8+n1*.8,0.,1.));
 ro=mix(ro,vec3(.40,.31,.16)*(1.+.3*n2),uSoufre*.35);
 if(uVie.w>0.){float k=ma(.05,.30,pl+n1*.08)*ma(262.,278.,T)*ma(325.,308.,T)*uVie.w;ro=mix(ro,uVie.rgb*(.8+.5*n1),clamp(k*(1.1-pe*2.),0.,.95));}
 ro*=.80+.34*clamp(.5+r.z*.9,0.,1.)-.25*ma(.02,.12,pe)+n3*.10;
 float nei=clamp(gl*1.35-.12+n1*.28+(h>0.?ma(2.,5.,h)*step(T,272.)*.6*pl*2.:0.),0.,1.);nei=ma(.30,.62,nei)*ma(278.,266.,T);nei=max(nei,uGivre*ma(.35,.65,gl+n1*.12));
 if(h>0.)nei*=ma(.34,.16,pe*(1.-gl*.5));
 vec3 gc=mix(vec3(.80,.86,.93),vec3(.62,.75,.86),clamp(.45+n2,0.,1.)*step(h,0.)*uMer);
 if(h<=0.&&uMer>.5&&nei>.01){float cr=0.,l=620.;for(int i=0;i<4;i++){vec4 k=N(P/l+N(P/l*2.3).yzw*.10+float(i)*4.);cr=max(cr,(1.-smoothstep(0.,.030+.012*float(i),abs(k.x)))*(1.-float(i)*.2));l*=.52;}gc=mix(gc,vec3(.23,.40,.52),cr*.62);gc*=.93+.12*n3;}o0=vec4(sqrt(clamp(mix(ro,gc,nei),0.,1.)),nei);o1=vec4(h,g);o2=vec4(max(lave,0.),clamp(r.y*.8,0.,1.),pl,clamp((T-150.)/250.,0.,1.));}`;
// carte locale autour du point survolé (trois tailles emboîtées)
export const LOCAL = T + RELIEF + `out vec4 o;uniform vec3 uA,uX,uY;uniform vec2 uC;uniform float uD,uPas;
void main(){vec2 q=uC+(v*2.-1.)*uD;vec3 d=normalize(uA+(uX*q.x+uY*q.y)/uR);vec4 A;float la;vec4 r=relief(d,uD*2.*uPas*2.2,A,la);o=vec4(r.x,r.y,la,A.w);}`;
// ---- les nuages : là où l'air monte ; dépressions qui s'enroulent, fronts, voiles d'altitude
export const NUAGES = T + FACE + `
uniform samplerCube tA0;uniform float uT,uCouv,uSync,uVoile,uR,uGraine,uGrain;uniform vec4 uCy[14];uniform float uCr[14];out vec4 o;
float fb(vec3 p,int n){float s=0.,a=.5;for(int i=0;i<n;i++){s+=a*N(p).x;p=p*2.07+vec3(3.1,1.7,5.3);a*=.56;}return s*1.7;}
vec2 dens(vec3 d,float ph,float id){float y=d.y,w=(-.0011+.0032*pow(abs(y),1.5)*(1.-y*y)*3.)*ph*60.;vec3 q=vec3(d.x*cos(w)-d.z*sin(w),y,d.x*sin(w)+d.z*cos(w));float cy=0.,oe=1.;
 for(int i=0;i<14;i++){vec3 c=uCy[i].xyz;float R=uCr[i],k=dot(d,c);if(k<.72)continue;float r=length(d-c)/R;float a=uCy[i].w*2.9*exp(-r*.95)*smoothstep(4.,1.5,r);float ca=cos(a),sa=sin(a);q=q*ca+cross(c,q)*sa+c*dot(c,q)*(1.-ca);float an=a+atan(dot(d,cross(c,vec3(.31,.9,.2))),dot(d,cross(c,cross(c,vec3(.31,.9,.2)))));cy+=exp(-r*r*1.1)*(.42+.38*sin(an*2.+log(r+.08)*4.2*sign(uCy[i].w)));oe*=mix(1.,smoothstep(.04,.13,r),step(1.,abs(uCy[i].w)));}
 vec3 p=q*2.1+uGraine+mod(id,16.)*vec3(3.71,1.37,5.13);vec3 c1=N(p).yzw;p+=cross(q,c1)*.22;c1=N(p*2.1+4.).yzw;p+=cross(q,c1)*.10;c1=N(p*4.7+8.).yzw;p+=cross(q,c1)*.035;p.y*=1.35;
 float g=fb(p*1.15,3),f=fb(p*4.1+2.,6),gr=fb(d*19.+c1*.5,4),cel=1.-abs(N(d*31.+c1*.3).x)*2.;
 vec4 A=textureLod(tA0,d,0.);float b=.5+.5*cos(y*PI*3.*1.02);float zone=.62*b-.30*exp(-pow((abs(y)-.40)/.13,2.))+.25*exp(-y*y*130.);if(uSync>.5)zone=.9*smoothstep(-.1,.95,d.x)-.15;
 float cv=uCouv+.36*(zone-.35)+.30*(A.z-.22)+cy*.75;float x=g*.72+f*.62+(cv-.5)*1.25+gr*.30+.07*cel*ma(.1,.4,uCouv);float n=smoothstep(-.02,.95,x)*oe;n=n*(.80+.55*f+.25*gr+.12*cel);n=mix(n,clamp(.90+.11*g+.05*f,0.,1.),uGrain);
 float ci=smoothstep(.12,.75,fb(vec3(p.x*2.2,p.y*7.5,p.z*2.2)+fb(p*2.,2)*1.3,5)+.25*g+cy*.4+(uVoile-.5)*.9)*uVoile;return vec2(clamp(n,0.,1.),clamp(ci,0.,1.));}
void main(){vec3 d=dirF(v);float a=fract(uT/170.),b=fract(a+.5);vec2 x=dens(d,(a-.5)*170.,floor(uT/170.)),z=dens(d,(b-.5)*170.,floor(uT/170.+.5)+7.);float k=abs(2.*a-1.);vec2 m=mix(x,z,k);m.x=clamp((m.x-.5)*mix(1.,1.22,1.-abs(2.*k-1.))+.5,0.,1.)*step(1e-4,m.x);o=vec4(m,0.,1.);}`;
// ---- le regard
export const REGARD = T + `
layout(location=0) out vec4 oC;layout(location=1) out vec4 oP;
uniform samplerCube tS0,tS1,tS2,tC;uniform sampler2D tL0,tL1,tL2;
uniform mat3 uM;uniform vec2 uF,uJ;uniform vec3 uCam,uHaut;uniform float uAlt,uR,uT,uIm;uniform vec3 uSol,uSolC;uniform float uSolR;
uniform vec3 uBR;uniform float uAir;uniform vec2 uCq;uniform float uHR;uniform vec3 uBM,uAM;uniform float uHM,uGM;uniform float uMer,uMagma,uTs,uRel,uHmax,uLave;
uniform vec4 uNu;uniform vec3 uNuC;uniform float uNuO,uAur;uniform vec4 uLu[3];uniform vec3 uLuC[3];uniform int uNL,uQa,uQn,uQr;
uniform vec3 uA,uX,uY;uniform vec2 uC0,uC1,uC2;uniform vec3 uD;uniform vec3 uLocA,uLocB;uniform float uDetail;uniform vec3 uMerC;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 corps(float T){vec3 l=vec3(.625,.540,.450);vec3 e=1./(exp(min(vec3(60.),14388./(l*T)))-1.)/(l*l*l*l*l)*vec3(1.02,.98,.90);return pow(e/max(e.r,max(e.g,e.b)),vec3(1.25));}
vec3 feu(float T){return corps(T)*pow(46000.*exp(-24000.*(1./T-1./5772.)),.62)*.9;}
// altitude au-dessus de la sphère, sans perte de précision près du sol
float haut(float mu,float t){float r0=uR+uAlt;float q=uAlt*(2.*uR+uAlt)+2.*r0*mu*t+t*t;return q/(sqrt(max(0.,q+uR*uR))+uR);}
vec2 sph(float mu,float H){float r0=uR+uAlt,b=r0*mu,c=(uAlt-H)*(uR*2.+uAlt+H),D=b*b-c;if(D<0.)return vec2(1.,-1.);D=sqrt(D);float q=b>0.?-b-D:-b+D;float t0=q,t1=c/q;return t0<t1?vec2(t0,t1):vec2(t1,t0);}
// colonne d'air vers le soleil (Chapman, forme close de Schüler)
float chap(float X,float h,float mu){float c=sqrt(1.5708*(X+h));if(mu>=0.)return c/((c-1.)*mu+1.)*exp(-h);float x0=sqrt(max(0.,1.-mu*mu))*(X+h),c0=sqrt(1.5708*x0);return 2.*c0*exp(min(40.,X-x0))-c/((c-1.)*-mu+1.)*exp(-h);}
vec3 tauS(float h,float mu){h=max(h,0.);return uBR*uHR*chap(uR/uHR,h/uHR,mu)+(uBM+uAM)*uHM*chap(uR/uHM,h/uHM,mu);}
float jour(float h,float mu){float s=-sqrt(max(0.,1.-pow(uR/(uR+max(h,0.)),2.)));return smoothstep(s-uSolR-.004,s+uSolR+.004,mu);}
vec3 soleil(float h,float mu){return exp(-min(tauS(h,mu),vec3(60.)))*jour(h,mu);}
float ombL(vec3 p){float o=1.;for(int i=0;i<uNL;i++){vec3 q=uLu[i].xyz-p;float b=dot(q,uSol);if(b<0.)continue;float m=length(q-uSol*b);o*=smoothstep(uLu[i].w-b*uSolR,uLu[i].w+b*uSolR,m);}return o;}
// l'air entre deux distances : lumière ajoutée, lumière qui passe
void air(vec3 rd,float mu,float t0,float t1,int n,float ji,inout vec3 L,inout vec3 Tr){if(uAir<=0.||t1<=t0)return;float nu=dot(rd,uSol),pr=.0596831*(1.+nu*nu),g=uGM,pm=.0795775*(1.-g*g)/pow(1.+g*g-2.*g*nu,1.5)*.85+.15*.0795775;float H=max(uHR,uHM);
 // pas serrés là où l'air est dense
 float hb0=haut(mu,t0),hb1=haut(mu,t1);bool bas0=hb0<hb1;float pw=abs(hb0-hb1)>H*.7?2.:1.;float a=t0;
 for(int i=0;i<n;i++){float u=(float(i)+1.)/float(n),um=(float(i)+ji)/float(n);float f=pw>1.5?(bas0?u*u:1.-(1.-u)*(1.-u)):u,fm=pw>1.5?(bas0?um*um:1.-(1.-um)*(1.-um)):um;float b=mix(t0,t1,f),t=mix(t0,t1,fm),dt=b-a;a=b;float h=max(0.,haut(mu,t));vec3 p=uCam+rd*t;float ms=dot(p,uSol)/(uR+h);
  vec3 dR=uBR*exp(-h/uHR),dM=uBM*exp(-h/uHM),aM=uAM*exp(-h/uHM),ex=dR+dM+aM;vec3 ta=min(tauS(h,ms),vec3(60.));float jo=jour(h,ms);vec3 S=exp(-ta)*jo,S2=exp(-ta*.22)*.24*smoothstep(-.32,.10,ms)+exp(-ta*.05)*.03*smoothstep(-.35,.25,ms);if(uNL>0)S*=ombL(p);
  vec3 sc=(dR*pr+dM*pm)*S+(dR+dM)*S2*.0795775*3.2;if(uAur>0.&&ms<.15){float hk=h/uHR;float y=abs(p.y)/(uR+h);float an=N(p/uR*7.+vec3(0.,uT*.012,uT*.02)).x;float ov=exp(-pow((y-.925-an*.035)/.016,2.));float ri=pow(clamp(1.-abs(N(vec3(atan(p.z,p.x)*9.,uT*.03,y*9.)).x)*2.2,0.,1.),2.);sc+=ov*ri*uAur*mix(vec3(.05,1.,.42),vec3(.65,.10,.55),ma(7.,14.,hk))*ma(4.5,7.,hk)*ma(18.,9.,hk)*ma(.12,-.12,ms)*.0011/uHR/max(1.,sqrt(float(1)));}
  vec3 st=exp(-ex*dt);L+=Tr*uSolC*sc*(1.-st)/max(ex,vec3(1e-9));Tr*=st;}}
vec3 cielE(float ms,float h){vec3 ta=min(tauS(h,ms),vec3(60.));vec3 od=(uBR*uHR+uBM*uHM)*exp(-h/max(uHR,1e-3));return uSolC*(exp(-ta*.22)*.5+.06*exp(-ta*.05))*(1.-exp(-od*1.8))*smoothstep(-.30,.25,ms);}
// carte locale : l'altitude du sol sous un point
float gTx=1.;vec4 loc(vec3 q3){float k=uR/dot(uCam+q3,uA);vec2 q=(uCq+vec2(dot(q3,uX),dot(q3,uY)))*k;vec2 a=(q-uC0)/uD.x,b=(q-uC1)/uD.y,c=(q-uC2)/uD.z;float ma0=max(abs(a.x),abs(a.y)),mb=max(abs(b.x),abs(b.y));gTx=mix(mix(uD.x,uD.y,smoothstep(.75,1.,ma0)),uD.z,smoothstep(.75,1.,mb))/256.;vec4 r;if(ma0<.96){r=textureLod(tL0,a*.5+.5,0.);if(ma0>.8)r=mix(r,textureLod(tL1,b*.5+.5,0.),(ma0-.8)*6.25);}else if(mb<.96){r=textureLod(tL1,b*.5+.5,0.);if(mb>.8)r=mix(r,textureLod(tL2,c*.5+.5,0.),(mb-.8)*6.25);}else r=textureLod(tL2,c*.5+.5,0.);return r;}
float fin(vec3 q,float t,float rug,int n){float s=0.,l=.36;vec3 g=vec3(0.);for(int i=0;i<n;i++){if(l<t*.0022)break;vec3 u=l>.1?q+uLocA:q+uLocB;vec4 k=N(u/l);g+=k.yzw*.16;s+=k.x*l*.13/(1.+dot(g,g)*3.)*smoothstep(t*.0022,t*.0050,l);l*=.5;}return s*(.25+rug*1.1);}
float solH(vec3 q,float t,int n){vec4 r=loc(q);float h=r.x;if(n>0&&uDetail>0.&&t<90.)h+=fin(q,t,r.y,n)*uDetail;return h*uRel;}
// ---- nuages : une nappe dont l'épaisseur suit la carte, ombrée par elle-même
float forme(float x,float z){return smoothstep(0.,.30,x-abs(z-.12)*.92)*step(z,1.)*smoothstep(-.02,.06,z)*uNu.z;}
float nC(vec3 p,float h,float lod){return forme(textureLod(tC,p,lod).r,(h-uNu.x)/(uNu.y-uNu.x));}
float nD(vec3 p,float h,float lod,float t){float x=textureLod(tC,p,lod).r;if(x<.004)return 0.;float z=(h-uNu.x)/(uNu.y-uNu.x);if(t<2600.&&uRel>0.){vec3 q=p-uCam+uLocA;float f=N(q/46.+vec3(uT*.002,0.,0.)).x*.50+N(q/16.+vec3(uT*.004,0.,0.)).x*.45;if(t<800.)f+=N(q/6.4+vec3(0.,z*.4,uT*.006)).x*.34*smoothstep(800.,200.,t);if(t<240.)f+=N(q/2.1).x*.22*smoothstep(240.,60.,t);x=clamp(x+f*smoothstep(2600.,700.,t)*uRel*.62*smoothstep(0.,.25,x)*(1.2-x*.5),0.,1.);}return forme(x,z);}
void nuages(vec3 rd,float mu,float t0,float t1,float ji,out vec4 o,out float tm){o=vec4(0.,0.,0.,1.);tm=t1;if(uNu.z<=0.||t1<=t0)return;float s=0.,w=0.;vec3 L=vec3(0.);float Tr=1.;float dt=(t1-t0)/float(uQn);float ep=uNu.y-uNu.x;float nu=dot(rd,uSol);float ph=mix(.0795775*(1.-.36)/pow(1.36-1.2*nu,1.5),.0795775,.35)*4.*PI;
 for(int i=0;i<uQn;i++){float t=t0+(float(i)+ji)*dt,h=haut(mu,t);vec3 p=uCam+rd*t;vec3 up=normalize(p);float lod=clamp(log2(max(1e-6,t*2.*uF.y/450.*512./(uR*1.57)))-.3,0.,6.);float d=nD(p,h,lod,t);if(d<=.001)continue;
  float ms=dot(up,uSol);float z=(h-uNu.x)/ep;vec3 ts=uSol-up*ms;float px=t*2.*uF.y/450.;vec3 dl=ts/max(.05,length(ts))*max(ep*.34*min(3.,sqrt(max(0.,1.-ms*ms))/max(.2,ms+.1)),min(px*1.6,uR*.012));float ta=nC(p+dl,h+ep*.13,lod+.3)*.6+nC(p+dl*2.6,h+ep*.32,lod+.8)*.8;ta*=ep*.75;
  vec3 su=soleil(h,ms)*ombL(p);float mult=exp(-ta)*.70+exp(-ta*.28)*.42+exp(-ta*.06)*.11;float pou=1.-.45*exp(-d/uNu.z*3.);vec3 c=uSolC*su*mult*pou*mix(1.,ph,.30)*.235*uNuC+cielE(ms,h)*.36*uNuC*(.55+.45*z);
  if(uLave>0.)c+=feu(max(900.,min(uTs,1900.)))*uLave*.10*(1.-z*.6)*exp(-d*.1);
  float st=exp(-d*dt);L+=Tr*c*(1.-st);float a=Tr*(1.-st);s+=a*t;w+=a;Tr*=st;if(Tr<.02)break;}
 // voile haut
 if(uNu.w>0.&&uAlt>uNu.y){vec3 p=uCam+rd*t0;float ci=textureLod(tC,p,0.).g*uNu.w;float ms=dot(normalize(p),uSol);float a=ci*.55*min(1.6,1./max(.3,abs(dot(rd,normalize(p)))));a=min(a,.8);vec3 c=(uSolC*soleil(uNu.y,ms)*.24+cielE(ms,uNu.y)*.2)*uNuC;L=c*a+L*(1.-a);Tr*=1.-a;s+=a*t0;w+=a;}
 o=vec4(L,Tr);if(w>1e-4)tm=s/w;}
// ---- la roche en fusion : des plaques sombres qui se déchirent
vec3 lave(vec3 p,vec3 n,float f,float t,out float alb,float gl){float an=uT*.004;vec3 q=p/uR*3.2;vec3 w=N(q+an).yzw;q+=w*.16;vec3 w2=N(q*2.7-an*1.7).yzw;q+=w2*.05;float px=t*2.*uF.y/450./uR;
 float s=0.,k=1.,a=1.,ch=0.;for(int i=0;i<6;i++){float vis=smoothstep(.55,.12,px*3.2*k);if(vis<=0.)break;vec4 m=N(q*k+float(i)*2.3+an*(1.+float(i)*.3));float c=1.-smoothstep(0.,.10+.03*float(i),abs(m.x));s=max(s,c*a*vis);ch+=N(q*k*.61+9.).x*a*.6*vis;k*=2.15;a*=.80;}if(uRel>0.){float l=70.;vec3 qq=p-uCam+uLocA;qq+=N(qq/90.).yzw*9.+N(qq/14.).yzw*1.3;for(int i=0;i<6;i++){float pk=t*2.*uF.y/450.;float vis=smoothstep(pk*1.5,pk*5.,l*.12);if(vis<=0.)break;vec4 m=N(qq/l+float(i)*2.3+an*3.);s=max(s,(1.-smoothstep(0.,.07+.02*float(i),abs(m.x)))*vis*(1.-float(i)*.09));ch+=N(qq/l*.61+9.).x*.35*vis;l*=.34;}}
 float T=mix(uTs,1500.,step(uTs,900.)*.0);float ou=clamp(ma(1200.,2300.,T)*1.05+ch*.8,0.,1.);float cr=clamp(s*(.75+.5*ch)+pow(ou,2.2),0.,1.);cr=max(cr,ma(1900.,2500.,T));float Tl=mix(max(700.,min(T,1150.)*.80),clamp(T+260.,1280.,2500.),cr*(.72+.28*cr));alb=mix(.05,.02,cr);return feu(Tl)*f;}
float D_(float nh,float a){float a2=a*a,d=nh*nh*(a2-1.)+1.;return a2/(PI*d*d);}
vec3 cielV(vec3 p,float h,vec3 r,float ms){float m=max(.02,dot(r,normalize(p)));vec3 od=(uBR*uHR+uBM*uHM)*min(14.,1./(m+.05));return cielE(ms,h)*.32*(1.-exp(-od*1.6))/max(vec3(.02),1.-exp(-(uBR*uHR+uBM*uHM)*1.8))+vec3(.0003);}
vec3 eau(vec3 p,vec3 n,vec3 rd,float prof,float t,float ms,vec3 su,float ombre){vec3 q=p-uCam;float px=t*2.*uF.y/450.;vec3 g=vec3(0.);float va=0.;float l=.30;vec3 dr=normalize(cross(n,vec3(.3,.8,.5)));for(int i=0;i<7;i++){float a=.055;float k=smoothstep(px*1.2,px*4.,l);if(uDetail>0.&&k>0.){vec3 u=(l>.06?uLocA:uLocB);vec4 m=N((q+u)/l+dr*uT*(.05+.09*float(i))+float(i)*1.3);g+=m.yzw*a*k;}va+=a*a*(1.-k)*.55;l*=.42;}
 vec3 m=normalize(n-(g-n*dot(g,n)));vec3 V=-rd,H=normalize(V+uSol);float nv=max(.02,dot(m,V)),nl=max(0.,dot(m,uSol));float al=sqrt(.0022+va*1.35);float F=.02+.98*pow(1.-max(0.,dot(V,H)),5.),Fv=.02+.98*pow(1.-nv,5.)/(1.+va*26.);float sp=D_(max(0.,dot(m,H)),al)*F/(4.*max(.08,nv))*smoothstep(0.,.05,nl);sp=min(sp,60.);
 vec3 r=reflect(rd,m);vec3 dv=uMerC*(1.+1.8*exp(-prof*3.5));float ec=exp(-prof*9.);dv=mix(dv,vec3(.10,.30,.30),ec*.55);vec3 E=uSolC*su*max(0.,dot(n,uSol))*ombre+cielE(ms,0.)*.8;return dv*E/PI*(1.-Fv)+cielV(p,0.,r,ms)*Fv+uSolC*su*sp*ombre;}
void main(){vec2 u=(v*2.-1.+uJ)*uF;vec3 rd=normalize(uM*vec3(u,-1.));float mu=dot(rd,uHaut),ji=fract(ign(gl_FragCoord.xy)+uIm*.61803);vec3 L=vec3(0.),Tr=vec3(1.);float dist=1e6;
 float Ha=uAir>0.?max(max(uHR,uHM)*(uAur>0.?16.:9.),uNu.y*1.02):0.;vec2 sA=sph(mu,Ha),sS=sph(mu,0.);bool sol=sS.y>sS.x&&sS.y>0.&&sS.x>0.;float tS=sol?sS.x:1e9;float hS=0.;vec3 C=vec3(0.);bool touche=sol;
 // relief en vrai quand on descend
 if(uRel>0.){vec2 sH=sph(mu,uHmax),sB=sph(mu,uMer>.5?0.:-11.);float a=uAlt>uHmax?(sH.x>0.&&sH.y>sH.x?sH.x:1e9):0.;float fin_=uAlt>uHmax?min(sH.y,sB.x>0.&&sB.y>sB.x?sB.x+1.:sH.y):(sB.x>0.&&sB.y>sB.x?min(sH.y,sB.x+1.):sH.y);fin_=min(fin_,2600.);if(uMer>.5&&sol)fin_=min(fin_,sS.x);if(a<1e8){touche=false;tS=1e9;float t=max(a,.0008),pt=t,pd=1.;t+=ji*.002*t;for(int i=0;i<uQr;i++){float h=haut(mu,t);float g=solH(rd*t,t,t<1.2?1:0);float d=h-g;if(d<max(.00025,t*.00035)&&(uMer<.5||g>0.)){float k=clamp(pd/(pd-d+1e-6),0.,1.);tS=mix(pt,t,d<0.?k:1.);touche=true;break;}pt=t;pd=d;t+=max(d*(uAlt<8.?.6:.75),t*(.0035+.010*smoothstep(4.,60.,t)));if(t>fin_)break;}
   if(!touche&&t<fin_&&pd<t*.3){tS=t;touche=true;}if(!touche&&uMer>.5&&sol){tS=sS.x;touche=true;}if(!touche&&uMer<.5&&sB.y>sB.x&&sB.x>0.){tS=min(t,sB.x);touche=true;}}else touche=sol;}
 // les lunes
 float tM=1e9;int im=-1;for(int i=0;i<uNL;i++){vec3 q=uLu[i].xyz-uCam;float b=dot(q,rd),m2=dot(q,q)-b*b;if(b>0.&&m2<uLu[i].w*uLu[i].w&&b<tS){float t=b-sqrt(uLu[i].w*uLu[i].w-m2);if(t<tM&&t<tS){tM=t;im=i;}}}
 vec3 fond=vec3(0.);float opa=0.;
 if(im>=0){vec3 p=uCam+rd*tM,n=(p-uLu[im].xyz)/uLu[im].w;vec3 q=n*2.2+float(im)*5.;vec3 g=vec3(0.);float a=.30,al=0.;for(int i=0;i<6;i++){vec4 k=N(q);float cr=smoothstep(.02,.22,abs(k.x));g+=k.yzw*a*cr;al+=k.x*a;q=q*2.1+3.;a*=.72;}vec3 m=normalize(n-(g-n*dot(g,n))*.34);float ma_=smoothstep(-.25,.35,N(n*1.3+float(im)*3.).x*1.5+.4*al);float oP=1.;{float b=dot(-p,uSol);if(b>0.)oP=smoothstep(uR-b*uSolR,uR+b*uSolR,length(p+uSol*b));}float nl=max(0.,dot(m,uSol))*smoothstep(-.02,.12,dot(n,uSol));vec3 ec=vec3(.0005);C=uLuC[im]*mix(.45,1.1,ma_)*(1.+al*.5)*(uSolC*(vec3(1.)*oP+vec3(.02,.004,.001)*(1.-oP))*nl/PI+ec);opa=1.;tS=tM;touche=false;}
 float tFin=touche||im>=0?tS:1e9;
 if(touche){vec3 q=rd*tS,p=uCam+q;vec3 n=normalize(p);float ms=dot(n,uSol);float h0=0.;vec4 s0,s1,s2;float lod=max(0.,log2(max(1e-6,tS/max(.12,-mu)*2.*uF.y/450.*512./(uR*1.57)))-.6);if(uRel>0.)lod=max(0.,lod-1.);
  s0=textureLod(tS0,n,lod);s1=textureLod(tS1,n,lod);s2=textureLod(tS2,n,lod);vec3 al=s0.rgb*s0.rgb;float gl=s0.a,H=s1.x,rug=s2.y;vec3 N0=normalize(n-s1.yzw*1.);
  vec3 gd=vec3(0.);if(uRel<1.){float px=tS*2.*uF.y/450.;float l=60.;vec3 P=n*uR;for(int i=0;i<3;i++){float k=smoothstep(px*1.5,px*5.,l);if(k<=0.)break;vec4 m=N(P/l+float(i)*3.);gd+=m.yzw*k*.05*(.3+rug);l*=.47;}N0=normalize(N0-(gd-n*dot(gd,n))*(1.-uRel));}
  if(uRel>0.){float e=max(.0006,tS*.0014);vec3 a=normalize(cross(n,vec3(.31,.2,.93))),b=cross(n,a);vec3 b0=n*(max(uMer>.5?0.:-99.,haut(mu,tS))-haut(mu,tS));float z=solH(q,tS,6),zx=solH(q+a*e,tS,6),zy=solH(q+b*e,tS,6);H=z;vec3 g=(a*(zx-z)+b*(zy-z))/e;{loc(q);float px=tS*2.*uF.y/450.,l=gTx*5.,rr=.10+.9*rug;for(int i=0;i<5;i++){float k=smoothstep(px*1.5,px*5.,l)*(uDetail>0.&&tS<90.?smoothstep(.2,.7,l):1.);if(k<=0.)break;vec4 m=N((q+uLocA)/l+float(i)*3.7);vec3 gm=(m.yzw-n*dot(m.yzw,n))*k*min(.20,.155*pow(l,-.18))*rr*(i<1?.5:1.);g+=gm*sign(m.x+.15);al*=1.+m.x*.30*k;l*=.5;}}vec3 N1=normalize(n-g);N0=normalize(mix(N0,N1,smoothstep(0.,.6,uRel)));vec4 lo=loc(q);rug=lo.y;{float px=tS*2.*uF.y/450.,l=34.,s=0.,a=.5;for(int i=0;i<5;i++){float k=smoothstep(px*1.2,px*4.,l);if(k<=0.)break;s+=N((q+uLocA)/l+float(i)*2.7).x*a*k;l*=.41;a*=.86;}al*=clamp(1.+s*1.5,.35,1.9);}
   // au sol : la pente découvre la roche, les replats gardent sable et neige
   if(uDetail>0.){float pe=1.-dot(N1,n);vec3 ql=q+uLocB;float g1=N(ql/.11).x+.6*N(ql/.031).x*smoothstep(12.,3.,tS)+.5*N(ql/.007).x*smoothstep(3.,.5,tS),g2=N((q+uLocA)/2.3).x;float st=N(vec3(z*13.+g2*1.2,g2*2.,g1)).x;vec3 roc=al*mix(vec3(.62,.58,.56),vec3(.95,.90,.84),clamp(.5+st*1.4,0.,1.));roc=mix(roc,vec3(dot(roc,vec3(.33))),.25);vec3 mou=al*(1.+.22*g2);float k=smoothstep(.03,.16,pe+g1*.025);if(gl>0.){float ne=gl*smoothstep(.30,.14,pe+g1*.04);roc=mix(vec3(.15,.14,.135)*(1.+.5*st),vec3(.80,.86,.93),ne);mou=mix(mou,vec3(.80,.86,.93),ne);}al=mix(mou,roc,k*uDetail)*(1.+.28*g1*uDetail);if(uMer>.5)al*=mix(.55,1.,smoothstep(.0,.012,z));}}
  float px=tS*2.*uF.y/450./max(.12,-mu);float me=uMer*(1.-gl)*smoothstep(.36,.42,s2.w)*(uRel>.99?step(H,.0):smoothstep(.02+min(.8,px*.02),-.02-min(.8,px*.02),H));
  vec3 su=soleil(0.,ms)*ombL(p);
  // ombre des nuages
  float on=1.;if(uNu.z>0.&&ms>0.){vec3 pn=p+uSol*(uNu.x+.35*(uNu.y-uNu.x))/max(.12,ms);float c=textureLod(tC,pn,lod*.7+(uRel>0.?0.:.4)).r;on=mix(1.,exp(-c*c*(uNu.y-uNu.x)*uNu.z*.42),.90);}
  float oR=1.;if(uRel>.5&&ms>-.05&&uDetail>0.){float t=.01+tS*.002;for(int i=0;i<9;i++){vec3 k=q+uSol*t;float dd=(max(H,haut(mu,tS))+.002+tS*.0006+t*ms+t*t*.5/uR)-solH(k,max(tS,t),2);oR=min(oR,smoothstep(-.02,.02,dd/t));t*=2.05;if(oR<.02)break;}}
  float nl=max(0.,dot(N0,uSol));nl*=smoothstep(-.03,.05,ms+.02);vec3 amb=cielE(ms,0.)*(.6+.4*dot(N0,n))+vec3(.0004,.0005,.0009);amb+=uNuC*uSolC*su*.10*(1.-on);
  float emA;vec3 em=vec3(0.);float lv=max(s2.x,0.);C=al*(uSolC*su*nl*on*oR+amb)/PI;
  if(gl>.05)C+=al*gl*uSolC*su*on*oR*pow(max(0.,dot(N0,normalize(uSol-rd))),24.)*.10;
  if(me>0.){float pr=max(0.,-H/max(uRel,.01));if(uRel<=0.)pr=max(0.,-H);vec3 W=eau(p,n,rd,pr,tS,ms,su,on*oR);C=mix(C,W,me);if(uRel>.9&&uDetail>0.&&pr<.012){float ec=smoothstep(.012,.0,pr+.004*N((q+uLocB)/.05+uT*.03).x)*smoothstep(-.1,.4,N((q+uLocB)/.02+vec3(uT*.06)).x+.3);C=mix(C,vec3(.7)*(uSolC*su*on*max(0.,ms)+amb)/PI,ec*.8);}}
  if(uMagma>0.||lv>.02){float f=max(uMagma,smoothstep(.15,.75,lv));vec3 e=lave(p,N0,1.,tS,emA,gl);if(uMagma<=0.){float r=1.-smoothstep(0.,.055,abs(N(p/90.).x+.4*N(p/33.).x));e=feu(1330.)*r*.9*step(px,60.)+feu(1150.)*.05*exp(-px*.02);emA=.05;}C=mix(C,C*emA/.2+e,f);}
 }
 // l'air et les nuages, dans l'ordre
 bool ds=Ha>0.&&sA.y>max(0.,sA.x);if(ds){float a=max(0.,sA.x),b=min(sA.y,tFin);if(b>a){vec4 cn=vec4(0.,0.,0.,1.);float tc=b;if(uNu.z>0.){vec2 h1=sph(mu,uNu.y),h0=sph(mu,uNu.x);float x0=1e9,x1=-1.;if(uAlt>uNu.y){if(h1.y>h1.x&&h1.y>0.){x0=h1.x;x1=h0.y>h0.x&&h0.x>0.?h0.x:h1.y;}}else if(uAlt<uNu.x){if(!touche||tS>h0.y){x0=h0.y;x1=h1.y;}}else{x0=0.;x1=h0.y>h0.x&&h0.x>0.?h0.x:h1.y;}x1=min(x1,b);x1=min(x1,x0+(uAlt<uNu.y?160.:1e9));if(x1>x0&&x0<(uAlt<uNu.y?900.:1e9))nuages(rd,mu,x0,x1,ji,cn,tc);if(uAlt<uNu.x&&x0<1e8){float fo=smoothstep(900.,250.,x0);cn.rgb*=fo;cn.a=mix(1.,cn.a,fo);}}
   if(cn.a<.995){tc=clamp(tc,a,b);air(rd,mu,a,tc,uQa*2/3+1,ji,L,Tr);L+=Tr*cn.rgb;Tr*=cn.a;air(rd,mu,tc,b,uQa/2+1,ji,L,Tr);}else air(rd,mu,a,b,uQa,ji,L,Tr);}}
 else if(uNu.z>0.&&Ha<=0.){}
 // le disque de l'étoile, vu d'ici
 if(!touche&&im<0){float c=dot(rd,uSol);float an=acos(clamp(c,-1.,1.))/uSolR;if(an<1.2)C+=uSolC*900.*smoothstep(1.06,.96,an)*(.4+.6*sqrt(max(0.,1.-an*an*.98)));C+=uSolC*(.5*exp(-an*.55)+.02*exp(-an*.08))*step(.01,uSolR);opa=0.;}
 if(touche)opa=1.;L+=Tr*C;float tr=(1.-opa)*dot(Tr,vec3(.3,.5,.2));if(any(isnan(L))||any(isinf(L)))L=vec3(0.);tr*=exp(-dot(L,vec3(.3,.5,.2))*26.);oC=vec4(min(L,vec3(4e3)),tr);oP=vec4(min(tFin,1e6)/uR,0.,0.,1.);}`;

// version de mesure : la couleur devient le nombre de lectures de texture du pixel
export const compteur = f => f.replaceAll('textureLod(', 'tl(').replace('uniform sampler3D tN;', `float cpt=0.;vec4 tl(sampler3D s,vec3 p,float l){cpt+=1.;return textureLod(s,p,l);}vec4 tl(samplerCube s,vec3 p,float l){cpt+=1.;return textureLod(s,p,l);}vec4 tl(sampler2D s,vec2 p,float l){cpt+=1.;return textureLod(s,p,l);}
uniform sampler3D tN;`).replace(/}\s*$/, 'oC=vec4(cpt);}');
