import * as THREE from 'three';
import { seededRandom } from '../world/forestSites.ts';

/** A cupped petal with a narrow attachment, rolled lip and a soft central fold.
 * +Y points from the calyx to its tip; the two skins join around the rim. */
export function petalGeometry(length: number, width: number, curl = 0.08, rows = 12, cols = 8, twist = 0): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const ivory=new THREE.Color('#fff1d4'), back=new THREE.Color('#bfaa91'), throat=new THREE.Color('#b68854');
  const crease=new THREE.Color('#9a877c'),paint=new THREE.Color();
  const n = (rows + 1) * (cols + 1);
  for (let side = 0; side < 2; side++) for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const u=r/rows, v=c/cols*2-1, belly=Math.sin(Math.PI*u);
    const span=width*(.035+.965*Math.pow(belly,.71))*(.80+.34*u);
    const midrib=.17*twist*Math.sin(u*2.7), across=v-midrib;
    const flute=Math.exp(-across*across*14)*belly;
    const rolled=Math.max(0,(v*twist+.35))*u*u;
    const thickness=.0007+.0022*(1-u)*belly;
    positions.push(v*span+width*.30*twist*u*u, u*length,
      curl*(u*u+.64*across*across*belly+.32*rolled)-width*.23*flute+(side?-thickness:thickness));
    // The overlap lies in one wing; warm pigment follows the furrow out of the throat.
    const overlap=THREE.MathUtils.smoothstep(v+twist*.23,.04,.94)*belly;
    paint.copy(side?back:ivory).lerp(crease,.42*overlap+.21*flute)
      .lerp(throat,.72*(1-THREE.MathUtils.smoothstep(u,0,.61))+.12*flute);
    colors.push(paint.r,paint.g,paint.b);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
    indices.push(a, b, d, b, e, d, a + n, d + n, b + n, b + n, d + n, e + n);
  }
  const rim: number[] = [];
  for (let c = 0; c <= cols; c++) rim.push(c);
  for (let r = 1; r <= rows; r++) rim.push(r * (cols + 1) + cols);
  for (let c = cols - 1; c >= 0; c--) rim.push(rows * (cols + 1) + c);
  for (let r = rows - 1; r > 0; r--) rim.push(r * (cols + 1));
  for (let i = 0; i < rim.length; i++) { const a = rim[i], b = rim[(i + 1) % rim.length]; indices.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

/** A low wood anemone. The swept leaves and copper eye read from above,
 * the bent neck and tilted bowl in profile. One skin catches light on
 * either face so a whole hillside can flower in a single instanced draw. */
export function fieldFlowerGeometry(): THREE.BufferGeometry {
  const pos:number[]=[], rgb:number[]=[], idx:number[]=[];
  const {sin,cos,PI}=Math;
  const paint=new THREE.Color();
  const vertex=(x:number,y:number,z:number,hue:string,value=1)=>{
    paint.set(hue).multiplyScalar(value);
    pos.push(x,y,z);rgb.push(paint.r,paint.g,paint.b);
  };
  // A leaf folds about a bright midrib and rolls back at the tip. Each
  // successive pair of petals is on a different tier of the same cup.
  type Row=[reach:number,lift:number,width:number,crease:number,sweep:number,dye:string];
  function fan(x:number,y:number,z:number,angle:number,rows:Row[],bloom=false){
    const c=cos(angle),s=sin(angle);
    for(let j=0;j<rows.length;j++){
      const [r,h,w,fold,twist,hue]=rows[j];
      for(let i=-1;i<=1;i++){
        const dx=c*r-s*(w*i+twist),dz=s*r+c*(w*i+twist);
        const rise=bloom ? .33*dx-.22*dz : 0;
        vertex(x+dx,y+h+rise+Math.abs(i)*fold,z+dz,hue,i===0?1:i<0?.59:.85);
        if(i===1||!j)continue;
        const k=pos.length/3-1;
        idx.push(k-3,k-2,k,k-2,k+1,k);
      }
    }
  }
  function rings(rows:[number,number,number,number,string][],n:number){
    for(let j=0;j<rows.length;j++){
      const [x,y,z,r,hue]=rows[j],base=pos.length/3;
      for(let i=0;i<n;i++){
        const a=i*2*PI/n;
        vertex(x+r*cos(a),y,z+r*sin(a),hue,.83+.17*cos(a));
        if(j){
          const k=base+i,l=base+(i+1)%n;
          idx.push(k-n,k,l-n,l-n,k,l);
        }
      }
    }
  }
  rings([[0,-.03,0,.012,'#222d21'],[-.015,.055,.005,.009,'#465330'],
    [-.011,.124,.015,.007,'#748243'],[.031,.195,.01,.005,'#768846'],
    [.037,.239,0,.013,'#657134']],5);
  for(let i=0;i<6;i++){
    const r=.115+.036*sin(i*4.25),h=.050+.08*(i%3)/2;
    fan(0,.002,0,i*2.4,[
      [0,-.016,.005,.002,0,'#242c1f'],[r*.34,h*.73,.021,-.004,0,'#3c532d'],
      [r*.67,h,.036,-.013,.009,'#708941'],[r,h*.68,.003,.001,.025,'#9ba960'],
    ]);
  }
  for(const a of [.62,3.96])fan(-.011,.121,.014,a,[
    [0,0,.003,0,0,'#364125'],[.035,.034,.018,-.007,0,'#758b47'],
    [.080,.038,.004,.003,-.013,'#9da855'],
  ]);
  for(let i=0;i<6;i++){
    const inner=i%2===1, r=(inner?.079:.096)*(1+.068*cos(i*4.6));
    const lift=(inner?.057:.036)+.009*sin(i*3.91);
    fan(.037,.226,0,i*PI/3+.07*sin(i*5),[
      [0,0,.006,.003,0,'#92633c'],[r*.33,.006,.021,.005,0,'#dda855'],
      [r*.64,lift*.56,.037,.009,.003,inner?'#faddb2':'#dcbaa2'],
      [r*.86,lift*.94,.034,.004,.012,'#ffefda'],[r,lift,.012,-.002,.018,'#fffaef'],
    ],true);
  }
  rings([[.037,.212,0,.007,'#655d24'],[.037,.232,0,.022,'#a96124'],
    [.037,.246,0,.019,'#ffbe36'],[.037,.25,0,.001,'#ffdb70']],6);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}

/** Lay the flowers down in loose ribbons. A small family shares its
 * pigment, wind phase and bloom time. Sparse outriders soften the verge.
 * The central patch stays low where the dancers pass. */
export function meadow(center:THREE.Vector3,radius:number,count:number,ground:(x:number,z:number)=>number){
  const rand=seededRandom(9139+count);
  const dyes=['#fffbe4','#ffdd99','#f6bdaf','#f5e2ef','#fff5d8','#ffc68b'].map(x=>new THREE.Color(x));
  const {sin,cos,PI}=Math, smooth=THREE.MathUtils.smoothstep;
  const spots=[];
  const span=Math.min(1,radius/12),dance=radius>10;
  while(spots.length<count){
    const a=rand()*2*PI;
    const d=Math.sqrt(rand())*radius*(.84+.13*sin(a*4+.37)+.076*sin(a*7-.58)+.05*rand());
    const x=d*cos(a),z=d*sin(a);
    const slope=.62*sin(x*.42+z*.14)+.34*(rand()-.5);
    const family=1+Math.floor(rand()*9);
    const hue=dyes[Math.floor(rand()*dyes.length)];
    const delay=.04*rand();
    for(let j=0;j<family&&spots.length<count;j++){
      const r=span*.53*Math.sqrt(j),turn=2.4*j+a;
      let dx=x+r*cos(turn),dz=z+r*(cos(turn)*slope+.47*sin(turn));
      if(dance && Math.hypot(dx,(dz+1.45)*1.12)<2.58){
        // Split the seed drift around the worn dance circle. The two
        // banks bracket the low shot, keeping the middle of it clear.
        if(dx>.06){ dx=3.48+.59*dx;dz=-1.53+.56*dz; }
        else { dx=-.75+.51*dx;dz=1.65+.35*dz; }
      }
      const distance=Math.hypot(dx,dz),edge=smooth(distance,.68*radius,1.1*radius);
      const aisle=dance?smooth(Math.hypot(dx,(dz+1.35)*1.12),1.78,3.6):1;
      const size=(1.04+.61*rand())*(1-.55*edge)*(.73+.27*aisle)*(1-.046*j);
      const px=center.x+dx,pz=center.z+dz;
      spots.push({x:px,y:ground(px,pz),z:pz, height:size*(.75+.51*rand()),width:size,
        angle:turn+.48*rand(), phase:.51*dx+.84*dz+.43*rand(),
        color:rand()<.84?hue:dyes[0], delay:Math.min(.82,.72*distance/radius+delay+.07*rand())});
    }
  }
  return spots;
}
