// L'image : ombre de contact, brume, flou de profondeur, halos, étalonnage
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const H = `precision highp float;varying vec2 v;uniform sampler2D tD;uniform mat4 iP;uniform vec2 px;uniform float t;
float ha(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 vp(vec2 u){float d=texture2D(tD,u).x;vec4 q=iP*vec4(u*2.-1.,d*2.-1.,1.);return q.xyz/q.w;}`;
export function rendu(R) {
  const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const sc = rt({ depthBuffer: true, samples: 4 }); sc.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const net = rt(), ao1 = rt({ type: THREE.UnsignedByteType }), ao2 = rt({ type: THREE.UnsignedByteType }), do1 = rt(), bl = [0, 1, 2, 3, 4, 5].map(() => rt()), up = [0, 1, 2, 3, 4].map(() => rt());
  const U = { tD: { value: sc.depthTexture }, iP: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, t: { value: 0 } };
  const mk = (fs, u = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: H + fs, uniforms: { ...U, ...u }, depthTest: false, depthWrite: false, toneMapped: false }));
  const u = { tC: { value: sc.texture }, tA: { value: ao2.texture }, vw: { value: new THREE.Matrix4() }, cam: { value: new THREE.Vector3() }, cB: { value: new THREE.Color() }, cS: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, den: { value: .01 }, bas: { value: .0 }, foc: { value: 14 }, ouv: { value: 1 }, far: { value: 1 }, expo: { value: 1 }, teinte: { value: new THREE.Color(1, 1, 1) }, nuit: { value: 0 }, noir: { value: 0 }, blo: { value: .5 } };
  const A = mk(`uniform mat4 pr;void main(){vec3 p=vp(v);if(p.z<-70.){gl_FragColor=vec4(1.);return;}
    vec3 a=vp(v+vec2(px.x,0.))-p,b=p-vp(v-vec2(px.x,0.)),c=vp(v+vec2(0.,px.y))-p,d=p-vp(v-vec2(0.,px.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
    float o=0.,w=0.,g=ha(gl_FragCoord.xy)*6.283;for(int i=0;i<14;i++){float f=(float(i)+.5)/14.,an=float(i)*2.4+g;float r=mix(.05,.75,f*f);vec2 q=vec2(cos(an),sin(an))*r;vec2 s=q*vec2(pr[0][0],pr[1][1])*.5/-p.z;vec3 h=vp(v+s)-p;float l=length(h);o+=max(0.,dot(n,h)/(l+.001)-.12)*smoothstep(1.1,.2,l);w+=1.;}
    gl_FragColor=vec4(clamp(1.-o/w*2.1,0.,1.));}`, { pr: { value: new THREE.Matrix4() } });
  const AB = mk(`uniform sampler2D tC;void main(){float z=vp(v).z,s=0.,w=0.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){vec2 q=v+vec2(i,j)*px;float k=exp(-abs(vp(q).z-z)*5.);s+=texture2D(tC,q).x*k;w+=k;}gl_FragColor=vec4(s/w);}`, { tC: { value: ao1.texture } });
  // couleur + contact + brume, puis taille du flou rangée dans l'alpha
  const N = mk(`uniform sampler2D tC,tA;uniform mat4 vw;uniform vec3 cam,cB,cS,sun;uniform float den,bas,foc,ouv,nuit;void main(){vec3 c=min(texture2D(tC,v).rgb,vec3(24.));float d=texture2D(tD,v).x;vec3 p=vp(v);float L=length(p);float a=texture2D(tA,v).x;
    vec3 w=(vw*vec4(p,1.)).xyz,r=normalize(w-cam);
    if(d<1.){float lu=dot(c,vec3(.3,.6,.1));float k=mix(a,1.,smoothstep(1.2,4.,lu));c*=mix(vec3(k),vec3(1.),vec3(.18,.06,.0)*(1.-k));
      float q=max(.02,abs(r.y))*sign(r.y+1e-5);float hb=(exp(-max(cam.y,0.)*.55)-exp(-max(w.y,0.)*.55))/(q*.55);float f=1.-exp(-den*max(0.,L-9.)-bas*max(0.,hb));f=min(f,.97);
      float s=pow(max(0.,dot(r,sun)),6.);c=mix(c,mix(cB,cS,s*.75),f);}
    float z=-p.z;float co=clamp((z-foc)/z*ouv,-1.,1.);if(co<0.)co*=.8;gl_FragColor=vec4(max(c,0.),co);}`, u);
  const D = mk(`uniform sampler2D tC;uniform vec2 as;void main(){vec4 c0=texture2D(tC,v);float R0=abs(c0.a);vec3 s=c0.rgb;float w=1.;float g=ha(gl_FragCoord.xy)*6.283;float mx=0.;
    for(int i=0;i<40;i++){float f=sqrt((float(i)+.6)/40.),a=float(i)*2.39996+g;vec2 q=v+vec2(cos(a),sin(a))*f*as;vec4 k=texture2D(tC,q);float e=k.a>c0.a+.02?min(abs(k.a),R0):abs(k.a);float m=smoothstep(f-.06,f+.02,e);m*=1.+min(3.,dot(k.rgb,vec3(.33)))*.6;s+=k.rgb*m;w+=m;mx=max(mx,m*abs(k.a));}
    gl_FragColor=vec4(s/w,max(R0,min(1.,mx*.8)));}`, { tC: { value: net.texture }, as: { value: new THREE.Vector2() } });
  const B = mk(`uniform sampler2D tC;uniform vec2 d;uniform float k;void main(){vec3 s=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.)*d;s+=min(texture2D(tC,v+o).rgb,vec3(14.));}s*=.25;if(k>.5){float l=max(s.r,max(s.g,s.b));s*=smoothstep(.75,1.7,l);}gl_FragColor=vec4(s,1.);}`, { tC: { value: null }, d: { value: new THREE.Vector2() }, k: { value: 0 } });
  const BU = mk(`uniform sampler2D tC,tB;uniform vec2 d;void main(){vec3 s=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){float w=(i==0?2.:1.)*(j==0?2.:1.);s+=texture2D(tC,v+vec2(i,j)*d).rgb*w;}gl_FragColor=vec4(s/16.*.85+texture2D(tB,v).rgb,1.);}`, { tC: { value: null }, tB: { value: null }, d: { value: new THREE.Vector2() } });
  const F = mk(`uniform sampler2D tC,tF,tG;uniform float expo,nuit,noir,blo;uniform vec3 teinte;
    vec3 fi(vec3 x){x=max(vec3(0.),x);vec3 a=x*(x*2.35+.045),b=x*(x*2.25+.62)+.17;return clamp(a/b,0.,1.);}
    void main(){vec4 n=texture2D(tC,v);vec2 e=px*1.6;vec4 f=(texture2D(tF,v)*2.+texture2D(tF,v+e)+texture2D(tF,v-e)+texture2D(tF,v+vec2(e.x,-e.y))+texture2D(tF,v+vec2(-e.x,e.y)))/6.;vec3 c=mix(n.rgb,f.rgb,smoothstep(.06,.32,f.a));c+=texture2D(tG,v).rgb*blo;c*=expo*teinte;
    float l=dot(c,vec3(.25,.65,.1));c=mix(vec3(l),c,1.1);c=fi(c);c=pow(c,vec3(1./2.2));
    l=dot(c,vec3(.25,.65,.1));c+=mix(vec3(-.012,.004,.03),vec3(.022,.008,-.022),smoothstep(.15,.8,l));
    vec2 q=(v-.5)*vec2(1.,.86);c*=1.-smoothstep(.3,.85,length(q))*.42;c+=(ha(gl_FragCoord.xy+t*60.)-.5)*.018;gl_FragColor=vec4(c*(1.-noir),1.);}`, { tC: { value: net.texture }, tF: { value: do1.texture }, tG: { value: up[0].texture }, expo: u.expo, nuit: u.nuit, noir: u.noir, blo: u.blo, teinte: u.teinte });
  let W, Hh; const go = (q, c) => { R.setRenderTarget(c); q.render(R); };
  return { u, taille(w, h) { W = w; Hh = h; sc.setSize(w, h); net.setSize(w, h); const a = w >> 1, b = h >> 1; [ao1, ao2, do1].forEach(o => o.setSize(a, b)); bl.forEach((o, i) => o.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); up.forEach((o, i) => o.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); },
    rends(S, cam, T) { U.t.value = T % 10; U.iP.value.copy(cam.projectionMatrixInverse); A.material.uniforms.pr.value.copy(cam.projectionMatrix); u.vw.value.copy(cam.matrixWorld); u.cam.value.copy(cam.position);
      R.setRenderTarget(sc); R.clear(); R.render(S, cam); U.px.value.set(2 / W, 2 / Hh); go(A, ao1); go(AB, ao2); U.px.value.set(1 / W, 1 / Hh); go(N, net);
      D.material.uniforms.as.value.set(.0125 * Hh / W, .0125).multiplyScalar(1.35); go(D, do1);
      let s = net; bl.forEach((o, i) => { const q = B.material.uniforms; q.tC.value = s.texture; q.d.value.set(.5 / s.width, .5 / s.height).multiplyScalar(i ? 1 : 2); q.k.value = i ? 0 : 1; go(B, o); s = o; });
      let c = bl[5]; for (let i = 4; i >= 0; i--) { const q = BU.material.uniforms; q.tC.value = c.texture; q.tB.value = bl[i].texture; q.d.value.set(1 / c.width, 1 / c.height); go(BU, up[i]); c = up[i]; }
      go(F, null); } }; }
