import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Furrows, PATCH, type SoilPatch } from '../furrows.ts';
import { terrainHeight, type Obstacle } from '../spatial.ts';
import type { ParticleSystem } from '../particles.ts';

const BARK = new THREE.Color('#9c7958'), CHAR = new THREE.Color('#312d2b'), RIME = new THREE.Color('#a9cbd0');
const SPARK = new THREE.Color('#ffb64b'), SMOKE = new THREE.Color('#736b61');
const TILE = 12, CAPACITY = TILE * TILE;

/** A cut in the soil, two lifted lips, and snapped stubs. Coordinates are local to one patch;
 * instance tint carries the dry / burnt / frozen state without another draw. */
function remnant() {
  const shape: number[] = [], colors: number[] = [];
  const rows = [-1, -0.63, -0.1, 0.48, 1];
  const cross = [-0.66,-0.43,-0.12,0.06,0.28,0.56];
  const heights = [0,0.13,0.035,0.012,0.10,0];
  const shades = [0.75,1.06,0.29,0.22,0.79,0.59];
  function vertex(row: number, col: number) {
    shape.push(cross[col]*(0.87+0.13*Math.cos(row*2.4+col)) + Math.sin(row*1.7)*0.11, heights[col], rows[row]*1.24);
    const k = shades[col]; colors.push(k, k*0.86, k*0.70);
  }
  for (let r=0;r+1<rows.length;r++) for (let c=0;c+1<cross.length;c++) {
    vertex(r,c); vertex(r+1,c); vertex(r,c+1); vertex(r+1,c); vertex(r+1,c+1); vertex(r,c+1);
  }
  const earth=new THREE.BufferGeometry(); earth.setAttribute('position',new THREE.Float32BufferAttribute(shape,3));
  earth.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); earth.computeVertexNormals();
  const parts=[earth];
  for (let i=0;i<3;i++) {
    const g=new THREE.ConeGeometry(i===0?0.105:0.072,i===0?0.47:0.28,5).toNonIndexed();
    g.deleteAttribute('uv'); g.rotateX(0.40-i*0.34); g.rotateZ(i%2?0.72:-0.55); g.translate(0.14*(i-1),0.13,-0.72+i*0.62);
    const tint=new Float32Array(g.attributes.position.count*3);
    for(let j=0;j<tint.length;j+=3)tint.set([0.44,0.35,0.28],j);
    g.setAttribute('color',new THREE.BufferAttribute(tint,3));parts.push(g);
  }
  const merged=mergeGeometries(parts)!;parts.forEach(p=>p.dispose());return merged;
}

/** Shared ground response for both the projected paintings and the live-geometry wood. */
export class FurrowView {
  readonly group = new THREE.Group();
  private readonly geometry = remnant();
  private readonly material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.98,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  private readonly tiles = new Map<string, { mesh: THREE.InstancedMesh; slots: Map<number,number> }>();
  private readonly pose = new THREE.Object3D();
  private readonly v = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0,1,0);
  private readonly normal = new THREE.Vector3();
  private readonly flames: THREE.InstancedMesh;
  private readonly leaves: THREE.InstancedMesh;
  private readonly litter: { x:number; y:number; z:number; angle:number; age:number }[] = [];
  private clock=0;
  private smokeAt=0;
  private leafCursor=0;
  readonly firelight = new THREE.Vector3();
  private readonly cameraOffset = new THREE.Vector3();
  constructor(private readonly particles:ParticleSystem,private readonly mist:ParticleSystem) {
    this.group.name='Marks left in the Hushwood';
    const flame=new THREE.ConeGeometry(0.20,1,5,2); flame.translate(0,0.5,0);
    const pos=flame.attributes.position, colors:number[]=[];
    for(let i=0;i<pos.count;i++) { const u=pos.getY(i);pos.setX(i,pos.getX(i)+u*u*0.17); colors.push(1.65,0.11+0.75*(1-u),0.022+0.19*(1-u)); }
    flame.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    this.flames=new THREE.InstancedMesh(flame,new THREE.MeshBasicMaterial({vertexColors:true}),96);
    const leaf=new THREE.BufferGeometry(); leaf.setAttribute('position',new THREE.Float32BufferAttribute([0,0,-.18,-.071,-.02,-.03,0,.025,.075, 0,.025,.075,.071,-.02,-.02,0,0,-.18, -.071,-.02,-.03,0,0,.18,0,.025,.075, 0,.025,.075,0,0,.18,.071,-.02,-.02],3));
    this.leaves=new THREE.InstancedMesh(leaf,new THREE.MeshBasicMaterial({color:'#9b9655',side:THREE.DoubleSide}),40);
    for(const mesh of [this.flames,this.leaves]) { mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.group.add(mesh); }
  }

  clear() {
    for(const t of this.tiles.values()) { t.mesh.removeFromParent(); t.mesh.dispose(); }
    this.tiles.clear();this.litter.length=0;this.leaves.visible=this.flames.visible=false;
  }
  dispose() {
    this.clear();this.geometry.dispose();this.material.dispose();
    for(const mesh of [this.flames,this.leaves]) { mesh.dispose();mesh.geometry.dispose();(mesh.material as THREE.Material).dispose(); }
    this.group.removeFromParent();
  }

  private paint(p:SoilPatch, frozen:boolean) {
    const key=Math.floor(Math.round(p.x/PATCH)/TILE)+':'+Math.floor(Math.round(p.z/PATCH)/TILE);
    let tile=this.tiles.get(key);
    if(!tile){
      const mesh=new THREE.InstancedMesh(this.geometry,this.material,CAPACITY);
      mesh.count=0;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Fixed conservative bounds avoid recomputing every instance sphere as the ridge advances.
      mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3((Math.floor(Math.round(p.x/PATCH)/TILE)+0.5)*TILE*PATCH,0,(Math.floor(Math.round(p.z/PATCH)/TILE)+0.5)*TILE*PATCH),TILE*PATCH);
      tile={mesh,slots:new Map()};this.tiles.set(key,tile);this.group.add(mesh);
    }
    let slot=tile.slots.get(p.id);
    if(slot===undefined){
      slot=tile.mesh.count++;tile.slots.set(p.id,slot);
      this.pose.position.set(p.x,terrainHeight(p.x,p.z)+0.069,p.z);
      this.normal.set(terrainHeight(p.x-.1,p.z)-terrainHeight(p.x+.1,p.z),.2,terrainHeight(p.x,p.z-.1)-terrainHeight(p.x,p.z+.1)).normalize();
      this.pose.quaternion.setFromUnitVectors(this.up,this.normal);this.pose.rotateY(p.angle);
      this.pose.scale.setScalar(1);this.pose.updateMatrix();tile.mesh.setMatrixAt(slot,this.pose.matrix);tile.mesh.instanceMatrix.needsUpdate=true;
    }
    tile.mesh.setColorAt(slot,frozen?RIME:p.charred?CHAR:BARK);tile.mesh.instanceColor!.needsUpdate=true;
  }

  shed(tree:Obstacle) {
    for(let i=0;i<6;i++) {
      const a = tree.x*.91+tree.z*.16+i*2.4;
      const item={x:tree.x+Math.cos(a)*tree.radius*1.8,y:terrainHeight(tree.x,tree.z)+Math.min(6,tree.height*.48)+Math.sin(a)*0.9,z:tree.z+Math.sin(a)*tree.radius*1.8,angle:a,age:0};
      if(this.litter.length<40)this.litter.push(item);else this.litter[this.leafCursor++%40]=item;
    }
  }

  /** Returns the strength of the nearest burning patch for the shared painted-world light. */
  update(soil:Furrows,dt:number,calm:boolean,eye:THREE.Vector3): number {
    this.clock+=dt;
    // Old campaigns can contain many marks. Upload them over several frames on a revisit.
    let uploads=0;
    for(const id of soil.changed){
      const p=soil.patches.get(id);if(p)this.paint(p,soil.ice.has(id));soil.changed.delete(id);
      if(++uploads>=192)break;
    }
    let n=0;
    const puff=dt>0 && this.clock>=this.smokeAt;
    let smoke=0, nearest=Infinity, light=0;
    for(const [id,ttl] of soil.burning) {
      if(n>=this.flames.instanceMatrix.count)break;
      const p=soil.patches.get(id)!;const y=terrainHeight(p.x,p.z)+0.10;
      const heat=Math.min(1,ttl*3), wobble=calm?0.5:Math.sin(this.clock*14+id)*.5+.5;
      this.cameraOffset.set(p.x,y+.38,p.z);
      const d=this.cameraOffset.distanceToSquared(eye);
      if(d<nearest){nearest=d;light=heat*(0.68+0.24*wobble);this.firelight.copy(this.cameraOffset);}
      for(let j=0;j<2;j++) {
        this.pose.position.set(p.x+.17*Math.cos(id+j*3),y,p.z+.17*Math.sin(id+j*3));
        this.pose.rotation.set(0,id+j*2+.22*wobble,0.15*Math.sin(id));
        this.pose.scale.set(heat,.25+heat*(0.4+0.24*j+.32*wobble),heat);this.pose.updateMatrix();this.flames.setMatrixAt(n++,this.pose.matrix);
      }
      if(puff && smoke<3){
        smoke++;this.v.set(p.x,y+.3,p.z);
        this.mist.emit({x:p.x,y:y+.38,z:p.z,vx:.09,vy:.65,vz:0,size:.24,sizeEnd:.9,color:SMOKE,alpha:.29,ttl:.9,style:'mist'});
        if(!calm)this.particles.burst(this.v,2,{speed:.9,direction:this.up,spread:.6,color:SPARK,size:.06,ttl:.45,style:'spark'});
      }
    }
    if(smoke)this.smokeAt=this.clock+.18;
    this.flames.count=n;this.flames.visible=n>0;this.flames.instanceMatrix.needsUpdate=n>0;
    n=0;
    for(let i=this.litter.length-1;i>=0;i--) {
      const l=this.litter[i];l.age+=dt;
      if(l.age>2.5 || calm){this.litter.splice(i,1);continue;}
      const t=l.age, spin=l.angle+t*3.6;
      this.pose.position.set(l.x+Math.sin(spin)*.37,l.y-t*(1.5+t*.3),l.z+Math.cos(spin)*.32);
      if(this.pose.position.y<terrainHeight(this.pose.position.x,this.pose.position.z)){this.litter.splice(i,1);continue;}
      this.pose.rotation.set(spin*.7,l.angle,Math.cos(spin)*.9);this.pose.scale.setScalar(Math.min(1,(2.5-t)*3));this.pose.updateMatrix();this.leaves.setMatrixAt(n++,this.pose.matrix);
    }
    this.leaves.count=n;this.leaves.visible=n>0;this.leaves.instanceMatrix.needsUpdate=n>0;
    return light;
  }
}
