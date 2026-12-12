import { chapelGarden, chapelPaint } from './chapelGarden.ts';
import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { tube, type V3 } from './rig/Body.ts';
import { vesperPool } from './chapelWater.ts';

type Ground=(x:number,z:number)=>number;
type Pair=[number,number];

function relief(points:Pair[],depth:number,bevel=.023) {
  const shape=new THREE.Shape();
  points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:bevel,
    bevelSize:bevel,bevelSegments:2,steps:1}).translate(0,0,-depth/2);
}

// Two narrowing sweeps leave a lancet of night where the bell once hung.
// All the archivolts spring from the same course on the two piers.
const spring=3.38, offset=.76;
function arc(side:number,inside:number,outside:number,start:number,stop:number):Pair[] {
  const outline:Pair[]=[];
  for(const radius of [outside,inside]){
    const angle=Math.acos(offset/radius);
    for(let i=0;i<=6;i++){
      const u=radius===outside?i/6:1-i/6;
      const a=angle*(start+(stop-start)*u);
      outline.push([side*(radius*Math.cos(a)-offset),spring+radius*Math.sin(a)]);
    }
  }
  return outline;
}

export function chapelStone(ground:Ground,random:()=>number) {
  const paint=new Paint();
  const wall=['#606466','#70746e','#747169','#656c69'];
  const slab=(x:number,y:number,z:number,w:number,h:number,d:number,color:string,lean=0)=>{
    const l=-w*.5,r=w*.5,chip=Math.min(h*.29,.05+random()*.13);
    const g=relief([[l,0],[r-.048,.003],[r,.06],[r,h-chip*.56],[r-chip,h],[l+chip*.38,h-.012],[l,h-chip]],d);
    paint.add(g.rotateY(lean).translate(x,y,z),color,.57);
  };
  for(const s of [-1,1]) {
    const x=s*2.13;
    // The darker inner shell closes the seams even in a low reverse view.
    paint.add(relief(arc(s,2.45,3.38,0,1),1.08,.01),'#424949');
    for(let i=0;i<6;i++){
      const a=i/6+.003,b=(i+1)/6-.003;
      const depth=1.23+.06*random();
      paint.add(relief(arc(s,2.52,3.35,a,b),depth,.013),wall[(i+(s===1?2:0))%4]);
    }
    paint.add(relief(arc(s,2.37,2.51,0,1),1.3),'#85857a');
    paint.add(relief(arc(s,3.35,3.52,0,1),1.48),'#737b68');
    // The foot widens into a rounded, water-stained buttress. One narrower
    // rib continues the reveal down the inside of the door.
    const bottom=Math.min(-.28,ground(x,0)-.24);
    slab(x,bottom,0,1.05,.85-bottom,1.48,'#535a59');
    slab(x,.78,0,1.15,.17,1.6,'#727565');
    slab(x,.95,0,.93,1.98,1.25,'#6a716f');
    slab(x,2.92,0,1.04,.26,1.36,'#505756');
    slab(x,3.17,0,1.24,.21,1.54,'#848476');
    for(const face of [-1,1]){
      const rib=s*1.77;
      paint.add(tube([[rib,.88,face*.58],[rib,1.08,face*.62],[rib,2.75,face*.62],[rib,3.06,face*.59]],
        [.21,.145,.133,.19],{radial:9,segments:8}),'#80827a',.80);
      // Inset rush on each pier, with the lines worn away below the old flood.
      const rune=relief([[-.082,0],[-.099,.78],[0,1.26],[.083,.86],[.05,.34]],.026,.009);
      paint.add(rune.translate(x,1.38,face*.65),'#46534e');
      paint.add(relief([[0,0],[-.15,.24],[0,.57],[.15,.24]],.035,.01)
        .translate(x,2.39,face*.65),'#8d805c');
    }
    // Broken ends of the nave. Follow a diagonal shear through the masonry
    // on the high bank. Across the door only a sliver of the cornice remains.
    const wallCut=(path:Pair[],colour:string,d:number,z=-.1) =>
      paint.add(relief(path.map(([u,v])=>[s*u,v]),d,.028).translate(0,0,z),colour,.48);
    const foot=Math.min(-.36,ground(s*4.1,-.1)-.30);
    wallCut([[2.46,foot],[4.63,foot],[4.69,.12],[4.55,.37],[3.61,.57],[2.54,.53]],'#595f5b',1.02);
    if(s<0){
      wallCut([[2.51,.47],[3.55,.52],[4.36,.38],[4.25,.87],[4.03,.94],[3.72,1.37],[3.53,1.46],[2.51,1.33]],'#63665f',.97);
      wallCut([[2.5,1.29],[3.49,1.43],[3.81,1.29],[3.72,1.8],[3.53,1.96],[3.43,2.37],[2.51,2.32]],'#74756a',.85);
      wallCut([[2.46,2.28],[3.48,2.34],[3.64,2.49],[3.35,2.57],[3.02,2.54],[2.49,2.69]],'#818269',1.06);
      wallCut([[2.55,2.57],[2.87,2.56],[3.06,2.8],[2.86,2.86],[2.53,3.02]],'#6a6f63',.78);
    }else{
      wallCut([[2.54,.43],[3.95,.48],[3.74,.83],[3.33,.85],[3.12,1.27],[2.54,1.33]],'#6a706c',.93);
      wallCut([[2.45,1.25],[3.11,1.23],[3.26,1.39],[3.08,1.57],[2.46,1.68]],'#7f806d',1.08);
    }
    // The buttress slopes into the footprint. Its stone nose has spalled
    // away, exposing the darker core in the shadow of the cap.
    wallCut([[2.52,foot],[3.73,foot],[3.57,.48],[3.34,.87],[2.53,.98]],'#565f59',1.26,.36);
    wallCut([[2.48,.94],[3.39,.8],[3.47,.90],[3.33,1.04],[2.50,1.18]],'#787964',1.28,.36);
    wallCut([[2.51,1.13],[3.20,1.03],[2.94,1.45],[2.56,1.73]],'#6a716a',.87,.30);
    const bed=ground(s*4.22,.54);
    wallCut([[3.65,bed-.37],[4.84,bed-.32],[4.73,bed+.06],[4.46,bed+.19],[3.77,bed+.34]],'#646956',.92,.58);
  }
  // The wet wall supports a single pennant of pennywort. Growth tips turn
  // towards the water, away from the stone, in alternating pairs.
  for(const [x,h,drift] of [[-3.48,1.45,-.28],[-3.31,.82,.16],[-3.57,.54,-.22]]){
    const at=(u:number):V3=>[x+drift*u+.05*Math.sin(u*7),2.52-h*u,.49+.055*Math.sin(5*u)+.14*u];
    paint.add(tube([[x+.15,2.46,.22],at(0),at(.36),at(.65),at(1)],[.021,.018,.016,.011,.006],{radial:5}),'#41422e');
    for(let i=0;i<h*9;i++){
      const u=(i+.19)/(h*9),[ox,oy,oz]=at(u),sign=i%2?1:-1;
      const w=(.104+.053*random())*(1.-.57*u);
      const points=[ox,oy,oz,ox+sign*w*.52,oy+w*.21,oz+w*.48,
        ox+sign*w*1.16,oy-w*.07,oz+w*.65,ox+sign*w,oy-w*1.14,oz+w*1.18,
        ox+sign*w*.18,oy-w*.64,oz+w*.52,ox+sign*w*.57,oy-w*.36,oz+w*.95];
      const leaf=new THREE.BufferGeometry();
      leaf.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      leaf.setIndex([0,1,5,1,2,5,2,3,5,3,4,5,4,0,5]);leaf.computeVertexNormals();
      paint.add(leaf,i%3?'#44523b':'#74764a');
    }
  }
  // The little bronze lily above the opening once told travellers where
  // they could draw water. Its silhouette continues the point of the arch.
  const crest=6.22;
  paint.add(relief([[-.18,crest-.69],[.18,crest-.69],[.42,crest+.41],[0,crest+.91],[-.42,crest+.41]],1.54),'#626964');
  for(const face of [-1,1]){
    for(const [tilt,h] of [[-.81,.48],[0,.89],[.81,.48]]){
      const leaf=relief([[0,0],[-.10,h*.51],[0,h],[.10,h*.51]],.045,.008);
      paint.add(leaf.rotateZ(tilt).translate(0,crest-.32,face*.802),tilt===0?'#b99960':'#8d834f');
    }
  }
  // A high threshold and three broad steps tipping down into the pool.
  for (let i=0;i<4;i++) {
    const z=-.40+i*.56;
    slab(-.11+i*.08,-.21-i*.107,z,3.43-i*.16,.48,.62,i===0?'#88897e':'#7d8681',.025*i);
  }
  const timber=tube([[-2.21,3.64,-.10],[-.81,3.59,-.08],[.32,3.57,-.07],[2.19,3.67,-.1]],
      [.20,.16,.17,.19],{radial:5,segments:13,wobble:.055});
  paint.add(timber,'#57402d');
  for (const s of [-1,1]) {
    paint.add(tube([[s*1.82,2.58,-.07],[s*1.46,3.14,-.05],[s*.93,3.53,-.08]],
      [.125,.105,.11],{radial:5,segments:9}),'#614c36');
  }
  paint.add(new THREE.TorusGeometry(.137,.033,9,23).translate(.13,3.38,-.07),'#9e7853');
  const stone=paint.mesh('Lily door and the flooded steps');
  (stone.material as THREE.Material).userData.paintedRim=.075;
  stone.castShadow=true;stone.receiveShadow=true;
  return stone;
}

function bellPull() {
  const paint=new Paint();
  for(let strand=0;strand<3;strand++){
    const points:V3[]=[];
    for(let i=0;i<=49;i++){
      const u=i/49,a=strand*Math.PI*2/3+u*21;
      points.push([Math.cos(a)*.023+.08*u*u,-2.35*u,.023*Math.sin(a)+.055*Math.sin(u*4)]);
    }
    paint.add(tube(points,[.024],{radial:5,segments:49}),strand===1?'#ad986e':'#837457');
  }
  for(let i=0;i<4;i++)paint.add(tube([[.08,-2.25,-.032],[.055+i*.017,-2.39,-.04],
    [-.023+i*.068,-2.48-.094*(i%3),-.08+i*.026]],[.023,.015,.003],{radial:5,segments:6}),'#ab9968');
  for(let i=0;i<4;i++)paint.add(new THREE.TorusGeometry(.056,.018,6,13)
    .rotateX(Math.PI/2).translate(.072,-2.18-i*.037,-.034),'#665039');
  const rope=paint.mesh('Frayed bell pull');
  (rope.material as THREE.Material).userData.paintedRim=.11;
  rope.position.set(.13,3.28,-.07);
  return rope;
}

export function drownedChapel(ground:Ground,random:()=>number) {
  const clock={value:0}, group=new THREE.Group(),rope=bellPull();
  group.name='The Drowned Chapel';
  const stone=chapelStone(ground,random);
  (stone.material as THREE.Material).dispose();
  stone.material=chapelPaint(clock);
  group.add(stone,rope,vesperPool(ground,clock),chapelGarden(ground,clock));
  const at=rope.geometry.attributes.position as THREE.BufferAttribute;
  const rest=at.array.slice();
  // A loose rope, with a delayed curl below the last whipping. The eyelet
  // remains fixed even when a gust pulls the frayed end across the water.
  const update=(t:number)=>{
    clock.value=t;
    const swing=Math.sin(t*1.24)*(.052+.024*Math.cos(.39*t));
    for(let i=0;i<at.count;i++){
      const y=rest[i*3+1],u=-y/2.56;
      const lean=swing+.018*u*Math.sin(t*2.48-2.3*u);
      at.setX(i,rest[i*3]-y*lean);
      at.setY(i,y*(1-.5*lean*lean));
    }
    at.needsUpdate=true;
  };
  return {group,update};
}
