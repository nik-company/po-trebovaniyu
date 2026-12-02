import * as T from 'three';
import {group,mesh,solid} from './world-mesh.js';

export const CREW_STATIONS={
  'driver-front':{x:-.17,z:-8.37,yaw:0,pitch:-.137},
  'driver-rear':{x:.17,z:8.37,yaw:Math.PI,pitch:-.137},
  // Look diagonally between the platform door and the aisle, with both conductors on the clear side of the grab poles.
  'conductor-front':{x:-.22,z:-6.48,yaw:-2.69,pitch:-.061},
  'conductor-rear':{x:-.23,z:6.49,yaw:.40,pitch:-.061},
};

const uniforms={
  'driver-front':{coat:0x428fca,trim:0x183853,band:0xd3b16b,skin:0xf4bea2,hair:0x332b27,size:1.02,width:1.06,driver:true,moustache:true},
  'driver-rear':{coat:0xad6254,trim:0x523230,band:0xe9bf83,skin:0xc18562,hair:0x2e2520,size:.99,width:1.01,driver:true},
  'conductor-front':{coat:0xe6a046,trim:0x62402e,band:0xf8db96,skin:0xf1b591,hair:0x683a28,size:.95,width:.94},
  'conductor-rear':{coat:0x5fa480,trim:0x26493c,band:0xc4d3ab,skin:0xd89a72,hair:0x32282b,size:1,width:.97},
};
const clamp=T.MathUtils.clamp, lerp=T.MathUtils.lerp;
const floor=.904, dark=0x302d2a, sole=0x24242a, shirt=0xe6d6b1;
const sphere=new T.SphereGeometry(.5,12,8), box=new T.BoxGeometry(1,1,1);
const sleeve=new T.CylinderGeometry(.53,.43,1,10), coat=new T.CylinderGeometry(.53,.45,1,12);

// Bake the uniform colors and details into one textured draw per moving segment.
function tailor(parent,material){
  const points=[],normals=[],uvs=[],colors=[];
  const obj=new T.Object3D(), normal=new T.Matrix3(), v=new T.Vector3(), color=new T.Color();
  function add(geo,tint,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.set(rx,ry,rz);obj.updateMatrix();
    const {position,normal:n,uv}=geo.attributes, ix=geo.index;
    normal.getNormalMatrix(obj.matrix);color.setHex(tint);
    for(let k=0;k<ix.count;k++){
      const i=ix.getX(k);
      v.fromBufferAttribute(position,i).applyMatrix4(obj.matrix);points.push(v.x,v.y,v.z);
      v.fromBufferAttribute(n,i).applyNormalMatrix(normal);normals.push(v.x,v.y,v.z);
      uvs.push(uv.getX(i),uv.getY(i));colors.push(color.r,color.g,color.b);
    }
  }
  return {
    round:(...args)=>add(sphere,...args), block:(...args)=>add(box,...args),
    taper:(...args)=>add(sleeve,...args), jacket:(...args)=>add(coat,...args),
    finish(){
      const g=new T.BufferGeometry();
      for(const [name,data,count] of [['position',points,3],['normal',normals,3],['uv',uvs,2],['color',colors,3]]){
        g.setAttribute(name,new T.Float32BufferAttribute(data,count));
      }
      g.computeBoundingSphere();mesh(parent,g,material);
    },
  };
}

function uniformModel(material,role){
  const u=uniforms[role], root=new T.Group(), rig=group(root), upper=group(rig), head=group(upper,0,1.49,-.014);
  root.scale.set(u.width,u.size,u.width);
  // The face, visor, jacket opening and toes all point down local -Z, just like the camera.
  const body=tailor(upper,material);
  body.round(u.trim,0,.836,.008,.324,.243,.204);
  body.jacket(u.coat,0,1.135,.006,.407,.516,.282);
  body.round(u.coat,0,1.332,.004,.432,.159,.271);
  body.taper(u.trim,0,.916,.006,.385,.045,.265);
  body.taper(u.skin,0,1.432,-.009,.116,.134,.112);
  body.block(shirt,0,1.331,-.122,.092,.108,.025);
  body.block(u.trim,0,1.098,-.130,.024,.354,.019);
  for(const s of [-1,1]){
    body.block(u.trim,s*.070,1.305,-.125,.059,.146,.025,.11,0,s*.34);
    body.block(u.band,s*.179,1.394,.011,.084,.020,.098,0,0,-s*.22);
    body.block(u.trim,s*.107,1.089,-.111,.095,.019,.023,0,s*.26,s*.08);
  }
  for(let i=0;i<4;i++)body.round(u.band,-.014,1.022+i*.058,-.146,.018,.016,.011);
  body.block(u.band,.11,1.262,-.125,.070,.026,.016,0,.28);
  if(!u.driver){
    // Cross-body ticket satchel and shoulder strap.
    body.block(u.trim,0,1.183,-.147,.044,.437,.023,.03,0,-.55);
    body.round(u.trim,-.186,.981,-.042,.153,.235,.205,0,0,-.12);
    body.block(u.band,-.206,1.019,-.141,.045,.027,.018);
  }
  body.finish();

  const face=tailor(head,material);
  face.round(u.hair,0,.088,.031,.235,.239,.214);
  face.round(u.skin,0,.074,-.029,.211,.249,.192);
  for(const s of [-1,1]){
    face.round(u.skin,s*.106,.063,-.020,.043,.069,.042);
    face.round(u.hair,s*.097,.108,.003,.029,.071,.074);
    face.round(shirt,s*.043,.092,-.116,.047,.020,.018,0,s*.28);
    face.round(dark,s*.043,.091,-.124,.017,.016,.010);
    face.block(u.hair,s*.043,.111,-.119,.043,.010,.010,0,s*.28,s*.08);
  }
  face.round(u.skin,0,.053,-.119,.048,.063,.064,-.27);
  face.round(u.moustache?u.hair:0x995f56,0,.014,-.113,u.moustache?.091:.058,u.moustache?.027:.011,.019);
  if(role==='conductor-rear')face.round(u.hair,0,.011,.123,.116,.098,.108);
  // Driver caps have a high crown; conductor caps are a softer, lower cut.
  face.taper(u.trim,0,.179,.011,u.driver?.246:.235,.066,.243);
  face.round(u.coat,0,.214,.011,u.driver?.280:.270,u.driver?.095:.080,.272);
  face.taper(u.band,0,.184,.011,.258,.013,.255);
  face.round(u.trim,0,.164,-.103,.252,.030,.149,-.17);
  face.round(u.band,0,.209,-.121,.032,.034,.013);
  face.finish();

  const arms=[],legs=[];
  for(const s of [-1,1]){
    const shoulder=group(upper,s*.201,1.331,.012),elbow=group(shoulder,0,-.263,0);
    const arm=tailor(shoulder,material);
    arm.round(u.coat,0,-.024,0,.156,.165,.188);
    arm.taper(u.coat,0,-.146,0,.142,.278,.154);arm.finish();
    const hand=tailor(elbow,material);
    hand.round(u.coat,0,-.015,0,.129,.116,.135);
    hand.taper(u.coat,0,-.113,0,.121,.218,.133);
    hand.taper(u.trim,0,-.207,0,.126,.049,.138);
    hand.round(u.skin,0,-.256,-.009,.090,.114,.099);
    hand.round(u.skin,-s*.031,-.242,-.043,.043,.066,.041);hand.finish();
    arms.push({shoulder,elbow,s});

    const thigh=group(rig,s*.090,.845,.018),knee=group(thigh,0,-.385,0);
    const leg=tailor(thigh,material);
    leg.round(u.trim,0,-.159,0,.187,.383,.213);
    leg.taper(u.trim,0,-.244,0,.162,.322,.174);leg.finish();
    const boot=tailor(knee,material);
    boot.round(u.trim,0,-.027,0,.147,.146,.163);
    boot.taper(u.trim,0,-.191,.012,.143,.328,.158);
    boot.round(dark,0,-.376,-.039,.158,.150,.280);
    boot.block(sole,0,-.444,-.043,.150,.032,.250);boot.finish();
    legs.push({thigh,knee,s});
  }
  return {root,rig,upper,head,arms,legs,driver:u.driver};
}

function poseRig(model,time,reduced){
  const {rig,upper,head,arms,legs,driver,walk,phase}=model;
  const motion=reduced?0:walk, rest=1-motion;
  const breath=reduced?0:Math.sin(time*2.35+model.seed), step=Math.sin(phase);
  rig.position.y=.020*Math.abs(step)*motion;
  upper.rotation.set(.041*motion+breath*.008*rest,-step*.095*motion,breath*.019*rest+step*.021*motion);
  head.rotation.set(-.023+breath*.016*rest,breath*.053*rest+step*.034*motion,(driver?-.025:.043)*rest);
  for(const {shoulder,elbow,s} of arms){
    const held=s===1;
    shoulder.rotation.x=lerp(held?(driver?.18:.29):.049,-s*step*.41,motion);
    shoulder.rotation.z=s*lerp(held?.065:.12,.082,motion);
    elbow.rotation.x=lerp(held?(driver?.58:.75):.15,.23+.21*Math.max(0,-s*step),motion);
    elbow.rotation.z=held?-s*(driver?.17:.30)*rest:0;
  }
  for(const {thigh,knee,s} of legs){
    thigh.rotation.x=s*step*.47*motion;
    thigh.rotation.z=s*.068*rest;
    knee.rotation.x=-Math.max(0,s*Math.cos(phase))*.63*motion;
  }
}

function sample(model,now){
  const t=clamp((now-model.since)/model.duration,0,1), from=model.from, to=model.to;
  model.root.position.x=lerp(from.x,to.x,t);
  model.root.position.z=lerp(from.z,to.z,t);
  model.root.rotation.y=from.yaw+model.turn*t;
}

export function createCrew(tramRoot,tex){
  const material=solid(0xffffff,{map:tex.cream,vertexColors:true,roughness:.91});
  const slots=new Map(Object.keys(CREW_STATIONS).map(role=>[role,{model:null,track:null}]));
  function hide(role){
    const slot=slots.get(role);
    if(!slot?.track)return;
    slot.model.root.removeFromParent();slot.track=null;
  }
  function sync(members,localRole,now){
    const crew=Array.isArray(members)?members:[];
    let index=0;
    for(const [role,slot] of slots){
      const seed=index++*2.13;
      const member=role===localRole?null:crew.find(p=>p?.role===role&&p.id!=null);
      if(!member){hide(role);continue;}
      const p=member.pose, hasPose=Number.isFinite(p?.x)&&Number.isFinite(p.z)&&Number.isFinite(p.yaw);
      const target=hasPose?{x:p.x,z:p.z,yaw:p.yaw}:CREW_STATIONS[role];
      const model=slot.model??=uniformModel(material,role);
      const fresh=slot.track?.id!==member.id;
      if(fresh||(!hasPose&&slot.track.hasPose)){
        model.root.position.set(target.x,floor,target.z);model.root.rotation.y=target.yaw;
        model.from=model.to=target;model.turn=0;model.since=now;model.duration=1;
        model.x=target.x;model.z=target.z;model.walk=0;model.phase=seed;model.seed=seed;
        poseRig(model,0,true);tramRoot.add(model.root);
      }else if(model.to.x!==target.x||model.to.z!==target.z||model.to.yaw!==target.yaw){
        sample(model,now);
        const yaw=model.root.rotation.y, delta=target.yaw-yaw;
        model.from={x:model.root.position.x,z:model.root.position.z,yaw};
        model.to=target;model.turn=Math.atan2(Math.sin(delta),Math.cos(delta));
        model.since=now;model.duration=clamp(now-slot.track.received,95,275);
      }
      slot.track={id:member.id,hasPose,received:now};
    }
  }
  function update(now,dt,time,reduced){
    for(const {model,track} of slots.values()){
      if(!track)continue;
      sample(model,now);
      const {x,z}=model.root.position, distance=Math.hypot(x-model.x,z-model.z);
      model.x=x;model.z=z;model.phase+=distance*10.7;
      const effort=clamp((distance/dt-.07)/1.22,0,1);
      model.walk=lerp(model.walk,effort,1-Math.exp(-dt*12));
      poseRig(model,time,reduced);
    }
  }
  return {sync,update,hide};
}
