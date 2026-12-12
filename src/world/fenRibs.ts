import * as THREE from 'three';

type Soil = (x:number,z:number) => number;
type Section = [x:number, y:number, z:number, width:number, depth:number];
const V = THREE.Vector3;
const { smoothstep } = THREE.MathUtils;
const stain = new THREE.Color('#3a3834'), bone = new THREE.Color('#95806f');
const ivory = new THREE.Color('#b7ad97'), under = new THREE.Color('#655858');
const silt = new THREE.Color('#282527'), moss = new THREE.Color('#353a30');
const reed = new THREE.Color('#586551'), blue = new THREE.Color('#91bcb9');

/** An old river wyrm, rolled onto its flank in a bend of the receding fen.
 * Its sternum has washed away. The surviving cage curves back over the
 * vertebrae, and the lower ribs lie almost entirely beneath the mud. */
export function fenRibs(ground: Soil) {
  const points:number[] = [], tints:number[] = [], indices:number[] = [];
  const feet:{x:number,z:number,radius:number,height:number}[] = [];

  // Closed strokes with a broad face, cool return and a narrow bevel.
  // The two axes follow the curve so the ridge rolls with the shaft.
  function sweep(rows:Section[], pole:THREE.Vector3, kind:'rib'|'joint'|'reed'|'bloom', snapped=false) {
    const isBone = kind==='rib'||kind==='joint';
    const sides = isBone ? 10 : 5;
    const start = points.length/3;
    const nodes = rows.map(([x,y,z])=>new V(x,y,z));
    const centerline = new THREE.CatmullRomCurve3(nodes);
    const steps = (rows.length-1)*(kind==='rib'?4:1);
    const normal = pole.clone();
    for(let i=0;i<=steps;i++){
      const t = i/steps, p = centerline.getPoint(t), axis = centerline.getTangent(t);
      const cross = new V().crossVectors(axis,normal).normalize();
      normal.crossVectors(cross,axis);
      const v=t*(rows.length-1), k=Math.min(Math.floor(v),rows.length-2);
      const width=THREE.MathUtils.lerp(rows[k][3],rows[k+1][3],v-k);
      const depth=THREE.MathUtils.lerp(rows[k][4],rows[k+1][4],v-k);
      const bed = ground(p.x,p.z);
      for(let j=0;j<sides;j++){
        const angle = 2*Math.PI*j/sides + .19*t;
        const a = Math.cos(angle), b = Math.sin(angle);
        const pos = p.clone().addScaledVector(normal,width*a).addScaledVector(cross,depth*b*(1+.17*a));
        // Leave a flake of the outer shell on the broken side.
        if(snapped && i===steps) pos.addScaledVector(axis,.13*Math.cos(2*angle)+.07*b);
        const tint=stain.clone();
        if(isBone){
          const dry=pos.y-bed+.13*Math.sin(p.z*3.3+a*2.3);
          const light=under.clone().lerp(bone,smoothstep(a,-.85,.38))
            .lerp(ivory,smoothstep(b,.61,.94)*.84);
          tint.lerp(light,smoothstep(dry,-.12,kind==='rib'?1.49:1.36));
          if(snapped && i===steps) tint.lerp(ivory,.53);
        }else{
          tint.copy(moss).lerp(kind==='reed'?reed:blue,t).multiplyScalar(.75+.22*a);
        }
        points.push(pos.x,pos.y,pos.z);
        tints.push(tint.r,tint.g,tint.b);
        const l=start+i*sides+j,r=start+i*sides+(j+1)%sides;
        if(i>0)indices.push(l-sides,r-sides,l,r-sides,r,l);
        if(j>0 && j<sides-1){
          if(i===0)indices.push(start,r,l);
          if(i===steps)indices.push(start+i*sides,l,r);
        }
      }
    }
  }

  // Irregular sediment caught in the lee of each bend. Sink the entire
  // perimeter beneath the sampled bank, including on the trail's side slope.
  function bar(x:number,z:number,w:number,d:number,h:number){
    const start = points.length/3, n=16;
    points.push(x,ground(x,z)+h,z);
    tints.push(silt.r,silt.g,silt.b);
    for(let i=1;i<=4;i++)for(let j=0;j<n;j++){
      const a=-2*Math.PI*j/n, t=i/4;
      const radius=t*(.92+.13*Math.sin(3*a+z)+.07*Math.cos(5*a+x));
      const px=x+w*radius*Math.cos(a),pz=z+d*radius*Math.sin(a);
      const y=ground(px,pz)+h*(1-t*t)-.09*t;
      points.push(px,y,pz);
      const c=silt.clone().lerp(moss,(.68+.29*Math.cos(a*2+x))*Math.sin(Math.PI*t));
      tints.push(c.r,c.g,c.b);
      const base=start+1+(i-1)*n;
      const l=base+j,r=base+(j+1)%n;
      if(i===1)indices.push(start,l,r);
      else indices.push(l-n,l,r,l-n,r,r-n);
    }
  }

  function sedge(x:number,z:number,size:number){
    const y=ground(x,z)-.08;
    for(let j=0;j<8;j++){
      const a=j*2.4+z, dx=size*Math.cos(a),dz=size*Math.sin(a);
      const h=size*(.55+.27*Math.sin(a*1.35));
      const paleTip=j===7;
      sweep([[x,y,z,.038,.035],[x+dx*.23,y+h*.64,z+dz*.23,.11,.039],
        [x+dx*.52,y+h,z+dz*.52,.078,.024],[x+dx*.72,y+h*.84,z+dz*.72,.005,.006]],
        new V(-dz,0,dx),paleTip?'bloom':'reed');
    }
    // Blue water irises follow the shadow of the tallest ribs.
    if(size<.96)return;
    const tip=y+size*1.08;
    sweep([[x,y,z,.035,.035],[x-.18,y+.69,z,.03,.03],[x-.1,tip,z,.027,.027]],forward,'reed');
    for(let i=0;i<4;i++){
      const a=i*Math.PI*.5+z, dx=Math.cos(a), dz=Math.sin(a);
      sweep([[x-.1,tip-.06,z,.041,.03],[x-.1+.11*dx,tip+.15,z+.11*dz,.127,.048],
        [x-.1+.28*dx,tip+.21+.13*dx,z+.28*dz,.065,.024],
        [x-.1+.32*dx,tip+.18+.12*dx,z+.32*dz,.012,.006]],new V(-dz,0,dx),'bloom');
    }
  }

  const lateral=new V(1,0,0), forward=new V(0,0,1);
  // Gathering mass through the chest, then a gap where two ribs broke.
  const stations = [
    // depth, spine, spread, standing height, opposite height, backsweep
    [-29.8,-1.12,1.73,.63,.28,-.8],[-28.43,-.66,2.28,1.56,.35,-1.08],
    [-26.8,-.21,2.89,2.41,.6,-1.02],[-24.92,.22,3.33,3.17,1.27,-.82],
    [-22.84,.48,3.56,3.65,1.83,-.38],[-20.54,.29,3.69,3.48,1.67,.09],
    [-18.2,-.23,3.51,2.89,.51,.52],[-16.06,-.89,3.05,1.15,.31,.65],
    [-14.17,-1.22,2.58,1.95,.86,1.07],[-12.54,-1.25,1.87,.8,.21,1.26],
  ];
  for(const [i,[z,x,r,h,low,splay]] of stations.entries()){
    const y=ground(x,z)+.11+.21*Math.cos(i*1.23), size=r/3.6, span=.54+.54*size;
    const tilt = i<5?.16:-.23;
    // Collared vertebral bodies and a flattened neural spine, tipped in
    // the same direction as the collapsed cage. The ends sink into silt.
    sweep([[-1,.37],[-.83,.68],[-.33,.49],[.3,.46],[.81,.71],[1,.42]].map(
      ([k,w]):Section=>[x+k*tilt,y-.1*k*k,z+k*span,w*size,w*size*.9]),lateral,'joint');
    sweep([[x,y,z,.44*size,.55*size],[x-.13,y+.48*size,z,.35*size,.39*size],
      [x-.34*size,y+.82*size,z+.23,.12*size,.31*size],
      [x-.51*size,y+.92*size,z+.43,.055,.13]],lateral,'joint');
    if(i%2===0)bar(x,z,1.55,2.57,.38);
    for(const side of [-1,1]){
      const lift=side===1?h:low;
      const ex=x+side*r, ez=z+.38*splay;
      const base=ground(ex,ez), reach=side*Math.max(0,lift-1.16);
      const snapped=lift<1.42;
      const b=.21+.16*size;
      const path:Section[]=[
        [x+side*.26,y+.07,z,b*1.1,b*.89],
        [x+side*r*.29,y+.14,z+.08*splay,b,b*.77],
        [x+side*r*.59,ground(x+side*r*.59,z)+.08+.17*Math.cos(i*1.35),z+.19*splay,b*.78,b*.64],
        [ex-side*.45,base+.17,ez,b*.79,b*.66],
        [ex,base+lift*.38,ez+.17*splay,b*.9,b*.63],
        [ex-.22*reach,base+lift*.74,ez+.44*splay,b*.74,b*.51],
      ];
      if(snapped)path.push([ex-side*.13,base+lift,z+splay,b*.63,b*.44]);
      else path.push([ex-.62*reach,base+lift*.941,z+splay,b*.52,b*.39],
        [ex-reach,base+lift,z+1.47*splay,.055,.046]);
      sweep(path,forward,'rib',snapped);
      bar(ex-side*.47,ez,1.33,1.58,.22+.08*Math.cos(z));
      if((i+side)%3===0 || lift<.5)sedge(ex-side*.73,ez+.31,.54+.32*size);
      if((side===1 && i===4)||(side===-1 && i===6)){
        sedge(ex+side*.39,ez+1.14,1.22);
        sedge(ex+side*.72,ez+.84,.96);
      }
      if(lift>1.4)feet.push({x:ex,z:ez,radius:.57,height:lift});
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
  material.userData.paintedRim=.06;
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Coils of the Fen • river bed';
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  return {mesh,feet};
}
