import type { Anim } from '../rig/Rig.ts';

// The upper surface of the alder at the fork is 6.66 m above its planting mark.
// The cushion of folded cloth puts the seated hip joint .36 model metres above bark.
export const heraldSeatHeight = (scale:number) => 6.66 - (1.60 - .36) * scale;

export function sitOnAlder(a:Anim, weight:number, sigh=0):void {
  const r=a.rig;
  const float=.15+Math.sin(a.t*.9+a.seed*4)*.06*a.life;
  r.pos('hips',0,-(.40+float)*weight,.035*weight)
    .rot('hips',-.16*weight,0,.095*weight)
    .rot('lap',-1.42*weight,.06*weight,-.07*weight).scl('lap',.035*weight,0,-.13*weight)
    .rot('tail1',1.28*weight,0,.12*weight).rot('tail2',.18*weight)
    .rot('spine',(.32+.12*sigh)*weight,-.18*weight,-.10*weight)
    .rot('chest',.17*sigh*weight,.26*weight,.13*weight)
    .rot('neck',-.32*weight).rot('head',(-.21-.15*sigh)*weight)
    .rot('shoulderL',.19*weight,0,-.31*weight).rot('elbowL',-.44*weight).rot('wristL',.67*weight)
    .rot('shoulderR',-.38*weight,0,.21*weight).rot('elbowR',-.70*weight)
    .rot('wristR',.86*weight).rot('handR',.39*weight).rot('staff',.29*weight,0,-.22*weight);
}
