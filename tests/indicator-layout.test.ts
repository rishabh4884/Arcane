import { expect, it } from 'vitest';
import { placeEnemyNames } from '../src/ui/EnemyIndicators';

it('moves both names beside a skull at the top edge, then uses the opening between the antlers', () => {
  const bars: Parameters<typeof placeEnemyNames>[0] = [
    {x:902,y:62,halfBody:26,depth:10.3,faceX:900,faceY:163},
    {x:876,y:0,halfBody:44,depth:6.2,faceX:876,faceY:43},
  ];
  placeEnemyNames(bars,1100,620,false);
  const [near,far]=bars;
  expect(near.placedX!).toBeLessThan(800);
  expect(far.placedX!).toBeGreaterThan(952);
  near.faceY=108;
  placeEnemyNames(bars,1100,620,false);
  expect(near.placedX).toBe(876);
  expect(near.placedY!).toBeLessThan(84);
});

it('keeps the nearer goblin’s name above the second face when they cross', () => {
  const bars: Parameters<typeof placeEnemyNames>[0] = [
    {x:618,y:327,halfBody:93,depth:2.2,faceX:609,faceY:390},
    {x:600,y:281,halfBody:45,depth:4.8,faceX:603,faceY:306},
  ];
  placeEnemyNames(bars,1100,620,false);
  expect(bars[0].placedY!).toBeLessThan(282);
  expect(bars[1].placedY!).toBeLessThanOrEqual(bars[0].placedY!-24);
});

it.each([[1100,620],[390,844],[844,390]])('keeps a crowded wave clear of the nearest face at %i by %i', (width,height) => {
  const bars: Parameters<typeof placeEnemyNames>[0] = Array.from({length:11},(_,i)=>({
    x:width/2+i%2*8, y:i===0?42:165+i*3, halfBody:i===0?58:12, depth:i===0?3.4:14,
  }));
  const nearest=bars[0];
  for(const boss of [false,true]){
    placeEnemyNames(bars,width,height,boss);
    for(const [i,a] of bars.entries()){
      const x=a.placedX!,y=a.placedY!;
      expect(x).toBeGreaterThanOrEqual(42);
      expect(x).toBeLessThanOrEqual(width-42);
      expect(y).toBeLessThanOrEqual(height-80);
      if(Math.abs(x-width/2)<100) expect(y).toBeGreaterThanOrEqual(boss?128:83);
      for (const b of bars.slice(i+1)){
        expect(Math.abs(x-b.placedX!)>=(width<=700?88:104) || Math.abs(y-b.placedY!)>=24).toBe(true);
      }
    }
    expect(Math.abs(nearest.placedX!-nearest.x)).toBeGreaterThan(nearest.halfBody+40);
  }
});
