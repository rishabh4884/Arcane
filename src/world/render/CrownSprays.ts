import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededRandom } from '../spatial.ts';

const up = new THREE.Vector3(0, 1, 0);
const oakMargin = [[.17,.43],[.32,.87],[.41,.60],[.56,1],[.67,.66],[.79,.84],[.90,.48]];
const birchMargin = [[.16,.86],[.31,1],[.39,.78],[.53,.85],[.71,.49],[.83,.32]];
const distantMargin = [[.22,.71],[.49,1],[.74,.66]];

/** Fold three-dimensional sprays out of the sculpted crown. Near and middle
 * trees grow their branchlets from the same buds, with fewer lobes at distance. */
export function crownSprays(source: THREE.BufferGeometry, kind: string, tier: number, buds=source) {
  if(!source.hasAttribute('sprayFlex'))
    source.setAttribute('sprayFlex',new THREE.Uint8BufferAttribute(new Uint8Array(source.getAttribute('position').count),1,true));
  const pos=buds.getAttribute('position'), norm=buds.getAttribute('normal'), paint=buds.getAttribute('color');
  if(!paint || paint.itemSize!==4 || tier>1 || kind.includes('snag')) return source;
  const birch=kind.startsWith('birch'), random=seededRandom(birch?401:kind.endsWith('_a')?733:137);
  const candidates:number[]=[];
  for(let i=0;i<pos.count;i++)
    if(paint.getW(i)>.85 && norm.getY(i)<.61 && norm.getY(i)>-.85
      && (buds.getAttribute('sprayFlex')?.getX(i)??0)<.06) candidates.push(i);
  if(!candidates.length)return source;

  const points:number[]=[], colors:number[]=[], flex:number[]=[], indices:number[]=[];
  const locations:THREE.Vector3[]=[];
  const twigColor=new THREE.Color(birch?'#6c6251':'#5e5140');
  const leafColor=new THREE.Color(birch?'#798349':'#52603e');
  const put=(p:THREE.Vector3,c:THREE.Color,value:number,weight:number,leaf=true)=>{
    points.push(p.x,p.y,p.z);
    colors.push(c.r*value,c.g*value,c.b*value,leaf ? .82 : 0);
    flex.push(Math.round(weight*255));
    return points.length/3-1;
  };
  // Birch fringes its crown with small pendant sprays. Oak carries its
  // leaves in much larger banks with occasional distinct fingers at the edge.
  const limit=birch?(tier?30:69):(tier?8:16);
  for(let attempt=0;attempt<700 && locations.length<limit;attempt++){
    const idx=candidates[Math.floor(random()*candidates.length)];
    const surface=new THREE.Vector3().fromBufferAttribute(pos,idx);
    if(locations.some(p=>p.distanceToSquared(surface)<.52))continue;
    locations.push(surface);
    const normal=new THREE.Vector3().fromBufferAttribute(norm,idx);
    const outward=normal.clone().setY(0).normalize();
    const side=new THREE.Vector3().crossVectors(outward,up);
    const bud=surface.clone().addScaledVector(normal,-.19);
    const reach=(birch?.32:.47)+random()*.32, drop=(birch?.64:.20)+random()*.24;
    const curl=(random()-.5)*.44;
    const stem=(t:number)=>bud.clone().addScaledVector(outward,reach*t*(1.23-.23*t))
      .addScaledVector(side,curl*t*t).addScaledVector(up,(.17-.17*t-drop*t)*t);
    const skin=new THREE.Color().fromBufferAttribute(paint,idx).lerp(leafColor,.57);
    let previous=-1;
    // A tapering woody axis bends under the leaves. Its foot is buried in the crown.
    for(const t of [0,.37,.68,1]){
      const center=stem(t),radius=(1.08-t)*(birch?.019:.026);
      const row=put(center.clone().addScaledVector(side,radius),twigColor,1,t*.55,false);
      put(center.clone().addScaledVector(up,radius),twigColor,1.1,t*.55,false);
      put(center.clone().addScaledVector(side,-radius),twigColor,.73,t*.55,false);
      if(previous>=0)for(let j=0;j<3;j++){
        const k=(j+1)%3;
        indices.push(previous+j,row+j,previous+k,previous+k,row+j,row+k);
      }
      previous=row;
    }
    const blades=birch?6:5;
    for(let j=0;j<blades;j++){
      const t=.21+.77*j/(blades-1), hand=j%2?1:-1;
      const root=stem(t), size=(.82+.39*random())*(1.14-t*.33);
      const direction=outward.clone().multiplyScalar((birch?.13:.25)*size)
        .addScaledVector(side,hand*(birch?.21:.32)*size).addScaledVector(up,-(birch?.38:.17)*size);
      const breadth=new THREE.Vector3().crossVectors(up,direction).normalize()
        .addScaledVector(up,hand*(.19+.34*random())).normalize().multiplyScalar((birch?.115:.15)*size);
      const bend=(random()-.5)*.58, value=(.87+.24*random())*(j<2?.92:1);
      const firstFace=indices.length, firstVertex=points.length/3;
      const heel=put(root,skin,.63*value,t*.55);
      const margin=tier?distantMargin:(birch?birchMargin:oakMargin);
      let last=-1;
      for(const [along,span] of margin){
        const arch=Math.sin(Math.PI*along);
        const mid=root.clone().addScaledVector(direction,along)
          .addScaledVector(up,arch*size*(birch?.044:.086)).addScaledVector(breadth,bend*along*along);
        const width=span*(1+.08*hand*along),fold=arch*size*.041;
        const flexion=t*.55+along*.45;
        const row=put(mid.clone().addScaledVector(breadth,-width).addScaledVector(up,-fold),skin,.78*value,flexion);
        put(mid,skin,(1.01+.10*along)*value,flexion);
        put(mid.clone().addScaledVector(breadth,width*(1.-.12*arch)).addScaledVector(up,-.55*fold),skin,.92*value,flexion);
        if(last<0)indices.push(heel,row,row+1,heel,row+1,row+2);
        else indices.push(last,row,last+1,last+1,row,row+1,last+1,row+1,last+2,last+2,row+1,row+2);
        last=row;
      }
      const tip=put(root.clone().add(direction).addScaledVector(breadth,bend),skin,1.05*value,t*.55+.45);
      indices.push(last,tip,last+1,last+1,tip,last+2);
      // Separate the two thin faces so normals and the cooler underside survive a low camera.
      const count=tip+1-firstVertex, endFace=indices.length;
      for(let i=firstVertex;i<=tip;i++){
        points.push(points[i*3],points[i*3+1],points[i*3+2]);
        flex.push(flex[i]);
        colors.push(colors[i*4]*.76,colors[i*4+1]*.85,colors[i*4+2]*1.02,.82);
      }
      for(let k=firstFace;k<endFace;k+=3)indices.push(indices[k]+count,indices[k+2]+count,indices[k+1]+count);
    }
  }
  const sprays=new THREE.BufferGeometry();
  sprays.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  if(source.hasAttribute('barkPoint'))sprays.setAttribute('barkPoint',sprays.getAttribute('position'));
  sprays.setAttribute('sprayFlex',new THREE.Uint8BufferAttribute(flex,1,true));
  sprays.setIndex(indices);
  sprays.computeVertexNormals();
  const reference=source.getAttribute('color');
  const rgba=new THREE.BufferAttribute(new (reference.array.constructor as Uint16ArrayConstructor)(colors.length),4,reference.normalized);
  for(let i=0;i<colors.length;i+=4)rgba.setXYZW(i/4,colors[i],colors[i+1],colors[i+2],colors[i+3]);
  sprays.setAttribute('color',rgba);
  const merged=mergeGeometries([source,sprays]);
  sprays.dispose();
  return merged??source;
}
