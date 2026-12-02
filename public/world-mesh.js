import * as T from 'three';

const boxGeo=new T.BoxGeometry(1,1,1), planeGeo=new T.PlaneGeometry(1,1);
const up=new T.Vector3(0,1,0), a=new T.Vector3(), b=new T.Vector3();
const cylinders=new Map();
export const group=(parent,x=0,y=0,z=0)=>{const o=new T.Group();o.position.set(x,y,z);parent.add(o);return o;};
export function solid(color, more={}) { return new T.MeshStandardMaterial({color,roughness:.78,...more}); }
export function flat(color, more={}) { return new T.MeshBasicMaterial({color,...more}); }
export function mesh(parent,geom,mat,x=0,y=0,z=0,sx=1,sy=1,sz=1){const o=new T.Mesh(geom,mat);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;}
export const box=(parent,mat,x,y,z,w,h,d)=>mesh(parent,boxGeo,mat,x,y,z,w,h,d);
export function plane(parent,mat,x,y,z,w,h,rx=0,ry=0,rz=0){const o=mesh(parent,planeGeo,mat,x,y,z,w,h,1);o.rotation.set(rx,ry,rz);return o;}
export function cyl(parent,mat,x,y,z,r,h,rb=r,n=12){const key=`${r}/${rb}/${n}`;if(!cylinders.has(key))cylinders.set(key,new T.CylinderGeometry(r,rb,1,n));return mesh(parent,cylinders.get(key),mat,x,y,z,1,h,1);}
export function rod(parent,mat,p0,p1,r=.018,n=6){a.fromArray(p0);b.fromArray(p1).sub(a);const o=cyl(parent,mat,a.x+b.x/2,a.y+b.y/2,a.z+b.z/2,r,b.length(),r,n);o.quaternion.setFromUnitVectors(up,b.normalize());return o;}
export function billboard(parent,texture,color,x,y,z,w,h,opacity=1){const m=new T.SpriteMaterial({map:texture,color,opacity,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});const o=new T.Sprite(m);o.position.set(x,y,z);o.scale.set(w,h,1);parent.add(o);return o;}
export function pool(parent,texture,color,x,y,z,w,d,opacity,add=true){return plane(parent,flat(color,{map:texture,transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,blending:add?T.AdditiveBlending:T.NormalBlending,toneMapped:false}),x,y,z,w,d,-Math.PI/2);}
export function rounded(parent,mat,x,y,z,w,h,d,r=.1) {
  r=Math.min(r,w*.49,h*.49);const s=new T.Shape(), l=-w/2,b=-h/2;
  s.moveTo(l+r,b);s.lineTo(l+w-r,b);s.quadraticCurveTo(l+w,b,l+w,b+r);s.lineTo(l+w,b+h-r);s.quadraticCurveTo(l+w,b+h,l+w-r,b+h);s.lineTo(l+r,b+h);s.quadraticCurveTo(l,b+h,l,b+h-r);s.lineTo(l,b+r);s.quadraticCurveTo(l,b,l+r,b);
  const g=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:3,steps:1});
  const uv=g.attributes.uv, pos=g.attributes.position;for(let i=0;i<uv.count;i++){const px=pos.getX(i),py=pos.getY(i),pz=pos.getZ(i);uv.setXY(i,(px+w/2)/w,(py+h/2)/h + pz*.01);}
  g.clearGroups();return mesh(parent,g,mat,x,y,z-d/2);
}
export function batch(root){
  root.updateWorldMatrix(true,true);
  const inv=root.matrixWorld.clone().invert(), matrix=new T.Matrix4(), normalMat=new T.Matrix3();
  const sets=new Map(), v=new T.Vector3();
  function visit(o){
    if(o!==root&&o.userData.live)return;
    if(o.isMesh && !o.material.transparent && !Array.isArray(o.material) && !o.isInstancedMesh && o.geometry.attributes.normal && o.geometry.attributes.uv){
      const m=o.material;let set=sets.get(m);if(!set){set=[];sets.set(m,set);}set.push(o);
    }
    for(const child of o.children)visit(child);
  }
  visit(root);
  for(const [m,list] of sets){
    if(list.length<2)continue;
    let count=0;for(const o of list){count+=o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count;}
    const p=new Float32Array(count*3),n=new Float32Array(count*3),uv=new Float32Array(count*2);let j=0;
    for(const o of list){
      const g=o.geometry, ix=g.index, at=g.attributes;matrix.multiplyMatrices(inv,o.matrixWorld);normalMat.getNormalMatrix(matrix);
      const reverse=matrix.determinant()<0;
      for(let k=0,kmax=ix?ix.count:at.position.count;k<kmax;k++){
        const k0=reverse?k-k%3+(k%3===0?0:3-k%3):k,q=ix?ix.getX(k0):k0;
        v.fromBufferAttribute(at.position,q).applyMatrix4(matrix);p[j*3]=v.x;p[j*3+1]=v.y;p[j*3+2]=v.z;
        v.fromBufferAttribute(at.normal,q).applyNormalMatrix(normalMat);n[j*3]=v.x;n[j*3+1]=v.y;n[j*3+2]=v.z;
        uv[j*2]=at.uv.getX(q);uv[j*2+1]=at.uv.getY(q);j++;
      }
      o.removeFromParent();
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(n,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.computeBoundingSphere();root.add(new T.Mesh(g,m));
  }
}
