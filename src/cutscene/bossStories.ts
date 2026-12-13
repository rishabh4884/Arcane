import { coldRain } from './coldRain.ts';
import { BELL_CONTACT } from '../world/bronze.ts';
import { takeCrook } from './heraldPlant.ts';
import { heraldAsh } from './heraldAsh.ts';
import { lastOvertone } from './heraldGift.ts';
import { heraldStar } from '../world/render/HeraldStars.ts';
import { heraldSeatHeight, sitOnAlder } from '../world/characters/heraldSeat.ts';
import { firstShadeFrame, firstShadePoint } from '../world/heartwood.ts';
import {patchedShelter} from '../world/goblinCamp.ts';
import { nurseryBed } from '../world/nurseryBed.ts';
import type { Character } from '../world/rig/Character.ts';
import * as THREE from 'three';
import { FENWYRM, GORRIK, GRAEL, HOLLOW_STAG, PALE_HERALD, UNLIT_KING, WIDOW, EGG } from '../world/characters/bosses.ts';
import { bump, smooth, TAU } from '../world/rig/Rig.ts';
import { terrainHeight } from '../world/spatial.ts';
import { Trail } from '../world/vfx.ts';
import { KINDLER_HANDS, lanternFlower, WARDEN } from './cast.ts';
import type { Script, Shot, V3 } from './Cutscene.ts';

import { BRAMBLE_GOBLIN } from '../world/characters/spirits.ts';
import { placeLimb, plantHand } from './reach.ts';
import { waterSerpent } from '../world/fx/tidecaller.ts';

const G = (x: number, y: number, z: number): V3 => [x, terrainHeight(x, z) + y, z];
const v = (p: V3) => new THREE.Vector3(...p);

function stageHands(s: Shot): void {
  const hands = s.actor('hands', KINDLER_HANDS, 0, 0, Math.PI, 0, 0.4);
  s.camera.add(hands.group);
  hands.group.position.set(0, 0, 0);
  hands.group.rotation.set(0, Math.PI, 0);
  s.onDispose(() => hands.group.removeFromParent());
}

const palm = (s: Shot) => s.get('hands').bones.handR.localToWorld(new THREE.Vector3(0, 0.013, -0.026));
const luminance = new THREE.Color('#ffd684');

// Keep the long tarsi on the bank when her pelvis rolls. Each leg absorbs
// the descent at a different instant, then loses its purchase in the mud.
function foldWidow(s:Shot, time:number) {
  const widow=s.get('widow'), bones=widow.bones;
  const u=s.entrance, settle=smooth(.15,3.6,time);
  widow.seatContact((x,z)=>s.ground(x,z));
  for(const side of ['L','R']){
    const sign=side==='L'?1:-1;
    for(let k=1;k<=4;k++){
      const id=k+side;
      const give=smooth(.19+.05*k,.82+.03*k,u);
      const fan=(2.5-k)*1.22;
      const out=3.16+((k===1||k===4) ? .32 : 0)+(.56+(side==='L' ? .38 : 0))*give+.13*settle;
      const x=sign*out;
      let z=-9.44+fan*(.72+.28*give)+.14*sign;
      // A surge can leave her beside the clutch. Fold around a shell,
      // leaving space for both the claw and the sloping lower leg.
      for(const key of ['brood-0','brood-1']){
        const shell=s.actors.get(key)?.figure.group.position;
        if(!shell || Math.abs(x-shell.x)>.96)continue;
        const gap=Math.sqrt(.96**2-(x-shell.x)**2);
        if(Math.abs(z-shell.z)<gap)z=shell.z+gap*(k===1?1:k===4?-1:Math.sign(z-shell.z)||1);
      }
      const goal=s.at(x,z,.005);
      const pole=s.at(sign*1.75,z+.26*fan,3.3);
      placeLimb(bones['leg'+id],bones['knee'+id],bones['foot'+id],goal,pole,
        smooth(.01,.28,u),new THREE.Vector3(sign*.06,-.05,.08));
    }
  }
}

// The two taps must come from the shells the player actually left on
// the bank, even if the last blow landed across the clearing.
const hollows=new WeakMap<Shot,THREE.Vector3[]>();
function answeringShell(s:Shot,index:number) {
  const shells=[s.actors.get('brood-0'),s.actors.get('brood-1')];
  const seats=hollows.get(s);
  if(seats?.length!==2)return shells[index];
  return shells.find(egg=>egg && egg.figure.group.position.distanceToSquared(seats[index])<
    egg.figure.group.position.distanceToSquared(seats[1-index]));
}
function listenAtNest(s:Shot,t:number){
  const seats=hollows.get(s);
  if(!seats?.length || t<.98 || t>=3.94)return;
  const mid=seats[0].clone().lerp(seats.at(-1)!,.5);
  const across=seats.length>1 ? seats[1].clone().sub(seats[0]).setY(0).normalize() : new THREE.Vector3(1,0,0);
  const normal=new THREE.Vector3(-across.z,0,across.x);
  const drift=smooth(.98,3.94,t);
  const camera=s.camera;
  // Come down through the window between two legs. Keep the sightline
  // on the trail side of the silk uprights regardless of her final yaw.
  const span=seats[0].distanceTo(seats.at(-1)!);
  const distance=Math.max(3.08,(span+1.89)/(.74*camera.aspect));
  camera.position.copy(mid).addScaledVector(normal,distance*(.25+.067*drift))
    .addScaledVector(across,-.065+.15*drift);
  camera.position.y+=distance*(1.11-.072*drift);
  camera.fov=43;
  camera.lookAt(mid.addScaledVector(across,.085*drift-.05).setY(mid.y+.41));
  camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
}

const widowGift: Script = {
  id: 'widow-gift', fallenAt:[0,-9], region: 'loom', mood: 'deeps', duration: 18,
  camera: [
    { t: 0, p: G(-.51, 1.66, -2.57), l: G(-.2, 1.32, -9.4), fov: 57 },
    { t: 4.1, p: G(-4.8, 3.72, -4.45), l: G(-.56, 1.1, -9.92), fov: 49 },
    { t: 10.2, p: G(-1.28, 1.41, -4.5), l: G(.45, 1.72, -8.77), fov: 45 },
    { t: 18, p: G(-.61, 1.18, -4.25), l: G(.43, 1.46, -8.77), fov: 49 },
  ],
  lines: [
    { at: 2.25, until: 5.45, speaker: 'The Lantern Widow', kind: 'whisper', text: 'There. Two little taps. Cup your hands round them. Gently.',
      alternate:s=>['Wait. I can usually hear them by now.', 'One. I can still hear one. Cup your hands round her.'][s.stage.fall?.brood.length??2] },
    { at: 5.5, until: 9.8, speaker: 'The Lantern Widow', kind: 'whisper', text: 'Please get them under cover. When they hear rain, they’ll think I’m coming.',
      alternate:s=>['I kept listening for the smallest one long after she went quiet, too.', 'Keep her dry for me. When she hears rain, she’ll think I’m coming.'][s.stage.fall?.brood.length??2] },
    { at: 10.2, until: 15.9, speaker: 'The Lantern Widow', kind: 'whisper', text: 'I swallowed every cry so I wouldn’t wake them. It hurts. Here. You can let it out.' },
  ],
  sounds:[
    {at:1.28,kind:'shell-tap',when:s=>!!answeringShell(s,0)},
    {at:2.02,kind:'shell-answer',when:s=>!!answeringShell(s,1)},
    {at:11.5,kind:'widow-cry'},
    {at:14.61,kind:'widow-pulse'},{at:15.51,kind:'widow-pulse'},
  ],
  build(s) {
    s.actor('widow', WIDOW, 0, -9, 0, 0, 0.5);
    s.actors.get('widow')!.input.continuous=true;
    const brood=s.stage.fall?.brood;
    if(brood)brood.forEach((egg,i)=>s.adopt('brood-'+i,egg));
    else {
      s.actor('brood-0', EGG, -3.62, -7.95, 0, 0, 0.4);
      s.actor('brood-1', EGG, -2.1, -8.72, 0, 0, 0.8);
      s.add(nurseryBed([[-3.62,-7.95],[-2.1,-8.72]],(x,z)=>s.ground(x,z)));
    }
    const hollowsInScene=[s.landmark('Silk hollow 0'),s.landmark('Silk hollow 1')].filter((p):p is THREE.Vector3=>!!p);
    hollows.set(s,hollowsInScene.length?hollowsInScene:(brood??[]).map(f=>f.group.position.clone()));
    stageHands(s);
    const drops = Array.from({ length: 13 }, (_, i) => {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.013 + (i % 3) * 0.004, 12, 8),
        new THREE.MeshStandardMaterial({ color: '#5c1527', emissive: '#a92141', emissiveIntensity: 0.6, roughness: 0.28 }));
      const ribbon = new Trail(i % 3 ? '#8e1228' : '#ed4755', 0.028, 0.34, 24, 0.4);
      s.trails.push(ribbon);
      s.root.add(ribbon.mesh, bead);
      return { bead, ribbon };
    });
    s.onDispose(() => drops.forEach(({ ribbon }) => ribbon.mesh.removeFromParent()));
    widowDrops.set(s, drops);
  },
  tick(s, t) {
    listenAtNest(s,t);
    s.act('widow', 'dead', 0.46 + 0.45 * smooth(0, 4, t));
    const widow=s.get('widow');
    widow.overrides.dissolve = 0.08*smooth(.3,1,s.entrance) + 0.12 * smooth(14, 18, t);
    const nest=s.actors.get('brood-0')?.figure.group.position;
    const shell=answeringShell(s,t<1.7?0:1);
    if(shell){
      const lag=t-(t<1.7?1.28:2.02);
      const answer=smooth(-.09,.04,lag)*(1-smooth(.04,.39,lag));
      shell.input.extra=({rig})=>rig.rot('shell',0,0,.086*answer*Math.cos(lag*15));
      shell.figure.u.uFlashColor.value.set('#ffb560');
      shell.figure.overrides.flash=.18*answer;
      s.stage.illuminate(1,shell.figure.group.position.clone().add(new THREE.Vector3(0,.78,0)),new THREE.Color('#ffbe78'),
        1.12*answer,1.55);
    }
    if(nest)s.look('widow',nest.clone().add(new THREE.Vector3(0,.8,0)).lerp(s.camera.position,smooth(5.8,9.1,t)));
    const lookToBrood = bump(1.4, 8.6, t), surrender = smooth(10.2, 14.8, t);
    s.actors.get('widow')!.input.extra = (a) => {
      const spent=smooth(13.8,17.4,t);
      a.rig.rot('spine', -.13 * lookToBrood+.26*spent, -.11 * lookToBrood)
        .rot('head', -.11*lookToBrood + .49*spent, -.11*lookToBrood, -.11*surrender-.26*spent)
        .rot('chest',.16*spent,-.07*lookToBrood,-.17*spent)
        .rotPair('fang', Math.sin(t * 19) * 0.08 * (lookToBrood + bump(10.3, 15.7, t)));
      const shelter=bump(1.1,8.3,t);
      a.rig.rot('shoulderR',.12*shelter,-.2*shelter,-.41*shelter)
        .rot('elbowR',.29*shelter).rot('wristR',.41*shelter,0,.28*shelter);
      for(let i=0;i<3;i++) a.rig.rot('claw'+i+'R',.16*shelter-.49*surrender);

    };
    const raise=smooth(9.64,12.89,t), lower=smooth(16.21,17.97,t);
    const ache=bump(14.17,14.92,t)+.6*bump(15.13,15.72,t);
    s.act('hands','strike',raise);
    s.actors.get('hands')!.input.continuous=true;
    s.actors.get('hands')!.input.extra=({rig})=>{
      rig.pos('elbowL',0,-.75,0).rot('elbowR',-.20,.69,-.15)
        .rot('wristR',-.66,1.47,-.16).pos('elbowR',-.12,.045,.03);
      ['p','r','m','i'].forEach((finger,i)=>{
        const fold=.1*raise+(.59-i*.1)*ache+.44*smooth(15.35+i*.09,16.18+i*.1,t);
        rig.rot(finger+'1R',fold*.73).rot(finger+'2R',fold).rot(finger+'3R',fold*.69);
      });
      rig.rot('t1R',.23*ache,0,.13*surrender).rot('t2R',0,-.19*ache,.42*surrender);
    };
    s.afterEntrance=()=>{
      foldWidow(s,t);
      const rest=smooth(.34,1,s.entrance);
      plantHand(widow,'L',s.at(1.46,-8.53,.07),s.at(2.03,-8.87,.86),rest,new THREE.Vector3(0,-.15,0),true);
    };
    s.afterPose=()=>{
      widow.rig.restoreBone('shoulderL');widow.rig.restoreBone('elbowL');
      for(const side of ['L','R'])for(let k=1;k<=4;k++){
        widow.rig.restoreBone('leg'+k+side);widow.rig.restoreBone('knee'+k+side);
      }
      const tremor=Math.sin(t*21)*bump(13.28,16.3,t);
      const to=offerPalm(s,raise,lower,new THREE.Vector3(.157-.065*surrender+.006*tremor,
        -.46+.371*raise-.016*ache-.43*lower,-.55+.055*ache),new THREE.Euler(.15*ache-.11,.08*tremor,.22-.21*ache));
      const from=widow.bones.chest.localToWorld(new THREE.Vector3(0,.08,.16));
      widowDrops.get(s)?.forEach(({ bead, ribbon }, i) => {
        const start = 11.4 + i * 0.14;
        const end = 14.6 + i * 0.11;
        const k = smooth(start, end, t);
        const splay = Math.sin(Math.PI * k);
        const shiver = Math.sin(21*t-9*k+i*.44)*splay*(.27+.73*Math.pow(Math.sin(t*6),6));
        const at=from.clone().lerp(to,k).add(new THREE.Vector3(
          splay*(-.48+.047*Math.sin(7*k+i))+.029*shiver,
          splay*(.22+.069*Math.sin(t*6-4*k)+.034*Math.sin(i))+.03*shiver,
          splay*.17+.04*shiver));
        bead.position.copy(at);
        bead.scale.set(1 - .76*k, (1.5 + Math.abs(shiver)*1.4)*(1-.57*k), 1 - .76*k);
        bead.visible = t > start && t < end;
        ribbon.opacity = bead.visible ? 0.72 * (1 - smooth(0.8, 1, k)) : 0;
        if (bead.visible) ribbon.push(at);
      });
      s.stage.illuminate(0, to, new THREE.Color('#d33952'), bump(13.7, 17, t)*(.68+.23*ache), .72);
    };
  },
};
const widowDrops = new WeakMap<Shot, Array<{ bead: THREE.Mesh; ribbon: Trail }>>();

// Orient the open palm toward the falling blossom and the player's eye.
// Its local +Z faces out of the palm; the knuckles tilt forward in the rest sculpt.
const palmUp = (() => {
  const normal=new THREE.Vector3(.17,.80,.57).normalize();
  const fingers=new THREE.Vector3(-.52,.4,-.57);
  fingers.addScaledVector(normal,-fingers.dot(normal)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    fingers.clone().cross(normal),fingers,normal
  )).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-.36));
})();

/** Supination belongs to the forearm. Carry the palm on its long axis,
 * leaving the yielding bend to the wrist. Return the contact on the pad. */
function offerPalm(s:Shot,raised:number,lower:number,inFrame:THREE.Vector3,tilt:THREE.Euler,
  forearmTurn=raised,bend=new THREE.Euler(-.21,.06,.19)) {
  const hands=s.get('hands'),pad=new THREE.Vector3(.006,.036,.041);
  const wrist=hands.bones.wristR,forearm=hands.bones.elbowR;
  const desired=s.camera.getWorldQuaternion(new THREE.Quaternion()).multiply(palmUp)
    .multiply(new THREE.Quaternion().setFromEuler(tilt));
  const carry=forearm.parent!.getWorldQuaternion(new THREE.Quaternion()).invert()
    .multiply(desired).multiply(new THREE.Quaternion().setFromEuler(bend));
  forearm.quaternion.slerp(carry,forearmTurn);
  const local=forearm.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desired);
  wrist.quaternion.slerp(local,raised);
  const actual=s.camera.worldToLocal(hands.bones.handR.localToWorld(pad.clone()));
  hands.group.position.add(inFrame.sub(actual));
  hands.group.visible=raised>0 && lower<1;
  return hands.bones.handR.localToWorld(pad);
}

const graelGift: Script = {
  id: 'grael-gift', fallenAt:[0,-11], region: 'heartwood', mood: 'fen', duration: 17,
  camera: [
    { t: 0, p: G(-1.15, 3.45, -.14), l: G(-.88, 1.35, -10.6), fov: 53 },
    { t: 6.8, p: G(-2.0, 2.02, -1.92), l: G(-1.35, 1.08, -9.18), fov: 48 },
    { t: 12.35, p: G(-2.19, 1.89, -2.18), l: G(-1.35, .76, -8.52), fov: 46 },
    { t: 17, p: G(-2.19, 1.89, -2.18), l: G(-1.35, .83, -8.65), fov: 46 },
  ],
  lines: [
    { at: 2.1, until: 6.5, text: 'One last time, the hillside answers him.', kind: 'caption' },
    { at: 13.8, until: 16.85, text: 'The petals melt. The warmth stays.', kind: 'caption' },
  ],
  sounds: [{ at: .62, kind: 'bone-creak' }, { at: 7.34, kind: 'grael-bloom' }, { at: 12.25, kind: 'grael-gift' }],
  build(s) {
    s.actor('grael', GRAEL, 0, -11, 0, 0, 0.4);
    s.actors.get('grael')!.input.continuous = true;
    stageHands(s);
    const garden = lastRoots(s);
    blooms.set(s, { ...garden, from: garden.buds[0].flower.blossom.position.clone(), honey: s.lumen('#ffca68', 0.095) });
  },
  tick(s, t) {
    const { buds, roots, from, honey } = blooms.get(s)!;
    const grael=s.get('grael');
    const spent=smooth(.4,2.65,t);
    s.look('grael',s.at(-1.28,-7.69,.35));
    s.act('grael','dead',.1);
    grael.overrides.dissolve=0;
    grael.overrides.eyes=(1-spent)*(.68+.36*bump(0,1.9,t));
    s.actors.get('grael')!.input.extra=({rig})=>{
      rig.rot('spine',.11,.08,.06).rot('chest',.08,.19,.025)
        .rot('head',-.32+.12*spent,-.39,.14*spent).rot('beard',-.1,0,-1.11)
        .rot('wristL',-.21,.26,-.12).rot('wristR',-.17,-.16,.22);
      for(let i=0;i<4;i++) {
        const release=smooth(.32+i*.115,1.51+i*.18,t);
        rig.rot('digit'+i+'L',.48-.58*release,0,.04*(i-1))
          .rot('digit'+i+'TipL',.43-.48*release).rot('digit'+i+'R',.16);
      }
    };
    // The struck shoulder takes the weight. The knees fold under it on the
    // slope, then the top hand uncurls where the first living root will appear.
    s.afterEntrance=()=>{
      const u=s.entrance;
      const limb=(side:'L'|'R',x:number,z:number,px:number,pz:number)=>{
        const b=grael.bones;
        placeLimb(b['thigh'+side],b['knee'+side],b['ankle'+side],s.at(x,z,.29),
          s.at(px,pz,.66),smooth(.28,.95,u),new THREE.Vector3());
      };
      limb('R',1.70,-11.68,.68,-10.97);
      limb('L',1.47,-10.85,1.08,-9.63);
      plantHand(grael,'R',s.at(-3.56,-7.96,.32),s.at(-4.16,-9.6,.61),smooth(.22,.71,u),new THREE.Vector3(0,-.35,.13),true);
      plantHand(grael,'L',s.at(-1.28,-7.69,.22),s.at(.36,-9.85,.68),smooth(.36,.98,u),new THREE.Vector3(0,-.42,.19),true);
    };
    s.act('hands', 'strike', smooth(7, 11, t));
    s.get('hands').group.position.set(0,0,0);
    s.actors.get('hands')!.input.continuous=true;
    s.actors.get('hands')!.input.extra = ({ rig }) => {
      const catchWeight = bump(11.8, 13.2, t);
      rig.pos('elbowL', 0,-.67,0).rot('elbowR',-.20,.69,-.15)
        .rot('wristR',-.68+.21*catchWeight,1.47,-.16).pos('elbowR',-.12,.045,.03);
      ['p', 'r', 'm', 'i'].forEach((finger, i) => {
        const curl = smooth(12.5 + i * 0.16, 14.3 + i * 0.16, t);
        const cup=(.13-.025*i)*(1-curl)*smooth(8.8,11.2,t);
        rig.rot(finger + '1R', curl * 1.1+cup*.42).rot(finger + '2R', curl * 1.3+cup)
          .rot(finger + '3R', curl * .76+cup*.37);
      });
      const oppose=smooth(12.56,14.16,t), tuck=smooth(13.21,14.95,t), tip=smooth(13.54,15.12,t);
      rig.rot('t1R',.33*oppose,-.18*oppose,.17*oppose)
        .rot('t2R',-.27*tuck,-.60*tuck,.90*tuck)
        .rot('t3R',-.21*tip,-.39*tip,.62*tip);
    };
    s.afterPose=()=>{
      grael.lift.rotation.z=1.415+.04*spent;
      grael.lift.position.set(2.27,s.ground(-2.13,-10.65)-grael.group.position.y+.89-.095*spent,0);
      grael.group.updateMatrixWorld(true);
      const raised=smooth(7.2,11.6,t), catchWeight=bump(12.05,13.0,t), lower=smooth(15.25,17,t);
      const inFrame=new THREE.Vector3(.092+.038*lower,-.47+.424*raised-.016*catchWeight-.45*lower,-.54-.015*raised);
      const to=offerPalm(s,raised,lower,inFrame,new THREE.Euler(
        -.14*catchWeight+.22*smooth(13.3,15.2,t),
        .16*bump(10.1,12.2,t)-.14*smooth(12.8,15.1,t),
        -.22*bump(8.6,11.7,t)+.10*catchWeight,
      ),smooth(7.2,10.0,t),new THREE.Euler(-.21-.10*catchWeight,.06,.19-.11*smooth(13.3,15.2,t)));
      const take=smooth(7,11.72,t), melt=smooth(12.7,14.65,t);
      roots.forEach(({mesh,delay})=>{
        const rows=Math.floor(64*smooth(delay,delay+3.15,t));
        mesh.geometry.setDrawRange(0,rows*8*6);
        mesh.visible=rows>0;
      });
      buds.forEach(({flower,delay},i)=>{
        const rise=smooth(delay,delay+1.06,t), open=smooth(delay+.52,delay+2.43,t);
        const growth=(.001+.999*rise)*(1-.997*smooth(14.8+i*.09,16.95,t));
        flower.group.scale.setScalar(growth);
        flower.group.visible=rise>0 && growth>.005;
        // The gift wraps its petals around the light as it turns over.
        // It opens into a shallow cup just before the palm reaches it.
        const curl=i===0?.32*bump(7.3,11.9,t):0;
        flower.set(open-curl,open*(1-smooth(13,16,t))*.88,t,i===0?smooth(9.1,11.98,t):0);
      });
      const {group:stem,blossom}=buds[0].flower;
      const size=1-.785*smooth(7.6,11.9,t);
      // The lift is wide in the distance, but becomes a short roll
      // above the fingers. A constant metre-high arc exits the framing
      // near the player, just as the blossom should begin to settle.
      const place=s.camera.worldToLocal(stem.localToWorld(from.clone()).lerp(to,take));
      const lift=Math.sin(Math.PI*take)*1.14*Math.tanh(-.191*place.z/1.14);
      // Clear the fingertips before dropping onto the palm. Approaching
      // the hand on a straight line puts the calyx behind the knuckles.
      const hover=smooth(9.64,11.50,t)*(1-smooth(11.46,12.29,t));
      place.y+=lift+.142*hover;
      place.x+=.023*hover;
      place.x+=lift*.32*Math.sin(TAU*take);
      s.camera.localToWorld(place);
      // The stem stays rooted. Carry the calyx to the palm, not the
      // pollen at the opening of the bell. Its local -Y is the throat.
      const face=stem.getWorldQuaternion(new THREE.Quaternion()).invert()
        .multiply(s.camera.getWorldQuaternion(new THREE.Quaternion()))
        .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-2.1+.09*catchWeight,.14,.24)));
      blossom.rotation.set(blossom.rotation.x,0,0);
      blossom.quaternion.slerp(face,smooth(7.65,11.96,t));
      blossom.rotateY(.78*Math.sin(take*Math.PI)+.18*take);
      blossom.rotateZ(-.44*Math.sin(Math.PI*take));
      blossom.scale.set(size*(1+.24*melt)*(1-melt),size*(1-melt)**2,size*(1-melt));
      blossom.position.copy(stem.worldToLocal(place.clone()));
      blossom.visible=melt<1;
      const warmth=bump(12.35,15.68,t);
      honey.sprite.material.opacity=warmth*.69;
      honey.trail.opacity=warmth*.29;
      if(warmth>0) honey.place(to);
      s.stage.illuminate(0,place,luminance,smooth(2,5.8,t)*(1-smooth(13.3,16.6,t))*(1.68-.99*take),3.8-2.8*take);

    };
  },
};
const blooms = new WeakMap<Shot, ReturnType<typeof lastRoots> & { from: THREE.Vector3; honey: ReturnType<Shot['lumen']> }>();

/** A root finds the fold in the bank. The flowers follow the moving tip,
 * carried at the surface of the same wood even on a sloping battlefield. */
function lastRoots(s:Shot) {
  const buds:Array<{flower:ReturnType<typeof lanternFlower>;delay:number}>=[];
  const roots:Array<{mesh:THREE.Mesh;delay:number}>=[];
  function grow(delay:number,points:[number,number][],sprouts:[number,number][]) {
    const line=new THREE.CatmullRomCurve3(points.map(([x,z])=>s.at(x,z)));
    const place=(u:number)=>{
      const p=line.getPointAt(u);
      p.y=s.ground(p.x,p.z)+.026+.052*Math.sin(u*12+delay);
      return p;
    };
    const spine=new THREE.CatmullRomCurve3(Array.from({length:65},(_,i)=>place(i/64)));
    const shape=new THREE.TubeGeometry(spine,64,1,8,false);
    const pos=shape.getAttribute('position'), color=new THREE.Color(), paint:number[]=[];
    const edge=new THREE.Color('#b89958'), stem=new THREE.Color('#614635'), low=new THREE.Color('#342b29');
    for(let i=0;i<=64;i++){
      const u=i/64, p=spine.getPointAt(u), radius=.165*(1-u)**.83+.004;
      for(let j=0;j<=8;j++){
        const k=9*i+j, dir=new THREE.Vector3().fromBufferAttribute(pos,k).sub(p);
        const rib=.5+.5*Math.cos(j*Math.PI/2+u*6+delay);
        const v=p.clone().addScaledVector(dir,radius*(.92+.22*rib));
        pos.setXYZ(k,v.x,v.y,v.z);
        color.copy(low).lerp(stem,.58+.39*dir.y).lerp(edge,.42*rib* Math.max(0,dir.y));
        paint.push(color.r,color.g,color.b);
      }
    }
    shape.setAttribute('color',new THREE.Float32BufferAttribute(paint,3));
    shape.computeVertexNormals();
    const mesh=new THREE.Mesh(shape,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
    mesh.name='Grael · root runner';
    mesh.castShadow=mesh.receiveShadow=true;
    s.add(mesh);
    roots.push({mesh,delay});
    for(const [u,height] of sprouts){
      const flower=lanternFlower(height);
      flower.group.position.copy(place(u));
      flower.group.position.y=Math.max(flower.group.position.y,s.ground(flower.group.position.x,flower.group.position.z));
      if(buds.length)flower.group.rotation.y=u*13+delay*4;
      buds.push({flower,delay:delay+u*3.15});
      s.add(flower.group);
    }
  }
  grow(.44,[[-1.37,-7.95],[-1.02,-7.31],[-.39,-7.03],[.56,-7.18],[1.28,-6.69],[2.31,-6.39]],
    [[.26,.71],[.37,.34],[.71,.49],[.78,.27],[.85,.39]]);
  grow(.88,[[-3.63,-8.53],[-3.66,-7.6],[-4.10,-7.30],[-4.67,-7.51],[-5.29,-7.15]],
    [[.31,.36],[.52,.52],[.80,.29]]);
  grow(1.33,[[-.55,-7.15],[-.98,-6.54],[-1.89,-6.23],[-2.32,-5.63],[-2.06,-5.31]],
    [[.33,.29],[.66,.34],[.74,.22]]);
  return {buds,roots};
}

const stagFall: Script = {
  id: 'stag-fall', bodyYaw:.44, fallenAt:[0,-9], region: 'antlerhall', mood: 'deeps', duration: 14,
  camera: [
    { t: 0, p: G(4.1, 1.1, -3), l: G(0, 1.1, -9), fov: 57 },
    { t: 5, p: G(3.85, 1.5, -2.65), l: G(0, 3.18, -9), fov: 62 },
    { t: 9, p: G(3.2, 1.7, -2.55), l: G(0, 3.22, -9), fov: 61 },
    { t: 14, p: G(2.3, 1.9, -3), l: G(-3.5, 2.4, -14), fov: 58 },
  ],
  lines: [
    { at: 4.4, until: 8.6, speaker: 'The Hollow Stag', kind: 'whisper', text: 'Thank you. I’d forgotten what it was to stand without carrying the weight of those bones.' },
    { at: 8.9, until: 13.8, speaker: 'The Hollow Stag', kind: 'whisper', text: 'The path goes on past the ridge. When you need me, call. I can take it at a run now.' },
  ],
  build(s) {
    s.actor('body', HOLLOW_STAG, 0, -9, 0.44, 0, 0.6);
    s.actor('spirit', HOLLOW_STAG, 0, -9, 0.44, 0, 0.6);
  },
  tick(s, t) {
    s.act('body', 'dead', 0.64 + smooth(0, 4, t) * 0.31);
    const body = s.get('body');
    body.lift.rotation.z = 1.29;
    body.overrides.dissolve = smooth(5.5, 11, t);
    const spirit = s.get('spirit');
    spirit.overrides.dissolve = 1 - smooth(1.5, 5, t) * (1 - smooth(11.5, 14, t));
    spirit.u.uExposure.value = 1.32;
    spirit.u.uEyeColor.value.set('#ffffff');
    spirit.u.uMist.value = 0;
    spirit.overrides.flash = 0.46 + 0.045 * Math.sin(t * 3.4);
    spirit.u.uFlashColor.value.set('#88bce3');
    const stand=smooth(1.7,4.6,t), pause=bump(4.2,8.6,t);
    const fold=1-stand, roll=1-smooth(1.9,3.1,t), push=smooth(2.7,4.35,t);
    s.hover('spirit',0.05*bump(3.9,5.1,t));
    s.act('spirit', t > 10.2 ? 'strike' : 'idle', 0.5, 'charge');
    const bow = bump(4.5, 8.9, t);
    s.actors.get('spirit')!.input.extra = (a) => a.rig.pos('hips',-1.84*roll,-1.34*(1-push),0)
      .rot('hips',-.17*fold,.08*fold,1.26*roll)
      .rot('spine',-.19*bump(2.4,4.2,t),0,-.19*roll)
      .rot('neck',-.34*bump(1.8,3.8,t),-.16*roll)
      .rotPair('fthigh',-.79*fold,0,.14*roll).rotPair('fknee',1.18*fold)
      .rot('fthighR',-.27*bump(2.5,4.1,t)).rot('fkneeL',.33*bump(2.5,3.7,t))
      .rotPair('hthigh',-1.04*(1-push),0,.18*roll).rotPair('hknee',1.65*(1-push))
      .rotPair('hankle',-.64*(1-push))
      .rot('spine',.12*bow,-.13*pause).rot('neck',.29*bow,.21*pause).rot('head',.21*bow,-.12*pause)
      .rot('fthighL',-.29*bump(8.2,9.7,t)).rot('fkneeL',-.34*bump(8.45,9.9,t));
    if(t<9.2) s.look('spirit',s.camera.position);
    else s.look('spirit',s.at(-7,-19,2));
    s.travel('spirit', [0, -9], [-7, -19], 10.2, 14);
  },
};

const riverSouls = new WeakMap<Shot, ReturnType<typeof waterSerpent>>();

const fenwyrmFall: Script = {
  id: 'fenwyrm-fall', bodyYaw:.7, fallenAt:[0,-8], region: 'coils', mood: 'fen', duration: 15,
  camera: [
    { t: 0, p: G(5.8, 1.75, -3.8), l: G(0, 0.85, -8.1), fov: 62 },
    { t: 8, p: G(4.8, 1.55, -3.1), l: G(-2, 1.85, -9), fov: 57 },
    { t: 15, p: G(1.8, 1.4, -3), l: G(0, 1.1, -8), fov: 52 },
  ],
  lines: [
    { at: 2, until: 7, speaker: 'The Fenwyrm', kind: 'whisper', text: 'Wait. I can taste the salt again. Get out of the riverbed, little thing. I’ve got a long way to swim.' },
    { at: 9.5, until: 14.4, text: 'It throws itself against the current. You open your hand to let it pass, but the river has already found a new bed.', kind: 'caption' },
  ],
  build(s) {
    s.actor('fenwyrm', FENWYRM, 0, -8, 0.7, 0, 0.5);
    const serpent = waterSerpent(new THREE.Color('#65cee5'));
    s.root.add(serpent.group);
    riverSouls.set(s, serpent);
    stageHands(s);
    lumens.set(s, [s.lumen('#78e7ff', 0.44)]);
  },
  tick(s, t) {
    s.get('fenwyrm').overrides.dissolve = smooth(7,14,t);
    s.act('fenwyrm', 'dead', 0.44 + smooth(0, 7, t) * 0.55);
    s.act('hands', 'windup', smooth(9, 11.5, t));
    const leave = smooth(2, 8, t), bind = smooth(8, 12.5, t);
    const serpent = riverSouls.get(s)!;
    const size = 1 - bind * 0.97;
    const struggle=bump(7.65,10.65,t);
    s.actors.get('hands')!.input.extra=({rig})=>rig.rot('wristR',-.27*struggle,.41*struggle)
      .rot('elbowR',-.19*struggle).rot('wristL',.23*bind,-.21*bind);
    s.afterPose=()=>{
      const wrist=palm(s);
      const body=s.get('fenwyrm');
      const spine=['head','neck','chest','spine','hips','tail1','tail2','tail3','tail4','tail5']
        .map(name=>body.bones[name].getWorldPosition(new THREE.Vector3()));
      serpent.centres.forEach((joint, i) => {
        const u = i / (serpent.centres.length - 1);
        const phase = t * 2.3 - u * 5;
        joint.copy(s.at(-4 * leave + u * 3.6, -8 - 3 * leave + Math.sin(phase) * 0.68, 0.4 + 2.4 * leave + Math.cos(phase) * 0.32));
        const q=u*(spine.length-1), index=Math.floor(q);
        const origin=spine[index].clone().lerp(spine[Math.min(index+1,spine.length-1)],q-index);
        joint.lerp(origin,1-smooth(1.5+u*1.4,4.65+u*.8,t));
        // The head pulls for open water first. The snare tightens from the tail,
        // leaving a travelling bow through the spine before the head turns inward.
        joint.x-=struggle*(1-u)*1.65; joint.y+=struggle*Math.sin(u*6-t*4)*.57;
        joint.lerp(wrist, smooth(7.9 + (1-u)*1.25, 12 + (1-u)*0.55, t));
        joint.y += Math.sin(bind * Math.PI) * (1 - u) * 0.85;
      });
      serpent.draw(t, smooth(1.4, 3.8, t) * (1 - smooth(11.7, 12.8, t)), 0.56 * size);
      const stream = serpent.centres[0];
      const current = lumens.get(s)![0];
      current.place(stream);
      current.sprite.material.opacity = bump(3, 13.6, t);
      current.trail.opacity = current.sprite.material.opacity;
      s.stage.illuminate(0, stream, new THREE.Color('#62d7ff'), bump(5, 14, t) * 2, 6);
    };
  },
};

const hungerCamp=new WeakMap<Shot,ReturnType<typeof patchedShelter>>();
const emptyBowls: Script = {
  id: 'empty-bowls', region: 'edge', mood: 'edge', memory: true, duration: 13,
  camera: [{ t: 0, p: G(4.25, 1.2, -4.2), l: G(1.65, 0.68, -8), fov: 52 },
    { t: 7, p: G(3.25, 1.05, -4.8), l: G(1.25, 0.76, -8), fov: 48 },
    { t: 13, p: G(2.75, 1.2, -4.5), l: G(.75, 1.4, -8), fov: 52 }],
  lines: [
    { at: 1.4, until: 4.6, speaker: 'Bramble child', kind: 'whisper', text: 'If I sleep now, will it be breakfast when I wake up?' },
    { at: 5.4, until: 9.2, speaker: 'Gorrik', kind: 'whisper', text: 'Here. Scrape round the edge. I left you the thick bit.' },
    { at: 9.8, until: 12.8, kind: 'caption', text: 'He waits until they turn away to lick the spoon.' },
  ],
  build(s) {
    const camp=patchedShelter(-1.4,-11.7,-.33,(x,z)=>s.at(x,z).y,1);
    s.add(camp.group);hungerCamp.set(s,camp);
    s.actor('chief', GORRIK, .30, -8.4, 0.9).group.scale.setScalar(0.8);
    const clay = new THREE.MeshStandardMaterial({color: '#895a46', roughness: 1, side: THREE.DoubleSide});
    for (let i = 0; i < 3; i++) {
      const x = 1.20 + i * 0.87;
      s.actor('child' + i, BRAMBLE_GOBLIN, x, -8.1 - 0.28 * i, -0.34 - i * 0.23).group.scale.setScalar(0.65 + i * 0.04);
      const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0.02,0],[0.12,0.01],[0.26,0.14],[0.27,0.17],[0.24,0.16],[0.11,0.04],[0.02,0.03]].map(([r,y]) => new THREE.Vector2(r,y)), 28), clay);
      bowl.position.copy(s.at(x,-7.74 - 0.28 * i)); s.add(bowl);
    }
  },
  tick(s,t) {
    hungerCamp.get(s)?.update(t);
    s.act('chief','idle');
    const give = bump(4.2,9.1,t), taste = smooth(9.6,11.7,t);
    s.actors.get('chief')!.input.extra = ({rig}) => rig.rot('spine',0.41 + give * 0.26)
      .rot('head',0.32 - taste * 0.21,-0.24 * give).rot('shoulderR',-0.34 - give * 0.78 - taste * 0.58)
      .rot('elbowR',-0.45 + give * 0.32 - taste * 1.3);
    for(let i=0;i<3;i++){
      s.act('child'+i,'idle'); const lean = smooth(5.5+i,8+i,t);
      s.actors.get('child'+i)!.input.extra=({rig})=>rig.rot('spine',0.31+lean*0.55)
        .rot('head',-0.23+lean*0.43,0.11*Math.sin(t+i)).rotPair('shoulder',-0.35-lean*0.65).rotPair('elbow',-0.72+lean*0.28);
    }
  },
};

const gorrikFall: Script = {
  id: 'gorrik-fall', bodyYaw:.7, fallenAt:[0,-8], region: 'edge', mood: 'edge', duration: 12,
  camera: [
    { t: 0, p: G(2.3, 1.6, -3.9), l: G(0, 1.5, -8), fov: 53 },
    { t: 12, p: G(1.4, 1.15, -4.8), l: G(0, 0.8, -8), fov: 50 },
  ],
  lines: [
    { at: 1.8, until: 6.9, speaker: 'Gorrik', kind: 'whisper', text: 'Tell the little ones there’s flour under the stall with the blue cloth. I hid it there. I was saving it till tomorrow.' },
    { at: 7.9, until: 11.8, text: 'His hand drops. The ground takes the weight of it, then sends it up through the soles of your feet.', kind: 'caption' },
  ],
  build(s) {
    const gorrik=s.actor('gorrik', GORRIK, 0, -8, 0.7, 0, 0.5);
    if(!s.stage.fall && gorrik.club){
      gorrik.club.release(s.root,(x,z)=>s.ground(x,z));
      while(gorrik.club.falling)gorrik.club.update(1/120,true);
    }
    stageHands(s);
    lumens.set(s, Array.from({ length: 9 }, () => s.lumen('#efaa5e', 0.16)));
  },
  tick(s, t) {
    s.get('gorrik').overrides.dissolve = smooth(9,12,t);
    s.act('gorrik', 'dead', .39+.11*smooth(0,1.9,t)+.44*smooth(6.3,8.65,t));
    const speaking=bump(1.85,6.75,t);
    s.actors.get('gorrik')!.input.extra=({rig})=>rig.rot('head',-.17*speaking,.14*speaking)
      .rot('jaw',(.12+.085*Math.sin(t*10.5))*speaking)
      .rot('wristR',-.22*speaking,.29*speaking);
    s.act('hands', 'strike', smooth(6, 9, t));
    s.afterPose=()=>{
      for (const [i, light] of lumens.get(s)!.entries()) {
        const a = i * TAU / 9, n = smooth(2, 6, t) * 3;
        const spot = s.at(Math.cos(a) * n, -7.3 + Math.sin(a) * n, 0.05);
        light.place(spot.lerp(palm(s), smooth(6 + i * 0.1, 9.5 + i * 0.1, t)));
        light.sprite.material.opacity = bump(2, 10.3, t);
        light.trail.opacity = light.sprite.material.opacity;
      }
    };
  },
};

const lumens = new WeakMap<Shot, Array<ReturnType<Shot['lumen']>>>();

// Leave the underlying drawing in the rig. Only turn the final, evaluated
// head and hand enough to put their axes on the same distant point.
function followStar(bone:THREE.Bone,axis:THREE.Vector3,star:THREE.Vector3,weight:number) {
  if(weight<=0)return;
  const parent=bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  const current=axis.normalize().applyQuaternion(bone.quaternion);
  const aim=star.clone().applyQuaternion(parent.invert());
  const turn=new THREE.Quaternion().setFromUnitVectors(current,aim);
  bone.quaternion.premultiply(new THREE.Quaternion().slerp(turn,weight));
}

const heraldMemory: Script = {
  id: 'herald-memory', region: 'bellfields', mood: 'throne', memory: true, duration: 17,
  camera: [
    { t: 0, p: G(-6.8, 2.04, .22), l: G(-6.4, 2.17, -6.4), fov: 51 },
    // Cut past the swinging lamp before it crosses his cap. Come in
    // behind the second toll so that the alder is the next thing he sees.
    { t: 4.14, p: G(.6, 1.62, -3.02), l: G(-2.04, 2.17, -7.70), fov: 51 },
    { t: 4.15, p: G(-4.63, 1.69, -4.94), l: G(-2.58, 2.32, -7.74), fov: 50, ease:'cut' },
    { t: 5.65, p: G(-.76, 1.71, -2.95), l: G(-1.08, 2.35, -8.15), fov: 49 },
    { t: 7.22, p: G(1.56, 3.66, -2.4), l:G(-.80,7.85,-9.03), fov:49 },
    { t: 8.3, p: G(1.29,5.1,-3.20), l:G(-.55,7.98,-10), fov:46 },
    { t: 9.1, p:G(-2.65,8.08,-11.01), l:G(-.66,8.23,-10.32), fov:46, ease:'cut' },
    { t: 11.85, p:G(-2.47,7.85,-10.99), l:G(-.66,8.32,-10.32), fov:46 },
    { t: 12, p:G(-.43,7.21,-7.78), l:G(-2.26,10.29,-15), fov:54, ease:'cut' },
    { t: 17, p:G(-.64,7.44,-7.33), l:G(-2.36,11.35,-16.4), fov:54 },
  ],
  sounds: [{ at: 2.5, kind: 'bell' }, { at: 5.4, kind: 'bell' }],
  lines: [
    { at: 5.66, until: 9.02, speaker: 'The Pale Herald', text: 'My sister called those stars the Crooked Road.' },
    { at: 9.18, until: 13.33, speaker: 'The Pale Herald', text: 'She’d trace it with one finger. All the way home.' },
    { at: 13.52, until: 16.95, speaker: 'The Pale Herald', text: 'I’m so tired. I still can’t find the turning.' },
  ],
  build(s) {
    s.actor('herald', PALE_HERALD, -8, -6.4, 1.84, 0, 0.5).group.scale.setScalar(0.75);
  },
  tick(s, t) {
    const actor=s.actors.get('herald')!;
    actor.input.continuous=true;
    // Roll the ash shaft in his palm as he turns toward the tree. Keep
    // the wrist bearing its weight and the bell clear of his cap.
    actor.figure.bellStaff!.staff.rotation.y=-(1.42-.63*smooth(4.18,5.44,t))*smooth(3.7,4.17,t)*(1-smooth(5.65,7.82,t));
    s.act('herald','idle');
    if(t<5.65) {
      s.travel('herald',[-8,-6.4],[-1.65,-8.15],0,5.65);
      s.look('herald',s.at(.6,-11.3,1.94+5.8*smooth(4.4,5.7,t)));
      // Gather the weight of the crook before checking it with the wrist.
      const beat=t-(t<3.88?2.5:5.4);
      s.afterPose=()=>actor.figure.bellStaff!.toll(beat);
      const lift=smooth(-1.12,-.35,beat)*(1-smooth(-.35,.07,beat));
      const check=smooth(-.31,-.08,beat)*(1-smooth(-.08,.24,beat));
      actor.input.extra=({rig})=>rig.rot('shoulderR',-.59*lift+.13*check)
        .rot('elbowR',-.38*lift).rot('staff',.64+1.18*lift-.08*check,0,-.16*lift)
        .rot('bell',1.05*lift-2.47*check).rot('wristR',.19*lift)
        .rot('spine',-.09*lift+.12*check).rot('head',.08*check);
    }
    else {
      const u=smooth(5.65,8.15,t), bend=Math.sin(Math.PI*u);
      // Clear the near side on the ascent, fold the skirt over his knees,
      // then settle back onto the fork from above.
      const load=smooth(6.55,7.73,t), settle=smooth(7.3,8.15,t);
      const rise=heraldSeatHeight(.75)*u+2.32*bend;
      const at=s.at(-1.65+u-.18*bend,-8.15-1.85*u+.30*bend-.10*settle,rise);
      actor.figure.group.position.copy(at);
      actor.input.velocity.set(0,0,0);
      s.face('herald',1.84+1.217*u);
      // His eyes find each turn just before his finger. He hesitates at the
      // double star, as though the road should go farther than it does.
      const road=(time:number)=>heraldStar(1+2*smooth(10.2,11.43,time)
        +1.46*smooth(11.7,12.57,time)+1.54*smooth(12.93,13.70,time));
      const gaze=road(t+.28),point=road(t);
      const lower=smooth(14.14,16.20,t);
      const trace=smooth(8.58,10.22,t)*(1-smooth(13.88,15.58,t));
      const fingers=smooth(9.27,10.12,t)*(1-smooth(13.82,14.78,t));
      s.look('herald',at.clone().addScaledVector(gaze,100));
      actor.input.extra=a=>{
        sitOnAlder(a,load,.32*bump(10.8,13.5,t)+.84*lower);
        a.rig.rot('spine',-.19*bend).rot('shoulderL',-.42*bend,0,.64*bend)
          .rot('head',-.22*bend+.52*lower).rot('neck',.21*lower).rot('tail2',.34*bend)
          .rot('staff',.64*(1-load)+.28*load,0,.61*load);
        const seek=(-point.x-.34)*trace;
        a.rig.rot('shoulderL',(-1.67-.17*smooth(11.57,13.64,t))*trace,.36*trace+seek,.38*trace)
          .rot('elbowL',-.30*trace-.32*bump(8.73,10.32,t))
          .rot('wristL',-.43*trace,.09*trace).rot('handL',.11*trace)
          .rot('thumbL',-.54*fingers,0,.15*fingers);
        for(let i=1;i<4;i++){
          const curl=smooth(9.60-.13*i,10.18-.13*i,t)*(1-smooth(14.14+.11*i,15.06+.11*i,t));
          a.rig.rot('digit'+i+'L',-(.93+.06*i)*curl).rot('tip'+i+'L',-1.13*curl);
        }
      };
      s.afterPose=()=>{
        const bones=actor.figure.bones;
        if(t<6.28)actor.figure.bellStaff!.toll(t-5.4);
        followStar(bones.head,new THREE.Vector3(0,0,1),gaze,load*(1-lower));
        const tip=bones.tip0L.localToWorld(new THREE.Vector3(-.003,-.071,.024));
        const axis=bones.digit0L.worldToLocal(tip);
        axis.applyQuaternion(bones.digit0L.quaternion);
        followStar(bones.handL,axis,point,fingers);
      };
    }
  },
};

const heraldFall: Script = {
  id: 'herald-fall', bodyYaw:-.04,bodyScale:.77, fallenAt:[.24,-9.25], region: 'bellrest', mood: 'throne', duration: 15,
  camera: [
    { t:0, p:G(-3.15,1.62,-4.12), l:G(-.26,1.14,-7.2), fov:53 },
    { t:4.9, p:G(-1.98,1.06,-4.67), l:G(-.26,.59,-6.65), fov:42 },
    { t:7.8, p:G(-1.54,1.04,-4.72), l:G(-.32,.49,-6.50), fov:38 },
    { t:8.10, p:G(-1.54,1.04,-4.72), l:G(-.32,.408,-6.50), fov:38 },
    // Follow the last inch of taut cord. See the tongue strike once
    // inside the bell, then come back to his hand before it opens.
    { t:8.11, p:G(-.71,1.53,-5.06), l:G(-.50,2.19,-6), fov:34, ease:'cut' },
    { t:8.87, p:G(-.67,1.56,-5.00), l:G(-.50,2.18,-6), fov:34 },
    { t:8.88, p:G(-1.69,1.12,-4.62), l:G(-.28,.598,-6.69), fov:43, ease:'cut' },
    { t:9.82, p:G(-1.73,1.15,-4.57), l:G(-.25,.56,-6.71), fov:44 },
    { t:12.64, p:G(-1.86,1.57,-4.08), l:G(1.42,.64,-6.72), fov:50 },
    { t:15, p:G(-1.94,1.68,-4.03), l:G(1.48,.79,-6.85), fov:51 },
  ],
  sounds: [{ at: 4.21, kind: 'cord' }, { at: 8.08, kind: 'cord' }, { at: 8.25, kind: 'bell' }, {at:11.19,kind:'overtone'}],
  lines: [
    { at: 12.1, until: 14.94, text: 'The Crooked Road. All the way home.', kind: 'caption' },
  ],
  build(s) {
    s.actor('herald', PALE_HERALD, 0.24, -9.25, -0.04, 0, 0.6).group.scale.setScalar(0.77);
    const figure=s.get('herald');
    if(s.stage.fall)figure.group.position.copy(s.stage.fall.hit);
    heraldBell.set(s,takeCrook(s,figure));
    stageHands(s);
    figure.u.uEdge.value.set('#596270');
    resonance.set(s,lastOvertone(s));
  },
  tick(s, t) {
    const firstReach=bump(1.05,2.85,t), secondReach=bump(3.25,5.25,t);
    const miss=firstReach+.83*secondReach;
    const brush=smooth(3.93,4.21,t)*(1-smooth(4.24,4.58,t));
    const slipTime=Math.max(0,t-4.21);
    const swing=.16*Math.sin(slipTime*8.6)*Math.exp(-slipTime*1.85);
    const notice=smooth(.15,.85,t)*(1-smooth(1.55,2.7,t));
    const rise = 0.22 * miss + 0.62 * smooth(5.5, 7.7, t) * (1 - smooth(8.8, 10.45, t));
    const grab = smooth(5.2, 8.1, t) * (1 - smooth(8.8, 10, t));
    const figure = s.get('herald');
    // His pelvis and train lie on the ground for the whole reach. The spine
    // unfurls from there, while the supporting arm bears his weight.
    const groundAtTrain=s.ground(.24,-9.25), groundAtHead=s.ground(.12,-6.25);
    figure.lift.rotation.x=1.46-Math.atan2(groundAtHead-groundAtTrain,3);
    const creep=smooth(2.55,3.3,t)*.08+smooth(4.5,6.6,t)*.16;
    const hit=s.stage.fall?.hit;
    const step=smooth(.045,.53,s.entrance);
    figure.group.position.x=THREE.MathUtils.lerp(hit?.x??.24,.24,step);
    if(hit)figure.group.position.y=groundAtTrain;
    figure.group.position.z=THREE.MathUtils.lerp(hit?.z??-9.25,-9.25,step)+creep;
    s.act('herald', 'idle');
    s.look('herald',s.at(-.50,-6,.56));
    s.actors.get('herald')!.input.extra = (a) => {
      for(let i=0;i<4;i++){
        const close=smooth(7.35+i*.065,7.93+i*.035,t)*(1-smooth(8.65,9.25+i*.09,t));
        const snag=brush*(1-i*.21);
        const opening=smooth(.655+.021*i,.79+.026*i,s.entrance);
        a.rig.rot('digit'+i+'R',.62*opening-close*1.23-.39*snag).rot('tip'+i+'R',.34*opening-close*.86-.48*snag)
          .rot('digit'+i+'L',.18+.12*rise);
      }
      const lean=((hit?.x??.24)-.24)*Math.sin(step*Math.PI);
      a.rig.rot('hips',0,0,-.21*lean).rot('spine',0,0,.13*lean)
        .rot('tail1',0,0,-.16*lean).rot('tail2',0,0,-.1*lean);
      a.rig.rot('thumbR',-.44*grab-.18*brush,.46*grab+.16*brush)
      .rot('hips',-.18*rise,0,.06*miss).rot('tail1',.20*rise).rot('tail2',.10*rise+.12*bump(9.2,10.7,t))
      .rot('spine', -.85*rise-.26*miss,-.30*grab,.25*rise)
      .rot('chest',-.58*rise-.17*miss,-.19*grab,-.17*miss)
      .rot('neck',-.39*rise-.26*notice,.31*grab+.12*notice)
      .rot('shoulderL', -0.55 - 0.31 * rise).rot('elbowL', -1.13 + 0.74 * rise)
      .rot('shoulderR', -1.27 * grab - 0.98 * miss, 0.31 * grab, -0.48 * (grab + miss))
      .rot('elbowR', -0.83 + 0.78 * (grab + miss)).rot('wristR', -0.22 * miss, 0, 0.36 * grab)
      .rot('head', -.54*rise-.33*miss-.32*notice, -.26*(grab+miss)-.21*notice,.09*notice)
      .rot('eyes',-.09*notice,-.15*(notice+brush));
    };
    figure.overrides.dissolve = smooth(9.1, 14.4, t);
    const ring = Math.max(0, t - 8.25);
    const {gear,planted,stand,stagger}=heraldBell.get(s)!;
    const {staff,mount,knot,tongue}=gear;
    // A carried staff and a preview staff differ in size. Move the
    // insert up with the ferrule on a slope, keeping the same lens.
    if(s.stage.fall && t>=8.11 && t<8.88){
      const scale=staff.scale.y-1;
      s.camera.position.y+=planted.y-terrainHeight(-1.14,-6)+2.20*scale;
      s.camera.position.x+=.65*scale;
      s.camera.updateMatrixWorld(true);
    }
    const entering=s.entrance<1 && !!s.stage.fall;
    if(!entering){
      stand();
      mount.rotation.set(0,0,ring > 0 ? Math.sin(ring * 12) * Math.exp(-ring * 2) * 0.32 : 0);
      // Take up the slack, meet the inner lip on the note, then bounce
      // away. The rebound runs out before it can strike the far side.
      tongue.rotation.z=BELL_CONTACT*(ring>0?Math.cos(ring*14)*Math.exp(-ring*2.7):smooth(7.97,8.25,t));
    }
    const end = new THREE.Vector3(-.06+swing,-1.87,.12);
    const pull=smooth(7.9,8.24,t)*(1-smooth(8.4,9.05,t));
    end.x+=.11*pull;end.y-=.28*pull;end.z-=.19*pull;
    s.afterPose=()=>{
      const handle=mount.localToWorld(end.clone());
      const effort=Math.max(grab,miss);
      const rest=s.at(-.36,-6.62+creep,.095);
      const reach=rest.lerp(handle,effort);
      reach.x+=.12*miss;reach.y-=.14*miss;reach.z-=.12*miss;
      reach.lerp(handle,brush);
      const buckle=smooth(8.88,9.80,t);
      plantHand(figure,'L',s.at(.57,-6.85,.085),s.at(.99+.37*buckle,-7.15,.30+.44*rise-.27*buckle),1);
      plantHand(figure,'R',reach,s.at(-.91,-7.03,.24+.32*effort),1,new THREE.Vector3(0,-.07,.02));
      if(entering){
        s.afterEntrance=()=>stagger(s.entrance);
      }else{
        knot.rotation.z=.25+.31*pull;
        gear.cord(end,1-.8*grab,swing);
      }
      resonance.get(s)!.shine(t);
      if(t>=10.5)s.cue('settled-robe',()=>{
        const veil=heraldAsh(figure);
        s.root.add(veil.ash);
        lastAsh.set(s,veil);
      });
      const veil=lastAsh.get(s);
      if(veil){
        veil.time.value=t;
        veil.ash.visible=t>=10.5 && t<14.95;
      }
    };
    resonance.get(s)!.receive(t);
  },
};
const heraldBell = new WeakMap<Shot, ReturnType<typeof takeCrook>>();
const lastAsh = new WeakMap<Shot, ReturnType<typeof heraldAsh>>();
const resonance = new WeakMap<Shot, ReturnType<typeof lastOvertone>>();

const storms=new WeakMap<Shot,ReturnType<typeof coldRain>>();
const widowMemory: Script = {
  id: 'widow-memory', region: 'loom', mood: 'deeps', memory: true, duration: 12,
  camera: [
    { t:0, p:G(-2.63,1.23,-2.19), l:G(.38,1.88,-7.98), fov:51 },
    { t:3.58, p:G(-1.72,1.09,-3.42), l:G(.15,1.42,-7.89), fov:47 },
    { t:3.59, p:G(-1.63,1.57,-5.45), l:G(.05,1.00,-7.47), fov:38, ease:'cut' },
    { t:7.29, p:G(-1.31,1.36,-5.76), l:G(.04,.98,-7.52), fov:34 },
    { t:7.30, p:G(-1.96,.67,-4.53), l:G(.22,1.39,-7.88), fov:51, ease:'cut' },
    { t:12, p:G(-2.43,.66,-4.26), l:G(.20,1.245,-7.96), fov:46 },
  ],
  sounds:[
    {at:.04,kind:'rain-on-leaves'}, {at:1.23,kind:'shell-tap'},
    {at:2.62,kind:'rain-on-leaves'}, {at:4.22,kind:'shell-tap'},
    {at:4.91,kind:'rain-on-leaves'}, {at:6.04,kind:'shell-falter'},
    {at:8.42,kind:'rain-on-leaves'},
  ],
  lines:[{at:.82,until:3.56,text:'In a storm, she counted by touch.',kind:'caption'}],
  build(s){
    s.actor('widow', WIDOW, 1.61,-8.84,-.62,0,.5);
    const egg=s.actor('egg', EGG,0,-7.35,0,0,.4);
    egg.u.uFlashColor.value.set('#ffaf59');
    egg.u.uEdge.value.set('#6f6676');
    s.actors.get('widow')!.input.continuous=true;
    s.actors.get('egg')!.input.continuous=true;
    s.add(nurseryBed([[0,-7.35]],(x,z)=>s.ground(x,z)));
    storms.set(s,coldRain(s));
  },
  tick(s,t){
    const mother=s.get('widow'),egg=s.get('egg');
    const reach=smooth(1.86,3.56,t),cover=smooth(.88,3.27,t);
    const gust=bump(4.88,5.82,t),listen=smooth(6.32,7.57,t), loss=smooth(7.43,9.55,t);
    const drawIn=smooth(8.41,9.48,t), bow=smooth(9.02,10.76,t);
    const beat=(at:number)=>smooth(at-.074,at+.04,t)*(1-smooth(at+.04,at+.42,t));
    const tap=beat(1.23)+beat(4.22)+.43*beat(6.04);
    const warmth=(.51+.067*Math.cos(t*5.8)+.38*tap)*(1-smooth(5.51,7.36,t));
    storms.get(s)!(t,cover,warmth);
    s.act('widow','idle');
    s.travel('widow',[1.61,-8.84],[.78,-8.42],.67,2.87,false);
    s.look('widow',s.at(0,-7.35,.78-.44*loss));
    s.face('widow',-.62-.14*cover);
    s.actors.get('widow')!.input.extra=({rig})=>{
      const startle=bump(1.24,1.92,t), denial=bump(8.6,10.18,t);
      rig.pos('hips',-.14*cover,-1.09*cover-.07*listen-.06*denial-.076*bow,.10*cover)
        .rot('hips',-.06*cover,.07*cover,-.11*cover)
        .rot('spine',.34*cover+.09*listen+.25*bow,-.08*cover,.11*gust-.13*bow)
        .rot('chest',.24*cover+.12*gust-.085*tap+.20*bow-.13*denial)
        .rot('head',.23*cover-.31*startle-.17*tap+.08*bow-.27*denial,.16*startle-.1*cover,.28*listen-.39*loss)
        .rot('wristL',-.18*reach+.42*drawIn,0,-.27*reach)
        .rot('wristR',-.15*reach+.28*bow,0,.22*cover);
      for(let i=0;i<3;i++){
        rig.rot('claw'+i+'L',(.19+(i-1)*.254)*reach+.13*tap+.59*smooth(8.4+.11*i,9.43+.13*i,t));
        rig.rot('claw'+i+'R',(.22+(i-1)*.212)*cover+.71*smooth(9+.11*i,10.27+.13*i,t));
      }
    };
    const cold=smooth(7.56,9.34,t);
    egg.overrides.dissolve=cold;
    egg.overrides.flash=warmth*.37;
    egg.u.uExposure.value=.24+.67*(1-smooth(5.84,7.88,t))+.35*tap;
    s.actors.get('egg')!.input.extra=({rig})=>rig.rot('shell',0,0,.085*tap*Math.sin(16*t));
    s.stage.illuminate?.(0,s.at(-.14,-7.08,.82),new THREE.Color('#ffbd66'),1.84*warmth,2.35);
    s.afterPose=()=>{
      mother.seatContact((x,z)=>s.ground(x,z));
      // Spread the forelegs to either side of the leaf cup. The rear
      // pairs take the weight in alternation as she closes over it.
      for(const side of ['L','R']){
        const sign=side==='L'?1:-1;
        for(let k=1;k<=4;k++){
          const id=k+side, fan=2.5-k, phase=(k+(sign>0?0:1))%2;
          const u=smooth(.63+.69*phase+.11*k,1.51+.77*phase+.1*k,t);
          const dx=sign*(2.74+Math.abs(fan)*.26),dz=fan*1.31-.41;
          const x=.78+.74*dx-.67*dz+.84*(1-u);
          const z=-8.42+.67*dx+.74*dz-.42*(1-u);
          const toe=s.at(x,z,.005+.27*Math.sin(Math.PI*u));
          const pole=s.at(x*.68+.41,z*.64-3.15,3.1);
          placeLimb(mother.bones['leg'+id],mother.bones['knee'+id],mother.bones['foot'+id],
            toe,pole,1,new THREE.Vector3(sign*.06,-.05,.08));
        }
      }
      // The middle claw, including its own curl, is the part that feels
      // the tap. Bring the other hand around the cold side a beat later.
      for(const side of ['L','R'] as const){
        const left=side==='L', sign=left?1:-1;
        const touch=egg.bones.shell.localToWorld(new THREE.Vector3(left?.148:-.234,.95,left?.179:.061));
        if(left)touch.y+=.13*gust+.08*bump(7.4,8.14,t);
        touch.lerp(s.at(.12*sign,-7.45+.12*sign,.73-.29*bow),left?drawIn:smooth(8.75,10.08,t));
        const claw=mother.bones['claw1'+side], palm=mother.bones['hand'+side];
        const grip=palm.worldToLocal(claw.localToWorld(new THREE.Vector3(.02*sign,-.245,.10)));
        plantHand(mother,side,touch,s.at(1.32*sign,left?-7.12:-7.98,1.39),
          left?reach:smooth(3.16,5.66,t),grip);
      }
    };
  },
};

const shadeScale = new THREE.Vector3().setFromMatrixScale(firstShadeFrame).x;
const shadeYaw = Math.atan2(firstShadeFrame.elements[8],firstShadeFrame.elements[10]);
const shadeCamera = (x:number,y:number,z:number):V3 => firstShadePoint(x,y,z).toArray();
function shadeOffset(x:number,y:number,z:number):THREE.Vector3 {
  const offset=new THREE.Vector3(x,y,z);
  return offset.transformDirection(firstShadeFrame).multiplyScalar(Math.hypot(x,y,z)*shadeScale);
}
const firstShade = new WeakMap<Shot,{
  saddle: THREE.Vector3; missing: THREE.Vector3; fork: THREE.Vector3; feet: THREE.Vector3[];
}>();

const graelMemory: Script = {
  id: 'grael-memory', region: 'firstshade', mood: 'fen', memory: true, duration: 14,
  camera: [
    { t: 0, p: shadeCamera(-7.5,3.3,1.6), l: shadeCamera(-.42,3.42,-9.96), fov: 50 },
    { t: 4.65, p: shadeCamera(-6.15,3.18,-.15), l: shadeCamera(.45,3.04,-9.85), fov: 47 },
    { t: 8.9, p: shadeCamera(-4.7,3.24,-2.64), l: shadeCamera(.34,2.66,-9.96), fov: 44 },
    { t: 14, p: shadeCamera(-4.5,3.12,-2.68), l: shadeCamera(.29,2.46,-9.99), fov: 44 },
  ],
  lines: [
    { at: 1.8, until: 5.8, text: 'This was the first one he planted for shade.', kind: 'caption' },
    { at: 9.7, until: 13.3, text: 'For a long time he still came to sit here.', kind: 'caption' },
  ],
  sounds: [{ at: 7.45, kind: 'bone-creak' }],
  build(s) {
    const seat=firstShadePoint(2.27,0,-8.65);
    const figure=s.actor('grael',GRAEL,seat.x,seat.z,shadeYaw-1.20,0,.5);
    figure.group.scale.setScalar(shadeScale);
    s.actors.get('grael')!.input.continuous=true;
    const saddle=s.landmark('Stone saddle')??firstShadePoint(-.10,1.04,-10.46);
    const feet=['L','R'].map(side=>{
      const foot=figure.bones['ankle'+side].getWorldPosition(new THREE.Vector3());
      foot.y=s.ground(foot.x,foot.z)+.26*shadeScale;
      return foot;
    });
    firstShade.set(s,{saddle,missing:s.landmark('Missing bough')??saddle.clone().add(shadeOffset(0,.72,0)),
      fork:s.landmark('Lost limb contact')??firstShadePoint(-.61,1.62,-11.08),feet});
  },
  tick(s, t) {
    const {saddle,missing,fork,feet}=firstShade.get(s)!;
    const kneel=smooth(.8,4.65,t), feel=smooth(2.4,5.74,t), lower=smooth(7.24,8.85,t);
    const reach=missing.clone().lerp(saddle,lower);
    reach.add(shadeOffset(.20*bump(5.6,7.7,t)-.06*smooth(9,10.5,t),0,.06));
    const settle=smooth(8.75,10.05,t);
    const figure=s.get('grael');
    s.act('grael', 'idle');
    s.look('grael',fork.clone().lerp(reach,smooth(1.4,3.2,t)));
    s.actors.get('grael')!.input.extra=({rig})=>{
      rig.pos('hips',.23*kneel,-.76*kneel,-.23*kneel)
        .rot('hips',-.10*kneel,.13*kneel,.075*kneel)
        .rot('spine',.24*kneel+.08*settle,-.19*feel,.10*feel)
        .rot('chest',.13*kneel+.11*settle,-.10*feel,.08*settle)
        .rot('neck',.12*feel+.13*settle,-.10*feel).rot('head',.10*feel+.17*settle,-.16*feel,.07*settle)
        .rot('wristR',-.69*feel-.27*lower,0,-.11*feel).rot('wristL',-.25*kneel)
        .rot('beard',-.23*kneel-.20*settle);
      for(let i=0;i<4;i++){
        const cup=smooth(4.9+i*.15,5.95+i*.14,t)*(1-smooth(7.66+i*.10,8.91+i*.12,t));
        rig.rot('digit'+i+'R',.68*cup-.12*settle,0,(i-1.3)*.06*feel)
          .rot('digit'+i+'TipR',.72*cup-.26*settle)
          .rot('digit'+i+'L',-.15*kneel);
      }
    };
    s.afterPose=()=>{
      // His heels stay on their marks while the hips lower. The left knuckles
      // already bear his weight before the right fingertips feel for the bough.
      for (const [i,side] of (['L','R'] as const).entries()){
        const thigh=figure.bones['thigh'+side], knee=figure.bones['knee'+side];
        placeLimb(thigh,knee,figure.bones['ankle'+side],feet[i],
          feet[i].clone().add(shadeOffset(-.96,.65,i?-.32:.18)),kneel,new THREE.Vector3());
      }
      plantHand(figure,'L',firstShadePoint(1.69,.06,-6.70),firstShadePoint(2.65,1.91,-6.42),kneel,new THREE.Vector3(0,-.59,.25));
      plantHand(figure,'R',reach,firstShadePoint(.10,2.32,-8.87),feel,new THREE.Vector3(0,-.57,.21));
    };
  },
};

const keepersMemory: Script = {
  id: 'keepers-memory', region: 'edge', mood: 'edge', memory: true, duration: 15,
  camera: [{ t: 0, p: G(3.7, 2.1, 2), l: G(-1.5, 2.6, -9), fov: 55 }, { t: 7, p: G(2.1, 1.8, 0), l: G(0, 3.1, -9), fov: 53 }, { t: 15, p: G(1.4, 1.3, -2), l: G(0, 3.55, -8), fov: 49 }],
  lines: [
    { at: 1, until: 5.5, text: 'On his first night the flower gatherers walked him home. By winter he could find the crossing with his eyes shut.', kind: 'caption' },
    { at: 9.9, until: 14.8, speaker: 'The Wanderer', text: 'Wait. Give me the flowers. I know where the path floods. If I carry them, you’ll have both hands free.' },
  ],
  sounds: [{ at: 6.1, kind: 'laughter' }, { at: 8.2, kind: 'laughter' }],
  build(s) {
    s.actor('warden', WARDEN, -3.5, -9, 1.1, 0, 0.4).group.scale.setScalar(0.53);
    const figures = Array.from({ length: 6 }, (_, i) => {
      const shadow = new THREE.Group();
      const cloth = new THREE.MeshStandardMaterial({ color: '#171c20', roughness: 1 });
      const solid = (parent: THREE.Object3D, size: number[], centre: number[]) => {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), cloth);
        mesh.scale.set(size[0], size[1], size[2]); mesh.position.set(centre[0], centre[1], centre[2]);
        parent.add(mesh);
      };
      solid(shadow, [0.23, 0.37, 0.155], [0, 1.15, 0]);
      solid(shadow, [0.19, 0.2, 0.14], [0, 0.88, 0]);
      solid(shadow, [0.13, 0.176, 0.14], [0, 1.63, 0.03]);
      solid(shadow, [0.047, 0.045, 0.064], [0, 1.62, 0.15]);
      const limb = (x: number, y: number, length: number, radius: number) => {
        const upper = new THREE.Group(), lower = new THREE.Group();
        upper.position.set(x, y, 0); lower.position.y = -length;
        solid(upper, [radius, length * 0.57, radius], [0, -length/2, 0]);
        solid(lower, [radius * 0.8, length * 0.57, radius * 0.8], [0, -length/2, 0]);
        upper.add(lower); shadow.add(upper); return { upper, lower };
      };
      const legs = [-1, 1].map(sign => limb(sign * 0.125, 0.85, 0.41, 0.083));
      const arms = [-1, 1].map(sign => limb(sign * 0.205, 1.38, 0.29, 0.058));
      legs.forEach(({ lower }) => solid(lower, [0.072, 0.058, 0.126], [0,-0.4,0.066]));
      const flower = lanternFlower(0.33);
      arms[1].lower.add(flower.group); flower.group.position.y = -0.29;
      shadow.scale.setScalar(0.91 + i % 3 * 0.095); s.add(shadow);
      return { shadow, flower, legs, arms, start: 5.2 + i * 0.53 };
    });
    runners.set(s, figures);
  },
  tick(s, t) {
    s.act('warden', 'idle');
    s.travel('warden', [-3.5, -9], [0, -8], 0, 5.6);
    const surprise = bump(6, 8.4, t), promise = smooth(9, 12, t);
    s.look('warden', s.at(6, -14, 1.3));
    s.actors.get('warden')!.input.extra = (a) => a.rig.rot('spine', -0.21 * surprise, 0.33 * surprise, 0.16 * Math.sin(t * 2) * a.move)
      .rot('head', -0.26 * surprise - 0.13 * promise, 0.42 * surprise)
      .rot('shoulderL', -0.74 * surprise - 0.65 * promise).rot('shoulderR', -0.48 * surprise - 0.5 * promise)
      .rotPair('elbow', -0.36 * promise);
    for (const [i, { shadow, flower, legs, arms, start }] of runners.get(s)!.entries()) {
      const phase = (t - start) / 2.9;
      shadow.visible = phase > 0 && phase < 1;
      if (!shadow.visible) continue;
      const z = -13.3 - 0.72 * i;
      shadow.position.copy(s.at(-13 + phase * 26, z, Math.abs(Math.sin(t * 14 + i)) * 0.16));
      shadow.rotation.set(0, Math.PI / 2, 0.1);
      legs.forEach(({ upper, lower }, side) => {
        const step = t * 11.5 + i + side * Math.PI;
        upper.rotation.x = Math.sin(step) * 0.91 - 0.12;
        lower.rotation.x = 0.14 + 1.2 * Math.max(0, Math.cos(step));
        arms[side].upper.rotation.x = -Math.sin(step) * 0.7;
        arms[side].lower.rotation.x = -1.05 - 0.18 * Math.cos(step);
      });
      flower.set(0.9, 0.95, t);
    }
  },
};
type RunnerLimb = { upper: THREE.Group; lower: THREE.Group };
const runners = new WeakMap<Shot, Array<{ shadow: THREE.Group; flower: ReturnType<typeof lanternFlower>; legs: RunnerLimb[]; arms: RunnerLimb[]; start: number }>>();

const gathering: Script = {
  id: 'gathering', region: 'edge', mood: 'edge', memory: true, duration: 18,
  camera: [
    { t: 0, p: G(3.3, 1.9, 1), l: G(0, 3.6, -8), fov: 56 },
    { t: 5, p: G(4.2, 2.2, 2), l: G(0, 4.5, -8), fov: 58 },
    { t: 10, p: G(3.5, 2.9, 1), l: G(0, 23, -15), fov: 68 },
    { t: 13, p: G(2.2, 2, -1), l: G(0, 4.2, -8), fov: 57 },
    { t: 18, p: G(1.7, 2.6, -2.3), l: G(0, 3.55, -8), fov: 45 },
  ],
  sounds: [{ at: 5.6, kind: 'strain' }],
  lines: [
    { at: 1, until: 5, speaker: 'The Wanderer', text: 'Stay together. If you can hear me, stay where you are. I’ll bring enough for all of us.' },
    { at: 12.5, until: 17.5, text: 'The flowers bent away from him. He planted his feet and pulled again. This time, the roots came with them.', kind: 'caption' },
  ],
  build(s) {
    s.actor('warden', WARDEN, 0, -8, 0, 0, 0.4).group.scale.setScalar(0.58);
    const sparks = Array.from({ length: 32 }, (_, i) => s.lumen(i % 4 === 0 ? '#adf2ca' : '#ffd994', 0.25 + i % 4 * 0.08));
    lumens.set(s, sparks);
  },
  tick(s, t) {
    const lift = smooth(2, 6, t), gather = smooth(10, 16, t);
    s.act('warden', t < 6 ? 'windup' : 'idle', lift, 'devour');
    const recoil=bump(5.65,7.7,t), brace=smooth(6.45,8.2,t)*(1-smooth(12.2,15.6,t));
    const heave=smooth(8.15,10.6,t)*(1-smooth(13,16,t));
    s.actors.get('warden')!.input.extra = ({rig}) => {
      rig.pos('hips',-.21*brace,-.46*brace-.15*recoil,.13*heave)
        .rotPair('thigh',-.30*brace).rotPair('knee',.61*brace)
        .rot('spine',-.4*(lift-gather)+.25*gather+.41*recoil,-.18*brace,.10*heave)
        .rot('head',-.56*(lift-gather)+.28*recoil,-.17*bump(9,12,t))
        .rotPair('shoulder',-1.8*(lift-gather)-1.03*gather,0,.4*(lift-gather))
        .rot('shoulderL',.49*recoil-.19*heave).rot('elbowR',-.51*brace)
        .rotPair('elbow',-.9*gather).rot('wristR',.42*heave,-.22*brace);
      for(const side of ['L','R'])for(let i=0;i<5;i++){
        const close=smooth(13+i*.22+(side==='L'?.35:0),16.1+i*.16,t);
        rig.rot('digit'+i+side,close*.8).rot('tip'+i+side,close*.88);
      }
    };
    s.afterPose=()=>{
      const warden=s.get('warden');
      const chest=warden.bones.handL.getWorldPosition(new THREE.Vector3()).lerp(warden.bones.handR.getWorldPosition(new THREE.Vector3()),.5);
      for (const [i, light] of lumens.get(s)!.entries()) {
        const a = i * 2.4, r = 6 + (i % 8) * 1.75;
        const flight = smooth(4.8 + i % 7 * 0.35, 9.4 + i % 4 * 0.37, t);
        const descent = smooth(10.2 + i % 6 * 0.11, 16.3 + i % 5 * 0.19, t);
        const p = s.at(Math.cos(a) * r, -8 + Math.sin(a) * r, 0.25 + 18 * flight + flight * (i % 5));
        p.lerp(chest, descent).add(new THREE.Vector3(Math.sin(t * 2 + i), 0, Math.cos(t * 2 + i)).multiplyScalar(Math.sin(Math.PI * descent) * 2.4));
        light.place(p);
        light.sprite.material.opacity = smooth(4.5, 5.5, t) * (1 - smooth(16.7, 18, t));
        light.trail.opacity = light.sprite.material.opacity;
      }
      s.stage.illuminate(0, chest, luminance, gather * 3, 12);
    };
  },
};

const lightHunger: Script = {
  id: 'light-hunger', region: 'edge', mood: 'edge', memory: true, duration: 21,
  camera: [
    { t: 0, p: G(-5.8, 2.3, -2.3), l: G(-9, 3.4, -7), fov: 55 },
    { t: 6, p: G(-5.8, 2.3, -2.3), l: G(-9, 3.3, -7), fov: 55 },
    { t: 21, p: G(7.9, 1.95, -0.9), l: G(8, 3.85, -7), fov: 56, ease: 'linear' },
  ],
  lines: [
    { at: 1.1, until: 5.7, text: 'It burned between his fingers. He could hear them calling behind him, but he pressed it to his chest and kept walking.', kind: 'caption' },
    { at: 8, until: 12.8, text: 'At first he told himself he was looking for the others. At the crossing he called their names. Nobody on the far bank called back.', kind: 'caption' },
    { at: 15.2, until: 20.8, text: 'By the last winter he had forgotten which houses he was meant to knock at. He could still tell which ones were warm.', kind: 'caption' },
  ],
  build(s) {
    s.actor('warden', WARDEN, -9, -7, 0.6, 0, 0.4).group.scale.setScalar(0.59);
    s.actor('king', UNLIT_KING, -9, -7, 0.6, 0, 0.4).group.scale.setScalar(0.59);
    lumens.set(s, [s.lumen('#fff3b3', 1.2)]);
  },
  tick(s, t) {
    const close = smooth(2, 5.8, t), morph = smooth(7.5, 20, t);
    const p = s.at(-9 + 17 * smooth(6, 21, t), -7);
    const glow = lumens.get(s)![0];
    const phase = t < 6 ? 0 : Math.floor((t - 6) / 2.5) % 2;
    s.cue(`light-hunger-mood-${Math.floor(t / 2.5)}`, () => {
      s.stage.setMood(t < 11 && !phase ? 'dawn' : t < 15 && !phase ? 'fen' : 'throne', t < 6 ? 2 : 0.85);
    });
    for (const [key, dissolve] of [['warden', morph], ['king', 1 - morph]] as const) {
      const figure = s.get(key);
      figure.group.position.copy(p);
      figure.overrides.dissolve = dissolve;
      s.act(key, t > 6 && t < 20.99 ? 'walk' : 'idle');
      s.face(key, t > 6 ? Math.PI / 2 : 0.6);
      const actor = s.actors.get(key)!;
      actor.input.velocity.set(t > 6 && t < 20.99 ? 1.3 : 0, 0, 0);
      actor.input.extra = (a) => a.rig.rotPair('shoulder', -1.4 * (1 - close) - 0.3 * morph).rotPair('elbow', -0.9 * (1 - close))
        .rot('spine', 0.55 * morph).rot('head', Math.sin(t * 1.23) * 0.16 * morph - 0.4 * (1 - close));
    }
    s.afterPose=()=>{
      const warden=s.get('warden'), chest=warden.bones.chest.localToWorld(new THREE.Vector3(0,-.12,.43));
      const cupped=warden.bones.chest.localToWorld(new THREE.Vector3(0,.28,1.75));
      const orb=cupped.lerp(chest,close);
      for(const side of ['L','R'] as const){
        const sign=side==='L'?1:-1;
        const rest=warden.bones.chest.localToWorld(new THREE.Vector3(sign*1.55,-.8,.2));
        plantHand(warden,side,orb.clone().add(new THREE.Vector3(sign*.11,-.04,0)),rest,1-smooth(5.8,6.8,t));
      }
      glow.place(orb);glow.sprite.material.opacity=1-close;glow.trail.opacity=1-close;
      s.stage.illuminate(0,orb,luminance,(1-close)*4.3+close*.55,9);
    };
  },
};

export const BOSS_STORIES: Script[] = [
  widowGift, graelGift, stagFall, fenwyrmFall, emptyBowls, gorrikFall, heraldMemory, heraldFall, widowMemory, graelMemory,
  keepersMemory, gathering, lightHunger,
];
