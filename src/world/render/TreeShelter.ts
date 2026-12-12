import * as THREE from 'three';
import type { TreePlacement } from '../woodlandLayout.ts';

/** A plan view of one sculpt. The top of its wood and crown describes overhead
 * shelter, while low wood records the actual spread of its buttress roots. */
export class TreeShelter {
  private readonly size = 96;
  private readonly step: number;
  private readonly left: number;
  private readonly back: number;
  private readonly roof = new Float32Array(this.size ** 2).fill(-Infinity);
  private readonly roots = new Float32Array(this.size ** 2);

  constructor(model: THREE.BufferGeometry) {
    model.computeBoundingBox();
    const box = model.boundingBox!;
    this.left = box.min.x - .5;
    this.back = box.min.z - .5;
    this.step = (Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + 1) / this.size;
    const points = model.getAttribute('position');
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const index = model.getIndex();
    const count = index?.count ?? points.count;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(points, index?.getX(i) ?? i);
      b.fromBufferAttribute(points, index?.getX(i + 1) ?? i + 1);
      c.fromBufferAttribute(points, index?.getX(i + 2) ?? i + 2);
      const bx = b.x-a.x, bz = b.z-a.z, cx = c.x-a.x, cz = c.z-a.z;
      const area = bx*cz-bz*cx;
      if (Math.abs(area) < 1e-8) continue;
      const x0 = Math.floor((Math.min(a.x,b.x,c.x)-this.left)/this.step);
      const x1 = Math.floor((Math.max(a.x,b.x,c.x)-this.left)/this.step);
      const z0 = Math.floor((Math.min(a.z,b.z,c.z)-this.back)/this.step);
      const z1 = Math.floor((Math.max(a.z,b.z,c.z)-this.back)/this.step);
      for(let row=z0;row<=z1;row++) for(let col=x0;col<=x1;col++) {
        const dx=this.left+(col+.5)*this.step-a.x, dz=this.back+(row+.5)*this.step-a.z;
        const u=(dx*cz-dz*cx)/area, v=(bx*dz-bz*dx)/area;
        if(u<0 || v<0 || u+v>1) continue;
        const y=a.y+u*(b.y-a.y)+v*(c.y-a.y), k=row*this.size+col;
        this.roof[k]=Math.max(this.roof[k],y);
        this.roots[k]=Math.max(this.roots[k],1-THREE.MathUtils.smoothstep(y,.12,.9));
      }
    }
  }

  private sample(field: Float32Array,x:number,z:number,outside:number) {
    const col=Math.floor((x-this.left)/this.step),row=Math.floor((z-this.back)/this.step);
    return col>=0 && row>=0 && col<this.size && row<this.size ? field[row*this.size+col] : outside;
  }

  shade(geometry:THREE.BufferGeometry) {
    const pos=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
    const shelter=new Uint8Array(pos.count);
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i)+normal.getX(i)*.16,z=pos.getZ(i)+normal.getZ(i)*.16,y=pos.getY(i);
      let cover=0;
      for(const [dx,dz] of skySamples){
        const top=this.sample(this.roof,x+dx,z+dz,-Infinity);
        cover+=THREE.MathUtils.smoothstep(top-y,.22,1.85);
      }
      shelter[i]=Math.round(255*cover/skySamples.length);
    }
    geometry.setAttribute('woodShelter',new THREE.BufferAttribute(shelter,1,true));
  }

  /** Record which vertical rays hit actual branches or leaves. Red holds the
   * old forest, green the younger trees that only exist on the live trail.
   * Filtered levels give us a small and a broad patch of sky at the foot. */
  stampSky(trees:TreePlacement[],texture:THREE.DataTexture,span:number,channel:0|1){
    const {data,width}=texture.image,unit=span/width;
    const pixel=(world:number)=>THREE.MathUtils.clamp(Math.floor(world/unit+width*.5),0,width-1);
    for(const tree of trees){
      const cos=Math.cos(tree.yaw),sin=Math.sin(tree.yaw);
      const extent=this.size*this.step;
      const reach=tree.scale*Math.hypot(Math.max(-this.left,this.left+extent),Math.max(-this.back,this.back+extent));
      for(let z=pixel(tree.z-reach);z<=pixel(tree.z+reach);z++){
        for(let x=pixel(tree.x-reach);x<=pixel(tree.x+reach);x++){
          const dx=((x+.5-width*.5)*unit-tree.x)/tree.scale,dz=((z+.5-width*.5)*unit-tree.z)/tree.scale;
          const top=this.sample(this.roof,cos*dx-sin*dz,sin*dx+cos*dz,0)*tree.scale;
          if(top<2.5)continue;
          const k=4*(z*width+x)+channel;
          data[k]=Math.max(data[k],Math.round(255*THREE.MathUtils.smoothstep(top,2.5,6.5)));
        }
      }
    }
    texture.needsUpdate=true;
  }

  /** Write into the unused alpha of the existing ground map. A narrow contact
   * core under each real toe fades into sheltered leaf mould on its banks. */
  stampRoots(trees:Pick<TreePlacement,"x"|"z"|"scale"|"yaw">[],texture:THREE.DataTexture,span:number) {
    const {data,width}=texture.image,unit=span/width;
    for(const tree of trees){
      const cos=Math.cos(tree.yaw),sin=Math.sin(tree.yaw);
      const reach=5.5*tree.scale;
      const pixel=(world:number)=>THREE.MathUtils.clamp(Math.floor(world/unit+width*.5),0,width-1);
      for(let z=pixel(tree.z-reach);z<=pixel(tree.z+reach);z++){
        for(let x=pixel(tree.x-reach);x<=pixel(tree.x+reach);x++){
          const dx=((x+.5-width*.5)*unit-tree.x)/tree.scale,dz=((z+.5-width*.5)*unit-tree.z)/tree.scale;
          const u=cos*dx-sin*dz,v=sin*dx+cos*dz;
          let contact=2*this.sample(this.roots,u,v,0);
          for(const [sx,sz] of skySamples) contact+=this.sample(this.roots,u+sx*.58,v+sz*.58,0);
          const k=4*(z*width+x)+3;
          data[k]=Math.max(data[k],Math.round(contact*255/(skySamples.length+2)));
        }
      }
    }
    texture.needsUpdate=true;
  }
}
const skySamples = [[0,0],[.44,.11],[-.37,.19],[.09,-.44],[.64,-.40],[-.55,-.50],[.12,.76]];
