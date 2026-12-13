import type { SpellEffect } from '../config/spells.ts';
import type { GameEvent } from '../world/events.ts';
import type { HandSide } from '../tracking/types.ts';
import { loadJSON, saveJSON } from '../storage.ts';
import { timberBreak } from './timber.ts';

const STORAGE_KEY = 'arcane.audio.v1';

interface ToneOptions {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  attack?: number;
  decay: number;
  gain: number;
  when?: number;
  pan?: number;
  detune?: number;
  filter?: { type: BiquadFilterType; freq: number; q?: number };
  reverb?: number;
  vibrato?: { rate: number; depth: number };
}

interface NoiseOptions {
  decay: number;
  gain: number;
  attack?: number;
  when?: number;
  pan?: number;
  brown?: boolean;
  filter: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  reverb?: number;
  tremolo?: { rate: number; depth: number };
}

/**
 * Every sound in Arcane is synthesised here with WebAudio: no downloads, works offline. A forest
 * ambience bed, spell sounds, creature voices and charge feedback, mixed through a compressor
 * and a generated reverb. Silent and inert until the first user gesture unlocks audio.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ambience!: GainNode;
  private groundDuck!: GainNode;
  private timber!: AudioBuffer;
  private hushedUntil = 0;
  private reverbSend!: GainNode;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private volumeValue: number;
  private mutedValue: boolean;
  private charges: Partial<Record<HandSide, { osc: OscillatorNode; gain: GainNode; shimmer: OscillatorNode; full: boolean }>> = {};
  private bow: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; ready: boolean; progress: number; time: number } | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private scheduler = 0;
  private nextCricket = 0;
  private nextOwl = 0;
  private nextWhisper = 0;
  private listeners = new Set<() => void>();

  constructor() {
    const saved = loadJSON<{ volume?: number; muted?: boolean }>(STORAGE_KEY);
    this.volumeValue = typeof saved?.volume === 'number' ? Math.max(0, Math.min(1, saved.volume)) : 0.7;
    this.mutedValue = saved?.muted === true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend();
        else void this.ctx.resume();
      });
    }
  }

  get volume(): number { return this.volumeValue; }
  get muted(): boolean { return this.mutedValue; }
  get unlocked(): boolean { return this.ctx !== null; }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setVolume(volume: number): void {
    this.volumeValue = Math.max(0, Math.min(1, volume));
    this.applyLevel();
  }

  setMuted(muted: boolean): void {
    this.mutedValue = muted;
    this.applyLevel();
  }

  toggleMuted(): void { this.setMuted(!this.mutedValue); }

  /** Must run inside a user gesture (browsers keep audio locked until then). */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const Ctor = typeof window !== 'undefined'
      ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const ctx = this.ctx;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.22;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(compressor).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);
    this.ambience = ctx.createGain();
    this.ambience.gain.value = 0;
    this.groundDuck = ctx.createGain();
    this.ambience.connect(this.groundDuck).connect(this.master);
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(2.8);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.55;
    this.reverbSend.connect(reverb).connect(this.master);
    this.white = this.noiseBuffer(false);
    this.brown = this.noiseBuffer(true);
    this.timber = timberBreak(ctx);
    this.applyLevel();
    this.startAmbience();
    void ctx.resume();
  }

  /** React to a world event. */
  handle(event: GameEvent): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    switch (event.type) {
      case 'cast': this.spellCast(event.effect, event.pan, event.detail); break;
      case 'spell-impact': this.spellImpact(event.effect, event.pan, event.power); break;
      case 'ember-pulse':
        this.noise({ filter: 'bandpass', freq: event.last ? 2300 : 1500, freqEnd: event.last ? 390 : 910, q: 1.2, decay: event.last ? 0.28 : 0.065, gain: event.last ? 0.15 : 0.10, pan: event.pan });
        break;
      case 'snare-release':
        this.noise({ filter: 'bandpass', freq: 860, freqEnd: 320, q: 2.2, decay: 0.095, gain: 0.17, pan: event.pan });
        break;
      case 'wisp-touch': {
        const note = [659.25, 783.99, 987.77, 1174.66][event.voice] ?? 783.99;
        this.tone({ type: 'triangle', freq: note * 1.09, freqEnd: note, decay: 0.16, gain: 0.12, pan: event.pan, reverb: 0.38 });
        this.noise({ filter: 'bandpass', freq: 2400, freqEnd: 950, q: 1.8, decay: 0.048, gain: 0.10, pan: event.pan });
        break;
      }
      case 'blackthorn': {
        const { beat, pan, distance } = event;
        const gain = 1 / (1 + distance * 0.065);
        if (beat === 'heave') {
          const now = this.ctx.currentTime, bed = this.groundDuck.gain;
          bed.cancelScheduledValues(now); bed.setTargetAtTime(0.33, now, 0.009); bed.setTargetAtTime(1, now + 0.14, 0.13);
          this.wood(0.92, 0.86, pan, 0.16);
          this.tone({ type: 'triangle', freq: 158, freqEnd: 47, attack: 0.003, decay: 0.38, gain: 0.56, pan });
          this.noise({ filter: 'lowpass', freq: 1480, freqEnd: 220, brown: true, attack: 0.016, decay: 0.34, gain: 0.46, pan });
        } else if (beat === 'travel') {
          const pitch = 740 * (0.6 + 0.4 * gain);
          this.wood(0.48 * gain, 0.66 + gain * 0.25, pan, 0.29);
          this.noise({ filter: 'bandpass', freq: pitch, freqEnd: pitch * 0.42, q: 2.4, attack: 0.024, decay: 0.36, gain: 0.39 * gain, tremolo: { rate: 25, depth: 0.48 }, pan, reverb: 0.26 });
          this.tone({ type: 'triangle', freq: 92, freqEnd: 51, attack: 0.03, decay: 0.24, gain: 0.18 * gain, pan });
        } else {
          this.wood(0.74 * gain, 1.72, pan, 0.12);
          this.noise({ filter: 'bandpass', freq: 2380, freqEnd: 690, q: 1.25, attack: 0.001, decay: 0.068, gain: 0.44 * gain, pan });
          this.tone({ type: 'triangle', freq: 260, freqEnd: 115, decay: 0.105, gain: 0.21 * gain, pan });
          this.noise({ filter: 'highpass', freq: 1440, decay: 0.045, when: 0.023, gain: 0.16 * gain, pan });
        }
        break;
      }
      case 'furrow':
        this.noise(event.beat === 'ignite'
          ? { filter: 'bandpass', freq: 780, freqEnd: 2900, q: 1.1, attack: 0.03, decay: 0.46, gain: 0.33, tremolo: { rate: 23, depth: 0.68 }, pan: event.pan }
          : { filter: 'highpass', freq: 3600, freqEnd: 1100, attack: 0.018, decay: 0.38, gain: 0.18, pan: event.pan });
        break;
      case 'snare-cinch':
        this.noise({ filter: 'bandpass', freq: event.large ? 390 : 690, freqEnd: 170, q: 3.1, attack: 0.035, decay: 0.20, gain: 0.19, pan: event.pan });
        this.noise({ filter: 'highpass', freq: 1750, decay: 0.055, when: 0.075, gain: 0.085, pan: event.pan });
        break;
      case 'frost-thaw': this.noise({ filter: 'highpass', freq: 2200, decay: 0.3, gain: 0.18, pan: event.pan }); break;
      case 'ice-contact': {
        const shatter = event.beat === 'shatter';
        this.tone({ type: 'triangle', freq: shatter ? 165 : 124, freqEnd: 47, decay: shatter ? 0.32 : 0.18, gain: event.arrested || shatter ? 0.39 : 0.26, pan: event.pan });
        this.noise({ filter: 'bandpass', freq: shatter ? 3100 : 1500, freqEnd: 620, q: 0.8, decay: shatter ? 0.22 : 0.075, gain: shatter ? 0.42 : 0.22, pan: event.pan });
        if (shatter) for (const [i, f] of [890, 1440, 2060].entries()) this.tone({ type: 'sine', freq: f, freqEnd: f * 0.78, when: 0.025 + i * 0.038, decay: 0.15, gain: 0.055, pan: event.pan });
        break;
      }
      case 'ward-impact': {
        const weight = Math.min(1, event.absorbed / 24);
        this.noise({ filter: 'lowpass', brown: true, freq: 1450, freqEnd: 140, decay: 0.105, gain: 0.34 + 0.17 * weight, pan: event.pan });
        this.tone({ type: 'triangle', freq: 180, freqEnd: 57, decay: 0.3, gain: 0.24 + 0.12 * weight, pan: event.pan });
        this.tone({ type: 'sine', freq: event.remaining > 0 ? 348 : 690, freqEnd: event.remaining > 0 ? 331 : 149, when: 0.019, decay: 0.48, gain: 0.10, reverb: 0.45, pan: event.pan });
        break;
      }
      case 'projectile-return': this.tone({ type: 'sine', freq: 600, freqEnd: 1100, decay: 0.25, gain: 0.12, pan: event.pan }); break;
      case 'cast-refused': this.tone({ type: 'sine', freq: 360, freqEnd: 240, decay: 0.16, gain: 0.05, pan: event.pan }); break;
      case 'player-hurt': this.hurt(); break;
      case 'player-blocked': this.blocked(); break;
      case 'enemy-windup': this.windup(event.kind, event.pan); break;
      case 'earth-break': {
        const {pan,near} = event;
        if (event.growth === 'root') {
          this.wood(near ? .48 : .26, near ? .86 : 1.23, pan, .13);
          this.noise({filter:'highpass',freq:2250,freqEnd:940,attack:.006,decay:.125,
            gain:near ? .118 : .058,pan,tremolo:{rate:39,depth:.52}});
        } else {
          // The breath pulls in until the long fingers meet. A faint
          // overtone follows the gold cuff as it turns into the ground.
          this.noise({filter:'bandpass',freq:385,freqEnd:1640,q:2.8,attack:.204,decay:.084,
            gain:near ? .155 : .078,pan,reverb:.31});
          this.tone({type:'sine',freq:near ? 612 : 918,freqEnd:near ? 453 : 678,
            attack:.012,when:.221,decay:.335,gain:near ? .048 : .023,pan,reverb:.52});
        }
        break;
      }
      case 'enemy-strike': this.strike(event.kind, event.attack, event.pan, event.attackId); break;
      case 'widow-landing': {
        const level=event.near ? 1 : .46;
        this.noise({filter:'lowpass',freq:490,freqEnd:118,brown:true,decay:.27,gain:.33*level,pan:event.pan});
        for(const [i,when] of [0,.026,.074,.109].entries()){
          const pan=Math.min(1,Math.max(-1,event.pan+(i%2?-.29:.29)*level));
          this.noise({filter:'bandpass',freq:2400-310*i,freqEnd:649,when,q:2.4,decay:.06,gain:.13*level,pan});
          this.tone({type:'triangle',freq:285-37*i,freqEnd:79,when,decay:.065,gain:.055*level,pan});
        }
        break;
      }
      case 'enemy-hit': if (event.effect !== 'wisps' && event.effect !== 'blade') this.enemyHit(event.pan); break;
      case 'club-ground':
        this.wood(.63,.72,event.pan,.13);
        this.noise({filter:'lowpass', brown:true, freq:620, freqEnd:120, decay:.16, gain:.22, pan:event.pan});
        this.tone({type:'triangle',freq:730,freqEnd:655,when:.045,decay:.09,gain:.055,pan:event.pan});
        break;
      case 'enemy-death': this.death(event.pan); break;
      case 'projectile-contact':
        if (event.style === 'venom') {
          this.tone({type:'triangle',freq:550,freqEnd:175,decay:.085,gain:.038,pan:event.pan});
        } else if (event.style === 'bile') {
          this.noise({filter:'lowpass',freq:1500,freqEnd:190,decay:.19,gain:.12,pan:event.pan});
        } else {
          this.noise({filter:'highpass',freq:1800,freqEnd:4300,decay:.16,gain:.075,pan:event.pan});
          this.tone({freq:1260,freqEnd:990,decay:.19,gain:.028,pan:event.pan,reverb:.4});
        }
        break;
      case 'projectile': this.projectileVoice(event.style, event.pan); break;
      case 'encounter': this.sting(event.mode); break;
      case 'forest-voice':
        if (event.voice === 'impact') {
          this.thunderclap(0);
          // First the buried iron breaks, then smaller flakes fall back into the leaf mould.
          this.noise({filter:'bandpass',freq:820,freqEnd:145,q:.78,when:.035,decay:.26,gain:.22,brown:true});
          [.26,.39,.57].forEach((when,i)=>this.noise({filter:'highpass',freq:1800-i*280,when,decay:.056+i*.012,gain:.064-i*.012,pan:(i-1)*.49}));
          [392,587,831,1175].forEach((freq,i)=>this.tone({type:'sine',freq,freqEnd:freq*.994,when:.18+i*.065,decay:2.2-i*.26,gain:.047,reverb:.78,pan:(i-1.5)*.36}));
        } else if(event.voice==='descent'){
          this.noise({filter:'bandpass',freq:2300,freqEnd:240,q:1.7,attack:.94,decay:.36,gain:.22,reverb:.4});
          this.tone({type:'triangle',freq:950,freqEnd:74,attack:1,decay:.32,gain:.085});
        } else if(event.voice==='split'){
          this.noise({filter:'lowpass',freq:480,freqEnd:90,brown:true,attack:.15,decay:1.7,gain:.32});
          [-.72,-.22,.4,.76].forEach((pan,i)=>this.noise({filter:'bandpass',freq:480+i*135,q:1.3,when:i*.135,decay:.16,gain:.20,pan,reverb:.6}));
        } else if(event.voice==='scrabble'){
          [.0,.14,.31].forEach((when,i)=>this.noise({filter:'bandpass',brown:true,freq:1100-i*220,freqEnd:210,when,decay:.16,gain:.11+i*.019,pan:i*.22-.2}));
          this.tone({type:'sine',freq:84,freqEnd:42,when:.25,decay:.24,gain:.14});
        } else if(event.voice==='snap'){
          this.noise({filter:'bandpass',freq:650,freqEnd:180,decay:.16,gain:.21,reverb:.28});
        }
        else [0,0.14,0.33].forEach((when,i) => {
          this.tone({type:'sawtooth',freq:148+i*47,freqEnd:334+i*51,when,attack:0.42,decay:1.12,gain:0.039,pan:(i-1)*0.5,vibrato:{rate:5.3+i,depth:13},reverb:0.87});
          this.tone({type:'sine',freq:334+i*51,freqEnd:138+i*37,when:when+0.8,decay:0.94,gain:0.074,reverb:0.9});
        });
        break;
      case 'hush': this.hush(event.duration); break;
      case 'wave': this.waveCall(event.index); break;
      case 'wave-clear': [659.25, 783.99, 987.77].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 1.2, gain: 0.05, when: i * 0.1, reverb: 1 })); break;
      case 'boss': if (event.phase > 0) this.roar(event.kind, 0, 1.2); break;
      case 'boss-arrive': this.roar(event.kind, event.pan, 1.6); break;
      case 'goblin-call': this.storySound('speech'); break;
      case 'boss-dialogue': {
        if (event.kind === 'herald' || event.kind === 'king') break;
        const frequency = event.kind === 'widow' ? 1850 : event.kind === 'matron' ? 830 : event.kind === 'grael' ? 145 : 420;
        const gain = event.tense ? 0.22 : 0.12;
        [0, 0.37, 0.87].forEach((when, i) => {
          this.noise({ filter: 'bandpass', freq: frequency * (1 - i * 0.14), q: 2.4, attack: 0.05, decay: 0.28, gain, when, pan: event.pan, reverb: 0.8 });
          this.tone({ type: 'triangle', freq: frequency * 0.23, freqEnd: frequency * 0.12, decay: 0.34, gain: gain * 0.32, when, pan: event.pan });
        });
        break;
      }
      case 'toll': this.toll(); break;
      case 'wayside-bell': this.waysideBell(event.pan, event.size, event.strength); break;
      case 'screech': if (event.source === 'widow') this.widowScreech(event.pan, event.strength); break;
      case 'egg-break':
        this.noise({ filter: 'bandpass', freq: 1900, q: 3, decay: 0.07, gain: 0.22, pan: event.pan });
        this.noise({ filter: 'lowpass', freq: 380, freqEnd: 110, brown: true, attack: 0.02, decay: 0.55, gain: 0.32, pan: event.pan });
        this.tone({ type: 'triangle', freq: 240, freqEnd: 80, decay: 0.3, gain: 0.07, pan: event.pan });
        break;
      case 'quake': this.noise({ filter: 'lowpass', freq: 140, brown: true, attack: 0.02, decay: 0.6 + event.amount * 0.4, gain: 0.35 * Math.min(1.4, event.amount) }); break;
      case 'gust': this.noise({ filter: 'bandpass', freq: 500, freqEnd: 1800, q: 0.7, attack: 0.3, decay: 1.6, gain: 0.22, reverb: 0.6 }); break;
      case 'darkness':
        this.tone({ type: 'sawtooth', freq: 41, attack: 1.5, decay: 4, gain: 0.12, filter: { type: 'lowpass', freq: 220, q: 2 }, reverb: 1, vibrato: { rate: 0.6, depth: 3 } });
        this.noise({ filter: 'lowpass', freq: 300, brown: true, attack: 1.4, decay: 3.5, gain: 0.18, reverb: 1 });
        break;
    }
  }

  /** Continuous hold feedback: a soft tone that rises as a sign charges, with a tick when full. */
  setCharge(side: HandSide, progress: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    let voice = this.charges[side];
    if (progress <= 0.001) {
      if (voice) {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0, now, 0.04);
        const v = voice;
        window.setTimeout(() => { try { v.osc.stop(); v.shimmer.stop(); } catch { /* already stopped */ } }, 300);
        delete this.charges[side];
      }
      return;
    }
    if (!voice) {
      const osc = this.ctx.createOscillator();
      const shimmer = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const panner = this.ctx.createStereoPanner();
      osc.type = 'sine';
      shimmer.type = 'triangle';
      gain.gain.value = 0;
      panner.pan.value = side === 'left' ? -0.35 : 0.35;
      osc.connect(gain);
      shimmer.connect(gain);
      gain.connect(panner).connect(this.sfx);
      osc.start();
      shimmer.start();
      voice = { osc, gain, shimmer, full: false };
      this.charges[side] = voice;
    }
    const freq = 196 + progress * 196;
    voice.osc.frequency.setTargetAtTime(freq, now, 0.03);
    voice.shimmer.frequency.setTargetAtTime(freq * 2.01, now, 0.03);
    voice.gain.gain.setTargetAtTime(0.012 + progress * 0.035, now, 0.05);
    if (progress >= 0.999 && !voice.full) {
      voice.full = true;
      this.tone({ type: 'sine', freq: 1568, decay: 0.12, gain: 0.05, pan: side === 'left' ? -0.35 : 0.35 });
    } else if (progress < 0.95) {
      voice.full = false;
    }
  }

  /** Bow string creak tracks the draw; `null` ends it. */
  setBowDraw(progress: number | null, pan = 0): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (progress === null) {
      if (this.bow) {
        const b = this.bow;
        b.gain.gain.setTargetAtTime(0, now, 0.03);
        window.setTimeout(() => { try { b.src.stop(); } catch { /* stopped */ } }, 250);
        this.bow = null;
      }
      return;
    }
    if (!this.bow) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.white;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 9;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      src.connect(filter).connect(gain).connect(panner).connect(this.sfx);
      src.start();
      this.bow = { src, filter, gain, ready: false, progress: 0, time: now };
    }
    this.bow.filter.frequency.setTargetAtTime(260 + progress * 900, now, 0.05);
    const pull = Math.min(1, Math.max(0, progress - this.bow.progress) / Math.max(0.025, now - this.bow.time));
    this.bow.progress = progress;
    this.bow.time = now;
    this.bow.gain.gain.setTargetAtTime(0.009 * progress + pull * (0.09 + progress * 0.13), now, 0.035);
    if (progress >= 0.8 && !this.bow.ready) {
      this.bow.ready = true;
      this.noise({ filter: 'bandpass', freq: 530, freqEnd: 310, q: 3, decay: 0.08, gain: 0.16, pan });
    }
  }

  /* ─────────────────────────────── spells ─────────────────────────────── */

  private spellCast(effect: SpellEffect, pan: number, detail?: string): void {
    switch (effect) {
      case 'arrow': {
        const power = Math.min(1, (Number(detail?.match(/(\d+)%/)?.[1]) || 65) / 100);
        this.tone({ type: 'triangle', freq: 210, freqEnd: 120, decay: 0.32, gain: 0.32, pan });
        this.tone({ type: 'sine', freq: 1400, freqEnd: 700, decay: 0.06, gain: 0.12, pan });
        this.noise({ filter: 'bandpass', freq: 900, freqEnd: 3200, q: 1.4, attack: 0.02, decay: 0.32, gain: 0.18 + power * 0.14, pan });
        break;
      }
      case 'lightning':
        // Static gathering in the air for the instant before the strike.
        this.noise({ filter: 'bandpass', freq: 1200, freqEnd: 6000, q: 1.4, attack: 0.12, decay: 0.04, gain: 0.07, pan, tremolo: { rate: 60, depth: 0.9 } });
        break;
      case 'frost':
        this.noise({ filter: 'highpass', freq: 4000, freqEnd: 7000, attack: 0.05, decay: 0.3, gain: 0.07, pan });
        break;
      case 'healing':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 2.2, attack: 0.02, gain: 0.07, when: i * 0.07, detune: (i - 1.5) * 4, pan: pan * 0.5, reverb: 1 }));
        for (let i = 0; i < 6; i++) this.tone({ type: 'sine', freq: 2093 * (1 + i * 0.25), decay: 0.4, gain: 0.02, when: 0.25 + i * 0.06, pan: (Math.random() - 0.5), reverb: 1 });
        break;
      case 'summon':
        this.noise({ filter: 'lowpass', freq: 160, brown: true, attack: 0.15, decay: 1.4, gain: 0.5, pan });
        [392, 493.88, 587.33, 783.99].forEach((f, i) => this.tone({ type: 'triangle', freq: f, decay: 0.5, gain: 0.07, when: 0.25 + i * 0.09, pan, reverb: 0.8 }));
        break;
      case 'shield':
        this.tone({ type: 'sawtooth', freq: 110, attack: 0.25, decay: 1.4, gain: 0.08, filter: { type: 'lowpass', freq: 900, q: 6 }, pan: pan * 0.4, reverb: 0.6 });
        this.tone({ type: 'sine', freq: 220, attack: 0.2, decay: 1.4, gain: 0.08, pan: pan * 0.4 });
        this.tone({ type: 'sine', freq: 1318.5, decay: 1.6, gain: 0.05, when: 0.18, reverb: 1 });
        this.tone({ type: 'sine', freq: 1975.5, decay: 1.4, gain: 0.035, when: 0.2, reverb: 1 });
        break;
      case 'fire':
        this.noise({ filter: 'bandpass', freq: 370, freqEnd: 2400, q: 1.3, attack: 0.042, decay: 0.14, gain: 0.23, pan });
        break;
      case 'roots':
        this.noise({ filter: 'lowpass', freq: 180, freqEnd: 390, brown: true, attack: 0.19, decay: 0.22, gain: 0.26, pan });
        break;
      case 'blade':
        this.noise({ filter: 'lowpass', freq: 130, freqEnd: 520, brown: true, attack: 0.08, decay: 0.08, gain: 0.20, pan });
        break;
      case 'wisps':
        this.noise({ filter: 'bandpass', freq: 920, freqEnd: 1850, q: 1.2, attack: 0.09, decay: 0.28, gain: 0.10, pan, reverb: 0.35 });
        this.tone({ type: 'sine', freq: 392, freqEnd: 585, attack: 0.08, decay: 0.35, gain: 0.07, pan, vibrato: { rate: 7, depth: 9 } });
        break;
      case 'flare':
        this.tone({ type: 'sine', freq: 220, freqEnd: 880, attack: 0.2, decay: 0.15, gain: 0.12, pan });
        this.noise({ filter: 'highpass', freq: 2500, attack: 0.22, decay: 1.2, gain: 0.2, reverb: 1 });
        [1046.5, 1318.5, 1568].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 1.6, gain: 0.05, when: 0.25 + i * 0.02, reverb: 1 }));
        break;
      case 'quake':
        this.noise({ filter: 'lowpass', freq: 120, brown: true, attack: 0.05, decay: 2.2, gain: 0.7, pan });
        this.tone({ type: 'sine', freq: 46, freqEnd: 30, decay: 1.8, gain: 0.5 });
        break;
      case 'veil':
        [392, 466.16, 587.33, 698.46].forEach((f, i) => this.tone({ type: 'sine', freq: f, attack: 0.6, decay: 4, gain: 0.05, when: i * 0.15, reverb: 1, detune: (i - 1.5) * 6 }));
        this.noise({ filter: 'highpass', freq: 5000, attack: 0.8, decay: 3, gain: 0.05, reverb: 1, tremolo: { rate: 4, depth: 0.6 } });
        break;
      case 'tide':
        this.noise({ filter: 'lowpass', freq: 600, freqEnd: 1800, brown: true, attack: 0.6, decay: 2.4, gain: 0.45, reverb: 0.8 });
        this.noise({ filter: 'highpass', freq: 3000, attack: 0.9, decay: 1.5, gain: 0.12, reverb: 0.9 });
        this.tone({ type: 'sine', freq: 65, freqEnd: 98, attack: 0.5, decay: 2.5, gain: 0.25, reverb: 0.6 });
        break;
      case 'bloom':
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 3, attack: 0.05, gain: 0.05, when: i * 0.12, reverb: 1 }));
        break;
      case 'stag':
        for (let i = 0; i < 10; i++) this.noise({ filter: 'lowpass', freq: 260, brown: true, decay: 0.18, gain: 0.3, when: i * 0.17, pan: pan + (i / 10 - 0.5) });
        this.tone({ type: 'sawtooth', freq: 220, freqEnd: 440, attack: 0.1, decay: 1.2, gain: 0.05, filter: { type: 'bandpass', freq: 1200, q: 3 }, reverb: 1 });
        break;
      case 'screech': this.screechOfPain(pan); break;
      case 'stillness':
        this.toll();
        this.noise({ filter: 'highpass', freq: 6000, attack: 0.1, decay: 3, gain: 0.03, reverb: 1 });
        break;
    }
  }

  /**
   * Screech of Pain: a breath drawn in rasping, then a scream that climbs and breaks: detuned saws
   * through two throat formants, a shrill wavering edge, a rattling grain, and a thump under it all.
   */
  private screechOfPain(pan: number): void {
    this.noise({ filter: 'bandpass', freq: 700, freqEnd: 2600, q: 1.4, attack: 0.18, decay: 0.12, gain: 0.16, pan });
    for (const [detune, formant] of [[-14, 1150], [0, 2300], [17, 3300]] as const) {
      this.tone({ type: 'sawtooth', freq: 520, freqEnd: 1480, attack: 0.04, decay: 0.24, gain: 0.07, when: 0.16, detune, filter: { type: 'bandpass', freq: formant, q: 2.2 }, pan, reverb: 0.6, vibrato: { rate: 9, depth: 40 } });
      this.tone({ type: 'sawtooth', freq: 1480, freqEnd: 610, attack: 0.02, decay: 1.5, gain: 0.08, when: 0.42, detune, filter: { type: 'bandpass', freq: formant, q: 2.2 }, pan, reverb: 1, vibrato: { rate: 11, depth: 70 } });
    }
    this.tone({ type: 'square', freq: 2500, freqEnd: 3200, attack: 0.08, decay: 1.1, gain: 0.018, when: 0.3, filter: { type: 'highpass', freq: 2000 }, pan, reverb: 1, vibrato: { rate: 13, depth: 140 } });
    this.noise({ filter: 'bandpass', freq: 2600, freqEnd: 1300, q: 1.1, attack: 0.05, decay: 1.4, gain: 0.26, when: 0.2, pan, reverb: 1, tremolo: { rate: 31, depth: 0.9 } });
    for (const [offset, rising, falling] of [[0.19, 1540, 3090], [0.29, 2240, 4470], [0.46, 3370, 1510]] as const) {
      this.tone({ type: 'triangle', freq: rising, freqEnd: falling, when: offset, attack: 0.025, decay: 0.68, gain: 0.075, pan, reverb: 0.9,
        vibrato: { rate: 18, depth: 195 } });
    }
    this.tone({ type: 'sine', freq: 72, freqEnd: 30, attack: 0.01, decay: 0.95, gain: 0.5, when: 0.18 });
    this.noise({ filter: 'lowpass', freq: 240, freqEnd: 90, brown: true, attack: 0.02, decay: 1.3, gain: 0.45, when: 0.18, pan });
  }

  /** The Widow's milder cry: shorter and further off, with the clatter of fangs after it. */
  private widowScreech(pan: number, strength: number): void {
    const g = Math.min(1, strength);
    for (const detune of [-20, 9]) {
      this.tone({ type: 'sawtooth', freq: 360, freqEnd: 1120, attack: 0.05, decay: 0.2, gain: 0.06 * g, detune, filter: { type: 'bandpass', freq: 1700, q: 2.6 }, pan, reverb: 0.8, vibrato: { rate: 8, depth: 30 } });
      this.tone({ type: 'sawtooth', freq: 1120, freqEnd: 460, attack: 0.02, decay: 0.95, gain: 0.07 * g, when: 0.24, detune, filter: { type: 'bandpass', freq: 1700, q: 2.6 }, pan, reverb: 1, vibrato: { rate: 10, depth: 55 } });
    }
    this.noise({ filter: 'bandpass', freq: 2200, freqEnd: 900, q: 1.3, attack: 0.04, decay: 0.9, gain: 0.16 * g, when: 0.1, pan, reverb: 1, tremolo: { rate: 27, depth: 0.85 } });
    for (let i = 0; i < 6; i++) this.noise({ filter: 'highpass', freq: 3200, decay: 0.035, gain: 0.09 * g, when: 1.15 + i * 0.07 + Math.random() * 0.03, pan });
  }

  /** A wave of creatures is coming: a low horn far off in the wood. */
  private waveCall(index: number): void {
    const f = 98 + index * 14.7;
    this.tone({ type: 'sawtooth', freq: f, attack: 0.5, decay: 2.2, gain: 0.07, filter: { type: 'lowpass', freq: 600, q: 3 }, reverb: 1, vibrato: { rate: 4, depth: 3 } });
    this.tone({ type: 'sine', freq: f / 2, attack: 0.6, decay: 2.4, gain: 0.12, reverb: 1 });
  }

  /** A great creature's voice: deep, slow, with a grain in its throat. */
  private roar(kind: string, pan: number, size: number): void {
    const base = kind === 'king' ? 32 : kind === 'grael' ? 38 : kind === 'matron' ? 140 : kind === 'widow' ? 110 : kind === 'herald' ? 90 : kind === 'fenwyrm' ? 55 : kind === 'stag' ? 70 : 60;
    this.tone({ type: 'sawtooth', freq: base * 1.3, freqEnd: base, attack: 0.3, decay: 2.2 * size, gain: 0.14, filter: { type: 'lowpass', freq: 700, q: 4 }, pan, reverb: 1, vibrato: { rate: 7, depth: base * 0.04 } });
    this.tone({ type: 'sine', freq: base / 2, attack: 0.4, decay: 2.4 * size, gain: 0.3, pan, reverb: 0.8 });
    this.noise({ filter: 'bandpass', freq: base * 8, freqEnd: base * 3, q: 1.5, attack: 0.4, decay: 1.8 * size, gain: 0.14, pan, reverb: 1, tremolo: { rate: 13, depth: 0.6 } });
  }

  /** Bronze answering in the wind. A full-sized casting sings two octaves
   * above the Herald. The slightly split note beats as the lip rings out. */
  private waysideBell(pan: number, size: number, strength: number): void {
    if (this.ctx!.currentTime < this.hushedUntil || strength < .025) return;
    const weight = Math.max(.7, Math.min(1.4, size)) / 1.2;
    const pitch = 392 / weight;
    const hit = Math.min(1, strength);
    const voice = { pan: pan * .88, toAmbience: true, reverb: .34 - .19 * hit };
    // The small, hard sound of contact disappears first across the valley.
    this.noise({ ...voice, filter: 'bandpass', freq: 5.1 * pitch, q: 1.4,
      attack: .001, decay: .042, gain: .047 * hit * hit });
    this.tone({ ...voice, freq: pitch * 2.68, attack: .002, decay: .24, gain: .013 * hit * hit });
    this.tone({ ...voice, freq: pitch * 1.19, attack: .004, decay: .71, gain: .011 * hit });
    this.tone({ ...voice, freq: pitch, attack: .005, decay: 2.35 * weight, gain: .035 * hit });
    this.tone({ ...voice, freq: pitch + 2.35 / weight, attack: .007, decay: 1.58 * weight, gain: .012 * hit });
    this.tone({ ...voice, freq: pitch * .503, attack: .022, decay: 2.7 * weight, gain: .009 * hit });
  }

  /** The Herald's bell: one heavy toll and its long, inharmonic ring. */
  private toll(strength=1): void {
    [1, 2.0, 2.4, 3.0, 4.2, 5.4].forEach((r, i) => this.tone({ type: 'sine', freq: 98 * r, attack: 0.005, decay: 5 - i * 0.6, gain: strength * 0.12 / (1 + i * 0.6), reverb: 1, detune: (i % 2 ? 7 : -5) }));
    this.noise({ filter: 'lowpass', freq: 180, brown: true, decay: 0.8, gain: strength * strength * 0.3 });
  }

  storySound(kind: import('../cutscene/Cutscene.ts').StorySound): void {
    if (!this.ctx) return;
    if(kind==='rain-on-leaves'){
      this.noise({filter:'bandpass',freq:920,freqEnd:365,attack:.62,decay:2.7,q:.47,gain:.069,pan:.17,reverb:.26});
      this.noise({filter:'highpass',freq:4200,freqEnd:6800,attack:.36,decay:2.42,gain:.026,pan:-.31});
      for(let i=0;i<24;i++){
        const pan=Math.sin(i*4.67)*.73,when=i*.097+.04*Math.cos(i*2.71)+.05;
        const freq=762+241*Math.sin(i*1.7);
        this.tone({type:'sine',when,freq,freqEnd:freq*1.45,attack:.002,decay:.029,gain:.008,pan});
        this.noise({filter:'bandpass',freq:freq*3,when,decay:.025,q:1.1,gain:.031,pan});
      }
      return;
    }
    if(kind==='shell-falter'){
      this.noise({filter:'bandpass',freq:1350,freqEnd:540,decay:.047,q:1.4,gain:.076,pan:-.2});
      this.tone({type:'triangle',freq:525,freqEnd:242,decay:.143,gain:.043,pan:-.2,reverb:.19});
      return;
    }
    if(kind==='shell-tap'||kind==='shell-answer'){
      const answer=kind==='shell-answer',pan=answer?.36:-.36;
      this.noise({filter:'bandpass',freq:1730,freqEnd:1120,decay:.031,q:1.4,gain:.12,pan});
      this.tone({type:'triangle',freq:answer?781:657,freqEnd:answer?557:467,decay:.095,gain:.076,pan,reverb:.14});
      return;
    }
    if(kind==='widow-cry'){
      this.noise({filter:'bandpass',freq:610,freqEnd:1820,q:2.1,attack:.59,decay:2,gain:.066,reverb:.6,tremolo:{rate:12,depth:.7}});
      for(const [i,freq] of [221,454,933].entries()){
        this.tone({type:'sine',freq,freqEnd:freq*1.82,when:i*.12,attack:.81,decay:1.7,
          gain:.049/(i+1),vibrato:{rate:8.6+i,depth:14+i*11},pan:-.14,reverb:.74});
      }
      return;
    }
    if(kind==='widow-pulse'){
      this.tone({type:'sine',freq:138,freqEnd:57,decay:.56,gain:.21,pan:.18});
      this.tone({type:'sine',freq:460,freqEnd:957,attack:.011,decay:.13,gain:.046,pan:.2,reverb:.46});
      return;
    }
    if(kind==='unbinding'){
      // Wood under strain gives first. The notes of Grael's flower climb
      // out of the low breath and separate across the clearing.
      this.noise({filter:'lowpass',brown:true,freq:146,freqEnd:560,attack:.064,decay:1.72,gain:.23,reverb:.38});
      this.noise({filter:'bandpass',freq:530,freqEnd:2150,q:1.1,attack:.56,decay:2.6,gain:.075,reverb:.66});
      for(const [i,freq] of [146.83,220,293.66,440,587.33,880].entries()){
        this.tone({type:'sine',freq:.958*freq,freqEnd:freq,when:.11*i+.048*i*i,
          attack:.22,decay:3.7-i*.28,gain:.092/(1+i*.55),pan:(i%2?1:-1)*i*.118,reverb:.78});
      }
      return;
    }
    if(kind==='first-bird'){
      for(const [when,freq,end,pan] of [[0,1670,2230,-.54],[.2,2240,1440,-.54],
        [1.12,1380,1890,.58],[1.29,1920,1560,.58]]){
        this.tone({type:'sine',freq,freqEnd:end,when,attack:.04,decay:.14,
          gain:pan<0?.022:.014,pan,reverb:.55});
      }
      return;
    }
    if(kind==='bloomkin'){
      this.noise({filter:'bandpass',freq:1200,freqEnd:700,q:1.4,attack:.054,decay:.22,gain:.05,pan:.24});
      for(const [when,freq,end] of [[0,536,730],[.142,718,622]]){
        this.tone({type:'sine',freq,freqEnd:end,attack:.035,decay:.13,when,gain:.086,pan:.23,reverb:.12});
        this.tone({type:'sine',freq:freq*2,freqEnd:end*2,attack:.014,decay:.064,when,gain:.019,pan:.23});
      }
      return;
    }
    if (kind === 'grael-bloom' || kind === 'grael-gift') {
      // The high partial of the opening flower settles into a lower, nearer
      // voice on the palm. Leave enough silence for the hand to close.
      const caught=kind==='grael-gift',pan=caught?.14:-.12;
      this.noise({filter:'bandpass',freq:caught?1130:460,freqEnd:caught?410:1690,
        q:1.5,attack:caught?.04:.37,decay:caught?.43:1.2,gain:.035,pan,reverb:.2});
      for(const [i,freq] of (caught?[293.66,440,587.33]:[440,587.33,880]).entries()){
        this.tone({type:'sine',freq:freq*(caught?1.01:.984),freqEnd:freq,when:i*(caught?.086:.36),
          attack:caught?.075:.26,decay:1.67-i*.18,gain:.044/(1+i*.65),pan,reverb:caught?.22:.59});
      }
      return;
    }
    if (kind === 'bell') { this.toll(.55); return; }
    if(kind==='overtone'){
      // The bell's second and third partials drift into unison at
      // the centre of the hands. No fresh strike on the casting.
      for(const sign of [-1,1]){
        this.tone({type:'sine',freq:196+sign*1.3,freqEnd:196,attack:.72,decay:2.65,
          gain:.036,pan:sign*.34,reverb:.41});
        this.tone({type:'sine',freq:294+sign*2.4,freqEnd:294,when:.23,attack:.92,decay:2.39,
          gain:.019,pan:sign*.21,reverb:.54});
      }
      return;
    }
    if (kind === 'cord') {
      this.noise({filter:'bandpass',freq:1350,freqEnd:520,q:1.3,attack:.014,decay:.11,gain:.061,pan:-.18,reverb:.13});
      this.tone({type:'triangle',freq:315,freqEnd:237,attack:.022,decay:.09,gain:.019,pan:-.18});
      return;
    }
    if (kind === 'strain') { this.roar('king', 0, 1.2); return; }
    if (kind === 'bone-creak') {
      for (const when of [0,.19,.32]) this.noise({filter:'bandpass',freq:430,freqEnd:1400,q:3.8,attack:.035,decay:.13,when,gain:.065,pan:-.1});
      return;
    }
    if (kind === 'wingbeat') {
      this.noise({filter:'bandpass',freq:530,freqEnd:880,q:1.8,attack:.09,decay:.41,gain:.075,tremolo:{rate:25,depth:.9},reverb:.3});
      return;
    }
    if (kind === 'laughter') {
      [410, 365, 438, 299].forEach((pitch, i) => {
        this.tone({ type: 'triangle', freq: pitch, freqEnd: pitch * 0.64, when: i * 0.164, attack: 0.022, decay: 0.135, gain: 0.055, pan: -0.6 + i * 0.32, vibrato: { rate: 7, depth: 18 }, reverb: 0.7 });
      });
      return;
    }
    if (kind === 'speech') {
      this.noise({ filter: 'bandpass', freq: 1500, freqEnd: 600, q: 3, attack: 0.11, decay: 0.83, gain: 0.095, reverb: 0.6 });
      return;
    }
    this.tone({ type: 'sine', freq: 880, freqEnd: 2810, attack: 0.32, decay: 0.51, gain: 0.045, vibrato: { rate: 13, depth: 95 } });
    this.noise({ filter: 'lowpass', freq: 320, attack: 0.12, decay: 0.7, gain: 0.15, brown: true, reverb: 0.8 });
  }

  /** Interface sounds: a soft tick for hovering, a woody knock for choosing. */
  ui(kind: 'hover' | 'select' | 'back' | 'unlock' | 'story' | 'ready'): void {
    if (!this.ctx) return;
    if (kind === 'hover') this.tone({ type: 'sine', freq: 1760, decay: 0.05, gain: 0.015 });
    else if (kind === 'select') { this.tone({ type: 'triangle', freq: 440, freqEnd: 330, decay: 0.14, gain: 0.07 }); this.noise({ filter: 'bandpass', freq: 1800, q: 3, decay: 0.04, gain: 0.05 }); }
    else if (kind === 'back') this.tone({ type: 'triangle', freq: 330, freqEnd: 220, decay: 0.14, gain: 0.06 });
    else if (kind === 'unlock') [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 2.2, gain: 0.06, when: i * 0.09, reverb: 1 }));
    else if (kind === 'ready') [659.25, 783.99].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 0.6, gain: 0.03, when: i * 0.12, reverb: 0.6 }));
    else [196, 293.66, 392].forEach((f, i) => this.tone({ type: 'sine', freq: f, attack: 0.4, decay: 3, gain: 0.05, when: i * 0.2, reverb: 1 }));
  }

  private spellImpact(effect: SpellEffect, pan: number, power = 0.65): void {
    switch (effect) {
      case 'fire':
        this.noise({ filter: 'bandpass', freq: 3600, freqEnd: 930, q: 0.8, attack: 0.001, decay: 0.055, gain: 0.43, pan });
        this.tone({ type: 'triangle', freq: 205, freqEnd: 75, decay: 0.10, gain: 0.19, pan });
        break;
      case 'arrow':
        this.tone({ type: 'sine', freq: 110 + power * 70, freqEnd: 48, decay: 0.22, gain: 0.22 + power * 0.23, pan });
        this.noise({ filter: 'lowpass', freq: 1800, decay: 0.12, gain: 0.25, pan });
        this.noise({ filter: 'highpass', freq: 5000, decay: 0.18, gain: 0.06, pan, when: 0.02 });
        break;
      case 'lightning':
        this.thunderclap(pan);
        break;
      case 'roots':
        this.tone({ type: 'triangle', freq: 116, freqEnd: 46, decay: 0.19, gain: 0.22, pan });
        this.noise({ filter: 'bandpass', freq: 1250, freqEnd: 520, q: 3.5, decay: 0.078, gain: 0.31, pan });
        this.noise({ filter: 'bandpass', freq: 740, freqEnd: 230, q: 4, decay: 0.13, gain: 0.14, when: 0.045, pan });
        break;
      case 'frost':
        // Air icing over; the low pressure crack belongs exclusively to contact with a creature.
        this.noise({ filter: 'highpass', freq: 4100, freqEnd: 2300, decay: 0.14, gain: 0.08, pan });
        break;
      case 'summon':
        this.tone({ type: 'sine', freq: 80, freqEnd: 40, decay: 0.6, gain: 0.35, pan });
        break;
      default:
        break;
    }
  }

  /**
   * A close lightning strike: a saturated double crack, a burst of electrical crackle, a sub boom
   * felt more than heard, then thunder rolling away in several uneven swells.
   */
  private thunderclap(pan: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const out = this.output(pan, 0.35);
    // 1. The crack: broadband, clipped, and doubled a few milliseconds apart like a real return stroke.
    for (const [delay, level] of [[0, 1], [0.028, 0.75], [0.07, 0.4]] as const) {
      const src = ctx.createBufferSource();
      src.buffer = this.white;
      const high = ctx.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = 300;
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.drive();
      const gain = ctx.createGain();
      const t = now + delay;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.9 * level, t + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16 + delay);
      src.connect(high).connect(shaper).connect(gain).connect(out);
      src.start(t, Math.random());
      src.stop(t + 0.35);
    }
    // 2. Crackle: dozens of tiny sparks, dense at first and thinning out, spread across the stereo field.
    for (let i = 0; i < 46; i++) {
      const when = 0.01 + Math.pow(Math.random(), 1.8) * 0.6;
      this.noise({ filter: 'bandpass', freq: 1800 + Math.random() * 5200, q: 2.5, attack: 0.001, decay: 0.004 + Math.random() * 0.012, gain: 0.12 + Math.random() * 0.22 * (1 - when), when, pan: pan + (Math.random() - 0.5) * 0.9, reverb: 0.25 });
    }
    // 3. The boom you feel in your chest.
    this.tone({ type: 'sine', freq: 62, freqEnd: 28, attack: 0.004, decay: 0.75, gain: 0.7, pan: pan * 0.5 });
    this.noise({ filter: 'lowpass', freq: 160, brown: true, attack: 0.01, decay: 0.45, gain: 0.6, pan: pan * 0.5 });
    // 4. Rolling thunder: two decorrelated layers (left/right) with uneven swells that drift lower.
    for (const side of [-1, 1]) {
      const src = ctx.createBufferSource();
      src.buffer = this.brown;
      src.loop = true;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.Q.value = 0.7;
      low.frequency.setValueAtTime(420, now + 0.15);
      low.frequency.exponentialRampToValueAtTime(85, now + 4.8);
      const body = ctx.createBiquadFilter();
      body.type = 'lowshelf';
      body.frequency.value = 120;
      body.gain.value = 8;
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan * 0.4 + side * 0.55));
      gain.gain.setValueAtTime(0.0001, now);
      let t = now + 0.12 + Math.random() * 0.05;
      gain.gain.exponentialRampToValueAtTime(0.0001, t);
      let level = 1.05;
      // Each roll: a quick swell and a slower sag, a little later, quieter and longer than the last.
      for (let roll = 0; roll < 5; roll++) {
        const rise = 0.08 + roll * 0.06 + Math.random() * 0.08;
        const fall = 0.3 + roll * 0.22 + Math.random() * 0.3;
        gain.gain.exponentialRampToValueAtTime(level * (0.75 + Math.random() * 0.35), t + rise);
        gain.gain.exponentialRampToValueAtTime(level * (0.2 + Math.random() * 0.15), t + rise + fall);
        t += rise + fall;
        level *= 0.62;
      }
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
      src.connect(low).connect(body).connect(gain).connect(panner);
      panner.connect(this.sfx);
      const send = ctx.createGain();
      send.gain.value = 0.9;
      panner.connect(send).connect(this.reverbSend);
      src.start(now, Math.random() * 1.5);
      src.stop(t + 1.3);
    }
  }

  private driveCurve: Float32Array<ArrayBuffer> | null = null;

  /** Soft-clipping curve that gives the crack its torn, saturated edge. */
  private drive(): Float32Array<ArrayBuffer> {
    if (!this.driveCurve) {
      const n = 1024;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 7) * 0.9;
      }
      this.driveCurve = curve;
    }
    return this.driveCurve;
  }

  /* ─────────────────────────────── creatures ─────────────────────────────── */

  private windup(kind: string, pan: number): void {
    switch (kind) {
      case 'goblin':
        this.tone({ type: 'sawtooth', freq: 150, freqEnd: 210, attack: 0.08, decay: 0.7, gain: 0.07, filter: { type: 'bandpass', freq: 950, q: 4 }, pan, vibrato: { rate: 22, depth: 30 } });
        break;
      case 'root':
        this.tone({ type: 'sawtooth', freq: 58, freqEnd: 74, attack: 0.3, decay: 1.4, gain: 0.12, filter: { type: 'bandpass', freq: 320, q: 6 }, pan, vibrato: { rate: 5, depth: 6 } });
        this.noise({ filter: 'bandpass', freq: 520, q: 9, attack: 0.2, decay: 1.2, gain: 0.08, pan, tremolo: { rate: 11, depth: 0.8 } });
        break;
      case 'hollow':
        this.tone({ type: 'sawtooth', freq: 74, freqEnd: 55, attack: 0.4, decay: 1.6, gain: 0.12, filter: { type: 'bandpass', freq: 420, q: 5 }, pan, reverb: 0.8, vibrato: { rate: 3.5, depth: 4 } });
        this.tone({ type: 'sine', freq: 111, freqEnd: 82, attack: 0.4, decay: 1.6, gain: 0.05, pan, reverb: 0.8 });
        break;
      case 'mossling':
        this.tone({ type: 'square', freq: 520, freqEnd: 760, attack: 0.05, decay: 0.4, gain: 0.025, filter: { type: 'bandpass', freq: 1400, q: 5 }, pan, vibrato: { rate: 30, depth: 40 } });
        break;
      case 'thornback':
        for (let i = 0; i < 3; i++) this.noise({ filter: 'lowpass', freq: 300, brown: true, decay: 0.15, gain: 0.25, when: i * 0.35, pan });
        this.noise({ filter: 'bandpass', freq: 900, q: 2, attack: 0.05, decay: 0.4, gain: 0.12, when: 0.9, pan });
        break;
      case 'moth':
        this.noise({ filter: 'bandpass', freq: 160, q: 3, attack: 0.2, decay: 1.2, gain: 0.2, pan, tremolo: { rate: 38, depth: 0.9 } });
        break;
      case 'wraith':
        this.noise({ filter: 'bandpass', freq: 2400, freqEnd: 1600, q: 3, attack: 0.3, decay: 1.2, gain: 0.08, pan, reverb: 0.9, tremolo: { rate: 7, depth: 0.7 } });
        break;
      default:
        // A boss's tell: its voice, louder for the heavy attacks.
        this.roar(kind, pan, 0.7);
        break;
    }
  }

  /** Material and creature are audible even when an attack enters outside the frame. */
  private projectileVoice(style: string | undefined, pan: number): void {
    switch (style) {
      case 'moth':
        this.noise({ filter: 'bandpass', freq: 340, q: 1.8, attack: 0.05, decay: 0.65, gain: 0.10, pan, tremolo: { rate: 32, depth: 0.95 } });
        break;
      case 'lantern':
        [740, 1179, 1961].forEach((freq, i) => this.tone({ freq, decay: 0.8 - i * 0.15, gain: 0.028 / (i + 1), when: i * 0.035, pan, reverb: 0.7 }));
        this.noise({ filter: 'highpass', freq: 2800, decay: 0.12, gain: 0.035, pan });
        break;
      case 'boulder':
        this.noise({ filter: 'lowpass', freq: 420, freqEnd: 120, brown: true, decay: 0.48, gain: 0.23, pan });
        this.tone({ freq: 83, freqEnd: 49, decay: 0.3, gain: 0.09, pan });
        break;
      case 'ember':
        this.noise({filter:'bandpass',freq:670,freqEnd:3100,q:1.9,attack:.04,decay:.19,gain:.11,pan});
        this.tone({type:'triangle',freq:814,freqEnd:702,decay:.32,gain:.045,when:.06,pan,reverb:.5});
        break;
      case 'venom':
        this.tone({type:'triangle',freq:1090,freqEnd:330,decay:.13,gain:.045,pan});
        this.noise({filter:'highpass',freq:2500,decay:.045,gain:.065,when:.04,pan});
        break;
      case 'bile':
        [180, 263, 146].forEach((freq, i) => this.tone({ type: 'triangle', freq, freqEnd: freq * 0.48, decay: 0.15, gain: 0.055, when: i * 0.065, pan, filter: { type: 'lowpass', freq: 600 } }));
        break;
      case 'cold':
        [1480, 2213, 3137].forEach((freq, i) => this.tone({ freq, freqEnd: freq * 0.94, decay: 0.35 + i * 0.15, gain: 0.022 / (i + 1), when: i * 0.045, pan, reverb: 0.8 }));
        this.noise({ filter: 'highpass', freq: 3400, decay: 0.2, gain: 0.035, pan });
        break;
      case 'pale':
        [294, 587, 827].forEach((freq, i) => this.tone({ freq, decay: 1.2, gain: 0.04 / (i + 1), pan, reverb: 0.9 }));
        break;
      case 'star':
        this.tone({ type: 'triangle', freq: 164, freqEnd: 131, attack: 0.08, decay: 0.7, gain: 0.055, pan, reverb: 0.8 });
        this.tone({ freq: 697, freqEnd: 460, attack: 0.12, decay: 0.75, gain: 0.025, pan, vibrato: { rate: 4, depth: 7 } });
        break;
      case 'wisp':
        this.noise({ filter: 'bandpass', freq: 1600, freqEnd: 900, q: 7, attack: 0.12, decay: 0.75, gain: 0.05, pan, reverb: 0.8 });
        break;
      default:
        this.noise({ filter: 'bandpass', freq: 850, freqEnd: 2200, q: 0.7, decay: 0.32, gain: 0.12, pan });
    }
  }

  private strike(kind: string, attack: string | undefined, pan: number, attackId?: string): void {
    if (attackId === 'bell') {
      this.projectileVoice('pale', pan);
    } else if (kind === 'stag' && attackId === 'antlers') {
      this.noise({ filter: 'bandpass', freq: 530, freqEnd: 180, q: 4, decay: 0.3, gain: 0.15, pan });
      this.tone({ type: 'triangle', freq: 173, freqEnd: 108, decay: 0.22, gain: 0.07, pan });
    } else if (kind === 'moth' || kind === 'matron') {
      this.noise({ filter: 'bandpass', freq: 420, q: 1.2, attack: 0.04, decay: 0.45, gain: 0.14, pan, tremolo: { rate: 29, depth: 0.8 } });
    } else if (kind === 'widow') {
      if (attackId === 'screech') return;
      if (attackId === 'pounce') {
        this.noise({filter:'bandpass',freq:580,freqEnd:2430,attack:.054,decay:.21,q:2,gain:.17,pan});
        this.tone({type:'triangle',freq:720,freqEnd:146,decay:.14,gain:.045,pan,vibrato:{rate:44,depth:70}});
        return;
      }
      this.tone({ type: 'triangle', freq: 470, freqEnd: 170, decay: 0.18, gain: 0.04, pan });
      this.noise({ filter: 'highpass', freq: 2600, decay: 0.12, gain: 0.07, pan });
    } else {
      const heavy = kind === 'grael' || kind === 'root' || attack === 'charge' || attack === 'stomp';
      this.noise({ filter: heavy ? 'lowpass' : 'bandpass', freq: heavy ? 430 : 900, freqEnd: heavy ? 140 : 240, brown: heavy, q: 1.2, decay: heavy ? 0.48 : 0.26, gain: heavy ? 0.25 : 0.16, pan });
    }
  }

  private enemyHit(pan: number): void {
    this.noise({ filter: 'bandpass', freq: 700, q: 1.5, decay: 0.12, gain: 0.25, pan });
    this.tone({ type: 'sine', freq: 120, freqEnd: 60, decay: 0.16, gain: 0.25, pan });
  }

  private death(pan: number): void {
    this.noise({ filter: 'bandpass', freq: 300, freqEnd: 2600, q: 2, attack: 0.9, decay: 0.35, gain: 0.16, pan, reverb: 1 });
    this.tone({ type: 'sine', freq: 330, freqEnd: 70, attack: 0.1, decay: 1.7, gain: 0.07, pan, reverb: 1, vibrato: { rate: 5, depth: 9 } });
    this.tone({ type: 'sine', freq: 1244.5, decay: 1.6, gain: 0.025, when: 1, pan, reverb: 1 });
  }

  private hurt(): void {
    this.tone({ type: 'sine', freq: 95, freqEnd: 38, decay: 0.4, gain: 0.55 });
    this.noise({ filter: 'lowpass', freq: 650, decay: 0.22, gain: 0.35 });
  }

  private blocked(): void {
    [880, 1318.5, 2217].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 0.7, gain: 0.07 - i * 0.015, reverb: 0.8 }));
    this.noise({ filter: 'highpass', freq: 3500, decay: 0.1, gain: 0.18 });
  }

  private sting(mode: 'active' | 'won' | 'lost'): void {
    if (mode === 'active') {
      this.tone({ type: 'sine', freq: 55, attack: 0.8, decay: 2.6, gain: 0.2, reverb: 0.6 });
      this.tone({ type: 'sine', freq: 82.4, attack: 0.9, decay: 2.6, gain: 0.12, reverb: 0.6, detune: 8 });
      this.tone({ type: 'triangle', freq: 233.1, attack: 1.2, decay: 2.2, gain: 0.04, reverb: 1 });
    } else if (mode === 'won') {
      [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => this.tone({ type: 'sine', freq: f, decay: 2.4, gain: 0.06, when: i * 0.12, reverb: 1 }));
    } else {
      [220, 207.65, 196, 174.6].forEach((f, i) => this.tone({ type: 'triangle', freq: f, decay: 1.4, gain: 0.07, when: i * 0.3, reverb: 1 }));
    }
  }

  /** The wood falls silent: the bed sinks, the crickets stop, and it breathes out when it resumes. */
  private hush(duration: number): void {
    const ctx = this.ctx!, now = ctx.currentTime;
    this.hushedUntil = now + duration;
    this.ambience.gain.cancelScheduledValues(now);
    this.ambience.gain.setTargetAtTime(0.22, now, 0.35);
    this.ambience.gain.setTargetAtTime(0.85, now + duration, 1.4);
    // One low exhale as the wood starts moving again.
    this.noise({ filter: 'lowpass', freq: 380, freqEnd: 220, brown: true, attack: 0.8, decay: 1.8, gain: 0.12, when: duration - 0.3, pan: 0, reverb: 0.8, toAmbience: true });
  }

  /* ─────────────────────────────── ambience ─────────────────────────────── */

  private startAmbience(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    // Wind through the canopy: looped brown noise with a slowly wandering low-pass.
    const wind = ctx.createBufferSource();
    wind.buffer = this.brown;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.32;
    wind.connect(this.windFilter).connect(windGain).connect(this.ambience);
    wind.start();
    // A low, barely-there drone that keeps the wood uneasy.
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.028;
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 260;
    droneGain.connect(droneFilter).connect(this.ambience);
    for (const [f, type] of [[55, 'sine'], [55.6, 'sine'], [82.7, 'triangle'], [110.3, 'sine']] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      osc.connect(droneGain);
      osc.start();
    }
    this.ambience.gain.cancelScheduledValues(now);
    this.ambience.gain.setValueAtTime(0, now);
    this.ambience.gain.linearRampToValueAtTime(0.85, now + 4);
    this.nextCricket = now + 1;
    this.nextOwl = now + 12 + Math.random() * 20;
    this.nextWhisper = now + 25 + Math.random() * 25;
    this.scheduler = window.setInterval(() => this.scheduleAmbience(), 250);
  }

  private scheduleAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.windFilter) {
      this.windFilter.frequency.setTargetAtTime(280 + Math.random() * 700, now, 2.5);
    }
    if (now < this.hushedUntil) this.nextCricket = Math.max(this.nextCricket, this.hushedUntil + 0.4 + Math.random());
    while (this.nextCricket < now + 0.5) {
      const when = Math.max(0, this.nextCricket - now);
      const pan = Math.random() * 1.6 - 0.8;
      const pitch = 4100 + Math.random() * 600;
      const pulses = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < pulses; i++) this.tone({ type: 'sine', freq: pitch, decay: 0.022, attack: 0.004, gain: 0.006, when: when + i * 0.045, pan, toAmbience: true });
      this.nextCricket += 0.35 + Math.random() * 1.4;
    }
    if (now > this.nextOwl) {
      const pan = Math.random() * 1.4 - 0.7;
      this.tone({ type: 'sine', freq: 392, freqEnd: 350, attack: 0.06, decay: 0.45, gain: 0.03, pan, reverb: 1, toAmbience: true });
      this.tone({ type: 'sine', freq: 370, freqEnd: 330, attack: 0.08, decay: 0.75, gain: 0.03, when: 0.6, pan, reverb: 1, toAmbience: true });
      this.nextOwl = now + 25 + Math.random() * 35;
    }
    if (now > this.nextWhisper) {
      const pan = Math.random() < 0.5 ? -0.9 : 0.9;
      this.noise({ filter: 'bandpass', freq: 1700, freqEnd: 1100, q: 6, attack: 0.6, decay: 1.6, gain: 0.025, pan, reverb: 1, tremolo: { rate: 9, depth: 0.9 }, toAmbience: true });
      this.nextWhisper = now + 30 + Math.random() * 40;
    }
  }

  /* ─────────────────────────────── synthesis ─────────────────────────────── */

  private wood(level: number, rate: number, pan: number, reverb: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(), volume = ctx.createGain();
    src.buffer = this.timber; src.playbackRate.value = rate; volume.gain.value = level;
    src.connect(volume).connect(this.output(pan, reverb)); src.start();
  }

  private output(pan: number, reverb: number, ambient = false): AudioNode {
    const ctx = this.ctx!;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(ambient ? this.ambience : this.sfx);
    if (reverb > 0) {
      const send = ctx.createGain();
      send.gain.value = reverb;
      panner.connect(send).connect(this.reverbSend);
    }
    return panner;
  }

  private tone(o: ToneOptions & { toAmbience?: boolean }): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const start = ctx.currentTime + (o.when ?? 0);
    const attack = o.attack ?? 0.005;
    const end = start + attack + o.decay;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, start);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), end);
    if (o.detune) osc.detune.value = o.detune;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    let node: AudioNode = osc;
    if (o.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = o.filter.type;
      filter.frequency.value = o.filter.freq;
      filter.Q.value = o.filter.q ?? 1;
      node.connect(filter);
      node = filter;
    }
    if (o.vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = o.vibrato.rate;
      depth.gain.value = o.vibrato.depth;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      lfo.stop(end + 0.05);
    }
    node.connect(gain).connect(this.output(o.pan ?? 0, o.reverb ?? 0.15, o.toAmbience));
    osc.start(start);
    osc.stop(end + 0.05);
  }

  private noise(o: NoiseOptions & { toAmbience?: boolean }): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const start = ctx.currentTime + (o.when ?? 0);
    const attack = o.attack ?? 0.004;
    const end = start + attack + o.decay;
    const src = ctx.createBufferSource();
    src.buffer = o.brown ? this.brown : this.white;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.filter;
    filter.frequency.setValueAtTime(o.freq, start);
    if (o.freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), end);
    filter.Q.value = o.q ?? 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    let node: AudioNode = gain;
    if (o.tremolo) {
      const trem = ctx.createGain();
      trem.gain.value = 1 - o.tremolo.depth / 2;
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = o.tremolo.rate;
      depth.gain.value = o.tremolo.depth / 2;
      lfo.connect(depth).connect(trem.gain);
      lfo.start(start);
      lfo.stop(end + 0.05);
      gain.connect(trem);
      node = trem;
    }
    src.connect(filter).connect(gain);
    node.connect(this.output(o.pan ?? 0, o.reverb ?? 0.15, o.toAmbience));
    src.start(start, Math.random() * 1.5);
    src.stop(end + 0.05);
  }

  private noiseBuffer(brown: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else {
        data[i] = white;
      }
    }
    return buffer;
  }

  private impulse(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Dense early reflections, then a long dark forest tail.
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < ctx.sampleRate * 0.02 ? 0.4 : 1);
      }
    }
    return buffer;
  }

  private applyLevel(): void {
    saveJSON(STORAGE_KEY, { volume: this.volumeValue, muted: this.mutedValue });
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.mutedValue ? 0 : this.volumeValue * this.volumeValue, now, 0.08);
    }
    this.listeners.forEach((fn) => fn());
  }

  dispose(): void {
    window.clearInterval(this.scheduler);
    void this.ctx?.close();
    this.ctx = null;
  }
}
