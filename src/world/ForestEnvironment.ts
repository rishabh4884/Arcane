import * as THREE from 'three';
import { Illustration, billboardMaterial } from './Illustration.ts';
import { VolumetricFog } from './VolumetricFog.ts';
import { FogWisps, GroundMist, MOON_DIRECTION, MoonShafts, Watchers } from './Atmosphere.ts';
import { LanternGrove } from './LanternGrove.ts';
import { illuminateIllustration } from './LanternLighting.ts';
import { SwardBed } from './swardBed.ts';
import { GrassField } from './GrassField.ts';
import { ArtResources } from './storybook.ts';
import { forestLayout, intersectObstacle, intersectTerrain, pathX, seededRandom, terrainHeight, type Obstacle } from './spatial.ts';
import { Woodland } from './Woodland.ts';
import { PaintedSet } from './PaintedSet.ts';
import { GroveFootings } from './lastGrove.ts';
import { stoneObstacles } from './render/StoneBank.ts';
import { gateFootings } from './seedGate.ts';
import { HERALD_STARS_GLSL } from './render/HeraldStars.ts';
import { woodedHorizon } from './render/WoodedHorizon.ts';
import { INK } from './render/InkPaint.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';

import { AUTHORED_WORLD, PAINTED_WORLD } from './authored.ts';
export { AUTHORED_WORLD, PAINTED_WORLD };

interface Cutout { mesh: THREE.InstancedMesh; sites: Array<{x:number; y:number; z:number; width:number; height:number}>; sorted: number[] }

/** Illustrated scenery arranged in a navigable volume: 2.5D artwork, not a polygon diorama. */
export class ForestEnvironment {
  readonly group = new THREE.Group();
  readonly obstacles: Obstacle[] = [];
  /** Materials a region may retint: near trees, far trees, the ground. */
  private readonly treeMaterials: THREE.MeshBasicMaterial[] = [];
  private distantMaterial: THREE.MeshBasicMaterial | null = null;
  private groundMaterial: THREE.MeshBasicMaterial | null = null;
  private readonly art = new ArtResources();
  private readonly illustration = new Illustration();
  private readonly random = seededRandom(94187);
  readonly time = { value: 0 };
  private readonly motion = { value: 1 };
  private readonly dummy = new THREE.Object3D();
  private readonly cutouts: Cutout[] = [];
  private readonly sky: THREE.Mesh;
  private readonly grass:GrassField|null;
  private readonly fog:VolumetricFog;
  private readonly lantern:LanternGrove;
  private readonly mist:GroundMist|null;
  private readonly wisps:FogWisps;
  private readonly shafts:MoonShafts;
  private readonly watchers:Watchers;
  private disposed = false;
  readonly woodland: Woodland | null = null;
  private painted: PaintedSet | null = null;
  private readonly paintTint = new THREE.Color(1, 1, 1);
  readonly sward=PAINTED_WORLD?new SwardBed():undefined;
  private roadVisible=false;
  private readonly groveFootings=new GroveFootings();
  setTrailVisible(visible:boolean){
    this.roadVisible=visible;
    this.painted?.setTrailVisible(visible);
    this.groveFootings.show(this.obstacles,visible&&!!this.painted);
  }
  get hasPaintedGround(){return !!this.painted;}
  private paintRegionKey = 'edge';

  constructor(private readonly scene: THREE.Scene,private readonly renderer:THREE.WebGLRenderer) {
    this.group.name = 'The Hushwood — an illustrated world';
    scene.background = new THREE.Color('#10171a');
    scene.fog = new THREE.FogExp2('#222b29', 0.023);
    scene.add(this.group);
    // The painted world lit its cut-outs itself; the authored world's light rig is a teal sky over dark
    // loam (the moon, the key, comes from World; the caster's warm fill is added below).
    const ambient = AUTHORED_WORLD ? new THREE.HemisphereLight('#4f6f70', '#1c2218', 1.35) : new THREE.HemisphereLight('#789591', '#192824', 1.15);
    const sun = new THREE.DirectionalLight('#97aebc', AUTHORED_WORLD ? 0 : .38); sun.position.set(-20,32,-35);
    this.lantern=new LanternGrove(PAINTED_WORLD);this.group.add(this.lantern.group);
    this.group.add(ambient,sun);
    this.sky = this.makeSky();
    this.group.add(woodedHorizon(this.art));
    if (AUTHORED_WORLD) {
      (this as { woodland: Woodland | null }).woodland = new Woodland(this.obstacles);
      this.group.add(this.woodland!.group);
      // The caster's own glow: a soft warm fill from behind the eye that reveals faces the moon leaves dark.
      const fill = new THREE.DirectionalLight('#e2c9a2', 0.42);
      fill.position.set(3, 7, 32);
      fill.target.position.set(0, 0.5, -10);
      this.group.add(fill, fill.target);
    } else if (PAINTED_WORLD) {
      this.standPaintedSet('edge');
    } else {
      this.makeCarpet(); this.makeTrees(); this.makeRocks();
    }
    this.makeLandmarks(); this.makeAtmosphere();
    this.fog=new VolumetricFog(this.lantern.lanterns,PAINTED_WORLD);this.group.add(this.fog.group);
    // A painted set paints its own grass; the living blades belong to the cut-out world.
    this.grass=PAINTED_WORLD?null:new GrassField(this.obstacles,this.lantern.lanterns);if(this.grass)this.group.add(this.grass.group);
    this.mist=PAINTED_WORLD?null:new GroundMist(this.lantern.lanterns,this.time,this.motion);
    if(this.mist)this.group.add(this.mist.group);
    this.wisps=new FogWisps(this.time,this.motion);this.group.add(this.wisps.group);
    this.shafts=new MoonShafts(this.time,this.motion);this.group.add(this.shafts.group);
    this.watchers=new Watchers(this.time);this.group.add(this.watchers.group);
  }

  private cutout(map: THREE.Texture, sites: Cutout['sites'], tint = '#ffffff', sway = 0.035): THREE.InstancedMesh {
    const geometry = this.art.geometry(new THREE.PlaneGeometry(1,1,1,5)); geometry.translate(0,0.5,0);
    const material = this.art.material(billboardMaterial(map,this.time,this.motion,sway)); material.color.set(tint);
    if (map.name.startsWith('tree-')) { if (tint === '#ffffff') this.treeMaterials.push(material); else this.distantMaterial = material; }
    if(map.name.startsWith('tree-')){
      material.transparent=false;material.depthWrite=true;material.alphaTest=0.3;
      const slopeData:number[]=[];
      for(const site of sites){const sx=(terrainHeight(site.x+.1,site.z)-terrainHeight(site.x-.1,site.z))/.2;slopeData.push(sx);}
      geometry.setAttribute('rootSlope',new THREE.InstancedBufferAttribute(new Float32Array(slopeData),1));
      const original=material.onBeforeCompile;
      material.onBeforeCompile=(shader,renderer)=>{
        original.call(material,shader,renderer);
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float rootSlope;');
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          #ifdef USE_INSTANCING
            transformed.y+=position.x*instanceMatrix[0].x/max(0.001,instanceMatrix[1].y)*rootSlope*(1.0-smoothstep(0.0,0.14,uv.y));
          #endif`);
      };
      material.customProgramCacheKey=()=>`rooted-illustration-${sway}`;
    }
    illuminateIllustration(material,this.lantern.lanterns,map.name.startsWith('tree-')?.36:.43);
    const mesh = new THREE.InstancedMesh(geometry,material,sites.length);
    mesh.frustumCulled = false;
    // Scenery has a fixed world orientation. No camera-facing rotation or per-frame sorting.
    sites.forEach((site,i)=>{this.dummy.position.set(site.x,site.y,site.z);this.dummy.rotation.set(0,0,0);this.dummy.scale.set(site.width,site.height,1);this.dummy.updateMatrix();mesh.setMatrixAt(i,this.dummy.matrix);});
    mesh.instanceMatrix.needsUpdate=true;this.group.add(mesh);
    return mesh;
  }

  /**
   * Stand a painted set: the trunks and stones block and catch spells at once (the layout is known),
   * and the painting arrives when its files have loaded. If the set has not been built, the wood
   * falls back to its cut-outs.
   */
  private standPaintedSet(name: string): void {
    const sites = forestLayout();
    const start = this.obstacles.length;
    for (const t of sites) this.obstacles.push({ ...t, radius: t.scale * 0.66, height: t.scale * 12 });
    this.obstacles.push(...stoneObstacles(sites));
    this.obstacles.push(...gateFootings());
    const added = this.obstacles.length - start;
    void PaintedSet.load(name,this.renderer,this.time,this.sward?.texture).then((set) => {
      if (this.disposed) { set?.dispose(); return; }
      if (!set) { this.obstacles.splice(start, added); this.makeCarpet(); this.makeTrees(); this.makeRocks(); return; }
      this.painted = set;
      this.setTrailVisible(this.roadVisible);
      set.setTint(this.paintTint);
      void set.useRegion(this.paintRegionKey);
      this.group.add(set.group);
    });
  }

  private makeSky(): THREE.Mesh {
    const material = this.art.material(new THREE.ShaderMaterial({
      side:THREE.BackSide,depthWrite:false,
      uniforms:{uTime:this.time,uMoon:{value:MOON_DIRECTION.clone()}, uDaylight:INK.uDaylight, uAir:FIGURE_LIGHT.uAir, uLitColor:INK.uLitColor},
      // On the far plane (z = w), drawn after every solid thing (see renderOrder below): the depth
      // test then leaves only the sky that actually shows, instead of shading the whole frame first
      // and painting the wood over it. The clouds' noise made this one of the dearest draws.
      vertexShader:'varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position.z=gl_Position.w;}',
      fragmentShader:`uniform float uTime;uniform vec3 uMoon;uniform float uDaylight;uniform vec3 uAir;uniform vec3 uLitColor;varying vec3 direction;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=n(p)*a;p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
        ${HERALD_STARS_GLSL}
        void main(){vec3 d=normalize(direction);
        float facing=.5+.5*dot(normalize(d.xz+vec2(.00001)),normalize(uMoon.xz));
        float upper=smoothstep(-.09,.77,d.y);
        // The last light on the horizon belongs to the opening under the moon.
        // The other side of the wood can lose its upper branches into the night.
        vec3 dusk=vec3(.004,.009,.015)+.11*uAir+vec3(.008,.014,.020)*pow(facing,4.);
        vec3 c=mix(dusk,vec3(.0013,.0025,.0062),upper);
        float m=dot(d,uMoon);
        vec3 east=normalize(cross(uMoon,vec3(0.,1.,0.)));
        vec3 north=cross(east,uMoon);
        vec2 lunar=vec2(dot(d,east),dot(d,north))/.024;
        float radius=length(lunar),pen=max(.012,fwidth(radius));
        float disc=(1.-smoothstep(1.-pen,1.+pen,radius))*step(0.,m);
        vec3 face=vec3(lunar,sqrt(max(0.,1.-dot(lunar,lunar))));
        float sunOnMoon=dot(face,vec3(-.74,.38,-.55));
        float crescent=smoothstep(-.035-pen,.065+pen,sunOnMoon);
        float halo=.095*pow(max(0.,m),590.)+.023*pow(max(0.,m),65.);
        float maria=.91+.09*n(lunar*3.6+4.1);

        // Give each ring of latitude fewer stars towards the pole. Wrap the
        // catalogue at true north so a reverse walk sees one continuous sky.
        const float tau=6.2831853;
        float latitude=asin(clamp(d.y,-1.,1.)), row=floor(latitude*49.);
        float slots=max(1.,floor(tau*49.*cos((row+.5)/49.)));
        float longitude=fract(atan(d.x,-d.z)/tau+.5);
        vec2 sp=vec2(longitude*slots+h(vec2(row,8.)),latitude*49.);
        vec2 cell=vec2(mod(floor(sp.x),slots),row);
        vec2 offset=fract(sp)-.5-.57*(vec2(h(cell+1.),h(cell+2.))-.5);
        float mag=pow(h(cell+9.),6.);
        float grouping=n(d.xz*8.+d.y*3.7);
        float rad=.026+.066*mag, pixel=max(.018,49.*max(length(dFdx(d)),length(dFdy(d))));
        float width=sqrt(rad*rad+.32*pixel*pixel);
        float star=step(.61,h(cell))*exp(-dot(offset,offset)/(width*width));
        star*=rad*rad/(width*width)*(.18+.82*mag)*smoothstep(.06,.37,d.y);
        star*=.96+.04*sin(uTime*(.35+h(cell+3.))+h(cell)*30.);

        // Long cloud shoulders frame stretches of almost bare ink. Their
        // broad lee sides and thin lit lips stay in place through a camera turn.
        // At grazing angles a flat cloud deck compresses to a black strip
        // across the saddle. Turn the outer bank up into the dome and let
        // the blue air between the ridges take its underside.
        float high=smoothstep(.08,.49,d.y);
        vec2 cp=d.xz/max(d.y+.17+.21*(1.-high),.16);
        vec2 swept=vec2(.91*cp.x+.42*cp.y,-.42*cp.x+.91*cp.y);
        float cloudMass=fbm(swept*mix(vec2(1.41,1.58),vec2(.83,2.05),high)+vec2(uTime*.006,uTime*.002));
        float cloud=smoothstep(.40,.69,cloudMass)*smoothstep(.07,.39,d.y);
        vec3 sky=c*mix(.76,1.,smoothstep(-.14,.40,d.y));
        // Two banks of the stellar river bend across the vault. The lane
        // between them stays in ink. Anchor the brushwork to direction so
        // its shape is continuous across the back of the world as well.
        vec2 gas=vec2(d.x*.90+d.z*.36,d.y-d.z*.17);
        float billow=fbm(gas*vec2(4.5,8.)+vec2(.7,1.4));
        float lane=dot(d,normalize(vec3(-.22,.90,.38)))+.075*sin(gas.x*4.6)
          +.046*(billow-.49);
        float elevation=smoothstep(.035,.24,d.y);
        float veil=exp(-pow(abs(lane-.074)*8.1,2.0))+ .53*exp(-pow(abs(lane+.10)*12.,2.0));
        float lace=fbm(gas*vec2(6.,18.)+vec2(billow,2.8));
        float body=smoothstep(.27,.64,billow*.71+.29*lace);
        float bank=1.-smoothstep(.012,.051,abs(lane+.018-.026*(lace-.5)));
        vec3 silver=mix(vec3(.013,.022,.041),vec3(.032,.022,.045),smoothstep(.22,.89,lace));
        float river=veil*body*(1.-.91*bank)*elevation;
        // Through the chapel fork a second, broken strand turns south.
        // Keep a dark hollow underneath a curl of blue and a short warm lip.
        float curl=d.y-.69-.24*d.x+.055*sin(5.*d.x)+.094*(billow-.5);
        float sweep=smoothstep(.30,.73,d.z);
        float wisp=sweep*(1.-smoothstep(.012,.16,abs(curl)))*body;
        float lip=(1.-smoothstep(.003,.044,abs(curl+.056+.028*(lace-.5))))*sweep;
        sky+=silver*river+wisp*vec3(.006,.011,.021)
          +lip*vec3(.012,.008,.013)*smoothstep(.43,.65,lace);
        // Keep whole stars fixed to their cells. The air varies their
        // brightness continuously across an opening, leaving room for ink.
        float pocket=smoothstep(.28,.86,grouping+.46*river+.44*wisp);
        star*=mix(.18,1.,pocket)*(.83+.17*mag);
        // Leave a pocket of quiet sky around the familiar row. It sits beyond
        // the branches, so a pan changes the overlap but never the star pattern.
        float quiet=smoothstep(.943,.989,dot(d,starBend));
        star*=1.-.86*quiet;
        // Keep a narrow ribbon of open sky between the two cloud banks.
        // The weather can veil the road, even after a very long play session.
        float span=d.y-starBend.y-.29*(d.x-starBend.x)+.033*(lace-.48);
        cloud*=1.-.72*quiet*(1.-smoothstep(.023,.126,abs(span)));
        float dark=1.-smoothstep(.0,.28,uDaylight);
        vec3 tint=mix(vec3(.56,.72,.99),vec3(.99,.78,.55),pow(h(cell+14.),3.));
        sky+=vec3(.36,.48,.66)*halo+dark*tint*star*(1.-cloud*.93);
        sky+=dark*(crookedRow(d,pixel/49.)+hangingSeed(d,pixel/49.))*(1.-.84*cloud);
        vec3 earthshine=vec3(.019,.030,.046)+sky*.35;
        sky=mix(sky,mix(earthshine,vec3(.84,.90,.96)*maria,crescent),disc);
        float bankLight=smoothstep(.40,.49,cloudMass)*(1.-smoothstep(.50,.60,cloudMass));
        vec3 cloudPaint=mix(vec3(.003,.006,.012),vec3(.028,.041,.062),bankLight*(.16+.84*pow(facing,3.)));
        sky=mix(sky,cloudPaint+vec3(.085,.13,.20)*halo,cloud*.86);
        // Dawn belongs to the same painted air as the trees and cast, including sky newly exposed
        // by a travelling camera. Clouds remain broad shapes; no foreground is baked into them.
        float sunward=.5+.5*dot(normalize(d.xz+vec2(.00001)),normalize(uMoon.xz));
        vec3 horizon=mix(uAir*.79+vec3(.045,.055,.085),uLitColor*vec3(.89,.72,.56),sunward*sunward);
        vec3 zenith=mix(uAir,vec3(.18,.35,.51),.81);
        vec3 daylight=mix(horizon,zenith,smoothstep(-.05,.78,d.y));
        float cloudBank=smoothstep(.40,.63,cloudMass)*smoothstep(.01,.29,d.y);
        float brightLip=1.-smoothstep(.00,.113,abs(cloudMass-.49));
        daylight=mix(daylight,mix(vec3(.32,.38,.43),uLitColor*.86,brightLip*(.34+.64*sunward)),cloudBank*.51);
        daylight+=uLitColor*(disc*.6+halo*.24);
        sky=mix(sky,daylight,uDaylight);
        gl_FragColor=vec4(sky,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    const sky=new THREE.Mesh(this.art.geometry(new THREE.SphereGeometry(170,48,24)),material);
    sky.frustumCulled=false;sky.renderOrder=1e9;this.group.add(sky);return sky;
  }

  private makeCarpet():void {
    // Soil provides a quiet base; all visible grass above it is actual curved geometry.
    const geometry=this.art.geometry(new THREE.PlaneGeometry(216,216,144,144));geometry.rotateX(-Math.PI/2);
    const p=geometry.getAttribute('position'),colors=new Float32Array(p.count*3);
    const dark=new THREE.Color('#234d37'),moss=new THREE.Color('#456443'),soil=new THREE.Color('#7c7d59');
    const color=new THREE.Color();
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i);p.setY(i,terrainHeight(x,z));
      const patch=(Math.sin(x*.11+z*.035)*Math.cos(z*.13)+1)*.5;
      const path=1-THREE.MathUtils.smoothstep(Math.abs(x-pathX(z)),1.2,2.7);
      color.copy(dark).lerp(moss,patch*.55).lerp(soil,path*.58);color.toArray(colors,i*3);
    }
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));geometry.computeVertexNormals();
    const ground=this.art.material(new THREE.MeshBasicMaterial({vertexColors:true,fog:true}));ground.toneMapped=false;this.groundMaterial=ground;
    illuminateIllustration(ground,this.lantern.lanterns,.32);
    const field=new THREE.Mesh(geometry,ground);this.group.add(field);
  }

  private makeTrees():void {
    const layout=forestLayout();
    for(let variant=0;variant<4;variant++){
      const sites:Cutout['sites']=[];
      for(let i=variant;i<layout.length;i+=4){
        const tree=layout[i],height=25*tree.scale;
        // The painted roots finish ~3% above the artwork edge: bury that transparent margin.
        // Flatten a small real soil shelf under each trunk so it cannot hang over a slope.
        const y=terrainHeight(tree.x,tree.z)-height*0.032-0.04;
        sites.push({x:tree.x,y,z:tree.z,width:height*0.5,height});
        this.obstacles.push({...tree,radius:tree.scale*0.66,height:height*0.9});
      }
      this.cutout(this.illustration.tree(variant),sites,'#ffffff',0.035);
    }
    // Far trunks are still placed at different distances, not painted into a fixed sky.
    const distant:Cutout['sites']=[];
    for(let i=0;i<48;i++){
      const a=i/48*Math.PI*2,r=89+this.random()*16,x=Math.sin(a)*r,z=Math.cos(a)*r,height=37+this.random()*20;
      distant.push({x,y:terrainHeight(x,z)-height*.032-.04,z,width:height*0.43,height});
    }
    this.cutout(this.illustration.tree(1),distant,'#bdcfc2',0.018);
  }

  private makeRocks():void {
    const stones:Cutout['sites']=[];
    for(let i=0;i<35;i++){
      let x=(this.random()-.5)*140,z=(this.random()-.5)*140;
      if(Math.abs(x-pathX(z))<5||Math.hypot(x,z+12)<11){x+=15;z-=5;}
      const width=1.5+this.random()*3,height=width*0.65;
      stones.push({x,y:terrainHeight(x,z)-0.1,z,width,height});this.obstacles.push({x,z,radius:width*0.3,height:height*0.8});
    }
    this.cutout(this.illustration.rock(),stones,'#ffffff',0);
  }

  private makeLandmarks():void {
    // The old clearing pond occupied the Widow's approach. The painted
    // road has separate pools in the fen and dry ground in the nursery.
    if (PAINTED_WORLD) return;
    const gateMap=this.illustration.texture('forgotten-gate',1024,1024,ctx=>{
      const stone=ctx.createLinearGradient(150,100,800,900);stone.addColorStop(0,'#8c9e86');stone.addColorStop(0.45,'#496f61');stone.addColorStop(1,'#234c48');
      const arch=new Path2D('M 175 1000 L 220 395 C 239 84 786 78 808 397 L 857 1000 L 715 1000 L 689 411 C 681 221 352 218 342 413 L 314 1000 Z');
      ctx.fillStyle=stone;ctx.fill(arch);
      ctx.strokeStyle='#345b50';ctx.lineWidth=8;
      for(let i=0;i<6;i++){ctx.beginPath();ctx.moveTo(210,430+i*90);ctx.lineTo(326,440+i*91);ctx.stroke();ctx.beginPath();ctx.moveTo(701,434+i*90);ctx.lineTo(824,428+i*92);ctx.stroke();}
      ctx.strokeStyle='#789477';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(266,982);ctx.lineTo(282,403);ctx.bezierCurveTo(290,137,751,148,756,407);ctx.stroke();
      ctx.fillStyle='#355d46';for(let i=0;i<60;i++){const a=this.random()*Math.PI,x=512+Math.cos(a)*300,y=390-Math.sin(a)*220;ctx.beginPath();ctx.ellipse(x,y,13+this.random()*20,5+this.random()*6,-a,0,Math.PI*2);ctx.fill();}
    });
    if (!AUTHORED_WORLD) {
      this.cutout(gateMap,[{x:-25,y:terrainHeight(-25,-30)-0.1,z:-30,width:8,height:8}],'#ffffff',0);
      this.obstacles.push({x:-28,z:-30,radius:0.8,height:5},{x:-22,z:-30,radius:0.8,height:5});
    }
    const waterY=terrainHeight(25,-15)+0.04;
    const geometry=this.art.geometry(new THREE.CircleGeometry(7.6,64));geometry.rotateX(-Math.PI/2);geometry.scale(1,1,0.6);
    const material=this.art.material(new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{time:this.time,motion:this.motion},
      vertexShader:'varying vec2 p;varying float depth;void main(){p=uv;vec4 mv=modelViewMatrix*vec4(position,1.0);depth=-mv.z;gl_Position=projectionMatrix*mv;}',
      fragmentShader:`varying vec2 p;varying float depth;uniform float time;uniform float motion;void main(){vec2 uv=(p-.5)*16.;
        float ripple=sin(length(uv)*7.-time*.8*motion+sin(uv.x)*.3);
        vec3 c=mix(vec3(.12,.32,.34),vec3(.42,.62,.55),smoothstep(.8,1.,ripple)*.35);
        c+=pow(max(0.,sin(uv.x*8.+uv.y*3.+time*.6*motion)),30.)*vec3(.12,.12,.06);
        c=mix(c,vec3(.40,.57,.55),1.-exp(-depth*depth*.00032));
        gl_FragColor=vec4(c,.96);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    const water=new THREE.Mesh(geometry,material);water.position.set(25,waterY,-15);this.group.add(water);this.obstacles.push({x:25,z:-15,radius:7.8,height:0.5});
  }

  private makeAtmosphere():void {
    const positions:number[]=[],seed:number[]=[];
    for(let i=0;i<420;i++){const x=(this.random()-.5)*130,z=(this.random()-.5)*130;positions.push(x,terrainHeight(x,z)+.7+this.random()*8,z);seed.push(this.random()*100);}
    const geometry=this.art.geometry(new THREE.BufferGeometry());
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('seed',new THREE.Float32BufferAttribute(seed,1));
    const material=this.art.material(new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{time:this.time,motion:this.motion},
      vertexShader:`uniform float time;uniform float motion;attribute float seed;varying float alpha;varying float fogDepth;void main(){vec3 p=position;p.x+=sin(time*.24+seed)*.7*motion;p.y+=sin(time*.5+seed)*.3*motion;vec4 mv=modelViewMatrix*vec4(p,1.);fogDepth=-mv.z;alpha=(.35+.65*pow(sin(time*.6+seed)*.5+.5,2.))*(1.-smoothstep(12.,60.,-mv.z));gl_PointSize=clamp(70./max(1.,-mv.z),1.,6.);gl_Position=projectionMatrix*mv;}`,
      fragmentShader:'varying float alpha;varying float fogDepth;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float fade=1.-smoothstep(36.,88.,fogDepth);gl_FragColor=vec4(.98,.84,.48,pow(1.-d,2.)*alpha*fade*.62);}'
    }));
    const points=new THREE.Points(geometry,material);points.frustumCulled=false;this.group.add(points);
  }

  /**
   * Retint the wood for a region: near trunks (colours above 1 lighten the painting, for ash-pale
   * birches), the far ring of trees, the soil, and the grass.
   */
  setTint(trees: THREE.Color, distant: THREE.Color, ground: THREE.Color, grass: THREE.Color, grassHeight = 1): void {
    this.grass?.setHeight(grassHeight);
    for (const m of this.treeMaterials) m.color.copy(trees);
    this.distantMaterial?.color.copy(distant);
    this.groundMaterial?.color.copy(ground);
    this.grass?.setTint(grass);
  }

  /** Show a region's own painting of the wood (its light, its dressing), a little darker deeper in. */
  paintRegion(key: string, darken: number): void {
    this.paintRegionKey = key;
    this.paintTint.setScalar(darken);
    this.painted?.setTint(this.paintTint);
    void this.painted?.useRegion(key);
  }

  get solidSet(): THREE.Object3D | undefined { return this.painted?.group ?? this.woodland?.group; }

  /** A cutscene's own painted backgrounds (none in the cut-out wood). */
  prepareShots(script: string): Promise<void> { return this.painted?.prepareShots(script) ?? Promise.resolve(); }
  releaseShots(): void { this.painted?.releaseShots(); }

  /** Stand the authored assets once their models are loaded. */
  populate(): void { this.woodland?.populate(); }

  intersect(ray:THREE.Ray,range:number):number|null {
    let nearest=intersectTerrain(ray,range);
    for(const obstacle of this.obstacles){const d=intersectObstacle(ray,obstacle,nearest??range);if(d!==null&&(nearest===null||d<nearest))nearest=d;}return nearest;
  }
  update(dt:number,camera:THREE.Camera,reducedMotion:boolean):void {this.motion.value=reducedMotion?0:1;if(!reducedMotion)this.time.value+=dt;this.sky.position.copy(camera.position);this.lantern.update(dt,reducedMotion);this.grass?.update(dt,camera,reducedMotion);this.painted?.update(camera as THREE.PerspectiveCamera);this.fog.update(dt,camera,reducedMotion);}
  dispose():void {if(this.disposed)return;this.disposed=true;this.woodland?.dispose();this.painted?.dispose();this.sward?.texture.dispose();this.lantern.dispose();this.fog.dispose();this.grass?.dispose();this.mist?.dispose();this.wisps.dispose();this.shafts.dispose();this.watchers.dispose();this.scene.remove(this.group);this.art.dispose();this.illustration.dispose();}
}
