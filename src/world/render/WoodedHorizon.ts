import * as THREE from 'three';
import type { ArtResources } from '../storybook.ts';
import { FIGURE_LIGHT } from '../rig/figureMaterial.ts';
import { INK } from './InkPaint.ts';

const turn=Math.PI*2;

/** Hills beyond the walkable wood. The low saddle is where the fen drains.
 * The higher folded country to its west stays in the same place on a return walk. */
export function woodedHorizon(art:ArtResources):THREE.Mesh {
  const position:number[]=[], wash:number[]=[], index:number[]=[];
  const stations=512, folds=[0,.28,.56,.80,1];
  const rises=(a:number,centre:number,width:number)=>Math.exp((Math.cos(a-centre)-1)/width);
  for(let layer=0;layer<3;layer++){
    const start=position.length/3;
    for(let i=0;i<=stations;i++){
      const a=(i%stations)/stations*turn, co=Math.cos(a),si=Math.sin(a);
      const spine = 7+layer*2.9 + rises(a,-1.9+layer*.19,.16)*(12+layer*4)
        + rises(a,.53+layer*.14,.20)*(8+layer*3) + rises(a,2.33-layer*.1,.12)*10;
      const shoulder=3.6*Math.sin(3*a+layer*.9)+1.6*Math.cos(7*a-layer*1.7);
      const distance=103+layer*35+8*Math.sin(2*a+layer)+4*Math.cos(5*a+layer*.91);
      const groves=.5+.5*Math.sin(7*a+.8*Math.sin(3*a)+layer);
      // The nearest ridge breaks into little asymmetric wooded heads. Far
      // summits only carry the broad wash of rock; the two don't share a contour.
      const knuckles=Math.abs(Math.sin(a*61+2*Math.cos(13*a)+layer))*.8
        +Math.sin(a*28+1.4*Math.cos(9*a));
      for(const v of folds){
        const spur=3.8*Math.cos(8*a-layer+v*2)+1.4*Math.sin(21*a+.9*v);
        const r=distance-(1-v)*(17+3*layer+spur);
        const crest=spine+shoulder + (layer<2?(1.5-layer*.45)*groves*knuckles:Math.sin(a*14+.7)*1.3);
        const y=-7+v*(crest+7)+(1-v)*v*(spur-3.2);
        position.push(si*r,y,-co*r);
        wash.push(layer/2,v,.5+.5*Math.cos(8*a+v*1.8-layer));
      }
      if(i===stations)continue;
      for(let row=0;row<folds.length-1;row++){
        const p=start+i*folds.length+row,next=p+folds.length;
        index.push(p,p+1,next,next,p+1,next+1);
      }
    }
  }
  const geometry=art.geometry(new THREE.BufferGeometry());
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('wash',new THREE.Float32BufferAttribute(wash,3));
  geometry.setIndex(index);geometry.computeVertexNormals();
  const material=art.material(new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{uAir:FIGURE_LIGHT.uAir,uDaylight:INK.uDaylight,uMoon:INK.uMoonDir},
    vertexShader:`attribute vec3 wash;varying vec3 pigment;varying vec3 face;
      void main(){pigment=wash;face=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=min(gl_Position.z,gl_Position.w*.99998);}`,
    fragmentShader:`uniform vec3 uAir;uniform float uDaylight;uniform vec3 uMoon;
      varying vec3 pigment;varying vec3 face;
      void main(){
        vec3 n=normalize(face);if(n.y<0.)n=-n;
        float ridge=pigment.x,height=pigment.y;
        float facet=smoothstep(-.25,.63,dot(n,uMoon)*.72+.32*pigment.z);
        float wash=smoothstep(.19,.78,height);
        vec3 near=mix(vec3(.009,.019,.022),vec3(.014,.029,.034),wash);
        vec3 far=mix(vec3(.019,.029,.043),vec3(.029,.044,.061),wash);
        vec3 night=mix(near,far,ridge)+uAir*(.13+.18*ridge);
        night*=.81+.24*facet+.065*height;
        vec3 daylight=mix(uAir*vec3(.38,.51,.48),uAir*vec3(.79,.85,.85),ridge);
        daylight*=.85+.15*facet+.09*height;
        vec3 paint=mix(night,daylight,uDaylight);
        gl_FragColor=vec4(paint,1.0);
        #include <colorspace_fragment>
      }`
  }));
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Wooded ridges beyond the Hushwood';return mesh;
}
