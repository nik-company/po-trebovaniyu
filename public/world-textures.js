import * as T from 'three';

export function seeded(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let n = Math.imul(seed ^ seed >>> 15, 1 | seed);
    n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n;
    return ((n ^ n >>> 14) >>> 0) / 4294967296; };
}
export function art(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
function grain(g,w,h,r,strength) {
  const a = g.getImageData(0,0,w,h);
  for(let i=0;i<a.data.length;i+=4) {
    const v = (r() - .5) * strength;
    a.data[i]+=v; a.data[i+1]+=v; a.data[i+2]+=v;
  }
  g.putImageData(a,0,0);
}
function fleck(g,r,x,y,w,h,c) {
  g.fillStyle=c; g.beginPath(); g.moveTo(x-w*.60,y); g.lineTo(x-w*.26,y-h*.38); g.lineTo(x+w*.42,y-h*.46); g.lineTo(x+w*.62,y+h*.12); g.lineTo(x+w*.11,y+h*.48); g.lineTo(x-w*.52,y+h*.25); g.fill();
}
function paint(seed, colors, chips, metallic=false) {
  return art(512,256,(g,w,h)=>{
    const r=seeded(seed);
    const base=g.createLinearGradient(0,0,0,h);
    colors.forEach((c,i)=>base.addColorStop(i/(colors.length-1),c)); g.fillStyle=base; g.fillRect(0,0,w,h);
    for(let j=0;j<110;j++) {
      const x=r()*w,y=r()*h, d=8+r()*52, v=g.createRadialGradient(x,y,0,x,y,d);
      v.addColorStop(0,r()>.6?'rgba(215,187,137,.13)':'rgba(12,24,24,.16)'); v.addColorStop(1,'rgba(12,24,24,0)'); g.fillStyle=v; g.fillRect(x-d,y-d,d*2,d*2);
    }
    for (let i=0;i<1900;i++) {
      const x=r()*w,y=r()*h;
      g.fillStyle= r()<.55 ? `rgba(14,17,16,${(.025+r()*.15).toFixed(3)})` : `rgba(245,232,195,${(.025+r()*.1).toFixed(3)})`;
      g.fillRect(x,y,r()*(metallic?25:6)+.2,r()*(metallic?1:3)+.25);
    }
    for(let k=0;k<110;k++) {
      const x=r()*w, y=r()<.75 ? (r()<.5?r()*20:h-r()*21) : r()*h, d=r()**2*16+.4;
      fleck(g,r,x,y,d,d*(.22+r()*.39),chips[k%chips.length]);
      if(k%5===0) { const trail=g.createLinearGradient(0,y,0,y+d*2.7); trail.addColorStop(0,'rgba(49,28,16,.30)'); trail.addColorStop(1,'rgba(49,28,16,0)'); g.fillStyle=trail; g.fillRect(x-.5,y,1+r()*1.4,d*3); }
    }
    for(let y of [1,5,h-4,h-1]) { g.fillStyle=y===5?'rgba(255,225,175,.16)':'rgba(25,15,12,.26)';g.fillRect(0,y,w,1); }
    grain(g,w,h,r,14);
  });
}
function glass(warm) {
  return art(512,320,(g,w,h)=>{
    const r=seeded(warm ? 774:483);
    const c=warm?'222,181,120':'175,222,232';
    const bg=g.createLinearGradient(0,0,w,h);
    bg.addColorStop(0,`rgba(${c},.34)`); bg.addColorStop(.3,`rgba(${c},.035)`); bg.addColorStop(.68,'rgba(13,29,31,.04)'); bg.addColorStop(1,`rgba(${c},.40)`);
    g.fillStyle=bg; g.fillRect(0,0,w,h);
    const shine=g.createLinearGradient(0,0,w,h*.75);
    shine.addColorStop(0,'rgba(190,221,220,0)'); shine.addColorStop(.29,'rgba(190,221,220,0)'); shine.addColorStop(.37,'rgba(190,221,220,.13)'); shine.addColorStop(.45,'rgba(190,221,220,0)'); shine.addColorStop(1,'rgba(190,221,220,0)');
    g.fillStyle=shine; g.fillRect(0,0,w,h);
    for(let i=0;i<3400;i++){
      const x=r()*w, y=r()*h, edge=Math.min(x,w-x,y,h-y); if(edge>17+r()**2*82 && r()>.055) continue;
      const len=.4+r()**2*5;
      g.fillStyle=`rgba(${c},${(r()*(edge<17?.45:.20)).toFixed(3)})`; g.fillRect(x,y,len,len*.46);
    }
    function twig(x,y,a,len,depth){
      g.beginPath();g.moveTo(x,y);const ex=x+Math.cos(a)*len, ey=y+Math.sin(a)*len;g.lineTo(ex,ey);g.stroke();
      if(depth<=0)return;
      for(let t of [.42,.68,.91]) for(let side of [-1,1]) twig(x+(ex-x)*t,y+(ey-y)*t,a+side*(.56+r()*.53),len*(.26+r()*.18),depth-1);
    }
    for(let i=0;i<54;i++){
      const d=i%4,x=d===0?0:d===2?w:r()*w,y=d===1?0:d===3?h:r()*h;
      g.lineWidth=.48+r()*.50;g.strokeStyle=`rgba(${c},${(.08+r()*.20).toFixed(3)})`;twig(x,y,d*Math.PI/2+(r()-.5)*1.55,13+r()**2*57,i%3?2:3);
    }
    for(let i=0;i<165;i++) {
      const x=r()*w,y=r()*h,l=2+r()**3*62;
      const trail=g.createLinearGradient(0,y,0,y+l); trail.addColorStop(0,`rgba(${c},0)`); trail.addColorStop(.85,`rgba(${c},.12)`); trail.addColorStop(1,`rgba(${c},.40)`);
      g.strokeStyle=trail;g.lineWidth=.29+r()*.75;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+r()*3,y+l*.76,x+r()*3-1,y+l);g.stroke();
      if(i%3===0){g.fillStyle='rgba(9,26,36,.25)';g.beginPath();g.ellipse(x+1,y+l+1,1+r(),.8+r()*1.5,-.15,0,Math.PI*2);g.fill();}
    }
    if(!warm) {
      for (let i=0;i<5;i++) { g.strokeStyle=`rgba(216,237,234,${.028-i*.004})`;g.lineWidth=1;g.beginPath();g.ellipse(w*.48,h*.84,w*(.41+i*.014),h*(.63+i*.012),.12,3.42,5.69);g.stroke(); }
    }
  });
}
function ground(seed,snow){
  return art(512,512,(g,w,h)=>{
    const r=seeded(seed);g.fillStyle=snow?'#56676b':'#242d30';g.fillRect(0,0,w,h);
    for(let i=0;i<450;i++) {
      const x=r()*w,y=r()*h,d=r()*44+4;
      const bri=snow?(r()<.63?'151,171,176':'20,34,43'):(r()<.4?'142,155,143':'2,9,14');
      const f=g.createRadialGradient(x,y,0,x,y,d);f.addColorStop(0,`rgba(${bri},${(.08+r()*.23).toFixed(3)})`);f.addColorStop(1,`rgba(${bri},0)`);g.fillStyle=f;g.fillRect(x-d,y-d,2*d,2*d);
    }
    for(let i=0;i<(snow?8500:3600);i++) {
      const x=r()*w,y=r()*h,d=.35+r()**2*(snow?5:13),dy=d*(.30+r()*.53);
      const v= Math.round((snow?50:23)+r()*(snow?133:73));
      fleck(g,r,x,y,d,dy,`rgba(${Math.floor(v*.88)},${v},${Math.min(v+11,255)},.5)`);
      if(i%3===0) {g.fillStyle='rgba(217,230,233,.28)';g.fillRect(x-d*.21,y-dy*.28,d*.48,.36);}
    }
    grain(g,w,h,r,snow?29:21);
  });
}
function fabric(){
  return art(384,256,(g,w,h)=>{
    const r=seeded(1690);g.fillStyle='#58403a';g.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=4) for(let x=0;x<w;x+=3) {
      const d=r()*22, stagger=y%8===0?1:0;
      g.fillStyle=`rgb(${55+d*1.95|0},${32+d|0},${29+d*.74|0})`;g.fillRect(x+stagger,y,2,3);
      g.fillStyle='rgba(177,123,85,.15)';g.fillRect(x+stagger,y,1,1);
    }
    for(let i=0;i<150;i++) {
      const x=r()*w,y=r()*h,d=2+r()*23,v=g.createRadialGradient(x,y,0,x,y,d);
      v.addColorStop(0,r()>.5?'rgba(225,159,117,.19)':'rgba(14,16,17,.30)');v.addColorStop(1,'rgba(14,16,17,0)');g.fillStyle=v;g.fillRect(x-d,y-d,2*d,2*d);
    }
    for(let y of [12,h-13]) {g.strokeStyle='rgba(19,13,13,.56)';g.lineWidth=2;g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();g.setLineDash([3,4]);g.strokeStyle='rgba(220,176,137,.42)';g.lineWidth=.8;g.beginPath();g.moveTo(0,y+2);g.lineTo(w,y+2);g.stroke();g.setLineDash([]);}
    grain(g,w,h,r,21);
  });
}
export const placard=(title,sub='',mode='cream',seed=91,width=512)=>art(width,160,(g,w,h)=>{
  const r=seeded(seed), lamp=mode==='lamp', blue=mode==='blue';
  const colors=lamp?['#392311','#ffdb93','#8c5024']:blue?['#202d39','#425c66','#253b46']:['#958368','#d5c29a','#89734f'];
  const bg=g.createLinearGradient(0,0,0,h);colors.forEach((c,i)=>bg.addColorStop(i/2,c));g.fillStyle=bg;g.fillRect(0,0,w,h);
  g.strokeStyle=lamp?'#402018':blue?'#a8c1c2':'#5b3c26';g.lineWidth=5;g.strokeRect(8,7,w-16,h-14);g.lineWidth=1;g.strokeRect(16,14,w-32,h-28);
  g.textAlign='center';g.textBaseline='middle';g.fillStyle=blue?'#e6e3cb':'#251b16';
  g.font=`bold ${sub?53:79}px "Arial Narrow", Arial, sans-serif`;g.fillText(title,w/2,sub?65:h/2+3,w-53);
  if(sub){g.font='bold 20px Arial, sans-serif';g.fillText(sub,w/2,119,w-56);}
  for(let i=0;i<720;i++){g.fillStyle=i%3?'rgba(31,24,20,.10)':'rgba(248,224,197,.13)';g.fillRect(r()*w,r()*h,1+r()*6,.5+r()*2);}
  for(let x of [18,w-18])for(let y of [18,h-18]){g.fillStyle='#292626';g.beginPath();g.arc(x,y,3.3,0,Math.PI*2);g.fill();g.fillStyle='#c1b49c';g.fillRect(x-1.5,y-1.5,2,1);}
  grain(g,w,h,r,16);
});
export function worldTextures(){
  return {
    red:paint(14,['#511a14','#9a422c','#60221b','#331415'],['#2b1b17','#b67547','#422c21']),
    cream:paint(519,['#bcaa83','#d2bd91','#a3916d','#6d6149'],['#42392b','#785740','#c7905b']),
    green:paint(927,['#4e6660','#68756a','#394c47','#333b36'],['#242922','#967657','#686553']),
    steel:paint(14,['#6d827e','#374749','#859395','#2a3339'],['#221d1c','#615645'],true),
    roof:paint(66,['#202832','#4e5253','#393937','#222629'],['#191d20','#554a40'],true),
    wood:paint(795,['#3b3026','#5e412e','#3f3226','#4a3828'],['#241c19','#af7850'],true),
    stone:paint(842,['#515d5c','#666760','#45494a','#565857'],['#25292b','#7b7870']),
    snow:ground(619,true), ballast:ground(601,false), warmGlass:glass(true), ice:glass(false), fabric:fabric(),
    glow:art(128,128,(g,w,h)=>{const d=g.createRadialGradient(64,64,0,64,64,64);d.addColorStop(0,'rgba(255,255,255,1)');d.addColorStop(.08,'rgba(255,255,255,.79)');d.addColorStop(.2,'rgba(255,255,255,.32)');d.addColorStop(.48,'rgba(255,255,255,.10)');d.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=d;g.fillRect(0,0,w,h);}),
    pool:art(128,256,(g)=>{const r=seeded(558);g.scale(1,2);const d=g.createRadialGradient(64,64,1,64,64,64);d.addColorStop(0,'rgba(255,255,255,.94)');d.addColorStop(.15,'rgba(255,255,255,.52)');d.addColorStop(.49,'rgba(255,255,255,.17)');d.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=d;g.fillRect(0,0,128,128);g.globalCompositeOperation='destination-out';for(let i=0;i<650;i++){g.fillStyle=`rgba(0,0,0,${(.07+r()*.6).toFixed(3)})`;g.fillRect(r()*128,r()*128,2+r()*20,.13+r()*1.2);}}),
    gauge:art(256,256,(g)=>{g.fillStyle='#131e20';g.fillRect(0,0,256,256);g.fillStyle='#b7ae87';g.beginPath();g.arc(128,128,115,0,Math.PI*2);g.fill();g.strokeStyle='#382f24';g.lineWidth=4;g.beginPath();g.arc(128,128,105,0,Math.PI*2);g.stroke();for(let i=0;i<=30;i++){let a=(.75+i*.05)*Math.PI,x=Math.cos(a),y=Math.sin(a);g.beginPath();g.moveTo(128+x*97,128+y*97);g.lineTo(128+x*(i%5?90:82),128+y*(i%5?90:82));g.lineWidth=i%5?1.7:3.5;g.stroke();if(i%5===0){g.font='15px Arial';g.textAlign='center';g.fillStyle='#302721';g.fillText(String(i*2),128+x*69,133+y*69);}}g.font='bold 13px Arial';g.textAlign='center';g.fillText('км/ч',128,159);g.font='8px Arial';g.fillText('ТМ • 1978',128,181);grain(g,256,256,seeded(291),15);}),
  };
}
