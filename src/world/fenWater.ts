import * as THREE from 'three';
import { CANOPY_LIGHT_GLSL, canopyLight } from './render/CanopyLight.ts';
import { LANTERN_GLSL, SPELL_LIGHTS, groveLamps } from './LanternLighting.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import { INK } from './render/InkPaint.ts';
import { fracture, fractureMask } from './fx/fracture.ts';
import { fenBeds } from './fenBeds.ts';

type Ground = (x:number,z:number)=>number;
type Course = typeof fenBeds[number];

/** Keep a gently falling free surface through a crooked bed. Turn it up into
 * a ragged little scarp of silt where it meets the actual terrain, and bury
 * the outside of that scarp in the soil. Same triangles in either direction. */
export function watercourse(bed:Course, ground:Ground) {
  const xyz:number[]=[], marks:number[]=[], index:number[]=[];
  const rows=bed.length*9, columns=36, stride=columns+1;
  const smooth=THREE.MathUtils.smoothstep;
  // In plan, successive eroded banks cut across the one-metre diagonals
  // of the navigation grid. Pull soft mud over those corners before
  // painting the cut face. Bury only the outside seam in the exact soil.
  const patch=Array.from({length:12},(_,i)=>{
    const a=i*2.4,r=.43*Math.sqrt((i+.5)/12);
    return [r*Math.cos(a),r*Math.sin(a)];
  });
  for(let i=0;i<=rows;i++){
    const s=i*bed.length/rows;
    for(let j=0;j<=columns;j++){
      const bank=4.4*(j/columns-.5);
      const {x,y,z}=bed.place(s,bank);
      const base=ground(x,z);
      const tongue=.5+.32*Math.sin(s*3.1+bank*2.9)+.18*Math.cos(7*s-2*bank);
      const dam=smooth(Math.min(s,bed.length-s),0,.75)*smooth(2.2-Math.abs(bank),0,.63);
      let bankTop=0;
      for(const [u,v] of patch)bankTop+=ground(x+u,z+v);
      bankTop/=patch.length;
      const depth=y-bankTop-.16*(1-dam);
      const crest=.008+.033*tongue;
      const shelf=(.035+.078*tongue)*smooth(depth,-.16,-.036)*(1-smooth(depth,-.036,.093));
      const lip=(depth+crest-shelf)*dam;
      // Make the cut edge round without rounding the surface of the water.
      const mud=bankTop-.035+shelf;
      const surface=Math.max(y,mud)+Math.max(0,.015-Math.abs(y-mud))*.19;
      xyz.push(x,THREE.MathUtils.lerp(base-.065,surface,dam),z);
      marks.push(s,bank,Math.min(y-mud,lip),tongue);
      const k=i*stride+j;
      if(i&&j) index.push(k-stride-1,k-1,k,k-stride-1,k,k-stride);
    }
  }
  // Little fleets of frogbit jam against the inside of a bend. Each blade
  // cups toward the slit at its stalk, the far half catching a blue wash.
  const pools=bed===fenBeds[0]?[[3.1,-.62],[7.96,.54],[9.84,-.48]]:[[2.81,.26],[4.74,-.34]];
  const grade=bed.place(1,0).y-bed.place(0,0).y;
  const westward=bed===fenBeds[0];
  for(const [at,edge] of pools){
    for(const [offset,span,radius] of [[0,0,.235],[.27,.17,.126],[-.19,.24,.101],[.53,.11,.078]]){
      const s=at+offset, bank=edge-Math.sign(edge)*span;
      const {x,y,z}=bed.place(s,bank);
      if(y-ground(x,z)<.049)continue;
      const k=xyz.length/3;
      const float=.005+.03*radius;
      xyz.push(x,y+float,z);
      marks.push(s,bank,2,.27);
      for(let j=0;j<=16;j++){
        const u=j/16, a=6*u+s*3.42;
        const r=radius*(.92+.08*Math.sin(3*a+.62)+.055*Math.sin(5*a));
        const v=r*Math.cos(a),w=.78*r*Math.sin(a);
        const turn=Math.pow(Math.abs(u*2-1),4);
        xyz.push(x+v,y+float+.001+(westward?-v:w)*grade+turn*.15*r,z+w);
        marks.push(s,bank,2,.33+.19*Math.cos(a)+.47*turn);
        if(j)index.push(k,k+j+1,k+j);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('mark',new THREE.Float32BufferAttribute(marks,4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function fenWater(time:{value:number},ground:Ground) {
  const ink=new THREE.ShaderMaterial({
    uniforms:{...INK,...canopyLight,...SPELL_LIGHTS,uLanterns:groveLamps,
      uAir:FIGURE_LIGHT.uAir,uFracture:fracture,uTime:time},
    vertexShader:`
      attribute vec4 mark;
      varying vec4 bed;
      varying vec3 world,n;
      void main(){
        world=position;
        bed=mark;
        n=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform vec3 uAir,uMoonDir;
      uniform float uTime;
      varying vec3 world,n;
      varying vec4 bed;
      ${CANOPY_LIGHT_GLSL}
      ${LANTERN_GLSL}
      ${fractureMask}
      void main(){
        if(insideFracture(world.xz)) discard;
        vec3 normal=normalize(n);
        vec3 view=normalize(cameraPosition-world);
        float moon=moonThroughWood(world+vec3(0.,.06,0.));
        float s=bed.x,b=bed.y,t=uTime;
        float bend=sin(3.7*b+1.35*s);
        float depth=bed.z+.006*bend;
        float lip=smoothstep(-.08,-.019,depth);
        vec3 earth=mix(vec3(.012,.013,.008),vec3(.042,.029,.015),lip);
        earth*=.56+.47*bed.w+.24*smoothstep(.08,.6,dot(normal,uMoonDir));
        earth*=mix(vec3(.45,.53,.67),vec3(1.),moon)*skyUnderBoughs(world,moon,1.);
        // The dark undercut and its occasional hairline of bent sky.
        earth*=1.-.73*smoothstep(-.048,-.008,depth);
        float toe=smoothstep(.004,.016,depth)*(1.-smoothstep(.016,.028,depth));
        float deep=smoothstep(.005,.091,depth);
        // Opposing eddies crease the reflected silhouette of real overhead
        // boughs. Give the water between them a broad, quiet value.
        float fold=sin(9.1*s+1.6*bend-1.33*t)+.42*sin(s*17.-2.7*b-2.1*t);
        vec3 ray=reflect(-view,normalize(normal+vec3(.037*fold,0.,.016*bend)));
        vec2 reflected=world.xz+ray.xz*8./max(.48,ray.y);
        float opening=1.-boughCover(vec3(reflected.x,0.,reflected.y));
        float horizon=smoothstep(.24,.93,1.-view.y);
        vec3 water=mix(vec3(.003,.006,.007),vec3(.016,.032,.043),(.25+.75*horizon)*(.16+.84*opening));
        water*=mix(.68,1.,moon)*(.47+.53*deep);
        float glint=smoothstep(.68,.98,dot(ray,uMoonDir))*moon;
        float face=sin(1.91*s+2.31*b+.62*sin(4.12*s+.26*t));
        float stroke=smoothstep(.92,1.19,fold)*smoothstep(.39,.84,face);
        stroke*=smoothstep(-.81,.78,cos(4.*b+s*.59-t*.43));
        // An occasional drip from the leaning branch. The second ring is
        // fainter and dies into the far bank with the last of the light.
        float phase=fract(t*.189+step(0.,world.z)*.47);
        vec2 centre=world.z<0.?vec2(27.78,-27.02):vec2(31.88,16.);
        float r=length(world.xz-centre);
        float arc=r-.89*phase+.014*bend;
        float ripple=1.-smoothstep(0.,.025,abs(arc));
        ripple+=.37*(1.-smoothstep(0.,.026,abs(arc+.11)));
        ripple*=smoothstep(.02,.16,phase)*(1.-smoothstep(.21,.86,phase))*deep;
        ripple*=.66+.33*sin(5.24*s+b*3.8);
        water+=vec3(.033,.055,.075)*ripple*(.39+.61*opening);
        water+=vec3(.072,.12,.158)*(stroke*(.23*opening+glint)*deep+toe*.12*bed.w*smoothstep(-.47,.62,face));
        vec3 col=mix(earth,water,smoothstep(-.004,.006,depth));
        if(bed.z>1.) {
          col=mix(vec3(.011,.018,.008),vec3(.063,.087,.039),bed.w);
          col*=mix(.45,1.,moon)*skyUnderBoughs(world,moon,1.);
        }
        col+=vec3(.091,.036,.012)*lanternIllumination(world,normal)+.13*spellIllumination(world,normal);
        float air=1.-exp(-max(length(cameraPosition-world)-8.,0.)/48.);
        gl_FragColor=vec4(mix(col,uAir,air),1.);
        #include <colorspace_fragment>
      }`
  });
  return fenBeds.map(bed=>{
    const mesh=new THREE.Mesh(watercourse(bed,ground),ink);
    mesh.name=bed.name;
    return mesh;
  });
}

// Signed bank offsets put narrow fans of rushes below each cut in the peat.
// Keep them in the main vegetation batches, with the same wind and lighting.
export const reedFans = [
  [0,1.72,.74,.71],[0,2.07,.86,.36],[0,3.54,-.96,.53],[0,4.1,-1.04,.31],
  [0,7.15,.86,.91],[0,7.29,.63,.53],[0,9.66,-1.17,.42],[0,10.04,-1.06,.72],
  [1,2.72,.72,.57],[1,3.22,.88,.84],[1,3.46,.94,.56],[1,4.46,-.91,.46],
  [1,5.2,-.84,.34],[1,6.03,.46,.69],[1,6.33,.39,.38],
].map(([i,s,b,height])=>({...fenBeds[i].place(s,b),height,lean:i===0?2.4:1.28}));
