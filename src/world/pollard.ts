import * as THREE from 'three';
import { fracture, fractureMask } from './fx/fracture.ts';

const {sin, cos, exp, PI}=Math;
const {smoothstep,lerp}=THREE.MathUtils;
type Ground=(x:number,z:number)=>number;
const swell=(a:number)=>exp(-a*a);

/**
 * A pollarded tree is all shoulder. The side that once carried the crown
 * swells above the heel. The other side bends under the weight of the silk.
 * Follow that bend with continuous grain from buried root to last twig.
 * The curve is also the rig for the hanging cases.
 */
export function mulberryStem(branch:THREE.CatmullRomCurve3,ground:Ground,age:number) {
  const count=56, xyz:number[]=[], pigment:number[]=[], index:number[]=[];
  const {x,z}=branch.points[0], length=branch.getLength();
  const y=ground(x,z), side=Math.sign(x);
  const newWood=new THREE.Color('#cca272');
  const sap=new THREE.Color('#82624b'), bark=new THREE.Color('#564339');
  const umber=new THREE.Color('#362d2c'), moss=new THREE.Color('#505134'),col=new THREE.Color();
  const grain=age*1.93;
  // Broad uneven buttresses. Between them the soil can run nearly to
  // the heart of the tree. Only one bent knee reaches out over the bank.
  const feet=[
    [0,1.93,.285],[1.27,.96,.40],[2.60,1.36,.29],[3.71,.95,.36],[5.01,1.44,.34],
  ].map(([a,d,w],i)=>({angle:a+grain+.19*sin(age+i*2.3),d:d*(.94+.11*cos(age*2+i)),w}));
  // On the high outside bend, the long toe grows along the bank.
  if(age===4){feet[0].angle-=.64;feet[0].d*=.64;}
  const up=new THREE.Vector3(0,1,0), right=new THREE.Vector3(1,0,0), back=new THREE.Vector3(0,0,1);
  const transport=new THREE.Quaternion(), p=new THREE.Vector3(), outward=new THREE.Vector3();
  // Distance is measured on the real centreline. Set closely spaced rings
  // at the earth, around the pruning scar and through the elbow.
  const rings=[0,.27,.38,.46,.59,.79,1.04,1.36,1.57,1.78,1.98,2.18];
  for(let k=1;k<=8;k++)rings.push(2.18+k*.153);
  for(let k=1;k<=39;k++)rings.push(lerp(3.404,length,k/39));
  // Prune on the path side. The old silk-gatherers could reach these
  // from the saddle of the fork. One tree has almost closed its wound.
  const scarAngle=[-2.7,-1.61,-2.2,.46,2.25,.58][age];
  const toe:number[]=[];
  // Three small shelves follow the turn of one old wound, leaving the
  // silk-bearing bough and the arch over the lamp almost unmarked.
  const ledges:{p:THREE.Vector3,a:number,length:number}[]=[];
  for(const [j,s] of rings.entries()){
    const u=s/length,h=s-.36,centre=branch.getPointAt(u);
    const dir=branch.getTangentAt(u).lerp(new THREE.Vector3(0,1,0),1-smoothstep(h,.45,2.25)).normalize();
    transport.setFromUnitVectors(up,dir);
    right.applyQuaternion(transport);back.applyQuaternion(transport);up.copy(dir);
    const basal=1-smoothstep(h,.05,2.8), elbow=swell((u-.45)/.075);
    const shaft=.69-.53*u+.09*elbow+.058*swell((u-.56)/.055)-.044*swell((u-.67)/.067)-.127*smoothstep(u,.86,1);
    const twist=grain+.49*sin(7*u+age*.6)+.19*cos(h*.82);
    for(let i=0;i<count;i++){
      const a=i*PI*2/count, theta=a+.18*sin(h*1.2+age)*basal+.16*sin(u*5.9);
      let buttress=0, knee=0, cleft=0;
      for(const [k,foot] of feet.entries()){
        const dx=2*sin((a-foot.angle-.18*sin(u*8+age+k))*.5)/foot.w;
        const shape=swell(dx);
        buttress+=shape*foot.d;
        cleft+=swell((Math.abs(dx)-1.25)*2.65);
        if(k===0)knee=shape;
      }
      const flute=cos(4*a+twist)+.59*sin(7*a+.83*twist);
      const over=(h-2.53-.38*sin(grain))/.81;
      const off=2*sin((theta-scarAngle+.27*over-.14*over*over)*.5);
      const scar=Math.hypot(off/(age===3?.22:.44),over);
      const rolled=swell((scar-1.07)/.24),core=1-smoothstep(scar,.48,.98);
      // Narrow, lifted lips on the long sides of a buttress. The tip
      // tapers out in wet earth rather than ending in a vertical wall.
      const seam=swell((flute+.89+.25*sin(h*2.3+age))/.25);
      const crest=smoothstep(flute,.38,1.51)*smoothstep(h,.01,.55);
      const radius=shaft*(1+.12*flute+.08*cos(2*a+age)+.22*rolled-.30*core-.071*seam)
        +basal*(.085+.16*exp(-1.6*Math.max(h,0)))
        +buttress*(.82*exp(-3.10*Math.max(h+.03,0))+.21*basal);
      outward.copy(right).multiplyScalar(cos(theta)).addScaledVector(back,sin(theta));
      p.copy(centre).addScaledVector(outward,radius);
      if(h<2.38){
        const lifted=h-.15*cleft*swell(h/.17)+.185*knee*swell((h-.35)/.24)+.035*buttress*basal;
        p.y=lerp(ground(p.x,p.z)+lifted,p.y,smoothstep(h,.40,2.38));
      }
      if(j===2)toe.push(p.x,p.z);
      if(age===2 || age===5){
        const k=[6,8,9].indexOf(j);
        if(k>=0){
          const facing=scarAngle+[.03,.46,.32][k];
          if(Math.abs(2*sin((a-facing)/2))<PI/count)
            ledges.push({p:p.clone(),a:theta,length:[.164,.29,.146][k]});
        }
      }
      xyz.push(p.x,p.y,p.z);
      // The umber stroke widens in the trough between two rolls of bark.
      // Leave the long quiet plane on either side of the old cut intact.
      col.copy(bark).lerp(sap,.15+.42*smoothstep(flute,-.17,1.1)+.23*rolled);
      col.lerp(umber,smoothstep(-flute,.25,1.32)*.62);
      col.lerp(umber,core*.94);
      col.lerp(sap,.86*rolled*(.64+.31*sin(5*off)));
      const lip=swell((scar-1.24)/.12)*smoothstep(off,-.29,.16);
      col.lerp(newWood,lip*.69);
      const cut=smoothstep(cos(4*a+twist-.73)+.21*cos(h*3.4),.83,1.06);
      col.lerp(newWood,cut*.24*swell((h-2.4)/1.93));
      col.multiplyScalar((1-.51*core)*(1-.45*seam*(.52+.38*cos(h*1.36+grain)))*(1+.25*crest));
      col.lerp(moss,.77*basal*smoothstep(buttress,.28,1.14)*(.72+.26*cos(2*a-grain)));
      col.multiplyScalar((1-.41*basal*cleft)*(.52+.48*smoothstep(h,-.08,.48))*(1+.14*rolled));
      col.toArray(pigment,pigment.length);
      if(j){
        const b=j*count+i,next=j*count+(i+1)%count;
        index.push(b-count,b,next-count,next-count,b,next);
      }
    }
  }
  // Round the pale growing edge back into its shadowed underside.
  for(const {p,a,length:r} of ledges){
    const base=xyz.length/3, sides=15;
    for(const [row,[reach,height,spread,tint]] of [
      [-.34,.01,.68,.10],[.26,.21,.94,.48],[.93,.08,1.11,.61],
      [1,.01,1.13,.94],[.89,-.15,1.04,.51],[-.35,-.49,.70,.12]
    ].entries()){
      for(let i=0;i<sides;i++){
        const q=i/(sides-1)*PI-PI/2;
        const u=r*(reach*cos(q)-.16+.11*sin(4*q)*cos(q)),v=r*spread*sin(q);
        xyz.push(p.x+u*cos(a)-v*sin(a),p.y+r*(height+.14*sin(q)-.15*sin(2*q)),p.z+u*sin(a)+v*cos(a));
        col.copy(umber).lerp(newWood,tint*.68).toArray(pigment,pigment.length);
        if(row&&i){
          const b=base+row*sides+i;
          index.push(b-1-sides,b-sides,b-1,b-1,b-sides,b);
        }
      }
    }
  }
  const top=(rings.length-1)*count;
  for(let i=1;i<count-1;i++)index.push(top,top+i+1,top+i);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(pigment,3));
  g.setIndex(index);g.computeVertexNormals();
  return {g,toe};
}

export interface FilledFootprint { outline:number[]; opacity:number }

export function roundFootprint(x:number,z:number,radius:number,opacity=.55):FilledFootprint {
  const outline:number[]=[];
  for(let i=0;i<16;i++){
    const a=PI*i/8;
    outline.push(x+radius*cos(a),z+radius*sin(a));
  }
  return {outline,opacity};
}

/** The pooled shadow is darkest where a heel rolls back under itself and
 * thin at the toes. A roof or pot also shades the soil inside its outline.
 * Both are drawn in one pass and respect holes in the earth. */
export function rootShadow(prints:number[][],ground:Ground,filled:FilledFootprint[]=[]) {
  const points:number[]=[],ink:number[]=[],faces:number[]=[];
  const trace=(toe:number[],fill?:number)=>{
    const n=toe.length/2;
    let x=0,z=0;
    for(let i=0;i<n;i++){x+=toe[i*2]/n;z+=toe[i*2+1]/n;}
    if(fill!==undefined){
      points.push(x,ground(x,z)+.015,z);
      ink.push(fill);
    }
    const start=points.length/3;
    const rings=fill===undefined?[.57,.95,1.09,1.23,1.48]:[.31,.6,.82,1,1.18,1.36];
    const shade=fill===undefined?[.74,.63,.35,.14,0]:[fill,fill*.94,fill*.76,fill*.47,fill*.14,0];
    for(const [step,k] of rings.entries()){
      for(let i=0;i<n;i++){
        const u=x+(toe[2*i]-x)*k,v=z+(toe[2*i+1]-z)*k;
        points.push(u,ground(u,v)+.015,v);
        ink.push(shade[step]);
        const p=start+n*step+i,q=start+n*step+(i+1)%n;
        if(step>0)faces.push(p-n,q-n,p,q-n,q,p);
        else if(fill!==undefined)faces.push(start-1,q,p);
      }
    }
  };
  for(const toe of prints)trace(toe);
  for(const {outline,opacity} of filled)trace(outline,opacity);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('wash',new THREE.Float32BufferAttribute(ink,1));g.setIndex(faces);
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-2,
    uniforms:{uFracture:fracture},
    vertexShader:`attribute float wash;varying float vWash;varying vec2 soil;
      void main(){vWash=wash;soil=(modelMatrix*vec4(position,1.)).xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float vWash;varying vec2 soil;
      ${fractureMask}
      void main(){if(insideFracture(soil))discard;gl_FragColor=vec4(0.,0.,0.,vWash);}`
  });
  const mesh=new THREE.Mesh(g,mat);mesh.name='Mulberry earth';return mesh;
}
