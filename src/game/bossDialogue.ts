import type { CreatureKind } from '../world/EncounterState.ts';
import { bump, smooth, type Anim } from '../world/rig/Rig.ts';

export interface BossLine {
  seconds: number;
  text: string;
  turn?: boolean;
}

export const BOSS_DIALOGUE: Partial<Record<CreatureKind, readonly BossLine[]>> = {
  gorrik: [
    { seconds: 5.5, text: 'On market days I sent the little ones for crusts. They came back licking flour from the empty sacks.' },
    { seconds: 5, text: 'We stole the lanterns next. Ever tried boiling one? The water tastes of tin.' },
    { seconds: 5.5, text: 'Put down what you’re carrying. I promised them I wasn’t coming back empty again.', turn: true },
  ],
  matron: [
    { seconds: 5.7, text: 'Mind the pot. The little ones can smell supper and they’ll come down on top of you.' },
    { seconds: 5.4, text: 'The last man swore the lights were his. Still had bits of my silk stuck to his knife. Fed us for a week, he did.' },
    { seconds: 5.5, text: 'Open your hands. Ah. More stolen lights. Children, bring your bowls.', turn: true },
  ],
  fenwyrm: [
    { seconds: 5.6, text: 'I used to sleep with my head upstream. In spring the river brought salt all the way to my tongue.' },
    { seconds: 5.2, text: 'Now I can bring you to every bend in it without a scale getting wet. What good is that to me?' },
    { seconds: 5, text: 'Hold still. There’s a current in your wrists. I know that pull. Give it back.', turn: true },
  ],
  grael: [
    { seconds: 6, text: 'The first grew crooked. I used to put a stone beneath the lowest branch so it wouldn’t tire of holding itself up.' },
    { seconds: 5.3, text: 'When that one fell, I put my hand in the hole its roots left. The earth was still warm.' },
    { seconds: 5.5, text: 'There’s that same warmth in your fingers. Open them. I have one bare hillside left to sow.', turn: true },
  ],
  stag: [
    { seconds: 5.4, text: 'There was a place beyond the ridge where the snow came up to my knees. I could hear the herd breathing through it.' },
    { seconds: 5.1, text: 'I’ve worn a track around these trees trying to get back there. My own prints are the only ones in it.' },
    { seconds: 5.1, text: 'I know the heat in your hands. I felt it once through my ribs. Take another step and I’ll run you down.', turn: true },
  ],
  widow: [
    { seconds: 6.2, text: 'Walk where I walk. Last night the rain got under the silk. I wove until my legs buckled, and still the smallest went cold.' },
    { seconds: 6.1, text: 'Put your ear to this one. Hear it tapping? There were six shells that answered me yesterday. Now I can hold both in one arm.' },
    { seconds: 4.8, text: 'Your hands. You had that warmth all along. I let you this close because I thought you understood.', turn: true },
    { seconds: 3.8, text: 'You let them die. I’ll kill you for that.', turn: true },
  ],
  herald: [
    { seconds: 5.6, text: 'There’s a nick in this bell for every year I thought someone might answer. I stopped making them when the metal split.' },
    { seconds: 5.5, text: 'At the bend I can almost see the road home. Then I pass the birch with my name cut in it. Again.' },
    { seconds: 5.8, text: 'You’re warm, and your shadow points out of the wood. Give me what’s in your hands. I want to see a road I haven’t walked.', turn: true },
  ],
  king: [
    { seconds: 5.6, text: 'My first night here I slept under a root. In the morning someone had left a flower by my boots so I could find the path.' },
    { seconds: 5.6, text: 'I meant to do the same for them. I remember asking everyone to wait. I don’t remember when they stopped answering.' },
    { seconds: 5.6, text: 'Why are you closing your hands? Come closer. I only want enough to get warm. I’ll stop when I’m warm.', turn: true },
  ],
};

export function actBossDialogue(kind: CreatureKind, index: number, time: number, a: Anim): void {
  const remembering = index === 0 ? bump(0, 1, time) : 0;
  const considering = index === 1 ? bump(0, 1, time) : 0;
  const resolve = index > 2 ? 1 : index === 2 ? smooth(0, 0.42, time) : 0;
  const r = a.rig;
  if (kind === 'widow') {
    // Listen for the shell. The nearer arm holds the sheltering curve
    // for a beat after her eyes find the warmth in the player's hand.
    const shelter = index === 0 ? smooth(.52,.99,time) : index === 1 ? 1 : index === 2 ? 1-smooth(.1,.51,time) : 0;
    const listen = index === 1 ? smooth(.19,.4,time)*(1-smooth(.67,.85,time)) : 0;
    const recoil = index === 2 ? bump(0,.37,time) : 0;
    r.rot('head', .17*remembering+.22*listen-.23*resolve, .2*listen, -.22*listen-.12*resolve)
      .rot('neck',.15*listen-.2*recoil)
      .rot('chest',.12*listen-.16*recoil,.12*shelter,-.08*listen)
      .rot('shoulderR',-.5*shelter-.98*resolve,0,-.9*shelter-.46*resolve)
      .rot('elbowR',-.42*shelter-.19*recoil).rot('wristR',.52*listen,.28*shelter,.23*shelter)
      .rot('shoulderL',-.56*recoil,0,.42*resolve).rotPair('fang',-.24*resolve)
      .pos('hips',0,-.17*considering+.2*resolve,0);
    for(let i=0;i<3;i++)r.rot('claw'+i+'R',.22*listen-(.52-.08*i)*resolve);
  } else if (kind === 'grael') {
    const release = index < 1 ? 0 : index === 1 ? smooth(.47,.90,time) : 1;
    const lean = 1 - release;
    const offer = index === 2 ? smooth(.12,.59,time) : 0;
    r.pos('hips', .22*lean, -.40*lean, .10*lean)
      .rot('spine', .18*lean, .12*lean-.13*offer, -.09*lean)
      .rot('chest', .09*lean-.08*offer, .12*lean, -.07*lean)
      .rot('neck', .12*lean-.06*offer, .20*lean)
      .rot('head', .11*lean-.09*resolve, .20*lean, -.09*remembering)
      .rot('thighL', -.20*lean).rot('kneeL', .32*lean)
      .rot('shoulderR', -.21*considering-1.10*offer, -.21*offer, -.15*offer)
      .rot('elbowR', -.28*considering-.61*offer)
      .rot('wristR', -.48*offer, -.77*offer)
      .rot('wristL', -.70*lean, 0, -.12*lean);
    for (let i=0;i<4;i++) {
      const unfurl = index===2 ? smooth(.36+.06*i,.65+.06*i,time) : 0;
      r.rot('digit'+i+'R', .19*offer-.30*unfurl,0,(i-1.5)*.055*unfurl)
        .rot('digit'+i+'TipR', .26*offer-.41*unfurl)
        .rot('digit'+i+'L', -.21*lean+.14*considering);
    }
  } else if (kind === 'herald') {
    r.rot('head', 0.19 * remembering - 0.22 * considering).rot('shoulderR', -0.37 * remembering);
    r.rot('shoulderL', -0.91 * resolve).rot('elbowL', -0.37 * resolve);
  } else if (kind === 'king') {
    r.rot('head', 0.19 * remembering, -0.17 * considering).rot('chest', 0.21 * resolve);
    r.rot('shoulderR', -1.1 * resolve).rot('elbowR', -0.58 * resolve);
  } else {
    r.rot('head', 0.18 * remembering - 0.22 * resolve, -0.21 * considering, 0.13 * considering);
    r.rot('neck', 0.15 * remembering - 0.12 * resolve).rot('jaw', (remembering + considering) * (0.08 + 0.065 * Math.sin(a.age * 7)) + 0.18 * resolve);
  }
}
