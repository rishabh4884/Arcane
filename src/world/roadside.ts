import * as THREE from 'three';
import { BELL_CONTACT, bronzeBell } from './bronze.ts';
import { woodlandWind } from './render/woodlandWind.ts';
import { rootShadow } from './pollard.ts';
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

export type BellNote = (point:THREE.Vector3,size:number,speed:number)=>void;

interface HangingBell {
  shell:THREE.Mesh;
  hinge:THREE.Mesh;
  hook:THREE.Vector3;
  size:number;
  voice:boolean;
  struck:boolean;
}

/** A line of bronze bells. The suspension and the clapper have separate
 * pivots. A few windward ones catch the front of a gust hard enough to ring. */
function bellLine(ground:Ground, plantedAt:THREE.Matrix4|undefined) {
  const group=new THREE.Group(), castings:HangingBell[]=[], prints:number[][]=[];
  function heel(x:number,z:number,a:number,width:number){
    const edge:number[]=[];
    for(let i=0;i<16;i++){
      const b=Math.PI*i/8, r=width*(.85+.24*Math.cos(2*(b-a))+.07*Math.sin(b*3));
      edge.push(x+r*Math.cos(b),z+r*Math.sin(b));
    }
    prints.push(edge);
  }
  function hang(at:V3,bearing:number,size:number,meadow:boolean,voice:boolean) {
    const bronze=new Paint(), tongue=new Paint();
    const length=meadow?.17:.17+.09*size, crown=-length-.061, scale=meadow?1.55:1.31;
    // A ferrule at the hook, a loop of leather, then the cast eye.
    switchWood(bronze,[[0,.018,0],[0,-length,0]],[.018,.013],'#583c30');
    for(const y of [-.034,-.066])bronze.add(new THREE.TorusGeometry(.023,.008,5,10)
      .rotateX(Math.PI/2).translate(0,y,0),'#b08a5a');
    bronze.add(new THREE.TorusGeometry(.045,.012,6,16).translate(0,-length-.026,0),'#977346');
    bronze.painted(bronzeBell(size<.94).scale(scale,scale,scale).translate(0,crown,0));
    const shell=planted(bronze,meadow?'Wayside bell':'Watch bell',.103);
    shell.position.set(...at);shell.rotation.y=-bearing;shell.scale.setScalar(size);
    tongue.add(new THREE.CylinderGeometry(.015,.010,.214,7).translate(0,-.09,0),'#5a493c');
    tongue.add(new THREE.SphereGeometry(.055,12,8).translate(0,-.20,0),'#775039');
    const hinge=planted(tongue,'Suspended clapper',.055);
    hinge.position.y=crown-scale*.045;
    hinge.scale.setScalar(scale);
    shell.add(hinge);
    group.add(shell);
    const hook=shell.position.clone();
    if(plantedAt)hook.applyMatrix4(plantedAt);
    castings.push({shell,hinge,hook,size,voice,struck:false});
  }
  let lastTime=-Infinity;
  function update(t:number,listen?:BellNote) {
    const step=t-lastTime;
    lastTime=t;
    for(const bell of castings){
      const {shell,hinge,size,hook}=bell;
      // Use the same travelling front as the sedge. The little bell loses
      // its swing first. In the lull both settle almost vertically.
      const travel=t*.73-(hook.x*.23+hook.z*.14);
      const wind=woodlandWind(travel);
      const phase=t*2.61/Math.sqrt(size)+travel*.77;
      const breeze=.008+.122*wind;
      shell.rotation.z=breeze*Math.sin(phase);
      shell.rotation.x=.38*breeze*Math.sin(phase*.77-.68);
      const swing=(.013+wind*(bell.voice?.80:.33))*Math.sin(phase-1.21);
      const hitting=Math.abs(swing)>=BELL_CONTACT;
      const direction=Math.sign(swing);
      // A quick recoil at the lip, without allowing the ball through it.
      hinge.rotation.z=direction*(hitting?BELL_CONTACT-.44*(Math.abs(swing)-BELL_CONTACT):Math.abs(swing));
      if(hitting && !bell.struck){
        hinge.rotation.z=direction*BELL_CONTACT;
        if(step>0 && step<=.15)listen?.(hook,size,.61+.39*wind);
      }
      bell.struck=hitting;
    }
  }
  function finish(){
    const shadow=rootShadow(prints,ground);
    shadow.name='Soil beneath the bell hangers';group.add(shadow);
    return {group,update};
  }
  return {group,heel,hang,finish};
}

// Rings of small wayside bells on the two banks of the rise. Not the
// Herald's full-height watch posts at his own perch farther along the wood.
const bells=[[ -14.2,1.8],[-18.4,-9.4],[-20.5,-10.2],[11,-20],[-6.8,-9.2,1],[-24,-16.3],
  [4.3,-16.5],[-16.4,2.2],[-17.1,-7.2],[-15,-22.2],[6.2,-9.1,1],[-3.4,-11.7],
  [-10.7,-21.03],[11.6,-25.8],[8.3,-24.5],[-20.6,-12.8]];

export function bellMeadow(ground:Ground,rng:()=>number,plantedAt?:THREE.Matrix4){
  const posts=new Paint(),line=bellLine(ground,plantedAt);
  for(const [x,z,windward] of bells){
    const y=ground(x,z),h=1.33+1.55*rng(),a=rng()*Math.PI*2;
    const at=(u:number,v:number):V3=>[x+u*Math.cos(a),y+v,z+u*Math.sin(a)];
    switchWood(posts,[at(0,-.14),at(-.14,h*.51),at(.02,h-.24),at(.28,h),at(.72,h+.05)],
      [.17,.10,.085,.087,.041],'#755643');
    switchWood(posts,[at(-.06,h-.41),at(-.32,h-.08),at(-.36,h+.26)],[.067,.056,.018],'#6d5034');
    const hanger=at(.54,h+.048);
    for(const d of [-.083,0,.082])posts.add(new THREE.TorusGeometry(.083,.025,5,12)
      .rotateX(Math.PI/2).translate(...at(-.14,h*.51+d)),'#ad8860');
    line.heel(x,z,a,.36);
    line.hang(hanger,a,.76+.39*rng(),true,!!windward);
  }
  line.group.add(planted(posts,'Coppice hangers'));
  return line.finish();
}

/** Tall listening posts around the Herald's alder. Four of the old trees
 * carry a second little bell in the crook of a living side shoot. The walk
 * to the alder, the camera on his first toll and the lower road stay open. */
const watchPosts = [
  // x, z, height of the hook, bearing, height of the answering bell, windward voice (1 main, 2 side)
  [-10.3,-3.1,2.95,.62,1.89],[-10.5,-6.8,2.28,-.26,0],
  [-7.2,-9.51,2.42,2.55,0],[-4.45,-11.23,2.12,1.77,0,1],
  [-2.03,-12.13,3.11,-2.85,2.27,2],[-8.53,-17.46,2.93,.37,0],
  [3.72,-7.31,2.54,3.54,0,1],[5.38,-9.53,3.06,2.67,1.87],
  [4.68,-12.34,1.98,.39,0],[8.72,-12.61,2.58,3.03,0],
  [10.41,-14.28,3.1,.83,2.03],[11.67,-12.36,1.97,1.18,0],
];

export function alderBells(ground:Ground,plantedAt?:THREE.Matrix4) {
  const line=bellLine(ground,plantedAt),timber=new Paint();
  for(const [x,z,h,a,second,voice] of watchPosts){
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
    line.heel(x,z,a+.57,.45);
    line.hang(at(.53,h),a,.83+.14*h,false,voice===1);
    if(second){
      // Run the side branch into the middle of the main stem.
      const y=second-.43;
      switchWood(timber,[at(lean,h*.44),at(-.25,y,.04),at(-.54,second-.09,.09),
        at(-.83,second,.13),at(-.98,second+.11,.17)],[.073,.061,.041,.031,.009],'#755940');
      line.hang(at(-.83,second,.13),a,.76,false,voice===2);
    }
  }
  const watch=planted(timber,'The alder watch');
  (watch.material as THREE.Material).userData.livingWood=true;
  line.group.add(watch);
  return line.finish();
}
