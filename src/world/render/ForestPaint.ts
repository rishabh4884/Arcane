import { VALLEY_LIGHT_GLSL } from './ValleyLight.ts';
import { woodlandWindGLSL } from './woodlandWind.ts';
import { CANOPY_LIGHT_GLSL, canopyLight, seatRootsGLSL } from './CanopyLight.ts';
import * as THREE from 'three';
import { INK, INK_NOISE } from './InkPaint.ts';
import { FIGURE_LIGHT } from '../rig/figureMaterial.ts';
import { LANTERN_GLSL, groveLamps, SPELL_LIGHTS } from '../LanternLighting.ts';
import { wakeWind, wakeWindGLSL } from '../fx/wakeWind.ts';

/** Paint belongs to the wood, not to a camera. Broad cool shadows, warm lit planes and restrained
 * leaf marks share the cast's light while keeping the background's softer edge hierarchy. */
export function forestPaint(time: {value:number}, tint: {value:THREE.Color}, surface: 'tree' | 'stone' | 'outcrop' | 'prop' | 'glow',family='oak'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'Surface-painted forest', vertexColors: true,
    defines: { BIRCH:family==='birch'?1:0, SNAG:family==='snag'?1:0, TREE: surface === 'tree' ? 1 : 0, OUTCROP: surface === 'outcrop' ? 1 : 0, STONE: surface === 'stone' ? 1 : 0, LUMINOUS: surface === 'glow' ? 1 : 0 },
    uniforms: {uCrown:{value:null},uBark:{value:null},uBole:{value:new THREE.Vector3(0,0,1)},uHasBark:{value:0},...INK, ...SPELL_LIGHTS, ...canopyLight,uLanterns:groveLamps, uWakeWind: wakeWind, uAir: FIGURE_LIGHT.uAir, uTime: time, uTint: tint},
    vertexShader: /* glsl */`
      ${wakeWindGLSL}
      ${woodlandWindGLSL}
      #if TREE
        attribute float baseSoil;
        attribute vec3 barkPoint;
        attribute float woodShelter,sprayFlex;
        varying float vCover;
        varying vec3 vWoodNormal;
        ${seatRootsGLSL}
      #endif
      varying vec3 vModel; varying vec3 vColor; varying vec3 vWorld; varying vec3 vRest; varying vec3 vNormalW;
      #if OUTCROP
        varying float vExposure;
      #endif
      varying float vLeaf;
      uniform float uTime;
      void main() {
        #if TREE
          vCover=woodShelter;
          vWoodNormal=normal;
          vModel=barkPoint;
        #else
          vModel = position;
        #endif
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
            local.y+=seatRoots(local.xz,position,baseSoil);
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
          #elif OUTCROP
            float size=length(instanceMatrix[0].xyz);
            vExposure=smoothstep(.44,1.09,size);
            world.y+=length(shove)*.18*min(1.,size)/max(1.,size);
          #endif
        #endif
        #if TREE
          float h = max(position.y - 3.0, 0.0);
          float gust=woodlandWind(world.xz,uTime-.045*h);
          float tips=woodlandWind(world.xz,uTime-.045*h-.23);
          float tremor=sin(uTime*2.26-h*.68+vModel.x*1.29);
          // The near edge of a leaf bank turns over in the wake of its
          // branch. A short change of direction lets it settle between gusts.
          float curl=tips*sprayFlex;
          world.xz+=vec2(.108,.065)*curl*(1.+.35*tremor)*smoothstep(3.,8.,position.y);
          world.xz+=vec2(1.,.60)*gust*h*h*.0016;
          world.y+=curl*(.054*tremor-.038);
        #endif
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      #if TREE
        varying float vCover;
        varying vec3 vWoodNormal;
        uniform sampler2D uBark,uCrown;
        uniform vec3 uBole;
        uniform float uHasBark;
      #endif
      #if OUTCROP
        varying float vExposure;
      #endif
      uniform float uDaylight;
      uniform vec3 uFillDir; uniform vec3 uMoonDir; uniform vec3 uLitColor; uniform vec3 uMidColor;
      uniform vec3 uShadeColor; uniform vec3 uRimColor; uniform vec3 uAir; uniform vec3 uTint;
      varying vec3 vModel; varying vec3 vColor; varying vec3 vWorld; varying vec3 vRest; varying vec3 vNormalW; varying float vLeaf;
      ${INK_NOISE}
      ${LANTERN_GLSL}
      ${CANOPY_LIGHT_GLSL}
      ${VALLEY_LIGHT_GLSL}
      #if TREE
        // A continuous tent over three texels gives the distant cast shadow
        // a half-light edge on the trunk. Only compare depths, never average
        // the far blocker with the receiver itself.
        float moonOnWood(vec3 p) {
          if (uHasCanopy<.5) return 1.;
          vec3 uv=(uCanopyVP*vec4(p,1.)).xyz*.5+.5;
          if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))return 1.;
          vec2 size=vec2(textureSize(uCanopy,0));
          vec2 q=uv.xy*size;
          vec2 f=fract(q);
          vec2 w0=.5*(1.-f)*(1.-f),w2=.5*f*f,w1=1.-w0-w2;
          vec3 cols=vec3(w0.x,w1.x,w2.x),rows=vec3(w0.y,w1.y,w2.y);
          float visibility=0.;
          for (int j=0;j<3;j++) for (int i=0;i<3;i++) {
            vec2 tc=(floor(q)+vec2(i,j)-.5)/size;
            vec2 rg=texture2D(uCanopy,tc).rg;
            visibility+=cols[i]*rows[j]*smoothstep(uv.z-.0025,uv.z-.0006,rg.r+rg.g/255.);
          }
          return visibility;
        }
      #endif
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
            float peel=smoothstep(.22,.48,cut);
            base*=1.-.52*cut-.27*peel;
            base=mix(base,base*vec3(1.15,1.13,1.08)+vec3(.038,.032,.023),bank);
            float relief=(bank*.003-cut*.004);
          #else
            #if SNAG
              // Storm-stripped wood has a silvered outer face and a warmer
              // split. Suppress the old baked black streaks between them.
              float ash=dot(base,vec3(.25,.59,.16));
              vec3 silver=vec3(.94,.89,.82)*(.032+.38*ash);
              base=mix(base,silver,.70)*(1.-.46*cut);
              base+=bank*(base*vec3(.36,.27,.18)+vec3(.011,.008,.004));
              float relief=bank*.010-cut*.007;
            #else
              // The growth plate brushes out on the receding face. The
              // patches follow its turned edge through the root and fork.
              vec3 grain=vModel*vec3(6.7,2.73,6.7)+.63*vWoodNormal;
              grain.y+=1.66*length(radial);
              float fibre=ipNoise(grain)-.5;
              float exposed=dot(n,uFillDir);
              float wrist=(1.-smoothstep(1.1,2.7,vModel.y))*smoothstep(.35,.89,length(radial));
              float broken=.16*brush+.25*fibre;
              float pressure=bank+.12*exposed+.081*n.y+broken;
              float spread=max(.014,fwidth(pressure));
              float fold=smoothstep(.31-spread,.34+spread,pressure);
              float scuff=smoothstep(.54-spread,.56+spread,pressure);
              float nick=smoothstep(.30,.51,cut-broken);
              base*=1.-.34*cut-.19*nick;
              base+=wood*(.36*bank+.47*fold+.62*scuff)*
                  (base*vec3(.58,.41,.24)+vec3(.021,.011,.004));
              // Growth follows a damp shoulder over the knee. Break the
              // velvet at the crest and leave the standing wood bare.
              float north=dot(vWoodNormal,vec3(.22,.56,-.79));
              float slope=north+1.55*broken-.42*bank-.51*cut-.29*vModel.y;
              float velvet=wrist*(.53*smoothstep(.42,.45,slope)+.47*smoothstep(.58,.63,slope));
              vec3 moss=vec3(.058,.057,.019)+(.61*bank+.28*fold)*vec3(.076,.078,.026);
              base=mix(base,moss,.82*velvet);
              // A few connected, broken strokes in the direction of growth
              // between the deep creases. Let broad unmarked faces survive.
              float dryBrush=.94*fibre+.38*brush+.24*bank+.095*exposed;
              float pigmentEdge=max(.014,.65*fwidth(dryBrush));
              float tip=smoothstep(.29-pigmentEdge,.30+pigmentEdge,dryBrush);
              float heelCut=smoothstep(-.10-pigmentEdge,-.09+pigmentEdge,dryBrush-.31*cut);
              base*=1.+readable*(1.-leaf)*(.31*tip-.13*(1.-heelCut));
              float relief=bank*.010-cut*.009;
            #endif
          #endif
          #if !SNAG
            if(vLeaf>.93){
              // Wrap the sprays around the mass: fronts face out, the top
              // catches the moon and the tucked lower faces share a cool wash.
              vec3 blend=pow(abs(normalize(vWoodNormal)),vec3(6.));
              blend/=max(.0001,blend.x+blend.y+blend.z);
              vec3 p=vModel*.24;
              vec2 sweep=.061*vec2(sin(p.y*2.8+p.z),cos(p.x*2.3-p.y));
              vec3 layers=blend.x*texture2D(uCrown,p.zy+sweep).rgb
                        +blend.y*texture2D(uCrown,p.xz+sweep+.37).rgb
                        +blend.z*texture2D(uCrown,p.xy+sweep+.71).rgb;
              float visible=smoothstep(.08,.21,layers.b)*(1.-smoothstep(32.,64.,dist));
              // In sky-facing banks a few painted sprays turn over the top.
              // In the quiet underside the joined silhouette describes the leaves.
              float reveal=(1.-.71*vCover)*smoothstep(-.55,.56,n.y);
              visible*=.19+.81*reveal;
              base*=1.+visible*(layers.g*.76-layers.r*.67-.09);
              base+=visible*layers.g*layers.g*vec3(.018,.024,.009);
              relief+=visible*(layers.b-.40)*.052;
            }
          #endif
          // Turn the lifted bank toward local moon and spell light. Screen
          // derivatives recover the tangent directions on an instanced, sloping root.
          vec3 sx=dFdx(vWorld),sy=dFdy(vWorld);
          vec3 tx=cross(sy,n),ty=cross(n,sx);
          float determinant=dot(sx,tx);
          vec3 tilt=(tx*dFdx(relief)+ty*dFdy(relief))*sign(determinant)/max(abs(determinant),1.e-8);
          n=normalize(n-tilt/max(1.,length(tilt)*1.6));
        #elif STONE
          // The mason cut the grooves into the stones. Reserve soft mineral
          // blooms for the faces, and a cooler, wet stain for the footing.
          float wash=ipNoise(vModel*vec3(1.5,.72,1.6)+2.3);
          float pool=smoothstep(.46,.53,wash+.32*brush);
          float chalk=smoothstep(.59,.64,wash-.18*brush);
          base*=.67+.19*pool+.17*chalk;
          float wet=1.-smoothstep(.31,1.66,vModel.y+.55*brush);
          base*=mix(vec3(.86,.93,1.),vec3(.32,.40,.38),wet);
          base*=mix(.63,1.,smoothstep(-.84,.06,n.y));
          // Water runs down the two worn corners and pools in the lowest
          // joint. A rail of warmer sandstone shows through the turned lip.
          float heel=smoothstep(.1,.53,vModel.y)*(1.-smoothstep(1.1,2.72,vModel.y));
          vec2 wall=vModel.xy;
          wall.x=abs(wall.x)-4.28;
          float scratch=ipNoise(vec3(wall*vec2(6.3,3.1),vModel.z)*1.6);
          float moss=smoothstep(.48,.54,wash*.59+scratch*.18+.19*wet);
          base=mix(base,base*vec3(.64,.82,.44),heel*moss);
          float crack=wall.x-.11-.39*(wall.y-1.13)+.44*abs(wall.y-1.41)
                     -.23*abs(wall.y-.92)+.115*scratch;
          float fade=heel*smoothstep(.47,.61,abs(vModel.z))*(1.-smoothstep(1.57,2.04,wall.y))
                     *smoothstep(-.82,-.56,vModel.z)*smoothstep(.24,.47,scratch);
          float width=max(.006,fwidth(crack));
          base*=1.+fade*(.56*(1.-smoothstep(.01,.038+width,abs(crack+.047)))
                         -.77*(1.-smoothstep(.003,.018+width,abs(crack))));
        #endif
        #if TREE
          // The cool sky reaches a fork from several directions. Its painted
          // planes stay legible when another bough crosses the moon.
          float shelf=smoothstep(-.32,.40,n.y+.18*brush);
          float shelter=vCover*mix(1.,.74,shelf);
          float fill=dot(n,uFillDir)+.085*brush;
          float aa=max(.045,fwidth(fill)*.95);
          float halfTone=smoothstep(-.19-aa,-.07+aa,fill);
          float high=smoothstep(.51-aa,.76+aa,fill);
          vec3 middle=mix(uMidColor,uLitColor,.62*high);
          vec3 wash=mix(mix(uShadeColor,uMidColor,.12),middle,halfTone);
          float night=1.-uDaylight;
          float retreat=night*smoothstep(9.,38.,dist);
          float grey=dot(base,vec3(.25,.60,.15));
          // Cool, linked banks of green. Young birches admit more sky but
          // their pale bark recedes before the nearer oak loses its hue.
          base=mix(base,grey*vec3(.85,.96,1.01),leaf*night*(.24+.25*retreat));
          #if BIRCH
            base*=mix(vec3(1.),vec3(.82,.88,1.04),night)*(1.-.41*retreat);
          #elif SNAG
            base*=1.-.36*retreat;
          #endif
          vec3 sky=mix(vec3(.85,.88,.96),vec3(.36,.43,.55),shelter);
          sky*=mix(1.,mix(.68,.91,shelf),leaf);
          vec3 col=base*wash*mix(vec3(.94),sky,night);

          // Only the side facing the opening catches the direct shaft. Keep
          // the silver at a grazing angle and out of the protected underside.
          float moon=moonOnWood(vWorld+normalize(vNormalW)*.087);
          float turn=dot(n,uMoonDir);
          float lit=moon*smoothstep(.04-aa,.70+aa,turn+.06*brush);
          float viewTurn=dot(n,normalize(cameraPosition-vWorld));
          float facing=max(0.,viewTurn);
          float rim=smoothstep(.18,.82,turn)*(1.-smoothstep(.08,.37,facing));
          rim*=1.-smoothstep(.10,.41,length(fwidth(n)));
          // On a turned-under leaf the shared edge normal can point
          // behind the visible triangle. Only the exposed lip glints.
          rim*=mix(1.,smoothstep(-.048,.065,viewTurn)*(.31+.69*shelf),leaf);
          float exposure=mix(1.-.43*shelter,.40+.60*shelf,leaf);
          exposure*=mix(1.,.19+.81*smoothstep(-.36,.11,viewTurn),leaf);
          // Save the brightest return for plates turning up to the sky.
          exposure*=.53+.47*smoothstep(-.21,.46,n.y);
          col+=base*lit*exposure*mix(vec3(.33,.32,.34),vec3(.19,.24,.20),leaf);
          col+=uRimColor*(rim*lit*exposure*readable)*mix(.088,.024,leaf);
          #if !BIRCH && !SNAG
            // An ochre stroke returns around the lip of a bank under
            // cool reflected sky. Keep the centre of the hollow quiet.
            float lifted=dot(n,uMoonDir)+.56*n.y+.21*exposed+broken-.38*cut;
            float skyward=smoothstep(.03,.09,lifted)*.43+smoothstep(.32,.39,lifted)*.57;
            float knee=wrist*night*(1.-leaf)*readable*smoothstep(.11,.42,vModel.y);
            float lipLight=.15*bank+.17*fold+.24*n.y+.19+broken;
            float cutback=smoothstep(.30,.34,lipLight)+.74*smoothstep(.48,.50,lipLight);
            col+=base*knee*skyward*cutback*(.084+.096*moon)*vec3(1.,.82,.49);
            // On the hollow oak a sliver of bare heartwood curls up from
            // the short heel, then disappears into the lip of the knot.
            if(uBole.x<.7) {
              float rise=vModel.y;
              float seam=vModel.x-.44+.48*rise-.07*sin(2.5*rise)+.4*broken;
              float pressure=smoothstep(.31,1.26,rise)*(1.-smoothstep(1.67,2.45,rise));
              float depth=smoothstep(.38,.56,-vModel.z);
              float raw=depth*pressure*(.59+.41*smoothstep(-.31,.19,turn))*(.85+.15*moon);
              float span=.021+.16*pressure;
              float returnEdge=smoothstep(-span,-.91*span,seam)*(1.-smoothstep(.73*span,span,seam));
              float split=smoothstep(.022,.067,abs(seam-.44*span+.12*fibre));
              float line=(1.-smoothstep(.025,.071,abs(seam+.033)))*split;
              col+=night*readable*raw*(.46*returnEdge+.34*line+.24*fold)*vec3(.067,.035,.015);
              // A second, much finer edge breaks away just below the
              // hollow. Drown its broad end back into the shadow at the toe.
              float fork=vModel.x+.495+.33*(rise-1.52)-.54*max(0.,rise-1.60)
                  +.16*max(0.,rise-1.84)+.084*broken;
              float strain=smoothstep(.98,1.52,rise)*(1.-smoothstep(1.61,2.07,rise));
              float width=.003+.05*strain;
              float softness=max(.003,fwidth(fork));
              float crack=1.-smoothstep(.003,.008+softness,abs(fork+.49*width));
              float curl=smoothstep(-.33*width-softness,.04*width+softness,fork)
                     *(1.-smoothstep(.89*width,1.31*width+softness,fork));
              float stroke=strain*depth*(1.-smoothstep(4.,11.,dist));
              col=col*(1.-.57*crack*stroke)+vec3(.024,.012,.005)*curl*stroke;
            }
            // A low root receives blue skylight on its rolled shoulder.
            // Keep contact dark and break the glint at the underlying cut.
            float heel=(1.-leaf)*readable*(1.-smoothstep(.55,1.55,vModel.y))
                *smoothstep(.045,.27,vModel.y)*smoothstep(.36,1.14,length(radial));
            float crest=smoothstep(.46,.78,n.y+.10*brush-.21*cut);
            // The worn lip catches light. Across the full roll of the
            // knee a white reflection would read like a painted band.
            float lip=smoothstep(.46,.72,bank+.075*brush-.23*cut);
            float glint=smoothstep(.68,.86,turn+.24*n.y+.08*brush);
            col*=1.-.23*heel*(1.-shelf);
            float flash=smoothstep(.35,.56,turn+.11*fibre)*(1.-smoothstep(.07,.26,facing));
            col+=heel*crest*night*(.24+.76*moon)*
                (vec3(.006,.010,.015)*(.36+.64*bank)+uRimColor*(.051*lip*glint+.115*flash));
          #endif
          col*=1.-.17*retreat;
        #elif OUTCROP
          // Draw the strike of the rock in its sculpt. Only the broken upper
          // plane picks up the colour of an opening in the leaves.
          vec3 plane=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
          n=normalize(mix(n,plane,.29*readable));
          // A cluster of short dry strokes scumbles across a turning face.
          // Follow the angle of the stone. Leave its broad base undisturbed.
          vec3 q=vec3(vModel.x,vModel.y-.18*vModel.x+.13*vModel.z,vModel.z);
          float dry=ipNoise(q*vec3(3.7,11.,4.3)+3.8);
          float face=ipNoise(q*vec3(1.46,2.55,1.72)+5.4);
          float lift=smoothstep(.18,.56,vModel.y)*readable*(.24+.76*vExposure);
          float stroke=smoothstep(.49,.56,.56*dry+.44*face)*lift;
          base*=1.+lift*(smoothstep(.41,.56,face)*.27-.14);
          base=mix(base,base*1.37+vec3(.027,.019,.009),stroke);
          // The chalky lip on one cheek turns back into the fissure at the
          // shoulder. Break the stroke where the darker moss comes over it.
          float split=vModel.x+.16+.33*(q.y-.5)-.26*abs(q.y-.74)
                    -.52*abs(vModel.z+.34)+.046*dry;
          float aa=max(.004,fwidth(split));
          float band=lift*vExposure*smoothstep(-.14,.33,-vModel.z)
                    *smoothstep(.15,.53,face+.2*dry)*(1.-smoothstep(.82,1.,q.y));
          float ink=1.-smoothstep(.003,.009+aa,abs(split));
          float lip=1.-smoothstep(.006,.026+aa,abs(split-.022));
          base+=band*lip*vec3(.094,.074,.051);
          base*=1.-.83*band*ink;
          // A shadow pocket under the jutting edge and a weathered upper plane.
          base*=mix(.71,1.05,smoothstep(-.06,.55,n.y));
          float fill=dot(n,uFillDir)+.06*brush;
          float halfTone=smoothstep(-.27,.19,fill);
          vec3 shade=mix(uShadeColor,uMidColor,.16);
          vec3 col=base*mix(shade,uMidColor,halfTone)*vec3(.70,.74,.74);
          float moon=moonThroughWood(vWorld+n*.065);
          float high=smoothstep(.19,.65,dot(n,uMoonDir)+.07*brush);
          col+=base*moon*high*vec3(.28,.35,.40);
          col*=mix(.52,1.,smoothstep(.0,.38,vModel.y));
        #else
          float light=dot(n,uFillDir)*.5+.5+brush*.07;
          float aa=max(fwidth(light)*1.5,.035);
          float mid=smoothstep(.43-aa,.43+aa,light),top=smoothstep(.76-aa,.76+aa,light);
          vec3 shade=mix(uShadeColor,uMidColor,.22);
          vec3 col=base*mix(shade,mix(uMidColor,uLitColor,top),mid);
          float rim=smoothstep(.58,.78,dot(n,uMoonDir));
          col=mix(col,base*uLitColor+uRimColor*.055,rim*.35);
          float moon=moonThroughWood(vWorld+n*.12);
          col*=mix(vec3(.52,.61,.74),vec3(1.0),moon);
        #endif
        col*=skyUnderBoughs(vWorld,moon,.82*(1.-uDaylight));
        float lamp=lanternIllumination(vWorld,n);
        col+=base*lamp*vec3(1.69,.84,.29);
        col += base * spellIllumination(vWorld,n) * 1.2;
        #if TREE
          // The damp foot of the root turns into the same cool dark as
          // the sheltered earth. Carry the stain a little higher up a cleft.
          float foot=1.-smoothstep(.046,.31,vModel.y+.095*brush-.075*cut);
          col*=mix(vec3(1.),vec3(.21,.27,.29),foot*readable*(1.-leaf));
        #endif
        #if LUMINOUS
          col = base * 1.4;
        #else
          float air = (1.0 - exp(-max(dist - 8.0, 0.0) / 62.0)) * 0.92;
          col = mix(col, uAir, min(air, 0.88));
        #endif
        gl_FragColor = vec4(valleyLight(col*uTint,vWorld,uAir,uDaylight), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
