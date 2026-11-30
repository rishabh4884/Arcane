import type { GestureDef } from '../config/gestures.ts';
import type { Tuning } from '../config/tuning.ts';
import { HandBinder } from '../tracking/HandBinder.ts';
import type { HandFrame } from '../tracking/types.ts';
import { BowRecognizer, PINCH_INTENT, pinchGaps } from './BowRecognizer.ts';
import {
  DUAL_MOTION_DEFAULTS,
  detectDualMotion,
  type DualSample,
} from './dual.ts';
import { clamp01, handScale, palmCenter } from './features.ts';
import {
  GestureEngine,
  STILL_TRAVEL,
  STILL_WINDOW_MS,
  type EngineOutput,
  type GestureFiring,
  type TrackedHand,
} from './GestureEngine.ts';
import type { PoseName } from './poses.ts';
import { detectShape, type ShapeName } from './shapes.ts';

const NO_SUPPRESS: ReadonlySet<PoseName> = new Set();

const WINDOW_MS = 1700;
/** A two-hand shape outlives this much jitter at its angle limits, so a held heart does not restart. */
const SHAPE_GRACE_MS = 140;
/**
 * A hand counts as gone after `tuning.lostGraceMs` unseen, or after three of the tracker's results
 * when they come more slowly than that allows (one missed result, and some jitter, must not reset a
 * sign half held), up to this.
 */
const LOST_GRACE_MAX_MS = 450;
/** A seen bow intent outlives a flickering pinch gap by this long while the aim keeps pointing. */
const BOW_INTENT_HOLD_MS = 400;
/** Palms this close (palm lengths) are setting up a shot: a looser thumb gap already counts as nocking. */
const NOCK_REACH = 3;
const NOCK_REACH_GAP = 1;

const IDLE: EngineOutput = {
  present: false,
  pose: 'unknown',
  fingers: { index: 0, middle: 0, ring: 0, pinky: 0 },
  fingerStates: { index: false, middle: false, ring: false, pinky: false },
  cursor: null,
  hold: null,
  bow: null,
  fired: [],
  landmarks: null,
  aspect: 1,
  hands: [],
};

/**
 * Two independent single-hand engines plus two-hand signs, with sticky identity
 * so a left/right swap from the model cannot mix landmarks between filters.
 */
export class HandsEngine {
  private tuning: Tuning;
  private gestures: readonly GestureDef[];
  private readonly left: GestureEngine;
  private readonly right: GestureEngine;
  private readonly binder = new HandBinder();
  private readonly bow = new BowRecognizer();
  private dual: DualSample[] = [];
  private dualPose: PoseName = 'unknown';
  private dualPoseSince = 0;
  private dualStillSince = 0;
  private dualLatched: PoseName | null = null;
  private lastDualAt = -Infinity;
  private dualShape: ShapeName | null = null;
  private dualShapeSince = 0;
  private dualShapeSeenAt = -Infinity;
  private dualShapeLatched: ShapeName | null = null;
  /** When the last tracker result arrived, and the recent gaps between results. */
  private lastResultAt = -Infinity;
  private readonly gaps: number[] = [];
  private lastPoses: { left: PoseName; right: PoseName } = { left: 'unknown', right: 'unknown' };
  private bowWasEngaged = false;
  private heldIntent: { aim: 'left-aims' | 'right-aims'; until: number } | null = null;

  constructor(gestures: readonly GestureDef[], tuning: Tuning) {
    this.gestures = gestures;
    this.tuning = tuning;
    this.left = new GestureEngine(gestures, tuning);
    this.right = new GestureEngine(gestures, tuning);
    this.bow.setEnabled(gestures.some((g) => g.kind === 'bow'));
  }

  /** Only gestures bound to a spell should be live; see GestureEngine.setGestures. */
  setGestures(gestures: readonly GestureDef[]): void {
    this.gestures = gestures;
    this.left.setGestures(gestures);
    this.right.setGestures(gestures);
    this.bow.setEnabled(gestures.some((g) => g.kind === 'bow'));
  }

  setTuning(tuning: Tuning): void {
    this.tuning = tuning;
    this.left.setTuning(tuning);
    this.right.setTuning(tuning);
  }

  reset(): void {
    this.left.reset();
    this.right.reset();
    this.binder.reset();
    this.bow.reset();
    this.dual = [];
    this.dualPose = 'unknown';
    this.dualStillSince = 0;
    this.dualLatched = null;
    this.clearShape();
    this.lastPoses = { left: 'unknown', right: 'unknown' };
    this.bowWasEngaged = false;
    this.heldIntent = null;
  }

  /** The tracker's recent time between results (median of the last few), in ms. */
  private resultInterval(now: number): number {
    const gap = now - this.lastResultAt;
    this.lastResultAt = now;
    // Gaps of a second or more are pauses (a hidden tab, a stalled camera), not the tracker's pace.
    if (gap > 0 && gap < 1000) {
      this.gaps.push(gap);
      if (this.gaps.length > 9) this.gaps.shift();
    }
    if (!this.gaps.length) return 1000 / 30;
    const sorted = this.gaps.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  process(frames: readonly HandFrame[], now: number): EngineOutput {
    const frameMs = this.resultInterval(now);
    const graceMs = Math.min(LOST_GRACE_MAX_MS, Math.max(this.tuning.lostGraceMs, frameMs * 3));
    const bound = this.binder.bind(frames, now, graceMs);
    // When both hands already hold the same shape and a two-hand sign wants it, the single-hand
    // gestures for that shape stand down so a double fist is one Blood Pact, not two fists + a pact.
    const suppress = this.suppressedPoses(!!bound.left && !!bound.right);
    // A two-hand shape owns both hands: a crossed or inward open palm must never charge Aegis.
    const shaping = !!bound.left && !!bound.right && this.dualShape !== null;
    // Bow intent: one hand points while the other brings thumb to index. The aiming hand's strikes
    // and the nocking hand's holds stand down so setting up a shot cannot cast something else.
    const intent = this.bowIntent(bound.left, bound.right, now);
    const L = this.left.process(bound.left, now, {
      suppressPoses: suppress,
      suppressPointing: intent === 'left-aims',
      suppressHolds: intent === 'right-aims' || shaping,
      graceMs, frameMs,
    });
    const R = this.right.process(bound.right, now, {
      suppressPoses: suppress,
      suppressPointing: intent === 'right-aims',
      suppressHolds: intent === 'left-aims' || shaping,
      graceMs, frameMs,
    });
    if (L.present) this.lastPoses.left = L.pose;
    if (R.present) this.lastPoses.right = R.pose;
    const leftOn = !!bound.left && L.present;
    const rightOn = !!bound.right && R.present;
    const bowResult = this.bow.process(
      leftOn ? L.hands[0] : null,
      rightOn ? R.hands[0] : null,
      now,
      this.left.canFire(now) && this.right.canFire(now),
    );
    const bowEngaged = bowResult.engaged;
    if (bowResult.fired) {
      // A shot was cast and both hands are spent: lowering the aim must not become Ember Lash or a
      // strike, nor the opened pinch a sweep, until each hand settles into a new shape.
      const aim = bowResult.fired.side;
      this.left.absorbCast(now, aim === 'left' ? 'point' : L.pose);
      this.right.absorbCast(now, aim === 'right' ? 'point' : R.pose);
    } else if (bowEngaged || this.bowWasEngaged) {
      // Bow intent owns both hands. Discard concurrent casts and clear motion trails so releasing
      // the pinch cannot also complete a swipe or sigil, but spend no cast pause: a cancelled draw
      // cast nothing, and the player must be able to nock again immediately.
      this.left.suspend(now);
      this.right.suspend(now);
    }
    if (bowEngaged || this.bowWasEngaged) {
      this.dual = [];
      this.dualPose = 'unknown';
      this.dualLatched = null;
      this.clearShape();
    }
    this.bowWasEngaged = bowEngaged && !bowResult.fired;

    if (leftOn && rightOn && L.landmarks && R.landmarks && !bowEngaged) {
      this.lastDualAt = now;
      // Match the single-hand motion path: filtered visuals must not let a single sweep
      // overtake a two-hand stroke merely because the latter lags behind.
      const lp = palmCenter(bound.left!.landmarks);
      const rp = palmCenter(bound.right!.landmarks);
      const scale = (handScale(L.landmarks) + handScale(R.landmarks)) / 2;
      // Order by on-screen position, not by slot: the two-hand motions mean "the hand on the
      // left moves left", which must hold whatever the binder happened to call each hand.
      const swap = lp.x > rp.x;
      this.dual.push({
        t: now,
        lx: swap ? rp.x : lp.x,
        ly: swap ? rp.y : lp.y,
        rx: swap ? lp.x : rp.x,
        ry: swap ? lp.y : rp.y,
        lPose: swap ? R.pose : L.pose,
        rPose: swap ? L.pose : R.pose,
        scale,
      });
      while (this.dual.length && now - this.dual[0].t > WINDOW_MS) this.dual.shift();
      if (this.dualMoved(now)) this.dualStillSince = now;

      const shared = L.pose === R.pose && L.pose !== 'unknown' ? L.pose : 'unknown';
      if (shared !== this.dualPose) {
        this.dualPose = shared;
        this.dualPoseSince = now;
      }
      if (shared !== 'unknown' && shared !== this.dualLatched) this.dualLatched = null;

      const seen = detectShape({ landmarks: L.landmarks, pose: L.pose }, { landmarks: R.landmarks, pose: R.pose }, scale);
      if (seen) this.dualShapeSeenAt = now;
      const shape = seen ?? (now - this.dualShapeSeenAt < SHAPE_GRACE_MS ? this.dualShape : null);
      if (shape !== this.dualShape) {
        this.dualShape = shape;
        this.dualShapeSince = now;
      }
      if (shape !== this.dualShapeLatched) this.dualShapeLatched = null;
    } else {
      if (now - this.lastDualAt > graceMs) {
        this.dual = [];
        this.dualPose = 'unknown';
        this.dualLatched = null;
        this.clearShape();
      }
    }

    const fired: GestureFiring[] = bowEngaged
      ? []
      : [
          ...L.fired.map((f) => ({ ...f, side: 'left' as const })),
          ...R.fired.map((f) => ({ ...f, side: 'right' as const })),
        ];
    if (bowResult.fired) fired.push(bowResult.fired);

    let dualHold: EngineOutput['hold'] = null;
    const dualReady = !bowEngaged && this.left.canFire(now) && this.right.canFire(now);

    if (leftOn && rightOn && !bowEngaged) {
      for (const g of this.gestures) {
        if (g.kind === 'dual-shape') {
          if (this.dualShape !== g.shape || this.dualShapeLatched === g.shape) continue;
          const since = Math.max(this.dualShapeSince, this.dualStillSince);
          const progress = clamp01((now - since) / (g.holdMs ?? this.tuning.poseHoldMs));
          dualHold = { gestureId: g.id, progress, side: 'both' };
          if (progress >= 1 && dualReady) {
            fired.push({ gestureId: g.id, side: 'both' });
            this.dualShapeLatched = g.shape;
            // Releasing the shape must not fall straight into Aegis, Eclipse or the Maw.
            if (this.dualPose !== 'unknown') this.dualLatched = this.dualPose;
            this.left.absorbCast(now, L.pose);
            this.right.absorbCast(now, R.pose);
            this.dual = [];
          }
        } else if (g.kind === 'dual-pose') {
          // Inward palms, a cross or hanging horns are shapes, not Eclipse or the Maw.
          if (this.dualShape || this.dualPose !== g.pose || this.dualLatched === g.pose) continue;
          const since = g.pose === 'open' ? Math.max(this.dualPoseSince, this.dualStillSince) : this.dualPoseSince;
          const progress = clamp01((now - since) / (g.holdMs ?? this.tuning.poseHoldMs));
          dualHold = { gestureId: g.id, progress, side: 'both' };
          if (progress >= 1 && dualReady) {
            fired.push({ gestureId: g.id, side: 'both' });
            this.dualLatched = g.pose;
            this.left.absorbCast(now, g.pose);
            this.right.absorbCast(now, g.pose);
            this.dual = [];
          }
        } else if (dualReady && g.kind === 'dual-motion') {
          const hit = detectDualMotion(this.dual, { ...DUAL_MOTION_DEFAULTS, motion: g.motion });
          if (hit) {
            fired.push({ gestureId: g.id, detail: hit.motion, side: 'both' });
            this.left.absorbCast(now);
            this.right.absorbCast(now);
            this.dual = [];
          }
        }
      }
    }

    const hands: TrackedHand[] = [];
    if (leftOn) {
      hands.push({
        side: 'left',
        present: true,
        pose: L.pose,
        fingers: L.fingers,
        fingerStates: L.fingerStates,
        cursor: L.cursor,
        emberSight: bowEngaged ? undefined : L.hands[0]?.emberSight,
        aspect: L.aspect,
        landmarks: L.landmarks,
        hold: bowEngaged ? null : L.hands[0]?.hold ?? null,
      });
    }
    if (rightOn) {
      hands.push({
        side: 'right',
        present: true,
        pose: R.pose,
        fingers: R.fingers,
        fingerStates: R.fingerStates,
        cursor: R.cursor,
        emberSight: bowEngaged ? undefined : R.hands[0]?.emberSight,
        aspect: R.aspect,
        landmarks: R.landmarks,
        hold: bowEngaged ? null : R.hands[0]?.hold ?? null,
      });
    }

    const hold = bowEngaged ? null : dualHold ?? pickHold(leftOn ? L.hold : null, rightOn ? R.hold : null);
    const primary = hold?.side === 'left' ? L : hold?.side === 'right' ? R : rightOn ? R : L;
    const cursor =
      hold?.side === 'both' && L.cursor && R.cursor
        ? { x: (L.cursor.x + R.cursor.x) / 2, y: (L.cursor.y + R.cursor.y) / 2 }
        : primary.cursor;

    if (!hands.length) return { ...IDLE, fired: [] };

    return {
      present: true,
      pose: primary.pose,
      fingers: primary.fingers,
      fingerStates: primary.fingerStates,
      cursor,
      hold,
      bow: bowResult.charge,
      fired,
      landmarks: primary.landmarks,
      aspect: primary.aspect || L.aspect || R.aspect,
      hands,
    };
  }

  /**
   * Which hand (if any) is aiming a bow that the other hand is about to nock. Once seen, the intent
   * holds briefly while the aim keeps pointing, so a pinch gap that flickers open cannot let the
   * aim's settling dip through as a strike.
   */
  private bowIntent(left: HandFrame | null, right: HandFrame | null, now: number): 'left-aims' | 'right-aims' | null {
    const seen = this.nockIntent(left, right);
    if (seen) this.heldIntent = { aim: seen, until: now + BOW_INTENT_HOLD_MS };
    const held = this.heldIntent;
    if (!held || now >= held.until || !left || !right || this.lastPoses[held.aim === 'left-aims' ? 'left' : 'right'] !== 'point') {
      this.heldIntent = null;
      return null;
    }
    return held.aim;
  }

  private nockIntent(left: HandFrame | null, right: HandFrame | null): 'left-aims' | 'right-aims' | null {
    if (!this.bow.isEnabled || !left || !right) return null;
    if (this.bow.active) return null;
    // A drawing hand reaching in beside the aim is nocking before its thumb has closed.
    const lp = palmCenter(left.landmarks), rp = palmCenter(right.landmarks);
    const reach = Math.hypot(lp.x - rp.x, lp.y - rp.y) / Math.max((handScale(left.landmarks) + handScale(right.landmarks)) / 2, 1e-6);
    const intentGap = reach < NOCK_REACH ? NOCK_REACH_GAP : PINCH_INTENT;
    const nocking = (frame: HandFrame) => {
      const gaps = pinchGaps(frame.landmarks);
      return Number.isFinite(gaps.gap3) && Math.min(gaps.gap3, gaps.gap2 * 1.3) < intentGap;
    };
    if (this.lastPoses.left === 'point' && this.lastPoses.right !== 'point' && nocking(right)) return 'left-aims';
    if (this.lastPoses.right === 'point' && this.lastPoses.left !== 'point' && nocking(left)) return 'right-aims';
    if (this.lastPoses.left === 'point' && this.lastPoses.right === 'point') {
      // Both read as pointing (a loose pinch often does): the hand whose thumb is closer nocks.
      const l = pinchGaps(left.landmarks).gap3, r = pinchGaps(right.landmarks).gap3;
      if (r < intentGap && r < l) return 'left-aims';
      if (l < intentGap && l < r) return 'right-aims';
    }
    return null;
  }

  /** Shapes that a live two-hand sign is already claiming (both hands currently showing it). */
  private suppressedPoses(bothHands: boolean): ReadonlySet<PoseName> {
    if (!bothHands || this.dualPose === 'unknown') return NO_SUPPRESS;
    const claimed = this.gestures.some((g) => g.kind === 'dual-pose' && g.pose === this.dualPose);
    return claimed ? new Set<PoseName>([this.dualPose]) : NO_SUPPRESS;
  }

  private clearShape(): void {
    this.dualShape = null;
    this.dualShapeLatched = null;
    this.dualShapeSeenAt = -Infinity;
  }

  /** True if either palm travelled more than STILL_TRAVEL palm-lengths within STILL_WINDOW_MS. */
  private dualMoved(now: number): boolean {
    const n = this.dual[this.dual.length - 1];
    for (let i = this.dual.length - 2; i >= 0; i--) {
      const a = this.dual[i];
      if (now - a.t > STILL_WINDOW_MS) break;
      const s = Math.max((a.scale + n.scale) / 2, 1e-6);
      if (Math.hypot(n.lx - a.lx, n.ly - a.ly) / s > STILL_TRAVEL) return true;
      if (Math.hypot(n.rx - a.rx, n.ry - a.ry) / s > STILL_TRAVEL) return true;
    }
    return false;
  }
}

function pickHold(
  a: EngineOutput['hold'],
  b: EngineOutput['hold'],
): EngineOutput['hold'] {
  if (a && b) return a.progress >= b.progress ? a : b;
  return a ?? b;
}
