import * as T from 'three';
import {placard,seeded,art} from './world-textures.js';
import {batch,billboard,box,cyl,flat,group,mesh,plane,pool,rod,rounded,solid} from './world-mesh.js';

const CHUNK=96;
export const STOPS=[0,2350,4850,2540];
const repeat=(map,x,y)=>{const m=map.clone();m.wrapS=m.wrapT=T.RepeatWrapping;m.repeat.set(x,y);m.needsUpdate=true;return m;};
function treesGeometry(snow){
  const p=[],colors=[];
  const c=new T.Color(); const r=seeded(snow ? 371 : 772);
  function tri(a,b,d,k){for(const v of [a,b,d]){p.push(...v);c.set(snow?0x678891:0x294044).multiplyScalar(k*(.82+r()*.28));colors.push(c.r,c.g,c.b);}}
  for(let tier=0;tier<15;tier++){
    const rel=tier/15,y=.14+rel*.79,rad=(1-rel)**.78*(.72+r()*.22), count=tier<9?8:6, offset=r()*3.4;
    for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2+offset,rad2=rad*(.62+r()*.52),dy=r()*.025;
      const ctr=[0,y+.116,0], shoulder=[Math.cos(a-.40)*rad2*.67,y+.038+dy,Math.sin(a-.40)*rad2*.67], shoulder2=[Math.cos(a+.46)*rad2*.59,y+.021+dy,Math.sin(a+.46)*rad2*.59];
      const tip=[Math.cos(a)*rad2,y+dy,Math.sin(a)*rad2];
      if(!snow){tri(ctr,shoulder,tip,.65+r()*.24);tri(ctr,tip,shoulder2,.46+r()*.29);tri(shoulder,shoulder2,tip,.56);}
      if(snow&&(i+tier)%4!==1){ const mid=[tip[0]*.74,y+.033+dy,tip[2]*.74]; const a2=[shoulder[0]*.8,shoulder[1]+.005,shoulder[2]*.8];tri([0,y+.122,0],a2,mid,.39+r()*.50);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
export function buildEnvironment(scene,tex){
  const roots=group(scene), sections=[];
  const snow=solid(0xbbced0,{map:repeat(tex.snow,13,20),roughness:.91});
  const crust=solid(0xb8d7d8,{map:repeat(tex.snow,1.7,17),roughness:.89});
  const gravel=solid(0xb2bbc0,{map:repeat(tex.ballast,1.4,22),roughness:.74});
  const wood=solid(0xa49e82,{map:tex.wood,roughness:.91});
  const zinc=solid(0xa8b6b3,{map:tex.steel,metalness:.13,roughness:.82});
  const railSide=solid(0x485357,{map:tex.steel,roughness:.47,metalness:.15});
  const railHead=solid(0x8aabad,{emissive:0x2e4147,emissiveIntensity:.20,metalness:.36,roughness:.28});
  const iron=solid(0x263337,{roughness:.70});
  const dark=solid(0x151f24,{roughness:.88});
  const footing=solid(0x819895,{map:tex.stone});
  const snowTop=solid(0x8aabad,{emissive:0x152e36,emissiveIntensity:.23,map:tex.snow});
  const lamp=flat(0xffbe79,{toneMapped:false}), green=flat(0xa6f5d6,{toneMapped:false}), signalRed=flat(0xff5445,{toneMapped:false});
  const wire=solid(0x667578,{emissive:0x324044,emissiveIntensity:.24,roughness:.64});
  const pineMat=solid(0xffffff,{vertexColors:true,side:T.DoubleSide,roughness:1,emissive:0x071318,emissiveIntensity:.9});
  const iceMat=solid(0x91b3be,{map:tex.steel,roughness:.31,metalness:.37,emissive:0x102d3b,emissiveIntensity:.38});
  const bark=flat(0x25333a), pg=treesGeometry(false), sg=treesGeometry(true), tg=new T.CylinderGeometry(.034,.093,1,5), helper=new T.Object3D();
  const iceNormal=art(256,256,(g,w,h)=>{const r=seeded(502);for(let i=0;i<1370;i++){g.fillStyle=`rgba(198,223,222,${(.025+r()*.13).toFixed(3)})`;g.fillRect(r()*w,r()*h,2+r()*89,1+r()*2);}});
  const shimmer=flat(0xa0cbd5,{map:iceNormal,transparent:true,depthWrite:false,opacity:.5});
  function pole(parent,x,z,lit=false){
    const sign=Math.sign(x);
    box(parent,footing,x,.295,z,.32,.59,.34);
    box(parent,snowTop,x,.605,z,.33,.028,.36);
    const p=cyl(parent,zinc,x,3.08,z,.095,6.14,.14,8);p.rotation.z=sign*.006;
    for(let y of [1.0,3.25,4.78]){cyl(parent,iron,x,y,z,.136,.081,.136,8);}
    rod(parent,zinc,[x,5.12,z],[.2*sign,5.67,z],.038,7);
    rod(parent,zinc,[x,5.98,z],[.24*sign,5.67,z],.022,6);
    rod(parent,wire,[x,6.075,z],[0,5.41,z+.16],.009);
    for(let j=0;j<5;j++)cyl(parent,footing,sign*.27,5.56+j*.027,z,.052,.016,.052,9);
    if(lit){
      const xx=x-sign*.72;
      rod(parent,zinc,[x,4.91,z],[xx,4.89,z],.034);
      box(parent,iron,xx,4.89,z,.49,.18,.255);
      box(parent,lamp,xx,4.794,z,.328,.022,.18);
      billboard(parent,tex.glow,0xffaf57,xx,4.76,z,1.55,1.32,.71);
      pool(parent,tex.pool,0xffa45d,xx,.034,z,8.8,11.5,.31);
      pool(parent,tex.pool,0x8ec9d7,x+sign*.4,.032,z-5,9.0,13.2,.13);
    }
  }
  function forest(parent,seed,n){
    const r=seeded(seed), t=[new T.InstancedMesh(pg,pineMat,n),new T.InstancedMesh(sg,pineMat,n),new T.InstancedMesh(tg,bark,n)];
    for(let i=0;i<n;i++){
      const sign=i%2===0?-1:1, z=(r()-.5)*CHUNK, offset=7+r()**1.5*46, height=3.95+r()**1.35*12.9, width=height*(.15+r()*.12), rot=r()*6.28;
      helper.position.set(sign*offset,-.06,z);helper.rotation.set((r()-.5)*.085,rot,(r()-.5)*.105);helper.scale.set(width,height,width);helper.updateMatrix();
      t[0].setMatrixAt(i,helper.matrix);t[1].setMatrixAt(i,helper.matrix);
      helper.position.y=height*.41;helper.scale.set(height*.42,height*.90,height*.49);helper.updateMatrix();t[2].setMatrixAt(i,helper.matrix);
    }
    for(const o of t){o.computeBoundingSphere();parent.add(o);}
  }
  function rail(parent,cx,z,length,secondary=false){
    const sep=.686;
    plane(parent,gravel,cx,.008,z,secondary?3.11:3.29,length,-Math.PI/2);
    for(const x of [-sep,sep]){
      box(parent,railSide,cx+x,.052,z,.065,.102,length);
      box(parent,railHead,cx+x,.109,z,.079,.022,length);
      box(parent,railSide,cx+x,.027,z,.141,.018,length);
    }
    for(let i=-length/2+.38;i<length/2;i+=.64){
      box(parent,wood,cx,.022,z+i,2.39,.070,.219);
      box(parent,footing,cx-.96,.055,z+i-.035,.38,.024,.112);
      box(parent,snowTop,cx+.974,.057,z+i+.016,.31,.023,.091);
      for(const xx of [-sep,sep]){box(parent,zinc,cx+xx,.068,z+i,.277,.036,.172);for(const a of [-1,1])box(parent,iron,cx+xx+a*.099,.091,z+i,.038,.038,.049);}
    }
  }
  function wireRun(parent,z,span){
    for(let i=0;i<5;i++){
      const a=z-span/2+i*span/5,b=a+span/5,q=t=>5.387-.118*Math.sin(t*Math.PI);
      rod(parent,wire,[.026*Math.cos(i*.7),q(i/5),a],[.026*Math.cos((i+1)*.7),q((i+1)/5),b],.010,5);
      rod(parent,wire,[.39,6.24-.08*Math.sin(i*Math.PI/5),a],[.39,6.24-.08*Math.sin((i+1)*Math.PI/5),b],.008,5);
    }
    for(const f of [-.39,-.22,0,.22,.39]) rod(parent,wire,[.39,6.16,z+span*f],[0,5.28,z+span*f],.004,5);
  }
  for(let i=0;i<4;i++){
    const r=seeded(800+i*145), chunk=group(roots), made=group(chunk);
    plane(made,snow,0,-.010,0,175,CHUNK,-Math.PI/2);
    for(const x of [-2.24,2.24])plane(made,crust,x,.005,0,1.26,CHUNK,-Math.PI/2);
    rail(made,0,0,CHUNK);
    for(let j=0;j<4;j++){
      const z=-36+24*j;pole(made,j%2===0?4.36:-4.76,z,(j+i)%3===0);wireRun(made,z,24);
    }
    for(let j=0;j<86;j++){
      const x=(r()<.5?-1:1)*(2.79+r()**2*13), z=(r()-.5)*CHUNK, w=.08+r()**2*.82;
      box(made,j%5?footing:snowTop,x,.015,z,w,.04+r()*.07,w*(.44+r()*.51)).rotation.y=r()*3.14;
    }
    for(let j=0;j<8;j++){
      const x=(r()>.5?-1:1)*(2.76+r()**2*4.8),z=(r()-.5)*CHUNK;
      pool(made,tex.pool,j%2?0x60acc6:0x7fbbcb,x,.031,z,.9+r()*2.2,2+r()*4,.14);
    }
    for(let j=0;j<14;j++){
      const x=(r()>.55?-1:1)*(3.7+r()*6),z=(r()-.5)*CHUNK;
      for(let k=0;k<3;k++)rod(made,iron,[x,.02,z],[x+(r()-.5)*.24,.14+r()*.37,z+(r()-.5)*.3],.010,5);
    }
    batch(made);forest(chunk,597+i*175,86);sections.push(chunk);
  }
  function station(n){
    const names=['Трамвайное депо № 3','Сосновый разъезд','Пруд','Конечная'];
    const details=['СЛУЖЕБНЫЙ ПУТЬ','07  •  ОСТАНОВКА ПО ТРЕБОВАНИЮ','07  •  ОСТАНОВКА ПО ТРЕБОВАНИЮ','ВЫСАДКА ПАССАЖИРОВ'];
    const root=group(roots,0,0,-STOPS[n]);const s=n===3?-1:1,z=n===0?3:-.4;
    const m=(x,y,zz)=>[x*s,y,zz+z];const faced=s*Math.PI/2;
    const signWidth=n===0?4.62:4.30, signHeight=.70;
    const stationSign=flat(0xe4dfbd,{map:placard(names[n],details[n],'blue',507+n,Math.round(160*signWidth/signHeight))});
    const warn=flat(0xe6cc9e,{map:placard(n===3?'ТУПИК':'ОПАСНО','ВЫСОКОЕ НАПРЯЖЕНИЕ','cream',901+n)});
    const route=flat(0xf0deb3,{map:placard('07','ДЕПО  —  КОНЕЧНАЯ','lamp',79+n)});
    const l=n===0?25: n===1?20:25;
    box(root,footing,...m(3.34,.259,0),3.46,.513,l);
    box(root,snowTop,...m(3.34,.517,0),3.44,.028,l-.062);
    box(root,railSide,...m(1.651,.408,0),.195,.122,l-.11);
    for(let zz=-l/2+.18;zz<l/2;zz+=.58){box(root,footing,...m(1.77,.545,zz),.249,.036,.554); if(zz%2<.7)box(root,zinc,...m(1.68,.523,zz),.084,.039,.108);}
    for(let i=0;i<4;i++)box(root,footing,...m(3.6,.059+i*.117,l/2+.24+(3-i)*.28),2.58,.13,.35);
    const shed= n===2? 1:0;
    const back=group(root);
    for(const zz of [-4.02,4.02]){
      for(const x of [2.46,5.36])box(back,iron,...m(x,1.835,zz),.107,2.63,.105);
      box(back,footing,...m(3.91,1.227,zz),2.87,1.30,.114);
      if(n!==2)plane(back,flat(0x729599,{map:tex.ice,side:T.DoubleSide,opacity:.74,transparent:true,depthWrite:false}),...m(3.91,2.371,zz),2.67,1.23);
    }
    box(back,n===0?wood:footing,...m(5.38,1.276,0),.139,1.45,8.13);
    for(const zz of [-3.46,-1.75,0,1.75,3.46]){
      box(back,iron,...m(5.39,1.88,zz),.12,2.65,.091);
      if(n===1||n===3)box(back,wood,...m(5.31,2.1,zz+.18),.09,.68,.227).rotation.x=(zz%2)*.3;
    }
    const can=box(back,railSide,...m(3.82,3.18,0),3.94,.137,8.79);can.rotation.z=-s*.088;
    const top=box(back,snowTop,...m(3.8,3.259,0),3.88,.052,8.72);top.rotation.z=-s*.088;
    box(back,zinc,...m(1.84,3.35,0),.097,.132,8.84);
    const nameboard=group(root,...m(1.78,2.89,0));nameboard.rotation.y=-faced;
    box(nameboard,iron,0,0,0,signWidth+.12,signHeight+.028,.070);
    plane(nameboard,stationSign,0,0,.036,signWidth,signHeight);
    plane(nameboard,stationSign,0,0,-.036,signWidth,signHeight,0,Math.PI);
    for(const zz of [-1.56,1.56])box(back,iron,...m(1.81,3.286,zz),.065,.084,.074);
    for(const zz of [-3,3]){
      for(const delta of [-.64,.64]){
        box(root,iron,...m(4.66,.788,zz+delta),.44,.462,.083);
        box(root,iron,...m(4.839,1.06,zz+delta),.05,.501,.048);
      }
      for(let i=0;i<3;i++)box(root,wood,...m(4.67-(i-1)*.137,.993,zz),.127,.065,1.69);
      for(let i=0;i<2;i++)box(root,wood,...m(4.845,1.214+i*.131,zz),.074,.099,1.69);
    }
    const stationGlow=[];
    for(const zz of [-3.34,3.34]){
      box(root,iron,...m(3.10,3.151,zz),.595,.10,.225);
      box(root,lamp,...m(3.10,3.086,zz),.49,.032,.167);
      stationGlow.push(billboard(root,tex.glow,0xffb573,...m(3.1,3.073,zz),1.55,1.40,.60));
      pool(root,tex.pool,0xffa956,...m(3.47,.552,zz),3.76,5.90,.37);
      pool(root,tex.pool,0xffa549,...m(1.35,.032,zz),2.52,7.9,.24);
    }
    for(const zz of [-8.8,8.8]){
      pole(root,...[s*4.822,zz+z],true);
      const routeBoard=group(root,...m(2.713,2.427,zz));routeBoard.rotation.y=-faced;
      box(root,iron,...m(2.713,1.397,zz),.044,1.75,.056);
      box(routeBoard,iron,0,0,0,.879,.331,.060);
      plane(routeBoard,route,0,0,.031,.851,.303);
      plane(routeBoard,route,0,0,-.031,.851,.303,0,Math.PI);
    }
    box(root,iron,...m(4.768,1.16,-6.9),.49,1.26,.58);
    box(root,zinc,...m(4.505,1.16,-6.9),.045,1.09,.511);plane(root,warn,...m(4.474,1.36,-6.9),.40,.203,0,-faced);
    const sig=group(root,...m(-2.38,0,n===0?-18:-16));
    const sigZ=n===3?1:-1;
    cyl(sig,zinc,0,1.64,0,.050,3.28,.058,8);rounded(sig,iron,0,2.895,0,.403,.908,.288,.129);
    let signalFx=[];
    for(const [yy,col,material] of [[3.12,0xff4f3e,signalRed],[2.70,0x8deed0,green]]){
      const fixture=group(sig,0,yy,-sigZ*.16);fixture.userData.live=true;
      const lens=cyl(fixture,material,0,0,-sigZ*.024,.091,.022,.091,14);lens.rotation.x=Math.PI/2;
      const flare=billboard(fixture,tex.glow,col,0,0,-sigZ*.055,1.12,1.12,.59);signalFx.push(fixture);
      const cap=box(sig,iron,0,yy+.105,-sigZ*.238,.234,.029,.252);
    }
    if(n===0){
      const second=group(root);
      rail(second,-7.35,1.6,49,true);
      const masonry=solid(0x58686e,{map:repeat(tex.stone,4,2),roughness:.87});
      for(const [x,zz,w,h,d] of [[-10.8,17,8.25,4.85,1],[-15.41,11.7,.66,5.5,12],[-10.65,5.92,9.2,1.05,.7],[-8.6,17.45,1.11,5.65,1.4],[-13.52,16.8,1.01,5.82,1.45],[-13.75,15.2,.81,8.34,.93]])box(root,masonry,x,h/2,zz,w,h,d);
      for(const x of [-13.7,-9.1]){box(root,wood,x,2.7,16.4,.110,2.35,1.465);box(root,dark,x,3.2,16.35,1.48,1.23,.08);for(const zz of [-.39,.0,.39])box(root,zinc,x+zz,3.2,16.26,.033,1.23,.034);}
      pole(root,-6.28,-5.9,true);pole(root,6.64,17.60,true);
      for(const x of [-5.5,-9.15])for(const yy of [1.27,1.71])rod(root,iron,[x,yy,14.2],[x-6.7,yy,2.1],.035);
      pool(root,tex.pool,0x67b8cf,-6.6,.031,-12.7,11,19.4,.33);
      pool(root,tex.pool,0x64cde7,-4.11,.032,8.8,8.79,20.8,.23);
    }
    if(n===2){
      plane(root,iceMat,14.5,-.006,0,21,41,-Math.PI/2);
      plane(root,shimmer,14.5,.007,0,21,41,-Math.PI/2);
      for(const zz of [-13.4,-9.4,-4.4,1.7,9.9,15.5]){
        box(root,wood,7.3,.75,zz,.12,1.5,.125);
        if(zz<15)rod(root,iron,[7.3,.91,zz],[7.3,.84,zz+4.1],.023);
      }
      box(root,wood,13.7,.17,-9,6.24,.27,1.39);
      for(const x of [10.70,16.36])for(const zz of [-9.62,-8.38])box(root,wood,x,.33,zz,.16,.66,.15);
      pool(root,tex.pool,0x75bbcf,12.42,.021,-5,14.80,26,.22);
    }
    if(n===3){
      box(root,footing,-5.9,1.45,7.6,5.5,2.9,4.8);box(root,railSide,-5.9,2.98,7.6,5.85,.22,5.12);
      box(root,dark,-3.144,1.72,7.48,.087,1.00,1.69);box(root,zinc,-3.078,1.72,7.48,.048,.95,.04);
      const warning=group(root,-3.15,2.54,7.45);warning.rotation.y=Math.PI/2;
      box(warning,iron,0,0,.012,.861,.283,.024);
      plane(warning,warn,0,0,.025,.83,.259);
      for(let f=0;f<10;f++)box(root,zinc,-5.55-f*.88,.82,14.9,.067,1.63,.067);
      for(const yy of [.64,1.49])box(root,iron,-10.41,yy,14.9,9.79,.023,.021);
    }
    batch(root);return {root,signalFx,stationGlow};
  }
  const stations=STOPS.map((x,n)=>station(n));
  function update(distance,menu,signal) {
    const base=Math.floor(-distance/CHUNK+.5);
    for(let j=base-1;j<=base+2;j++)sections[(j%4+4)%4].position.z=j*CHUNK;
    for(let n=0;n<stations.length;n++){
      const {root,signalFx}=stations[n];root.visible=menu?n===0:Math.abs(distance-STOPS[n])<135;
      const stop=signal==='red'||signal==='stop'||signal==='danger'||(menu&&n===0);
      signalFx[0].visible=stop;signalFx[1].visible=!stop;
    }
  }
  return {update,stations};
}
