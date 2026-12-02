import * as THREE from 'three';
import { CANOPY_LIGHT_GLSL, canopyLight, woodlandMoon } from './render/CanopyLight.ts';
import { fracture, fractureMask } from './fx/fracture.ts';

export type Fungus = 'trumpet' | 'bolete' | 'bonnet';
export interface FungalSite {
  kind:Fungus; x:number; y:number; z:number; height:number; width:number; turn:number; age:number;
}

type Ring = readonly [height:number, radius:number, pigment:string, fluting?:number];
const forms:Record<Fungus,readonly Ring[]>={
  // Each section runs from the buried foot up the underside, over the lip
  // and back into the crown. A trumpet has a hollow throat sunk into the cup.
  trumpet:[[-.12,.18,'#60452d'],[.10,.15,'#886540'],[.48,.13,'#a27843',.24],
    [.65,.24,'#a77d4b',.76],[.80,.55,'#9c754b',1],[.96,.80,'#ab8051',.82],
    [1.02,.83,'#bd9862',.21],[1.04,.74,'#ac8053'],[.89,.45,'#a0723a'],
    [.77,.21,'#8e6032'],[.74,.06,'#775438']],
  bolete:[[-.11,.20,'#655240'],[.09,.26,'#8b7658'],[.30,.30,'#ac9470'],
    [.56,.20,'#a68963'],[.64,.16,'#877451'],[.66,.45,'#92815c'],
    [.70,.79,'#a99a64'],[.75,.92,'#9b8059'],[.83,.94,'#85573b'],
    [1.02,.76,'#8c5838'],[1.15,.46,'#976543'],[1.19,.10,'#996b45']],
  bonnet:[[-.09,.10,'#494451'],[.13,.09,'#5d5660'],[.69,.055,'#85797d'],
    [.83,.068,'#a3948f',.48],[.77,.28,'#93838e',1],[.73,.49,'#94828a',.78],
    [.77,.52,'#837079',.36],[.86,.43,'#71606c'],[1.04,.24,'#6c5663'],
    [1.10,.12,'#79616b'],[1.12,.038,'#826d72']],
};

interface CapShape { positions:number[]; colors:number[]; indices:number[]; distant:number[] }
const models=new Map<string,CapShape>();

function model(kind:Fungus,age:number):CapShape {
  const key=kind+age, cached=models.get(key);
  if(cached)return cached;
  const rows=forms[kind], sectors=kind==='trumpet'?32:kind==='bonnet'?24:20;
  const phase=age*2.03+.43,young=age===0;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const pigments=rows.map(row=>new THREE.Color(row[2]));
  for(let row=0;row<rows.length;row++){
    const [height,radius,,gills=0]=rows[row];
    const cap=radius>.32||row>=rows.length-3;
    const lean=(kind==='bonnet'?.28:kind==='trumpet'?.19:.09)*Math.max(height,0)**1.6;
    for(let j=0;j<sectors;j++){
      const a=j/sectors*Math.PI*2;
      const roll=.56*Math.cos(3*a+phase)+.29*Math.sin(5*a+.8)+.15*Math.sin(2*a-phase*.5);
      const fold=.5+.5*Math.cos(a*sectors/2+height*.85);
      const width=radius*(young&&cap?.80:1)*(1+(.12*Math.sin(a+phase)+.053*Math.sin(4*a+.9))*radius);
      const margin=kind==='trumpet'?.22:kind==='bonnet'?.13:.064;
      const y=height+margin*roll*radius**1.7-(young&&cap?.10*radius:0)-gills*fold*.047;
      positions.push(lean+Math.cos(a)*width,y,.047*height*height+Math.sin(a)*width*(1-.075*Math.cos(phase)));
      const stain= cap ? .96+.085*roll+.065*Math.cos(a*2+height*4) : .95+.06*Math.cos(a*4-phase*.65);
      const tone=stain*(1-gills*fold*.48);
      const color=pigments[row];
      colors.push(color.r*tone,color.g*tone,color.b*tone);
      if(row>0){
        const left=(row-1)*sectors+j,right=(row-1)*sectors+(j+1)%sectors;
        indices.push(left,left+sectors,right,right,left+sectors,right+sectors);
      }
    }
  }
  const last=rows.length-1, apex=positions.length/3, end=rows[last][0];
  positions.push((kind==='bonnet'?.28:kind==='trumpet'?.19:.09)*end**1.6,end,.047*end*end);
  pigments[last].toArray(colors,colors.length);
  for(let j=0;j<sectors;j++) indices.push(last*sectors+j,apex,last*sectors+(j+1)%sectors);
  const distant:number[]=[];
  const outline=kind==='bolete'?[0,2,4,7,9,11]:kind==='trumpet'?[0,2,4,6,8,10]:[0,2,3,6,8,10];
  for(let j=0;j<sectors;j+=2){
    const next=(j+2)%sectors;
    for(let r=1;r<outline.length;r++){
      const below=outline[r-1]*sectors,above=outline[r]*sectors;
      distant.push(below+j,above+j,below+next,below+next,above+j,above+next);
    }
    distant.push(last*sectors+j,apex,last*sectors+next);
  }
  const shape={positions,colors,indices,distant};
  models.set(key,shape);
  return shape;
}

/** Bake all species into the existing culled bank mesh. Caps share vertices
 * around the rim, so the light turns smoothly from the gills onto the crown. */
export function plantFungus(site:FungalSite,positions:number[],colors:number[],indices:number[],distant:number[],heights:Float32Array){
  const sculpt=model(site.kind,site.age),start=positions.length/3,sin=Math.sin(site.turn),cos=Math.cos(site.turn);
  for(let i=0;i<sculpt.positions.length;i+=3){
    const x=sculpt.positions[i]*site.width,z=sculpt.positions[i+2]*site.width,y=sculpt.positions[i+1];
    positions.push(site.x+x*cos+z*sin,site.y+y*site.height,site.z+z*cos-x*sin);
    colors.push(sculpt.colors[i],sculpt.colors[i+1],sculpt.colors[i+2]);
    heights[start+i/3]=-.02-.72*Math.max(0,y);
  }
  for(const index of sculpt.indices)indices.push(start+index);
  for(const index of sculpt.distant)distant.push(start+index);
}

export function fungusVertices(site:FungalSite){return model(site.kind,site.age).positions.length/3;}

/** Tight occlusion at a stem, a broader print from the cap where moonlight
 * reaches it. Both follow the actual soil and leave an opened fissure clear. */
export function fungalShade(sites:FungalSite[],ground:(x:number,z:number)=>number) {
  const vertices:number[]=[],coords:number[]=[],indices:number[]=[];
  const away=new THREE.Vector2(-woodlandMoon.x,-woodlandMoon.z).normalize();
  for(const plant of sites){
    const first=vertices.length/3, width=plant.width*(plant.kind==='bonnet'?.60:1);
    // An extra section through the foot keeps the short shadow seated across
    // a change of grade. The two brush shapes share this small piece of soil.
    for(const along of [-1.18,0,1.36,2.94]){
      for(const across of [-1.32,1.32]){
        const u=along*plant.height,v=across*width;
        const x=plant.x+away.x*u-away.y*v,z=plant.z+away.y*u+away.x*v;
        vertices.push(x,ground(x,z)+.007,z);
        coords.push(across,along);
      }
    }
    for(let row=0;row<3;row++){
      const i=first+row*2;
      indices.push(i,i+1,i+2,i+1,i+3,i+2);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
  geo.setIndex(indices);
  const material=new THREE.ShaderMaterial({
    transparent:true,premultipliedAlpha:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.MultiplyBlending,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    uniforms:{...canopyLight,uFracture:fracture},
    vertexShader:`varying vec2 footprint;varying vec3 soil;
      void main(){footprint=uv;soil=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 footprint;varying vec3 soil;
      ${CANOPY_LIGHT_GLSL}
      ${fractureMask}
      void main(){if(insideFracture(soil.xz))discard;
        float foot=1.-smoothstep(.08,.89,length(footprint));
        float cap=1.-smoothstep(.35,1.20,length(vec2(footprint.x,(footprint.y-1.33)*.76)));
        float dark=.78*foot+.42*cap*moonThroughWood(soil+vec3(0.,.08,0.));
        gl_FragColor=vec4(mix(vec3(1.),vec3(.16,.22,.29),dark),1.);}`
  });
  // Each ground patch is one surface. A transparent back pass would paint its shadow twice.
  material.forceSinglePass=true;
  const mesh=new THREE.Mesh(geo,material);
  mesh.name='Shade beneath the mushroom banks';
  return mesh;
}
