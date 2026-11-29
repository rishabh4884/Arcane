import type { GestureDef } from '../config/gestures.ts';
import type { SpellDef } from '../config/spells.ts';
import { loadJSON, saveJSON, type KeyValueStore } from '../storage.ts';

const STORAGE_KEY = 'arcane.spellbook.v1';
const CASTS_KEY = 'arcane.practice.v1';
export const CAST_CAP = 3;

/**
 * Which gesture casts which spell. A gesture casts at most one spell, and a spell has exactly one
 * gesture; gestures not bound to any spell are simply off.
 * Defaults come from config/spells.ts; the player's rebinding is saved in localStorage.
 */
export class SpellBook {
  readonly spells: readonly SpellDef[];
  readonly gestures: readonly GestureDef[];
  private bySpell = new Map<string, string>();
  private store: KeyValueStore | null | undefined;
  private listeners = new Set<() => void>();
  /** Spells the caster knows. Base spells always; legendary ones once their boss falls. */
  private known = new Set<string>();
  private castCounts: Record<string, number> = {};

  constructor(spells: readonly SpellDef[], gestures: readonly GestureDef[], store?: KeyValueStore | null) {
    this.spells = spells;
    this.gestures = gestures;
    this.store = store;
    for (const s of spells) if (s.tier !== 'legend') this.known.add(s.id);
    this.restore();
    const counts = loadJSON<unknown>(CASTS_KEY, this.store);
    if (counts && typeof counts === 'object' && !Array.isArray(counts)) {
      for (const s of spells) for (const g of gestures) {
        const key = `${s.id}:${g.id}`;
        const count = (counts as Record<string, unknown>)[key];
        if (typeof count === 'number' && Number.isFinite(count) && count >= 0) this.castCounts[key] = Math.min(CAST_CAP, Math.floor(count));
      }
    }
  }

  practised(spellId: string): number {
    const gesture = this.gestureFor(spellId);
    return gesture ? this.castCounts[`${spellId}:${gesture.id}`] ?? 0 : 0;
  }

  practise(spellId: string): void {
    const gesture = this.gestureFor(spellId);
    if (!gesture || this.practised(spellId) >= CAST_CAP) return;
    this.castCounts[`${spellId}:${gesture.id}`] = this.practised(spellId) + 1;
    saveJSON(CASTS_KEY, this.castCounts, this.store);
  }

  /** Legendary spells learned so far (base spells are always known). */
  setLearned(ids: Iterable<string>): void {
    const next = new Set(this.spells.filter((s) => s.tier !== 'legend').map((s) => s.id));
    for (const id of ids) if (this.spells.some((s) => s.id === id)) next.add(id);
    const changed = next.size !== this.known.size || [...next].some((id) => !this.known.has(id));
    this.known = next;
    if (changed) this.listeners.forEach((fn) => fn());
  }

  isKnown(spellId: string): boolean { return this.known.has(spellId); }

  /** The spells the caster can cast right now, in grimoire order. */
  get available(): SpellDef[] { return this.spells.filter((s) => this.known.has(s.id)); }

  gestureFor(spellId: string): GestureDef | undefined {
    const id = this.bySpell.get(spellId);
    return this.gestures.find((g) => g.id === id);
  }

  spellFor(gestureId: string): SpellDef | undefined {
    for (const [spellId, gId] of this.bySpell) {
      if (gId === gestureId && this.known.has(spellId)) return this.spells.find((s) => s.id === spellId);
    }
    return undefined;
  }

  /**
   * The gestures the engine should listen for: exactly those bound to a spell, in library order
   * (the library lists stricter variants first, and the engine honours that order).
   */
  activeGestures(): GestureDef[] {
    const bound = new Set([...this.bySpell].filter(([spellId]) => this.known.has(spellId)).map(([, g]) => g));
    return this.gestures.filter((g) => bound.has(g.id));
  }

  /** Bind a gesture to a spell. If another spell had that gesture, the two swap. */
  assign(spellId: string, gestureId: string): void {
    if (!this.spells.some((s) => s.id === spellId)) return;
    if (!this.gestures.some((g) => g.id === gestureId)) return;
    const previous = this.bySpell.get(spellId);
    for (const [otherId, g] of this.bySpell) {
      if (otherId !== spellId && g === gestureId && previous) this.bySpell.set(otherId, previous);
    }
    this.bySpell.set(spellId, gestureId);
    this.commit();
  }

  applyShared(bindings: unknown): boolean {
    if (!bindings || typeof bindings !== 'object') return false;
    const values = bindings as Record<string,unknown>;
    const next = new Map<string,string>();
    for (const spell of this.spells) {
      const id = values[spell.id];
      if (typeof id !== 'string' || !this.gestures.some(g => g.id === id)) return false;
      next.set(spell.id,id);
    }
    if (new Set(next.values()).size !== next.size) return false;
    this.bySpell = next;
    this.commit();
    return true;
  }

  resetToDefaults(): void {
    this.applyDefaults();
    this.commit();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private commit(): void {
    saveJSON(STORAGE_KEY, { ...Object.fromEntries(this.bySpell), __version: '2' }, this.store);
    this.listeners.forEach((fn) => fn());
  }

  private applyDefaults(): void {
    this.bySpell = new Map(this.spells.map((s) => [s.id, s.defaultGesture]));
  }

  private restore(): void {
    this.applyDefaults();
    const saved = loadJSON<Record<string, string>>(STORAGE_KEY, this.store);
    if (!saved || typeof saved !== 'object') return;
    // Keep old browser saves working while Arcane Bow moves from a held point to Bow Draw.
    const bow = this.spells.find((spell) => spell.name === 'Arcane Bow' && spell.defaultGesture === 'bowdraw');
    if (bow && saved[bow.id] === 'lance' && this.gestures.some((gesture) => gesture.id === 'bowdraw')) {
      saved[bow.id] = 'bowdraw';
    }
    // Upgrade old Ember defaults only. A player choosing either sign again should keep that choice.
    if (!saved.__version && ['wrath', 'lance'].includes(saved['spell-8']) && this.spells.some(s => s.id === 'spell-8' && s.defaultGesture === 'finger-gun') && !Object.values(saved).includes('finger-gun')) saved['spell-8'] = 'finger-gun';
    for (const [id, old, next] of [['spell-10','slash','fist'], ['spell-14','eclipse','crescent'], ['spell-16','skywake','heart'], ['spell-18','cataclysm','screech'], ['spell-19','bind','cross']]) {
      if (saved[id] === old && this.spells.some(s => s.id === id && s.defaultGesture === next) && !Object.values(saved).includes(next)) saved[id] = next;
    }
    const used = new Set<string>();
    const next = new Map<string, string>();
    for (const spell of this.spells) {
      const g = saved[spell.id];
      if (typeof g === 'string' && this.gestures.some((x) => x.id === g) && !used.has(g)) {
        next.set(spell.id, g);
        used.add(g);
      }
    }
    // Any spell the saved data could not place keeps its default if that is still free.
    for (const spell of this.spells) {
      if (next.has(spell.id)) continue;
      const fallback = this.gestures.find((g) => !used.has(g.id));
      const pick = used.has(spell.defaultGesture) ? fallback?.id : spell.defaultGesture;
      if (pick) {
        next.set(spell.id, pick);
        used.add(pick);
      }
    }
    this.bySpell = next;
  }
}
