import * as THREE from 'three';
import { seededRandom, terrainHeight } from './spatial.ts';
import { createLanternUniform, LANTERN_GLSL, MIST_TINT, SPELL_LIGHTS, type LanternUniform } from './LanternLighting.ts';

/** Several depth-separated, softly-lit fog volumes drift independently through the fixed forest. */
export class VolumetricFog {
  readonly group=new THREE.Group();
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
    const source=new THREE.SphereGeometry(1,16,8),geometry=new THREE.InstancedBufferGeometry();
    geometry.setIndex(source.index);geometry.setAttribute('position',source.getAttribute('position'));geometry.setAttribute('uv',source.getAttribute('uv'));
    geometry.setAttribute('fogOrigin',new THREE.InstancedBufferAttribute(new Float32Array(origins),4));
    geometry.setAttribute('fogSize',new THREE.InstancedBufferAttribute(new Float32Array(sizes),2));
    geometry.setAttribute('fogShade',new THREE.InstancedBufferAttribute(new Float32Array(colors),1));geometry.instanceCount=this.cloudCount;
    source.dispose();
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,depthTest:true,side:THREE.FrontSide,uniforms:{uTime:this.time,uMotion:this.motion,uLanterns:this.lanterns,uMistTint:MIST_TINT,...SPELL_LIGHTS},
      vertexShader:`attribute vec4 fogOrigin;attribute vec2 fogSize;attribute float fogShade;uniform float uTime;uniform float uMotion;
        varying vec3 vLocal;varying vec3 vWorld;varying vec3 vScale;varying float vDepth;varying float vShade;
        void main(){
          vShade=fogShade; vLocal=position;
          vScale=vec3(fogSize.x*.50,fogSize.y*.61,fogSize.x*(.27+.07*sin(fogOrigin.w)));
          vec3 drift=vec3(sin(uTime*.07+fogOrigin.w)*1.5,.18*sin(uTime*.11+fogOrigin.w),0.)*uMotion;
          vWorld=fogOrigin.xyz+drift+vScale*position;
          vec4 mv=viewMatrix*vec4(vWorld,1.);vDepth=-mv.z;gl_Position=projectionMatrix*mv;
        }`,
       fragmentShader:`varying vec3 vLocal;varying vec3 vWorld;varying vec3 vScale;varying float vDepth;varying float vShade;uniform float uTime;uniform vec3 uMistTint;
         ${LANTERN_GLSL}
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
        float fbm(vec2 p){float n=0.0,a=.55;for(int i=0;i<3;i++){n+=noise(p)*a;p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(7.1,3.7);a*=.5;}return n;}
         void main(){
           // Reject fragments outside the visible depth band before evaluating layered noise.
           if(vDepth>78.0||vDepth<2.0)discard;
           vec3 direction=normalize(vWorld-cameraPosition);
           vec3 ray=direction/vScale;
           // The front surface passes the opaque depth test. The chord gives a
           // thick core, thinning to nothing when the view grazes the bank.
           float chord=max(0.,-2.*dot(vLocal,ray)/dot(ray,ray));
           // Soften the intersection of the ellipsoid with the actual hillside.
           // Depth testing alone cuts a crisp horizontal shelf through a bank.
           vec2 xz=vWorld.xz;
           float hills=sin(xz.x*.057)*1.6+sin(xz.y*.064+xz.x*.025)*1.3+cos(xz.x*.12-xz.y*.043)*.48;
           float bed=hills*smoothstep(9.,25.,length(xz+vec2(0.,12.)));
           float thickness=smoothstep(.25,9.,chord)*smoothstep(.03,.98,vWorld.y-bed);
           if(thickness<.01)discard;
           vec3 sampleAt=vWorld+direction*chord*.38;
           float crest=clamp(.5+.5*(vLocal.y+ray.y*chord*.38),0.,1.);
           float envelope=thickness*(1.-smoothstep(.62,1.,crest)*.66);
           vec2 wind=vec2(uTime*.045,-uTime*.012);
           vec2 flow=sampleAt.xz*vec2(.075,.085)+vec2(0.,sampleAt.y*.14)-wind;
           vec2 warp=vec2(noise(flow*1.3+vec2(uTime*.05,0.)),noise(flow*1.3+vec2(4.2,uTime*.04)))-.5;
           float billow=fbm(flow+warp*1.4)+.3*noise(flow*3.1-wind*1.7+warp);
           float pocket=smoothstep(.25,.7,noise(sampleAt.xz*.03+vec2(11.3,4.7)-wind*.35));
           float density=smoothstep(.28,.8,billow)*envelope*mix(.15,1.15,pocket);
          float depth=1.0-smoothstep(44.,78.,vDepth);
          float reveal=smoothstep(2.,8.,vDepth);
          float alpha=density*depth*mix(.15,.36,smoothstep(12.,56.,vDepth))*reveal*mix(.5,1.25,vShade);
          if(alpha<.009)discard;
          vec3 shadowFog=vec3(.11,.17,.19)*uMistTint,litFog=vec3(.24,.31,.31)*uMistTint,moonFog=vec3(.30,.37,.42)*uMistTint;
          float innerLight=crest*.16+pow(max(0.,sin(vWorld.x*.035+uTime*.05)),3.0)*.07;
           float lantern=lanternIllumination(sampleAt);
           vec3 color=mix(shadowFog,litFog,clamp(innerLight*vShade+.08,0.,.38));
           // Moonlight silvers the upper edges of each bank; lanterns warm what is near them.
           color=mix(color,moonFog,smoothstep(.45,1.0,crest)*.5*(1.0-density*.5))+vec3(.46,.24,.09)*lantern+spellIllumination(sampleAt)*.35;
          gl_FragColor=vec4(color,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.volume=new THREE.Mesh(geometry,material);this.volume.frustumCulled=false;this.volume.renderOrder=2;this.group.add(this.volume);
  }
  update(dt:number,_camera:THREE.Camera,reducedMotion:boolean):void{if(!reducedMotion)this.time.value+=dt;this.motion.value=reducedMotion?0:1;}
  dispose():void{if(this.disposed)return;this.disposed=true;this.group.removeFromParent();this.volume.geometry.dispose();this.volume.material.dispose();}
}
