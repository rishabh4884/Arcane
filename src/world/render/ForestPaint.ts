import { CANOPY_LIGHT_GLSL, canopyLight, seatRootsGLSL } from './CanopyLight.ts';
import * as THREE from 'three';
import { INK, INK_NOISE } from './InkPaint.ts';
import { FIGURE_LIGHT } from '../rig/figureMaterial.ts';
import { LANTERN_GLSL, groveLamps, SPELL_LIGHTS } from '../LanternLighting.ts';
import { wakeWind, wakeWindGLSL } from '../fx/wakeWind.ts';

/** Paint belongs to the wood, not to a camera. Broad cool shadows, warm lit planes and restrained
 * leaf marks share the cast's light while keeping the background's softer edge hierarchy. */
export function forestPaint(time: {value:number}, tint: {value:THREE.Color}, surface: 'tree' | 'stone' | 'prop' | 'glow',family='oak'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'Surface-painted forest', vertexColors: true,
    defines: { BIRCH:family==='birch'?1:0, SNAG:family==='snag'?1:0, TREE: surface === 'tree' ? 1 : 0, STONE: surface === 'stone' ? 1 : 0, LUMINOUS: surface === 'glow' ? 1 : 0 },
    uniforms: {...INK, ...SPELL_LIGHTS, ...canopyLight,uLanterns:groveLamps, uWakeWind: wakeWind, uAir: FIGURE_LIGHT.uAir, uTime: time, uTint: tint},
    vertexShader: /* glsl */`
      ${wakeWindGLSL}
      #if TREE
        attribute vec2 rootGrade;
        attribute float woodShelter;
        varying float vCover;
        ${seatRootsGLSL}
      #endif
      varying vec3 vModel; varying vec3 vColor; varying vec3 vWorld; varying vec3 vRest; varying vec3 vNormalW;
      varying float vLeaf;
      uniform float uTime;
      void main() {
        #if TREE
          vCover=woodShelter;
        #endif
        vModel = position;
        vColor = color.rgb;
        #ifdef USE_COLOR_ALPHA
          vLeaf = color.a;
        #else
          vLeaf = 0.0;
        #endif
        vec4 local = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
          #if TREE
            local.y+=seatRoots(local.xyz,instanceMatrix[3].xyz,position,rootGrade);
          #endif
          // Inverse scale before rotation: rocks have non-uniform instance scales.
          mat3 im = mat3(instanceMatrix);
          n /= vec3(dot(im[0],im[0]), dot(im[1],im[1]), dot(im[2],im[2]));
          n = im * n;
        #endif
        vec4 world = modelMatrix * local;
        vRest = world.xyz;
        #ifdef USE_INSTANCING
          vec2 shove = rootShock((modelMatrix * instanceMatrix[3]).xz);
          #if TREE
            world.xz += shove * clamp(position.y * 0.047, 0.0, 0.56);
          #elif STONE
            world.y += length(shove) * 0.18 / max(1.0, length(instanceMatrix[0].xyz));
          #endif
        #endif
        #if TREE
          float h = max(position.y - 3.0, 0.0);
          float phase = world.x * 0.09 + world.z * 0.07;
          float gust = sin(uTime * 0.67 + phase) * 0.7 + sin(uTime * 1.11 + phase * 1.8) * 0.3;
          float twig=sin(uTime*1.09+phase*.9-h*.69+position.x*.85);
          world.xz+=vec2(.029,.016)*vLeaf*(gust*.48+twig*.52)*smoothstep(3.,8.,position.y);
          world.xz += vec2(gust, sin(uTime * 0.51 + phase)) * h * h * 0.0009;
        #endif
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      #if TREE
        varying float vCover;
      #endif
      uniform vec3 uFillDir; uniform vec3 uMoonDir; uniform vec3 uLitColor; uniform vec3 uMidColor;
      uniform vec3 uShadeColor; uniform vec3 uRimColor; uniform vec3 uAir; uniform vec3 uTint;
      varying vec3 vModel; varying vec3 vColor; varying vec3 vWorld; varying vec3 vRest; varying vec3 vNormalW; varying float vLeaf;
      ${INK_NOISE}
      ${LANTERN_GLSL}
      ${CANOPY_LIGHT_GLSL}
      void main() {
        vec3 n = normalize(vNormalW);
        float leaf = smoothstep(0.25, 0.75, vLeaf);
        // A low-frequency brush only breaks the boundary of a painted shadow. No screen grain.
        float brush = ipNoise(vRest * vec3(1.1, 0.55, 1.1)) - 0.5;
        float light = dot(n, uFillDir) * 0.5 + 0.5 + brush * 0.07;
        float aa = max(fwidth(light) * 1.5, 0.035);
        float mid = smoothstep(0.43 - aa, 0.43 + aa, light);
        float top = smoothstep(0.76 - aa, 0.76 + aa, light);
        vec3 base = vColor;
        float dist = length(vWorld - cameraPosition);
        float readable = 1.0-smoothstep(13.0,38.0,dist);
        #if TREE
          // Long furrows follow the grain. Their banks pick up light; moss collects at the foot.
          vec2 grain = vModel.xz*3.5 + vec2(.27*sin(vModel.y*.83+vModel.x), .17*vModel.y);
          float seam = ipNoise(vec3(grain.x,vModel.y*.51,grain.y));
          float aaSeam = max(fwidth(seam)*1.6,.017);
          float cleft = 1.0-smoothstep(.26-aaSeam,.26+aaSeam,seam);
          float lip = smoothstep(.26-aaSeam,.28+aaSeam,seam)*(1.0-smoothstep(.31,.38,seam));
          float wood = readable*(1.0-leaf);
          // A turning ridge follows the trunk in angle and tapers out along its length.
          float angle=atan(vModel.z,vModel.x);
          float split=sin(angle*6.+vModel.y*.46+.46*sin(vModel.y*1.2+angle));
          float taper=smoothstep(-.23,.65,sin(vModel.y*1.19-angle*2.));
          float gouge=(1.-smoothstep(.02,.12+fwidth(split),abs(split)))*taper;
          #if BIRCH
            // Papery bark peels sideways. Lenticels collect on the sheltered end of a
            // curl and stop before they become stripes around the whole bole.
            float paper=vModel.y*2.65+.11*sin(angle*2.+vModel.y*.26);
            float peel=abs(fract(paper)-.52);
            float broken=smoothstep(.08,.69,sin(2.*angle+floor(paper)*2.39)+.27*cos(3.*angle));
            float nick=(1.-smoothstep(.027,.095+fwidth(paper),peel))*broken;
            base*=1.-wood*.56*nick;
            base+=wood*.048*broken*smoothstep(.04,.085,peel)*(1.-smoothstep(.10,.14,peel));
          #elif SNAG
            // Standing deadwood bleaches along its high grain. Its few deep
            // longitudinal checks taper before they meet the broken crown.
            base=mix(base,base*.85+vec3(.067,.06,.046),wood*smoothstep(-.1,.66,n.y+.6*n.z)*.64);
            base*=1.-wood*.59*gouge;
          #else
            // The fork has a painted collar baked from its own centerline.
            // Keep the long trunk checks below the first division.
            float bole=1.-smoothstep(2.45,4.20,vModel.y);
            base*=1.-wood*bole*(gouge*.32+cleft*.10);
            base+=wood*bole*(.013*lip+.035*smoothstep(.03,.11,split)*(1.-smoothstep(.12,.28,split))*taper)*vec3(1.,.68,.43);
            float rounded=smoothstep(-.46,.55,dot(n,uMoonDir));
            base=mix(base,base*vec3(1.10,1.05,.99),wood*rounded);
          #endif
          float damp = (1.0-smoothstep(.35,1.9,vModel.y+brush*.85))*smoothstep(-.17,.56,n.y+.6*brush);
          base = mix(base,base*vec3(.80,1.12,.67), .70*wood*damp);
        #elif STONE
          // Weathered strata cross the exposed face and disappear beneath lichen on the shoulders.
          float bedding = vModel.y*7.5 + 1.44*vModel.x - .72*vModel.z + .85*brush;
          float split = 1.-smoothstep(.038,.095+fwidth(bedding),abs(fract(bedding)-.5));
          float breakUp = smoothstep(-.10,.23,brush+.21*n.z);
          base *= 1.-.32*split*breakUp*readable;
          float crust = smoothstep(.44,.65,ipNoise(vModel*4.2+2.9)) * smoothstep(.25,.73,n.y);
          base = mix(base,base*.77+vec3(.055,.065,.034),crust*readable*.72);
        #endif
        vec3 shade = mix(uShadeColor, uMidColor, 0.22);
        vec3 col = base * mix(shade, mix(uMidColor, uLitColor, top), mid);
        // Foliage is grouped into overlapping lit shelves, not outlined one leaf at a time.
        float up = smoothstep(0.0, 0.6, n.y);
        float shelf = smoothstep(-.30,.28,n.y+.34*brush);
        col *= 1.0 + leaf * mix(-.19,.18,shelf);
        #if TREE
          float turn=smoothstep(-.50,.68,dot(n,uMoonDir));
          #if BIRCH
            col*=mix(vec3(.82,.85,1.13),vec3(1.11,1.07,.98),turn);
          #else
            col+=base*(1.-leaf)*vec3(.043,.038,.032)*smoothstep(-.40,.40,n.y)*turn;
          #endif
        #endif
        col += leaf * (1.-shelf) * base * vec3(.012,.019,.028);
        float dab = ipNoise(vRest * vec3(1.6, 3.4, 1.6));
        float dabAA = max(fwidth(dab), 0.025);
        float leafStroke = smoothstep(0.56 - dabAA, 0.56 + dabAA, dab);
        col = mix(col, col * 1.16 + base * uLitColor * 0.035, leafStroke * leaf * (0.18 + up * 0.42));
        float rim = smoothstep(0.58, 0.78, dot(n, uMoonDir));
        col = mix(col, base * uLitColor + uRimColor * 0.055, rim * 0.35);
        float moon=moonThroughWood(vWorld+n*.12);
        col*=mix(vec3(.52,.61,.74),vec3(1.0),moon);
        #if TREE
          float pocket=vCover*(.30+.70*(1.-moon))*mix(.78,1.,1.-shelf);
          col*=mix(vec3(1.),vec3(.44,.55,.67),pocket);
          float edgeLight=(1.-vCover)*moon*max(0.,dot(n,uMoonDir));
          col+=base*edgeLight*mix(vec3(.16,.16,.17),vec3(.25,.32,.16),leaf);
        #endif
        float lamp=lanternIllumination(vWorld,n);
        col+=base*lamp*vec3(1.69,.84,.29);
        col += base * spellIllumination(vWorld) * 1.2;
        #if LUMINOUS
          col = base * 1.4;
        #else
          float air = (1.0 - exp(-max(dist - 8.0, 0.0) / 62.0)) * 0.92;
          col = mix(col, uAir, min(air, 0.88));
        #endif
        gl_FragColor = vec4(col * uTint, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
