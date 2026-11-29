import type { DualMotion } from '../gestures/dual.ts';
import type { SwipeDirection, SwipeHand } from '../gestures/motion.ts';
import type { PoseName } from '../gestures/poses.ts';
import type { ShapeName } from '../gestures/shapes.ts';

/**
 * THE GESTURE LIBRARY
 * ───────────────────
 * Every hand sign or motion Arcane can recognise is declared here, as data.
 * Adding one is a matter of adding an entry. Which spell a gesture casts is decided
 * separately in `spells.ts` (and can be changed by players in the Spellbook panel).
 *
 * Only gestures that are bound to a spell are live in the engine; the rest are just choices
 * in the Spellbook dropdown.
 *
 * ORDER MATTERS. If two live gestures would fire on the same frame, the earlier entry wins, so
 * keep the stricter variant above the looser one (Phoenix Ascent above Rise, Sunwise above the
 * any-direction Circle, Tempest above Swish).
 */
export type GestureGroup = 'sign' | 'sweep' | 'strike' | 'sigil' | 'twin-sign' | 'twin-motion';

/** Dropdown sections, in display order. */
export const GESTURE_GROUPS: Record<GestureGroup, string> = {
  sign: 'Hand signs (hold)',
  sweep: 'Open-hand sweeps',
  strike: 'Fist & finger strikes',
  sigil: 'Sigils (draw a circle)',
  'twin-sign': 'Two-hand signs (hold)',
  'twin-motion': 'Two-hand motions',
};

interface GestureBase {
  /** Dropdown section. */
  group: GestureGroup;
  /** Stable identifier, referenced by spells and saved settings. */
  id: string;
  /** Player-facing name. */
  name: string;
  /** One sentence telling the player how to perform it. */
  hint: string;
  /** Small glyph shown in the HUD. */
  glyph: string;
}

/** Hold a hand shape. */
export interface PoseGesture extends GestureBase {
  kind: 'pose';
  thumbUp?: true;
  pose: Exclude<PoseName, 'unknown'>;
  /** Overrides the global hold time (ms). */
  holdMs?: number;
}

/** Sweep one hand in a direction. Optional fields override SWIPE_DEFAULTS. */
export interface SwipeGesture extends GestureBase {
  kind: 'swipe';
  direction: SwipeDirection;
  hand?: SwipeHand;
  minTravel?: number;
  minSpeed?: number;
  /** Lower for natural curved thrusts; path direction and travel are still validated. */
  straightness?: number;
}

/** Trace a circle with a pointing finger. Optional fields override CIRCLE_DEFAULTS. */
export interface CircleGesture extends GestureBase {
  kind: 'circle';
  direction: 'any' | 'cw' | 'ccw';
  minRadius?: number;
}

/** Hold the same shape with both hands at once. */
export interface DualPoseGesture extends GestureBase {
  kind: 'dual-pose';
  pose: Exclude<PoseName, 'unknown'>;
  holdMs?: number;
}

/** Make one shape with both hands together (they point, cross or touch), and hold it. */
export interface DualShapeGesture extends GestureBase {
  kind: 'dual-shape';
  shape: ShapeName;
  holdMs?: number;
}

/** Move both open hands together. */
export interface DualMotionGesture extends GestureBase {
  kind: 'dual-motion';
  motion: DualMotion;
}

/** Point with one hand while pinching and drawing with the other. */
export interface BowGesture extends GestureBase {
  kind: 'bow';
}

export type GestureDef = PoseGesture | SwipeGesture | CircleGesture | DualPoseGesture | DualShapeGesture | DualMotionGesture | BowGesture;

export const isDualGesture = (g: GestureDef): g is DualPoseGesture | DualShapeGesture | DualMotionGesture | BowGesture =>
  g.kind === 'dual-pose' || g.kind === 'dual-shape' || g.kind === 'dual-motion' || g.kind === 'bow';

export const GESTURES: readonly GestureDef[] = [
  /* ── Hand signs ── */
  {
    id: 'fist',
    group: 'sign',
    kind: 'pose',
    pose: 'fist',
    name: 'Closed fist',
    hint: 'Squeeze one hand into a fist and hold it for a moment.',
    glyph: '✊',
  },
  {
    id: 'victory',
    group: 'sign',
    kind: 'pose',
    pose: 'victory',
    name: 'Victory sign',
    hint: 'Raise your index and middle fingers in a V, fold the other two.',
    glyph: '✌️',
  },
  {
    id: 'horns',
    group: 'sign',
    kind: 'pose',
    pose: 'horns',
    name: 'Horns',
    hint: 'Raise your index and little finger, fold the middle two.',
    glyph: '🤘',
  },
  {
    id: 'trident',
    group: 'sign',
    kind: 'pose',
    pose: 'trident',
    name: 'Trident',
    hint: 'Raise index, middle and ring like a three-pronged fork, fold the little finger, and hold.',
    glyph: '🔱',
  },
  {
    id: 'finger-gun', group: 'sign', kind: 'pose', pose: 'point', thumbUp: true, holdMs: 230,
    name: 'Finger Gun', hint: 'Point your index finger, curl the other three and raise your thumb. Hold to fire; lower your thumb to rearm.', glyph: '👉',
  },
  {
    id: 'lance',
    group: 'sign',
    kind: 'pose',
    pose: 'point',
    name: 'Lance',
    hint: 'Point one finger toward a target and hold.',
    glyph: '👉',
  },
  {
    id: 'aegis',
    group: 'sign',
    kind: 'pose',
    pose: 'open',
    holdMs: 470,
    name: 'Aegis',
    hint: 'Present an open palm as a ward and hold it still.',
    glyph: '🖐️',
  },
  {
    id: 'bowdraw',
    group: 'twin-motion',
    kind: 'bow',
    name: 'Bow Draw',
    hint: 'Point with one hand and move its marker onto the target. Pinch and pull with the other hand, then release to fire.',
    glyph: '🏹',
  },

  /* ── Open-hand sweeps (stricter first) ── */
  {
    id: 'phoenix',
    group: 'sweep',
    kind: 'swipe',
    direction: 'up',
    minTravel: 2.6,
    minSpeed: 10,
    name: 'Phoenix Ascent',
    hint: 'Open hand, one blazing-fast flick upward, like releasing a bird of fire.',
    glyph: '🔥',
  },
  {
    id: 'rise',
    group: 'sweep',
    kind: 'swipe',
    direction: 'up',
    name: 'Rise',
    hint: 'Open hand, then scoop upward quickly, like lifting something off the floor.',
    glyph: '🙌',
  },
  {
    id: 'tempest',
    group: 'sweep',
    kind: 'swipe',
    direction: 'right',
    name: 'Tempest',
    hint: 'Open hand, one quick sweep to your right, like throwing a storm.',
    glyph: '🌪️',
  },
  {
    id: 'swish',
    group: 'sweep',
    kind: 'swipe',
    direction: 'horizontal',
    name: 'Swish',
    hint: 'With an open hand, sweep sideways in one quick, confident arc.',
    glyph: '👋',
  },
  {
    id: 'bury',
    group: 'sweep',
    kind: 'swipe',
    direction: 'down',
    name: 'Bury',
    hint: 'Open hand, then press downward as if sealing the earth.',
    glyph: '⬇️',
  },

  /* ── Fist and finger strikes ── */
  {
    id: 'sunder',
    group: 'strike',
    kind: 'swipe',
    direction: 'down',
    hand: 'fist',
    minTravel: 1.9,
    name: 'Sunder',
    hint: 'Make a fist and smash it downward in one heavy stroke.',
    glyph: '⚡',
  },
  {
    id: 'ember',
    group: 'strike',
    kind: 'swipe',
    direction: 'up',
    hand: 'fist',
    minTravel: 1.9,
    name: 'Ember Uppercut',
    hint: 'Make a fist and drive it upward, like launching a burning stone.',
    glyph: '☄️',
  },
  {
    id: 'wrath',
    group: 'strike',
    kind: 'swipe',
    direction: 'horizontal',
    hand: 'fist',
    minTravel: 1.9,
    name: 'Wrath',
    hint: 'Make a fist and swing it sideways in one hard arc.',
    glyph: '💥',
  },
  {
    id: 'slash',
    group: 'strike',
    kind: 'swipe',
    direction: 'horizontal',
    hand: 'point',
    name: 'Wyrm Slash',
    hint: 'Point one finger and cut sideways through the air like a blade.',
    glyph: '🗡️',
  },
  {
    id: 'skybolt',
    group: 'strike',
    kind: 'swipe',
    direction: 'up',
    hand: 'point',
    name: 'Skybolt',
    hint: 'Point one finger and thrust it upward, calling lightning from above.',
    glyph: '🌩️',
  },
  {
    id: 'impale',
    group: 'strike',
    kind: 'swipe',
    direction: 'down',
    hand: 'point',
    // A short, natural flick of the fingertip is enough; no need to wind up high first.
    minTravel: 0.72,
    minSpeed: 2.6,
    straightness: 0.78,
    name: 'Skyfall',
    hint: 'Point at or above an enemy and flick your finger down. Lightning strikes the enemy beneath your aim.',
    glyph: '🌩️',
  },

  /* ── Sigils (specific directions first) ── */
  {
    id: 'sunwise',
    group: 'sigil',
    kind: 'circle',
    direction: 'cw',
    name: 'Sunwise Sigil',
    hint: 'Point one finger and trace a circle clockwise, the way the sun travels.',
    glyph: '🌞',
  },
  {
    id: 'moonwise',
    group: 'sigil',
    kind: 'circle',
    direction: 'ccw',
    name: 'Moonwise Sigil',
    hint: 'Point one finger and trace a circle counter-clockwise, against the sun.',
    glyph: '🌙',
  },
  {
    id: 'circle',
    group: 'sigil',
    kind: 'circle',
    direction: 'any',
    name: 'Circle',
    hint: 'Point with one finger and trace a full circle in the air, either way.',
    glyph: '☝️',
  },

  /* ── Two-hand signs ── */
  {
    id: 'crescent',
    group: 'twin-sign',
    kind: 'dual-shape',
    shape: 'inward',
    holdMs: 600,
    name: 'Crescent Palms',
    hint: 'Open both hands and lay them level, fingertips pointing in at each other, as if cupping the moon. Hold.',
    glyph: '🌘',
  },
  {
    id: 'heart',
    group: 'twin-sign',
    kind: 'dual-shape',
    shape: 'heart',
    holdMs: 600,
    name: 'Heartwood',
    hint: 'Make a heart: curl both index fingers to touch at the top and press the thumbs together below. Hold.',
    glyph: '🫶',
  },
  {
    id: 'cross',
    group: 'twin-sign',
    kind: 'dual-shape',
    shape: 'cross',
    holdMs: 650,
    name: 'Crossed Palms',
    hint: 'Cross both open palms in front of you into an X, wrists apart, and hold still.',
    glyph: '✖️',
  },
  {
    id: 'screech',
    group: 'twin-sign',
    kind: 'dual-shape',
    shape: 'screech',
    holdMs: 550,
    name: 'Hanging Horns',
    hint: 'Make horns with both hands and turn them upside down, fingertips at the ground. Hold.',
    glyph: '🦇',
  },
  {
    id: 'pact',
    group: 'twin-sign',
    kind: 'dual-pose',
    pose: 'fist',
    name: 'Blood Pact',
    hint: 'Raise both fists in view and hold them like sealing a vow.',
    glyph: '⚔️',
  },
  {
    id: 'eclipse',
    group: 'twin-sign',
    kind: 'dual-pose',
    pose: 'open',
    holdMs: 650,
    name: 'Eclipse',
    hint: 'Present both open palms toward the camera and hold them still.',
    glyph: '🌑',
  },
  {
    id: 'fangs',
    group: 'twin-sign',
    kind: 'dual-pose',
    pose: 'victory',
    holdMs: 450,
    name: 'Twin Fangs',
    hint: 'Make a victory sign with both hands and hold.',
    glyph: '🐍',
  },
  {
    id: 'crossfire',
    group: 'twin-sign',
    kind: 'dual-pose',
    pose: 'point',
    holdMs: 450,
    name: 'Crossfire',
    hint: 'Point both index fingers and hold, like aiming two spears.',
    glyph: '🎯',
  },
  {
    id: 'maw',
    group: 'twin-sign',
    kind: 'dual-pose',
    pose: 'horns',
    holdMs: 450,
    name: 'Wyrm’s Maw',
    hint: 'Raise horns with both hands, fingertips up, and hold, like opening a dragon’s jaws.',
    glyph: '🐉',
  },
  {
    id: 'leviathan',
    group: 'twin-sign',
    kind: 'dual-pose',
    pose: 'trident',
    holdMs: 450,
    name: 'Leviathan',
    hint: 'Raise a trident with both hands and hold, calling the deep.',
    glyph: '🌊',
  },

  /* ── Two-hand motions ── */
  {
    id: 'rift',
    group: 'twin-motion',
    kind: 'dual-motion',
    motion: 'apart',
    name: 'Rift',
    hint: 'Both open hands in view, then pull them sharply apart.',
    glyph: '✴️',
  },
  {
    id: 'bind',
    group: 'twin-motion',
    kind: 'dual-motion',
    motion: 'together',
    name: 'Bind',
    hint: 'Both open hands wide apart, then draw them together in one motion.',
    glyph: '♾️',
  },
  {
    id: 'skywake',
    group: 'twin-motion',
    kind: 'dual-motion',
    motion: 'lift',
    name: 'Skywake',
    hint: 'Both open hands, then lift them together as if raising a storm.',
    glyph: '✨',
  },
  {
    id: 'cataclysm',
    group: 'twin-motion',
    kind: 'dual-motion',
    motion: 'drop',
    name: 'Cataclysm',
    hint: 'Both open hands held high, then slam them down together.',
    glyph: '🌋',
  },
];
