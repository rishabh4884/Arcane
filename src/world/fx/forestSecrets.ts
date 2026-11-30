import * as THREE from 'three';
import { PAINTED_WORLD } from '../authored.ts';
import { MOON_DIRECTION } from '../Atmosphere.ts';
import { terrainHeight } from '../spatial.ts';
import { disposeGroup, glowSprite } from '../vfx.ts';
import type { ParticleSystem } from '../particles.ts';

type Secret = 'rishabh' | 'darshil';
export interface Quarry { position(): THREE.Vector3; take(): void }
interface Effects {
  eye:THREE.Vector3;
  mist: ParticleSystem;
  particles: ParticleSystem;
  sound(kind: 'impact' | 'howl' | 'descent' | 'split' | 'snap'): void;
  light(p: THREE.Vector3, color: THREE.Color, strength: number, time: number, radius: number): void;
  shake(amount: number): void;
}
const purple = new THREE.Color('#ba73ff');
const iron = new THREE.Color('#ff6223');
const ease = THREE.MathUtils.smoothstep;

function crystalStone() {
  const group = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 2),
    new THREE.MeshBasicMaterial({vertexColors:true}));
  const shell=stone.geometry.attributes.position;
  const colors:number[]=[], dark=new THREE.Color('#503949'), seam=new THREE.Color('#b799c9'), tint=new THREE.Color();
  for(let i=0;i<shell.count;i++) {
    const x=shell.getX(i), y=shell.getY(i), z=shell.getZ(i);
    const fold=Math.sin(x*4.6+y*3-z*1.8)+0.4*Math.sin(z*8+x*3);
    const scale=1+0.11*fold+0.08*Math.cos(z*4-y*2);
    shell.setXYZ(i,x*scale,y*scale,z*scale);
    tint.copy(dark).lerp(seam,0.16+0.56*Math.exp(-Math.abs(fold)*12)+0.12*Math.cos(y*5));
    tint.multiplyScalar(0.65+0.27*y-0.13*x);colors.push(tint.r,tint.g,tint.b);
  }
  stone.geometry.computeVertexNormals();
  stone.geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  stone.material.color.set('#ffffff');stone.material.vertexColors=true;
  stone.scale.set(1.3,0.86,1.04); group.add(stone);
  for(let i=0;i<23;i++){
    const turn=i*2.39996, y=0.12+0.85*i/23, r=Math.sqrt(1-y*y);
    const ray=new THREE.Vector3(r*Math.cos(turn),y,r*Math.sin(turn));
    const size=0.17+(i%5)*0.069;
    const crystal=new THREE.Mesh(new THREE.LatheGeometry([[0,0],[0.76,0.1],[0.65,1.6],[0,2.45]].map(([x,h])=>new THREE.Vector2(x*size,h*size)),5),
      new THREE.MeshStandardMaterial({color:i%2?'#9a59d1':'#d794fa',emissive:'#7137a0',emissiveIntensity:0.65,roughness:0.44,flatShading:true}));
    const prism=crystal.geometry, facets:number[]=[];
    const normal=prism.attributes.normal, amethyst=new THREE.Color('#9e60d2'), light=new THREE.Color('#f0d4ff');
    for(let j=0;j<normal.count;j++){
      const t=Math.max(0,normal.getY(j)*.5-normal.getX(j)*.39+normal.getZ(j)*.34);
      tint.copy(amethyst).lerp(light,t).multiplyScalar(.65+t*.45);
      facets.push(tint.r,tint.g,tint.b);
    }
    prism.setAttribute('color',new THREE.Float32BufferAttribute(facets,3));
    crystal.material.vertexColors=true;crystal.material.color.set('#ffffff');
    crystal.material.emissiveIntensity=.35;
    crystal.position.copy(ray).multiply(new THREE.Vector3(1.56,0.94,1.26));
    crystal.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),ray);
    group.add(crystal);
    const splinter=crystal.clone();
    splinter.scale.set(0.62,0.58,0.75);splinter.rotateZ(0.49);
    splinter.position.x+=size*0.46;group.add(splinter);
  }
  return group;
}

/** Each jaw pivots below its own muzzle; the shoulders and hocks carry the bounds. */
function hellhound() {
  const root=new THREE.Group(), body=new THREE.Group();root.add(body);
  const hide=new THREE.MeshStandardMaterial({color:'#533d4c',emissive:'#271422',emissiveIntensity:0.46,roughness:1,flatShading:true});
  const mane=new THREE.MeshStandardMaterial({color:'#654957',emissive:'#362029',emissiveIntensity:0.48,roughness:0.92,flatShading:true});
  const pelt=new THREE.MeshStandardMaterial({color:'#947366',emissive:'#58313b',emissiveIntensity:.66,roughness:.98});
  const teeth=new THREE.MeshStandardMaterial({color:'#efcfac',roughness:0.84});
  const ember=new THREE.MeshBasicMaterial({color:'#ffa23e'});
  const gums=new THREE.MeshStandardMaterial({color:'#74383d',emissive:'#4d1715',emissiveIntensity:.38,roughness:1});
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

      mass(skull,side*0.261,0.08,0.53,0.072,0.049,0.064,ember);
      point(skull,side*0.17,-0.28,0.83,0.056,-0.22,teeth);
    }
    for(const side of [-1,1]){
      mass(skull,side*0.27,-0.01,0.46,0.12,0.14,0.23,pelt);
      const ridge=mass(neck,side*.29,.41,.37,.075,.42,.09,pelt);ridge.rotation.z=side*.33;
    }
    // Ash-catching brows and a pale bridge split the three faces at howl distance.
    mass(skull,0,.12,.56,.12,.094,.31,pelt);
    for(const sign of [-1,1]){
      mass(skull,sign*.25,.17,.53,.16,.065,.16,pelt).rotation.z=-sign*.36;
      mass(skull,sign*.20,-.17,.72,.089,.083,.23,pelt);
    }
    const jaw=joint(skull,0,-0.23,0.38);
    mass(jaw,0,.075,.37,.175,.042,.29,gums);
    mass(jaw,0,0,0.27,0.22,0.09,0.4,mane);
    const ears=[-1,1].map(side=>{
      const ear=joint(skull,side*0.29,0.24,-0.08);
      point(ear,0,0.24,0,0.16,0.54,mane).rotation.z=-side*0.26;
      mass(skull,side*0.28,0.17,0.41,0.14,0.075,0.18,mane).rotation.z=side*0.34;
      for(let j=0;j<3;j++) point(jaw,side*0.15,0.095,0.14+j*0.105,0.033,0.10,teeth);
      return ear;
    });
    mass(skull,0,-0.08,0.99,0.21,0.13,0.14,mane);
    for(let j=0;j<6;j++){
      const side=j%2===0?-1:1, row=Math.floor(j/2);
      const ruff=point(neck,side*(0.32+row*0.034),0.59-row*0.18,-0.14,0.19,-0.59,mane);
      ruff.rotation.x=0.63;ruff.rotation.z=side*0.35;
    }
    return {skull,jaw,ears,neck};
  });
  const legs=[-1,1].flatMap(side=>[-1,1].map(end=>{
    const thigh=joint(body,side*0.47,1.4,end*0.91);
    mass(thigh,0,-0.26,0,0.24,0.47,0.29,hide);
    const shin=joint(thigh,0,-0.64,0.035);
    mass(shin,0,-0.31,0,0.14,0.41,0.15,hide);
    mass(shin,0,-0.61,0.12,0.19,0.13,0.25,mane);
    return {thigh,shin,phase:(side===end?0:Math.PI)+(end<0?0.36:0)};
  }));
  for(let i=0;i<8;i++){
    const z=.85-i*.28;
    const crest=point(body,0,2.46-i*.067,z,.14,.32+(7-i)*.046,pelt);
    crest.rotation.x=-.61;
  }
  const tail=joint(body,0,1.73,-1.48);
  mass(tail,0,0.16,-0.5,0.17,0.27,0.73,mane).rotation.x=0.3;
  return {root,pose(time:number,howl:number,bound:number,bite:number){
    body.position.y=Math.sin(Math.PI*bound)*0.24;
    body.rotation.x=-0.17*Math.sin(Math.PI*2*bound)-0.12*howl;
    heads.forEach(({skull,jaw,ears,neck},i)=>{
      const alert=Math.sin(time*1.64+i*2.1);
      neck.rotation.y=(i-1)*0.32+alert*0.13-howl*(i-1)*0.24;
      ears.forEach((ear,k)=>{ear.rotation.x=-0.12+0.22*alert-0.37*bite; ear.rotation.z=(k?1:-1)*(0.15+0.19*howl);});
      skull.rotation.x=-howl*(0.88-i*0.07)+0.18*Math.sin(time*4+i)*bound;
      skull.rotation.y=Math.sin(time*1.15+i)*0.14;
      jaw.rotation.x=0.10+howl*(0.68+0.13*alert)+bite*(0.73+0.22*Math.cos(i+time*5));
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
      if(PAINTED_WORLD){
        // The cut in the actual ground reveals rock shelves sloping down to a hot seam.
        const walls:number[]=[],colors:number[]=[],indices:number[]=[];
        const bands=['#473132','#231922','#170e19','#701b15','#ff6a24','#ffbd53'];
        for(const side of [-1,1]) {
          const base=walls.length/3;
          for(let i=0;i<=96;i++){
            const u=i/96, x=(u-.5)*16;
            const wave=1.75*(Math.sin(u*32)*.15+Math.sin(u*79)*.056);
            const width=1.75*Math.pow(Math.max(0,Math.sin(Math.PI*u)),.67);
            for(let j=0;j<bands.length;j++){
              const v=j/(bands.length-1);
              const z=wave+side*width*(1.08-v);
              const strata=Math.sin(u*45+j)*.27+Math.sin(u*107-j)*.11;
              const y=terrainHeight(site.x+x,site.z+z)+.04-v*(4.3+strata);
              walls.push(x,y,z);
              const c=new THREE.Color(bands[j]).multiplyScalar(0.85+0.22*Math.sin(i*.36+j)+0.13*Math.cos(i*.65-j));
              colors.push(c.r,c.g,c.b);
              if(i&&j){const k=base+i*bands.length+j; indices.push(k,k-1,k-1-bands.length,k,k-1-bands.length,k-bands.length);}
            }
          }
        }
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(walls,3));
        geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);
        const banks=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
        banks.position.set(site.x,0,site.z);this.group.add(banks);
        this.crack.visible=false;
      }
      this.crack.position.set(site.x,0,site.z);this.group.add(this.crack,this.beast.root);
    }
    this.previous.copy(site);
    this.update(0);
    this.fx.sound(kind==='rishabh'?'descent':'split');
  }
  get aperture(){return this.crack?.material.uniforms.opening.value ?? 0;}
  crossingHeight(p:THREE.Vector3){
    if(!this.crack || Math.abs(p.x-this.site.x)>7.6)return 0;
    const t=THREE.MathUtils.clamp((p.z-this.site.z+2.2)/4.4,0,1);
    return 0.54*Math.sin(Math.PI*t)**2*this.crack.material.uniforms.opening.value;
  }
  update(dt:number){
    this.age+=dt;const t=this.age;
    this.emission+=dt;const emit=this.emission>=0.1;if(emit)this.emission=0;
    if(this.stone){
      const fall=1-Math.min(1,(t/1.3)**1.8);
      this.stone.position.copy(this.site).addScaledVector(new THREE.Vector3(-11,23,-6),fall);
      this.stone.position.y+=0.57;this.stone.rotation.set(fall*2,fall*3.7,0.3+fall);
      this.glow!.material.opacity=0.22+fall*0.6+0.06*Math.sin(t*2);
      if(t>=1.3&&!this.impact){
        this.impact=true;this.prey.forEach(q=>q.take());this.prey=[];
        this.fx.sound('impact');this.fx.shake(0.36);this.fx.light(this.site,purple,11,1.3,27);
      }
      if(emit){
        const p=this.stone.position;
        if(!this.impact){
          this.fx.light(p,purple,2.8,.17,12);
          for(let i=0;i<9;i++) this.fx.mist.emit({x:p.x-i*.21,y:p.y+i*.46,z:p.z-i*.12,vx:-1.6,vy:2.1,vz:-.9,color:purple,size:.35+i*.13,sizeEnd:2,alpha:.42,ttl:.75,style:'mist'});
        }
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
    if(emit && (t<6 || Math.floor(t*2)%5===0)){
      this.fx.light(this.site,iron,1.2+0.45*Math.sin(t*5),0.24,10);
      const x=this.site.x+Math.sin(t*5.4)*6;
      this.fx.particles.emit({x,y:terrainHeight(x,this.site.z)+0.25,z:this.site.z,vx:0.19,vy:1.4,vz:-0.11,color:iron,size:.09,ttl:1.6,style:'spark'});
    }
    const emerge=ease(t,0.75,2.1), howl=ease(t,2.1,2.65)*(1-ease(t,3.55,4.1));
    if(t>2.6 && !this.impact){this.impact=true;this.fx.sound('howl');}
    const hunt=Math.max(0,t-4.12), index=Math.floor(hunt/0.81), phase=(hunt/0.81)%1;
    const count=this.prey.length;
    if(index>count){beast.root.visible=false;this.prey.length=0;return;}
    while(this.swallowed<Math.min(index,count)){
      this.previous.copy(this.prey[this.swallowed].position());
      this.prey[this.swallowed++].take(); this.fx.sound('snap');
    }
    beast.root.visible=emerge>0;
    const to=index<count?this.prey[index].position():this.site;
    beast.root.position.copy(this.site);
    if(t<4.12){
      const face=Math.atan2(this.fx.eye.x-this.site.x,this.fx.eye.z-this.site.z);
      const moon=Math.atan2(MOON_DIRECTION.x,MOON_DIRECTION.z)-face;
      beast.root.rotation.y=face+Math.atan2(Math.sin(moon),Math.cos(moon))*howl*.57;
      beast.root.scale.setScalar(1);
      beast.root.position.y-=3.65*(1-emerge);
      beast.root.position.z+=0.72*Math.sin(Math.PI*emerge);
      beast.root.rotation.x=-0.42*Math.sin(Math.PI*emerge);
    }else{
      beast.root.position.lerpVectors(this.previous,to,ease(phase,0,0.88));
      beast.root.position.y+=Math.sin(phase*Math.PI)*2.4;
      beast.root.rotation.y=Math.atan2(to.x-this.previous.x,to.z-this.previous.z);
      beast.root.scale.setScalar(1);
      beast.root.rotation.x=index===count?ease(phase,0.4,1)*0.9:0;
      if(index===count) beast.root.position.y-=ease(phase,0.47,1)*5;
    }
    beast.pose(t,howl,t<4.12?Math.sin(Math.PI*emerge)*0.55:phase,t<4.12?0:Math.sin(Math.PI*ease(phase,0.38,0.98)));
  }
  dispose(){this.group.removeFromParent();disposeGroup(this.group);}
}
