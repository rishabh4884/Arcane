import * as THREE from 'three';

type Section = [x:number, y:number, z:number, width:number, depth:number];
type Axis = [number, number, number];
const smooth=THREE.MathUtils.smoothstep;

/**
 * The heartwood has been worn into a seat. Two side boughs have kept growing
 * around it, almost closing over the place where the traveller's hands rest.
 * Dimensions are local to the seat. The world supplies the bank at each toe.
 */
export function rootThrone(soil:(x:number,z:number)=>number=()=>0): THREE.Group {
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  const bark=new THREE.Color('#493935'), lining=new THREE.Color('#675040');
  const heart=new THREE.Color('#33292c'), gold=new THREE.Color('#b18454');
  const moss=new THREE.Color('#33372b'), shadow=new THREE.Color('#17141d');
  const front:Axis=[0,0,1],up:Axis=[0,1,0];
  // Sweep asymmetric sections, keeping the wide plane turned to the viewer
  // on the high wings and toward the sky on the seat and the root fans.
  function grow(path:Section[],reference:Axis,base:THREE.Color,twist:number,wear=0,level=false){
    const curve=new THREE.CatmullRomCurve3(path.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
    const axis=new THREE.Vector3(...reference);
    const across=new THREE.Vector3(),out=new THREE.Vector3(),p=new THREE.Vector3();
    const color=new THREE.Color(),start=positions.length/3;
    const long=path.length>=7;
    const rings=long?36:20, divisions=long?8:5;
    const steps=(path.length-1)*divisions;
    for(let i=0;i<=steps;i++){
      const t=i/steps, key=Math.min(Math.floor(i/divisions),path.length-2),u=i/divisions-key;
      const a=path[key],b=path[key+1];
      const width=a[3]+u*(b[3]-a[3]),depth=a[4]+u*(b[4]-a[4]);
      const center=curve.getPoint(t),tangent=curve.getTangent(t);
      // The saddle is cut across the stump. Its lip stays level even
      // where the centre of the trunk makes a small turn underneath it.
      if(level)tangent.set(0,1,0);
      across.crossVectors(tangent,axis).normalize();
      out.crossVectors(across,tangent);
      const sweep=twist*(.72*t+.19*Math.sin(5.1*t));
      for(let k=0;k<rings;k++){
        const theta=2*Math.PI*k/rings;
        const grain=theta+sweep;
        const fold=Math.cos(grain*4+.57*Math.sin(8*t+twist));
        const turn=Math.sin(3*grain+1.3);
        // Old scars along the compression side. A sharp torn edge fades
        // into a shallow fold then dies away before it reaches the shoot.
        const drift=Math.sin(4*theta+twist*3+1.2*Math.sin(7*t));
        const split=long ? smooth(drift,.83,1)*smooth(t,.22,.42)*(1-smooth(t,.77,.91)) : 0;
        const lip=long ? smooth(drift,.26,.9)*(1-split)*smooth(t,.30,.54)*(1-smooth(t,.72,.9)) : 0;
        const ridge=1+.074*turn+.056*fold-.10*split+.034*lip;
        p.copy(center).addScaledVector(across,width*ridge*Math.sin(theta))
          .addScaledVector(out,depth*ridge*Math.cos(theta));
        positions.push(p.x,p.y,p.z);
        // The crest and its pocket turn with the section. Exposed sapwood
        // survives only on short stretches of the inside return.
        const curved=Math.cos(grain-.25);
        const strip=smooth(curved,.71,.98)*smooth(fold,-.6,.8);
        const worn=wear*strip*smooth(t,.09,.32)*(1-smooth(t,.68,.96));
        color.copy(base).lerp(lining,.22*strip).lerp(gold,.54*worn)
          .multiplyScalar((.69+.15*turn+.17*fold+.21*Math.cos(theta))*(1-.56*split+.38*lip));
        const height=p.y<1 ? p.y-soil(p.x,p.z) : p.y;
        const stain=(1-smooth(height,.05,.57))*(.3+.25*turn);
        color.lerp(moss,stain).lerp(shadow,.70*(1-smooth(height,.0,.25)));
        colors.push(color.r,color.g,color.b);
        if(i===steps)continue;
        const here=start+i*rings+k,next=start+i*rings+(k+1)%rings;
        indices.push(here,next,here+rings,here+rings,next,next+rings);
      }
    }
    const end=start+steps*rings, cap=positions.length/3;
    for(const section of [path[0],path[path.length-1]]){
      positions.push(section[0],section[1],section[2]);
      colors.push(base.r,base.g,base.b);
    }
    for(let k=0;k<rings;k++){
      const j=(k+1)%rings;
      indices.push(cap,start+j,start+k,cap+1,end+k,end+j);
    }
  }

  // The saddle sits just below the seated hip (world y 2.50). The lowest
  // section is buried; the concave back is clear of his shoulders and mask.
  grow([[.08,-.56,-.16,1.85,1.36],[-.07,.63,-.11,1.67,1.03],
    [.03,1.24,.09,1.85,1.21],[0,1.52,.22,1.99,1.37],[.02,1.75,.24,1.98,1.30],
    [0,1.80,.24,1.83,1.13]],front,bark,-.51,.54,true);
  grow([[0,.31,-.96,1.54,.75],[0,1.78,-1.21,2.13,.72],
    [.09,3.07,-1.36,2.02,.61],[-.06,4.09,-1.37,1.80,.45],
    [-.24,4.83,-1.53,.96,.28],[-.16,5.13,-1.59,.065,.054]],front,heart,.59,0,true);

  for(const side of [-1,1]){
    const left=side<0, rise=left ? .25 : -.24;
    // A pale, half-closed leaf worked into the back while the wood was
    // still living. Its lower end disappears behind the seat.
    grow([[1.47*side,1.38,-.83,.29,.21],[1.24*side,2.35,-.79,.23,.16],
      [1.29*side,3.23,-.91,.13,.11],[1.07*side,4.00,-1,.15,.14],
      [.46*side,4.60,-1.18,.08,.095],[-.15,5.02,-1.46,.012,.011]],
    front,lining,side*1.38,.88);
    grow([[.52*side,1.54,-.89,.29,.18],[.78*side,2.53,-.79,.13,.13],
      [.62*side,3.24,-.84,.09,.1],[.10*side,4.03,-.98,.018,.018]],
    front,bark,-side*1.18);
    // Sweep around the antlers, leaving a quiet window behind his head.
    grow([[1.54*side,-.49,-.41,1.12,1.14],[1.73*side,1.22,-.68,.93,1.09],
      [2.02*side,2.50,-.93,.69,.81],[2.46*side,3.64,-1.07,.52,.59],
      [3.33*side,4.68+rise,-.98,.43,.47],[3.79*side,5.64+rise,-1.24,.32,.37],
      [4.07*side,6.42+rise,-1.77,.2,.18],[(left?3.92:3.79)*side,7.03+rise,-1.55,.016,.02]],
    front,bark,side*1.52,.58);
    // The inside of the split continues up from beneath the elbow.
    grow([[1.57*side,1.5,-.6,.45,.6],[1.70*side,2.59,-.57,.41,.46],
      [2.06*side,3.65,-.74,.32,.28],[2.57*side,4.35,-.82,.23,.20],
      [2.86*side,5.14,-1.11,.115,.13],[2.71*side,5.54+rise,-1.25,.018,.028]],
    front,lining,side*.78,.65);
    // An outer fork with a broken, shorter branch on the right.
    grow([[2.08*side,2.72,-1,.43,.46],[2.97*side,3.77,-1.16,.42,.40],
      [3.89*side,4.36+rise,-.82,.28,.29],[4.62*side,4.85+rise,-.70,.17,.15],
      [(left?4.93:5.11)*side,(left?5.77:5.00),-.79,left ? .018 : .112,left ? .018 : .09]],
    front,bark,-side*.59);
    // One uninterrupted root hooks forward under the hand. Follow the
    // crook with the grain, all the way down the foot and under the soil.
    const foot=(x:number,z:number)=>soil(x*side,z);
    grow([[1.77*side,2.39,-.96,.58,.56],[2.13*side,2.02,-.2,.43,.48],
      [2.33*side,1.78,.66,.32,.42],[2.36*side,1.72,1.32,.28,.38],
      [2.35*side,1.43,1.79,.27,.35],[2.41*side,.82,1.97,.36,.40],
      [2.58*side,.38+foot(2.58,2.17),2.17,.43,.56],
      [2.98*side,.16+foot(2.98,2.78),2.78,.28,.35],
      [3.26*side,-.04+foot(3.26,3.42),3.42,.17,.26],
      [(left?3.14:3.44)*side,-.22+foot(left?3.14:3.44,3.99),3.99,.055,.105]],
    [side,0,0],bark,side*.91,.94);
    // Buttresses travel along the slope, their last sections sunk into it.
    const roots: [number,number,number,number,number][]=[
      [1.98,.11,4.78+(left?0:.32),1.08,.61],
      [1.96,-.75,4.26,-2.83,.49],
      [1.21,-1.28,1.49,-3.68,.42]
    ];
    for(const [sx,sz,x,z,r] of roots){
      const toe=(u:number,y:number,w:number,d:number):Section=>{
        const px=side*(sx+u*(x-sx)+.20*Math.sin(5*u)), pz=sz+u*(z-sz);
        return [px,y+soil(px,pz),pz,w*r,d*r];
      };
      grow([toe(0,.95,.72,.67),toe(.15,.44,1.05,1.14),toe(.34,.23,1.04,.68),
        toe(.63,.11,.68,.47),toe(.83,-.03,.46,.35),toe(1,-.22,.14,.10)],up,bark,side*.91,.48);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const tree=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  tree.material.userData.paintedRim=.045;
  tree.name='The traveller’s empty seat';
  tree.castShadow=tree.receiveShadow=true;
  const group=new THREE.Group();
  group.add(tree);
  return group;
}
