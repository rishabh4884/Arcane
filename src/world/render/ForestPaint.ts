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
    uniforms: {uBark:{value:null},uBole:{value:new THREE.Vector3(0,0,1)},uHasBark:{value:0},...INK, ...SPELL_LIGHTS, ...canopyLight,uLanterns:groveLamps, uWakeWind: wakeWind, uAir: FIGURE_LIGHT.uAir, uTime: time, uTint: tint},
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
        uniform sampler2D uBark;
        uniform vec3 uBole;
        uniform float uHasBark;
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
        vec3 base = vColor;
        float dist = length(vWorld - cameraPosition);
        float readable = 1.0-smoothstep(13.0,38.0,dist);
        float brush = ipNoise(vRest * vec3(1.1, 0.55, 1.1)) - 0.5;
        #if TREE
          // Paint follows measured rings around this particular tree. Limbs passing
          // in front of the bole and the backs of cavities retain their sculpt paint.
          float t=vModel.y/uBole.z;
          vec2 radial=vModel.xz-uBole.xy*t*t;
          vec2 uv=vec2(atan(radial.y,radial.x+.000001)/6.2831853+.5,t);
          vec2 dx=dFdx(uv),dy=dFdy(uv);
          dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
          vec3 pigment=textureGrad(uBark,uv,dx,dy).rgb;
          float fit=1.-smoothstep(.075,.25,abs(pigment.b*4.-length(radial)));
          float wood=uHasBark*readable*(1.-leaf)*fit*smoothstep(-.024,.009,t)*(1.-smoothstep(.90,1.,t));
          float cut=pigment.r*wood, bank=pigment.g*wood;
          #if BIRCH
            base*=1.-.69*cut;
            base=mix(base,base*vec3(1.12,1.10,1.04)+vec3(.038,.032,.023),bank);
            float relief=(bank*.003-cut*.004);
          #else
            base*=1.-.72*cut;
            base+=bank*(base*vec3(.74,.58,.45)+vec3(.041,.033,.026));
            float relief=bank*.017-cut*.013;
          #endif
          // Turn the lifted bank toward local moon and spell light. Screen
          // derivatives recover the tangent directions on an instanced, sloping root.
          vec3 sx=dFdx(vWorld),sy=dFdy(vWorld);
          vec3 tx=cross(sy,n),ty=cross(n,sx);
          float determinant=dot(sx,tx);
          vec3 tilt=(tx*dFdx(relief)+ty*dFdy(relief))*sign(determinant)/max(abs(determinant),1.e-8);
          n=normalize(n-tilt/max(1.,length(tilt)*1.6));
        #elif STONE
          // Weathered strata cross the exposed face and disappear beneath lichen on the shoulders.
          float bedding = vModel.y*7.5 + 1.44*vModel.x - .72*vModel.z + .85*brush;
          float split = 1.-smoothstep(.038,.095+fwidth(bedding),abs(fract(bedding)-.5));
          float breakUp = smoothstep(-.10,.23,brush+.21*n.z);
          base *= 1.-.32*split*breakUp*readable;
          float crust = smoothstep(.44,.65,ipNoise(vModel*4.2+2.9)) * smoothstep(.25,.73,n.y);
          base = mix(base,base*.77+vec3(.055,.065,.034),crust*readable*.72);
        #endif
        float light=dot(n,uFillDir)*.5+.5+brush*.07;
        float aa=max(fwidth(light)*1.5,.035);
        float mid=smoothstep(.43-aa,.43+aa,light),top=smoothstep(.76-aa,.76+aa,light);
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
