import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { watchAlder } from './watchAlder.ts';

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

/** The seated pose is measured from the old clearing, even when
 * the roots are planted in the raised earth of the walkable road. */
export function heraldPerch(ground:Ground, datum=ground(-.65,-10), prints:number[][]=[]):THREE.Mesh {
  const paint=new Paint();
  watchAlder(paint,ground,datum,prints);
  const tree=paint.mesh('The Herald’s split alder');
  const material=tree.material as THREE.Material;
  material.userData.livingWood=true;
  material.userData.paintedRim=.046;
  tree.castShadow=true;
  return tree;
}
