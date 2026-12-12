import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tube, type V3 } from '../rig/Body.ts';
import { PAINTED_WORLD } from '../authored.ts';
import { soilSurface } from '../woodlandLayout.ts';
import { terrainHeight } from '../spatial.ts';
import { fracture, fractureMask, insideFracture } from './fracture.ts';

export const earthHeight = PAINTED_WORLD ? soilSurface : terrainHeight;

/** A pressure front follows the soil. Its leading edge is the radius used for contact. */
const sectors = 96;
const angles = Array.from({length:sectors+1}, (_,i) => {
  const theta = i*2*Math.PI/sectors;
  return {x:Math.cos(theta), z:Math.sin(theta), fold:.5 + .32*Math.sin(9*theta+.7) + .18*Math.cos(17*theta)};
});

export type WaveSurface = 'loam' | 'roots' | 'frost' | 'toll' | 'shadow';
const pigments: Record<WaveSurface, [string,string,string]> = {
  loam:['#483728','#ab865e','#71553c'], roots:['#41352a','#b7a26d','#839357'],
  frost:['#507886','#d2f2ed','#8cb7c7'], toll:['#6b6e83','#e2d3af','#a8b1c5'],
  shadow:['#332b46','#bdb1c6','#745287'],
};

export function waveFront(surface: WaveSurface): THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial> {
  const geometry = new THREE.PlaneGeometry(1,1,sectors,2);
  const colors: number[] = [];
  for (const pigment of pigments[surface]) {
    const color = new THREE.Color(pigment);
    for (const {fold} of angles) colors.push(color.r*(.72+.28*fold),color.g*(.72+.28*fold),color.b*(.72+.28*fold));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  (geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const front = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    vertexColors:true, transparent:true, depthWrite:false, side:THREE.DoubleSide, opacity:0,
  }));
  // Vertex positions grow outward in world space after creation.
  front.frustumCulled = false;
  return front;
}

export function advanceWave(mesh: THREE.Mesh, origin: THREE.Vector3, radius: number, surface: WaveSurface): void {
  const position = mesh.geometry.attributes.position;
  const earth = surface === 'loam' || surface === 'roots';
  for (let i=0; i<angles.length; i++) {
    const {x,z,fold} = angles[i];
    const width = Math.min(radius, earth ? .49+.45*fold : .18+.19*fold);
    for (let row=0; row<3; row++) {
      const r = radius - width*(1-row*.5);
      const wx = origin.x+x*r, wz = origin.z+z*r;
      const ridge = row === 1 ? (earth ? .16+.27*fold : .085+.10*fold)*Math.min(1,radius) : 0;
      position.setXYZ(i+row*angles.length, wx, earthHeight(wx,wz)+.055+ridge, wz);
    }
  }
  position.needsUpdate = true;
}

/** The wood bends over its quarry. The Hollow tries to hold the stolen light.
 * Both go through an intermediate pose so the tips travel round a joint. */
export function groundGrowth(hand: boolean): THREE.BufferGeometry {
  function pose(bend: number): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    function stroke(path: V3[], radii: number[], shade: string, tip: string, flatten=0, finer=false,
                    ends: 'round' | 'open' | 'knuckles' = 'round') {
      const part = tube(path, radii, { radial:finer ? 3:6, segments:finer ? 5:10,
        capStart:ends!=='open', capEnd:ends!=='open',
        flatten:{axis:[0,0,1],amount:flatten}, wobble:hand ? 0:.045 });
      const base = new THREE.Color(shade), end = new THREE.Color(tip), tint = new THREE.Color();
      const {position, grad, normal} = part.attributes;
      // Keep the palm low behind the row of knuckles when the grasp closes.
      if (ends==='knuckles') {
        const y = path[path.length-1][1];
        for (let i=0; i<position.count; i++) {
          if (position.getY(i)>y) position.setY(i,y+.22*(position.getY(i)-y));
        }
        part.computeVertexNormals();
      }
      const paint = new Float32Array(position.count*3);
      for (let i=0; i<position.count; i++) {
        const u = grad.getX(i);
        // Keep the roots buried in shade. Draw one curling, lighter plane
        // along the raised face instead of lighting every ridge equally.
        const turn = normal.getX(i)*Math.cos(u*3.4)+normal.getZ(i)*Math.sin(u*3.4);
        const lip = (finer ? .06 : .34)*THREE.MathUtils.smoothstep(turn,.56,.98)*Math.sin(Math.PI*u);
        const tipLight = THREE.MathUtils.smoothstep(u,.44,1);
        tint.copy(base).lerp(end,Math.min(1,lip+.8*tipLight))
          .multiplyScalar(.26+.74*THREE.MathUtils.smoothstep(position.getY(i),-.05,.55)).toArray(paint,3*i);
      }
      part.setAttribute('color', new THREE.BufferAttribute(paint,3));
      parts.push(part);
    }

    if (hand) {
      // The cuff and palm follow the same diagonal as the gold binding
      // on his sleeves. The amber slit shows only through the open grasp.
      stroke([[-.11,-.56,-.14],[.015,-.04,-.11],[-.079,.24,-.06],[-.045,.506,-.03]],
        [.38,.29,.209,.153],'#1c172c','#39324b',.1,false,'open');
      stroke([[-.052,.442,-.036],[-.05,.465,-.034],[-.041,.503,-.029],[-.039,.526,-.027]],
        [.145,.175,.169,.129],'#855334','#cc9a50',.1,false,'open');
      stroke([[-.029,.058,.153],[-.094,.217,.137],[-.067,.386,.129],[-.043,.491,.118]],
        [.029,.024,.019,.014],'#845827','#e2af69',.58,true);
      stroke([[-.04,.5,-.04],[-.03,.66,-.018],[.005,.82,.017],[.04,.96,.047],[.045,1.014,.062]],
        [.144,.155,.222,.257,.216],'#433757','#8c8294',.59,false,'knuckles');
      stroke([[-.054,.76,.117],[-.020,.884,.15],[.036,1.036,.163]],
        [.006,.052,.004],'#2d2038','#523553',.76,true);
      stroke([[-.032,.809,.132],[-.017,.884,.168],[.009,.956,.175]],
        [.003,.017,.002],'#ffc66e','#ffe7b0',.55,true);

      // Stagger the fold from little finger to index. Each segment turns
      // about its proximal joint and carries the following joint with it.
      const knuckles = [[-.153,1.018,.54],[-.023,1.055,.62],[.108,1.04,.56],[.225,.983,.452]];
      for (const [i,[x,y,len]] of knuckles.entries()) {
        const close = THREE.MathUtils.smoothstep(bend,.06*(3-i),1-.068*i);
        const fan = (i-1.45)*(.211-.157*close);
        const points: V3[] = [[x*.85,y-.111,.041],[x,y,.073]];
        let q=x, h=y, z=.073;
        for (const [joint,length] of [.43,.33,.24].entries()) {
          const angle = [.025,.225,.623][joint]+close*[.89,1.82,2.35][joint];
          q += len*length*Math.sin(fan);
          h += len*length*Math.cos(fan)*Math.cos(angle);
          z += len*length*Math.cos(fan)*Math.sin(angle);
          points.push([q,h,z]);
        }
        // Taper through the last joint into the nail. A second overlapping
        // shell would turn its edge into a dark ring during the curl.
        const tipAngle = .94 + 2.4*close;
        points.push([q+.014*fan,h+.053*Math.cos(tipAngle),z+.053*Math.sin(tipAngle)]);
        stroke(points,[.065,.057,.045,.052,.042,.039,.032,.024,.003],'#65577a','#cebfaf',.085);
      }
      stroke([[-.113,.722,.036],[-.219,.783,.062],[-.298,.84,.15],
        [-.373+.14*bend,.951,.21+.15*bend],[-.394+.28*bend,1.064-.12*bend,.26+.23*bend]],
        [.099,.078,.058,.049,.012],'#554567','#978692');
    } else {
      // A root unwinds into a hook. A strip of torn sapwood and the last
      // two leaves follow the sweep rather than growing on a separate axis.
      const crook: V3 = [.385,1.21-.07*bend,.24+.19*bend];
      const point: V3 = [.451-.26*bend,1.54-.66*bend*bend,.37+.43*bend];
      stroke([[-.17,-.58,-.22],[.012,-.05,-.03],[-.13,.41,.03],[-.032,.79,.066],
        [.203,1.056,.133],crook,point],[.436,.294,.198,.161,.128,.088,.009],'#714235','#d49357');
      stroke([[.058,-.17,.115],[-.08,.171,.24],[-.191,.426,.189],[-.14,.74,.17],
        [.111,1.033,.232],[.316,1.14-.06*bend,.262+.186*bend]],
        [.134,.097,.042,.029,.024,.004],'#493424','#ce9854');
      stroke([[-.117,.225,.025],[-.279,.478,.097],[-.488,.56,.172],[-.591,.826,.23],
        [-.506+.154*bend,1.083-.26*bend,.292+.25*bend]],
        [.162,.119,.088,.059,.004],'#77432e','#e2ba72');
      stroke([[-.459,.54,.171],[-.596,.585,.218],[-.727,.729,.311]], [.08,.053,.004],'#936043','#edc47b');
      stroke([[-.042,.71,.08],[.191,.81,.016],[.353,.841,-.113],[.439,.977,-.118]],
        [.124,.095,.047,.005],'#71402d','#d49950');
      stroke([[-.529,.634,.201],[-.705,.707,.196],[-.892,.769-.158*bend,.14+.083*bend]],
        [.009,.061,.003],'#586029','#bec56b',.82,true);
      stroke([[.307,1.14-.03*bend,.204+.11*bend],[.476,1.187,.163+.16*bend],
        [.665,1.274-.174*bend,.158+.22*bend]],[.018,.094,.002],'#656936','#c8c671',.8,true);
    }
    const geometry = mergeGeometries(parts)!;
    for (const part of parts) part.dispose();
    return geometry;
  }
  const open = pose(0);
  const poses = [pose(.5),pose(1)];
  for (const key of ['position','normal'] as const) open.morphAttributes[key] = poses.map(p => p.attributes[key]);
  for (const p of poses) p.dispose();
  return open;
}

/** The front reaches each mark in turn. Let the wrist take the weight,
 * seize, loosen and sink before the next stretch of ground falls still. */
export function liftGrowth(mesh: THREE.Mesh, phase: number, retract: number, hand: boolean) {
  const up = THREE.MathUtils.smoothstep(phase, -1.22,.37);
  const caught = THREE.MathUtils.smoothstep(phase,hand ? .1:-.16,hand ? 3.42:2.8);
  const slip = THREE.MathUtils.smoothstep(phase,4.4,9);
  const sink = Math.max(retract, THREE.MathUtils.smoothstep(phase,6.5,13.8));
  const curl = caught*(1 - slip*.6);
  mesh.visible = up > .01 && sink < .99 && !insideFracture(mesh.position.x,mesh.position.z);
  mesh.position.y = mesh.userData.base + mesh.scale.y * (-.055 - 2.12*(1-up) - 1.94*sink + .084*Math.sin(up*Math.PI) - .1*slip);
  mesh.rotation.x = -.18*(1-up) + (hand ? .212:.154)*caught - .103*slip;
  mesh.morphTargetInfluences![0] = 1-Math.abs(2*curl-1);
  mesh.morphTargetInfluences![1] = Math.max(0,2*curl-1);
}

/** One strip of displaced earth under the entire procession. The dark foot
 * appears just before the tips break through. A few clods lift at the edge,
 * then subside after the hand or root has pulled back underground. */
export function brokenEarth(shoots: THREE.Mesh[], hand: boolean) {
  const positions:number[]=[], faces:number[]=[], paint:number[]=[], profile:number[]=[];
  const soil = new THREE.Color('#0c0a11'), chip = new THREE.Color(hand ? '#77657e':'#816246');
  const tint = new THREE.Color();
  const rings = [0,.29,.35,.47,.68,.91];
  const sides = 16;
  for (const [i,shoot] of shoots.entries()) {
    const centre = shoot.position, radius = shoot.scale.y;
    for (let j=0; j<sides; j++) {
      const a = Math.PI*2*j/sides, angle = a + i*1.8;
      const rise = Math.max(0, .4 + .54*Math.cos(5*a+i) + .18*Math.sin(3*a));
      const size = radius*(.92 + .165*Math.sin(a*7+i));
      for (const [k,r] of rings.entries()) {
        const x = centre.x + Math.cos(angle)*size*r, z = centre.z + Math.sin(angle)*size*r;
        positions.push(x,earthHeight(x,z)+.016,z);
        profile.push(shoot.userData.along,k===2 ? .117*rise : k===3 ? .057*rise : 0);
        tint.copy(soil).lerp(chip, k===2 ? .72*rise : k===3 ? .36*rise : 0);
        paint.push(tint.r,tint.g,tint.b,[.93,.94,.9,.71,.28,0][k]);
        if(k>0){
          const prev = positions.length/3-1;
          const next = prev + (j===sides-1 ? 1-sides : 1)*rings.length;
          faces.push(prev-1,next-1,prev,prev,next-1,next);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('pigment',new THREE.Float32BufferAttribute(paint,4));
  geometry.setAttribute('lip',new THREE.Float32BufferAttribute(profile,2));
  geometry.setIndex(faces);
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    uniforms:{uFront:{value:0},uSink:{value:0},uFracture:fracture},
    vertexShader:`
      uniform float uFront,uSink;
      attribute vec2 lip;
      attribute vec4 pigment;
      varying vec4 vEarth;
      varying vec2 vSoil;
      void main(){
        vSoil=position.xz;
        float t=uFront-lip.x;
        float tear=smoothstep(-1.35,.45,t)*(1.-smoothstep(7.,14.,t))*(1.-uSink);
        vEarth=vec4(pigment.rgb,pigment.a*tear);
        vec3 p=position;
        p.y+=lip.y*tear;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec4 vEarth;
      varying vec2 vSoil;
      ${fractureMask}
      void main(){
        if(insideFracture(vSoil))discard;
        gl_FragColor=vEarth;
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geometry,material);
}
