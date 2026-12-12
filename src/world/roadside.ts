import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { lathe, tube, type V3 } from './rig/Body.ts';

type Ground=(x:number,z:number)=>number;
type Colour=string;

function switchWood(paint:Paint, points:V3[], radii:number[], tint:Colour){
  paint.add(tube(points,radii,{wobble:.065,radial:8,segments:Math.max(6,points.length*3)}),tint);
}

function planted(paint:Paint,name:string,rim=.085){
  const mesh=paint.mesh(name);
  (mesh.material as THREE.Material).userData.paintedRim=rim;
  mesh.castShadow=true;
  return mesh;
}

export function crookedStile(ground:Ground){
  const rails=new Paint(),bark='#634631',split='#8a6746';
  const zAt=(x:number)=>-20+Math.sin(x*.3)*1.5;
  const base=(x:number)=>ground(x,zAt(x));
  for(const [lo,hi] of [[-16,-8],[2,12]]){
    for(let x=lo;x<=hi;x+=2){
      const z=zAt(x),y=base(x),end=x===hi||x===lo;
      const h=end?1.87:1.2+.1*Math.cos(x);
      const tilt=.15*Math.sin(x*3.5);
      switchWood(rails,[[x,y-.22,z],[x,y+.62,z],[x+tilt,y+h,z+.07]],
        end?[.17,.13,.113]:[.111,.098,.067],bark);
      if(x===hi)continue;
      for(const up of [.43,.92]){
        const rise=base(x+2)-y;
        switchWood(rails,[[x-.07,y+up,z+.04],[x+.74,y+up+rise*.37-.074,(z+zAt(x+2))*.5],
          [x+2.08,y+up+rise,zAt(x+2)+.06]],[.068,.084,.056],up>.5?split:bark);
        for(const v of [-.067,.06])rails.add(new THREE.TorusGeometry(.12,.025,5,10).rotateX(Math.PI/2)
          .translate(x+tilt*up/h,y+up+v,z+.03),'#9c8059');
      }
    }
  }
  // The hand post is planted beside a pair of footboards on the closed side.
  // The gate itself has long since been carried off for firewood.
  for(const side of [-1,1]){
    const z=zAt(3)+side*.42;
    const top=base(3)+(side>0?.47:.79);
    for(const x of [2.36,3.63])switchWood(rails,[[x,ground(x,z)-.13,z],[x,top-.06,z]],[.124,.087],bark);
    switchWood(rails,[[2.26,top-.09,z],[3.74,top-.09,z]],[.079,.10],split);
    for(const d of [-.13,.13]) rails.add(new THREE.BoxGeometry(1.77,.108,.248)
      .rotateY(-.024*side).translate(3,top,z+d),d<0?'#956f49':'#72543a');
  }
  // A red cap on the nail at the stile, as in the player's first whisper.
  const x=2,z=zAt(x),top=base(x)+1.55;
  switchWood(rails,[[x,top,z],[x,top+.068,z+.25]],[.038,.042],'#453f37');
  const cap=lathe([[.006,.67],[.081,.54],[.172,.29],[.31,.026],[.31,-.045],[.28,-.075]],
    {segments:15,closeTop:true,deform:(p,_a,u)=>{p.x-=.32*(1-u)**2;p.z+=.043*Math.sin(u*5);}});
  rails.add(cap.rotateZ(.55).translate(x+.585,top-.356,z+.243),'#a3432d');
  rails.add(new THREE.TorusGeometry(.305,.036,6,21).rotateX(Math.PI/2)
    .rotateZ(.55).translate(x+.602,top-.386,z+.243),'#6c2e21');
  return planted(rails,'The stolen gate and the red cap');
}

/** Six pairs of pollarded trees, leaving a nave big enough for the Stag.
 * The wood carries an ochre collar where an old cut gave rise to new tines. */
export function antlerWalk(ground:Ground) {
  const wood=new Paint();
  for(let i=0;i<6;i++){
    const z=6-i*5.3;
    for(const s of [-1,1]){
      const x=s*9,y=ground(x,z),crown=y+5.8+i*.12;
      const sway=.32*Math.cos(i*2.3+s),turn=.63*Math.sin(i*4.5+s);
      const trunk:V3[]=[[x,y-.32,z],[x+.066*s,y+.46,z+.08],[s*(8.68+sway),y+2.3,z+.18],
        [s*7.3,y+3.95,z-.38],[s*(5.92+sway),crown-.68,z-.13],[s*(4.23+.63*Math.sin(i)),crown,z+turn]];
      switchWood(wood,trunk,[.72,.51,.34,.275,.175,.016],i%2?'#634c39':'#594237');
      for(const a of [1.53,.18,3.12,-1.68]){
        const u=Math.cos(a)*s,v=Math.sin(a);
        switchWood(wood,[[x,y+1.17,z],[x+u*.48,y+.36,z+.35*v],
          [x+u*.82,ground(x+u*.82,z+v)-.03,z+v]],[.22,.26,.049],'#4e4130');
      }
      for(let k=2;k<5;k++){
        const [ax,ay,az]=trunk[k],dir=k%2===0?1:-1;
        const reach=(.81+.17*k)*(1+turn*.26);
        const root:V3=[ax+s*.11,ay+.32,az+.11*dir];
        const fork:V3=[ax+s*(.31+sway),ay+.72*reach,az+.38*dir];
        switchWood(wood,[[ax,ay-.12,az],root,fork,[ax+s*(sway-.12),ay+reach+.24,az+.68*dir]],
          [.15,.18,.101,.014],'#876b50');
        if((k+i+s)%3!==0)switchWood(wood,[root,[ax+s*.63,ay+.48,az-.19*dir],
          [ax+s*(.92+sway),ay+.91,az-.52*dir]],[.11,.073,.014],'#866e4f');
        switchWood(wood,[[ax-s*.029,ay+.03,az],root],[.19,.18],'#76523a');
      }
    }
  }
  return planted(wood,'A hall grown from pollarded hornbeam',.044);
}

// Rings of small wayside bells on the two banks of the rise. Not the
// Herald's full-height watch posts at his own perch farther along the wood.
const bells=[[ -14.2,1.8],[-18.4,-9.4],[-20.5,-10.2],[11,-20],[-6.8,-9.2],[-24,-16.3],
  [4.3,-16.5],[-16.4,2.2],[-17.1,-7.2],[-15,-22.2],[6.2,-9.1],[-3.4,-11.7],
  [-10.7,-21.03],[11.6,-25.8],[8.3,-24.5],[-20.6,-12.8]];

export function bellMeadow(ground:Ground,rng:()=>number){
  const posts=new Paint(),group=new THREE.Group(),tongues:THREE.Object3D[]=[];
  for(const [x,z] of bells){
    const y=ground(x,z),h=1.33+1.55*rng(),a=rng()*Math.PI*2;
    const at=(u:number,v:number):V3=>[x+u*Math.cos(a),y+v,z+u*Math.sin(a)];
    switchWood(posts,[at(0,-.14),at(-.14,h*.51),at(.02,h-.24),at(.28,h),at(.72,h+.05)],
      [.17,.10,.085,.087,.041],'#755643');
    switchWood(posts,[at(-.06,h-.41),at(-.32,h-.08),at(-.36,h+.26)],[.067,.056,.018],'#6d5034');
    const hanger=at(.54,h+.048);
    for(const d of [-.083,0,.082])posts.add(new THREE.TorusGeometry(.083,.025,5,12)
      .rotateX(Math.PI/2).translate(...at(-.14,h*.51+d)),'#ad8860');
    const bell=new Paint(),size=.76+.39*rng();
    switchWood(bell,[[0,0,0],[0,-.21,0]],[.021,.024],'#624931');
    bell.add(lathe([[.042,-.19],[.136,-.25],[.193,-.49],[.27,-.61],[.263,-.64],[.226,-.635],[.155,-.49],[.09,-.33]],
      {segments:17,closeTop:true}),'#ac834c');
    bell.add(new THREE.TorusGeometry(.247,.029,6,18).rotateX(Math.PI/2).translate(0,-.627,0),'#baa166');
    bell.add(new THREE.SphereGeometry(.065,8,5).translate(0,-.63,0),'#6b4738');
    const mesh=planted(bell,'Wayside bell',.12);
    mesh.position.set(...hanger);mesh.scale.setScalar(size);
    group.add(mesh);tongues.push(mesh);
  }
  group.add(planted(posts,'Coppice hangers'));
  return {group,update(t:number){
    tongues.forEach((bell,i)=>{
      const wave=.9*t+.36*bell.position.x-.22*bell.position.z;
      bell.rotation.z=.093*Math.sin(2.1*wave+i)*(.56+.44*Math.cos(.41*wave));
      bell.rotation.x=.052*Math.sin(1.94*wave);
    });
  }};
}

/** Tall listening posts around the Herald's alder. Four of the old trees
 * carry a second little bell in the crook of a living side shoot. The walk
 * to the alder, the camera on his first toll and the lower road stay open. */
const watchPosts = [
  // x, z, height of the hook, bearing, height of the answering bell
  [-10.3,-3.1,2.95,.62,1.89],[-10.5,-6.8,2.28,-.26,0],
  [-7.2,-9.51,2.42,2.55,0],[-4.45,-11.23,2.12,1.77,0],
  [-3.02,-12.13,3.11,-2.85,2.27],[-6.92,-17.46,2.93,.37,0],
  [3.72,-7.31,2.54,3.54,0],[5.38,-9.53,3.06,2.67,1.87],
  [4.68,-12.34,1.98,.39,0],[8.72,-12.61,2.58,3.03,0],
  [10.41,-14.28,3.1,.83,2.03],[11.67,-12.36,1.97,1.18,0],
];

export function alderBells(ground:Ground) {
  const group=new THREE.Group(), timber=new Paint();
  const bells:{joint:THREE.Mesh;size:number;lag:number}[]=[];
  for(const [x,z,h,a,second] of watchPosts){
    const base=ground(x,z),dx=Math.cos(a),dz=Math.sin(a);
    const at=(u:number,v:number,w=0):V3=>[x+u*dx-w*dz,base+v,z+u*dz+w*dx];
    const lean=.135*Math.sin(z);
    switchWood(timber,[at(0,-.25),at(lean,.44*h),at(-.14,h-.56),at(-.058,h-.23),at(.19,h-.02),
      at(.53,h),at(.81,h+.12)],[.148,.091,.078,.067,.054,.04,.012],'#69533e');
    // Leave a strip of the new wood showing down the load-bearing side.
    switchWood(timber,[at(-.063,h-.54),at(.007,h-.26),at(.117,h-.116),at(.31,h-.06)],
      [.005,.017,.018,.004],'#a5845a');
    for(const side of [-1,1]){
      const [hx,,hz]=at(.32*side,0,.23*side);
      const heel:V3=[hx,ground(hx,hz)-.05,hz];
      switchWood(timber,[at(0,.49),at(.07*side,.14,.05*side),heel],[.07,.11,.019],'#584735');
    }
    const hang=(hook:V3,size:number)=>{
      const casting=new Paint();
      const length=.17+.09*size;
      switchWood(casting,[[0,.014,0],[0,-length,0]],[.017,.014],'#755333');
      casting.add(new THREE.TorusGeometry(.047,.011,6,12).translate(0,-length-.025,0),'#ae8859');
      const crown=-length-.062;
      const shell=lathe([[.027,.007],[.081,-.012],[.125,-.082],[.138,-.212],[.174,-.299],
        [.216,-.345],[.218,-.365],[.19,-.365],[.148,-.304],[.109,-.203],[.092,-.098],[.017,-.046]],
        {segments:19,closeTop:true,closeBottom:true});
      casting.add(shell.translate(0,crown,0),size<.9?'#86937c':'#aa814e');
      for(const [radius,y] of [[.127,-.104],[.137,-.189],[.207,-.351]]){
        casting.add(new THREE.TorusGeometry(radius,.011,5,18).rotateX(Math.PI/2).translate(0,crown+y,0),'#d0ab6b');
      }
      switchWood(casting,[[0,crown-.04,0],[0,crown-.38,0]],[.011,.018],'#493a37');
      casting.add(new THREE.SphereGeometry(.053,9,6).scale(.88,1.25,.88).translate(0,crown-.383,0),'#694838');
      const joint=planted(casting,'Watch bell',.1);
      joint.position.set(...hook);joint.scale.setScalar(size);joint.rotation.y=-a;
      group.add(joint);
      bells.push({joint,size,lag:.38*x-.29*z+size});
    };
    hang(at(.53,h),.83+.14*h);
    if(second){
      // Run the side branch into the middle of the main stem.
      const y=second-.43;
      switchWood(timber,[at(lean,h*.44),at(-.25,y,.04),at(-.54,second-.09,.09),
        at(-.83,second,.13),at(-.98,second+.11,.17)],[.073,.061,.041,.031,.009],'#755940');
      hang(at(-.83,second,.13),.76);
    }
  }
  group.add(planted(timber,'The alder watch'));
  return {group,update(t:number){
    for(const {joint,size,lag} of bells){
      const breeze=.5+.5*Math.cos(t*.63+lag);
      joint.rotation.z=(.011+.068*breeze*breeze)*Math.sin(t*2.21/Math.sqrt(size)+lag);
      joint.rotation.x=.019*Math.sin(t*1.59-lag);
    }
  }};
}
