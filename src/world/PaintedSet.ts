import { VALLEY_LIGHT_GLSL } from './render/ValleyLight.ts';
import barkProfiles from '../../art/sets/bark_profiles.json';
import { stoneBanks } from './render/StoneBank.ts';
import { seedGate } from './seedGate.ts';
import { trailLamps } from './trailLamps.ts';
import { TreeShelter } from './render/TreeShelter.ts';
import {crownSprays} from './render/CrownSprays.ts';
import {forestStands} from './render/SilverBirch.ts';
import {meadowOaks,meadowCrown} from './render/MeadowOaks.ts';
import {BANK_LIGHT_GLSL,CANOPY_LIGHT_GLSL,canopyLight,paintCanopyLight,branchPlan,skySpan} from './render/CanopyLight.ts';
import {lastGrove,lowBoughs} from './lastGrove.ts';
import { fracture, fractureMask } from './fx/fracture.ts';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BOWER_LAMP, LANTERN_GLSL, groveLamps, SPELL_LIGHTS, supperPot } from './LanternLighting.ts';
import { type PaintCamera, viewLogScore } from './paintedShots.ts';
import { forestLayout } from './spatial.ts';
import { clayBounds, footwayPaint } from './footwayPaint.ts';
import { turfGeometry } from './trailCut.ts';
import { trailMask } from './journeyFrame.ts';
import { GROUND, paintedGround, treePlacements } from './woodlandLayout.ts';
import { ForestTreeDetail } from './render/ForestTreeDetail.ts';
import { forestPaint } from './render/ForestPaint.ts';
import { INK } from './render/InkPaint.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';

/**
 * THE PAINTED SET
 * ───────────────
 * A place painted the way an animated series paints its backgrounds — composed through a camera and
 * repainted stroke by stroke (art/set_build.py, art/set_paint.py) — and stood up in the game by
 * projecting the painting onto the ground. Trees, stones and architecture carry their own
 * surface paint: every side remains drawn when the camera travels beyond a painting's viewpoint.
 * Creatures pass behind solid trunks, whose branches and crowns remain joined through a turn.
 *
 * Like a series, the set has a painting for every shot: the gameplay view's, and one for each cutscene
 * camera key that strays from it. Two paintings are projected at once; each frame the two that best
 * serve the camera are chosen and weighed, and each surface takes them in proportion to how well each
 * saw it, so a camera moving from one key to the next passes from one painting into the next. Ground
 * no painting saw keeps its terrain paint, and the sky beyond every frame is the live sky.
 */

interface SetMeta { position: [number, number, number]; lookAt: [number, number, number]; fov: number; aspect: number; near: number; far: number; width: number; height: number; depthMax: number; script?: string }

interface Painting { name: string; camera: PaintCamera; script?: string; paint: THREE.Texture; depth: THREE.Texture; vp: THREE.Matrix4; eye: THREE.Vector3 }

type Surface = 'ground' | 'tree' | 'rock' | 'sky';

const BASE = `${import.meta.env.BASE_URL ?? '/'}art/sets/`;

/** The two projected paintings and their weighing, shared by every surface of the set. */
function slotUniforms() {
  return {
    tPaintA: { value: null as THREE.Texture | null }, tDepthA: { value: null as THREE.Texture | null }, uPaintVPA: { value: new THREE.Matrix4() }, uPaintCamA: { value: new THREE.Vector3() },
    tPaintB: { value: null as THREE.Texture | null }, tDepthB: { value: null as THREE.Texture | null }, uPaintVPB: { value: new THREE.Matrix4() }, uPaintCamB: { value: new THREE.Vector3() },
    tClay:{value:null as THREE.Texture|null},uClayBounds:{value:clayBounds},
    tSward:{value:null as THREE.Texture|null},tTread:{value:null as THREE.Texture|null},uRoad:{value:0},uTrailSpan:{value:1},
    uMix: { value: 0 }, uDepthMax: { value: 400 }, uShotGround: { value: 0 },
  };
}
type Slots = ReturnType<typeof slotUniforms>;

function projectedMaterial(slots: Slots, surface: Surface, fallback: THREE.Color, tint: { value: THREE.Color }, time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: { SKY: surface === 'sky' ? 1 : 0, SWAY: surface === 'tree' ? 1 : 0, GROUND: surface === 'ground' ? 1 : 0 },
    side: surface === 'sky' ? THREE.BackSide : THREE.FrontSide,
    depthWrite: surface !== 'sky', vertexColors: true,
    uniforms: { uFracture:fracture,...slots, uFallback: { value: fallback }, uTint: tint, uTime: time, ...SPELL_LIGHTS, ...canopyLight,uLanterns:groveLamps, uSupperPot:supperPot, ...INK, uAir: FIGURE_LIGHT.uAir },
    vertexShader: /* glsl */`
      uniform float uTime;
      varying vec3 vRestWorld;
      varying vec3 vNormalW;
      varying vec3 vColor;
      varying vec2 vFold;
      attribute vec2 bankFold;
      void main() {
        vFold = bankFold;
        vColor = color.rgb;
        vec4 local = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
          n = mat3(instanceMatrix) * n;
        #endif
        vec4 world = modelMatrix * local;
        vRestWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * n);
        #if SWAY
          // Crowns breathe in the wind; the painting rides on them, sampled where the leaves rest.
          float h = max(0.0, position.y - 5.0);
          float gust = 0.6 + 0.4 * sin(uTime * 0.23 + world.x * 0.02);
          world.xyz += vec3(sin(uTime * 0.7 + world.x * 0.15 + world.z * 0.1), 0.0, cos(uTime * 0.55 + world.z * 0.13)) * h * 0.006 * gust;
        #endif
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tPaintA; uniform sampler2D tDepthA; uniform mat4 uPaintVPA; uniform vec3 uPaintCamA;
      uniform sampler2D tPaintB; uniform sampler2D tDepthB; uniform mat4 uPaintVPB; uniform vec3 uPaintCamB;
      uniform sampler2D tTread,tSward,tClay; uniform vec4 uClayBounds; uniform float uRoad,uTrailSpan;
      uniform vec4 uSupperPot;
      uniform float uMix; uniform float uDepthMax; uniform float uShotGround; uniform vec3 uFallback; uniform vec3 uTint; uniform float uTime,uDaylight;
      varying vec3 vRestWorld;
      varying vec3 vNormalW;
      varying vec3 vColor;
      varying vec2 vFold;
      uniform vec3 uFillDir; uniform vec3 uMoonDir; uniform vec3 uMidColor; uniform vec3 uLitColor; uniform vec3 uShadeColor; uniform vec3 uAir;
      ${fractureMask}
      ${LANTERN_GLSL}
      ${CANOPY_LIGHT_GLSL}
      ${BANK_LIGHT_GLSL}
      ${VALLEY_LIGHT_GLSL}
      float psHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float psNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(psHash(i), psHash(i + vec2(1.0, 0.0)), f.x), mix(psHash(i + vec2(0.0, 1.0)), psHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      // Clouds passing the moon: soft shadows drifting slowly over the floor and the trees.
      float cloudShade(vec3 w) {
        vec2 q = w.xz * 0.03 + vec2(uTime * 0.018, uTime * 0.007);
        float n = psNoise(q) * 0.65 + psNoise(q * 2.3 + 4.1) * 0.35;
        return 1.0 - 0.09 * smoothstep(0.42, 0.78, n);
      }
      // One painting's view of this point: its colour, and how surely it saw it (0 if not at all).
      vec3 project(sampler2D tPaint, sampler2D tDepth, mat4 vp, vec3 cam, out float seen) {
        vec4 clip = vp * vec4(vRestWorld, 1.0);
        vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
        vec2 inner = min(uv, 1.0 - uv);
        seen = clip.w > 0.0 ? smoothstep(0.0, 0.02, min(inner.x, inner.y)) : 0.0;
        if (seen > 0.0) {
          vec2 dRG = texture2D(tDepth, uv).rg;
          float painted = (dRG.r * 255.0 * 256.0 + dRG.g * 255.0) / 65535.0 * uDepthMax;
          #if SKY
            // A whole-scene painting must never paste its foreground trees onto the sky dome.
            seen *= step(uDepthMax - 0.1, painted);
          #else
            // Agreement is two-sided: a nearer floor cannot borrow a distant trunk or sky pixel.
            float error = abs(distance(vRestWorld, cam) - painted);
            float tolerance = max(0.12, painted * 0.004);
            seen *= 1.0 - smoothstep(tolerance, tolerance * 2.0, error);
          #endif
        }
        return texture2D(tPaint, uv).rgb;
      }
      void main() {
        #if GROUND
        if(insideFracture(vRestWorld.xz)) discard;
        #endif
        vec3 projected = vec3(0.0);
        float w = 0.0;
        #if GROUND
        // Gameplay can turn through the sides of the original painting. The floor carries its own
        // paint through those moves; authored cutscene shots still use their camera-matched art.
        if (uShotGround > 0.001)
        #endif
        {
          float seenA, seenB;
          vec3 a = project(tPaintA, tDepthA, uPaintVPA, uPaintCamA, seenA);
          vec3 b = project(tPaintB, tDepthB, uPaintVPB, uPaintCamB, seenB);
          float wA = (1.0 - uMix) * seenA, wB = uMix * seenB;
          w = wA + wB;
          projected = (a * wA + b * wB) / max(w, 1e-4);
        }
        #if SKY
          // Beyond every painting's frame the live sky shows through.
          if (w < 0.002) discard;
          vec3 col = projected * uTint;
        #else
          float light = dot(normalize(vNormalW), uFillDir) * 0.5 + 0.5;
          vec3 local = vColor * mix(uShadeColor, mix(uMidColor, uLitColor, smoothstep(0.72, 0.82, light)), smoothstep(0.4, 0.5, light));
          float moon=bankMoon(vRestWorld+vec3(0.,.075,0.),uTime);
          #if GROUND
            vec2 soil=vRestWorld.xz;
            vec4 trail=texture2D(tTread,soil/uTrailSpan+.5);
            float mould=psNoise(soil*vec2(.72,.52)+.49*psNoise(soil*.24));
            float brush=psNoise(soil*mat2(.90,.34,-.47,1.38));
            // A soft wash carries the larger road through the trees. The edge
            // of the compressed step breaks sharply across that same wash.
            // Confine the cut to the survey so fields never sprout stray paths.
            float nick=psNoise(soil*mat2(2.83,1.74,-2.51,3.28)+.54*mould);
            float wear=trail.r+(.42*(mould-.50)+.17*(brush-.5)+.24*(nick-.5))*smoothstep(0.,.19,trail.r);
            float crestMark=psNoise(soil*mat2(5.34,-2.67,2.23,4.68)+nick);
            float grade=smoothstep(.016,.74,wear);
            float tear=smoothstep(.16,.39,wear+.11*(crestMark-.5));
            float sleeve=(.55*grade+.45*tear)*uRoad;
            float yard=smoothstep(.04,.96,trail.b+(mould-.5)*.24)*uRoad;
            // Large fields of leaf mould and silt cut across the path. Sharper
            // edges belong to the shoulder that faces the sky.
            float slope=dot(normalize(vNormalW).xz,normalize(uMoonDir.xz));
            float cut=smoothstep(.33,.59,brush*.47+.53*mould+slope*1.65);
            // The long hue changes belong to the lay of the land. A smaller
            // turned face rests inside one of those broad areas of paint.
            float crest=smoothstep(.45,.59,brush*.43+.31*mould+.26*nick+slope*.66);
            vec3 soilDye=mix(vColor,vec3(.026,.024,.020),.37);
            vec3 bank=soilDye*mix(vec3(.39,.36,.50),vec3(.79,.65,.70),.57*cut+.19*mould+.24*crest);
            float verge=smoothstep(.03,.28,sleeve)*(1.-smoothstep(.36,.75,sleeve));
            bank*=1.-verge*.25;
            float ledge=(smoothstep(.11,.22,wear)-smoothstep(.23,.34,wear))*uRoad;
            float rut=smoothstep(.49,.78,wear)*(1.-smoothstep(.76,.94,wear))*uRoad;
            float damp=trail.g*uRoad*(1.-yard);
            vec3 loam=mix(bank*.65,vec3(.031,.023,.019),.67);
            float scuff=smoothstep(.36,.59,.56*mould+.44*brush+.08*trail.r+slope*.85);
            // Where the tread has rubbed the cool mould away, a warmer
            // ground shows through even in the shade. Leave the verge dark.
            float heel=smoothstep(.24,.90,sleeve)*(1.-.81*yard)*(1.-.66*damp);
            vec3 earth=mix(loam,vec3(.044,.031,.022),scuff);
            earth+=vec3(.034,.012,.002)*heel*(.27+.73*brush);
            earth=mix(earth,earth*vec3(.64,.70,.84),damp);
            earth*=.74+.17*crest+.11*nick-.13*rut*(1.-crest);
            float fleck=smoothstep(.51,.61,crestMark*.36+nick*.49+brush*.15);
            earth+=vec3(.0083,.0047,.0028)*fleck*(.36+.64*scuff);
            bank*=.92+.18*fleck;
            earth+=vec3(.012,.007,.004)*ledge*crest;
            local=mix(bank,earth,max(sleeve,yard));
            local=mix(local,earth*vec3(.80,.76,.74),yard*.60);
            float contact=max(trail.a,uRoad*textureLod(uBranches,branchUV(vRestWorld),0.).a);
            vec2 clayUV=(soil-uClayBounds.xy)/uClayBounds.zw;
            if(uRoad>.5 && all(greaterThanEqual(clayUV,vec2(0.))) && all(lessThanEqual(clayUV,vec2(1.)))){
              vec3 slip=texture2D(tClay,clayUV).rgb*(1.-yard);
              local*=1.-.93*slip.g;
              local+=slip.r*vec3(.078,.045,.025)*(.59+.41*brush);
              // A little sky in the wet hollow. Look up the reflected
              // sightline into the actual crowns. The dark silt stays
              // put as cool light moves across the lip on a return walk.
              float blur=max(.022,fwidth(slip.b)*.60);
              if(slip.b>.01){
                vec3 eye=normalize(cameraPosition-vRestWorld);
                vec3 wetNormal=normalize(mix(vec3(0.,1.,0.),vNormalW,.47));
                vec3 reflection=reflect(-eye,wetNormal);
                vec2 above=reflection.xz*(6.5/max(.38,reflection.y));
                float cover=boughCover(vec3(soil+above,0.).xzy);
                float pool=smoothstep(.052-blur,.085+blur,slip.b);
                float turn=smoothstep(.195-blur,.27+blur,slip.b);
                float lip=pool*(1.-smoothstep(.10-blur,.16+blur,slip.b));
                float sky=(1.-cover*.68)*(.35+.65*moon)*(.94-.67*max(0.,dot(eye,wetNormal)));
                float silver=smoothstep(.68-blur,.79+blur,slip.b);
                local*=1.-.29*pool-.38*lip;
                local+=vec3(.041,.076,.127)*sky*(.21*pool+.59*turn+.55*silver);
              }
            }
            // A root blocks the sky reflected by wet clay too. Hold a
            // narrow dark edge where wood enters the softer leaf mould.
            local*=mix(vec3(1.),vec3(.36,.42,.44),smoothstep(.035,.70,contact));
            local*=1.-.42*smoothstep(.49,.85,contact);
            // Blades spring from the shaded thatch of their own stand. Keep hoof-worn
            // clay exposed where a clump borders the walking line.
            float bed=texture2D(tSward,soil/uTrailSpan+.5).r*uRoad*(1.-.88*max(sleeve,yard));
            local=mix(local,local*vec3(.51,.59,.54)+vec3(.001,.002,.001),bed*(.78+.20*mould));
            // Leaf drifts follow the bank. One curled edge picks up light while the
            // buried half shares the value of the earth, especially under a root.
            vec2 grid=soil*3.15,cell=floor(grid);
            float seed=psHash(cell+3.);
            float wind=2.2+1.8*mould+dot(vNormalW.xz,vec2(-1.8,2.3));
            float angle=wind+(psHash(cell+7.)-.5)*2.65;
            vec2 q=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*
              (fract(grid)-.5-.36*(vec2(psHash(cell+11.),psHash(cell+21.))-.5));
            float span=mix(.15,.35,psHash(cell+9.)), along=q.x/span;
            float fold=q.y/span+.14*(along*along-.3)+.08*along;
            float leafWidth=.27*max(0.,1.-along*along)*(.78+.22*along);
            float edge=max(abs(along)-1.,abs(fold)-leafWidth),aa=max(.014,fwidth(edge));
            float leaf=(1.-smoothstep(-aa,aa,edge))*smoothstep(.76-.26*contact-.17*mould,.92-.14*mould,seed);
            leaf*=(1.-smoothstep(.13,.46,length(fwidth(grid))))*(1.-.81*max(sleeve,yard));
            // The wind scours the open ground and leaves pockets of litter
            // in the lee of a bank or a root. Keep the long soil strokes clear.
            float pocket=smoothstep(.42,.71,mould*.47+brush*.53+.33*bed+.46*contact+.24*verge);
            leaf*=.17+.83*pocket;
            vec3 litter=mix(vec3(.036,.021,.012),vec3(.113,.078,.040),smoothstep(-.07,.084,fold));
            local=mix(local,litter,leaf*(.32+.41*mould)*(1.-.37*bed));
            // At the broken part of the bank the underside carries
            // exposed clay. The lifted turn catches a narrow return.
            local=mix(local,vec3(.047,.029,.019)*(.64+.36*brush),vFold.y*.67);
            local*=1.+1.48*vFold.x;
            local*=mix(vec3(.77,.83,.89),vec3(1.12,1.05,.95),smoothstep(.54,.85,light));
            // Sunlight comes back to the live terrain. Keep the root pockets
            // cool and the little path through the flowering banks warm.
            if(uDaylight>0.){
              float drift=smoothstep(.32,.68,.62*mould+.38*brush+.09*slope);
              vec3 meadow=mix(vec3(.095,.126,.064),vec3(.233,.234,.083),drift);
              float track=max(.72*yard,sleeve)*(1.-.45*contact);
              vec3 morning=mix(meadow,vec3(.29,.189,.103)*(.78+.42*scuff),track);
              morning*=mix(vec3(.44,.57,.54),vec3(1.44,1.24,.89),moon);
              morning*=1.-.60*contact-.16*bed;
              morning=mix(morning,vec3(.17,.216,.19),damp*.51);
              morning=mix(morning,litter*1.7,leaf*.52);
              local=mix(local,morning,uDaylight);
            }
          #endif
          local*=mix(mix(vec3(.51,.59,.74),vec3(1.07,1.13,1.27),moon),vec3(1.),uDaylight);
          local*=skyUnderBoughs(vRestWorld,moon,1.-uDaylight);
          float air = (1.0 - exp(-max(length(vRestWorld - cameraPosition) - 8.0, 0.0) / 62.0)) * 0.92;
          local = mix(local, uAir, min(air, 0.88));
          float coverage = clamp(w * 8.0, 0.0, 1.0);
          #if GROUND
            coverage *= uShotGround*(1.-uDaylight);
            // The old plates have their own sun and their own shadows.
            // Borrow their pigment and broken brushwork at night without
            // letting them erase the relief and light of the living set.
            if(coverage>0.){
              vec3 weights=vec3(.26,.64,.10);
              float luma=dot(projected,weights);
              vec3 dye=projected/max(.004,luma);
              float wash=.68+.78*smoothstep(.008,.19,luma);
              vec3 stained=mix(local,dye*dot(local,weights),.39)*wash;
              projected=stained;
              coverage*=.68;
            }
          #endif
          vec3 col = mix(local, projected, coverage) * uTint * cloudShade(vRestWorld);
          float lamp=lanternIllumination(vRestWorld,normalize(vNormalW));
          col+=lamp*(mix(vColor,local,.62)*vec3(1.61,.83,.30)+vec3(.026,.012,.004))*(1.-coverage*.6);
          vec3 spill=spellIllumination(vRestWorld,normalize(vNormalW));
          #if GROUND
            // Even blue clay in full moon shadow has an ochre face when
            // the wick or a spell lights it. Keep the contact wash dark.
            vec3 pigment=mix(col,bank,.31)+vec3(.019,.012,.008)*(1.-contact);
            vec4 wick=uGladeLights[${BOWER_LAMP}];
            vec3 ray=wick.xyz-vRestWorld;
            float length2=dot(ray,ray);
            if(wick.w>0. && length2<14.){
              // The hanging light swings. Project the bowl's broad belly
              // onto the bank along the actual segment to the moving wick.
              vec3 toBelly=uSupperPot.xyz-vRestWorld;
              float d=clamp(dot(toBelly,ray)/max(.001,length2),0.,1.);
              float side=length(toBelly-d*ray);
              float r=uSupperPot.w;
              float shadow=1.-smoothstep(.65*r,1.19*r,side);
              float turn=max(0.,dot(normalize(vNormalW),ray)*inversesqrt(max(.001,length2)));
              float pool=1.-smoothstep(1.4,12.5,length2+.87*(brush-.5));
              col+=vec3(.138,.059,.016)*wick.w*pool*turn*(1.-shadow)*(1.-.7*bed);
            }
            col+=pigment*spill*1.2;
          #else
            col+=col*spill*1.2;
          #endif
        #endif
        #if GROUND
          col=valleyLight(col,vRestWorld,uAir,uDaylight);
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

async function loadPainting(dir: string, name: string): Promise<Painting> {
  const [metadata, painted, depthMap] = await Promise.allSettled([
    fetch(`${dir}/meta.json`).then((r) => { if (!r.ok) throw new Error(`no painting at ${dir} (${r.status})`); return r.json() as Promise<SetMeta>; }),
    new THREE.TextureLoader().loadAsync(`${dir}/paint.webp`),
    new THREE.TextureLoader().loadAsync(`${dir}/depth.png`),
  ]);
  if (metadata.status === 'rejected' || painted.status === 'rejected' || depthMap.status === 'rejected') {
    // The other resources can finish after the first failure; retain them until they can be freed.
    if (painted.status === 'fulfilled') painted.value.dispose();
    if (depthMap.status === 'fulfilled') depthMap.value.dispose();
    const failure = [metadata, painted, depthMap].find((r) => r.status === 'rejected') as PromiseRejectedResult;
    throw failure.reason;
  }
  const meta = metadata.value, paint = painted.value, depth = depthMap.value;
  paint.colorSpace = THREE.SRGBColorSpace;
  paint.anisotropy = 8;
  depth.colorSpace = THREE.NoColorSpace;
  // The packed R/G value is an affine encoding, so filtering then decoding is still linear depth.
  // Nearest sampling on a receding floor made every texel a different visibility terrace.
  depth.minFilter = THREE.LinearFilter; depth.magFilter = THREE.LinearFilter; depth.generateMipmaps = false;
  const cam = new THREE.PerspectiveCamera(meta.fov, meta.aspect, meta.near, meta.far);
  cam.position.fromArray(meta.position);
  cam.lookAt(new THREE.Vector3().fromArray(meta.lookAt));
  cam.updateMatrixWorld(true);
  return {
    name, script: meta.script, paint, depth, eye: cam.position.clone(),
    vp: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    camera: { name, position: meta.position, lookAt: meta.lookAt, fov: meta.fov, aspect: meta.aspect },
  };
}

export class PaintedSet {
  readonly group = new THREE.Group();
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly banks: THREE.InstancedMesh[] = [];
  private readonly treeDetail: ForestTreeDetail[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly slots = slotUniforms();
  /** A region not yet painted borrows this painting, retinted. */
  private readonly tint = { value: new THREE.Color(1, 1, 1) };
  private readonly shots = new Map<string, Painting>();
  private shotScript: string | null = null;
  private shotGeneration = 0;
  private loadingShots: Promise<void> | null = null;
  private manifest: Array<{ name: string; script: string }> = [];
  private slotA: Painting | null = null;
  private slotB: Painting | null = null;
  private readonly eye = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  /** The gameplay view painted in each region's light (the same view, so only the painting differs). */
  private readonly regionPaints = new Map<string, THREE.Texture>();
  private readonly regionLoads = new Map<string, Promise<THREE.Texture | null>>();
  private region = '';
  private canopy?:ReturnType<typeof paintCanopyLight>;
  private verge?:THREE.Mesh;
  private readonly youngOaks=new THREE.Group();
  private readonly branches=branchPlan();
  private disposed = false;
  private readonly soilHeights: THREE.DataTexture;
  private readonly barkPaints: THREE.Texture[] = [];
  private readonly crownPaints=new Map<string,THREE.Texture>();

  private constructor(private readonly name: string, private readonly gameplay: Painting, private readonly time: {value:number}) {
    this.group.name = 'Painted set';
    const {positions}=paintedGround(), stride=GROUND.seg+1;
    const height=new Float32Array(stride*stride);
    for(let i=0;i<height.length;i++)height[i]=positions[i*3+1];
    this.soilHeights=new THREE.DataTexture(height,stride,stride,THREE.RedFormat,THREE.FloatType);
    this.soilHeights.needsUpdate=true;
  }

  /** Load a painted set by name, or null if it has not been built. */
  static async load(name: string, renderer:THREE.WebGLRenderer,time:{value:number},sward?:THREE.Texture): Promise<PaintedSet | null> {
    try {
      const [painting, proxies, manifest] = await Promise.all([
        loadPainting(`${BASE}${name}`, name),
        new GLTFLoader().loadAsync(`${BASE}${name}/proxies.glb`),
        fetch(`${BASE}${name}/shots.json`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      ]);
      const set = new PaintedSet(name, painting,time);
      set.slots.tSward.value=sward??null;
      set.manifest = Array.isArray(manifest) ? manifest : [];
      set.build(proxies.scene);
      set.canopy=paintCanopyLight(renderer,set.group,set.soilHeights,set.youngOaks,set.branches);
      set.assign(painting, painting, 0);
      return set;
    } catch (error) {
      console.info(`[arcane] painted set "${name}" is not available; the cut-out wood stands instead`, error);
      return null;
    }
  }

  setTrailVisible(visible:boolean) {
    this.slots.uRoad.value=visible?1:0;
    if(this.verge)this.verge.visible=visible;
    this.canopy?.showTrail(visible);
  }

  private build(proxies: THREE.Object3D): void {
    const make = (surface: Surface, fallback: string) => {
      const m = projectedMaterial(this.slots, surface, new THREE.Color(fallback), this.tint, this.time);
      this.materials.push(m);
      return m;
    };
    const sites = forestLayout();
    // The ground: the very terrain the creatures walk on.
    this.slots.tClay.value=footwayPaint();
    const mask=trailMask();
    this.slots.tTread.value=mask.texture;this.slots.uTrailSpan.value=mask.span;
    const gd = paintedGround();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(gd.positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(gd.colors, 3));
    g.setIndex(new THREE.BufferAttribute(gd.index, 1));
    g.computeVertexNormals();
    this.geometries.push(g);
    const ground = new THREE.Mesh(g, make('ground', '#1f2620'));
    Object.assign(ground.material.defaultAttributeValues,{bankFold:[0,0]});
    const cuts=turfGeometry();
    this.geometries.push(cuts);
    this.verge=new THREE.Mesh(cuts,ground.material);
    this.verge.name='Broken turf';
    this.verge.visible=false;
    ground.add(this.verge);
    ground.name = 'Painted ground';
    this.group.add(ground);
    // Trunks and stones: the painting's stand-ins, where the layout put them.
    const kinds = new Map<string, THREE.BufferGeometry>();
    const statics: THREE.Mesh[] = [];
    const carriers = new Set<THREE.Material>();
    proxies.updateMatrixWorld(true);
    proxies.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((material) => carriers.add(material));
      this.geometries.push(m.geometry);
      if (m.name.startsWith('static-')) statics.push(m); else kinds.set(m.name, m.geometry);
    });
    for (const material of carriers) material.dispose();
    const byKind = new Map<string, ReturnType<typeof treePlacements>>();
    for (const t of treePlacements(sites)) {
      if (!byKind.has(t.kind)) byKind.set(t.kind, []);
      byKind.get(t.kind)!.push(t);
    }
    const ledgeMaterial = forestPaint(this.time, this.tint, 'outcrop');
    const stoneMaterial = forestPaint(this.time, this.tint, 'stone');
    const propMaterial = forestPaint(this.time, this.tint, 'prop');
    const glowMaterial = forestPaint(this.time, this.tint, 'glow');
    this.materials.push(ledgeMaterial, stoneMaterial, propMaterial, glowMaterial);
    const young=lastGrove();
    this.youngOaks.name='The Wood Without Sky';
    this.group.add(this.youngOaks);
    for (const [kind, trees] of byKind) {
      const family=kind.split('_')[0];
      const treeMaterial=forestPaint(this.time,this.tint,'tree',family);
      treeMaterial.uniforms.uSoilHeights={value:this.soilHeights};
      this.materials.push(treeMaterial);
      const profile=barkProfiles[kind as keyof typeof barkProfiles];
      if(profile){
        treeMaterial.uniforms.uBole.value.set(...profile.lean as [number,number],profile.height);
        new THREE.TextureLoader().load(`${BASE}${this.name}/${kind}-bark.webp`, texture=>{
          if(this.disposed){texture.dispose();return;}
          texture.wrapS=THREE.RepeatWrapping;
          texture.anisotropy=4;
          this.barkPaints.push(texture);
          treeMaterial.uniforms.uBark.value=texture;
          treeMaterial.uniforms.uHasBark.value=1;
        });
      }
      if(family==='birch'||family==='oak'){
        let paint=this.crownPaints.get(family);
        if(!paint){
          paint=new THREE.TextureLoader().load(`${BASE}${this.name}/${family}-crown.webp`);
          paint.wrapS=paint.wrapT=THREE.RepeatWrapping;
          paint.anisotropy=4;
          this.crownPaints.set(family,paint);
        }
        treeMaterial.uniforms.uCrown.value=paint;
      }
      const stands=forestStands(kind,trees,kinds,this.geometries);
      for(const [index,[list,models]] of stands.entries()){
        const {open,sheltered}=meadowOaks(list);
        const full=models.get(kind);
        const shelter=full ? new TreeShelter(full) : undefined;
        shelter?.stampRoots(sheltered,mask.texture,mask.span);
        shelter?.stampSky(sheltered,this.branches,skySpan,0);
        const geometries=[kind,kind+'-lod1',kind+'-lod2'].flatMap((key,tier)=>{
          const base=models.get(key);
          if(!base)return [];
          const crown=crownSprays(base,kind,tier,full);
          shelter?.shade(crown);
          if(crown!==base)this.geometries.push(crown);
          return [crown];
        });
        if(!geometries.length)continue;
        if(open.length){
          const swept=geometries.map(g=>meadowCrown(g,kind));
          this.geometries.push(...swept);
          const cover=new TreeShelter(swept[0]);
          cover.stampSky(open,this.branches,skySpan,0);
          cover.stampRoots(open,mask.texture,mask.span);
          for(const g of swept)cover.shade(g);
          this.treeDetail.push(new ForestTreeDetail(this.group,swept,treeMaterial,open));
        }
        if(sheltered.length)this.treeDetail.push(new ForestTreeDetail(this.group,geometries,treeMaterial,sheltered));
        // The birch family has two stands. Plant the inner grove only once.
        if(index>0)continue;
        const planting=young.filter(t=>t.kind===kind);
        if(planting.length){
          const copies=geometries.map(g=>lowBoughs(g,kind));
          this.geometries.push(...copies);
          const roof=new TreeShelter(copies[0]);
          roof.stampSky(planting,this.branches,skySpan,1);
          roof.stampRoots(planting,this.branches,skySpan);
          for(const copy of copies)roof.shade(copy);
          this.treeDetail.push(new ForestTreeDetail(this.youngOaks,copies,treeMaterial,planting));
        }
      }
    }
    for (const bank of stoneBanks(sites,ledgeMaterial,mask)) {
      this.banks.push(bank);
      this.geometries.push(bank.geometry);
      this.group.add(bank);
    }
    // The old lamp proxies mark the same wicks as the live lanterns.
    // Keep just the new shell in the moon atlas and in the colour pass.
    const lamps=trailLamps(propMaterial,glowMaterial,mask);
    lamps.traverse(o=>{if(o instanceof THREE.Mesh)this.geometries.push(o.geometry);});
    this.group.add(lamps);
    for (const m of statics) {
      if(m.name.startsWith('static-lantern-'))continue;
      if(m.name.startsWith('static-gate')){
        const gate=seedGate(stoneMaterial,mask);
        this.geometries.push(gate.geometry);
        this.group.add(gate);
        continue;
      }
      const placed = new THREE.Mesh(m.geometry, m.name.includes('glass') ? glowMaterial : propMaterial);
      placed.applyMatrix4(m.matrixWorld);
      placed.name = `Painted ${m.name.slice(7)}`;
      this.group.add(placed);
    }
    // The living sky is directional and shares the region's light. Projecting a whole-scene image
    // onto a dome duplicated foreground trunks in the gaps whenever the camera left its keyframe.
  }

  private assign(a: Painting, b: Painting, mix: number): void {
    const s = this.slots;
    if (this.slotA !== a) { s.tPaintA.value = a.paint; s.tDepthA.value = a.depth; s.uPaintVPA.value.copy(a.vp); s.uPaintCamA.value.copy(a.eye); this.slotA = a; }
    if (this.slotB !== b) { s.tPaintB.value = b.paint; s.tDepthB.value = b.depth; s.uPaintVPB.value.copy(b.vp); s.uPaintCamB.value.copy(b.eye); this.slotB = b; }
    s.uMix.value = mix;
    s.uShotGround.value = (a === this.gameplay ? 0 : 1 - mix) + (b === this.gameplay ? 0 : mix);
  }

  /** Load a cutscene's own backgrounds (the shots its camera keys were painted for). */
  async prepareShots(script: string): Promise<void> {
    if (this.disposed) return;
    if (this.shotScript !== script) { this.releaseShots(); this.shotScript = script; }
    if (this.loadingShots) return this.loadingShots;
    const generation = this.shotGeneration;
    const wanted = this.manifest.filter((m) => m.script === script && !this.shots.has(m.name));
    const views = Promise.all(wanted.map((m) => loadPainting(`${BASE}${this.name}/shots/${m.name}`, m.name).catch(() => null))).then((loaded) => {
      for (const p of loaded) if (p) {
        if (this.disposed || generation !== this.shotGeneration) { p.paint.dispose(); p.depth.dispose(); }
        else this.shots.set(p.name, p);
      }
    });
    // The director selects this shot's region immediately after requesting its
    // cameras. Share its texture request and wait for the matching base painting.
    const region = Promise.resolve().then(() => generation === this.shotGeneration && wanted.length && this.region
      ? this.loadRegionPaint(this.region) : undefined);
    const pending = Promise.all([views, region]).then(() => undefined);
    this.loadingShots = pending;
    try { await pending; }
    finally { if (this.loadingShots === pending) this.loadingShots = null; }
  }

  /** Let the cutscene's backgrounds go; the gameplay painting stays. */
  releaseShots(): void {
    this.shotGeneration++;
    this.shotScript = null;
    this.loadingShots = null;
    this.assign(this.gameplay, this.gameplay, 0);
    for (const p of this.shots.values()) { p.paint.dispose(); p.depth.dispose(); }
    this.shots.clear();
  }

  setTint(color: THREE.Color): void { this.tint.value.copy(color); }

  /** The travelling ground uses its own surface paint. Only a projected shot
   * needs the 3072px region image as a companion to its camera paintings. */
  async useRegion(key: string): Promise<void> {
    if (this.disposed) return;
    this.region = key;
    if (this.shotScript && this.manifest.some(view => view.script === this.shotScript))
      await this.loadRegionPaint(key);
  }

  private async loadRegionPaint(key:string):Promise<void> {
    if (!this.regionPaints.has(this.name)) this.regionPaints.set(this.name, this.gameplay.paint);
    let paint = this.regionPaints.get(key);
    if (!paint) {
      let pending = this.regionLoads.get(key);
      if (!pending) {
        pending = new THREE.TextureLoader().loadAsync(`${BASE}${this.name}/regions/${key}/paint.webp`).catch(() => null).then((loaded) => {
          if (this.disposed) { loaded?.dispose(); return null; }
          const result = loaded ?? this.regionPaints.get(this.name)!;
          result.colorSpace = THREE.SRGBColorSpace;
          result.anisotropy = 8;
          this.regionPaints.set(key, result);
          return result;
        }).finally(() => this.regionLoads.delete(key));
        this.regionLoads.set(key, pending);
      }
      const loaded = await pending;
      if (!loaded || this.disposed) return;
      paint = loaded;
    }
    if (this.region !== key || !this.shotScript) return;
    this.gameplay.paint = paint;
    if (this.slotA === this.gameplay) this.slots.tPaintA.value = paint;
    if (this.slotB === this.gameplay) this.slots.tPaintB.value = paint;
  }

  update(camera?: THREE.PerspectiveCamera): void {
    if (camera) for (const trees of this.treeDetail) trees.update(camera.position.x,camera.position.z);
    if (!camera || !this.shots.size) {
      if (this.slotA !== this.gameplay || this.slots.uMix.value !== 0) this.assign(this.gameplay, this.gameplay, 0);
      return;
    }
    // The two paintings that best serve this camera, weighed by how well each does.
    // Rank in log space: long camera moves can put every raw exponential below floating-point
    // precision. Adding a floor there made unrelated paintings tie (including the gameplay view).
    const scored = [this.gameplay, ...this.shots.values()].map((p) => ({ p, s: viewLogScore(p.camera, camera, this.eye, this.dir) }));
    scored.sort((x, y) => y.s - x.s);
    const [first, second] = scored;
    // Keep each painting in the slot it already holds, so the weighing never jumps.
    let a = first, b = second;
    if (this.slotB === first.p || this.slotA === second.p) { a = second; b = first; }
    const weightA = Math.exp(a.s - first.s), weightB = Math.exp(b.s - first.s);
    this.assign(a.p, b.p, weightB / (weightA + weightB));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseShots();
    this.canopy?.dispose();
    this.branches.dispose();
    for(const texture of this.barkPaints)texture.dispose();
    for(const texture of this.crownPaints.values())texture.dispose();
    this.soilHeights.dispose();
    this.slots.tTread.value?.dispose();
    this.slots.tClay.value?.dispose();
    for (const trees of this.treeDetail) trees.dispose();
    for (const bank of this.banks) bank.dispose();
    for (const m of this.materials) m.dispose();
    for (const g of this.geometries) g.dispose();
    for (const t of new Set([this.gameplay.paint, this.gameplay.depth, ...this.regionPaints.values()])) t.dispose();
    this.regionPaints.clear();
    this.regionLoads.clear();
    this.group.removeFromParent();
  }
}
