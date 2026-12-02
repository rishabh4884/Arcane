import * as THREE from 'three';
import { crystalMeteor, prepareMeteorStone } from './crystalMeteor.ts';
import { PAINTED_WORLD } from '../authored.ts';
import { UnderwoodHunt } from './underwoodHunt.ts';
import { terrainHeight, type Obstacle } from '../spatial.ts';
import { disposeGroup, glowSprite } from '../vfx.ts';
import type { ParticleSystem } from '../particles.ts';

type Secret = 'rishabh' | 'darshil';
export interface Quarry { position(): THREE.Vector3; bitePoint?(out:THREE.Vector3):void; release?():void; take(): void }
interface Effects {
  eye:THREE.Vector3;
  obstacles:Obstacle[];
  mist: ParticleSystem;
  particles: ParticleSystem;
  sound(kind: 'impact' | 'howl' | 'descent' | 'split' | 'snap' | 'scrabble'): void;
  light(p: THREE.Vector3, color: THREE.Color, strength: number, time: number, radius: number): void;
  shake(amount: number): void;
}
const purple = new THREE.Color('#ba73ff');
const iron = new THREE.Color('#ff6223');
const ease = THREE.MathUtils.smoothstep;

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
  private landingObstacle?:Obstacle;
  private blocksPassage=false;
  private emission=0;
  private readonly privateStone;
  private readonly meteor;
  private readonly stone;
  private readonly flight = new THREE.Vector3();
  private readonly spark = new THREE.Vector3();
  private readonly landingYaw:number;
  private readonly crack;
  private readonly beast;
  private readonly glow;
  constructor(readonly kind:Secret, readonly site:THREE.Vector3, private prey:Quarry[], private fx:Effects, meteorStone?:ReturnType<typeof prepareMeteorStone>){
    const facing=this.fx.eye.clone().sub(site).setY(0).normalize();
    this.landingYaw=Math.atan2(facing.x,facing.z);
    this.privateStone=kind==='rishabh' && !meteorStone?prepareMeteorStone():undefined;
    const ore=meteorStone??this.privateStone;
    this.meteor=kind==='rishabh'&&ore?crystalMeteor(site,this.landingYaw,ore):null;
    this.stone=this.meteor?.root;
    this.flight.set(-8,12,-5).applyAxisAngle(new THREE.Vector3(0,1,0),this.landingYaw);
    if(this.meteor)this.group.add(this.meteor.vapour.group,this.meteor.chips.group,this.meteor.bed);
    this.crack=kind==='darshil'?fissure():null;
    this.beast=this.crack?new UnderwoodHunt(site,fx.eye,prey,fx.sound):null;
    this.glow=this.stone?glowSprite('#bf7bff',5,undefined,0.65):null;
    if(this.stone && this.glow){this.group.add(this.stone);this.stone.add(this.glow);}
    if(this.crack && this.beast){
      const p=this.crack.geometry.attributes.position;
      for(let i=0;i<p.count;i++)p.setY(i,terrainHeight(site.x+p.getX(i),site.z+p.getZ(i))+0.39);
      if(PAINTED_WORLD){
        // The cut in the actual ground reveals rock shelves sloping down to a hot seam.
        const walls:number[]=[],colors:number[]=[],uvs:number[]=[],indices:number[]=[];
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
              walls.push(x,y,z);uvs.push(u,v);
              const c=new THREE.Color(bands[j]).multiplyScalar(0.85+0.22*Math.sin(i*.36+j)+0.13*Math.cos(i*.65-j));
              colors.push(c.r,c.g,c.b);
              if(i&&j){const k=base+i*bands.length+j; indices.push(k,k-1,k-1-bands.length,k,k-1-bands.length,k-bands.length);}
            }
          }
        }
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(walls,3));
        geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
        // The hot bed lights the undersides of two ledges. Small vents carry this colour
        // up the far wall where the player can see it at a shallow angle.
        const wallPaint=new THREE.ShaderMaterial({side:THREE.DoubleSide,vertexColors:true,
          uniforms:{time:this.crack.material.uniforms.time},vertexShader:`
            varying vec2 shelf;varying vec3 paint;
            void main(){shelf=uv;paint=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
          `,fragmentShader:`
            varying vec2 shelf;varying vec3 paint;uniform float time;
            void main(){
              float u=shelf.x,d=shelf.y;
              float pulse=.68+.19*sin(time*2.7+u*19.)+.10*sin(time*5.1-u*31.);
              float lip=d+.045*sin(u*46.)+.019*sin(u*113.);
              float layers=exp(-abs(lip-.22)*48.)+.8*exp(-abs(lip-.49)*57.);
              float flow=sin(u*71.+d*2.+.9*sin(d*6.+u*27.));
              float vein=(1.-smoothstep(.025,.18,abs(flow)))*smoothstep(.02,.23,d);
              float vents=smoothstep(-.44,.72,sin(35.*u+1.)+.64*cos(53.*u));
              vec3 c=paint+vec3(.41,.091,.021)*vents*pulse*(layers+vein*.72)
                +vec3(.24,.041,.007)*pulse*smoothstep(.32,.89,d);
              gl_FragColor=vec4(c,1.);
              #include <colorspace_fragment>
            }`});
        const banks=new THREE.Mesh(geo,wallPaint);
        banks.position.set(site.x,0,site.z);this.group.add(banks);
        this.crack.visible=false;
      }
      this.crack.position.set(site.x,0,site.z);this.group.add(this.crack,this.beast.root);
    }
    if(this.beast)this.prey=[];
    this.update(0);
    this.fx.sound(kind==='rishabh'?'descent':'split');
  }
  get aperture(){return this.crack?.material.uniforms.opening.value ?? 0;}
  setVisible(visible:boolean){
    this.group.visible=visible;
    const obstacle=this.landingObstacle;
    if(!obstacle || this.blocksPassage===visible)return;
    if(visible)this.fx.obstacles.push(obstacle);
    else{
      const index=this.fx.obstacles.indexOf(obstacle);
      if(index>=0)this.fx.obstacles.splice(index,1);
    }
    this.blocksPassage=visible;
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
      const fall=1-Math.min(1,(t/1.3)**1.65);
      const settled=Math.max(0,t-1.3);
      this.stone.position.copy(this.site).addScaledVector(this.flight,fall);
      this.stone.position.y+=Math.sin(fall*Math.PI)*1.35;
      this.stone.position.y+=.45+.14*Math.exp(-settled*11)*Math.sin(settled*25);
      this.stone.rotation.order='YXZ';
      this.stone.rotation.set(fall*1.45-.08,this.landingYaw+fall*2.1,.28+fall*.79+.08*Math.sin(settled*21)*Math.exp(-settled*9));
      this.meteor!.settle(settled);
      this.meteor!.vapour.update(settled,this.site);
      this.meteor!.chips.update(settled,this.site);
      this.glow!.material.opacity=0.08+fall*0.42+0.026*Math.sin(t*2);
      if(t>=1.3&&!this.impact){
        this.meteor!.bed.visible=true;
        this.landingObstacle=this.meteor!.footprint();
        this.setVisible(this.group.visible);
        this.impact=true;this.prey.forEach(q=>q.take());this.prey=[];
        this.fx.sound('impact');this.fx.shake(0.36);this.fx.light(this.site,purple,11,1.3,27);
      }
      if(emit){
        const p=this.stone.position;
        if(!this.impact){
          this.fx.light(p,purple,2.8,.17,12);
          for(let i=0;i<7;i++){
            const along=i*.022,curl=t*9+i*.81;
            const drift=.06+i*.065;
            this.fx.mist.emit({x:p.x+this.flight.x*along+Math.cos(curl)*drift,y:p.y+this.flight.y*along,
              z:p.z+this.flight.z*along+Math.sin(curl)*drift,vx:Math.cos(curl)*1.2,vy:.84+i*.12,vz:Math.sin(curl),
              color:purple,size:.25+i*.044,sizeEnd:.86+i*.055,alpha:.20,ttl:.64,style:'mist'});
            if(i%2===0)this.fx.particles.emit({x:p.x+Math.cos(curl)*.75,y:p.y+.17,z:p.z+Math.sin(curl)*.69,
              vx:this.flight.x*.22+Math.cos(curl)*1.7,vy:1.8+i*.32,vz:this.flight.z*.17,color:purple,size:.075,ttl:.47,style:'spark'});
          }
        }
        const tips=this.meteor!.tips, tip=tips[Math.floor(t*7)%tips.length];
        this.spark.copy(tip);this.stone.localToWorld(this.spark);
        this.fx.particles.emit({x:this.spark.x,y:this.spark.y,z:this.spark.z,vx:.03,vy:.32,vz:0,color:purple,size:.062,ttl:.66,style:'spark'});
        if(this.impact && settled<.52){
          for(let i=0;i<11;i++){
            const a=i*2.39996+t*6, speed=2.4+(i%4)*1.1;
            this.fx.particles.emit({x:p.x+Math.cos(a),y:p.y-.1,z:p.z+Math.sin(a),vx:Math.cos(a)*speed,
              vy:1.4+i%3,vz:Math.sin(a)*speed,gravity:7,color:purple,size:.065,ttl:.68,style:'spark'});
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
    beast.update(t);
  }
  dispose(){this.setVisible(false);this.beast?.dispose();this.group.removeFromParent();disposeGroup(this.group);this.privateStone?.dispose();}
}
