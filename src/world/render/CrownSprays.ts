import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededRandom } from '../spatial.ts';

/** Fold small sprays over the lower edge of the actual painted crown. Sample its
 * surface, pigment and normal so their stems disappear into supporting leaf masses. */
export function crownSprays(source:THREE.BufferGeometry,kind:string,tier:number) {
  const pos=source.getAttribute('position'),norm=source.getAttribute('normal'),paint=source.getAttribute('color');
  if(!paint||paint.itemSize!==4||tier>1||kind.includes('snag'))return source;
  const birch=kind.includes('birch'),random=seededRandom(birch?401:kind.includes('_a')?733:137);
  const candidates:number[]=[];
  for(let i=0;i<pos.count;i++)if(paint.getW(i)>.85&&norm.getY(i)<.42&&norm.getY(i)>-.86)candidates.push(i);
  if(!candidates.length)return source;
  const coords:number[]=[],colors:number[]=[],index:number[]=[];
  const locations:THREE.Vector3[]=[],up=new THREE.Vector3(0,1,0),side=new THREE.Vector3();
  const vertex=(p:THREE.Vector3,c:THREE.Color,leaf:boolean)=>{
    coords.push(p.x,p.y,p.z);colors.push(c.r,c.g,c.b,leaf?1:0);return coords.length/3-1;
  };
  const triangle=(a:number,b:number,c:number)=>index.push(a,b,c);
  for(let attempt=0;attempt<650&&locations.length<(tier?32:88);attempt++){
    const i=candidates[Math.floor(random()*candidates.length)];
    const start=new THREE.Vector3().fromBufferAttribute(pos,i);
    if(locations.some(p=>p.distanceToSquared(start)<.48))continue;
    locations.push(start);
    const normal=new THREE.Vector3().fromBufferAttribute(norm,i);
    const outward=normal.clone().setY(0).normalize();
    side.crossVectors(up,outward).normalize();
    start.addScaledVector(normal,-.11);
    const twig=outward.multiplyScalar(.37+random()*.39).addScaledVector(side,.32*(random()-.5));
    twig.y=birch?-.58-random()*.25:-.11-random()*.26;
    const bark=new THREE.Color('#584c39'),leaf=new THREE.Color().fromBufferAttribute(paint,i);
    leaf.lerp(new THREE.Color(birch?'#708149':'#5d7046'),.58);
    const petiole=vertex(start.clone().addScaledVector(side,-.021),bark,false);
    vertex(start.clone().addScaledVector(side,.021),bark,false);
    vertex(start.clone().add(twig),bark,true);triangle(petiole,petiole+1,petiole+2);
    for(let j=1;j<=6;j++){
      const t=j/7,root=start.clone().addScaledVector(twig,t);
      const dir=twig.clone().multiplyScalar(.61-t*.27).addScaledVector(side,(j%2?1:-1)*(.23+.15*random()));
      dir.y-=.105;
      const width=new THREE.Vector3().crossVectors(dir,up).normalize().multiplyScalar((birch?.095:.126)*(1.2-t*.38));
      const mid=root.clone().addScaledVector(dir,.55),rise=mid.clone().addScaledVector(up,.048);
      const face=leaf.clone().multiplyScalar(.94+.24*random()),shade=face.clone().multiplyScalar(.69);
      const k=vertex(root,shade,true);
      vertex(mid.clone().sub(width),shade,true);vertex(rise,face,true);
      vertex(mid.clone().add(width),face,true);vertex(root.clone().add(dir),face,true);
      // Duplicate back faces with their own normals; both sides remain visible from below.
      index.push(k,k+1,k+2,k,k+2,k+3,k+1,k+4,k+2,k+2,k+4,k+3);
    }
  }
  const top=index.length;
  // Duplicating the vertices keeps normal generation on the two sides independent.
  const n=coords.length/3;
  coords.push(...coords.slice());colors.push(...colors.slice());
  for(let i=0;i<top;i+=3)index.push(index[i]+n,index[i+2]+n,index[i+1]+n);
  const sprays=new THREE.BufferGeometry();
  sprays.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));sprays.setIndex(index);
  sprays.computeVertexNormals();
  const attribute=source.getAttribute('color');
  const rgba=new THREE.BufferAttribute(new (attribute.array.constructor as Uint16ArrayConstructor)(colors.length),4,attribute.normalized);
  for(let j=0;j<colors.length;j+=4)rgba.setXYZW(j/4,colors[j],colors[j+1],colors[j+2],colors[j+3]);
  sprays.setAttribute('color',rgba);
  const result=mergeGeometries([source,sprays]);sprays.dispose();
  return result??source;
}
