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
  trumpet:[[-.20,.19,'#3d3024'],[.10,.16,'#64462d'],[.48,.12,'#8c603a',.19],
    [.65,.23,'#94613b',.67],[.79,.55,'#8c643c',1],[.94,.81,'#9c6b38',.68],
    [1.02,.88,'#cea05b',.18],[1.04,.78,'#ae763c'],[.87,.45,'#895327'],
    [.60,.17,'#603a24'],[.55,.05,'#402722']],
  bolete:[[-.19,.26,'#433424'],[.09,.32,'#735238'],[.32,.30,'#9b7c56'],
    [.54,.22,'#94754b'],[.63,.19,'#5a3f2c'],[.60,.48,'#805d3c'],
    [.65,.80,'#a78b5f'],[.71,.92,'#b7905f'],[.78,.94,'#6b3626'],
    [.97,.80,'#824530'],[1.12,.49,'#9f6040'],[1.17,.11,'#955236']],
  bonnet:[[-.20,.12,'#302833'],[.13,.09,'#59505c'],[.69,.051,'#776877'],
    [.83,.06,'#a1838e',.48],[.77,.28,'#907285',1],[.70,.52,'#82647a',.78],
    [.74,.54,'#b79b99',.28],[.84,.44,'#765973'],[1.03,.26,'#5f4260'],
    [1.15,.13,'#826175'],[1.18,.04,'#926a7c']],
};

interface CapShape { positions:number[]; colors:number[]; indices:number[]; distant:number[] }
const models=new Map<string,CapShape>();

function model(kind:Fungus,age:number):CapShape {
  const key=kind+age, cached=models.get(key);
  if(cached)return cached;
  const rows=forms[kind], sectors=kind==='trumpet'?32:kind==='bonnet'?24:28;
  const phase=age*2.03+.43,young=age===0;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const pigments=rows.map(row=>new THREE.Color(row[2]));
  for(let row=0;row<rows.length;row++){
    const [height,radius,,gills=0]=rows[row];
    const cap=row>=(kind==='trumpet'?3:kind==='bonnet'?4:5);
    const lean=(kind==='bonnet'?.28:kind==='trumpet'?.19:.09)*Math.max(height,0)**1.6;
    for(let j=0;j<sectors;j++){
      const a=j/sectors*Math.PI*2;
      const roll=.56*Math.cos(3*a+phase)+.29*Math.sin(5*a+.8)+.15*Math.sin(2*a-phase*.5);
      const fold=.5+.5*Math.cos(a*sectors/2+height*.85);
      const chipped=kind==='bolete'&&age===2?Math.max(0,Math.cos(a*2+.8))**19:0;
      const width=radius*(young&&cap?.78:1)*(1+(.11*Math.sin(a+phase)+.046*Math.sin(4*a+.9)
        -.11*chipped)*radius);
      const margin=kind==='trumpet'?.20:kind==='bonnet'?.12:.072;
      const tilt=cap?(.06+age*.039)*radius*Math.cos(a+.5*phase):0;
      const y=height+tilt+margin*roll*radius**1.7-(young&&cap?.16*radius:0)-gills*fold*.036;
      positions.push(lean+Math.cos(a)*width,y,.047*height*height+Math.sin(a)*width*(1-.075*Math.cos(phase)));
      // A single broad dry brush turns over the cap. The edge breaks
      // on a lifted lobe, leaving the far cheek in one darker value.
      const stroke=Math.sin(a*2+phase+height*1.6)+.48*roll;
      const bank=THREE.MathUtils.smoothstep(stroke,.36,.74);
      const stain=cap?.76+.14*roll+.40*bank+.15*chipped:.88+.06*Math.cos(a*4-phase*.65);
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
    const first=vertices.length/3, width=plant.width*(plant.kind==='bonnet'?.6:1);
    // An extra section through the foot keeps the short shadow seated across
    // a change of grade. The two brush shapes share this small piece of soil.
    for(const along of [-1.18,0,.95,1.8,2.68,3.95]){
      for(const across of [-1.32,1.32]){
        const u=along*plant.height,v=across*width;
        const x=plant.x+away.x*u-away.y*v,z=plant.z+away.y*u+away.x*v;
        vertices.push(x,ground(x,z)+.007,z);
        coords.push(across,along);
      }
    }
    for(let row=0;row<5;row++){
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
        float cap=1.-smoothstep(.37,1.20,length(vec2(footprint.x,(footprint.y-2.35)*.77)));
        float dark=.78*foot+.42*cap*moonThroughWood(soil+vec3(0.,.08,0.));
        gl_FragColor=vec4(mix(vec3(1.),vec3(.16,.22,.29),dark),1.);}`
  });
  // Each ground patch is one surface. A transparent back pass would paint its shadow twice.
  material.forceSinglePass=true;
  const mesh=new THREE.Mesh(geo,material);
  mesh.name='Shade beneath the mushroom banks';
  return mesh;
}
