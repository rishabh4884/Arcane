import * as THREE from 'three';
import { drawn } from '../render/DrawnProp.ts';
import { DRAWN_LOOK } from '../authored.ts';

/** The bell, crook and hauling cord travel on the same staff from the first walk to the last toll. */
export function heraldStaff(illustrated=DRAWN_LOOK){
    const staff = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.8, 9), new THREE.MeshStandardMaterial({ color: '#544030' }));
    shaft.name='Ash shaft';
    shaft.position.y = 1.4;
    const bell = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.015, 0.25), new THREE.Vector2(0.11, 0.19), new THREE.Vector2(0.14, 0.08), new THREE.Vector2(0.2, 0), new THREE.Vector2(0.16, 0.02),
    ], 24), new THREE.MeshStandardMaterial({ color: '#b09455', roughness: 0.55, side: THREE.DoubleSide }));
    const mount = new THREE.Group();
    mount.name='Bell suspension';
    mount.position.set(0.65,2.44,0);
    const crook=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0,2.68,0),new THREE.Vector3(.11,2.81,0),new THREE.Vector3(.43,2.7,0),new THREE.Vector3(.65,2.44,0)
    ]),20,.034,8,false),shaft.material);
    crook.name='Crooked bough';bell.name='Cast bronze bell';
    staff.add(crook);
    bell.position.y = -0.25;
    const cordMaterial = new THREE.MeshStandardMaterial({ color: '#baaa87', roughness: 1 });
    const links = Array.from({ length: 15 }, () => new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 1, 6), cordMaterial));
    const knot=new THREE.Mesh(new THREE.TorusGeometry(.039,.015,7,14),cordMaterial);
    links.forEach((link,i)=>{link.name='Pull cord '+(i+1);});
    knot.name='Herald cord knot'; mount.add(...links,bell,knot);
    for(const h of [0.38,1.03,1.10,2.38,2.61]){
      const collar=new THREE.Mesh(new THREE.TorusGeometry(.052,.012,6,18),bell.material);
      collar.name='Bronze binding';collar.rotation.x=Math.PI/2; collar.position.y=h; staff.add(collar);
    }
    const clapper=new THREE.Mesh(new THREE.SphereGeometry(.055,12,8),bell.material);
    const tongue=new THREE.Group();
    tongue.name='Hinged tongue';clapper.name='Clapper';
    tongue.position.y=-.045; clapper.position.y=-.20; tongue.add(clapper); mount.add(tongue);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.188,.012,8,32),new THREE.MeshStandardMaterial({color:'#d0b676',roughness:.62}));
    rim.name='Burnished lip';rim.rotation.x=Math.PI/2;rim.position.y=-.247;mount.add(rim);
    staff.add(shaft, mount);
    staff.name='The Herald’s bell staff';
    if(illustrated)drawn(staff);
    const start=new THREE.Vector3(0,-.27,0),joint=new THREE.Vector3(),previous=new THREE.Vector3();
    const up=new THREE.Vector3(0,1,0),delta=new THREE.Vector3(), tip=new THREE.Vector3(-.06,-1.87,.12);
    function cord(end:THREE.Vector3,slack:number,swing:number){
      knot.position.copy(end);
      previous.copy(start);
      for(let i=0;i<links.length;i++){
        const u=(i+1)/links.length, bow=Math.sin(Math.PI*u)*slack;
        joint.copy(start).lerp(end,u);joint.x+=bow*(.13+swing*Math.sin(u*3.1));joint.y-=bow*.12;
        const link=links[i];
        link.position.copy(previous).lerp(joint,.5);
        delta.subVectors(previous,joint); link.scale.y=delta.length()+.008;
        link.quaternion.setFromUnitVectors(up,delta.normalize());previous.copy(joint);
      }
    }
    cord(tip,1,0);
    const zAxis=new THREE.Vector3(0,0,1),down=new THREE.Vector3(0,-1,0), localGravity=new THREE.Vector3();
    const support=new THREE.Quaternion(), hang=new THREE.Quaternion(), swingQ=new THREE.Quaternion();
    let hanging=false;
    return {staff,mount,knot,tongue,cord,
      carry(dt:number,time:number,angle:number){
        staff.getWorldQuaternion(support);
        localGravity.copy(down).applyQuaternion(support.invert());
        hang.setFromUnitVectors(down,localGravity);
        const swing=.068*Math.sin(time*1.3)+angle*.23;
        hang.multiply(swingQ.setFromAxisAngle(zAxis,swing));
        mount.quaternion.slerp(hang,hanging ? 1-Math.exp(-dt*12) : 1);
        hanging=true;
        tongue.rotation.z=-.12*Math.sin(time*1.3-.52)-angle*.36;
        tip.set(-.06+.12*Math.sin(time*1.3-.46),-1.87,.12+.07*Math.sin(time*1.3-.6));
        cord(tip,1,swing);
      },
      dispose(){
        const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
        staff.traverse(o=>{if(o instanceof THREE.Mesh){geometries.add(o.geometry);for(const m of [o.material].flat())materials.add(m);}});
        geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());staff.removeFromParent();
      }};
}
