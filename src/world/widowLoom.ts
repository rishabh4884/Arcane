import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { tube, type V3 } from './rig/Body.ts';
import { canopyLight, CANOPY_LIGHT_GLSL } from './render/CanopyLight.ts';
import { INK } from './render/InkPaint.ts';

// Two storm-torn outriders, a deep cradle on the right bank and smaller
// pockets on either side of the old watercourse. Leave the track through
// the middle clear when the road returns from the south.
const sites = [
  // x, z, yaw, half span, hub height, lift at the left fork, drop, turns
  [ 1.9, 12.1, -.75, 2.25, 3.2,  .42, .82, 0],
  [11.7, -9.3,  .68, 1.81, 2.6, -.24, .57, 0],
  [ 3.6,  1.5,-1.15, 2.65, 3.3,  .23, .84, 5],
  [ 7.1,-14.5, -.69, 2.17, 2.1, -.39, .56, 3],
  [-9.5,-14.8,  .54, 3.13, 3.9,  .18, .88, 4],
  [-4.5,-24.6, -.81, 1.63, 2.8, -.38, .79, 2],
  [ 1.2,-26.2,  .21, 3.91, 4.6, -.18, .56, 4],
];
type Knot={p:THREE.Vector3;flex:number};
const knot=(p:THREE.Vector3,flex=0):Knot=>({p,flex});
const layer=()=>({xyz:[] as number[],flex:[] as number[],color:[] as number[],axis:[] as number[]});

function threads(data: ReturnType<typeof layer>, name:string, time:{value:number}) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(data.xyz,3));
  g.setAttribute('flex',new THREE.Float32BufferAttribute(data.flex,1));
  g.setAttribute('color',new THREE.Float32BufferAttribute(data.color,3));
  g.setAttribute('thread',new THREE.Float32BufferAttribute(data.axis,3));
  const material=new THREE.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,canopyLight,{uSilkTime:time,uMoon:INK.uMoonDir});
    shader.vertexShader=CANOPY_LIGHT_GLSL+`
      attribute float flex;
      attribute vec3 thread;
      uniform float uSilkTime;
      uniform vec3 uMoon;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      // All lines meeting at a knot use exactly the same displacement.
      vec3 transformed=position;
      float wind=sin(uSilkTime*1.27-position.x*.41-position.z*.38);
      float ripple=sin(uSilkTime*2.43+position.y*1.74-position.z*.46);
      transformed+=flex*(.124*wind+.045*ripple)*vec3(1.,.28,.79);
      vec3 wp=(modelMatrix*vec4(transformed,1.)).xyz;
      vec3 axis=normalize(mat3(modelMatrix)*thread);
      vec3 toEye=cameraPosition-wp;
      vec3 h=normalize(normalize(toEye)+uMoon);
      float gloss=1.-smoothstep(.025,.27,abs(dot(axis,h)));
      float moon=moonThroughWood(wp);
      vColor.rgb*=mix(.31,.67,moon)+gloss*(.18+.81*moon);
      vColor.rgb*=1.-.69*smoothstep(9.,29.,length(toEye));
    `);
  };
  const lines=new THREE.LineSegments(g,material);
  lines.name=name;
  return lines;
}

export function widowLoom(ground:(x:number,z:number)=>number,rng:()=>number,count:number,trial=false){
  const feet:{x:number,z:number,radius:number,height:number}[]=[];
  const wood=new Paint(), silk=[layer(),layer(),layer()];
  const spans=sites.slice(0,count);
  if(trial && spans.length)spans[0]=[5.6,8.7,-.75,2.25,3.2,.42,.82,0];
  for(const [w,[x,z,yaw,r,height,lift,drop,turns]] of spans.entries()){
    const centre=new THREE.Vector3(x,ground(x,z)+height,z);
    const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    const back=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const offset=(p:THREE.Vector3,u:number,y:number,v:number)=>
      p.clone().addScaledVector(right,u).addScaledVector(back,v).setY(p.y+y);
    const point=(u:number,y:number,v:number)=>offset(centre,r*u,r*y,r*v);
    const span=[point(-1.02,.76+lift,-.14),point(1.11,.69-lift,.21),
      point(.56+lift*.42,-drop*.74,.49),point(-.69+lift*.31,-drop,-.38)];
    for(const [index,lower] of [[0,3],[1,2]]){
      const side=index?1:-1,top=span[index],low=span[lower];
      const forked=w===5||w===3;
      const foot=forked?point(.17*side,-1,0):
        offset(low,side*(.49+.37*Math.sin(w+index)),0,-.38);
      const soil=ground(foot.x,foot.z);
      foot.y=soil-.19;
      low.y=Math.max(soil+.61,low.y);
      const knee=offset(foot.clone().lerp(low,.46),forked?-.09*side:.24*side,0,.24);
      const crook=offset(low.clone().lerp(top,.54),.38*side,0,-.12);
      const tip=offset(top,-side*(.48+.26*Math.sin(w)),.34,.18);
      const spur=offset(crook,side*(.63+.2*Math.cos(w)),.91,-.36);
      const girth=(index?.23:.31)*(.74+r*.11);
      if(!forked||index===0){
        const seat=forked?centre:foot;
        feet.push({x:seat.x,z:seat.z,radius:forked?.17*r+girth:girth*1.13,height:height+.33*r});
      }
      const limb=(ps:THREE.Vector3[],rs:number[],color:string,root=false)=>{
        const geometry=tube(ps.map(p=>p.toArray() as V3),rs,
          {radial:root?7:9,segments:ps.length*4,wobble:.083,seed:w*3+index});
        wood.add(geometry,color,root?soil+.22:undefined);
      };
      limb([foot,knee,low,crook,top,tip],[girth*1.66,girth,.22,.18,.094,.014],'#685447',true);
      limb([low.clone().lerp(crook,.79),crook,offset(spur,0,-.32,.08),spur],
        [.105,.15,.082,.052],'#79604c');
      limb([spur,offset(spur,-.021*side,.073,0)],[.05,.034],'#ba9667');
      const fork=offset(top,side*.36,.43+.29*Math.sin(w+side),-.18);
      limb([top.clone().lerp(crook,.08),top,fork],[.069,.085,.016],'#917055');
      if((w+index)%3!==1){
        const elbow=offset(low,.48*side,.36,-.18);
        limb([low,elbow,offset(elbow,.32*side,.09,.08),offset(elbow,.61*side,.31,.18)],
          [.15,.082,.053,.008],'#655043');
      }
      // The last of the autumn leaves. A russet fold at a split draws
      // the eye to the place where the load passes from silk into wood.
      if((w+index)%3===0 || w===2){
        const twig=offset(fork,side*.32,.12,.17);
        limb([fork,twig],[.025,.011],'#876248');
        for(const sign of [-1,1]){
          const centre=offset(twig,sign*.11,.085,.1);
          const end=offset(centre,sign*.16,.03,.13);
          const leaf=tube([twig,centre,end].map(p=>p.toArray() as V3),[.007,.09,.004],
            {radial:5,segments:6,flatten:{axis:[0,1,0],amount:.75}});
          wood.add(leaf,sign>0?'#a87d44':'#885437');
        }
      }
      for(const sign of [-1,1]){
        const end=offset(foot,sign*(.79+.23*Math.sin(w+index)),0,sign===1?.68:-.38);
        end.y=ground(end.x,end.z)-.15;
        const swell=offset(foot,sign*.27,.34,.05);
        limb([knee,swell,swell.clone().lerp(end,.61),end],[girth*.43,girth*.76,.1,.024],'#57483c',true);
      }
    }
    const dest=silk[w===0?1:w===1?2:0];
    const write=(a:Knot,b:Knot,tint:number)=>{
      const axis=b.p.clone().sub(a.p).normalize();
      for(const v of [a,b]){
        dest.xyz.push(v.p.x,v.p.y,v.p.z);dest.flex.push(v.flex);
        dest.color.push(.34*tint,.46*tint,.58*tint);
        dest.axis.push(axis.x,axis.y,axis.z);
      }
    };
    const curve=(a:Knot,b:Knot,sag:number,slack:number,tint:number)=>{
      let prev=a;
      for(let i=1;i<=5;i++){
        const u=i/5,bow=4*u*(1-u);
        const p=a.p.clone().lerp(b.p,u);p.y-=sag*bow;
        p.addScaledVector(back,sag*.46*bow);
        const v=i===5?b:knot(p,THREE.MathUtils.lerp(a.flex,b.flex,u)+slack*bow);
        write(prev,v,tint);prev=v;
      }
    };
    const pins=span.map(p=>knot(p));
    const loose=(pin:Knot,drift:number,fall:number)=>{
      const end=knot(offset(pin.p,drift*r,-fall*r,r*.11),1.26);
      curve(pin,end,.09*r,.22,1.45);
    };
    if(w===0){
      const belly=knot(point(.29,.27,.26),.44);
      curve(pins[0],belly,r*.13,.11,1.46);curve(belly,pins[1],r*.07,.07,1.8);
      loose(belly,.12,.66);continue;
    }
    if(w===1){
      loose(pins[0],.14,.82);loose(pins[1],-.31,1.19);
      loose(pins[1],-.14,.41);continue;
    }
    // The catch hangs inside a much wider broken frame. Its guy strands
    // converge at different distances from the crooks, like a hammock.
    const hub=knot(point(-lift*.46,-.09,.14+.21*Math.cos(w)),.33);
    const frame=pins.map(({p},i)=>knot(p.clone().lerp(hub.p,.11+.23*rng()),.11));
    const rim:Knot[]=[];
    for(let i=0;i<4;i++){
      const a=frame[i],b=frame[(i+1)%4],pin=pins[i];
      curve(pin,a,.024*r,.05,1.63);
      const tie=knot(pin.p.clone().lerp(a.p,.4),a.flex*.4+.048);
      tie.p.y-=.024*r*.96;tie.p.addScaledVector(back,.024*r*.96*.46);
      const turn=span[3-i].clone().sub(pin.p).normalize();
      write(knot(pin.p.clone().addScaledVector(turn,.089)),tie,1.62);
      const n=i===0?4:i===2?3:2;
      for(let j=0;j<n;j++){
        const u=j===0?0:(j+.4*rng()-.2)/n, bend=4*u*(1-u);
        const p=a.p.clone().lerp(b.p,u).lerp(hub.p,bend*(i===0?.32:.17));
        p.y-=bend*r*(i===0?.11:.035);
        rim.push(knot(p,a.flex+.15*bend));
      }
    }
    const n=rim.length;
    const spokes=rim.map((p,i)=>{
      curve(p,rim[(i+1)%n],.037*r,.051,.82+.64*rng());
      // The capture turns and radials share literal vertices in the
      // resting shape as well as under wind. Leave a bite out of one side.
      const row=[hub];
      for(let j=0;j<turns;j++){
        const u=.09+.79*(j+i/n)/turns+.031*Math.sin(i*2+j*.38);
        const q=hub.p.clone().lerp(p.p,u), bow=4*u*(1-u);
        q.y-=.023*r*bow;
        row.push(knot(q,THREE.MathUtils.lerp(hub.flex,p.flex,u)+.038*bow));
      }
      row.push(p);
      for(let j=1;j<row.length;j++)write(row[j-1],row[j],.68+.46*rng());
      return row;
    });
    for(let j=1;j<=turns;j++)for(let i=0;i<n;i++){
      if(i===n-1 && j===turns)continue;
      if(j>=turns-1 && (i+w*3)%n<2){
        if(j===turns && (i+w*3)%n===0)loose(spokes[i][j],.04,.22);
        continue;
      }
      const next=spokes[(i+1)%n][j+(i===n-1?1:0)];
      curve(spokes[i][j],next,r*(.008+.039*j/turns),.09*j/turns,.46+.76*rng());
    }
  }
  const supports=wood.mesh('Split hazel carrying the nursery silk');
  (supports.material as THREE.Material).userData.livingWood=true;
  (supports.material as THREE.Material).userData.paintedRim=.12;
  supports.castShadow=true;
  const time={value:0},reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const [lattice,leads,remnants]=silk.map((data,i)=>threads(data,['Nursery webs','Approach silk','Torn silk'][i],time));
  return {supports,feet,lattice,leads,remnants,update:(t:number)=>{time.value=reduced?.matches?0:t;}};
}
