import * as T from 'three';
import {placard,seeded,worldTextures} from './world-textures.js';
import {batch,billboard,box,cyl,flat,group,mesh,plane,pool,rod,rounded,solid} from './world-mesh.js';
import {buildTram} from './world-tram.js';
import {buildEnvironment,STOPS} from './world-landscape.js';
import {createCrew,CREW_STATIONS} from './world-crew.js';

const clamp=T.MathUtils.clamp, lerp=T.MathUtils.lerp, PI=Math.PI;
const ROLES=new Set(Object.keys(CREW_STATIONS));
const SHEET=/* glsl */`
float hash21(vec2 x){return fract(sin(dot(x,vec2(127.1,311.7)))*43758.5453);}
float noise2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);}
`;
function makeSky(scene){
  const uniforms={uTime:{value:0},uMenu:{value:1},uDark:{value:0},uStorm:{value:0}};
  const m=new T.ShaderMaterial({uniforms,side:T.BackSide,depthWrite:false,toneMapped:false,vertexShader:/* glsl */`
    varying vec3 way;void main(){way=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:/* glsl */`${SHEET}
    varying vec3 way;uniform float uTime,uMenu,uDark,uStorm;
    void main(){vec3 n=normalize(way);
      vec3 dark=vec3(.005,.011,.020),blue=vec3(.015,.060,.087);
      float y=max(0.,n.y),h=exp(-y*9.7),low=exp(-abs(n.y+.013)*15.);
      vec2 uv=vec2(atan(n.z,n.x),n.y);float drift=uTime*.005;
      float c=noise2(vec2(uv.x*7.8+drift,uv.y*35.))+noise2(vec2(uv.x*17.8,uv.y*68.+drift))*.40;
      float tail=pow(max(0.,dot(n,normalize(vec3(-.42,.14,.77)))),12.);
      float cres=pow(max(0.,dot(n,normalize(vec3(-.71,.37,.60)))),30.);
      vec3 color=mix(dark,blue,h*(.55+c*.36));
      color+=vec3(.027,.104,.135)*tail*(.52+c*.60)*uMenu;
      color+=vec3(.007,.021,.033)*cres*c;
      color+=vec3(.017,.032,.042)*low;
      color=mix(color,color*vec3(.56,.93,1.34)+vec3(.009,.029,.042)*low*c,uStorm*.68);
      color*=1.-uDark*.55;
      gl_FragColor=vec4(color,1.);
    }`});
  const globe=mesh(scene,new T.SphereGeometry(190,24,13),m);globe.renderOrder=-100;globe.frustumCulled=false;
  return {globe,uniforms};
}
function snowField(scene){
  const r=seeded(42918),n=1250,po=[],mixed=[];
  for(let i=0;i<n;i++){po.push(r()*2-1,r(),r()*2-1);mixed.push(r(),r(),r());}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(po,3));g.setAttribute('randomness',new T.Float32BufferAttribute(mixed,3));
  const uniforms={uTime:{value:0},uZ:{value:0},uScale:{value:1},uMenu:{value:1},uRamp:{value:1},uStorm:{value:0}};
  const m=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:/* glsl */`
    attribute vec3 randomness;uniform float uTime,uZ,uScale,uMenu,uRamp,uStorm;varying vec3 tint;varying float strength,slant,shape;
    void main(){float t=uTime;float q=randomness.x;
      float px=mod(position.x*22.+t*(.33+q*.43+uStorm*1.9)+sin(t*.75+randomness.y*24.)*.64+22.,44.)-22.;
      float py=mod(position.y*14.-t*(1.15+1.35*randomness.z+uStorm*.90)+14.,14.);
      float pz=mod(position.z*34.-uZ+34.+t*.29,68.)-34.+uZ;
      vec4 mv=modelViewMatrix*vec4(px,py,pz,1.);float z=max(1.6,-mv.z);
      float nearCar=step(abs(px),1.36)*step(abs(pz-uZ),9.80)*step(py,3.57);
      if(abs(pz-uZ)<11.0&&abs(px)<1.65&&py<3.68)mv.x+=200.0*(1.-uMenu);
      float close=1.-smoothstep(2.,11.,z);
      gl_PointSize=clamp(((16.+pow(q,3.)*27.)/z)*(1.+close*.34)*uScale,1.05*uScale,17.*uScale);
      strength=((.18+randomness.z*.52)*smoothstep(1.2,3.7,z)*(1.-smoothstep(28.,47.,z)))*(1.-nearCar)*uRamp;
      vec3 cold=vec3(.62,.84,.91),warm=vec3(1.,.72,.44);
      tint=mix(cold,warm,exp(-((px-2.2)*(px-2.2)+(pz-uZ+9.5)*(pz-uZ+9.5)*.26)*.035)*.79*uMenu);
      slant=.37+randomness.y*.39+uStorm*.58;shape=q;
      gl_Position=projectionMatrix*mv;
    }`,fragmentShader:/* glsl */`
    varying vec3 tint;varying float strength,slant,shape;
    void main(){vec2 p=gl_PointCoord-.5;float x=p.x+slant*p.y;
      float d=length(vec2(x*(1.48+shape*.87),p.y*(1.75-shape*.76)));
      float a=((1.-smoothstep(.035,.57,d))*.76+(1.-smoothstep(0.,.28,d))*.24)*strength;
      if(a<.015)discard;gl_FragColor=vec4(tint,a);
    }`});
  const pts=new T.Points(g,m);pts.frustumCulled=false;pts.renderOrder=12;scene.add(pts);return {uniforms};
}
function postgrade(){
  const scene=new T.Scene(),camera=new T.Camera();
  const uniforms={uTime:{value:0},uMenu:{value:1},uAspect:{value:1},uStorm:{value:0}};
  const m=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,transparent:true,toneMapped:false,
    vertexShader:`varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position,1.);}`,
    fragmentShader:`${SHEET}
    varying vec2 coord;uniform float uTime,uMenu,uAspect,uStorm;
    void main(){vec2 uv=coord;float r=length((uv-vec2(.56,.52))*vec2(.86,1.05));
    float side=(1.-smoothstep(.035,.66,uv.x))*.79*uMenu*smoothstep(.58,1.25,uAspect);
    float v=smoothstep(.32,.71,r)*(.43+.11*uMenu+.12*uStorm);
    float film=(hash21(floor(gl_FragCoord.xy)+floor(uTime*19.))-.5)*.075;
    float top=pow(max(0.,uv.y-.66)*2.9,2.)*.17;float floorV=pow(max(0.,.20-uv.y)*5.,2.)*.17;
    gl_FragColor=vec4(film>0.?vec3(.075,.091,.102):vec3(.002,.006,.013),clamp((1.-(1.-side)*(1.-v)*(1.-top)*(1.-floorV))+abs(film),0.,.92));}`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),m);quad.frustumCulled=false;scene.add(quad);return {scene,camera,uniforms};
}
function apparition(scene,tex){
  const root=group(scene);
  const felt=solid(0x252827,{map:tex.roof,roughness:1,emissive:0x10333a,emissiveIntensity:.12});
  const seam=solid(0x414945,{map:tex.roof,roughness:.94,emissive:0x152823,emissiveIntensity:.20});
  const face=solid(0x6a6959,{map:tex.cream,roughness:1,emissive:0x283724,emissiveIntensity:.21});
  const no=solid(0x171814,{roughness:1});const buttons=solid(0x7d6747,{metalness:.36});
  const eye=flat(0xe8c9a0,{toneMapped:false});
  const torso=group(root,0,0,0);
  cyl(torso,felt,0,.896,0,.173,.181,.244,9).scale.z=.69;
  const cloak=cyl(torso,felt,0,1.16,0,.201,.790,.249,9);cloak.scale.z=.62;
  rounded(torso,felt,0,1.504,-.018,.477,.411,.258,.103);
  for(const s of [-1,1]){
    rod(torso,felt,[s*.214,1.585,.010],[s*.269,1.265,.027],.092,9);
    rod(torso,felt,[s*.269,1.265,.027],[s*.281,.975,.077],.071,9);
    rounded(torso,no,s*.280,.959,.071,.111,.112,.099,.044);
    rod(torso,no,[s*.104,.854,0],[s*.119,.118,.025],.076,8);
    rounded(torso,no,s*.118,.078,.099,.141,.138,.272,.045);
    rod(torso,seam,[s*.133,1.686,.067],[s*.035,1.466,.138],.023,5);
  }
  for(let i=0;i<4;i++){const btn=cyl(torso,buttons,-.026,1.11+i*.112,.169,.014,.016,.014,7);btn.rotation.x=PI/2;}
  const head=group(torso,.011,1.785,.012);
  cyl(head,felt,0,.026,-.028,.151,.294,.134,12).scale.z=.91;
  rounded(head,face,0,.013,.073,.204,.226,.154,.076);
  rounded(head,felt,0,.139,.013,.281,.109,.317,.054);
  rounded(head,no,0,.095,.130,.259,.043,.116,.019);
  for(const s of [-1,1]){
    rounded(head,no,s*.046,.037,.150,.052,.026,.010,.012);
    mesh(head,new T.SphereGeometry(.007,5,4),eye,s*.046,.036,.157);
  }
  rounded(head,no,.008,-.060,.148,.089,.013,.013,.006);
  batch(root);root.visible=false;return root;
}

function requestPlatform(scene,tex){
  const root=group(scene,0,0,0);
  const concrete=solid(0x556063,{map:tex.stone}), iron=solid(0x202b2c,{map:tex.steel});
  const lamp=flat(0xffbd75,{toneMapped:false});
  box(root,concrete,2.85,.18,0,2.56,.36,8.6);
  box(root,solid(0xa5bac2,{map:tex.snow}),2.94,.37,0,2.35,.033,8.51);
  for(const z of [-1.46,1.46])box(root,iron,3.77,1.47,z,.075,2.2,.074);
  box(root,iron,3.77,2.14,0,.082,.46,3.16);
  const sign=flat(0xe5e1c7,{map:placard('Береговая','ОСТАНОВКА ПО ТРЕБОВАНИЮ','blue',764,1098)});
  plane(root,sign,3.728,2.14,0,3.02,.44,0,-PI/2);
  box(root,iron,3.81,2.15,-2.92,.12,3.56,.12);
  box(root,iron,3.48,3.9,-2.92,.81,.11,.28);
  box(root,lamp,3.25,3.83,-2.92,.29,.042,.19);
  billboard(root,tex.glow,0xffbd75,3.25,3.80,-2.92,1.28,1.17,.64);
  pool(root,tex.pool,0xfb9b52,2.91,.391,-2.57,2.33,3.21,.67);
  const light=new T.PointLight(0xffb477,21,12,1.8);light.position.set(3.25,3.56,-2.92);root.add(light);
  batch(root);root.visible=false;return root;
}

export function createWorld(canvas){
  // Let the caller display its existing fallback if this device cannot create a context.
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.27;
  renderer.autoClear=false;renderer.setClearColor(0x071018,1);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.057,250);
  scene.fog=new T.FogExp2(0x173442,.0245);
  const sky=makeSky(scene), snow=snowField(scene), post=postgrade(), tex=worldTextures();
  const land=buildEnvironment(scene,tex),tram=buildTram(scene,tex);
  const crew=createCrew(tram.root,tex);
  const ghost=apparition(scene,tex), ghostSecond=apparition(scene,tex), falsePlatform=requestPlatform(scene,tex);
  const hemi=new T.HemisphereLight(0x9ed2e9,0x302624,1.31);scene.add(hemi);
  const moon=new T.DirectionalLight(0xa2dafc,2.02);moon.position.set(-13,17,13);scene.add(moon);
  const fill=new T.DirectionalLight(0xffd1a5,2.44);fill.position.set(7,7,-11);scene.add(fill);
  const warm=new T.PointLight(0xffb369,32,14,2);warm.position.set(4.8,4.7,-8.0);tram.root.add(warm);
  const cabLight=new T.PointLight(0xffb568,13.5,13,2);cabLight.position.set(0,2.94,-8.79);tram.root.add(cabLight);
  const carLight=new T.PointLight(0xffb573,17.5,15,1.8);carLight.position.set(.07,2.86,0);tram.root.add(carLight);
  const endLight=new T.PointLight(0xffad65,11.5,12,2);endLight.position.set(0,2.87,8.77);tram.root.add(endLight);
  const oncoming=new T.PointLight(0xbbd5e5,14,24,1.72);oncoming.position.set(0,1.7,-10.7);tram.root.add(oncoming);
  const bounce=new T.PointLight(0xf4ab65,9,12,2);bounce.position.set(1.2,.8,-10.9);tram.root.add(bounce);
  let state=null, role=null, reduced=false, last=performance.now(), time=0, prevWidth=0, prevHeight=0;
  let floorDistance=0, fromDistance=0, predictedDistance=0, received=last, interpolationMS=200;
  let currentRole=null,posX=0,posZ=0,heading=0,pitch=0,displayYaw=0,displayPitch=0,walkPhase=0,walkEnergy=0;
  let width=1,height=1,requestLight=1;
  const doorAmount={front:0,rear:0};
  const aim=new T.Vector3();
  const severeFog=new T.Color(0x295163), severeMoon=new T.Color(0x82cbff), normalMoon=new T.Color(0xa2dafc);
  const menuFor=(s,r)=>!s||!ROLES.has(r)||s.phase==='lobby';
  function reset(nextRole){
    if(ROLES.has(nextRole))role=nextRole;
    currentRole=role;
    const spawn=CREW_STATIONS[role];
    posX=spawn?.x??0;posZ=spawn?.z??0;
    heading=spawn?.yaw??0;pitch=spawn?.pitch??0;
    displayYaw=heading;displayPitch=pitch;walkEnergy=0;walkPhase=0;
    crew.hide(role);
  }
  function getPose(){return {x:posX,z:posZ,yaw:Math.atan2(Math.sin(heading),Math.cos(heading))};}
  function readDistance(s){
    if(Number.isFinite(s?.routeDistance)) return Math.max(0,s.routeDistance);
    const m=/^(drive|stop)([123])/.exec(s?.phase||'');
    if(!m)return s?.phase==='ending'?STOPS[3]:0;
    const n=Number(m[2]);return m[1]==='stop'?STOPS[n]:lerp(STOPS[n-1],STOPS[n],clamp(s.progress||0,0,1));
  }
  function setState(next,nextRole=role){
    const now=performance.now(), was=menuFor(state,role), oldPhase=state?.phase;
    if(nextRole===null||ROLES.has(nextRole))role=nextRole;
    state=next||null;
    const menu=menuFor(state,role), target=menu?0:readDistance(state);
    if(role!==currentRole||(!menu&&was))reset(role);
    crew.sync(menu?null:state.crew,role,now);
    const stopLike=/^(stop|ending)/.test(state?.phase||'');
    if(menu||was||Math.abs(target-floorDistance)>240||(stopLike&&oldPhase!==state?.phase&&Math.abs(target-floorDistance)>18)){
      floorDistance=target;fromDistance=target;predictedDistance=target;
    }else{
      interpolationMS=clamp(now-received,120,270);fromDistance=floorDistance;
      predictedDistance=target;
    }
    received=now;
  }
  function look(dx,dy){
    if(menuFor(state,role))return;
    if(Number.isFinite(dx))heading-=clamp(dx,-450,450)*.00246;
    if(Number.isFinite(dy))pitch=clamp(pitch-clamp(dy,-450,450)*.00231,-1.15,1.12);
  }
  function move(dx,dz,dt){
    if(menuFor(state,role)||!Number.isFinite(dx)||!Number.isFinite(dz)||!Number.isFinite(dt))return;
    const d=clamp(dt,0,.065), rear=role.endsWith('-rear'), driver=role.startsWith('driver');
    const norm=Math.max(1,Math.hypot(dx,dz)),vx=dx/norm,vz=dz/norm, speed=driver?1.42:2.25;
    const ox=posX,oz=posZ;
    posX=clamp(posX+(Math.cos(heading)*vx-Math.sin(heading)*vz)*d*speed,driver?-.81:-.488,driver?.81:.488);
    const min=driver?(rear?7.38:-8.68):(rear?.38:-6.85),max=driver?(rear?8.68:-7.38):(rear?6.85:-.38);
    posZ=clamp(posZ+(-Math.sin(heading)*vx-Math.cos(heading)*vz)*d*speed,min,max);
    const amount=Math.hypot(ox-posX,oz-posZ);
    if(amount>0.0001){walkPhase+=amount*10.4;walkEnergy=1;}
  }
  function setReducedMotion(value){reduced=!!value;if(reduced){displayYaw=heading;displayPitch=pitch;}}
  function ghosts(menu,depth,elapsed,storm,terminal){
    const mode=state?.anomaly, driver=role?.startsWith('driver'), rear=role?.endsWith('-rear'), direction=state?.direction===-1?-1:1;
    ghost.visible=ghostSecond.visible=false;
    if(menu){
      ghost.visible=true;ghost.position.set(-3.9,.01,-30.4);ghost.rotation.y=.12;ghost.scale.setScalar(1.07);
      ghostSecond.visible=false;return;
    }
    const stop=state?.falseStop;
    if(stop?.state==='answered'){
      ghost.visible=true;
      ghost.position.set(driver?.38:(rear?.34:-.34),driver?.31:.90,-depth+(driver?(rear?10.33:-10.33):(rear?2.85:-2.85)));
      ghost.rotation.y=rear?PI:0;ghost.scale.setScalar(1.04);return;
    }
    if(stop?.state==='approach'||stop?.state==='calling'){
      ghost.visible=true;ghost.position.set(2.35,.39,-stop.at-2.08);
      ghost.rotation.y=-.62;ghost.scale.setScalar(1);return;
    }
    if(!mode||mode==='released')return;
    const lean=storm*.51+terminal*.40;
    if(mode==='platform'){
      if(!driver){
        ghost.visible=true;ghost.position.set(direction*(2.16-lean*.43),.548,-depth+(rear?4.76:-4.81));ghost.rotation.y=-direction*PI*.5;
      } else if(role===state?.activeCab){
        ghost.visible=true;ghost.position.set(direction*1.05,.065,-depth-direction*(14.55-lean*2.3));ghost.rotation.y=direction===1?0:PI;
      }
    } else if(mode==='reflection'&&(!driver||role===state?.activeCab||rear)){
      if(state?.phase==='stop2'){
        ghost.visible=true;ghost.position.set(-.52,.27,-depth+10.27);ghost.rotation.y=PI;
      }else{
        ghost.visible=true;ghost.position.set(driver?-.45:(rear?-1.52:1.53),driver?.33:.50,-depth+(driver?(rear?10.7:-10.74):(rear?3.28:-3.19)));ghost.rotation.y=driver?(rear?PI:0):(rear?PI*.5:-PI*.5);
      }
    } else if(mode==='imposter'){
      if(!driver){ghost.visible=true;ghost.position.set(direction*(1.96-lean*.38),.54,-depth+(rear?5.3:-5.3));ghost.rotation.y=-direction*PI*.5;}
      else if(role===state?.activeCab){ghost.visible=true;ghost.position.set(.64,.055,-depth-direction*(13.32-lean*2.43));ghost.rotation.y=direction===1?0:PI;}
    } else if(mode==='inside'||mode==='dark'){
      if(!driver){ghost.visible=true;ghost.position.set(rear?-.24:.26,.90,-depth+(rear?2.12+lean*1.45:-2.12-lean*1.45));ghost.rotation.y=rear?0:PI;}
      else if(role!==state?.activeCab||mode==='dark'){ghost.visible=true;ghost.position.set(rear?.38:-.38,.89,-depth+(rear?6.78:-6.78));ghost.rotation.y=rear?0:PI;}
    }
    ghost.scale.set(1,1+lean*.18,1);
    if(ghost.visible&&terminal>.50&&['imposter','inside','dark'].includes(mode)){
      ghostSecond.visible=true;
      if(driver) {
        ghostSecond.position.set(direction*.52,.055,-depth-direction*(17.37-terminal*1.08));
        ghostSecond.rotation.y=direction===1?0:PI;
      } else {
        ghostSecond.position.set(direction*2.28,.547,-depth+(rear?2.55:-2.62));
        ghostSecond.rotation.y=-direction*PI*.5;
      }
      ghostSecond.scale.set(.84,1.08+terminal*.28,.89);
    }
    if(mode==='dark'&&!reduced)ghost.visible=ghost.visible&&(Math.sin(elapsed*7.3)>.30||Math.sin(elapsed*2.9)<-.69);
    if(mode==='reflection'&&!reduced)ghost.visible=ghost.visible&&Math.sin(elapsed*1.26)>-.85;
  }
  function resize(){
    width=Math.max(1,canvas.clientWidth||window.innerWidth);height=Math.max(1,canvas.clientHeight||window.innerHeight);
    if(width===prevWidth&&height===prevHeight)return;
    prevWidth=width;prevHeight=height;
    const ratio=Math.min(window.devicePixelRatio||1,1.32,Math.sqrt(1690000/(width*height)));
    renderer.setPixelRatio(ratio);renderer.setSize(width,height,false);
    camera.aspect=width/height;post.uniforms.uAspect.value=camera.aspect;snow.uniforms.uScale.value=ratio*Math.min(1.36,Math.max(.65,height/740));
  }
  function frame(now,initial=false){
    if (!canvas.isConnected) {requestAnimationFrame(frame);return;}
    if(document.hidden&&!initial){last=now;requestAnimationFrame(frame);return;}
    const dt=clamp((now-last)/1000,.001,.052);last=now;time+=dt;
    const menu=menuFor(state,role), route=menu?0:lerp(fromDistance,predictedDistance,clamp((now-received)/interpolationMS,0,1));floorDistance=route;
    const elapsed=Number.isFinite(state?.elapsed)?state.elapsed:time, dark=!menu&&(state?.anomaly==='dark'||state?.light===false), anomaly=state?.anomaly;
    const level=menu?1:clamp(Number(state?.level)||1,1,10);
    const storm=((level-1)/9)**1.24;
    const terminal=(state?.phase==='stop3'||state?.phase==='ending')?clamp((level-6)/4,0,1):0;
    const motionTime=reduced?0:time, light=menu||state?.light!==false;
    const request=menu?null:state?.falseStop;
    falsePlatform.visible=!!request&&request.state!=='passed'&&Math.abs(request.at-route)<130;
    if(falsePlatform.visible)falsePlatform.position.z=-request.at;
    const beat=(!menu&&anomaly==='dark'&&!reduced)?(.23+.50*Math.max(0,Math.sin(elapsed*8.43))):1;
    const requestDim=request?.state==='answered'?.62:request?.state==='calling'?.82:1;
    const soft=Math.min(1,dt*4.9);
    requestLight=lerp(requestLight,requestDim,reduced?1:soft);
    const trainPower=light?beat*(1-storm*.16-terminal*.19)*requestLight:.047;
    resize();land.update(route,menu,state?.signal);
    tram.root.position.z=-route;
    crew.update(now,dt,motionTime,reduced);
    for(const key of ['front','rear']){
      const on=!menu&&!!state?.doors?.[key];
      doorAmount[key]+=((on?1:0)-doorAmount[key])*(reduced?1:soft*1.29);
      for(const panel of tram.doors[key]){
        const f=doorAmount[key];panel.o.position.z=panel.z+panel.dir*.636*f;panel.o.position.x=panel.side*(1.275+.087*Math.sin(Math.min(1,f*1.6)*PI*.5));
      }
    }
    for(const needle of tram.needles)needle.rotation.z=2.19-clamp((state?.speed||0)/60,0,1)*4.58;
    for(const bulb of tram.bulbs){
      if(bulb.lit)bulb.lit.material=light?tram.lamp:tram.fixtureOff;
      if(bulb.lampGlow) {
        const i=tram.bulbs.indexOf(bulb), front=i===0;
        const active=menu?front:(state?.activeCab?state.activeCab.endsWith(front?'-front':'-rear'):(front?state?.direction!==-1:state?.direction===-1));
        bulb.lampGlow.visible=menu||active;bulb.lampGlow.material.opacity=(active?.80:.0)*Math.max(.34,trainPower);
        bulb.head.material=active?tram.bright:tram.fixtureOff;
      }
    }
    for(const p of tram.cabinPools)p.material.opacity=(menu?.098:.061)*trainPower;
    for(const p of tram.warmAir)p.material.opacity=(menu?.32:.20)*trainPower;
    tram.effects.visible=menu;
    tram.lamp.emissiveIntensity=lerp(.07,2.55,trainPower);
    const direction=state?.direction===-1?-1:1;
    fill.intensity=menu?2.63:(dark?.25:.72)*(1-storm*.45);moon.intensity=menu?2.10:(dark?.96:1.47)+storm*.22;hemi.intensity=menu?1.58:(dark?.52:1.02)-storm*.15;
    moon.color.copy(normalMoon).lerp(severeMoon,storm);
    warm.intensity=menu?35:0;bounce.intensity=menu?11:0;
    cabLight.intensity=(menu?22:11.8)*trainPower;carLight.intensity=(menu?39:11.8)*trainPower;endLight.intensity=(menu?17:11.8)*trainPower;
    oncoming.intensity=menu?12:24;oncoming.position.z=-direction*11.07;
    scene.fog.color.set(menu?0x214758:(anomaly==='released'?0x233a43:(dark?0x10242e:0x173c4a)));
    scene.fog.color.lerp(severeFog,storm*.48+terminal*.11);
    scene.fog.density=menu?.020:(dark?.034:.0238)+storm*.012+terminal*.008;
    for(const glow of land.stations[3].stationGlow){glow.material.color.set(terminal>.50?0xe57457:0xffb573);glow.material.opacity=.60-terminal*.23;}
    if(menu){
      const blend=clamp((camera.aspect-1.02)/.20,0,1);
      const mix=blend*blend*(3-2*blend), wide=clamp((camera.aspect-1.11)/.91,0,1);
      camera.fov=lerp(48,43,mix);
      camera.position.set(lerp(6.25,6.45+Math.sin(motionTime*.15)*.12,mix),lerp(2.40,2.60+Math.sin(motionTime*.17)*.045,mix),lerp(-16.1,-17.4,mix));
      aim.set(lerp(.13,lerp(2.35,3.85,wide),mix),lerp(1.10,1.79,mix),lerp(-8.50,lerp(-7.45,-6.45,wide),mix));
      camera.lookAt(aim);
    }else{
      camera.fov=clamp(56.5+(1.4-camera.aspect)*11,53,69);
      const snap=reduced?1:Math.min(1,dt*27);
      displayYaw=lerp(displayYaw,heading,snap);displayPitch=lerp(displayPitch,pitch,snap);
      const trainSpeed=clamp((state?.speed||0)/60,0,1), bob=reduced?0:Math.sin(walkPhase)*.027*walkEnergy, lurch=reduced?0:Math.sin(time*6.2)*.012*trainSpeed;
      camera.position.set(posX+(reduced?0:Math.cos(walkPhase*.5)*.014*walkEnergy),2.39+bob+lurch,-route+posZ);
      camera.rotation.set(displayPitch,displayYaw,reduced?0:Math.sin(time*2.7)*.014*trainSpeed,'YXZ');
      walkEnergy*=Math.pow(.021,dt);
    }
    camera.updateProjectionMatrix();
    ghosts(menu,route,elapsed,storm,terminal);
    sky.globe.position.copy(camera.position);sky.uniforms.uTime.value=motionTime;sky.uniforms.uMenu.value=menu?1:0;sky.uniforms.uDark.value=dark?1:0;
    snow.uniforms.uZ.value=-route;snow.uniforms.uTime.value=motionTime;snow.uniforms.uMenu.value=menu?1:0;snow.uniforms.uRamp.value=(reduced?.62:1+storm*.57+terminal*.22);
    sky.uniforms.uStorm.value=snow.uniforms.uStorm.value=post.uniforms.uStorm.value=storm;
    post.uniforms.uTime.value=motionTime;post.uniforms.uMenu.value=menu?1:0;
    renderer.clear();renderer.render(scene,camera);renderer.render(post.scene,post.camera);
    requestAnimationFrame(frame);
  }
  reset(null);frame(performance.now(),true);
  return {setState,reset,look,move,setReducedMotion,getPose};
}
