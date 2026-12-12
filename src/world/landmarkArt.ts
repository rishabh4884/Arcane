import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tube, type V3 } from './rig/Body.ts';

type Ground = (x:number,z:number)=>number;

/** Batch the painted cuts of a landmark, keeping their individual colours and normals. */
export class Paint {
  private parts: THREE.BufferGeometry[] = [];
  /** A sculpt whose washes were already laid in along its growth lines. */
  painted(geometry:THREE.BufferGeometry):void {
    if(!geometry.index){this.parts.push(geometry);return;}
    this.parts.push(geometry.toNonIndexed());
    geometry.dispose();
  }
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
