import * as THREE from 'three';
import { airSections, AIR_SECTION_GLSL } from './render/AirVolume.ts';
import { canopyLight, CANOPY_LIGHT_GLSL } from './render/CanopyLight.ts';
import { INK } from './render/InkPaint.ts';
import { seededRandom, terrainHeight } from './spatial.ts';
import { createLanternUniform, LANTERN_GLSL, MIST_TINT, SPELL_LIGHTS, type LanternUniform } from './LanternLighting.ts';

/** A tile of interlocking washes. Low frequencies carry the shapes, with one
 * narrower broken edge. Mipmaps keep the drifting paint steady at a distance. */
function mistWash() {
  const size=128, grid=32, random=seededRandom(0x5fa746e);
  const knots=Float32Array.from({length:grid*grid},random);
  const sample=(x:number,y:number)=>{
    const i=Math.floor(x),j=Math.floor(y);
    const at=(u:number,v:number)=>knots[(v & (grid-1))*grid+(u & (grid-1))];
    const fx=x-i,fy=y-j, t=fx*fx*(3-2*fx),u=fy*fy*(3-2*fy);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i,j),at(i+1,j),t),
      THREE.MathUtils.lerp(at(i,j+1),at(i+1,j+1),t),u);
  };
  const paint=new Uint8Array(size*size);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=x/size*grid,v=y/size*grid;
    const bend=sample(u,v)*.7;
    paint[y*size+x]=Math.round(255*(.68*sample(u+bend,v)+.24*sample(2*u,2*v+bend)+.08*sample(4*u,4*v)));
  }
  const texture=new THREE.DataTexture(paint,size,size,THREE.RedFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}

/** Several depth-separated, softly-lit fog volumes drift independently through the fixed forest. */
export class VolumetricFog {
  readonly group=new THREE.Group();
  private readonly wash=mistWash();
  private readonly time={value:0};
  private readonly motion={value:1};
  private readonly volume:THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  // This shader is evaluated across every visible translucent bank every frame. Keep the
  // instance count at the original scene budget so it does not compete with camera tracking
  // on integrated GPUs.
  private cloudCount=32;
  private disposed=false;
  constructor(private readonly lanterns:LanternUniform=createLanternUniform(), lowBanks=false){
    this.group.name='Rolling, illuminated forest fog';
    const random=seededRandom(0xf06ba9),origins:number[]=[],sizes:number[]=[],colors:number[]=[];
    // Fog pools where cold air would settle: low ground, the pond and the old gate. Elsewhere it thins to
    // clear pockets, so the forest reads as layered banks and drifts rather than an even veil.
    const pondDistance=(x:number,z:number)=>Math.hypot((x-25)/1.3,z+15);
    const gateDistance=(x:number,z:number)=>Math.hypot(x+25,z+30);
    let attempts=0;
    while(origins.length/4<this.cloudCount&&attempts++<4000){
      const z=(random()-.5)*142,x=(random()-.5)*142;
      const ground=terrainHeight(x,z);
      const low=THREE.MathUtils.clamp(.5-ground*.32,0,1);
      const nearWater=Math.max(0,1-pondDistance(x,z)/24),nearGate=Math.max(0,1-gateDistance(x,z)/20);
      const weight=.14+low*.42+nearWater*.55+nearGate*.35;
      if(random()>weight)continue;
      const far=THREE.MathUtils.clamp(Math.hypot(x,z)/85,0,1);
      const y=ground+.35+random()*.9+nearWater*.4;
      const width=(11+random()*17)*(1+far*.9)*(1+nearWater*.35);
      const height=(1.7+random()*2.3)*(1+far*.8)+nearWater*1.2;
      origins.push(x,y,z,random()*6.28);
      sizes.push(width,height);
      // Per-bank density: some banks are thick, some barely there.
      colors.push(.28+Math.pow(random(),1.6)*.72+nearWater*.25);
    }
    // Low eddies settle in the lee of a bank. A player can see over one, past
    // its end, or down into it without a horizontal plane crossing a trunk.
    if(lowBanks){
      for(const [x,z,spread] of [[-34,30,10],[-18,20,8],[17,-12,12],[26,-19,10],
        [-21,-33,13],[7,-40,9],[25,11,11],[-9,43,9]]){
        const depth=terrainHeight(x,z);
        origins.push(x,depth+.57,z,random()*6.28);
        sizes.push(spread,1.24+.32*random());
        colors.push(.61+.23*random());
      }
    }
    this.cloudCount=origins.length/4;
    const geometry=airSections(8);
    geometry.setAttribute('fogOrigin',new THREE.InstancedBufferAttribute(new Float32Array(origins),4));
    geometry.setAttribute('fogSize',new THREE.InstancedBufferAttribute(new Float32Array(sizes),2));
    geometry.setAttribute('fogShade',new THREE.InstancedBufferAttribute(new Float32Array(colors),1));
    geometry.instanceCount=this.cloudCount;
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{uTime:this.time,uMotion:this.motion,uLanterns:this.lanterns,uMistTint:MIST_TINT,uWash:{value:this.wash},
        uDaylight:INK.uDaylight,...SPELL_LIGHTS,...canopyLight},
      vertexShader:`
        attribute vec4 fogOrigin;attribute vec2 fogSize;attribute float fogShade;
        uniform float uTime;uniform float uMotion;
        varying vec3 local;varying vec3 world;varying vec3 eye;varying float spacing;varying float shade;
        ${AIR_SECTION_GLSL}
        void main(){
          vec3 scale=vec3(fogSize.x*.50,fogSize.y*.61,fogSize.x*(.27+.07*sin(fogOrigin.w)));
          vec3 axis=scale*vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
          local=airSection(position,axis);
          vec3 drift=vec3(sin(uTime*.07+fogOrigin.w)*1.5,.11*sin(uTime*.11+fogOrigin.w),0.)*uMotion;
          world=fogOrigin.xyz+drift+scale*local;
          eye=(viewMatrix*vec4(world,1.)).xyz;
          spacing=2.*length(axis)/8.;
          shade=fogShade;
          gl_Position=projectionMatrix*vec4(eye,1.);
        }`,
      fragmentShader:`
        varying vec3 local;varying vec3 world;varying vec3 eye;varying float spacing;varying float shade;
        uniform float uTime;uniform float uDaylight;uniform vec3 uMistTint;uniform sampler2D uWash;
        ${LANTERN_GLSL}
        ${CANOPY_LIGHT_GLSL}
        void main(){
          float envelope=1.-smoothstep(.12,.98,dot(local,local));
          float distanceToEye=length(eye);
          envelope*=smoothstep(.3,3.5,distanceToEye)*(1.-smoothstep(46.,78.,distanceToEye));
          if(envelope<.01)discard;
          vec2 drift=vec2(.00069,-.00019)*uTime;
          vec2 bank=world.xz*vec2(.0053,.0085)+world.y*vec2(.005,-.009)-drift;
          float body=texture2D(uWash,bank).r;
          float curl=texture2D(uWash,bank*2.1+vec2(.36,.21)+body*.028).r;
          float billow=smoothstep(.21,.78,.72*body+.28*curl);
          float crest=.5+.5*local.y;
          float cotton=1.-smoothstep(.49+.26*billow,.98,crest);
          float travel=spacing*distanceToEye/max(.05,-eye.z);
          float alpha=1.-exp(-.041*travel*envelope*billow*cotton*shade);
          if(alpha<.0008)discard;
          float light=moonThroughWood(world);
          vec3 unlit=mix(vec3(.032,.054,.063),vec3(.24,.31,.29),uDaylight);
          vec3 lit=mix(vec3(.16,.223,.257),vec3(.57,.54,.42),uDaylight);
          vec3 mist=mix(unlit,lit,light*(.22+.78*crest))*uMistTint;
          mist+=vec3(.46,.24,.09)*lanternIllumination(world)+spellIllumination(world)*.35;
          gl_FragColor=vec4(mist,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.volume=new THREE.Mesh(geometry,material);this.volume.frustumCulled=false;this.volume.renderOrder=2;this.group.add(this.volume);
  }
  update(dt:number,_camera:THREE.Camera,reducedMotion:boolean):void{if(!reducedMotion)this.time.value+=dt;this.motion.value=reducedMotion?0:1;}
  dispose():void{if(this.disposed)return;this.disposed=true;this.group.removeFromParent();this.wash.dispose();this.volume.geometry.dispose();this.volume.material.dispose();}
}
