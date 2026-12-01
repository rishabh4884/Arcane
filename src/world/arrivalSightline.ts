import * as THREE from 'three';
import { nearbyScenery,sceneryDistance,type SolidInstance } from '../cutscene/scenerySightline.ts';
import { terrainHeight, WORLD_RADIUS,type Obstacle } from './spatial.ts';

type Occupant={figure:{group:THREE.Object3D};spec:{radius:number};state:{alive:boolean}};

/** Snapshot the scenery beside the active stretch of trail. The trunks' collision
 * cylinders cannot describe a leaning fork, a tent roof, or the Matron's bower. */
export class ArrivalSightline {
  private solids?:SolidInstance[];
  private readonly centre=new THREE.Vector3();
  private readonly ray=new THREE.Ray();
  constructor(private readonly camera:THREE.PerspectiveCamera,private readonly scenery:()=>THREE.Object3D[],
    private readonly obstacles:readonly Obstacle[],private readonly intersect:(ray:THREE.Ray,range:number)=>number|null){}

  invalidate():void{this.solids=undefined;}

  clear(point:THREE.Vector3):boolean{
    const eye=this.camera.position,ray=this.ray;
    if(!this.solids || this.centre.distanceToSquared(eye)>9){
      this.centre.copy(eye);this.solids=nearbyScenery(this.scenery(),eye,37);
    }
    ray.origin.copy(eye);ray.direction.subVectors(point,eye);
    const length=ray.direction.length();if(length<.05)return true;
    ray.direction.divideScalar(length);
    const range=length-.04;
    return this.intersect(ray,range)===null && sceneryDistance(ray,this.solids,range)>=range;
  }

  /** Check the head, chest and knees independently, leaving uneven cover at the feet. */
  arrival(mark:THREE.Vector3,heading:number,height:number,radius:number,hover:number,boss:boolean,others:readonly Occupant[]):THREE.Vector3 {
    const eye=this.camera.position, dx=mark.x-eye.x, dz=mark.z-eye.z;
    const raw=Math.atan2(dx,-dz)-heading;
    const halfFov=Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))*this.camera.aspect);
    const side=Math.min(.68,halfFov*.76);
    const aim=THREE.MathUtils.clamp(Math.atan2(Math.sin(raw),Math.cos(raw)),-side,side);
    const depth=boss?THREE.MathUtils.clamp(2.6*height+4,10,17):THREE.MathUtils.clamp(Math.hypot(dx,dz),15,23);
    const p=new THREE.Vector3(),target=new THREE.Vector3(),best=mark.clone();
    let bestScore=-Infinity;
    for(const reach of [depth,depth*.79,depth*.61]){
      for(const offset of [0,-.21,.21,-.43,.43,-.66,.66,-.92,.92]){
        const angle=aim+offset;if(Math.abs(angle)>side+.025)continue;
        const yaw=heading+angle, sin=Math.sin(yaw),cos=Math.cos(yaw);
        p.set(eye.x+reach*sin,0,eye.z-reach*cos);
        if(Math.hypot(p.x,p.z)>WORLD_RADIUS-radius || this.obstacles.some(o=>Math.hypot(p.x-o.x,p.z-o.z)<o.radius+radius+.2))continue;
        p.y=terrainHeight(p.x,p.z);
        const crowded=others.some(o=>o.state.alive && Math.hypot(o.figure.group.position.x-p.x,o.figure.group.position.z-p.z)<radius+o.spec.radius+.6);
        let score=-Math.abs(offset)-.8*(1-reach/depth)-(crowded?3:0);
        for(const [level,edge,weight] of [[.55,0,6],[.88,0,4],[.22,0,3],[.55,-.65,1],[.55,.65,1]]){
          target.set(p.x+cos*radius*edge,p.y+hover+height*level,p.z+sin*radius*edge);
          if(this.clear(target))score+=weight;
        }
        if(score>bestScore){bestScore=score;best.copy(p);}
        if(score>=15)return best;
      }
    }
    return best;
  }
}
