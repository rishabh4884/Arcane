import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TreePlacement } from '../woodlandLayout.ts';

// Crests of the leaf banks over the ends of the scaffold limbs in oak_edge_a/b.
// x, y, z, outward bearing, spread to either side, reach, drop, twist.
// The low fans turn down to frame a gap. The high ones turn up into the wind.
type Fan = [number, number, number, number, number, number, number, number];
const hollow: Fan[] = [
  [ 1.6, 6.85,-3.8,-1.85,.91,.68,.62,-.13],
  [ 2.95,6.55,-1.85,1.45,.79,.63,.50, .11],
  [ 3.6, 6.64,-2.7, -.54,.68,.81,.21, .18],
  [ 1.3, 8.80,-4.9,-1.37,1.15,.78,.36,.41],
  [ 2.4, 8.37,-3.7, -.96,.78,.44,.56,-.2],
  [ 5.4, 7.92, .05, -.33,1.02,.91,.43,-.17],
  [ 4.4, 7.54,-.18,-1.64,1.04,.69,.38,-.29],
  [ 4.8, 7.56,2.89, 1.13,.97,.70,.58,.28],
  [ 4.8, 7.92,2.41,  .35,.81,.83,.37,-.19],
  [ 3.8, 9.74, -.5, -.46,1.23,.99,.65,.25],
  [ .76,10.16, 2.1, 1.27,.82,.55,.29,-.18],
  [-.63, 7.27,3.84, 1.41,.97,.72,.49,.22],
  [-2.2, 7.13,3.37, 2.39,.75,.47,.59,-.17],
  [-2.2,10.57,3.23, 2.01,1.26,.83,.38,.29],
  [-2.6,11.08,  .4, 2.91,.86,.64,.46,-.25],
  [-4.1, 8.31, 1.8, 2.18,.99,.88,.57,-.33],
  [-5.9, 8.14,-.64, 3.03,.82,.94,.25,.17],
  [-5.4, 7.78,-1.3,-2.19,1.04,.68,.55,-.23],
  [-4.0, 9.17,-1.8,-2.55,.93,.72,.43,.27],
];
const storm: Fan[] = [
  [ 6.4,6.34,-1.29,-1.45,.85,.66,.46,.13],
  [ 7.2,6.49,  .39, -.34,.77,.84,.27,-.14],
  [ 7.4,7.07,  .88, -.21,.96,.56,.34,-.32],
  [ 6.3,6.81, 4.03, 1.12,1.08,.95,.38,-.12],
  [ 5.4,6.64, 3.66, 2.34,.65,.61,.25,.19],
  [ 4.8,8.99,  .91, -.35,1.17,.89,.67,.28],
  [ 5.2,9.78, 2.82,  .44,.81,.88,.42,-.23],
  [ 2.6,10.3, 3.54, 1.53,1.22,.89,.56,.43],
  [ 2.1,7.87, 3.28,  .83,.96,.83,.72,-.13],
  [-.67,8.11, 4.58, 1.96,1.10,.61,.52,-.36],
  [-2.6,8.10,-1.26, 2.83,1.17,.83,.34,.24],
  [-2.4,7.87,-1.84,-2.11,.83,.65,.45,-.11],
  [-1.2,9.11,-2.81,-2.39,1.12,.79,.54,-.28],
  [-.64,10.3,-.96,-2.17,.91,.68,.45,.26],
  [ 2.5,8.96,-2.92,-1.19,1.14,.96,.42,.24],
  [ 3.6,8.78,-2.48, -.73,.71,.57,.55,-.27],
];

/** Turn the heavy masses over at their free margins. Each bank has a
 * continuous rolled edge with uneven fingers, a raised, sun-facing plane
 * and a cool underside. Build this before measuring sky and moon cover. */
export function carryOakFans(g:THREE.BufferGeometry, kind:string, tier:number) {
  const side=[24,8,4][tier], rows=[4,3,2][tier];
  const positions:number[]=[], colors:number[]=[], flex:number[]=[], indices:number[]=[];
  const source=g.getAttribute('color');
  const dusk=new THREE.Color('#24332c'), green=new THREE.Color('#435431');
  const color=new THREE.Color();
  const surface=(rows+1)*(side+1),index=new Int32Array(surface*2);
  const fans=kind==='oak_edge_a'?hollow:storm;
  for(const [x,y,z,angle,width,reach,drop,slope] of fans) {
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const phase=x+.85*z;
    index.fill(-1);
    // At both the buried end and the hem the two surfaces share vertices.
    // Keep the same outer contour and placement on the distance meshes.
    for(const under of [false,true]) {
      const at=(i:number,j:number)=>{
        const rim=i===0||i===rows||j===0||j===side;
        const key=(under&&!rim?surface:0)+i*(side+1)+j;
        if(index[key]>=0)return index[key];
        const t=i/rows,arc=(j/side-.5)*Math.PI,s=Math.sin(arc),round=Math.cos(arc);
        const tuft=.5+.5*Math.cos(phase+10.8*s+.95*Math.sin(4.2*s+angle));
        const scallop=(tuft*.113+.021*Math.cos(26*s+phase)+.08*s)*round;
        const along=(reach+.77)*t-.77+t*(scallop+.69*(round-1))*width;
        const across=width*(s+.23*slope*t*round*round)*(.18+.82*Math.sin(t*Math.PI*.5));
        const bend=Math.sin(t*Math.PI);
        const roll=width*(.27+.13*tuft)*Math.pow(Math.max(0.,bend*(1-s*s)),.59);
        const up=.15*bend-t*t*(drop*(.45+.55*round)+.54*scallop)+across*slope+(under?-.63:1)*roll;
        positions.push(x+cos*along-sin*across,y+up,z+sin*along+cos*across);
        const light=(under?.09:.38+.43*bend+.23*tuft)*(.83+.17*Math.sin(phase));
        color.copy(dusk).lerp(green,light);
        colors.push(color.r,color.g,color.b,1);
        flex.push(Math.round(142*t*t));
        return index[key]=positions.length/3-1;
      };
      if(tier===2){
        // Across the valley only six points of the outline survive. Keep
        // the far tip in the same place with a single roll on either face.
        const ring=[at(0,2),at(1,0),at(2,1),at(2,2),at(2,3),at(1,4)];
        const centre=at(1,2);
        for(let i=0;i<ring.length;i++){
          const a=ring[i],b=ring[(i+1)%ring.length];
          if(under)indices.push(centre,a,b);else indices.push(centre,b,a);
        }
        continue;
      }
      for(let i=0; i<rows; i++) for(let j=0; j<side; j++){
        const a=at(i,j), b=at(i,j+1);
        const c=at(i+1,j), d=at(i+1,j+1);
        // Split from the outer corner, through the interior. A diagonal
        // between two rim vertices would weld the two sides in a corner.
        if((i===0&&j===0)||(i===rows-1&&j===side-1)){
          if(under)indices.push(a,d,b,a,c,d);else indices.push(a,b,d,a,d,c);
        } else if(under)indices.push(a,c,b,c,d,b);else indices.push(a,b,c,c,b,d);
      }
    }
  }
  const leaves=new THREE.BufferGeometry();
  leaves.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const rgba=new THREE.BufferAttribute(new (source.array.constructor as Uint16ArrayConstructor)(colors.length),4,source.normalized);
  for(let i=0;i<colors.length;i+=4)rgba.setXYZW(i/4,colors[i],colors[i+1],colors[i+2],1);
  leaves.setAttribute('color',rgba);
  leaves.setIndex(indices);
  leaves.computeVertexNormals();
  const start=g.getAttribute('position').count;
  const merged=mergeGeometries([g,leaves]);
  leaves.dispose();
  if(!merged)return;
  g.copy(merged); merged.dispose();
  const weights=new Uint8Array(start+flex.length);
  weights.set(flex,start);
  g.setAttribute('sprayFlex',new THREE.Uint8BufferAttribute(weights,1,true));
  g.computeBoundingBox();g.computeBoundingSphere();
}

// On the tight bends the same hollow used to repeat at eye height on
// both sides. Lift one arm into the gap and twist its trunk back round a
// lower, compressed wound. The roots and their position stay untouched.
const crooks = [
  [-27.73,17.66],[-35.96,-13.81],[-29.65,-22.49],[-13.88,-31.82],
  [25.82,-40.84],[43.19,-13.36],[52.41,12.74],[23.84,40.86],
];
export function crookOak(tree:TreePlacement) {
  return crooks.some(([x,z])=>Math.hypot(x-tree.x,z-tree.z)<.1);
}

export function bendCrook(source:THREE.BufferGeometry){
  const g=source.clone(), p=g.getAttribute('position'),normal=g.getAttribute('normal');
  g.setAttribute('barkPoint',p.clone());
  function bend(x:number,y:number,z:number,target:THREE.Vector3){
    const ease=THREE.MathUtils.smoothstep;
    const hip=ease(y,1.22,3.2),arm=ease(y,3.08,6.8),turn=ease(y,6.1,10.9);
    const angle=.37*hip-.68*arm+.42*turn;
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const lift=ease(x,.36,3.9)*arm;
    const width=1.-.13*turn;
    target.set((x*cos-z*sin)*width+.46*hip-1.11*arm+.39*turn,
      y-.61*hip+.65*arm+lift*(1.02-.84*turn)-.12*z*turn,
      (x*sin+z*cos)*(1.+.13*arm)-.31*hip+.55*turn);
    return target;
  }
  const point=new THREE.Vector3(),a=point.clone(),b=point.clone(),c=point.clone();
  const jacobian=new THREE.Matrix3();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(y<=1.22)continue;
    bend(x,y,z,point);
    p.setXYZ(i,point.x,point.y,point.z);
    bend(x+.001,y,z,a).sub(point);
    bend(x,y+.001,z,b).sub(point);
    bend(x,y,z+.001,c).sub(point);
    jacobian.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z).invert().transpose();
    point.fromBufferAttribute(normal,i).applyMatrix3(jacobian).normalize();
    normal.setXYZ(i,point.x,point.y,point.z);
  }
  g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}
