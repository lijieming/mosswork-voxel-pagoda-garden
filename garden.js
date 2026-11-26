/* Integer voxels make up the island. Small architectural details share the same
   orthogonal mesh. Materials contain only surface pigments and a material ID. */
"use strict";
window.buildGarden = function buildGarden() {
  const W = 128, D = 104, H = 88, X0 = 64, Z0 = 52, Y0 = 16;
  const cells = new Uint32Array(W * D * H);
  const WATER = 1, PAPER = 2;
  const lamps = [], blossoms = [], details = [], waterTiles = [], falls = [];
  let seed = 821273;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function hash(x, z, y = 0) {
    let n = Math.imul(x + 421, 374761393) + Math.imul(z + 173, 668265263) + Math.imul(y, 2246822519);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  const pick = list => list[Math.floor(random() * list.length)];
  function tint(c, factor) {
    return (Math.min(255, ((c >> 16) & 255) * factor) << 16) |
      (Math.min(255, ((c >> 8) & 255) * factor) << 8) | Math.min(255, (c & 255) * factor);
  }
  const index = (x, y, z) => (y + Y0) * W * D + (z + Z0) * W + x + X0;
  function set(x, y, z, c) { cells[index(x, y, z)] = c; }
  function fill(x, y, z, w, h, d, color) { details.push([x, y, z, x+w, y+h, z+d, color]); }
  function centered(x, y, z, w, h, d, c) { fill(x-w/2,y,z-d/2,w,h,d,c); }
  const moss = [0x83a64b, 0x789e47, 0x88a955, 0x90ad5c];
  const granite = [0x949586,0xb1afa0,0x9fa294,0x878d84];
  const riverX = z => 15.3 + 2.1 * Math.sin(z * .105 + .2) + 1.25 * Math.sin(z * .2 - 1);
  const riverW = z => 4.35 + 4.9 * Math.exp(-Math.pow((z+2)/12,2)) + .65*Math.sin(z*.21);
  const riverDistance = (x,z) => Math.abs(x - riverX(z)) - riverW(z);
  function border(x,z) {
    const ax = Math.abs(x+.5), az = Math.abs(z+.5);
    const cut = Math.max(ax-51.5,az-36, (ax + az * 1.12 - 79)*.72);
    return -cut + 1.6*Math.sin(x*.19+z*.16)+1.15*Math.cos(z*.34-x*.11);
  }
  function land(x,z) {
    const rd = riverDistance(x,z);
    if (rd < 0) return 1;
    if (rd < .9) return 2;
    if ((x < -20 && z < -9) || (x > 22 && z < -8)) return 3+Math.min(4, Math.floor(Math.max(0, -z-9)/7));
    if(x < -33 && z < 15) return 3+Math.min(2,Math.floor((-x-32)/6));
    return 3;
  }
  // Block-scale patches give the turf and the exposed strata distinct materials.
  for (let x=-55;x<=55;x++) for(let z=-39;z<=39;z++) {
    const edge=border(x,z);
    if(edge < 0) continue;
    const wet=riverDistance(x,z)<0, top=land(x,z), patch=hash(Math.floor(x/3),Math.floor(z/3));
    const bottom = -9 + Math.floor(hash(Math.floor(x/4),Math.floor(z/3))*3) + Math.max(0,Math.ceil(3.5-edge));
    for(let y=bottom;y<top;y++) {
      const inset = Math.max(0, -y-2)*.5;
      if(edge < inset + hash(Math.floor(x/2),Math.floor(z/2),Math.floor(y/2))*.9 && y < 0) continue;
      const block = hash(Math.floor((x + (y%3===0?1:0))/3),Math.floor(z/3),Math.floor(y/2));
      let c;
      if(y===top-1) {
        const v=.96 + patch*.07 + hash(x,z)*.025;
        c=wet ? tint(0x429e99, .94 + .055*Math.sin(x*.33+z*.17) + patch*.075) :
          tint(moss[Math.min(3,Math.floor((.5+.24*Math.sin(x*.16+z*.10)+.24*Math.sin(z*.2-x*.12))*4))],v);
      } else if(y>=top-2-Math.floor(patch*1.6)) c=tint(0x657e43,.89+block*.22);
      else if(y >= -2 - Math.floor(patch*2)) c=tint(y===-1 ? 0x827453 : 0x78664c,.82+block*.32);
      else c=tint([0x72766b,0x7d7d72,0x636c65,0x87887c,0x696e66][Math.floor(block*5)],.95+patch*.08);
      set(x,y,z,c | (wet && y===top-1 ? WATER<<24 : 0));
    }
    if(wet) waterTiles.push([x+.5,1.06,z+.5]);
    if(wet && border(x,z+1)<0 && z>20) {
      const len = Math.floor(5+7*hash(x,3));
      for(let y=0;y>-len;y--) set(x,y,z,tint(0x68b2b0,.82+hash(x,2)*.35)|(WATER<<24));
      falls.push([x+.5,1,z+.95,len]);
    }
  }

  const pathPoints = [[-8,2],[-8,12],[-6,17],[-1,19],[4,18],[8,15],[11,14],[25,14],[30,10],[31,4],[29,-3],[27,-7]];
  const sidePath = [[-6,17],[-12,20],[-19,22],[-25,24],[-30,24],[-36,22],[-42,21]];
  function pathDistance(x,z,points) {
    let best=Infinity;
    for(let i=1;i<points.length;i++) {
      const [a,b] = points[i-1], [c,d]=points[i], dx=c-a,dz=d-b;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
      best=Math.min(best,Math.hypot(x-a-dx*t,z-b-dz*t));
    }
    return best;
  }
  for(let z=-10;z<28;z+=1.5) for(let x=-45;x<36;x+=2.25) {
    const px=x+(Math.round(z/1.5)%2)*1.125;
    if(Math.min(pathDistance(px,z,pathPoints)-2.1,pathDistance(px,z,sidePath)-1.5)>0 || riverDistance(px,z)<1.1) continue;
    centered(px,land(Math.floor(px),Math.floor(z))-.06,z,2.07,.26,1.34,pick(granite));
  }

  // Five hipped roofs, each with a separate timber story, veranda and bracket sets.
  const cx=-7, cz=-8, red=0xa73523, vermilion=0xc34c2d, darkWood=0x542e24, gold=0xd3a960;
  centered(cx,3,cz,25,1,23,0x787e73);
  centered(cx,4,cz,24,.65,22,0xbaafa0);
  centered(cx,4.65,cz,22.8,.72,21,0x9a9485);
  for(let i=0;i<4;i++) centered(cx,3+i*.45,cz+12-i*.85,7,.45,1.1,i%2?0xbab7a5:0xa7a798);
  function rail(x,z,y,half,gap=false) {
    for(let s of [-1,1]) {
      centered(x+s*half,y+.7,z,.36,.36,2*half,red);
      centered(x+s*half,y+1.45,z,.48,.32,2*half+.3,vermilion);
      for(let i=-half;i<=half+.01;i+=half/3) {
        centered(x+s*half,y,z+i,.52,1.95,.52,red);
        centered(x+s*half,y+1.87,z+i,.64,.22,.64,gold);
      }
      for(let j=0;j<2;j++) {
        const span=gap && s===1 ? half-2.1 : half;
        const mid=(half-span/2)*(j?1:-1);
        centered(x+mid,y+.7,z+s*half,span,.36,.36,red);
        centered(x+mid,y+1.45,z+s*half,span,.32,.48,vermilion);
      }
      for(let i=-2;i<=2;i++) {
        if(gap && s===1 && i===0) continue;
        centered(x+i*half/3,y,z+s*half,.52,1.95,.52,red);
        centered(x+i*half/3,y+1.87,z+s*half,.64,.22,.64,gold);
      }
    }
  }
  const floors=[
    [5.35,13,15,8], [17.25,23.25,12.7,6.9], [26.85,32.1,10.6,5.65],
    [35.2,39.9,8.65,4.6], [42.6,46.8,6.8,3.25]
  ];
  let apex=0;
  for(let f=0;f<floors.length;f++) {
    const [base,eave,r,w]=floors[f], halfDeck=w+2.3, story=eave-base, scale=1-f*.06;
    centered(cx,base,cz,halfDeck*2+1,.57,halfDeck*2+1,darkWood);
    centered(cx,base+.57,cz,halfDeck*2+.6,.37,halfDeck*2+.6,0xad7850);
    centered(cx,base+.94,cz,w*2,story-1.08,w*2,0xe4cda3);
    for(let axis=0;axis<2;axis++) {
      function beam(a,b,y,long,h,deep,c) {
        centered(cx+(axis?b:a),y,cz+(axis?a:b),axis?deep:long,h,axis?long:deep,c);
      }
      for(const s of [-1,1]) {
        for(let j=-2;j<=2;j++) {
          const a=j*w/2;
          beam(a,s*w,base+.8,.64*scale,story-.6,.85*scale,red);
          if(j<2) {
            const mid=a+w/4, winW=w*.36;
            beam(mid,s*(w+.02),base+story*.31,winW,story*.44,.12,0x615043);
            for(let n=1;n<=3;n++) beam(mid-winW/2+n*winW/4,s*(w+.12),base+story*.31,.14,story*.44,.15,0xc2a079);
            beam(mid,s*(w+.14),base+story*.54,winW,.16,.16,0xc2a079);
          }
        }
        beam(0,s*w,base+1.1,2*w,.36,.92,red);
        beam(0,s*w,base+story-.97,2*w+.6,.48,1.15,red);
        for(let j=-1;j<=1;j++) {
          const a=j*(w+.3);
          beam(a,s*(w+1),base+.8,.83*scale,story-.68,.85*scale,vermilion);
          beam(a,s*(w+1),eave-1.1,1.65,.58,1.4,red);
          beam(a,s*(w+1.35),eave-.56,2.3,.52,1.9,0xaa5936);
        }
      }
    }
    if(f<3) rail(cx,cz,base+.93,halfDeck,f===0);
    if(f===0) {
      centered(cx,base+.96,cz+w+.13,3.8,4.8,.38,0x49392e);
      for(const side of [-1,1]) centered(cx+side*1.72,base+1,cz+w+.45,.5,4.8,.38,vermilion);
      centered(cx,base+5.58,cz+w+.3,4.4,.48,.68,0xa8452d);
    }
    // Suspended paper lanterns have the same neutral, unlit material as the stone lantern inserts.
    if(f===0||f===2||f===4) for(const side of [-1,1]) {
      const x=cx+side*(w+.8),z=cz+w+1.85,y=eave-2.35;
      centered(x,y+1.4,z,.15,1.2,.15,darkWood);
      centered(x,y+.06,z,1.16,1.45,1.16,0xb5ab96|(PAPER<<24));
      centered(x,y-.14,z,1.02,.26,1.02,0x573e2a);
      centered(x,y+1.5,z,1.02,.25,1.02,0x594230);
      lamps.push([x,y+.8,z,7.5]);
    }
    const tile=.82, n=Math.round(r/tile), step=r/n;
    const rise=f===4?5.2:4.8-f*.43;
    for(let i=-n;i<=n;i++) for(let j=-n;j<=n;j++) {
      const a=Math.abs(i)/n,b=Math.abs(j)/n,m=Math.max(a,b);
      const slope = f===4 ? 1-m : Math.min(1,(1-m)/.55);
      const sweep=Math.pow(slope,1.36)*rise;
      const lift=Math.pow(Math.min(a,b),4)*Math.pow(m,4)*1.65;
      const y=eave+Math.round((sweep+lift)*3)/3;
      const hip=Math.abs(Math.abs(i)-Math.abs(j))===0;
      const rib=(a>b ? j : i)%3===0;
      const edge=Math.abs(i)===n||Math.abs(j)===n;
      if(edge) {
        centered(cx+i*step,y-.85,cz+j*step,step+.03,.46,step+.03,0x9c4b32);
        centered(cx+i*step,y-.46,cz+j*step,step+.05,.24,step+.05,0xc29d64);
      }
      const c=hip ? 0x718783 : rib ? 0x566f70 : 0x40585b;
      const thickness=edge?.45:1.05;
      centered(cx+i*step,y+.21-thickness,cz+j*step,step+.008,thickness+(hip?.25:rib?.095:0),step+.008,tint(c,.98+.04*hash(i,j,f)));
      if(edge && Math.abs(i)===n && Math.abs(j)===n)
        centered(cx+i*step,y+.36,cz+j*step,.66,.64,.66,0x869187);
    }
    apex=eave+rise+.3;
  }
  centered(cx,apex,cz,2.3,.8,2.3,0x5f6961);
  centered(cx,apex+.75,cz,.62,6.2,.62,0xb8995a);
  for(let i=0;i<6;i++) {
    const w=2.05-i*.19;
    centered(cx,apex+1+i*.65,cz,w,.3,w,i%2?0xc3a367:0xb4945d);
  }
  centered(cx,apex+5.5,cz,1.04,.85,1.04,0xd6b876);
  centered(cx,apex+6.7,cz,.34,1.25,.34,0xe1c486);

  // A shallow arched bridge follows the strolling path across the stream.
  const bridgeZ=14, bridgeStart=8.6, bridgeEnd=27.1, span=bridgeEnd-bridgeStart;
  for(let k=0;k<22;k++) {
    const x=bridgeStart+span*k/21, t=k/21, h=3.15+Math.sin(t*Math.PI)*2.45;
    centered(x,h-.48,bridgeZ,span/21+.015,.52,5.1,k%3?0x996144:0xb0764e);
    for(const s of [-1,1]) {
      centered(x,h-.88,bridgeZ+s*2.45,span/21+.03,.68,.67,0x8f392b);
      centered(x,h+1.95,bridgeZ+s*2.48,span/21+.04,.44,.48,0xc64e34);
      centered(x,h+.98,bridgeZ+s*2.48,span/21+.03,.23,.29,red);
      if(k%3===0) {
        centered(x,h-.28,bridgeZ+s*2.49,.45,2.9,.5,vermilion);
        centered(x,h+2.53,bridgeZ+s*2.49,.56,.25,.57,0x554d3b);
      }
    }
  }

  const bark=[0x5c4436,0x684a3b,0x6b5040,0x533f34];
  function branch(from,to,radius,color) {
    const steps=Math.ceil(Math.hypot(...to.map((v,i)=>v-from[i]))*1.6);
    for(let i=0;i<=steps;i++) {
      const t=i/steps;
      const [x,y,z]=from.map((v,k)=>Math.round(v+(to[k]-v)*t));
      for(let a=0;a<radius;a++) for(let b=0;b<radius;b++) set(x+a,y,z+b,color);
    }
  }
  function cluster(x,y,z,rx,ry,rz,palette,rough=.12) {
    for(let i=Math.floor(-rx);i<=rx;i++) for(let j=Math.floor(-ry);j<=ry;j++) for(let k=Math.floor(-rz);k<=rz;k++) {
      const px=Math.floor(x+i),py=Math.floor(y+j),pz=Math.floor(z+k);
      const coarse=hash(Math.floor(px/2),Math.floor(pz/2),Math.floor(py/2));
      const metric=Math.pow(Math.abs(i/rx),2.65)+Math.pow(Math.abs(j/ry),2.7)+Math.pow(Math.abs(k/rz),2.65);
      if(metric> .92+(coarse-.35)*rough*3) continue;
      const idx=Math.min(palette.length-1, Math.max(0,Math.floor((.40+.19*j/ry+.38*(coarse-.5)+.18*hash(px,pz,py))*palette.length)));
      set(px,py,pz,tint(palette[idx],.96+.07*coarse));
    }
  }
  function cherry(x,z,scale,rotation) {
    const y=land(x,z);
    const pos=(dx,dy,dz)=>[x+(dx*Math.cos(rotation)-dz*Math.sin(rotation))*scale,y+dy*scale,z+(dx*Math.sin(rotation)+dz*Math.cos(rotation))*scale];
    const b=(a,c,r)=>branch(pos(...a),pos(...c),r,pick(bark));
    b([0,0,0],[1,4,0],2); b([1,4,0],[-1.5,8,0],2); b([-1.5,8,0],[-.7,14,1],2);
    b([0,0,0],[3,0,1],1); b([0,0,0],[-2,0,2],1);
    const limbs=[[-8.8,12,1],[-5,16,-3],[.5,18.6,0],[7.1,14,2.2],[4.7,12,-6.1],[-3.4,12.3,6.3]];
    const pink=[0xb36379,0xcf7c91,0xe48fa1,0xf0a6b3,0xf8b9c1,0xffc9cd,0xffd6d0];
    for(let i=0;i<limbs.length;i++) {
      const [dx,dy,dz]=limbs[i];
      b([-.5,6+i%3,0],[dx*.62,dy*.67,dz*.55],2);
      b([dx*.62,dy*.67,dz*.55],[dx,dy,dz],1);
      const crown=pos(dx,dy,dz);
      cluster(...crown,(4.3+random()*1.2)*scale,(2.65+random()*.7)*scale,(4.4+random())*scale,pink,.29);
      const top=pos(dx+1,dy+1.7,dz-.7);
      cluster(...top,3.1*scale,2.25*scale,3.3*scale,pink.slice(1),.25);
      blossoms.push(crown);
    }
  }
  cherry(-37,5,1.06,-.4);
  cherry(26,-23,1.15,2);
  cherry(-32,-23,.84,.7);
  cherry(41,-2,.8,-.6);

  const pineColors=[0x375e3e,0x406e43,0x4e824d,0x659354,0x79a65a];
  function pine(x,z,s,rot) {
    const y=land(x,z);
    branch([x,y,z],[x+1,y+7*s,z],2,0x5a4937);
    branch([x+1,y+6*s,z],[x-1,y+13*s,z],1,0x594b39);
    for(let k=0;k<6;k++) {
      const a=k*2.37+rot,r=k===5?0:3.2*s, h=(6+k*1.4)*s,dx=Math.cos(a)*r,dz=Math.sin(a)*r;
      branch([x,y+h-3,z],[x+dx,y+h,z+dz],1,0x645540);
      cluster(x+dx,y+h,z+dz,(4.1-k*.22)*s,(1.6-k*.04)*s,(3.6-k*.18)*s,pineColors,.18);
    }
  }
  pine(36,22,.93,-1); pine(-17,29,.72,.2); pine(3,-28,.86,.3); pine(-46,-9,.75,.2);
  function rock(x,z,s) {
    const y=land(Math.floor(x),Math.floor(z));
    const c=pick([0x939b8a,0x858e80,0x9b9f91,0x7c877b]);
    centered(x,y-.2,z,s*2.4,s*.83,s*1.8,c);
    centered(x+.15*s,y+s*.6,z-.1*s,s*1.85,s*.65,s*1.4,tint(c,1.07));
    if(s>1.2) centered(x+.34*s,y+s*1.25,z-.06*s,s*1.1,.25*s,s*.94,0x80965a);
  }
  for(let i=0;i<160;i++) {
    const x=Math.floor(random()*102-51),z=Math.floor(random()*72-36);
    if(border(x,z)<1 || riverDistance(x,z)<-.4 || (Math.abs(x-cx)<14 && Math.abs(z-cz)<13) || Math.min(pathDistance(x,z,pathPoints),pathDistance(x,z,sidePath))<3) continue;
    if(i%3===0) rock(x,z,.6+random()*1.65);
    else cluster(x,land(x,z),z,1.45+random()*2.1,1+random()*1.35,1.5+random()*1.7,[0x4a7544,0x5d8949,0x71984b,0x87a852,0x9cb75e],.28);
  }
  for(let i=0;i<1000;i++) {
    const x=random()*102-51,z=random()*72-36, xx=Math.floor(x),zz=Math.floor(z), y=land(xx,zz);
    if(border(xx,zz)<0 || riverDistance(xx,zz)<.4 || (Math.abs(x-cx)<13 && Math.abs(z-cz)<12) || Math.min(pathDistance(x,z,pathPoints),pathDistance(x,z,sidePath))<2.8) continue;
    if(i%4===0) {
      const col=pick([0xf1c7ad,0xe6a4b2,0xf0d490,0xdfd1b6]);
      for(let j=0;j<3;j++) {
        const a=x+random()*.95,b=z+random()*.8,h=.37+random()*.7;
        fill(a,y,b,.15,h,.15,0x607a3d);
        centered(a,y+h,b,.53,.24,.53,col);
      }
    } else {
      const c=pick([0x9db461,0x698b44,0xadc274,0x869e4d]);
      fill(x,y-.08,z,.30,.7+random()*.65,.31,c);
      fill(x+.38,y-.07,z+.1,.31,.5,.3,c);
    }
  }
  // Lily pads and pale ripples sit just above the water surface.
  for(let i=0;i<130;i++) {
    const [x,y,z]=pick(waterTiles);
    if(riverDistance(x,z)<-1.1 && i%4===0 && z<7) {
      centered(x,y,z,1.3,.11,1.1,0x72a06c);
      centered(x-.2,y+.12,z,.75,.06,.85,0x91b578);
      if(i%12===0) centered(x,y+.19,z,.45,.36,.45,0xe6a7ae);
    }
  }
  // Low timber fences trace the outer bank without enclosing the foreground.
  function fence(x,z,count,alongX) {
    for(let i=0;i<count;i++) {
      const a=x+(alongX?i*3:0), b=z+(alongX?0:i*3),y=land(a,b);
      centered(a,y,b,.55,2.8,.55,0x8e7050);
      if(i+1<count) for(const h of [.8,1.8]) centered(a+(alongX?1.5:0),y+h,b+(alongX?0:1.5),alongX?3:.35,.35,alongX?.35:3,0xb29464);
    }
  }
  fence(-39,-31,14,true); fence(46,-19,10,false); fence(-47,1,7,false);
  // A vermilion torii frames the entrance to the western path.
  const gx=-29,gz=24,gy=land(gx,gz);
  for(const s of [-1,1]){
    centered(gx,gy,gz+s*3.3,1.2,1.1,1.2,0x626b60);
    centered(gx,gy+.7,gz+s*3.3,.92,7.1,.92,vermilion);
  }
  centered(gx,gy+5.55,gz,.75,.63,8.3,red);
  centered(gx,gy+7.25,gz,1.15,.78,10.15,vermilion);
  centered(gx,gy+7.98,gz,1.4,.42,10.85,0x44524c);
  for(const s of [-1,1]) centered(gx,gy+8.22,gz+s*5.13,1.4,.34,1.18,0x44524c);
  centered(gx+.42,gy+6.0,gz,.38,1.32,1.05,0x554635);
  function lantern(x,z,s=1) {
    const y=land(Math.floor(x),Math.floor(z)), stone=0x8d9180;
    const part=(h,w,ht,d,c)=>centered(x,y+h*s,z,w*s,ht*s,d*s,c);
    part(0,2.55,.48,2.55,0x888c7f); part(.48,1.8,.47,1.8,0xadb0a0);
    part(.95,1.02,1.85,1.02,stone); part(2.8,2.05,.43,2.05,0x9fa38d);
    part(3.23,2.3,.32,2.3,stone); part(3.55,1.54,1.28,1.54,0xb0a791|(PAPER<<24));
    for(const a of [-.8,.8]) for(const b of [-.8,.8]) centered(x+a*s,y+3.5*s,z+b*s,.32*s,1.43*s,.32*s,0x656e60);
    part(4.88,2.96,.41,2.96,0x6e796c); part(5.29,2.35,.4,2.35,0x939b86);
    part(5.69,1.65,.32,1.65,0x9ea38f); part(6,1,.38,1,0x8c9580); part(6.38,.58,.64,.58,0xa4a993);
    lamps.push([x,y+4.16*s,z,9.5]);
  }
  lantern(-13,7,1.05); lantern(-2,7,1.05); lantern(5,17,.95); lantern(29,16,.9); lantern(-23,17,.84); lantern(25,-7,.85);
  // Fallen petals on the paths and under the flowering trees.
  for(let i=0;i<250;i++) {
    const c=pick(blossoms),x=c[0]+(random()-.5)*12,z=c[2]+(random()-.5)*13;
    if(border(x,z)<1 || (Math.abs(x-cx)<13&&Math.abs(z-cz)<12)) continue;
    centered(x,land(Math.floor(x),Math.floor(z))+.28,z,.3+random()*.4,.11,.26,pick([0xe5adad,0xf0bec1,0xcb8b95]));
  }
  return {W,D,H,X0,Z0,Y0,cells,details,lamps,blossoms,waterTiles,falls};
};
