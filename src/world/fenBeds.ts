/**
 * The two wet shelves beside the Mirefen. Each course is drawn downhill.
 * The reed brook runs west between the mulberry rise and the big stone.
 * On the other side of the ridge an old mill leat silts up behind the
 * chapel. Neither course depends on checkpoint, camera or direction of travel.
 */
export const fenBeds = [
  {
    name: 'Reed brook', length: 12,
    place: (s:number, bank:number) => ({
      x: 32 - s, z: -25.7 - .52*s + .66*Math.sin(s*.78) + 1.96*Math.exp(-((s-5.51)**2)/4.22) + bank,
      y: .63 - .076*s,
    }),
    width: (s:number) => 1.78 + .32*Math.sin(1.63*s) - .15*Math.cos(.83*s),
  },
  {
    name: 'Vesper backwater', length: 8,
    place: (s:number, bank:number) => ({
      x: 34.6 - .50*s + .68*Math.sin(s*1.24) + bank, z: 12 + s,
      y: 2.26 - .021*s,
    }),
    width: (s:number) => 1.76 - .44*Math.sin(s*1.15) + .11*Math.cos(s*1.78),
  },
];

/** Work in the same integer grid as the terrain triangles. A deep gouge,
 * a rolled silt shelf, then a long fall into untouched ground. Leave the
 * existing walking shoulder, chapel footings and end dams intact. */
export function cutFenBeds(stamp:(x:number,z:number,offset:number)=>void) {
  for(const bed of fenBeds) {
    for(let s=1;s<bed.length;s++) {
      const strength=Math.min(1,s/1.65,(bed.length-s)/1.6);
      const width=bed.width(s);
      for(let bank=-4;bank<=4;bank++) {
        const p=bed.place(s,bank);
        const x=Math.round(p.x),z=Math.round(p.z);
        const r=Math.abs(bank+z-p.z+x-p.x)/width;
        const gouge=Math.max(0,1-r*r);
        const shelf=Math.max(0,1-((r-1.14)/.75)**2);
        if(gouge+shelf>0)stamp(x,z,strength*(.092*shelf*shelf-.29*gouge*gouge));
      }
    }
  }
}
