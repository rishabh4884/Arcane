import { wandererArrival as NAME } from './wandererArrival.ts';
import * as THREE from 'three';
import { BRAMBLE_GOBLIN, LANTERN_WRAITH } from '../world/characters/spirits.ts';
import { GLOOM_MOTH } from '../world/characters/creatures.ts';
import { EGG, GRAEL, MOTH_MATRON, UNLIT_KING, WIDOW } from '../world/characters/bosses.ts';
import { GNOME_DESIGNS } from '../world/GnomeSummons.ts';
import type { Character } from '../world/rig/Character.ts';
import { bump, smooth, TAU, type Anim } from '../world/rig/Rig.ts';
import { terrainHeight } from '../world/spatial.ts';
import { animateCreatureProjectile, createCreatureProjectile } from '../world/fx/creatureProjectiles.ts';
import { glowSprite } from '../world/vfx.ts';
import { bloomkin, BLOOMKIN_COATS, butterflies, flowerField, KINDLER_HANDS, lanternFlower, WARDEN } from './cast.ts';
import type { CameraKey, Script, Shot, V3 } from './Cutscene.ts';
import { seatRobe } from './seatRobe.ts';
import { plantHand } from './reach.ts';
import { BOSS_STORIES } from './bossStories.ts';

/**
 * THE STORY, IN SCENES
 * ────────────────────
 * You wake in the Hushwood not knowing how you came there or what is behind its silence. A gnome
 * called Tuck finds you. The Moth Matron, Grael the Rootwarden and the Widow each hoard the
 * wood's stolen lights, and each gives them up when they fall. Visions follow Elder Vaelor, who
 * came to the wood as a stranger and became the Hollowing King when he swallowed its light. At the end,
 * you learn what you are: the last light the wood had, made into a pair of hands.
 */

/** A point at a height above the ground. */
const G = (x: number, y: number, z: number): V3 => [x, terrainHeight(x, z) + y, z];
const v = (p: V3) => new THREE.Vector3(p[0], p[1], p[2]);
const GAME_VIEW: CameraKey = { t: 0, p: G(0, 1.85, 17), l: [0, 1.2, -12], fov: 64 };

/** Attach the caster's hands to the camera. */
function hands(s: Shot): Character {
  const h = s.actor('hands', KINDLER_HANDS, 0, 0, Math.PI, 0, 0.4);
  h.group.removeFromParent();
  s.camera.add(h.group);
  h.group.position.set(0, 0, 0);
  h.group.rotation.set(0, Math.PI, 0);
  s.onDispose(() => h.group.removeFromParent());
  return h;
}

/** A pair of eyes glinting in the dark, which blink and vanish. */
function watcher(s: Shot, at: THREE.Vector3, color = '#d8f27a'): { set(open: number): void } {
  const l = glowSprite(color, 0.12, undefined, 0), r = glowSprite(color, 0.12, undefined, 0);
  l.position.copy(at).add(new THREE.Vector3(-0.07, 0, 0));
  r.position.copy(at).add(new THREE.Vector3(0.07, 0, 0));
  s.add(l); s.add(r);
  return { set(open: number) { l.material.opacity = r.material.opacity = open; l.scale.set(0.12, 0.12 * Math.max(0.1, open), 1); r.scale.copy(l.scale); } };
}



/* ═══════════════════════════════════ INTRO ═══════════════════════════════════ */

const INTRO: Script = {
  id: 'intro', region: 'edge', duration: 29, mood: 'edge', fadeIn: 3.5,
  camera: [
    { t: 0, p: G(0.5, 0.35, 15.2), l: G(1.2, 9, 6), fov: 58 },
    { t: 6, p: G(0.4, 0.45, 15.3), l: G(0.8, 7, 4), fov: 56, ease: 'linear' },
    { t: 10.5, p: G(0.3, 1.05, 15.8), l: G(0, 0.6, 14.4), fov: 54 },
    { t: 15, p: G(0.1, 1.85, 16.6), l: G(1.5, 1.5, -2), fov: 56 },
    { t: 22, p: G(0, 1.85, 16), l: G(4, 2.2, -10), fov: 58 },
    { ...GAME_VIEW, t: 29 },
  ],
  lines: [
    { at: 2.8, until: 6.6, text: '…you’re awake.', kind: 'whisper' },
    { at: 8, until: 12.6, text: 'Don’t ask how you came in. The wood doesn’t remember either.', kind: 'whisper' },
    { at: 14.2, until: 18.4, text: 'Something is coming through the trees.', kind: 'whisper' },
    { at: 21.5, until: 26.5, text: 'Raise your hands.', kind: 'whisper' },
  ],
  build(s) {
    hands(s);
    s.actor('goblin', BRAMBLE_GOBLIN, -16, -6, Math.PI / 2, 0, 0.2);
    s.actor('wraith', LANTERN_WRAITH, 10, -24, -0.4, 0, 0.6);
    const lumen = s.lumen('#ffd9a0', 0.3);
    const eyes = [v(G(-5, 0.6, 6)), v(G(6.5, 0.9, 2)), v(G(-9, 1.4, -4)), v(G(3, 0.5, -1)), v(G(11, 1.1, 0))].map((p, i) => watcher(s, p, i % 2 ? '#d8f27a' : '#ffcf7a'));
    (s as Shot & { intro?: unknown }).intro = { lumen, eyes };
  },
  tick(s, t) {
    const { lumen, eyes } = (s as Shot & { intro: { lumen: ReturnType<Shot['lumen']>; eyes: Array<{ set(o: number): void }> } }).intro;
    // Looking at your own hands for the first time.
    if (t < 7) s.act('hands', 'idle');
    else if (t < 10.5) s.act('hands', 'windup', smooth(7, 10, t));
    else if (t < 14) s.act('hands', 'strike', smooth(10.5, 12.5, t));
    else s.act('hands', 'windup', 1 - smooth(14, 16, t));
    // A small light hangs in the air, then drifts away toward the clearing, leading you.
    const lp = t < 9 ? v(G(0.6 + Math.sin(t * 0.7) * 0.4, 1.4 + Math.sin(t * 1.3) * 0.2, 13.6)) : v(G(0.6, 1.4, 13.6)).lerp(v(G(2, 2.2, -8)), smooth(9, 20, t));
    lumen.place(lp);
    lumen.sprite.material.opacity = smooth(1.5, 3.5, t) * (1 - smooth(22, 25, t));
    // Something crosses the wood, side-on, stops to look at you, and moves on.
    if (t < 15.5) s.travel('goblin', [-16, -6], [-3, -8], 11.5, 15.5);
    else if (t < 18.5) { s.act('goblin', 'idle'); s.face('goblin', Math.atan2(0 - -3, 17 - -8)); }
    else s.travel('goblin', [-3, -8], [14, -12], 18.5, 23.5);
    s.travel('wraith', [10, -24], [3, -26], 16, 28);
    eyes.forEach((e, i) => e.set(bump(13 + i * 1.6, 20 + i * 1.2, t) * (Math.sin(t * 3 + i) > -0.92 ? 1 : 0)));
  },
};

/* ═══════════════════════════════════ TUCK ═══════════════════════════════════ */

const TUCK_AT: [number, number] = [0.4, 12.6];
const TUCK: Script = {
  id: 'tuck', region: 'edge', duration: 31, mood: 'edge',
  camera: [
    { t: 0, p: G(0, 1.85, 17), l: G(0.4, 0.6, 12.6), fov: 50 },
    { t: 8, p: G(0.3, 1.5, 16.2), l: G(0.8, 0.6, 12.5), fov: 46 },
    { t: 16, p: G(2.35, .99, 14.10), l: G(1.49, .57, 12.36), fov: 39 },
    { t: 24, p: G(2.06, 1.13, 14.82), l: G(1.42, 0.63, 12.4), fov: 44 },
    { t: 31, p: G(0.1, 1.85, 17), l: G(0.6, 0.5, 12.5), fov: 52 },
  ],
  lines: [
    { at: 3, until: 6.6, speaker: 'Tuck', text: 'Watch your foot. There’s one left, just there.' },
    { at: 7.2, until: 10.8, speaker: 'Tuck', text: 'I’m Tuck. I planted that one myself.' },
    { at: 11.3, until: 15.2, speaker: 'Tuck', text: 'Would you hold your hand there a moment? I think it feels the warmth.' },
    { at: 15.8, until: 20.2, speaker: 'Tuck', text: 'We used to plant these by the doors. Walk home late enough and the whole lane smelled of warm honey.' },
    { at: 20.8, until: 24.6, speaker: 'Tuck', text: 'Then they all shut on the same night. Summer, too. That’s how we knew somebody had done it.' },
    { at: 25.2, until: 29.5, speaker: 'Tuck', text: 'Follow the lane till you smell water. I’ll see you at the crossing.' },
  ],
  build(s) {
    const tuck = s.actor('tuck', GNOME_DESIGNS.moss, TUCK_AT[0], TUCK_AT[1], 0.1, 0, 0.3);
    tuck.awaken(1.8);
    const flower = lanternFlower(0.6);
    flower.group.position.copy(s.at(1.7, 12.3));
    flower.set(0, 0);
    s.add(flower.group);
    (s as Shot & { flower?: unknown }).flower = flower;
  },
  tick(s, t) {
    const flower = (s as Shot & { flower: ReturnType<typeof lanternFlower> }).flower;
    const eye = s.camera.position;
    s.look('tuck', eye);
    let extra: ((a: Anim) => void) | undefined;
    if (t < 2) s.act('tuck', 'idle');
    else if (t < 4) { s.act('tuck', 'idle'); extra = (a) => a.rig.rot('spine', 0.3 * bump(2, 4, t)).rot('shoulderR', -0.8 * bump(2, 4, t)); }
    else if (t < 8) { s.act('tuck', 'idle'); extra=a=>a.rig.rot('shoulderR',-.55*bump(4,7.1,t)).rot('head',.16*bump(4.3,7.2,t)); }
    else if (t < 11) {
      s.act('tuck', 'idle');
      s.face('tuck', 0);
      extra = (a) => a.rig.rot('head', -0.16 * bump(8, 11, t)).rot('shoulderL', -0.38 * bump(8, 11, t)).rot('elbowL', -0.53);
    }
    else if (t < 13) s.travel('tuck', TUCK_AT, [1.46, 12.14], 11, 13);
    else if (t < 21) {
      s.act('tuck', 'idle');
      s.face('tuck',1.03);
      s.look('tuck',s.at(1.77,12.44,.57));
      s.actors.get('tuck')!.input.velocity.set(0,0,0);
      s.afterPose=()=>{
        const tuck=s.get('tuck'), lift=bump(13,21,t);
        flower.group.rotation.z=.25*lift;
        const bud=flower.group.localToWorld(new THREE.Vector3(.12,.56,.14));
        for(const side of ['L','R'] as const){
          const sign=side==='L'?1:-1;
          const target=bud.clone().add(new THREE.Vector3(0,-.055,-sign*.055));
          const pole=tuck.group.localToWorld(new THREE.Vector3(sign*.32,.35,-.07));
          plantHand(tuck,side,target,pole,lift);
        }
      };
      // Kneels and cups the closed flower in both hands, then lifts it to show you.
      const k = bump(13, 21, t);
      extra = (a) => a.rig.rotPair('thigh', -0.9 * k).rotPair('knee', 1.4 * k).pos('hips', 0, -0.1 * k, 0).rot('spine', 0.4 * k).rotPair('shoulder', -1.1 * k, 0, -0.2 * k).rotPair('elbow', -0.8 * k);
      flower.set(.49*smooth(15.7,19.2,t),.37*smooth(16.2,19.6,t),t);
    } else if(t<26.4){
      s.act('tuck','idle');
      s.face('tuck',.27);s.look('tuck',t<24?s.at(1.8,12.45,.54):eye);
      extra=a=>a.rig.rot('head',.12*bump(22,25,t),0,.07);
    } else {
      s.act('tuck','idle');
      s.travel('tuck',[1.46,12.14],[-2.9,10.1],26.4,31);
      s.look('tuck',s.at(-3.5,9,.6));
    }
    if(t>=21)flower.set(.49,.37,t);
    s.actors.get('tuck')!.input.extra=extra;
  },
};

/* ═══════════════════════════════════ THE MOTH MATRON ═══════════════════════════════════ */

const MATRON: Script = {
  id: 'matron', region: 'bower', duration: 27, mood: 'edge',
  camera: [
    // The smallest case stirs. The shape sheltering it opens her wings.
    { t: 0, p: G(-6.4,5.86,.6), l: G(-3.2,8.6,-9.2), fov:50 },
    { t: 3.8, p: G(-4.9,5.54,.3), l:G(-1,10.12,-11), fov:52 },
    { t: 8.8, p: G(-1.4,1.64,-.85), l:G(0,4.49,-12), fov:47 },
    { t: 11.6, p:G(-.71,1.63,-1.05), l:G(.21,4.28,-12), fov:43 },
    // Come close on the hand lifting the cage, away from the title.
    { t: 13.35, p:G(-.53,1.78,-1.36), l:G(.24,4.2,-12), fov:43 },
    { t: 13.39, p:G(-2.34,3.65,-5.36), l:G(.01,4.66,-11.6), fov:34, ease:'cut' },
    { t: 17.19, p:G(-1.87,3.86,-5.68), l:G(.12,4.73,-11.65), fov:33 },
    { t: 17.84, p:G(-1.82,3.85,-5.68), l:G(-.14,4.46,-11.48), fov:34 },
    // She checks the bowls before turning her attention to our hands.
    { t: 17.88, p:G(-1.92,2.64,-3.82), l:G(-2.72,.05,-8.11), fov:42, ease:'cut' },
    { t: 20.42, p:G(-2.12,2.44,-4.16), l:G(-2.78,.10,-8.13), fov:41 },
    { t: 20.46, p:G(-1.86,1.36,-2.42), l:G(-.92,3.03,-11.2), fov:53, ease:'cut' },
    { t: 22.26, p:G(-1.16,1.45,-1.36), l:G(-.39,3.58,-11.67), fov:52 },
    { t: 27, p:G(.07,1.85,2.94), l:G(.01,3.87,-11.77), fov:47 },
  ],
  title: { at: 5.83, until: 8.65, name: 'The Moth Matron', subtitle: 'Mother of the Bower' },
  lines: [
    { at: 2.3, until: 5.8, speaker:'The Moth Matron', kind:'whisper', text:'There, little one. Back to sleep.' },
    { at: 9.15, until: 12.96, speaker:'The Moth Matron', kind:'whisper', text:'Stay where you are. I can feel your steps in the silk.' },
    { at: 13.48, until: 17.65, speaker:'The Moth Matron', kind:'whisper', text:'These were on the men who cut my children down.' },
    { at: 18, until: 22, speaker:'The Moth Matron', kind:'whisper', text:'They came back for the lights. I had the pot on by then.' },
    { at: 22.54, until: 26.6, speaker:'The Moth Matron', kind:'whisper', text:'Come a little closer. Let me see your hands.' },
  ],
  sounds:[{at:3.81,kind:'wingbeat'},{at:7.62,kind:'wingbeat'},{at:14.83,kind:'bone-creak'},{at:22.56,kind:'wingbeat'}],
  build(s) {
    s.actor('matron',MOTH_MATRON,-1.46,-12.47,-.5,7.14,.5);
    s.actor('m1',GLOOM_MOTH,4.9,-12,0,3,.1);
    s.actor('m2',GLOOM_MOTH,-4.5,-12,0,3.6,.7);
  },
  tick(s,t,dt) {
    const hush=1-smooth(3.04,5.1,t),turn=smooth(3.3,7.8,t);
    const fall=smooth(3.46,8.76,t),brake=bump(6.7,9.96,t),lean=smooth(21.44,25.74,t);
    const offer=smooth(13.07,15.42,t)*(1-smooth(17,19.23,t));
    const bowls=smooth(16.8,18.04,t)*(1-smooth(20.7,22.6,t));
    const stop=bump(8.77,13.54,t),listen=bump(2.98,4.48,t);
    const mother=s.get('matron'),pos=mother.group.position;
    pos.copy(s.at(-1.46*(1-turn)+.28*brake-.27*bowls,-12.47+.49*fall+.92*lean));
    const height=7.14-5.96*fall-.23*brake-.24*lean+.11*listen;
    s.hover('matron',height);
    s.face('matron',-.50*hush-.14*offer-.44*bowls+.05*lean);
    const gaze=s.camera.position.clone().lerp(s.at(-6.5,-6,7.1),hush).lerp(s.at(.2,-11,3.94),offer*.73)
      .lerp(s.at(-2.8,-8.5,.83),bowls);
    gaze.y-=height;
    s.look('matron',gaze);
    s.act('matron','idle');
    s.actors.get('matron')!.input.extra=({rig:r})=>{
      r.rot('head',.09*hush+.08*offer-.13*listen,-.23*listen,.21*hush-.18*stop+.08*lean)
        .rot('spine',.18*lean-.14*brake,-.14*bowls,.07*brake)
        .rot('chest',.10*offer+.08*bowls,.22*hush-.08*stop)
        .rot('antL',-.21*listen,.1*stop,-.26*listen).rot('antR',-.31*listen,.22*hush)
        .rot('wingL',0,-.52*brake,.27*brake+.14*hush).rot('wingR',0,.44*brake,-.36*brake)
        .rot('tail1',.42*bump(4.8,9.2,t)-.16*brake,0,-.12*lean)
        .rot('tail2',.43*bump(5.6,10,t),0,.17*brake)
        .rot('shoulderR',-.88*hush-.72*stop+.21*bowls,0,-.72*hush-.44*stop)
        .rot('elbowR',-.46*hush-.66*stop).rot('wristR',.34*stop,0,-.36*stop)
        .pos('cage',0,.31*offer,.09*offer).rot('cage',-.11*offer,.21*offer)
        .rotPair('shoulder2',-.42*offer).rotPair('elbow2',-.18*offer)
        .rot('shoulderL',-.64*offer-1.03*lean,-.14*lean,.56*offer+.43*lean)
        .rot('elbowL',-.46*offer-.58*bump(22.26,26.97,t))
        .rot('wristL',.39*lean,-.51*lean,.16*offer).rot('handL',-.27*lean);
    };
    // The two children answer from opposite sides of the clearing. Leave
    // her eyes and cage clear when she holds our gaze, even between keys.
    for(const [key,side,lag] of [['m1',1,0],['m2',-1,.9]] as const){
      const m=s.actors.get(key)!,u=t-lag,dart=bump(4.1,10.6,u),come=bump(20.1,27.7,u);
      const arc=u*.88, radius=5.48-.82*dart-1.09*come;
      const x=side*(radius+.62*Math.cos(arc)),z=-12.5+1.06*Math.sin(arc)+.72*dart;
      m.figure.group.position.copy(s.at(x,z));
      s.hover(key,3.7+.47*Math.sin(u*1.73)+1.43*dart-.81*come);
      m.input.velocity.set(-side*.55*Math.sin(arc),0,.94*Math.cos(arc));
      m.input.faceYaw=-side*(.81+.26*Math.sin(arc));m.input.pose='walk';
      s.look(key,pos);
    }
    if (Math.random()<dt*12){
      const a=Math.random()*TAU,r=4+Math.random()*5;
      s.stage.particles.emit({x:Math.cos(a)*r,y:s.ground(0,-12)+2+Math.random()*7,z:-12+Math.sin(a)*r,
        vx:-Math.sin(a)*.27,vy:-.19,vz:Math.cos(a)*.29,color:new THREE.Color('#e1c6aa'),size:.028,sizeEnd:.009,ttl:2.9,drag:.28,style:'glow'});
    }
  },
};

const matronFlight = new WeakMap<Shot, () => void>();

const MATRON_FALL: Script = {
  id: 'matron-fall', fallenAt:[0,-11], region:'bower', duration:21, mood:'edge',
  camera: [
    { t:0, p:G(.5,1.68,-3.4), l:G(0,2.62,-11), fov:54 },
    { t:5.5, p:G(.2,1.58,-5.4), l:G(0,1.95,-10.8), fov:42 },
    { t:10, p:G(-.1,1.8,-5.25), l:G(.25,2.87,-9.1), fov:49 },
    { t:14.8, p:G(-.15,1.58,-5.05), l:G(-.84,1.77,-8.32), fov:46 },
    { t:19.8, p:G(-.15,1.56,-5.05), l:G(-.69,1.63,-8.3), fov:49 },
  ],
  lines: [
    { at:2.1, until:6.1, text:'The ribs of the cage ease apart. The smallest moth keeps both feet on the bone.', kind:'caption' },
    { at:7.2, until:10.5, speaker:'Tuck', text:'She fed them all. Look how many there are.' },
    { at:12.3, until:15.4, speaker:'Tuck', text:'There’s one coming back. It’s got a piece of her veil.' },
    { at:16.9, until:20.6, speaker:'Tuck', text:'Give it a finger. Steady now. There.' },
  ],
  sounds:[{at:4.3,kind:'bone-creak'},{at:6.95,kind:'wingbeat'},{at:9.1,kind:'wingbeat'},{at:17.45,kind:'wingbeat'}],
  build(s) {
    const matron = s.actor('matron', MOTH_MATRON, 0, -11, 0, .42, .5);
    const player = hands(s);
    s.actor('tuck', GNOME_DESIGNS.moss, -1.35, -8.15, .35, 0, .3).awaken(1);
    const firstMoth = createCreatureProjectile('moth', new THREE.Color('#d4c8a4'));
    const brood = Array.from({length:5}, (_,i) => {
      const moth = i === 0 ? firstMoth : firstMoth.clone();
      s.add(moth);
      const light = s.lumen(i === 0 ? '#f6deb4' : '#d3c9ba', .22);
      return {moth,light};
    });
    const cloth = new THREE.PlaneGeometry(.067,.039,12,8);
    const points = cloth.attributes.position;
    for (let i=0; i<points.count; i++) {
      const x=points.getX(i), y=points.getY(i);
      points.setXYZ(i,x,y*(.68+.28*Math.cos(x*110))+.004*Math.sin(x*161),.005*Math.sin(x*160+y*70));
    }
    cloth.computeVertexNormals();
    const hem = s.add(new THREE.Mesh(cloth,new THREE.MeshStandardMaterial({color:'#e3c29a',roughness:1,side:THREE.DoubleSide})));
    hem.name = 'Matron veil hem';
    const perch = new THREE.Vector3(), finger = new THREE.Vector3(), point = new THREE.Vector3();
    const turn = s.at(.38,-8.8,2.85), approach = s.at(-.86,-8.05,1.72);
    const departure = new THREE.Vector3(-.5,.7,-1.8);
    matronFlight.set(s, () => {
      const t = s.t;
      matron.bones.cage.getWorldPosition(perch);
      player.bones.i3R.localToWorld(finger.set(0,.011,-.006));
      brood.forEach(({moth,light}, i) => {
        const depart = 6.9 + i*.72;
        const rise = smooth(depart,depart+2.6,t);
        point.copy(perch);
        point.x += Math.sin(2.36*i)*.24;
        point.y += .11 + Math.cos(2.36*i)*.14;
        point.z += .21;
        const receive = smooth(15.1,18.75,t);
        if (i === 0) {
          point.lerp(turn, rise).lerp(approach,smooth(9.7,14.6,t)).lerp(finger,receive);
          const drift = Math.sin(Math.PI*rise) + Math.sin(Math.PI*receive)*.4;
          point.x += .33*Math.sin(t*2.5)*drift;
          point.y += .23*Math.cos(t*3.2)*drift;
        } else {
          const clearing = smooth(depart+.35,depart+6.5,t);
          point.x += Math.sin(i*2.1)*rise*1.8 + (i-2.5)*3.1*clearing;
          point.y += (.9+i*.38)*rise + 1.8*clearing;
          point.z += 1.45*rise - (7+i)*clearing;
        }
        moth.position.copy(point);
        if (i === 0) {
          const liftOff = smooth(19.1,20.8,t);
          moth.position.addScaledVector(departure,liftOff);
          hem.position.copy(point); hem.position.y -= .019*(1-receive);
          hem.rotation.set(.46*Math.cos(t*7)*(1-receive),.5*Math.sin(t*8)*(1-receive),-.42);
          hem.visible = t > 4.3;
        }
        moth.quaternion.copy(s.camera.quaternion);
        moth.rotateZ(.27*Math.sin(t*2.6+i));
        animateCreatureProjectile(moth,'moth', i + (t<depart ? .022*t : .022*depart+t-depart));
        const size = i === 0 ? .50 - .40*receive : .46;
        moth.scale.setScalar(size*smooth(3.7+i*.24,5+i*.24,t));
        light.place(moth.position);
        light.sprite.scale.setScalar(size*.46);
        light.sprite.material.opacity = .64*smooth(4+i*.22,6+i*.22,t)*(1-smooth(16,18.5,t));
        light.trail.opacity = .22 * bump(depart,depart+4.6,t);
      });
    });
  },
  tick(s,t) {
    s.hover('matron', .42*(1-smooth(0,2.8,t)));
    s.get('matron').overrides.dissolve = smooth(12.9,15.7,t);
    s.actors.get('matron')!.input.extra = ({rig}) => {
      for (let i=0; i<5; i++) {
        const depart = 6.9 + i*.72;
        rig.scl('cageLight'+i, -.999*smooth(depart-.3,depart+.25,t));
      }
    };
    s.act('matron','dead',.96*smooth(.4,8.4,t)+.04*smooth(14.5,15.8,t));
    s.act('hands','strike',smooth(14.4,17.8,t));
    const offer = smooth(14.6,18,t);
    s.actors.get('hands')!.input.extra = ({rig}) => {
      rig.rot('wristR',-.11*offer,0,-.18*offer).pos('elbowL',0,-.18*offer,0);
      for (const joint of ['m','r','p']) rig.rot(joint+'1R',.55*offer).rot(joint+'2R',.65*offer);
    };
    s.act('tuck','idle',0);
    s.look('tuck', t < 14.9 ? s.at(.38,-8.8,2.85) : s.camera.position);
    const point = bump(11.8,16.5,t);
    s.actors.get('tuck')!.input.extra = ({rig}) => rig.rot('head',-.18*point,-.25*point)
      .rot('shoulderR',-1.21*point,0,-.18*point).rot('elbowR',-.47*point);
    s.afterPose = matronFlight.get(s);
  },
};

/* ═══════════════════════════════════ THE LANTERN-FLOWERS ═══════════════════════════════════ */

const FLOWERS: Script = {
  id: 'flowers', region: 'fen', duration: 27, mood: 'fen',
  camera: [
    { t: 0, p: G(-1.5, 1.2, 15), l: G(0.5, 0.5, 9), fov: 48 },
    { t: 8, p: G(-0.4, 1.0, 12.6), l: G(0.2, 0.55, 10.6), fov: 44 },
    { t: 17, p: G(-0.2, 0.95, 12.3), l: G(0.1, 0.5, 10.8), fov: 40 },
    { t: 27, p: G(0.4, 1.6, 14.4), l: G(1.6, 0.6, 9.5), fov: 48 },
  ],
  lines: [
    { at: 1.8, until: 6, text: 'A field of lantern-flowers. Every one of them closed.', kind: 'caption' },
    { at: 7, until: 10.6, speaker: 'Tuck', text: 'Go on. Hold your hand near.' },
    { at: 12, until: 16, speaker: 'Tuck', text: 'See? It remembers. It wants to shine.' },
    { at: 17, until: 21, speaker: 'Tuck', text: 'Look at the stem. It’s still green. It’s been waiting here longer than I have.' },
    { at: 21.6, until: 26, speaker: 'Tuck', text: 'I saw someone gathering them before the rains. He knew which doors they’d grown beside. I thought he was taking them home.' },
  ],
  build(s) {
    hands(s);
    const list: Array<ReturnType<typeof lanternFlower>> = [];
    for (let i = 0; i < 18; i++) {
      const f = lanternFlower(0.6 + (i % 4) * 0.12);
      const x = -3 + (i % 6) * 1.2 + Math.sin(i * 3.1) * 0.4, z = 8 + Math.floor(i / 6) * 1.1 + Math.cos(i * 2.3) * 0.3;
      f.group.position.copy(s.at(x, z));
      f.group.rotation.y = i * 1.7;
      f.set(0, 0);
      s.add(f.group);
      list.push(f);
    }
    const near = lanternFlower(0.7);
    near.group.position.copy(s.at(0.1, 10.9));
    near.group.rotation.y = 2.6;
    s.add(near.group);
    list.push(near);
    s.actor('tuck', GNOME_DESIGNS.moss, 1.6, 9.8, -0.9, 0, 0.3);
    (s as Shot & { fl?: unknown }).fl = { list, near };
  },
  tick(s, t) {
    const { near } = (s as Shot & { fl: { near: ReturnType<typeof lanternFlower> } }).fl;
    s.act('hands', t > 8 && t < 21 ? 'windup' : 'idle', smooth(8, 11, t) * (1 - smooth(19, 21, t)));
    const glow = smooth(11, 14, t) * (1 - smooth(17.5, 20.5, t));
    near.set(glow * 0.9, glow, t);
    if (glow > 0.1) s.stage.illuminate(0, near.group.position.clone().setY(near.group.position.y + 0.7), new THREE.Color('#ffcf7a'), glow * 1.2, 4);
    s.look('tuck', t < 11 || t > 19 ? s.camera.position : near.group.position);
    const a = s.actors.get('tuck');
    if (a) a.input.extra = t > 7 && t < 10.5 ? (an) => an.rig.rot('shoulderR', -1.3 * bump(7, 10.5, t)).rot('elbowR', -0.2) : t > 21.5 ? (an) => an.rig.rotPair('shoulder', -1.2 * bump(21.6, 26, t), 0, 0.9 * bump(21.6, 26, t)).rotPair('elbow', -0.3 * bump(21.6, 26, t)) : undefined;
  },
};

/* ═══════════════════════════════════ GRAEL ═══════════════════════════════════ */

const GRAEL_SCENE: Script = {
  id: 'grael', region: 'heartwood', duration: 27, mood: 'fen',
  camera: [
    { t: 0, p: G(-3, 1.2, 4), l: G(0, 3, -14), fov: 52 },
    { t: 7, p: G(-1.5, 1.0, 0), l: G(0, 5, -14), fov: 48 },
    { t: 13, p: G(0.4, 2.8, -6.5), l: G(0, 5.8, -13.2), fov: 38 },
    { t: 20, p: G(1.5, 2.2, -4), l: G(0, 4.4, -13), fov: 44 },
    { t: 27, p: G(0, 1.85, 6), l: G(0, 4.5, -14), fov: 56 },
  ],
  title: { at: 8, until: 14, name: 'Grael', subtitle: 'the Rootwarden' },
  lines: [
    { at: 6, until: 10, speaker: 'Grael', text: 'The Rootwarden does not move for small things.' },
    { at: 11, until: 15, speaker: 'Grael', text: '…and yet you are not small. You burn.' },
    { at: 16.5, until: 20.5, speaker: 'Grael', text: 'The Heart is not yours, little spark. It was given to me to keep.' },
    { at: 21, until: 25.5, speaker: 'Grael', text: 'And I keep what I am given.' },
  ],
  build(s) { s.actor('grael', GRAEL, 0, -14, 0, 0, 0.5).awaken(5); },
  tick(s, t, dt) {
    s.act('grael', t > 15 && t < 17.4 ? 'windup' : t >= 17.4 && t < 18.2 ? 'strike' : 'idle', t < 17.4 ? smooth(15, 17.4, t) : smooth(17.4, 18.2, t), 'quake');
    if (t < 5 && Math.random() < dt * 8) { s.stage.shake(0.06); s.stage.mist.burst(v(G((Math.random() - 0.5) * 6, 0.3, -14 + (Math.random() - 0.5) * 4)), 3, { speed: 1.5, color: new THREE.Color('#4a4136'), size: 1.4, sizeEnd: 3, alpha: 0.35, ttl: 1.6, drag: 1.4, style: 'mist' }); }
    if (t > 17.7 && t < 17.8) { s.stage.shake(0.6); s.stage.flash('#ffd27a', 0.2); }
    s.stage.illuminate(0, v(G(0, 4.4, -12.6)), new THREE.Color('#ffd27a'), 1.1 + Math.sin(t * 2) * 0.2, 7);
  },
};

const GRAEL_FALL: Script = {
  id: 'grael-fall', region: 'heartwood', duration: 23, mood: 'fen', toMood: { mood: 'edge', at: 9, seconds: 6 },
  camera: [
    { t: 0, p: G(0, 1.8, -3), l: G(0, 3, -12), fov: 50 },
    { t: 8, p: G(0, 1.5, -2), l: G(0, 6.5, -12), fov: 54 },
    { t: 15, p: G(-2, 1.4, -1), l: G(0, 0.2, -10), fov: 50 },
    { t: 23, p: G(0, 2.4, 2), l: G(4, 14, -40), fov: 56 },
  ],
  lines: [
    { at: 4, until: 8, text: 'The Star-Heart rises.', kind: 'caption' },
    { at: 9, until: 13, text: 'Where its light passes, the grass remembers green.', kind: 'caption' },
    { at: 15.5, until: 20, text: 'For a heartbeat, the whole wood is warm.', kind: 'caption' },
  ],
  build(s) {
    s.actor('grael', GRAEL, 0, -12, 0, 0, 0.5);
    const heart = s.lumen('#ffe7a3', 2.2);
    const field = flowerField(v(G(0, 0, -11)), 8, 260, terrainHeight);
    s.add(field.mesh);
    (s as Shot & { gf?: unknown }).gf = { heart, field };
  },
  tick(s, t) {
    const { heart, field } = (s as Shot & { gf: { heart: ReturnType<Shot['lumen']>; field: ReturnType<typeof flowerField> } }).gf;
    s.act('grael', 'dead', smooth(1, 12, t) * 0.999);
    s.afterPose=()=>{
      const from=s.get('grael').bones.chest.localToWorld(new THREE.Vector3(0,0,.42));
      const up = from.clone().setY(from.y + 5 * smooth(4, 11, t));
      const away = new THREE.Vector3(6, 28, -60);
      heart.place(up.lerp(away, smooth(15, 19, t)));
      heart.sprite.scale.setScalar(2.2 + Math.sin(t * 3) * 0.2 + smooth(4, 10, t) * 2);
      s.stage.illuminate(0, heart.sprite.position, new THREE.Color('#ffe7a3'), 2.4 * (1 - smooth(17, 20, t)), 22);
    };
    field.set(smooth(8, 15, t) * (1 - smooth(19, 22, t) * 0.6), t);
  },
};

/* ═══════════════════════════════════ VISIONS OF THE WARDEN ═══════════════════════════════════ */

const WARDEN_SCENE: Script = {
  id: 'warden', region: 'edge', duration: 31, mood: 'edge', toMood: { mood: 'throne', at: 8, seconds: 18 },
  camera: [
    { t: 0, p: G(0, 2.4, 10), l: G(-6, 2.6, -6), fov: 54 },
    { t: 14, p: G(0, 2.6, 8), l: G(0, 3.5, -6), fov: 52, ease: 'linear' },
    { t: 24, p: G(0, 2.2, 7), l: G(4, 5, -6), fov: 50 },
    { t: 31, p: G(0, 1.6, 6), l: G(4, 6.4, -6), fov: 44 },
  ],
  lines: [
    { at: 2, until: 6, text: 'He could not bear to watch a single light go out.', kind: 'caption' },
    { at: 7, until: 11, text: 'So he gathered them. Every one. To keep them safe.', kind: 'caption' },
    { at: 13, until: 17, text: 'And the more he kept, the colder the wood became.', kind: 'caption' },
    { at: 19, until: 23, text: 'Until nothing shone at all, except him.', kind: 'caption' },
    { at: 25, until: 29.5, text: 'The Hollow.', kind: 'whisper' },
  ],
  build(s) {
    const w = s.actor('warden', WARDEN, -10, -6, Math.PI / 2, 0, 0.4);
    w.group.scale.setScalar(0.5);
    const k = s.actor('king', UNLIT_KING, 4, -6, -Math.PI / 2, 0, 0.4);
    k.group.scale.setScalar(0.5);
    k.overrides.dissolve = 1;
    const colors = ['#ffd27a', '#9fe8ff', '#ffb3e6', '#d4ff9a', '#ffffff', '#ffcf7a', '#bfe3ff', '#ffe7a3', '#c9a8ff', '#9ff0d4'];
    const lights = colors.map((c, i) => ({ l: s.lumen(c, 0.35), from: v(G(-14 + i * 3, 2 + (i % 3), -14 + (i % 4) * 4)), at: 3 + i * 1.6 }));
    (s as Shot & { wd?: unknown }).wd = { lights };
  },
  tick(s, t) {
    const { lights } = (s as Shot & { wd: { lights: Array<{ l: ReturnType<Shot['lumen']>; from: THREE.Vector3; at: number }> } }).wd;
    // The Warden walks across the wood, side-on, and every light he passes comes to him.
    const morph = smooth(17, 24, t);
    s.travel('warden', [-10, -6], [4, -6], 0, 22);
    const w = s.get('warden'), king = s.get('king');
    const chest = w.group.position.clone().setY(w.group.position.y + 3.3 * w.group.scale.y);
    for (const { l, from, at } of lights) {
      const k = smooth(at, at + 2.4, t);
      l.place(from.clone().lerp(chest, k).add(new THREE.Vector3(0, Math.sin(k * Math.PI) * 2, 0)));
      l.sprite.material.opacity = smooth(at - 1.5, at, t) * (1 - smooth(at + 2.2, at + 2.5, t));
    }
    w.group.scale.setScalar(0.5 + smooth(4, 22, t) * 0.25);
    w.overrides.dissolve = morph;
    king.group.position.copy(w.group.position);
    king.group.scale.setScalar(0.75 + smooth(22, 30, t) * 0.25);
    king.overrides.dissolve = 1 - morph;
    s.act('king', 'idle');
    s.face('king', t > 24 ? 0 : Math.PI / 2);
    if (t < 24) king.setYaw(Math.PI / 2);
  },
};

/* ═══════════════════════════════════ THE WIDOW ═══════════════════════════════════ */

// Her brood lies in the clearing: silk-wrapped eggs on the roots, each one listening.
const BROOD: ReadonlyArray<readonly [number, number]> = [[-3.2, -7.5], [-2.4, -8.3], [2.8, -7.2], [3.6, -8.1], [-0.6, -6.4], [0.9, -6.9], [-5.4, -10], [5.1, -9.6]];

const WIDOW_SCENE: Script = {
  id: 'widow', region: 'loom', duration: 27, mood: 'deeps',
  camera: [
    { t: 0, p: G(0, 1.6, 4), l: G(0, 8, -12), fov: 54 },
    { t: 9, p: G(-1, 1.7, 1), l: G(0, 3.6, -11), fov: 46 },
    { t: 16, p: G(0.8, 3.4, -4.5), l: G(0, 3.8, -10.5), fov: 36 },
    { t: 27, p: G(0, 1.85, 5), l: G(0, 3, -11), fov: 54 },
  ],
  title: { at: 10, until: 16, name: 'The Widow', subtitle: 'She Who Keeps the Brood' },
  lines: [
    { at: 8.5, until: 12, speaker: 'The Widow', text: 'Shh. Don’t wake them.' },
    { at: 12.5, until: 16.5, speaker: 'The Widow', text: 'Every one of them is listening for your step.' },
    { at: 17, until: 21, speaker: 'The Widow', text: 'Their shells are thin. Mind where you put your feet.' },
    { at: 21.5, until: 26, speaker: 'The Widow', text: 'Crack one, and I will teach you how the wood screams.' },
  ],
  build(s) {
    s.actor('widow', WIDOW, 0, -11, 0, 12, 0.5);
    BROOD.forEach(([x, z], i) => s.actor(`egg${i}`, EGG, x, z, i * 1.3, 0, i * 0.17));
    const silk = new THREE.MeshBasicMaterial({ color: '#cfc8ba', transparent: true, opacity: 0.35 });
    // Long strands of silk hang out of the dark, swaying, where she has been.
    const strands = [] as THREE.Mesh[];
    for (let i = 0; i < 16; i++) {
      const x = -9 + (i % 8) * 2.6 + Math.sin(i * 3) * 0.7, z = -16 + Math.floor(i / 8) * 4 + Math.cos(i * 2) * 1.2, len = 6 + (i % 3) * 2.5;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 3).translate(0, -len / 2, 0), silk);
      m.position.set(x, terrainHeight(x, z) + 6 + len, z);
      strands.push(s.add(m));
    }
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 4).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: '#cfc8ba', transparent: true, opacity: 0.5 }));
    s.add(thread);
    (s as Shot & { wl?: unknown }).wl = { strands, thread };
  },
  tick(s, t) {
    const { strands, thread } = (s as Shot & { wl: { strands: THREE.Mesh[]; thread: THREE.Mesh } }).wl;
    const height = 12 * (1 - smooth(1, 9, t));
    s.hover('widow', height);
    const w = s.get('widow');
    thread.position.copy(w.group.position).setY(w.group.position.y + height + 3.6);
    thread.scale.y = 30;
    (thread.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - smooth(9, 11, t));
    if (t > 12) s.travel('widow', [0, -11], [2.4, -10.6], 12, 18, false);
    if (t > 18) s.travel('widow', [2.4, -10.6], [-1.6, -10.8], 18, 24, false);
    s.face('widow', Math.atan2(-w.group.position.x, 4 - w.group.position.z));
    s.act('widow', t > 21 ? 'windup' : 'idle', smooth(21, 24, t), 'screech');
    BROOD.forEach((_, i) => s.act(`egg${i}`, 'idle'));
    strands.forEach((m, i) => { m.rotation.z = Math.sin(t * 0.7 + i) * 0.04; m.rotation.x = Math.cos(t * 0.5 + i * 1.3) * 0.03; });
  },
};

const WIDOW_FALL: Script = {
  id: 'widow-fall', region: 'loom', duration: 21, mood: 'deeps', toMood: { mood: 'edge', at: 10, seconds: 8 },
  camera: [
    { t: 0, p: G(0, 1.8, 2), l: G(0, 3, -11), fov: 52 },
    { t: 9, p: G(0, 1.4, 1), l: G(0, 8, -14), fov: 58 },
    { t: 21, p: G(0, 1.2, 3), l: G(0, 16, -18), fov: 60 },
  ],
  lines: [
    { at: 3, until: 7, text: 'Her brood goes still in the silk.', kind: 'caption' },
    { at: 8, until: 12, text: 'Whatever she stole to feed them drifts free.', kind: 'caption' },
    { at: 13.5, until: 18, text: 'The Deeps are a little less deep.', kind: 'caption' },
  ],
  build(s) {
    s.actor('widow', WIDOW, 0, -11, 0, 0, 0.5);
    BROOD.forEach(([x, z], i) => s.actor(`egg${i}`, EGG, x, z, i * 1.3, 0, i * 0.17));
    const colors = ['#ffd27a', '#9fe8ff', '#ffb3e6', '#d4ff9a', '#ffffff', '#c9a8ff'];
    const motes = BROOD.map(([x, z], i) => ({ from: s.at(x, z, 0.6), l: s.lumen(colors[i % colors.length], 0.4), at: 2 + i * 0.7 }));
    (s as Shot & { wf?: unknown }).wf = { motes };
  },
  tick(s, t) {
    s.act('widow', 'dead', smooth(0.5, 6, t) * 0.999);
    const { motes } = (s as Shot & { wf: { motes: Array<{ from: THREE.Vector3; l: ReturnType<Shot['lumen']>; at: number }> } }).wf;
    motes.forEach(({ from, l, at }, i) => {
      s.act(`egg${i}`, 'idle');
      s.get(`egg${i}`).overrides.dissolve = smooth(at, at + 1.5, t);
      const open = smooth(at, at + 0.6, t);
      l.place(from.clone().add(new THREE.Vector3(Math.sin(t + at) * 1.5 * open, smooth(at + 0.4, at + 7, t) * 24, 0)));
      l.sprite.material.opacity = open * (1 - smooth(at + 6, at + 8, t));
    });
  },
};

/* ═══════════════════════════════════ THE KINDLER ═══════════════════════════════════ */

const KINDLER: Script = {
  id: 'kindler', region: 'origin', duration: 31, mood: 'throne', memory: true,
  camera: [
    { t: 0, p: G(0, 1.1, 15.6), l: G(0, 0.6, 13), fov: 42 },
    { t: 9, p: G(0, 1.4, 16.4), l: G(0, 0.8, 13), fov: 48 },
    { t: 16, p: G(0, 0.95, 14.2), l: G(0, 0.75, 13), fov: 34 },
    { t: 19, p: G(0, 0.85, 13.35), l: G(0, 0.75, 12.4), fov: 30 },
    { ...GAME_VIEW, t: 31, fov: 60 },
  ],
  lines: [
    { at: 2, until: 6, text: 'When the last lantern-flower began to close…', kind: 'caption' },
    { at: 7.5, until: 11.5, text: '…the wood gathered everything it had left.', kind: 'caption' },
    { at: 12, until: 15.6, text: 'Every memory of morning. Every warm thing.', kind: 'caption' },
    { at: 16, until: 19.2, text: 'The last flower opened again. This time something inside it took a breath.', kind: 'caption' },
    { at: 20.5, until: 23.6, text: 'It made you.', kind: 'whisper' },
    { at: 24.5, until: 29.5, text: 'That is why your hands burn.', kind: 'caption' },
  ],
  build(s) {
    hands(s);
    const flower = lanternFlower(0.75);
    flower.group.position.copy(s.at(0, 13));
    s.add(flower.group);
    const colors = ['#ffd27a', '#9fe8ff', '#ffb3e6', '#d4ff9a', '#ffffff', '#ffcf7a', '#bfe3ff', '#c9a8ff', '#9ff0d4', '#ffe7a3', '#ffd6f0', '#fff3a8'];
    const gather = colors.map((c, i) => ({ l: s.lumen(c, 0.3), from: v(G(Math.cos(i * 0.52) * 18, 1 + (i % 4) * 1.5, 13 + Math.sin(i * 0.52) * 18)) }));
    (s as Shot & { kd?: unknown }).kd = { flower, gather };
  },
  tick(s, t) {
    const { flower, gather } = (s as Shot & { kd: { flower: ReturnType<typeof lanternFlower>; gather: Array<{ l: ReturnType<Shot['lumen']>; from: THREE.Vector3 }> } }).kd;
    const closing = 0.5 * (1 - smooth(0, 8, t));
    const burst = smooth(15, 17, t);
    flower.set(closing + burst, 0.35 * (1 - smooth(0, 8, t)) + burst * 1.5, t);
    const heart = flower.group.position.clone().setY(flower.group.position.y + 0.72);
    gather.forEach(({ l, from }, i) => {
      const k = smooth(8 + i * 0.25, 14 + i * 0.1, t);
      l.place(from.clone().lerp(heart, k).add(new THREE.Vector3(0, Math.sin(k * Math.PI) * 3, 0)));
      l.sprite.material.opacity = smooth(7.5, 9, t) * (1 - smooth(14.5, 15.2, t));
    });
    if (t > 15 && t < 15.2) { s.stage.flash('#fff2d0', 0.5); s.stage.light(heart, new THREE.Color('#ffe7a3'), 10, 1.2, 10); }
    s.stage.illuminate(0, heart, new THREE.Color('#ffe2b0'), burst * 2.2 + (1 - smooth(0, 8, t)) * 0.5, 6);
    if (t > 18.8 && t < 19) s.stage.flash('#ffffff', 0.9);
    s.act('hands', t < 19 ? 'idle' : 'strike', smooth(20, 27, t));
    if (t >= 19) s.act('hands', t < 22 ? 'windup' : 'strike', t < 22 ? smooth(19, 22, t) : smooth(22, 27, t));
  },
};

/* ═══════════════════════════════════ THE UNLIT KING ═══════════════════════════════════ */

const seatedCloth=new WeakMap<Shot,ReturnType<typeof seatRobe>>();
const KING: Script = {
  id: 'king', region: 'throne', duration: 31, mood: 'throne',
  camera: [
    // From the last warm pool, cross slowly into his shade. Stay below the
    // outstretched palm until the final wide lets us see how far he has come.
    { t: 0, p: G(2.14, 1.58, 7), l: G(-.94, 4.17, -16), fov: 37 },
    { t: 8.7, p: G(1.26, 1.78, -1.15), l: G(-.44, 4.37, -16), fov: 38 },
    { t: 13.8, p: G(1.25, 1.58, -2.8), l: G(0, 5.60, -14.6), fov: 46 },
    { t: 17.2, p: G(1.56, 2.42, -4.2), l: G(0, 6.65, -13.8), fov: 44 },
    { t: 22, p: G(.96, 5.87, -7.7), l: G(0, 7.13, -13.56), fov: 34 },
    { t: 25.8, p: G(1.87, 5.74, -5.72), l: G(-.59, 6.84, -13.26), fov: 36 },
    { t: 31, p: G(.91, 1.85, 5.52), l: G(0, 5.12, -14), fov: 44 },
  ],
  sounds:[{at:10.32,kind:'bone-creak'}],
  title: { at: 16, until: 21, name: 'The Hollow', subtitle: 'Who Forgot the Way Home' },
  lines: [
    { at: 4, until: 8, speaker: 'The Hollow', text: 'There you are. I counted one too few.' },
    { at: 14.5, until: 18.5, text: 'The light in his chest is warm. The air around it is bitter cold.', kind: 'caption' },
    { at: 23.2, until: 27.3, speaker: 'The Hollow', text: 'Come here, little light. You’ll be safe with the others.' },
  ],
  build(s) {
    seatedCloth.set(s,seatRobe(s,s.actor('king', UNLIT_KING, 0, -16, 0, 0, 0.5)));
  },
  tick(s, t) {
    const king=s.get('king'), actor=s.actors.get('king')!;
    const notice=smooth(1.73,3.64,t), listen=bump(4.14,7.63,t);
    const brace=bump(8.4,12.86,t), rise=smooth(10.18,14.15,t),sit=1-rise;
    const step=bump(12.76,15.78,t), settle=bump(15.31,16.83,t);
    const offer=smooth(22.04,25.17,t), palm=smooth(23.25,25.91,t);
    const gather=smooth(26.52,28.44,t);
    const z=-16+1.48*smooth(9.42,13.64,t)+.62*smooth(13.61,15.63,t);
    king.group.position.copy(s.at(-.13*step,z));
    actor.input.continuous=true;
    // His ear follows the sound, then he bears down on the living arms
    // of the seat. The hips come forward under the chest before he rises.
    actor.input.extra=({rig:r})=>{
      r.rotPair('thigh',-1.23*sit).rotPair('knee',1.31*sit)
        .scl('kneeL',0,.08*sit,0).scl('kneeR',0,.08*sit,0)
        .pos('hips',-.065*brace,-1.60*sit-.16*brace-.09*settle,-.4*sit)
        .rot('hips',0,-.08*step,.042*brace)
        .rot('thighL',-.23*step).rot('kneeL',.32*step)
        .rot('thighR',.18*step).rot('kneeR',.07*step)
        .rot('spine',.09*sit+.31*brace-.045*step+.078*settle,.096*step-.11*offer)
        .rot('neck',.14*(1-notice)-.14*brace-.07*offer)
        .rot('head',.19*(1-notice)-.09*listen-.18*brace,-.23*(1-notice),.11*listen)
        .rot('cape1',-.23*brace+.09*step).rot('cape2',.17*step-.10*settle);
      for(const side of ['L','R']){
        const pressure=bump(side==='L'?8.9:8.2,side==='L'?13.4:12.6,t);
        const sign=side==='L'?1:-1;
        // Let each shoulder blade slide down and out. Otherwise his
        // inhalation lifts the heels of both hands clear of the roots.
        r.pos('shoulder'+side,sign*.125*sit,-.145*sit+.075*pressure,.087*sit)
          .rot('shoulder'+side,.12*sit+.14*pressure,0,sign*.062*pressure)
          .rot('elbow'+side,-.13*sit+.21*pressure).rot('wrist'+side,-.30*sit+.10*pressure);
        // His claws hang over the lip. The last two trail the others off
        // the bark, then close first as the invitation becomes a demand.
        for(let i=0;i<5;i++){
          const digit=i===4?.55:1;
          const close=smooth(26.43-i*.13,27.8-i*.13,t);
          const clasp=digit*(.24*(1-smooth(10.64+i*.09,11.74+i*.09,t))
            +(side==='R'?.55*close-.15*palm:0));
          r.rot('digit'+i+side,-clasp,0,sign*(i-1.86)*.054*(side==='R'?palm-.81*close:0))
            .rot('tip'+i+side,-clasp*.85);
        }
      }
      r.rot('shoulderR',-.91*offer+.12*gather,-.04*offer,-.14*offer)
        .rot('elbowR',-.15*bump(22.46,25.83,t)-.22*gather)
        .rot('wristR',-.10*palm+.17*gather,-.46*palm,.41*palm)
        .rot('handR',-.16*palm+.14*gather);
    };
    s.afterPose=()=>{
      seatedCloth.get(s)?.(1-smooth(15.8,17.7,t));
      for(const side of ['L','R'] as const){
        const sign=side==='L'?1:-1;
        const release=side==='L'?smooth(11.21,12.84,t):smooth(10.79,12.27,t);
        if(release<1)plantHand(king,side,s.at(2.69*sign,-14.94,2.19),
          s.at(3.2*sign,-16.82,3.71),1-release,new THREE.Vector3(0,-.07,.02));
      }
      if(offer>0)plantHand(king,'R',s.at(-1.21-.145*gather,z+3.33-.34*gather,5.89-.14*gather),
        s.at(-2.58,z+1,4.72),offer);
    };
    s.act('king','idle');
    s.look('king',s.at(-2+2*notice,3,1.9));
    king.overrides.eyes=.41+.46*notice+.43*rise+.065*Math.sin(t*2);
    if(t>15.57)s.cue('weight',()=>s.stage.shake(.19));
    const pulse=bump(12.8,17.8,t);
    s.stage.illuminate(0,s.at(0, z+1.07+.68*brace,6.3-1.6*sit-.32*brace),
      new THREE.Color('#ffe7a3'),.58+.67*rise+.64*pulse,8);
  },
};

/* ═══════════════════════════════════ THE ENDING ═══════════════════════════════════ */

/** Tuck waits for one small friend before he leads the dance. Let the
 * Bloomkin see him first. The other dancers give them a clear downstage lane. */
function reunion(s:Shot,t:number){
  const open=27.22, turn=smooth(open,open+1.32,t);
  const run=t<open?0:t<open+1.32 ? (t-open)**2/2.64 : t-open-.66;
  const reach=smooth(22.76,23.83,t)*(1-smooth(25.10,26.48,t));
  const meet=s.at(.24,-5.49,.46);
  for(let i=0;i<4;i++){
    const name=`g${i}`, g=s.get(name), a=s.actors.get(name)!.input;
    const at=[20.25,26.6,27.27,27.05][i];
    if(t>at&&g.overrides.dissolve===1){delete g.overrides.dissolve;g.awaken(1.09);}
    const theta=1.93+i*Math.PI/2-.87*run;
    const x=Math.cos(theta),z=Math.sin(theta);
    g.group.position.copy(s.at(1.70*x,-7.5+1.70*z));
    a.velocity.set(1.479*z*turn,0,-1.479*x*turn);
    const facing=i===0?.35+.48*smooth(22.42,23.21,t):Math.atan2(-x,-z);
    const yaw=Math.atan2(z,-x);
    a.faceYaw=facing+turn*Math.atan2(Math.sin(yaw-facing),Math.cos(yaw-facing));
    a.progress=smooth(at,at+1.1,t);
    a.pose=a.progress<1?'stagger':t<open?'idle':'walk';
    a.look=i===0?meet.clone().lerp(s.camera.position,.46*smooth(24.24,25.41,t)):s.at(0,-7.5,.8);
    a.extra=({rig:r})=>{
      const beat=5.49*run+i*1.74;
      const skip=turn*Math.max(0,Math.sin(beat))**2;
      const lean=i===0?reach:0;
      const offer=lean*smooth(23.55,24.63,t);
      r.pos('hips',0,.087*skip-.107*lean,-.03*lean)
        .rotPair('knee',.54*lean).rotPair('thigh',-.26*lean)
        .rot('spine',.43*lean,0,-.1*skip-.09*lean)
        .rot('chest',.09*lean,.16*lean)
        .rot('head',-.37*lean,0,.16*lean-.12*skip)
        .rot('shoulderR',-.79*lean-.62*offer-turn*(.92+.54*Math.sin(beat)),.24*offer,-.47*turn)
        .rot('elbowR',-.47*lean+.34*offer-.4*skip).rot('handR',.16*lean,.58*offer,.42*offer)
        .rot('shoulderL',.09*lean-turn*(1.1-.45*Math.sin(beat)),0,.41*turn)
        .rot('elbowL',-.43*skip);
    };
  }
  for(let i=0;i<5;i++){
    const name=`b${i}`, b=s.get(name);
    const at=i===2?22.38:26+.32*i;
    if(t>at&&b.overrides.dissolve===1){delete b.overrides.dissolve;b.awaken(.76);}
    if(i===2){
      s.travel(name,[1.39,-5.29],[.24,-5.49],22.6,23.83);
      const a=s.actors.get(name)!.input;
      a.faceYaw=-1.29+.48*smooth(23.82,24.64,t);
      a.look=s.at(-.57,-5.9,.75);
      const rise=bump(24.18,25.23,t);
      a.extra=({rig:r})=>r.rot('head',-.28*rise,.14*rise,-.25*rise)
        .rot('earL',-.49*rise).rot('earR',.36*rise).rot('ear2R',-.23*rise);
      if(t>=26.48)s.travel(name,[.24,-5.49],[2.93,-6.42],26.48,29.64);
    }else{
      const side=i<2?-1:1,z=i===0||i===4?-9.6:-5.33;
      s.travel(name,[side*(5+i*.28),z+.56],[side*2.38,z],at+.25,at+3.74);
      s.look(name,s.at(0,-7.5,.51));
    }
  }
}

const ENDING: Script = {
  id: 'ending', fallenAt:[0,-12], region: 'throne', duration: 48, mood: 'throne', toMood: { mood: 'dawn', at: 11, seconds: 8 }, fadeOut: false,
  sounds: [{at:8.97,kind:'unbinding'},{at:18.85,kind:'first-bird'},{at:24.50,kind:'bloomkin'},
    {at:30.8,kind:'first-bird'}],
  camera: [
    { t: 0, p: G(0, 1.8, 2), l: G(0, 5, -12), fov: 50 },
    { t: 10, p: G(0, 2.6, 8), l: G(0, 9, -12), fov: 58 },
    { t: 15.6, p: G(1.65, 3.45, -7.0), l: G(0, 3.62, -11), fov: 42 },
    { t: 17.7, p: G(1.95, 3.24, -6.64), l: G(.12, 3.31, -11), fov: 43 },
    { t: 22.9, p: G(.12, 1.16, -3.35), l: G(-.16, .59, -5.92), fov: 42 },
    { t: 26.8, p: G(.38, .89, -3.25), l: G(-.19, .64, -5.98), fov: 41 },
    { t: 30.8, p: G(2.26, 1.48, -.16), l: G(0, .72, -7.55), fov: 46 },
    { t: 38, p: G(0, 6.5, 14), l: G(0, 2, -14), fov: 58 },
    { t: 48, p: G(0, 7.5, 18), l: G(0, 3, -16), fov: 60 },
  ],
  title: { at: 42, until: 48, name: 'The Hushwood Is Free', subtitle: 'Arcane' },
  lines: [
    { at: 3, until: 7, speaker: 'The Hollow', text: '…so warm.' },
    { at: 8.5, until: 11.2, text: 'His fingers open. Nothing follows when he pulls them away.', kind: 'caption' },
    { at: 12.5, until: 16.5, speaker: 'The Wanderer', text: 'I thought I’d hear them calling for me. Listen. They’re finding their own way home.' },
    { at: 19, until: 23, text: 'The Hushwood remembers its colours.', kind: 'caption' },
    { at: 24.2, until: 27.7, speaker: 'Tuck', text: 'Oh, there you are. I kept your place.' },
    { at: 31, until: 35, text: 'The flowers by the doors are opening. Someone will be able to walk home after dark again.', kind: 'caption' },
    { at: 37, until: 41, text: 'Thank you, Kindler.', kind: 'whisper' },
  ],
  build(s) {
    s.actor('king', UNLIT_KING, 0, -12, 0, 0, 0.5);
    const w = s.actor('warden', WARDEN, 0, -11, 0, 0, 0.4);
    w.group.scale.setScalar(0.55);
    w.overrides.dissolve = 1;
    const colors = ['#ffd27a', '#9fe8ff', '#ffb3e6', '#d4ff9a', '#ffffff', '#ffcf7a', '#bfe3ff', '#c9a8ff', '#9ff0d4', '#ffe7a3'];
    const lights = Array.from({ length: 30 }, (_, i) => ({ l: s.lumen(colors[i % colors.length], 0.4), dir: new THREE.Vector3(Math.cos(i * 2.4) * (8 + (i % 5) * 6), 6 + (i % 7) * 2, Math.sin(i * 2.4) * (8 + (i % 5) * 6) - 12) }));
    const field = flowerField(s.at(0, -6), 22, 900, (x,z) => s.ground(x,z));
    s.add(field.mesh);
    const flies = butterflies(26, s.at(0,-6), 8, (x,z)=>s.ground(x,z));
    s.add(flies.group);
    const blooms = [] as Array<ReturnType<typeof lanternFlower>>;
    for (let i = 0; i < 16; i++) {
      const f = lanternFlower(0.7 + (i % 3) * 0.15);
      const a = (i / 16) * TAU, r = 6 + (i % 4) * 2.2;
      // The low lens crosses the near lip of the circle as Tuck turns.
      // Pull its tallest flower into the bank beside the pair.
      f.group.position.copy(i===4?s.at(-3.16,-3.65):s.at(Math.cos(a)*r,-8+Math.sin(a)*r*.7));
      f.group.rotation.y = a;
      s.add(f.group);
      blooms.push(f);
    }
    const gnomes = [GNOME_DESIGNS.moss, GNOME_DESIGNS.ember, GNOME_DESIGNS.moss, GNOME_DESIGNS.ember];
    gnomes.forEach((d, i) => { const g = s.actor(`g${i}`, d, Math.cos(i * 1.57) * 1.6, -7.5 + Math.sin(i * 1.57) * 1.6, 0, 0, i * 0.23); g.overrides.dissolve = 1; });
    for (let i = 0; i < 5; i++) { const b = s.actor(`b${i}`, bloomkin(...BLOOMKIN_COATS[i]), -5 + i * 2.5, -4 + Math.sin(i * 2) * 2, 0.4, 0, i * 0.31); b.overrides.dissolve = 1; }
    (s as Shot & { en?: unknown }).en = { lights, field, flies, blooms };
  },
  tick(s, t) {
    const { lights, field, flies, blooms } = (s as Shot & { en: { lights: Array<{ l: ReturnType<Shot['lumen']>; dir: THREE.Vector3 }>; field: ReturnType<typeof flowerField>; flies: ReturnType<typeof butterflies>; blooms: Array<ReturnType<typeof lanternFlower>> } }).en;
    // The King kneels and the light he swallowed breaks out of him.
    s.act('king', 'dead', smooth(0, 7, t) * 0.4 + smooth(10, 16, t) * 0.6);
    const king = s.get('king');
    // He kneels first and only comes apart once the light has left him.
    king.overrides.dissolve = smooth(11, 16.5, t);
    king.overrides.eyes = 1 + smooth(2, 9, t) * 3;
    king.overrides.flash = 0.3 * smooth(4, 9, t) * (1 + Math.sin(t * 12) * 0.3);
    king.u.uFlashColor.value.set('#ffe7a3');
    s.afterPose=()=>{
      if(t>20){
        const floor=(x:number,z:number)=>s.ground(x,z);
        for(const [name,a] of s.actors)if(name.startsWith('g')||name.startsWith('b'))a.figure.seatContact(floor);
      }
      if(t>=12 && t<=20){
        // Seen again as the man at the crossing. Hang the alder face by its
        // leather tie from his fingers as he bows under its former weight.
        const man=s.get('warden'), head=man.bones.head, mask=man.bones.alderMask;
        const grip=man.bones.digit1R.getWorldPosition(new THREE.Vector3());
        const turn=man.group.getWorldQuaternion(new THREE.Quaternion()).multiply(
          new THREE.Quaternion().setFromEuler(new THREE.Euler(1.12,.08,.16+.07*Math.sin(t*2))));
        const tie=new THREE.Vector3(0,.195,-.846).multiplyScalar(man.group.scale.y).applyQuaternion(turn);
        mask.position.copy(head.worldToLocal(grip.sub(tie)));
        mask.quaternion.copy(head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn));
        mask.updateWorldMatrix(false,true);
      }
      const heart=king.bones.chest.localToWorld(new THREE.Vector3(0,-.14,.67));
      if (t > 9 && t < 9.2) { s.stage.flash('#fff6d8', 0.9); s.stage.shake(0.6); }
      lights.forEach(({ l, dir }, i) => {
        const k = smooth(9 + (i % 6) * 0.1, 15 + (i % 5), t);
        l.place(heart.clone().add(dir.clone().multiplyScalar(k)).add(new THREE.Vector3(0, Math.sin(k * Math.PI) * 4, 0)));
        l.sprite.material.opacity = smooth(8.9, 9.4, t) * (1 - smooth(17 + (i % 5), 20 + (i % 5), t) * 0.4);
      });
      s.stage.illuminate(0, heart, new THREE.Color('#fff2c8'), 3 * bump(8, 16, t), 30);
    };
    // In his place, the Warden: small again, warm-eyed. He bows, and goes into the light.
    const w = s.get('warden');
    w.overrides.dissolve = t < 12 ? 1 : t < 17 ? 1 - smooth(12, 14, t) : smooth(17, 19.5, t);
    const bow = bump(14.5, 17.5, t);
    const wa = s.actors.get('warden');
    if (wa) wa.input.extra = (an) => an.rig.rot('spine', 0.6 * bow).rot('head', 0.5 * bow).rotPair('shoulder', 0.3 * bow);
    // The freed wood: flowers open outward, lantern-flowers bloom, butterflies, gnomes dancing.
    field.set(smooth(14, 32, t), t);
    flies.update(t,s.camera.position,20.4);
    blooms.forEach((f, i) => f.set(smooth(16 + i * 0.4, 18 + i * 0.4, t), smooth(16 + i * 0.4, 18 + i * 0.4, t), t + i * 0.7));
    reunion(s,t);
    if (t > 18 && Math.random() < 0.5) {
      const x=(Math.random()-.5)*24,z=-8+(Math.random()-.5)*16;
      s.stage.particles.emit({ x, y: s.ground(x,z)+.5+Math.random()*3, z, vx: 0, vy: 0.2, vz: 0, color: new THREE.Color(Math.random() < 0.5 ? '#fff3a8' : '#d4ff9a'), size: 0.06, sizeEnd: 0.01, ttl: 2, drag: 1, style: 'glow' });
    }
  },
};

export const SCRIPTS: Record<string, Script> = Object.fromEntries([
  INTRO, TUCK, MATRON, MATRON_FALL, FLOWERS, GRAEL_SCENE, GRAEL_FALL, NAME, WARDEN_SCENE, WIDOW_SCENE, WIDOW_FALL, KINDLER, KING, ENDING,
  ...BOSS_STORIES,
].map((s) => [s.id, s]));
