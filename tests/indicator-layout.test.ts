import { expect, it } from 'vitest';
import { placeEnemyNames } from '../src/ui/EnemyIndicators';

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
