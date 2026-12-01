import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tube, type V3 } from './rig/Body.ts';

type Ground = (x:number,z:number)=>number;

/** Batch the painted cuts of a landmark, keeping their individual colours and normals. */
export class Paint {
  private parts: THREE.BufferGeometry[] = [];
  add(geometry:THREE.BufferGeometry, pigment:string, wetLine?:number):void {
    const g=geometry.index ? geometry.toNonIndexed() : geometry;
    if(g!==geometry) geometry.dispose();
    const p=g.getAttribute('position'), n=g.getAttribute('normal');
    const base=new THREE.Color(pigment), moss=new THREE.Color('#617052'), c=new THREE.Color();
    const colors=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      const wash=.5+.5*Math.sin(x*2.4+z*.9+Math.sin(y*.8+z)*1.6);
      c.copy(base).multiplyScalar(.87+.19*wash);
      if(wetLine!==undefined){
        c.multiplyScalar(.63+.37*THREE.MathUtils.smoothstep(y,wetLine-.09,wetLine+.18));
        c.lerp(moss,Math.max(0,n.getY(i))*.55*wash);
      }
      c.toArray(colors,i*3);
    }
    for(const key of Object.keys(g.attributes)) if(key!=='position' && key!=='normal')g.deleteAttribute(key);
    g.setAttribute('color',new THREE.BufferAttribute(colors,3)); this.parts.push(g);
  }
  mesh(name:string):THREE.Mesh {
    const mesh=new THREE.Mesh(mergeGeometries(this.parts)!,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
    mesh.name=name;
    this.parts.forEach(g=>g.dispose());this.parts=[];
    return mesh;
  }
}

/** A storm-split alder. The branch sweeps back into the trunk below the Herald's sitting mark. */
export function heraldPerch(ground:Ground):THREE.Mesh {
  const paint=new Paint(), base=ground(-.65,-10);
  const limb=(points:V3[],r:number[],color:string,flat=0)=>{
    const g=tube(points,r,{radial:8,segments:13,wobble:.105,flatten:{axis:[0,1,0],amount:flat}});
    paint.add(g.translate(0,base,0),color);
  };
  const bark='#514130',wood='#9a7750', lip='#776246';
  limb([[1.46,ground(1.46,-11)-base-.29,-11],[1.3,1.25,-11.1],[.82,3.55,-11.13],[.93,5.55,-10.96],[.48,7.1,-11.3],[-.03,8.48,-11.84],[.61,9.86,-11.98],[1.38,10.69,-12.24]],[.82,.65,.48,.45,.34,.27,.19,.087],bark);
  for(let i=0;i<7;i++){
    const a=i*2.399,length=1.74+.63*Math.sin(i+1),x=Math.cos(a),z=Math.sin(a);
    const tx=1.46+length*x,tz=-11+length*z;
    limb([[1.25+.38*x,1.6+.26*Math.cos(i),-11.08+.38*z],[1.42+.58*x,.52,-11+.58*z],[1.46+length*.71*x,.16,-11+length*.71*z],[tx,ground(tx,tz)-base-.08,tz]],[.20,.32,.18,.025],i%3?bark:lip);
  }
  limb([[.98,4.58,-11.02],[.83,5.59,-10.92],[.41,6.17,-10.66],[-.65,6.45,-10],[-1.67,6.56,-10.08],[-2.58,6.86,-10.3],[-3.35,7.34,-10.14]],[.43,.45,.38,.27,.21,.13,.02],bark,.17);
  limb([[.88,4.94,-10.63],[.63,5.71,-10.56],[.24,6.01,-10.44],[-.58,6.25,-9.95],[-1.51,6.43,-9.99]],[.075,.12,.093,.058,.009],lip);
  limb([[-1.53,6.51,-10.09],[-1.88,6.91,-10.27],[-2.12,7.56,-10.62],[-2.82,7.95,-10.86]],[.19,.12,.07,.011],bark);
  limb([[-2.12,7.51,-10.61],[-2.16,7.88,-10.51],[-2.07,8.16,-10.58]],[.06,.028,.004],wood);
  limb([[.09,8.08,-11.55],[-.65,8.73,-11.58],[-1.22,9.74,-11.99],[-1.21,10.39,-12.08]],[.22,.14,.085,.031],bark);
  limb([[.44,7.15,-11.02],[.15,8.20,-11.55],[.36,9.27,-11.74],[.95,10.21,-11.95],[1.48,10.9,-12.23]],[.046,.095,.07,.05,.009],wood);
  // Bracket fungi occupy the sheltered side of the split, clear of his profile.
  for(let i=0;i<6;i++){
    const y=1.55+i*.31,x=1.34-.11*i,z=-10.58+.055*Math.sin(i);
    const width=.15+.085*(1+Math.sin(i*3));
    const cap=new THREE.SphereGeometry(1,12,7).scale(width,.059,width*.67).rotateZ(.1*Math.sin(i));
    paint.add(cap.translate(x,base+y,z),i%2?'#8b795b':'#ab916a');
  }
  return paint.mesh('The Herald’s split alder');
}

type Pt = [number,number];
function cutStone(polygon:Pt[],depth:number):THREE.BufferGeometry {
  const shape=new THREE.Shape();
  polygon.forEach(([x,y],i)=>{if(i) shape.lineTo(x,y);else shape.moveTo(x,y);});shape.closePath();
  return new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.032,bevelSize:.032,bevelSegments:1,steps:1}).translate(0,0,-depth/2);
}

export function drownedChapel(ground:Ground,random:()=>number):{masonry:THREE.Mesh;rope:THREE.Group} {
  const paint=new Paint(), z=-27, floor=ground(0,z), spring=floor+3.48;
  const stone=['#707665','#858474','#666e62','#827c68','#71786b'];
  const color=()=>stone[Math.floor(random()*stone.length)];
  const block=(x:number,y:number,dz:number,w:number,h:number,d:number,turn=0)=>{
    const l=-w*.5+.043,r=w*.5-.043,b=.036,t=h-.042, chip=.08+random()*.13;
    const g=cutStone([[l,b],[r,b],[r,t-chip*.4],[r-chip,t],[l+.06,t-.014],[l,t-.07]],d);
    paint.add(g.rotateY(turn).translate(x,y,dz),color(),floor+.78);
  };
  for(const side of [-1,1]){
    const x=side*2.57,foot=Math.min(ground(x,z)-.25,floor-.25);
    for(let row=0;row<6;row++){
      const rise=(spring-foot)/6;
      block(x,foot+row*rise,z,row===0?1.2:row===5?1.12:.95,rise,row===0?1.52:1.25);
    }
    for(let row=0;row<6;row++){
      let edge=3.04;const end=7.05-Math.max(0,row-(side===1?2:3))*.79;
      for(let k=0;edge<end-.25;k++){
        const span=Math.min(end-edge,k===0 && row%2?.63:1.1+random()*.33),cx=side*(edge+span/2);
        const footing=Math.min(floor-.3,ground(cx,z)-.22);
        block(cx,footing+row*.57,z,span,.57,.99);edge+=span;
      }
    }
    for(let k=0;k<3;k++) for(let row=0;row<4-k;row++){
      const cx=side*6.53,cz=z-1.05-k*1.05;
      block(cx,ground(cx,cz)-.23+row*.51,cz,1.07,.51,.89,Math.PI/2);
    }
    for(let j=0;j<3;j++)block(side*3.68,floor-.23+j*.58,z+.61-.12*j,1.08-j*.1,.58,1.35-.21*j);
  }
  // Two circular arcs spring from the piers and meet under the keystone.
  const outer=3.78,inner=2.99,offset=.84;
  const endAngle=Math.acos(offset/((outer+inner)*.5));
  for(const side of [-1,1]) for(let i=0;i<7;i++){
    const a=endAngle*i/7+.009,b=endAngle*(i+1)/7-.009;
    const edge=(r:number,ang:number):Pt=>[side*(r*Math.cos(ang)-offset),spring+r*Math.sin(ang)];
    const g=cutStone([edge(inner,a),edge(outer,a),edge(outer,b),edge(inner,b)],1.27);
    paint.add(g.translate(0,0,z),color(),floor+.78);
  }
  const crown=spring+Math.sin(endAngle)*(inner+outer)/2;
  paint.add(cutStone([[-.115,crown-.48],[.115,crown-.48],[.32,crown+.45],[-.31,crown+.45]],1.43).translate(0,0,z),'#96907c',floor+.78);
  const beamY=spring+.39;
  block(-2.51,spring-.04,z-.40,.74,.45,1.08);block(2.51,spring-.04,z-.40,.74,.45,1.08);
  const beam=tube([[-2.85,beamY+.08,z-.52],[-1,beamY,z-.52],[.29,beamY-.05,z-.5],[2.83,beamY+.12,z-.53]],[.20,.17,.16,.20],{radial:4,segments:8,wobble:.09});
  paint.add(beam,'#55432f');
  const eyelet=new THREE.TorusGeometry(.113,.027,7,16).translate(.29,beamY-.16,z-.5);
  paint.add(eyelet,'#534f40');
  const rope=new THREE.Group();rope.name='Abandoned bell pull';rope.position.set(.29,beamY-.259,z-.5);
  const braid=new Paint();
  for(let strand=0;strand<3;strand++){
    const points:V3[]=[];
    for(let i=0;i<=27;i++){const u=i/27,angle=strand*Math.PI*2/3+u*15;
      points.push([Math.cos(angle)*.017+u*u*.12,-2.49*u,.017*Math.sin(angle)+.055*Math.sin(u*4)]);}
    braid.add(tube(points,[.018],{radial:4,segments:27}),strand===1?'#a69674':'#887555');
  }
  for(let i=0;i<4;i++)braid.add(tube([[.12,-2.44,-.038],[.10+i*.015,-2.54,-.04],[.064+i*.035,-2.63-.042*(i%3),-.065+i*.015]],[.018,.012,.002],{radial:4,segments:4}),'#a39779');
  rope.add(braid.mesh('Frayed hemp'));
  return {masonry:paint.mesh('Drowned chapel masonry and belfry'),rope};
}
