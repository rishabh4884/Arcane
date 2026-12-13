import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { lathe, tube } from './rig/Body.ts';

/** Small nodding wildflowers at the watch. The old bells are shaped like
 * these. Let one or two catch the lamp, the congregation sits in shade. */
export function alderFlowers(ground:(x:number,z:number)=>number, prints:number[][]) {
  const {sin,cos,PI}=Math;
  const bed=new Paint();
  const loam=new THREE.Color('#28282a'), green=new THREE.Color('#425139'), edge=new THREE.Color('#899059');
  const tip=new THREE.Color();
  const sites=[
    // x, z, height, spread, number of flowers, windward angle
    [1.29,-9.74,.43,.57,3,.13],[.92,-9.39,.27,.39,1,.78],[.57,-9.17,.22,.35,0,2.7],
    [2.57,-10.04,.32,.47,1,.2],[2.95,-10.01,.41,.60,2,2.1],[3.24,-10.14,.25,.43,0,3.1],
    [2.15,-12.11,.32,.52,2,-.92],[1.81,-12.31,.26,.43,0,.45],
    [-4.22,-11.04,.33,.45,2,2.1],[-4.73,-11.16,.27,.39,0,2.74],
    [3.43,-7.21,.45,.54,2,.26],[3.08,-7.32,.27,.46,1,1.04],[3.64,-7.07,.23,.31,0,2.12],
    [5.62,-9.73,.38,.53,1,.66],[5.21,-9.43,.32,.4,0,2.1],
  ];
  for(const [x,z,h,width,flowers,phase] of sites) {
    const y=ground(x,z);
    const xyz:number[]=[], colours:number[]=[], indices:number[]=[], shade:number[]=[];
    for(let i=0;i<14;i++){
      const a=i*2*PI/14, r=(.6+.11*sin(3*a+phase))*width;
      shade.push(x+r*cos(a),z+.73*r*sin(a));
    }
    prints.push(shade);
    for(let i=0;i<11;i++){
      const a=i*2.4+phase, s=sin(a),c=cos(a);
      const reach=width*(.53+.49*cos(i*1.67+phase)**2);
      const height=h*(.42+.38*sin(i*1.78+phase)**2);
      const length=height*(.61+.38*sin(i+2*phase));
      const broad=.11*width*(.58+.42*cos(i*3.76)**2);
      const start=xyz.length/3;
      // A folded blade. The short outside leaves lay their tips on clay.
      for(let j=0;j<=7;j++){
        const t=j/7, v=.025+reach*(.92*t*t+.08*t);
        const u=broad*(.13+.87*sin(t*PI)**.77)*(1-t**5);
        for(let k=-1;k<=1;k++){
          const across=u*k+sin(3*t)*.08*reach;
          const xx=x+v*c-across*s,zz=z+v*s+across*c;
          const rise=height*(2*t-t*t)-length*t**3-.052*(1-t)+.014*(1-Math.abs(k));
          xyz.push(xx,Math.max(ground(xx,zz)+.008*t-.04*(1-t),y+rise),zz);
          tip.copy(loam).lerp(green,.17+.63*t).lerp(edge,t*t*(k===-1?.46:.15))
            .multiplyScalar(.73+(k===0?.37:.04)+.15*cos(i));
          colours.push(tip.r,tip.g,tip.b);
        }
        if(j)for(let k=0;k<2;k++){
          const p=start+3*j+k;
          indices.push(p-3,p-2,p, p,p-2,p+1);
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
    g.setIndex(indices);g.computeVertexNormals();bed.painted(g);
    for(let i=0;i<flowers;i++){
      const a=phase+i*2.4,dx=cos(a),dz=sin(a),r=h*(1.18-.17*i);
      const x1=x+.54*dx*r,z1=z+.54*dz*r,y1=y+.87*r;
      bed.add(tube([[x,y-.029,z],[x+dx*r*.13,y+.6*r,z+dz*r*.13],
        [x+.39*dx*r,y+r,z+.39*dz*r],[x1,y1,z1]],[.011,.008,.007,.007],{radial:5,segments:9}),'#788351');
      const flower=lathe([[.016,0],[.035,-.02],[.043,-.071],[.055,-.09],[.047,-.097],[.033,-.061]],
        {segments:15,closeTop:true,deform:(p,a,t)=>{p.y+=.013*(.3-cos(a*5))*t*t;}});
      flower.scale(.65+r,.65+r,.65+r).rotateZ(.24).rotateY(-a).translate(x1,y1,z1);
      bed.add(flower,i===0?'#d1ba86':'#aa9675');
    }
  }
  const leaves=bed.mesh('Bells in the alder roots');
  const material=leaves.material as THREE.Material;
  material.side=THREE.DoubleSide;
  material.userData.paintedRim=.038;
  // Two passes of the same gust. The roots stay underneath the bank.
  const geom=leaves.geometry, p=geom.getAttribute('position');
  geom.morphTargetsRelative=true;
  geom.morphAttributes.position=[0,1].map(k=>{
    const push=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), z=p.getZ(i), height=Math.max(0,p.getY(i)-ground(x,z));
      const amount=.13*height*height*(1+(k?1:-1)*sin(x*.69+z*.41));
      push[i*3]=amount;push[i*3+1]=-.21*amount;push[i*3+2]=.46*amount;
    }
    return new THREE.BufferAttribute(push,3);
  });
  leaves.updateMorphTargets();
  return {leaves, update(t:number) {
    for(let i=0;i<2;i++){
      const a=t-i*.58;
      leaves.morphTargetInfluences![i]=(.42+.42*sin(a*.41))*(.72+.24*cos(a*3.1));
    }
  }};
}
