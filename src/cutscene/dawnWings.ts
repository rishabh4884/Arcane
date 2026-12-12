import * as THREE from 'three';
import { seededRandom } from '../world/forestSites.ts';
import { smooth, TAU } from '../world/rig/Rig.ts';

const {cos,sin}=Math;

/** A hooked forewing over a small scalloped hindwing. Three bands follow
 * the outline on each lobe, leaving a single pale window near the tip. */
function wing(){
  const xyz:number[]=[],rgb:number[]=[],faces:number[]=[];
  function fan(contour:number[][],rear:boolean){
    const rows=contour.length;
    const add=(x:number,z:number,color:string)=>{
      xyz.push(x,.017*sin(x*26)+(rear?-.006:0),z);
      rgb.push(...new THREE.Color(color).toArray());
    };
    const first=xyz.length/3;
    add(.004,0,'#533922');
    for(const [k,dye] of [[.39,'#a16b3e'],[.72,'#ffe5b1'],[.83,'#f3d897'],
      [.87,'#513238'],[1,'#382533']] as const){
      const base=xyz.length/3;
      contour.forEach(([x,z],i)=>{
        const fleck=!rear && i>=3 && i<=5 && k===.72;
        add(x*k,z*k,fleck?'#fffce8':dye);
        if(i===0)return;
        const p=base+i;
        if(base===first+1)faces.push(first,p,p-1);
        else faces.push(p-rows,p-1-rows,p,p,p-1-rows,p-1);
      });
    }
  }
  fan([[.012,-.015],[.025,-.056],[.051,-.08],[.061,-.073],[.074,-.086],
    [.083,-.063],[.097,-.051],[.086,-.018],[.061,.012],[.01,.01]],true);
  fan([[.027,-.013],[.069,-.023],[.104,-.01],[.128,.027],[.132,.059],
    [.139,.081],[.114,.074],[.088,.072],[.044,.054],[.012,.027]],false);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.setIndex(faces);g.computeVertexNormals();
  return g;
}

/** Fritillaries rise in little pairs from the two banks. Leave the centre
 * free for the dance and keep the flight below a retreating lens. */
export function butterflies(count:number,center:THREE.Vector3,spread:number,
                            ground:(x:number,z:number)=>number=()=>center.y){
  const group=new THREE.Group();
  group.name='Fritillaries';
  const wingPaint=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1});
  wingPaint.userData.paintedRim=.06;
  const wings=new THREE.InstancedMesh(wing(),wingPaint,2*count);
  const bodies=new THREE.InstancedMesh(new THREE.SphereGeometry(1,6,5).scale(.013,.014,.059),
    new THREE.MeshStandardMaterial({color:'#513525',roughness:1}),count);
  wings.frustumCulled=bodies.frustumCulled=false;
  group.add(wings,bodies);
  const rnd=seededRandom(7131);
  const broods=Array.from({length:count},(_,i)=>{
    const dye=new THREE.Color(['#ffcf78','#fff5df','#f4a46c','#c9e4db'][i%4]);
    wings.setColorAt(2*i,dye);wings.setColorAt(2*i+1,dye);
    const side=i%2?1:-1, lane=Math.floor(i/2);
    return {x:side*(.44+.44*rnd())*spread,z:(.48*sin(lane*2.38)-.11)*spread,
      phase:TAU*rnd(),speed:.64+.49*rnd(),size:.57+.46*rnd(),delay:4.3*rnd()};
  });
  const p=new THREE.Vector3(),m=new THREE.Matrix4(),flap=new THREE.Matrix4();
  const e=new THREE.Euler(),q=new THREE.Quaternion(),scale=new THREE.Vector3();
  return {group,update(t:number,eye?:THREE.Vector3,emerge?:number){
    group.visible=emerge===undefined||t>=emerge;
    if(!group.visible)return;
    broods.forEach((b,i)=>{
      const k=emerge===undefined?1:smooth(emerge+b.delay,emerge+b.delay+1.64,t);
      const a=t*b.speed+b.phase,h=.82+.58*cos(a*.86)+.16*sin(a*2.7);
      const x=center.x+b.x+sin(a)*1.19,z=center.z+b.z+.82*sin(a*2+.4);
      p.set(x,ground(x,z)+.23+k*h,z);
      const size=b.size*k*(eye?smooth(.88,2.25,eye.distanceTo(p)):1);
      const yaw=Math.atan2(1.19*cos(a),1.64*cos(2*a+.4));
      q.setFromEuler(e.set(-.18*sin(a*2.7),yaw,.31*cos(a),'YXZ'));
      m.compose(p,q,scale.setScalar(Math.max(.0001,size)));
      bodies.setMatrixAt(i,m);
      const glide=smooth(.19,.81,.5+.5*sin(a*2.7));
      const lift=.54+.68*sin(t*(19+3*b.speed)+b.phase)*(.23+.77*glide);
      for(let j=0;j<2;j++){
        flap.makeRotationZ(j?-lift:lift);
        if(j)flap.scale(scale.set(-1,1,1));
        wings.setMatrixAt(i*2+j,flap.premultiply(m));
      }
    });
    wings.instanceMatrix.needsUpdate=bodies.instanceMatrix.needsUpdate=true;
  }};
}
