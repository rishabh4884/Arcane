import * as THREE from 'three';
import type { TreePlacement } from '../woodlandLayout.ts';

// Pick individual trees by their root positions. The path doubles back
// here, so even an adjacent trunk can belong to a different clearing.
const shoulders:Record<string,number[][]>={
  oak_edge_a:[[-10,10],[13.10,18.19],[-27.69,31.27],[-13.87,4.04]],
  oak_edge_b:[[-19.80,28.02],[-14.41,19.20],[7.90,36.36]],
};

/** On the exposed shoulders of the last meadow the old trees trail low
 * over the grass. In their lee a tall, narrow fork reaches back into the sky. */
export function meadowOaks(trees:TreePlacement[]) {
  const open:TreePlacement[]=[], sheltered:TreePlacement[]=[];
  for(const tree of trees){
    const {kind,x,z}=tree;
    const exposed=shoulders[kind]?.some(([sx,sz])=>Math.hypot(sx-x,sz-z)<.1);
    (exposed?open:sheltered).push(tree);
  }
  return {open,sheltered};
}

/** Bend the entire living section, including twigs, at all three distances.
 * Keep the coordinates that the bark was painted on. Transformed positions
 * feed the shadow camera and overhead shelter as well as the moving lens. */
export function meadowCrown(source:THREE.BufferGeometry,kind:string){
  const g=source.clone();
  const pos=g.getAttribute('position'),norm=g.getAttribute('normal'),paint=g.getAttribute('color');
  g.setAttribute('barkPoint',pos.clone());
  const low=kind==='oak_edge_b';
  const n=new THREE.Vector3();
  const ease=THREE.MathUtils.smoothstep;
  function grow(x:number,y:number,z:number,out:THREE.Vector3) {
    const fork=ease(y,1.87,5.66), tip=ease(y,4.14,10.4);
    if(low){
      // Bow the short upwind arm. Lift the crook before the long fan
      // sweeps over the opening the antlered figures walk through.
      const wrist=ease(x,1.34,4.52),curl=ease(x,4.23,6.89);
      const u=x*(1+.19*tip)+1.09*fork+1.03*tip;
      const lift=ease(x,.46,3.72)*ease(y,1.87,4.1);
      const height=y-.96*fork-.50*tip+fork*(-1.02*wrist+.58*curl-.12*z)
        +lift*(1.92-.82*tip);
      out.set(u,height,z*(1-.08*tip)-.55*fork+.83*tip+.40*wrist*fork);
    }else{
      // A narrow waist and a returning leader. The two sides of the
      // crown spring at different heights instead of forming a table.
      const u=x*(1-.22*tip)-.76*fork+1.72*tip;
      const height=y+.16*(y-1.87)*fork-.14*z*tip;
      out.set(u,height,z*(1-.26*tip)+.56*fork+.65*tip);
    }
    return out;
  }
  const p=new THREE.Vector3(),dx=p.clone(),dy=p.clone(),dz=p.clone();
  const jacobian=new THREE.Matrix3();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    if(y<=1.87)continue;
    grow(x,y,z,p);
    pos.setXYZ(i,p.x,p.y,p.z);
    // Preserve the sculpt's smooth normals across the twisted fork.
    grow(x+.001,y,z,dx).sub(p).multiplyScalar(1000);
    grow(x,y+.001,z,dy).sub(p).multiplyScalar(1000);
    grow(x,y,z+.001,dz).sub(p).multiplyScalar(1000);
    jacobian.set(dx.x,dy.x,dz.x,dx.y,dy.y,dz.y,dx.z,dy.z,dz.z).invert().transpose();
    n.fromBufferAttribute(norm,i).applyMatrix3(jacobian).normalize();
    norm.setXYZ(i,n.x,n.y,n.z);
    if(paint.getW(i)>.5){
      const exposed=ease(n.y+.083*x,-.25,.86);
      const wash=low?.72+.59*exposed:.67+.39*exposed;
      paint.setXYZ(i,paint.getX(i)*wash*(low?1.21:.91),
        paint.getY(i)*wash,paint.getZ(i)*wash*(low?.84:1.16));
    }
  }
  g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}
