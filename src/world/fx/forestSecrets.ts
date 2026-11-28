import * as THREE from 'three';
import { MOON_DIRECTION } from '../Atmosphere.ts';
import { terrainHeight } from '../spatial.ts';
import { disposeGroup, glowSprite } from '../vfx.ts';
import type { ParticleSystem } from '../particles.ts';

type Secret = 'rishabh' | 'darshil';
export interface Quarry { position(): THREE.Vector3; take(): void }
interface Effects {
  mist: ParticleSystem;
  particles: ParticleSystem;
  sound(kind: 'impact' | 'howl'): void;
  light(p: THREE.Vector3, color: THREE.Color, strength: number, time: number, radius: number): void;
  shake(amount: number): void;
}
const purple = new THREE.Color('#ba73ff');
const iron = new THREE.Color('#ff6223');
const ease = THREE.MathUtils.smoothstep;

function crystalStone() {
  const group = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1),
    new THREE.MeshStandardMaterial({color:'#382547', roughness:0.94, flatShading:true}));
  stone.scale.set(1.3,0.86,1.04); group.add(stone);
  for(let i=0;i<23;i++){
    const turn=i*2.39996, y=0.12+0.85*i/23, r=Math.sqrt(1-y*y);
    const ray=new THREE.Vector3(r*Math.cos(turn),y,r*Math.sin(turn));
    const size=0.17+(i%5)*0.069;
    const crystal=new THREE.Mesh(new THREE.LatheGeometry([[0,0],[0.76,0.1],[0.65,1.6],[0,2.45]].map(([x,h])=>new THREE.Vector2(x*size,h*size)),5),
      new THREE.MeshStandardMaterial({color:i%2?'#9a59d1':'#d794fa',emissive:'#7137a0',emissiveIntensity:0.65,roughness:0.44,flatShading:true}));
    crystal.position.copy(ray).multiply(new THREE.Vector3(1.56,0.94,1.26));
    crystal.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),ray);
    group.add(crystal);
  }
  return group;
}

/** Each jaw pivots below its own muzzle; the shoulders and hocks carry the bounds. */
function hellhound() {
  const root=new THREE.Group(), body=new THREE.Group();root.add(body);
  const hide=new THREE.MeshStandardMaterial({color:'#533d4c',emissive:'#271422',emissiveIntensity:0.46,roughness:1,flatShading:true});
  const mane=new THREE.MeshStandardMaterial({color:'#654957',emissive:'#362029',emissiveIntensity:0.48,roughness:0.92,flatShading:true});
  const teeth=new THREE.MeshStandardMaterial({color:'#efcfac',roughness:0.84});
  const ember=new THREE.MeshBasicMaterial({color:'#ffa23e'});
  const joint=(parent:THREE.Object3D,x:number,y:number,z:number)=>{
    const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g;
  };
  const mass=(p:THREE.Object3D,x:number,y:number,z:number,w:number,h:number,l:number,m:THREE.Material)=>{
    const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),m);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,l);p.add(mesh);return mesh;
  };
  const point=(p:THREE.Object3D,x:number,y:number,z:number,r:number,h:number,m:THREE.Material)=>{
    const mesh=new THREE.Mesh(new THREE.ConeGeometry(r,Math.abs(h),6),m);
    mesh.position.set(x,y,z);if(h<0)mesh.rotation.z=Math.PI;p.add(mesh);return mesh;
  };
  mass(body,0,1.54,-0.2,0.69,0.79,1.61,hide);mass(body,0,1.74,0.74,0.86,1.04,0.92,mane);
  const heads=[-1,0,1].map((s)=>{
    const neck=joint(body,s*0.56,2.04,0.73);
    neck.rotation.z=-s*0.29;neck.rotation.y=s*0.25;
    mass(neck,0,0.37,0.21,0.43,0.67,0.54,mane);
    const skull=joint(neck,s*0.12,0.85+(s===0?0.21:0),0.38);
    mass(skull,0,0,0.23,0.41,0.39,0.48,hide);
    mass(skull,0,-0.11,0.69,0.26,0.18,0.42,hide);
    for(const side of [-1,1]){
      point(skull,side*0.25,0.43,0.05,0.15,0.48,hide);
      mass(skull,side*0.261,0.08,0.53,0.072,0.049,0.064,ember);
      point(skull,side*0.17,-0.28,0.83,0.056,-0.22,teeth);
    }
    const jaw=joint(skull,0,-0.23,0.38);
    mass(jaw,0,0,0.27,0.22,0.09,0.4,mane);
    return {skull,jaw};
  });
  const legs=[-1,1].flatMap(side=>[-1,1].map(end=>{
    const thigh=joint(body,side*0.47,1.4,end*0.91);
    mass(thigh,0,-0.26,0,0.24,0.47,0.29,hide);
    const shin=joint(thigh,0,-0.64,0.035);
    mass(shin,0,-0.31,0,0.14,0.41,0.15,hide);
    mass(shin,0,-0.61,0.12,0.19,0.13,0.25,mane);
    return {thigh,shin,phase:(side===end?0:Math.PI)+(end<0?0.36:0)};
  }));
  const tail=joint(body,0,1.73,-1.48);
  mass(tail,0,0.16,-0.5,0.17,0.27,0.73,mane).rotation.x=0.3;
  return {root,pose(time:number,howl:number,bound:number,bite:number){
    body.position.y=Math.sin(Math.PI*bound)*0.24;
    body.rotation.x=-0.17*Math.sin(Math.PI*2*bound)-0.12*howl;
    heads.forEach(({skull,jaw},i)=>{
      skull.rotation.x=-howl*(0.88-i*0.07)+0.18*Math.sin(time*4+i)*bound;
      skull.rotation.y=Math.sin(time*1.15+i)*0.14;
      jaw.rotation.x=0.13+howl*0.7+bite*0.95;
    });
    legs.forEach(({thigh,shin,phase})=>{
      thigh.rotation.x=Math.sin(bound*Math.PI*2+phase)*Math.sin(Math.PI*bound)*0.85;
      shin.rotation.x=0.14+Math.sin(Math.PI*bound)*0.88;
    });
    tail.rotation.y=Math.sin(time*2.3)*0.46;tail.rotation.x=-0.25-howl*0.25;
  }};
}

function fissure() {
  const mat=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{time:{value:0},opening:{value:0}},
    vertexShader:'varying vec2 vUv; varying vec3 world; void main(){vUv=uv;vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:`varying vec2 vUv;varying vec3 world;uniform float time;uniform float opening;
      void main(){
        float along=vUv.x; float offset=(vUv.y-.5)*2.;
        float edge=sin(along*32.)*.15+sin(along*79.)*.056;
        float width=pow(max(0.,sin(along*3.14159)),.67)*opening;
        float side=abs(offset-edge);if(side>width) discard;
        float depth=1.-side/max(.005,width);
        vec3 eye=normalize(cameraPosition-world);
        float shelf=sin(along*82.+depth*(13.+eye.z*6.))+sin(along*143.+depth*25.)*.45;
        float lava=pow(depth,4.)*(.59+.21*sin(time*3.+along*34.)+.18*sin(along*72.-time));
        vec3 col=mix(vec3(.09,.045,.047),vec3(.013,.008,.017),depth);
        col+=vec3(.15,.057,.028)*smoothstep(.68,1.38,shelf)*(1.-depth);
        col+=vec3(1.2,.21,.018)*lava+vec3(.48,.28,.032)*pow(lava,4.);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(16,3.5,60,12).rotateX(-Math.PI/2),mat);
  return mesh;
}

export class ForestSecret {
  readonly group=new THREE.Group();
  private age=0;
  private impact=false;
  private swallowed=0;
  private emission=0;
  private readonly stone;
  private readonly crack;
  private readonly beast;
  private readonly previous=new THREE.Vector3();
  private readonly glow;
  constructor(readonly kind:Secret, readonly site:THREE.Vector3, private prey:Quarry[], private fx:Effects){
    this.stone=kind==='rishabh'?crystalStone():null;
    this.crack=kind==='darshil'?fissure():null;
    this.beast=this.crack?hellhound():null;
    this.glow=this.stone?glowSprite('#bf7bff',5,undefined,0.65):null;
    if(this.stone && this.glow){this.group.add(this.stone);this.stone.add(this.glow);}
    if(this.crack && this.beast){
      const p=this.crack.geometry.attributes.position;
      for(let i=0;i<p.count;i++)p.setY(i,terrainHeight(site.x+p.getX(i),site.z+p.getZ(i))+0.39);
      this.crack.position.set(site.x,0,site.z);this.group.add(this.crack,this.beast.root);
    }
    this.previous.copy(site);
    this.update(0);
  }
  crossingHeight(p:THREE.Vector3){
    if(!this.crack || Math.abs(p.x-this.site.x)>7.6)return 0;
    const t=THREE.MathUtils.clamp((p.z-this.site.z+2.2)/4.4,0,1);
    return 0.54*Math.sin(Math.PI*t)**2*this.crack.material.uniforms.opening.value;
  }
  update(dt:number){
    this.age+=dt;const t=this.age;
    this.emission+=dt;const emit=this.emission>=0.1;if(emit)this.emission=0;
    if(this.stone){
      const fall=1-ease(t,0,1.3);
      this.stone.position.copy(this.site).addScaledVector(new THREE.Vector3(-11,23,-6),fall);
      this.stone.position.y+=0.57;this.stone.rotation.set(fall*2,fall*3.7,0.3+fall);
      this.glow!.material.opacity=0.22+fall*0.6+0.06*Math.sin(t*2);
      if(t>=1.3&&!this.impact){
        this.impact=true;this.prey.forEach(q=>q.take());this.prey=[];
        this.fx.sound('impact');this.fx.shake(0.36);this.fx.light(this.site,purple,11,1.3,27);
      }
      if(emit){
        const p=this.stone.position;
        this.fx.particles.emit({x:p.x+Math.cos(t*5)*1.3,y:p.y+1.1,z:p.z+Math.sin(t*5),vx:0,vy:0.7,vz:0,color:purple,size:0.09,ttl:0.8,style:'spark'});
        if(this.impact && t<3.65){
          const r=(t-1.3)*8;
          for(let i=0;i<26;i++){
            const a=i*Math.PI*2/26+t;
            const x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;
            this.fx.mist.emit({x,y:terrainHeight(x,z)+0.48,z,vx:Math.cos(a)*3,vy:0.26,vz:Math.sin(a)*3,color:purple,size:2.3,sizeEnd:4,alpha:0.31,ttl:1.65,style:'mist'});
          }
        }
      }
      return;
    }
    const beast=this.beast!, crack=this.crack!;
    crack.material.uniforms.time.value=t;crack.material.uniforms.opening.value=ease(t,0,1.15);
    if(emit && t<5)this.fx.light(this.site,iron,1.6,0.13,10);
    const emerge=ease(t,0.75,2.1), howl=ease(t,2.1,2.65)*(1-ease(t,3.55,4.1));
    if(t>2.6 && !this.impact){this.impact=true;this.fx.sound('howl');}
    const hunt=Math.max(0,t-4.12), index=Math.floor(hunt/0.81), phase=(hunt/0.81)%1;
    const count=this.prey.length;
    if(index>count){beast.root.visible=false;this.prey.length=0;return;}
    while(this.swallowed<Math.min(index,count)){
      this.previous.copy(this.prey[this.swallowed].position());
      this.prey[this.swallowed++].take();
    }
    beast.root.visible=emerge>0;
    const to=index<count?this.prey[index].position():this.site;
    beast.root.position.copy(this.site);
    if(t<4.12){
      beast.root.rotation.y=Math.atan2(MOON_DIRECTION.x,MOON_DIRECTION.z) + 0.88 * (1-howl);
      beast.root.scale.setScalar(emerge);beast.root.position.y-=1.8*(1-emerge);
    }else{
      beast.root.position.lerpVectors(this.previous,to,ease(phase,0,0.88));
      beast.root.position.y+=Math.sin(phase*Math.PI)*2.4;
      beast.root.rotation.y=Math.atan2(to.x-this.previous.x,to.z-this.previous.z);
      beast.root.scale.setScalar(index===count?1-ease(phase,0.48,1):1);
    }
    beast.pose(t,howl,t<4.12?0:phase,t<4.12?0:Math.sin(Math.PI*ease(phase,0.38,0.98)));
  }
  dispose(){this.group.removeFromParent();disposeGroup(this.group);}
}
