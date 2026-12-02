import * as T from 'three';
import {art, placard, seeded} from './world-textures.js';
import {batch, billboard, box, cyl, flat, group, mesh, plane, pool, rod, rounded, solid} from './world-mesh.js';

const HALF=9.68;
function sheet(map,color=0xffffff,props={}) {return solid(color,{map,...props});}
function lightMaterial(color,emissive,intensity){return solid(color,{emissive,emissiveIntensity:intensity,roughness:.64});}
export function buildTram(scene, tex){
  const root=group(scene), body=group(root), outside=group(body), inside=group(body), effects=group(root);
  const red=sheet(tex.red,0xffcbb4,{roughness:.49,metalness:.15}), cream=sheet(tex.cream,0xffedcc,{roughness:.54,metalness:.08});
  const roof=sheet(tex.roof,0x8d9b9d,{roughness:.52}), steel=sheet(tex.steel,0xa4aca6,{metalness:.43,roughness:.45});
  const running=solid(0x222b2b,{roughness:.67,metalness:.34}), black=solid(0x111818), rubber=solid(0x181c1a), ledge=solid(0x2b2820,{metalness:.39});
  const yellow=lightMaterial(0xc4a26d,0x694013,.15), wood=sheet(tex.wood,0xcbac92,{roughness:.67}), floor=sheet(tex.steel,0x5d6767,{roughness:.86});
  const green=sheet(tex.green,0xe8edde,{roughness:.60,emissive:0x806a44,emissiveIntensity:.09,emissiveMap:tex.green});
  const interiorCream=sheet(tex.cream,0xc9bc96,{emissive:0x875833,emissiveIntensity:.14,emissiveMap:tex.cream});
  const bench=sheet(tex.fabric,0xc4907b,{roughness:1,emissive:0x5c2e24,emissiveIntensity:.12,emissiveMap:tex.fabric});
  const lamp=lightMaterial(0xffdeb1,0xffa54d,2.3), fixtureOff=lightMaterial(0x6b6757,0x433828,.1);
  const brake=lightMaterial(0xf6522c,0xf43b16,2.3), bright=lightMaterial(0xffefd8,0xffdfac,4.1);
  const bulbs=[], cabinPools=[], needles=[];
  const gl=(warm=false)=>flat(warm?0xf5ce96:0xc9f3f6,{map:warm?tex.warmGlass:tex.ice,side:T.DoubleSide,transparent:true,opacity:warm?.76:.76,depthWrite:false});
  const warmGlass=gl(true), ice=gl();
  const frostRim=art(384,100,(g,w,h)=>{const r=seeded(1953);for(let i=0;i<980;i++){const x=r()*w,y=r()**3*h,d=r()**2*7+.45;g.fillStyle=`rgba(222,241,245,${(.08+r()*.36).toFixed(3)})`;g.fillRect(x,h-y,d,d*.36);}});
  const snowTrim=flat(0xcce6e5,{map:frostRim,transparent:true,depthWrite:false,opacity:.68,side:T.DoubleSide});
  const gaugeFace=new T.CircleGeometry(.133,24), dashGauge=flat(0xdcb585,{map:tex.gauge});
  const buttonColors=[brake,lamp,yellow,green,brake,yellow];
  const note=flat(0xd8c9ac,{map:placard('ПАМЯТКА','НЕ ПОКИДАТЬ КАБИНУ НА ХОДУ')}), office=flat(0xddd4b8,{map:placard('СЛУЖЕБНАЯ','ПРОХОД ЗАПРЕЩЁН','blue')});
  const fare=flat(0xefe0be,{map:placard('ОБИЛЕЧИВАНИЕ','ПРОСЬБА СОХРАНЯТЬ БИЛЕТ')}), call=flat(0xefceb4,{map:placard('ПО ТРЕБОВАНИЮ','ТРАМВАЙНОЕ ДЕПО № 3','lamp',91,856)});
  const fleet=flat(0xf3d0a5,{map:placard(' 071 ', '', 'cream')}), route=flat(0xffe0a1,{map:placard('7','','lamp',91,135)});
  const windshieldRubber=solid(0x232520,{roughness:.91});
  function sidePlane(parent,mat,side,y,z,w,h,dx=1.299){const p=plane(parent,mat,side*dx,y,z,w,h,0,side*Math.PI/2);return p;}
  function sideWindow(side,z,w,kind='salon'){
    const s=outside;const cy=2.43,h=.98;
    for(const p of [-1,1]) box(s,cream,side*1.287,cy,z+p*(w/2+.037),.105,h+.092,.083);
    for(const p of [-1,1]) box(s,steel,side*1.324,cy+p*(h/2+.005),z,.065,.038,w+.091);
    for(const p of [-1,1]) box(s,windshieldRubber,side*1.301,cy,z+p*(w/2-.003),.058,h,.021);
    box(s,windshieldRubber,side*1.314,cy-h/2,z,.058,.025,w);
    if(kind==='salon'){
      box(s,steel,side*1.310,cy+.245,z,.038,.036,w);
      box(s,steel,side*1.306,cy+.367,z+w*.13,.032,.229,.035);
      box(s,steel,side*1.326,cy+.255,z+w*.31,.042,.055,.113);
    }
    sidePlane(s,kind==='cab'?ice:warmGlass,side,cy,z,w,h,1.317);
    sidePlane(s,snowTrim,side,cy-.39,z,w,.23,1.328);
  }
  function longSide(side){
    const sections=[[-9.23,-6.93],[-6.93,-6.07],[-4.66,4.66],[6.07,6.93],[6.93,9.23]];
    for(const [a,b] of sections){const z=(a+b)/2,d=b-a;box(outside,red,side*1.24,1.21,z,.17,.84,d);box(outside,cream,side*1.262,1.78,z,.153,.310,d);box(outside,steel,side*1.315,1.647,z,.044,.035,d);}
    box(outside,cream,side*1.263,3.01,0,.135,.244,18.48);
    box(outside,red,side*1.293,3.139,0,.074,.091,18.46);
    box(outside,steel,side*1.321,3.143,0,.045,.029,18.47);
    box(outside,red,side*1.268,.852,0,.164,.126,18.42);
    const columns=[-9.18,-7.52,-6.89,-6.09,-4.65,-3.00,-1.50,-.07,1.50,3.00,4.65,6.09,6.89,7.52,9.18];
    for(const z of columns){box(outside,cream,side*1.256,2.42,z,.144,1.1,(z===-.07)?.19:.107);box(inside,interiorCream,side*1.159,2.42,z,.061,1.12,.129);}
    const widths=[[-8.36,1.55,'cab'],[-7.21,.49,'cab'],[-6.50,.68,'cab'],[-3.83,1.54],[-2.25,1.37],[-.79,1.3],[.70,1.4],[2.25,1.37],[3.82,1.55],[6.50,.68,'cab'],[7.21,.49,'cab'],[8.36,1.55,'cab']];
    for(const [z,w,kind] of widths) sideWindow(side,z,w,kind);
    for(const [a,b] of [[-9.17,-6.12],[-4.66,4.66],[6.12,9.17]]) {
      box(inside,green,side*1.164,1.275,(a+b)/2,.08,.872,b-a);
      box(inside,wood,side*1.144,1.866,(a+b)/2,.114,.073,b-a);
      box(inside,interiorCream,side*1.172,2.99,(a+b)/2,.104,.218,b-a);
    }
    for(const z of [-7.45,0,7.45]){sidePlane(outside,fleet,side,1.285,z,.50,.157,1.331);}
    for(const z of [-8.85,-7.71,-4.31,-3.52,-1.72,1.72,3.52,4.31,7.71,8.85]) for(const y of [.926,1.60,3.09]){
      const o=cyl(outside,steel,side*1.333,y,z,.011,.008,.011,6);o.rotation.z=Math.PI/2;
    }
    for(const z of [-5.37,5.37]){
      for(const yy of [.753,.904]) box(outside,running,side*1.247,yy,z,.28,.057,1.40);
      for(const a of [-1,1]){
        box(outside,rubber,side*1.292,1.85,z+a*.733,.127,2.16,.061);
        box(outside,steel,side*1.315,2.899,z+a*.70,.084,.062,.062);
        const zz=z+a*.73;rod(inside,yellow,[side*1.048,1.02,zz],[side*1.048,2.76,zz],.031);
      }
      box(outside,cream,side*1.266,2.996,z,.153,.220,1.55);
      box(inside,black,side*1.069,.831,z,.30,.124,1.40);
      box(inside,steel,side*1.19,.817,z,.28,.066,1.39);
    }
  }
  longSide(-1);longSide(1);
  box(outside,roof,0,.739,0,2.49,.172,18.86);
  box(outside,red,0,.63,0,2.30,.13,18.67);
  box(inside,floor,0,.853,0,2.42,.061,18.6);
  box(inside,rubber,0,.891,0,.70,.013,18.4);
  for(const dx of [-.345,.345]){box(inside,steel,dx,.903,0,.021,.012,18.29);}
  for(const z of [-7.21,0,7.21])for(const xx of [-.227,.227])box(inside,steel,xx,.902,z,.445,.014,.056);
  for(const z of [-7.25,-5.97,5.97,7.25]){
    box(outside,running,0,.403,z,1.92,.25,.45);
    const axle=cyl(outside,steel,0,.370,z,.10,1.78,.10,10);axle.rotation.z=Math.PI/2;
    for(const x of [-.682,.682]){
      for(const [rad,ww,mat,offset] of [[.359,.157,running,0],[.324,.077,steel,.054],[.212,.045,red,.096],[.099,.063,steel,.112]]){
        const o=cyl(outside,mat,x+Math.sign(x)*offset,.380,z,rad,ww,rad,16);o.rotation.z=Math.PI/2;
      }
    }
  }
  for(const a of [-1,1]){
    box(outside,running,a*.897,.511,0,.26,.37,3.88);
    for(const z of [-2.89,2.89]){box(outside,running,a*.889,.533,z,.39,.407,.74);box(outside,steel,a*1.093,.54,z,.02,.262,.521);for(let i=-3;i<=3;i++)box(outside,black,a*1.105,.536+i*.033,z,.017,.008,.445);}
  }
  // Cross-section of the rolled, rounded tram roof, sampled into one real shell.
  {
    const v=[],uv=[],ix=[],z0=-9.77,z1=9.77;const rows=24,cols=14;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const z=z0+(z1-z0)*j/rows,a=Math.PI*i/cols, tip=Math.max(0,(Math.abs(z)-8.93)/.84), taper=1-.13*tip*tip;
      v.push(Math.cos(a)*1.343*taper,3.12+Math.sin(a)*.450-.105*tip,z);uv.push(i/cols*2,j/rows*7);
    }
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const c=j*(cols+1)+i;ix.push(c,c+1,c+cols+1,c+1,c+cols+2,c+cols+1);}
    const g=new T.BufferGeometry();g.setIndex(ix);g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
    const r=roof.clone();r.side=T.DoubleSide;r.map=tex.roof.clone();r.map.wrapS=r.map.wrapT=T.RepeatWrapping;r.map.needsUpdate=true;mesh(outside,g,r);
    for(let z of [-7.1,-3.7,2.92,6.9]){box(outside,roof,0,3.56,z,1.22,.15,.32);box(outside,steel,0,3.637,z,1.15,.011,.26);}
    for(const x of [-.91,.91])box(outside,steel,x,3.32,0,.026,.037,18.44);
    box(inside,interiorCream,0,3.159,0,2.35,.119,18.53);
    for(const x of [-1.088,1.088])box(inside,steel,x,3.084,0,.033,.032,18.51);
  }
  for(const direction of [-1,1]){
    const face=group(outside,0,0,direction*HALF);if(direction===-1)face.rotation.y=Math.PI;
    // The nose is made of three faceted steel panels. All glass openings are physical gaps.
    const panels=[{x:0,z:.072,w:1.530,a:0},{x:-.978,z:-.166,w:.628,a:-.57},{x:.978,z:-.166,w:.628,a:.57}];
    for(const {x,z,w,a} of panels){
      const p=group(face,x,0,z);p.rotation.y=a;
      rounded(p,red,0,1.292,0,w+.037,.942,.135,.065);
      box(p,cream,0,1.842,.008,w+.026,.245,.129);
      box(p,steel,0,1.738,.079,w+.032,.022,.033);
      box(p,cream,0,2.984,.005,w+.028,.247,.130);
      box(p,steel,0,2.875,.07,w,.022,.033);
      for(const side of [-1,1])box(p,cream,side*(w*.5-.015),2.42,.008,.079,.962,.154);
      if(x===0)box(p,steel,0,2.42,.053,.048,.938,.078);
      plane(p,ice,0,2.398,.064,w-.075,.964);
      plane(p,snowTrim,0,1.993,.080,w-.075,.181);
    }
    rounded(face,cream,0,3.168,.02,2.16,.350,.244,.175);
    const display=group(face,0,3.153,.161);
    rounded(display,black,0,0,0,1.557,.286,.052,.047);
    plane(display,call,-.125,0,.027,1.10,.206);
    plane(display,route,.585,0,.027,.174,.206);
    rounded(face,running,0,.805,.004,2.41,.182,.404,.077);
    rounded(face,steel,0,.859,.224,2.16,.073,.035,.029);
    rounded(face,cream,0,1.264,.148,.620,.246,.057,.066);
    plane(face,fleet,0,1.254,.180,.454,.148);
    box(face,running,0,.564,.348,.458,.144,.390);
    const eye=cyl(face,steel,0,.57,.572,.106,.060,.106,12);eye.rotation.x=Math.PI/2;
    for(const x of [-.54,.54]) {
      rod(face,steel,[x,1.973,.110],[x*.77,2.618,.106],.014);
      rod(face,black,[x*.77-.19,2.578,.105],[x*.77+.21,2.674,.105],.023);
    }
    for(const side of [-1,1]) {
      const x=side*.865;
      const rim=cyl(face,steel,x,1.474,.129,.155,.105,.155,20);rim.rotation.x=Math.PI/2;
      const lens=cyl(face,direction===-1?lamp:brake,x,1.473,.190,.123,.027,.123,20);lens.rotation.x=Math.PI/2;
      billboard(face,tex.glow,direction===-1?0xffaf58:0xff4029,x,1.474,.239,1.10,1.10,.46);
      const tail=cyl(face,direction===-1?brake:bright,side*.955,1.158,.103,.052,.050,.052,12);tail.rotation.x=Math.PI/2;
      for(let j=0;j<3;j++) box(face,black,side*.486,1.105+j*.039,.160,.217,.010,.022);
    }
    const centralRim=cyl(face,steel,0,1.604,.165,.272,.131,.272,24);centralRim.rotation.x=Math.PI/2;
    const darkRing=cyl(face,black,0,1.604,.232,.225,.052,.225,24);darkRing.rotation.x=Math.PI/2;
    const head=cyl(face,bright,0,1.604,.272,.196,.044,.196,24);head.rotation.x=Math.PI/2;head.userData.live=true;
    const lampGlow=billboard(face,tex.glow,0xffca8a,0,1.604,.315,2.32,2.32,.82);bulbs.push({lampGlow,head});
    if(direction===-1){
      const l=pool(effects,tex.pool,0xff9a41,0,.049,direction*(HALF+3.4),6.4,10.4,.58);
      l.rotation.z=.06;
      pool(effects,tex.pool,0xffbf77,0,.059,direction*(HALF+1.83),3.7,6.1,.57);
      pool(effects,tex.pool,0x000006,0,.031,0,4.7,22.5,.79,false);
    }
    // Mirror/bracket and enamel low-front beading.
    rod(face,steel,[1.200,2.434,-.31],[1.446,2.435,-.065],.026);
    rounded(face,black,1.455,2.478,-.048,.185,.290,.088,.055);
    rounded(face,steel,1.455,2.478,-.103,.150,.24,.023,.045);
  }
  const warmAir=[];
  for(const z of [-8.75,-5.30,-1.6,1.6,5.3,8.75]){
    const size=Math.abs(z)>8?.62:1.48;
    rounded(inside,green,0,3.047,z-.02,.34,.074,size+.13,.037);
    const lit=box(inside,lamp,0,2.997,z,.239,.046,size);bulbs.push({lit});lit.userData.live=true;
    const glow=billboard(inside,tex.glow,0xffa853,0,2.975,z,size+1.05,.91,.30);warmAir.push(glow);
  }
  for(const s of [-1,1]){
    const z=s*7.13;
    for(const x of [-.875,.875]){
      box(inside,green,x,1.389,z,.596,1.001,.088);
      box(inside,interiorCream,x,2.969,z,.590,.18,.088);
      box(inside,steel,x,1.920,z,.58,.042,.126);
      plane(inside,ice,x,2.427,z,.54,1.003);
    }
    box(inside,green,0,1.391,z,1.18,1.02,.105);
    box(inside,green,0,2.832,z,1.18,.535,.111);
    box(inside,green,0,2.24,z,.070,1.59,.095);
    for(const x of [-.557,.557])box(inside,green,x,2.38,z,.073,1.34,.095);
    plane(inside,ice,0,2.254,z,.99,.673);
    plane(inside,office,0,2.779,z-s*.058,.600,.182,0,s===1?Math.PI:0);
    for(const x of [-.082,.082])rod(inside,yellow,[x,1.43,z+s*.067],[x,1.62,z+s*.067],.020);
    const cab=group(inside,0,0,s*9.44);if(s===1)cab.rotation.y=Math.PI;
    rounded(cab,green,0,1.435,.247,2.355,.580,.540,.122);
    const dash=group(cab,0,1.75,.32);dash.rotation.x=.17;
    rounded(dash,steel,0,-.053,.005,2.23,.073,.652,.033);
    box(dash,green,0,0,0,2.20,.109,.63);
    const surface=group(dash,0,.109/2,0);
    const insert=group(surface,-.21,.016,-.02);insert.rotation.x=-Math.PI/2;
    rounded(insert,black,0,0,0,1.23,.52,.032,.035);
    for(const x of [-.328,.328]){
      const gauge=group(insert,x,.075,.016);
      const ring=cyl(gauge,steel,0,0,.023,.143,.046,.143,24);ring.rotation.x=Math.PI/2;
      mesh(gauge,gaugeFace,dashGauge,0,0,.048);
      const hub=cyl(gauge,black,0,0,.061,.015,.016,.015,12);hub.rotation.x=Math.PI/2;
      const needle=group(gauge,0,0,.057);needle.userData.live=true;box(needle,brake,0,.052,0,.009,.105,.008);needle.rotation.z=2.19;needles.push(needle);
    }
    for(let i=0;i<6;i++){
      const x=-.283+i*.113;box(insert,steel,x,-.175,.025,.064,.048,.018);
      const btn=cyl(insert,buttonColors[i],x,-.175,.046,.019,.024,.016,12);btn.rotation.x=Math.PI/2;
    }
    for(const x of [-.945,.945]){
      box(surface,black,x,.013,-.105,.18,.026,.230);
      for(let i=-2;i<=2;i++)box(surface,steel,x,.030,-.105+i*.034,.148,.008,.010);
    }
    const control=group(surface,.64,0,.095);cyl(control,steel,0,.0275,0,.093,.055,.104,12);
    rod(control,steel,[0,.05,0],[.066,.210,.070],.025,10);rounded(control,black,.075,.222,.083,.128,.069,.071,.031);
    const emergency=group(surface,-.95,0,.159);cyl(emergency,yellow,0,.018,0,.070,.036,.084,12);cyl(emergency,brake,0,.068,0,.045,.065,.043,12);
    box(cab,wood,.804,1.531,.60,.283,.235,.136);
    box(surface,steel,.645,.005,-.185,.40,.010,.144);
    plane(surface,note,.645,.011,-.185,.38,.124,-Math.PI/2);
    for(const x of [-.67,.67])box(cab,black,x,.921,.268,.319,.032,.487);
    for(const x of [-.15,.24])box(cab,steel,x,.96,-.053,.17,.045,.225).rotation.x=.25;
    const seat=group(cab,-.18,.911,1.414);
    cyl(seat,running,0,.162,0,.091,.325,.13,10);rounded(seat,bench,0,.326,.01,.45,.099,.40,.047);
    rounded(seat,bench,0,.57,.187,.452,.442,.091,.081).rotation.x=.085;
  }
  for(const z of [-4.16,-2.65,-1.12,1.12,2.65,4.16])for(const side of [-1,1]){
    const p=group(inside,side*.86,0,z);p.rotation.y=side*Math.PI/2;
    for(const x of [-.36,.36]){
      rod(p,steel,[x,.905,.095],[x,1.321,.102],.027);
      rod(p,steel,[x,1.25,.091],[x,1.805,.292],.027);
    }
    rounded(p,bench,0,1.374,-.015,.976,.179,.475,.083);
    const back=rounded(p,bench,0,1.627,.219,.970,.390,.117,.074);back.rotation.x=.138;
    rod(p,yellow,[-.47,1.45,-.187],[-.47,1.671,.132],.027);
    rod(p,yellow,[.47,1.45,-.187],[.47,1.671,.132],.027);
  }
  for(const z of [-6.26,-4.51,-.26,.26,4.51,6.26]){
    rod(inside,yellow,[.325,.89,z],[.325,3.075,z],.029);
    cyl(inside,steel,.325,.915,z,.06,.028,.06,10);
    cyl(inside,steel,.325,3.055,z,.058,.035,.058,10);
  }
  for(const x of [-.52,.52]){
    rod(inside,steel,[x,2.868,-6.81],[x,2.868,6.81],.022);
    for(let z=-6.3;z<6.44;z+=.67){
      const handle=new T.TorusGeometry(.087,.010,5,10);
      mesh(inside,handle,yellow,x,2.734,z).rotation.y=(Math.round(z*2)%3)*.34;
      box(inside,black,x,2.835,z,.020,.079,.024);
    }
  }
  for(const side of [-1,1]) for(const end of [-1,1]){
    const fareMount=group(inside,side*1.124,0,end*6.5);fareMount.rotation.y=-side*Math.PI/2;
    box(fareMount,steel,0,1.581,.005,.548,.184,.010);
    plane(fareMount,fare,0,1.581,.011,.523,.164);
    rounded(fareMount,green,0,1.31,.065,.188,.237,.13,.031);
    box(fareMount,black,0,1.327,.131,.125,.024,.004);
  }
  for(const side of [-1,1]){
    pool(effects,tex.pool,0xffa34d,side*2.06,.047,-2.2,4.9,14.4,.36);
    pool(effects,tex.pool,0xffa34d,side*2.07,.046,4.9,3.8,7.4,.29);
    // Actual lit ledges, not glowing rectangles painted on the outside of the car.
    for(const z of [-8.36,-6.50,-3.83,-2.25,-.79,.70,2.25,3.82,6.50,8.36]){
      const p=sidePlane(outside,flat(0xffb964,{map:tex.glow,transparent:true,depthWrite:false,opacity:.12,blending:T.AdditiveBlending}),side,2.39,z,1.59,.99,1.309);cabinPools.push(p);
    }
  }
  const doors={front:[],rear:[]};
  for(const s of [-1,1]) for(const side of [-1,1]) for(const dir of [-1,1]){
    const p=group(root,side*1.275,0,s*5.365+dir*.347);p.userData.live=true;
    box(p,red,0,1.283,0,.120,.885,.684);
    box(p,cream,0,1.803,0,.124,.230,.680);
    box(p,cream,0,2.847,0,.125,.244,.680);
    for(const z of [-.318,.318]){box(p,cream,0,2.321,z,.129,.869,.062);box(p,rubber,side*.003,2.320,z*.881,.108,.847,.025);}
    box(p,rubber,0,2.742,0,.105,.035,.612);box(p,rubber,0,1.913,0,.105,.029,.612);
    sidePlane(p,warmGlass,side,2.327,0,.575,.820,.033);
    box(p,green,-side*.069,1.295,0,.026,.868,.655);
    box(p,steel,side*.074,1.644,0,.026,.037,.669);
    box(p,steel,-side*.081,1.748,-dir*.251,.043,.209,.045);
    box(p,yellow,-side*.106,1.746,-dir*.251,.024,.153,.024);
    batch(p);
    doors[s<0?'front':'rear'].push({o:p,z:p.position.z,dir,side});
  }
  // Current collector and insulated springs.
  box(outside,running,0,3.610,-.10,1.05,.166,2.22);
  for(const x of [-.32,.32])for(const z of [-.77,.66])for(let i=0;i<4;i++)cyl(outside,steel,x,3.718+i*.041,z,.084,.025,.084,12);
  for(const x of [-.244,.244]){
    for(const side of [-1,1]){
      rod(outside,steel,[x,3.885,-.09],[x,4.565,side*.784],.050);
      rod(outside,steel,[x,4.565,side*.784],[x,5.26,.028],.039);
    }
    rod(outside,running,[x,3.90,-.66],[x,4.21,-.435],.072);
  }
  for(const z of [-.789,.789])rod(outside,steel,[-.32,4.559,z],[.32,4.559,z],.035);
  box(outside,running,0,5.272,.029,1.431,.109,.228);
  box(outside,steel,0,5.345,.028,1.30,.031,.167);
  batch(outside);batch(inside);
  return {root,body,effects,needles,doors,cabinPools,warmAir,bulbs,lamp,fixtureOff,bright,brake};
}
